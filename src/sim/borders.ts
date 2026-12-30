/* 社会层确定领土归属。历史区块和单独生成的国家在原始地形网格上使用同一规则：
 * 山脊和大河构成阻隔，在平原上依地表代价细化边界，保留城址的归属。 */
(function (G: any) {
    'use strict';
    const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1], DL = [1, 1.4142, 1, 1.4142, 1, 1.4142, 1, 1.4142];
    // 积雪是地表属性，不等于无归属。只把连到海岸或极地图边的连续高纬冰盖
    // 排除在政区之外；封闭的内陆雪峰仍由真实区块沿地形划界，不能逐格挖白洞。
    function polarIceMask(P: any, Hy: any, Cl: any) {
        const W = P.W, H = P.H, N = W * H, ice = new Uint8Array(N), snow = Cl.snow;
        if (!snow)
            return ice;
        let count = 0;
        for (let y = 0; y < H; y++) {
            if (Math.abs(90 - (y + .5) / H * 180) <= 55)
                continue;
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (P.elev[i] > 0 && !Hy.lake[i] && snow[i] === 2) {
                    ice[i] = 1;
                    count++;
                }
            }
        }
        const queue = new Int32Array(count);
        let head = 0, end = 0;
        const ocean = (i: any) => P.elev[i] <= 0 && !Hy.lake[i];
        for (let i = 0; i < N; i++) {
            if (!ice[i])
                continue;
            const y = (i / W) | 0, x = i - y * W;
            if (y === 0 || y === H - 1 || ocean(i - W) || ocean(i + W) || ocean(y * W + (x + 1) % W) || ocean(y * W + (x + W - 1) % W)) {
                ice[i] = 2;
                queue[end++] = i;
            }
        }
        const add = (i: any) => { if (ice[i] === 1) {
            ice[i] = 2;
            queue[end++] = i;
        } };
        while (head < end) {
            const i = queue[head++], y = (i / W) | 0, x = i - y * W;
            if (y)
                add(i - W);
            if (y < H - 1)
                add(i + W);
            add(y * W + (x + 1) % W);
            add(y * W + (x + W - 1) % W);
        }
        for (let i = 0; i < N; i++)
            ice[i] = ice[i] === 2 ? 1 : 0;
        return ice;
    }
    // Resolve only dry shore pixels omitted by the coarse grid. A genuine unclaimed
    // region (-1) competes on equal terms with its neighbours; water never carries a claim.
    function assignShore(labels: any, width: any, shore: any, canSpread?: any) {
        if (!shore.length)
            return;
        const unresolved = -32768, queue: any[] = [];
        const neighbors = (i: number, visit: (j: number) => void) => {
            const x = i % width;
            if (i >= width)
                visit(i - width);
            if (i + width < labels.length)
                visit(i + width);
            visit(x ? i - 1 : i + width - 1);
            visit(x + 1 < width ? i + 1 : i - width + 1);
        };
        for (const i of shore)
            labels[i] = unresolved;
        for (const i of shore)
            neighbors(i, (j: any) => {
                if (labels[j] >= -1 && (!canSpread || canSpread(j, i)))
                    queue.push(j);
            });
        for (let head = 0; head < queue.length; head++) {
            const i = queue[head];
            neighbors(i, (j: any) => {
                if (labels[j] === unresolved && (!canSpread || canSpread(i, j))) {
                    labels[j] = labels[i];
                    queue.push(j);
                }
            });
        }
        for (const i of shore)
            if (labels[i] === unresolved)
                labels[i] = -1;
    }
    // The society model uses 2×2 cells. On a narrow peninsula or a lake shore,
    // one of their fine samples can be dry even though the coarse cell is water.
    function projectLayers(cv: any, land: any, width: any, keys: any, Type = Int16Array) {
        const layers: any = {}, shore = [];
        if (keys.some((k: any) => !cv[k + 'F'])) {
            for (let f = 0; f < land.length; f++) {
                const cell = (Math.floor(f / width) >> 1) * cv.W + ((f % width) >> 1);
                if (land[f] && !cv.land[cell])
                    shore.push(f);
            }
        }
        for (const key of keys) {
            const fine = cv[key + 'F'], coarse = cv[key], out = layers[key] = new Type(land.length);
            if (fine) {
                for (let f = 0; f < out.length; f++)
                    out[f] = land[f] ? fine[f] : -1;
                continue;
            }
            for (let y = 0, f = 0; f < out.length; y++) {
                const row = (y >> 1) * cv.W;
                for (let x = 0; x < width; x++, f++)
                    out[f] = land[f] ? coarse[row + (x >> 1)] : -1;
            }
            if (!shore.length)
                continue;
            const countries = layers.country || cv.countryF;
            assignShore(out, width, shore, key === 'province'
                ? (a: any, b: any) => land[a] && countries[b] >= 0 && countries[a] === countries[b]
                : (a: any) => land[a]);
        }
        return layers;
    }
    // A narrow island may lie entirely inside the refinement band. Restore its
    // real coarse anchors first, then extend them across the remaining dry foreshore.
    function finishUnreached(out: any, width: any, half: any) {
        const shore = [];
        for (let f = 0; f < out.length; f++)
            if (out[f] === -3) {
                const y = Math.floor(f / width), x = f % width;
                const id = half[(y >> 1) * (width >> 1) + (x >> 1)];
                if (id === -2)
                    shore.push(f);
                else
                    out[f] = id;
            }
        assignShore(out, width, shore);
    }
    /* 历史区块与独立建国共用的全分辨率疆界。
     *  1. 先验：在半分辨率区块图上做一次小幅“域扭曲”（经度环绕的三维噪声，约 ±2.7 像素、两个尺度），
     *     打散网格生长留下的长直线与台阶；小区块（< minCells 个半格）与城市周围不扭曲，免得被邻区吞掉或把城市挤出去；
     *  2. 条带：只在先验界线两侧 bandF 个像素内重新划线（全分辨率距离），仍按“山川形便”（山脊、大河、低频曲折）走；
     *  3. 整理：每个区块只保留一块主体——被切断的内陆碎片并入接壤最长的邻区（这就是界线上那些小圈“飞地”的来源），
     *     含城市的碎片则沿最短路接回主体；纯海岛不动。 */
    function terrainBoundaries(P: any, Hy: any, Cl: any, half: any, seed: any, fixed: any) {
        const opt = { seed: (seed | 0) + 903, ice: polarIceMask(P, Hy, Cl),
            fixed, amp: 1.5, bandF: 4, oct: [[0.12, 1], [0.3, 0.5]], cityR: 1, minCells: 12 };
        const FW = P.W, FH = P.H, FN = FW * FH, W = FW / 2, H = FH / 2, e = P.elev, lake = Hy.lake;
        const wxN = G.Noise.simplex3(opt.seed + 77), wyN = G.Noise.simplex3(opt.seed + 78);
        const out = new Int32Array(FN).fill(-3);
        const isW = (i: any) => e[i] <= 0 || lake[i] || (opt.ice && opt.ice[i]);
        const A = opt.amp || 0, D = opt.bandF || 4, RC = FW / (2 * Math.PI), OCT = opt.oct || [[0.12, 1], [0.3, 0.5]], on = OCT.reduce((s, o) => s + o[1], 0);
        // 半格：靠近区块分界、可以扭曲的格
        const cnt = new Map();
        for (let i = 0; i < W * H; i++) {
            const a = half[i];
            if (a >= 0)
                cnt.set(a, (cnt.get(a) || 0) + 1);
        }
        const small = (a: any) => a >= 0 && (cnt.get(a) || 0) < (opt.minCells || 12);
        const near = new Uint8Array(W * H);
        if (A > 0) {
            const d = new Int16Array(W * H).fill(-1), qq = new Int32Array(W * H), RN = Math.ceil(A / 2) + 2;
            let h = 0, t = 0;
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x, a = half[i];
                    if (a === -2)
                        continue;
                    for (const j of [y > 0 ? i - W : -1, y < H - 1 ? i + W : -1, y * W + (x + 1) % W, y * W + (x - 1 + W) % W])
                        if (j >= 0 && half[j] !== a && half[j] !== -2) {
                            d[i] = 0;
                            qq[t++] = i;
                            break;
                        }
                }
            while (h < t) {
                const i = qq[h++];
                if (d[i] >= RN)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        const j = yy * W + (x + dx + W) % W;
                        if (d[j] < 0) {
                            d[j] = d[i] + 1;
                            qq[t++] = j;
                        }
                    }
            }
            for (let i = 0; i < W * H; i++)
                near[i] = d[i] >= 0 && !small(half[i]) ? 1 : 0;
            const cr = opt.cityR === undefined ? 1 : opt.cityR;
            for (const [fx, fy] of opt.fixed || []) {
                const cx = Math.floor(fx / 2), cy = Math.floor(fy / 2);
                for (let dy = -cr; dy <= cr; dy++)
                    for (let dx = -cr; dx <= cr; dx++) {
                        const yy = cy + dy;
                        if (yy >= 0 && yy < H)
                            near[yy * W + ((cx + dx) % W + W) % W] = 0;
                    }
            }
        }
        // 1. 扭曲后的先验标签
        const pre = new Int32Array(FN);
        for (let f = 0; f < FN; f++) {
            if (isW(f)) {
                out[f] = opt.ice && opt.ice[f] && e[f] > 0 && !lake[f] ? -4 : -2;
                pre[f] = out[f];
                continue;
            }
            const y = (f / FW) | 0, x = f - y * FW, hc = (y >> 1) * W + (x >> 1);
            let lab = half[hc];
            if (near[hc]) {
                const th = (x + 0.5) / RC;
                let sx = 0, sy = 0;
                for (const [fq, a] of OCT) {
                    const r = RC * fq, cx = Math.cos(th) * r, cz = Math.sin(th) * r, yy = (y + 0.5) * fq;
                    sx += a * wxN(cx, yy, cz);
                    sy += a * wyN(cx, yy + 57.1, cz);
                }
                const yy = Math.max(0, Math.min(FH - 1, Math.floor(y + 0.5 + sy / on * A * 1.8))), xx = ((Math.floor(x + 0.5 + sx / on * A * 1.8) % FW) + FW) % FW;
                const l2 = half[(yy >> 1) * W + (xx >> 1)];
                if (l2 !== -2 && !small(l2))
                    lab = l2;
            }
            pre[f] = lab === -2 ? -3 : lab;
        }
        // 2. 条带：先验界线两侧 D 像素内留空，交给下面按地形重新划
        const nb4 = (i: any, fn: any) => { const y = (i / FW) | 0, x = i - y * FW; if (y > 0)
            fn(i - FW); if (y < FH - 1)
            fn(i + FW); fn(y * FW + (x + 1) % FW); fn(y * FW + (x - 1 + FW) % FW); };
        {
            const bd = new Int8Array(FN).fill(-1), qq = new Int32Array(FN);
            let h = 0, t = 0;
            for (let f = 0; f < FN; f++) {
                const a = pre[f];
                if (a < -1 && a !== -3)
                    continue;
                let b = a === -3;
                if (!b)
                    nb4(f, (j: any) => { const c = pre[j]; if (c !== a && (c >= -1 || c === -3))
                        b = true; });
                if (b) {
                    bd[f] = 0;
                    qq[t++] = f;
                }
            }
            while (h < t) {
                const i = qq[h++];
                if (bd[i] >= D)
                    continue;
                nb4(i, (j: any) => { if (bd[j] < 0 && (pre[j] >= -1 || pre[j] === -3)) {
                    bd[j] = bd[i] + 1;
                    qq[t++] = j;
                } });
            }
            for (let f = 0; f < FN; f++)
                if (out[f] === -3 && bd[f] < 0)
                    out[f] = pre[f];
        }
        // 城市：所在区块与先验不符时清出一圈让它自己长，然后钉住城市像素
        const FX = [];
        for (const [fx, fy, lab] of opt.fixed || []) {
            if (lab < 0)
                continue;
            const y0 = Math.min(FH - 1, Math.max(0, Math.floor(fy))), x0 = ((Math.floor(fx) % FW) + FW) % FW, f = y0 * FW + x0;
            if (!isW(f))
                FX.push(f, x0, y0, lab);
        }
        const cr = Math.ceil(A) + D + 1;
        for (let k = 0; k < FX.length; k += 4) {
            const f = FX[k], x0 = FX[k + 1], y0 = FX[k + 2];
            if (out[f] === FX[k + 3])
                continue;
            for (let dy = -cr; dy <= cr; dy++)
                for (let dx = -cr; dx <= cr; dx++) {
                    if (dx * dx + dy * dy > cr * cr)
                        continue;
                    const yy = y0 + dy;
                    if (yy < 0 || yy >= FH)
                        continue;
                    const j = yy * FW + ((x0 + dx) % FW + FW) % FW;
                    if (out[j] >= -1)
                        out[j] = -3;
                }
        }
        for (let k = 0; k < FX.length; k += 4)
            out[FX[k]] = FX[k + 3];
        // 3. 条带内按地形代价从两侧推进（山脊、大河与地表阻力）
        growTerritories(P, Hy, seed, out);
        finishUnreached(out, FW, half);
        const pins = [];
        for (let k = 0; k < FX.length; k += 4)
            pins.push(FX[k], FX[k + 3]);
        tidy(out, FW, FH, pins);
        bridge(out, FW, FH, 10);
        return out;
    }
    // Both simulated borders and an explicit claim grow into -3 cells from
    // fixed neighbours using identical full-resolution relief and river costs.
    function growTerritories(P: any, Hy: any, seed: any, out: any, connected = false, country = null) {
        const FW = P.W, FH = P.H, FN = out.length, e = P.elev, q = Hy.q, qth = Hy.qth;
        const n2 = G.Noise.simplex2((seed | 0) + 903);
        const dist = new Float32Array(FN).fill(Infinity), hp = new G.Hydro.Heap(1 << 16);
        const nb = (i: any, k: any) => { const y = (i / FW) | 0, yy = y + DY[k]; if (yy < 0 || yy >= FH)
            return -1; let xx = i - y * FW + DX[k]; if (xx < 0)
            xx += FW;
        else if (xx >= FW)
            xx -= FW; return yy * FW + xx; };
        for (let f = 0; f < FN; f++) {
            if (out[f] < (country ? 0 : -1))
                continue;
            for (let k = 0; k < 8; k += 2) {
                const j = nb(f, k);
                if (j >= 0 && out[j] === -3 && (!country || country[j] === country[f])) {
                    dist[f] = 0;
                    hp.push(f, 0);
                    break;
                }
            }
        }
        const step = (i: any, j: any) => {
            const y = (j / FW) | 0, x = j - y * FW;
            let c = 1 + Math.abs(e[j] - e[i]) / 30;
            const r = q[j] / qth;
            if (r >= 3)
                c += Math.min(9, 3 * (1 + Math.log2(r / 3)));
            const freq = 0.09;
            const n = n2(x * freq, y * freq) * 0.5 + n2(x * freq * 2.7 + 31, y * freq * 2.7) * 0.3 + n2(x * freq * 7.3 - 17, y * freq * 7.3) * 0.2;
            return c * (0.3 + 1.5 * (n * 0.5 + 0.5));
        };
        while (hp.n) {
            const i = hp.pop(), d = dist[i], lab = out[i];
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || out[j] !== -3 && !(dist[j] > 0 && dist[j] < Infinity))
                    continue;
                if (country && country[i] !== country[j])
                    continue;
                if (connected && (k & 1)) {
                    const a = nb(i, (k + 7) % 8), b = nb(i, (k + 1) % 8);
                    if (!(a >= 0 && out[a] === lab && dist[a] <= d) && !(b >= 0 && out[b] === lab && dist[b] <= d))
                        continue;
                }
                const nd = d + DL[k] * step(i, j);
                if (nd < dist[j]) {
                    dist[j] = nd;
                    out[j] = lab;
                    hp.push(j, nd);
                }
            }
        }
    }
    function claimUnowned(P: any, Hy: any, Cl: any, owners: any, seed: any) {
        const W = P.W, H = P.H, ice = polarIceMask(P, Hy, Cl);
        if (owners.length !== W * H)
            throw Error('国家归属图与实际地形尺寸不同');
        const out = Int16Array.from(owners, (v: any, i: any) => P.elev[i] <= 0 || Hy.lake[i] ? -2 :
            v >= 0 ? v : ice[i] || v === -4 ? -4 : -3);
        if (!out.some(v => v >= 0))
            throw Error('当前地图没有可接收陆地的国家领土');
        growTerritories(P, Hy, seed, out, true);
        if (!out.includes(-3))
            return out;
        // An entirely unowned island has no land border. Assign the whole island
        // to the nearest territorial shore without writing claims into the sea.
        const nearest = G.Creation.nearestCellFinder(W, H, Uint8Array.from(out, v => +(v >= 0)));
        const { cs } = components(out, W, H, (v: any) => v === -3);
        for (const island of cs) {
            let distance = Infinity, owner = -1;
            for (const i of island.cells) {
                const x = i % W, y = (i / W) | 0;
                if (y > 0 && y + 1 < H && out[i - W] === -3 && out[i + W] === -3 &&
                    out[y * W + (x + 1) % W] === -3 && out[y * W + (x + W - 1) % W] === -3)
                    continue;
                const j = nearest(x, y), dx = Math.abs(x - j % W);
                const d = Math.min(dx, W - dx) ** 2 + (y - Math.floor(j / W)) ** 2;
                if (d < distance || (d === distance && out[j] < owner)) {
                    distance = d;
                    owner = out[j];
                }
            }
            for (const i of island.cells)
                out[i] = owner;
        }
        return out;
    }
    // 4 邻接连通块（只看陆地标签 ≥ -1）：cs[k] = { k: 标签, cells }，comp[i] = 块序号 + 1
    function components(F: any, FW: any, FH: any, ok: any) {
        const N = F.length, comp = new Int32Array(N), st = new Int32Array(N), cs: any[] = [];
        for (let s = 0; s < N; s++) {
            const k = F[s];
            if (!ok(k) || comp[s])
                continue;
            const id = cs.length + 1, cells = [];
            let t = 0;
            st[t++] = s;
            comp[s] = id;
            while (t) {
                const i = st[--t];
                cells.push(i);
                const y = (i / FW) | 0, x = i - y * FW;
                let j;
                if (y > 0 && !comp[j = i - FW] && F[j] === k) {
                    comp[j] = id;
                    st[t++] = j;
                }
                if (y < FH - 1 && !comp[j = i + FW] && F[j] === k) {
                    comp[j] = id;
                    st[t++] = j;
                }
                if (!comp[j = x + 1 < FW ? i + 1 : i + 1 - FW] && F[j] === k) {
                    comp[j] = id;
                    st[t++] = j;
                }
                if (!comp[j = x > 0 ? i - 1 : i - 1 + FW] && F[j] === k) {
                    comp[j] = id;
                    st[t++] = j;
                }
            }
            cs.push({ k, cells });
        }
        const main = new Map();
        cs.forEach((c, i) => { const m = main.get(c.k); if (m === undefined || c.cells.length > cs[m].cells.length)
            main.set(c.k, i); });
        return { comp, cs, main };
    }
    // 每个四邻接陆块分别整理国家。保留已相连的边线；只有独立飞地才需要寻找
    // 邻接国或通往主体的陆路。输入 -1 表示无主陆地，较低值为水或永久冰。
    function connectCountries(field: any, width: any, cities: any = []) {
        const n = field.length, height = n / width;
        const CONNECT_MAX_PX = 8; // 约 150 公里（原生像素约 18.5 公里）
        const { comp, cs } = components(field, width, height, (id: any) => id >= 0);
        const neighbors = (i: any, visit: any) => {
            if (i >= width)
                visit(i - width);
            if (i + width < n)
                visit(i + width);
            const x = i % width;
            visit(x ? i - 1 : i + width - 1);
            visit(x + 1 < width ? i + 1 : i - width + 1);
        };
        const pins = new Set();
        for (const city of cities) {
            const x = (Math.floor(city.fx) % width + width) % width;
            const i = Math.floor(city.fy) * width + x;
            if (field[i] >= -1)
                pins.add(i);
        }
        const queue = new Int32Array(n), seen = new Int32Array(n);
        const grouped = new Uint8Array(cs.length), split = [];
        let stamp = 1;
        for (let start = 0; start < n; start++) {
            if (field[start] < -1 || seen[start])
                continue;
            const countries = new Map();
            seen[start] = stamp;
            queue[0] = start;
            let end = 1;
            for (let k = 0; k < end; k++) {
                const i = queue[k], id = comp[i] - 1;
                if (id >= 0 && !grouped[id]) {
                    grouped[id] = 1;
                    const owner = field[i];
                    if (!countries.has(owner))
                        countries.set(owner, []);
                    countries.get(owner).push(cs[id]);
                }
                neighbors(i, (j: any) => {
                    if (field[j] >= -1 && !seen[j]) {
                        seen[j] = stamp;
                        queue[end++] = j;
                    }
                });
            }
            for (const parts of countries.values())
                if (parts.length > 1)
                    split.push(parts);
        }
        if (!split.length)
            return field;
        const linked = new Int32Array(n), prev = new Int32Array(n);
        const forbidden = new Set();
        let group = 0;
        function markLinked(start: any, owner: any) {
            linked[start] = group;
            queue[0] = start;
            let end = 1;
            for (let k = 0; k < end; k++)
                neighbors(queue[k], (j: any) => {
                    if (field[j] === owner && linked[j] !== group) {
                        linked[j] = group;
                        queue[end++] = j;
                    }
                });
        }
        // A short local ring usually proves that taking a boundary pixel leaves the donor connected.
        // At a peninsula or around an enclave, check the actual donor component before moving it.
        function donorFringe(i: any) {
            const donor = field[i];
            if (donor === -1)
                return [];
            const adjacent: any[] = [];
            neighbors(i, (j: any) => { if (field[j] === donor)
                adjacent.push(j); });
            if (!adjacent.length)
                return null;
            if (adjacent.length === 1)
                return [];
            const x = i % width, west = x ? i - 1 : i + width - 1, east = x + 1 < width ? i + 1 : i - width + 1;
            const ring = [i - width, east - width, east, east + width, i + width, west + width, west, west - width];
            let groups = 0;
            for (let k = 0; k < 8; k += 2)
                if (field[ring[k]] === donor &&
                    (field[ring[(k + 7) % 8]] !== donor || field[ring[(k + 6) % 8]] !== donor))
                    groups++;
            if (groups <= 1)
                return [];
            const visit = ++stamp, pieces: any[] = [];
            seen[i] = visit;
            // A shore-to-shore route can isolate a tiny headland of the donor. Keep the
            // populated body and carry that headland with the new edge in one operation.
            for (const j of adjacent) {
                if (seen[j] === visit)
                    continue;
                seen[j] = visit;
                queue[0] = j;
                let end = 1, hasCity = false, around = 0;
                for (let k = 0; k < end; k++) {
                    const cell = queue[k];
                    if (pins.has(cell))
                        hasCity = true;
                    if (adjacent.includes(cell) && ++around === adjacent.length)
                        return [];
                    neighbors(cell, (to: any) => {
                        if (seen[to] !== visit && field[to] === donor) {
                            seen[to] = visit;
                            queue[end++] = to;
                        }
                    });
                }
                pieces.push({ cells: queue.slice(0, end), hasCity });
            }
            if (pieces.filter(p => p.hasCity).length > 1)
                return null;
            pieces.sort((a, b) => b.hasCity - a.hasCity || b.cells.length - a.cells.length);
            const fringe = [];
            for (const p of pieces.slice(1))
                for (const cell of p.cells)
                    fringe.push(cell);
            return fringe;
        }
        // Reserve a real four-connected path between the donor's cities before searching
        // again. This steers a long connection around the populated body of a peninsula.
        function reserveCities(start: any) {
            const donor = field[start], visit = ++stamp, anchors = [];
            let end = 1;
            queue[0] = start;
            seen[start] = visit;
            let cx = 0, cy = 0;
            for (let k = 0; k < end; k++) {
                const i = queue[k];
                if (pins.has(i)) {
                    anchors.push(i);
                    cx += i % width;
                    cy += Math.floor(i / width);
                }
                neighbors(i, (j: any) => {
                    if (seen[j] !== visit && field[j] === donor) {
                        seen[j] = visit;
                        queue[end++] = j;
                    }
                });
            }
            if (anchors.length < 2)
                return;
            cx /= anchors.length;
            cy /= anchors.length;
            const distance = (i: any) => (i % width - cx) ** 2 + (Math.floor(i / width) - cy) ** 2;
            const base = anchors.reduce((a, b) => distance(a) <= distance(b) ? a : b);
            const tree = ++stamp;
            queue[0] = base;
            seen[base] = tree;
            prev[base] = -1;
            end = 1;
            for (let k = 0; k < end; k++)
                neighbors(queue[k], (j: any) => {
                    if (field[j] === donor && seen[j] !== tree) {
                        seen[j] = tree;
                        prev[j] = queue[k];
                        queue[end++] = j;
                    }
                });
            for (const a of anchors)
                for (let j = a; j >= 0 && !forbidden.has(j); j = prev[j])
                    forbidden.add(j);
        }
        // When a short inland crossing would sever a neighbouring state, favour existing
        // land boundaries and coastlines around its protected cities.
        const costs = new Int32Array(n);
        function route(part: any, owner: any, maxDistance: any) {
            const visit = ++stamp, bins: any[][] = [[], [], [], []];
            let count = 0;
            for (const i of part.cells)
                if (field[i] === owner) {
                    seen[i] = visit;
                    prev[i] = -1;
                    costs[i] = 0;
                    bins[0].push(i);
                    count++;
                }
            for (let cost = 0; count && cost <= maxDistance + 1; cost++) {
                const bin = bins[cost % 4];
                for (let k = 0; k < bin.length; k++) {
                    const i = bin[k];
                    count--;
                    if (costs[i] !== cost)
                        continue;
                    if (linked[i] === group) {
                        const path: any[] = [];
                        for (let j = i; prev[j] >= 0; j = prev[j])
                            if (field[j] !== owner)
                                path.push(j);
                        return path.reverse();
                    }
                    neighbors(i, (j: any) => {
                        const donor = field[j];
                        if (donor < -1 || forbidden.has(j) || (donor !== owner && pins.has(j)))
                            return;
                        let edge = maxDistance < Infinity || donor === owner || donor === -1;
                        if (!edge)
                            neighbors(j, (k: any) => { if (field[k] !== donor)
                                edge = true; });
                        const next = cost + (edge ? 1 : 3);
                        if (seen[j] === visit && costs[j] <= next)
                            return;
                        seen[j] = visit;
                        costs[j] = next;
                        prev[j] = i;
                        bins[next % 4].push(j);
                        count++;
                    });
                }
                bin.length = 0;
            }
            return null;
        }
        for (const parts of split) {
            group++;
            parts.sort((a: any, b: any) => b.cells.length - a.cells.length);
            const owner = parts[0].k, root = parts[0].cells.find((i: any) => field[i] === owner);
            if (root === undefined)
                continue;
            markLinked(root, owner);
            for (const original of parts.slice(1)) {
                const start = original.cells.find((i: any) => field[i] === owner);
                if (start === undefined || linked[start] === group)
                    continue;
                // Adjacent states may already have ceded pixels to this piece. Move the actual
                // present component together, including any cities added along the way.
                const visit = ++stamp;
                queue[0] = start;
                seen[start] = visit;
                let end = 1, pinned = false;
                for (let k = 0; k < end; k++) {
                    const i = queue[k];
                    if (pins.has(i))
                        pinned = true;
                    neighbors(i, (j: any) => {
                        if (field[j] === owner && seen[j] !== visit) {
                            seen[j] = visit;
                            queue[end++] = j;
                        }
                    });
                }
                const part = { cells: queue.slice(0, end), pinned };
                const contacts = new Map();
                for (const i of part.cells)
                    if (field[i] === owner)
                        neighbors(i, (j: any) => {
                            const other = field[j];
                            if (other >= 0 && other !== owner)
                                contacts.set(other, (contacts.get(other) || 0) + 1);
                        });
                let recipient = -1, border = 0;
                for (const [other, edges] of contacts)
                    if (edges > border) {
                        recipient = other;
                        border = edges;
                    }
                // 细化边界只会造成几格宽的断口：只在这个距离内补通。真正分开的领土（新大陆上各自登陆的殖民地、隔着别国的飞地）
                // 保持为飞地，不再穿过荒野或沿别国边界拉出一条细长走廊——那会在地图上画出又细又长的“长条国家”。
                const maxDistance = Math.max(2, Math.min(CONNECT_MAX_PX, Math.sqrt(part.cells.length)));
                forbidden.clear();
                const reserved = new Set();
                let joined = false, path;
                while ((path = route(part, owner, maxDistance)) !== null) {
                    const donors = new Map();
                    let blocked = -1;
                    for (const i of path) {
                        if (field[i] === owner)
                            continue;
                        const fringe = donorFringe(i);
                        if (fringe === null) {
                            blocked = i;
                            break;
                        }
                        donors.set(i, field[i]);
                        field[i] = owner;
                        for (const j of fringe) {
                            donors.set(j, field[j]);
                            field[j] = owner;
                        }
                    }
                    if (blocked < 0) {
                        markLinked(start, owner);
                        joined = true;
                        break;
                    }
                    for (const [i, donor] of donors)
                        field[i] = donor;
                    const donor = field[blocked];
                    if (!reserved.has(donor)) {
                        reserved.add(donor);
                        reserveCities(blocked);
                    }
                    forbidden.add(blocked);
                }
                // 未接通且无城址的同大陆碎飞地（含海湾细化切出的断角）：直接并入接壤最长的同陆块邻国，避免隔海相望碎块
                if (!joined && !part.pinned && recipient >= 0 && part.cells.length <= CONNECT_MAX_PX * CONNECT_MAX_PX * 2.5) {
                    for (const i of part.cells)
                        if (field[i] === owner)
                            field[i] = recipient;
                }
            }
        }
        return field;
    }
    // 只拓宽两个有腹地的主体之间的细颈，连通的山脊突出部和半岛保留原边线。
    function widenCountryNecks(field: any, width: any, cities: any) {
        const height = field.length / width, body = Int16Array.from(field);
        const queue = new Int32Array(field.length);
        const neighbors = (i: any, visit: any) => {
            const x = i % width;
            if (i >= width)
                visit(i - width);
            if (i + width < field.length)
                visit(i + width);
            visit(x ? i - 1 : i + width - 1);
            visit(x + 1 < width ? i + 1 : i - width + 1);
        };
        // 一个社会网格等于两个原生像素。只在异国或无主陆地相邻的一侧内缩这段距离。
        let end = 0;
        for (let i = 0; i < field.length; i++)
            if (field[i] >= 0) {
                neighbors(i, (j: any) => { if (field[j] >= -1 && field[j] !== field[i])
                    body[i] = -2; });
                if (body[i] === -2)
                    queue[end++] = i;
            }
        for (let k = 0; k < end; k++) {
            const i = queue[k];
            neighbors(i, (j: any) => { if (field[j] === field[i])
                body[j] = -2; });
        }
        const { comp, cs } = components(body, width, height, (v: any) => v >= 0);
        const towardCore = new Int32Array(field.length), depth = new Uint16Array(field.length);
        // 从厚实内核向同国边缘复原归属；整块都很窄的小国或海岛单独作为一个候选主体。
        end = 0;
        for (let i = 0; i < field.length; i++)
            if (comp[i] > 0) {
                neighbors(i, (j: any) => { if (!comp[j] && field[i] === field[j]) {
                    comp[j] = -comp[i];
                    towardCore[j] = i + 1;
                    depth[j] = 1;
                    queue[end++] = j;
                } });
            }
        for (let k = 0; k < end; k++) {
            const i = queue[k], id = Math.abs(comp[i]);
            comp[i] = id;
            neighbors(i, (j: any) => { if (!comp[j] && field[i] === field[j]) {
                comp[j] = -id;
                towardCore[j] = i + 1;
                depth[j] = depth[i] + 1;
                queue[end++] = j;
            } });
        }
        let next = cs.length + 1;
        for (let i = 0; i < field.length; i++)
            if (field[i] >= 0 && !comp[i]) {
                comp[i] = next;
                queue[0] = i;
                end = 1;
                for (let k = 0; k < end; k++)
                    neighbors(queue[k], (j: any) => {
                        if (!comp[j] && field[j] === field[i]) {
                            comp[j] = next;
                            queue[end++] = j;
                        }
                    });
                next++;
            }
        const size = new Int32Array(next);
        for (const id of comp)
            if (id > 0)
                size[id]++;
        const pins = new Set(), keep = new Uint8Array(next);
        for (const city of cities) {
            const i = Math.floor(city.fy) * width + (Math.floor(city.fx) % width + width) % width;
            if (field[i] >= -1)
                pins.add(i);
            if (field[i] >= 0)
                keep[comp[i]] = 1;
        }
        const dry = Uint8Array.from(field, (v: any) => +(v >= -1));
        for (let start = 0; start < dry.length; start++)
            if (dry[start]) {
                const main = new Map();
                dry[start] = 0;
                queue[0] = start;
                end = 1;
                for (let k = 0; k < end; k++) {
                    const i = queue[k], owner = field[i], id = comp[i], other = main.get(owner);
                    if (owner >= 0 && (!other || size[id] > size[other]))
                        main.set(owner, id);
                    neighbors(i, (j: any) => { if (dry[j]) {
                        dry[j] = 0;
                        queue[end++] = j;
                    } });
                }
                for (let k = 0; k < end; k++) {
                    const i = queue[k];
                    const id = comp[i], largest = main.get(field[i]);
                    if (field[i] < 0)
                        continue;
                    // 只把有足够腹地或有城市的内核作为拓宽两端，小而完整的突出部保留轮廓。
                    if (size[id] >= 81 || size[id] * 4 >= size[largest])
                        keep[id] = 1;
                }
            }
        // 相邻的两块保留领土若只在细颈或角点相接，沿实际相遇的最短边缘路径拓宽，
        // 而非跨水筑桥。相隔很远的真实城邑领地不另外修出一条长廊。
        const joins = new Map();
        for (let i = 0; i < field.length; i++) {
            const a = comp[i];
            if (!keep[a] || !depth[i])
                continue;
            const x = i % width, east = x + 1 < width ? i + 1 : i + 1 - width;
            const consider = (j: any) => {
                const b = comp[j];
                if (a === b || !keep[b] || field[i] !== field[j] || depth[i] + depth[j] > 10)
                    return;
                const key = Math.min(a, b) * next + Math.max(a, b), old = joins.get(key);
                if (!old || depth[i] + depth[j] < old.length)
                    joins.set(key, { i, j, owner: field[i], length: depth[i] + depth[j] });
            };
            consider(east);
            if (i + width < field.length) {
                consider(i + width);
                if (field[east] >= -1 || field[i + width] >= -1)
                    consider(east + width);
                const west = x ? i - 1 : i + width - 1;
                if (field[west] >= -1 || field[i + width] >= -1)
                    consider(west + width);
            }
        }
        // Four-connected neighbours of a donor cell must remain linked around it.
        function canRelease(i: any) {
            const label = field[i], x = i % width, west = x ? i - 1 : i + width - 1, east = x + 1 < width ? i + 1 : i + 1 - width;
            const ring = [i - width, east - width, east, east + width, i + width, west + width, west, west - width];
            let groups = 0;
            for (let k = 0; k < 8; k += 2)
                if (field[ring[k]] === label &&
                    (field[ring[(k + 7) % 8]] !== label || field[ring[(k + 6) % 8]] !== label))
                    groups++;
            return label === -1 ? groups <= 1 : groups === 1;
        }
        for (const { i, j, owner } of joins.values()) {
            const center: Set<any> = new Set();
            for (let k = i; k >= 0; k = towardCore[k] - 1)
                center.add(k);
            for (let k = j; k >= 0; k = towardCore[k] - 1)
                center.add(k);
            let rim = [...center];
            if (rim.some(k => field[k] !== owner))
                continue;
            for (let r = 0; r < 2; r++) {
                const extra: any[] = [];
                for (const k of rim)
                    neighbors(k, (to: any) => {
                        if (center.has(to) || field[to] < -1 || pins.has(to) || (field[to] !== owner && !canRelease(to)))
                            return;
                        center.add(to);
                        extra.push(to);
                        field[to] = owner;
                    });
                rim = extra;
            }
        }
    }
    function countryBoundaries(P: any, Hy: any, Cl: any, country: any, land: any, seed: any, cities: any) {
        const half = Int32Array.from(country, (id: any, i: any) => land[i] ? id : -2);
        const { comp, cs } = components(half, P.W / 2, P.H / 2, (id: any) => id >= -1);
        for (let i = 0; i < comp.length; i++)
            if (!comp[i])
                comp[i] = -2;
        const fixed = [];
        for (const city of cities)
            if (comp[city.cell] > 0)
                fixed.push([city.fx, city.fy, comp[city.cell]]);
        const regions = terrainBoundaries(P, Hy, Cl, comp, seed, fixed);
        const fine = Int16Array.from(regions, r => r > 0 ? cs[r - 1].k : r);
        connectCountries(fine, P.W, cities);
        widenCountryNecks(fine, P.W, cities);
        return fine;
    }
    // 先在本国陆地上投影省域，再在省界两侧最多四个细格内按实际地势划线。
    function provinceBoundaries(P: any, Hy: any, country: any, coarse: any, provinces: any, cities: any, seed: any, field: any) {
        const W = P.W, H = P.H, halfW = W >> 1, n = country.length;
        const byCountry = new Map(), shore = [];
        provinces.forEach((p: any, id: any) => {
            if (!byCountry.has(p.country))
                byCountry.set(p.country, []);
            byCountry.get(p.country).push(id);
        });
        const coarseAt = (f: any) => (Math.floor(f / W) >> 1) * halfW + ((f % W) >> 1);
        for (let f = 0; f < n; f++) {
            const k = country[f], p = coarse[coarseAt(f)];
            field[f] = k < 0 ? k : -1;
            if (k < 0 || !byCountry.has(k))
                continue;
            if (p >= 0 && provinces[p].country === k)
                field[f] = p;
            else
                shore.push(f);
        }
        assignShore(field, W, shore, (a: any, b: any) => field[a] >= 0 && country[a] === country[b]);
        // 整座小岛都落在粗格之外时，仍由同国最近的治所管辖。
        const distance = G.Society.gridDistance(halfW);
        for (const f of shore) {
            if (field[f] >= 0)
                continue;
            const c = coarseAt(f);
            let nearest = Infinity;
            for (const id of byCountry.get(country[f])) {
                const d = distance(c, provinces[id].cell);
                if (d < nearest) {
                    nearest = d;
                    field[f] = id;
                }
            }
        }

        // 从同一国家的省界向内量距离。海岸、国界和未设省地区不参与竞争。
        const band = 4, depth = new Uint8Array(n).fill(255), queue = new Int32Array(n);
        let head = 0, tail = 0;
        function mark(f: any, d: any) {
            if (depth[f] === 255) {
                depth[f] = d;
                queue[tail++] = f;
            }
        }
        function boundary(a: any, b: any) {
            if (field[a] >= 0 && field[b] >= 0 && field[a] !== field[b] && country[a] === country[b]) {
                mark(a, 0);
                mark(b, 0);
            }
        }
        for (let y = 0, f = 0; y < H; y++)
            for (let x = 0; x < W; x++, f++) {
                boundary(f, x + 1 < W ? f + 1 : f + 1 - W);
                if (y + 1 < H)
                    boundary(f, f + W);
            }
        if (!tail)
            return field;
        while (head < tail) {
            const i = queue[head++], d = depth[i] + 1;
            if (d >= band)
                continue;
            const x = i % W, p = field[i];
            for (const j of [i - W, i + W, x ? i - 1 : i - 1 + W, x + 1 < W ? i + 1 : i + 1 - W])
                if (field[j] === p)
                    mark(j, d);
        }
        // 最深处保住小省，城镇与治所所在点保住归属。孤立岛屿没有相邻省界时自然保留。
        const deepest = new Int32Array(provinces.length).fill(-1);
        for (let f = 0; f < n; f++) {
            const p = field[f];
            if (p >= 0 && (deepest[p] < 0 || depth[f] > depth[deepest[p]]))
                deepest[p] = f;
        }
        for (const f of deepest)
            if (f >= 0)
                depth[f] = 255;
        for (const c of cities) {
            const x = ((Math.floor(c.x) % W) + W) % W, f = Math.floor(c.y) * W + x;
            if (field[f] >= 0)
                depth[f] = 255;
        }
        provinces.forEach((p: any, id: any) => {
            const f = Math.floor(p.cell / halfW) * 2 * W + (p.cell % halfW) * 2;
            for (const j of [f + W + 1, f, f + 1, f + W])
                if (field[j] === id) {
                    depth[j] = 255;
                    break;
                }
        });
        const original = field.slice();
        for (let t = 0; t < tail; t++) {
            const f = queue[t];
            if (depth[f] < band)
                field[f] = -3;
        }
        growTerritories(P, Hy, seed, field, true, country);
        for (let t = 0; t < tail; t++) {
            const f = queue[t];
            if (field[f] === -3)
                field[f] = original[f];
        }
        joinProvinceFringes(field, country, W, provinces, cities);
        return field;
    }
    // An eight-way expansion can reach the other side of a corner without
    // sharing an edge. Only reconcile detached slivers near their own province
    // when a short path on the same country's land confirms a local split.
    function joinProvinceFringes(field: any, country: any, width: any, seeds: any, cities: any) {
        const height = Math.floor(field.length / width);
        const fixed = new Set(cities.map((c: any) => {
            const cy = Math.max(0, Math.min(height - 1, Math.floor(c.y)));
            const cx = ((Math.floor(c.x) % width) + width) % width;
            return cy * width + cx;
        }));
        const { comp, cs, main } = components(field, width, field.length / width, (id: any) => id >= 0);
        const fringe = [], search = new Set();
        for (let k = 0; k < cs.length; k++) {
            const { cells, k: id } = cs[k];
            // Both distances are relative to the two-pixel generating grid: at
            // most three coarse cells of area and three coarse steps from a core.
            if (main.get(id) === k || cells.length > 12 || cells.some((i: any) => fixed.has(i) || (Math.floor(i / width) >> 1) * (width >> 1) + ((i % width) >> 1) === seeds[id].cell))
                continue;
            const owner = country[cells[0]], queue = cells.slice();
            search.clear();
            for (const i of cells)
                search.add(i);
            let head = 0, near = false;
            for (let d = 0; d < 6 && head < queue.length && !near; d++) {
                const end = queue.length;
                while (head < end) {
                    const i = queue[head++], x = i % width;
                    for (const j of [i - width, i + width, x ? i - 1 : i + width - 1, x + 1 < width ? i + 1 : i - width + 1]) {
                        if (country[j] !== owner || search.has(j))
                            continue;
                        if (field[j] === id && cs[comp[j] - 1].cells.length > cells.length)
                            near = true;
                        search.add(j);
                        queue.push(j);
                    }
                }
            }
            if (near)
                fringe.push(...cells);
        }
        assignShore(field, width, fringe, (from: any, to: any) => field[from] >= 0 && country[from] === country[to]);
    }
    // 碎片并入接壤最长的邻区：不是主体、不到主体一半、四周有别的陆地标签（纯海岛不动）；含本区城市的碎片留给 bridge
    function tidy(F: any, FW: any, FH: any, pins: any) {
        for (let pass = 0; pass < 3; pass++) {
            const { comp, cs, main } = components(F, FW, FH, (k: any) => k >= -1);
            let changed = 0;
            const keep = new Set();
            for (let k = 0; k < (pins || []).length; k += 2)
                if (F[pins[k]] === pins[k + 1])
                    keep.add(comp[pins[k]] - 1);
            cs.forEach((c, ci) => {
                const mi = main.get(c.k);
                if (mi === ci || keep.has(ci) || c.cells.length > 0.5 * cs[mi].cells.length)
                    return;
                const cnt = new Map();
                const see = (j: any) => { const o = F[j]; if (o >= -1 && o !== c.k)
                    cnt.set(o, (cnt.get(o) || 0) + 1); };
                for (const i of c.cells) {
                    const y = (i / FW) | 0, x = i - y * FW;
                    if (y > 0)
                        see(i - FW);
                    if (y < FH - 1)
                        see(i + FW);
                    see(x + 1 < FW ? i + 1 : i + 1 - FW);
                    see(x > 0 ? i - 1 : i - 1 + FW);
                }
                let best = -9, bv = 0;
                for (const [o, v] of cnt)
                    if (v > bv) {
                        bv = v;
                        best = o;
                    }
                if (best === -9)
                    return;
                for (const i of c.cells)
                    F[i] = best;
                changed++;
            });
            if (!changed)
                break;
        }
    }
    // 仍与主体分离、四周有陆地的区块碎片（多为含城市的）：沿穿过邻区陆地的最短路（≤ maxLen 像素）接回主体
    function bridge(F: any, FW: any, FH: any, maxLen: any) {
        const { comp, cs, main } = components(F, FW, FH, (k: any) => k > 0), prev = new Map();
        let n = 0;
        const nb4 = (i: any, fn: any) => { const y = (i / FW) | 0, x = i - y * FW; if (y > 0)
            fn(i - FW); if (y < FH - 1)
            fn(i + FW); fn(y * FW + (x + 1) % FW); fn(y * FW + (x - 1 + FW) % FW); };
        cs.forEach((c, ci) => {
            const mi = main.get(c.k);
            if (mi === ci)
                return;
            let land = false;
            for (const i of c.cells)
                nb4(i, (j: any) => { if (F[j] >= -1 && F[j] !== c.k)
                    land = true; });
            if (!land)
                return;
            prev.clear();
            let fr = c.cells.slice(), hit = -1;
            for (const i of fr)
                prev.set(i, -1);
            for (let d = 0; d < maxLen && hit < 0 && fr.length; d++) {
                const nx: any[] = [];
                for (const i of fr) {
                    nb4(i, (j: any) => { if (hit >= 0 || prev.has(j) || F[j] < -1)
                        return; prev.set(j, i); if (comp[j] === mi + 1)
                        hit = j;
                    else
                        nx.push(j); });
                    if (hit >= 0)
                        break;
                }
                fr = nx;
            }
            if (hit < 0)
                return;
            for (let p = prev.get(hit); p >= 0 && comp[p] !== ci + 1; p = prev.get(p))
                F[p] = c.k;
            n++;
        });
        return n;
    }
    // 省名锚点：省域内离省界最远处（全分辨率距离变换）
    function anchors(provinceF: any, FW: any, nProv: any) {
        const FN = provinceF.length, dd = new Uint16Array(FN).fill(65535), qq = new Int32Array(FN);
        let h = 0, t = 0;
        for (let f = 0; f < FN; f++) {
            const a = provinceF[f];
            if (a < 0)
                continue;
            const y = (f / FW) | 0, x = f - y * FW;
            const ns = [y > 0 ? f - FW : -1, f + FW < FN ? f + FW : -1, y * FW + (x + 1) % FW, y * FW + (x - 1 + FW) % FW];
            if (ns.some(j => j < 0 || provinceF[j] !== a)) {
                dd[f] = 0;
                qq[t++] = f;
            }
        }
        while (h < t) {
            const f = qq[h++], a = provinceF[f], y = (f / FW) | 0, x = f - y * FW;
            for (const j of [y > 0 ? f - FW : -1, f + FW < FN ? f + FW : -1, y * FW + (x + 1) % FW, y * FW + (x - 1 + FW) % FW])
                if (j >= 0 && provinceF[j] === a && dd[j] > dd[f] + 1) {
                    dd[j] = dd[f] + 1;
                    qq[t++] = j;
                }
        }
        const best = new Int32Array(nProv).fill(-1);
        for (let f = 0; f < FN; f++) {
            const a = provinceF[f];
            if (a >= 0 && a < nProv && (best[a] < 0 || dd[f] > dd[best[a]]))
                best[a] = f;
        }
        return Array.from({ length: nProv }, (_, k) => best[k] < 0 ? null : { x: best[k] % FW + 0.5, y: ((best[k] / FW) | 0) + 0.5, size: dd[best[k]] });
    }
    G.Borders = { terrainBoundaries, countryBoundaries, provinceBoundaries, connectCountries, anchors, assignShore, projectLayers, claimUnowned };
})(typeof self !== 'undefined' ? self : this);
