declare const procedural: any;
    // 地形 v2 岛屿：在岛心切平面上按长轴旋转、拉长，1–3 个分叶软并；轮廓经两级域扭曲与多尺度分形扰动（波长从岛径到一两格），
    // 不再是圆饼。高度按成因：火山岛是带放射沟脊的锥体、海岭岛是沿长轴起伏的多峰山脊、陆缘碎块是带丘陵的低台地、低岛是几十米的平坦岛。
    // 岛外先接一圈岛架，再以连续斑坡接入深海（旧版在岛缘外直接从 −200 m 跳到洋底）。
    function stampIslandsV2(elev: Float32Array, islets: any[], W: number, H: number, seed: number) {
        const nI = simplex3Pl(seed + 31), nJ = simplex3Pl(seed + 32), nK = simplex3Pl(seed + 33), nQ = simplex3Pl(seed + 34);
        const dLat = 180 / H, dLon = 360 / W, REACH = 1.75;
        const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        for (let isl of islets) {
            const la0 = isl.lat * D2RPl, lo0 = isl.lon * D2RPl, c0 = [Math.cos(la0) * Math.cos(lo0), Math.cos(la0) * Math.sin(lo0), Math.sin(la0)];
            const east = [-Math.sin(lo0), Math.cos(lo0), 0], north = [-Math.sin(la0) * Math.cos(lo0), -Math.sin(la0) * Math.sin(lo0), Math.cos(la0)];
            const ca = Math.cos(isl.axis), sa = Math.sin(isl.axis), se = Math.sqrt(isl.el), R = isl.r * D2RPl; // R：弧度
            const fq = 1.15 / R, o = isl.ph;
            const hS = isl.h * Math.max(0.22, Math.min(1, isl.r * se * 111 / 75)); // 高度随岛的尺度（半径约 75 km 起才到满高）
            isl = { ...isl, h: hS };
            // 分叶：沿长轴错开，大小不一
            const lobes: { u: number, v: number, s: number }[] = [];
            for (let k = 0; k < isl.lobes; k++) {
                const t = isl.lobes === 1 ? 0 : (k / (isl.lobes - 1) - 0.5) * 1.25 + 0.18 * nQ(o + k * 3.1, 0.7, 1.3);
                lobes.push({ u: t * se, v: 0.25 * nQ(o + k * 5.7, 2.1, 0.4), s: k === 0 ? 1 : 0.55 + 0.35 * (0.5 + 0.5 * nQ(o + k * 1.9, 4.4, 2.2)) });
            }
            const ext = isl.r * (se * (isl.lobes > 1 ? 1.65 : 1.05) + 0.4) * REACH;
            const cy = (90 - isl.lat) / dLat, cx = ((isl.lon + 180) % 360 + 360) % 360 / dLon;
            // 每行按本行纬度求经向范围：按岛心纬度定框时，偏极一侧的轮廓会被方框截出一条竖直直边
            const ry = Math.ceil(ext * 1.2 / dLat) + 1;
            for (let yy = Math.max(0, Math.floor(cy - ry)); yy <= Math.min(H - 1, Math.ceil(cy + ry)); yy++) {
                const la = (90 - (yy + 0.5) * dLat) * D2RPl, cl = Math.cos(la), sl = Math.sin(la);
                const rx = Math.min(W >> 1, Math.ceil(ext * 1.2 / dLon / Math.max(0.05, cl)) + 1);
                for (let xo = -rx; xo <= rx; xo++) {
                    const xx = ((Math.floor(cx) + xo) % W + W) % W, i = yy * W + xx;
                    const lo = ((xx + 0.5) * dLon - 180) * D2RPl, px = cl * Math.cos(lo), py = cl * Math.sin(lo), pz = sl;
                    if (px * c0[0] + py * c0[1] + pz * c0[2] < Math.cos(ext * 1.2 * D2RPl))
                        continue;
                    // 切平面坐标（弧度）→ 沿轴 / 横轴，以岛半径归一
                    const du = px * east[0] + py * east[1] + pz * east[2], dv = px * north[0] + py * north[1] + pz * north[2];
                    // 两级域扭曲：岛径尺度的大弯与三分之一岛径的小弯
                    const w1 = 0.42 * fbm3Pl(nJ, px * fq + o, py * fq, pz * fq, 2), w2 = 0.42 * fbm3Pl(nJ, px * fq - o, py * fq + 7.7, pz * fq, 2);
                    const w3 = 0.16 * nK(px * fq * 3.2 + o, py * fq * 3.2, pz * fq * 3.2), w4 = 0.16 * nK(px * fq * 3.2, py * fq * 3.2 - o, pz * fq * 3.2 + 3.3);
                    const a = (du * ca + dv * sa) / R + w1 + w3, bq = (-du * sa + dv * ca) / R + w2 + w4;
                    let dn = Infinity;
                    for (const L of lobes) {
                        const d = Math.hypot((a - L.u) / se, (bq - L.v) * se) / L.s;
                        if (dn === Infinity)
                            dn = d;
                        else { // 软并（k = 0.35）：分叶之间是颈部而不是尖角
                            const hh = Math.max(0.35 - Math.abs(dn - d), 0) / 0.35;
                            dn = Math.min(dn, d) - hh * hh * 0.35 / 4;
                        }
                    }
                    // 多尺度岸线分形：一直细到约两格的波长；再叠一层“折痕”噪声（|n| 的尖谷）给出窄而深入的海湾与溺谷
                    const crease = 1 - Math.abs(nQ(px * fq * 3.6 + o, py * fq * 3.6, pz * fq * 3.6 - o));
                    dn += 0.34 * fbm3Pl(nI, px * fq * 2.2 + o, py * fq * 2.2, pz * fq * 2.2, 3) + 0.12 * fbm3Pl(nI, px * 260, py * 260 + o, pz * 260, 2)
                        + 0.3 * crease * crease * crease * crease;
                    if (dn >= REACH)
                        continue;
                    const u = Math.max(0, 1 - dn);
                    let add: number;
                    if (isl.type === 'volcanic') {
                        const rad = ridged3Pl(nK, px * fq * 2.6 + o, py * fq * 2.6, pz * fq * 2.6, 3);
                        add = isl.h * Math.pow(u, 1.45) * (0.72 + 0.4 * rad * sm(0, 0.5, u));
                    }
                    else if (isl.type === 'ridge') {
                        const crest = ridged3Pl(nK, px * fq * 1.7 + o, py * fq * 1.7, pz * fq * 1.7, 4);
                        add = isl.h * Math.pow(u, 0.9) * (0.25 + 0.9 * crest);
                    }
                    else if (isl.type === 'fragment') {
                        const hill = 0.5 + 0.5 * fbm3Pl(nK, px * fq * 2 + o, py * fq * 2, pz * fq * 2, 3);
                        add = isl.h * Math.pow(u, 0.75) * (0.3 + 0.85 * hill * hill);
                    }
                    else
                        add = isl.h * Math.sqrt(u) * (0.7 + 0.3 * nK(px * fq * 3 + o, py * fq * 3, pz * fq * 3));
                    // 高度相对已定的海平面：岸线落在 u ≈ 0.06–0.1；岛外是岛架（−200 m）→ 斜坡 → 洋底，连续过渡
                    const shelf = dn < 1 ? -200 + 215 * sm(0, 0.1, u) + add : -200 - 2600 * sm(1, REACH, dn);
                    if (shelf > elev[i])
                        elev[i] = shelf;
                }
            }
        }
    }
    // 水滴侵蚀：高度换算到无量纲单位后运算
    let erodeKernel: any = null;
    function bindErode(instance: any) {
        const exerodeKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exerodeKernel || !exerodeKernel.memory || ['erode_buffer','erode_finish','erode_prepare','erode_rng_state','erode_run','erode_seed'].some(n => typeof exerodeKernel[n] !== 'function')) { bindErodeFallback(); return; }
        erodeKernel = exerodeKernel;
        registerWasmTrapPl(exerodeKernel, () => { if (erodeKernel === exerodeKernel) bindErodeFallback(); });
    }
    function bindErodeFallback() {
        erodeKernel = null; // JS 兜底即下方 erodeJs 原实现
    }
    function erode(elev: Float32Array, W: number, H: number, count: number, rnd: (() => number) & { getState?: () => number; setState?: (s: number) => void }, onP: ((f: number) => void) | null | undefined, locked: Uint8Array | null | undefined) {
        // Rust 路：随机流必须是带状态读写口的 mulberry32（续流消费与 JS 原实现一致）；
        // 分段推进，每段回报一次进度（与原实现相同的 32768 步进），跑完把状态写回 rnd。
        if (erodeKernel && Number.isInteger(count) && count > 0 && Number.isInteger(W) && W > 0 && Number.isInteger(H) && H > 0 && elev.length === W * H && (!locked || locked.length === W * H) && rnd && typeof rnd.getState === 'function' && typeof rnd.setState === 'function') {
            const kernel = erodeKernel;
            let inCallback = false;
            try {
                const { memory, erode_prepare, erode_buffer, erode_seed, erode_run, erode_finish, erode_rng_state } = kernel;
                if (erode_prepare(W, H, rnd.getState() >>> 0)) {
                    const n = W * H;
                    const dstElev = new Float32Array(memory.buffer, erode_buffer(0) >>> 0, n);
                    let hasNonFinite = false;
                    for (let i = 0; i < n; i++) {
                        if (!Number.isFinite(elev[i])) { hasNonFinite = true; break; }
                    }
                    if (hasNonFinite) {
                        for (let i = 0; i < n; i++) dstElev[i] = Number.isFinite(elev[i]) ? elev[i] : 0;
                    } else {
                        dstElev.set(elev);
                    }
                    const lk = new Uint8Array(memory.buffer, erode_buffer(1) >>> 0, n);
                    if (locked)
                        lk.set(locked);
                    else
                        lk.fill(0);
                    erode_seed();
                    for (let d0 = 0; d0 < count; d0 += 32768) {
                        if (onP) {
                            inCallback = true;
                            onP(d0 / count);
                            inCallback = false;
                        }
                        erode_run(Math.min(32768, count - d0));
                    }
                    erode_finish();
                    elev.set(new Float32Array(memory.buffer, erode_buffer(2) >>> 0, n));
                    rnd.setState(erode_rng_state() | 0);
                    return;
                }
            } catch (e) {
                if (inCallback) throw e;
                poisonWasmPl(kernel, () => { if (erodeKernel === kernel) bindErodeFallback(); }); /* 内核 trap 后联动熔断同实例，避免 RefCell/影栈毒化；落回 JS 原实现 */
            }
        }
        erodeJs(elev, W, H, count, rnd, onP, locked);
    }
    function erodeJs(elev: Float32Array, W: number, H: number, count: number, rnd: () => number, onP: ((p: number) => void) | null | undefined, locked: ArrayLike<number> | null | undefined) {
        const S = 1 / 40000;
        const h = new Float32Array(elev.length);
        for (let i = 0; i < h.length; i++)
            h[i] = elev[i] * S;
        const R = 2, offs: number[] = [], wts: number[] = [];
        let ws = 0;
        for (let dy = -R; dy <= R; dy++)
            for (let dx = -R; dx <= R; dx++) {
                const d = Math.hypot(dx, dy);
                if (d < R + 0.01) {
                    offs.push(dx, dy);
                    const w = Math.max(0.01, 1 - d / (R + 0.5));
                    wts.push(w);
                    ws += w;
                }
            }
        for (let k = 0; k < wts.length; k++)
            wts[k] /= ws;
        const nb = wts.length;
        const inertia = 0.12, capF = 5, minCap = 0.002, eSpeed = 0.3, dSpeed = 0.3, evap = 0.02, grav = 4, life = 48;
        for (let d = 0; d < count; d++) {
            if ((d & 32767) === 0 && onP)
                onP(d / count);
            let px = 0, py = 0, tries = 0;
            do {
                px = rnd() * W;
                py = 2 + rnd() * (H - 4);
                tries++;
            } while (h[(py | 0) * W + (px | 0)] <= 0 && tries < 6);
            if (h[(py | 0) * W + (px | 0)] <= 0 || locked && locked[(py | 0) * W + (px | 0)])
                continue;
            let dx = 0, dy = 0, sp = 1, wat = 1, sed = 0;
            for (let l = 0; l < life; l++) {
                const xi = px | 0, yi = py | 0, cx = px - xi, cy = py - yi;
                const x1 = xi + 1 === W ? 0 : xi + 1;
                const i00 = yi * W + xi, i10 = yi * W + x1, i01 = i00 + W, i11 = i10 + W;
                if (locked && (locked[i00] || locked[i10] || locked[i01] || locked[i11]))
                    break;
                const a = h[i00], b = h[i10], c = h[i01], e = h[i11];
                const gx = (b - a) * (1 - cy) + (e - c) * cy, gy = (c - a) * (1 - cx) + (e - b) * cx;
                const ht = a * (1 - cx) * (1 - cy) + b * cx * (1 - cy) + c * (1 - cx) * cy + e * cx * cy;
                dx = dx * inertia - gx * (1 - inertia);
                dy = dy * inertia - gy * (1 - inertia);
                const len = Math.hypot(dx, dy);
                if (!(len > 1e-12))
                    break;
                dx /= len;
                dy /= len;
                px += dx;
                py += dy;
                if (px < 0) {
                    px += W;
                    if (px >= W) px = 0;
                }
                else if (px >= W)
                    px -= W;
                if (!(py >= 1 && py < H - 2))
                    break;
                const nx = px | 0, ny = py | 0, ncx = px - nx, ncy = py - ny, nx1 = nx + 1 === W ? 0 : nx + 1;
                const j00 = ny * W + nx, j10 = ny * W + nx1;
                const nh = h[j00] * (1 - ncx) * (1 - ncy) + h[j10] * ncx * (1 - ncy) + h[j00 + W] * (1 - ncx) * ncy + h[j10 + W] * ncx * ncy;
                const dh = nh - ht;
                if (nh < 0) { // 入海：泥沙沉在海里（陆架与河口前缘），不在岸上堆成小山包；沉积不高出海平面
                    const dep = sed * 0.5, lim = -2 * S, ws = [(1 - ncx) * (1 - ncy), ncx * (1 - ncy), (1 - ncx) * ncy, ncx * ncy], js = [j00, j10, j00 + W, j10 + W];
                    for (let k = 0; k < 4; k++)
                        if ((!locked || !locked[js[k]]) && h[js[k]] < lim)
                            h[js[k]] = Math.min(lim, h[js[k]] + dep * ws[k]);
                    break;
                }
                const cap = Math.max(-dh * sp * wat * capF, minCap);
                if (sed > cap || dh > 0) {
                    const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * dSpeed;
                    sed -= amt;
                    h[i00] += amt * (1 - cx) * (1 - cy);
                    h[i10] += amt * cx * (1 - cy);
                    h[i01] += amt * (1 - cx) * cy;
                    h[i11] += amt * cx * cy;
                }
                else {
                    const amt = Math.min((cap - sed) * eSpeed, -dh);
                    for (let k = 0; k < nb; k++) {
                        let bx = xi + offs[2 * k];
                        const by = yi + offs[2 * k + 1];
                        if (by < 0 || by >= H)
                            continue;
                        if (bx < 0)
                            bx += W;
                        else if (bx >= W)
                            bx -= W;
                        if (locked && locked[by * W + bx])
                            continue;
                        const v = amt * wts[k];
                        h[by * W + bx] -= v;
                        sed += v;
                    }
                }
                sp = Math.sqrt(Math.max(0, sp * sp - dh * grav));
                wat *= 1 - evap;
            }
        }
        for (let i = 0; i < h.length; i++)
            if (!locked || !locked[i])
                elev[i] = h[i] / S;
    }
    // 在大陆地势、侵蚀与高程标定结束后安放湖盆。所有判定先看未挖湖的
    // 原生地表，湖外的山脊、河谷和出口不作填筑，也不向海平面下压。
    function placeOutlineLakes(elev: Float32Array, lakes: any, W: number, _H: number, radius: number, distance: Uint16Array, queue: Int32Array, neighbors: any) {
        const seen = new Uint8Array(elev.length), cellKm = 2 * Math.PI * radius / W;
        function around(i: number, visit: any) {
            const x = i % W, left = x ? i - 1 : i + W - 1, right = x + 1 < W ? i + 1 : i - W + 1;
            visit(left);
            visit(right);
            if (i >= W) {
                visit(left - W);
                visit(i - W);
                visit(right - W);
            }
            if (i + W < elev.length) {
                visit(left + W);
                visit(i + W);
                visit(right + W);
            }
        }
        // 原生干岸的最低出口决定整湖水位。仅在手绘湿格以内安放水下地形。
        for (let start = 0; start < lakes.length; start++)
            if (lakes[start] && !seen[start]) {
                seen[start] = 1;
                queue[0] = start;
                let end = 1, level = Infinity;
                for (let k = 0; k < end; k++) {
                    const i = queue[k];
                    neighbors(i, (j: number) => { if (lakes[j] && !seen[j]) {
                        seen[j] = 1;
                        queue[end++] = j;
                    } });
                    around(i, (j: number) => { if (!lakes[j] && elev[j] > 0)
                        level = Math.min(level, elev[j]); });
                }
                if (!Number.isFinite(level) || level <= 0)
                    continue;
                const cells = queue.subarray(0, end);
                const shore: number[] = [];
                for (const i of cells) {
                    distance[i] = 65535;
                    neighbors(i, (j: number) => { if (!lakes[j])
                        distance[i] = 0; });
                    if (!distance[i])
                        shore.push(i);
                }
                const depth = Math.min(150, 3 + .45 * cellKm * Math.sqrt(cells.length));
                for (let k = 0; k < shore.length; k++) {
                    const i = shore[k], d = distance[i];
                    neighbors(i, (j: number) => { if (lakes[j] && distance[j] === 65535) {
                        distance[j] = d + 1;
                        shore.push(j);
                    } });
                    const below = Math.min(.75 * level, 1 + depth * (d + .25) / (d + 2));
                    elev[i] = Math.min(elev[i], Math.max(.01, level - below));
                }
            }
    }
    function buildFromOutline(cfg: any, raster: any, progress: any) {
        const { W, H } = cfg, src = raster.elev, n = W * H;
        if (!(src instanceof Float32Array) || src.length !== n || raster.width !== W || raster.height !== H)
            throw Error('轮廓与世界的物理网格不一致');
        if (raster.outlineLakes && (!(raster.outlineLakes instanceof Uint8Array) || raster.outlineLakes.length !== n))
            throw Error('湖岸与世界的物理网格不一致');
        const lakes = raster.outlineLakes?.slice() || G.TerrainImport.inlandLakes(src, W, H);
        const land = Uint8Array.from(src, (z, i) => +(z > 0 || lakes[i]));
        const distance = new Uint16Array(n).fill(65535), queue = new Int32Array(n), lock = new Uint8Array(n);
        const coastBand = Math.max(2, W / 272);
        let end = 0;
        const neighbors = (i: number, visit: any) => {
            const x = i % W;
            visit(x ? i - 1 : i + W - 1);
            visit(x + 1 < W ? i + 1 : i - W + 1);
            if (i >= W)
                visit(i - W);
            if (i + W < n)
                visit(i + W);
        };
        for (let i = 0; i < n; i++) {
            if (!Number.isFinite(src[i]))
                throw Error('轮廓含无效高程');
            neighbors(i, (j: number) => { if (land[i] !== land[j])
                distance[i] = 0; });
            if (!distance[i])
                queue[end++] = i;
            if (!distance[i])
                lock[i] = 1;
        }
        if (!end && (!lakes.includes(1) || !lakes.includes(0)))
            throw Error('轮廓需要同时有陆地和水域');
        // 岸坡只由零线两边的固定岸格作边界条件。逐圈传播并平均同侧岸高，
        // 使同一掩膜和种子在保存、重开或重复生成后都得到相同的岸坡。
        const shoreHeight = new Float32Array(n);
        for (let k = 0; k < end; k++) {
            const i = queue[k], d = distance[i];
            let sum = 0, count = 0;
            neighbors(i, (j: number) => {
                if (distance[j] === 65535) {
                    distance[j] = d + 1;
                    queue[end++] = j;
                }
                if (d && d < coastBand && distance[j] === d - 1 && land[j] === land[i]) {
                    sum += shoreHeight[j];
                    count++;
                }
            });
            if (d < coastBand)
                shoreHeight[i] = count ? sum / count : src[i];
        }
        // 禁止山谷与海沟越过用户海岸。靠近零面的候选高度单调压缩，避免将一整片
        // 盆地截平。侵蚀后用相同的外海岸格固定精确的零等高线。
        const positive = (v: number, knee: number) => v >= knee ? v : knee / (2 - v / knee);
        const constrain = (elev: any) => {
            for (let i = 0; i < n; i++) {
                if (lock[i]) {
                    elev[i] = src[i];
                    continue;
                }
                elev[i] = land[i] ? positive(elev[i], 120) : -positive(-elev[i], 120);
            }
        };
        const restore = (elev: any) => {
            for (let i = 0; i < n; i++) {
                if (lock[i])
                    elev[i] = src[i];
                else if (land[i] && elev[i] < 1)
                    elev[i] = positive(elev[i], 1);
                else if (!land[i] && elev[i] > -1)
                    elev[i] = -positive(-elev[i], 1);
            }
        };
        const finish = (elev: any) => {
            restore(elev);
            for (let i = 0; i < n; i++)
                if (!lock[i] && distance[i] < coastBand) {
                    const t = smoothPl(0, coastBand, distance[i]);
                    elev[i] = shoreHeight[i] + (elev[i] - shoreHeight[i]) * t;
                }
        };
        const P = procedural(cfg, progress, null, { land, distance, lock, constrain, restore, finish });
        P.lakeSeed = lakes;
        if (lakes.includes(1)) {
            placeOutlineLakes(P.elev, lakes, W, H, cfg.radius, distance, queue, neighbors);
            let min = Infinity, max = -Infinity;
            for (const z of P.elev) {
                min = Math.min(min, z);
                max = Math.max(max, z);
            }
            P.minE = min;
            P.maxE = max;
        }
        return P;
    }
    function buildPl(cfg: any, progress: any, terrainRaster: any) {
        return cfg.terrainInput ? G.TerrainImport.build(cfg, terrainRaster, progress) : procedural(cfg, progress);
    }
