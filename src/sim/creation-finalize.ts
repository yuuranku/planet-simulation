/* Apply confirmed full-resolution creation layers after an explicit historical simulation. */
(function (G: any) {
    'use strict';
    const K = ['country', 'province', 'culture', 'language', 'religion'];
    const T: Record<string, string> = { country: 'countries', province: 'provinces', culture: 'cultures', language: 'languages', religion: 'religions' };
    function apply(world: any, creation: any, full: any, recomputeAutoHuman: any, generatedProvinces: any) {
        if (!creation || !full || !full.human)
            throw new Error('历史重推缺少完整创作人文底稿');
        const { P, Cv } = world, N = P.W * P.H, H = full.human;
        if (H.W !== P.W || H.H !== P.H || !H.land || H.land.length !== N)
            throw new Error('历史重推的人文网格与世界不一致');
        const hasTableData = (k: string): boolean => {
            if (K.includes(k)) {
                const list = full[T[k]];
                return Array.isArray(list) && list.length > 0;
            }
            if (k === 'cities') return Array.isArray(full.cities) && full.cities.length > 0;
            if (k === 'roads') return Array.isArray(full.roads) && full.roads.length > 0;
            if (k === 'waterways') return Array.isArray(full.waterways) && full.waterways.length > 0;
            return true;
        };
        const retained = G.Creation.retainedLayers(full, (k: string) => {
            const mode = full.modes[k];
            if (!hasTableData(k)) return false;
            return mode === 'manual' || mode === 'edited' ||
                (mode === 'auto' && !recomputeAutoHuman && Object.hasOwn(creation.layers,k));
        });
        const selected = (k: string) => {
            if (K.includes(k)) return retained.has(k);
            if (!hasTableData(k)) return false;
            const mode = full.modes[k];
            return mode === 'manual' || mode === 'edited' ||
                (mode === 'auto' && !recomputeAutoHuman && Object.hasOwn(creation,k));
        };
        const land = Uint8Array.from(H.land);
        if (P.elev)
            for (let i = 0; i < N; i++)
                land[i] = P.elev[i] > 0 && !(world.Hy && world.Hy.lake[i]) ? 1 : 0;
        const input: any = { human: { W: P.W, H: P.H, land, layers: {} } };
        const copied = (k: any, i: number) => Object.assign({}, Cv[T[k]][i], { id: i, sourceIndex: i, sourceCreation: Cv[T[k]][i].creation ?? null });
        const matchHistory = (entries: any, e: any) => { const i = (entries || []).findIndex((x: any) => x.creation === e.id); return Object.assign({}, e, { sourceIndex: i >= 0 ? i : null, sourceCreation: null }); };
        const countrySelected = selected('country'), provinceSelected = selected('province');
        const generated = K.filter(k => !selected(k) && (k !== 'province' || !countrySelected));
        const fields = G.Borders.projectLayers(Cv, land, P.W, generated);
        for (const k of K) {
            if (k === 'province')
                continue;
            const list = full[T[k]], src = H.layers && H.layers[k];
            if (selected(k)) {
                if (!Array.isArray(list) || !src || src.length !== N)
                    throw new Error('创作底稿缺少完整' + k + '图层');
                input[T[k]] = list.map(e => matchHistory(Cv[T[k]], e));
                input.human.layers[k] = Int16Array.from(src);
            }
            else {
                input[T[k]] = (Cv[T[k]] || []).map((_: any, i: number) => copied(k, i));
                input.human.layers[k] = fields[k];
            }
        }
        const cultureSelected = selected('culture'), languageSelected = selected('language');
        if (languageSelected && !cultureSelected) {
            const cultureByCreation = new Map(Cv.cultures.map((c: any, i: number) => [c.creation, i]).filter(([id]: any) => id != null));
            for (const l of input.languages)
                if (l.culture != null) {
                    const i = cultureByCreation.get(l.culture);
                    if (i === undefined)
                        throw new Error('语言「' + l.name + '」所属文明未对应到重推后的文明，请同时保留该文明图层');
                    l.culture = i;
                }
        }
        else if (!languageSelected && cultureSelected) {
            const cultureBySource = new Map(input.cultures.filter((c: any) => Number.isInteger(c.sourceIndex)).map((c: any) => [c.sourceIndex, c.id]));
            for (const l of input.languages)
                l.culture = l.culture == null ? null : (cultureBySource.get(l.culture) ?? null);
        }
        if (countrySelected) {
            for (const {layer,selected:key,current,label} of G.Creation.COUNTRY_LINKS) {
                if (selected(layer)) continue;
                const lookup = new Map(input[T[layer]].filter((e: any)=>e.creation!=null).map((e: any)=>[e.creation,e.id]));
                for (const c of input.countries) {
                    if (c[current] != null) c[current] = lookup.get(c[current]) ?? null;
                    if (c[key] == null || c[key] === -1) continue;
                    if (!lookup.has(c[key])) throw Error('国家「'+c.name+'」指定的'+label+'未参与推演');
                    c[key] = lookup.get(c[key]);
                }
            }
        }
        const originalCountry = new Map();
        for (let i = 0; i < (Cv.countries || []).length; i++) {
            const c = Cv.countries[i], byCreation = full.countries.find((e: any) => e.id === c.creation);
            if (byCreation)
                originalCountry.set(byCreation.id, i);
        }
        if (provinceSelected) {
            if (!H.layers.province || H.layers.province.length !== N || !Array.isArray(full.provinces))
                throw new Error('创作底稿缺少完整省份图层');
            input.provinces = full.provinces.map((e: any) => { const p = matchHistory(Cv.provinces, e); if (!countrySelected) {
                const k = originalCountry.get(p.country);
                if (k === undefined)
                    throw new Error('手工省份所属国家未对应到重推后的国家');
                p.country = k;
            } return p; });
            input.human.layers.province = Int16Array.from(H.layers.province);
            const owner = new Map(input.provinces.map((p: any) => [p.id, p.country]));
            for (let i = 0; i < N; i++) {
                const p = input.human.layers.province[i];
                if (land[i] && p >= 0 && owner.get(p) !== input.human.layers.country[i])
                    throw new Error('手工省份与重推后的国界不一致，请同时保留国家图层或调整省界');
            }
        }
        else if (!countrySelected) {
            input.provinces = (Cv.provinces || []).map((_: any, i: number) => copied('province', i));
            input.human.layers.province = fields.province;
        }
        else {
            const plan = generatedProvinces;
            if (!plan && input.countries.length)
                throw Error('生成世界缺少当前国界下的省份划分');
            input.provinces = plan ? plan.provinces.map((p: any, id: number) => matchHistory(Cv.provinces, { id, name: p.name, country: plan.countries[p.country].creation })) : [];
            const provLayer = plan ? Int16Array.from(plan.human.layers.province) : new Int16Array(N).fill(-1);
            // 魔法塑形改变海陆轮廓后，清理任何归属国家不匹配的边缘格防止收尾校验失败。
            const provCountry = new Map(input.provinces.map((p: { id: number; country: number }) => [p.id, p.country]));
            for (let i = 0; i < N; i++) {
                const pid = provLayer[i];
                if (pid >= 0 && (!land[i] || provCountry.get(pid) !== input.human.layers.country[i]))
                    provLayer[i] = -1;
            }
            input.human.layers.province = provLayer;
        }
        const citySelected = selected('cities');
        input.inheritCapitals = true;
        if (citySelected) {
            input.cities = (full.cities || []).map((e: any) => {
                const row = matchHistory(Cv.cities, e), city = Cv.cities[row.sourceIndex];
                if (city && (e.src === 'auto' || e.generated)) {
                    // 补全阶段只确定城址。没有手工修改的候选值应随历史结算。
                    if (e.src === 'auto' || e.pop === e.generated.pop) delete row.pop;
                    if (e.src === 'auto' || e.type === e.generated.type) delete row.type;
                    if (e.src === 'auto' || e.size === e.generated.size) row.size = city.tier;
                    if (e.src === 'auto') row.capital = false;
                }
                return row;
            });
            // 补全历史期间还会新建治所、都城。它们没有草稿 ID，仍须与终年城镇一同发布。
            if (recomputeAutoHuman) {
                const matched = new Set(input.cities.map((c: any) => c.sourceIndex));
                let next = input.cities.reduce((n: number,c: any) => Math.max(n, c.id + 1), 0);
                Cv.cities.forEach((c: any,i: number) => {
                    if (matched.has(i) || c.tier === 'site') return;
                    input.cities.push({ id: next++, sourceIndex: i, name: c.name,
                        x: c.x / 2, y: c.y / 2, size: c.tier });
                });
            }
        }
        else {
            const anchors: Map<any, any> = new Map((creation.cityAnchors || []).map((c: any) => [c.id, c]));
            let next = Cv.cities.length;
            for (const id of anchors.keys())
                next = Math.max(next, id + 1);
            input.cities = Cv.cities.map((c: any, i: number) => {
                const a = anchors.get(c.creation);
                return { id: i, sourceIndex: i, sourceCreation: c.creation ?? (anchors.has(i) ? next++ : i),
                    name: a?.name ?? c.name, x: c.x / 2, y: c.y / 2, size: a?.size ?? (c.tier === 'metropolis' ? 'metropolis' : c.tier === 'town' ? 'town' : 'city'),
                    capital: !!a?.capital && a.src !== 'auto', ...(a && a.src !== 'auto' && { pop: a.pop, type: a.type }) };
            });
        }
        // 模拟省份的治所按原城市索引映射；手工治所在重算城市后必须仍有对应城市。
        const cityBySource: Map<any, any> = new Map(input.cities.filter((c: any) => Number.isInteger(c.sourceIndex)).map((c: any) => [c.sourceIndex, c]));
        if (!provinceSelected)
            for (const p of input.provinces) {
                const seat = Cv.provinces[p.sourceIndex]?.seat, c = cityBySource.get(seat);
                p.seat = p.autoSeat = null;
                if (c) {
                    const x = ((Math.floor(c.x * 2) % P.W) + P.W) % P.W, y = Math.floor(c.y * 2);
                    if (input.human.layers.province[y * P.W + x] === p.id)
                        p.autoSeat = c.id;
                }
            }
        if (provinceSelected && !citySelected)
            for (const p of input.provinces)
                for (const field of ['seat', 'autoSeat'])
                    if (p[field] != null) {
                        const old = (full.cities || []).find((c: any) => c.id === p[field]), ci = old && (Cv.cities || []).findIndex((c: any) => c.creation === old.id);
                        const validLiving = ci != null && ci >= 0 && Cv.cities[ci]?.tier !== 'site';
                        if (!validLiving) {
                            // 历史推演中该治所可能毁灭为废墟或因地形变化迁址；降级为空由省内最大活城自动接替，不中断 98% 收尾。
                            p[field] = null;
                        }
                        else
                            p[field] = ci;
                    }
        const nativeCityIds: Map<any, any> = new Map([...cityBySource].map(([i, c]: any) => [i, c.id]));
        const lanes = !selected('roads') || !selected('waterways') ? G.CreationCurrent.exportRoads(Cv, nativeCityIds, 'auto') : [];
        const draftToCity: Map<any, any> = new Map();
        for (const [i, id] of nativeCityIds)
            if (Cv.cities[i].creation != null)
                draftToCity.set(Cv.cities[i].creation, id);
        for (const [key, kind] of [['roads', 'land'], ['waterways', 'water']]) {
            if (selected(key))
                input[key] = citySelected ? full[key] : full[key].map((r: any) => ({ ...r, a: draftToCity.get(r.a) ?? null, b: draftToCity.get(r.b) ?? null }));
            else
                input[key] = lanes.filter((r: any) => r.kind === kind).map((r: any) => ({ ...r, a: r.cityA, b: r.cityB }));
        }
        const next = G.CreationCurrent.prepare(world, input);
        // 没有锁定的图层继续使用历史推演原始数据，不由导出/导入时的采样重建。
        for (const k of K)
            if (!selected(k) && !(k === 'province' && countrySelected)) {
                next.Cv[k] = Cv[k];
                if (Cv[k + 'F'])
                    next.Cv[k + 'F'] = Cv[k + 'F'];
                else
                    delete next.Cv[k + 'F'];
                if (k === 'country')
                    next.Cv.countries = Cv.countries.map((old: any, i: number) => Object.assign({}, old, { creation: next.Cv.countries[i].creation, baseIndex: next.Cv.countries[i].baseIndex, capital: next.Cv.countries[i].capital, cities: next.Cv.countries[i].cities, area: next.Cv.countries[i].area, pop: next.Cv.countries[i].pop }));
                else if (k === 'province')
                    next.Cv.provinces = Cv.provinces.map((old: any, i: number) => Object.assign({}, old, { creation: next.Cv.provinces[i].creation, baseIndex: next.Cv.provinces[i].baseIndex, seat: next.Cv.provinces[i].seat }));
                else
                    next.Cv[T[k]] = Cv[T[k]].map((entry: any, i: number) => Object.assign({}, entry, { creation: next.Cv[T[k]][i].creation, baseIndex: next.Cv[T[k]][i].baseIndex }, k === 'language' ? { culture: next.Cv.languages[i].culture } : {}));
            }
        if (!countrySelected)
            next.Cv.nominal = Cv.nominal;
        if (!citySelected)
            for (let i = 0; i < next.Cv.cities.length; i++)
                if (Cv.cities[i] && Cv.cities[i].tier === 'site')
                    next.Cv.cities[i].tier = 'site';
        return next;
    }
    G.CreationFinalize = { apply };
})(typeof self !== 'undefined' ? self : this);
