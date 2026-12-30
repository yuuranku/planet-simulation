    function roadKnotSamples(road: any) {
        const { knots, pts } = road;
        if (!knots)
            return Array.from({ length: pts.length / 2 }, (_, i) => 2 * i);
        const offsets: number[] = [0];
        const end = knots.length - 2, last = pts.length - 2;
        if (Math.abs(knots[0] - pts[0]) > roadEpsilon || Math.abs(knots[1] - pts[1]) > roadEpsilon ||
            Math.abs(knots[end] - pts[last]) > roadEpsilon || Math.abs(knots[end + 1] - pts[last + 1]) > roadEpsilon) {
            throw Error('道路曲线与起点或终点不一致');
        }
        let sample = 2;
        for (let i = 2; i < knots.length - 2; i += 2) {
            while (sample < pts.length - 2 && (Math.abs(pts[sample] - knots[i]) > roadEpsilon || Math.abs(pts[sample + 1] - knots[i + 1]) > roadEpsilon))
                sample += 2;
            if (sample >= pts.length - 2)
                throw Error('道路曲线缺少对应的节点');
            offsets.push(sample);
            sample += 2;
        }
        offsets.push(pts.length - 2);
        return offsets;
    }
    CSim.roadMidpoint = (road: any) => {
        const { pts } = road, offsets = roadKnotSamples(road);
        const lengthAt = (i: number) => Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
        let longest = 0, span = 0;
        for (let k = 1; k < offsets.length; k++) {
            let length = 0;
            for (let i = offsets[k - 1] + 2; i <= offsets[k]; i += 2)
                length += lengthAt(i);
            if (length > longest) {
                longest = length;
                span = k;
            }
        }
        if (!longest)
            return null;
        let remaining = longest / 2;
        for (let i = offsets[span - 1] + 2; i <= offsets[span]; i += 2) {
            const length = lengthAt(i);
            if (length && remaining <= length) {
                const t = remaining / length;
                return { segment: i, x: pts[i - 2] + t * (pts[i] - pts[i - 2]), y: pts[i - 1] + t * (pts[i + 1] - pts[i - 1]), t, shift: 0 };
            }
            remaining -= length;
        }
        return null;
    };
    const sameKnot = (a: number[], i: number, b: number[], j: number) => a[i * 2] === b[j * 2] && a[i * 2 + 1] === b[j * 2 + 1];
    // Deform the two adjoining spans of an engine-traced route without replacing
    // the small bends that follow the terrain. The offset tapers to zero with
    // zero slope at the neighbouring handles, leaving all other spans untouched.
    function moveTracedKnot(road: any, next: number[], node: number, height: number, offsets: number[]) {
        const { pts, knots } = road, at = offsets[node];
        const from = offsets[Math.max(0, node - 1)], to = offsets[Math.min(offsets.length - 1, node + 1)];
        const dx = next[2 * node] - knots[2 * node], dy = next[2 * node + 1] - knots[2 * node + 1];
        const result = pts.slice(0, from);
        const bend = (a: number, b: number, rising: boolean) => {
            let length = 0;
            for (let i = a + 2; i <= b; i += 2)
                length += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
            if (!length) {
                result.push(rising ? next[2 * node] : pts[b], rising ? next[2 * node + 1] : pts[b + 1]);
                return;
            }
            const wholeRoad = offsets.length === 2;
            const subdivisions = wholeRoad ? 1 : Math.sqrt(48 * Math.hypot(dx, dy)); // 1/64 cell interpolation error
            let travelled = 0;
            for (let i = a + 2; i <= b; i += 2) {
                const sx = pts[i] - pts[i - 2], sy = pts[i + 1] - pts[i - 1], distance = Math.hypot(sx, sy);
                const count = Math.max(1, Math.ceil(subdivisions * distance / length));
                for (let j = 1; j <= count; j++) {
                    const t = (travelled + distance * j / count) / length, s = wholeRoad ? t : t * t * (3 - 2 * t), weight = rising ? s : 1 - s;
                    if (j === count && i === b)
                        result.push(rising ? next[2 * node] : pts[b], rising ? next[2 * node + 1] : pts[b + 1]);
                    else
                        result.push(pts[i - 2] + sx * j / count + weight * dx, clampSim(pts[i - 1] + sy * j / count + weight * dy, 0, height - .001));
                }
                travelled += distance;
            }
        };
        if (from === at)
            result.push(next[2 * node], next[2 * node + 1]);
        else {
            result.push(pts[from], pts[from + 1]);
            bend(from, at, true);
        }
        bend(at, to, false);
        return result.concat(pts.slice(to + 2));
    }
    CSim.reshapeRoad = (road: any, next: number[], height: number) => {
        const prev = CSim.roadKnots(road), prevN = prev.length / 2, nextN = next.length / 2;
        let prefix = 0, suffix = 0;
        while (prefix < Math.min(prevN, nextN) && sameKnot(prev, prefix, next, prefix))
            prefix++;
        if (prefix === prevN && prefix === nextN)
            return road.pts.slice();
        while (suffix < Math.min(prevN, nextN) - prefix && sameKnot(prev, prevN - 1 - suffix, next, nextN - 1 - suffix))
            suffix++;
        const offsets = road.knots ? roadKnotSamples(road) : null;
        if (offsets && road.src !== 'manual' && road.src != null && prevN === nextN && prefix + suffix === prevN - 1) {
            return moveTracedKnot(road, next, prefix, height, offsets);
        }
        // A knot changes the tangents of its immediate neighbours. Retain all
        // sampled spans beyond those neighbours, including deliberately sharp bends.
        const left = Math.max(0, prefix - 2);
        const prevRight = Math.min(prevN - 1, prevN - suffix + 1), right = Math.min(nextN - 1, nextN - suffix + 1);
        const from = offsets ? offsets[left] : left * 2, to = offsets ? offsets[prevRight] : prevRight * 2;
        return road.pts.slice(0, from).concat(CSim.roadCurve(next, height, left, right), road.pts.slice(to + 2));
    };
    CSim.roadKnotInsert = (road: any, hit: any) => {
        if (!road.knots)
            return hit.segment / 2;
        return roadKnotSamples(road).findIndex((offset: number, knot: number) => knot > 0 && offset >= hit.segment);
    };
    // Inserting a handle, including at a branch junction, splits the existing
    // sampled segment. Dragging a handle is the operation that reshapes the road.
    CSim.insertRoadNode = (road: any, hit: any) => {
        const knots = CSim.roadKnots(road), index = CSim.roadKnotInsert(road, hit), at = index * 2;
        const x = hit.x - hit.shift, y = hit.y;
        for (const i of [at - 2, at]) {
            if (Math.abs(knots[i] - x) <= roadEpsilon && Math.abs(knots[i + 1] - y) <= roadEpsilon)
                return -1;
        }
        road.knots = knots.slice();
        road.knots.splice(at, 0, x, y);
        if (hit.t > 1e-9 && hit.t < 1 - 1e-9) {
            road.pts = road.pts.slice();
            road.pts.splice(hit.segment, 0, x, y);
        }
        return index;
    };
    CSim.roadNodeLocks = (doc: any, road: any) => {
        const knots = CSim.roadKnots(road), last = knots.length / 2 - 1, locked = new Set<number>();
        if (road.a != null)
            locked.add(0);
        if (road.b != null)
            locked.add(last);
        const near = (index: number, x: number, y: number) => {
            if (Math.abs(knots[2 * index + 1] - y) > roadEpsilon)
                return false;
            const dx = knots[2 * index] - x;
            return Math.abs(dx - Math.round(dx / doc.W) * doc.W) <= roadEpsilon;
        };
        const rows = new Map<any, any>();
        for (let i = 0; i <= last; i++) {
            const row = Math.floor(knots[2 * i + 1] / roadEpsilon);
            if (!rows.has(row))
                rows.set(row, []);
            rows.get(row).push(i);
        }
        for (const other of doc.roads) {
            if (other.id === road.id || other.kind !== road.kind)
                continue;
            const coords = CSim.roadKnots(other);
            for (const end of [0, coords.length - 2]) {
                const x = coords[end], y = coords[end + 1], row = Math.floor(y / roadEpsilon);
                for (let j = row - 1; j <= row + 1; j++)
                    for (const i of rows.get(j) || []) {
                        if (near(i, x, y))
                            locked.add(i);
                    }
            }
            for (const end of [0, last]) {
                if (!locked.has(end) && roadProjection(other, knots[2 * end], knots[2 * end + 1], doc.W, roadEpsilon))
                    locked.add(end);
            }
        }
        return locked;
    };
    CSim.roadNodeLocked = (doc: any, road: any, index: number) => CSim.roadNodeLocks(doc, road).has(index);
    // 投影到线段而不是最近顶点；同时考虑东西相接的地图副本。
    const roadBounds = new WeakMap<any, any>();
    CSim.roadIntersects = (road: any, width: number, left: number, right: number, top: number, bottom: number) => {
        const pts = road.pts;
        let box = roadBounds.get(pts);
        if (!box || box.length !== pts.length) {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, maxJump = 0;
            for (let i = 0; i < pts.length; i += 2) {
                const x = pts[i], y = pts[i + 1];
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);
                if (i)
                    maxJump = Math.max(maxJump, Math.abs(x - pts[i - 2]));
            }
            box = { x0, x1, y0, y1, maxJump, length: pts.length };
            roadBounds.set(pts, box);
        }
        if (!box.length || box.y1 < top || box.y0 > bottom)
            return false;
        // 已归一化的跨缝线段可能出现在地图两端，让精确投影或制图路径判断经度。
        if (box.maxJump > width / 2)
            return true;
        const shift = Math.round((left + right - box.x0 - box.x1) / (2 * width)) * width;
        return box.x1 + shift >= left && box.x0 + shift <= right;
    };
    function roadProjection(road: any, x: number, y: number, width: number, limit: number) {
        if (!CSim.roadIntersects(road, width, x - limit, x + limit, y - limit, y + limit))
            return null;
        let best: any = null, bestD = limit;
        for (let k = 2; k < road.pts.length; k += 2) {
            const ax = road.pts[k - 2], ay = road.pts[k - 1], rawBx = road.pts[k], by = road.pts[k + 1];
            if (y < Math.min(ay, by) - limit || y > Math.max(ay, by) + limit)
                continue;
            const dx = width > 0 ? (rawBx - ax) - Math.round((rawBx - ax) / width) * width : (rawBx - ax);
            const bx = ax + dx;
            const shift = width > 0 ? Math.round((x - (ax + bx) / 2) / width) * width : 0;
            if (x < Math.min(ax, bx) + shift - limit || x > Math.max(ax, bx) + shift + limit)
                continue;
            const dy = by - ay, len = dx * dx + dy * dy;
            const t = len ? clampSim(((x - ax - shift) * dx + (y - ay) * dy) / len, 0, 1) : 0;
            const px = ax + shift + dx * t, py = ay + dy * t, distance = Math.hypot(px - x, py - y);
            if (distance <= bestD) {
                bestD = distance;
                best = { roadId: road.id, segment: k, x: px, y: py, distance, t, shift };
            }
        }
        return best;
    }
    CSim.projectRoad = (doc: any, road: any, x: number, y: number, tolerance: number) => roadProjection(road, x, y, doc.W, tolerance);
    CSim.roadSnap = (doc: any, x: number, y: number, kind: any, tolerance: number) => {
        let best: any = null, limit = tolerance;
        for (const road of doc.roads) {
            if (kind != null && (road.kind !== kind || road.needsRebuild))
                continue;
            const hit = roadProjection(road, x, y, doc.W, limit);
            if (hit) {
                best = hit;
                limit = hit.distance;
            }
        }
        return best;
    };
    CSim.addRoadJunction = (doc: any, snap: any) => {
        if (!snap)
            return false;
        const road = doc.roads.find((r: any) => r.id === snap.roadId);
        if (!road || road.needsRebuild)
            return false;
        // 草稿两端可吸附同一路线；重新定位线段，避免前一次插点使索引失效。
        const hit = roadProjection(road, snap.x, snap.y, doc.W, 1e-7);
        if (!hit)
            return false;
        // 手绘支路依赖此道路；以后重算自动路线时应保留它，包括吸附现有端点的情况。
        if (road.src === 'auto')
            road.src = 'edited';
        if (road.knots)
            return CSim.insertRoadNode(road, hit) >= 0;
        if (hit.t <= 1e-9 || hit.t >= 1 - 1e-9)
            return false;
        road.pts = road.pts.slice();
        road.pts.splice(hit.segment, 0, snap.x - hit.shift, snap.y);
        return true;
    };
    CSim.forEachRoadCell = (pts: number[], scale: number, visit: any, wrapW?: number) => {
        for (let i = 2; i < pts.length; i += 2) {
            const ax = pts[i - 2] * scale, ay = pts[i - 1] * scale, rawBx = pts[i] * scale, by = pts[i + 1] * scale;
            const dx = wrapW && wrapW > 0 ? (rawBx - ax) - Math.round((rawBx - ax) / wrapW) * wrapW : (rawBx - ax);
            const bx = ax + dx;
            let x = Math.floor(ax), y = Math.floor(ay);
            const endX = Math.floor(bx), endY = Math.floor(by);
            const dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
            // Walk successive grid crossings, including small provinces along long straight spans.
            visit(x, y);
            let guard = Math.abs(endX - x) + Math.abs(endY - y) + 4;
            while ((x !== endX || y !== endY) && guard-- > 0) {
                const tx = x === endX ? Infinity : (x + (sx > 0 ? 1 : 0) - ax) / dx;
                const ty = y === endY ? Infinity : (y + (sy > 0 ? 1 : 0) - ay) / dy;
                if (tx <= ty)
                    x += sx;
                if (ty <= tx)
                    y += sy;
                visit(x, y);
            }
        }
    };
    // 一条道路途经的国家与省份（与城市、国家、省份的关联）
    CSim.roadInfo = (doc: any, road: any) => {
        const h = CSim.humanView(doc), countries = new Set<number>(), provinces = new Set<number>();
        CSim.forEachRoadCell(road.pts, 2, (x: number, y: number) => {
            const cell = CSim.cellOf(h, x, y);
            if (!h.land[cell])
                return;
            if (h.layers.country[cell] >= 0)
                countries.add(h.layers.country[cell]);
            if (h.layers.province[cell] >= 0)
                provinces.add(h.layers.province[cell]);
        }, h.W);
        return { countries: [...countries], provinces: [...provinces] };
    };
    // 附属表只需保存对象，国界和省界需要同时保存格网。
    CSim.entityEditParts = (layer: string) => {
        if (layer === 'country')
            return ['country', 'province', 'cities'];
        if (layer === 'province')
            return ['province', 'cities'];
        if (layer === 'religion')
            return ['religion', 'countries'];
        if (layer === 'culture')
            return ['culture', 'languages', 'countries'];
        if (layer === 'language') return ['language', 'countries'];
        return [layer];
    };
    function clearMissingEntityLinks(doc: any, layer: string) {
        const ref = CSim.COUNTRY_LINKS.find((r: { layer: string }) => r.layer === layer);
        if (ref) {
            const valid = new Set(doc[CSim.TABLE[layer]].map((e: { id: number }) => e.id));
            for (const country of doc.countries) {
                const previous = country.liegeOverride ?? country.currentLiege;
                if (country[ref.current] != null && !valid.has(country[ref.current])) {
                    country[ref.current] = null;
                }
                if (country[ref.selected] != null && country[ref.selected] !== -1 && !valid.has(country[ref.selected])) {
                    delete country[ref.selected];
                    if (layer === 'country' && CSim.liegeCycle(doc.countries) != null)
                        country[ref.selected] = -1;
                    if (country.src === 'auto') country.src = 'edited';
                    CSim.touch(doc, 'country');
                }
                if (layer === 'country' && previous !== (country.liegeOverride ?? country.currentLiege))
                    CSim.clearSubject(country);
            }
        }
        if (layer === 'culture') {
            const valid = new Set(doc.cultures.map((e: any) => e.id));
            for (const language of doc.languages) {
                if (language.culture == null || valid.has(language.culture))
                    continue;
                language.culture = null;
                if (language.src === 'auto')
                    language.src = 'edited';
                CSim.touch(doc, 'language');
            }
        }
    }
    CSim.removeEntities = (doc: any, layer: string, ids: any) => {
        const h = CSim.humanView(doc), labels = h.layers[layer];
        for (let i = 0; i < labels.length; i++)
            if (ids.has(labels[i]))
                labels[i] = -1;
        doc[CSim.TABLE[layer]] = doc[CSim.TABLE[layer]].filter((e: any) => !ids.has(e.id));
        if (layer === 'country') {
            const removed = new Set(doc.provinces.filter((p: any) => ids.has(p.country)).map((p: any) => p.id));
            if (removed.size) {
                doc.provinces = doc.provinces.filter((p: any) => !removed.has(p.id));
                const provinces = h.layers.province;
                for (let i = 0; i < provinces.length; i++)
                    if (removed.has(provinces[i]))
                        provinces[i] = -1;
                CSim.touch(doc, 'province');
            }
            for (const city of doc.cities)
                if (city.capital && !CSim.cityInfo(doc, city).country) {
                    city.capital = false;
                    CSim.touch(doc, 'cities');
                }
        }
        clearMissingEntityLinks(doc, layer);
        CSim.syncHumanCoarse(doc, layer === 'country' ? ['country', 'province'] : [layer]);
        if (!doc[CSim.TABLE[layer]].length && doc.buildMode !== 'authored') {
            doc.modes[layer] = 'empty';
            if (layer === 'country' && !doc.provinces.length) doc.modes.province = 'empty';
            doc.updated = Date.now();
        } else {
            CSim.touch(doc, layer);
            if (layer === 'country' && !doc.provinces.length && doc.buildMode !== 'authored')
                doc.modes.province = 'empty';
        }
    };
    // ---------- 检查与补全 ----------
    CSim.check = (doc: any) => {
        const out: any[] = [], add = (level: string, text: string, fix?: any, fixLabel?: any, fixLayer?: any) => out.push({ level, text, fix, fixLabel, fixLayer });
        const human = CSim.humanView(doc), fineN = human.land.length;
        let fineLandN = 0;
        for (let i = 0; i < fineN; i++)
            if (human.land[i])
                fineLandN++;
        const authored = doc.buildMode === 'authored';
        if (!authored && (doc.modes.terrain === 'empty' || fineLandN === 0))
            add('error', '还没有陆地：请先绘制或生成世界轮廓。');
        else if (!authored && fineLandN === fineN)
            add('error', '整个世界都是陆地：至少需要一片海洋。');
        else if (!authored && fineLandN / fineN < 0.02)
            add('warn', `陆地只占 ${(fineLandN / fineN * 100).toFixed(1)}%，文明可能很难兴起。`);
        if (fineLandN > 0) {
            const count = (k: string) => { const s = new Map<number, number>(), h = CSim.humanView(doc), L = h.layers[k]; for (let i = 0; i < L.length; i++)
                if (L[i] >= 0 && h.land[i])
                    s.set(L[i], (s.get(L[i]) || 0) + 1); return s; };
            const distribution: any = {};
            for (const k of CSim.LABELS) {
                const tab = doc[CSim.TABLE[k]], cnt = count(k), lost = tab.filter((e: any) => !cnt.get(e.id));
                distribution[k] = cnt;
                if (k === 'language') {
                    let blank = 0;
                    const regions = new Set<number>();
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.culture[i] >= 0 && human.layers.language[i] === -1) {
                            regions.add(human.layers.culture[i]);
                            blank++;
                        }
                    if (blank)
                        add('info', `${regions.size} 个文明内还有 ${blank} 格陆地没有语言。`, null, '补全语言', k);
                    if (doc.modes[k] === 'empty' && !blank)
                        add('info', '画出文明范围后，可以为各文明生成语言。');
                }
                if (doc.modes[k] === 'empty') {
                    if (!authored && k !== 'language')
                        add('info', `${CSim.LAYER_NAME[k]}未设置：${k === 'province' ? '有国家时将为每国自动设省' : '历史模拟会按地理自动生成'}。`);
                    continue;
                }
                if (lost.length)
                    add('warn', `${lost.length} 个${CSim.LAYER_NAME[k]}没有画在地图上：${lost.slice(0, 4).map((e: any) => e.name).join('、')}${lost.length > 4 ? '…' : ''}`, (d: any) => {
                        CSim.removeEntities(d, k, new Set(lost.map((e: any) => e.id)));
                    }, '移除');
                let assigned = 0;
                for (const n of cnt.values())
                    assigned += n;
                let un = fineLandN - assigned;
                if (k === 'province') {
                    un = 0;
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.country[i] >= 0 && human.layers.province[i] < 0)
                            un++;
                    if (un)
                        add('info', `${un} 格国土还没有省份，可一键补全空白。`, null, '补全空白', k);
                }
                else if (k === 'country') {
                    let blank = 0;
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.country[i] === -1)
                            blank++;
                    if (blank && cnt.size)
                        add('info', `已有 ${cnt.size} 个国家拥有领土。另有 ${blank} 格无主陆地，可保留或划入已有国家。`, null, '划入国家', k);
                    else if (blank)
                        add('info', `地图上尚无已归属的国土。${blank} 格陆地可用于建国。`, null, '生成国家', k);
                }
                else if (k !== 'language' && un > fineLandN * 0.01)
                    add('info', `${(un / fineLandN * 100).toFixed(0)}% 的陆地还没有${CSim.LAYER_NAME[k]}，可一键补全空白。`, null, '补全空白', k);
            }
            for (const {layer,label,selected} of CSim.COUNTRY_LINKS) {
                const ids = new Set(doc[CSim.TABLE[layer]].map((e: any)=>e.id));
                const missing = doc.countries.filter((e: any)=> e[selected] != null && e[selected] !== -1 &&
                    (!ids.has(e[selected]) || !distribution[layer].get(e[selected])));
                if (missing.length)
                    add('error', missing.length+' 个国家指定的'+label+'已不存在或没有分布：'+missing.slice(0,4).map((e: any)=>e.name).join('、')+'。请重新选择或先画出范围。');
            }
            const cycle = CSim.liegeCycle(doc.countries);
            if (cycle != null)
                add('error','「'+CSim.entity(doc,'country',cycle).name+'」存在循环宗主关系，请将其中一国改为独立。');
            if (!doc.baseState?.magic?.enabled && doc.countries.some((e: { regimeOverride?: string; institutionOverride?: { base?: string } }) => e.regimeOverride?.startsWith('arcane-') || ['mage', 'guild', 'arcane', 'relief'].includes(e.institutionOverride?.base || '')))
                add('error','有国家选用了魔法政体或魔法制度，请从右侧魔法地貌开启魔法，或调整该国政体。', (d: { countries: { regimeOverride?: string; institutionOverride?: { base?: string } }[] }) => {
                    const plain = G.AdminSys?.plainRegime;
                    for (const e of d.countries) {
                        if (e.regimeOverride?.startsWith('arcane-')) e.regimeOverride = plain ? plain(e.regimeOverride) : 'monarchy';
                        if (['mage', 'guild', 'arcane', 'relief'].includes(e.institutionOverride?.base || '')) delete e.institutionOverride;
                    }
                    CSim.touch(d, 'country');
                }, '转为普通政体');
            // 文明种族与文化专属绑定校验（防止关闭魔法后生成崩溃）
            if (doc.cultures.length) {
                const validSpecies = CSim.cultureSpecies(doc);
                const validSpeciesIds = new Set(validSpecies.map((s: { id: string }) => s.id));
                const badSpecies = doc.cultures.filter((c: { species?: string }) => !c.species || !validSpeciesIds.has(c.species));
                if (badSpecies.length)
                    add('error', `${badSpecies.length} 个文明使用了当前未启用的地表种族：${badSpecies.slice(0, 4).map((c: { name: string }) => c.name).join('、')}。`, validSpecies.length ? (d: { cultures: { species?: string; libraryId?: string; library?: string; src?: string }[] }) => {
                        const fallbackSpecies = CSim.cultureSpecies(d)[0];
                        if (!fallbackSpecies) return;
                        const pool = CSim.cultureLibraries(d, fallbackSpecies.id);
                        for (const c of d.cultures) {
                            if (!c.species || !validSpeciesIds.has(c.species)) {
                                c.species = fallbackSpecies.id;
                                if (pool.length && (!c.libraryId || !pool.some((l: { id: string }) => l.id === c.libraryId))) {
                                    c.libraryId = pool[0].id;
                                    c.library = pool[0].label;
                                }
                                if (c.src === 'auto') c.src = 'edited';
                            }
                        }
                        CSim.touch(d, 'culture');
                    } : null, '改为默认种族');
                const badCultureLib = doc.cultures.filter((c: { species?: string; libraryId?: string; src?: string }) => {
                    if (!c.species || !validSpeciesIds.has(c.species) || !c.libraryId) return false;
                    const pool = CSim.cultureLibraries(doc, c.species, c);
                    return !pool.some((l: { id: string }) => l.id === c.libraryId);
                });
                if (badCultureLib.length)
                    add('error', `${badCultureLib.length} 个文明的文化与所选种族专属绑定冲突：${badCultureLib.slice(0, 4).map((c: { name: string }) => c.name).join('、')}。`, (d: { cultures: { species?: string; libraryId?: string; library?: string; src?: string }[] }) => {
                        for (const c of d.cultures) {
                            const pool = CSim.cultureLibraries(d, c.species, c);
                            if (pool.length && !pool.some((l: { id: string }) => l.id === c.libraryId)) {
                                c.libraryId = pool[0].id;
                                c.library = pool[0].label;
                                if (c.src === 'auto') c.src = 'edited';
                            }
                        }
                        CSim.touch(d, 'culture');
                    }, '自动匹配文化');
            }
            // 改过分布或海岸后，原发源地可能已不在所属区域内；避免推演时悄悄改成自动位置。
            for (const k of ['culture', 'language', 'religion']) {
                const invalid = doc[CSim.TABLE[k]].filter((e: any) => e.origin && (!CSim.humanView(doc).land[CSim.cellOf(CSim.humanView(doc), e.origin[0] * 2, e.origin[1] * 2)] || CSim.humanAt(doc, k, e.origin[0], e.origin[1]) !== e.id));
                if (invalid.length)
                    add('warn', `${invalid.length} 个${CSim.LAYER_NAME[k]}的发源地不在其陆地区域内：${invalid.slice(0, 4).map((e: any) => e.name).join('、')}。请重新指定，或改为自动选择。`, (d: any) => { const ids = new Set(invalid.map((e: any) => e.id)); for (const e of d[CSim.TABLE[k]])
                        if (ids.has(e.id))
                            e.origin = null; CSim.touch(d, k); }, '改为自动');
            }
            // 省份隶属
            let bad = 0;
            const pv = new Map<any, any>(doc.provinces.map((p: any) => [p.id, p])), hh = CSim.humanView(doc);
            for (let i = 0; i < hh.land.length; i++) {
                const p = hh.layers.province[i];
                if (hh.land[i] && p >= 0 && (!pv.get(p) || pv.get(p).country !== hh.layers.country[i]))
                    bad++;
            }
            if (bad)
                add('warn', `${bad} 格省份与所属国家不一致。`, (d: any) => CSim.clipProvinces(d), '按国界修正');
            // 手动指定的治所必须仍位于本省；未指定的省份由推演自动安排。
            const invalidSeats = doc.provinces.filter((p: any) => p.seat != null && !doc.cities.some((c: any) => { if (c.id !== p.seat)
                return false; const info = CSim.cityInfo(doc, c); return info.province && info.province.id === p.id && info.country && info.country.id === p.country; }));
            if (invalidSeats.length)
                add('warn', `${invalidSeats.length} 个省的指定治所已删除或不在省内：${invalidSeats.slice(0, 4).map((p: any) => p.name).join('、')}。请在省份编辑中重新指定省内城市为治所。`);
            // 城市
            const wet = doc.cities.filter((c: any) => !human.land[CSim.cellOf(human, c.x * 2, c.y * 2)]);
            if (wet.length)
                add('warn', `${wet.length} 座城市在水面上：${wet.slice(0, 3).map((c: any) => c.name).join('、')}`, CSim.snapCities, '移到最近的陆地');
            if (!authored && doc.modes.cities === 'empty')
                add('info', '城市未设置：历史模拟会按地理自动选址。');
            if (doc.countries.length && doc.modes.cities !== 'empty') {
                const has = new Set(doc.cities.map((c: any) => CSim.humanAt(doc, 'country', c.x, c.y)));
                const no = doc.countries.filter((k: any) => !has.has(k.id));
                if (no.length)
                    add('warn', `${no.length} 个国家境内没有城市：${no.slice(0, 4).map((k: any) => k.name).join('、')}。可在地图放置城市，或使用城市自动生成。`);
            }
            if (!authored && doc.modes.roads === 'empty')
                add('info', '陆路未设置：历史模拟会按城市与地形自动修路。');
            if (!authored && doc.modes.waterways === 'empty')
                add('info', '水路未设置：历史模拟会自动开辟航线。');
            let junctions = 0, loose = 0;
            for (const road of doc.roads) {
                if (road.a != null && road.b != null) continue;
                // 支路可以接在另一条路的中段，跨经线和坐标精度与画路时一致。
                const meets = (i: number) => doc.roads.some((other: any) => other !== road && other.kind === road.kind &&
                    !other.needsRebuild && roadProjection(other, road.pts[i], road.pts[i + 1], doc.W, roadEpsilon));
                if ((road.a != null || meets(0)) && (road.b != null || meets(road.pts.length - 2)))
                    junctions++;
                else
                    loose++;
            }
            if (junctions)
                add('info', `${junctions} 条线路通过路口接入其他线路。`);
            if (loose)
                add('warn', `${loose} 条线路有端点未接入城市或其他线路。可在「道路」中调整端点，也可保留为尽头路。`);
        }
        return out;
    };
    // Nearest eligible cell on a longitude-wrapped raster. In each row only
    // the same longitude or the endpoints of the neighbouring runs can win.
    CSim.nearestCellFinder = (W: number, H: number, land: any) => {
        const edges: number[][] = Array.from({ length: H }, () => []);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (land[i] && (x === 0 || x === W - 1 || !land[i - 1] || !land[i + 1]))
                    edges[y].push(x);
            }
        return (x: number, qy: number) => {
            const qx = (x % W + W) % W, cx = Math.round(qx) % W;
            let best = -1, distance = Infinity;
            for (let y = 0; y < H; y++) {
                const dy2 = (y - qy) ** 2, row = edges[y];
                if (!row.length || dy2 > distance)
                    continue;
                const consider = (x: number) => {
                    const dx = Math.abs(x - qx), d2 = dy2 + Math.min(dx, W - dx) ** 2;
                    if (d2 < distance) {
                        distance = d2;
                        best = y * W + x;
                    }
                };
                if (land[y * W + cx]) {
                    consider(cx);
                    continue;
                }
                let lo = 0, hi = row.length;
                while (lo < hi) {
                    const mid = (lo + hi) >>> 1;
                    if (row[mid] < qx)
                        lo = mid + 1;
                    else
                        hi = mid;
                }
                consider(row[(lo + row.length - 1) % row.length]);
                consider(row[lo % row.length]);
            }
            return best;
        };
    };
    CSim.snapCities = (doc: any) => {
        const h = CSim.humanView(doc), { W, H, land } = h;
        const wet = doc.cities.filter((c: any) => !land[CSim.cellOf(h, c.x * 2, c.y * 2)]);
        if (!wet.length || !land.some(Boolean))
            return null;
        const wetIds = new Set(wet.map((c: { id: number }) => c.id));
        const affected = new Set<number>();
        for (const p of doc.provinces)
            if (wetIds.has(p.seat) || wetIds.has(p.autoSeat)) affected.add(p.id);
        for (const city of wet) {
            const p0 = CSim.cityAffiliation(doc, city).province;
            if (p0 >= 0) affected.add(p0);
        }
        const snapSeats = () => doc.provinces.filter((p: { id: number }) => affected.has(p.id)).map((p: { id: number; seat: number | null; autoSeat: number | null }) => ({ id: p.id, seat: p.seat, autoSeat: p.autoSeat }));
        const nearest = CSim.nearestCellFinder(W, H, land), before = CSim.snapshotCityMoves(doc, wet);
        before.seats = snapSeats();
        for (const city of wet) {
            const best = nearest(city.x * 2 - .5, city.y * 2 - .5);
            city.x = (best % W + .5) / 2;
            city.y = (Math.floor(best / W) + .5) / 2;
            const p1 = CSim.cityAffiliation(doc, city).province;
            if (p1 >= 0) affected.add(p1);
        }
        // 新迁入省份也纳入治所快照与重算，确保撤销可完整还原。
        before.seats = snapSeats();
        for (const p of doc.provinces) {
            if (!affected.has(p.id)) continue;
            if (p.seat != null && wetIds.has(p.seat)) {
                const c = doc.cities.find((x: { id: number }) => x.id === p.seat);
                const a = c && CSim.cityAffiliation(doc, c);
                if (!a || a.province !== p.id || a.country !== p.country) {
                    p.seat = null;
                    CSim.touch(doc, 'province');
                }
            }
            if (p.autoSeat != null && wetIds.has(p.autoSeat)) {
                const c = doc.cities.find((x: { id: number }) => x.id === p.autoSeat);
                const a = c && CSim.cityAffiliation(doc, c);
                if (!a || a.province !== p.id || a.country !== p.country) p.autoSeat = null;
            }
        }
        CSim.finishCityMoves(doc, wet);
        if (affected.size && doc._seatScores)
            CSim.ensureProvinceSeats(doc, affected);
        const after = CSim.snapshotCityMoves(doc, wet);
        after.seats = snapSeats();
        return { type: 'cityMove', before, after };
    };
    // ---------- 存储：底稿 ↔ 二进制包（JSON 头 + 类型化数组） ----------
    const maxDraftBytesSim = 256 * 1024 * 1024;
    CSim.pack = (doc: any, currentElevation?: Float32Array, currentLakes?: Uint8Array) => {
        CSim.brushWeights(doc);
        const arrays: any = [['terrain', doc.terrain], ['coastStrength', doc.coastStrength], ['reliefStrength', doc.reliefStrength]].concat(CSim.LABELS.map((k: string) => ['L_' + k, doc.layers[k]]));
        validateGeoSim(doc);
        if (doc.geoEditMeta) {
            for (const key of geoKeysSim) arrays.push([key, doc[key]]);
        }
        if (currentElevation) {
            arrays.push(['currentElevation', currentElevation]);
            const lakes = currentLakes || (currentElevation === doc.currentElevation && doc.currentLakes) || (doc.generatedLakes && CSim.outlineLakes(doc, currentElevation));
            if (lakes)
                arrays.push(['currentLakes', lakes]);
        }
        else if (doc.generatedElevation) {
            arrays.push(['generatedElevation', doc.generatedElevation]);
            if (doc.generatedLakes)
                arrays.push(['generatedLakes', doc.generatedLakes]);
        }
        const hasSculpt = !!(doc.sculptOrigin && doc.sculptOrigin.some((v: number) => v !== 0));
        if (hasSculpt)
            arrays.push(['sculptOrigin', doc.sculptOrigin]);
        if (hasSculpt && doc.substrateStrength)
            arrays.push(['substrateStrength', doc.substrateStrength]);
        if (doc.preciseOutline)
            arrays.push(['preciseOutline', doc.preciseOutline]);
        if (doc.preciseHeight)
            arrays.push(['preciseHeight', doc.preciseHeight]);
        if (doc.preciseOrigin)
            arrays.push(['preciseOrigin', doc.preciseOrigin]);
        if (doc.fineOutline && doc.fineOutline.some((v: any) => v))
            arrays.push(['fineOutline', doc.fineOutline]);
        if (doc.human) {
            arrays.push(['humanLand', doc.human.land]);
            for (const k of CSim.LABELS)
                arrays.push(['H_' + k, doc.human.layers[k]]);
        }
        const meta: Record<string, unknown> = {};
        for (const k of Object.keys(doc))
            if (!Object.hasOwn(geoColumnsSim, k) && k !== 'generatedLakes' && k !== 'currentLakes' && k !== 'generatedElevation' && k !== 'currentElevation' && k !== 'sculptOrigin' && k !== 'substrateStrength' && k !== 'terrain' && k !== 'coastStrength' && k !== 'reliefStrength' && k !== 'preciseOutline' && k !== 'preciseHeight' && k !== 'preciseOrigin' && k !== 'fineOutline' && k !== 'layers' && k !== 'human' && k[0] !== '_')
                meta[k] = doc[k];
        const head: any = { magic: 'planet-creation', version: CSim.VERSION, meta, arrays: [] };
        let off = 0;
        for (const [name, a] of arrays) {
            head.arrays.push({ name, type: a.constructor.name, off, len: a.length });
            off += a.byteLength;
            off = (off + 7) & ~7;
        }
        const hj = new TextEncoder().encode(JSON.stringify(head)), hl = (hj.length + 15) & ~7;
        if (hl + off > maxDraftBytesSim) throw Error('创作底稿超过 256 MiB');
        const buf = new Uint8Array(hl + off), dv = new DataView(buf.buffer);
        dv.setUint32(0, 0x50464331);
        dv.setUint32(4, hj.length);
        buf.set(hj, 8);
        for (const [name, a] of arrays) {
            const e = head.arrays.find((x: { name: string }) => x.name === name);
            buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), hl + e.off);
        }
        return buf;
    };
    // 本机草稿和世界包共用一条读取路径，gzip 内层按流量计数，不能信任尾部声明。
    CSim.unpackAsset = async (blob: Blob, metadataOnly = false) => {
        const unpack = (bytes: ArrayBuffer) => {
            const doc = CSim.unpack(bytes, metadataOnly);
            return metadataOnly ? doc : CSim.validate(doc);
        };
        const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        if (blob.size > maxDraftBytesSim) throw Error('创作底稿超过 256 MiB');
        if (magic[0] !== 31 || magic[1] !== 139)
            return unpack(await blob.arrayBuffer());
        const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
        const chunks: BlobPart[] = [];
        let length = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > maxDraftBytesSim) {
                await reader.cancel();
                throw Error('创作底稿解压超过 256 MiB');
            }
            chunks.push(value);
        }
        return unpack(await new Blob(chunks).arrayBuffer());
    };
    function validGridSim(doc: { W: number; H: number }) {
        return doc && Number.isInteger(doc.W) && Number.isInteger(doc.H) && doc.W === doc.H * 2 && doc.W >= 64 && doc.W <= 2048;
    }
    CSim.unpack = (bytes: Uint8Array | ArrayBuffer, metadataOnly = false) => {
        const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        if (buf.length < 8 || buf.length > maxDraftBytesSim || dv.getUint32(0) !== 0x50464331)
            throw new Error('不是世界创作底稿文件');
        const hl0 = dv.getUint32(4);
        if (hl0 > buf.length - 8) throw Error('创作底稿文件头不完整');
        const head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + hl0))), hl = (hl0 + 15) & ~7;
        if (head?.magic !== 'planet-creation' || head.version !== CSim.VERSION ||
            !validGridSim(head.meta) || !Array.isArray(head.arrays) || head.arrays.length > 64 ||
            Object.hasOwn(head.meta, '__proto__') || geoKeysSim.some(k => Object.hasOwn(head.meta, k)))
            throw new Error('创作底稿版本无效');
        if (metadataOnly) return head.meta;
        const doc = Object.assign({}, head.meta, { layers: {} }), T: any = { Float32Array, Int16Array, Int32Array, Int8Array, Uint8Array, Uint16Array };
        const loaded = new Set<string>();
        let end = 0;
        for (const e of head.arrays) {
            if (!e || typeof e.name !== 'string' || typeof e.type !== 'string' ||
                !Object.hasOwn(T, e.type) || !Number.isSafeInteger(e.off) || !Number.isSafeInteger(e.len) ||
                e.off < end || e.off % 8 || e.len < 0 || loaded.has(e.name)) throw Error('创作底稿数组布局无效');
            loaded.add(e.name);
            const Ty: typeof Int32Array | typeof Float32Array | typeof Uint8Array | typeof Int8Array | typeof Uint16Array | typeof Int16Array = T[e.type];
            end = e.off + e.len * Ty.BYTES_PER_ELEMENT;
            if (end > buf.length - hl) throw Error('创作底稿数据不完整');
            const geo = Object.hasOwn(geoColumnsSim, e.name);
            if (geo) {
                const col = e.name as keyof typeof geoColumnsSim;
                const n = doc.W * doc.H * 4;
                const limit = col === 'geoWadiAnchors' ? 65536 : col === 'geoWadiMode' ? 32768 :
                    col.startsWith('geoOre') ? Math.min(12 * n, 262144) : n;
                if (!doc.geoEditMeta || Ty !== geoColumnsSim[col] || e.len > limit) throw Error('地理底稿列格式或长度无效');
            }
            const src = buf.subarray(hl + e.off, hl + end);
            if (src.byteLength !== e.len * Ty.BYTES_PER_ELEMENT)
                throw new Error('创作底稿数据不完整');
            const a = new Ty(e.len);
            new Uint8Array(a.buffer).set(src);
            if (geo || e.name === 'generatedLakes' || e.name === 'currentLakes' || e.name === 'generatedElevation' || e.name === 'currentElevation' || e.name === 'sculptOrigin' || e.name === 'substrateStrength' || e.name === 'terrain' || e.name === 'coastStrength' || e.name === 'reliefStrength' || e.name === 'preciseOutline' || e.name === 'preciseHeight' || e.name === 'preciseOrigin' || e.name === 'fineOutline')
                doc[e.name] = a;
            else if (e.name === 'humanLand' || e.name.startsWith('H_') && CSim.LABELS.includes(e.name.slice(2))) {
                const h = doc.human || (doc.human = { W: doc.W * 2, H: doc.H * 2, layers: {} });
                if (e.name === 'humanLand')
                    h.land = a;
                else
                    h.layers[e.name.slice(2)] = a;
            }
            else if (e.name.startsWith('L_') && CSim.LABELS.includes(e.name.slice(2)))
                doc.layers[e.name.slice(2)] = a;
            else throw Error('创作底稿包含未登记的二进制列');
        }
        validateGeoSim(doc);
        CSim.brushWeights(doc);
        for (const k of CSim.LABELS)
            if (!doc.layers[k])
                doc.layers[k] = new Int16Array(doc.W * doc.H).fill(-1);
        for (const k of ['countries', 'provinces', 'cultures', 'languages', 'religions', 'cities', 'roads', 'rivers'])
            if (!Array.isArray(doc[k]))
                doc[k] = [];
        return doc;
    };
    CSim.validate = (doc: any) => {
        if (!validGridSim(doc))
            throw new Error('创作底稿网格无效');
        validateGeoSim(doc);
        const N = doc.W * doc.H;
        if (!(doc.terrain instanceof Float32Array) || doc.terrain.length !== N)
            throw new Error('创作底稿地形数据无效');
        for (const [lakes, elev] of [[doc.generatedLakes, doc.generatedElevation], [doc.currentLakes, doc.currentElevation]])
            if (lakes && (!elev || !(lakes instanceof Uint8Array) || lakes.length !== N * 4 || lakes.some((v: any) => v > 1)))
                throw Error('地形与湖泊掩膜不一致');
        if (doc.generatedElevation && (!(doc.generatedElevation instanceof Float32Array) || doc.generatedElevation.length !== N * 4 || doc.generatedElevation.some((v: number) => !Number.isFinite(v))))
            throw Error('自动地形物理高程无效');
        if (doc.substrateStrength && (!(doc.substrateStrength instanceof Uint8Array) || doc.substrateStrength.length !== N))
            throw new Error('地形基底纹理数据无效');
        if (doc.sculptOrigin && (!(doc.sculptOrigin instanceof Float32Array) || doc.sculptOrigin.length !== N || doc.sculptOrigin.some((v: number) => !Number.isFinite(v))))
            throw new Error('新地形的塑形基准数据无效');
        if (doc.currentElevation && (!(doc.currentElevation instanceof Float32Array) || doc.currentElevation.length !== N * 4 || doc.currentElevation.some((v: number) => !Number.isFinite(v))))
            throw new Error('当前世界的完整高程数据无效');
        if (doc.preciseOutline && (!(doc.preciseOutline instanceof Uint8Array) || doc.preciseOutline.length !== N || doc.preciseOutline.some((v: any) => v > 3)))
            throw new Error('精细海陆数据无效');
        if (doc.fineOutline && (!(doc.fineOutline instanceof Int8Array) || doc.fineOutline.length !== N * 4))
            throw new Error('细笔海陆数据无效');
        if (doc.preciseHeight && (!(doc.preciseHeight instanceof Float32Array) || doc.preciseHeight.length !== N))
            throw new Error('精细海陆基准高度无效');
        if (doc.preciseOrigin && (!(doc.preciseOrigin instanceof Float32Array) || doc.preciseOrigin.length !== N))
            throw new Error('精细海陆原始高度无效');
        for (const k of CSim.LABELS)
            if (!(doc.layers[k] instanceof Int16Array) || doc.layers[k].length !== N)
                throw new Error('创作底稿' + CSim.LAYER_NAME[k] + '图层无效');
        if (doc.human) {
            const h = doc.human, n = N * 4;
            if (h.W !== doc.W * 2 || h.H !== doc.H * 2 || !(h.land instanceof Uint8Array) || h.land.length !== n)
                throw new Error('人文陆地掩膜无效');
            for (const k of CSim.LABELS)
                if (!(h.layers[k] instanceof Int16Array) || h.layers[k].length !== n)
                    throw new Error('人文' + CSim.LAYER_NAME[k] + '图层无效');
        }
        for (const language of doc.languages)
            if (language.culture != null && !CSim.entity(doc, 'culture', language.culture))
                throw new Error('语言关联的文明不存在');
        for (const c of doc.countries) {
            if (c.vassalKindOverride != null && !CSim.SUBJECT_KINDS.includes(c.vassalKindOverride))
                throw new Error('附庸类型无效，请重新选择');
            if (c.electorOverride != null && typeof c.electorOverride !== 'boolean')
                throw new Error('选侯设置无效，请重新选择');
        }
        if (doc.rivers !== undefined && G.Config?.validateRivers)
            doc.rivers = G.Config.validateRivers(doc.rivers);
        if (doc.rivers && G.Hydro)
            doc.rivers = G.Hydro.uniqueRiverEdits(doc.rivers);
        const maxAbsX = Math.max(1024, doc.W * 4);
        const validCoords = (pts: any) => Array.isArray(pts) && pts.length >= 4 && pts.length % 2 === 0 &&
            pts.every((v: any, i: number) => Number.isFinite(v) && (i % 2 ? v >= 0 && v < doc.H : Math.abs(v) <= maxAbsX && Number.isSafeInteger(Math.floor(v * 2))));
        for (const road of doc.roads) {
            if (!validCoords(road.pts))
                throw new Error('路线坐标无效');
            if (road.knots == null)
                continue;
            if (!validCoords(road.knots))
                throw new Error('路线节点坐标无效');
            roadKnotSamples(road);
        }
        return doc;
    };
    // 交给推演引擎的人文输入：只带“已设置”的图层（未设置的由引擎自动生成）；数据是底稿的副本
    CSim.retainedLayers = (doc: any, set: any) => {
        const keep = new Set(CSim.LABELS.filter(set));
        if (keep.has('province')) keep.add('country');
        if (keep.has('country'))
            for (const {layer,selected} of CSim.COUNTRY_LINKS)
                if (doc.countries.some((e: any)=>Number.isInteger(e[selected]) && e[selected]>=0)) keep.add(layer);
        if (keep.has('language') && doc.languages.some((l: any)=>l.culture!=null)) keep.add('culture');
        return keep;
    };
    CSim.engineInput = (doc: any, opt: any = {}) => {
        // 地形发生变化时，旧世界自动导入的人文数据是派生结果，必须重新推演；玩家亲自设置的图层仍作为约束。
        const set = (k: string) => opt.selected ? opt.selected.has(k) : opt.current || (doc.modes[k] && doc.modes[k] !== 'empty' && !(opt.recomputeAutoHuman && doc.modes[k] === 'auto'));
        const out: any = { version: CSim.VERSION, W: doc.W, H: doc.H, seed: doc.seed, modes: Object.assign({}, doc.modes), layers: {} };
        Object.assign(out, geoInputSim(doc));
        // 手绘河流（全图比例坐标）：随“当前地图”一起交给推演，水系按它重算
        if (opt.current)
            out.riverEdits = JSON.parse(JSON.stringify(doc.rivers || []));
        if (opt.current) {
            if (doc.currentLakes)
                out.outlineLakes = doc.currentLakes;
            else if (doc.generatedLakes)
                out.outlineLakes = CSim.outlineLakes(doc, CSim.fullRaster(doc).elev);
        }
        if (doc.buildMode === 'authored') {
            out.buildMode = 'authored';
            out.name = doc.name;
        }
        if (doc.human)
            out.human = { W: doc.human.W, H: doc.human.H, land: Uint8Array.from(doc.human.land), layers: {} };
        for (const k of CSim.retainedLayers(doc,set)) {
            out.layers[k] = Int16Array.from(doc.layers[k]);
            if (out.human) out.human.layers[k] = Int16Array.from(doc.human.layers[k]);
            out[CSim.TABLE[k]] = structuredClone(doc[CSim.TABLE[k]]);
        }
        const land = doc.roads.filter((r: any) => r.kind === 'land'), water = doc.roads.filter((r: any) => r.kind === 'water');
        if (set('cities'))
            out.cities = structuredClone(doc.cities);
        else {
            const ids = new Set<any>();
            if (set('province'))
                for (const p of doc.provinces) {
                    const id = p.seat ?? p.autoSeat;
                    if (id != null)
                        ids.add(id);
                }
            for (const r of doc.roads)
                if (set(r.kind === 'land' ? 'roads' : 'waterways')) {
                    if (r.a != null)
                        ids.add(r.a);
                    if (r.b != null)
                        ids.add(r.b);
                }
            if (ids.size)
                out.cityAnchors = structuredClone(doc.cities.filter((c: any) => ids.has(c.id)));
        }
        if (set('roads'))
            out.roads = JSON.parse(JSON.stringify(land));
        if (set('waterways'))
            out.waterways = JSON.parse(JSON.stringify(water));
        return out;
    };
