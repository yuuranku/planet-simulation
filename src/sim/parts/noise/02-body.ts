    function gridSD(S: any, W: number, H: number, x: number, y: number) {
        const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        return (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty;
    }
    function buildCoastDT(A: any, W: number, H: number, tx: number, ty: number) {
        const S = coastSD(A, W, H), cx0 = tx * DT_TILE - DT_MARGIN, cy0 = ty * DT_TILE - DT_MARGIN, span = DT_TILE + 2 * DT_MARGIN;
        // 远离海岸的块不算（格网距离与显示岸线的差不超过一格半）
        let near = false;
        for (let y = Math.max(0, Math.floor(cy0) - 2); y < Math.min(H, cy0 + span + 2) && !near; y++)
            for (let x = Math.floor(cx0) - 2; x < cx0 + span + 2; x++)
                if (Math.abs(S[y * W + ((x % W) + W) % W]) < DT_MARGIN + 2) {
                    near = true;
                    break;
                }
        if (!near)
            return null;
        const n = span * DT_RES, N = n * n, cv = new Float32Array(N), NR = CTX.lakeNearOf.get(A);
        let any = false, all = true;
        for (let j = 0; j < n; j++) {
            const y = Math.min(H - 0.001, Math.max(0.001, cy0 + (j + 0.5) / DT_RES));
            for (let i = 0; i < n; i++) {
                // 离格网海岸 2.5 格以外海陆已定（显示岸线与格网岸线相差不过一格左右），不必逐点求值
                const gx = cx0 + (i + 0.5) / DT_RES, g = gridSD(S, W, H, gx, y);
                let v = g > DT_BAND ? 100 : g < -DT_BAND ? -100 : coastSurface(A, W, H, gx, y, true);
                if (NR && v <= 0) {
                    const sx = (((gx - 0.5) % W) + W) % W, xi = sx | 0, xj = xi + 1 === W ? 0 : xi + 1, yi = Math.min(H - 1, Math.max(0, Math.floor(y - 0.5))), yj = Math.min(H - 1, yi + 1);
                    if (NR[yi * W + xi] > 4 && NR[yi * W + xj] > 4 && NR[yj * W + xi] > 4 && NR[yj * W + xj] > 4)
                        v = 100;
                }
                cv[j * n + i] = v;
                if (v <= 0)
                    any = true;
                else
                    all = false;
            }
        }
        const m = DT_TILE * DT_RES + 2, out = new Float32Array(m * m);
        if (!any || all) {
            out.fill(any ? -DT_MAX : DT_MAX);
            return out;
        }
        const rustOut = buildCoastDTRust(cv, n, m, cy0, H);
        if (rustOut)
            return rustOut;
        // 亚采样精度：紧挨岸线的采样点按与邻点的线性插值给出到零线的距离，再做两遍（陆→海、海→陆）得带符号距离
        // land=true：源为“紧挨岸线的陆地采样点”，各自带上到零线的亚采样距离（与邻点线性插值）；land=false 同理为海侧
        const seed = (land: boolean) => {
            const f = new Float64Array(N).fill(1e20);
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const k = j * n + i, a = cv[k];
                    if ((a > 0) !== land)
                        continue;
                    let best = 1e20;
                    const nb = (b: number) => { if ((b > 0) === land)
                        return; const t = a / (a - b); if (t * t < best)
                        best = t * t; };
                    if (i > 0)
                        nb(cv[k - 1]);
                    if (i < n - 1)
                        nb(cv[k + 1]);
                    if (j > 0)
                        nb(cv[k - n]);
                    if (j < n - 1)
                        nb(cv[k + n]);
                    f[k] = best;
                }
            return f;
        };
        const col = new Float64Array(n), dd = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
        const pass = (f: Float64Array) => {
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++)
                    col[j] = f[j * n + i];
                edt1(col, n, 1, dd, v, z);
                for (let j = 0; j < n; j++)
                    f[j * n + i] = dd[j];
            }
            for (let j = 0; j < n; j++) {
                const y = cy0 + (j + 0.5) / DT_RES, c = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
                for (let i = 0; i < n; i++)
                    col[i] = f[j * n + i];
                edt1(col, n, c * c, dd, v, z);
                for (let i = 0; i < n; i++)
                    f[j * n + i] = dd[i];
            }
            return f;
        };
        const toSea = pass(seed(true)), toLand = pass(seed(false)), off = DT_MARGIN * DT_RES - 1;
        for (let j = 0; j < m; j++)
            for (let i = 0; i < m; i++) {
                const k = (j + off) * n + i + off;
                const d = cv[k] > 0 ? Math.sqrt(toSea[k]) : -Math.sqrt(toLand[k]);
                out[j * m + i] = Math.max(-DT_MAX, Math.min(DT_MAX, d / DT_RES));
            }
        return out;
    }
    // 到显示岸线的带符号距离（格，陆为正）；离岸太远的块返回 NaN
    function coastTrueDist(A: any, W: number, H: number, x: number, y: number) {
        let M = CTX.dtCache.get(A);
        if (!M) {
            M = new Map<any, any>();
            CTX.dtCache.set(A, M);
        }
        x = ((x % W) + W) % W;
        y = Math.min(H - 0.001, Math.max(0.001, y));
        if (gridSD(coastSD(A, W, H), W, H, x, y) > DT_MAX + DT_BAND)
            return NaN; // 离岸很远：不必建块
        const tx = Math.floor(x / DT_TILE), ty = Math.floor(y / DT_TILE), key = ty * 65536 + tx;
        let T = M.get(key);
        if (T === undefined) {
            T = buildCoastDT(A, W, H, tx, ty);
            M.set(key, T);
            if (M.size > DT_KEEP)
                M.delete(M.keys().next().value);
        }
        if (!T)
            return NaN;
        const m = DT_TILE * DT_RES + 2, u = (x - tx * DT_TILE) * DT_RES - 0.5 + 1, w = (y - ty * DT_TILE) * DT_RES - 0.5 + 1;
        const i = Math.max(0, Math.min(m - 2, Math.floor(u))), j = Math.max(0, Math.min(m - 2, Math.floor(w))), fu = u - i, fw = w - j, k = j * m + i;
        return (T[k] * (1 - fu) + T[k + 1] * fu) * (1 - fw) + (T[k + m] * (1 - fu) + T[k + m + 1] * fu) * fw;
    }
    // 显示用高程的取样位置：近岸随岸线弯曲（同 coastPos）；推演里填平到海平面上一两米的洼地（成块的 1 m 平地，四周是山）
    // 也按同一扭曲场轻度弯曲，平地边缘不再沿格网走成直角方块。flat：每格 0–1 的平地遮罩（由 Render 登记）
    function setFlatMask(A: any, mask: any) { if (A && mask)
        CTX.flatOf.set(A, mask); }
    const FLAT_WARP = 0.45;
    function elevPos(A: any, W: number, H: number, x: number, y: number) {
        if (!sea2(A) || CTX.terrainBindings.has(A))
            return null;
        const F = CTX.flatOf.get(A);
        let af = 0;
        if (F) {
            const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
            af = FLAT_WARP * ((F[yi * W + xi] * (1 - tx) + F[yi * W + xj] * tx) * (1 - ty) + (F[yj * W + xi] * (1 - tx) + F[yj * W + xj] * tx) * ty);
        }
        if (!(af > 0.001))
            return coastPos(A, W, H, x, y);
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p), ac = f <= 0.001 ? 0 : SEA_WARP * Math.min(1, f * 1.6), a = Math.max(ac, af);
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k;
        posOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.62 + warpN(px * 1.1 + 7.3, py * 1.1, pz * 1.1) * 0.26 + warpN(px * 2.9 - 2.1, py * 2.9, pz * 2.9 + 4.4) * 0.12) / Math.max(0.35, c);
        posOut[1] = Math.min(H - 0.001, Math.max(0.001, y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.62 + warpN(px * 1.1, py * 1.1 - 3.9, pz * 1.1) * 0.26 + warpN(px * 2.9, py * 2.9 + 8.8, pz * 2.9 - 1.7) * 0.12)));
        return posOut;
    }
    function coastDist(cv: number, A: any, W: number, H: number, x: number, y: number) {
        const s2 = sea2(A);
        if (!CTX.distFast && !CTX.terrainBindings.has(A)) { // 海岸与湖岸同法
            const de = coastTrueDist(A, W, H, x, y);
            if (de === de) {
                if (de >= 0.2)
                    return de;
                // 紧贴岸线：与本点的海岸值线性外推衔接，岸线上恰好为零（比采样间距更细的小岬小湾也归零）
                const h = 0.08, cl = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
                const gx = (coastSurface(A, W, H, x + h, y, true) - coastSurface(A, W, H, x - h, y, true)) / (2 * h) / cl, gy = (coastSurface(A, W, H, x, y + h, true) - coastSurface(A, W, H, x, y - h, true)) / (2 * h);
                const gm = Math.sqrt(gx * gx + gy * gy), dl = gm > 1e-6 ? Math.max(0, Math.min(0.2, cv / gm)) : Math.max(0, de);
                const u = Math.max(0, Math.min(1, (de - 0.05) / 0.15)), ww = u * u * (3 - 2 * u);
                return dl + (Math.max(0, de) - dl) * ww;
            }
        }
        const x1 = x, y1 = y;
        if (s2) {
            const q = coastWarp2(A, W, H, x, y, SEA_WARP);
            x = q[0];
            y = Math.min(H - 0.001, Math.max(0.001, q[1]));
        }
        const S = coastSD(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const dg = Math.max(0, (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty);
        const t = cv / 100;
        if (t >= 0.85)
            return dg;
        // v2：梯度取宽一些的差分（约 0.4 格），抹平岸线上十分之一格的细碎起伏——否则离岸距离随之乱跳，岸坡上出现一道道刮痕
        x = x1;
        y = y1;
        const h = s2 ? 0.2 : 0.03, cl = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
        const gx = (coastSurface(A, W, H, x + h, y, true) - coastSurface(A, W, H, x - h, y, true)) / (2 * h) / cl, gy = (coastSurface(A, W, H, x, y + h, true) - coastSurface(A, W, H, x, y - h, true)) / (2 * h);
        const gm = Math.sqrt(gx * gx + gy * gy), dl = gm > 1e-6 ? Math.min(1.5, cv / gm) : dg;
        const u = Math.max(0, Math.min(1, (t - 0.45) / 0.4)), w = u * u * (3 - 2 * u); // 起伏带内用局部距离，向外平滑交给格网距离
        const r = dl + (dg - dl) * w;
        // 离海 1.2 格以外改用格网距离：内陆的低洼平地（t 很小）不再被当成“海岸起伏带”，周围山坡不会被收口压成一圈圈下陷的坑
        const v = Math.max(0, Math.min(1, (dg - 1.2) / 1.0)), w2 = v * v * (3 - 2 * v);
        return r + (dg - r) * w2;
    }
    function coastCap(cv: number, A: any, W: number, H: number, x: number, y: number) {
        if (!A) {
            const t = cv / 100;
            return t >= 0.999 ? Infinity : t <= 0 ? 0 : 110 * t / (1 - t);
        }
        const u = coastDist(cv, A, W, H, x, y) / COAST_REACH;
        if (u >= 1)
            return Infinity;
        // v2：岸坡沿海岸变化（崖岸陡、冲积平原缓），近岸低地色带不再处处等宽
        let slope = COAST_SLOPE;
        if (sea2(A)) {
            const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
            const s = coastN(c * Math.cos(lo) * k * 0.11 - 23, c * Math.sin(lo) * k * 0.11, Math.sin(la) * k * 0.11 + 41) * 0.7 + coastN(c * Math.cos(lo) * k * 0.33, c * Math.sin(lo) * k * 0.33 + 12, Math.sin(la) * k * 0.33) * 0.3;
            slope *= Math.exp(1.1 * s + 0.9 * coastBulge(A, W, H, x, y));
        }
        return slope * CTX.coastKm * COAST_REACH * u / (1 - u);
    }
    // 岸线起伏与陆上地势同源：海岸零线的格下岬湾来自 shoreValue 里的分形起伏，这里取它最低频的一层（不扭曲，岸坡只随之缓变）——
    // 岬角（起伏为正、陆地被推向海里）岸坡陡、山脊一路伸到海边；海湾（为负）岸坡缓、湾后是低平谷地。等高线于是随岸线的岬湾起伏，不再与岸线各走各的。
    function coastBulge(_A: unknown, W: number, H: number, x: number, y: number) {
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        return coastN(c * Math.cos(lo) * k * 0.9, c * Math.sin(lo) * k * 0.9, Math.sin(la) * k * 0.9);
    }
    const smin = (b: number, c: number) => { if (c === Infinity)
        return b; const r = b / Math.max(1e-6, c), r4 = r * r * r * r; return b / Math.sqrt(Math.sqrt(1 + r4)); };
    function coastElev(e: number, cv: number, A: any, W: number, H: number, x: number, y: number) {
        if (CTX.terrainBindings.has(A))
            return e;
        if (cv <= 0)
            return e > -0.5 ? -0.5 : e; // 海侧：保持在海平面以下
        const b = e > 1 ? e : 1, v = smin(b, coastCap(cv, A, W, H, x, y));
        return v > 0.5 ? v : 0.5;
    }
    // 只做岸坡包络、不抬升（湖岸用）：高出水面的部分按到岸距离平滑收口，水面以下的陆地（出湖河谷等）原样保留
    function coastLimit(e: number, cv: number, A: any, W: number, H: number, x: number, y: number) { return e > 0 ? smin(e, coastCap(cv, A, W, H, x, y)) : e; }
    // 某一高程层（等高线）在该点是否仍落在收口后的地表之上（≥ 该层 60%）
    function coastKeeps(level: number, cv: number, A: any, W: number, H: number, x: number, y: number) { if (cv <= 0)
        return false; if (CTX.terrainBindings.has(A))
        return true; return smin(level, coastCap(cv, A, W, H, x, y)) >= 0.6 * level; }
    function setCoastScale(km: number) { if (km > 0 && isFinite(km)) {
        CTX.coastKm = km;
        // 渲染器在私有上下文里设尺度时，默认上下文（worker 推演段的 coastElev/coastKeeps 读它）也要同步，
        // 否则默认上下文永远停在初始 24 公里/格，与渲染地图的岸坡包络不一致（上游单例语义）。
        if (DEFAULT_CTX !== CTX) DEFAULT_CTX.coastKm = km; } }
    // Signed distance in native cells keeps a two-metre lake and an 8000 m summit
    // on opposite sides of the same shoreline without pinning it to a grid line.
    function drawnShoreSampler(W: number, H: number, read: any, isLake: any) {
        // Keep adjacent scanlines resident across a wide brush or render tile.
        const columns = 2 ** Math.ceil(Math.log2(Math.min(W, 512))), slots = columns * 8;
        const ids = new Int32Array(slots).fill(-1), rawIds = ids.slice();
        const values = new Float64Array(slots), raw = new Float64Array(slots), lakes = new Int32Array(slots);
        const metricIds = ids.slice(), metrics = new Float64Array(slots), metricLake = new Int32Array(slots);
        const rings = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
            [2, 0], [0, 2], [-2, 0], [0, -2], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1],
            [2, 2], [-2, 2], [-2, -2], [2, -2]];
        const lengths = rings.map(([dx, dy]: number[]) => Math.hypot(dx, dy) - .5);
        const wrap = (x: number) => x >= 0 && x < W ? x : (x % W + W) % W, bound = (y: number) => y < 0 ? 0 : y >= H ? H - 1 : y;
        const slot = (x: number, y: number) => (y & 7) * columns + (x & (columns - 1));
        function input(x: number, y: number) {
            const i = slot(x, y), id = y * W + x;
            if (rawIds[i] !== id) {
                rawIds[i] = id;
                raw[i] = read(x, y);
            }
            return raw[i];
        }
        function metric(x: number, y: number) {
            const id = y * W + x, i = slot(x, y);
            if (metricIds[i] === id)
                return i;
            const wet = input(x, y) <= 0;
            let distance = 2.5, nearest = wet && (!isLake || isLake(x, y)) ? id : -1;
            for (let k = 0; k < rings.length; k++) {
                const xx = wrap(x + rings[k][0]), yy = bound(y + rings[k][1]);
                if ((input(xx, yy) <= 0) === wet)
                    continue;
                distance = lengths[k];
                if (!wet && (!isLake || isLake(xx, yy)))
                    nearest = yy * W + xx;
                break;
            }
            metrics[i] = wet ? -distance : distance;
            metricIds[i] = id;
            metricLake[i] = nearest;
            return i;
        }
        const kernel = [1, 4, 6, 4, 1];
        function node(x: number, y: number) {
            x = wrap(x);
            y = bound(y);
            const id = y * W + x, i = slot(x, y);
            if (ids[i] === id)
                return i;
            const center = metric(x, y), dist = metrics[center], sign = dist > 0 ? 1 : -1;
            lakes[i] = metricLake[center];
            let z = 0;
            for (let j = -2; j <= 2; j++) {
                const yy = bound(y + j), weight = kernel[j + 2];
                for (let k = -2; k <= 2; k++) {
                    const n = metric(wrap(x + k), yy);
                    z += weight * kernel[k + 2] * metrics[n];
                    if (lakes[i] < 0 && metricLake[n] >= 0)
                        lakes[i] = metricLake[n];
                }
            }
            z = z / 256;
            if (Math.abs(dist) === .5) {
                // Preserve tips, islands and the spine of a one-cell strait. Ordinary
                // stair corners retain their category while the curvature spans cells.
                const l = (input(wrap(x - 1), y) > 0) === (dist > 0), r = (input(wrap(x + 1), y) > 0) === (dist > 0);
                const u = (input(x, bound(y - 1)) > 0) === (dist > 0), d = (input(x, bound(y + 1)) > 0) === (dist > 0);
                const spine = (!u && !d) || (!l && !r);
                z = sign * Math.max(spine ? .46 : .19, Math.min(.75, sign * z));
            }
            let variation = 0;
            if (Math.abs(z) < 2.4) {
                const lon = x * 2 * Math.PI / W, r = W / (2 * Math.PI) * .52;
                variation = .16 * warpN(Math.cos(lon) * r, Math.sin(lon) * r, y * .52);
            }
            values[i] = sign * Math.max(.035, Math.min(1, sign * (z + variation) / 2.5));
            ids[i] = id;
            return i;
        }
        // The interpolating cubic gives C1 banks and retains the height sign at
        // isolated native water/land centres. Cache one bicubic patch per sampler.
        let lastX = -1, lastY = -1, lastTy = -1, saddle = false, inside = 0;
        const patch = new Float64Array(16), cols = new Float64Array(4);
        function sample(x: number, y: number, tx: number, ty: number) {
            if (x !== lastX || y !== lastY) {
                lastX = x;
                lastY = y;
                lastTy = -1;
                (sample as any).lakeCell = -1;
                let closest = Infinity;
                for (let j = 0; j < 4; j++)
                    for (let k = 0; k < 4; k++) {
                        const i = node(x + k - 1, y + j - 1);
                        patch[j * 4 + k] = values[i];
                        if (lakes[i] >= 0 && j >= 1 && j <= 2 && k >= 1 && k <= 2 && Math.abs(values[i]) < closest) {
                            (sample as any).lakeCell = lakes[i];
                            closest = Math.abs(values[i]);
                        }
                    }
                (sample as any).nearLake = (sample as any).lakeCell >= 0;
                inside = Math.min(patch[5], patch[6], patch[9], patch[10]) > 0 ? 1 : Math.max(patch[5], patch[6], patch[9], patch[10]) < 0 ? -1 : 0;
                saddle = (patch[5] > 0) === (patch[10] > 0) && (patch[6] > 0) === (patch[9] > 0) && (patch[5] > 0) !== (patch[6] > 0);
            }
            if (lastTy !== ty) {
                lastTy = ty;
                for (let k = 0; k < 4; k++)
                    cols[k] = crRaw(patch[k], patch[4 + k], patch[8 + k], patch[12 + k], ty);
            }
            let v = crRaw(cols[0], cols[1], cols[2], cols[3], tx);
            if (inside && inside * v < .001)
                v = .001 * inside;
            // Separate diagonally touching pools, as in the four-neighbour flood.
            if (saddle) {
                const span = Math.min(tx, 1 - tx, ty, 1 - ty), gap = Math.abs(patch[5] > 0 ? tx - ty : tx + ty - 1);
                if (span > 0 && gap < span) {
                    const t = 1 - gap / span, margin = .04 - v, blend = Math.max(0, .04 - Math.abs(margin));
                    v += t * t * (3 - 2 * t) * (Math.max(0, margin) + blend * blend / .16);
                }
            }
            return Math.max(-1, Math.min(1, v));
        }
        (sample as any).nearLake = false;
        (sample as any).lakeCell = -1;
        return sample;
    }
    function drawnBankHeight(e: number, level: number, shore: number) {
        if (shore <= 0)
            return level;
        if (shore >= 1)
            return e;
        const t = shore * shore * (3 - 2 * shore);
        return level + (e - level) * t;
    }
    // 地形设色与道路断面使用同一组局部起伏，避免两种比例尺下山谷错位。
    function reliefSampler(W: number, n2: any, j2: any) {
        // 缩放细节：低地是柔和的分形起伏；起伏越大（山地）越多换成“脊状”多重分形——尖脊、支脊与其间的冲沟，
        // 坐标先做一次轻微域扭曲，山脊不再是均匀的圆团。均值为零，不整体抬高或压低地表。
        function reliefNoise(x: number, y: number, octaves: number, amplitude: number) {
            let sum = 0, frequency = 0.9, a = amplitude;
            for (let octave = 0; octave < octaves; octave++) {
                sum += n2(x * frequency, y * frequency) * a;
                frequency *= 2.1;
                a *= 0.5;
            }
            const rugged = Math.max(0, Math.min(1, (amplitude - 40) / 140));
            if (!(rugged > 0))
                return sum;
            // 山地：两到三层“脊状”起伏（波长约 2–3 格起），坐标先轻微扭曲，主脊连贯、支脊变细，脊间自然成沟
            const wx = x + 0.6 * j2(x * 0.22 + 11.3, y * 0.22), wy = y + 0.6 * j2(x * 0.22, y * 0.22 - 7.9);
            let ridge = 0, f2 = 0.42, a2 = amplitude * 1.6, weight = 1;
            for (let octave = 0; octave < Math.min(3, octaves); octave++) {
                let r = 1 - Math.abs(n2(wx * f2 + 3.7, wy * f2 - 1.3));
                r *= r;
                ridge += (r * weight - 0.4) * a2;
                weight = Math.min(1, r * 1.8);
                f2 *= 2.2;
                a2 *= 0.42;
            }
            return sum * (1 - 0.5 * rugged) + ridge * rugged;
        }
        function wrappedReliefNoise(x: number, y: number, octaves: number, amplitude: number) {
            if (x < 0 || x >= W)
                x = ((x % W) + W) % W;
            const detail = reliefNoise(x, y, octaves, amplitude);
            // Continue the western noise field through the last two native columns.
            // Smoothstep matches its slope at the join and the existing relief inland.
            if (x <= W - 2)
                return detail;
            const t = (x - (W - 2)) / 2;
            return detail + (reliefNoise(x - W, y, octaves, amplitude) - detail) * t * t * (3 - 2 * t);
        }
        return wrappedReliefNoise;
    }
