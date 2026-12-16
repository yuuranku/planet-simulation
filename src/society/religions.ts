/* 宗教库：与文化库并列。每个库是一种信仰的原型——类型、传播方式、教名与圣地、派别与异端、圣职与神权称号、象征色与圣徽。
 * 推演时按向导里勾选的宗教库生成世界上的宗教；宗教的类型与传播方式会影响历史推演（传教、改宗、教派分裂、神权、教民起义）。 */
(self as any).RELIGION_TYPES = { monotheist: '一神天启', dualist: '光暗二元', polytheist: '多神信仰', dharmic: '轮回觉悟', ancestral: '祖灵礼教', shamanic: '萨满万灵', philosophy: '哲学教化' };
(self as any).RELIGION_SPREAD = { missionary: '传教型 · 主动向外传教', ethnic: '民族宗教 · 随族群传承', syncretic: '融合型 · 兼容并蓄' };
(self as any).RELIGION_LIBRARIES = [
    { id: 'rel-west-church', label: '天启一神 · 西方教会式（写实化名）', mode: 'realistic', type: 'monotheist', spread: 'missionary', cats: ['agrarian', 'maritime', 'highland'], color: [70, 112, 190], symbol: '✠', relic: '圣骸与圣杯',
        names: { faiths: ['圣言教', '救主圣道', '圣约福音', '天父正教', '光明福音'], suffix: ['教', '圣道', '福音'], branches: ['正统派', '公教会', '改革宗', '东方教会', '苦修会'], heresies: ['千禧派', '清洁派', '苦鞭派', '平信徒派'], holy: ['圣墓城', '启示山', '殉道者谷', '圣徒之岛'] },
        clergy: { head: '宗座', priest: '司铎', theocracy: '圣座国', ruler: '宗座' } },
    { id: 'rel-crescent', label: '天启一神 · 新月式（写实化名）', mode: 'realistic', type: 'monotheist', spread: 'missionary', cats: ['pastoral', 'agrarian', 'maritime'], color: [44, 140, 92], symbol: '☾', relic: '天经',
        names: { faiths: ['顺从之道', '天经正教', '新月圣教', '独一之道'], suffix: ['正教', '之道', '教'], branches: ['正统派', '追随派', '苏菲道团', '律法派'], heresies: ['出走派', '隐遁派', '马赫迪派'], holy: ['天房城', '迁徙之城', '远寺', '圣陵城'] },
        clergy: { head: '大伊玛目', priest: '阿訇', theocracy: '哈里发国', ruler: '哈里发' } },
    { id: 'rel-covenant', label: '律法一神 · 圣约式（写实化名）', mode: 'realistic', type: 'monotheist', spread: 'ethnic', cats: ['agrarian', 'highland'], color: [96, 84, 168], symbol: '✶', relic: '约柜',
        names: { faiths: ['圣约律法', '先知之道', '约书教'], suffix: ['律法', '之道'], branches: ['拉比派', '祭司派', '神秘派', '虔敬派'], heresies: ['奋锐党', '弥赛亚派'], holy: ['圣殿山', '约柜城', '先知墓'] },
        clergy: { head: '大祭司', priest: '律法师', theocracy: '祭司国', ruler: '大祭司' } },
    { id: 'rel-awakening', label: '觉悟法门 · 佛教式（写实化名）', mode: 'realistic', type: 'dharmic', spread: 'missionary', cats: ['agrarian', 'highland', 'maritime'], color: [214, 150, 40], symbol: '☸', relic: '舍利',
        names: { faiths: ['觉悟法门', '般若道', '慈悲法门', '涅槃宗'], suffix: ['法门', '宗', '法'], branches: ['大乘', '上座部', '禅宗', '密宗', '净土宗'], heresies: ['弥勒教', '白莲宗', '大乘教'], holy: ['菩提林', '灵鹫山', '鹿野苑', '雪域寺'] },
        clergy: { head: '法王', priest: '比丘', theocracy: '法王国', ruler: '法王' } },
    { id: 'rel-samsara', label: '轮回诸神 · 印度教式（写实化名）', mode: 'realistic', type: 'polytheist', spread: 'syncretic', cats: ['agrarian', 'maritime'], color: [224, 104, 60], symbol: '❂', relic: '圣火与圣河之水',
        names: { faiths: ['永恒正法', '梵天道', '诸天正教'], suffix: ['正法', '道', '教'], branches: ['护持派', '毁灭派', '性力派', '虔信派'], heresies: ['苦行派', '裸行派'], holy: ['圣河渡口', '万神之城', '七圣城'] },
        clergy: { head: '大婆罗门', priest: '婆罗门', theocracy: '神庙国', ruler: '大祭司' } },
    { id: 'rel-rites', label: '礼教玄道 · 儒道式（写实化名）', mode: 'realistic', type: 'philosophy', spread: 'ethnic', cats: ['agrarian'], color: [178, 64, 60], symbol: '☯', relic: '圣贤遗典',
        names: { faiths: ['天道礼教', '圣贤之教', '玄元道', '祖灵正祀'], suffix: ['道', '教', '礼'], branches: ['理学', '心学', '正一道', '全真道'], heresies: ['太平道', '五斗米道', '罗教'], holy: ['岱宗', '圣人故里', '天师山', '玄都观'] },
        clergy: { head: '天师', priest: '道士', theocracy: '天师国', ruler: '天师' } },
    { id: 'rel-sky', label: '长生天与万灵 · 萨满式（写实化名）', mode: 'realistic', type: 'shamanic', spread: 'ethnic', cats: ['pastoral', 'tribal', 'new-world'], color: [70, 150, 172], symbol: '◈', relic: '神鼓',
        names: { faiths: ['长生天', '苍天信仰', '万灵之道', '苍狼神祀'], suffix: ['信仰', '神祀', '之道'], branches: ['黑萨满', '白萨满'], heresies: ['巫祝派'], holy: ['圣山敖包', '天池', '神树林'] },
        clergy: { head: '大萨满', priest: '萨满', theocracy: '神巫国', ruler: '大萨满' } },
    { id: 'rel-fire', label: '光暗二元 · 祆教式（写实化名）', mode: 'realistic', type: 'dualist', spread: 'missionary', cats: ['highland', 'pastoral', 'agrarian'], color: [196, 60, 44], symbol: '✺', relic: '永燃圣火',
        names: { faiths: ['圣火教', '善思教', '光明之教', '智慧主之道'], suffix: ['教', '之道'], branches: ['正火派', '光明派', '时间派'], heresies: ['明尊派', '平等派'], holy: ['圣火庙', '火山神殿', '光明之城'] },
        clergy: { head: '大祭火司', priest: '祭火司', theocracy: '圣火国', ruler: '大祭火司' } },
    { id: 'rel-astral', label: '星辰天穹（架空）', mode: 'fantasy', type: 'polytheist', spread: 'missionary', cats: ['agrarian', 'highland', 'maritime'], color: [64, 74, 154], symbol: '✦', relic: '陨星',
        names: { faiths: ['星穹圣典', '北辰教', '群星之道', '天枢圣教'], suffix: ['圣典', '教', '之道'], branches: ['观星派', '守夜派', '天枢宗'], heresies: ['坠星派', '暗星会'], holy: ['观星台', '天枢峰', '陨星湖'] },
        clergy: { head: '星辰大祭司', priest: '观星者', theocracy: '星辰圣国', ruler: '星辰大祭司' } },
    { id: 'rel-elements', label: '元素四相（架空）', mode: 'fantasy', type: 'polytheist', spread: 'syncretic', cats: ['agrarian', 'maritime', 'highland'], color: [88, 160, 112], symbol: '❖', relic: '四相石',
        names: { faiths: ['四相教', '元素之约', '四风圣道'], suffix: ['之约', '教', '圣道'], branches: ['焰宗', '潮宗', '岩宗', '风宗'], heresies: ['虚空派'], holy: ['元素之井', '四风台', '熔心山'] },
        clergy: { head: '四相贤者', priest: '调律者', theocracy: '贤者国', ruler: '大贤者' } },
    { id: 'rel-ancestors', label: '先祖之灵（架空）', mode: 'fantasy', type: 'ancestral', spread: 'ethnic', cats: ['tribal', 'highland', 'pastoral', 'new-world'], color: [150, 110, 70], symbol: '⚘', relic: '祖骨',
        names: { faiths: ['先祖圣祀', '血脉之约', '祖陵教'], suffix: ['圣祀', '之约', '教'], branches: ['宗陵派', '家祀派', '英灵派'], heresies: ['断脉者'], holy: ['祖陵', '英灵殿', '先人之丘'] },
        clergy: { head: '守陵长老', priest: '祀者', theocracy: '祖庭国', ruler: '守陵长老' } },
    { id: 'rel-oldgods', label: '深渊古神（架空）', mode: 'fantasy', type: 'polytheist', spread: 'missionary', cats: ['maritime', 'tribal'], color: [86, 54, 96], symbol: '✧', relic: '黑曜神像',
        names: { faiths: ['古神密仪', '深渊之言', '沉睡者教'], suffix: ['密仪', '之言', '教'], branches: ['低语会', '觉醒派', '守门人'], heresies: ['渎神者', '启封派'], holy: ['沉没神殿', '深渊之门', '黑潮岬'] },
        clergy: { head: '大司祭', priest: '密仪祭司', theocracy: '神谕国', ruler: '神谕者' } },
    { id: 'rel-lunar', label: '月相与潮汐（架空）', mode: 'fantasy', type: 'polytheist', spread: 'syncretic', cats: ['maritime'], color: [118, 140, 192], symbol: '☽', relic: '月银镜',
        names: { faiths: ['月潮教', '银月圣道', '潮汐之约'], suffix: ['教', '圣道', '之约'], branches: ['满月派', '新月派', '潮歌会'], heresies: ['蚀月派'], holy: ['月泉', '潮汐神殿', '银湾'] },
        clergy: { head: '月之大祭司', priest: '潮歌者', theocracy: '月神国', ruler: '月之大祭司' } },
    { id: 'rel-sylvan', label: '森林与生命（架空）', mode: 'fantasy', type: 'shamanic', spread: 'ethnic', cats: ['tribal', 'new-world', 'highland'], color: [72, 132, 62], symbol: '❦', relic: '世界树之种',
        names: { faiths: ['古树之道', '生命之环', '翠林圣约'], suffix: ['之道', '之环', '圣约'], branches: ['德鲁伊派', '守林人', '春祭派'], heresies: ['枯枝会'], holy: ['世界之树', '圣林', '千年橡'] },
        clergy: { head: '大德鲁伊', priest: '德鲁伊', theocracy: '圣林国', ruler: '大德鲁伊' } },
    { id: 'rel-sun', label: '太阳与秩序（架空）', mode: 'fantasy', type: 'monotheist', spread: 'missionary', cats: ['agrarian', 'pastoral', 'highland'], color: [226, 176, 40], symbol: '☀', relic: '日轮',
        names: { faiths: ['圣日教', '烈阳正道', '光辉秩序'], suffix: ['教', '正道', '秩序'], branches: ['晨曦派', '正午派', '黄昏派'], heresies: ['蚀日派', '永夜会'], holy: ['日神殿', '金阶城', '晨曦峰'] },
        clergy: { head: '太阳大祭司', priest: '光誓者', theocracy: '太阳神国', ruler: '太阳之子' } }
];
// 可编辑的传播习惯；与既有传播类型分别表达强度和组织特征。
for (const library of (self as any).RELIGION_LIBRARIES) {
    library.traits = library.spread === 'ethnic' ? [{ id: 'orthodoxy', strength: 1 }]
        : library.spread === 'syncretic' ? [{ id: 'syncretism', strength: 1 }]
            : [{ id: 'pilgrimage', strength: 1 }];
}
/* 教义（仿 CK3）：每个库一套完整的教义；所有库都可以像自定义库一样改写。
 * 次序：信仰领袖、教会制度、神职身份、圣职任期、圣职任命权、神职职能、宗教多元、神职婚姻、婚姻形制。
 * pontiffs：属灵领袖的尊号用字（教宗即位时取用，重名按世代编号）；archbishop / bishop：上下两级教区长官的称谓。 */
(function () {
    const K = ['head', 'structure', 'theocracy', 'tenure', 'appointment', 'function', 'pluralism', 'celibacy', 'marriage'];
    const D = (...v: any[]) => Object.fromEntries(K.map((k, i) => [k, v[i]]));
    const PROFILE: any = {
        'rel-west-church': [D('spiritual', 'diocesan', 'theocratic', 'fixed', 'spiritual', 'alms', 'righteous', 'celibate', 'monogamy'), ['格列高利', '英诺森', '本笃', '利奥', '克雷芒', '保禄', '若望', '庇护', '乌尔班', '亚历山大', '西斯笃', '博义', '尼各老', '加理多', '斯德望'], '总主教', '主教'],
        'rel-crescent': [D('temporal', 'congregational', 'lay', 'revocable', 'temporal', 'control', 'righteous', 'married', 'polygamy'), ['拉希德', '曼苏尔', '马蒙', '穆塔西姆', '纳赛尔', '卡迪尔', '穆克塔迪'], '大穆夫提', '卡迪'],
        'rel-covenant': [D('none', 'congregational', 'lay', 'revocable', 'spiritual', 'alms', 'fundamentalist', 'married', 'monogamy'), [], '大拉比', '拉比'],
        'rel-awakening': [D('none', 'monastic', 'theocratic', 'fixed', 'spiritual', 'alms', 'pluralistic', 'celibate', 'monogamy'), ['觉明', '慧光', '法藏', '智严', '净觉', '妙音', '德宗'], '僧统', '住持'],
        'rel-samsara': [D('none', 'congregational', 'theocratic', 'fixed', 'spiritual', 'alms', 'pluralistic', 'married', 'concubinage'), [], '大祭司', '庙祝'],
        'rel-rites': [D('none', 'folk', 'lay', 'revocable', 'temporal', 'control', 'pluralistic', 'married', 'concubinage'), ['道陵', '玄真', '冲虚', '守一', '抱朴', '清微'], '道录', '道正'],
        'rel-sky': [D('none', 'folk', 'lay', 'revocable', 'spiritual', 'recruitment', 'pluralistic', 'married', 'polygamy'), [], '大萨满', '萨满'],
        'rel-fire': [D('spiritual', 'diocesan', 'theocratic', 'fixed', 'spiritual', 'control', 'righteous', 'married', 'monogamy'), ['阿杜尔巴德', '卡尔提尔', '坦萨尔', '梅赫尔纳尔塞', '阿尔达维拉夫', '马赫维斯坦'], '大穆贝德', '穆贝德'],
        'rel-astral': [D('spiritual', 'diocesan', 'theocratic', 'fixed', 'spiritual', 'control', 'righteous', 'celibate', 'monogamy'), ['天枢', '天璇', '天玑', '天权', '玉衡', '开阳', '摇光', '紫微'], '星区大祭司', '观星司'],
        'rel-elements': [D('none', 'monastic', 'theocratic', 'fixed', 'spiritual', 'alms', 'pluralistic', 'married', 'monogamy'), [], '宗主贤者', '调律长'],
        'rel-ancestors': [D('none', 'folk', 'lay', 'fixed', 'temporal', 'control', 'righteous', 'married', 'polygamy'), [], '大祀长', '祀者'],
        'rel-oldgods': [D('spiritual', 'monastic', 'theocratic', 'fixed', 'spiritual', 'recruitment', 'fundamentalist', 'celibate', 'polygamy'), ['低语者', '沉眠者', '渊视者', '黑潮', '无光', '启门者'], '大密仪司', '密仪祭司'],
        'rel-lunar': [D('none', 'patriarchal', 'theocratic', 'fixed', 'spiritual', 'alms', 'righteous', 'married', 'monogamy'), ['银望', '朔光', '潮音', '盈辉'], '月之牧首', '潮歌司'],
        'rel-sylvan': [D('none', 'congregational', 'lay', 'revocable', 'spiritual', 'alms', 'pluralistic', 'married', 'monogamy'), [], '林环长老', '德鲁伊'],
        'rel-sun': [D('temporal', 'diocesan', 'theocratic', 'revocable', 'temporal', 'recruitment', 'fundamentalist', 'celibate', 'monogamy'), ['辉耀', '正阳', '晨曦', '金轮', '昭明'], '光辉总司', '光誓司']
    };
    for (const library of (self as any).RELIGION_LIBRARIES) {
        const p = PROFILE[library.id];
        if (!p)
            continue;
        library.doctrines = p[0];
        if (p[1].length)
            library.names.pontiffs = p[1];
        library.clergy.archbishop = p[2];
        library.clergy.bishop = p[3];
    }
})();

// 手绘、自动分配和历史推演共用同一个宗教库快照。
(self as any).ReligionLibrary = (() => {
    function selected(cfg: any) {
        const keys = cfg.religionSelection;
        const base = Array.isArray(keys) ? (self as any).RELIGION_LIBRARIES.filter((l: any) => keys.includes(l.id)) : (self as any).RELIGION_LIBRARIES;
        return base.concat(cfg.customReligions || []);
    }
    function resolve(libraries: any, row: any) {
        const lib = row.lib ? libraries.find((l: any) => l.id === row.lib) :
            libraries.find((l: any) => l.type === row.type) || libraries[0];
        if (!lib) throw Error('宗教「' + row.name + '」使用的宗教库未启用，请重新选择。');
        return lib;
    }
    function nameFor(library: any, used: any, offset: number, stem: any, random: any) {
        const {faiths = [], suffix = []} = library.names;
        for (let i = 0; i < faiths.length; i++) {
            const name = faiths[(offset + i) % faiths.length];
            if (!used.has(name)) return name;
        }
        let name: any;
        for (let i = 0; i < 20; i++) {
            name = stem() + (suffix.length ? suffix[Math.floor(random() * suffix.length)] : '教');
            if (!used.has(name)) return name;
        }
        for (let i = 2; ; i++) if (!used.has(name + i)) return name + i;
    }
    function attributes(library: any, requestedType: any, index: number = 0) {
        const type = requestedType || library.type, names = library.names;
        const doctrines = type === library.type && library.doctrines || (self as any).HumanRules.doctrineDefaults(type);
        return {
            lib: library.id, libLabel: library.label, type, spread: library.spread,
            traits: (library.traits || []).map((t: any) => ({...t})), doctrines: {...doctrines},
            symbol: library.symbol || '✦', relic: library.relic || '', clergy: {...library.clergy},
            holy: names.holy?.length ? names.holy[index % names.holy.length] : '',
            holyList: names.holy || [], branches: names.branches || [], heresies: names.heresies || [], pontiffs: names.pontiffs || []
        };
    }
    return {selected, resolve, nameFor, attributes};
})();
