interface CityPastureLayout {
    pastures?: readonly {
        x: number;
        y: number;
        a: number;
        b: number;
        r: number;
        angle: number;
        open: boolean;
        horses: readonly (readonly number[])[];
    }[];
}

const CityPastures = (function () {
    'use strict';
    type Field = NonNullable<CityPastureLayout['pastures']>[number];
    type Mesh = { offset: number; count: number };
    type Batch = { vao: WebGLVertexArrayObject; close: Mesh; far: Mesh; count: number };
    const coats = [0x995930, 0x683b23, 0x443634, 0xb47a42, 0xe0d4b9, 0x865235];
    const stride = 10;

    // One indexed mesh per pose. A zero pigment takes the instance's coat or timber colour.
    function models() {
        const vertices: number[] = [],
            indices: number[] = [];
        function mesh(build: () => void): Mesh {
            const start = indices.length;
            build();
            return { offset: start * Uint16Array.BYTES_PER_ELEMENT, count: indices.length - start };
        }
        function bridge(a: number, b: number, n: number): void {
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                indices.push(a + i, b + i, b + j, a + i, b + j, a + j);
            }
        }
        function cap(start: number, n: number): void {
            for (let i = 1; i < n - 1; i++) indices.push(start, start + i, start + i + 1);
        }
        const timber = mesh(() => {
            for (const z of [0, 1]) {
                for (const [x, y] of [
                    [-0.5, -0.5],
                    [0.5, -0.5],
                    [0.5, 0.5],
                    [-0.5, 0.5]
                ])
                    vertices.push(x, y, z, 0);
            }
            bridge(0, 4, 4);
            cap(0, 4);
            cap(4, 4);
        });

        // Cross-sections follow the spine in side elevation. Offsetting each pair of
        // hocks separately keeps the weight-bearing legs under the chest and hips.
        type Ring = [x: number, z: number, halfWidth: number, depth: number, y?: number];
        function loft(tint: number, sides: number, ...rows: Ring[]): void {
            const base = vertices.length / 4;
            for (const [i, [x, z, w, d, y = 0]] of rows.entries()) {
                const prev = rows[Math.max(i - 1, 0)],
                    next = rows[Math.min(i + 1, rows.length - 1)];
                const theta = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
                for (let j = 0; j < sides; j++) {
                    const t = (j * Math.PI * 2) / sides,
                        r = d * Math.cos(t);
                    vertices.push(x - r * Math.sin(theta), y + w * Math.sin(t), z + r * Math.cos(theta), tint);
                }
                if (i) bridge(base + (i - 1) * sides, base + i * sides, sides);
            }
            cap(base, sides);
            cap(base + (rows.length - 1) * sides, sides);
        }

        function horse(grazing: boolean, detail: boolean): Mesh {
            const hair = 0x362727,
                hoof = 0x291f1e,
                n = detail ? 8 : 4;
            return mesh(() => {
                loft(
                    0,
                    n,
                    [-0.97, 1.18, 0.16, 0.24],
                    [-0.71, 1.22, 0.37, 0.43],
                    [-0.3, 1.15, 0.33, 0.39],
                    [0.29, 1.16, 0.38, 0.45],
                    [0.62, 1.22, 0.33, 0.45],
                    [0.83, 1.19, 0.19, 0.26]
                );
                if (grazing) {
                    loft(0, n, [0.46, 1.33, 0.25, 0.36], [0.95, 1.16, 0.21, 0.31], [1.24, 0.71, 0.14, 0.18]);
                    loft(0, n, [1.17, 0.83, 0.13, 0.15], [1.36, 0.59, 0.175, 0.21], [1.48, 0.2, 0.1, 0.12]);
                    loft(hair, n, [1.47, 0.24, 0.115, 0.12], [1.49, 0.1, 0.1, 0.11]);
                    if (detail)
                        loft(
                            hair,
                            5,
                            [0.33, 1.61, 0.07, 0.05],
                            [0.95, 1.52, 0.095, 0.081],
                            [1.27, 1.14, 0.08, 0.095],
                            [1.4, 0.74, 0.042, 0.065]
                        );
                } else {
                    loft(0, n, [0.44, 1.24, 0.26, 0.34], [0.68, 1.62, 0.205, 0.29], [0.96, 1.94, 0.15, 0.19]);
                    loft(0, n, [0.91, 1.94, 0.15, 0.155], [1.1, 1.81, 0.18, 0.22], [1.39, 1.53, 0.115, 0.13]);
                    loft(hair, n, [1.36, 1.56, 0.12, 0.135], [1.48, 1.47, 0.1, 0.105]);
                    if (detail)
                        loft(
                            hair,
                            5,
                            [0.22, 1.54, 0.035, 0.048],
                            [0.47, 1.84, 0.085, 0.09],
                            [0.8, 2.09, 0.064, 0.065],
                            [1.12, 2, 0.03, 0.06]
                        );
                }
                loft(
                    hair,
                    detail ? 6 : 4,
                    [-0.78, 1.48, 0.085, 0.08],
                    [-1.05, 1.25, 0.102, 0.085],
                    [-1.18, 0.66, 0.126, 0.095, grazing ? 0.12 : -0.08],
                    [-1.33, 0.35, 0.046, 0.04, grazing ? 0.2 : -0.19]
                );
                for (const side of [-1, 1]) {
                    const y = 0.201 * side,
                        step = side * (grazing ? 0.21 : 0.12);
                    if (!detail) {
                        loft(0, 4, [0.58, 1.24, 0.12, 0.13, y], [0.54 + step, 0.02, 0.062, 0.08, y]);
                        loft(0, 4, [-0.67, 1.19, 0.15, 0.18, y], [-0.82 - step, 0.02, 0.064, 0.08, y]);
                        continue;
                    }
                    const earX = grazing ? 1.29 : 1,
                        earZ = grazing ? 0.81 : 2.045;
                    loft(
                        hair,
                        4,
                        [earX, earZ, 0.058, 0.065, side * 0.1],
                        [earX + (grazing ? 0.13 : -0.034), earZ + 0.17, 0.009, 0.01, side * 0.139]
                    );
                    const eyeX = grazing ? 1.43 : 1.18,
                        eyeZ = grazing ? 0.62 : 1.88;
                    loft(
                        hoof,
                        4,
                        [eyeX - 0.035, eyeZ, 0.02, 0.04, side * 0.155],
                        [eyeX + 0.035, eyeZ, 0.02, 0.029, side * 0.155]
                    );
                    for (const front of [true, false]) {
                        const foot = front ? 0.58 + step : -0.76 - step;
                        if (front)
                            loft(
                                0,
                                6,
                                [0.57, 1.27, 0.144, 0.19, y],
                                [0.535, 0.84, 0.086, 0.105, y],
                                [0.565 + step * 0.51, 0.55, 0.069, 0.078, y],
                                [foot, 0.31, 0.054, 0.059, y]
                            );
                        else
                            loft(
                                0,
                                6,
                                [-0.69, 1.28, 0.16, 0.21, y],
                                [-0.604, 0.91, 0.125, 0.165, y],
                                [-0.803 - step * 0.74, 0.55, 0.076, 0.081, y],
                                [foot, 0.31, 0.055, 0.06, y]
                            );
                        loft(
                            front && side === 1 ? 0xead7b8 : hair,
                            5,
                            [foot, 0.35, 0.061, 0.063, y],
                            [foot - 0.018, 0.145, 0.057, 0.06, y],
                            [foot + 0.025, 0.083, 0.07, 0.075, y]
                        );
                        loft(hoof, 5, [foot + 0.019, 0.117, 0.076, 0.082, y], [foot + 0.045, 0.017, 0.088, 0.104, y]);
                    }
                }
            });
        }
        const poses = [false, true].map((grazing) => ({ close: horse(grazing, true), far: horse(grazing, false) }));
        return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), timber, poses };
    }

    // Metres in the field's local axes. The track, gate apron and open grazing
    // areas come from the same town layout as the ground pass.
    function populate({ x, y, a, b, angle, open, horses }: Field): number[][] {
        const wood: number[] = [],
            herd: number[][] = [[], []];
        const c = Math.cos(angle),
            s = Math.sin(angle);
        function place(
            items: number[],
            u: number,
            v: number,
            turn: number,
            w: number,
            d: number,
            h: number,
            z: number,
            rgb: number,
            rise = 0
        ): void {
            items.push(
                x + c * u - s * v,
                y + s * u + c * v,
                Math.cos(angle + turn),
                Math.sin(angle + turn),
                w,
                d,
                h,
                z,
                rgb,
                rise
            );
        }
        for (const [i, [u, v, turn, tone, size]] of horses.entries()) {
            const k = size * 1.13;
            const grazing = i % 3 === (open ? 0 : 1);
            place(herd[Number(grazing)], u, v, turn, k, k, k, 0, coats[tone]);
        }
        if (!open) {
            const dark = 0x70462e,
                rail = 0xb88351,
                pale = 0xdeaf71;
            function beam(
                u: number,
                v: number,
                z: number,
                w: number,
                d: number,
                h: number,
                tint: number,
                turn = 0,
                rise = 0
            ): void {
                place(wood, u, v, turn, w, d, h, z, tint, rise);
            }
            function fence(u: number, v: number, length: number, vertical = false, hitch = false): void {
                const n = Math.round(length / 3),
                    span = length / n;
                for (let i = 0; i <= n; i++) {
                    const px = u + (vertical ? 0 : i * span),
                        py = v + (vertical ? i * span : 0);
                    if (hitch || (i > 0 && i < n)) beam(px, py, -0.08, 0.24, 0.24, 1.58, dark);
                    if (i === n) break;
                    for (const z of hitch ? [1.12] : [0.51, 1.07]) {
                        beam(
                            px + (vertical ? 0 : span / 2),
                            py + (vertical ? span / 2 : 0),
                            z,
                            span,
                            0.17,
                            0.18,
                            rail,
                            vertical ? Math.PI / 2 : 0
                        );
                    }
                }
            }
            fence(-a, -b, 2 * a);
            for (const side of [-1, 1]) {
                fence(side * a, -b, 2 * b, true);
                fence(side < 0 ? -a : 3, b, a - 3);
                fence(side * (a - 5) - 3, b + 2, 6, false, true);
                for (const v of [-b, b]) beam(side * a, v, -0.08, 0.34, 0.34, 1.8, dark);
                // Twin braced leaves on heavy gateposts.
                beam(side * 3, b, -0.08, 0.4, 0.4, 2.12, dark);
                beam(side * 3, b, 2.04, 0.47, 0.47, 0.13, pale);
                beam(side * 0.15, b, 0.18, 0.19, 0.2, 1.31, dark);
                for (const z of [0.25, 1.24]) beam(side * 1.5, b, z, 2.73, 0.15, 0.18, pale);
                beam(side * 1.5, b - 0.116, 0.753, 2.69, 0.13, 0.16, rail, 0, -side);
            }
            // Timber trough by the far rail, with the water recessed below its lip.
            const trough = 1.15 - b;
            beam(0, trough, 0.02, 6, 1.3, 0.68, dark);
            beam(0, trough, 0.7, 5.7, 1.03, 0.07, 0x77b2b2);
            for (const side of [-1, 1]) {
                beam(0, trough + side * 0.58, 0.7, 6, 0.14, 0.16, rail);
                beam(side * 2.92, trough, 0.7, 0.16, 1.02, 0.16, rail);
            }
            // Narrow thatched hay shelter stays in the unstocked strip along the fence.
            const rack = a - 5.4,
                ridge = 1.03 - b;
            for (const side of [-1, 1]) {
                for (const dx of [-3.6, 0, 3.6]) beam(rack + dx, ridge + side * 0.694, -0.08, 0.23, 0.23, 2.45, dark);
                beam(rack, ridge + side * 0.694, 2.23, 7.78, 0.24, 0.23, rail);
                beam(
                    rack,
                    ridge + side * 0.523,
                    2.67,
                    1.06,
                    8.17,
                    0.18,
                    side < 0 ? 0xd6ae65 : 0xc59450,
                    Math.PI / 2,
                    -side * 0.76
                );
            }
            beam(rack, ridge, 3, 0.23, 8.27, 0.17, dark, Math.PI / 2);
            for (const dx of [-2.44, -1, 0.85]) {
                beam(rack + dx, ridge, 0.02, 1.39, 1.55, 0.81, 0xe2b758);
                for (const d of [-0.38, 0.38]) beam(rack + dx + d, ridge, 0.01, 0.075, 1.57, 0.84, 0x9d6731);
            }
        }
        return [wood, ...herd];
    }

    return class CityPastures {
        private readonly gl: WebGL2RenderingContext;
        private readonly shader: WebGLProgram;
        private readonly shadow: WebGLUniformLocation | null;
        private readonly buffers: WebGLBuffer[] = [];
        private readonly fields: { x: number; y: number; r: number; batches: Batch[] }[] = [];
        constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: CityPastureLayout) {
            this.gl = gl;
            this.shader = program(
                `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec4 point;
layout(location=1) in vec4 origin;
layout(location=2) in vec4 size;
layout(location=3) in vec2 finish;
uniform bool castShadow;
out vec3 world;
flat out vec3 base;
void main(){
    vec3 p=point.xyz*size.xyz;
    vec2 xy=origin.xy+mat2(origin.zw,-origin.w,origin.z)*p.xy;
    float z=p.z+size.w+finish.y*point.x;
    if(castShadow){
        xy+=vec2(.72,.52)*max(0.,z);
        z=.045;
    }
    world=vec3(xy,cityGround(xy)+z);
    gl_Position=cityProject(world);
    int rgb=int(point.w==0.?finish.x:point.w);
    base=vec3(rgb>>16,(rgb>>8)&255,rgb&255)/255.;
}`,
                `#version 300 es
precision highp float;
uniform bool castShadow;
in vec3 world;
flat in vec3 base;
out vec4 color;
void main(){
    if(castShadow){
        color=vec4(.335,0.,0.,1.);
        return;
    }
    vec3 n=normalize(cross(dFdy(world),dFdx(world)));
    float sun=max(0.,dot(n,vec3(-.55,-.41,.72)));
    color=vec4(base*(vec3(.68,.71,.77)+sun*vec3(.57,.51,.38)),1.);
}`
            );
            this.shadow = gl.getUniformLocation(this.shader, 'castShadow');
            const { vertices, indices, timber, poses } = models();
            const upload = (data: Float32Array): WebGLBuffer => {
                const buffer = gl.createBuffer()!;
                this.buffers.push(buffer);
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
                return buffer;
            };
            const geometry = upload(vertices),
                index = gl.createBuffer()!;
            this.buffers.push(index);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
            const groups = [{ close: timber, far: timber }, ...poses];

            for (const field of sk.pastures ?? []) {
                const batches: Batch[] = [];
                for (const [i, items] of populate(field).entries()) {
                    if (!items.length) continue;
                    const vao = gl.createVertexArray()!;
                    gl.bindVertexArray(vao);
                    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);

                    gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
                    gl.enableVertexAttribArray(0);
                    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
                    upload(new Float32Array(items));
                    for (let k = 1; k <= 3; k++) {
                        gl.enableVertexAttribArray(k);
                        gl.vertexAttribPointer(k, k === 3 ? 2 : 4, gl.FLOAT, false, stride * 4, (k - 1) * 16);
                        gl.vertexAttribDivisor(k, 1);
                    }
                    batches.push({ vao, ...groups[i], count: items.length / stride });
                }
                this.fields.push({ x: field.x, y: field.y, r: field.r + 4, batches });
            }
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        }

        draw(frame: CitySceneFrame, shadow = false): void {
            const { gl } = this,
                { bounds, pose } = frame;
            if (pose.scale < 0.34) return;
            frame.bind(this.shader);
            gl.uniform1i(this.shadow, Number(shadow));
            for (const { x, y, r, batches } of this.fields) {
                if (x + r < bounds.left || x - r > bounds.right || y + r < bounds.top || y - r > bounds.bottom)
                    continue;
                for (const batch of batches) {
                    const mesh = pose.scale < 2 ? batch.far : batch.close;
                    gl.bindVertexArray(batch.vao);
                    gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, mesh.offset, batch.count);
                }
            }
            gl.bindVertexArray(null);
        }
        dispose(): void {
            for (const { batches } of this.fields) for (const { vao } of batches) this.gl.deleteVertexArray(vao);
            for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
            this.gl.deleteProgram(this.shader);
        }
    };
})();
