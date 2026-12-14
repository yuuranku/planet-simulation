/* 推演 Worker：生成世界、按视口渲染、悬浮查询、路线规划 */
(function () {
    'use strict';
    const inWorker = typeof document === 'undefined' && typeof importScripts === 'function';
    const RESOURCE_BUILD = '1702';
    if (inWorker)
        importScripts(...['../data/naturals.js', '../data/works.js', '../data/wonders.js', 'noise-core.js', 'noise.js', 'edges.js', 'libraries.js', 'culture-ext.js', 'naming.js', 'admin.js', 'religions.js', 'human-rules.js', 'human-anchors.js', 'human-population.js', 'human-economy.js', 'human-fortifications.js', 'holy-war.js', 'history/date.js', 'military.js', 'terrain-coast.js', 'terrain-import.js', 'planet.js', 'ancient-sea.js', 'ancient-fault.js', 'ancient-uplands.js', 'world-tree.js', 'ancient-placement.js', 'climate-normals.js', 'climate.js', 'hydro.js', 'soil.js', 'navigation-overland.js', 'navigation.js', 'history/query.js', 'life-paths.js', 'life-story.js', 'life.js', 'life-text.js', 'ice-refuge.js', 'society.js', 'road-display.js', 'borders.js', 'citysite.js', 'city-input.js', 'magic.js', 'magic-relief.js', 'render.js', 'naturals.js', 'history/regions.js', 'history/dawn.js', 'history/cities.js', 'history/domestic-roads.js', 'history/administration.js', 'history/province-regime.js', 'history/territory.js', 'history/works-sim.js', 'history/works-geo.js', 'history/magic-civil.js', 'history/wonders.js', 'history/peoples.js', 'history/polity.js', 'history/outline.js', 'history/heritage.js', 'history/dejure.js', 'history/church.js', 'history/apply.js', 'history/index.js', 'coast-noise.js', 'coast-field.js', 'creation.js', 'creation-human.js', 'creation-bridge.js', 'creation-current.js', 'creation-finalize.js', 'earth-cache.js'].map(src => src + '?build=' + RESOURCE_BUILD));
    const G = self;
    let world = null, atlas = null, R = null, preparedCurrent = null, rollbackCurrent = null;
    const terrainPreviews = new Map();
    let brushLakes = null;
    let editorNature = null;
    let boundNature = null, natureSequence = 0;
    const generatedSocieties = new WeakMap();
    function humanConfigKey(cfg) {
        // The physical inputs are checked by identity. Image import metadata is not a society parameter.
        const { terrainInput, creationTerrain, ...settings } = cfg;
        return JSON.stringify(settings);
    }
    const natureConfigKey = G.Creation.natureConfigKey;
    function equalRaster(a, b) {
        if (a === b)
            return true;
        if (!a || !b || a.length !== b.length)
            return false;
        for (let i = 0; i < a.length; i++)
            if (a[i] !== b[i])
                return false;
        return true;
    }
    // ---------- 等值线（Marching Squares + 连线） ----------
    function contours(field, W, H, levels, scale, wrap, exact) {
        const out = [];
        const HE = W * H;
        for (const L of levels) {
            const segA = [], segB = [], adj = new Map(), ex = new Map(), ey = new Map();
            const ep = id => {
                if (ex.has(id))
                    return;
                let x0, y0, x1, y1;
                if (id < HE) {
                    y0 = y1 = (id / W) | 0;
                    x0 = id % W;
                    x1 = x0 + 1;
                }
                else {
                    const j = id - HE;
                    x0 = x1 = j % W;
                    y0 = (j / W) | 0;
                    y1 = y0 + 1;
                }
                const e0 = field[y0 * W + (x0 % W)], e1 = field[y1 * W + (x1 % W)];
                let t = (L - e0) / (e1 - e0 || 1e-9);
                if (exact) { // 沿格边用 Catmull-Rom 三次曲线求交点，与显示用的三次插值地表一致
                    const hz = x1 !== x0, at = (k) => hz ? field[y0 * W + (((x0 + k) % W) + W) % W] : field[Math.min(H - 1, Math.max(0, y0 + k)) * W + (x0 % W)];
                    const p0 = at(-1), p3 = at(2);
                    let a = 0, b = 1;
                    const f = u => G.Noise.cr(p0, e0, e1, p3, u) - L, fa = f(0);
                    for (let it = 0; it < 14; it++) {
                        const m = (a + b) / 2;
                        if ((f(m) > 0) === (fa > 0))
                            a = m;
                        else
                            b = m;
                    }
                    t = (a + b) / 2;
                }
                ex.set(id, (x0 + (x1 - x0) * t + 0.5) * scale);
                ey.set(id, (y0 + (y1 - y0) * t + 0.5) * scale);
            };
            const add = (a, b) => { const s = segA.length; segA.push(a); segB.push(b); ep(a); ep(b); (adj.get(a) || adj.set(a, []).get(a)).push(s); (adj.get(b) || adj.set(b, []).get(b)).push(s); };
            // The seam is one topological edge. Trace the whole contour before the
            // minimum-length test, then unfold its longitudes for smoothing/clipping.
            const XN = wrap === false ? W - 1 : W;
            for (let y = 0; y < H - 1; y++)
                for (let x = 0; x < XN; x++) {
                    const i = y * W + x, xr = x + 1 === W ? i + 1 - W : i + 1;
                    const a = field[i] >= L, b = field[xr] >= L, c = field[xr + W] >= L, d = field[i + W] >= L;
                    const code = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0);
                    if (code === 0 || code === 15)
                        continue;
                    const T = i, Rr = HE + xr, B = i + W, Lf = HE + i;
                    switch (code) {
                        case 1:
                        case 14:
                            add(Lf, B);
                            break;
                        case 2:
                        case 13:
                            add(B, Rr);
                            break;
                        case 3:
                        case 12:
                            add(Lf, Rr);
                            break;
                        case 4:
                        case 11:
                            add(T, Rr);
                            break;
                        case 6:
                        case 9:
                            add(T, B);
                            break;
                        case 7:
                        case 8:
                            add(Lf, T);
                            break;
                        case 5:
                        case 10: {
                            const ctr = (field[i] + field[xr] + field[i + W] + field[xr + W]) / 4 >= L;
                            if ((code === 5) === ctr) {
                                add(Lf, T);
                                add(B, Rr);
                            }
                            else {
                                add(Lf, B);
                                add(T, Rr);
                            }
                        }
                    }
                }
            const used = new Uint8Array(segA.length);
            for (let s0 = 0; s0 < segA.length; s0++) {
                if (used[s0])
                    continue;
                used[s0] = 1;
                const walk = (start) => { const arr = [start]; let cur = start; for (;;) {
                    const l = adj.get(cur);
                    let nx = -1;
                    for (const s of l)
                        if (!used[s]) {
                            nx = s;
                            break;
                        }
                    if (nx < 0)
                        break;
                    used[nx] = 1;
                    cur = segA[nx] === cur ? segB[nx] : segA[nx];
                    arr.push(cur);
                } return arr; };
                const f = walk(segB[s0]), b = walk(segA[s0]).reverse();
                const ch = b.concat(f);
                if (ch.length < 6)
                    continue;
                const pts = [], width = W * scale;
                let prevX = ex.get(ch[0]);
                for (const id of ch) {
                    let x = ex.get(id);
                    if (wrap !== false && Math.abs(x - prevX) > width / 2)
                        x += Math.round((prevX - x) / width) * width;
                    pts.push(x, ey.get(id));
                    prevX = x;
                }
                // Chaikin 平滑
                const np = [pts[0], pts[1]];
                for (let k = 0; k < pts.length / 2 - 1; k++) {
                    const ax = pts[2 * k], ay = pts[2 * k + 1], bx = pts[2 * k + 2], by = pts[2 * k + 3];
                    np.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
                }
                np.push(pts[pts.length - 2], pts[pts.length - 1]);
                out.push({ level: L, pts: Float32Array.from(np) });
            }
        }
        return out;
    }
    // 等高线按海岸地表裁剪：陆上等高线只留在陆上、海深线只留在海里。
    // 设色海岸用 coastSurface（带格下小岬、小湾），等高线取自格网高程，二者在近岸会错开——不裁剪时低等高线会伸出海岸、漂在海面上。
    function clipCoast(list, A, W, H, STEP) {
        // 远景矢量等高线：全球批量裁剪，用格网距离快速估算（放大出图的栅格等高线另按精确岸距）
        G.Noise.setCoastDistFast(true);
        try {
            return clipCoastRun(list, A, W, H, STEP);
        }
        finally {
            G.Noise.setCoastDistFast(false);
        }
    }
    function clipCoastRun(list, A, W, H, STEP) {
        const out = [], cs = (x, y) => G.Noise.coastSurface(A, W, H, x, y, true);
        for (const c of list) {
            // 陆上等高线还要落在近岸收口后的地表上（与设色、晕渲的岸坡一致），不再一头扒到海岸线上
            const a = c.pts, want = c.level > 0, L = c.level, ok = want ? (v, x, y) => G.Noise.coastKeeps(L, v, A, W, H, x, y) : v => v <= 0;
            let run = null;
            const flush = () => { if (run && run.length >= 4)
                out.push(Object.assign({}, c, { pts: Float32Array.from(run) })); run = null; };
            let px = a[0], py = a[1], pv = cs(px, py);
            if (ok(pv, px, py))
                run = [px, py];
            for (let k = 2; k < a.length; k += 2) {
                const qx = a[k], qy = a[k + 1], qv = cs(qx, qy);
                if (run && (want ? pv > 90 && qv > 90 && ok(qv, qx, qy) : pv < -90 && qv < -90))
                    run.push(qx, qy); // 两端都远离海岸：整段保留
                else {
                    const n = Math.max(1, Math.ceil(Math.hypot(qx - px, qy - py) / STEP));
                    let lx = px, ly = py, lok = ok(pv, px, py);
                    for (let j = 1; j <= n; j++) {
                        const t = j / n, x = px + (qx - px) * t, y = py + (qy - py) * t, o = ok(j === n ? qv : cs(x, y), x, y);
                        if (o !== lok) { // 二分求与海岸线的交点，线段恰好止于海岸
                            let ax = lx, ay = ly, bx = x, by = y;
                            for (let it = 0; it < 10; it++) {
                                const mx = (ax + bx) / 2, my = (ay + by) / 2;
                                if (ok(cs(mx, my), mx, my) === lok) {
                                    ax = mx;
                                    ay = my;
                                }
                                else {
                                    bx = mx;
                                    by = my;
                                }
                            }
                            const cx = lok ? ax : bx, cy = lok ? ay : by;
                            if (lok) {
                                run.push(cx, cy);
                                flush();
                            }
                            else
                                run = [cx, cy];
                            lok = o;
                        }
                        lx = x;
                        ly = y;
                    }
                    if (lok)
                        run.push(qx, qy);
                }
                px = qx;
                py = qy;
                pv = qv;
            }
            flush();
        }
        return out;
    }
    // ---------- 边界折线：标签格边 → 连线 → 抽稀 + Chaikin 平滑 ----------
    function boundaryLines(lab, W, H, accept, scale, fine) {
        const segs = [];
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, a = lab[i];
                const r = y * W + (x + 1) % W;
                if (accept(a, lab[r], i, r))
                    segs.push(x + 1, y, x + 1, y + 1);
                if (y < H - 1) {
                    const d = i + W;
                    if (accept(a, lab[d], i, d))
                        segs.push(x, y + 1, x + 1, y + 1);
                }
            }
        const key = (x, y) => y * W + (x % W), adj = new Map();
        for (let k = 0; k < segs.length; k += 4)
            for (const kk of [key(segs[k], segs[k + 1]), key(segs[k + 2], segs[k + 3])]) {
                let l = adj.get(kk);
                if (!l)
                    adj.set(kk, l = []);
                l.push(k);
            }
        const used = new Uint8Array(segs.length / 4), out = [];
        for (let s0 = 0; s0 < segs.length; s0 += 4) {
            if (used[s0 / 4])
                continue;
            used[s0 / 4] = 1;
            const walk = (x, y) => { const pts = []; for (;;) {
                const here = key(x, y), l = adj.get(here);
                let nx = -1;
                for (const s of l)
                    if (!used[s / 4]) {
                        nx = s;
                        break;
                    }
                if (nx < 0)
                    break;
                used[nx / 4] = 1;
                if (key(segs[nx], segs[nx + 1]) === here) {
                    x = segs[nx + 2];
                    y = segs[nx + 3];
                }
                else {
                    x = segs[nx];
                    y = segs[nx + 1];
                }
                pts.push([x, y]);
            } return pts; };
            let pts = walk(segs[s0], segs[s0 + 1]).reverse().concat([[segs[s0], segs[s0 + 1]], [segs[s0 + 2], segs[s0 + 3]]], walk(segs[s0 + 2], segs[s0 + 3]));
            for (let k = 1; k < pts.length; k++) {
                const dx = pts[k - 1][0] - pts[k][0];
                if (Math.abs(dx) > W / 2)
                    pts[k][0] += Math.round(dx / W) * W;
            }
            if (fine) { // 格边中点连线：与填色的“双线性多数”边界逐段重合，不做圆滑
                let m = [pts[0]];
                for (let k = 0; k < pts.length - 1; k++)
                    m.push([(pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2]);
                m.push(pts[pts.length - 1]);
                if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
                    m[0] = m[m.length - 2];
                    m.pop();
                    m.push(m[0]);
                }
                {
                    const q = [m[0]];
                    for (let k = 0; k < m.length - 1; k++) {
                        const a = m[k], b = m[k + 1];
                        q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
                    }
                    q.push(m[m.length - 1]);
                    m = q;
                } // 只削一格的台阶角，与 B 样条多数填色重合
                const f = new Float32Array(m.length * 2);
                m.forEach((p, k) => { f[2 * k] = p[0] * scale; f[2 * k + 1] = p[1] * scale; });
                out.push(f);
                continue;
            }
            if (pts.length > 5)
                pts = pts.filter((p, k) => k % 2 === 0 || k === pts.length - 1);
            for (let it = 0; it < 2; it++) {
                const np = [pts[0]];
                for (let k = 0; k < pts.length - 1; k++) {
                    const p = pts[k], q = pts[k + 1];
                    np.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
                }
                np.push(pts[pts.length - 1]);
                pts = np;
            }
            const f = new Float32Array(pts.length * 2);
            pts.forEach((p, k) => { f[2 * k] = p[0] * scale; f[2 * k + 1] = p[1] * scale; });
            out.push(f);
        }
        return out;
    }
    // ---------- 专题注记：每个专题图把自己的类别（文明、语言、宗教、制度、气候带、群系、流域、分级区间）直接写在地图对应的区域里 ----------
    // 同类相连成片：每片取离边缘最远处为锚点（可容纳注记的最大内切圆半径 d，单位为半分辨率格），并给出主轴方向与长短轴比
    function zoneLabels(cls, cw, ch, minN, cap) {
        const N = cw * ch, dist = new Int16Array(N).fill(-1), q = new Int32Array(N), lab = new Uint8Array(N);
        const nb4 = (i, k) => { const y = (i / cw) | 0, x = i - y * cw; if (k === 0)
            return y * cw + (x + 1) % cw; if (k === 1)
            return y * cw + (x - 1 + cw) % cw; if (k === 2)
            return y > 0 ? i - cw : -1; return y < ch - 1 ? i + cw : -1; };
        let t = 0;
        for (let i = 0; i < N; i++) {
            const c = cls[i];
            if (c < 0)
                continue;
            for (let k = 0; k < 4; k++) {
                const j = nb4(i, k);
                if (j < 0 || cls[j] !== c) {
                    dist[i] = 0;
                    q[t++] = i;
                    break;
                }
            }
        }
        for (let h = 0; h < t; h++) {
            const i = q[h];
            for (let k = 0; k < 4; k++) {
                const j = nb4(i, k);
                if (j >= 0 && dist[j] < 0 && cls[j] === cls[i]) {
                    dist[j] = dist[i] + 1;
                    q[t++] = j;
                }
            }
        }
        const out = [], extra = [];
        let gid = 0;
        for (let s0 = 0; s0 < N; s0++) {
            const c = cls[s0];
            if (c < 0 || lab[s0])
                continue;
            let n = 0, h = 0, e = 0;
            q[e++] = s0;
            lab[s0] = 1;
            const x0 = s0 % cw;
            let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, best = s0;
            while (h < e) {
                const i = q[h++];
                n++;
                const y = (i / cw) | 0;
                let x = i - y * cw;
                if (x - x0 > cw / 2)
                    x -= cw;
                if (x0 - x > cw / 2)
                    x += cw;
                sx += x;
                sy += y;
                sxx += x * x;
                syy += y * y;
                sxy += x * y;
                if (dist[i] > dist[best])
                    best = i;
                for (let k = 0; k < 4; k++) {
                    const j = nb4(i, k);
                    if (j >= 0 && !lab[j] && cls[j] === c) {
                        lab[j] = 1;
                        q[e++] = j;
                    }
                }
            }
            if (n < minN)
                continue;
            const mx = sx / n, my = sy / n, cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
            const tr = (cxx + cyy) / 2, df = Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy), l1 = tr + df, l2 = Math.max(0.25, tr - df);
            const by = (best / cw) | 0, bx = best - by * cw;
            const g = gid++, z0 = { c, g, x: (bx + 0.5) * 2, y: (by + 0.5) * 2, d: Math.max(0.5, dist[best]), n, a: Math.round(0.5 * Math.atan2(2 * cxy, cxx - cyy) * 1000) / 1000, el: Math.round(Math.sqrt(l1 / l2) * 100) / 100 };
            out.push(z0);
            // 大片区域再按 24 格分块各取一个内部锚点：放大后主锚点移出视野，区域里仍有注记（页面按同类间距去重）
            if (n >= 300) {
                const B = 24, blk = new Map();
                for (let h2 = 0; h2 < e; h2++) {
                    const i = q[h2];
                    if (dist[i] < 4)
                        continue;
                    const y = (i / cw) | 0, x = i - y * cw, key = ((y / B) | 0) * 4096 + ((x / B) | 0), o = blk.get(key);
                    if (o === undefined || dist[i] > dist[o])
                        blk.set(key, i);
                }
                for (const i of blk.values()) {
                    const y = (i / cw) | 0, x = i - y * cw;
                    let dx = Math.abs(x - bx);
                    dx = Math.min(dx, cw - dx);
                    if (Math.hypot(dx, y - by) < B * 0.8)
                        continue;
                    extra.push({ c, g, x: (x + 0.5) * 2, y: (y + 0.5) * 2, d: dist[i], n, a: 0, el: 1, sub: 1 });
                }
            }
        }
        out.sort((a, b) => b.n - a.n);
        const main = out.slice(0, cap);
        extra.sort((a, b) => b.d - a.d);
        return main.concat(extra.slice(0, 2500));
    }
    function blurPopulationGrid(F, cw, ch) {
        const N = cw * ch;
        let A = Float32Array.from(F);
        const T = new Float32Array(N), r = 2;
        for (let it = 0; it < 2; it++) {
            for (let y = 0; y < ch; y++)
                for (let x = 0; x < cw; x++) {
                    let s = 0;
                    for (let k = -r; k <= r; k++)
                        s += A[y * cw + (x + k + cw) % cw];
                    T[y * cw + x] = s / (2 * r + 1);
                }
            for (let y = 0; y < ch; y++)
                for (let x = 0; x < cw; x++) {
                    let s = 0, n = 0;
                    for (let k = -r; k <= r; k++) {
                        const yy = y + k;
                        if (yy < 0 || yy >= ch)
                            continue;
                        s += T[yy * cw + x];
                        n++;
                    }
                    A[y * cw + x] = s / n;
                }
        }
        return A;
    }
    function populationDensityScale(Cv, settledCoasts, rowArea = Cv.hist?.area) {
        // 同一世界以有人陆地的面积加权分位数分级；平滑时海洋、冰盖和无人区不参与平均。
        const { W, H } = Cv, N = Cv.popDensity.length;
        const smoothDensity = Cv.populationDensitySmoothed = new Float32Array(N), weights = new Float32Array(N);
        const tmpDensity = new Float32Array(N), tmpWeights = new Float32Array(N);
        const occupied = i => Cv.popDensity[i] > 0 && (Cv.land[i] && !Cv.ice[i] || settledCoasts?.has(i));
        // 在对数域平滑（几何平均）：稠密核心与稀疏四野之间是等比的渐变，不会被几个极值格拉成一圈深色硬边
        for (let i = 0; i < N; i++)
            if (occupied(i)) {
                smoothDensity[i] = Math.log(Cv.popDensity[i]);
                weights[i] = 1;
            }
        // 滑动窗口一次处理人口和覆盖面积，复用四张网格，避免逐格重复求和与分配多组临时数组。
        for (let it = 0; it < 2; it++) {
            for (let y = 0; y < H; y++) {
                const row = y * W;
                let v = 0, w = 0;
                for (let k = -2; k <= 2; k++) {
                    const i = row + (k + W) % W;
                    v += smoothDensity[i];
                    w += weights[i];
                }
                for (let x = 0; x < W; x++) {
                    const i = row + x;
                    tmpDensity[i] = v / 5;
                    tmpWeights[i] = w / 5;
                    const a = row + (x >= 2 ? x - 2 : x - 2 + W), b = row + (x + 3 < W ? x + 3 : x + 3 - W);
                    v += smoothDensity[b] - smoothDensity[a];
                    w += weights[b] - weights[a];
                }
            }
            for (let x = 0; x < W; x++) {
                let v = 0, w = 0, n = 0;
                for (let y = 0; y < Math.min(3, H); y++) {
                    const i = y * W + x;
                    v += tmpDensity[i];
                    w += tmpWeights[i];
                    n++;
                }
                for (let y = 0; y < H; y++) {
                    const i = y * W + x;
                    smoothDensity[i] = v / n;
                    weights[i] = w / n;
                    const a = y - 2, b = y + 3;
                    if (a >= 0) {
                        v -= tmpDensity[a * W + x];
                        w -= tmpWeights[a * W + x];
                        n--;
                    }
                    if (b < H) {
                        v += tmpDensity[b * W + x];
                        w += tmpWeights[b * W + x];
                        n++;
                    }
                }
            }
        }
        let minDensity = Infinity, maxDensity = 0, inhabitedArea = 0, inhabitants = 0;
        for (let i = 0; i < smoothDensity.length; i++)
            if (occupied(i)) {
                smoothDensity[i] = Math.exp(smoothDensity[i] / weights[i]);
                const v = smoothDensity[i], area = rowArea[(i / Cv.W) | 0];
                minDensity = Math.min(minDensity, v);
                maxDensity = Math.max(maxDensity, v);
                inhabitedArea += area;
                inhabitants += Cv.popDensity[i] * area;
            }
        for (let i = 0; i < smoothDensity.length; i++)
            if (!occupied(i))
                smoothDensity[i] = 0;
        Cv.stats.populationDensityMean = inhabitedArea > 0 ? inhabitants / inhabitedArea : 0;
        Cv.stats.populationDensityUniform = maxDensity > 0 && maxDensity - minDensity <= maxDensity * 1e-6;
        Cv.stats.populationDensityBreaks = [];
        Cv.stats.populationDensityHigh = maxDensity;
        if (maxDensity > 0 && !Cv.stats.populationDensityUniform) {
            // 对数直方图近似面积分位；格数固定，避免在手机上排序整个世界的栅格。
            const bins = 2048, hist = new Float64Array(bins), lo = Math.log(minDensity), span = Math.log(maxDensity) - lo;
            for (let i = 0; i < smoothDensity.length; i++)
                if (occupied(i)) {
                    const k = Math.min(bins - 1, Math.floor((Math.log(smoothDensity[i]) - lo) / span * bins));
                    hist[k] += rowArea[(i / Cv.W) | 0];
                }
            // 最高一档的色带延伸到 99.5% 分位：最稠密的核心仍有由浅入深的层次，不会整片涂成同一种最深色
            const percentiles = [0.1, 0.35, 0.65, 0.9, 0.995], values = [];
            let sum = 0, next = 0;
            for (let k = 0; k < bins && next < percentiles.length; k++) {
                sum += hist[k];
                while (next < percentiles.length && sum >= inhabitedArea * percentiles[next]) {
                    values.push(k === 0 ? minDensity : Math.exp(lo + span * k / bins));
                    next++;
                }
            }
            // 上面几档至少相差一半（最深一档再翻近一倍）：人口在承载上限附近往往很平，4.3 与 5.0 只差一成多，
            // 纯按面积分位会把这点差别拉成“中等 → 最深”的突变；有了最小倍差，深色只留给真正稠密得多的核心
            const breaks = values.slice(0, 4);
            for (let k = 2; k < breaks.length; k++)
                breaks[k] = Math.max(breaks[k], breaks[k - 1] * 1.5);
            Cv.stats.populationDensityBreaks = breaks;
            Cv.stats.populationDensityHigh = Math.max(values[4] || maxDensity, (breaks[3] || maxDensity) * 1.8);
        }
    }
  // 双向积分后按顺流排列；横坐标展开，跨越日期线的线段仍然相邻。
  function oceanCurrentLines(K, P, Hy) {
    const { cW, cH, curU, curV, anomaly, isLand } = K;
    const f = P.W / cW, wrap = (x, width) => (x % width + width) % width;
    const increment = Math.max(0.46, cW / 480);
    const parallelScale = new Float32Array(cH);
    for (let y = 0; y < cH; y++) {
      parallelScale[y] = 1 / Math.max(0.2, Math.cos(((y + 0.5) / cH - 0.5) * Math.PI));
    }

    // 沿整段遍历细网格，窄地峡、小岛及湖泊同样能阻断洋流。
    function seaSegment(ax, ay, bx, by) {
      if (by < 0.5 || by >= cH - 0.5) return false;
      const x0 = ax * f, y0 = ay * f, x1 = bx * f, y1 = by * f;
      const dx = x1 - x0, dy = y1 - y0, sx = Math.sign(dx), sy = Math.sign(dy);
      let x = Math.floor(x0), y = Math.floor(y0);
      const endX = Math.floor(x1), endY = Math.floor(y1);
      const stepX = dx ? 1 / Math.abs(dx) : Infinity, stepY = dy ? 1 / Math.abs(dy) : Infinity;
      let nextX = dx ? ((sx > 0 ? x + 1 : x) - x0) / dx : Infinity;
      let nextY = dy ? ((sy > 0 ? y + 1 : y) - y0) / dy : Infinity;
      for (;;) {
        const i = y * P.W + wrap(x, P.W);
        if (P.elev[i] > 0 || Hy.lake[i]) return false;
        if (x === endX && y === endY) break;
        if (x !== endX && (y === endY || nextX < nextY)) {
          x += sx;
          nextX += stepX;
        } else {
          y += sy;
          nextY += stepY;
        }
      }
      const coarse = Math.floor(by) * cW + wrap(Math.floor(bx), cW);
      if (isLand[coarse]) return false;
      // 格心间的局部岛岸也用与地图相同的零等值线筛查。
      if (K.distLand[coarse] <= 2 * K.cellKm) {
        for (let t = 0.25; t <= 1; t += 0.25) {
          if (G.Noise.coastSurface(P.elev, P.W, P.H, x0 + dx * t, y0 + dy * t, true) >= 0) return false;
        }
      }
      return true;
    }

    function sample(x, y, out) {
      if (y < 0.5 || y >= cH - 0.5 || isLand[Math.floor(y) * cW + wrap(Math.floor(x), cW)]) return false;
      const col = Math.floor(x - 0.5), row = Math.floor(y - 0.5);
      const tx = x - 0.5 - col, ty = y - 0.5 - row, left = wrap(col, cW), right = (left + 1) % cW;
      let u = 0, v = 0, heat = 0, total = 0;
      for (let k = 0; k < 4; k++) {
        const i = (row + (k >> 1)) * cW + (k & 1 ? right : left);
        if (isLand[i]) continue;
        const weight = (k & 1 ? tx : 1 - tx) * (k & 2 ? ty : 1 - ty);
        total += weight;
        u += curU[i] * weight;
        v += curV[i] * weight;
        heat += anomaly[i] * weight;
      }
      if (total < 0.1) return false;
      const speed = Math.hypot(u, v) / total;
      if (speed < 0.045) return false;
      const east = u * parallelScale[Math.floor(y)], norm = Math.hypot(east, v);
      out[0] = east / norm;
      out[1] = -v / norm;
      out[2] = heat / total;
      out[3] = speed;
      return true;
    }

    const xy = [], heat = [], tiers = [], speeds = [], offsets = [0], lane = [], smooth = [], mains = [];
    const state = new Float64Array(4), mid = new Float64Array(4);
    function storePath(path, tier, side) {
      const shift = Math.floor(path[0][0] / cW) * cW;
      let speed = 0;
      for (const [x, y, t, flow] of path) {
        xy.push((x - shift) * f, y * f);
        heat.push(t);
        smooth.push(K.distLand[Math.floor(y) * cW + wrap(Math.floor(x), cW)] > 2 * K.cellKm ? 1 : 0);
        speed += flow;
      }
      offsets.push(heat.length);
      tiers.push(tier);
      speeds.push(speed / path.length);
      lane.push(side);
    }
    // 从主流两侧的独立海格出发，按相同的速度场积分。遇海岸、汇合或分流即结束伴线。
    function companion(path, pivot, side, separation) {
      const before = path[pivot - 1], center = path[pivot], after = path[pivot + 1];
      const dx = after[0] - before[0], dy = after[1] - before[1], norm = Math.hypot(dx, dy);
      if (norm < 0.001) return null;
      const x0 = center[0] - side * separation * dy / norm, y0 = center[1] + side * separation * dx / norm;
      if (!seaSegment(center[0], center[1], x0, y0) || !sample(x0, y0, state)) return null;
      const seed = [x0, y0, state[2], state[3]];
      function follow(sign) {
        const points = [];
        let x = x0, y = y0;
        for (let j = pivot + sign; j >= 0 && j < path.length; j += sign) {
          const prev = path[j - sign], target = path[j];
          const sx = target[0] - prev[0], sy = target[1] - prev[1], dt = sign * Math.hypot(sx, sy);
          if (!sample(x, y, state) || !sample(x + state[0] * dt * 0.5, y + state[1] * dt * 0.5, mid)) break;
          const nx = x + mid[0] * dt, ny = y + mid[1] * dt;
          const across = ((ny - target[1]) * sx - (nx - target[0]) * sy) / dt;
          if (across * side < separation * 0.20 || Math.hypot(nx - target[0], ny - target[1]) > separation * 3 ||
              !seaSegment(x, y, nx, ny) || !sample(nx, ny, state)) break;
          points.push([nx, ny, state[2], state[3]]);
          x = nx; y = ny;
        }
        return points;
      }
      const result = follow(-1).reverse().concat([seed], follow(1));
      return result.length >= 7 && result.length >= path.length * 0.22 ? result : null;
    }
    // 先布置跨洋主流，再插入区域支束；放大仅切换级别，不重新追踪流线。
    for (let tier = 0; tier < 3; tier++) {
      const gap = cW / [31, 58, 95][tier];
      const cols = Math.ceil(cW / (gap / 2.5)), step = cW / cols, rows = Math.ceil(cH / step);
      const occupied = new Uint8Array(cols * rows);
      function mark(x, y) {
        const col = Math.floor(x / step), row = Math.floor(y / step);
        for (let dy = -2; dy <= 2; dy++) {
          const r = row + dy;
          if (r < 0 || r >= rows) continue;
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dy * dy <= 5) occupied[r * cols + wrap(col + dx, cols)] = 1;
          }
        }
      }
      const nearLine = (x, y) => occupied[Math.floor(y / step) * cols + wrap(Math.floor(x / step), cols)];
      for (let j = 0; j < xy.length; j += 2) mark(xy[j] / f, xy[j + 1] / f);
      const seeds = [], pitch = Math.max(2, Math.round(gap * 0.86));
      const stride = Math.max(1, Math.floor(pitch / 5));
      for (let y0 = 1; y0 < cH - 1; y0 += pitch) {
        for (let x0 = 0; x0 < cW; x0 += pitch) {
          let best = -1, bestScore = 0;
          for (let y = y0; y < Math.min(cH - 1, y0 + pitch); y += stride) {
            for (let x = x0; x < Math.min(cW, x0 + pitch); x += stride) {
              const i = y * cW + x;
              if (isLand[i] || nearLine(x + 0.5, y + 0.5)) continue;
              const speed = Math.hypot(curU[i], curV[i]);
              if (speed < 0.065) continue;
              const variety = ((Math.imul(i + 317, 1103515245) >>> 19) & 255) / 255;
              const score = (speed + 0.40 * Math.abs(anomaly[i])) * (0.88 + 0.12 * variety);
              if (score > bestScore) { bestScore = score; best = i; }
            }
          }
          if (best >= 0) seeds.push({ x: best % cW + 0.5, y: Math.floor(best / cW) + 0.5, score: bestScore });
        }
      }
      seeds.sort((a, b) => b.score - a.score);
      const maxSteps = Math.ceil(cW * [0.235, 0.16, 0.10][tier] / increment);
      const minSteps = Math.max(4, Math.ceil(cW * [0.052, 0.039, 0.026][tier] / increment));
      function trace(seed, sign) {
        const points = [];
        let x = seed.x, y = seed.y;
        for (let k = 0; k < maxSteps; k++) {
          if (!sample(x, y, state)) break;
          const dt = sign * increment;
          if (!sample(x + state[0] * dt / 2, y + state[1] * dt / 2, mid)) break;
          const nx = x + mid[0] * dt, ny = y + mid[1] * dt;
          if (!seaSegment(x, y, nx, ny) || nearLine(nx, ny) || !sample(nx, ny, state)) break;
          if (mid[0] * state[0] + mid[1] * state[1] < 0.3) break;
          points.push([nx, ny, state[2], state[3]]);
          x = nx;
          y = ny;
          if (k > 9 && Math.hypot(x - seed.x, y - seed.y) < increment) {
            points.closed = true;
            break;
          }
        }
        return points;
      }
      let accepted = 0;
      for (const seed of seeds) {
        if (nearLine(seed.x, seed.y) || !sample(seed.x, seed.y, state)) continue;
        const start = [seed.x, seed.y, state[2], state[3]];
        const upper = trace(seed, -1), lower = upper.closed ? [] : trace(seed, 1);
        if (lower.closed) upper.length = 0;
        if (upper.length + lower.length < minSteps) continue;
        const path = upper.reverse().concat([start], lower);
        storePath(path, tier, 0);
        for (const [x, y] of path) mark(x, y);
        if (tier < 2 && path.length >= 14) mains.push({ path, tier });
        if (++accepted >= [58, 88, 128][tier]) break;
      }
    }
    for (const { path, tier } of mains) {
      const margin = Math.max(2, Math.floor(path.length * 0.19));
      let pivot = margin, best = -1;
      for (let j = margin; j < path.length - margin; j++) {
        const score = Math.abs(path[j][2]) * path[j][3];
        if (score > best) { best = score; pivot = j; }
      }
      if (Math.abs(path[pivot][2]) < 0.35) continue;
      const separation = cW / (tier === 0 ? 248 : 380);
      for (const side of [-1, 1]) {
        const strand = companion(path, pivot, side, separation);
        if (strand) storePath(strand, tier, Math.abs(side));
      }
    }
    return { xy: Float32Array.from(xy), offsets: Uint32Array.from(offsets),
      tier: Uint8Array.from(tiers), lane: Uint8Array.from(lane), smooth: Uint8Array.from(smooth),
      anomaly: Float32Array.from(heat), speed: Float32Array.from(speeds) };
  }
    function weatherVectors(K, P, Hy) {
      const { cW, cH } = K, f = P.W / cW;
      const winds = K.U.map((U, s) => { const a = []; for (let y = 3; y < cH; y += 7)
          for (let x = 3; x < cW; x += 7) {
              const i = y * cW + x;
              a.push((x + 0.5) * f, (y + 0.5) * f, U[i], K.V[s][i]);
          } return Float32Array.from(a); });
      return { weatherGridWidth: cW, winds, currents: oceanCurrentLines(K, P, Hy) };
    }
    function pressureOverlays(K, W, D, push) {
        const { cW, cH } = K, f = W / cW;
        D.isobars = [];
        K.Pr.forEach((Pp, si) => {
            push(() => {
                const sm = G.Climate.blur(Pp, cW, cH, 3, 2);
                const lv = [];
                for (let p = 984; p <= 1036; p += 4)
                    lv.push(p);
                const lines = contours(sm, cW, cH, lv, f).map(c => ({ level: c.level, pts: c.pts }));
                const ext = [];
                for (let y = 10; y < cH - 10; y += 3)
                    for (let x = 0; x < cW; x += 3) {
                        const v = sm[y * cW + x];
                        let mx = true, mn = true;
                        for (let dy = -12; dy <= 12 && (mx || mn); dy += 3)
                            for (let dx = -12; dx <= 12; dx += 3) {
                                if (!dx && !dy)
                                    continue;
                                const yy = y + dy;
                                if (yy < 0 || yy >= cH)
                                    continue;
                                const w = sm[yy * cW + (x + dx + cW) % cW];
                                if (w >= v)
                                    mx = false;
                                if (w <= v)
                                    mn = false;
                            }
                        if (mx && v > 1016)
                            ext.push((x + 0.5) * f, (y + 0.5) * f, 1, v);
                        if (mn && v < 1006)
                            ext.push((x + 0.5) * f, (y + 0.5) * f, -1, v);
                    }
                D.isobars[si] = { lines, ext: Float32Array.from(ext) };
            });
        });
    }
    function topicZones(P, Cl, Hy, Cv, riverNames, Z, push, geographyOnly = false, cfg = null, soloSoil) {
        const cw = Cv.W, ch = Cv.H, N = cw * ch, FW = P.W, land = Cv.land, ice = Cv.ice;
        const full = (A, none) => { const o = new Int16Array(N); for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
                const v = A[(2 * y) * FW + 2 * x];
                o[y * cw + x] = v === none || !land[y * cw + x] ? -1 : v;
            } return o; };
        const blur = F => blurPopulationGrid(F, cw, ch);
        const binned = (F, th, mask) => { const B = blur(F), o = new Int16Array(N); for (let i = 0; i < N; i++) {
            if (!mask(i)) {
                o[i] = -1;
                continue;
            }
            let c = 0;
            while (c < th.length && B[i] >= th[c])
                c++;
            o[i] = c;
        } return o; };
        const cat = (A) => { const o = new Int16Array(N); for (let i = 0; i < N; i++)
            o[i] = land[i] && A[i] >= 0 ? A[i] : -1; return o; };
        const MIN = Math.max(6, Math.round(N / 90000));
        const dry = i => land[i] && !ice[i]; // 干燥掩码：pop/agri/habit/veg 注记只落在无冰陆地上
        // 每类注记一个任务：与其它覆盖层一起分块推进，避免一次性算完阻塞瓦片渲染
        if (!geographyOnly) {
            push(() => { Z.species = zoneLabels(cat(Cv.species), cw, ch, MIN, 160); });
            push(() => { Z.culture = zoneLabels(cat(Cv.culture), cw, ch, MIN, 160); });
            if (Cv.dejure)
                push(() => { Z.dejure = zoneLabels(cat(Cv.dejure), cw, ch, MIN, 200); });
            if (Cv.dejureRoot)
                push(() => { Z.dejureRoot = zoneLabels(cat(Cv.dejureRoot), cw, ch, MIN, 200); });
            push(() => { Z.language = zoneLabels(cat(Cv.language), cw, ch, MIN, 200); });
            push(() => { Z.religion = zoneLabels(cat(Cv.religion), cw, ch, MIN, 160); });
            push(() => {
                if (G.AdminSys) {
                    const ord = G.AdminSys.ORDER, sysOf = Cv.countries.map(k => ord.indexOf(G.AdminSys.mapClass(k))), o = new Int16Array(N);
                    for (let i = 0; i < N; i++) {
                        const k = Cv.country[i];
                        o[i] = k >= 0 ? sysOf[k] : -1;
                    }
                    Z.system = zoneLabels(o, cw, ch, MIN, 200);
                }
            });
            push(() => { const o = new Int16Array(N); for (let i = 0; i < N; i++) {
                const k = Cv.country[i];
                o[i] = k < 0 ? -1 : Cv.gov[i] >= 171 ? 0 : Cv.gov[i] >= 87 ? 1 : 2;
            } Z.govern = zoneLabels(o, cw, ch, MIN * 2, 160); });
            push(() => {
                const F = Cv.populationDensitySmoothed, thresholds = Cv.stats.populationDensityBreaks;
                const cls = new Int16Array(N);
                for (let i = 0; i < N; i++) {
                    if (!dry(i) || !(Cv.popDensity[i] > 0)) {
                        cls[i] = -1;
                        continue;
                    }
                    if (Cv.stats.populationDensityUniform) {
                        cls[i] = 2;
                        continue;
                    }
                    let c = 0;
                    while (c < thresholds.length && (c === 0 ? F[i] > thresholds[c] : F[i] >= thresholds[c]))
                        c++;
                    cls[i] = c;
                }
                Z.pop = zoneLabels(cls, cw, ch, MIN * 2, 160);
            });
        }
        push(() => { Z.agri = zoneLabels(binned(Cv.agri, [0.2, 0.45, 0.7], dry), cw, ch, MIN * 2, 160); });
        push(() => { Z.habit = zoneLabels(binned(Cv.hab, [0.2, 0.45, 0.7], dry), cw, ch, MIN * 2, 160); });
        push(() => { const v = new Float32Array(N); for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++)
                v[y * cw + x] = Cl.veg[(2 * y) * FW + 2 * x] / 255; Z.veg = zoneLabels(binned(v, [0.25, 0.5, 0.75], dry), cw, ch, MIN * 2, 160); });
        push(() => { Z.koppen = zoneLabels(full(Cl.koppen, 255), cw, ch, MIN, 200); });
        push(() => { Z.soil = zoneLabels(full(G.Soil.of({ P, Cl, Hy, cfg, soloSoil }).type, 255), cw, ch, MIN, 200); });
        push(() => { Z.biome = zoneLabels(full(Cl.biome, 255), cw, ch, MIN, 200); });
        push(() => {
            const bas = full(Hy.basinId, 0), named = new Map(), RV = Hy.rivers;
            (riverNames || []).forEach((rn, ri) => {
                const st = RV.stems && rn.stem !== undefined ? RV.stems[rn.stem] : null;
                if (!st)
                    return;
                const r = st.r[0], k = Math.max(RV.offs[r], RV.offs[r + 1] - 3);
                const x = RV.pts[k * 7], y = RV.pts[k * 7 + 1], id = Hy.basinId[Math.min(P.H - 1, y | 0) * FW + ((x | 0) % FW + FW) % FW];
                if (id && !named.has(id))
                    named.set(id, ri);
            });
            for (let i = 0; i < N; i++)
                if (bas[i] >= 0 && !named.has(bas[i]))
                    bas[i] = -1;
            Z.basin = zoneLabels(bas, cw, ch, MIN, 160).map(z => Object.assign(z, { ri: named.get(z.c) }));
        });
    }
    // Hydrology keeps one overlapping flow cell on both sides of a longitude split.
    // Its two independently meandered copies must become one centerline on the map.
    function joinRiverWraps(rivers, wraps, W) {
        if (!wraps.length)
            return rivers;
        const { pts, offs } = rivers, cuts = new Map();
        const cut = r => {
            if (!cuts.has(r))
                cuts.set(r, { first: offs[r], stop: offs[r + 1] });
            return cuts.get(r);
        };
        for (const r of wraps) {
            let a = offs[r + 1] - 1, b = offs[r + 1];
            if (a < offs[r] || b >= offs[r + 2])
                continue;
            const edge = pts[a * 7] > W / 2 ? W : 0, other = W - edge, dir = edge ? 1 : -1;
            // A real lake/sea mouth may have been clipped back before the meridian.
            if (dir * (pts[a * 7] - edge) < 0 || dir * (pts[b * 7] - other) > 0)
                continue;
            while (a >= offs[r] && dir * (pts[a * 7] - edge) >= 0)
                a--;
            while (b < offs[r + 2] && dir * (pts[b * 7] - other) <= 0)
                b++;
            if (a < offs[r] || b >= offs[r + 2])
                continue;
            const left = pts[a * 7] - edge, right = pts[b * 7] - other, t = -left / (right - left);
            const end = new Float32Array(7);
            end[0] = edge;
            for (let c = 1; c < 7; c++)
                end[c] = pts[a * 7 + c] + (pts[b * 7 + c] - pts[a * 7 + c]) * t;
            const start = end.slice();
            start[0] = other;
            const joinCell = rivers.cells[t < 0.5 ? a : b];
            Object.assign(cut(r), { stop: a + 1, end, endCell: joinCell });
            Object.assign(cut(r + 1), { first: b, start, startCell: joinCell });
        }
        if (!cuts.size)
            return rivers;
        const offsets = new Int32Array(offs.length);
        for (let r = 0; r + 1 < offs.length; r++) {
            const s = cuts.get(r);
            offsets[r + 1] = offsets[r] + (s ? s.stop - s.first + Number(!!s.start) + Number(!!s.end) : offs[r + 1] - offs[r]);
        }
        const cells = new Int32Array(offsets[offsets.length - 1]);
        const out = new Float32Array(cells.length * 7);
        for (let r = 0; r + 1 < offs.length; r++) {
            const s = cuts.get(r);
            let i = offsets[r] * 7;
            if (s?.start) {
                out.set(s.start, i);
                cells[i / 7] = s.startCell;
                i += 7;
            }
            out.set(pts.subarray((s?.first ?? offs[r]) * 7, (s?.stop ?? offs[r + 1]) * 7), i);
            cells.set(rivers.cells.subarray(s?.first ?? offs[r], s?.stop ?? offs[r + 1]), i / 7);
            if (s?.end) {
                out.set(s.end, offsets[r + 1] * 7 - 7);
                cells[offsets[r + 1] - 1] = s.endCell;
            }
        }
        return { ...rivers, pts: out, cells, offs: offsets };
    }
    // Every navigable section is a suffix of a physical reach. Only project an
    // exact match, so a new terrain draft cannot reassign an old shipping lane.
    function riverLaneViews(Hy, lines) {
        const result = new Map(), raw = Hy.rivers, view = Hy.riversView;
        if (!view || !Hy.riverWraps.length || !lines.length)
            return result;
        const candidates = new Map(), affected = new Set();
        for (const r of Hy.riverWraps) {
            affected.add(r);
            affected.add(r + 1);
        }
        for (const r of affected) {
            const end = (raw.offs[r + 1] - 1) * 7;
            if (end < raw.offs[r] * 7 || view.offs[r + 1] <= view.offs[r])
                continue;
            const key = raw.pts[end] + ',' + raw.pts[end + 1];
            if (!candidates.has(key))
                candidates.set(key, []);
            candidates.get(key).push(r);
        }
        for (const line of lines) {
            const reaches = candidates.get(line.at(-2) + ',' + line.at(-1));
            if (!reaches)
                continue;
            for (const r of reaches) {
                const head = raw.offs[r + 1] - line.length / 2;
                if (head < raw.offs[r] || !line.every((v, i) => raw.pts[(head + (i >> 1)) * 7 + (i % 2)] === v))
                    continue;
                const first = view.offs[r], stop = view.offs[r + 1], pts = view.pts;
                let next = first, projected = [];
                if (head !== raw.offs[r]) {
                    // A port can start midway along a reach. Keep that precise position
                    // when the duplicate cell at the upstream end has been cut away.
                    let best = Infinity;
                    for (let k = first + 1; k < stop; k++) {
                        const a = (k - 1) * 7, b = k * 7, x = pts[a], y = pts[a + 1], dx = pts[b] - x, dy = pts[b + 1] - y;
                        const t = Math.max(0, Math.min(1, ((line[0] - x) * dx + (line[1] - y) * dy) / (dx * dx + dy * dy || 1)));
                        const px = x + t * dx, py = y + t * dy, d = (line[0] - px) ** 2 + (line[1] - py) ** 2;
                        if (d < best) {
                            best = d;
                            projected = [px, py];
                            next = t === 1 ? k + 1 : k;
                        }
                        if (d === 0)
                            break;
                    }
                }
                for (let k = next; k < stop; k++)
                    projected.push(pts[k * 7], pts[k * 7 + 1]);
                result.set(line, Float32Array.from(projected));
                break;
            }
        }
        return result;
    }
    // Match genuine mouths to the visible sea/lake shore. Physical hydrology
    // and every social calculation retain the original reaches.
    function riversForView(P, Hy) {
        const view = prepareRiverView(P, Hy);
        const edits = Hy.riverWidthsByCell, ownerByCell = Hy.riverEditsByCell, nativeByStart = Hy.nativeRiverWidths;
        if (!ownerByCell.size && !nativeByStart.size) return view;
        const owners = new Uint16Array(view.cells.length);
        const editIds = Array.from(new Set([...ownerByCell.values(), ...Array.from(nativeByStart.values(), reach => reach.id)]));
        const ownerId = new Map(editIds.map((id, i) => [id, i + 1]));
        const widths = edits.size || nativeByStart.size ? new Float32Array(view.cells.length) : null;
        const tiers = view.tiers.slice();
        const vertexKey = i => G.Hydro.riverVertexKey(view.pts[i * 7], view.pts[i * 7 + 1], P.W);
        for (let r = 0; r < tiers.length; r++) {
            const a = view.offs[r], b = view.offs[r + 1];
            if (b - a < 2) continue;
            const candidate = nativeByStart.get(view.cells[a]);
            const native = candidate && candidate.first === vertexKey(a) ? candidate : null;
            for (let i = a; i < b; i++) {
                const cell = view.cells[i], id = native?.id ?? ownerByCell.get(cell);
                if (id === undefined) continue;
                owners[i] = ownerId.get(id);
                const metres = native ? native.vertices.get(vertexKey(i)) ?? native.byCell.get(cell) :
                    Hy.riverVertexWidths.get(id)?.get(vertexKey(i)) ?? edits.get(cell);
                if (metres === undefined) continue;
                widths[i] = metres;
                // Keep the whole drawn reach visible, including automatic-width stretches.
                if (i + 1 < b) tiers[r] = 0;
            }
        }
        return { ...view, widths, tiers, owners, editIds };
    }
    function prepareRiverView(P, Hy) {
        const R = Hy.rivers, W = P.W, H = P.H;
        if (!Hy.lakeRel)
            return joinRiverWraps(R, Hy.riverWraps, W);
        const seaV = (x, y) => G.Noise.coastSurface(P.elev, W, H, x, y, true), lakeV = (x, y) => G.Noise.coastSurface(Hy.lakeRel, W, H, x, y, true);
        const seaS = (x, y) => G.Noise.coastSurface(P.elev, W, H, x, y), lakeS = (x, y) => G.Noise.surface(Hy.lakeSoft, W, H, x, y);
        const pts = R.pts, offs = R.offs, out = [], cells = [], no = [0];
        // 显示湖面：湖岸零线以内；只在湖附近查（lakeRel 在离湖 6 格外恒为 300）
        const wetL = (x, y) => { const i = Math.min(H - 1, Math.max(0, y | 0)) * W + (((x | 0) % W) + W) % W; return Hy.lakeRel[i] < 300 && lakeV(x, y) <= 0; };
        const nearL = (x, y) => { if (wetL(x, y))
            return true; for (let a = 0; a < 8; a++)
            if (wetL(x + Math.cos(a * Math.PI / 4) * 0.3, y + Math.sin(a * Math.PI / 4) * 0.3))
                return true; return false; };
        // 两点是否在同一片显示湖面里：从起点在半格网格上泛洪（限窗口），碰到终点附近即为同一片
        const sameLake = (ax, ay, bx, by) => {
            const S = 2, Rw = 40, ox = Math.floor(ax * S) - Rw, oy = Math.floor(ay * S) - Rw, n = 2 * Rw + 1, seen = new Uint8Array(n * n), q = [];
            let tx = bx * S - ox;
            tx -= Math.round((tx - Rw) / (W * S)) * W * S;
            const ty = by * S - oy;
            const wetC = (cx, cy) => wetL((ox + cx + 0.5) / S, (oy + cy + 0.5) / S);
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const cx = Rw + dx, cy = Rw + dy;
                    if (!seen[cy * n + cx] && wetC(cx, cy)) {
                        seen[cy * n + cx] = 1;
                        q.push(cx, cy);
                    }
                }
            for (let h = 0; h < q.length && h < 2 * 6000; h += 2) {
                const cx = q[h], cy = q[h + 1];
                if (Math.abs(cx + 0.5 - tx) <= 1.6 && Math.abs(cy + 0.5 - ty) <= 1.6)
                    return true;
                for (let k = 0; k < 8; k++) {
                    const nx = cx + [1, 1, 0, -1, -1, -1, 0, 1][k], ny = cy + [0, 1, 1, 1, 0, -1, -1, -1][k];
                    if (nx < 0 || ny < 0 || nx >= n || ny >= n || seen[ny * n + nx])
                        continue;
                    seen[ny * n + nx] = 1;
                    if (wetC(nx, ny))
                        q.push(nx, ny);
                }
            }
            return false;
        };
        // 不该画的河段：岸上部分不到 0.4 格（湖里冒出的一截），或两端都贴着同一片湖、岸上不足 8 格（出湖又绕回同一片湖的短河）
        const strayInWater = V => {
            let dry = 0, len = 0;
            for (let k = 1; k < V.length; k++) {
                const ax = V[k - 1][0], ay = V[k - 1][1], dx = V[k][0] - ax, dy = V[k][1] - ay, L = Math.hypot(dx, dy), m = Math.max(1, Math.ceil(L / 0.2));
                len += L;
                for (let t = 0; t < m; t++) {
                    const u = (t + 0.5) / m, x = ax + dx * u, y = ay + dy * u;
                    if (!wetL(x, y) && seaV(x, y) > 0)
                        dry += L / m;
                }
            }
            const a = V[0], b = V[V.length - 1], la = nearL(a[0], a[1]), lb = nearL(b[0], b[1]);
            if (dry < 0.4 && dry < 0.5 * len && (la || lb))
                return true;
            return la && lb && dry < 8 && sameLake(a[0], a[1], b[0], b[1]);
        };
        const root = (f, ax, ay, bx, by) => { let a = 0, b = 1; for (let it = 0; it < 24; it++) {
            const m = (a + b) / 2;
            if (f(ax + (bx - ax) * m, ay + (by - ay) * m) > 0)
                a = m;
            else
                b = m;
        } const t = (a + b) / 2; return [ax + (bx - ax) * t, ay + (by - ay) * t]; };
        // 入海河段的最后几格若贴着海岸平行走、或笔直横穿一道尖岖（推演河口沿流向延伸去够格下岸线留下的），
        // 改从第一个“离海更近”的顶点直接顺坡入海：新的最后一段朝最近的海面，且不往回流。
        const nearestSea = (x, y, hx, hy, maxD) => {
            let best = Infinity, hit = null;
            const hl = Math.hypot(hx, hy) || 1;
            for (let a = 0; a < 24; a++) {
                const ca = Math.cos(a * Math.PI / 12), sa = Math.sin(a * Math.PI / 12);
                if ((ca * hx + sa * hy) / hl < -0.2)
                    continue;
                for (let t = 0.05; t <= Math.min(maxD, best); t += 0.05)
                    if (seaV(x + ca * t, y + sa * t) <= 0) {
                        if (t < best) {
                            best = t;
                            hit = root(seaV, x + ca * (t - 0.05), y + sa * (t - 0.05), x + ca * t, y + sa * t);
                        }
                        break;
                    }
            }
            return hit && { d: best, p: hit };
        };
        const mouthShortcut = V => {
            const n = V.length, e = V[n - 1];
            if (Math.abs(seaV(e[0], e[1])) > 3)
                return V; // 不是入海口
            const rest = new Float64Array(n);
            for (let k = n - 2; k >= 0; k--)
                rest[k] = rest[k + 1] + Math.hypot(V[k + 1][0] - V[k][0], V[k + 1][1] - V[k][1]);
            for (let k = 1; k < n - 1; k++) {
                if (rest[k] > 4.5 || rest[k] < 0.7)
                    continue;
                const x = V[k][0], y = V[k][1];
                if (seaV(x, y) > 70)
                    continue; // 离岸尚远
                const s = nearestSea(x, y, V[k + 1][0] - V[k - 1][0], V[k + 1][1] - V[k - 1][1], Math.min(1.4, rest[k] * 0.5));
                if (!s || s.d + 0.2 > rest[k] * 0.55)
                    continue;
                const last = e.slice();
                last[0] = s.p[0];
                last[1] = s.p[1];
                const out = V.slice(0, k + 1);
                const L = Math.hypot(last[0] - x, last[1] - y), m = Math.max(2, Math.floor(L / 0.2));
                // 新河段：二次贝塞尔，控制点沿原流向前伸——河道从原方向圆滑转向入海口；若弯进水里则退回直线
                const tx = V[k][0] - V[k - 1][0], ty = V[k][1] - V[k - 1][1], tl = Math.hypot(tx, ty) || 1;
                let cx = x + tx / tl * L * 0.4, cy = y + ty / tl * L * 0.4;
                const curve = [];
                for (let pass = 0; pass < 2; pass++) {
                    curve.length = 0;
                    let wet = false;
                    for (let j = 1; j <= m; j++) {
                        const u = j / (m + 1), a0 = (1 - u) * (1 - u), a1 = 2 * u * (1 - u), a2 = u * u, v = last.slice();
                        v[0] = a0 * x + a1 * cx + a2 * last[0];
                        v[1] = a0 * y + a1 * cy + a2 * last[1];
                        if (seaV(v[0], v[1]) <= 0)
                            wet = true;
                        curve.push(v);
                    }
                    if (!wet)
                        break;
                    cx = (x + last[0]) / 2;
                    cy = (y + last[1]) / 2;
                }
                for (const v of curve)
                    out.push(v);
                out.push(last);
                return out;
            }
            return V;
        };
        for (let r = 0; r + 1 < offs.length; r++) {
            let V = [];
            for (let v = offs[r]; v < offs[r + 1]; v++)
                V.push([...pts.subarray(v * 7, v * 7 + 7), R.cells[v]]);
            for (let pass = 0; pass < 2 && V.length >= 2; pass++) {
                if (pass)
                    V.reverse(); // 第二遍处理起点（出湖河段从湖岸起笔）
                const e = V[V.length - 1], x = e[0], y = e[1];
                // 端点已落在显示水面里（海或湖，按显示岸线判断）时一律截回岸上；否则只有推演岸线上的端点才往岸边补齐
                const f = seaV(x, y) <= 0 ? seaV : lakeV(x, y) <= 0 ? lakeV : Math.abs(seaS(x, y)) < 1 ? seaV : Math.abs(lakeS(x, y) - 0.5) < 0.02 ? lakeV : null;
                if (!f)
                    continue;
                if (f(x, y) <= 0) { // 伸进水里：沿河道往回找到最后一个岸上顶点，截在岸线上
                    let j = V.length - 2;
                    while (j >= 0 && f(V[j][0], V[j][1]) <= 0)
                        j--;
                    if (j < 0) {
                        V = [];
                        break;
                    } // 整段都在水面里（湖中冒出的一截河）：不画
                    if (V.length - j > 12)
                        continue;
                    const nx = V[j + 1][0], q = root(f, V[j][0], V[j][1], nx, V[j + 1][1]), last = V[j + 1].slice();
                    last[0] = q[0];
                    last[1] = q[1];
                    V = V.slice(0, j + 1);
                    V.push(last);
                }
                else { // 差一点到岸：沿末段流向延伸（最多 1.2 格），找不到再就近找岸线
                    const pv = V[V.length - 2], dx = x - pv[0], dy = y - pv[1], l = Math.hypot(dx, dy) || 1;
                    let hit = null;
                    for (let t = 0.03; t <= 1.2; t += 0.03) {
                        const qx = x + dx / l * t, qy = y + dy / l * t;
                        if (f(qx, qy) <= 0) {
                            hit = root(f, x + dx / l * (t - 0.03), y + dy / l * (t - 0.03), qx, qy);
                            break;
                        }
                    }
                    if (!hit) {
                        let bd = Infinity;
                        for (let a = 0; a < 16; a++) {
                            const ca = Math.cos(a * Math.PI / 8), sa = Math.sin(a * Math.PI / 8);
                            if (ca * dx + sa * dy < -0.2 * l)
                                continue;
                            for (let t = 0.03; t <= 0.8; t += 0.03)
                                if (f(x + ca * t, y + sa * t) <= 0) {
                                    if (t < bd) {
                                        bd = t;
                                        hit = root(f, x + ca * (t - 0.03), y + sa * (t - 0.03), x + ca * t, y + sa * t);
                                    }
                                    break;
                                }
                        }
                    }
                    if (hit) {
                        const nv = e.slice();
                        nv[0] = hit[0];
                        nv[1] = hit[1];
                        V.push(nv);
                    }
                }
            }
            if (V.length >= 2)
                V.reverse(); // 第二遍把河段反转过一次，恢复为上游 → 下游
            if (V.length >= 3 && !R.fixedMouths?.[r])
                V = mouthShortcut(V);
            if (V.length >= 2 && strayInWater(V))
                V = []; // 河段序号不变（分级、河名按序号取），只是不画
            for (const v of V) {
                for (let c = 0; c < 7; c++) out.push(v[c]);
                cells.push(v[7]);
            }
            no.push(out.length / 7);
        }
        return joinRiverWraps({ ...R, pts: Float32Array.from(out), cells: Int32Array.from(cells), offs: Int32Array.from(no) }, Hy.riverWraps, W);
    }
    const SALT = { t: 0x51ed27, c: 0x2c9277, w: 0x6a09e6, s: 0x3c6ef3, d: 0x1f83d9, h: 0x5be0cd };
    function stageConfig(cfg, k) {
        const roll = cfg.rolls?.[k];
        if (!(roll > 0))
            return cfg;
        const o = { ...cfg, seed: ((cfg.seed | 0) + Math.imul(roll | 0, 0x9e3779b1) + SALT[k]) | 0 };
        if (k === 'c') {
            const r = G.Noise.mulberry32(o.seed ^ 0x7f4a7c15);
            o.tempBias = cfg.tempBias + (r() * 2 - 1) * 1.6;
            o.moisture = cfg.moisture * (0.86 + 0.28 * r());
        }
        return o;
    }
    // The world builder and the editor use the same present-day human geography.
    function simulateHumanHistory(P, Cl, Hy, cfg, progress, creation, M) {
        const scale = creation ? (P.W / 2) / creation.W : 1;
        const sites = rows => rows?.map(c => ({ ...c, x: c.x * scale, y: c.y * scale,
            existing: Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation) }));
        const fixedCities = sites(creation?.cities), preserveCities = sites(creation?.cityAnchors);
        const countryDraft = creation?.layers.country && !creation.layers.province && creation.countries?.length
            ? { countries: creation.countries.map(c => ({ creation: c.id, name: c.name })),
                land: creation.human.land, country: creation.human.layers.country, cities: fixedCities || [] } : null;
        const district = k => {
            if (!creation?.layers[k])
                return null;
            const W = P.W / 2, H = P.H / 2, src = creation.layers[k];
            const layer = creation.W === W && creation.H === H ? src : Int16Array.from({ length: W * H }, (_, i) => src[Math.floor((Math.floor(i / W) + 0.5) * creation.H / H) * creation.W + Math.floor((i % W + 0.5) * creation.W / W)]);
            const rows = creation[G.Creation.TABLE[k]].map(r => r.origin ? { ...r, origin: [r.origin[0] * scale, r.origin[1] * scale] } : r);
            return { rows, layer };
        };
        const culture = district('culture'), language = district('language');
        const { generatedProvinces, ...Cv } = G.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, { M, transportCities: fixedCities, preserveCities, countryDraft,
            draftCultures: culture && { cultures: culture.rows, layer: culture.layer }, siteRegions: { language } });
        if (generatedProvinces) {
            const plan = generatedProvinces;
            const provinces = plan.provinces.map((p, id) => ({ id, name: p.name, country: plan.countries[p.country].creation }));
            creation = { ...creation, provinces, layers: { ...creation.layers, province: plan.province } };
        }
        // 世界创作底稿：玩家确认的人文设定替换人文推演的同名结果，作为历史推演的初始依据（未设置的图层照常自动生成）
        let cfgH = cfg;
        if (creation && G.CreationBridge) {
            progress('人文 · 载入创作设定', 0.958);
            const rep = G.CreationBridge.society({ P, Cl, Hy, Cv, cfg }, creation);
            if (rep.layers.includes('country'))
                cfgH = Object.assign({}, cfg, { countries: Math.max(1, Cv.countries.length) });
        }
        if (Cv.hist && cfg.rolls?.h > 0) {
            const h0 = Cv.hist.seed;
            Cv.hist.seedDawn = (h0 + Math.imul(cfg.rolls?.h | 0, 0x9e3779b1) + SALT.d) | 0;
            Cv.hist.seed = (h0 + Math.imul(cfg.rolls?.h | 0, 0x9e3779b1) + SALT.h) | 0;
        } // 历史重摇：文明兴起的先后与列国兴亡一起换
        // 历史与现在互为因果：从文明之初自由推演到现在，终局写回现在的地图（国家、省份、文化、宗教、国界省界）
        const Hc = G.History.core({ P, Hy, Cl, Cv, M, cfg: cfgH }, progress);
        if (creation && G.CreationBridge) {
            progress('历史 · 对账到玩家确认的现在', 0.975);
            G.CreationBridge.reconcile({ P, Hy, Cl, Cv, M, cfg: cfgH }, Hc, creation);
        }
        progress('历史 · 写入当代疆域与聚落', 0.976);
        // 单图重摇统一在 finish 中执行，先留出可恢复的初始奇观。
        G.HistoryApply.apply({ P, Hy, Cl, Cv, M, cfg: { ...cfgH, soloRolls: {} } }, Hc);
        if (creation && G.CreationBridge)
            G.CreationBridge.afterApply({ P, Hy, Cl, Cv, M, cfg: cfgH }, creation);
        if (G.HistoryDejure && Hc.dejure)
            G.HistoryDejure.present({ Cv }, Hc); // 法理疆域：历史终年的最高法理头衔
        return { Cv, Hc, generatedProvinces };
    }
    function applyEarthPlates(P, survey) {
        if (survey.W !== P.cW || survey.H !== P.cH) throw Error('地球板块与地形网格不一致');
        const plate = survey.mask;
        const xOf = lon => (lon + 180) / 360 * P.W, yOf = lat => (90 - lat) / 180 * P.H;
        P.plate = plate;
        P.plates = survey.plates;
        P.bSegs = survey.segments.map(values => Float32Array.from(values, (value, i) => i % 2 ? yOf(value) : xOf(value)));
        P.bMarks = Float32Array.from(survey.marks, (value, i) => i % 6 === 0 ? xOf(value) : i % 6 === 1 ? yOf(value) : value);
        P.terrainImport.geology = 'surveyed';
        return survey.plates.map(plate => ({ ...plate, x: xOf(plate.lon), y: yOf(plate.lat) }));
    }
    function applyEarthRivers(P, Hy, geo, radius) {
        const { W, H } = P;
        const xOf = lon => (lon + 180) / 360 * W, yOf = lat => (90 - lat) / 180 * H;
        const wrap = x => (x % W + W) % W;
        const cellAt = (x, y) => Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.floor(wrap(x));
        const water = c => Hy.lake[c] ? 2 : P.elev[c] <= 0 ? 1 : 0;
        const nearby = (cell, visit) => {
            const x = cell % W, y = Math.floor(cell / W);
            for (let row = Math.max(0, y - 1); row <= Math.min(H - 1, y + 1); row++)
                for (let dx = -1; dx <= 1; dx++)
                    visit(row * W + wrap(x + dx));
        };
        const outletAt = cell => {
            let best = water(cell);
            if (!best)
                nearby(cell, c => { const v = water(c); if (v && (!best || v < best)) best = v; });
            return best;
        };
        const flowAt = (cell, outlet) => {
            let best = cell;
            nearby(cell, c => {
                if ((water(c) === 0 || water(c) === outlet) && Hy.q[c] > Hy.q[best]) best = c;
            });
            return best;
        };
        const pts = [], cells = [], offs = [0], tiers = [], stems = [], outlets = [], ends = [], mouths = [], names = [];
        const seasonal = Hy.referenceDischarge;
        const cellKm = 2 * Math.PI * radius / W;
        for (const { name, tier, line } of geo.rivers) {
            const end = line.length - 2;
            const first = cellAt(xOf(line[0]), yOf(line[1])), last = cellAt(xOf(line[end]), yOf(line[end + 1]));
            const firstOutlet = outletAt(first), lastOutlet = outletAt(last);
            const qStart = Hy.q[flowAt(first, firstOutlet)], qEnd = Hy.q[flowAt(last, lastOutlet)];
            const gradient = Hy.filled[last] - Hy.filled[first];
            const reverse = firstOutlet !== lastOutlet && (firstOutlet === 1 || lastOutlet === 1)
                ? firstOutlet === 1 : qStart > qEnd * 1.6 || (qEnd <= qStart * 1.6 && gradient > 10);
            const start = reverse ? end : 0, stop = reverse ? 0 : end, step = reverse ? -2 : 2;
            const outlet = reverse ? firstOutlet : lastOutlet;
            let x = xOf(line[start]), y = yOf(line[start + 1]), km = 0, discharge = 0;
            for (let i = start; ; i += step) {
                const xx = xOf(line[i]), yy = yOf(line[i + 1]), dx = (xx - x + 1.5 * W) % W - W / 2;
                km += Math.hypot(dx * Math.cos(line[i + 1] * Math.PI / 180), yy - y) * cellKm;
                x += dx;
                y = Math.max(0, Math.min(H - 0.001, yy));
                const cell = cellAt(x, y), flowCell = flowAt(cell, i === stop ? outlet : 0);
                discharge = Hy.q[flowCell];
                pts.push(x, y, discharge);
                for (let season = 0; season < 4; season++)
                    pts.push(seasonal[season][flowCell]);
                cells.push(cell);
                if (i === stop) break;
            }
            const stem = tiers.length;
            stems.push({ r: [stem], q: discharge, tier, km, mouth: outlet === 1 ? 'ocean' : outlet === 2 ? 'lake' : 'conf' });
            offs.push(cells.length);
            tiers.push(tier);
            ends.push(outlet);
            outlets.push(reverse ? first : last);
            if (outlet === 1) mouths.push(wrap(x), y, discharge);
            if (name) {
                const mid = (Math.floor(end / 4)) * 2;
                names.push({ name, tier, stem, km, x: xOf(line[mid]), y: yOf(line[mid + 1]) });
            }
        }
        Hy.rivers = { pts: Float32Array.from(pts), cells: Int32Array.from(cells), offs: Int32Array.from(offs),
            tiers: Uint8Array.from(tiers), stems, outlets: Int32Array.from(outlets), ends: Uint8Array.from(ends), fixedMouths: null };
        Hy.mouths = mouths;
        Hy.riverWraps = [];
        Hy.referenceDischarge = null;
        return names;
    }
    function labelEarthTerrain(P, geo) {
        return geo.labels.map(l => ({ name: P.newWorld && l.type === 'continent' && (l.name === '北美洲' || l.name === '南美洲') ? l.name + '（新大陆）' : l.name, type: l.type,
            x: (l.lon + 180) * P.W / 360, y: (90 - l.lat) * P.H / 180,
            size: l.level === 0 ? 140 : l.level === 1 ? 60 : 10, referenceLevel: l.level }));
    }
    const magicSeed = cfg => (cfg.seed ^ 0x6d1ae35b ^ Math.imul(cfg.magic.seed, 0x9e3779b1) ^ Math.imul(cfg.rolls?.m || 0, 0x85ebca6b)) | 0;
    // 编辑稿总以未施加魔法的高程为底。再次打开、移动和删除时不重复叠加地貌。
    function prepareMagicTerrain(P,cfg) {
        if (!cfg.magic?.enabled || !cfg.magic.terrain) return;
        const lakes=P.terrainImport?.lakes;
        P.magicBase={elev:P.elev.slice(), lakes:lakes?.slice()};
        if(lakes) P.lakeSeed=lakes.slice();
        if(cfg.magic.places) {
            const keys=G.DataNaturals.ancientKeys;
            const ancient=cfg.magic.places.flatMap(p=>{
                const kind=G.DataNaturals.ancientKinds.find(k=>keys[k]===p.kind);
                return kind ? [{...p,kind}] : [];
            });
            G.AncientPlacement.sculpt(P,cfg,magicSeed(cfg),ancient);
        } else shapeAncientLandforms(P,cfg);
        if(P.ancient && lakes) {
            // 海峡、环海和封闭盆地会改变水域连通性。保留未改动的高山湖。
            const next=G.TerrainImport.editedLakes(P.elev,P.W,P.H,P.magicBase.elev,lakes);
            for(let i=0;i<lakes.length;i++)
                lakes[i]=P.elev[i]>0 ? +(lakes[i] && P.elev[i]===P.magicBase.elev[i]) : +(next[i] || P.lakeSeed[i]);
        }
    }
    function shapeAncientLandforms(P, cfg) {
        const seed = magicSeed(cfg);
        let mode=cfg.magic.ancient;
        if (mode==='rare') {
            const rng=G.Noise.mulberry32(seed ^ 0x3f231ef2);
            if (rng() > .28*cfg.magic.intensity) return;
            mode=rng()<.5 ? 'tree' : 'ring';
        }
        if(mode==='none')return;
        const mixed=mode==='mixed', multi=mixed || mode==='custom';
        const kinds=mixed ? G.DataNaturals.ancientKinds.slice() :
            mode==='custom' ? G.DataNaturals.ancientKinds.filter(k=>cfg.magic.ancientKinds.includes(k)) :
            mode==='both' ? ['ring','tree'] : [mode];
        const features={}, footprints=[];
        let target=kinds.length;
        const step=2*Math.PI/P.W;
        if (mixed) {
            const rng=G.Noise.mulberry32(seed ^ 0x2eb8022d);
            // 按纬圈真实面积计陆地。一处山环连同外围缓冲区约需两倍环内面积。
            let dry=0;
            for (let y=0;y<P.H;y++) {
                let n=0;
                for(let x=0;x<P.W;x++) if(P.elev[y*P.W+x]>0) n++;
                dry+=n*(Math.cos(y*step)-Math.cos((y+1)*step))*step;
            }
            const arc=Math.min(.047*2*Math.PI,1300/cfg.radius);
            const room=Math.floor(dry/(4*Math.PI*(1-Math.cos(arc))));
            target=cfg.magic.ancientCount || Math.min(2+Math.floor(rng()*3),Math.max(2,room));
            for(let i=kinds.length-1;i>0;i--) {
                const j=Math.floor(rng()*(i+1));
                [kinds[i],kinds[j]]=[kinds[j],kinds[i]];
            }
        }
        const selected=[];
        for (const kind of kinds) {
            selected.push(kind);
            const sea=kind==='ring' || kind==='basin';
            // 按整个塑形范围避让，留出海峡和板根的余量。球面距离自动跨越经线。
            const reach=r=>((kind==='tree'?2.45:sea?1.9:1.65)*r+2)*step;
            const free=multi && footprints.length ? (x,y,r)=>{
                const lat=Math.PI/2-(y+.5)*step, cos=Math.cos(lat);
                for(const other of footprints) {
                    const gap=reach(r)+other.arc;
                    const h=Math.sin((lat-other.lat)/2)**2+cos*other.cos*Math.sin((x-other.x)*step/2)**2;
                    if(h<Math.sin(gap/2)**2) return false;
                }
                return true;
            } : null;
            const input=multi ? {...cfg,magic:{...cfg.magic,ancient:kind}} : cfg;
            let shape;
            if (kind==='tree') shape=G.WorldTree.build(P,input,seed^0x4b916b6f,features.ring,free);
            else if (sea) shape=G.AncientSea.build(P,input,seed^(multi && kind==='basin'?0x37ebf721:0x3e4862ab),free);
            else if (kind==='rift' || kind==='shatter') shape=G.AncientFault.build(P,input,seed^(multi && kind==='shatter'?0x1ba97285:0x21c52613),free);
            else shape=G.AncientUplands.build(P,input,seed^Math.imul(0x9e3779b1,G.DataNaturals.ancientKinds.indexOf(kind)+1),free,target);
            if (!shape) continue;
            features[kind]=shape;
            const lat=Math.PI/2-((shape.centerY??shape.y)+.5)*step;
            footprints.push({x:shape.centerX??shape.x,lat,cos:Math.cos(lat),arc:reach(shape.radius)});
            if(footprints.length===target) break;
        }
        if(footprints.length) P.ancient=features;
        P.ancientSelection=mixed && footprints.length===target ? Object.keys(features) : selected;
        P.ancientTarget=target;
    }
    const deepLayers=new Map();
    function deepLayer(kind) {
        if (!['cave','seabed'].includes(kind) || !world?.cfg.magic?.enabled || !world.cfg.magic[kind])
            throw Error('这个世界未开启该层文明');
        if (!G.DeepAtlas) importScripts('deep-atlas.js?build='+RESOURCE_BUILD);
        if (!deepLayers.has(kind)) deepLayers.set(kind,G.DeepAtlas.build(world,kind));
        return deepLayers.get(kind);
    }
    function addMagic(w, progress) {
        const { magic } = w.cfg;
        if (!magic?.enabled) return;
        progress('地理 · 推演魔法之风与灵脉', 0.861);
        w.M = G.MagicField.build(w, magic, magicSeed(w.cfg));
    }
    // 先用自然水系选址。程序地形只塑形一次，手绘河流在最终地形上汇流。
    function naturalWorld(P, cfg, progress, earthReference, procedural) {
        const climate = stageConfig(cfg,'c'), hydro = stageConfig(cfg,'t');
        const sculpt = procedural && cfg.magic?.enabled && cfg.magic.terrain;
        const K = G.Climate.simulate(P, climate, progress);
        const Cl = G.Climate.derive(P, K, climate, progress);
        const Hy = G.Hydro.simulate(P, Cl, sculpt && hydro.riverEdits?.length ? { ...hydro, riverEdits: null } : hydro, progress);
        const riverNames = earthReference && applyEarthRivers(P, Hy, earthReference.geo, cfg.radius);
        const fields = { P, K, Cl, Hy, cfg };
        addMagic(fields, progress);
        if (sculpt && fields.M?.surface) {
            progress('地理 · 塑造魔法地貌与海底', .862);
            G.MagicRelief.sculpt(P,fields.M);
            // 塑形后山脊、海岸、雨影与热输送都要重新求解。局地魔法偏差只施加一次。
            fields.K = G.Climate.simulate(P, climate, (s, f) => progress(s, .862 + (f - .55) * .01));
            G.MagicRelief.climate(fields.M,fields.K);
            fields.M.shaped = true;
            fields.Cl = G.Climate.derive(P,fields.K,climate, (s,f)=>progress(s,.864+(f-.76)*.025));
            fields.Hy = G.Hydro.simulate(P,fields.Cl,hydro, (s,f)=>progress(s,.865+(f-.8)*.025));
            G.MagicField.reconcile(fields.M,fields);
            G.MagicRelief.vegetation(fields.M,fields.Cl);
        }
        return { fields, riverNames };
    }
    // 编辑副本只裁剪受新水陆边界影响的地貌，不能在已塑形的山脊上二次选址。
    function editedMagic(fields, M) {
        if (!M?.surface) {
            fields.M = M;
            return;
        }
        const copy = { ...M, sites: structuredClone(M.sites), regions: M.regions.slice(),
            surface: { zone: M.surface.zone.slice(), strength: M.surface.strength.slice() } };
        fields.M = G.MagicField.reconcile(copy,fields);
        if (copy.shaped) G.MagicRelief.vegetation(copy,fields.Cl);
    }
    // 没有选到地表居民时仍生成真实地形、河网和自然胜景。深层各自在首次查看时建城。
    function emptySurface(P,Hy,cfg) {
        const {W,H}=P, absent=new Int16Array(W*H).fill(-1);
        const land=Uint8Array.from(P.elev,(z,i)=>z>0&&!Hy.lake[i]);
        const layers=Object.fromEntries(['country','province','language','religion','culture'].map(k=>[k,absent]));
        return {name:cfg.worldName||'无居民地表',human:{W,H,land,layers},countries:[],provinces:[],cultures:[],
            languages:[],religions:[],cities:[],roads:[],waterways:[]};
    }
    function generate(cfg, post, terrainRaster, creation, current, creationFull, earthReference, checkpoint) {
        const t0 = Date.now();
        G.Noise.setCoastVersion(earthReference || cfg.terrainInput ? 1 : cfg.terrainV); // 海岸规则随世界版本：模拟（河口、港口、城址）与显示共用；作者画定的海岸不加扭曲
        editorNature = null;
        boundNature = null;
        STRIP_JOBS.clear(); // 新世界作废所有在途条带
        // Stage codes also serve single-stage editor tools. Weight them for a complete world here.
        const milestones = [[0, 0], [0.865, 0.15], [0.955, 0.26], [0.968, 0.36], [0.971, 0.85], [0.972, 0.88], [0.976, 0.96], [1, 1]];
        const progress = (stage, f) => {
            let i = 1;
            while (i < milestones.length - 1 && f > milestones[i][0])
                i++;
            const [begin, a] = milestones[i - 1], [end, b] = milestones[i];
            post({ type: 'progress', stage, f: a + (b - a) * (f - begin) / (end - begin) });
        };
        // 专题图单独重摇：各推演阶段可用独立的种子偏移（rolls），上游阶段不变，下游随之重算
        const cfgAt = k => stageConfig(cfg, k);
        const authored = !earthReference && creation?.buildMode === 'authored';
        const vacant=!authored&&!G.HumanRules.species(cfg).length;
        if(vacant)checkpoint=null;
        if (authored || vacant)
            cfg = { ...cfg, authoredPresent: true };
        let P = earthReference ? G.TerrainImport.build(cfgAt('t'), { ...earthReference, surveyed: true }, progress)
            : G.Planet.build(cfgAt('t'), progress, terrainRaster);
        const fixedPlates = earthReference && applyEarthPlates(P, earthReference.plate);
        const cached = checkpoint?.base;
        if (cached) {
            const h = cached.Cv.hist;
            h.gdist = G.Society.gridDistance(h.W);
            if (cached.historyCv?.hist) cached.historyCv.hist.gdist = h.gdist;
            cached.Hc.R.Heap = G.HistoryRegions.Heap;
            cached.Hc.D.titlesOf = G.HistoryDawn.titlesOf;
            cached.Hc.D.stageNamesOf = G.HistoryDawn.stageNamesFor(cached.Hc.D.civType, h.civLib);
            for (const field of [cached.Hy.lakeSoft, cached.Hy.lakeView, cached.Hy.dispElev])
                if (field) G.Noise.bindTerrain(field, P.terrainImport);
            if (cached.Hy.lakeRel) G.Hydro.bindLakeGeometry(cached.Hy.lakeRel);
            const merged = { ...cached, P, cfg: { ...cfg, soloRolls: {} }, fromEarthCache: true };
            // 地球缓存命中后补算自然胜景、重大工程或按当前奇观参数重算奇观
            if (G.HistoryApply && merged.Hc && (!merged.Cv.wonders || !merged.Cv.naturals || !merged.Cv.works)) {
                G.HistoryApply.buildPoiLayers(merged, merged.Hc, 0);
            } else if (G.HistoryApply && merged.Hc) {
                G.HistoryApply.rebuildWondersOnly(merged, merged.Hc, 0);
            }
            merged.cfg = cfg;
            finish(merged);
            return;
        }
        let terrainBase = null;
        if (authored) {
            const mask = creationFull?.human?.land, lakes = P.terrainImport?.lakes;
            if (!lakes || mask?.length !== P.elev.length)
                throw Error('按当前编辑生成需要完整的地形和水陆底稿');
            // A saved mountain lake can have a positive bed elevation.
            for (let i = 0; i < lakes.length; i++)
                if (P.elev[i] > 0 && !mask[i])
                    lakes[i] = 1;
        }
        // 地球实测底图和只读导入图保留海岸。空白创作与世界编辑采用同一套塑形。
        const sculptable = !earthReference && (!terrainRaster || cfg.creationTerrain);
        if (sculptable) prepareMagicTerrain(P,cfg);
        if (creation) {
            // 预览只取已完成的地形，不携带上一版的河流、人文或标注。
            const w = Math.min(1024, P.W), h = Math.round(w * P.H / P.W), pixels = new Uint8ClampedArray(w * h * 4);
            for (let y = 0; y < h; y++)
                for (let x = 0; x < w; x++) {
                    const px = Math.floor((x + 0.5) * P.W / w), py = Math.floor((y + 0.5) * P.H / h), i = py * P.W + px;
                    const e = P.elev[i], dx = P.elev[py * P.W + (px + 1) % P.W] - P.elev[py * P.W + (px + P.W - 1) % P.W];
                    const dy = P.elev[Math.min(P.H - 1, py + 1) * P.W + px] - P.elev[Math.max(0, py - 1) * P.W + px];
                    const shade = Math.max(-22, Math.min(22, (-dx - dy) / 90));
                    let c;
                    if (e <= 0) {
                        const t = Math.min(1, -e / 6000);
                        c = [161 - 75 * t, 205 - 80 * t, 223 - 61 * t];
                    }
                    else if (e < 1200) {
                        const t = e / 1200;
                        c = [177 + 35 * t, 205 - 25 * t, 133 - 27 * t];
                    }
                    else if (e < 3500) {
                        const t = (e - 1200) / 2300;
                        c = [212 - 64 * t, 180 - 76 * t, 106 - 45 * t];
                    }
                    else {
                        const t = Math.min(1, (e - 3500) / 2500);
                        c = [148 + 94 * t, 104 + 136 * t, 61 + 172 * t];
                    }
                    const o = (y * w + x) * 4;
                    pixels[o] = c[0] + shade;
                    pixels[o + 1] = c[1] + shade;
                    pixels[o + 2] = c[2] + shade;
                    pixels[o + 3] = 255;
                }
            post({ type: 'terrainPreview', width: w, height: h, pixels }, [pixels.buffer]);
        }
        let { fields: nextWorld, riverNames } = naturalWorld(P,cfg,progress,earthReference,sculptable);
        // 编辑稿只覆盖物理高程，纯人文草稿不影响原生地形。
        if (!earthReference && !authored && creation?.overlayTerrain && creationFull?.currentElevation) {
            progress('地形 · 载入编辑后的地势', 0.9);
            terrainBase = { P, K: nextWorld.K, Hy: nextWorld.Hy, M: nextWorld.M };
            nextWorld = editorNatureFields({ cfg, physicalElev: creationFull.currentElevation, outlineLakes: creationFull.outlineLakes,
                baseWorld: terrainBase }, progress);
            P = nextWorld.P;
        }
        let { K, Cl, Hy } = nextWorld, provincePlan;
        // 工程选址与导航必须使用和地图完全相同的河段编号、顶点序列。
        Hy.riversView = earthReference ? Hy.rivers : riversForView(P, Hy);
        if (terrainBase)
            nextWorld.terrainBase = terrainBase;
        if (authored || vacant) {
            progress(vacant?'地图 · 记录无人地表':'地图 · 载入当前编辑', 0.976);
            const geography = G.Society.run(P, Cl, Hy, cfgAt('s'), progress, { M: nextWorld.M, geographyOnly: true, authored: true });
            if (authored && P.magicBase) {
                const {land,layers}=creationFull.human;
                for(let i=0;i<land.length;i++) {
                    land[i]=+(P.elev[i]>0 && !Hy.lake[i]);
                    if(!land[i]) for(const key of G.Creation.LABELS) layers[key][i]=-1;
                }
            }
            nextWorld = G.CreationCurrent.fromDraft(nextWorld, vacant?emptySurface(P,Hy,cfg):creationFull, geography);
            if (vacant && earthReference)Object.assign(nextWorld.Cv,{plates:fixedPlates,labels:labelEarthTerrain(P,earthReference.geo),riverNames});
            refreshAuthored(nextWorld);
        }
        else {
            const { Cv, Hc, generatedProvinces } = simulateHumanHistory(P, Cl, Hy, cfg, progress, creation, nextWorld.M);
            if (!creation || (!Object.keys(creation.layers || {}).length && !creation.cities && !creation.cityAnchors && !creation.roads && !creation.waterways)) {
                generatedSocieties.set(P, { Cl, Hy, key: humanConfigKey(cfg), Cv });
            }
            if (earthReference) {
                Cv.plates = fixedPlates;
                Cv.labels = labelEarthTerrain(P, earthReference.geo);
                Cv.riverNames = riverNames;
            }
            populationDensityScale(Cv);
            nextWorld = { ...nextWorld, Cv, Hc };
            provincePlan = generatedProvinces;
        }
        Cl.Ts = null;
        Cl.Ps = null; // 释放全分辨率四季场
        nextWorld.generationMs = Date.now() - t0;
        if (!authored && !vacant && creation && creationFull)
            nextWorld = G.CreationFinalize.apply(nextWorld, creation, creationFull, !!creation.recomputeAutoHuman, provincePlan);
        if (checkpoint) {
            progress('地球 · 保存本机推演结果', 0.985);
            return G.EarthCache.save(checkpoint.key, nextWorld).then(() => finish(nextWorld), error => {
                nextWorld.cacheWarning = error.message || String(error);
                finish(nextWorld);
            });
        }
        finish(nextWorld);
        function finish(nextWorld) {
            if (current)
                nextWorld = prepareCurrentWorld(nextWorld, current, progress);
            else if (!authored && !vacant && creation && creationFull)
                refreshCurrentTopics(nextWorld);
            applySoloRolls(nextWorld, progress);
            progress('地图 · 准备图层与渲染', 0.99);
            publishWorld(nextWorld, post, 'ready');
        }
    }
    // ---------- 仅重摇本图：只换这一张图自己的随机，其余专题图、国家、城市与标注原样保留；可回到上一版 ----------
    // 只开放给能单独成立的图：板块、气候类各图、人口/种族/文明/语言/宗教分布、省份划分。
    // 地形与水系是整颗星球的底座；国家疆域、实际治理、行政制度、法理疆域与遗迹是同一部列国历史的结果——它们只能连同相关图一起重摇。
    const SOLO_ORDER = ['plates', 'koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent', 'pop', 'species', 'culture', 'language', 'religion', 'province', 'poi'];
    function soloSeedFor(seed, topic, count) {
        let h = ((seed | 0) ^ Math.imul(count | 0, 0x9e3779b1) ^ 0x517cc1b7) | 0;
        for (let i = 0; i < topic.length; i++)
            h = Math.imul(h ^ topic.charCodeAt(i), 0x27d4eb2d) | 0;
        return (h ^ (h >>> 15)) | 0;
    }
    function soloFields(w, topic) {
        const { P, K, Cl, Cv } = w;
        switch (topic) {
            case 'plates': return [[P, ['plate', 'crust', 'plates', 'bSegs', 'bMarks']], [Cv, ['plates']]];
            case 'koppen': return [[Cl, ['koppen']]];
            case 'biome': return [[Cl, ['biome']]];
            case 'veg': return [[Cl, ['veg']]];
            case 'soil': return [[w, ['soloSoil']]];
            case 'agri': return [[Cv, ['agri']]];
            case 'habit': return [[Cv, ['hab']]];
            case 'sprecip': return [[K, ['Ps']]];
            case 'stemp': return [[K, ['T0']]];
            case 'smonsoon': return [[K, ['monsoon', 'U', 'V']]];
            case 'scurrent': return [[K, ['coastalAnomaly', 'curU', 'curV']]];
            case 'pop': return [[Cv, ['popDensity', 'populationDensitySmoothed']], [Cv.stats, ['populationDensityMean', 'populationDensityUniform', 'populationDensityBreaks', 'populationDensityHigh']]];
            case 'species': return [[Cv, ['species', 'speciesF']]];
            case 'culture':
            case 'language':
            case 'religion': return [[w, [topic + 'Theme']]];
            case 'province': return [[Cv, ['province', 'provinceF', 'provinces', 'cities', 'gov', 'govDays', 'recalculatedProvinces']], [Cv.stats, ['provinces']]];
            case 'poi':
            case 'heritage': return [[Cv, ['wonders', 'wonderLists', 'wonderEvents', 'works', 'heritage']]];
        }
        throw Error('「' + topic + '」不能单独重摇');
    }
    // 第一次单独重摇某张图时记下原图（推演出的初始版），之后每一版都从原图出发，回到初始版就是放回原图
    function saveSoloBackup(w, topic) {
        const backup = w._soloBackup || (w._soloBackup = {});
        if (!backup[topic])
            backup[topic] = soloFields(w, topic).map(([o, keys]) => keys.map(k => o[k]));
    }
    function restoreSoloBackup(w, topic) {
        const b = w._soloBackup && w._soloBackup[topic];
        if (b)
            soloFields(w, topic).forEach(([o, keys], i) => keys.forEach((k, j) => { o[k] = b[i][j]; }));
    }
    function applySoloTopic(w, topic, count, progress) {
        if (w.cfg.earthReference && topic === 'plates') throw Error('地球板块来自固定的实测底图');
        saveSoloBackup(w, topic);
        restoreSoloBackup(w, topic);
        // 回到初始版本同样换了一批事件。下次打开时与当前地图一起重新整理编年。
        if (topic === 'poi' || topic === 'heritage') {
            w.history = null;
            if (w.historySource) w.historySource.history = null;
        }
        if (!(count > 0))
            return;
        const { P, K, Cl, Hy, Cv, cfg } = w;
        const sSeed = soloSeedFor(cfg.seed, topic, count);
        const rnd = G.Noise.mulberry32(sSeed);
        const landMask = () => Uint8Array.from(P.elev, (z, i) => +(z > 0 && !Hy.lake[i]));
        const report = (s, f) => progress && progress(s, f);
        const phase = title => (stage, fraction) => report(title, typeof stage === 'number' ? stage : fraction);
        if (topic === 'plates') {
            const tec = G.Planet.hypotheticalTectonics({ ...cfg, seed: sSeed }, P.elev, phase('板块 · 重摇本图'));
            P.plate = tec.plate;
            P.crust = tec.crust;
            P.plates = tec.plates;
            P.bSegs = tec.bSegs;
            P.bMarks = tec.bMarks;
            const libs = G.NameGen ? G.NameGen.libraries(cfg) : (G.CULTURE_LIBRARIES || []);
            const used = new Set();
            const drawName = G.NameGen?.drawer ? G.NameGen.drawer(used, rnd) : null;
            Cv.plates = tec.plates.map(p => {
                const x = (p.lon + 180) / 360 * P.W, y = (90 - p.lat) / 180 * P.H;
                const lib = libs.length ? libs[Math.abs((p.id + count * 7) % libs.length)] : null;
                const base = drawName && lib ? drawName(lib, 'regions') : `第${p.id + 1}`;
                const desc = !p.continental ? (p.area > 0.06 * 4 * Math.PI ? '大洋' : '海') : '陆';
                return { name: String(base).replace(/(地区|平原|高原)$/, '') + desc + '板块', x, y, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental, area: p.area };
            });
            return;
        }
        if (['koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent'].includes(topic)) {
            const r = G.Noise.mulberry32(sSeed ^ 0x7f4a7c15);
            const cCfg = { ...cfg, seed: sSeed, tempBias: cfg.tempBias + (r() * 2 - 1) * 1.6, moisture: cfg.moisture * (0.86 + 0.28 * r()) }; // 与「气候」整组重摇同样的幅度
            const K2 = G.Climate.simulate(P, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) G.MagicRelief.climate(w.M,K2);
            const Cl2 = G.Climate.derive(P, K2, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) G.MagicRelief.vegetation(w.M,Cl2);
            if (topic === 'koppen')
                Cl.koppen = Cl2.koppen;
            else if (topic === 'biome')
                Cl.biome = Cl2.biome;
            else if (topic === 'veg')
                Cl.veg = Cl2.veg;
            else if (topic === 'soil')
                w.soloSoil = G.Soil.of({ P, Cl: Cl2, Hy, cfg: cCfg });
            else if (topic === 'agri') {
                const g2 = G.Society.run(P, Cl2, Hy, cCfg, phase('农业 · 重摇本图'), { M: w.M, geographyOnly: true });
                Cv.agri = g2.agri;
            }
            else if (topic === 'habit') {
                const g2 = G.Society.run(P, Cl2, Hy, cCfg, phase('宜居度 · 重摇本图'), { M: w.M, geographyOnly: true });
                Cv.hab = g2.hab;
            }
            else if (topic === 'sprecip')
                K.Ps = K2.Ps;
            else if (topic === 'stemp')
                K.T0 = K2.T0;
            else if (topic === 'smonsoon') {
                K.monsoon = K2.monsoon;
                K.U = K2.U;
                K.V = K2.V;
            }
            else if (topic === 'scurrent') {
                K.coastalAnomaly = K2.coastalAnomaly;
                K.curU = K2.curU;
                K.curV = K2.curV;
            }
            return;
        }
        if (topic === 'culture' || topic === 'language' || topic === 'religion') {
            const res = G.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('人文 · 重摇本图'), { M:w.M, theme: topic });
            const proj = G.Borders.projectLayers(res, landMask(), P.W, [topic]);
            // 单图假设只供地图消费。城市、国家及历史记录继续引用本世界的字典。
            const theme = w[topic + 'Theme'] = { [topic]: res[topic], [topic + 'F']: proj[topic], [topic + 's']: res[topic + 's'] };
            if (topic === 'culture') theme.civInf = null;
            if (topic === 'language') theme.langInf = null;
            return;
        }
        if (topic === 'species') {
            delete Cv.speciesF;
            const libs = Cv.speciesLibraries || [];
            const W = Cv.W, H = Cv.H, N = W * H;
            const out = new Int16Array(N).fill(-1);
            if (libs.length <= 1) {
                for (let i = 0; i < N; i++)
                    if (Cv.species[i] >= 0)
                        out[i] = 0;
                Cv.species = out;
                return;
            }
            const n2 = G.Noise.simplex2(sSeed ^ 0x41c64e6d);
            const seeds = [];
            const validCells = [];
            for (let i = 0; i < N; i++)
                if (Cv.species[i] >= 0)
                    validCells.push(i);
            const perSp = Math.max(2, Math.min(6, Math.round(14 / libs.length)));
            for (let s = 0; s < libs.length; s++) {
                for (let k = 0; k < perSp && validCells.length; k++) {
                    const pick = validCells[Math.floor(rnd() * validCells.length)];
                    const y = (pick / W) | 0, x = pick - y * W;
                    seeds.push({ s, x, y, w: 0.7 + 0.6 * rnd() });
                }
            }
            const Tann = Cl.Tann, FW = P.W;
            for (let i = 0; i < N; i++) {
                if (Cv.species[i] < 0)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                const t = Tann[(y * 2) * FW + (x * 2)];
                let bestS = 0, bestScore = -Infinity;
                for (const sd of seeds) {
                    let dx = Math.abs(x - sd.x);
                    dx = Math.min(dx, W - dx);
                    const d = Math.hypot(dx * Math.max(0.2, Math.cos((90 - (y + 0.5) / H * 180) * Math.PI / 180)), y - sd.y);
                    const fit = G.HumanAnchors ? G.HumanAnchors.temperatureFit(libs[sd.s], t) : 1;
                    const sc = fit * sd.w / (1 + d / (W * 0.08)) + 0.08 * n2(x * 0.05 + sd.s * 7, y * 0.05);
                    if (sc > bestScore) {
                        bestScore = sc;
                        bestS = sd.s;
                    }
                }
                out[i] = bestS;
            }
            Cv.species = out;
            return;
        }
        if (topic === 'pop') {
            const base = Cv.popDensity; // 已先放回原图：每一版都从推演出的原始人口分布出发
            const W = Cv.W, H = Cv.H, N = base.length;
            const nA = G.Noise.simplex2(sSeed), nB = G.Noise.simplex2(sSeed ^ 0x2c9277);
            const next = new Float32Array(N);
            let sumOld = 0, sumNew = 0;
            for (let y = 0; y < H; y++) {
                const latA = Math.sin(Math.PI * (y + 0.5) / H);
                for (let x = 0; x < W; x++) {
                    const i = y * W + x, v = base[i];
                    if (!(v > 0))
                        continue;
                    const ang = (x / W) * Math.PI * 2;
                    const m = Math.exp(1.05 * nA(Math.cos(ang) * 2.4, Math.sin(ang) * 2.4 + (y / H) * 4.2) + 0.55 * nB(x * 0.06, y * 0.06));
                    next[i] = v * m;
                    sumOld += v * latA;
                    sumNew += next[i] * latA;
                }
            }
            const scale = sumNew > 0 ? sumOld / sumNew : 1; // 只改变人口在各地的疏密，总人口与各国人口统计不变
            for (let i = 0; i < N; i++)
                if (next[i] > 0)
                    next[i] *= scale;
            Cv.popDensity = next;
            populationDensityScale(Cv);
            return;
        }
        if (topic === 'province') {
            // 1.6.5.2：只重划省份也按各国的政体来（封建一城一堡一封、行政统筹犬牙交错……）
            if ((cfg.histV | 0) >= 3 && G.RegimeProvinces && Cv.hist && !(Cv.creation && Cv.creation.provinceCells)) {
                const h = Cv.hist, W = h.W, H = h.H, state = Cv.country;
                const rp = G.RegimeProvinces.partition({ h, state, countryF: Cv.countryF, countries: Cv.countries, pop: G.RegimeProvinces.cellPopulation({ ...Cv, popDensity: w._soloBackup.pop?.[0][0] || Cv.popDensity }, h), cities: Cv.cities,
                    capital: Cv.countries.map(c => c.capital | 0), seed: sSeed, classOf: G.AdminSys && G.AdminSys.classOfCountry });
                if (rp) {
                    Cv.province = rp.province;
                    Cv.provinces = rp.provinces;
                    Cv.stats.provinces = rp.provinces.length;
                    const budget = (w.Hc && w.Hc.Pol && w.Hc.Pol.end && w.Hc.Pol.end.adminBudget) || 80;
                    Cv.govDays = Float32Array.from(rp.days);
                    Cv.gov = Uint8Array.from(rp.days, d => G.HistoryAdministration.control(d, budget));
                    Cv.provinceF = G.Borders.provinceBoundaries(P, Hy, Cv.countryF, rp.province, rp.provinces,
                        Cv.cities, sSeed, new Int16Array(Cv.countryF.length));
                    Cv.cities = Cv.cities.map(c => {
                        const city = { ...c, prov: Cv.provinceF[Math.floor(c.y) * P.W + Math.floor(c.x)] };
                        delete city.seat;
                        return city;
                    });
                    G.HistoryApply.bindProvinceSeats(Cv,P,rp.provinces,true);
                    const anchors = G.Borders.anchors(Cv.provinceF, P.W, rp.provinces.length);
                    rp.provinces.forEach((p, i) => {
                        const a = anchors[i];
                        if (a) Object.assign(p, { lx: a.x, ly: a.y, lsize: a.size });
                    });
                    Cv.recalculatedProvinces = new Set(rp.provinces.map((_, i) => i));
                }
            }
            else {
                const mask = landMask();
                const draft = {
                    land: mask,
                    country: Cv.countryF,
                    countries: Cv.countries.map((c, i) => ({ name: c.name, creation: i })),
                    cities: (Cv.cities || []).filter(c => c.tier !== 'site').map(c => ({ x: c.x / 2, y: c.y / 2, capital: c.capital !== undefined })),
                    cultures: (Cv.cultures || []).map((c, i) => ({ id: i, library: c.library, libraryId: c.libraryId, species: c.species, subsistence: c.subsistence })),
                    languages: (Cv.languages || []).map((l, i) => ({ id: i, culture: l.culture })),
                    culture: Cv.culture,
                    language: Cv.language,
                    roads: [],
                    usedNames: []
                };
                const plan = G.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('省份 · 仅重划本图'), { provinceDraft: draft });
                Cv.province = plan.province;
                Cv.provinceF = plan.human.layers.province;
                Cv.provinces = plan.provinces;
                Cv.stats.provinces = plan.provinces.length;
            }
            return;
        }
        if (topic === 'poi' || topic === 'heritage') {
            report('兴趣点 · 仅重摇世界奇观', 0.6);
            // 复制 heritage 与 works 避免污染原备份，仅按新种子重摇奇观
            Cv.heritage = (Cv.heritage || []).map(x => Object.assign({}, x));
            Cv.works = (Cv.works || []).slice();
            if (G.HistoryApply && w.Hc) G.HistoryApply.rebuildWondersOnly(w, w.Hc, count);
            return;
        }
        throw Error('「' + topic + '」不能单独重摇');
    }
    function applySoloRolls(w, progress) {
        const sr = w.cfg && w.cfg.soloRolls;
        if (!sr || !w.Cv)
            return;
        for (const topic of SOLO_ORDER) {
            const count = sr[topic];
            if (count > 0)
                applySoloTopic(w, topic, count, progress);
        }
    }
    function climateLegend(P, Cl, Hy) {
      const koppenShare = Array(G.Climate.KOPPEN.length).fill(0);
      const biomeShare = Array(G.Climate.BIOMES.length).fill(0);
      let area = 0;
      for (let y = 0, i = 0; y < P.H; y++) {
        const weight = Math.sin(Math.PI * (y + 0.5) / P.H);
        for (let x = 0; x < P.W; x++, i++) {
          if (Cl.koppen[i] === 255 || Cl.biome[i] === 255 || Hy.lake[i]) continue;
          koppenShare[Cl.koppen[i]] += weight;
          biomeShare[Cl.biome[i]] += weight;
          area += weight;
        }
      }
      if (area) {
        for (let i = 0; i < koppenShare.length; i++) koppenShare[i] /= area;
        for (let i = 0; i < biomeShare.length; i++) biomeShare[i] /= area;
      }
      return { koppenShare, biomeShare, basins: Hy.basinOutlets };
    }
    function mapSociety(w) {
        if (!w.cultureTheme && !w.languageTheme && !w.religionTheme) return w.Cv;
        const cv = { ...w.Cv, ...w.cultureTheme, ...w.languageTheme, ...w.religionTheme };
        cv.stats = { ...cv.stats, cultures: cv.cultures.length, languages: cv.languages.length, religions: cv.religions.length };
        return cv;
    }
    // 专题定位取该类别最长连续行段的内部格，细小手绘区域也能搜到。经度两侧都以实际着色的像素为准。
    function topicAnchors(Cv) {
        const anchors = {};
        for (const key of ['species', 'culture', 'language', 'religion', 'province']) {
            const fine = Cv[key + 'F'], raster = fine || Cv[key], width = fine ? 2 * Cv.W : Cv.W;
            const scale = fine ? 1 : 2, points = anchors[key] = [], lengths = [];
            for (let row = 0; row < raster.length; row += width) {
                for (let x = 0; x < width;) {
                    const start = x, id = raster[row + x++];
                    while (x < width && raster[row + x] === id) x++;
                    if (id < 0 || x - start <= (lengths[id] || 0)) continue;
                    lengths[id] = x - start;
                    points[id] = { x: (Math.floor((start + x) / 2) + .5) * scale, y: (row / width + .5) * scale };
                }
            }
        }
        return anchors;
    }
    function publishWorld(nextWorld, post, type, id, renderer) {
        const { P, K, Cl, Hy, cfg } = nextWorld, Cv = mapSociety(nextWorld);
        const nextRenderer = renderer || G.Render.create({ ...nextWorld, Cv });
        // 35 层等高线（档界按平方递增，低地加密；每 6 层一条计曲线，与原 23 层的计曲线同位）+ 海深线的档位
        const landLevels = G.Render.contourLevels(P.maxE || 6000);
        const pal = {};
        for (const k in nextRenderer.pal)
            pal[k] = Array.from(nextRenderer.pal[k]);
        // 板块边界：格边连成折线并平滑（buildPaths 无守卫，随 ready 一起发）
        const plateLines = P.bSegs.map(a => {
            const key = (x, y) => Math.round((x % P.W) * 4) * 100000 + Math.round(y * 4);
            const adj = new Map(), segs = [];
            for (let k = 0; k < a.length; k += 4) {
                const s = segs.length;
                segs.push([a[k], a[k + 1], a[k + 2], a[k + 3]]);
                for (const kk of [key(a[k], a[k + 1]), key(a[k + 2], a[k + 3])]) {
                    if (!adj.has(kk))
                        adj.set(kk, []);
                    adj.get(kk).push(s);
                }
            }
            const used = new Uint8Array(segs.length), out = [];
            for (let s0 = 0; s0 < segs.length; s0++) {
                if (used[s0])
                    continue;
                used[s0] = 1;
                const walk = (x, y) => { const pts = []; for (;;) {
                    const l = adj.get(key(x, y));
                    let nx = -1;
                    for (const s of l)
                        if (!used[s]) {
                            nx = s;
                            break;
                        }
                    if (nx < 0)
                        break;
                    used[nx] = 1;
                    const g = segs[nx];
                    if (key(g[0], g[1]) === key(x, y)) {
                        x = g[2];
                        y = g[3];
                    }
                    else {
                        x = g[0];
                        y = g[1];
                    }
                    pts.push([x, y]);
                } return pts; };
                const g = segs[s0];
                let pts = walk(g[0], g[1]).reverse().concat([[g[0], g[1]], [g[2], g[3]]], walk(g[2], g[3]));
                for (let i = 1; i < pts.length; i++) {
                    const dx = pts[i][0] - pts[i - 1][0];
                    if (Math.abs(dx) > P.W / 2)
                        pts[i][0] -= Math.round(dx / P.W) * P.W;
                }
                if (pts.length > 6)
                    pts = pts.filter((p, k) => k % 3 === 0 || k === pts.length - 1);
                for (let it = 0; it < 3; it++) {
                    const np = [pts[0]];
                    for (let k = 0; k < pts.length - 1; k++) {
                        const p = pts[k], q = pts[k + 1];
                        np.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
                    }
                    np.push(pts[pts.length - 1]);
                    pts = np;
                }
                out.push(Float32Array.from(pts.flat()));
            }
            return out;
        });
        const info = {
            fromEarthCache: !!nextWorld.fromEarthCache, cacheWarning: nextWorld.cacheWarning,
            ms: nextWorld.generationMs, maxE: P.maxE, minE: P.minE, polar: P.polar, newWorld: P.newWorld,
            hE: K.hE, fE: K.fE, plates: P.plates.length,
            terrain: cfg.terrainInput && P.terrainImport ? { sourceHash: P.terrainImport.sourceHash, intervention: P.terrainImport.intervention, elevationSource: P.terrainImport.elevationSource } : null,
            hasHistory: !!nextWorld.Hc, terrainEdited: !!(nextWorld.historySource || nextWorld.terrainBase),
            ancientSelection:P.ancientSelection, ancientTarget:P.ancientTarget, geologyStatus: P.terrainImport?.geology || 'generated', lakeLandShare: Hy.lakeLandShare
        };
        const display = G.CityInput.projectSites(nextWorld), view = display.Cv;
        nextRenderer.setLakePorts(view.cities);
        const laneViews = riverLaneViews(Hy, view.roads.river);
        const showLane = line => laneViews.get(line) || line;
        const roads = laneViews.size ? { ...view.roads, river: view.roads.river.map(showLane), riverTrunk: view.roads.riverTrunk.map(showLane) } : view.roads;
        // 海运航线的季风与洋流属性：只覆盖当前地图实际保留下来的航段，并生成沿线航向标记
        const seaFlow = (() => {
            const active = new Map((Cv.roads.sea || []).map((line,i)=>[line,roads.sea[i]]));
            const monsoon = [], gyre = [], arrows = [];
            const seen = new Set();
            for (const ln of Cv.hist?.seaLanes || []) {
                const flow = ln.flow || 'coastal';
                const imp = ln.imp === 'trunk' ? 0 : 1;
                for (const source of ln.lines || []) {
                    const line = active.get(source);
                    if (!line || seen.has(line))
                        continue;
                    seen.add(line);
                    if (flow === 'monsoon')
                        monsoon.push(line);
                    else if (flow === 'gyre' || flow === 'current')
                        gyre.push(line);
                    if (!ln.oneWay && flow !== 'monsoon')
                        continue;
                    // 沿线按弧长均匀布置航向箭头（避开首尾港口附近）
                    let total = 0;
                    const cum = [0];
                    for (let i = 2; i < line.length; i += 2) {
                        total += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
                        cum.push(total);
                    }
                    const resScale = Math.max(0.5, P.W / 2176);
                    if (total < 24 * resScale)
                        continue;
                    const spacing = (imp === 0 ? 88 : 112) * resScale;
                    const count = Math.max(1, Math.min(8, Math.floor(total / spacing)));
                    const kind = ln.oneWay ? 1 : 2;
                    let seg = 0;
                    for (let k = 1; k <= count; k++) {
                        const target = total * k / (count + 1);
                        while (seg < cum.length - 2 && cum[seg + 1] < target)
                            seg++;
                        const span = Math.max(1e-6, cum[seg + 1] - cum[seg]);
                        const t = (target - cum[seg]) / span;
                        const x0 = line[seg * 2], y0 = line[seg * 2 + 1], x1 = line[seg * 2 + 2], y1 = line[seg * 2 + 3];
                        const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
                        const ang = Math.atan2(y1 - y0, x1 - x0);
                        arrows.push(x, y, ang, kind, imp);
                    }
                }
            }
            return { monsoon, gyre, arrows: Float32Array.from(arrows) };
        })();
        // 地图先就绪：栅格瓦片不依赖覆盖层，越早发 ready 越早开始渲染
        post({
            type, id, W: P.W, H: P.H, info, stats: Cv.stats, pal, topicAnchors: topicAnchors(Cv),
            magic: nextWorld.M ? magicView(nextWorld.M) : null,
            species: Cv.speciesLibraries.map(s => ({ ...s, name: s.label })), forts: Cv.forts,
            rivers: Hy.riversView || Hy.rivers, qth: Hy.qth, basinCount: Hy.basinCount, contourLevels: landLevels,
            plateSegs: plateLines, plateMarks: P.bMarks, plates: Cv.plates,
            cities: view.cities, countries: Cv.countries, provinces: Cv.provinces, cultures: nextWorld.Cv.cultures, languages: nextWorld.Cv.languages, religions: nextWorld.Cv.religions,
            mapTables: { cultures: Cv.cultures, languages: Cv.languages, religions: Cv.religions }, heritage: Cv.heritage || [], naturals: view.naturals, works: Cv.works || [], wonders: Cv.wonders || [], wonderLists: Cv.wonderLists || [], dejure: Cv.dejureTitles || [], dejureKings: Cv.dejureKing ? Cv.dejureKing.names : [],
            tribes: Cv.tribes, jimis: Cv.jimis, riverNames: Cv.riverNames, bridges: view.bridges,
            smallLakes: P.surveyedLake ? [] : Hy.smallLakes,
            deltas: Hy.deltas.map(dl => ({ x: dl.x, y: dl.y, size: dl.size, q: dl.q })),
            labels: Cv.labels, symbols: Cv.symbols, roads, seaFlow,
            roadLayers: nextWorld.authoredGeography || Cv.creation?.layers.includes('roads') ? [] : G.roadDisplay(display),
            travel: G.Navigation.travelProfile(Cv.era, cfg, Cv),
            koppenTypes: G.Climate.KOPPEN, biomeTypes: G.Climate.BIOMES,
            ...weatherVectors(K, P, Hy), ...climateLegend(P, Cl, Hy), soilShare: Array.from(G.Soil.of(nextWorld).used), soilV: cfg.soilV || 0, climateV: cfg.climateV || 1,
            decl: K.decl
        });
        // 所有准备及消息复制成功后才切换世界；失败时页面和线程仍指向旧世界。
        world = nextWorld;
        atlas = display;
        deepLayers.clear();
        R = nextRenderer;
        roadNet = null;
        editorNature = null;
        boundNature = null;
        terrainPreviews.clear();
        STRIP_JOBS.clear();
        OVERLAY_TASKS.length = 0;
        OVERLAY_DATA = null;
        overlayPost = null;
        // —— 覆盖层后台补算：等高线、气象场、国界省界、专题注记，分块推进 ——
        const D = OVERLAY_DATA = {};
        overlayPost = post;
        // 等高线（半分辨率，逐两层分块；湖面取湖水位，湖内不画等高线）
        const eC = Float32Array.from(P.elev);
        for (let i = 0; i < eC.length; i++)
            if (Hy.lake[i])
                eC[i] = Math.max(1, Hy.filled[i]);
        const eH = P.downsample(eC, P.W, P.H, P.W / 2, P.H / 2);
        const allLv = [-5000, -3000, -1000, -200].concat(landLevels);
        D.contours = [];
        for (let i = 0; i < allLv.length; i += 2) {
            const lv = allLv.slice(i, i + 2);
            OVERLAY_TASKS.push(() => {
                const cs = contours(eH, P.W / 2, P.H / 2, lv, 2).map(c => ({ level: c.level, pts: c.pts, k: landLevels.indexOf(c.level) + 1 }));
                D.contours.push(...clipCoast(cs, P.elev, P.W, P.H, 0.3)); // 全图级只用半分辨率线，粗步长足够
            });
        }
        pressureOverlays(K, P.W, D, fn => OVERLAY_TASKS.push(fn));
        // 国界与省界（逐类）
        const cw = Cv.W, chh = Cv.H, st = Cv.country, pv = Cv.province, nm = Cv.nominal;
        const cF = Cv.countryF, pF = Cv.provinceF, FW2 = P.W, iceAt = f => { const y = (f / FW2) | 0, x = f - y * FW2; return Cv.ice[(y >> 1) * cw + (x >> 1)]; };
        D.borders = {};
        // 国界、边疆线、省界：取自政区填色同一组界线曲线（edges.js，与历史时间线同一套算法），线与填色严丝合缝
        OVERLAY_TASKS.push(() => {
            const POL = R.political && R.political();
            if (!POL) {
                D.borders.country = boundaryLines(cF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true);
                D.borders.frontier = boundaryLines(cF, P.W, P.H, (a, b, i, j) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
                D.borders.province = boundaryLines(pF, P.W, P.H, (a, b, i, j) => a !== b && a >= 0 && b >= 0 && cF[i] === cF[j], 1, true);
                return;
            }
            const C = POL.C, cOf = m => m >= 0 ? POL.topicOf(m) : -1, country = [], frontier = [], province = [];
            const soft = k => k >= 0 && Cv.countries[k] && Cv.countries[k].gradKm > 0; // 疆界松散的国家：与历史时间线一样，彼此之间、与部族之地之间不画硬线
            for (let k = 0; k < C.A.length; k++) {
                const a = C.A[k], b = C.B[k], ca = cOf(a), cb = cOf(b), o0 = C.off[k], o1 = C.off[k + 1];
                if (ca >= 0 && cb >= 0) {
                    if (ca !== cb) {
                        if (!(soft(ca) && soft(cb)))
                            country.push(C.pts.slice(o0, o1));
                    }
                    else if (a < 2000000 && b < 2000000)
                        province.push(C.pts.slice(o0, o1));
                    continue;
                }
                if ((ca >= 0) === (cb >= 0) || a === -4 || b === -4 || soft(ca) || soft(cb))
                    continue;
                const m = o0 + (((o1 - o0) >> 2) << 1), x = Math.floor(C.pts[m]), y = Math.min(P.H - 1, Math.max(0, Math.floor(C.pts[m + 1])));
                if (!iceAt(y * FW2 + ((x % FW2) + FW2) % FW2))
                    frontier.push(C.pts.slice(o0, o1));
            }
            Object.assign(D.borders, { country, frontier, province });
        });
        if (Cv.dejureF)
            OVERLAY_TASKS.push(() => {
                const dF = Cv.dejureF; // 法理疆界：头衔之间实线，法理与无法理之地之间虚线
                D.borders.dejure = boundaryLines(dF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true);
                D.borders.dejureEdge = boundaryLines(dF, P.W, P.H, (a, b, i, j) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
            });
        if (Cv.dejureRootF)
            OVERLAY_TASKS.push(() => { D.borders.dejureRoot = boundaryLines(Cv.dejureRootF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true); });
        OVERLAY_TASKS.push(() => { D.borders.claim = boundaryLines(nm, cw, chh, (a, b, i, j) => a !== b && Cv.land[i] && Cv.land[j] && (st[i] < 0 || st[j] < 0) && (a >= 0 || b >= 0), 2); });
        // 专题注记（逐类）
        const Z = D.zones = {};
        topicZones(P, Cl, Hy, Cv, Cv.riverNames, Z, fn => OVERLAY_TASKS.push(fn), false, nextWorld.cfg, nextWorld.soloSoil);
        scheduleOverlays();
        // 全精度 35 层等高线已改由栅格按设色地表逐像素描出（render.js），不再补算矢量线
        setTimeout(() => G.Noise.coastElev(1, 50, P.elev, P.W, P.H, 1, P.H / 2), 0); // 预热海岸距离场
    }
    // ---------- 球体自然地表：反照率 / 液态水遮罩 / 地形法线（供用户版球体着色器） ----------
    // 综合地图的符号场：每格高程、起伏（5×5 窗口内高差）、群系、植被覆盖、到水边的距离与标记位，主线程据此摆放山、林、草、沙符号
    function compoFields(fields) {
        const { P, Cl, Hy, Cv } = fields, W = P.W, H = P.H, N = W * H, E = Hy.dispElev || P.elev;
        const ev = new Int16Array(N), rg = new Uint8Array(N), bi = new Uint8Array(N), vg = new Uint8Array(N), fl = new Uint8Array(N), sd = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            ev[i] = Math.max(-32000, Math.min(32000, Math.round(E[i])));
            bi[i] = Cl.biome[i];
            vg[i] = Math.max(0, Math.min(255, Math.round(Cl.veg[i])));
        }
        // 起伏：可分离的最大 / 最小滤波（半径 2 格，经向环绕）
        const R = 2, mx = new Float32Array(N), mn = new Float32Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let a = -1e9, b = 1e9;
                for (let k = -R; k <= R; k++) {
                    const v = Math.max(0, E[y * W + ((x + k) % W + W) % W]);
                    if (v > a)
                        a = v;
                    if (v < b)
                        b = v;
                }
                mx[y * W + x] = a;
                mn[y * W + x] = b;
            }
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let a = -1e9, b = 1e9;
                for (let k = -R; k <= R; k++) {
                    const yy = Math.min(H - 1, Math.max(0, y + k)), j = yy * W + x;
                    if (mx[j] > a)
                        a = mx[j];
                    if (mn[j] < b)
                        b = mn[j];
                }
                rg[y * W + x] = Math.min(255, Math.round((a - b) / 16));
            }
        // 到水边（海或湖）的距离：两遍倒角距离变换，单位 1/16 格
        const D = new Float32Array(N), INF = 1e6;
        for (let i = 0; i < N; i++) {
            const water = P.elev[i] <= 0 || Hy.lake[i];
            D[i] = water ? 0 : INF;
            if (water)
                fl[i] |= 1;
            // 低四位是水陆、湿地、冰雪和湖泊，高四位是同一位置的魔法地貌。
            const surface = fields.M?.surface;
            if (surface && !Hy.lake[i]) fl[i] |= surface.zone[i] << 4;
            if (Hy.lake[i])
                fl[i] |= 8;
            if ((Hy.wetSoft && Hy.wetSoft[i] > 0.42) || (Hy.deltaSoft && Hy.deltaSoft[i] > 0.42))
                fl[i] |= 2;
            if (Cl.snow[i] === 2 || Cl.snow[i] === 4)
                fl[i] |= 4;
        }
        const pass = (fw) => {
            for (let yy = 0; yy < H; yy++) {
                const y = fw ? yy : H - 1 - yy;
                for (let xx = 0; xx < W; xx++) {
                    const x = fw ? xx : W - 1 - xx, i = y * W + x;
                    if (!D[i])
                        continue;
                    let v = D[i];
                    const dx = fw ? -1 : 1, yp = y - (fw ? 1 : -1);
                    v = Math.min(v, D[y * W + ((x + dx + W) % W)] + 1);
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, D[yp * W + x] + 1, D[yp * W + ((x - 1 + W) % W)] + 1.4142, D[yp * W + ((x + 1) % W)] + 1.4142);
                    }
                    D[i] = v;
                }
            }
        };
        pass(true);
        pass(false);
        pass(true);
        for (let i = 0; i < N; i++)
            sd[i] = Math.min(255, Math.round(D[i] * 16));
        // 到驿道 / 官道（含铁路）的距离：山与林在道路两侧让出一条路廊，路像是画进地形里的
        const rd = new Uint8Array(N), RD = new Float32Array(N).fill(1e6), Rv = Cv.roads || {};
        for (const key of ['trunk', 'regional', 'rail'])
            for (const l of Rv[key] || [])
                for (let k = 0; k + 3 < l.length; k += 2) {
                    const ax = l[k], ay = l[k + 1];
                    let bx = l[k + 2];
                    const by = l[k + 3];
                    bx -= Math.round((bx - ax) / W) * W;
                    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
                    for (let t = 0; t <= n; t++) {
                        const x = ax + (bx - ax) * t / n, y = ay + (by - ay) * t / n, yi = Math.floor(y);
                        if (yi < 0 || yi >= H)
                            continue;
                        RD[yi * W + ((Math.floor(x) % W) + W) % W] = 0;
                    }
                }
        const pass2 = (fw) => {
            for (let yy = 0; yy < H; yy++) {
                const y = fw ? yy : H - 1 - yy;
                for (let xx = 0; xx < W; xx++) {
                    const x = fw ? xx : W - 1 - xx, i = y * W + x;
                    if (!RD[i])
                        continue;
                    let v = RD[i];
                    const dx = fw ? -1 : 1, yp = y - (fw ? 1 : -1);
                    v = Math.min(v, RD[y * W + ((x + dx + W) % W)] + 1);
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, RD[yp * W + x] + 1, RD[yp * W + ((x - 1 + W) % W)] + 1.4142, RD[yp * W + ((x + 1) % W)] + 1.4142);
                    }
                    RD[i] = v;
                }
            }
        };
        pass2(true);
        pass2(false);
        pass2(true);
        for (let i = 0; i < N; i++)
            rd[i] = Math.min(255, Math.round(RD[i] * 16));
        return { W, H, ev, rg, bi, vg, fl, sd, rd, tree: fields.P.ancient?.tree, magicStrength: fields.M?.surface?.strength.slice() };
    }
    function globeAssets(w, h) {
        const { P, Cl, Hy } = world, W = P.W, H = P.H, N = W * H, e = P.elev;
        const albedo = new Uint8ClampedArray(w * h * 4), water = new Uint8ClampedArray(w * h * 4), relief = new Uint8ClampedArray(w * h * 4);
        // 与群系图共用气候模型的色表，包含山地常绿林、山地疏林与草地。
        const BIO = G.Climate.BIOMES.map(([, color]) => {
            const rgb = parseInt(color.slice(1), 16);
            return [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
        });
        const SNOW = [0, 0.45, 1, 0.3, 1];
        // 1) 每格地表色（含高山裸岩、积雪），只在陆地上做加权模糊：群系来自较粗的气候网格，直接取格会出现方块
        let C = new Float32Array(N * 3), Wt = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            if (e[i] <= 0 || Hy.lake[i])
                continue;
            const bi = Cl.biome[i] === 255 ? 3 : Cl.biome[i], c = BIO[bi];
            let r = c[0], g = c[1], b = c[2];
            if (e[i] > 2200 && bi !== 0) {
                const t = Math.min(1, (e[i] - 2200) / 2600) * 0.6;
                r += (128 - r) * t;
                g += (120 - g) * t;
                b += (112 - b) * t;
            }
            C[i * 3] = r;
            C[i * 3 + 1] = g;
            C[i * 3 + 2] = b;
            Wt[i] = 1;
        }
        const blur = (S, ch, R) => {
            const O = new Float32Array(S.length), T = new Float32Array(S.length);
            for (let y = 0; y < H; y++)
                for (let c = 0; c < ch; c++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += S[(y * W + ((k % W) + W) % W) * ch + c];
                    for (let x = 0; x < W; x++) {
                        T[(y * W + x) * ch + c] = acc;
                        acc += S[(y * W + (x + R + 1) % W) * ch + c] - S[(y * W + ((x - R) % W + W) % W) * ch + c];
                    }
                }
            for (let x = 0; x < W; x++)
                for (let c = 0; c < ch; c++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += T[(Math.min(H - 1, Math.max(0, k)) * W + x) * ch + c];
                    for (let y = 0; y < H; y++) {
                        O[(y * W + x) * ch + c] = acc;
                        acc += T[(Math.min(H - 1, y + R + 1) * W + x) * ch + c] - T[(Math.max(0, y - R) * W + x) * ch + c];
                    }
                }
            return O;
        };
        const RB = Math.max(2, Math.round(W / 700));
        for (let it = 0; it < 2; it++) {
            C = blur(C, 3, RB);
            Wt = blur(Wt, 1, RB);
        }
        const snowF = new Float32Array(N);
        for (let i = 0; i < N; i++)
            snowF[i] = SNOW[Cl.snow[i]] || 0;
        const snowB = blur(blur(snowF, 1, 2), 1, 2);
        const kS = 1 / 25 / 25;
        const depthB = blur(blur(Float32Array.from(e, v => Math.min(0, v)), 1, 3), 1, 3);
        const kD = 1 / 49 / 49;
        const lakeF = blur(Float32Array.from(Hy.lake), 1, 1).map(v => v / 9);
        const bil = (A, x, y, ch = 1, c = 0) => {
            let sx = x - 0.5, sy = Math.min(H - 1.001, Math.max(0, y - 0.5));
            sx = ((sx % W) + W) % W;
            const x0 = sx | 0, tx = sx - x0, x1 = x0 + 1 === W ? 0 : x0 + 1, y0 = sy | 0, ty = sy - y0, y1 = Math.min(H - 1, y0 + 1);
            return (A[(y0 * W + x0) * ch + c] * (1 - tx) + A[(y0 * W + x1) * ch + c] * tx) * (1 - ty) + (A[(y1 * W + x0) * ch + c] * (1 - tx) + A[(y1 * W + x1) * ch + c] * tx) * ty;
        };
        const n2 = G.Noise.simplex2(world.cfg.seed + 5150), R = world.cfg.radius * 1000, dyM = Math.PI * R / H;
        const sx = W / w, sy = H / h;
        const M = world.M, paintRealm = M?.surface && G.Render.realmPainter(world,'globe');
        const forest=P.ancient?.tree && G.Render.forestSurface(P.ancient.tree,'globe');
        const tint = [0,0,0,0,0,0];
        for (let py = 0; py < h; py++) {
            const row = paintRealm && G.Render.sampleRow((py+.5)*sy,H,W,H);
            const gy = (py + 0.5) * sy, lat = (90 - gy / H * 180) * Math.PI / 180, dxM = Math.max(0.05, Math.cos(lat)) * 2 * Math.PI * R / W;
            for (let px = 0; px < w; px++) {
                const gx = (px + 0.5) * sx, o = (py * w + px) * 4;
                // 轻微的域扭曲让群系过渡呈有机形状
                const wx = gx + n2(gx * 0.11, gy * 0.11) * 0.9, wy = gy + n2(gy * 0.11 + 40, gx * 0.11) * 0.9;
                const h0 = bil(e, gx, gy), lk = bil(lakeF, gx, gy) >= 0.5, isWater = h0 <= 0 || lk;
                const sn = bil(snowB, gx, gy) * kS;
                let r, g, b;
                if (isWater) {
                    const d = lk ? 900 : Math.max(-h0 * 0.35, -bil(depthB, gx, gy) * kD), t = Math.min(1, d / 4500); // 湖泊与外海同一水色（按深水处理）
                    r = 46 - 34 * t;
                    g = 112 - 70 * t;
                    b = 142 - 62 * t;
                    if (d < 160) {
                        const s = 1 - d / 160;
                        r += 18 * s;
                        g += 34 * s;
                        b += 22 * s;
                    }
                    if (sn > 0.55) {
                        const a = Math.min(1, (sn - 0.55) / 0.3);
                        r += (226 - r) * a;
                        g += (233 - g) * a;
                        b += (240 - b) * a;
                    }
                }
                else {
                    const wt = Math.max(1e-6, bil(Wt, wx, wy));
                    // 多尺度颗粒：大片植被疏密 + 中尺度斑块 + 细颗粒，避免“平涂色块”
                    const nz = n2(gx * 0.35, gy * 0.35) * 0.07 + n2(gx * 1.6, gy * 1.6) * 0.05 + n2(gx * 5.3, gy * 5.3) * 0.035 + n2(gx * 13, gy * 13) * 0.02;
                    r = bil(C, wx, wy, 3, 0) / wt * (1 + nz);
                    g = bil(C, wx, wy, 3, 1) / wt * (1 + nz * 1.1);
                    b = bil(C, wx, wy, 3, 2) / wt * (1 + nz);
                    // 坡度裸岩与高海拔碎石：陡坡露出岩石色，高山更灰
                    const sl = Math.hypot((bil(e, gx + 0.5, gy) - bil(e, gx - 0.5, gy)) / dxM, (bil(e, gx, gy - 0.5) - bil(e, gx, gy + 0.5)) / dyM);
                    const rock = Math.min(0.75, Math.max(0, (sl - 0.012) * 18) + Math.max(0, (h0 - 2600) / 3000));
                    if (rock > 0) {
                        const rr2 = 122 + 18 * n2(gx * 4, gy * 4);
                        r += (rr2 - r) * rock;
                        g += (rr2 - 8 - g) * rock;
                        b += (rr2 - 16 - b) * rock;
                    }
                    if (sn > 0.05) {
                        const a = Math.min(0.95, sn * 1.05);
                        r += (240 - r) * a;
                        g += (243 - g) * a;
                        b += (246 - b) * a;
                    }
                }
                if (paintRealm && !lk) {
                    tint[0]=r; tint[1]=g; tint[2]=b;
                    if (paintRealm(gx,gy,row,!isWater,tint,h0)) {
                        r=tint[0]; g=tint[1]; b=tint[2];
                    }
                }
                if (forest && !isWater) {
                    tint[0]=r; tint[1]=g; tint[2]=b;
                    if (forest(gx,gy,tint)) {
                        r=tint[0]; g=tint[1]; b=tint[2];
                    }
                }
                albedo[o] = r;
                albedo[o + 1] = g;
                albedo[o + 2] = b;
                albedo[o + 3] = 255;
                const wv = isWater && sn < 0.85 ? 255 : 0;
                water[o] = water[o + 1] = water[o + 2] = wv;
                water[o + 3] = 255;
                if (isWater) {
                    relief[o] = 128;
                    relief[o + 1] = 128;
                    relief[o + 2] = 255;
                    relief[o + 3] = 255;
                    continue;
                }
                const ex = (Math.max(0, bil(e, gx + 0.6, gy)) - Math.max(0, bil(e, gx - 0.6, gy))) / (1.2 * dxM), ey = (Math.max(0, bil(e, gx, gy - 0.6)) - Math.max(0, bil(e, gx, gy + 0.6))) / (1.2 * dyM);
                let tx = -ex * 12, ty = -ey * 12, tz = 1;
                const l = Math.hypot(tx, ty, tz);
                tx /= l;
                ty /= l;
                tz /= l;
                relief[o] = Math.round(tx * 127 + 128);
                relief[o + 1] = Math.round(ty * 127 + 128);
                relief[o + 2] = Math.round(tz * 127 + 128);
                relief[o + 3] = 255;
            }
        }
        return { albedo, water, relief };
    }
    function basinOutlet(P, Hy, cell) {
        const shown = Hy.basinOutlets[Hy.basinId[cell] - 1];
        if (shown)
            return shown;
        const markedLakes = P.editedLakes || P.terrainImport?.lakes;
        for (let steps = 0; steps < Hy.down.length; steps++) {
            const next = Hy.down[cell];
            if (next < 0)
                return { cell, kind: Hy.lake[cell] ? 'lake' : 'inland' };
            if (P.elev[next] <= 0 && !markedLakes?.[next])
                return { cell, kind: 'ocean' };
            cell = next;
        }
        return null;
    }
    // 总览球体共用地貌索引，风系的浮点栅格仍留在推演线程。
    function magicView({ schools, nodes, ley, lines, storms, sites, source, settings, regions, cW, cH, surface }) {
        // 星球预览使用低分辨率 regions，地图点选与地貌查询共用逐格的 zone。
        return { schools, nodes, ley, lines, storms, sites, source,
            ...(settings.terrain ? { regions, cW, cH, zone:surface.zone } : {}) };
    }
    function magicProbe(fields, i, gx, gy, season) {
        const { M, P } = fields;
        const wind = M.dom[i], tide = G.Render.magicTide(M, gy / P.H, season);
        const u = M.U[i], v = M.V[i];
        let node, best = Infinity;
        for (const n of M.nodes) {
            const dx = Math.abs(n.x - gx);
            const dist = Math.hypot(Math.min(dx, P.W - dx) * Math.sin(Math.PI * gy / P.H), n.y - gy);
            if (dist < best) { best = dist; node = n; }
        }
        const j = Math.floor(gy)*P.W + Math.floor(gx);
        const zone = M.surface?.zone[j], strength = zone ? M.surface.strength[j] : 0;
        const tree=P.ancient?.tree;
        const leaf=tree && P.elev[j]>0 && !fields.Hy.lake[j] && G.WorldTree.sample(tree,gx-.5,gy-.5);
        return { zone, strength, canopy: leaf && Math.round(leaf.crown*100), root: leaf && Math.round(leaf.root*100), mana: Math.min(100, Math.round(M.mana[i] * tide)), wind, node: node?.name,
            share: Math.round(100 * M.winds[wind][i] / Math.max(0.0001, M.mana[i])),
            speed: (Math.hypot(u, v) * tide).toFixed(1),
            direction: ['北','东北','东','东南','南','西南','西','西北'][(Math.round(Math.atan2(u, v) * 4 / Math.PI) + 8) % 8] };
    }
    function probe(gx, gy, season, fields = world, wantBasin = false, populationRenderer) {
        const { P, Cl, Hy, K } = fields, Cv = mapSociety(fields);
        const W = P.W, H = P.H;
        gx = ((gx % W) + W) % W;
        if (gy < 0 || gy >= H)
            return null;
        const rawCell = (gy | 0) * W + (gx | 0);
        const surveyedCoast = P.surveyedShore?.(gx, gy);
        const lake = P.surveyedLake ? P.surveyedLake(gx,gy)>0 : !!Hy.lake[rawCell];
        const land = !lake && (surveyedCoast ?? P.elev[rawCell]) > 0;
        const anchor = land && P.surveyedAnchor ? P.surveyedAnchor(gx,gy) : -1;
        const fi = anchor >= 0 ? anchor : rawCell;
        const vi = (Math.floor(fi/W) >> 1)*Cv.W + ((fi%W) >> 1);
        const ci = Math.min(P.cH - 1, (gy / H * P.cH) | 0) * P.cW + Math.min(P.cW - 1, (gx / W * P.cW) | 0);
        const bed=P.elev[fi], measured=P.surveyedRelief?.(gx,gy) ?? bed;
        const e = lake ? Math.max(0, Hy.lakeLv?.[fi] ?? Hy.dispElev[fi])
            : surveyedCoast == null ? bed : land ? Math.max(.5,measured) : Math.min(-.5,measured);
        const lakeDepth = lake ? Math.max(0, bed <= 0 ? -bed : e - (bed + (Hy.lakeBedShift?.get(fi) || 0))) : null;
        const row = G.Render.sampleRow(gy, H, W, H);
        // 各专题都查指针所在的同一原始网格。分类交界的混色仅影响显示。
        const outlet = wantBasin && (land || lake) ? basinOutlet(P, Hy, fi) : null;
        let climateCell = null;
        if (land) {
            const lapse = Math.max(0, bed) * 0.0065;
            // 世界完成后释放全图四季细网格。按推演时的相同格心插值取回本格的八个样本。
            const centerX = Math.floor(gx) + 0.5, centerY = Math.floor(gy) + 0.5;
            const climateRow = G.Render.sampleRow(centerY, H, K.cW, K.cH);
            const center = field => [Math.fround(G.Render.sampleGrid(field, centerX, W, climateRow, K.cW))];
            const cellWeather = { Ts: K.T0.map(center), Ps: K.Ps.map(center) };
            const temperatures = cellWeather.Ts.map(([v]) => v - lapse);
            const rain = cellWeather.Ps.map(([v]) => v);
            const latitude = 90 - (Math.floor(gy) + 0.5) / H * 180;
            const north = Math.max(0, Math.min(1, 0.5 + latitude / 20));
            const runoff = new Float64Array(4);
            const annualRunoff = G.Hydro.runoffSeasons(cellWeather, 0, bed, runoff);
            climateCell = {
                ...G.Climate.temperatureMonths(...temperatures),
                temperatures, rain, summerRain: rain[1] * north + rain[3] * (1 - north),
                winterRain: rain[3] * north + rain[1] * (1 - north),
                annualRunoff, seasonRunoff: runoff[season]
            };
        }
        const weatherRow = G.Render.sampleRow(gy, H, K.cW, K.cH);
        const weatherAt = field => G.Render.sampleGrid(field, gx, W, weatherRow, K.cW);
        const referencePressure = weatherAt(K.Pr[season]);
        if (climateCell && G.Climate.KOPPEN[Cl.koppen[fi]]?.[0].startsWith('Dw')) {
            const summer = gy <= H / 2 ? 1 : 3, winter = 4 - summer;
            const su = weatherAt(K.U[summer]), sv = weatherAt(K.V[summer]);
            const wu = weatherAt(K.U[winter]), wv = weatherAt(K.V[winter]);
            climateCell.monsoonReversal = weatherAt(K.monsoon[summer]) > 0.5 && weatherAt(K.monsoon[winter]) < -0.5 &&
                Math.hypot(su, sv) > 0.5 && Math.hypot(wu, wv) > 0.5 && su * wu + sv * wv < 0;
        }
        const vRow = G.Render.sampleRow(gy, H, Cv.W, Cv.H);
        const valueAt = field => G.Render.sampleGrid(field, gx, W, vRow, Cv.W);
        const k = Cv.countryF ? Cv.countryF[fi] : Cv.country[vi], pr = Cv.provinceF ? Cv.provinceF[fi] : Cv.province[vi];
        const human = fields.Hc?.Pol.human, snapshot = human?.snapshots.at(-1), region = fields.Hc ? Math.max(0, fields.Hc.regionF[fi]) : 0;
        const govDays = G.HistoryAdministration.presentValue(fields, fi, vi, true);
        const gov = G.HistoryAdministration.presentValue(fields, fi, vi, false);
        const groups = [];
        if (land && region)
            for (let p = snapshot.offsets[region]; p < snapshot.offsets[region + 1]; p++) {
                const culture = snapshot.culture[p];
                const religion = snapshot.religion[p], source = world.historyCv || Cv;
                groups.push({ species: snapshot.species[p], culture, cultureName: culture <= -2 ? world.Hc.D.ancient[-2 - culture].name : source.cultures[culture]?.name || null, religion, religionName: source.religions[religion]?.name || null, population: snapshot.population[p] });
            }
        const economy = human?.economy;
        return {
            human: snapshot ? { region, year: snapshot.year, calculatedThroughYear: snapshot.calculatedThroughYear, groups, economy: land && region ? {
                    demand: economy.foodDemand[region], available: economy.foodAvailable[region],
                    production: economy.foodProduction[region], imported: economy.foodImport[region], exported: economy.foodExport[region],
                    hoursPerFoodYear: economy.unitCost[region], guards: economy.guards[region], afterFort: economy.foodAfterFort[region]
                } : null } : null,
            magic: fields.M ? magicProbe(fields, ci, gx, gy, season) : null,
            newWorld: land && !!Cv.hist?.newW?.[vi], lat: 90 - gy / H * 180, lon: gx / W * 360 - 180, elev: Math.round(e), land, lake, lakeDepth: lake ? Math.round(lakeDepth) : null,
            tann: Cl.Tann[fi], pann: Cl.Pann[fi], koppen: Cl.koppen[fi], biome: Cl.biome[fi], climateCell,
            ...(climateCell ? { ts: climateCell.temperatures[season], ps: climateCell.rain[season] } : G.Render.seasonalSample(P, Hy, K, gx, gy, season)), referencePressure,
            pres: G.Climate.surfacePressure(referencePressure, weatherAt(K.T0[season]), e),
            wind: [weatherAt(K.U[season]), weatherAt(K.V[season])],
            monsoon: weatherAt(K.monsoon[season]), currentHeat: weatherAt(K.coastalAnomaly),
            current: !land && !lake ? [weatherAt(K.curU), weatherAt(K.curV)] : null,
            plate: P.plate[ci], basin: Hy.basinId[fi], flow: land ? Hy.q[fi] : 0,
            irrigation: land && Hy.q[fi] >= Hy.qth * 0.5 && Hy.irrigationReliability ? Hy.irrigationReliability[fi] / 255 : null,
            basinOutlet: outlet ? { kind: outlet.kind, lat: 90 - (Math.floor(outlet.cell / W) + 0.5) / H * 180,
                lon: (outlet.cell % W + 0.5) / W * 360 - 180 } : null,
            country: k, province: pr, dejure: Cv.dejureF ? Cv.dejureF[fi] : -1, dejureRoot: Cv.dejureRootF ? Cv.dejureRootF[fi] : -1, dejureKing: Cv.dejureKing && region ? Cv.dejureKing.of[region] : -1, species: Cv.speciesF ? Cv.speciesF[fi] : Cv.species[vi], culture: Cv.cultureF ? Cv.cultureF[fi] : Cv.culture[vi], language: Cv.languageF ? Cv.languageF[fi] : Cv.language[vi], religion: Cv.religionF ? Cv.religionF[fi] : Cv.religion[vi], nominal: Cv.nominal[vi],
            gov: gov / 255, govDays, tribe: Cv.tribe[vi], jimi: Cv.jimi ? Cv.jimi[vi] : -1, pop: land ? Cv.popDensity[vi] : 0, populationMap: populationRenderer && land ? populationRenderer.samplePopulation(gx, vRow, [0, 0])[0] : null, agri: land ? valueAt(Cv.agri) : 0, hab: land ? valueAt(Cv.hab) : 0, snow: Cl.snow[fi], frost: Cl.frost[fi], veg: land && Cl.veg ? G.Render.sampleGrid(Cl.veg, gx, W, row, W) / 255 : -1,
            soil: land ? G.Soil.sample(fields, fi) : null
        };
    }
    // ---------- 地图与人物共用的道路、渡运及越野导航 ----------
    let roadNet = null;
    function roadRoute(points, mode, year) {
        if (year != null) {
            if (!world.history)
                throw Error('请先载入该世界已有历史。');
            const navigate = G.Navigation.historyRouter(world.historySource || world);
            if (points.length !== 2)
                throw Error('历史旅程需要起点与终点。');
            const place = p => ({ kind: p.city == null ? 'rural' : 'city', id: p.city, x: p.x, y: p.y });
            return navigate(place(points[0]), place(points[1]), year, mode);
        }
        if (!roadNet)
            roadNet = G.Navigation.buildNetwork(atlas);
        return G.Navigation.route(roadNet, points, mode);
    }
    // ---------- 城市生成器：只读世界输入（town-input-v1），由城市 Worker 生成街区 ----------
    // ---------- 渐进瓦片：先发预览帧（关闭缩放细节，快数倍），再按横条带补全细节 ----------
    // 条带之间会让出控制权：取消的请求不再继续算，悬浮查询等消息也能及时处理
    const STRIP_JOBS = new Map(); // id -> job
    let stripTimer = 0;
    const STRIP_ROWS = 64;
    function scheduleStrips() { if (!stripTimer)
        stripTimer = setTimeout(runStrips, 0); }
    // 缩小与跨经线平移也要有完整底图，完整地表与条带在其后细化。
    function renderOverviewStep(job) {
        const req = job.req, first = !job.previewed, region = first ? req.firstFrame : req;
        const { w,h,x0,y0,s } = region;
        if (first && req.topic==='magic' && world.M && job.renderer===R) {
            const buf=G.Render.magicPreview(world,{...req,...region});
            job.previewed=true;
            job.post({type:'frame',id:job.id,w,h,buf,preview:true},[buf.buffer]);
            return false;
        }
        const band = first ? Math.max(12, Math.floor((req.topic === 'compo' ? 100000 : 220000) / w)) : STRIP_ROWS;
        const rows = Math.min(band, h - job.row);
        const overlap = req.topic === 'compo' ? Math.ceil(3 * Math.min(3, req.aux.dpr || 1)) : 0;
        const top = Math.min(job.row, overlap), bottom = Math.min(h - job.row - rows, overlap);
        const strip = job.renderer.render({ ...req, x0, y0: y0 + (job.row - top) * s, s,
            w, h: top + rows + bottom, preview: first, sharpOverview: first });
        job.pixels ||= new Uint8ClampedArray(w * h * 4);
        job.pixels.set(strip.subarray(top * w * 4, (top + rows) * w * 4), job.row * w * 4);
        job.row += rows;
        if (job.row < h) return false;
        const complete = !first || (s >= .9 && w === req.w && req.topic !== 'compo');
        job.post({ type: 'frame', id: job.id, w, h, buf: job.pixels, preview: !complete }, [job.pixels.buffer]);
        if (complete) return true;
        job.previewed = true;
        job.row = 0;
        job.pixels = null;
        return false;
    }
    function runStrips() {
        stripTimer = 0;
        let job = STRIP_JOBS.values().next().value;
        for (const queued of STRIP_JOBS.values()) {
            if (queued.req.overview && !queued.previewed) {
                job = queued;
                break;
            }
            // Start the first visible native band promptly, then share refinement time with the overview.
            if (job?.req.overview && queued.req.nativeBands && queued.row === 0) job = queued;
        }
        if (!job)
            return;
        STRIP_JOBS.delete(job.id);
        try {
            if (job.req.overview) {
                if (!renderOverviewStep(job)) STRIP_JOBS.set(job.id, job);
            } else if (!job.previewed) {
                job.previewed = true;
                const buf = job.renderer.render(Object.assign({}, job.req, { preview: true }));
                const mask = buf.surfaceMask;
                job.post({ type: 'frame', id: job.id, req: job.req, buf, mask, preview: true }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                STRIP_JOBS.set(job.id, job); // 预览已发，排到队尾继续细节条带
            }
            else {
                const pad = job.req.pad || 0, s = job.req.s;
                const n = Math.min(STRIP_ROWS, job.req.h - job.row);
                let buf = job.renderer.render(Object.assign({}, job.req, { h: n + 2 * pad, y0: job.req.y0 + (job.row - pad) * s })); // 条带自带 pad 圈（render 会再向外扩一圈）提供接缝上下文，裁剪后与整幅逐位一致
                let mask = buf.surfaceMask;
                if (pad) { // render 返回的已是裁剪后（req.w 宽）的图，pad 圈落在首尾各 pad 行；取中间内容行
                    const w2 = job.req.w, c2 = new Uint8ClampedArray(w2 * n * 4);
                    for (let r = 0; r < n; r++)
                        c2.set(buf.subarray((r + pad) * w2 * 4, (r + pad + 1) * w2 * 4), r * w2 * 4);
                    if (mask) {
                        const m2 = new Uint8ClampedArray(w2 * n * 4);
                        for (let r = 0; r < n; r++)
                            m2.set(mask.subarray((r + pad) * w2 * 4, (r + pad + 1) * w2 * 4), r * w2 * 4);
                        mask = m2;
                    }
                    buf = c2;
                }
                job.post({ type: 'strip', id: job.id, y: job.row, h: n, buf, mask }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                job.row += n;
                if (job.row < job.req.h)
                    STRIP_JOBS.set(job.id, job);
                else
                    job.post({ type: 'stripEnd', id: job.id });
            }
        }
        catch (err) {
            job.post({ type: 'error', id: job.id, requestType: 'render', message: String(err && err.stack || err) });
        }
        if (STRIP_JOBS.size)
            scheduleStrips();
    }
    // ---------- 生成后的覆盖层（等高线 / 风场 / 洋流 / 等压线 / 国界省界 / 专题注记）----------
    // 世界一建好就发 ready 让地图开始渲染，覆盖层拆成小块任务在后台分时推进：
    // 每个任务之间让出控制权，且瓦片渲染（STRIP_JOBS）优先，全部完成后一次送达主线程
    let OVERLAY_DATA = null, overlayPost = null;
    const OVERLAY_TASKS = [];
    let overlayTimer = 0;
    function scheduleOverlays() { if (!overlayTimer && overlayPost)
        overlayTimer = setTimeout(runOverlay, 0); }
    function runOverlay() {
        overlayTimer = 0;
        if (!overlayPost)
            return;
        if (Array.from(STRIP_JOBS.values()).some(job=>!job.previewed)) {
            overlayTimer = setTimeout(runOverlay, 20);
            return;
        } // 首张底图优先，图层与精绘交替，拖动时也能拿到国界和河流。
        if (!OVERLAY_TASKS.length) { // 全部完成：一次送达
            const p = overlayPost, data = OVERLAY_DATA;
            OVERLAY_DATA = null;
            overlayPost = null;
            if (p && data)
                p({ type: 'overlays', data });
            return;
        }
        try {
            OVERLAY_TASKS.shift()();
        }
        catch (err) {
            OVERLAY_TASKS.length = 0;
            const p = overlayPost;
            OVERLAY_DATA = null;
            overlayPost = null;
            if (p)
                p({ type: 'error', message: String(err && err.stack || err) });
            return;
        }
        scheduleOverlays();
    }
    // 首开只传地图、战史统计与折叠卡片需要的字段。完整军报和结算流水由当前世界持有。
    const historyJobs = new Map(), historyIds = new WeakMap();
    function campaignBrief(c) {
        const { id, attacker, defender, source, target, startTime, resultTime, endTime, objective, status,
            route, forces, battle, siege, naval, allies, control } = c;
        const brief = { id, attacker, defender, source, target, startTime, resultTime, endTime, objective, status };
        if (!forces) return brief;
        const force = f => ({ mobilized: f.mobilized, deaths: f.deaths });
        brief.forces = { attacker: force(forces.attacker), defender: force(forces.defender) };
        if (allies) brief.allies = allies;
        // 连续行军只需时点、阶段与双方进度，实际查询月份时才解出逐帧对象。
        const motion = brief.motion = [];
        for (const n of c.timeline)
            motion.push(n.at, n.phase, n.attacker.progress, n.attacker.active, n.defender.progress, n.defender.active);
        if (!battle) return brief;
        brief.battle = { kind: battle.kind };
        brief.route = { kind: route.kind, points: route.points };
        brief.control = { to: control.to };
        if (naval) brief.naval = { fought: naval.fought, won: naval.won };
        if (siege) brief.siege = { city: siege.city, fort: !!siege.fort, walls: !!siege.walls,
            outcome: siege.outcome, posture: siege.posture,
            garrison: { total: siege.garrison.total }, relief: { n: siege.relief.n } };
        if (c.tactics?.length) brief.tactics = c.tactics.map(t => t.id === 'ambush' ? { id: t.id, detail: t.detail } :
            t.id === 'supply-raid' ? { id: t.id, effect: { attackerShortage: t.effect?.attackerShortage } } : { id: t.id });
        return brief;
    }
    function sendHistoryBatch(id, post) {
        const job = historyJobs.get(id);
        if (!job)
            return;
        while (job.field < job.fields.length) {
            const key = job.fields[job.field], items = job.military[key];
            if (job.offset >= items.length) {
                job.field++;
                job.offset = 0;
                continue;
            }
            const batch = items.slice(job.offset, job.offset + (key === 'campaigns' ? 768 : 128));
            job.offset += batch.length;
            post({ type: 'historyChunk', id, key, data: key === 'campaigns' ? batch.map(campaignBrief) : batch });
            return;
        }
        historyJobs.delete(id);
        post({ type: 'history', id, done: true });
    }
    // ---------- 世界创作台的推演服务（不改动当前世界） ----------
    const half = (A, W, H) => {
        const w = W >> 1, hh = H >> 1, o = new Float32Array(w * hh);
        for (let y = 0; y < hh; y++)
            for (let x = 0; x < w; x++) {
                const a = A[2 * y * W + 2 * x], b = A[2 * y * W + 2 * x + 1], c = A[(2 * y + 1) * W + 2 * x], d = A[(2 * y + 1) * W + 2 * x + 1];
                o[y * w + x] = (a + b + c + d) / 4;
            }
        return o;
    };
    const geographicPotential = new WeakMap();
    function geographicFields(fields, cfg, progress) {
        const key = humanConfigKey(cfg), cached = geographicPotential.get(fields.Cl);
        if (cached?.key === key && cached.M === fields.M)
            return cached.values;
        const values = G.Society.run(fields.P, fields.Cl, fields.Hy, stageConfig(cfg, 's'), progress, { M: fields.M, geographyOnly: true });
        geographicPotential.set(fields.Cl, { key, M: fields.M, values });
        return values;
    }
    function currentCell(cv, city) {
        return Math.max(0, Math.min(cv.H - 1, Math.floor(city.y / 2))) * cv.W +
            ((Math.floor(city.x / 2) % cv.W) + cv.W) % cv.W;
    }
    // The recorded census already contains the original urban inhabitants.
    // Remove only the difference at their original location, then put urban
    // additions at today's actual site. Restart this calculation from history
    // every time, including when restoring or reverting a saved edit.
    function currentPopulation(world, base, geography) {
        const cv = world.Cv, h = base.hist, R = world.Hc.R, delta = new Map();
        function add(city, sign) {
            if (!city.pop || city.tier === 'site')
                return;
            const i = currentCell(cv, city);
            delta.set(i, (delta.get(i) || 0) + sign * city.pop);
        }
        for (const city of base.cities)
            add(city, -1);
        for (const city of cv.cities)
            add(city, 1);
        for (const [i, n] of delta)
            if (!n)
                delta.delete(i);
        if (!delta.size && !geography) {
            cv.popDensity = base.popDensity;
            cv.populationDensitySmoothed = base.populationDensitySmoothed;
            for (const key of Object.keys(base.stats))
                if (key === 'population' || key.startsWith('populationDensity'))
                    cv.stats[key] = base.stats[key];
            return false;
        }
        const current = geography || h, regions = R.regionOf;
        let additions = 0, removals = 0;
        for (const n of delta.values()) {
            if (n > 0)
                additions += n;
            else
                removals -= n;
        }
        let remaining = Math.max(0, base.stats.population - removals);
        cv.popDensity = geography ? new Float32Array(h.N) : base.popDensity.slice();
        if (geography || removals) {
            const totals = new Float64Array(R.nR + 1), census = world.Hc.Pol.human.snapshots.at(-1);
            for (let r = 1; r <= R.nR; r++)
                for (let j = census.offsets[r]; j < census.offsets[r + 1]; j++)
                    totals[r] += census.population[j];
            for (const [i, n] of delta)
                if (n < 0 && regions[i])
                    totals[regions[i]] = Math.max(0, totals[regions[i]] + n);
            const weight = geography ? new Float64Array(R.nR + 1) : R.weight;
            if (geography)
                for (let i = 0; i < h.N; i++)
                    if (regions[i] && current.land[i] && !current.ice[i])
                        weight[regions[i]] += current.weight[i];
            G.HistoryApply.distributePopulation(cv, { ...h, weight: current.weight, area: current.area }, { ...R, weight }, totals);
            let distributed = 0;
            for (let i = 0; i < h.N; i++) {
                if (!current.land[i] || current.ice[i])
                    cv.popDensity[i] = 0;
                distributed += cv.popDensity[i] * current.area[Math.floor(i / h.W)];
            }
            if (!distributed)
                remaining = 0;
            const factor = distributed ? remaining / distributed : 0;
            for (let i = 0; i < h.N; i++)
                cv.popDensity[i] *= factor;
        }
        // Editor cities occupy the fine dry mask. A real coastal settlement may
        // fall in a population cell whose sampled center lies offshore.
        const settledCoasts = new Set();
        for (const [i, n] of delta)
            if (n > 0) {
                cv.popDensity[i] += n / current.area[Math.floor(i / h.W)];
                if (!current.land[i] || current.ice[i])
                    settledCoasts.add(i);
            }
        cv.stats.population = Math.round(remaining + additions);
        populationDensityScale(cv, settledCoasts);
        return true;
    }
    function refreshAdministration(world, base, geography, affected, changedCells, realms = new Set()) {
        const cv = world.Cv, h = base.hist || world.authoredGeography, current = geography || h, { N, W, cellKm } = h;
        const D = G.HistoryAdministration;
        // 沿用分省的治理半径。松散诸部用该政体已标出的直辖范围，交通速度照时代计算。
        const limits = cv.countries.map(c => {
            const profile = G.RegimeProvinces.PROFILE[G.AdminSys.classOfCountry(c)];
            const range = c.loose ? c.gradKm / cv.admin.walk : profile?.cap;
            return (c.regimeOverride || world.authoredGeography) && range > 0 ? Math.min(range,cv.admin.response) : cv.admin.response;
        });
        const direct = new Set(), fallback = new Map();
        const district = i => cv.province[i] >= 0 ? cv.province[i] : -2-cv.country[i];
        // 底稿可只画国家。行政中心用于估算路程，不据此新建城市、省份或指定首都。
        const capitals = cv.countries.map(c => cv.cities[c.capital]);
        for (const city of cv.cities) {
            const k = city.country;
            if (k < 0 || city.tier === 'site' || city.ruined || cv.countries[k]?.capital >= 0) continue;
            if (!capitals[k] || city.pop > capitals[k].pop) capitals[k] = city;
        }
        const centers = cv.countries.map((c,k) => {
            const pole = capitals[k] || (Number.isFinite(c.lx) && Number.isFinite(c.ly) ? {x:c.lx,y:c.ly} : null);
            const i = pole ? currentCell(cv,pole) : -1;
            if (c.gradKm && (c.regimeOverride || !(c.gradCell>=0))) c.gradCell = i;
            return i;
        });
        const tier = new Uint8Array(N), legs = new Map(), walk = new Float32Array(N), road = new Float32Array(N);
        const cell = (x, y) => currentCell(cv, { x, y });
        function trace(line, visit) {
            let km = 0;
            for (let i = 2; i < line.length; i += 2) {
                let dx = line[i] - line[i - 2];
                dx -= Math.round(dx / (W * 2)) * W * 2;
                const dy = line[i + 1] - line[i - 1], n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
                const row = Math.max(0, Math.min(h.H - 1, Math.floor((line[i - 1] + line[i + 1]) / 4)));
                km += Math.hypot(dx * h.cosL[row], dy) * cellKm / 2;
                if (visit)
                    for (let j = 0; j <= n; j++)
                        visit(cell(line[i - 2] + dx * j / n, line[i - 1] + dy * j / n));
            }
            return km;
        }
        for (const [k, v] of [['local', 1], ['regional', 2], ['trunk', 3]])
            for (const line of cv.roads[k])
                trace(line, i => { tier[i] = Math.max(tier[i], v); });
        cv.roads.sea.forEach((line, i) => {
            const s = cv.roadSources?.sea?.[i];
            if (!s || s.needsRebuild || s.cityA == null || s.cityB == null)
                return;
            const a = cv.cities[s.cityA], b = cv.cities[s.cityB];
            if (!a || !b)
                return;
            const x = currentCell(cv, a), y = currentCell(cv, b), days = trace(line) / cv.admin.sea;
            for (const [from, to] of [[x, y], [y, x]]) {
                if (!legs.has(from))
                    legs.set(from, []);
                legs.get(from).push([to, days]);
            }
        });
        const days = cv.govDays = base.govDays.slice(), gov = cv.gov = base.gov.slice(), distance = new Float64Array(N).fill(Infinity);
        const queue = new G.HistoryRegions.Heap(1024);
        for (let i = 0; i < N; i++) {
            const p = cv.province[i];
            const k = cv.country[i];
            if (!geography && !affected.has(p) && !changedCells[i] && !realms.has(k)) continue;
            gov[i] = 0;
            days[i] = Infinity;
            if (!current.land[i] || current.ice[i] || k < 0 || p>=0 && cv.provinces[p]?.country!==k) continue;
            const country = cv.countries[k];
            if (country.gradKm && !(country.gradCell>=0)) country.gradCell=i;
            if (p<0) direct.add(k);
            if (p<0 || !(cv.provinces[p].seat>=0)) {
                const d=district(i), province=cv.provinces[p];
                const pole=province && Number.isFinite(province.lx) && Number.isFinite(province.ly)
                    ? currentCell(cv,{x:province.lx,y:province.ly}) : centers[k];
                if (!fallback.has(d) || i===centers[k] || (i===pole && fallback.get(d)!==centers[k])) fallback.set(d,i);
            }
            const edge = { km: 1, rough: 4 * current.eN[i] + 20 * current.slopeN[i] };
            walk[i] = D.landDays(edge, cv.admin, false);
            road[i] = D.landDays(edge, cv.admin, true);
        }
        cv.directCountries = direct;
        const seatCells = [], sites = new Map(cv.cities.filter(c => c.tier === 'site').map(c => [c.baseIndex, c]));
        for (const p of affected) {
            const provincial = cv.provinces[p];
            let seat = cv.cities[provincial.seat];
            if (!seat) {
                const site = sites.get(base.provinces[provincial.baseIndex]?.seat);
                if (!site)
                    continue;
                const x = (Math.floor(site.x) % world.P.W + world.P.W) % world.P.W, f = Math.floor(site.y) * world.P.W + x;
                if (cv.provinceF[f] !== p)
                    continue;
                seat = site;
            }
            const i = currentCell(cv, seat), budget=limits[provincial.country];
            fallback.delete(p);
            seatCells.push(i);
            if (cv.province[i] === p && current.land[i] && !current.ice[i]) {
                distance[i] = 0;
                queue.push(i, 0);
                continue;
            }
            // A fine-grid promontory or small island can contain the seat although
            // the coarse center falls offshore. Connect only across its actual land.
            const y0 = Math.floor(i / W), FW = world.P.W;
            for (let k = 0; k < 8; k++) {
                const j = h.NB[i * 8 + k];
                if (j < 0 || !walk[j] || cv.province[j] !== p)
                    continue;
                let dx = (j % W + .5) - seat.x / 2;
                dx -= Math.round(dx / W) * W;
                const dy = (Math.floor(j / W) + .5) - seat.y / 2;
                const steps = Math.max(1, Math.ceil(4 * Math.max(Math.abs(dx), Math.abs(dy))));
                let inside = true;
                for (let n = 0; n <= steps; n++) {
                    const x = (Math.floor(seat.x + 2 * dx * n / steps) % FW + FW) % FW, y = Math.floor(seat.y + 2 * dy * n / steps);
                    if (cv.provinceF[y * FW + x] !== p) {
                        inside = false;
                        break;
                    }
                }
                const cost = Math.hypot(dx * h.cosL[y0], dy) * cellKm * walk[j];
                if (inside && cost <= budget && cost < distance[j]) {
                    distance[j] = cost;
                    queue.push(j, cost);
                }
            }
        }
        for (const i of fallback.values()) {
            distance[i]=0;
            queue.push(i,0);
        }
        function relax(i, j, d) {
            if (j < 0 || !walk[j] || cv.country[j] !== cv.country[i] || cv.province[j] !== cv.province[i] || d > limits[cv.country[i]] || d >= distance[j])
                return;
            distance[j] = d;
            queue.push(j, d);
        }
        while (queue.n) {
            const i = queue.pop(), d = queue.top;
            if (d !== distance[i])
                continue;
            gov[i] = D.control(d, limits[cv.country[i]]);
            days[i] = d;
            const cos = h.cosL[Math.floor(i / W)];
            for (let k = 0; k < 8; k++) {
                const j = h.NB[i * 8 + k];
                if (j < 0)
                    continue;
                const len = cellKm * (k === 1 || k === 6 ? 1 : k === 3 || k === 4 ? cos : Math.hypot(1, cos));
                const costs = tier[i] && tier[j] ? road : walk;
                relax(i, j, d + len * .5 * (costs[i] + costs[j]));
            }
            for (const [j, days] of legs.get(i) || [])
                relax(i, j, d + days);
        }
        for (const i of seatCells) {
            gov[i] = 255;
            days[i] = 0;
        }
        cv.roadTier = tier;
    }
    // 现世改地后重新定位魔法胜景，原推演的历史场址仍由 historySource 保存。
    function refreshMagicSites(world) {
        if (!world.M) return;
        const cv = world.Cv;
        const fixed = (cv.naturals || []).filter(n => n.cat !== 'magic');
        const sites = G.NaturalWonders.build(world).filter(n => n.cat === 'magic');
        for (const site of sites)
            if (site.metrics.ancient) G.NaturalWonders.linkAncientCities(site, cv.cities);
        cv.naturals = fixed.concat(sites);
        G.MagicCivil.cities(world, G.MagicCivil.region(world), cv.wonders || []);
    }
    function refreshAuthored(world) {
        const cv = world.Cv, geo = world.potential, metrics = world.authoredGeography;
        for (const key of ['agri', 'hab', 'land', 'ice', 'oceanCoast'])
            cv[key] = geo[key];
        cv.popDensity = new Float32Array(metrics.N);
        let population = 0, landArea = 0, freeLand = 0, inhabited = 0, independent = 0;
        cv.countries.forEach(c => { c.pop = 0; c.area = 0; });
        const settled = new Set();
        for (const city of cv.cities) {
            const n = city.pop || 0, i = currentCell(cv, city);
            if (n) {
                settled.add(i);
                cv.popDensity[i] += n / metrics.area[Math.floor(i / cv.W)];
                population += n;
            }
            if (city.country >= 0)
                cv.countries[city.country].pop += n;
        }
        const { P, Hy } = world;
        for (let y = 0; y < P.H; y++) {
            const area = 2 * Math.PI * metrics.R ** 2 / P.W * (Math.sin((.5 - y / P.H) * Math.PI) - Math.sin((.5 - (y + 1) / P.H) * Math.PI));
            let dry = 0, free = 0;
            for (let x = 0; x < P.W; x++) {
                const i = y * P.W + x;
                if (P.elev[i] > 0 && !Hy.lake[i]) {
                    dry++;
                    if (cv.countryF[i] < 0)
                        free++;
                    else cv.countries[cv.countryF[i]].area += area;
                }
            }
            landArea += area * dry;
            freeLand += area * free;
        }
        cv.countries.forEach(c => c.area = Math.round(c.area));
        for (const i of settled) {
            const area = metrics.area[Math.floor(i / cv.W)];
            inhabited += area;
            if (cv.country[i] < 0)
                independent += area;
        }
        for (const [field, rows] of [[cv.countryF, cv.countries], [cv.provinceF, cv.provinces]]) {
            if (!rows.length)
                continue;
            G.Borders.anchors(field, world.P.W, rows.length).forEach((a, i) => {
                if (a) {
                    rows[i].lx = a.x;
                    rows[i].ly = a.y;
                    rows[i].lsize = a.size;
                }
                else {
                    delete rows[i].lx;
                    delete rows[i].ly;
                    delete rows[i].lsize;
                }
            });
        }
        Object.assign(cv.stats, { population, popRange: [population, population], supportRange: geo.supportRange, landArea: Math.round(landArea),
            tribalShare: freeLand / Math.max(1, landArea), independentInhabitedShare: independent / Math.max(1, inhabited),
            cultures: cv.cultures.length, languages: cv.languages.length, religions: cv.religions.length,
            roads: cv.roads.trunk.length + cv.roads.regional.length + cv.roads.local.length, seaRoutes: cv.roads.sea.length });
        populationDensityScale(cv, settled, metrics.area);
        refreshAdministration(world, cv, geo, new Set(cv.provinces.keys()));
        refreshMagicSites(world);
    }
    function refreshCurrentTopics(world) {
        const cv = world.Cv, base = world.historyCv;
        if (!base)
            return;
        const geography = world.potential, h = base.hist;
        if (geography)
            for (const k of ['agri', 'hab', 'land', 'ice', 'oceanCoast'])
                cv[k] = geography[k];
        const populationChanged = currentPopulation(world, base, geography);
        const affected = new Set(), changedCells = new Uint8Array(h.N);
        const currentIndices = (rows, size) => {
            const indices = new Int32Array(size).fill(-1);
            rows.forEach((row, i) => { const k = row.baseIndex; if (Number.isInteger(k) && k >= 0 && indices[k] === -1)
                indices[k] = i; });
            return indices;
        };
        const oldToCountry = currentIndices(cv.countries, base.countries.length), oldToProvince = currentIndices(cv.provinces, base.provinces.length);
        let countriesChanged = cv.countries.length !== base.countries.length;
        for (let i = 0; i < cv.countryF.length; i++) {
            const a = cv.countryF[i], b = base.countryF[i], p = cv.provinceF[i], q = base.provinceF[i];
            const moved = b >= 0 ? oldToCountry[b] < 0 || oldToCountry[b] !== a : a !== b;
            const provinceMoved = q >= 0 ? oldToProvince[q] < 0 || oldToProvince[q] !== p : p !== q;
            if (moved)
                countriesChanged = true;
            if (moved || provinceMoved) {
                const y = Math.floor(i / world.P.W), x = i - y * world.P.W;
                changedCells[(y >> 1) * cv.W + (x >> 1)] |= moved ? 2 : 1;
                if (p >= 0)
                    affected.add(p);
                if (q >= 0 && oldToProvince[q] >= 0)
                    affected.add(oldToProvince[q]);
            }
        }
        // Preserve recorded claims and coarse administration away from edited
        // fine pixels. A new majority projection can differ along the old border.
        for (let i = 0; i < h.N; i++) {
            if (!changedCells[i]) {
                const k = base.country[i], p = base.province[i];
                cv.country[i] = k < 0 ? k : oldToCountry[k];
                cv.province[i] = p < 0 ? p : oldToProvince[p];
            }
            if (!(changedCells[i] & 2)) {
                const k = base.nominal[i];
                cv.nominal[i] = k < 0 ? k : oldToCountry[k];
            }
        }
        const roadsChanged = ['local', 'regional', 'trunk', 'sea'].some(k => cv.roads[k].length !== base.roads[k].length || cv.roads[k].some((line, i) => !equalRaster(line, base.roads[k][i])));
        function movedPort(id) {
            const city = cv.cities[id], previous = city && base.cities[city.baseIndex];
            return city && (!previous || previous.x !== city.x || previous.y !== city.y);
        }
        const portsChanged = cv.roadSources?.sea?.some(s => s.needsRebuild || movedPort(s.cityA) || movedPort(s.cityB));
        const realms = new Set();
        cv.countries.forEach((c,k) => {
            const old = base.countries[c.baseIndex];
            const seat = cv.cities[c.capital], previous = base.cities[old?.capital];
            const moved = seat ? !previous || seat.baseIndex!==old.capital || currentCell(cv,seat)!==currentCell(base,previous) : !!previous;
            if (!old || c.regimeOverride || old.regimeOverride || moved || (c.gradKm && !(c.gradCell>=0)))
                realms.add(k);
        });
        const presentCities = new Map(cv.cities.map(c => [c.baseIndex, c]));
        cv.provinces.forEach((p, i) => {
            const s = cv.cities[p.seat], old = base.provinces[p.baseIndex], before = base.cities[old?.seat];
            // The historical engine can anchor a district at a site that isn't an
            // editable city. Preserve its recorded governance on an untouched import.
            const origin = presentCities.get(old?.seat);
            const recordedOnly = !s && origin?.tier === 'site' && before && origin.x === before.x && origin.y === before.y;
            const seatChanged = !recordedOnly && (s?.baseIndex !== (before ? old.seat : undefined) || s && before && currentCell(cv, s) !== currentCell(base, before));
            if (geography || roadsChanged || portsChanged || !old || seatChanged || realms.has(p.country))
                affected.add(i);
        });
        cv.recalculatedProvinces = affected.size ? affected : null;
        if (affected.size || realms.size || countriesChanged || geography || roadsChanged)
            refreshAdministration(world, base, geography, affected, changedCells, realms);
        else {
            cv.directCountries = base.directCountries;
            cv.govDays = base.govDays;
            cv.gov = base.gov;
            cv.roadTier = base.roadTier;
        }
        G.CreationCurrent.reconcile(world, base, geography, countriesChanged);
        if (!roadsChanged && !geography)
            cv.bridges = base.bridges;
        const domain = geography?.domain || h.domain, recount = countriesChanged || geography || populationChanged;
        let claim = 0, tribal = 0, inhabited = 0, independent = 0;
        if (recount)
            for (let i = 0; i < h.N; i++)
                if (domain[i]) {
                    const a = h.area[Math.floor(i / h.W)], free = cv.country[i] < 0;
                    claim += a;
                    if (free)
                        tribal += a;
                    if (cv.popDensity[i] > 0) {
                        inhabited += a;
                        if (free)
                            independent += a;
                    }
                }
        for (const key of ['cultures', 'languages', 'religions'])
            cv.stats[key] = cv[key].length === base[key].length ? base.stats[key] : cv[key].length;
        Object.assign(cv.stats, {
            roads: roadsChanged ? cv.roads.trunk.length + cv.roads.regional.length + cv.roads.local.length : base.stats.roads,
            seaRoutes: roadsChanged ? cv.roads.sea.length : base.stats.seaRoutes, bridges: cv.bridges.length,
            landArea: geography ? Math.round(claim) : base.stats.landArea, tribalShare: recount ? tribal / Math.max(1, claim) : base.stats.tribalShare,
            independentInhabitedShare: recount ? independent / Math.max(1, inhabited) : base.stats.independentInhabitedShare
        });
    }
    // A stem's numerical index belongs to one drainage network. Keep historical names
    // at surviving outlets instead of assigning them to unrelated newly indexed rivers.
    function updatedRiverNames(original, Hy) {
        const old = original.Hy.rivers, rv = Hy.rivers, W = original.P.W;
        const outlet = (network, stem) => {
            const k = (network.offs[stem.r[0] + 1] - 1) * 7;
            return [network.pts[k], network.pts[k + 1]];
        };
        const cells = new Map(), taken = new Set(), span = 4, nx = Math.ceil(W / span);
        const key = (x, y) => y * nx + (x % nx + nx) % nx;
        for (const [i, st] of rv.stems.entries()) {
            const [x, y] = outlet(rv, st), k = key(Math.floor(x / span), Math.floor(y / span));
            if (!cells.has(k))
                cells.set(k, []);
            cells.get(k).push({ i, x, y });
        }
        return original.Cv.riverNames.map(rn => {
            const prior = old.stems[rn.stem], [x, y] = prior ? outlet(old, prior) : [rn.x, rn.y];
            let target = -1, best = span * span;
            const cx = Math.floor(x / span), cy = Math.floor(y / span);
            for (let yy = cy - 1; yy <= cy + 1; yy++)
                for (let xx = cx - 1; xx <= cx + 1; xx++) {
                    for (const p of cells.get(key(xx, yy)) || []) {
                        if (taken.has(p.i) || rv.stems[p.i].mouth !== (prior?.mouth || 'ocean'))
                            continue;
                        let dx = p.x - x;
                        dx -= Math.round(dx / W) * W;
                        const dist = dx * dx + (p.y - y) * (p.y - y);
                        if (dist < best) {
                            best = dist;
                            target = p.i;
                        }
                    }
                }
            if (target < 0)
                return { ...rn, offRiver: true, stem: undefined };
            taken.add(target);
            const st = rv.stems[target];
            let [ax, ay] = outlet(rv, st);
            if (rn.minor) {
                let mid = Math.floor(st.r.reduce((n, r) => n + rv.offs[r + 1] - rv.offs[r], 0) / 2);
                for (let j = st.r.length - 1; j >= 0; j--) {
                    const r = st.r[j], n = rv.offs[r + 1] - rv.offs[r];
                    if (mid < n) {
                        const k = (rv.offs[r] + mid) * 7;
                        ax = rv.pts[k];
                        ay = rv.pts[k + 1];
                        break;
                    }
                    mid -= n;
                }
            }
            return { ...rn, stem: target, x: ax, y: ay, tier: st.tier, km: st.km };
        });
    }
    function riverFields(ground,cfg,progress) {
        const { P,K,M } = ground;
        const Cl = G.Climate.derive(P,K,stageConfig(cfg,'c'),progress);
        const Hy = G.Hydro.simulate(P,Cl,stageConfig(cfg,'t'),progress);
        const fields = { P,K,Cl,Hy,cfg };
        editedMagic(fields,M);
        Cl.Ts = Cl.Ps = null;
        return fields;
    }
    function prepareCurrentWorld(base, input, progress = () => { }) {
        const elev = base.cfg.earthReference ? null : input.currentElevation;
        let physical = base;
        if (elev && (!(elev instanceof Float32Array) || elev.length !== base.P.W * base.P.H || input.W * 2 !== base.P.W || input.H * 2 !== base.P.H || input.seed !== base.cfg.seed))
            throw Error('当前地图与地形草稿不一致');
        // 手绘河流（1.6.3）：草稿带来的河流与当前世界不同，也要重算水系
        const rivers = base.cfg.earthReference ? null : input.riverEdits !== undefined ? (input.riverEdits.length ? input.riverEdits : null) : (base.cfg.riverEdits || null);
        const riversChanged = JSON.stringify(rivers) !== JSON.stringify(base.cfg.riverEdits || null);
        const cfg = riversChanged ? { ...base.cfg } : base.cfg;
        if (riversChanged) {
            if (rivers)
                cfg.riverEdits = rivers;
            else
                delete cfg.riverEdits;
        }
        const original = base.historySource || base, ground = base.terrainBase || original; // terrainBase：重摇过的编辑世界，地势改动始终相对程序原图
        if (riversChanged && (!elev || equalRaster(elev, ground.P.elev)) && (!input.outlineLakes || equalRaster(input.outlineLakes, ground.P.outlineLakes || ground.Hy.lake))) {
            // 只改了河流、地形仍是程序原图：与重新打开这颗星球时一样，在原图上按新河流重算气候与水系
            const fields = riverFields(ground,cfg,progress);
            fields.Hy.riversView ||= riversForView(fields.P, fields.Hy);
            const potential = geographicFields(fields, cfg, progress);
            physical = { ...base, ...fields, potential, historySource: original };
        }
        else if (riversChanged || elev && (!equalRaster(elev, base.P.elev) || input.outlineLakes && !equalRaster(input.outlineLakes, base.P.outlineLakes || base.Hy.lake))) {
            // Replay against the original hydrology, including lake edits, exactly as when first applied.
            const fields = editorNatureFields({ cfg, physicalElev: elev || base.P.elev, outlineLakes: input.outlineLakes || base.P.outlineLakes, baseWorld: ground }, progress);
            fields.Hy.riversView ||= riversForView(fields.P, fields.Hy);
            const potential = geographicFields(fields, cfg, progress);
            physical = { ...base, ...fields, potential, historySource: original };
        }
        const land = Uint8Array.from(physical.P.elev, (z, i) => +(z > 0 && !physical.Hy.lake[i]));
        const next = G.CreationCurrent.prepare(physical, { ...input, human: { ...input.human, land } });
        next.history = null; // 终年政权、宗主关系等以刚提交的版本为准。
        if (physical !== base)
            next.Cv.riverNames = updatedRiverNames(physical.historySource, physical.Hy);
        if (next.authoredGeography)
            refreshAuthored(next);
        else {
            refreshCurrentTopics(next);
            if (physical !== base) refreshMagicSites(next);
        }
        return next;
    }
    function creationLakePreview(m, post) {
        const C = G.Creation, source = m.base && world, W = m.doc.W * 2, H = m.doc.H * 2;
        if (m.base && (!source || source.P.W !== W || source.P.H !== H || m.doc.seed !== source.cfg.seed))
            throw Error('当前地图与湖泊草稿不一致');
        const base = source && { ...m.base, full: source.P.elev, fullW: W, fullH: H, lakes: source.Hy.lake, display: source.Hy.dispElev };
        const { elev } = base ? C.composite(m.doc, base) : C.fullRaster(m.doc);
        const outline = !!(m.hasLakeOutline || m.doc.generatedLakes);
        const marked = outline ? C.outlineLakes(m.doc, elev, base) : base ? G.TerrainImport.editedLakes(elev, W, H, base.full, base.lakes) : G.TerrainImport.inlandLakes(elev, W, H);
        brushLakes = null;
        // 空白创作的精细高程同时用于预览和换层，不在主线程重复合成同一张图。
        const raster = base ? null : { W, H, elev, outlineLakes: outline ? marked : undefined };
        if (!marked.some(Boolean) && !base?.lakes.some(Boolean)) {
            post({ type: m.type, id: m.id, data: null, raster }, base ? [] : [elev.buffer]);
            return;
        }
        const origin = base && { before: base.full, lake: base.lakes, surface: base.display || base.full, bedShift: source.Hy.lakeBedShift };
        const projection = G.Hydro.authoredLakePreview(elev, W, H, marked, origin, outline);
        const { lake, surface, lakeRel, lakeNear, lakeLv } = projection;
        G.Hydro.bindLakeGeometry(lakeRel);
        // Drawn lakes use the full depth ramp at every scale, as in the published map.
        const depth = G.Render.lakeDepth(lake, source?.Hy.lakeSize, W, H, marked);
        let bounds = null, affectedLakes;
        if (base) {
            let left = W, top = H, right = -1, bottom = -1;
            const reached = new Set(), queue = [];
            const enqueue = i => {
                if ((lake[i] || base.lakes[i]) && !reached.has(i)) {
                    reached.add(i);
                    queue.push(i);
                }
            };
            for (let i = 0; i < lake.length; i++)
                if (lake[i] !== base.lakes[i] || lake[i] && surface[i] !== base.display[i] || (elev[i] > 0) !== (base.full[i] > 0)) {
                    const x = i % W, y = (i / W) | 0;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                    enqueue(i);
                }
            // Repaint the entire affected water body. Otherwise its unchanged
            // half can show the published lake ink through the preview patch.
            for (let at = 0; at < queue.length; at++) {
                const i = queue[at], x = i % W, y = Math.floor(i / W), row = y * W;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
                enqueue(row + (x + W - 1) % W);
                enqueue(row + (x + 1) % W);
                if (y > 0) enqueue(i - W);
                if (y + 1 < H) enqueue(i + W);
            }
            if (right >= left)
                bounds = [(left - 5) / 2, (top - 5) / 2, (right + 6) / 2, (bottom + 6) / 2];
            affectedLakes = Int32Array.from(queue);
            brushLakes = { base: world, key: m.id, lake, surface, rel: lakeRel, lakeNear, lakeLv, depth, outlineLakes: outline ? marked : null };
        }
        const data = { key: m.id, lake, surface, lakeRel, lakeNear, lakeLv, depth, bounds, affectedLakes };
        post({ type: m.type, id: m.id, data, raster }, base ? [] : [...new Set([elev.buffer, lake.buffer, surface.buffer, lakeRel.buffer, lakeNear.buffer, lakeLv.buffer, depth.buffer])]);
    }
    function creationRebuildTerrain(m, post) {
        const d = m.doc, C = G.Creation;
        if (!m.base) {
            const { elev } = C.fullRaster(d), lakes = d.generatedLakes && C.outlineLakes(d, elev);
            const land = lakes ? Uint8Array.from(elev, (z, i) => +(z > 0 && !lakes[i])) : Uint8Array.from(elev, z => +(z > 0));
            post({ type: m.type, id: m.id, data: { elev, land } }, [elev.buffer, land.buffer]);
            return;
        }
        const old = world?.P;
        if (!old || old.W !== d.W * 2 || old.H !== d.H * 2 || m.base.T.length !== d.terrain.length || d.seed !== world.cfg.seed)
            throw new Error('当前地图与地形草稿不一致，请重新打开编辑器。');
        const { W, H } = old;
        const cached = terrainPreviews.get(m.key);
        const original = world.historySource || world, ground = world.terrainBase || original;
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        // 草稿里的手绘河流（1.6.3）替换当前世界的河流设定
        const rivers = Array.isArray(m.riverEdits) ? (m.riverEdits.length ? m.riverEdits : null) : (world.cfg.riverEdits || null);
        const cfg = { ...world.cfg };
        if (rivers)
            cfg.riverEdits = rivers;
        else
            delete cfg.riverEdits;
        let fields = cached?.base === world && JSON.stringify(cached.fields.cfg?.riverEdits || null) === JSON.stringify(rivers) ? cached.fields : null;
        if (!fields) {
            const base = { ...m.base, full: old.elev, fullW: W, fullH: H, lakes: world.Hy.lake, display: world.Hy.dispElev };
            const physicalElev = C.composite(d, base).elev;
            const outlineLakes = (m.hasLakeOutline || d.generatedLakes) ? C.outlineLakes(d, physicalElev, base) : undefined;
            fields = editorNatureFields({ cfg, physicalElev, outlineLakes, baseWorld: ground }, progress);
        }
        const { P: { elev }, Hy } = fields;
        const land = Uint8Array.from(elev, (e, i) => +(e > 0 && !Hy.lake[i]));
        if (m.forApply) {
            // Applying uses the computed surface directly. Preview keys are for drawing.
            const data = { elev, land, outlineLakes: fields.P.outlineLakes, display: Hy.dispElev, lakes: Hy.lake };
            post({ type: m.type, id: m.id, data }, [land.buffer]);
            return;
        }
        Hy.riversView ||= riversForView(fields.P, Hy);
        const riverNames = updatedRiverNames(original, Hy);
        const Cv = { ...world.Cv, ...geographicFields(fields, world.cfg, progress), riverNames,
            countryF: Int32Array.from(world.Cv.countryF, (id, i) => land[i] ? (id === -2 ? -3 : id) : -2) };
        const previewWorld = { ...world, ...fields, Cv }, renderer = G.Render.create(previewWorld);
        const sea = clipCoast(contours(half(elev, W, H), W / 2, H / 2, [-5000, -3000, -1000, -200], 2), elev, W, H, 0.3).map(c => c.pts);
        const overlays = { zones: {} };
        pressureOverlays(fields.K, W, overlays, fn => fn());
        topicZones(fields.P, fields.Cl, Hy, Cv, riverNames, overlays.zones, fn => fn(), true, world.cfg);
        terrainPreviews.set(m.id, { renderer, base: world, fields, previewWorld });
        post({ type: m.type, id: m.id, data: { key: m.id, elev: Hy.dispElev || elev, land, sea, smallLakes: Hy.smallLakes,
                rivers: Hy.riversView, qth: Hy.qth, riverNames, basinCount: Hy.basinCount, basinPalette: renderer.pal.basin, ...weatherVectors(fields.K, fields.P, Hy), ...climateLegend(fields.P, fields.Cl, Hy), soilShare: Array.from(G.Soil.of({ P: fields.P, Cl: fields.Cl, Hy, cfg: world.cfg }).used), ...overlays } }, [land.buffer]);
    }
    // 保留生成或导入的原始物理格，编辑用的粗格从该高程派生。
    function creationTerrain(m, post) {
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        const P = G.Planet.build(stageConfig(m.cfg, 't'), progress, m.terrainRaster);
        const data = { full: P.elev, fullW: P.W, fullH: P.H };
        const buffers = [data.full.buffer];
        if (P.terrainImport?.lakes) {
            data.lakes = P.terrainImport.lakes;
            buffers.push(data.lakes.buffer);
        }
        post({ type: m.type, id: m.id, data }, buffers);
    }
    // 自然预演：按玩家的地形跑真实的气候与水文——河流、湖泊、年均温、年降水、生态群系都由计算得出
    function creationNature(m, post) {
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        const preview = terrainPreviews.get(m.previewKey);
        if (m.previewKey && (preview?.base !== world || natureConfigKey(m.cfg) !== natureConfigKey(world.cfg)))
            throw Error('地形预览已更新');
        if (preview && JSON.stringify(preview.fields.cfg?.riverEdits || null) !== JSON.stringify(m.cfg.riverEdits || null))
            throw Error('河流已改动，请重新预览');
        const fields = requestedNature(m, progress, preview?.fields), { P, Cl, Hy } = fields;
        const { W, H } = P, rv = Hy.riversView ||= riversForView(P, Hy);
        const land = Uint8Array.from(P.elev, (z, i) => +(z > 0 && !Hy.lake[i]));
        const potential = geographicFields(fields, m.cfg, progress);
        const data = { W, H, land, rivers: { ...rv, qth: Hy.qth }, rejectedRiverEdits: Hy.rejectedRiverEdits,
            tann: Cl.Tann, pann: Cl.Pann, biome: Cl.biome, lake: Hy.lake, lakeSurface: Hy.dispElev,
            seatScores: G.Society.provinceSeatScores({ ...potential, pot: potential.agri }) };
        post({ type: 'creationNature', id: m.id, data });
    }
    // 把当前世界导入创作台：地形与人文结果作为“自动生成”的底稿，玩家可以继续修改
    function editorMagicSites({P,M}) {
        return (M?.sites || []).map(({proto,x,y,metrics})=>{
            // 宏观地貌的题签可能偏离实际塑形中心。
            const shape=metrics.ancient && P.ancient?.[G.DataNaturals.ancientKinds.find(k=>proto==='magic-'+G.DataNaturals.ancientKeys[k])];
            return {kind:proto.slice(6),x:shape && shape.centerX!=null?shape.centerX+.5:x,
                y:shape && shape.centerY!=null?shape.centerY+.5:y,radius:metrics.radius};
        });
    }
    function creationExport(m, post) {
        if (!world) {
            post({ type: 'creationExport', id: m.id, data: null });
            return;
        }
        const data = m.elevOnly ? { W: world.P.W >> 1, H: world.P.H >> 1, seed: world.cfg.seed, radius: world.cfg.radius } : exportHuman(world.P, world.Cv, world.cfg, world.Hy);
        // 编辑时的底图细节：整幅原分辨率高程。改动按“原高程 + 改动量”叠加，没改的地方与地图逐格一致，改过的地方保留原有起伏细节
        data.full = Float32Array.from(world.P.elev);
        if(!m.elevOnly && world.P.magicBase) data.magicBase=world.P.magicBase;
        if(!m.elevOnly && world.M) data.magicSites=editorMagicSites(world);
        data.fullW = world.P.W;
        data.fullH = world.P.H;
        const buffers = [data.full.buffer];
        if (!m.elevOnly) {
            data.lakes = world.Hy.lake.slice();
            buffers.push(data.lakes.buffer);
        }
        if (!m.elevOnly) {
            data.elev = half(world.P.elev, world.P.W, world.P.H);
            buffers.push(data.elev.buffer, ...humanExportBuffers(data));
        }
        if (!m.elevOnly && world.Hy.dispElev && world.Hy.dispElev !== world.P.elev) {
            data.display = Float32Array.from(world.Hy.dispElev);
            buffers.push(data.display.buffer);
        }
        post({ type: 'creationExport', id: m.id, data }, buffers);
    }
    // 按轮廓生成地形：用世界生成器的地形引擎（受约束的假想板块 + 水力侵蚀），海岸线、岛屿、湖泊受保护，只重塑陆地起伏与海底
    function creationRelief(m, post) {
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        const P = G.Planet.buildFromOutline(stageConfig(m.cfg, 't'), m.heightmap, progress);
        post({ type: m.type, id: m.id, data: { full: P.elev, lakes: P.lakeSeed, fullW: P.W, fullH: P.H } }, [P.elev.buffer, P.lakeSeed.buffer]);
    }
    // 编辑器的自然阶段读取当前世界，或在草稿的物理高程上运行世界生成器。
    function editorNatureFields(m, progress) {
        const cfg = m.cfg;
        if (m.useCurrentNature) {
            if (!world || natureConfigKey(cfg) !== natureConfigKey(world.cfg))
                throw Error('当前世界与编辑底稿的生成参数不一致，请重新打开编辑器');
            if (!equalRaster(m.referenceElev, world.P.elev))
                throw Error('当前世界地形已变化，请重新打开编辑器');
            return { P: world.P, K: world.K, Cl: world.Cl, Hy: world.Hy, M: world.M, cfg };
        }
        const hm = m.heightmap, source = m.baseWorld || world?.terrainBase || world?.historySource || world;
        const base = m.physicalElev ? source?.P : null;
        const srcHy = m.physicalElev ? source?.Hy : null;
        if (m.physicalElev && (!base || !srcHy || cfg.W !== base.W || cfg.H !== base.H ||
            !m.baseWorld && (natureConfigKey(cfg) !== natureConfigKey(world.cfg) || !equalRaster(m.referenceElev, world.P.elev)))) {
            throw Error('原始地图与地形草稿不一致，请重新打开编辑器');
        }
        const elev = m.physicalElev || hm?.elev, outlineLakes = m.outlineLakes || hm?.outlineLakes;
        if (!(elev instanceof Float32Array) || elev.length !== cfg.W * cfg.H)
            throw Error('缺少完整物理高程');
        const naturalCfg = base ? (m.baseWorld ? cfg : world.cfg) : { ...cfg, creationTerrain: true,
            terrainInput: G.Creation.heightmapManifest(hm, { hash: '0'.repeat(64), name: 'creation.png', mime: 'image/png', byteLength: 64 }) };
        // 手绘河流总跟着这次请求的设定（编辑器里的草稿），不沿用原世界的
        const rivers = cfg.riverEdits?.length ? cfg.riverEdits : null;
        const key = JSON.stringify([natureConfigKey(naturalCfg), naturalCfg.creationTerrain, naturalCfg.terrainInput, rivers]);
        if (editorNature && editorNature.base === base && editorNature.srcHy === srcHy && editorNature.key === key &&
            equalRaster(editorNature.elev, elev) && equalRaster(editorNature.lakes, outlineLakes)) {
            return { ...editorNature.fields, cfg };
        }
        editorNature = null;
        // 河流预览和提交使用同一份季节场，防止以加过热的火原为底再推一次气候。
        if (base && source.M?.shaped && equalRaster(elev, base.elev) &&
            (!outlineLakes || equalRaster(outlineLakes, base.outlineLakes || srcHy.lake))) {
            const fields=riverFields(source,cfg,progress);
            editorNature={base,srcHy,key,elev,lakes:outlineLakes,fields};
            return fields;
        }
        let P;
        if (base) {
            let minE = Infinity, maxE = -Infinity;
            for (const z of elev) {
                if (!Number.isFinite(z))
                    throw Error('地形包含无效高程');
                minE = Math.min(minE, z);
                maxE = Math.max(maxE, z);
            }
            P = { ...base, elev, minE, maxE, outlineLakes, editedLakes: outlineLakes || G.TerrainImport.editedLakes(elev, base.W, base.H, base.elev, srcHy.lake) };
            G.TerrainImport.bind(P);
        }
        else {
            P = G.Planet.build(stageConfig(naturalCfg, 't'), progress, hm);
            if(naturalCfg.magic?.enabled && naturalCfg.magic.terrain) {
                prepareMagicTerrain(P,naturalCfg);
                const {fields}=naturalWorld(P,naturalCfg,progress,null,true);
                fields.Cl.Ts=null;
                fields.Cl.Ps=null;
                editorNature={base,srcHy,key,elev:P.magicBase.elev,lakes:outlineLakes,fields};
                return {...fields,cfg};
            }
        }
        const climate = stageConfig(naturalCfg, 'c'), K = G.Climate.simulate(P, climate, progress);
        const baseMagic = base && source.M;
        if (baseMagic?.shaped) G.MagicRelief.climate(baseMagic,K);
        const Cl = G.Climate.derive(P, K, climate, progress);
        const preserveRelief = !!(base && rivers && equalRaster(elev, base.elev) &&
            (!outlineLakes || equalRaster(outlineLakes, base.outlineLakes || srcHy.lake)));
        const lakeSource = base && { before: base.elev, lake: srcHy.lake, surface: srcHy.dispElev || base.elev,
            down: srcHy.down, bedShift: srcHy.lakeBedShift, preserveRelief };
        const hydroCfg = { ...stageConfig(naturalCfg, 't') };
        if (rivers)
            hydroCfg.riverEdits = rivers;
        else
            delete hydroCfg.riverEdits;
        const Hy = G.Hydro.simulate(P, Cl, hydroCfg, progress, { lakeSource });
        if (preserveRelief) Hy.terrainChannels = G.Hydro.riverTerrain(srcHy);
        Cl.Ts = null;
        Cl.Ps = null; // Seasonal physical rasters have been consumed by hydrology; K supplies the seasonal map layers.
        const fields = { P, K, Cl, Hy, cfg };
        if (baseMagic) editedMagic(fields,baseMagic);
        else addMagic(fields,progress);
        editorNature = { base, srcHy, key, elev, lakes: outlineLakes, fields };
        return { ...fields, cfg };
    }
    function requestedNature(m, progress, prepared) {
        if (m.natureKey != null)
            return { ...boundNature.fields, cfg: m.cfg };
        const fields = prepared || editorNatureFields(m, progress);
        if (m.bindNature) {
            const key = m.id + '/' + ++natureSequence, current = !!world && fields.P === world.P;
            boundNature = { key, current, fields, world, config: natureConfigKey(m.cfg) };
        }
        return fields;
    }
    function savedThemeHasGaps(cv, layer, P, Hy) {
        const fine = cv[layer + 'F'], domain = world.potential?.domain || cv.hist?.domain;
        // Hand-authored layers may have been applied with empty habitable regions.
        // Those blanks require this theme's spread even when the terrain is identical.
        if (!fine || !domain || !cv[G.Creation.TABLE[layer]].some(r => Number.isInteger(r.creation)))
            return false;
        for (let y = 0; y < P.H; y++)
            for (let x = 0; x < P.W; x++) {
                const i = y * P.W + x;
                if (fine[i] !== -1 || P.elev[i] <= 0 || Hy.lake[i])
                    continue;
                const parent = (y >> 1) * cv.W + (x >> 1);
                if (domain[parent])
                    return true;
                if (!cv.land[parent] && (fine[y * P.W + (x + 1) % P.W] >= 0 || fine[y * P.W + (x + P.W - 1) % P.W] >= 0 ||
                    (y > 0 && fine[i - P.W] >= 0) || (y + 1 < P.H && fine[i + P.W] >= 0)))
                    return true;
            }
        return false;
    }
    function creationTheme(m, post) {
        const layer = m.layer, table = G.Creation.TABLE[layer];
        if (!['country', 'culture', 'language', 'religion'].includes(layer))
            throw Error('未知的人文专题');
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        const { P, Cl, Hy, cfg, M } = requestedNature(m, progress);
        if (layer === 'country' && m.countryOwners) {
            progress('按已有国界划入无主陆地', 0.5);
            const field = G.Borders.claimUnowned(P, Hy, Cl, m.countryOwners, stageConfig(cfg, 's').seed);
            post({ type: m.type, id: m.id, data: { field } }, [field.buffer]);
            return;
        }
        const draftCultures = m.draftCultures, languageIds = m.languageCultures;
        const languageScope = languageIds && new Set(languageIds);
        if (languageScope && (layer !== 'language' || m.fineCultures?.length !== P.W * P.H || !draftCultures ||
            languageIds.some(id => !draftCultures.cultures.some(c => c.id === id))))
            throw Error('生成语言前请先选择地图上的文明');
        const fromCurrent = !languageScope && m.readCurrent && m.useCurrentNature && world?.Cv[table].length && !savedThemeHasGaps(world.Cv, layer, P, Hy);
        let cv;
        if (fromCurrent) {
            progress('读取当前世界的' + G.Creation.LAYER_NAME[layer] + '分布', 1);
            cv = world.Cv;
        }
        else {
            const labels = { '人文 · 自然地理': '读取地形与气候', '人文 · 承载人口': '计算聚居条件', '人文 · 自然分隔': '计算地形阻力',
                '人文 · 山口与沿岸选址': '定位山口与沿岸通道' };
            const report = (stage, f) => progress(G.Creation.LAYER_NAME[layer] + ' · ' + (labels[stage] || stage.replace(/^人文 · /, '')), f);
            cv = G.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), report, { M, theme: layer, draftCultures, languageScope, fineCultures: m.fineCultures, languageCount: m.languageCount, transportCities: m.transportCities,
                languageUsedNames: m.languageUsedNames, siteCulture: m.siteCulture, countryRoads: m.countryRoads, siteRegions: m.siteRegions });
        }
        const land = Uint8Array.from(P.elev, (z, i) => +(z > 0 && !Hy.lake[i]));
        const keys = layer === 'language' ? ['language', 'culture'] : layer === 'country' ? ['country', 'religion'] : [layer];
        const layers = G.Borders.projectLayers(cv, land, P.W, keys);
        const data = { human: { W: P.W, H: P.H, land, layers } };
        for (const k of keys) {
            const fine = cv[k + 'F'], rows = cv[G.Creation.TABLE[k]];
            const colors = fromCurrent ? R.pal[k] : k === 'country' ? G.Render.countryPalette(cv).country : G.Render.themePalette(k, rows, !!fine);
            data[G.Creation.TABLE[k]] = rows.map((r, index) => ({ name: r.name, creation: r.creation,
                color: Array.from(colors.subarray(index * 3, index * 3 + 3)), culture: r.culture, type: r.type, subsistence: r.subsistence, library: r.library,
                ...(k === 'culture' && { libraryId:r.libraryId, species:r.species }),
                ...(k === 'religion' && { lib:r.lib }),
                ...(k === 'country' && { ...G.Creation.exportCountry(r) }) }));
        }
        post({ type: m.type, id: m.id, data }, [land.buffer, ...Object.values(layers).map(field => field.buffer)]);
    }
    function creationHuman(m, post) {
        const progress = (stage, f) => post({ type: 'creationProgress', id: m.id, stage, f });
        const fields = requestedNature(m, progress), { P, Cl, Hy, cfg } = fields;
        if (m.type === 'creationTransport') {
            if (m.routeCulture != null && m.fineCultures?.length !== P.W * P.H)
                throw Error('缺少当前文明的完整范围');
            const routes = G.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, {
                M: fields.M, transportKinds: m.kinds, transportCities: m.transportCities, draftCultures: m.draftCultures,
                routeCulture: m.routeCulture, fineCultures: m.fineCultures
            });
            post({ type: m.type, id: m.id, data: { roads: exportRoads(routes) } });
            return;
        }
        if (m.type === 'creationSeatScores') {
            const potential = geographicFields(fields, cfg, progress);
            const seatScores = G.Society.provinceSeatScores({ ...potential, pot: potential.agri });
            post({ type: m.type, id: m.id, data: { seatScores } }, [seatScores.buffer]);
            return;
        }
        if (m.type === 'creationCities' || m.type === 'creationSuitability' || m.type === 'creationProvinces') {
            const sites = G.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, {
                M: fields.M, citiesOnly: m.type === 'creationCities', suitabilityOnly: m.type === 'creationSuitability',
                provinceDraft: m.provinceDraft, preserveCities: m.preserveCities,
                siteCulture: m.siteCulture, draftCultures: m.draftCultures, siteRegions: m.siteRegions
            });
            post({ type: m.type, id: m.id, data: sites });
            return;
        }
        const recorded = generatedSocieties.get(P);
        let Cv;
        if (recorded && recorded.Cl === Cl && recorded.Hy === Hy && recorded.key === humanConfigKey(cfg)) {
            progress('读取已推演的疆域与城市', 0.98);
            Cv = recorded.Cv;
        }
        else
            Cv = simulateHumanHistory(P, Cl, Hy, cfg, progress, null, fields.M).Cv;
        const data = exportHuman(P, Cv, cfg, Hy);
        post({ type: 'creationHuman', id: m.id, data }, humanExportBuffers(data));
    }
    function humanExportBuffers(data) {
        // exportHuman owns these arrays; the simulation's layers remain in the Worker.
        const keys = Object.keys(data.human.layers);
        return [data.human.land.buffer, data.seatScores.buffer, ...keys.map(k => data.human.layers[k].buffer), ...keys.map(k => data[k].buffer)];
    }
    function exportRoads(Cv) {
        const exportedCityIndex = new Map();
        let cityIndex = 0;
        (Cv.cities || []).forEach((city, i) => { if (city.tier !== 'site')
            exportedCityIndex.set(i, cityIndex++); });
        return G.CreationCurrent.exportRoads(Cv, exportedCityIndex, world && world.Cv === Cv && world.historyCv ? 'unknown' : 'auto');
    }
    function exportHuman(P, Cv, cfg, Hy) {
        const history = (world?.P === P && world.historySource) || { P, Hy };
        const historicalLand = c => {
            const x = ((Math.floor(c.x) % P.W) + P.W) % P.W, i = Math.floor(c.y) * P.W + x;
            return history.P.elev[i] > 0 && !history.Hy?.lake?.[i];
        };
        const land = Uint8Array.from(P.elev, (e, i) => e > 0 && !(Hy && Hy.lake[i]) ? 1 : 0);
        const layers = G.Borders.projectLayers(Cv, land, P.W, G.Creation.LABELS, Int32Array);
        const coarse = { country: new Int16Array(Cv.W * Cv.H), province: new Int16Array(Cv.W * Cv.H) };
        G.Creation.syncHumanCoarse({ W: Cv.W, H: Cv.H, layers: coarse, human: { W: P.W, H: P.H, land, layers },
            provinces: Cv.provinces.map((p, id) => ({ id, country: p.country })) }, 'country');
        const displayPal = world?.Cv === Cv && R ? R.pal : G.Render.humanPalette(Cv);
        const displayColor = (k, i) => Array.from(displayPal[k].subarray(i * 3, i * 3 + 3));
        const data = { human: { W: P.W, H: P.H, land, layers }, W: Cv.W, H: Cv.H, country: coarse.country, province: coarse.province, culture: Int16Array.from(Cv.culture), language: Int16Array.from(Cv.language), religion: Int16Array.from(Cv.religion),
            countries: Cv.countries.map((c, sourceIndex) => ({ name: c.name, ...G.Creation.exportCountry(c), color: displayColor('country', sourceIndex), creation: c.creation, sourceIndex: world && world.Cv === Cv && world.historyCv ? c.baseIndex : sourceIndex })), provinces: Cv.provinces.map((p, sourceIndex) => ({ name: p.name, country: p.country, color: displayColor('province', sourceIndex), creation: p.creation, sourceIndex: world && world.Cv === Cv && world.historyCv ? p.baseIndex : sourceIndex })),
            cultures: Cv.cultures.map((c, sourceIndex) => ({ name: c.name, library: c.library, libraryId: c.libraryId, species: c.species, subsistence: c.subsistence || null, color: displayColor('culture', sourceIndex), creation: c.creation, sourceIndex: world && world.Cv === Cv && world.historyCv ? c.baseIndex : sourceIndex })), languages: Cv.languages.map((l, sourceIndex) => ({ name: l.name, culture: l.culture ?? null, color: displayColor('language', sourceIndex), creation: l.creation, sourceIndex: world && world.Cv === Cv && world.historyCv ? l.baseIndex : sourceIndex })), religions: Cv.religions.map((r, sourceIndex) => ({ name: r.name, lib: r.lib, type: r.type, color: displayColor('religion', sourceIndex), creation: r.creation, sourceIndex: world && world.Cv === Cv && world.historyCv ? r.baseIndex : sourceIndex })),
            cities: Cv.cities.map((c, sourceIndex) => ({ ...c, sourceIndex })).filter(c => c.tier !== 'site').map(c => ({ sourceIndex: world && world.Cv === Cv && world.historyCv ? c.baseIndex : c.sourceIndex, creation: c.creation, name: c.name, x: c.x / 2, y: c.y / 2, size: c.tier === 'metropolis' ? 'metropolis' : c.tier === 'town' ? 'town' : 'city', pop: c.pop, type: c.type, capital: c.capital !== undefined, country: c.country, province: c.prov, historicalLand: historicalLand(c), seatProvince: c.seat !== undefined ? c.seat : null })),
            roads: exportRoads(Cv),
            seatScores: G.Society.provinceSeatScores(world?.Cv === Cv && world.potential ? { ...world.potential, pot: world.potential.agri } : Cv.hist),
            seed: cfg.seed, radius: cfg.radius };
        return data;
    }
    function handle(m, post) {
        try {
            if (m.natureKey != null && (!boundNature || boundNature.key !== m.natureKey || boundNature.world !== world ||
                boundNature.current !== !!m.useCurrentNature || boundNature.config !== natureConfigKey(m.cfg))) {
                post({ type: m.type, id: m.id, needsTerrain: true });
                return;
            }
            if (m.bindNature) {
                const send = post;
                post = (message, buffers) => {
                    if (message.type === m.type && boundNature)
                        message.natureRef = { key: boundNature.key, current: boundNature.current };
                    send(message, buffers);
                };
            }
            // 编辑器的地形、湖泊与自然预览都是作者画定的海岸（应用后按 terrainInput 渲染）：海岸不加 v2 扭曲，预览与应用一致
            if (/^creation(Terrain|LakePreview|RebuildTerrain|Nature|Relief)$/.test(m.type))
                G.Noise.setCoastVersion(1);
            if (m.type === 'generate' && m.earthReference && m.earthCacheKey) {
                const key = RESOURCE_BUILD + ':' + m.earthCacheKey + ':' + m.earthReference.identity;
                const run = async () => {
                    post({ type: 'progress', stage: '地球 · 读取本机存档', f: 0 });
                    const base = await G.EarthCache.read(key).catch(() => null);
                    await generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference, { key, base });
                };
                const task = G.navigator?.locks ? G.navigator.locks.request('planet-earth-generation', run) : run();
                task.catch(error => post({ type: 'error', requestType: 'generate', message: error.message, stack: error.stack }));
            }
            else if (m.type === 'generate')
                generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference);
            else if (m.type === 'soloReroll') {
                if (!world)
                    throw Error('当前没有打开的世界');
                const t0 = Date.now();
                const progress = (stage, f) => post({ type: 'progress', stage, f });
                const prevCfg = world.cfg, prevCount = prevCfg?.soloRolls?.[m.topic] | 0;
                try {
                    world.cfg = m.cfg;
                    applySoloTopic(world, m.topic, m.count | 0, progress);
                }
                catch (err) {
                    // 没算完就放回这张图原来的那一版，世界保持原样
                    world.cfg = prevCfg;
                    restoreSoloBackup(world, m.topic);
                    if (prevCount > 0)
                        applySoloTopic(world, m.topic, prevCount, null);
                    throw err;
                }
                world.generationMs = Date.now() - t0;
                progress('地图 · 准备图层与渲染', 0.99);
                publishWorld(world, post, 'ready');
            }
            else if (m.type === 'creationPrepareCurrent') {
                if (!world)
                    throw Error('当前没有打开的世界');
                if (preparedCurrent || rollbackCurrent)
                    throw Error('已有待完成的修改');
                const next = prepareCurrentWorld(world, m.input), renderer = G.Render.create(next);
                renderer.political();
                preparedCurrent = { base: world, next, renderer };
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationCommitCurrent') {
                if (!preparedCurrent || preparedCurrent.base !== world)
                    throw Error('人文修改已过期');
                const prior = world, next = preparedCurrent.next, renderer = preparedCurrent.renderer;
                preparedCurrent = null;
                publishWorld(next, post, m.type, m.id, renderer);
                rollbackCurrent = prior;
            }
            else if (m.type === 'creationConfirmCurrent') {
                rollbackCurrent = null;
                preparedCurrent = null;
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationRollbackCurrent') {
                preparedCurrent = null;
                if (!rollbackCurrent)
                    throw Error('没有可撤回的人文提交');
                const prior = rollbackCurrent;
                rollbackCurrent = null;
                publishWorld(prior, post, m.type, m.id);
            }
            else if (m.type === 'creationCancelCurrent') {
                preparedCurrent = null;
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationTerrain')
                creationTerrain(m, post);
            else if (m.type === 'creationLakePreview')
                creationLakePreview(m, post);
            else if (m.type === 'creationRebuildTerrain')
                creationRebuildTerrain(m, post);
            else if (m.type === 'creationRenderBrush') {
                if (!R)
                    throw Error('请先打开要编辑的地图');
                const water = brushLakes?.base === world && brushLakes?.key === m.lakeKey ? brushLakes : null;
                const pixels = R.renderTerrainPatch(m.req, m.patch, water);
                post({ type: m.type, id: m.id, data: pixels || { empty: true } }, pixels ? [pixels.buffer] : []);
            }
            else if (m.type === 'creationClearTerrain') {
                terrainPreviews.delete(m.key);
                if (m.close) {
                    brushLakes = null;
                    editorNature = null;
                    boundNature = null;
                }
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationMagicPreview') {
                const {P,M,Hy}=editorNatureFields(m,()=>{});
                post({type:m.type,id:m.id,data:{elev:P.elev,lakes:Hy.lake,sites:editorMagicSites({P,M}),zone:M?.surface?.zone,
                    strength:M?.surface?.strength,
                    rivers:Hy.riversView ||= riversForView(P,Hy),selection:P.ancientSelection}});
            }
            else if (m.type === 'creationNature')
                creationNature(m, post);
            else if (m.type === 'creationExport')
                creationExport(m, post);
            else if (m.type === 'creationRelief')
                creationRelief(m, post);
            else if (m.type === 'creationTheme')
                creationTheme(m, post);
            else if (['creationHuman', 'creationTransport', 'creationCities', 'creationSuitability', 'creationProvinces', 'creationSeatScores'].includes(m.type))
                creationHuman(m, post);
            else if (m.type === 'render') {
                if (!R)
                    return;
                const renderer = m.req.terrainKey ? terrainPreviews.get(m.req.terrainKey)?.renderer : R;
                if (!renderer)
                    throw new Error('地形预览已更新');
                if (m.req.overview || (m.req.strips && m.req.s > 0 && m.req.s < 0.9)) {
                    STRIP_JOBS.set(m.id, { id: m.id, req: m.req, renderer, post, previewed: m.req.overview ? !m.req.firstFrame : !!m.req.nativeBands, row: 0 });
                    scheduleStrips();
                }
                else {
                    const buf = renderer.render(m.req);
                    const mask = buf.surfaceMask;
                    post({ type: 'frame', id: m.id, req: m.req, buf, mask }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                }
            }
            else if (m.type === 'exportHeight') { // 导出：按带取高程场（与地图同一张地表）
                if (!R)
                    throw new Error('当前没有打开的世界');
                const f = R.render(Object.assign({}, m.req, { field: 'height' }));
                post({ type: m.type, id: m.id, data: f }, [f.height.buffer, f.lake.buffer]);
            }
            else if (m.type === 'cancelRender') {
                const j = STRIP_JOBS.get(m.id);
                if (j) {
                    j.cancelled = true;
                    STRIP_JOBS.delete(m.id);
                }
            }
            else if (m.type === 'compoFields') {
                const fields = m.terrainKey ? terrainPreviews.get(m.terrainKey)?.previewWorld : world;
                const f = fields ? compoFields(fields) : null;
                post({ type: 'compoFields', id: m.id, data: f }, f ? [f.ev.buffer, f.rg.buffer, f.bi.buffer, f.vg.buffer, f.fl.buffer, f.sd.buffer, f.rd.buffer, ...(f.magicStrength ? [f.magicStrength.buffer] : [])] : []);
            }
            else if (m.type === 'globeAssets') {
                const a = globeAssets(m.w, m.h);
                post({ type: 'globeAssets', id: m.id, ...a }, [a.albedo.buffer, a.water.buffer, a.relief.buffer]);
            }
            else if (m.type === 'probe') {
                const preview = m.terrainKey ? terrainPreviews.get(m.terrainKey) : null;
                const fields = m.terrainKey ? preview?.previewWorld : world;
                const renderer = m.topic === 'pop' ? (preview?.renderer || R) : null;
                post({ type: 'probe', id: m.id, data: fields ? probe(m.gx, m.gy, m.season || 0, fields, m.wantBasin, renderer) : null });
            }
            else if (m.type === 'deepAtlas') {
                post({type:m.type,id:m.id,data:deepLayer(m.layerKind)});
            }
            else if (m.type === 'deepCityInput') {
                const input=G.CityInput.buildDeep(world,deepLayer(m.layerKind),m.idx,m.worldKey);
                post({type:m.type,id:m.id,data:input},input?G.CityInput.transfers(input):[]);
            }
            else if (m.type === 'regionInput') {
                const input = world ? G.CityInput.buildRegion(atlas, R, m.x, m.y, m.half) : null;
                post({ type: m.type, id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'cityInput') {
                const input = world ? G.CityInput.build(atlas, R, m.idx, m.worldKey) : null;
                post({ type: 'cityInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortInput') {
                const input = world ? G.CityInput.buildFort(Number.isFinite(m.year) ? world : atlas, R, m.fortId, m.year, m.worldKey) : null;
                post({ type: 'fortInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'wonderInput') {
                const input = world ? G.CityInput.buildWonder(world, R, m.wonderId, m.year, m.worldKey) : null;
                post({ type: 'wonderInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'workInput') {
                const input = world ? G.CityInput.buildWork(world, R, m.workId, m.segIndex, m.year, m.worldKey) : null;
                post({ type: 'workInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'heritageInput') {
                const input = world ? G.CityInput.buildHeritage(atlas, R, m.heritageId, m.worldKey) : null;
                post({ type: 'heritageInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'naturalInput') {
                const input = world ? G.CityInput.buildNatural(atlas, R, m.naturalId, m.worldKey) : null;
                post({ type: 'naturalInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortSite')
                post({ type: 'fortSite', id: m.id, data: world ? G.CitySite.fortPayload(world, m.fortId, m.year) : null });
            else if (m.type === 'history') { // 历史时间线：按需推演一次，结果缓存在本世界上
                const source = world?.historySource || world;
                const pending = G.EarthCache?.history(source?.Hc?.Pol?.military);
                if (pending) {
                    pending.then(() => {
                        if ((world?.historySource || world) === source) handle(m, post);
                    }, error => post({ type: 'error', requestType: 'history', id: m.id, message: error.message }));
                    return;
                }
                if (!world?.Hc)
                    post({ type: 'history', id: m.id, data: null });
                else {
                    if (!world.history) {
                        const past = source.historyCv ? { ...source, Cv: source.historyCv } : source;
                        world.history = G.History.run(past, (stage, f) => post({ type: 'histProgress', stage, f }), world.Cv);
                    }
                    if (world.historySource)
                        world.historySource.history = world.history;
                    const military = world.history.military;
                    if (!historyIds.has(world.history)) historyIds.set(world.history, m.id);
                    historyJobs.set(m.id, { military, fields: ['campaigns', 'armies'], field: 0, offset: 0 });
                    const historyWorld = world.historySource || world, lanes = world.history.lanes;
                    const views = riverLaneViews(historyWorld.Hy, lanes.filter(l => l.kind === 'river').flatMap(l => l.lines));
                    const visibleLanes = views.size ? lanes.map(l => l.kind === 'river' ? { ...l, lines: l.lines.map(line => views.get(line) || line) } : l) : lanes;
                    post({ type: 'historyStart', id: m.id, data: { ...world.history, lanes: visibleLanes, military: { ...military, historyId: historyIds.get(world.history), campaigns: [], effects: undefined, armies: [] } } });
                }
            }
            else if (m.type === 'historyCampaign') {
                const H = world?.history;
                if (!H || !historyIds.has(H) || historyIds.get(H) !== m.historyId)
                    throw Error('世界已切换，请重新打开历史。');
                const report = H.military.campaigns[Number(m.campaignId.slice(9))];
                if (!report || report.id !== m.campaignId) throw Error('未找到这场战役。');
                post({ type: 'historyCampaign', id: m.id, data: report });
            }
            else if (m.type === 'historyNext')
                sendHistoryBatch(m.id, post);
            else if (m.type === 'historyCancel')
                historyJobs.delete(m.id);
            else if (m.type === 'route')
                post({ type: 'route', id: m.id, data: world ? roadRoute(m.points, m.mode || 'walk', m.year) : null });
            else if (m.type === 'personGenerate') {
                if (!world || !world.history)
                    throw Error('请先载入该世界已有历史。');
                const person = G.Life.generate(world.history, world.cfg, m.request, G.Navigation.historyRouter(world.historySource || world));
                G.Life.validateRecord(person, m.request.worldKey);
                post({ type: 'personGenerate', id: m.id, data: person });
            }
        }
        catch (err) {
            if (m.type === 'history' || m.type === 'historyNext')
                historyJobs.delete(m.id);
            const failure = { type: 'error', id: m.id, requestType: m.type === 'historyNext' ? 'history' : m.type, message: String(err && err.message || err), stack: String(err && err.stack || err) };
            if (err?.provinceSeat)
                failure.provinceSeat = err.provinceSeat;
            post(failure);
        }
    }
    if (inWorker) {
        const wasmUrl = new URL('../app/terrain-analysis.wasm?build=' + RESOURCE_BUILD, self.location.href);
        let nativeReady;
        self.onmessage = async ({ data }) => {
            try {
                nativeReady ??= WebAssembly.instantiateStreaming(fetch(wasmUrl))
                    .then(({ instance }) => {
                        G.Hydro.bindPriorityFlood(instance);
                        G.AtlasCoastField.bind(instance);
                        if (G.Climate && G.Climate.bindBlur) G.Climate.bindBlur(instance);
                        if (G.Planet && G.Planet.bindResample) G.Planet.bindResample(instance);
                        if (G.Planet && G.Planet.bindErode) G.Planet.bindErode(instance);
                        if (G.Noise && G.Noise.bindCoastSD) G.Noise.bindCoastSD(instance);
                        if (G.Noise && G.Noise.bindCoastDt) G.Noise.bindCoastDt(instance);
                        if (G.Noise && G.Noise.bindCoastProx) G.Noise.bindCoastProx(instance);
                        if (G.Climate && G.Climate.bindAdvect) G.Climate.bindAdvect(instance);
                        if (G.Climate && G.Climate.bindCoastAdvect) G.Climate.bindCoastAdvect(instance);
                        if (G.Climate && G.Climate.bindTemperature) G.Climate.bindTemperature(instance);
                        if (G.Climate && G.Climate.bindPressure) G.Climate.bindPressure(instance);
                        if (G.Climate && G.Climate.bindWind) G.Climate.bindWind(instance);
                        if (G.Climate && G.Climate.bindItcz) G.Climate.bindItcz(instance);
                        if (G.Climate && G.Climate.bindPrecipEvap) G.Climate.bindPrecipEvap(instance);
                        if (G.Climate && G.Climate.bindPrecip) G.Climate.bindPrecip(instance);
                        if (G.Climate && G.Climate.bindChamfer) G.Climate.bindChamfer(instance);
                        if (G.Climate && G.Climate.bindNearestCoastLand) G.Climate.bindNearestCoastLand(instance);
                        if (G.Climate && G.Climate.bindCirculation) G.Climate.bindCirculation(instance);
                        if (G.Climate && G.Climate.bindMarineExposure) G.Climate.bindMarineExposure(instance);
                        if (G.Climate && G.Climate.bindWindMarine) G.Climate.bindWindMarine(instance);
                        if (G.Climate && G.Climate.bindOceanTransport) G.Climate.bindOceanTransport(instance);
                        if (G.Climate && G.Climate.bindTransientFetch) G.Climate.bindTransientFetch(instance);
                        if (G.Climate && G.Climate.bindSeasonalOnshore) G.Climate.bindSeasonalOnshore(instance);
                        if (G.Climate && G.Climate.bindSeasonalWater) G.Climate.bindSeasonalWater(instance);
                        if (G.Hydro.bindRunoff) G.Hydro.bindRunoff(instance);
                    });
                await nativeReady;
            }
            catch (error) {
                // WASM 加载失败时降级到 JS 兜底内核继续服务同一条消息，不再整条拒绝。
                G.Hydro.bindPriorityFloodFallback();
                G.AtlasCoastField.bindFallback();
                if (G.Climate && G.Climate.bindBlurFallback) G.Climate.bindBlurFallback();
                if (G.Planet && G.Planet.bindResampleFallback) G.Planet.bindResampleFallback();
                if (G.Planet && G.Planet.bindErodeFallback) G.Planet.bindErodeFallback();
                if (G.Noise && G.Noise.bindCoastSDFallback) G.Noise.bindCoastSDFallback();
                if (G.Noise && G.Noise.bindCoastDtFallback) G.Noise.bindCoastDtFallback();
                if (G.Noise && G.Noise.bindCoastProxFallback) G.Noise.bindCoastProxFallback();
                if (G.Climate && G.Climate.bindAdvectFallback) G.Climate.bindAdvectFallback();
                if (G.Climate && G.Climate.bindCoastAdvectFallback) G.Climate.bindCoastAdvectFallback();
                if (G.Climate && G.Climate.bindTemperatureFallback) G.Climate.bindTemperatureFallback();
                if (G.Climate && G.Climate.bindPressureFallback) G.Climate.bindPressureFallback();
                if (G.Climate && G.Climate.bindWindFallback) G.Climate.bindWindFallback();
                if (G.Climate && G.Climate.bindItczFallback) G.Climate.bindItczFallback();
                if (G.Climate && G.Climate.bindPrecipEvapFallback) G.Climate.bindPrecipEvapFallback();
                if (G.Climate && G.Climate.bindPrecipFallback) G.Climate.bindPrecipFallback();
                if (G.Climate && G.Climate.bindChamferFallback) G.Climate.bindChamferFallback();
                if (G.Climate && G.Climate.bindNearestCoastLandFallback) G.Climate.bindNearestCoastLandFallback();
                if (G.Climate && G.Climate.bindCirculationFallback) G.Climate.bindCirculationFallback();
                if (G.Climate && G.Climate.bindMarineExposureFallback) G.Climate.bindMarineExposureFallback();
                if (G.Climate && G.Climate.bindWindMarineFallback) G.Climate.bindWindMarineFallback();
                if (G.Climate && G.Climate.bindOceanTransportFallback) G.Climate.bindOceanTransportFallback();
                if (G.Climate && G.Climate.bindTransientFetchFallback) G.Climate.bindTransientFetchFallback();
                if (G.Climate && G.Climate.bindSeasonalOnshoreFallback) G.Climate.bindSeasonalOnshoreFallback();
                if (G.Climate && G.Climate.bindSeasonalWaterFallback) G.Climate.bindSeasonalWaterFallback();
                if (G.Hydro.bindRunoffFallback) G.Hydro.bindRunoffFallback();
                nativeReady = Promise.resolve();
            }
            handle(data, (m, t) => self.postMessage(m, t || []));
        };
    }
    else
        G.TerrainWorkerShim = { handle, _world: () => world, _populationDensityScale: populationDensityScale };
})();
