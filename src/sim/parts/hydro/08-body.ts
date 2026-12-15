        // ---------- 5. 河段折线（在汇流点切开）与精确河口 ----------
        const bil = (A: any, x: number, y: number) => { let sx = x - 0.5, sy = Math.min(HHyd - 1.001, Math.max(0, y - 0.5)); sx = ((sx % WHyd) + WHyd) % WHyd; const x0 = sx | 0, tx = sx - x0, x1 = x0 + 1 === WHyd ? 0 : x0 + 1, y0 = sy | 0, ty = sy - y0, y1 = Math.min(HHyd - 1, y0 + 1); return (A[y0 * WHyd + x0] * (1 - tx) + A[y0 * WHyd + x1] * tx) * (1 - ty) + (A[y1 * WHyd + x0] * (1 - tx) + A[y1 * WHyd + x1] * tx) * ty; };
        const centerHyd = (c: number) => { const y = (c / WHyd) | 0; return [c - y * WHyd + 0.5, y + 0.5]; };
        // 在 first→last 线段上求 f=0 的交点（二分）
        function root(first: any, last: any, f: any) {
            let a = 0, b = 1, fa = f(first[0], first[1]);
            if (fa <= 0)
                return first;
            {
                let k = 1;
                while (k < 3 && f(first[0] + (last[0] - first[0]) * k, first[1] + (last[1] - first[1]) * k) > 0)
                    k += 0.25;
                last = [first[0] + (last[0] - first[0]) * k, first[1] + (last[1] - first[1]) * k];
            } /* 亚格网岸线可能比格心更靠外：沿流向延伸到真正入水 */
            for (let it = 0; it < 30; it++) {
                const m = (a + b) / 2, v = f(first[0] + (last[0] - first[0]) * m, first[1] + (last[1] - first[1]) * m);
                if (v > 0)
                    a = m;
                else
                    b = m;
            }
            const t = (a + b) / 2;
            return [first[0] + (last[0] - first[0]) * t, first[1] + (last[1] - first[1]) * t];
        }
        const lakeSoft = new Float32Array(NHyd);
        if (!imported) { // 湖岸沿连续地表与水面的交线。
            const lvN = new Float32Array(NHyd).fill(NaN);
            for (let i = 0; i < NHyd; i++)
                if (lakeHyd[i])
                    lvN[i] = lakeLevel[i];
            for (let i = 0; i < NHyd; i++)
                if (lakeHyd[i])
                    for (let k = 0; k < 8; k++) {
                        const j = nbHyd(i, k);
                        if (j >= 0 && !lakeHyd[j] && !(lvN[j] >= lakeLevel[i]))
                            lvN[j] = lakeLevel[i];
                    }
            for (let i = 0; i < NHyd; i++) {
                const L = lvN[i];
                if (L !== L) {
                    lakeSoft[i] = 0;
                    continue;
                }
                const v = 0.5 + 0.45 * Math.tanh((L - eD[i]) / 6);
                lakeSoft[i] = lakeHyd[i] ? Math.max(0.55, v) : Math.min(0.45, v);
            }
        }
        const lakeView = new Float32Array(NHyd);
        if (imported) {
            for (let i = 0; i < NHyd; i++)
                lakeSoft[i] = lakeView[i] = lakeHyd[i];
            G.Noise.bindTerrain(lakeSoft, imported);
            G.Noise.bindTerrain(lakeView, imported);
        }
        else
            lakeView.set(lakeSoft);
        const seaF = (x: number, y: number) => G.Noise.coastSurface(eD, WHyd, HHyd, x, y);
        const lakeF = (x: number, y: number) => !PHyd.outlineLakes && inputLakes && bil(inputLakes, x, y) > 0 ? seaF(x, y) : 0.5 - G.Noise.surface(lakeSoft, WHyd, HHyd, x, y);
        const inc = incomingS();
        const lakeIn = new Uint8Array(NHyd);
        for (let i = 0; i < NHyd; i++)
            if (lakeHyd[i] && down[i] >= 0 && stream[down[i]])
                lakeIn[down[i]] = 1;
        // 潮汐（第 8 题）：一颗大卫星潮差大，河口多成喇叭口三角湾、潮滩盐沼；无卫星或仅星环时潮差小，河口三角洲更发育
        const tide = ({ one: 1, many: 0.65, none: 0.2, ring: 0.2 } as any)[cfgHyd.moons] ?? 1;
        const reaches: any[] = [], meta: any[] = [], riverWraps: any[] = [], mouths: any[] = [], deltaCand: any[] = [];
        const vtx = (pts: any, p: any, c: number) => {
            (pts.cells ||= []).push(c);
            pts.push(p[0], p[1], qHyd[c], annualOnly ? qHyd[c] : qs[0][c], annualOnly ? qHyd[c] : qs[1][c],
                annualOnly ? qHyd[c] : qs[2][c], annualOnly ? qHyd[c] : qs[3][c]);
        };
        // 湖泊出口与汇流点同为河段节点。出湖河段单独起笔，按流经的干流定级。
        // 河道擦过湖岸（两格中心连线掠过湖面）时在触水处入湖，下游从出水处另起一段，不再整段丢失
        const isNode = (c: number) => inc[c] !== 1 || lakeIn[c];
        // 曲线河（1.6.4）：画过的格按笔迹上的精确点出顶点，这些顶点记入 fixedV，之后不切角、不加蜿蜒——编辑成什么样，河就是什么样
        const exact = edits?.exact?.size ? edits.exact : null, fixedV = new Set<any>();
        // 笔迹经过的陆上格一律照笔迹走：近海平面的低地上，显示岸线会冒出零星小水点，不能让河在那里断掉
        const spots = (c: number) => {
            const e = exact && !oceanHyd[c] && !lakeHyd[c] ? exact.get(c) : null;
            if (!e)
                return [centerHyd(c)];
            const out = e.map((p: any) => [p[0], p[1]]);
            for (const p of out)
                fixedV.add(p[0] + ',' + p[1]);
            return out;
        };
        // 下一格的入口：曲线河取笔迹进入该格的第一点（入海、入湖格要确实在水里才用），否则格心
        // 陆上格取 spots 的第一点，与从该格起笔的河段首点一致（汇流点共用顶点）
        const entry = (d: number, ref: any, wetAt?: any) => {
            let pd: any;
            if (wetAt) {
                const e = exact ? exact.get(d) : null;
                pd = e && wetAt(e[0][0], e[0][1]) <= 0 ? [e[0][0], e[0][1]] : centerHyd(d);
            }
            else
                pd = spots(d)[0].slice();
            const fixed = fixedV.size && fixedV.has(pd[0] + ',' + pd[1]);
            pd[0] = ref[0] + (((pd[0] - ref[0]) + WHyd / 2) % WHyd + WHyd) % WHyd - WHyd / 2;
            if (fixed)
                fixedV.add(pd[0] + ',' + pd[1]);
            return pd;
        };
        const restartFrom = new Map<any, any>(), restartQ: any[] = [], begun = new Uint8Array(NHyd);
        const traceReach = (s: number) => {
            begun[s] = 1;
            let pts: any = [], c = s, startCell = s, endKind = 'sink', endCell = -1;
            // 湖泊出口：从湖岸起笔
            if (restartFrom.has(s) && !lakeIn[s]) {
                const q1 = restartFrom.get(s), b = centerHyd(s);
                b[0] = q1[0] + (((b[0] - q1[0]) + WHyd / 2) % WHyd + WHyd) % WHyd - WHyd / 2;
                vtx(pts, root(b, q1, lakeF), s);
            }
            else if (lakeIn[s]) {
                for (let k = 0; k < 8; k++) {
                    const j = nbHyd(s, k);
                    if (j >= 0 && lakeHyd[j] && down[j] === s) {
                        const a = centerHyd(j), b = centerHyd(s);
                        b[0] = a[0] + (((b[0] - a[0]) + WHyd / 2) % WHyd + WHyd) % WHyd - WHyd / 2;
                        vtx(pts, root(b, a, lakeF), s);
                        break;
                    }
                }
            }
            for (let guard = 0; guard < 20000; guard++) {
                const P = spots(c);
                let p: any = null;
                for (p of P) {
                if (pts.length && Math.abs(p[0] - pts[pts.length - 7]) > WHyd / 2) { // 跨经度接缝：前段多画一格到接缝外（x 超出 0..W），后段从接缝另一侧的上一点起笔——两段在接缝处首尾相接，不再空出一格宽的竖条
                    const sh = p[0] < pts[pts.length - 7] ? WHyd : -WHyd, prev = pts.slice(-7);
                    prev.cells = [pts.cells.at(-1)];
                    if (pts.length >= 7) {
                        vtx(pts, [p[0] + sh, p[1]], c);
                    }
                    if (pts.length >= 14) {
                        riverWraps.push(reaches.length);
                        reaches.push(pts);
                        meta.push({ start: startCell, kind: 'wrap' });
                    }
                    if (fixedV.has(prev[0] + ',' + prev[1]))
                        fixedV.add((prev[0] - sh) + ',' + prev[1]);
                    if (fixedV.has(p[0] + ',' + p[1]))
                        fixedV.add((p[0] + sh) + ',' + p[1]);
                    prev[0] -= sh;
                    pts = prev;
                    startCell = -1;
                }
                vtx(pts, p, c);
                }
                const d = down[c];
                if (d < 0)
                    break;
                if (oceanHyd[d] || lakeHyd[d]) { // 河口：地面 = 水面 的精确交点
                    const pd = entry(d, p, oceanHyd[d] ? seaF : lakeF);
                    vtx(pts, root(p, pd, oceanHyd[d] ? seaF : lakeF), c);
                    endKind = oceanHyd[d] ? 'ocean' : 'lake';
                    endCell = d;
                    const mp = pts.slice(-7);
                    if (oceanHyd[d] && qHyd[c] > qthHyd * 30)
                        mouths.push(p[0], p[1], qHyd[c]);
                    if (oceanHyd[d] && qHyd[c] > qthHyd * 30 * (0.45 + 0.75 * tide))
                        deltaCand.push({ x: mp[0], y: mp[1], dx: pd[0] - p[0], dy: pd[1] - p[1], q: qHyd[c], cell: c });
                    break;
                }
                if (!stream[d])
                    break;
                if (!(exact && exact.has(c) && exact.has(d))) { // 两格中心之间若掠过水面（窄地峡、海湾），河流在第一处触水点入海，不横穿水面（照笔迹走的两格之间不查）
                    const pd = entry(d, p);
                    let hit = -1;
                    for (let t = 1; t <= 6; t++) {
                        const x = p[0] + (pd[0] - p[0]) * t / 6, y = p[1] + (pd[1] - p[1]) * t / 6;
                        if (G.Noise.coastSurface(eD, WHyd, HHyd, x, y) <= 0 || G.Noise.surface(lakeSoft, WHyd, HHyd, x, y) >= 0.5) {
                            hit = t;
                            break;
                        }
                    }
                    if (hit > 0) {
                        const q0 = [p[0] + (pd[0] - p[0]) * (hit - 1) / 6, p[1] + (pd[1] - p[1]) * (hit - 1) / 6], q1 = [p[0] + (pd[0] - p[0]) * hit / 6, p[1] + (pd[1] - p[1]) * hit / 6];
                        const sea = G.Noise.coastSurface(eD, WHyd, HHyd, q1[0], q1[1]) <= 0;
                        vtx(pts, root(q0, q1, sea ? seaF : lakeF), c);
                        endKind = sea ? 'ocean' : 'lake';
                        endCell = d;
                        if (!sea && !lakeHyd[d] && !oceanHyd[d] && stream[d] && !isNode(d) && !begun[d] && !restartFrom.has(d)) {
                            restartFrom.set(d, q1);
                            restartQ.push(d);
                        }
                        break;
                    }
                }
                if (isNode(d)) {
                    const pd = entry(d, p);
                    vtx(pts, pd, d);
                    endKind = 'conf';
                    endCell = d;
                    break;
                } // 汇流点：共享顶点（跨接缝时取与本段同侧的副本，照样连上）
                c = d;
            }
            if (pts.length >= 14) {
                reaches.push(pts);
                meta.push({ start: startCell, kind: endKind, cell: endCell, fixedMouth: edits?.mouths.has(c) });
            }
        };
        for (let s = 0; s < NHyd; s++)
            if (stream[s] && isNode(s))
                traceReach(s);
        for (let h = 0; h < restartQ.length; h++)
            if (!begun[restartQ[h]])
                traceReach(restartQ[h]);
