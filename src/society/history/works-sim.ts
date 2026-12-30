/* 重大工程历史因果核（嵌入 polity.js 主循环，HISTORY_V >= 4 生效）
 * 设计要点：
 *   1. 在列国推演主循环内只操作轻量区块/区块边数组（耗时 < 历史推演 1%），绝不做全图栅格寻路；
 *   2. 真实反哺 5 项历史核心数值：
 *        - carryK[r]       ：区块人口承载上限倍率（上限 1.45）
 *        - floodMit[r]     ：洪涝灾损减免（上限 0.65），失修遇大水可触发决堤反噬
 *        - droughtMit[r]   ：干旱灾损减免（上限 0.65）
 *        - edgeSpeed[eid]  ：区块边通行加速（下限 0.35，接入 administration.landDays 扩展帝国治理半径）
 *        - borderDef[eid]  ：长城/烽燧防线对游牧越境劫掠的抵抗（上限 0.55）
 *        - coastDef[r]     ：海防线抗跨海劫掠（上限 0.55）
 *        - laborUnrest[r]  ：开工期征发民怨（接入 unrestStep 赋役项，克制点缀但强修叠荒年可真爆起义）
 *   3. 终局将骨架与日志交给 works-geo.js 一次性细化为全分辨率精美矢量。 */
(function (G: any) {
    'use strict';

    const SCALE_MUL: Record<string, number> = { off: 0, modest: 0.62, normal: 1.0, grand: 1.48 };
    const LABOR_COST: Record<string, number> = { small: 0.03, medium: 0.06, large: 0.11, huge: 0.17 };

    function mulberry32(a: number) {
        return function () {
            a |= 0; a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function createNoop(nR: number, nE: number) {
        const onesR = new Float32Array(nR + 1).fill(1);
        const zerosR = new Float32Array(nR + 1);
        const onesE = new Float32Array(nE).fill(1);
        const zerosE = new Float32Array(nE);
        return {
            enabled: false, terraceK: zerosR, irrigationK: zerosR,
            carryK: onesR, floodMit: zerosR, droughtMit: zerosR,
            edgeSpeed: onesE, borderDef: zerosE, coastDef: zerosR, laborUnrest: zerosR,
            onDisaster() {},
            onSack() {},
            step() {},
            disasterFactor() { return 1; },
            protection() { return undefined; },
            borderResist() { return 0; },
            exportRaw() { return []; }
        };
    }

    // 在工程所在区块中挑选真实工址。终局治所、国内道路和农田共享工址附近的效应。
    function shapeLand(h: any, R: any, works: any) {
        const towns = new Float32Array(h.N), access = new Float32Array(h.N);
        const agriculture = h.pot.slice();
        for (const spring of h.oasisSites || []) {
            agriculture[spring.cell] = Math.max(agriculture[spring.cell], .38);
        }
        const cells = new Map(), road = new Uint8Array(h.N);
        for (const work of works) for (const seg of work.segs)
            for (const r of seg.regions) if (!cells.has(r)) cells.set(r, []);
        for (let i = 0; i < h.N; i++) {
            if (h.domain[i]) cells.get(R.regionOf[i])?.push(i);
        }
        for (const line of h.roads) for (const i of line.cells || []) road[i] = 1;
        const populated = new Set(h.settlements.map((s: {cell:number}) => s.cell));
        function fit(proto: string, i: number) {
            const slope = Math.min(1, h.slopeN[i] / .09);
            const river = Math.min(1, h.order[i] / 3);
            const plain = 1 - slope, fertile = h.pot[i];
            switch (proto) {
                case 'work-terraces': return Math.max(0, 1 - Math.abs(h.slopeN[i] - .065) / .065) * (.4 + fertile);
                case 'work-irrigation': return river * (.4 + plain);
                case 'work-qanat': return (.3 + h.aridity[i] / 255) * (1 - Math.min(1, Math.abs(slope - .4)));
                case 'work-tuntian': return fertile * (.6 + road[i]);
                case 'work-marsh-drain': return plain * (h.excessWater[i] / 255 + river);
                case 'work-polder':
                case 'work-seawall': return h.oceanCoast[i] ? plain / (1 + h.eN[i] * 10) : 0;
                case 'work-levee': return river * (.5 + plain);
                case 'work-dam': return river * (.4 + slope);
                case 'work-bridge': return road[i] * river;
                case 'work-tunnel': return road[i] * slope;
                default: return 0;
            }
        }
        for (const work of works) {
            const proto = G.DataWorks.BY_ID[work.proto];
            for (const seg of work.segs) {
                const k = G.DataWorks.strength(seg.state);
                const ef = G.DataWorks.baseEffect(proto, seg);
                const anchored = h.geoV >= 2 && Number.isInteger(seg.geoCell);
                if (anchored) {
                    const row = Math.floor(seg.geoCell / (2 * h.W));
                    seg.siteCell = Math.floor(row / 2) * h.W + Math.floor((seg.geoCell % (2 * h.W)) / 2);
                }
                let best = 0;
                for (const r of seg.regions) for (const i of cells.get(r)) {
                    const quality = anchored && i === seg.siteCell ? 1 : fit(work.proto, i);
                    const score = quality * (populated.has(i) ? .65 : 1) * (road[i] ? 1.15 : 1);
                    if (!anchored && score > best) { best = score; seg.siteCell = i; }
                    if (!k) continue;
                    const route = proto.cat === 'transport' || proto.style === 'canal';
                    const coast = work.proto === 'work-coast-defense' && h.oceanCoast[i];
                    const corridor = coast || (route || proto.cat === 'defense') && road[i];
                    const served = Math.min(1, Math.max(quality, corridor ? .85 : 0)) * k;
                    if (!served) continue;
                    access[i] = Math.max(access[i], served);
                    const level = 1 - Math.min(1, h.slopeN[i] / .09);
                    towns[i] = Math.max(towns[i], .24 * served * level);
                    if (proto.geom === 'area' || work.proto === 'work-levee' || work.proto === 'work-dam') {
                        const potential = Math.min(1, h.pot[i] + (1 - h.pot[i]) * served * ef.carry);
                        agriculture[i] = Math.max(agriculture[i], potential);
                    }
                }
            }
        }
        return { towns, access, agriculture };
    }

    // 在历史开始前只索引一次。工址保留全分辨率格号，落图不再从区块中心猜测。
    function workSites(geo: GeoWorldData, R: GeoRegions, terrain: Pick<GeoInput, 'P' | 'Hy'>) {
        const { W, H, cW, cH } = geo.identity;
        const region = (cell: number) => R.regionOf[Math.floor(cell / W / 2) * (W / 2) + Math.floor((cell % W) / 2)];
        const { springs, rivers, surface, canals } = geo;
        const qanat = new Map<number, number>(), levee = new Map<number, number>(), seawall = new Map<number, number>();
        const strength = new Float32Array(R.nR + 1);
        for (let k = 0; k < springs.count; k++) {
            const cell = springs.cell[k], r = region(cell);
            if (r && springs.kind[k] === 2 && springs.flow[k] > strength[r]) {
                qanat.set(r, cell);
                strength[r] = springs.flow[k];
            }
        }
        strength.fill(0);
        const channels = terrain.Hy.rivers;
        const river = new Map<number, number>(), discharge = new Float32Array(R.nR + 1);
        if (channels) for (let k = 0; k < rivers.count; k++) {
            for (let i = channels.offs[k]; i < channels.offs[k+1]; i++) {
                const cell = channels.cells[i], r = region(cell);
                const q = channels.pts[7*i+2];
                if (!r || !(terrain.P.elev[cell] > 0) || terrain.Hy.lake?.[cell]) continue;
                if (q > discharge[r]) {
                    river.set(r, cell);
                    discharge[r] = q;
                }
                if (rivers.regime[k] === 3 && q > strength[r]) {
                    levee.set(r, cell);
                    strength[r] = q;
                }
            }
        }
        // 同一工程段可以跨区，不能把另一条流域的干流当成同一条渠或河堤。
        function sameBasin(sites: Map<number, number>, a: number, b: number) {
            const x = sites.get(a), y = sites.get(b);
            if (x === undefined || y === undefined) return false;
            const basin = terrain.Hy.basinId;
            return !basin?.[x] || !basin[y] || basin[x] === basin[y];
        }
        strength.fill(0);
        const marine = surface.marineClass;
        for (let cell = 0; cell < marine.length; cell++) {
            const z = terrain.P.elev[cell];
            if (z <= 0 || z >= 25 || terrain.Hy.lake?.[cell]) continue;
            const x = cell % W, y = Math.floor(cell / W);
            if (!marine[y*W + (x+W-1)%W] && !marine[y*W + (x+1)%W] && !marine[cell-W] && !marine[cell+W]) continue;
            const r = region(cell), j = Math.floor(y*cH/H)*cW + Math.floor(x*cW/W);
            const surge = Math.max(geo.coarse.hazard.cyclone[j], geo.coarse.hazard.tsunami?.[j] ?? 0) * (1 - z / 25);
            if (r && surge > strength[r]) {
                seawall.set(r, cell);
                strength[r] = surge;
            }
        }
        const cuts = [];
        for (let k = 0; k < canals.count; k++) {
            const a = canals.fromCell[k], b = canals.toCell[k];
            const dx = (b%W - a%W + W*1.5) % W - W/2, dy = Math.floor(b/W) - Math.floor(a/W);
            const count = Math.max(Math.abs(dx), Math.abs(dy)), regs = new Set<number>();
            const inset = canals.kind[k] === 0 ? 1 : 0;
            const ax = a % W, ay = Math.floor(a / W);
            for (let i = inset; i <= count - inset; i++) {
                const t = count > 0 ? i / count : 0;
                const rawX = ax + Math.round(dx * t);
                const x = ((rawX % W) + W) % W;
                const y = Math.max(0, Math.min(H - 1, ay + Math.round(dy * t)));
                regs.add(region(y * W + x));
            }
            if (!regs.size || regs.has(0) || !regs.has(region(canals.saddleCell[k]))) continue;
            const gain = Math.log1p(canals.savedKm[k]/Math.max(1,canals.cutKm[k])) / (1 + canals.earthworkClass[k]);
            cuts.push({ canalId: k, regs: [...regs], kind: canals.kind[k], gain });
        }
        cuts.sort((a, b) => b.gain - a.gain);
        return { qanat, river, levee, seawall, cuts, sameBasin };
    }

    function create(ctx: any) {
        const { h, R, D, P, opt } = ctx;
        const nR = R.nR, nE = R.edges.length;
        const scaleKey = (opt && opt.workScale) || 'normal';
        const scaleMul = SCALE_MUL[scaleKey] !== undefined ? SCALE_MUL[scaleKey] : 1.0;
        const active = !!(G.DataWorks && (h.histV | 0) >= 4 && scaleMul > 0);
        if (!active) return createNoop(nR, nE);

        const PROTOS = G.DataWorks.PROTOS, BY_ID = G.DataWorks.BY_ID;
        const geo: GeoWorldData | null = opt?.geo?.geoV >= 2 ? opt.geo : null;
        const sites = geo && workSites(geo, R, opt.fullTerrain);
        const usedCuts = new Set<number>();
        const rnd = mulberry32(((h.seed | 0) ^ 0x574f524b) + 16601);
        const survival: Record<string, number> = { low: 1.38, normal: 1.0, high: 0.58 };
        const survMul = survival[opt?.wonderSurvival] ?? 1;

        // 实时数值数组
        const carryK = new Float32Array(nR + 1).fill(1);
        // 在同一区块，续筑渠段、扩建同一灌区只计算效果最强的一段。
        const farms = new Map<number, Map<string, number>>();
        const beforeFarm = new Float32Array(nR + 1);
        function farmNames() {
            const names: Record<number,string[]> = {};
            for (const [r, local] of farms) names[r] = Array.from(local.keys(), key => BY_ID[key].name);
            return names;
        }
        const floodMit = new Float32Array(nR + 1);
        const droughtMit = new Float32Array(nR + 1);
        const edgeSpeed = new Float32Array(nE).fill(1);
        const borderDef = new Float32Array(nE);
        const coastDef = new Float32Array(nR + 1);
        const laborUnrest = new Float32Array(nR + 1);
        const terraceK = new Float32Array(geo ? nR + 1 : 0), irrigationK = new Float32Array(geo ? nR + 1 : 0);
        const surgeMit = new Float32Array(geo ? nR + 1 : 0);

        // 历史态势追踪：游牧长期对峙年数、近期洪涝/干旱年、海岸遭劫次数
        const nomadFace = new Float32Array(nE);
        const lastFlood = new Float32Array(nR + 1).fill(-1e6);
        const lastDrought = new Float32Array(nR + 1).fill(-1e6);
        const coastRaids = new Uint8Array(nR + 1);
        const protoCount = Object.create(null);

        // 区块流域简易标识（借用相邻高流或局部高程连通）
        const basinOf = new Int32Array(nR + 1);
        {
            // 按区域连通及主要干流近似分流域，保证运河跨不同流域或跨大山脊
            for (let r = 1; r <= nR; r++) {
                basinOf[r] = R.basin ? R.basin[r] : (Math.floor((R.cx[r] || 0) / 140) * 31 + Math.floor((R.cy[r] || 0) / 140));
            }
        }

        const works: any = []; // 正在推演的工程集合
        let nextSeq = 1, nextSegment = 1;

        const worldScale = Math.max(0.55, Math.min(1.6, nR / 1500));
        const maxLineWorks = Math.max(6, Math.round(16 * worldScale * scaleMul));
        const maxAreaWorks = Math.max(4, Math.round(12 * worldScale * scaleMul));
        const maxPointWorks = Math.max(4, Math.round(9 * worldScale * scaleMul));
        let nLine = 0, nArea = 0, nPoint = 0;

        // 工具：查找两区块之间的非海边
        const edgeBetween = (a: number, b: number) => {
            for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                if (R.nbr[k] === b && !R.edges[R.eid[k]].sea) return R.eid[k];
            }
            return -1;
        };

        // R.regionOf 是历史半分辨率栅格。比较真实格边端点，而不是把区块中心连线当成边界。
        const W = h.W, H = h.H, radius = h.R || 6371;
        const pairStride = Math.max(65536, nR + 1);
        const pairKey = (a: number, b: number) => Math.min(a, b) * pairStride + Math.max(a, b);
        let gridBorders: any = null;
        const endsCache = new WeakMap();
        const vertexCache = new WeakMap();
        function borderOf(a: number, b: number) {
            if (!gridBorders) {
                gridBorders = new Map();
                const cells = R.regionOf;
                if (cells && W && H) {
                    const add = (p: number, q: number, u: number, v: number) => {
                        const a = cells[p], b = cells[q];
                        if (a === b || (!a && h.land?.[p]) || (!b && h.land?.[q])) return;
                        const key = pairKey(a, b);
                        let line = gridBorders.get(key);
                        if (!line) gridBorders.set(key, line = []);
                        line.push(u, v);
                    };
                    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                        const k = y * W + x, nx = (x + 1) % W;
                        add(k, y * W + nx, y * W + nx, (y + 1) * W + nx);
                        if (y + 1 < H) add(k, k + W, (y + 1) * W + x, (y + 1) * W + nx);
                    }
                }
            }
            return gridBorders.get(pairKey(a, b)) || [];
        }
        function vertices(pair: any) {
            let result = vertexCache.get(pair);
            if (!result) {
                result = new Set(borderOf(pair[0], pair[1]));
                vertexCache.set(pair, result);
            }
            return result;
        }
        function frontierEnds(pairs: any) {
            let end = endsCache.get(pairs);
            if (end) return end;
            const count = new Map();
            for (const pair of pairs) for (const v of borderOf(pair[0], pair[1]))
                count.set(v, (count.get(v) || 0) + 1);
            end = [...count].filter(([, degree]) => degree === 1).map(([v]) => v);
            endsCache.set(pairs, end);
            return end;
        }
        function frontierDistance(a: number, b: number) {
            const ay = (0.5 - Math.floor(a / W) / H) * Math.PI, by = (0.5 - Math.floor(b / W) / H) * Math.PI;
            const dx = (b % W) - (a % W), wrapD = dx - Math.round(dx / W) * W;
            const s = Math.sin((by - ay) / 2) ** 2 + Math.cos(ay) * Math.cos(by) * Math.sin(wrapD * Math.PI / W) ** 2;
            return 2 * radius * Math.asin(Math.sqrt(Math.max(0, Math.min(1, s))));
        }
        const sharesBank = (a: any, b: any) => a[0] === b[0] || a[1] === b[1];
        function connectedFrontier(a: any, b: any) {
            if (!a?.length || !b?.length || !a.some((p: any) => b.some((q: any) => sharesBank(p, q)))) return false;
            for (const v of frontierEnds(a)) for (const u of frontierEnds(b)) {
                if (frontierDistance(v, u) > 120) continue;
                if (a.some((p: any) => vertices(p).has(v) && b.some((q: any) => sharesBank(p, q) && vertices(q).has(u)))) return true;
            }
            return false;
        }
        function frontierChain(candidates: any, maxEdges: number) {
            const indexed = candidates.map((pair: any) => ({ pair, vs: vertices(pair) })).filter((x: any) => x.vs.size);
            const byVertex = new Map();
            for (const c of indexed) for (const v of c.vs) {
                let list = byVertex.get(v);
                if (!list) byVertex.set(v, list = []);
                list.push(c);
            }
            const exhausted = new Set();
            for (const start of indexed) {
                if (exhausted.has(start)) continue;
                const picked = [start.pair];
                exhausted.add(start);
                while (picked.length < maxEdges) {
                    let next = null;
                    for (const v of frontierEnds(picked.slice())) {
                        const q = byVertex.get(v).find((c: any) => !exhausted.has(c) &&
                            picked.some(p => sharesBank(p, c.pair) && vertices(p).has(v)));
                        if (q) { next = q; break; }
                    }
                    if (!next) break;
                    exhausted.add(next);
                    picked.push(next.pair);
                }
                if (picked.length >= 2) return picked;
            }
            return null;
        }
        const sharedEdges = (edges: any, other: any) => edges.reduce((n: any, e: any) => n + Number(other.includes(e)), 0);
        function extensionSide(w: any, p: number, plan: any, defense: boolean) {
            const compatible = (s: any) => {
                const from = P[s.builderP], to = P[p];
                return from && ((from.lin != null && from.lin === to.lin) || (from.civ != null && from.civ === to.civ));
            };
            if (plan.edges.length && w.segs.some((s: any) => sharedEdges(plan.edges, s.edges) >= plan.edges.length / 2)) return 0;
            const first = w.segs[0], last = w.segs.at(-1);
            if (defense) {
                if (compatible(last) && connectedFrontier(plan.frontierPairs, last.frontierPairs)) return 1;
                if (compatible(first) && connectedFrontier(plan.frontierPairs, first.frontierPairs)) return -1;
            } else {
                if (compatible(last) && plan.regs[0] === last.regions.at(-1)) return 1;
                if (compatible(first) && plan.regs.at(-1) === first.regions[0]) return -1;
            }
            return 0;
        }
        function upgradeBeacons(wall: any, seg: any, year: number) {
            for (const w of works) {
                if (w.proto !== 'work-beacon-line') continue;
                for (const s of w.segs) {
                    if (s.supersededBy != null || !s.edges.length || sharedEdges(s.edges, seg.edges) / s.edges.length < 0.30) continue;
                    s.supersededBy = wall.seq;
                    s.log.push([year, 'superseded', '改筑砖石长城，旧烽燧并入新墙']);
                }
            }
        }

        // 工具：单国当前在建工程数
        const activeBuildOf = (p: number) => {
            let n = 0;
            for (const w of works) {
                for (const s of w.segs) {
                    if (s.builderP === p && s.state === 'build') n++;
                }
            }
            return n;
        };

        // 每个区块、每类设施只取最有效的工程段。相邻续修段不能重复抵扣同一片田地。
        type Shield = { flood: number; drought: number; surge: number };
        const shields = new Map<number, Map<string, Shield>>();
        function served(proto: string, r: number) {
            if (!sites) return true;
            if (proto === 'work-seawall') return sites.seawall.has(r);
            if (proto === 'work-levee') return sites.levee.has(r);
            if (proto === 'work-irrigation' || proto === 'work-dam') return sites.river.has(r);
            return true;
        }
        function protect(r: number, proto: string, flood: number, drought: number) {
            if (!flood && !drought) return;
            let local = shields.get(r);
            if (!local) shields.set(r, local = new Map());
            const prev = local.get(proto);
            const sea = proto === 'work-seawall';
            local.set(proto, {
                flood: sea ? 0 : Math.max(prev?.flood ?? 0, flood),
                drought: Math.max(prev?.drought ?? 0, drought),
                surge: sea ? Math.max(prev?.surge ?? 0, flood) : 0
            });
        }
        function protection(r: number, kind: string) {
            const reduction = 1 - disasterFactor(r, kind);
            const local = shields.get(r);
            if (!local || !(reduction > 0)) return;
            const key = kind === 'flood' ? 'flood' : kind === 'drought' ? 'drought' : 'surge';
            const protos: string[] = [];
            for (const [proto, effect] of local) if (effect[key] > 0) protos.push(proto);
            return { r, reduction, protos };
        }

        function recomputeEffects() {
            carryK.fill(1);
            beforeFarm.fill(0);
            farms.clear();
            floodMit.fill(0);
            droughtMit.fill(0);
            edgeSpeed.fill(1);
            borderDef.fill(0);
            coastDef.fill(0);
            laborUnrest.fill(0);
            terraceK.fill(0);
            irrigationK.fill(0);
            surgeMit.fill(0);
            shields.clear();
            opt.magic?.barrier.fill(0);

            const wallEdges = new Set();
            for (const w of works) if (w.proto === 'work-great-wall') for (const s of w.segs) {
                if (s.state === 'active' || s.state === 'decay') for (const e of s.edges) wallEdges.add(e);
            }

            for (const w of works) {
                const proto = BY_ID[w.proto];
                if (!proto || !proto.effect) continue;
                for (const seg of w.segs) {
                    const ef = G.DataWorks.baseEffect(proto, seg);
                    if (seg.state === 'build') {
                        // 在建期施加温和的征发民怨（强修大工叠荒年才容易爆起义）
                        const uAdd = (ef.unrestBuild || LABOR_COST[proto.labor] || 0.04) * 0.72;
                        for (const r of seg.regions) {
                            if (r > 0 && r <= nR) laborUnrest[r] = Math.min(0.32, laborUnrest[r] + uAdd);
                        }
                        continue;
                    }
                    const mult = G.DataWorks.strength(seg.state);
                    if (!mult) continue;
                    for (const r of seg.regions) {
                        if (r <= 0 || r > nR || !served(w.proto, r)) continue;
                        if (seg.magic === 'seal') opt.magic.barrier[r] = Math.max(opt.magic.barrier[r], .5 * mult);
                        if (geo && ef.carry > 0 && (proto.cat === 'reclaim' ||
                            (proto.cat === 'water' && proto.id !== 'work-isthmus-canal'))) {
                            let local = farms.get(r);
                            if (!local) farms.set(r, local = new Map());
                            local.set(proto.id, Math.max(local.get(proto.id) ?? 0, ef.carry * mult));
                        } else if (ef.carry > 0) {
                            // 边际收益递减叠加，硬上限 1.45
                            const curGain = carryK[r] - 1;
                            const nextGain = 1 - (1 - curGain) * (1 - ef.carry * mult);
                            carryK[r] = Math.min(1.45, 1 + nextGain);
                        }
                        if (geo && w.proto === 'work-terraces') terraceK[r] = Math.max(terraceK[r], mult);
                        if (geo && (w.proto === 'work-irrigation' || w.proto === 'work-qanat')) irrigationK[r] = Math.max(irrigationK[r], mult);
                        if (geo) protect(r, w.proto, ef.flood * mult, ef.drought * mult);
                        else {
                            if (ef.flood > 0) floodMit[r] = Math.min(0.65, 1 - (1 - floodMit[r]) * (1 - ef.flood * mult));
                            if (ef.drought > 0) droughtMit[r] = Math.min(0.65, 1 - (1 - droughtMit[r]) * (1 - ef.drought * mult));
                        }
                        if (ef.coast > 0) coastDef[r] = Math.min(0.55, 1 - (1 - coastDef[r]) * (1 - ef.coast * mult));
                    }
                    for (const eid of seg.edges) {
                        if (eid < 0 || eid >= nE) continue;
                        if (ef.speed < 1) {
                            const sp = 1 - (1 - ef.speed) * mult;
                            edgeSpeed[eid] = Math.max(0.35, Math.min(edgeSpeed[eid], sp));
                        }
                        if (ef.border > 0 && (w.proto !== 'work-beacon-line' || !wallEdges.has(eid))) {
                            borderDef[eid] = Math.min(0.55, 1 - (1 - borderDef[eid]) * (1 - ef.border * mult));
                        }
                    }
                }
            }
            for (const [r, local] of farms) {
                beforeFarm[r] = carryK[r];
                for (const boost of local.values()) carryK[r] = Math.min(1.45, 2 - (2 - carryK[r]) * (1 - boost));
            }
            for (const [r, local] of shields) for (const effect of local.values()) {
                floodMit[r] = Math.min(.65, 1 - (1 - floodMit[r]) * (1 - effect.flood));
                droughtMit[r] = Math.min(.65, 1 - (1 - droughtMit[r]) * (1 - effect.drought));
                surgeMit[r] = Math.max(surgeMit[r], effect.surge);
            }
        }

        // 记录区块内发生的灾害，作为水利立项依据与决堤检验
        function onDisaster(fact: DisasterFact | Pick<DisasterFact, 'occurredAt' | 'dk' | 'affectedRegions'>,
            evFn: (year: number, kind: string, details: object) => void,
            shockFn: (r: number, fraction: number, cause: string, year: number, fact?: DisasterFact) => number,
            unrestArr: Float32Array): number {
            const { occurredAt: y, dk: kind, affectedRegions: regions } = fact;
            for (const r of regions) {
                if (kind === 'flood') lastFlood[r] = y;
                if (kind === 'drought') lastDrought[r] = y;
            }
            let dead = 0;
            if (geo) {
                if (!('eventId' in fact)) throw new Error('工程损失必须关联灾害事实');
                const surge = kind === 'cyclone' || kind === 'tsunami';
                if (!surge && kind !== 'flood') return 0;
                const breached = new Set<number>();
                for (const w of works) {
                    if (surge ? w.proto !== 'work-seawall' : w.proto !== 'work-levee' && w.proto !== 'work-dam' && w.proto !== 'work-irrigation') continue;
                    for (const seg of w.segs) {
                        if (seg.state !== 'decay' && seg.state !== 'active') continue;
                        const hit = regions.filter(r => seg.regions.includes(r) && served(w.proto, r));
                        if (!hit.length) continue;
                        const local = (r: number) => fact.regionalSeverity[regions.indexOf(r)];
                        hit.sort((a, b) => local(b) - local(a));
                        const r = hit[0], flood = local(r);
                        const sediment = surge ? 0 : geo.regionSummary?.sedimentRisk[r] ?? 0;
                        const risk = BY_ID[w.proto].effect.breachRisk * flood * (1 + sediment) *
                            (seg.state === 'decay' ? 1.5 : .24) * survMul;
                        if (rnd() >= risk) continue;
                        seg.state = 'breach';
                        seg.eventId = fact.eventId;
                        const message = surge ? '海潮冲决塘堤' : w.proto === 'work-irrigation' ? '洪峰冲毁渠首' : '大水冲决堤防';
                        seg.log.push([y, 'breach', message, fact.eventId]);
                        for (const district of hit) breached.add(district);
                        evFn(y, 'workBreach', { ...fact, p: seg.ownerNow, r, regions: hit, workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
                    }
                }
                // 每段分别记损；同一场洪峰在同一保护区只结算一次决口次生伤亡。
                if (breached.size) {
                    recomputeEffects();
                    for (const district of breached) {
                        const intensity = fact.regionalSeverity[regions.indexOf(district)];
                        dead += shockFn(district, .022 * intensity, 'disaster', y, fact);
                        unrestArr[district] = Math.min(1, unrestArr[district] + .12 * intensity);
                    }
                }
            } else if (kind === 'flood') {
                const regSet = new Set(regions);
                for (const w of works) {
                    const proto = BY_ID[w.proto];
                    if (!proto || !(proto.effect.breachRisk > 0.15)) continue;
                    for (const seg of w.segs) {
                        if (seg.state !== 'decay') continue;
                        if (!seg.regions.some((r: number) => regSet.has(r))) continue;
                        if (rnd() < proto.effect.breachRisk * 0.42 * survMul) {
                            seg.state = 'breach';
                            seg.log.push([y, 'breach', '年久失修，大水至而决口']);
                            // 局部冲击克制：仅 2% 额外冲击与轻度民怨抬升
                            for (const r of seg.regions.slice(0, 3)) {
                                if (shockFn) shockFn(r, 0.022, 'famine', y);
                                if (unrestArr) unrestArr[r] = Math.min(1, unrestArr[r] + 0.12);
                            }
                            if (evFn) evFn(y, 'workBreach', { p: seg.ownerNow, r: seg.regions[0], workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
                        }
                    }
                }
            }
            return dead;
        }

        function onSack(y: number, r: number, evFn: WorkEvent) {
            let damaged = false;
            if (R.coast && R.coast[r]) coastRaids[r] = Math.min(20, coastRaids[r] + 1);
            // 战火可能损毁所在区块的工程
            for (const w of works) {
                const proto = BY_ID[w.proto];
                if (!proto) continue;
                for (const seg of w.segs) {
                    if (seg.state !== 'active' && seg.state !== 'build') continue;
                    if (!seg.regions.includes(r)) continue;
                    if (rnd() < 0.22 * survMul) {
                        const prev = seg.state;
                        damaged = true;
                        seg.state = prev === 'build' ? 'abandoned' : 'decay';
                        seg.log.push([y, seg.state, prev === 'build' ? '兵火骤起，中途停工' : '遭兵燹毁损，失于修葺']);
                        if (evFn && prev === 'active') evFn(y, 'workDecay', { p: seg.ownerNow, r, workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
                    }
                }
            }
            if (geo && damaged) recomputeEffects();
        }

        // 在同一政权内搜一条跨区块短链（最多 maxHops 步），用于大运河/驰道/栈道/铁路
        function findRegionPath(startR: number, goalR: number, owner: any, p: number, maxHops: number, costFn: any) {
            if (startR === goalR) return null;
            const prevR = new Int32Array(nR + 1).fill(-1);
            const prevE = new Int32Array(nR + 1).fill(-1);
            const dist = new Float32Array(nR + 1).fill(1e9);
            const used = new Uint8Array(nR + 1);
            const q = [startR];
            dist[startR] = 0;
            let bestGoal = -1;
            for (let iter = 0; iter < 180 && q.length; iter++) {
                let bi = 0;
                for (let i = 1; i < q.length; i++) if (dist[q[i]] < dist[q[bi]]) bi = i;
                const u = q.splice(bi, 1)[0];
                if (used[u]) continue;
                used[u] = 1;
                if (u === goalR) { bestGoal = u; break; }
                for (let k = R.off[u]; k < R.off[u + 1]; k++) {
                    const v = R.nbr[k], eid = R.eid[k], ed = R.edges[eid];
                    if (ed.sea || used[v]) continue;
                    if (owner[v] !== p) continue;
                    const stepC = costFn(u, v, ed);
                    if (!Number.isFinite(stepC)) continue;
                    const nd = dist[u] + stepC;
                    if (nd < dist[v]) {
                        dist[v] = nd;
                        prevR[v] = u;
                        prevE[v] = eid;
                        q.push(v);
                    }
                }
            }
            if (bestGoal < 0) return null;
            const regs = [], edges = [];
            let cur = goalR;
            while (cur > 0) {
                regs.push(cur);
                if (prevE[cur] >= 0) edges.push(prevE[cur]);
                cur = prevR[cur];
                if (regs.length > maxHops + 2) return null;
            }
            regs.reverse(); edges.reverse();
            return regs.length >= 2 ? { regs, edges } : null;
        }

        // 查找长期定居-游牧对峙边链，构造长城或烽燧线
        function findNomadWallChain(p: number, owner: any, minYears: number, maxEdges: number, occupied: any) {
            const cands = [];
            for (let r = 1; r <= nR; r++) {
                if (owner[r] !== p) continue;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    const eid = R.eid[k], nb = R.nbr[k];
                    if (R.edges[eid].sea) continue;
                    if (nomadFace[eid] >= minYears && owner[nb] !== p && !occupied.has(eid)) {
                        cands.push({ r, nb, eid, yrs: nomadFace[eid] });
                    }
                }
            }
            if (cands.length < 2) return null;
            cands.sort((a, b) => b.yrs - a.yrs);
            const frontierPairs = frontierChain(cands.map(x => [x.r, x.nb, x.eid]), maxEdges);
            if (!frontierPairs) return null;
            return { regs: [...new Set(frontierPairs.map(x => x[0]))], edges: frontierPairs.map(x => x[2]), frontierPairs };
        }

        // 泛洪一片适合做面状工程的本国相邻区块（2–5 块）
        function floodArea(seedR: number, owner: ArrayLike<number>, p: number, maxCount: number, pred: (r: number) => boolean) {
            const out = [seedR], seen = new Set(out);
            for (let i = 0; i < out.length && out.length < maxCount; i++) {
                const u = out[i];
                for (let k = R.off[u]; k < R.off[u + 1] && out.length < maxCount; k++) {
                    const v = R.nbr[k];
                    if (seen.has(v) || R.edges[R.eid[k]].sea || owner[v] !== p) continue;
                    if (!pred(v)) continue;
                    seen.add(v);
                    out.push(v);
                }
            }
            return out;
        }

        // 从本国低海岸向内陆扫描。两端必须是外海，中间必须是连续陆桥。
        function isthmusPlan(owner: ArrayLike<number>, p: number) {
            const { P, Hy } = opt.fullTerrain;
            const { W, H, elev } = P;
            const water = (j: number) => elev[j] <= 0 && !Hy.lake[j];
            const region = (x: number, y: number) => R.regionOf[(y >> 1) * h.W + (x >> 1)];
            const wrapX = (x: number) => ((x % W) + W) % W;
            let best = null, cost = Infinity;
            for (let i = 0; i < h.N; i++) {
                if (!h.oceanCoast[i] || owner[R.regionOf[i]] !== p) continue;
                for (let a = 0; a < 4; a++) {
                    const x = (i % h.W)*2 + (a & 1), y = (Math.floor(i/h.W)*2) + (a >> 1);
                    if (elev[y*W+x] <= 0 || Hy.lake[y*W+x]) continue;
                    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                        const prevY = y - dy, prevX = wrapX(x - dx);
                        if (prevY < 0 || prevY >= H || !water(prevY * W + prevX)) continue;
                        const step = h.cellKm * .5 * (dy ? 1 : h.cosL[y >> 1]);
                        const regs = new Set<number>();
                        let peak = 0;
                        for (let k = 0; k*step <= 260; k++) {
                            const rawX = x + k*dx, xx = wrapX(rawX), yy = y + k*dy;
                            if (yy < 0 || yy >= H) break;
                            const j = yy*W+xx;
                            if (water(j)) {
                                const distance = k * step, score = distance + peak * .65;
                                if (k < 3 || distance < 86 || score >= cost) break;
                                const mx = wrapX(x + (k>>1)*dx), my = y + (k>>1)*dy;
                                if ([1,-1].some(s => { const ny = my + s * dx; if (ny < 0 || ny >= H) return true; const nx = wrapX(mx + s * dy); return elev[ny * W + nx] <= 0; })) break;
                                cost = score;
                                best = { regs: Array.from(regs), edges: [], cut: [x+.5-dx/2,y+.5-dy/2,rawX+.5-dx/2,yy+.5-dy/2] };
                                break;
                            }
                            const r = region(xx, yy);
                            if (Hy.lake[j] || elev[j] > 550 || r && owner[r] !== p) break;
                            if (r) regs.add(r);
                            peak = Math.max(peak, elev[j]);
                        }
                    }
                }
            }
            return best;
        }

        type WorkEvent = (year: number, kind: string, details: object) => void;
        function complete(w: { proto: string; seq: number }, seg: {
            state: string; done: number | null; log: unknown[][]; ownerNow: number;
            regions: number[]; sourceId: string;
        }, year: number, ev: WorkEvent) {
            seg.state = 'active';
            seg.done = year;
            seg.log.push([year, 'active', '工竣启用']);
            ev(year, 'workDone', { p: seg.ownerNow, r: seg.regions[0], workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
        }
        function finish(year: number, owner: ArrayLike<number>, ev: WorkEvent) {
            for (const w of works) for (const seg of w.segs) {
                if (seg.state !== 'build' || owner[seg.regions[0]] !== seg.builderP) continue;
                const ready = Math.max(seg.targetDone, seg.log.at(-1)?.[0] ?? seg.targetDone);
                if (ready <= year) complete(w, seg, ready, ev);
            }
            recomputeEffects();
        }

        // 推演单步（每 20 年调用一次）
        function step(y: number, st: any) {
            const { owner, alivePs, cs, sg, ptype, has, ev, bigCity, popOf, TICK, nomadAt, looseAt } = st;

            // 1. 累计游牧-定居边界对峙年数
            for (let r = 1; r <= nR; r++) {
                const o = owner[r];
                if (o < 0 || !P[o] || ptype[o] === 'pastoral' || nomadAt(P[o], y) || looseAt(P[o], y)) continue;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    const eid = R.eid[k];
                    if (R.edges[eid].sea) continue;
                    const nb = owner[R.nbr[k]];
                    if (nb >= 0 && P[nb] && (ptype[nb] === 'pastoral' || nomadAt(P[nb], y))) {
                        nomadFace[eid] += TICK;
                    } else if (nomadFace[eid] > 0) {
                        nomadFace[eid] = Math.max(0, nomadFace[eid] - TICK * 0.25);
                    }
                }
            }

            // 2. 更新所有已有工程分段的状态机
            for (const w of works) {
                const proto = BY_ID[w.proto];
                if (!proto) continue;
                for (const seg of w.segs) {
                    const bq = P[seg.builderP];
                    const mainR = seg.regions[0] || 0;
                    const curO = mainR > 0 ? owner[mainR] : -1;
                    seg.ownerNow = curO;

                    if (seg.state === 'build') {
                        const stillOwned = curO === seg.builderP && bq && bq.died === null;
                        if (!stillOwned) {
                            // 建造者国亡或失地：若新主同文明且强盛则接手续建，否则烂尾
                            const nq = curO >= 0 ? P[curO] : null;
                            if (nq && nq.died === null && nq.n >= 5 && !looseAt(nq, y) && rnd() < 0.45) {
                                seg.builderP = curO;
                                seg.log.push([y, 'build', '新主接手续建']);
                            } else {
                                seg.state = 'abandoned';
                                seg.done = null;
                                seg.log.push([y, 'abandoned', '国亡地失，工未竟而辍']);
                                continue;
                            }
                        }
                        if (y >= seg.targetDone) complete(w, seg, Math.max(seg.targetDone, seg.log.at(-1)[0]), ev);
                        continue;
                    }

                    if (seg.state === 'active') {
                        const curQ = curO >= 0 ? P[curO] : null;
                        // 长城/烽燧边界远移判定：不再面向游牧或处于腹地累计 >= 200 年
                        if (proto.id === 'work-great-wall' || proto.id === 'work-beacon-line') {
                            const stillFrontier = seg.edges.some((eid: any) => nomadFace[eid] >= 40);
                            if (!stillFrontier) seg.interiorYears = (seg.interiorYears || 0) + TICK;
                            else seg.interiorYears = 0;
                            if (seg.interiorYears >= 200) {
                                seg.state = 'ruin';
                                seg.log.push([y, 'ruin', '疆界外移，边墙沦为腹地，渐次废弃']);
                                ev(y, 'workAbandon', { p: curO, r: mainR, workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
                                continue;
                            }
                        }
                        // 运河/驰道跨越多国分裂则失修
                        if (proto.id === 'work-grand-canal' || proto.id === 'work-imperial-road') {
                            const endR = seg.regions[seg.regions.length - 1];
                            if (owner[mainR] !== owner[endR] && rnd() < 0.35 * survMul) {
                                seg.state = 'decay';
                                seg.log.push([y, 'decay', '沿线分属数国，岁修中断']);
                                continue;
                            }
                        }
                        // 梯田极稳，其余工程随王朝衰弱或无人统治逐步失修
                        if (proto.id !== 'work-terraces') {
                            const weak = !curQ || curQ.died !== null || curQ.coh < 0.38 || looseAt(curQ, y);
                            if (weak && rnd() < 0.14 * survMul) {
                                seg.state = 'decay';
                                seg.log.push([y, 'decay', '国势衰微，岁修废弛']);
                            }
                        }
                    } else if (seg.state === 'decay' || seg.state === 'breach') {
                        const curQ = curO >= 0 ? P[curO] : null;
                        // 盛世强国重修
                        if (curQ && curQ.died === null && !looseAt(curQ, y) && curQ.coh > 0.65 && curQ.n >= 5 && rnd() < 0.24) {
                            seg.state = 'active';
                            seg.log.push([y, 'repair', '朝廷拨帑重修，复归通用']);
                            ev(y, 'workRepair', { p: curO, r: mainR, workSegmentId: seg.sourceId, workId: w.seq, proto: w.proto });
                        } else if (rnd() < 0.16 * survMul) {
                            seg.state = 'ruin';
                            seg.log.push([y, 'ruin', '久废不治，仅存残段遗迹']);
                        }
                    }
                }
            }

            // 3. 新工程立项（每步最多新开 2 项，防止某一年井喷或拖慢）
            let openedThisTick = 0;
            const occupiedWall = new Set(), occupiedBeacon = new Set();
            for (const w of works) {
                const occupied = w.proto === 'work-great-wall' ? occupiedWall : w.proto === 'work-beacon-line' ? occupiedBeacon : null;
                if (occupied) for (const s of w.segs) {
                    if (s.state === 'build' || s.state === 'active' || s.state === 'decay') for (const e of s.edges) occupied.add(e);
                }
            }
            const orderedPs = alivePs.filter((p: any) => {
                const q = P[p];
                return q && q.died === null && !q.rebel && q.n >= 3 && !looseAt(q, y) && !nomadAt(q, y);
            }).sort((a: any, b: any) => P[b].n - P[a].n);

            for (const p of orderedPs) {
                if (openedThisTick >= 2) break;
                const q = P[p], capR = q.cap, stg = cs[p] || sg[capR] || 2;
                if (stg < 3) continue;
                const maxConc = q.n >= 22 ? 2 : 1;
                if (activeBuildOf(p) >= maxConc) continue;
                if (q.coh < 0.48) continue; // 濒临崩溃的国家不轻易开大工（暴君极小概率强开）

                // 收集本国领土区块与重要城市区块
                const myRegs = [];
                for (let r = 1; r <= nR; r++) if (owner[r] === p) myRegs.push(r);
                if (myRegs.length < 3) continue;
                // 同一地貌条件下，先让有居民和城镇的区块获得工程。
                const hubs = myRegs.filter(r => bigCity(r, y) >= 0);
                const served = new Set(hubs);
                const districts = hubs.concat(myRegs.filter(r => !served.has(r)));

                const civKey = (D.civType && D.civType[q.civ]) || 'agrarian';

                // 候选原型打分
                const candidates = [];
                for (const proto of PROTOS) {
                    if (proto.geom === 'micro') continue; // 城域微工程在终局由城市与奇观伴生生成
                    // 总量饱和后，给尚未出现且具备技术和地形条件的工程保留首次立项机会。
                    if (proto.geom === 'line' && nLine >= maxLineWorks && protoCount[proto.id]) continue;
                    if (proto.geom === 'area' && nArea >= maxAreaWorks && protoCount[proto.id]) continue;
                    if (proto.geom === 'point' && nPoint >= maxPointWorks && protoCount[proto.id]) continue;
                    if (stg < proto.stage[0] || stg > proto.stage[1]) continue;
                    if (proto.ideas && proto.ideas.some((id: any) => !has(id, capR, y))) continue;
                    // 单原型上限防刷屏
                    const curCnt = protoCount[proto.id] || 0;
                    const capPerProto = proto.id === 'work-great-wall' ? Math.max(1, Math.round(3 * scaleMul))
                        : proto.id === 'work-grand-canal' ? Math.max(2, Math.round(5 * scaleMul))
                        : proto.id === 'work-railway' ? 1
                        : proto.id === 'work-isthmus-canal' ? 2
                        : Math.max(2, Math.round(4 * scaleMul));
                    if (curCnt >= capPerProto) continue;

                    let score = (proto.civ[civKey] || 1.0);
                    if (proto.optIdeas && proto.optIdeas.some((id: any) => has(id, capR, y))) score *= 1.35;
                    if (q.coh > 0.72) score *= 1.25;

                    // 针对性局势校验与加权
                    if (proto.id === 'work-great-wall' || proto.id === 'work-beacon-line') {
                        if (q.n < (proto.id === 'work-great-wall' ? 7 : 4)) continue;
                        const minY = proto.id === 'work-great-wall' ? 150 : 60;
                        const isWall = proto.id === 'work-great-wall';
                        const occupied = isWall ? occupiedWall : new Set([...occupiedWall, ...occupiedBeacon]);
                        const chain = findNomadWallChain(p, owner, minY, isWall ? 9 : 6, occupied);
                        if (!chain) continue;
                        candidates.push({ proto, score: score * (proto.id === 'work-great-wall' ? 4.2 : 2.2), plan: chain });
                    } else if (sites && (proto.id === 'work-grand-canal' || proto.id === 'work-isthmus-canal')) {
                        const kind = proto.id === 'work-grand-canal' ? 1 : 0;
                        const cut = sites.cuts.find(c => c.kind === kind && !usedCuts.has(c.canalId) && c.regs.every(r => owner[r] === p));
                        if (!cut) continue;
                        const edges = [];
                        for (let i = 1; i < cut.regs.length; i++) {
                            const e = edgeBetween(cut.regs[i-1], cut.regs[i]);
                            if (e >= 0) edges.push(e);
                        }
                        candidates.push({ proto, score: score * (2 + cut.gain), plan: { regs: cut.regs, edges, canalId: cut.canalId } });
                    } else if (proto.id === 'work-grand-canal') {
                        if (q.n < 9) continue;
                        // 寻找异流域大城连到首都或大城之间
                        const riverHubs = hubs.filter(r => R.river[r] >= 2).sort((a, b) => popOf(b) - popOf(a));
                        let found = null;
                        for (let i = 0; i < Math.min(4, riverHubs.length) && !found; i++) {
                            for (let j = i + 1; j < Math.min(8, riverHubs.length) && !found; j++) {
                                if (basinOf[riverHubs[i]] === basinOf[riverHubs[j]]) continue;
                                const path = findRegionPath(riverHubs[i], riverHubs[j], owner, p, 7, (_u: unknown, _v: any, ed: any) => (ed.rough > 2.2 ? Infinity : ed.km * (1 + (ed.rough || 0) * 1.4)));
                                if (path && path.regs.length >= 3) found = path;
                            }
                        }
                        if (!found) continue;
                        candidates.push({ proto, score: score * 3.6, plan: found });
                    } else if (proto.id === 'work-imperial-road' || proto.id === 'work-railway') {
                        const needN = proto.id === 'work-railway' ? 7 : 10;
                        if (q.n < needN) continue;
                        const farHub = hubs.filter(r => r !== capR).sort((a, b) => popOf(b) - popOf(a))[0];
                        if (!farHub) continue;
                        const path = findRegionPath(capR, farHub, owner, p, 8, (_u: any, _v: any, ed: any) => ed.km * (1 + (ed.rough || 0) * 0.5));
                        if (!path || path.regs.length < 3) continue;
                        if (proto.id === 'work-railway') {
                            // 早期先修首府至邻近城市的一程，尚无跨大陆的铁路网络。
                            if (y < 4800) continue;
                            const stop = path.regs.findIndex((r, i) => i > 0 && bigCity(r, y) >= 0);
                            if (stop < 1) continue;
                            path.regs.length = stop + 1;
                            path.edges.length = stop;
                        }
                        // 避免完全重复已有同类交通线
                        if (path.edges.every(e => edgeSpeed[e] <= proto.effect.speed)) continue;
                        candidates.push({ proto, score: score * (proto.id === 'work-railway' ? 4.5 : 2.8), plan: path });
                    } else if (proto.id === 'work-plank-road') {
                        if (q.n < 5) continue;
                        const mtHub = hubs.find(r => r !== capR && (R.slope[r] || 0) > 0.06);
                        if (!mtHub) continue;
                        const path = findRegionPath(capR, mtHub, owner, p, 6, (_u: any, _v: any, ed: any) => ed.km);
                        if (!path || !path.edges.some(e => (R.edges[e].rough || 0) > 1.2)) continue;
                        candidates.push({ proto, score: score * 2.1, plan: path });
                    } else if (proto.id === 'work-levee') {
                        const flR = districts.find(r => (sites ? sites.levee.has(r) : R.river[r] >= 3) &&
                            (y - lastFlood[r] <= 180 || popOf(r) > 120000) && floodMit[r] < 0.3);
                        if (!flR) continue;
                        const chain = floodArea(flR, owner, p, 4, (v: number) => sites ? sites.sameBasin(sites.levee, flR, v) : R.river[v] >= 2);
                        if (!sites && chain.length < 2) continue;
                        const edges = [];
                        for (let i = 1; i < chain.length; i++) { const e = edgeBetween(chain[i - 1], chain[i]); if (e >= 0) edges.push(e); }
                        candidates.push({ proto, score: score * (y - lastFlood[flR] <= 180 ? 3.4 : 1.8), plan: { regs: chain, edges } });
                    } else if (proto.id === 'work-seawall' || proto.id === 'work-coast-defense') {
                        const wall = sites && proto.id === 'work-seawall' ? sites.seawall : null;
                        const cR = districts.find(r => wall ? wall.has(r) && popOf(r) > 0 && !surgeMit[r] :
                            R.coast[r] && (proto.id === 'work-coast-defense' ? coastRaids[r] >= 1 : (R.eN[r] || 0) < 0.08 && popOf(r) > 100000));
                        if (!cR) continue;
                        const chain = floodArea(cR, owner, p, 4, (v: number) => wall ? wall.has(v) : R.coast[v]);
                        if (!wall && chain.length < 2) continue;
                        const edges = [];
                        for (let i = 1; i < chain.length; i++) { const e = edgeBetween(chain[i - 1], chain[i]); if (e >= 0) edges.push(e); }
                        const frontierPairs = proto.id === 'work-coast-defense'
                            ? frontierChain(chain.map(r => [r, 0, -1]), 4) : null;
                        if (proto.id === 'work-coast-defense' && !frontierPairs) continue;
                        candidates.push({ proto, score: score * 2.3, plan: { regs: frontierPairs ? frontierPairs.map(x => x[0]) : chain, edges, frontierPairs } });
                    } else if (proto.id === 'work-isthmus-canal') {
                        if (!myRegs.some(r => R.coast[r])) continue;
                        const plan = isthmusPlan(owner, p);
                        if (plan) candidates.push({ proto, score: score * 2.4, plan });
                    } else if (proto.geom === 'area') {
                        // 工程只扩展到相连且可用同一水源、岸线或坡地的区块。
                        const fits: Record<string, (r: number) => boolean> = {
                            'work-irrigation': (r) => (!sites || sites.river.has(r)) && R.river[r] >= 2 && R.arid[r] + R.semiArid[r] > .25 && droughtMit[r] < .3,
                            'work-qanat': (r: number) => (sites ? sites.qanat.has(r) : R.arid[r] > .3 && R.slope[r] > .02) && droughtMit[r] < .3,
                            'work-polder': (r) => R.coast[r] && R.eN[r] < .06,
                            'work-terraces': (r) => R.slope[r] > .035 && R.pot[r] > .08,
                            'work-marsh-drain': (r) => R.river[r] >= 2 && R.eN[r] < .05,
                            'work-tuntian': (r) => {
                                for (let k = R.off[r]; k < R.off[r+1]; k++) if (nomadFace[R.eid[k]] >= 50) return true;
                                return false;
                            }
                        };
                        const suitable = (r: number) => carryK[r] < 1.15 && popOf(r) > 0 && fits[proto.id](r);
                        const seedR = districts.find(r => suitable(r) && (proto.id !== 'work-terraces' || popOf(r) >= 30000));
                        if (!seedR) continue;
                        const regs = floodArea(seedR, owner, p, 3, (r) => suitable(r) &&
                            (!sites || proto.id !== 'work-irrigation' || sites.sameBasin(sites.river, seedR, r)));
                        const edges: any = [];
                        if (proto.effect.speed < 1) {
                            for (const r of regs) for (let k = R.off[r]; k < R.off[r+1]; k++) {
                                const id = R.eid[k], other = R.nbr[k];
                                if (R.edges[id].sea) continue;
                                const frontier = proto.id === 'work-tuntian' && nomadFace[id] >= 50;
                                if ((frontier || regs.includes(other)) && !edges.includes(id)) edges.push(id);
                            }
                        }
                        const bonus = proto.id === 'work-irrigation' && y - lastDrought[seedR] <= 180 ? 2.6 : 1.5;
                        candidates.push({ proto, score: score * bonus, plan: { regs, edges } });
                    } else if (proto.geom === 'point') {
                        if (proto.id === 'work-dam') {
                            const r = districts.find(r => (!sites || sites.river.has(r)) && R.river[r] >= 2 && R.slope[r] > .03 && floodMit[r] < .35);
                            if (r) candidates.push({ proto, score: score * 1.4, plan: { regs: [r], edges: [] } });
                            continue;
                        }
                        // 桥、隧都要有去处，选择实际跨河或越岭的相邻陆路。
                        const bridge = proto.id === 'work-bridge';
                        let best = 0, plan = null;
                        for (const r of hubs) {
                            if (bridge ? R.river[r] < 3 : R.slope[r] <= .07) continue;
                            for (let k = R.off[r]; k < R.off[r+1]; k++) {
                                const id = R.eid[k], ed = R.edges[id], other = R.nbr[k];
                                if (ed.sea || owner[other] !== p || edgeSpeed[id] <= proto.effect.speed) continue;
                                const need = bridge ? ed.river : ed.rough;
                                if (need > best) {
                                    best = need;
                                    plan = { regs: [r, other], edges: [id] };
                                }
                            }
                        }
                        if (plan) candidates.push({ proto, score: score * 1.4, plan });
                    }
                }

                if (!candidates.length) continue;
                // 触发概率随工程规模参数调节，避免刷爆
                const openProb = Math.min(0.42, 0.13 * scaleMul * (q.n >= 16 ? 1.35 : 1.0));
                if (rnd() > openProb) continue;

                let tot = 0;
                for (const c of candidates) tot += c.score;
                let pick = rnd() * tot, chosen = candidates[0];
                for (const c of candidates) { pick -= c.score; if (pick <= 0) { chosen = c; break; } }

                const { proto, plan }: any = chosen;
                const dur = Math.round(proto.years[0] + rnd() * (proto.years[1] - proto.years[0]));
                const curRuler = q.rulers && q.rulers.length ? q.rulers[q.rulers.length - 1] : null;
                const builder = {
                    p, q: q.id, lin: q.lin,
                    ruler: curRuler ? (curRuler[2] ? curRuler[2] + curRuler[1] : curRuler[1]) : '',
                    rulerRaw: curRuler ? curRuler[1] : ''
                };

                // 检查是否可作为现有可延伸工程的新分段（例如历代长城/大运河续修）
                let parentWork = null;
                let side = 0;
                if (proto.extendable) {
                    parentWork = works.find((w: any) => w.proto === proto.id && w.segs.length < proto.maxSegs &&
                        (side = extensionSide(w, p, plan, proto.cat === 'defense')));
                }
                const seg: any = {
                    sourceId: 'ws_' + nextSegment++, builderP: p, builder, ownerNow: p,
                    regions: plan.regs, edges: plan.edges, frontierPairs: plan.frontierPairs || null,
                    cut: plan.cut,
                    start: y, targetDone: y + dur, done: null, state: 'build',
                    log: [[y, 'build', parentWork ? '后朝接续前功，延长工段' : '动工兴建']]
                };
                if (sites) {
                    const anchor = proto.id === 'work-levee' ? sites.levee : proto.id === 'work-seawall' ? sites.seawall :
                        proto.id === 'work-qanat' ? sites.qanat :
                        proto.id === 'work-irrigation' || proto.id === 'work-dam' ? sites.river : null;
                    if (anchor) seg.geoCell = anchor.get(plan.regs[0]);
                    if (plan.canalId !== undefined) {
                        seg.canalId = plan.canalId;
                        usedCuts.add(plan.canalId);
                    }
                }
                const magic = opt.magic?.work(proto.id, plan.regs);
                if (magic) {
                    seg.magic = magic;
                    seg.log[0][2] += '，增设' + G.DataWorks.MAGIC[magic].name;
                }
                if (parentWork) {
                    if (side < 0) parentWork.segs.unshift(seg);
                    else parentWork.segs.push(seg);
                    ev(y, 'workSeg', { p, r: plan.regs[0], workSegmentId: seg.sourceId, workId: parentWork.seq, proto: proto.id });
                } else {
                    const seq = nextSeq++;
                    parentWork = { seq, proto: proto.id, cat: proto.cat, geom: proto.geom, segs: [seg] };
                    works.push(parentWork);
                    protoCount[proto.id] = (protoCount[proto.id] || 0) + 1;
                    if (proto.geom === 'line') nLine++;
                    else if (proto.geom === 'area') nArea++;
                    else nPoint++;
                    ev(y, 'workStart', { p, r: plan.regs[0], workSegmentId: seg.sourceId, workId: seq, proto: proto.id });
                }
                if (proto.id === 'work-great-wall') {
                    for (const e of seg.edges) occupiedWall.add(e);
                    upgradeBeacons(parentWork, seg, y);
                } else if (proto.id === 'work-beacon-line') {
                    for (const e of seg.edges) occupiedBeacon.add(e);
                }
                openedThisTick++;
            }

            recomputeEffects();
        }

        function disasterFactor(r: number, kind: string) {
            if (r <= 0 || r > nR) return 1;
            if (geo && (kind === 'cyclone' || kind === 'tsunami')) return 1 - surgeMit[r];
            if (kind === 'flood') return Math.max(0.35, 1 - floodMit[r]);
            if (kind === 'drought') return Math.max(0.35, 1 - droughtMit[r]);
            return 1;
        }

        function borderResist(edge: number, targetR: number, isNomad: boolean, isSea: boolean) {
            let res = 0;
            if (isNomad && edge >= 0 && edge < nE) res = Math.max(res, borderDef[edge]);
            if (isSea && targetR > 0 && targetR <= nR) res = Math.max(res, coastDef[targetR]);
            return res;
        }

        function exportRaw() {
            return works;
        }

        return {
            enabled: true,
            carryK, floodMit, droughtMit, edgeSpeed, borderDef, coastDef, laborUnrest, terraceK, irrigationK,
            beforeFarm, farmNames,
            onDisaster, onSack, step, finish, disasterFactor, protection, borderResist, exportRaw
        };
    }

    G.HistoryWorksSim = { create, shapeLand };
})(typeof self !== 'undefined' ? self : globalThis);
