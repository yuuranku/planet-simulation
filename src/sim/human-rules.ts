/* Human definitions shared by the library editors and simulation worker. */
interface PlanetSpeciesFaith {
    id: string;
    weight: number;
}
interface PlanetSpeciesCulture {
    id: string;
    label: string;
    weight: number;
    mode: 'settled' | 'guest' | 'solitary' | 'nomad';
    settlement: number;
    founding: number;
    exclusive: boolean;
    faiths: PlanetSpeciesFaith[];
}
interface PlanetSpecies {
    id: string;
    label: string;
    description?: string;
    color: number[];
    intelligent: boolean;
    magical: boolean;
    /** 智慧种族的施法天赋。与物种是否依赖魔法才能存在独立。 */
    magicAffinity?: number;
    kingdom: 'animal' | 'fungus' | 'other';
    taxon: string;
    /** 只用于非智慧动物，未指定时可在多个适生地独立出现。 */
    origin?: 'single' | 'multiple';
    spaces: string[];
    habitats: string[];
    resourceEnabled: boolean;
    uses: string[];
    cultures: PlanetSpeciesCulture[];
    temperature: number[];
    environment?: ResourcePreference[];
    mountainMobility: number;
    foodNeed: number;
    traits: { id: string; strength: number }[];
    life: {
        maturity: number;
        oldAge: number;
        maximum: number;
        infantMortality: number;
        adultMortality: number;
        oldAgeMortality: number;
    };
}
(function (G: any) {
    'use strict';
    const VERSION = 'anchors-1.5.0-species';
    const DEFAULT_MAGIC_AFFINITY = 50;
    // Lower costs are beneficial; autonomy trades central reach for less friction.
    const COST_EFFECTS = new Set(['laborCost', 'foodNeed', 'dryFoodNeed', 'migrationCost', 'wetMigration', 'deathRate', 'tradeLoss', 'constructionCost']);
    function traitValence(effects: Record<string, number>) {
        let positive = false, negative = false;
        for (const [key, value] of Object.entries(effects)) {
            if (!value)
                continue;
            if (key === 'autonomy') {
                positive = true;
                negative = true;
                continue;
            }
            const benefit = COST_EFFECTS.has(key) || key.endsWith('Need') ? -value : value;
            if (benefit > 0)
                positive = true;
            else
                negative = true;
        }
        return positive && negative ? 'mixed' : negative ? 'negative' : 'positive';
    }
    const TRAIT_ENTRIES: [string, string, string, string, string, Record<string, number>, string[]?][] = [
        ['river_trade', '河运传统', 'culture', '生计与交通', '沿河出行速度提高25%。', { riverTravel: .25 }],
        ['mountain_routes', '山路传统', 'culture', '生计与交通', '山地通行能力提高50%。', { mountainTravel: .5 }],
        ['local_autonomy', '地方自治', 'culture', '制度与认同', '异文化治理摩擦降低，中央直接触达降低12.5%。', { autonomy: .5 }, ['legalist']],
        ['cultural_exchange', '兼收并蓄', 'culture', '制度与认同', '陆路文化接触强度提高45%；代价：抵抗文化转变的能力降低10%。', { culturalExchange: .45, culturalResistance: -.1 }, ['insular']],
        ['pastoralists', '逐水草居', 'culture', '生计与交通', '干旱地区粮食劳动产出提高15%。', { dryFoodOutput: .15 }],
        ['terrace_farming', '梯田耕作', 'culture', '生计与交通', '山地粮食劳动产出提高15%。', { mountainFoodOutput: .15 }],
        ['irrigation', '水利协作', 'culture', '生计与交通', '沿河地区粮食劳动产出提高15%。', { riverFoodOutput: .15 }],
        ['granaries', '储运经验', 'culture', '生计与交通', '粮食运输损失降低15%，不额外生成库存。', { tradeLoss: -.15 }],
        ['mercantile', '商旅传统', 'culture', '生计与交通', '陆路粮食运输容量提高20%。', { tradeCapacity: .2 }],
        ['craft_guilds', '工匠行会', 'culture', '生计与交通', '单位生产劳动成本降低10%；代价：行会限制使陆路粮食运输容量降低10%。', { laborCost: -.1, tradeCapacity: -.1 }],
        ['martial', '尚武风俗', 'culture', '战争与边防', '攻击和防御能力提高5%；代价：军事训练占用劳力，粮食劳动产出降低8%。', { combat: .05, foodOutput: -.08 }],
        ['defensive', '守土有责', 'culture', '战争与边防', '防御能力提高10%；代价：离乡义务约束使迁徙折算成本提高10%。', { defense: .1, migrationCost: .1 }],
        ['expansionist', '开疆精神', 'culture', '战争与边防', '攻击能力提高8%；代价：治理触达能力降低5%。', { attack: .08, governance: -.05 }],
        ['legalist', '成文律法', 'culture', '制度与认同', '治理触达能力提高10%。', { governance: .1 }, ['local_autonomy']],
        ['pluralism', '多元共处', 'culture', '制度与认同', '异文化与异教治理摩擦降低20%。', { tolerance: .2 }],
        ['oral_history', '口述传承', 'culture', '制度与认同', '抵抗文化转变的能力提高15%；代价：向相邻人群传播文化认同的强度降低10%。', { culturalResistance: .15, assimilation: -.1 }],
        ['cosmopolitan', '文化交汇', 'culture', '制度与认同', '向相邻人群传播文化认同的强度提高20%。', { assimilation: .2 }, ['insular']],
        ['caravans', '商队组织', 'culture', '生计与交通', '迁徙折算成本降低15%。', { migrationCost: -.15 }, ['travel_taboos']],
        ['communal', '公社互助', 'culture', '制度与认同', '人均食物需求降低5%。', { foodNeed: -.05 }, ['wasteful']],
        ['fort_builders', '筑垒传统', 'culture', '战争与边防', '要塞建设所需劳动降低20%。', { constructionCost: -.2 }],
        ['insular', '闭塞乡俗', 'culture', '制度与认同', '陆路文化接触强度降低25%，陆路粮食运输容量降低15%。', { culturalExchange: -.25, tradeCapacity: -.15 }, ['cultural_exchange', 'cosmopolitan']],
        ['wasteful', '奢靡风气', 'culture', '生计与交通', '人均食物需求提高15%，单位生产劳动成本提高10%。', { foodNeed: .15, laborCost: .1 }, ['communal']],
        ['bureaucratic', '冗官繁文', 'culture', '制度与认同', '治理触达能力降低15%，要塞建设所需劳动提高15%。', { governance: -.15, constructionCost: .15 }],
        ['travel_taboos', '行旅禁忌', 'culture', '生计与交通', '陆地出行速度降低15%，迁徙折算成本提高15%。', { travelSpeed: -.15, migrationCost: .15 }, ['caravans']],
        ['missionary', '传教传统', 'religion', '传播与信仰', '向邻区传播信仰的强度提高20%；代价：传教占用劳力，粮食劳动产出降低5%。', { religiousSpread: .2, foodOutput: -.05 }],
        ['pilgrimage', '朝圣传统', 'religion', '传播与信仰', '与本教圣地相连的陆路信仰接触提高25%。', { pilgrimage: .25 }],
        ['syncretism', '信仰融合', 'religion', '传播与信仰', '传教强度提高10%；代价：抵抗改宗能力降低15%。', { religiousSpread: .1, religiousResistance: -.15 }, ['orthodoxy']],
        ['orthodoxy', '正统守护', 'religion', '传播与信仰', '抵抗改宗的能力提高25%；代价：入教要求严格，向邻区传教强度降低10%。', { religiousResistance: .25, religiousSpread: -.1 }, ['syncretism', 'sectarian_disputes']],
        ['war_name', '以战之名', 'religion', '战争与圣地', '信徒参战时攻击和防御能力提高5%；代价：备战使粮食劳动产出降低5%。', { combat: .05, foodOutput: -.05 }, ['pacifism']],
        ['great_holy_war', '大圣战', 'religion', '战争与圣地', '解锁大圣战：有陆路目标与供养时出征，实际夺取异教土地后建立宗教国家；可能失败。', { holyWar: 1 }, ['pacifism']],
        ['earthly_kingdom', '地上天国', 'religion', '战争与圣地', '符合圣城、发展阶段等条件的政权转为宗教国家的概率提高100%（概率翻倍）；不改变大圣战。', { theocracyChance: 1 }],
        ['pacifism', '和平誓约', 'religion', '战争与圣地', '攻击能力降低10%，异文化与异教治理摩擦降低30%；不能发动大圣战。', { attack: -.1, tolerance: .3 }, ['war_name', 'great_holy_war']],
        ['warrior_orders', '护教武团', 'religion', '战争与圣地', '信徒防御能力提高10%。', { defense: .1 }, ['fatalism']],
        ['charity', '慈善布施', 'religion', '生活与秩序', '信徒基础死亡率降低5%。', { deathRate: -.05 }],
        ['asceticism', '苦修节制', 'religion', '生活与秩序', '信徒人均食物需求降低5%；代价：出生率降低5%。', { foodNeed: -.05, birthRate: -.05 }, ['ritual_feasts']],
        ['communal_rites', '家庭祝福', 'religion', '生活与秩序', '信徒出生率提高5%。', { birthRate: .05 }],
        ['sacred_law', '神圣律法', 'religion', '生活与秩序', '治理触达能力提高10%。', { governance: .1 }],
        ['sacred_groves', '丰穰祭仪', 'religion', '生活与秩序', '信徒粮食劳动产出提高5%。', { foodOutput: .05 }],
        ['hospices', '施医济病', 'religion', '生活与秩序', '基础死亡率降低10%，生产劳动成本提高5%。', { deathRate: -.1, laborCost: .05 }],
        ['temple_schools', '寺院学舍', 'religion', '生活与秩序', '生产劳动成本降低5%，治理触达能力提高5%；代价：办学供养使人均食物需求提高5%。', { laborCost: -.05, governance: .05, foodNeed: .05 }],
        ['ritual_feasts', '共宴礼仪', 'religion', '传播与信仰', '文化接触强度提高10%，食物需求提高5%。', { culturalExchange: .1, foodNeed: .05 }, ['asceticism']],
        ['ancestor_veneration', '敬祖守礼', 'religion', '传播与信仰', '抵抗文化转变提高15%，抵抗改宗提高10%。', { culturalResistance: .15, religiousResistance: .1 }],
        ['monastic_isolation', '静修共同体', 'religion', '生活与秩序', '粮食劳动产出提高5%，文化接触强度降低10%。', { foodOutput: .05, culturalExchange: -.1 }],
        ['sacred_markets', '圣地集市', 'religion', '生活与秩序', '信徒参与的陆路粮食运输容量提高15%。', { tradeCapacity: .15 }],
        ['guardians_holy', '守护圣约', 'religion', '战争与圣地', '防御能力提高8%，抵抗改宗提高10%。', { defense: .08, religiousResistance: .1 }],
        ['ritual_burden', '繁苛仪轨', 'religion', '生活与秩序', '粮食劳动产出降低10%，生产投入工时增加10%；两项叠加会进一步推高单位粮食成本。', { foodOutput: -.1, laborCost: .1 }],
        ['clergy_corruption', '神职腐败', 'religion', '生活与秩序', '抵抗改宗的能力降低20%，治理触达能力降低10%。', { religiousResistance: -.2, governance: -.1 }],
        ['fatalism', '消极宿命', 'religion', '生活与秩序', '粮食劳动产出降低10%，防御能力降低10%。', { foodOutput: -.1, defense: -.1 }, ['warrior_orders']],
        ['sectarian_disputes', '教派内耗', 'religion', '传播与信仰', '向邻区传教强度降低15%，抵抗改宗的能力降低15%。', { religiousSpread: -.15, religiousResistance: -.15 }, ['orthodoxy']],
        ['mountain_adapted', '山地适应', 'species', '环境适应', '山地通行能力提高50%。', { mountainTravel: .5 }],
        ['cold_adapted', '耐寒', 'species', '环境适应', '适宜温度下限降低10°C；代价：适宜温度上限也降低5°C。', { coldTolerance: 10, heatTolerance: -5 }],
        ['heat_adapted', '耐热', 'species', '环境适应', '适宜温度上限提高10°C；代价：适宜温度下限也提高5°C。', { heatTolerance: 10, coldTolerance: -5 }],
        ['wetland_adapted', '湿地步行', 'species', '环境适应', '迁入多雨地区时，迁徙折算成本降低15%。', { wetMigration: -.15 }],
        ['dry_adapted', '耐旱体质', 'species', '环境适应', '干旱地区人均食物需求降低15%。', { dryFoodNeed: -.15 }],
        ['hardy', '强健体魄', 'species', '生理天赋', '基础死亡率降低10%。', { deathRate: -.1 }, ['frail']],
        ['fecund', '繁衍旺盛', 'species', '生理天赋', '出生率提高10%；代价：抚育负担使人均食物需求提高5%。', { birthRate: .1, foodNeed: .05 }, ['slow_breeding']],
        ['long_lived', '长寿经验', 'species', '生理天赋', '生产劳动成本降低10%；代价：出生率降低5%。', { laborCost: -.1, birthRate: -.05 }],
        ['frugal', '低耗代谢', 'species', '生理天赋', '人均食物需求降低10%；代价：粮食劳动产出降低5%。', { foodNeed: -.1, foodOutput: -.05 }, ['ravenous']],
        ['vigorous', '强力肌群', 'species', '战斗与行动', '攻击和防御能力提高5%，食物需求提高5%。', { combat: .05, foodNeed: .05 }],
        ['keen_senses', '敏锐感官', 'species', '战斗与行动', '防御能力提高8%。', { defense: .08 }],
        ['enduring', '长途耐力', 'species', '战斗与行动', '迁徙折算成本降低15%。', { migrationCost: -.15 }],
        ['swift', '迅捷步伐', 'species', '战斗与行动', '陆地出行速度提高15%。', { travelSpeed: .15 }, ['clumsy']],
        ['strong_arms', '强壮劳作', 'species', '生理天赋', '粮食劳动产出提高10%，筑防劳动需求降低10%。', { foodOutput: .1, constructionCost: -.1 }],
        ['dexterous', '灵巧双手', 'species', '生理天赋', '生产劳动成本降低10%。', { laborCost: -.1 }, ['clumsy']],
        ['rapid_learning', '模仿学习', 'species', '认知与传承', '向邻区传播本群体文化认同的强度提高15%。', { assimilation: .15 }],
        ['cohesive', '群体记忆', 'species', '认知与传承', '抵抗文化转变的能力提高15%。', { culturalResistance: .15 }],
        ['regenerative', '快速恢复', 'species', '生理天赋', '基础死亡率降低15%，食物需求提高10%。', { deathRate: -.15, foodNeed: .1 }],
        ['nocturnal', '夜行优势', 'species', '战斗与行动', '攻击能力提高8%；代价：粮食劳动产出降低5%。', { attack: .08, foodOutput: -.05 }],
        ['high_altitude', '高地生存', 'species', '环境适应', '山地粮食劳动产出提高15%。', { mountainFoodOutput: .15 }],
        ['frail', '脆弱体质', 'species', '生理天赋', '基础死亡率提高20%，攻击和防御能力降低5%。', { deathRate: .2, combat: -.05 }, ['hardy']],
        ['slow_breeding', '繁育困难', 'species', '生理天赋', '出生率降低20%。', { birthRate: -.2 }, ['fecund']],
        ['ravenous', '高耗代谢', 'species', '生理天赋', '人均食物需求提高20%。', { foodNeed: .2 }, ['frugal']],
        ['water_saving', '储水体质', 'species', '资源需求', '体内可储水，人均用水需求降低 20%。', { waterNeed: -0.2 }, ['water_thirst']],
        ['water_thirst', '喜湿体质', 'species', '资源需求', '身体需要经常补水，人均用水需求提高 30%。', { waterNeed: 0.3 }, ['water_saving']],
        ['natural_coat', '皮毛御寒', 'species', '资源需求', '自带保温毛皮或树皮，衣着需求降低 25%。', { clothingNeed: -0.25 }, ['tailored_clothes']],
        ['tailored_clothes', '特制服装', 'species', '资源需求', '特殊体形需要额外衣料，衣着需求提高 20%。', { clothingNeed: 0.2 }, ['natural_coat']],
        ['light_shelter', '简居', 'species', '资源需求', '居所用料少，营建需求降低 20%。', { housingNeed: -0.2 }, ['sturdy_halls']],
        ['sturdy_halls', '厚墙深室', 'species', '资源需求', '居所多用厚重建材，营建需求提高 25%。', { housingNeed: 0.25 }, ['light_shelter']],
        ['heat_saving', '耐寒少暖', 'species', '资源需求', '对取暖依赖较低，燃料需求降低 20%。', { fuelNeed: -0.2 }, ['constant_warmth']],
        ['constant_warmth', '常年供暖', 'species', '资源需求', '居所需要额外供暖，燃料需求提高 25%。', { fuelNeed: 0.25 }, ['heat_saving']],
        ['handcraft', '徒手作业', 'species', '资源需求', '善用自身肢体劳作，生产工具需求降低 20%。', { toolsNeed: -0.2 }, ['tool_intensive']],
        ['tool_intensive', '精工器械', 'species', '资源需求', '依赖专门器械和配件，生产工具需求提高 25%。', { toolsNeed: 0.25 }, ['handcraft']],
        ['self_carrier', '自行负重', 'species', '资源需求', '能自行运送货物，运输物资需求降低 25%。', { transportNeed: -0.25 }, ['bulky_cargo']],
        ['bulky_cargo', '重载运输', 'species', '资源需求', '日常搬运依赖更多车船，运输物资需求提高 20%。', { transportNeed: 0.2 }, ['self_carrier']],
        ['natural_armor', '天然甲胄', 'species', '资源需求', '鳞甲或硬壳可护身，军备需求降低 20%。', { militaryNeed: -0.2 }, ['heavy_arms']],
        ['heavy_arms', '重型武备', 'species', '资源需求', '兵器与护具耗材多，军备需求提高 25%。', { militaryNeed: 0.25 }, ['natural_armor']],
        ['healing_tissue', '伤口自愈', 'species', '资源需求', '伤病消耗药材较少，医药需求降低 20%。', { healthNeed: -0.2 }, ['medical_care']],
        ['medical_care', '常需调养', 'species', '资源需求', '日常需要药材养护，医药需求提高 25%。', { healthNeed: 0.25 }, ['healing_tissue']],
        ['simple_taste', '崇尚质朴', 'species', '资源需求', '很少使用贵重饰物，奢侈品需求降低 25%。', { luxuryNeed: -0.25 }, ['treasure_hoard']],
        ['treasure_hoard', '珍宝收藏', 'species', '资源需求', '偏好金银与珍玩，奢侈品需求提高 40%。', { luxuryNeed: 0.4 }, ['simple_taste']],
        ['clumsy', '肢体笨拙', 'species', '战斗与行动', '单位生产劳动成本提高15%，陆地出行速度降低10%。', { laborCost: .15, travelSpeed: -.1 }, ['dexterous', 'swift']]
    ];
    const TRAITS = TRAIT_ENTRIES.map(([id, label, scope, group, description, effects, conflicts = []]) => Object.freeze({ id, label, scope, group, description, valence: traitValence(effects), effects: Object.freeze(effects), conflicts: Object.freeze(conflicts) }));
    // 宗教教义（仿 CK3）：每一类单选。效果与信条一样作用于信徒；heresy 改变异端出现的倾向，schism 改变教派分裂的倾向。
    // 宗教库里写了 doctrines 才按教义推演（含异端、教廷与教区）；旧存档的库没有这一项，按原规则逐位重现。
    const DOCTRINES = [
        { id: 'head', label: '信仰领袖', group: '教会体制', desc: '这个信仰有没有一位最高领袖，由谁担任。', options: [
                { id: 'spiritual', label: '属灵领袖', desc: '设独立于君主的最高宗座（教宗式），驻跸圣城，代代选立；圣城失守则流亡。', effects: { religiousResistance: .08 }, heresy: -.25 },
                { id: 'temporal', label: '世俗领袖', desc: '信仰领袖由一国君主兼任（哈里发式）：据有圣城、奉此教为国教的君主承袭领袖名号。', effects: { governance: .05, theocracyChance: .5 }, heresy: 0 },
                { id: 'none', label: '无信仰领袖', desc: '没有最高领袖，各地教团各自为政，教义解释分散。', effects: { tolerance: .08, religiousResistance: -.05 }, heresy: .35 }
            ] },
        { id: 'structure', label: '教会制度', group: '教会体制', desc: '教会在地上怎样组织：教区怎样划分、谁统属谁。', options: [
                { id: 'diocesan', label: '教区制', desc: '按法理王国设总主教区、按行政省设主教区，层层统属于宗座（无宗座时各总主教自治）。', effects: { religiousResistance: .05, governance: .03 }, heresy: -.15 },
                { id: 'patriarchal', label: '牧首制', desc: '各大国自设牧首区（自主教会），牧首彼此平等，首席牧首只有荣誉地位；国教会难以另立教派。', effects: { religiousSpread: .05 }, heresy: 0, schism: -.5 },
                { id: 'congregational', label: '会众制', desc: '各地会堂、神庙自治，长老或学者主持，没有上级教区。', effects: { tolerance: .05, religiousSpread: -.05 }, heresy: .25 },
                { id: 'monastic', label: '寺院宗门制', desc: '以大寺院与法脉为中心，各宗门自有住持传承，寺院领有田产。', effects: { foodOutput: .03, religiousResistance: .03 }, heresy: .1, schism: .3 },
                { id: 'folk', label: '民间祭祀', desc: '没有成体系的教会：家祠、村社与巫祝各自奉祀。', effects: { religiousSpread: -.1, culturalResistance: .05 }, heresy: .2 }
            ] },
        { id: 'theocracy', label: '神职身份', group: '圣职', desc: '神职人员是平信徒出身的执事，还是领有圣品、可以掌权的属灵阶层。', options: [
                { id: 'lay', label: '平信徒神职', desc: '神职由平信徒担任，不领封地、不得干政：几乎不会出现政教合一。', effects: { theocracyChance: -.8, tolerance: .05 }, heresy: 0 },
                { id: 'theocratic', label: '属灵神职', desc: '神职领有圣品与教产，可以出任官职、掌握政权：圣城之国容易政教合一。', effects: { theocracyChance: .6, religiousResistance: .05, governance: -.03 }, heresy: 0 }
            ] },
        { id: 'tenure', label: '圣职任期', group: '圣职', desc: '属灵身份授予之后能不能被剥夺。', options: [
                { id: 'fixed', label: '终身不可剥夺', desc: '圣职一经授予终身保有：教会稳固，但君主难以约束神职，地方神职易各行其是。', effects: { religiousResistance: .06, governance: -.04 }, heresy: .08 },
                { id: 'revocable', label: '可以剥夺', desc: '圣职可被罢免：上级（或君主）能整肃神职，教义更易统一。', effects: { governance: .05, religiousResistance: -.03 }, heresy: -.08 }
            ] },
        { id: 'appointment', label: '圣职任命权', group: '圣职', desc: '主教、住持等圣职由宗教自行任命，还是由世俗君主任命。', options: [
                { id: 'spiritual', label: '归宗教', desc: '由教会（宗座、牧首或长老会）任命：教义统一；有属灵领袖时会与强势君主爆发叙任权之争。', effects: { religiousResistance: .05 }, heresy: -.1 },
                { id: 'temporal', label: '归世俗', desc: '由君主任命：便于治理，但各国教会渐行渐远。', effects: { governance: .06, religiousSpread: -.03 }, heresy: .1, schism: .3 }
            ] },
        { id: 'function', label: '神职职能', group: '圣职', desc: '神职人员在社会上主要做什么。', options: [
                { id: 'alms', label: '布施与安抚', desc: '济贫、施医、调解纠纷。', effects: { deathRate: -.04, tolerance: .05 }, heresy: 0 },
                { id: 'control', label: '教化与管控', desc: '登记户口、主持教育与审判。', effects: { governance: .05, culturalResistance: .05 }, heresy: -.05 },
                { id: 'recruitment', label: '护教与征募', desc: '组织护教武装、号召信徒从军。', effects: { defense: .06, attack: .03, foodOutput: -.02 }, heresy: 0 }
            ] },
        { id: 'pluralism', label: '宗教多元', group: '信仰与社会', desc: '怎样看待异教与本教内的异见。', options: [
                { id: 'fundamentalist', label: '原教旨', desc: '异教与异端一概不容：抵抗改宗强，异端一旦出现会被严厉镇压。', effects: { religiousResistance: .15, tolerance: -.2 }, heresy: -.05, suppress: 1 },
                { id: 'righteous', label: '正统', desc: '承认同源的信仰，排斥异教；异端会被慢慢纠正。', effects: { religiousResistance: .05 }, heresy: 0, suppress: .4 },
                { id: 'pluralistic', label: '多元', desc: '诸教并存：异教治理摩擦小，但本教异见众多、少有镇压。', effects: { tolerance: .2, religiousResistance: -.1 }, heresy: .15, suppress: 0 }
            ] },
        { id: 'celibacy', label: '神职婚姻', group: '信仰与社会', desc: '神职人员能否婚娶。', options: [
                { id: 'celibate', label: '独身', desc: '神职不婚，教产不入私家。', effects: { religiousResistance: .03 }, heresy: 0 },
                { id: 'married', label: '可以婚娶', desc: '神职可成家，圣职常父子相传。', effects: { religiousSpread: .03 }, heresy: .03 }
            ] },
        { id: 'marriage', label: '婚姻形制', group: '信仰与社会', desc: '信徒的婚姻习俗。', options: [
                { id: 'monogamy', label: '一夫一妻', desc: '只许一位配偶。', effects: {}, heresy: 0 },
                { id: 'concubinage', label: '可以纳妾', desc: '正妻之外可纳妾室。', effects: { birthRate: .03 }, heresy: 0 },
                { id: 'polygamy', label: '一夫多妻', desc: '可娶多位妻子；代价：供养负担使人均食物需求提高 2%。', effects: { birthRate: .05, foodNeed: .02 }, heresy: 0 }
            ] }
    ].map(d => Object.freeze({ ...d, options: Object.freeze(d.options.map(o => Object.freeze({ ...o, effects: Object.freeze(o.effects) }))) }));
    const DOCTRINE_BY_ID = new Map(DOCTRINES.map(d => [d.id, d]));
    // 按宗教类型给的默认教义：旧的自定义库、没写教义的库打开编辑器时以此为起点
    const DOCTRINE_DEFAULTS: any = {
        monotheist: { head: 'spiritual', structure: 'diocesan', theocracy: 'theocratic', tenure: 'fixed', appointment: 'spiritual', function: 'alms', pluralism: 'righteous', celibacy: 'celibate', marriage: 'monogamy' },
        dualist: { head: 'spiritual', structure: 'diocesan', theocracy: 'theocratic', tenure: 'fixed', appointment: 'spiritual', function: 'control', pluralism: 'righteous', celibacy: 'married', marriage: 'monogamy' },
        polytheist: { head: 'none', structure: 'congregational', theocracy: 'theocratic', tenure: 'fixed', appointment: 'spiritual', function: 'alms', pluralism: 'pluralistic', celibacy: 'married', marriage: 'concubinage' },
        dharmic: { head: 'none', structure: 'monastic', theocracy: 'theocratic', tenure: 'fixed', appointment: 'spiritual', function: 'alms', pluralism: 'pluralistic', celibacy: 'celibate', marriage: 'monogamy' },
        ancestral: { head: 'none', structure: 'folk', theocracy: 'lay', tenure: 'fixed', appointment: 'temporal', function: 'control', pluralism: 'righteous', celibacy: 'married', marriage: 'polygamy' },
        shamanic: { head: 'none', structure: 'folk', theocracy: 'lay', tenure: 'revocable', appointment: 'spiritual', function: 'recruitment', pluralism: 'pluralistic', celibacy: 'married', marriage: 'polygamy' },
        philosophy: { head: 'none', structure: 'folk', theocracy: 'lay', tenure: 'revocable', appointment: 'temporal', function: 'control', pluralism: 'pluralistic', celibacy: 'married', marriage: 'concubinage' }
    };
    function doctrineDefaults(type: any) { return { ...(DOCTRINE_DEFAULTS[type] || DOCTRINE_DEFAULTS.polytheist) }; }
    function doctrineOption(doctrines: any, id: any): any { const d = DOCTRINE_BY_ID.get(id); if (!d)
        return null; const v = doctrines && doctrines[id]; return d.options.find(o => o.id === v) || null; }
    // 教义的合计：heresy（异端倾向）、schism（分派倾向）、suppress（镇压力度）
    function doctrineSum(def: any, key: any) { let s = 0; if (!def || !def.doctrines)
        return s; for (const d of DOCTRINES) {
        const o = doctrineOption(def.doctrines, d.id);
        if (o && o[key])
            s += o[key];
    } return s; }
    const TRAIT_BY_ID = new Map(TRAITS.map(t => [t.id, t]));
    const EFFECT_KEYS = Object.freeze([...new Set(TRAITS.flatMap(t => Object.keys(t.effects)).concat(DOCTRINES.flatMap(d => d.options.flatMap(o => Object.keys(o.effects)))))]);
    const ZERO = Object.freeze(Object.fromEntries(EFFECT_KEYS.map(k => [k, 0]))), effectCache = new WeakMap();
    function effects(def: any) {
        if (!def)
            return ZERO;
        const cached = effectCache.get(def);
        if (cached && cached.traits === def.traits && cached.doctrines === def.doctrines)
            return cached.value;
        const result = { ...ZERO };
        for (const v of def.traits || []) {
            const t = TRAIT_BY_ID.get(v.id);
            if (!t)
                throw Error('未知词条：' + v.id);
            for (const [k, n] of Object.entries(t.effects))
                result[k] += n * v.strength;
        }
        if (def.doctrines)
            for (const d of DOCTRINES) {
                const o = doctrineOption(def.doctrines, d.id);
                if (o)
                    for (const [k, n] of Object.entries(o.effects) as [string, any][])
                        result[k] += n;
            }
        const value = Object.freeze(result);
        effectCache.set(def, { traits: def.traits, doctrines: def.doctrines, value });
        return value;
    }
    function combine(...defs: any[]) { const result = { ...ZERO }; for (const d of defs) {
        const e = effects(d);
        for (const k of EFFECT_KEYS)
            result[k] += e[k];
    } return result; }
    // Hot path (called per population group every tick): same result as Math.max(min, Math.min(max, 1 + value)), NaN included.
    function multiplier(value: number, min = .1, max = 3) {
        const v = 1 + value;
        return v > max ? max : v < min ? min : v;
    }
    // 人均基准。在粮食账中还会按地区气候、文化和信仰调节食量。
    function needFactor(s: Pick<PlanetSpecies, 'foodNeed' | 'traits'>, need: ResourceNeed): number {
        const base = need === 'food' ? s.foodNeed : 1;
        return base * multiplier(effects(s)[need + 'Need']);
    }
    const people = [
        { id: 'human', label: '人类', description: '体格与食量均衡的种族，天赋由你选择；可形成不同文化与信仰。', color: [165, 119, 65], temperature: [-5, 32], mountainMobility: 1, foodNeed: 1, traits: [] },
        { id: 'elf', label: '精灵', description: '体态轻盈、长耳而感官敏锐的种族。食量较小，行动迅捷，精细劳作成本较低，繁衍较慢。', color: [96, 160, 132], temperature: [-2, 30], mountainMobility: 1, foodNeed: .85, traits: [{ id: 'long_lived', strength: 1 }, { id: 'keen_senses', strength: 1 }, { id: 'light_shelter', strength: 1 }, { id: 'water_saving', strength: 1 }, { id: 'dexterous', strength: 1 }, { id: 'swift', strength: 1 }, { id: 'slow_breeding', strength: 1 }] },
        { id: 'orc', label: '兽人', description: '身躯强健、肌肉发达的种族。力量有利于战斗、耕作和筑防，也需要更多食物。', color: [131, 145, 82], temperature: [-8, 36], mountainMobility: 1.1, foodNeed: 1.25, traits: [{ id: 'vigorous', strength: 1 }, { id: 'strong_arms', strength: 1 }, { id: 'heavy_arms', strength: 1 }, { id: 'tailored_clothes', strength: 1 }, { id: 'hardy', strength: 1 }] },
        { id: 'dwarf', label: '矮人', description: '身形矮壮、双手灵巧的种族。耐寒，擅长山地行走和高地谋生；食量较大，繁衍较慢。', color: [121, 83, 50], temperature: [-15, 28], mountainMobility: 1.35, foodNeed: 1.1, traits: [{ id: 'mountain_adapted', strength: 1 }, { id: 'dexterous', strength: 1 }, { id: 'heat_saving', strength: 1 }, { id: 'tool_intensive', strength: 1 }, { id: 'sturdy_halls', strength: 1 }, { id: 'high_altitude', strength: 1 }, { id: 'slow_breeding', strength: 1 }] },
        { id: 'goblin', label: '地精', description: '身形小巧、食量较低的种族。繁衍旺盛，有夜行攻击天赋；体质脆弱，粮食劳动产出偏低。', color: [123, 167, 49], temperature: [0, 36], mountainMobility: 1, foodNeed: .65, traits: [{ id: 'fecund', strength: 1 }, { id: 'frugal', strength: 1 }, { id: 'light_shelter', strength: 1 }, { id: 'medical_care', strength: 1 }, { id: 'nocturnal', strength: 1 }, { id: 'frail', strength: 1 }] }
    ];
    // Ages use biological Earth years (365.25 days of 24 h); Life converts world years explicitly.
    const LIFE_DEFAULTS = Object.freeze({ maturity: 18, oldAge: 60, maximum: 110, infantMortality: .035, adultMortality: .004, oldAgeMortality: .035 });
    const HUMAN_LIFE_REF = 0.6 * LIFE_DEFAULTS.oldAge + 0.25 * LIFE_DEFAULTS.maximum + 0.15 * LIFE_DEFAULTS.maturity;
    // 以人类寿命（1.0×）为基准计算物种王朝周期倍率；支持所有预设及玩家自定义物种的寿命参数，并随星球公转年长度折算。
    function dynastyScale(life?: Partial<PlanetSpecies['life']> | null, biologicalYear = 1): number {
        const L = life || LIFE_DEFAULTS;
        const m = Number.isFinite(L.maturity) && (L.maturity as number) > 0 ? (L.maturity as number) : LIFE_DEFAULTS.maturity;
        const o = Number.isFinite(L.oldAge) && (L.oldAge as number) > 0 ? (L.oldAge as number) : LIFE_DEFAULTS.oldAge;
        const x = Number.isFinite(L.maximum) && (L.maximum as number) > 0 ? (L.maximum as number) : LIFE_DEFAULTS.maximum;
        const eff = 0.6 * o + 0.25 * x + 0.15 * m;
        const rawBio = Number.isFinite(biologicalYear) && biologicalYear > 0 ? biologicalYear : 1;
        const bio = Math.min(3.0, Math.max(0.35, rawBio));
        const ratio = (eff / HUMAN_LIFE_REF) / bio;
        return Math.min(8.5, Math.max(0.30, Math.pow(Math.max(0.05, ratio), 0.93)));
    }
    const LIFE_PRESETS: Record<string, PlanetSpecies['life']> = {
        human: LIFE_DEFAULTS,
        elf: { maturity: 40, oldAge: 220, maximum: 420, infantMortality: .012, adultMortality: .0012, oldAgeMortality: .009 },
        orc: { maturity: 15, oldAge: 48, maximum: 85, infantMortality: .03, adultMortality: .005, oldAgeMortality: .045 },
        dwarf: { maturity: 25, oldAge: 130, maximum: 240, infantMortality: .02, adultMortality: .002, oldAgeMortality: .018 },
        goblin: { maturity: 12, oldAge: 38, maximum: 70, infantMortality: .045, adultMortality: .007, oldAgeMortality: .06 }
    };
    const SPACES={surface:'地表',cave:'地下',seabed:'海底'};
    function spaces(s: { id: string; spaces?: string[] }) {
        if(s.spaces!==undefined)return s.spaces;
        if(s.id==='human')return ['surface','cave','seabed'];
        if(s.id==='dwarf'||s.id==='goblin')return ['surface','cave'];
        return ['surface'];
    }
    const HABITATS: Record<string, string> = {
        mountain: '山地', valley: '河谷', coast: '浅海', salt: '盐湖',
        forest: '森林', plain: '草原', cave: '洞穴', seabed: '海底'
    };
    const SPECIES_USES: Record<string, string> = {
        gather: '野外采集',
        hunt: '狩猎', herd: '畜牧繁育', fish: '水域捕捞'
    };
    const SPECIES: PlanetSpecies[] = people.map(p => ({
        ...p, life: { ...LIFE_PRESETS[p.id] }, spaces: spaces(p), intelligent: true, magical: false,
        kingdom: 'animal', taxon: '人形类', habitats: [], resourceEnabled: false, uses: [], cultures: []
    }));
    SPECIES.push({
        ...SPECIES[0], id: 'dragon', label: '龙', taxon: '龙类', spaces: ['surface','cave'],
        description: '大多独守巢穴，部分旅居异国，少数会聚居并建立龙庭。', color: [174, 74, 52],
        foodNeed: 1.8, mountainMobility: 1.6, temperature: [-15, 42],
        life: { maturity: 60, oldAge: 500, maximum: 950, infantMortality: .01, adultMortality: .0008, oldAgeMortality: .006 },
        traits: [{ id: 'strong_arms', strength: 1 }, { id: 'slow_breeding', strength: 1 }, { id: 'natural_armor', strength: 1 }, { id: 'self_carrier', strength: 1 }, { id: 'treasure_hoard', strength: 1 }],
        cultures: [
            { id: '*', label: '守巢', weight: 70, mode: 'solitary', settlement: 0, founding: 0, exclusive: false, faiths: [] },
            { id: '*', label: '旅居', weight: 25, mode: 'guest', settlement: 65, founding: 0, exclusive: false, faiths: [] },
            { id: '*', label: '龙庭', weight: 5, mode: 'settled', settlement: 90, founding: 80, exclusive: false, faiths: [] }
        ]
    }, {
        ...SPECIES[0], id: 'treant', label: '树人', kingdom: 'other', taxon: '乔木', spaces: ['surface'],
        description: '在林地定居的智慧植物，寿命长，成长缓慢。', color: [71, 117, 77],
        temperature: [-2, 32], foodNeed: .65, mountainMobility: .7,
        life: { maturity: 80, oldAge: 600, maximum: 1200, infantMortality: .02, adultMortality: .0006, oldAgeMortality: .004 },
        traits: [{ id: 'regenerative', strength: 1 }, { id: 'slow_breeding', strength: 1 }, { id: 'natural_coat', strength: 1 }, { id: 'water_thirst', strength: 1 }, { id: 'healing_tissue', strength: 1 }], cultures: []
    });
    // 每个预设只列限制该物种的因子。具体生产方式的选址由资源来源另行约束。
    function band(factor: string, min: number, idealMin: number, idealMax: number, max: number): ResourcePreference {
        return { factor, min, idealMin, idealMax, max };
    }
    const niches: Record<string, ResourcePreference[]> = {
        boar: [band('forest', 4, 35, 100, 100)],
        hare: [band('pasture', 3, 38, 100, 100)],
        horse: [band('openness', 12, 56, 100, 100), band('moisture', 0, 0, 35, 90)],
        cattle: [band('pasture', 8, 55, 100, 100), band('winterForage', 0, 22, 100, 100)],
        sheep: [band('winterForage', 0, 12, 100, 100)],
        pig: [band('forest', 3, 45, 100, 100)],
        riverfish: [band('inlandWater', 0, 100, 100, 100)],
        pearl: [band('iceMonths', 0, 0, 0, 3)],
    };
    function natural(id: string, label: string, kingdom: PlanetSpecies['kingdom'], taxon: string,
                     habitats: string[], uses: string[], temperature: number[], color: [number, number, number],
                     origin?: PlanetSpecies['origin'], magical = false) {
        const spaces = new Set(habitats.map(h => h === 'cave' || h === 'seabed' ? h : 'surface'));
        SPECIES.push({
            id, label, kingdom, taxon, temperature, spaces: [...spaces], habitats, resourceEnabled: true, uses,
            ...(origin && { origin }),
            ...(niches[id] && { environment: niches[id] }),
            color,
            intelligent: false, magical, cultures: [], mountainMobility: 1, foodNeed: 1, life: { ...LIFE_DEFAULTS }, traits: []
        });
    }
    natural('horse', '马', 'animal', '马科', ['plain','valley'], ['herd'], [-12, 31], [111, 68, 72]);
    natural('goat', '山羊', 'animal', '牛科', ['mountain','valley','forest','plain'], ['herd'], [-10, 35], [129, 127, 111]);
    natural('sheep', '绵羊', 'animal', '牛科', ['plain','mountain','valley'], ['herd'], [-12, 29], [187, 171, 147]);
    natural('cattle', '牛', 'animal', '牛科', ['valley','plain'], ['herd'], [-6, 32], [173, 104, 79]);
    natural('pig', '猪', 'animal', '猪科', ['forest','valley'], ['herd'], [0, 32], [207, 125, 128]);
    natural('windhoof', '风蹄兽', 'animal', '奇兽', ['plain'], ['herd'], [-15, 35], [118, 101, 172], 'single', true);
    natural('deer', '鹿', 'animal', '鹿科', ['forest','plain','mountain'], ['hunt'], [-17, 34], [214, 133, 75]);
    natural('boar', '野猪', 'animal', '猪科', ['forest','mountain'], ['hunt'], [-6, 34], [118, 78, 62]);
    natural('hare', '野兔', 'animal', '兔科', ['plain','mountain'], ['hunt'], [-15, 32], [178, 148, 101]);
    natural('bee', '蜜蜂', 'animal', '昆虫', ['forest','valley','plain'], ['gather'], [5, 36], [217, 139, 31]);
    natural('riverfish', '淡水鱼', 'animal', '鱼类', ['valley'], ['fish'], [0, 35], [48, 132, 165]);
    natural('seafish', '海鱼', 'animal', '鱼类', ['coast','seabed'], ['fish'], [-2, 32], [52, 89, 148]);
    natural('pearl', '珍珠贝', 'animal', '贝类', ['coast','seabed'], ['fish'], [12, 31], [161, 148, 191]);
    natural('mushroom', '食用菌', 'fungus', '蕈菌', ['forest','cave'], ['gather'], [0, 30], [149, 85, 119]);
    function strength(def: { traits?: readonly { id: string; strength: number }[] } | undefined, id: string) {
        return def?.traits?.find(t => t.id === id)?.strength ?? 0;
    }
    const RESERVED_IDS = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);
    const CATEGORIES = ['agrarian', 'pastoral', 'maritime', 'highland', 'tribal', 'new-world'];
    const RELIGION_TYPES = ['monotheist', 'dualist', 'polytheist', 'dharmic', 'ancestral', 'shamanic', 'philosophy'];
    const RELIGION_SPREADS = ['missionary', 'ethnic', 'syncretic'];
    const FAMILIES = ['sinitic', 'japanese', 'korean', 'germanic', 'latin', 'romance', 'slavic', 'steppe', 'persian', 'arabic', 'indic', 'malay', 'celtic', 'finnic', 'arctic'];
    const NAME_KEYS = ['states', 'provinces', 'cities', 'mountains', 'rivers', 'lakes', 'seas', 'regions', 'streets'];
    const TITLE_KEYS = ['monarchy', 'duchy', 'empire', 'republic', 'city', 'cityRepublic', 'nomadic', 'nomadEmpire', 'chiefdom', 'league', 'jimi', 'nomad', 'tribal', 'primitive', 'tribe', 'clan', 'vassal', 'colony', 'theocracy'];
    const RULER_KEYS = ['chief', 'city', 'king', 'empire', 'nomad', 'nomadEmpire', 'republic', 'vassal', 'colony', 'rebel'];
    const ORG_KEYS = ['chief', 'city', 'king', 'empire', 'feudal', 'clan', 'central', 'nomad', 'republic', 'theo', 'vassal', 'colony', 'rebel'];
    function object(value: unknown, field: string) { if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error(field + ' 必须为对象'); }
    function keys(value: object, allowed: readonly string[], field: string) {
        object(value, field);
        for (const key of Object.keys(value))
            if (!allowed.includes(key))
                throw Error(field + ' 包含未知字段：' + key);
    }
    function text(value: unknown, field: string) { if (typeof value !== 'string')
        throw Error(field + ' 必须为文本'); }
    function list(value: unknown, field: string) {
        if (!Array.isArray(value) || value.some(v => typeof v !== 'string' || !v.trim()))
            throw Error(field + ' 必须为非空文本组成的列表');
    }
    function listFields(value: object, allowed: readonly string[], field: string) { keys(value, allowed, field); for (const [k, v] of Object.entries(value))
        list(v, field + '.' + k); }
    function textFields(value: object, allowed: readonly string[], field: string) { keys(value, allowed, field); for (const [k, v] of Object.entries(value))
        text(v, field + '.' + k); }
    function enumField(v: unknown, options: readonly string[], field: string) {
        if (typeof v !== 'string' || !options.includes(v)) throw Error(field + ' 无效');
    }
    const CITY_OPTIONS = {
        tradition: ['auto', 'east', 'jiangnan', 'shancheng', 'japanese', 'korean', 'west', 'mediterranean', 'slavic', 'celtic', 'boreal', 'fjord', 'arctic', 'steppe', 'iranian', 'mideast', 'southasian', 'swahili', 'archipelago', 'sylvan', 'astral', 'dwarven'],
        plan: ['auto', 'axial', 'grid', 'organic', 'radial', 'maze'],
        wall: ['auto', 'rect', 'follow', 'round', 'bastion', 'none'],
        moat: ['auto', 'water', 'ditch', 'none'],
        orient: ['auto', 'south', 'terrain'],
        gates: ['auto', '3', '4', 'many'],
        core: ['auto', 'yamen', 'palace', 'castle', 'cathedral', 'mosque', 'forum', 'temple', 'none'],
        suburb: ['auto', 'ribbon', 'none']
    };
    function cultureExtension(x: any) {
        keys(x, ['family', 'people', 'regnal', 'house', 'succession', 'ruler', 'gov', 'rebel', 'places', 'titles', 'city'], '文化扩展');
        if (x.city !== undefined) {
            keys(x.city, [...Object.keys(CITY_OPTIONS), 'wallFrom'], '城市规划');
            for (const [key, values] of Object.entries(CITY_OPTIONS))
                if (x.city[key] !== undefined)
                    enumField(x.city[key], values, '城市规划 city.' + key);
            const raw = x.city.wallFrom;
            const n = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
            if (n !== undefined && n !== '' && (!Number.isSafeInteger(n) || n <= 0))
                throw Error('筑城人口门槛请填写大于 0 的整数，或留空');
        }
        if (x.family !== undefined && x.family !== '')
            enumField(x.family, FAMILIES, '文化族系');
        if (x.regnal !== undefined && x.regnal !== '')
            enumField(x.regnal, ['number', 'temple', 'plain'], '君主名号');
        if (x.succession !== undefined && x.succession !== '')
            enumField(x.succession, ['state', 'house'], '王朝格式');
        if (x.house !== undefined)
            text(x.house, '王朝名称格式');
        if (x.people !== undefined) {
            keys(x.people, ['surnames', 'given', 'twoChar'], '人名');
            for (const k of ['surnames', 'given'])
                if (x.people[k] !== undefined)
                    list(x.people[k], '人名.' + k);
            if (x.people.twoChar !== undefined && (!Number.isFinite(x.people.twoChar) || x.people.twoChar < 0 || x.people.twoChar > 1))
                throw Error('双字人名比例无效');
        }
        if (x.ruler !== undefined)
            textFields(x.ruler, RULER_KEYS, '君主称谓');
        if (x.gov !== undefined) {
            keys(x.gov, ['style', 'minister', 'org', 'politics'], '政府组织');
            if (x.gov.politics !== undefined) G.Institutions.validate(x.gov.politics);
            if (x.gov.style !== undefined && x.gov.style !== '')
                enumField(x.gov.style, ['bureaucratic', 'feudal', 'tribal', 'mercantile', 'temple'], '政府风格');
            if (x.gov.minister !== undefined)
                text(x.gov.minister, '首席大臣称谓');
            if (x.gov.org !== undefined)
                textFields(x.gov.org, ORG_KEYS, '官制');
        }
        if (x.rebel !== undefined) {
            keys(x.rebel, ['style', 'fmt', 'symbols'], '起义名号');
            if (x.rebel.style !== undefined && x.rebel.style !== '')
                enumField(x.rebel.style, ['symbol', 'place'], '起义命名方式');
            if (x.rebel.fmt !== undefined)
                text(x.rebel.fmt, '起义命名格式');
            if (x.rebel.symbols !== undefined)
                list(x.rebel.symbols, '起义象征');
        }
        if (x.places !== undefined)
            listFields(x.places, ['port', 'fort', 'pass'], '地名后缀');
        if (x.titles !== undefined)
            textFields(x.titles, ['vassal', 'colony', 'theocracy'], '附加称号');
    }
    const SPECIES_KINGDOMS: readonly PlanetSpecies['kingdom'][] = ['animal', 'fungus', 'other'];
    function canSetOrigin(intelligent: boolean, kingdom: string): boolean {
        return !intelligent && kingdom === 'animal';
    }
    function validateSpeciesProfile(s: PlanetSpecies) {
        if (typeof s.magical !== 'boolean')
            throw Error('请指定物种是否为魔法造物');
        if (typeof s.intelligent !== 'boolean' || typeof s.resourceEnabled !== 'boolean')
            throw Error('请指定智慧程度和是否可作为资源');
        if (s.magicAffinity !== undefined) {
            if (!s.intelligent) throw Error('魔法亲合度只适用于智慧物种');
            if (!Number.isInteger(s.magicAffinity) || s.magicAffinity < 0 || s.magicAffinity > 100)
                throw Error('魔法亲合度须为 0～100 的整数');
        }
        enumField(s.kingdom, SPECIES_KINGDOMS, '物种大类');
        if (s.origin !== undefined) {
            if (!canSetOrigin(s.intelligent, s.kingdom)) throw Error('物种起源只适用于非智慧动物');
            enumField(s.origin, ['multiple', 'single'], '起源方式');
        }
        if (typeof s.taxon !== 'string' || !s.taxon.trim() || s.taxon.length > 40)
            throw Error('物种细分需要 1～40 个字符');
        const choices = (values: string[], labels: Record<string,string>, name: string) => {
            list(values, name);
            if (new Set(values).size !== values.length || values.some(key => !Object.hasOwn(labels, key)))
                throw Error(name + '含有未知或重复选项');
        };
        if (s.environment !== undefined) {
            if (s.intelligent) throw Error('自然分布条件只适用于非智慧物种');
            ResourceRules.validateEnvironment(s.environment, true);
        }
        choices(s.habitats, HABITATS, '适生环境');
        choices(s.uses, SPECIES_USES, '生产方式');
        if (s.intelligent && (s.resourceEnabled || s.uses.length))
            throw Error('智慧物种不参与普通资源生产');
        if (s.resourceEnabled && (!s.habitats.length || !s.uses.length))
            throw Error('可作为资源的物种需选择适生环境与生产方式');
        if (s.habitats.some(h => !s.spaces.includes(h === 'cave' || h === 'seabed' ? h : 'surface')))
            throw Error('适生环境须位于已选生存空间内');
        if (!Array.isArray(s.cultures) || (!s.intelligent && s.cultures.length))
            throw Error('只有智慧物种可以设置文化倾向');
        const percent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
        const validId = (id: string) => typeof id === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(id) && !RESERVED_IDS.has(id);
        const unique = new Set<string>();
        for (const c of s.cultures) {
            keys(c, ['id','label','weight','mode','settlement','founding','exclusive','faiths'], '文化倾向');
            if (typeof c.label !== 'string' || !c.label.trim() || c.label.length > 100)
                throw Error('文化倾向名称需要 1～100 个字符');
            if (unique.has(c.label)) throw Error('文化倾向名称重复：' + c.label);
            unique.add(c.label);
            if (typeof c.exclusive !== 'boolean' || (c.id === '*' ? c.exclusive : !validId(c.id)))
                throw Error('专属文化需要指定文化库');
            enumField(c.mode, ['settled','guest','solitary','nomad'], '社会形态');
            if (![c.weight, c.settlement, c.founding].every(percent))
                throw Error('文化权重、聚落和建国概率须在 0～100 之间');
            if ((c.mode === 'guest' && c.founding) || (c.mode === 'solitary' && (c.settlement || c.founding)))
                throw Error('寄居不能独立建国，独居不能建立聚落或国家');
            if (!Array.isArray(c.faiths)) throw Error('初始宗教必须为列表');
            const faiths = new Set<string>();
            for (const f of c.faiths) {
                keys(f, ['id','weight'], '初始宗教');
                if (!validId(f.id) || faiths.has(f.id) || !percent(f.weight))
                    throw Error('初始宗教不能重复，权重须在 0～100 之间');
                faiths.add(f.id);
            }
            if (c.faiths.length && !c.faiths.some(f => f.weight > 0))
                throw Error('初始宗教权重不能全部为零');
        }
        if (s.cultures.length && !s.cultures.some(c => c.weight > 0))
            throw Error('文化倾向权重不能全部为零');
    }
    function validateLibrary(l: any, scope: string) {
        if (!l || typeof l !== 'object' || Array.isArray(l) || !['species', 'culture', 'religion'].includes(scope))
            throw Error('库定义无效');
        if (typeof l.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(l.id) || RESERVED_IDS.has(l.id))
            throw Error('库 ID 必须是稳定的字母数字标识');
        if (typeof l.label !== 'string' || !l.label.trim() || l.label.length > 100)
            throw Error('库名称需要 1～100 个字符');
        if (l.traits !== undefined && !Array.isArray(l.traits))
            throw Error('词条必须为列表');
        const seen = new Set();
        for (const t of l.traits || []) {
            if (!t || !TRAITS.some(d => d.id === t.id && d.scope === scope))
                throw Error('未知或不适用的词条：' + (t && t.id));
            if (seen.has(t.id))
                throw Error('重复词条：' + t.id);
            seen.add(t.id);
            if (t.strength !== 1)
                throw Error('库内词条为勾选制，强度必须为 1');
        }
        if ((scope === 'species' || l.color !== undefined) && (!Array.isArray(l.color) || l.color.length !== 3 || l.color.some((v: unknown) => typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255)))
            throw Error('颜色必须为三个 0～255 的整数');
        if (scope === 'culture') {
            enumField(l.cat, CATEGORIES, '文化类别');
            enumField(l.mode, ['realistic', 'historical', 'fantasy', 'custom'], '文化风格');
            if (l.style !== undefined && (!Number.isInteger(l.style) || l.style < 0))
                throw Error('文化风格编号无效');
            listFields(l.n, NAME_KEYS, '文化名称');
            if (l.t !== undefined)
                listFields(l.t, TITLE_KEYS, '国家后缀');
            if (l.c !== undefined)
                listFields(l.c, ['roots', 'prefixes', 'suffixes'], '组合词根');
            if (!Object.values(l.n).some((v: any) => v.length) && !(l.c && l.c.roots && l.c.roots.length))
                throw Error('文化库至少需要一类名称或词根');
            if (l.x !== undefined)
                cultureExtension(l.x);
        }
        if (scope === 'religion') {
            enumField(l.mode, ['realistic', 'fantasy'], '宗教风格');
            enumField(l.type, RELIGION_TYPES, '宗教类型');
            enumField(l.spread, RELIGION_SPREADS, '宗教传播方式');
            if (l.cats !== undefined) {
                list(l.cats, '适用文化');
                if (l.cats.some((c: any) => !CATEGORIES.includes(c)))
                    throw Error('适用文化类别无效');
            }
            listFields(l.names, ['faiths', 'suffix', 'branches', 'heresies', 'holy', 'pontiffs'], '宗教名称');
            if (l.doctrines !== undefined) {
                object(l.doctrines, '宗教教义');
                for (const [k, v] of Object.entries(l.doctrines)) {
                    const d = DOCTRINE_BY_ID.get(k);
                    if (!d)
                        throw Error('宗教教义包含未知类别：' + k);
                    if (!d.options.some(o => o.id === v))
                        throw Error('教义「' + d.label + '」的选项无效：' + v);
                }
                for (const d of DOCTRINES)
                    if (!(d.id in l.doctrines))
                        throw Error('教义「' + d.label + '」未选择');
            }
            if (!(l.names.faiths && l.names.faiths.length) && !(l.names.suffix && l.names.suffix.length))
                throw Error('宗教库至少需要教名或教名后缀');
            if (l.clergy !== undefined)
                textFields(l.clergy, ['head', 'priest', 'theocracy', 'ruler', 'archbishop', 'bishop'], '宗教神职');
            if (l.symbol !== undefined)
                text(l.symbol, '圣徽');
            if (l.relic !== undefined)
                text(l.relic, '圣物');
        }
        for (const t of l.traits || [])
            for (const id of TRAIT_BY_ID.get(t.id)!.conflicts)
                if (seen.has(id))
                    throw Error('互斥词条不能同时选择：' + TRAIT_BY_ID.get(t.id)!.label + '、' + TRAIT_BY_ID.get(id)!.label);
        if (scope === 'species') {
            const habitats: unknown = l.spaces;
            if (!Array.isArray(habitats)||!habitats.length||new Set(habitats).size!==habitats.length||
                habitats.some(k=>typeof k!=='string'||!Object.hasOwn(SPACES,k)))
                throw Error('生存空间至少选择地表、地下或海底中的一项，且不可重复');
            if (l.description !== undefined && (typeof l.description !== 'string' || l.description.length > 300))
                throw Error('物种简介必须为不超过 300 字符的文本');
            validateSpeciesProfile(l);
            if (!Array.isArray(l.temperature) || l.temperature.length !== 2 || l.temperature.some((v: unknown) => typeof v !== 'number' || !Number.isFinite(v) || v < -100 || v > 100) || l.temperature[0] >= l.temperature[1])
                throw Error('温度范围无效');
            for (const k of ['mountainMobility', 'foodNeed'])
                if (!Number.isFinite(l[k]) || l[k] < .5 || l[k] > 2)
                    throw Error(k + ' 必须在 0.5～2 之间');
            keys(l.life, ['maturity', 'oldAge', 'maximum', 'infantMortality', 'adultMortality', 'oldAgeMortality'], '种族成长与寿命');
            for (const k of ['maturity', 'oldAge', 'maximum'])
                if (!Number.isFinite(l.life[k]) || l.life[k] <= 0 || l.life[k] > 10000)
                    throw Error('成长与寿命年龄须在 0～10000 生理年之间');
            if (!(l.life.maturity < l.life.oldAge && l.life.oldAge < l.life.maximum))
                throw Error('成年年龄必须早于衰老年龄，衰老年龄必须早于寿命上限');
            for (const k of ['infantMortality', 'adultMortality', 'oldAgeMortality'])
                if (!Number.isFinite(l.life[k]) || l.life[k] < 0 || l.life[k] > 1)
                    throw Error('年龄死亡风险须在 0～1 之间');
        }
        return l;
    }
    // 权重只影响本族的抽取概率。勾选专属后，即使权重调到零，其他种族也不能占用。
    function exclusiveCultures(defs: readonly PlanetSpecies[]) {
        const owners = new Map<string, string>();
        for (const race of defs) for (const rule of race.cultures) {
            if (!rule.exclusive) continue;
            const owner = owners.get(rule.id);
            if (owner && owner !== race.id) throw Error('同一文化不能专属于多个智慧物种：' + rule.label);
            owners.set(rule.id, race.id);
        }
        return owners;
    }
    function cultureAccess(cfg: {speciesLibraries?: readonly PlanetSpecies[]; reservedCultures?: readonly string[]}) {
        const owners = exclusiveCultures(cfg.speciesLibraries ?? []);
        const reserved = new Set(cfg.reservedCultures);
        return (id: string, race: string) => !reserved.has(id) && (!owners.has(id) || owners.get(id) === race);
    }
    // 地理推演可以按发源地另选地名库（如新大陆），该库不一定是物种的社会倾向。
    // 编辑已有文明时保留这份地名；手绘新增文明仍须明确匹配倾向。
    function geographicCultureLibrary(race: PlanetSpecies, row?: { src?: string; libraryId?: string }) {
        if (!row?.libraryId || (row.src !== 'auto' && row.src !== 'edited') || !race.cultures.length) return;
        return race.cultures.some(c => c.weight > 0 && (c.id === '*' || c.id === row.libraryId)) ? undefined : row.libraryId;
    }
    function species(cfg: { speciesLibraries?: PlanetSpecies[] }, layer='surface'): PlanetSpecies[] {
        const defs = cfg.speciesLibraries === undefined ? [SPECIES[0]] : cfg.speciesLibraries;
        if (!Array.isArray(defs) || !defs.length)
            throw Error('至少选择一个智慧物种');
        const ids = new Set<string>();
        for (const l of defs) {
            validateLibrary(l, 'species');
            if (ids.has(l.id))
                throw Error('重复物种 ID：' + l.id);
            ids.add(l.id);
        }
        exclusiveCultures(defs);
        if (!defs.some(l => l.intelligent)) throw Error('至少选择一个智慧物种');
        return JSON.parse(JSON.stringify(defs.filter(l => l.intelligent && l.spaces.includes(layer))));
    }
    // 文明记录使用稳定的种族库 ID。人口账本的种族编号只在当前世界内有效。
    function cultureSpecies(libraries: readonly PlanetSpecies[], culture: {species: string; name: string}) {
        const k = libraries.findIndex(s => s.id === culture.species);
        if (k < 0) throw Error('请为文明「' + culture.name + '」选择一个已启用的地表种族。');
        return k;
    }
    G.HumanRules = { VERSION, TRAITS, DOCTRINES, DOCTRINE_DEFAULTS, doctrineDefaults, doctrineOption, doctrineSum, SPECIES, SPECIES_KINGDOMS, SPACES, HABITATS, SPECIES_USES, spaces, LIFE_DEFAULTS, dynastyScale, DEFAULT_MAGIC_AFFINITY, strength, validateLibrary, species, canSetOrigin, exclusiveCultures, cultureAccess, geographicCultureLibrary, cultureSpecies, effects, combine, multiplier, needFactor, EFFECT_KEYS };
})(typeof self !== 'undefined' ? self : this);
