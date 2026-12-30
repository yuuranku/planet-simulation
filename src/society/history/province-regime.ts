/* 1.6.5.2 政体分省：按政体把一个国家的国土重划为省份，地图上只有这一层。
 * 两条总原则：
 *  1. 疏密随人口。省份按「人口 + 少量面积」的分量来切：膏腴稠密之地切得细，地广人稀之地划成大块；
 *     城镇不足的国家由现有城镇管辖，未形成城镇的地区暂不设省。
 *  2. 分法随政体。封建制最碎（王领 + 公、伯、男爵领，边地设边伯领），行政制统筹划一（府、郡/州，边地都护府），
 *     君主亲政是王畿加总督区，氏族、城邦、共和、神权、部落、起义政权各按自己的中心分；
 *     省名带后缀，后缀随政体（伯爵领、郡、总督区、教区……）。
 * 游牧与松散部落仍由「部、旗、盟」图层表达，不进省份图层。分省在人文网格上做。 */
(function (G: any) {
    'use strict';
    const VERSION = 5;
    const KM_DAY = 24;        // 前工业步行速度
    const MIN_CELLS = 4;      // 一个省至少占几个细格，太小的并入邻省
    const AREA_W = 0.04;      // 面积分量：每 km² 折合世界平均人口密度的 12%，人烟稀少的地方因此也有分量、但省份大得多
    const COUNT_SCALE = 760;  // 全世界都行行政制时大约分出的省数；各政体再按 PROFILE.q 加密或放疏
    const POP_SHARE = 0.75;   // 省数里人口占比的权重，其余看国土
    const PROV_AREA_MAX = 220000; // 一省至多这么大（km²）：人烟再稀少，也不让一省盖住半个国家
    const FOREST = new Set([2, 4, 5, 10, 11, 13, 14]), GRASS = new Set([3, 9, 14]), SAND = new Set([7, 8]);
    // 制度 × 地物乘数：大于 1 是阻隔，小于 1 是纽带。顺序：山脊 陡坡 大河 河谷 荒漠 林沼 草原 耕地
    const TERRAIN: any = {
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
        rebel: [1.2, 1.3, 1.5, .9, 1.5, 1.5, 1, 1],
        irrigation: [1.7, 1.4, 0.7, 0.6, 1.5, 1.3, 1, 0.9],
        merchant: [2.2, 1.5, 0.95, 0.75, 1.6, 1.3, 1.1, 1]
    };
    // 各政体的分法：q 每省分量（相对行政制，越小越细）；min 至少几省（国土放得下时）；max 上限；
    // bal 均衡轮数（越多各省分量越接近，行政制最整齐，封建、氏族保留大小不一）；cap 省内行程上限（天）
    const PROFILE: any = {
        feudal: { q: .42, min: 3, max: 160, bal: 2, cap: 30 },
        clan: { q: .6, min: 3, max: 90, bal: 2, cap: 30 },
        city: { q: .4, min: 1, max: 6, bal: 2, cap: 20 },
        admin: { q: 1, min: 2, max: 90, bal: 6, cap: 40 },
        republic: { q: .85, min: 2, max: 70, bal: 5, cap: 40 },
        theo: { q: 1.05, min: 2, max: 40, bal: 4, cap: 40 },
        monarchy: { q: 1.35, min: 2, max: 50, bal: 4, cap: 45 },
        tribal: { q: 1.6, min: 2, max: 12, bal: 2, cap: 30 },
        rebel: { q: 1.2, min: 2, max: 30, bal: 3, cap: 40 },
        unspecified: { q: 1.2, min: 2, max: 60, bal: 4, cap: 40 }
    };
    // 省名后缀：都城那一块（君主直领）与其余各省；封建制再按封地大小分公、伯、男爵领，边地设边伯领
    const SUFFIX: any = {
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
    const ROLE: Record<string, string> = { feudal: '封地', admin: '郡县', monarchy: '总督辖区', clan: '旁支领地', city: '属地', republic: '行省', theo: '教区', rebel: '军管区', tribal: '盟部', unspecified: '省' };
    const ROYAL_ROLE: Record<string, string> = { feudal: '王室直领', admin: '京畿', monarchy: '王畿', clan: '王族本支', city: '主城', republic: '首府', theo: '圣城直辖', rebel: '大本营', tribal: '酋长直辖', unspecified: '首府' };
    const KIND_WORD = { feudal: '封臣领', admin: '郡', monarchy: '总督区', clan: '支领', city: '属地', republic: '行省', theo: '教区', rebel: '军管区', tribal: '盟部', nomad: '部' };
    // 生成名、城名末尾已有的建制字去掉，再接本政体的后缀
    const ADMIN_TAIL = /(?:都护府|总督区|镇守府|伯爵领|公爵领|男爵领|边伯领|边侯领|子爵领|边疆伯爵领|市舶司|自治市|自由市|教区|军区|军镇|兀鲁思|鄂托克|埃米尔领|土邦|图阿|采邑|封国|公国|伯国|侯国|子国|藩|[郡州府省县道路领盟畿区邑国港镇营])$/;

    function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : v > hi ? hi : v; }

    // 政体分省的主入口。o: { h, state, countries, pop, cities, capital, seed, creation, classOf, usedNames }
    // 空的规划表示没有可正式设省的地区。
    function partition(o: any) {
        const h = o.h, W = h.W, N = h.N, state = o.state, countries = o.countries;
        if (!N)
            return null;
        const pop = o.pop || new Float32Array(N), NB = h.NB, gdist = h.gdist || G.Society.gridDistance(W), cellKm = h.cellKm || 20;
        const cosL = h.cosL || new Float32Array(1).fill(1), areaRow = h.area || new Float32Array(1).fill(cellKm * cellKm);
        const cities = o.cities || [], capital = o.capital || [];
        const areaOf = (i: any) => areaRow[(i / W) | 0] || cellKm * cellKm;
        const nK = countries.length, cPop = new Float64Array(nK), cArea = new Float64Array(nK);
        const fine = o.countryF, visible = new Uint8Array(N);
        const cellsOf: any = Array.from({ length: nK }, () => []);
        const charterOf = (k:number)=>countries[k]?.constitution || null;
        const clsOf = countries.map((c: any,k:number) => !c ? null : c.gradKm ? 'loose' : charterOf(k)?.district ?? (o.classOf ? o.classOf(c) : 'feudal'));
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
            return { province: new Int16Array(N).fill(-1), provinces: [], days: new Float32Array(N).fill(Infinity) };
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
        function stepKm(i: any, j: any, d: any) {
            return d < 4 ? edgeKm[j * 4 + 3 - d] : edgeKm[i * 4 + d - 4];
        }
        function prepareTravel(k: any, land: any, mul: any) {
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
        // 省会使用终局仍有人口且实际坐标位于本国陆地的城镇。
        const H = h.H || Math.floor(N / W), FW = 2 * W, FH = 2 * H;
        const townsOf: { cell: number; city: number; pop: number }[][] = Array.from({ length: nK }, () => []);
        cities.forEach((city: { tier?: string; pop: number; x: number; y: number } | null, idx: number) => {
            if (!city || city.tier === 'site' || !(city.pop > 0))
                return;
            const x = ((Math.floor(city.x) % FW) + FW) % FW, y = clamp(Math.floor(city.y), 0, FH - 1);
            const cell = (y >> 1) * W + (x >> 1), k = state[cell];
            if (k < 0 || fine[y * FW + x] !== k || !h.domain[cell])
                return;
            townsOf[k].push({ cell, city: idx, pop: city.pop });
        });
        // 复用的工作数组（每国只重置本国的格，免得两百多国各开一份全图数组）
        const province = new Int16Array(N).fill(-1), days = new Float32Array(N).fill(Infinity);
        const dist = new Float64Array(N).fill(Infinity), tdist = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), near = new Float32Array(N);
        const hp = new G.HistoryRegions.Heap(4096);
        const provinces: any = [], unused = new Set(o.usedNames || []), rnd = mulberry32(((o.seed | 0) ^ 0x51ed3f21) >>> 0);
        
        for (let k = 0; k < nK; k++) {
            const c = countries[k], cls0 = clsOf[k];
            if (!c || !cls0 || cls0 === 'loose' || !cellsOf[k].length)
                continue;
            const cls = PROFILE[cls0] ? cls0 : 'monarchy', prof = PROFILE[cls];
            const land = cellsOf[k].filter((i: any) => h.domain[i]);
            if (!land.length || !townsOf[k].length)
                continue;
            const chK = charterOf(k);
            const mul = cls === 'admin' ? adminMul(k) : chK?.id === 'water' ? TERRAIN.irrigation : chK?.id === 'merchant' ? TERRAIN.merchant : TERRAIN[cls] || TERRAIN.feudal;
            prepareTravel(k, land, mul);
            let Wk = 0;
            for (const i of land)
                Wk += wt[i];
            // 省数：按分量定，小国也至少分出 min 个（国土放得下时）
            const towns = townsOf[k].sort((a: any, b: any) => b.pop - a.pop);
            // 省数：人口占比与国土占比各算一半；人口多的国家切得多，地广人稀的国家省少而大
            const popFrac = sPop > 0 ? cPop[k] / sPop : cArea[k] / sArea;
            let n = Math.max(1, Math.round((popFrac * POP_SHARE + cArea[k] / sArea * (1 - POP_SHARE)) * COUNT_SCALE / prof.q * 100/(charterOf(k)?.size??100)));
            if (cls === 'city')
                n = Math.max(n, Math.min(towns.length, 5));
            n = Math.max(n, prof.min, prof.max > 1 ? Math.ceil(cArea[k] / PROV_AREA_MAX) : 1);
            n = Math.min(n, prof.max, Math.max(1, Math.floor(land.length / MIN_CELLS)));
            // 在有常住人口的城镇中选省会，先保留首都，再兼顾相距里程和城镇规模。
            const first = towns.find((t: any) => t.city === capital[k]) || towns[0];
            const seats = [first], usedCell = new Set([first.cell]);
            for (const t of towns) near[t.cell] = Infinity;
            function spaceFrom(seat: any) {
                for (const t of towns)
                    near[t.cell] = Math.min(near[t.cell], gdist(seat.cell, t.cell) * cellKm);
            }
            spaceFrom(first);
            while (seats.length < n) {
                let best = null, bestScore = 0;
                for (const town of towns) {
                    if (usedCell.has(town.cell)) continue;
                    const score = near[town.cell] * Math.log1p(town.pop);
                    if (score > bestScore) { best = town; bestScore = score; }
                }
                if (!best) break;
                seats.push(best);
                usedCell.add(best.cell);
                spaceFrom(best);
            }
            const scale = new Float64Array(seats.length).fill(1);
            // —— 均衡：分量偏大的省收缩、偏小的扩张；行政制轮数多、最整齐 ——
            const target = Wk / seats.length;
            for (let r = 0; r < (seats.length > 1 && target > 0 ? prof.bal : 0); r++) {
                grow(k, land, seats, scale);
                const sum = new Float64Array(seats.length);
                for (const i of land)
                    if (from[i] >= 0)
                        sum[from[i]] += wt[i];
                for (let p = 0; p < seats.length; p++)
                    if (p !== 0 || r > 0)
                        scale[p] *= clamp(Math.sqrt(Math.max(sum[p], target * .05) / target), .75, 1.35);
            }
            grow(k, land, seats, scale);
            // —— 行程上限：边地太远、又有人烟的地方另立一省（只动真正远的，稀疏区仍是大省） ——
            for (let r = 0; r < 2 && seats.length < prof.max; r++) {
                const real = travel(k, land, seats);
                const worst = new Map();
                for (const town of towns) {
                    const i = town.cell, parent = from[i];
                    if (parent < 0 || usedCell.has(i) || real[i] <= prof.cap * KM_DAY) continue;
                    const prior = worst.get(parent);
                    if (!prior || real[i] > real[prior.cell]) worst.set(parent, town);
                }
                if (!worst.size) break;
                for (const town of [...worst.values()].sort((a: any, b: any) => real[b.cell] - real[a.cell]).slice(0, Math.max(2, Math.ceil(seats.length * .2)))) {
                    if (seats.length >= prof.max) break;
                    seats.push(town);
                    usedCell.add(town.cell);
                }
                const sc2 = new Float64Array(seats.length).fill(1);
                sc2.set(scale.subarray(0, Math.min(scale.length, seats.length)));
                grow(k, land, seats, sc2);
            }
            // 写出
            const base = provinces.length, lib = libOf(h, c);
            seats.forEach((s: any, i: any) => {
                const royal = i === 0;
                provinces.push({ name: '', base: baseName(h, c, s, lib, unused, rnd), country: k, seat: s.city, holder: royal ? null : holderOf(cls, lib, unused, rnd),
                    royal: royal || undefined, kind: cls, cell: s.cell });
            });
            for (const i of cellsOf[k]) {
                if (h.domain[i] && from[i] >= 0)
                    province[i] = base + from[i];
                else
                    province[i] = nearestSeat(seats, base, i, gdist);     // 海岛与隔海地块：归同国最近的省
            }
        }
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
        // 到本省治所的真实行程（不含均衡系数）与国际边境标记
        const stat = out.map(() => ({ pop: 0, area: 0, wt: 0, border: false }));
        for (let i = 0; i < N; i++) {
            const p = province[i];
            if (p < 0)
                continue;
            stat[p].pop += pop[i];
            stat[p].area += areaOf(i);
            stat[p].wt += wt[i];
            if (!stat[p].border) {
                const k = state[i];
                for (let dd = 0; dd < 8; dd++) {
                    const j = NB[i * 8 + dd];
                    if (j >= 0 && h.domain[j] && state[j] !== k) {
                        stat[p].border = true;
                        break;
                    }
                }
            }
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

        // 多源扩张：代价 = 里程 × 地物乘数 × 本省的均衡系数；只顺着本省已占的格往外长，省因此连成一片
        function grow(k: any, land: any, seats: any, scale: any) {
            for (const i of land) {
                dist[i] = Infinity;
                from[i] = -1;
            }
            hp.n = 0;
            seats.forEach((s: any, p: any) => { dist[s.cell] = 0; from[s.cell] = p; hp.push(s.cell, 0); });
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
        function travel(k: any, land: any, seats: any) {
            for (const i of land)
                tdist[i] = Infinity;
            hp.n = 0;
            seats.forEach((s: any) => { tdist[s.cell] = 0; hp.push(s.cell, 0); });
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
        // 最终行程：每省从治所出发，只在本省内走（海岛与飞地保持「到不了」）
        function seatDays(list: any, province: any, _stat: unknown) {
            hp.n = 0;
            for (let i = 0; i < N; i++)
                dist[i] = Infinity;
            list.forEach((pv: any, p: any) => {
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
        function name(list: any, stat: any, rhoBar: any, rnd: any) {
            const byK = new Map();
            list.forEach((pv: any, p: any) => { let a = byK.get(pv.country); if (!a)
                byK.set(pv.country, a = []); a.push(p); });
            for (const [k, ps] of byK) {
                const cls = list[ps[0]].kind, S = SUFFIX[cls] || SUFFIX.unspecified;
                const ch = charterOf(k);
                const rawLib = libOf(h, countries[k]);
                const effLib = ch?.districtFamily ? { ...(rawLib || {}), x: { ...(rawLib?.x || {}), family: ch.districtFamily } } : rawLib;
                const dMode = G.Institutions?.districtModeOf ? G.Institutions.districtModeOf(ch) : (cls === 'admin' ? 'admin' : cls === 'clan' ? 'clan' : cls === 'feudal' ? 'feudal' : cls === 'theo' ? 'theo' : cls === 'republic' ? 'republic' : cls === 'city' ? 'city' : cls === 'rebel' ? 'rebel' : 'monarchy');
                const CE = G.CultureExt;
                const modeTerms = CE?.provinceTerms ? CE.provinceTerms(effLib, dMode, ch?.terms) : null;
                const directTerms = CE?.provinceTerms ? CE.provinceTerms(effLib, 'admin', ch?.terms) : null;
                const fiefTerms = CE?.provinceTerms ? CE.provinceTerms(effLib, dMode === 'dual' ? 'clan' : dMode, ch?.terms) : null;
                const visGroup = ch?.visualStyle && ch.visualStyle !== 'auto'
                    ? ch.visualStyle
                    : ch?.id === 'dual'
                      ? 'dual'
                      : ['mage', 'guild', 'arcane', 'relief'].includes(ch?.id || '')
                        ? 'arcane'
                        : ['rank', 'iqta'].includes(ch?.id || '')
                          ? 'military'
                          : ['merchant', 'city'].includes(ch?.id || '')
                            ? 'port'
                            : ['theo', 'temple'].includes(ch?.id || '')
                              ? 'diocese'
                              : ['zhou', 'feudal', 'elective'].includes(ch?.id || '') || cls === 'feudal' || cls === 'clan'
                                ? 'fief'
                                : 'unitary';
                const mw = ps.reduce((s: any, p: any) => s + stat[p].wt, 0) / ps.length;
                const areas = ps.map((p: any) => stat[p].area).sort((a: any, b: any) => a - b), ma = areas[areas.length >> 1] || 1;
                const capCell = list[ps.find((p: number) => list[p].royal) ?? ps[0]].cell;
                const nonRoyal = ps.filter((p: number) => !list[p].royal);
                const sortedByWt = nonRoyal.slice().sort((a: number, b: number) => stat[b].wt - stat[a].wt || a - b);
                const rankMap = new Map<number, number>(sortedByWt.map((p: number, idx: number) => [p, idx]));
                const mCount = nonRoyal.length;
                const maxDist = nonRoyal.reduce((mx: number, p: number) => Math.max(mx, gdist(capCell, list[p].cell) * cellKm), 0);
                // 按国内排名分位数计算大封区（公爵领/侯国/封国/州）名额，避免均分算法下大帝国满屏只有伯爵和男爵
                const isFiefLike = cls === 'feudal' || cls === 'monarchy' || visGroup === 'fief';
                const majorQuota = isFiefLike
                    ? (mCount >= 6 ? Math.max(2, Math.round(mCount * 0.28)) : mCount >= 2 ? 1 : 0)
                    : cls === 'clan'
                      ? (mCount >= 5 ? Math.max(2, Math.round(mCount * 0.28)) : mCount >= 2 ? 1 : 0)
                      : cls === 'admin' || visGroup === 'military' || visGroup === 'diocese' || visGroup === 'port'
                        ? (mCount >= 6 ? Math.max(2, Math.round(mCount * 0.25)) : mCount >= 3 ? 1 : 0)
                        : 0;
                const majorSet = new Set<number>();
                for (let idx = 0; idx < sortedByWt.length; idx++) {
                    const p = sortedByWt[idx];
                    if (idx < majorQuota && (mCount >= 6 || stat[p].wt >= 1.05 * mw)) majorSet.add(p);
                    else if (isFiefLike && stat[p].wt >= 1.38 * mw) majorSet.add(p);
                    else if (cls === 'clan' && stat[p].wt >= 1.32 * mw) majorSet.add(p);
                }
                // 帝国级封建/王权国家顶尖 1~2 席可升级大公领（日耳曼/罗曼）或公国（华夏）
                const isImperial = !!(countries[k]?.imperial || countries[k]?.form === 'empire' || mCount >= 14);
                const grandMajorSet = new Set<number>(
                    isFiefLike && isImperial && mCount >= 10
                        ? sortedByWt.filter((p: number) => majorSet.has(p)).slice(0, mCount >= 22 ? 2 : 1)
                        : []
                );
                // 边疆要冲省（march）：地广人稀大省 + 远离首都的国际边境重要省份
                const marchCandidates = nonRoyal
                    .filter((p: number) => !majorSet.has(p) && stat[p].border && gdist(capCell, list[p].cell) * cellKm >= Math.max(420, maxDist * 0.56))
                    .sort((a: number, b: number) => gdist(capCell, list[b].cell) - gdist(capCell, list[a].cell) || stat[b].wt - stat[a].wt);
                const marchQuota = mCount >= 6 ? Math.max(1, Math.min(Math.ceil(mCount * 0.16), Math.ceil(marchCandidates.length * 0.55))) : 0;
                const marchSet = new Set<number>(marchCandidates.slice(0, marchQuota));
                const minorStartIdx = Math.ceil(mCount * 0.82);
                const electorCount = ch?.id === 'elective' ? Math.max(1, Math.min(7, Math.max(3, Math.floor(ps.length * 0.35)))) : 0;
                const electorSet = new Set<number>(electorCount ? sortedByWt.slice(0, electorCount) : []);
                for (const p of ps) {
                    const pv = list[p], st = stat[p];
                    const sparse = ps.length >= 3 && st.area > 2 * ma && st.pop / Math.max(1, st.area) < .3 * rhoBar;
                    const isMarch = !pv.royal && (sparse || marchSet.has(p));
                    const isMajor = !pv.royal && majorSet.has(p);
                    const rk = rankMap.get(p) ?? 0;
                    const isMinor = !pv.royal && !isMajor && !isMarch && mCount >= 4 && rk >= minorStartIdx && st.wt < 0.78 * mw;
                    const distCap = pv.royal ? 0 : gdist(capCell, pv.cell) * cellKm;
                    const isDual = ch?.id === 'dual';
                    const isDualDirect = isDual && !pv.royal && (distCap <= 620 && st.wt < mw * 1.15);
                    let tier: string = pv.royal ? 'royal' : 'mid';
                    if (!pv.royal) {
                        if (isMarch) tier = 'march';
                        else if (isDual) tier = isDualDirect ? 'direct' : 'fief';
                        else if (visGroup === 'arcane') tier = 'arcane';
                        else if (visGroup === 'diocese') tier = 'diocese';
                        else if (visGroup === 'port') tier = 'port';
                        else if (visGroup === 'military') tier = st.wt >= 1.2 * mw ? 'march' : 'military';
                        else if (visGroup === 'fief' || cls === 'feudal' || cls === 'clan') tier = isMajor ? 'fief' : isMinor ? 'minor' : 'mid';
                        else tier = 'direct';
                    }
                    const activeTerms = tier === 'direct' && isDual ? (directTerms || modeTerms) : (tier === 'fief' && isDual ? (fiefTerms || modeTerms) : modeTerms);
                    let suf: string;
                    if (pv.royal) {
                        suf = activeTerms?.royal || S.royal;
                    } else if (ch?.custom && ch?.suffix) {
                        suf = ch.suffix;
                    } else if (isDual) {
                        suf = isDualDirect ? (directTerms?.mid || '郡') : (isMarch ? (fiefTerms?.march || '边镇') : (fiefTerms?.major || '封国'));
                    } else if (isMarch && (activeTerms?.march || S.march)) {
                        suf = activeTerms?.march || S.march;
                    } else if (isFiefLike) {
                        const baseMajor = activeTerms?.major || S.big;
                        const topMajor = grandMajorSet.has(p)
                            ? (baseMajor === '公爵领' ? '大公领' : baseMajor === '侯国' ? '公国' : baseMajor)
                            : baseMajor;
                        suf = isMajor ? topMajor : isMinor ? (activeTerms?.minor || S.small) : (activeTerms?.mid || S.mid);
                    } else if (cls === 'clan') {
                        suf = isMajor ? (activeTerms?.major || activeTerms?.mid || S.mid) : isMinor ? (activeTerms?.minor || activeTerms?.mid || S.mid) : (activeTerms?.mid || S.mid);
                    } else if (cls === 'admin' || visGroup === 'military' || visGroup === 'diocese' || visGroup === 'port') {
                        suf = isMajor ? (activeTerms?.major || S.large || activeTerms?.mid || S.mid) : (activeTerms?.mid || S.mid);
                    } else if (ch?.suffix && !ch.terms) {
                        suf = activeTerms?.mid || ch.suffix;
                    } else {
                        suf = activeTerms?.mid || S.mid;
                    }
                    // 若为双轨直辖郡则不配世袭封君
                    if (tier === 'direct') pv.holder = null;
                    else if ((tier === 'fief' || tier === 'march' || tier === 'mid') && !pv.holder && (visGroup === 'fief' || visGroup === 'dual' || visGroup === 'military')) {
                        pv.holder = holderOf(cls === 'admin' ? 'feudal' : cls, rawLib, unused, rnd);
                    }
                    let nm = pv.base + suf;
                    for (let t = 0; unused.has(nm) && t < 20; t++) {
                        const b2 = baseName(h, countries[k], { city: -1 }, rawLib, unused, rnd);
                        nm = b2 + suf;
                    }
                    unused.add(nm);
                    pv.name = nm;
                    pv.rank = suf;
                    pv.tier = tier;
                    pv.visualGroup = visGroup;
                    if (electorSet.has(p)) pv.elector = true;
                    pv.roleLabel = pv.royal
                        ? (activeTerms?.royal || ROYAL_ROLE[cls] || '首府')
                        : pv.elector
                          ? `选侯${suf}`
                          : tier === 'direct'
                            ? (activeTerms?.directRole || '中央直辖')
                            : tier === 'fief'
                              ? (activeTerms?.major || ROLE[cls] || '封国')
                              : suf;
                    if (pv.holder && activeTerms) {
                        pv.holderRole = activeTerms.holderRole;
                        pv.holderLabel = CE?.formatHolder ? CE.formatHolder(activeTerms, pv.holder) : pv.holder + '氏';
                    } else if (pv.holder) {
                        pv.holderRole = cls === 'clan' ? '宗室封君' : '领主';
                        pv.holderLabel = pv.holder + '氏';
                    } else {
                        pv.holderRole = activeTerms?.directRole || '直辖官署';
                        pv.holderLabel = '';
                    }
                    delete pv.base;
                }
            }
        }
        // 行政制：省数 ≥ 8 时天险不再是界（犬牙交错），小国沿山河
        function adminMul(k: any) {
            const popFrac = sPop > 0 ? cPop[k] / sPop : cArea[k] / sArea;
            const n = Math.round((popFrac * POP_SHARE + cArea[k] / sArea * (1 - POP_SHARE)) * COUNT_SCALE);
            const s = n >= 8 ? 1 : n >= 4 ? .6 : .2;
            const A = TERRAIN.admin, B = TERRAIN.adminHard;
            return A.map((v: any, i: any) => v + (B[i] - v) * s);
        }
    }

    // 未被划到的地块（海岛、隔海飞地）归同国最近的省治所
    function nearestSeat(seats: any, base: any, i: any, gdist: any) {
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
    function mergeSmall(province: any, provinces: any, _state: any, _h: any, N: any, _W: any, NB: any) {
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
        const small = [...cellsBy.keys()].filter((p: any) => cellsBy.get(p).length < MIN_CELLS).sort((a: any, b: any) => cellsBy.get(a).length - cellsBy.get(b).length || a - b);
        for (const p of small) {
            const cells = cellsBy.get(p);
            if (!cells || provinces[p].royal || cells.length >= MIN_CELLS)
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
    function compact(province: any, provinces: any, _state: any, N: any, W: any, NB: any) {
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
            comps.sort((a: any, b: any) => Number(b.includes(seat)) - Number(a.includes(seat)) || b.length - a.length);
            for (let k = 1; k < comps.length; k++) {
                const comp = comps[k], border = new Map();
                for (const a of comp) {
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

    function mulberry32(a: any) {
        return function () {
            a |= 0;
            a = a + 0x6d2b79f5 | 0;
            let t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    function libOf(h: any, c: any) {
        try {
            const libs = h.civLib || [];
            return libs[c.civ] || libs.find(Boolean) || null;
        }
        catch (e: any) {
            return null;
        }
    }
    // 省的本名：治所城名、城堡名，没有就按本国文化名库起；末尾已有的建制字去掉（后缀由政体统一加）
    function baseName(h: any, c: any, s: any, lib: any, used: any, rnd: any) {
        const city = s.city >= 0 && h.settlements[s.city];
        const raw = city ? city.name : s.fort && s.name ? s.name : '';
        const strip = (t: any) => { const b = t.replace(ADMIN_TAIL, ''); return b.length >= 1 ? b : t; };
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
            catch (e: any) { /* 忽略 */ }
            if (b && !used.has('base:' + b)) {
                used.add('base:' + b);
                return b;
            }
        }
        return (raw ? strip(raw) : c.name || '新') + '新';
    }
    function holderOf(cls: any, lib: any, used: any, rnd: any) {
        if (cls !== 'feudal' && cls !== 'clan')
            return null;
        try {
            if (lib && G.NameGen) {
                const n = G.NameGen.make(lib, 'state', used, rnd);
                used.add(n);
                return n;
            }
        }
        catch (e: any) { /* 忽略 */ }
        return null;
    }

    // 人文网格每格的人口
    function cellPopulation(Cv: any, h: any) {
        const N = h.N, W = h.W, pop = new Float32Array(N);
        if (Cv.popDensity)
            for (let i = 0; i < N; i++)
                pop[i] = Cv.popDensity[i] * h.area[(i / W) | 0];
        return pop;
    }
    G.RegimeProvinces = { VERSION, partition, cellPopulation, TERRAIN, KIND_WORD, PROFILE, SUFFIX, ROLE, ROYAL_ROLE, MIN_CELLS };
})(typeof self !== 'undefined' ? self : this);
