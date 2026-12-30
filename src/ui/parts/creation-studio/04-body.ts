    async function onUp(e: PointerEvent) {
        if (!ptrs.has(e.pointerId))
            return;
        if (dragCity && dragCity.pointerId === e.pointerId) {
            if (e.type === 'pointercancel')
                cancelCityDrag();
            else
                onMove(e);
        }
        ptrs.delete(e.pointerId);
        if (pinch) {
            if (ptrs.size < 2)
                pinch = null;
            return;
        }
        if (panning) {
            panning = null;
            return;
        }
        if (S.roadGesture && S.roadGesture.pointerId === e.pointerId) {
            completeRoadGesture(S.roadGesture, e);
            return;
        }
        if (S.geoGesture?.pointerId === e.pointerId) {
            const g: GeoGestureStudio = S.geoGesture;
            S.geoGesture = null;
            if (e.type === 'pointerup' && !S.busy && !S.ro && !S.compare && S.tool === g.tool) {
                const [x, y] = toCell(e.offsetX, e.offsetY);
                if (g.tool === 'geoRock') extendGeoStudio(g, x, y);
                commitGeoStudio(g, e.pointerType);
            }
            draw();
            return;
        }
        if (S.riverGesture && S.riverGesture.pointerId === e.pointerId) {
            const g = S.riverGesture;
            S.riverGesture = null;
            if (g.kind === 'edit') {
                if (!S.busy)
                    completeRiverEdit(g, e);
                else
                    draw();
                return;
            }
            if (e.type === 'pointerup' && !S.busy) {
                if (g.kind === 'draw' && !g.moved)
                    riverDraftTap(g.pts[0], g.pts[1], e.pointerType);
                else {
                    const [x, y] = toCell(e.offsetX, e.offsetY), lx = g.pts[g.pts.length - 2], ly = g.pts[g.pts.length - 1];
                    if (Math.hypot(x - lx, y - ly) >= 0.1)
                        g.pts.push(x, clampStudio(y, 0, doc().H - 0.001));
                    if (g.kind === 'cut')
                        commitRiverGesture(g);
                    else
                        commitRiverStroke(g);
                }
            }
            draw();
            return;
        }
        if (canvasTap?.pointerId === e.pointerId) {
            const tap = canvasTap;
            canvasTap = null;
            applyCanvasTap(tap, e);
            return;
        }
        if (e.type === 'pointercancel') {
            S.lasso = null;
            cancelStroke();
            draw();
            return;
        }
        const d = doc();
        if (S.stroke) {
            const st = S.stroke, [x, y] = toCell(e.offsetX, e.offsetY), last = st.last;
            // pointerup 可能早于最后一个 pointermove；补上松开点及其整段预览。
            if (e.type === 'pointerup' && last && (x !== last[0] || y !== last[1])) {
                if (st.kind === 'terrain') {
                    C.strokeTo(d, st, x, y);
                    growBox(x, y, last);
                    growLiveBox(x, y, last);
                    S.baseDirty = true;
                }
                else {
                    C.labelTo(d, st, x, y);
                    growBox(x, y, last);
                    S.labelDirty = true;
                }
            }
            S.stroke = null;
            if (st.kind === 'terrain') {
                const rec = C.endStroke(d, st);
                if (rec) {
                    push(rec);
                    d.terrainRev++;
                    changed('terrain', rec.rect, rec);
                }
                else {
                    if (S.analysisRev !== d.terrainRev)
                        scheduleAnalysis();
                    if (S.liveBox || (S.coastPending && !S.coastInFlight)) {
                        if (S.coastPendingFull) S.fullCoastPending = true;
                        scheduleCoast(!!(S.coastPending && !S.coastInFlight));
                    }
                    if (S.lakePreviewRev !== d.terrainRev)
                        scheduleLakePreview(S);
                }
            }
            else {
                if (S.coastPending && !S.coastInFlight) {
                    if (S.coastPendingFull) S.fullCoastPending = true;
                    scheduleCoast(true);
                }
                const rec = commitLabelStudio(() => C.endLabel(d, st)), cb = S.cBefore;
                S.cBefore = null;
                if (st.blocked)
                    hint(st.layer === 'language' ? '语言只能画在所属文明范围内：越过文明边界的部分没有涂上。' : '省份只能画在所属国家境内：越过国界的部分没有涂上。');
                if (rec) {
                    if (st.layer === 'country' && cb)
                        countryDone(cb, rec.moved, st.value, rec.idx);
                    else
                        recordRegionEdit(d, rec);
                    changed('label', null, rec);
                }
                else {
                    S.labelDirty = true;
                    draw();
                }
            }
            return;
        }
        if (S.lasso) {
            const pts = S.lasso;
            S.lasso = null;
            const t = S.tool;
            if (t === 'lassoLand' || t === 'lassoSea') {
                const before = C.snapshotState(d, ['terrain']);
                if (lassoTerrain(pts, t === 'lassoLand')) {
                    d.terrainRev++;
                    C.touch(d, 'terrain');
                    push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
                    changed('terrain');
                }
            }
            else {
                const layer = curLayer();
                if (S.sel[layer] == null || !C.entity(d, layer, S.sel[layer])) {
                    draw();
                    return;
                }
                const cb = layer === 'country' ? C.snapshotState(d, COUNTRY_PARTS) : null, rec = commitLabelStudio(() => C.lasso(d, layer, S.sel[layer], pts, labelOptions()));
                if (rec) {
                    if (cb)
                        countryDone(cb, rec.moved, S.sel[layer], rec.idx);
                    else
                        recordRegionEdit(d, rec);
                    changed('label', null, rec);
                }
            }
            draw();
            return;
        }
        if (dragCity && dragCity.pointerId === e.pointerId) {
            const g = dragCity, session = S;
            dragCity = null;
            if (!g.moved) {
                showProvinceCity(g.c.id);
                return;
            }
            if (g.moved && (g.c.x !== g.x || g.c.y !== g.y)) {
                const to = C.cityAffiliation(d, g.c).province;
                const ids = [g.province, to].filter((id) => id != null && id >= 0);
                if (ids.length && to !== g.province && !seatScoresReady(d)) {
                    const end = [g.c.x, g.c.y];
                    const undoLen = session.undo.length, redoLen = session.redo.length;
                    const undoTop = session.undo[undoLen - 1];
                    const terrainRev = d.terrainRev;
                    g.c.x = g.x;
                    g.c.y = g.y;
                    const releaseBusy = holdBusy('正在准备省会评估…', session);
                    let ready = false;
                    try {
                        ready = !!(await prepareSeatScores(d));
                    } finally {
                        releaseBusy();
                    }
                    const cityAlive = Array.isArray(d.cities) && d.cities.includes(g.c);
                    const stateClean = session.undo.length === undoLen && session.redo.length === redoLen
                        && session.undo[undoLen - 1] === undoTop && d.terrainRev === terrainRev;
                    const endIdx = Math.floor(end[1]) * d.W + (((Math.floor(end[0]) % d.W) + d.W) % d.W);
                    const endLand = end[1] >= 0 && end[1] < d.H && d.terrain && d.terrain[endIdx] > 0;
                    if (!ready || !on || S !== session || doc() !== d || !cityAlive || !stateClean || !endLand) {
                        if (on && S === session) draw();
                        return;
                    }
                    [g.c.x, g.c.y] = end;
                }
                const seats = () => d.provinces.filter((p: {id:number}) => ids.includes(p.id)).map((p: {id:number;seat:number;autoSeat:boolean}) => ({ id: p.id, seat: p.seat, autoSeat: p.autoSeat }));
                if (to !== g.province)
                    g.before.seats = seats();
                const stale = C.finishCityMoves(d, [g.c]);
                if (g.before.seats)
                    C.ensureProvinceSeats(d, ids);
                const after = C.snapshotCityMoves(d, [g.c]);
                if (g.before.seats)
                    after.seats = seats();
                push({ type: 'cityMove', before: g.before, after });
                showProvinceCity(g.c.id);
                changed('objects');
                if (stale)
                    hint('城市已移动：' + stale + ' 条自动路线需要按现有城市重算。');
            }
        }
    }
    // 覆盖事件之间插值过的整段笔迹，并按整段最靠近极点的纬度留出足迹和晕渲余量。
    function growBox(x: number, y: number, last?: readonly [number, number] | null) {
        const d = doc(), b = brush(), footprint = S.stroke?.kind === 'terrain' && S.stroke.liveRect;
        if (footprint) {
            const nb = [footprint[0] - 3, footprint[1] - 3, footprint[2] + 4, footprint[3] + 4], o = S.dirtyBox;
            S.dirtyBox = o ? [Math.min(o[0], nb[0]), Math.min(o[1], nb[1]), Math.max(o[2], nb[2]), Math.max(o[3], nb[3])] : nb;
            return;
        }
        const lx = last ? last[0] : x, ly = last ? last[1] : y, ry = b.size * (S.tool === 'mountain' ? 5 : Math.max(1.9, 1.6 + (b.jitter || 0))) + 3;
        const lat = Math.min(Math.max(0, Math.min(y, ly) - ry), Math.max(0, d.H - Math.max(y, ly) - ry)), cl = Math.max(0.05, Math.sin(Math.PI * lat / d.H)), rx = Math.min(d.W / 2, ry / cl);
        const nb = [Math.min(x, lx) - rx, Math.min(y, ly) - ry, Math.max(x, lx) + rx, Math.max(y, ly) + ry];
        if (!S.dirtyBox)
            S.dirtyBox = nb;
        else {
            const o = S.dirtyBox;
            S.dirtyBox = [Math.min(o[0], nb[0]), Math.min(o[1], nb[1]), Math.max(o[2], nb[2]), Math.max(o[3], nb[3])];
        }
    }
    // 收集上次自然预览后受影响的区域；海岸采样最多影响笔迹外 12 格。
    function growLiveBox(x: number, y: number, last: ArrayLike<number> | null | undefined) {
        const d = doc(), r = brush().size * (S.tool === 'mountain' ? 5 : 1.9) + 14, y0 = Math.max(0, Math.min(y, last ? last[1] : y) - r), y1 = Math.min(d.H, Math.max(y, last ? last[1] : y) + r), lat = Math.min(y0, d.H - y1), cl = Math.max(0.05, Math.sin(Math.PI * Math.max(0, lat) / d.H)), rx = Math.min(d.W / 2, r / cl), lx = last ? last[0] : x;
        let x0 = Math.min(x, lx) - rx, x1 = Math.max(x, lx) + rx;
        if (x0 < 0 || x1 >= d.W || x1 - x0 >= d.W) {
            x0 = 0;
            x1 = d.W;
        }
        const q = S.liveBox;
        S.liveBox = q ? [Math.min(q[0], x0), Math.min(q[1], y0), Math.max(q[2], x1), Math.max(q[3], y1)] : [x0, y0, x1, y1];
    }
    function onWheel(e: WheelEvent) { e.preventDefault(); if (ptrs.size || !ui.modal.hidden) return; cancelRoadGesture(); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * 0.0022), e.offsetX, e.offsetY); }
    function cancelStroke() { if (S && S.stroke) {
        const st = S.stroke;
        S.stroke = null;
        S.cBefore = null;
        if (st.kind === 'terrain') {
            S.liveLakeCells = null;
            if (S.lakePreviewRev !== doc().terrainRev)
                scheduleLakePreview(S);
            doc().terrain.set(st.base);
            doc().sculptOrigin = st.sculptBase;
            doc().substrateStrength = st.substrateStrength;
            doc().coastStrength.set(st.coastBase);
            doc().reliefStrength.set(st.reliefBase);
            if (st.preciseBase) {
                C.ensurePreciseOutline(doc()).set(st.preciseBase);
                if (st.preciseHeightBase)
                    doc().preciseHeight.set(st.preciseHeightBase);
                if (st.preciseOriginBase)
                    doc().preciseOrigin.set(st.preciseOriginBase);
            }
            if (st.fineBase)
                C.ensureFine(doc()).set(st.fineBase);
            S.baseDirty = true;
            S.dirtyBox = null;
            S.fullCoastPending = true;
            scheduleCoast(true);
            if (on && S.analysisRev !== doc().terrainRev)
                scheduleAnalysis();
        }
        else {
            doc().human.layers[st.layer].set(st.base);
            C.syncHumanCoarse(doc(), st.layer);
            S.labelDirty = true;
            if (S.coastPending && !S.coastInFlight) {
                if (S.coastPendingFull) S.fullCoastPending = true;
                scheduleCoast(true);
            }
        }
        draw();
    } }
    // ---------- 领土结算：夺取、开拓、吞并都要让人知道 ----------
    const COUNTRY_PARTS = ['country', 'province', 'cities'];
    const fmtArea = (a: number) => a >= 1e4 ? `${(a / 1e4).toFixed(a >= 1e5 ? 0 : 1)} 万平方公里` : `${Math.max(100, Math.round(a / 100) * 100).toLocaleString('zh-CN')} 平方公里`;
    const cellArea = (d: { radius?: number; W: number; H: number }, y: number) => { const R = d.radius || 6400; return (2 * Math.PI * R / d.W) * (Math.PI * R / d.H) * Math.max(0.02, Math.cos((0.5 - (y + 0.5) / d.H) * Math.PI)); };
    function countryDone(before: any, moved: any, actor: any, changedCells: any) {
        const d = doc(), h = C.humanView(d), B = before.h_country, L = h.layers.country, W = h.W, areaGrid = { W: h.W, H: h.H, radius: d.radius }, names = new Map((before.t_countries || []).map((e: { id: number; name: string }) => [e.id, e.name]));
        const lost = new Map<number, number>(), takers = new Map();
        let opened = 0;
        for (const i of changedCells) {
            if (!h.land[i])
                continue;
            const a = B[i], b = L[i];
            if (a === b)
                continue;
            const ar = cellArea(areaGrid, (i / W) | 0);
            if (a >= 0) {
                lost.set(a, (lost.get(a) || 0) + ar);
                if (b >= 0) {
                    const m = takers.get(a) || new Map();
                    m.set(b, (m.get(b) || 0) + ar);
                    takers.set(a, m);
                }
            }
            else if (b >= 0)
                opened += ar;
        }
        const landless = new Set(lost.keys());
        for (let i = 0; i < L.length && landless.size; i++)
            if (h.land[i])
                landless.delete(L[i]);
        // 一国被涂光、圈光：它被吞并了。从国家列表移除，剩下没有土地的省份一并移除；都城重新确定
        const gone = actor != null && actor >= 0 ? [...landless].filter(id => names.has(id)) : [];
        if (gone.length) {
            const g = new Set(gone), removed = new Set(d.provinces.filter((p: { country: number; id: number }) => g.has(p.country)).map((p: { id: number }) => p.id));
            d.countries = d.countries.filter((e: { id: number }) => !g.has(e.id));
            for (const c of d.countries) {
                const previous = c.liegeOverride ?? c.currentLiege;
                if (c.liegeOverride != null && g.has(c.liegeOverride)) {
                    delete c.liegeOverride;
                    if (C.liegeCycle(d.countries) != null) c.liegeOverride = -1;
                }
                if (c.currentLiege != null && g.has(c.currentLiege)) c.currentLiege = null;
                if (previous !== (c.liegeOverride ?? c.currentLiege)) C.clearSubject(c);
            }
            d.provinces = d.provinces.filter((p: { country: number }) => !g.has(p.country));
            for (let i = 0; i < h.layers.province.length; i++) {
                if (removed.has(h.layers.province[i]))
                    h.layers.province[i] = -1;
                if (g.has(L[i]))
                    L[i] = -1;
            }
            C.syncHumanCoarse(d, ['country', 'province']);
            if (S.sel.country != null && g.has(S.sel.country))
                S.sel.country = null;
            if (S.provCountry != null && g.has(S.provCountry))
                S.provCountry = null;
            if (S.sel.province != null && removed.has(S.sel.province))
                S.sel.province = null;
        }
        // 吞并方保留自己原来的都城，被并入的都城降为普通城市
        if (actor != null && actor >= 0) {
            const was = (before.t_cities || []).find((c: {capital?:boolean;x:number;y:number;id:number}) => c.capital && B[C.cellOf(h, c.x * 2, c.y * 2)] === actor), keep = was && d.cities.find((c: any) => c.id === was.id && C.humanAt(d, 'country', c.x, c.y) === actor);
            if (keep)
                for (const c of d.cities)
                    if (c !== keep && c.capital && C.humanAt(d, 'country', c.x, c.y) === actor)
                        c.capital = false;
        }
        const affected = new Set();
        for (const i of changedCells) {
            if (before.h_province[i] >= 0)
                affected.add(before.h_province[i]);
            if (h.layers.province[i] >= 0)
                affected.add(h.layers.province[i]);
        }
        if (affected.size)
            C.ensureProvinceSeats(d, affected);
        C.assignCapitals(d);
        if (d.cities.length !== before.t_cities.length || d.cities.some((city: any, i: number) => city.capital !== before.t_cities[i].capital || city.size !== before.t_cities[i].size))
            C.touch(d, 'cities');
        if (d.provinces.length !== before.t_provinces.length)
            C.touch(d, 'province');
        push({ type: 'state', before, after: C.snapshotState(d, COUNTRY_PARTS) });
        const nm = (id: number) => names.get(id) || (C.entity(d, 'country', id) || {}).name || '某国', movedTo = (from: number, to: number) => (moved || []).filter((m: { from: number; to: number }) => m.from === from && m.to === to).length;
        const lines = [];
        if (actor != null && actor >= 0) {
            const took = [...lost].filter(([id]) => id !== actor && !gone.includes(id)).sort((a, b) => b[1] - a[1]);
            const parts = took.slice(0, 3).map(([id, a]) => `从「${nm(id)}」夺取约 ${fmtArea(a)}${movedTo(id, actor) ? `（${movedTo(id, actor)} 个省整省归入）` : ''}`);
            if (took.length > 3)
                parts.push(`另从 ${took.length - 3} 国夺取约 ${fmtArea(took.slice(3).reduce((s2, x) => s2 + x[1], 0))}`);
            if (opened > 0)
                parts.push(`开拓无主之地约 ${fmtArea(opened)}`);
            for (const id of gone) {
                const by = [...(takers.get(id) || new Map())].sort((a: any, b: any) => b[1] - a[1]), main = by[0] && by[0][0];
                parts.push(main === actor || !main ? `吞并了「${nm(id)}」（全境约 ${fmtArea(lost.get(id) ?? 0)}${movedTo(id, actor) ? `，${movedTo(id, actor)} 个省随之并入` : ''}）` : `「${nm(id)}」被瓜分，主要并入「${nm(main)}」`);
            }
            if (parts.length)
                lines.push(`「${nm(actor)}」${parts.join('；')}`);
        }
        else {
            for (const [id, a] of lost)
                lines.push(landless.has(id) ? `「${nm(id)}」疆域已擦为空白，国家设置保留，可继续补画` : `「${nm(id)}」约 ${fmtArea(a)} 已擦为无主之地`);
        }
        if (!lines.length)
            return;
        const msg = lines.join('。') + (gone.length ? '。不是想要的结果可以撤销（Ctrl+Z）' : '');
        S.log = [{ t: lines.join('。'), annex: gone.length > 0, at: Date.now() }, ...(S.log || [])].slice(0, 8);
        toast(msg);
    }
    async function annex(A: any, v: any, province: any) {
        const d = doc(), session = S, a = C.entity(d, 'country', A), b = C.entity(d, 'country', v);
        if (!a || !b)
            return;
        const h = C.humanView(d), L = h.layers.country, areaGrid = { W: h.W, H: h.H, radius: d.radius };
        let area = 0;
        for (let i = 0; i < L.length; i++)
            if (L[i] === v && h.land[i] && (!province || h.layers.province[i] === province.id))
                area += cellArea(areaGrid, (i / h.W) | 0);
        const provs = province ? [province] : d.provinces.filter((p: any) => p.country === v), towns = d.cities.filter((c: any) => C.cityInfo(d, c).country?.id === v), cap = towns.find((c: any) => c.capital);
        if (province ? !(await confirmBox(`将「${esc(province.name)}」并入「${esc(a.name)}」？`, `本省约 ${fmtArea(area)}，省界、城市和治所随省转移。`, '吞并整省')) : !(await confirmBox(`「${esc(a.name)}」吞并「${esc(b.name)}」？`, `「${esc(b.name)}」全境约 ${fmtArea(area)} 并入「${esc(a.name)}」：${provs.length ? `${provs.length} 个省原样保留，改属「${esc(a.name)}」` : '它没有划分省份'}${towns.length ? `，${towns.length} 座城市随之易主${cap ? `，原都城${esc(cap.name)}降为普通城市` : ''}` : ''}。「${esc(b.name)}」将从国家列表移除。<br>可以撤销。`, '吞并')))
            return;
        if (!on || S !== session || doc() !== d || !C.entity(d, 'country', A) || !C.entity(d, 'country', v) || (province && !C.entity(d, 'province', province.id)))
            return;
        const before = C.snapshotState(d, COUNTRY_PARTS), moved = [], changedCells = [];
        for (let i = 0; i < L.length; i++) {
            if (L[i] === v && (!province || h.layers.province[i] === province.id)) {
                if (h.land[i]) {
                    L[i] = A;
                    changedCells.push(i);
                } else {
                    // 同步清除水下格旧国界与省界，防止重画陆地时复活跨国非法省界组合。
                    L[i] = -1;
                    if (province || h.layers.province[i] >= 0) h.layers.province[i] = -1;
                }
            }
        }
        for (const p of provs) {
            moved.push({ id: p.id, name: p.name, from: v, to: A });
            p.country = A;
            if (p.src === 'auto')
                p.src = 'edited';
        }
        C.syncHumanCoarse(d, ['country', 'province']);
        if (a.src === 'auto')
            a.src = 'edited';
        C.touch(d, 'country');
        if (moved.length)
            C.touch(d, 'province');
        countryDone(before, moved, A, changedCells);
        changed('label');
    }
    function lassoTerrain(pts: readonly number[], toLand: boolean) {
        let modified = false;
        const d = doc(), { W, H, terrain: T } = d, P: number[] = [];
        let prevX = pts[0];
        C.brushWeights(d);
        for (let k = 0; k < pts.length; k += 2) {
            let x = pts[k];
            while (x - prevX > W / 2)
                x -= W;
            while (prevX - x > W / 2)
                x += W;
            P.push(x, pts[k + 1]);
            prevX = x;
        }
        let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
        for (let k = 0; k < P.length; k += 2) {
            a = Math.min(a, P[k]);
            b = Math.max(b, P[k]);
            c = Math.min(c, P[k + 1]);
            e = Math.max(e, P[k + 1]);
        }
        const inside = (x: number, y: number) => { let ins = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
            const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi)
                ins = !ins;
        } return ins; };
        for (let y = Math.max(0, Math.floor(c)); y <= Math.min(H - 1, Math.ceil(e)); y++)
            for (let xx = Math.floor(a); xx <= Math.ceil(b); xx++) {
                if (!inside(xx + 0.5, y + 0.5))
                    continue;
                const i = y * W + (((xx % W) + W) % W);
                if (d.preciseOutline?.[i]) {
                    if (d.preciseOutline[i] === 3 && d.fineOutline) {
                        const FW = W * 2, cx = i % W, cy = (i / W) | 0;
                        for (let k = 0; k < 4; k++)
                            d.fineOutline[(cy * 2 + (k >> 1)) * FW + cx * 2 + (k & 1)] = 0;
                    }
                    d.preciseOutline[i] = 0;
                    modified = true;
                }
                if (toLand === (T[i] > 0))
                    continue;
                modified = true;
                if (d.sculptOrigin)
                    d.sculptOrigin[i] = 0;
                d.coastStrength[i] = 255;
                d.reliefStrength[i] = 255;
                T[i] = toLand ? 30 + 120 * (0.5 + 0.5 * C.fbm(xx * 0.2, y * 0.2, d.seed, 3)) : -(150 + 700 * (0.5 + 0.5 * C.fbm(xx * 0.15, y * 0.15, d.seed + 3, 3)));
            }
        return modified;
    }
    const cityPickRadius = (pointerType: string) => (pointerType === 'touch' ? 12 : 7.2) / vp().s;
    function cityAt(x: any, y: any, radius: any, accepts?: any) {
        const d = doc(), wx = wrapX(x);
        let best = null;
        for (const city of d.cities) {
            const dx = Math.abs(city.x - wx), distance = Math.hypot(Math.min(dx, d.W - dx), city.y - y);
            if (distance < radius && (!accepts || accepts(city))) {
                radius = distance;
                best = city;
            }
        }
        return best;
    }
    function roadSnapRadius(pointerType: any) { return (pointerType === 'touch' ? 12 : 10) / vp().s; }
    function roadTarget(x: any, y: any, kind: any, pointerType: any) {
        const d = doc(), radius = roadSnapRadius(pointerType);
        const city = cityAt(x, y, radius);
        if (city)
            return { city, x: city.x + Math.round((x - city.x) / d.W) * d.W, y: city.y };
        return kind === 'land' ? C.roadSnap(d, x, y, kind, radius) : null;
    }
    function finishDraft() {
        const d = doc(), dr = S.draft;
        if (S.roadGesture || !dr || dr.pts.length < 4)
            return;
        const layer = dr.kind === 'land' ? 'roads' : 'waterways';
        const ids = new Set(dr.junctions.map((snap: any) => snap.roadId));
        const before = C.snapshotRoadEdit(d, ids, layer);
        const A = d.cities.find((c: any) => c.id === dr.a), B = d.cities.find((c: any) => c.id === dr.b);
        for (const snap of dr.junctions)
            C.addRoadJunction(d, snap);
        const cls = dr.cls === 'auto' ? (A && B ? C.roadClass(A, B) : 'regional') : dr.cls;
        const road = { id: C.nextId(d), kind: dr.kind, cls, a: dr.a, b: dr.b, knots: dr.pts.slice(), pts: dr.pts, src: 'manual' };
        d.roads.push(road);
        ids.add(road.id);
        S.draft = null;
        S.road = road.id;
        S.roadNode = null;
        S.roadHover = null;
        S.tool = 'select';
        C.touch(d, layer);
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
        renderTools();
        if (S.panelOpen)
            $('stPanel').scrollTop = 0;
    }
    function cancelRoadDraft() {
        S.roadGesture = null;
        S.draft = null;
        S.roadHover = null;
        renderPanel();
        draw(true);
    }
    function syncRoadActions() {
        const group = ui.bar.querySelector('[data-road-actions]');
        if (!group)
            return;
        const road = S.tool === 'select' && S.road != null && doc().roads.find((r: any) => r.id === S.road);
        if (S.tool === 'select')
            hint(road?.needsRebuild ? '这条路线需要重算，请打开详情处理' : road ? '在线上点一下加节点，拖动节点调整弯度' : '点选一条路线，编辑节点或等级');
        else if (S.tool === 'pan')
            hint('拖动平移，滚轮缩放');
        else
            hint(S.draft ? '点终点完成直线，再在线上加节点调弯' : '点起点，再点终点画直线');
        const actions = S.panelOpen ? '' : S.draft ? '<button class="btn ghost" data-act="cancelRoad">取消绘制</button>'
            : road && !road.needsRebuild ? roadNodeButtons(road) : '';
        group.hidden = !actions;
        group.innerHTML = actions;
    }
    function roadNodeButtons(road: any) {
        const node = S.roadNode, last = C.roadKnots(editingRoad(road)).length / 2 - 1;
        const internal = Number.isInteger(node) && node > 0 && node < last;
        const locked = internal && lockedRoadNode(road, node);
        const title = locked ? '这个节点是路口' : internal ? '删除选中节点' : '请选择一个中间节点';
        return `<button class="btn primary" data-act="addRoadMidpoint" title="在最长线段的中点加节点">加中点</button>
      <button class="btn ghost" data-act="deleteRoadNode" title="${title}" ${internal && !locked ? '' : 'disabled'}>删除节点</button>`;
    }
    function addRoadMidpoint(e: MouseEvent) {
        const road = doc().roads.find((r: any) => r.id === S.road);
        if (!road || road.needsRebuild || S.roadGesture)
            return;
        const view = editingRoad(road), hit = C.roadMidpoint(view);
        if (!hit)
            return;
        const next = { ...view };
        const node = C.insertRoadNode(next, hit);
        if (node >= 0) {
            showDrawingMap(false, e);
            commitRoadShape(road, next.knots, node, next.pts);
        }
    }
    function deleteSelectedRoadNode() {
        const d = doc(), road = d.roads.find((r: any) => r.id === S.road), node = S.roadNode;
        if (!road || road.needsRebuild || S.roadGesture || !Number.isInteger(node))
            return;
        const knots = C.roadKnots(editingRoad(road)).slice();
        if (node <= 0 || node >= knots.length / 2 - 1) {
            hint('路线需要保留起点和终点');
            return;
        }
        if (lockedRoadNode(road, node)) {
            hint('这个节点连接着另一条路线，需要保留');
            return;
        }
        knots.splice(2 * node, 2);
        (commitRoadShape as any)(road, knots, null);
    }
    function deleteRoad() {
        const d = doc(), index = d.roads.findIndex((r: any) => r.id === S.road);
        if (index < 0)
            return;
        const kind = d.roads[index].kind;
        const layer = kind === 'land' ? 'roads' : 'waterways';
        const ids = new Set([S.road]), before = C.snapshotRoadEdit(d, ids, layer);
        d.roads.splice(index, 1);
        if (d.buildMode !== 'authored' && !d.roads.some((r: { kind: string }) => r.kind === kind)) {
            d.modes[layer] = 'empty';
            d.updated = Date.now();
        } else {
            C.touch(d, layer);
        }
        S.road = null;
        S.roadNode = null;
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
    }
    function hoverInfo(x: any, y: any) {
        const el = document.getElementById('stHover');
        if (!el)
            return;
        const d = doc();
        if (y < 0 || y >= d.H) {
            el.textContent = '';
            return;
        }
        const i = C.cellOf(d, x, y), fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2), e = editedElevation()(fx, fy), lat = 90 - y / d.H * 180, lon = wrapX(x) / d.W * 360 - 180;
        const nativeCell = fy * d.W * 2 + fx, projected = S.lakePreview, natural = S.natRev === d.terrainRev && S.nat;
        const base = terrainBase(), lake = (natural ? natural.lake[nativeCell] : projected ? projected.lake[nativeCell] : base.lakes?.[nativeCell]) && stillLake(base, nativeCell, e);
        const surface = natural?.lakeSurface?.[nativeCell] ?? projected?.surface[nativeCell] ?? base.display?.[nativeCell];
        let t = `${lat >= 0 ? '北' : '南'}纬 ${Math.abs(lat).toFixed(1)}° · ${lon >= 0 ? '东' : '西'}经 ${Math.abs(lon).toFixed(1)}° · ${lake && Number.isFinite(surface) ? `湖面海拔 ${Math.round(surface)} 米` : e > 0 ? `海拔 ${Math.round(e)} 米` : S.A && S.A.lake[i] ? '湖泊' : `海深 ${Math.round(-e)} 米`}`;
        const previous = S.full?.full[fy * d.W * 2 + fx];
        if (previous !== undefined && Math.round(previous) !== Math.round(e))
            t += `（原${previous > 0 ? '海拔' : '海深'} ${Math.round(Math.abs(previous))} 米）`;
        if (S.nat && S.natRev === d.terrainRev && e > 0) {
            const index = fy * S.nat.W + fx;
            t += ` · 年均温 ${S.nat.tann[index].toFixed(1)}°C · 年降水 ${Math.round(S.nat.pann[index])} 毫米 · ${BIOMES[S.nat.biome[index]]?.[0] || ''}`;
        }
        el.textContent = t;
    }
    // ---------- 右侧面板 ----------
    const chip = (m: any) => { const c = CHIP[m] || CHIP['empty']; return `<i class="chip ${c[1]}">${c[0]}</i>`; };
    const sec = (title: any, body: any, extra?: any) => `<section class="st-sec"><h4>${title}${extra || ''}</h4>${body}</section>`;
    const numStudio: any = (key: any, label: any, v: any, min: any, max: any, step: any) => `<label class="st-num"><span>${label}</span><input type="number" data-opt="${key}" value="${v}" min="${min}" max="${max}" step="${step || 1}"></label>`;
    type GeoPanelDocStudio = Partial<CreationGeoBlock> & { baseState?: { magic?: { enabled?: boolean } } };
    function syncOreKindsStudio(d: GeoPanelDocStudio): [number, string][] {
        const names: string[] = Object.values(G.GeoAtlas.resources);
        const kinds = names.map((label, i): [number, string] => [i, label])
            .filter(([i]) => i !== 11 || d.baseState?.magic?.enabled);
        // 撤销或关闭魔法会移除魔晶选项。浏览器自动显示首项时不会触发 change。
        if (!kinds.some(([i]) => i === S.geoPen.kind)) S.geoPen.kind = kinds[0][0];
        return kinds;
    }
    function geoPanelStudio(d: GeoPanelDocStudio): string {
        const pen = S.geoPen, tool = S.tool;
        const select = (key: string, title: string, opts: [number, string][]) =>
            `<label class="st-num"><span>${title}</span><select data-geo="${key}">${opts.map(([v, label]) =>
                `<option value="${v}" ${v === pen[key] ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
        let body = '';
        if (tool === 'geoOre') {
            body += select('kind', '矿种', syncOreKindsStudio(d));
            body += select('ore', '品位', [[110,'贫矿'], [170,'中矿'], [210,'富矿'], [254,'特富矿'], [0,'擦除并恢复自然'], [255,'禁生此矿种']]);
        } else if (tool === 'geoRock') {
            body += select('rock','基岩', [[6,'喀斯特灰岩'], [4,'火山岩'], [3,'花岗岩'], [5,'沉积砂页岩'], [0,'恢复自然']]);
            body += select('radius', '笔刷半径', [[1,'单格'],[3,'3 格'],[6,'6 格'],[12,'12 格']]);
        } else if (tool === 'geoSpring') {
            body += select('spring','补给', [[16000,'涓流'], [45000,'泉眼'], [65534,'涌泉'], [0,'恢复自然'], [65535,'禁生泉眼']]);
        } else if (tool === 'geoWadi') {
            body += select('wadi','河段', [[1,'标为时令干谷'], [2,'标为常年河'], [0,'恢复自然']]);
        }
        const counts = `${d.geoRockIdx?.length || 0} 格岩性 · ${d.geoOreIdx?.length || 0} 处矿脉 · ${d.geoSpringIdx?.length || 0} 眼泉 · ${d.geoWadiMode?.length || 0} 个河道锚点`;
        const title = geoPensStudio.find(([key]) => tool === key)?.[1] || '地理画笔';
        return sec(title, body + `<p class="st-note">${esc(BRUSH_HELP[tool] && body ? BRUSH_HELP[tool] : '在画笔栏选择矿脉、岩性、时令干谷或沙漠泉眼。')}</p><p class="st-p">${counts}</p>`,
            d.geoRockVal?.some(Boolean) || d.geoOreGrade?.some(Boolean) || d.geoSpringFlow?.some(Boolean) || d.geoWadiMode?.some(Boolean) ? '🔒 保留手绘' : '');
    }
    function renderPanel() {
        const d = doc(), P = $('stPanel'), step = S.step;
        let h = '';
        if (document.activeElement !== $('stName'))
            $('stName').value = d.name;
        const head: any = STEPS.find((s: any) => s.id === step);
        if (S.ro) {
            P.innerHTML = `<div class="st-phead"><h3>${esc(S.ro)}</h3><p>这张图由历史推演得出，不能直接画</p></div>` + sec('可以改的图', `<p class="st-p">切到下面任意一张图，地图会换成那张专题图，工具也随之换成改它的工具。</p><div class="st-row">${STRIP.filter((it: any) => !it.sep && !['check', 'history'].includes(it.id) && !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map((it: any) => `<button class="btn ghost" data-strip="${it.id}">${it.t}</button>`).join('')}</div>`);
            return;
        }
        const geo = GEO_STEPS.includes(step);
        if (S.pending && S.baseT)
            h += `<div class="st-pend"><b>草稿尚未应用</b> · <span data-draft-save>${saveStatus()}</span> <button class="st-link" data-act="discard">放弃改动</button></div>`;
        h += `<div class="st-phead"><h3>${geo ? '地形' : step === 'people' ? C.LAYER_NAME[S.sub] : head.t}</h3><p>${geo ? '在地形与水系图上改：' + head.d : step === 'people' ? ({ culture: '文明影响范围图：染色、圈地或自动划分', language: '语言影响范围图：染色、圈地或自动划分', religion: '宗教影响范围图：染色、圈地或自动划分' } as any)[S.sub] : head.d}</p></div>`;
        if (['country', 'province', 'people'].includes(step))
            h += `<p class="st-draftstats">草稿：${d.countries.length} 国 · ${d.provinces.length} 省 · ${d.cities.length} 城市</p>`;
        if (geo)
            h += `<div class="st-seg st-tabs st-geo-tabs">${[['outline','海陆轮廓'],['terrain','地势起伏'],['water','水系地质']].map(([k,t]: any)=>`<button class="${step===k?'on':''}" data-step="${k}">${t}</button>`).join('')}<button data-act="editMagic" title="设置魔法之风，预览和放置魔法地貌" class="${d.baseState?.magic?.enabled?'configured':''}">魔法地貌</button></div>`;
        if (step === 'outline') {
            const landSpec = G.Config.CUSTOM.land[0];
            h += genBlock('outline', '海陆', `${(numStudio as any)('land', '陆地占比 %', S.opt.land, landSpec.min, landSpec.max, landSpec.step)}${S.follow ? '<p class="st-note">当前世界种子 ' + d.seed + '</p>' : (numStudio as any)('seed', '随机种子', d.seed, -2147483648, 2147483647)}
        <div class="st-row"><button class="btn ghost" data-act="tectonic" title="使用世界生成器的板块构造引擎（与“创建世界”相同）">板块推演生成</button><button class="btn ghost" data-act="blank">清空为一片汪洋</button></div>
        <p class="st-note">每次板块推演都随机换种子。两种操作都会覆盖轮廓与地形，可撤销。</p>`, '', '', d.modes.terrain === 'empty');
            h += sec('当前轮廓', `<p class="st-p">陆地约 <b>${(S.A ? S.A.landFrac * 100 : 0).toFixed(1)}%</b> · ${S.A ? S.A.nLand : 0} 块陆地 · ${S.A ? (S.A.lakeN ? '有湖泊' : '无湖泊') : ''}</p>`, chip(d.modes.terrain));
            if (!S.follow)
                h += sec('世界精度', `<label class="st-num"><span>推演网格</span><select data-opt="res">${G.Config.GRID_WIDTHS.map((w: any) => `<option value="${w}" ${d.W * 2 === w ? 'selected' : ''}>${w} × ${w / 2}</option>`).join('')}</select></label><p class="st-note">改精度会按比例重采样已画的内容（清空撤销记录）。</p>`);
        }
        else if (step === 'terrain') {
            const scope = S.full ? S.opt.reliefScope : 'all';
            h += sec('按轮廓生成地形', `<p class="st-p">按当前陆地与湖岸，用程序生成世界的板块、造山和侵蚀算法生成地势。</p>
        ${S.full ? `<div class="st-seg st-scope"><button class="${scope === 'changed' ? 'on' : ''}" data-act="reliefScope" data-v="changed">只改我改过的地方</button><button class="${scope === 'all' ? 'on' : ''}" data-act="reliefScope" data-v="all">整个世界</button></div>` : ''}
        <div class="st-row"><button class="btn primary" data-act="terrainFromOutline">按轮廓生成</button>${S.lastRelief?.rev === d.terrainRev && S.lastRelief.scope === scope && S.lastRelief.seed === d.seed ? `<button class="btn ghost" data-act="reliefAgain" title="同一轮廓、同样的范围，换一种山脉与平原的布局">换一版（第 ${S.lastRelief.k + 2} 版）</button>` : ''}</div><p class="st-note">换一版会用新种子重新安排山脉与平原，也可以撤销。</p>`, chip(d.modes.terrain));
            h += sec('笔刷说明', `<ul class="st-list">${TOOLS.terrain.filter(([k]: any) => BRUSH_HELP[k]).map(([k, name]: any) => `<li><b>${name}</b>${BRUSH_HELP[k]}</li>`).join('')}<li><b>橡皮擦</b>${eraserHelp()}</li></ul><p class="st-note">算法介入越高，山地的峰峦、支脉和纹理越丰富；强度控制高度变化。降低算法介入可更精确地手绘。一笔之内反复涂抹不会无限叠高；松开即为一步，可撤销。</p>`);
            h += hover();
        }
        else if (step === 'water') {
            const climate = hasClimatePreview(d), fresh = natFresh(d), riverOnly = !fresh && climate;
            const visibleNature = climate ? S.ov.nature : 'none';
            h += geoPanelStudio(d);
            h += sec('河流与气候', `<p class="st-p">按最终的地形高度、坡度和湖泊，用世界生成器的气候与水文模型推出水系、气温、降水与生态群系；你画的河道、截断的河段一并算进去。</p>
        <div class="st-row"><button class="btn ${fresh ? 'ghost' : 'primary'}" data-act="nature">${fresh ? '重新预览' : '预览水系与气候'}</button></div>
        <p class="st-note">${fresh ? `已按当前地形计算：${S.nat.riverN} 段主要河流（放大可看到更多支流）。` : riverOnly ? '河流已改动，需要重新计算水系。' : S.nat ? '地形已改动，河流需要重新计算。' : '大约需要十几秒到半分钟。'}</p>`, fresh ? chip('auto') : chip(S.nat ? 'stale' : 'empty'));
            if (!geoPenStudio(S.tool)) h += riverSection(d);
            h += sec('显示', `<div class="st-seg">${[['none', '地形'], ['biome', '生态群系'], ['pann', '年降水'], ['tann', '年均温']].map(([k, t]) => `<button class="${visibleNature === k ? 'on' : ''}" data-nature="${k}" ${k !== 'none' && !climate ? 'disabled' : ''}>${t}</button>`).join('')}</div>`);
            h += sec('湖泊', `<p class="st-p">当前有 ${S.A ? S.A.lakeN : 0} 格内陆水面${fresh && S.nat.lake ? `；按水量平衡还会积水成湖 ${S.nat.lake.reduce((a: any, v: any) => a + v, 0)} 格（地图上浅蓝色）` : ''}。用“画湖泊”在陆地上画出湖盆；与外海相连会变成海湾。</p>`);
            h += hover();
        }
        else if (step === 'country' || step === 'province' || step === 'people') {
            if (step === 'people' && !S.follow)
                h += `<div class="st-seg st-tabs">${[['culture', '文明'], ['language', '语言'], ['religion', '宗教']].map(([k, t]: any) => `<button class="${S.sub === k ? 'on' : ''}" data-sub="${k}">${t} ${chip(d.modes[k])}</button>`).join('')}</div>`;
            if (step === 'province') {
                const cp = citiesPanel();
                h += labelPanel(curLayer()).replace('<!--gen-end-->', cp.gen) + cp.body;
            }
            else
                h += labelPanel(curLayer());
        }
        else if (step === 'roads')
            h += roadsPanel();
        else if (step === 'check')
            h += checkPanel();
        else if (step === 'history')
            h += historyPanel();
        P.innerHTML = h;
        if (step === 'roads')
            syncRoadActions();
    }
    function hover() { return `<div class="st-hover" id="stHover"></div>`; }
    function cultureLabels(d: any) {
        const names = new Map(C.cultureSpecies(d).map((s: any) => [s.id, s.label]));
        return (c: any) => (names.get(c.species) || '待选种族') + ' · ' + c.name;
    }
    function cultureSelector(d: any) {
        const label = cultureLabels(d);
        return `<label class="st-num"><span>当前文明</span><select data-culture-scope><option value="">选择文明</option>${d.cultures.map((e: any) => `<option value="${e.id}" ${S.sel.culture === e.id ? 'selected' : ''}>${esc(label(e))}</option>`).join('')}</select></label>`;
    }
    // 自动生成：每一步都放在同一个位置——步骤标题与范围选择下面的第一块；里面先“全世界”、再“本区域”。
    // 图层还是空的时默认展开；展开或收起之后按步骤记住，重绘面板不会跳回去
    function genBlock(key: any, name: any, world: any, local: any, localLabel: any, empty: any, extra?: any) {
        if (!world && !local)
            return '';
        const open = S.genOpen && Object.prototype.hasOwnProperty.call(S.genOpen, key) ? S.genOpen[key] : !!empty;
        return `<details class="st-sec st-fold st-gen" data-gen="${key}" ${open ? 'open' : ''}><summary>自动生成${name ? ' · ' + name : ''}${extra || ''}</summary>${world ? `<div class="st-gen-part"><b>全世界</b>${world}</div>` : ''}${local ? `<div class="st-gen-part"><b>${localLabel}</b>${local}</div>` : ''}</details>`;
    }
    function selectMapEntity(d: any, layer: any, id: any) {
        S.sel[layer] = id;
        if (layer === 'country')
            S.provCountry = id;
        if (layer === 'language')
            S.sel.culture = C.entity(d, 'language', id)?.culture ?? null;
        if (layer === 'culture' && C.entity(d, 'language', S.sel.language)?.culture !== id)
            S.sel.language = null;
    }

    interface SubjectStudio {
        id: number; name: string; currentLiege?: number | null; liegeOverride?: number;
        sourceIndex?: number; sourceCreation?: number; vassalKindOverride?: string; electorOverride?: boolean;
    }
    interface PublishedCountryStudio {
        creation?: number; short?: string; vassalKind?: string; protectorate?: { label: string; suffix: string }; isElector?: boolean;
        constitution?: { id?: string; structure?: string }; impAuthority?: number;
        regimeBase?: { constitution?: { id?: string; structure?: string }; impAuthority?: number };
    }
    function publishedCountryStudio(e: SubjectStudio): PublishedCountryStudio | undefined {
        if (!S.follow) return;
        const list: PublishedCountryStudio[] = app.data.countries;
        return e.sourceCreation != null ? list.find(c => c.creation === e.sourceCreation) : list[e.sourceIndex ?? -1];
    }
    function subjectStudio(e: SubjectStudio) {
        const lord = e.liegeOverride ?? e.currentLiege ?? -1;
        const prior = lord >= 0 && e.currentLiege === lord ? publishedCountryStudio(e) : undefined;
        const kind = e.vassalKindOverride ?? (prior?.protectorate ? 'protectorate' : prior?.vassalKind);
        return { vassalKind: kind, isElector: e.electorOverride ?? prior?.isElector };
    }
    function frontierSuffixStudio(d: { countries: SubjectStudio[] }, subject: SubjectStudio, lord: number): string {
        const leader = C.entity(d, 'country', lord);
        if (!leader) return '';
        const existing = publishedCountryStudio(subject)?.protectorate;
        const civ = C.entity(d, 'culture', leader.cultureOverride ?? leader.currentCulture);
        if (existing && subject.currentLiege === lord && !subject.vassalKindOverride &&
            !leader.regimeOverride && !leader.institutionOverride && leader.cultureOverride == null &&
            civ?.src !== 'edited') return existing.suffix;
        const lib = C.cultureLibraries(d).find((l: { id: string }) => l.id === civ?.libraryId);
        const published = publishedCountryStudio(leader);
        const base = G.AdminSys.REGIME_TO_INSTITUTION[leader.regimeOverride];
        const rule = leader.institutionOverride || (base && { base });
        const charter = rule ? G.Institutions.buildOverride(rule) : (published?.regimeBase ?? published)?.constitution;
        return G.CultureExt.frontierVassalTerm(lib, charter).suffix;
    }
    function countryFields(d: any, country: any) {
        const A=G.AdminSys, magic=!!d.baseState?.magic?.enabled;
        const auto=d.buildMode==='authored' || S.follow && !d.buildMode ? '未指定' : '自动推演';
        const option=(value: string | number,label: string,selected?: string | number)=>`<option value="${esc(value)}"${selected===value?' selected':''}>${esc(label)}</option>`;
        const select=(key: string,label: string,rows: string)=>`<label class="st-num"><span>${label}</span><select data-country-attr="${key}">${rows}</select></label>`;
        const lord = country.liegeOverride ?? country.currentLiege ?? -1;
        const base=magic?country.currentRegime:A.plainRegime(country.currentRegime);
        const inherited=base?'沿用 · '+A.regimeName(base):auto;
        const groups=new Map();
        for (const {key,label,group} of A.REGIMES) {
            if (!magic && A.MAGIC_KEYS.includes(key)) continue;
            if (!groups.has(group)) groups.set(group,[]);
            groups.get(group).push(option(key,label,country.regimeOverride));
        }
        const list=[...groups].map(([group,rows]: any)=>`<optgroup label="${esc(group)}">${rows.join('')}</optgroup>`).join('');
        let html=select('regime','政体',option('',inherited)+list);
        const regime=country.regimeOverride || base, cls=A.regimeClass(regime);
        if (regime && A.DESC[cls])
            html+=`<p class="st-note st-regime-info"><i style="background:${hex(A.COL[cls])}"></i>${esc(A.DESC[cls])}</p>`;
        // 新版 24+ 政体、跨文化区划与神罗式共主邦联定制
        const inst = G.Institutions, ceExt = G.CultureExt;
        if (inst && ceExt) {
            interface InstDoc { baseState?: { magic?: { enabled?: boolean } }; cultures?: { id: number; libraryId?: string }[]; countries: SubjectStudio[]; }
            const dTyped = d as InstDoc;
            const magicOn = !!dTyped.baseState?.magic?.enabled;
            const civEnt = dTyped.cultures?.find((cu) => cu.id === (country.cultureOverride ?? country.currentCulture));
            const allLibs: { id: string; cat?: string; x?: { family?: string; gov?: { politics?: { proposals?: { base: string; name: string; clauses: string[]; size: number; suffix: string; terms?: Record<string, string>; visualStyle?: string; structure?: string }[] } } } }[] = (G.CULTURE_LIBRARIES || []);
            const libObj = allLibs.find((l) => l.id === civEnt?.libraryId) || allLibs[0] || null;
            const instOvr = (country.institutionOverride || null) as { base?: string; name?: string; clauses?: string[]; size?: number; suffix?: string; terms?: Record<string, string>; visualStyle?: string; structure?: string; districtFamily?: string; impAuthority?: number } | null;
            const published = publishedCountryStudio(country);
            const original = published?.regimeBase ?? published;
            const inheritedRule = !country.regimeOverride && !instOvr ? original?.constitution : undefined;
            const activeBase: string = instOvr?.base || inheritedRule?.id || A.REGIME_TO_INSTITUTION[regime] || '';
            const activeStruct: string = instOvr?.structure || inheritedRule?.structure || inst.structureOf(activeBase);
            const groupsInst: [string, string[]][] = [
                ['共主邦联（神罗式多独立小国）', ['elective', 'guild']],
                ['分封王国与军领（内郡外封）', ['zhou', 'dual', 'feudal', 'rank', 'iqta', 'king']],
                ['单体集权、商港与神权', ['county', 'exam', 'roman', 'diwan', 'water', 'merchant', 'city', 'republic', 'theo', 'temple']],
                ['游牧汗庭与部族', ['khan', 'camp', 'league', 'chief', 'village', 'band']],
                ['魔法政体', ['mage', 'arcane', 'relief']]
            ];
            const customProps = libObj?.x?.gov?.politics?.proposals || [];
            let instOpts = option('', '跟随旧政体 / 自动推演', instOvr ? '__custom__' : '');
            if (customProps.length) {
                instOpts += `<optgroup label="本国文化自定义制度">${customProps.map((pr, idx) => option('proposal:' + idx, pr.name, instOvr?.name === pr.name && instOvr?.base === pr.base ? 'proposal:' + idx : '')).join('')}</optgroup>`;
            }
            for (const [gLabel, ids] of groupsInst) {
                const valid = ids.filter((id) => inst.profiles[id] && (magicOn || !['mage', 'guild', 'arcane', 'relief'].includes(id)));
                if (!valid.length) continue;
                instOpts += `<optgroup label="${esc(gLabel)}">${valid.map((id) => option(id, inst.profiles[id].name, instOvr?.base === id ? id : '')).join('')}</optgroup>`;
            }
            html += `<label class="st-num"><span>细化制度</span><select data-inst-base>${instOpts}</select></label>`;
            const effFamily = instOvr?.districtFamily || ceExt.famOfLib(libObj);
            const effLib = { id: libObj?.id, cat: libObj?.cat, x: { family: effFamily } };
            const previewRule = activeBase ? inst.buildOverride({ ...(instOvr || {}), base: activeBase }) : null;
            if (previewRule) {
                const loc = inst.localizedLabel(previewRule, effLib);
                const dMode = inst.districtModeOf(previewRule);
                const pTerms = ceExt.provinceTerms(effLib, dMode, instOvr?.terms);
                const stTxt = (inst.STRUCTURE_LABEL as Record<string, string>)[activeStruct] || '';
                html += `<p class="st-note"><b>${esc(loc.label)}</b>${stTxt ? ` · ${esc(stTxt)}` : ''}<br>区划示例：${esc(pTerms.royal)} / ${esc(pTerms.major)} / ${esc(pTerms.mid)} / ${esc(pTerms.march)}（${esc(pTerms.holderRole)}）</p>`;
            }
            const famOpts = option('', '跟随主体文化', instOvr?.districtFamily || '') +
                Object.entries(ceExt.FAMILIES as Record<string, { label?: string }>).map(([fk, fv]) => option(fk, (fv.label || fk) + '区划套系', instOvr?.districtFamily || '')).join('');
            html += `<label class="st-num"><span>区划称谓套系</span><select data-inst-field="districtFamily">${famOpts}</select></label>`;
            if (activeStruct === 'confederation' && lord < 0) {
                const subs = dTyped.countries.filter(e => e.id !== country.id && (e.liegeOverride ?? e.currentLiege) === country.id &&
                    A.canJoinConfederation(subjectStudio(e)));
                const authPct = Math.round((instOvr?.impAuthority ?? original?.impAuthority ?? 0.55) * 100);
                html += `<div class="st-sec st-confed-box"><b>共主邦联管理（神罗模式）</b>
                  <label class="st-num"><span>初始帝国权威 (${authPct}%)</span><input type="range" min="0" max="100" value="${authPct}" data-inst-auth></label>
                  <p class="st-note">现有 ${subs.length} 个诸侯。满 4 个成立邦联，勾选的诸侯成为选侯。1 至 3 个时为共主联统。</p>
                  ${subs.map(su => `<label class="inl st-elector-row"><input type="checkbox" data-elector-member="${su.id}" ${subjectStudio(su).isElector ? 'checked' : ''}><span>${esc(su.name)}</span></label>`).join('')}
                  <div class="st-row"><button type="button" class="btn ghost" data-act="splitConfedVassals">外围省份裂分为独立诸侯</button></div>
                </div>`;
            }
            const termFields: [string, string][] = [['royal', '王畿/首府'], ['major', '大封区/大省'], ['mid', '标准区划'], ['minor', '小领/次级'], ['march', '边疆/军镇'], ['holderRole', '封君/长官']];
            const clauseHtml = previewRule ? (inst.titles as string[]).map((tl, ci) => {
                const opts = inst.optionsFor(previewRule.id, ci) as string[];
                return `<label class="st-num"><span>${esc(tl)}</span><select data-inst-clause="${ci}">${opts.map((v) => option(v, v, previewRule.clauses[ci])).join('')}</select></label>`;
            }).join('') : '';
            const visStyle = instOvr?.visualStyle || 'auto';
            const visOpts: [string, string][] = [['auto', '随政体'], ['unitary', '集权统一'], ['fief', '分封色差'], ['dual', '郡国双轨'], ['port', '商港自治'], ['military', '军镇防区'], ['diocese', '教区圣城'], ['arcane', '魔导学区']];
            html += `<details class="st-sec st-fold"><summary>高级政体与国内区划定制</summary>
              <label class="st-num"><span>自定义政体名</span><input maxlength="24" data-inst-field="name" value="${esc(instOvr?.name || '')}" placeholder="留空使用本土政体名"></label>
              <label class="st-num"><span>地图省界与色差</span><select data-inst-field="visualStyle">${visOpts.map(([k, v]) => option(k, v, visStyle)).join('')}</select></label>
              <label class="st-num"><span>辖区粒度 %</span><input type="number" min="40" max="200" data-inst-field="size" value="${esc(instOvr?.size ?? '')}" placeholder="留空默认"></label>
              ${clauseHtml}
              <div class="st-note">国内区划 6 槽位自定义（留空回退文化族系）：</div>
              ${termFields.map(([tk, tl]) => `<label class="st-num"><span>${esc(tl)}</span><input maxlength="10" data-inst-term="${tk}" value="${esc(instOvr?.terms?.[tk] || '')}" placeholder="随文化族系"></label>`).join('')}
              <div class="st-row"><button type="button" class="btn ghost" data-act="relabelCountryProvinces">按政体与文化刷新本国自动省名</button></div>
            </details>`;
        }
        const cities=d.cities.filter((c: any)=>!c.ruined && c.size!=='site' && C.cityAffiliation(d,c).country===country.id);
        const capital=cities.find((c: any)=>c.capital);
        const go=(key: any,label: any)=>`<button type="button" class="st-link" data-country-go="${key}">${label} ›</button>`;
        const empty=(title: any,key: any,text: any)=>`<div class="st-num"><span>${title}</span>${go(key,text)}</div>`;
        html+=cities.length ? select('capital','首都',option('',d.buildMode==='complete' || !S.follow && !d.buildMode ? '自动选都' : '不设首都')+
            cities.map((c: any)=>option(c.id,c.name,capital?.id)).join('')) : empty('首都','province','去省市添加城市');
        for (const {key,layer,label,current,selected} of C.COUNTRY_LINKS) {
            let rows=d[C.TABLE[layer]];
            const liege=key==='liege';
            if (liege) rows=rows.filter((e: any)=>e.id!==country.id);
            if (!rows.length && !liege && key!=='religion') {
                html+=empty(label,layer,layer==='culture'?'去创建文明':'去创建语言');
                continue;
            }
            const prior=rows.find((e: any)=>e.id===country[current]);
            const mode=prior?'沿用 · '+prior.name:auto;
            const off=liege?'独立':key==='religion'?'无国教':null;
            html+=select(key,label,option('',mode)+(off?option(-1,off,country[selected]):'')+
                rows.map((r: any)=>option(r.id,r.name,country[selected])).join(''));
            if (key==='religion' && !rows.length) html+=go('religion','去创建宗教');
        }
        const missingLiege = country.liegeOverride != null && country.liegeOverride >= 0 && !d.countries.some((e: { id: number }) => e.id === country.liegeOverride && e.id !== country.id);
        if (missingLiege)
            html+='<p class="st-note warn">原指定宗主国已不存在，请重新选择宗主国或改为“独立”。</p>';
        else if (lord >= 0) {
            const current = subjectStudio(country);
            const suffix = frontierSuffixStudio(d, country, lord);
            const kindLabel = (k?: string) => k === 'protectorate' && suffix ? A.subjectLabel(k) + ' · ' + suffix : A.subjectLabel(k);
            const inheritedKind = country.vassalKindOverride ? '随宗主关系确定' : '沿用 · ' + kindLabel(current.vassalKind);
            html += select('vassalKind', '附庸类型', option('', inheritedKind) +
                C.SUBJECT_KINDS.map((k: string) => option(k, kindLabel(k), country.vassalKindOverride)).join(''));
            if (current.vassalKind === 'protectorate') {
                const autoName = C.frontierStem(country.name, publishedCountryStudio(country)?.short) + suffix;
                html += `<p class="st-note">现世国名「<span data-frontier-name="${esc(autoName)}">${esc(country.nameOverride || autoName)}</span>」。手动改名后保留原文。</p>`;
            }
            if (!A.canJoinConfederation(current)) html += '<p class="st-note">该类附庸不计入邦联诸侯，不能担任选侯。</p>';
        }
        else if (['colony','vassal'].includes(regime))
            html+='<p class="st-note warn">未指定宗主国，地图不会显示宗藩关系。可先创建另一国，再在这里选择。</p>';
        html+=`<p class="st-note">${cities.length?'':'先画国土，再在境内放置城市。'}国家属性与居民分布分别设置。</p>
          <div class="st-row st-country-nav">${go('province',d.provinces.filter((p: { country: number })=>p.country===country.id).length+' 省 · '+cities.length+' 城')}${go('culture','文明')}${go('language','语言')}${go('religion','宗教')}</div>`;
        return html;
    }
    function changeCountryField(d: any, field: any) {
        const country=C.entity(d,'country',S.sel.country);
        if (!country) return;
        const name=field.dataset.countryAttr;
        if (name==='capital') {
            const cities=d.cities.filter((c: any)=>C.cityAffiliation(d,c).country===country.id);
            const city=field.value===''?null:cities.find((c: any)=>c.id===+field.value);
            if (city) commitCityCapital(d,city,country.id);
            else if (field.value==='') {
                const before=C.snapshotState(d,['cities']);
                for (const c of cities) if (c.capital) {
                    c.capital=false;
                    if (c.src==='auto') c.src='edited';
                }
                C.touch(d,'cities');
                push({type:'state',before,after:C.snapshotState(d,['cities'])});
                changed('objects');
            }
            return;
        }
        const key = name === 'regime' || name === 'vassalKind' ? name + 'Override' :
            C.COUNTRY_LINKS.find((r: { key: string }) => r.key === name)?.selected;
        if (!key) return;
        const priorLord = country.liegeOverride ?? country.currentLiege ?? -1;
        const frontier = name === 'liege' && priorLord >= 0 && subjectStudio(country).vassalKind === 'protectorate';
        if (name === 'vassalKind' && (priorLord < 0 || field.value && !C.SUBJECT_KINDS.includes(field.value))) return;
        const relation = name === 'liege' || name === 'vassalKind' ? C.snapshotState(d, ['countries']) : null;
        const state=()=>({value:country[key],src:country.src,mode:d.modes.country});
        const before=state();
        if (field.value==='') delete country[key];
        else country[key]=name==='regime' || name==='vassalKind' ? field.value : +field.value;
        if (name==='liege' && C.liegeCycle(d.countries)!=null) {
            if (before.value==null) delete country[key];
            else country[key]=before.value;
            field.value=before.value??'';
            toast('宗主关系不能形成循环。请先把其中一个国家设为独立。');
            return;
        }
        if (name === 'liege' && priorLord !== (country.liegeOverride ?? country.currentLiege ?? -1)) {
            C.clearSubject(country);
            if ((country.liegeOverride ?? country.currentLiege ?? -1) >= 0) {
                if (frontier) country.vassalKindOverride = 'protectorate';
                else if (publishedCountryStudio(country)?.protectorate) country.vassalKindOverride = 'submit';
            }
        }
        if (name === 'vassalKind' && !G.AdminSys.canJoinConfederation(subjectStudio(country))) delete country.electorOverride;
        if (country.src==='auto') country.src='edited';
        C.touch(d,'country');
        if (relation) push({ type: 'state', before: relation, after: C.snapshotState(d, ['countries']) });
        else push({type:'countryAttr',id:country.id,key,before,after:state()});
        changed('objects');
    }
    function labelPanel(layer: string) {
        const d = doc(), list = d[C.TABLE[layer]], sel = S.sel[layer], name = C.LAYER_NAME[layer];
        const scopedLanguage = layer === 'language', culture = C.entity(d, 'culture', S.sel.culture);
        const current = sel != null && (!scopedLanguage || culture && C.entity(d, 'language', sel)?.culture === culture.id) ? C.entity(d, layer, sel) : null;
        const countrySel = layer === 'province' ? (C.entity(d, 'country', S.provCountry)?.id ?? null) : null;
        if (layer === 'province') {
            S.provCountry = countrySel;
            if (!C.entity(d, 'country', S.sel.country))
                S.sel.country = countrySel;
        }
        const shown = layer === 'province' && countrySel != null ? list.filter((p: any) => p.country === countrySel) : scopedLanguage ? list.filter((l: any) => culture && l.culture === culture.id) : list;
        const unbound = scopedLanguage ? list.filter((l: any) => l.culture == null) : [];
        const selectedFields = current ? `<label class="st-num"><span>名称</span><input value="${esc(current.name)}" data-ename="${current.id}" maxlength="24"></label><label class="st-num"><span>颜色</span><input type="color" value="${hex(current.color)}" data-ecolor="${current.id}"></label>` : '';
        let body = selectedFields;
        if (layer === 'country' && current) {
            body += countryFields(d, current);
        }
        if (PEOPLE.includes(layer) && current) {
            const select = (title: string, key: string, options: {id: string; label: string}[]) => `<label class="st-num"><span>${title}</span><select data-eattr="${key}">${options.some(s => s.id === current[key]) ? '' : '<option selected disabled>请选择</option>'}${options.map(s => `<option value="${esc(s.id)}" ${s.id === current[key] ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>`;
            if (layer === 'culture') {
                const species = C.cultureSpecies(d), libraries = C.cultureLibraries(d, current.species, current);
                body += select('所属种族', 'species', species) + select('文化库', 'libraryId', libraries);
                if (!libraries.length) body += '<p class="st-note">该种族没有可用文化，请启用其他文化或调整专属绑定。</p>';
                body += `<label class="st-num"><span>生计</span><select data-eattr="subsistence">${SUBSIST.map(([k, t]: any) => `<option value="${k}" ${(current.subsistence || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
            }
            if (scopedLanguage)
                body += `<p class="st-note">所属文明：${esc(culture.name)}。可在该文明范围内绘制语言。</p>`;
            if (layer === 'religion') {
                const libraries = C.religionLibraries(d), lib = libraries.find((l: any) => l.id === current.lib);
                body += select('宗教库', 'lib', libraries);
                body += `<label class="st-num"><span>信仰类型</span><select data-eattr="type">${Object.entries(G.RELIGION_TYPES).map(([k, label]: any) => `<option value="${k}" ${current.type === k ? 'selected' : ''}>${label}${lib?.type === k ? ' · 库默认' : ''}</option>`).join('')}</select></label>`;
                if (lib) {
                    const faith = G.ReligionLibrary.attributes(lib, current.type);
                    const beliefs = G.HumanRules.DOCTRINES.map((d: any) => G.HumanRules.doctrineOption(faith.doctrines, d.id)?.label).filter(Boolean);
                    body += `<p class="st-note">${esc(G.RELIGION_SPREAD[lib.spread])}<br>教义 · ${esc(beliefs.join('、'))}</p>`;
                }
            }
            body += `<p class="st-note">发源地：${current.origin ? `(${current.origin[0].toFixed(0)}, ${current.origin[1].toFixed(0)}) <button class="st-link" data-act="clearOrigin">改为自动</button>` : '自动'} · <button class="st-link" data-tool="origin">在地图上指定</button></p>`;
        }
        if (layer === 'province' && current) {
            const pTier: string = current.tierOverride || '';
            const tierOpts: [string, string][] = [['', '自动'], ['royal', '王畿·直领'], ['direct', '直辖行政省'], ['fief', '世袭封国·公国'], ['minor', '次级采邑'], ['march', '边疆军镇'], ['port', '自治商港'], ['diocese', '教区']];
            const parentCo = C.entity(d, 'country', current.country);
            const isElectiveParent = parentCo?.institutionOverride?.base === 'elective' || parentCo?.institutionOverride?.structure === 'confederation';
            body += `<div class="st-sec">
              <label class="st-num"><span>区划定位</span><select data-prov-attr="tierOverride">${tierOpts.map(([k, v]) => `<option value="${k}"${pTier === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
              <label class="st-num"><span>封君/治官氏族</span><input maxlength="12" data-prov-attr="holderOverride" value="${esc(current.holderOverride || '')}" placeholder="留空自动生成"></label>
              ${isElectiveParent ? `<label class="inl"><input type="checkbox" data-prov-attr="electorOverride" ${current.electorOverride ? 'checked' : ''}><span>设为选侯领（推举权）</span></label>` : ''}
            </div>`;
            body += provinceCitiesPanel(d, current);
        }
        if (current)
            body += `<div class="st-row"><button class="btn ghost" data-ent-center="${current.id}">地图定位</button><button class="btn ghost" data-tool="pick">地图选取</button><button class="btn ghost" data-tool="paint">涂抹改界</button><button class="btn ghost" data-tool="lasso">圈地改界</button>${layer === 'country' ? '<button class="btn ghost" data-tool="annexProvince">吞并整省</button><button class="btn ghost" data-tool="annex">吞并整国</button>' : ''}<button class="btn ghost" data-del="${current.id}">删除</button></div>`;
        else
            body = `<p class="st-p">在地图上选择已有${name}，或新建后绘制范围。</p><div class="st-row"><button class="btn ghost" data-tool="pick">地图选取</button><button class="btn ghost" data-act="addEnt" ${(layer === 'province' && countrySel == null || scopedLanguage && !culture) ? 'disabled' : ''}>＋ 新建${name}</button></div>${layer === 'province' && countrySel == null ? '<p class="st-note warn">先从国家列表选择，或在地图上点选国家。</p>' : ''}`;
        // 常用手工操作始终在自动生成之前。
        const search = (S.uiSearch && S.uiSearch[layer]) || '';
        const localProvince = layer === 'province';
        const country = localProvince && C.entity(d, 'country', countrySel);
        const countKey = layer === 'province' ? 'count_province_country' : 'count_' + layer;
        let scope = '';
        if (localProvince)
            scope = `<div class="st-sec st-scope-sec"><label class="st-num"><span>所属国家</span><select data-opt="provCountry"><option value="">选择国家</option>${d.countries.map((k: any) => `<option value="${k.id}" ${k.id === countrySel ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label></div>`;
        if (scopedLanguage)
            scope = '<div class="st-sec st-scope-sec">' + cultureSelector(d) + '<p class="st-note">' + (culture ? '紫色虚线标出当前文明的边界。' : '选择文明后可查看边界、生成或绘制该文明的语言。') + '</p></div>';
        const countInput = (label: any) => `<label class="st-num"><span>${label}</span><input type="number" data-opt="${countKey}" min="1" max="600" value="${S.opt[countKey] || ''}" placeholder="按世界设置"></label>`;
        const fillAll = '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-mode="fill">只补全空白</button><button class="btn ghost" data-act="autoLayer" data-mode="all">全部重新生成</button></div>';
        let world = '', local = '';
        if (layer === 'province') {
            world = d.countries.length
                ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="fill">为所有国家补全省份</button><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="all">重新划分各国省份</button></div><p class="st-note">按各自国界划省并设置治所。补全保留已有省界。</p>'
                : '<p class="st-note">先在国家页划出国土，即可在这里自动划省。</p>';
            local = country ? countInput(`「${esc(country.name)}」省份目标数`) + fillAll + '<p class="st-note">只在本国境内划分。补全只填空白，重新生成保留手工省份，可撤销。</p>'
                : d.countries.length ? '<p class="st-note">在上面选择国家后，可以只为这一国划省。</p>' : '';
        }
        else if (scopedLanguage) {
            world = d.cultures.length
                ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="all">重新生成全世界语言</button></div><p class="st-note">按各文明的现有范围和世界语言数量设置重新分配，保留手工语言，可撤销。</p>'
                : '<p class="st-note">先<button class="st-link" data-step="culture">创建文明并划出范围 ›</button>，再分配语言。</p>';
            local = culture ? countInput(`「${esc(culture.name)}」语言目标数`) + fillAll + '<p class="st-note">只在本文明范围内划分语言。补全只填空白，重新生成保留手工语言，可撤销。</p>'
                : d.cultures.length ? '<p class="st-note">在上面选择文明后，可以只为这一文明生成语言。</p>' : '';
        }
        else {
            world = countInput(`全世界${name}目标数`) + fillAll + `<p class="st-note">补全只填空白。重新生成会更新自动划分的部分，保留手工设置，可撤销。${layer === 'country' ? (d.cities.length ? '以现有 ' + d.cities.length + ' 座城市为建国候选，建国数受城址数量和地理条件限制。' : '尚无城市，将按世界设置选择建国城址。') + '已有领土时，补全将无主地划入已有国家。重新建国也会影响省份。' : ''}</p>${layer === 'country' ? '<div class="st-row"><button class="btn ghost" data-act="humanSim">推演生成全部人文</button></div>' : ''}`;
            if (layer === 'country' && d.cultures.length)
                local = cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-mode="fill" data-scope="culture">补全本文明的国家</button></div><p class="st-note">只划分本文明的无主陆地。</p>' : '<p class="st-note">先选择要编辑的文明。</p>');
        }
        const empty = !list.length || (localProvince ? !!country : scopedLanguage ? !!culture : false) && !shown.length;
        const create = current ? `<button type="button" class="st-link" data-act="addEnt">＋ 新建${name}</button>` : '';
        let h = scope + sec(current ? `选中${name}` : `选择或新建${name}`, body, create);
        if (unbound.length) {
            const note = culture ? `可将以下语言归入「${esc(culture.name)}」。` : '请选择或新建文明，再将语言归入该文明。';
            h += sec(`未归属语言（${unbound.length}）`, `<p class="st-note">${note}未操作前保留原有范围。</p>` + unbound.map((l: any) =>
                `<div class="st-row"><b>${esc(l.name)}</b><button class="btn ghost" data-ent-center="${l.id}">定位</button><button class="btn ghost" data-bind-language="${l.id}" ${culture ? '' : 'disabled'}>归入当前文明</button><button class="btn ghost" data-del="${l.id}">删除</button></div>`).join(''));
        }
        h += genBlock(layer, name, world, local, localProvince ? '本国' : '本文明', empty) + '<!--gen-end-->';
        const label = layer === 'culture' ? cultureLabels(d) : (e: any) => e.name;
        h += sec(`${name}列表（${shown.length}）`, `<input class="st-search" data-search="${layer}" value="${esc(search)}" placeholder="搜索${name}" aria-label="搜索${name}"><div class="st-ents">${shown.map((e: any) => `<button class="st-entity-row${e.id === sel ? ' on' : ''}" data-ent="${e.id}" data-search-name="${esc(label(e).toLocaleLowerCase())}" ${search && !label(e).toLocaleLowerCase().includes(search.toLocaleLowerCase()) ? 'hidden' : ''}><i style="background:${hex(e.color)}"></i><span>${esc(label(e))}</span><small>${e.src === 'auto' ? '自动' : e.src === 'edited' ? '已改' : ''}</small></button>`).join('') || `<p class="st-note">${scopedLanguage && list.length ? (culture ? '当前文明还没有语言。' : '选择文明查看已归属语言。') : (layer === 'province' && countrySel != null ? '当前国家' : '') + '还没有' + name + '。'}</p>`}</div><div class="st-row"><button class="btn ghost" data-act="addEnt" ${(layer === 'province' && countrySel == null || scopedLanguage && !culture) ? 'disabled' : ''}>＋ 新建${name}</button></div>`);
        if (layer === 'country' && d.countries.length)
            h += sec('修整', '<div class="st-row"><button class="btn ghost" data-act="repairCountryShore">补齐岸边归属</button></div><p class="st-note">只修复周围陆地同属一国的海岸和湖岸空缺，并从该国已有省份接续省界。可撤销。</p>');
        if (list.length || layer === 'province') {
            let actions = list.length ? `<div class="st-row"><button class="btn ghost" data-act="clearTopic">清空所有${name}</button></div><p class="st-note">${layer === 'country' ? '各国领土变为无主之地，其下省份一并移除。' : `删除世界地图上的所有${name}及其范围。`}可撤销。</p>` : '';
            if (layer === 'province')
                actions += `<div class="st-row"><button class="btn ghost" data-act="clearCities" ${d.cities.length ? '' : 'disabled'}>清空所有城市</button></div><p class="st-note">删除全世界的城市，包括首都和省会。保留国家和省界，可撤销。</p>`;
            h += sec('专题维护', actions);
        }
        if (layer === 'country' && S.log && S.log.length)
            h += sec('最近的领土变动', `<ul class="st-terr">${S.log.slice(0, 4).map((x: any) => `<li class="${x.annex ? 'annex' : ''}">${esc(x.t)}</li>`).join('')}</ul>`);
        return h;
    }
    function cityDetails(d: any, c: any) {
        const info = C.cityInfo(d, c), su = S.ov.suit && S.suit ? S.suit[info.cell] : null;
        return `${cityFields(c, info)}<p class="st-p">所属：${esc(cityRegion(info.country, info.province))}<br>
      文明：${esc(info.culture?.name || '—')} · 语言：${esc(info.language?.name || '—')} · 宗教：${esc(info.religion?.name || '—')}${su != null ? '<br>建城适宜度 ' + Math.round(su * 100) : ''}</p>
      ${info.land ? '' : '<p class="st-note warn">此城位于水面，可拖至附近陆地。</p>'}`;
    }
    function provinceCitiesPanel(d: any, p: any) {
        const cities = d.cities.filter((c: any) => {
            const a = C.cityAffiliation(d, c);
            return a.province === p.id && a.country === p.country;
        });
        const manualSeat = cities.find((c: any) => c.id === p.seat), inheritedSeat = cities.find((c: any) => c.id === p.autoSeat);
        const seat = p.seat == null ? inheritedSeat : manualSeat;
        const city = cities.find((c: any) => c.id === S.city);
        const invalidSeat = p.seat != null && !manualSeat;
        const seatHelp = invalidSeat ? '原治所已删除或划入其他省，可另设治所或取消指定。'
            : !cities.length ? '划出省界后，系统会在省内选址设治所。'
                : !seat ? (S.follow ? '应用时会自动选取本省城市。也可以从列表或地图指定治所。' : '可以选一座本省城市作为治所，也可以在地图上指定。') : '';
        const autoLabel = inheritedSeat ? '自动（' + esc(inheritedSeat.name) + '）' : '自动选取';
        const cityEditor = city ? `<div class="st-city-edit"><h4>${city.id === seat?.id ? '治所城市属性' : '本省城市属性'}</h4>
      ${cityDetails(d, city)}
      <div class="st-row">${city.id !== seat?.id ? '<button class="btn primary" data-act="assignSeatCity">设为本省治所</button>' : ''}
      <button class="btn ghost" data-seat-center="${city.id}">定位城市</button><button class="btn ghost" data-tool="citySelect">移动城市</button><button class="btn ghost" data-act="delCity">删除城市</button></div></div>` : '';
        return `<p class="st-p">所属国家：${esc(C.entity(d, 'country', p.country)?.name || '无')}</p>
      <label class="st-num"><span>治所</span><select data-prov-seat ${cities.length || invalidSeat ? '' : 'disabled'}>${invalidSeat ? '<option selected disabled>原治所无效</option>' : ''}<option value="">${cities.length ? autoLabel : invalidSeat ? '取消指定' : '尚无治所'}</option>${cities.map((c: any) => `<option value="${c.id}" ${c.id === manualSeat?.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      ${seatHelp ? `<p class="st-note">${seatHelp}</p>` : ''}
      <div class="st-row">${seat ? `<button class="btn primary" data-act="editSeatCity" data-id="${seat.id}">编辑治所城市</button>` : ''}<button class="btn ${seat ? 'ghost' : 'primary'}" data-tool="placeSeat">${seat ? '在地图上更换治所' : '在地图上设治所'}</button></div>
      <div class="st-row"><button class="btn ghost" data-act="setCapitalProvince" ${!seat || seat.capital ? 'disabled' : ''}>${seat?.capital ? '已是首都省份' : '设为首都省份'}</button></div>
      ${seat?.capital ? `<p class="st-note">治所「${esc(seat.name)}」为骨架首都</p>` : ''}
      ${cityEditor}
      <div class="st-subhead">本省城市（${cities.length}）</div>
      <div class="st-city-list">${cities.map((c: any) => `<button class="st-city-row${city?.id === c.id ? ' on' : ''}" data-cityid="${c.id}"><span>${esc(c.name)}</span><small>${c.id === seat?.id ? '治所' : c.capital ? '都城' : (SIZES.find((s: any) => s[0] === c.size) || [, '城市'])[1]}</small></button>`).join('')}</div>
      <div class="st-row"><button class="btn ghost" data-tool="placeCity">在省内添加城市</button></div>`;
    }
    function showProvinceCity(id: any, tool: any = 'citySelect') {
        const d = doc(), c = d.cities.find((city: any) => city.id === id);
        if (!c)
            return false;
        const a = C.cityAffiliation(d, c), p = C.entity(d, 'province', a.province);
        const provinceId = p && p.country === a.country ? p.id : null;
        if (S.sel.province !== provinceId)
            S.labelDirty = true;
        S.sel.province = provinceId;
        S.provCountry = S.sel.country = a.country >= 0 ? a.country : null;
        S.city = c.id;
        S.tool = tool;
        S.ov.cities = true;
        S.panelOpen = true;
        ui.panel.hidden = false;
        ui.tab.hidden = true;
        renderTools();
        renderPanel();
        draw();
        const panel = $('stPanel'), card = panel.querySelector('.st-city-edit');
        if (card)
            panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top;
        return true;
    }
    function provinceSeat(d: any, province: any) {
        const city = d.cities.find((c: any) => c.id === (province.seat ?? province.autoSeat));
        const affiliation = city && C.cityAffiliation(d, city);
        return affiliation?.province === province.id && affiliation.country === province.country ? city : null;
    }
    function setProvinceSeat(d: any, province: any, id: any) {
        const wasCapital = provinceSeat(d, province)?.capital;
        province.seat = id;
        if (id == null)
            C.ensureProvinceSeats(d, [province.id]);
        if (province.src === 'auto')
            province.src = 'edited';
        C.touch(d, 'province');
        if (id != null)
            C.touch(d, 'cities');
        const seat = wasCapital && provinceSeat(d, province);
        if (seat)
            setCityCapital(d, seat, province.country);
    }
    async function chooseProvinceSeat(id: any) {
        const d = doc(), p = C.entity(d, 'province', S.sel.province);
        if (!p)
            return;
        if (id != null) {
            const city = d.cities.find((c: any) => c.id === id), a = city && C.cityAffiliation(d, city);
            if (!a || a.province !== p.id || a.country !== p.country)
                return;
        }
        if ((p.seat ?? null) !== id) {
            if (id == null && !await prepareSeatScores(d))
                return;
            const before = C.snapshotProvinceCities(d);
            setProvinceSeat(d, p, id);
            push({ type: 'provinceCity', before, after: C.snapshotProvinceCities(d) });
            changed('objects');
        }
        if (id != null)
            showProvinceCity(id);
        else
            renderPanel();
    }
    function cityFields(c: any, info: any) {
        const sizes = SIZES.map(([value, label]: any) => `<option value="${value}" ${c.size === value ? 'selected' : ''}>${label}</option>`).join('');
        const types = CITY_TYPES.map(([value, label]: any) => `<option value="${value}" ${info.type === value ? 'selected' : ''}>${label}</option>`).join('');
        const unknownType = CITY_TYPES.some(([value]: any) => value === info.type) ? '' : '<option value="" selected disabled>未指定</option>';
        return `<label class="st-num"><span>城市名称</span><input data-city="name" value="${esc(c.name)}" maxlength="24"></label>
      <label class="st-num"><span>规模</span><select data-city="size">${sizes}</select></label>
      <label class="st-num"><span>类型</span><select data-city="type">${unknownType}${types}</select></label>
      <label class="st-num"><span>人口</span><input type="number" data-city="pop" min="0" max="1000000000" step="1" value="${Number.isSafeInteger(info.pop) ? info.pop : ''}" placeholder="未估算"></label>
      <label class="st-chk"><input type="checkbox" data-city="capital" ${c.capital ? 'checked' : ''} ${c.capital || !info.country ? 'disabled' : ''}> ${c.capital ? '都城' : '设为都城'}</label>`;
    }
    function cityRegion(country: any, province: any) {
        return (country?.name || '无主之地') + ' · ' + (province?.name || '未分省');
    }
    function citiesPanel() {
        const d = doc(), c = S.city != null ? d.cities.find((x: any) => x.id === S.city) : null;
        const world = `<div class="st-row"><button class="btn ghost" data-act="autoCities" data-mode="fill">只补充</button><button class="btn ghost" data-act="autoCities" data-mode="all">全部重新生成</button></div><p class="st-note">全部重新生成会替换自动城市，保留手工创建和修改过的城市，可撤销。</p>`;
        const local = d.cultures.length ? cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoCities" data-scope="culture" data-mode="fill">补充本文明的城市</button></div>' : '<p class="st-note">先选择要编辑的文明。</p>') : '';
        // 自动生成城市与省份的自动生成一起放在步骤最上面（见 renderPanel），这里是城市属性与列表
        const gen = genBlock('cities', '城市', world, local, '本文明', !d.cities.length);
        let h = `<div class="st-part-head">城市 · ${d.cities.length} 座</div>`;
        h += `<label class="st-chk"><input type="checkbox" data-ov="suit" ${S.ov.suit ? 'checked' : ''}> 显示建城适宜度</label>`;
        if (c && S.sel.province == null) {
            h += sec('城市属性', `<div class="st-city-edit">${cityDetails(d, c)}</div>
        <div class="st-row"><button class="btn ghost" data-seat-center="${c.id}">定位城市</button><button class="btn ghost" data-act="delCity">删除城市</button></div>`);
        }
        const search = (S.uiSearch && S.uiSearch.cities) || '';
        h += `<button class="btn ghost" data-act="toggleCityList" aria-expanded="${!!S.cityListOpen}">全世界城市（${d.cities.length}）</button>`;
        if (S.cityListOpen)
            h += sec('搜索城市', `<input class="st-search" data-search="cities" value="${esc(search)}" placeholder="搜索城市" aria-label="搜索城市"><div class="st-ents">${d.cities.map((x: any) => `<button class="st-city-row${x.id === S.city ? ' on' : ''}" data-cityid="${x.id}" data-search-name="${esc(x.name.toLocaleLowerCase())}" ${search && !x.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) ? 'hidden' : ''}><span>${esc(x.name)}</span><small>${x.capital ? '都城' : (SIZES.find((s: any) => s[0] === x.size) || [, '城市'])[1]}</small></button>`).join('')}</div>`);
        return { gen, body: h };
    }
    function roadsPanel() {
        const d = doc(), r = d.roads.find((x: any) => x.id === S.road), dr = S.draft;
        const drawing = roadKind(S.tool), counts: any = { trunk: 0, regional: 0, local: 0 };
        let water = 0, stale = 0;
        for (const road of d.roads) {
            if (road.kind === 'water')
                water++;
            else
                counts[Object.hasOwn(counts, road.cls) ? road.cls : 'regional']++;
            if (road.needsRebuild)
                stale++;
        }
        let generation = '';
        if (d.cities.length < 2) {
            generation += `<p class="st-p">当前有 ${d.cities.length} 座城市。自动选线需要至少两座城市。</p>`;
            if (C.humanView(d).land.some(Boolean)) {
                generation += (numStudio as any)('roadCityCount', '补建后城市总数', S.opt.roadCityCount || 8, 2, 800);
                generation += '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-cities="fill" data-kind="land" data-mode="fill">补建城市并生成陆路</button><button class="btn ghost" data-act="autoRoads" data-cities="fill" data-kind="water" data-mode="fill">补建城市并生成水路</button></div><button class="st-link" data-act="placeRoadCities">手动放置城市</button>';
            }
            else
                generation += '<p class="st-note">先画出可以放置城市的陆地。</p><button class="st-link" data-step="outline">去画陆地</button>';
        }
        else {
            generation += '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-kind="land" data-mode="all">生成陆路</button><button class="btn ghost" data-act="autoRoads" data-kind="land" data-mode="fill">补充陆路</button></div><div class="st-row"><button class="btn ghost" data-act="autoRoads" data-kind="water" data-mode="all">生成水路</button><button class="btn ghost" data-act="autoRoads" data-kind="water" data-mode="fill">补充水路</button></div>';
        }
        const genWorld = generation + '<p class="st-note">陆路连接同一陆块上的城市，航线连接可通航水域的港口。生成会更新自动路线，补充会保留可用路线。手绘路线保留。</p>' + (S.roadResult ? `<p class="st-p" role="status">${esc(S.roadResult)}</p>` : '');
        const genLocal = d.cultures.length ? cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-scope="culture" data-mode="fill" data-kind="land">补充本文明的陆路</button><button class="btn ghost" data-act="autoRoads" data-scope="culture" data-mode="fill" data-kind="water">补充本文明的水路</button></div><p class="st-note">连接本文明已有城址，保留现有路线。</p>' : '<p class="st-note">先选择要编辑的文明。</p>') : '';
        // 1.5.0 统一排版：自动生成在最上面（先全世界、再本文明），再是手动编辑、待处理、统计与修复
        let h = genBlock('roads', '交通', genWorld, genLocal, '本文明', d.modes.roads === 'empty' && d.modes.waterways === 'empty' || !!S.roadResult, chip(d.modes.roads) + chip(d.modes.waterways));
        if (dr) {
            const title = dr.kind === 'land' ? '正在画陆路' : '正在画水路';
            h += sec(title, '<p class="st-p">已定起点。点终点画出直线，再加节点调整路线。</p><div class="st-row"><button class="btn ghost" data-act="cancelRoad">取消绘制</button></div>');
        }
        else if (r) {
            const info = C.roadInfo(d, r), A = d.cities.find((c: any) => c.id === r.a), B = d.cities.find((c: any) => c.id === r.b);
            h += sec(r.kind === 'land' ? '选中的道路' : '选中的航线', `<label class="st-num"><span>等级</span><select data-road="cls" ${r.needsRebuild ? 'disabled' : ''}>${gradeOptions(roadClasses(r.kind), r.cls)}</select></label>
        <p class="st-p">连接：${A ? esc(A.name) : '（地图节点）'} — ${B ? esc(B.name) : '（地图节点）'}<br>途经：${info.countries.map((id: any) => esc(C.entity(d, 'country', id)?.name || '')).join('、') || '无主之地'}${info.provinces.length ? `（${info.provinces.length} 个省）` : ''}</p>
        ${r.needsRebuild ? '<p class="st-note warn">城市位置已改变，请先重算或删除该路线。</p>' : ''}
        ${r.needsRebuild ? '' : `<div class="st-subhead">路线节点（${C.roadKnots(editingRoad(r)).length / 2}）</div>
          <p class="st-note">点线上任意位置加节点，拖动节点调整弯度。</p>
          <div class="st-row">${roadNodeButtons(r)}</div>`}
        <div class="st-row"><button class="btn ghost" data-act="delRoad">删除路线</button></div>`);
        }
        else {
            const guide = drawing ? '点起点，再点终点画出直线。之后在线上加节点，拖动调弯。' : '选中地图上的路线，即可加节点、调弯或修改等级。';
            h += sec('手动编辑', `<p class="st-p">${guide}</p><div class="st-row"><button class="btn ghost" data-tool="select">选取路线</button><button class="btn ghost" data-tool="road">画陆路</button><button class="btn ghost" data-tool="waterway">画水路</button></div>`);
        }
        if (stale)
            h += sec('路线待处理', `<p class="st-note warn">${stale} 条路线因城市变动需要处理。补充对应路线，或删除失效路线，然后再应用地图。</p>`);
        h += sec('交通统计', `<p class="st-p">${ROADCLS.map(([key, name]: any) => `${name} ${counts[key]} 条`).join(' · ')}<br>水路 ${water} 条</p><label class="st-chk"><input type="checkbox" data-ov="rivers" ${S.ov.rivers ? 'checked' : ''} ${S.nat || d.rivers?.length ? '' : 'disabled'}> 显示河流</label>`);
        h += sec('交通修复', '<p class="st-note">按当前城市、海岸和湖岸重算自动陆路与航线，清理旧地图里的穿水道路和无港口航线。</p><div class="st-row"><button class="btn ghost" data-act="repairTransport">重算自动交通</button></div>');
        if (d.roads.length)
            h += sec('专题维护', '<div class="st-row"><button class="btn ghost" data-act="clearRoads">清空所有路线</button></div><p class="st-note">删除所有陆路与水路，可撤销。</p>');
        return h;
    }
    function checked() { ensureAnalysis(); if (S.checkDirty || !S.checkResult) {
        S.checkResult = C.check(doc(), S.A);
        const stale = doc().roads.filter((r: any) => r.needsRebuild).length;
        if (stale) S.checkResult.unshift({ level: 'warn', text: `${stale} 条路线因城市变动而失效，请到「陆路与水路」重算自动交通或删除失效路线。` });
        S.checkDirty = false;
    } return S.checkResult; }
    function checkPanel() {
        const d = doc(), list = checked(), sm = C.summary(d, S.A);
        renderSteps();
        const rows = [['outline','海陆与地势',d.modes.terrain,`陆地 ${(sm.land * 100).toFixed(0)}%`],
            ['water','水系与气候',stepState('water'),natFresh(d) ? '已预演' : '生成时计算']];
        if (d.rivers?.length) {
            const n = d.rivers.filter((r: any) => r.k === 'draw').length, cuts = d.rivers.length - n;
            rows.push(['water','河道','manual',n+' 条'+(cuts?' · 截断 '+cuts+' 处':'')]);
        }
        const magic=d.baseState?.magic;
        if (magic?.enabled) {
            const manual=magic.terrain && Array.isArray(magic.places);
            rows.push(['magic','魔法地貌',manual?'manual':'auto',!magic.terrain?'仅魔法之风':manual?magic.places.length+' 处':'自动选址']);
        }
        for (const k of worldLayers)
            rows.push([k,C.LAYER_NAME[k],d.modes[k],d[C.TABLE[k]].length+' 个']);
        rows.push(['province','城市',d.modes.cities,sm.cities+' 座'],['roads','陆路',d.modes.roads,sm.roads+' 条'],['roads','水路',d.modes.waterways,sm.waterways+' 条']);
        const entry=(step: any,title: any)=>{
            if (S.follow && app.isBuiltinEarth() && (GEO_STEPS.includes(step) || step==='magic')) return title;
            const target=step==='magic'?'data-act="editMagic"':`data-step="${step}"`;
            return `<button type="button" class="st-link" ${target}>${title} ›</button>`;
        };
        let h = sec('世界设定一览', `<table class="st-tab">${rows.map(([s,t,m,v]: any)=>`<tr><td>${entry(s,t)}</td><td>${chip(m)}</td><td>${v}</td></tr>`).join('')}</table><p class="st-note">${!S.follow || d.buildMode ? '生成时可选择保留人文空白，或推演并填充细节。' : '编辑后应用到当前地图，或从历史页重新推演。'}</p>`);
        h += sec(`检查结果（${list.length}）`, list.length ? `<ul class="st-issues">${list.map((x: any, k: any) => `<li class="${x.level}"><span>${esc(x.text)}</span>${(x.fix || x.fixLayer) ? `<button class="st-link" data-fix="${k}">${x.fixLabel || '修复'}</button>` : ''}</li>`).join('')}</ul>` : '<p class="st-p">没有发现问题。</p>');
        h += sec('一键补全', `<p class="st-p">保留手绘内容，按地形和人口补全各图层。无人居住的地区可能仍无归属。</p><div class="st-row"><button class="btn ghost" data-act="completeAll">补全所有空白</button></div>`);
        h += `<div class="st-row st-cta"><button class="btn primary" data-step="history">下一步：生成历史</button></div>`;
        return h;
    }
    function historyPanel() {
        const canChoose = !S.follow || !!doc().buildMode;
        const errors = canChoose ? [] : checked().filter((x: any) => x.level === 'error');
        return sec(S.follow ? '重新推演世界' : '生成世界', `<p class="st-p">${!S.follow || doc().buildMode ? '选择生成方式，可以调整文明时代、人口与军事设定。' : '从当前地形、城市和疆域推演完整历史。完成后保存到这张地图。'}</p>
      ${errors.map((e: any) => '<p class="st-note warn">' + esc(e.text) + '</p>').join('')}
      <button class="btn primary" data-act="buildHistory" ${errors.length ? 'disabled' : ''}>${S.follow ? '重新推演并保存' : '生成世界'}</button>`);
    }
    function renderLegend() {
        const el = $('stLegend');
        if (!el)
            return;
        const d = doc();
        if (S.ro || S.compare || S.step === 'water' && !hasClimatePreview(d)) {
            el.hidden = true;
            return;
        }
        if (S.step === 'roads') {
            el.innerHTML = ROADCLS.map(([key, name]: any) => `<span><i class="ed-road-swatch" style="background:${ROAD_STYLE['land'][key][0]};height:${ROAD_STYLE['land'][key][1]}px"></i>${name}</span>`).join('') + '<span><i class="ed-road-swatch water"></i>水路</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'biome') {
            const used = new Set();
            for (const b of S.nat.biome)
                if (b !== 255)
                    used.add(b);
            el.innerHTML = [...used].sort((a: any, b: any) => a - b).map((b: any) => `<span><i style="background:${BIOMES[b] ? BIOMES[b][1] : '#ccc'}"></i>${BIOMES[b] ? BIOMES[b][0] : b}</span>`).join('');
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'pann') {
            el.innerHTML = '<span><i style="background:#e9d8a6"></i>干旱</span><span><i style="background:#9fd3a8"></i>适中</span><span><i style="background:#2f7fb8"></i>多雨</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'tann') {
            el.innerHTML = '<span><i style="background:#3d6fb6"></i>寒冷</span><span><i style="background:#f3efc4"></i>温和</span><span><i style="background:#d2533d"></i>炎热</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'province' && (editingCities() || S.ov.suit)) {
            const entries = [];
            if (d.cities.length)
                entries.push('<span>● 城市</span>');
            if (d.countries.length)
                entries.push('<span>━ 国界</span>');
            if (d.provinces.length)
                entries.push('<span>┄ 省界</span>');
            if (S.ov.suit)
                entries.push(S.suit ? '<span><i style="background:rgba(40,40,40,.45)"></i>不宜</span><span><i style="background:#e9b150"></i>适宜</span>' : '<span>正在计算建城适宜度…</span>');
            el.innerHTML = entries.join('');
            el.hidden = !entries.length;
            return;
        }
        el.hidden = true;
    }
    // ---------- 撤销与变更 ----------
    // 撤销栈：最多 80 步，且总量不超过约 320 MB（大世界的整层快照较大，超出时丢弃最早的步骤）
    const recBytes = (record: any) => {
        if (record.bytes != null)
            return record.bytes;
        const seen = new Set();
        function size(value: any) {
            if (typeof value === 'string')
                return 16 + 2 * value.length;
            if (value == null || typeof value !== 'object')
                return 8;
            if (seen.has(value))
                return 0;
            seen.add(value);
            if (ArrayBuffer.isView(value)) {
                const buffer = value.buffer, bytes = seen.has(buffer) ? 0 : buffer.byteLength;
                seen.add(buffer);
                return 64 + bytes;
            }
            let bytes = 32;
            if (Array.isArray(value)) {
                for (const item of value)
                    bytes += typeof item === 'number' ? 8 : 8 + size(item);
            }
            else {
                for (const key of Object.keys(value))
                    bytes += 16 + 2 * key.length + size(value[key]);
            }
            return bytes;
        }
        return record.bytes = size(record);
    };
    function push(rec: any) {
        S.redo.length = 0;
        const limit = 320e6;
        if (recBytes(rec) > limit) {
            S.undo.length = 0;
            toast('本次修改超过 320 MB 撤销容量，已清空撤销历史。');
            return;
        }
        S.undo.push(rec);
        let total = S.undo.reduce((sum: number, r: any) => sum + recBytes(r), 0);
        while (S.undo.length > 80 || total > limit)
            total -= recBytes(S.undo.shift());
    }
    const kindOf = (r: any) => (r.type === 'countryAttr' || r.type === 'cityMove' || r.type === 'provinceCity' || r.type === 'roadClass' || r.type === 'roadEdit') || (r.type === 'state' && r.before && r.before.parts.every((p: string) => p === 'cities' || p === 'roads' || p === 'rivers' || p === 'geo')) ? 'objects' : r.type === 'terrain' || (r.type === 'state' && r.before && r.before.parts.includes('terrain')) ? 'terrain' : 'label';
    function refreshAfterUndo(r: any, dir: -1 | 1) {
        if (r.before?.parts?.includes('magic')) {
            S.nat=S.natureBinding=S.natPainted=null;
            renderTools();
        }
        if (kindOf(r) === 'terrain')
            S.liveLakeCells = null;
        if (r.before?.parts?.includes('roads'))
            S.roadResult = null;
        const d = doc();
        if (S.city != null && !d.cities.some((c: { id: number }) => c.id === S.city))
            S.city = null;
        if (S.road != null && !d.roads.some((road: {id:number}) => road.id === S.road))
            S.road = null;
        if (r.type === 'roadEdit' || S.road == null)
            S.roadNode = null;
        S.draft = S.riverWidthPreview = S.generatedSelection = S.riverDraft = S.riverGesture = S.roadGesture = null;
        for (const layer of C.LABELS)
            if (S.sel[layer] != null && !C.entity(d, layer, S.sel[layer]))
                S.sel[layer] = null;
        if (S.sel.culture != null && S.sel.language != null && C.entity(d, 'language', S.sel.language)?.culture !== S.sel.culture) S.sel.language = null;
        if (S.provCountry != null && !C.entity(d, 'country', S.provCountry))
            S.provCountry = null;
        const activeLayer = curLayer();
        if (['country', 'province', 'people'].includes(S.step) && needsSelection(S.tool) && S.sel[activeLayer] == null)
            S.tool = 'pick';
        if (r.type === 'cityMove' && S.step === 'province' && S.city != null)
            showProvinceCity(S.city);
        changed(kindOf(r), r.type === 'terrain' ? r.rect : null, r, dir);
        setPending(differsFromBase());
    }
    function rewindRiverDraft(cancel: boolean) {
        if (!S.riverDraft) return;
        if (cancel || S.riverDraft.knots.length <= 2)
            S.riverDraft = null;
        else
            S.riverDraft.knots.length -= 2;
        riverUi();
        riverHint();
    }
    function changeHistory(dir: -1 | 1) {
        if (S.busy || S.ro || S.compare || !ui.modal.hidden || cancelActiveGestures()) return;
        // 未完成的河道和道路还没入栈，不能连带撤掉上一笔已完成的编辑。
        if (S.riverDraft || S.draft) {
            if (dir > 0) return;
            if (S.riverDraft) rewindRiverDraft(false);
            else cancelRoadDraft();
            return;
        }
        const from = dir < 0 ? S.undo : S.redo, to = dir < 0 ? S.redo : S.undo;
        const r = from[from.length - 1];
        if (!r) {
            if (dir < 0) toast('没有可撤销的操作');
            return;
        }
        C.applyRecord(doc(), r, dir);
        from.pop();
        to.push(r);
        refreshAfterUndo(r, dir);
    }
    function analysisLakes(st: { doc: { generatedLakes?: unknown; currentLakes?: unknown; terrainRev?: number }; baseDoc?: { currentLakes?: unknown }; lakePreviewRev?: number; lakePreview?: { lake?: unknown } }) {
        const lakes = st.doc.generatedLakes || st.doc.currentLakes || st.baseDoc?.currentLakes;
        if (!lakes)
            return null;
        if (st.lakePreviewRev === st.doc.terrainRev)
            return st.lakePreview?.lake || null;
        return lakes;
    }
    function sameLakeMask(a?: Uint8Array | null, b?: Uint8Array | null) {
        if (a === b)
            return true;
        if (!a || !b)
            return !(a || b)?.includes(1);
        if (a.length !== b.length)
            return false;
        for (let i = 0; i < a.length; i++)
            if (a[i] !== b[i])
                return false;
        return true;
    }
    function analysisInput(st: any) {
        const { W, H, terrain } = st.doc;
        st.analysisLakeMask = analysisLakes(st);
        return { W, H, terrain, fineLakes: st.analysisLakeMask };
    }
    function analyzeNow(st: any = S) {
        st.analysisToken = (st.analysisToken || 0) + 1;
        st.analysisWorker?.terminate();
        st.analysisWorker = null;
        st.A = TerrainAnalysis.analyze(analysisInput(st));
        st.analysisRev = st.doc.terrainRev;
        st.suit = null;
        st.checkDirty = true;
    }
    function scheduleAnalysis() {
        const st = S, d = doc(), rev = d.terrainRev, token = st.analysisToken = (st.analysisToken || 0) + 1;
        st.suit = null;
        st.analysisWorker?.terminate();
        st.analysisWorker = null;
        let worker: Worker | null = null;
        const finish = () => {
            worker?.terminate();
            if (st.analysisWorker === worker)
                st.analysisWorker = null;
            return on && S === st && st.doc === d && st.analysisToken === token && d.terrainRev === rev && !st.stroke;
        };
        const renderAnalysis = () => {
            renderPanel();
            if (!follow())
                st.baseDirty = true;
            draw();
        };
        const reportError = (error: unknown) => {
            if (!finish())
                return;
            console.warn('地形分析 Worker 失败', error instanceof Error ? error.message : error);
            try {
                analyzeNow(st);
                renderAnalysis();
            }
            catch (err: unknown) {
                toast('地形分析失败：' + (err instanceof Error ? err.message : String(err)));
            }
        };
        try {
            worker = st.analysisWorker = TerrainAnalysis.start(analysisInput(st), (analysis: any) => {
                if (!finish())
                    return;
                st.A = analysis;
                st.analysisRev = rev;
                st.checkDirty = true;
                renderAnalysis();
            }, reportError);
        }
        catch (error) {
            reportError(error);
        }
    }
    function ensureAnalysis() { if (S.analysisRev !== doc().terrainRev)
        analyzeNow(); }
    // 自然海岸：地形改动停下来后再算（倒角距离 + 采样器），算好后预览换成自然海岸——跟随地图时补画新海岸，空世界整幅出 2 倍精度底图
    function scheduleCoast(now?: boolean, retry = false) {
        if (!S.follow) {
            S.liveBox = null;
            if (now && S.anyChange !== false) scheduleLakePreview(S);
            return;
        }
        clearTimeout(S.coastT);
        if (!retry)
            S.coastAttempts = 0;
        S.coastJob = (S.coastJob || 0) + 1;
        const state = S;
        S.coastT = setTimeout(() => {
            if (!on || S !== state)
                return;
            S.coastT = null;
            if (S.stroke) {
                scheduleCoast(false, true);
                return;
            }
            const box = S.fullCoastPending ? null : S.liveBox;
            try {
                buildCoast(box);
            }
            catch (e) {
                coastFailed(state, state.coastJob, e instanceof Error ? e.message : String(e));
            }
        }, now ? 0 : 120);
    }
    function coastFailed(st: { coastJob: number; coastAttempts?: number }, job: number, error: string) {
        if (S !== st || !on || st.coastJob !== job) return;
        console.warn('海岸分析失败', error);
        if ((st.coastAttempts ?? 0) < 2) {
            st.coastAttempts = (st.coastAttempts ?? 0) + 1;
            toast('海岸预览更新失败，正在重试…');
            scheduleCoast(false, true);
        } else {
            toast('海岸预览更新失败，请再次编辑以重试。草稿改动仍会保存。');
        }
    }
    // Rebuild only the area affected by a live stroke. The field is capped at 12
    // cells, so a 14-cell halo gives the same result as
    // a whole-world calculation while keeping pointer moves responsive.
    function updateLiveTerrain(box: any) {
        const d = doc(), { W, H, terrain: T } = d, pad = 14;
        // The coast source is stable for a stroke except inside its latest footprint.
        // Build it once, then update only those cells; never rescan/copy the world on
        // every pointer event. A new stroke or replaced input arrays invalidate it.
        const st = S.stroke, B = terrainBase().T, makeSource = () => C.coastSource(d, B);
        let cache = st?._liveCoastSource;
        if (!cache || cache.doc !== d || cache.terrain !== T || cache.base !== B || cache.precise !== d.preciseOutline || cache.origin !== d.preciseOrigin) {
            let source = makeSource();
            if (source !== d && source.terrain === T)
                source = { ...source, terrain: Float32Array.from(T) };
            cache = { doc: d, terrain: T, base: B, precise: d.preciseOutline, origin: d.preciseOrigin, source };
            if (st)
                st._liveCoastSource = cache;
        }
        const yb0 = Math.max(0, Math.floor(box[1]) - 1), yb1 = Math.min(H, Math.ceil(box[3]) + 1), xb0 = Math.floor(box[0]) - 1, width = Math.min(W, Math.ceil(box[2]) - xb0 + 1);
        if (cache.source === d && d.preciseOutline) {
            let hasPrecise = false;
            for (let y = yb0; y < yb1 && !hasPrecise; y++)
                for (let x = 0; x < width; x++)
                    if (d.preciseOutline[y * W + ((xb0 + x) % W + W) % W]) {
                        hasPrecise = true;
                        break;
                    }
            if (hasPrecise) {
                let source = makeSource();
                if (source !== d && source.terrain === T)
                    source = { ...source, terrain: Float32Array.from(T) };
                cache.source = source;
            }
        }
        const coastDoc = cache.source, CT = coastDoc.terrain;
        if (coastDoc !== d)
            for (let y = yb0; y < yb1; y++)
                for (let x = 0; x < width; x++) {
                    const i = y * W + ((xb0 + x) % W + W) % W, precise = d.preciseOutline?.[i];
                    CT[i] = precise && precise !== 3 && (T[i] > 0) !== (B[i] > 0) ? B[i] : T[i];
                }
        let ox0 = Math.floor(box[0]) - pad, ox1 = Math.ceil(box[2]) + pad;
        const oy0 = Math.max(0, Math.floor(box[1]) - pad), oy1 = Math.min(H, Math.ceil(box[3]) + pad);
        if (ox1 - ox0 >= W) {
            ox0 = 0;
            ox1 = W;
        }
        let cx0 = ox0 - pad, cx1 = ox1 + pad;
        if (cx1 - cx0 >= W) {
            cx0 = 0;
            cx1 = W;
        }
        const cy0 = Math.max(0, oy0 - pad), cy1 = Math.min(H, oy1 + pad), cw = cx1 - cx0, ch = cy1 - cy0;
        const terrain = new Float32Array(cw * ch), strength = new Uint8Array(cw * ch), precise = d.preciseOutline ? new Uint8Array(cw * ch) : null, base = new Float32Array(cw * ch);
        for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
                const i = (cy0 + y) * W + ((cx0 + x) % W + W) % W, j = y * cw + x;
                terrain[j] = CT[i];
                strength[j] = d.coastStrength[i];
                if (precise)
                    precise[j] = d.preciseOutline[i];
                base[j] = B[i];
            }
        const local = { W: cw, H: ch, terrain, coastStrength: strength, preciseOutline: precise }, field = C.coastField({ ...local, preciseOutline: null }), mask = base && C.flipMask(local, base);
        const previous = S.coast;
        const sdf = previous?.cs?.sdf || new Float32Array(W * H), hard = previous?.cs?.hard || new Uint8Array(W * H);
        const M = previous?.M || new Float32Array(W * H), F = flagsArr();
        for (let y = Math.max(0, oy0 - 2); y < Math.min(H, oy1 + 2); y++)
            for (let x = ox0 - 2; x < ox1 + 2; x++) {
                const xx = ((x % W) + W) % W, lx = ((xx - cx0) % W + W) % W, i = y * W + xx, j = (y - cy0) * cw + lx;
                sdf[i] = field.sdf[j];
                hard[i] = field.hard[j];
                M[i] = mask ? mask[j] : 0;
                F[i] = M[i] > 0 ? F[i] | FLAG_COAST : F[i] & ~FLAG_COAST;
            }
        cache.noiseAt ||= C.brushCoastNoise(d.seed, W * 2, d.coastV);
        const cs = C.coastSampler(coastDoc, W * 2, 1, { sdf, hard }, undefined, cache.noiseAt);
        S.coast = { M, cs, source: coastDoc };
        S.dirtyBox = [ox0, oy0, ox1, oy1];
    }
    // 距离场只由海陆符号和硬边决定；采样时仍读取当前高程与海岸强度。
    function coastSamplerCached(d: { terrain: ArrayLike<number>; coastStrength?: ArrayLike<number> | null; W: number; H: number; seed: number; [key: string]: unknown }, FW: number, amp: number, field: unknown) {
        const T = d.terrain, weights = d.coastStrength, old = S.coastSamplerCache;
        let same = old && old.terrain === T && old.weights === weights && old.W === d.W && old.H === d.H && old.seed === d.seed && old.FW === FW && old.amp === amp;
        if (same)
            for (let i = 0; i < T.length; i++)
                if (old.topology[i] !== ((T[i] > 0 ? 1 : 0) | (weights && weights[i] === 0 ? 2 : 0))) {
                    same = false;
                    break;
                }
        if (same)
            return old.sampler;
        const topology = new Uint8Array(T.length);
        for (let i = 0; i < T.length; i++)
            topology[i] = (T[i] > 0 ? 1 : 0) | (weights && weights[i] === 0 ? 2 : 0);
        const sampler = C.coastSampler(d, FW, amp, field);
        S.coastSamplerCache = { terrain: T, weights, W: d.W, H: d.H, seed: d.seed, FW, amp, topology, sampler };
        return sampler;
    }
    function buildCoast(box?: number[] | null) {
        const st = S, d = doc(), rev = d.terrainRev, job = st.coastJob, B = terrainBase().T;
        const mergeBox = (a: number[] | null | undefined, b: number[] | null | undefined) =>
            a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : (a || b || null);
        // 单飞 + 最新槽背压：当前有在途请求时仅合入最新待算区域，避免连续涂画把海量地形副本堆满 Worker 队列。
        if (st.coastInFlight) {
            st.coastPending = true;
            if (!box) {
                st.coastPendingFull = true;
                st.coastPendingBox = null;
            } else if (!st.coastPendingFull) {
                st.coastPendingBox = mergeBox(st.coastPendingBox, box);
            }
            return;
        }
        // 会话内复用常驻海岸 Worker 以保留 WASM 编译缓存，仅靠协议级 job 序号过滤过期回包。
        let worker: Worker;
        try {
            worker = st.coastWorker || (st.coastWorker = new Worker('app/creation-coast-worker.js?build=180010'));
        } catch (err: unknown) {
            coastFailed(st, job, err instanceof Error ? err.message : String(err));
            return;
        }
        st.coastInFlight = true;
        st.coastInFlightJob = job;
        clearTimeout(st.coastTimeout);
        const failAndReset = (reason: string) => {
            clearTimeout(st.coastTimeout);
            st.coastTimeout = null;
            st.coastInFlight = false;
            st.coastPending = false;
            st.coastPendingFull = false;
            st.coastPendingBox = null;
            worker.terminate();
            if (st.coastWorker === worker) st.coastWorker = null;
            coastFailed(st, job, reason);
        };
        const flushPending = () => {
            if (S !== st || !on || !st.coastPending || st.stroke) return;
            const nextBox = st.coastPendingFull ? null : st.coastPendingBox;
            st.coastPending = false;
            st.coastPendingFull = false;
            st.coastPendingBox = null;
            st.coastJob = (st.coastJob || 0) + 1;
            buildCoast(nextBox);
        };
        st.coastTimeout = setTimeout(() => {
            if (S === st && on && st.coastInFlight && st.coastInFlightJob === job)
                failAndReset('海岸预览计算超时');
        }, 30000);
        worker.onmessage = (e: MessageEvent) => {
            const msg = e.data;
            if (!msg || msg.job !== job)
                return;
            clearTimeout(st.coastTimeout);
            st.coastInFlight = false;
            if (S !== st || !on || st.doc !== d || st.coastJob !== job || d.terrainRev !== rev || st.stroke) {
                flushPending();
                return;
            }
            if (msg.error) {
                coastFailed(st, job, msg.error);
                flushPending();
                return;
            }
            const M = msg.mask, F = flagsArr();
            for (let i = 0; i < F.length; i++)
                F[i] = M && M[i] > 0 ? F[i] | FLAG_COAST : F[i] & ~FLAG_COAST;
            const coastDoc = M ? C.coastSource(d, B) : d;
            st.coast = { rev, M, cs: M ? coastSamplerCached(coastDoc, d.W * 2, 1, msg.field) : null, source: coastDoc };
            st.liveBox = null;
            st.fullCoastPending = false;
            st.rev = (st.rev || 0) + 1;
            st.dirtyBox = box ? mergeBox(st.dirtyBox, box) : null;
            draw();
            flushPending();
        };
        worker.onerror = (e: ErrorEvent) => { e.preventDefault?.(); failAndReset(e.message || '海岸预览线程异常'); };
        worker.onmessageerror = () => failAndReset('返回结果无效');
        try {
            worker.postMessage({ doc: { W: d.W, H: d.H, terrain: d.terrain, coastStrength: d.coastStrength, preciseOutline: d.preciseOutline }, base: B, job });
        } catch (err: unknown) {
            failAndReset(err instanceof Error ? err.message : String(err));
        }
    }
