interface CityCourtLayout {
    params: { axes: { culture: string }; tradition: string; materialKey: string; yardWall: string };
    cityDetails: readonly { walls: Float32Array }[];
    blocks: readonly { kind: number; estateMember?: boolean }[];
}

const CityCourtyards = (() => {
    'use strict';
    interface Batch extends TerrainRect {
        vao: WebGLVertexArrayObject;
        count: number;
    }

    // Extrude the cross-section along each generated segment. The first face
    // also gives the four corners of its cast shadow, including gaps under rails.
    function section(fence: boolean, east: boolean, flat: boolean) {
        const points: number[] = [],
            indices: number[] = [];
        function edge(y: number, z: number, cap: number) {
            const i = points.length / 4;
            points.push(0, y, z, cap, 1, y, z, cap);
            return i;
        }
        function face(a: number, b: number) {
            indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
        function ends(a: number, b: number, c: number, d: number) {
            for (const i of [0, 1]) indices.push(a + i, b + i, c + i, a + i, c + i, d + i);
        }
        const a = edge(-1, 0, 0),
            b = edge(-1, 1, 0),
            c = edge(1, 1, 0),
            d = edge(1, 0, 0);
        face(a, b);
        face(c, d);
        ends(a, b, c, d);
        if (fence) {
            face(b, c);
            face(d, a);
        } else {
            // Overhanging tiled ridge in the east, shallow stone coping in
            // the west and flat, broad earthen caps in dry climates.
            const lip = flat ? 1.09 : east ? 1.56 : 1.26;
            const l = edge(-lip, 1, 1),
                r = edge(lip, 1, 1);
            const u = edge(-lip, 1.08, 1),
                v = edge(lip, 1.08, 1);
            face(l, r);
            face(l, u);
            face(v, r);
            ends(l, u, v, r);
            if (flat) face(u, v);
            else {
                const ridge = edge(0, east ? 1.19 : 1.13, 1);
                face(u, ridge);
                face(ridge, v);
                indices.push(u, ridge, v, u + 1, ridge + 1, v + 1);
            }
        }
        return { points, indices };
    }

    const vertex = `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec4 local;
layout(location=1) in vec4 ends;
layout(location=2) in vec4 size;
uniform bool castShadow;
out vec3 world;
out vec3 surface;
flat out float pier;
void main() {
    vec2 line = ends.zw - ends.xy;
    vec2 normal = normalize(vec2(-line.y,line.x));
    vec2 p = mix(ends.xy,ends.zw,local.x);
    float h = mix(size.y,size.z,local.z);
    if (castShadow) {
        p += vec2(.72,.52) * max(0.,h);
        gl_Position = cityProject(vec3(p,cityGround(p)+.045));
        return;
    }
    p += normal * local.y * size.x;
    world = vec3(p,cityGround(p)+h);
    surface = vec3(local.x*length(line),local.z,local.w);
    pier = size.w;
    gl_Position = cityProject(world);
}`;

    const fragment = `#version 300 es
precision highp float;
${terrainInkGLSL}
uniform bool castShadow, timber;
uniform vec3 lime, tile, beam;
in vec3 world;
in vec3 surface;
flat in float pier;
out vec4 color;
void main() {
    if (castShadow) {
        color = vec4(.29,0.,0.,1.);
        return;
    }
    vec3 n = normalize(cross(dFdy(world),dFdx(world)));
    float sun = max(0.,dot(n,normalize(vec3(-.72,-.52,1.))));
    float h = surface.y;
    vec3 paint;
    if (timber) {
        paint = mix(beam,vec3(.76,.57,.35),.37-.16*pier);
    } else if (surface.z>.5) {
        float course = surface.x*2.4;
        float detail = 1.-smoothstep(.23,.6,fwidth(course));
        paint = tile*(.93+.07*cos(course*6.2831853)*detail);
    } else {
        paint = mix(lime,beam,.09+.09*pier);
        // Stone plinth and the narrow shade line under the eaves.
        paint *= .64+.36*smoothstep(.21,.27,h);
        paint *= 1.-.22*smoothstep(.86,1.,h);
    }
    color = vec4(printedMasonry(paint*(.71+.46*sun),world),1.);
}`;

    return class CityCourtyards {
        private readonly gl: WebGL2RenderingContext;
        private readonly shader: WebGLProgram;
        private readonly shadow: WebGLUniformLocation | null;
        private readonly buffers: WebGLBuffer[] = [];
        private readonly batches: Batch[] = [];
        private readonly elements: number;

        constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CityCourtLayout) {
            this.gl = gl;
            this.shader = program(vertex, fragment);
            this.shadow = gl.getUniformLocation(this.shader, 'castShadow');
            const { axes, tradition, materialKey, yardWall } = sk.params;
            const fence = yardWall === 'fence';
            const flat = axes.culture === 'mideast' || materialKey === 'earth';
            const east = axes.culture === 'east';
            const mesh = section(fence, east, flat);
            this.elements = mesh.indices.length;
            const [lime, tile, beam] = TerrainArchitecture.colors[tradition] ?? TerrainArchitecture.colors.east;
            gl.useProgram(this.shader);
            gl.uniform1i(gl.getUniformLocation(this.shader, 'timber'), fence ? 1 : 0);
            const color = (name: string, rgb: number) =>
                gl.uniform3f(
                    gl.getUniformLocation(this.shader, name),
                    (rgb >> 16) / 255,
                    ((rgb >> 8) & 255) / 255,
                    (rgb & 255) / 255
                );
            color('lime', materialKey === 'earth' ? 0xd4b080 : lime);
            color('tile', flat ? 0xba9569 : east || tradition === 'mediterranean' ? tile : 0x9b8971);
            color('beam', beam);

            const tiles = new Map<number, number[]>();
            function piece(
                ax: number,
                ay: number,
                bx: number,
                by: number,
                width: number,
                base: number,
                top: number,
                pier = 0
            ) {
                const key = Math.floor((ax + bx) / 768) * 65536 + Math.floor((ay + by) / 768);
                let tile = tiles.get(key);
                if (!tile) tiles.set(key, (tile = []));
                tile.push(ax, ay, bx, by, width / 2, base, top, pier);
            }
            for (const [id, { walls }] of sk.cityDetails.entries()) {
                if (!walls.length) continue;
                const block = sk.blocks[id];
                const civic = block.kind === 2 || block.estateMember;
                const height = fence ? (civic ? 1.66 : 1.29) : civic ? 2.28 : 1.59;
                const width = (flat ? 0.57 : 0.36) * (civic ? 1.25 : 1);
                // A free end marks a doorway. At corners, centre the pier over
                // both edges. Shallow turns around circular courts need no pier.
                const tips = new Map<string, { x: number; y: number; dx: number; dy: number; corner: boolean }>();
                const end = (x: number, y: number, dx: number, dy: number) => {
                    const key = Math.round(x * 100) + ',' + Math.round(y * 100);
                    const tip = tips.get(key);
                    if (!tip) tips.set(key, { x, y, dx, dy, corner: false });
                    else if (!fence && Math.abs(dx * tip.dx + dy * tip.dy) > 0.8) tips.delete(key);
                    else tip.corner = true;
                };
                for (let i = 0; i + 3 < walls.length; i += 4) {
                    const x = walls[i],
                        y = walls[i + 1],
                        dx = walls[i + 2] - x,
                        dy = walls[i + 3] - y;
                    const length = Math.hypot(dx, dy);
                    if (!(length > 0.08)) continue;
                    if (fence || civic) {
                        end(x, y, dx / length, dy / length);
                        end(x + dx, y + dy, -dx / length, -dy / length);
                    }
                    // Keep gaps verbatim; split long runs only to follow the ground.
                    const n = Math.ceil(length / 10);
                    for (let j = 0; j < n; j++) {
                        const ax = x + (dx * j) / n,
                            ay = y + (dy * j) / n,
                            bx = x + (dx * (j + 1)) / n,
                            by = y + (dy * (j + 1)) / n;
                        if (fence) {
                            for (const h of [0.37, 0.8])
                                piece(ax, ay, bx, by, 0.115, height * h - 0.08, height * h + 0.08);
                        } else piece(ax, ay, bx, by, width, -0.28, height);
                    }
                    if (fence) {
                        const posts = Math.ceil(length / 2.85);
                        for (let k = 1; k < posts; k++) {
                            const u = k / posts,
                                r = 0.095 / length;
                            piece(
                                x + dx * (u - r),
                                y + dy * (u - r),
                                x + dx * (u + r),
                                y + dy * (u + r),
                                0.19,
                                -0.18,
                                height,
                                1
                            );
                        }
                    }
                }
                for (const { x, y, dx, dy, corner } of tips.values()) {
                    const side = fence ? 0.22 : width * 1.56;
                    const offset = corner ? -side / 2 : 0.012;
                    const ax = x + dx * offset,
                        ay = y + dy * offset;
                    piece(ax, ay, ax + dx * side, ay + dy * side, side, -0.28, height + (civic ? 0.25 : 0.03), 1);
                }
            }

            gl.bindVertexArray(null);
            const profile = this.upload(new Float32Array(mesh.points));
            const index = this.upload(new Uint16Array(mesh.indices));
            for (const data of tiles.values()) {
                const vao = gl.createVertexArray();
                gl.bindVertexArray(vao);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
                gl.bindBuffer(gl.ARRAY_BUFFER, profile);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
                this.upload(new Float32Array(data));
                for (const i of [1, 2]) {
                    gl.enableVertexAttribArray(i);
                    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16);
                    gl.vertexAttribDivisor(i, 1);
                }
                let left = Infinity,
                    top = Infinity,
                    right = -Infinity,
                    bottom = -Infinity;
                for (let i = 0; i < data.length; i += 8) {
                    left = Math.min(left, data[i], data[i + 2]);
                    top = Math.min(top, data[i + 1], data[i + 3]);
                    right = Math.max(right, data[i], data[i + 2]);
                    bottom = Math.max(bottom, data[i + 1], data[i + 3]);
                }
                this.batches.push({
                    vao,
                    count: data.length / 8,
                    left: left - 4,
                    top: top - 4,
                    right: right + 4,
                    bottom: bottom + 4
                });
            }
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
        }

        private upload(data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>): WebGLBuffer {
            const gl = this.gl,
                buffer = gl.createBuffer();
            const target = data instanceof Uint16Array ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
            gl.bindBuffer(target, buffer);
            gl.bufferData(target, data, gl.STATIC_DRAW);
            this.buffers.push(buffer);
            return buffer;
        }

        draw(frame: CitySceneFrame, shadow = false): void {
            const { gl, bounds, pose } = frame;
            if (pose.scale < (shadow ? 0.8 : 0.36) || !this.batches.length) return;
            frame.bind(this.shader);

            gl.disable(gl.CULL_FACE);
            gl.uniform1i(this.shadow, Number(shadow));
            for (const b of this.batches) {
                if (b.right < bounds.left || b.left > bounds.right || b.bottom < bounds.top || b.top > bounds.bottom)
                    continue;
                gl.bindVertexArray(b.vao);
                gl.drawElementsInstanced(gl.TRIANGLES, shadow ? 6 : this.elements, gl.UNSIGNED_SHORT, 0, b.count);
            }

            gl.bindVertexArray(null);
        }

        dispose(): void {
            for (const { vao } of this.batches) this.gl.deleteVertexArray(vao);
            for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
            this.gl.deleteProgram(this.shader);
        }
    };
})();
