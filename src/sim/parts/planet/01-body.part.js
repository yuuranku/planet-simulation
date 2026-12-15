    const { mulberry32, simplex3, fbm3, ridged3 } = G.Noise;
    const D2R = Math.PI / 180;
    function grid(W, H) {
        const lat = new Float32Array(H), cosLat = new Float32Array(H), sinLat = new Float32Array(H);
        const cosLon = new Float32Array(W), sinLon = new Float32Array(W);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosLat[y] = Math.cos(lat[y] * D2R);
            sinLat[y] = Math.sin(lat[y] * D2R);
        }
        for (let x = 0; x < W; x++) {
            const lo = ((x + 0.5) / W * 360 - 180) * D2R;
            cosLon[x] = Math.cos(lo);
            sinLon[x] = Math.sin(lo);
        }
        return { W, H, N: W * H, lat, cosLat, sinLat, cosLon, sinLon };
    }
    let resampleKernel;
    function bindResample(instance) {
        resampleKernel = instance.exports;
    }
    function bindResampleFallback() {
        resampleKernel = null; // JS 兜底即下方原实现
    }
    // 双线性上采样（x 方向环绕）
    function upsample(src, sw, sh, W, H) {
        if (resampleKernel && src.length === sw * sh) {
            const { memory, grid_prepare, grid_buffer, grid_upsample } = resampleKernel;
            if (grid_prepare(sw, sh, W, H)) {
                new Float32Array(memory.buffer, grid_buffer(0), sw * sh).set(src);
                grid_upsample(sw, sh, W, H);
                return new Float32Array(memory.buffer, grid_buffer(1), W * H).slice();
            }
        }
        return upsampleJs(src, sw, sh, W, H);
    }
    function upsampleJs(src, sw, sh, W, H) {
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
    function downsample(src, W, H, sw, sh, fn) {
        const mode = fn === 'clamp' ? 1 : fn === 'land' ? 2 : fn == null ? 0 : -1;
        if (resampleKernel && mode >= 0 && src.length === W * H && Number.isInteger(W / sw) && Number.isInteger(H / sh)) {
            const { memory, grid_prepare, grid_buffer, grid_downsample } = resampleKernel;
            if (grid_prepare(W, H, sw, sh)) {
                new Float32Array(memory.buffer, grid_buffer(0), W * H).set(src);
                grid_downsample(W, sw, sh, mode);
                return new Float32Array(memory.buffer, grid_buffer(1), sw * sh).slice();
            }
        }
        return downsampleJs(src, W, H, sw, sh, typeof fn === 'function' ? fn : mode === 1 ? (v => Math.max(v, -200)) : mode === 2 ? (v => v > 0 ? 1 : 0) : null);
    }
    function downsampleJs(src, W, H, sw, sh, fn) {
        const out = new Float32Array(sw * sh), f = W / sw;
        for (let y = 0; y < sh; y++)
            for (let x = 0; x < sw; x++) {
                let s = 0, n = 0;
                for (let dy = 0; dy < f; dy++)
                    for (let dx = 0; dx < f; dx++) {
                        const v = src[(y * f + dy) * W + x * f + dx];
                        s += fn ? fn(v) : v;
                        n++;
                    }
                out[y * sw + x] = s / n;
            }
        return out;
    }
    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const ang = (ax, ay, az, bx, by, bz) => Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz))) / D2R;
    function randUnit(r) { const z = 2 * r() - 1, t = 2 * Math.PI * r(), s = Math.sqrt(1 - z * z); return [s * Math.cos(t), s * Math.sin(t), z]; }
    function fromLatLon(la, lo) { const c = Math.cos(la * D2R); return [c * Math.cos(lo * D2R), c * Math.sin(lo * D2R), Math.sin(la * D2R)]; }
    const bump = (d, c, w) => { const t = (d - c) / w; return Math.exp(-t * t); };
