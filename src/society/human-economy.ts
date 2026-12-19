/* Annual food accounting, recalculated once per historical tick.
 * Units: person-food-years, labour-hours/person-food-year, route days.
 * No currency, stockpiling or external supply. Sea deliveries require an eligible ancient port.
 * Production, transport capacity and loss coefficients are model assumptions.
 */
(function (G: any) {
    'use strict';
    // Region edges never change after they are built, so the neutral (no species,
    // no culture) route duration is computed once per edge list, not every tick.
    const neutralDays = new WeakMap<any, Float64Array>();
    function edgeDays(edges: any) {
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
    // 仅使用历史上开通、且一端确是远古港镇的航线。邻海区块间没有航线时不能凭空运粮。
    function harborRoutes(h: any, C: any, seaSpeed: number) {
        if (!h.settlements.some((s: any)=>s.ancientPort)) return [];
        const routes: any[] = [];
        for(const lane of C.lanes) {
            if(lane.kind!=='sea' || !(lane.km>0)) continue;
            const start=C.cities[lane.sa], end=C.cities[lane.sb];
            if(!start?.r || !end?.r || start.r===end.r) continue;
            if(!h.settlements[start.idx]?.ancientPort && !h.settlements[end.idx]?.ancientPort) continue;
            const source = h.seaLanes?.[Number(lane.id.slice(3))];
            if (!source) continue;
            routes.push({a:start.r,b:end.r,start,end,year:lane.year,days:2+lane.km/seaSpeed,oneWay:source.oneWay});
        }
        return routes;
    }
    function allocate({ R, human, species, popTotal, stage, potentialAt, effectsAt, routesAtSea, year }: any) {
        if (typeof effectsAt !== 'function')
            throw Error('缺少人口组的文化与宗教效果');
        const n = R.nR, demand = new Float64Array(n + 1), production = new Float64Array(n + 1);
        const available = new Float64Array(n + 1), capacity = new Float64Array(n + 1), surplus = new Float64Array(n + 1);
        const population = new Float64Array(n + 1), cost = new Float64Array(n + 1), tradeCapacity = new Float64Array(n + 1), tradeLoss = new Float64Array(n + 1);
        const laborByStage = Array.from({ length: 9 }, (_: any, s: number) => G.HumanAnchors.production({ laborHours: 180 / (1 + .1 * s), transportHours: 0, trainingHours: 0, trainingOutput: 1, materialHours: 0, yieldRate: 1 }).hoursPerUnit);
        for (let r = 1; r <= n; r++) {
            const p = human.total(r), st = Math.max(0, Math.min(8, stage[r] || 0));
            if (!Number.isFinite(p) || p < 0 || !Number.isFinite(R.weight[r]) || R.weight[r] < 0 || !Number.isFinite(popTotal) || popTotal < 0)
                throw Error('粮食人口或区域产能无效');
            population[r] = p;
            const dry = Number.isFinite(R.Pr?.[r]) && R.Pr[r] < 400, river = R.river?.[r] > 0, mountain = R.eN?.[r] >= .4;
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
            // Labour limits how much of the region's agricultural potential can be used.
            const potential = potentialAt ? potentialAt(r) : R.weight[r] * popTotal * (.15 + .85 * st / 8); // 时代与治理下的承载之限（与人口账本同一套）
            production[r] = Math.min(labor * (1.2 + .2 * st), potential);
            available[r] = production[r];
            surplus[r] = Math.max(0, production[r] - demand[r]);
            cost[r] = laborByStage[Math.floor(st)] * (labor > 0 ? weightedCost / labor : 1);
            tradeCapacity[r] = labor > 0 ? weightedTrade / labor : 1;
            tradeLoss[r] = labor > 0 ? weightedLoss / labor : 1;
        }
        // 同一供需对只保留到岸成本最低的路线，进口不得转售。
        const cheapest = new Map(), neutral = edgeDays(R.edges);
        const missing = Float64Array.from(demand, (v, r) => Math.max(0, v - production[r]));
        const landCount=R.edges.length, edgeCount=landCount+(routesAtSea?.length || 0);
        for (let ek = 0; ek < edgeCount; ek++) {
            const sea=ek>=landCount;
            const e = sea ? routesAtSea[ek-landCount] : R.edges[ek];
            if (sea && (year<e.year || !G.HistoryCities.cityExists(e.start,year) || !G.HistoryCities.cityExists(e.end,year))) continue;
            if (e.sea || !Number.isInteger(e.a) || !Number.isInteger(e.b) || e.a < 1 || e.b < 1 || e.a > n || e.b > n)
                continue;
            const days = sea ? e.days : neutral[ek];
            if (!Number.isFinite(days) || days < 0) continue;
            const toll = e.tollLaborHours === undefined ? 0 : e.tollLaborHours;
            if (!Number.isFinite(toll) || toll < 0)
                throw Error('粮食通行费劳动时数无效');
            const from = surplus[e.a] > 0 ? e.a : e.b, to = from === e.a ? e.b : e.a;
            if (surplus[from] <= 0 || !missing[to] || sea && e.oneWay && from!==e.a) continue;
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
        function deliver(p: { from: number; to: number; retention: number; sentLimit: number; price: number; used?: boolean }, wanted: number): number {
            const { from, to, retention } = p;
            const quantity = Math.min(missing[to], wanted, Math.min(surplus[from], p.sentLimit) * retention);
            if (!(quantity > 0)) return 0;
            if (!p.used) { p.used = true; exchanges++; }
            const sent = quantity / retention;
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
        const requested = new Float64Array(n + 1), offered = new Float64Array(n + 1);
        for (let i = 0, j; i < routes.length; i = j) {
            const first = routes[i];
            j = i + 1;
            while (j < routes.length && routes[j].urgency === first.urgency && routes[j].price === first.price) j++;
            if (j === i + 1) {
                deliver(first, missing[first.to]);
                continue;
            }
            // 同档同时报价。供方按缺口比例分粮，受方按报价比例收粮。遇到运力上限时再分剩余份额。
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
        return { foodDemand: demand, foodProduction: production, foodAvailable: available, effectiveCapacity: capacity,
            foodImport: imported, foodExport: exported, foodExportLoss: exportLoss, importedLaborCost, unitCost,
            summary: { exchanges, totalExport, totalImport, loss, unmet } };
    }
    G.HumanEconomy = { allocate, harborRoutes };
})(typeof self !== 'undefined' ? self : globalThis);
