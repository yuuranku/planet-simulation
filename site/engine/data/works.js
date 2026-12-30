/* 重大工程原型库（1.6.6 · 历史因果层）
 * 22 项重大工程，覆盖 水利(9) · 交通(7) · 防御(3) · 垦殖(3)。
 * 尺度分为四类：
 *   line  — 宏观线状工程（大运河、地峡运河、长城、烽燧线、驰道、栈道、铁路、大河堤防、海塘、海防线）
 *   area  — 面状工程（灌溉渠系、坎儿井网、围海圩田、梯田群、排干沼泽、屯田区）
 *   point — 点状工程（大坝、大桥、穿山隧道）
 *   micro — 城域微工程（引水渡槽、堤道、大防波堤，世界图标示在城侧，城图内精细绘制）
 * 历史数值反哺字段 effect 供 core/history/works-sim.js 在 polity.js 主循环内实时应用。 */
(function (G) {
    'use strict';

    const WORK_CATS = {
        water:     { id: 'water',     name: '水利', col: '#255d87', fill: 'rgba(37,93,135,0.16)', desc: '运河、灌溉、堤防与海塘' },
        transport: { id: 'transport', name: '交通', col: '#9c5627', fill: 'rgba(156,86,39,0.15)', desc: '驰道、栈道、铁路与跨川大桥' },
        defense:   { id: 'defense',   name: '防御', col: '#45494e', fill: 'rgba(69,73,78,0.16)',  desc: '长城、烽燧线与海防卫所' },
        reclaim:   { id: 'reclaim',   name: '垦殖', col: '#3f7349', fill: 'rgba(63,115,73,0.16)', desc: '梯田、圩田、排沼与边疆屯田' }
    };

    const WORK_PROTOS = [
        // ---------- 水利 (9) ----------
        {
            id: 'work-grand-canal', name: '大运河', cat: 'water', geom: 'line', style: 'canal', glyph: 'workCanal',
            stage: [5, 8], ideas: ['bureau'], civ: { agrarian: 1.6, maritime: 1.1, pastoral: 0.25 },
            motive: ['unify', 'capital', 'prosper', 'hegemony'],
            years: [18, 55], labor: 'huge', maxSegs: 4, extendable: true,
            effect: { carry: 0.12, flood: 0.12, drought: 0.18, speed: 0.58, border: 0, coast: 0, unrestBuild: 0.11, breachRisk: 0.08 },
            suffix: '运河',
            desc: '贯通两大流域的人工水道，南北漕粮与政令皆赖以通达。',
            prestige: 95
        },
        {
            id: 'work-isthmus-canal', name: '地峡运河', cat: 'water', geom: 'line', style: 'canal', glyph: 'workCanal',
            stage: [8, 8], ideas: ['navigation', 'manufactory'], civ: { maritime: 1.8, agrarian: 1.1, pastoral: 0.2 },
            motive: ['prosper', 'hegemony', 'unify'],
            years: [10, 28], labor: 'huge', maxSegs: 1, extendable: false,
            effect: { carry: 0.10, flood: 0, drought: 0, speed: 0.42, border: 0, coast: 0, unrestBuild: 0.06, breachRisk: 0.03 },
            suffix: '地峡运河',
            desc: '凿穿狭窄地峡，沟通两片大洋，远洋船只从此免去绕行大陆的万里航程。',
            prestige: 98
        },
        {
            id: 'work-irrigation', name: '灌溉渠系', cat: 'water', geom: 'area', style: 'irrig', glyph: 'workIrrig',
            stage: [3, 8], ideas: ['walls'], civ: { agrarian: 1.7, highland: 0.9, pastoral: 0.3 },
            motive: ['disaster_drought', 'disaster_flood', 'prosper', 'unify'],
            years: [10, 30], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.22, flood: 0.18, drought: 0.42, speed: 1, border: 0, coast: 0, unrestBuild: 0.03, breachRisk: 0.10 },
            suffix: '灌区',
            desc: '开渠引大河之水灌溉旱原，干涸的河谷平野由此化为千里粮仓。',
            prestige: 76
        },
        {
            id: 'work-qanat', name: '坎儿井网', cat: 'water', geom: 'area', style: 'qanat', glyph: 'workIrrig',
            stage: [4, 8], ideas: ['iron'], civ: { agrarian: 1.2, pastoral: 1.1, highland: 1.3 },
            motive: ['disaster_drought', 'prosper'],
            years: [15, 45], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.18, flood: 0, drought: 0.46, speed: 1, border: 0, coast: 0, unrestBuild: 0.02, breachRisk: 0.02 },
            suffix: '坎儿井',
            desc: '自山前冲积扇掘竖井、连暗渠，引雪水在地下潜行数十里，免受烈日蒸发，在荒漠中养活繁盛的绿洲。',
            prestige: 72
        },
        {
            id: 'work-levee', name: '大河堤防', cat: 'water', geom: 'line', style: 'levee', glyph: 'workLevee',
            stage: [4, 8], ideas: ['walls'], civ: { agrarian: 1.6, maritime: 1.0, pastoral: 0.3 },
            motive: ['disaster_flood', 'prosper', 'unify'],
            years: [12, 35], labor: 'large', maxSegs: 3, extendable: true,
            effect: { carry: 0.14, flood: 0.50, drought: 0.06, speed: 0.94, border: 0, coast: 0, unrestBuild: 0.06, breachRisk: 0.28 },
            suffix: '河堤',
            desc: '沿大河下游两岸绵延千里的夯土石堤，束水归槽，护住两岸百万生民；一旦乱世失修，便易决口成灾。',
            prestige: 78
        },
        {
            id: 'work-seawall', name: '海塘', cat: 'water', geom: 'line', style: 'seawall', glyph: 'workLevee',
            stage: [5, 8], ideas: ['iron'], civ: { agrarian: 1.3, maritime: 1.6, pastoral: 0.2 },
            motive: ['disaster_flood', 'prosper'],
            years: [15, 40], labor: 'large', maxSegs: 2, extendable: true,
            effect: { carry: 0.12, flood: 0.42, drought: 0, speed: 0.96, border: 0, coast: 0.12, unrestBuild: 0.05, breachRisk: 0.20 },
            suffix: '海堤',
            desc: '以巨石铁榫沿低平海岸砌成的捍海长堤，挡住风暴大潮，护卫堤内良田与盐场。',
            prestige: 75
        },
        {
            id: 'work-polder', name: '围海圩田', cat: 'water', geom: 'area', style: 'polder', glyph: 'workPolder',
            stage: [5, 8], ideas: ['coin'], civ: { maritime: 1.9, agrarian: 1.3, pastoral: 0.1 },
            motive: ['prosper', 'hegemony'],
            years: [20, 60], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.24, flood: 0.25, drought: 0.10, speed: 1, border: 0, coast: 0.08, unrestBuild: 0.03, breachRisk: 0.22 },
            suffix: '圩田',
            desc: '在浅海与潮滩上筑堤排水、洗去盐卤，围出阡陌方正的肥沃低田。',
            prestige: 77
        },
        {
            id: 'work-dam', name: '大坝', cat: 'water', geom: 'point', style: 'point', glyph: 'workDam',
            stage: [4, 8], ideas: ['iron'], civ: { agrarian: 1.4, highland: 1.3, pastoral: 0.4 },
            motive: ['disaster_flood', 'disaster_drought', 'prosper'],
            years: [10, 28], labor: 'large', maxSegs: 1, extendable: false,
            effect: { carry: 0.15, flood: 0.45, drought: 0.32, speed: 1, border: 0, coast: 0, unrestBuild: 0.05, breachRisk: 0.26 },
            suffix: '大坝',
            desc: '横截峡谷急流的巨型石坝，蓄水以抗旱，削峰以防洪；一旦溃决，下游尽成泽国。',
            prestige: 80
        },
        {
            id: 'work-aqueduct', name: '引水渡槽', cat: 'water', geom: 'micro', style: 'aqueduct', glyph: 'workAqueduct',
            stage: [3, 8], ideas: ['walls'], civ: { agrarian: 1.3, maritime: 1.2, highland: 1.1 },
            motive: ['prosper', 'capital', 'companion'],
            years: [8, 22], labor: 'small', maxSegs: 1, extendable: false,
            effect: { carry: 0.10, flood: 0, drought: 0.25, speed: 1, border: 0, coast: 0, unrestBuild: 0.02, breachRisk: 0.04 },
            suffix: '渡槽',
            desc: '跨越河谷的连拱石砌渡槽，把数里外的山泉源源送入城中浴场、宫苑与民井。',
            prestige: 70
        },

        // ---------- 交通 (7) ----------
        {
            id: 'work-imperial-road', name: '驰道', cat: 'transport', geom: 'line', style: 'road', glyph: 'workRoad',
            stage: [5, 8], ideas: ['bureau'], civ: { agrarian: 1.5, highland: 1.1, pastoral: 0.6 },
            motive: ['unify', 'imperium', 'hegemony', 'capital'],
            years: [10, 32], labor: 'large', maxSegs: 4, extendable: true,
            effect: { carry: 0.06, flood: 0, drought: 0.08, speed: 0.72, border: 0, coast: 0, unrestBuild: 0.07, breachRisk: 0 },
            suffix: '驰道',
            desc: '以碎石夯实路基、条石铺面的宽阔官道，车轨划一，驿站相望，诏令与兵马旬日之间可达边陲。',
            prestige: 84
        },
        {
            id: 'work-plank-road', name: '栈道', cat: 'transport', geom: 'line', style: 'plank', glyph: 'workRoad',
            stage: [4, 8], ideas: ['iron'], civ: { highland: 1.8, agrarian: 1.1, pastoral: 0.5 },
            motive: ['unify', 'prosper', 'capital'],
            years: [10, 26], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.05, flood: 0, drought: 0, speed: 0.65, border: 0, coast: 0, unrestBuild: 0.05, breachRisk: 0.05 },
            suffix: '栈道',
            desc: '在万仞峭壁上凿孔架木、悬空而行的险道，穿越崇山阻隔，把山后偏远之地纳入治下。',
            prestige: 76
        },
        {
            id: 'work-railway', name: '铁路干线', cat: 'transport', geom: 'line', style: 'rail', glyph: 'workRail',
            stage: [8, 8], ideas: ['manufactory'], civ: { agrarian: 1.3, maritime: 1.5, highland: 1.0 },
            motive: ['prosper', 'hegemony', 'unify'],
            years: [6, 18], labor: 'large', maxSegs: 1, extendable: false,
            effect: { carry: 0.14, flood: 0, drought: 0.12, speed: 0.38, border: 0, coast: 0, unrestBuild: 0.03, breachRisk: 0 },
            suffix: '铁路',
            desc: '蒸汽机车往返于沿线城站之间，把工场货物与旅客送往邻城。',
            prestige: 92
        },
        {
            id: 'work-causeway', name: '跨湖堤道', cat: 'transport', geom: 'micro', style: 'causeway', glyph: 'workBridge',
            stage: [3, 8], ideas: ['walls'], civ: { agrarian: 1.3, 'new-world': 1.8, maritime: 1.2 },
            motive: ['capital', 'companion', 'prosper'],
            years: [8, 22], labor: 'medium', maxSegs: 1, extendable: false,
            effect: { carry: 0.08, flood: 0.10, drought: 0, speed: 0.78, border: 0.12, coast: 0, unrestBuild: 0.03, breachRisk: 0.08 },
            suffix: '堤道',
            desc: '以木桩与块石填湖筑成的笔直长堤，连通湖畔城池与对岸，中设活动木桥，既便行船，又利守城。',
            prestige: 74
        },
        {
            id: 'work-breakwater', name: '大防波堤', cat: 'transport', geom: 'micro', style: 'breakwater', glyph: 'workLevee',
            stage: [4, 8], ideas: ['coin'], civ: { maritime: 1.9, agrarian: 1.0, pastoral: 0.1 },
            motive: ['prosper', 'hegemony', 'companion'],
            years: [10, 26], labor: 'medium', maxSegs: 1, extendable: false,
            effect: { carry: 0.09, flood: 0.15, drought: 0, speed: 0.88, border: 0, coast: 0.20, unrestBuild: 0.02, breachRisk: 0.06 },
            suffix: '防波堤',
            desc: '伸入外海的巨石长堤，在风浪险恶的平直海岸上围出一座可泊百船的深水良港。',
            prestige: 73
        },
        {
            id: 'work-bridge', name: '跨川大桥', cat: 'transport', geom: 'point', style: 'point', glyph: 'workBridge',
            stage: [4, 8], ideas: ['walls'], civ: { agrarian: 1.3, maritime: 1.2, highland: 1.2 },
            motive: ['prosper', 'unify', 'capital'],
            years: [6, 18], labor: 'small', maxSegs: 1, extendable: false,
            effect: { carry: 0.04, flood: 0, drought: 0, speed: 0.78, border: 0, coast: 0, unrestBuild: 0.01, breachRisk: 0.06 },
            suffix: '大桥',
            desc: '横跨大河主流的多孔石拱桥或铁索长桥，两岸往来从此不再受摆渡与风浪之阻。',
            prestige: 71
        },
        {
            id: 'work-tunnel', name: '穿山隧道', cat: 'transport', geom: 'point', style: 'point', glyph: 'workTunnel',
            stage: [5, 8], ideas: ['iron'], civ: { highland: 1.7, agrarian: 1.1, maritime: 0.9 },
            motive: ['prosper', 'unify'],
            years: [12, 30], labor: 'medium', maxSegs: 1, extendable: false,
            effect: { carry: 0.04, flood: 0, drought: 0, speed: 0.62, border: 0, coast: 0, unrestBuild: 0.03, breachRisk: 0.03 },
            suffix: '隧道',
            desc: '以铁凿火烧或黑火药凿通山岭的地下通道，昔日难越的山梁从此化为坦途。',
            prestige: 74
        },

        // ---------- 防御 (3) ----------
        {
            id: 'work-great-wall', name: '长城', cat: 'defense', geom: 'line', style: 'wall', glyph: 'workWall',
            stage: [4, 7], ideas: ['walls'], optIdeas: ['conscript', 'fubing'], civ: { agrarian: 1.8, highland: 1.1, pastoral: 0.05 },
            motive: ['frontier_nomad', 'unify', 'imperium'],
            years: [20, 65], labor: 'huge', maxSegs: 5, extendable: true,
            effect: { carry: 0, flood: 0, drought: 0, speed: 0.92, border: 0.50, coast: 0, unrestBuild: 0.12, breachRisk: 0 },
            suffix: '长城',
            desc: '因山就势、绵延千里的砖石夯土长墙与座座雄关，把农耕之地与草原骑兵隔在两侧。',
            prestige: 98
        },
        {
            id: 'work-beacon-line', name: '烽燧线', cat: 'defense', geom: 'line', style: 'beacon', glyph: 'workWall',
            stage: [3, 7], ideas: ['walls'], civ: { agrarian: 1.4, highland: 1.3, pastoral: 0.2 },
            motive: ['frontier_nomad', 'prosper'],
            years: [6, 18], labor: 'small', maxSegs: 4, extendable: true,
            effect: { carry: 0, flood: 0, drought: 0, speed: 0.95, border: 0.26, coast: 0, unrestBuild: 0.02, breachRisk: 0 },
            suffix: '烽火台',
            desc: '每隔十里筑于高岗之上的烽火台，连成一线，昼燃狼烟，夜举烽火，数个时辰内便能把敌情传到数千里外的军府。',
            prestige: 68
        },
        {
            id: 'work-coast-defense', name: '海防线', cat: 'defense', geom: 'line', style: 'coastdef', glyph: 'workWall',
            stage: [6, 8], ideas: ['mercenary'], optIdeas: ['gunpowder'], civ: { agrarian: 1.4, maritime: 1.5, pastoral: 0.1 },
            motive: ['coastal_raid', 'hegemony'],
            years: [10, 26], labor: 'medium', maxSegs: 3, extendable: true,
            effect: { carry: 0, flood: 0, drought: 0, speed: 0.96, border: 0, coast: 0.42, unrestBuild: 0.04, breachRisk: 0 },
            suffix: '海防线',
            desc: '沿多事海岸依次排布的卫所堡垒与岸防炮台，扼守湾口与岛隘，抵御跨海劫掠与舰队登陆。',
            prestige: 75
        },

        // ---------- 垦殖 (3) ----------
        {
            id: 'work-terraces', name: '梯田群', cat: 'reclaim', geom: 'area', style: 'terrace', glyph: 'workTerrace',
            stage: [3, 8], ideas: ['walls'], civ: { highland: 2.0, agrarian: 1.4, 'new-world': 1.5, pastoral: 0.15 },
            motive: ['pop_pressure', 'prosper'],
            years: [25, 80], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.20, flood: 0.12, drought: 0.15, speed: 1, border: 0, coast: 0, unrestBuild: 0.01, breachRisk: 0 },
            suffix: '梯田',
            desc: '山民世代顺等高线削坡筑埂，层层叠叠铺满山坡的田地。梯田蓄水保土，几乎不随王朝兴亡而荒废。',
            prestige: 79
        },
        {
            id: 'work-marsh-drain', name: '排干沼泽', cat: 'reclaim', geom: 'area', style: 'polder', glyph: 'workPolder',
            stage: [4, 8], ideas: ['iron'], civ: { agrarian: 1.5, maritime: 1.3, pastoral: 0.2 },
            motive: ['pop_pressure', 'prosper', 'capital'],
            years: [14, 36], labor: 'medium', maxSegs: 2, extendable: false,
            effect: { carry: 0.22, flood: 0.22, drought: 0, speed: 0.90, border: 0, coast: 0, unrestBuild: 0.04, breachRisk: 0.12 },
            suffix: '垦区',
            desc: '深挖排涝干渠，修筑涵闸，把瘴疠丛生的荒凉大泽改造成京畿近旁的高产良田。',
            prestige: 72
        },
        {
            id: 'work-tuntian', name: '边疆屯田区', cat: 'reclaim', geom: 'area', style: 'tuntian', glyph: 'workTerrace',
            stage: [4, 8], ideas: ['conscript'], optIdeas: ['fubing'], civ: { agrarian: 1.7, highland: 1.0, pastoral: 0.2 },
            motive: ['frontier_nomad', 'unify', 'imperium'],
            years: [10, 28], labor: 'medium', maxSegs: 2, extendable: true,
            effect: { carry: 0.16, flood: 0, drought: 0.20, speed: 0.95, border: 0.18, coast: 0, unrestBuild: 0.03, breachRisk: 0 },
            suffix: '屯田区',
            desc: '寓兵于农、引渠垦荒的边塞军屯，就地产粮，供长城与雄关长年驻守，免去万里转运粮饷之劳。',
            prestige: 74
        }
    ];

    const SITE_MODES = ['dam-gorge', 'crossing-span', 'frontier-fort', 'agri-hydraulic', 'corridor-station'];
    const siteSpecs = {
        'work-dam': ['dam-gorge', 850, 'trail'],
        'work-grand-canal': ['crossing-span', 900, 'paved'], 'work-isthmus-canal': ['crossing-span', 950, 'paved'],
        'work-bridge': ['crossing-span', 800, 'corridor'], 'work-tunnel': ['crossing-span', 850, 'corridor'],
        'work-great-wall': ['frontier-fort', 950, 'corridor'], 'work-beacon-line': ['frontier-fort', 900, 'trail'],
        'work-coast-defense': ['frontier-fort', 900, 'trail'],
        'work-irrigation': ['agri-hydraulic', 3500, 'trail'], 'work-qanat': ['agri-hydraulic', 3200, 'trail'],
        'work-levee': ['agri-hydraulic', 950, 'trail'], 'work-seawall': ['agri-hydraulic', 950, 'trail'],
        'work-polder': ['agri-hydraulic', 3100, 'trail'], 'work-terraces': ['agri-hydraulic', 2650, 'trail'],
        'work-marsh-drain': ['agri-hydraulic', 3300, 'trail'], 'work-tuntian': ['agri-hydraulic', 3500, 'paved'],
        'work-imperial-road': ['corridor-station', 900, 'corridor'], 'work-plank-road': ['corridor-station', 850, 'corridor'],
        'work-railway': ['corridor-station', 950, 'corridor'], 'work-aqueduct': ['crossing-span', 800, 'trail'],
        'work-causeway': ['crossing-span', 850, 'corridor'], 'work-breakwater': ['frontier-fort', 900, 'paved']
    };
    const BY_ID = Object.create(null);
    for (const p of WORK_PROTOS) {
        [p.siteMode, p.siteHalf, p.roadMode] = siteSpecs[p.id];
        BY_ID[p.id] = p;
    }

    // 世界地图与局部实景共用取景点。运河取入河口，线路沿短弧累计实际长度后取中点。
    function siteAnchor(work, seg, W, H) {
        const proto = BY_ID[work.proto];
        const geom = work.geom || (proto.geom === 'area' ? 'point' : proto.geom);
        const pts = seg?.pts;
        const mouth = work.proto === 'work-grand-canal' && seg?.terminals?.[0]?.river != null ? seg.terminals[0] : null;
        let { x, y } = work, heading = 0;
        if (mouth) {
            x = mouth.x;
            y = mouth.y;
            const sx = Math.max(.05, Math.cos((.5 - y / H) * Math.PI));
            let j = 2;
            while (j + 2 < pts.length && Math.hypot(pts[j] - x, pts[j+1] - y) < 1) j += 2;
            heading = Math.atan2(pts[j+1] - y, (pts[j] - x) * sx);
        } else if (geom !== 'point' && pts?.length >= 4) {
            const sx = 2 * H / W * Math.max(.05, Math.cos((.5 - y / H) * Math.PI));
            let total = 0;
            const spans = [];
            for (let i = 2; i + 1 < pts.length; i += 2) {
                const raw = pts[i] - pts[i - 2], dx = raw - Math.round(raw / W) * W, dy = pts[i + 1] - pts[i - 1];
                const len = Math.hypot(dx * sx, dy);
                if (!len) continue;
                spans.push({ i, dx, dy, len, start: total });
                total += len;
            }
            const s = spans.find(e => e.start + e.len >= total / 2);
            if (s) {
                const t = (total / 2 - s.start) / s.len;
                x = ((pts[s.i - 2] + s.dx * t) % W + W) % W;
                y = pts[s.i - 1] + s.dy * t;
                heading = Math.atan2(s.dy, s.dx * sx);
            }
        } else if (pts?.length >= 2) {
            x = pts[0];
            y = pts[1];
        }
        return { x, y, heading, geom, mouth };
    }

    function stateAt(seg, year) {
        if (!Number.isFinite(year)) return seg.now;
        if (year < seg.start) return 'planned';
        let state = 'build';
        for (const [at, event] of seg.log || []) {
            if (at > year) break;
            state = event === 'repair' ? 'active' : event;
        }
        return state;
    }
    function strength(state) {
        return state === 'active' ? 1 : state === 'decay' ? .45 : 0;
    }
    // 魔法设施依附在真实工程段上，沿用该段的建设、失修和复建记录。
    const MAGIC = {
        canal: { name: '灵脉运河', desc: '水道引入灵脉，驱动沿线水车与提灌井，提高土地承载力。' },
        gate: { name: '传送阵网络', desc: '沿线驿站以传送阵接力递送旅客与公文，缩短这一段路程的通行时间。' },
        weather: { name: '天候结界', desc: '借水利与农垦设施调蓄雨水，减轻受益区的旱涝损失。' },
        seal: { name: '封魔长墙', desc: '边墙上的符印守护沿线聚落；墙体完好时，负魔潮对粮食产能的冲击减半。' }
    };
    function baseEffect(proto, seg) {
        const ef = proto.effect;
        switch (seg?.magic) {
            case 'canal': return { ...ef, carry: ef.carry + .08 };
            case 'gate': return { ...ef, speed: ef.speed * .62 };
            case 'weather': return { ...ef, flood: ef.flood + .14, drought: ef.drought + .14 };
            default: return ef;
        }
    }
    function effects(proto, state, seg) {
        const k = strength(state), ef = baseEffect(proto, seg);
        const route = seg?.edges?.length || proto.style === 'canal' || proto.geom === 'micro';
        return {
            carry: ef.carry * k, flood: ef.flood * k, drought: ef.drought * k,
            speed: route ? 1 - (1 - ef.speed) * k : 1,
            border: seg?.edges?.length ? ef.border * k : 0, coast: ef.coast * k
        };
    }
    G.DataWorks = { CATS: WORK_CATS, PROTOS: WORK_PROTOS, BY_ID, SITE_MODES, MAGIC, siteAnchor, stateAt, strength, baseEffect, effects };
})(typeof self !== 'undefined' ? self : globalThis);
