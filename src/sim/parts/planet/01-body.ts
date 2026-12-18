    const { mulberry32: mulberry32Pl, simplex3: simplex3Pl, fbm3: fbm3Pl, ridged3: ridged3Pl } = G.Noise;
    const D2RPl = Math.PI / 180;
    function gridPl(W: number, H: number) {
        const lat = new Float32Array(H), cosLat = new Float32Array(H), sinLat = new Float32Array(H);
        const cosLon = new Float32Array(W), sinLon = new Float32Array(W);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosLat[y] = Math.cos(lat[y] * D2RPl);
            sinLat[y] = Math.sin(lat[y] * D2RPl);
        }
        for (let x = 0; x < W; x++) {
            const lo = ((x + 0.5) / W * 360 - 180) * D2RPl;
            cosLon[x] = Math.cos(lo);
            sinLon[x] = Math.sin(lo);
        }
        return { W, H, N: W * H, lat, cosLat, sinLat, cosLon, sinLon };
    }
    const trapMapPl: WeakMap<object, Set<() => void>> = ((G as any).__atlasWasmTraps ||= new WeakMap());
    function registerWasmTrapPl(ex: object | null | undefined, fb: () => void) {
        if (!ex || typeof ex !== 'object') return;
        let set = trapMapPl.get(ex);
        if (!set) trapMapPl.set(ex, set = new Set());
        set.add(fb);
    }
    function poisonWasmPl(ex: object | null | undefined, fb: () => void) {
        const set = ex && trapMapPl.get(ex);
        if (set) {
            trapMapPl.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    }
    let resampleKernel: any;
    function bindResample(instance: any) {
        const exresampleKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exresampleKernel || !exresampleKernel.memory || ['grid_buffer','grid_downsample','grid_prepare','grid_upsample'].some(n => typeof exresampleKernel[n] !== 'function')) { bindResampleFallback(); return; }
        resampleKernel = exresampleKernel;
        registerWasmTrapPl(exresampleKernel, () => { if (resampleKernel === exresampleKernel) bindResampleFallback(); });
    }
    function bindResampleFallback() {
        resampleKernel = null; // JS 兜底即下方原实现
    }
    // 双线性上采样（x 方向环绕）
    function upsample(src: ArrayLike<number>, sw: number, sh: number, W: number, H: number) {
        const validDims = Number.isInteger(sw) && sw > 0 && sw <= 0x7fffffff && Number.isInteger(sh) && sh > 0 && sh <= 0x7fffffff
            && Number.isInteger(W) && W > 0 && W <= 0x7fffffff && Number.isInteger(H) && H > 0 && H <= 0x7fffffff;
        if (resampleKernel && validDims && src && src.length === sw * sh) {
            const kernel = resampleKernel;
            try {
                const { memory, grid_prepare, grid_buffer, grid_upsample } = kernel;
                if (grid_prepare(sw, sh, W, H)) {
                    new Float32Array(memory.buffer, grid_buffer(0) >>> 0, sw * sh).set(src);
                    grid_upsample(sw, sh, W, H);
                    return new Float32Array(memory.buffer, grid_buffer(1) >>> 0, W * H).slice();
                }
            } catch (e) { poisonWasmPl(kernel, () => { if (resampleKernel === kernel) bindResampleFallback(); }); }
        }
        return upsampleJs(src, sw, sh, W, H);
    }
    function upsampleJs(src: ArrayLike<number>, sw: number, sh: number, W: number, H: number) {
        const out = new Float32Array(W * H), fx = sw / W, fy = sh / H;
        const X0 = new Int32Array(W), X1 = new Int32Array(W), TX = new Float32Array(W);
        for (let x = 0; x < W; x++) {
            const sx = (x + 0.5) * fx - 0.5;
            let x0 = Math.floor(sx);
            TX[x] = sx - x0;
            let x1 = x0 + 1;
            if (x0 < 0)
                x0 += sw;
            if (x1 >= sw)
                x1 -= sw;
            X0[x] = x0;
            X1[x] = x1;
        }
        for (let y = 0; y < H; y++) {
            const sy = (y + 0.5) * fy - 0.5;
            let y0 = Math.floor(sy), ty = sy - y0, y1 = y0 + 1;
            if (y0 < 0) {
                y0 = 0;
                ty = 0;
            }
            if (y1 > sh - 1)
                y1 = sh - 1;
            const r0 = y0 * sw, r1 = y1 * sw, o = y * W;
            for (let x = 0; x < W; x++) {
                const tx = TX[x], a = src[r0 + X0[x]], b = src[r0 + X1[x]], c = src[r1 + X0[x]], d = src[r1 + X1[x]];
                out[o + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
            }
        }
        return out;
    }
    // 按块求平均下采样；fn 可为函数（走 JS 兜底）或模式串 'clamp'/'land'/空（走 Rust 内核）
    function downsample(src: ArrayLike<number>, W: number, H: number, sw: number, sh: number, fn?: 'clamp' | 'land' | ((v: number) => number) | null) {
        const mode = fn === 'clamp' ? 1 : fn === 'land' ? 2 : fn == null ? 0 : -1;
        const validEqualScale = Number.isInteger(W) && Number.isInteger(H) && Number.isInteger(sw) && Number.isInteger(sh)
            && sw > 0 && sh > 0 && W >= sw && H >= sh && W <= 0x7fffffff && H <= 0x7fffffff
            && Number.isInteger(W / sw) && Number.isInteger(H / sh) && (W / sw) === (H / sh);
        if (resampleKernel && mode >= 0 && src && src.length === W * H && validEqualScale) {
            const kernel = resampleKernel;
            try {
                const { memory, grid_prepare, grid_buffer, grid_downsample } = kernel;
                if (grid_prepare(W, H, sw, sh)) {
                    new Float32Array(memory.buffer, grid_buffer(0) >>> 0, W * H).set(src);
                    grid_downsample(W, sw, sh, mode);
                    return new Float32Array(memory.buffer, grid_buffer(1) >>> 0, sw * sh).slice();
                }
            } catch (e) { poisonWasmPl(kernel, () => { if (resampleKernel === kernel) bindResampleFallback(); }); }
        }
        return downsampleJs(src, W, H, sw, sh, typeof fn === 'function' ? fn : mode === 1 ? ((v: number) => Math.max(v, -200)) : mode === 2 ? ((v: number) => v > 0 ? 1 : 0) : null);
    }
    function downsampleJs(src: ArrayLike<number>, W: number, H: number, sw: number, sh: number, fn: ((v: number) => number) | null) {
        if (!(sw > 0 && sh > 0 && W >= sw && H >= sh))
            return new Float32Array(Math.max(0, (sw | 0) * (sh | 0)));
        const out = new Float32Array(sw * sh), fx = Math.max(1, Math.floor(W / sw)), fy = Math.max(1, Math.floor(H / sh));
        for (let y = 0; y < sh; y++)
            for (let x = 0; x < sw; x++) {
                let s = 0, n = 0;
                for (let dy = 0; dy < fy; dy++)
                    for (let dx = 0; dx < fx; dx++) {
                        const v = src[(y * fy + dy) * W + x * fx + dx];
                        s += fn ? fn(v) : v;
                        n++;
                    }
                out[y * sw + x] = s / n;
            }
        return out;
    }
    const smoothPl = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const ang = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz))) / D2RPl;
    function randUnit(r: () => number): [number, number, number] { const z = 2 * r() - 1, t = 2 * Math.PI * r(), s = Math.sqrt(1 - z * z); return [s * Math.cos(t), s * Math.sin(t), z]; }
    function fromLatLon(la: number, lo: number): [number, number, number] { const c = Math.cos(la * D2RPl); return [c * Math.cos(lo * D2RPl), c * Math.sin(lo * D2RPl), Math.sin(la * D2RPl)]; }
    const bump = (d: number, c: number, w: number) => { const t = (d - c) / w; return Math.exp(-t * t); };
