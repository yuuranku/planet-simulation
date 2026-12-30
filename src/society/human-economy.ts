/* Annual food accounting, recalculated once per historical tick.
 * Units: person-food-years, labour-hours/person-food-year, route days.
 * No currency, stockpiling or external supply. Sea deliveries require an open sailing route and active ports.
 * Production, transport capacity and loss coefficients are model assumptions.
 */
(function (scope: typeof globalThis) {
    'use strict';
    const G = scope as typeof globalThis & {
        HumanEconomy: { allocate: typeof allocate; snapshotFood: typeof snapshotFood; harborRoutes: typeof harborRoutes;
            strategicResources: typeof strategicResources; armament: typeof armament };
        HumanAnchors: {
            travelDays(edge: {sea?: boolean}, species: null, culture: null): number;
            production(input: Record<string, number>): {hoursPerUnit: number};
        };
        HistoryCities: {
            cityExists(city: WaterPort | undefined, year: number): boolean;
            riverOpening(seed: number, reach: number, earliest: number): number;
        };
        HumanRules: { multiplier(value: number): number };
        Navigation: {
            sailingDays(t: GeoTransportData, arc: number, tier: number, yearDays: number, mask?: number): number;
            tierAt(tech: MaritimeTechnology, r: number, year: number): number;
        };
    };
    // Region edges never change after they are built, so the neutral (no species,
    // no culture) route duration is computed once per edge list, not every tick.
    const neutralDays = new WeakMap<object, Float64Array>();
    function edgeDays(edges: readonly {sea?: boolean}[]) {
        let d = neutralDays.get(edges);
        if (!d || d.length !== edges.length) {
            d = new Float64Array(edges.length);
            for (let k = 0; k < edges.length; k++) {
                const e = edges[k];
                d[k] = e.sea ? NaN : G.HumanAnchors.travelDays(e, null, null);
            }
            neutralDays.set(edges, d);
        }
        return d;
    }
    function roadDays(edge: {km?: number; rough?: number; arid?: number}, neutral: number, speed: number) {
        if (edge.km === undefined || !(speed > 0)) return neutral;
        const rough = Math.max(0, edge.rough ?? 0);
        const arid = Math.max(0, edge.arid ?? 0);
        return Math.min(neutral, edge.km / speed * (1 + .16 * rough + .85 * arid));
    }
    // 航线必须经过通航判定，出发时再核对开港年代、当时的船型和季节窗口。
    interface FoodLane {
        id: string; kind: 'sea'; km: number; sa: number; sb: number; year: number;
        forward?: number; reverse?: number;
    }
    interface RiverLane {
        id: string; kind: 'river'; year: number;
        sas: readonly number[]; lines: readonly Float32Array[];
    }
    type ChannelClimate = Pick<FrontierClimate, 'riverMonths' | 'silt' | 'openMonths'>;

    interface HarborHistory {
        seed: number;
        settlements: { ancientPort?: string | boolean }[];
        seaLanes?: GeoHistoryInput['seaLanes'];
        riverLanes?: readonly { lines: readonly Float32Array[] }[];
    }

    // 河港名单含上游来船，不能把名单两两相连，
    // 也不能让同区块内另一条小溪的水深和通水月份代替这段航道。
    function riverRoutes(
        h: HarborHistory, lanes: readonly RiverLane[], cities: readonly WaterPort[],
        geo: GeoWorldData, t: GeoTransportData, tech: MaritimeTechnology,
        yearDays: number, climate: ChannelClimate | null
    ): WaterRoute[] {
        const width = geo.identity.W;
        const channels = new Map<number, RiverLane | null>();
        const index = (lines: readonly Float32Array[], lane: RiverLane | null) => {
            for (const line of lines) for (let j = 0; j + 1 < line.length; j += 2) {
                const x = (Math.floor(line[j]) % width + width) % width;
                const key = Math.floor(line[j + 1]) * width + x;
                if (!channels.get(key)) channels.set(key, lane);
            }
        };
        // 已规划但尚未开通的航段保留空位，不能提前改称渡口而启用。
        for (const row of h.riverLanes ?? []) index(row.lines, null);
        for (const lane of lanes) index(lane.lines, lane);
        const sites: WaterPort[][] = [];
        for (const c of cities) {
            if (c.idx < 0 || !c.r || c.fort || c.tier === 'site') continue;
            (sites[c.r] ??= []).push(c);
        }
        // 渡口必须贴近这段真实河槽。每个区只查本区的聚落，不为可通航的无人河段凭空配港。
        function dock(r: number, lo: number, hi: number, lane: RiverLane | undefined) {
            const towns = sites[r];
            if (!towns) return;
            let closest: WaterPort | undefined, distance = Infinity;
            for (const city of towns) {
                if ((city.ruined ?? Infinity) <= (lane?.year ?? 0)) continue;
                const named = lane?.sas.includes(city.idx);
                for (let k = lo; k < hi; k++) {
                    const cell = t.pathCells[k], dx = Math.abs(city.x - (cell % width + .5));
                    const d = Math.min(dx, width - dx) ** 2 + (city.y - (Math.floor(cell / width) + .5)) ** 2;
                    if ((named || d <= 1.5 ** 2) && d < distance) {
                        closest = city;
                        distance = d;
                    }
                }
            }
            return closest;
        }
        const routes: WaterRoute[] = [];
        const normal = geo.regionSummary?.riverWetMask;
        function wetMonths(r: number) {
            let n = 0;
            for (let mask = normal?.[r] ?? 0; mask; mask &= mask - 1) n++;
            return n;
        }
        for (let i = 0; i < t.arcCount; i++) {
            if (t.mode[i] !== 2 && t.mode[i] !== 3) continue;
            const a = t.fromRegion[i], b = t.toRegion[i];
            if (!t.openMonthMask[i] || t.minChannelDepthM[i] <= 0.35) continue;
            // 在同一条已开通的河段上，沿真实过界河槽匹配上下游。每条弧只取一次。
            const lo = t.pathOffsets[i], hi = t.pathOffsets[i + 1];
            const crossing = t.pathCells[t.mode[i] === 2 ? hi - 1 : lo];
            const channel = channels.get(crossing);
            if (channel === null) continue;
            const start = dock(a, lo, hi, channel), end = dock(b, lo, hi, channel);
            if (!start || !end) continue;
            const ready = Math.max(start.founded, end.founded, tech.Y[3 * tech.NN + a], tech.Y[3 * tech.NN + b]);
            const year = channel ? Math.max(ready, channel.year) : G.HistoryCities.riverOpening(h.seed, crossing, ready);
            if (!(year < (start.ruined ?? Infinity) && year < (end.ruined ?? Infinity))) continue;
            const ma = wetMonths(a), mb = wetMonths(b);
            const daysAt = (y: number) => {
                // 基础窗口已扣静态枯水及封冻，仅按当年额外损失折减，避免重复扣除同一枯季。
                const fraction = climate ? Math.min(1, ma ? climate.riverMonths[a] / ma : 1,
                    mb ? climate.riverMonths[b] / mb : 1) : 1;
                const silt = climate ? Math.max(climate.silt[a], climate.silt[b]) : 0;
                if (!(fraction > 0) || t.minChannelDepthM[i] * (1 - silt) <= 0.35) return Infinity;
                const days = G.Navigation.sailingDays(t, i, G.Navigation.tierAt(tech, a, y), yearDays);
                return 1 + days / (fraction * (1 - silt));
            };
            routes.push({ a, b, start, end, year, lane: channel?.id ?? 'riverDock' + crossing, daysAt, oneWay: true });
        }
        return routes;
    }
    function harborRoutes(
        h: HarborHistory,
        C: { cities: WaterPort[]; lanes: (FoodLane | RiverLane)[] }, seaSpeed: number,
        geo?: GeoWorldData, tech?: MaritimeTechnology, yearDays = 365, climate: ChannelClimate | null = null
    ): WaterRoute[] {
        const t = geo && geo.geoV >= 2 ? geo.transport : null;
        const rivers = C.lanes.filter((lane): lane is RiverLane => lane.kind === 'river');
        const routes: WaterRoute[] = geo && t?.mode && (t.mode.includes(2) || t.mode.includes(3)) && tech
            ? riverRoutes(h, rivers, C.cities, geo, t, tech, yearDays, climate) : [];
        for(const lane of C.lanes) {
            if(lane.kind!=='sea' || !(lane.km>0)) continue;
            const start=C.cities[lane.sa], end=C.cities[lane.sb];
            if(!start?.r || !end?.r || start.r===end.r) continue;
            if (!t && !h.settlements[start.idx]?.ancientPort && !h.settlements[end.idx]?.ancientPort) continue;
            const source = h.seaLanes?.[Number(lane.id.slice(3))];
            if (!source) continue;
            if (t) {
                // 粮运按出发地当年掌握的船型、吃水和季节窗口结算，不借用反向航时。
                for (const id of [lane.forward, lane.reverse]) {
                    if (id == null || id < 0 || !tech) continue;
                    const a = t.fromRegion[id], b = t.toRegion[id];
                    if (id === lane.forward ? a !== start.r || b !== end.r : source.oneWay || a !== end.r || b !== start.r) continue;
                    const daysAt = (year: number) => 2 + G.Navigation.sailingDays(
                        t, id, G.Navigation.tierAt(tech, a, year), yearDays, climate?.openMonths(id)
                    );
                    routes.push({ a, b, start, end, year: lane.year, daysAt, lane: lane.id, oneWay: true });
                }
            } else routes.push({a:start.r,b:end.r,start,end,year:lane.year,lane:lane.id,days:2+lane.km/seaSpeed,oneWay:source.oneWay});
        }
        return routes;
    }
    interface FoodEdge {
        a:number; b:number; sea?:boolean; oneWay?:boolean; tollLaborHours?:number;
        year?:number; start?:WaterPort; end?:WaterPort; days?:number; daysAt?:(year:number)=>number;
        km?:number; rough?:number; arid?:number; lane?:string;
    }
    interface FoodPopulation { species:number; population:number }
    interface RationLedger {
        foodDemand: ArrayLike<number>;
        foodAvailable: ArrayLike<number>;
        foodAfterFort?: ArrayLike<number>;
        summary: { unmet: number };
        supply?: Pick<RegionalSupply, 'relief'>;
    }
    // 经济账保留常规粮缺口。人口普查另计驻军领取后的民用口粮，应急采收不能再用于外运。
    function snapshotFood(sampleYear: number, ledger: RationLedger, relief = ledger.supply?.relief) {
        const demand = Float64Array.from(ledger.foodDemand);
        const available = Float64Array.from(ledger.foodAfterFort ?? ledger.foodAvailable);
        let unmet = 0;
        for (let r = 1; r < demand.length; r++) {
            available[r] += relief?.[r] ?? 0;
            unmet += Math.max(0, demand[r] - available[r]);
        }
        return { food: { ...ledger.summary, unmet }, localFood: { demand, available, sampleYear } };
    }
    interface FoodBudget {
        R:{nR:number; edges:readonly FoodEdge[]; weight:ArrayLike<number>; Pr?:ArrayLike<number>; river?:ArrayLike<number>; eN?:ArrayLike<number>};
        human:{total(r:number):number;view(r:number):Iterable<FoodPopulation>};
        species:readonly {foodNeed:number}[]; popTotal:number; stage:ArrayLike<number>;
        potentialAt?:(r:number,works?:number)=>number;
        beforeFarm?:ArrayLike<number>;
        foodFactors?:ResourceFoodFactors;
        effectsAt:(r:number,group:FoodPopulation)=>{foodOutput:number; dryFoodOutput:number; riverFoodOutput:number;
            mountainFoodOutput:number; foodNeed:number; dryFoodNeed:number; laborCost:number; tradeCapacity:number; tradeLoss:number};
        routesAtSea?:readonly FoodEdge[];
        trade?:TradePolicy;
        year:number;
    }
    interface Delivery { from: number; to: number; retention: number; sentLimit: number; price: number; used?: boolean }
    interface GrainAccount {
        demand: Float64Array; production: Float64Array; surplus: Float64Array; missing: Float64Array;
        cost: Float64Array; exported: Float64Array; tradeCapacity: Float64Array; tradeLoss: Float64Array;
        deliver: (route: Delivery, wanted: number, foreign?: boolean) => number;
    }
    function tradeGrain(policy: TradePolicy, links: TradeLink[], domestic: TradeLink[], account: GrainAccount) {
        const { owner } = policy;
        const { demand, production, surplus, missing, cost, exported, tradeCapacity, tradeLoss, deliver } = account;
        const collect = ResourceBalance.feederRoads(domestic, true), distribute = ResourceBalance.feederRoads(domestic, false);
        // 邻里交换之后，沿已通行的国内路网补远端口粮。只动用产区尚未发出的自有余粮。
        for (let from = 1; from < demand.length; from++) {
            if (!(surplus[from] > 0) || owner[from] < 0 || exported[from] >= production[from] * .1 * tradeCapacity[from]) continue;
            for (const {r: to, days, legs} of distribute(from)) {
                if (legs.length < 2 || !(missing[to] > 0) || days > 20) continue;
                const budget = production[from] * .1 * 30 / (30 + days) * tradeCapacity[from];
                const sentLimit = Math.min(surplus[from], budget - exported[from]);
                if (sentLimit <= 0) break;
                let loss = 0, freight = 0;
                for (const leg of legs) {
                    const water = leg.mode !== 'road';
                    loss += leg.days * (water ? .004 : .022 * (1 + .9 * (leg.arid ?? 0)));
                    freight += leg.days * (water ? .04 : .14) + (leg.toll ?? 0);
                }
                const retention = 1 - Math.min(.65, loss * tradeLoss[from]);
                deliver({ from, to, retention, sentLimit, price: (cost[from] + freight) / retention }, missing[to]);
            }
        }
        if (!links.length) return [];
        const markets = new Map<number, {net: number; need: number; gap: number; role?: 'buyer' | 'seller'}>();
        for (let r = 1; r < demand.length; r++) {
            const p = owner[r];
            if (p < 0) continue;
            let market = markets.get(p);
            if (!market) markets.set(p, market = {net:0, need:0, gap:0});
            market.net += surplus[r] - missing[r];
            market.need += demand[r];
            market.gap += missing[r];
        }
        // 只从净余国调出，先救全国短缺，再补国内调剂后仍断粮的边地。每国每期只做一方。
        const marketAt = (r: number) => markets.get(owner[r])!;
        const offers = links.filter(link => marketAt(link.from).net > 0 && marketAt(link.to).gap > 0);
        const urgency = (r: number) => {
            const { net, need, gap } = marketAt(r);
            return net < 0 ? 1 - net / need : gap / need;
        };
        const rankDays = (l: TradeLink) => l.mode !== 'road' ? l.days * 0.42 : l.days * (1 + 0.7 * (l.arid ?? 0));
        offers.sort((a,b) => urgency(b.to)-urgency(a.to) || rankDays(a)-rankDays(b));
        // 发货地必须能到出口岸，收货地必须能从进口岸到达，单向道路不能反走。
        const flows: FoodFlow[] = [];
        for (const link of offers) {
            const seller = marketAt(link.from), buyer = marketAt(link.to);
            if (seller.net <= 0 || buyer.gap <= 0 || seller.role === 'buyer' || buyer.role === 'seller') continue;
            const water = link.mode !== 'road';
            const arid = link.arid ?? 0;
            // 粮食陆运受人畜沿途自耗约束（20 日极限），水运可支撑中长程漕运（65 日）。
            const maxDays = water ? 65 : 20;
            if (link.days > maxDays || (!water && arid > 0.65 && link.days > 8)) continue;
            const sources = collect(link.from), sinks = distribute(link.to);
            const lots: FoodDelivery[] = [];
            let sent = 0, received = 0, transit = 0;
            for (let i = 0, j = 0; i < sources.length && j < sinks.length && seller.net > 0 && buyer.gap > 0;) {
                const source = sources[i], sink = sinks[j], from = source.r, to = sink.r;
                if (missing[to] <= 0) { j++; continue; }
                if (surplus[from] <= 0) { i++; continue; }
                const days = source.days + link.days + sink.days;
                let landDaysTotal = water ? 0 : link.days;
                let dryDays = landDaysTotal * arid, toll = link.toll ?? 0;
                for (const stop of [source, sink]) for (const leg of stop.legs) {
                    if (leg.mode === 'road') {
                        landDaysTotal += leg.days;
                        dryDays += leg.days * (leg.arid ?? 0);
                    }
                    toll += leg.toll ?? 0;
                }
                if (days > maxDays || landDaysTotal > 20) {
                    if (source.days >= sink.days) i++;
                    else j++;
                    continue;
                }
                const capShare = water ? 0.28 : 0.12 / (1 + 0.75 * arid);
                const halfLife = water ? 48 : 18;
                const budget = production[from] * capShare * tradeCapacity[from] * halfLife / (halfLife + days);
                const sentLimit = Math.min(seller.net, budget - exported[from]);
                if (!(sentLimit > 0)) { i++; continue; }
                const waterDays = days - landDaysTotal;
                const lossRate = Math.min(water ? .38 : .65, (waterDays * .004 + (landDaysTotal + .9 * dryDays) * .022) * tradeLoss[from]);
                const retention = 1 - lossRate;
                const freightCost = waterDays * .04 + (landDaysTotal + .65 * dryDays) * .14 + toll;
                const price = (cost[from] + freightCost) / retention;
                const landed = deliver({from, to, retention, sentLimit, price}, missing[to], true);
                const shipped = landed / retention;
                if (landed > 0) lots.push({from, to, sent:shipped, received:landed});
                seller.net -= shipped;
                buyer.gap -= landed;
                sent += shipped;
                received += landed;
                transit += days * shipped;
                // 缺口已填后转向下一处，否则本货源的可运余粮已经用完。
                if (missing[to] <= 0) j++;
                else i++;
            }
            if (sent > 0) {
                seller.role = 'seller';
                buyer.role = 'buyer';
                const direct = lots.length === 1 && lots[0].from === link.from && lots[0].to === link.to;
                flows.push({...link, days: transit / sent, sent, received, good:'@food', ...(!direct && {lots})});
            }
        }
        return flows;
    }
    function allocate({ R, human, species, popTotal, stage, potentialAt, beforeFarm, foodFactors, effectsAt, routesAtSea=[], trade, year }: FoodBudget) {
        if (typeof effectsAt !== 'function')
            throw Error('缺少人口组的文化与宗教效果');
        const n = R.nR, demand = new Float64Array(n + 1), production = new Float64Array(n + 1);
        const farmBonus = new Float64Array(n + 1), cropFood = new Float64Array(n + 1);
        const available = new Float64Array(n + 1), capacity = new Float64Array(n + 1), surplus = new Float64Array(n + 1);
        const missing = new Float64Array(n + 1);
        const population = new Float64Array(n + 1), cost = new Float64Array(n + 1), tradeCapacity = new Float64Array(n + 1), tradeLoss = new Float64Array(n + 1);
        const laborByStage = Array.from({ length: 9 }, (_, s: number) => G.HumanAnchors.production({ laborHours: 180 / (1 + .1 * s), transportHours: 0, trainingHours: 0, trainingOutput: 1, materialHours: 0, yieldRate: 1 }).hoursPerUnit);
        for (let r = 1; r <= n; r++) {
            const p = human.total(r), st = Math.max(0, Math.min(8, stage[r] || 0));
            if (!Number.isFinite(p) || p < 0 || !Number.isFinite(R.weight[r]) || R.weight[r] < 0 || !Number.isFinite(popTotal) || popTotal < 0)
                throw Error('粮食人口或区域产能无效');
            population[r] = p;
            const dry = Number.isFinite(R.Pr?.[r]) && (R.Pr?.[r] ?? Infinity) < 400, river = (R.river?.[r] ?? 0) > 0, mountain = (R.eN?.[r] ?? 0) >= .4;
            let labor = 0, weightedCost = 0, weightedTrade = 0, weightedLoss = 0;
            for (const g of human.view(r)) {
                const need = species[g.species] && species[g.species].foodNeed;
                if (!Number.isFinite(need) || need <= 0 || !Number.isFinite(g.population) || g.population < 0)
                    throw Error('粮食需求无效');
                const fx = effectsAt(r, g);
                const factor = G.HumanRules.multiplier(fx.foodOutput + (dry ? fx.dryFoodOutput : 0) + (river ? fx.riverFoodOutput : 0) + (mountain ? fx.mountainFoodOutput : 0));
                const work = g.population * factor;
                demand[r] += g.population * need * G.HumanRules.multiplier(fx.foodNeed + (dry ? fx.dryFoodNeed : 0));
                labor += work;
                // More output per worker lowers productive labour per food unit;
                // an explicit labourCost effect modifies the input hours separately.
                weightedCost += g.population * G.HumanRules.multiplier(fx.laborCost);
                weightedTrade += work * G.HumanRules.multiplier(fx.tradeCapacity);
                weightedLoss += work * G.HumanRules.multiplier(fx.tradeLoss);
            }
            // 农业工程已经计入承载上限。先还原未加成的劳力与土地上限，只对种植粮追加增产。
            const potential = potentialAt ? potentialAt(r) : R.weight[r] * popTotal * (.15 + .85 * st / 8);
            const without = beforeFarm?.[r];
            const base = without && potentialAt && labor > 0 ? potentialAt(r, without) : potential;
            if (base > 0) farmBonus[r] = Math.max(0, Math.min(.45, potential / base - 1));
            const outputLimit = Math.min(labor * (1.2 + .2 * st), base);
            const rate = foodFactors?.total[r] ?? 1;
            const crops = foodFactors?.crops[r] ?? 1;
            cropFood[r] = outputLimit * crops;
            const effective = rate + crops * farmBonus[r];
            production[r] = outputLimit * effective;
            available[r] = production[r];
            surplus[r] = Math.max(0, production[r] - demand[r]);
            missing[r] = Math.max(0, demand[r] - production[r]);
            cost[r] = laborByStage[Math.floor(st)] * (labor > 0 ? weightedCost / labor : 1) / (effective || 1);
            tradeCapacity[r] = labor > 0 ? weightedTrade / labor : 1;
            tradeLoss[r] = labor > 0 ? weightedLoss / labor : 1;
        }
        // 同一供需对只保留到岸成本最低的路线，进口不得转售。
        const cheapest = new Map(), neutral = edgeDays(R.edges);
        const links: TradeLink[] = [], domesticLinks: TradeLink[] = [];
        const landCount=R.edges.length, edgeCount=landCount+(routesAtSea?.length || 0);
        for (let ek = 0; ek < edgeCount; ek++) {
            const water=ek>=landCount;
            const e = water ? routesAtSea[ek-landCount] : R.edges[ek];
            if (water && (e.year === undefined || year<e.year || !G.HistoryCities.cityExists(e.start,year) || !G.HistoryCities.cityExists(e.end,year))) continue;
            if (e.sea || !Number.isInteger(e.a) || !Number.isInteger(e.b) || e.a < 1 || e.b < 1 || e.a > n || e.b > n)
                continue;
            let days = water ? e.daysAt ? e.daysAt(year) : e.days : neutral[ek];
            if (days === undefined || !Number.isFinite(days) || days < 0) continue;
            const toll = e.tollLaborHours === undefined ? 0 : e.tollLaborHours;
            if (!Number.isFinite(toll) || toll < 0)
                throw Error('粮食通行费劳动时数无效');
            if (trade) {
                const mode = !water ? 'road' : e.lane?.startsWith('river') ? 'river' : 'sea';
                const a = e.a, b = e.b, p = trade.owner[a], q = trade.owner[b];
                const open = water || trade.roadYear[ek] <= year;
                if (p >= 0 && q >= 0 && open) {
                    if (!water) days = roadDays(e, days, trade.roadSpeed);
                    const arid = !water && e.arid ? e.arid : 0;
                    for (let reverse = 0; reverse <= (e.oneWay ? 0 : 1); reverse++) {
                        const from = reverse ? b : a, to = reverse ? a : b;
                        if (p !== q && trade.embargo(trade.owner[from], trade.owner[to])) continue;
                        (p === q ? domesticLinks : links).push({ from, to, days, edge:water ? -1 : ek, mode,
                            ...(water && e.lane && {lane:e.lane}), ...(arid > 0 && {arid}), ...(toll > 0 && {toll}) });
                    }
                }
                // 跨国运粮在国内调剂之后统一结算，不重复走邻区报价。
                if (p >= 0 && q >= 0 && p !== q) continue;
            }
            const from = surplus[e.a] > 0 ? e.a : e.b, to = from === e.a ? e.b : e.a;
            if (surplus[from] <= 0 || !missing[to] || e.oneWay && from!==e.a) continue;
            const sentLimit = production[from] * .10 * 30 / (30 + days) * tradeCapacity[from];
            const retention = 1 - Math.min(.3, days * .001 * tradeLoss[from]);
            const price = (cost[from] + days * .08 + toll) / retention;
            if (sentLimit <= 0 || !Number.isFinite(price)) continue;
            const key = from * (n + 1) + to, old = cheapest.get(key);
            if (!old || price < old.price || price === old.price && sentLimit > old.sentLimit)
                cheapest.set(key, { from, to, retention, sentLimit, price, urgency: missing[to] / demand[to] });
        }
        let totalExport = 0, totalImport = 0, loss = 0, exchanges = 0, unmet = 0;
        const importedLaborCost = new Float64Array(n + 1), imported = new Float64Array(n + 1), exported = new Float64Array(n + 1), exportLoss = new Float64Array(n + 1);
        // 同一批余粮先给本地缺口率高的地区，缺口率相同则先走低成本路线。
        const routes = Array.from(cheapest.values()).sort((a, b) => b.urgency - a.urgency || a.price - b.price);
        const domestic = trade?.capture ? new Array<FoodDelivery>() : undefined;
        function deliver(p: Delivery, wanted: number, foreign = false): number {
            const { from, to, retention } = p;
            const quantity = Math.min(missing[to], wanted, Math.min(surplus[from], p.sentLimit) * retention);
            if (!(quantity > 0)) return 0;
            if (!p.used) { p.used = true; exchanges++; }
            const sent = quantity / retention;
            if (!foreign) domestic?.push({from, to, sent, received:quantity});
            p.sentLimit = Math.max(0, p.sentLimit - sent);
            surplus[from] = Math.max(0, surplus[from] - sent);
            missing[to] -= quantity;
            available[from] -= sent;
            available[to] += quantity;
            imported[to] += quantity;
            exported[from] += sent;
            exportLoss[from] += sent - quantity;
            totalExport += sent;
            totalImport += quantity;
            loss += sent - quantity;
            importedLaborCost[to] += quantity * p.price;
            return quantity;
        }
        let requested: Float64Array | undefined, offered: Float64Array | undefined;
        for (let i = 0, j; i < routes.length; i = j) {
            const first = routes[i];
            j = i + 1;
            while (j < routes.length && routes[j].urgency === first.urgency && routes[j].price === first.price) j++;
            if (j === i + 1) {
                deliver(first, missing[first.to]);
                continue;
            }
            // 同档同时报价。供方按缺口比例分粮，受方按报价比例收粮。遇到运力上限时再分剩余份额。
            requested ??= new Float64Array(n + 1);
            offered ??= new Float64Array(n + 1);
            let active = routes.slice(i, j);
            const maxRounds = active.length * 4 + 32;
            for (let round = 0; active.length && round < maxRounds; round++) {
                for (const p of active) {
                    requested[p.from] += missing[p.to] / p.retention;
                    offered[p.to] = 0;
                }
                for (const p of active) {
                    const ratio = requested[p.from] ? Math.min(1, surplus[p.from] / requested[p.from]) : 0;
                    p.offer = Math.min(p.sentLimit * p.retention, missing[p.to] * ratio);
                    offered[p.to] += p.offer;
                }
                for (const p of active) {
                    requested[p.from] = 0;
                    if (offered[p.to] > missing[p.to]) p.offer *= missing[p.to] / offered[p.to];
                }
                let deliveredTotal = 0;
                for (const p of active) deliveredTotal += deliver(p, p.offer);
                if (deliveredTotal <= 1e-12) break;
                active = active.filter(p => p.sentLimit > 1e-9 && missing[p.to] > 1e-9 && surplus[p.from] > 1e-9);
            }
        }
        const flows = trade && (links.length || domesticLinks.length) ? tradeGrain(trade,links,domesticLinks,
            {demand,production,surplus,missing,cost,exported,tradeCapacity,tradeLoss,deliver}) : [];
        // Unit cost includes local labour on retained output and the full production,
        // transport and toll labour of imports, divided by food actually available.
        // No supply is represented by NaN, not a free good or invented market price.
        const unitCost = new Float64Array(n + 1).fill(NaN);
        for (let r = 1; r <= n; r++) {
            unmet += Math.max(0, demand[r] - available[r]);
            capacity[r] = population[r] > 0 && demand[r] > 0 ? available[r] * population[r] / demand[r] : 0;
            if (available[r] > 0)
                unitCost[r] = ((available[r] - imported[r]) * cost[r] + importedLaborCost[r]) / available[r];
        }
        return { ...(trade && { flows }), ...(trade?.capture && { links, domesticLinks, domestic }), farmBonus, cropFood, foodDemand: demand, foodProduction: production, foodAvailable: available, effectiveCapacity: capacity,
            foodImport: imported, foodExport: exported, foodExportLoss: exportLoss, importedLaborCost, unitCost,
            summary: { exchanges, totalExport, totalImport, loss, unmet } };
    }
    interface MineralState {
        cap: number;
        rebel?: boolean;
        minerals?: MineralRecord[];
    }
    interface Market {
        stage: number;
        domestic: Float64Array;
        imported: Float64Array;
        surplus: Float64Array;
        administration: number;
        // 国内分配和交易使用同一份分产品账。
        report?: MineralMarket;
    }
    // 相对供应强度，不把一处矿床的品位直接当全国装备水平。组合原料取短板。
    function armament(supply: Partial<Record<ResourceKey, number>>) {
        const usable = (key: ResourceKey) => Math.max(0, Math.min(1, ((supply[key] ?? 0) - .2) / .8));
        const bronze = Math.min(usable('copper'), usable('tin'));
        const powder = Math.min(usable('sulfur'), usable('nitrate'));
        return Math.min(.09, Math.max(.032 * bronze, .045 * usable('iron')) + .02 * powder +
            .012 * usable('coal') + .013 * usable('oil') + .025 * usable('mana'));
    }
    function strategicResources(geo: GeoWorldData, R: {
        nR: number; edges: {a: number; b: number; sea?: boolean; oneWay?: boolean; km?: number; rough?: number; arid?: number}[];
        off: ArrayLike<number>; nbr: ArrayLike<number>; eid: ArrayLike<number>;
    }, items?: readonly ResourceItem[], reserved?: Float64Array) {
        const s = geo.regionSummary!, d = geo.deposits, keys = Geology.resources;
        const plan = items === undefined ? undefined : ResourceRules.miningPlan(geo, items);
        // 储量等级按游戏中的实物量折算。地质表保持不变，易主、停工和跨时代都沿用同一矿床账。
        // 在地质调查时一次分配矿权。深域与地表按同一比例分原始量和年采能力，余量只扣一次。
        const surfaceShare = (i: number) => 1 - (reserved?.[i] ?? 0);
        const deposits = items && ResourceRules.miningPlan(geo, items, 'survey').products.map((rows, i) => {
            if (!rows?.length || !d.regionId[i] || d.regionId[i] > R.nR) return;
            return ResourceRules.depositLots(d, i, rows).map((lot) => {
                const initial = lot.initial * surfaceShare(i);
                return { id: lot.id, initial, remaining: initial, rate: 0 };
            });
        });
        function setRates(active: ResourceMiningPlan): void {
            deposits?.forEach((lots, i) => {
                if (!lots) return;
                const rates = ResourceRules.mineRates(active, i);
                for (const lot of lots) lot.rate = surfaceShare(i) * (rates.get(lot.id) ?? 0);
            });
        }
        function stockSnapshot(): ResourceStockTable {
            const stocks: ResourceStockTable = Object.create(null);
            deposits?.forEach((lots, i) => {
                if (!lots) return;
                const r = d.regionId[i];
                for (const lot of lots) {
                    const row = stocks[lot.id] ??= {
                        initial: new Float64Array(R.nR + 1),
                        remaining: new Float64Array(R.nR + 1),
                        quantity: new Float64Array(R.nR + 1)
                    };
                    row.initial[r] += lot.initial;
                    row.remaining[r] += lot.remaining;
                }
            });
            return stocks;
        }
        // 建国选址可能早于首轮市场。以后只在跨越世界时代时更新产率。
        if (plan) setRates(plan);
        let currentEra = 0;
        // 战备、治理共用满额目标；外贸出口允许富余矿产在满足基础自留线后进入国际市场，避免大国零出口。
        const strategicTarget = .75;
        // 战备矿产严守满额自留（0.75），绝不因出口削弱本国满额军备；金银/食盐等非主战商业矿允许按底线释放商业富余。
        const exportFloor: Record<ResourceKey, number> = {
            precious: .18,
            salt: .35,
            tin: .75,
            copper: .75,
            sulfur: .75,
            nitrate: .75,
            iron: .75,
            coal: .75,
            oil: .75,
            mana: .75,
            stone: .55,
            clay: .55
        };
        const target = (stage: number, k: number) => {
            const key = keys[k];
            if (stage < Geology.firstUse[key] || (plan && !plan.enabled[k])) return 0;
            if (key === 'mana' && !geo.identity.magicEnabled) return 0;
            return strategicTarget;
        };
        const mines: number[][] = Array.from({length: R.nR + 1}, () => []);
        for (let i = 0; i < d.count; i++) {
            const r = d.regionId[i];
            if (r && r <= R.nR && (!plan || plan.shares[i] > 0)) mines[r].push(i);
        }
        type MarketArea = Market & {
            people: number;
            regions: number[];
            exported: Float64Array;
            offers?: Record<string, number[]>;
        };
        // 全负荷矿点沿用 2500 人的劳力规模。商品的产率与时代修正已在矿权中折算。
        const mineWorkforce = ResourceRules.mineWorkforce;
        // 矿区最多动员 2% 居民从事专职采矿，满工上限为 50 人。每人年产按物品基准折算。
        const annualCapacity = ResourceRules.mineCapacity();
        const land = edgeDays(R.edges), distance = new Float64Array(R.nR + 1);
        const back = new Float64Array(R.nR + 1), directed = R.edges.some(e => e.oneWay && !e.sea);
        const markets = new Map<number, MarketArea>(), equipment = new Float64Array(R.nR + 1);
        // 下一轮承载力只继承本地实际收到的矿物，易手后不能继承敌国的通路。
        const suppliedBy = new Int32Array(R.nR + 1).fill(-1);
        const queued = new Uint8Array(R.nR + 1);
        const productivity = new Float64Array(R.nR + 1), water = new Float32Array(R.nR + 1);
        // 同一矿床只采一次。不同商品共同分摊受技术和实际运输制约的供给。
        function extract(i: number, stage: number, availableWater: number) {
            let rate = deposits ? 0 : 1;
            const lots = deposits?.[i];
            if (lots) for (const lot of lots) if (lot.remaining > 0) rate += lot.rate;
            return rate * Geology.extractable(geo, i, stage, availableWater);
        }
        const furnace: (number | undefined)[] = new Array(R.nR + 1);
        function annualOutput(i: number, stage: number, r: number) {
            return annualCapacity * Geology.extractable(geo, i, stage, water[r], furnace[r]) * productivity[r];
        }
        function update(year: number, states: MineralState[], owner: ArrayLike<number>, stages: ArrayLike<number>,
            population: (r: number) => number, stress: ArrayLike<number>, famine: ArrayLike<number>,
            lanes: ReturnType<typeof harborRoutes>, embargo: (p: number, q: number) => boolean, terminal = false, roadYear?: ArrayLike<number>, roadSpeed?: number,
            households?: MineralHouseholds, elapsedYears = 0) {
            const era = items ? ResourceRules.eraFor(year) : 0;
            if (items && era !== currentEra) {
                setRates(ResourceRules.miningPlan(geo, items, 'extraction', era));
                currentEra = era;
            }
            const report: MineralMarketSnapshot | undefined = (terminal || households) && plan
                ? {owner:new Int32Array(R.nR + 1).fill(-1), markets:{}, flows:[], production:{}} : undefined;
            if (terminal && report) report.stocks = stockSnapshot();
            if (report && households?.furnace) report.fuelDemand = new Float64Array(R.nR + 1);
            const years = elapsedYears > 0 ? elapsedYears : 1;
            markets.clear();
            equipment.fill(0);
            suppliedBy.fill(-1);
            const capitals: number[] = [];
            type Sailing = {r: number; days: number; lane?: string | undefined};
            const shipping = new Map<number, Sailing[]>(), departures = new Map<number, Sailing[]>();
            function sailing(a: number, b: number, days: number, lane?: string) {
                const incoming = shipping.get(b) ?? [];
                incoming.push({r:a, days, lane});
                shipping.set(b, incoming);
                if (owner[a] === owner[b]) {
                    const outgoing = departures.get(a) ?? [];
                    outgoing.push({r:b, days});
                    departures.set(a, outgoing);
                }
            }
            for (const lane of lanes) {
                if (year < lane.year || !G.HistoryCities.cityExists(lane.start,year) ||
                    !G.HistoryCities.cityExists(lane.end,year)) continue;
                const days = lane.daysAt ? lane.daysAt(year) : lane.days;
                if (days === undefined || !Number.isFinite(days) || days < 0) continue;
                sailing(lane.a,lane.b,days,lane.lane);
                if (!lane.oneWay) sailing(lane.b,lane.a,days,lane.lane);
            }
            for (let r = 1; r <= R.nR; r++) {
                const p = owner[r];
                if (mines[r].length) {
                    furnace[r] = households?.furnace ? 0 : undefined;
                    water[r] = households?.period?.water?.productionRel[r] ??
                        Math.max(s.gwWellAccess[r], s.irrigationRel[r]) * (1 - stress[r]);
                    // 没有常住聚落的矿区仅按一季采掘，政权名称和文化不直接决定产量。
                    const season = households?.settled && !households.settled(r) ? .25 : 1;
                    // 多座矿共用当地劳力，暂时无法开工的矿床不分走工人。
                    const marketStage = owner[r] < 0 ? stages[r] : Math.min(stages[r], stages[states[owner[r]].cap]);
                    let working = 0;
                    for (const i of mines[r]) if (extract(i, marketStage, water[r]) > 0) working++;
                    const staffed = Math.min(1, population(r) / (mineWorkforce * Math.max(1, working)));
                    productivity[r] = season * staffed * (1 - .7 * famine[r]);
                }
                if (p < 0 || states[p].cap !== r) continue;
                const m: MarketArea = {stage: stages[r], people: 0, regions: [], domestic: new Float64Array(keys.length),
                    imported: new Float64Array(keys.length), surplus: new Float64Array(keys.length), exported: new Float64Array(keys.length), administration: 0};
                if (report) {
                    m.report = report.markets[p] = {
                        domestic: keys.map(() => 0), imported: keys.map(() => 0), demand: keys.map((_, k) => target(m.stage, k)),
                        products: Object.create(null), importedProducts: Object.create(null)
                    };
                }
                markets.set(p, m);
                capitals.push(r);
            }
            // 矿石运入都城和从都城分拨可能走不同的路。只有双向陆路时复用同一张通达表。
            function reach(costs: Float64Array, reverse: boolean) {
                costs.fill(Infinity);
                const queue = capitals.slice(), sea = reverse ? shipping : departures;
                for (const r of queue) costs[r] = 0;
                function relax(a: number, b: number, days: number) {
                    const cost = costs[b] + days;
                    if (owner[a] !== owner[b] || !(cost < costs[a] && cost <= 120)) return;
                    costs[a] = cost;
                    if (!queued[a]) queue.push(a);
                    queued[a] = 1;
                }
                for (let j = 0; j < queue.length; j++) {
                    const r = queue[j];
                    queued[r] = 0;
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        const i = R.eid[k], e = R.edges[i];
                        if (e.sea || (e.oneWay && r !== (reverse ? e.b : e.a))) continue;
                        const days = roadSpeed && roadYear && roadYear[i] <= year ? roadDays(e,land[i],roadSpeed) : land[i];
                        relax(R.nbr[k], r, days);
                    }
                    const lanes = sea.get(r);
                    if (lanes) for (const route of lanes) relax(route.r,r,route.days);
                }
            }
            const inbound = directed || departures.size ? back : distance;
            reach(inbound, true);
            if (inbound !== distance) reach(distance, false);
            for (let r = 1; r <= R.nR; r++) {
                if (!Number.isFinite(distance[r])) continue;
                const m = markets.get(owner[r])!;
                m.people += population(r);
                m.regions.push(r);
                suppliedBy[r] = owner[r];
                if (report) report.owner[r] = owner[r];
            }
            for (let r = 1; r <= R.nR; r++) {
                if (!mines[r].length || !Number.isFinite(inbound[r]) || !productivity[r]) continue;
                const m = markets.get(owner[r])!;
                const stage = Math.min(stages[r], m.stage);
                const units = ResourceRules.oreUnits(m.people);
                // 多座矿先合计实际可采批次的热量需求，再按同一比例分摊上期到库燃料。
                // 满负荷每基准批次按矿种的燃料强度计一点。原矿未开工、无路或已采尽均不备料。
                if (report?.fuelDemand && households?.furnace) {
                    let required = 0;
                    for (const i of mines[r]) {
                        if (!d.fuelNeed[i]) continue;
                        const full = annualCapacity * Geology.extractable(geo, i, stage, water[r], 1) * productivity[r];
                        for (const lot of deposits?.[i] ?? []) {
                            const rate = Math.min(lot.remaining / years, full * lot.rate);
                            required += rate * (d.fuelNeed[i] / 255) / ResourceRules.baseYield;
                        }
                    }
                    report.fuelDemand[r] = required;
                    furnace[r] = required ? Math.min(1, households.furnace[r] / required) : 1;
                }
                for (const i of mines[r]) {
                    const k = d.resource[i];
                    const capacity = annualOutput(i, stage, r);
                    if (!capacity) continue;
                    // 先扣矿区实物，再计运输损耗。零年步只报价，首尾不足十年按实际年数结算。
                    let extracted = deposits ? 0 : capacity;
                    const lots = deposits?.[i];
                    if (lots) for (const lot of lots) {
                        const amount = Math.min(lot.remaining, capacity * lot.rate * years);
                        if (!amount) continue;
                        if (elapsedYears > 0) lot.remaining -= amount;
                        const mined = amount / years;
                        extracted += mined;
                        const id = lot.id;
                        if (m.report && units > 0) {
                            const product = m.report.products[id] ??= keys.map(() => 0);
                            product[k] += mined / (1 + inbound[r] / 42) / units;
                        }
                        if (report?.stocks && report.production) {
                            report.stocks[id].quantity[r] += mined;
                            const area: Record<string, number> = report.production[r] ??= Object.create(null);
                            area[id] = (area[id] ?? 0) + mined;
                        }
                    }
                    if (units > 0) m.domestic[k] += extracted / (1 + inbound[r] / 42) / units;
                }
            }
            // 先留本国基本自用；超出满额目标的余矿全部可售，介于自留线与满额之间的商业富余按比例进入外贸。
            for (const m of markets.values()) for (let k=0; k<keys.length; k++) {
                const need = target(m.stage, k);
                if (!need) {
                    m.surplus[k] = m.domestic[k];
                    continue;
                }
                const floor = Math.min(need, exportFloor[keys[k]] ?? .5);
                const fullSurplus = Math.max(0, m.domestic[k] - need);
                const midSurplus = Math.max(0, Math.min(m.domestic[k], need) - floor) * .55;
                m.surplus[k] = fullSurplus + midSurplus;
            }
            type Contact = {from: MarketArea; to: MarketArea; days: number; effDays: number; arid: number; edge: number; a: number; b: number; lane: string | undefined};
            const contacts = new Map<number, Contact>(), heavy = new Map<number, Contact>();
            function contact(a: number, b: number, travel: number, edge: number, lane?: string, arid = 0) {
                const p = owner[a], q = owner[b];
                if (p === q || p < 0 || q < 0 || states[p].rebel || states[q].rebel) return;
                const days = distance[a] + inbound[b] + travel;
                const sea = edge < 0;
                const limit = sea ? 120 : 75;
                if (!(days <= limit) || !Number.isFinite(distance[b]) || embargo(p,q)) return;
                const from = markets.get(p)!, to = markets.get(q)!;
                if (!(from.people > 0 && to.people > 0)) return;
                const effDays = sea ? days * .45 : days * (1 + .65 * arid);
                const id = p * states.length + q;
                const route = {from,to,days,effDays,arid,edge,a,b,lane};
                if (effDays < (contacts.get(id)?.effDays ?? Infinity)) contacts.set(id, route);
                // 不能让石材和陶土走不通的捷径挤掉可用的水路。
                if ((sea || (days <= 14 && arid <= .35)) && effDays < (heavy.get(id)?.effDays ?? Infinity))
                    heavy.set(id, route);
            }
            for (let i = 0; i < land.length; i++) {
                const e = R.edges[i];
                if (e.sea || owner[e.a] === owner[e.b] || (roadYear && !(roadYear[i] <= year))) continue;
                const days = roadSpeed ? roadDays(e,land[i],roadSpeed) : land[i];
                const arid = Math.max(0, e.arid || 0);
                contact(e.a,e.b,days,i,undefined,arid);
                if (!e.oneWay) contact(e.b,e.a,days,i,undefined,arid);
            }
            for (const [b, incoming] of shipping) for (const lane of incoming) contact(lane.r,b,lane.days,-1,lane.lane,0);
            const routes = new Set([...contacts.values(), ...heavy.values()]);
            for (const route of Array.from(routes).sort((a,b) => a.effDays - b.effDays)) {
                const {from,to,days,arid,edge,a,b,lane} = route;
                const pair = owner[a] * states.length + owner[b];
                const sea = edge < 0;
                const ratio = from.people / to.people;
                const lossFactor = sea ? 1 + days / 145 : 1 + days / (44 / (1 + .65 * arid));
                for (let k = 0; k < keys.length; k++) {
                    if (from.surplus[k] <= 0) continue;
                    const choices = keys[k] === 'stone' || keys[k] === 'clay' ? heavy : contacts;
                    if (choices.get(pair) !== route) continue;
                    const demand = target(to.stage, k) - to.domestic[k] - to.imported[k];
                    if (demand <= 0) continue;
                    // 账本是每千人供应强度。先按双方可达人口和运损反算发货量，不得动用出口国预留。
                    if (households && report && from.report)
                        from.offers ??= ResourceBalance.mineralOffers(geo, households, report, from.report, from.regions);
                    const available = from.offers
                        ? Object.values(from.offers).reduce((sum, stock) => sum + stock[k], 0)
                        : from.surplus[k];
                    const sent = Math.min(available, from.surplus[k], demand * lossFactor / ratio);
                    if (sent <= 1e-9) continue;
                    from.surplus[k] -= sent;
                    from.exported[k] += sent;
                    const landed = Math.min(demand, sent * ratio / lossFactor);
                    to.imported[k] += landed;
                    // 仅从本国产出中按实际配比出口，进口不能再次转卖。
                    if (report && from.report && to.report) {
                        for (const [id, amounts] of Object.entries(from.report.products)) {
                            const fraction = from.offers ? (from.offers[id]?.[k] ?? 0) / available : amounts[k] / from.domestic[k];
                            if (!(fraction > 0)) continue;
                            const outgoing: Record<string, number[]> = from.report.exportedProducts ??= Object.create(null);
                            const exported = outgoing[id] ??= keys.map(() => 0);
                            const imported = to.report.importedProducts[id] ??= keys.map(() => 0);
                            const shipped = sent * fraction, received = landed * fraction;
                            if (from.offers) from.offers[id][k] = Math.max(0, from.offers[id][k] - shipped);
                            exported[k] += shipped;
                            imported[k] += received;
                            // 运单的发出和到岸都用买方强度，mineralShipments 统一乘买方可达人口。
                            report.flows.push({ from:a, to:b, days, mode:edge >= 0 ? 'road' : lane?.startsWith('river') ? 'river' : 'sea', edge,
                                ...(lane !== undefined && {lane}), good:id, sent:shipped * ratio, received });
                        }
                    }
                }
            }
            for (const [p,m] of markets) {
                let home = 0, imported = 0;
                const supply: Partial<Record<ResourceKey,number>> = {};
                for (let k=0; k<keys.length; k++) {
                    const kept = Math.max(0, m.domestic[k] - m.exported[k]);
                    if (m.report) {
                        m.report.domestic[k] = kept;
                        m.report.imported[k] = m.imported[k];
                        if (kept < m.domestic[k]) {
                            for (const [id, amounts] of Object.entries(m.report.products))
                                amounts[k] -= m.report.exportedProducts?.[id]?.[k] ?? 0;
                        }
                    }
                    supply[keys[k]] = Math.min(1, (kept + m.imported[k]) / strategicTarget);
                    if (kept >= .1) home |= 1 << k;
                    if (m.imported[k] >= .1) imported |= 1 << k;
                }
                if (m.report) {
                    for (const [id, imports] of Object.entries(m.report.importedProducts)) {
                        const product = m.report.products[id] ??= keys.map(() => 0);
                        for (let k = 0; k < keys.length; k++) product[k] += imports[k];
                    }
                }
                const bonus = Math.round(1000 * armament(supply));
                equipment[states[p].cap] = bonus / 1000;
                // 装备看达标比例，盐渍储粮、农具和建材的承载收益按实际留用强度计。
                // 恢复量纲并在专用需求处封顶，不能因达标比例为 1 而放大用料。
                m.administration = strategicTarget * (.009 * supply.salt! + .007 * supply.iron! +
                    .004 * Math.max(supply.stone!, supply.clay!));
                const prev = states[p].minerals?.at(-1);
                if ((prev?.[1] ?? 0) === home && (prev?.[2] ?? 0) === imported && (prev?.[3] ?? 0) === bonus) continue;
                const records = states[p].minerals ??= [];
                if (prev?.[0] === year) records.pop();
                records.push([year,home,imported,bonus]);
            }
            for (let r = 1; r <= R.nR; r++) if (Number.isFinite(distance[r])) {
                equipment[r] = equipment[states[owner[r]].cap];
            }
            return report;
        }
        const available = new Float64Array(keys.length);
        function opportunity(p: number, r: number) {
            const m = markets.get(p);
            if (!m || !m.people || !mines[r].length || !productivity[r]) return;
            // 矿区吸引力取决于这批矿一年能缓解多少本国短缺。多个矿点先合并，
            // 按剩余储量封顶，只估算机会，不在比较目标时预扣库存。
            available.fill(0);
            for (const i of mines[r]) {
                const k = d.resource[i], name = keys[k];
                if (name === 'stone' || name === 'clay') continue;
                const rate = annualOutput(i, m.stage, r);
                if (!deposits) available[k] += rate;
                else for (const lot of deposits[i] ?? []) available[k] += Math.min(lot.remaining, rate * lot.rate);
            }
            const units = ResourceRules.oreUnits(m.people);
            let best = .16, key: ResourceKey | undefined;
            for (let k = 0; k < available.length; k++) {
                if (!available[k]) continue;
                const need = target(m.stage, k);
                const deficit = need - Math.max(0, m.domestic[k] - m.exported[k]) - m.imported[k];
                if (deficit <= 0) continue;
                const score = (deficit / need) * (available[k] / (available[k] + deficit * units));
                if (score > best) { best = score; key = keys[k]; }
            }
            return key ? { key, score: best } : undefined;
        }
        function capacity(p: number, r: number) {
            return p >= 0 && suppliedBy[r] === p ? markets.get(p)!.administration : 0;
        }
        function founding(r: number, stage: number, stress: number) {
            let local = 0;
            const available = Math.max(s.gwWellAccess[r], s.irrigationRel[r]) * (1 - stress);
            for (const i of mines[r]) {
                const key = keys[d.resource[i]];
                if (key !== 'stone' && key !== 'clay')
                    local = Math.max(local, extract(i, stage, available));
            }
            return 1 + .08 * local;
        }
        return {update, equipment, opportunity, capacity, founding};
    }
    G.HumanEconomy = { allocate, snapshotFood, harborRoutes, strategicResources, armament };
})(typeof self !== 'undefined' ? self : globalThis);
