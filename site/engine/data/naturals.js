/* 自然胜景原型库（1.6.8 · 物理与魔法地理）
 * 纯数据驱动：全部由地形 P、水文 Hy、气候 Cl 只读提取，不依赖硬编码地球地名。
 * 供 core/naturals.js（推演提取）、app/icons.js（团花版画徽章）与 app/map.js / main.js（展示与图例）共用。 */
(function (G) {
    'use strict';

    const NATURAL_CATS = {
        peak:    { id: 'peak',    name: '峰岳与火山', col: '#2a7c6f', accent: '#4a7d94', desc: '世界极峰、活火山与绝壁桌山' },
        water:   { id: 'water',   name: '水域与瀑布', col: '#246b82', accent: '#4fa3be', desc: '大瀑布、巨型大湖与特大三角洲' },
        canyon:  { id: 'canyon',  name: '峡谷与裂谷', col: '#8a5d3b', accent: '#b87d52', desc: '大河深切峡谷与大陆裂谷带' },
        coast:   { id: 'coast',   name: '海岸与岛礁', col: '#1f7a8c', accent: '#4bb2c2', desc: '热带大堡礁与天险海峡' },
        wild:    { id: 'wild',    name: '秘境与巨林', col: '#3b7a4a', accent: '#69a66f', desc: '瀚海大绿洲、极境冰川与原始巨林' },
        magic:   { id: 'magic',   name: '魔法地貌', col: '#624b94', accent: '#79c6bf', desc: '地脉交汇、浮空群岛、古灵森林与虚空裂隙' }
    };

    const NATURAL_PROTOS = [
        {
            id: 'nat-summit', name: '世界极峰', cat: 'peak', glyph: 'natPeak', col: '#3a6f85',
            quota: [3, 5], minSpacingKm: 1800, prestige: 95, holyAffinity: 0.85,
            suffix: '峰',
            desc: '{name}耸立于天地之间，海拔约 {elev} 米，常年积雪云雾缭绕，是这片大陆最巍峨的屏障。',
            legend: '当地历代旅人与诗篇皆言，峰顶直抵苍穹，晴日百里之外仍见银光耀目。'
        },
        {
            id: 'nat-volcano', name: '巨型活火山', cat: 'peak', glyph: 'natVolcano', col: '#b5452b',
            quota: [2, 4], minSpacingKm: 1600, prestige: 88, holyAffinity: 0.65,
            suffix: '火山',
            desc: '{name}坐落于地壳剧烈挤压的板块交界带，海拔约 {elev} 米，烟柱与炽岩塑造了周边肥沃而危险的火山土。',
            legend: '古籍载其数百年一怒，昼夜赤光映天，周边城邦既敬畏其毁灭之力，又贪恋其沃土丰饶。'
        },
        {
            id: 'nat-mesa', name: '绝壁桌山', cat: 'peak', glyph: 'natMesa', col: '#7c6244',
            quota: [1, 3], minSpacingKm: 1700, prestige: 76, holyAffinity: 0.45,
            suffix: '方山',
            desc: '{name}拔地千尺而顶平如削，四周绝壁如刀斧劈就，海拔约 {elev} 米，自古为险绝奇观。',
            legend: '传言绝壁之上别有洞天，凡人无路可攀，唯飞鸟与云气能至其巅。'
        },
        {
            id: 'nat-waterfall', name: '大瀑布', cat: 'water', glyph: 'natWaterfall', col: '#246b82',
            quota: [2, 4], minSpacingKm: 1500, prestige: 90, holyAffinity: 0.4,
            suffix: '瀑布',
            desc: '{name}由丰沛巨川骤然跌落台地而成，落差约 {drop} 米，水雾蒸腾成虹，轰鸣声闻数十里。',
            legend: '舟楫至此皆须弃舟登岸绕行，水雾终年不散，令岸边草木四季常青。'
        },
        {
            id: 'nat-greatlake', name: '巨型大湖', cat: 'water', glyph: 'natLake', col: '#1f6485', hasSiteView: false,
            quota: [2, 4], minSpacingKm: 1800, prestige: 84, holyAffinity: 0.35,
            suffix: '湖',
            desc: '{name}水域辽阔，面积约 {area} 平方公里，烟波浩渺宛如内陆沧海，润泽沿岸诸城渔盐之利。',
            legend: '沿岸舟师相传湖心水深莫测，风起时浪涌如海，晴日则水天一色。'
        },
        {
            id: 'nat-delta', name: '巨型三角洲', cat: 'water', glyph: 'natDelta', col: '#2d7a72',
            quota: [2, 3], minSpacingKm: 2000, prestige: 82, holyAffinity: 0.2,
            suffix: '三角洲',
            desc: '{name}由万里大河挟带亿万吨泥沙淤积入海而成，汊道纵横、沃野平畴，天然是航运与农耕的黄金枢纽。',
            legend: '河道百年一迁，沙洲生灭无常，却滋养出此域最繁华的港埠与水乡。'
        },
        {
            id: 'nat-canyon', name: '大峡谷', cat: 'canyon', glyph: 'natCanyon', col: '#945b36',
            quota: [2, 3], minSpacingKm: 1800, prestige: 89, holyAffinity: 0.4,
            suffix: '峡谷',
            desc: '{name}为奔腾大河历经亿万年深切高原所辟，两岸崖壁千仞、岩层斑斓，谷底水流湍急。',
            legend: '古来商旅望峡生畏，仅少数险峻栈道敢贴崖悬行，俯瞰谷底如临无底深渊。'
        },
        {
            id: 'nat-rift', name: '大陆裂谷', cat: 'canyon', glyph: 'natRift', col: '#7d503c',
            quota: [1, 2], minSpacingKm: 2200, prestige: 81, holyAffinity: 0.3,
            suffix: '裂谷',
            desc: '{name}沿板块张裂带延展数百里，断崖夹峙、湖泊如串珠嵌于谷底，是星球肌理裂开的一道巨痕。',
            legend: '博物学者视此谷为大地初分之证，谷中温泉沸涌、地气常年不绝。'
        },
        {
            id: 'nat-reef', name: '大堡礁海', cat: 'coast', glyph: 'natReef', col: '#1c808f',
            quota: [1, 3], minSpacingKm: 2200, prestige: 85, holyAffinity: 0.25,
            suffix: '珊瑚礁',
            desc: '{name}绵延于温暖碧透的浅海陆棚之上，珊瑚礁盘星罗棋布，海水由翠绿渐变为深靛，壮丽而暗藏险滩。',
            legend: '远洋海图皆以朱笔圈识此域，唯有熟谙潮汐水道的老舵手方敢穿行其间。'
        },
        {
            id: 'nat-strait', name: '天险海峡', cat: 'coast', glyph: 'natStrait', col: '#276782',
            quota: [2, 4], minSpacingKm: 1800, prestige: 83, holyAffinity: 0.2,
            suffix: '海峡',
            desc: '{name}扼守两大海域咽喉，两岸峭岬对峙，海流奔涌，历来是商船必经与兵家必争的海上锁钥。',
            legend: '传说昔日巨神劈山通海方成此道，凡握此海峡者，往往号令半壁海疆。'
        },
        {
            id: 'nat-oasis', name: '瀚海大绿洲', cat: 'wild', glyph: 'natOasis', col: '#4a854b',
            quota: [1, 3], minSpacingKm: 1800, prestige: 80, holyAffinity: 0.5,
            suffix: '绿洲',
            desc: '{name}藏身于千里黄沙深处，借暗河与雪山潜流涌泉成林，是横渡绝域商队的生命灯塔。',
            legend: '沙漠行旅称此地为“沙海明珠”，驼铃十日绝水之后见其翠影，无不伏地拜谢。'
        },
        {
            id: 'nat-forest', name: '太古巨林 / 极境冰川', cat: 'wild', glyph: 'natForest', col: '#316e4d',
            quota: [2, 3], minSpacingKm: 2000, prestige: 78, holyAffinity: 0.55,
            suffix: '森林',
            desc: '{name}是一片几乎未被人类斧斤染指的原始秘境，生态穹盖或万载蓝冰延绵百里，藏尽奇珍异兽。',
            legend: '原住民部族视其为万灵所居之禁域，外邦探险者深入其中往往迷失方向。'
        }
    ];

    // 地标的影响随地域历史生效；没有独立城镇蓝图的地标仅在世界图展示。
    const magic = [
        ['maelstrom', '大漩涡', 'magicMaelstrom', '#155885', '大漩涡',
            '{name}把几条洋流拧成巨大的水阶。海水逐层倾入黑暗，涡眼上方却在无风的晴日下起咸雨。',
            '避开最外层的白浪还不够。老船长要等舷边的浮木往船尾漂，才肯让领航员收起测流绳。',
            { radius: 930, carry: -8, reason: '远洋船队必须绕过涡流，沿岸补给更难到达' }],
        ['spring', '灵泉', 'magicSpring', '#168d9e', '泉',
            '{name}每逢魔潮就会涨水。泉底清得能看见天上的星宿，装进陶罐后却只剩普通的淡水。',
            '井边留着三只公用的杯子，第四只要留给夜间汲水的人。',
            { radius: 145, carry: 16, drought: -23, reason: '泉眼不竭，旱季也能浇灌梯田' }],
        ['hub', '地脉交汇', 'magicHub', '#ae7926', '地脉交汇处',
            '{name}有数条灵脉交会。各路旅人拨动铜弦，以共鸣的方向辨认来路。',
            '所有铜弦同时失声时，守脉人会封闭通道，直到第一声回响传来。',
            { radius: 165, carry: 15, reason: '多条灵脉吸引术师和商队在此常驻' }],
        ['isle', '浮空群岛', 'magicIsle', '#437f9b', '浮岛群',
            '{name}上空悬着大小岩台，受魔潮牵引，时升时降。雨水从岩台边缘垂成细长的帘子。',
            '每年涨潮前，渡工都要挨家挨户收回通往岩台的绳梯。',
            { radius: 110, drought: -14, reason: '岛底的凝水滴入山麓水渠' }],
        ['crystal', '结晶荒原', 'magicCrystal', '#6452bb', '水晶原',
            '{name}的地表长满中空晶簇，风吹过时如同数百支短笛齐鸣。采晶人只在清晨下坑，以免正午迷失在镜光里。',
            '这里有一张用音高标记岔路的矿图。',
            { radius: 105, carry: -9, reason: '结晶占据了可耕地，食粮须从外地运入' }],
        ['miasma', '魔瘴沼泽', 'magicMiasma', '#7a477f', '沼泽',
            '{name}的湿土不断吐出紫雾。久留者会把倒影当成同行的人，越走越深。',
            '渡船上拴着一串木签，每名客人上船时折去一支，下船时凭缺口核对。',
            { radius: 155, carry: -23, flood: 15, reason: '瘴气迫使居民离开低地，洪水还会把它带到下游' }],
        ['ember', '永燃火原', 'magicEmber', '#c84f31', '熔岩原',
            '{name}的岩缝里燃着蓝焰。铁匠把炉墙砌在出火口上，每隔几年便要追着火口再搬一次家。',
            '有一座没有烟囱的旧炉，炉膛里的火据说从未熄灭。',
            { radius: 100, carry: -8, reason: '火口迁移频繁，近处难以长住' }],
        ['frost', '霜魂冰原', 'magicFrost', '#6d9eba', '冰原',
            '{name}的冰层会封存远处的声音。薄冰融解时，旅人能听见几代人以前的赶橇声。',
            '寻人者在短夏来到冰缘，一整夜把耳朵贴在冰上。',
            { radius: 115, carry: -11, reason: '冻土深厚，牧草返青迟缓' }],
        ['grove', '古灵森林', 'magicGrove', '#247d56', '森林',
            '{name}的乔木共用一片根网，林缘的一株树受伤，林中的树便同时合拢树叶。',
            '护林人以轻叩树干传讯，十里之外的老树会照样应答。',
            { radius: 150, drought: -12, flood: -18, reason: '盘根储水，雨季减慢山洪，旱时滋养水源' }],
        ['crater', '星陨坑', 'magicCrater', '#806699', '陨石坑',
            '{name}的环壁散落着黝黑的星铁。入夜后，坑底的砂粒会依次亮起，沿着一条弧线向天顶移动。',
            '星历师用第一粒砂发光的时刻校准历法。',
            { radius: 105, carry: 6, reason: '星铁开采和冶炼养活了周边工匠' }],
        ['rift', '虚空裂隙', 'magicRift', '#693d91', '裂隙',
            '{name}沿地壳张裂处断续延伸，裂缝吞没光线和声音。行路人用白绳探明边界，一旦绳头褪色便要退回。',
            '封隙人只把绳结打在活人这一边。',
            { radius: 180, carry: -25, reason: '裂隙周围需要留出无人居住的隔离带' }],
        ['storm', '风暴之眼', 'magicStorm', '#327999', '风暴眼',
            '{name}中央海面平静，外围却有几圈交错的风墙。船只要等到两圈风墙的缺口重叠，才能安然出入。',
            '老舵手说，暴风眼里最危险的事是睡着。',
            { radius: 195, flood: 17, reason: '外围风墙抬高海潮，淹没滨海低地' }],
        ['fall', '逆流瀑布', 'magicFall', '#1e95a8', '逆流瀑布',
            '{name}的水雾在落下时凝成水珠，沿着崖壁逆流而上。河水仍向下游奔涌，崖顶却常年落雨。',
            '两岸的人把空桶挂在崖顶，天亮时桶便满了。',
            { radius: 100, drought: -15, reason: '逆流的水雾补给高处农田' }],
        ['null', '禁魔区', 'magicNull', '#686e7c', '禁魔区',
            '{name}的魔力近乎枯竭，护符与咒灯一概失效。过境的旅人须另备火石、油灯和普通的指南针。',
            '誓约人喜欢在这里面谈，谁也借不到幻术的帮助。',
            { radius: 125, carry: -5, reason: '依靠术法灌溉的农地难以维持' }]
    ];
    for (const [key,name,glyph,col,suffix,desc,legend,effect] of magic) {
        NATURAL_PROTOS.push({ id: 'magic-' + key, cat: 'magic', name, glyph, col, suffix, desc, legend, effect,
            prestige: 84, holyAffinity: .55 });
    }

    // 远古地貌共用区域地表。区域内可另外进入真实生成的港镇。
    for (const [id,name,glyph,col,desc,legend] of [
        ['worldtree','望海母树','magicGrove','#357747','{name}的板根顶起临海的山脊。溪流沿根间的洼地入海，浓荫下比外面的坡地凉得多。','第一批领航员把缺了一角的树冠画在帆上，向晚时比对海岬的轮廓。'],
        ['ringsea','神陨环海','natReef','#297691','{name}的山弧将海水围在中央，断口与外洋相通。露出水面的岩核形成岛屿，内坡的溪流顺断崖汇向内海。','岛上的人把太阳落进山弧缺口的日子定为一年之始。'],
        ['greatrift','世界大裂谷','natCanyon','#975132','{name}的主断层沿着大陆延伸，支谷在陡壁之间逐级下切。谷底的水沿低处汇流，低鞍与出口决定去向。','两侧的聚落共用一套地名，人们把对岸那一段老路叫作失去的半程。'],
        ['shatter','破碎大陆','natReef','#416d86','{name}曾有连绵的山系。断块带着旧谷错移，海水涌入低地，一条山脊因此隔海相望。','曾有渡船在对岸寻到村中溪谷的另一半。'],
        ['spine','巨兽遗脊','natCanyon','#95673c','{name}沿古兽的脊柱起伏。两侧的肋骨已经石化，有些埋在谷底，露出的部分在山坡上排成一列列弧形的石梁。','雨水从肋骨间的缺口流下。当地人给山口编号，问路时常说从第几道肋间穿过去。'],
        ['terrace','神阶高原','natMesa','#916d4a','{name}经多次抬升，台面由外向内逐级升高。岩壁在低鞍处中断，水流沿缺口汇入山谷。','赶牲畜上山的人沿着阶面走，到下一处缓坡才转弯。'],
        ['pearls','星落珠湖','natReef','#387b88','{name}沿一列弧形陨坑分布。坑沿高低不一，有的积水成湖，有的只在雨季留下浅滩。','渔民把相邻湖间的鞍部当作水尺，水漫过那里才会把船移到下一片湖。'],
        ['sails','石帆风廊','natMesa','#956d4b','{name}的长岩脊薄而陡，沿风向斜列。软岩风化后留下狭长的谷地，石壁背面有小片缓坡。','走这段路的商队沿岩壁背风的一侧歇脚。'],
        ['saltbasin','封闭环盆','natMesa','#97663d','{name}的中央岩核高出盆底。环山截住地表径流，低处分布的水域由汇水与蒸发共同决定。','当地人沿山脚旧水线数盐痕，猜测上一场丰水年有多久。']
    ]) NATURAL_PROTOS.push({id:'magic-'+id,name,cat:'magic',glyph,col,desc,legend,
        worldOnly:id!=='worldtree',hasSiteView:false,prestige:90,holyAffinity:.7,
        effect:id==='worldtree' ? {drought:-12,reason:'根间汇水缓解季节性干旱'} :
            id==='spine' ? {carry:4,reason:'裸露的化石层为附近采石聚落提供收入'} :
            id==='terrace' ? {flood:-6,reason:'高处台地避开了谷底洪水'} :
            id==='pearls' ? {drought:-7,reason:'坑湖蓄存雨季来水'} :
            id==='sails' ? {carry:-4,reason:'陡峭的石脊挤占耕地'} :
            id==='ringsea' ? {carry:5,reason:'内湾的渔场和转运港供养附近聚落'} :
            id==='greatrift' ? {flood:8,reason:'断谷收窄处更易出现山洪'} :
            id==='shatter' ? {carry:4,reason:'残岛之间的浅海为渔村提供食物'} :
            {drought:9,reason:'盆地中的盐碱土加重旱季缺水'}});
    const siteSpecs = {
        'nat-summit':['nat-peak-volcano',1150,'none'], 'nat-volcano':['nat-peak-volcano',1150,'none'], 'nat-mesa':['nat-peak-volcano',1050,'none'],
        'nat-waterfall':['nat-water-fall',950,'trail'], 'nat-delta':['nat-water-fall',1250,'none'],
        'nat-canyon':['nat-canyon-rift',1150,'none'], 'nat-rift':['nat-canyon-rift',1200,'none'],
        'nat-reef':['nat-coast-wild',1200,'none'], 'nat-strait':['nat-coast-wild',1150,'none'],
        'nat-oasis':['nat-coast-wild',950,'trail'], 'nat-forest':['nat-coast-wild',1100,'none']
    };
    for (const [key] of magic) {
        const half = key === 'maelstrom' || key === 'storm' ? 2300 :
            key === 'spring' || key === 'fall' ? 920 : 1480;
        siteSpecs['magic-' + key] = ['magic-ground', half, 'none'];
    }
    const BY_ID = Object.create(null);
    for (const p of NATURAL_PROTOS) {
        p.hasSiteView ??= true;
        if (p.hasSiteView) [p.siteMode, p.siteHalf, p.defaultRoadPolicy] = siteSpecs[p.id];
        BY_ID[p.id] = p;
    }

    function radiusKm(metrics, cellKm) {
        if (metrics.spanKm>0) return metrics.spanKm/2;
        if (metrics.radius>0) return metrics.radius*cellKm;
        return Math.sqrt((metrics.areaKm2 || 0)/Math.PI);
    }
    const ancientKeys={tree:'worldtree',ring:'ringsea',basin:'saltbasin',rift:'greatrift',
        shatter:'shatter',spine:'spine',terrace:'terrace',pearls:'pearls',sails:'sails'};
    const ancientKinds=Object.keys(ancientKeys);
    const ancientNames=Object.fromEntries(ancientKinds.map(k=>[k,BY_ID['magic-'+ancientKeys[k]].name]));
    G.DataNaturals = { ancientKinds, ancientNames, ancientKeys, CATS: NATURAL_CATS, PROTOS: NATURAL_PROTOS, BY_ID, radiusKm };
})(typeof self !== 'undefined' ? self : globalThis);
