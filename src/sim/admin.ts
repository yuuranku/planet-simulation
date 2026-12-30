/* 行政制度：把政权的政府组织（推演给出的 q.gov 键 + 文化库的组织风格）归成几大类，
 * 供历史时间线的“制度”图层与人文专题“行政制度”共用——一眼看出哪里行郡县、哪里行分封、哪里是游牧汗国。
 *  - 行政制（参考 CK3）：官僚按地域治民（郡县、行省、科层），官职不世袭。两条路：官僚传统的国家建省以后一直行行政制；
 *    任何文化的帝国称帝 80 年以上、建了省、疆土成过气候，也改行官僚治理；集权时代（发展阶段 ≥ 7）一律归此；
 *  - 封建制：土地与人民分封给贵族世袭领有；封建时代（阶段 6）的其余王国、帝国归此；
 *  - 氏族制：王族与宗亲各支分领土地，靠血缘与家族声望维系（伊朗、阿拉伯、草原、凯尔特等族系的王国，入主农耕之地的游牧征服者）；
 *  - 游牧制：随畜迁徙的部族联盟（左右翼、千户、库里台）；
 *  - 君主亲政：君主亲揽朝政，王畿由王室直领，外围委任总督（1.6.5.2 起与封建制分开）；
 *  - 其余：部落酋邦、城邦、共和、神权、起义政权。附庸关系是两国之间的事，不改变一国内部的制度。 */
(function (G: any) {
    'use strict';
    const ORDER = ['admin', 'feudal', 'clan', 'nomad', 'tribal', 'city', 'republic', 'theo', 'monarchy', 'rebel', 'unspecified'];
    const NAME: Record<string, string> = { admin: '行政制', feudal: '封建制', clan: '氏族制', nomad: '游牧制', tribal: '部落酋邦', city: '城邦制', republic: '共和制', theo: '神权制', monarchy: '君主亲政', rebel: '起义政权', unspecified: '未指定' };
    const DESC: Record<string, string> = {
        admin: '官僚按地域治民：郡县、行省与科层官僚，官员由朝廷任免、不世袭',
        feudal: '土地与人民分封给贵族世袭领有，君主通过封臣间接统治',
        clan: '王族与宗亲各支分领土地，靠血缘与家族声望维系，继承常在族中兄弟叔侄间推举',
        nomad: '随畜迁徙的部族联盟：可汗之下分左右翼与千户，大事由部族大会决定',
        tribal: '氏族长老与酋长治理，尚无常设官僚',
        city: '一城及其近郊自治，由公民大会、长老或豪族议事',
        republic: '无君主，由议会与选任的执政治理',
        theo: '教权与政权合一，祭司或教主统治',
        monarchy: '君主亲揽朝政：都城周边由王室直领，外围重镇委任总督，官职不世袭',
        rebel: '起义军控制，军营与大帐代行治理',
        unspecified: '此国的行政制度尚未设定'
    };
    const COL: any = { admin: [36, 92, 176], feudal: [186, 72, 52], clan: [58, 128, 58], nomad: [150, 160, 56], tribal: [190, 156, 108], city: [232, 160, 40], republic: [34, 150, 140], theo: [128, 72, 168], monarchy: [188, 132, 36], rebel: [200, 40, 32], unspecified: [212, 205, 190] };
    // 推演的政府组织键 → 制度类；king / empire 看组织风格
    function classOf(key: string, style: string) {
        switch (key) {
            case 'central': return 'admin';
            case 'feudal': return 'feudal';
            case 'clan': return 'clan';
            case 'king':
            case 'empire': return style === 'bureaucratic' ? 'admin' : style === 'feudal' ? 'feudal' : 'monarchy';
            case 'nomad': return 'nomad';
            case 'chief': return 'tribal';
            case 'city': return 'city';
            case 'republic': return 'republic';
            case 'theo': return 'theo';
            case 'vassal': return style === 'bureaucratic' ? 'admin' : style === 'feudal' ? 'feudal' : 'monarchy';
            case 'rebel': return 'rebel';
            case 'colony': return 'admin';
            default: return style === 'bureaucratic' ? 'admin' : style === 'tribal' ? 'tribal' : style === 'feudal' ? 'feudal' : 'monarchy';
        }
    }
    // 现在的国家：优先用推演终局的政府组织键，旧数据按政体推断
    const REGIME_KEY: any = { clan: 'clan', theo: 'theo', republic: 'republic', nomad: 'nomad', vassal: 'vassal', city: 'city', chief: 'chief', central: 'central', feudal: 'feudal', monarchy: 'king' };
    function classOfCountry(k: any) {
        if (!k)
            return 'feudal';
        if (k.form === 'unspecified' && !k.govKey)
            return 'unspecified';
        let key = k.govKey;
        if (!key)
            key = REGIME_KEY[k.regime] || (k.regime === 'monarchy' ? (k.imperial ? 'empire' : 'king') : ({ nomadic: 'nomad', chiefdom: 'chief', cityRepublic: 'city', republic: 'republic', league: 'chief', empire: 'empire', theocracy: 'theo', vassal: 'vassal' } as any)[k.form] || 'king');
        return classOf(key, k.govStyle);
    }
    // 法师参政资格随人口和法师迁徙变动，个人施法能力另由君统记录。
    const ARCANE: any = {
        admin:    ['秘法官僚制',[83,65,190],'朝廷任免地方官，法师以官职参与各地治理'],
        feudal:   ['法契分封',[155,44,108],'领地仍由封臣世袭，领主与法师依封契共治'],
        clan:     ['宗族法统',[52,119,116],'宗族各支分领土地，族中施法者参与议政'],
        nomad:    ['灵帐汗廷',[92,110,38],'各部随牧场迁徙，法师与首领共议部族事务'],
        tribal:   ['巫觋酋邦',[146,97,65],'巫觋与长老辅佐酋长，氏族保留自治'],
        city:     ['法师自治城',[9,144,189],'本城及近郊自治，法师参与城中议事'],
        republic: ['术士议会',[20,77,94],'法师通过议会参与治理，执政者由选任产生'],
        theo:     ['神谕教廷',[103,43,109],'教权与政权合一，施法者参与祭司统治'],
        monarchy: ['奥术王权',[216,87,142],'君主亲掌朝政，由宫廷法师协理国事']
    };
    const MAGIC_KEYS: any = [];
    for (const [base,[name,color,desc]] of (Object.entries(ARCANE) as any)) {
        const k='arcane-'+base;
        MAGIC_KEYS.push(k);
        NAME[k]=name;
        COL[k]=color;
        DESC[k]=NAME[base]+' · '+desc;
    }
    ORDER.push(...MAGIC_KEYS);
    function institution(base: any, state: any) {
        return state?.mageState && ARCANE[base] ? 'arcane-'+base : base;
    }
    // 形制与行政制度不是一回事。手绘国家仍沿用推演的 form / regime / govKey 字段，
    // 另存所选制度，以便区分明确选择普通官制与按法师人口自然演变。
    const REGIMES: any = [], options = new Map();
    function add(key: any, label: any, group: any, form: any, govKey: any, cls: any, loose: any = null, regime: any = key) {
        REGIMES.push({key,label,group});
        options.set(key,{key,label,cls,form,govKey,loose,regime});
    }
    for (const [key,label,color,desc] of [
        ['primitive','落后政体',[165,132,91],'在山林、河谷和草原以采集、渔猎为生的诸部，各氏族自行管理'],
        ['tribal-loose','部落联盟',[133,111,49],'各部首领共同议事，境内各部仍自领其地'],
        ['league','联盟制',[54,135,168],'各成员保留自治权，共同议事决定联盟事务'],
        ['empire','帝国',[156,100,47],'帝号下的君主政权，中央统辖各地'],
        ['vassal','附庸国',[124,130,162],'保留自己的疆土与朝廷，宗主关系由国家设置另行指定'],
        ['colony','殖民地',[49,109,111],'由总督管理地方事务']
    ] as any) {
        ORDER.push(key);
        NAME[key]=label;
        COL[key]=color;
        DESC[key]=desc;
    }
    add('primitive','落后政体（诸部）','松散政体','primitive','chief','primitive','primitive');
    add('tribal','部落联盟','松散政体','tribal','chief','tribal-loose','tribal');
    add('nomad','游牧政体','松散政体','nomadic','nomad','nomad','nomadic');
    add('chief','酋邦','常规政体','chiefdom','chief','tribal');
    add('clan','氏族制','常规政体','monarchy','clan','clan');
    add('city','城邦制','常规政体','cityRepublic','city','city');
    add('league','联盟制','常规政体','league','chief','league');
    add('monarchy','君主亲政','常规政体','monarchy','king','monarchy');
    add('feudal','封建制','常规政体','monarchy','feudal','feudal');
    add('central','行政制（集权）','常规政体','monarchy','central','admin');
    add('republic','共和制','常规政体','republic','republic','republic');
    add('theo','神权制','常规政体','theocracy','theo','theo');
    add('empire','帝国','特殊形制','empire','empire','empire');
    add('vassal','附庸国','特殊形制','vassal','vassal','vassal');
    add('rebel','起义政权','特殊形制','rebel','rebel','rebel');
    add('colony','殖民地','特殊形制','colony','colony','colony');
    for(const key of MAGIC_KEYS) {
        const base=key.slice(7), regular=options.get(base==='admin'?'central':base==='tribal'?'chief':base);
        add(key,NAME[key],'魔法政体',regular.form,regular.govKey,key,regular.loose,regular.regime);
    }
    const regimeName = (key: any) => options.get(key)?.label || NAME['unspecified'];
    const regimeClass = (key: any) => options.get(key)?.cls || 'unspecified';
    const plainRegime = (key: any) => MAGIC_KEYS.includes(key) ? options.get(key).regime : key;
    const looseClass = (k: any) => k==='primitive'?'primitive':k==='tribal'?'tribal-loose':k==='nomadic'?'nomad':null;
    function mapClass(k: any) {
        if (k?.regimeOverride) return regimeClass(k.regimeOverride);
        if (k?.fromHistory==null && options.has(k?.currentRegime)) return regimeClass(k.currentRegime);
        return institution(looseClass(k?.loose) || classOfCountry(k),k?.community);
    }
    function regimeKey(c: any) {
        if (!c || c.form==='unspecified') return null;
        if (c.regimeOverride) return c.regimeOverride;
        const cls=mapClass(c);
        if (MAGIC_KEYS.includes(cls)) return cls;
        if (c.loose) return c.loose==='nomadic'?'nomad':c.loose;
        if (c.imperial || c.form==='empire') return 'empire';
        return c.regime || ({nomadic:'nomad',chiefdom:'chief',cityRepublic:'city',theocracy:'theo'} as any)[c.form] || c.form || null;
    }
    const attributes=['form','formLabel','regime','gov','govKey','govStyle','imperial','loose','rulerUnresolved','gradKm','gradCell','constitution','impAuthority'];
    function regimeFields(key: any, cfg: any) {
        const entry=options.get(key);
        if (!entry) throw Error('未识别的国家政体，请重新选择政体');
        if (MAGIC_KEYS.includes(key) && !cfg?.magic?.enabled)
            throw Error('「'+entry.label+'」是魔法政体，请启用魔法或改选普通政体');
        const {form,regime,govKey,loose,label}=entry;
        return {form,regime,govKey,loose,formLabel:label,gov:label,govStyle:govKey==='central'?'bureaucratic':'',
            imperial:key==='empire',gradKm:loose?(loose==='nomadic'?900:320):0};
    }
    // 当代重编从未覆盖的记录重新开始，清除手选后可还原真实官名、帝号和松散边界。
    // 旧版 regimeOverride 键 → 新版 Institutions 28 原型 ID 无损映射
    const REGIME_TO_INSTITUTION: Record<string, string> = {
        primitive: 'band',
        tribal: 'league',
        nomad: 'khan',
        chief: 'chief',
        clan: 'zhou',
        city: 'city',
        league: 'elective',
        monarchy: 'king',
        feudal: 'feudal',
        central: 'county',
        republic: 'republic',
        theo: 'theo',
        empire: 'county',
        vassal: 'feudal',
        rebel: 'rebel',
        colony: 'roman',
        'arcane-admin': 'arcane',
        'arcane-feudal': 'mage',
        'arcane-clan': 'zhou',
        'arcane-nomad': 'khan',
        'arcane-tribal': 'league',
        'arcane-city': 'relief',
        'arcane-republic': 'guild',
        'arcane-theo': 'theo',
        'arcane-monarchy': 'mage'
    };
    function applyRegime(target: any, source: any, row: any, cfg: any) {
        const original=source?.regimeBase || source;
        const magic=!!cfg?.magic?.enabled;
        if (!magic && (target.community?.mageState || target.community?.mageRuler || target.community?.mages))
            target.community={...target.community,mageState:false,mages:0,mageRuler:null,immigrantMages:0};
        if (!magic && target.currentRegime) target.currentRegime=plainRegime(target.currentRegime);
        const prior: Record<string, unknown> = {};
        if (!magic && MAGIC_KEYS.includes(original?.currentRegime) && source.fromHistory==null) {
            Object.assign(prior,regimeFields(plainRegime(original.currentRegime),cfg));
        } else if (original?.form) {
            for (const k of attributes) if (Object.hasOwn(original,k)) prior[k]=original[k];
        } else if (row?.currentRegime) {
            const inherited=magic ? row.currentRegime : plainRegime(row.currentRegime);
            Object.assign(prior,regimeFields(inherited,cfg));
            target.currentRegime=inherited;
        } else Object.assign(prior,{form:'unspecified',formLabel:NAME['unspecified'],regime:null,govKey:null});
        for (const k of attributes) delete target[k];
        delete target.regimeBase;
        delete target.regimeOverride;
        delete target.institutionOverride;
        Object.assign(target,prior);
        const instOvr = row?.institutionOverride as { base?: string; name?: string; clauses?: readonly string[]; size?: number; suffix?: string; ethics?: Record<string, number>; terms?: Record<string, string>; visualStyle?: string; structure?: string; districtFamily?: string; impAuthority?: number; custom?: boolean } | undefined;
        const key=row?.regimeOverride;
        const MAGIC_INST_BASES = new Set(['mage', 'guild', 'arcane', 'relief']);
        if (instOvr && instOvr.base && G.Institutions?.buildOverride && (magic || !MAGIC_INST_BASES.has(instOvr.base))) {
            const safeInstOvr = magic ? instOvr : {
                ...instOvr,
                clauses: Array.isArray(instOvr.clauses) ? instOvr.clauses.filter(c => c !== '法师军团' && c !== '施法者特权') : instOvr.clauses
            };
            const built = G.Institutions.buildOverride(safeInstOvr);
            const fallbackKey = built.key === 'king' ? 'monarchy' : built.key === 'central' ? 'central' : built.key === 'nomad' ? 'nomad' : built.key === 'chief' ? 'chief' : built.key === 'city' ? 'city' : built.key === 'republic' ? 'republic' : built.key === 'theo' ? 'theo' : built.key === 'rebel' ? 'rebel' : built.key === 'clan' ? 'clan' : built.key === 'feudal' ? 'feudal' : 'monarchy';
            const baseFields = options.has(fallbackKey) ? regimeFields(fallbackKey, cfg) : { form: 'monarchy', regime: 'monarchy', govKey: built.key, loose: null, formLabel: built.name, gov: built.name, govStyle: built.style, imperial: false, gradKm: 0 };
            Object.assign(target, baseFields, {
                formLabel: built.name,
                gov: built.name,
                govKey: built.key,
                govStyle: built.style,
                constitution: built,
                institutionOverride: safeInstOvr,
                regimeOverride: key || fallbackKey,
                regimeBase: prior,
                rulerUnresolved: true
            });
            if (built.structure !== 'confederation') delete target.impAuthority;
            else if (typeof instOvr.impAuthority === 'number' && Number.isFinite(instOvr.impAuthority)) {
                target.impAuthority = Math.max(0, Math.min(1, instOvr.impAuthority));
            }
            if (!baseFields.gradKm) delete target.gradCell;
            return;
        }
        if (!key) return;
        const fields=regimeFields(key,cfg);
        const changed=key!==regimeKey(target);
        Object.assign(target,fields,{regimeOverride:key,regimeBase:prior});
        if (G.Institutions?.buildOverride) {
            const mappedId = REGIME_TO_INSTITUTION[key];
            if (mappedId) target.constitution = G.Institutions.buildOverride({ base: mappedId });
            if (target.constitution?.structure !== 'confederation') delete target.impAuthority;
        }
        if (changed) target.rulerUnresolved=true;
        if (!fields.gradKm) delete target.gradCell;
    }
    function exportRegime(country: any) {
        const base=country.regimeBase || country;
        return {regime:regimeKey(base===country?country:{...base,community:country.community,fromHistory:country.fromHistory,currentRegime:country.currentRegime}),
            regimeOverride:country.regimeOverride ?? null,gradKm:base.gradKm || 0};
    }
    const byYear = (q: any, y: any) => q.community?.findLast((t: any)=>t.year<=y);
    function mapClassAt(q: any, y: any) {
        const current=q.creationCurrent && y>=q.creationCurrent.year ? q.creationCurrent : null;
        if (current?.regimeOverride) return regimeClass(current.regimeOverride);
        const loose=current ? current.loose : q.looseUntil==null || y<q.looseUntil ? q.loose : null;
        const g=q.gov.findLast((t: any)=>t[0]<=y);
        return institution(looseClass(loose) || (g?classOf(g[2],g[4]?.style??g[3]):'feudal'),byYear(q,y));
    }
    // 对外关系独立于国内政制。以宗主名义治理的边区及对外属国不参与邦联选举。
    // 份额是可调用国力的划拨，宗主收取的数值从属国扣除。没有重复征收粮食或人口。
    const subjectRules: Record<string, { label: string; share: number }> = {
        submit: { label: '普通附庸', share: .18 },
        split: { label: '分封属国', share: .22 },
        confed: { label: '盟约属国', share: .10 },
        protectorate: { label: '边疆属地', share: .30 },
        tributary: { label: '朝贡国', share: .08 },
        colony: { label: '自治殖民地', share: .16 },
        satellite: { label: '卫星国', share: .06 }
    };
    function subjectRule(kind?: string | null) {
        return subjectRules[kind && Object.hasOwn(subjectRules, kind) ? kind : 'submit'];
    }
    const subjectLabel = (kind?: string | null, frontier?: { label: string } | null) =>
        kind === 'protectorate' && frontier ? frontier.label : subjectRule(kind).label;
    function subjectDuty(kind?: string | null, title = '宗主'): string {
        const share = Math.round(subjectRule(kind).share * 100);
        const duty = kind === 'tributary' ? `纳贡，${title}不自动出兵`
            : kind === 'satellite' ? `外交跟随${title}，可自卫`
            : kind === 'colony' ? '地方自治，限本地用兵'
            : kind === 'protectorate' ? '驻防边疆，限本地用兵'
            : `受袭时可获${title}就近支援`;
        return duty + ' · ' + title + '可调用 ' + share + '% 国力';
    }
    function electorAt(q: { electorOf?: number; electorLog?: number[] }, year: number, end: number): number {
        if (year >= end) return q.electorOf ?? -1;
        const log = q.electorLog;
        if (log) for (let i = log.length - 2; i >= 0; i -= 2)
            if (log[i] <= year) return log[i + 1];
        return -1;
    }
    function subjectOffice(subject: { vassalKind?: string; protectorate?: { label: string }; isElector?: boolean },
        lord?: { confederation?: boolean; personalUnion?: boolean }) {
        const title = subjectLabel(subject.vassalKind, subject.protectorate);
        const eligible = canJoinConfederation(subject);
        const office = eligible && lord?.confederation ? (subject.isElector ? '邦联选侯' : '邦联诸侯')
            : eligible && lord?.personalUnion ? '联统成员' : '';
        const liegeTitle = office ? '共主' : '宗主';
        return { label: office || title, liegeTitle,
            duty: (office ? title + ' · ' : '') + subjectDuty(subject.vassalKind, liegeTitle) };
    }
    function frontierName(short: string, term: SubjectTerm | null): string {
        const suffix = term?.protectorate?.suffix;
        return suffix && !short.endsWith(suffix) ? short + suffix : short;
    }
    const subjectShare = (kind?: string | null) => subjectRule(kind).share;
    interface SubjectTerm {
        kind: string;
        protectorate?: { label: string; role?: string; terrain?: string; suffix?: string };
    }
    // 每一对 vas 年月与宗主对应一份当时的约定。解除关系的项为 null。
    function subjectAt(q: {
        born?: number; died?: number | null;
        vas?: number[]; subjectTerms?: (SubjectTerm | null)[];
        creationCurrent?: { year: number; subject?: SubjectTerm | null };
    }, y: number): SubjectTerm | null {
        if ((q.born != null && y < q.born) || (q.died != null && y >= q.died)) return null;
        const current = q.creationCurrent;
        if (current && y >= current.year && current.subject !== undefined) return current.subject;
        const log = q.vas;
        if (log) for (let i = log.length - 2; i >= 0; i -= 2)
            if (log[i] <= y) return q.subjectTerms?.[i / 2] ?? null;
        return null;
    }
    function authorityAt(q: {
        authorityLog?: number[];
        creationCurrent?: { year: number; impAuthority?: number };
    }, year: number): number {
        const current = q.creationCurrent;
        if (current && year >= current.year && current.impAuthority != null) return Math.round(100 * current.impAuthority);
        const log = q.authorityLog;
        if (log) for (let i = log.length - 2; i >= 0; i -= 2) if (log[i] <= year) return log[i + 1];
        return 55;
    }
    function canJoinConfederation(subject: { protectorate?: unknown; vassalKind?: string | null }): boolean {
        const kind = subject.vassalKind;
        return !subject.protectorate && kind !== 'protectorate' && kind !== 'tributary' && kind !== 'satellite' && kind !== 'colony';
    }
    function liegeAt(q: {
        born?: number; died?: number | null;
        creationCurrent?: { liege?: number | null; year: number }; vas?: number[];
    }, y: number) {
        if ((q.born != null && y < q.born) || (q.died != null && y >= q.died)) return -1;
        const current=q.creationCurrent;
        if (current?.liege!=null && y>=current.year) return current.liege;
        const log = q.vas;
        if (log) for (let i = log.length - 2; i >= 0; i -= 2)
            if (log[i] <= y) return log[i + 1];
        return -1;
    }
    // 编辑现世不重写原始编年。仅在打包最后一年的显示数据时更新仍有历史对应的国家。
    function currentPolities(archive: any, countries: any, year: number) {
        const rows=archive.slice();
        for (const c of countries) {
            const i=c.fromHistory, q=archive[i];
            if (!q) continue;
            const prior=q.creationCurrent;
            const religion=c.religionOverride!=null ? c.religion : null;
            // 现况国家表和历史政权表的顺序不同。新建且没有历史的宗主不能错配给同号政权。
            let histLiege = -1;
            for (let k = 0; q.vas && k < q.vas.length && q.vas[k] <= year; k += 2)
                histLiege = q.vas[k + 1];
            const lord=countries[c.liege]?.fromHistory;
            const currentLiege=archive[lord] && lord!==i ? lord : -1;
            const liege=c.liegeOverride==null && prior?.liege==null ? (currentLiege !== histLiege ? currentLiege : null) : currentLiege;
            const previousTerm = subjectAt(q, year);
            const elector = c.isElector && currentLiege >= 0 && countries[c.liege].confederation &&
                canJoinConfederation(c) ? currentLiege : undefined;
            const subject = currentLiege < 0 ? null : {
                kind: c.vassalKind || 'submit', ...(c.protectorate && { protectorate: c.protectorate })
            };
            const changedTerm = previousTerm?.kind !== subject?.kind ||
                previousTerm?.protectorate?.label !== subject?.protectorate?.label ||
                previousTerm?.protectorate?.suffix !== subject?.protectorate?.suffix ||
                previousTerm?.protectorate?.role !== subject?.protectorate?.role;
            // 两次编辑可以保留同一个政体基型、只调整条款或共主权威。
            const regimeChanged=!!c.regimeOverride || !!prior?.regimeOverride;
            const nameChanged = prior ? prior.name !== c.name : Boolean(c.nameOverride && c.nameOverride === c.name);
            if (!changedTerm && !regimeChanged && !nameChanged && elector === q.electorOf &&
                (prior?.religion ?? null) === religion && (prior?.liege ?? null) === liege) continue;
            let gov=q.gov;
            if (regimeChanged) {
                gov=q.gov.filter((g: [number, ...unknown[]])=>g[0]<year);
                if (c.govKey) gov.push([year,c.gov,c.govKey,c.govStyle,c.constitution]);
            }
            const current={...prior,year,name:c.name,religion,liege,subject,regimeOverride:c.regimeOverride,
                impAuthority:c.impAuthority,loose:c.loose || null,rulerUnresolved:!!c.rulerUnresolved};
            const row = { ...q, gov, creationCurrent: current };
            if (elector !== undefined) row.electorOf = elector;
            else delete row.electorOf;
            if (subject?.protectorate) row.protectorate = subject.protectorate;
            else delete row.protectorate;
            if (c.confederation && c.impAuthority != null) row.impAuthority = c.impAuthority;
            else delete row.impAuthority;
            rows[i] = row;
        }
        return rows;
    }
    // 合并两条时间线。同年更换官制且法师势力兴衰，只留这一年的最终制度。
    function stages(q: any) {
        const years: any=new Set(q.gov.map((g: any)=>g[0]));
        let active=false;
        for(const state of q.community || []){
            if(active!==state.mageState)years.add(state.year);
            active=state.mageState;
        }
        const rows: any=[];
        let index=-1,previous: any;
        for(const year of [...years].sort((a: any, b: any)=>a-b)){
            while(index+1<q.gov.length && q.gov[index+1][0]<=year)index++;
            if(index<0)continue;
            const g=q.gov[index],base=classOf(g[2],g[4]?.style??g[3]),key=mapClassAt(q,year);
            if(g[0]!==year && previous===key)continue;
            const show=key!==base || MAGIC_KEYS.includes(previous);
            const specified=q.creationCurrent?.regimeOverride && year>=q.creationCurrent.year;
            const label=g[4] && !specified && g[4].name!==g[1] ? g[4].name+' · '+g[1] : g[1];
            rows.push([year,show && !specified && NAME[key]!==label?NAME[key]+' · '+label:label]);
            previous=key;
        }
        return rows;
    }
    G.AdminSys = { stages, ORDER, NAME, DESC, COL, MAGIC_KEYS, REGIME_TO_INSTITUTION, classOf, classOfCountry, mapClass, mapClassAt, institution, byYear,
        REGIMES, regimeName, regimeClass, plainRegime, applyRegime, exportRegime, currentPolities, liegeAt, subjectAt, subjectLabel, subjectShare, subjectDuty, subjectOffice, frontierName, authorityAt, electorAt, canJoinConfederation };
})(typeof self !== 'undefined' ? self : this);
