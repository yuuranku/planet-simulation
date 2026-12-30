// Spatial data stays in the simulation's grid. Only the cross section uses map-symbol units.
type TerrainRoadGrade = 'trunk' | 'regional' | 'local';
type TerrainRoadLines = Record<TerrainRoadGrade, Float32Array[]>;
type TerrainCrossing = [number, number, number, number, number, number, number, number];
interface TerrainRoadLayer extends TerrainRoadLines {
    zoom: number;
    bridges: TerrainCrossing[];
    cityRoads: Int16Array;
}
interface TerrainRoadFrame {
    visible: TerrainRect;
    lines: TerrainRoadLines;
    rail: Float32Array[];
    bridges: TerrainCrossing[];
    level: number;
    zoom: number;
}

const TerrainRoads = (() => {
    'use strict';
    type Route = TerrainRect & { points: Float32Array; grade: number };
    const grades = ['trunk', 'regional', 'local'] as const;
    const stride = 7;
    const maxSpans = 24;
    function widths(zoom: number) {
        const t = Math.sqrt(Math.min(144, zoom));
        return [1.32 + 0.46 * t, 0.84 + 0.31 * t, 0.46 + 0.21 * t, 1.7 + 0.36 * t];
    }
    // Only fillet bends between junctions. A road's exact endpoints, shared nodes
    // and the two ends of each surveyed bridge segment must stay in place.
    function curve(raw: Float32Array, W: number, fixed: Set<number>, key: (x: number, y: number) => number) {
        const p: number[] = [];
        for (let i = 0; i < raw.length; i += 2) {
            let x = raw[i];
            const y = raw[i + 1];
            if (p.length) {
                x += Math.round((p[p.length - 2] - x) / W) * W;
                if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.00001) continue;
            }
            p.push(x, y);
        }
        if (p.length < 4) return null;
        // Snapping a city onto dry land can leave the old approach doubling
        // back past its new endpoint. Trim only that short, unshared spur.
        function approach(start: number, direction: number) {
            const x = p[start],
                y = p[start + 1];
            const origin = start;
            let last = Infinity;
            for (let i = start + direction; i > 0 && i < p.length - 2 && Math.abs(i - origin) <= 12; i += direction) {
                const gap = Math.hypot(p[i] - x, p[i + 1] - y);
                if (gap > 1.5 || gap >= last || fixed.has(key(p[i], p[i + 1]))) break;
                const j = i + direction;
                const next = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
                const inward = (p[j] - p[i]) * (x - p[i]) + (p[j + 1] - p[i + 1]) * (y - p[i + 1]);
                if (next > 0.46 || inward < 0.31 * gap * next || gap < 0.23) break;
                last = gap;
                start = i;
            }
            return start;
        }
        const first = approach(0, 2),
            last = approach(p.length - 2, -2);
        if (last > first + 2) {
            if (p.length - 4 - last > 0) p.splice(last + 2, p.length - 4 - last);
            if (first > 2) p.splice(2, first - 2);
        }
        const points: number[] = [];
        let left = Infinity,
            right = -Infinity,
            top = Infinity,
            bottom = -Infinity;
        function push(x: number, y: number) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            points.push(x, y);
        }
        push(p[0], p[1]);
        for (let i = 2; i < p.length - 2; i += 2) {
            const x = p[i],
                y = p[i + 1],
                ax = p[i - 2] - x,
                ay = p[i - 1] - y,
                bx = p[i + 2] - x,
                by = p[i + 3] - y;
            const a = Math.hypot(ax, ay),
                b = Math.hypot(bx, by);
            if (!(a > 1e-6 && b > 1e-6)) continue;
            const turn = 1 + (ax * bx + ay * by) / (a * b);
            if (turn < 0.014 || fixed.has(key(x, y))) {
                push(x, y);
                continue;
            }
            const f = Math.min(0.44, 0.34 / a),
                g = Math.min(0.44, 0.34 / b);
            const count = turn > 0.65 ? 5 : 2;
            for (let j = 0; j <= count; j++) {
                const t = j / count,
                    u = f * (1 - t) * (1 - t),
                    v = g * t * t;
                push(x + ax * u + bx * v, y + ay * u + by * v);
            }
        }
        push(p[p.length - 2], p[p.length - 1]);
        return { points: Float32Array.from(points), left, right, top, bottom };
    }
    // Build once when switching road display levels, not on camera motion.
    function routes(frame: TerrainRoadFrame, W: number) {
        const key = (x: number, y: number) =>
            Math.round(y * 1000) * W * 1000 + (((Math.round(x * 1000) % (W * 1000)) + W * 1000) % (W * 1000));
        const fixed = new Set<number>();
        const groups = [...grades.map((k) => frame.lines[k]), frame.rail];
        for (const lines of groups)
            for (const p of lines) {
                fixed.add(key(p[0], p[1]));
                fixed.add(key(p[p.length - 2], p[p.length - 1]));
            }
        // At the full detail level indices address the original unsplit road.
        if (frame.level === 3)
            for (const [, , , grade, , , index, i] of frame.bridges) {
                const line = groups[grade][index];
                if (line && i >= 2 && i < line.length) {
                    fixed.add(key(line[i - 2], line[i - 1]));
                    fixed.add(key(line[i], line[i + 1]));
                }
            }
        const paths: Route[] = [];
        for (const grade of [2, 1, 0, 3]) {
            if (grade !== 3 && frame.level < (grade === 2 ? 2 : 1)) continue;
            for (const line of groups[grade]) {
                const path = curve(line, W, fixed, key);
                if (path) paths.push({ ...path, grade });
            }
        }
        return paths;
    }

    // Each row shares its vertices with the next section of the embankment.
    // The shader changes the width and re-samples the current terrain lattice
    // while the camera moves. Subdivide only segments inside the cached bounds.
    function mesh(paths: Route[], rect: TerrainRect, W: number, scale: number, compact: boolean) {
        let data = new Float32Array(8192),
            indices = new Uint32Array(8192),
            used = 0,
            count = 0;
        const step = (compact ? 4.5 : 3.1) / scale;
        const profile =
            scale * W < 36500 || compact
                ? [-1.72, -0.81, 0, 0.81, 1.72]
                : [-1.92, -1.19, -0.95, -0.77, 0, 0.77, 0.95, 1.19, 1.92];
        const padding = 12 / scale;
        const left = rect.left - padding,
            right = rect.right + padding,
            top = rect.top - padding,
            bottom = rect.bottom + padding;
        function section(x: number, y: number, nx: number, ny: number, s: number, grade: number, link: boolean) {
            if (used + profile.length * stride > data.length) {
                const out = new Float32Array(data.length * 2);
                out.set(data);
                data = out;
            }
            if (count + 6 * (profile.length - 1) > indices.length) {
                const out = new Uint32Array(indices.length * 2);
                out.set(indices);
                indices = out;
            }
            for (let j = 0; j < profile.length; j++) {
                if (link && j) {
                    const i = used / stride,
                        k = i - profile.length;
                    indices[count++] = k - 1;
                    indices[count++] = i - 1;
                    indices[count++] = i;
                    indices[count++] = k - 1;
                    indices[count++] = i;
                    indices[count++] = k;
                }
                data[used++] = x;
                data[used++] = y;
                data[used++] = nx;
                data[used++] = ny;
                data[used++] = profile[j];
                data[used++] = s;
                data[used++] = grade;
            }
        }
        for (const path of paths) {
            if (path.bottom < top || path.top > bottom) continue;
            const p = path.points;
            for (let k = Math.ceil((left - path.right) / W); k <= Math.floor((right - path.left) / W); k++) {
                const off = k * W;
                let distance = 0,
                    link = false;
                for (let i = 2; i < p.length; i += 2) {
                    const x = p[i - 2] + off,
                        y = p[i - 1],
                        x1 = p[i] + off,
                        y1 = p[i + 1];
                    const dx = x1 - x,
                        dy = y1 - y,
                        len = Math.hypot(dx, dy);
                    if (!len) continue;
                    const start = distance;
                    distance += len;
                    // Clip long user-authored spans before sampling. The arc length
                    // remains anchored at the start even when a road enters twice.
                    const a = dx ? (left - x) / dx : 0,
                        b = dx ? (right - x) / dx : 1;
                    const d = dy ? (top - y) / dy : 0,
                        e = dy ? (bottom - y) / dy : 1;
                    const lo = Math.max(0, Math.min(a, b), Math.min(d, e)),
                        hi = Math.min(1, Math.max(a, b), Math.max(d, e));
                    if (hi <= lo || (!dx && (x < left || x > right)) || (!dy && (y < top || y > bottom))) {
                        link = false;
                        continue;
                    }
                    const nx = -dy / len,
                        ny = dx / len;
                    if (!link || lo > 0) section(x + dx * lo, y + dy * lo, nx, ny, start + len * lo, path.grade, false);
                    const n = Math.ceil(((hi - lo) * len) / step);
                    for (let j = 1; j < n; j++) {
                        const t = lo + ((hi - lo) * j) / n;
                        section(x + dx * t, y + dy * t, nx, ny, start + len * t, path.grade, true);
                    }
                    let mx = nx,
                        my = ny;
                    if (hi === 1 && i + 2 < p.length) {
                        const ux = p[i + 2] - p[i],
                            uy = p[i + 3] - p[i + 1],
                            l = Math.hypot(ux, uy);
                        if (l > 0) {
                            const dot = (ux * dx + uy * dy) / (len * l);
                            const m = Math.max(0.64, 1 + dot);
                            if (dot > -0.94) {
                                mx = (nx - uy / l) / m;
                                my = (ny + ux / l) / m;
                            }
                        }
                    }
                    section(x + dx * hi, y + dy * hi, mx, my, start + len * hi, path.grade, true);
                    link = hi === 1;
                }
            }
        }
        return { vertices: data.subarray(0, used), indices: indices.subarray(0, count) };
    }

    function crossings(frame: TerrainRoadFrame, c: TerrainPose, W: number, works: TerrainWorkHits | null) {
        const result: TerrainRoadBridge[] = [];
        if (frame.level < 1) return result;
        const sizes = widths(frame.zoom);
        const large = works?.workPoints.filter(
            (p) => p.work.proto === 'work-bridge' && !p.seg.supersededBy && (p.seg.now ?? p.work.now) !== 'superseded'
        );
        for (const [gx, y, angle, grade, flow, tier] of frame.bridges) {
            if (grade + 1 > frame.level || tier > frame.level) continue;
            const x = gx + Math.round((c.cx - gx) / W) * W;
            const dx = (x - c.cx) * c.scale,
                dy = (y - c.cy) * c.scale;
            const v = dx * c.sin + dy * c.cos,
                w = 1 - (v * c.tiltSin) / c.focal;
            if (
                w <= 0 ||
                Math.abs(dx * c.cos - dy * c.sin) > w * c.width * 0.5 + 30 ||
                v * c.tiltCos < -w * c.height * 0.5 - 30 ||
                v * c.tiltCos > w * c.height * 0.5 + 9500 * c.lift + 30
            )
                continue;
            if (large?.some((p) => Math.hypot(p.x - x, p.y - y) * c.scale < 4)) continue;
            const width = sizes[grade];
            result.push({ x, y, angle, width, grade, length: width * (3 + 0.47 * flow) });
        }
        return result;
    }

    function create(
        gl: WebGL2RenderingContext,
        compile: (gl: WebGL2RenderingContext, vs: string, fs: string) => WebGLProgram,
        compact: boolean,
        W: number
    ) {
        const program = compile(
            gl,
            `#version 300 es
        precision highp float;
        layout(location=0) in vec4 centerNormal;
        layout(location=1) in vec3 section;
        uniform vec4 spin, sizes, pose;
        uniform vec3 lens;
        uniform highp sampler2D lakes;
        out float wet, sunFacing;
        out vec3 point;
        out vec2 material;
        flat out float grade;
        ${terrainProjection}
        ${terrainGround}
        void main(){
            grade=section.z;
            float width=sizes[int(grade)];
            float across=section.x;
            vec2 center=(centerNormal.xy-pose.xy)*pose.z;
            vec2 xy=center+centerNormal.zw*(.5*width*across);
            vec2 uv=texels.xy+(center-lattice.xy)/lattice.zw*texels.zw;
            vec2 elev=textureLod(dem,uv,0.).rg;
            float meters=dot(elev,vec2(255.,65280.))-16384.;
            wet=max(1.-smoothstep(-1.,0.,meters),textureLod(lakes,uv,0.).r*255.);
            float a=abs(across);
            sunFacing=dot(centerNormal.zw,vec2(.81,.59));
            // Narrow capstones, sloped aggregate and a graded shoulder. Across
            // inlets the bank becomes a higher, steep-sided masonry causeway.
            float paved=1.-step(.5,grade);
            float crown=mix(1.-smoothstep(.10,1.35,a),1.-smoothstep(.78,1.25,a),paved);
            float curb=smoothstep(.74,.97,a)*(1.-smoothstep(.97,1.16,a));
            float h=(.10*crown+.068*paved*curb);
            h=mix(h,(.37+.16*curb)*(1.-smoothstep(.94,1.21,a)),wet);
            float bed=groundAt(xy);
            float z=mix(bed,max(bed,0.),wet)+.05+width*h;
            point=vec3(xy,z);
            material=vec2(section.y*pose.w,across);
            gl_Position=projectTerrain(point,spin,lens);
            // Keep sub-pixel grade breaks from punching holes in the paving.
            gl_Position.z-=.00012*gl_Position.w;
        }`,
            `#version 300 es
        precision highp float;
        in vec3 point;
        in vec2 material;
        in float wet, sunFacing;
        flat in float grade;
        uniform float night;
        uniform int spanCount;
        uniform vec4 spans[${maxSpans}];
        uniform float spanHalf[${maxSpans}];
        out vec4 color;
        float grain(vec2 p){
            vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
            a+=dot(a,a.yzx+33.33);
            return fract((a.x+a.y)*a.z);
        }
        void main(){
            float y=material.y;
            float x=abs(y);
            float ds=max(fwidth(y),.01);
            float fine=1.-smoothstep(.42,1.34,ds);
            float u=material.x;
            float along=max(fwidth(u),.001);
            vec3 n=normalize(cross(dFdy(point),dFdx(point)));
            if(n.z<0.) n=-n;
            float light=dot(n,vec3(-.59,-.43,.683));
            float r=grain(floor(vec2(u*2.6,y*3.)));
            float erosion=(grain(vec2(floor(u),sign(y)))-.5)*fine;
            float width=x+mix(.22,.48,step(1.5,grade))*erosion+.16*(r-.5)*fine;
            float verge=smoothstep(.72-.12*ds,1.12+.12*ds,width);
            vec3 soil=vec3(.53,.431,.318);
            vec3 paint;
            if(grade<.5){
                // Buff limestone blocks in staggered courses with a dressed curb.
                float row=floor(y*1.7+.5);
                float t=u*.43+.5*mod(row,2.);
                float block=grain(vec2(floor(t),row));
                float joint=1.-smoothstep(.04,.13+.04*along,abs(fract(t)-.5));
                float curb=smoothstep(.67,.82,x)*(1.-smoothstep(.84,1.,x));
                paint=vec3(.864,.781,.642)+fine*((block-.5)*.17-.147*joint+.12*curb);
                paint=mix(vec3(.69,.462,.29),paint,.45+.55*fine);
                soil=vec3(.472,.392,.315);
            }else if(grade<2.5){
                // Compacted ochre gravel and two worn wheel tracks on the earth path.
                float wheel=1.-smoothstep(.04,.32+.14*ds,abs(x-.48-.08*erosion));
                paint=grade<1.5?vec3(.803,.653,.44):vec3(.756,.629,.434);
                paint+=fine*(.15*wheel-.065+(r-.5)*.15);
                if(grade>1.5) soil=vec3(.53,.423,.263);
            }else{
                float tie=1.-smoothstep(.10,.22,abs(fract(u*.61)-.5));
                float rail=1.-smoothstep(.07,.17+.14*ds,abs(x-.52));
                paint=mix(vec3(.43,.411,.375),vec3(.31,.229,.17),tie*fine);
                paint=mix(paint,vec3(.77,.766,.69),rail);
                soil=vec3(.35,.32,.28);
            }
            float coping=smoothstep(.73,.99,x);
            paint=mix(paint,soil,verge);
            float slab=grain(vec2(floor(u*.41),0.));
            vec3 stone=mix(vec3(.70,.635,.54),vec3(.395,.354,.318),coping)+.115*(slab-.5);
            if(grade<2.5) paint=mix(paint,stone,wet);
            float shade=smoothstep(.87,1.45,x)*(.32+.28*sunFacing*sign(y));
            paint*=1.-shade;
            paint*=clamp(1.+.52*(light-.683),.55,1.18);
            paint=mix(paint,paint*vec3(.78,.86,1.),night);
            float air=smoothstep(1.,1.72,1./gl_FragCoord.w);
            float coverage=1.-smoothstep(.87-.21*min(ds,2.),1.75+.13*sunFacing*sign(y),width);
            float alpha=mix(grade==2. ? .72 : .94,1.,fine)*coverage*(1.-.4*air);
            // Only cut the paving where a complete deck was actually submitted.
            // Limit the fragment work to close views and leave a soft shadow on water.
            for (int i=0;i<spanCount;i++) {
                vec2 d=point.xy-spans[i].xy;
                vec2 axis=spans[i].zw;
                float axisLen=max(length(axis),1e-6);
                vec2 unit=axis/axisLen;
                float alongBridge=abs(dot(axis,d));
                float acrossBridge=abs(dot(vec2(-unit.y,unit.x),d));
                if(alongBridge<.9 && acrossBridge<spanHalf[i]){
                    float cover=1.-smoothstep(.73,.90,alongBridge);
                    paint=mix(paint,vec3(.13,.18,.215),cover);
                    alpha*=1.-.73*cover;
                }
            }
            if(alpha<.02) discard;
            color=vec4(paint,alpha);
        }`
        );
        // The height export already carries a one-byte lake mask. Do not
        // classify water by colour: the same road also appears on thematic maps.
        const mask = gl.createTexture();
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, mask);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(gl.getUniformLocation(program, 'lakes'), 3);
        let lake: Uint8Array | null = null;
        const dry = new Uint8Array(1);
        const uniform = (name: string) => gl.getUniformLocation(program, name);
        const spanCount = uniform('spanCount'),
            spanData = uniform('spans[0]'),
            spanHalfData = uniform('spanHalf[0]');
        const cuts = new Float32Array(maxSpans * 4);
        const halfWidths = new Float32Array(maxSpans);
        const spin = uniform('spin'),
            sizes = uniform('sizes'),
            pose = uniform('pose'),
            lens = uniform('lens'),
            lattice = uniform('lattice'),
            texels = uniform('texels'),
            relief = uniform('relief'),
            night = uniform('night');
        const vao = gl.createVertexArray(),
            vbo = gl.createBuffer(),
            ibo = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride * 4, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride * 4, 16);
        gl.bindVertexArray(null);
        let view: TerrainRoadFrame | null = null,
            paths: Route[] = [],
            bounds: TerrainRect | null = null,
            scale = 0,
            count = 0;
        return {
            draw(
                frame: TerrainRoadFrame,
                c: TerrainPose,
                r: TerrainRect,
                f: TerrainField,
                cols: number,
                rows: number,
                dark: boolean,
                spans: TerrainRoadBridge[]
            ) {
                if (frame.lines !== view?.lines || frame.rail !== view.rail || frame.level !== view.level) {
                    paths = routes(frame, W);
                    view = frame;
                    bounds = null;
                }
                if (!paths.length) return;
                gl.bindVertexArray(vao);
                // During a fast zoom the terrain texture can still span the whole world.
                // Tessellate just the camera footprint. Keep r for the elevation sampler.
                const area = frame.visible;
                if (
                    !bounds ||
                    scale * 1.27 < c.scale ||
                    scale > c.scale * 1.5 ||
                    area.left < bounds.left ||
                    area.right > bounds.right ||
                    area.top < bounds.top ||
                    area.bottom > bounds.bottom
                ) {
                    const dx = (area.right - area.left) * 0.12,
                        dy = (area.bottom - area.top) * 0.12;
                    bounds = {
                        left: area.left - dx,
                        top: area.top - dy,
                        right: area.right + dx,
                        bottom: area.bottom + dy
                    };
                    scale = c.scale;
                    const batch = mesh(paths, bounds, W, scale, compact);
                    count = batch.indices.length;
                    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
                    gl.bufferData(gl.ARRAY_BUFFER, batch.vertices, gl.DYNAMIC_DRAW);
                    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, batch.indices, gl.DYNAMIC_DRAW);
                }
                if (count) {
                    gl.useProgram(program);
                    const pixels = f.lake || dry;
                    if (lake !== pixels) {
                        gl.activeTexture(gl.TEXTURE3);
                        gl.bindTexture(gl.TEXTURE_2D, mask);
                        let lw = f.lake ? f.w : 1;
                        let lh = f.lake ? f.h : 1;
                        let uploadPixels = pixels;
                        const maxMask = Math.max(2048, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);
                        if (f.lake && (lw > maxMask || lh > maxMask)) {
                            const ratio = Math.min(maxMask / lw, maxMask / lh);
                            const dw = Math.max(2, Math.floor(lw * ratio));
                            const dh = Math.max(2, Math.floor(lh * ratio));
                            const scaled = new Uint8Array(dw * dh);
                            for (let y = 0; y < dh; y++) {
                                const sy0 = Math.floor((y * lh) / dh);
                                const sy1 = Math.max(sy0 + 1, Math.min(lh, Math.ceil(((y + 1) * lh) / dh)));
                                const dRow = y * dw;
                                for (let x = 0; x < dw; x++) {
                                    const sx0 = Math.floor((x * lw) / dw);
                                    const sx1 = Math.max(sx0 + 1, Math.min(lw, Math.ceil(((x + 1) * lw) / dw)));
                                    let peak = 0;
                                    for (let sy = sy0; sy < sy1; sy++) {
                                        const sRow = sy * lw;
                                        for (let sx = sx0; sx < sx1; sx++) {
                                            const v = pixels[sRow + sx];
                                            if (v > peak) peak = v;
                                        }
                                    }
                                    scaled[dRow + x] = peak;
                                }
                            }
                            uploadPixels = scaled;
                            lw = dw;
                            lh = dh;
                        }
                        gl.texImage2D(
                            gl.TEXTURE_2D,
                            0,
                            gl.R8,
                            lw,
                            lh,
                            0,
                            gl.RED,
                            gl.UNSIGNED_BYTE,
                            uploadPixels
                        );
                        lake = pixels;
                    }
                    const sx = (r.right - r.left) / cols,
                        sy = (r.bottom - r.top) / rows;
                    const w = f.right - f.left,
                        h = f.bottom - f.top;
                    gl.uniform4f(
                        lattice,
                        (r.left - c.cx) * c.scale,
                        (r.top - c.cy) * c.scale,
                        sx * c.scale,
                        sy * c.scale
                    );
                    gl.uniform4f(texels, (r.left - f.left) / w, (r.top - f.top) / h, sx / w, sy / h);
                    gl.uniform2f(relief, c.lift, c.sea);
                    gl.uniform4f(spin, c.cos, c.sin, c.tiltCos, c.tiltSin);
                    gl.uniform3f(lens, c.width, c.height, c.focal);
                    gl.uniform4f(pose, c.cx, c.cy, c.scale, 70000 / W);
                    gl.uniform4fv(sizes, widths(frame.zoom));
                    gl.uniform1f(night, dark ? 1 : 0);
                    let used = 0;
                    for (const b of spans) {
                        if (b.width < 3.4 || frame.zoom < 40) continue;
                        const slot = used >> 2;
                        cuts[used++] = (b.x - c.cx) * c.scale;
                        cuts[used++] = (b.y - c.cy) * c.scale;
                        cuts[used++] = (2 * Math.cos(b.angle)) / b.length;
                        cuts[used++] = (2 * Math.sin(b.angle)) / b.length;
                        halfWidths[slot] = Math.min(b.width * 0.72, b.length * 0.165);
                        if (used === cuts.length) break;
                    }
                    const countSpans = used / 4;
                    gl.uniform1i(spanCount, countSpans);
                    if (countSpans) {
                        gl.uniform4fv(spanData, cuts, 0, used);
                        gl.uniform1fv(spanHalfData, halfWidths, 0, countSpans);
                    }
                    gl.enable(gl.BLEND);
                    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
                    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
                    gl.disable(gl.BLEND);
                }
                gl.bindVertexArray(null);
            },
            dispose() {
                gl.deleteTexture(mask);
                gl.deleteBuffer(vbo);
                gl.deleteBuffer(ibo);
                gl.deleteVertexArray(vao);
                gl.deleteProgram(program);
            }
        };
    }
    return { create, routes, mesh, widths, crossings };
})();
