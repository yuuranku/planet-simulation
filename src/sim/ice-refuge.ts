/* 冰缘定居。冰雪只提供融水，人口与粮食仍来自可达的常住聚落区。 */
(function (G: any) {
'use strict';

function select({ P, Cl, Hy, M, domain, civ, weight, popTotal, pot, oceanCoast, seaIce,
                  cosL, cellKm, supportsTown, settlements, surface }: any) {
    const { W:fw, H:fh, elev } = P, W = fw / 2, H = fh / 2, km = cellKm / 2;
    const occupied = new Set(settlements.map((s: any) => s.cell));
    const lines = new Set();
    for (const l of M.ley)
        for (const [x,y] of l.pts) lines.add(G.MagicField.cell(M,x,y));
    for (const n of M.nodes) lines.add(G.MagicField.cell(M,n.x,n.y));
    const wrap = (x: number) => (x + fw) % fw;
    let best = null;
    // 只在已有文明与人口腹地的冰缘寻找台地。不能把冰帽改成耕地。
    for (let j = fw; j < fw * (fh - 1); j++) {
        if (Cl.snow[j] !== 2 || elev[j] <= 0 || elev[j] > 4300 || Hy.lake[j]) continue;
        const x = j % fw, y = Math.floor(j / fw), X = x >> 1, Y = y >> 1;
        const cell = Y * W + X, zone = M.surface.zone[j];
        if (!domain[cell] || !civ[cell] || occupied.has(cell) || (zone && zone !== 3) || !supportsTown(cell)) continue;
        const fx = x + .5, fy = y + .5, m = G.MagicField.cell(M, fx, fy);
        const mana = M.mana[m] / 100, east = cosL[Y];
        let vent = Infinity;
        for (const [vx,vy] of P.volcanoes) {
            const dx = Math.abs(vx - fx);
            vent = Math.min(vent, km * Math.hypot(Math.min(dx, fw - dx) * east, vy - fy));
        }
        // 火口附近不稳定。离开地热带后，供暖只能依托聚集的魔力。
        if (vent < 6) continue;
        const geothermal = vent < 58;
        if (!geothermal && !(M.settings.society && mana >= (lines.has(m) ? .47 : .68))) continue;
        const heat = geothermal ? 1 - vent / 135 : mana * (lines.has(m) ? 1 : .85);
        if (heat < .45 || Cl.Tann[j] < -8 - 21 * heat) continue;
        let snow = 0, rock = 0, relief = 0, unstable = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const k = (y + dy) * fw + wrap(x + dx);
            if (M.surface.zone[k] === 6) unstable = true;
            if (elev[k] <= 0 || Hy.lake[k]) continue;
            rock++;
            if (Cl.snow[k] === 2) snow++;
            relief = Math.max(relief, Math.abs(elev[k] - elev[j]));
        }
        const stability = 1 - relief / Math.min(2200, 600 + 70 * km);
        if (unstable || rock < 7 || snow < 3 || stability < .3) continue;
        // 与人口分摊共用五格见方的腹地。检查整条补给路，不能隔海借粮。
        let supply = 0, supplyKm = 0, supplySource;
        for (let row = Math.max(0, Y - 2); row <= Math.min(H - 1, Y + 2); row++)
            for (let dx = -2; dx <= 2; dx++) {
                const col = (X + dx + W) % W, a = row * W + col;
                if (!domain[a] || !civ[a] || a === cell) continue;
                const people = weight[a] * popTotal, coast = oceanCoast[a] && !seaIce[a];
                if (people < 500 || (!coast && pot[a] < .12)) continue;
                const d = km * Math.hypot((2 * (X + dx) + 1 - fx) * east, 2 * row + 1 - fy);
                if (d > 115) continue;
                const q = Math.min(1, Math.sqrt(people / 5000)) * (1 - d / 170);
                if (q <= supply || !surface.segment(fx, fy, 2 * col + 1, 2 * row + 1, 0)) continue;
                supply = q;
                supplyKm = Math.round(d);
                supplySource = coast ? 'coast' : 'valley';
            }
        if (supply < .33) continue;
        const water = Math.min(1, heat * (1 + snow / 9));
        const score = .34 * heat + .31 * supply + .24 * stability + .11 * water + (zone === 3 ? .25 : 0);
        if (best && best.score >= score) continue;
        const kind = geothermal ? 'geothermal' : (zone === 3 || lines.has(m) || east <= .7) ? 'monastery' : 'dome';
        const capacity = Math.round(10 + 80 * heat * supply * stability) * 100;
        const refuge = { kind, heat, supply, stability, water, mana, capacity, supplyKm, supplySource,
            heatSource: geothermal ? 'geothermal' : lines.has(m) ? 'ley' : 'mana' };
        best = { cell, fx, fy, fcell:j, type:'town', tier:'town', role:'urban', refuge, score };
    }
    return best;
}

// 每份粮食可供一人一个月。先保住同一批住户的住处和口粮，缺口不可相加。
function month(stock: number, production: number, arrival: number, demand: number, heat: number) {
    const balance = stock + production + arrival - demand;
    const shortage = Math.max(0, -balance), cold = Math.max(0, demand - heat);
    return { production, arrival, demand, stock:Math.max(0, balance), heat, shortage, cold,
        displaced:Math.max(shortage, cold) };
}

// 只分摊该年的实际可用总量。季节只改变到货时间，不制造货物、存粮或迁徙。
function budget(refuge: any, pop: number, year: number, endYear: number, era: number, north: boolean, foodRatio: number, importShare: number, openingStock: number = 0) {
    const demand = Math.max(0, Math.round(pop));
    const total = Math.floor(12 * demand * Math.max(0, foodRatio));
    const imports = Math.round(total * Math.min(1, Math.max(0, importShare)));
    const local = total - imports;
    const rows = [], unitHeat = Math.min(1, Math.max(0, refuge.heat));
    const seasonality = (era === 2 ? .32 : .65) * (1 - .5 * refuge.supply);
    let stock = openingStock, peakDisplaced = 0;
    let grown = 0, delivered = 0, daylight = 0;
    for (let i = 1; i <= 12; i++) {
        const summer = (north ? -1 : 1) * Math.cos(Math.PI * (i - 1) / 6);
        daylight += summer;
        // 用累计比例取整，最后一月只结清余数。
        const toDate = (n: number, amplitude: number) => i === 12 ? n : Math.round(n * (i + daylight * amplitude) / 12);
        const production = toDate(local, .4 * (1 - unitHeat)) - grown;
        const arrival = toDate(imports, seasonality) - delivered;
        grown += production;
        delivered += arrival;
        const efficiency = 1 - (1 - summer) * (refuge.heatSource === 'geothermal' ? .05 : .12);
        const heat = Math.floor(refuge.capacity * unitHeat * efficiency);
        const row = month(stock, production, arrival, demand, heat);
        rows.push({ month:i, ...row });
        stock = row.stock;
        peakDisplaced = Math.max(peakDisplaced, row.displaced);
    }
    return { year:Math.min(year, endYear), rows, openingStock, peakDisplaced };
}

G.IceRefuge = { select, month, year:budget };
})(globalThis);
