/* 1.6.5.2 政体分省：按政体把一个国家的国土重划为省份，地图上只有这一层。
 * 两条总原则：
 *  1. 疏密随人口。省份按「人口 + 少量面积」的分量来切：膏腴稠密之地切得细，地广人稀之地划成大块；
 *     麻雀虽小五脏俱全，小国也按政体分出几个省，不出现一国一省。
 *  2. 分法随政体。封建制最碎（王领 + 公、伯、男爵领，边地设边伯领），行政制统筹划一（府、郡/州，边地都护府），
 *     君主亲政是王畿加总督区，氏族、城邦、共和、神权、部落、起义政权各按自己的中心分；
 *     省名带后缀，后缀随政体（伯爵领、郡、总督区、教区……）。
 * 游牧与松散部落仍由「部、旗、盟」图层表达，不进省份图层。分省在人文网格上做。 */
(function (G) {
    'use strict';
    const VERSION = 3;
    const KM_DAY = 24;        // 前工业步行速度
    const MIN_CELLS = 4;      // 一个省至少占几个细格，太小的并入邻省
    const AREA_W = 0.04;      // 面积分量：每 km² 折合世界平均人口密度的 12%，人烟稀少的地方因此也有分量、但省份大得多
    const COUNT_SCALE = 760;  // 全世界都行行政制时大约分出的省数；各政体再按 PROFILE.q 加密或放疏
    const POP_SHARE = 0.75;   // 省数里人口占比的权重，其余看国土
    const PROV_AREA_MAX = 220000; // 一省至多这么大（km²）：人烟再稀少，也不让一省盖住半个国家
    const FOREST = new Set([2, 4, 5, 10, 11, 13, 14]), GRASS = new Set([3, 9, 14]), SAND = new Set([7, 8]);
    // 制度 × 地物乘数：大于 1 是阻隔，小于 1 是纽带。顺序：山脊 陡坡 大河 河谷 荒漠 林沼 草原 耕地
    const TERRAIN = {
        admin: [1.7, 1.4, 1.4, .85, 1.4, 1.3, 1, 1],
        adminHard: [1.05, 1.15, 1, 1, 1.5, 1.4, 1, 1],
        monarchy: [1.8, 1.5, 1.5, .8, 1.6, 1.5, 1, 1],
        feudal: [2.5, 1.6, 1.3, .8, 1.8, 1.6, 1.2, .9],
        clan: [3, 1.8, 1.2, .6, 2, 1.8, 1, 1],
        nomad: [1.5, 1.4, 1, .7, .7, 3, .5, 2],
        tribal: [3, 2, 1.5, .6, 2, 2.5, 1, 1],
        city: [2.5, 1.5, 1.2, .8, 2, 1.5, 1.2, .9],
        republic: [1.8, 1.4, 1.3, .8, 1.5, 1.4, 1, 1],
        theo: [1.6, 1.3, 1.3, .8, 1.3, 1.3, 1, 1],
        rebel: [1.2, 1.3, 1.5, .9, 1.5, 1.5, 1, 1]
    };
    // 各政体的分法：q 每省分量（相对行政制，越小越细）；min 至少几省（国土放得下时）；max 上限；
    // bal 均衡轮数（越多各省分量越接近，行政制最整齐，封建、氏族保留大小不一）；forts 城堡是否算据点；cap 省内行程上限（天）
    const PROFILE = {
        feudal: { q: .42, min: 3, max: 160, bal: 2, forts: true, cap: 30 },
        clan: { q: .6, min: 3, max: 90, bal: 2, forts: true, cap: 30 },
        city: { q: .4, min: 1, max: 6, bal: 2, cap: 20 },
        admin: { q: 1, min: 2, max: 90, bal: 6, cap: 40 },
        republic: { q: .85, min: 2, max: 70, bal: 5, cap: 40 },
        theo: { q: 1.05, min: 2, max: 40, bal: 4, cap: 40 },
        monarchy: { q: 1.35, min: 2, max: 50, bal: 4, cap: 45 },
        tribal: { q: 1.6, min: 2, max: 12, bal: 2, cap: 30 },
        rebel: { q: 1.2, min: 2, max: 30, bal: 3, forts: true, cap: 40 },
        unspecified: { q: 1.2, min: 2, max: 60, bal: 4, cap: 40 }
    };
    // 省名后缀：都城那一块（君主直领）与其余各省；封建制再按封地大小分公、伯、男爵领，边地设边伯领
    const SUFFIX = {
        feudal: { royal: '王领', big: '公爵领', mid: '伯爵领', small: '男爵领', march: '边伯领' },
        admin: { royal: '府', mid: '郡', large: '州', march: '都护府' },
        monarchy: { royal: '王畿', mid: '总督区', march: '边镇' },
        clan: { royal: '宗领', mid: '支领' },
        city: { royal: '城区', mid: '属地' },
        republic: { royal: '首府区', mid: '省' },
        theo: { royal: '圣城', mid: '教区' },
        tribal: { royal: '酋领', mid: '盟' },
        rebel: { royal: '大营', mid: '军区' },
        unspecified: { royal: '京省', mid: '省' }
    };
    // 点选信息框里的角色名（不进省名）
    const ROLE = { feudal: '封地', admin: '郡县', monarchy: '总督辖区', clan: '旁支领地', city: '属地', republic: '行省', theo: '教区', rebel: '军管区', tribal: '盟部', unspecified: '省' };
    const ROYAL_ROLE = { feudal: '王室直领', admin: '京畿', monarchy: '王畿', clan: '王族本支', city: '主城', republic: '首府', theo: '圣城直辖', rebel: '大本营', tribal: '酋长直辖', unspecified: '首府' };
    const KIND_WORD = { feudal: '封臣领', admin: '郡', monarchy: '总督区', clan: '支领', city: '属地', republic: '行省', theo: '教区', rebel: '军管区', tribal: '盟部', nomad: '部' };
    // 生成名、城名末尾已有的建制字去掉，再接本政体的后缀
    const ADMIN_TAIL = /(?:都护府|总督区|伯爵领|公爵领|男爵领|边伯领|[郡州府省县道路领盟畿区])$/;

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

    // 政体分省的主入口。o: { h, state, countries, pop, forts, cities, capital, seed, creation, classOf, usedNames }
    // 返回 null 表示不改（全是松散政体）。
    function partition(o) {
        const h = o.h, W = h.W, N = h.N, state = o.state, countries = o.countries;
        if (!N)
            return null;
        const pop = o.pop || new Float32Array(N), NB = h.NB, gdist = h.gdist || G.Society.gridDistance(W), cellKm = h.cellKm || 20;
        const cosL = h.cosL || new Float32Array(1).fill(1), areaRow = h.area || new Float32Array(1).fill(cellKm * cellKm);
        const forts = o.forts || [], cities = o.cities || [], capital = o.capital || [];
        const areaOf = i => areaRow[(i / W) | 0] || cellKm * cellKm;
        const nK = countries.length, cPop = new Float64Array(nK), cArea = new Float64Array(nK);
        const fine = o.countryF, visible = new Uint8Array(N);
        const cellsOf = Array.from({ length: nK }, () => []);
        const clsOf = countries.map(c => !c ? null : c.gradKm ? 'loose' : o.classOf ? o.classOf(c) : 'feudal');
        let sPop = 0, sArea = 0;
        for (let i = 0; i < N; i++) {
            const k = state[i];
            if (k < 0 || k >= nK)
                continue;
            // 细国界已经划定。粗格四角全在国境外时，此处不能设省或安置治所。
            const f = Math.floor(i / W) * 4 * W + (i % W) * 2;
            if (fine[f] !== k && fine[f + 1] !== k && fine[f + 2 * W] !== k && fine[f + 2 * W + 1] !== k)
                continue;
            visible[i] = 1;
            cellsOf[k].push(i);
            if (!h.domain[i])
                continue;
            const a = areaOf(i);
            cPop[k] += pop[i];
            cArea[k] += a;
            if (clsOf[k] && clsOf[k] !== 'loose') {
                sPop += pop[i];
                sArea += a;
            }
        }
        if (!sArea)
            return null;
        // 分量 = 人口 + 面积 × 0.15 × 世界平均密度：稠密处一省小，稀疏处一省大，荒地也不至于无边无际
        const rhoBar = sPop / sArea, areaW = AREA_W * rhoBar;
        const wt = new Float32Array(N);
        for (let i = 0; i < N; i++)
            if (state[i] >= 0 && h.domain[i])
                wt[i] = pop[i] + areaW * areaOf(i);
        // 每条相邻格的通行代价只算一次。东西距离随纬度缩短，南北距离保持原长。
        const cover = new Uint8Array(N), texture = new Float32Array(N);
        const edgeKm = new Float32Array(N * 4), noise = G.Noise.simplex3((o.seed | 0) + 2387);
        const radius = W / (2 * Math.PI), cx = new Float64Array(W), cz = new Float64Array(W);
        for (let x = 0; x < W; x++) {
            cx[x] = radius * Math.cos(x / radius);
            cz[x] = radius * Math.sin(x / radius);
        }
        for (let i = 0; i < N; i++) {
            if (state[i] < 0 || !h.domain[i])
                continue;
            const b = h.biome[i], x = i % W, y = (i / W) | 0;
            cover[i] = SAND.has(b) || h.Pr[i] < 250 ? 4 : FOREST.has(b) ? 5 : GRASS.has(b) ? 6 : 7;
            // 平原内部也有连片的通行差异；两种尺度都沿经度闭合。
            texture[i] = 1 + .42 * noise(cx[x] * .10, y * .10, cz[x] * .10)
                           + .20 * noise(cx[x] * .27, y * .27 + 37, cz[x] * .27);
        }
        // NB 按西北至东南排列。每条共边或对角线只存正向，反向使用同一数值。
        function stepKm(i, j, d) {
            return d < 4 ? edgeKm[j * 4 + 3 - d] : edgeKm[i * 4 + d - 4];
        }
        function prepareTravel(k, land, mul) {
            for (const i of land) {
                const y = (i / W) | 0;
                for (let d = 4; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== k || !visible[j] || !h.domain[j])
                        continue;
                    if (d === 5 || d === 7) {
                        const side = NB[i * 8 + (d === 5 ? 3 : 4)], south = NB[i * 8 + 6];
                        if (!(visible[side] && h.domain[side] && state[side] === k) &&
                            !(visible[south] && h.domain[south] && state[south] === k)) {
                            edgeKm[i * 4 + d - 4] = Infinity;
                            continue;
                        }
                    }
                    const east = (cosL[y] + cosL[(j / W) | 0]) * .5;
                    const km = cellKm * (d === 4 ? east : d === 6 ? 1 : Math.hypot(east, 1));
                    const relief = Math.min(4, Math.abs(h.e[i] - h.e[j]) / (35 + 3 * km));
                    const slope = Math.min(2, 5 * (h.slopeN[i] + h.slopeN[j]));
                    const a = h.order[i], b = h.order[j], channel = Math.min(a, b) > 0;
                    const crossing = channel ? 0 : Math.max(0, Math.max(a, b) - 1);
                    const ground = (mul[cover[i]] + mul[cover[j]]) * .5 * (texture[i] + texture[j]) * .5;
                    // 沿河谷较易，到对岸或越过陡峭山脊则另付通行代价。
                    edgeKm[i * 4 + d - 4] = km * (ground * (channel ? mul[3] : 1)
                        + relief * mul[0] + slope * (mul[1] - 1) + crossing * crossing * .78 * mul[2]);
                }
            }
        }
        // 据点：城镇与在用、停用的要塞
        const townsOf = Array.from({ length: nK }, () => []), fortOf = Array.from({ length: nK }, () => []);
        (h.settlements || []).forEach((s, idx) => {
            const city = cities[idx], cell = city ? Math.floor(city.y / 2) * W + Math.floor(city.x / 2) : s.cell;
            const k = state[cell];
            if (!visible[cell] || k < 0 || s.tier === 'site' || !h.domain[cell])
                return;
            townsOf[k].push({ cell, city: idx, pop: (pop[s.cell] || 0) + (s.pop || 0), tier: s.tier });
        });
        for (const f of forts) {
            const st = f.statusLog && f.statusLog.length ? f.statusLog[f.statusLog.length - 1][1] : 'active';
            if (st !== 'active' && st !== 'inactive')
                continue;
            const cell = ((f.y / 2) | 0) * W + ((f.x / 2) | 0);
            const k = state[cell];
            if (k < 0 || !visible[cell] || !h.domain[cell])
                continue;
            fortOf[k].push({ cell, city: -1, pop: 0, fort: true, name: f.name });
        }
        // 复用的工作数组（每国只重置本国的格，免得两百多国各开一份全图数组）
        const province = new Int16Array(N).fill(-1), days = new Float32Array(N).fill(Infinity);
        const dist = new Float64Array(N).fill(Infinity), tdist = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), near = new Float32Array(N);
        const hp = new G.HistoryRegions.Heap(4096);
        const provinces = [], unused = new Set(o.usedNames || []), rnd = mulberry32(((o.seed | 0) ^ 0x51ed3f21) >>> 0);
        
        for (let k = 0; k < nK; k++) {
            const c = countries[k], cls0 = clsOf[k];
            if (!c || !cls0 || cls0 === 'loose' || !cellsOf[k].length)
                continue;
            const cls = PROFILE[cls0] ? cls0 : 'monarchy', prof = PROFILE[cls];
            const land = cellsOf[k].filter(i => h.domain[i]);
            if (!land.length)
                continue;
            const mul = cls === 'admin' ? adminMul(k) : TERRAIN[cls] || TERRAIN.feudal;
            prepareTravel(k, land, mul);
            let Wk = 0;
            for (const i of land)
                Wk += wt[i];
            // 省数：按分量定，小国也至少分出 min 个（国土放得下时）
            const towns = townsOf[k].sort((a, b) => b.pop - a.pop);
            // 省数：人口占比与国土占比各算一半；人口多的国家切得多，地广人稀的国家省少而大
            let n = Math.max(1, Math.round((cPop[k] / sPop * POP_SHARE + cArea[k] / sArea * (1 - POP_SHARE)) * COUNT_SCALE / prof.q));
            if (cls === 'city')
                n = Math.max(n, Math.min(towns.length, 5));
            n = Math.max(n, prof.min, prof.max > 1 ? Math.ceil(cArea[k] / PROV_AREA_MAX) : 1);
            n = Math.min(n, prof.max, Math.max(1, Math.floor(land.length / MIN_CELLS)));
            // —— 席位：都城先占，其余按「分量 × 距离²」挑最空的稠密处，再就近落到城镇或城堡上 ——
            const capCity = capital[k];
            const capCell = capCity >= 0 && cities[capCity] ? ((cities[capCity].y / 2) | 0) * W + ((cities[capCity].x / 2) | 0) : -1;
            const seats = [];
            const strong = towns.map(t => ({ ...t, score: 2 + t.pop }));
            if (prof.forts)
                for (const f of fortOf[k])
                    strong.push({ ...f, score: 1 });
            const usedCell = new Set();
            if (capCell >= 0 && state[capCell] === k && visible[capCell] && h.domain[capCell])
                seats.push({ cell: capCell, city: capCity, pop: pop[capCell], cap: true });
            else if (towns.length)
                seats.push({ cell: towns[0].cell, city: towns[0].city, pop: towns[0].pop, cap: true });
            else {
                let best = land[0];
                for (const i of land)
                    if (pop[i] > pop[best])
                        best = i;
                seats.push({ cell: best, city: -1, pop: pop[best], cap: true });
            }
            usedCell.add(seats[0].cell);
            for (const i of land)
                near[i] = Infinity;
            const updNear = s => { for (const i of land) {
                const d = gdist(s.cell, i) * cellKm;
                if (d < near[i])
                    near[i] = d;
            } };
            updNear(seats[0]);
            while (seats.length < n) {
                let best = -1, bs = 0;
                for (const i of land) {
                    const sc = wt[i] * near[i] * near[i] / texture[i];
                    if (sc > bs) {
                        bs = sc;
                        best = i;
                    }
                }
                if (best < 0)
                    break;
                const s = snap(best, near[best] * .45, strong, usedCell) || { cell: best, city: -1, pop: pop[best] };
                usedCell.add(s.cell);
                seats.push(s);
                updNear(s);
            }
            // 只校正一次席位，保留原有城镇和地势造成的疏密差异。
            const scale = new Float64Array(seats.length).fill(1);
            if (seats.length > 1) {
                grow(k, land, seats, scale);
                recentre(land, seats, strong, usedCell);
            }
            // —— 均衡：分量偏大的省收缩、偏小的扩张；行政制轮数多、最整齐 ——
            const target = Wk / seats.length;
            for (let r = 0; r < (seats.length > 1 ? prof.bal : 0); r++) {
                grow(k, land, seats, scale);
                const sum = new Float64Array(seats.length);
                for (const i of land)
                    if (from[i] >= 0)
                        sum[from[i]] += wt[i];
                for (let p = 0; p < seats.length; p++)
                    if (!seats[p].cap || r > 0)
                        scale[p] *= clamp(Math.sqrt(Math.max(sum[p], target * .05) / target), .75, 1.35);
            }
            grow(k, land, seats, scale);
            // —— 行程上限：边地太远、又有人烟的地方另立一省（只动真正远的，稀疏区仍是大省） ——
            for (let r = 0; r < 2 && seats.length < prof.max; r++) {
                const real = travel(k, land, seats);
                const pp = land.map(i => pop[i]).filter(v => v > 0).sort((a, b) => a - b);
                const floor = pp.length ? pp[Math.floor(pp.length * .5)] : Infinity;
                const worst = new Map();
                for (const i of land) {
                    if (from[i] < 0 || pop[i] < floor || real[i] <= prof.cap * KM_DAY)
                        continue;
                    const w0 = worst.get(from[i]);
                    if (!w0 || real[i] > w0.d)
                        worst.set(from[i], { d: real[i], i });
                }
                if (!worst.size)
                    break;
                for (const w0 of [...worst.values()].sort((a, b) => b.d - a.d).slice(0, Math.max(2, Math.ceil(seats.length * .2)))) {
                    if (seats.length >= prof.max)
                        break;
                    const s = snap(w0.i, prof.cap * KM_DAY * .3, strong, usedCell) || { cell: w0.i, city: -1, pop: pop[w0.i] };
                    usedCell.add(s.cell);
                    seats.push(s);
                }
                const sc2 = new Float64Array(seats.length).fill(1);
                sc2.set(scale.subarray(0, Math.min(scale.length, seats.length)));
                grow(k, land, seats, sc2);
            }
            // 写出
            const base = provinces.length, lib = libOf(h, c);
            seats.forEach((s, i) => {
                const royal = i === 0;
                provinces.push({ name: '', base: baseName(h, c, s, lib, unused, rnd), country: k, seat: s.city, holder: royal ? null : holderOf(cls, lib, unused, rnd),
                    royal: royal || undefined, kind: cls, creation: o.creation, cell: s.cell });
            });
            for (const i of cellsOf[k]) {
                if (h.domain[i] && from[i] >= 0)
                    province[i] = base + from[i];
                else
                    province[i] = nearestSeat(seats, base, i, gdist);     // 海岛与隔海地块：归同国最近的省
            }
        }
        if (!provinces.length)
            return null;
        // 太小的省并入邻省（同国、共边最长）；一省只留最大的一块（海岛原样保留）
        mergeSmall(province, provinces, state, h, N, W, NB);
        compact(province, provinces, state, N, W, NB);
        // 重编号
        const remap = new Int32Array(provinces.length).fill(-1), out = [];
        for (let i = 0; i < N; i++) {
            const p = province[i];
            if (p < 0) {
                province[i] = -1;
                continue;
            }
            if (remap[p] < 0) {
                remap[p] = out.length;
                out.push(provinces[p]);
            }
            province[i] = remap[p];
        }
        // 到本省治所的真实行程（不含均衡系数）
        const stat = out.map(() => ({ pop: 0, area: 0, wt: 0 }));
        for (let i = 0; i < N; i++) {
            const p = province[i];
            if (p < 0)
                continue;
            stat[p].pop += pop[i];
            stat[p].area += areaOf(i);
            stat[p].wt += wt[i];
        }
        seatDays(out, province, stat);
        // 省名：本名 + 政体后缀
        name(out, stat, rhoBar, rnd);
        for (const pv of out) {
            delete pv.ring;
            delete pv.mergedInto;
            delete pv.detached;
        }
        return { province, provinces: out, days, meta: { regime: true, version: VERSION } };

        // 在 radius（km）以内找最好的、还没用过的据点
        function snap(cell, radius, strong, usedCell) {
            let best = null, bs = -1;
            for (const s of strong) {
                if (usedCell.has(s.cell))
                    continue;
                const d = gdist(cell, s.cell) * cellKm;
                if (d > radius)
                    continue;
                const sc = s.score / (1 + d / Math.max(1, radius));
                if (sc > bs) {
                    bs = sc;
                    best = s;
                }
            }
            return best && { cell: best.cell, city: best.city, pop: best.pop, fort: best.fort, name: best.name };
        }
        // 多源扩张：代价 = 里程 × 地物乘数 × 本省的均衡系数；只顺着本省已占的格往外长，省因此连成一片
        function grow(k, land, seats, scale) {
            for (const i of land) {
                dist[i] = Infinity;
                from[i] = -1;
            }
            hp.n = 0;
            seats.forEach((s, p) => { dist[s.cell] = 0; from[s.cell] = p; hp.push(s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), d = hp.top;
                if (d > dist[i])
                    continue;
                const p = from[i], sc = scale[p] || 1;
                for (let dd = 0; dd < 8; dd++) {
                    const j = NB[i * 8 + dd];
                    if (j < 0 || j === i || state[j] !== k || !visible[j] || !h.domain[j])
                        continue;
                    const nd = d + stepKm(i, j, dd) * sc;
                    if (nd < dist[j]) {
                        dist[j] = nd;
                        from[j] = p;
                        hp.push(j, nd);
                    }
                }
            }
        }
        // 各格到本省治所的真实路程（km），只在本省之内走
        function travel(k, land, seats) {
            for (const i of land)
                tdist[i] = Infinity;
            hp.n = 0;
            seats.forEach(s => { tdist[s.cell] = 0; hp.push(s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), d = hp.top;
                if (d > tdist[i])
                    continue;
                const p = from[i];
                for (let dd = 0; dd < 8; dd++) {
                    const j = NB[i * 8 + dd];
                    if (j < 0 || j === i || state[j] !== k || !visible[j] || !h.domain[j] || from[j] !== p)
                        continue;
                    const nd = d + stepKm(i, j, dd);
                    if (nd < tdist[j]) {
                        tdist[j] = nd;
                        hp.push(j, nd);
                    }
                }
            }
            return tdist;
        }
        // 席位挪到本省分量重心：重心落在本省里就用它附近的据点（找不到据点就用重心格）
        function recentre(land, seats, strong, usedCell) {
            const sx = new Float64Array(seats.length), sy = new Float64Array(seats.length), sw = new Float64Array(seats.length), cnt = new Int32Array(seats.length);
            for (const i of land) {
                const p = from[i];
                if (p < 0)
                    continue;
                const s = seats[p].cell, x0 = s % W, y0 = (s / W) | 0;
                let dx = i % W - x0;
                if (dx > W / 2)
                    dx -= W;
                else if (dx < -W / 2)
                    dx += W;
                sx[p] += dx * wt[i];
                sy[p] += (((i / W) | 0) - y0) * wt[i];
                sw[p] += wt[i];
                cnt[p]++;
            }
            for (let p = 1; p < seats.length; p++) {
                if (!sw[p])
                    continue;
                const s = seats[p].cell, x0 = s % W, y0 = (s / W) | 0;
                const cx = ((Math.round(x0 + sx[p] / sw[p]) % W) + W) % W, cy = Math.round(y0 + sy[p] / sw[p]);
                const c = cy * W + cx;
                if (cy < 0 || cy * W >= N || state[c] !== state[s] || !visible[c] || !h.domain[c] || from[c] !== p)
                    continue;
                usedCell.delete(s);
                const r = Math.sqrt(cnt[p]) * cellKm * .45;
                const t = snap(c, r, strong, usedCell);
                const ns = t && from[t.cell] === p ? t : { cell: c, city: -1, pop: pop[c] };
                usedCell.add(ns.cell);
                seats[p] = ns;
            }
        }
        // 最终行程：每省从治所出发，只在本省内走（海岛与飞地保持「到不了」）
        function seatDays(list, province, stat) {
            hp.n = 0;
            for (let i = 0; i < N; i++)
                dist[i] = Infinity;
            list.forEach((pv, p) => {
                const c = pv.cell;
                if (c >= 0 && province[c] === p) {
                    dist[c] = 0;
                    hp.push(c, 0);
                }
            });
            while (hp.n) {
                const i = hp.pop(), d = hp.top;
                if (d > dist[i])
                    continue;
                const p = province[i];
                for (let dd = 0; dd < 8; dd++) {
                    const j = NB[i * 8 + dd];
                    if (j < 0 || j === i || province[j] !== p || !h.domain[j])
                        continue;
                    const nd = d + stepKm(i, j, dd);
                    if (nd < dist[j]) {
                        dist[j] = nd;
                        hp.push(j, nd);
                    }
                }
            }
            for (let i = 0; i < N; i++)
                if (province[i] >= 0 && dist[i] < Infinity)
                    days[i] = dist[i] / KM_DAY;
        }
        // 省名 = 本名 + 政体后缀。封建制按封地分量分公、伯、男爵领；稀疏的大块边地叫边伯领、都护府、边镇
        function name(list, stat, rhoBar, rnd) {
            const byK = new Map();
            list.forEach((pv, p) => { let a = byK.get(pv.country); if (!a)
                byK.set(pv.country, a = []); a.push(p); });
            for (const [k, ps] of byK) {
                const cls = list[ps[0]].kind, S = SUFFIX[cls] || SUFFIX.unspecified;
                const mw = ps.reduce((s, p) => s + stat[p].wt, 0) / ps.length;
                const areas = ps.map(p => stat[p].area).sort((a, b) => a - b), ma = areas[areas.length >> 1] || 1;
                for (const p of ps) {
                    const pv = list[p], st = stat[p];
                    const sparse = ps.length >= 3 && st.area > 2 * ma && st.pop / Math.max(1, st.area) < .3 * rhoBar;
                    let suf;
                    if (pv.royal)
                        suf = S.royal;
                    else if (sparse && S.march)
                        suf = S.march;
                    else if (cls === 'feudal')
                        suf = st.wt >= 1.8 * mw ? S.big : st.wt >= .55 * mw ? S.mid : S.small;
                    else if (cls === 'admin')
                        suf = ps.length >= 12 ? S.large : S.mid;
                    else
                        suf = S.mid;
                    let nm = pv.base + suf;
                    for (let t = 0; unused.has(nm) && t < 20; t++) {
                        const b2 = baseName(h, countries[k], { city: -1 }, libOf(h, countries[k]), unused, rnd);
                        nm = b2 + suf;
                    }
                    unused.add(nm);
                    pv.name = nm;
                    pv.rank = suf;
                    delete pv.base;
                }
            }
        }
        // 行政制：省数 ≥ 8 时天险不再是界（犬牙交错），小国沿山河
        function adminMul(k) {
            const n = Math.round((cPop[k] / sPop * POP_SHARE + cArea[k] / sArea * (1 - POP_SHARE)) * COUNT_SCALE);
            const s = n >= 8 ? 1 : n >= 4 ? .6 : .2;
            const A = TERRAIN.admin, B = TERRAIN.adminHard;
            return A.map((v, i) => v + (B[i] - v) * s);
        }
    }

    // 未被划到的地块（海岛、隔海飞地）归同国最近的省治所
    function nearestSeat(seats, base, i, gdist) {
        let best = -1, bd = Infinity;
        for (let s = 0; s < seats.length; s++) {
            const d = gdist(seats[s].cell, i);
            if (d < bd) {
                bd = d;
                best = base + s;
            }
        }
        return best;
    }

    // 小于 MIN_CELLS 的省从小到大逐个并入同国共边最长的邻省（并入后立即生效，不会互相并空）
    function mergeSmall(province, provinces, state, h, N, W, NB) {
        const cellsBy = new Map();
        for (let i = 0; i < N; i++) {
            const p = province[i];
            if (p < 0)
                continue;
            let a = cellsBy.get(p);
            if (!a)
                cellsBy.set(p, a = []);
            a.push(i);
        }
        const small = [...cellsBy.keys()].filter(p => cellsBy.get(p).length < MIN_CELLS).sort((a, b) => cellsBy.get(a).length - cellsBy.get(b).length || a - b);
        for (const p of small) {
            const cells = cellsBy.get(p);
            if (!cells || cells.length >= MIN_CELLS)
                continue;
            const border = new Map();
            for (const i of cells)
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0)
                        continue;
                    const q = province[j];
                    if (q < 0 || q === p || provinces[q].country !== provinces[p].country)
                        continue;
                    border.set(q, (border.get(q) || 0) + 1);
                }
            let target = -1, best = 0;
            for (const [q, n] of border)
                if (n > best) {
                    best = n;
                    target = q;
                }
            if (target < 0)
                continue;                       // 孤岛：保留
            const into = cellsBy.get(target);
            for (const i of cells) {
                province[i] = target;
                into.push(i);
            }
            cellsBy.delete(p);
            // 治所城市并入后，由目标省接手；封臣家族仍记在目标省
        }
    }

    // 优先保留治所所在的连通区，其余地块并入同国相邻的省
    function compact(province, provinces, state, N, W, NB) {
        const cellsBy = new Map();
        for (let i = 0; i < N; i++) {
            const p = province[i];
            if (p < 0)
                continue;
            let a = cellsBy.get(p);
            if (!a)
                cellsBy.set(p, a = []);
            a.push(i);
        }
        const H = (N / W) | 0;
        for (const [p, cells] of cellsBy) {
            if (cells.length <= 1)
                continue;
            const inP = new Set(cells), seen = new Set(), comps = [];
            for (const c of cells) {
                if (seen.has(c))
                    continue;
                const comp = [c];
                seen.add(c);
                const q = [c];
                while (q.length) {
                    const a = q.pop(), ay = (a / W) | 0, ax = a - ay * W;
                    for (let d = 0; d < 4; d++) {
                        const xx = (ax + (d === 0 ? 1 : d === 1 ? -1 : 0) + W) % W, yy = ay + (d === 2 ? 1 : d === 3 ? -1 : 0);
                        if (yy < 0 || yy >= H)
                            continue;
                        const g = yy * W + xx;
                        if (inP.has(g) && !seen.has(g)) {
                            seen.add(g);
                            comp.push(g);
                            q.push(g);
                        }
                    }
                }
                comps.push(comp);
            }
            if (comps.length < 2)
                continue;
            const seat = provinces[p].cell;
            comps.sort((a, b) => Number(b.includes(seat)) - Number(a.includes(seat)) || b.length - a.length);
            for (let k = 1; k < comps.length; k++) {
                const comp = comps[k], border = new Map();
                for (const a of comp) {
                    const ay = (a / W) | 0, ax = a - ay * W;
                    for (let d = 0; d < 8; d++) {
                        const j = NB[a * 8 + d];
                        if (j < 0)
                            continue;
                        const q2 = province[j];
                        if (q2 < 0 || q2 === p || provinces[q2].country !== provinces[p].country)
                            continue;
                        border.set(q2, (border.get(q2) || 0) + 1);
                    }
                }
                let t = -1, best = 0;
                for (const [q2, n] of border)
                    if (n > best) {
                        best = n;
                        t = q2;
                    }
                if (t < 0)
                    continue;                       // 海岛：原样保留
                for (const a of comp)
                    province[a] = t;
                if (provinces[p].detached)
                    provinces[p].detached.push(comp.length);
                else
                    provinces[p].detached = [comp.length];
            }
        }
    }

    function mulberry32(a) {
        return function () {
            a |= 0;
            a = a + 0x6d2b79f5 | 0;
            let t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function libOf(h, c) {
        try {
            const libs = h.civLib || [];
            return libs[c.civ] || libs.find(Boolean) || null;
        }
        catch (e) {
            return null;
        }
    }
    // 省的本名：治所城名、城堡名，没有就按本国文化名库起；末尾已有的建制字去掉（后缀由政体统一加）
    function baseName(h, c, s, lib, used, rnd) {
        const city = s.city >= 0 && h.settlements[s.city];
        const raw = city ? city.name : s.fort && s.name ? s.name : '';
        const strip = t => { const b = t.replace(ADMIN_TAIL, ''); return b.length >= 1 ? b : t; };
        if (raw) {
            const b = strip(raw);
            if (!used.has('base:' + b)) {
                used.add('base:' + b);
                return b;
            }
        }
        for (let t = 0; t < 6; t++) {
            let b = '';
            try {
                if (lib && G.NameGen)
                    b = strip(G.NameGen.make(lib, 'prov', used, rnd));
            }
            catch (e) { /* 忽略 */ }
            if (b && !used.has('base:' + b)) {
                used.add('base:' + b);
                return b;
            }
        }
        return (raw ? strip(raw) : c.name || '新') + '新';
    }
    function holderOf(cls, lib, used, rnd) {
        if (cls !== 'feudal' && cls !== 'clan')
            return null;
        try {
            if (lib && G.NameGen) {
                const n = G.NameGen.make(lib, 'state', used, rnd);
                used.add(n);
                return n;
            }
        }
        catch (e) { /* 忽略 */ }
        return null;
    }

    // 人文网格每格的人口
    function cellPopulation(Cv, h) {
        const N = h.N, W = h.W, pop = new Float32Array(N);
        if (Cv.popDensity)
            for (let i = 0; i < N; i++)
                pop[i] = Cv.popDensity[i] * h.area[(i / W) | 0];
        return pop;
    }
    G.RegimeProvinces = { VERSION, partition, cellPopulation, TERRAIN, KIND_WORD, PROFILE, SUFFIX, ROLE, ROYAL_ROLE, MIN_CELLS };
})(typeof self !== 'undefined' ? self : this);
