/* Apply an editable present-day human map without changing natural or historical simulation. */
(function (G) {
    'use strict';
    const K = ['country', 'province', 'culture', 'language', 'religion'], T = { country: 'countries', province: 'provinces', culture: 'cultures', language: 'languages', religion: 'religions' };
    const REG = { monarchy: { form: 'monarchy', formLabel: '君主制王国', regime: 'monarchy', gov: '君主制', govKey: 'king' }, feudal: { form: 'monarchy', formLabel: '封建王国', regime: 'feudal', gov: '封建制', govKey: 'feudal' }, central: { form: 'monarchy', formLabel: '集权王国', regime: 'central', gov: '集权制', govKey: 'central' }, republic: { form: 'republic', formLabel: '共和国', regime: 'republic', gov: '共和制', govKey: 'republic' }, theo: { form: 'theocracy', formLabel: '神权政体（政教合一）', regime: 'theo', gov: '神权制', govKey: 'theo' } };
    // Assemble the present directly from all five full-resolution editor layers.
    function fromDraft(world, input, geography) {
        const { W, H, N, era, admin, cellKm } = geography, absent = new Int16Array(N).fill(-1), P = world.P;
        const Cv = { W, H, era, admin, cellKm, land: geography.land, ice: geography.ice, agri: geography.agri, hab: geography.hab, oceanCoast: geography.oceanCoast,
            country: absent, province: absent, culture: absent, language: absent, religion: absent, species: absent, tribe: absent, jimi: absent, nominal: absent,
            countries: [], provinces: [], cultures: [], languages: [], religions: [], cities: [], tribes: [], jimis: [], speciesLibraries: [], forts: [], bridges: [], riverNames: [], labels: [], symbols: [], routes: [],
            plates: P.plates.map((p, i) => ({ name: '板块 ' + (i + 1), x: (p.lon + 180) * P.W / 360, y: (90 - p.lat) * P.H / 180, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental })),
            libs: G.NameGen.libraries(world.cfg).map(l => ({ id: l.id, label: l.label, style: l.style, cat: l.cat, base: l.base, c: l.c, ...l.n })),
            popDensity: new Float32Array(N), gov: new Uint8Array(N), govDays: new Float32Array(N).fill(Infinity),
            stats: { worldName: input.name, cellKm, era, eraLabel: admin.label, popRange: [0, 0], supportRange: [0, 0], tribes: 0, jimis: 0, bridges: 0 } };
        const present = prepare({ ...world, authoredGeography: geography, potential: geography, Cv }, input);
        delete present.historyCv;
        return present;
    }
    function prepare(world, input) {
        const H = input && input.human, P = world.P, old = world.Cv;
        if (!H || H.W !== P.W || H.H !== P.H || !H.layers || !H.land || H.land.length !== P.W * P.H)
            throw Error('人文底稿的完整网格与当前世界不一致');
        const N = P.W * P.H, vW = old.W, vH = old.H;
        if (vW * 2 !== P.W || vH * 2 !== P.H)
            throw Error('人文网格尺寸不一致');
        if (P.elev)
            for (let i = 0; i < N; i++)
                if (!!H.land[i] !== !!(P.elev[i] > 0 && !(world.Hy && world.Hy.lake[i])))
                    throw Error('人文陆地掩膜与当前地形不一致，请重新打开编辑');
        const maps = {};
        const tables = {};
        const fine = {};
        const coarse = {};
        const previous = {};
        // sourceIndex addresses the original historical table; newly created entries use their stable creation ID.
        function previousIndex(list, e) {
            if (Number.isInteger(e.sourceIndex) && e.sourceIndex >= 0) {
                if (!world.historyCv)
                    return e.sourceIndex < list.length ? e.sourceIndex : -1;
                let first = -1;
                for (let i = 0; i < list.length; i++)
                    if (list[i].baseIndex === e.sourceIndex) {
                        if (first < 0)
                            first = i;
                        if (list[i].creation === (e.sourceCreation ?? e.id))
                            return i;
                    }
                return first;
            }
            return world.historyCv ? list.findIndex(c => c.baseIndex == null && c.creation === (e.sourceCreation ?? e.id)) : -1;
        }
        const samePosition = (s, x, y) => { if (!s)
            return false; const dx = Math.abs((((s.x - x) % P.W) + P.W) % P.W); return Math.min(dx, P.W - dx) < 0.011 && Math.abs(s.y - y) < 0.011; };
        for (const k of K) {
            const list = input[T[k]], L = H.layers[k];
            if (!Array.isArray(list) || !L || L.length !== N)
                throw Error('人文底稿缺少完整' + k + '图层');
            const map = maps[k] = new Map(), prior = old[T[k]] || [], indices = previous[k] = [];
            tables[k] = list.map((e, i) => { if (!Number.isInteger(e.id) || e.id < 0 || map.has(e.id))
                throw Error('人文条目标识无效'); map.set(e.id, i); const j = indices[i] = previousIndex(prior, e), src = j >= 0 ? prior[j] : null; const { id, sourceIndex, sourceCreation, src: source, ...props } = e; return Object.assign({}, src || {}, props, { creation: sourceCreation ?? id, baseIndex: Number.isInteger(sourceIndex) && sourceIndex >= 0 ? sourceIndex : null }); });
        }
        input.languages.forEach((e, i) => { if (e.culture == null) {
            tables.language[i].culture = null;
            return;
        } const c = maps.culture.get(e.culture); if (c === undefined)
            throw Error('语言「' + e.name + '」所属文明不存在'); tables.language[i].culture = c; });
        for (const k of K) {
            const L = H.layers[k], F = fine[k] = new Int16Array(N), m = maps[k], oldF = old[k + 'F'];
            for (let i = 0; i < N; i++) {
                let id = L[i];
                if (id >= 0 && !m.has(id))
                    throw Error('人文图层引用了不存在的条目');
                if (!H.land[i])
                    F[i] = (oldF && oldF[i] < -1) ? oldF[i] : -2;
                else
                    F[i] = id < 0 ? id : m.get(id);
            }
            coarse[k] = new Int16Array(vW * vH);
        }
        G.Creation.syncHumanCoarse({ W: vW, H: vH, layers: coarse, human: { ...H, layers: fine },
            provinces: input.provinces.map((e, id) => ({ id, country: maps.country.get(e.country) })) });
        const provinceLandCell = new Int32Array(input.provinces.length).fill(-1);
        for (let i = 0; i < N; i++) {
            const p = fine.province[i];
            if (p < 0)
                continue;
            const country = maps.country.get(input.provinces[p].country);
            if (country === undefined || fine.country[i] !== country)
                throw Error('省份与国家的范围不一致');
            if (provinceLandCell[p] < 0)
                provinceLandCell[p] = i;
        }
        const countries = tables.country, provinces = tables.province;
        const oldToNew = {};
        for (const k of K) {
            const prior = old[T[k]] || [], map = oldToNew[k] = new Int32Array(prior.length).fill(-1);
            input[T[k]].forEach((e, i) => { const j = previous[k][i]; if (j >= 0)
                map[j] = i; });
        }
        const oldCountryToNew = oldToNew.country;
        const base = world.historyCv || old, baseReligionToNew = new Map(), baseCountryToNew = new Map();
        input.religions.forEach((e, i) => { if (Number.isInteger(e.sourceIndex))
            baseReligionToNew.set(e.sourceIndex, i); });
        input.countries.forEach((e, i) => { if (Number.isInteger(e.sourceIndex))
            baseCountryToNew.set(e.sourceIndex, i); });
        let territoryChanged = !old.countryF;
        const affectedCountries = new Set();
        if (old.countryF)
            for (let f = 0; f < N; f++) {
                const k = old.countryF[f], expected = k >= 0 ? oldCountryToNew[k] : k, actual = fine.country[f];
                if (expected !== actual) {
                    territoryChanged = true;
                    if (expected >= 0)
                        affectedCountries.add(expected);
                    if (actual >= 0)
                        affectedCountries.add(actual);
                }
            }
        if (!world.authoredGeography && affectedCountries.size) {
            const anchors = G.Borders.anchors(fine.country, P.W, countries.length);
            for (const i of affectedCountries) {
                const country = countries[i], anchor = anchors[i];
                if (anchor) {
                    country.lx = anchor.x;
                    country.ly = anchor.y;
                    country.lsize = anchor.size / 2; // 国名避让沿用半分辨率距离。
                }
                else {
                    delete country.lx;
                    delete country.ly;
                    delete country.lsize;
                }
            }
        }
        for (let i = 0; i < countries.length; i++) {
            const e = input.countries[i], c = countries[i], o = REG[e.regimeOverride], original = Number.isInteger(e.sourceIndex) ? base.countries[e.sourceIndex] : null;
            for (const key of ['form', 'formLabel', 'regime', 'gov', 'govKey', 'imperial', 'rulerUnresolved']) {
                if (original && Object.prototype.hasOwnProperty.call(original, key))
                    c[key] = original[key];
                else
                    delete c[key];
            }
            if (!c.form) {
                if (e.currentRegime && REG[e.currentRegime])
                    Object.assign(c, REG[e.currentRegime]);
                else if (world.authoredGeography) {
                    c.regime = e.currentRegime || null;
                    c.govKey = e.currentRegime || null;
                    c.form = e.currentRegime ? 'specified' : 'unspecified';
                    c.formLabel = e.currentRegime ? (G.AdminSys.NAME[G.AdminSys.classOfCountry(c)] || e.currentRegime) : '未指定';
                }
                else
                    Object.assign(c, REG.monarchy);
            }
            c.religion = original && original.religion >= 0 ? (baseReligionToNew.get(original.religion) ?? -1) : (maps.religion.get(e.currentReligion) ?? -1);
            if (affectedCountries.has(i)) {
                delete c.gradKm;
                delete c.gradCell;
            }
            if (!c.short || (old.countries[previous.country[i]] && e.name !== old.countries[previous.country[i]].name)) {
                c.short = e.name.replace(/(王国|帝国|公国|联邦|共和国|汗国|王朝|城邦)$/, '') || e.name;
                c.bare = c.short;
            }
            if (c.liege != null) {
                const to = oldToNew.country[c.liege];
                if (to >= 0)
                    c.liege = to;
                else
                    delete c.liege;
            }
            if (c.allies)
                c.allies = c.allies.map(j => oldToNew.country[j]).filter(j => j >= 0);
            if (c.civ >= 0)
                c.civ = oldToNew.culture[c.civ] ?? -1;
            if (c.culture >= 0)
                c.culture = oldToNew.culture[c.culture] ?? -1;
            if (c.language >= 0)
                c.language = oldToNew.language[c.language] ?? -1;
            if (o) {
                const changed = c.regime !== e.regimeOverride;
                Object.assign(c, o, { imperial: false });
                if (changed)
                    c.rulerUnresolved = true;
            }
            if (e.religionOverride != null) {
                const r = maps.religion.get(e.religionOverride);
                if (r === undefined)
                    throw Error('指定国教不存在');
                c.religion = r;
            }
            c.capital = -1;
            c.cities = 0;
            if (territoryChanged) {
                c.area = 0;
                c.pop = 0;
            }
            else {
                c.area = c.area || 0;
                c.pop = c.pop || 0;
            }
        }
        for (let i = 0; i < provinces.length; i++) {
            const p = provinces[i], e = input.provinces[i];
            p.country = maps.country.get(e.country);
            if (p.country === undefined)
                throw Error('省份所属国家不存在');
            p.seat = -1;
        }
        if (!Array.isArray(input.cities))
            throw Error('人文底稿缺少城市表');
        // Preserve each original affiliation until that city's underlying fine layer is actually edited.
        const remap = (k, v) => v >= 0 ? (oldToNew[k][v] ?? -1) : -1;
        const oldAt = (k, f) => { const a = old[k + 'F']; if (a)
            return a[f]; const x = f % P.W, y = (f / P.W) | 0; return old[k]?.[(y >> 1) * vW + (x >> 1)] ?? -1; };
        function labelsAt(src, f) {
            const labels = {};
            for (const [field, k] of [['country', 'country'], ['prov', 'province'], ['civ', 'culture'], ['lang', 'language'], ['rel', 'religion']]) {
                const prior = remap(k, src?.[field]);
                labels[field] = f >= 0 && (!Number.isInteger(src?.[field]) || fine[k][f] !== remap(k, oldAt(k, f))) ? fine[k][f] : prior;
            }
            if (labels.country !== remap('country', src?.country) && labels.prov >= 0 && provinces[labels.prov]?.country !== labels.country) {
                const p = f >= 0 ? fine.province[f] : -1;
                labels.prov = p >= 0 && provinces[p]?.country === labels.country ? p : -1;
            }
            return labels;
        }
        function cityLabels(src, fx, fy) {
            const previousCountry = remap('country', src?.country);
            let best = -1, bestD = Infinity, bestPreferred = false;
            for (let dy = -4; dy <= 4; dy++)
                for (let dx = -4; dx <= 4; dx++) {
                    const y = fy + dy;
                    if (y < 0 || y >= P.H)
                        continue;
                    const x = ((fx + dx) % P.W + P.W) % P.W, f = y * P.W + x, d = dx * dx + dy * dy;
                    if (!H.land[f] || d > bestD)
                        continue;
                    const preferred = remap('country', oldAt('country', f)) === previousCountry;
                    if (d < bestD || preferred && !bestPreferred) {
                        best = f;
                        bestD = d;
                        bestPreferred = preferred;
                    }
                }
            return labelsAt(src, best);
        }
        const cityIds = new Map(), citySources = [], cities = input.cities.map((e, i) => {
            if (cityIds.has(e.id))
                throw Error('城市标识重复');
            cityIds.set(e.id, i);
            const j = previousIndex(old.cities, e), src = j >= 0 ? old.cities[j] : null, x = e.x * 2, y = e.y * 2;
            if (!Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y >= P.H)
                throw Error('城市位置无效');
            const fx = ((Math.floor(x) % P.W) + P.W) % P.W, fy = Math.floor(y), f = fy * P.W + fx;
            const history = world.historySource, historicalCity = history && Number.isInteger(e.sourceIndex) ? history.Cv.cities[e.sourceIndex] : null;
            // A city absent from the historical source (or already moved) cannot be
            // restored at an underwater position from the original world on reopen.
            if (!H.land[f] && (!samePosition(src, x, y) || (history && !samePosition(historicalCity, x, y))))
                throw Error('城市「' + e.name + '」位于水面，请先在城市编辑中把它移到陆地');
            citySources[i] = src;
            const size = src?.tier === 'site' ? 'site' : e.size === 'metropolis' ? 'metropolis' : e.size === 'town' ? 'town' : 'city';
            const submerged = history && history.P.elev[f] > 0 && !history.Hy.lake[f];
            const labels = H.land[f] ? (samePosition(src, x, y) ? labelsAt(src, f) : { country: fine.country[f], prov: fine.province[f], civ: fine.culture[f], lang: fine.language[f], rel: fine.religion[f] }) : submerged ? labelsAt(src, -1) : cityLabels(src, fx, fy);
            const pop = e.pop ?? src?.pop, type = e.type ?? src?.type;
            if (e.pop != null && (!Number.isSafeInteger(pop) || pop < 0))
                throw Error('城市「' + e.name + '」的人口必须是非负整数');
            return Object.assign({}, src || {}, labels, { x, y, name: e.name, tier: size, pop, type, creation: e.sourceCreation ?? e.id, baseIndex: Number.isInteger(e.sourceIndex) && e.sourceIndex >= 0 ? e.sourceIndex : null, capital: undefined, seat: undefined });
        });
        // Resolve missing historical labels for a nominated seat on its own land.
        input.provinces.forEach((e, p) => {
            const seat = cityIds.get(e.seat ?? e.autoSeat), city = cities[seat];
            if (!city || city.tier === 'site')
                return;
            const x = ((Math.floor(city.x) % P.W) + P.W) % P.W;
            const f = Math.floor(city.y) * P.W + x;
            const owner = provinces[p].country;
            if (H.land[f] && fine.province[f] === p && fine.country[f] === owner &&
                (city.country < 0 || city.country === owner) && (city.prov < 0 || city.prov === p)) {
                city.prov = p;
                city.country = owner;
            }
        });
        const originalCity = i => Number.isInteger(input.cities[i].sourceIndex) ? base.cities[input.cities[i].sourceIndex] : null;
        const originalCapital = i => { const s = originalCity(i), e = input.cities[i]; return !!(s && s.capital !== undefined && samePosition(s, e.x * 2, e.y * 2)); };
        const capitalMatches = i => { const s = originalCity(i); return !!(s && baseCountryToNew.get(s.capital) === cities[i].country); };
        input.cities.forEach((e, i) => { const c = cities[i]; if (e.capital && c.country >= 0) {
            const prior = countries[c.country].capital;
            if (prior >= 0) {
                if (!originalCapital(prior) || !originalCapital(i))
                    throw Error('同一国家只能指定一个都城：' + cities[prior].name + '、' + c.name + '（' + countries[c.country].name + '）');
                if (!capitalMatches(i) || capitalMatches(prior))
                    return;
                cities[prior].capital = undefined;
            }
            countries[c.country].capital = i;
            c.capital = c.country;
        } });
        const requiredSeats = new Set(world.authoredGeography ? [] : input.requiredSeatIds || []);
        const localSeat = (city, p) => city && city.prov === p && city.country === provinces[p]?.country && city.tier !== 'site';
        const firstCity = new Int32Array(provinces.length).fill(-1);
        cities.forEach((city, i) => {
            const p = city.prov;
            if (p >= 0 && firstCity[p] === -1 && localSeat(city, p))
                firstCity[p] = i;
        });
        function seatError(j, message) {
            const p = input.provinces[j], cell = provinceLandCell[j], error = Error('省份「' + p.name + '」' + message);
            return Object.assign(error, { provinceSeat: { provinceId: p.id, point: cell >= 0 ? [(cell % P.W + .5) / 2, (Math.floor(cell / P.W) + .5) / 2] : null } });
        }
        input.provinces.forEach((e, j) => {
            const wanted = e.seat != null ? e.seat : e.autoSeat, requested = wanted != null ? cityIds.get(wanted) : undefined;
            const valid = localSeat(cities[requested], j);
            if (e.seat != null && !valid)
                throw seatError(j, '的指定治所已删除或不在省内');
            const ci = valid ? requested : world.authoredGeography ? -1 : firstCity[j];
            if (ci >= 0) {
                provinces[j].seat = ci;
                cities[ci].seat = j;
            }
            else if (requiredSeats.has(e.id) && provinceLandCell[j] >= 0)
                throw seatError(j, '没有治所');
        });
        // Archaeological sites are not editor cities. Keep them in the present world while history retains its original index space.
        (old.cities || []).forEach((site, i) => { if (site.tier !== 'site' || citySources.includes(site))
            return; const x = ((Math.floor(site.x) % P.W) + P.W) % P.W, y = Math.max(0, Math.min(P.H - 1, Math.floor(site.y))), f = y * P.W + x; cities.push(Object.assign({}, site, H.land[f] ? labelsAt(site, f) : cityLabels(site, x, y), { baseIndex: world.historyCv ? site.baseIndex : i })); });
        if (territoryChanged) {
            const radius = (old.hist && old.hist.R) || (world.cfg && world.cfg.radius) || 6400;
            for (let y = 0; y < P.H; y++) {
                const rowArea = 2 * Math.PI * radius * radius / P.W * (Math.sin((.5 - y / P.H) * Math.PI) - Math.sin((.5 - (y + 1) / P.H) * Math.PI));
                for (let x = 0; x < P.W; x++) {
                    const f = y * P.W + x, k = fine.country[f];
                    if (k < 0 || !H.land[f])
                        continue;
                    const vi = (y >> 1) * vW + (x >> 1);
                    countries[k].area += rowArea;
                    countries[k].pop += (old.popDensity && old.popDensity[vi] || 0) * rowArea;
                }
            }
        }
        countries.forEach(c => { c.area = Math.round(c.area); c.pop = Math.round(c.pop); });
        cities.forEach(c => { if (c.country >= 0 && c.tier !== 'site')
            countries[c.country].cities++; });
        if (!Array.isArray(input.roads) || !Array.isArray(input.waterways))
            throw Error('人文底稿缺少完整道路与水路');
        const roads = { trunk: [], regional: [], local: [], sea: [], seaTrunk: [], rail: (old.roads && old.roads.rail) || [], river: (old.roads && old.roads.river) || [], riverTrunk: (old.roads && old.roads.riverTrunk) || [] };
        // Keep editing provenance alongside the rendered geometry, in the same order.
        // City references use the published city indices, not transient draft IDs.
        const roadSources = { trunk: [], regional: [], local: [], sea: [] };
        const validRoadCoordinates = pts => Array.isArray(pts) && pts.length >= 4 && pts.length % 2 === 0 &&
            pts.every((n, i) => Number.isFinite(n) && (i % 2 === 0 || n >= 0 && n < vH));
        const addRoad = (r, water) => {
            if (!validRoadCoordinates(r.pts))
                throw Error('路线坐标无效');
            const line = Float32Array.from(r.pts, v => v * 2);
            const key = water ? 'sea' : r.cls === 'trunk' || r.cls === 'local' ? r.cls : 'regional';
            const source = { src: r.src || 'unknown', cityA: cityIds.get(r.a) ?? null, cityB: cityIds.get(r.b) ?? null, needsRebuild: !!r.needsRebuild };
            if (!world.authoredGeography && water && source.src === 'auto' && (source.cityA == null || source.cityB == null || source.cityA === source.cityB))
                return;
            if (r.knots != null) {
                if (!validRoadCoordinates(r.knots))
                    throw Error('路线节点坐标无效');
                // Authored controls remain in editor units and double precision. Only the
                // traced map geometry uses the published world's Float32 coordinate space.
                source.knots = r.knots.slice();
            }
            roads[key].push(line);
            roadSources[key].push(source);
            if (water && r.cls === 'trunk')
                roads.seaTrunk.push(line);
        };
        input.roads.forEach(r => addRoad(r, false));
        input.waterways.forEach(r => addRoad(r, true));
        const sameLines = (a, b) => a.length === b.length && a.every((line, i) => line.length === b[i].length && line.every((v, j) => v === b[i][j]));
        const changedRoads = ['trunk', 'regional', 'local', 'sea', 'seaTrunk'].some(k => !sameLines(roads[k], old.roads?.[k] || []));
        const stats = Object.assign({}, old.stats, { countries: countries.length, looseCountries: countries.filter(c => c.gradKm).length, provinces: provinces.length, settlements: cities.length });
        const Cv = Object.assign({}, old, { countries, provinces, cultures: tables.culture, languages: tables.language, religions: tables.religion, cities, stats,
            country: coarse.country, province: coarse.province, culture: coarse.culture, language: coarse.language, religion: coarse.religion,
            countryF: fine.country, provinceF: fine.province, cultureF: fine.culture, languageF: fine.language, religionF: fine.religion, roads, roadSources, bridges: changedRoads ? [] : old.bridges, nominal: Int16Array.from(coarse.country) });
        // History and its original simulation data are intentionally shared and never modified.
        return Object.assign({}, world, { Cv, historyCv: world.historyCv || old });
    }
    function exportRoads(Cv, exportedCityIndex, defaultSource) {
        const roadSources = new Map();
        if (Cv.roadSources)
            for (const key of ['trunk', 'regional', 'local', 'sea'])
                (Cv.roads[key] || []).forEach((line, i) => { const source = Cv.roadSources[key]?.[i]; if (source)
                    roadSources.set(line, source); });
        // Carry native settlement identities through export, including crossings of
        // the map seam. A junction is deliberately left without a city identity.
        if (Cv.hist) {
            const sources = (records) => {
                for (const r of records || []) {
                    r.lines.forEach((line, i) => { if (!roadSources.has(line))
                        roadSources.set(line, { src: 'auto', cityA: i === 0 ? r.sa : null, cityB: i === r.lines.length - 1 ? r.sb : null }); });
                }
            };
            sources(Cv.hist.roads);
            sources(Cv.hist.seaLanes);
        }
        const lines = (arr, cls, kind) => (arr || []).map(l => { const pts = []; for (let k = 0; k < l.length; k += 2)
            pts.push(l[k] / 2, l[k + 1] / 2); const source = roadSources.get(l); return Object.assign({ kind, cls, pts, src: defaultSource }, source ? { src: source.src, ...(source.knots && { knots: source.knots.slice() }), cityA: exportedCityIndex.get(source.cityA) ?? null, cityB: exportedCityIndex.get(source.cityB) ?? null, needsRebuild: source.needsRebuild } : {}); });
        return [].concat(lines(Cv.roads.trunk, 'trunk', 'land'), lines(Cv.roads.regional, 'regional', 'land'), lines(Cv.roads.local, 'local', 'land'), lines(Cv.roads.seaTrunk, 'trunk', 'water'), lines((Cv.roads.sea || []).filter(l => !(Cv.roads.seaTrunk || []).includes(l)), 'regional', 'water'));
    }
    G.CreationCurrent = { prepare, fromDraft, exportRoads };
})(typeof self !== 'undefined' ? self : this);
