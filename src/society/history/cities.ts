/* 城市的兴起与扩张（第二阶段）：
 *  - 现存聚落的建城年份：由所在区块的发展阶段决定，按类型区分（古城、港口、集镇、要塞、新设县城各有各的时代）；
 *  - 人口曲线：随发展阶段增长，古城兴衰决定城乡比，灾疫损失由地区人口账结算；终点严格等于现在的人口；
 *  - 古城废墟：古文明故地上没能活到今天的城市（黄沙掩埋、河流改道、毁于战火）；
 *  - 道路年代：两端城市都建成、所在地的发展阶段足够之后才修通；干道要等到帝国时代。 */
(function (G: any) {
    'use strict';
    const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
    const INF = 1e9;
    const STEP = 50; // 人口曲线的采样间隔（年）：推演用这一套，改了会让同一颗星球的历史变样
    const roadRecord = (rd: any, id: any, year: any) => ({ id, imp: rd.imp, year, lines: rd.lines, sa: rd.sa, sb: rd.sb });
    // 事件引用城市 ID，等命名沿革完成后按事件年解析，不替换可能同名的国家或其他文字。
    const reference = (id: any, year?: any) => `\u0001city:${id}${year === undefined ? '' : ':' + year}\u0002`;
    function resolveEvent(event: any, cities: any) {
        event.text = event.text.replace(/\u0001city:(\d+)(?::(-?\d+(?:\.\d+)?))?\u0002/g, (_: any, id: any, fixedYear: any) => {
            const city = cities[+id], year = fixedYear === undefined ? event.year : +fixedYear;
            if (!city) return '';
            const historyNames = Array.isArray(city.names) && city.names.length ? city.names : null;
            let name = historyNames ? historyNames[0][1] : (city.name || '');
            if (historyNames)
                for (const entry of historyNames) {
                    if (entry[0] > year)
                        break;
                    name = entry[1];
                }
            return event.kind === 'found' && !city.lost && name !== city.name ? `${name}（今${city.name}）` : name;
        });
        return event;
    }
    const FSTEP = 10; // 城市编年和面板共用的细采样（年），末点正好落在“今年”
    const SF = [0.006, 0.03, 0.07, 0.16, 0.3, 0.48, 0.56, 0.78, 1]; // 各发展阶段的城市规模（相对）
    const RF = [0.03, 0.12, 0.2, 0.3, 0.4, 0.5, 0.58, 0.74, 1]; // 各发展阶段的人口密度（相对，乡村比城市增长平缓）
    const CAUSE: any = { sand: '被黄沙掩埋', river: '因河道迁徙而荒废', war: '毁于战火', abandon: '民散城空' };
    function hash(a: number) { a = (a ^ 61) ^ (a >>> 16); a = (a + (a << 3)) | 0; a ^= a >>> 4; a = Math.imul(a, 0x27d4eb2d); a ^= a >>> 15; return (a >>> 0) / 4294967296; }
    function mulberry32(a: number) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const fmtPop = (p: any) => p >= 1e6 ? (p / 1e6).toFixed(p >= 1e7 ? 0 : 1) + ' 百万' : p >= 1e4 ? Math.round(p / 1e4) + ' 万' : Math.round(p) + '';
    const cityExists = (city: PortCity | undefined, year: number) => !!city && city.founded <= year && (city.ruined == null || year < city.ruined);
    interface ShippingHistory {
        seed: number;
        seaLanes: GeoHistoryInput['seaLanes'];
        riverLanes?: readonly { imp: string; sas: readonly number[]; lines: readonly Float32Array[] }[];
    }
    interface PortCity { r: number; founded: number; ruined?: number | null }
    // 首次建埠需要当地已有聚落和造船技术。短驳与干流航线沿用同一开埠规则。
    function riverOpening(seed: number, reach: number, earliest: number): number {
        const delay = 30 + 150 * hash(reach * 6151 + 11 + (seed | 0));
        return G.HistoryDate.ceil(earliest + delay);
    }
    function shipping(h: ShippingHistory, D: MaritimeTechnology & { E: number }, cities: readonly PortCity[],
        R: { newW?: ArrayLike<number> }, colonialAge?: number | null, geo?: GeoWorldData, yearDays = 365) {
        const transport = geo && geo.geoV >= 2 ? geo.transport : null;
        const portReady = (city: PortCity) => city?.r ? Math.max(city.founded, D.Y[3 * D.NN + city.r]) : INF;
        const stageAt = (city: PortCity, s: number) => city?.r ? D.Y[s * D.NN + city.r] : INF;
        const navAt = (city: PortCity) => city?.r && D.NAV >= 0 ? D.ideaA[D.NAV * D.NN + city.r] : INF;
        const steamAt = (city: PortCity) => {
            if (!city?.r)
                return INF;
            const st = D.STEAM >= 0 ? D.ideaA[D.STEAM * D.NN + city.r] : INF;
            return Math.min(st, D.Y[8 * D.NN + city.r]);
        };
        const isNW = (city: PortCity) => !!(R && R.newW && city?.r && R.newW[city.r] > 0.5);
        const lanes = [];
        for (const [k, ln] of (h.seaLanes || []).entries()) {
            const a = cities[ln.sa], b = cities[ln.sb], q = hash(k * 4099 + 7 + (h.seed | 0));
            const km = ln.km || 0;
            const crossNW = !ln.sheltered && isNW(a) !== isNW(b);
            // 航线开通年代与造船、航海技术挂钩：按航程检查可用的船型与技术，近岸通航还取决于沿岸聚落的建立时间。
            // 青铜近岸艇 ≤900 km · 古典桨帆船 ≤2400 km · 中世纪商帆船 ≤4350 km · 远洋帆船 ≤8450 km · 更远的跨洋直航要蒸汽轮船
            let techYear = 0, delay = 20 + 110 * q;
            if (km > 8450) {
                techYear = Math.min(steamAt(a), steamAt(b));
                delay = 6 + 22 * q;
            }
            else if (km > 4350) {
                techYear = Math.min(navAt(a), navAt(b));
                delay = 14 + 52 * q;
            }
            else if (km > 2400) {
                techYear = Math.min(stageAt(a, 6), stageAt(b, 6), navAt(a), navAt(b));
                delay = 18 + 75 * q;
            }
            else if (km > 900) {
                techYear = Math.min(stageAt(a, 5), stageAt(b, 5));
                delay = 20 + 90 * q;
            }
            // 跨新旧大陆的外海航线在远洋接触后开通，受庇护的短程沿岸航行可以先于远洋接触。
            // 旧大陆端港口自己掌握远洋航海的，发现后数十年内开通；还没有的，随远洋航海知识与殖民往来在一两百年内跟上
            if (crossNW) {
                if (colonialAge == null)
                    continue;
                const ow = isNW(a) ? b : a, own = navAt(ow);
                const reach = Math.min(own, colonialAge + 40 + 110 * q);
                techYear = km > 8450 ? Math.max(techYear, colonialAge) : Math.max(colonialAge, reach); // 超过帆船航程的直航仍要等蒸汽轮船
                delay = 8 + 40 * q;
            }
            // 新大陆一端多是部落聚落，到不了建港的发展阶段；船队抵达后，现成的沿岸聚落就是登陆港
            if (!a?.r || !b?.r) continue;
            // Local coasting can link two inhabited landings. A long trading voyage
            // needs one equipped home port and an existing settlement at the other end.
            const tradePort = crossNW ? portReady(isNW(a) ? b : a) : Math.min(portReady(a), portReady(b));
            const ready = Math.max(a.founded, b.founded, ln.sheltered ? 0 : tradePort);
            let forward = -1, reverse = -1;
            if (transport && a.r !== b.r) {
                const available = (from: number, to: number) => {
                    const arcs: readonly number[] = G.Navigation.seaArcs(transport, from, to);
                    const arc = arcs.find(id => Math.abs(transport.distanceKm[id] - km) < .51) ?? -1;
                    let first = INF;
                    if (arc >= 0) {
                        const years: number[] = G.Navigation.unlocks(D, from);
                        for (let tier = 0; tier < years.length; tier++) {
                            const days = G.Navigation.sailingDays(transport, arc, tier, yearDays);
                            if (Number.isFinite(days)) first = Math.min(first, years[tier] + days / yearDays);
                        }
                    }
                    return { arc, first };
                };
                const out = available(a.r, b.r);
                const back = ln.oneWay ? { arc: -1, first: INF } : available(b.r, a.r);
                forward = out.arc;
                reverse = back.arc;
                const opens = Math.min(out.first, back.first);
                if (opens >= INF) continue;
                techYear = crossNW ? Math.max(techYear, opens) : opens;
            }
            const year = G.HistoryDate.ceil(Math.max(ready, techYear) + (ln.sheltered ? delay * 0.45 : delay));
            if (year <= D.E && cityExists(a, year) && cityExists(b, year)) {
                lanes.push({ id: 'sea' + k, kind: 'sea', imp: ln.imp, year, delay, lines: ln.lines, sa: ln.sa, sb: ln.sb, km: ln.km,
                    ...(transport && { forward, reverse, oneWay: ln.oneWay, flow: ln.flow }) });
            }
        }
        for (const [k, ln] of (h.riverLanes || []).entries()) {
            let year = INF;
            for (const si of ln.sas) {
                const city = cities[si], ready = riverOpening(h.seed, k, portReady(city));
                if (cityExists(city, ready))
                    year = Math.min(year, ready);
            }
            if (year <= D.E)
                lanes.push({ id: 'river' + k, kind: 'river', imp: ln.imp, year, lines: ln.lines, sas: ln.sas });
        }
        return lanes.sort((a, b) => a.year - b.year);
    }
    interface EpidemicPeriod {
        seed: number;
        year: number;
        years: number;
        graph: {
            nR: number;
            edges: readonly { a: number; b: number; sea?: boolean; rough?: number }[];
        };
        people(r: number): number;
        urban(r: number): number;
        roads: ArrayLike<number>;
        environment: ArrayLike<number> | undefined;
        supply: Pick<RegionalSupply, 'healthGap' | 'waterGap'> | undefined;
        trade: TradeFrame | undefined;
    }
    // 每期根据当时的城镇和上一期真实往来抽样。随机流独立于疆域、命名与年表长度。
    function outbreak(period: EpidemicPeriod) {
        const { seed, year, years, graph, people, urban, roads, environment, supply, trade } = period;
        const draw = mulberry32(seed ^ Math.imul(year + 1, 0x6a2d39b5));
        const chance = -Math.expm1(-years / 320);
        const roll = draw();
        if (roll >= chance) return;
        const n = graph.nR + 1;
        const contacts: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
        // 同一对城镇当期运送多种物资只形成一条联系。跨海必须有实际到货。
        const connect = ({ from, to, received }: FoodDelivery) => {
            if (received <= 0 || from === to) return;
            contacts[from].add(to);
            contacts[to].add(from);
        };
        if (trade) {
            for (const flow of trade.food) {
                if (flow.lots) flow.lots.forEach(connect);
                else connect(flow);
            }
            trade.domestic?.forEach(connect);
            trade.goods.forEach(connect);
            trade.minerals.forEach(connect);
        }
        const weights = new Float64Array(n);
        let total = 0;
        for (let r = 1; r < n; r++) {
            const town = Math.min(people(r), urban(r));
            if (!(town > 0)) continue;
            const traffic = contacts[r].size / (contacts[r].size + 2);
            const pressure = 0.55 + (environment?.[r] ?? 0) + 0.6 * traffic + 0.3 * (supply?.waterGap[r] ?? 0);
            weights[r] = pressure * town * (town / (town + 8000));
            total += weights[r];
        }
        // 零城镇不触发。人口规模逐渐饱和，避免把同一地区细分后事件数成倍增加。
        if (roll >= chance * total / (total + 180000)) return;
        let cursor = draw() * total, origin = 1;
        while (origin < graph.nR && cursor >= weights[origin]) cursor -= weights[origin++];
        // 只沿可接触的陆邻和通商口岸传递。保留较强的一条联系，防止多条路径重复减员。
        const impact = new Float64Array(n);
        impact[origin] = 1;
        const next = new Float64Array(n);
        const pass = (from: number, to: number, rate: number) => {
            if (impact[from] && people(to) > 0) next[to] = Math.max(next[to], impact[from] * rate);
        };
        for (let step = 0; step < 3; step++) {
            next.set(impact);
            for (let k = 0; k < graph.edges.length; k++) {
                const { a, b, sea, rough } = graph.edges[k];
                if (sea) continue;
                const rate = roads[k] <= year ? 0.65 : 0.32 / (1 + Math.max(0, rough ?? 0));
                pass(a, b, rate);
                pass(b, a, rate);
            }
            for (let r = 1; r < n; r++) if (impact[r]) {
                for (const dest of contacts[r]) pass(r, dest, 0.58);
            }
            impact.set(next);
        }
        const severity = 0.15 + draw() * 0.18;
        for (let r = 1; r < n; r++) {
            const care = supply ? 1 - supply.healthGap[r] : 0;
            impact[r] *= severity * (1 - 0.35 * care);
        }
        return { origin, impact };
    }
    // 总储量不等于能养活矿工的产量。逐矿按本区可用水、燃料和技术结算，阶段变化后旧矿市的溢价可消退。
    function resourceMarkets(geo: GeoWorldData, mineShare?: SurfaceMineShare) {
        const s = geo.regionSummary, d = geo.deposits;
        if (geo.geoV < 2 || !s || !d.count) return;
        const n = s.regionCount + 1, market = new Float32Array(9 * n);
        const supply = new Map(Geology.resources.map(key => [key, new Float32Array(n)]));
        for (let stage = 2; stage <= 8; stage++) {
            for (const field of supply.values()) field.fill(0);
            for (let k = 0; k < d.count; k++) {
                const r = d.regionId[k], key = Geology.resources[d.resource[k]];
                if (!r || key === 'stone' || key === 'clay') continue;
                const field = supply.get(key)!;
                const water = Math.max(s.irrigationRel[r], s.gwWellAccess[r]);
                field[r] = Math.min(1, field[r] + Geology.extractable(geo, k, stage, water) * (mineShare?.(k, stage) ?? 1));
            }
            for (let r = 1; r < n; r++) {
                const ore = (key: ResourceKey) => supply.get(key)![r];
                const precious = .035 * ore('precious');
                let bonus;
                if (stage < 4) {
                    const copper = ore('copper'), tin = ore('tin');
                    bonus = .06 * (copper + tin) + .08 * Math.sqrt(copper * tin);
                } else if (stage < 8) {
                    bonus = .14 * ore('iron') + .08 * ore('salt') + .04 * ore('coal') +
                        .05 * Math.sqrt(ore('sulfur') * ore('nitrate'));
                } else {
                    const energy = Math.max(ore('coal') + .8 * ore('oil'), ore('mana'));
                    bonus = .06 * ore('iron') + .22 * Math.min(1, energy);
                }
                market[stage * n + r] = Math.min(.3, bonus + precious);
            }
        }
        return (r: number, stage: number) => 1 + market[stage * n + r];
    }
    function run(h: any, R: any, D: any, opt: any) {
        const { NN, E, Y } = D, nR = R.nR;
        const market = h.geoV >= 2 && opt.geo ? resourceMarkets(opt.geo, opt.mineShare) : undefined;
        const used = D.usedNames;
        const events: any = [];
        const ev = (year: any, kind: any, text: any, r: any, extra: any) => events.push(Object.assign({ year: G.HistoryDate.ceil(year), kind, text, r: r || 0 }, extra || {}));
        const stageYear = (s: number, r: number) => Y[s * NN + r];
        const stageAt = (r: number, y: number) => { let s = 0; for (let k = 1; k <= 8; k++)
            if (Y[k * NN + r] <= y)
                s = k;
            else
                break; return s; };
        // 连续的“规模”：在两个阶段之间按几何插值，避免台阶
        const sizeAt = (r: number, y: number) => {
            const s = stageAt(r, y);
            if (s >= 8)
                return SF[8];
            const a = stageYear(s, r), b = stageYear(s + 1, r);
            if (s === 0)
                return 0;
            if (!(b < INF))
                return SF[s] * (1 + 0.15 * clamp((y - a) / 800, 0, 1));
            const f = clamp((y - a) / Math.max(1, b - a), 0, 1);
            return SF[s] * Math.pow(SF[s + 1] / SF[s], f);
        };
        const S = h.settlements, X = opt.cities || [];
        const nT = Math.ceil(E / STEP) + 1;
        const T = (j: number) => Math.min(E, j * STEP);
        // ---------- 1. 现存聚落的建城年份 ----------
        const scores = S.map((s: any) => s.score || 0).slice().sort((a: any, b: any) => b - a);
        const scoreRank = (sc: number) => { let lo = 0, hi = scores.length; while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (scores[m] > sc)
                lo = m + 1;
            else
                hi = m;
        } return lo / Math.max(1, scores.length); };
        const inValley = new Map();
        D.cradles.forEach((cr: any, ci: any) => cr.valley.forEach((r: any) => inValley.set(r, ci)));
        const cities = S.map((s: any, k: any) => {
            const r = R.regionOf[s.cell] || 0, q = hash(k * 7919 + (h.seed | 0)), rank = scoreRank(s.score || 0);
            let need, jit;
            if (s.newSeat) {
                need = Math.min(D.maxStage, 5);
                jit = 80 + 420 * q;
            } // 新设县城：设治以后才有，多半在帝国、封建时代
            else if (s.type === 'market') {
                need = 4;
                jit = 60 + 500 * q;
            } // 集镇商镇：王国以后的市集
            else if (s.type === 'port' || s.type === 'island-port') {
                need = rank < 0.3 ? 2 : 3;
                jit = 40 + 300 * q + 300 * rank;
            }
            else {
                need = rank < 0.15 ? 2 : 3;
                jit = 30 + 260 * q + 320 * rank;
            } // 今天的城镇多半早年就是村落
            if (r && inValley.has(r) && rank < 0.5) {
                need = Math.min(need, 2);
                jit *= 0.4;
            } // 摇篮里的城市最古老
            let f = r ? stageYear(need, r) : INF;
            if (!(f < INF)) {
                for (let s2 = need - 1; s2 >= 1 && !(f < INF); s2--)
                    f = r ? stageYear(s2, r) + 300 : INF;
            }
            f = f < INF ? f + jit : E - 80 - 260 * q;
            if (f > E - 120 && r && stageYear(2, r) < E - 400)
                f = stageYear(2, r) + (E - 120 - stageYear(2, r)) * (0.45 + 0.55 * q); // 推算太晚：在有人定居以后的时段里摊开
            f = clamp(f, r ? Math.max(0, Math.min(stageYear(1, r), E - 200)) : 0, Math.max(0, E - 40)); // 荒漠里的要塞：所在地从未有过农业，也要有个建城年份
            const baseline = s.pop || 0;
            const final = market && !s.treeCity && s.creation == null ? Math.round(baseline * market(r, stageAt(r, E))) : baseline;
            return { k, r, name: s.name, x: X[k] ? X[k].x : (R.cx[r] || 0), y: X[k] ? X[k].y : (R.cy[r] || 0), final, founded: G.HistoryDate.ceil(f), ruined: null, cause: null, type: s.type, tier: s.tier, role: s.role, fort: false, lost: false };
        });
        // ---------- 2. 古城：古文明故地上没能活到今天的城市 ----------
        const hasCity = new Set();
        S.forEach((s: any) => { if (s.tier !== 'site')
            hasCity.add(R.regionOf[s.cell]); });
        const presentPops = S.filter((s: any) => s.tier !== 'site').map((s: any) => s.pop).sort((a: any, b: any) => b - a);
        const bigPop = presentPops[Math.floor(presentPops.length * 0.08)] || 50000;
        D.ancient.forEach((a: any, ai: any) => {
            const zone = a.zone.filter((r: any) => {
                const cell = R.center[r];
                return !hasCity.has(r) && R.weight[r] > 0 && stageYear(3, r) < a.fall &&
                    G.Society.settlementClimateAt(h, (cell % h.W) * 2 + 1, Math.floor(cell / h.W) * 2 + 1);
            });
            zone.sort((p: any, q: any) => (R.pot[q] * (1 + R.riverCells[q] * 3)) - (R.pot[p] * (1 + R.riverCells[p] * 3)) || p - q);
            const n = clamp(Math.round(a.zone.length / 7), 2, 5), pick: any = [];
            for (const r of zone) {
                if (pick.length >= n)
                    break;
                if (pick.every((o: any) => h.gdist(R.center[o], R.center[r]) > 3))
                    pick.push(r);
            }
            pick.forEach((r: any, i: any) => {
                const q = hash((ai + 1) * 104729 + i * 31 + (h.seed | 0));
                const lib = a.libObj;
                let nm = '';
                for (const c of (lib.n && lib.n.cities) || [])
                    if (!used.has(c)) {
                        nm = c;
                        break;
                    }
                if (!nm)
                    nm = G.NameGen.make(lib, 'city', used, () => hash(r * 31 + i * 7 + used.size));
                used.add(nm);
                const founded = G.HistoryDate.ceil(clamp(stageYear(3, r) + 40 + 200 * q, stageYear(2, r), a.fall - 200));
                // 短年表可能尚未走到古城兴废。保留命名随机流，但不虚构废墟或提前建城。
                if (!(founded >= 0 && founded < a.fall && founded + 300 <= E - 300 && a.fall <= E - 300)) return;
                const cause = R.arid[r] + R.semiArid[r] * 0.6 > 0.4 ? 'sand' : R.river[r] >= 3 && q < 0.6 ? 'river' : q < 0.75 ? 'war' : 'abandon';
                const ruined = G.HistoryDate.ceil(clamp(a.fall + (cause === 'war' ? 0 : 60 + 380 * hash(r * 13 + i)), founded + 300, E - 300));
                const y0 = (R.center[r] / h.W) | 0, x0 = R.center[r] - y0 * h.W;
                cities.push({ k: -1, r, name: nm, x: (x0 + 0.5) * 2, y: (y0 + 0.5) * 2, final: 0, peak: Math.round(bigPop * (0.25 + 0.6 * q) / 10) * 10, founded, ruined, cause, type: 'ancient', tier: 'city', role: 'lost', fort: false, lost: true, ancient: ai });
            });
        });
        // ---------- 3. 人口曲线 ----------
        const holy = new Map();
        D.relOrigin.forEach((o: any, f: any) => { if (o)
            holy.set(o, D.relFounded[f]); });
        const nC = cities.length, pop = new Float32Array(nC * nT);
        const rawAt = (c: any, y: any) => {
            if (y < c.founded)
                return 0;
            const r = c.r;
            if (!r)
                return 0.0001;
            let m = Math.max(0.004, sizeAt(r, y));
            m *= Math.min(1, 0.3 + 0.7 * (y - c.founded) / 180); // 建城之初的成长
            const ae = D.ancientOf[r] >= 0 ? D.ancientEnd[r] : -1;
            if (ae > 0) {
                if (y < ae)
                    m *= 1.5;
                else
                    m *= 0.45 + 0.55 * clamp((y - ae) / 700, 0, 1);
            } // 古文明的盛世与覆灭
            if (holy.has(r) && y >= holy.get(r))
                m *= 1.2; // 宗教圣城
            if (market && !S[c.k]?.treeCity && S[c.k]?.creation == null) m *= market(r, stageAt(r, y));
            return m;
        };
        const fillCityPop = (pop: any, nT: any, T: any) => cities.forEach((c: any, i: any) => {
            if (!c.lost) {
                const end = rawAt(c, E) || 1e-6;
                for (let j = 0; j < nT; j++)
                    pop[i * nT + j] = Math.round(c.final * rawAt(c, T(j)) / end);
                pop[i * nT + nT - 1] = c.final;
                return;
            }
            // 古城：盛于古文明，衰于其覆灭，废弃后归零
            let mx = 0;
            const raw = new Float64Array(nT);
            for (let j = 0; j < nT; j++) {
                const y = T(j);
                raw[j] = y < c.founded || y >= c.ruined ? 0 : rawAt(c, y) * (y > D.ancient[c.ancient].fall ? Math.max(0.15, 1 - (y - D.ancient[c.ancient].fall) / Math.max(60, c.ruined - D.ancient[c.ancient].fall)) : 1);
                if (raw[j] > mx)
                    mx = raw[j];
            }
            for (let j = 0; j < nT; j++)
                pop[i * nT + j] = mx ? Math.round(c.peak * raw[j] / mx) : 0;
        });
        fillCityPop(pop, nT, T);
        const nTf = Math.ceil(E / FSTEP) + 1, Tf = (j: number) => Math.min(E, j * FSTEP), popF = new Float32Array(nC * nTf);
        fillCityPop(popF, nTf, Tf);
        cities.forEach((c: any, i: any) => { let mx = 0, my = 0; for (let j = 0; j < nT; j++)
            if (pop[i * nT + j] > mx) {
                mx = pop[i * nT + j];
                my = T(j);
            } c.peakPop = Math.round(mx); c.peakYear = my; });
        // ---------- 3b. 各区块的总人口曲线（城乡合计）：随发展阶段增长，古文明覆灭留下低谷；终点严格等于现在的人口 ----------
        const regionPop = new Float32Array((nR + 1) * nT), regionPopF = new Float32Array((nR + 1) * nTf);
        {
            const popTotal = h.popTotal || 0;
            const denAt = (r: any, y: any) => {
                const s = stageAt(r, y);
                let d;
                if (s >= 8)
                    d = RF[8];
                else {
                    const a = s ? stageYear(s, r) : 0, b = stageYear(s + 1, r);
                    if (!(b < INF))
                        d = RF[s] * (1 + 0.25 * clamp((y - a) / 1000, 0, 1));
                    else {
                        const f = clamp((y - a) / Math.max(1, b - a), 0, 1);
                        d = RF[s] * Math.pow(RF[s + 1] / RF[s], f);
                    }
                }
                d *= 0.4 + 0.6 * y / Math.max(1, E); // 农具与技术的缓慢进步
                const ae = D.ancientOf[r] >= 0 ? D.ancientEnd[r] : -1;
                if (ae > 0) {
                    if (y < ae)
                        d *= 1.25;
                    else
                        d *= 0.6 + 0.4 * clamp((y - ae) / 600, 0, 1);
                }
                return d;
            };
            for (let r = 1; r <= nR; r++) {
                const now = R.weight[r] * popTotal;
                if (!(now > 0))
                    continue;
                const dE = denAt(r, E) || 1e-9;
                for (let j = 0; j < nT; j++)
                    regionPop[r * nT + j] = now * denAt(r, T(j)) / dE;
                regionPop[r * nT + nT - 1] = now;
                for (let j = 0; j < nTf; j++)
                    regionPopF[r * nTf + j] = now * denAt(r, Tf(j)) / dE;
                regionPopF[r * nTf + nTf - 1] = now;
            }
        }
        // ---------- 4. 道路年代 ----------
        // 干道（王道、驿道）王国时代就修，最早连起各大城；支线随王国、帝国的设治铺开；乡道随城镇建立陆续出现
        const REQ: any = { trunk: 4, regional: 4, local: 3 }, LAG: any = { trunk: [20, 110], regional: [40, 200], local: [50, 280] };
        const roads = (h.roads || []).map((rd: any, k: any) => {
            const q = hash(k * 2741 + (h.seed | 0)), q2 = hash(k * 7919 + 13 + (h.seed | 0));
            const fa = rd.sa >= 0 ? cities[rd.sa].founded : 0, fb = rd.sb >= 0 ? cities[rd.sb].founded : 0, lo = Math.max(fa, fb);
            const ra = rd.a >= 0 ? R.regionOf[rd.a] : 0, rb = rd.b >= 0 ? R.regionOf[rd.b] : 0, need = REQ[rd.imp] || 4, lag = LAG[rd.imp] || LAG.regional;
            let sy = Math.max(ra ? stageYear(need, ra) : 0, rb ? stageYear(need, rb) : 0);
            if (!(sy < INF))
                sy = Math.max(ra ? stageYear(3, ra) : 0, rb ? stageYear(3, rb) : 0);
            let y = Math.max(lo, sy < INF ? sy : lo + 150) + lag[0] + (lag[1] - lag[0]) * q;
            if (y > E - 20)
                y = lo >= E - 60 ? lo + (E - 10 - lo) * (0.3 + 0.5 * q2) : lo + 30 + (E - 25 - lo - 30) * (0.15 + 0.85 * q2); // 推算晚于现在：摊到建城与现在之间，不挤在最后
            return roadRecord(rd, k, G.HistoryDate.ceil(Math.max(lo, Math.min(y, E - 5))));
        }).filter((r: any) => r.lines.length && r.year <= E && (r.sa < 0 || cityExists(cities[r.sa], r.year))
            && (r.sb < 0 || cityExists(cities[r.sb], r.year))).sort((a: any, b: any) => a.year - b.year);
        const lanes = shipping(h, D, cities, R, null, opt.geo, opt.yearDays);
        // ---------- 5. 编年史 ----------
        const real = cities.map((c: any, i: any) => [c, i]).filter(([c]: any) => !c.fort);
        // 最古老的城市
        {
            const old = real.filter(([c]: any) => !c.lost).sort((a: any, b: any) => a[0].founded - b[0].founded)[0];
            if (old)
                ev(old[0].founded, 'found', `${reference(old[1])}建城，为世上延续至今最古老的城市`, old[0].r, { city: old[1] });
        }
        // 今天最大的二十座城市的建城
        real.filter(([c]: any) => !c.lost).sort((a: any, b: any) => b[0].final - a[0].final).slice(0, 20).forEach(([c, i]: any) => { if (events.some((e: any) => e.city === i))
            return; ev(c.founded, 'found', `${reference(i)}建城`, c.r, { city: i }); });
        // 古城的兴与废
        real.filter(([c]: any) => c.lost).forEach(([c, i]: any) => { ev(c.founded, 'found', `${reference(i)}建城（${D.ancient[c.ancient].name}）`, c.r, { city: i }); ev(c.ruined, 'ruin', `${reference(i)}${CAUSE[c.cause]}，遂成废墟`, c.r, { city: i }); });
        // 现在的等级门槛（用于按人口推算各年代的城市等级）
        const tierMin = (t: any) => { let m = Infinity; S.forEach((s: any) => { if (s.tier === t && s.pop < m)
            m = s.pop; }); return m < Infinity ? m : null; };
        return {
            cities: cities.map((c: any) => ({ name: c.name, x: c.x, y: c.y, r: c.r, founded: c.founded, ruined: c.ruined, cause: c.cause ? CAUSE[c.cause] : null, type: c.type, tier: c.tier, ...(S[c.k]?.treeCity && {treeCity:true}), fort: c.fort, lost: c.lost, ancient: c.lost ? c.ancient : -1, idx: c.k, peakPop: c.peakPop, peakYear: c.peakYear, final: c.final })),
            pop, popStep: STEP, popN: nT, E, roads, lanes, regionPop, popF, popStepF: FSTEP, popNF: nTf, regionPopF, plagues: [], events,
            tiers: { metropolis: tierMin('metropolis'), city: tierMin('city') }
        };
    }
    // 先结算峰值，供奇观选址、教会和时间线共享。打开地图时不再改写城市。
    function settlePeaks({ cities, popF, popNF, popStepF, E }: any) {
        cities.forEach((c: any, i: any) => {
            c.peakPop = 0;
            c.peakYear = c.founded;
            for (let j = 0; j < popNF; j++) {
                const year = Math.min(E, j * popStepF), v = popF[i * popNF + j];
                if (v > c.peakPop && cityExists(c, year)) {
                    c.peakPop = v;
                    c.peakYear = year;
                }
            }
        });
    }
    // 以最终人口账本的十年采样为准。最后一个区间可能不足十年。
    function milestones(C: any) {
        const { cities, popF: pop, popNF: n, popStepF: step, E } = C;
        const out: any = [], marks: any = [[1e5, '十万'], [5e5, '五十万'], [1e6, '百万']];
        let lead = -1, leadSince = 0, next = 0;
        for (let j = 0; j < n; j++) {
            const y = Math.min(E, j * step), from = j ? (j - 1) * step : y;
            let best = -1, max = 0;
            for (let i = 0; i < cities.length; i++) {
                const c = cities[i], v = pop[i * n + j];
                if (v <= 0 || !cityExists(c, y))
                    continue;
                if (!c.fort && (v > max || (v === max && i === lead))) {
                    max = v;
                    best = i;
                }
            }
            // 在本段内比较所有达到门槛的城市。期末最大的一座可能更晚才越线。
            const crossing = (a: any, b: any) => a >= 0 ? from : from + (y - from) * (-a / (b - a));
            while (next < marks.length && max >= marks[next][0]) {
                const [target, label] = marks[next++];
                let first = -1, at = Infinity;
                for (let i = 0; i < cities.length; i++) {
                    const c = cities[i], k = i * n + j;
                    if (c.fort || pop[k] < target || !cityExists(c, y))
                        continue;
                    const t = Math.max(c.founded, j ? crossing(pop[k - 1] - target, pop[k] - target) : y);
                    if (t < at) {
                        first = i;
                        at = t;
                    }
                }
                out.push({ year: G.HistoryDate.ceil(at), kind: 'milestone', text: `${reference(first)}人口达到${label}，是世上第一座这样的城市`, r: cities[first].r, city: first });
            }
            if (max <= 2e4) {
                lead = -1;
                continue;
            }
            if (best === lead)
                continue;
            // 仅记长期居首后的更替。新城要越过同期所有竞争者，不能只和上届首城比。
            if (lead >= 0 && y - leadSince >= 150) {
                const c = cities[best], before = pop[best * n + j - 1];
                let at = Math.max(c.founded, crossing(before - 2e4, max - 2e4));
                for (let i = 0; i < cities.length; i++) {
                    const rival = cities[i], k = i * n + j;
                    if (rival.fort || !cityExists(rival, from) || pop[k - 1] <= before)
                        continue;
                    const caught = pop[k] <= max ? crossing(before - pop[k - 1], max - pop[k]) : y;
                    at = Math.max(at, Math.min(caught, rival.ruined ?? y));
                }
                const year = G.HistoryDate.ceil(at);
                const count = before + (max - before) * (year - from) / (y - from);
                out.push({ year, kind: 'leader', text: `${reference(best)}成为世界第一大城（约 ${fmtPop(count)} 人）`, r: c.r, city: best });
            }
            lead = best;
            leadSince = y;
        }
        return out.sort((a: any, b: any) => a.year - b.year);
    }
    G.HistoryCities = { outbreak, cityExists, roadRecord, reference, resolveEvent, run, settlePeaks, milestones, shipping, riverOpening };
})(typeof self !== 'undefined' ? self : this);
