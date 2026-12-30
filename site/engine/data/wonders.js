/* 奇观原型库、特异词条池与 15 套城图参数化母版映射（1.6.8）
 * 严格遵循「母体 × 原型 × 特异词条」三层正交结构：
 *   - 13 类母体（city / palace / sanctuary / tomb / tower / monument / garden / harbor / market / academy / arena / fort / bridge）
 *   - 70 个基础原型与 16 个需开启魔法的原型
 *   - 54 条特异词条（含 7 条魔法专属与 2 条奇幻共用的魔法词条）
 *   - 15 套参数化城图建筑母版
 *   - 物理地貌词汇到 1.6.5.6 物理场的明确映射，防止死原型 */
(function (G) {
    'use strict';

    const WONDER_BASES = {
        city:      { id: 'city',      name: '奇观城',     glyph: 'wCity',      maxShare: 0.25 },
        palace:    { id: 'palace',    name: '宫殿',       glyph: 'wPalace',    maxShare: 0.25 },
        sanctuary: { id: 'sanctuary', name: '圣所',       glyph: 'wSanctuary', maxShare: 0.28 },
        tomb:      { id: 'tomb',      name: '陵寝',       glyph: 'wTomb',      maxShare: 0.22 },
        tower:     { id: 'tower',     name: '高塔',       glyph: 'wTower',     maxShare: 0.22 },
        monument:  { id: 'monument',  name: '纪念物',     glyph: 'wMonument',  maxShare: 0.22 },
        garden:    { id: 'garden',    name: '园囿',       glyph: 'wGarden',    maxShare: 0.20 },
        harbor:    { id: 'harbor',    name: '港口',       glyph: 'wHarbor',    maxShare: 0.20 },
        market:    { id: 'market',    name: '市集',       glyph: 'wMarket',    maxShare: 0.20 },
        academy:   { id: 'academy',   name: '学府',       glyph: 'wAcademy',   maxShare: 0.20 },
        arena:     { id: 'arena',     name: '公共场馆',   glyph: 'wArena',     maxShare: 0.20 },
        fort:      { id: 'fort',      name: '要塞',       glyph: 'wFort',      maxShare: 0.20 },
        bridge:    { id: 'bridge',    name: '桥与门',     glyph: 'wBridge',    maxShare: 0.20 }
    };

    // 7 类特异词条
    const TRAITS = [
        // 尺度 (6)
        { id: 'tr-tallest',   cat: 'scale',    name: '当世最高', scaleMul: 1.25, prestige: 12, deny: ['tr-underground'] },
        { id: 'tr-largest',   cat: 'scale',    name: '冠绝当世', scaleMul: 1.30, prestige: 12 },
        { id: 'tr-longest',   cat: 'scale',    name: '绵延数里',   scaleMul: 1.22, prestige: 9 },
        { id: 'tr-deepest',   cat: 'scale',    name: '深凿百尺', scaleMul: 1.15, prestige: 8, deny: ['tr-floating'] },
        { id: 'tr-colossal',  cat: 'scale',    name: '巨构巍峨',   scaleMul: 1.28, prestige: 10 },
        { id: 'tr-nested',    cat: 'scale',    name: '重城套廓', scaleMul: 1.20, prestige: 9 },

        // 位置 (7)
        { id: 'tr-water',     cat: 'site',     name: '临水而立', siteReq: ['water'], prestige: 8 },
        { id: 'tr-island',    cat: 'site',     name: '孤岛环波', siteReq: ['water'], prestige: 10 },
        { id: 'tr-cliff',     cat: 'site',     name: '凌绝壁而筑', siteReq: ['cliff'], prestige: 11 },
        { id: 'tr-peak',      cat: 'site',     name: '耸立山巅', siteReq: ['highland'], prestige: 10 },
        { id: 'tr-underground', cat: 'site',   name: '深藏地底', prestige: 9, deny: ['tr-tallest', 'tr-floating'] },
        { id: 'tr-sea',       cat: 'site',     name: '潮起入海', siteReq: ['coast'], prestige: 11 },
        { id: 'tr-crossroad', cat: 'site',     name: '扼通衢要津', prestige: 6 },

        // 材质 (9) — 直接影响城图渲染色与劫难易损系数
        { id: 'tr-gold',      cat: 'material', name: '鎏金覆顶', mat: 'gold',     color: '#d9a536', risk: { war: 1.35 }, prestige: 14 },
        { id: 'tr-marble',    cat: 'material', name: '通体白石', mat: 'marble',   color: '#ece7da', risk: { fire: 0.6 }, prestige: 11 },
        { id: 'tr-glaze',     cat: 'material', name: '琉璃瓦饰', mat: 'glaze',    color: '#2c8a8c', risk: { quake: 1.2 }, prestige: 12 },
        { id: 'tr-bronze',    cat: 'material', name: '青铜铸就', mat: 'bronze',   color: '#5b8272', risk: { war: 1.25, fire: 0.5 }, prestige: 11 },
        { id: 'tr-monolith',  cat: 'material', name: '整岩凿成', mat: 'stone',    color: '#9c9385', risk: { fire: 0.3, quake: 0.6 }, prestige: 12 },
        { id: 'tr-megalith',  cat: 'material', name: '巨石垒砌', mat: 'stone',    color: '#8c8478', risk: { fire: 0.3, neglect: 0.6 }, prestige: 9 },
        { id: 'tr-redstone',  cat: 'material', name: '赤砂岩构', mat: 'redstone', color: '#b46248', risk: { fire: 0.5 }, prestige: 9 },
        { id: 'tr-mudbrick',  cat: 'material', name: '夯土泥砖', mat: 'mudbrick', color: '#c49d6c', siteDeny: ['wet'], risk: { neglect: 1.5 }, prestige: 6 },
        { id: 'tr-ice',       cat: 'material', name: '玄冰雕筑', mat: 'ice',      color: '#9ad4e8', siteReq: ['cold'], myth: 1, risk: { neglect: 1.8 }, prestige: 13 },

        // 数量 (7)
        { id: 'tr-thousand-col', cat: 'count', name: '千柱如林', repeat: 10, prestige: 11 },
        { id: 'tr-hundred-gate', cat: 'count', name: '百门环开', repeat: 8,  prestige: 9 },
        { id: 'tr-nine-tier',    cat: 'count', name: '九重飞檐', layers: 9,  prestige: 11 },
        { id: 'tr-seven-tier',   cat: 'count', name: '七层叠构', layers: 7,  prestige: 9 },
        { id: 'tr-hundred-cave', cat: 'count', name: '千龛万窟', repeat: 12, prestige: 10 },
        { id: 'tr-twin',         cat: 'count', name: '双璧对峙', repeat: 2,  prestige: 9 },
        { id: 'tr-myriad',       cat: 'count', name: '万佛千像', repeat: 10, prestige: 10 },

        // 形态 (7)
        { id: 'tr-circular',  cat: 'form',     name: '浑圆规整',   shape: 'round',    prestige: 8 },
        { id: 'tr-stepped',   cat: 'form',     name: '层阶递升', shape: 'stepped',  prestige: 8 },
        { id: 'tr-hanging',   cat: 'form',     name: '台地悬空', shape: 'terrace',  prestige: 11 },
        { id: 'tr-symmetric', cat: 'form',     name: '中轴严整', shape: 'axis',     prestige: 7 },
        { id: 'tr-spiral',    cat: 'form',     name: '螺旋盘升', shape: 'spiral',   prestige: 10 },
        { id: 'tr-mirror',    cat: 'form',     name: '镜池倒影', shape: 'mirror',   prestige: 10 },
        { id: 'tr-star',      cat: 'form',     name: '星芒棱角', shape: 'star',     prestige: 9 },

        // 技艺 (6)
        { id: 'tr-mechanism', cat: 'craft',    name: '水运机关', prestige: 11, lore: '殿中暗设水运齿轮，昼夜自转，浑象星宿随四时推移，分毫不差' },
        { id: 'tr-echo',      cat: 'craft',    name: '奇绝回音', prestige: 8,  lore: '穹壁弧度暗合声律，立于一隅低语，隔院之人听来字字清晰' },
        { id: 'tr-solstice',  cat: 'craft',    name: '冬至日照入殿', prestige: 10, lore: '中轴精准对正二至二分，每逢冬至，第一缕晨光穿门而入，正落圣坛中央' },
        { id: 'tr-eternal-fire', cat: 'craft', name: '长明圣火', prestige: 10, lore: '借铜镜聚日光、引地火暗燃，灯焰昼夜不熄，相传已历数百年' },
        { id: 'tr-hydro-lift',   cat: 'craft', name: '巧械汲水', prestige: 10, lore: '暗渠虹吸与螺旋水车昼夜相继，将河水提升数十丈，遍灌高台花木' },
        { id: 'tr-acoustics',    cat: 'craft', name: '百里钟磬', prestige: 9,  lore: '巨钟悬于高阁，每逢朔望撞响，清越钟声十里之外犹可听闻' },

        // 魔法限定。浮空和幻影沿用奇幻档的形制。
        { id:'tr-ember', cat:'myth', name:'永燃', myth:3, prestige:15, risk:{fire:.3}, lore:'炉中之火只以魔力为薪，不耗寸木，一根灯芯已传了十几代人' },
        { id:'tr-crystal', cat:'myth', name:'晶体结构', myth:3, prestige:13, risk:{quake:1.4}, lore:'每根晶柱皆由一枚种晶长成，在相邻两柱之间低声耳语，声音会沿晶脉一路传到塔顶' },
        { id:'tr-runes', cat:'myth', name:'符文铭刻', myth:3, prestige:13, lore:'石面所刻风图每逢满月便泛起微光，重现当年施工时的气流走向' },
        { id:'tr-mend', cat:'myth', name:'自我修复', myth:3, prestige:16, risk:{neglect:.15}, lore:'石构每弥合一道裂纹，基石上便多出一圈年轮' },
        { id:'tr-hour', cat:'myth', name:'时间凝滞', myth:3, prestige:16, risk:{neglect:.25}, lore:'殿前落花悬停在离地一指之处，要等到冬至才一齐落地' },
        { id:'tr-fold', cat:'myth', name:'内部大于外部', myth:3, prestige:16, lore:'沿回廊须走上一百步方到内院，从墙外丈量却只有十二步' },
        { id:'tr-guardian', cat:'myth', name:'元素守护', myth:3, prestige:14, risk:{war:.6}, lore:'每日换岗，卫兵须先向两侧石像报上口令，石像颔首方可通行' },
        // 神异 (5) — 仅奇幻档开放（myth: 2）
        { id: 'tr-floating',  cat: 'myth',     name: '凌空悬浮', magicName: '浮空', myth: 2, prestige: 18, deny: ['tr-underground', 'tr-deepest'], lore: '相传借星辰磁石或上古秘法之力，离地数丈，悬空不坠' },
        { id: 'tr-immortal',  cat: 'myth',     name: '历劫不朽', myth: 2, prestige: 15, risk: { neglect: 0.15, fire: 0.2, quake: 0.2 }, lore: '千年风雨不能蚀其石，兵火过后，墙面依旧光洁如新' },
        { id: 'tr-singing',   cat: 'myth',     name: '风过自鸣', myth: 2, prestige: 14, lore: '即便无风之时，柱廊间也常有管弦清音悠悠传出' },
        { id: 'tr-shifting',  cat: 'myth',     name: '移星换影', magicName: '幻影隐匿', myth: 2, prestige: 16, lore: '廊道格局似随月相盈亏而变，外人入内，往往难辨归途' },
        { id: 'tr-luminous',  cat: 'myth',     name: '夜放清辉', myth: 2, prestige: 15, lore: '巨石中嵌有夜光晶脉，入夜不点灯烛，满室自生清辉' }
    ];


    // 传说母题库（默认「传说」档每座奇观配 1 句《水经注》/《希罗多德》式民间传说）
    const LEGENDS = {
        'homesick-queen':     '民间相传，远嫁的王后日夜思念故国山林，君王便命巧匠仿其故乡山势层台叠筑、遍植异木，以慰乡愁。',
        'irrigation-marvel':  '史志惊叹其引水登高之术，相传墙内暗藏铜管与螺旋机械，昼夜汲川而上，外人始终不得窥其奥秘。',
        'hubris-tower':       '乡老相传，此塔意欲与天比高，触怒苍穹，遭雷火劈裂；至今风雨之夜，塔下犹闻空谷呼啸。',
        'lost-library':       '后世学者每痛惜其典籍散佚，传言尚有孤本秘典藏于密室夹壁之中，寻访者至今络绎不绝。',
        'eternal-beacon':     '舟子世代传颂其顶上巨镜长明，晴夜三十里外，海面犹见一点光芒如星如月，归航者望之皆遥遥下拜。',
        'tomb-army':          '野史记其地宫机关密布，以水银为江河，千尊陶石甲士列阵护陵，数百年来无人敢擅入一步。',
        'love-mausoleum':     '歌谣传唱此陵役使数万工匠，历二十载方成；君王晚年常隔水遥望白石穹顶的倒影，直至终老。',
        'oracle-mist':        '香客言圣殿岩隙中常升起清冽山岚，祭司临烟诵词；历代列王兴兵之前，皆遣使来此问卜。',
        'colossus-harbor':    '海商夸言巨像当年昂立港门，桅樯自其足下穿过，渺如玩物；即便倾圮之后，断臂残铜仍要数百峰骆驼方能运尽。',
        'bazaar-labyrinth':   '行商戏称其中穹顶街巷千百、暗道相通，初来者若无向导，三日难寻出口；万国奇货，无所不有。',
        'sky-fortress':       '军中传颂其绝壁孤径一夫当关，当年大军合围三载不得寸进，全赖绝顶一眼暗泉供千人饮用。',
        'canal-city':         '远客皆称此城不闻车马之声，百桥横跨碧波，夜半灯影摇曳水面，宛如星河落入人间。',
        'underground-haven':  '当地老幼犹记百年前外敌屡至，全城避入地下多层石厅，巨轮石门一闭，竟阖城安然无恙。',
        'architect-fate':     '坊间轶闻，总营造师倾尽平生心血成此杰构，落成之日却悄然隐去，只在柱础之下刻一处暗记。',
        'miracle-bells':      '旧志载每逢岁首或大旱，阁中巨钟不击而微鸣，全城老幼闻声，便知时序将变。',
        'stone-giants':       '岛民口耳相传，这些巨石雕像并非人力拖拽而来，而是先祖祷告之后，自行移步至海岸守望。',
        'thousand-pagodas':   '朝圣者言登高远眺，晨雾中佛塔金顶多不可数，如林海浮沉；诵经之声随风飘荡，十里不绝。',
        'star-lines':         '历代过客唯有登临附近绝峰，方能看清大地巨画全貌：或以为祭天历图，或以为引神降临之路。',
        'floating-myth':      '异志称其基座悬空，不染尘土，入夜星辉贯顶而下，凡人仰望，皆叹非世间匠作所能企及。',
        'bridge-master':      '里巷歌谣颂其石拱凌空、不立一柱而千年不塌；昔年大水冲毁两岸堤屋，唯此桥稳如磐石。'
    };

    // 原型字段规整、映射至 15 套参数化城图母版（bp）
    const W = (id, name, base, coreText, stage, ideas, civ, faith, host, site, motive, bp, forms, size, risk, legend, extra) => Object.assign({
        id, name, base, core: coreText, stage, ideas: ideas || [], civ: civ || {}, faith: faith || {},
        host, site: site || {}, motive: motive || {}, bp,
        forms: forms || { east: name, mideast: name, west: name, auto: name },
        size: size || { w: [70, 120], d: [70, 120], h: [18, 42] },
        risk: Object.assign({ war: 1, quake: 1, fire: 1, neglect: 1 }, risk || {}),
        legend: legend || ['architect-fate'],
        myth: 0
    }, extra || {});

    // 70 个奇观原型（严格按 13 大母体组织）
    const WONDER_PROTOS = [
        // ===== 1. 奇观城 (13) — 严选门槛：常规须全球前 2% 且 ≥ 12 万（小世界缩放不低于 6 万）；绝地奇城 ≥ 5 万；规整帝都须前 3 且 ≥ 22 万帝国都城 =====
        W('city-canal',    '水城',       'city', '以水道代街，百桥连坊', [4, 8], ['walls', 'coin'], { maritime: 1.8, agrarian: 1.3 }, {}, ['city'],
          { any: ['lagoon', 'delta', 'riverBig'] }, { prosper: 3 }, 'city-canal',
          { east: '水城', mideast: '水城', west: '水城', auto: '水城' }, null, { neglect: 1.1 }, ['canal-city'],
          { cityForm: { kind: 'canal', nick: '水城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-aqueduct', '高架引水渠城', 'city', '从近郊水源架券引水，入城分注浴场与灌田', [4, 8], ['walls', 'bureau'], { agrarian: 1.65, maritime: 1.1 }, {}, ['city'],
          {}, { prosper: 4, imperium: 3 }, 'city-aqueduct',
          { east: '渠城', mideast: '渠城', west: '渠城', auto: '渠城' }, null, { neglect: 1.2 }, ['irrigation-marvel'],
          { cityForm: { kind: 'aqueduct', nick: '渠城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-lake',     '湖心城',     'city', '筑城湖岛，长堤通岸', [3, 8], ['walls'], { agrarian: 1.5, 'new-world': 2.0 }, {}, ['city'],
          { any: ['lakeCoast'] }, { capital: 3, prosper: 2 }, 'city-lake',
          { east: '湖心城', mideast: '湖心城', west: '湖心城', auto: '湖心城' }, null, { war: 0.8 }, ['canal-city'],
          { cityForm: { kind: 'lake-island', nick: '湖心城' }, companionWork: 'work-causeway', cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-reef',     '海上石城',   'city', '垒巨石于礁上，成人工岛群', [2, 5], [], { maritime: 2.0, tribal: 1.6 }, {}, ['city'],
          { any: ['reef', 'islandPort'] }, { prosper: 2 }, 'city-reef',
          { east: '海上石城', mideast: '海上石城', west: '海上石城', auto: '海上石城' }, null, { neglect: 1.3 }, ['stone-giants'],
          { cityForm: { kind: 'canal', nick: '海上石城' }, cityCond: { popRank: 0.04, minPop: 50000, extreme: true, extremeSite: ['reef', 'islandPort'] } }),
        W('city-cliff',    '崖城',       'city', '全城凿壁贴崖，层层叠筑', [3, 7], ['walls'], { highland: 1.8, agrarian: 1.1 }, {}, ['city'],
          { any: ['cliff', 'aridCanyon'] }, { prosper: 2 }, 'city-cliff',
          { east: '崖城', mideast: '崖城', west: '崖城', auto: '崖城' }, null, { war: 0.65, quake: 1.2 }, ['sky-fortress'],
          { cityForm: { kind: 'cliff', nick: '崖城' }, cityCond: { popRank: 0.04, minPop: 50000, extreme: true, extremeSite: ['cliff', 'aridCanyon'] } }),
        W('city-peak',     '山巅城',     'city', '高踞山脊，梯田环郭', [3, 7], ['walls'], { highland: 2.2, 'new-world': 1.6 }, {}, ['city'],
          { any: ['highland'] }, { capital: 2, prosper: 2 }, 'city-peak',
          { east: '山城', mideast: '山城', west: '山城', auto: '山城' }, null, { war: 0.6 }, ['sky-fortress'],
          { cityForm: { kind: 'cliff', nick: '山巅城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-under',    '地下城',     'city', '岩洞多层相通，暗门可以避兵', [3, 7], ['iron'], { highland: 1.5, agrarian: 1.3 }, {}, ['city'],
          { any: ['highland', 'semiArid', 'arid'] }, { siegeMany: 4 }, 'city-under',
          { east: '地下城', mideast: '地下城', west: '地下城', auto: '地下城' }, null, { war: 0.45, fire: 0.4 }, ['underground-haven'],
          { cityForm: { kind: 'underground', nick: '地下城' }, cityCond: { popRank: 0.04, minPop: 50000, extreme: true, sackedMin: 2 } }),
        W('city-round',    '圆城',       'city', '正圆双郭，宫城居天心', [4, 7], ['walls', 'bureau'], { agrarian: 1.4, maritime: 1.0 }, {}, ['city'],
          { any: ['plain', 'river'] }, { capitalNew: 4, imperium: 3 }, 'city-round',
          { east: '圆城', mideast: '圆城', west: '圆城', auto: '圆城' }, null, {}, ['architect-fate'],
          { cityForm: { kind: 'round', nick: '圆城' }, cityCond: { capital: true, popRank: 0.02, minPop: 120000 } }),
        W('city-planned',  '规划都城',   'city', '棋盘里坊，中轴御道贯城', [5, 8], ['bureau', 'walls'], { agrarian: 1.8 }, {}, ['city'],
          { any: ['plain', 'river'] }, { unify: 4, imperium: 3, capitalNew: 3 }, 'city-planned',
          { east: '都城', mideast: '都城', west: '都城', auto: '都城' }, null, {}, ['architect-fate'],
          { cityForm: { kind: 'planned', nick: '都城' }, cityCond: { capital: true, empire: true, topRank: 3, popRank: 0.01, minPopAbs: 220000 } }),
        W('city-temples',  '千寺之城',   'city', '城郭内外寺塔成林', [4, 7], ['walls'], { agrarian: 1.4, highland: 1.3 }, { dharmic: 2.0, polytheist: 1.5, ancestral: 1.2 }, ['city'],
          {}, { holyCity: 4, prosper: 2 }, 'city-temples',
          { east: '寺庙城', mideast: '寺院城', west: '寺院城', auto: '寺院城' }, null, { war: 1.1 }, ['thousand-pagodas'],
          { cityForm: { kind: 'temples', nick: '千寺之城' }, cityCond: { holy: true, popRank: 0.02, minPop: 120000 } }),
        W('city-mudtower', '高楼泥城',   'city', '泥砖高楼比肩林立，自成城墙', [4, 7], ['walls'], { agrarian: 1.2, pastoral: 1.2 }, {}, ['city'],
          { any: ['arid', 'semiArid', 'oasis'] }, { prosper: 2, siegeMany: 2 }, 'city-mudtower',
          { east: '土楼城', mideast: '土楼城', west: '土楼城', auto: '土楼城' }, null, { neglect: 1.3 }, ['underground-haven'],
          { cityForm: { kind: 'mudtower', nick: '土楼城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-gleam',    '白城 / 金城', 'city', '以通体白石或鎏金瓦饰闻名', [4, 8], ['coin', 'walls'], { maritime: 1.4, agrarian: 1.4 }, {}, ['city'],
          {}, { prosper: 4, hegemony: 3 }, 'city-gleam',
          { east: '白城', mideast: '白城', west: '白城', auto: '白城' }, null, { war: 1.2 }, ['architect-fate'],
          { cityForm: { kind: 'gleam', nick: '白城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),
        W('city-floating', '浮空城',     'city', '巨城凌空，浮于云海之上', [5, 8], ['academy'], {}, {}, ['city'],
          {}, { prosper: 3, imperium: 3 }, 'city-floating',
          { east: '浮空城', mideast: '浮空城', west: '浮空城', auto: '浮空城' }, null, { war: 0.5 }, ['floating-myth'],
          { myth: 2, cityForm: { kind: 'round', nick: '浮空城' }, cityCond: { popRank: 0.02, minPop: 120000 } }),

        // ===== 2. 宫殿 (8) =====
        W('palace-grand',   '超大宫城', 'palace', '宫中有宫，重檐殿宇以万间计', [5, 8], ['walls', 'bureau'], { agrarian: 1.8 }, {}, ['capital'],
          {}, { unify: 4, imperium: 4, capital: 3 }, 'bp-palace-axial',
          { east: '宫城', mideast: '王宫', west: '王宫', auto: '宫城' }, { w: [150, 240], d: [160, 260], h: [24, 48] }, { fire: 1.3 }, ['architect-fate']),
        W('palace-hanging', '悬园宫',   'palace', '宫中台地层层叠起，花木如悬半空', [4, 7], ['walls'], { agrarian: 1.5, maritime: 0.9, pastoral: 0.2 }, {}, ['capital'],
          { any: ['river', 'arid', 'semiArid'] }, { prosper: 4, hegemony: 2 }, 'bp-terrace-garden',
          { east: '空中花园', mideast: '空中花园', west: '空中花园', auto: '空中花园' }, { w: [100, 170], d: [100, 170], h: [22, 46] }, { quake: 1.2, neglect: 1.6 }, ['homesick-queen', 'irrigation-marvel'],
          { companionWork: 'work-aqueduct' }),
        W('palace-peak',    '山巅宫',   'palace', '宫堡依山层叠而上，直入云端', [4, 7], ['walls'], { highland: 2.2 }, { dharmic: 1.8 }, ['capital'],
          { any: ['highland', 'cliff'] }, { theocracy: 4, imperium: 2, prosper: 2 }, 'bp-terrace-garden',
          { east: '山顶行宫', mideast: '山顶行宫', west: '山顶行宫', auto: '山顶行宫' }, { w: [110, 180], d: [80, 140], h: [32, 65] }, { war: 0.7 }, ['sky-fortress']),
        W('palace-rock',    '巨岩宫',   'palace', '筑于平原孤岩绝顶之上', [4, 7], ['walls'], { agrarian: 1.3, highland: 1.4 }, {}, ['capital'],
          { any: ['isolatedPeak', 'cliff', 'highland'] }, { overthrow: 4, capital: 3 }, 'bp-cliff-sanctuary',
          { east: '岩宫', mideast: '岩石宫', west: '岩石宫', auto: '岩石宫' }, { w: [80, 130], d: [80, 130], h: [25, 55] }, { war: 0.55, neglect: 1.4 }, ['sky-fortress']),
        W('palace-pillars', '百柱宫',   'palace', '列柱如林、受万邦朝觐的大殿', [4, 6], ['walls', 'law'], { agrarian: 1.5, highland: 1.3 }, {}, ['capital'],
          {}, { imperium: 4, unify: 3, hegemony: 3 }, 'bp-colonnade-hall',
          { east: '柱廊宫', mideast: '柱廊宫', west: '柱廊宫', auto: '柱廊宫' }, { w: [120, 190], d: [110, 180], h: [20, 38] }, { fire: 1.25 }, ['architect-fate']),
        W('palace-water',   '水上宫',   'palace', '白玉宫殿立于湖心，倒影浮波', [4, 8], ['walls'], { agrarian: 1.3, maritime: 1.4 }, {}, ['capital'],
          { any: ['water', 'lakeCoast', 'river'] }, { prosper: 4 }, 'bp-water-garden',
          { east: '水上宫殿', mideast: '水上宫殿', west: '水上宫殿', auto: '水上宫殿' }, { w: [95, 160], d: [95, 160], h: [16, 32] }, { fire: 0.7 }, ['canal-city']),
        W('palace-summer',  '离宫',     'palace', '城郊山水大苑，避暑理政', [5, 8], ['bureau'], { agrarian: 1.6 }, {}, ['capitalOut'],
          {}, { prosper: 4, hegemony: 3 }, 'bp-palace-axial',
          { east: '行宫', mideast: '夏宫', west: '夏宫', auto: '行宫' }, { w: [140, 240], d: [140, 240], h: [18, 36] }, { war: 1.35, fire: 1.3 }, ['homesick-queen']),
        W('palace-ice',     '冰宫',     'palace', '以寒冰玄晶筑成，岁岁重修', [4, 8], ['walls'], {}, {}, ['capital'],
          { any: ['cold'] }, { prosper: 3 }, 'bp-palace-axial',
          { east: '冰宫', mideast: '冰宫', west: '冰宫', auto: '冰宫' }, { w: [85, 140], d: [85, 140], h: [18, 34] }, { neglect: 1.8 }, ['floating-myth'],
          { myth: 1 }),

        // ===== 3. 圣所 (11) =====
        W('sanc-ziggurat',  '阶梯塔庙', 'sanctuary', '层阶递升、意欲通天的圣塔', [3, 5], ['walls'], { agrarian: 1.6 }, { polytheist: 1.8, ancestral: 1.4 }, ['holyOrCap'],
          { any: ['river', 'plain', 'arid', 'semiArid'] }, { prosper: 3, religion: 3, unify: 2 }, 'bp-stepped-temple',
          { east: '塔庙', mideast: '塔庙', west: '塔庙', auto: '塔庙' }, { w: [90, 140], d: [90, 140], h: [45, 90] }, { quake: 1.3, neglect: 1.4 }, ['hubris-tower']),
        W('sanc-complex',   '巨庙群',   'sanctuary', '殿宇回廊相连，自成一座圣城', [4, 7], ['walls', 'law'], { agrarian: 1.6 }, { polytheist: 1.8, dharmic: 1.8, theocracy: 1.5 }, ['holyOrCap'],
          {}, { theocracy: 4, prosper: 3, religion: 3 }, 'bp-stepped-temple',
          { east: '寺院群', mideast: '神庙群', west: '神庙群', auto: '寺庙群' }, { w: [150, 240], d: [150, 240], h: [32, 68] }, { neglect: 1.3 }, ['thousand-pagodas']),
        W('sanc-dome',      '大穹顶殿', 'sanctuary', '无柱巨穹凌空，冠绝当世', [5, 8], ['walls', 'bureau'], { agrarian: 1.4, maritime: 1.3 }, { monotheist: 2.2, dualist: 1.8 }, ['holyOrCap'],
          {}, { imperium: 3, religion: 4, holyWarWon: 3, prosper: 3 }, 'bp-grand-dome',
          { east: '大殿', mideast: '清真寺', west: '大教堂', auto: '穹顶大殿' }, { w: [100, 160], d: [100, 160], h: [42, 76] }, { quake: 1.25 }, ['architect-fate']),
        W('sanc-pantheon',  '万神殿',   'sanctuary', '诸神共祀的穹顶圆厅', [4, 6], ['walls', 'law'], { agrarian: 1.4, maritime: 1.4 }, { polytheist: 2.2 }, ['capital'],
          {}, { imperium: 4, unify: 3, prosper: 3 }, 'bp-colonnade-hall',
          { east: '万神殿', mideast: '万神殿', west: '万神殿', auto: '万神殿' }, { w: [75, 115], d: [90, 130], h: [32, 48] }, { fire: 0.6 }, ['architect-fate']),
        W('sanc-grotto',    '石窟群',   'sanctuary', '沿崖壁绵延开凿石窟数百', [4, 7], ['iron'], { agrarian: 1.3, highland: 1.5 }, { dharmic: 2.4, dualist: 1.3 }, ['wildCliff'],
          { any: ['cliff', 'aridCanyon', 'highland'] }, { religion: 4, prosper: 3 }, 'bp-cliff-sanctuary',
          { east: '石窟', mideast: '石窟', west: '石窟', auto: '石窟' }, { w: [140, 230], d: [45, 80], h: [28, 60] }, { fire: 0.3, war: 0.7 }, ['thousand-pagodas']),
        W('sanc-cliff',     '悬崖寺',   'sanctuary', '楼阁飞悬于万仞绝壁半空', [4, 7], ['walls'], { highland: 1.9 }, { dharmic: 1.5, monotheist: 1.3, ancestral: 1.3 }, ['wildCliff'],
          { any: ['cliff', 'highland'] }, { religion: 3, theocracy: 2 }, 'bp-cliff-sanctuary',
          { east: '山寺', mideast: '修道院', west: '修道院', auto: '山寺' }, { w: [65, 110], d: [45, 75], h: [25, 55] }, { war: 0.5, quake: 1.4 }, ['sky-fortress']),
        W('sanc-altar',     '祭天坛',   'sanctuary', '三层汉白玉同心圆坛，用以祭天', [4, 8], ['walls', 'law'], { agrarian: 1.9 }, { ancestral: 2.4, philosophy: 1.5 }, ['capital'],
          {}, { unify: 4, imperium: 4, prosper: 2 }, 'bp-circular-altar',
          { east: '祭坛', mideast: '祭坛', west: '祭坛', auto: '祭坛' }, { w: [120, 190], d: [120, 190], h: [14, 30] }, { fire: 0.5 }, ['architect-fate']),
        W('sanc-henge',     '巨石圈',   'sanctuary', '巨石依二至二分日出方位环列', [1, 3], [], { tribal: 2.0, pastoral: 1.3 }, { shamanic: 2.2, polytheist: 1.4 }, ['wild'],
          { any: ['plain', 'highland'] }, { religion: 3, early: 4 }, 'bp-circular-altar',
          { east: '巨石阵', mideast: '巨石阵', west: '巨石阵', auto: '巨石阵' }, { w: [65, 110], d: [65, 110], h: [6, 12] }, { fire: 0.1, war: 0.4, neglect: 0.4 }, ['stone-giants']),
        W('sanc-sea',       '海上神社', 'sanctuary', '潮涨时朱阁廊桥如浮碧波之上', [4, 7], ['walls'], { maritime: 2.0 }, { ancestral: 1.8, polytheist: 1.6, shamanic: 1.4 }, ['portOrCoast'],
          { any: ['coast', 'lagoon'] }, { religion: 3, prosper: 3 }, 'bp-water-garden',
          { east: '海神庙', mideast: '海神庙', west: '海神庙', auto: '海神庙' }, { w: [85, 140], d: [85, 140], h: [14, 28] }, { quake: 1.2 }, ['canal-city']),
        W('sanc-tree',      '圣树殿',   'sanctuary', '绕千年巨木或圣泉筑起的林中圣殿', [2, 7], [], { tribal: 1.8, 'new-world': 1.6 }, { shamanic: 2.5, dharmic: 1.3 }, ['wildForest'],
          { any: ['forest'] }, { religion: 4, early: 2 }, 'bp-water-garden',
          { east: '圣树殿', mideast: '圣树殿', west: '圣树殿', auto: '圣树殿' }, { w: [80, 130], d: [80, 130], h: [24, 52] }, { fire: 1.5 }, ['oracle-mist']),
        W('sanc-oracle',    '神谕所',   'sanctuary', '深谷群山间卜问兴亡的圣域', [3, 5], ['writing'], { maritime: 1.5, highland: 1.5 }, { polytheist: 2.2 }, ['wildCliff'],
          { any: ['highland', 'cliff'] }, { religion: 3, prosper: 2 }, 'bp-colonnade-hall',
          { east: '神谕所', mideast: '神谕所', west: '神谕所', auto: '神谕所' }, { w: [70, 115], d: [70, 115], h: [16, 30] }, { quake: 1.3 }, ['oracle-mist']),

        // ===== 4. 陵寝 (7) =====
        W('tomb-pyramid',   '方锥陵',   'tomb', '巨石砌成的四棱方锥', [2, 5], ['walls'], { agrarian: 2.0, 'new-world': 1.6 }, { polytheist: 1.5, ancestral: 1.5 }, ['mausoleumOrCapOut'],
          { any: ['arid', 'semiArid', 'river', 'plain'] }, { founder: 4, imperium: 3, prosper: 3 }, 'bp-pyramid-tomb',
          { east: '金字塔', mideast: '金字塔', west: '金字塔', auto: '金字塔' }, { w: [150, 240], d: [150, 240], h: [85, 150] }, { fire: 0.1, quake: 0.5, neglect: 0.3 }, ['tomb-army']),
        W('tomb-terracotta','地宫军阵', 'tomb', '陵丘之下以千军万马陪葬', [4, 7], ['iron', 'bureau'], { agrarian: 2.0 }, { ancestral: 1.8 }, ['mausoleumOrCapOut'],
          {}, { founder: 5, unify: 4, imperium: 4 }, 'bp-pyramid-tomb',
          { east: '陶俑坑', mideast: '陶俑坑', west: '陶俑坑', auto: '陶俑坑' }, { w: [160, 260], d: [160, 260], h: [35, 70] }, { fire: 0.6, war: 0.8 }, ['tomb-army']),
        W('tomb-dome',      '穹顶陵园', 'tomb', '白石巨穹前临镜池，园林左右对称', [5, 8], ['walls', 'coin'], { agrarian: 1.5 }, { monotheist: 1.8, dualist: 1.5 }, ['mausoleumOrCapOut'],
          { any: ['river', 'plain'] }, { prosper: 4, founder: 2 }, 'bp-grand-dome',
          { east: '穹顶陵园', mideast: '穹顶陵园', west: '穹顶陵园', auto: '穹顶陵园' }, { w: [110, 180], d: [140, 230], h: [45, 78] }, { fire: 0.5 }, ['love-mausoleum']),
        W('tomb-kurgan',    '草原冢群', 'tomb', '草原上连片隆起的王陵巨冢', [2, 6], [], { pastoral: 2.6 }, { shamanic: 1.6 }, ['wildSteppe'],
          { any: ['steppe', 'plain'] }, { founder: 4, hegemony: 3, nomad: 3 }, 'bp-pyramid-tomb',
          { east: '古墓群', mideast: '古墓群', west: '古墓群', auto: '古墓群' }, { w: [120, 210], d: [120, 210], h: [12, 28] }, { fire: 0.2, neglect: 0.6 }, ['tomb-army']),
        W('tomb-rockcut',   '岩凿王陵', 'tomb', '华丽立面整面凿入赤色崖壁', [3, 6], ['iron'], { agrarian: 1.3, highland: 1.5 }, {}, ['wildCliff'],
          { any: ['cliff', 'aridCanyon', 'arid'] }, { founder: 3, prosper: 3 }, 'bp-cliff-sanctuary',
          { east: '石窟陵墓', mideast: '石窟陵墓', west: '石窟陵墓', auto: '石窟陵墓' }, { w: [95, 160], d: [50, 85], h: [30, 55] }, { fire: 0.2, war: 0.6 }, ['tomb-army']),
        W('tomb-dolmen',    '巨石古墓', 'tomb', '以巨石架顶的史前先王墓室', [1, 3], [], { tribal: 2.2, highland: 1.3 }, { shamanic: 1.8, ancestral: 1.5 }, ['wild'],
          {}, { early: 4, founder: 2 }, 'bp-pyramid-tomb',
          { east: '巨石墓', mideast: '巨石墓', west: '巨石墓', auto: '巨石墓' }, { w: [55, 95], d: [55, 95], h: [8, 16] }, { fire: 0.1, neglect: 0.35 }, ['stone-giants']),
        W('tomb-island',    '亡者之岛', 'tomb', '整座海岛辟为历代圣王陵域', [3, 7], [], { maritime: 2.2 }, { ancestral: 1.5, polytheist: 1.4 }, ['portOrCoast'],
          { any: ['coast', 'islandPort'] }, { founder: 3, religion: 3 }, 'bp-water-garden',
          { east: '陵园岛', mideast: '陵园岛', west: '陵园岛', auto: '陵园岛' }, { w: [120, 200], d: [120, 200], h: [14, 28] }, { war: 0.7 }, ['stone-giants']),

        // ===== 5. 高塔 (4) & 6. 纪念物 (6) =====
        W('tower-highest',  '当世最高塔', 'tower', '层檐叠起，冠绝天下，十里之外可望', [4, 8], ['walls'], { agrarian: 1.5, maritime: 1.2 }, {}, ['city'],
          {}, { prosper: 4, religion: 3, unify: 2 }, 'bp-tall-tower',
          { east: '宝塔', mideast: '宣礼塔', west: '钟塔', auto: '高塔' }, { w: [48, 78], d: [48, 78], h: [65, 135] }, { quake: 1.6, fire: 1.4 }, ['hubris-tower']),
        W('tower-leaning',  '斜塔',       'tower', '地基沉陷，塔身倾而不倒，反成奇观', [5, 8], ['walls'], { maritime: 1.4, agrarian: 1.3 }, {}, ['city'],
          { any: ['softAlluvial', 'river', 'delta'] }, { prosper: 3, religion: 2 }, 'bp-tall-tower',
          { east: '斜塔', mideast: '斜塔', west: '斜塔', auto: '斜塔' }, { w: [40, 62], d: [40, 62], h: [45, 72] }, { quake: 1.8 }, ['architect-fate'],
          { bpOpt: { lean: true } }),
        W('tower-spiral',   '螺旋塔',     'tower', '宽阔坡道绕塔身盘旋，直抵塔顶', [4, 7], ['walls'], { agrarian: 1.3 }, { monotheist: 1.8, dualist: 1.6 }, ['holyOrCap'],
          { any: ['arid', 'semiArid', 'river'] }, { capital: 3, religion: 3, convert: 3 }, 'bp-tall-tower',
          { east: '螺旋塔', mideast: '螺旋塔', west: '螺旋塔', auto: '螺旋塔' }, { w: [55, 85], d: [55, 85], h: [50, 82] }, { quake: 1.2 }, ['hubris-tower'],
          { bpOpt: { spiral: true } }),
        W('tower-clock',    '大钟楼',     'tower', '水运或齿轮巨钟报时，全城作息随之', [6, 8], ['academy'], { agrarian: 1.4, maritime: 1.5 }, {}, ['city'],
          {}, { prosper: 3, idea: 4 }, 'bp-tall-tower',
          { east: '钟楼', mideast: '钟楼', west: '钟楼', auto: '钟楼' }, { w: [46, 72], d: [46, 72], h: [48, 86] }, { fire: 1.2 }, ['miracle-bells']),

        W('monu-colossus',  '巨像',       'monument', '青铜或石雕巨像，俯瞰港湾与都城', [3, 7], ['walls'], { maritime: 1.8, agrarian: 1.2 }, { polytheist: 1.6 }, ['portOrCap'],
          {}, { holyWarWon: 3, unify: 3, prosper: 3 }, 'bp-monument-plaza',
          { east: '巨像', mideast: '巨像', west: '巨像', auto: '巨像' }, { w: [50, 85], d: [50, 85], h: [32, 68] }, { quake: 1.9, war: 1.2 }, ['colossus-harbor']),
        W('monu-buddha',    '依山巨佛',   'monument', '就整面山崖雕出垂目巨像', [4, 7], ['iron'], { agrarian: 1.5, highland: 1.5 }, { dharmic: 2.6 }, ['wildCliff'],
          { any: ['cliff', 'river', 'highland'] }, { religion: 4, prosper: 3 }, 'bp-cliff-sanctuary',
          { east: '石佛', mideast: '石佛', west: '石佛', auto: '石佛' }, { w: [60, 100], d: [45, 75], h: [45, 88] }, { fire: 0.2, war: 0.7 }, ['thousand-pagodas']),
        W('monu-moai',      '石像群',     'monument', '海岸高台上成排矗立的先祖石像', [2, 5], [], { maritime: 1.8, tribal: 2.2 }, { ancestral: 2.0, shamanic: 1.8 }, ['portOrCoast'],
          { any: ['islandPort', 'coast'] }, { early: 3, religion: 2 }, 'bp-monument-plaza',
          { east: '石像群', mideast: '石像群', west: '石像群', auto: '石像群' }, { w: [80, 140], d: [45, 75], h: [10, 22] }, { fire: 0.1, neglect: 0.5 }, ['stone-giants']),
        W('monu-relief',    '王者崖刻',   'monument', '将帝国武功铭刻于要道绝壁', [4, 7], ['writing', 'law'], { agrarian: 1.4, highland: 1.4 }, {}, ['wildCliff'],
          { any: ['cliff', 'highland'] }, { unify: 4, imperium: 3, holyWarWon: 3 }, 'bp-cliff-sanctuary',
          { east: '摩崖石刻', mideast: '摩崖石刻', west: '摩崖石刻', auto: '摩崖石刻' }, { w: [70, 120], d: [30, 50], h: [18, 38] }, { fire: 0.1, war: 0.4, neglect: 0.3 }, ['architect-fate']),
        W('monu-geoglyph',  '大地巨画',   'monument', '绵延数里、唯登高可辨的神秘巨图', [2, 5], [], { 'new-world': 2.4, tribal: 1.6, highland: 1.4 }, { shamanic: 1.8, polytheist: 1.5 }, ['wild'],
          { any: ['arid', 'semiArid', 'highland'] }, { early: 3, religion: 3 }, 'bp-circular-altar',
          { east: '地画', mideast: '地画', west: '地画', auto: '地画' }, { w: [160, 260], d: [160, 260], h: [2, 4] }, { fire: 0.1, war: 0.2, neglect: 0.35 }, ['star-lines']),
        W('monu-arch',      '纪功柱 / 凯旋门', 'monument', '勒铭百战功勋的御道丰碑', [4, 8], ['walls'], { agrarian: 1.4, maritime: 1.3 }, {}, ['capital'],
          {}, { unify: 4, holyWarWon: 4, hegemony: 3 }, 'bp-monument-plaza',
          { east: '凯旋门', mideast: '凯旋门', west: '凯旋门', auto: '凯旋门' }, { w: [55, 90], d: [55, 90], h: [24, 46] }, { fire: 0.5 }, ['architect-fate']),

        // ===== 7. 园囿 (3) =====
        W('garden-myriad',  '万园之园',   'garden', '摹写天下名胜的皇家园林', [6, 8], ['bureau', 'coin'], { agrarian: 1.9 }, {}, ['capitalOut'],
          {}, { prosper: 5, hegemony: 3 }, 'bp-water-garden',
          { east: '皇家园林', mideast: '皇家园林', west: '皇家园林', auto: '皇家园林' }, { w: [180, 280], d: [180, 280], h: [16, 30] }, { war: 1.6, fire: 1.6 }, ['homesick-queen']),
        W('garden-floating','浮园',       'garden', '湖上编木覆泥为浮田，四季繁花', [3, 7], ['walls'], { 'new-world': 2.2, agrarian: 1.3 }, {}, ['city'],
          { any: ['lakeCoast', 'lagoon'] }, { prosper: 3 }, 'bp-water-garden',
          { east: '水上花园', mideast: '水上花园', west: '水上花园', auto: '水上花园' }, { w: [120, 200], d: [120, 200], h: [4, 10] }, { neglect: 1.2 }, ['canal-city']),
        W('garden-menagerie','奇珍苑',    'garden', '广罗四海珍禽异兽与奇花异木', [6, 8], ['navigation'], { maritime: 1.7, agrarian: 1.3 }, {}, ['capital'],
          {}, { hegemony: 4, prosper: 3, idea: 3 }, 'bp-water-garden',
          { east: '皇家兽苑', mideast: '皇家兽苑', west: '皇家兽苑', auto: '皇家兽苑' }, { w: [120, 190], d: [120, 190], h: [12, 24] }, { war: 1.3 }, ['homesick-queen']),

        // ===== 8. 港口 (3) =====
        W('harbor-lighthouse','大灯塔',   'harbor', '火镜高悬百米，照亮海路数十里', [4, 8], ['walls', 'coin'], { maritime: 2.2, agrarian: 1.1 }, {}, ['port'],
          { any: ['coast', 'islandPort'] }, { prosper: 4, hegemony: 3, companion: 4 }, 'bp-tall-tower',
          { east: '灯塔', mideast: '灯塔', west: '灯塔', auto: '灯塔' }, { w: [46, 70], d: [46, 70], h: [75, 130] }, { quake: 1.7 }, ['eternal-beacon'],
          { bpOpt: { beacon: true }, companionWork: 'work-breakwater' }),
        W('harbor-cothon',  '圆港',       'harbor', '双环内港，可隐藏战舰百艘', [4, 7], ['walls', 'coin'], { maritime: 2.5 }, {}, ['port'],
          { any: ['coast', 'lagoon'] }, { hegemony: 4, prosper: 3 }, 'bp-round-harbor',
          { east: '圆港', mideast: '圆港', west: '圆港', auto: '圆港' }, { w: [140, 230], d: [140, 230], h: [12, 22] }, { war: 1.2 }, ['colossus-harbor'], { companionWork: 'work-breakwater' }),
        W('harbor-arsenal', '巨型船坞',   'harbor', '分坞流水造舰的帝国海军船厂', [6, 8], ['navigation', 'coin'], { maritime: 2.3, agrarian: 1.1 }, {}, ['port'],
          { any: ['coast'] }, { hegemony: 4, idea: 3, prosper: 3 }, 'bp-round-harbor',
          { east: '船坞', mideast: '船坞', west: '船坞', auto: '船坞' }, { w: [150, 240], d: [110, 180], h: [16, 28] }, { fire: 1.4 }, ['architect-fate']),

        // ===== 9. 市集 (3) =====
        W('market-bazaar',  '大巴扎',     'market', '数千拱顶商铺以廊相连，自成一城', [5, 8], ['coin'], { agrarian: 1.4, maritime: 1.5 }, {}, ['city'],
          {}, { prosper: 4, hegemony: 2 }, 'bp-bazaar-complex',
          { east: '集市', mideast: '巴扎', west: '集市', auto: '集市' }, { w: [130, 220], d: [120, 200], h: [14, 24] }, { fire: 1.3 }, ['bazaar-labyrinth']),
        W('market-caravan', '大商栈',     'market', '可容千驼万马的丝路坚城客栈', [4, 7], ['coin'], { pastoral: 1.6, agrarian: 1.3 }, {}, ['city'],
          { any: ['arid', 'semiArid', 'steppe', 'oasis'] }, { prosper: 3 }, 'bp-bazaar-complex',
          { east: '商栈', mideast: '商栈', west: '商栈', auto: '商栈' }, { w: [95, 160], d: [95, 160], h: [12, 20] }, { war: 1.1 }, ['bazaar-labyrinth']),
        W('market-emporium','万国商馆',   'market', '四海番商各立馆舍、通货天下', [5, 8], ['coin', 'navigation'], { maritime: 2.0, agrarian: 1.3 }, {}, ['port'],
          { any: ['coast', 'river'] }, { prosper: 4, idea: 3 }, 'bp-bazaar-complex',
          { east: '商馆', mideast: '商馆', west: '商馆', auto: '商馆' }, { w: [120, 190], d: [110, 170], h: [16, 28] }, { fire: 1.2 }, ['bazaar-labyrinth']),

        // ===== 10. 学府 (3) =====
        W('acad-library',   '大图书馆',   'academy', '广收天下典籍数十万卷', [4, 8], ['writing'], { maritime: 1.5, agrarian: 1.5 }, { philosophy: 1.6 }, ['city'],
          {}, { prosper: 4, idea: 4 }, 'bp-colonnade-hall',
          { east: '藏书楼', mideast: '图书馆', west: '图书馆', auto: '图书馆' }, { w: [95, 155], d: [95, 155], h: [20, 36] }, { fire: 1.8, war: 1.5 }, ['lost-library']),
        W('acad-observatory','大观星台',  'academy', '以巨石浑仪与高台测天定历', [4, 8], ['writing', 'academy'], { agrarian: 1.4, highland: 1.4 }, {}, ['city'],
          {}, { prosper: 3, idea: 4 }, 'bp-circular-altar',
          { east: '观星台', mideast: '天文台', west: '天文台', auto: '天文台' }, { w: [75, 125], d: [75, 125], h: [18, 36] }, { quake: 1.1 }, ['miracle-bells']),
        W('acad-university','大书院 / 学宫','academy', '百家名士云集讲学的学府之首', [5, 8], ['academy'], { agrarian: 1.6, maritime: 1.3 }, { philosophy: 2.0, monotheist: 1.3 }, ['city'],
          {}, { idea: 4, prosper: 3 }, 'bp-colonnade-hall',
          { east: '书院', mideast: '学院', west: '大学', auto: '学院' }, { w: [110, 180], d: [100, 165], h: [18, 32] }, { fire: 1.2 }, ['lost-library']),

        // ===== 11. 公共场馆 (3) =====
        W('arena-colosseum','大竞技场',   'arena', '环形看台层叠，可容数万观众齐声呐喊', [4, 7], ['walls', 'law'], { agrarian: 1.4, maritime: 1.5 }, {}, ['city'],
          {}, { imperium: 4, prosper: 4, hegemony: 3 }, 'bp-oval-arena',
          { east: '竞技场', mideast: '竞技场', west: '竞技场', auto: '竞技场' }, { w: [130, 195], d: [105, 160], h: [36, 54] }, { quake: 1.3 }, ['architect-fate']),
        W('arena-ballcourt','仪式大球场', 'arena', '高墙夹峙、举行仪式球赛的圣场', [3, 6], ['walls'], { 'new-world': 2.6, tribal: 1.3 }, { polytheist: 1.5 }, ['city'],
          {}, { prosper: 3, religion: 3 }, 'bp-oval-arena',
          { east: '球场', mideast: '球场', west: '球场', auto: '球场' }, { w: [100, 165], d: [60, 95], h: [12, 22] }, { neglect: 1.1 }, ['oracle-mist']),
        W('arena-baths',    '大浴场',     'arena', '巨穹下冷热汤池相连，渡槽引水，旁附园苑', [4, 7], ['walls', 'bureau'], { agrarian: 1.3, maritime: 1.5 }, {}, ['city'],
          {}, { prosper: 4, imperium: 3 }, 'bp-grand-dome',
          { east: '浴场', mideast: '浴场', west: '浴场', auto: '浴场' }, { w: [110, 180], d: [100, 160], h: [24, 42] }, { neglect: 1.3 }, ['irrigation-marvel'],
          { companionWork: 'work-aqueduct' }),

        // ===== 12. 要塞 (3) =====
        W('fort-cliff',     '天险城堡',   'fort', '雄踞绝壁孤关，万夫莫开', [4, 8], ['walls'], { highland: 1.8, agrarian: 1.3 }, {}, ['fort'],
          { any: ['cliff', 'highland'] }, { frontier: 4, siegeHold: 5 }, 'bp-fort-bridge',
          { east: '山关', mideast: '山堡', west: '山堡', auto: '山堡' }, { w: [100, 170], d: [90, 150], h: [24, 48] }, { war: 0.55 }, ['sky-fortress'],
          { bpOpt: { kind: 'cliff-fort' } }),
        W('fort-sea',       '海上要塞',   'fort', '整座礁岛筑为扼守海峡的石堡', [4, 8], ['walls'], { maritime: 2.0 }, {}, ['fortOrPort'],
          { any: ['coast', 'islandPort'] }, { frontier: 3, hegemony: 3 }, 'bp-fort-bridge',
          { east: '海上要塞', mideast: '海上要塞', west: '海上要塞', auto: '海上要塞' }, { w: [95, 160], d: [95, 160], h: [26, 52] }, { war: 0.65 }, ['sky-fortress'],
          { bpOpt: { kind: 'sea-fort' } }),
        W('fort-star',      '星形棱堡',   'fort', '锐角棱堡环以深壕，火炮交叉不留死角', [7, 8], ['gunpowder'], { agrarian: 1.3, maritime: 1.4 }, {}, ['fort'],
          {}, { frontier: 4, idea: 3 }, 'bp-fort-bridge',
          { east: '棱堡', mideast: '棱堡', west: '棱堡', auto: '棱堡' }, { w: [130, 210], d: [130, 210], h: [16, 28] }, { war: 0.5 }, ['sky-fortress'],
          { bpOpt: { kind: 'star-fort' } }),

        // ===== 13. 桥与门 (3) =====
        W('bridge-grand',   '飞虹巨桥',   'bridge', '多孔石拱飞跨大河', [4, 8], ['walls', 'iron'], { agrarian: 1.5, maritime: 1.3 }, {}, ['bridgeOrRiver'],
          { any: ['river'] }, { prosper: 3, unify: 3 }, 'bp-fort-bridge',
          { east: '石拱桥', mideast: '石拱桥', west: '石拱桥', auto: '石拱桥' }, { w: [150, 260], d: [26, 44], h: [16, 32] }, { quake: 1.2 }, ['bridge-master'],
          { bpOpt: { kind: 'grand-bridge' } }),
        W('bridge-covered', '廊桥 / 屋桥','bridge', '跨川长桥上商铺楼阁鳞次栉比', [5, 8], ['coin'], { agrarian: 1.4, maritime: 1.6 }, {}, ['bridgeOrRiver'],
          { any: ['river'] }, { prosper: 4 }, 'bp-fort-bridge',
          { east: '廊桥', mideast: '廊桥', west: '廊桥', auto: '廊桥' }, { w: [120, 210], d: [32, 52], h: [18, 30] }, { fire: 1.4 }, ['bridge-master'],
          { bpOpt: { kind: 'covered-bridge' } }),
        W('bridge-gate',    '巨门',       'bridge', '琉璃砖砌就的巨大城门，为帝国象征', [4, 8], ['walls'], { agrarian: 1.6 }, {}, ['capital'],
          {}, { imperium: 4, unify: 3, holyWarWon: 3 }, 'bp-fort-bridge',
          { east: '城门', mideast: '城门', west: '城门', auto: '城门' }, { w: [80, 130], d: [45, 75], h: [26, 48] }, { war: 1.1 }, ['architect-fate'],
          { bpOpt: { kind: 'grand-gate' } })
    ];

    // 基础结构沿用城图的米制母版。术式、选址与奇观生涯各自独立。
    function arcane(id, name, base, lore, bp, site, trait, host='city', opt={}) {
        const size = base==='tower' ? {w:[80,120],d:[85,130],h:[72,126]}
            : base==='bridge' ? {w:[150,240],d:[26,42],h:[18,34]}
            : {w:[95,170],d:[90,155],h:[24,50]};
        return W('magic-'+id,name,base,lore,[3,8],[],{}, {},[host],site,
            {prosper:2,idea:3,early:1,founder:1,imperium:2,religion:2,frontier:base==='fort'?5:1},
            'bp-'+bp,null,size,{},[],{myth:3,signature:'tr-'+trait,bpOpt:opt});
    }
    WONDER_PROTOS.push(
        arcane('spire','法师塔','tower','盘旋塔身的石阶疏导过盛的魔风，塔顶铜针再将余力导回地脉','tall-tower',{any:['leyNode','manaSurge']},'runes','city',{spiral:true,beacon:true}),
        arcane('academy','魔法学院','academy','各院合用一座观风庭，每场考试都在当地魔潮最低时举行','colonnade-hall',{all:['manaHigh','greatCity']},'fold'),
        arcane('stars','观象台','academy','晶臂随星辰运转，在石盘上刻出次日的魔潮刻度','circular-altar',{all:['highland']},'hour'),
        arcane('well','地脉井','monument','井壁分层截流，值守人侧耳辨听回声，以调节各道灵脉的流量','circular-altar',{any:['leyHub','magic-hub']},'crystal'),
        arcane('seal','封印门','fort','守门人逐日填补门框的缺口，裂隙因此止步于墙外','fort-bridge',{any:['magic-rift','magic-miasma']},'mend','fort',{kind:'star-fort'}),
        arcane('rainbow','虹桥','bridge','桥面借水雾折光，每逢退潮便显出第二条桥道','fort-bridge',{all:['river'],any:['wind:sky','wind:tide','leyLine']},'shifting','bridgeOrRiver',{kind:'grand-bridge'}),
        arcane('tree','圣树庙','sanctuary','树根沿灵脉蔓延，远方林地的雨水顺根脉汇入圣池','water-garden',{any:['magic-grove','wind:green']},'mend'),
        arcane('forge','熔炉','market','工匠在环形炉街按风向轮换炉火，趁魔力退去时为铸件淬火','bazaar-complex',{any:['magic-ember','wind:fire']},'ember'),
        arcane('library','魔法图书馆','academy','书页上的字迹随季节显隐，抄本须在一年四季各校一次','colonnade-hall',{any:['leyLine','manaHigh']},'fold','capital'),
        arcane('gate','传送门','monument','两地守门人同时转动内环，封缄的信件便能递到对方手中','circular-altar',{any:['leyNode','manaSurge']},'runes'),
        arcane('fire','圣火殿','sanctuary','每逢魔潮退去，百姓把各家的余焰送来养护圣火','grand-dome',{any:['wind:fire','magic-ember']},'ember'),
        arcane('dragon','龙陵','tomb','石门下的热气随山腹起伏吞吐，守陵人称之为龙息','pyramid-tomb',{any:['highland','isolatedPeak']},'hour','mausoleumOrCapOut'),
        arcane('guard','石像城墙','fort','城墙每一段各由一尊石像守望，察觉魔瘴时便一齐转向城外','fort-bridge',{all:['wildMagic']},'guardian','fort',{kind:'cliff-fort'}),
        arcane('garden','空中花园','garden','各座花台靠地脉托举，灌溉前须先卸下相应重量的压舱石','terrace-garden',{any:['magic-isle']},'floating'),
        arcane('tide','潮汐庙','sanctuary','潮水漫上大殿最后一级台阶时，铜钟便自海底传回风讯','grand-dome',{all:['coast'],any:['magic-storm','wind:tide','islandPort']},'guardian','port'),
        arcane('frost','冰宫','palace','冰晶封存历代誓言，每年初雪到来时由司礼官在殿内重放','palace-axial',{any:['wind:frost','magic-frost']},'crystal','capital')
    );
    // 由营造事件选择当年合适的港埠、市镇和牧场。kit 对应世界标志与城内共用的构件组合。
    WONDER_PROTOS.push(W('market-grain', '千仓台', 'market', '多层高台上成排的扇形仓顶，坡道直抵河埠', [4, 8], ['writing'], {agrarian: 1.75}, {}, ['city'],
        {all: ['grain', 'river']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-bazaar-complex', null, { w:[128,202], d:[152,214], h:[36,58] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('arena-moot', '会盟帐庭', 'arena', '数圈白帐向一面高旗开口，外圈留出马道', [2, 8], [], {pastoral: 1.75}, {}, ['city'],
        {all: ['pasture', 'steppe']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-oval-arena', null, { w:[166,240], d:[166,240], h:[20,39] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('monument-stepwell', '百级深井', 'monument', '倒置阶梯方锥沉入地下，井底一线水光', [3, 8], [], {}, {}, ['city'],
        {all: ['aquifer'], any: ['arid', 'semiArid', 'oasis']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-circular-altar', null, { w:[119,164], d:[135,209], h:[25,48] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('market-kilns', '千窑坡', 'market', '长窑顺坡而上，窑口呈鱼骨状排列', [3, 8], [], {}, {}, ['city'],
        {all: ['clay', 'water'], any: ['slope', 'highland']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-bazaar-complex', null, { w:[119,180], d:[175,250], h:[33,53] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('arena-crescent', '半月剧场', 'arena', '半圆石座切入山坡，尽头单面高台面向海湾或谷地', [5, 8], ['walls'], {}, {}, ['city'],
        {all: ['greatCity'], any: ['slope', 'highland', 'cliff']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-oval-arena', null, { w:[148,221], d:[125,176], h:[34,53] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('harbor-salt', '银田盐城', 'harbor', '晒池从海岸向城内逐级变白，盐堆沿堤排列', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast', 'sun']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-round-harbor', null, { w:[175,274], d:[148,237], h:[25,43] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('arena-horses', '万马围场', 'arena', '回字跑道包围长排马厩，放牧口扇形散开', [4, 8], [], {pastoral: 1.75}, {}, ['city'],
        {all: ['pasture'], any: ['steppe', 'plain']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-oval-arena', null, { w:[165,251], d:[230,311], h:[33,54] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('academy-senate', '百席议事院', 'academy', '马蹄形席廊围住露天讲坛，各城旗帜立在席后', [3, 8], ['writing'], {}, {}, ['capital'],
        {any: ['greatCity', 'plain']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-colonnade-hall', null, { w:[143,218], d:[139,201], h:[46,72] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('tomb-longboat', '舟葬王陵', 'tomb', '覆舟形土丘露出高翘船首，石列标出旧岸线', [2, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-pyramid-tomb', null, { w:[131,213], d:[123,168], h:[29,49] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('academy-print', '万版印坊', 'academy', '两翼晾纸廊夹着长排版库，院中可见压印机架', [6, 8], ['print', 'academy'], {}, {}, ['city'],
        {all: ['greatCity']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-colonnade-hall', null, { w:[121,192], d:[135,198], h:[33,54] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('market-dye', '彩池染坊', 'market', '圆形染池成片铺开，长幅织物悬在廊架之间', [6, 8], ['coin'], {}, {}, ['city'],
        {all: ['water']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-bazaar-complex', null, { w:[136,214], d:[116,169], h:[29,45] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('monument-mills', '风磨长堤', 'monument', '多座十字翼风磨沿堤错列，风向改变时叶轮换向', [6, 8], [], {}, {}, ['city'],
        {all: ['lowland', 'water'], any: ['coast', 'delta', 'riverBig']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-monument-plaza', null, { w:[213,276], d:[91,143], h:[37,59] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('magic-windsails', '缚风港', 'harbor', '三面巨帆固定在港池两翼，绳索把风引向出港航道', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast'], any: ['wind:sky', 'wind:tide', 'manaHigh']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-round-harbor', null, { w:[180,277], d:[133,229], h:[79,137] }, null, [], {kit: true, waterfront: 'coast', myth: 3, signature: 'tr-fold'}));
    WONDER_PROTOS.push(W('magic-mirrors', '追日镜庭', 'garden', '山坳四周竖起金属镜瓣，光斑扫过中央暖圃', [4, 8], [], {highland: 1.75}, {}, ['city'],
        {any: ['cold', 'highland', 'cliff']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-terrace-garden', null, { w:[143,206], d:[147,229], h:[75,121] }, null, [], {kit: true, myth: 3, signature: 'tr-crystal'}));
    WONDER_PROTOS.push(W('magic-dream', '百梦医坊', 'sanctuary', '茧形病房悬在水庭上，苏醒时外壳逐瓣打开', [4, 8], [], {}, {}, ['city'],
        {any: ['leyLine', 'leyNode', 'magic-grove']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-grand-dome', null, { w:[173,272], d:[147,209], h:[58,101] }, null, [], {kit: true, myth: 3, signature: 'tr-mend'}));
    WONDER_PROTOS.push(W('magic-seasons', '四时种圃', 'garden', '一座环院分成花、叶、果、雪四瓣', [4, 8], [], {agrarian: 1.75}, {}, ['city'],
        {all: ['grain', 'water']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-water-garden', null, { w:[219,298], d:[218,296], h:[68,108] }, null, [], {kit: true, myth: 3, signature: 'tr-hour'}));
    WONDER_PROTOS.push(W('magic-echo', '回声剧院', 'arena', '碎镜围成弧幕，旧城轮廓在舞台上重现', [5, 8], ['writing'], {}, {}, ['city'],
        {}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-oval-arena', null, { w:[161,241], d:[133,219], h:[65,101] }, null, [], {kit: true, myth: 3, signature: 'tr-shifting'}));
    WONDER_PROTOS.push(W('magic-blades', '化剑碑园', 'monument', '折断的兵刃汇入一道银流，在末端凝成农具', [4, 8], ['iron'], {}, {}, ['city'],
        {all: ['metal']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-monument-plaza', null, { w:[147,213], d:[181,255], h:[72,135] }, null, [], {kit: true, myth: 3, signature: 'tr-mend'}));
    WONDER_PROTOS.push(W('harbor-slips', '百艘船坞', 'harbor', '梳齿状干坞切入岸边，半成品龙骨从排架间伸出', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast', 'timber'], any: ['lagoon', 'islandPort', 'shelter']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-round-harbor', null, { w:[185,280], d:[154,242], h:[46,76] }, null, [], {kit: true, waterfront: 'coast'}));
    WONDER_PROTOS.push(W('harbor-tidewheels', '潮汐磨坊群', 'harbor', '堤内半月蓄水池，闸下串起一列水轮', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast'], any: ['lagoon', 'delta', 'shelter']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-round-harbor', null, { w:[158,236], d:[129,201], h:[38,60] }, null, [], {kit: true, waterfront: 'coast'}));
    WONDER_PROTOS.push(W('harbor-haulway', '过岭船道', 'harbor', '双轨跨过陆脊，坡顶绞盘拖船出水', [5, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-fort-bridge', null, { w:[144,204], d:[175,263], h:[49,74] }, null, [], {kit: true, waterfront: 'coast'}));
    WONDER_PROTOS.push(W('harbor-ropes', '千绳长廊', 'market', '长廊平行海岸，三股巨绳从捻轮穿过成列木架，直抵绞盘', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-bazaar-complex', null, { w:[187,259], d:[106,158], h:[33,58] }, null, [], {kit: true}));
    WONDER_PROTOS.push(W('market-barges', '灯舟长市', 'market', '两弯系泊舟街夹着主河道，浮市随水位升降', [3, 8], [], {agrarian: 1.75}, {}, ['city'],
        {all: ['river'], any: ['riverBig', 'delta', 'lagoon']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-bazaar-complex', null, { w:[177,247], d:[139,226], h:[33,57] }, null, [], {kit: true, waterfront: 'floating'}));
    WONDER_PROTOS.push(W('magic-whales', '鲸声引港台', 'tower', '贝壳状听音塔朝外海张开，水下立有成对鸣石', [4, 8], [], {maritime: 1.75}, {}, ['port'],
        {all: ['coast'], any: ['reef', 'islandPort', 'magic-storm']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-tall-tower', null, { w:[141,236], d:[145,192], h:[88,143] }, null, [], {kit: true, waterfront: 'coast', myth: 3, signature: 'tr-guardian'}));
    WONDER_PROTOS.push(W('magic-flightlocks', '折帆水门', 'bridge', '两排石门间悬着阶梯状水槽，船只逐级抬升', [4, 8], [], {maritime: 1.75}, {}, ['wildRapids'],
        {all: ['river']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-fort-bridge', null, { w:[126,182], d:[203,281], h:[57,105] }, null, [], {kit: true, waterfront: 'river', myth: 3, signature: 'tr-shifting'}));
    WONDER_PROTOS.push(W('magic-stardial', '星沙航馆', 'academy', '平顶巨盘映出星海，外廊垂下测深索', [5, 8], ['writing'], {maritime: 1.75}, {}, ['port'],
        {all: ['coast'], any: ['cliff', 'islandPort', 'highland']}, {prosper: 3, idea: 2, early: 1, founder: 2, imperium: 1, religion: 1, frontier: 1},
        'bp-circular-altar', null, { w:[159,229], d:[152,210], h:[83,143] }, null, [], {kit: true, myth: 3, signature: 'tr-runes'}));
    const ROAD_POLICIES = ['none', 'trail', 'processional', 'water'];
    const NONE = { 'sanc-henge':210, 'sanc-tree':200, 'tomb-kurgan':290, 'tomb-dolmen':185, 'monu-moai':210, 'monu-geoglyph':360 };
    const TRAIL = { 'palace-rock':220, 'sanc-cliff':230, 'sanc-oracle':210, 'tomb-rockcut':240, 'monu-buddha':220, 'monu-relief':200, 'fort-cliff':230 };
    const WATER = { 'palace-water':230, 'sanc-sea':220, 'tomb-island':250, 'harbor-lighthouse':180, 'harbor-cothon':260, 'harbor-arsenal':270, 'fort-sea':220, 'garden-floating':240 };
    const PROCESSIONAL = {
        'palace-grand':300, 'palace-hanging':230, 'palace-peak':240, 'palace-pillars':250, 'palace-summer':310, 'palace-ice':220, 'garden-myriad':340, 'garden-menagerie':250,
        'sanc-ziggurat':240, 'sanc-complex':320, 'sanc-dome':250, 'sanc-pantheon':210, 'sanc-grotto':280, 'sanc-altar':250,
        'tomb-pyramid':320, 'tomb-terracotta':340, 'tomb-dome':280,
        'tower-highest':170, 'tower-leaning':160, 'tower-spiral':180, 'tower-clock':170,
        'monu-colossus':190, 'monu-arch':170, 'market-bazaar':260, 'market-caravan':230, 'market-emporium':250,
        'acad-library':220, 'acad-observatory':200, 'acad-university':240,
        'arena-colosseum':250, 'arena-ballcourt':220, 'arena-baths':240,
        'fort-star':270, 'bridge-grand':240, 'bridge-covered':220, 'bridge-gate':190
    };
    for(const p of WONDER_PROTOS) if(p.myth===3 || p.kit) {
        const group = p.base==='tomb' ? TRAIL : p.host.includes('port') || p.host.includes('wildRapids') ? WATER : PROCESSIONAL;
        group[p.id]=p.base==='fort' || p.base==='palace' ? 290 : 235;
    }
    const PROTO_BY_ID = Object.create(null);
    for (const p of WONDER_PROTOS) {
        if (p.base === 'city') { p.roadPolicy = 'processional'; p.compoundRadius = 300; p.urbanSlot = 'city-wide'; }
        else {
            const group = [NONE, TRAIL, WATER, PROCESSIONAL].find(o => Object.prototype.hasOwnProperty.call(o, p.id));
            if (!group) throw new Error('Missing wonder site metadata: ' + p.id);
            p.roadPolicy = group === NONE ? 'none' : group === TRAIL ? 'trail' : group === WATER ? 'water' : 'processional';
            p.compoundRadius = group[p.id];
            p.urbanSlot = p.base === 'palace' && p.id !== 'palace-summer' ? 'seat'
                : p.id === 'palace-summer' || p.id === 'garden-myriad' || p.base === 'tomb' ? 'suburban'
                : p.base === 'harbor' || ['monu-colossus', 'sanc-sea', 'fort-sea'].includes(p.id) ? 'harbor'
                : ['bridge-grand', 'bridge-covered', 'magic-rainbow'].includes(p.id) ? 'bridge'
                : ['bridge-gate', 'fort-cliff'].includes(p.id) ? 'gate' : 'block';
        }
        p.allowSuburbanFallback = p.urbanSlot !== 'city-wide';
        PROTO_BY_ID[p.id] = p;
    }
    // DeepAtlas places these buildings from its own terrain and chronology.
    // The shared town planner also needs their surveyed footprints; they
    // never enter the surface wonder draw.
    const PRECINCT_BY_ID = Object.assign(Object.create(null), PROTO_BY_ID);
    for(const [id, base, w,d,h] of [
        ['cave-lamps','market',       272,213, 61],
        ['cave-lifts','tower',        242,177,142],
        ['cave-quay','harbor',        287,179, 52],
        ['cave-pottery','market',     237,254, 79],
        ['cave-sunshaft','monument',  222,238,112],
        ['cave-rootpalace','palace',  306,255,148],
        ['cave-archive','academy',    257,266, 91],
        ['sea-bell','harbor',         246,234,128],
        ['sea-hatchery','palace',     271,252, 83],
        ['sea-weavers','market',      282,203,114],
        ['sea-smelter','market',      224,237, 84],
        ['sea-wrecks','monument',     283,252, 92],
        ['sea-throne','palace',       283,251,132],
        ['sea-vortex','tower',        247,236,129]
    ]) {
        PRECINCT_BY_ID[id] = {
            id, base, kit:true, deep:true, size:{w:[w,w],d:[d,d],h:[h,h]},
            tradition:id.startsWith('cave-')?'dwarven':'astral',
            urbanSlot:'block',roadPolicy:'processional',compoundRadius:Math.ceil(Math.max(w,d)*.8),
            allowSuburbanFallback:true
        };
    }
    const TRAIT_BY_ID = Object.create(null);
    for (const t of TRAITS) TRAIT_BY_ID[t.id] = t;

    G.DataWonders = {
        BASES: WONDER_BASES,
        PROTOS: WONDER_PROTOS,
        PROTO_BY_ID,
        PRECINCT_BY_ID,
        deepChange(site, year) {
            return site.changes?.findLast(entry => entry.year <= year);
        },
        ROAD_POLICIES,
        TRAITS,
        TRAIT_BY_ID,
        LEGENDS
    };
})(typeof self !== 'undefined' ? self : globalThis);
