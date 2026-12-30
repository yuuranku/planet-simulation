/* Apply an editable present-day human map without changing natural or historical simulation. */
(function (G: any) {
    'use strict';
    const K = ['country', 'province', 'culture', 'language', 'religion'], T: any = { country: 'countries', province: 'provinces', culture: 'cultures', language: 'languages', religion: 'religions' };
    interface SubjectCountry {
        constitution?: { id?: string; structure?: string };
        formLabel?: string;
        regime?: string;
        confederation?: boolean;
        personalUnion?: boolean;
        isElector?: boolean;
        vassalKind?: string;
        protectorate?: { label: string; suffix: string; lord?: number };
        electorOverride?: boolean;
        vassalKindOverride?: string;
        regimeOverride?: string;
        civ?: number;
        fromHistory?: number;
        p?: number;
    }
    interface SubjectLink {
        lord: number;
        prior?: SubjectCountry;
        sameLord?: boolean;
        cultureChanged?: boolean;
        row?: { liegeOverride?: number; vassalKindOverride?: string; electorOverride?: boolean };
    }
    // 现世、手绘、重推均按国家表下标结算。历史政权编号和底稿 ID 在调用处映射。
    function resolveSubjects(countries: SubjectCountry[], links: SubjectLink[], cultures: { libraryId?: string }[], libraries: { id: string }[]) {
        const members = new Int32Array(countries.length);
        const libraryOf = (country: SubjectCountry) => {
            const id = cultures[country.civ ?? -1]?.libraryId;
            return libraries.find(l => l.id === id);
        };
        for (let i = 0; i < countries.length; i++) {
            const c = countries[i], { lord, prior, sameLord, row } = links[i];
            const leader = countries[lord];
            G.Creation.clearSubject(c);
            delete c.confederation;
            delete c.personalUnion;
            if (!leader) continue;
            const inherited = sameLord ? prior : undefined;
            if (row?.vassalKindOverride != null) {
                if (!G.Creation.SUBJECT_KINDS.includes(row.vassalKindOverride)) throw Error('附庸类型无效，请重新选择');
                c.vassalKindOverride = row.vassalKindOverride;
            }
            const frontier = inherited?.protectorate || (row?.liegeOverride != null && prior?.protectorate);
            c.vassalKind = c.vassalKindOverride ?? (frontier ? 'protectorate' : inherited?.vassalKind) ?? 'submit';
            if (c.vassalKind === 'protectorate') {
                if (inherited?.protectorate && !c.vassalKindOverride && !leader.regimeOverride && !links[lord].cultureChanged)
                    c.protectorate = inherited.protectorate;
                else {
                    const term = G.CultureExt.frontierVassalTerm(libraryOf(leader), leader.constitution);
                    c.protectorate = { ...inherited?.protectorate, ...term, lord: leader.fromHistory ?? leader.p ?? lord };
                }
            }
            if (!G.AdminSys.canJoinConfederation(c)) continue;
            members[lord]++;
            if (row?.electorOverride != null) {
                if (typeof row.electorOverride !== 'boolean') throw Error('选侯设置无效，请重新选择');
                c.electorOverride = row.electorOverride;
            }
            if (c.electorOverride ?? inherited?.isElector) c.isElector = true;
        }
        for (let i = 0; i < countries.length; i++) {
            const c = countries[i], { lord, prior } = links[i];
            if (lord >= 0 || !members[i]) continue;
            const structure = c.constitution?.structure ?? G.Institutions.structureOf(c.constitution?.id);
            if (structure !== 'confederation' && (c.regimeOverride || !(prior?.confederation || prior?.personalUnion))) continue;
            if (members[i] >= 4) c.confederation = true;
            else c.personalUnion = true;
        }
        countries.forEach((c, i) => {
            const { lord, prior } = links[i];
            if (!countries[lord]?.confederation) delete c.isElector;
            // 原有政体名可能含旧宗主授予的称谓。尊重手定制度和解除附庸时已还原的政体。
            if (c.regimeOverride || c.protectorate === prior?.protectorate) return;
            if (c.protectorate)
                c.formLabel = G.AdminSys.subjectLabel('protectorate') + ' · ' + c.protectorate.label;
            else if (prior?.protectorate && c.formLabel === prior.formLabel)
                c.formLabel = c.constitution ? G.Institutions.localizedLabel(c.constitution, libraryOf(c)).label
                    : G.AdminSys.regimeName(c.regime);
        });
    }
    // Assemble the present directly from all five full-resolution editor layers.
    function fromDraft(world: any, input: any, geography: any) {
        const { W, H, N, era, admin, cellKm } = geography, absent = new Int16Array(N).fill(-1), P = world.P;
        const Cv = { W, H, era, admin, cellKm, land: geography.land, ice: geography.ice, agri: geography.agri, hab: geography.hab, oceanCoast: geography.oceanCoast,
            country: absent, province: absent, culture: absent, language: absent, religion: absent, species: absent, tribe: absent, jimi: absent, nominal: absent,
            countries: [], provinces: [], cultures: [], languages: [], religions: [], cities: [], tribes: [], jimis: [], speciesLibraries: G.HumanRules.species(world.cfg), forts: [], bridges: [], riverNames: [], labels: [], symbols: [], routes: [],
            plates: P.plates.map((p: any, i: any) => ({ name: '板块 ' + (i + 1), x: (p.lon + 180) * P.W / 360, y: (90 - p.lat) * P.H / 180, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental })),
            libs: G.NameGen.libraries(world.cfg).map((l: any) => ({ id: l.id, label: l.label, style: l.style, mode: l.mode, x: l.x?.city ? { city: l.x.city } : undefined, cat: l.cat, base: l.base, c: l.c, ...l.n })),
            popDensity: new Float32Array(N), gov: new Uint8Array(N), govDays: new Float32Array(N).fill(Infinity),
            stats: { worldName: input.name, cellKm, era, eraLabel: admin.label, popRange: [0, 0], supportRange: [0, 0], tribes: 0, jimis: 0, bridges: 0 } };
        const present = prepare({ ...world, authoredGeography: geography, potential: geography, Cv }, input);
        delete present.historyCv;
        return present;
    }
    function prepare(world: any, input: any) {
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
        const maps: any = {};
        const tables: any = {};
        const fine: any = {};
        const coarse: any = {};
        const previous: any = {};
        // sourceIndex addresses the original historical table; newly created entries use their stable creation ID.
        function previousIndex(list: any, e: any) {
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
            return world.historyCv ? list.findIndex((c: any) => c.baseIndex == null && c.creation === (e.sourceCreation ?? e.id)) : -1;
        }
        const samePosition = (s: any, x: any, y: any) => { if (!s)
            return false; const dx = Math.abs((((s.x - x) % P.W) + P.W) % P.W); return Math.min(dx, P.W - dx) < 0.011 && Math.abs(s.y - y) < 0.011; };
        for (const k of K) {
            const list = input[T[k]], L = H.layers[k];
            if (!Array.isArray(list) || !L || L.length !== N)
                throw Error('人文底稿缺少完整' + k + '图层');
            const map = maps[k] = new Map(), prior = old[T[k]] || [], indices: any[] = previous[k] = [];
            tables[k] = list.map((e, i) => { if (!Number.isInteger(e.id) || e.id < 0 || map.has(e.id))
                throw Error('人文条目标识无效'); map.set(e.id, i); const j = indices[i] = previousIndex(prior, e), src = j >= 0 ? prior[j] : null; const { id, sourceIndex, sourceCreation, src: source, ...props } = e; return Object.assign({}, src || {}, props, { creation: sourceCreation ?? id, baseIndex: Number.isInteger(sourceIndex) && sourceIndex >= 0 ? sourceIndex : null }); });
        }
        const canUse = G.HumanRules.cultureAccess(world.cfg);
        const owners = tables.culture.map((c: { species: string; name: string; libraryId?: string }) => {
            if (c.libraryId && !canUse(c.libraryId, c.species))
                throw Error('文明「' + c.name + '」不能使用其他种族的专属文化，请重新选择。');
            return G.HumanRules.cultureSpecies(old.speciesLibraries, c);
        });
        if (tables.religion.length) {
            const libraries = G.ReligionLibrary.selected(world.cfg);
            tables.religion.forEach((row: any, i: any) => {
                const lib = G.ReligionLibrary.resolve(libraries, row), prior = old.religions[previous.religion[i]];
                // 原本的教派保留自身沿革，作者换库或修改类型后同步更新教义与词条。
                if (!prior || prior.lib !== lib.id || prior.type !== row.type)
                    Object.assign(row, G.ReligionLibrary.attributes(lib, row.type, i));
            });
        }
        input.languages.forEach((e: any, i: any) => { if (e.culture == null) {
            tables.language[i].culture = null;
            return;
        } const c = maps.culture.get(e.culture); if (c === undefined)
            throw Error('语言「' + e.name + '」所属文明不存在'); tables.language[i].culture = c; });
        for (const k of K) {
            const L = H.layers[k], F = fine[k] = new Int16Array(N), m = maps[k], oldF = old[k + 'F'];
            for (let i = 0; i < N; i++) {
                if (!H.land[i]) {
                    F[i] = (oldF && oldF[i] < -1) ? oldF[i] : -2;
                    continue;
                }
                const id = L[i];
                if (id >= 0 && !m.has(id))
                    throw Error('人文图层引用了不存在的条目');
                F[i] = id < 0 ? id : m.get(id);
            }
            coarse[k] = new Int16Array(vW * vH);
        }
        G.Creation.syncHumanCoarse({ W: vW, H: vH, layers: coarse, human: { ...H, layers: fine },
            provinces: input.provinces.map((e: any, id: any) => ({ id, country: maps.country.get(e.country) })) });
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
        const oldToNew: any = {};
        for (const k of K) {
            const prior = old[T[k]] || [], map = oldToNew[k] = new Int32Array(prior.length).fill(-1);
            input[T[k]].forEach((_e: unknown, i: number) => { const j = previous[k][i]; if (j >= 0)
                map[j] = i; });
        }
        const oldCountryToNew = oldToNew.country;
        const base = world.historyCv || old;
        // 自然推演的影响力图用粗格与渐变着色。进入编辑时投影到细格，不代表整层都被手绘过。
        const influence = ['culture', 'language', 'religion'].filter(k => !world.authoredGeography &&
            base[k] && !base[k + 'F'] &&
            base[T[k]].every((_: unknown, i: number) => tables[k][i]?.baseIndex === i));
        const projected = G.Borders.projectLayers(base, H.land, P.W, influence);
        const bySource: any = {};
        for (const {layer} of G.Creation.COUNTRY_LINKS) {
            const ids = bySource[layer] = new Map();
            input[T[layer]].forEach((e: { sourceIndex?: number }, i: number) => { if (Number.isInteger(e.sourceIndex)) ids.set(e.sourceIndex, i); });
        }
        const baseCountryToNew = bySource.country;
        let territoryChanged = !old.countryF;
        const affectedCountries = new Set<number>();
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
            const e = input.countries[i], c = countries[i], original = Number.isInteger(e.sourceIndex) ? base.countries[e.sourceIndex] : null;
            G.AdminSys.applyRegime(c, original, e, world.cfg);
            for (const {layer,field,current,selected,label} of G.Creation.COUNTRY_LINKS) {
                const origin = original?.[current] ?? original?.[field];
                // 重推后，原先的附庸可能已独立。已匹配到历史国家时，不能再补回旧草稿的自动宗主。
                // 无历史来源的手绘国家沿用草稿关系，手动指定的宗主仍由下方覆盖。
                const inherited = bySource[layer].get(origin) ??
                    (field === 'liege' && original ? -1 : maps[layer].get(e[current]) ?? -1);
                delete c[selected];
                delete c[current];
                c[field] = inherited;
                if (e[selected] != null) {
                    const chosen = e[selected] === -1 ? -1 : maps[layer].get(e[selected]);
                    if (chosen === undefined) throw Error('国家「'+e.name+'」指定的'+label+'不存在');
                    c[current] = inherited;
                    c[field] = c[selected] = chosen;
                }
            }
            c.culture = c.civ;
            if (c.liege < 0) delete c.liege;
            if (!c.regimeOverride && c.form === 'vassal' && !(c.liege >= 0)) {
                const baseReg = c.regime && c.regime !== 'vassal' ? c.regime : 'monarchy';
                c.form = baseReg === 'republic' ? 'republic' : baseReg === 'theo' ? 'theocracy' : baseReg === 'nomad' ? 'nomadic' : baseReg === 'city' ? 'cityRepublic' : baseReg === 'chief' ? 'chiefdom' : 'monarchy';
                c.formLabel = G.AdminSys.regimeName(baseReg);
            }
            if (affectedCountries.has(i)) delete c.gradCell;
            const last = old.countries[previous.country[i]];
            const renamed = last && e.name !== last.name;
            if (e.nameOverride === e.name || (renamed && !last.protectorate && e.name !== original?.name))
                c.nameOverride = e.name;
            else delete c.nameOverride;
            if (!c.short || renamed) {
                c.short = e.name.replace(/(王国|帝国|公国|联邦|共和国|汗国|王朝|城邦)$/, '') || e.name;
                c.bare = c.short;
            }
            if (c.allies)
                c.allies = c.allies.map((j: number) => oldToNew.country[j]).filter((j: number) => j >= 0);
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
        if (G.Creation.liegeCycle(countries.map((e: { liege?: number }, id: number) => ({ id, currentLiege: e.liege }))) != null)
            throw Error('宗主国不能形成循环，请检查国家关系');
        const links = countries.map((c: { liege?: number; civ: number }, i: number) => {
            const row = input.countries[i], prior = base.countries[row.sourceIndex];
            const cultureChanged = tables.culture[c.civ]?.libraryId !== base.cultures[prior?.civ]?.libraryId;
            return { lord: c.liege ?? -1, prior, row, cultureChanged, sameLord: c.liege === baseCountryToNew.get(prior?.liege) };
        });
        resolveSubjects(countries, links, tables.culture, base.hist?.LIBS ?? G.NameGen.libraries(world.cfg));
        // 所有宗主的文明和制度均已落定。只改现世显示，不把建制后缀写回底稿或早年的国号。
        for (let i = 0; i < countries.length; i++) {
            const c = countries[i], { prior } = links[i], last = old.countries[previous.country[i]];
            if (c.nameOverride || !(c.protectorate || prior?.protectorate || last?.protectorate)) continue;
            if (c.protectorate && c.protectorate === prior?.protectorate && c.name === prior.name) continue;
            const stem = G.Creation.frontierStem(c.name, prior?.short ?? last?.short);
            if (c.protectorate) c.name = G.AdminSys.frontierName(stem, { kind: 'protectorate', protectorate: c.protectorate });
            else if (prior && !prior.protectorate) c.name = prior.name;
            else if (c.name === prior?.name || c.name === last?.name) c.name = stem;
            c.short = stem;
            c.bare = G.CultureExt.bareName(stem);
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
        const remap = (k: any, v: any) => v >= 0 ? (oldToNew[k][v] ?? -1) : -1;
        const oldAt = (k: string, f: number) => { const a = old[k + 'F'] || projected[k]; if (a)
            return a[f]; const x = f % P.W, y = (f / P.W) | 0; return old[k]?.[(y >> 1) * vW + (x >> 1)] ?? -1; };
        function labelsAt(src: any, f: any) {
            const labels: any = {};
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
        function cityLabels(src: any, fx: any, fy: any) {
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
        const cityIds = new Map(), citySources: any[] = [], oldCityToNew = new Int32Array((old.cities || []).length).fill(-1);
        const cities = input.cities.map((e: any, i: any) => {
            if (cityIds.has(e.id))
                throw Error('城市标识重复');
            cityIds.set(e.id, i);
            const j = previousIndex(old.cities, e), src = j >= 0 ? old.cities[j] : null, x = e.x * 2, y = e.y * 2;
            if (j >= 0 && oldCityToNew[j] < 0)
                oldCityToNew[j] = i;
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
            if (e.pop != null && (!Number.isSafeInteger(pop) || pop < 0 || pop > 1_000_000_000))
                throw Error('城市「' + e.name + '」的人口必须是 0 至 10 亿之间的整数');
            const grade = !world.authoredGeography && Number.isFinite(pop)
                ? { populationTier: G.HistoryAdministration.populationTier(pop) } : {};
            return Object.assign({}, src || {}, labels, grade, { x, y, name: e.name, tier: size, pop, type, creation: e.sourceCreation ?? e.id, baseIndex: Number.isInteger(e.sourceIndex) && e.sourceIndex >= 0 ? e.sourceIndex : null, capital: undefined, seat: undefined });
        });
        // Resolve missing historical labels for a nominated seat on its own land.
        input.provinces.forEach((e: any, p: any) => {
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
        const originalCity = (i: any) => Number.isInteger(input.cities[i].sourceIndex) ? base.cities[input.cities[i].sourceIndex] : null;
        const originalCapital = (i: any) => { const s = originalCity(i), e = input.cities[i]; return !!(s && s.capital !== undefined && samePosition(s, e.x * 2, e.y * 2)); };
        const capitalMatches = (i: any) => { const s = originalCity(i); return !!(s && baseCountryToNew.get(s.capital) === cities[i].country); };
        input.cities.forEach((e: any, i: any) => { const c = cities[i]; if (e.capital && c.country >= 0) {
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
        if (input.inheritCapitals) {
            const best = new Int32Array(countries.length).fill(-1);
            cities.forEach((city: any, i: any) => {
                const k = city.country;
                if (k < 0 || countries[k].capital >= 0 || city.tier === 'site' || city.ruined || !(city.pop > 0)) return;
                const previous = base.countries[countries[k].baseIndex]?.capital;
                const incumbent = cities[best[k]];
                if (!incumbent || city.baseIndex === previous ||
                    (incumbent.baseIndex !== previous && city.pop > incumbent.pop)) best[k] = i;
            });
            best.forEach((i,k) => {
                if (i < 0) return;
                countries[k].capital = i;
                cities[i].capital = k;
                if (cities[i].baseIndex !== base.countries[countries[k].baseIndex]?.capital)
                    countries[k].capitalReason = '原都城已不在本国有效聚落中，由境内人口最多的城镇接替';
            });
        }
        const requiredSeats = new Set(world.authoredGeography ? [] : input.requiredSeatIds || []);
        const localSeat = (city: any, p: any) => city && city.prov === p && city.country === provinces[p]?.country && city.tier !== 'site';
        const firstCity = new Int32Array(provinces.length).fill(-1);
        cities.forEach((city: any, i: any) => {
            const p = city.prov;
            if (p >= 0 && firstCity[p] === -1 && localSeat(city, p))
                firstCity[p] = i;
        });
        function seatError(j: any, message: any) {
            const p = input.provinces[j], cell = provinceLandCell[j], error = Error('省份「' + p.name + '」' + message);
            return Object.assign(error, { provinceSeat: { provinceId: p.id, point: cell >= 0 ? [(cell % P.W + .5) / 2, (Math.floor(cell / P.W) + .5) / 2] : null } });
        }
        input.provinces.forEach((e: any, j: any) => {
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
        (old.cities || []).forEach((site: any, i: any) => { if (site.tier !== 'site' || citySources.includes(site))
            return; const x = ((Math.floor(site.x) % P.W) + P.W) % P.W, y = Math.max(0, Math.min(P.H - 1, Math.floor(site.y))), f = y * P.W + x; const ni = cities.length; oldCityToNew[i] = ni; cities.push(Object.assign({}, site, H.land[f] ? labelsAt(site, f) : cityLabels(site, x, y), { baseIndex: world.historyCv ? site.baseIndex : i })); });
        const remapCity = (idx: any) => Number.isInteger(idx) && idx >= 0 && idx < oldCityToNew.length ? oldCityToNew[idx] : -1;
        const remapRel = (idx: any) => Number.isInteger(idx) && idx >= 0 ? (oldToNew.religion[idx] ?? -1) : -1;
        const wonders = old.wonders ? old.wonders.map((w: any) => w && w.city != null && w.city >= 0 ? { ...w, city: remapCity(w.city) } : w) : old.wonders;
        const works = old.works ? old.works.map((wk: any) => !wk ? wk : {
            ...wk,
            ...(wk.city != null && wk.city >= 0 ? { city: remapCity(wk.city) } : {}),
            ...(Array.isArray(wk.segs) ? { segs: wk.segs.map((seg: any) => !seg || !Array.isArray(seg.cities) ? seg : { ...seg, cities: seg.cities.map(remapCity).filter((ci: number) => ci >= 0) }) } : {})
        }) : old.works;
        const naturals = old.naturals ? old.naturals.map((nt: any) => {
            if (!nt) return nt;
            const nextNt: any = { ...nt };
            if (nt.city != null && nt.city >= 0) nextNt.city = remapCity(nt.city);
            if (Array.isArray(nt.cities)) nextNt.cities = nt.cities.map(remapCity).filter((ci: number) => ci >= 0);
            if (nt.holyRel != null && nt.holyRel >= 0) nextNt.holyRel = remapRel(nt.holyRel);
            if (Array.isArray(nt.holy)) nextNt.holy = nt.holy.map((hItem: any) => hItem && hItem.rel != null && hItem.rel >= 0 ? { ...hItem, rel: remapRel(hItem.rel) } : hItem).filter((hItem: any) => !hItem || hItem.rel == null || hItem.rel >= 0);
            return nextNt;
        }) : old.naturals;
        const heritage = old.heritage ? old.heritage.map((he: { city?: number; mergedCity?: number; rel?: number; [k: string]: unknown } | null) => {
            if (!he) return he;
            const nextHe = { ...he };
            if (typeof he.city === 'number' && he.city >= 0) nextHe.city = remapCity(he.city);
            if (typeof he.mergedCity === 'number' && he.mergedCity >= 0) nextHe.mergedCity = remapCity(he.mergedCity);
            if (typeof he.rel === 'number' && he.rel >= 0) nextHe.rel = remapRel(he.rel);
            return nextHe;
        }) : old.heritage;
        const forts = Array.isArray(old.forts) ? old.forts.map((ft: { statusLog?: unknown[]; [k: string]: unknown } | null) => {
            if (!ft || !Array.isArray(ft.statusLog)) return ft;
            return {
                ...ft,
                statusLog: ft.statusLog.map((row: unknown) => {
                    if (!Array.isArray(row) || row.length < 4 || typeof row[3] !== 'number' || row[3] < 0) return row;
                    const nextRow = row.slice();
                    nextRow[3] = remapCity(row[3]);
                    return nextRow;
                })
            };
        }) : old.forts;
        const oldRailLinks = Array.isArray(old.railLinks) ? old.railLinks : null;
        const oldRailLines = (old.roads && Array.isArray(old.roads.rail)) ? old.roads.rail : [];
        let railLinks = old.railLinks;
        let remappedRailLines = oldRailLines;
        if (oldRailLinks) {
            const nextLinks: any[] = [], nextLines: any[] = [];
            oldRailLinks.forEach((lk: any, idx: number) => {
                const a = remapCity(lk.a), b = remapCity(lk.b);
                if (a >= 0 && b >= 0) {
                    nextLinks.push({ ...lk, a, b });
                    if (idx < oldRailLines.length) nextLines.push(oldRailLines[idx]);
                }
            });
            railLinks = nextLinks;
            remappedRailLines = nextLines;
        }
        // 有历史的世界沿用推演统计门槛。镇的地图符号会在居民流失后保留。
        for (const city of cities) {
            if (city.country >= 0 && city.tier !== 'site' && (world.authoredGeography || city.pop >= G.HistoryAdministration.minTownPopulation))
                countries[city.country].cities++;
        }
        if (!Array.isArray(input.roads) || !Array.isArray(input.waterways))
            throw Error('人文底稿缺少完整道路与水路');
        const roads: any = { trunk: [], regional: [], local: [], sea: [], seaTrunk: [], rail: remappedRailLines, river: (old.roads && old.roads.river) || [], riverTrunk: (old.roads && old.roads.riverTrunk) || [] };
        // Keep editing provenance alongside the rendered geometry, in the same order.
        // City references use the published city indices, not transient draft IDs.
        const roadSources: any = { trunk: [], regional: [], local: [], sea: [] };
        const validRoadCoordinates = (pts: any) => Array.isArray(pts) && pts.length >= 4 && pts.length % 2 === 0 &&
            pts.every((n, i) => Number.isFinite(n) && (i % 2 === 0 || n >= 0 && n < vH));
        const addRoad = (r: any, water: any) => {
            if (!validRoadCoordinates(r.pts))
                throw Error('路线坐标无效');
            const line = Float32Array.from(r.pts, (v: any) => v * 2);
            const key = water ? 'sea' : r.cls === 'trunk' || r.cls === 'local' ? r.cls : 'regional';
            const source: any = { src: r.src || 'unknown', cityA: cityIds.get(r.a) ?? null, cityB: cityIds.get(r.b) ?? null, needsRebuild: !!r.needsRebuild };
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
        input.roads.forEach((r: any) => addRoad(r, false));
        input.waterways.forEach((r: any) => addRoad(r, true));
        const sameLines = (a: any, b: any) => a.length === b.length && a.every((line: any, i: any) => line.length === b[i].length && line.every((v: any, j: any) => v === b[i][j]));
        const changedRoads = ['trunk', 'regional', 'local', 'sea', 'seaTrunk'].some(k => !sameLines(roads[k], old.roads?.[k] || []));
        const stats = Object.assign({}, old.stats, { countries: countries.length, looseCountries: countries.filter((c: any) => c.gradKm).length, provinces: provinces.length, settlements: cities.length });
        const Cv = Object.assign({}, old, { countries, provinces, cultures: tables.culture, languages: tables.language, religions: tables.religion, cities, stats,
            wonders, works, naturals, heritage, forts, ...(railLinks !== undefined ? { railLinks } : {}),
            country: coarse.country, province: coarse.province, culture: coarse.culture, language: coarse.language, religion: coarse.religion,
            countryF: fine.country, provinceF: fine.province, cultureF: fine.culture, languageF: fine.language, religionF: fine.religion, roads, roadSources, bridges: changedRoads ? [] : old.bridges, nominal: Int16Array.from(coarse.country) });
        // 只为实际手绘的细格记录覆盖范围。保留原始海岸采样和未改动的影响力渐变。
        delete Cv.influenceEdits;
        for (const k of influence) {
            const layer = fine[k], original = projected[k];
            let mask: Uint8Array | undefined;
            Cv[k] = base[k];
            for (let f = 0; f < N; f++) {
                if (!H.land[f] || layer[f] === original[f]) continue;
                if (!mask) {
                    mask = new Uint8Array(N);
                    (Cv.influenceEdits ||= {})[k] = mask;
                    Cv[k] = base[k].slice();
                }
                mask[f] = 1;
                const cell = (Math.floor(f / P.W) >> 1) * vW + ((f % P.W) >> 1);
                Cv[k][cell] = coarse[k][cell];
            }
            if (!mask) delete Cv[k + 'F'];
            for (const [j, row] of tables[k].entries()) {
                if (input[T[k]][j].color) row.colorIsDisplay = true;
            }
        }
        // History and its original simulation data are intentionally shared and never modified.
        // 完全自定义地图没有历史人口账本，按手工文明显示创始种族。
        if (world.authoredGeography) {
            const owner = (i: any) => i >= 0 ? owners[i] : -1;
            Cv.species = Int16Array.from(Cv.culture, owner);
            Cv.speciesF = Int16Array.from(Cv.cultureF, owner);
        }
        return Object.assign({}, world, { Cv, historyCv: world.historyCv || old });
    }
    function exportRoads(Cv: any, exportedCityIndex: any, defaultSource: any) {
        const roadSources = new Map();
        if (Cv.roadSources)
            for (const key of ['trunk', 'regional', 'local', 'sea'])
                (Cv.roads[key] || []).forEach((line: any, i: any) => { const source = Cv.roadSources[key]?.[i]; if (source)
                    roadSources.set(line, source); });
        // Carry native settlement identities through export, including crossings of
        // the map seam. A junction is deliberately left without a city identity.
        if (Cv.hist) {
            const sources = (records: any) => {
                for (const r of records || []) {
                    r.lines.forEach((line: any, i: any) => { if (!roadSources.has(line))
                        roadSources.set(line, { src: 'auto', cityA: i === 0 ? r.sa : null, cityB: i === r.lines.length - 1 ? r.sb : null }); });
                }
            };
            sources(Cv.hist.roads);
            sources(Cv.hist.seaLanes);
        }
        const lines = (arr: any, cls: any, kind: any) => (arr || []).map((l: any) => { const pts = []; for (let k = 0; k < l.length; k += 2)
            pts.push(l[k] / 2, l[k + 1] / 2); const source = roadSources.get(l); return Object.assign({ kind, cls, pts, src: defaultSource }, source ? { src: source.src, ...(source.knots && { knots: source.knots.slice() }), cityA: exportedCityIndex.get(source.cityA) ?? null, cityB: exportedCityIndex.get(source.cityB) ?? null, needsRebuild: source.needsRebuild } : {}); });
        return [].concat(lines(Cv.roads.trunk, 'trunk', 'land'), lines(Cv.roads.regional, 'regional', 'land'), lines(Cv.roads.local, 'local', 'land'), lines(Cv.roads.seaTrunk, 'trunk', 'water'), lines((Cv.roads.sea || []).filter((l: any) => !(Cv.roads.seaTrunk || []).includes(l)), 'regional', 'water'));
    }
    // 城市按原始或当前归属分别入账。热力图只在边界实际变化时，为各旧国的农村人口分摊提供权重。
    function reconcile(world: any, base: any, geography: any, countriesChanged: any) {
        const cv = world.Cv, { W, H } = world.P;
        const urban = (group: any) => {
            const sum = new Float64Array(group.countries.length + 1);
            for (const city of group.cities) if (city.tier !== 'site' && city.pop > 0)
                sum[city.country >= 0 ? city.country : group.countries.length] += city.pop;
            return sum;
        };
        const before = urban(base), current = urban(cv);
        const rural = base.countries.map((c: any,k: any) => Math.max(0, c.pop - before[k]));
        const unclaimed = rural.length, to = new Int32Array(unclaimed).fill(-1);
        rural.push(Math.max(0, base.stats.population - before[unclaimed] - base.countries.reduce((n: any,c: any) => n + c.pop, 0)));
        const totals = current.slice();
        cv.countries.forEach((country: any,i: any) => {
            if (country.baseIndex != null) to[country.baseIndex] = i;
        });
        if (!countriesChanged) {
            cv.countries.forEach((country: any,i: any) => {
                const old = base.countries[country.baseIndex];
                if (!old) return;
                country.area = old.area;
                country.pop = Math.max(current[i], old.pop + current[i] - before[country.baseIndex]);
            });
        } else {
            const slices = rural.map(() => new Map()), area = new Float64Array(cv.countries.length);
            const R = base.hist.R;
            const hasBaseCountryF = !!base.countryF;
            for (let y=0; y<H; y++) {
                const km = 2*Math.PI*R*R/W * (Math.cos(Math.PI*y/H) - Math.cos(Math.PI*(y+1)/H));
                const cy = y >> 1;
                for (let x=0; x<W; x++) {
                    const f = y*W+x;
                    const ci = cy * base.W + (x >> 1);
                    const old = hasBaseCountryF
                        ? base.countryF[f]
                        : (base.land && !base.land[ci] ? -2 : (base.country ? base.country[ci] : -2));
                    const next = cv.countryF[f];
                    if (next >= 0) area[next] += km;
                    if (old < -1) continue;
                    const from = old < 0 ? unclaimed : old, dest = next < 0 ? cv.countries.length : next;
                    const pieces = slices[from];
                    let piece = pieces.get(dest);
                    if (!piece) pieces.set(dest, piece = { dest, km:0, weight:0 });
                    piece.km += km;
                    piece.weight += km * base.popDensity[ci];
                }
            }
            // 无主区单列；每个原属国独立按最大余数法分配整数，未改界的国账不参与全局缩放。
            slices.forEach((map: any,k: any) => {
                const pieces = [...map.values()];
                if (!pieces.length) {
                    if (to[k]>=0) totals[to[k]] += rural[k];
                    return;
                }
                const key = pieces.some(p=>p.weight>0) ? 'weight' : 'km';
                const sum = pieces.reduce((n,p)=>n+p[key],0);
                let left = rural[k];
                for (const p of pieces) {
                    const quota = rural[k]*p[key]/sum, whole = Math.floor(quota);
                    totals[p.dest] += whole;
                    left -= whole;
                    p.remainder = quota-whole;
                }
                pieces.sort((a,b)=>b.remainder-a.remainder || a.dest-b.dest);
                for (let i=0; i<left; i++) totals[pieces[i].dest]++;
            });
            cv.countries.forEach((country: any,i: any) => {
                country.area = Math.round(area[i]);
                country.pop = totals[i];
            });
        }
        if (geography) {
            // 历史中的工程记录及原工址不可被重算覆写。陆地被淹后停止套用原地改良。
            const h = base.hist, { Pol, R } = world.Hc;
            const eligible = (i: number) => Boolean(geography.domain[i] && !geography.ice[i]);
            const lost = new Set<unknown>();
            const works = Pol.worksRaw.map((w: Record<string, unknown> & { segs: Array<Record<string, unknown>> }) => ({ ...w, segs:w.segs
                .filter((s) => {
                    if (!Number.isInteger(s['siteCell']) || eligible(s['siteCell'] as number)) return true;
                    lost.add(s['sourceId']);
                    return false;
                })
                .map((s)=>({...s})) }));
            const sourceWorks = Array.isArray(cv.works) ? cv.works : base.works;
            cv.works = lost.size && Array.isArray(sourceWorks) ? sourceWorks.map((w: Record<string, unknown> & { segs?: Array<Record<string, unknown>> }) => {
                if (!w?.segs?.some((s) => lost.has(s['sourceId']))) return w;
                return { ...w, segs:w.segs.map((s) => lost.has(s['sourceId']) ? { ...s, siteLost:true } : s) };
            }) : sourceWorks;
            const terrain = { ...h, ...geography, pot:geography.agri,
                oasisSites:(h.oasisSites || []).filter((s: { cell: number })=>eligible(s.cell)) };
            const { agriculture } = G.HistoryWorksSim.shapeLand(terrain, R, works);
            cv.agri = agriculture;
            cv.cultivated = Float32Array.from(agriculture, (value: number, i: number) => Math.max(0, value-geography.agri[i]));
        }
    }

    G.CreationCurrent = { prepare, fromDraft, exportRoads, reconcile, resolveSubjects };
})(typeof self !== 'undefined' ? self : this);
