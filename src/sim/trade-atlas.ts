/** 商路在推演时结算。地图读取该轮边界、成交和运输损耗，不按今天的国界推测过去。 */
interface TradeFood {
    foodProduction?: ArrayLike<number>;
    foodDemand: ArrayLike<number>;
    foodImport: ArrayLike<number>;
    farmBonus: ArrayLike<number>;
    links: TradeLink[];
    domesticLinks: TradeLink[];
    flows: FoodFlow[];
    domestic?: FoodDelivery[];
}
interface TradeAtlasWorld {
    Cv?: { countries: { fromHistory: number; name: string; lx?: number; ly?: number }[] };
    Hc?: {
        Pol: { polities: { names: [number, string][]; short: string }[]; human: { economy: { trade?: TradeHistory } } };
    };
    cfg?: ResourceTradeFrame['cfg'];
}
interface TradeRegion {
    view: TradeDisplay;
    countries: Map<number, TradeSummary>;
    owners: Int32Array;
}
interface TradeResidents {
    view(r: number): Iterable<{ species: number; population: number }>;
}
declare var TradeAtlas: {
    factors(
        owner: ArrayLike<number>,
        human: TradeResidents,
        species: PlanetSpecies[],
        strata: Record<number, Partial<Record<ResourceNeed, number>>>
    ): NeedFactors;
    record(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        year: number,
        owners: Int32Array,
        population: Float64Array,
        food: TradeFood,
        needFactors: NeedFactors,
        market: MineralMarketSnapshot | undefined,
        after: ArrayLike<number>,
        guards?: ArrayLike<number>,
        period?: ResourcePeriod,
        supply?: RegionalSupply
    ): TradeFrame;
    archive(frame: TradeFrame, census: boolean): TradeFrame;
    refresh(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        economy: ResourceTradeFrame['economy'] & { trade: TradeHistory },
        population: Float64Array,
        period?: ResourcePeriod
    ): void;
    settle(frame: TradeFrame, items: readonly ResourceItem[]): TradeSettlement[];
    display(world: object, selection: TradeSelection): TradeDisplay | undefined;
    country(world: object, selection: TradeSelection, region: number): TradeSummary | undefined;
};
(function (G: typeof globalThis & { HumanRules: { needFactor(s: PlanetSpecies, id: ResourceNeed): number } }) {
    'use strict';
    // 族群按本区人口加权，阶层以当期政权人口结构计。口粮已经逐群计入原粮账。
    const factors: typeof TradeAtlas.factors = (owner, human, species, strata) => {
        const result: NeedFactors = {};
        const columns = ResourceRules.needs
            .filter((n) => n.id !== 'food')
            .map(({ id }) => {
                const values = new Float32Array(owner.length).fill(1);
                result[id] = values;
                return { id, values, weights: species.map((s) => G.HumanRules.needFactor(s, id)) };
            });
        for (let r = 1; r < owner.length; r++) {
            let pop = 0;
            for (const g of human.view(r)) {
                if (!g.population) continue;
                for (const c of columns) c.values[r] += g.population * (c.weights[g.species] - 1);
                pop += g.population;
            }
            const demand = strata[owner[r]];
            if (pop > 0) for (const c of columns) c.values[r] = (1 + (c.values[r] - 1) / pop) * (demand?.[c.id] ?? 1);
        }
        return result;
    };
    const record: typeof TradeAtlas.record = (
        geo,
        cfg,
        year,
        owners,
        population,
        food,
        needFactors,
        mineralMarket,
        foodAfterFort,
        guards,
        period,
        supply
    ) => {
        const current = { ...period, year };
        const frame: TradeFrame = {
            year,
            owners,
            food: food.flows,
            ...(food.domestic?.length && { domestic: food.domestic }),
            minerals: ResourceBalance.mineralShipments(mineralMarket, population),
            goods: [],
            census: true
        };
        const economy = {
            trade: { frames: [frame] },
            foodDemand: food.foodDemand,
            ...(food.foodProduction && { foodProduction: food.foodProduction }),
            foodImport: food.foodImport,
            farmBonus: food.farmBonus,
            foodAfterFort,
            ...(guards && { guards }),
            ...(mineralMarket && { mineralMarket }),
            needFactors
        };
        frame.foodMix = ResourceBalance.foodBasket(geo, cfg, frame, population, economy, current);
        frame.goods = ResourceBalance.trade({
            geo, cfg, population, economy, routes: food.links, domesticRoutes: food.domesticLinks, period: current, ...(supply && { supply })
        });
        return frame;
    };
    // 下期城镇往来需要本期全部到货，回放只需跨国成交与其各产地的口粮构成。
    const archive: typeof TradeAtlas.archive = (frame, census) => {
        const { year, owners, food } = frame;
        const foodMix: FoodMix = {};
        for (const flow of food) {
            for (const { from } of flow.lots ?? [flow]) {
                if (frame.foodMix?.[from]) foodMix[from] = frame.foodMix[from];
            }
        }
        return {
            year, owners, food, foodMix, census,
            goods: census ? frame.goods.filter(f => owners[f.from] !== owners[f.to]) : [],
            minerals: census ? frame.minerals : []
        };
    };
    const refresh: typeof TradeAtlas.refresh = (geo, cfg, economy, population, period) => {
        const { frames, links } = economy.trade;
        if (!frames.length) return;
        // 奇观在推演结束后落地。重新报价，旧的调运不能再当成本地产出。
        const latest = { ...frames[frames.length - 1] };
        latest.foodMix = ResourceBalance.foodBasket(geo, cfg, latest, population, economy, period);
        economy.trade = { ...economy.trade, frames: [...frames.slice(0, -1), latest] };
        latest.goods = ResourceBalance.trade({
            geo,
            cfg,
            population,
            economy,
            routes: links,
            domesticRoutes: economy.trade.domesticLinks,
            ...(economy.supply && { supply: economy.supply }),
            ...(period && { period })
        });
        economy.goodsTrade = latest.goods;
        latest.minerals = ResourceBalance.mineralShipments(economy.mineralMarket, population);
    };
    // 原始运单保留实物量。按世界资源库的固定单价，以同一到货金额记入双方，运损单列。
    const books = new WeakMap<TradeFrame, { items: readonly ResourceItem[]; rows: TradeSettlement[] }>();
    const settle: typeof TradeAtlas.settle = (frame, items) => {
        const cached = books.get(frame);
        if (cached?.items === items) return cached.rows;
        const rows: TradeSettlement[] = [];
        const catalog = new Map(items.map((i) => [i.id, i]));
        for (const group of ['food', 'minerals', 'goods'] as const) {
            for (const f of frame[group]) {
                const from = frame.owners[f.from],
                    to = frame.owners[f.to];
                if (!(from >= 0 && to >= 0 && from !== to && f.received > 0)) continue;
                function credit(lot: FoodDelivery, good: string, ratio: number, price: number) {
                    const quantity = lot.received * ratio;
                    const value = ResourceRules.value(quantity, price);
                    if (value === 0) return;
                    const loss = ResourceRules.value(lot.sent * ratio, price) - value;
                    rows.push({ from, to, mode: f.mode, group, good, quantity, value, loss });
                }
                if (group === 'food') {
                    // 商路仍归口岸两国；品种与运损按每一批实际发粮区结算。
                    const route: FoodFlow = f;
                    for (const lot of route.lots ?? [route]) {
                        let other = 1;
                        for (const { good, amount } of frame.foodMix?.[lot.from] ?? []) {
                            const item = catalog.get(good);
                            if (!item) continue;
                            credit(lot, good, amount, item.anchorValue);
                            other -= amount / ResourceBalance.foodPerPerson;
                        }
                        if (other > 1e-9) credit(lot, '@food', other, 1);
                    }
                } else {
                    const item = catalog.get(f.good);
                    if (!item) continue;
                    credit(f, item.id, 1, item.anchorValue);
                }
            }
        }
        books.set(frame, { items, rows });
        return rows;
    };
    const emptyLibrary: readonly ResourceItem[] = [];
    const cache = new WeakMap<TradeHistory, { key: string; result: TradeRegion }>();
    function lookup(world: TradeAtlasWorld, selection: TradeSelection): TradeRegion | undefined {
        const hc = world.Hc,
            history = hc?.Pol.human.economy.trade;
        if (!hc || !history?.frames.length) return;
        const { frames } = history;
        const current = frames[frames.length - 1];
        const group = selection.tradeGroup ?? 'all';
        const mode = selection.tradeMode ?? 'any';
        const good = selection.tradeGood ?? '';
        const nameSig =
            selection.tradeYear === undefined || selection.tradeYear === current.year
                ? (world.Cv?.countries ?? []).map((c) => `${c.fromHistory}:${c.name}`).join('\u001f')
                : '';
        const key = [group, mode, good, selection.tradeYear, selection.tradeCountry, nameSig].join('|');
        const hit = cache.get(history);
        if (hit?.key === key) return hit.result;
        const candidates = frames.filter((f) => f.census || group === 'food');
        const targetYear = selection.tradeYear ?? current.year;
        let frame: TradeFrame = {
            year: targetYear,
            owners: new Int32Array(),
            food: [],
            goods: [],
            minerals: [],
            census: false
        };
        for (const sample of candidates) {
            if (sample.year > targetYear) break;
            frame = sample;
        }
        const { owners, year } = frame;
        const library = world.cfg?.resourceLibraries ?? emptyLibrary;
        const labels = new Map(library.map((item) => [item.id, item.label]));
        labels.set('@food', '粮食');
        const match = (flow: TradeSettlement) =>
            (mode === 'any' || flow.mode === mode) && (!good || flow.good === good);
        const products = new Set<string>();
        let peak = current.year,
            best = 0;
        for (const sample of candidates) {
            let volume = 0;
            for (const f of settle(sample, library)) {
                if (group !== 'all' && f.group !== group) continue;
                products.add(f.good);
                if (match(f)) volume += f.value;
            }
            if (volume > best) {
                best = volume;
                peak = sample.year;
            }
        }
        const items = [...products].filter((id) => id !== '@food').map((id) => ({ id, label: labels.get(id) ?? id }));
        // 账本仍按道路和港口结算。展示时以当期政权编号归并，每对国家只占一行。
        const present = new Map<number, { name: string; lx?: number; ly?: number }>();
        if (frame === current) for (const c of world.Cv?.countries ?? []) present.set(c.fromHistory, c);
        const countries = new Map<number, TradeSummary>();
        const partners = new Map<number, Map<number, TradePartner>>();
        const account = (id: number) => {
            let c = countries.get(id);
            if (!c) {
                const polity = hc.Pol.polities[id],
                    now = present.get(id);
                const name =
                    now?.name ??
                    polity.names
                        .slice()
                        .reverse()
                        .find(([born]) => born <= year)?.[1] ??
                    polity.short;
                c = {
                    id,
                    name,
                    imports: 0,
                    exports: 0,
                    partners: 0,
                    main: '',
                    color: [],
                    ...(now?.lx !== undefined && now.ly !== undefined && { x: now.lx, y: now.ly })
                };
                countries.set(id, c);
                partners.set(id, new Map());
            }
            return c;
        };
        function add(a: number, b: number, out: number, incoming: number) {
            const c = account(a),
                other = account(b);
            c.exports += out;
            c.imports += incoming;
            const list = partners.get(a)!;
            let row = list.get(b);
            if (!row) list.set(b, (row = { id: b, name: other.name, exports: 0, imports: 0 }));
            row.exports += out;
            row.imports += incoming;
        }
        let received = 0,
            loss = 0;
        for (const f of settle(frame, library)) {
            if ((group !== 'all' && f.group !== group) || !match(f)) continue;
            add(f.from, f.to, f.value, 0);
            add(f.to, f.from, 0, f.value);
            received += f.value;
            loss += f.loss;
        }
        const rank = (a: TradePartner, b: TradePartner) => b.imports + b.exports - a.imports - a.exports || a.id - b.id;
        const ordered = [...countries.values()].sort(rank);
        for (const c of ordered) {
            const list = partners.get(c.id)!;
            c.partners = list.size;
            const top = [...list.values()].sort(rank)[0];
            c.main = top.name;
            c.mainId = top.id;
        }
        const focus = selection.tradeCountry === undefined ? undefined : countries.get(selection.tradeCountry);
        const leaders = focus ? [...partners.get(focus.id)!.values()].sort(rank) : ordered.slice(0, 6);
        // 聚焦时伙伴颜色表示它与所选国之间的净流向，表格采用所选国视角。
        const net = (c: TradePartner) => c.exports - c.imports;
        const max = (focus ? leaders : ordered).reduce((v, c) => Math.max(v, Math.abs(net(c))), 0);
        const scale = Math.log1p(max);
        function color(value: number) {
            const tone = value > 0 ? [22, 121, 116] : [188, 89, 59];
            const t = scale > 0 && value !== 0 ? 0.18 + (0.82 * Math.log1p(Math.abs(value))) / scale : 0;
            return [229, 223, 204].map((v, i) => Math.round(v + (tone[i] - v) * t));
        }
        for (const c of ordered) {
            const pair = focus && partners.get(focus.id)!.get(c.id);
            c.color = !focus ? color(net(c)) : c === focus ? [50, 73, 97] : pair ? color(-net(pair)) : [235, 231, 220];
        }
        const chosen = good ? library.find((x) => x.id === good) : undefined;
        const unit = chosen ? chosen.unit + '/年' : '全球占比';
        const panel: TradePanel = {
            year,
            years: candidates.map((x) => x.year),
            peak,
            group,
            mode,
            good,
            items,
            sent: received,
            received,
            loss,
            unit,
            ...(chosen && { physicalUnit: chosen.unit, price: chosen.anchorValue }),
            leaders,
            countries: ordered,
            ...(focus && { focus })
        };
        const result = { view: { panel }, countries, owners };
        cache.set(history, { key, result });
        return result;
    }
    G.TradeAtlas = {
        factors,
        record,
        archive,
        settle,
        refresh,
        display: (world, selection) => lookup(world, selection)?.view,
        country: (world, selection, r) => {
            const data = lookup(world, selection);
            return data?.countries.get(data.owners[r]);
        }
    };
})(globalThis as typeof globalThis & { HumanRules: { needFactor(s: PlanetSpecies, id: ResourceNeed): number } });
