/* 人文图层使用原地图分辨率；粗图仅是推演所需的派生缓存。 */
(function (G: any) {
    'use strict';
    const C = G.Creation;
    if (!C)
        throw new Error('必须先加载 creation.js');
    const keys = C.LABELS;
    const selected = (layers: any) => layers == null ? keys : typeof layers === 'string' ? [layers] : layers;
    C.ensureHuman = (doc: any, source: any) => {
        if (doc.human)
            return C.humanView(doc);
        const W = doc.W * 2, H = doc.H * 2, N = W * H;
        if (source && (source.W !== W || source.H !== H))
            throw new Error('人文图层尺寸与地形不匹配');
        if (source && source.land && source.land.length !== N)
            throw new Error('人文陆地掩膜尺寸无效');
        if (source && source.layers)
            for (const k of keys)
                if (source.layers[k] && source.layers[k].length !== N)
                    throw new Error('人文' + C.LAYER_NAME[k] + '图层尺寸无效');
        const h: any = doc.human = { W, H, land: new Uint8Array(N), layers: {} };
        for (const k of keys)
            h.layers[k] = new Int16Array(N).fill(-1);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, j = (y >> 1) * doc.W + (x >> 1);
                h.land[i] = source && source.land ? (source.land[i] > 0 ? 1 : 0) : (doc.terrain[j] > 0 ? 1 : 0);
                for (const k of keys)
                    h.layers[k][i] = source && source.layers && source.layers[k] ? source.layers[k][i] : doc.layers[k][j];
            }
        if (source?.land || doc.modes.terrain === 'empty')
            doc.humanTerrainRev = doc.terrainRev;
        C.syncHumanCoarse(doc);
        return h;
    };
    C.humanView = (doc: any) => { if (!doc.human)
        throw new Error('人文图层尚未初始化'); return doc.human; };
    C.humanAt = (doc: any, layer: any, x: any, y: any) => {
        const h = C.humanView(doc), xx = ((Math.floor(x * 2) % h.W) + h.W) % h.W, yy = Math.max(0, Math.min(h.H - 1, Math.floor(y * 2)));
        const i = yy * h.W + xx;
        return h.land[i] ? h.layers[layer][i] : -1;
    };
    C.setHumanLand = (doc: any, full: ArrayLike<number>, W: number, H: number) => {
        const h = C.humanView(doc);
        if (W !== h.W || H !== h.H || !full || full.length !== W * H)
            throw new Error('人文陆地掩膜尺寸无效');
        const validSets: Record<string, Set<number>> = {};
        for (const k of keys)
            validSets[k] = new Set((doc[C.TABLE[k]] || []).map((e: { id: number }) => e.id));
        const provCountry = new Map<number, number>((doc.provinces || []).map((p: { id: number; country: number }) => [p.id, p.country]));
        for (let i = 0; i < full.length; i++) {
            const wasLand = h.land[i];
            const isLand = full[i] > 0 ? 1 : 0;
            h.land[i] = isLand;
            // 水下新露陆地时校验残留标签合法性，防止水下已删实体或跨国省界组合复活触发崩溃。
            if (!wasLand && isLand) {
                for (const k of keys) {
                    const v = h.layers[k][i];
                    if (v >= 0 && !validSets[k].has(v)) h.layers[k][i] = -1;
                }
                const pid = h.layers.province[i];
                if (pid >= 0 && provCountry.get(pid) !== h.layers.country[i])
                    h.layers.province[i] = -1;
            }
        }
        doc.humanTerrainRev = doc.terrainRev;
        C.syncHumanCoarse(doc);
    };
    // Simulation tables use local indices. Only an explicit creation ID identifies
    // a draft entity across runs. Spatial overlap relates independently generated
    // layers when extending territory or referring to an existing parent layer.
    function generatedLinks(doc: any, result: any, layer: any, spatial: any, accepts?: any, reference: any = false) {
        const rows = result[C.TABLE[layer]], entities = doc[C.TABLE[layer]], out = new Array(rows.length);
        if (!entities.length)
            return out;
        const byId: any = new Map(entities.map((e: any) => [e.id, e])), original: any = new Map(), used = new Set();
        for (const e of entities)
            if (Number.isInteger(e.sourceCreation))
                original.set(e.sourceCreation, e);
        for (let k = 0; k < rows.length; k++) {
            const e = byId.get(rows[k].creation) || original.get(rows[k].creation);
            if (e && (!accepts || accepts(k, e))) {
                out[k] = e;
                used.add(e.id);
            }
        }
        const src = result.human.layers[layer], h = C.humanView(doc), dst = h.layers[layer], votes = new Map();
        for (let i = 0; i < src.length; i++) {
            const k = src[i], id = dst[i];
            if (k < 0 || id < 0 || out[k] || (!reference && used.has(id)) || !h.land[i] || !result.human.land[i])
                continue;
            if (k >= rows.length)
                throw Error('推演结果含有不存在的' + C.LAYER_NAME[layer] + '编号');
            const e = byId.get(id);
            if (!e || (!spatial && rows[k].name !== e.name) || (accepts && !accepts(k, e)))
                continue;
            let options = votes.get(k);
            if (!options)
                votes.set(k, options = new Map());
            options.set(id, (options.get(id) || 0) + 1);
        }
        const ranked = [];
        for (const [k, options] of votes)
            for (const [id, count] of options)
                ranked.push({ k, id, count });
        ranked.sort((a, b) => b.count - a.count || a.k - b.k || a.id - b.id);
        for (const { k, id } of ranked)
            if (!out[k] && (reference || !used.has(id))) {
                out[k] = byId.get(id);
                used.add(id);
            }
        // Minority faiths and historical states can exist without a single majority cell.
        const byName = new Map();
        for (const e of entities) {
            if (!byName.has(e.name))
                byName.set(e.name, []);
            byName.get(e.name).push(e);
        }
        for (let k = 0; k < rows.length; k++)
            if (!out[k]) {
                const e = byName.get(rows[k].name)?.find((e: any) => !used.has(e.id) && (!accepts || accepts(k, e)));
                if (e) {
                    out[k] = e;
                    used.add(e.id);
                }
            }
        return out;
    }
    C.applyGeneratedLayer = (doc: any, layer: any, result: any, { mode = 'all', country = null, culture = null, languageCultures }: any = {}) => {
        const h = C.humanView(doc), raw = result?.human, table = C.TABLE[layer], rows = result?.[table];
        if (!keys.includes(layer) || !Array.isArray(rows) || raw?.W !== h.W || raw?.H !== h.H ||
            raw.land?.length !== h.land.length || raw.layers?.[layer]?.length !== h.land.length)
            throw Error('自动推演的人文图层与当前地图不一致');
        if (mode !== 'fill' && mode !== 'all')
            throw Error('未知的图层生成范围');
        if (country != null && (layer !== 'province' || !C.entity(doc, 'country', country)))
            throw Error('找不到要划分省份的国家');
        if (culture != null && (!['language', 'country'].includes(layer) || !C.entity(doc, 'culture', culture)))
            throw Error('请选择文明');
        const dependency: any = ({ country: 'religion', province: 'country', language: 'culture' } as any)[layer];
        if (dependency && (!Array.isArray(result[C.TABLE[dependency]]) || raw.layers[dependency]?.length !== h.land.length))
            throw Error('自动推演结果缺少关联的' + C.LAYER_NAME[dependency] + '图层');
        const parents = dependency ? generatedLinks(doc, result, dependency, true, null, true) : [];
        const parentOf = (k: any) => parents[rows[k][dependency]]?.id ?? null;
        const languageOwners = layer === 'language' && (languageCultures || culture != null)
            ? new Set(languageCultures || [culture]) : null;
        const scopedCountry = layer === 'country' && culture != null;
        const localCountries: any = scopedCountry ? new Set() : null;
        if (localCountries)
            for (let i = 0; i < h.land.length; i++) {
                if (h.land[i] && h.layers.culture[i] === culture && h.layers.country[i] >= 0)
                    localCountries.add(h.layers.country[i]);
            }
        const matches = generatedLinks(doc, result, layer, mode === 'fill', layer === 'province' ? (k: any, e: any) => e.country === parentOf(k)
            : languageOwners ? (k: any, e: any) => languageOwners.has(e.culture) && e.culture === parentOf(k)
                : scopedCountry ? (_k: unknown, e: any) => localCountries.has(e.id) : null);
        const previous = doc[table];
        const manual = new Set(previous.filter((e: any) => e.src !== 'auto').map((e: any) => e.id));
        // 国家手动指定的文明、语言、国教和宗主国也属于作者的选择。
        const ref = C.COUNTRY_LINKS.find((r: any) => r.layer === layer);
        if (ref)
            for (const country of doc.countries) {
                const id = country[ref.selected];
                if (Number.isInteger(id) && id >= 0) manual.add(id);
            }
        const protectedProvinces: any = layer === 'country' ? new Set(doc.provinces.filter((p: any) => p.src !== 'auto').map((p: any) => p.id)) : null;
        const provinceOwners = layer === 'country' ? new Set(doc.provinces.filter((p: any) => protectedProvinces.has(p.id)).map((p: any) => p.country)) : null;
        const field = h.layers[layer], next = Int16Array.from(field), src = raw.layers[layer], added: any[] = [];
        // A fill extends the actual neighbouring civilization (or language/faith)
        // over its narrow foreshore, even when a draft was painted by hand.
        if (mode === 'fill' && previous.length && ['culture', 'language', 'religion'].includes(layer)) {
            const shore = [], families = languageOwners ? new Map(previous.map((e: any) => [e.id, e.culture])) : null;
            for (let y = 0; y < h.H; y += 2)
                for (let x = 0; x < h.W; x += 2) {
                    const f = y * h.W + x, below = f + h.W, dry = h.land[f] + h.land[f + 1] + h.land[below] + h.land[below + 1];
                    if (!dry || dry === 4)
                        continue;
                    for (const i of [f, f + 1, below, below + 1])
                        if (field[i] === -1 && h.land[i] && raw.land[i] &&
                            (!languageOwners || languageOwners.has(h.layers.culture[i])))
                            shore.push(i);
                }
            G.Borders.assignShore(next, h.W, shore, (a: any, b: any) => h.land[a] && next[a] >= 0 &&
                (!families || (h.layers.culture[a] === h.layers.culture[b] && families.get(next[a]) === h.layers.culture[b])));
        }
        const seen = new Set(), hasNativeLand = new Uint8Array(rows.length), updates: any[] = [];
        const ids: { take(): number; nextId: number } = C.labelIds(doc);
        let changed = 0, clipProvinces = false;
        const attributes = (k: any) => {
            const row = rows[k], props: any = { name: row.name };
            if (row.color)
                props.color = Array.from(row.color);
            if (layer === 'province')
                props.country = parentOf(k);
            if (layer === 'country')
                Object.assign(props, { currentRegime: row.regime ?? null, ...(row.regimeOverride && {regimeOverride:row.regimeOverride}), currentReligion: parents[row.religion]?.id ?? null, gradKm: row.gradKm || 0 });
            if (layer === 'language')
                props.culture = parents[row.culture]?.id ?? null;
            if (layer === 'culture')
                Object.assign(props, { subsistence: row.subsistence ?? null, library: row.library, libraryId: row.libraryId, species: row.species });
            if (layer === 'religion')
                Object.assign(props, { lib: row.lib, type: row.type });
            return props;
        };
        function adopt(k: number) {
            let e = matches[k];
            if (seen.has(k))
                return e.id;
            seen.add(k);
            const props = attributes(k);
            if (!e) {
                e = matches[k] = { id: ids.take(), src: 'auto', color: C.color(previous.length + added.length, layer), ...props };
                added.push(e);
            }
            else if (mode === 'all' && !manual.has(e.id) && Object.keys(props).some(key => key === 'color' ? props.color.some((v: any, n: any) => v !== e.color?.[n]) : props[key] !== e[key]))
                updates.push([e, props]);
            return e.id;
        }
        for (let i = 0; i < field.length; i++) {
            const k = src[i];
            if (k >= rows.length)
                throw Error('推演结果含有不存在的' + C.LAYER_NAME[layer] + '编号');
            if (k >= 0 && raw.land[i])
                hasNativeLand[k] = 1;
            if (country != null && h.layers.country[i] !== country)
                continue;
            if (culture != null && h.layers.culture[i] !== culture)
                continue;
            if (languageOwners && !languageOwners.has(h.layers.culture[i]))
                continue;
            if (!h.land[i]) {
                if (field[i] >= 0) {
                    next[i] = -1;
                    changed++;
                    if (layer === 'country' && h.layers.province[i] >= 0)
                        clipProvinces = true;
                }
                continue;
            }
            if (field[i] === -4)
                continue;
            if (field[i] >= 0 && (mode === 'fill' || manual.has(field[i])))
                continue;
            if (protectedProvinces?.has(h.layers.province[i]))
                continue;
            let id = layer === 'country' && k === -4 ? -4 : -1;
            if (next[i] !== field[i])
                id = next[i];
            else if (raw.land[i] && k >= 0 && (!languageOwners || parentOf(k) === h.layers.culture[i]) && (layer !== 'province' || (parentOf(k) != null && parentOf(k) === h.layers.country[i])))
                id = adopt(k);
            if (field[i] !== id) {
                next[i] = id;
                changed++;
                if (layer === 'country' && h.layers.province[i] >= 0)
                    clipProvinces = true;
            }
        }
        const retained = new Set(next), removed = new Set();
        if (mode === 'all')
            for (let k = 0; k < rows.length; k++)
                if (!hasNativeLand[k] && !scopedCountry && (!languageOwners || languageOwners.has(parentOf(k))) &&
                    (layer !== 'province' || (parentOf(k) != null && (country == null || parentOf(k) === country))))
                    retained.add(adopt(k));
        if (mode === 'all')
            for (const e of previous) {
                if ((country == null || e.country === country) && (!languageOwners || languageOwners.has(e.culture)) && (!scopedCountry || localCountries.has(e.id)) && !manual.has(e.id) && !retained.has(e.id) && !provinceOwners?.has(e.id))
                    removed.add(e.id);
            }
        // Layers can be requested individually and in either order. Resolve the
        // original simulated affiliation when its target finally exists in the draft.
        const referring: any = ({ religion: 'country', culture: 'language' } as any)[layer], links: any[] = [];
        if (referring && result[C.TABLE[referring]] && raw.layers[referring]) {
            const entities = generatedLinks(doc, result, referring, true);
            const key = layer === 'religion' ? 'currentReligion' : 'culture';
            result[C.TABLE[referring]].forEach((row: any, k: any) => {
                const e = entities[k], id = matches[row[layer]]?.id;
                if (e?.src === 'auto' && e.religionOverride == null && (e[key] == null || removed.has(e[key])) && id != null && retained.has(id))
                    links.push([e, key, id]);
            });
        }
        if (!changed && !added.length && !removed.size && !updates.length && !links.length)
            return { changed: 0, added: 0, removed: 0, updated: 0 };
        const oldMode = doc.modes[layer];
        field.set(next);
        doc.nextId = ids.nextId;
        doc[table] = previous.concat(added);
        for (const [e, props] of updates)
            Object.assign(e, props);
        if (removed.size)
            C.removeEntities(doc, layer, removed);
        else
            C.syncHumanCoarse(doc, layer);
        for (const [e, key, id] of links) {
            e[key] = id;
            e.src = 'auto';
        }
        if (layer === 'country') {
            if (clipProvinces) {
                C.clipProvinces(doc);
                C.touch(doc, 'province');
            }
            if (C.assignCapitals(doc))
                C.touch(doc, 'cities');
        }
        if (layer === 'country' || layer === 'province') {
            const cityById: any = new Map(doc.cities.map((c: any) => [c.id, c]));
            for (const p of doc.provinces) {
                if (country != null && p.country !== country)
                    continue;
                for (const key of ['seat', 'autoSeat'])
                    if (p[key] != null) {
                        const city = cityById.get(p[key]);
                        if (!city || C.humanAt(doc, 'province', city.x, city.y) !== p.id) {
                            p[key] = null;
                            C.touch(doc, 'province');
                        }
                    }
            }
        }
        const mixed = doc[table].some((e: any) => e.src !== 'auto') || ((country != null || culture != null || mode === 'fill') && (oldMode === 'edited' || oldMode === 'manual'));
        doc.modes[layer] = doc[table].length ? (mixed ? 'edited' : 'auto') : 'empty';
        doc.updated = Date.now();
        return { changed, added: added.length, removed: removed.size, updated: updates.length + links.length };
    };
    // 国家先投票；省份仅从属于胜出国家的细格投票，保证粗图归属自洽。
    C.syncHumanCoarse = (doc: any, layers: any, cells: any) => {
        const h = C.humanView(doc), wanted: any = new Set(selected(layers));
        if (wanted.has('country'))
            wanted.add('province');
        const provOwner = new Map(doc.provinces.map((p: any) => [p.id, p.country]));
        const vote = (A: any, is: any, country?: any, requireCountry?: any) => {
            let best = -1, bestN = 0;
            for (const i of is) {
                const v = A[i];
                if (!h.land[i] || v < 0 || (requireCountry && (h.layers.country[i] !== country || provOwner.get(v) !== country)))
                    continue;
                let n = 0;
                for (const j of is)
                    if (h.land[j] && A[j] === v && (!requireCountry || h.layers.country[j] === country))
                        n++;
                if (n > bestN) {
                    best = v;
                    bestN = n;
                }
            }
            return best;
        };
        const update = (j: any) => {
            const y = Math.floor(j / doc.W), x = j % doc.W;
            const f = y * 2 * h.W + x * 2, is = [f, f + 1, f + h.W, f + h.W + 1];
            const country = vote(h.layers.country, is);
            for (const k of wanted)
                doc.layers[k][j] = k === 'country' ? country : vote(h.layers[k], is, country, k === 'province');
        };
        if (cells == null || cells.length >= doc.W * doc.H) {
            for (let j = 0; j < doc.W * doc.H; j++)
                update(j);
        }
        else {
            const parents = new Set();
            for (const i of cells)
                parents.add(Math.floor(Math.floor(i / h.W) / 2) * doc.W + Math.floor((i % h.W) / 2));
            for (const j of parents)
                update(j);
        }
    };
    C.applyCountryClaims = (doc: any, field: any) => {
        const h = C.humanView(doc), owners = h.layers.country, cells = [];
        if (field?.length !== owners.length)
            throw Error('领土补全结果与当前地图尺寸不同');
        const validSets: Record<string, Set<number>> = {};
        for (const k of keys)
            validSets[k] = new Set((doc[C.TABLE[k]] || []).map((e: { id: number }) => e.id));
        const validCountries = validSets['country'];
        const provCountry = new Map<number, number>((doc.provinces || []).map((p: { id: number; country: number }) => [p.id, p.country]));
        let claimed = 0, landCorrected = false;
        for (let i = 0; i < field.length; i++) {
            const wasLand = h.land[i];
            const land = field[i] !== -2 ? 1 : 0;
            if (wasLand !== land) {
                h.land[i] = land;
                landCorrected = true;
            }
            if (!wasLand && land) {
                // 翻海为陆时同步清理水下残留的已删实体与跨国省界，防止无效 ID 复活阻塞后续保存。
                for (const k of keys) {
                    const v = h.layers[k][i];
                    if (v >= 0 && !validSets[k].has(v)) h.layers[k][i] = -1;
                }
                const pid = h.layers.province[i];
                if (pid >= 0 && provCountry.get(pid) !== owners[i])
                    h.layers.province[i] = -1;
            }
            if (!land || owners[i] >= 0 || owners[i] === -4)
                continue;
            const nextOwner = field[i] >= 0 && !validCountries.has(field[i]) ? -1 : field[i];
            if (nextOwner >= 0)
                claimed++;
            if (owners[i] !== nextOwner) {
                owners[i] = nextOwner;
                cells.push(i);
            }
        }
        if (cells.length) {
            if (cells.some(i => h.layers.province[i] >= 0))
                C.clipProvinces(doc, cells);
            C.touch(doc, 'country');
            if (C.assignCapitals(doc))
                C.touch(doc, 'cities');
        }
        if (landCorrected)
            C.syncHumanCoarse(doc);
        else if (cells.length)
            C.syncHumanCoarse(doc, 'country', cells);
        return { changed: cells.length, claimed, updated: Number(landCorrected), added: 0, removed: 0 };
    };
    C.repairCountryShore = (doc: any) => {
        const h = C.humanView(doc), country = h.layers.country, province = h.layers.province, shore = [];
        for (let j = 0; j < doc.terrain.length; j++) {
            const i = 2 * Math.floor(j / doc.W) * h.W + 2 * (j % doc.W);
            const count = h.land[i] + h.land[i + 1] + h.land[i + h.W] + h.land[i + h.W + 1];
            if (!count || count === 4 || (count > 2 && doc.terrain[j] > 0))
                continue;
            for (const f of [i, i + 1, i + h.W, i + h.W + 1]) {
                if (h.land[f] && country[f] === -1 && province[f] < 0)
                    shore.push(f);
            }
        }
        if (!shore.length)
            return null;
        const base = Int16Array.from(country);
        // An existing map may contain deliberate neutral land. Repair a component
        // only when every touching land owner agrees, including neutral as an owner.
        const pending = -32768, visited = -32767;
        for (const i of shore)
            country[i] = pending;
        for (const start of shore) {
            if (country[start] !== pending)
                continue;
            const component = [start];
            country[start] = visited;
            let owner = null, agrees = true;
            for (let n = 0; n < component.length; n++)
                for (let dir = 0; dir < 4; dir++) {
                    const j = C.nbr(h.W, h.H, component[n], dir);
                    if (j < 0 || !h.land[j] || country[j] === visited)
                        continue;
                    if (country[j] === pending) {
                        country[j] = visited;
                        component.push(j);
                    }
                    else if (owner === null)
                        owner = country[j];
                    else if (owner !== country[j])
                        agrees = false;
                }
            const claim = agrees && owner >= 0 && owner !== null ? owner : -1;
            for (const i of component)
                country[i] = claim;
        }
        const record = C.endLabel(doc, { layer: 'country', base });
        if (!record)
            return null;
        G.Borders.assignShore(province, h.W, record.idx, (from: any, to: any) => h.land[from] && country[from] === country[to]);
        record.provinceAfter = Int16Array.from(record.idx, (i: any) => province[i]);
        if (record.provinceAfter.some((v: any, k: any) => v !== record.provinceBefore[k])) {
            record.modesBefore.province ??= doc.modes.province;
            C.touch(doc, 'province');
            record.modesAfter.province = doc.modes.province;
            C.syncHumanCoarse(doc, 'province', record.idx);
        }
        return record;
    };
})(typeof self !== 'undefined' ? self : this);
