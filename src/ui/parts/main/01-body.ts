    'use strict';
    const mainDollar = (id: string): any => document.getElementById(id);
    const escMain = (x: unknown) => String(x ?? '').replace(/[&<>"]/g, (c: string) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]));
    const fmtPopMain = (n: number) => n >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + ' 亿' : n >= 1e4 ? Math.round(n / 1e4) + ' 万' : String(Math.round(n));
    const SEASONS = ['春分', '夏至', '秋分', '冬至'];
    const SEASON_OVERLAYS = [['wind', '风向'], ['pressure', '气压'], ['currents', '冷暖洋流'], ['srivers', '季节河流']];
    const TOPICS = {
        geo: [['terrain', '地形与水系'], ['compo', '综合地图'], ['koppen', '柯本气候分类'], ['biome', '生物群系'], ['soil', '土壤分析'], ['basin', '水文流域'], ['agri', '农业潜力'], ['habit', '宜居度'], ['veg', '植被覆盖'], ['resources', '资源分布'], ['magic', '魔法之风']],
        human: [['pop', '人口分布'], ['species', '物种分布'], ['culture', '文明影响范围'], ['language', '语言影响范围'], ['religion', '宗教影响范围'], ['country', '国家疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['province', '省份疆域'], ['dejure', '法理疆域'], ['poi', '兴趣点地图'], ['trade', '贸易地图']]
    };
    const SEASON_MAPS = [['sprecip', '季节降水'], ['stemp', '季节气温'], ['smonsoon', '季风风场'], ['scurrent', '洋流与沿岸气温'], ['ocean', '海洋生态与航境']];
    const PLATE_MAPS = [['plates', '板块构造'], ['geology', '岩性'], ['hazard', '自然灾害风险']];
    const TOPIC_NAME = Object.fromEntries([...TOPICS.geo, ...TOPICS.human, ['heritage', '兴趣点地图'], ...SEASON_MAPS, ...PLATE_MAPS]);
    const AUX = [['elev', '高程'], ['depth', '海深'], ['grid', '经纬线'], ['coast', '海岸与等高线'], ['lakes', '湖泊'], ['snow', '积雪与海冰（估计）'], ['landform', '地貌符号'], ['frost', '冻土潜势'], ['polar', '极圈与极点'], ['rivers', '河流'], ['names', '地理名称（山脉、湖海、河流）'], ['cities', '城市聚落'], ['roads', '交通网络'], ['borders', '国界与国名'], ['nominal', '名义势力范围'], ['works', '重大工程'], ['wonders', '奇观'], ['naturals', '自然胜景']];
    const appMain: any = {
        data: null, tab: 'geo', topics: { geo: 'terrain', human: 'country', season: 'sprecip', plates: 'plates' }, season: 0,
        aux: { elev: true, depth: true, grid: false, coast: true, lakes: true, snow: true, landform: true, style: (() => { try {
                return localStorage.getItem('planet-map-style') || 'default';
            }
            catch (e) {
                return 'default';
            } })(), frost: false, polar: true, rivers: true, names: true, cities: true, roads: true, borders: false, nominal: false, works: true, wonders: true, naturals: true,
            // 综合地图的人文叠图：叠哪一张人文图、不透明度（0 只看地理；拉满时地理底色褪成灰度，人文颜色盖在上面）
            hum: (() => { try {
                return localStorage.getItem('planet-compo-hum') || 'country';
            }
            catch {
                return 'country';
            } })(), humA: (() => { try {
                const v = parseFloat(localStorage.getItem('planet-compo-huma') ?? '');
                return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
            }
            catch {
                return 0;
            } })() },
        basinMode: 'basins', rockMode: 'rock', hazard: 'all',
        sx: { wind: false, pressure: false, currents: false, srivers: true },
        tool: null, hover: true, state: null, thumbs: {},
        topic() { return this.topics[this.tab]; },
        auxObj() { const a = this.aux; return { magicMode: this.magic?.mode, naturals: a.naturals, elev: a.elev, depth: a.depth, lakes: a.lakes, snow: a.snow, frost: a.frost, landform: a.landform, style: a.style, coast: a.coast, borders: a.borders, nominal: a.nominal, gray: !!a.gray, djRoot: !!this.djRoot, hum: a.hum, humA: this.topic() === 'compo' ? a.humA : 0, dpr: Math.min(3, window.devicePixelRatio || 1) }; }
    };
    G.app = appMain;
    type DistributionFilterMain = { ids: string[]; match: DistributionMatch };
    type DistributionLayerMain = DistributionTopic | BalanceLayer;
    const distributionFilters: Record<DistributionLayerMain, DistributionFilterMain> = {
        biodiversity: { ids: [], match: 'any' }, civilizations: { ids: [], match: 'any' }, resources: { ids: [], match: 'any' },
        needs: { ids: [], match: 'any' }, goods: { ids: [], match: 'any' }
    };
    type ProductionDisplayMain = { year: number; total?: number; rows: (ProductionRanking['rows'][number] & { name: string })[] };
    let productionFilterMain: DistributionFilterMain | undefined;
    let productionMain: ProductionDisplayMain | null | undefined;
    const activeFilterMain = (layer: DistributionLayerMain) =>
        layer === 'resources' && productionFilterMain ? productionFilterMain : distributionFilters[layer];
    let tradeSelectionMain: TradeSelection = {};
    let tradeDisplayMain: TradeDisplay | undefined;
    let tradeClickSeqMain = 0;
    let committingWorld = false;
    appMain.tradePanel = () => appMain.topic() === 'trade' && !G.DeepMap?.layer ? tradeDisplayMain?.panel : undefined;
    let speciesLayer: SpeciesLayer = 'biodiversity';
    let resourceLayer: 'resources' | BalanceLayer = 'resources';
    let balanceTrade: BalanceTrade = 'after';
    function distributionItemsMain(layer: DistributionLayerMain) {
        if (layer === 'needs') return ResourceRules.needs.map(need => ({ ...need, color: ResourceBalance.colors[need.id] }));
        const species: PlanetSpecies[] = appMain.data?.cfg?.speciesLibraries ?? [];
        const resources: ResourceItem[] = appMain.data?.cfg?.resourceLibraries ?? [];
        if (layer === 'resources') return resources.map(({ id, label, color, sources, yieldRate, rarity, unit }) => {
            const ore = sources?.find(s => s.mineral)?.mineral;
            const icon = ore && Object.hasOwn(G.GeoAtlas.resources, ore) ? G.MapView.mineralSvg(ore) : '';
            const methods = productionFilterMain?.ids[0] === id
                ? sources.map(s => ResourceRules.templates.find(t => t.id === s.template)?.method) : [];
            const stockNote = (methods.includes('forest') ? '同一林地的采伐品分摊储量和年采伐量。' : '') +
                (methods.includes('hunt') ? '猎物只扣一次，储量按该产物的可得量折算。' : '');
            return { id, label, color, icon, unit, stockNote, description: `计量单位 ${unit} · 出产率 ${yieldRate}% · 稀有度 ${rarity}%` };
        });
        const entries = layer === 'goods' ? resources : layer === 'civilizations'
            ? DistributionAtlas.civilizations(species, appMain.data?.mapTables?.cultures ?? []) : species;
        return entries.map(({ id, label, color }) => ({ id, label, color }));
    }
    function distributionPanelMain(topic: string = appMain.topic()) {
        if (!appMain.data || G.DeepMap?.layer || (topic !== 'species' && topic !== 'resources')) return null;
        const layer: DistributionLayerMain = topic === 'species' ? speciesLayer : resourceLayer;
        const filter = activeFilterMain(layer), items = distributionItemsMain(layer);
        const choices = items.filter(item => filter.ids.includes(item.id));
        const title = { resources:'资源丰度', biodiversity:'物种丰富度', civilizations:'文明种族', needs:'需求大项', goods:'单项供需' }[layer];
        const caption = !choices.length ? title : choices.slice(0, 2).map(x => x.label).join(filter.match === 'all' ? ' ∩ ' : '、') +
            (choices.length > 2 ? ' 等' + choices.length + '项' : '');
        const color = choices[0]?.color;
        const ramp = (layer === 'resources' || layer === 'biodiversity') && choices.length <= 1 ?
            DistributionAtlas.ramp(layer, typeof color === 'string' ? undefined : color).map(rgb => 'rgb(' + rgb.join(',') + ')') : [];
        const species = layer === 'biodiversity' && choices.length === 1 ?
            (appMain.data.cfg.speciesLibraries as PlanetSpecies[]).find(s => s.id === choices[0].id) : null;
        const products = species?.resourceEnabled && !species.intelligent ?
            (appMain.data.cfg.resourceLibraries as ResourceItem[]).filter(item=>item.sources.some(s=>s.species===species.id)).map(x=>x.label) : [];
        const metric = layer === 'resources' ? (choices.length ? '本地产出指数' : '平均产出指数') :
            layer === 'biodiversity' ? (choices.length ? species?.intelligent ? '人口占比' : '自然适生度' : '物种数') : '';
        const max = layer === 'biodiversity' && !choices.length ? items.length :
            layer === 'resources' ? '100%+' : 100;
        const ranking = layer === 'resources' && productionFilterMain ? { data: productionMain } : undefined;
        return { topic, layer, items, caption, ramp, metric, max, products, ...filter, ranking, balanceTrade };
    }
    appMain.distributionPanel = distributionPanelMain;
    // 仅串行化当前专题的显示条件。世界键按原字节保留，特别是内置地球的百分号转义。
    appMain.geoView = (topic: string = appMain.topic()) => {
        if (topic === 'trade') return tradeSelectionMain;
        const { basinMode, rockMode, hazard } = appMain;
        if (topic === 'species' || topic === 'resources') {
            const { ids, match } = activeFilterMain(topic === 'species' ? speciesLayer : resourceLayer);
            if (topic === 'resources' && resourceLayer !== 'resources') return {
                balanceLayer: resourceLayer, distributionIds: ids, ...(balanceTrade !== 'after' && { balanceTrade })
            };
            return { ...(topic === 'species' && { distributionLayer: speciesLayer }), distributionIds: ids, distributionMatch: match };
        }
        if (topic === 'basin') return { basinMode };
        if (topic === 'geology') return { rockMode };
        if (topic === 'hazard') return { hazard };
        return {};
    };
    function restoreMapView(hash: string): string {
        const params = new URLSearchParams(hash.replace(/^#/, ''));
        const topic = params.get('topic') || (params.has('basinMode') ? 'basin' : '');
        for (const [tab, entries] of Object.entries({ ...TOPICS, season: SEASON_MAPS, plates: PLATE_MAPS })) {
            if (!entries.some(([key]) => key === topic)) continue;
            appMain.tab = tab;
            appMain.topics[tab] = topic;
            const season = params.get('season');
            if (season && /^[0-3]$/.test(season)) appMain.season = Number(season);
            const hazard = params.get('hazard');
            productionFilterMain = undefined;
            tradeSelectionMain = {};
            balanceTrade = 'after';
            if (topic === 'trade') {
                const country=params.get('tradeCountry'), group=params.get('tradeGroup'), mode=params.get('tradeMode'), good=params.get('tradeGood');
                if (group==='all'||group==='food'||group==='goods'||group==='minerals') tradeSelectionMain.tradeGroup=group;
                if (mode==='road'||mode==='river'||mode==='sea'||mode==='any') tradeSelectionMain.tradeMode=mode;
                if (country && /^\d+$/.test(country)) tradeSelectionMain.tradeCountry = Number(country);
                if (good) tradeSelectionMain.tradeGood=good;
            }
            if (topic === 'species' || topic === 'resources') {
                if (topic === 'species') speciesLayer = params.get('distributionLayer') === 'civilizations' ? 'civilizations' : 'biodiversity';
                const balance = params.get('balanceLayer'), phase = params.get('balanceTrade');
                if (topic === 'resources' && (balance === 'needs' || balance === 'goods') && (phase === 'before' || phase === 'impact')) balanceTrade = phase;
                if (topic === 'resources') resourceLayer = balance === 'needs' || balance === 'goods' ? balance : 'resources';
                const ids = [...new Set((params.get('distributionIds') || '').split(',').filter(Boolean))].sort();
                const match = params.get('distributionMatch') === 'all' && ids.length > 1 ? 'all' : 'any';
                const layer = topic === 'species' ? speciesLayer : resourceLayer;
                distributionFilters[layer] = layer === 'goods' || layer === 'needs' ? { ids: ids.slice(0, 1), match: 'any' } : { ids, match };
            }
            appMain.basinMode = params.get('basinMode') === 'regime' ? 'regime' : 'basins';
            appMain.rockMode = params.get('rockMode') === 'grey' ? 'grey' : 'rock';
            appMain.hazard = hazard && Object.hasOwn(G.GeoAtlas.hazards, hazard) ? hazard : 'all';
            break;
        }
        return hash.replace(/&(?:topic|season|basinMode|rockMode|hazard|distributionLayer|balanceLayer|balanceTrade|distributionIds|distributionMatch|tradeGroup|tradeMode|tradeCountry|tradeGood)=[^&]*/g, '');
    }
    function syncMapUrl(): void {
        if (!appMain.state || !appMain.data || G.Studio?.isOpen || G.Timeline?.on) return;
        const topic = appMain.topic(), params = new URLSearchParams({ topic, ...appMain.geoView() });
        if ((appMain.tab === 'season' && topic !== 'scurrent') || topic === 'magic') params.set('season', String(appMain.season));
        const hash = '#' + appMain.worldKey() + (topic === 'terrain' ? '' : '&' + params);
        if (hash !== location.hash) history.replaceState(null, '', hash);
        window.dispatchEvent(new Event('planet-map-view'));
    }
    appMain.magicCommand = (key: string) => G.MagicMap.command(appMain, key, pick);
    // ---------- 专题注记文字：类别名 + 小字说明 + 注记颜色（取该类配色加深）+ 可改名的对象 ----------
    const BINS: Record<string, string[][]> = {
        pop: [['人烟稀少'], ['人口稀疏'], ['人口中等'], ['人口稠密'], ['人口密集']],
        agri: [['不宜农耕', '低于 20 分'], ['农业潜力低', '20–45 分'], ['农业潜力中等', '45–70 分'], ['农业潜力高', '70 分及以上']],
        habit: [['不宜居', '低于 20 分'], ['宜居度低', '20–45 分'], ['宜居度中等', '45–70 分'], ['宜居度高', '70 分及以上']],
        veg: [['低覆盖地表', '覆盖低于 25%'], ['植被稀疏', '25–50%'], ['植被中等', '50–75%'], ['植被茂密', '覆盖 ≥ 75%']],
        govern: [['直接治理', '朝廷直辖'], ['间接治理', '委托地方'], ['名义统治', '宣称而难以控制']]
    };
    const BIN_INK: Record<string, string[]> = { pop: ['#7a6a52', '#8a6a3a', '#9a5a2a', '#8a2f24', '#5a1430'], agri: ['#7a6a52', '#7a6a2a', '#4f6a2a', '#1f5a32'], habit: ['#7a6a52', '#8a5a2a', '#6a6a2a', '#1f6a52'], veg: ['#7a6a52', '#7a6a3a', '#3f6a2f', '#1f5a32'], govern: ['#3f3a36', '#5a524a', '#7a6e62'] };
    const hexInk = (h: string, k: number = 0.5) => { const n = parseInt(h.slice(1), 16); return `rgb(${Math.round((n >> 16 & 255) * k)},${Math.round((n >> 8 & 255) * k)},${Math.round((n & 255) * k)})`; };
    const palInk = (arr: ArrayLike<number> | null | undefined, i: number, k: number = 0.5) => arr && arr.length >= i * 3 + 3 ? `rgb(${Math.round(arr[i * 3] * k)},${Math.round(arr[i * 3 + 1] * k)},${Math.round(arr[i * 3 + 2] * k)})` : null;
    const fmtDensity = (n: number) => n === 0 ? '0' : n < 0.001 ? n.toPrecision(2) : String(Number(n.toPrecision(3)));
    const populationRange = (category: number, stats: { populationDensityUniform: boolean; populationDensityMean: number; populationDensityBreaks: number[] }) => {
        if (stats.populationDensityUniform)
            return `约 ${fmtDensity(stats.populationDensityMean)} 人/km²`;
        const limits = stats.populationDensityBreaks.map(fmtDensity);
        return (category === 0 ? `≤ ${limits[0]}` : category === 4 ? `≥ ${limits[3]}` : `${limits[category - 1]}–${limits[category]}`) + ' 人/km²';
    };
    const cultureOwnerMain = (d: { species: { id: string; label: string }[] }, c: { species?: string }) => d.species.find(s => s.id === c.species)?.label || '未指定种族';
    const topicKinds: Record<string,string> = { country: '国家', province: '省份', culture: '文明', language: '语言', religion: '宗教', species: '种族' };
    const topicKind = (topic: string) => topic === 'govern' || topic === 'system' ? 'country' : topic;
    const topicItems = (d: any, kind: string) => kind === 'species' ? d.species : (d.mapTables[NAME_SRC[kind]] || d[NAME_SRC[kind]]);
    function countryLinkMain(d: any, idx: number, label?: string): string {
        const c = d?.countries?.[idx];
        const text = label || c?.name || '未知国家';
        if (!(idx >= 0) || !c) return escMain(text);
        return `<button type="button" class="rel-link" data-fly="country:${idx}" title="点击定位并查看「${escMain(c.name)}」">${escMain(text)}</button>`;
    }
    // 法定身份取自国家本身，地图上的地方分布（含独立重摇）与历史人口构成分别展示。
    function countryFacts(d: any, k: any) {
        const culture = d.cultures[k.civ] || d.cultures[k.culture], liegeIdx = typeof k.liege === 'number' ? k.liege : -1, liege = d.countries[liegeIdx];
        const regime = k.formLabel || (k.regimeOverride ? G.AdminSys.regimeName(k.regimeOverride) : '未指定');
        const structMap: Record<string, string> = { confederation: '共主邦联', union: '共主联统', fiefdom: '分封王国', unitary: '单体集权', loose: '游牧/部族' };
        const stKey = k.confederation ? 'confederation' : k.personalUnion ? 'union' : (k.constitution?.structure === 'confederation' ? 'fiefdom' : (k.constitution?.structure || (G.Institutions?.structureOf ? G.Institutions.structureOf(k.constitution?.id) : '')));
        const stLabel = structMap[stKey] || '';
        const regimeText = stLabel && !String(regime).includes(stLabel) ? `${regime}（${stLabel}）` : regime;
        const liegeBtn = liege ? countryLinkMain(d, liegeIdx, liege.name) : '';
        const relation = G.AdminSys.subjectOffice(k, liege);
        const office = k.protectorate?.role;
        const vassalTag = liege
            ? { html: `${escMain(relation.label)} · ${relation.liegeTitle} ${liegeBtn}`
                + `<br><span class="rel-meta">${office ? '长官 ' + escMain(office) + ' · ' : ''}${escMain(relation.duty)}</span>` }
            : (k.confederation
                ? `共主邦联 · 帝国权威 ${Math.round((k.impAuthority ?? 0.55) * 100)}%`
                : k.personalUnion
                  ? '共主联统 · 联统主国'
                  : '独立');
        return {
            identity: [['简称', k.short || k.name], ['首都', d.cities[k.capital]?.name || '未设首都'],
                ['主体文明', culture ? culture.name + ' · ' + cultureOwnerMain(d, culture) : '未指定'],
                ['官方语言', d.languages[k.language]?.name || '未指定'], ['国教', d.religions[k.religion]?.name || '无国教']],
            polity: [['政体', regimeText], ['宗主关系', vassalTag]]
        };
    }
    const factsList = (rows: readonly (readonly unknown[])[]) => `<dl class="kv">${rows.map(([k,v]) => {
        const html = v && typeof v === 'object' && 'html' in (v as Record<string, unknown>) ? String((v as { html: unknown }).html) : escMain(v);
        return `<dt>${escMain(k)}</dt><dd>${html}</dd>`;
    }).join('')}</dl>`;
    function strataProfileMain(sample: SocialStratumSample, previous?: SocialStratumSample) {
        const { counts, trade, needs } = sample;
        const population = Number.isFinite(sample.population) && sample.population > 0 ? sample.population : 0;
        const stage = Number.isFinite(sample.stage) ? Math.max(0, Math.min(8, sample.stage)) : 0;
        const eras = ['史前', '新石器时代', '铜石并用时代', '城邦时代', '王国时代', '古典时代', '封建时代', '前近代', '当代'];
        const era = eras[Math.max(0, Math.min(eras.length - 1, Math.round(stage)))];
        const classes = ['自由农牧户', '佃农与役户', '工匠与工人', '商贾与业主', '军士与军户', '官吏与教士', '统治阶层'];
        if (sample.livelihood === 'maritime') classes[0] = '农渔户';
        else if (sample.livelihood === 'pastoral') classes[0] = '自由牧户';
        else if (stage < 1) classes[0] = '采猎户';
        const prevPop = previous && Number.isFinite(previous.population) && previous.population > 0 ? previous.population : 0;
        const rows = counts.map((count, i) => {
            const safeCount = Number.isFinite(count) && count > 0 ? count : 0;
            const share = population > 0 ? safeCount / population : 0;
            const prevShare = prevPop > 0 && previous ? (Number.isFinite(previous.counts[i]) ? previous.counts[i] : 0) / prevPop : 0;
            return {
                count: safeCount, label: classes[i], share,
                change: prevPop > 0 ? share - prevShare : 0,
                color: ['#609577', '#ba9357', '#5188a9', '#a7709a', '#be6952', '#5eacae', '#9181c0'][i]
            };
        });
        const pct = (value: number) => (100 * value).toFixed(1) + '%';
        const changes = ResourceRules.needs.map(({ id, label }) => ({ label, delta: (needs[id] ?? 1) - 1 }))
            .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
        const main = rows.reduce((a, b) => Math.abs(a.change) >= Math.abs(b.change) ? a : b);
        return `<div class="social-strata">
            <div class="strata-total"><b>${era}</b><span>${population.toLocaleString('zh-CN')} 人</span></div>
            <div class="strata-strip" aria-hidden="true">${rows.map(r => `<span style="width:${r.share * 100}%;background:${r.color}"></span>`).join('')}</div>
            ${rows.map((r, i) => `<details class="strata-entry">
                <summary class="strata-row"><span><span style="background:${r.color}"></span>${r.label}</span><span>${r.count.toLocaleString('zh-CN')}</span><b>${pct(r.share)}</b></summary>
                <div class="strata-factors">${ResourceRules.needs.map(({id, label}) => id === 'food' ? '' :
                    `<span>${escMain(label)} <b>×${ResourceRules.householdNeeds[i][id].toFixed(2)}</b></span>`).join('')}</div>
            </details>`).join('')}
            <div class="strata-note">按家庭主要身份估算，含抚养人口。点开阶层可看人均需求倍数。</div>
            ${previous && Math.abs(main.change) >= .0005 ? `<div class="strata-note">较${escMain(G.HistoryDate.label(previous.year))}，${main.label}占比${main.change > 0 ? '上升' : '下降'} ${(Math.abs(main.change) * 100).toFixed(1)} 个百分点。</div>` : ''}
            <div class="strata-total strata-demand"><b>阶层带来的需求变化</b><span>较同等人口基准</span></div>
            <div class="strata-impact">${changes.map(({label, delta}) => `<span>${escMain(label)}<b>${delta > 0 ? '+' : ''}${pct(delta)}</b></span>`).join('')}</div>
            <div class="strata-note">口粮按物种单独核算。${trade === null ? '' : `跨境粮运量相当于口粮需求的 ${pct(trade)}。`}</div>
        </div>`;
    }
    appMain.strataProfile = strataProfileMain;
    function countryProfile(d: any, k: any) {
        const {identity, polity} = countryFacts(d, k);
        const facts = [...identity, ...polity, ['行政制度', G.AdminSys.NAME[G.AdminSys.mapClass(k)]]];
        const rule=k.constitution;
        if(rule){
            facts.push(['国家制度',rule.name],['主流思潮',G.Institutions.leanings(rule.ethics)]);
            if (rule.reason) facts.push(['立制缘由', rule.reason]);
            rule.clauses.forEach((v:string,i:number)=>facts.push([G.Institutions.titles[i],v]));
            const fiscal=rule.fiscal;
            if(fiscal){
                const share=Math.round(fiscal.central*100);
                facts.push(['税赋上缴 / 留用',share+'% / '+(100-share)+'%'],['地方自治人口',Math.round(fiscal.autonomy*100)+'%'],
                    ['跨区应召能力',Math.round(fiscal.service*100)+'%']);
            }
        }
        interface SubjectCountry {
            name: string; liege?: number; isElector?: boolean; vassalKind?: string; protectorate?: { label: string };
        }
        const subjects = new Map<string, string[]>();
        (d.countries as SubjectCountry[]).forEach((c, idx) => {
            if (!c || d.countries[c.liege ?? -1] !== k) return;
            const member = G.AdminSys.canJoinConfederation(c);
            const elector = member && k.confederation && c.isElector;
            const group = G.AdminSys.subjectOffice(c, k).label;
            const links = subjects.get(group) ?? [];
            links.push(countryLinkMain(d, idx, elector ? '★ ' + c.name : c.name));
            subjects.set(group, links);
        });
        for (const [label, links] of subjects) facts.push([label, { html: links.join('、') }]);
        if (Array.isArray(k.allies) && k.allies.length) {
            const allyLinks = (k.allies as number[]).filter((idx) => idx >= 0 && d.countries[idx]).map((idx) => countryLinkMain(d, idx));
            if (allyLinks.length) facts.push(['同盟国', { html: allyLinks.join('、') }]);
        }
        return factsList(facts) + (k.strata ? '<h5>社会阶层</h5>' + strataProfileMain(k.strata) : '');
    }
    appMain.dejureName = (o: any) => appMain.noPrefix && o.aliasBare ? o.aliasBare : appMain.noPrefix && o.bare ? o.bare + o.suffix : o.name; // 直属头衔（分治后旧帝国的余部称“西×”）
    appMain.dejureRootName = (o: any) => appMain.noPrefix && o.bare ? o.bare + o.suffix : o.rootName || o.name; // 按法统看：本名
    appMain.zoneText = (t: string, z: any) => {
        const d = appMain.data, pal = d.pal, c = z.c;
        if (t === 'species') {
            if (appMain.topic() === 'species' && (speciesLayer !== 'civilizations' || distributionFilters.civilizations.ids.length)) return [];
            const o = d.species[c];
            return o ? [o.label, '', palInk(pal.species, c, 0.45)] : [];
        }
        if (t === 'culture') {
            const o = d.mapTables.cultures[c];
            return o ? [o.name, d.species.length > 1 ? cultureOwnerMain(d, o) : '', palInk(pal.culture, c, 0.45), 'culture:' + c] : [];
        }
        if (t === 'language') {
            const o = d.mapTables.languages[c];
            return o ? [o.name, '', palInk(pal.language, c, 0.45), 'language:' + c] : [];
        }
        if (t === 'religion') {
            const o = d.mapTables.religions[c];
            return o ? [o.name, '', palInk(pal.religion, c, 0.45), 'religion:' + c] : [];
        }
        if (t === 'dejure') {
            const o = (d.dejure || [])[c];
            return o ? [appMain.djRoot ? appMain.dejureRootName(o) : appMain.dejureName(o), '', palInk(pal.dejure, c, o.rank === 'e' ? 0.38 : 0.45)] : [];
        }
        if (t === 'system' && G.AdminSys) {
            const k: any = G.AdminSys.ORDER[c], col = G.AdminSys.COL[k];
            return k ? [G.AdminSys.NAME[k], '', col ? `rgb(${col.map((v: number) => Math.round(v * 0.55)).join(',')})` : null] : [];
        }
        if (t === 'koppen') {
            const k: any = d.koppenTypes[c];
            return k ? [k[1], k[0], hexInk(k[2], 0.48)] : [];
        }
        if (t === 'biome') {
            const k: any = d.biomeTypes[c];
            return k ? [k[0], '', hexInk(k[1], 0.45)] : [];
        }
        if (t === 'soil') {
            const k: any = G.Soil.TYPES[c];
            return k ? [k[1], '', hexInk(k[2], c === 1 || c === 6 || c === 11 ? 0.42 : 0.5)] : [];
        }
        if (t === 'basin' && appMain.basinMode !== 'regime') {
            const preview = G.Studio?.terrainPreview, r = (preview?.riverNames || d.riverNames)[z.ri];
            return r ? [r.name + '流域', '', palInk(preview?.basinPalette || pal.basin, c, 0.45), 'river:' + z.ri] : [];
        }
        const b = BINS[t];
        if (b && b[c])
            return [b[c][0], t === 'pop' ? populationRange(c, d.stats) : b[c][1], BIN_INK[t][c]];
        return [];
    };
    // ---------- 辅助图层按专题记忆：地形图默认全开，国家专题默认显示城市，其余专题默认关闭这些辅助项，打开后各专题分别记住 ----------
    const TOPIC_AUX = ['cities', 'roads', 'names', 'borders', 'landform', 'snow', 'rivers', 'works', 'wonders', 'naturals'];
    const auxDefault = (t: any) => {
      const physical = t === 'terrain' || t === 'compo';
      const analytic = G.Render.analyticalTopics.has(t);
      const isPoi = t === 'poi' || t === 'heritage';
      return { cities: physical || t === 'country', roads: physical, names: physical, borders: false,
        landform: !analytic, snow: !analytic, rivers: !analytic || t === 'basin',
        works: physical || t === 'country' || isPoi,
        wonders: t === 'compo' || t === 'country' || isPoi,
        naturals: t === 'terrain' || t === 'compo' || isPoi };
    };
    appMain.auxForTopic = (t: any) => t === appMain._auxTopic ? appMain.aux : appMain.auxMem[t] || auxDefault(t);
    const weatherTopics = new Set(['sprecip', 'stemp', 'smonsoon', 'scurrent']);
    const weatherSettings = new Map();
    const usesWeatherOverlays = (t: string) => weatherTopics.has(t) || t === 'ocean';
    const allowsWeatherOverlay = (topic: string, key: string) => topic === 'ocean' || weatherTopics.has(topic) && (topic === 'scurrent' ? key === 'currents' : key !== 'currents');
    appMain.weatherForTopic = (t: any) => t === appMain._auxTopic ? appMain.sx : weatherSettings.get(t) || {
      wind: t === 'smonsoon' || t === 'ocean', currents: t === 'scurrent' || t === 'ocean', pressure: false, srivers: t === 'sprecip' || t === 'stemp'
    };
    appMain.auxMem = {};
    appMain._auxTopic = 'terrain';
    appMain.syncAux = () => {
        if (document.body.classList.contains('tl-on'))
            return; // 历史时间线期间由时间线自己管辅助图层，退出时原样恢复
        const t = appMain.topic();
        if (t === appMain._auxTopic)
            return;
        const m: any = appMain.auxMem[appMain._auxTopic] = {};
        for (const k of TOPIC_AUX)
            m[k] = appMain.aux[k];
        Object.assign(appMain.aux, appMain.auxMem[t] || auxDefault(t));
        if (usesWeatherOverlays(appMain._auxTopic)) weatherSettings.set(appMain._auxTopic, { ...appMain.sx });
        if (usesWeatherOverlays(t)) appMain.sx = { ...appMain.weatherForTopic(t) };
        appMain._auxTopic = t;
    };
    // ---------- 名称：任何地名、国名、自然名都可双击改名（按世界保存） ----------
    appMain.names = {};
    appMain.people = [];
    appMain.savePeople = async () => { const rec = await saveWorld(); if (!rec || !appMain._lastSaveSucceeded)
        throw new Error('人物未写入本机存档，请导出世界文件保存'); return rec; };
    const NAME_SRC: any = { country: 'countries', province: 'provinces', city: 'cities', label: 'labels', river: 'riverNames', tribe: 'tribes', jimi: 'jimis', plate: 'plates', culture: 'cultures', language: 'languages', religion: 'religions', heritage: 'heritage' };
    const isDirectNameKey = (id: unknown) => /^(?:deep:(?:cave|seabed|sea):\d+|ward:\d+)$/.test(String(id || ''));
    function objOf(id: string) {
        const idx = id.indexOf(':');
        if (idx < 0 || !appMain.data) return null;
        const k = id.slice(0, idx), v = id.slice(idx + 1);
        if (k === 'mineral') return appMain.data.geo?.belts.find((belt: MineralBelt) => belt.id === v);
        if (k === 'wonder') return (appMain.data.wonders || []).find((x: { id: number | string }) => x.id === v) || null;
        if (k === 'work') return (appMain.data.works || []).find((x: { id: number | string }) => x.id === v) || null;
        if (k === 'natural') return (appMain.data.naturals || []).find((x: { id: number | string }) => x.id === v) || null;
        if (k === 'fort') return (appMain.data.forts || []).find((x: { id: number | string }) => String(x.id) === v) || null;
        if (k === 'heritage') {
            const list = appMain.data.heritage || [];
            return list[+v] || list.find((x: any) => String(x.id) === v) || null;
        }
        const arr = appMain.data[NAME_SRC[k]];
        return arr ? arr[+v] : null;
    }
    appMain.nameOf = (id: any, def: any) => appMain.names[id] || def;
    function applyNames() {
        for (const [id, v] of Object.entries(appMain.names)) {
            if (id === 'world' || fixedEarthName(id))
                continue;
            const o = objOf(id);
            if (o) {
                if (o._orig === undefined)
                    o._orig = o.name;
                o.name = v;
                if (id.startsWith('country:')) {
                    if (o._s0 === undefined) o._s0 = o.short;
                    o.short = v;
                }
            }
        }
    }
    // ---------- 关闭国号前缀（人文图与历史图共用）：后唐帝国 → 唐帝国；改过名的国家照用你起的名字 ----------
    appMain.noPrefix = (() => { try {
        return localStorage.getItem('planet-no-prefix') === '1';
    }
    catch (_e: unknown) {
        return false;
    } })();
    function applyPrefix() {
        const d = appMain.data;
        if (!d || !d.countries)
            return;
        d.countries.forEach((k: { short?: string | undefined; bare?: string | undefined; name?: string | undefined; _s0?: string | undefined; _n0?: string | undefined; _orig?: string | undefined }, i: number) => {
            if (k._s0 === undefined) {
                k._s0 = k.short;
                k._n0 = k._orig !== undefined ? k._orig : k.name;
            }
            const strip = appMain.noPrefix && k.bare && k.bare !== k._s0 && String(k._n0).startsWith(k._s0 ?? '');
            const gen = strip ? k.bare + String(k._n0).slice((k._s0 ?? '').length) : k._n0;
            const custom = appMain.names['country:' + i];
            k.short = custom || (strip ? k.bare : k._s0);
            if (k._orig !== undefined)
                k._orig = gen;
            if (!custom)
                k.name = gen;
        });
    }
    function syncTradeDisplayNames(display: TradeDisplay | null | undefined): TradeDisplay | undefined {
        if (!display?.panel) return display ?? undefined;
        const d = appMain.data;
        if (!d?.countries?.length) return display;
        const years = display.panel.years || [];
        const latestYear = years.length ? years[years.length - 1] : display.panel.year;
        if (display.panel.year !== latestYear) return display;
        const byHistory = new Map<number, string>();
        for (const k of d.countries) {
            if (typeof k?.fromHistory === 'number' && typeof k.name === 'string') {
                byHistory.set(k.fromHistory, k.name);
            }
        }
        if (!byHistory.size) return display;
        const updateSummary = (c: TradeSummary | undefined) => {
            if (!c) return;
            const live = byHistory.get(c.id);
            if (live !== undefined) c.name = live;
            if (c.mainId !== undefined) {
                const liveMain = byHistory.get(c.mainId);
                if (liveMain !== undefined) c.main = liveMain;
            }
        };
        for (const c of display.panel.countries) updateSummary(c);
        updateSummary(display.panel.focus);
        for (const row of display.panel.leaders) {
            const live = byHistory.get(row.id);
            if (live !== undefined) row.name = live;
        }
        return display;
    }
    appMain.syncTradeNames = syncTradeDisplayNames;
    appMain.setNoPrefix = (v: any) => {
        appMain.noPrefix = !!v;
        try {
            localStorage.setItem('planet-no-prefix', appMain.noPrefix ? '1' : '0');
        }
        catch (_e: unknown) { /* */ }
        applyPrefix();
        if (!appMain.data)
            return;
        syncTradeDisplayNames(appMain.tradeDisplay);
        buildIndex();
        renderLegendMain();
        renderInfo();
        if (!mainDollar('layerPanel').hidden)
            renderPanelMain();
        map.draw();
        invalidateGlobeMain();
        if (G.Timeline && G.Timeline.prefixChanged)
            G.Timeline.prefixChanged();
        toastMain(appMain.noPrefix ? '已关闭国号前缀：后唐帝国显示为唐帝国' : '已恢复国号前缀', 2200);
    };
    const fixedEarthName = (id: string) => appMain.isBuiltinEarth() && /^(plate|river|label|lake):/.test(id);
    function setName(id: string, value: string) {
        if (fixedEarthName(id)) return;
        value = (value || '').trim();
        if (id === 'world') {
            if (value)
                appMain.names.world = value;
            else
                delete appMain.names.world;
            mainDollar('worldName').textContent = appMain.names.world || (appMain.data.stats.worldName + '星');
        }
        else if (isDirectNameKey(id)) {
            if (value)
                appMain.names[id] = value;
            else
                delete appMain.names[id];
        }
        else {
            const o = objOf(id);
            if (!o)
                return;
            if (o._orig === undefined)
                o._orig = o.name;
            if (value && value !== o._orig) {
                appMain.names[id] = value;
                o.name = value;
            }
            else {
                delete appMain.names[id];
                o.name = o._orig;
            }
        }
        applyPrefix();
        syncTradeDisplayNames(appMain.tradeDisplay);
        buildIndex();
        renderLegendMain();
        renderInfo();
        map.draw();
        saveWorld();
        invalidateGlobeMain();
        if (G.City)
            G.City.refresh();
        if (G.DeepMap && typeof G.DeepMap.refreshNames === 'function')
            G.DeepMap.refreshNames();
    }
    let nameEditor: (HTMLElement & { _cancelRename?: () => void }) | null = null;
    appMain.objName = (id: string) => { if (id === 'world')
        return mainDollar('worldName').textContent; const o = objOf(id); return o ? o.name : (appMain.names[id] ?? null); };
    appMain.worldKey = () => G.Config.encode(appMain.state);
    appMain.tileKey = () => G.Config.tileKey ? G.Config.tileKey(appMain.state) : G.Config.encode(appMain.state);
    appMain.isBuiltinEarth = () => appMain.state?.earthReference === true;
    appMain.setRaw = (id: string, v: string) => { if (!fixedEarthName(id)) { appMain.names[id] = v; saveWorld(); } };
    appMain.editName = (current: string, cx: number, cy: number, onSave: (v: string) => void) => {
        if (nameEditor) {
            if (typeof nameEditor._cancelRename === 'function') nameEditor._cancelRename();
            else nameEditor.remove();
        }
        const box = document.createElement('div') as HTMLDivElement & { _cancelRename?: () => void };
        box.className = 'name-editor';
        box.innerHTML = `<input value="${escMain(current || '')}" maxlength="40"><small>回车保存 · Esc 取消 · 清空恢复原名</small>`;
        document.body.appendChild(box);
        nameEditor = box;
        box.style.left = Math.max(8, Math.min(innerWidth - 260, cx - 120)) + 'px';
        box.style.top = Math.max(8, Math.min(innerHeight - 80, cy - 22)) + 'px';
        const inp = box.querySelector('input')!;
        inp.focus();
        inp.select();
        let done = false;
        const finish = (ok: boolean) => { if (done)
            return; done = true; const v = inp.value.trim(); box.remove(); if (nameEditor === box) nameEditor = null; if (ok && v !== current)
            onSave(v); };
        box._cancelRename = () => finish(false);
        inp.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
            e.stopPropagation();
        });
        inp.addEventListener('blur', () => finish(true));
    };
    appMain.onRename = (id: string, current: string, cx: number, cy: number) => {
        if (fixedEarthName(id)) { toastMain('这个名称属于实测底图'); return; }
        if (id && id.startsWith('confed:')) {
            id = 'country:' + id.slice(7);
            const target = objOf(id);
            current = String(appMain.names[id] || target?.short || target?.name || current || '').replace(/\s*·\s*共主邦联$/, '');
        }
        if (id && id.startsWith('custom:') && G.Inscribe) {
            G.Inscribe.openFor(id.slice(7));
            return;
        }
        if (nameEditor) {
            if (typeof nameEditor._cancelRename === 'function') nameEditor._cancelRename();
            else nameEditor.remove();
        }
        const box = document.createElement('div') as HTMLDivElement & { _cancelRename?: () => void };
        box.className = 'name-editor';
        box.innerHTML = `<input value="${escMain(current || '')}" maxlength="40"><small>回车保存 · Esc 取消 · 清空恢复原名</small>`;
        document.body.appendChild(box);
        nameEditor = box;
        box.style.left = Math.max(8, Math.min(innerWidth - 260, cx - 120)) + 'px';
        box.style.top = Math.max(8, Math.min(innerHeight - 80, cy - 22)) + 'px';
        const inp = box.querySelector('input')!;
        inp.focus();
        inp.select();
        let done = false;
        const finish = (ok: boolean) => { if (done)
            return; done = true; if (ok)
            setName(id, inp.value); box.remove(); if (nameEditor === box) nameEditor = null; };
        box._cancelRename = () => finish(false);
        inp.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
            e.stopPropagation();
        });
        inp.addEventListener('blur', () => finish(true));
    };
    document.addEventListener('dblclick', (e) => {
        if (!(e.target instanceof Element) || !appMain.data) return;
        const el = e.target.closest('[data-name-id]');
        const id = el?.getAttribute('data-name-id');
        if (!el || !id) return;
        e.preventDefault();
        const cur = id === 'world' ? mainDollar('worldName').textContent : objOf(id)?.name || appMain.names[id] || (el.textContent || '').trim();
        appMain.onRename(id, cur, e.clientX, e.clientY);
    });
    // ---------- Worker ----------
    let worker!: Worker, seq = 0, readySeq = 0;
    const pending = new Map();
    function clearWorkerWorld() {
        if (!appMain.data) return;
        // Worker 已重启且内存中不再持有旧世界，必须先关闭 Timeline 再重置 DeepMap，防止深层 surface() 反向向空壳 Worker 发 history 请求。
        appMain.leaveGlobe?.();
        discardGlobeMain();
        clearTools();
        if (G.Timeline?.on) G.Timeline.close(true);
        G.Timeline?.reset?.();
        G.DeepMap?.reset?.(appMain);
        G.Evidence?.toggle?.(false);
        G.Evidence?.load?.(null, []);
        map.detail?.menu?.(false);
        map.detail?.exit?.();
        map.terrain3d?.stop?.();
        map.stopMotion?.();
        G.ExportStudio?.close?.();
        G.PoiUI?.closeAll?.();
        G.City?.close?.();
        map.clearWorld();
        G.CompoMap?.resetWorld?.();
        G.Inscribe?.resetHistory?.();
        planetReq = null;
        appMain.planetData = null;
        appMain.planetCanvas = null;
        appMain.earthGeography = null;
        appMain.historyShore = null;
        index = [];
        resList = [];
        appMain.data = null;
        appMain.state = null;
        activeSaveSource = undefined;
        appMain.history = null;
        appMain.editInfo = null;
    }
    // 保存事务还要使用当前世界，等它结束后再让界面离开失效的地图。
    let workerLostDuringCommit = false;
    function leaveLostWorld() {
        if (!appMain.data) return;
        const editing = G.Studio?.isOpen && G.Studio._S().follow;
        clearWorkerWorld();
        if (editing) {
            // 等退出流程保存本地修改。若保存失败，用户仍可在编辑器中重试或另存。
            G.Studio.onWorldLost();
            return;
        }
        appMain.onWorldCleared?.();
        if (!pendingGeneration && !G.Studio?.isOpen) {
            G.Home.setJob(null);
            G.Home.show();
        }
    }
    function failWorkerPending(error: Error) {
        for (const request of pending.values())
            request.reject(error);
        pending.clear();
        if (committingWorld || applyingHuman) workerLostDuringCommit = true;
        else leaveLostWorld();
        if (pendingGeneration)
            generationFailed(error, true);
        else
            toastMain(error.message, 9000);
    }
    let enqueue: (message: unknown) => void;
    let workerFailStreak = 0;
    let lastWorkerFailAt = 0;
    function disposeWorker(target: Worker | null | undefined) {
        if (!target) return;
        G.WorldRepository?.unbindSnapshotWorker?.(target);
        try { target.terminate(); } catch { /* 忽略已停止线程 */ }
    }
    function restartOnDemand(value: unknown) {
        workerFailStreak = 0;
        startWorker();
        enqueue(value);
    }
    function startWorker() {
        if (worker) disposeWorker(worker);
        enqueue = restartOnDemand;
        const mount = G.__modMount;
        const challenge = mount ? crypto.randomUUID() : '';
        worker = new Worker('core/worker.js?build=180010', mount ? { name: challenge } : undefined);
        const current = worker;
        const queue: unknown[] = [];
        let receiptReady = false;
        let workerReady = false;
        let failed = false;
        let timer = 0;
        const send = (value: unknown) => current.postMessage(value);
        function stop(error: Error) {
            if (failed || current !== worker) return;
            failed = true;
            clearTimeout(timer);
            disposeWorker(current);
            queue.length = 0;
            if (!mount) {
                const now = Date.now();
                workerFailStreak = now - lastWorkerFailAt < 5000 ? workerFailStreak + 1 : 1;
                lastWorkerFailAt = now;
                try {
                    if (workerFailStreak <= 3) {
                        startWorker();
                    } else {
                        enqueue = restartOnDemand;
                    }
                } catch (cause) {
                    error = Error('推演线程重启失败：' + (cause instanceof Error ? cause.message : String(cause)));
                }
                return failWorkerPending(error);
            }
            enqueue = () => { throw error; };
            failWorkerPending(error);
        }
        function release() {
            if (failed || current !== worker) return;
            clearTimeout(timer);
            workerFailStreak = 0;
            G.WorldRepository.bindSnapshotWorker(current);
            enqueue = send;
            for (const item of queue.splice(0)) send(item);
        }
        current.onmessage = (e: MessageEvent) => {
            if (current !== worker || failed) return;
            workerFailStreak = 0;
            if (mount && e.data?.type === 'planet-mod-world-ready') {
                if (workerReady || e.data.id !== challenge || e.data.mount !== mount || e.data.protocol !== 2)
                    return stop(Error('代码推演入口身份不符，请返回原版'));
                workerReady = true;
                if (receiptReady) release();
                return;
            }
            onMsg(e.data);
        };
        current.onerror = (e: ErrorEvent) => {
            e.preventDefault();
            stop(Error('推演线程失败：' + (e.message || 'core/worker.js 或依赖加载失败，请重试。')));
        };
        current.onmessageerror = () => stop(Error('推演线程消息反序列化失败'));
        enqueue = send;
        if (!mount) return G.WorldRepository.bindSnapshotWorker(current);
        enqueue = value => queue.push(value);
        timer = window.setTimeout(() => stop(Error('推演入口未响应，请核对代码组合')), 45000);
        void Promise.resolve(G.NativeMods?.ready).then(() => {
            if (failed || current !== worker) return;
            if (!G.NativeMods?.binding?.()) throw Error('组合收据不可用，请返回原版');
            receiptReady = true;
            if (!G.NativeMods.requiresWorldBoot() || workerReady) release();
        }).catch(error => stop(error instanceof Error ? error : Error(String(error))));
    }
    function postMain(m: unknown) { enqueue(m); }
    function call(type: string, payload: Record<string, unknown>, onProgressCb?: (stage: string, fraction: number) => void): any {
        const id = ++seq;
        const promise = new Promise((resolve: (v: unknown) => void, reject: (e: unknown) => void) => { pending.set(id, { resolve, reject, type, onProgress: onProgressCb }); try {
            postMain({ ...payload, type, id });
        }
        catch (error: unknown) {
            pending.delete(id);
            reject(error);
        } });
        return Object.assign(promise, { requestId: id });
    }
    appMain.call = call;
    appMain.cancelHistory = (id: number) => {
        const request = pending.get(id);
        if (!request || request.type !== 'history')
            return;
        pending.delete(id);
        try {
            postMain({ type: 'historyCancel', id });
        }
        catch { /* Worker 已不可用 */ }
        request.reject(new DOMException('历史加载已取消', 'AbortError'));
    };
    appMain.generatePerson = async (request: {worldKey:string;layer?:string}) => {
        if (!appMain.state || !appMain.data || pendingGeneration)
            throw new Error('请先打开世界并等待推演完成。');
        // 个人地球的存档键固定；即便键不变，也不能把上一张地图的回执写回新图。
        const source = appMain.data, worldKey = appMain.worldKey();
        if (request?.worldKey !== worldKey)
            throw new Error('人物请求不属于当前世界。');
        const response = await call('personGenerate', { request });
        if (pendingGeneration || appMain.data !== source || !appMain.state || appMain.worldKey() !== worldKey || request.layer!==(G.DeepMap?.kind||undefined))
            throw new Error('生成期间已切换世界，请在当前世界重新生成人物。');
        return G.Life.validateRecord(response.data, worldKey);
    };
    function onMsg(m: any) {
        if (m.type === 'overlays')
            return onOverlays(m);
        if (m.importTask != null && (!importReading || m.importTask !== importSequence)) return;
        if ((m.type === 'ready' || m.type === 'progress') && pendingGeneration?.opts?.importedRecord && m.importTask !== importSequence) return;
        if (m.type === 'aborted') {
            const request = pending.get(m.id);
            pending.delete(m.id);
            request?.reject(new DOMException('世界已更新，请重新请求', 'AbortError'));
            return;
        }
        if (m.type === 'progress')
            return onProgress(m);
        if (m.type === 'packProgress') {
            const req = pending.get(m.id);
            if (req && typeof req.onProgress === 'function') {
                try { req.onProgress(String(m.stage || ''), Number(m.f) || 0); } catch { /* 进度回调异常不影响任务 */ }
            }
            return;
        }
        if (m.type === 'terrainPreview') {
            if (!pendingGeneration || !(pendingGeneration.opts && pendingGeneration.opts.creationBuild))
                return;
            const canvas = mainDollar('terrainPreview');
            canvas.width = m.width;
            canvas.height = m.height;
            canvas.getContext('2d')!.putImageData(new ImageData(m.pixels, m.width, m.height), 0, 0);
            mainDollar('terrainPreviewWrap').hidden = false;
            mainDollar('spinGlobe').hidden = true;
            mainDollar('progress').querySelector('.progress-card')!.classList.add('has-terrain-preview');
            return;
        }
        if (m.type === 'creationProgress') {
            if (G.Studio)
                G.Studio.progress(m);
            return;
        }
        if (m.type === 'histProgress')
            return G.Timeline && G.Timeline.progress(m);
        if (m.type === 'historyStart' || m.type === 'historyChunk') {
            const request = pending.get(m.id);
            if (!request || request.type !== 'history')
                return;
            try {
                if (m.type === 'historyStart')
                    request.history = m.data;
                else
                    for (const item of m.data)
                        request.history.military[m.key].push(item);
                postMain({ type: 'historyNext', id: m.id });
            }
            catch (error) {
                pending.delete(m.id);
                try {
                    postMain({ type: 'historyCancel', id: m.id });
                }
                catch (_: unknown) { /* Worker 已不可用 */ }
                request.reject(error);
            }
            return;
        }
        if (m.type === 'ready') {
            const task = pendingGeneration;
            return onReady(m).catch((error: unknown) => {
                const err = error instanceof Error ? error : new Error(String(error));
                if (task?.opts?.importedRecord) settleWorldImport(task.opts.importedRecord, err);
                if (task && pendingGeneration === task) {
                    generationFailed(err);
                } else {
                    committingWorld = false;
                    G.Home.setJob(null);
                    mainDollar('progress').hidden = true;
                    if (!appMain.data) G.Home.show();
                    toastMain('世界载入失败：' + err.message.split('\n')[0], 9000);
                }
            });
        }
        if (m.type === 'strip' || m.type === 'stripEnd' || m.type === 'frame') {
            const tile = pending.get(m.id);
            if (tile?.onPixels) {
                try {
                    if (m.buf)
                        tile.onPixels(m);
                    if (m.type === 'stripEnd' || (m.type === 'frame' && !m.preview)) {
                        pending.delete(m.id);
                        tile.resolve();
                    }
                }
                catch (error: any) {
                    pending.delete(m.id);
                    tile.reject(error);
                    postMain({ type: 'cancelRender', id: m.id });
                }
                return;
            }
        }
        if (m.type === 'contoursFine') {
            if (appMain.data && (m.worldGen === undefined || m.worldGen === appMain._worldGen)) {
                appMain.data.contoursFine = m.contours;
                if (map.paths) {
                    map.paths.cont.fine = null;
                    map.draw();
                }
            }
            return;
        }
        if (m.type === 'error') {
            const request = pending.get(m.id);
            if (!request && m.requestType === 'history')
                return; // 已取消的请求可能仍在 Worker 中完成
            if (request) {
                pending.delete(m.id);
                const error: any = new Error(m.message);
                if (m.provinceSeat)
                    error.provinceSeat = m.provinceSeat;
                request.reject(error);
                if (m.provinceSeat && m.requestType === 'creationPrepareCurrent')
                    return;
            }
            if (m.requestType === 'generate' && pendingGeneration) {
                console.error(m.stack || m.message);
                generationFailed(new Error(m.message));
                return;
            }
            // 只重置本图没算完：推演内核已把这张图放回原来的版本，地图保持原样
            if (m.requestType === 'soloReroll' && pendingGeneration) {
                console.error(m.stack || m.message);
                pendingGeneration = null;
                G.Home.setJob(null);
                mainDollar('progress').hidden = true;
                toastMain('这张图没能重摇成功，地图保持原样：' + m.message, 8000);
                return;
            }
            // 人物条件、地貌选址与世界数据包操作错误由对应表单或导入/导出流程呈现，不应误报为整个世界推演失败。
            if (request && (m.requestType === 'personGenerate' || m.requestType === 'creationMagicPreview'
                || m.requestType === 'exportWorldPack' || m.requestType === 'decodeWorldPack'
                || m.requestType === 'commitWorldPack' || m.requestType === 'discardWorldPack'
                || m.requestType === 'estimateWorldPack'))
                return;
            console.error(m.stack || m.message);
            if (request && m.requestType?.startsWith('creation'))
                return;
            toastMain('推演出错：' + m.message.split('\n')[0]);
            return;
        }
        const r = pending.get(m.id);
        if (r) {
            pending.delete(m.id);
            if (m.type === 'history' && m.done)
                m.data = r.history;
            r.resolve(m);
        }
    }
    appMain.render = function (req: any, onPixels: any) {
        const id = ++seq;
        const p = new Promise((resolve: any, reject: any) => {
            pending.set(id, { resolve, reject, onPixels, type: 'render' });
            try { postMain({ type: 'render', id, req }); }
            catch (error: any) { pending.delete(id); reject(error); }
        });
        const out: any = onPixels ? p : p.then(async (m: any) => {
            const toRgbaBytes = (raw: ArrayBufferView | ArrayBuffer): Uint8ClampedArray<ArrayBuffer> => {
                if (ArrayBuffer.isView(raw)) {
                    if (raw.buffer instanceof ArrayBuffer) {
                        return new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength);
                    }
                    return new Uint8ClampedArray(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
                }
                return new Uint8ClampedArray(raw);
            };
            const img = new ImageData(toRgbaBytes(m.buf as ArrayBufferView | ArrayBuffer), req.w, req.h);
            let result: any;
            if ((window.createImageBitmap as any) && !req.surfaceMask)
                result = await createImageBitmap(img);
            else {
                result = document.createElement('canvas');
                result.width = req.w;
                result.height = req.h;
                result.getContext('2d')!.putImageData(img, 0, 0);
            }
            if (m.mask) {
                const c = document.createElement('canvas');
                c.width = req.w;
                c.height = req.h;
                c.getContext('2d')!.putImageData(new ImageData(toRgbaBytes(m.mask as ArrayBufferView | ArrayBuffer), req.w, req.h), 0, 0);
                result.surfaceMask = c;
            }
            return result;
        });
        return Object.assign(out, { renderId: id });
    };
    appMain.cancelRender = function (id: number) {
        const request = pending.get(id);
        if (request?.type !== 'render') return;
        pending.delete(id);
        request.reject(new DOMException('渲染已取消', 'AbortError'));
        try { postMain({ type: 'cancelRender', id }); } catch { /* Worker 已关闭或重启时不中断取消循环 */ }
    };
    // ---------- 推演 ----------
    const STAGES = ['板块漂移', '大陆核心', '板块边界', '地壳均衡', '山脉细节', '水力侵蚀', '四季气候', '气候分类', '水系汇流', '河流流量', '流域划分', '河道描绘', '文明', '等高线与气象场'];
    // 加载大标题：趣味说法（按当前阶段切换）；下方小字是实际正在计算的内容
    const FUN: [RegExp, string[]][] = [
        [/板块|大陆核心|地壳/, ['正在揉捏大陆的形状', '正在把地壳推来推去', '正在等大陆慢慢漂开']],
        [/山脉|侵蚀/, ['正在雕刻山脊与峡谷', '正在让雨水慢慢磨平山棱']],
        [/气候|季/, ['正在给星球安排四季', '正在研究风往哪里吹', '正在决定哪里下雨']],
        [/水系|河|流域|湖|湿地|水/, ['正在帮河流找到回家的路', '正在往低洼处倒一点湖水']],
        [/人口|聚落|宜居|文明|语言|宗教/, ['正在考虑人类会在哪里定居', '正在研究人体结构与耐寒能力', '正在发明第一批语言']],
        [/道路|航线|交通|城市/, ['正在踩出第一条商路', '正在规划城镇之间的距离']],
        [/国家|疆域|省份|治理|边塞|商镇/, ['正在划定国境线', '正在任命第一批地方官', '正在和边疆部族谈判']],
        [/命名|文化库/, ['正在给山河城邑起名字', '正在翻阅古老的地名册']],
        [/等高线|气象场|渲染|图/, ['正在给地图上色', '正在描绘等高线']]
    ];
    let funKey = '';
    let genCfg: any = null, pendingGeneration: any = null, spinT: any = 0, progMax = 0;
    function generationFailed(error: Error, restartWorker = false) {
        const failed = pendingGeneration;
        if (failed?.opts?.importedRecord) settleWorldImport(failed.opts.importedRecord, error);
        if (!failed)
            return;
        pendingGeneration = null;
        G.Home.setJob(null);
        mainDollar('progress').hidden = false;
        mainDollar('terrainPreviewWrap').hidden = true;
        mainDollar('spinGlobe').hidden = false;
        mainDollar('progress').querySelector('.progress-card')!.classList.remove('has-terrain-preview');
        mainDollar('progTitle').textContent = '世界推演失败';
        mainDollar('progTitle').style.opacity = '1';
        mainDollar('progStage').textContent = '已保留这次的世界设置';
        const note = mainDollar('progNote');
        note.hidden = false;
        note.textContent = error.message.split('\n')[0];
        let actions: HTMLElement | null = document.getElementById('generationErrorActions');
        if (!actions) {
            actions = document.createElement('div');
            actions.id = 'generationErrorActions';
            Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '14px' });
            note.after(actions);
        }
        actions.replaceChildren();
        const add = (label: string, action: () => void, primary = false) => {
            const button = document.createElement('button');
            button.className = 'btn ' + (primary ? 'primary' : 'ghost');
            button.textContent = label;
            button.onclick = action;
            actions.append(button);
            return button;
        };
        if (!failed.opts?.importedRecord) add('重试', () => {
            mainDollar('progress').hidden = true;
            if (restartWorker) {
                disposeWorker(worker);
                startWorker();
            }
            generate(failed.state, failed.restore, failed.preparedTerrain, failed.opts);
        }, true);
        if (failed.opts?.importedRecord) add('重新选择文件', () => { mainDollar('progress').hidden = true; void pickImport(); }, true);
        else add('修改设置', () => {
            mainDollar('progress').hidden = true;
            if (restartWorker) {
                disposeWorker(worker);
                startWorker();
            }
            const libraries = [['libs', () => G.Home.snapshot()], ['rlibs', () => G.RelLib.snapshot()], ['slibs', (magic: boolean) => G.SpeciesLib.snapshot(magic)], ['resourceLib', () => G.ResourceLib.snapshot()]];
            const before = libraries.map(([, snapshot]: any) => { try {
                return JSON.stringify(snapshot(!!failed.state.magic));
            }
            catch {
                return null;
            } });
            G.Wizard.open(failed.state, (st: any) => {
                freshRules(st);
                try {
                    libraries.forEach(([key, snapshot]: any, i: any) => { const current = snapshot(!!st.magic); if (JSON.stringify(current) !== before[i])
                        st[key] = current; });
                }
                catch (error) {
                    pendingGeneration = { state: st };
                    generationFailed(error instanceof Error ? error : new Error(String(error)));
                    return;
                }
                generate(st);
            }, true, true);
        });
        const cb = failed.opts && failed.opts.creationBuild;
        if (cb) {
            try {
                cb.onFail && cb.onFail(error);
            }
            catch { /* 回调失败不影响错误界面 */ }
            note.textContent += '　创作底稿已保存，没有受到影响。';
            const resume = add('返回编辑修改', async () => {
                if (resume.disabled || mainDollar('progress').hidden) return;
                resume.disabled = true;
                mainDollar('progress').hidden = true;
                actions.hidden = true;
                try {
                    if (restartWorker) startWorker();
                    await cb.onReturn({ restartWorker });
                } catch (cause) {
                    if (!appMain.data) G.Home.show();
                    toastMain('恢复编辑失败：' + (cause instanceof Error ? cause.message : String(cause)), 9000);
                }
            });
            resume.id = 'resumeCreation';
        }
        add(appMain.data ? '返回地图' : '返回首页', () => {
            mainDollar('progress').hidden = true;
            if (!appMain.data)
                G.Home.show();
        });
        actions.hidden = false;
        actions.style.display = 'flex';
    }
    appMain.abortGeneration = (reason?: string, opts?: { silent?: boolean }) => {
        const task = pendingGeneration;
        const hadPending = !!task || !mainDollar('progress').hidden;
        if (!hadPending) return false;
        if (task?.opts?.importedRecord) settleWorldImport(task.opts.importedRecord, new Error(reason || '推演已中止'));
        pendingGeneration = null;
        G.Home.setJob(null);
        for (const [id, req] of pending) {
            pending.delete(id);
            req.reject(new DOMException(reason || '推演已中止', 'AbortError'));
        }
        disposeWorker(worker);
        startWorker();
        clearWorkerWorld();
        if (opts?.silent) {
            const actions = mainDollar('generationErrorActions');
            if (actions) {
                actions.hidden = true;
                actions.style.display = 'none';
            }
            mainDollar('progress').hidden = true;
            if (!appMain.data) G.Home.show();
        } else if (task) {
            pendingGeneration = task;
            generationFailed(new Error(reason || '推演线程无响应，请重试'), false);
        } else {
            mainDollar('progress').hidden = true;
            if (!appMain.data) G.Home.show();
        }
        return true;
    };
    interface SnapshotConfigMain {
        coast: number;
        terrainV: number;
        soilV: number;
        climateV: number;
        histV: number;
        geoV: number;
        rolls?: Record<string, number>;
        geoEditRev?: number;
    }
    const POLITY_CACHE_MAIN = 'polity=12';
    type SnapshotStateMain = Record<string, unknown> & {
        creation?: { pack: { hash: string }; partial?: boolean };
        humanEdit?: { partial?: boolean };
    };
    // 个人地球使用固定槽。挂有代码模组的地球是独立存档，快照也只能写入该副本的目录。
    function earthSignatureFor(st: SnapshotStateMain, cfg: SnapshotConfigMain, identity?: string): string | undefined {
        if (!st['earthReference'] || !identity) return undefined;
        const owner = G.Config.isPersonalEarthSlot(st) ? 'earth-personal' : [G.Config.encode(st), VER, G.HumanRules.VERSION].join('\0');
        const base = G.Config.encode({ ...st, earthReference: false, soloRolls: {}, humanEdit: st.humanEdit?.partial ? st.humanEdit : undefined });
        return owner + '|gv=' + cfg.geoV + '&gs=4:' + base + '|' + POLITY_CACHE_MAIN + ':' + identity;
    }
    // 目录始终归完整存档键所有。生成缓存可存应用编辑之前的历史，完整世界包只能包含已应用的结果。
    function snapshotSignatureFor(st: SnapshotStateMain, genCfg: SnapshotConfigMain, generating = false): string | undefined {
        if (st['earthReference'] || st.creation?.partial || st.humanEdit?.partial ||
            (st['terrainInput'] && !st.creation && (!generating || st.humanEdit)) ||
            (!generating && (st.creation || st.humanEdit))) return undefined;
        const stages = [genCfg.terrainV, genCfg.soilV, genCfg.climateV, genCfg.histV, JSON.stringify(genCfg.rolls || {}), POLITY_CACHE_MAIN, 'gv=' + genCfg.geoV + '&gs=4'];
        if (genCfg.terrainV === 2 && genCfg.coast === 2) stages.push('archipelago=1');
        if (st.creation) stages.push('creation=' + st.creation.pack.hash);
        if (st.humanEdit) stages.push('pre-edit=1');
        return [G.Config.encode(st), VER, G.HumanRules.VERSION].join('\0') + '|' + stages.join('|');
    }
    // restore：从存档 / 世界文件打开时传入 { name, ms }，进度卡说明这是按存档设置重新推演
    async function generate(st: any, restore?: { name: string; ms?: unknown; upgradedFrom?: string | null } | null, preparedTerrain?: unknown, opts?: any) {
        if (G.parent?.__modExpired) {
            const reason = '模组会话失效，请备份后返回原版重新启动';
            if (opts?.importedRecord) throw Error(reason);
            toastMain(reason);
            return;
        }
        if (pendingGeneration || committingWorld || (importReading && !opts?.importedRecord)) {
            if (opts?.importedRecord) throw Error('当前世界仍在推演，请等待完成');
            toastMain('当前世界仍在推演或保存，请等待完成');
            return;
        }
        if (nameEditor) {
            if (typeof nameEditor._cancelRename === 'function') nameEditor._cancelRename();
            else { nameEditor.remove(); nameEditor = null; }
        }
        appMain.leaveGlobe?.();
        map.detail?.menu?.(false);
        map.detail?.exit?.();
        map.terrain3d?.stop?.();
        G.ExportStudio?.close?.();
        G.PoiUI?.closeAll?.();
        const rollElGen = document.getElementById('rollDialog');
        if (rollElGen) rollElGen.hidden = true;
        G.Timeline?.cancelLoading();
        if (G.Evidence && typeof G.Evidence.flush === 'function')
            G.Evidence.flush();
        pendingGeneration = { state: st, restore, preparedTerrain, opts };
        try {
            if (restore && !restore.upgradedFrom && !opts?.importedRecord)
                pendingGeneration.source = recordOf(G.Config.encode(st));
            if (G.NativeMods) {
                await G.NativeMods.ready;
                if (!restore && !opts?.creationBuild && !opts?.importedRecord && !opts?.reroll && st.codeMount === undefined && G.NativeMods.binding?.())
                    st.codeMount = G.NativeMods.binding();
                if (st.codeMount !== undefined) G.Config.validateCodeMount(st.codeMount);
                if (restore && !opts?.importedRecord && await G.NativeMods.switchWorld?.(st, '#' + G.Config.encode(st))) {
                    pendingGeneration = null;
                    return;
                }
                await G.NativeMods.assertWorld?.(st);
            } else if (st.codeMount) throw Error('代码组合不可用');
            await Promise.all([G.Home.loadBuiltin(), G.RelLib.load()]);
            if (G.City)
                G.City.close();
            map.cancelTiles();
            if (!st.libs)
                st.libs = G.Home.snapshot();
            if (!st.rlibs && G.RelLib)
                st.rlibs = G.RelLib.snapshot();
            if (!st.resourceLib && (!restore || !st.slibs)) st.resourceLib = G.ResourceLib.snapshot();
            if (!st.slibs) st.slibs = G.SpeciesLib.snapshot(!!st.magic);
            if (!restore)
                await G.MapImport.ensureGrid(st);
            G.Config.validateState(st, restore || opts?.reroll ? 'snapshot' : 'draft');
            // 世界创作底稿：读出玩家确认的人文设定，随推演请求一起交给引擎（底稿本身只读，推演失败也不受影响）
            // 1.5.0 重摇编辑过的世界（partial）：只把你画过、改过的图层当设定，其余图层按种子与重摇版本重新推演
            const editRef = st.humanEdit?.partial ? st.humanEdit : null;
            const draft = editRef ? await G.Studio.docFromAsset(editRef.pack) : st.creation ? await G.Studio.docFromAsset(st.creation.pack) : null;
            const creationFull = draft ? G.Studio.engineInputFor(draft, { current: true }) : undefined;
            const partial = !!(editRef || st.creation?.partial), recompute = partial || !!st.creation?.recomputeAutoHuman;
            const creation = draft?.buildMode === 'authored' && !partial ? creationFull : draft ? G.Studio.engineInputFor(draft, { recomputeAutoHuman: recompute }) : undefined;
            const overlayTerrain = partial && !st.earthReference && (!st.terrainInput || !st.creation || st.creation.overlayTerrain);
            if (creation) {
                creation.recomputeAutoHuman = recompute;
                if (partial)
                    delete creation.buildMode;
                if (overlayTerrain && creationFull?.currentElevation)
                    creation.overlayTerrain = true;
            }
            let terrainRaster: unknown;
            if (st.terrainInput) {
                terrainRaster = !overlayTerrain && creationFull?.currentElevation
                    ? { width: st.terrainInput.width, height: st.terrainInput.height, elev: creationFull.currentElevation, outlineLakes: creationFull.outlineLakes }
                    : preparedTerrain || await G.MapImport.prepare(st.terrainInput);
            }
            const earthReference = st.earthReference ? opts?.earthReference ?? await G.BuiltinEarth.load() : undefined;
            const current = st.humanEdit && !editRef ? G.Studio.engineInputFor(await G.Studio.docFromAsset(st.humanEdit.pack), { current: true }) : undefined;
            delete st.requiresLibraries;
            G.Home.hide();
            mainDollar('libPage').hidden = true;
            genCfg = G.Config.toCfg(st);
            if (creation?.geoEditMeta) genCfg.geoEditRev = creation.geoEditMeta.rev;
            pendingGeneration.cfg = genCfg;
            pendingGeneration.earthGeography = earthReference;
            G.Home.setJob({ name: restore?.name || st.worldName || opts?.creationBuild?.name || opts?.reroll?.name || '新世界', seed: st.seed, stage: '准备推演', f: 0 });
            mainDollar('progress').hidden = false;
            mainDollar('terrainPreviewWrap').hidden = true;
            mainDollar('spinGlobe').hidden = false;
            mainDollar('progress').querySelector('.progress-card')!.classList.remove('has-terrain-preview');
            progMax = 0;
            mainDollar('progBar').style.width = '0%';
            mainDollar('progStage').textContent = '准备推演…';
            funKey = '';
            mainDollar('progTitle').textContent = G.Config.isPersonalEarthSlot(st) && restore && !recordOf(G.BuiltinEarth.record.key)?.updated && !opts?.importedRecord ? '首次推演个人地球' : restore ? `正在还原「${restore.name}」` : opts && opts.reroll ? `正在重摇「${opts.reroll.label}」` : opts && opts.creationBuild ? (draft?.buildMode === 'authored' ? `正在按当前编辑生成「${opts.creationBuild.name}」` : `正在根据「${opts.creationBuild.name}」推演历史`) : '正在构思一颗新的星球';
            const actions = mainDollar('generationErrorActions');
            if (actions) {
                actions.hidden = true;
                actions.style.display = 'none';
            }
            const note = mainDollar('progNote');
            if (note) {
                note.hidden = !restore?.upgradedFrom;
                note.textContent = restore?.upgradedFrom ? '正在按新版规则重新推演旧存档。原存档文件保留，可另存新版世界文件。' : '';
            }
            if (restore || (opts && opts.reroll))
                funKey = 'restore';
            spinT = performance.now();
            spinGlobe(pendingGeneration);
            // 完整底稿可复用推演出的历史。仅手绘和局部重摇参与推演本身，不能沿用该快照。
            const publishedDraft = terrainRaster && creation && creationFull && creation.buildMode !== 'authored';
            const snapshotSignature = !st.creation || publishedDraft ? snapshotSignatureFor(st, genCfg, true) : undefined;
            const importTask = opts?.importedRecord ? importSequence : undefined;
            postMain({ type: 'generate', cfg: genCfg, terrainRaster, creation, creationFull, current, earthReference, importTask,
                earthSignature: importTask ? undefined : earthSignatureFor(st, genCfg, earthReference?.identity),
                snapshotSignature: importTask ? undefined : snapshotSignature });
        }
        catch (error: unknown) {
            generationFailed(error instanceof Error ? error : new Error(String(error)));
        }
    }
    function onProgress(m: any) {
        // 进度只进不退：各阶段的报告值偶有交错，界面上取已到达的最大值
        const f = progMax = Math.max(progMax, Math.min(1, m.f || 0));
        mainDollar('progStage').textContent = m.stage;
        mainDollar('progBar').style.width = Math.floor(f * 100) + '%';
        const currentJob = G.Home.activeJob;
        if (currentJob) G.Home.setJob({ ...currentJob, stage: m.stage, f });
        const k = funKey !== 'restore' && FUN.find(([re]) => re.test(m.stage));
        if (k && k[0].source !== funKey) {
            funKey = k[0].source;
            const list = k[1], job = pendingGeneration;
            const t = mainDollar('progTitle');
            t.style.opacity = '0';
            setTimeout(() => { if (!job || pendingGeneration !== job)
                return; t.textContent = list[Math.floor(Math.random() * list.length)]; t.style.opacity = '1'; }, 160);
        }
    }
    function spinGlobe(job: object) {
        // 总览外壳有独立进度页，内层转球始终被遮挡。地形预览替换转球时也停止绘制。
        if (window.frameElement?.id === 'engine' || mainDollar('progress').hidden || pendingGeneration !== job)
            return;
        const globe = mainDollar('spinGlobe');
        if (globe.hidden) return;
        const c = globe.getContext('2d')!, t = (performance.now() - spinT) / 1000;
        c.clearRect(0, 0, 120, 120);
        c.fillStyle = '#d9edf5';
        c.beginPath();
        c.arc(60, 60, 46, 0, 7);
        c.fill();
        c.strokeStyle = 'rgba(26,115,232,.55)';
        c.lineWidth = 1.2;
        for (let k = 0; k < 6; k++) {
            const a = ((t * 0.6 + k / 6) % 1) * Math.PI;
            const rx = Math.abs(Math.cos(a)) * 46;
            c.beginPath();
            c.ellipse(60, 60, rx, 46, 0, 0, 7);
            c.stroke();
        }
        for (const la of [-0.5, 0, 0.5]) {
            c.beginPath();
            c.ellipse(60, 60 - la * 46, Math.sqrt(1 - la * la) * 46, 5, 0, 0, 7);
            c.stroke();
        }
        c.strokeStyle = '#1a73e8';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(60, 60, 46, 0, 7);
        c.stroke();
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            requestAnimationFrame(() => spinGlobe(job));
    }
    async function onReady(m: any) {
        if (!pendingGeneration)
            return;
        const myReadySeq = ++readySeq;
        if (m.worldGen !== undefined)
            appMain._worldGen = m.worldGen;
        const { reroll, soloHistory, creationBuild, editAfterLoad, importedRecord, importHandle, earthArchive } = pendingGeneration.opts || {};
        const sourceKey = creationBuild?.replacesKey || reroll?.oldKey;
        activeSaveSource = sourceKey && activeSaveSource?.key === sourceKey ? activeSaveSource : pendingGeneration.source;
        appMain.state = pendingGeneration.state;
        appMain.importReadOnly = !!importedRecord;
        if (importedRecord) appMain._lastSaveSucceeded = false;
        appMain.packImportPending = !!importedRecord || !!G.WorldRepository?.pendingLayout?.(G.Config.encode(appMain.state));
        G.NativeMods?.apply(appMain.state);
        const reference = pendingGeneration.earthGeography;
        appMain.earthGeography = reference && typeof reference === 'object' ? reference : null;
        appMain.historyShore = appMain.earthGeography ? (() => {
            const {width:w,height:h,elev,outlineLakes:lakes,shoreline,lakeShore,shoreSubdivisions:size=32} = appMain.earthGeography;
            let sample: ((x: number, y: number) => number) | undefined;
            return (x: number, y: number) => {
                if(!sample) {
                    const shore=G.TerrainImport.surveyedMask(w,h,size,shoreline,(i: number)=>elev[i]>0 || !!lakes[i]);
                    const lake=lakeShore && G.TerrainImport.surveyedMask(w,h,size,lakeShore,(i: number)=>!!lakes[i]);
                    const anchor=G.TerrainImport.shoreAnchor(w,h,elev,lakes,shore,lake);
                    sample=(x,y)=>shore(x,y)>0 && !(lake?.(x,y)>0) ? anchor(x,y) : -1;
                }
                return sample(x,y);
            };
        })() : null;
        genCfg = pendingGeneration.cfg;
        pendingGeneration = null;
        committingWorld = true;
        tradeSelectionMain = {};
        let creationNotice: string | undefined;
        try {
        const newKey = G.Config.encode(appMain.state);
        const previous = importedRecord || recordOf(creationBuild?.replacesKey || newKey);
        const stored = G.Config.isPersonalEarthSlot(appMain.state) && reroll ? null : previous;
        // 只重置本图：国家、城市与历史都没变，当前重摇前的人物、改名与标注始终优先带过来（即使目标版本此前因含人物留在库中也以最新编辑为准）
        const isSoloOnly = reroll?.scope === 'only';
        const soloKeep = isSoloOnly ? reroll.keep : null;
        const mergedRawPeople = (() => {
            if (isSoloOnly && soloKeep?.people) {
                const byId = new Map<string, any>();
                for (const p of stored?.people || []) if (p?.id) byId.set(p.id, p);
                for (const p of soloKeep.people) if (p?.id) byId.set(p.id, p);
                return [...byId.values()];
            }
            return stored?.people || soloKeep?.people || [];
        })();
        appMain.people = mergedRawPeople.map((person: any) => G.Life.validateRecord({ ...person, worldKey: newKey,
            request: person.request ? { ...person.request, worldKey: newKey } : person.request }, newKey));
        appMain.history = null;
        if (G.Timeline)
            G.Timeline.reset();
        m.cfg = genCfg;
        appMain.data = m;
        G.DeepMap.reset(appMain);
        for (const layer of Object.keys(distributionFilters) as DistributionLayerMain[]) {
            const filter = distributionFilters[layer];
            if (!filter.ids.length) continue;
            const available = new Set(distributionItemsMain(layer).map(item => item.id));
            filter.ids = filter.ids.filter(id => available.has(id));
            if (filter.ids.length < 2) filter.match = 'any';
        }
        if (productionFilterMain?.ids.length && !distributionItemsMain('resources').some(i => i.id === productionFilterMain?.ids[0]))
            productionFilterMain.ids = [];
        appMain.magic = m.magic ? G.MagicMap.create(m) : null;
        if (!m.magic && appMain.topics.geo === 'magic') appMain.topics.geo = 'terrain';
        if (!m.magic && appMain.hazard === 'arcane') appMain.hazard = 'all';
        appMain.syncAux();
        updateDistributionLabelsMain();
        syncMapUrl();
        appMain.thumbs = {};
        appMain.names = creationBuild ? { world: creationBuild.name } : (isSoloOnly && soloKeep?.names) || stored?.names || soloKeep?.names || (reroll?.name ? { world: reroll.name } : {});
        {
            const picked = typeof appMain.state.worldName === 'string' ? appMain.state.worldName.trim() : '';
            delete appMain.state.worldName; // 创建向导里填的或随机抽的世界名字
            if (picked && !creationBuild && !reroll)
                appMain.names = { ...appMain.names, world: picked };
        }
        if (!importedRecord) mainDollar('progress').hidden = true;
        const s = m.stats;
        if (stored?.name && !appMain.names.world && stored.name !== s.worldName + '星')
            appMain.names.world = stored.name;
        mainDollar('worldName').textContent = appMain.names.world || s.worldName + '星';
        mainDollar('worldStats').textContent = `${s.countries} 个国家${s.looseCountries ? `（含 ${s.looseCountries} 个游牧与部落政体）` : ''} · ${s.provinces} 个省份 · ${s.settlements} 处聚落`;
        document.title = mainDollar('worldName').textContent + ' · 星球推演 ' + G.Config.APP_VERSION;
        applyNames();
        applyPrefix();
        const keepGeoOverlays = reroll && (reroll.scope === 'only' || reroll.group !== 't');
        tools.markers = (isSoloOnly && reroll.markers) ? reroll.markers : (stored?.markers || []);
        if (keepGeoOverlays && !stored && reroll.markers)
            tools.markers = reroll.markers; // 海陆轮廓没变：标记照旧
        const rawCustomLabels = isSoloOnly ? reroll.customLabels : (reroll && !stored ? (keepGeoOverlays ? reroll.customLabels : []) : stored?.customLabels);
        appMain.customLabels = G.Inscribe ? G.Inscribe.normalizeList(rawCustomLabels) : (Array.isArray(rawCustomLabels) ? rawCustomLabels : []);
        appMain.activeCustomLabelId = null;
        if (G.Inscribe && G.Inscribe.resetHistory)
            G.Inscribe.resetHistory();
        buildIndex();
        if (G.Evidence)
            G.Evidence.load(isSoloOnly ? reroll.evidence : (reroll && !stored ? (keepGeoOverlays ? reroll.evidence : null) : stored?.evidence), tools.markers);
        clearTools();
        const prevView = reroll?.scope === 'only' && reroll.view ? reroll.view : null;
        map.setData(m, appMain.tileKey());
        if (prevView) {
            Object.assign(map.view, prevView);
            map.clamp();
            map.draw();
            map.scheduleFrame();
        }
        discardGlobeMain();
        if (!mainDollar('globeWrap').hidden)
            showGlobe(false);
        renderPanelMain();
        renderLegendMain();
        renderInfo();
        syncRollBtn();
        appMain.editInfo = null;
        appMain.loadEditInfo().catch(console.warn);
        if (creationBuild) {
            const cs = m.info.hasHistory && m.stats?.creation;
            const extra = cs ? (cs.layers.includes('country') ? `：${cs.matched} 国承袭历史政权、${cs.created} 国在终年立国，${cs.transfers} 片土地按你的国界定界` : `：采用了你设定的${cs.layers.map((k: any) => (({ cities: '城市', country: '国家', province: '省份', culture: '文化', language: '语言', religion: '宗教', roads: '陆路', waterways: '水路' } as any))[k]).join('、')}`) + (cs.notes && cs.notes.length ? `。注意：${cs.notes.join('；')}` : '') : '';
            creationNotice = m.info.hasHistory ? `历史已按你的世界重新推演${extra}` : '已按当前编辑生成地图，未推演历史';
        }
        // 重摇的旧世界若无人物且为当前版本规则的记录，本次删除与新世界写入同一次原子保存完成：
        // 写入失败（配额等）时旧记录原样保留，不再先写新后删旧导致新旧皆失。
        const rerollOld = reroll && reroll.oldKey !== newKey ? recordOf(reroll.oldKey) : undefined;
        const rerollDrop = !!rerollOld && !(rerollOld.people && rerollOld.people.length);
        const savedRec = await saveWorld(true, rerollDrop ? reroll.oldKey : creationBuild?.replacesKey, earthArchive, importedRecord);
        if (importedRecord) mainDollar('progress').hidden = true;
        if (myReadySeq !== readySeq)
            return;
        if (importHandle && savedRec && appMain._lastSaveSucceeded)
            await files.set(savedRec, importHandle);
        if (myReadySeq !== readySeq)
            return;
        if (creationBuild && savedRec && appMain._lastSaveSucceeded) {
            if (creationBuild.replacesKey && creationBuild.replacesKey !== newKey)
                await files.transfer(creationBuild.replacesKey, newKey);
            try {
                await creationBuild.onDone(savedRec, m);
            }
            catch (e: any) {
                creationNotice = '地图已保存，关联创作草稿时出错：' + e.message;
            }
        }
        if (myReadySeq !== readySeq)
            return;
        // 只有新世界确实落盘后才转移草稿关联与文件句柄；保存失败时旧世界、草稿链接和文件关联全部不动。
        // 文件句柄只在旧世界已被本次保存删除时转移给新世界；旧世界保留（有人物）时新世界首次保存另选文件，
        // 避免两个世界默认写回同一个文件互相覆盖。
        // 只复制应用编辑和单图覆写之前已落盘的历史，不把当前成品另存为底图。
        if (soloHistory && savedRec && rerollOld && appMain._lastSaveSucceeded && soloHistory.key === newKey) {
            try {
                await call('copySoloHistory', {
                    worldGen: m.worldGen, fromSignature: soloHistory.fromSignature,
                    signature: soloHistory.signature, keepSource: !rerollDrop
                });
            } catch (error: unknown) {
                console.warn('单图重摇已保存，未能复用历史快照', error);
            }
            if (myReadySeq !== readySeq) return;
        }
        if (reroll && reroll.oldKey !== newKey && appMain._lastSaveSucceeded) {
            try {
                G.Studio.linkWorld?.(reroll.oldKey, newKey, !rerollDrop);
                // 原子转移并删旧键：回退恢复旧世界时它读不到原关联，首次保存另选文件，两世界不共用一个 ZIP
                if (rerollDrop)
                    await files.transfer(reroll.oldKey, newKey);
            }
            catch (e) {
                console.warn('重摇后未能带上草稿关联', e);
            }
        }
        } finally {
            if (myReadySeq === readySeq) {
                committingWorld = false;
                if (workerLostDuringCommit) {
                    workerLostDuringCommit = false;
                    leaveLostWorld();
                }
            }
        }
        if (!appMain.data || myReadySeq !== readySeq) return;
        G.Home.setJob({ name: mainDollar('worldName').textContent, seed: appMain.state.seed, stage: m.info.fromWorldPack ? '已从完整世界数据包载入（免推演）' : m.info.fromEarthCache ? '已读取本机地球存档' : m.info.fromSnapshot ? '已读取本机世界快照' : '推演完成 · 用时 ' + (m.info.ms / 1000).toFixed(1) + ' 秒', f: 1, done: true, thumb: worldThumb() });
        const rollToast = () => {
            if (importedRecord && !appMain._lastSaveSucceeded) return '已打开导入的地图，但本机保存失败。请先另存为文件。';
            if (reroll && !appMain._lastSaveSucceeded) return '已重新推演，但未能保存到本机：原世界仍保留在「我的世界」里。请导出世界文件备份，或清理浏览器空间后重新保存。';
            if (m.info.cacheWarning) return '已保存个人设置。浏览器空间不足或写入失败，下次打开需重新推演：' + m.info.cacheWarning;
            if (creationNotice) return appMain._lastSaveSucceeded ? creationNotice : '地图已生成，但未能保存到本机';
            if (!reroll && m.info.fromWorldPack) return `已从完整世界数据包载入（免推演） · 网格 ${m.W}×${m.H}`;
            if (!reroll && m.info.fromEarthCache) return G.Config.isPersonalEarthSlot(appMain.state) ? '已打开本机保存的个人地球' : '已打开本机保存的地球副本';
            if (!reroll && m.info.fromSnapshot) return '已打开本机保存的世界快照';
            if (!reroll)
                return `推演完成 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒 · 网格 ${m.W}×${m.H}`;
            if (reroll.topic === 'magic') return '已重新推演魔法与文明 · 第 ' + appMain.groupRollVersion('magic') + ' 版';
            if (reroll.scope === 'upgrade-climate') return '已在同一种子与地形上重新计算气候及相关图层';
            if (reroll.scope === 'only') {
                const sv = (G.Config.soloRollsOf(appMain.state)[reroll.topic] || 0) + 1;
                return sv === 1 ? `「${reroll.label}」已恢复为初始版本 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒` : `「${reroll.label}」已仅重摇本图 · 本图第 ${sv} 版 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒`;
            }
            return `「${reroll.label}」及相关图已重摇 · 环节第 ${(G.Config.rollsOf(appMain.state)[reroll.group] || 0) + 1} 版 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒`;
        };
        toastMain(rollToast(), m.info.cacheWarning ? 9000 : creationNotice ? 7000 : 3200);
        renderFileInfo();
        if (editAfterLoad)
            G.Studio.editWorld(appMain.state, mainDollar('worldName').textContent);
    }
    // 覆盖层（等高线 / 气象场 / 国界省界 / 专题注记）在 ready 之后补算完成，合并进数据并重画
    function onOverlays(m: {worldGen?:number;data:unknown}) {
        if (!appMain.data)
            return;
        if (m.worldGen !== undefined && m.worldGen !== appMain._worldGen)
            return;
        Object.assign(appMain.data, m.data);
        map.buildPaths();
        map.draw();
        map.scheduleFrame();
        if (appMain.topic() === 'basin') renderLegendMain();
        window.dispatchEvent(new Event('planet-map-overlays'));
    }
    // ---------- 地图 / 球体 ----------
    const map = new G.MapView(mainDollar('map'), appMain);
    appMain.map = map;
    // 把主要河流画进球体纹理
    const paintRivers = (x: CanvasRenderingContext2D, w: number, regime = false, width = .35) => {
        const k = w / appMain.data.W;
        x.setTransform(k, 0, 0, k, 0, 0);
        x.strokeStyle = '#4b8fc6';
        x.lineCap = 'round';
        const rp = map.riverPaths(null, regime);
        for (let t = 0; t < 2; t++) {
            for (let i = 1; i < 5; i++) {
                x.lineWidth = (.5 + i * width) / k;
                x.stroke(rp.byTier[t].cls[i]);
            }
            map.strokeRegimeRivers(x, rp.byTier[t], 1 / k, 1);
        }
        map.strokeMeasuredRivers(x, rp, k);
        x.setTransform(1, 0, 0, 1, 0, 0);
    };
    // 首页星球与星图小星球靠海色分陆海、描海岸线，所以它们的纹理固定按默认地形风格出，
    // 不随所选地图风格（羊皮纸、水墨……海不是蓝的）、专题或历史里的灰度走。
    const PLANET_THUMB_V = 2;
    let planetReq: any = null;
    const planetCurrent = () => !!appMain.planetCanvas && appMain.planetData === appMain.data && appMain.planetTerrain === (G.Studio?.terrainPreview?.key || '');
    function setPlanet(c: any) {
        appMain.planetCanvas = c;
        appMain.planetData = appMain.data;
        appMain.planetTerrain = G.Studio?.terrainPreview?.key || '';
        if (appMain.state) {
            // 旧存档的缩略图是按当时的地图风格截的，换成这张
            const key = G.Config.encode(appMain.state), thumb = worldThumb();
            if (!importReading && thumb && recordOf(key)?.thumbV !== PLANET_THUMB_V) void withWorldLocks(async () => {
                await recoverWorld(key);
                const list = loadSaved(), rec = recordOf(key,list);
                if (!rec || rec.thumbV === PLANET_THUMB_V) return;
                rec.thumb = thumb;
                rec.thumbV = PLANET_THUMB_V;
                if (rec.builtin) await G.WorldStore.saveEarth(rec, undefined, { lockHeld: true });
                else await storeSaved(list, true);
            }).catch((error:unknown) => console.warn('缩略图未更新',error));
        }
        window.dispatchEvent(new Event('planet-texture'));
    }
    function ensurePlanet() {
        if (!appMain.data || planetCurrent())
            return;
        const data = appMain.data, terrain = G.Studio?.terrainPreview?.key || '';
        if (planetReq && planetReq.data === data && planetReq.terrain === terrain)
            return;
        if (planetReq)
            appMain.cancelRender(planetReq.id);
        const w = 1024, h = 512;
        const req = appMain.render({ w, h, pad: 1, overview: true, terrainKey: G.Studio?.terrainPreview?.key, x0: 0, y0: 0, s: data.W / w, topic: 'terrain', season: appMain.season, aux: { elev: true, depth: true, lakes: true, snow: true, coast: true, landform: appMain.aux.landform, borders: false, nominal: false, gray: false, style: 'default' } });
        planetReq = { id: req.renderId, data, terrain };
        req.then((img: any) => {
            const mine = planetReq && planetReq.id === req.renderId;
            if (mine)
                planetReq = null;
            if (!mine || appMain.data !== data || (G.Studio?.terrainPreview?.key || '') !== terrain) {
                img.close?.();
                return;
            }
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const x: any = c.getContext('2d')!;
            x.drawImage(img, 0, 0);
            img.close?.();
            if (appMain.aux.rivers && map.paths) paintRivers(x, w);
            setPlanet(c);
        }, (error: any) => { if (planetReq && planetReq.id === req.renderId)
            planetReq = null; if (error.name !== 'AbortError')
            console.warn(error); });
    }
    appMain.onTexture = (img: any) => {
      let source: any = img;
      if (appMain.topic() === 'terrain' && appMain.aux.style === 'default' && !appMain.aux.gray) {
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const ctx: any = cv.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        if (appMain.aux.rivers && map.paths) paintRivers(ctx, img.width);
        setPlanet(cv);
        source = cv;
      } else {
        ensurePlanet();
      }
        if (appMain.state && appMain.topic() === 'terrain') {
            const rec = loadSaved().find((w: any) => w.key === G.Config.encode(appMain.state) && currentRecord(w));
            if (rec && !rec.thumb) {
                saveWorld();
                G.Home.setJob({ name: mainDollar('worldName').textContent, seed: appMain.state.seed, stage: '推演完成 · 用时 ' + (appMain.data.info.ms / 1000).toFixed(1) + ' 秒', f: 1, done: true, thumb: worldThumb() });
            }
        }
        const t = document.createElement('canvas');
        t.width = 152;
        t.height = 152;
        const tx: any = t.getContext('2d')!;
        tx.drawImage(source, source.width * 0.18, 0, source.height, source.height, 0, 0, 152, 152);
        mainDollar('layerThumb').src = t.toDataURL('image/jpeg', 0.8);
    };
    new ResizeObserver(() => { map.resize(); }).observe(mainDollar('stage'));
    appMain.persistEvidence = () => saveWorld();
    if (G.Evidence)
        G.Evidence.init(appMain);
    if (G.Inscribe)
        G.Inscribe.init({
            app: appMain, map,
            save: () => saveWorld(),
            rebuildIndex: () => buildIndex(),
            updateCard: (focus: any) => updateToolCard(focus),
            activateTool: () => setTool('inscribe'),
            toast: toastMain
        });
    appMain.onViewChange = () => {
        if (!appMain.data)
            return;
        if (G.Evidence)
            G.Evidence.sync();
        if (G.Inscribe)
            G.Inscribe.syncZoom();
        const city = map.terrain3d?.scene;
        const kmPerPx = city ? .001 / city.scale : map.kmPerGrid / map.view.s;
        const nice = [.001, .002, .005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
        let km = nice[0];
        for (const n of nice)
            if (n / kmPerPx <= 110)
                km = n;
        mainDollar('scaleBar').style.width = (km / kmPerPx).toFixed(1) + 'px';
        mainDollar('scaleText').textContent = km < 1 ? Math.round(km * 1000) + ' m' : km + ' km';
    };
    mainDollar('zin').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1.6);
    mainDollar('zout').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1 / 1.6);
    mainDollar('zfit').onclick = () => {
        if (map.detail.inTerrain) {
            map.terrain3d.scene?.focus();
            return;
        }
        map.stopMotion();
        map.fit();
        map.draw();
        map.scheduleFrame();
    };
    // ---------- 专题图单独重摇：每张专题图都可在生成后单独重新随机；上游不变，下游随之重算 ----------
    const ROLL_GROUP: Record<string, string> = { magic: 'm', terrain: 't', plates: 't', geology: 't', hazard: 'c', ocean: 'c', basin: 't', koppen: 'c', biome: 'c', soil: 'c', agri: 'c', habit: 'c', veg: 'c', sprecip: 'c', stemp: 'c', smonsoon: 'c', scurrent: 'c', pop: 's', species: 's', culture: 's', language: 's', religion: 's', country: 'h', govern: 'h', system: 'h', province: 'h', dejure: 'h', poi: 'h', heritage: 'h' };
    const ROLL_INFO: any = {
        m: ['魔法之风', '改变魔法种子，重新推演灵脉、胜景、文明与历史。手动指定的中心不变。特殊地貌可能改变海岸、地势和水系。'],
        t: ['地形与水系', '大陆、山川、海岸与河流整体重塑；气候、人文与历史随新地形重新推演。'],
        c: ['气候', '地形与河流不变；重摇大气环流与降水格局，气候带、植被、农业潜力随之改变，人文与历史据此重新推演。'],
        s: ['人文分布', '自然环境不变；重摇人口、聚落、文明、语言与宗教的分布，列国历史随之重新推演。'],
        h: ['列国历史', '自然环境与文明、语言、宗教的分布不变；重摇各文明兴起的先后与列国兴亡，国家疆域、省份与遗迹随之改变。']
    };
    // 编辑过的世界：读出底稿里你画过、改过的图层。重摇时这些图保留，其余专题图照常可以重摇
    const EDIT_LAYER: Record<string, string> = { geology: 'geology', basin: 'basin', country: 'country', province: 'province', culture: 'culture', language: 'language', religion: 'religion' };
    const LAYER_LABEL: Record<string, string> = { geology: '岩性与矿藏', basin: '水文节律与地下水', country: '国家疆域', province: '省份', culture: '文明', language: '语言', religion: '宗教', cities: '城市', roads: '陆路', waterways: '水路', terrain: '地形' };
    appMain.editInfo = null;
    const editRefOf = (st: any) => st && (st.humanEdit || st.creation) || null;
    appMain.loadEditInfo = async () => {
        const st = appMain.state, ref = editRefOf(st);
        if (!ref) {
            appMain.editInfo = null;
            window.dispatchEvent(new Event('planet-rolls'));
            return null;
        }
        const key = ref.pack.hash + '/' + !!st.terrainInput;
        if (appMain.editInfo && appMain.editInfo.key === key)
            return appMain.editInfo;
        let doc: any = null;
        try {
            doc = await G.Studio.docFromAsset(ref.pack);
        }
        catch (e) {
            console.warn(e);
        }
        if (appMain.state !== st)
            return appMain.editInfo;
        const m: Record<string, string> = doc?.modes || {};
        const touched = (k: string) => k === 'geology' ? doc?.geoRockVal?.some(Boolean) || doc?.geoOreGrade?.some(Boolean)
            : k === 'basin' ? doc?.geoSpringFlow?.some(Boolean) || doc?.geoWadiMode?.some(Boolean)
            : m[k] === 'manual' || m[k] === 'edited';
        appMain.editInfo = { key, edited: new Set(Object.keys(LAYER_LABEL).filter((k: any) => k !== 'terrain' && touched(k))),
            terrain: !!st.terrainInput || !!(doc && doc.currentElevation) || touched('terrain'), ok: !!doc };
        syncRollBtn();
        if (!mainDollar('layerPanel').hidden)
            renderPanelMain();
        window.dispatchEvent(new Event('planet-rolls'));
        return appMain.editInfo;
    };
    appMain.rollLock = (t: string) => {
        const layer = EDIT_LAYER[t];
        if (!layer) return '';
        const info = appMain.editInfo;
        if (editRefOf(appMain.state) && (!info || !info.ok))
            return LAYER_LABEL[layer] + '（正在读取编辑记录）';
        return info && info.edited.has(layer) ? LAYER_LABEL[layer] : '';
    };
    // 固定底图仍允许单独重摇成矿假说，关联重摇不能重塑实测或手绘高程。
    function rollGroupMain(t: string): string | null {
        const st = appMain.state;
        if (t === 'basin' && st?.earthReference) return 'c';
        if (t === 'geology' && (st?.earthReference || st?.humanEdit || st?.creation || st?.terrainInput)) return 'c';
        return ROLL_GROUP[t] || null;
    }
    appMain.rollGroupOf = (t: string) => {
        if (t === 'species' || t === 'resources') return null;
        const g = rollGroupMain(t), st = appMain.state;
        if (t === 'magic' && !appMain.data?.magic) return null;
        if (appMain.isBuiltinEarth() && (t === 'terrain' || t === 'plates')) return null;
        if (!g || !st)
            return g;
        if (g === 't' && st.humanEdit)
            return null; // 原地编辑过的世界：人文画在这片地势上，地形与水系不单独重摇
        if (g === 't' && st.creation && t !== 'basin')
            return null; // 编辑器画出的地形：只能重摇水文细节
        if ((t === 'terrain' || t === 'plates') && st.terrainInput)
            return null;
        if (appMain.rollLock(t))
            return null;
        return g;
    };
    // 外层抽屉用：每张专题图能否重摇、第几版、为什么不能
    appMain.rollStates = () => {
        const out: any = {};
        if (!appMain.state || !appMain.data)
            return out;
        for (const k of Object.keys(ROLL_GROUP)) {
            if (!TOPIC_NAME[k])
                continue;
            const g = appMain.rollGroupOf(k), lock = appMain.rollLock(k);
            if (g)
                out[k] = { ver: appMain.rollVersion(k) };
            else if (appMain.isBuiltinEarth() && (k === 'terrain' || k === 'plates'))
                out[k] = { locked: true, note: k === 'plates' ? '固定的实测板块' : '固定的实测地形地貌、河流和湖泊' };
            else if (lock)
                out[k] = { locked: true, note: `「${lock}」是你编辑过的图：重摇其他专题图时保留不动` };
            else if (ROLL_GROUP[k] === 't')
                out[k] = { locked: true, note: appMain.state.humanEdit ? '这颗星球在编辑器里改过：你画的内容都落在当前地形上，地形与水系不单独重摇' : appMain.state.creation ? '地形是你在编辑器里画的：地形与板块不单独重摇，水文流域可以重摇' : '地形来自上传的原图：地形与板块不单独重摇' };
        }
        return out;
    };
    // 「只重置本图」：只换这张图自己的随机，其余专题图、国家、城市与标注原样保留
    const SOLO_DESC: any = {
        geology: '仅更换岩性展示。资源分布、城市和历史保持不变。',
        hazard: '仅调整灾种危险性展示，保留历史灾害记录。',
        plates: '在现在的地形上重新划分板块与板块边界；地形、气候、人文与历史都不变。',
        koppen: '换一种大气环流下的气候分区；生物群系、季节图与人文、历史都不变。',
        biome: '换一种气候格局下的群系分布；柯本气候、季节图与人文、历史都不变。',
        soil: '换一种气候格局下的成土结果；其余气候图与人文、历史都不变。',
        agri: '换一种气候格局下的农业潜力；人口、城市、国家与历史都不变。',
        habit: '换一种气候格局下的宜居度；人口、城市、国家与历史都不变。',
        veg: '换一种气候格局下的植被覆盖；其余气候图与人文、历史都不变。',
        sprecip: '换一种季风与水汽输送下的四季降水；其余气候图与人文、历史都不变。',
        stemp: '换一种环流下的四季气温；其余气候图与人文、历史都不变。',
        smonsoon: '换一组冬夏季风与风场；洋流、航线与人文、历史都不变。',
        scurrent: '换一组表层洋流与沿岸水温；季风、航线与人文、历史都不变。',
        pop: '重新分配各地人口的疏密；总人口、城市、国家与历史都不变。',
        species: '重新划分各种族的分布；文明、语言、宗教、国家与历史都不变。',
        culture: '重新推演文明影响范围；语言、宗教、国家与历史都不变。',
        language: '重新推演语言影响范围；文明、宗教、国家与历史都不变。',
        religion: '重新推演宗教影响范围；文明、语言、国家与历史都不变。',
        province: '国家疆域、城市与历史不变，只在各国境内重新划分省份。',
        poi: '国家疆域、城市、重大工程与自然胜景保持不变，用独立种子仅重新推演世界奇观与奇观城。'
    };
    // 不能单独重摇的图：换掉它，别的图就会和它对不上
    const SOLO_NO: any = {
        terrain: '地形是整颗星球的底座：河流、气候、城市与国家都建在它上面，单独换掉会让山河与城市错位。',
        ocean: '海洋生态依赖四季风温、洋流与海冰，需随气候一起重算。',
        basin: '河流与流域决定了农田、城市、道路与桥梁的位置，单独换掉会让城市和桥梁落在没有河的地方。',
        country: '国家疆域是整部列国历史推演出的结果，省份、治理、制度、法理与遗迹都出自同一段历史，单独换掉会和历史时间线对不上。',
        govern: '实际治理由国家疆域、都城与道路算出，没有自己的随机成分；要换，只能让列国历史一起重摇。',
        system: '行政制度是各国在历史中走出来的结果，与时间线上的政体演变一一对应；要换，只能让列国历史一起重摇。',
        dejure: '法理疆域记录的是历史上真实存在过的王国与帝国，没有自己的随机成分；要换，只能让列国历史一起重摇。',
        heritage: '遗迹来自历史上真实发生过的建城、战争与朝圣，没有自己的随机成分；要换，只能让列国历史一起重摇。'
    };
    const GROUP_ORDER = ['t', 'c', 'm', 's', 'h'];
    appMain.groupRollVersion = (t: string) => { const g = rollGroupMain(t); return g && appMain.state ? (G.Config.rollsOf(appMain.state)[g] || 0) + 1 : 1; };
    appMain.soloRollVersion = (t: string) => appMain.state && G.Config.soloRollsOf ? (G.Config.soloRollsOf(appMain.state)[t] || 0) + 1 : 1;
    appMain.rollVersion = (t: string) => {
        const gv = appMain.groupRollVersion(t), sv = appMain.soloRollVersion(t);
        return gv + (sv - 1);
    };
    function soloRerollActive(st: SnapshotStateMain & {seed:number}, topic: string, count: number, rerollMeta: {oldKey:string; label:string; name?:string}) {
        if (pendingGeneration || committingWorld || importReading) {
            toastMain('当前世界仍在推演或保存，请等待完成');
            return;
        }
        try {
            if (nameEditor) {
                if (typeof nameEditor._cancelRename === 'function') nameEditor._cancelRename();
                else { nameEditor.remove(); nameEditor = null; }
            }
            G.ExportStudio?.close?.();
            G.PoiUI?.closeAll?.();
            G.DeepMap?.surface?.();
            appMain.leaveGlobe?.();
            map.detail?.menu?.(false);
            map.detail?.exit?.();
            map.terrain3d?.stop?.();
            G.Timeline?.cancelLoading();
            if (G.City)
                G.City.close();
            map.cancelTiles();
            G.Config.validateState(st, 'snapshot');
            const cfg = G.Config.toCfg(st);
            const before = appMain.state;
            let soloHistory;
            if (appMain.data.info?.hasHistory && !(cfg.magic?.enabled && cfg.magic.terrain && (st['terrainInput'] || st.creation)) &&
                G.Config.encode({ ...before, soloRolls: {} }) === G.Config.encode({ ...st, soloRolls: {} })) {
                const fromSignature = snapshotSignatureFor(before, appMain.data.cfg, true);
                const signature = snapshotSignatureFor(st, cfg, true);
                if (fromSignature && signature && fromSignature !== signature)
                    soloHistory = { key: signature.slice(0, signature.indexOf('\0')), fromSignature, signature };
            }
            pendingGeneration = { state: st, cfg, opts: { reroll: rerollMeta, soloHistory }, earthGeography: appMain.earthGeography || undefined };
            genCfg = cfg;
            G.Home.setJob({ name: rerollMeta.name || '世界', seed: st.seed, stage: `正在仅重摇「${rerollMeta.label}」`, f: 0.25 });
            mainDollar('progress').hidden = false;
            mainDollar('terrainPreviewWrap').hidden = true;
            mainDollar('spinGlobe').hidden = false;
            mainDollar('progress').querySelector('.progress-card')!.classList.remove('has-terrain-preview');
            progMax = 0;
            mainDollar('progBar').style.width = '20%';
            mainDollar('progStage').textContent = `正在仅重摇「${rerollMeta.label}」…`;
            funKey = 'restore';
            mainDollar('progTitle').textContent = `正在仅重摇「${rerollMeta.label}」`;
            const actions = mainDollar('generationErrorActions');
            if (actions) {
                actions.hidden = true;
                actions.style.display = 'none';
            }
            spinT = performance.now();
            spinGlobe(pendingGeneration);
            postMain({ type: 'soloReroll', topic, count, cfg });
        } catch (err: unknown) {
            pendingGeneration = null;
            mainDollar('progress').hidden = true;
            G.Home.setJob(null);
            toastMain('仅重摇本图失败：' + (err instanceof Error ? err.message : String(err)));
        }
    }
    appMain.rerollTopic = (topic: string, delta = 1, scope = 'related') => {
        if (appMain.importReadOnly) return toastMain('导入未提交，请重新打开存档后再重摇');
        if (pendingGeneration || committingWorld || importReading) return toastMain('当前世界仍在推演或保存，请等待完成');
        if (!appMain.state || !appMain.data)
            return;
        const g = appMain.rollGroupOf(topic);
        if (!g)
            return;
        if (scope !== 'only' && G.Config.isPersonalEarthSlot(appMain.state) && (appMain.people?.length || 0) > 0) {
            if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`个人地球的关联重摇将清空现有 ${appMain.people.length} 位已推演人物，确定继续吗？`))
                return;
        }
        const st = JSON.parse(JSON.stringify(appMain.state));
        const label = TOPIC_NAME[topic] || ROLL_INFO[g][0];
        const baseMeta: any = {
            group: g, topic, scope, label,
            oldKey: G.Config.encode(appMain.state),
            name: appMain.names.world || mainDollar('worldName').textContent,
            markers: tools.markers.slice(),
            customLabels: (appMain.customLabels || []).slice(),
            evidence: G.Evidence ? G.Evidence.snapshot() : null,
            view: { ...map.view }
        };
        if (G.Timeline && G.Timeline.on)
            G.Timeline.close();
        if (scope === 'only') {
            const ownKind = ({ plates: 'plate:', culture: 'culture:', language: 'language:', religion: 'religion:', province: 'province:', poi: 'wonder:' } as Record<string, string>)[topic];
            baseMeta.keep = {
                people: JSON.parse(JSON.stringify(appMain.people || [])),
                names: Object.fromEntries(Object.entries(appMain.names || {}).filter(([id]) => !ownKind || !id.startsWith(ownKind)))
            };
            const sr = G.Config.soloRollsOf(st);
            const rawNext = Math.max(0, (sr[topic] || 0) + delta);
            if (rawNext > 9999) {
                toastMain('该专题单图重摇次数已达上限（9999 版）');
                return;
            }
            const n = rawNext;
            if (n)
                sr[topic] = n;
            else
                delete sr[topic];
            if (Object.keys(sr).length)
                st.soloRolls = sr;
            else
                delete st.soloRolls;
            soloRerollActive(st, topic, n, baseMeta);
            return;
        }
        if (g === 'c' && (scope === 'upgrade-climate' || delta > 0)) st.cv = G.Config.CLIMATE_V;
        const r = G.Config.rollsOf(st), rawNextG = Math.max(0, (r[g] || 0) + delta);
        if (rawNextG > 9999) {
            toastMain('该专题重摇次数已达上限（9999 版）');
            return;
        }
        const n = rawNextG;
        if (n)
            r[g] = n;
        else
            delete r[g];
        st.rolls = r;
        // 关联重摇时清理本环节及下游环节的旧单图覆写；重摇魔法地貌时同时清掉受其影响的气候单图覆写
        const gi = GROUP_ORDER.indexOf(g);
        const sr = G.Config.soloRollsOf(st);
        for (const k of Object.keys(sr)) {
            const kg = rollGroupMain(k);
            if (kg && (GROUP_ORDER.indexOf(kg) >= gi || (g === 'm' && kg === 'c')))
                delete sr[k];
        }
        if (Object.keys(sr).length)
            st.soloRolls = sr;
        else
            delete st.soloRolls;
        // 没再编辑时，退到零次可直接还原原稿。重摇后又应用过修改，则沿用最新手绘层，
        // 按退回的版本重新推演自动层，避免把上一版的城市直接套在另一版历史上。
        const ref = st.humanEdit || st.creation;
        if (ref && g !== 't') {
            if (st.humanEdit && st.creation?.partial || scope === 'upgrade-climate' || ['c', 'm', 's', 'h'].some(k => r[k]))
                ref.partial = true;
            else
                delete ref.partial;
        }
        generate(st, null, undefined, { reroll: baseMeta });
    };
    function rollDialog(topic: string) {
        if (appMain.importReadOnly) return toastMain('导入未提交，请重新打开存档后再重摇');
        const g = appMain.rollGroupOf(topic);
        if (!g) {
            const s = appMain.rollStates()[topic];
            if (s && s.note)
                toastMain(s.note);
            return;
        }
        const soloVer = appMain.soloRollVersion(topic), groupVer = appMain.groupRollVersion(topic);
        const name = TOPIC_NAME[topic] || ROLL_INFO[g][0];
        const same = [...new Set(Object.keys(ROLL_GROUP).filter(k => rollGroupMain(k) === g && k !== topic && TOPIC_NAME[k] && !appMain.rollLock(k)).map(k => TOPIC_NAME[k]))];
        const info = appMain.editInfo, kept = info ? [...info.edited].map((k: any) => LAYER_LABEL[k]) : [];
        if (info && info.terrain)
            kept.unshift('地形');
        const editNote = editRefOf(appMain.state) ? `<p class="roll-same">这颗星球编辑过：${kept.length ? '你画过、改过的' + kept.map(escMain).join('、') + '保留不动，' : ''}其余没编辑过的专题图按新的随机重新推演。</p>` : '';
        const singleSpecies = topic === 'species' && (appMain.data?.species?.length || 0) <= 1;
        const soloOk = G.Config.SOLO_ROLL_TOPICS.includes(topic) && !singleSpecies;
        const soloDesc = singleSpecies
            ? '这个世界只启用了 1 个种族，在「文化与物种库」里开启多个种族后，才能单独重摇种族分布。'
            : soloOk ? SOLO_DESC[topic] : (SOLO_NO[topic] || '这张图和其他图连在一起，只能连同相关图一起重摇。');
        let box: any = mainDollar('rollDialog');
        if (!box) {
            box = document.createElement('div');
            box.className = 'overlay roll-overlay';
            box.id = 'rollDialog';
            document.body.appendChild(box);
            box.addEventListener('click', (e: any) => {
                const b = e.target.closest('[data-roll-act]');
                if (e.target === box || (b && b.dataset.rollAct === 'x')) {
                    box.hidden = true;
                    return;
                }
                if (!b)
                    return;
                const act = b.dataset.rollAct;
                const target = box.dataset.topic;
                box.hidden = true;
                if (act === 'solo-go')
                    appMain.rerollTopic(target, 1, 'only');
                else if (act === 'solo-back')
                    appMain.rerollTopic(target, -1, 'only');
                else if (act === 'upgrade-climate')
                    appMain.rerollTopic(target, 0, 'upgrade-climate');
                else if (act === 'group-back')
                    appMain.rerollTopic(target, -1, 'related');
                else
                    appMain.rerollTopic(target, 1, 'related');
            });
        }
        box.dataset.topic = topic;
        box.innerHTML = `<div class="card roll-card">
          <div class="roll-ico">${G.UIIcons ? G.UIIcons.dice : ''}</div>
          <h3>重摇「${escMain(name)}」</h3>
          <p class="roll-ver">选择重摇范围 · ${soloVer > 1 ? `本图第 ${soloVer} 版` : '本图初始版'} · ${ROLL_INFO[g][0]}第 ${groupVer} 版</p>
          <div class="roll-choices">
            <div class="roll-opt${soloOk ? '' : ' off'}">
              <div class="roll-opt-head"><b>只重置本图</b><em>${soloOk ? '其余图不变' : '这张图不能单独重摇'}</em></div>
              <p>${escMain(soloDesc)}</p>
              ${soloOk ? `<div class="roll-opt-acts">
                <button class="btn primary" data-roll-act="solo-go">只重摇本图</button>
                ${soloVer > 1 ? '<button class="btn ghost" data-roll-act="solo-back">回到本图上一版</button>' : ''}
              </div>` : ''}
            </div>
            <div class="roll-opt">
              <div class="roll-opt-head"><b>相关图一起重摇</b><em>${escMain(ROLL_INFO[g][0])}</em></div>
              <p>${escMain(ROLL_INFO[g][1])}</p>
              ${same.length ? `<p class="roll-same">一起变化：${same.map(escMain).join('、')}</p>` : ''}
              <div class="roll-opt-acts">
                ${g === 'c' && !appMain.state.earthReference && (appMain.state.cv || 1) < G.Config.CLIMATE_V ? '<button class="btn primary" data-roll-act="upgrade-climate">同种子重算新版气候</button>' : ''}
                <button class="btn ${soloOk ? 'ghost' : 'primary'} roll-rel-btn" data-roll-act="group-go">相关图一起重摇</button>
                ${groupVer > 1 ? '<button class="btn ghost" data-roll-act="group-back">回到上一版</button>' : ''}
              </div>
            </div>
          </div>
          ${editNote}
          <p class="roll-note">${soloOk ? '只重置本图时，国家、城市、地名、人物与标注都原样保留。' : ''}相关图一起重摇时，世界名称${g === 't' ? '' : '与地图标签'}保留；改过的地名与已保存人物不会带到新版本。</p>
          <div class="roll-acts"><button class="btn ghost" data-roll-act="x">取消</button></div>
        </div>`;
        box.hidden = false;
    }
