// Cut-outs on the illustrated map. Positions are in the same unwrapped world
// grid as the roads. The sprite's lower centre is the contact with the ground.
interface TerrainPaperMark {
    image: HTMLCanvasElement;
    x: number;
    y: number;
    width: number;
    height: number;
    flip: boolean;
    tone: number;
    alpha: number;
}
interface TerrainPaperBatch {
    items: TerrainPaperMark[];
    scale: number;
    wash: number;
}

const TerrainPaper = (() => {
    'use strict';
    function plant(atlas: string, slot: number) {
        return (
            atlas === 'W' ||
            (atlas === 'T' && slot >= 8 && slot <= 13) ||
            (atlas === 'P' && [10, 11, 13, 15].includes(slot)) ||
            (atlas === 'A' && slot === 13)
        );
    }

    type Path = Path2D & { _view?(left: number, top: number, right: number, bottom: number): Path2D };
    interface MapSource {
        view: { x: number; y: number; s: number };
        vw: number;
        vh: number;
        W: number;
        d: { cities: TerrainSettlement[] };
        app: { aux: { rivers: boolean; cities: boolean } };
        paths: { roads: { rail: Path } };
        transportVisible(): boolean;
        level(): number;
        roadView(): { paths: Record<TerrainRoadGrade, Path> };
        riverPaths(season: null): { byTier: { cls: Path[] }[] };
        lineCopies(): number[];
    }
    // A small occupancy raster in map space keeps the canopy out of streets,
    // rivers and settlement centres for every yaw, without per-tree hit tests.
    function clearance(m: MapSource, unit: number) {
        if (!(m.vw > 0 && m.vh > 0) || !(m.view.s > 0)) return () => 1;
        const v = m.view;
        const step = Math.max(6, Math.sqrt((m.vw * m.vh) / 230000));
        const w = Math.ceil(m.vw / step),
            h = Math.ceil(m.vh / step);
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const rawCtx = cv.getContext('2d', { willReadFrequently: true });
        if (!rawCtx) return () => 1;
        const ctx = rawCtx;
        ctx.lineCap = ctx.lineJoin = 'round';
        const level = m.level();
        const roads = level > 0 && m.transportVisible() && m.roadView().paths;
        const rivers = m.app.aux.rivers && m.riverPaths(null).byTier;
        const gap = unit / v.s;
        for (const copy of m.lineCopies()) {
            const left = -v.x / v.s - copy * m.W,
                top = -v.y / v.s;
            const right = left + m.vw / v.s,
                bottom = top + m.vh / v.s;
            ctx.setTransform(v.s / step, 0, 0, v.s / step, (-left * v.s) / step, (-top * v.s) / step);
            function reserve(path: Path, size: number) {
                const local = path._view ? path._view(left, top, right, bottom) : path;
                ctx.lineWidth = gap * size;
                ctx.stroke(local);
            }
            if (roads) {
                reserve(roads.trunk, 0.9);
                reserve(roads.regional, 0.74);
                if (level >= 2) reserve(roads.local, 0.54);
                reserve(m.paths.roads.rail, 0.8);
            }
            if (rivers)
                for (let t = 0; t <= level; t++) {
                    const paths = rivers[t].cls;
                    for (let j = 0; j < paths.length; j++) if (t === 0 || j >= 2) reserve(paths[j], 0.4 + 0.064 * j);
                }
            if (m.app.aux.cities) {
                ctx.beginPath();
                for (const town of m.d.cities) {
                    if (
                        town.pop <= 0 ||
                        town.tier === 'site' ||
                        town.x < left - gap ||
                        town.x > right + gap ||
                        town.y < top - gap ||
                        town.y > bottom + gap
                    )
                        continue;
                    const r = gap * (town.capital !== undefined || town.tier === 'metropolis' ? 0.67 : 0.49);
                    ctx.moveTo(town.x + r, town.y);
                    ctx.arc(town.x, town.y, r, 0, Math.PI * 2);
                }
                ctx.fill();
            }
        }
        const pixels = ctx.getImageData(0, 0, w, h).data;
        return (x: number, y: number) => {
            const i = Math.floor((v.x + x * v.s) / step),
                j = Math.floor((v.y + y * v.s) / step);
            return i >= 0 && i < w && j >= 0 && j < h ? 1 - pixels[(j * w + i) * 4 + 3] / 255 : 1;
        };
    }

    const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec4 anchor;
    layout(location=1) in vec4 printStyle;
    uniform vec4 spin, pose;
    uniform vec3 lens;
    uniform bool shadow;
    out vec3 uv;
    out vec4 tint;
    ${terrainProjection}
    ${terrainGround}
    void main(){
        // Four segments along the foot and two vertically. Shared vertices
        // bend the lower edge to the relief while the upper silhouette stays crisp.
        int col=gl_VertexID%5;
        float s=float(col)*.25, t=float(gl_VertexID/5)*.5;
        vec2 center=(anchor.xy-pose.xy)*pose.z;
        float height=anchor.w*pose.w;
        float width=anchor.z*pose.w;
        float seed=fract(dot(anchor.xy,vec2(1.732,3.316)));
        // A little variation in bearing and a shallow fold keep adjacent
        // pieces distinct. Towards the overhead view they open into the page.
        vec2 along=vec2(spin.x,-spin.y),front=spin.yx;
        float yaw=(seed-.5)*.39*spin.w;
        vec2 right=normalize(along+yaw*front);
        float lean=mix(.97,.10,smoothstep(.02,.86,spin.w));
        float rise=sqrt(1.-lean*lean);
        float fold=(.5-abs(s-.5))*width*.11*spin.w;
        vec2 foot=center+right*((s-.5)*width)+front*fold;
        float h=height*(t-.057);
        vec2 xy=foot-front*h*lean;
        float z=groundAt(foot);
        if(shadow){
            xy+=vec2(.59,.43)*max(0.,h)*rise*.88;
            z=groundAt(xy)+.08;
        }else{
            float base=mix(z,groundAt(center),t);
            z=base+h*rise;
        }
        gl_Position=projectTerrain(vec3(xy,z),spin,lens);
        if(shadow) gl_Position.z-=.00006*gl_Position.w;
        uv=vec3(printStyle.w<0.?1.-s:s,1.-t,printStyle.x);
        tint=vec4(printStyle.y,printStyle.z,1.-.20*smoothstep(1.,1.84,gl_Position.w),
            1.+.08*spin.w*(.5-s)*2.-.06*yaw);
    }`;
    const fragment = `#version 300 es
    precision highp float;
    uniform highp sampler2DArray prints;
    uniform float wash;
    uniform bool shadow;
    in vec3 uv;
    in vec4 tint;
    out vec4 color;
    void main(){
        vec4 mark=texture(prints,uv,shadow?1.25:-.35);
        if(shadow){
            float alpha=mark.a*tint.y*mix(.19,.33,smoothstep(.56,1.,uv.y));
            if(alpha<.012) discard;
            color=vec4(.19,.145,.09,alpha);
        }else{
            float coverage=smoothstep(.085,.70,mark.a)*tint.y;

            vec3 ink=mark.rgb/max(.01,mark.a)*tint.x;
            float l=dot(ink,vec3(.3,.59,.0935))+.204;
            ink=mix(ink,l*vec3(1.02,.96,.84),wash);
            // A sunlit sliver of paper on the cut edge, darker at the foot.
            vec2 edge=1./vec2(textureSize(prints,0).xy);
            edge.x*=sign(dFdx(uv.x));
            float rim=max(0.,mark.a-texture(prints,uv-vec3(edge,0.)).a);
            if(coverage<.052) discard;
            ink=mix(ink,vec3(1.,.925,.745),rim*.56);
            ink*=tint.w*(1.-.14*smoothstep(.73,1.,uv.y));
            color=vec4(mix(vec3(.905,.86,.74),ink,tint.z),coverage);
        }
    }`;

    function pack(items: TerrainPaperMark[], layers: Map<HTMLCanvasElement, number>, size = 1, maxLayers = Infinity) {
        const data = new Float32Array(items.length * 8);
        let i = 0;
        for (const mark of items) {
            let id = layers.get(mark.image);
            if (id === undefined) {
                if (layers.size < maxLayers) {
                    id = layers.size;
                    layers.set(mark.image, id);
                } else {
                    id = Math.max(0, maxLayers - 1);
                }
            }
            const k = 0.74 * size;
            data[i++] = mark.x;
            data[i++] = mark.y;
            data[i++] = mark.width * k;
            data[i++] = mark.height * k;
            data[i++] = id;
            data[i++] = mark.tone;
            data[i++] = mark.alpha;
            data[i++] = mark.flip ? -1 : 1;
        }
        return data;
    }

    function create(
        gl: WebGL2RenderingContext,
        compile: (gl: WebGL2RenderingContext, vs: string, fs: string) => WebGLProgram,
        compact: boolean,
        size = 1
    ) {
        const p = compile(gl, vertex, fragment);
        const loc = (s: string) => gl.getUniformLocation(p, s);
        const spin = loc('spin'),
            pose = loc('pose'),
            lens = loc('lens'),
            shadow = loc('shadow'),
            lattice = loc('lattice'),
            texels = loc('texels'),
            relief = loc('relief'),
            wash = loc('wash');
        gl.uniform1i(loc('prints'), 4);
        const tex = gl.createTexture();
        const target = gl.TEXTURE_2D_ARRAY;
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(target, tex);
        gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        const vao = gl.createVertexArray(),
            instances = gl.createBuffer(),
            indices = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        for (const i of [0, 1]) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, 16 * i);
            gl.vertexAttribDivisor(i, 1);
        }
        const grid: number[] = [];
        for (let y = 0; y < 2; y++)
            for (let x = 0; x < 4; x++) {
                const a = 5 * y + x;
                grid.push(a, a + 1, a + 5, a + 5, a + 1, a + 6);
            }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(grid), gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        const layers = new Map<HTMLCanvasElement, number>();
        const side = compact ? 64 : 96;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = side;
        const pen = canvas.getContext('2d')!;
        const msaa = !!gl.getContextAttributes()?.antialias;
        const maxLayers = Math.max(1, Number(gl.getParameter?.(gl.MAX_ARRAY_TEXTURE_LAYERS)) || 256);
        let capacity = 0,
            count = 0,
            base = 1;
        return {
            upload(batch: TerrainPaperBatch) {
                base = batch.scale;
                count = batch.items.length;
                // Evicted source sprites can acquire new canvas identities. Bound
                // the atlas to the current set if it has accumulated old editions.
                if (layers.size > Math.min(128, maxLayers)) layers.clear();
                let first = layers.size;
                let data = pack(batch.items, layers, size, maxLayers);
                if (layers.size >= maxLayers && first > 0) {
                    layers.clear();
                    first = 0;
                    data = pack(batch.items, layers, size, maxLayers);
                }
                gl.useProgram(p);
                gl.uniform1f(wash, batch.wash);
                gl.bindBuffer(gl.ARRAY_BUFFER, instances);
                gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
                if (layers.size === first) return;
                gl.activeTexture(gl.TEXTURE4);
                gl.bindTexture(target, tex);
                if (layers.size > capacity) {
                    capacity = Math.min(maxLayers, Math.max(1, 2 ** Math.ceil(Math.log2(layers.size))));
                    gl.texImage3D(target, 0, gl.RGBA8, side, side, capacity, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    first = 0;
                }
                gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
                try {
                    for (const [image, id] of layers) {
                        if (id < first || id >= capacity) continue;
                        pen.clearRect(0, 0, side, side);
                        pen.drawImage(image, 0, 0, side, side);
                        gl.texSubImage3D(target, 0, 0, 0, id, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
                    }
                    gl.generateMipmap(target);
                } finally {
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
                }
            },
            draw(c: TerrainPose, r: TerrainRect, f: TerrainField, cols: number, rows: number) {
                gl.useProgram(p);
                const sx = (r.right - r.left) / cols,
                    sy = (r.bottom - r.top) / rows;
                const w = f.right - f.left,
                    h = f.bottom - f.top;
                gl.uniform4f(lattice, (r.left - c.cx) * c.scale, (r.top - c.cy) * c.scale, sx * c.scale, sy * c.scale);
                gl.uniform4f(texels, (r.left - f.left) / w, (r.top - f.top) / h, sx / w, sy / h);
                gl.uniform2f(relief, c.lift, c.sea);
                gl.uniform4f(spin, c.cos, c.sin, c.tiltCos, c.tiltSin);
                gl.uniform3f(lens, c.width, c.height, c.focal);
                gl.uniform4f(pose, c.cx, c.cy, c.scale, Math.min(1.3, c.scale / base));
                gl.bindVertexArray(vao);
                gl.enable(gl.BLEND);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
                gl.depthMask(false);
                gl.uniform1i(shadow, 1);
                gl.drawElementsInstanced(gl.TRIANGLES, grid.length, gl.UNSIGNED_BYTE, 0, count);
                gl.depthMask(true);
                gl.uniform1i(shadow, 0);
                if (msaa) {
                    gl.disable(gl.BLEND);
                    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
                    gl.colorMask(true, true, true, false);
                }
                gl.drawElementsInstanced(gl.TRIANGLES, grid.length, gl.UNSIGNED_BYTE, 0, count);
                gl.disable(gl.BLEND);
                if (msaa) {
                    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
                    gl.colorMask(true, true, true, true);
                }
                gl.bindVertexArray(null);
            },
            dispose() {
                gl.deleteVertexArray(vao);
                gl.deleteBuffer(indices);
                gl.deleteBuffer(instances);
                gl.deleteTexture(tex);
                gl.deleteProgram(p);
                layers.clear();
            }
        };
    }
    return { create, pack, plant, clearance };
})();
