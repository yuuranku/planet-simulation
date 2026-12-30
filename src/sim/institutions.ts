// 国家制度。时代与生计改变选择条件，各制度之间没有前置路线。
(function (G) {
    'use strict';
    // 罗盘上相隔半圈的思潮互斥。点数只约束组合，不限制制度的演化路径。
    const compass = [
        ['authority', '威权', '倾向由君主或少数领袖裁决，支持集中征调。'],
        ['isolation', '排外', '倾向本族统治与宗亲分封，异文化地区更难维系。'],
        ['military', '军国', '军人更有影响力，倾向用兵与军役授税。'],
        ['material', '唯物', '重视实践与学术，倾向由官署和考选体系治理。'],
        ['equality', '平等', '支持公民议事、村社自治与选举执政。'],
        ['openness', '亲外', '支持跨族群合作，倾向自治市与通商议政。'],
        ['peace', '和平', '倾向协商与共同防卫，较少主动出兵。'],
        ['spirit', '唯心', '重视祭仪与信仰，倾向祭司和教团参与治理。']
    ] as const;
    const points = 3;
    type Ethics = Record<string, number>;
    const cost = (values: Ethics) => Object.values(values).reduce((a, b) => a + b, 0);
    function cycle(values: Ethics, index: number) {
        const key = compass[index][0],
            opposite = compass[(index + 4) % 8][0];
        const next = { ...values };
        delete next[opposite];
        if (values[key] === 2 || (values[key] === 1 && cost(next) === points)) delete next[key];
        else if (cost(next) < points) next[key] = (next[key] ?? 0) + 1;
        else return null;
        return next;
    }
    function leanings(values: Ethics) {
        return (
            compass
                .filter(([key]) => values[key])
                .map(([key, label]) => (values[key] === 2 ? '狂热' : '') + label)
                .join(' · ') || '尚无主导思潮'
        );
    }
    function validEthics(a: Ethics) {
        return (
            !!a &&
            typeof a === 'object' &&
            !Array.isArray(a) &&
            Object.entries(a).every(([k, v]) => {
                const i = compass.findIndex(([key]) => key === k);
                return i >= 0 && (v === 1 || v === 2) && !a[compass[(i + 4) % 8][0]];
            }) &&
            cost(a) <= points
        );
    }
    function prevailing(tendencies: number[], picks: Ethics, prior?: Ethics) {
        const ethics: Ethics = {};
        const candidates = tendencies
            .map((v, i) => {
                const key = compass[v >= 0 ? i : i + 4][0];
                return { key, score: Math.abs(v) + (prior?.[key] ?? 0) * 0.085 };
            })
            .sort((a, b) => b.score - a.score);
        let left = points;
        for (const { key, score } of candidates) {
            if (!left || score < 0.15) break;
            const level = left >= 2 && score >= (picks[key] === 1 ? 1.25 : 0.8) ? 2 : 1;
            ethics[key] = level;
            left -= level;
        }
        return ethics;
    }
    const titles = ['统治权', '继任', '议决', '地方治理', '财税', '军役', '司法与身份'];
    const districts = {
        部族盟约: ['tribal', '盟', 130],
        牧地分翼: ['nomad', '翼', 155],
        邑社自治: ['city', '邑', 80],
        王室直领: ['monarchy', '领', 110],
        宗亲分封: ['clan', '封国', 110],
        契约采邑: ['feudal', '', 100],
        诸侯自治: ['feudal', '邦', 135],
        行省自治市: ['admin', '行省', 145],
        郡县委任: ['admin', '郡', 75],
        郡国并行: ['clan', '国', 90],
        文官轮调: ['admin', '州', 90],
        村社水会: ['republic', '乡', 75],
        军役授税: ['feudal', '授税区', 125],
        官署督省: ['admin', '省', 105],
        民选议区: ['republic', '议区', 90],
        教区领地: ['theo', '教区', 100],
        法师辖区: ['admin', '术区', 85],
        互助盟区: ['republic', '盟区', 105],
        军营辖区: ['rebel', '营', 100]
    } as const;
    type District = keyof typeof districts;
    type Clauses = [string, string, string, District, string, string, string];
    function template(name: string, key: string, requires: string, ...clauses: Clauses) {
        return { name, key, requires, clauses };
    }
    const profiles = {
        band: template(
            '游群议事',
            'chief',
            '迁徙小群',
            '氏族长老',
            '推举',
            '全体议事',
            '部族盟约',
            '分享猎获',
            '共同防卫',
            '习惯调解'
        ),
        village: template(
            '村社共议',
            'chief',
            '常住聚落',
            '村社',
            '轮任',
            '全体议事',
            '部族盟约',
            '公共粮仓',
            '共同防卫',
            '习惯调解'
        ),
        league: template(
            '部落联盟',
            'chief',
            '多部共同防卫',
            '各部首领',
            '推举',
            '部族大会',
            '部族盟约',
            '贡礼',
            '部族征召',
            '各部习惯'
        ),
        chief: template(
            '世袭酋邦',
            'chief',
            '稳定给养与首领',
            '大酋长',
            '世袭',
            '长老谘议',
            '部族盟约',
            '贡礼',
            '亲随',
            '各部习惯'
        ),
        camp: template(
            '逐水草部盟',
            'nomad',
            '游牧生计',
            '各部首领',
            '推举',
            '部族大会',
            '牧地分翼',
            '牲畜贡赋',
            '部族征召',
            '各部习惯'
        ),
        khan: template(
            '会盟汗庭',
            'nomad',
            '游牧诸部与牧路',
            '可汗',
            '会盟推选',
            '部族大会',
            '牧地分翼',
            '牲畜贡赋',
            '骑兵征召',
            '各部习惯'
        ),
        city: template(
            '城邦公议',
            'city',
            '城邑与市集',
            '城邑议会',
            '轮任',
            '市民大会',
            '邑社自治',
            '市税',
            '公民兵',
            '市民法'
        ),
        temple: template(
            '祭司城邦',
            'theo',
            '城邑与祭司',
            '祭司团',
            '神职推举',
            '祭司谘议',
            '教区领地',
            '公共粮仓',
            '共同防卫',
            '教法'
        ),
        king: template(
            '早期王权',
            'king',
            '城邑、征贡与王廷',
            '君主',
            '世袭',
            '王廷裁决',
            '王室直领',
            '贡礼',
            '亲随',
            '王廷裁断'
        ),
        zhou: template(
            '宗法封国',
            'clan',
            '王国与宗亲',
            '宗主',
            '宗法继承',
            '宗亲会议',
            '宗亲分封',
            '贡礼',
            '诸侯出兵',
            '宗法礼制'
        ),
        feudal: template(
            '领主契约制',
            'feudal',
            '王国与成文法或封建契约',
            '君主',
            '世袭',
            '封臣会议',
            '契约采邑',
            '封地租赋',
            '诸侯出兵',
            '领主法庭'
        ),
        elective: template(
            '选侯帝国',
            'feudal',
            '多邦与封建契约',
            '选举君主',
            '选侯推举',
            '诸侯议会',
            '诸侯自治',
            '议定分摊',
            '诸侯出兵',
            '邦国特权'
        ),
        roman: template(
            '行省与自治市',
            'central',
            '官僚驿传与市集',
            '君主',
            '指定继任',
            '元老谘议',
            '行省自治市',
            '行省税',
            '常备军',
            '市民法'
        ),
        county: template(
            '编户郡县',
            'central',
            '官僚驿传与成文法',
            '君主',
            '世袭',
            '王廷裁决',
            '郡县委任',
            '户籍田税',
            '编户征兵',
            '统一律令'
        ),
        dual: template(
            '郡国并行',
            'clan',
            '官僚驿传与宗室',
            '君主',
            '宗法继承',
            '宗亲会议',
            '郡国并行',
            '户籍田税',
            '诸侯出兵',
            '宗法礼制'
        ),
        exam: template(
            '取士文官制',
            'central',
            '官僚驿传与书院',
            '君主',
            '世袭',
            '考选官僚',
            '文官轮调',
            '户籍田税',
            '常备军',
            '统一律令'
        ),
        water: template(
            '村社水利议政',
            'king',
            '灌溉村社与王廷',
            '君主',
            '世袭',
            '村社议事',
            '村社水会',
            '水利分摊',
            '共同防卫',
            '各社习惯'
        ),
        rank: template(
            '军阶授税制',
            'central',
            '官僚驿传、军阶与骑兵',
            '君主',
            '指定继任',
            '官署合议',
            '军役授税',
            '授税俸禄',
            '骑兵征召',
            '王廷裁断'
        ),
        diwan: template(
            '哈里发官署制',
            'central',
            '官僚驿传与宗教权威',
            '教俗领袖',
            '指定继任',
            '官署合议',
            '官署督省',
            '行省税',
            '常备军',
            '教法'
        ),
        iqta: template(
            '苏丹军役领',
            'feudal',
            '成文法与骑兵',
            '军政君主',
            '世袭',
            '军将谘议',
            '军役授税',
            '授税俸禄',
            '骑兵征召',
            '教法'
        ),
        merchant: template(
            '商港共和国',
            'republic',
            '货币市集与港口',
            '商会',
            '议席选举',
            '商会合议',
            '邑社自治',
            '市税',
            '雇佣军',
            '市民法'
        ),
        republic: template(
            '代议共和国',
            'republic',
            '印刷或启蒙与议政基础',
            '民选执政',
            '议席选举',
            '代议表决',
            '民选议区',
            '议定分摊',
            '公民兵',
            '共同法权'
        ),
        theo: template(
            '教团治国',
            'theo',
            '宗教建政',
            '祭司团',
            '神职推举',
            '祭司谘议',
            '教区领地',
            '教产',
            '教众征召',
            '教法'
        ),
        mage: template(
            '法师王朝',
            'king',
            '施法统治者与风脉观测',
            '法师王',
            '师承',
            '王廷裁决',
            '王室直领',
            '贡礼',
            '法师军团',
            '施法者特权'
        ),
        guild: template(
            '法师公会议政',
            'republic',
            '法师公会与诸族共学',
            '公会',
            '议席选举',
            '公会表决',
            '民选议区',
            '议定分摊',
            '法师军团',
            '共同法权'
        ),
        arcane: template(
            '法术官署',
            'central',
            '法师公会与官僚驿传',
            '君主',
            '指定继任',
            '考选官僚',
            '法师辖区',
            '户籍田税',
            '法师军团',
            '统一律令'
        ),
        relief: template(
            '魔灾互助同盟',
            'city',
            '法师与魔灾互助',
            '村社',
            '轮任',
            '村社议事',
            '互助盟区',
            '公共粮仓',
            '共同防卫',
            '共同法权'
        ),
        rebel: template(
            '起义军府',
            'rebel',
            '起义期间',
            '军将',
            '推举',
            '军将谘议',
            '军营辖区',
            '临时征收',
            '共同防卫',
            '军法'
        )
    };
    type Id = keyof typeof profiles;
    const options = titles.map((_, i) => [...new Set(Object.values(profiles).map((p) => p.clauses[i]))]);
    const magicId = (id: string) => ['mage', 'guild', 'arcane', 'relief'].includes(id);
    function optionsFor(base: Id, i: number) {
        return options[i].filter(
            (v) =>
                (i !== 3 || (v === '牧地分翼') === (profiles[base].key === 'nomad')) &&
                Object.entries(profiles).some(
                    ([id, model]) => id !== 'rebel' && (magicId(base) || !magicId(id)) && model.clauses[i] === v
                )
        );
    }
    const eras = ['史前', '城邦', '王国', '古典', '封建', '前近代'];
    type ProvinceTermPatch = {
        royal?: string;
        major?: string;
        mid?: string;
        minor?: string;
        march?: string;
        holderRole?: string;
        holderFmt?: string;
        directRole?: string;
    };
    type RegimeStructure = 'confederation' | 'fiefdom' | 'unitary' | 'loose';
    const STRUCTURE: Record<Id, RegimeStructure> = {
        band: 'loose',
        village: 'loose',
        league: 'loose',
        chief: 'loose',
        camp: 'loose',
        khan: 'loose',
        city: 'unitary',
        temple: 'unitary',
        king: 'fiefdom',
        zhou: 'fiefdom',
        feudal: 'fiefdom',
        elective: 'confederation',
        roman: 'unitary',
        county: 'unitary',
        dual: 'fiefdom',
        exam: 'unitary',
        water: 'unitary',
        rank: 'fiefdom',
        diwan: 'unitary',
        iqta: 'fiefdom',
        merchant: 'unitary',
        republic: 'unitary',
        theo: 'unitary',
        mage: 'unitary',
        guild: 'unitary',
        arcane: 'unitary',
        relief: 'unitary',
        rebel: 'unitary'
    };
    const STRUCTURE_LABEL: Record<RegimeStructure, string> = {
        confederation: '共主邦联',
        fiefdom: '分封王国',
        unitary: '单体集权',
        loose: '游牧/部族'
    };
    function structureOf(id: string | undefined): RegimeStructure {
        return (id && Object.hasOwn(STRUCTURE, id) ? STRUCTURE[id as Id] : 'unitary');
    }
    function isConfederation(rule?: { id?: string; structure?: string }) {
        return rule?.id === 'elective' || rule?.structure === 'confederation';
    }
    function districtModeOf(rule: { id?: string; district?: string; clauses?: readonly string[] } | null | undefined): string {
        if (!rule) return 'monarchy';
        const office = rule.clauses?.[3];
        if (rule.id === 'dual' || office === '郡国并行') return 'dual';
        if (['rank', 'iqta'].includes(rule.id || '') || office === '军役授税') return 'military';
        if (['mage', 'guild', 'arcane', 'relief'].includes(rule.id || '') || office === '法师辖区' || office === '互助盟区') return 'arcane';
        if (rule.id === 'merchant') return 'merchant';
        if (rule.id === 'city') return 'city';
        if (rule.id === 'theo' || rule.id === 'temple' || rule.district === 'theo') return 'theo';
        if (rule.id === 'rebel' || rule.district === 'rebel') return 'rebel';
        if (rule.district === 'clan') return 'clan';
        if (rule.district === 'feudal') return 'feudal';
        if (rule.district === 'admin') return 'admin';
        if (rule.district === 'republic') return 'republic';
        if (rule.district === 'nomad') return 'nomad';
        if (rule.district === 'tribal') return 'tribal';
        if (rule.district === 'city') return 'city';
        return 'monarchy';
    }
    function localizedLabel(rule: { id?: string; name?: string; custom?: boolean } | null | undefined, lib?: { id?: string; cat?: string; x?: { family?: string } } | null) {
        const proto = rule?.id && Object.hasOwn(profiles, rule.id) ? profiles[rule.id as Id].name : rule?.name || '政体';
        if (rule?.custom && rule.name) return { local: rule.name, proto, label: rule.name === proto ? proto : `${rule.name} · ${proto}` };
        const ce = (G as { CultureExt?: { localizedRegimeName?: (id: string, lib?: { id?: string; cat?: string; x?: { family?: string } } | null) => string | null } }).CultureExt;
        const local = rule?.id && ce?.localizedRegimeName ? ce.localizedRegimeName(rule.id, lib) || proto : proto;
        return { local, proto, label: local === proto ? proto : `${local} · ${proto}` };
    }
    const TERM_KEYS = ['royal', 'major', 'mid', 'minor', 'march', 'holderRole', 'holderFmt', 'directRole'] as const;
    const VISUAL_STYLES = ['auto', 'unitary', 'fief', 'dual', 'port', 'military', 'diocese', 'arcane'] as const;
    function validTerms(t: unknown): boolean {
        if (t === undefined || t === null) return true;
        if (typeof t !== 'object' || Array.isArray(t)) return false;
        const rec = t as Record<string, unknown>;
        return Object.keys(rec).every((k) => {
            if (!(TERM_KEYS as readonly string[]).includes(k)) return false;
            const v = rec[k];
            if (typeof v !== 'string') return false;
            if (v.length > 16 || /[<>&"'\x00-\x1f]/.test(v)) return false;
            return true;
        });
    }
    type Proposal = {
        base: Id;
        name: string;
        clauses: Clauses;
        size: number;
        suffix: string;
        eras: number[];
        priority: number;
        terms?: ProvinceTermPatch;
        visualStyle?: string;
        structure?: RegimeStructure;
    };
    type Politics = { ethics: Ethics; proposals: Proposal[] };
    function validate(x: Politics) {
        function check(ok: boolean) {
            if (!ok) throw Error('国家制度设置不合法，请检查时代、倾向、条款和辖区规模');
        }
        const fields = (o: object, names: string) => o && Object.keys(o).every((k) => names.split(' ').includes(k));
        const int = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
        check(
            !!x &&
                fields(x, 'ethics proposals') &&
                validEthics(x.ethics) &&
                Array.isArray(x.proposals) &&
                x.proposals.length <= 16
        );
        const names = new Set<string>();
        for (const p of x.proposals) {
            check(
                !!p &&
                    fields(p, 'base name clauses size suffix eras priority terms visualStyle structure') &&
                    typeof p.base === 'string' &&
                    Object.hasOwn(profiles, p.base) &&
                    p.base !== 'rebel' &&
                    typeof p.name === 'string' &&
                    p.name.trim().length > 0 &&
                    p.name.length <= 24 &&
                    !/[<>&"'\x00-\x1f]/.test(p.name) &&
                    !names.has(p.name) &&
                    typeof p.suffix === 'string' &&
                    /^[\p{L}·]{0,8}$/u.test(p.suffix) &&
                    int(p.size, 40, 200) &&
                    int(p.priority, 0, 100) &&
                    Array.isArray(p.eras) &&
                    p.eras.length > 0 &&
                    p.eras.every((e) => int(e, 0, eras.length - 1)) &&
                    Array.isArray(p.clauses) &&
                    p.clauses.length === titles.length &&
                    p.clauses.every((v, i) => options[i].includes(v)) &&
                    validTerms(p.terms) &&
                    (p.visualStyle === undefined || (VISUAL_STYLES as readonly string[]).includes(p.visualStyle)) &&
                    (p.structure === undefined || Object.hasOwn(STRUCTURE_LABEL, p.structure))
            );
            check(p.clauses.every((v, i) => optionsFor(p.base, i).includes(v)));
            names.add(p.name);
        }
    }
    interface Situation {
        stage: number;
        worldStage?: number;
        electoralSeat?: boolean;
        n: number;
        city: boolean;
        nomadic: boolean;
        loose: boolean;
        rebel: boolean;
        temple: boolean;
        revolution: boolean;
        magic: boolean;
        mageRuler: boolean;
        mountains: number;
        roads: number;
        coast: number;
        river: number;
        pasture: number;
        water: number;
        supply: number;
        stress: number;
        material: number;
        cohesion: number;
        family: string;
        style: string;
        census?: SocialStratumSample;
        politics?: Politics;
        realmN?: number;
        vassals?: number;
        has: (id: string) => boolean;
    }
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    function choose(s: Situation, prev?: { id: string; name: string; pressure: number[]; ethics: Ethics }) {
        const {
            stage: t,
            n,
            city,
            has,
            mountains,
            roads,
            river,
            coast,
            water,
            pasture,
            stress,
            supply,
            material,
            style,
            cohesion,
            family,
            politics
        } = s;
        const era = Math.max(0, Math.min(5, t - 2)),
            size = unit((n - 1) / 9);
        const share = (i: number) => (s.census?.population ? s.census.counts[i] / s.census.population : 0);
        const merchants = unit(share(3) * 9 + (s.census?.trade ?? 0) * 2),
            soldiers = unit(share(4) * 12);
        const scribes = unit(share(5) * 12),
            lords = unit(share(6) * 25 + share(1) * 1.7);
        const commerce = unit(
            0.4 * merchants +
                0.28 * coast +
                0.18 * roads +
                0.28 * Number(style === 'mercantile') +
                0.17 * Number(has('coin'))
        );
        const relief = unit(0.62 * mountains + 0.22 * stress + 0.16 * (1 - roads));
        const link = unit(0.52 * (1 - mountains) + 0.32 * roads + 0.19 * river + 0.14 * water + 0.12 * coast);
        const crisis = unit(0.32 * (1 - cohesion) + 0.26 * stress + 0.42 * (1 - supply));
        const capacity = unit(0.38 * link + 0.24 * scribes + 0.22 * supply + 0.16 * material - 0.24 * crisis);
        const east = ['sinitic', 'korean', 'japanese'].includes(family),
            south = ['indic', 'indian', 'tamil'].includes(family),
            west = ['arabic', 'persian'].includes(family);
        const civil = style === 'bureaucratic',
            kin = style === 'tribal',
            barons = style === 'feudal',
            sacred = style === 'temple';
        const bureau = has('bureau'),
            law = has('law'),
            charter = has('feudal'),
            printing = has('print') || has('enlight');
        // 邻国进入前近代会带来改革压力，能否改制仍看本地官署、交通、商税和思潮。
        const reform = t >= 7 ? 1 : t >= 5 && (s.worldStage ?? t) >= 7 ? 0.55 : 0;
        const fiscalReach = reform * unit(0.38 * capacity + 0.26 * roads + 0.18 * Number(has('coin')) +
            0.18 * Number(has('gunpowder')));
        const preferences = politics?.ethics ?? {};
        // 动态民意来自已结算的阶层、生计与思潮。前期立场有惯性，新政只在下一期反馈。
        const ambient = [
            0.24 +
                lords * 0.43 +
                size * 0.2 -
                0.52 * commerce -
                0.22 * Number(printing) -
                0.18 * Number(city) -
                0.19 * Number(kin) +
                0.13 * Number(civil),
            0.11 +
                0.31 * relief +
                0.31 * Number(kin) -
                0.68 * commerce -
                0.2 * roads -
                0.18 * Number(has('sharedStudy')),
            -0.31 +
                0.59 * soldiers +
                0.24 * Number(s.nomadic) +
                0.29 * crisis -
                0.22 * commerce +
                0.19 * Number(barons),
            -0.19 +
                0.32 * scribes +
                0.18 * Number(law) +
                0.19 * Number(has('academy')) +
                0.18 * Number(printing) -
                0.59 * Number(sacred || s.temple)
        ];
        const pressure = ambient.map((v, i) => {
            const a = preferences[compass[i][0]] ?? 0,
                b = preferences[compass[i + 4][0]] ?? 0;
            const target = (a - b) * 0.55 + v * (a || b ? 0.48 : 1);
            return prev?.pressure ? prev.pressure[i] * 0.8 + target * 0.2 : target;
        });
        const ethics = prev?.pressure
            ? prevailing(pressure, preferences, prev.ethics)
            : cost(preferences)
              ? { ...preferences }
              : prevailing(pressure, preferences);
        const power = (i: number) => ((ethics[compass[i][0]] ?? 0) - (ethics[compass[i + 4][0]] ?? 0)) / 2;
        const authority = power(0),
            isolation = power(1),
            militarism = power(2),
            materialism = power(3);
        // 具体的议事、选官和地方权力来自社会力量与思潮的合力。
        const council = unit(
            0.46 +
                0.33 * commerce +
                0.18 * relief -
                0.25 * lords -
                0.12 * size +
                0.12 * Number(printing) -
                0.4 * authority
        );
        const merit = unit(
            0.45 + 0.26 * scribes + 0.18 * Number(has('academy')) - 0.33 * lords + 0.31 * materialism - 0.08 * isolation
        );
        const local = unit(
            0.43 +
                0.44 * relief -
                0.32 * capacity +
                0.13 * Number(barons || kin) -
                0.14 * Number(civil) +
                0.09 * commerce -
                0.18 * authority
        );
        const secular = unit(
            0.51 + 0.09 * Number(law) + 0.13 * Number(printing) - 0.24 * Number(sacred || s.temple) + 0.42 * materialism
        );
        const rights = unit(
            0.47 + 0.18 * commerce + 0.13 * Number(has('enlight')) - 0.28 * lords - 0.22 * isolation - 0.23 * authority
        );
        // 同一技术阶段也有不同的出路。城邦依赖短途共防，封臣依赖领主及险阻，
        // 商港和工场只有与市场相连，才会把新知识转化成财力和跨区动员。
        const civic = t === 3 ? (1 - size) * (.65 + .35 * council) : 0;
        const fiefs = t === 6 && charter ? unit(.36 * relief + .34 * lords + .30 * local) : 0;
        const maritime = t >= 7 && coast > .12 && has('navigation') ? coast * commerce : 0;
        const workshops = t >= 7 && has('manufactory') ? material * unit(.55 * roads + .45 * commerce) : 0;
        // 只按本期可用的思潮、生计与利益评分。旧制保留少量惯性，失去必要条件后不参加。
        let best = -Infinity,
            chosen: Id = 'band',
            custom: Proposal | undefined,
            why = '';
        // 自定义共主邦联与内置选侯帝国共用资格，普通议席选举不占用共主名额。
        const canElect = charter && s.electoralSeat && Number(s.vassals) >= 4;
        const offer = (id: Id, score: number, reason: string) => {
            function consider(weight: number, p?: Proposal) {
                if (p?.structure === 'confederation' && !canElect) return;
                const model = profiles[id],
                    rules = p?.clauses ?? model.clauses;
                if (
                    p &&
                    ((!s.magic && ['法师军团', '施法者特权'].some((v) => rules.includes(v))) ||
                        (['郡县委任', '文官轮调', '官署督省', '行省自治市', '郡国并行'].includes(rules[3]) &&
                            !bureau) ||
                        (rules[2] === '考选官僚' && id !== 'arcane' && !has('academy')) ||
                        (rules[3] === '诸侯自治' && !charter) ||
                        (rules[5] === '骑兵征召' && !has('horse') && !s.nomadic))
                )
                    return;
                const stay = prev?.id === id && prev.name === (p?.name ?? model.name);
                const value = weight + (stay ? 0.14 : 0);
                if (value > best) {
                    best = value;
                    chosen = id;
                    custom = p;
                    why = reason;
                }
            }
            consider(score);
            for (const p of politics?.proposals ?? [])
                if (p.base === id && p.priority > 0 && p.eras.includes(era))
                    consider(score + (p.priority - 25) / 35, p);
        };
        if (s.rebel) offer('rebel', 1, '军队起事，军府暂掌征收与防务');
        else if (s.temple) offer('theo', 1, '宗教集团取得统治权');
        else if (s.revolution) offer('republic', 1, '革命建立代议机构');
        else if (s.nomadic) {
            offer('camp', 0.72 + 0.36 * local + 0.22 * crisis, '各部依牧场和水源分翼迁徙');
            if (n >= 2 && t >= 2 && pasture > 0.17)
                offer(
                    'khan',
                    0.28 + 0.45 * size + 0.35 * pasture + 0.28 * water + 0.23 * Number(has('horse')) + 0.13 * soldiers,
                    '牧场相连，多部会盟征骑'
                );
        } else {
            const early = t < 3 || s.loose;
            if (t === 0) offer('band', 1, '尚无常住村社，依亲族共同分配');
            if (t >= 1) {
                offer(
                    'village',
                    (early ? 0.78 : -0.35) + 0.4 * council + 0.18 * water - 0.18 * size,
                    '常住村社共同管理粮仓与用水'
                );
                if (n > 1)
                    offer(
                        'league',
                        (early ? 0.52 : -0.19) + 0.27 * local + 0.27 * size + 0.21 * relief + 0.15 * Number(kin),
                        '多部共防，保留各部习惯'
                    );
                if (t >= 2)
                    offer(
                        'chief',
                        (early ? 0.48 : -0.21) +
                            0.32 * supply +
                            0.3 * (1 - council) +
                            0.18 * lords +
                            0.13 * Number(kin),
                        '征贡与亲随支持首领世袭'
                    );
            }
            if (!early) {
                offer(
                    'king',
                    0.75 +
                        0.25 * supply +
                        0.2 * (1 - council) +
                        0.18 * size -
                        0.22 * Number(bureau) -
                        0.12 * Number(t >= 6),
                    '王廷依靠贡赋和亲随维持直领'
                );
                if (city || t === 3)
                    offer(
                        'city',
                        0.36 +
                            0.42 * council +
                            0.35 * commerce +
                            0.33 * (1 - size) +
                            0.19 * Number(t === 3) + 0.46 * civic -
                            0.25 * Number(t >= 5),
                        civic > 0 ? '城邑近邻共防，议会就地征集公民兵' : '城邑贸易与市民共防支持自治'
                    );
                if (city && (sacred || materialism < 0))
                    offer('temple', 0.76 + 0.4 * (1 - secular) - 0.2 * Number(bureau), '祭司掌管城邑粮仓与祭仪');
                if (t >= 4 || law) {
                    offer(
                        'zhou',
                        0.45 +
                            0.31 * (1 - merit) +
                            0.3 * local +
                            0.2 * lords +
                            0.16 * Number(kin || east) +
                            0.15 * Number(t === 4) +
                            0.16 * isolation,
                        '王室依靠宗亲征贡与出兵'
                    );
                    if (water > 0.49 && river > 0.15)
                        offer(
                            'water',
                            0.49 +
                                0.29 * water +
                                0.32 * council +
                                0.23 * local +
                                0.18 * Number(south) -
                                0.12 * militarism,
                            '沿河村社协商灌溉与分摊'
                        );
                    if (charter || law)
                        offer(
                            'feudal',
                            0.17 +
                                0.32 * local +
                                0.24 * lords +
                                0.24 * relief +
                                (0.14 + 0.24 * relief) * Number(barons) +
                                0.19 * Number(charter) +
                                0.15 * Number(t === 6) + 0.38 * fiefs - 0.21 * fiscalReach,
                            fiefs > 0 ? '封臣依约出兵，领主保留辖地的税收与裁判权' : '封臣承担征兵，领主保留租税与审判'
                        );
                    const realmN = Math.max(n, Number(s.realmN || 0));
                    const vassals = Number(s.vassals || 0);
                    const realmSize = unit((realmN - 2) / 14);
                    if (canElect)
                        offer(
                            'elective',
                            0.42 +
                                0.30 * council +
                                0.38 * local +
                                0.24 * realmSize +
                                0.24 * relief +
                                0.22 * Number(t === 6) +
                                0.12 * Number(prev?.id === 'elective') - 0.23 * fiscalReach +
                                0.14 * Number(barons) +
                                Math.min(0.32, vassals * 0.08),
                            '跨区征税困难，诸侯协商共主与出兵'
                        );
                    if (law && has('horse'))
                        offer(
                            'iqta',
                            0.34 +
                                0.25 * soldiers +
                                0.25 * local +
                                0.14 * lords +
                                0.24 * Number(west) +
                                0.18 * (1 - secular) +
                                0.33 * militarism,
                            '骑兵服役换取地方税收'
                        );
                    if (bureau) {
                        if (law)
                            offer(
                                'county',
                                0.22 +
                                    0.57 * capacity +
                                    0.33 * (1 - local) +
                                    0.23 * Number(civil) +
                                    (0.15 + 0.14 * roads) * Number(t === 5) + fiscalReach * (0.15 + 0.26 * size + 0.10 * authority) +
                                    0.18 * workshops * capacity,
                                workshops > .25 ? '工场沿交通线集聚，官署据户籍征税调运' : '成文法与通路支撑朝廷派官编户'
                            );
                        if (has('coin'))
                            offer(
                                'roman',
                                0.27 +
                                    0.35 * capacity +
                                    0.37 * commerce +
                                    0.18 * size +
                                    0.15 * rights +
                                    (0.18 + 0.12 * roads) * Number(t === 5) -
                                    0.18 * isolation +
                                    0.13 * Number(family === 'latin') + fiscalReach * (0.13 + 0.18 * size + 0.14 * commerce),
                                '驿道连通市镇，行省征税、自治市理事'
                            );
                        offer(
                            'dual',
                            0.32 +
                                0.28 * capacity +
                                0.23 * lords +
                                0.2 * size +
                                0.21 * local +
                                0.17 * Number(east || kin),
                            '朝廷直辖核心，宗亲分领外围'
                        );
                        if (has('academy'))
                            offer(
                                'exam',
                                0.25 +
                                    0.45 * merit +
                                    0.36 * capacity +
                                    0.16 * scribes +
                                    0.19 * Number(civil) +
                                    0.09 * Number(printing) +
                                    0.15 * materialism + fiscalReach * (0.11 + 0.17 * scribes),
                                '书院选才，文官依驿传轮调'
                            );
                        if (has('horse'))
                            offer(
                                'rank',
                                0.31 +
                                    0.27 * soldiers +
                                    0.31 * capacity +
                                    0.17 * size +
                                    0.21 * Number(south) +
                                    0.28 * militarism + fiscalReach * (0.14 + 0.18 * soldiers),
                                '官署按军阶授予税收，换取骑兵'
                            );
                        if (sacred || west)
                            offer(
                                'diwan',
                                0.57 + 0.37 * (1 - secular) + 0.33 * capacity + 0.12 * Number(west),
                                '教俗领袖与中央官署共治'
                            );
                    }
                }
                if (has('coin') && coast > 0.12)
                    offer(
                        'merchant',
                        0.14 +
                            0.6 * commerce +
                            0.47 * council +
                            0.27 * (1 - size) -
                            0.2 * isolation +
                            0.12 * Number(style === 'mercantile') + 0.36 * maritime,
                        maritime > .2 ? '远洋航路带来关税，商港议会据此募兵' : '商港税收支撑议席与雇佣军'
                    );
                if (printing)
                    offer(
                        'republic',
                        0.19 +
                            0.51 * council +
                            0.38 * rights +
                            0.32 * secular +
                            0.25 * merchants +
                            0.17 * Number(has('enlight')) -
                            0.19 * authority - 0.19 * size * (1 + authority) + reform * (0.16 * merchants + 0.14 * commerce) +
                            0.23 * workshops * council,
                        workshops > .25 ? '工商业市镇壮大，商民借报刊争取议席' : '印刷与商民阶层推动议席选举'
                    );
                if (s.magic) {
                    if (s.mageRuler && has('windStudy'))
                        offer('mage', 0.97 + 0.46 * (1 - council), '法师集团凭风脉知识维持师承');
                    if (has('mageGuild') && has('sharedStudy'))
                        offer('guild', 0.92 + 0.52 * council + 0.19 * rights, '诸族共学，公会获得议决权');
                    if (has('mageGuild') && bureau)
                        offer('arcane', 0.86 + 0.48 * capacity + 0.25 * merit, '法师公会进入官署管理辖区');
                    if (has('arcaneRelief'))
                        offer('relief', 0.81 + 0.65 * crisis + 0.35 * local, '各地联合赈灾，协商互助义务');
                }
            }
        }
        const model = profiles[chosen],
            clauses = custom?.clauses ?? model.clauses;
        const [district, suffix, scale] = districts[clauses[3]];
        const delegated = ['feudal', 'clan', 'tribal', 'nomad', 'city'].includes(district);
        const styleOut =
            district === 'admin'
                ? 'bureaucratic'
                : district === 'feudal'
                  ? 'feudal'
                  : district === 'theo'
                    ? 'temple'
                    : district === 'republic' || district === 'city'
                      ? 'mercantile'
                      : district === 'monarchy'
                        ? 'royal'
                        : 'tribal';
        const elective = ['推举', '轮任', '选侯推举', '议席选举', '会盟推选', '神职推举'].includes(clauses[1]);
        const assembly = ['村社', '城邑议会', '商会', '民选执政', '各部首领', '公会'].includes(clauses[0]);
        const agreement = unit(
            0.22 +
                (delegated ? local : 1 - local) * 0.3 +
                (elective ? council : 1 - council) * 0.2 +
                (assembly ? council : 1 - council) * 0.2 +
                (clauses[6] === '共同法权' ? rights : 1 - rights) * 0.1
        );
        const treasury = ['户籍田税', '行省税'].includes(clauses[4])
            ? capacity - 0.5
            : clauses[4] === '市税'
              ? commerce - 0.5
              : clauses[4] === '公共粮仓'
                ? supply - 0.5
                : 0;
        const levy =
            clauses[5] === '常备军'
                ? material - 0.5
                : clauses[5] === '骑兵征召'
                  ? pasture - 0.5
                  : clauses[5] === '诸侯出兵'
                    ? lords - 0.5
                    : clauses[5] === '公民兵'
                      ? rights - 0.5
                      : 0;
        const strain = unit(0.43 * relief + 0.35 * crisis + 0.22 * (1 - link) + 0.12 * size - 0.13 * agreement);
        return {
            id: chosen,
            key: model.key,
            name: custom?.name ?? model.name,
            clauses,
            pressure,
            ethics,
            district,
            suffix: custom?.suffix || suffix,
            size: custom?.size ?? scale,
            style: styleOut,
            elective,
            structure: custom?.structure ?? structureOf(chosen),
            terms: custom?.terms,
            visualStyle: custom?.visualStyle,
            reason: (custom ? '文化制度偏好 · ' : '') + why,
            custom: !!custom,
            reach: 0.81 + 0.28 * link + 0.09 * capacity + 0.1 * treasury - 0.1 * strain + 0.16 * workshops,
            capacity:
                0.76 +
                0.32 * capacity +
                0.13 * agreement +
                (district === 'admin' ? 0.15 : 0) +
                0.12 * treasury -
                0.24 * strain,
            aggression: 1 + 0.32 * militarism,
            foreignCost: 1 + 0.36 * isolation,
            force: 1 + 0.13 * levy + 0.06 * treasury - 0.08 * crisis + 0.12 * workshops * supply,
            split: 0.6 + 0.94 * strain + 0.28 * local + (delegated ? 0.15 : -0.09) + 0.19 * size - 0.14 * agreement,
            cohesion: 0.018 * (agreement - 0.55) + 0.009 * treasury - 0.021 * (strain - 0.27)
        };
    }
    interface OverrideSpec {
        base: string;
        name?: string;
        clauses?: readonly string[];
        size?: number;
        suffix?: string;
        ethics?: Ethics;
        terms?: ProvinceTermPatch;
        visualStyle?: string;
        structure?: RegimeStructure;
        districtFamily?: string;
        impAuthority?: number;
        custom?: boolean;
    }
    function buildOverride(spec: OverrideSpec) {
        const baseId: Id = Object.hasOwn(profiles, spec.base) ? (spec.base as Id) : 'king';
        const model = profiles[baseId];
        const clauses = (spec.clauses && spec.clauses.length === titles.length ? [...spec.clauses] : [...model.clauses]) as Clauses;
        const distInfo = districts[clauses[3]] || districts[model.clauses[3]];
        const [district, defaultSuffix, defaultScale] = distInfo;
        const styleOut =
            district === 'admin'
                ? 'bureaucratic'
                : district === 'feudal'
                  ? 'feudal'
                  : district === 'theo'
                    ? 'temple'
                    : district === 'republic' || district === 'city'
                      ? 'mercantile'
                      : district === 'monarchy'
                        ? 'royal'
                        : 'tribal';
        const elective = ['推举', '轮任', '选侯推举', '议席选举', '会盟推选', '神职推举'].includes(clauses[1]);
        const cleanTerms: ProvinceTermPatch | undefined = spec.terms && typeof spec.terms === 'object' ? { ...spec.terms } : undefined;
        const hasTerms = !!cleanTerms && Object.values(cleanTerms).some((v) => typeof v === 'string' && v.trim().length > 0);
        const trimmedName = spec.name?.trim() || '';
        const isCustom = !!(spec.custom || (trimmedName && trimmedName !== model.name) || spec.suffix || hasTerms);
        return {
            id: baseId,
            key: model.key,
            name: trimmedName || model.name,
            clauses,
            pressure: [0, 0, 0, 0],
            ethics: spec.ethics && validEthics(spec.ethics) ? { ...spec.ethics } : {},
            district,
            suffix: spec.suffix || defaultSuffix,
            size: typeof spec.size === 'number' && Number.isFinite(spec.size) ? Math.max(40, Math.min(200, Math.round(spec.size))) : defaultScale,
            style: styleOut,
            elective,
            structure: spec.structure && Object.hasOwn(STRUCTURE_LABEL, spec.structure) ? spec.structure : structureOf(baseId),
            terms: hasTerms ? cleanTerms : undefined,
            visualStyle: spec.visualStyle && spec.visualStyle !== 'auto' ? spec.visualStyle : undefined,
            districtFamily: spec.districtFamily || undefined,
            reason: isCustom ? '自定义政体设定' : '手工指定政体原型',
            custom: isCustom,
            reach: 1,
            capacity: 1,
            aggression: 1,
            foreignCost: 1,
            force: 1,
            split: 1,
            cohesion: 0
        };
    }
    // 同一笔征收在中央和地方间分账。路不通时中央拿不到，地方防卫仍可动员本地居民。
    function jurisdiction(rule: ReturnType<typeof choose>, travel: number, capital: boolean, passage: boolean) {
        const [, , council, office, tax, levy, court] = rule.clauses;
        const access = Number.isFinite(travel) ? 1 / (1 + travel * 0.42) : 0;
        const direct = capital || (office === '郡国并行' && travel <= 1);
        const autonomous =
            !direct &&
            (['feudal', 'nomad', 'tribal', 'clan', 'city', 'republic'].includes(rule.district) ||
                (office === '行省自治市' && passage) ||
                office === '村社水会');
        const grant = tax === '授税俸禄' || tax === '封地租赋';
        const consent = ['代议表决', '部族大会', '诸侯议会', '村社议事', '全体议事'].includes(council);
        const privilege = ['邦国特权', '领主法庭', '各部习惯', '宗法礼制'].includes(court);
        const base = direct ? 0.84 : autonomous ? 0.51 : 0.76;
        const remit =
            unit(
                base -
                    (grant && !direct ? 0.16 : 0) -
                    (privilege && !direct ? 0.06 : 0) -
                    (consent ? 0.05 : 0) +
                    (tax === '市税' && passage ? 0.08 : 0)
            ) * access;
        const muster = unit(
            (0.76 +
                (grant ? 0.12 : 0) +
                (levy === '诸侯出兵' && autonomous ? 0.12 : 0) -
                (levy === '共同防卫' ? 0.24 : 0)) *
                (autonomous ? 0.42 + 0.58 * access : access)
        );
        return { remit, retain: 1 - remit, muster, autonomous };
    }
    Object.assign(G, {
        Institutions: {
            profiles,
            compass,
            cycle,
            points,
            cost,
            jurisdiction,
            optionsFor,
            titles,
            districts,
            eras,
            choose,
            validate,
            leanings,
            STRUCTURE,
            STRUCTURE_LABEL,
            VISUAL_STYLES,
            structureOf,
            isConfederation,
            districtModeOf,
            localizedLabel,
            buildOverride
        }
    });
})(globalThis);
