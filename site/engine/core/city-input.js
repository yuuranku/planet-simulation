/* 城市生成器的世界输入适配器（只读）。
 * 从世界 Worker 已有的高程、海湖水面、河流、道路、气候与人文数据截取城市窗口，
 * 投影到以城市为原点的局部米坐标（x 向东、y 向南），输出 town-input-v1。
 * 不修改世界的任何字段；格下的河曲与无路城市的出入口由城市生成器推导，并写入 derived 说明。 */
(function (G) {
    'use strict';
    const M = Math;
    // 每平方千米的建成区人口（含院落与菜园的毛密度），只用来定窗口大小
    const DENSITY = { preindustrial: 11000, industrial: 15000 };
    function riverWidth(q) { q = M.max(1, q); return M.max(5, q < 20000 ? 2.1 * M.sqrt(q) : 297 * M.pow(q / 20000, 0.3)); }
    function build(world, R, idx, worldKey) {
        const c = world.Cv.cities[idx];
        if (!c)
            return null;
        return buildAt(world, R, c, { worldKey, cityIndex: idx, roads: world.Cv.roads });
    }
    /* 关塞：与城市同一个城市生成器。驻守中的关塞按驻军人数生成堡垒（山口处为关城），
     * 已转为聚落的按那座聚落的人口与类型生成；道路取该年份已修成的历史道路。 */
    function buildFort(world, R, fortId, year, worldKey) {
        const { Cv, Hc } = world;
        if (!Hc || !Hc.Pol)
            return null;
        const { D, C, Pol } = Hc, f = Pol.forts.find(x => x.id === fortId);
        if (!f)
            return null;
        const yr = year === undefined || year === null || !Number.isFinite(year) ? D.E : M.max(0, M.min(D.E, year));
        if (yr < f.year)
            return null;
        const latest = (log) => { let r = null; for (const it of log) { if (it[0] > yr) break; r = it; } return r; };
        const status = latest(f.statusLog);
        let guard = null, capacity = 0;
        for (const entry of f.log) {
            if (entry[0] > yr) break;
            guard = entry;
            capacity = M.max(capacity, entry[1]);
        }
        if (!status || !guard)
            return null;
        const get = (log, region, key) => { let v = -1; for (let k = log.off[region]; k < log.off[region + 1]; k++) { if (log.year[k] > yr) break; v = log[key][k]; } return v; };
        const cityIndex = status[2], settlementIndex = status[3], hist = cityIndex >= 0 ? C.cities[cityIndex] : null;
        const settled = status[1] === 'settlement' && hist;
        const region = settled ? hist.r : f.region;
        const culture = get(Pol.cultLog, region, 'val'), religion = get(Pol.relLog, region, 'val'), owner = get(Pol.own, region, 'owner');
        const libObj = culture >= 0 ? Cv.hist.civLib[culture] : culture <= -2 && D.ancient[-2 - culture] ? D.ancient[-2 - culture].libObj : null;
        let name = f.name, tier = 'site', type = 'fort', pop = guard[1], x = f.x, y = f.y;
        if (settled) {
            name = hist.name;
            for (const it of hist.names || []) { if (it[0] > yr) break; name = it[1]; }
            tier = hist.tier || 'town';
            type = hist.type || '';
            const present = yr === D.E && settlementIndex >= 0 ? Cv.cities[settlementIndex] : null;
            if (present) { pop = present.pop; x = present.x; y = present.y; }
            else if (C.popF) { const cnt = C.popNF, st = C.popStepF, sm = yr === D.E ? cnt - 1 : M.min(cnt - 1, M.floor(yr / st)); pop = C.popF[cityIndex * cnt + sm]; x = hist.x; y = hist.y; }
        }
        // 历史道路：只取该年份已修成的
        let roads = Cv.roads;
        if (yr < D.E && C.roads && Cv.hist && Cv.hist.roads) {
            roads = { trunk: [], regional: [], local: [] };
            for (const entry of C.roads) if (entry.year <= yr) {
                const src = Cv.hist.roads[entry.id];
                if (src && roads[src.imp]) roads[src.imp].push(...src.lines);
            }
        }
        const pol = owner >= 0 && Pol.polities[owner] ? Pol.polities[owner] : null;
        const country = yr === D.E && owner >= 0 ? (Cv.countries || []).findIndex(k => k?.fromHistory === owner) : -1;
        const c = { name, x, y, pop, tier, type, lib: libObj ? libObj.id : (Cv.libs && Cv.libs[0] ? Cv.libs[0].id : ''), civ: culture, rel: religion, country, countryName: pol ? pol.short : '' };
        const fid = String(fortId), num = [...fid].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 900000;
        const input = buildAt(world, R, c, { worldKey, cityIndex: 1000000 + num, roads, year: yr === D.E ? 'present' : yr, libObj, siteCapacity: settled ? pop : capacity });
        if (!input)
            return null;
        const pass = settled ? null : passSite(world, f);
        if (pass) {
            input.city.type = 'pass';
            input.derived.push('关隘据' + (pass === 'mountain-pass' ? '山口' : '交通要道') + '而建，位置取自史载过境道路。');
        }
        input.city.fort = { id: fid, status: status[1], siteType: pass || (settled ? 'settlement' : 'fort'), guards: guard[1], capacity, recordedYear: guard[0], since: status[0], built: f.year };
        if (!settled)
            input.derived.push(`第 ${yr} 年驻军 ${guard[1]} 人。截至该年，驻军最高 ${capacity} 人。`);
        return input;
    }
    function passSite(world, f) {
        const { P, cfg, Cv } = world;
        const route = Cv.hist.roads[f.road], site = f.site;
        const line = site && route?.lines[site.line], i = site?.segment * 2;
        if (!line || i + 3 >= line.length)
            return null;
        const kmY = M.PI * cfg.radius / P.H;
        const kmX = 2 * M.PI * cfg.radius / P.W * M.max(0.05, M.cos((0.5 - f.y / P.H) * M.PI));
        const dx = (line[i + 2] - line[i]) * kmX, dy = (line[i + 3] - line[i + 1]) * kmY;
        const length = M.hypot(dx, dy);
        if (!(length > 0))
            return null;
        const ux = dx / length, uy = dy / length;
        const height = (x, y) => G.Noise.surface(P.elev, P.W, P.H, f.x + x / kmX, f.y + y / kmY);
        const center = height(0, 0);
        // 早期或小比例尺世界的一格可达数十公里；山口证据取自选址道路两侧的世界地形。
        const spacing = M.sqrt(kmX * kmY);
        for (const radius of [0.5, spacing * 0.6, spacing * 1.1, spacing * 1.6]) {
            const shoulders = M.min(height(-uy * radius, ux * radius), height(uy * radius, -ux * radius));
            const approaches = M.max(height(ux * radius, uy * radius), height(-ux * radius, -uy * radius));
            if (center > 0 && shoulders - center > M.max(45, radius * 4) && shoulders - approaches > M.max(30, radius * 2))
                return 'mountain-pass';
        }
        // 同一路段可以兼具山口与交通要道；只有前者能作为城市生成垭口地形的依据。
        const mainRoute = route.imp === 'trunk' || route.imp === 'regional';
        return f.detourDisconnected || (mainRoute && f.detourDays >= 21) ? 'route-gate' : null;
    }
    function buildAt(world, R, c, ctx) {
        const t0 = performance.now();
        const { P, Hy, Cv, Cl, cfg } = world, W = P.W, H = P.H;
        const idx = ctx.cityIndex, worldKey = ctx.worldKey;
        const cellKm = 2 * M.PI * cfg.radius / W, lat = 90 - c.y / H * 180;
        const kmX = cellKm * M.max(0.05, M.cos(lat * M.PI / 180)), kmY = M.PI * cfg.radius / H;
        const pop = M.max(0, M.round(c.pop)), dens = DENSITY[Cv.era] || 11000;
        const rBuilt = M.min(2.8, M.sqrt(M.max(200, ctx.siteCapacity ?? pop) / dens / M.PI)) * 1000;
        const half = M.round(M.min(6500, M.max(1300, rBuilt * 2.4 + 700)));
        const n = M.min(225, M.max(97, (M.round(2 * half / 24) | 1)));
        const cell = 2 * half / (n - 1);
        const lakeF0 = Hy.lakeView || Hy.lakeSoft;
        // 港城：世界格约 18 公里，城市窗口只有几公里，岸线常落在窗口外。按世界岸线找最近的海（湖港找湖），
        // 把窗口挪到岸边，让岸线落在离城心约三分之一窗口处；道路、河流随窗口一起换算，仍从内陆进城。
        let sx = 0, sy = 0;
        const portLike = /port/.test(c.type || '') || c.coastal;
        if (portLike) {
            const wantLake = c.type === 'lake-port';
            const wet = (gx, gy) => {
                const yy = M.min(H - 0.001, M.max(0, gy));
                if (wantLake) return lakeF0 ? G.Noise.surface(lakeF0, W, H, gx, yy) > 0.45 : false;
                return G.Noise.coastSurface(P.elev, W, H, gx, yy, true) <= 0;
            };
            let hit = null;
            for (let r = 0.25; r <= 30 && !hit; r += 0.25) for (let a = 0; a < 64; a++) {
                const ang = a / 64 * M.PI * 2, x = M.cos(ang) * r * 1000, y = M.sin(ang) * r * 1000;
                if (wet(c.x + x / (1000 * kmX), c.y + y / (1000 * kmY))) { hit = { x, y, r: r * 1000 }; break; }
            }
            const want = half * 0.32;
            // 城址本身落在水面上（世界格比城图粗得多，湖港、岛港的城点常常就在水面里）：
            // 往最近的陆地方向挪，让城心离岸约半个城区，岸线落在城的一侧——不然整个窗口都是水，城只能长在河堤上
            const dryAt = (gx, gy) => {
                const yy = M.min(H - 0.001, M.max(0, gy));
                if (G.Noise.coastSurface(P.elev, W, H, gx, yy, true) <= 0) return false;
                return !(lakeF0 && G.Noise.surface(lakeF0, W, H, gx, yy) > 0.45);
            };
            if (!dryAt(c.x, c.y)) {
                let land = null;
                for (let r = 0.2; r <= 30 && !land; r += 0.2) for (let a = 0; a < 72; a++) {
                    const ang = a / 72 * M.PI * 2, ux = M.cos(ang), uy = M.sin(ang), x = ux * r * 1000, y = uy * r * 1000;
                    const g = (d) => dryAt(c.x + (x + ux * d) / (1000 * kmX), c.y + (y + uy * d) / (1000 * kmY));
                    // 要一片真的陆地，不是一道窄堤：沿这个方向再往里几百米也还是干的
                    if (g(0) && g(rBuilt * 0.5 + 200) && g(rBuilt + 400)) { land = { x, y, ux, uy }; break; }
                }
                if (land) {
                    const inl = M.max(250, rBuilt * 0.55);
                    sx = land.x + land.ux * inl;
                    sy = land.y + land.uy * inl;
                    hit = null;
                }
            }
            if (hit && hit.r > want) {
                const f = (hit.r - want) / hit.r;
                sx = hit.x * f;
                sy = hit.y * f;
            }
        }
        // 河港城：世界河道每格只有一个点（一格十几公里），城点常常离河好几公里，城图窗口里看不到河。
        // 按世界河道（够宽、真能行船的河）找离城最近的一段，把窗口挪过去，让河从城边流过；道路、地形随窗口一起换算
        const Rv0 = Hy.riversView || Hy.rivers;
        if (!portLike && c.type === 'river-city' && Rv0) {
            const W2 = W / 2;
            const loc = (v) => { let dx = Rv0.pts[v * 7] - c.x; if (dx > W2) dx -= W; if (dx < -W2) dx += W; return [dx * 1000 * kmX, (Rv0.pts[v * 7 + 1] - c.y) * 1000 * kmY]; };
            let best = null;
            for (let k = 0; k < Rv0.offs.length - 1; k++)
                for (let v = Rv0.offs[k] + 1; v < Rv0.offs[k + 1]; v++) {
                    const w = M.min(riverWidth(Rv0.pts[v * 7 + 2]), riverWidth(Rv0.pts[(v - 1) * 7 + 2]));
                    if (w < 16) continue;
                    const [ax, ay] = loc(v - 1), [bx, by] = loc(v);
                    if (M.abs(ax) > 30000 && M.abs(bx) > 30000 || M.abs(ay) > 30000 && M.abs(by) > 30000 || M.hypot(bx - ax, by - ay) > cellKm * 1000 * 4) continue;
                    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? M.max(0, M.min(1, -(ax * dx + ay * dy) / L2)) : 0, x = ax + dx * t, y = ay + dy * t, d = M.hypot(x, y);
                    // 宽的河优先：同样远时取更宽的那条
                    const sc = d - M.min(w, 400) * 4;
                    if (!best || sc < best.sc) best = { sc, d, x, y, w };
                }
            const want = M.max(250, rBuilt * 0.35);
            if (best && best.d > want && best.d < 26000) {
                const f = (best.d - want) / best.d;
                sx = best.x * f;
                sy = best.y * f;
            }
        }
        // A harbour may pull the view towards another bank, but not up onto a glacier.
        if ((sx || sy) && !G.Society.settlementClimateAt(Cv.hist, c.x + sx / (1000 * kmX), c.y + sy / (1000 * kmY))) {
            sx = 0;
            sy = 0;
        }
        const toG = (x, y) => [c.x + (x + sx) / (1000 * kmX), c.y + (y + sy) / (1000 * kmY)];
        const toL = (gx, gy) => { const xx = gx + M.round((c.x - gx) / W) * W; return [(xx - c.x) * 1000 * kmX - sx, (gy - c.y) * 1000 * kmY - sy]; };
        const s = cell / (1000 * cellKm);
        const elevation = new Float32Array(n * n), land = new Float32Array(n * n), waterKind = new Uint8Array(n * n);
        const wetland = new Float32Array(n * n), freshLake = new Uint8Array(n * n);
        const freshAt = lakeOutflowSampler(P, Hy);
        const lakeF = Hy.lakeView || Hy.lakeSoft;
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const [gx, gy] = toG(-half + i * cell, -half + j * cell), k = j * n + i;
                const yy = M.min(H - 0.001, M.max(0, gy));
                const sea = G.Noise.coastSurface(P.elev, W, H, gx, yy, true);
                const lake = lakeF ? G.Noise.surface(lakeF, W, H, gx, yy) : 0;
                let v = sea, kind = sea <= 0 ? 1 : 0;
                if (kind === 0 && lake > 0.2) {
                    const lv = (0.45 - lake) * 200;
                    if (lv < v)
                        v = lv;
                    if (lv <= 0) {
                        kind = 2;
                        freshLake[k] = freshAt(gx, yy);
                    }
                }
                land[k] = v;
                waterKind[k] = kind;
                if (!kind) {
                    const marsh = Hy.wetland ? G.Noise.surface(Hy.wetland, W, H, gx, yy) : 0;
                    const fringe = Hy.wetSoft ? G.Noise.surface(Hy.wetSoft, W, H, gx, yy) : 0;
                    wetland[k] = M.min(1, M.max(0, marsh, fringe));
                }
                elevation[k] = R && R.sampleElev ? R.sampleElev(gx, yy, s, 4) : G.Noise.surface(P.elev, W, H, gx, yy);
            }
        const derived = [];
        if (sx || sy) derived.push(portLike ? `\u6E2F\u57CE\uFF1A\u57CE\u5740\u6309\u4E16\u754C\u5CB8\u7EBF\u79FB\u5230\u5CB8\u8FB9\uFF08\u5411\u6C34\u4E00\u4FA7\u632A\u4E86 ${(M.hypot(sx, sy) / 1000).toFixed(1)} \u516C\u91CC\uFF09\u3002` : `\u6CB3\u6E2F\uFF1A\u57CE\u5740\u6309\u4E16\u754C\u6CB3\u9053\u79FB\u5230\u6CB3\u8FB9\uFF08\u5411\u6CB3\u4E00\u4FA7\u632A\u4E86 ${(M.hypot(sx, sy) / 1000).toFixed(1)} \u516C\u91CC\uFF09\u3002`);
        // —— 河道：世界河段裁到窗口，按世界流量公式定宽 ——
        const rivers = [], Rv = Hy.riversView || Hy.rivers, lim = half * 1.6;
        const inBox = (x, y, m) => x > -m && x < m && y > -m && y < m;
        if (Rv)
            for (let k = 0; k < Rv.offs.length - 1; k++) {
                const a = Rv.offs[k], z = Rv.offs[k + 1];
                let seg = [], endsHere = false;
                const flush = () => { if (seg.length >= 6)
                    rivers.push({ pts: Float32Array.from(seg), mouth: endsHere }); seg = []; endsHere = false; };
                for (let v = a; v < z; v++) {
                    const [x, y] = toL(Rv.pts[v * 7], Rv.pts[v * 7 + 1]), w = riverWidth(Rv.pts[v * 7 + 2]);
                    const inside = inBox(x, y, lim);
                    if (inside) {
                        if (!seg.length && v > a) {
                            const [px, py] = toL(Rv.pts[(v - 1) * 7], Rv.pts[(v - 1) * 7 + 1]);
                            seg.push(px, py, riverWidth(Rv.pts[(v - 1) * 7 + 2]));
                        }
                        seg.push(x, y, w);
                        if (v === z - 1)
                            endsHere = true;
                    }
                    else if (seg.length) {
                        seg.push(x, y, w);
                        flush();
                    }
                    else if (v + 1 < z) { // 两个顶点都在窗外但线段穿过窗口
                        const [nx, ny] = toL(Rv.pts[(v + 1) * 7], Rv.pts[(v + 1) * 7 + 1]);
                        // 跨经度接缝的河段两端在星球两侧，换算后是一条横贯半个星球的直线，不是穿过窗口的河
                        if (!inBox(nx, ny, lim) && M.hypot(nx - x, ny - y) < cellKm * 1000 * 4 && segBox(x, y, nx, ny, lim)) {
                            rivers.push({ pts: Float32Array.from([x, y, w, nx, ny, riverWidth(Rv.pts[(v + 1) * 7 + 2])]), mouth: false });
                        }
                    }
                }
                flush();
            }
        if (rivers.length)
            derived.push('世界河道每格只有一个顶点：城图先按河宽与地势塑出河谷、滩地与河床，再按沿程水位填水；河曲由曲率迁移演化，不改变河流的大走向和入海口。');
        // —— 道路：干路、区域路、乡道 ——
        const roads = [], rlim = M.max(half * 1.5, cellKm * 1000 * 1.2);
        for (const cls of ['trunk', 'regional', 'local'])
            for (const l of ((ctx.roads || Cv.roads)[cls] || [])) {
                if (!l || l.length < 4)
                    continue;
                let hit = false;
                const pts = new Float32Array(l.length);
                for (let i = 0; i < l.length; i += 2) {
                    const [x, y] = toL(l[i], l[i + 1]);
                    pts[i] = x;
                    pts[i + 1] = y;
                }
                for (let i = 0; i + 3 < pts.length && !hit; i += 2)
                    if (segBox(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], rlim))
                        hit = true;
                if (hit)
                    roads.push({ cls, pts });
            }
        // 港口可能已移窗；类别、年均量和农业潜力都取当前城市实际所在的陆地格。
        const [climateX, climateY] = toG(0, 0);
        const fi = climateLandCell(P, Cl, climateX, climateY, kmX, kmY);
        const ai = M.min(Cv.H - 1, (M.floor(fi / W) >> 1)) * Cv.W + M.min(Cv.W - 1, ((fi % W) >> 1));
        const climate = {
            koppen: G.Climate.KOPPEN[Cl.koppen[fi]]?.[0] || '',
            koppenName: G.Climate.KOPPEN[Cl.koppen[fi]]?.[1] || '',
            biome: Cl.biome[fi], tempC: +Cl.Tann[fi].toFixed(1), precipMm: M.round(Cl.Pann[fi]),
            snowLineM: M.round(G.Noise.surface(Cl.snowLine, W, H, climateX, climateY)),
            snow: Cl.snow[fi], veg: Cl.veg[fi] / 255, agri: +(Cv.agri?.[ai] ?? 0.5).toFixed(3)
        };
        const region = regionStats(P, W, H, { x: climateX, y: climateY }, kmX, kmY);
        region.archipelago = waterKind.includes(1) && hasOffshoreIslands(P, fi, kmX, kmY);
        const riverNames = [];
        for (const r of Cv.riverNames || []) {
            const [x, y] = toL(r.x, r.y);
            if (inBox(x, y, cellKm * 1000 * 3))
                riverNames.push({ name: r.name, x: M.round(x), y: M.round(y) });
        }
        const lib = (Cv.libs || []).find(l => l.id === c.lib) || ctx.libObj || (Cv.libs || [])[0] || { id: 'unknown', label: '', cat: '', style: 0 };
        const pick = (arr, i) => (i >= 0 && arr && arr[i] ? arr[i].name : '');
        // 城内地名的素材：文化库的组合词根与街名、本城宗教（宗教库）的名号、圣地与圣徒。城市生成器按布局种子取名
        const naming = (() => {
            const nn = lib.n || {}, comp = lib.c || {};
            const stems = [...(nn.cities || []), ...(nn.regions || [])].map(x => String(x).replace(/(城|镇|村|州|府|郡|平原|高原|盆地|地区)$/, '')).filter(Boolean).slice(0, 60);
            const streets = [];
            if (lib.streets && lib.streets.length)
                streets.push(...lib.streets);
            else
                for (const st of stems)
                    for (const end of ['街', '路', '大街', '巷'])
                        streets.push(st + end);
            const rel = c.rel >= 0 && Cv.religions && Cv.religions[c.rel] ? Cv.religions[c.rel] : null;
            return { libraryId: lib.id, roots: (comp.roots && comp.roots.length ? comp.roots : stems).slice(0, 80), prefixes: (comp.prefixes || []).slice(0, 40), suffixes: (comp.suffixes || []).slice(0, 40), streets: streets.slice(0, 220),
                faith: rel ? { name: rel.name, lib: rel.lib || '', type: rel.type || '', holy: rel.holy || '', holyList: (rel.holyList || []).slice(0, 12), pontiffs: (rel.pontiffs || []).slice(0, 20), symbol: rel.symbol || '' } : null };
        })();
        // 所属国家的政体与国力（都城的规制随国力而异：帝国的帝都、王国的王都、城邦酋邦的小都）。只读，取自世界推演的国家表
        const realm = (() => {
            const all = (Cv.countries || []).filter(Boolean), k = c.country >= 0 && Cv.countries ? Cv.countries[c.country] : null;
            if (!k || !all.length)
                return null;
            const pops = all.map(x => +x.pop || 0).sort((p, q) => q - p), mine = +k.pop || 0;
            return { form: k.form || '', formLabel: k.formLabel || '', government: G.AdminSys.classOfCountry(k), imperial: !!k.imperial, pop: M.round(mine), area: M.round(+k.area || 0), cities: +k.cities || 0, strength: +(+k.strength || 0).toFixed(3),
                rank: 1 + pops.filter(v => v > mine).length, count: all.length, popMax: M.round(pops[0] || 0) };
        })();
        const input = {
            schema: 'town-input-v1',
            key: { worldSeed: cfg.seed >>> 0, gridW: W, gridH: H, worldKey: String(worldKey || ''), cityIndex: idx, year: ctx.year ?? 'present' },
            city: { name: c.name, population: pop, tier: c.tier || 'town', type: c.type || '', capital: c.capital !== undefined, seat: c.seat !== undefined, era: Cv.era || 'preindustrial',
                lib: { id: lib.id, label: lib.label || '', cat: lib.cat || '', style: lib.style | 0 }, naming, culture: pick(Cv.cultures, c.civ), religion: pick(Cv.religions, c.rel), country: c.countryName !== undefined ? c.countryName : pick(Cv.countries, c.country), realm },
            frame: { half, n, cell, latitude: +lat.toFixed(3), gx: c.x, gy: c.y, cellKm: +cellKm.toFixed(3) },
            region, elevation, land, waterKind, wetland, freshLake, rivers, roads, climate, names: { rivers: riverNames }, derived
        };
        input.adapterMs = +(performance.now() - t0).toFixed(1);
        return input;
    }
    // 海港定位可落在世界格的海洋一侧。海格没有陆地群系，取以公里计最近的有效陆格。
    function climateLandCell(P, Cl, gx, gy, kmX, kmY) {
        const W = P.W, H = P.H, x = M.floor(gx), y = M.max(0, M.min(H - 1, M.floor(gy)));
        const at = (xx, yy) => yy * W + ((xx % W) + W) % W;
        const home = at(x, y);
        if (Cl.koppen[home] !== 255) return home;
        let closest = home, distance = Infinity;
        for (let yy = M.max(0, y - 3); yy <= M.min(H - 1, y + 3); yy++)
            for (let xx = x - 3; xx <= x + 3; xx++) {
                const i = at(xx, yy);
                if (Cl.koppen[i] === 255) continue;
                const d = ((xx + 0.5 - gx) * kmX) ** 2 + ((yy + 0.5 - gy) * kmY) ** 2;
                if (d < distance) { distance = d; closest = i; }
            }
        return closest;
    }
    // 与世界地图的群岛命名一致，邻近海域至少有三座独立岛屿。连到搜索区边缘的陆块可能是大陆或半岛，
    // 八邻域会把窄地峡算作陆地连接。只读世界高程，远岛不会被移入城图。
    function hasOffshoreIslands(P, center, kmX, kmY) {
        const radius = M.min(10, (P.W - 1) >> 1), side = 2 * radius + 1;
        const dry = new Uint8Array(side * side), queue = [];
        const cx = center % P.W, cy = M.floor(center / P.W);
        for (let y = 0; y < side; y++) {
            const yy = cy + y - radius;
            if (yy < 0 || yy >= P.H) continue;
            for (let x = 0; x < side; x++)
                dry[y * side + x] = P.elev[yy * P.W + (cx + x - radius + P.W) % P.W] > 0;
        }
        let islands = 0;
        const reach = 6 * M.min(kmX, kmY);
        for (let i = 0; i < dry.length; i++) {
            if (!dry[i]) continue;
            let open = false, near = false;
            queue.length = 0; queue.push(i); dry[i] = 0;
            for (let head = 0; head < queue.length; head++) {
                const k = queue[head], x = k % side, y = M.floor(k / side), yy = cy + y - radius;
                if (!x || !y || x === side - 1 || y === side - 1 || !yy || yy === P.H - 1) open = true;
                if (M.hypot((x - radius) * kmX, (y - radius) * kmY) <= reach) near = true;
                for (let ny = M.max(0, y - 1); ny <= M.min(side - 1, y + 1); ny++)
                    for (let nx = M.max(0, x - 1); nx <= M.min(side - 1, x + 1); nx++) {
                        const j = ny * side + nx;
                        if (dry[j]) { dry[j] = 0; queue.push(j); }
                    }
            }
            if (!open && near && ++islands >= 3) return true;
        }
        return false;
    }
    // 湖面本身不证明有可灌溉的淡水。从原世界湖格循水流查出水口，内流湖与直接通海的水面不作水源。
    function lakeOutflowSampler(P, Hy) {
        const { W, H } = P, lake = Hy.lake, down = Hy.down, exits = new Map();
        function hasOutlet(i) {
            const path = [];
            while (i >= 0 && lake[i] && !exits.has(i)) {
                exits.set(i, false);
                path.push(i);
                i = down[i];
            }
            const fresh = i >= 0 && (lake[i] ? exits.get(i) : P.elev[i] > 0 && down[i] >= 0);
            for (const cell of path) exits.set(cell, fresh);
            return fresh;
        }
        return (gx, gy) => {
            if (!lake || !down) return false;
            // 插值岸线可伸进相邻陆格，按与湖岸插值相同的四个格心找最近湖格。
            const x0 = M.floor(gx - 0.5), y0 = M.floor(gy - 0.5);
            let near = -1, distance = Infinity;
            for (let yy = M.max(0, y0); yy <= M.min(H - 1, y0 + 1); yy++)
                for (let xx = x0; xx <= x0 + 1; xx++) {
                    const i = yy * W + ((xx % W) + W) % W;
                    const d = (xx + 0.5 - gx) ** 2 + (yy + 0.5 - gy) ** 2;
                    if (lake[i] && d < distance) { distance = d; near = i; }
                }
            return near >= 0 && hasOutlet(near);
        };
    }
    /* 城址四周 5×5 个世界格的起伏量级（标准差）与坡向：城图按这个量级把地形放大细分 */
    function regionStats(P, W, H, c, kmX, kmY) {
        const E = P.elev, cx = M.floor(c.x), cy = M.floor(c.y), at = (i, j) => { j = M.max(0, M.min(H - 1, j)); i = ((i % W) + W) % W; return M.max(0, E[j * W + i]); };
        let s = 0, s2 = 0, n = 0, lo = Infinity, hi = -Infinity;
        for (let dj = -2; dj <= 2; dj++)
            for (let di = -2; di <= 2; di++) {
                const e = at(cx + di, cy + dj);
                s += e; s2 += e * e; n++;
                lo = M.min(lo, e); hi = M.max(hi, e);
            }
        const mean = s / n, sigma = M.sqrt(M.max(0, s2 / n - mean * mean));
        const gx = (at(cx + 1, cy) - at(cx - 1, cy)) / (2000 * kmX), gy = (at(cx, cy + 1) - at(cx, cy - 1)) / (2000 * kmY);
        return { sigma: +sigma.toFixed(1), relief: +(hi - lo).toFixed(1), mean: +mean.toFixed(1), gx: +gx.toFixed(6), gy: +gy.toFixed(6) };
    }
    function segBox(x0, y0, x1, y1, m) {
        let t0 = 0, t1 = 1;
        const dx = x1 - x0, dy = y1 - y0;
        for (const [p, q] of [[-dx, x0 + m], [dx, m - x0], [-dy, y0 + m], [dy, m - y0]]) {
            if (p === 0) {
                if (q < 0)
                    return false;
                continue;
            }
            const r = q / p;
            if (p < 0) {
                if (r > t1)
                    return false;
                if (r > t0)
                    t0 = r;
            }
            else {
                if (r < t0)
                    return false;
                if (r < t1)
                    t1 = r;
            }
        }
        return true;
    }
    function transfers(input) {
        const out = [input.elevation.buffer, input.land.buffer, input.waterKind.buffer, input.wetland.buffer, input.freshLake.buffer];
        for (const r of input.rivers)
            out.push(r.pts.buffer);
        for (const r of input.roads)
            out.push(r.pts.buffer);
        return out;
    }
    G.CityInput = { build, buildFort, transfers };
})(self);
