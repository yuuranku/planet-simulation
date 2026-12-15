/* 界线：全图所有疆界（现在的国界、省界、边疆线，历史时间线的区块界）共用这一套算法。
 *  1. 链：全分辨率标签图上，按标签对把像素边连成折线，在交汇处（第三种标签或水域）断开；
 *  2. 曲线：取像素边中点去掉一像素台阶 → Taubin 平滑三轮（先收缩再回胀，面积基本不变），
 *     把栅格留下的 45° 折角与直角台阶揉成曲线 → 按弧长每 0.5 像素重采样，沿法向加三个尺度的细碎起伏（≤ 约半个像素）。
 *     起伏只取决于位置；端点（交汇处）固定且起伏渐收为零，各段在交汇处严丝合缝；经度方向连续（日界线无断口）；
 *  3. 填色：每条链记下正侧（沿走向的右手边，屏幕坐标）与负侧的标签。填色时离界线近的像素取最近一段曲线，
 *     按点在线的哪一侧决定颜色——填色与界线是同一条线。 */
(function (G: any) {
    'use strict';
    const AMP = 0.45, SP = 0.5;
    let n2: any = null;
    const jag = (x: any, y: any) => n2(x * 0.35 + 7.6, y * 0.35 - 2.3) * 0.55 + n2(x * 0.9 + 4.1, y * 0.9 - 1.2) * 0.3 + n2(x * 2.1 + 2.1, y * 2.1 - 0.6) * 0.15;
    function borderNoise(x: any, y: any, width: any) {
        x = ((x % width) + width) % width;
        const base = jag(x, y), remaining = width - x;
        // Match both the displacement and its slope at the map edge. The blend
        // spans one wavelength of the broadest existing perturbation.
        const band = Math.min(1 / 0.35, width / 2);
        if (remaining >= band)
            return base;
        const t = 1 - remaining / band;
        return base + (jag(x - width, y) - base) * t * t * (3 - 2 * t);
    }
    // 一条链（像素格点序列，已按经度展开）→ 曲线点，追加到 out
    function curve(X: any, Y: any, FW: any, out: any) {
        if (!n2 && G.Noise && G.Noise.simplex2)
            n2 = G.Noise.simplex2(911);
        const n = X.length, closed = n > 3 && X[0] === X[n - 1] && Y[0] === Y[n - 1];
        let QX = [], QY = [];
        if (!closed) {
            QX.push(X[0]);
            QY.push(Y[0]);
        }
        for (let i = 0; i < n - 1; i++) {
            QX.push((X[i] + X[i + 1]) / 2);
            QY.push((Y[i] + Y[i + 1]) / 2);
        }
        if (!closed) {
            QX.push(X[n - 1]);
            QY.push(Y[n - 1]);
        }
        let m = QX.length;
        for (let it = 0; it < 3; it++)
            for (const lam of [0.5, -0.53]) {
                const NX: number[] = QX.slice(), NY: number[] = QY.slice();
                for (let i = 0; i < m; i++) {
                    let p = i - 1, q = i + 1;
                    if (closed) {
                        p = (p + m) % m;
                        q %= m;
                    }
                    else if (i === 0 || i === m - 1)
                        continue;
                    NX[i] = QX[i] + lam * ((QX[p] + QX[q]) / 2 - QX[i]);
                    NY[i] = QY[i] + lam * ((QY[p] + QY[q]) / 2 - QY[i]);
                }
                QX = NX;
                QY = NY;
            }
        if (closed) {
            QX.push(QX[0]);
            QY.push(QY[0]);
            m++;
        }
        const S = new Float64Array(m);
        for (let i = 1; i < m; i++)
            S[i] = S[i - 1] + Math.hypot(QX[i] - QX[i - 1], QY[i] - QY[i - 1]);
        const Lt = S[m - 1], k = Math.max(1, Math.round(Lt / SP));
        let j = 0;
        for (let t = 0; t <= k; t++) {
            const s = Lt * t / k;
            while (j < m - 2 && S[j + 1] < s)
                j++;
            const u = S[j + 1] > S[j] ? (s - S[j]) / (S[j + 1] - S[j]) : 0;
            let x = QX[j] + (QX[j + 1] - QX[j]) * u, y = QY[j] + (QY[j + 1] - QY[j]) * u;
            if (n2 && t > 0 && t < k) {
                const tx = QX[j + 1] - QX[j], ty = QY[j + 1] - QY[j], tl = Math.hypot(tx, ty) || 1, taper = closed ? 1 : Math.min(1, s / 1.5, (Lt - s) / 1.5);
                const dd = AMP * taper * borderNoise(x, y, FW);
                x -= ty / tl * dd;
                y += tx / tl * dd;
            }
            out.push(x, y);
        }
    }
    /* 标签图 L（全分辨率，经度环绕）上所有 pair(a, b) 为真的标签对之间的界线。
     * 返回 { pts, off, A, B }：第 k 条链的点为 pts[off[k] .. off[k+1])；A[k] 是正侧标签、B[k] 是负侧标签。
     * 正侧：沿链走向的叉积 > 0 一侧（屏幕坐标 y 向下）。 */
    function chains(L: any, FW: any, FH: any, pair: any) {
        const ids = new Map();
        let nL = 0;
        const idOf = (v: any) => { let i = ids.get(v); if (i === undefined) {
            ids.set(v, i = nL++);
        } return i; };
        const groups = new Map(), vid = (x: any, y: any) => y * FW + ((x % FW) + FW) % FW;
        const push = (a: any, b: any, v0: any, v1: any) => { const ia = idOf(a), ib = idOf(b), k = ia < ib ? ia * 1048576 + ib : ib * 1048576 + ia; let g = groups.get(k); if (!g)
            groups.set(k, g = []); g.push(v0, v1); };
        for (let y = 0; y < FH; y++)
            for (let x = 0; x < FW; x++) {
                const i = y * FW + x, a = L[i];
                const b = L[y * FW + (x + 1) % FW];
                if (a !== b && pair(a, b))
                    push(a, b, vid(x + 1, y), vid(x + 1, y + 1));
                if (y + 1 < FH) {
                    const c = L[i + FW];
                    if (a !== c && pair(a, c))
                        push(a, c, vid(x, y + 1), vid(x + 1, y + 1));
                }
            }
        return assemble(L, FW, groups.values());
    }
    // 已按全图扫描顺序排列的边组 → 曲线。增量缓存也使用同一条构链路径。
    function assemble(L: any, FW: any, groups: any) {
        const pts: number[] = [], off: number[] = [0], A: number[] = [], B: number[] = [];
        const emit = (vs: any) => {
            const n = vs.length;
            if (n < 2)
                return;
            const X = new Array(n), Y = new Array(n);
            let px = vs[0] % FW;
            for (let i = 0; i < n; i++) {
                let x = vs[i] % FW;
                while (x - px > FW / 2)
                    x -= FW;
                while (px - x > FW / 2)
                    x += FW;
                X[i] = x;
                Y[i] = Math.floor(vs[i] / FW);
                px = x;
            }
            // 第一段像素边两侧的格子：正侧在走向的右手边（屏幕坐标）
            let pPos, pNeg;
            const dx = X[1] - X[0], dy = Y[1] - Y[0];
            if (dy === 0) {
                const x = ((Math.min(X[0], X[1]) % FW) + FW) % FW, below = Y[0] * FW + x, above = (Y[0] - 1) * FW + x;
                pPos = dx > 0 ? below : above;
                pNeg = dx > 0 ? above : below;
            }
            else {
                const y = Math.min(Y[0], Y[1]), xr = ((X[0] % FW) + FW) % FW, right = y * FW + xr, left = y * FW + (xr - 1 + FW) % FW;
                pPos = dy > 0 ? left : right;
                pNeg = dy > 0 ? right : left;
            }
            curve(X, Y, FW, pts);
            off.push(pts.length);
            A.push(L[pPos]);
            B.push(L[pNeg]);
        };
        for (const E of groups) {
            const ne = E.length / 2, at = new Map(), used = new Uint8Array(ne);
            for (let e = 0; e < ne; e++)
                for (const v of [E[2 * e], E[2 * e + 1]]) {
                    let l = at.get(v);
                    if (!l)
                        at.set(v, l = []);
                    l.push(e);
                }
            const walk = (start: any, v0: any) => { const vs = [v0]; let e = start, v = v0; for (;;) {
                used[e] = 1;
                v = E[2 * e] === v ? E[2 * e + 1] : E[2 * e];
                vs.push(v);
                const l = at.get(v);
                let nx = -1;
                if (l.length === 2)
                    for (const x of l)
                        if (!used[x]) {
                            nx = x;
                            break;
                        }
                if (nx < 0)
                    break;
                e = nx;
            } return vs; };
            for (const [v, l] of at)
                if (l.length !== 2)
                    for (const e of l)
                        if (!used[e])
                            emit(walk(e, v)); // 先从端点（交汇处）出发
            for (let e = 0; e < ne; e++)
                if (!used[e])
                    emit(walk(e, E[2 * e]));
        } // 剩下的是闭环
        return { pts: Float32Array.from(pts), off: Int32Array.from(off), A: Int32Array.from(A), B: Int32Array.from(B) };
    }
    // 标签对缓存：边的序号对应原始扫描顺序（每格先右边、再下边）。
    // L 必须在缓存生命周期内保持同一对象；修改后将所有变化的格子传给 update。
    function cache(L: any, FW: any, FH: any, pair: any) {
        const c = { L, FW, FH, pair, old: L.slice(), groups: new Map(), C: null };
        for (let y = 0; y < FH; y++)
            for (let x = 0; x < FW; x++) {
                const i = y * FW + x, a = L[i], b = L[y * FW + (x + 1) % FW];
                if (a !== b && pair(a, b))
                    addEdge(c, a < b ? a + ',' + b : b + ',' + a, i * 2);
                if (y + 1 < FH) {
                    const d = L[i + FW];
                    if (a !== d && pair(a, d))
                        addEdge(c, a < d ? a + ',' + d : d + ',' + a, i * 2 + 1);
                }
            }
        rebuild(c, new Set(c.groups.keys()), true);
        return c;
    }
    function edge(c: any, slot: any, L: any) {
        const { FW, FH, pair } = c, i = Math.floor(slot / 2), x = i % FW, y = Math.floor(i / FW);
        if (y >= FH || (slot % 2 && y + 1 >= FH))
            return null;
        const j = slot % 2 ? i + FW : y * FW + (x + 1) % FW, a = L[i], b = L[j];
        if (a === b || !pair(a, b))
            return null;
        const key = a < b ? a + ',' + b : b + ',' + a;
        return key;
    }
    function addEdge(c: any, key: any, slot: any) {
        let g = c.groups.get(key);
        if (!g)
            c.groups.set(key, g = { edges: new Set(), C: null, first: slot });
        g.edges.add(slot);
    }
    function rebuild(c: any, dirty: any, ordered = false) {
        for (const key of dirty) {
            const g = c.groups.get(key);
            if (!g)
                continue;
            if (c.I)
                removeGroup(c.I, g);
            if (!g.edges.size) {
                if (c.I && g.indexId !== undefined) {
                    c.I.groups[g.indexId] = null;
                    c.I.freeGroups.push(g.indexId);
                }
                c.groups.delete(key);
                continue;
            }
            const entries: any[] = Array.from(g.edges);
            if (!ordered)
                entries.sort((a, b) => a - b);
            g.first = entries[0];
            const E = [], FW = c.FW;
            for (const slot of entries) {
                const i = Math.floor(slot / 2), x = i % FW, y = Math.floor(i / FW);
                E.push(slot % 2 ? (y + 1) * FW + x : y * FW + (x + 1) % FW, (y + 1) * FW + (x + 1) % FW);
            }
            g.C = assemble(c.L, c.FW, [E]);
            if (c.I)
                addGroup(c.I, g);
        }
        const groups: any[] = Array.from(c.groups.values()).sort((a: any, b: any) => a.first - b.first);
        let np = 0, nc = 0;
        for (const g of groups) {
            np += g.C.pts.length;
            nc += g.C.A.length;
        }
        const pts = new Float32Array(np), off = new Int32Array(nc + 1), A = new Int32Array(nc), B = new Int32Array(nc);
        let p = 0, k = 0;
        for (const g of groups) {
            const C = g.C;
            pts.set(C.pts, p);
            A.set(C.A, k);
            B.set(C.B, k);
            for (let j = 1; j < C.off.length; j++)
                off[k + j] = p + C.off[j];
            p += C.pts.length;
            k += C.A.length;
        }
        return c.C = { pts, off, A, B };
    }
    function update(c: any, changedIndices: any) {
        const { L, old, FW, FH } = c, slots = new Set(), changed = [];
        for (const i of changedIndices) {
            if (!Number.isInteger(i) || i < 0 || i >= FW * FH)
                throw new RangeError('invalid changed cell');
            if (L[i] === old[i])
                continue;
            changed.push(i);
            const x = i % FW, y = Math.floor(i / FW);
            slots.add(i * 2);
            slots.add((y * FW + (x - 1 + FW) % FW) * 2);
            if (y + 1 < FH)
                slots.add(i * 2 + 1);
            if (y > 0)
                slots.add((i - FW) * 2 + 1);
        }
        if (!changed.length)
            return c.C;
        const dirty = new Set();
        for (const slot of slots) {
            const e = edge(c, slot, old);
            if (!e)
                continue;
            const g = c.groups.get(e);
            if (g) {
                g.edges.delete(slot);
                dirty.add(e);
            }
        }
        for (const i of changed)
            old[i] = L[i];
        for (const slot of slots) {
            const e = edge(c, slot, L);
            if (!e)
                continue;
            addEdge(c, e, slot);
            dirty.add(e);
        }
        // 两列地图在经度接缝的左右两侧重合，侧标签可能由另一条边的格子决定。
        if (FW <= 2)
            for (const key of c.groups.keys())
                dirty.add(key);
        // 标签变化即便不形成边，也可能改变后续操作的旧值；没有边变化时复用曲线。
        return dirty.size ? rebuild(c, dirty) : c.C;
    }
    // 可更新索引：每组保留独立曲线，节点在格子和标签组中各组成链表。
    // 空间槽位使用类型数组和空闲链表复用，反复编辑不会累积失效节点。
    function indexCache(c: any) {
        if (c.I)
            return c.I;
        const I = { incremental: true, FW: c.FW, FH: c.FH, head: new Int32Array(c.FW * c.FH).fill(-1),
            next: new Int32Array(0), prev: new Int32Array(0), groupNext: new Int32Array(0),
            segment: new Int32Array(0), chain: new Int32Array(0), owner: new Int32Array(0),
            cell: new Int32Array(0), groups: [], freeGroups: [], free: -1, size: 0 };
        c.I = I;
        for (const g of c.groups.values())
            addGroup(I, g);
        return I;
    }
    function growIndex(I: any) {
        const n = Math.max(1024, I.next.length * 2);
        for (const key of ['next', 'prev', 'groupNext', 'segment', 'chain', 'owner', 'cell']) {
            const a = new Int32Array(n);
            a.set(I[key]);
            I[key] = a;
        }
    }
    function addGroup(I: any, g: any) {
        if (g.indexId === undefined) {
            g.indexId = I.freeGroups.length ? I.freeGroups.pop() : I.groups.length;
            I.groups[g.indexId] = g;
        }
        g.indexHead = -1;
        const C = g.C, P = C.pts, { FW, FH } = I;
        for (let k = 0; k < C.A.length; k++)
            for (let i = C.off[k]; i + 3 < C.off[k + 1]; i += 2) {
                const ax = P[i], ay = P[i + 1], bx = P[i + 2], by = P[i + 3];
                const x0 = Math.floor(Math.min(ax, bx)), x1 = Math.floor(Math.max(ax, bx)), y0 = Math.max(0, Math.floor(Math.min(ay, by))), y1 = Math.min(FH - 1, Math.floor(Math.max(ay, by)));
                for (let y = y0; y <= y1; y++)
                    for (let x = x0; x <= x1; x++) {
                        const cell = y * FW + ((x % FW) + FW) % FW;
                        let e;
                        if (I.free >= 0) {
                            e = I.free;
                            I.free = I.next[e];
                        }
                        else {
                            if (I.size === I.next.length)
                                growIndex(I);
                            e = I.size++;
                        }
                        I.cell[e] = cell;
                        I.segment[e] = i;
                        I.chain[e] = k;
                        I.owner[e] = g.indexId;
                        I.prev[e] = -1;
                        I.next[e] = I.head[cell];
                        if (I.head[cell] >= 0)
                            I.prev[I.head[cell]] = e;
                        I.head[cell] = e;
                        I.groupNext[e] = g.indexHead;
                        g.indexHead = e;
                    }
            }
    }
    function removeGroup(I: any, g: any) {
        if (g.indexHead === undefined)
            return;
        for (let e = g.indexHead; e >= 0;) {
            const next = I.groupNext[e], p = I.prev[e], n = I.next[e];
            if (p < 0)
                I.head[I.cell[e]] = n;
            else
                I.next[p] = n;
            if (n >= 0)
                I.prev[n] = p;
            I.next[e] = I.free;
            I.free = e;
            e = next;
        }
        g.indexHead = -1;
    }
    // At a curve vertex the nearest feature has two tangents. Extrapolating just
    // one segment paints triangular fans outside tiny enclaves and coastal ends.
    function curveSide(C: any, k: any, i: any, gx: any, gy: any, W: any) {
        const p = C.pts, start = C.off[k], last = C.off[k + 1] - 2;
        let dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1];
        let px = gx - p[i], py = gy - p[i + 1];
        px -= Math.round(px / W) * W;
        const dot = px * dx + py * dy, length2 = dx * dx + dy * dy;
        if (!length2)
            return undefined;
        if (dot <= 0 || dot >= length2) {
            const at = dot <= 0 ? i : i + 2;
            const closed = p[start] === p[last] && p[start + 1] === p[last + 1];
            if (!closed && (at === start || at === last))
                return undefined;
            const prev = at === start ? last - 2 : at - 2, next = at === last ? start + 2 : at + 2;
            const ux = p[at] - p[prev], uy = p[at + 1] - p[prev + 1];
            const vx = p[next] - p[at], vy = p[next + 1] - p[at + 1];
            const u = Math.hypot(ux, uy) || 1, v = Math.hypot(vx, vy) || 1;
            dx = ux / u + vx / v;
            dy = uy / u + vy / v;
            px = gx - p[at];
            px -= Math.round(px / W) * W;
            py = gy - p[at + 1];
        }
        return dx * py - dy * px > 0 ? C.A[k] : C.B[k];
    }
    function sideCached(I: any, gx: any, gy: any, r: any) {
        const { FW, FH, head, next, segment, chain, owner, groups } = I, cx = Math.floor(gx), cy = Math.floor(gy);
        let best = (r + 0.5) * (r + 0.5), winner, bestChain, bestCell = -1, bestFirst = -1, bestSegment = -1, cellOrder = 0;
        for (let y = Math.max(0, cy - r); y <= Math.min(FH - 1, cy + r); y++)
            for (let x = cx - r; x <= cx + r; x++, cellOrder++) {
                for (let e = head[y * FW + ((x % FW) + FW) % FW]; e >= 0; e = next[e]) {
                    const g = groups[owner[e]], C = g.C, P = C.pts, i = segment[e], k = chain[e];
                    const ax = P[i], ay = P[i + 1], dx = P[i + 2] - ax, dy = P[i + 3] - ay;
                    let px = gx - ax;
                    px -= Math.round(px / FW) * FW;
                    const py = gy - ay;
                    const L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2)), qx = px - t * dx, qy = py - t * dy, d = qx * qx + qy * qy;
                    if (d < best || (d === best && cellOrder === bestCell && (g.first > bestFirst || (g.first === bestFirst && i > bestSegment)))) {
                        best = d;
                        bestCell = cellOrder;
                        bestFirst = g.first;
                        bestSegment = i;
                        winner = C;
                        bestChain = k;
                    }
                }
            }
        return winner && curveSide(winner, bestChain, bestSegment, gx, gy, FW);
    }
    // 空间索引：每个像素格挂上穿过它的曲线小段，供填色查“离这里最近的界线、我在哪一侧”
    function index(C: any, FW: any, FH: any) {
        const head = new Int32Array(FW * FH).fill(-1), nxt = [], seg = [];
        const P = C.pts;
        for (let k = 0; k < C.A.length; k++)
            for (let i = C.off[k]; i + 3 < C.off[k + 1]; i += 2) {
                const ax = P[i], ay = P[i + 1], bx = P[i + 2], by = P[i + 3];
                const x0 = Math.floor(Math.min(ax, bx)), x1 = Math.floor(Math.max(ax, bx)), y0 = Math.max(0, Math.floor(Math.min(ay, by))), y1 = Math.min(FH - 1, Math.floor(Math.max(ay, by)));
                for (let y = y0; y <= y1; y++)
                    for (let x = x0; x <= x1; x++) {
                        const c = y * FW + ((x % FW) + FW) % FW;
                        nxt.push(head[c]);
                        seg.push(i, k);
                        head[c] = nxt.length - 1;
                    }
            }
        return { head, nxt: Int32Array.from(nxt), seg: Int32Array.from(seg), C, FW, FH };
    }
    // (gx, gy) 周围 (2r+1)² 个像素格、r + 0.5 像素内最近的一段界线：返回该点所在一侧的标签；没有界线则返回 undefined
    function side(I: any, gx: any, gy: any, r: any) {
        if (I.incremental)
            return sideCached(I, gx, gy, r);
        const { head, nxt, seg, C, FW, FH } = I, P = C.pts, cx = Math.floor(gx), cy = Math.floor(gy);
        let best = (r + 0.5) * (r + 0.5), bk = -1, bs = 0;
        for (let y = Math.max(0, cy - r); y <= Math.min(FH - 1, cy + r); y++)
            for (let x = cx - r; x <= cx + r; x++) {
                for (let e = head[y * FW + ((x % FW) + FW) % FW]; e >= 0; e = nxt[e]) {
                    const i = seg[2 * e], k = seg[2 * e + 1];
                    const ax = P[i], ay = P[i + 1], dx = P[i + 2] - ax, dy = P[i + 3] - ay;
                    let px = gx - ax;
                    px -= Math.round(px / FW) * FW;
                    const py = gy - ay;
                    const L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, (px * dx + py * dy) / L2)), qx = px - t * dx, qy = py - t * dy, d = qx * qx + qy * qy;
                    if (d < best) {
                        best = d;
                        bk = k;
                        bs = i;
                    }
                }
            }
        return bk < 0 ? undefined : curveSide(C, bk, bs, gx, gy, FW);
    }
    G.Edges = { chains, curve, index, side, cache, update, indexCache };
})(typeof self !== 'undefined' ? self : this);
