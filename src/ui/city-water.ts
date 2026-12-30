// The terrain pass owns the water surface. These solids connect its edges to the land.
interface CityWaterLayout {
    half: number;
    water: { kind: number; pts: ArrayLike<number> }[];
    creeks: ArrayLike<number>[];
    creekTips: ArrayLike<number>;
    fort: { moats: { water: boolean; pts: ArrayLike<number>; closed?: boolean; w: number }[] } | null;
    docks: { kind: string; poly: ArrayLike<number> }[];
    params: { quayKind: string };
}

class CityWater {
    private readonly gl: WebGL2RenderingContext;
    private readonly shader?: WebGLProgram;
    private readonly vao?: WebGLVertexArrayObject;
    private readonly buffer?: WebGLBuffer;
    private readonly count: number;

    constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CityWaterLayout) {
        this.gl = gl;
        // A tapered strip has two centre points and two perpendicular half-widths.
        // Use the surveyed corners directly for decks, including flared landings.
        const earth = 0,
            stone = 1,
            timber = 2,
            post = 3,
            rubble = 4,
            strand = 5;
        const data: number[] = [];
        const span = (
            ax: number,
            ay: number,
            bx: number,
            by: number,
            nx: number,
            ny: number,
            mx: number,
            my: number,
            base: number,
            top: number,
            material: number
        ) => {
            const len = Math.hypot(bx - ax, by - ay);
            if (len < 0.01) return;
            // Subdivide long straight quays and moats so they follow the same grade as the mesh.
            const steps = Math.ceil(len / 5);
            for (let i = 0; i < steps; i++) {
                const t = i / steps,
                    u = (i + 1) / steps;
                data.push(
                    ax + (bx - ax) * t,
                    ay + (by - ay) * t,
                    ax + (bx - ax) * u,
                    ay + (by - ay) * u,
                    nx + (mx - nx) * t,
                    ny + (my - ny) * t,
                    nx + (mx - nx) * u,
                    ny + (my - ny) * u,
                    base,
                    top,
                    material,
                    len * t
                );
            }
        };
        const mouths: number[][] = [];
        const tips = sk.creekTips;
        for (let i = 0; i < tips.length; i += 3) {
            const c = sk.creeks[tips[i]],
                n = c.length;
            if (n >= 3) mouths.push([c[n - 3], c[n - 2], c[n - 1] * 0.6 + 0.65]);
        }
        // Closed polygons trace the primary waterline. Linear waterways have two banks.
        const banks = (p: ArrayLike<number>, closed: boolean, width: number, creek = false, openShore = false) => {
            const stride = creek ? 3 : 2,
                n = Math.floor(p.length / stride);
            if (n < 2) return;
            const edges = closed ? n : n - 1;
            const normals: number[][] = [];
            for (let i = 0; i < edges; i++) {
                const a = i * stride,
                    b = ((i + 1) % n) * stride;
                const dx = p[b] - p[a],
                    dy = p[b + 1] - p[a + 1],
                    len = Math.hypot(dx, dy) || 1;
                // Match the three stroke widths used for the ground mask in TownRenderer.
                const w = creek ? (p[b + 2] < 2.4 ? 1.6 : p[b + 2] < 4.6 ? 3.2 : 6) : width;
                normals.push([-dy / len, dx / len, w * 0.5]);
            }
            const corners: number[][] = [];
            for (let i = 0; i < n; i++) {
                const a = normals[i - 1] || normals[closed ? edges - 1 : 0],
                    b = normals[i] || normals[edges - 1];
                let nx = a[0] + b[0],
                    ny = a[1] + b[1];
                if (Math.hypot(nx, ny) < 1e-4) {
                    nx = b[0] || a[0] || 0;
                    ny = b[1] || a[1] || 1;
                }
                const f = 1 / Math.max(0.65, 1 + a[0] * b[0] + a[1] * b[1]);
                corners.push([nx * f, ny * f, (a[2] + b[2]) * 0.5]);
            }
            const material = width ? stone : openShore ? strand : earth,
                lip = width ? 0.14 : creek ? 0.058 : openShore ? 0.24 : 0.115;
            for (let i = 0; i < edges; i++) {
                const j = (i + 1) % n,
                    a = corners[i],
                    b = corners[j];
                const x = p[i * stride],
                    y = p[i * stride + 1],
                    X = p[j * stride],
                    Y = p[j * stride + 1];
                const mx = (x + X) * 0.5,
                    my = (y + Y) * 0.5;
                if (!width && !creek) {
                    // Marching squares closes open sea and river ends just outside the square town frame.
                    if (Math.max(Math.abs(mx), Math.abs(my)) >= sk.half - 0.05) continue;
                    if (mouths.some(([u, v, r]) => (u - mx) ** 2 + (v - my) ** 2 < r * r)) continue;
                }
                // 天然海/湖岸贴近城框边界时柔缓收潜入地，避免在 ±half 处戛然而止留下硬切棱。
                let topZ = width ? 0.075 : openShore ? -0.015 : 0.025;
                if (openShore) {
                    const edgeRatio = Math.max(Math.abs(mx), Math.abs(my)) / Math.max(1, sk.half);
                    if (edgeRatio > 0.84) {
                        const t = Math.min(1, (edgeRatio - 0.84) / 0.15);
                        topZ -= 0.42 * t * t * (3 - 2 * t);
                    }
                }
                for (let side = width || creek ? -1 : 0; side <= 1; side += 2) {
                    span(
                        x + side * a[0] * a[2],
                        y + side * a[1] * a[2],
                        X + side * b[0] * b[2],
                        Y + side * b[1] * b[2],
                        lip * a[0],
                        lip * a[1],
                        lip * b[0],
                        lip * b[1],
                        openShore ? -0.78 : -0.9,
                        topZ,
                        material
                    );
                }
            }
        };
        for (const m of sk.fort?.moats || [])
            if (m.water) {
                banks(m.pts, m.closed !== false, m.w);
                if (m.closed === false)
                    for (const i of [0, m.pts.length - 2]) mouths.push([m.pts[i], m.pts[i + 1], m.w * 0.9]);
            }
        for (const c of sk.creeks) banks(c, false, 0, true);
        for (const w of sk.water) banks(w.pts, true, 0, false, w.kind === 1 || w.kind === 2);

        // The plan allows a metre of overlap at each end of a breakwater.
        // Replace that overlap with one shared cross-section at each bend.
        const moleJoints = new Map<number, number[]>();
        for (let i = 1; i < sk.docks.length; i++) {
            const prev = sk.docks[i - 1],
                next = sk.docks[i];
            if (prev.kind !== 'mole' || next.kind !== 'mole') continue;
            const a = prev.poly,
                b = next.poly;
            if (!a || a.length < 8 || !b || b.length < 8) continue;
            const ax = (a[2] + a[4]) / 2,
                ay = (a[3] + a[5]) / 2;
            const bx = (b[0] + b[6]) / 2,
                by = (b[1] + b[7]) / 2;
            const r = Math.hypot(a[2] - ax, a[3] - ay);
            if (r < 0.1) continue;
            const ux = (a[2] - ax) / r,
                uy = (a[3] - ay) / r,
                vx = (b[0] - bx) / r,
                vy = (b[1] - by) / r;
            // The ordered width vector is the right-hand normal of travel.
            const k = r / Math.max(0.5, 1 + ux * vx + uy * vy);
            moleJoints.set(i, [ax + uy, ay - ux, (ux + vx) * k, (uy + vy) * k]);
        }
        for (const [i, dock] of sk.docks.entries()) {
            const q = dock.poly;
            if (!q || q.length < 8) continue;
            const ax = (q[0] + q[6]) / 2,
                ay = (q[1] + q[7]) / 2,
                bx = (q[2] + q[4]) / 2,
                by = (q[3] + q[5]) / 2;
            const len = Math.hypot(bx - ax, by - ay);
            if (!(len > 0.01)) continue;
            const nx = q[0] - ax,
                ny = q[1] - ay,
                mx = q[2] - bx,
                my = q[3] - by;
            const pier = dock.kind.startsWith('pier');
            const kind = dock.kind === 'mole' ? rubble : pier || sk.params.quayKind !== 'quay' ? timber : stone;
            const start = moleJoints.get(i),
                end = moleJoints.get(i + 1);
            span(
                start?.[0] ?? ax,
                start?.[1] ?? ay,
                end?.[0] ?? bx,
                end?.[1] ?? by,
                start?.[2] ?? nx,
                start?.[3] ?? ny,
                end?.[2] ?? mx,
                end?.[3] ?? my,
                pier ? -0.11 : -0.95,
                kind === rubble ? 0.39 : 0.14,
                kind
            );
            if (!pier) continue;
            const count = Math.ceil(len / 4.8);
            for (let i = 0; i <= count; i++) {
                const t = (i + 0.08) / (count + 0.16);
                for (const side of [-0.94, 0.94]) {
                    const x = ax + (bx - ax) * t + side * (nx + (mx - nx) * t),
                        y = ay + (by - ay) * t + side * (ny + (my - ny) * t);
                    span(x - 0.16, y, x + 0.16, y, 0, 0.16, 0, 0.16, -0.95, 0.43, post);
                }
            }
        }
        this.count = data.length / 12;
        if (!data.length) return;
        this.shader = program(
            `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in float corner;
layout(location=1) in vec4 ends;
layout(location=2) in vec4 widths;
layout(location=3) in vec4 style;
out vec3 world, uvh;
out vec2 bankProbe;
flat out float surface;
void main() {
    int k=int(corner);
    float t=float(k&1), top=float((k>>1)&1), side=k<4?-1.:1.;
    vec2 width=mix(widths.xy,widths.zw,t);
    surface=style.z;
    // The centreline of an open moat continues under the lake. Test both
    // sides of its banks, never the decks or the seawall of the port.
    bankProbe=style.y<.1 && length(width)>1e-5 ? normalize(width)*.84 : vec2(0.);
    float batter=surface==5.?4.8:surface==0.?2.9:surface==4.?1.2:1.;
    vec2 xy=mix(ends.xy,ends.zw,t)+width*side*mix(batter,1.,top);
    float z=mix(style.x,style.y,top);
    world=vec3(xy,cityGround(xy)+z);
    uvh=vec3(style.w+t*length(ends.zw-ends.xy),side*length(width),z);
    gl_Position=cityProject(world);
}`,
            `#version 300 es
precision highp float;
${cityWaterGLSL}
in vec3 world, uvh;
in vec2 bankProbe;
flat in float surface;
out vec4 color;
void main() {
    vec3 normal=normalize(cross(dFdy(world),dFdx(world)));
    float light=.78+.30*dot(normal,vec3(-.58,-.42,.70));
    vec3 albedo=surface==5.?vec3(.74,.67,.52):surface==0.?vec3(.65,.54,.37):surface==1.?vec3(.70,.65,.54):
                surface==2.?vec3(.68,.51,.34):surface==3.?vec3(.39,.29,.20):vec3(.55,.53,.46);
    if(surface==5.) {
        float pebble=sin(world.x*.9+sin(world.y*1.7)*2.2)*cos(world.y*1.1-sin(world.x*1.4)*1.9);
        float wetTone=smoothstep(-.68,-.04,uvh.z);
        albedo=mix(vec3(.49,.47,.39),albedo*(.96+.08*pebble),wetTone);
    } else if(surface==0.) {
        albedo*=.97+.06*sin(world.x*1.3+sin(world.y*2.7)*2.);
    } else {
        vec2 grid=surface==2.?vec2(uvh.x/.47,uvh.y/4.):
                  vec2(uvh.x/1.85,(abs(normal.z)>.5?uvh.y:uvh.z)/(surface==4.?1.12:.63));
        vec2 aa=max(fwidth(grid),vec2(.001));
        if(surface==4. || surface==1.) grid.x+=.5*mod(floor(grid.y),2.);
        if(surface==2.) grid.y+=.5*mod(floor(grid.x),2.);
        vec2 edge=abs(fract(grid+.5)-.5);
        vec2 joint=(1.-smoothstep(vec2(0.),aa+.035,edge))*(1.-smoothstep(.14,.6,aa));
        float tone=fract(sin(dot(floor(grid),vec2(8.47,19.33)))*4126.);
        albedo*=1.-.15*max(joint.x,joint.y)+.096*(tone-.5)*(1.-smoothstep(.3,1.,max(aa.x,aa.y)));
    }
    if(dot(bankProbe,bankProbe)>.01 && min(cityWet(world.xy+bankProbe),cityWet(world.xy-bankProbe))>.65) discard;
    // The splash zone darkens toward the waterline.
    color=vec4(albedo*light*mix(.62,1.,smoothstep(-.64,.04,uvh.z)),1.);
}`
        );
        this.vao = gl.createVertexArray()!;
        this.buffer = gl.createBuffer()!;
        // Append a shared strip for a closed prism, including the two ends of each pier.
        const offset = data.length * 4;
        data.push(0, 1, 2, 3, 7, 1, 5, 0, 4, 2, 6, 7, 4, 5);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 4, offset);
        for (let i = 1; i <= 3; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, (i - 1) * 16);
            gl.vertexAttribDivisor(i, 1);
        }
        gl.bindVertexArray(null);
    }

    draw(frame: CitySceneFrame): void {
        if (!this.count || !this.shader || !this.vao) return;
        const { gl } = this;
        frame.bind(this.shader);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.bindVertexArray(this.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 14, this.count);
        gl.bindVertexArray(null);
    }

    dispose(): void {
        if (this.buffer) this.gl.deleteBuffer(this.buffer);
        if (this.vao) this.gl.deleteVertexArray(this.vao);
        if (this.shader) this.gl.deleteProgram(this.shader);
    }
}
