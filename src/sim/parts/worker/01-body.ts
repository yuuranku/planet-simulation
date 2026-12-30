    const inWorker = typeof document === 'undefined' && typeof importScripts === 'function';
    const RESOURCE_BUILD = '180010';
    if (inWorker)
        importScripts(...['../data/naturals.js', '../data/works.js', '../data/wonders.js', 'noise-core.js', 'noise.js', 'edges.js', 'libraries.js', 'culture-ext.js', 'naming.js', 'admin.js', 'religions.js', 'institutions.js', 'human-rules.js', 'human-anchors.js', 'human-population.js', 'human-economy.js', 'human-fortifications.js', 'holy-war.js', 'history/date.js', 'military.js', 'terrain-coast.js', 'terrain-import.js', 'planet.js', 'ancient-sea.js', 'ancient-fault.js', 'ancient-uplands.js', 'world-tree.js', 'ancient-placement.js', 'climate-normals.js', 'climate.js', 'hydro.js', 'geology.js', 'resource-rules.js', 'resource-balance.js', 'market-workers.js', 'trade-atlas.js', 'distribution-atlas.js', 'distribution-labels.js', 'ocean.js', 'hydro-regime.js', 'hazards.js', 'soil.js', 'navigation-overland.js', 'navigation.js', 'history/query.js', 'life-paths.js', 'life-story.js', 'life.js', 'life-text.js', 'ice-refuge.js', 'society.js', 'road-display.js', 'borders.js', 'citysite.js', 'city-input.js', 'magic.js', 'magic-relief.js', 'render.js', 'naturals.js', 'history/regions.js', 'history/dawn.js', 'history/cities.js', 'history/domestic-roads.js', 'history/administration.js', 'history/province-regime.js', 'history/territory.js', 'history/works-sim.js', 'history/works-geo.js', 'history/magic-civil.js', 'history/wonders.js', 'history/peoples.js', 'history/climate-pressure.js', 'history/polity.js', 'history/outline.js', 'history/heritage.js', 'history/dejure.js', 'history/church.js', 'history/apply.js', 'history/index.js', 'deep-history.js', 'deep-atlas.js', 'coast-noise.js', 'coast-field.js', 'creation.js', 'creation-human.js', 'creation-bridge.js', 'creation-current.js', 'creation-finalize.js', 'earth-cache.js', 'world-snapshot.js', '../app/world-package.js'].map(src => src + '?build=' + RESOURCE_BUILD));
    // 经典脚本在 Worker 与主线程共享全局声明，Worker 仅访问本入口载入的模块。
    type WorkerModules = Pick<typeof G,
        'Creation'|'Noise'|'Climate'|'AdminSys'|'Soil'|'Hydro'|'Society'|'CreationBridge'|'History'|'HistoryApply'|
        'HistoryDejure'|'DataNaturals'|'AncientPlacement'|'TerrainImport'|'WorldTree'|'AncientSea'|'AncientFault'|
        'AncientUplands'|'MagicField'|'MagicRelief'|'HumanRules'|'Planet'|'GeoSubstrate'|'HistoryRegions'|
        'HistoryDawn'|'CreationCurrent'|'CreationFinalize'|'WorldSnapshot'|'EarthCache'|'NameGen'|'CULTURE_LIBRARIES'|
        'Borders'|'HumanAnchors'|'RegimeProvinces'|'HistoryAdministration'|'Render'|'CityInput'|'roadDisplay'|
        'Navigation'|'HistoryDate'|'NaturalWonders'|'MagicCivil'|'DistributionLabels'|'CitySite'|'WorldPackage'|'Life'>;
    const GWor = self as typeof self & WorkerModules & {
        navigator: Navigator;
        NavigationOverland: { withTerrain<T>(P: GeoInput['P'], Hy: GeoInput['Hy'], run: () => T): T };
        DeepAtlas: { build(source:object,kind:string):object };
        DeepHistory: { router(layer:object):unknown; planRoute(layer:object,points:{city?:number}[],year?:number):unknown };
    };
    interface PreparedCurrentWorld {
        base: object;
        next: GeoInput & { cfg: GeoConfig; Geo?: GeoWorldData };
        renderer: object;
    }
    interface WorkerRenderer {
        pal: Record<string, Uint8Array>;
        political?(): { C: { A: Int32Array; B: Int32Array; off: Int32Array; pts: Float32Array }; topicOf(m: number): number } | null;
        warmCoastElev?(): void;
        renderTerrainPatch(req: unknown, patch: unknown, water: unknown): Uint8ClampedArray;
        render(req: Record<string, unknown>): StripRenderBuffer & { height: Float32Array; lake: Uint8Array };
    }
    let world: Parameters<typeof publishWorld>[0] | null = null, atlas: Record<string,unknown> | null = null, RWor: WorkerRenderer | null = null,
        preparedCurrent: PreparedCurrentWorld | null = null, rollbackCurrent: Record<string, unknown> | null = null;
    interface StagedWorldPack {
        token: number;
        world: Record<string, unknown>;
        codeKey: unknown;
    }
    let stagedPack: StagedWorldPack | null = null;
    let activeDecodeId: number | null = null;
    let packSnapshotTimer: { id: ReturnType<typeof setTimeout>; run: () => void } | null = null;
    let genEpoch = 0, worldGen = 0;
    const terrainPreviews = new Map();
    let brushLakes: {
        base: unknown;
        key: unknown;
        lake: Uint8Array;
        surface: Float32Array;
        rel: Float32Array;
        lakeNear: Uint8Array;
        lakeLv: Float32Array;
        depth: Float32Array;
        outlineLakes: Uint8Array | null;
    } | null = null;
    let editorNature: {
        base: object | null;
        srcHy: object | null | undefined;
        key: string;
        elev: Float32Array;
        lakes?: Uint8Array | null;
        fields: Omit<GeoInput, 'geoEdits'> & { geoEdits?: CreationGeoBlock | undefined; Geo?: GeoWorldData };
    } | null = null;
    let boundNature: {key:string; current:boolean; fields:object; world:unknown; config:string; coastVersion:number} | null = null, natureSequence = 0;
    const generatedSocieties = new WeakMap();
    function humanConfigKey(cfg: { terrainInput?: unknown; creationTerrain?: unknown; [key: string]: unknown }) {
        // The physical inputs are checked by identity. Image import metadata is not a society parameter.
        const { terrainInput, creationTerrain, ...settings } = cfg;
        return JSON.stringify(settings);
    }
    const natureConfigKey = GWor.Creation.natureConfigKey;
    function equalRaster(a: ArrayLike<number> | null | undefined, b: ArrayLike<number> | null | undefined) {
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
    function contours(field: ArrayLike<number>, W: number, H: number, levels: Iterable<number>, scale: number, wrap?: boolean, exact?: boolean) {
        const out: { level: number; pts: Float32Array }[] = [];
        const HE = W * H;
        for (const L of levels) {
            const segA: number[] = [], segB: number[] = [], adj = new Map<number, number[]>(), ex = new Map<number, number>(), ey = new Map<number, number>();
            const ep = (id: number) => {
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
                    const hz = x1 !== x0, at = (k: number) => hz ? field[y0 * W + (((x0 + k) % W) + W) % W] : field[Math.min(H - 1, Math.max(0, y0 + k)) * W + (x0 % W)];
                    const p0 = at(-1), p3 = at(2);
                    let a = 0, b = 1;
                    const f = (u: number) => GWor.Noise.cr(p0, e0, e1, p3, u) - L, fa = f(0);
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
            const add = (a: number, b: number) => { const s = segA.length; segA.push(a); segB.push(b); ep(a); ep(b); (adj.get(a) || adj.set(a, []).get(a)!).push(s); (adj.get(b) || adj.set(b, []).get(b)!).push(s); };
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
                const walk = (start: number) => { const arr = [start]; let cur = start; for (;;) {
                    const l = adj.get(cur) || [];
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
                const pts: number[] = [], width = W * scale;
                let prevX = ex.get(ch[0])!;
                for (const id of ch) {
                    let x = ex.get(id)!;
                    if (wrap !== false && Math.abs(x - prevX) > width / 2)
                        x += Math.round((prevX - x) / width) * width;
                    pts.push(x, ey.get(id)!);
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
    function clipCoast(list: { level: number; pts: Float32Array }[], A: ArrayLike<number>, W: number, H: number, STEP: number) {
        // 远景矢量等高线：全球批量裁剪，用格网距离快速估算（放大出图的栅格等高线另按精确岸距）
        GWor.Noise.setCoastDistFast(true);
        try {
            return clipCoastRun(list, A, W, H, STEP);
        }
        finally {
            GWor.Noise.setCoastDistFast(false);
        }
    }
    function clipCoastRun(list: { level: number; pts: Float32Array }[], A: ArrayLike<number>, W: number, H: number, STEP: number) {
        const out: { level: number; pts: Float32Array }[] = [], cs = (x: number, y: number) => GWor.Noise.coastSurface(A, W, H, x, y, true);
        for (const c of list) {
            // 陆上等高线还要落在近岸收口后的地表上（与设色、晕渲的岸坡一致），不再一头扒到海岸线上
            const a = c.pts, want = c.level > 0, L = c.level, ok: (v: number, x: number, y: number) => boolean = want ? (v: number, x: number, y: number) => Boolean(GWor.Noise.coastKeeps(L, v, A, W, H, x, y)) : (v: number) => v <= 0;
            let run: number[] | null = null;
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
                            if (lok && run) {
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
                    if (lok && run)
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
    function boundaryLines(lab: ArrayLike<number>, W: number, H: number, accept: (a: number, b: number, i: number, r: number) => boolean, scale: number, fine?: boolean) {
        const segs: number[] = [];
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
        const key = (x: number, y: number) => y * W + (x % W), adj = new Map<number, number[]>();
        for (let k = 0; k < segs.length; k += 4)
            for (const kk of [key(segs[k], segs[k + 1]), key(segs[k + 2], segs[k + 3])]) {
                let l = adj.get(kk);
                if (!l)
                    adj.set(kk, l = []);
                l.push(k);
            }
        const used = new Uint8Array(segs.length / 4), out: Float32Array[] = [];
        for (let s0 = 0; s0 < segs.length; s0 += 4) {
            if (used[s0 / 4])
                continue;
            used[s0 / 4] = 1;
            const walk = (x: number, y: number) => { const pts: [number, number][] = []; for (;;) {
                const here = key(x, y), l = adj.get(here) || [];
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
                pts = pts.filter((_p, k) => k % 2 === 0 || k === pts.length - 1);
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
    function zoneLabels(cls: ArrayLike<number>, cw: number, ch: number, minN: number, cap: number) {
        const N = cw * ch, dist = new Int16Array(N).fill(-1), q = new Int32Array(N), lab = new Uint8Array(N);
        const nb4 = (i: number, k: number) => { const y = (i / cw) | 0, x = i - y * cw; if (k === 0)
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
        type Anchor = { c: number; g: number; x: number; y: number; d: number; n: number; a: number; el: number; sub?: 1 };
        const out: Anchor[] = [], extra: Anchor[] = [];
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
                const B = 24, blk = new Map<number, number>();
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
    function blurPopulationGrid(F: ArrayLike<number>, cw: number, ch: number) {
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
    interface PopulationDensityGrid {
        W: number;
        H: number;
        popDensity: ArrayLike<number>;
        land: ArrayLike<number>;
        ice: ArrayLike<number>;
        hist?: { area?: ArrayLike<number> };
        populationDensitySmoothed?: Float32Array;
        stats: {
            populationDensityMean?: number;
            populationDensityUniform?: boolean;
            populationDensityBreaks?: number[];
            populationDensityHigh?: number;
        };
    }
    function populationDensityScale(Cv: PopulationDensityGrid, settledCoasts?: { has(i: number): boolean }, rowArea: ArrayLike<number> | undefined = Cv.hist?.area) {
        if (!rowArea) throw new Error('缺少人口密度分级所需的行面积');
        // 同一世界以有人陆地的面积加权分位数分级；平滑时海洋、冰盖和无人区不参与平均。
        const { W, H } = Cv, N = Cv.popDensity.length;
        const smoothDensity = Cv.populationDensitySmoothed = new Float32Array(N), weights = new Float32Array(N);
        const tmpDensity = new Float32Array(N), tmpWeights = new Float32Array(N);
        const occupied = (i: number) => Cv.popDensity[i] > 0 && (Cv.land[i] && !Cv.ice[i] || settledCoasts?.has(i));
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
            const percentiles = [0.1, 0.35, 0.65, 0.9, 0.995], values: number[] = [];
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
  function oceanCurrentLines(K: {
    cW: number; cH: number; cellKm: number;
    curU: ArrayLike<number>; curV: ArrayLike<number>; anomaly: ArrayLike<number>;
    isLand: ArrayLike<number>; distLand: ArrayLike<number>;
  }, P: { W: number; H: number; elev: ArrayLike<number> }, Hy: { lake: ArrayLike<number> }) {
    const { cW, cH, curU, curV, anomaly, isLand } = K;
    const f = P.W / cW, wrap = (x: number, width: number) => (x % width + width) % width;
    const increment = Math.max(0.46, cW / 480);
    const parallelScale = new Float32Array(cH);
    for (let y = 0; y < cH; y++) {
      parallelScale[y] = 1 / Math.max(0.2, Math.cos(((y + 0.5) / cH - 0.5) * Math.PI));
    }

    // 沿整段遍历细网格，窄地峡、小岛及湖泊同样能阻断洋流。
    function seaSegment(ax: number, ay: number, bx: number, by: number) {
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
          if (GWor.Noise.coastSurface(P.elev, P.W, P.H, x0 + dx * t, y0 + dy * t, true) >= 0) return false;
        }
      }
      return true;
    }

    function sample(x: number, y: number, out: Float64Array) {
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

    const xy: number[] = [], heat: number[] = [], tiers: number[] = [], speeds: number[] = [], offsets = [0], lane: number[] = [], smooth: number[] = [], mains: { path: number[][]; tier: number }[] = [];
    const state = new Float64Array(4), mid = new Float64Array(4);
    function storePath(path: number[][], tier: number, side: number) {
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
    function companion(path: ArrayLike<ArrayLike<number>>, pivot: number, side: number, separation: number) {
      const before = path[pivot - 1], center = path[pivot], after = path[pivot + 1];
      const dx = after[0] - before[0], dy = after[1] - before[1], norm = Math.hypot(dx, dy);
      if (norm < 0.001) return null;
      const x0 = center[0] - side * separation * dy / norm, y0 = center[1] + side * separation * dx / norm;
      if (!seaSegment(center[0], center[1], x0, y0) || !sample(x0, y0, state)) return null;
      const seed = [x0, y0, state[2], state[3]];
      function follow(sign: number) {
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
      function mark(x: number, y: number) {
        const col = Math.floor(x / step), row = Math.floor(y / step);
        for (let dy = -2; dy <= 2; dy++) {
          const r = row + dy;
          if (r < 0 || r >= rows) continue;
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dy * dy <= 5) occupied[r * cols + wrap(col + dx, cols)] = 1;
          }
        }
      }
      const nearLine = (x: number, y: number) => occupied[Math.floor(y / step) * cols + wrap(Math.floor(x / step), cols)];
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
      function trace(seed: { x: number; y: number }, sign: number) {
        const points: number[][] & { closed?: boolean } = [];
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
