// WonderGrounds owns the placement and proportions in both projections. The
// mesh uses the same local frames, including precinct gates and annex turns.
type WonderPoint = [number, number, number];
type WonderFrame = { x: number; y: number; angle: number };
interface WonderOp {
    traces?: WonderOp[];
    id: number;
    type: string;
    args: unknown[];
    zone: string;
    turn?: WonderFrame;
    role?: string;
    supportedBy?: number;
}
interface WonderPlan {
    wonderId?: string;
    quay?: boolean;
    kit?: boolean;
    frame: WonderFrame;
    plot: WonderFrame & { bw: number; bd: number };
    seed: number;
    culture: string;
    proto: string;
    material: string;
    state: string;
    lost?: boolean;
    ops: WonderOp[];
}
interface WonderPalette {
    stone: number;
    wall: number;
    roof: number;
    wood: number;
    gold: number;
    leaf: number;
    aqua: number;
    shade: number;
}
type WonderMesh = InstanceType<typeof CityWonders.Mesh>;
const CityWonders = (function () {
    'use strict';
    const { cos, sin, PI, min, max } = Math,
        tau = PI * 2;
    type Options = {
        style?: string;
        width?: number;
        h?: number;
        kind?: string;
        doubleEave?: boolean;
        beacon?: boolean;
        paving?: boolean;
        steps?: number;
        tiers?: number;
        oct?: boolean;
        capAccent?: boolean;
        stairSides?: ('east' | 'west' | 'north' | 'south')[];
        lean?: boolean;
        stones?: number;
        lintels?: boolean;
        doorRatio?: number;
        doors?: string[];
        wallW?: number;
        topShrine?: boolean;
        bridges?: number;
        trees?: boolean;
        hasPool?: boolean;
    };
    const shader = `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 paint;
layout(location=2) in vec2 anchor;
uniform bool castShadow;
out vec3 rgb,world;
out float clearance;
void main(){
    // Surveyed shelves and underground passages use an absolute profile
    // in metres. All other structures sit on the interpolated ground.
    float base=anchor.x==1.e9 ? anchor.y*cityLift : cityGround(anchor);
    world=vec3(vertex.xy,base+vertex.z);
    clearance=0.;
    if(castShadow){
        clearance=world.z-cityGround(world.xy);
        vec2 xy=world.xy+vec2(.72,.52)*max(0.,clearance);
        world=vec3(xy,cityGround(xy)+.04);
    }
    rgb=paint;
    gl_Position=cityProject(world);
    // Overhangs and streams continue below the edge of the grass.
    if (skyIsland.z>0. && vertex.z<0.)
        gl_Position=projectTerrain(vec3(world.xy-cityCenter,world.z-cityBase)*cityScale,citySpin,cityLens);
}`;
    const fragment = `#version 300 es
precision highp float;
${terrainInkGLSL}
in vec3 rgb,world;
in float clearance;
uniform bool castShadow;
uniform int finish;
uniform vec4 skyIsland;
out vec4 color;
void main(){
    if(castShadow){
        if(clearance<0.) discard;
        color=vec4(.34,0.,0.,1.);return;
    }
    vec3 n=normalize(cross(dFdy(world),dFdx(world)));
    float sun=dot(n,normalize(vec3(-.72,-.52,1.)));
    vec3 light=vec3(.733,.756,.816)+sun*vec3(.46,.411,.33);
    // A soft side bounce separates two faces that both turn away from the sun.
    light+=.105*dot(n,vec3(.78,-.61,0.));
    if(skyIsland.z>0.)light=max(light,vec3(.63,.685,.79))+.064;
    vec3 paint=printedMasonry(rgb*light,world);
    // Reef structures and cave halls keep their patina. Recolouring
    // bronze, bark and coral as terracotta flattens the entire district.
    if(finish>=2) {
        vec3 bounce=finish==2?vec3(.56,.69,.76):vec3(.62,.6,.67);
        vec3 original=rgb*max(light,bounce);
        if (finish==3){
            float amber=smoothstep(.65,.95,rgb.r)*smoothstep(.49,.77,rgb.g);
            float aqua=smoothstep(.68,.96,rgb.g)*smoothstep(.51,.81,rgb.b);
            float light=max(amber,aqua);
            float grain=wash(world.xy*.34+world.z*.24)+.57*wash(world.xy*.73);
            original*=vec3(.79,.82,.91)+grain*.122;
            original=mix(original,rgb*1.24,light);
        }
        color=vec4(mix(paint,original,finish==2?.8:.83),1.);
        return;
    }
    if(finish==0){color=vec4(paint,1.);return;}
    // Lay staggered blocks along each face. Screen derivatives remove mortar
    // before its spacing drops below a pixel at regional zoom.
    vec2 tangent=vec2(n.y,-n.x)/max(.001,length(n.xy));
    vec2 uv=vec2(dot(world.xy,tangent)/3.25,world.z*.722);
    vec2 px=max(fwidth(uv),vec2(.001));
    uv.x+=.5*mod(floor(uv.y),2.);
    vec2 seam=abs(fract(uv)-.5);
    vec2 mortar=smoothstep(vec2(.455)-px*.42,vec2(.486)+px*.42,seam);
    float blocks=fract(52.982*fract(dot(floor(uv),vec2(.06711,.00584))));
    float fade=1.-smoothstep(.27,.86,max(px.x,px.y));
    float masonry=step(.67,rgb.r)*step(.47,rgb.g)*(1.-smoothstep(.78,.99,n.z));
    float stone=1.+fade*(.102*(blocks-.5)-.134*max(mortar.x,mortar.y));
    color=vec4(paint*mix(1.,stone,masonry),1.);
}`;
    // All solids in one static triangle buffer per visible precinct. No per-part draw calls.
    class Mesh {
        data: number[] = [];
        x = 0;
        y = 0;
        z = 0;
        c = 1;
        s = 0;
        ax = 0;
        ay = 0;
        left = Infinity;
        right = -Infinity;
        top = Infinity;
        bottom = -Infinity;
        level(elevation: number) {
            this.ax = 1e9;
            this.ay = elevation;
        }
        aim(f: WonderFrame, turn: WonderFrame | undefined, x: number, y: number, z: number) {
            const a = f.angle + (turn?.angle ?? 0),
                u = turn?.x ?? 0,
                v = turn?.y ?? 0;
            this.c = cos(a);
            this.s = sin(a);
            this.x = f.x + u * cos(f.angle) - v * sin(f.angle);
            this.y = f.y + u * sin(f.angle) + v * cos(f.angle);
            this.ax = this.x + x * this.c - y * this.s;
            this.ay = this.y + x * this.s + y * this.c;
            this.z = z;
        }
        point(color: number, [u, v, h]: WonderPoint, surface = false) {
            const x = this.x + u * this.c - v * this.s,
                y = this.y + u * this.s + v * this.c;
            this.left = min(this.left, x);
            this.right = max(this.right, x);
            this.top = min(this.top, y);
            this.bottom = max(this.bottom, y);
            this.data.push(
                x,
                y,
                h + this.z,
                ((color >> 16) & 255) / 255,
                ((color >> 8) & 255) / 255,
                (color & 255) / 255,
                surface ? x : this.ax,
                surface ? y : this.ay
            );
        }
        tri(color: number, a: LandmarkVertex, b: LandmarkVertex, c: LandmarkVertex, surface = false) {
            this.point(a.tint ?? color, a, surface);
            this.point(b.tint ?? color, b, surface);
            this.point(c.tint ?? color, c, surface);
        }
        shell(color: number, base: WonderPoint[], cap: WonderPoint[], cover = true) {
            for (let i = 0; i < base.length; i++) {
                const j = (i + 1) % base.length;
                this.tri(color, base[i], base[j], cap[j]);
                this.tri(color, base[i], cap[j], cap[i]);
                if (cover && i > 1) this.tri(color, cap[0], cap[i - 1], cap[i]);
            }
        }
        box(
            color: number,
            x: number,
            y: number,
            z: number,
            w: number,
            d: number,
            h: number,
            angle = 0,
            topW = w,
            topD = d
        ) {
            const c = cos(angle) / 2,
                s = sin(angle) / 2;
            const loop = (b: number, t: number, k: number): WonderPoint[] =>
                [
                    [-b, -t],
                    [b, -t],
                    [b, t],
                    [-b, t]
                ].map(([i, j]) => [x + c * i - s * j, y + s * i + c * j, k]);
            this.shell(color, loop(w, d, z), loop(topW, topD, z + h));
        }
        ring(
            color: number,
            x: number,
            y: number,
            z: number,
            r: number,
            h: number,
            topR = r,
            n = 12,
            ry = r,
            angle = 0,
            cover = true
        ) {
            const loop = (radius: number, k: number): WonderPoint[] =>
                Array.from({ length: n }, (_, i) => [
                    x + radius * cos((i * tau) / n + angle),
                    y + ((radius * ry) / max(0.001, r)) * sin((i * tau) / n + angle),
                    k
                ]);
            this.shell(color, loop(r, z), loop(topR, z + h), cover);
        }
        dome(color: number, x: number, y: number, z: number, r: number, h: number) {
            const count = r < 5 ? 3 : 6;
            for (let i = 0; i < count; i++) {
                const a = (i * PI) / (2 * count),
                    b = ((i + 1) * PI) / (2 * count);
                this.ring(
                    color,
                    x,
                    y,
                    z + h * sin(a),
                    r * cos(a),
                    h * (sin(b) - sin(a)),
                    r * cos(b),
                    count * 3,
                    r * cos(a),
                    0,
                    false
                );
            }
        }
        beam(color: number, a: WonderPoint, b: WonderPoint, r: number) {
            const dx = b[0] - a[0],
                dy = b[1] - a[1],
                dz = b[2] - a[2],
                l = Math.hypot(dx, dy, dz);
            if (l < 0.001) return;
            const t = Math.atan2(dy, dx),
                c = cos(t),
                s = sin(t);
            const loop = (p: WonderPoint): WonderPoint[] =>
                Array.from({ length: 5 }, (_, i) => {
                    const u = r * cos((i * tau) / 5),
                        v = r * sin((i * tau) / 5);
                    return [
                        p[0] - s * u - (c * dz * v) / l,
                        p[1] + c * u - (s * dz * v) / l,
                        p[2] + (v * Math.hypot(dx, dy)) / l
                    ];
                });
            this.shell(color, loop(a), loop(b));
        }
    }
    function colors(plan: WonderPlan, tradition: string): WonderPalette {
        if (plan.proto === 'tomb-pyramid') return CityMasonry.palette;
        const [lime, tile, timber] = TerrainArchitecture.colors[tradition] ?? TerrainArchitecture.colors.east;
        const ice = plan.material === 'ice' || plan.proto === 'magic-frost',
            magic = plan.proto.startsWith('magic-'),
            east = plan.culture === 'east';
        const gold = ice ? 0xe2ffff : 0xe7b451;
        return {
            stone: ice ? 0x89bdce : plan.material === 'mideast' ? 0xc89963 : 0xc1ac8c,
            wall: ice ? 0xc3e6e9 : plan.proto === 'city-gleam' ? 0xfff7df : lime,
            roof: ice ? 0x71afce : magic ? 0x466381 : plan.proto === 'palace-grand' && east ? 0xc78034 : tile,
            wood: east ? 0x9f412a : timber,
            gold,
            shade: magic ? 0x37436c : 0x4d4038,
            aqua: magic ? 0x66b8bc : 0x669fac,
            leaf: magic ? 0x5597a0 : 0x668348
        };
    }
    function build(plan: WonderPlan, tradition: string, mods?: SceneStyle) {
        const m = new Mesh(),
            p = colors(plan, tradition);
        const { wall, shade, stone, leaf, aqua, gold, wood, roof } = p;
        const necropolis = plan.proto === 'tomb-pyramid';
        const east = !necropolis && plan.culture === 'east',
            desert = plan.culture === 'mideast',
            id = plan.proto;
        const ruined = plan.state === 'ruin',
            incomplete = plan.state === 'unfinished',
            magic = id.startsWith('magic-');
        if (mods && !plan.lost && !ruined && !incomplete) {
            const parts = mods.pieces('wonder.' + id, min(plan.plot.bw,plan.plot.bd) / 20);
            if (parts) {
                m.aim(plan.plot,undefined,0,0,0);
                for (const b of parts) {
                    if (b.round) m.ring(b.color,b.x,b.y,b.z,b.w/2,b.h,b.topW/2,16,b.d/2);
                    else m.box(b.color,b.x,b.y,b.z,b.w,b.d,b.h,0,b.topW,b.topD);
                }
                return m;
            }
        }
        const levels = new Map<number, number>();
        const tree = (x: number, y: number, z: number, r: number, paint = leaf) => {
            m.ring(wood, x, y, z - 0.3, r * 0.21, 1.55 * r + 0.3, r * 0.11, 5);
            const sacred = r > 8;
            const cluster = (cx: number, cy: number, cz: number, b: number, tint: number) => {
                m.ring(tint, cx, cy, cz, b * 0.39, b * 0.48, b, 7);
                m.ring(tint, cx, cy, cz + b * 0.48, b, b * 0.48, 0.76 * b, 7);
                m.ring(tint, cx, cy, cz + b * 0.96, 0.76 * b, b * 0.24, 0.24 * b, 7);
            };
            if (!sacred) {
                cluster(x, y, z + r, 0.87 * r, paint);
                cluster(x + 0.43 * r, y - 0.22 * r, z + 1.1 * r, 0.62 * r, magic ? 0x80adb0 : 0x869c58);
                return;
            }
            // The shrine tree splits into low buttresses and three tiers of boughs.
            const bark = 0x705347;
            m.ring(bark, x, y, z - 0.5, 0.37 * r, 0.86 * r + 0.5, 0.15 * r, 9);
            const foliage = magic ? [0x376b70, 0x488887, 0x6cb2ab, 0x98cec2] : [0x466549, 0x597446, 0x77964e, 0x9cb764];
            for (let i = 0; i < 12; i++) {
                const a = 2.4 * i,
                    u = cos(a) * r,
                    v = sin(a) * r,
                    reach = 1.04 - i * 0.047;
                const fork: WonderPoint = [x + u * reach * 0.72, y + v * reach * 0.72, z + r * (1.11 + i * 0.067)];
                const tip: WonderPoint = [x + u * reach, y + v * reach, fork[2] + 0.28 * r];
                if (i < 7) m.beam(bark, [x, y, z + 0.4 * r], [x + u * 0.72, y + v * 0.72, z + 0.04 * r], 0.089 * r);
                m.beam(bark, [x, y, z + r * (0.58 + 0.06 * i)], fork, r * 0.088);
                m.beam(bark, fork, tip, r * 0.06);
                cluster(...tip, (0.54 + 0.06 * cos(i)) * r, foliage[Math.floor(i / 3)]);
                if (magic && i < 7) {
                    m.beam(gold, tip, [tip[0], tip[1], tip[2] - 0.39 * r], r * 0.009);
                    m.ring(gold, tip[0], tip[1], tip[2] - 0.54 * r, r * 0.067, r * 0.16, r * 0.056, 6);
                }
            }
            cluster(x, y, z + 2.02 * r, 0.72 * r, foliage[3]);
        };
        const crown = (x: number, y: number, z: number, w: number, d: number, h: number, angle = 0) => {
            m.box(wood, x, y, z, w, d, h * 0.12, angle);
            m.box(roof, x, y, z + h * 0.12, w * 1.08, d * 1.08, h * 0.88, angle, w * (east ? 0.67 : 0.83), 0.08 * d);
            m.box(east ? gold : roof, x, y, z + h, w * (east ? 0.72 : 0.84), 0.1 * d, 0.07 * h, angle);
        };
        const summit=hasCliffFort(plan) ? plan.ops.find(q=>q.zone==='core'&&q.type==='courtyardEnclosure')?.turn : undefined;
        for (const op of plan.lost ? plan.ops.flatMap(item => item.traces ?? item) : plan.ops) {
            const [x, y, w, d] = op.args.slice(0, 4).map(Number);
            const param = op.args.find((v) => v && typeof v === 'object' && !Array.isArray(v)) as Options | undefined;
            const o = param ?? {},
                principal = op.role === 'principal',
                core = op.zone === 'core';
            const a = ((op.id * 41 + plan.seed) % 101) / 101;
            const damaged = ruined || ((plan.state === 'hurt' || plan.state === 'breach') && (principal || a < 0.32));
            const broken = damaged || incomplete;
            const start = m.data.length;
            const scale = ruined ? 0.24 + 0.32 * a : incomplete ? 0.66 : broken ? 0.8 : 1;
            const base = levels.get(op.supportedBy ?? -1) ?? 0;
            const centered = ['grandGate', 'geoglyph', 'menagerie', 'wallPolyline', 'wallSegSolid'].includes(op.type);
            const atCorner = [
                'terrace',
                'hall',
                'courtyardEnclosure',
                'placeCourtyardSafe',
                'stair',
                'gardenPool',
                'bazaarGrid',
                'dolmenChamber'
            ].includes(op.type);
            m.aim(
                plan.frame,
                op.turn,
                centered ? 0 : x + (atCorner ? w / 2 : 0),
                centered ? 0 : y + (atCorner ? d / 2 : 0),
                base
            );
            const cx = x + w / 2,
                cy = y + d / 2;
            if (summit && op.turn?.x===summit.x && op.turn?.y===summit.y) {
                const raised=core && !broken ? op.type==='tower' ? 4.05 : op.type==='hall' ? 6.75 : 0 : 0;
                m.aim(plan.frame,op.turn,0,0,base+raised);
            }
            if (core && !broken && cityWonderCentre(m, plan, op, p, tree)) continue;
            if (op.type === 'sacredRoadNet' && (id==='fort-cliff'||id==='palace-peak')) continue;
            switch (op.type) {
                case 'districtBuilding': {
                    const lot = op.args[4] as LandmarkLot;
                    if (plan.quay && id !== 'magic-flightlocks') {
                        // One tide datum for timber piles, shore platform and ships.
                        m.ax = plan.plot.x;
                        m.ay = plan.plot.y;
                    }
                    const age=LandmarkBuildings.condition(plan.state,plan.lost);
                    // A broad racecourse and collapsed foundations follow the
                    // ground at each vertex. Rigid halls keep a level footing.
                    const surface = (!lot.quay || lot.kind === 'lock') && lot.kind !== 'well' && (
                        lot.role==='foundation' ||
                        age === 'ruin' || age === 'lost' ||
                        ['racecourse','paddock','garden','stockyard','procession','cloth','rivulet'].includes(lot.kind)
                    );
                    for (const [ink,a,b,c] of LandmarkBuildings.mesh(lot,true,age)) m.tri(ink,a,b,c,surface);
                    continue;
                }
                case 'terrainPatch':
                case 'softTerrainBlend':
                case 'streetMouth':
                    break;
                case 'sacredRoadNet': {
                    if (o.style !== 'processional') break;
                    const length = Math.hypot(w - x, d - y),
                        count = min(12, Math.floor(length / 27));
                    const radius = (o.width ?? 12) * 0.82;
                    for (let i = 1; i <= count; i++)
                        for (const sign of [-1, 1]) {
                            const u = x + ((w - x) * i) / (count + 1) + (sign * radius * (d - y)) / length;
                            const v = y + ((d - y) * i) / (count + 1) - (sign * radius * (w - x)) / length;
                            m.aim(plan.frame, op.turn, u, v, 0);
                            if (necropolis) CityMasonry.obelisk(m, u, v, 0, 9 * scale);
                            else {
                                m.box(stone, u, v, -0.28, 2.58, 2.58, 1.37);
                                m.ring(wall, u, v, 1.06, 0.87, 6.84 * scale, 0.72, 8);
                                m.box(gold, u, v, 1.06 + 6.84 * scale, 1.66, 1.66, 0.44);
                            }
                        }
                    break;
                }
                case 'terrace': {
                    if (op.role === 'precinct-paving') break;
                    const z = min(o.h ?? 0.45, core ? 14 : 2) * scale;
                    levels.set(op.id, base + z);
                    if(summit && core && !broken){
                        const h=(o.steps===2 ? 4.05 : 0);
                        m.box(0x9e907d,cx,cy,h-.25,w,d,z,0,w*.984,d*.97);
                        m.box(0xbcae92,cx,cy,h+z-.25,w*.993,d*.993,.25);
                        for(let j=1;j<d/4.2;j++) m.box(0x988567,cx,y+j*4.2,h+z,w*.98,.16,.04);
                        for(let j=1;j<w/9;j++) m.box(0xa29276,x+j*9,cy,h+z,.12,d*.98,.04);
                        for(let j=1;j<10;j++){
                            const step=z*j/10;
                            m.box(0xc9bb9e,cx,y+d+9-j,h,23,1.08,step);
                        }
                        break;
                    }
                    if (!z) break; // Flush paving is already in the ground texture.
                    const cap = z > 1.5 ? 0.25 : 0;
                    m.box(stone, cx, cy, -0.8, w, d, z - cap + 0.8, 0, w * 0.96, d * 0.96);
                    if (cap) m.box(wall, cx, cy, z - cap, w * 0.99, d * 0.99, cap);
                    break;
                }
                case 'hall': {
                    const h = (o.h ?? min(w, d) * 0.93) * scale;
                    if (damaged && !necropolis) {
                        CityRuins.hall(m, cx, cy, w, d, h, p, ruined);
                        break;
                    }
                    if (necropolis) {
                        CityMasonry.sanctuary(m, cx, cy, w, d, h, broken);
                        break;
                    }
                    const e = broken ? h : h * (o.doubleEave ? 0.56 : 0.73);
                    const flat = o.style === 'flat' || desert;
                    const c = east ? wood : wall;
                    m.box(stone, cx, cy, -0.8, w, d, 0.8 + h * 0.13, 0, w * 0.95, d * 0.95);
                    m.box(c, cx, cy, h * 0.13, w * 0.85, d * 0.81, e - h * 0.13);
                    for (const s of [-1, 1]) {
                        // Return the trim and narrow windows around the gable end.
                        const u = cx + s * 0.425 * w;
                        m.box(east ? gold : stone, u, cy, e * 0.87, 0.042 * w, 0.84 * d, e * 0.055);
                        for (const j of [-1, 0, 1]) {
                            m.box(shade, u, cy + j * 0.235 * d, 0.22 * h, 0.028 * w, 0.124 * d, 0.4 * e);
                            m.box(east ? gold : stone, u, cy + j * 0.235 * d, 0.21 * h, 0.04 * w, 0.16 * d, 0.029 * h);
                        }
                    }
                    if (core || w > 14) {
                        const bays = max(3, min(13, Math.round(w / 5)));
                        for (let i = 0; i < bays; i++)
                            for (const side of [-1, 1]) {
                                const bx = x + w * (0.105 + (0.79 * i) / (bays - 1));
                                m.box(
                                    east ? gold : stone,
                                    bx,
                                    cy + side * d * 0.409,
                                    h * 0.13,
                                    min(1, (w / bays) * 0.21),
                                    d * 0.09,
                                    e - 0.13 * h
                                );
                                if (i + 1 < bays)
                                    m.box(
                                        shade,
                                        bx + (0.395 * w) / (bays - 1),
                                        cy + side * d * 0.406,
                                        h * 0.18,
                                        (w / bays) * 0.48,
                                        0.14,
                                        e * 0.66
                                    );
                            }
                    }
                    if (!broken) {
                        if (flat) {
                            m.box(stone, cx, cy, e, w, d, 0.09 * h);
                            for (let i = -1; i < 2; i++)
                                m.dome(roof, cx + i * w * 0.295, cy, e + 0.09 * h, min(0.14 * w, 0.4 * d), 0.2 * h);
                        } else {
                            crown(cx, cy, e, w, d, h * (o.doubleEave ? 0.215 : 0.27));
                            if (o.doubleEave) {
                                m.box(wood, cx, cy, 0.718 * h, 0.76 * w, 0.58 * d, 0.092 * h);
                                crown(cx, cy, 0.81 * h, 0.86 * w, 0.73 * d, h * 0.19);
                            }
                        }
                    }
                    break;
                }
                case 'tower':
                case 'pavilion': {
                    const r = w,
                        tower = op.type === 'tower',
                        h = (o.h ?? r * 2.25) * scale;
                    if (necropolis) {
                        CityMasonry.obelisk(m, x, y, 0, h);
                        break;
                    }
                    const tiers = broken ? 2 : (o.tiers ?? (tower ? 3 : 1));
                    const n = o.oct || east ? 8 : desert ? 12 : 6;
                    const shift = o.lean ? h * 0.16 : 0;
                    const t = (h * 0.82) / tiers;
                    for (let i = 0; i < tiers; i++) {
                        const radius = r * (0.88 - (0.33 * i) / tiers),
                            u = x + (shift * i) / tiers;
                        const z = i * t;
                        m.ring(
                            id === 'city-mudtower' ? 0xbd8453 : wall,
                            u,
                            y,
                            z - 0.22,
                            radius,
                            t * 0.75 + 0.22,
                            radius * 0.91,
                            n
                        );
                        m.ring(stone, u, y, z + t * 0.75, radius, t * 0.07, radius * 1.06, n);
                        m.ring(east ? roof : stone, u, y, z + t * 0.82, radius * 1.19, t * 0.18, radius * 0.79, n);
                        if (core || r > 6)
                            for (let j = 0; j < n; j++) {
                                const ang = (tau * (j + 0.5)) / n,
                                    rr = radius * 0.97 * cos(PI / n);
                                m.box(
                                    shade,
                                    u + rr * cos(ang),
                                    y + rr * sin(ang),
                                    z + t * 0.26,
                                    tower ? r * 0.115 : r * 0.25,
                                    0.17 * r,
                                    t * 0.44,
                                    ang + PI / 2
                                );
                            }
                    }
                    const u = x + (shift * (tiers - 1)) / tiers;
                    if (id === 'tower-clock' && !broken)
                        for (let k = 0; k < 4; k++) {
                            const angle = (k * PI) / 2,
                                X = u + 0.61 * r * cos(angle),
                                Y = y + 0.61 * r * sin(angle);
                            const hub: WonderPoint = [X, Y, h * 0.73];
                            m.beam(
                                gold,
                                [X - 0.14 * r * cos(angle), Y - 0.14 * r * sin(angle), h * 0.73],
                                hub,
                                r * 0.2
                            );
                            m.beam(shade, hub, [X, Y, h * 0.73 + r * 0.16], r * 0.028);
                            m.beam(
                                shade,
                                hub,
                                [X - 0.12 * r * sin(angle), Y + 0.12 * r * cos(angle), h * 0.73 - r * 0.05],
                                r * 0.028
                            );
                        }
                    if (id === 'tower-spiral')
                        for (let j = 0; j < 48; j++) {
                            const a = (j * PI) / 12,
                                rr = r * (0.92 - (0.3 * j) / 48);
                            m.box(
                                gold,
                                x + rr * cos(a),
                                y + rr * sin(a),
                                (h * 0.8 * j) / 48,
                                0.31 * r,
                                r * 0.24,
                                h * 0.041,
                                a + PI / 2
                            );
                        }
                    if (!broken) {
                        if (o.beacon) m.ring(magic ? aqua : gold, u, y, 0.82 * h, 0.41 * r, h * 0.11, 0.41 * r, n);
                        m.ring(
                            roof,
                            u,
                            y,
                            (o.beacon ? 0.93 : 0.82) * h,
                            0.76 * r,
                            h * (magic ? 0.37 : 0.18),
                            0.07 * r,
                            n
                        );
                        m.ring(gold, u, y, (o.beacon ? 1.11 : 1) * h, 0.084 * r, 0.12 * h, 0.01 * r, 6);
                    }
                    break;
                }
                case 'dome': {
                    const h = (o.h ?? w * 1.28) * scale;
                    if (necropolis) {
                        CityMasonry.sanctuary(m, x, y, w * 1.6, w * 1.59, h * 0.78, broken);
                        break;
                    }
                    m.ring(wall, x, y, -0.8, w, h * 0.45 + 0.8, w * 0.93, 20);
                    m.ring(stone, x, y, h * 0.42, w, 0.06 * h, w, 20);
                    for (let i = 0; i < 16; i++) {
                        const t = (tau * i) / 16;
                        m.box(
                            shade,
                            x + w * 0.968 * cos(t),
                            y + w * 0.968 * sin(t),
                            h * 0.08,
                            w * 0.15,
                            w * 0.078,
                            h * 0.28,
                            t + PI / 2
                        );
                    }
                    if (!broken) {
                        m.dome(
                            id === 'magic-fire' ? 0xd78339 : magic ? aqua : desert ? 0x388887 : roof,
                            x,
                            y,
                            0.48 * h,
                            w * 0.91,
                            0.52 * h
                        );
                        m.ring(gold, x, y, h * 0.97, 0.076 * w, 0.19 * h, 0, 8);
                    }
                    break;
                }
                case 'archGate': {
                    const h = (o.h ?? min(24, max(w * 0.63, d * 1.3))) * scale;
                    if (necropolis) {
                        CityMasonry.gate(m, x, y, 0, w, d, h, broken);
                        break;
                    }
                    for (const sign of [-1, 1]) {
                        const u = x + sign * w * 0.36;
                        m.box(stone, u, y, -0.3, 0.3 * w, d, h + 0.3);
                        m.box(wall, u, y, 0.08 * h, 0.31 * w, 1.03 * d, h * 0.66);
                        if (!broken) m.box(stone, u, y, h * 0.68, 0.35 * w, d * 1.1, h * 0.08);
                    }
                    if (!ruined) {
                        m.box(east ? wood : wall, x, y, 0.7 * h, w, d, h * 0.3);
                        m.box(gold, x, y, 0.81 * h, 1.08 * w, d * 1.07, h * 0.045);
                        if (east) crown(x, y, h, 1.14 * w, d * 1.28, h * 0.24);
                        else m.box(stone, x, y, h, w * 1.12, d * 1.08, 0.08 * h);
                    }
                    break;
                }
                case 'pyramid': {
                    const h = (o.h ?? w * 0.59) * scale;
                    if (o.kind === 'smooth') {
                        CityMasonry.pyramid(m, x, y, w, h, principal, o.capAccent !== false, broken, plan.seed + op.id);
                        break;
                    }
                    const steps = max(2, o.tiers ?? 5),
                        ziggurat = o.kind === 'ziggurat',
                        tomb = o.kind === 'frustum';
                    // End each tier under its cap. Coincident top faces of different
                    // colours otherwise compete in the depth buffer as the view moves.
                    const depth = h / steps,
                        cap = depth * 0.1;
                    let landing = 0;
                    for (let i = 0; i < steps; i++) {
                        const side = w * (1 - (0.72 * i) / steps),
                            top = side - (w * 0.32) / steps,
                            z = i * depth;
                        m.box(
                            tomb ? 0x978055 : ziggurat ? 0xc48451 : stone,
                            x,
                            y,
                            z - 0.25,
                            side,
                            side,
                            depth - cap + 0.25,
                            0,
                            top,
                            top
                        );
                        const lip = top + min(1.2, 0.024 * w);
                        landing = lip / 2;
                        m.box(tomb ? leaf : ziggurat ? 0x58818a : wall, x, y, z + depth - cap, lip, lip, cap);
                        if (ziggurat && !broken) {
                            const n = max(2, Math.round(side / 6));
                            for (let j = 1; j < n; j++)
                                for (const s of [-1, 1]) {
                                    const u = (j / n - 0.5) * top,
                                        t = s * (top + side) * 0.25;
                                    m.box(0xdcaa72, x + u, y + t, z, 1.4, 2, depth * 0.85, 0, 1, 1);
                                    m.box(0xdcaa72, x + t, y + u, z, 2, 1.4, depth * 0.85, 0, 1, 1);
                                }
                        }
                    }
                    if (!tomb && !plan.lost)
                        for (const side of o.stairSides ?? ['south']) {
                            const angle = { south: 0, west: PI / 2, north: PI, east: -PI / 2 }[side];
                            // Match the flight and both rails to the outer edge of the top
                            // landing so they never disappear into the upper terraces.
                            const n = min(54, max(18, Math.round(h / 1.35))),
                                foot = w * 0.55,
                                run = (foot - landing) / n;
                            for (let i = 0; i < n; i++) {
                                if (damaged && (i * 7 + op.id) % 17 < (ruined ? 5 : 2)) continue;
                                const r = foot - run * (i + 0.5);
                                m.box(
                                    wall,
                                    x - r * sin(angle),
                                    y + r * cos(angle),
                                    -0.11,
                                    w * 0.144,
                                    run,
                                    (h * (i + 1)) / n + 0.22,
                                    angle
                                );
                            }
                            if (damaged) continue;
                            for (const s of [-1, 1]) {
                                const u = s * w * 0.077 * cos(angle),
                                    v = s * w * 0.077 * sin(angle);
                                m.beam(
                                    stone,
                                    [x + u - foot * sin(angle), y + v + foot * cos(angle), 0.28],
                                    [x + u - landing * sin(angle), y + v + landing * cos(angle), h + 0.48],
                                    w * 0.009
                                );
                            }
                        }
                    if (o.topShrine && !broken) {
                        m.box(wall, x, y, h, w * 0.22, w * 0.18, h * 0.2);
                        m.box(shade, x, y + 0.09 * w, h, w * 0.057, 0.33, h * 0.15);
                        if (ziggurat) {
                            m.box(0x3d7181, x, y, h * 1.2, w * 0.25, w * 0.205, h * 0.043);
                            m.box(gold, x, y, h * 1.243, w * 0.248, w * 0.204, h * 0.014);
                        } else crown(x, y, h * 1.2, w * 0.22, w * 0.19, h * 0.084);
                    }
                    break;
                }
                case 'mound':
                    m.dome(leaf, x, y, -0.3, w, min(o.h ?? 0.52 * w, w * 0.84) * scale);
                    break;
                case 'treeRaw':
                    if (necropolis) {
                        CityMasonry.palm(m, x, y, w);
                        break;
                    }
                    tree(x, y, 0, w * (id === 'sanc-tree' && core ? 1.7 : 1));
                    break;
                case 'monolith': {
                    const h = d * scale;
                    if (id === 'monu-colossus' && principal) {
                        const bronze = 0x64938a;
                        m.box(stone, x, y, -0.4, w * 1.72, w * 1.36, 0.21 * h + 0.4);
                        for (const i of [-1, 1]) {
                            m.beam(bronze, [x + i * w * 0.28, y, h * 0.21], [x + i * w * 0.13, y, h * 0.55], w * 0.142);
                            m.beam(
                                bronze,
                                [x + i * w * 0.32, y, 0.74 * h],
                                [x + i * w * 0.49, y, 0.74 * h + i * 0.24 * h],
                                w * 0.105
                            );
                        }
                        m.ring(bronze, x, y, h * 0.48, 0.28 * w, 0.32 * h, 0.44 * w, 8, 0.22 * w);
                        m.ring(bronze, x, y, h * 0.8, 0.176 * w, 0.15 * h, 0.23 * w, 8);
                        m.ring(gold, x, y, h * 0.94, 0.28 * w, h * 0.06, 0.16 * w, 8);
                    } else {
                        m.box(stone, x, y, -0.35, w, w, h + 0.35, 0, w * 0.75, w * 0.74);
                        if (magic) m.ring(aqua, x, y, h, w * 0.6, w, 0, 5);
                    }
                    break;
                }
                case 'colonnade': {
                    const length = Math.hypot(w - x, d - y),
                        count = min(40, max(2, Number(op.args[4]) || 3)),
                        r = Number(op.args[5]) || 0.7,
                        h = r * 7 * scale;
                    for (let i = 0; i < count; i++) {
                        const t = i / (count - 1);
                        if (damaged) {
                            const u = x + t * (w - x),
                                v = y + t * (d - y);
                            const remains = ((i * 29 + op.id + plan.seed) % 17) / 17;
                            m.ring(stone, u, v, -0.25, r, 0.25 + h * (0.16 + remains), r * 0.87, 8);
                            if (remains < 0.45)
                                m.beam(stone, [u + r, v + r, r], [u + 2 * r, v + 4 * r, r * 0.8], r * 0.84);
                            continue;
                        }
                        if (necropolis) CityMasonry.column(m, x + t * (w - x), y + t * (d - y), 0, h, r);
                        else m.ring(wall, x + t * (w - x), y + t * (d - y), -0.25, r, h + 0.25, r * 0.83, 6);
                    }
                    if (!broken)
                        m.box(
                            east ? roof : stone,
                            (x + w) / 2,
                            (y + d) / 2,
                            h,
                            length + r * 2,
                            r * 2.8,
                            r * 1.35,
                            Math.atan2(d - y, w - x)
                        );
                    break;
                }
                case 'courtyardEnclosure':
                case 'placeCourtyardSafe': {
                    // The courtyard plan's zero height refers to the paving, not the surrounding walls.
                    const small = op.type === 'placeCourtyardSafe',
                        size = o.wallW ?? 2,
                        h = (o.h || size * 1.5) * scale;
                    const side = (u: number, v: number, b: number, t: number, name: string) => {
                        const gate = o.doors?.includes(name) ?? name === 'south';
                        const width = gate ? b * (0.5 - (o.doorRatio ?? 0.25) / 2) : b;
                        for (const sign of gate ? [-1, 1] : [0]) {
                            const k = sign * (b - width) * 0.5,
                                X = u + cos(t) * k,
                                Y = v + sin(t) * k;
                            if (damaged) {
                                const n = min(18, max(3, Math.ceil(width / 6)));
                                const step = width / n;
                                for (let j = 0; j < n; j++) {
                                    const off = (j + 0.5 - n / 2) * step;
                                    const keep = 0.5 + 0.5 * sin(plan.seed + X + Y * 0.37 + j * 1.54);
                                    if (keep < (ruined ? 0.32 : 0.12)) continue;
                                    m.box(
                                        stone,
                                        X + cos(t) * off,
                                        Y + sin(t) * off,
                                        -0.35,
                                        step,
                                        size,
                                        0.35 + h * (0.54 + keep),
                                        t,
                                        step * 0.94,
                                        size * 0.83
                                    );
                                }
                                continue;
                            }
                            m.box(wall, X, Y, -0.25, width + size * 0.5, size, h + 0.25, t);
                            if (!broken)
                                m.box(roof, X, Y, h, width + size * 0.6, size * 1.3, h * 0.24, t, width, size * 0.4);
                        }
                    };
                    side(cx, y, w, 0, 'north');
                    side(cx, y + d, w, 0, 'south');
                    side(x, cy, d, PI / 2, 'west');
                    side(x + w, cy, d, PI / 2, 'east');
                    if (small && damaged) {
                        CityRuins.hall(m, cx, cy - d * 0.24, w * 0.78, d * 0.29, h * 1.9, p, ruined);
                    } else if (small) {
                        m.box(wall, cx, cy - d * 0.24, 0, w * 0.78, d * 0.29, h * 1.3);
                        if (!broken) crown(cx, cy - d * 0.24, h * 1.3, w * 0.8, d * 0.31, h * 0.6);
                    }
                    break;
                }
                case 'wallSegSolid':
                case 'wallPolyline': {
                    const pts = op.args[0] as number[];
                    for (let i = 2; i < pts.length; i += 2) {
                        const x0 = pts[i - 2],
                            y0 = pts[i - 1],
                            dx = pts[i] - x0,
                            dy = pts[i + 1] - y0;
                        m.box(
                            stone,
                            x0 + dx * 0.5,
                            y0 + dy * 0.5,
                            -0.3,
                            Math.hypot(dx, dy),
                            y,
                            1.5 * y * scale + 0.3,
                            Math.atan2(dy, dx)
                        );
                    }
                    break;
                }
                case 'stoneCircle': {
                    const count = o.stones ?? 12,
                        h = w * 0.39 * scale;
                    for (let i = 0; i < count; i++) {
                        const t = (i * tau) / count;
                        const u = x + w * cos(t),
                            v = y + w * sin(t);
                        m.box(stone, u, v, -0.4, w * 0.115, w * 0.147, h + 0.4, t, w * 0.106, w * 0.124);
                        if (o.lintels && !broken)
                            m.beam(
                                wall,
                                [u, v, h],
                                [x + w * cos(t + tau / count), y + w * sin(t + tau / count), h],
                                w * 0.067
                            );
                    }
                    m.ring(magic ? aqua : wall, x, y, -0.1, w * 0.48, 0.7, w * 0.43, 16);
                    break;
                }
                case 'terraceStack': {
                    const count = Number(op.args[4]),
                        h = min(w, d) * 0.097 * scale;
                    for (let i = 0; i < count; i++) {
                        const b = w * (1 - (0.73 * i) / count),
                            t = d * (1 - (0.73 * i) / count),
                            z = h * (i + 1);
                        m.box(stone, x, y, z - h - 0.2, b, t, h + 0.2, 0, b * 0.953, t * 0.953);
                        m.box(leaf, x, y, z, b * 0.97, t * 0.97, 0.43);
                        for (const s of [-1, 1])
                            for (let j = -1; j <= 1; j++)
                                tree(x + b * 0.39 * j, y + s * t * 0.42, z + 0.31, min(4, b * 0.061));
                    }
                    if (o.hasPool) m.box(aqua, x, y, h * count + 0.43, w * 0.18, d * 0.18, 0.08);
                    break;
                }
                case 'crystalPit': {
                    // A stepped rim with an open centre, then three faceted crystals.
                    const tint = parseInt(String(op.args[3]).slice(1), 16);
                    m.ring(0x392e39, x, y, -0.35, w, 0.45, w, 16);
                    for (let i = 0; i < 3; i++) {
                        const r = w * (1 - i * 0.16);
                        m.ring([0x947155, 0x765348, 0x563f3b][i], x, y, 0.1, r, w * (0.22 - i * 0.06), r * 0.83, 16, r, 0, false);
                    }
                    for (const side of [-1, 0, 1]) {
                        const u = x + side * w * 0.24, h = w * (side === 0 ? 0.83 : 0.48 + 0.09 * side);
                        m.ring(tint, u, y, 0.06, w * 0.105, h, w * 0.122, 5);
                        m.ring(0xc1f6fb, u, y, h + 0.06, w * 0.122, w * 0.19, 0, 5);
                    }
                    break;
                }
                case 'gardenPool': {
                    if (op.zone === 'civic') {
                        m.box(stone, cx, cy, -0.45, w, d, 0.63);
                        m.box(aqua, cx, cy, 0.18, w * 0.91, d * 0.87, 0.045);
                    }
                    const n = o.bridges ?? 0;
                    if (base > 0) m.box(aqua, cx, cy, 0, w * 0.95, d * 0.91, 0.08);
                    for (let i = 0; i < n; i++) {
                        const u = x + (w * (i + 1)) / (n + 1),
                            b = min(5, (w * 0.51) / n);
                        m.box(wall, u, cy, 0.14, b, d * 1.05, 0.53);
                        for (const s of [-1, 1]) m.box(stone, u + s * 0.46 * b, cy, 0.67, b * 0.088, d * 1.06, 0.58);
                    }
                    if (id === 'magic-tree' && core) tree(cx, cy, 0, min(w, d) * 0.43, aqua);
                    if (o.trees)
                        for (const s of [-1, 1])
                            for (let i = 1; i <= 4; i++) tree(x + (w * i) / 5, cy + d * 0.54 * s, 0, min(w, d) * 0.086);
                    break;
                }
                case 'bastion':
                    m.ring(stone, x, y, -0.7, w * 0.5, d * 0.45 * scale + 0.7, w * 0.43, 6, d * 0.5);
                    break;
                case 'stair':
                    if (necropolis && core) break;
                    for (let i = 0; i < 6; i++)
                        m.box(stone, cx, y + (d * (i + 0.5)) / 6, -0.2, w, d / 6, 0.2 + (6 - i) * 0.23);
                    break;
                case 'geoglyph': {
                    // The surveyed earthwork remains on the ground. Mark its perimeter with low cairns.
                    for (let i = 0; i < 16; i++)
                        m.ring(
                            stone,
                            x * cos((i * tau) / 16),
                            x * sin((i * tau) / 16),
                            -0.25,
                            x * 0.015,
                            x * 0.022,
                            0,
                            5
                        );
                    break;
                }
                default:
                    cityWonderStructure(m, plan, op, p);
            }
            if (damaged && m.data.length > start && op.type !== 'terrace' && op.type !== 'treeRaw')
                CityRuins.weather(m, start, plan, op, base);
        }
        return m;
    }
    class Layer {
        private gl: WebGL2RenderingContext;
        private shader: WebGLProgram;
        private shadow: WebGLUniformLocation | null;
        private finish: WebGLUniformLocation | null;
        private batches: {
            vao: WebGLVertexArrayObject;
            buffer: WebGLBuffer;
            count: number;
            finish: number;
            bounds: TerrainRect;
        }[] = [];
        constructor(
            gl: WebGL2RenderingContext,
            program: CityProgram,
            plans: WonderPlan[],
            tradition: string,
            structure?: Mesh,
            mods?: SceneStyle
        ) {
            this.gl = gl;
            this.shader = program(shader, fragment);
            this.shadow = gl.getUniformLocation(this.shader, 'castShadow');
            this.finish = gl.getUniformLocation(this.shader, 'finish');
            const upload = ({ data, left, right, top, bottom }: Mesh, proto: string) => {
                if (!data.length) return;
                const vao = gl.createVertexArray()!,
                    buffer = gl.createBuffer()!;
                gl.bindVertexArray(vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
                for (let i = 0; i < 3; i++) {
                    gl.enableVertexAttribArray(i);
                    gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
                }
                const stonework = ![
                    'monu-buddha',
                    'monu-relief',
                    'monu-moai',
                    'monu-colossus',
                    'garden-menagerie',
                    'sanc-tree',
                    'magic-tree'
                ].includes(proto);
                this.batches.push({
                    vao,
                    buffer,
                    finish: proto.startsWith('sea-') ? 2 : proto.startsWith('cave-') ? 3 : Number(stonework),
                    count: data.length / 8,
                    bounds: { left, right, top, bottom }
                });
            };
            for (const plan of plans) upload(build(plan, tradition, mods), plan.proto);
            if (structure) upload(structure, '');
            gl.bindVertexArray(null);
        }
        draw(frame: CitySceneFrame, shadow = false) {
            const { gl, bounds } = frame;
            frame.bind(this.shader);
            gl.disable(gl.CULL_FACE);
            gl.uniform1i(this.shadow, Number(shadow));
            const pad = shadow ? 160 : 0;
            for (const b of this.batches) {
                const { left, right, top, bottom } = b.bounds;
                if (right + pad < bounds.left || left - pad > bounds.right || top - pad > bounds.bottom || bottom + pad < bounds.top) continue;
                gl.uniform1i(this.finish, b.finish);
                gl.bindVertexArray(b.vao);
                gl.drawArrays(gl.TRIANGLES, 0, b.count);
            }
            gl.bindVertexArray(null);
        }
        dispose() {
            for (const b of this.batches) {
                this.gl.deleteVertexArray(b.vao);
                this.gl.deleteBuffer(b.buffer);
            }
            this.gl.deleteProgram(this.shader);
        }
    }
    type CourtOp = Pick<WonderOp, 'type' | 'args'>;
    type CivicBlock = CityBuildingLayout['blocks'][number] & {
        id: number;
        courtFrame?: WonderFrame & { w: number; d: number };
        remains?: { state: string };
        civicAssembly?: { culture: string; mat: string; ops: CourtOp[]; kept: CourtOp[] };
    };
    // Deep halls and railway stations have dedicated geometry.
    function civicCourt(kind: string | undefined) {
        return !!kind && kind !== 'rail-station' && !kind.startsWith('deep-');
    }
    function paving(op: CourtOp) {
        return op.type === 'road' || (op.type === 'terrace' && (op.args[4] as Options)?.paving === true);
    }
    function plans(r: CityGroundRenderer) {
        const { TownWonderGrounds } = globalThis as typeof globalThis & {
            TownWonderGrounds: {
                scenePlans(renderer: CityGroundRenderer, sk: CityGroundRenderer['sk'], input: unknown): WonderPlan[];
            };
        };
        const list = TownWonderGrounds.scenePlans(r, r.sk, r.wonderInput);
        if (!r.sk) return list;
        for (const block of r.sk.blocks as readonly CivicBlock[]) {
            const { courtFrame: frame, civicAssembly: kit, wonderQuarter: proto } = block;
            if (!frame || !kit || !proto || !civicCourt(proto)) continue;
            const add = (parts: CourtOp[], state: string) => {
                const ops = parts.filter(op => !paving(op)).map((op, id) => ({ ...op, id, zone: 'civic' }));
                if (!ops.length) return;
                list.push({
                    frame, plot: { ...frame, bw: frame.w * 2, bd: frame.d * 2 },
                    culture: kit.culture, material: kit.mat, seed: block.id + 1, proto, state, ops
                });
            };
            add(kit.ops, block.remains?.state ?? 'whole');
            add(kit.kept, 'whole');
        }
        return list;
    }
    function frameOf(plan: WonderPlan, op: WonderOp) {
        const {x, y, angle} = plan.frame;
        const u = op.turn?.x ?? 0, v = op.turn?.y ?? 0;
        return { x: x + u*cos(angle) - v*sin(angle), y: y + u*sin(angle) + v*cos(angle), angle: angle + (op.turn?.angle ?? 0) };
    }

    // Surveyed, free-standing landmarks have room for a landform. In a town
    // the neighbouring streets and residential plots keep their own grade.
    function siteTerrain(r: CityGroundRenderer, plans: WonderPlan[], mesh: CityHeightGrid): CityHeightGrid {
        if (!r.sk || !plans.length) return mesh;
        const n = Math.sqrt(mesh.heights.length), step = 2*mesh.half/(n - 1 - 2*mesh.rim);
        const original = mesh.heights;
        let heights = original;
        for (const plan of plans) {
            const peak = plan.proto === 'palace-peak', fort = plan.proto === 'fort-cliff',
                temple = plan.proto === 'sanc-cliff', pits = plan.proto === 'tomb-terracotta';
            // A stepwell has a sunken court, even on an urban block. Only
            // excavate inside the measured well, never the neighbouring street.
            const well = plan.proto==='monument-stepwell';
            if (!well && (r.sk.blocks.length || (!peak && !fort && !temple && !pits))) continue;
            const modeledCliff = hasCliffFort(plan);
            for (const op of plan.ops) {
                if (well && !(op.type==='districtBuilding' && (op.args[4] as LandmarkLot).kind==='well')) continue;
                if (!well && (op.zone !== 'core' || op.type !== (fort ? 'courtyardEnclosure' : peak ? 'terraceStack' : temple ? 'cliffFacade' : 'hall'))) continue;
                const f = frameOf(plan,op), [x,y,w,d] = op.args.map(Number);
                if (!(w > 0 && d > 0)) continue;
                if (heights === original) heights = original.slice();
                const a = cos(f.angle), b = sin(f.angle);
                const cx = x + (fort || pits ? w/2 : 0), cy = y + (fort || pits ? d/2 : 0);
                const i0 = (n-1)/2 + (f.x + cx*a - cy*b)/step, j0 = (n-1)/2 + (f.y + cx*b + cy*a)/step;
                const ci = max(0, min(n - 1, Math.round(i0))), cj = max(0, min(n - 1, Math.round(j0)));
                const base = original[cj * n + ci];
                if (!Number.isFinite(base)) continue;
                const span = Math.ceil((max(w,d)*1.5+75)/step);
                for (let j = max(0,Math.floor(j0-span)); j <= min(n-1,j0+span); j++)
                    for (let i = max(0,Math.floor(i0-span)); i <= min(n-1,i0+span); i++) {
                        const u = ((i-i0)*a+(j-j0)*b)*step, v = ((j-j0)*a-(i-i0)*b)*step;
                        const k = j*n+i, old = original[k];
                        if (well) {
                            const lot=op.args[4] as LandmarkLot;
                            const e=max(Math.abs(u)/w,Math.abs(v+d*.043)/d);
                            const floor=base-LandmarkRuins.wellDepth(LandmarkBuildings.condition(plan.state,plan.lost))*lot.h;
                            if(e<.48)heights[k]=min(old, floor+(old-floor)*max(0,(e-.227)/.253));
                            continue;
                        }
                        if (temple) {
                            const r=Math.hypot(u/(w*.74),(v+1.55*d)/(d*1.57));
                            if(r<1.28){
                                const shoulder=max(0,1-r*.79);
                                const lift=(1-cos(shoulder*PI))*.5*(d*1.47+3.6*sin(u*.17+v*.051)+1.9*cos(v*.35));
                                heights[k]=old+lift;
                            }
                            continue;
                        }
                        if (modeledCliff) {
                            // Keep the terrain under the faceted rock skin.
                            const radius=Math.hypot(u/(w*.485),v/(d*.485));
                            if (radius<1) heights[k]=old+(base+61-old)*min(1,(1-radius)/.33);
                            continue;
                        }
                        if (pits) {
                            const inside = min(w/2-Math.abs(u),d/2-Math.abs(v));
                            if (inside > -step*.2) heights[k] = old + (base-4.6-old)*min(1,inside/step+.2);
                            continue;
                        }
                        const variation = sin(.088*u+.048*v)*.045 + cos(.15*v-.072*u)*.04 + sin(u*.22+v*.18)*.021;
                        const dx = Math.abs(u)/(w*.5+(peak ? 28 : 10));
                        const dy = Math.abs(v-(peak ? 12 : 0))/(d*.5+(peak ? 26 : 10));
                        const radius = Math.pow(dx**6+dy**6,1/6);
                        const edge = radius + max(0,min(1,(radius-.85)*5))*variation + (fort && v>38 && Math.abs(u)<36 ? .04 : 0);
                        const slope = max(0,min(1,(edge-1)/(fort ? .28 : .36)));
                        if (slope >= 1) continue;
                        const rise = fort ? 61 : 86;
                        const shoulder = max(0,1-slope*2.2);
                        const taper = (.62*shoulder*shoulder + .38*(1-slope)**2)
                            * (peak ? max(0,min(1,(w*.5+40-Math.abs(u))/10,(d*.5+30-Math.abs(v))/8)) : 1);
                        heights[k] = (base+rise)*taper+old*(1-taper);
                    }
            }
        }
        return heights === original ? mesh : {...mesh, heights};
    }
    // Cut the pools, island channels and port mouth in the same water mask
    // as the coastline. The terrain pass shades banks and renders the water.
    function waterMask(c: CanvasRenderingContext2D, r: CityGroundRenderer) {
        if (!r.sk || !r.wonderInput) return;
        for (const plan of plans(r)) {
            const id = plan.proto;
            for (const op of plan.ops) {
                if (op.zone !== 'core' || !['roundHarbor','gardenPool','terraceStack','courtyardEnclosure','cliffFacade'].includes(op.type)) continue;
                const f = frameOf(plan,op), [x,y,w,d] = op.args.map(Number);
                c.save();
                c.translate(f.x,f.y); c.rotate(f.angle);
                c.fillStyle = c.strokeStyle = '#fff';
                if (op.type === 'roundHarbor' && id === 'harbor-cothon') {
                    const {entranceAngle:a} = op.args[3] as {entranceAngle:number};
                    c.beginPath(); c.arc(x,y,w*.82,0,tau); c.fill();
                    c.translate(x,y); c.rotate(a);
                    c.beginPath(); c.moveTo(w*.64,-w*.17); c.lineTo(w*1.14,-w*.21);
                    c.lineTo(w*3.2,-w*1.32); c.lineTo(w*3.2,w*1.32);
                    c.lineTo(w*1.14,w*.21); c.lineTo(w*.64,w*.17); c.fill();
                } else if (id === 'tomb-island' && op.type === 'gardenPool' && x < 0) {
                    const r = w*1.57;
                    c.beginPath();
                    c.ellipse(-r*.13,-d*.21,r*1.17,d*1.08,0,0,tau);
                    c.closePath();
                    for(let i=0;i<=96;i++){
                        const t=i*PI/48,q=1+.042*sin(5*t)+.027*cos(9*t);
                        const a=-r*.13+r*.89*q*cos(t),b=-d*.21+d*.80*q*sin(t);
                        if(i===0)c.moveTo(a,b); else c.lineTo(a,b);
                    }
                    c.fill('evenodd');
                } else if (op.type === 'gardenPool' && ['palace-water','sanc-sea','garden-floating','garden-myriad','palace-hanging'].includes(id)) {
                    if (id === 'sanc-sea') {
                        // Join the sanctuary to the nearest surveyed inlet.
                        let len=Infinity,u=0,v=0;
                        for (const {pts} of r.sk.water) for(let i=0;i<pts.length;i+=2){
                            const a=pts[i]-f.x,b=pts[i+1]-f.y,distance=Math.hypot(a,b);
                            if(distance<len){len=distance;u=a*cos(f.angle)+b*sin(f.angle);v=b*cos(f.angle)-a*sin(f.angle);}
                        }
                        if(len<w*5){
                            c.beginPath(); c.moveTo(0,-d*.54);
                            c.bezierCurveTo(u*.5,-d*.6,u*.69,v*.62,u*1.21,v*1.21);
                            c.lineWidth=w*.88; c.stroke();
                            c.beginPath(); c.ellipse(u*.84,v*.65,w*.89,w*.65,.65,0,tau); c.fill();
                        }
                    }
                    const tidal = id === 'palace-water' || id === 'sanc-sea';
                    c.beginPath();
                    if (tidal) c.roundRect(x-.35*w,y-.35*d,w*1.7,d*2.67,w*.26);
                    else c.roundRect(x,y,w,d,min(w,d)*.08);
                    c.fill();
                } else if (!r.sk.blocks.length && (id === 'palace-peak' && op.type === 'terraceStack' || id === 'fort-cliff' && op.type === 'courtyardEnclosure' || id === 'sanc-cliff' && op.type === 'cliffFacade')) {
                    const fort = id === 'fort-cliff';
                    c.fillStyle='#000'; c.beginPath();
                    c.ellipse(x+(fort?w/2:0),y+(fort?d/2:0),w*(fort?.87:1.44),d*(fort?.98:2.24),0,0,tau);
                    c.fill();
                }
                c.restore();
            }
        }
    }
    return { Mesh, build, plans, Layer, civicCourt, paving, siteTerrain, waterMask };
})();
