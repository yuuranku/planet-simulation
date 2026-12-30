    function labelAllowed(doc: any, layer: string, i: number, value: number, opt: any = {}) {
        const h = CSim.humanView(doc);
        if (!h.land[i])
            return false;
        if (opt.onlyId != null && h.layers[layer][i] !== opt.onlyId)
            return false;
        if (opt.fillOnly && h.layers[layer][i] !== -1)
            return false;
        if (layer === 'language' && value >= 0) {
            const culture = CSim.entity(doc, 'language', value)?.culture;
            if (culture == null || h.layers.culture[i] !== culture)
                return false;
        }
        if (layer === 'province' && value >= 0) {
            const p = CSim.entity(doc, 'province', value);
            if (!p || p.country !== h.layers.country[i])
                return false;
        }
        return true;
    }
    CSim.labelAllowed = labelAllowed;
    CSim.labelStamp = (doc: any, st: any, cx: number, cy: number) => {
        const h = CSim.humanView(doc), L = h.layers[st.layer], view = { W: h.W, H: h.H, seed: doc.seed, _g: h._g || (h._g = gridSim(h.W, h.H)) };
        const fine = { ...st, opt: { ...st.opt, size: st.opt.size * 2 }, last: st.last && st.last.map((v: number) => v * 2), rect: null };
        footprintSim(view, fine, cx * 2, cy * 2, (i: number, w: number) => { if (w <= 0.08 && fine.opt.size >= 1 || !h.land[i])
            return; if (!labelAllowed(doc, st.layer, i, st.value, st.opt)) {
            if ((st.opt.onlyId == null || L[i] === st.opt.onlyId) && (!st.opt.fillOnly || L[i] === -1))
                st.blocked++;
            return;
        } L[i] = st.value; });
        if (fine.rect)
            grow(st, ...(fine.rect as [number, number, number, number]));
        st.preciseLast = fine.preciseLast;
        st.dir = fine.dir;
        st.last = [cx, cy];
    };
    CSim.labelTo = (doc: any, st: any, x: number, y: number) => { if (!st.last) {
        CSim.labelStamp(doc, st, x, y);
        return;
    }
        const [lx, ly] = st.last;
        // 与海陆笔一致：经度已归一化或连续跨越多个世界副本都走最近一段。
        if (Math.abs(x - lx) > doc.W / 2) x += Math.round((lx - x) / doc.W) * doc.W;
        const d = Math.hypot(x - lx, y - ly), step = Math.max(0.35, st.opt.size * 0.3), n = Math.max(1, Math.ceil(d / step));
        for (let k = 1; k <= n; k++)
        CSim.labelStamp(doc, st, lx + (x - lx) * k / n, ly + (y - ly) * k / n); };
    CSim.endLabel = (doc: any, st: any) => {
        const h = CSim.humanView(doc), L = h.layers[st.layer], idx: number[] = [], before: any[] = [], after: any[] = [];
        const [left, top, right, bottom] = st.rect || [0, 0, h.W - 1, h.H - 1];
        // Scan in canonical order for deterministic names, province seats and undo.
        // A brush crossing the meridian can touch both ends of an affected row.
        const wraps = left < 0 || right >= h.W, x0 = wraps ? 0 : left, x1 = wraps ? h.W - 1 : right;
        for (let y = top; y <= bottom; y++) {
            const row = y * h.W;
            for (let i = row + x0; i <= row + x1; i++)
                if (L[i] !== st.base[i]) {
                    idx.push(i);
                    before.push(st.base[i]);
                    after.push(L[i]);
                }
        }
        if (!idx.length)
            return null;
        const provinceBefore = st.layer === 'country' ? Int16Array.from(idx, i => h.layers.province[i]) : null;
        const names: any[] = [];
        if (st.layer === 'country' || st.layer === 'province') {
            interface ProvisionalName { id: number; name: string; provisional?: boolean }
            const items: ProvisionalName[] = doc[CSim.TABLE[st.layer]];
            const pending = new Map(items.filter(e => e.provisional).map(e => [e.id, e]));
            let draw: any;
            for (const i of idx) {
                if (!pending.size)
                    break;
                const e = pending.get(L[i]);
                if (!e || (h.layers.culture[i] < 0 && h.layers.language[i] < 0))
                    continue;
                draw ||= CSim.placeNamer(doc);
                const name = draw(st.layer, (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                names.push({ id: e.id, before: e.name, after: name });
                e.name = name;
                delete e.provisional;
                pending.delete(e.id);
            }
        }
        const createdProvinces: { id: number; country: number; name: string }[] = [];
        const moved: ProvinceTransferSim[] | null = st.layer === 'country' ? [] : null;
        if (moved) {
            const nextId = doc.nextId;
            try {
                settleProvinces(doc, idx, createdProvinces, moved);
            } catch (error) {
                // 一次涂改可能新建多块飞地。任何一块无法分配省号，都撤回整笔及其归属变化。
                CSim.applyRecord(doc, { type: 'label', layer: st.layer, idx, before, names, moved, createdProvinces, provinceBefore }, -1);
                doc.nextId = nextId;
                throw error;
            }
        }
        const provinceAfter: any = provinceBefore && Int16Array.from(idx, i => h.layers.province[i]);
        let languageBefore: any = null, languageAfter: any = null;
        const affected = [st.layer];
        if (st.layer === 'culture') {
            const field = h.layers.language, parents = new Map(doc.languages.map((e: any) => [e.id, e.culture]));
            // 未归属语言等待显式归属；绘制新文明时保留可承接的旧范围。
            const outsideParent = (i: number) => field[i] >= 0 && parents.get(field[i]) != null && parents.get(field[i]) !== L[i];
            if (idx.some(outsideParent)) {
                languageBefore = Int16Array.from(idx, i => field[i]);
                for (const i of idx)
                    if (outsideParent(i))
                        field[i] = -1;
                languageAfter = Int16Array.from(idx, i => field[i]);
                affected.push('language');
            }
        }
        if (provinceBefore && (moved?.length || provinceBefore.some((v, k) => v !== provinceAfter[k])))
            affected.push('province');
        const modesBefore: any = {}, modesAfter: any = {};
        for (const layer of affected) {
            modesBefore[layer] = doc.modes[layer];
            CSim.touch(doc, layer);
            modesAfter[layer] = doc.modes[layer];
        }
        CSim.syncHumanCoarse(doc, affected, idx);
        return { type: 'label', layer: st.layer, idx: Int32Array.from(idx), before: Int16Array.from(before), after: Int16Array.from(after), moved, createdProvinces, provinceBefore, provinceAfter, languageBefore, languageAfter, modesBefore, modesAfter, names };
    };
    CSim.lasso = (doc: any, layer: string, value: number, pts: number[], opt: Record<string, unknown> = {}) => {
        const h = CSim.humanView(doc), { W, H } = h, L = h.layers[layer], base = Int16Array.from(L);
        if (pts.length < 6)
            return null;
        let prevX = pts[0] * 2;
        const P: number[] = [];
        for (let k = 0; k < pts.length; k += 2) {
            let x = pts[k] * 2;
            while (x - prevX > W / 2)
                x -= W;
            while (prevX - x > W / 2)
                x += W;
            P.push(x, pts[k + 1] * 2);
            prevX = x;
        }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < P.length; k += 2) {
            minX = Math.min(minX, P[k]);
            maxX = Math.max(maxX, P[k]);
            minY = Math.min(minY, P[k + 1]);
            maxY = Math.max(maxY, P[k + 1]);
        }
        const inside = (x: number, y: number) => { let c = false; for (let a = 0, b = P.length - 2; a < P.length; b = a, a += 2) {
            const xa = P[a], ya = P[a + 1], xb = P[b], yb = P[b + 1];
            if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa)
                c = !c;
        } return c; };
        for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++)
            for (let xx = Math.floor(minX); xx <= Math.ceil(maxX); xx++) {
                if (!inside(xx + .5, y + .5))
                    continue;
                const i = y * W + (((xx % W) + W) % W);
                if (labelAllowed(doc, layer, i, value, opt))
                    L[i] = value;
            }
        return CSim.endLabel(doc, { layer, base });
    };
    CSim.fill = (doc: any, layer: string, value: number, x: number, y: number, opt: Record<string, unknown> = {}) => {
        const h = CSim.humanView(doc), { W, H } = h, L = h.layers[layer], s0 = clampSim(Math.floor(y * 2), 0, H - 1) * W + (((Math.floor(x * 2) % W) + W) % W);
        if (!labelAllowed(doc, layer, s0, value, opt))
            return null;
        const from = L[s0];
        if (from === value)
            return null;
        const base = Int16Array.from(L), cnty = h.layers.country[s0], st: number[] = [s0], seen = new Uint8Array(W * H);
        seen[s0] = 1;
        while (st.length) {
            const i = st.pop()!;
            L[i] = value;
            for (let k = 0; k < 4; k++) {
                const j = nbr(W, H, i, k);
                if (j < 0 || seen[j] || base[j] !== from || !labelAllowed(doc, layer, j, value, opt))
                    continue;
                if (layer === 'province' && h.layers.country[j] !== cnty)
                    continue;
                seen[j] = 1;
                st.push(j);
            }
        }
        return CSim.endLabel(doc, { layer, base });
    };
    interface ProvinceTransferSim { id: number; name: string; from: number; to: number; srcBefore?: string; srcAfter?: string }
    function settleProvinces(doc: any, cells: readonly number[], created: { id: number; country: number; name: string }[], moved: ProvinceTransferSim[]) {
        const h = CSim.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId: any = new Map(doc.provinces.map((p: any) => [p.id, p])), touched = new Set<number>();
        for (const i of cells)
            if (P[i] >= 0)
                touched.add(P[i]);
        if (touched.size) {
            const owner = new Map<any, any>();
            for (let i = 0; i < P.length; i++) {
                const p = P[i];
                if (!h.land[i] || p < 0 || !touched.has(p))
                    continue;
                const c = Cn[i], o = owner.get(p);
                if (o === undefined)
                    owner.set(p, c);
                else if (o !== c)
                    owner.set(p, -2);
            }
            for (const [pid, c] of owner) {
                const e = byId.get(pid);
                if (e && c >= 0 && c !== e.country) {
                    const srcBefore = e.src;
                    moved.push({ id: e.id, name: e.name, from: e.country, to: c, srcBefore, srcAfter: srcBefore === 'auto' ? 'edited' : srcBefore });
                    e.country = c;
                    if (e.src === 'auto')
                        e.src = 'edited';
                }
            }
        }
        // A whole transferred province keeps its identity. A partial transfer
        // grows adjacent provinces of the recipient only through captured land.
        const gaps = new Set<number>(), queue: number[] = [];
        for (const i of cells)
            if (P[i] >= 0 && byId.get(P[i])?.country !== Cn[i]) {
                P[i] = -1;
                if (Cn[i] >= 0 && h.land[i])
                    gaps.add(i);
            }
        for (const i of gaps) {
            let nearest = -1;
            for (let k = 0; k < 4; k++) {
                const j = nbr(h.W, h.H, i, k);
                if (j < 0 || gaps.has(j) || !h.land[j] || Cn[j] !== Cn[i] || byId.get(P[j])?.country !== Cn[i])
                    continue;
                if (nearest < 0 || P[j] < nearest)
                    nearest = P[j];
            }
            if (nearest >= 0) {
                P[i] = nearest;
                queue.push(i);
            }
        }
        for (const i of queue)
            gaps.delete(i);
        let head = 0;
        while (head < queue.length || gaps.size) {
            // An isolated acquisition cannot borrow a province from across water
            // or across another country. Keep its connected land as a new province.
            if (head === queue.length) {
                const i: any = gaps.values().next().value;
                const name = CSim.placeNamer(doc)('province', (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                const entry = CSim.addEntity(doc, 'province', { country: Cn[i], name });
                created.push({ ...entry });
                P[i] = entry.id;
                gaps.delete(i);
                queue.push(i);
            }
            const i = queue[head++];
            for (let k = 0; k < 4; k++) {
                const j = nbr(h.W, h.H, i, k);
                if (j < 0 || Cn[j] !== Cn[i] || !gaps.delete(j))
                    continue;
                P[j] = P[i];
                queue.push(j);
            }
        }
    }
    CSim.clipProvinces = (doc: any, cells: any) => {
        const h = CSim.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId: any = new Map(doc.provinces.map((p: any) => [p.id, p]));
        const check = (i: number) => { const p = P[i]; if (p < 0)
            return; const e = byId.get(p); if (!e || Cn[i] !== e.country)
            P[i] = -1; };
        if (cells)
            for (const i of cells)
                check(i);
        else
            for (let i = 0; i < P.length; i++)
                check(i);
        CSim.syncHumanCoarse(doc, ['province'], cells);
    };
    CSim.applyRecord = (doc: any, rec: any, dir: number) => {
        const v = dir < 0 ? rec.before : rec.after;
        if (rec.type === 'terrain' && rec.sculptAfter) {
            if (!doc.sculptOrigin)
                doc.sculptOrigin = new Float32Array(doc.terrain.length);
            const values = dir < 0 ? rec.sculptBefore : rec.sculptAfter;
            const weights = dir < 0 ? rec.substrateBefore : rec.substrateAfter;
            if (weights && !doc.substrateStrength)
                doc.substrateStrength = Uint8Array.from(doc.coastStrength);
            for (let k = 0; k < rec.idx.length; k++) {
                doc.sculptOrigin[rec.idx[k]] = values[k];
                if (weights)
                    doc.substrateStrength[rec.idx[k]] = weights[k];
            }
            if (!doc.sculptOrigin.some((val: number) => val !== 0)) {
                delete doc.sculptOrigin;
                delete doc.substrateStrength;
            }
        }
        if (rec.type === 'terrain') {
            CSim.brushWeights(doc);
            const cw = dir < 0 ? rec.coastBefore : rec.coastAfter, rw = dir < 0 ? rec.reliefBefore : rec.reliefAfter, pw = dir < 0 ? rec.preciseBefore : rec.preciseAfter, ph = dir < 0 ? rec.preciseHeightBefore : rec.preciseHeightAfter, po = dir < 0 ? rec.preciseOriginBefore : rec.preciseOriginAfter;
            if (pw)
                CSim.ensurePreciseOutline(doc);
            for (let k = 0; k < rec.idx.length; k++) {
                const i = rec.idx[k];
                doc.terrain[i] = v[k];
                if (cw)
                    doc.coastStrength[i] = cw[k];
                if (rw)
                    doc.reliefStrength[i] = rw[k];
                if (pw)
                    doc.preciseOutline[i] = pw[k];
                if (ph)
                    doc.preciseHeight[i] = ph[k];
                if (po)
                    doc.preciseOrigin[i] = po[k];
            }
            if (rec.fineIdx) {
                const F = CSim.ensureFine(doc), fv = dir < 0 ? rec.fineBefore : rec.fineAfter;
                for (let k = 0; k < rec.fineIdx.length; k++)
                    F[rec.fineIdx[k]] = fv[k];
            }
            doc.modes.terrain = dir < 0 ? rec.modeBefore : rec.modeAfter;
            doc.terrainRev++;
        }
        else if (rec.type === 'label') {
            const h = CSim.humanView(doc), L = h.layers[rec.layer], P = dir < 0 ? rec.provinceBefore : rec.provinceAfter, U = dir < 0 ? rec.languageBefore : rec.languageAfter;
            for (let k = 0; k < rec.idx.length; k++) {
                L[rec.idx[k]] = v[k];
                if (P)
                    h.layers.province[rec.idx[k]] = P[k];
                if (U)
                    h.layers.language[rec.idx[k]] = U[k];
            }
            Object.assign(doc.modes, dir < 0 ? rec.modesBefore : rec.modesAfter);
            for (const n of rec.names || []) {
                const e = CSim.entity(doc, rec.layer, n.id);
                if (!e) continue;
                e.name = dir < 0 ? n.before : n.after;
                if (dir < 0)
                    e.provisional = true;
                else
                    delete e.provisional;
            }
            if (rec.moved)
                for (const m of rec.moved) {
                    const e = CSim.entity(doc, 'province', m.id);
                    if (e) {
                        e.country = dir < 0 ? m.from : m.to;
                        const src = dir < 0 ? m.srcBefore : m.srcAfter;
                        if (src === undefined)
                            delete e.src;
                        else
                            e.src = src;
                    }
                }
            if (rec.createdProvinces?.length) {
                if (dir > 0)
                    doc.provinces.push(...rec.createdProvinces.map((p: any) => ({ ...p })));
                else {
                    const ids = new Set(rec.createdProvinces.map((p: any) => p.id));
                    doc.provinces = doc.provinces.filter((p: any) => !ids.has(p.id));
                }
            }
            CSim.syncHumanCoarse(doc, P ? [rec.layer, 'province'] : U ? [rec.layer, 'language'] : [rec.layer], rec.idx);
        }
        else if (rec.type === 'state')
            CSim.restoreState(doc, dir < 0 ? rec.before : rec.after);
        if (rec.provinceCities) {
            const pc = dir < 0 ? rec.provinceCities.before : rec.provinceCities.after;
            if (rec.type === 'label') {
                // label 分支已将 doc.modes 恢复到 rec.modesBefore/modesAfter；
                // 仅同步受 provinceCities 影响的 cities 模式及省/城表，防止重做时旧 modesAfter 覆写 cities 或撤销时反覆写 province。
                doc.provinces = JSON.parse(JSON.stringify(pc.provinces));
                doc.cities = JSON.parse(JSON.stringify(pc.cities));
                if (pc.modes && 'cities' in pc.modes)
                    doc.modes.cities = pc.modes.cities;
            } else {
                CSim.restoreProvinceCities(doc, pc);
            }
        }
        if (rec.type === 'countryAttr') {
            const e = CSim.entity(doc,'country',rec.id);
            if (e) {
                if (v.value == null) delete e[rec.key];
                else e[rec.key] = v.value;
                e.src = v.src;
                doc.modes.country = v.mode;
            }
        }
        else if (rec.type === 'entityName') {
            const entity = CSim.entity(doc, rec.layer, rec.id);
            if (entity) {
                entity.name = v.name;
                for (const key of ['src', 'provisional', 'nameOverride']) {
                    if (v[key] === undefined)
                        delete entity[key];
                    else
                        entity[key] = v[key];
                }
                doc.modes[rec.layer] = v.mode;
            }
        }
        else if (rec.type === 'cityMove')
            CSim.restoreCityMove(doc, v);
        else if (rec.type === 'provinceCity')
            CSim.restoreProvinceCities(doc, v);
        else if (rec.type === 'roadEdit') {
            const affected = new Set([...rec.before.roads, ...rec.after.roads].map((entry: any) => entry.road.id));
            doc.roads = doc.roads.filter((r: any) => !affected.has(r.id));
            for (const { index, road } of v.roads)
                doc.roads.splice(index, 0, copyRoad(road));
            doc.modes[rec.layer] = v.mode;
        }
        else if (rec.type === 'roadClass') {
            const road = doc.roads.find((r: any) => r.id === rec.id);
            if (!road) return;
            road.cls = v.cls;
            if (v.src === undefined)
                delete road.src;
            else
                road.src = v.src;
            doc.modes[rec.layer] = v.mode;
        }
    };
    // 移动城市只会影响城市表和与其相连的路线，无需克隆整个交通网络。
    CSim.snapshotCityMoves = (doc: any, cities: any) => {
        const ids = new Set(cities.map((c: any) => c.id));
        return {
            cities: JSON.parse(JSON.stringify(doc.cities)),
            roads: JSON.parse(JSON.stringify(doc.roads.filter((r: any) => ids.has(r.a) || ids.has(r.b)))),
            modes: { ...doc.modes }
        };
    };
    CSim.finishCityMoves = (doc: any, cities: any) => {
        const moved = new Map<number, { id: number; x: number; y: number }>(cities.map((c: { id: number; x: number; y: number }) => [c.id, c]));
        for (const city of cities)
            if (city.src === 'auto')
                city.src = 'edited';
        let stale = 0;
        for (const road of doc.roads) {
            const a = moved.get(road.a), b = moved.get(road.b), oldPoints = CSim.roadKnots(road);
            if ((!a && !b) || oldPoints.length < 2)
                continue;
            const pts = oldPoints.slice();
            const setEnd = (i: number, city: any) => {
                pts[i] = city.x + Math.round((pts[i] - city.x) / doc.W) * doc.W;
                pts[i + 1] = city.y;
            };
            if (a)
                setEnd(0, a);
            if (b)
                setEnd(pts.length - 2, b);
            if (road.knots) {
                if (a && b) {
                    const step1 = oldPoints.slice();
                    step1[0] = a.x + Math.round((step1[0] - a.x) / doc.W) * doc.W;
                    step1[1] = a.y;
                    road.pts = CSim.reshapeRoad(road, step1, doc.H);
                    road.knots = step1;
                    road.pts = CSim.reshapeRoad(road, pts, doc.H);
                    road.knots = pts;
                } else {
                    road.pts = CSim.reshapeRoad(road, pts, doc.H);
                    road.knots = pts;
                }
            }
            else
                road.pts = pts;
            if (road.src === 'auto') {
                road.needsRebuild = true;
                stale++;
            }
            CSim.touch(doc, road.kind === 'land' ? 'roads' : 'waterways');
        }
        CSim.assignCapitals(doc);
        CSim.touch(doc, 'cities');
        return stale;
    };
    CSim.restoreCityMove = (doc: any, state: any) => {
        for (const s of state.seats || []) {
            const p = CSim.entity(doc, 'province', s.id);
            if (p) {
                p.seat = s.seat;
                p.autoSeat = s.autoSeat;
            }
        }
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        const routes = new Map(state.roads.map((r: any) => [r.id, r]));
        for (let i = 0; i < doc.roads.length; i++)
            if (routes.has(doc.roads[i].id))
                doc.roads[i] = JSON.parse(JSON.stringify(routes.get(doc.roads[i].id)));
        Object.assign(doc.modes, state.modes);
    };
    // 设置治所不改省份格网；只记录会变化的实体和模式。
    CSim.snapshotProvinceCities = (doc: any) => ({
        provinces: JSON.parse(JSON.stringify(doc.provinces)),
        cities: JSON.parse(JSON.stringify(doc.cities)),
        modes: { ...doc.modes }
    });
    CSim.restoreProvinceCities = (doc: any, state: any) => {
        doc.provinces = JSON.parse(JSON.stringify(state.provinces));
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        Object.assign(doc.modes, state.modes);
    };
    // 整笔按物理格归并，抬笔时排序并生成一条撤销记录。
    type CellPenSim = { tool: 'rock' | 'spring' | 'ore'; cells: Iterable<number>; value: number; kind?: number };
    type WadiPenSim = { tool: 'wadi'; river: Pick<GeoHydroChannels, 'offs' | 'pts'>; reach: number; value: 0 | 1 | 2 };
    function geoValuesSim(block: CreationGeoBlock, tool: CellPenSim['tool'], project = (i: number) => i): Map<number, number> {
        const result = new Map<number, number>();
        const idx = tool === 'ore' ? block.geoOreIdx : tool === 'spring' ? block.geoSpringIdx : block.geoRockIdx;
        const val = tool === 'ore' ? block.geoOreGrade : tool === 'spring' ? block.geoSpringFlow : block.geoRockVal;
        for (let i = 0; i < idx.length; i++) {
            const cell = project(idx[i]), key = tool === 'ore' ? cell * 12 + block.geoOreKind[i] : cell;
            result.set(key, Math.max(result.get(key) || 0, val[i]));
        }
        return result;
    }
    function setGeoValuesSim(block: CreationGeoBlock, tool: CellPenSim['tool'], entries: Map<number, number>): void {
        const keys = Array.from(entries.keys()).sort((a, b) => a - b);
        const value = (k: number) => entries.get(k) ?? 0;
        if (tool === 'ore') {
            block.geoOreIdx = Int32Array.from(keys, k => Math.floor(k / 12));
            block.geoOreKind = Uint8Array.from(keys, k => k % 12);
            block.geoOreGrade = Uint8Array.from(keys, value);
        } else if (tool === 'spring') {
            block.geoSpringIdx = Int32Array.from(keys);
            block.geoSpringFlow = Uint16Array.from(keys, value);
        } else {
            block.geoRockIdx = Int32Array.from(keys);
            block.geoRockVal = Uint8Array.from(keys, value);
        }
    }
    // 点矿和泉眼用原格心投影，不因升采样复制储量。岩性面按覆盖的目标格心扩展。
    CSim.resampleGeo = (doc: GeoDocSim, W: number, H: number): CreationGeoBlock => {
        const block = geoInputSim(doc), sw = 2 * doc.W, sh = 2 * doc.H;
        const project = (i: number) => Math.floor((i % sw + .5) * W / sw) + W * Math.floor((Math.floor(i / sw) + .5) * H / sh);
        const rocks = geoValuesSim(block, 'rock', project);
        if (W > sw) block.geoRockIdx.forEach((i, j) => {
            const x = i % sw, y = Math.floor(i / sw);
            const lo = Math.ceil(x * W / sw - .5), hi = Math.ceil((x + 1) * W / sw - .5);
            const top = Math.ceil(y * H / sh - .5), bottom = Math.ceil((y + 1) * H / sh - .5);
            for (let py = top; py < bottom; py++) for (let px = lo; px < hi; px++)
                rocks.set(py * W + px, block.geoRockVal[j]);
        });
        setGeoValuesSim(block, 'rock', rocks);
        setGeoValuesSim(block, 'ore', geoValuesSim(block, 'ore', project));
        setGeoValuesSim(block, 'spring', geoValuesSim(block, 'spring', project));
        const rev = block.geoEditMeta.rev;
        block.geoEditMeta = { version: 1, W, H, rev: rev ? rev + 1 : 0 };
        return block;
    };
    CSim.editGeo = (doc: GeoDocSim, pen: CellPenSim | WadiPenSim) => {
        const before = CSim.snapshotState(doc, ['geo']);
        const block = geoInputSim(doc), { W, H } = block.geoEditMeta;
        if (pen.tool === 'wadi') {
            const { offs, pts } = pen.river, start = offs[pen.reach], end = offs[pen.reach + 1];
            if (!(start >= 0 && end > start && end * 7 <= pts.length)) throw Error('请选择已有的河段');
            const anchors: number[] = [], modes: number[] = [];
            const attached = snapWadiSim(block, pen.river);
            for (let j = 0; j < attached.length; j++) if (attached[j] !== pen.reach) {
                anchors.push(block.geoWadiAnchors[j*2], block.geoWadiAnchors[j*2+1]);
                modes.push(block.geoWadiMode[j]);
            }
            // 避开支流汇合端点。改道后每个锚点独立寻找最近的物理河段。
            if (pen.value) for (let i = start; i < end; i += Math.ceil((end - start) / 32)) {
                const k = i * 7, j = Math.min(end - 1, i + 1) * 7;
                if (i !== start && j === k) break;
                const dx = pts[j] - pts[k];
                const x = pts[k] + (dx - W * Math.round(dx / W)) / 2;
                anchors.push(((x % W + W) % W) / W, clampSim((pts[k + 1] + pts[j + 1]) / (2 * H), 0, 1));
                modes.push(pen.value);
            }
            block.geoWadiAnchors = Float32Array.from(anchors);
            block.geoWadiMode = Uint8Array.from(modes);
        } else {
            const kind = pen.kind ?? 0;
            if (!Number.isInteger(kind) || kind < 0 || kind >= 12 || !Number.isInteger(pen.value) ||
                pen.value < 0 || pen.value > (pen.tool === 'spring' ? 65535 : 255)) throw Error('地理画笔数值无效');
            const values = geoValuesSim(block, pen.tool);
            for (const i of pen.cells) {
                if (!Number.isInteger(i) || i < 0 || i >= W * H) throw Error('地理画笔超出地图');
                const key = pen.tool === 'ore' ? i * 12 + kind : i;
                if (pen.value) values.set(key, pen.value);
                else values.delete(key);
            }
            setGeoValuesSim(block, pen.tool, values);
        }
        if (CSim.sameGeo(doc, block)) return null;
        block.geoEditMeta.rev++;
        validateGeoSim({ ...block, W: doc.W, H: doc.H });
        Object.assign(doc, block);
        return { type: 'state', before, after: CSim.snapshotState(doc, ['geo']) };
    };
    CSim.snapshotState = (doc: any, parts: string[]) => {
        const s: any = { parts };
        // 仅整套人文覆盖会一起替换全部编号、陆地掩膜和图层。局部撤销不能回卷其他表的流水号。
        if (parts.includes('cities') && parts.includes('roads') && CSim.LABELS.every((k: string) => parts.includes(k))) {
            s.nextId = doc.nextId;
            if (doc.human && !parts.includes('terrain')) {
                s.humanLand = doc.human.land.slice();
                s.humanTerrainRev = doc.humanTerrainRev;
            }
        }
        for (const p of parts) {
            if (p === 'geo') s.geo = geoInputSim(doc);
            if (p === 'name')
                s.name = doc.name;
            if (p === 'magic') s.magic=structuredClone(doc.baseState?.magic);
            if (p === 'terrain') {
                CSim.brushWeights(doc);
                s.generatedLakes = doc.generatedLakes;
                s.generatedElevation = doc.generatedElevation;
                s.terrain = Float32Array.from(doc.terrain);
                s.sculptOrigin = doc.sculptOrigin?.slice();
                s.substrateStrength = doc.substrateStrength?.slice();
                s.coastStrength = Uint8Array.from(doc.coastStrength);
                s.reliefStrength = Uint8Array.from(doc.reliefStrength);
                s.preciseOutline = doc.preciseOutline ? Uint8Array.from(doc.preciseOutline) : null;
                s.preciseHeight = doc.preciseHeight ? Float32Array.from(doc.preciseHeight) : null;
                s.preciseOrigin = doc.preciseOrigin ? Float32Array.from(doc.preciseOrigin) : null;
                s.fineOutline = doc.fineOutline ? Int8Array.from(doc.fineOutline) : null;
                if (doc.human)
                    s.humanLand = Uint8Array.from(doc.human.land);
            }
            else if (CSim.LABELS.includes(p)) {
                s[p] = Int16Array.from(doc.layers[p]);
                if (doc.human)
                    s['h_' + p] = Int16Array.from(doc.human.layers[p]);
            }
            const table = CSim.TABLE[p] || p;
            if (Array.isArray(doc[table]))
                s['t_' + table] = JSON.parse(JSON.stringify(doc[table]));
        }
        s.modes = Object.assign({}, doc.modes);
        return s;
    };
    CSim.restoreState = (doc: any, s: any) => {
        if (s.nextId !== undefined) doc.nextId = s.nextId;
        if (doc.human && s.humanLand && !s.parts.includes('terrain')) {
            doc.human.land.set(s.humanLand);
            doc.humanTerrainRev = s.humanTerrainRev;
        }
        for (const p of s.parts) {
            if (p === 'geo') {
                const rev = (doc.geoEditMeta?.rev ?? 0) + 1;
                Object.assign(doc, structuredClone(s.geo));
                doc.geoEditMeta.rev = rev;
            }
            if (p === 'name')
                doc.name = s.name;
            if (p === 'magic') {
                if (s.magic) {
                    if (!doc.baseState) doc.baseState = {};
                    doc.baseState.magic = structuredClone(s.magic);
                }
                else if (doc.baseState)
                    delete doc.baseState.magic;
            }
            if (p === 'terrain') {
                CSim.brushWeights(doc);
                if (s.plateSeed != null) doc.seed = s.plateSeed;
                doc.generatedLakes = s.generatedLakes;
                doc.generatedElevation = s.generatedElevation;
                doc.terrain.set(s.terrain);
                doc.sculptOrigin = s.sculptOrigin?.slice();
                doc.substrateStrength = s.substrateStrength?.slice();
                doc.coastStrength.set(s.coastStrength);
                doc.reliefStrength.set(s.reliefStrength);
                doc.preciseOutline = s.preciseOutline ? Uint8Array.from(s.preciseOutline) : null;
                doc.preciseHeight = s.preciseHeight ? Float32Array.from(s.preciseHeight) : null;
                doc.preciseOrigin = s.preciseOrigin ? Float32Array.from(s.preciseOrigin) : null;
                doc.fineOutline = s.fineOutline ? Int8Array.from(s.fineOutline) : null;
                if (doc.human && s.humanLand)
                    doc.human.land.set(s.humanLand);
                doc.terrainRev++;
            }
            else if (CSim.LABELS.includes(p)) {
                doc.layers[p].set(s[p]);
                if (doc.human && s['h_' + p])
                    doc.human.layers[p].set(s['h_' + p]);
            }
            const tab = p === 'terrain' ? null : CSim.TABLE[p] || p;
            if (tab && s['t_' + tab])
                doc[tab] = JSON.parse(JSON.stringify(s['t_' + tab]));
            else if (tab === 'rivers' && Array.isArray(doc.rivers))
                doc.rivers = [];
        }
        Object.assign(doc.modes, s.modes);
        if (doc.human && s.parts.includes('terrain'))
            CSim.syncHumanCoarse(doc);
        else if (doc.human) {
            const layers = s.parts.filter((p: string) => CSim.LABELS.includes(p));
            if (layers.length)
                CSim.syncHumanCoarse(doc, layers);
        }
    };
    // ---------- 自然海岸 ----------
    // 在编辑网格建立带符号的岸距，算法介入用原种子的形变噪声决定湾岬。
    // 在原始物理网格定位零线，两岸从同一坡度接入各自的原地形。岸带外返回 NaN。
    CSim.coastField = (doc: any) => G.AtlasCoastField.compute(doc);
    // 海岸噪声版本：2 = 梯度（simplex）噪声，在经度圆柱上取样（东西无缝），湾岬走向任意、没有值噪声沿格网的横平竖直；
    // 再加一层“折痕”给出窄长的溺谷与峡湾。新建底稿用 2；旧底稿（无 coastV）仍用原值噪声，已画好的岸线不会变形。
    CSim.COAST_V = 2;
    function coastNoise(worldSeed: number, FW: number, version: number) {
        if (version >= 2 && G.Noise)
            return G.AtlasCoastNoise(G.Noise.simplex3, worldSeed, FW);
        const seed = (worldSeed | 0) + 4049;
        const P1 = Math.round(FW * .022), P2 = Math.round(FW * .07), P3 = Math.round(FW * .22), P4 = Math.round(FW * .6);
        return (x: number, y: number) => {
            const wx = 9 * fbmSim(x * .022, y * .022, seed + 1, 2, P1), wy = 9 * fbmSim(x * .022 + 31.7, y * .022 + 11.3, seed + 2, 2, P1);
            return 6.5 * fbmSim((x + wx) * .022, (y + wy) * .022, seed + 3, 3, P1) + 3.6 * fbmSim((x + wx) * .07, (y + wy) * .07, seed + 5, 2, P2) +
                1.3 * fbmSim(x * .22, y * .22, seed + 4, 2, P3) + .35 * fbmSim(x * .6, y * .6, seed + 6, 1, P4);
        };
    }
    // The brush repeatedly samples the same native cells as their heights change.
    // Only the seeded offset is reusable; coast strength, material and distance stay live.
    CSim.brushCoastNoise = (seed: number, FW: number, version: number) => {
        const sample = coastNoise(seed, FW, version), ids = new Int32Array(128 * 128).fill(-1), values = new Float64Array(ids.length);
        return (x: number, y: number) => {
            if (!Number.isInteger(x) || !Number.isInteger(y))
                return sample(x, y);
            const index = (y & 127) * 128 + (x & 127), id = y * FW + x;
            if (ids[index] !== id) {
                values[index] = sample(x, y);
                ids[index] = id;
            }
            return values[index];
        };
    };
    CSim.coastSampler = (doc: any, FW: number, amp: number, field: any, heightAt: any, noiseAt: any = coastNoise(doc.seed, FW, doc.coastV)) => {
        amp = amp == null ? 1 : amp;
        const { W, H, terrain: T } = doc;
        const { sdf: S, hard } = field || CSim.coastField(doc);
        const k = W / FW;
        const highBankWidth = (elevation: number) => 3 * smooth((elevation - 300) / 3600);
        const f: any = (fx: number, fy: number) => {
            let sx = (fx + 0.5) * k - 0.5;
            sx = ((sx % W) + W) % W;
            const sy = clampSim((fy + 0.5) * k - 0.5, 0, H - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
            const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            const sd = S[i00] * w00 + S[i01] * w01 + S[i10] * w10 + S[i11] * w11;
            if (sd > 9.5 * amp + 0.6 || sd < -9.5 * amp - 0.6)
                return NaN;
            // 域扭曲 + 多个尺度的起伏（单位：编辑格；值噪声的典型幅度约为系数的三成）：大湾大岬、小湾、碎岸与礁石
            const cw = doc.coastStrength;
            const hardShore = hard[i00] || hard[i01] || hard[i10] || hard[i11] ||
                (cw && (!cw[i00] || !cw[i01] || !cw[i10] || !cw[i11]));
            const localAmp = hardShore ? 0 : amp * CSim.weightAt(cw, i00, i01, i10, i11, w00, w01, w10, w11);
            let wl = 0, el = 0, ws = 0, es = 0;
            const acc = (i: number, w: number) => { const z = heightAt ? heightAt(i) : T[i]; if (T[i] > 0) {
                wl += w;
                el += w * z;
            }
            else {
                ws += w;
                es += w * z;
            } };
            acc(i00, w00);
            acc(i01, w01);
            acc(i10, w10);
            acc(i11, w11);
            // 零介入只关闭随机改形，不把海岸退化成最近邻方格。对称的符号距离在格心之间插值，
            // 零线忠实通过手绘海陆交界；两侧使用同一尺度的连续岸坡，让后续插值仍能定位亚格海岸。
            if (localAmp === 0) {
                // 混合海陆的插值格内用对称类别场，避免距离场的对角值吞掉单格小岛或封死窄海峡。
                const edge = wl > 0 && ws > 0 ? (wl - ws) * 0.5 : sd;
                const landSide = edge > 0, d = Math.abs(edge), b = landSide ? (wl ? el / wl : 40) : (ws ? es / ws : -80);
                const near = (landSide ? 1 : -1) * 25 * d;
                const t = smooth((d - 1) / (2 + (landSide ? highBankWidth(b) : 0)));
                const value = near * (1 - t) + b * t;
                return landSide ? Math.max(0.01, value) : Math.min(-0.01, value);
            }
            const c = sd + localAmp * noiseAt(((fx % FW) + FW) % FW, fy);
            // Both banks meet at the same gradient. Interpolating a deep seabed
            // directly against a low land sample pins the zero line to grid corners.
            const distance = Math.abs(c), near = 25 * c;
            if (distance <= 1)
                return near;
            // A noise-displaced shore may cross an entirely inland/ocean stencil.
            // Blend the missing side continuously as the last source weight vanishes.
            const bed = c > 0 ? el + (1 - wl) * 40 : es - (1 - ws) * 80;
            // A lake cut through a high ridge has much more elevation to join than
            // a lowland coast. Keep its signed waterline, then grade the bank inland.
            const width = c > 0 ? 2.5 + highBankWidth(bed) : 3;
            const t = smooth((distance - 1) / width);
            return near + (bed - near) * t;
        };
        f.sdf = S;
        f.hard = hard;
        return f;
    };
    let ocean: any;
    CSim.oceanBase = ({ W, H }: any) => {
        if (!ocean || ocean.fullW !== W * 2 || ocean.fullH !== H * 2) {
            ocean = { T: new Float32Array(W * H).fill(oceanLevel), full: new Float32Array(W * H * 4).fill(oceanLevel), fullW: W * 2, fullH: H * 2 };
        }
        return ocean;
    };
    // An automatic terrain operation bakes a new physical surface. Subsequent
    // brush strokes are displacements relative to these exact Float32 samples.
    const generatedBases = new WeakMap<any, any>();
    CSim.generatedBase = (doc: any) => {
        const full = doc.generatedElevation;
        if (!full)
            return null;
        let base: any = generatedBases.get(full);
        if (base && base.lakes === doc.generatedLakes)
            return base;
        const { W, H } = doc, fullW = W * 2, fullH = H * 2;
        if (!(full instanceof Float32Array) || full.length !== fullW * fullH)
            throw Error('自动地形高程尺寸不符');
        const T = new Float32Array(W * H);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = 2 * y * fullW + 2 * x;
                T[y * W + x] = (full[i] + full[i + 1] + full[i + fullW] + full[i + fullW + 1]) / 4;
            }
        base = { T, full, fullW, fullH, lakes: doc.generatedLakes, explicitLakeOutline: !!doc.generatedLakes, display: doc.generatedLakes && G.Hydro.mountainLakeSurface(full, fullW, fullH, doc.generatedLakes) };
        generatedBases.set(full, base);
        return base;
    };
    CSim.installGeneratedTerrain = (doc: any, full: any, lakes: any) => {
        if (!(full instanceof Float32Array) || full.length !== doc.W * doc.H * 4)
            throw Error('生成的物理高程与底稿尺寸不符');
        if (lakes && (!(lakes instanceof Uint8Array) || lakes.length !== full.length))
            throw Error('湖区与地形尺寸不符');
        doc.generatedLakes = lakes;
        doc.generatedElevation = full;
        doc.terrain.set(CSim.generatedBase(doc).T);
        delete doc.sculptOrigin;
        delete doc.substrateStrength;
        doc.preciseOutline = doc.preciseHeight = doc.preciseOrigin = doc.fineOutline = null;
        doc.coastStrength.fill(255);
        doc.reliefStrength.fill(255);
    };
    // 新画出来的地貌沿用山脊和丘陵纹理；细节只混入正在重建的海陆交界区域。
    function newSurface(v: number, strength: number, x: number, y: number, FW: number, seed: number) {
        // Keep the signed shore profile intact through zero. Constant-amplitude
        // microrelief followed by a sign clamp produces flat shelves at +/-1 m.
        if (Math.abs(v) <= 25)
            return v;
        strength *= smooth((Math.abs(v) - 25) / 35);
        if (v <= 0)
            return Math.min(-1, v + strength * 25 * fbmSim(x * 0.12, y * 0.12, seed + 77, 3));
        const near = Math.min(1, v / 60);
        const hills = near * (55 + .06 * v) * fbmSim(x * .03, y * .03, seed + 75, 3, Math.round(FW * .03));
        const ridge = (30 + .13 * v) * near * (ridged(x * .09, y * .09, seed + 71, 4, Math.round(FW * .09)) * 2 - 1);
        return Math.max(1, v + strength * (hills + ridge + 18 * fbmSim(x * .3, y * .3, seed + 73, 2)));
    }
    CSim.fullRaster = (doc: any) => CSim.composite(doc, CSim.oceanBase(doc));
    // 原版自然岸线在 10.1 个编辑格内取样，预留格心插值范围，并在经度接缝处环绕。
    CSim.coastReach = 12;
    CSim.flipMask = (doc: any, baseline: any) => {
        const { W, H, terrain, preciseOutline } = doc, n = W * H, flip = new Uint8Array(n);
        let changed = false;
        for (let i = 0; i < n; i++) {
            if (preciseOutline?.[i] && preciseOutline[i] !== 3)
                continue;
            if ((terrain[i] > 0) !== (baseline[i] > 0)) {
                flip[i] = 1;
                changed = true;
            }
        }
        if (!changed)
            return null;
        const reach = CSim.coastReach, rowMask = new Uint8Array(n), mask = new Float32Array(n);
        const wrap = (x: number) => ((x % W) + W) % W;
        for (let y = 0; y < H; y++) {
            const row = y * W;
            let count = 0;
            for (let k = -reach; k <= reach; k++)
                count += flip[row + wrap(k)];
            for (let x = 0; x < W; x++) {
                rowMask[row + x] = +(count > 0);
                count += flip[row + wrap(x + reach + 1)] - flip[row + wrap(x - reach)];
            }
        }
        for (let x = 0; x < W; x++) {
            let count = 0;
            for (let y = 0; y <= Math.min(reach, H - 1); y++)
                count += rowMask[y * W + x];
            for (let y = 0; y < H; y++) {
                mask[y * W + x] = +(count > 0);
                if (y + reach + 1 < H)
                    count += rowMask[(y + reach + 1) * W + x];
                if (y >= reach)
                    count -= rowMask[(y - reach) * W + x];
            }
        }
        return mask;
    };
    // 精确笔仅修改自身细像素，不能改变其他普通海岸笔使用的拓扑场。
    CSim.coastSource = (doc: any, B: any) => { const P = doc.preciseOutline, T = doc.terrain; if (!P)
        return doc; let terrain: any = null, any = false; for (let i = 0; i < T.length; i++)
        if (P[i] && P[i] !== 3) {
            any = true;
            if ((T[i] > 0) !== (B[i] > 0)) {
                if (!terrain)
                    terrain = Float32Array.from(T);
                terrain[i] = B[i];
            }
        } return any ? { ...doc, terrain: terrain || T, preciseOutline: null } : doc; };
    // Recover the substrate only where a previously applied fine stroke has been overwritten.
    // Untouched samples retain their original full-resolution height, including shore relief.
