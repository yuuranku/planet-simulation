/* Historical facts for on-demand lives. Never substitute terminal or future data. */
(function (G: any) {
    'use strict';
    const caches = new WeakMap();
    function rowAt(rows: any, year: number) { let result: any = null; for (const row of rows || []) {
        if (row[0] > year)
            break;
        result = row;
    } return result; }
    function logAt(log: any, region: number, year: number, key: string = 'val') {
        if (!log || !log.off || region < 1 || region + 1 >= log.off.length)
            return -1;
        let low = log.off[region], high = log.off[region + 1] - 1, value = -1;
        while (low <= high) {
            const mid = (low + high) >>> 1;
            if (log.year[mid] <= year) {
                value = log[key][mid];
                low = mid + 1;
            }
            else
                high = mid - 1;
        }
        return value;
    }
    const exists = (city: any, year: number) => !!city && city.founded <= year && !(city.ruined != null && city.ruined > 0 && year >= city.ruined);
    const culture = (h: any, id: number) => id >= 0 ? h.civs[id] : id <= -2 ? h.ancient[-2 - id] : null;
    function sampleAt(h: any, year: number) {
        let sample: any = null;
        for (const s of h.human?.snapshots || []) {
            if (s.year > year)
                break;
            if (Number.isFinite(s.calculatedThroughYear) && s.calculatedThroughYear > year)
                continue;
            sample = s;
        }
        return sample;
    }
    function population(h: any, regions: any, year: number) {
        const s = sampleAt(h, year);
        if (!s)
            return { available: false, year: null, groups: [], total: 0, reason: '此前没有可用的人口采样，请选择较晚年份。' };
        const groups: any = [];
        let total = 0;
        for (const region of regions)
            for (let i = s.offsets[region]; i < s.offsets[region + 1]; i++) {
                const n = s.population[i], faith = s.religion[i];
                if (!(n > 0))
                    continue;
                // An inconsistent record must not fabricate a religion before its founding.
                if (faith >= 0 && (!h.religions[faith] || !Number.isFinite(h.religions[faith].founded) || h.religions[faith].founded > year))
                    continue;
                groups.push({ region, species: s.species[i], culture: s.culture[i], religion: faith, population: n });
                total += n;
            }
        return { available: total > 0, year: s.year, calculatedThroughYear: s.calculatedThroughYear ?? s.year, groups, total, source: 'human.snapshots', reason: total ? '' : '当地在此前采样中没有符合条件的居民。' };
    }
    function polity(h: any, id: number, year: number) {
        const p = h.polities?.[id];
        if (!p || year < p.born || (p.died != null && year >= p.died))
            return null;
        const name = rowAt(p.names, year), gov = rowAt(p.gov, year), ruling = rowAt(p.rulingCulture, year);
        return { id, name: name ? name[1] : '国名未记录', government: gov ? gov[1] : null, rulingCulture: ruling ? ruling[1] : p.initialCiv ?? null };
    }
    function district(h: any, region: number, year: number): any {
        const owner = logAt(h.own, region, year, 'owner'), province = logAt(h.provLog, region, year), s = sampleAt(h, year);
        return { region, year, owner, polity: polity(h, owner, year), province, culture: logAt(h.cultLog, region, year), religion: logAt(h.relLog, region, year), food: s?.localFood ? { year: s.localFood.sampleYear, available: s.localFood.available[region], demand: s.localFood.demand[region] } : null };
    }
    function location(h: any, selection: any, year: number) {
        if (!Number.isFinite(year) || year < 0 || year >= h.E + 1)
            throw Error('年份必须在已推演的世界历史范围内。');
        const id = Number(selection.id), kind = selection.kind;
        if (kind === 'city') {
            const c = h.cities[id];
            if (!c)
                throw Error('城市不存在。');
            const active = exists(c, year), nm = rowAt(c.names, year);
            const cityName = nm ? nm[1] : (active && c.name ? c.name : '尚未建成的城市');
            return { kind, id, year, exists: active, regions: [c.r], name: cityName, x: c.x, y: c.y, ...district(h, c.r, year), reason: active ? '' : `所选年份城市${year < c.founded ? '尚未建立' : '已经毁弃'}。可选择该地乡村出生。` };
        }
        if (kind === 'province') {
            const p = h.provinces[id];
            if (!p)
                throw Error('省份不存在。');
            const active = year >= p.created && (p.abolished == null || year < p.abolished), regions: any = [];
            if (active)
                for (let r = 1; r <= h.nR; r++)
                    if (logAt(h.provLog, r, year) === id)
                        regions.push(r);
            const nm = rowAt(p.names, year);
            const ok = active && regions.length > 0;
            return { kind, id, year, exists: ok, regions, name: nm ? nm[1] : '尚未设立的省份', reason: ok ? '' : active ? '所选年份没有可用辖区。' : '所选年份省份尚未设立或已经撤销。' };
        }
        if (kind === 'rural' && Number.isInteger(id) && id > 0 && id <= h.nR) {
            const info = district(h, id, year), nm = info.province >= 0 ? rowAt(h.provinces[info.province]?.names, year)?.[1] : null;
            return { kind, id, year, exists: true, regions: [id], name: nm ? nm + '乡间' : `第 ${id} 地区乡间`, x: h.cx[id], y: h.cy[id], ...info };
        }
        throw Error('地点类型无效。');
    }
    function cache(h: any) {
        if (caches.has(h))
            return caches.get(h);
        const effects: any = Array.from({ length: h.nR + 1 }, () => []), roadGraph: any = new Map(), cityIdx: any = new Map(), campaigns: any = new Map((h.military?.campaigns || []).map((c: any) => [c.id, c]));
        h.cities.forEach((c: any, id: any) => { if (c.idx >= 0)
            cityIdx.set(c.idx, id); });
        for (const e of h.military?.effects || [])
            for (const r of new Set<number>(e.regions || []))
                if (effects[r])
                    effects[r].push(e);
        // Only explicitly located historical events qualify as local exposure.
        for (let i = 0; i < (h.events || []).length; i++) {
            const e = h.events[i];
            if (!['plague', 'disaster', 'ruin'].includes(e.kind) || !effects[e.r])
                continue;
            const regions: number[] = e.kind === 'plague' && e.regions?.length ? e.regions : [e.r];
            const effect = { id: 'history-event-' + i, kind: e.kind, startYear: e.time, endYear: e.time,
                regions, severity: .25, source: 'events', text: e.text };
            for (const r of regions) effects[r]?.push(effect);
        }
        // Keep route records intact, but split their graph edges where another
        // road terminates at an inserted vertex. A city is a terminal, not a
        // shortcut through which every city in the network becomes a neighbour.
        const width = h.FW, point = (x: number, y: number) => {
            if (width > 0)
                x = ((x % width) + width) % width;
            const xx = width > 0 ? Math.round(x * 20) % (width * 20) : Math.round(x * 20);
            return 'p:' + xx + ',' + Math.round(y * 20);
        }, city = (id: any) => 'c:' + id;
        const links: any = [], junctions: any = new Set();
        for (const rd of h.roads || []) {
            const a = rd.sa < 0 ? null : cityIdx.get(rd.sa), b = rd.sb < 0 ? null : cityIdx.get(rd.sb);
            if (a === undefined || b === undefined)
                continue;
            const lines = (rd.lines || []).filter((line: any) => line.length >= 4);
            for (const line of lines) {
                junctions.add(point(line[0], line[1]));
                junctions.add(point(line.at(-2), line.at(-1)));
            }
            links.push({ rd, a, b, lines });
        }
        const edge = (a: any, b: any, rd: any) => { if (a === b)
            return; for (const [u, v] of [[a, b], [b, a]]) {
            if (!roadGraph.has(u))
                roadGraph.set(u, []);
            roadGraph.get(u).push({ to: v, road: rd });
        } };
        for (const { rd, a, b, lines } of links) {
            // Preserve direct city-to-city relations already supplied by the history.
            if (a != null && b != null && a !== b)
                edge(city(a), city(b), rd);
            if (lines.length) {
                const first = lines[0], last = lines[lines.length - 1];
                if (a != null)
                    edge(city(a), point(first[0], first[1]), rd);
                if (b != null)
                    edge(city(b), point(last.at(-2), last.at(-1)), rd);
            }
            for (const line of lines) {
                let prev = point(line[0], line[1]);
                for (let i = 2; i < line.length; i += 2) {
                    const k = point(line[i], line[i + 1]);
                    if (i === line.length - 2 || junctions.has(k)) {
                        edge(prev, k, rd);
                        prev = k;
                    }
                }
            }
        }
        const result = { effects, roadGraph, cityIdx, campaigns };
        caches.set(h, result);
        return result;
    }
    function effects(h: any, region: number, from: number, to: number) { return (cache(h).effects[region] || []).filter((e: any) => e.startYear <= to && e.endYear >= from); }
    function campaign(h: any, id: any) { return cache(h).campaigns.get(id) || null; }
    function roadsFrom(h: any, cityId: number, year: number) {
        if (!exists(h.cities[cityId], year))
            return [];
        const { roadGraph, cityIdx } = cache(h), start = 'c:' + cityId, seen: any = new Set([start]), queue = [start], result: any = [];
        const usable = (link: any) => { const r = link.road, a = r.sa < 0 ? null : cityIdx.get(r.sa), b = r.sb < 0 ? null : cityIdx.get(r.sb); return r.year <= year && (a == null || exists(h.cities[a], year)) && (b == null || exists(h.cities[b], year)); };
        for (let i = 0; i < queue.length; i++) {
            const node = queue[i], links = (roadGraph.get(node) || []).filter(usable);
            const arrivals = node.startsWith('p:') ? links.filter((link: any) => link.to.startsWith('c:') && link.to !== start) : [];
            // Do not traverse through the next city to reach more distant cities.
            for (const link of arrivals)
                if (!seen.has(link.to)) {
                    seen.add(link.to);
                    result.push({ to: Number(link.to.slice(2)), road: link.road });
                }
            if (arrivals.length)
                continue;
            for (const link of links) {
                if (seen.has(link.to))
                    continue;
                seen.add(link.to);
                if (link.to.startsWith('c:'))
                    result.push({ to: Number(link.to.slice(2)), road: link.road });
                else
                    queue.push(link.to);
            }
        }
        return result;
    }
    G.HistoryQuery = { rowAt, logAt, exists, culture, sampleAt, population, polity, district, location, effects, campaign, roadsFrom };
})(typeof self !== 'undefined' ? self : globalThis);
