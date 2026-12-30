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
            desc: '{name}高出群山之上，海拔约 {elev} 米。山腰以上多积雪，云气终日往来，是这片大陆最高的屏障。',
            legend: '往来旅人与诗篇都说峰顶直抵天穹；晴日在百里之外，仍能望见雪顶反光。'
        },
        {
            id: 'nat-volcano', name: '巨型活火山', cat: 'peak', glyph: 'natVolcano', col: '#b5452b',
            quota: [2, 4], minSpacingKm: 1600, prestige: 88, holyAffinity: 0.65,
            suffix: '火山',
            desc: '{name}坐落于地壳相互挤压的板块交界带，海拔约 {elev} 米。山口时吐烟柱，熔岩与火山灰层层堆积，使山麓土壤肥沃而多险。',
            legend: '古籍载其数百年一发，喷发时昼夜赤光映天。周边城邦畏其毁灭之力，又舍不下山下的沃土。'
        },
        {
            id: 'nat-mesa', name: '绝壁桌山', cat: 'peak', glyph: 'natMesa', col: '#7c6244',
            quota: [1, 3], minSpacingKm: 1700, prestige: 76, holyAffinity: 0.45,
            suffix: '方山',
            desc: '{name}平地拔起，山顶平如刀削，四面绝壁如斧劈而成，海拔约 {elev} 米，自古称为险绝之景。',
            legend: '相传绝壁之上另有天地，凡人无路可攀，只有飞鸟与云气能到山顶。'
        },
        {
            id: 'nat-waterfall', name: '大瀑布', cat: 'water', glyph: 'natWaterfall', col: '#246b82',
            quota: [2, 4], minSpacingKm: 1500, prestige: 90, holyAffinity: 0.4,
            suffix: '瀑布',
            desc: '{name}是大川流经台地边缘时骤然跌落而成，落差约 {drop} 米。水雾升腾，日照下常现彩虹，轰鸣声数十里外可闻。',
            legend: '舟船行至此处，须卸货登岸，绕过瀑布再行；水雾终年不散，岸边草木四季常青。'
        },
        {
            id: 'nat-greatlake', name: '巨型大湖', cat: 'water', glyph: 'natLake', col: '#1f6485', hasSiteView: false,
            quota: [2, 4], minSpacingKm: 1800, prestige: 84, holyAffinity: 0.35,
            suffix: '湖',
            desc: '{name}水面辽阔，面积约 {area} 平方公里，烟波浩渺如内陆之海，沿岸诸城得其渔捞与灌溉之利。',
            legend: '湖上舟师相传湖心深不可测；起风时浪涌如海，晴日则水天一色。'
        },
        {
            id: 'nat-delta', name: '巨型三角洲', cat: 'water', glyph: 'natDelta', col: '#2d7a72',
            quota: [2, 3], minSpacingKm: 2000, prestige: 82, holyAffinity: 0.2,
            suffix: '三角洲',
            desc: '{name}由大河挟带的泥沙在入海口层层淤积而成。汊道纵横，沃野平展，舟运与农耕两便。',
            legend: '河道百年一改，沙洲时生时没，却养出此地最繁盛的港埠与水乡。'
        },
        {
            id: 'nat-canyon', name: '大峡谷', cat: 'canyon', glyph: 'natCanyon', col: '#945b36',
            quota: [2, 3], minSpacingKm: 1800, prestige: 89, holyAffinity: 0.4,
            suffix: '峡谷',
            desc: '{name}是大河在数百万年间下切高原所成。两岸崖壁高耸，岩层色彩分明，谷底水流湍急。',
            legend: '古来商旅望峡生畏，只有几条栈道贴着崖壁悬空而过，俯视谷底如临深渊。'
        },
        {
            id: 'nat-rift', name: '大陆裂谷', cat: 'canyon', glyph: 'natRift', col: '#7d503c',
            quota: [1, 2], minSpacingKm: 2200, prestige: 81, holyAffinity: 0.3,
            suffix: '裂谷',
            desc: '{name}沿板块张裂带延伸数百里，两侧断崖对峙，谷底湖泊串珠般相连，宛如大地裂开的一道长痕。',
            legend: '博物学者把此谷看作大地初分的见证；谷中温泉翻涌，地热常年不息。'
        },
        {
            id: 'nat-reef', name: '大堡礁海', cat: 'coast', glyph: 'natReef', col: '#1c808f',
            quota: [1, 3], minSpacingKm: 2200, prestige: 85, holyAffinity: 0.25,
            suffix: '珊瑚礁',
            desc: '{name}铺展在温暖清澈的浅海陆棚上，珊瑚礁盘星罗棋布，海色由浅绿渐入深蓝，景致壮丽而暗藏险滩。',
            legend: '远洋海图都用朱笔圈出此域，只有熟悉潮汐与水道的老舵手才敢从中穿行。'
        },
        {
            id: 'nat-strait', name: '天险海峡', cat: 'coast', glyph: 'natStrait', col: '#276782',
            quota: [2, 4], minSpacingKm: 1800, prestige: 83, holyAffinity: 0.2,
            suffix: '海峡',
            desc: '{name}扼两片海域的咽喉，两岸岬角对峙，海流湍急，向为商船必经、兵家必争的海上要道。',
            legend: '传说古时巨神劈山通海，才有这条水道；谁握有此峡，往往便能号令半壁海疆。'
        },
        {
            id: 'nat-oasis', name: '瀚海大绿洲', cat: 'wild', glyph: 'natOasis', col: '#4a854b',
            quota: [1, 3], minSpacingKm: 1800, prestige: 80, holyAffinity: 0.5,
            suffix: '绿洲',
            desc: '{name}藏在千里黄沙深处，远方雪山的融水经地下潜流在此涌出成泉，泉边林木成荫，是横越荒漠的商队赖以续命之地。',
            legend: '沙漠行旅称此地为“沙海明珠”。驼队断水十日后望见这片绿影，无不下拜致谢。'
        },
        {
            id: 'nat-forest', name: '太古巨林 / 极境冰川', cat: 'wild', glyph: 'natForest', col: '#316e4d',
            quota: [2, 3], minSpacingKm: 2000, prestige: 78, holyAffinity: 0.55,
            suffix: '森林',
            desc: '{name}是一片几乎未经斧斤的原始森林，巨木林冠层层相接，绵延百里，林下栖息着许多罕见的鸟兽。',
            legend: '原住民部族视此地为万灵所居的禁地，外来的探险者深入其中，常常迷失方向。'
        }
    ];

    // 地标的影响随地域历史生效；没有独立城镇蓝图的地标仅在世界图展示。
    const magic = [
        ['maelstrom', '大漩涡', 'magicMaelstrom', '#155885', '大漩涡',
            '{name}把几股洋流拧成层层下旋的水阶。海水一级级倾入黑暗，涡眼上方却在无风的晴日落下咸雨。',
            '只避开最外圈的白浪还不够。老船长要等舷边浮木朝船尾漂去，才许领航员收起测流绳。',
            { radius: 930, carry: -8, reason: '远洋船队须绕开涡流，沿岸补给更难送达' }],
        ['spring', '灵泉', 'magicSpring', '#168d9e', '泉',
            '{name}每逢魔潮便会涨水。泉水澄澈，泉底映得见满天星宿；舀进陶罐，却只是寻常淡水。',
            '井边常备三只公用的杯子，第四只留给夜里来汲水的人。',
            { radius: 145, carry: 16, drought: -23, reason: '泉眼长流不竭，旱季也能浇灌梯田' }],
        ['hub', '地脉交汇', 'magicHub', '#ae7926', '地脉交汇处',
            '{name}有数条灵脉在此交会。各路旅人拨动铜弦，凭共鸣的方向辨认来路。',
            '倘若铜弦一齐失声，守脉人便封闭通道，直到第一声回响传来。',
            { radius: 165, carry: 15, reason: '数条灵脉交会，引得术师与商队在此常驻' }],
        ['isle', '浮空群岛', 'magicIsle', '#437f9b', '浮岛群',
            '{name}上空悬着大小岩台，随魔潮牵引时升时降。雨水沿岩台边缘垂落，如一道道细长的水帘。',
            '每年魔潮将涨，渡工便挨家挨户收回通往岩台的绳梯。',
            { radius: 110, drought: -14, reason: '岛底凝结的水珠滴入山麓水渠' }],
        ['crystal', '结晶荒原', 'magicCrystal', '#6452bb', '水晶原',
            '{name}地表长满中空的晶簇，风过时如数百支短笛齐鸣。采晶人只在清晨下坑，免得正午被满地镜光晃迷了路。',
            '此地流传着一张以音高标记岔路的矿图。',
            { radius: 105, carry: -9, reason: '晶簇占去可耕之地，口粮须从外地运来' }],
        ['miasma', '魔瘴沼泽', 'magicMiasma', '#7a477f', '沼泽',
            '{name}的湿土不断吐出紫雾。久留的人会把水中倒影认作同伴，跟着越走越深。',
            '渡船上拴着一串木签，客人上船时各折一支，下船时凭断口核对人数。',
            { radius: 155, carry: -23, flood: 15, reason: '瘴气迫使居民迁离低地，洪水还会把瘴气带往下游' }],
        ['ember', '永燃火原', 'magicEmber', '#c84f31', '熔岩原',
            '{name}的岩缝里燃着蓝焰。铁匠把炉墙砌在出火口上，每隔几年火口一移，便得跟着再搬一次家。',
            '此地有座没有烟囱的旧炉，据说炉膛里的火从未熄过。',
            { radius: 100, carry: -8, reason: '火口时常迁移，近处难以久居' }],
        ['frost', '霜魂冰原', 'magicFrost', '#6d9eba', '冰原',
            '{name}的冰层能封存远处的声音。薄冰融化时，旅人会听见几代人以前的赶橇声。',
            '寻人的人趁短暂的夏季来到冰缘，整夜把耳朵贴在冰面上。',
            { radius: 115, carry: -11, reason: '冻土深厚，牧草返青迟' }],
        ['grove', '古灵森林', 'magicGrove', '#247d56', '森林',
            '{name}的乔木共用一张根网，林缘一株树受了伤，林中的树便同时合拢叶片。',
            '护林人轻叩树干传讯，十里外的老树也会照样叩回。',
            { radius: 150, drought: -12, flood: -18, reason: '盘根蓄水，雨季减缓山洪，旱时涵养水源' }],
        ['crater', '星陨坑', 'magicCrater', '#806699', '陨石坑',
            '{name}的环壁上散落着黝黑的星铁。入夜后，坑底砂粒次第亮起，沿一道弧线向天顶移去。',
            '星历师以第一粒砂发光的时刻校正历法。',
            { radius: 105, carry: 6, reason: '开采、冶炼星铁养活了周边工匠' }],
        ['rift', '虚空裂隙', 'magicRift', '#693d91', '裂隙',
            '{name}沿地壳张裂处断续延伸，裂缝吞没光与声。行路人以白绳探明边界，绳头一旦褪色便须退回。',
            '封隙人只把绳结打在活人这一侧。',
            { radius: 180, carry: -25, reason: '裂隙周围须留出无人居住的隔离带' }],
        ['storm', '风暴之眼', 'magicStorm', '#327999', '风暴眼',
            '{name}中央海面平静，外围却有数圈交错的风墙。船只须等两圈风墙的缺口相重，才能平安出入。',
            '老舵手说，在风暴眼里最危险的事是睡着。',
            { radius: 195, flood: 17, reason: '外围风墙推高海潮，淹没滨海低地' }],
        ['fall', '逆流瀑布', 'magicFall', '#1e95a8', '逆流瀑布',
            '{name}的水雾在下落途中凝成水珠，又沿崖壁逆流而上。河水照旧奔向下游，崖顶却终年落雨。',
            '两岸的人把空桶挂在崖顶，到天亮桶便满了。',
            { radius: 100, drought: -15, reason: '逆流而上的水雾补给高处农田' }],
        ['cloudridge', '雾海山脉', 'magicGrove', '#457f78', '雾岭',
            '{name}的群峰托起湿气，云层常年遮住山腰。山脚雨水充沛，树杈上也生出厚厚的苔毯。',
            '山民沿山脊架起集雾的细网，晴天也能接满一缸水。',
            { radius: 150, drought: -16, flood: 8, reason: '湿润山风带来常雨，陡坡在雨季容易暴发山洪' }],
        ['rainshadow', '吞雨沙海', 'magicCrystal', '#bd7137', '沙海',
            '{name}上空的雨丝还没触地便消散了。风把干涸的谷底刻成一道道长槽，草木只在沙脊背面残存。',
            '商队在雨云下赶路，贪的是云影投下的那一点凉意。',
            { radius: 175, carry: -17, drought: 20, reason: '降雨稀少，流沙侵占水井和牧场' }],
        ['springvale', '长春谷地', 'magicGrove', '#468354', '春谷',
            '{name}比四周低了一截。冬天山口结着霜，谷底的暖雾里仍能看见嫩叶和晚熟的果实。',
            '山外人用第一场雪纪年，谷里人等的是第二遍花开。',
            { radius: 145, carry: 12, drought: -8, reason: '谷底冬暖湿润，作物生长期较长' }],
        ['thunder', '雷鸣高原', 'magicStorm', '#686797', '雷原',
            '{name}的台地被沟壑切开。雨季雷暴沿着崖顶行进，旱季草色褪尽，只剩沟底的疏林带着绿意。',
            '牧人听见头一声春雷就把畜群赶上高处，躲开沟谷里的急流。',
            { radius: 160, flood: 15, reason: '雷暴集中在雨季，沟谷水位骤涨' }],
        ['null', '禁魔区', 'magicNull', '#686e7c', '禁魔区',
            '{name}的魔力近乎枯竭，护符与咒灯一概失灵。过境的旅人须另备火石、油灯和寻常的指南针。',
            '立约的人喜欢在这里会面，因为谁也借不到幻术之助。',
            { radius: 125, carry: -5, reason: '仰赖术法灌溉的农田难以为继' }]
    ];
    for (const [key,name,glyph,col,suffix,desc,legend,effect] of magic) {
        NATURAL_PROTOS.push({ id: 'magic-' + key, cat: 'magic', name, glyph, col, suffix, desc, legend, effect,
            prestige: 84, holyAffinity: .55 });
    }

    // 远古地貌共用区域地表。区域内可另外进入真实生成的港镇。
    for (const [id,name,glyph,col,desc,legend] of [
        ['worldtree','望海母树','magicGrove','#357747','{name}的板根把临海的山脊顶了起来。溪流沿根间洼地流入大海，树荫下比外面的山坡凉爽得多。','最早的领航员把缺了一角的树冠画在帆上，傍晚时拿它比对海岬的轮廓。'],
        ['ringsea','神陨环海','natReef','#297691','{name}以一道弧形山岭把海水环抱在中央，只在断口处与外洋相通。露出水面的岩核成了岛屿，内坡溪流顺断崖汇入内海。','岛上的人把太阳落进山弧缺口的那一天定为岁首。'],
        ['greatrift','世界大裂谷','natCanyon','#975132','{name}的主断层纵贯大陆，支谷在陡壁之间逐级下切。谷底水流向低处汇聚，最终去向由低鞍与出口决定。','两侧聚落共用一套地名，把对岸那段旧路称作“失去的半程”。'],
        ['shatter','破碎大陆','natReef','#416d86','{name}原有绵延的山系。断块带着旧河谷错开位移，海水涌入低地，一道山脊从此隔海相望。','曾有渡船在对岸寻见了自家村中溪谷的另一半。'],
        ['spine','巨兽遗脊','natCanyon','#95673c','{name}沿古兽的脊柱起伏。两侧肋骨早已石化，有的埋进谷底，露出的部分在山坡上排成一列列弧形石梁。','雨水从肋骨间的缺口流下。当地人给山口编了号，问路时常说“从第几道肋间穿过去”。'],
        ['terrace','神阶高原','natMesa','#916d4a','{name}经过多次抬升，台面由外向内逐级升高。岩壁在低鞍处断开，水流顺缺口汇入山谷。','赶牲口上山的人沿着阶面行走，到下一处缓坡才转弯。'],
        ['pearls','星落珠湖','natReef','#387b88','{name}沿一列弧形陨坑分布。坑沿高低不一，有的积水成湖，有的只在雨季留下浅滩。','渔民把相邻两湖之间的鞍部当作水尺，水漫过鞍部，才把船挪到下一片湖去。'],
        ['sails','石帆风廊','natMesa','#956d4b','{name}的长岩脊又薄又陡，顺着风向斜斜排列。软岩风化后留下狭长谷地，石壁背风一面有小片缓坡。','走这条路的商队都在岩壁背风的一侧歇脚。'],
        ['saltbasin','封闭环盆','natMesa','#97663d','{name}中央的岩核高出盆底，四周环山截住地表径流；低处水面的大小，取决于汇水与蒸发的消长。','当地人沿山脚旧水线数盐痕，推算上一个丰水年离今有多久。']
    ]) NATURAL_PROTOS.push({id:'magic-'+id,name,cat:'magic',glyph,col,desc,legend,
        worldOnly:id!=='worldtree',hasSiteView:false,prestige:90,holyAffinity:.7,
        effect:id==='worldtree' ? {drought:-12,reason:'根间汇水，缓解季节性干旱'} :
            id==='spine' ? {carry:4,reason:'裸露的化石层为附近采石聚落带来收入'} :
            id==='terrace' ? {flood:-6,reason:'台地高出谷底，免受洪水'} :
            id==='pearls' ? {drought:-7,reason:'坑湖蓄存雨季来水'} :
            id==='sails' ? {carry:-4,reason:'陡峭石脊挤占耕地'} :
            id==='ringsea' ? {carry:5,reason:'内湾渔场与转运港供养附近聚落'} :
            id==='greatrift' ? {flood:8,reason:'断谷收窄处易发山洪'} :
            id==='shatter' ? {carry:4,reason:'残岛间的浅海为渔村供给鱼获'} :
            {drought:9,reason:'盆地盐碱土加重旱季缺水'}});
    // 复合地貌在真实岩层、河湖和海岸上选址。带状地形另存连通的覆盖格。
    NATURAL_PROTOS.push({
        id: 'nat-pinnacles', name: '千针石林', cat: 'peak', kit: 'natural', col: '#638778', glyph: 'natPeak', suffix: '石林',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，高低错落的细石柱，柱根之间露出曲径。', legend: '山民用清晨第一束日光照到的石柱给村子命名。',
        effect: { radius: 110, carry: -5, reason: '柱间的田地细碎，溪水沿裂隙渗入地下' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-arches', name: '海蚀连拱', cat: 'coast', kit: 'natural', col: '#39768b', glyph: 'natStrait', suffix: '连拱',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，海岬末端连续开孔，浪花穿过拱脚。', legend: '老舵手按回声数拱门，少听到一声就知潮涨了。',
        effect: { radius: 110, carry: 3, reason: '拱脚背风处可供小艇停泊' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-travertine', name: '五彩泉阶', cat: 'water', kit: 'natural', col: '#338c92', glyph: 'natLake', suffix: '泉阶',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，白色扇贝边沿串起一层层浅池。', legend: '泉边的石碑每年都要往上移一指，免得被新生的白壳封住。',
        effect: { radius: 110, drought: -7, reason: '泉眼润泽下游坡地，池沿沉积易碎' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-mangrove', name: '潮树迷湾', cat: 'coast', kit: 'natural', col: '#367458', glyph: 'natDelta', suffix: '迷湾',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，指状泥滩间长出树岛，根间分出细水巷。', legend: '船家把涨潮时能走的路刻在桨的一面，退潮的路刻在另一面。',
        effect: { radius: 110, flood: -12, reason: '曲折水道与根丛缓和风浪' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-dunes', name: '赤砂长浪', cat: 'wild', kit: 'natural', col: '#bb7035', glyph: 'natMesa', suffix: '砂浪',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，月牙形沙脊首尾相接，背风坡投下窄暗影。', legend: '旧路标常被人从下一道沙丘里挖出。',
        effect: { radius: 110, carry: -9, reason: '风移沙脊，驼道时常改线' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-sinkholes', name: '天窗伏河', cat: 'canyon', kit: 'natural', col: '#407989', glyph: 'natCanyon', suffix: '伏河',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，一串塌陷孔露出同一道地下水面。', legend: '孩子把染色的花瓣投入天窗，等它从下一个孔口漂出来。',
        effect: { radius: 110, drought: -5, reason: '岩溶泉在峡谷低处出露' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-smokers', name: '黑烟柱群', cat: 'coast', kit: 'natural', col: '#624d78', glyph: 'natVolcano', suffix: '烟柱群',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，海底成簇烟囱喷出暗羽流，基部围着浅色生物圈。', legend: '深潜者先看见一圈白花，才摸到温热的黑石。',
        effect: { radius: 110, carry: 0, reason: '海床暗流带走热羽，海面没有可供定居的土地' }
    });
    NATURAL_PROTOS.push({
        id: 'nat-icefjord', name: '崩冰长湾', cat: 'coast', kit: 'natural', col: '#47859b', glyph: 'natReef', suffix: '冰湾',
        prestige: 82, holyAffinity: .46, minSpacingKm: 1350, quota: [0, 2],
        desc: '{name}，狭湾尽头立着蓝白冰壁，漂冰沿深槽外移。', legend: '渔家用红漆在峭壁上逐年标出崩冰的尽头。',
        effect: { radius: 110, carry: -8, reason: '湾尾漂冰挤占锚地' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-skywater', name: '云上长河', cat: 'magic', kit: 'giant', col: '#4986b9', glyph: 'magicFall', suffix: '云河',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，一条悬空水带越过分水岭，地面跟着一条错位的窄影。', legend: '山口雨棚开了天窗，让旅人从鱼肚的银光里辨认水流方向。',
        effect: { radius: 265, drought: -6, reason: '悬河落雨滋润山口，旱季水带会断开' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-tortoise', name: '负岳巨龟', cat: 'magic', kit: 'giant', col: '#337b68', glyph: 'natReef', suffix: '负岳',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，浅海巨背分成盾状甲片，头、鳍和尾部形成不同方向的岬角。', legend: '港工把最古老的系船环嵌进甲缝，过了三代仍牢牢咬合。',
        effect: { radius: 265, carry: 5, reason: '前鳍遮住涌浪，鳍下深槽可避风' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-tidewall', name: '立潮之壁', cat: 'magic', kit: 'giant', col: '#256682', glyph: 'magicStorm', suffix: '潮壁',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，海面沿一道弧线陡然抬起，剖面能看见鲸群和水层。', legend: '引航人透过水壁看鲸影，等它散成两段才解缆。',
        effect: { radius: 265, carry: -6, reason: '潮壁的缺口随潮汐隐现' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-amber', name: '琥珀封林', cat: 'magic', kit: 'giant', col: '#b86e23', glyph: 'magicGrove', suffix: '琥珀林',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，半透明琥珀团包住大片倾倒的古林，林影凝在内部。', legend: '林缘的树脂封住了第一批伐木人刻下的返程箭头。',
        effect: { radius: 265, carry: -9, reason: '封存的林地不宜耕作' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-veil', name: '暮光长帷', cat: 'magic', kit: 'giant', col: '#5b66a1', glyph: 'magicFrost', suffix: '暮帷',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，一面斜切高纬大陆的薄光幕，地上可见交错的明暗带。', legend: '山口有两座日晷，游人各看一座，谁也说服不了谁。',
        effect: { radius: 265, carry: -4, reason: '帷下明暗交错，难辨方向' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-belfry', name: '倒悬山钟', cat: 'magic', kit: 'giant', col: '#775e94', glyph: 'magicCrystal', suffix: '山钟',
        prestige: 94, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 1],
        desc: '{name}，巨大的空心石钟悬在群山之间，地上留有环形声纹。', legend: '牧人把陶碗倒扣在地上，碗沿先颤，山钟后响。',
        effect: { radius: 265, carry: -5, reason: '岩锚下方落石频繁，只能沿谷缘设营' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-skysteps', name: '风蚀浮阶', cat: 'magic', kit: 'terrain', col: '#617a96', glyph: 'magicIsle', suffix: '浮阶',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，顺风排列的错位石阶与地面投影，崖体断口仍能对齐。', legend: '石匠在断面上描出对岸的岩纹，等风静时核对缺口。',
        effect: { radius: 185, carry: -5, reason: '岩阶悬空，只有低阶能通行' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-risesnow', name: '逆雪山麓', cat: 'magic', kit: 'terrain', col: '#508bac', glyph: 'magicFrost', suffix: '逆雪山',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，雪带沿沟槽向上收束，悬起的雪粒贴着山壁逆行。', legend: '雪地脚印向上坡收拢，走到尽头只有一截露出雪面的树梢。',
        effect: { radius: 185, flood: -6, reason: '山麓融雪推迟，融水分期下泄' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-candles', name: '烛林火山坡', cat: 'magic', kit: 'terrain', col: '#ba5430', glyph: 'magicEmber', suffix: '烛林',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，暗色熔岩柱沿等高线排列，柱心透出橙光。', legend: '窑工用长竿探柱心的亮色，隔着山谷也知道该不该撤火。',
        effect: { radius: 185, carry: -6, reason: '地热暖棚只能建在冷岩缝隙' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-saltglass', name: '镜盐荒台', cat: 'magic', kit: 'terrain', col: '#84689b', glyph: 'magicCrystal', suffix: '镜盐台',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，六角盐面映出异地天光，破碎边缘立起薄片。', legend: '驼队黄昏才出发，白天的镜面会把远山映到脚下。',
        effect: { radius: 185, carry: -5, reason: '反光与盐壳使通行和耕作困难' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-tidemeadow', name: '行潮草甸', cat: 'magic', kit: 'terrain', col: '#468876', glyph: 'magicGrove', suffix: '潮甸',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，银草沿潮线依次倒伏，露出时隐时现的汊道。', legend: '潮头还在湾外，靠水的第一排银草便已倒伏。',
        effect: { radius: 185, flood: 8, reason: '潮水漫过低滩，放牧须等退潮' }
    });
    NATURAL_PROTOS.push({
        id: 'magic-mistflowers', name: '雨影花坡', cat: 'magic', kit: 'terrain', col: '#9d5370', glyph: 'magicGrove', suffix: '花坡',
        prestige: 82, holyAffinity: .46, minSpacingKm: 2000, quota: [0, 2],
        desc: '{name}，花带顺等高线逐层开放，花杯在雾里收水。', legend: '晨间第一批过山人轻叩花杯，把积了一夜的雾水倒进壶里。',
        effect: { radius: 185, drought: -6, reason: '雾水短暂补给山口背风坡' }
    });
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
        if (p.kit) siteSpecs[p.id] = ['landmark-ground', p.kit === 'giant' || p.id === 'nat-dunes' ? 2400 : 1120, 'none'];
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
    // 巨型胜景读取成形地貌，不能作为塑形指令交给山脊或断层生成器。
    const giantKinds=NATURAL_PROTOS.filter(p=>p.kit==='giant').map(p=>p.id.slice(6));
    const ancientNames=Object.fromEntries(ancientKinds.map(k=>[k,BY_ID['magic-'+ancientKeys[k]].name]));
    for(const kind of giantKinds) ancientNames[kind]=BY_ID['magic-'+kind].name;
    // 地理模拟与手绘共用区域编号。小范围胜景只在制图和查询时合成，不能进入物理场。
    const regions = ['', 'maelstrom', 'ember', 'frost', 'crystal', 'grove', 'rift', 'miasma', 'null',
        'cloudridge', 'rainshadow', 'springvale', 'thunder'];
    const realmIds = regions.map(key => key && 'magic-' + key)
        .concat(NATURAL_PROTOS.filter(p => p.kit === 'terrain').map(p => p.id));
    const wideRegion = id => id > 0 && (id <= 3 || id >= 9 && id < regions.length);
    G.DataNaturals = { regions, wideRegion, realmIds, ancientKinds, giantKinds, ancientNames, ancientKeys, CATS: NATURAL_CATS, PROTOS: NATURAL_PROTOS, BY_ID, radiusKm };
})(typeof self !== 'undefined' ? self : globalThis);
