/* 地区资源。物种、矿床和区域气候均来自本世界快照，不读取编辑器当前选择。 */
(function (G: typeof globalThis) {
    'use strict';
    const human = (
        G as typeof globalThis & {
            HumanRules: {
                HABITATS: Record<string, string>;
                SPECIES_USES: Record<string, string>;
                SPECIES: PlanetSpecies[];
            };
        }
    ).HumanRules;
    const options = (dict: Record<string, string>) => Object.entries(dict).map(([id, label]) => ({ id, label }));
    const habitats = options(human.HABITATS);
    const environment: ResourceRulesApi['environment'] = [];
    function factor(group: string, id: string, label: string, description: string, unit = '%', min = 0, max = 100) {
        environment.push({ group, id, label, description, unit, min, max });
    }
    factor('水热', 'growingTemp', '生长季均温', '区内月均温高于 5°C、低于 42°C 的月份取平均。', '°C', -80, 80);
    factor('水热', 'winterTemp', '最冷月均温', '一年中最冷月份的区域平均气温。', '°C', -80, 80);
    factor('水热', 'frostFree', '无霜月数', '月均温超过 2°C 的月份数。', '月', 0, 12);
    factor('水热', 'moisture', '生长季水分', '按生长季有效雨月占比与水分盈亏估算，越高越湿润。');
    factor('水热', 'inlandWater', '内陆水面', '由河道通水期、淡水湖岸与漫滩估算，排除单独的井水补给。');
    factor('水热', 'irrigation', '灌溉可靠性', '考虑河流、外泄淡水湖和泉井的区域取水可靠性。');
    factor('水热', 'water', '雨水或灌溉', '取生长季水分与灌溉可靠性中较高的一项。');
    factor('地形', 'latitude', '纬度', '按陆地面积加权，北纬为正，南纬为负。', '°', -90, 90);
    factor('地形', 'elevation', '地面海拔', '按陆地面积加权的平均海拔。', 'm', 0, 20000);
    factor('地形', 'flatness', '平缓地占比', '坡度及海拔适宜开垦的平缓地占比。');
    factor('地形', 'drainage', '排水条件（估算）', '用坡地比例和漫滩暴露估算，坡地多、漫滩少时较高。');
    factor('地形', 'floodplain', '漫滩占比', '天然冲积漫滩在区内陆地中所占比例。');
    factor('植被', 'forest', '原生林潜力', '气候和地形所能维持的原生森林。');
    factor('植被', 'forestRegen', '森林年再生率', '由原生林潜力和气温推算的年更新率。', '%/年', 0, 5.3);
    factor('植被', 'pasture', '牧草潜力', '年均天然牧草潜势。');
    factor('植被', 'winterForage', '越冬饲草', '严冬仍可利用的天然饲草。');
    factor('植被', 'openness', '开阔度', '开阔平缓草地占比。');
    factor('海岸', 'iceMonths', '沿海封冻月数', '区内代表港址一年中的封冻月数。', '月', 0, 12);
    factor('海岸', 'marineFish', '沿海渔场潜力', '近海渔业资源潜力，未扣除封冻月份。');
    const minerals = G.Geology.resources.map((id) => ({ id, label: G.Geology.names[id] }));
    // GeoRegionSummary 的主、次岩性采用 rockDisplay 的低四位，覆盖层与奥术蚀变另计。
    const rocks = options({
        1: '洋壳玄武岩',
        2: '古陆结晶基底',
        3: '花岗岩与变质岩',
        4: '火山弧与玄武岩',
        5: '沉积砂页岩',
        6: '喀斯特碳酸盐岩',
        7: '蒸发岩与盐膏',
        8: '陆架与湖相沉积'
    });
    const methods = options({ mine: '地质与矿物', water: '水文与蒸发', crop: '耕作种植', forest: '林木采伐', ...human.SPECIES_USES });
    // 创建世界的四个时代。按纪元年切换；早于古典的自定义年份也使用首档。
    // 当地技术 stage 只控制能否开采，不能用它代替整个世界的年份。
    const eras = [
        { stage: 5, name: '古典时代' }, { stage: 6, name: '中世纪' },
        { stage: 7, name: '前工业时代' }, { stage: 8, name: '早期工业时代' }
    ];
    function eraFor(year: number) {
        return Math.max(eras[0].stage, G.Geology.maxStage(year));
    }
    const eraProfiles: Record<string, number[]> = {
        mine:   [70, 82, 100, 145],
        water:  [86, 92, 100, 115],
        crop:   [88, 94, 100, 118],
        forest: [86, 93, 100, 125],
        gather: [96, 98, 100, 102],
        hunt:   [94, 97, 100, 108],
        herd:   [86, 93, 100, 112],
        fish:   [83, 90, 100, 125]
    };
    function eraDefaults(source: ResourceSource) {
        const rates = eraProfiles[template(source.template).method];
        return eraSettings(Object.fromEntries(eras.map(({ stage }, i) => [stage, rates[i]])));
    }
    // 按首个可再生来源取预设。同一物品的多条采收途径共用一份当地存量。
    const stockProfiles: Record<string, ReturnType<ResourceRulesApi['stockDefaults']>> = {
        forest: { stockDensity: 8, regenRate: 3, localForest: true },
        gather: { stockDensity: 1, regenRate: 40, localForest: false },
        hunt: { stockDensity: 0.8, regenRate: 15, localForest: false },
        fish: { stockDensity: 2, regenRate: 25, localForest: false },
        herd: { stockDensity: 1, regenRate: 30, localForest: false }
    };
    function stockDefaults(sources: readonly ResourceSource[]) {
        for (const s of sources) {
            const profile = stockProfiles[template(s.template).method];
            if (profile) return profile;
        }
        return undefined;
    }
    function eraScale(item: ResourceItem, era?: number) {
        return era === undefined ? 1 : (item.eraRates?.[era] ?? 100) / 100;
    }
    function eraSettings(values: Record<string, unknown>) {
        const rates: NonNullable<ResourceItem['eraRates']> = {};
        for (const { stage, name } of eras) {
            if (!(stage in values)) continue;
            const rate = int(values[stage], name + '修正', 500);
            if (rate !== 100) rates[stage] = rate;
        }
        return Object.keys(rates).length ? { eraRates: rates } : {};
    }
    const templates: ResourceTemplate[] = [];
    function group(method: string, entries: [string, number, number, string, string[], string][]) {
        for (const [id, chance, share, label, sites, description] of entries)
            templates.push({ id, chance, share, label, habitats: sites, method, description });
    }
    group('mine', [
        ['vein', 100, 55, '原生矿脉', [], '按矿种、母岩和原生矿床查找，检查开采深度与当地技术。'],
        ['placer', 100, 72, '冲积砂矿', [], '只取水流搬运形成的砂矿，沿用地质图已有的冲积矿点。'],
        ['stratum', 100, 60, '沉积矿层', [], '查找盐、煤、油气等沉积型矿床，受埋深和技术限制。'],
        ['weathered', 100, 62, '风化矿层', [], '匹配地表风化、沼泽等次生矿床。']
    ]);
    group('water', [
        ['saltern', 85, 65, '海岸晒盐', ['coast'], '沿岸日晒、干燥月份与海冰共同决定可晒盐量。'],
        ['saltlake', 90, 55, '湖盆采盐', ['salt'], '根据内陆盐源集中度与蒸发岩估算盐湖潜力。'],
        ['brine', 80, 40, '地下取卤', ['salt', 'valley', 'cave'], '盐源或蒸发岩附近，受井深和地下水补给限制。'],
        ['fresh', 100, 100, '淡水取用', [], '按聚落可达的河流、外泄湖与浅井泉水估算。近水取水更快，断流、冰冻和用水人口会限制人均可用量。']
    ]);
    group('crop', [
        ['paddy', 96, 82, '水田耕作', ['valley', 'plain'], '需要充足积温和可靠灌溉，冲积平地尤佳。'],
        ['dryland', 98, 78, '旱地耕作', ['plain', 'valley'], '按耕地比例、积温与雨热同期程度估算。'],
        ['terrace', 84, 56, '坡地梯田', ['mountain'], '山地适宜播种的缓坡，灌溉可改善产出。'],
        ['orchard', 87, 64, '林地果园', ['forest', 'valley', 'mountain'], '偏好水热充足且无霜期较长的地区。']
    ]);
    group('forest', [
        ['wildwood', 99, 46, '天然林采伐', ['forest'], '依据原生森林覆盖与木材再生能力。'],
        ['riparian', 90, 38, '河岸采伐', ['valley'], '河岸林依赖水源与当地林木覆盖。'],
        ['conifer', 96, 42, '冷凉针叶林', ['mountain', 'forest'], '适宜冷凉山地和低温林区。'],
        ['plantation', 80, 70, '人工林轮伐', ['forest', 'valley'], '缓坡、水源与林木更新速度决定轮伐潜力。']
    ]);
    group('gather', [
        ['understory', 90, 35, '林下采集', ['forest'], '依靠原生林与湿润季节。'],
        ['reedbed', 90, 48, '湿地割苇', ['valley'], '依靠河湖浅滩与生长季水分。'],
        ['meadow', 93, 40, '草甸采集', ['plain', 'mountain', 'valley'], '根据草地与生长季长度估算。'],
        ['cavern', 76, 28, '洞穴采集', ['cave'], '洞穴内依靠地下水补给。'],
        ['kelpbed', 88, 44, '海床采集', ['seabed', 'coast'], '取决于沿岸或海床生产力与封冻期。']
    ]);
    group('hunt', [
        ['woodhunt', 91, 34, '林地围猎', ['forest'], '林地与饮水供养猎物。'],
        ['steppe', 93, 38, '草原追猎', ['plain'], '依靠连片开阔草场和水源。'],
        ['alpine', 83, 25, '山地狩猎', ['mountain'], '山地林草决定猎物数量。'],
        ['marsh', 86, 32, '湿地狩猎', ['valley'], '冲积漫滩及湿地利于水禽栖息。']
    ]);
    group('herd', [
        ['grassland', 96, 70, '草原放牧', ['plain'], '需要连片开阔草场、饮水与越冬饲草。'],
        ['highland', 90, 54, '山地放牧', ['mountain'], '山坡可供放牧，但冬草和开阔度往往不足。'],
        ['woodland', 90, 48, '林间放养', ['forest'], '林下饲料可补足牧草，密林限制大型牧群。'],
        ['pen', 89, 76, '河谷圈养', ['valley'], '有圈舍才能繁育，秸秆可以补充冬粮。']
    ]);
    group('fish', [
        ['inland', 96, 50, '河湖捕捞', ['valley'], '依靠河湖的通水期与灌溉水源。'],
        ['shore', 98, 58, '浅海采捕', ['coast'], '沿海渔场的生产力随封冻月份折减。'],
        ['seafloor', 88, 32, '海底采捕', ['seabed'], '仅在海底层采捕，按当地海洋生产力估算。'],
        ['underriver', 80, 26, '洞河捕捞', ['cave'], '地下河流和地下水补给决定渔获。']
    ]);
    const lookup = new Map(templates.map((t) => [t.id, t]));
    function template(id: string) {
        const t = lookup.get(id);
        if (!t) throw Error('请选择有效的二级产地');
        return t;
    }
    // 依次是最低饲料、越冬储备、饮水与开阔度，物种预设可逐条改写。
    const herdLimits = new Map<string, number[]>([
        ['horse', [52, 35, 40, 42]],
        ['goat', [23, 16, 20, 5]],
        ['sheep', [33, 22, 25, 12]],
        ['cattle', [45, 30, 45, 15]],
        ['pig', [30, 17, 34, 0]],
        ['windhoof', [58, 40, 36, 52]]
    ]);
    function source(id: string, species = ''): ResourceSource {
        const { method, chance, share } = template(id);
        const rule: ResourceSource = { template: id, chance, share };
        if (method === 'mine') return { ...rule, mineral: '', rock: '', minDepth: 0, maxDepth: 3, depth: id === 'placer' ? 0 : 3 };
        if (method === 'water') return rule;
        rule.species = species;
        if (method === 'herd') {
            const [forage, winter, water, open] = herdLimits.get(species) ?? [32, 22, 30, 12];
            Object.assign(rule, { forage, winter, water, open: id === 'pen' ? 0 : open });
            if (id === 'pen') rule.pen = true;
        }
        return rule;
    }

    // 同地、同物种、同生产方式的一次采收，允许取得不同成品。
    function sourceKey(s: ResourceSource): string {
        const sites = s.habitats ?? template(s.template).habitats;
        return JSON.stringify([s.template, s.mineral, s.rock, s.species, [...sites].sort()]);
    }
    function direct(templateId: string) {
        const method = template(templateId).method;
        return method === 'crop' || method === 'forest' || method === 'gather' || method === 'hunt';
    }
    const strata = new Set(['salt', 'coal', 'oil', 'nitrate', 'clay']);
    // 成因与 Geology 的 guarantee、extract 一致，原生与沉积类按矿种区分。
    function canForm(id: string, key: ResourceKey) {
        if (id === 'placer') return key === 'tin' || key === 'precious';
        if (id === 'weathered') return key === 'salt' || key === 'iron';
        return id === (strata.has(key) ? 'stratum' : 'vein');
    }
    function mineralsFor(templateId: string) {
        return minerals.filter((x) => canForm(templateId, x.id));
    }
    function matchesMineral(s: ResourceSource, key: ResourceKey) {
        return (!s.mineral || s.mineral === key) && canForm(s.template, key);
    }
    // 同一物品开采同种矿的备选途径不重复制造需求。取其最高有效份额，再按矿种归一化。
    function mineralShares(items: readonly ResourceItem[]) {
        const table = items.map((item) =>
            minerals.map(({ id }) =>
                item.sources.reduce(
                    (weight, s) => (matchesMineral(s, id) ? Math.max(weight, s.chance * s.share) : weight),
                    0
                )
            )
        );
        for (let k = 0; k < minerals.length; k++) {
            const total = table.reduce((v, row) => v + row[k], 0);
            if (total) for (const row of table) row[k] /= total;
        }
        return table;
    }
    const oreColor: Record<ResourceKey, number[]> = {
        salt: [38, 161, 178],
        copper: [200, 89, 42],
        tin: [76, 124, 163],
        iron: [168, 52, 42],
        coal: [82, 74, 114],
        oil: [30, 89, 109],
        sulfur: [222, 174, 28],
        nitrate: [172, 111, 150],
        precious: [194, 124, 18],
        stone: [105, 112, 145],
        clay: [183, 91, 67],
        mana: [145, 73, 187]
    };
    const needs: ResourceRulesApi['needs'] = [
        { id: 'food', label: '食物', description: '主粮、副食、调味与食物保藏。' },
        { id: 'water', label: '用水', description: '饮用、清洁和日常取水。' },
        { id: 'clothing', label: '衣着', description: '衣料、鞋帽、防寒织物与皮革。' },
        { id: 'housing', label: '营建', description: '住房、城防与公共设施的建造和修缮。' },
        { id: 'fuel', label: '燃料', description: '炊事、取暖与窑炉冶炼的燃料。' },
        { id: 'tools', label: '生产工具', description: '农具、畜力、工匠器械和生产用具。' },
        { id: 'transport', label: '运输', description: '驮运、车船与道路运输所需的物资。' },
        { id: 'military', label: '军备', description: '兵器、甲胄、战马及其他军需装备。' },
        { id: 'health', label: '医药', description: '药材、敷料和医疗用具。' },
        { id: 'luxury', label: '奢侈品', description: '饰品、珍玩和非必需的高档消费。' }
    ];
    // 各类家庭相对于同等人口基准的需求倍数。口粮由物种和粮食账本给定，始终保持 1。
    const householdNeeds: ResourceRulesApi['householdNeeds'] = [
        {water:1.08, clothing:.92, housing:.87, fuel:.88, tools:1.18, transport:.78, military:.68, health:.82, luxury:.26},
        {water:.96, clothing:.75, housing:.60, fuel:.76, tools:.91, transport:.53, military:.43, health:.62, luxury:.08},
        {water:1.12, clothing:1.09, housing:1.23, fuel:1.74, tools:2.18, transport:1.26, military:.82, health:1.15, luxury:1.1},
        {water:1.04, clothing:1.55, housing:1.51, fuel:1.21, tools:.92, transport:3.5, military:.88, health:1.44, luxury:3.3},
        {water:1.10, clothing:1.43, housing:1.08, fuel:1.22, tools:1.15, transport:1.84, military:5.60, health:1.61, luxury:.93},
        {water:1.06, clothing:1.38, housing:1.44, fuel:1.23, tools:.52, transport:1.31, military:.75, health:1.86, luxury:2.7},
        {water:1.34, clothing:2.41, housing:3.20, fuel:1.76, tools:.65, transport:2.63, military:1.84, health:2.5, luxury:8.2}
    ];
    const oreNeeds: Record<ResourceKey, ResourceItem['needs']> = {
        salt: { food: 85, health: 15 },
        copper: { tools: 50, military: 30, housing: 10, luxury: 10 },
        tin: { tools: 55, military: 30, housing: 15 },
        iron: { tools: 45, military: 35, housing: 15, transport: 5 },
        coal: { fuel: 90, tools: 10 },
        oil: { fuel: 70, transport: 20, housing: 10 },
        sulfur: { military: 65, health: 20, tools: 15 },
        nitrate: { military: 70, tools: 30 },
        precious: { luxury: 90, tools: 10 },
        stone: { housing: 85, tools: 15 },
        clay: { housing: 65, tools: 35 },
        mana: { fuel: 40, military: 25, health: 20, luxury: 15 }
    };
    const baseYield = 25;
    // 日常可取断面流量的千分之一，流量为 m³/s。产量和地图均采用同一口径。
    const dailyWater = (flow: number) => flow * 86.4;
    function defaults(): ResourceItem[] {
        const items: ResourceItem[] = [];
        // 预设与用户录入共用相同的容许区间和最适区间。额外条件只属于这一条来源。
        const preferred = (id: string, species: string, ...ranges: [string, number, number, number, number][]) => ({
            ...source(id, species),
            environment: ranges.map(([factor, min, idealMin, idealMax, max]) => ({ factor, min, idealMin, idealMax, max }))
        });
        // 作物、林产、采集物直接配置在资源库；动物可共同供应不同产物。
        const band = (factor: string, min: number, idealMin: number, idealMax: number, max: number) =>
            ({ factor, min, idealMin, idealMax, max });
        const plants: Record<string, PlantProfile> = {
            kelp: { temperature: [-2, 23], environment: [band('iceMonths', 0, 0, 4, 10)] },
            herbs: { temperature: [0, 34] },
            reed: { temperature: [-8, 34], environment: [band('inlandWater', 0, 48, 100, 100)] },
            silvergrass: { temperature: [0, 34], environment: [band('growingTemp', 6, 17, 32, 40), band('openness', 4, 34, 100, 100)] },
            bamboo: { temperature: [8, 34], environment: [band('winterTemp', -6, 8, 27, 38), band('moisture', 20, 63, 100, 100)] },
            rice: { temperature: [14, 36], environment: [band('growingTemp', 12, 23, 32, 41), band('frostFree', 3, 7, 12, 12)] },
            wheat: { temperature: [2, 32], environment: [band('growingTemp', 5, 12, 19, 31)] },
            millet: { temperature: [6, 35], environment: [band('growingTemp', 9, 20, 28, 37)] },
            bean: { temperature: [8, 33], environment: [band('growingTemp', 8, 19, 26, 34)] },
            tubers: { temperature: [3, 28], origin: 'single', environment: [band('growingTemp', 5, 12, 20, 30)] },
            cotton: { temperature: [14, 36], origin: 'single', environment: [band('growingTemp', 15, 24, 32, 40), band('drainage', 12, 52, 100, 100), band('moisture', 0, 0, 42, 90)] },
            hemp: { temperature: [5, 33] },
            tea: { temperature: [10, 32], origin: 'single', environment: [band('growingTemp', 9, 17, 25, 34)] },
            fruit: { temperature: [3, 34], environment: [band('winterTemp', -24, -6, 7, 16), band('growingTemp', 6, 13, 24, 32)] },
        };
        // 每千人同一批满额猎获折成 17 份肉和 8 份毛皮。林产以方计，不沿用小件物品的基准量。
        const annualYields: Record<string, number> = { timber: 80, reed: 12, silvergrass: 16, bamboo: 14, meat: 17, hides: 8 };
        // 分级锚点单价：基础水/柴草/土石低价，农粮为 1 基准，原料/矿产/牲畜中高价，茶/珍宝/魔晶高价。
        const anchorValues: Record<string, number> = {
            freshwater: 0.15,
            reed: 0.35,
            silvergrass: 0.35,
            stone: 0.5,
            clay: 0.5,
            timber: 0.7,
            bamboo: 0.7,
            wool: 0.8,
            fruit: 1.2,
            meat: 1.3,
            pig: 1.3,
            goat: 1.3,
            cattle: 2.0,
            hemp: 2.2,
            hides: 2.4,
            coal: 4.2,
            salt: 3.2,
            honey: 3.0,
            cotton: 3.2,
            herbs: 3.2,
            iron: 7.5,
            sulfur: 8.0,
            copper: 9.0,
            nitrate: 9.0,
            oil: 8.5,
            horses: 2.4,
            tin: 10.5,
            windhoof: 6.0,
            tea: 5.8,
            pearls: 6.5,
            mana: 36.0,
            precious: 45.0
        };
        const speciesName = (route: ResourceSource) => human.SPECIES.find((s) => s.id === route.species)!.label;
        const add = (
            id: string,
            label: string | typeof speciesName,
            unit: string,
            description: string,
            color: number[],
            weights: ResourceItem['needs'],
            ...sources: ResourceSource[]
        ) =>
            items.push({
                id,
                label: typeof label === 'string' ? label : label(sources[0]),
                magical: id === 'mana' || id === 'windhoof',
                ...(id === 'mana' && { magicAffinity: 100 }),
                unit,
                description,
                color: [...color],
                needs: { ...weights },
                pricing: 'manual',
                annualYield: annualYields[id] ?? baseYield,
                ...(plants[id] && { plant: plants[id] }),
                ...((id === 'meat' || id === 'hides') && { shared: true as const }),
                ...eraDefaults(sources[0]),
                anchorValue: anchorValues[id] ?? 1,
                yieldRate: 100,
                rarity: 0,
                sources
            });
        for (const { id, label } of minerals) {
            const mineral = (kind: string) => ({ ...source(kind), mineral: id });
            const routes = [mineral(strata.has(id) ? 'stratum' : 'vein')];
            const extra: ResourceSource[] = [];
            if (id === 'salt') extra.push(source('saltern'), source('saltlake'), source('brine'));
            if (canForm('placer', id)) routes.push(mineral('placer'));
            if (canForm('weathered', id)) routes.push(mineral('weathered'));
            add(
                id,
                label,
                '担',
                id === 'salt' ? '用于调味与腌藏，可从岩盐、海水、盐湖和卤水取得。' : label + '的地区采掘与原料供应。',
                oreColor[id],
                oreNeeds[id],
                ...routes,
                ...extra
            );
        }
        add('freshwater', '淡水', '桶', '生活与灌溉用水。', [35, 121, 185], { water: 100 }, source('fresh'));
        add('rice', '水稻', '石', '水田主粮。', [86, 161, 67], { food: 100 },
            preferred('paddy', '', ['irrigation', 2, 38, 100, 100], ['flatness', 20, 72, 100, 100],
                ['drainage', 0, 0, 55, 90]));
        add('wheat', '小麦', '石', '旱作主粮。', [222, 152, 34], { food: 100 },
            preferred('dryland', '', ['water', 2, 30, 100, 100], ['moisture', 0, 0, 52, 100],
                ['drainage', 10, 48, 100, 100]));
        add(
            'millet',
            '粟',
            '石',
            '平原和山地杂粮。',
            [202, 108, 30],
            { food: 100 },
            preferred('dryland', '', ['moisture', 0, 8, 38, 92]),
            preferred('terrace', '', ['drainage', 30, 64, 100, 100])
        );
        add('bean', '大豆', '石', '可榨油或饲用。', [154, 155, 43], { food: 100 },
            preferred('dryland', '', ['water', 10, 55, 100, 100], ['drainage', 15, 53, 100, 100]));
        add(
            'tubers',
            '马铃薯',
            '担',
            '山地及平原的块茎粮食。',
            [153, 77, 111],
            { food: 100 },
            preferred('terrace', '', ['growingTemp', 5, 12, 19, 29]),
            preferred('dryland', '', ['growingTemp', 5, 12, 19, 29], ['drainage', 15, 52, 100, 100])
        );
        add(
            'cotton',
            '棉花',
            '担',
            '纺织用棉纤维。',
            [176, 117, 184],
            { clothing: 80, health: 20 },
            preferred('dryland', '', ['frostFree', 4, 7, 12, 12], ['moisture', 0, 0, 40, 88],
                ['drainage', 18, 55, 100, 100])
        );
        add(
            'hemp',
            '麻',
            '担',
            '纺线、绳索原料。',
            [117, 140, 48],
            { clothing: 45, transport: 35, tools: 20 },
            preferred('dryland', '', ['water', 12, 55, 100, 100], ['growingTemp', 7, 16, 25, 34])
        );
        add(
            'tea',
            '茶树',
            '斤',
            '采摘加工的茶树嫩叶。',
            [27, 129, 98],
            { luxury: 80, food: 20 },
            preferred('terrace', '', ['moisture', 18, 56, 100, 100]),
            preferred('orchard', '', ['moisture', 25, 62, 100, 100], ['drainage', 28, 68, 100, 100])
        );
        add(
            'fruit',
            '温带果树',
            '筐',
            '果园收获或野外采摘。',
            [209, 71, 74],
            { food: 85, luxury: 15 },
            preferred('orchard', '', ['drainage', 12, 54, 100, 100], ['water', 8, 41, 100, 100],
                ['forest', 0, 0, 40, 85]),
            preferred('understory', '', ['forest', 0, 15, 48, 95])
        );
        add('timber', '木材', '方', '按当地林木覆盖和再生力采伐，包含未单列的树种。可供炊暖、营建和制具。',
            [83, 111, 57], { fuel: 80, housing: 50, tools: 15, transport: 10, military: 5 },
            { ...source('wildwood'), chance: 100 });
        add('reed', '芦苇', '捆', '河湖浅滩采割，可作燃料、编席与苫屋。',
            [178, 153, 81], { fuel: 65, housing: 40, tools: 10 }, source('reedbed'));
        add('silvergrass', '芒草', '捆', '开阔地采割的干草，可作柴草和屋顶材料。',
            [142, 152, 66], { fuel: 85, housing: 25 }, source('meadow'));
        add('bamboo', '竹子', '捆', '温暖湿润地区的竹林，供搭建、制具和烧炭。',
            [60, 146, 102], { housing: 65, tools: 50, fuel: 35 }, source('plantation'));
        add(
            'herbs',
            '草药',
            '斤',
            '采集或人工栽培。',
            [33, 164, 126],
            { health: 100 },
            { ...source('understory'), share: 20 },
            { ...source('meadow'), share: 22 },
            { ...source('terrace'), share: 28 }
        );
        add(
            'mushrooms',
            speciesName,
            '筐',
            '林地和洞穴均可采集。',
            [153, 91, 67],
            { food: 90, health: 10 },
            preferred('understory', 'mushroom', ['moisture', 10, 57, 100, 100]),
            source('cavern', 'mushroom')
        );
        add(
            'honey',
            speciesName,
            '群',
            '从野生蜂群采集蜂蜜，供食用、入药或馈赠。',
            [220, 133, 4],
            { food: 60, health: 20, luxury: 20 },
            preferred('understory', 'bee', ['forest', 0, 18, 48, 90]),
            preferred('meadow', 'bee', ['frostFree', 1, 6, 12, 12])
        );
        add(
            'cattle',
            speciesName,
            '头',
            '牛可耕作、牵车，牛肉和牛奶供食用，牛皮可制衣和制甲。',
            [161, 75, 39],
            { tools: 55, transport: 35, food: 100, clothing: 55, military: 25 },
            source('grassland', 'cattle'),
            source('pen', 'cattle')
        );
        const game = () => [
            source('woodhunt'), source('steppe'), source('alpine'),
            source('woodhunt', 'deer'), source('steppe', 'deer'), source('alpine', 'deer'),
            source('woodhunt', 'boar'), source('alpine', 'boar'),
            source('steppe', 'hare'), source('alpine', 'hare')
        ];
        add('meat', '肉', '担', '狩猎所得的食用部分，与毛皮来自同一批猎物。',
            [172, 77, 64], { food: 100 }, ...game());
        add('hides', '毛皮', '张', '狩猎所得的皮毛，可制衣、制具和皮甲。',
            [134, 87, 56], { clothing: 85, tools: 10, military: 20 }, ...game());
        add(
            'pig',
            speciesName,
            '头',
            '林间放养或河谷圈养，猪肉供食用，猪皮可制鞋。',
            [195, 61, 85],
            { food: 100, clothing: 30 },
            source('woodland', 'pig'),
            source('pen', 'pig')
        );
        add(
            'goat',
            speciesName,
            '只',
            '山地与半干旱丘陵放牧，羊奶和羊肉供食用，羊皮可制衣。',
            [55, 148, 196],
            { food: 100, clothing: 45 },
            { ...source('highland', 'goat'), forage: 18, winter: 12, water: 16 },
            { ...source('grassland', 'goat'), forage: 16, winter: 10, water: 16, open: 4, share: 48 }
        );
        add(
            'wool',
            speciesName,
            '只',
            '羊毛可纺织衣物或制作毡帐，羊肉可供食用。',
            [133, 103, 175],
            { clothing: 90, housing: 10, food: 60 },
            source('grassland', 'sheep'),
            source('highland', 'sheep')
        );
        add(
            'horses',
            speciesName,
            '匹',
            '骑乘或运输用的役畜。',
            [151, 55, 92],
            { transport: 50, military: 40, tools: 10 },
            source('grassland', 'horse'),
            source('pen', 'horse')
        );
        add(
            'windhoof',
            speciesName,
            '匹',
            '在开阔草场放牧，可用于驮运与骑乘。',
            [101, 85, 154],
            { transport: 75, military: 35 },
            source('grassland', 'windhoof')
        );
        add(
            'riverfish',
            speciesName,
            '筐',
            '从河流与湖泊中捕捞，供食用。',
            [41, 104, 158],
            { food: 100 },
            source('inland', 'riverfish')
        );
        add(
            'seafish',
            speciesName,
            '筐',
            '在沿岸渔场或海底捕捞，供食用。',
            [49, 74, 162],
            { food: 100 },
            source('shore', 'seafish'),
            source('seafloor', 'seafish')
        );
        add(
            'pearls',
            speciesName,
            '只',
            '从浅海或海床采捕珍珠贝，取珍珠制作饰品。',
            [186, 82, 154],
            { luxury: 100 },
            source('shore', 'pearl'),
            source('seafloor', 'pearl')
        );
        add('kelp', '海带', '担', '海床藻类。', [21, 132, 136], { food: 85, health: 15 }, source('kelpbed'));
        return items;
    }
    function fields(value: unknown, keys: string[]): Record<string, unknown> {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('无效的资源条目');
        if (Object.keys(value).some((k) => !keys.includes(k))) throw Error('资源中含有未知配置项');
        return value as Record<string, unknown>;
    }
    function text(value: unknown, name: string, max: number, required = true) {
        if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
            throw Error(name + '需要 ' + (required ? 1 : 0) + '～' + max + ' 个字符');
        return value.trim();
    }
    function identifier(value: unknown) {
        if (
            typeof value !== 'string' ||
            !/^[a-zA-Z0-9_.:-]{1,100}$/.test(value) ||
            Object.hasOwn(Object.prototype, value) ||
            value === 'prototype'
        )
            throw Error('无效的资源或物种编号');
        return value;
    }
    function int(value: unknown, name: string, max = 100) {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max)
            throw Error(name + '应为 0～' + max + ' 的整数');
        return value;
    }
    function positive(value: unknown, name: string) {
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw Error(name + '应为正数');
        return value;
    }
    function price(raw: unknown) {
        const n = positive(raw, '物品单价');
        if (n < 0.0001 || n > 1_000_000 || Math.round(n * 10_000) / 10_000 !== n)
            throw Error('物品单价应为 0.0001～1000000，最多保留 4 位小数');
        return n;
    }
    // output 为实际指数，已包含出产率、产地条件与开发份额。
    const annual: ResourceRulesApi['annual'] = (item, output, population) =>
        (output / 100) * item.annualYield * (population / 1000);
    // 矿业按矿床结算，同一商品的其他来源才按地区人口估产。
    function nonMining(item: ResourceItem): ResourceItem | undefined {
        const sources = item.sources.filter((s) => template(s.template).method !== 'mine');
        if (!sources.length) return;
        return sources.length === item.sources.length ? item : { ...item, sources };
    }
    // 历史汇总只合并同物品、同单位的实物。采收比率、恢复量和矿脉的耗尽判断仍归各自来源。
    function combineStocks(renewable?: ResourceStockTable, mineral?: ResourceStockTable): ResourceStockTable {
        const all = { ...renewable, ...mineral };
        if (!renewable || !mineral) return all;
        for (const [id, deposit] of Object.entries(mineral)) {
            const wild = renewable[id];
            if (!wild || wild === deposit) continue;
            const sum = (field: 'initial' | 'remaining' | 'quantity') =>
                wild[field].map((v, i) => v + deposit[field][i]);
            all[id] = { ...wild, initial: sum('initial'), remaining: sum('remaining'), quantity: sum('quantity'),
                mineralRemaining: deposit.remaining };
        }
        return all;
    }
    // 矿权、口粮沿用各自的数量口径，以原每千人 25 单位的基准量折算增减。
    const productionScale = (item: ResourceItem) => (item.yieldRate / 100) * (item.annualYield / baseYield);
    function value(quantity: number, anchorValue: number) {
        if (!Number.isFinite(quantity)) throw Error('物品数量应为有限数值');
        const total = quantity * positive(anchorValue, '物品单价');
        if (!Number.isFinite(total)) throw Error('物品总值超出范围');
        if (Math.abs(total) >= Number.MAX_SAFE_INTEGER / 1_000_000) return total;
        return Math.round(total * 1_000_000) / 1_000_000;
    }
    // 运输物资仍可参与需求分配。运力和应急替代不计入常规商品价值。
    const utility: Record<ResourceNeed, number> = {
        food: 10, water: 10, clothing: 15, housing: 15, fuel: 20,
        tools: 25, transport: 0, military: 30, health: 30, luxury: 35
    };
    function utilityPoints(item: Pick<ResourceItem, 'needs' | 'emergency'>, affinity = 0) {
        // 亲合度是非消耗属性。同等强度下的估值权重高于奢侈品，只有世界启用魔法时才计入。
        let benefit = 50 * Math.sqrt(affinity / 100);
        for (const { id } of needs) {
            const weight = item.needs[id];
            if (weight && !item.emergency?.[id]) benefit += utility[id] * Math.sqrt(weight / 100);
        }
        // 多用途共享一份实物，新增用途的溢价逐步递减。常规产量的满权重主粮仍为 1。
        return 90 + (110 * benefit) / (100 + benefit);
    }
    function magicQuote(item: ResourceItem) {
        const quote = item.anchorValue * utilityPoints(item, item.magicAffinity) / utilityPoints(item);
        return Math.min(1_000_000, Math.round(quote * 10_000) / 10_000);
    }
    const estimate: ResourceRulesApi['estimate'] = (item) => {
        const points = utilityPoints(item);
        // 各项分母加基准量的 10%，避免零产出、全稀有时出现无穷大。
        const production = 27.5 / (positive(item.annualYield, '每千人基准年产') + 2.5);
        const rate = 110 / (int(item.yieldRate, '出产率', 500) + 10);
        const scarcity = 110 / (110 - int(item.rarity, '稀有度'));
        const quote = (points / 100) * Math.sqrt(production * rate * scarcity);
        return Math.max(0.0001, Math.round(quote * 10_000) / 10_000);
    };
    function choice(value: unknown, options: ResourceOption[], name: string) {
        if (typeof value !== 'string' || !options.some((option) => option.id === value)) throw Error('无效的' + name);
        return value;
    }
    function validateEnvironment(raw: unknown, naturalOnly = false): ResourcePreference[] {
        if (!Array.isArray(raw)) throw Error('环境条件必须是列表');
        const seen = new Set<string>();
        return raw.map((entry) => {
            const row = fields(entry, ['factor', 'min', 'idealMin', 'idealMax', 'max']);
            const option = environment.find((x) => x.id === row['factor']);
            if (!option) throw Error('未知环境因子');
            const { id, label, min: lower, max: upper } = option;
            if (naturalOnly && (id === 'water' || id === 'irrigation')) throw Error('天然适生条件不含生产灌溉');
            if (seen.has(id)) throw Error(label + '的环境条件重复');
            seen.add(id);
            const [min, idealMin, idealMax, max] = ['min', 'idealMin', 'idealMax', 'max'].map((key) => {
                const n = row[key];
                if (typeof n !== 'number' || !Number.isFinite(n) || n < lower || n > upper)
                    throw Error(label + '应在 ' + lower + '～' + upper + option.unit + ' 之间');
                return n;
            });
            if (min >= max || min > idealMin || idealMin > idealMax || idealMax > max)
                throw Error(label + '的偏好区间需在容许范围内，且下限应小于上限');
            return { factor: id, min, idealMin, idealMax, max };
        });
    }
    function readSource(raw: unknown): ResourceSource {
        const v = fields(raw, [
            'template',
            'chance',
            'share',
            'habitats',
            'environment',
            'mineral',
            'rock',
            'minDepth',
            'maxDepth',
            'depth',
            'species',
            'forage',
            'winter',
            'water',
            'open',
            'pen'
        ]);
        const id = choice(v['template'], templates, '二级产地');
        const method = template(id).method;
        const general = v['species'] === '' && direct(id);
        const species = method === 'mine' || method === 'water' || general ? '' : identifier(v['species']);
        const s = source(id, species);
        // 不接受与本出产方式无关的参数，避免切换方式后残留隐形限制。
        if (Object.keys(v).some((k) => k !== 'habitats' && !(k === 'environment' && (species || general)) && !Object.hasOwn(s, k)))
            throw Error('存在与出产方式不符的条件');
        if (v['environment'] !== undefined) {
            const constraints = validateEnvironment(v['environment']);
            if (constraints.length) s.environment = constraints;
        }
        s.chance = int(v['chance'], '出现率');
        s.share = int(v['share'], '开发份额');
        if (v['habitats'] !== undefined) {
            const sites = v['habitats'];
            if (!Array.isArray(sites) || new Set(sites).size !== sites.length) throw Error('生境必须是无重复的列表');
            if (sites.length) s.habitats = sites.map((site: unknown) => choice(site, habitats, '生境'));
        }
        if (method === 'mine') {
            if (v['rock'] !== undefined && v['rock'] !== '') s.rock = choice(v['rock'], rocks, '岩性');
            if (v['mineral'] !== undefined && v['mineral'] !== '')
                s.mineral = choice(v['mineral'], mineralsFor(id), '矿种与矿床成因组合');
            if (v['depth'] !== undefined) s.depth = int(v['depth'], '可开采深度', 3);
            s.minDepth = v['minDepth'] === undefined ? 0 : int(v['minDepth'], '矿床最浅埋深', 3);
            s.maxDepth = v['maxDepth'] === undefined ? 3 : int(v['maxDepth'], '矿床最深埋深', 3);
            if (s.minDepth > s.maxDepth) throw Error('矿床埋深下限不能大于上限');
        }
        if (method === 'herd') {
            for (const key of ['forage', 'winter', 'water', 'open'] as const)
                if (v[key] !== undefined) s[key] = int(v[key], '畜牧最低条件');
            if (v['pen'] !== undefined) {
                if (typeof v['pen'] !== 'boolean') throw Error('请明确是否有圈舍');
                s.pen = v['pen'];
            }
        }
        return s;
    }
    function validate(value: unknown, context: ResourcePriceContext = 'draft'): ResourceItem {
        const v = fields(value, [
            'id',
            'label',
            'magical',
            'shared',
            'plant',
            'unit',
            'color',
            'description',
            'sources',
            'needs',
            'emergency',
            'pricing',
            'annualYield',
            'anchorValue',
            'yieldRate',
            'stockDensity',
            'regenRate',
            'eraRates',
            'magicAffinity',
            'rarity'
        ]);
        const magical = v['magical'];
        if (typeof magical !== 'boolean') throw Error('请指定资源是否为魔法造物');
        const weights = v['needs'];
        if (!weights || typeof weights !== 'object' || Array.isArray(weights) || !Object.keys(weights).length)
            throw Error('每种资源至少需要一项用途');
        const valid = fields(
            weights,
            needs.map((n) => n.id)
        );
        const allocations: ResourceItem['needs'] = {};
        for (const { id, label } of needs) {
            if (!Object.hasOwn(valid, id)) continue;
            const weight = valid[id];
            if (typeof weight !== 'number' || !Number.isInteger(weight) || weight < 1 || weight > 100)
                throw Error(label + '用途权重应为 1～100 的整数');
            allocations[id] = weight;
        }
        const emergency: ResourceItem['needs'] = {};
        if (v['emergency'] !== undefined) {
            const limits = fields(v['emergency'], Object.keys(allocations));
            for (const { id, label } of needs) {
                if (!Object.hasOwn(limits, id)) continue;
                const limit = limits[id];
                if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100)
                    throw Error(label + '应急上限应为 1～100 的整数');
                emergency[id] = limit;
            }
            if (Object.keys(emergency).length === Object.keys(allocations).length)
                throw Error('每种资源至少需要一项常规用途');
        }
        const colors = v['color'],
            raw = v['sources'];
        if (!Array.isArray(colors) || colors.length !== 3) throw Error('请指定三色通道');
        if (!Array.isArray(raw) || !raw.length || raw.length > 64) throw Error('每种物品请设置 1～64 条出产方式');
        const seen = new Set<string>();
        const sources = raw.map((value: unknown, i: number) => {
            const s = readSource(value);
            const key = sourceKey(s);
            if (seen.has(key)) throw Error('第 ' + (i + 1) + ' 条来源重复，请调整产地或来源对象');
            seen.add(key);
            return s;
        });
        const shared = v['shared'];
        if (shared !== undefined && typeof shared !== 'boolean') throw Error('请指定是否为共用资源');
        const biological = sources[0].species !== undefined;
        if (sources.some((s) => (s.species !== undefined) !== biological))
            throw Error('物种来源不能与矿产或水文来源混用');
        if (shared && !biological) throw Error('只有生物资源能设置物种共用');
        if (!shared && biological && sources.some((s) => s.species !== sources[0].species ||
            (s.species === '' && template(s.template).method === 'hunt')))
            throw Error('请先设为共用资源，再添加狩猎来源或其他物种');
        const pricing = v['pricing'];
        if (pricing !== 'auto' && pricing !== 'manual') throw Error('请选择自动估价或手动定价');
        const item: ResourceItem = {
            id: identifier(v['id']),
            ...(shared && { shared: true as const }),
            magical,
            needs: allocations,
            ...(Object.keys(emergency).length && { emergency }),
            label: text(v['label'], '物品名称', 100),
            unit: text(v['unit'], '计量单位', 12),
            description: text(v['description'], '物品简介', 500, false),
            color: colors.map((c: unknown) => int(c, '颜色分量', 255)),
            pricing,
            annualYield: positive(v['annualYield'], '每千人基准年产'),
            anchorValue: price(v['anchorValue']),
            yieldRate: int(v['yieldRate'], '出产率', 500),
            ...(v['eraRates'] !== undefined && eraSettings(fields(v['eraRates'], eras.map(({ stage }) => String(stage))))),
            rarity: int(v['rarity'], '稀有度'),
            sources
        };
        if (v['stockDensity'] !== undefined || v['regenRate'] !== undefined) {
            if (!stockDefaults(sources)) throw Error('储量密度和年恢复率只适用于采伐、采集、狩猎、捕捞或畜牧来源');
            if (v['stockDensity'] !== undefined) item.stockDensity = positive(v['stockDensity'], '储量密度');
            const rate = v['regenRate'];
            if (rate !== undefined) {
                if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100)
                    throw Error('年恢复率应为 0～100 的百分比');
                item.regenRate = rate;
            }
        }
        if (v['plant'] !== undefined) {
            if (!sources.some(s => s.species === '' && template(s.template).method !== 'hunt'))
                throw Error('植物条件只适用于直接种植、采集或采伐的资源');
            const raw = fields(v['plant'], ['origin', 'temperature', 'environment']);
            const plant: PlantProfile = {};
            const origin = raw['origin'];
            if (origin !== undefined) {
                if (origin !== 'single' && origin !== 'multiple') throw Error('植物起源方式无效');
                plant.origin = origin;
            }
            const temp = raw['temperature'];
            if (temp !== undefined) {
                if (!Array.isArray(temp) || temp.length !== 2 ||
                    !temp.every(x => Number.isFinite(x) && x >= -80 && x <= 80) || temp[0] > temp[1])
                    throw Error('植物适温应为 -80～80°C，最低适温不得高于最高适温');
                plant.temperature = [temp[0], temp[1]];
            }
            if (raw['environment'] !== undefined) plant.environment = validateEnvironment(raw['environment'], true);
            item.plant = plant;
        }
        if (v['magicAffinity'] !== undefined) item.magicAffinity = int(v['magicAffinity'], '魔法亲合度');
        if (pricing === 'auto' && context !== 'snapshot') item.anchorValue = estimate(item);
        return item;
    }
    function validateAll(value: unknown, context: ResourcePriceContext = 'draft'): ResourceItem[] {
        if (!Array.isArray(value)) throw Error('资源库必须是列表');
        const seen = new Set<string>();
        const bound = new Map<string, ResourceItem>();
        const harvests = new Map<string, ResourceSource>();
        return value.map((x: unknown) => {
            const item = validate(x, context);
            for (const s of item.sources) {
                if (s.species === undefined) continue;
                if (s.species) {
                    const prior = bound.get(s.species);
                    if (prior && prior !== item && (!prior.shared || !item.shared))
                        throw Error('同一物种产出多种物品时，请将这些物品设为共用资源：' + item.label);
                    bound.set(s.species, item);
                }
                if (!item.shared) continue;
                const key = sourceKey(s);
                const other = harvests.get(key);
                if (other && JSON.stringify({ ...other, habitats: undefined }) !== JSON.stringify({ ...s, habitats: undefined }))
                    throw Error('同一采收来源的开发条件不一致：' + item.label + ' · ' + template(s.template).label);
                harvests.set(key, s);
            }
            if (seen.has(item.id)) throw Error('资源编号重复：' + item.id);
            seen.add(item.id);
            return item;
        });
    }
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    const round = (v: number) => Math.round(v * 10) / 10;
    function months(mask: number) {
        let n = 0;
        for (let v = mask & 4095; v; v &= v - 1) n++;
        return n / 12;
    }
    function roll(key: string) {
        let hash = 2166136261;
        for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
        return (hash >>> 0) / 4294967296;
    }
    // 同物品的各来源共用产区抽样。编号、地区放在中间，避免只差尾数的物品或相邻地区抽到近似值。
    function excluded(item: ResourceItem, c: Pick<ResourceContext, 'seed' | 'region' | 'layer'>) {
        if (!item.rarity) return false;
        if (item.rarity === 100) return true;
        return roll([c.seed, 'item', item.id, c.region, c.layer ?? 'surface'].join('|')) < item.rarity / 100;
    }
    // 同一地区、物种/矿种、产地共用抽样，物品改名、增删与排序都不影响其他来源。
    function occurs(s: ResourceSource, c: Pick<ResourceContext, 'seed' | 'region' | 'layer'>) {
        if (s.chance === 100) return true;
        if (!s.chance) return false;
        const key = [c.seed, c.layer ?? 'surface', c.region, s.template, s.species, s.mineral, s.rock].join('|');
        return roll(key) < s.chance / 100;
    }
    // 先定位原生地，再沿区块网络推到各地的最早到达年。物种的传播与是否采收、开发多少无关。
    // 植物与动物共享扩散算法。植物的生境来自产地，编号与用户物种隔离。
    function plantProfile(item: ResourceItem): ResourceSpecies | undefined {
        if (!item.plant) return;
        const sites = new Set<string>();
        for (const s of item.sources) if (s.species === '')
            for (const site of s.habitats ?? template(s.template).habitats) sites.add(site);
        return { ...item.plant, id: '@plant:' + item.id, habitats: [...sites], intelligent: false,
            resourceEnabled: true, uses: [] };
    }
    // 未配置物种库时，不同调用方会传入各自的空数组。统一引用以复用全图扩散结果。
    const noSpecies: readonly ResourceSpecies[] = [];
    const biogeography = new WeakMap<GeoRegionSummary, {
        items: readonly ResourceItem[] | undefined;
        graph: ResourceRegions;
        species: readonly ResourceSpecies[];
        seed: number;
        isolation: BiogeographyIsolationEdges;
        arrivals: Map<string, Float64Array>;
    }>();
    function arrivalYears(geo: GeoWorldData, graph: ResourceRegions, species: readonly ResourceSpecies[], items?: readonly ResourceItem[]) {
        if (!species.length) species = noSpecies;
        const { identity: { seed }, isolation } = geo;
        const summary = geo.regionSummary!;
        const cached = biogeography.get(summary);
        if (cached?.graph === graph && cached.species === species && cached.items === items && cached.seed === seed &&
            cached.isolation === isolation) return cached.arrivals;
        const arrivals = new Map<string, Float64Array>();
        const single = species.filter((s) => !s.intelligent && s.origin === 'single');
        if (items) for (const item of items) if (item.plant?.origin === 'single') single.push(plantProfile(item)!);
        const n = summary.regionCount + 1;
        if (single.length) {
            // 只调整已有跨海边的通行时间。浅陆架可能连通，深水屏障则推迟陆生物种的定殖。
            const passages = new Map<number, Map<number, number>>();
            if (isolation) for (let i = 0; i < isolation.fromLandmass.length; i++) {
                const a = isolation.fromLandmass[i], b = isolation.toLandmass[i];
                const costs = passages.get(a) ?? new Map<number, number>();
                costs.set(b, 180 * (1 - isolation.landBridgePotential[i]) + isolation.isolationCost[i]);
                passages.set(a, costs);
            }
            const fits = single.map(() => new Float32Array(n));
            for (let region = 1; region < n; region++) {
                const { suitability } = regionalRules({ summary, seed, region, species });
                for (let i = 0; i < single.length; i++) fits[i][region] = suitability(single[i]);
            }
            for (let i = 0; i < single.length; i++) {
                const id = single[i].id, fit = fits[i];
                const marine = single[i].habitats.some(site => site === 'coast' || site === 'seabed');
                const years = new Float64Array(n).fill(Infinity);
                arrivals.set(id, years);
                // 按适生度加权抽一个起点。随机键只依赖种子、物种 ID 和地区，重命名和资源排序都不改变。
                let best = Infinity, home = 0;
                for (let r = 1; r < n; r++) {
                    if (!(fit[r] > 0)) continue;
                    const draw = roll([seed, id, r, 'species-home'].join('|'));
                    const score = -Math.log1p(-draw) / (fit[r] ** 3);
                    if (score < best) { best = score; home = r; }
                }
                if (!home) continue;
                years[home] = 0;
                const native = graph.newW[home] > 0.5;
                const heap = new graph.Heap(128);
                heap.push(home, 0);
                while (heap.n) {
                    const r = heap.pop(), start = heap.top;
                    if (start !== years[r]) continue;
                    for (let j = graph.off[r]; j < graph.off[r + 1]; j++) {
                        const to = graph.nbr[j];
                        if (years[to] <= start || !(fit[to] > 0)) continue;
                        const edge = graph.edges[graph.eid[j]];
                        if (native && (graph.newW[to] <= 0.5 || summary.landmassId[to] !== summary.landmassId[home])) continue;
                        // 沿适生带逐段建立种群；地势崎岖、跨生态大屏障（沙漠/冰原/高山）、跨海和低适生度增加传播时间。
                        const distance = Math.max(1, edge.km);
                        const bioCross = !edge.sea && summary.bioregionId && summary.bioregionId[r] !== summary.bioregionId[to];
                        const barrierYears = bioCross ? 260 + distance * 1.4 : 0;
                        const yearsToSettle = 12 + barrierYears + distance * (1 + (edge.rough ?? 0)) / (0.18 + 2.1 * fit[to]);
                        const earliest = graph.newW[to] > 0.5 && !native ? 4450 : 0;
                        let passage = edge.sea ? 180 : 0;
                        if (edge.sea && !marine && passages.size) {
                            const a = summary.landmassId[r], b = summary.landmassId[to];
                            passage = passages.get(Math.min(a, b))?.get(Math.max(a, b)) ?? passage;
                        }
                        const arrival = Math.ceil(Math.max(earliest, start) + yearsToSettle + passage);
                        if (arrival >= years[to]) continue;
                        years[to] = arrival;
                        heap.push(to, arrival);
                    }
                }
            }
        }
        biogeography.set(summary, { graph, species, items, seed, isolation, arrivals });
        return arrivals;
    }
    function timing(geo: GeoWorldData, species: readonly ResourceSpecies[], r: number, period?: ResourcePeriod, items?: readonly ResourceItem[]): ResourceTiming {
        const year = period?.year ?? geo.identity.endYear;
        const summary = geo.regionSummary, graph = period?.R, stages = period?.D?.Y;
        let stage = period?.stages?.[r];
        if (stage === undefined && stages && summary) {
            stage = 0;
            while (stage < 8 && stages[(stage + 1) * (summary.regionCount + 1) + r] <= year) stage++;
        }
        const arrivals = graph && summary ? arrivalYears(geo, graph, species, items) : undefined;
        type Economy = { resourceStocks?: ResourceStockTable; land?: ResourceLand; water?: GeoWaterState };
        const history = period as { Pol?: { human?: { economy?: Economy } } } | undefined;
        const economy = history?.Pol?.human?.economy;
        const stocks = period?.stocks ?? economy?.resourceStocks;
        const land = period?.land ?? economy?.land, water = period?.water ?? economy?.water;
        return { year, stage: stage ?? G.Geology.maxStage(year), ...(arrivals && { arrivals }),
            ...(stocks && { stocks }), ...(land && { land }), ...(water && { water }) };
    }
    function absent(c: ResourceContext, species: ResourceSpecies) {
        return species.origin === 'single' && c.arrivals !== undefined &&
            (c.arrivals.get(species.id)?.[c.region] ?? Infinity) > (c.year ?? 0);
    }
    function empty(reason: string): ResourceYield {
        return { potential: 0, output: 0, reason };
    }
    function yieldOf(s: ResourceSource, value: number, reason = '', accessible = value): ResourceYield {
        const potential = unit(value) * 100;
        const output = Math.min(potential / 100, unit(accessible)) * s.share;
        return {
            potential,
            output,
            reason: !potential ? reason || '当地无适宜产地' : !s.share ? '未分配开发份额' : reason
        };
    }

    // 仅对已建立区块的同一份矿床表建一次反向索引，无需逐物品扫描世界。
    const byTable = new WeakMap<MineralDepositTable, Map<number, number[]>>();
    function localDeposits(d: MineralDepositTable, r: number) {
        let map = byTable.get(d);
        if (!map) {
            map = new Map<number, number[]>();
            for (let i = 0; i < d.count; i++) {
                const id = d.regionId[i];
                if (!id) continue;
                const list = map.get(id);
                if (list) list.push(i);
                else map.set(id, [i]);
            }
            byTable.set(d, map);
        }
        return map.get(r) ?? [];
    }

    function hostMatches(s: ResourceSource, summary: ResourceRegionSummary, region: number) {
        return !s.rock || +s.rock === summary.dominantRock[region] || +s.rock === summary.secondaryRock[region];
    }
    function depositMatches(s: ResourceSource, d: MineralDepositTable, i: number) {
        if (d.depthClass[i] < (s.minDepth ?? 0) || d.depthClass[i] > (s.maxDepth ?? 3)) return false;
        const key = G.Geology.resources[d.resource[i]];
        if (!matchesMineral(s, key)) return false;
        if (key === 'mana' && d.materialKind[i] !== 4) return false;
        const type =
            d.origin[i] === 1 ? 'placer' : d.origin[i] === 2 ? 'weathered' : strata.has(key) ? 'stratum' : 'vein';
        return s.template === type;
    }

    // 地区读数与实际开采使用同一套成因、母岩和生境判定。这里仅分配矿权，
    // 可采技术、品位、储量、劳力与运输由历史经济按当年数据核算。
    function miningPlan(
        geo: GeoWorldData,
        items: readonly ResourceItem[],
        purpose: MiningPurpose = 'extraction',
        era?: number
    ): ResourceMiningPlan {
        const { deposits: d, regionSummary: summary } = geo;
        const survey = purpose === 'survey', prospect = purpose === 'prospect';
        const enabled = new Uint8Array(minerals.length);
        const shares = new Float64Array(d.count);
        const products: ResourceMiningPlan['products'] = new Array(d.count);
        const routes = minerals.map(() => [] as { item: ResourceItem; source: ResourceSource }[]);
        for (const item of items)
            for (const source of item.sources) {
                if ((!survey && !source.share) || !source.chance || template(source.template).method !== 'mine') continue;
                for (let j = 0; j < minerals.length; j++) {
                    if (!matchesMineral(source, minerals[j].id)) continue;
                    routes[j].push({ item, source });
                    enabled[j] = 1;
                }
            }
        for (let i = 0; i < d.count; i++) {
            const region = d.regionId[i];
            const local: ResourceContext | undefined = !prospect && summary && region && region <= summary.regionCount
                ? { summary, region, species: [], seed: geo.identity.seed }
                : undefined;
            if (purpose === 'extraction' && !local) continue;
            // 无人地带按露头格独立抽样，负编号不会与经济地区冲突。勘查可见不代表有劳力开采。
            const c = local ?? { seed: geo.identity.seed, region: -1 - d.headCell[i] };
            let active: Record<string, boolean> | undefined;
            let claimed = 0;
            for (const { item, source: s } of routes[d.resource[i]]) {
                if (
                    (!survey && d.depthClass[i] > (s.depth ?? 3)) ||
                    !depositMatches(s, d, i) ||
                    (local ? !hostMatches(s, local.summary, region) : s.rock && +s.rock !== (geo.surface.rockDisplay[d.headCell[i]] & 15)) ||
                    (!prospect && (!occurs(s, c) || excluded(item, c)))
                )
                    continue;
                if (s.habitats?.length && !prospect) {
                    if (!local) continue;
                    const allowed = (active ??= regionalRules(local).active);
                    if (!s.habitats.some((h) => allowed[h])) continue;
                }
                // 先按原开发份额分摊有限矿石，再折算各自的产品量。增产不会挤占另一物品的矿权。
                claimed += s.share;
                // 首次选址尚未划区，只按露头条件和期望开发量估计。区块形成后只用该区唯一一次抽样结果。
                const chance = prospect ? s.chance / 100 * (1 - item.rarity / 100) : 1;
                const share = survey ? 0 : s.share * productionScale(item) * eraScale(item, era) * chance;
                // 停产或未开发不抹去已经形成的矿床。
                if (!survey && !share) continue;
                (products[i] ??= []).push({ id: item.id, share, claim: s.share });
                shares[i] += share;
            }
            shares[i] /= Math.max(100, claimed);
        }
        return { enabled, shares, products };
    }

    // 技术起源、城镇选址和矿业使用同一套矿权。早期只能查询潜力，不能预支未来产量。
    function surfaceMineShare(geo: GeoWorldData, items: readonly ResourceItem[], reserved?: Float64Array): SurfaceMineShare {
        const byEra = new Map<number, Float64Array>();
        return (deposit, stage) => {
            const era = Math.max(eras[0].stage, stage);
            let shares = byEra.get(era);
            if (!shares) {
                shares = miningPlan(geo, items, 'extraction', era).shares;
                byEra.set(era, shares);
            }
            return shares[deposit] * (1 - (reserved?.[deposit] ?? 0));
        };
    }

    // 同一矿床的多条途径先合并，再按各产品的产率分摊已开发部分。
    // 地表、地下与陆架矿区都只在此后乘一次各自的矿权份额。
    function mineRates(plan: ResourceMiningPlan, i: number): Map<string, number> {
        let total = 0;
        const rates = new Map<string, number>();
        for (const { id, share } of plan.products[i] ?? []) {
            total += share;
            rates.set(id, (rates.get(id) ?? 0) + share);
        }
        if (total) for (const [id, share] of rates) rates.set(id, plan.shares[i] * share / total);
        return rates;
    }
    // 每个矿点至多动员 2500 名居民的 2% 从事专职采矿。
    const mineWorkforce = 2500;
    const mineCapacity = (people = mineWorkforce) => baseYield * Math.min(mineWorkforce, Math.max(0, people)) * 0.02;
    function mine(s: ResourceSource, c: ResourceContext): ResourceYield {
        const { summary: g, region: r, deposits: d, stage = 8 } = c;
        if (!hostMatches(s, g, r)) return empty('母岩不符');
        if (!d) return empty('未勘查矿床');
        let potential = 0,
            available = 0,
            reason = '';
        for (const i of localDeposits(d, r)) {
            const key = G.Geology.resources[d.resource[i]];
            if (!depositMatches(s, d, i)) continue;
            const grade = (d.grade[i] / 255) * Math.sqrt(d.reserveClass[i] / 5);
            potential += grade;
            if (d.depthClass[i] > (s.depth ?? 3)) reason = '超出开采深度';
            else if (stage < G.Geology.firstUse[key] || (d.depthClass[i] >= 2 && stage < 8)) reason = '开采技术不足';
            else available += grade * (1 - (0.45 * d.extractionRisk[i]) / 255);
        }
        return yieldOf(s, potential, available ? '' : reason || '无相符矿床', available);
    }

    function validRegion({ region, summary }: ResourceContext) {
        return Number.isInteger(region) && region > 0 && region <= summary.regionCount;
    }
    // 近水最多省下三分之一往返工时。
    const collectionCost = (access: number) => 1 - access / 3;
    // 生长季有效雨月与盈亏强度各占一半。需水估算和产地条件沿用同一常年值。
    function seasonMoisture(g: ResourceRegionSummary, r: number, growth = months(g.growingSeasonMask[r]),
        overlap = months(g.growingSeasonMask[r] & g.wetSeasonMask[r])): number {
        if (!growth) return 0;
        const balance = g.seasonalWaterBalance?.[r];
        const rainShare = overlap / growth;
        return balance === undefined ? rainShare : 0.5 * (rainShare + unit(0.65 + balance / (1200 * growth)));
    }
    // 每名居民的耕作能力以 0.3 公顷为尺度。当地技术控制能开发的面积和坡地上限。
    const farmLabor = (stage: number) => 0.15 + 0.85 * unit(stage / 6);
    function farmArea(g: GeoRegionSummary, r: number, areaKm2: number, people: number, stage: number): number {
        const development = unit(stage / 6);
        const flat = g.arableSlopeShare[r];
        const arable = flat + 0.15 * (1 - flat) * development;
        return Math.min(arable * areaKm2, people * 0.003 * farmLabor(stage));
    }
    // 专题图按区块批量读取，气候和水文只需展开一次。
    function regionalRules(c: ResourceContext, cultivation = 1) {
        const { summary: g, region: r, layer = 'surface' } = c;
        const surface = layer === 'surface';
        const forest = g.primevalForest[r],
            grass = g.pasturePotential[r],
            flat = g.arableSlopeShare[r];
        const irrigation = g.irrigationRel[r],
            flood = g.floodplainShare[r],
            river = months(g.riverWetMask[r]);
        const water = Math.max(irrigation, river, g.gwWellAccess[r], unit(1 - g.waterSpacingKm[r] / 70));
        const coast = g.marineFishPotential[r] > 0 || g.portCount[r] > 0;
        const saline = g.dominantRock[r] === 7 || g.secondaryRock[r] === 7 || g.saltConcentration[r] > 0;
        const iceFree = 1 - months(g.iceMonthMask[r]),
            fish = g.marineFishPotential[r] * iceFree;
        const growth = months(g.growingSeasonMask[r]),
            wet = months(g.wetSeasonMask[r]);
        const overlap = months(g.growingSeasonMask[r] & g.wetSeasonMask[r]);
        const growingMonths = Math.round(growth * 12);
        const moisture = seasonMoisture(g, r, growth, overlap);
        const drainage = unit(0.68 + 0.32 * (1 - flat) - 0.85 * flood);
        const fieldWater = Math.max(irrigation, moisture);
        const lakeShore = !!((g.riverAuxMask?.[r] ?? 0) & 128);
        const inland = Math.max(river, lakeShore ? irrigation : unit(flood * 3) * irrigation);
        const climate: Record<string, number | undefined> = {
            growingTemp: growingMonths ? g.growingTemp?.[r] ?? 5 + g.gddBase5[r] / (365.2425 * growth) : undefined,
            winterTemp: g.coldestMonthT[r],
            frostFree: g.frostFreeMonths?.[r] ?? growingMonths,
            moisture: moisture * 100,
            inlandWater: inland * 100,
            irrigation: irrigation * 100,
            water: fieldWater * 100,
            latitude: g.latitude?.[r],
            elevation: g.elevation?.[r],
            flatness: flat * 100,
            drainage: drainage * 100,
            floodplain: flood * 100,
            forest: forest * 100,
            forestRegen: g.forestRegenRate ? Math.min(5.3, g.forestRegenRate[r] * 100) : undefined,
            pasture: grass * 100,
            winterForage: g.winterForage ? g.winterForage[r] * 100 : grass * 50,
            openness: g.openTerrainShare[r] * 100,
            iceMonths: Math.round(12 * (1 - iceFree)),
            marineFish: g.marineFishPotential[r] * 100
        };
        // 阈值外不能生长；容许区间两端向最适区间线性过渡。取最弱条件，
        // 同一条件在物种、来源都配置时不会重复扣减。
        function environmentFit(rules?: readonly ResourcePreference[]) {
            let fit = 1;
            if (rules) for (const { factor, min, idealMin, idealMax, max } of rules) {
                const x = climate[factor];
                if (x === undefined || !Number.isFinite(x) || x < min || x > max) return 0;
                if (x < idealMin) fit = Math.min(fit, (x - min) / (idealMin - min));
                if (x > idealMax) fit = Math.min(fit, (max - x) / (max - idealMax));
            }
            return fit;
        }
        const heat = unit(g.gddBase5[r] / 2500),
            crops = heat * unit(0.25 + Math.max(irrigation, overlap * 1.5));
        const valley = river > 0 || flood > 0.01 || irrigation >= 0.35;
        const active: Record<string, boolean> = {
            mountain: surface && flat < 0.68,
            valley: surface && valley,
            coast: surface && coast,
            salt: surface && saline && !coast,
            forest: surface && forest >= 0.18,
            plain: surface && flat >= 0.28 && grass >= 0.1,
            cave: layer === 'cave',
            seabed: layer === 'seabed'
        };
        // 由有效积温和休眠季冷月估计年均温，避免把最冷月当成年均温。
        const annual = 5 + g.gddBase5[r] / 365.2425 + Math.min(0, g.coldestMonthT[r] - 5) * (1 - growth) * 0.5;
        function thermalFit(species: ResourceSpecies) {
            if (!surface || !species.temperature) return 1;
            const [lo, hi] = species.temperature;
            if (annual < lo || annual > hi) return 0;
            return 1 - (0.45 * Math.abs(2 * annual - lo - hi)) / Math.max(1, hi - lo);
        }
        // 生境适宜度独立于采收资格。水生动物在河谷内还要有水面，不能只靠灌溉。
        function suitability(species: ResourceSpecies) {
            if (species.intelligent && c.populationShares) return unit(c.populationShares.get(species.id) ?? 0);
            if (species.spaces && !species.spaces.includes(layer) || absent(c, species)) return 0;
            const thermal = thermalFit(species) * environmentFit(species.environment);
            if (!thermal) return 0;
            const aquatic = species.environment?.some((rule) => rule.factor === 'inlandWater');
            let best = 0;
            if (!species.habitats.length) {
                if (layer === 'seabed') best = g.marineFishPotential[r];
                else if (layer === 'cave') best = 0.3 + 0.7 * g.gwWellAccess[r];
                else best = 0.4 * water + 0.6 * Math.max(grass, forest, crops * flat);
            }
            for (const site of species.habitats) {
                if (!active[site] && !(aquatic && site === 'valley' && lakeShore && surface)) continue;
                let quality = 0;
                switch (site) {
                    case 'mountain':
                        quality = (1 - flat) * (0.4 + 0.6 * Math.max(forest, grass));
                        break;
                    case 'valley':
                        quality = aquatic ? 1 : water * (0.4 + 0.6 * Math.max(heat, grass));
                        break;
                    case 'coast':
                        quality = fish;
                        break;
                    case 'salt':
                        quality = Math.max(0.3, g.saltConcentration[r]);
                        break;
                    case 'forest':
                        quality = forest;
                        break;
                    case 'plain':
                        quality = grass * (0.5 + 0.5 * flat);
                        break;
                    case 'cave':
                        quality = aquatic ? (g.sustainableGwYield[r] ? river : 0) : 0.3 + 0.7 * g.gwWellAccess[r];
                        break;
                    case 'seabed':
                        quality = g.marineFishPotential[r];
                        break;
                }
                best = Math.max(best, quality);
            }
            return unit(best * thermal);
        }
        function pastoral(s: ResourceSource, fit: number) {
            const pen = s.template === 'pen';
            const feed = Math.max(grass, pen ? crops * flat : s.template === 'woodland' ? forest * 0.7 : 0);
            const winter = Math.max(g.winterForage[r], pen ? crops * flat * 0.68 : 0);
            const v = fit * feed * (1 - g.livestockDiseaseBarrier[r] * 0.65);
            if (pen && !s.pen) return yieldOf(s, v, '缺少圈舍', 0);
            if (feed * 100 < (s.forage ?? 0)) return yieldOf(s, v, '饲料不足', 0);
            if (winter * 100 < (s.winter ?? 0)) return yieldOf(s, v, '越冬储备不足', 0);
            if (water * 100 < (s.water ?? 0)) return yieldOf(s, v, '饮水不足', 0);
            if (g.openTerrainShare[r] * 100 < (s.open ?? 0)) return yieldOf(s, v, '开阔地不足', 0);
            return yieldOf(s, v);
        }
        function assess(s: ResourceSource, plant?: ResourceSpecies) {
            const t = template(s.template);
            const directSource = s.species === '' && direct(t.id);
            const species = s.species ? c.species.find((p) => p.id === s.species) : directSource ? plant : undefined;
            if (directSource) {
                if (species && absent(c, species)) return empty('该植物尚未传播至本地');
            } else if (t.method !== 'mine' && t.method !== 'water') {
                if (!species) return empty('来源物种缺失或已停用');
                if (species.intelligent || !species.resourceEnabled) return empty('物种不可作为资源');
                if (!species.uses.includes(t.method)) return empty('物种未开放此生产方式');
                if (species.spaces && !species.spaces.includes(layer)) return empty('物种生存空间不符');
                if (absent(c, species)) return empty('该物种尚未传播至本地');
            }
            const sites = s.habitats?.length ? s.habitats : t.habitats;
            const freshwaterBank = surface && (t.id === 'inland' || t.id === 'reedbed') && lakeShore;
            // 区域森林占比低于森林生境阈值时仍可采集零散林木，产量按实际覆盖折算。
            const scattered = directSource && surface && t.id === 'wildwood' && forest > 0;
            if (sites.length && !sites.some((site) =>
                (active[site] || (scattered && site === 'forest') || (site === 'valley' && freshwaterBank)) && (!species || species.habitats.includes(site))))
                return empty('生境不符');
            const thermal = species ? thermalFit(species) : 1;
            if (!thermal) return empty('超出适生温度');
            if (!occurs(s, c)) return empty('当地未形成来源');
            if (t.method === 'mine') return mine(s, c);
            const fit = thermal * Math.min(environmentFit(species?.environment), environmentFit(s.environment));
            if (!fit) return empty('不符合环境条件');
            if (t.method === 'herd') return pastoral(s, fit);
            switch (t.id) {
                case 'saltern':
                    return yieldOf(s, coast ? (1 - wet) * iceFree : 0);
                case 'saltlake':
                    return yieldOf(s, saline ? Math.max(0.3, g.saltConcentration[r]) * (1 - wet * 0.7) : 0);
                case 'brine':
                    return yieldOf(s, saline && g.sustainableGwYield[r] ? g.gwWellAccess[r] : 0);
                case 'fresh': {
                    if (!surface && !s.habitats?.length) return empty('生境不符');
                    const flow = c.water?.drinkingFlow ?? g.drinkingFlow;
                    if (surface && g.drinkingAccess && flow)
                        return flow[r] && g.drinkingAccess[r] ? yieldOf(s, g.drinkingAccess[r]) : empty('缺少可达的淡水水源');
                    // 湖岸和泉井可仅占少数格。以实际补水点判断能否取水，区域均值仅决定产量。
                    const wells = g.gwWellAccess[r];
                    const refill = (g.riverAuxMask?.[r] ?? 0) & 64;
                    if (surface && !valley && !wells && !refill) return empty('缺少可靠淡水水源');
                    return yieldOf(s, Math.max(river, irrigation, wells));
                }
                case 'paddy':
                    return yieldOf(s, fit * cultivation * unit(g.gddBase5[r] / 3800) * Math.sqrt(irrigation) * unit(flat + flood));
                case 'dryland':
                    return yieldOf(s, fit * cultivation * heat * Math.sqrt(fieldWater) * flat);
                case 'terrace':
                    return yieldOf(s, fit * cultivation * heat * Math.sqrt(fieldWater * flat) * drainage);
                case 'orchard':
                    return yieldOf(s, fit * cultivation * heat * Math.sqrt(fieldWater) * (g.frostFreeMonths?.[r] ?? growingMonths) / 12);
                case 'wildwood':
                    // 区域再生率已按森林覆盖加权，不再重复乘林地比例。
                    return yieldOf(s, fit * (forest + Math.min(forest, (g.forestRegenRate?.[r] ?? 0) / 0.053)) / 2);
                case 'reedbed':
                    return yieldOf(s, fit * inland * growth * (0.5 + 0.5 * flat));
                case 'riparian':
                    return yieldOf(s, fit * forest * water);
                case 'conifer':
                    return yieldOf(s, fit * forest * unit((12 - g.coldestMonthT[r]) / 12));
                case 'plantation':
                    return yieldOf(s, fit * unit(20 * g.forestRegenRate[r]) * water * flat);
                case 'understory':
                    return yieldOf(s, fit * forest * (0.45 + 0.55 * wet));
                case 'meadow':
                    return yieldOf(s, fit * grass * growth);
                case 'cavern':
                    return yieldOf(s, g.sustainableGwYield[r] ? fit * (0.3 + 0.7 * g.gwWellAccess[r]) : 0);
                case 'kelpbed':
                    return yieldOf(s, fit * fish);
                case 'woodhunt':
                    return yieldOf(s, fit * forest * water);
                case 'steppe':
                    return yieldOf(s, fit * g.openTerrainShare[r] * water);
                case 'alpine':
                    return yieldOf(s, fit * Math.max(forest, grass) * water);
                case 'marsh':
                    return yieldOf(s, fit * unit(flood * 3) * wet);
                case 'inland':
                    return yieldOf(s, Math.min(fit, inland));
                case 'shore':
                    return yieldOf(s, fit * fish);
                case 'seafloor':
                    return yieldOf(s, fit * g.marineFishPotential[r]);
                case 'underriver':
                    return yieldOf(s, g.sustainableGwYield[r] ? fit * river : 0);
                default:
                    throw Error('未定义的出产方式');
            }
        }
        return { active, assess, suitability };
    }
    // 使用分配地区产能后的逐途径产出，供地图和悬停明细共用。
    function contributions(item: ResourceItem, result: ResourceResult) {
        const amounts = new Map<string, number>();
        for (const [i, route] of item.sources.entries()) {
            if (!route.species) continue;
            amounts.set(route.species, round((amounts.get(route.species) ?? 0) + result.sources[i].output));
        }
        return amounts;
    }
    // 通用猎物覆盖同一栖息地的已知和未列名动物。按同一片猎场的可采量分摊来源，
    // 添加一种动物只细化构成，不会凭空多出一片猎场。
    function huntingGroups(sources: ResourceSource[]) {
        const groups = new Map<string, number[]>();
        for (const s of sources) if (s.species === '' && template(s.template).method === 'hunt')
            groups.set(s.template, []);
        if (groups.size) sources.forEach((s, i) => groups.get(s.template)?.push(i));
        return groups;
    }
    function shareCatch(routes: ResourceSource[], results: ResourceYield[]) {
        for (const group of huntingGroups(routes).values()) {
            for (const field of ['potential', 'output'] as const) {
                let sum = 0, best = 0;
                for (const i of group) {
                    sum += results[i][field];
                    best = Math.max(best, results[i][field]);
                }
                if (sum > best) for (const i of group) results[i][field] *= best / sum;
            }
        }
    }
    // 存量按地区和采收对象结算。用满储时的等效产地面积记账，最后才折算成各产品的单位。
    // 同一片林地的不同采伐品分摊面积。一次猎获的多个产物则各按自己的成品率折算。
    interface HarvestLink {
        item: ResourceItem;
        stock: Required<Pick<ResourceStock, 'initial' | 'remaining' | 'quantity' | 'regeneration' | 'realized'>>;
        routes: number[];
        habitat: number;
        woods: number;
        grass: number;
        inland: number;
        density: number;
        demand: Float64Array;
        units: Float64Array;
        ratio: Float64Array;
    }
    interface HarvestPool {
        method: string;
        shore: boolean;
        links: HarvestLink[];
        capacity: Float64Array;
        next: Float64Array;
        growth: Float64Array;
        effort: Float64Array;
        /** 按当地实际产路折算生境占比。林地、草地与内陆水面以外的部分不受陆地开垦影响。 */
        woods: Float32Array;
        grass: Float32Array;
        inland: Float32Array;
    }
    function renewableSupply(geo: GeoWorldData, items: readonly ResourceItem[], species: readonly ResourceSpecies[],
        graph: ResourceRegions & { area: ArrayLike<number> }) {
        return naturalHarvest({
            summary: geo.regionSummary!, seed: geo.identity.seed, species,
            arrivals: arrivalYears(geo, graph, species, items)
        }, items, graph.area);
    }
    // 地表按区块、洞穴和海床按聚落辖地采收。相同规则使用各层自己的有效面积和存量。
    function naturalHarvest(
        { summary, seed, species, layer = 'surface', arrivals = new Map<string, Float64Array>() }: ResourceHarvestContext,
        items: readonly ResourceItem[], areaKm2: ArrayLike<number>
    ) {
        const n = summary.regionCount + 1;
        const stocks: ResourceStockTable = Object.create(null);
        const pools = new Map<string, HarvestPool>();
        const vector = () => new Float64Array(n);
        const fieldArray = () => new Float32Array(n);
        const land: ResourceLand = {
            cultivated: fieldArray(), irrigated: fieldArray(), irrigationUsed: fieldArray(), forest: fieldArray(),
            pasture: fieldArray(), forestMaturity: fieldArray(), fish: fieldArray(), paddy: fieldArray(), rainfed: fieldArray()
        };
        // 产地适宜度、传播时间和开发份额只在换时代或有新物种传入时重算。
        const crops = items.filter(item => item.sources.some(s => template(s.template).method === 'crop'))
            .map(item => ({ item, plant: plantProfile(item) }));
        const paddyClaims = vector(), dryClaims = vector(), grazing = vector(), rainfall = vector();
        const uncut = vector().fill(1), turf = vector().fill(1);
        // 同一物种的不同成品共享一批动物。通用猎物与其明确列出的各物种还需分摊猎场承载量。
        const game = new Set<string>();
        for (const { sources } of items) for (const group of huntingGroups(sources).values())
            for (const i of group) game.add('hunt:' + sources[i].species);
        const goods = items.flatMap(product => {
            const item = nonMining(product);
            if (!item || !stockDefaults(item.sources)) return [];
            const stock = { initial: vector(), remaining: vector(), quantity: vector(), regeneration: vector(), realized: vector().fill(1) };
            const links = new Map<string, HarvestLink>();
            item.sources.forEach((s, i) => {
                const method = template(s.template).method;
                const profile = stockProfiles[method];
                if (!profile) return;
                const key = method === 'forest' ? method : method === 'fish' ? method + ':' + s.template + ':' + s.species
                    : method === 'hunt' ? method + ':' + s.species : method + ':' + (s.species || '@' + item.id);
                let link = links.get(key);
                if (!link) {
                    let pool = pools.get(key);
                    if (!pool) {
                        pool = { method, shore: s.template === 'shore', links: [], capacity: vector(), next: vector(), growth: vector(), effort: vector(),
                            woods: fieldArray(), grass: fieldArray(), inland: fieldArray() };
                        pools.set(key, pool);
                    }
                    // 狩猎密度以猎获份计。成品率影响肉和皮各自的折算量，不增加猎获次数。
                    const density = method === 'hunt' ? item.annualYield / baseYield * ((item.yieldRate || 100) / 100)
                        : item.stockDensity ?? profile.stockDensity;
                    link = { item, stock, routes: [], habitat: 0, woods: 0, grass: 0, inland: 0,
                        density, demand: vector(), units: vector(), ratio: vector().fill(1) };
                    pool.links.push(link);
                    links.set(key, link);
                }
                link.routes.push(i);
            });
            stocks[item.id] = stock;
            if (links.size > 1) {
                const bySource: Float64Array[] = [];
                for (const link of links.values()) for (const i of link.routes) bySource[i] = link.ratio;
                stocks[item.id].bySource = bySource;
            }
            return [{ item, stock, links: [...links.values()], demand: vector(), plant: plantProfile(item) }];
        });
        const sources = [...pools.values()];
        const woodland = pools.get('forest');
        const fishingArea = G.GeoSubstrate?.intakes?.(summary)?.fishingArea;
        const grounds = new Map<string, HarvestPool[]>();
        for (const [key, pool] of pools) {
            // 不把河鱼和海鱼算在同一水面。每个水域内分摊渔场，列出更多鱼种不会扩大水域。
            const group = game.has(key) ? 'hunt' : pool.method === 'fish' ? key.split(':')[1] : '';
            if (!group) continue;
            const members = grounds.get(group) ?? [];
            members.push(pool);
            grounds.set(group, members);
        }
        const shared = new Set([...grounds.values()].flat());
        const separate = sources.filter(pool => !shared.has(pool));
        const changes = vector();
        const lastEra = new Int8Array(n).fill(-1);
        function plan(pool: HarvestPool, r: number, coverage: number) {
            const forest = pool.method === 'forest';
            if (!coverage) return;
            const profile = stockProfiles[pool.method]!;
            let habitat = 0, sum = 0, weight = 0, effort = 0, woods = 0, grass = 0, inland = 0;
            let recovery: number | undefined, gameDensity: number | undefined;
            const operating = pool.links.some(link => link.demand[r] > 0);
            for (const link of pool.links) {
                if (!link.habitat) continue;
                habitat = Math.max(habitat, link.habitat);
                weight += link.habitat;
                woods += link.woods;
                grass += link.grass;
                inland += link.inland;
                const take = link.demand[r] / link.density;
                sum += take;
                effort = Math.max(effort, take);
                if (operating && !take) continue;
                if (pool.method === 'hunt' && link.item.stockDensity !== undefined)
                    gameDensity = Math.min(gameDensity ?? link.item.stockDensity, link.item.stockDensity);
                const rate = link.item.regenRate;
                if (rate !== undefined) recovery = Math.min(recovery ?? rate, rate);
            }
            if (!habitat) return;
            pool.woods[r] = woods / weight;
            pool.grass[r] = grass / weight;
            pool.inland[r] = inland / weight;
            // 同一个港口可达的海域已按渔场生产力、开航期和重叠港口折算。
            // 只叠加该鱼种额外的适生限制，避免把海冰和基础鱼产力再扣一遍。
            const seaYield = pool.shore ? summary.marineFishPotential[r] * (1 - months(summary.iceMonthMask[r])) : 0;
            const size = pool.shore && fishingArea
                ? fishingArea[r] * unit(habitat / (seaYield || 1))
                : areaKm2[r] * habitat;
            // 新途径可覆盖此前没有的产地。同一产地改变产品占比或进入下一时代时不会补满。
            if (size > pool.capacity[r]) {
                pool.next[r] += size - pool.capacity[r];
                pool.capacity[r] = size;
            }
            const cover = summary.primevalForest[r];
            const natural = forest && cover > 0 ? summary.forestRegenRate[r] / cover : profile.regenRate / 100;
            pool.growth[r] = pool.capacity[r] * (recovery === undefined ? unit(natural) : recovery / 100);
            // 多项产品各自申报所需林地或猎获。对同一来源只执行最大的一次，按需分材或联产。
            const density = pool.method === 'hunt' ? (gameDensity ?? profile.stockDensity) * coverage : coverage;
            pool.effort[r] = pool.method === 'hunt' ? effort / density : effort;
            if (pool.method === 'herd') grazing[r] += pool.effort[r];
            for (const link of pool.links) {
                const portion = forest ? (sum ? link.demand[r] / link.density / sum : link.habitat / weight)
                    : link.habitat / habitat;
                link.units[r] = density * link.density * portion;
                link.stock.initial[r] += pool.capacity[r] * link.units[r];
            }
        }
        const from = vector().fill(Infinity), until = vector();
        function surveyCrops(r: number, year: number): void {
            const era = eraFor(year);
            if (from[r] <= year && year < until[r] && eraFor(from[r]) === era) return;
            from[r] = year;
            until[r] = Infinity;
            for (const a of arrivals.values()) if (a[r] > year) until[r] = Math.min(until[r], a[r]);
            paddyClaims[r] = dryClaims[r] = 0;
            rainfall[r] = seasonMoisture(summary, r);
            const context = { summary, region: r, species, seed, year, arrivals, layer };
            // 地力和农工改变单产，不额外挤占面积。
            const { assess } = regionalRules(context);
            for (const { item, plant } of crops) {
                if (excluded(item, context) || !item.yieldRate || !eraScale(item, era)) continue;
                let paddy = 0, dry = 0, other = 0;
                for (const route of item.sources) {
                    const claim = assess(route, plant).output;
                    if (route.template === 'paddy') paddy += claim;
                    else if (template(route.template).method === 'crop') dry += claim;
                    else other += claim;
                }
                // 一种作物的多个产地先分摊自身产能。提高成品率不增加占地。
                const scale = 100 / Math.max(100, paddy + dry + other);
                const irrigated = round(paddy * scale);
                paddyClaims[r] += irrigated / 100;
                dryClaims[r] += (round((paddy + dry) * scale) - irrigated) / 100;
            }
        }
        // 模型补灌深度按雨季由 650 降至 250 mm（水田）、300 至 0 mm（其他）。
        // 1 km² × 1 mm = 1000 m³，将年需水量换算为年均流量。只查种植计划，不结算采收。
        function irrigationDemand(year: number, r: number, people: number, stage: number, moisture: number): number {
            if (!crops.length || !people) return 0;
            surveyCrops(r, year);
            const claims = paddyClaims[r] + dryClaims[r];
            if (!claims) return 0;
            const rain = unit(rainfall[r] * moisture);
            const field = farmArea(summary, r, areaKm2[r], people, stage);
            return field * (paddyClaims[r] * (650 - 400 * rain) + dryClaims[r] * 300 * (1 - rain))
                / (31557.6 * Math.max(1, claims));
        }
        function survey(r: number, year: number) {
            surveyCrops(r, year);
            changes[r] = until[r];
            grazing[r] = 0;
            const context = { summary, region: r, species, seed, year, arrivals, layer };
            const { assess } = regionalRules(context, summary.cropSoilFactor?.[r]);
            for (const g of goods) {
                const { item, stock, links } = g;
                stock.initial[r] = g.demand[r] = 0;
                const parts = excluded(item, context) ? [] : item.sources.map(s => assess(s, g.plant));
                for (const link of links) {
                    link.habitat = link.units[r] = link.demand[r] = 0;
                    link.woods = link.grass = link.inland = 0;
                    let total = 0;
                    if (parts.length) for (const i of link.routes) {
                        const share = parts[i].potential / 100;
                        link.habitat = Math.max(link.habitat, share);
                        total += share;
                        switch (item.sources[i].template) {
                            case 'woodhunt': case 'understory': link.woods += share; break;
                            case 'meadow': case 'steppe': link.grass += share; break;
                            case 'inland': case 'marsh': case 'reedbed': link.inland += share; break;
                            case 'alpine':
                                link.woods += share * 0.5;
                                link.grass += share * 0.5;
                        }
                    }
                    if (total) {
                        const proportion = link.habitat / total;
                        link.woods *= proportion;
                        link.grass *= proportion;
                        link.inland *= proportion;
                    }
                }
                if (!parts.length || !item.yieldRate) continue;
                let i = 0;
                const result = regionOutput(item, context, () => parts[i++]);
                for (const link of links) {
                    let amount = 0;
                    for (const j of link.routes) amount += result.sources[j].output;
                    g.demand[r] += link.demand[r] = annual(item, amount, 1);
                }
            }
            // 同一片水域或猎场按最大可用面积分摊，不能把每个品种的适生面积相加。
            for (const members of grounds.values()) {
                let sum = 0, best = 0, fishing = 0, widest = 0;
                for (const pool of members) {
                    let habitat = 0, active = 0;
                    for (const link of pool.links) {
                        habitat = Math.max(habitat, link.habitat);
                        if (pool.method === 'fish' && link.demand[r]) active = Math.max(active, link.habitat);
                    }
                    sum += habitat;
                    best = Math.max(best, habitat);
                    fishing += active;
                    widest = Math.max(widest, active);
                }
                // 未开捕的鱼种仍占栖息水面，但不分走渔船工时。开捕后不可突破本种余量。
                const coverage = sum ? best / sum : 0;
                for (const pool of members) {
                    plan(pool, r, coverage);
                    if (fishing && coverage) pool.effort[r] *= widest / fishing / coverage;
                }
            }
            for (const pool of separate) plan(pool, r, 1);
        }
        // 一块耕地只播种一次。水田与旱作按实际面积共用补灌额度，缺水时旱作仍有雨养产量。
        function cultivate(year: number, r: number, people: number, stage: number, water?: GeoWaterState): void {
            const moisture = water?.moisture[r] ?? 1;
            const required = irrigationDemand(year, r, people, stage, moisture);
            const claims = paddyClaims[r] + dryClaims[r];
            const area = areaKm2[r];
            if (!(area > 0 && people > 0 && claims > 0)) {
                land.cultivated[r] = land.irrigated[r] = land.irrigationUsed[r] = land.paddy[r] = land.rainfed[r] = 0;
                return;
            }
            const fields = farmArea(summary, r, area, people, stage) * Math.min(1, claims);
            const intensity = fields / (people * 0.003 * claims);
            land.cultivated[r] = fields / area;
            const rain = unit(rainfall[r] * moisture);
            const normal = summary.irrigationRel[r];
            const irrigation = water?.irrigationRel[r] ?? normal;
            const delivery = water && required > 0 ? unit(water.irrigationFlow[r] / required) : 1;
            const served = Math.min(delivery, normal > 0 ? unit(irrigation / normal) : irrigation);
            land.irrigated[r] = required > 0 ? (fields / area) * served : 0;
            land.irrigationUsed[r] = required * served;
            land.paddy[r] = intensity * served;
            const base = Math.max(rainfall[r], normal);
            const supplied = Math.max(rain, Math.min(irrigation, normal * delivery));
            land.rainfed[r] = base > 0 ? intensity * unit(supplied / base) : 0;
        }
        // 弃耕后草场先行恢复，林冠随同一批林木的生长逐步回归。以期初覆盖率评估栖息地。
        function pasture(r: number, people: number, years: number, rain: number): number {
            const room = 1 - land.cultivated[r];
            const pool = woodland?.capacity[r] ?? 0;
            const mature = woodland && pool ? woodland.next[r] / pool : uncut[r];
            const natural = summary.primevalForest[r];
            land.forestMaturity[r] = natural ? Math.min(room, mature) : 0;
            land.forest[r] = natural * land.forestMaturity[r];
            if (years && !pool && natural)
                uncut[r] = Math.min(room, land.forestMaturity[r] + years * room * summary.forestRegenRate[r] / natural);
            const meadow = Math.max(0, room - land.forest[r]) * summary.pasturePotential[r];
            land.pasture[r] = meadow * unit(turf[r] * rain);
            // 草场、林间饲草和收获后的秸秆共同供养畜群，不能每种牲畜独占全部牧草。
            const harvested = people * 0.003 * (paddyClaims[r] * land.paddy[r] + dryClaims[r] * land.rainfed[r]);
            const capacity = areaKm2[r] * (land.pasture[r] + 0.25 * land.forest[r]) + 0.3 * harvested;
            const need = grazing[r] * people;
            const fraction = need > 0 ? unit(capacity / need) : 1;
            if (years) {
                const recovery = 0.08 * rain, decline = 0.12 * (1 - fraction);
                const target = recovery / (recovery + decline || 1);
                turf[r] = target + (turf[r] - target) * Math.exp(-years * (recovery + decline));
            }
            return fraction;
        }
        function prepare(r: number, year: number, era: number) {
            if (era !== lastEra[r] || changes[r] <= year) {
                survey(r, year);
                lastEra[r] = era;
            }
        }
        // 在分摊同一猎场/渔场之后，按单位劳力的采收量还原工时。库存短缺不能反过来增加劳力。
        function labor(r: number, year: number) {
            const era = eraFor(year);
            prepare(r, year, era);
            let work = 0;
            for (const pool of sources) for (const { demand, units, item } of pool.links) {
                const share = Math.min(demand[r], pool.effort[r] * units[r]);
                if (share) work += share * 1000 / (baseYield * productionScale(item) * eraScale(item, era));
            }
            return work;
        }
        // 一期内逐年先采收再恢复，首年后用可供总量等价结算余年。终年只读，不预扣。
        function collect(r: number, year: number, years: number, people: number,
            period?: Pick<ResourcePeriod, 'water' | 'stages'>, era = eraFor(year)) {
            prepare(r, year, era);
            const count = Math.max(1, years);
            const water = period?.water, rain = water?.moisture[r] ?? 1;
            cultivate(year, r, people, period?.stages?.[r] ?? era, water);
            const feed = pasture(r, people, years, rain);
            const woods = 1 - land.forestMaturity[r];
            const grass = 1 - unit((1 - land.cultivated[r]) * turf[r] * rain);
            const inlet = 1 - unit(rain);
            let fish = 0, fishMax = 0;
            for (const { stock } of goods) stock.remaining[r] = stock.quantity[r] = stock.regeneration[r] = 0;
            for (const pool of sources) {
                if (!pool.capacity[r]) {
                    for (const link of pool.links) link.ratio[r] = 0;
                    continue;
                }
                const forest = pool.method === 'forest';
                const cover = forest ? 1 - land.cultivated[r] : 1;
                const capacity = pool.capacity[r] * cover;
                const start = Math.min(pool.next[r], capacity);
                const habitat = pool.method === 'herd' ? feed
                    : unit(1 - woods * pool.woods[r] - grass * pool.grass[r] - inlet * pool.inland[r]);
                const wanted = pool.effort[r] * people * habitat;
                const first = Math.min(start, wanted);
                const growth = pool.growth[r] * habitat * cover;
                if (pool.method === 'fish') {
                    fish += start;
                    fishMax += capacity;
                }
                const second = Math.min(capacity, start - first + growth);
                const rest = count > 1 ? Math.min(wanted * (count - 1), second + (count - 2) * growth) : 0;
                const end = count === 1 ? second : Math.min(capacity, Math.max(0, second + (count - 1) * growth - rest));
                const taken = (first + rest) / count;
                const restored = Math.min(growth, Math.max(0, (end - start + first + rest) / count));
                if (years > 0) pool.next[r] = end;
                for (const { stock, units, demand, ratio } of pool.links) {
                    const requested = demand[r] * people;
                    const produced = Math.min(requested, taken * units[r]);
                    stock.remaining[r] += start * units[r];
                    stock.quantity[r] += produced;
                    stock.regeneration[r] += restored * units[r];
                    ratio[r] = requested ? produced / requested : 1;
                }
            }
            land.fish[r] = fishMax > 0 ? unit(fish / fishMax) : 0;
            for (const { stock, demand } of goods) {
                const requested = demand[r] * people;
                stock.realized[r] = requested ? Math.min(1, stock.quantity[r] / requested) : 1;
            }
        }
        function update(year: number, years: number, population: (r: number) => number,
            period?: Pick<ResourcePeriod, 'water' | 'stages'>): ResourceStockTable {
            const era = eraFor(year);
            for (let r = 1; r < n; r++) collect(r, year, years, population(r), period, era);
            return stocks;
        }
        return { stocks, land, irrigationDemand, update, collect, labor };
    }
    function stockPortion(item: ResourceItem, result: ResourceResult) {
        let total = 0;
        for (let i = 0; i < result.sources.length; i++)
            if (stockProfiles[template(item.sources[i].template).method]) total += result.sources[i].output;
        return total;
    }
    // 口粮按人年记账，只预存会受物种抵达、产率和储量影响的贡献量。
    interface HarvestRoute {
        natural: number | undefined;
        crop: 'paddy' | 'rainfed' | undefined;
        singles: { r: number; year: number; amount: number; scale: number }[];
    }
    interface HarvestPart {
        r: number;
        sources: { year: number; amount: number; route: HarvestRoute }[];
    }
    const harvests = new WeakMap<GeoRegionSummary, {
        items: readonly ResourceItem[];
        species: readonly ResourceSpecies[];
        arrivals: ResourceTiming['arrivals'];
        rows: { base: number; planted: number; field: number }[];
        foods: { item: ResourceItem; weight: number; scale: number; routes: HarvestRoute[]; parts: HarvestPart[] }[];
    }>();
    function foodFactors(geo: GeoWorldData, items: readonly ResourceItem[], species: readonly ResourceSpecies[], period?: ResourcePeriod) {
        if (!species.length) species = noSpecies;
        const summary = geo.regionSummary;
        if (!summary) return;
        const arrivals = period?.R && arrivalYears(geo, period.R, species, items);
        let index = harvests.get(summary);
        if (!index || index.items !== items || index.species !== species || index.arrivals !== arrivals) {
            const foods = items.flatMap((item) => {
                if (!item.needs.food || item.emergency?.food) return [];
                const sources = item.sources.filter((s) => template(s.template).method !== 'mine');
                if (!sources.length) return [];
                const weight = item.needs.food / needs.reduce(
                    (total, { id }) => total + (item.emergency?.[id] ? 0 : (item.needs[id] ?? 0)), 0
                );
                const routes = sources.map(({ template: id }, index): HarvestRoute => {
                    const method = template(id).method;
                    return {
                        natural: stockProfiles[method] ? index : undefined,
                        crop: method === 'crop' ? id === 'paddy' ? 'paddy' : 'rainfed' : undefined,
                        singles: []
                    };
                });
                return [{ item, weight, scale: productionScale(item), sources, routes, plant: plantProfile(item),
                    groups: huntingGroups(sources), parts: new Array<HarvestPart>() }];
            });
            if (!period?.land && !foods.some(({ item, sources, plant, scale }) => period?.stocks?.[item.id] || scale !== 1 || item.rarity || (period && item.eraRates) ||
                (plant && arrivals?.has(plant.id)) ||
                sources.some((s) => (s.species && arrivals?.has(s.species)) || s.share !== template(s.template).share))) return;
            const rows = [];
            for (let r = 1; r <= summary.regionCount; r++) {
                const context = { summary, region: r, species, seed: geo.identity.seed };
                const { assess } = regionalRules(context);
                let base = 0, planted = 0, claims = 0;
                for (const { item, weight, sources, plant, groups, parts, routes, scale } of foods) {
                    let nominal = 0, cropBase = 0;
                    const supply: HarvestPart['sources'] = [];
                    const batches = new Map<string, { year: number; amount: number; typical: number; index: number }[]>();
                    for (const [index, route] of sources.entries()) {
                        const standard = template(route.template).share;
                        const typical = assess(route.share === standard ? route : { ...route, share: standard }, plant).output;
                        if (!typical) continue;
                        const id = route.species || plant?.id;
                        const year = id ? arrivals?.get(id)?.[r] ?? 0 : 0;
                        const amount = typical * route.share / standard;
                        if (!groups.has(route.template)) {
                            nominal += typical;
                            if (routes[index].crop) cropBase += typical;
                            supply.push({ year, amount, route: routes[index] });
                            continue;
                        }
                        let batch = batches.get(route.template);
                        if (!batch) batches.set(route.template, (batch = []));
                        batch.push({ year, amount, typical, index });
                    }
                    // 与产地图同一猎场上限。传播到新地区的猎物只补尚未覆盖的部分。
                    for (const batch of batches.values()) {
                        nominal += Math.max(...batch.map(x => x.typical));
                        let taken = 0;
                        for (const { year, amount, index } of batch.sort((a, b) => a.year - b.year)) {
                            if (amount <= taken) continue;
                            supply.push({ year, amount: amount - taken, route: routes[index] });
                            taken = amount;
                        }
                    }
                    if (!nominal) continue;
                    base += weight * Math.min(100, nominal);
                    const area = cropBase / Math.max(100, nominal);
                    planted += weight * area * 100;
                    claims += area;
                    if (excluded(item, context)) continue;
                    if (supply.length === 1) {
                        const { year, amount, route } = supply[0];
                        route.singles.push({ r, year, amount, scale: weight * (100 / Math.max(100, amount)) * scale });
                    } else parts.push({ r, sources: supply });
                }
                rows.push({ base, planted, field: planted / Math.max(1, claims) });
            }
            index = { items, species, arrivals, rows, foods };
            harvests.set(summary, index);
        }
        const total = new Float32Array(summary.regionCount + 1).fill(1);
        const crops = new Float32Array(total.length);
        const year = period?.year ?? geo.identity.endYear;
        const era = period && year !== undefined ? eraFor(year) : undefined;
        // 按物品取一次本期库存与时代倍率。每个区内仍按资源库顺序以双精度累计。
        const supplies = new Float64Array(total.length), harvestsByRegion = new Float64Array(total.length);
        for (const food of index.foods) {
            const stock = period?.stocks?.[food.item.id], rate = eraScale(food.item, era);
            // 仅有一种可用来源的地区共享同一列库存或耕地。仍在每次结算时按年份判断是否已抵达。
            for (const { crop, natural, singles } of food.routes) {
                const ratios = natural !== undefined ? stock?.bySource?.[natural] : crop ? period?.land?.[crop] : undefined;
                const common = natural !== undefined ? stock?.realized : undefined;
                for (const row of singles) if (year === undefined || year >= row.year) {
                    const amount = row.amount * (ratios?.[row.r] ?? common?.[row.r] ?? 1) * (row.scale * rate);
                    supplies[row.r] += amount;
                    if (crop) harvestsByRegion[row.r] += amount;
                }
            }
            for (const { r, sources } of food.parts) {
                let requested = 0, amount = 0, cultivated = 0;
                for (const source of sources) if (year === undefined || year >= source.year) {
                    requested += source.amount;
                    const { crop, natural } = source.route;
                    const ratio = natural !== undefined
                        ? stock?.bySource?.[natural]?.[r] ?? stock?.realized?.[r] ?? 1
                        : crop && period?.land ? period.land[crop][r] : 1;
                    const realized = source.amount * ratio;
                    amount += realized;
                    if (crop) cultivated += realized;
                }
                const scale = food.weight * (100 / Math.max(100, requested)) * food.scale * rate;
                supplies[r] += amount * scale;
                harvestsByRegion[r] += cultivated * scale;
            }
        }
        for (let r = 1; r < total.length; r++) {
            const row = index.rows[r - 1];
            // 承载上限已经计入技术。口粮比较同等劳力、同一份耕地的常年收成，
            // 只把实际的土地拥挤、非粮占地、缺水、传播与产率变化传给人口。
            const base = period?.land
                ? row.base - row.planted + row.field * farmLabor(period.stages?.[r] ?? era ?? 6)
                : row.base;
            // 口粮基准 30 点、每个地区单位 0.25 点，其余口粮来自未单列的生计活动。
            const reference = Math.max(120, base);
            total[r] = Math.max(0, 1 + (supplies[r] - base) / reference);
            crops[r] = Math.min(total[r], harvestsByRegion[r] / reference);
        }
        return { total, crops };
    }
    function distribution(c: ResourceContext, items: readonly ResourceItem[], kind: 'biodiversity' | 'resources') {
        const values = new Float32Array(kind === 'biodiversity' ? c.species.length : items.length);
        if (!validRegion(c)) return values;
        if (kind === 'biodiversity') {
            const { suitability } = regionalRules(c);
            for (let i = 0; i < values.length; i++) values[i] = 100 * suitability(c.species[i]);
        } else {
            const evaluate = evaluator(c.resources ? c : { ...c, resources: items });
            for (let i = 0; i < values.length; i++) values[i] = evaluate(items[i]).output;
        }
        return values;
    }
    function evaluator(c: ResourceContext): (item: ResourceItem) => ResourceResult {
        if (!validRegion(c))
            return (item) => ({ potential: 0, output: 0, sources: item.sources.map(() => empty('不在有效地区')) });
        // 只为单项种植折算土壤。foodFactors 调整的农业承载已经计算过肥力。
        const { assess } = regionalRules(c, c.summary.cropSoilFactor?.[c.region]);
        const harvests = new Map<string, ResourceYield>();
        // 河谷、平原等来源可能覆盖同一水源。按实际可取水的开发份额分摊，停产物品不占水。
        const era = c.year === undefined ? undefined : eraFor(c.year);
        function waterShare(items: readonly ResourceItem[]) {
            let claims = 0;
            for (const item of items) {
                for (const source of item.sources) {
                    if (source.template !== 'fresh' || !source.share || !item.yieldRate || !eraScale(item, era)) continue;
                    if (!excluded(item, c) && assess(source).output) claims += source.share;
                }
            }
            return 100 / Math.max(100, claims);
        }
        let share: number | undefined;
        const flows = c.water?.drinkingFlow ?? c.summary.drinkingFlow;
        return (item) => {
            const plant = plantProfile(item);
            return regionOutput(item, c, (s) => {
                if (s.template === 'fresh' && c.summary.drinkingAccess && flows && (c.layer ?? 'surface') === 'surface') {
                    const water = assess(s);
                    if (!water.output) return water;
                    if (c.population && c.population > 0) {
                        // 按游戏尺度，可靠流量的千分之一用于日常取水，1 点对应日均 1 m³。
                        // 用最终实物产率反推可投入工时，防止增产突破上限或挤占其他来源的产能。
                        const flow = dailyWater(flows[c.region]);
                        const scale = Math.max(1, productionScale(item) * eraScale(item, era));
                        const limit = flow / (baseYield * scale * c.population / 1000);
                        water.output = Math.min(water.output, limit * collectionCost(c.summary.drinkingAccess[c.region]) * s.share);
                    }
                    water.output *= c.resources ? (share ??= waterShare(c.resources)) : waterShare([item]);
                    return water;
                }
                if (!item.shared || plant) return assess(s, plant);
                const key = sourceKey(s);
                let batch = harvests.get(key);
                if (!batch) harvests.set(key, (batch = assess(s)));
                // 只计算一次同批猎获。各成品独立应用出产率，不能修改共享的原始产量。
                return { ...batch };
            });
        };
    }
    // 储量、播种面积和补灌只在实产环节作用一次。供需缓存、产地图和悬停共用此折算。
    function sourceScale(item: ResourceItem, index: number, r: number, stock?: ResourceYieldStock, land?: ResourceTiming['land'], bonus = 0): number {
        const s = item.sources[index], method = template(s.template).method;
        // 农业工程只增收已播种的那一份，不挤占同一商品的牧猎投入和库存。
        if (method === 'crop') {
            const fields = land ? (s.template === 'paddy' ? land.paddy[r] : land.rainfed[r]) : 1;
            return fields * (1 + Math.max(0, bonus));
        }
        if (method === 'mine' && stock && !(stock.mineralRemaining ?? stock.remaining)[r]) return 0;
        if (!stockProfiles[method] || !stock) return 1;
        if (stock.bySource) {
            // 完整物品和拆出的非矿来源必须命中同一批采收，不受矿源插入位置影响。
            let local = index;
            // 分途径库存按非矿来源设置下标，长度与完整来源相同就无需再查找矿源。
            if (stock.bySource.length !== item.sources.length) {
                for (let k = 0; k < index; k++) if (template(item.sources[k].template).method === 'mine') local--;
            }
            return stock.bySource[local]?.[r] ?? stock.realized?.[r] ?? 1;
        }
        return stock.realized?.[r] ?? 1;
    }
    const realizedOutput: ResourceRulesApi['realizedOutput'] = (item, output, r, time, bonus) => {
        const stock = time.stocks?.[item.id];
        let amount = 0;
        for (let i = 0; i < output.length; i++)
            if (output[i]) amount += output[i] * sourceScale(item, i, r, stock, time.land, bonus);
        return amount;
    };
    function regionOutput(
        item: ResourceItem,
        c: ResourceContext,
        assess: (s: ResourceSource) => ResourceYield
    ): ResourceResult {
        const reason = !item.yieldRate ? '物品出产率为零' : excluded(item, c) ? '稀有度限制，本区未形成产地' : '';
        if (reason) return { potential: 0, output: 0, sources: item.sources.map(() => empty(reason)) };
        const sources = item.sources.map(assess);
        const stock = c.stocks?.[item.id];
        if (stock && !(stock.mineralRemaining ?? stock.remaining)[c.region]) {
            // 枯竭矿不占用同种商品的盐田、取水等非矿投入，矿床潜力仍可勘查。
            for (const [i, part] of sources.entries()) if (part.output && template(item.sources[i].template).method === 'mine') {
                part.output = 0;
                part.reason = '矿床已耗尽';
            }
        }
        if (item.shared) shareCatch(item.sources, sources);
        const rate = item.yieldRate / 100;
        const potential =
            Math.min(
                100,
                sources.reduce((sum, x) => sum + x.potential, 0)
            ) * rate;
        const supplied = sources.reduce((sum, x) => sum + x.output, 0);
        // 多来源共享的是投入生产的能力，出产率在分摊后换算成品，因此满产区也能增产。
        const effort = Math.min(supplied, 100 * unit((c.capacity ?? 100) / 100));
        const multiplier = eraScale(item, c.year === undefined ? undefined : eraFor(c.year));
        let produced = supplied;
        const { drinkingAccess } = c.summary;
        if (drinkingAccess && (c.layer ?? 'surface') === 'surface' && supplied) {
            for (let i = 0; i < sources.length; i++) {
                if (item.sources[i].template !== 'fresh' || !sources[i].output) continue;
                const amount = sources[i].output / collectionCost(drinkingAccess[c.region]);
                produced += amount - sources[i].output;
                sources[i].output = amount;
            }
        }
        const output = (produced === supplied ? effort : produced * (effort / supplied)) * rate * multiplier;
        // 猎获先按批次累计舍入，再分别折算成品。否则低出产率的副产物可能因舍入额外消耗猎物。
        // 淡水份额保留精度，避免人口较多时指数舍入到零或超取。
        let total = 0,
            water = 0,
            hunted = 0,
            batches = 0,
            allocated = 0;
        for (const [i, part] of sources.entries()) {
            if (part.output && !multiplier) part.reason = '本时代尚未开发';
            else if (part.output && supplied > effort) part.reason = '受地区产能限制';
            const amount = produced ? part.output * (output / produced) : 0;
            if (drinkingAccess && (c.layer ?? 'surface') === 'surface' && item.sources[i].template === 'fresh') {
                part.output = amount;
                water += amount;
            } else if (template(item.sources[i].template).method === 'hunt') {
                hunted += produced ? part.output * (effort * multiplier / produced) : 0;
                part.output = round(round(hunted) - batches) * rate;
                batches = round(hunted);
            } else {
                total += amount;
                part.output = round(round(total) - allocated);
                allocated = round(total);
            }
            part.potential = round(part.potential * rate);
        }
        let actual = water || hunted ? water + batches * rate + allocated : round(output);
        const land = (c.layer ?? 'surface') === 'surface' ? c.land : undefined;
        if (stock || land || c.farmBonus) {
            actual = 0;
            for (const [i, part] of sources.entries()) {
                if (!part.output) continue;
                const route = item.sources[i];
                const ratio = sourceScale(item, i, c.region, stock, land, c.farmBonus);
                part.output *= ratio;
                if (ratio < 1) {
                    part.reason = template(route.template).method === 'crop' ? '受本期耕地与供水限制'
                        : ratio ? '受共享采收量、储量与恢复速度限制' : '本期无可采量';
                }
                actual += part.output;
            }
        }
        return { potential: round(potential), output: Math.max(0, actual), sources };
    }
    // 地质规模等级换算为一处矿床的初始实物量（适配 4700 年长周期古代开采不致过早全面枯竭）。与人口和时代无关。
    const reserveByClass = [0, 60000, 180000, 450000, 1000000, 2000000];
    const depositQuantity: ResourceRulesApi['depositQuantity'] = (d, i) => reserveByClass[d.reserveClass[i]];
    const depositLots: ResourceRulesApi['depositLots'] = (d, i, rows) => {
        // 一个矿床只有一个总量。各产品按原始份额认领，同一物品的多条开采途径合并。
        const claims = new Map<string, number>();
        let total = 0;
        for (const { id, claim } of rows) {
            claims.set(id, (claims.get(id) ?? 0) + claim);
            total += claim;
        }
        const quantity = depositQuantity(d, i);
        return Array.from(claims, ([id, claim]) => ({
            id,
            initial: quantity * (total ? claim / total : 1 / claims.size)
        }));
    };
    G.ResourceRules = {
        baseYield,
        dailyWater,
        realizedOutput,
        depositQuantity,
        depositLots,
        renewableSupply,
        naturalHarvest,
        stockPortion,
        combineStocks,
        // 每单位矿物供给强度代表每千名居民每年 0.14 单位标准矿产实物。
        oreUnits: (people) => (people * 0.14) / 1000,
        eras,
        eraFor,
        eraDefaults,
        stockDefaults,
        magicQuote,
        timing,
        annual,
        nonMining,
        estimate,
        value,
        miningPlan,
        surfaceMineShare,
        mineRates,
        mineWorkforce,
        mineCapacity,
        foodFactors,
        mineralShares,
        mineralsFor,
        needs,
        householdNeeds,
        methods,
        template,
        templates,
        minerals,
        rocks,
        habitats,
        environment,
        validateEnvironment,
        defaults,
        source,
        direct,
        sourceKey,
        validate,
        validateAll,
        evaluator,
        evaluate: (item, context) => evaluator(context)(item),
        contributions,
        distribution
    };
})(globalThis);
