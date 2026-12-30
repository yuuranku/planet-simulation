/* 人文编辑预览：完整分辨率标签与地图渲染共用边界链；公开坐标均为创作底稿坐标。 */
interface CreationHumanPreviewScope {
    Creation: any;
    Edges: any;
    CreationHumanPreview: any;
    [key: string]: any;
}

(function (G: CreationHumanPreviewScope) {
    'use strict';
    const POL_PROVINCE = 1000000, POL_COUNTRY = 2000000;
    const PEOPLE = new Set(['culture', 'language', 'religion']);
    const wrap = (x: number, w: number): number => ((x % w) + w) % w;
    const weights = (t: any, out: any) => { const u = 1 - t; out[0] = u * u * u / 6; out[1] = (3 * t * t * t - 6 * t * t + 4) / 6; out[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; out[3] = t * t * t / 6; };
    const colorKey = (e: any) => e && e.color ? e.color.join(',') : '';
    // 弱引用绑定底稿；只保留最近两个图层及每层最近 16 个选区，避免长期持有整幅细图的多份索引。
    const caches = new WeakMap(), MAX_LAYERS = 2, MAX_SELECTIONS = 16;
    const append = (path: any, cs: any, k: any) => {
        if (!path || cs.off[k + 1] - cs.off[k] < 4)
            return;
        const p = cs.pts, end = cs.off[k + 1];
        let i = cs.off[k];
        path.moveTo(p[i] / 2, p[i + 1] / 2);
        for (i += 2; i < end; i += 2)
            path.lineTo(p[i] / 2, p[i + 1] / 2);
    };
    // A changed chain is resampled along its entire length, even outside the brush.
    // Include its old and new positions so the cached raster always matches a full draw.
    function rasterUpdates(W: any, H: any, indices: any, oldCurves: any, groups: any) {
        const size = 16, columns = Math.ceil(W / size), tiles = new Set();
        function mark(x: any, y: any) {
            for (const yy of [y - 2, y + 2])
                for (const xx of [x - 2, x + 2]) {
                    const row = Math.floor(Math.max(0, Math.min(H - 1, yy)) / size);
                    tiles.add(row * columns + Math.floor(wrap(xx, W) / size));
                    // The last tile can be narrower than the sampling halo at the longitude seam.
                    if (xx < 0 || xx >= W)
                        tiles.add(row * columns + columns - 1);
                }
        }
        function markCurve(curve: any) {
            for (let i = 0; i < curve.pts.length; i += 2)
                mark(Math.floor(curve.pts[i]), Math.floor(curve.pts[i + 1]));
        }
        for (const i of indices)
            mark(i % W, Math.floor(i / W));
        for (const [key, curve] of oldCurves)
            if (groups.get(key)?.C !== curve)
                markCurve(curve);
        for (const [key, group] of groups)
            if (oldCurves.get(key) !== group.C)
                markCurve(group.C);
        return Array.from(tiles, (tile: any) => {
            const x = (tile % columns) * size, y = Math.floor(tile / columns) * size;
            return [x, y, Math.min(W, x + size), Math.min(H, y + size)];
        });
    }
    function buildGeometry(doc: any, layer: any, baseDoc: any, previous: any, edits: any, cacheEdges = false, rebuiltTerrain = false): any {
        const C = G.Creation, E = G.Edges, h = doc.human;
        if (!C || !E || !h || h.W !== doc.W * 2 || h.H !== doc.H * 2 || !C.TABLE[layer])
            throw new Error('人文预览图层或尺寸无效');
        const W = h.W, H = h.H, N = W * H, political = layer === 'country' || layer === 'province';
        if (!political && !PEOPLE.has(layer))
            throw new Error('不支持的人文预览图层');
        const provinceOwner = new Map(doc.provinces.map((p: any) => [p.id, p.country]));
        const mapId = (m: any) => {
            if (!political)
                return m;
            if (m >= POL_COUNTRY)
                return layer === 'country' ? m - POL_COUNTRY : -1;
            if (m >= POL_PROVINCE)
                return layer === 'country' ? (provinceOwner.get(m - POL_PROVINCE) ?? -1) : m - POL_PROVINCE;
            return m;
        };
        const countryOf = (m: any) => m >= POL_COUNTRY ? m - POL_COUNTRY : m >= POL_PROVINCE ? (provinceOwner.get(m - POL_PROVINCE) ?? -1) : m;
        const M = previous ? previous.M : new Int32Array(N), labelsField = h.layers[layer];
        const setCell = (i: any) => {
            if (!h.land[i]) {
                M[i] = -2;
                return;
            }
            if (!political) {
                M[i] = labelsField[i] >= 0 ? labelsField[i] : -1;
                return;
            }
            const country = h.layers.country[i], province = h.layers.province[i];
            M[i] = country === -4 ? -4 : country < 0 ? -1 : province >= 0 && provinceOwner.get(province) === country ? POL_PROVINCE + province : POL_COUNTRY + country;
        };
        if (previous)
            for (const i of edits.indices)
                setCell(i);
        else
            for (let i = 0; i < N; i++)
                setCell(i);
        const edgeCache = previous ? previous.edgeCache : cacheEdges ? E.cache(M, W, H, (a: any, b: any) => a !== -2 && b !== -2) : null;
        const oldCurves = previous && !baseDoc && new Map(Array.from(edgeCache.groups, ([key, group]) => [key, group.C]));
        const chains = previous ? E.update(edgeCache, edits.indices) : edgeCache ? edgeCache.C : E.chains(M, W, H, (a: any, b: any) => a !== -2 && b !== -2);
        const rasterRects = oldCurves ? rasterUpdates(W, H, edits.indices, oldCurves, edgeCache.groups) : null;
        const idx = edgeCache ? (previous ? previous.idx : E.indexCache(edgeCache)) : E.index(chains, W, H), paths = [];
        const countryPath = political ? new Path2D() : null;
        const frontierPath = political ? new Path2D() : null;
        const provincePath = political ? new Path2D() : null;
        const peoplePath = !political ? new Path2D() : null;
        const selectionChains = new Map();
        const addSelection = (id: any, k: any) => { if (id < 0)
            return; let list = selectionChains.get(id); if (!list)
            selectionChains.set(id, list = []); list.push(k); };
        const oldCountry = baseDoc?.human?.layers.country;
        let softIds = layer === 'country' && oldCountry ? null : previous?.softIds;
        if (!softIds) {
            const affected = new Set();
            if (oldCountry && oldCountry.length === N)
                for (let i = 0; i < N; i++)
                    if (oldCountry[i] !== h.layers.country[i]) {
                        affected.add(oldCountry[i]);
                        affected.add(h.layers.country[i]);
                    }
            softIds = new Set(doc.countries.filter((c: any) => c.gradKm > 0 && !affected.has(c.id)).map((c: any) => c.id));
        }
        for (let k = 0; k < chains.A.length; k++) {
            const selectedA = mapId(chains.A[k]), selectedB = mapId(chains.B[k]);
            if (chains.A[k] !== -4 && chains.B[k] !== -4 && selectedA !== selectedB) {
                addSelection(selectedA, k);
                addSelection(selectedB, k);
            }
            if (!political) {
                append(peoplePath, chains, k);
                continue;
            }
            const a = chains.A[k], b = chains.B[k], ca = countryOf(a), cb = countryOf(b);
            if (a === -4 || b === -4)
                continue;
            if (ca !== cb && (ca >= 0 || cb >= 0)) {
                const soft = ca >= 0 && cb >= 0 ? softIds.has(ca) && softIds.has(cb) : softIds.has(ca) || softIds.has(cb);
                append(soft ? frontierPath : countryPath, chains, k);
            }
            else if (provincePath && ca >= 0 && a !== b)
                append(provincePath, chains, k);
        }
        if (countryPath)
            paths.push({ kind: 'country', path: countryPath });
        if (provincePath)
            paths.push({ kind: 'province', path: provincePath });
        if (peoplePath)
            paths.push({ kind: 'people', path: peoplePath });
        // 选区只复用陆上界链：海岸由地图自身的连续海岸线绘制，不再描出细格台阶。
        const selections = new Map();
        function selection(sel: any) {
            if (selections.has(sel)) {
                const p = selections.get(sel);
                selections.delete(sel);
                selections.set(sel, p);
                return p;
            }
            const path = new Path2D();
            if (sel != null && sel >= 0)
                for (const k of selectionChains.get(sel) || [])
                    append(path, chains, k);
            selections.set(sel, path);
            if (selections.size > MAX_SELECTIONS)
                selections.delete(selections.keys().next().value);
            return path;
        }
        // 最近曲线与核心渲染器一致；远离曲线时按 4×4 B 样条权重取多数标签。
        const ids = new Int32Array(16), ws = new Float64Array(16), wx = new Float64Array(4), wy = new Float64Array(4);
        const display = previous?.display || new Int32Array(N);
        const solid = previous?.solid || new Uint8Array(N);
        if (previous)
            for (const i of edits.indices) {
                display[i] = mapId(M[i]);
                const x = i % W, y = Math.floor(i / W);
                for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 1); yy++)
                    for (let xx = x - 2; xx <= x + 1; xx++)
                        solid[yy * W + wrap(xx, W)] = 0;
            }
        else
            for (let i = 0; i < N; i++)
                display[i] = mapId(M[i]);
        function sample(x: any, y: any) {
            if (!Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y >= doc.H)
                return -2;
            const gx = wrap(x * 2, W), gy = y * 2, fx = gx - .5, fy = Math.min(H - 1.001, Math.max(0, gy - .5));
            const x0 = Math.floor(fx), y0 = Math.floor(fy), cell = y0 * W + wrap(x0, W);
            if (solid[cell] === 1)
                return display[cell];
            weights(fx - x0, wx);
            weights(fy - y0, wy);
            let uniform = true;
            for (let j = 0; j < 4; j++)
                for (let k = 0; k < 4; k++) {
                    const n = j * 4 + k, yy = Math.min(H - 1, Math.max(0, y0 - 1 + j)), xx = wrap(x0 - 1 + k, W);
                    ids[n] = display[yy * W + xx];
                    ws[n] = wy[j] * wx[k];
                    if (ids[n] !== display[cell])
                        uniform = false;
                }
            if (uniform) {
                solid[cell] = 1;
                return display[cell];
            }
            const side = E.side(idx, gx, gy, 1);
            if (side !== undefined) {
                const id = mapId(side);
                for (let n = 0; n < 16; n++)
                    if (ids[n] === id)
                        return id;
            }
            let best = -2, score = -1;
            for (let n = 0; n < 16; n++) {
                const id = ids[n];
                if (id === -2 || id === best)
                    continue;
                let weight = 0;
                for (let m = 0; m < 16; m++)
                    if (ids[m] === id)
                        weight += ws[m];
                if (weight > score) {
                    score = weight;
                    best = id;
                }
            }
            return best;
        }
        const colors = new Map(doc[C.TABLE[layer]].map((e: any) => [e.id, e.color]));
        const bh = baseDoc && baseDoc.human, comparable = bh && bh.W === W && bh.H === H && bh.land && bh.layers && bh.layers[layer];
        let delta: any = null, raw: any = null, rawCount = 0, hasChanges = !comparable;
        if (comparable) {
            const oldEntities = new Map((baseDoc[C.TABLE[layer]] || []).map((e: any) => [e.id, e]));
            const changedColors = new Set();
            for (const e of doc[C.TABLE[layer]])
                if (colorKey(e) !== colorKey(oldEntities.get(e.id)))
                    changedColors.add(e.id);
            for (const [id, e] of oldEntities)
                if (!colors.has(id) && colorKey(e))
                    changedColors.add(id);
            raw = previous ? previous.raw : new Uint8Array(N);
            rawCount = previous ? previous.rawCount : 0;
            const markRaw = (i: any) => {
                const a = h.land[i] ? h.layers[layer][i] : -2;
                const b = bh.land[i] ? bh.layers[layer][i] : rebuiltTerrain ? -1 : -2;
                const comparableCell = h.land[i] || !rebuiltTerrain;
                const next = +(comparableCell && (a !== b || changedColors.has(a) || changedColors.has(b) || (layer === 'province' && h.land[i] && bh.land[i] && h.layers.country[i] !== bh.layers.country[i])));
                rawCount += next - raw[i];
                raw[i] = next;
            };
            if (previous)
                for (const i of edits.indices)
                    markRaw(i);
            else
                for (let i = 0; i < N; i++)
                    markRaw(i);
            hasChanges = rawCount > 0;
            if (previous) {
                delta = previous.delta;
                if (hasChanges && !delta)
                    delta = new Uint8Array(N);
                if (delta) {
                    const dirty: any = new Set();
                    for (const i of edits.indices) {
                        const x = i % W, y = Math.floor(i / W);
                        for (let dy = -2; dy <= 2; dy++)
                            for (let dx = -2; dx <= 2; dx++)
                                if (y + dy >= 0 && y + dy < H)
                                    dirty.add((y + dy) * W + wrap(x + dx, W));
                    }
                    for (const i of dirty) {
                        const x = i % W, y = Math.floor(i / W);
                        let found = 0;
                        for (let dy = -2; dy <= 2 && !found; dy++)
                            for (let dx = -2; dx <= 2; dx++)
                                if (y + dy >= 0 && y + dy < H && raw[(y + dy) * W + wrap(x + dx, W)]) {
                                    found = 1;
                                    break;
                                }
                        delta[i] = found;
                    }
                }
            }
            else if (hasChanges) {
                const horizontal = new Uint8Array(N);
                delta = new Uint8Array(N);
                // 两格边距覆盖平滑边缘，并在经度接缝处环绕。
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++)
                        for (let dx = -2; dx <= 2; dx++)
                            if (raw[y * W + wrap(x + dx, W)]) {
                                horizontal[y * W + x] = 1;
                                break;
                            }
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++)
                        for (let dy = -2; dy <= 2; dy++)
                            if (y + dy >= 0 && y + dy < H && horizontal[(y + dy) * W + x]) {
                                delta[y * W + x] = 1;
                                break;
                            }
            }
        }
        function changed(x: any, y: any) {
            if (!Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y >= doc.H)
                return false;
            if (!hasChanges)
                return false;
            if (!delta)
                return true;
            return !!delta[Math.floor(y * 2) * W + wrap(Math.floor(x * 2), W)];
        }
        // 质心按经度周期计算；锚点从实体实际细格中选取，避免落在海上或另一实体。
        const kinds = layer === 'province' ? ['country', 'province'] : [layer], stats = new Map();
        const cos = new Float64Array(W), sin = new Float64Array(W);
        for (let x = 0; x < W; x++) {
            const angle = (x + .5) * 2 * Math.PI / W;
            cos[x] = Math.cos(angle);
            sin[x] = Math.sin(angle);
        }
        for (const kind of kinds) {
            if (previous && layer === 'province' && kind === 'country') {
                stats.set(kind, previous.stats.get(kind));
                continue;
            }
            const L = h.layers[kind], groups = previous ? new Map(previous.stats.get(kind)) : new Map(), targets = previous ? edits.ids : null;
            stats.set(kind, groups);
            let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
            if (targets) {
                x0 = W;
                x1 = -1;
                y0 = H;
                y1 = -1;
                const include = (a: any, b: any, c: any, d: any) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c); y1 = Math.max(y1, d); };
                for (const id of targets) {
                    const g = groups.get(id);
                    if (g)
                        include(g.minx, g.maxx, g.miny, g.maxy);
                }
                for (const i of edits.indices) {
                    const x = i % W, y = Math.floor(i / W);
                    include(x, x, y, y);
                }
            }
            if (targets)
                for (const id of targets)
                    groups.delete(id);
            for (let y = y0; y <= y1; y++)
                for (let x = x0; x <= x1; x++) {
                    const i = y * W + x, id = h.land[i] ? L[i] : -1;
                    if (id < 0 || (targets && !targets.has(id)))
                        continue;
                    let g = groups.get(id);
                    if (!g) {
                        g = { n: 0, sx: 0, sy: 0, ss: 0, anchor: x, minx: x, maxx: x, miny: y, maxy: y };
                        groups.set(id, g);
                    }
                    g.n++;
                    g.sx += cos[x];
                    g.ss += sin[x];
                    g.sy += y + .5;
                    if (x < g.minx)
                        g.minx = x;
                    if (x > g.maxx)
                        g.maxx = x;
                    if (y > g.maxy)
                        g.maxy = y;
                }
            for (const [id, g] of groups) {
                if (targets && !targets.has(id))
                    continue;
                const angle = Math.atan2(g.ss, g.sx);
                g.x = Math.hypot(g.sx, g.ss) < 1e-8 ? g.anchor + .5 : wrap(angle * W / (2 * Math.PI), W);
                g.y = g.sy / g.n;
                g.best = Infinity;
            }
            for (let y = y0; y <= y1; y++)
                for (let x = x0; x <= x1; x++) {
                    const i = y * W + x, id = L[i], g = h.land[i] && (!targets || targets.has(id)) && groups.get(id);
                    if (!g)
                        continue;
                    let dx = Math.abs(x + .5 - g.x);
                    dx = Math.min(dx, W - dx);
                    const dy = y + .5 - g.y, d2 = dx * dx + dy * dy;
                    if (d2 < g.best) {
                        g.best = d2;
                        g.cx = (x + .5) / 2;
                        g.cy = (y + .5) / 2;
                    }
                }
        }
        const labels = [];
        for (const kind of kinds)
            for (const e of doc[C.TABLE[kind]]) {
                const g = stats.get(kind).get(e.id);
                if (g) {
                    g.label = { kind, id: e.id, name: e.name, n: g.n / 4, cx: g.cx, cy: g.cy };
                    labels.push(g.label);
                }
            }
        return { sample, changed, hasChanges, colors, paths, frontierPath, labels, selection, M, display, solid, edgeCache, idx, stats, softIds, raw, rawCount, delta, rasterRects };
    }
    // revision 由调用方在任何影响标签、颜色、几何、名称或底图基准的修改后递增。
    // 未提供 revision 时不缓存，保证其他调用者无法意外看到旧数据。
    function build(doc: any, layer: any, sel: any, baseDoc: any, revision: any, changes: any, rebuiltTerrain = false): any {
        let geometry, rasterFrom;
        if (revision === undefined || revision === null)
            geometry = buildGeometry(doc, layer, baseDoc, null, null, false, rebuiltTerrain);
        else {
            let cache = caches.get(doc);
            const h = doc.human, bh = baseDoc?.human, tableKey = JSON.stringify([
                doc.countries.map((e: { id: number; color?: number[]; gradKm?: number }) => [e.id, e.color, e.gradKm]),
                doc.provinces.map((e: { id: number; color?: number[]; country?: number }) => [e.id, e.color, e.country]),
                (doc.cultures || []).map((e: { id: number; color?: number[] }) => [e.id, e.color]),
                (doc.languages || []).map((e: { id: number; color?: number[]; culture?: number | null }) => [e.id, e.color, e.culture]),
                (doc.religions || []).map((e: { id: number; color?: number[] }) => [e.id, e.color])
            ]);
            const stable = cache && cache.human === h && cache.land === h.land && cache.country === h.layers.country && cache.province === h.layers.province && cache.baseDoc === baseDoc && cache.baseHuman === bh && cache.baseLand === bh?.land && cache.baseCountry === bh?.layers.country && cache.baseProvince === bh?.layers.province && cache.tableKey === tableKey && cache.rebuiltTerrain === rebuiltTerrain;
            if (stable && !Object.is(cache.revision, revision) && Array.isArray(changes) && changes.length && cache.layers.has(layer)) {
                const old = cache.layers.get(layer), pending = new Map(), ids = new Set();
                let valid = true;
                for (const change of changes) {
                    const r = change?.record, dir = change?.dir, from = dir === 1 ? r?.before : r?.after, to = dir === 1 ? r?.after : r?.before;
                    if (!r || r.type !== 'label' || r.layer !== layer || (dir !== 1 && dir !== -1) || !r.idx || !from || !to || r.idx.length !== from.length || r.idx.length !== to.length) {
                        valid = false;
                        break;
                    }
                    for (let k = 0; k < r.idx.length; k++) {
                        const i = r.idx[k], a = pending.has(i) ? pending.get(i) : old.values[i];
                        if (!Number.isInteger(i) || i < 0 || i >= old.values.length || a !== from[k]) {
                            valid = false;
                            break;
                        }
                        pending.set(i, to[k]);
                        ids.add(a);
                        ids.add(to[k]);
                    }
                    if (!valid)
                        break;
                }
                if (valid)
                    for (const [i, v] of pending)
                        if (h.layers[layer][i] !== v) {
                            valid = false;
                            break;
                        }
                if (valid) {
                    const indices = [...pending.keys()];
                    geometry = buildGeometry(doc, layer, baseDoc, old, { indices, ids }, false, rebuiltTerrain);
                    rasterFrom = old.sample;
                    geometry.values = old.values;
                    for (const [i, v] of pending)
                        geometry.values[i] = v;
                }
            }
            if (!stable || !Object.is(cache.revision, revision)) {
                cache = { human: h, land: h.land, country: h.layers.country, province: h.layers.province, baseDoc, baseHuman: bh, baseLand: bh?.land, baseCountry: bh?.layers.country, baseProvince: bh?.layers.province, tableKey, rebuiltTerrain, revision, layers: new Map() };
                caches.set(doc, cache);
            }
            if (!geometry && cache.layers.has(layer)) {
                geometry = cache.layers.get(layer);
                for (const [kind, groups] of geometry.stats) {
                    for (const entity of doc[G.Creation.TABLE[kind]]) {
                        const label = groups.get(entity.id)?.label;
                        if (label)
                            label.name = entity.name;
                    }
                }
            }
            if (geometry) {
                cache.layers.delete(layer);
                cache.layers.set(layer, geometry);
            }
            else {
                geometry = buildGeometry(doc, layer, baseDoc, null, null, true, rebuiltTerrain);
                geometry.values = Int16Array.from(h.layers[layer]);
                cache.layers.set(layer, geometry);
                if (cache.layers.size > MAX_LAYERS)
                    cache.layers.delete(cache.layers.keys().next().value);
            }
        }
        return { sample: geometry.sample, changed: geometry.changed, hasChanges: geometry.hasChanges, colors: geometry.colors, paths: geometry.paths, frontierPath: geometry.frontierPath, selPath: geometry.selection(sel), labels: geometry.labels, rasterFrom, rasterRects: geometry.rasterRects };
    }
    function cultureOutline(human: any, id: any) {
        const field = new Int16Array(human.land.length);
        for (let i = 0; i < field.length; i++)
            field[i] = human.land[i] ? human.layers.culture[i] : -2;
        const chains = G.Edges.chains(field, human.W, human.H, (a: any, b: any) => a === id || b === id);
        const path = new Path2D();
        for (let k = 0; k < chains.A.length; k++)
            append(path, chains, k);
        return path;
    }
    G.CreationHumanPreview = { build, cultureOutline };
})((typeof self !== 'undefined' ? self : this) as unknown as CreationHumanPreviewScope);
