/* 文明点亮：大河文明摇篮 → 发展阶段在区块图上的扩散 → 文明与宗教的到达年代。
 * 文明类型取自文明所用文化库的“生计大类”（农耕 / 游牧 / 海洋 / 山地 / 部族联盟 / 新大陆），
 * 它决定一个文明走过各阶段的快慢、接受城市与国家的难易，以及各阶段政体的称谓（取自文化库的称谓表）。 */
(function (G: any) {
    'use strict';
    const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
    const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const INF = 1e9;
    // 阶段：0 游群采集 … 8 当代；各文明类型有自己的称呼
    const STAGE_KEYS = ['band', 'village', 'chiefdom', 'city', 'kingdom', 'empire', 'feudal', 'central', 'modern'];
    const STAGE_NAME: Record<string, string[]> = {
        agrarian: ['游群采集', '农业村落', '酋邦', '城邦', '领土王国', '古典帝国', '封建王国', '集权王朝', '民族国家'],
        maritime: ['游群采集', '渔猎村落', '酋邦', '港口城邦', '城邦同盟', '海上帝国', '商业共和国', '海洋强国', '民族国家'],
        pastoral: ['游群采集', '牧民营地', '部落', '部族邦联', '汗国', '草原帝国', '分封汗国', '定居王朝', '民族国家'],
        highland: ['游群采集', '山地村寨', '酋邦', '山城石堡', '山地王国', '高原帝国', '封建领地', '集权王国', '民族国家'],
        tribal: ['游群采集', '部落村寨', '部族联盟', '酋邦联盟', '部族王国', '联盟帝国', '封建王国', '集权王国', '民族国家'],
        'new-world': ['游群采集', '原住民村落', '部落联盟', '祭祀城邦', '原住民王国', '原住民帝国', '封建王国', '集权王国', '民族国家']
    };
    const GENERIC = ['游群采集', '农业村落', '酋邦', '城邦', '王国', '古典帝国', '封建', '集权', '当代'];
    const ERA_NAME = ['史前', '新石器时代', '铜石并用时代', '城邦时代', '王国时代', '古典时代', '封建时代', '前近代', '早期工业时代'];
    const TYPE_LABEL: Record<string, string> = { agrarian: '农耕', pastoral: '游牧', maritime: '海洋', highland: '山地', tribal: '部族联盟', 'new-world': '新大陆原住民' };
    // 文明类型的发展特性
    //  speed：自发进步的快慢；cradle：成为大河摇篮的倾向；resist[s]：接受第 s 阶段的阻力（>1 更慢）；sea：海路传播倍率（<1 更快）
    const TYPE: any = {
        agrarian: { speed: 1, cradle: 1, resist: [1, 1, 1, 1, 1, 1, 1, 1, 1], sea: 1 },
        maritime: { speed: 1.05, cradle: 0.85, resist: [1, 1, 1, 0.9, 1.05, 1, 1, 0.9, 1], sea: 0.55 },
        pastoral: { speed: 0.85, cradle: 0.45, resist: [1, 1.1, 1, 1.7, 1.35, 1.1, 1.2, 1.4, 1.2], sea: 1.3 },
        highland: { speed: 0.85, cradle: 0.7, resist: [1, 1, 1.1, 1.25, 1.25, 1.2, 1.1, 1.2, 1.1], sea: 1.2 },
        tribal: { speed: 0.7, cradle: 0.4, resist: [1, 1.1, 1.2, 1.6, 1.5, 1.4, 1.3, 1.3, 1.2], sea: 1.1 },
        'new-world': { speed: 0.55, cradle: 0.3, resist: [1, 1.2, 1.3, 2.2, 2, 1.8, 1.6, 1.4, 1.2], sea: 1.4 }
    };
    // 摇篮的参考节奏（年）：第 s 阶段开始的年份；以及阶段的扩散速度（km/年）
    const S = [0, 0, 400, 1000, 1600, 2300, 3100, 3900, 4600];
    const V = [0, 1.6, 2, 2.6, 3.2, 4, 5, 7, 12];
    const END = [3900, 4500, 5000];
    // 思潮（类似《欧陆风云》的制度）：在世界某处兴起，向四周传播；一个地方接纳了某阶段的全部必需思潮，才进入那个阶段。
    //  s 所属阶段；n 发源地数（all = 各摇篮独立出现）；aff 各文明类型的接纳快慢（<1 更快）；opt 非必需（远洋航海：只有接纳了它的国家才能殖民新大陆）
    const IDEAS: any = [
        { id: 'writing', name: '文字与历法', s: 3, n: 'all', desc: '记事、纪年与祭祀历法，城邦由此兴起' },
        { id: 'walls', name: '城邑营造', s: 3, n: 'all', aff: { maritime: 0.9, pastoral: 1.1 }, desc: '筑城、宫室与神庙，人口聚居为城' },
        { id: 'law', name: '王权与成文法', s: 4, n: 2, desc: '王权神授，刻石为法，诸城归于一王' },
        { id: 'iron', name: '冶铁术', s: 4, n: 2, aff: { highland: 0.8, pastoral: 0.9 }, desc: '铁制农具与兵器，耕地与军队大为扩张' },
        { id: 'bureau', name: '官僚与驿传', s: 5, n: 2, aff: { agrarian: 0.85, pastoral: 1.4, tribal: 1.3 }, desc: '文书行政、驿道与户籍，治理广土众民' },
        { id: 'coin', name: '货币与市集', s: 5, n: 2, aff: { maritime: 0.75, pastoral: 1.1 }, desc: '铸币、市集与远程商路' },
        { id: 'feudal', name: '封建契约', s: 6, n: 2, aff: { pastoral: 0.95, highland: 0.9 }, desc: '封土与效忠，领主与附庸' },
        { id: 'academy', name: '经院与书院', s: 6, n: 1, aff: { agrarian: 0.9, pastoral: 1.3, tribal: 1.3 }, desc: '学者、典籍与讲学之所' },
        { id: 'print', name: '印刷术', s: 7, n: 1, aff: { pastoral: 1.3, tribal: 1.3 }, desc: '书籍廉价流通，知识与教义广为传布' },
        { id: 'gunpowder', name: '火药与常备军', s: 7, n: 1, aff: { pastoral: 1.1 }, desc: '火器、棱堡与领饷的常备军' },
        { id: 'navigation', name: '远洋航海', s: 7, n: 1, opt: true, aff: { maritime: 0.55, agrarian: 1.15, pastoral: 2.4, highland: 1.5, tribal: 1.4, 'new-world': 1.6 }, desc: '罗盘、海图与远洋帆船。只有接纳了它的国家才能远渡重洋，殖民新大陆' },
        { id: 'enlight', name: '启蒙思想', s: 8, n: 1, desc: '理性、契约与民权之说' },
        { id: 'manufactory', name: '工场与蒸汽', s: 8, n: 1, aff: { maritime: 0.85, pastoral: 1.4 }, desc: '工场手工业与最初的蒸汽机' },
        // 军事思潮（非必需，不决定发展阶段）：决定一国采用哪种军制——怎样募兵、有没有常备军、能不能强攻城池。
        // 它们在主思潮之后单独推演（独立的随机序列），不改动既有思潮的兴起与传播。
        { id: 'conscript', name: '编户征兵', s: 4, n: 2, opt: true, mil: true, aff: { agrarian: 0.85, pastoral: 1.5, tribal: 1.3 }, desc: '户籍与丁口簿册，按丁征发服役，宿卫常驻都城' },
        { id: 'horse', name: '骑兵战法', s: 4, n: 2, opt: true, mil: true, aff: { pastoral: 0.5, highland: 1.2, maritime: 1.3 }, desc: '马具、骑射与车骑并用，骑兵居两翼包抄' },
        { id: 'siegecraft', name: '攻城器械', s: 5, n: 2, opt: true, mil: true, aff: { pastoral: 1.4, tribal: 1.3 }, desc: '云梯、冲车与抛石机，可以强攻坚城' },
        { id: 'fubing', name: '府兵制', s: 5, n: 1, opt: true, mil: true, aff: { agrarian: 0.8, pastoral: 1.6, maritime: 1.2, tribal: 1.4 }, desc: '兵农合一：府兵平时务农、农闲操练、轮番宿卫，战时应召' },
        { id: 'mercenary', name: '募兵与禁军', s: 6, n: 2, opt: true, mil: true, aff: { maritime: 0.8, agrarian: 0.95, tribal: 1.3 }, desc: '招募职业兵领饷常驻：禁军守京师，边军戍边' },
        { id: 'nation', name: '国民征兵', s: 8, n: 1, opt: true, mil: true, aff: { pastoral: 1.4, tribal: 1.3 }, desc: '常备军为骨干，国民服役后转入后备役，战时大规模动员' }
    ];
    function mulberry32(a: number) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function titlesOf(lib: any, type: string) { const t = lib.t || {}; const f = (k: string) => (t[k] && t[k][0]) || ''; return { 2: f('chiefdom'), 3: type === 'pastoral' ? f('nomadic') : type === 'maritime' ? f('cityRepublic') : (f('city') || '城邦'), 4: type === 'pastoral' ? f('nomadic') : f('monarchy'), 5: f('empire'), league: f('league'), republic: f('republic') }; }
    function stageNamesFor(civType: any, civLib: any) {
        return (c: number) => {
            const base = STAGE_NAME[civType[c]] || GENERIC;
            if (civType[c] !== 'pastoral')
                return base;
            const t = ((civLib[c] && civLib[c].t && civLib[c].t.nomadic) || [])[0] || '';
            if (/汗/.test(t))
                return base; // 草原系文化库：汗国、草原帝国、分封汗国
            return ['游群采集', '牧民营地', '部落', '部族邦联', t && t !== '部族邦联' ? t : '游牧王庭', '游牧帝国', '分封诸部', '定居王朝', '民族国家'];
        };
    }
    // 只读区块摘要与地质真源。各类矿石独立计算浅采度，不用地表坡度代替矿床。
    function originGeography(g: GeoWorldData, R: GeoRegions, magicIntensity: number, mineShare?: SurfaceMineShare) {
        const s = g.regionSummary;
        if (!s || g.geoV < 2) return;
        const { W } = g.identity, n = R.nR + 1;
        const waterway = new Uint8Array(n), crystal = new Float32Array(n), loess = new Uint8Array(n), fan = new Uint8Array(n);
        const region = (f: number) => R.regionOf[(Math.floor(f / W) >> 1) * (W / 2) + ((f % W) >> 1)];
        for (let f = 0; f < g.surface.regolithAndConfidence.length; f++)
            if (g.surface.regolithAndConfidence[f] & 2) loess[region(f)] = 1;
        for (let k = 0; k < g.springs.count; k++)
            if (g.springs.kind[k] === 2) fan[region(g.springs.cell[k])] = 1;
        const t = g.transport;
        if (t) for (let k = 0; k < t.arcCount; k++)
            if (t.mode[k] >= 2 && t.openMonthMask[k] && t.minChannelDepthM[k] >= 1) waterway[t.fromRegion[k]] = 1;
        const d = g.deposits;
        // 思潮本身会推动阶段跃进，不能要求当地已经完成跃进才有资格发明。
        // 冶铁和攻城按第 4 阶段，火药和早期工场按第 7 阶段，蒸汽抽水后才可采的深井不参与首发。
        const iron = new Float32Array(n), coal = new Float32Array(n), sulfur = new Float32Array(n), nitrate = new Float32Array(n);
        const coin = new Float32Array(n);
        for (let k = 0; k < d.count; k++) {
            const key = Geology.resources[d.resource[k]], r = d.regionId[k];
            if (!r) continue;
            const field = key === 'copper' || key === 'precious' ? coin :
                key === 'iron' ? iron : key === 'coal' ? coal : key === 'sulfur' ? sulfur :
                key === 'nitrate' ? nitrate : key === 'mana' && magicIntensity >= 1.3 &&
                d.grade[k] >= 200 && d.reserveClass[k] >= 4 ? crystal : undefined;
            if (!field) continue;
            const water = Math.max(s.irrigationRel[r], s.gwWellAccess[r]);
            const stage = key === 'iron' ? 4 : field === coin ? 5 : 7;
            const available = Geology.extractable(g, k, stage, water) * (mineShare?.(k, stage) ?? 1);
            field[r] = Math.min(1, field[r] + available);
        }
        const cradle = Float32Array.from(s.riverRegime, (kind, r) =>
            (kind === 2 ? 1.48 : kind === 3 || kind === 5 ? .78 : 1) *
            (1 + .28 * Math.min(1, s.floodplainShare[r] * 6) + .2 * loess[r] + .26 * fan[r]));
        const poorCoal = !coal.some(v => v > .4);
        const suitability = (id: string, r: number, town: number, river: number, water: number, academy: boolean) => {
            switch (id) {
                case 'iron':
                    return .08 * town + .92 * iron[r];
                case 'coin': {
                    // 集市仍可用外来金属，近旁可采铜、金银只略微缩短铸币准备期。
                    const market = .6 * water + .4 * town;
                    return Math.min(1, market + .18 * coin[r]);
                }
                case 'gunpowder': {
                    return .05 * town + .25 * (sulfur[r] + nitrate[r]) + .45 * Math.sqrt(sulfur[r] * nitrate[r]);
                }
                case 'navigation': {
                    const p = s.bestPortId[r];
                    if (p < 0) return 0;
                    const harbor = g.ports.score[p] / 255;
                    return harbor * (s.iceMonthMask[r] ? .58 : 1) * (.35 + .65 * s.marineFishPotential[r]);
                }
                case 'manufactory': {
                    const shipping = waterway[r] ? 1 : Math.min(.7, river / 5);
                    const steam = coal[r] * (.25 + .75 * iron[r]) * (.25 + .75 * shipping);
                    const arcane = poorCoal && academy && town > 0 ? crystal[r] : 0;
                    return Math.max(steam, arcane);
                }
                case 'siegecraft':
                    return .45 * town + .3 * s.primevalForest[r] + .25 * iron[r];
                default:
                    return undefined;
            }
        };
        const mill = (r: number, river: number) =>
            Math.max(s.charcoalPotential[r], s.primevalForest[r]) * Math.min(1, river / 3) * (.4 + .6 * s.irrigationRel[r]);
        return { cradle, suitability, mill };
    }
    function run(h: any, R: any, opt: any) {
        const { nR, off, nbr, eid, edges } = R, Heap = R.Heap;
        const era = clamp(h.era | 0, 0, 2), E = h.endYear || END[era]; // 现在是文明纪元第几年（向导的文明时代）
        const maxStage = Geology.maxStage(E); // 青铜 / 古典 / 中世纪 / 前工业 / 早期工业
        const rnd = mulberry32(((h.seedDawn ?? h.seed) | 0) + 5150);
        const nCiv = h.civSeeds.length;
        const geography = h.geoV >= 2 && opt.geo ? originGeography(opt.geo, R, opt.magicIntensity ?? 0, opt.mineShare) : undefined;
        const civType = h.civLib.map((l: { cat: string; social?: { mode: string } }, idx: number) => {
            if (h.subsistence?.[idx] === 'new-world') return 'new-world';
            return l.social?.mode === 'nomad' ? 'pastoral' : l.social?.mode === 'settled' && l.cat === 'pastoral' ? 'agrarian' : TYPE[l.cat] ? l.cat : 'agrarian';
        });
        const typeOf = (r: number) => R.civ[r] >= 0 ? (civType[R.civ[r]] || 'agrarian') : 'tribal'; // 防御：文化序号越界时按农耕处理，不让整段推演中断
        const kmR = 2 * Math.PI * h.R; // 星球周长
        const centerDist = (a: number, b: number) => h.gdist(R.center[a], R.center[b]) * h.cellKm;
        const used = new Set(h.usedNames);
        const events: { year: number; kind: string; text: string; r: number; [key: string]: number | string }[] = [];
        const ev = (year: number, kind: string, text: string, r: number, extra: Record<string, number>) => events.push(Object.assign({ year: G.HistoryDate.ceil(year), kind, text, r: r || 0 }, extra));
        // ---------- 1. 摇篮分数 ----------
        let maxDen = 0;
        const den = new Float32Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            den[r] = R.weight[r] / Math.max(1, R.area[r]);
            if (den[r] > maxDen)
                maxDen = den[r];
        }
        const score = new Float32Array(nR + 1), v2 = h.histV >= 2;
        // 1.6.5：区块内河谷格的地力（冲积平原只占区块的一条带，取平均会被两侧荒漠稀释）
        const riverPot = new Float32Array(nR + 1);
        if (v2) {
            const sum = new Float32Array(nR + 1), cnt = new Float32Array(nR + 1);
            for (let i = 0; i < h.N; i++) {
                const r = R.regionOf[i];
                if (r > 0 && h.order[i] >= 2) {
                    sum[r] += h.pot[i];
                    cnt[r]++;
                }
            }
            for (let r = 1; r <= nR; r++)
                riverPot[r] = cnt[r] ? sum[r] / cnt[r] : 0;
        }
        for (let r = 1; r <= nR; r++) {
            if (!opt.origin.population[r]) continue;
            const riv = R.river[r] >= 4 ? 1 : R.river[r] === 3 ? 0.72 : R.river[r] === 2 ? (v2 ? 0.45 : 0.22) : 0; // 1.6.5：荒漠里的外来河蒸发大、等级偏低，中等河流也能养出摇篮
            if (!riv)
                continue;
            const dry = clamp(R.arid[r] + 0.6 * R.semiArid[r], 0, 1); // 干旱、半干旱：必须治水，最早逼出国家
            const flat = 1 - smooth(0.04, 0.14, R.slope[r]), low = 1 - smooth(0.18, 0.45, R.eN[r]);
            const warm = v2 ? smooth(6, 16, R.T[r]) * (1 - smooth(29, 34, R.T[r])) : smooth(3, 13, R.T[r]) * (1 - smooth(27, 32, R.T[r])); // 1.6.5：灌溉农业要长而暖的生长季
            const pot = v2 ? Math.max(R.pot[r], 0.9 * riverPot[r]) : R.pot[r], rel = den[r] / Math.max(1e-12, maxDen);
            const tf = TYPE[typeOf(r)].cradle, fr = R.frontier[r] > 0.5 ? 0.6 : 1, nw = R.newW[r] > 0.5 ? 0.5 : 1;
            score[r] = riv * (0.62 + 0.38 * dry) * (0.5 + 0.5 * Math.min(1, R.riverCells[r] * 3)) * flat * low * warm * (0.25 + 0.75 * pot) * (v2 ? 0.15 + 0.85 * Math.sqrt(rel) : 0.45 + 0.55 * Math.sqrt(rel)) * tf * fr * nw; // 1.6.5：摇篮要养得起稠密的农业人口
            if (geography) score[r] *= geography.cradle[r];
            if (v2) // 1.6.5：最早的国家出现在干旱、半干旱地区的大河冲积平原；湿热雨林很难孕育原生文明；新大陆的本土文明另行推演（见 2b）
                score[r] *= (0.55 + 0.75 * dry) * (1 - 0.7 * smooth(1300, 2100, R.Pr[r]) * smooth(21, 25, R.T[r])) * (R.river[r] >= 4 ? 1.15 : 1) * (R.newW[r] > 0.5 ? 0 : 1);
        }
        const neighbors = (r: number, fn: any) => { for (let k = off[r]; k < off[r + 1]; k++)
            fn(nbr[k], edges[eid[k]]); };
        const valleyScore = new Float32Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            if (!score[r])
                continue;
            const ns: any = [];
            neighbors(r, (n: any, ed: any) => { if (!ed.sea)
                ns.push(score[n]); });
            ns.sort((a: number, b: number) => b - a);
            valleyScore[r] = score[r] + 0.5 * ((ns[0] || 0) + (ns[1] || 0));
        }
        let best = 0;
        for (let r = 1; r <= nR; r++)
            if (valleyScore[r] > best)
                best = valleyScore[r];
        const order = [];
        for (let r = 1; r <= nR; r++)
            if (valleyScore[r] >= best * 0.3 && best > 0)
                order.push(r);
        order.sort((a, b) => valleyScore[b] - valleyScore[a] || a - b);
        const nCradle = v2 ? clamp(Math.round(nCiv / 3.5), 2, 5) : clamp(Math.round(nCiv / 4), 2, 4), minKm = kmR * (v2 ? 0.028 : 0.06);
        const cradleR: any = [];
        // 1.6.5：同一条大河的上下游只算一个摇篮，相隔另一条大河的才各自独立
        const sameRiver = new Uint8Array(nR + 1);
        const claimRiver = (c0: number) => {
            if (!v2)
                return;
            if (basinOf[c0] >= 0)
                usedBasin.add(basinOf[c0]);
            const q = [c0];
            sameRiver[c0] = 1;
            for (let k = 0; k < q.length; k++)
                for (let j = off[q[k]]; j < off[q[k] + 1]; j++) {
                    const n = nbr[j], ed = edges[eid[j]];
                    if (!sameRiver[n] && !ed.sea && ed.river > 0 && R.river[n] >= 2 && centerDist(c0, n) < 3000) {
                        sameRiver[n] = 1;
                        q.push(n);
                    }
                }
        };
        // 区块的流域：取区块内最大河流所在的流域
        const basinOf = new Int32Array(nR + 1).fill(-1);
        if (v2 && h.basin) {
            const best = new Uint8Array(nR + 1);
            for (let i = 0; i < h.N; i++) {
                const r = R.regionOf[i];
                if (r > 0 && h.basin[i] >= 0 && h.order[i] > best[r]) {
                    best[r] = h.order[i];
                    basinOf[r] = h.basin[i];
                }
            }
        }
        const usedBasin = new Set();
        const farEnough = (r: number) => !sameRiver[r] && !(basinOf[r] >= 0 && usedBasin.has(basinOf[r])) && cradleR.every((c: any) => centerDist(c, r) >= minKm);
        // 人口较多且有合格河谷的不同大陆，优先各形成一个摇篮；仍保留自然条件和距离要求。
        const continentPopulation = new Map();
        for (let r = 1; r <= nR; r++)
            if (R.weight[r] > 0)
                continentPopulation.set(R.landComp[r], (continentPopulation.get(R.landComp[r]) || 0) + R.weight[r]);
        const totalPopulation = [...continentPopulation.values()].reduce((a, b) => a + b, 0);
        const localCandidates = Array.from({ length: nR }, (_, i) => i + 1)
            .filter(r => best > 0 && score[r] > 0 && R.river[r] >= 3 && R.pot[r] >= .35 && R.hab[r] >= .30 && R.civ[r] >= 0 && den[r] > maxDen * 0.004
            && (continentPopulation.get(R.landComp[r]) || 0) >= totalPopulation / (4 * nCradle))
            .sort((a, b) => valleyScore[b] - valleyScore[a] || a - b);
        const continents = [...new Set(localCandidates.map(r => R.landComp[r]))]
            .sort((a, b) => (continentPopulation.get(b) || 0) - (continentPopulation.get(a) || 0));
        for (const lc of continents) {
            if (cradleR.length >= nCradle)
                break;
            const r = localCandidates.find(r => R.landComp[r] === lc && farEnough(r));
            if (r !== undefined) {
                cradleR.push(r);
                claimRiver(r);
            }
        }
        for (const r of order) {
            if (cradleR.length >= nCradle)
                break;
            if (farEnough(r)) {
                cradleR.push(r);
                claimRiver(r);
            }
        }
        if (!cradleR.length) { // 没有像样的大河：退而取土地潜力最高、人口最密的区块
            let b = 1, bv = -1;
            for (let r = 1; r <= nR; r++) {
                if (!opt.origin.population[r]) continue;
                const v = R.pot[r] * (0.3 + den[r] / Math.max(1e-12, maxDen)) * TYPE[typeOf(r)].cradle;
                if (v > bv) {
                    bv = v;
                    b = r;
                }
            }
            cradleR.push(b);
        }
        cradleR.sort((a: any, b: any) => valleyScore[b] - valleyScore[a] || a - b);
        // 流域：沿河谷向两侧扩展到分数仍高的相邻区块
        const riverByRegion = new Map();
        (opt.riverNames || []).forEach((rn: any) => { const hx = Math.min(h.W - 1, Math.max(0, (rn.x / 2) | 0)), hy = Math.min(h.H - 1, Math.max(0, (rn.y / 2) | 0)); const r = R.regionOf[hy * h.W + hx]; if (r && !riverByRegion.has(r))
            riverByRegion.set(r, rn); });
        const inCradle = new Int16Array(nR + 1).fill(-1);
        const cradles = cradleR.map((c0: number, ci: number) => {
            const valley = [c0], seen = new Set([c0]);
            inCradle[c0] = ci;
            for (let k = 0; k < valley.length && valley.length < 10; k++)
                neighbors(valley[k], (n: any, ed: any) => { if (ed.sea || seen.has(n) || inCradle[n] >= 0)
                    return; seen.add(n); if (score[n] >= score[c0] * 0.35 && R.river[n] >= 2 && centerDist(c0, n) < 900 && valley.length < 10) {
                    valley.push(n);
                    inCradle[n] = ci;
                } });
            let river = null;
            for (const r of valley)
                if (riverByRegion.has(r)) {
                    const rn = riverByRegion.get(r);
                    if (!river || rn.q > river.q)
                        river = rn;
                }
            if (!river) {
                let bd = 1300;
                (opt.riverNames || []).forEach((rn: any) => { const dx0 = Math.abs(rn.x - R.cx[c0]), dx = Math.min(dx0, 2 * h.W - dx0), d = Math.hypot(dx, rn.y - R.cy[c0]) / 2 * h.cellKm; if (d < bd) {
                    bd = d;
                    river = rn;
                } });
            }
            const cradle = { region: c0, valley, river: river ? river.name : null, x: R.cx[c0], y: R.cy[c0], score: valleyScore[c0] / Math.max(1e-9, best) };
            return cradle;
        });
        // 各摇篮的起步与节奏：条件最好的最早、最快；其余晚几百年、慢一些
        cradles.forEach((cr: any, ci: any) => { cr.start = ci === 0 ? 0 : Math.round(150 + 450 * (1 - cr.score) + 150 * rnd()); cr.tempo = ci === 0 ? 1 : 1 + 0.3 * (1 - cr.score) + 0.08 * rnd(); });
        // ---------- 2. 阶段扩散 ----------
        // Y[s*(nR+1)+r]：区块 r 进入第 s 阶段的年份（INF = 至今未达）
        const NN = nR + 1, Y = new Float64Array(9 * NN).fill(INF), src = new Int32Array(9 * NN);
        const suit = new Float32Array(NN);
        for (let r = 1; r <= nR; r++)
            suit[r] = clamp(score[r] / Math.max(1e-9, best) * 1.6 + 0.35 * R.pot[r] + 0.25 * Math.sqrt(den[r] / Math.max(1e-12, maxDen)), 0, 1);
        const hop = new Int16Array(NN).fill(-1); // 到所属摇篮中心的步数
        cradles.forEach((cr: any) => { const q = [cr.region]; hop[cr.region] = 0; for (let k = 0; k < q.length; k++)
            neighbors(q[k], (n: any, ed: any) => { if (!ed.sea && inCradle[n] === inCradle[cr.region] && hop[n] < 0) {
                hop[n] = hop[q[k]] + 1;
                q.push(n);
            } }); });
        const habitable = (r: number) => R.weight[r] > 0 && den[r] > maxDen * 0.004;
        // 非摇篮地区的自发进步：比摇篮慢得多，土地越好、人越多越快（独立起源的次生文明）
        const OWN = [0, 650, 1000, 1600, 2200, 2900, 3700, 4400, 5000];
        const own = (s: number, r: number) => {
            if (!habitable(r))
                return INF;
            const T = TYPE[typeOf(r)];
            if (inCradle[r] >= 0) {
                const cr = cradles[inCradle[r]];
                return S[s] * cr.tempo + cr.start + 70 * Math.max(0, hop[r]) + (s > 1 ? 40 * rnd() : 0);
            }
            return OWN[s] * (1 + 1.6 * (1 - suit[r])) / T.speed * (R.newW[r] > 0.5 ? 1.35 : 1) + 200; // 新大陆：自发进步更慢
        };
        // The civil calendar starts with hunter-gatherers already living on the continents.
        // Organised settlement spreads from a few viable local hearths along the region graph.
        const settlementYear = new Float64Array(NN).fill(INF);
        const front = new Heap(NN * 2), incoming = new Int32Array(NN);
        const start = (r: number, year: number) => {
            if (year >= settlementYear[r]) return;
            settlementYear[r] = year;
            front.push(r, year);
        };
        const advance = () => {
            while (front.n) {
                const a = front.pop(), year = front.top;
                if (year !== settlementYear[a]) continue;
                neighbors(a, (b: any, edge: any) => {
                    if (R.weight[b] <= 0 || (edge.sea && edge.km > 450)) return;
                    const travel = edge.sea ? 40 + edge.km / 3 : 13 + edge.km * (1 + 0.38 * edge.rough) / (edge.river > .3 ? 15 : 9);
                    const arrival = year + travel * (1.25 - .45 * R.hab[b]);
                    if (arrival < settlementYear[b]) {
                        incoming[b] = a;
                        start(b, arrival);
                    }
                });
            }
        };
        cradles.forEach((cr: any) => start(cr.region, cr.start * .55));
        advance();
        const remote = Array.from({ length: nR }, (_, i) => i + 1)
            .filter(r => habitable(r) && settlementYear[r] === INF && continentPopulation.get(R.landComp[r]) > totalPopulation * .012)
            .sort((a, b) => R.hab[b] * den[b] - R.hab[a] * den[a] || a - b);
        let remoteStarts = 0;
        for (const r of remote) {
            if (settlementYear[r] < INF) continue;
            start(r, 230 + remoteStarts++ * 95);
            advance();
        }
        const delay = (s: number, a: number, b: number, ed: any) => {
            const Tb = TYPE[typeOf(b)], Ta = TYPE[typeOf(a)];
            let d = ed.km / V[s];
            if (ed.sea) {
                if ((R.newW[a] > 0.5) !== (R.newW[b] > 0.5) && s < 7)
                    return INF; // 新旧大陆：大航海时代以前互不相通
                d *= (s <= 2 ? 3 : s <= 4 ? 1.8 : s <= 6 ? 1.2 : 0.8) * Math.min(Ta.sea, Tb.sea);
            }
            else
                d *= (1 + 0.45 * Math.min(4, ed.rough)) * (ed.river > 0.3 ? 0.7 : 1);
            // 无人荒野仅作为商路/迁徙过境走廊，不叠加“部落文化抗拒”与过重阻隔，避免同一大陆被沙漠或高热赤道永久割断
            d *= habitable(b) ? Tb.resist[s] : 1;
            if (R.newW[b] > 0.5 && s <= 6)
                d *= 1.6; // 新大陆地广人稀、没有大牲畜与车轮：农耕、酋邦与文字传得慢
            if (!habitable(b) && s >= 2)
                d *= 1.8;
            return d;
        };
        // 阶段 1–2（农耕、酋邦）照旧扩散；阶段 3 起由思潮推动
        const nI = IDEAS.length, IA = new Float64Array(nI * NN).fill(INF), ideaOrigins = IDEAS.map(() => []), ideaBorn = new Float64Array(nI).fill(INF);
        const NAV = IDEAS.findIndex((o: { id: string }) => o.id === 'navigation'), STEAM = IDEAS.findIndex((o: { id: string }) => o.id === 'manufactory'), prevOrig: number[] = [];
        const ACADEMY = IDEAS.findIndex((o: { id: string }) => o.id === 'academy');
        const sameCiv = (a: number, b: number) => R.civ[a] >= 0 && R.civ[a] === R.civ[b];
        for (let s = 1; s <= 8; s++) {
            const base = s * NN, prev = (s - 1) * NN, gap = Math.max(60, 0.35 * (S[s] - S[s - 1]));
            const lb = (r: number) => s === 1 ? 0 : Y[prev + r] >= INF ? INF : Y[prev + r] + gap;
            if (s <= 2) {
                const hp = new Heap(NN * 2);
                for (let r = 1; r <= nR; r++) {
                    const v = Math.max(own(s, r), lb(r), settlementYear[r]);
                    if (v < INF) {
                        Y[base + r] = v;
                        src[base + r] = r;
                        hp.push(r, v);
                    }
                }
                while (hp.n) {
                    const a = hp.pop(), c = hp.top;
                    if (c !== Y[base + a])
                        continue;
                    for (let k = off[a]; k < off[a + 1]; k++) {
                        const b = nbr[k], ed = edges[eid[k]];
                        const L = habitable(b) ? lb(b) : 0;
                        if (L >= INF)
                            continue;
                        const dl = delay(s, a, b, ed);
                        if (dl >= INF)
                            continue;
                        const nc = Math.max(c + dl, L, settlementYear[b]);
                        if (nc < Y[base + b] - 1e-9) {
                            Y[base + b] = nc;
                            src[base + b] = src[base + a];
                            hp.push(b, nc);
                        }
                    }
                }
                continue;
            }
            const ks: any = [];
            IDEAS.forEach((o: any, k: any) => { if (o.s === s && !o.mil)
                ks.push(k); });
            if (NAV >= 0 && IDEAS[NAV].s === s) {
                ks.splice(ks.indexOf(NAV), 1);
                ks.unshift(NAV);
            } // 远洋航海先算：其后的思潮要靠它跨海
            const reqMax = new Float64Array(NN), reqSrc = new Int32Array(NN);
            for (const k of ks)
                spreadIdea(k, s, rnd, reqMax, reqSrc);
            for (let r = 1; r <= nR; r++) {
                const v = reqMax[r];
                if (v < INF) {
                    Y[base + r] = v;
                    src[base + r] = reqSrc[r];
                }
            }
        }
        // 军事思潮：主思潮推演完毕之后，用独立的随机序列逐条推演
        {
            const rndM = mulberry32(((h.seedDawn ?? h.seed) | 0) + 7717);
            IDEAS.forEach((o: any, k: any) => { if (o.mil)
                spreadIdea(k, o.s, rndM, null, null); });
        }
        function spreadIdea(k: number, s: number, rnd: () => number, reqMax: Float64Array | null, reqSrc: Int32Array | null) {
            // 工业时代只在终局前留出数十年，发源地仍须先进入上一阶段。
            const industrial = maxStage === 8 && s === 8 && !IDEAS[k].mil;
            const prev = (s - 1) * NN, gap = industrial ? 60 : Math.max(60, 0.35 * (S[s] - S[s - 1]));
            const lb = (r: number) => s === 1 ? 0 : Y[prev + r] >= INF ? INF : Y[prev + r] + gap;
            {
                const I = IDEAS[k], aff = (r: number) => (I.aff && I.aff[typeOf(r)]) || 1, A = IA.subarray(k * NN, (k + 1) * NN), SR = new Int32Array(NN);
                // Different innovations draw from different kinds of settled centres.
                const dS = S[s] - S[s - 1], cand: number[][] = [];
                const market = ['coin', 'navigation', 'enlight', 'mercenary'].includes(I.id);
                const workshop = ['iron', 'manufactory', 'gunpowder', 'siegecraft'].includes(I.id);
                const scholar = ['academy', 'print', 'writing', 'law'].includes(I.id);
                const cultureUse = new Map();
                for (const o of prevOrig) cultureUse.set(R.civ[o], 1 + (cultureUse.get(R.civ[o]) || 0));
                for (let r = 1; r <= nR; r++) {
                    if (!habitable(r) || lb(r) >= INF || (I.id === 'navigation' && !R.coast[r])) continue;
                    const town = Math.min(1, R.cities[r].length / 3);
                    const water = Math.max(R.coast[r] ? .9 : 0, Math.min(1, R.river[r] / 4));
                    const local = geography?.suitability(I.id, r, town, R.river[r], water, IA[ACADEMY * NN + r] <= Y[prev + r]) ??
                        (I.id === 'horse' ? R.pasture[r] : market ? .60 * water + .40 * town :
                        workshop ? .45 * town + .30 * water + .25 * Math.min(1, R.slope[r] * 10) :
                        scholar ? .65 * town + .35 * R.pot[r] : .5 * R.pot[r] + .3 * town + .2 * water);
                    // 计入双思潮交汇与传播固有耗时，使世界核心区的演进节拍与参考时代 S[s] 对齐，不逐阶滚雪球滞后
                    const development = Y[prev + r] + dS * (.48 + .25 * (1 - local)) * aff(r);
                    // 早期工业时代：启蒙思想先于工场蒸汽 200–300 年传布，使煤铁工场在终局前百年爆发后即能真实点亮一批 stage 8 工业核心区
                    const indLo = k === STEAM ? E - 180 : E - 420, indHi = k === STEAM ? E - 105 : E - 280;
                    const ready = Math.max(lb(r), industrial ? Math.min(indHi, Math.max(indLo, development)) : development);
                    cand.push([r, ready, 0, local]);
                }
                // 无可达煤田和魔晶学院时保留所有候选，推迟到末期，由林材与水力择优。
                let delayedSteam = false;
                if (geography && k === STEAM && !cand.some(c => c[3] > 0)) {
                    delayedSteam = true;
                    for (const c of cand) {
                        c[3] = geography.mill(c[0], R.river[c[0]]);
                        c[1] = Math.max(c[1], E - 48);
                    }
                }
                const earliest = cand.reduce((v, c) => Math.min(v, c[1]), INF);
                const wideWindow = I.id === 'navigation';
                const cutoff = industrial ? Math.max(earliest, E - 100) : wideWindow ? Math.max(earliest + 1.5 * dS, E) : earliest + .65 * dS;
                const pool = cand.filter(c => c[1] <= cutoff);
                const hasMill = delayedSteam && pool.some(c => c[3] > 0);
                for (const c of pool) {
                    const r = c[0];
                    let reuse = 0;
                    for (const o of prevOrig) {
                        const d = centerDist(o, r) / kmR;
                        if (d < .045) reuse += (1 - d / .045) ** 2;
                    }
                    const source = hasMill && c[3] <= 0 ? 1e-6 :
                        geography && (workshop || k === NAV) ? .004 + 4 * c[3] ** 2 : .4 + 1.4 * c[3];
                    const decay = wideWindow ? 1.4 : 2.4;
                    const weight = source * Math.exp(-decay * (c[1] - earliest) / dS) /
                        ((1 + 3 * reuse) * (1 + .18 * (cultureUse.get(R.civ[r]) || 0)));
                    c[2] = -Math.log(Math.max(1e-9, rnd())) / weight;
                }
                pool.sort((a, b) => a[2] - b[2] || a[0] - b[0]);
                const nO = I.n === 'all' ? cradles.length : I.n, origins: number[][] = [];
                // 多起源思潮优先在不同大区分散诞生，选不满时再放宽到近距阈值
                const wideSep = I.n === 'all' ? kmR * .038 : kmR * .12;
                for (const sep of wideSep > kmR * .038 ? [wideSep, kmR * .038] : [kmR * .038]) {
                    for (const c of pool) {
                        if (origins.length >= nO) break;
                        if (origins.every(o => centerDist(o[0], c[0]) > sep)) origins.push(c);
                    }
                }
                const hp = new Heap(NN * 2);
                const pushOrigin = (r: number, date: number) => {
                    if (date < A[r] - 1e-9) {
                        A[r] = date;
                        SR[r] = r;
                        hp.push(r, date);
                    }
                };
                const propagate = () => {
                    while (hp.n) {
                        const a = hp.pop(), c = hp.top;
                        if (c !== A[a])
                            continue;
                        for (let kk = off[a]; kk < off[a + 1]; kk++) {
                            const b = nbr[kk], ed = edges[eid[kk]];
                            const L = habitable(b) ? lb(b) : 0;
                            if (L >= INF)
                                continue;
                            if (ed.sea && (R.newW[a] > 0.5) !== (R.newW[b] > 0.5) && k !== NAV && !(NAV >= 0 && IA[NAV * NN + a] <= c))
                                continue; // 跨洋：须先接纳远洋航海
                            let dl = delay(s, a, b, ed);
                            if (dl >= INF)
                                continue;
                            dl *= aff(b) * (sameCiv(a, b) ? 0.55 : 1); // 同一文明之内传得快
                            const nc = Math.max(c + dl, L);
                            if (nc < A[b] - 1e-9) {
                                A[b] = nc;
                                SR[b] = SR[a];
                                hp.push(b, nc);
                            }
                        }
                    }
                };
                const primaryCount = origins.length;
                for (const [r, date] of origins) pushOrigin(r, date);
                propagate();
                // 独立发明：跨海孤立大陆或同大陆被酷热赤道/沙漠/山脉阻隔的大人口聚居区，若外传耗时远慢于本地自发成熟，则独立发明并向外扩散
                if (I.id !== 'navigation' && !delayedSteam && k !== STEAM) {
                    const seeded = new Set(origins.map(c => R.landComp[c[0]]));
                    const sortedCand = cand.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
                    const hasResource = geography && workshop && sortedCand.some(c => c[3] > .12);
                    const isoRad = kmR * .12, minClusterW = totalPopulation * .04;
                    const visitStamp = new Int32Array(NN), smallSkip = new Uint8Array(NN), qBuf = new Int32Array(NN);
                    let stamp = 0;
                    for (const c of sortedCand) {
                        const r = c[0], comp = R.landComp[r];
                        if (R.newW[r] > 0.5) continue;
                        const selfDate = c[1] + .35 * dS;
                        if (A[r] <= selfDate) continue;
                        if (hasResource && c[3] <= .12) continue;
                        const isolatedContinent = !seeded.has(comp) && continentPopulation.get(comp) >= minClusterW;
                        let isolatedCluster = false;
                        if (!isolatedContinent && !smallSkip[r] && origins.every(o => centerDist(o[0], r) > kmR * .09)) {
                            // 仅在陆路邻接图上做有界 BFS，O(局部连通块) 统计周边未到达聚居区人口，避免 O(nR^2)
                            stamp++;
                            let qh = 0, qt = 0, lateW = 0, hitRadEdge = false;
                            visitStamp[r] = stamp;
                            qBuf[qt++] = r;
                            while (qh < qt) {
                                const u = qBuf[qh++];
                                lateW += R.weight[u];
                                if (lateW >= minClusterW) {
                                    isolatedCluster = true;
                                    break;
                                }
                                for (let kk = off[u]; kk < off[u + 1]; kk++) {
                                    const v = nbr[kk], ed = edges[eid[kk]];
                                    if (ed.sea || visitStamp[v] === stamp || R.newW[v] > 0.5 || A[v] <= selfDate) continue;
                                    if (centerDist(r, v) > isoRad) {
                                        hitRadEdge = true;
                                        continue;
                                    }
                                    visitStamp[v] = stamp;
                                    qBuf[qt++] = v;
                                }
                            }
                            // 若整个连通未到达簇未触及半径上限仍不足 4% 人口，后续 selfDate 更大只会更少，整簇剪枝
                            if (!isolatedCluster && !hitRadEdge) {
                                for (let i = 0; i < qt; i++) smallSkip[qBuf[i]] = 1;
                            }
                        }
                        if (!isolatedContinent && !isolatedCluster) continue;
                        seeded.add(comp);
                        origins.push([r, selfDate]);
                        pushOrigin(r, selfDate);
                        propagate();
                    }
                }
                ideaBorn[k] = origins.reduce((v, c) => Math.min(v, c[1]), INF);
                ideaOrigins[k] = origins.filter(([r]) => SR[r] === r).map(c => c[0])
                    .sort((a,b) => A[a] - A[b] || a - b);
                // 只把主发源地计入 reuse 惩罚，避免孤立大洲被迫独立发明基础思潮后反而丧失后续发源机会
                prevOrig.push(...origins.slice(0, primaryCount).filter(([r]) => SR[r] === r).map(c => c[0]));
                if (!I.opt && reqMax && reqSrc)
                    for (let r = 1; r <= nR; r++) {
                        if (A[r] > reqMax[r]) {
                            reqMax[r] = A[r];
                            reqSrc[r] = SR[r];
                        }
                    }
            }
        }
        // ---------- 2b. 新大陆的本土文明：起步晚、范围小、数量少 ----------
        // 现实对照（文明纪元 ≈ 公元 + 3000）：奥尔梅克、玛雅城邦约第 2500–3300 年，阿兹特克、印加式的王国与帝国约第 4300 年以后
        const nwNative = new Uint8Array(NN), nwHearths: any = [];
        {
            let nwW = 0, allW = 0;
            for (let r = 1; r <= nR; r++) {
                allW += R.weight[r];
                if (R.newW[r] > 0.5)
                    nwW += R.weight[r];
            }
            if (nwW > allW * 0.03) {
                const cand = [], compW = new Map();
                for (let r = 1; r <= nR; r++)
                    if (R.newW[r] > 0.5)
                        compW.set(R.landComp[r], (compW.get(R.landComp[r]) || 0) + R.weight[r]);
                // 1.6.5：本土文明只在新大陆的主要大陆兴起，孤悬的小陆块停在部落阶段
                const mainNW = (r: number) => !v2 || (compW.get(R.landComp[r]) || 0) >= 0.3 * nwW;
                for (let r = 1; r <= nR; r++)
                    if (R.newW[r] > 0.5 && habitable(r) && R.cities[r].length && mainNW(r))
                        cand.push([r, (0.35 + suit[r]) * (0.3 + Math.sqrt(den[r] / Math.max(1e-12, maxDen))) * (R.river[r] >= 2 ? 1.25 : 1)]);
                cand.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
                const nH = clamp(Math.round(nwW / allW * 10), 1, 3), top = cand.length ? cand[0][1] : 1;
                for (const [r, v] of cand) {
                    if (nwHearths.length >= nH)
                        break;
                    if (nwHearths.every((o: any) => centerDist(o.r, r) >= kmR * 0.07))
                        nwHearths.push({ r, q: v / top });
                }
                nwHearths.forEach((hh: any, i: any) => {
                    const t3 = 2750 + 420 * i + 360 * (1 - hh.q) + 240 * rnd(), t4 = t3 + 800 + 400 * rnd(), t5 = i === 0 && hh.q > 0.55 ? Math.max(t4 + 500, 4300 + 150 * rnd()) : INF; // 比旧大陆晚上千年
                    const T = [0, 0, Math.min(1700, t3 - 700), t3, t4, t5], RAD = [0, 0, 0, 1, 1, 2]; /* 城邦、王国只在核心河谷一带 */
                    hh.start = t3;
                    const hop = new Map([[hh.r, 0]]), q = [hh.r];
                    for (let k = 0; k < q.length; k++) {
                        const a = q[k], d: any = hop.get(a);
                        if (d >= 6)
                            continue;
                        neighbors(a, (n: any, ed: any) => { if (ed.sea || hop.has(n) || R.newW[n] < 0.5 || !habitable(n) || R.landComp[n] !== R.landComp[hh.r])
                            return; hop.set(n, d + 1); q.push(n); });
                    }
                    for (const [r, d] of hop) {
                        for (let st = 2; st <= 5; st++) {
                            if (!(T[st] < INF) || d > Math.max(RAD[st], st === 2 ? 8 : 0))
                                continue;
                            const i0 = st * NN + r, y = T[st] + 70 * d + 40 * rnd();
                            if (y < Y[i0]) {
                                Y[i0] = y;
                                src[i0] = hh.r;
                            }
                        }
                        nwNative[r] = 1;
                    }
                    for (const [r] of hop)
                        for (let st = 2; st <= 8; st++) {
                            const i0 = st * NN + r;
                            if (Y[i0] < INF && Y[i0] < Y[(st - 1) * NN + r] + 30)
                                Y[i0] = Y[(st - 1) * NN + r] + 30;
                        }
                });
            }
        }
        // ---------- 3. 古老文明还是古文明 ----------
        const hearthR = h.civSeeds.map((s: any) => R.regionOf[s.cell]);
        const usedLib = new Set(h.civLib.map((l: CultureLibraryInput) => l.id));
        const pickName = (lib: CultureLibraryInput, key: string, n?: number) => {
            const list = (lib.n && lib.n[key]) || [];
            for (const nm of list)
                if ((!n || nm.length <= n) && !used.has(nm)) {
                    used.add(nm);
                    return nm;
                }
            return G.NameGen.make(lib, key === 'states' ? 'state' : key === 'cities' ? 'city' : 'other', used, rnd, n ? { maxLen: n } : null);
        };
        const worldLibs = h.LIBS && h.LIBS.length ? h.LIBS : h.civLib; // 只用这个世界选用的文化库
        const origins = opt.cfg?.speciesLibraries?.length || opt.cfg?.reservedCultures?.length
            ? G.HumanAnchors.socialOrigins(G.HumanRules.species(opt.cfg), worldLibs, h.seed ^ 0x70c13a, opt.cfg) : null;
        const ancient: { name: string; short: string; species: string; lib: unknown; libId: string; libObj: CultureLibraryInput; type: string; typeLabel: string; cradle: number; fall: number; zone: number[]; successor: number; titles: unknown; ages: Float64Array }[] = [];
        const ancientOf = new Int16Array(NN).fill(-1), ancientEnd = new Float64Array(NN);
        const civStart = new Float64Array(nCiv).fill(INF), civCradle = new Int16Array(nCiv).fill(-1);
        cradles.forEach((cr: { region: number; valley: number[]; civ?: number; ancient?: number }, ci: number) => {
            const c0 = R.civ[cr.region];
            const hr = c0 >= 0 ? hearthR[c0] : 0;
            const living = c0 >= 0 && h.civSpecies[c0] === opt.origin.founder[cr.region] && (cr.valley.includes(hr) || centerDist(hr, cr.region) < 800);
            if (living) {
                cr.civ = c0;
                cr.ancient = -1;
                civCradle[c0] = ci;
                return;
            }
            // 古文明：在摇篮点亮、称霸，之后被后来的文明征服同化
            const type: OriginCategory = typeOf(cr.region) === 'pastoral' ? 'agrarian' : typeOf(cr.region);
            const cradleGeo: OriginGeoContext = {
                newWorld: false,
                natural: type,
                fit: {
                    agrarian: 1,
                    maritime: R.coast[cr.region] ? 0.65 : 0,
                    highland: R.eN[cr.region] >= 0.185 ? 0.55 : 0,
                    pastoral: 0,
                    tribal: 0.15,
                    'new-world': 0
                },
                softFit: {
                    agrarian: 1,
                    maritime: R.coast[cr.region] ? 0.7 : 0.1,
                    highland: 0.3,
                    pastoral: 0.05,
                    tribal: 0.2,
                    'new-world': 0
                }
            };
            // 优先：本世界选用、尚未被现存文明占用的同类文化库；其次任一未占用的库；都没有就沿用继承者的库（古今同一风格的名称）
            const founder = opt.origin.founder[cr.region], social = origins?.sample(founder, cr.region, undefined, cradleGeo);
            const allowed: CultureLibraryInput[] = origins ? origins.available(founder, cr.region, cradleGeo) : worldLibs;
            const successor = c0 >= 0 ? h.civLib[c0] : h.civLib[0];
            const template = (social && allowed.find(l => l.id === social.id))
                || allowed.find(l => l.cat === type && !usedLib.has(l.id))
                || allowed.find(l => !usedLib.has(l.id) && l.cat !== 'new-world' && l.cat !== 'pastoral')
                || allowed.find(l => !usedLib.has(l.id) && l.cat !== 'new-world')
                || (origins ? allowed.find(l => successor && l.id === successor.id) || allowed[0] || successor : successor)
                || worldLibs[0];
            if (!template) return;
            const lib = social ? {...template, social} : template;
            usedLib.add(lib.id);
            const nm = pickName(lib, 'states', 3);
            const zone = [];
            const t3 = Y[3 * NN + cr.region];
            for (let r = 1; r <= nR; r++) {
                const sr = src[3 * NN + r];
                if ((inCradle[sr] === ci) && Y[3 * NN + r] - t3 <= 520 && R.landComp[r] === R.landComp[cr.region])
                    zone.push(r);
            }
            zone.sort((a, b) => Y[3 * NN + a] - Y[3 * NN + b]);
            zone.length = Math.min(zone.length, 45);
            for (const r of cr.valley)
                if (!zone.includes(r))
                    zone.push(r);
            const peakHi = Math.max(0, E - 900);
            const peak = Math.min(Y[5 * NN + cr.region], peakHi);
            const fallHi = Math.max(200, E - 600);
            const fallLo = Math.min(Y[4 * NN + cr.region] + 300, fallHi);
            const fall = clamp(peak + 250 + 450 * rnd(), fallLo, fallHi);
            const a = { name: nm + '文明', short: nm, species: h.speciesLibraries[opt.origin.founder[cr.region]].id, lib: lib.label, libId: lib.id, libObj: lib, type, typeLabel: TYPE_LABEL[type], cradle: ci, fall, zone, successor: c0,
                titles: titlesOf(lib, type), ages: new Float64Array(9).fill(INF) };
            ancient.push(a);
            cr.ancient = ancient.length - 1;
            cr.civ = c0;
            zone.forEach(r => { if (ancientOf[r] < 0) {
                ancientOf[r] = ancient.length - 1;
                ancientEnd[r] = fall + 35 * Math.max(0, Math.round(centerDist(r, cr.region) / 250));
            } });
        });
        // ---------- 4. 终点：各时代的发展上限；荒野地带（人文推演判为边疆的地方）停留在部落 ----------
        const stageAt = (r: number, y: number) => { let s = 0; for (let k = 1; k <= 8; k++)
            if (Y[k * NN + r] <= y)
                s = k; return s; };
        const finalStage = new Int8Array(NN);
        const setStage = (r: number, fs: number, ref: number) => {
            for (let s = 1; s <= 8; s++) {
                const i = s * NN + r;
                if (s > fs) {
                    Y[i] = INF;
                    continue;
                }
                const lo = s === 1 ? 0 : Y[(s - 1) * NN + r] + 30;
                if (Y[i] >= E - (fs - s + 1) * 20) {
                    const target = ref && ref !== r && Y[s * NN + ref] < E ? Y[s * NN + ref] + 120 + 60 * rnd() : E - (fs - s + 1) * 140;
                    Y[i] = Math.min(E - (fs - s + 1) * 20, target);
                }
                if (Y[i] < lo)
                    Y[i] = lo;
            }
            finalStage[r] = fs;
        };
        // 现在的政治地图由历史决定（apply.js），这里不再按它约束发展阶段；只保留各时代的上限与荒野地带（自然条件）的上限
        for (let r = 1; r <= nR; r++) {
            if (R.country[r] < 0 && !(habitable(r) && R.civ[r] >= 0) && !(nwNative[r] && stageAt(r, E) >= 3)) {
                const fs = Math.min(2, stageAt(r, E));
                setStage(r, habitable(r) ? Math.max(1, fs) : 0, 0);
                continue;
            }
            for (let s2 = maxStage + 1; s2 <= 8; s2++)
                Y[s2 * NN + r] = INF;
            finalStage[r] = stageAt(r, E);
        }
        // 思潮与终局的阶段对齐：必需思潮不晚于进入该阶段，阶段未到则未接纳；远洋航海须先到封建阶段；超出这个时代的思潮尚未出现
        for (let k = 0; k < nI; k++) {
            const I = IDEAS[k], A = IA.subarray(k * NN, (k + 1) * NN);
            if (I.s > maxStage || ideaBorn[k] > E) {
                A.fill(INF);
                ideaBorn[k] = INF;
                continue;
            }
            for (let r = 1; r <= nR; r++) {
                if (I.opt) {
                    const y6 = Y[(I.s - 1) * NN + r];
                    A[r] = y6 >= INF ? INF : Math.max(A[r], y6 + 60);
                    continue;
                }
                const ys = Y[I.s * NN + r];
                A[r] = ys >= INF ? INF : Math.max(ideaBorn[k], Math.min(A[r], ys));
            }
            let b = INF;
            for (const o of ideaOrigins[k])
                if (A[o] < b)
                    b = A[o];
            for (let r = 1; r <= nR; r++)
                if (A[r] < b)
                    b = A[r];
            ideaBorn[k] = b;
        }
        // ---------- 5. 文明（文化）的形成与传播 ----------
        const civArea = new Float64Array(nCiv), costs: any = Array.from({ length: nCiv }, () => []);
        for (let r = 1; r <= nR; r++) {
            const c = R.civ[r];
            if (c < 0)
                continue;
            civArea[c] += R.area[r];
            costs[c].push(R.civCost[r]);
        }
        const q90 = costs.map((a: any) => { if (!a.length)
            return 1; a.sort((x: any, y: any) => x - y); return Math.max(1e-6, a[Math.floor(a.length * 0.9)]); });
        for (let c = 0; c < nCiv; c++) {
            const hr = hearthR[c];
            if (!hr)
                continue;
            civStart[c] = civCradle[c] >= 0 ? Y[NN + hr] : Math.max(0, Math.min(Y[2 * NN + hr], E - 900) - 150);
        }
        const civArr = new Float64Array(NN).fill(INF);
        for (let c = 0; c < nCiv; c++) {
            const span = clamp(Math.sqrt(civArea[c]) / 1.4, 300, 2400);
            let mx = 0;
            const list = [];
            for (let r = 1; r <= nR; r++)
                if (R.civ[r] === c) {
                if (opt.origin.founder[r] !== h.civSpecies[c]) continue;
                    let a = civStart[c] + clamp(R.civCost[r] / q90[c], 0, 1.4) * span;
                    if (ancientOf[r] >= 0)
                        a = Math.max(a, ancientEnd[r]);
                    list.push([r, a]);
                    if (a > mx)
                        mx = a;
                }
            const lim = E - 120, k = mx > lim && mx > civStart[c] ? (lim - civStart[c]) / (mx - civStart[c]) : 1;
            for (const [r, a] of list)
                civArr[r] = ancientOf[r] >= 0 ? Math.min(lim, Math.max(ancientEnd[r], civStart[c] + (a - civStart[c]) * k)) : civStart[c] + (a - civStart[c]) * k;
        }
        // ---------- 6. 宗教：创立与传播 ----------
        const nRel = opt.religions ? opt.religions.length : h.relSeeds.length;
        const relOrigin = h.relSeeds.map((c: any) => R.regionOf[c]);
        const relDist = (o: number) => {
            const d = new Float64Array(NN).fill(INF);
            if (!o)
                return d;
            const hp = new Heap(NN * 2);
            d[o] = 0;
            hp.push(o, 0);
            while (hp.n) {
                const a = hp.pop(), c = hp.top;
                if (c !== d[a])
                    continue;
                for (let k = off[a]; k < off[a + 1]; k++) {
                    const b = nbr[k], ed = edges[eid[k]];
                    const w = ed.km * (ed.sea ? 1.6 : 1 + 0.3 * Math.min(4, ed.rough));
                    if (c + w < d[b]) {
                        d[b] = c + w;
                        hp.push(b, c + w);
                    }
                }
            }
            return d;
        };
        const relFounded = new Float64Array(nRel), relD: Float64Array[] = [];
        const relHi = Math.max(200, E - 1100);
        const relLo = Math.min(800, relHi);
        for (let f = 0; f < nRel; f++) {
            const o = relOrigin[f];
            const t = o ? Math.min(Y[3 * NN + o], Y[4 * NN + o] - 150) : E / 2;
            relFounded[f] = clamp((t < INF ? t : E * 0.55) + 120 + 520 * rnd(), relLo, relHi); /* 世界性宗教多兴起于古典到中世纪 */
            relD.push(relDist(o));
        }
        const VREL = 2.2;
        const relArr = new Float64Array(NN).fill(INF), relPrev = new Int16Array(NN).fill(-1), relPrevArr = new Float64Array(NN).fill(INF);
        const rawArr = (f: number, r: number) => relFounded[f] + relD[f][r] / VREL;
        // 每个宗教在各自终点区块上的最晚到达不得晚于现在
        const relScale = new Float64Array(nRel).fill(1);
        for (let f = 0; f < nRel; f++) {
            let mx = 0;
            for (let r = 1; r <= nR; r++)
                if (R.rel[r] === f || R.relRaw[r] === f) {
                    const a = rawArr(f, r);
                    if (a < INF && a > mx)
                        mx = a;
                }
            const lim = E - 40;
            if (mx > lim)
                relScale[f] = (lim - relFounded[f]) / Math.max(1, mx - relFounded[f]);
        }
        const arrive = (f: number, r: number) => { const a = rawArr(f, r); return a >= INF ? E - 40 : relFounded[f] + (a - relFounded[f]) * relScale[f]; };
        for (let r = 1; r <= nR; r++) {
            const f = R.rel[r];
            if (f < 0)
                continue;
            relArr[r] = arrive(f, r);
            const g = R.relRaw[r];
            if (g >= 0 && g !== f) {
                const pa = arrive(g, r);
                if (pa < relArr[r] - 60) {
                    relPrev[r] = g;
                    relPrevArr[r] = pa;
                }
                else
                    relArr[r] = Math.max(relArr[r], Math.min(E - 30, pa + 150));
            }
        }
        // ---------- 7. 各文明的阶段年表（脉络带） ----------
        const civAges = Array.from({ length: nCiv }, () => new Float64Array(9).fill(INF));
        for (let r = 1; r <= nR; r++) {
            const c = R.civ[r];
            if (c < 0)
                continue;
            for (let s = 1; s <= 8; s++) {
                const y = Math.max(Y[s * NN + r], civArr[r]);
                if (y < civAges[c][s])
                    civAges[c][s] = y;
            }
        }
        for (let c = 0; c < nCiv; c++)
            for (let s = 1; s <= 8; s++)
                if (civAges[c][s] > E)
                    civAges[c][s] = INF;
        ancient.forEach(a => { for (const r of a.zone)
            for (let s = 1; s <= 8; s++) {
                const y = Y[s * NN + r];
                if (y < a.fall && y < a.ages[s])
                    a.ages[s] = y;
            } });
        // 所有可观察的形成/传播门槛使用同一月份；保留演算实数的先后，不提前触发。
        const monthly = (values: Float64Array): void => { for (let i = 0; i < values.length; i++)
            if (values[i] < INF)
                values[i] = G.HistoryDate.ceil(values[i]); };
        for (const values of [Y, IA, ideaBorn, civStart, civArr, relFounded, relArr, relPrevArr, ancientEnd, ...civAges])
            monthly(values);
        for (const a of ancient) {
            a.fall = G.HistoryDate.ceil(a.fall);
            monthly(a.ages);
        }
        // ---------- 8. 编年史 ----------
        const regionName = (r: number) => { const cs = R.cities[r]; if (cs.length) {
            let b = cs[0];
            for (const k of cs)
                if (h.settlements[k].score > h.settlements[b].score)
                    b = k;
            return h.settlements[b].name;
        } return ''; };
        const stageNamesOf = stageNamesFor(civType, h.civLib);
        const SN = stageNamesOf;
        cradles.forEach((cr: any, ci: any) => {
            if (!cr.river) {
                const lib = cr.ancient >= 0 ? ancient[cr.ancient].libObj : h.civLib[Math.max(0, cr.civ)];
                let rv = pickName(lib, 'rivers');
                if (!/[河江水川溪]$/.test(rv) && !/[a-zA-Z]/.test(rv))
                    rv += '河';
                cr.river = rv;
            }
            const label = cr.river + '流域';
            cr.name = label;
            const who = cr.ancient >= 0 ? ancient[cr.ancient].name : (cr.civ >= 0 ? opt.cultureNames[cr.civ] : '');
            const settlers=h.speciesLibraries[opt.origin.founder[cr.region]];
            ev(Y[NN + cr.region], 'cradle', `${label}的${settlers.label}先民始营农耕村落，${who}肇基于此`, cr.region, { cradle: ci });
            const t3 = Y[3 * NN + cr.region];
            if (t3 < INF)
                ev(t3, 'city', `${label}始有城邦${regionName(cr.region) ? '，' + regionName(cr.region) + '即其一' : ''}`, cr.region, { cradle: ci });
        });
        ancient.forEach((a, ai) => {
            const cr = cradles[a.cradle];
            if (a.ages[4] < INF)
                ev(a.ages[4], 'kingdom', `${a.name}一统${cr.name}诸城，始建王国`, cr.region, { ancient: ai });
            if (a.ages[5] < INF)
                ev(a.ages[5], 'empire', `${a.name}步入帝国时代`, cr.region, { ancient: ai });
            const succ = a.successor >= 0 ? opt.cultureNames[a.successor] : '后来者';
            ev(a.fall, 'fall', `${a.name}衰亡，${succ}继兴于故地`, cr.region, { ancient: ai });
        });
        for (let c = 0; c < nCiv; c++) {
            const nm = opt.cultureNames[c], sn = SN(c), hr = hearthR[c];
            if (civCradle[c] < 0 && civStart[c] < INF)
                ev(civStart[c], 'civ', `${nm}肇兴于${regionName(hr) || '故土'}一带（${h.speciesLibraries[h.civSpecies[c]].label} · ${TYPE_LABEL[civType[c]]}文明）`, hr, { civ: c });
            for (const s of [3, 4, 5, 6, 7, 8]) {
                if (s > maxStage || civAges[c][s] >= INF)
                    continue;
                let r0 = hr, by = INF;
                for (let r = 1; r <= nR; r++)
                    if (R.civ[r] === c) {
                        const y = Math.max(Y[s * NN + r], civArr[r]);
                        if (y < by) {
                            by = y;
                            r0 = r;
                        }
                    }
                ev(civAges[c][s], 'stage', `${nm}迈入${sn[s]}阶段`, r0, { civ: c, stage: s });
            }
        }
        for (let f = 0; f < nRel; f++) {
            const o = relOrigin[f];
            const nm = opt.religions ? opt.religions[f].name : '宗教' + f;
            ev(relFounded[f], 'religion', `${nm}创立于${regionName(o) || '某地'}`, o, { religion: f });
        }
        events.sort((a, b) => a.year - b.year || a.r - b.r);
        // ---------- 9. 时代刻度：每 25 年取“已有人居的世界”中最先进的 20% 人口所处的阶段 ----------
        const step = 25, nS = Math.floor(E / step) + 1, samples = new Uint8Array(nS);
        let eraStep = step, eraAt = samples;
        {
            const inhabited: number[] = [];
            for (let r = 1; r <= nR; r++)
                if (R.weight[r] > 0)
                    inhabited.push(r);
            const reachedAt = (y: number, next: number, remaining: number) => {
                let total = 0, reached = 0;
                for (const r of inhabited) {
                    const s = stageAt(r, y);
                    if (!s) continue;
                    total += R.weight[r];
                    if (s >= next) reached += R.weight[r];
                }
                // 末段 300 年只逐步降低目标时代的门槛，仍须有地区实际抵达，不倒填年份。
                const share = next === maxStage ? 0.2 * Math.min(1, remaining / 300) : 0.2;
                return reached > 0 && reached >= total * share;
            };
            const last = (nS - 1) * step;
            for (let k = 0; k < nS; k++) {
                const y = k * step, previous = k ? samples[k - 1] : 0;
                // 每次只判断下一时代。已达更高阶段的地区也计入，不能跳过中间时代。
                samples[k] = previous < maxStage && reachedAt(y, previous + 1, last - y) ? previous + 1 : previous;
            }
            // 若首批地区在最后一个整刻度之后才达标，逐年核实末段。只细化索引，不改动此前的时代起点。
            if (last < E && samples[nS - 1] + 1 === maxStage && reachedAt(E, maxStage, 0)) {
                let start = last + 1;
                while (start < E && !reachedAt(start, maxStage, E - start)) start++;
                eraStep = 1;
                eraAt = Uint8Array.from({ length: E + 1 }, (_, y) => y >= start ? maxStage : samples[Math.floor(y / step)]);
            }
        }
        return {
            IDEAS, ideaA: IA, ideaBorn, ideaOrigins, settlementYear, settlementFrom: incoming, NAV, STEAM, nwHearths, E, maxStage, Y, NN, civType, civStart, civArr, civAges, hearthR, ancient, ancientOf, ancientEnd, cradles, score, finalStage,
            relFounded, relOrigin, relArr, relPrev, relPrevArr, events, eraStep, eraAt,
            STAGE_KEYS, STAGE_NAME, stageNamesOf, GENERIC, ERA_NAME, TYPE_LABEL, titlesOf, usedNames: used
        };
    }
    G.HistoryDawn = { run, titlesOf, stageNamesFor, STAGE_NAME, ERA_NAME, TYPE_LABEL, GENERIC };
})(typeof self !== 'undefined' ? self : this);
