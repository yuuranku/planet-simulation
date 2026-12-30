interface CityFieldLayout {
    params: { fieldKind: string };
    landscape: { zone: string; realmShare?: number };
    siteGeo?: { fieldDistrict?: { terrace?: boolean; state: string } };
    deep?: { cave?: boolean };
    fields: { pts: Float32Array; off: Uint32Array; tone: Uint8Array };
    station?: CityRailStation | null;
    blocks: readonly { courtFrame?: WonderFrame & { w: number; d: number } }[];
    furrows: Float32Array;
    hedges: Float32Array;
    roads: readonly { pts: ArrayLike<number>; w: number; widths?: ArrayLike<number> }[];
}

interface CityFieldTile extends TerrainRect {
    group: number;
    lines: number[];
    count: number;
    buffer?: WebGLBuffer;
    vao?: WebGLVertexArrayObject;
}

// Keep the same plots, balks and planting directions as the plan view. Only
// plots actually seen close up need subdivided, ground-following geometry.
class CityFields {
    private readonly gl: WebGL2RenderingContext;
    private readonly shader: WebGLProgram;
    private readonly profile: WebGLBuffer;
    private readonly crowns: number;
    private readonly leaves: number;
    private readonly tiles = new Map<number, CityFieldTile>();
    private readonly obstacles = new Map<number, number[]>();

    private static cultivated(sk: CityFieldLayout): boolean {
        const state = sk.siteGeo?.fieldDistrict?.state;
        return !sk.deep && sk.landscape.zone !== 'ice' && !(state && ['ruin', 'abandoned', 'breach'].includes(state));
    }

    // Colour the actual clipped parcels in the ground pass. This keeps the
    // terrace holes, roads and distant fields intact without another mesh.
    static palette(sk: CityFieldLayout, local: string[]): string[] {
        const district = sk.siteGeo?.fieldDistrict;
        const zone = sk.landscape.zone;
        if (!CityFields.cultivated(sk)) return local;

        const cold = ['alpine', 'boreal', 'tundra'].includes(zone);
        const dry = ['steppe', 'desert', 'savanna', 'mediterranean'].includes(zone);
        const rice = sk.params.fieldKind === 'paddy' && !cold && !dry;
        // Furlong tones repeat within one holding. Keep the public terrace
        // water index (5) and vegetable beds (6) separate from crop rotation.
        const paint = [
            dry ? 0xc4b588 : 0xc3b990,
            dry ? 0xafae82 : 0x9fad80,
            0xb8b987,
            rice && !district?.terrace ? 0x91aea2 : 0xbba587,
            dry ? 0xbeb78c : 0xabb782,
            0x93afa5,
            0x889d70
        ];
        const tint = (sk.landscape.realmShare ?? 0) >= 0.2 || cold ? 0.51 : 0.82;
        return local.map((color, i) => {
            const rgb =
                color[0] === '#'
                    ? [1, 3, 5].map((j) => parseInt(color.slice(j, j + 2), 16))
                    : color.slice(4, -1).split(',').map(Number);
            const mixed = rgb.map((v, j) => Math.round(v + (((paint[i] >> (16 - j * 8)) & 255) - v) * tint));
            return 'rgb(' + mixed.join(',') + ')';
        });
    }

    constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CityFieldLayout) {
        this.gl = gl;
        this.shader = program(CityFields.vertex(), CityFields.fragment());
        // Build each cross section once. Sub-pixel features are separate
        // draws so a whole-city view never processes individual leaves.
        const profile: number[] = [];
        for (const y of [-1, -0.64, 0, 0.64, 1]) {
            const h = Math.abs(y) === 1 ? -0.12 : y === 0 ? 1 : 0.82;
            profile.push(0, y, h, 0, 1, y, h, 0);
        }
        for (let i = 0; i < 5; i++) {
            const t = (i + 0.5) / 5;
            for (const turn of [-1, 0, 1]) {
                profile.push(
                    t,
                    -0.14,
                    turn * 0.06,
                    0,
                    t,
                    0.14,
                    -turn * 0.06,
                    0,
                    t,
                    0.12 + turn * 0.13,
                    turn * 0.37,
                    turn ? 0.66 : 1
                );
            }
            // A tapered ear catches the light above the three leaves.
            profile.push(t, 0.04, 0, 0.83, t, 0.2, 0, 0.83, t, 0.28, 0.05, 1.23);
        }
        this.leaves = profile.length / 4 - 10;
        // Dwarf orchard trees and underground caps both grow around a
        // narrow stalk. Closed rings give each a silhouette from any angle.
        const ring = (angle: number, radius: number, h: number, shade: number) => [
            Math.cos(angle) * radius,
            Math.sin(angle) * radius,
            h,
            shade
        ];
        const start = profile.length / 4;
        const rings = [
            [0.105, -0.22, -1],
            [0.105, 0.46, -1],
            [0.42, 0.37, 0.64],
            [1, 0.58, 0.87],
            [0.68, 0.88, 1.06],
            [0, 1, 1.16]
        ];
        for (let k = 1; k < rings.length; k++) {
            for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI) / 3,
                    b = ((i + 1) * Math.PI) / 3;
                const [r, z, s] = rings[k - 1],
                    [r2, z2, s2] = rings[k];
                const v = ring(a, r, z, s),
                    w = ring(b, r, z, s),
                    u = ring(a, r2, z2, s2);
                profile.push(...v, ...w, ...u);
                if (r2) profile.push(...u, ...w, ...ring(b, r2, z2, s2));
            }
        }
        this.crowns = profile.length / 4 - start;
        this.profile = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.profile);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(profile), gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        const { pts, off, tone } = sk.fields;
        if (sk.siteGeo?.fieldDistrict?.terrace || (!tone.length && !sk.hedges.length && !sk.furrows.length)) return;
        const line = (x: number, y: number, u: number, v: number, kind: number) => {
            const group = kind >= 3 ? 2 : kind === 1 ? 1 : 0;
            const key = 3 * (Math.floor((x + u) / 512) + 65536 * Math.floor((y + v) / 512)) + group;
            let tile = this.tiles.get(key);
            if (!tile) {
                tile = { group, lines: [], count: 0, left: x, right: x, top: y, bottom: y };
                this.tiles.set(key, tile);
            }
            tile.left = Math.min(tile.left, x, u);
            tile.right = Math.max(tile.right, x, u);
            tile.top = Math.min(tile.top, y, v);
            tile.bottom = Math.max(tile.bottom, y, v);
            tile.lines.push(x, y, u, v, kind);
        };
        const farm = CityFields.cultivated(sk);
        const orchard = farm && sk.params.fieldKind === 'orchard' && !sk.siteGeo?.fieldDistrict?.terrace;
        for (let k = 0; k < tone.length; k++) {
            const start = off[k] * 2,
                end = (off[k + 1] ?? pts.length / 2) * 2;
            if (sk.deep?.cave) {
                // Follow the paired banks and the actual footprints painted
                // by ruralPaths; a seed belongs to a bed, never to a frame.
                let seed = Math.imul(k + 1, 2654435761);
                const random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
                for (let i = start + 2; i < (start + end) / 2 - 2; i += 2) {
                    const j = end - 2 - (i - start);
                    if (random() > 0.68) continue;
                    const n = 1 + Math.floor(random() * 4);
                    for (let m = 0; m < n; m++) {
                        const t = 0.14 + random() * 0.72;
                        const x = pts[j] + t * (pts[i] - pts[j]) + random() * 2 - 1;
                        const y = pts[j + 1] + t * (pts[i + 1] - pts[j + 1]) + random() * 2 - 1;
                        const r = 0.72 + random() * 2.23;
                        line(x - r, y, x + r, y, 4);
                    }
                }
                continue;
            }
            if (orchard && tone[k] === 1) CityFields.orchard(pts, start, end, line);
            for (let i = start, j = end - 2; i < end; j = i, i += 2) line(pts[j], pts[j + 1], pts[i], pts[i + 1], 0);
        }
        const hedge = sk.hedges,
            furrow = sk.furrows;
        for (let i = 0; i < hedge.length; i += 4) line(hedge[i], hedge[i + 1], hedge[i + 2], hedge[i + 3], 2);
        if (farm) {
            for (let i = 0; i < furrow.length; i += 4) line(furrow[i], furrow[i + 1], furrow[i + 2], furrow[i + 3], 1);
        }
        for (const road of sk.roads) {
            const radius = Math.max(road.w, road.widths?.[0] ?? 0, road.widths?.[1] ?? 0) * 0.5;
            this.exclude(road.pts, radius);
        }
        if (sk.station) {
            for (const path of sk.station.tracks) this.exclude(path.flat(), 2.3);
            this.exclude(sk.station.access, 2.5);
            // Narrow strips keep the exclusion inside the rotated station lot,
            // including the corners, without clearing neighbouring fields.
            const { x, y, angle, w, d } = sk.blocks[sk.station.lot].courtFrame!;
            const c = Math.cos(angle), s = Math.sin(angle);
            for (let v = 2 - d; v < d; v += 4) {
                const u = x - v * s, t = y + v * c;
                this.exclude([u - w * c, t - w * s, u + w * c, t + w * s], 2);
            }
        }
    }

    // Orchard holdings alternate with ploughed strips. Their rows run
    // parallel to the longest boundary, inset from either end of the chord.
    private static orchard(
        pts: Float32Array,
        start: number,
        end: number,
        line: (x: number, y: number, u: number, v: number, kind: number) => void
    ): void {
        let longest = 0,
            ux = 0,
            uy = 0;
        for (let i = start, j = end - 2; i < end; j = i, i += 2) {
            const dx = pts[i] - pts[j],
                dy = pts[i + 1] - pts[j + 1],
                d = dx * dx + dy * dy;
            if (d > longest) {
                longest = d;
                ux = dx;
                uy = dy;
            }
        }
        if (longest < 64) return;
        ux /= Math.sqrt(longest);
        uy /= Math.sqrt(longest);
        const across = (i: number) => pts[i + 1] * ux - pts[i] * uy;
        let lo = Infinity,
            hi = -Infinity;
        for (let i = start; i < end; i += 2) {
            lo = Math.min(lo, across(i));
            hi = Math.max(hi, across(i));
        }
        const n = Math.floor((hi - lo) / 7);
        for (let k = 0; k < n; k++) {
            const y = lo + ((k + 0.5) * (hi - lo)) / n;
            let a = Infinity,
                b = -Infinity;
            for (let i = start, j = end - 2; i < end; j = i, i += 2) {
                const p = across(j),
                    q = across(i);
                if (p > y === q > y) continue;
                const t = (y - p) / (q - p);
                const x = (pts[j] + t * (pts[i] - pts[j])) * ux + (pts[j + 1] + t * (pts[i + 1] - pts[j + 1])) * uy;
                a = Math.min(a, x);
                b = Math.max(b, x);
            }
            if (b - a >= 6) line(a * ux - y * uy, a * uy + y * ux, b * ux - y * uy, b * uy + y * ux, 3);
        }
    }

    // Pad each segment's spatial index by the maximum half-length of a
    // generated strip plus the hedge crown. Even a narrow lane stays clear.
    private exclude(pts: ArrayLike<number>, radius: number): void {
        const pad = radius + 6;
        for (let i = 2; i < pts.length; i += 2) {
            const x = pts[i - 2],
                y = pts[i - 1],
                u = pts[i],
                v = pts[i + 1];
            const dx = u - x,
                dy = v - y;
            for (let b = Math.floor((Math.min(y, v) - pad) / 64); b <= Math.floor((Math.max(y, v) + pad) / 64); b++)
                for (
                    let a = Math.floor((Math.min(x, u) - pad) / 64);
                    a <= Math.floor((Math.max(x, u) + pad) / 64);
                    a++
                ) {
                    const key = a + b * 65536;
                    let edges = this.obstacles.get(key);
                    if (!edges) this.obstacles.set(key, (edges = []));
                    edges.push(x, y, dx, dy, 1 / (dx * dx + dy * dy || 1), radius);
                }
        }
    }

    private clear(x: number, y: number, radius: number): boolean {
        const edges = this.obstacles.get(Math.floor(x / 64) + Math.floor(y / 64) * 65536);
        if (edges)
            for (let i = 0; i < edges.length; i += 6) {
                const a = x - edges[i],
                    b = y - edges[i + 1],
                    dx = edges[i + 2],
                    dy = edges[i + 3];
                const t = Math.min(1, Math.max(0, (a * dx + b * dy) * edges[i + 4]));
                if ((a - dx * t) ** 2 + (b - dy * t) ** 2 < (radius + edges[i + 5]) ** 2) return false;
            }
        return true;
    }

    private prepare(tile: CityFieldTile): void {
        const gl = this.gl,
            p = tile.lines,
            data: number[] = [];
        for (let i = 0; i < p.length; i += 5) {
            const x = p[i],
                y = p[i + 1],
                dx = p[i + 2] - x,
                dy = p[i + 3] - y;
            const kind = p[i + 4],
                length = Math.sqrt(dx * dx + dy * dy);
            if (length < 0.5) continue;
            const n = kind === 3 ? Math.floor(length / 6) : Math.ceil(length / (kind === 2 ? 2.8 : 8));
            for (let j = 0; j < n; j++) {
                const u = x + (dx * j) / n,
                    v = y + (dy * j) / n;
                if (!this.clear(u + (dx * 0.5) / n, v + (dy * 0.5) / n, kind >= 3 ? 3 : (length * 0.5) / n + 1.2))
                    continue;
                data.push(u, v, dx / n, dy / n, kind);
            }
        }
        p.length = 0;
        tile.count = data.length / 5;
        if (!tile.count) return;
        tile.vao = gl.createVertexArray();
        tile.buffer = gl.createBuffer();
        gl.bindVertexArray(tile.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.profile);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, tile.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        for (let i = 0; i < 2; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, i === 0 ? 4 : 1, gl.FLOAT, false, 20, 16 * i);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    private static vertex(): string {
        return `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec4 span;
layout(location=1) in float kind;
layout(location=2) in vec4 profile;
out vec2 xy;
out float light;
out float blade;
flat out float material;

float variety(vec2 p) {
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
}

void main() {
    material=kind;
    blade=0.;
    if(kind>=3.) {
        bool cap=kind==4.;
        vec2 center=span.xy+span.zw*.5;
        float age=variety(floor(center*2.));
        float w=cap ? length(span.zw)*.5 : 1.36+.83*age;
        float h=cap ? .68+w*.66 : 2.6+1.55*age;
        vec2 delta=profile.xy;
        if(cap && profile.w>0.) delta*=1.12;
        xy=center+w*delta;
        float z=profile.z;
        if(cap && z>=.58) z=.72+(z-.58)*.67;
        light=abs(profile.w)+dot(delta,vec2(-.14,-.1))+.12*(age-.5);
        blade=profile.w;
        gl_Position=cityProject(vec3(xy,cityGround(center)+h*z));
        return;
    }
    vec2 dir=normalize(span.zw);
    vec2 side=vec2(-dir.y,dir.x);
    vec2 axis=span.xy+span.zw*profile.x;
    bool hedge=kind==2., row=kind==1.;
    float scatter=variety(floor(axis*2.))-.5;
    float z;
    if(gl_VertexID<10) {
        float width=hedge ? .92+.5*scatter : row ? .87+.34*scatter : .39;
        float h=hedge ? 1.42+scatter : row ? .48+.29*scatter : .23;
        float slope=dot(side,vec2(-.72,-.52));
        xy=axis+side*(width*profile.y+(row ? scatter*.46 : 0.));
        z=profile.z*h;
        light=row ? 1.+(.08*(profile.z-.66)+.045*slope*profile.y+.045*scatter)*smoothstep(1.25,3.,cityScale)
                  : hedge ? .73+.32*profile.z+.23*slope*profile.y+scatter*.13
                          : .91+.08*profile.z+.06*slope*profile.y;
    } else {
        float growth=smoothstep(3.2,4.6,cityScale);
        xy=axis+dir*(profile.y+.78*scatter)+side*(profile.z+1.35*scatter);
        z=.29+profile.w*(.67+.46*scatter)*growth;
        light=.86+.22*profile.w+scatter*.13;
        blade=1.+profile.w;
    }
    float base=cityGround(xy);
    // Match the relief under the crop. Otherwise every row on a slope is
    // lit like flat ground, creating conspicuous stripes on the shaded side.
    if(!hedge) {
        float rise=cityGround(xy+vec2(-1.62,-1.18))-base;
        light*=clamp(.43+.8*(.715-.347*rise)*inversesqrt(1.+.25*rise*rise),.61,1.14);
    }
    gl_Position=cityProject(vec3(xy,base+z));
}`;
    }

    private static fragment(): string {
        return `#version 300 es
precision highp float;
${cityWaterGLSL}
${cityTurfGLSL}
uniform sampler2D townFloor, townDetail;
uniform float cityScale;
in vec2 xy;
in float light;
in float blade;
flat in float material;
out vec4 color;
void main() {
    float pixel=length(fwidth(xy));
    if(cityWet(xy)>.47) discard;
    vec3 paint;
    if(material==3.) {
        paint=blade<0. ? vec3(.42,.32,.23) : vec3(.43,.54,.29);
    } else if(material==4.) {
        paint=blade<0. ? vec3(.69,.51,.41) : mix(vec3(.66,.34,.25),vec3(.93,.68,.42),smoothstep(.8,1.22,light));
    } else if(material==2.) {
        paint=vec3(.39,.50,.28)+.068*wash(xy*.74);
    } else {
        vec2 uv=(xy-detailRect.xy)/detailRect.zw;
        vec2 wide=(xy-floorRect.xy)/floorRect.zw;
        vec2 edge=min(uv,1.-uv);
        float local=smoothstep(0.,.065,min(edge.x,edge.y));
        vec3 rgb=mix(texture(townFloor,wide).rgb,texture(townDetail,uv).rgb,local);
        paint=cityTurf(rgb,xy,pixel);
        if(material==0.) {
            // Grass on the ridge, a hint of earth along the bank.
            paint=mix(paint,vec3(.60,.56,.395),.23);
        } else if(rgb.b>.53 && rgb.g-rgb.r>.055) {
            if(blade<.5) discard;
            paint=vec3(.51,.64,.36);
        } else if(blade>.5) {
            vec3 tip=rgb.r>rgb.g ? vec3(.86,.77,.51) : vec3(.69,.73,.45);
            paint=mix(paint,tip,.55*smoothstep(1.48,2.1,blade));
        } else {
            paint*=1.+.09*wash(xy*1.36)*smoothstep(2.,5.,cityScale);
        }
    }
    color=vec4(paint*light,1.);
}`;
    }

    draw(frame: CitySceneFrame): void {
        const { gl, pose, bounds } = frame;
        if (pose.scale < 0.48 || !this.tiles.size) return;
        frame.bind(this.shader);
        for (const tile of this.tiles.values()) {
            // At overview scale a subpixel bank produces a broken dotted outline.
            if (tile.group !== 2 && pose.scale < 1.25) continue;
            if (
                tile.left > bounds.right ||
                tile.top > bounds.bottom ||
                tile.right < bounds.left ||
                tile.bottom < bounds.top
            )
                continue;
            if (tile.lines.length) this.prepare(tile);
            if (!tile.vao) continue;
            gl.bindVertexArray(tile.vao);
            if (tile.group === 2) gl.drawArraysInstanced(gl.TRIANGLES, 10 + this.leaves, this.crowns, tile.count);
            else {
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 10, tile.count);
                if (tile.group === 1 && pose.scale > 3.2)
                    gl.drawArraysInstanced(gl.TRIANGLES, 10, this.leaves, tile.count);
            }
        }
        gl.bindVertexArray(null);
    }

    dispose(): void {
        for (const tile of this.tiles.values()) {
            if (tile.vao) this.gl.deleteVertexArray(tile.vao);
            if (tile.buffer) this.gl.deleteBuffer(tile.buffer);
        }
        this.tiles.clear();
        this.obstacles.clear();
        this.gl.deleteBuffer(this.profile);
        this.gl.deleteProgram(this.shader);
    }
}
