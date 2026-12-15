    function labelAllowed(doc, layer, i, value, opt = {}) {
        const h = C.humanView(doc);
        if (!h.land[i])
            return false;
        if (opt.onlyId != null && h.layers[layer][i] !== opt.onlyId)
            return false;
        if (opt.fillOnly && h.layers[layer][i] !== -1)
            return false;
        if (layer === 'language' && value >= 0) {
            const culture = C.entity(doc, 'language', value)?.culture;
            if (culture == null || h.layers.culture[i] !== culture)
                return false;
        }
        if (layer === 'province' && value >= 0) {
            const p = C.entity(doc, 'province', value);
            if (!p || p.country !== h.layers.country[i])
                return false;
        }
        return true;
    }
    C.labelAllowed = labelAllowed;
    C.labelStamp = (doc, st, cx, cy) => {
        const h = C.humanView(doc), L = h.layers[st.layer], view = { W: h.W, H: h.H, seed: doc.seed, _g: h._g || (h._g = grid(h.W, h.H)) };
        const fine = { ...st, opt: { ...st.opt, size: st.opt.size * 2 }, last: st.last && st.last.map(v => v * 2), rect: null };
        footprint(view, fine, cx * 2, cy * 2, (i, w) => { if (w <= 0.08 && fine.opt.size >= 1 || !h.land[i])
            return; if (!labelAllowed(doc, st.layer, i, st.value, st.opt)) {
            if ((st.opt.onlyId == null || L[i] === st.opt.onlyId) && (!st.opt.fillOnly || L[i] === -1))
                st.blocked++;
            return;
        } L[i] = st.value; });
        if (fine.rect)
            grow(st, ...fine.rect);
        st.preciseLast = fine.preciseLast;
        st.dir = fine.dir;
        st.last = [cx, cy];
    };
    C.labelTo = (doc, st, x, y) => { if (!st.last) {
        C.labelStamp(doc, st, x, y);
        return;
    } const [lx, ly] = st.last, d = Math.hypot(x - lx, y - ly), step = Math.max(0.35, st.opt.size * 0.3), n = Math.max(1, Math.ceil(d / step)); for (let k = 1; k <= n; k++)
        C.labelStamp(doc, st, lx + (x - lx) * k / n, ly + (y - ly) * k / n); };
    C.endLabel = (doc, st) => {
        const h = C.humanView(doc), L = h.layers[st.layer], idx = [], before = [], after = [];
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
        const names = [];
        if (st.layer === 'country' || st.layer === 'province') {
            const pending = new Map(doc[C.TABLE[st.layer]].filter(e => e.provisional).map(e => [e.id, e]));
            let draw;
            for (const i of idx) {
                if (!pending.size)
                    break;
                const e = pending.get(L[i]);
                if (!e || (h.layers.culture[i] < 0 && h.layers.language[i] < 0))
                    continue;
                draw ||= C.placeNamer(doc);
                const name = draw(st.layer, (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                names.push({ id: e.id, before: e.name, after: name });
                e.name = name;
                delete e.provisional;
                pending.delete(e.id);
            }
        }
        const createdProvinces = [];
        const moved = st.layer === 'country' ? settleProvinces(doc, idx, createdProvinces) : null;
        const provinceAfter = provinceBefore && Int16Array.from(idx, i => h.layers.province[i]);
        let languageBefore = null, languageAfter = null;
        const affected = [st.layer];
        if (st.layer === 'culture') {
            const field = h.layers.language, parents = new Map(doc.languages.map(e => [e.id, e.culture]));
            if (idx.some(i => field[i] >= 0 && parents.get(field[i]) !== L[i])) {
                languageBefore = Int16Array.from(idx, i => field[i]);
                for (const i of idx)
                    if (field[i] >= 0 && parents.get(field[i]) !== L[i])
                        field[i] = -1;
                languageAfter = Int16Array.from(idx, i => field[i]);
                affected.push('language');
            }
        }
        if (provinceBefore && (moved.length || provinceBefore.some((v, k) => v !== provinceAfter[k])))
            affected.push('province');
        const modesBefore = {}, modesAfter = {};
        for (const layer of affected) {
            modesBefore[layer] = doc.modes[layer];
            C.touch(doc, layer);
            modesAfter[layer] = doc.modes[layer];
        }
        C.syncHumanCoarse(doc, affected, idx);
        return { type: 'label', layer: st.layer, idx: Int32Array.from(idx), before: Int16Array.from(before), after: Int16Array.from(after), moved, createdProvinces, provinceBefore, provinceAfter, languageBefore, languageAfter, modesBefore, modesAfter, names };
    };
    C.lasso = (doc, layer, value, pts, opt = {}) => {
        const h = C.humanView(doc), { W, H } = h, L = h.layers[layer], base = Int16Array.from(L);
        if (pts.length < 6)
            return null;
        const x0r = pts[0] * 2, P = [];
        for (let k = 0; k < pts.length; k += 2) {
            let x = pts[k] * 2;
            while (x - x0r > W / 2)
                x -= W;
            while (x0r - x > W / 2)
                x += W;
            P.push(x, pts[k + 1] * 2);
        }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < P.length; k += 2) {
            minX = Math.min(minX, P[k]);
            maxX = Math.max(maxX, P[k]);
            minY = Math.min(minY, P[k + 1]);
            maxY = Math.max(maxY, P[k + 1]);
        }
        const inside = (x, y) => { let c = false; for (let a = 0, b = P.length - 2; a < P.length; b = a, a += 2) {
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
        return C.endLabel(doc, { layer, base });
    };
    C.fill = (doc, layer, value, x, y, opt = {}) => {
        const h = C.humanView(doc), { W, H } = h, L = h.layers[layer], s0 = clamp(Math.floor(y * 2), 0, H - 1) * W + (((Math.floor(x * 2) % W) + W) % W);
        if (!labelAllowed(doc, layer, s0, value, opt))
            return null;
        const from = L[s0];
        if (from === value)
            return null;
        const base = Int16Array.from(L), cnty = h.layers.country[s0], st = [s0], seen = new Uint8Array(W * H);
        seen[s0] = 1;
        while (st.length) {
            const i = st.pop();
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
        return C.endLabel(doc, { layer, base });
    };
    function settleProvinces(doc, cells, created) {
        const h = C.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId = new Map(doc.provinces.map(p => [p.id, p])), touched = new Set(), moved = [];
        for (const i of cells)
            if (P[i] >= 0)
                touched.add(P[i]);
        if (touched.size) {
            const owner = new Map();
            for (let i = 0; i < P.length; i++) {
                const p = P[i];
                if (p < 0 || !touched.has(p))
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
        const gaps = new Set(), queue = [];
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
                const i = gaps.values().next().value;
                const name = C.placeNamer(doc)('province', (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                const entry = C.addEntity(doc, 'province', { country: Cn[i], name });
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
        return moved;
    }
    C.clipProvinces = (doc, cells) => {
        const h = C.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId = new Map(doc.provinces.map(p => [p.id, p]));
        const check = i => { const p = P[i]; if (p < 0)
            return; const e = byId.get(p); if (!e || Cn[i] !== e.country)
            P[i] = -1; };
        if (cells)
            for (const i of cells)
                check(i);
        else
            for (let i = 0; i < P.length; i++)
                check(i);
        C.syncHumanCoarse(doc, ['province'], cells);
    };
    C.applyRecord = (doc, rec, dir) => {
        const v = dir < 0 ? rec.before : rec.after;
        if (rec.provinceCities)
            C.restoreProvinceCities(doc, dir < 0 ? rec.provinceCities.before : rec.provinceCities.after);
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
        }
        if (rec.type === 'terrain') {
            C.brushWeights(doc);
            const cw = dir < 0 ? rec.coastBefore : rec.coastAfter, rw = dir < 0 ? rec.reliefBefore : rec.reliefAfter, pw = dir < 0 ? rec.preciseBefore : rec.preciseAfter, ph = dir < 0 ? rec.preciseHeightBefore : rec.preciseHeightAfter, po = dir < 0 ? rec.preciseOriginBefore : rec.preciseOriginAfter;
            if (pw)
                C.ensurePreciseOutline(doc);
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
                const F = C.ensureFine(doc), fv = dir < 0 ? rec.fineBefore : rec.fineAfter;
                for (let k = 0; k < rec.fineIdx.length; k++)
                    F[rec.fineIdx[k]] = fv[k];
            }
            doc.modes.terrain = dir < 0 ? rec.modeBefore : rec.modeAfter;
            doc.terrainRev++;
        }
        else if (rec.type === 'label') {
            const h = C.humanView(doc), L = h.layers[rec.layer], P = dir < 0 ? rec.provinceBefore : rec.provinceAfter, U = dir < 0 ? rec.languageBefore : rec.languageAfter;
            for (let k = 0; k < rec.idx.length; k++) {
                L[rec.idx[k]] = v[k];
                if (P)
                    h.layers.province[rec.idx[k]] = P[k];
                if (U)
                    h.layers.language[rec.idx[k]] = U[k];
            }
            Object.assign(doc.modes, dir < 0 ? rec.modesBefore : rec.modesAfter);
            for (const n of rec.names || []) {
                const e = C.entity(doc, rec.layer, n.id);
                e.name = dir < 0 ? n.before : n.after;
                if (dir < 0)
                    e.provisional = true;
                else
                    delete e.provisional;
            }
            if (rec.moved)
                for (const m of rec.moved) {
                    const e = C.entity(doc, 'province', m.id);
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
                    doc.provinces.push(...rec.createdProvinces.map(p => ({ ...p })));
                else {
                    const ids = new Set(rec.createdProvinces.map(p => p.id));
                    doc.provinces = doc.provinces.filter(p => !ids.has(p.id));
                }
            }
            C.syncHumanCoarse(doc, P ? [rec.layer, 'province'] : U ? [rec.layer, 'language'] : [rec.layer], rec.idx);
        }
        else if (rec.type === 'state')
            C.restoreState(doc, dir < 0 ? rec.before : rec.after);
        else if (rec.type === 'countryAttr') {
            const e = C.entity(doc,'country',rec.id);
            if (e) {
                if (v.value == null) delete e[rec.key];
                else e[rec.key] = v.value;
                e.src = v.src;
                doc.modes.country = v.mode;
            }
        }
        else if (rec.type === 'entityName') {
            const entity = C.entity(doc, rec.layer, rec.id);
            if (entity) {
                entity.name = v.name;
                for (const key of ['src', 'provisional']) {
                    if (v[key] === undefined)
                        delete entity[key];
                    else
                        entity[key] = v[key];
                }
                doc.modes[rec.layer] = v.mode;
            }
        }
        else if (rec.type === 'cityMove')
            C.restoreCityMove(doc, v);
        else if (rec.type === 'provinceCity')
            C.restoreProvinceCities(doc, v);
        else if (rec.type === 'roadEdit') {
            const affected = new Set([...rec.before.roads, ...rec.after.roads].map(entry => entry.road.id));
            doc.roads = doc.roads.filter(r => !affected.has(r.id));
            for (const { index, road } of v.roads)
                doc.roads.splice(index, 0, copyRoad(road));
            doc.modes[rec.layer] = v.mode;
        }
        else if (rec.type === 'roadClass') {
            const road = doc.roads.find(r => r.id === rec.id);
            road.cls = v.cls;
            if (v.src === undefined)
                delete road.src;
            else
                road.src = v.src;
            doc.modes[rec.layer] = v.mode;
        }
    };
    // 移动城市只会影响城市表和与其相连的路线，无需克隆整个交通网络。
    C.snapshotCityMoves = (doc, cities) => {
        const ids = new Set(cities.map(c => c.id));
        return {
            cities: JSON.parse(JSON.stringify(doc.cities)),
            roads: JSON.parse(JSON.stringify(doc.roads.filter(r => ids.has(r.a) || ids.has(r.b)))),
            modes: { ...doc.modes }
        };
    };
    C.finishCityMoves = (doc, cities) => {
        const moved = new Map(cities.map(c => [c.id, c]));
        for (const city of cities)
            if (city.src === 'auto')
                city.src = 'edited';
        let stale = 0;
        for (const road of doc.roads) {
            const a = moved.get(road.a), b = moved.get(road.b), oldPoints = C.roadKnots(road);
            if ((!a && !b) || oldPoints.length < 2)
                continue;
            const pts = oldPoints.slice();
            const setEnd = (i, city) => {
                pts[i] = city.x + Math.round((pts[i] - city.x) / doc.W) * doc.W;
                pts[i + 1] = city.y;
            };
            if (a)
                setEnd(0, a);
            if (b)
                setEnd(pts.length - 2, b);
            if (road.knots) {
                road.pts = C.reshapeRoad(road, pts, doc.H);
                road.knots = pts;
            }
            else
                road.pts = pts;
            if (road.src === 'auto') {
                road.needsRebuild = true;
                stale++;
            }
            C.touch(doc, road.kind === 'land' ? 'roads' : 'waterways');
        }
        C.assignCapitals(doc);
        C.touch(doc, 'cities');
        return stale;
    };
    C.restoreCityMove = (doc, state) => {
        for (const s of state.seats || []) {
            const p = C.entity(doc, 'province', s.id);
            if (p) {
                p.seat = s.seat;
                p.autoSeat = s.autoSeat;
            }
        }
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        const routes = new Map(state.roads.map(r => [r.id, r]));
        for (let i = 0; i < doc.roads.length; i++)
            if (routes.has(doc.roads[i].id))
                doc.roads[i] = JSON.parse(JSON.stringify(routes.get(doc.roads[i].id)));
        Object.assign(doc.modes, state.modes);
    };
    // 设置治所不改省份格网；只记录会变化的实体和模式。
    C.snapshotProvinceCities = doc => ({
        provinces: JSON.parse(JSON.stringify(doc.provinces)),
        cities: JSON.parse(JSON.stringify(doc.cities)),
        modes: { ...doc.modes }
    });
    C.restoreProvinceCities = (doc, state) => {
        doc.provinces = JSON.parse(JSON.stringify(state.provinces));
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        Object.assign(doc.modes, state.modes);
    };
    C.snapshotState = (doc, parts) => {
        const s = { parts };
        for (const p of parts) {
            if (p === 'name')
                s.name = doc.name;
            if (p === 'magic') s.magic=structuredClone(doc.baseState?.magic);
            if (p === 'terrain') {
                C.brushWeights(doc);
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
            else if (C.LABELS.includes(p)) {
                s[p] = Int16Array.from(doc.layers[p]);
                if (doc.human)
                    s['h_' + p] = Int16Array.from(doc.human.layers[p]);
            }
            const table = C.TABLE[p] || p;
            if (Array.isArray(doc[table]))
                s['t_' + table] = JSON.parse(JSON.stringify(doc[table]));
        }
        s.modes = Object.assign({}, doc.modes);
        return s;
    };
    C.restoreState = (doc, s) => {
        for (const p of s.parts) {
            if (p === 'name')
                doc.name = s.name;
            if (p === 'magic') {
                if (s.magic) doc.baseState.magic=structuredClone(s.magic);
                else delete doc.baseState.magic;
            }
            if (p === 'terrain') {
                C.brushWeights(doc);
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
            else if (C.LABELS.includes(p)) {
                doc.layers[p].set(s[p]);
                if (doc.human && s['h_' + p])
                    doc.human.layers[p].set(s['h_' + p]);
            }
            const tab = p === 'terrain' ? null : C.TABLE[p] || p;
            if (tab && s['t_' + tab])
                doc[tab] = JSON.parse(JSON.stringify(s['t_' + tab]));
        }
        Object.assign(doc.modes, s.modes);
        if (doc.human && s.parts.includes('terrain'))
            C.syncHumanCoarse(doc);
        else if (doc.human) {
            const layers = s.parts.filter(p => C.LABELS.includes(p));
            if (layers.length)
                C.syncHumanCoarse(doc, layers);
        }
    };
    // ---------- 自然海岸 ----------
    // 在编辑网格建立带符号的岸距，算法介入用原种子的形变噪声决定湾岬。
    // 在原始物理网格定位零线，两岸从同一坡度接入各自的原地形。岸带外返回 NaN。
    C.coastField = doc => G.AtlasCoastField.compute(doc);
    // 海岸噪声版本：2 = 梯度（simplex）噪声，在经度圆柱上取样（东西无缝），湾岬走向任意、没有值噪声沿格网的横平竖直；
    // 再加一层“折痕”给出窄长的溺谷与峡湾。新建底稿用 2；旧底稿（无 coastV）仍用原值噪声，已画好的岸线不会变形。
    C.COAST_V = 2;
    function coastNoise(worldSeed, FW, version) {
        if (version >= 2 && G.Noise)
            return G.AtlasCoastNoise(G.Noise.simplex3, worldSeed, FW);
        const seed = (worldSeed | 0) + 4049;
        const P1 = Math.round(FW * .022), P2 = Math.round(FW * .07), P3 = Math.round(FW * .22), P4 = Math.round(FW * .6);
        return (x, y) => {
            const wx = 9 * fbm(x * .022, y * .022, seed + 1, 2, P1), wy = 9 * fbm(x * .022 + 31.7, y * .022 + 11.3, seed + 2, 2, P1);
            return 6.5 * fbm((x + wx) * .022, (y + wy) * .022, seed + 3, 3, P1) + 3.6 * fbm((x + wx) * .07, (y + wy) * .07, seed + 5, 2, P2) +
                1.3 * fbm(x * .22, y * .22, seed + 4, 2, P3) + .35 * fbm(x * .6, y * .6, seed + 6, 1, P4);
        };
    }
    // The brush repeatedly samples the same native cells as their heights change.
    // Only the seeded offset is reusable; coast strength, material and distance stay live.
    C.brushCoastNoise = (seed, FW, version) => {
        const sample = coastNoise(seed, FW, version), ids = new Int32Array(128 * 128).fill(-1), values = new Float64Array(ids.length);
        return (x, y) => {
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
    C.coastSampler = (doc, FW, amp, field, heightAt, noiseAt = coastNoise(doc.seed, FW, doc.coastV)) => {
        amp = amp == null ? 1 : amp;
        const { W, H, terrain: T } = doc;
        const { sdf: S, hard } = field || C.coastField(doc);
        const k = W / FW;
        const highBankWidth = elevation => 3 * smooth((elevation - 300) / 3600);
        const f = (fx, fy) => {
            let sx = (fx + 0.5) * k - 0.5;
            sx = ((sx % W) + W) % W;
            const sy = clamp((fy + 0.5) * k - 0.5, 0, H - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
            const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            const sd = S[i00] * w00 + S[i01] * w01 + S[i10] * w10 + S[i11] * w11;
            if (sd > 9.5 * amp + 0.6 || sd < -9.5 * amp - 0.6)
                return NaN;
            // 域扭曲 + 多个尺度的起伏（单位：编辑格；值噪声的典型幅度约为系数的三成）：大湾大岬、小湾、碎岸与礁石
            const cw = doc.coastStrength;
            const hardShore = hard[i00] || hard[i01] || hard[i10] || hard[i11] ||
                (cw && (!cw[i00] || !cw[i01] || !cw[i10] || !cw[i11]));
            const localAmp = hardShore ? 0 : amp * C.weightAt(cw, i00, i01, i10, i11, w00, w01, w10, w11);
            let wl = 0, el = 0, ws = 0, es = 0;
            const acc = (i, w) => { const z = heightAt ? heightAt(i) : T[i]; if (T[i] > 0) {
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
    let ocean;
    C.oceanBase = ({ W, H }) => {
        if (!ocean || ocean.fullW !== W * 2 || ocean.fullH !== H * 2) {
            ocean = { T: new Float32Array(W * H).fill(oceanLevel), full: new Float32Array(W * H * 4).fill(oceanLevel), fullW: W * 2, fullH: H * 2 };
        }
        return ocean;
    };
    // An automatic terrain operation bakes a new physical surface. Subsequent
    // brush strokes are displacements relative to these exact Float32 samples.
    const generatedBases = new WeakMap();
    C.generatedBase = doc => {
        const full = doc.generatedElevation;
        if (!full)
            return null;
        let base = generatedBases.get(full);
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
    C.installGeneratedTerrain = (doc, full, lakes) => {
        if (!(full instanceof Float32Array) || full.length !== doc.W * doc.H * 4)
            throw Error('生成的物理高程与底稿尺寸不符');
        if (lakes && (!(lakes instanceof Uint8Array) || lakes.length !== full.length))
            throw Error('湖区与地形尺寸不符');
        doc.generatedLakes = lakes;
        doc.generatedElevation = full;
        doc.terrain.set(C.generatedBase(doc).T);
        delete doc.sculptOrigin;
        delete doc.substrateStrength;
        doc.preciseOutline = doc.preciseHeight = doc.preciseOrigin = doc.fineOutline = null;
        doc.coastStrength.fill(255);
        doc.reliefStrength.fill(255);
    };
    // 新画出来的地貌沿用山脊和丘陵纹理；细节只混入正在重建的海陆交界区域。
    function newSurface(v, strength, x, y, FW, seed) {
        // Keep the signed shore profile intact through zero. Constant-amplitude
        // microrelief followed by a sign clamp produces flat shelves at +/-1 m.
        if (Math.abs(v) <= 25)
            return v;
        strength *= smooth((Math.abs(v) - 25) / 35);
        if (v <= 0)
            return Math.min(-1, v + strength * 25 * fbm(x * 0.12, y * 0.12, seed + 77, 3));
        const near = Math.min(1, v / 60);
        const hills = near * (55 + .06 * v) * fbm(x * .03, y * .03, seed + 75, 3, Math.round(FW * .03));
        const ridge = (30 + .13 * v) * near * (ridged(x * .09, y * .09, seed + 71, 4, Math.round(FW * .09)) * 2 - 1);
        return Math.max(1, v + strength * (hills + ridge + 18 * fbm(x * .3, y * .3, seed + 73, 2)));
    }
    C.fullRaster = doc => C.composite(doc, C.oceanBase(doc));
    // 原版自然岸线在 10.1 个编辑格内取样，预留格心插值范围，并在经度接缝处环绕。
    C.coastReach = 12;
    C.flipMask = (doc, baseline) => {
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
        const reach = C.coastReach, rowMask = new Uint8Array(n), mask = new Float32Array(n);
        const wrap = x => ((x % W) + W) % W;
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
    C.coastSource = (doc, B) => { const P = doc.preciseOutline, T = doc.terrain; if (!P)
        return doc; let terrain = null, any = false; for (let i = 0; i < T.length; i++)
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
