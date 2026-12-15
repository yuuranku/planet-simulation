        return {
            hist, ...(generatedProvinces && { generatedProvinces }),
            W: WSoc, H: HSoc, country: stateSoc, province, culture, language: langOut, religion, gov, nominal: claimed, tribe, jimi, popDensity: density, agri: pot, hab,
            countries, provinces, cultures: culturesSoc, languages, religions, tribes, jimis, cities: cityOut, roads: roadOut, bridges: [], labels: labelsSoc, riverNames,
            plates: PSoc.plates.map(p => { const x = (p.lon + 180) / 360 * PSoc.W, y = (90 - p.lat) / 180 * PSoc.H; const ci = Math.min(HSoc - 1, (y / 2) | 0) * WSoc + Math.min(WSoc - 1, (x / 2) | 0); const lib = land[ci] && civ[ci] > 0 ? libAt(ci) : LIBS[p.id % LIBS.length]; const desc = !p.continental ? (p.area > 0.06 * 4 * Math.PI ? '大洋' : '海') : (T[ci] < -4 ? '冻原' : e[ci] > 1500 ? '高原' : '平原'); return { name: drawSoc(lib, 'regions').replace(/(地区|平原|高原)$/, '') + desc + '板块', x, y, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental }; }),
            symbols: PSoc.volcanoes.filter(([x, y]) => PSoc.elev[Math.floor(y) * PSoc.W + Math.floor(x)] > -400).map(([x, y]) => ['volcano', x, y]),
            // 文明 / 语言影响强度：到本文明（语言）起源核心的扩散代价，按各自 90% 分位归一 → 核心浓、边缘淡（与实际治理同样的渐变）
            ...(() => {
                const inf = (lab, cost) => {
                    let mx = 0;
                    for (let i = 0; i < N; i++)
                        if (lab[i] > mx)
                            mx = lab[i];
                    const n = mx + 1, buckets = Array.from({ length: n }, () => []);
                    for (let i = 0; i < N; i += 3)
                        if (lab[i] >= 0 && isFinite(cost[i]))
                            buckets[lab[i]].push(cost[i]);
                    const q = buckets.map(b => { if (!b.length)
                        return 1; b.sort((x, y) => x - y); return Math.max(1e-6, b[Math.floor(b.length * 0.9)]); });
                    const out = new Uint8Array(N);
                    for (let i = 0; i < N; i++)
                        if (lab[i] >= 0) {
                            const c = isFinite(cost[i]) ? cost[i] / q[lab[i]] : 1.2;
                            out[i] = Math.round(255 * Math.max(0.14, Math.min(1, 1.12 - 0.95 * Math.pow(c, 0.85))));
                        }
                    return out;
                };
                return { civInf: inf(culture, CV.cost), langInf: inf(langOut, LG.cost) };
            })(),
            libs: LIBS.map(l => ({ id: l.id, label: l.label, style: l.style, mode: l.mode, x: l.x?.city ? { city: l.x.city } : undefined, cat: l.cat, base: l.base, c: l.c, cities: l.n.cities, rivers: l.n.rivers, lakes: l.n.lakes, mountains: l.n.mountains, regions: l.n.regions, streets: l.n.streets || [] })), civ, oceanCoast,
            stats, routes: routeList, cost: roadFr, roadTier, land, ice, cellKm, govDays, era, admin: AD
        };
    }
    G.Society = { run, marketRoads, roadApproaches, roadBridges, connectRoads, shapeRoad, gridDistance, repairRoadLinks, landRoadAnchor, provinceSeatScores, settlementClimateAt };
})(typeof self !== 'undefined' ? self : this);
