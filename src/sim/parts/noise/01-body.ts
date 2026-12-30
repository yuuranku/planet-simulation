    // 海岸状态全部收进 context 对象：标量（版本/尺度/快速开关）+ 注册表 + 六个派生缓存。
    // 默认上下文即历史行为（旧 setter 写它）；多世界/多渲染器场景用 createCoastContext
    // 另开一份，采样期间用 withCoastContext(ctx, fn) 进入，返回时自动恢复上一份。
    function makeCoastContext() {
        return {
            coastVersion: 1, coastKm: 24, distFast: false,
            proxCache: new WeakMap(), tCache: new WeakMap(), shoreGradeCache: new WeakMap(),
            rgCache: new WeakMap(), sdCache: new WeakMap(), dtCache: new WeakMap(),
            terrainBindings: new WeakMap(), surveyedShore: new WeakMap(),
            warpAmp: new WeakMap(), roughOf: new WeakMap(), lakeNearOf: new WeakMap(), flatOf: new WeakMap(),
        };
    }
    let CTX: any = makeCoastContext();
    const DEFAULT_CTX: any = CTX; // 默认上下文对象（终身不变）：setCoastScale 同步写它，见 02-body 的 setCoastScale。
    function createCoastContext() { return makeCoastContext(); }
    function withCoastContext(ctx: any, fn: any) {
        const prev = CTX;
        CTX = ctx;
        try { return fn(); } finally { CTX = prev; }
    }
    const { mulberry32: mulberry32Sim, simplex2: simplex2Sim, simplex3, fbm3, ridged3, fbm2 } = G.NoiseCore;
    // 三次 B 样条曲面采样（格心坐标 x+0.5），经度环绕：海岸、湖岸与河口共用这一连续地表，岸线为光滑曲线
    function bspline(A: any, W: number, H: number, x: number, y: number) {
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const ux = 1 - tx, uy = 1 - ty;
        const wx0 = ux * ux * ux / 6, wx1 = (3 * tx * tx * tx - 6 * tx * tx + 4) / 6, wx2 = (-3 * tx * tx * tx + 3 * tx * tx + 3 * tx + 1) / 6, wx3 = tx * tx * tx / 6;
        const wy = [uy * uy * uy / 6, (3 * ty * ty * ty - 6 * ty * ty + 4) / 6, (-3 * ty * ty * ty + 3 * ty * ty + 3 * ty + 1) / 6, ty * ty * ty / 6];
        let xa = x0 - 1;
        xa = ((xa % W) + W) % W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let s = 0;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const r = yy * W;
            s += wy[j] * (A[r + xa] * wx0 + A[r + xb] * wx1 + A[r + xc] * wx2 + A[r + xd] * wx3);
        }
        return s;
    }
    // 统一地表：Catmull-Rom 三次插值（经过每个格心原值、格间为圆滑曲线）。海岸、湖岸、分层设色、等高线交点、河口与港口都用它，彼此对齐。
    // 三次插值，但结果夹在两端格心值之间：保留圆滑，不产生过冲（落差大的岸边不会冒出假陆点 / 假水点）
    function cr(p0: number, p1: number, p2: number, p3: number, t: number) { const v = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); const lo = p1 < p2 ? p1 : p2, hi = p1 < p2 ? p2 : p1; return v < lo ? lo : v > hi ? hi : v; }
    const crRaw = (p0: number, p1: number, p2: number, p3: number, t: number) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const bindSurveyedShore = (elev: any, sample: any) => CTX.surveyedShore.set(elev, sample);
    // Read-only queries over the current context registrations (inheritance/diagnostics).
    const coastWarpOf = (A: any) => { if (!A) return null; const amp = CTX.warpAmp.get(A), rough = CTX.roughOf.get(A); return amp === undefined && rough === undefined ? null : { amp, rough }; };
    const terrainPolicyOf = (A: any) => A ? CTX.terrainBindings.get(A) || null : null;
    const surveyedShoreOf = (A: any) => A ? CTX.surveyedShore.get(A) || null : null;
    function bindTerrain(A: any, policy: any) { if (A && policy)
        CTX.terrainBindings.set(A, policy); }
    function terrainSurface(A: any, W: number, H: number, x: number, y: number) {
        const sx = ((x - 0.5) % W + W) % W, sy = Math.max(0, Math.min(H - 1, y - 0.5));
        const x0 = Math.floor(sx), x1 = (x0 + 1) % W, y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
        return (A[y0 * W + x0] * (1 - tx) + A[y0 * W + x1] * tx) * (1 - ty) + (A[y1 * W + x0] * (1 - tx) + A[y1 * W + x1] * tx) * ty;
    }
    // Reconstruct the visible relief between the original height samples. Monotone
    // Hermite slopes keep every sampled summit and valley, with no extra extrema.
    // Four cached columns are enough when scanning a screen row at high zoom.
    function reliefHeightSampler(W: number, H: number, read: any) {
        const columnId = [-1, -1, -1, -1], z = [0, 0, 0, 0], linear = [0, 0, 0, 0], normal = [0, 0, 0, 0];
        const tangent = (left: number, right: number) => left * right > 0 ? 2 * left * right / (left + right) : 0;
        let row = -1, fy = -1, last = -1, start = 0, span = 0, m0 = 0, m1 = 0, a = 0, b = 0;
        let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
        function column(x: number) {
            const slot = x & 3;
            if (columnId[slot] !== x) {
                columnId[slot] = x;
                const s = read(x, row), e = read(x, Math.min(H - 1, row + 1)), dy = e - s;
                const before = read(x, Math.max(0, row - 1)), after = read(x, Math.min(H - 1, row + 2));
                const up = tangent(s - before, dy), down = tangent(dy, after - e);
                normal[slot] = crRaw(before, s, e, after, fy);
                linear[slot] = s * (1 - fy) + e * fy;
                z[slot] = s + fy * (up + fy * (3 * dy - 2 * up - down + fy * (up + down - 2 * dy)));
            }
            return z[slot];
        }
        function sample(x: number, y: number, tx: number, ty: number) {
            if (row !== y || fy !== ty) {
                row = y;
                fy = ty;
                last = -1;
                columnId.fill(-1);
            }
            if (last !== x) {
                last = x;
                const next = (x + 1) % W, left = (x - 1 + W) % W, right = (next + 1) % W, prev = column(left);
                n0 = normal[left & 3];
                start = column(x);
                a = linear[x & 3];
                n1 = normal[x & 3];
                const end = column(next);
                b = linear[next & 3];
                n2 = normal[next & 3];
                span = end - start;
                m0 = tangent(start - prev, span);
                m1 = tangent(span, column(right) - end);
                n3 = normal[right & 3];
            }
            const original = a * (1 - tx) + b * tx;
            if (original <= 0)
                return original;
            const value = start + tx * (m0 + tx * (3 * span - 2 * m0 - m1 + tx * (m0 + m1 - 2 * span)));
            // The source's bilinear zero line defines the physical land/sea boundary.
            // Fade the correction into that line when it could move it.
            const offset = value - original, width = 2 * Math.abs(offset);
            if (original >= width)
                return value;
            const u = original / width;
            return original + offset * u * u * (3 - 2 * u);
        }
        // Only illumination uses these centred derivatives from the original sampled
        // surface. Slope limiting must not pin normals to each separate grid axis.
        (sample as any).normalHeight = (tx: number, elevation: number) => {
            if (elevation <= 3900)
                return elevation;
            const t = Math.min(1, (elevation - 3900) / 1700);
            return elevation + (crRaw(n0, n1, n2, n3, tx) - elevation) * t * t * (3 - 2 * t);
        };
        return sample;
    }
    function surfaceRaw(A: any, W: number, H: number, x: number, y: number) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        let xa = (x0 - 1) % W;
        if (xa < 0)
            xa += W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let r0 = 0, r1 = 0, r2 = 0, r3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                r0 = v;
            else if (j === 1)
                r1 = v;
            else if (j === 2)
                r2 = v;
            else
                r3 = v;
        }
        return crRaw(r0, r1, r2, r3, ty);
    }
    const sr2out = [0, 0];
    function surfaceRaw2(A: any, B: any, W: number, H: number, x: number, y: number) {
        if (CTX.terrainBindings.has(A)) {
            sr2out[0] = terrainSurface(A, W, H, x, y);
            sr2out[1] = terrainSurface(B, W, H, x, y);
            return sr2out;
        }
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        let xa = (x0 - 1) % W;
        if (xa < 0)
            xa += W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                a0 = v;
            else if (j === 1)
                a1 = v;
            else if (j === 2)
                a2 = v;
            else
                a3 = v;
            const w = crRaw(B[o + xa], B[o + xb], B[o + xc], B[o + xd], tx);
            if (j === 0)
                b0 = w;
            else if (j === 1)
                b1 = w;
            else if (j === 2)
                b2 = w;
            else
                b3 = w;
        }
        sr2out[0] = crRaw(a0, a1, a2, a3, ty);
        sr2out[1] = crRaw(b0, b1, b2, b3, ty);
        return sr2out;
    }
    function surface(A: any, W: number, H: number, x: number, y: number) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const xa = ((x0 - 1) % W + W) % W, xb = (xa + 1) % W, xc = (xb + 1) % W, xd = (xc + 1) % W;
        let r0 = 0, r1 = 0, r2 = 0, r3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                r0 = v;
            else if (j === 1)
                r1 = v;
            else if (j === 2)
                r2 = v;
            else
                r3 = v;
        }
        const v = crRaw(r0, r1, r2, r3, ty);
        return v < lo ? lo : v > hi ? hi : v; // 只夹在本格四角的范围内：各向同性，不产生横平竖直的台阶，也不过冲
    }
    // 海岸地表：在统一地表上叠加只在零线附近起作用的分形起伏（格网以下的小岬、小湾、礁石），
    // 所有判断“是不是海”的地方（设色、河口、港口、城市）都用它，彼此一致；远离海岸时与 surface 完全相同。
    const coastN = simplex3(424242);
    const trapMapNoi: WeakMap<object, Set<() => void>> = ((G as any).__atlasWasmTraps ||= new WeakMap());
    function registerWasmTrapNoi(ex: object | null | undefined, fb: () => void) {
        if (!ex || typeof ex !== 'object') return;
        let set = trapMapNoi.get(ex);
        if (!set) trapMapNoi.set(ex, set = new Set());
        set.add(fb);
    }
    function poisonWasmNoi(ex: object | null | undefined, fb: () => void) {
        const set = ex && trapMapNoi.get(ex);
        if (set) {
            trapMapNoi.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    }
    let proxKernel: any = null;
    function bindCoastProx(instance: any) {
        const exproxKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exproxKernel || !exproxKernel.memory || ['prox_buffer','prox_prepare','prox_run'].some(n => typeof exproxKernel[n] !== 'function')) { bindCoastProxFallback(); return; }
        proxKernel = exproxKernel;
        registerWasmTrapNoi(exproxKernel, () => { if (proxKernel === exproxKernel) bindCoastProxFallback(); });
    }
    function bindCoastProxFallback() {
        proxKernel = null; // JS 兜底即 coastProx/shoreGrade 的原实现
    }
    function coastProxRust(A: any, W: number, H: number, grade: boolean) {
        if (!proxKernel || !Number.isInteger(W) || W <= 0 || !Number.isInteger(H) || H <= 0 || A.length !== W * H)
            return null;
        const kernel = proxKernel;
        try {
            const { memory, prox_prepare, prox_buffer, prox_run } = kernel;
            if (!prox_prepare(W, H))
                return null;
            new Float32Array(memory.buffer, (prox_buffer(0) >>> 0), A.length).set(A);
            prox_run(grade ? 1 : 0);
            const prox = new Float32Array(memory.buffer, (prox_buffer(1) >>> 0), A.length).slice();
            const grd = grade ? new Float32Array(memory.buffer, (prox_buffer(2) >>> 0), A.length).slice() : null;
            return { prox, grd };
        } catch (e) { poisonWasmNoi(kernel, () => { if (proxKernel === kernel) bindCoastProxFallback(); }); return null; }
    }
    function coastProx(A: any, W: number, H: number) {
        let P = CTX.proxCache.get(A);
        if (P)
            return P;
        const PR = coastProxRust(A, W, H, false);
        if (PR) {
            CTX.proxCache.set(A, PR.prox);
            return PR.prox;
        }
        let B = Float32Array.from(A, (v: number) => v > 0 ? 1 : -1);
        for (let it = 0; it < 2; it++) {
            const C = new Float32Array(B.length);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    let s2 = 0, n = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            s2 += B[yy * W + ((x + dx) % W + W) % W];
                            n++;
                        }
                    }
                    C[y * W + x] = s2 / n;
                }
            B = C;
        }
        CTX.proxCache.set(A, B);
        return B;
    }
    // 海陆场压缩到 ±1。岸线的分形细节来自这张连续场，零线还须有邻近水陆样本支撑。
    function coastT(A: ArrayLike<number>): Float32Array {
        const cached = CTX.tCache.get(A);
        if (cached) return cached;
        // 湖岸场远离湖泊的绝大部分格点是同一个干地值，沿用相同的浮点运算及舍入。
        const T = new Float32Array(A.length), dry = Math.tanh(300 / 25);
        for (let i = 0; i < A.length; i++)
            T[i] = A[i] === 300 ? dry : Math.tanh(A[i] / 25);
        CTX.tCache.set(A, T);
        return T;
    }
    function shoreGrade(A: any, W: number, H: number) {
        let field = CTX.shoreGradeCache.get(A);
        if (field)
            return field;
        const GR = coastProxRust(A, W, H, true);
        if (GR) {
            CTX.shoreGradeCache.set(A, GR.grd);
            if (!CTX.proxCache.has(A))
                CTX.proxCache.set(A, GR.prox);
            return GR.grd;
        }
        field = new Float32Array(A.length);
        const proximity = coastProx(A, W, H);
        for (let y = 0; y < H; y++) {
            const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
            for (let x = 0; x < W; x++) {
                if (Math.abs(proximity[row + x]) >= 1)
                    continue;
                const dx = (A[row + (x + 1 === W ? 0 : x + 1)] - A[row + (x === 0 ? W - 1 : x - 1)]) * .5;
                const dy = (A[south + x] - A[north + x]) * .5;
                field[row + x] = Math.sqrt(dx * dx + dy * dy);
            }
        }
        CTX.shoreGradeCache.set(A, field);
        return field;
    }
    // 岸边反差用于在同一个高程场上定位零线（正值为陆，负值为水）。
    function coastRange(A: ArrayLike<number>, W: number, H: number): Float32Array {
        const cached = CTX.rgCache.get(A);
        if (cached) return cached;
        const T = coastT(A), R = new Float32Array(A.length);
        // 3×3 窗口每向东移动一格，只读新进入的那一列。两端各带一列跨经线邻居。
        for (let y = 0; y < H; y++) {
            const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
            let westMin = 9, westMax = -9, midMin = 9, midMax = -9;
            for (let x = -1; x <= W; x++) {
                const i = x < 0 ? W - 1 : x === W ? 0 : x;
                const a = T[north+i], b = T[row+i], c = T[south+i];
                let lo = 9, hi = -9;
                if (a < lo) lo = a;
                if (a > hi) hi = a;
                if (b < lo) lo = b;
                if (b > hi) hi = b;
                if (c < lo) lo = c;
                if (c > hi) hi = c;
                if (x > 0) R[row+x-1] = Math.max(westMax, midMax, hi) - Math.min(westMin, midMin, lo);
                westMin = midMin; westMax = midMax;
                midMin = lo; midMax = hi;
            }
        }
        CTX.rgCache.set(A, R);
        return R;
    }
    // view：显示用（设色、海岸线、近岸收口、等高线裁剪、城市图）。推演（河口、港口、城市选址）不传，同一种子的结果与旧版一致
    // 显示岸线的域扭曲（1.4.6）：海陆、湖陆零线来自格网，两格之间总落在中点附近，岸线于是沿格子走成圆角方块、笔直长边和等宽“手指”。
    // 显示时（view）按平滑噪声把采样位置偏移约半格（波长 2–3 格，再叠一层细波），只在岸线附近起作用（离岸两格外为零、连续过渡），
    // 岸线随之自然弯曲。只登记了幅度的场才扭曲（新规则世界的海岸与湖岸）；推演（不传 view）不变。
    const warpN = simplex3(737373);
    // amp：域扭曲幅度（格）；rough：零线附近格下小岬小湾的强度倍数（湖岸多为低平岸，取小一些，不成“云朵边”）
    function setCoastWarp(A: any, amp: number, rough: number) { if (A && amp > 0)
        CTX.warpAmp.set(A, amp); if (A && rough > 0)
        CTX.roughOf.set(A, rough); }
    const warpOut = [0, 0];
    function coastWarp(A: any, W: number, H: number, x: number, y: number, amp: number) {
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p);
        warpOut[0] = x;
        warpOut[1] = y;
        if (f <= 0.001)
            return warpOut;
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k, a = amp * Math.min(1, f * 1.6);
        warpOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.72 + warpN(px * 1.15 + 7.3, py * 1.15, pz * 1.15) * 0.28);
        warpOut[1] = y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.72 + warpN(px * 1.15, py * 1.15 - 3.9, pz * 1.15) * 0.28);
        return warpOut;
    }
    // 地形 v2（新世界）的海岸：由模拟与显示共用（不分 view），河口、港口、城址与地图看到的是同一条岸线。
    // ① 三层域扭曲（波长约 2.4 / 0.9 / 0.35 格）把格网里的圆角、等宽“手指”和长直边揉弯；
    // ② 五个倍频的分形起伏一直细到十分之一格，放大时岸线仍有小湾、小岬与礁石；
    // ③ 低频“海岸性格”让同一条海岸崎岖岩岸与平直沙岸交替。旧存档（v1）不受影响。
    // 湖岸已由 setCoastWarp 登记自己的参数，仍走原规则。
    function setCoastVersion(v: number) { CTX.coastVersion = v >= 2 ? 2 : 1; }
    function coastVersionOf() { return CTX.coastVersion; }
    const SEA_WARP = 0.7;
    const sea2 = (A: any) => CTX.coastVersion >= 2 && !CTX.roughOf.has(A) && !CTX.warpAmp.has(A);
    function coastWarp2(A: any, W: number, H: number, x: number, y: number, amp: number) {
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p);
        warpOut[0] = x;
        warpOut[1] = y;
        if (f <= 0.001)
            return warpOut;
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k, a = amp * Math.min(1, f * 1.6);
        warpOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.62 + warpN(px * 1.1 + 7.3, py * 1.1, pz * 1.1) * 0.26 + warpN(px * 2.9 - 2.1, py * 2.9, pz * 2.9 + 4.4) * 0.12) / Math.max(0.35, c);
        warpOut[1] = y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.62 + warpN(px * 1.1, py * 1.1 - 3.9, pz * 1.1) * 0.26 + warpN(px * 2.9, py * 2.9 + 8.8, pz * 2.9 - 1.7) * 0.12);
        return warpOut;
    }
    function shoreValue(A: any, W: number, H: number, x: number, y: number, view: any, boundDisplay?: any) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const s2 = sea2(A);
        if (s2) {
            const q = coastWarp2(A, W, H, x, y, SEA_WARP);
            x = q[0];
            y = q[1];
        }
        else if (view) {
            const amp = CTX.warpAmp.get(A);
            if (amp) {
                const q = coastWarp(A, W, H, x, y, amp);
                x = q[0];
                y = q[1];
            }
        }
        const T = coastT(A);
        const t = surfaceRaw(T, W, H, x, y);
        if (t > 0.85 || t < -0.85)
            return t * 100;
        const P = coastProx(A, W, H), RG = coastRange(A, W, H);
        const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const wgt = Math.max(0, 1 - Math.abs(p) * 1.4);
        let v = t * 100;
        if (wgt > 0) {
            const range = (RG[yi * W + xi] * (1 - tx) + RG[yi * W + xj] * tx) * (1 - ty) + (RG[yj * W + xi] * (1 - tx) + RG[yj * W + xj] * tx) * ty;
            const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
            const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k;
            if (s2) {
                const n = coastN(px * 0.9, py * 0.9, pz * 0.9) * 0.44 + coastN(px * 2.3 + 5, py * 2.3, pz * 2.3) * 0.26 + coastN(px * 5.7 - 9, py * 5.7, pz * 5.7) * 0.15
                    + coastN(px * 13.3 + 3, py * 13.3, pz * 13.3 - 6) * 0.09 + coastN(px * 31 - 4, py * 31 + 2, pz * 31) * 0.06;
                const ch = 0.5 + 0.5 * coastN(px * 0.075 + 31, py * 0.075, pz * 0.075 - 17); // 海岸性格：波长约十几格
                const amp = (0.1 + 0.32 * range) * (0.4 + 1.2 * ch);
                v = 100 * (t + amp * n * wgt * Math.max(0, 1 - Math.abs(t) / 0.85));
            }
            else {
                const n = coastN(px * 0.9, py * 0.9, pz * 0.9) * 0.55 + coastN(px * 2.3 + 5, py * 2.3, pz * 2.3) * 0.3 + coastN(px * 5.7 - 9, py * 5.7, pz * 5.7) * 0.15;
                const amp = Math.min(0.45, 0.06 + 0.2 * range) * (view && CTX.roughOf.has(A) ? CTX.roughOf.get(A) : 1); // 陡岸（陆海反差大）起伏大，低平海岸只轻微起伏
                v = 100 * (t + amp * n * wgt * wgt * Math.exp(-Math.abs(t) / 0.35) * Math.max(0, 1 - Math.abs(t) / 0.85));
            }
        }
        if (view && v <= 0.5)
            v = inlandLift(A, W, H, v, xi, xj, yi, yj, tx, ty);
        if (!boundDisplay)
            return v;
        // A cubic can cross zero between four submerged samples on a level shelf.
        // Limit that excursion by the continuous local support for the opposite side.
        // Within a mixed cell the original warped, textured shoreline has room to move.
        const a = T[yi * W + xi], b = T[yi * W + xj], c = T[yj * W + xi], d = T[yj * W + xj];
        const landWeight = (+(a > 0) * (1 - tx) + +(b > 0) * tx) * (1 - ty) + (+(c > 0) * (1 - tx) + +(d > 0) * tx) * ty;
        const linear = 100 * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
        if (v > linear && linear <= 0)
            return Math.min(v, 400 * landWeight + Math.max(-0.05, linear));
        if (v < linear && linear > 0)
            return Math.max(v, -400 * (1 - landWeight) + Math.min(0.05, linear));
        return v;
    }
    function coastClearance(A: any, W: number, H: number, x: number, y: number) { return shoreValue(A, W, H, x, y, true); }
    function coastSurface(A: any, W: number, H: number, x: number, y: number, view: any) {
        const surveyed = CTX.surveyedShore.get(A);
        if (surveyed) {
            const coast = surveyed(x, y);
            if (coast !== null) return coast;
        }
        const bank = shoreValue(A, W, H, x, y, view, view);
        if (!view || CTX.terrainBindings.has(A) || Math.abs(bank) >= 100)
            return bank;
        const grade = terrainSurface(shoreGrade(A, W, H), W, H, x, y);
        if (grade <= 25)
            return bank;
        // 陡坡格点若先压缩高度，正负值趋于一致，斜岸就会被拉成阶梯。
        // 加入先插值再压缩的原高程；两者给出相同海陆判断处，显示与通行判定一致。
        const z = terrainSurface(A, W, H, x, y);
        const support = Math.min(1, (100 - Math.abs(bank)) / 20);
        const mix = .85 * (1 - 25 / grade) * support * support * (3 - 2 * support);
        return bank + (100 * Math.tanh(z / grade) - bank) * mix;
    }
    // 内陆低地（湖底、填平的海平面以下洼地，高程仅 1–2 m）：不夹值三次插值在两侧高地之间会下冲到 0 以下，
    // 冒出一块块“海水”（湖里的浅色斑、平原上带一圈等高线的小坑）。离真正的海超过 1.6 格的地方不可能是海：按到海格的距离抬回陆面（连续，不留接缝）
    function inlandLift(A: any, W: number, H: number, v: number, xi: number, xj: number, yi: number, yj: number, tx: number, ty: number) {
        const S = coastSD(A, W, H), dg = (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty;
        return dg > 1.6 ? Math.max(v, Math.min(0.5, (dg - 1.6) * 10)) : v;
    }
    // 近岸高程收口：设色 / 晕渲 / 等高线所用高程是一张与海岸线严格对齐的连续地表——海岸线就是它的 0 m 等高线。
    // 做法：求每一点到“真实海岸线”（coastSurface 零线，含格下小岬小湾）的距离 d，
    //   近岸（海岸地表的起伏带内）用局部 |海岸地表| / 梯度 精确求距，离岸稍远处平滑过渡到格网带符号距离场；
    //   再以坡度包络 cap(d) = 岸坡 × d（离岸 COAST_REACH 格外放开）与原高程取平滑最小值。
    // 于是高程在海岸线上恰好归零、向内单调平滑回升，色带、晕渲、等高线都绕着海岸走，不会被海岸线截断。
    // 低平海岸远低于包络，几乎不受影响；内陆高山不受影响。
    const COAST_SLOPE = 22; // 远包络：平均岸坡（米 / 千米）
    const COAST_REACH = 2.2; // 远包络作用范围（格）
    let sdKernel: any = null;
    function bindCoastSD(instance: any) {
        const exsdKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exsdKernel || !exsdKernel.memory || ['sd_buffer','sd_prepare','sd_run'].some(n => typeof exsdKernel[n] !== 'function')) { bindCoastSDFallback(); return; }
        sdKernel = exsdKernel;
        registerWasmTrapNoi(exsdKernel, () => { if (sdKernel === exsdKernel) bindCoastSDFallback(); });
    }
    function bindCoastSDFallback() {
        sdKernel = null; // JS 兜底即下方 coastSD 的原两遍倒角距离变换
    }
    let dtKernel: any = null;
    function bindCoastDt(instance: any) {
        const exdtKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exdtKernel || !exdtKernel.memory || ['dt_buffer','dt_prepare','dt_run'].some(n => typeof exdtKernel[n] !== 'function')) { bindCoastDtFallback(); return; }
        dtKernel = exdtKernel;
        registerWasmTrapNoi(exdtKernel, () => { if (dtKernel === exdtKernel) bindCoastDtFallback(); });
    }
    function bindCoastDtFallback() {
        dtKernel = null; // JS 兜底即 buildCoastDT 内的种子+edt1 原实现
    }
    function buildCoastDTRust(cv: any, n: number, m: number, cy0: number, H: number) {
        if (!dtKernel || !Number.isInteger(n) || n <= 0 || !Number.isInteger(m) || m <= 0 || !cv || cv.length !== n * n || !(H > 0))
            return null;
        const kernel = dtKernel;
        try {
            const { memory, dt_prepare, dt_buffer, dt_run } = kernel;
            if (!dt_prepare(n))
                return null;
            new Float32Array(memory.buffer, (dt_buffer(0) >>> 0), n * n).set(cv);
            const rs = new Float64Array(n);
            for (let j = 0; j < n; j++) {
                const y = cy0 + (j + 0.5) / DT_RES, c = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
                rs[j] = c * c;
            }
            new Float64Array(memory.buffer, (dt_buffer(2) >>> 0), n).set(rs);
            dt_run();
            return new Float32Array(memory.buffer, (dt_buffer(1) >>> 0), m * m).slice();
        } catch (e) { poisonWasmNoi(kernel, () => { if (dtKernel === kernel) bindCoastDtFallback(); }); return null; }
    }
    function coastSDRust(A: any, W: number, H: number, globalH: number, firstRow: number) {
        if (!sdKernel || !Number.isInteger(W) || W <= 0 || !Number.isInteger(H) || H <= 0 || A.length !== W * H)
            return null;
        const kernel = sdKernel;
        try {
            const { memory, sd_prepare, sd_buffer, sd_run } = kernel;
            if (!sd_prepare(W, H, globalH, firstRow))
                return null;
            new Float32Array(memory.buffer, (sd_buffer(0) >>> 0), A.length).set(A);
            sd_run();
            return new Float32Array(memory.buffer, (sd_buffer(1) >>> 0), A.length).slice();
        } catch (e) { poisonWasmNoi(kernel, () => { if (sdKernel === kernel) bindCoastSDFallback(); }); return null; }
    }
    function coastSD(A: any, W: number, H: number, globalH: number = H, firstRow: number = 0) {
        let S = CTX.sdCache.get(A);
        if (S)
            return S;
        const SR = coastSDRust(A, W, H, globalH, firstRow);
        if (SR) {
            CTX.sdCache.set(A, SR);
            return SR;
        }
        const N = W * H, INF = 1e9, CAP = 8;
        const edt = (src: any) => {
            const D = new Float32Array(N);
            for (let i = 0; i < N; i++)
                D[i] = src(i) ? 0 : INF;
            const cx = new Float32Array(H);
            for (let y = 0; y < H; y++)
                cx[y] = Math.max(0.15, Math.cos((0.5 - (firstRow + y + 0.5) / globalH) * Math.PI));
            for (let pass = 0; pass < 2; pass++)
                for (let k = 0; k < H; k++) { // 先自上而下、再自下而上；每行先取相邻行，再沿行双向（含经向环绕）传播
                    const y = pass ? H - 1 - k : k, yy = pass ? y + 1 : y - 1, r = y * W, ax = cx[y], dg = Math.sqrt(ax * ax + 1);
                    if (yy >= 0 && yy < H) {
                        const q = yy * W;
                        for (let x = 0; x < W; x++) {
                            const xl = x === 0 ? W - 1 : x - 1, xr = x === W - 1 ? 0 : x + 1;
                            let v = D[r + x], t = D[q + x] + 1;
                            if (t < v)
                                v = t;
                            t = D[q + xl] + dg;
                            if (t < v)
                                v = t;
                            t = D[q + xr] + dg;
                            if (t < v)
                                v = t;
                            D[r + x] = v;
                        }
                    }
                    for (let j = 1; j < 2 * W; j++) {
                        const x = j % W, p = (j - 1) % W, t = D[r + p] + ax;
                        if (t < D[r + x])
                            D[r + x] = t;
                    }
                    for (let j = 2 * W - 2; j >= 0; j--) {
                        const x = j % W, p = (j + 1) % W, t = D[r + p] + ax;
                        if (t < D[r + x])
                            D[r + x] = t;
                    }
                }
            return D;
        };
        const Ds = edt((i: number) => A[i] <= 0), Dl = edt((i: number) => A[i] > 0);
        let B = new Float32Array(N);
        for (let i = 0; i < N; i++)
            B[i] = A[i] > 0 ? Math.min(CAP, Ds[i] - 0.5) : -Math.min(CAP, Dl[i] - 0.5);
        // 轻度模糊一次：消去倒角距离的折角，跨格平滑
        const C = new Float32Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let s2 = 0, n = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= H)
                        continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const w = (dx ? 1 : 2) * (dy ? 1 : 2);
                        s2 += B[yy * W + ((x + dx) % W + W) % W] * w;
                        n += w;
                    }
                }
                C[y * W + x] = s2 / n;
            }
        S = C;
        CTX.sdCache.set(A, S);
        return S;
    }
    // Scratch elevations change between brush tiles. Rebuild their derived
    // coast fields over the sampled rectangle, preserving global latitude and wrap.
    function clearCoastCache(A: any) {
        if (!A) return;
        CTX.tCache.delete(A);
        CTX.proxCache.delete(A);
        CTX.shoreGradeCache.delete(A);
        CTX.rgCache.delete(A);
        CTX.sdCache.delete(A);
        CTX.dtCache.delete(A);
    }
    function prepareCoastPatch(A: any, W: number, H: number, left: number, top: number, width: number, height: number, base?: any) {
        const bottom = Math.min(H, top + height);
        top = Math.max(0, top);
        height = bottom - top;
        width = Math.min(W, width);
        if (height <= 0 || width <= 0)
            return;
        const y0 = Math.max(0, top - 12), y1 = Math.min(H, bottom + 12);
        const lowCos = Math.max(.15, Math.min(Math.sin((y0 + .5) * Math.PI / H), Math.sin((y1 - .5) * Math.PI / H)));
        const margin = Math.ceil(9 / lowCos) + 4, cw = Math.min(W, width + 2 * margin), ch = y1 - y0;
        const x0 = cw === W ? left : left - margin, offset = left - x0, local = new Float32Array(cw * ch);
        const wrap = (x: number) => ((x % W) + W) % W;
        const west = wrap(x0), firstIn = Math.min(cw, W - west);
        for (let y = 0; y < ch; y++) {
            const src = (y0 + y) * W, dst = y * cw;
            local.set(A.subarray(src + west, src + west + firstIn), dst);
            if (firstIn < cw)
                local.set(A.subarray(src, src + cw - firstIn), dst + firstIn);
        }
        CTX.dtCache.delete(A);
        const fields: [WeakMap<Float32Array, Float32Array>, Float32Array, (src: Float32Array) => Float32Array][] = [
            [CTX.tCache, coastT(local), (src) => coastT(src)],
            [CTX.proxCache, coastProx(local, cw, ch), (src) => coastProx(src, W, H)],
            [CTX.shoreGradeCache, shoreGrade(local, cw, ch), (src) => shoreGrade(src, W, H)],
            [CTX.rgCache, coastRange(local, cw, ch), (src) => coastRange(src, W, H)],
            [CTX.sdCache, coastSD(local, cw, ch, H, y0), (src) => coastSD(src, W, H, H, 0)]
        ];
        const x = wrap(left), first = Math.min(width, W - x);
        for (const [cache, data, buildBase] of fields) {
            let field = cache.get(A);
            if (!field) {
                let seed = base ? cache.get(base) : undefined;
                if (!seed && base && base.length === A.length) {
                    seed = buildBase(base);
                    cache.set(base, seed);
                }
                const created = seed && seed.length === A.length ? seed.slice() : new Float32Array(A.length);
                cache.set(A, created);
                field = created;
            }
            for (let row = 0; row < height; row++) {
                const src = (row + top - y0) * cw + offset, dst = (row + top) * W;
                field.set(data.subarray(src, src + first), dst + x);
                if (first < width)
                    field.set(data.subarray(src + first, src + width), dst);
            }
        }
    }
    // 地形 v2：显示海岸是按 coastWarp2 弯曲后的岸线。近岸地表的高程与离岸距离也在同一弯曲位置取样，
    // 陆地随岸线一起移动——岬角不再一半是贴海面的平地、一半被岸线切成陡坎。离岸两格外不弯曲，连续过渡。
    const posOut = [0, 0];
    function coastPos(A: any, W: number, H: number, x: number, y: number) {
        if (!sea2(A) || CTX.terrainBindings.has(A))
            return null;
        const q = coastWarp2(A, W, H, x, y, SEA_WARP);
        posOut[0] = q[0];
        posOut[1] = Math.min(H - 0.001, Math.max(0.001, q[1]));
        return posOut;
    }
    // 地形 v2 的离岸距离：直接量到「画出来的那条海岸线」（coastSurface 零线）的真实距离。
    // 海岸附近按 16×16 格分块，每格 6×6 个采样点取海陆值，做精确的带符号欧氏距离变换（经向按纬度缩放），块外留 3 格边，
    // 任何一块算出的距离都与相邻块无缝一致。算一次缓存，地图、导出与取点高程共用。
    // 旧做法把「格网海岸的距离」与「岸线附近按坡度估的距离」拼在一起，岸线弯曲或陡岸处两者对不上：
    // 岸边的距离不归零，高程与等高线被岸线截断；岬角上距离忽大忽小，出现台地、陡坎与刮痕。
    // 全球批量取样（河谷谷底估高）时用格网距离的快速估算：不为几百个海岸块逐一求精确距离
    // 湖面场在远离湖的地方没有意义（地图只在离湖 4 格内按它画湖岸）：登记“离湖格数”，求距离时只把真正画成湖的地方当水面
    function setLakeNear(A: any, near: any) { if (A && near)
        CTX.lakeNearOf.set(A, near); }
    function setCoastDistFast(on: any) { CTX.distFast = !!on; }
    const DT_TILE = 16, DT_RES = 4, DT_MARGIN = 2.5, DT_MAX = 2.4, DT_KEEP = 1200, DT_BAND = 2.5;
    function edt1(f: Float64Array, n: number, scale2: number, d: Float64Array, v: Int32Array, z: Float64Array) {
        // Felzenszwalb 一维平方距离变换：d[q] = min_p scale2·(q−p)² + f[p]
        let k = 0;
        v[0] = 0;
        z[0] = -Infinity;
        z[1] = Infinity;
        for (let q = 1; q < n; q++) {
            if (f[q] >= 1e20)
                continue;
            if (f[v[k]] >= 1e20) {
                v[k] = q;
                continue;
            }
            let s;
            for (;;) {
                const p = v[k];
                s = ((f[q] + scale2 * q * q) - (f[p] + scale2 * p * p)) / (2 * scale2 * (q - p));
                if (s <= z[k] && k > 0)
                    k--;
                else
                    break;
            }
            if (s <= z[k]) {
                v[k] = q;
                continue;
            }
            k++;
            v[k] = q;
            z[k] = s;
            z[k + 1] = Infinity;
        }
        if (f[v[0]] >= 1e20) {
            for (let q = 0; q < n; q++)
                d[q] = 1e20;
            return;
        }
        k = 0;
        for (let q = 0; q < n; q++) {
            while (z[k + 1] < q)
                k++;
            const p = v[k];
            d[q] = scale2 * (q - p) * (q - p) + f[p];
        }
    }
