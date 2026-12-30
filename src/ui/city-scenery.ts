// All coordinates and dimensions are in town metres. Walls, openings and
// parapets share the same measured street cut as the plan view.
interface CitySceneryWall {
    pts: ArrayLike<number>;
    w: number;
    closed: boolean;
    kind: string;
    openings?: { edge: number; x: number; y: number; width: number }[];
}
interface CitySceneryLayout {
    terrainImage?: { buttress?: { stem?: {cx:number;cy:number} } };
    half: number;
    params: { wonderCityForm?: string; axes: { culture: string }; tradition: string };
    blocks: readonly { kind: number; role?: string; estateUse?: string; courtFrame?: unknown }[];
    roads: CityFieldLayout['roads'];
    water: CityWaterLayout['water'];
    creeks: CityWaterLayout['creeks'];
    cityDetails: readonly {
        trees: Float32Array;
        lots: Float32Array;
        lotOff: Uint32Array;
        parts: Float32Array;
        stalls: Float32Array;
        walls: Float32Array;
        lanes: Float32Array;
        doors: Float32Array;
        yards: Float32Array;
        yardKind: Uint8Array;
    }[];
    city: { kind: string; palisade?: boolean } | null;
    landscape: { canopy: string; zone: string; cover: string; realm?: string; realmShare?: number };
    deep?: { cave: boolean; colonies: Float32Array };
    trees: Float32Array;
    bridges: { pts: ArrayLike<number>; w: number; kind?: string }[];
    aqueduct?: {
        src: number[];
        tank: number[];
        grade: number[];
        spans: { line: number[]; arc: boolean; pier: boolean }[];
        feed: number[][];
    } | null;
    fort: {
        moats: NonNullable<CityWaterLayout['fort']>['moats'];
        wallW: number;
        walls: CitySceneryWall[];
        towers: Float32Array;
        features: {
            kind: string;
            x?: number;
            y?: number;
            ang?: number;
            main?: boolean;
            innerGate?: boolean;
            seatGate?: boolean;
            courtGate?: string | boolean;
            wallW?: number;
            seatKeep?: boolean;
            s?: number;
            passageWidth?: number;
            cheeks?: number[][];
            banks?: number[][];
        }[];
    } | null;
}

type CityColonyForm = 'outcrop' | 'crystal' | 'fungus' | 'frond' | 'sponge' | 'tableCoral' | 'antler';
type CitySceneryForm =
    | CityColonyForm
    | 'shadow'
    | 'block'
    | 'bastion'
    | 'hip'
    | 'spire'
    | 'drum'
    | 'tree'
    | 'arch'
    | 'merlon'
    | 'bridge'
    | 'eaves';

class CityScenery {
    private readonly gl: WebGL2RenderingContext;
    private readonly shader: WebGLProgram;
    private treeOverview = 0;
    private treeMid = 0;
    private readonly colonyOverview = new Map<CitySceneryForm, number>();
    private readonly shapes = new Map<CitySceneryForm, { buffer: WebGLBuffer; vertices: number }>();
    private readonly batches: {
        bounds: TerrainRect;
        vao: WebGLVertexArrayObject;
        instances: WebGLBuffer;
        vertices: number;
        count: number;
        form: CitySceneryForm;
    }[] = [];

    // Packed by deepLandscape in six local shades per habitat. Both views use the same form,
    // highlight colour and occupied radius. Neighbouring shades should still read as one bed.
    private static readonly habitats: [CityColonyForm, number, number, number[]][] = [
        ['outcrop', 0.82, 0.89, [0x6e6060, 0x756361, 0x806c66, 0x87726a, 0x917c70, 0x998475]],
        ['crystal', 1.36, 1.04, [0x76929f, 0x789fa9, 0x81afb4, 0x86bbb6, 0x9fc8bd, 0xb0ccbd]],
        ['frond', 0.55, 0.94, [0x557867, 0x68816c, 0x73896b, 0x828d6a, 0x929771, 0x9c9c70]],
        ['fungus', 0.72, 0.84, [0x945b4d, 0xa15f4b, 0xb26d51, 0xbd7f57, 0xc88f5f, 0xd0a273]],
        ['fungus', 0.46, 0.75, [0x836654, 0x927258, 0xa28063, 0xad9275, 0xbfa485, 0xc6b294]],
        ['crystal', 0.78, 0.91, [0x847793, 0x90839e, 0x968fa7, 0x9e9eb1, 0x9faeb9, 0xa6beba]],
        ['outcrop', 0.72, 0.89, [0x365d67, 0x3a656b, 0x416f72, 0x507876, 0x5e827d, 0x688a7c]],
        ['tableCoral', 1.12, 0.78, [0xb06165, 0xc36d6b, 0xcd796e, 0xd68876, 0xdf9b7e, 0xe0a985]],
        ['frond', 0.79, 0.94, [0x236763, 0x2b7870, 0x378876, 0x45967a, 0x559e7a, 0x74a580]],
        ['tableCoral', 0.68, 0.73, [0x9f7558, 0xb28659, 0xc09260, 0xcfa36b, 0xd2b177, 0xdbc08d]],
        ['sponge', 0.64, 0.97, [0x886277, 0x996878, 0xa97377, 0xb8847a, 0xc49380, 0xcca58d]],
        ['antler', 1.23, 1.06, [0xb55c57, 0xc56255, 0xd57159, 0xe2825e, 0xe79868, 0xecab75]]
    ];

    static colonyStyle(cave: boolean, index: number) {
        const [form, height, spread, palette] = this.habitats[(cave ? 0 : 6) + Math.floor(index / 6)];
        return { form, height, spread, color: palette[index % 6] };
    }

    // Geometry shared by the wall, coping, crenellations and ground shadow.
    static wallRuns(w: CitySceneryWall) {
        const { pts: p, w: width } = w;
        const runs: { x: number; y: number; c: number; s: number; length: number; start: number; end: number }[] = [];
        for (let i = 0; i < p.length - (w.closed ? 0 : 2); i += 2) {
            const x = p[i],
                y = p[i + 1],
                k = (i + 2) % p.length;
            const dx = p[k] - x,
                dy = p[k + 1] - y;
            const len = Math.hypot(dx, dy);
            if (len < 0.01) continue;
            const c = dx / len,
                s = dy / len;
            const segment = (l: number, r: number) => {
                if (r - l < 0.05) return;
                runs.push({ x: x + c * l, y: y + s * l, c, s, length: r - l, start: 0, end: 0 });
            };
            let from = 0;
            const holes = w.openings
                ?.filter((g) => g.edge === i / 2)
                .map((g) => ({ t: (g.x - x) * c + (g.y - y) * s, half: g.width * 0.5 }))
                .sort((g, b) => g.t - b.t);
            for (const g of holes || []) {
                segment(from, Math.min(len, g.t - g.half));
                from = Math.max(from, g.t + g.half);
            }
            segment(from, len);
        }
        // Only join touching ends after gate cuts. Both sides of the joint share the
        // angle bisector, including the closing vertex of a repeated-endpoint ring.
        for (let i = w.closed ? 0 : 1; i < runs.length; i++) {
            const b = runs[i];
            const prev = runs[(i + runs.length - 1) % runs.length];
            if (Math.hypot(prev.x + prev.c * prev.length - b.x, prev.y + prev.s * prev.length - b.y) > 0.001) continue;
            const turn = (prev.c * b.s - prev.s * b.c) / Math.max(0.2, 1 + prev.c * b.c + prev.s * b.s);
            const limit = Math.min(prev.length, b.length, 15) / (width + 0.28);
            b.start = Math.max(-limit, Math.min(limit, turn));
            prev.end = -b.start;
        }
        return runs;
    }

    constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CitySceneryLayout, mods?:SceneStyle, arch?:SceneArchitecture) {
        this.gl = gl;
        this.shader = program(
            `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 origin;  // centre, base, height
layout(location=3) in vec4 span;    // half dimensions, unit X axis
layout(location=4) in vec2 paint;   // packed sRGB, support
layout(location=5) in vec2 mitres;  // joint offsets or tree crown lift and lean
layout(location=6) in float bark;
uniform vec3 aqueductGrade;
out vec4 tint;
out vec2 locationXY;
out vec3 uv;
flat out float mode;

void main(){
    mat2 rot = mat2(span.zw, -span.w, span.z);
    vec2 local = point.xy * span.xy;
    bool aqueduct = paint.y >= 10.;
    bool bridge = paint.y >= 6. && !aqueduct;
    bool tree=paint.y == -1. || paint.y == -2.;
    float level=point.z;
    if(tree) {
        // Lean the trunk together with its branches. Pollarded street
        // canopies leave the lane open; uneven forest skirts reach lower.
        level+=mitres.x*min(1.,point.z*4.)*(1.-point.z);
        local.x+=mitres.y*level*level;
        if(bark<.5) local.y*=1.+mitres.y*point.x*.43;
    } else if(paint.y <= -3.) {
        // Alter the tilt of the crowns without shifting any rooted footprint.
        level += dot(mitres,point.xy)*smoothstep(.1,.8,point.z);
    } else if(!bridge) local.x += mix(mitres.x,mitres.y,point.x*.5+.5) * local.y;
    vec2 xy = origin.xy + rot * local;
    mode = paint.y;
    // Long segments follow the grade. Rigid pieces sit on their centre sample.
    vec2 foot = mode <= 0. || mode == 5. ? origin.xy : xy;
    // Root each cluster on the local slope, keeping the upper facets and caps rigid.
    if(mode <= -3.) foot = mix(xy,origin.xy,smoothstep(.0,.46,point.z));
    float height = origin.z + origin.w * level;
    // Bridge sections carry the intrados and deck heights of both ends.
    if(bridge) {
        vec2 levels = mix(origin.zw,mitres,point.x*.5+.5);
        height = mix(levels.x,levels.y,point.z);
        mode = paint.y == 6. ? 4. : 1.;
    }
    float ground = cityGround(foot);
    float z = ground + height;
    if(aqueduct) {
        // The trough follows one hydraulic gradient. Only pier feet follow terrain.
        float water = dot(aqueductGrade,vec3(xy,1.))*cityLift;
        z = water + height;
        if(mode == 11.) z = mix(ground-.8,max(ground-.5,z),level);
        height = z - ground;
        mode = mode == 12. ? 1. : 4.;
    }
    gl_Position = cityProject(vec3(xy,z));
    uv = point;
    locationXY = xy;
    if (mode == 2. || mode == 3.) {
        tint = vec4(.16,.17,.10,.24);
    } else {
        uint c = uint(paint.x);
        vec3 rgb = vec3(c>>16u, (c>>8u)&255u, c&255u)/255.0;
        vec3 n = normal / vec3(span.xy, bridge ? 1. : origin.w);
        bool deck = bridge && paint.y >= 8. && normal.z > 0.;
        if(deck) n = vec3(origin.w-mitres.y,0.,2.*span.x);
        n = normalize(vec3(rot*n.xy,n.z));
        vec3 sun = vec3(-.58,-.42,.70);
        if(mode <= -3.) {
            float sunward = dot(n,sun);
            float top = smoothstep(.04,.9,point.z);
            if(mode == -3.) {
                // Translucent-looking mineral faces with pale, luminous points.
                rgb = mix(vec3(.28,.26,.3),rgb,smoothstep(.0,.42,point.z));
                rgb *= .59 + .3*sunward + .28*top;
                rgb += vec3(.27,.34,.39)*smoothstep(.61,1.,point.z);
            } else if(mode == -4.) {
                vec3 stem = vec3(.82,.71,.53);
                rgb = mix(stem,rgb,smoothstep(.56,.64,point.z));
                rgb *= .73 + .26*sunward + .19*top;
                rgb += vec3(.23,.18,.11)*(1.-smoothstep(.01,.105,abs(point.z-.71)));
            } else {
                if(mode == -6.) rgb = mix(vec3(.22,.39,.37),rgb,smoothstep(.08,.24,point.z));
                rgb *= .64 + .25*sunward + .32*top;
                rgb += vec3(.21,.19,.1)*smoothstep(.72,1.,point.z);
            }
        } else if(mode < 0.) {
            if(bark>.5) {
                rgb = vec3(.39,.31,.235) * (.84 + .24*dot(n,sun));
                mode = 0.;
            } else {
                // Each tuft catches light separately over a shared cool understory.
                vec3 crown = normalize(vec3(rot*point.xy,(point.z-.55)*2.8));
                float light = dot(normalize(mix(n,crown,.28)),sun);
                float lit = smoothstep(-.45,.95,light);
                float top = smoothstep(.26,.98,point.z);
                float wash = lit*.64 + top*.36;
                vec3 cool=rgb*vec3(.50,.60,.69)+vec3(.025,.045,.056);
                vec3 tip=rgb*vec3(1.055,1.025,.995)+vec3(.092,.083,.044);
                rgb = mix(cool,tip,wash);
                rgb += vec3(.044,.035,.013)*lit*lit*top;
                if(mode == -2.) {
                    float snow = smoothstep(.54,.85,point.z + .18*n.z);
                    rgb = mix(rgb,vec3(.81,.89,.94)*(.87+.21*light),snow);
                }
            }
        } else {
            rgb *= .78 + .26*dot(n,sun) + .12*point.z;
            if(deck) {
                // The longitudinal station is shared by every span, including the crown.
                mode = paint.y;
                uv = vec3(dot(xy,rot[0]),local.y,span.y);
            } else if(mode >= 4.) {
                // Project the course along the face so the pattern survives terrain subdivisions.
                mode = abs(n.z) < .5 ? 4. : 0.;
                uv = vec3(dot(xy,abs(normal.x)>abs(normal.y)?rot[1]:rot[0]),height,origin.w*(1.-point.z));
            }
        }
        tint = vec4(rgb,1.);
    }
}`,
            `#version 300 es
precision highp float;
${cityWaterGLSL}
${terrainInkGLSL}
in vec4 tint;
in vec2 locationXY;
in vec3 uv;
flat in float mode;
out vec4 color;
void main(){
    color = tint;
    // Drop the ground-plane shadows at the actual waterline, including the
    // square projections of wall towers beside a harbour or a water gate.
    if(mode == 2. || mode == 3.) {
        float weight=mode==3. ? .36*(1.-smoothstep(.13,1.,dot(uv.xy,uv.xy))) : .30;
        color.r=weight*(1.-smoothstep(.15,.56,cityWet(locationXY)));
    }
    if(mode >= 8.) {
        // Slabs run in staggered transverse courses. Keep a full stone at
        // each parapet and let plank seams fade out before they shimmer.
        bool stone = mode == 8.;
        float rim = uv.z-abs(uv.y);
        float px = max(.001,fwidth(uv.y));
        float strip = 1.-smoothstep(.38-px,.38+px,rim);
        vec2 q = vec2(uv.x/(stone ? .80 : .34),uv.y/1.54+.5);
        vec2 aa = max(fwidth(q),vec2(.001));
        q.y += .5*mod(floor(q.x),2.);
        vec2 seam = (1.-smoothstep(vec2(.0),aa+.024,abs(fract(q+.5)-.5)))*(1.-smoothstep(.22,.62,aa));
        float joint = stone ? max(seam.x,seam.y*(1.-strip)) : seam.x;
        float grain = fract(dot(floor(q),stone ? vec2(.384,.713) : vec2(.618,0.)))-.5;
        float border = 1.-smoothstep(.01,.03+px,abs(rim-.38));
        color.rgb *= 1.+(stone ? .062 : .13)*grain*(1.-smoothstep(.23,.61,aa.x))*(1.-strip)
                    -.14*joint-.055*strip-.14*border-.085*(1.-smoothstep(.05,.72,rim));
    }
    if(mode == 4.) {
        // A darker footing and the narrow shadow cast below the coping.
        float base = 1.-smoothstep(.35,1.1,uv.y);
        float eave = 1.-smoothstep(.45,.83,uv.z);
        color.rgb *= 1.-.17*base-.12*eave;
        vec2 q = uv.xy/vec2(1.48,.58);
        vec2 aa = max(fwidth(q),vec2(.001));
        q.x += .5*mod(floor(q.y),2.);
        vec2 edge = abs(fract(q+.5)-.5);
        vec2 fade = 1.-smoothstep(.19,.62,aa);
        vec2 seam = (1.-smoothstep(vec2(0.),aa+vec2(.028,.063),edge))*fade;
        float stone = fract(dot(floor(q),vec2(.382,.703)));
        color.rgb *= 1.+.075*(stone-.5)*fade.x*fade.y-.14*max(seam.x,seam.y);
    }
    if(mode==-1. || mode==-2.) {
        float value=dot(color.rgb,vec3(.30,.55,.15));
        vec3 leaf=mix(vec3(.057,.249,.212),vec3(.686,.808,.356),smoothstep(.18,.68,value));
        float dab=wash(locationXY*1.4+uv.z);
        leaf=mix(leaf,vec3(.055,.203,.177),.68*(1.-smoothstep(.18,.414,value+dab*.21)));
        color.rgb=mix(color.rgb,leaf,.81)+.10*paperTooth()+.15*dab;
    } else if(mode<=-3.) {
        // A mineral wash common to the rocks, coral plates and exposed crystal faces.
        color.rgb += .045*paperTooth()+.058*wash(locationXY*.63+uv.z);
    } else if(mode>=0. && mode!=2. && mode!=3.) {
        color.rgb=printedMasonry(color.rgb,vec3(locationXY,uv.y));
    }
}`
        );

        const batches = new Map<string, { form: CitySceneryForm; data: number[] }>();
        const tile = Math.max(480, sk.half / 3);
        const add = (
            form: CitySceneryForm,
            x: number,
            y: number,
            a: number,
            u: number,
            v: number,
            z: number,
            height: number,
            color: number,
            mode = 0,
            start = 0,
            end = 0
        ) => {
            const cell = mode <= -3 ? tile * 1.5 : tile;
            const key = mode < 0 || mode === 3 ? `${form}/${Math.floor(x / cell)}/${Math.floor(y / cell)}` : form;
            let batch = batches.get(key);
            if (!batch) batches.set(key, (batch = { form, data: [] }));
            batch.data.push(x, y, z, height, u, v, Math.cos(a), Math.sin(a), color, mode, start, end);
        };
        const shade = (x: number, y: number, a: number, u: number, v: number, h: number) => {
            const c = Math.cos(a),
                s = Math.sin(a);
            add(
                'shadow',
                x + h * 0.36,
                y + h * 0.26,
                a,
                u + h * Math.abs(0.36 * c + 0.26 * s),
                v + h * Math.abs(0.26 * c - 0.36 * s),
                0.12,
                0,
                0,
                2
            );
        };

        const { fort, city } = sk;
        const east = sk.params.axes.culture === 'east',
            dry = sk.params.axes.culture === 'mideast';
        const wood = city?.palisade;
        const gleam = sk.params.wonderCityForm === 'city-gleam';
        const wall = mods?.ink('walls') ?? (gleam ? 0xf7ecd9 : sk.deep
            ? sk.deep.cave
                ? 0x625562
                : 0x31576a
            : wood
              ? 0x977154
              : dry
                ? 0xd4b184
                : east
                  ? 0xaea696
                  : 0xbbae9b);
        const trim = gleam ? 0xe5b246 : sk.deep ? (sk.deep.cave ? 0xb68c62 : 0x9ccdc4) : wood ? 0xc39971 : dry ? 0xe8cd9f : 0xd1c4ac;
        const curtain = wood ? 1 : 4,
            masonry = wood ? 0 : 5;
        const [, baseTile, beam] = TerrainArchitecture.colors[sk.params.tradition] ?? TerrainArchitecture.colors.east;
        const roof = arch?.roof ?? (gleam ? 0xe5b545 : baseTile);
        const frame = east ? 0xb4492c : wood ? beam : 0xe3c999;
        const wallScale = mods?.scale('wallHeight') ?? 1;
        const wallHeight = (w: number) => wallScale * (wood ? 3.8 : Math.min(13, 2.5 + w * (east ? 0.92 : 1.25)));

        // A structural cap, window band and oversailing tiled roof. Main
        // gateways have a second lantern storey, side gates a single one.
        const pavilion = (x: number, y: number, a: number, u: number, v: number, z: number, tall: boolean) => {
            for (let j = 0; j < (tall ? 2 : 1); j++) {
                const h = Math.min(5.1, 1.7 + v * 0.43);
                add('block', x, y, a, u * 0.8, v * 0.8, z, h, frame);
                add('block', x, y, a, u * 0.81, v * 0.81, z + h * 0.31, h * 0.5, 0x49352c);
                for (const side of [-1, 1]) {
                    for (let i = -2; i <= 2; i++) {
                        const dx = i * u * 0.38,
                            dy = side * v * 0.81;
                        add(
                            'block',
                            x + dx * Math.cos(a) - dy * Math.sin(a),
                            y + dx * Math.sin(a) + dy * Math.cos(a),
                            a,
                            0.16,
                            0.16,
                            z,
                            h,
                            frame
                        );
                    }
                }
                add('block', x, y, a, u * 0.91, v * 0.91, z + h - 0.47, 0.25, 0xe3a14e);
                add('block', x, y, a, u, v, z + h - 0.24, 0.31, 0x863422);
                add('eaves', x, y, a, u * 1.19, v * 1.24, z + h, h * 0.72, roof);
                add('block', x, y, a, u * 0.71, 0.18, z + h * 1.68, 0.34, 0xd79747);
                for (const sign of [-1, 1]) {
                    const d = sign * u * 0.67;
                    add('block', x + d * Math.cos(a), y + d * Math.sin(a), a, 0.21, 0.21, z + h * 1.69, 0.66, 0xe3b154);
                }
                z += h * 1.38;
                u *= 0.67;
                v *= 0.69;
            }
        };

        const rampart = (w: CitySceneryWall) => {
            const width = w.w,
                h = wallHeight(width);
            const main = w.kind === 'main' || w.kind === 'wing' || w.kind === 'inner';
            const runs = CityScenery.wallRuns(w);
            const v = width * 0.5;
            const cast = Math.min(h * 0.68, width * 0.88);
            for (const { x, y, c, s, length, start, end } of runs) {
                const a = Math.atan2(s, c);
                // Only the ends of a run are mitred. Interior samples follow the grade.
                const n = Math.ceil(length / 30),
                    u = length / (2 * n);
                for (let j = 0; j < n; j++) {
                    const t = (2 * j + 1) * u,
                        cx = x + c * t,
                        cy = y + s * t;
                    const left = j === 0 ? start : 0,
                        right = j === n - 1 ? end : 0;
                    add('block', cx, cy, a, u, v, -1, h + 1, wall, curtain, left, right);
                    add('block', cx, cy, a, u, v + 0.14, h - 0.46, 0.5, trim, 1, left, right);
                    add('shadow', cx + cast * 0.81, cy + cast * 0.59, a, u, v, 0.12, 0, 0, 2, left, right);
                }
                if (!main || wood) continue;
                const edge = Math.max(v - 0.39, 0);
                for (const side of [-1, 1]) {
                    const l = side * edge * start,
                        r = length + side * edge * end;
                    const teeth = Math.max(1, Math.round((r - l) / 3.3)),
                        pitch = (r - l) / teeth;
                    for (let j = 0; j < teeth; j++) {
                        const t = l + (j + 0.5) * pitch;
                        add(
                            'merlon',
                            x + c * t - s * side * edge,
                            y + s * t + c * side * edge,
                            a,
                            pitch * 0.29,
                            0.39,
                            h,
                            0.87,
                            wall,
                            1
                        );
                    }
                }
            }
        };
        const tower = (x: number, y: number, a: number, r: number, h: number, square: boolean) => {
            const form = square ? 'block' : 'drum';
            add(square ? 'bastion' : 'drum', x, y, a, r, r, -1.5, h + 1.5, wall, masonry);
            add(form, x, y, a, r * 1.02, r * 1.02, h - 0.6, 0.65, trim);
            if (east && square) pavilion(x, y, a, r, r * 0.9, h, false);
            else if (dry || wood) {
                for (let i = 0; i < 10; i++) {
                    const b = a + (i * Math.PI) / 5;
                    add(
                        'block',
                        x + Math.cos(b) * r * 0.85,
                        y + Math.sin(b) * r * 0.85,
                        b,
                        r * 0.13,
                        r * 0.16,
                        h,
                        1.12,
                        wall
                    );
                }
            } else {
                add(form, x, y, a, r * 0.8, r * 0.8, h, r * 0.54, wall);
                add(square ? 'hip' : 'spire', x, y, a, r, r, h + r * 0.54, r * 1.42, roof);
            }
            shade(x, y, a, r, r, h + r);
        };
        if (fort) {
            const width = fort.wallW,
                h = wallHeight(width);
            for (const w of fort.walls) rampart(w);
            const wallWidthFor = (kind: string) => fort.walls.find((w) => w.kind === kind)?.w ?? width;
            const wallWidthAt = (px: number, py: number, fallback: number, preferKind?: string): number => {
                let bestDist = Infinity;
                let bestW = fallback;
                for (const w of fort.walls) {
                    if (preferKind && w.kind !== preferKind) continue;
                    const pts = w.pts;
                    const last = pts.length - (w.closed ? 0 : 2);
                    for (let i = 0; i < last; i += 2) {
                        const j = (i + 2) % pts.length;
                        const ax = pts[i], ay = pts[i + 1], dx = pts[j] - ax, dy = pts[j + 1] - ay;
                        const len2 = dx * dx + dy * dy;
                        const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
                        const dist = Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
                        if (dist < bestDist && dist <= Math.max(w.w * 1.8, 6)) {
                            bestDist = dist;
                            bestW = w.w;
                        }
                    }
                }
                return bestW;
            };
            const t = fort.towers;
            for (let i = 0; i < t.length; i += 5) {
                const th = wallHeight(wallWidthAt(t[i], t[i + 1], width));
                tower(t[i], t[i + 1], t[i + 4], t[i + 2] * 0.62, th + 2.2, t[i + 3] === 1);
            }
            for (const f of fort.features) {
                const { x, y, s } = f,
                    a = f.ang ?? 0;
                if (f.kind === 'barbican' && f.cheeks) {
                    for (const pts of f.cheeks) rampart({ kind: 'wing', closed: false, pts, w: 4.1 });
                }
                if ((f.kind === 'watergate' || f.kind === 'shoreEnds') && f.banks && f.banks.length >= 2) {
                    const [left, right] = f.banks;
                    for (const [px, py, angle] of f.banks) tower(px, py, angle, width * 0.61, h + 1, true);
                    if (f.kind === 'watergate') {
                        const dx = right[0] - left[0],
                            dy = right[1] - left[1];
                        add(
                            'block',
                            (left[0] + right[0]) / 2,
                            (left[1] + right[1]) / 2,
                            Math.atan2(dy, dx),
                            Math.hypot(dx, dy) * 0.5,
                            width * 0.36,
                            h * 0.63,
                            h * 0.37,
                            wall,
                            masonry
                        );
                    }
                }
                if (x === undefined || y === undefined || !s) continue;
                if (f.kind === 'drumtower' || (f.kind === 'keep' && !f.seatKeep)) {
                    tower(x, y, a, s * 0.5, h + 4, true);
                }
                if (f.kind !== 'gatehouse') continue;
                const preferKind = f.innerGate
                    ? 'inner'
                    : f.courtGate
                      ? 'palace'
                      : f.seatGate
                        ? undefined
                        : 'main';
                const fallbackW = f.innerGate
                    ? wallWidthFor('inner')
                    : f.courtGate
                      ? wallWidthFor('palace')
                      : f.seatGate
                        ? wallWidthFor('citadel')
                        : width;
                const gateW = f.wallW ?? wallWidthAt(x, y, fallbackW, preferKind);
                const gateH = wallHeight(gateW);
                const stateGate = !!f.seatGate || !!(f.main && !f.innerGate && !f.courtGate);
                const gap = (f.passageWidth ?? s * 0.44) * 0.5;
                const pier = Math.max(1.1, Math.min(s * 0.21, gateW * 0.65));
                const depth = Math.max(gateW * 0.56, Math.min(s * 0.32, gateW * 0.92)),
                    half = gap + 2 * pier;
                const rise = Math.min(7.5, gateH * 0.68, gap + 2.8);
                const top = Math.max(rise + 1.5, gateH + (stateGate ? 2.4 : f.innerGate || f.courtGate ? 0.55 : 0.65));
                for (const side of [-1, 1]) {
                    const cx = x - Math.sin(a) * side * (gap + pier),
                        cy = y + Math.cos(a) * side * (gap + pier);
                    add('block', cx, cy, a, depth, pier, -1, top + 1, wall, masonry);
                    add('block', cx, cy, a, depth + 0.19, pier, rise - 0.39, 0.4, trim);
                    if (!east) tower(cx, cy, a, pier, top + (stateGate ? 1.8 : 1.1), false);
                }
                add(wood ? 'block' : 'arch', x, y, a, depth, gap, rise, top - rise, wall, masonry);
                add('block', x, y, a, depth + 0.16, half, top - 0.6, 0.63, trim);
                if (east) pavilion(x, y, a + Math.PI / 2, half, depth * 1.12, top, stateGate || city?.kind === 'pass');
                shade(x, y, a, depth, half, top + 3);
            }
        }

        // Bridge girders, deck edging and piers use the surveyed bank line.
        for (const b of sk.bridges) {
            const [ax, ay, bx, by] = [b.pts[0], b.pts[1], b.pts[2], b.pts[3]];
            const dx = bx - ax,
                dy = by - ay,
                len = Math.hypot(dx, dy);
            if (len < 0.1) continue;
            const a = Math.atan2(dy, dx),
                c = dx / len,
                s = dy / len;
            const u = len * 0.5,
                v = b.w * 0.5,
                x = (ax + bx) * 0.5,
                y = (ay + by) * 0.5;
            const stone = b.kind === 'stone';
            const ashlar = dry ? 0xd69f64 : east ? 0xc3b398 : 0xb5a58c;
            const coping = dry ? 0xf0cc8a : east ? 0xead9b9 : 0xdac6a0;
            const bays = Math.max(1, Math.round(len / (stone ? (east ? 23 : dry ? 16 : 18) : 9)));
            const steps = stone ? 10 : 6,
                n = bays * steps;
            const run = len / n,
                rail = stone ? 0.16 : 0.105;
            // Match the road crown at both abutments. Continuous grade over the piers
            // avoids a staircase of separate humps on a multi-span crossing.
            const road = 0.21 * Math.min(1, Math.max(0.42, v * 0.38));
            const rise = stone
                ? Math.min(east ? 3.5 : 2.75, len * (east ? 0.117 : 0.091))
                : Math.min(0.58, len * 0.043);
            const grade = (t: number) => road + 4 * rise * t * (1 - t);
            const soffit = (i: number, z: number) => {
                const d = Math.abs(((i % steps) * 2) / steps - 1);
                const arch = dry ? Math.sqrt(1 - d) : east ? 1 - d * d : Math.sqrt(1 - d * d);
                return -0.92 + arch * (z + 0.92 - Math.min(0.66, Math.max(0.36, len * 0.045)));
            };
            for (let i = 0; i < n; i++) {
                const t = (i + 0.5) / n,
                    cx = ax + t * dx,
                    cy = ay + t * dy;
                const l = grade(i / n),
                    r = grade((i + 1) / n);
                const a0 = stone ? soffit(i, l) : l - 0.53,
                    a1 = stone ? soffit(i + 1, r) : r - 0.53;
                const section = (
                    offset: number,
                    radius: number,
                    lo: number,
                    hi: number,
                    endLo: number,
                    endHi: number,
                    color: number,
                    mode = 7
                ) =>
                    add(
                        'bridge',
                        cx - s * offset,
                        cy + c * offset,
                        a,
                        run * 0.5,
                        radius,
                        lo,
                        hi,
                        color,
                        mode,
                        endLo,
                        endHi
                    );
                section(0, v, a0, l - 0.14, a1, r - 0.14, stone ? ashlar : 0x805032, stone ? 6 : 7);
                const surface = stone ? (dry ? 0xd5b383 : east ? 0xd3c0a4 : 0xc8b69b) : 0xb9895b;
                section(0, v + 0.15, l - 0.15, l, r - 0.15, r, surface, stone ? 8 : 9);
                for (const side of [-1, 1]) {
                    const edge = side * v;
                    if (stone) section(edge, 0.085, a0 - 0.06, a0 + 0.21, a1 - 0.06, a1 + 0.21, coping);
                    const solid = stone && !east;
                    section(
                        edge,
                        rail,
                        l + (solid ? -0.03 : 0.66),
                        l + 0.88,
                        r + (solid ? -0.03 : 0.66),
                        r + 0.88,
                        stone ? (solid ? ashlar : coping) : 0x99542d
                    );
                }
            }
            for (let i = 0; i <= n; i += 2) {
                const t = i / n,
                    cx = ax + t * dx,
                    cy = ay + t * dy,
                    level = grade(t);
                const pier = i % steps === 0;
                if (pier && i && i < n)
                    add(
                        'block',
                        cx,
                        cy,
                        a,
                        stone ? 0.64 : 0.36,
                        v + 0.17,
                        -1.8,
                        level + 1.6,
                        stone ? ashlar : 0x75472f,
                        stone ? 4 : 1
                    );
                for (const side of [-1, 1]) {
                    const px = cx - side * s * v,
                        py = cy + side * c * v,
                        post = rail * (pier ? 1.6 : 1.22);
                    add('block', px, py, a, post, post, level - 0.17, pier ? 1.39 : 1.18, stone ? coping : 0x75472f, 1);
                    if (pier && stone)
                        add(
                            'block',
                            px,
                            py,
                            a,
                            post + 0.08,
                            post + 0.08,
                            level + 1.14,
                            0.18,
                            dry ? 0xa66539 : coping,
                            1
                        );
                }
            }
            shade(x, y, a, u, v, 1.9);
        }

        if (sk.aqueduct?.spans.length) {
            const { src, tank, grade, spans, feed } = sk.aqueduct;
            const dx = tank[0] - src[0], dy = tank[1] - src[1];
            const length = Math.hypot(dx, dy);
            if (length > 1e-4) {
            const slope = (grade[1] - grade[0]) / length;
            const c = dx / length, s = dy / length, a = Math.atan2(dy, dx);
            gl.useProgram(this.shader);
            gl.uniform3f(gl.getUniformLocation(this.shader, 'aqueductGrade'),
                c * slope, s * slope, grade[0] - (c * src[0] + s * src[1]) * slope);

            // 10 = graded stonework, 11 = ground-supported masonry, 12 = flowing water.
            const stone = 0xc6ae8a, cap = 0xedd6a8, water = 0x51a6b4;
            // Span the reserved gaps over roads, houses and rivers with a single arch.
            // Two adjacent half arches would otherwise meet unsupported in midair.
            const stations = spans.filter((span) => span.pier);
            if (!stations.length || stations[0].line[0] !== src[0] || stations[0].line[1] !== src[1])
                stations.unshift({ line: src, arc: true, pier: false });
            for (const [i, { line: [ax, ay], arc, pier }] of stations.entries()) {
                const [bx, by] = stations[i + 1]?.line ?? tank;
                const x = (ax + bx) / 2, y = (ay + by) / 2;
                const u = Math.hypot(bx - ax, by - ay) / 2;
                if (arc) {
                    // The gate arch profile opens along its local Y axis.
                    add('arch', x, y, a - Math.PI / 2, 1.87, u, -7.6, 6.65, stone, 10);
                    if (pier) {
                        add('block', ax, ay, a, 1.34, 2.22, -7.6, 0.5, 0xb39a77, 11);
                        add('block', ax, ay, a, 1.52, 2.38, -7.5, 0.74, cap, 10);
                        shade(ax, ay, a, 1.34, 2.22, 5.5);
                    }
                }
                add('block', x, y, a, u, 2.15, -1.05, 0.77, cap, arc ? 10 : 11);
            }
            const mx = (src[0] + tank[0]) / 2, my = (src[1] + tank[1]) / 2;
            for (const sign of [-1, 1])
                add('block', mx - sign * s * 1.76, my + sign * c * 1.76, a, length / 2, 0.35, -0.31, 0.86, stone, 10);
            add('block', mx, my, a, length / 2, 1.43, -0.31, 0.31, water, 12);
            add('drum', src[0], src[1], a, 7, 7, 0, 0.44, stone, 11);
            add('drum', src[0], src[1], a, 6, 6, 0.43, 0.1, water, 12);
            for (const [ax, ay, bx, by] of feed) {
                const x = (ax + bx) / 2, y = (ay + by) / 2;
                const u = Math.hypot(bx - ax, by - ay) / 2, angle = Math.atan2(by - ay, bx - ax);
                add('block', x, y, angle, u, 1.6, -0.32, 0.67, stone, 1);
                add('block', x, y, angle, u, 1.12, 0.34, 0.12, water, 1);
            }
            }
        }

        // A bounded, deterministic sample for extensive forest tiles.
        const { deep, landscape } = sk;
        const { zone, cover } = landscape;
        const realm = (landscape.realmShare ?? 0) >= 0.2 ? landscape.realm : undefined;
        const frost = cover === 'ice' || cover === 'alpine' || realm === '霜魂冰原';
        const tundra = zone === 'tundra' || cover === 'tundra';
        const arid = zone === 'desert' || cover === 'desert';
        const canopy = frost
            ? 'needle'
            : tundra || zone === 'steppe' || (arid && landscape.canopy !== 'palm')
              ? 'scrub'
              : landscape.canopy;
        const colony = (x: number, y: number, r: number, index: number) => {
            const { form, color, height, spread } = CityScenery.colonyStyle(!!deep?.cave, index);
            const angle = x * 0.71 + y * 0.36;
            const h = r * height * (1 + 0.16 * Math.sin(x + y));
            const u = r * spread;
            const mode = form === 'crystal' ? -3 : form === 'fungus' ? -4 : form === 'antler' ? -6 : -5;
            const lean = form === 'fungus' ? 0.07 : 0.18;
            add(form, x, y, angle, u, u * (0.87 + 0.1 * Math.cos(x - y)), -0.18, h + 0.18,
                color, mode, lean * Math.cos(x), lean * Math.sin(y));
            add('shadow', x + 0.12 * h, y + 0.08 * h, angle, r * 0.84, r * 0.68, 0.1, 0, 0, 3);
        };
        const garden = CityGardens.plant(sk);
        const trees = new Float32Array(
            sk.cityDetails.reduce((n, d) => n + d.trees.length, sk.trees.length + garden.length)
        );
        trees.set(sk.trees);
        trees.set(garden, sk.trees.length);
        let offset = sk.trees.length + garden.length;
        for (const d of sk.cityDetails) {
            trees.set(d.trees, offset);
            offset += d.trees.length;
        }
        const count = Math.floor(trees.length / 3),
            visible = Math.min(deep ? 8000 : 24000, count);
        if (deep) {
            const p = deep.colonies,
                total = Math.floor(p.length / 4);
            const limit = Math.min(total, 24000 - visible);
            for (let i = 0; i < limit; i++) {
                const k = Math.floor((i * total) / limit) * 4;
                colony(p[k], p[k + 1], p[k + 2], p[k + 3]);
            }
        }
        const colors =
            frost || tundra
                ? [0x466666, 0x537675, 0x507567, 0x758779]
                : canopy === 'needle'
                  ? [0x3f6456, 0x4c6e57, 0x426b60, 0x617b5d, 0x527560]
                  : canopy === 'scrub' || canopy === 'umbrella'
                    ? [0x8a8c5f, 0x758052, 0x999261, 0x737e57, 0x83744d]
                    : canopy === 'broad' || canopy === 'palm'
                      ? [0x3e6954, 0x4c7758, 0x657e56, 0x53795e, 0x507059, 0x738655]
                      : [0x526f56, 0x728555, 0x84915e, 0x5a7858, 0x6e845b, 0x607a51, 0x4e705b, 0x788a54];
        const treeSize = mods?.scale('treeSize') ?? 1;
        const treeColor = mods?.ink('trees');
        const flowering = canopy === 'round' || canopy === 'broad';
        const flowers = [0xb97d72, 0xc38f83, 0xc99c81, 0xb48b57];
        const street = [0x657e59, 0x72875b, 0x5e7854, 0x647955];
        const ratio =
            canopy === 'needle' || canopy === 'palm' ? 3.63 : tundra ? 0.89 : canopy === 'scrub' ? 1.52 : 2.58;
        for (let j = 0; j < visible; j++) {
            const i = Math.floor((j * count) / visible) * 3,
                x = trees[i],
                y = trees[i + 1],
                r = trees[i + 2];
            if (r <= 0.1) continue;
            // Independent size, angle and colour keyed to the tree, not its position in the sample.
            const seed = Math.imul(Math.round(x * 10), 0x9e3779b1) ^ Math.imul(Math.round(y * 10), 0x85ebca6b);
            if (deep) {
                // Small planted beds inside the city use the local flora, too.
                colony(x, y, r, 12 + ((seed >>> 0) % 6));
                continue;
            }
            const wild = i < sk.trees.length;
            if (sk.params.wonderCityForm==='city-under') continue;
            if (wild && sk.terrainImage?.buttress?.stem && Math.max(Math.abs(x), Math.abs(y)) / sk.half > .635+.13*(seed & 255)/255) continue;
            let edgeScale = 1;
            if (wild && sk.half > 0) {
                // 城框外缘的野外 3D 树林采用有机斑块噪声自然稀疏收梢，彻底消除笔直的方形刀切森林线。
                const edgeRatio = Math.max(Math.abs(x), Math.abs(y)) / sk.half;
                const naturalSite = !sk.blocks.length;
                const start = naturalSite ? 0.68 : 0.78;
                if (edgeRatio > start) {
                    const patch =
                        0.5 +
                        0.28 * Math.sin(x / 145 + y / 211) +
                        0.22 * Math.cos(y / 137 - x / 189);
                    const t = Math.min(1, (edgeRatio - start) / (1 - start));
                    const keepProb = Math.max(0, 1 - t * t * (1.35 - 0.55 * patch));
                    const roll = ((seed >>> 16) & 1023) / 1023;
                    if (roll > keepProb) continue;
                    edgeScale = 1 - 0.28 * t * t;
                }
            }
            const court = !wild && i < sk.trees.length + garden.length;
            const growth = (seed & 255) / 255,
                lean = ((seed >>> 8) & 255) / 255 - 0.5;
            const managed = flowering && !wild;
            const height = edgeScale * treeSize * r * (managed ? (court ? 2.13 : 2.49) + 0.36 * growth : ratio * (0.91 + 0.42 * growth));
            const width =
                edgeScale * treeSize * r *
                (managed ? 0.88 + 0.11 * growth : flowering ? 1.04 + 0.13 * growth : canopy === 'needle' ? 0.92 : 1.03);
            // Trees share a palette within a grove. A light scattering of
            // blossom belongs to gardens, never random yellow dots in a forest.
            const palette = managed && !court ? street : colors;
            const stand = Math.imul(Math.floor(x / 63), 19237) ^ Math.imul(Math.floor(y / 63), 8971);
            const tint = wild && (seed & 3) < 2 ? stand : seed;
            const tone =
                court && flowering && (seed >>> 0) % 11 === 0
                    ? flowers[(seed >>> 8) % flowers.length]
                    : palette[(tint >>> 0) % palette.length];
            add(
                'tree',
                x,
                y,
                (seed >>> 16) * (Math.PI / 32768),
                width,
                width * (0.81 + ((seed >>> 8) & 255) * 0.001),
                -0.4,
                height + 0.4,
                treeColor ?? tone,
                frost ? -2 : -1,
                managed ? (court ? 0.04 : 0.19) : flowering ? 0.16 * lean : 0,
                lean * (wild ? 0.55 : 0.18)
            );
            add(
                'shadow',
                x + 0.32 * height,
                y + 0.23 * height,
                0.625,
                width * 0.64 + height * 0.3,
                width * 1.12,
                0.1,
                0,
                0,
                3
            );
        }

        for (const { form, data } of batches.values()) {
            if (!data.length) continue;
            // Only instance data varies across tiles. Keep one copy of the
            // shared crown mesh on the GPU even when the whole forest fits.
            let shape = this.shapes.get(form);
            const stride = form === 'tree' ? 7 : 6;
            if (!shape) {
                const mesh = this.geometry(form, frost ? 'snowFir' : canopy);
                const buffer = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
                shape = { buffer, vertices: mesh.length / stride };
                this.shapes.set(form, shape);
            }
            const vao = gl.createVertexArray(),
                instances = gl.createBuffer();
            gl.bindVertexArray(vao);
            const attr = (loc: number, size: number, stride: number, offset: number, divisor: number) => {
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, offset * 4);
                gl.vertexAttribDivisor(loc, divisor);
            };
            gl.bindBuffer(gl.ARRAY_BUFFER, shape.buffer);
            attr(0, 3, stride, 0, 0);
            attr(1, 3, stride, 3, 0);
            if (form === 'tree') attr(6, 1, stride, 6, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, instances);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
            attr(2, 4, 12, 0, 1);
            attr(3, 4, 12, 4, 1);
            attr(4, 2, 12, 8, 1);
            attr(5, 2, 12, 10, 1);
            let left = Infinity,
                right = -Infinity,
                top = Infinity,
                bottom = -Infinity;
            for (let i = 0; i < data.length; i += 12) {
                const x = data[i],
                    y = data[i + 1],
                    margin =
                        data[i + 4] +
                        data[i + 5] * (1 + Math.max(Math.abs(data[i + 10]), Math.abs(data[i + 11]))) +
                        data[i + 3];
                left = Math.min(left, x - margin);
                right = Math.max(right, x + margin);
                top = Math.min(top, y - margin);
                bottom = Math.max(bottom, y + margin);
            }
            this.batches.push({
                vao,
                instances,
                form,
                count: data.length / 12,
                vertices: shape.vertices,
                bounds: { left, top, right, bottom }
            });
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    private geometry(form: CitySceneryForm, canopy: string): Float32Array {
        const out: number[] = [];
        let bark = false;
        const tri = (a: number[], b: number[], c: number[]) => {
            const dx = b[0] - a[0],
                dy = b[1] - a[1],
                dz = b[2] - a[2];
            const u = c[0] - a[0],
                v = c[1] - a[1],
                w = c[2] - a[2];
            const nx = dy * w - dz * v,
                ny = dz * u - dx * w,
                nz = dx * v - dy * u;
            if (nx === 0 && ny === 0 && nz === 0) return;
            for (const p of [a, b, c]) {
                out.push(...p, nx, ny, nz);
                if (form === 'tree') out.push(bark ? 1 : 0);
            }
        };
        const profile = (sides: number, rings: number[][]) => {
            const point = ([z, rx, ry = rx]: number[], i: number) => {
                if (sides === 4) return [i === 0 || i === 3 ? -rx : rx, i < 2 ? -ry : ry, z];
                const a = (i * Math.PI * 2) / sides;
                if (form === 'tree' && sides > 3) {
                    const bend = Math.sin(a * 2 + z * 4);
                    const r = rx * (1 + 0.105 * bend);
                    return [Math.cos(a) * r + 0.14 * z, Math.sin(a) * r, z + rx * 0.048 * bend];
                }
                return [Math.cos(a) * rx, Math.sin(a) * ry, z];
            };
            for (let j = 1; j < rings.length; j++) {
                for (let i = 0; i < sides; i++) {
                    const k = (i + 1) % sides;
                    const a = point(rings[j - 1], i),
                        b = point(rings[j - 1], k);
                    const c = point(rings[j], k),
                        d = point(rings[j], i);
                    tri(a, b, c);
                    tri(a, c, d);
                }
            }
        };
        switch (form) {
            case 'outcrop':
            case 'crystal':
            case 'fungus':
            case 'frond':
            case 'tableCoral':
            case 'sponge':
            case 'antler': {
                // Offset cross-sections make tilted crystal facets, hollow sponges and
                // forked coral branches. Each complete colony takes a single instance.
                type Ring = [number, number, number, number]; // centre XYZ, radius
                const stalk = (sides: number, rings: Ring[], flat = 1) => {
                    const point = ([x, y, z, r]: Ring, i: number) => {
                        const a = (i * Math.PI * 2) / sides;
                        if (form === 'sponge' && z > 0.25 && r > 0) {
                            r *= 1 + 0.12 * Math.cos(3 * a + y);
                            z += 0.055 * Math.sin(a + 4 * x) + 0.027 * Math.cos(3 * a);
                        }
                        if (form === 'tableCoral' && r > 0.3) {
                            // Wavy, shallow shelves with an upturned lip on one side.
                            r *= 1 + 0.085 * Math.sin(3 * a + 4 * x) + 0.05 * Math.cos(5 * a + 3 * y);
                            z += r * (0.1 * Math.sin(2 * a + y) + 0.16 * Math.cos(a - x));
                        }
                        return [x + r * Math.cos(a), y + flat * r * Math.sin(a), z];
                    };
                    for (let i = 1; i < rings.length; i++)
                        for (let j = 0; j < sides; j++) {
                            const k = (j + 1) % sides;
                            const a = point(rings[i - 1], j),
                                b = point(rings[i - 1], k);
                            const c = point(rings[i], k),
                                d = point(rings[i], j);
                            tri(a, b, c);
                            tri(a, c, d);
                        }
                };
                if (form === 'antler') {
                    // A broad holdfast splits into an asymmetric fan. Fine branchlets
                    // grow mostly in the fan plane, with the tips curled into the flow.
                    stalk(5, [
                        [0, 0, -0.11, 0.25],
                        [0.02, 0, 0.17, 0.12],
                        [-0.05, 0.03, 0.41, 0.043]
                    ]);
                    const arms: Ring[][] = [];
                    for (let i = -2; i <= 2; i++) {
                        const x = 0.31 * i + 0.046 * Math.sin(i * 4.2), y = 0.14 * Math.sin(4 * i + 1),
                            h = 0.96 - 0.68 * x * x + 0.084 * Math.cos(3 * i);
                        const arm: Ring[] = [
                            [0.015, 0, 0.1, 0.087],
                            [x * 0.74, y, 0.49 * h, 0.059],
                            [x - 0.04, y + 0.11, 0.76 * h, 0.04],
                            [x * 1.08 + 0.044 * Math.cos(2 * i), 0.21 + y, h, 0.015]
                        ];
                        stalk(3, arm);
                        arms.push(arm);
                    }
                    this.colonyOverview.set(form, out.length / 6);
                    // The mesh connects adjacent rays, leaving irregular openings for the current.
                    for (let i = 1; i < arms.length; i++) {
                        for (let k = 1; k < 3; k++) {
                            const [x, y, z] = arms[i - 1][k], [a, b, c] = arms[i][k];
                            const u = (x + a) * 0.5, v = (y + b) * 0.5 - 0.08,
                                h = (z + c) * 0.5 + 0.08 + 0.055 * Math.cos(i * 2.5);
                            stalk(3, [[x, y, z, 0.039], [u, v, h, 0.026], [a, b, c, 0.036]]);
                            stalk(3, [[u, v, h, 0.031], [u + 0.03 * (i - 2), v + 0.09, h + 0.19, 0.012]]);
                        }
                    }
                    for (const x of [-0.28, 0.23]) {
                        stalk(5, [
                            [x, 0.07, -0.09, 0.32],
                            [x * 0.83, -0.04, 0.07, 0.21],
                            [x, -0.1, 0.12, 0]
                        ]);
                    }
                } else if (form === 'frond') {
                    // Unequal ribbon blades arch outward and turn back at the tips.
                    for (let i = 0; i < 8; i++) {
                        const a = i * 2.4,
                            x = Math.cos(a),
                            y = Math.sin(a),
                            h = 1.06 - 0.068 * i;
                        const blade = (radial: number, lateral: number, z: number) => [
                            x * radial - y * lateral,
                            y * radial + x * lateral,
                            z * h
                        ];
                        const base = blade(0.055, 0, -0.09),
                            l = blade(0.24, -0.14, 0.49),
                            r = blade(0.25, 0.17, 0.44),
                            u = blade(0.53, 0.03, 0.86),
                            v = blade(0.56, 0.26, 0.75),
                            tip = blade(0.66 + 0.025 * i, 0.32, 0.85 + 0.16 * x);
                        tri(base, l, r);
                        tri(r, l, u);
                        tri(u, v, r);
                        tri(u, tip, v);
                        tri(base, r, l);
                        tri(r, u, l);
                        tri(u, r, v);
                        tri(u, v, tip);
                        if (i === 3) this.colonyOverview.set(form, out.length / 6);
                    }
                } else {
                    const n = form === 'sponge' ? 4 : 3;
                    for (let i = 0; i < n; i++) {
                        const x = i === 0 ? 0 : 0.57 * Math.cos(i * 2.4),
                            y = i === 0 ? 0 : 0.57 * Math.sin(i * 2.4);
                        const h = 1 - 0.15 * i,
                            r = 1 - 0.17 * i;
                        if (form === 'crystal') {
                            stalk(5, [
                                [0.43 * x, 0.43 * y, -0.12, 0.4 * r],
                                [x + 0.09, y - 0.04, 0.73 * h, 0.31 * r],
                                [1.14 * x + 0.16, 1.14 * y - 0.05, h, 0]
                            ]);
                        } else if (form === 'outcrop') {
                            stalk(5, [
                                [x, y, -0.18, 0.58 * r],
                                [x + 0.09, y, 0.51 * h, 0.43 * r],
                                [x - 0.12, y, 0.62 * h, 0]
                            ]);
                        } else if (form === 'fungus') {
                            // Cap and gills over a narrow stem, with smaller companions.
                            stalk(5, [
                                [x, y, -0.05, 0.14 * r],
                                [x + 0.08, y, 0.7 * h, 0.085 * r]
                            ]);
                            stalk(7, [
                                [x + 0.08, y, 0.58 * h, 0],
                                [x + 0.08, y, 0.71 * h, 0.63 * r],
                                [x + 0.04, y, 0.91 * h, 0.41 * r],
                                [x, y, h, 0]
                            ]);
                        } else if (form === 'sponge') {
                            stalk(8, [
                                [x * 0.65, y * 0.65, -0.1, 0.24 * r],
                                [x * 0.89, y * 0.89, 0.51 * h, 0.29 * r],
                                [x, y, 0.8 * h, 0.23 * r],
                                [x, y, 0.8 * h, 0.15 * r],
                                [x * 0.93, y * 0.93, 0.34 * h, 0]
                            ]);
                        } else {
                            stalk(
                                10,
                                [
                                    [x * 0.58, y * 0.58, -0.11, 0.34 * r],
                                    [x * 0.71, y * 0.71, 0.28 * h, 0.29 * r],
                                    [x, y, 0.68 * h, 0.76 * r],
                                    [x, y, 0.76 * h, 0.69 * r],
                                    [x, y, 0.54 * h, 0]
                                ],
                                0.85
                            );
                        }
                        // A single distant crystal reads as a stake. Keep the leaning side shard.
                        if (i === (form === 'crystal' ? 1 : 0)) this.colonyOverview.set(form, out.length / 6);
                    }
                }
                break;
            }
            case 'bridge': {
                // Continuous side, deck and soffit strips share their end sections.
                const section = [
                    [-1, 0],
                    [1, 0],
                    [1, 1],
                    [-1, 1]
                ];
                for (let j = 0; j < 4; j++) {
                    const p = section[j],
                        q = section[(j + 1) % 4];
                    const a = [-1, ...p],
                        b = [-1, ...q],
                        c = [1, ...q],
                        d = [1, ...p];
                    tri(a, b, c);
                    tri(a, c, d);
                }
                break;
            }
            case 'eaves': {
                // The corners sweep upwards while the centre of each tiled face sags.
                const corners = [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, 1]
                ];
                for (let j = 0; j < 4; j++) {
                    const p = corners[j],
                        q = corners[(j + 1) % 4];
                    const edge = (t: number) => {
                        const x = p[0] + (q[0] - p[0]) * t,
                            y = p[1] + (q[1] - p[1]) * t;
                        const lift = (2 * t - 1) ** 4;
                        return [
                            [x, y, 0.23 * lift],
                            [x * 0.81, y * 0.54, 0.26 + 0.075 * lift],
                            [x * 0.56, 0, 1]
                        ];
                    };
                    for (let i = 0; i < 6; i++) {
                        const l = edge(i / 6),
                            r = edge((i + 1) / 6);
                        tri([0, 0, -0.12], r[0], l[0]);
                        for (let k = 0; k < 2; k++) {
                            tri(l[k], r[k], r[k + 1]);
                            tri(l[k], r[k + 1], l[k + 1]);
                        }
                    }
                }
                break;
            }
            case 'arch': {
                // Soffit follows the same curve on both faces of the gate.
                const height = (y: number) => 0.58 * Math.sqrt(1 - y * y);
                for (let i = 0; i < 10; i++) {
                    const y = i / 5 - 1,
                        v = (i + 1) / 5 - 1;
                    const a = [-1, y, height(y)],
                        b = [-1, v, height(v)],
                        c = [1, v, height(v)],
                        d = [1, y, height(y)];
                    tri(a, b, c);
                    tri(a, c, d);
                    tri(b, a, [-1, y, 1]);
                    tri(b, [-1, y, 1], [-1, v, 1]);
                    tri(d, c, [1, v, 1]);
                    tri(d, [1, v, 1], [1, y, 1]);
                }
                tri([-1, -1, 1], [1, -1, 1], [1, 1, 1]);
                tri([-1, -1, 1], [1, 1, 1], [-1, 1, 1]);
                break;
            }
            case 'shadow':
                tri([-1, -1, 0], [1, -1, 0], [1, 1, 0]);
                tri([-1, -1, 0], [1, 1, 0], [-1, 1, 0]);
                break;
            case 'block':
            case 'merlon':
            case 'bastion':
            case 'drum':
                profile(form === 'drum' ? 10 : 4, [
                    [0, 0],
                    [0, 1],
                    [1, form === 'bastion' ? 0.89 : 1],
                    [1, 0]
                ]);
                break;
            case 'hip':
                profile(4, [
                    [0, 0],
                    [0, 1],
                    [0.33, 0.78, 0.53],
                    [1, 0.56, 0]
                ]);
                break;
            case 'spire':
                profile(10, [
                    [0, 1],
                    [1, 0]
                ]);
                break;
            case 'tree': {
                bark = true;
                profile(3, [
                    [0, 0.099],
                    [0.76, 0.052]
                ]);
                bark = false;
                // Geometry prefixes are complete trees. Zooming in exposes extra whorls
                // or overlapping leaf clusters without duplicating any instances.
                if (canopy === 'snowFir') {
                    // Snow weighs down the lower shelves. Raised, uneven skirts remain
                    // visible between the green whorls, even from high viewpoints.
                    profile(6, [
                        [0.13, 0.98],
                        [0.68, 0]
                    ]);
                    profile(6, [
                        [0.38, 0.83],
                        [0.9, 0]
                    ]);
                    profile(6, [
                        [0.62, 0.57],
                        [1, 0]
                    ]);
                    this.treeOverview = out.length / 7;
                    profile(6, [
                        [0.2, 0.69],
                        [0.24, 0.92],
                        [0.54, 0.39]
                    ]);
                    this.treeMid = out.length / 7;
                    profile(6, [
                        [0.47, 0.48],
                        [0.49, 0.76],
                        [0.74, 0.32]
                    ]);
                } else if (canopy === 'needle') {
                    profile(6, [
                        [0.17, 1],
                        [0.77, 0]
                    ]);
                    profile(6, [
                        [0.44, 0.74],
                        [1, 0]
                    ]);
                    this.treeOverview = out.length / 7;
                    profile(6, [
                        [0.29, 0.32],
                        [0.32, 0.92],
                        [0.72, 0.18]
                    ]);
                    this.treeMid = out.length / 7;
                    profile(6, [
                        [0.56, 0.29],
                        [0.58, 0.62],
                        [0.89, 0.1]
                    ]);
                } else if (canopy === 'palm') {
                    // Layered, downward-curving fronds instead of a solid ball.
                    profile(5, [
                        [0.69, 0.095],
                        [0.88, 0.23],
                        [1, 0]
                    ]);
                    for (let i = 0; i < 12; i++) {
                        const a = i * 2.4;
                        const blade = (offset: number, r: number, z: number) => [
                            r * Math.cos(a + offset),
                            r * Math.sin(a + offset),
                            z
                        ];
                        const lift = 0.065 * Math.cos(a * 3),
                            reach = i < 7 ? 1.1 : 0.81;
                        const root = blade(0, 0.04, 0.82),
                            tip = blade(0.09, reach, (i < 7 ? 0.52 : 0.77) + lift);
                        const l = blade(-0.33, 0.54, 0.89 + lift),
                            r = blade(0.33, 0.54, 0.89 + lift);
                        tri(root, l, r);
                        tri(l, tip, r);
                        tri(root, r, l);
                        tri(l, r, tip);
                        if (i === 4) this.treeOverview = out.length / 7;
                        if (i === 7) this.treeMid = out.length / 7;
                    }
                } else {
                    const spread = canopy === 'umbrella',
                        shrub = canopy === 'scrub';
                    const tuft = (cx: number, cy: number, z: number, r: number, h: number, full = false) => {
                        const first = out.length;
                        if (full)
                            profile(6, [
                                [0, 0],
                                [0.37, 1],
                                [0.79, 0.81],
                                [1, 0]
                            ]);
                        else
                            profile(5, [
                                [0, 0],
                                [0.51, 1],
                                [1, 0]
                            ]);
                        // Interpolate round normals within a cluster while keeping its irregular silhouette.
                        for (let i = first; i < out.length; i += 7) {
                            const x = out[i],
                                y = out[i + 1],
                                dz = out[i + 2] - 0.5;
                            out[i] = cx + x * r;
                            out[i + 1] = cy + y * r;
                            out[i + 2] = z + dz * 2 * h;
                            // A small flat component keeps the facets legible in sunlight.
                            const facet = 0.32 / Math.max(1e-6, Math.hypot(out[i + 3], out[i + 4], out[i + 5]));
                            out[i + 3] = (x + out[i + 3] * facet) / r;
                            out[i + 4] = (y + out[i + 4] * facet) / r;
                            out[i + 5] = (dz * 2 + out[i + 5] * facet) / h;
                        }
                    };
                    const z = spread ? 0.805 : shrub ? 0.475 : 0.651;
                    const h = spread ? 0.176 : shrub ? 0.464 : canopy === 'broad' ? 0.309 : 0.348;
                    tuft(-0.05, 0.02, z, 0.917, h, true);
                    this.treeOverview = out.length / 7;
                    tuft(-0.54, 0.18, z - 0.19 * h, 0.61, 0.82 * h);
                    tuft(0.45, 0.31, z - 0.04 * h, 0.66, 0.75 * h);
                    tuft(0.12, -0.56, z - 0.27 * h, 0.59, 0.66 * h);
                    this.treeMid = out.length / 7;
                    tuft(0.16, -0.1, z + 0.54 * h, 0.576, 0.58 * h, true);
                    tuft(-0.58, -0.36, z + 0.125 * h, 0.503, 0.6 * h, true);
                    tuft(0.6, -0.18, z + 0.07 * h, 0.49, 0.63 * h);
                    tuft(-0.13, 0.66, z + 0.23 * h, 0.43, 0.56 * h);
                    if (!shrub) {
                        // Two tapering forks join the lower clusters to the
                        // trunk. The same per-instance lean applies to both.
                        bark = true;
                        for (const sign of [-1, 1]) {
                            const branch = (t: number, k: number) => {
                                const a = tauThird * k,
                                    r = 0.058 - t * 0.039;
                                return [
                                    sign * 0.54 * t + Math.cos(a) * r,
                                    t * 0.17 + Math.sin(a) * r,
                                    z - h * (1.24 - 0.83 * t)
                                ];
                            };
                            const tauThird = (Math.PI * 2) / 3;
                            for (let i = 0; i < 3; i++) {
                                const a = branch(0, i),
                                    b = branch(0, i + 1),
                                    c = branch(1, i + 1);
                                tri(a, b, c);
                                tri(a, c, branch(1, i));
                            }
                        }
                    }
                }
                break;
            }
        }
        return new Float32Array(out);
    }

    draw(frame: CitySceneFrame, shadow = false): void {
        const { gl, bounds } = frame;
        frame.bind(this.shader);

        gl.enable(gl.CULL_FACE);
        gl.frontFace(gl.CW);
        gl.cullFace(gl.BACK);
        for (const batch of this.batches) {
            if ((batch.form === 'shadow') !== shadow) continue;
            const b = batch.bounds;
            if (b.left > bounds.right || b.right < bounds.left || b.top > bounds.bottom || b.bottom < bounds.top)
                continue;
            if (batch.form === 'merlon' && frame.pose.scale < 0.54) continue;
            gl.bindVertexArray(batch.vao);
            let vertices = batch.vertices;
            if (batch.form === 'tree') {
                if (frame.pose.scale < 0.82) vertices = this.treeOverview;
                else if (frame.pose.scale < 2.35) vertices = this.treeMid;
            } else if (frame.pose.scale < 0.52) {
                vertices = this.colonyOverview.get(batch.form) ?? vertices;
            }
            gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, batch.count);
        }

        gl.bindVertexArray(null);
        gl.disable(gl.CULL_FACE);
        gl.frontFace(gl.CCW);
    }

    dispose(): void {
        const { gl } = this;
        for (const batch of this.batches) {
            gl.deleteBuffer(batch.instances);
            gl.deleteVertexArray(batch.vao);
        }
        for (const { buffer } of this.shapes.values()) gl.deleteBuffer(buffer);
        this.shapes.clear();
        this.batches.length = 0;
        gl.deleteProgram(this.shader);
    }
}
