/* 文化库扩展：人名与世系、君主称谓、政府组织、起义名号、地名后缀、更多政体称号。
 * 内置的 32 个文化库按文化渊源归入“族系”，族系提供默认值；每个库可在 lib.x 里覆盖任一项（自定义库同理）。
 * 改朝换代（succession）：house 国号不变、只换王朝（英格兰：诺曼 → 安茹/金雀花 → 都铎；拜占庭：马其顿 → 科穆宁 → 巴列奥略），state 新朝换国号（汉 → 唐）。
 * 政府组织的风格（gov.style）会影响历史推演：官僚制较能维系大国，封建制多附庸，部族制易分裂，商贸型善航海，神庙型易成神权。 */
(function (G: any) {
    'use strict';
    const ORG_KEYS = ['chief', 'city', 'king', 'empire', 'feudal', 'clan', 'central', 'nomad', 'republic', 'theo', 'vassal', 'colony', 'rebel'];
    const F: any = {
        sinitic: { label: '华夏', regnal: 'temple', house: '{s}氏',
            people: { surnames: ['刘', '李', '赵', '杨', '陈', '曹', '司马', '萧', '高', '宇文', '朱', '郭', '柴', '孙', '周', '吴', '韩', '魏', '苏', '宋', '姚', '慕容'], given: ['衍', '昭', '晟', '煜', '恒', '隆', '昶', '瑾', '澄', '昱', '翊', '延', '承', '坚', '业', '弘', '嗣', '广', '渊', '绪', '璟', '彻', '询', '奭', '骜', '炎', '睿', '纬', '湛', '琮'], twoChar: 0.4 },
            ruler: { chief: '首领', city: '君', king: '王', empire: '皇帝', nomad: '单于', republic: '执政', vassal: '王', colony: '都护', rebel: '大元帅' },
            gov: { style: 'bureaucratic', minister: '丞相', org: { clan: '宗室分镇与世家大族', chief: '部落议事', city: '国人会议与卿士', king: '世卿世禄的卿大夫', empire: '三公九卿与郡县', feudal: '分封诸侯与门阀世家', central: '三省六部与科举官僚', nomad: '左右贤王与部族会盟', republic: '共和执政与议院', theo: '天师治民与祭酒', vassal: '藩王府与王国相', colony: '都护府', rebel: '义军大帐与军师' } },
            rebel: { style: 'symbol', fmt: '{sym}军', symbols: ['赤眉', '黄巾', '绿林', '白莲', '红巾', '青犊', '铜马', '黑山', '白波', '赤旗', '青巾', '黄旗'] },
            places: { port: ['津', '港', '浦', '渡'], fort: ['关', '堡', '寨', '镇'], pass: ['关', '隘', '口'] },
            titles: { vassal: '国', colony: '都护府' } },
        japanese: { label: '日本', regnal: 'plain', succession: 'house', house: '{s}氏',
            people: { surnames: ['源', '平', '藤原', '橘', '足利', '北条', '织田', '德川', '武田', '上杉', '毛利', '大内', '岛津', '伊达'], given: ['赖朝', '义经', '尊氏', '信长', '家康', '义满', '时宗', '政宗', '信玄', '谦信', '秀吉', '元就', '义政', '清盛', '道长', '赖光'] },
            ruler: { chief: '大人', city: '王', king: '大王', empire: '天皇', nomad: '首领', republic: '执政', vassal: '大名', colony: '奉行', rebel: '大将' },
            gov: { style: 'feudal', minister: '关白', org: { clan: '氏上与一族郎党', chief: '氏族长老', city: '豪族合议', king: '氏姓制度与大王', empire: '律令制与太政官', feudal: '幕府与守护大名', central: '幕藩体制', nomad: '部族合议', republic: '合议执政', theo: '神宫祭政', vassal: '大名领国', colony: '奉行所', rebel: '一揆众议' } },
            rebel: { style: 'symbol', fmt: '{sym}一揆', symbols: ['一向', '法华', '土', '国人', '山城', '白旗', '德政', '加贺'] },
            places: { port: ['津', '湊', '港'], fort: ['城', '砦', '馆'], pass: ['关', '越'] },
            titles: { vassal: '藩', colony: '奉行所' } },
        korean: { label: '朝鲜', regnal: 'temple', house: '{s}氏',
            people: { surnames: ['王', '李', '金', '朴', '崔', '郑', '高', '姜', '尹', '洪', '柳', '徐'], given: ['建', '桂', '芳', '远', '祹', '琇', '昉', '顼', '琠', '昖', '倧', '焞', '昑', '玜', '勋', '昌'], twoChar: 0.3 },
            ruler: { chief: '渠帅', city: '君', king: '王', empire: '皇帝', nomad: '可汗', republic: '执政', vassal: '君', colony: '都护', rebel: '大将' },
            gov: { style: 'bureaucratic', minister: '领议政', org: { clan: '骨品氏族与和白', chief: '部族会议', city: '和白会议', king: '骨品制与和白', empire: '三省六部', feudal: '豪族割据', central: '议政府与六曹', nomad: '部族会盟', republic: '议政院', theo: '神宫祭政', vassal: '藩国王府', colony: '都护府', rebel: '义兵大帐' } },
            rebel: { style: 'symbol', fmt: '{sym}军', symbols: ['东学', '万积', '明火', '活贫', '壬戌', '红巾', '洪景来', '白衣'] },
            places: { port: ['浦', '津', '港'], fort: ['山城', '城', '镇'], pass: ['岭', '关'] },
            titles: { vassal: '国', colony: '都护府' } },
        germanic: { label: '日耳曼', regnal: 'number', succession: 'house', house: '{s}王朝',
            people: { surnames: ['加洛林', '奥托', '萨利安', '霍亨施陶芬', '哈布斯堡', '维特尔斯巴赫', '卢森堡', '韦尔夫', '霍亨索伦', '韦廷', '拿骚', '奥尔登堡', '阿斯坎尼', '巴本贝格'], given: ['卡尔', '奥托', '海因里希', '康拉德', '腓特烈', '路德维希', '鲁道夫', '阿尔布雷希特', '威廉', '马克西米利安', '西吉斯蒙德', '洛塔尔', '利奥波德', '约翰', '恩斯特', '阿道夫'] },
            ruler: { chief: '酋长', city: '市长', king: '国王', empire: '皇帝', nomad: '首领', republic: '执政', vassal: '公爵', colony: '总督', rebel: '首领' },
            gov: { style: 'feudal', minister: '宫相', org: { clan: '王族亲兵与氏族', chief: '部族大会（庭）', city: '市议会与行会', king: '王室宫廷与伯爵', empire: '帝国议会与选帝侯', feudal: '采邑封建与诸侯', central: '枢密院与常备官僚', nomad: '部族大会', republic: '议会与执政', theo: '主教座堂与教会领地', vassal: '公爵宫廷', colony: '总督府', rebel: '农民联盟' } },
            rebel: { style: 'place', fmt: '{place}农民军', symbols: ['鞋会', '穷康拉德', '黑军', '农民联盟'] },
            places: { port: ['港', '湾'], fort: ['堡', '要塞'], pass: ['山口', '关'] },
            titles: { vassal: '公国', colony: '殖民地', theocracy: '主教国' } },
        latin: { label: '古典拉丁', regnal: 'plain', succession: 'house', house: '{s}王朝',
            people: { surnames: ['尤利乌斯', '克劳狄乌斯', '弗拉维乌斯', '安敦宁', '塞维鲁', '君士坦丁', '瓦伦提尼安', '狄奥多西', '科尔内利乌斯', '法比乌斯', '查士丁尼', '希拉克略', '伊苏里亚', '马其顿', '杜卡斯', '科穆宁', '安格洛斯', '巴列奥略'], given: ['盖乌斯', '马库斯', '提比略', '卢基乌斯', '昆图斯', '普布利乌斯', '格奈乌斯', '奥卢斯', '塞克斯图斯', '提图斯', '德奇姆斯', '阿庇乌斯'] },
            ruler: { chief: '首领', city: '执政官', king: '王', empire: '皇帝', nomad: '首领', republic: '执政官', vassal: '附庸王', colony: '行省总督', rebel: '统帅' },
            gov: { style: 'bureaucratic', minister: '近卫军长官', org: { clan: '氏族庇护与门客', chief: '氏族会议', city: '公民大会与元老', king: '王政与元老院', empire: '元首制与行省总督', feudal: '庄园与军区', central: '专制君主与官僚', nomad: '部族会议', republic: '元老院与执政官', theo: '大祭司团', vassal: '附庸王廷', colony: '行省总督府', rebel: '起义军营' } },
            rebel: { style: 'place', fmt: '{place}起义军', symbols: ['斯巴达克', '角斗士', '奴隶', '同盟者'] },
            places: { port: ['港'], fort: ['堡', '营'], pass: ['关', '山口'] },
            titles: { vassal: '王国', colony: '行省' } },
        romance: { label: '罗曼', regnal: 'number', succession: 'house', house: '{s}王朝',
            people: { surnames: ['卡佩', '瓦卢瓦', '波旁', '安茹', '金雀花', '萨伏依', '美第奇', '斯福尔扎', '埃斯特', '阿拉贡', '特拉斯塔马拉', '贡扎加', '诺曼', '布卢瓦', '兰开斯特', '约克', '都铎', '斯图亚特', '汉诺威'], given: ['路易', '腓力', '查理', '亨利', '弗朗索瓦', '让', '罗贝尔', '阿方索', '费尔南多', '佩德罗', '洛伦佐', '科西莫', '乔万尼', '海梅'] },
            ruler: { chief: '首领', city: '总督', king: '国王', empire: '皇帝', nomad: '首领', republic: '总督', vassal: '公爵', colony: '总督', rebel: '首领' },
            gov: { style: 'feudal', minister: '宰相', org: { clan: '王族家门与亲族领地', chief: '部族会议', city: '公社与执政官', king: '王廷与伯爵', empire: '帝国宫廷与公爵', feudal: '封建领主与三级会议', central: '御前会议与总督制', nomad: '部族会议', republic: '大议会与总督', theo: '教廷与枢机团', vassal: '公爵宫廷', colony: '总督府', rebel: '起义公社' } },
            rebel: { style: 'symbol', fmt: '{sym}起义军', symbols: ['扎克雷', '梳毛工', '红帽', '公社', '图钦', '赤脚'] },
            places: { port: ['港', '湾'], fort: ['堡', '要塞'], pass: ['山口'] },
            titles: { vassal: '公国', colony: '总督区', theocracy: '教皇国' } },
        slavic: { label: '斯拉夫', regnal: 'number', succession: 'house', house: '{s}王朝',
            people: { surnames: ['留里克', '皮雅斯特', '普热米斯尔', '雅盖隆', '罗曼诺夫', '内马尼亚', '阿尔帕德', '戈杜诺夫', '舒伊斯基'], given: ['弗拉基米尔', '雅罗斯拉夫', '斯维亚托斯拉夫', '波列斯瓦夫', '卡齐米日', '瓦茨拉夫', '奥托卡', '伊凡', '瓦西里', '德米特里', '斯捷潘', '米哈伊尔', '鲍里斯', '尤里'] },
            ruler: { chief: '族长', city: '公', king: '国王', empire: '沙皇', nomad: '首领', republic: '市长', vassal: '大公', colony: '总督', rebel: '首领' },
            gov: { style: 'feudal', minister: '大贵族', org: { clan: '留里克式宗亲轮替', chief: '族长会议', city: '市民大会（韦切）', king: '王公与波雅尔', empire: '沙皇与贵族杜马', feudal: '王公分封与波雅尔杜马', central: '沙皇专制与衙门', nomad: '部族会议', republic: '韦切与市长', theo: '都主教府', vassal: '大公宫廷', colony: '总督府', rebel: '哥萨克大会' } },
            rebel: { style: 'symbol', fmt: '{sym}起义军', symbols: ['哥萨克', '农奴', '顿河', '伏尔加', '射击军', '老信徒'] },
            places: { port: ['港'], fort: ['堡', '城', '要塞'], pass: ['山口'] },
            titles: { vassal: '公国', colony: '总督区' } },
        steppe: { label: '草原', regnal: 'plain', house: '{s}氏',
            people: { surnames: ['阿史那', '孛儿只斤', '耶律', '完颜', '拓跋', '乞颜', '札剌亦儿', '克烈', '斡亦剌', '挛鞮', '药罗葛', '绰罗斯'], given: ['铁木真', '阿骨打', '阿保机', '冒顿', '也先', '俺答', '脱欢', '忽必烈', '拔都', '窝阔台', '蒙哥', '土门', '室点密', '颉利', '骨力裴罗', '达延'] },
            ruler: { chief: '首领', city: '伯克', king: '国王', empire: '皇帝', nomad: '可汗', nomadEmpire: '大汗', republic: '议长', vassal: '领主', colony: '达鲁花赤', rebel: '首领' },
            gov: { style: 'tribal', minister: '大那颜', org: { clan: '宗王分地与黄金家族', chief: '氏族议事', city: '伯克与商队首领', king: '王廷与千户', empire: '朝廷与行省', feudal: '宗王分封', central: '中书省与达鲁花赤', nomad: '库里台大会与万户', republic: '部族议会', theo: '大萨满与王廷', vassal: '领主府', colony: '达鲁花赤', rebel: '部众大帐' } },
            rebel: { style: 'symbol', fmt: '{sym}部众', symbols: ['青旗', '白旗', '苍狼', '鹰旗', '黑帐', '红缨'] },
            places: { port: ['渡'], fort: ['城', '营', '寨'], pass: ['口', '达坂'] },
            titles: { vassal: '公国', colony: '达鲁花赤辖地', nomadEmpire: '大汗国' } },
        persian: { label: '伊朗', regnal: 'number', house: '{s}王朝',
            people: { surnames: ['阿契美尼德', '安息', '萨珊', '萨法维', '塞尔柱', '伽色尼', '白益', '萨曼', '恺加', '阿夫沙尔'], given: ['居鲁士', '大流士', '薛西斯', '沙普尔', '霍斯劳', '阿尔达希尔', '伊斯迈尔', '阿拔斯', '纳迪尔', '卡瓦德', '巴赫拉姆', '米特拉达梯', '塔赫马斯普', '亚兹德'] },
            ruler: { chief: '族长', city: '总督', king: '沙阿', empire: '万王之王', nomad: '汗', republic: '议长', vassal: '萨特拉普', colony: '总督', rebel: '首领' },
            gov: { style: 'bureaucratic', minister: '维齐尔', org: { clan: '王族诸支分领与部族', chief: '部族会议', city: '城市长老', king: '王廷与七大家族', empire: '萨特拉普行省制', feudal: '伊克塔封地', central: '维齐尔与迪万', nomad: '部族会议', republic: '议会', theo: '大祭司团', vassal: '萨特拉普辖地', colony: '总督府', rebel: '起义军营' } },
            rebel: { style: 'symbol', fmt: '{sym}军', symbols: ['马兹达克', '黑衣', '红头', '白衣', '红旗', '赤足'] },
            places: { port: ['港', '班达尔'], fort: ['堡', '卡拉'], pass: ['山口'] },
            titles: { vassal: '萨特拉普辖地', colony: '总督区' } },
        arabic: { label: '阿拉伯', regnal: 'plain', house: '{s}王朝',
            people: { surnames: ['倭马亚', '阿拔斯', '法蒂玛', '阿尤布', '哈希姆', '拉苏勒', '布赛义德', '图伦', '伊德里斯', '哈夫斯'], given: ['穆阿维叶', '哈伦', '曼苏尔', '萨拉丁', '拜伯尔斯', '阿卜杜拉', '奥马尔', '阿里', '哈桑', '优素福', '苏莱曼', '易卜拉欣', '马立克', '叶齐德'] },
            ruler: { chief: '谢赫', city: '埃米尔', king: '苏丹', empire: '大苏丹', nomad: '谢赫', republic: '议长', vassal: '埃米尔', colony: '瓦利', rebel: '首领' },
            gov: { style: 'bureaucratic', minister: '维齐尔', org: { clan: '王族埃米尔与部族谢赫', chief: '部落谢赫会议', city: '埃米尔与商人会议', king: '苏丹宫廷与维齐尔', empire: '迪万与行省瓦利', feudal: '伊克塔封地', central: '迪万与常备奴隶军', nomad: '部落联盟会议', republic: '舒拉会议', theo: '乌理玛与伊玛目', vassal: '埃米尔府', colony: '瓦利辖地', rebel: '起义军营' } },
            rebel: { style: 'symbol', fmt: '{sym}军', symbols: ['黑旗', '赞吉', '卡尔马特', '绿旗', '白衣', '沙漠'] },
            places: { port: ['港', '米纳'], fort: ['堡', '卡斯尔'], pass: ['山口'] },
            titles: { vassal: '埃米尔国', colony: '瓦利辖地' } },
        indic: { label: '印度', regnal: 'plain', house: '{s}王朝',
            people: { surnames: ['孔雀', '笈多', '难陀', '朱罗', '帕拉', '遮娄其', '帕拉瓦', '拉什特拉库塔', '毗奢耶那伽罗'], given: ['旃陀罗笈多', '阿育', '沙摩陀罗', '迦腻色迦', '戒日', '拉金德拉', '毗湿奴伐弹那', '鸠摩罗', '室建陀', '达摩波罗', '普拉凯辛', '克里希纳提婆'] },
            ruler: { chief: '罗阇', city: '罗阇', king: '摩诃罗阇', empire: '众王之王', nomad: '首领', republic: '议事长', vassal: '罗阇', colony: '总督', rebel: '首领' },
            gov: { style: 'temple', minister: '宰辅', org: { clan: '王族氏族分领（拉者诸支）', chief: '村社长老', city: '伽那僧伽（共和议会）', king: '王廷与婆罗门顾问', empire: '行省总督与大臣会议', feudal: '萨曼塔封臣', central: '曼萨卜官制', nomad: '部族会议', republic: '伽那议会', theo: '神庙祭司团', vassal: '萨曼塔领', colony: '总督府', rebel: '起义军营' } },
            rebel: { style: 'symbol', fmt: '{sym}起义军', symbols: ['苦行者', '桑尼亚西', '比尔', '山民', '纳拉', '贡德'] },
            places: { port: ['港', '帕塔纳'], fort: ['堡', '杜尔加'], pass: ['山口'] },
            titles: { vassal: '土邦', colony: '总督区' } },
        malay: { label: '南岛', regnal: 'plain', house: '{s}王朝',
            people: { surnames: ['夏连特拉', '桑阇耶', '拉惹沙', '伊沙纳', '马打兰', '谏义里'], given: ['巴拉普特拉', '哈奄武禄', '拉登威查耶', '巴拉米苏拉', '曼苏尔', '穆扎法尔', '阿拉乌丁', '甘达', '布拉威查耶', '格尔达纳加拉'] },
            ruler: { chief: '拿督', city: '罗阇', king: '摩诃罗阇', empire: '众岛之王', nomad: '首领', republic: '港主', vassal: '罗阇', colony: '总督', rebel: '首领' },
            gov: { style: 'mercantile', minister: '盘陀诃罗', org: { clan: '王族世系与贵族', chief: '村社长老', city: '港主与商会', king: '王廷与港务长', empire: '朝贡港邦网络', feudal: '属邦朝贡', central: '宫廷与港务官', nomad: '部族会议', republic: '港邦商会', theo: '神庙祭司', vassal: '属邦王廷', colony: '商馆总督', rebel: '起义军营' } },
            rebel: { style: 'place', fmt: '{place}起义军', symbols: [] },
            places: { port: ['港', '湾', '浦'], fort: ['堡', '寨'], pass: ['山口'] },
            titles: { vassal: '属国', colony: '商馆领' } },
        celtic: { label: '凯尔特', regnal: 'number', succession: 'house', house: '{s}王朝',
            people: { surnames: ['阿伯弗劳', '迪内弗', '奥尼尔', '奥布莱恩', '麦克唐纳', '斯图亚特', '坎莫尔', '都铎', '麦克默罗'], given: ['罗德里', '卢埃林', '欧文', '布莱恩', '康纳', '尼尔', '肯尼思', '马尔科姆', '邓肯', '罗伯特', '大卫', '卡德瓦拉德', '格鲁菲兹'] },
            ruler: { chief: '族长', city: '领主', king: '国王', empire: '高王', nomad: '族长', republic: '议长', vassal: '领主', colony: '总督', rebel: '首领' },
            gov: { style: 'tribal', minister: '王室总管', org: { clan: '氏族与德布芬推举', chief: '氏族与布雷恩法官', city: '领主会议', king: '王与氏族议会', empire: '高王与诸王会盟', feudal: '领主与氏族', central: '王室议会', nomad: '氏族会议', republic: '议会', theo: '德鲁伊会议', vassal: '领主府', colony: '总督府', rebel: '氏族起事' } },
            rebel: { style: 'symbol', fmt: '{sym}起义军', symbols: ['高地', '氏族', '荒原', '绿林', '盟约', '白玫瑰'] },
            places: { port: ['港', '湾'], fort: ['堡', '要塞'], pass: ['山口'] },
            titles: { vassal: '领地', colony: '殖民地' } },
        finnic: { label: '芬乌', regnal: 'number', succession: 'house', house: '{s}王朝',
            people: { surnames: ['卡勒瓦', '卡累利', '汉密', '萨沃', '塔瓦斯', '尤格拉'], given: ['卡勒沃', '伊尔马里宁', '莱明凯宁', '乌科', '阿赫托', '塔皮奥', '库勒沃', '萨缪', '维克', '阿尔沃'] },
            ruler: { chief: '长老', city: '首领', king: '国王', empire: '大王', nomad: '首领', republic: '议长', vassal: '领主', colony: '总督', rebel: '首领' },
            gov: { style: 'tribal', minister: '长老', org: { clan: '氏族长与家族议事', chief: '长老议事会', city: '村社大会', king: '王与部族会议', empire: '大王与诸部会盟', feudal: '领主与部族', central: '王室议会', nomad: '部族会议', republic: '议会', theo: '萨满会', vassal: '领主府', colony: '总督府', rebel: '起事部众' } },
            rebel: { style: 'place', fmt: '{place}起义军', symbols: [] },
            places: { port: ['港'], fort: ['堡'], pass: ['山口'] }, titles: { vassal: '领地', colony: '殖民地' } },
        arctic: { label: '极北原住民', regnal: 'plain', house: '{s}一族',
            people: { surnames: ['纳努克', '阿基克', '乌米克', '西库', '卡纳克', '图卢', '皮塔', '伊努'], given: ['纳努克', '阿基克', '乌米克', '西库', '卡纳克', '图卢', '伊克', '皮塔', '阿玛鲁', '基纳', '塔基', '乌卢'] },
            ruler: { chief: '长老', city: '首领', king: '大首领', empire: '至高首领', nomad: '首领', republic: '议长', vassal: '首领', colony: '总督', rebel: '首领' },
            gov: { style: 'tribal', minister: '萨满', org: { clan: '氏族议事与长老', chief: '长老会与萨满', city: '营地议事', king: '大首领与长老会', empire: '诸部联盟大会', feudal: '诸部联盟', central: '大首领议事会', nomad: '营地议事', republic: '部族议会', theo: '萨满议事', vassal: '附属部族', colony: '贸易站总督', rebel: '起事部众' } },
            rebel: { style: 'place', fmt: '{place}起义', symbols: [] },
            places: { port: ['湾'], fort: ['营'], pass: ['口'] }, titles: { vassal: '部', colony: '贸易站' } }
    };
    // 城市规划（城市地图用）：形制、城防、护城河、朝向、城门、核心建筑、城外街区。文化库「更多设定 › 城市规划」里可改。
    // 依据：华夏府州县城（方城、十字街、鼓楼、衙署居中偏北、文庙城隍庙、护城河、关厢）；朝鲜邑城（依山石城）；
    // 日本城下町（不筑外城，城堡与护城河居中，町人地方格）；欧洲中世纪城市（城墙顺地形与河岸、教堂与集市广场、城堡占高处、城外关厢）；
    // 古典城市（希波丹姆方格、广场神庙）；罗斯城市（克里姆林内城＋环形外城）；伊斯兰城市（城墙随形、内城据高、清真寺与巴扎居中、巷道多尽端）；
    // 中亚城市（方形外城＋内城 ark）；南亚城市（方格、神庙居中）；南岛王都（王宫居中、不筑外城）。
    const CITY_DEF = {
        sinitic: { plan: 'axial', wall: 'auto', wallFrom: '1500', moat: 'water', orient: 'south', gates: '4', core: 'yamen', suburb: 'ribbon' },
        japanese: { plan: 'grid', wall: 'none', wallFrom: '', moat: 'water', orient: 'terrain', gates: '4', core: 'castle', suburb: 'ribbon' },
        korean: { plan: 'axial', wall: 'follow', wallFrom: '2000', moat: 'none', orient: 'south', gates: '4', core: 'yamen', suburb: 'ribbon' },
        germanic: { plan: 'organic', wall: 'follow', wallFrom: '1200', moat: 'water', orient: 'terrain', gates: 'auto', core: 'cathedral', suburb: 'ribbon' },
        latin: { plan: 'grid', wall: 'follow', wallFrom: '2000', moat: 'ditch', orient: 'terrain', gates: '4', core: 'forum', suburb: 'ribbon' },
        romance: { plan: 'organic', wall: 'follow', wallFrom: '1200', moat: 'ditch', orient: 'terrain', gates: 'auto', core: 'cathedral', suburb: 'ribbon' },
        slavic: { plan: 'radial', wall: 'follow', wallFrom: '1500', moat: 'water', orient: 'terrain', gates: 'auto', core: 'castle', suburb: 'ribbon' },
        steppe: { plan: 'maze', wall: 'rect', wallFrom: '4000', moat: 'ditch', orient: 'terrain', gates: '4', core: 'castle', suburb: 'ribbon' },
        persian: { plan: 'maze', wall: 'follow', wallFrom: '2000', moat: 'ditch', orient: 'terrain', gates: 'auto', core: 'mosque', suburb: 'ribbon' },
        arabic: { plan: 'maze', wall: 'follow', wallFrom: '2000', moat: 'ditch', orient: 'terrain', gates: 'auto', core: 'mosque', suburb: 'ribbon' },
        indic: { plan: 'grid', wall: 'rect', wallFrom: '3000', moat: 'water', orient: 'terrain', gates: '4', core: 'temple', suburb: 'ribbon' },
        malay: { plan: 'organic', wall: 'none', wallFrom: '', moat: 'none', orient: 'terrain', gates: 'auto', core: 'palace', suburb: 'none' },
        celtic: { plan: 'organic', wall: 'follow', wallFrom: '2500', moat: 'ditch', orient: 'terrain', gates: 'auto', core: 'castle', suburb: 'ribbon' },
        finnic: { plan: 'organic', wall: 'none', wallFrom: '', moat: 'none', orient: 'terrain', gates: 'auto', core: 'cathedral', suburb: 'none' },
        arctic: { plan: 'organic', wall: 'none', wallFrom: '', moat: 'none', orient: 'terrain', gates: 'auto', core: 'none', suburb: 'none' }
    };
    for (const [k, v] of Object.entries(CITY_DEF))
        if (F[k])
            F[k].city = { ...v };
    // 内置文化库自带的城市布局传统（city-libraries.js 的 prototype）映射到城市规划
    const PROTO_CITY: any = {
        planned_ward_capital: { plan: 'axial', wall: 'rect' }, ceremonial_axis_capital: { plan: 'axial', wall: 'rect' },
        multi_phase_imperial_core: { plan: 'organic', wall: 'follow', core: 'palace' }, organic_sacred_market_city: { plan: 'organic', wall: 'follow' },
        river_port_market_city: { plan: 'organic', wall: 'follow', moat: 'water' }, rural_market_hinterland: { plan: 'organic', wall: 'none' },
        fortified_pass_town: { plan: 'organic', wall: 'follow', core: 'castle' }, mobile_court: { plan: 'maze', wall: 'none' }, seasonal_pastoral_range: { plan: 'maze', wall: 'none' }
    };
    const FAMILY_OF: any = {
        'realistic-00': 'sinitic', 'historical-chinese': 'sinitic', 'fantasy-eastern-dynastic': 'sinitic', 'fantasy-eastern-riverlands': 'sinitic', 'fantasy-eastern-highlands': 'sinitic',
        'fantasy-astral': 'sinitic', 'fantasy-sylvan': 'sinitic', 'fantasy-elder': 'sinitic',
        'realistic-japanese': 'japanese', 'realistic-korean': 'korean',
        'realistic-01': 'germanic', 'fantasy-insular-shires': 'germanic', 'fantasy-mountain-citadels': 'germanic', 'fantasy-northern-fjords': 'germanic',
        'realistic-02': 'romance', 'fantasy-romance-marches': 'romance', 'historical-latin': 'latin',
        'realistic-03': 'slavic', 'realistic-04': 'steppe', 'fantasy-eastern-steppe': 'steppe', 'realistic-05': 'persian',
        'realistic-06': 'arabic', 'fantasy-caravan-sultanates': 'arabic', 'realistic-11': 'arabic', 'realistic-07': 'indic',
        'realistic-08': 'malay', 'fantasy-island-leagues': 'malay', 'realistic-09': 'celtic', 'historical-gaelic': 'celtic', 'realistic-10': 'finnic',
        'realistic-new-world-arctic': 'arctic', 'fantasy-new-world-arctic': 'arctic'
    };
    const CAT_FAMILY: any = { agrarian: 'sinitic', pastoral: 'steppe', maritime: 'malay', highland: 'celtic', tribal: 'finnic', 'new-world': 'arctic' };
    // ---------- 国号后缀预设（写进内置文化库的 lib.t，文化库页里看到的就是这些，可以照常改） ----------
    // 依据：汉文史书的习惯（华夏、日本、朝鲜、天竺、南洋诸国不分王国公国，一律称“国”；统一王朝称“朝”）；
    // 欧洲按爵位分级（王国 / 公国 / 伯国 / 侯国，北欧的雅尔国）；草原称汗国，部落称部；伊斯兰世界苏丹国 / 埃米尔国 / 谢赫国。
    // monarchy 第一项是“王国级”后缀，其余项只在现今地图上为大国换着用；duchy 是王国之下一级（空数组 = 不设这一级，大小都叫同一个后缀）；
    // city 是早期城邦阶段（非海洋文明）；cityRepublic 是海洋文明的城邦 / 现今地图上的一城之国。
    const TP_FAM: any = {
        sinitic: { monarchy: ['国'], duchy: [], empire: ['朝'], chiefdom: ['方'], city: ['国'], cityRepublic: ['国'], league: ['部落联盟'], nomadic: ['部'] },
        japanese: { monarchy: ['国'], duchy: [], empire: ['朝'], chiefdom: ['国'], city: ['国'], cityRepublic: ['国'] },
        korean: { monarchy: ['国'], duchy: [], empire: ['帝国'], chiefdom: ['国'], city: ['国'], cityRepublic: ['国'] },
        germanic: { monarchy: ['王国'], duchy: ['公国', '伯国'], empire: ['帝国'], chiefdom: ['部族'] },
        latin: { monarchy: ['王国'], duchy: [], empire: ['帝国'], city: ['城邦'], cityRepublic: ['城邦'] },
        romance: { monarchy: ['王国'], duchy: ['公国', '伯国'], empire: ['帝国'], cityRepublic: ['共和国'] },
        slavic: { monarchy: ['王国', '大公国'], duchy: ['公国'], empire: ['沙皇国'] },
        steppe: { monarchy: ['王国'], duchy: [], empire: ['帝国'], nomadic: ['汗国'], chiefdom: ['部'], league: ['部落联盟'] },
        persian: { monarchy: ['王朝', '沙阿国'], duchy: ['埃米尔国'], empire: ['帝国'] },
        arabic: { monarchy: ['苏丹国'], duchy: ['埃米尔国'], empire: ['帝国'], chiefdom: ['谢赫国'], nomadic: ['部落联盟'], cityRepublic: ['城邦'] },
        indic: { monarchy: ['国'], duchy: [], empire: ['王朝'], chiefdom: ['部'], city: ['国'], cityRepublic: ['国'] },
        malay: { monarchy: ['国', '苏丹国'], duchy: [], empire: ['帝国'], cityRepublic: ['国'] },
        celtic: { monarchy: ['王国'], duchy: ['亲王国'], empire: ['高王国'], chiefdom: ['部族'] },
        finnic: { monarchy: ['王国'], duchy: [], empire: ['帝国'], chiefdom: ['部'] },
        arctic: { monarchy: ['国'], duchy: [], empire: ['帝国'], chiefdom: ['部'], league: ['部落联盟'] }
    };
    // ---------- 松散政体（游牧、部落、落后政体）的国号后缀与下辖部众的称谓 ----------
    // nomadic 游牧政体后缀、tribal 部落政体后缀、primitive 落后政体后缀；nomad / tribe / clan 是它们境内各部的称谓（不设省份，各地是“某某部、某某旗、某某盟”）
    const LOOSE_DEF: any = { nomadic: ['部族邦联'], tribal: ['部落联盟'], primitive: ['诸部'], nomad: ['部', '旗', '盟'], tribe: ['部落', '部'], clan: ['氏族', '部落'] };
    const LOOSE_FAM: any = {
        sinitic: { nomadic: ['部'], tribal: ['部落联盟'], primitive: ['诸部'], nomad: ['部', '旗', '盟'], tribe: ['部', '寨', '峒'], clan: ['氏', '部落'] },
        japanese: { tribal: ['部族连合'], primitive: ['诸部'], tribe: ['部', '族'], clan: ['氏', '部'] },
        korean: { tribal: ['部族联盟'], primitive: ['诸部'], tribe: ['部', '族'], clan: ['氏', '部'] },
        steppe: { nomadic: ['汗国'], tribal: ['部落联盟'], primitive: ['林中百姓'], nomad: ['部', '旗', '盟', '鄂托克', '兀鲁思'], tribe: ['部', '兀鲁思'], clan: ['氏族', '林中部'] },
        arabic: { nomadic: ['部落联盟'], tribal: ['部落联盟'], primitive: ['诸部族'], nomad: ['部落', '部族'], tribe: ['部落', '氏族'], clan: ['氏族', '部落'] },
        persian: { nomadic: ['部族邦联'], tribal: ['部族联盟'], primitive: ['诸部族'], nomad: ['部族', '伊勒'], tribe: ['部族', '部落'], clan: ['氏族', '部落'] },
        indic: { nomadic: ['部'], tribal: ['部落联盟'], primitive: ['诸部'], nomad: ['部', '帐'], tribe: ['部', '族'], clan: ['氏族', '部'] },
        germanic: { nomadic: ['部族邦联'], tribal: ['部族联盟'], primitive: ['诸部族'], nomad: ['部族', '游骑'], tribe: ['部族', '氏族'], clan: ['氏族', '部落'] },
        celtic: { tribal: ['部族联盟'], primitive: ['诸部族'], tribe: ['部族', '图阿'], clan: ['氏族', '部落'] },
        finnic: { tribal: ['部族联盟'], primitive: ['诸部'], tribe: ['部', '族'], clan: ['氏族', '部'] },
        arctic: { nomadic: ['诸部会盟'], tribal: ['部落联盟'], primitive: ['诸部'], nomad: ['部', '营'], tribe: ['部', '营'], clan: ['氏族', '营'] },
        malay: { tribal: ['部落联盟'], primitive: ['诸部'], tribe: ['部落', '村社'], clan: ['氏族', '部落'] }
    };
    // 文化库里填了就用库里的，没填用族系的预设，再没有用通用称谓
    function looseTitles(lib: any, key: string) { const t = lib && lib.t && lib.t[key]; if (Array.isArray(t) && t.length)
        return t; const f = LOOSE_FAM[famOfLib(lib || {})] || {}; return (f[key] && f[key].length ? f[key] : LOOSE_DEF[key]) || []; }
    // 单个文化库在族系之上的特色
    const TP_LIB: any = {
        'historical-gaelic': { chiefdom: ['图阿'] }, // 爱尔兰的 túath：最小的部族王国
        'realistic-11': { duchy: [], cityRepublic: ['城邦'], chiefdom: ['部'] }, // 斯瓦希里海岸：苏丹国与港口城邦
        'fantasy-caravan-sultanates': { cityRepublic: ['绿洲城邦'] },
        'fantasy-northern-fjords': { duchy: ['雅尔国'], cityRepublic: ['港邦'] }, // 北境：雅尔（jarl）治下的雅尔国
        'fantasy-insular-shires': { duchy: ['伯国'] }, // 郡邦：伯爵（earl）的伯国
        'fantasy-mountain-citadels': { duchy: ['侯国'], league: ['邦联'], cityRepublic: ['城邦'] }, // 山地侯国与州邦联
        'fantasy-romance-marches': { duchy: ['侯国', '公国'] }, // 边邦：边疆侯爵（marquis）的侯国
        'fantasy-island-leagues': { monarchy: ['王国'], cityRepublic: ['港邦'], league: ['港邦联盟'] },
        'fantasy-astral': { empire: ['天朝'] },
        'fantasy-elder': { empire: ['皇朝'], chiefdom: ['氏'], nomadic: ['氏'] }, // 古国：有熊氏、有虞氏一类的氏族古国
        'fantasy-sylvan': { chiefdom: ['部'], league: ['林盟'] },
        'fantasy-eastern-highlands': { chiefdom: ['寨'] },
        'fantasy-eastern-riverlands': { league: ['商盟'] },
        'fantasy-new-world-arctic': { league: ['诸部会盟'] }
    };
    const famOfLib = (lib?: { id?: string; cat?: string; x?: { family?: string } } | null) => !lib ? 'sinitic' : (lib.x && lib.x.family) || (lib.id ? FAMILY_OF[lib.id] : '') || (lib.cat ? CAT_FAMILY[lib.cat] : '') || 'sinitic';
    const presetOf = (lib: { id: string; cat?: string; x?: { family?: string } }) => { const fam = famOfLib(lib); return Object.assign({}, TP_FAM[fam] || {}, TP_LIB[lib.id] || {}); };
    const RAW_T: any = {}; // 内置库原始的 t（打补丁之前）；改过的内置库只有没改过的项才换成预设
    const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
    // 给内置库（或改过的内置库）补上后缀预设：用户改过的项原样保留；自定义库（不在内置名单里）不动
    function preset(lib: any) {
        if (!lib || !RAW_T[lib.id])
            return lib;
        const P = presetOf(lib), raw = RAW_T[lib.id], t = Object.assign({}, lib.t || {});
        let changed = false;
        for (const k of Object.keys(P))
            if (t[k] === undefined || same(t[k], raw[k])) {
                if (!same(t[k], P[k])) {
                    t[k] = P[k].slice();
                    changed = true;
                }
            }
        return changed ? Object.assign({}, lib, { t }) : lib;
    }
    function applyBuiltin() {
        const L = G.CULTURE_LIBRARIES;
        if (!L || L._preset)
            return;
        for (const l of L) {
            if (!RAW_T[l.id])
                RAW_T[l.id] = JSON.parse(JSON.stringify(l.t || {}));
            const P = presetOf(l);
            l.t = Object.assign({}, l.t || {});
            for (const k of Object.keys(P))
                l.t[k] = P[k].slice();
        }
        try {
            Object.defineProperty(L, '_preset', { value: true, enumerable: false });
        }
        catch (e) { }
    }
    // ---------- 国号前缀：后唐、东魏、北燕、西突厥……去掉方位与先后，只留本名 ----------
    // 只在去掉后剩下的是一个真实存在的国名（文化库里有）时才去；西西里、北大年、新罗、南诏、大理这类整体是一个名字的不动
    const PFX = /^(前|后|东|西|南|北|新|大|小)(.+)$/;
    const BARE_DENY = new Set(['新罗', '南诏', '大理', '北山', '中山', '南山', '大宛', '大秦', '大食', '大夏', '大月氏', '小月氏']);
    const BARE_OK = new Set(['凉', '哥特', '沃沮', '濊', '瓯']);
    let KNOWN: Set<string> | null = null;
    let knownLibsRef: unknown = null;
    let knownLibsCount = -1;
    let knownStatesCount = -1;
    function bareName(s: string, extra: any) {
        if (!s || BARE_DENY.has(s))
            return s;
        const m = PFX.exec(s);
        if (!m)
            return s;
        const st = m[2];
        const libs = G.CULTURE_LIBRARIES || [];
        let statesTotal = 0;
        for (const l of libs) statesTotal += (l?.n?.states?.length || 0);
        if (!KNOWN || knownLibsRef !== libs || knownLibsCount !== libs.length || knownStatesCount !== statesTotal) {
            KNOWN = new Set();
            for (const l of libs)
                for (const x of (l.n && l.n.states) || [])
                    KNOWN.add(x);
            knownLibsRef = libs;
            knownLibsCount = libs.length;
            knownStatesCount = statesTotal;
        }
        return KNOWN.has(st) || BARE_OK.has(st) || (extra && extra.has(st)) ? st : s;
    }
    const clone = (o: any) => JSON.parse(JSON.stringify(o));
    // 合并：lib.x 覆盖族系默认（对象逐层合并，数组整体替换）
    function merge(a: any, b: any) { if (!b)
        return a; for (const k of Object.keys(b)) {
        const v = b[k];
        if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]))
            merge(a[k], v);
        else if (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
            a[k] = v;
    } return a; }
    function ext(lib: any) {
        if (!lib)
            return clone(F.sinitic);
        if (lib._x)
            return lib._x;
        const fam = (lib.x && lib.x.family) || FAMILY_OF[lib.id] || CAT_FAMILY[lib.cat] || 'sinitic';
        const x = clone(F[fam] || F.sinitic);
        x.family = fam;
        // 架空的华夏系库：姓氏取库里的单字词根，人名风格随库
        if (lib.mode === 'fantasy' && fam === 'sinitic' && lib.c && lib.c.roots) {
            const one = lib.c.roots.filter((r: any) => r.length === 1);
            if (one.length >= 8)
                x.people.surnames = one.slice(0, 30);
        }
        {
            const proto = G.CITY_LIBRARIES && G.CITY_LIBRARIES[lib.id] && G.CITY_LIBRARIES[lib.id].cityLayout && G.CITY_LIBRARIES[lib.id].cityLayout.prototype;
            if (proto && PROTO_CITY[proto])
                x.city = Object.assign(x.city || {}, PROTO_CITY[proto]);
        }
        merge(x, lib.x ? clone(lib.x) : null);
        try {
            Object.defineProperty(lib, '_x', { value: x, enumerable: false, configurable: true });
        }
        catch (e) { }
        return x;
    }
    // 政体称号补充：神权、附庸、殖民地
    function extraTitle(lib: { t?: Record<string, string[]> }, key: string) { const t = lib && lib.t && lib.t[key] && lib.t[key][0]; if (t)
        return t; const x = ext(lib); return x.titles && x.titles[key] || null; }
    // 人名
    function personName(lib: any, rnd: any, opt: any) {
        const x = ext(lib), P = x.people;
        const pick = (a: any) => {
            const r = rnd();
            if (!Array.isArray(a) || !a.length) return '';
            return a[Math.floor(r * a.length) % a.length];
        };
        let given = pick(P.given);
        if (x.family === 'sinitic' || x.family === 'korean') {
            given = pick(P.given);
            if (rnd() < (P.twoChar || 0)) {
                let g2 = pick(P.given);
                for (let t = 0; t < 4 && g2 === given; t++)
                    g2 = pick(P.given);
                if (g2 !== given)
                    given += g2;
            }
        }
        return { given, surname: opt && opt.surname || pick(P.surnames) };
    }
    // ---------- 组合词根：库里填了就用；没填时只拆本库已有的名称重组 ----------
    // 每个名称去掉通名（山、河、湖、海、平原……）后对半切开：前半作词根、后半作后缀，再交叉拼出新名（洛阳 + 汴梁 → 洛梁、汴阳）。
    // 不借用其他文化库，也不用任何内置的通用字词：删掉组合词根后，新造的名字仍只由这个库自己的音节组成。
    const GEO_END = /(山脉|山地|群山|山|岭|峰|河|江|川|水|溪|湖|泊|池|海|洋|湾|峡|群岛|岛|平原|高原|盆地|地区|荒原|草原)$/;
    function autoComposition(lib: any) {
        if (lib && lib._autoC)
            return lib._autoC;
        const heads: string[] = [], tails: string[] = [], hs = new Set(), ts = new Set();
        for (const key of ['states', 'provinces', 'cities', 'regions', 'mountains', 'rivers', 'lakes', 'seas'])
            for (const raw of (lib && lib.n && lib.n[key]) || []) {
                let w = String(raw).trim();
                if (!w)
                    continue;
                if (key !== 'states' && key !== 'cities' && key !== 'provinces') {
                    const m = GEO_END.exec(w);
                    if (m && w.length > m[1].length)
                        w = w.slice(0, -m[1].length);
                }
                const ch = [...w];
                if (ch.length <= 1) {
                    if (!hs.has(w)) {
                        hs.add(w);
                        heads.push(w);
                    }
                    continue;
                }
                const cut = Math.ceil(ch.length / 2), h = ch.slice(0, cut).join(''), t = ch.slice(cut).join('');
                if (!hs.has(h)) {
                    hs.add(h);
                    heads.push(h);
                }
                if (!ts.has(t)) {
                    ts.add(t);
                    tails.push(t);
                }
            }
        const out = { roots: heads.length ? heads : tails.slice(), prefixes: [], suffixes: tails, auto: true };
        try {
            Object.defineProperty(lib, '_autoC', { value: out, enumerable: false, configurable: true });
        }
        catch (e) { }
        return out;
    }
    const composition = (lib: any) => lib && lib.c && Array.isArray(lib.c.roots) && lib.c.roots.length ? lib.c : autoComposition(lib || {});
    const NUM = ['', '一世', '二世', '三世', '四世', '五世', '六世', '七世', '八世', '九世', '十世', '十一世', '十二世', '十三世', '十四世', '十五世'];
    const TEMPLE = ['太祖', '太宗', '世宗', '高宗', '仁宗', '英宗', '神宗', '哲宗', '孝宗', '光宗', '宁宗', '理宗', '中宗', '睿宗', '玄宗', '肃宗', '代宗', '德宗', '顺宗', '宪宗', '穆宗', '敬宗', '文宗', '武宗', '宣宗', '懿宗', '僖宗', '昭宗', '景宗', '显宗', '成宗', '明宗'];
    // ---------- 跨文化 × 国内治理制式 区划称谓矩阵 ----------
    interface ProvinceTermSet {
        royal: string;
        major: string;
        mid: string;
        minor: string;
        march: string;
        holderRole: string;
        holderFmt: string;
        directRole: string;
    }
    interface FrontierVassalTerm {
        suffix: string;
        role: string;
        label: string;
    }
    type TermPatch = Partial<ProvinceTermSet>;
    const BASE_MODE_TERMS: Record<string, ProvinceTermSet> = {
        clan: { royal: '王畿', major: '封国', mid: '封国', minor: '采邑', march: '边镇', holderRole: '宗室封君', holderFmt: '{name}氏', directRole: '朝廷直辖' },
        feudal: { royal: '王领', major: '公爵领', mid: '伯爵领', minor: '男爵领', march: '边伯领', holderRole: '封臣领主', holderFmt: '{name}家族', directRole: '王室直领' },
        admin: { royal: '京畿', major: '州', mid: '郡', minor: '县', march: '都护府', holderRole: '流官', holderFmt: '{name}府', directRole: '中央直辖' },
        dual: { royal: '京畿', major: '封国', mid: '郡', minor: '郡', march: '边镇', holderRole: '宗室封君', holderFmt: '{name}氏', directRole: '中央直辖' },
        military: { royal: '京营', major: '军镇', mid: '军区', minor: '卫所', march: '边镇', holderRole: '镇帅', holderFmt: '{name}氏', directRole: '中枢直领' },
        merchant: { royal: '主港', major: '商港', mid: '自治市', minor: '商站', march: '海外港', holderRole: '港督', holderFmt: '{name}商团', directRole: '议会直辖' },
        republic: { royal: '首府区', major: '大区', mid: '行省', minor: '县区', march: '边区', holderRole: '行政长官', holderFmt: '{name}议会', directRole: '议会直辖' },
        theo: { royal: '圣城', major: '大教区', mid: '教区', minor: '堂区', march: '边教区', holderRole: '主教', holderFmt: '{name}教区', directRole: '教廷直辖' },
        monarchy: { royal: '王畿', major: '总督区', mid: '省', minor: '郡', march: '边镇', holderRole: '总督', holderFmt: '{name}总督府', directRole: '王室直领' },
        city: { royal: '主城', major: '盟城', mid: '属邑', minor: '村镇', march: '边寨', holderRole: '执政官', holderFmt: '{name}议会', directRole: '主城直辖' },
        nomad: { royal: '大汗中帐', major: '兀鲁思', mid: '鄂托克', minor: '牧部', march: '边翼', holderRole: '宗王', holderFmt: '{name}部', directRole: '汗庭直辖' },
        tribal: { royal: '主部', major: '大盟', mid: '部', minor: '氏族', march: '边部', holderRole: '部酋', holderFmt: '{name}部', directRole: '大酋直辖' },
        arcane: { royal: '总塔区', major: '高塔区', mid: '秘塔区', minor: '学区', march: '边脉塔区', holderRole: '镇塔法师', holderFmt: '{name}学派', directRole: '议会直辖' },
        rebel: { royal: '大营', major: '战区', mid: '军区', minor: '分营', march: '前哨', holderRole: '军将', holderFmt: '{name}营', directRole: '帅府直领' }
    };
    const PROVINCE_TERMS: Record<string, Record<string, TermPatch>> = {
        sinitic: {
            clan: { royal: '王畿', major: '封国', mid: '封国', minor: '采邑', march: '边镇', holderRole: '宗室封君', holderFmt: '{name}氏', directRole: '朝廷直辖' },
            feudal: { royal: '王畿', major: '侯国', mid: '伯国', minor: '子国', march: '方镇', holderRole: '封爵诸侯', holderFmt: '{name}氏', directRole: '王室直领' },
            admin: { royal: '京畿', major: '州', mid: '郡', minor: '县', march: '都护府', holderRole: '太守', holderFmt: '{name}府', directRole: '中央直辖' },
            dual: { royal: '京畿', major: '封国', mid: '郡', minor: '郡', march: '边郡', holderRole: '宗室诸侯', holderFmt: '{name}氏', directRole: '朝廷直辖' },
            military: { royal: '京营', major: '节度镇', mid: '军府', minor: '卫所', march: '都护府', holderRole: '节度使', holderFmt: '{name}氏', directRole: '中枢直领' },
            merchant: { royal: '主港府', major: '市舶港', mid: '商市', minor: '镇', march: '海外市舶区', holderRole: '港监', holderFmt: '{name}商帮', directRole: '议会直辖' },
            monarchy: { royal: '王畿', major: '行台', mid: '府', minor: '县', march: '边镇', holderRole: '刺史', holderFmt: '{name}府', directRole: '王室直领' }
        },
        japanese: {
            clan: { royal: '御料', major: '一门藩', mid: '藩', minor: '支藩', march: '镇守府', holderRole: '一门大名', holderFmt: '{name}氏', directRole: '幕府直领' },
            feudal: { royal: '天领', major: '国持藩', mid: '大藩', minor: '小藩', march: '镇守领', holderRole: '大名', holderFmt: '{name}氏', directRole: '天领直辖' },
            admin: { royal: '畿内', major: '道', mid: '国', minor: '郡', march: '镇守府', holderRole: '国司', holderFmt: '{name}国衙', directRole: '朝廷直辖' },
            dual: { royal: '御料', major: '藩', mid: '天领', minor: '直辖郡', march: '镇守府', holderRole: '大名', holderFmt: '{name}氏', directRole: '幕府直领' },
            military: { royal: '幕府直领', major: '守护领', mid: '军团领', minor: '砦领', march: '探题府', holderRole: '守护', holderFmt: '{name}氏', directRole: '幕府直领' },
            merchant: { royal: '自治港', major: '奉行港', mid: '町市', minor: '津', march: '贸易馆', holderRole: '町众', holderFmt: '{name}会所', directRole: '合议直辖' },
            theo: { royal: '神宫领', major: '本山领', mid: '寺领', minor: '社领', march: '边寺领', holderRole: '座主', holderFmt: '{name}院', directRole: '神宫直辖' }
        },
        korean: {
            clan: { royal: '王畿', major: '宗亲邑', mid: '宗藩邑', minor: '采邑', march: '镇', holderRole: '宗室君', holderFmt: '{name}氏', directRole: '王室直辖' },
            feudal: { royal: '王领', major: '功臣邑', mid: '食邑', minor: '庄领', march: '边镇', holderRole: '领主', holderFmt: '{name}氏', directRole: '王室直辖' },
            admin: { royal: '京畿', major: '道', mid: '牧', minor: '郡', march: '都护府', holderRole: '观察使', holderFmt: '{name}监营', directRole: '中央直辖' },
            dual: { royal: '京畿', major: '宗亲邑', mid: '郡', minor: '县', march: '都护府', holderRole: '宗室君', holderFmt: '{name}氏', directRole: '朝廷直辖' },
            military: { royal: '京营', major: '节度营', mid: '兵营', minor: '堡', march: '边镇', holderRole: '节度使', holderFmt: '{name}营', directRole: '朝廷直领' }
        },
        germanic: {
            clan: { royal: '王室直领', major: '分封公国', mid: '封领', minor: '支领', march: '边疆伯爵领', holderRole: '王室封君', holderFmt: '{name}家族', directRole: '王室直领' },
            feudal: { royal: '皇领', major: '公爵领', mid: '伯爵领', minor: '男爵领', march: '边疆伯爵领', holderRole: '领主', holderFmt: '{name}家族', directRole: '皇室直领' },
            admin: { royal: '皇领', major: '大区', mid: '行政省', minor: '行政区', march: '边省', holderRole: '总督', holderFmt: '{name}总督府', directRole: '帝国直辖' },
            dual: { royal: '皇领', major: '公爵领', mid: '直辖省', minor: '直辖区', march: '边疆伯爵领', holderRole: '公爵领主', holderFmt: '{name}家族', directRole: '皇室直领' },
            military: { royal: '王团领', major: '骑士团领', mid: '军区', minor: '堡领', march: '边堡领', holderRole: '骑士团长', holderFmt: '{name}骑士团', directRole: '直辖军区' },
            merchant: { royal: '自由市', major: '汉萨港', mid: '贸易市', minor: '商站', march: '海外商区', holderRole: '市政官', holderFmt: '{name}商会', directRole: '议会直辖' },
            theo: { royal: '圣都', major: '大主教领', mid: '主教领', minor: '修院领', march: '骑士边区', holderRole: '主教', holderFmt: '{name}主教座', directRole: '教廷直辖' }
        },
        latin: {
            clan: { royal: '皇室领', major: '亲王领', mid: '宗领', minor: '采邑', march: '边区', holderRole: '亲王', holderFmt: '{name}氏族', directRole: '元老直辖' },
            feudal: { royal: '王室领', major: '公爵领', mid: '伯爵领', minor: '子爵领', march: '边侯领', holderRole: '领主', holderFmt: '{name}家族', directRole: '王室直领' },
            admin: { royal: '首府省', major: '管区', mid: '行省', minor: '自治市', march: '边疆行省', holderRole: '总督', holderFmt: '{name}总督府', directRole: '帝国直辖' },
            dual: { royal: '首府省', major: '亲王领', mid: '行省', minor: '自治市', march: '边疆行省', holderRole: '总督', holderFmt: '{name}氏族', directRole: '中央直辖' },
            military: { royal: '近卫省', major: '军团行省', mid: '军区', minor: '驻防区', march: '边疆军区', holderRole: '军团长', holderFmt: '{name}军团', directRole: '中枢直领' },
            merchant: { royal: '主港城', major: '共和商港', mid: '自治城邦', minor: '商馆', march: '海外领', holderRole: '总督', holderFmt: '{name}商会', directRole: '议会直辖' }
        },
        romance: {
            clan: { royal: '王室领', major: '亲王领', mid: '宗族领', minor: '采邑', march: '边区', holderRole: '亲王', holderFmt: '{name}家族', directRole: '王室直领' },
            feudal: { royal: '王领', major: '公爵领', mid: '伯爵领', minor: '子爵领', march: '边侯领', holderRole: '领主', holderFmt: '{name}家族', directRole: '王室直领' },
            admin: { royal: '首都省', major: '总管区', mid: '行省', minor: '郡区', march: '边疆省', holderRole: '总督', holderFmt: '{name}省署', directRole: '王室直辖' },
            dual: { royal: '王领', major: '公爵领', mid: '直辖省', minor: '郡区', march: '边侯领', holderRole: '领主', holderFmt: '{name}家族', directRole: '中央直辖' },
            merchant: { royal: '主港城', major: '自治港', mid: '城邦区', minor: '商站', march: '海外属地', holderRole: '执政', holderFmt: '{name}商团', directRole: '议会直辖' },
            military: { royal: '王家军区', major: '骑士领', mid: '军区', minor: '堡区', march: '边疆军区', holderRole: '将军', holderFmt: '{name}团', directRole: '直辖军区' }
        },
        slavic: {
            clan: { royal: '大公直领', major: '分封公国', mid: '公国领', minor: '采邑', march: '哥萨克边区', holderRole: '分封王公', holderFmt: '{name}氏', directRole: '大公直领' },
            feudal: { royal: '大公领', major: '公国', mid: '波雅尔领', minor: '庄园领', march: '边疆区', holderRole: '波雅尔', holderFmt: '{name}家族', directRole: '大公直领' },
            admin: { royal: '首都省', major: '总督区', mid: '省', minor: '县', march: '边疆区', holderRole: '总督', holderFmt: '{name}省署', directRole: '中央直辖' },
            dual: { royal: '大公直领', major: '分封公国', mid: '省', minor: '县', march: '哥萨克边区', holderRole: '分封王公', holderFmt: '{name}氏', directRole: '中央直辖' },
            military: { royal: '卫戍省', major: '哥萨克营', mid: '军镇', minor: '堡垒区', march: '边疆营', holderRole: '盖特曼', holderFmt: '{name}营', directRole: '大公直领' },
            merchant: { royal: '主商市', major: '贸易港', mid: '商民公社', minor: '驿镇', march: '河港属区', holderRole: '市长', holderFmt: '{name}商社', directRole: '公社直辖' }
        },
        steppe: {
            clan: { royal: '大汗中帐', major: '兀鲁思', mid: '鄂托克', minor: '牧部', march: '边翼', holderRole: '宗王', holderFmt: '{name}部', directRole: '汗庭直辖' },
            feudal: { royal: '汗帐', major: '万户领', mid: '千户领', minor: '百户领', march: '边疆万户', holderRole: '那颜', holderFmt: '{name}部', directRole: '汗庭直辖' },
            admin: { royal: '汗庭', major: '行省', mid: '路', minor: '县', march: '宣慰司', holderRole: '达鲁花赤', holderFmt: '{name}司', directRole: '汗庭直辖' },
            dual: { royal: '汗庭', major: '兀鲁思', mid: '直辖路', minor: '鄂托克', march: '边翼', holderRole: '宗王', holderFmt: '{name}部', directRole: '汗庭直辖' },
            military: { royal: '中军帐', major: '左翼', mid: '右翼', minor: '军牧区', march: '远征翼', holderRole: '万户长', holderFmt: '{name}部', directRole: '大汗直领' },
            nomad: { royal: '大汗中帐', major: '兀鲁思', mid: '鄂托克', minor: '牧部', march: '边翼', holderRole: '那颜', holderFmt: '{name}部', directRole: '汗庭直辖' }
        },
        arabic: {
            clan: { royal: '哈里发直领', major: '大埃米尔领', mid: '埃米尔领', minor: '宗族领', march: '边塞军领', holderRole: '埃米尔', holderFmt: '{name}氏', directRole: '官署直辖' },
            feudal: { royal: '苏丹直领', major: '大埃米尔领', mid: '埃米尔领', minor: '采邑', march: '边关领', holderRole: '埃米尔', holderFmt: '{name}氏', directRole: '苏丹直领' },
            admin: { royal: '京省', major: '瓦利行省', mid: '管区', minor: '县区', march: '边疆行省', holderRole: '瓦利总督', holderFmt: '{name}省署', directRole: '哈里发直辖' },
            dual: { royal: '京省', major: '埃米尔领', mid: '瓦利省', minor: '管区', march: '边塞军领', holderRole: '埃米尔', holderFmt: '{name}氏', directRole: '中央直辖' },
            military: { royal: '禁卫领', major: '伊克塔军领', mid: '伊克塔领', minor: '军庄', march: '边塞军区', holderRole: '艾米尔将领', holderFmt: '{name}氏', directRole: '苏丹直领' },
            merchant: { royal: '主商港', major: '海贸港', mid: '贸易市', minor: '商站', march: '属港', holderRole: '港长', holderFmt: '{name}商会', directRole: '议会直辖' },
            theo: { royal: '圣城', major: '大教法区', mid: '教法区', minor: '清真领', march: '边教区', holderRole: '卡迪', holderFmt: '{name}教区', directRole: '哈里发直辖' }
        },
        persian: {
            clan: { royal: '王畿', major: '宗王领', mid: '藩领', minor: '封邑', march: '马尔兹班边镇', holderRole: '宗室藩王', holderFmt: '{name}氏', directRole: '萨特拉普直辖' },
            feudal: { royal: '沙阿直领', major: '萨特拉普封领', mid: '藩领', minor: '采邑', march: '边镇', holderRole: '藩王', holderFmt: '{name}氏', directRole: '沙阿直领' },
            admin: { royal: '宫廷省', major: '萨特拉普省', mid: '省', minor: '区', march: '边省', holderRole: '萨特拉普', holderFmt: '{name}省署', directRole: '王室直辖' },
            dual: { royal: '王畿', major: '宗王领', mid: '萨特拉普省', minor: '区', march: '马尔兹班边镇', holderRole: '藩王', holderFmt: '{name}氏', directRole: '王室直辖' },
            military: { royal: '禁军领', major: '伊克塔领', mid: '军镇', minor: '采邑', march: '马尔兹班边区', holderRole: '马尔兹班', holderFmt: '{name}氏', directRole: '沙阿直领' },
            merchant: { royal: '主港城', major: '商栈城', mid: '港省', minor: '商站', march: '属地', holderRole: '商督', holderFmt: '{name}商团', directRole: '议会直辖' }
        },
        indic: {
            clan: { royal: '王畿', major: '摩诃罗阇领', mid: '宗藩土邦', minor: '萨曼塔领', march: '边藩土邦', holderRole: '土邦主', holderFmt: '{name}氏', directRole: '王室直辖' },
            feudal: { royal: '王领', major: '摩诃罗阇领', mid: '萨曼塔领', minor: '采邑', march: '边藩土邦', holderRole: '萨曼塔', holderFmt: '{name}氏', directRole: '王室直领' },
            admin: { royal: '京省', major: '曼荼罗省', mid: '管区', minor: '县', march: '边省', holderRole: '总督', holderFmt: '{name}省署', directRole: '中央直辖' },
            dual: { royal: '王畿', major: '土邦', mid: '曼荼罗省', minor: '管区', march: '边藩土邦', holderRole: '土邦主', holderFmt: '{name}氏', directRole: '王室直辖' },
            military: { royal: '王营', major: '曼萨卜辖区', mid: '军区', minor: '贾吉尔领', march: '边镇', holderRole: '曼萨卜达尔', holderFmt: '{name}氏', directRole: '王室直领' },
            merchant: { royal: '主港邦', major: '贸易港', mid: '商馆市', minor: '属港', march: '海外商邦', holderRole: '港主', holderFmt: '{name}商行', directRole: '议会直辖' }
        },
        malay: {
            clan: { royal: '王港直领', major: '王族属邦', mid: '属邦', minor: '岛领', march: '边岛领', holderRole: '拉惹', holderFmt: '{name}氏', directRole: '王港直辖' },
            feudal: { royal: '王港', major: '苏丹支领', mid: '酋领', minor: '岛领', march: '边岛领', holderRole: '拿督', holderFmt: '{name}氏', directRole: '王港直领' },
            admin: { royal: '王港省', major: '岛省', mid: '辖区', minor: '镇', march: '外岛区', holderRole: '总督', holderFmt: '{name}港署', directRole: '王港直辖' },
            dual: { royal: '王港', major: '属邦', mid: '岛省', minor: '镇', march: '外岛区', holderRole: '拉惹', holderFmt: '{name}氏', directRole: '王港直辖' },
            military: { royal: '主舰港', major: '舰队港', mid: '驻防区', minor: '哨岛', march: '外堡', holderRole: '海将', holderFmt: '{name}舰队', directRole: '王港直领' },
            merchant: { royal: '主贸易港', major: '自由港', mid: '商站', minor: '泊港', march: '海外商港', holderRole: '港督', holderFmt: '{name}商会', directRole: '议会直辖' }
        },
        celtic: {
            clan: { royal: '高王领', major: '宗族图阿', mid: '图阿', minor: '氏族领', march: '边领', holderRole: '氏族长', holderFmt: '{name}氏族', directRole: '高王直辖' },
            feudal: { royal: '高王领', major: '大领地', mid: '氏族领', minor: '堡领', march: '边领', holderRole: '领主', holderFmt: '{name}氏族', directRole: '高王直领' },
            admin: { royal: '主领', major: '行省', mid: '郡区', minor: '乡', march: '边疆区', holderRole: '总督', holderFmt: '{name}省署', directRole: '中央直辖' },
            dual: { royal: '高王领', major: '图阿', mid: '郡区', minor: '乡', march: '边领', holderRole: '氏族长', holderFmt: '{name}氏族', directRole: '高王直辖' },
            military: { royal: '主堡领', major: '战团领', mid: '边堡区', minor: '哨区', march: '边塞', holderRole: '战团长', holderFmt: '{name}氏族', directRole: '高王直领' }
        },
        finnic: {
            clan: { royal: '主部直领', major: '大氏族领', mid: '氏族领', minor: '林领', march: '边地', holderRole: '氏族长', holderFmt: '{name}氏', directRole: '主部直辖' },
            feudal: { royal: '王领', major: '公领', mid: '长老领', minor: '林堡领', march: '边地', holderRole: '领主', holderFmt: '{name}家族', directRole: '王室直领' },
            admin: { royal: '首府区', major: '大区', mid: '省', minor: '区', march: '边区', holderRole: '总督', holderFmt: '{name}省署', directRole: '中央直辖' }
        },
        arctic: {
            clan: { royal: '主营直领', major: '大部', mid: '部领', minor: '营地', march: '极边地', holderRole: '部酋', holderFmt: '{name}部', directRole: '主营直辖' },
            feudal: { royal: '王营', major: '大领地', mid: '猎区', minor: '营地', march: '极边地', holderRole: '领主', holderFmt: '{name}部', directRole: '王营直领' },
            admin: { royal: '首府区', major: '大区', mid: '辖区', minor: '站', march: '极边区', holderRole: '总督', holderFmt: '{name}署', directRole: '中央直辖' }
        }
    };
    const FRONTIER_VASSAL: Record<string, Record<string, FrontierVassalTerm>> = {
        sinitic: {
            admin: { suffix: '都护府', role: '都护', label: '都护府' },
            military: { suffix: '节度府', role: '节度使', label: '边疆节度府' },
            feudal: { suffix: '边藩', role: '藩王', label: '边藩国' },
            clan: { suffix: '藩国', role: '宗室藩王', label: '宗室边藩' },
            merchant: { suffix: '市舶司', role: '市舶使', label: '海外市舶司' },
            theo: { suffix: '教区府', role: '大祭司', label: '边疆教区' },
            arcane: { suffix: '秘塔府', role: '镇塔大法师', label: '边疆秘塔都护府' }
        },
        japanese: {
            admin: { suffix: '镇守府', role: '镇守府将军', label: '镇守府' },
            military: { suffix: '探题府', role: '探题', label: '边疆探题府' },
            feudal: { suffix: '边藩', role: '大名', label: '边疆藩领' },
            clan: { suffix: '支藩', role: '一门大名', label: '宗室边藩' },
            merchant: { suffix: '贸易馆', role: '奉行', label: '海外贸易馆' },
            arcane: { suffix: '阴阳寮', role: '阴阳头', label: '边疆阴阳寮' }
        },
        korean: {
            admin: { suffix: '都护府', role: '都护使', label: '都护府' },
            military: { suffix: '节度营', role: '兵马节度使', label: '边疆节度营' },
            feudal: { suffix: '边邑', role: '领主', label: '边疆邑' },
            clan: { suffix: '宗藩', role: '宗室君', label: '宗室边藩' }
        },
        germanic: {
            feudal: { suffix: '边疆伯爵领', role: '边疆伯爵', label: '边疆伯爵领' },
            clan: { suffix: '边疆伯爵领', role: '边疆伯爵', label: '边疆伯爵领' },
            admin: { suffix: '总督区', role: '总督', label: '独立总督区' },
            military: { suffix: '骑士团边区', role: '团长', label: '骑士团边区' },
            theo: { suffix: '主教边区', role: '主教', label: '边疆主教领' },
            merchant: { suffix: '海外商区', role: '港督', label: '海外汉萨商区' },
            arcane: { suffix: '秘塔边区', role: '镇塔法师', label: '边疆秘塔领' }
        },
        latin: {
            admin: { suffix: '总督区', role: '总督', label: '独立总督区' },
            military: { suffix: '边疆军区', role: '军团长', label: '边疆军区' },
            feudal: { suffix: '边侯领', role: '边侯', label: '边侯国' },
            clan: { suffix: '边侯领', role: '亲王', label: '宗室边区' },
            merchant: { suffix: '海外商馆领', role: '商督', label: '海外商馆领' },
            theo: { suffix: '边疆教区', role: '主教', label: '边疆教区' },
            arcane: { suffix: '秘塔行省', role: '大法师', label: '边疆秘塔行省' }
        },
        romance: {
            admin: { suffix: '总督区', role: '总督', label: '独立总督区' },
            military: { suffix: '边疆军区', role: '将军', label: '边疆军区' },
            feudal: { suffix: '边侯领', role: '边侯', label: '边侯国' },
            clan: { suffix: '边领', role: '亲王', label: '宗室边领' },
            merchant: { suffix: '海外总督领', role: '总督', label: '海外总督领' },
            theo: { suffix: '边疆教区', role: '主教', label: '边疆教区' }
        },
        slavic: {
            admin: { suffix: '总督区', role: '总督', label: '独立总督区' },
            military: { suffix: '哥萨克边区', role: '盖特曼', label: '哥萨克边区' },
            feudal: { suffix: '哥萨克边区', role: '边公', label: '边疆公国' },
            clan: { suffix: '边疆公国', role: '王公', label: '分封边公国' },
            merchant: { suffix: '河港属区', role: '市长', label: '边疆商港区' }
        },
        steppe: {
            nomad: { suffix: '兀鲁思', role: '宗王', label: '远征兀鲁思' },
            clan: { suffix: '兀鲁思', role: '宗王', label: '远征兀鲁思' },
            feudal: { suffix: '边疆万户', role: '那颜', label: '边疆万户' },
            military: { suffix: '边翼', role: '万户长', label: '远征边翼' },
            admin: { suffix: '宣慰司', role: '达鲁花赤', label: '边疆宣慰司' }
        },
        arabic: {
            admin: { suffix: '瓦利总督区', role: '瓦利', label: '独立总督区' },
            military: { suffix: '伊克塔边领', role: '艾米尔', label: '边疆伊克塔领' },
            feudal: { suffix: '埃米尔边领', role: '埃米尔', label: '边藩埃米尔领' },
            clan: { suffix: '埃米尔领', role: '埃米尔', label: '宗室埃米尔领' },
            merchant: { suffix: '海外商港领', role: '港长', label: '海外商港领' },
            theo: { suffix: '边疆教区', role: '卡迪', label: '边疆教区' }
        },
        persian: {
            admin: { suffix: '萨特拉普总督区', role: '萨特拉普', label: '萨特拉普总督区' },
            military: { suffix: '马尔兹班边区', role: '马尔兹班', label: '马尔兹班边区' },
            feudal: { suffix: '边藩', role: '藩王', label: '边藩王国' },
            clan: { suffix: '宗王边领', role: '宗室藩王', label: '宗室边领' },
            merchant: { suffix: '商栈总督区', role: '商督', label: '海外商栈区' }
        },
        indic: {
            admin: { suffix: '曼荼罗总督区', role: '总督', label: '曼荼罗总督区' },
            military: { suffix: '曼萨卜边区', role: '曼萨卜达尔', label: '曼萨卜边区' },
            feudal: { suffix: '边藩土邦', role: '土邦主', label: '边藩土邦' },
            clan: { suffix: '边藩土邦', role: '萨曼塔', label: '边藩土邦' },
            merchant: { suffix: '海外商邦', role: '港主', label: '海外商邦' }
        },
        malay: {
            admin: { suffix: '外岛总督区', role: '总督', label: '外岛总督区' },
            merchant: { suffix: '海外商港领', role: '港督', label: '海外商港领' },
            feudal: { suffix: '边岛属邦', role: '拉惹', label: '边岛属邦' },
            clan: { suffix: '边岛属邦', role: '拉惹', label: '边岛属邦' }
        },
        celtic: {
            feudal: { suffix: '边领', role: '领主', label: '边疆领' },
            clan: { suffix: '边疆图阿', role: '氏族长', label: '边疆图阿' },
            admin: { suffix: '边疆总督区', role: '总督', label: '边疆总督区' }
        },
        finnic: {
            admin: { suffix: '边区总督领', role: '总督', label: '边区总督领' },
            feudal: { suffix: '边地领', role: '领主', label: '边地领' },
            clan: { suffix: '边疆氏族领', role: '氏族长', label: '边疆氏族领' }
        },
        arctic: {
            admin: { suffix: '极边总督区', role: '总督', label: '极边总督区' },
            feudal: { suffix: '极边猎领', role: '领主', label: '极边猎领' },
            clan: { suffix: '极边部', role: '部酋', label: '极边部' }
        }
    };
    const REGIME_LOCAL_NAMES: Record<string, Record<string, string>> = {
        sinitic: { zhou: '宗法封国', dual: '郡国并行', county: '编户郡县', exam: '取士文官制', rank: '府兵节镇制', iqta: '军功授税制', elective: '方伯会盟制', king: '早期王权' },
        japanese: { zhou: '幕藩分国制', dual: '天领藩国制', feudal: '守护大名制', county: '律令国郡制', exam: '公卿官僚制', iqta: '知行采邑制', merchant: '自治港众制', theo: '神宫祭政制' },
        korean: { zhou: '宗藩分封制', dual: '道郡宗藩制', county: '观察郡县制', exam: '科举两班制', iqta: '科田军役制' },
        germanic: { feudal: '领主契约制', elective: '选侯帝国', zhou: '王公分封制', dual: '皇领选侯制', merchant: '汉萨商港盟', theo: '主教骑士领', iqta: '骑士采邑制' },
        latin: { roman: '行省自治市', county: '行省官僚制', elective: '元老共主制', merchant: '海上共和国', theo: '教廷治国' },
        romance: { feudal: '领主契约制', elective: '诸侯共主制', roman: '行省自治制', merchant: '商港共和国', king: '王权总督制' },
        slavic: { zhou: '王公分封制', feudal: '波雅尔领主制', elective: '王公推举制', dual: '直领分封制', iqta: '服役封地制', merchant: '商民公社制' },
        steppe: { khan: '会盟汗庭', camp: '逐水草部盟', zhou: '宗王兀鲁思制', dual: '汗庭兀鲁思制', iqta: '千户军领制', elective: '库里台共主制' },
        arabic: { diwan: '哈里发官署制', iqta: '伊克塔军领制', zhou: '埃米尔分封制', dual: '官署埃米尔制', theo: '教法共治制', merchant: '海贸港邦制' },
        persian: { county: '萨特拉普官署制', diwan: '沙阿官署制', iqta: '伊克塔军役制', zhou: '宗王藩镇制', dual: '行省宗王制' },
        indic: { zhou: '宗藩土邦制', feudal: '萨曼塔领主制', iqta: '曼萨卜军领制', dual: '王畿土邦制', county: '曼荼罗省制' },
        malay: { merchant: '港市联盟制', zhou: '王族属邦制', feudal: '拉惹分领制', dual: '王港属邦制' },
        celtic: { zhou: '高王诸部制', feudal: '氏族领主制', dual: '高王氏族制', elective: '诸部推王制' },
        finnic: { zhou: '氏族分领制', league: '林部同盟' },
        arctic: { zhou: '猎部宗领制', camp: '逐鹿部盟' }
    };
    function provinceTerms(lib: { id?: string; cat?: string; x?: { family?: string; provinceTerms?: Record<string, TermPatch> } } | null | undefined, mode: string, customTerms?: TermPatch | null): ProvinceTermSet {
        const fam = famOfLib(lib);
        const base = BASE_MODE_TERMS[mode] || BASE_MODE_TERMS['feudal'];
        const famPatch = PROVINCE_TERMS[fam]?.[mode] || PROVINCE_TERMS[fam]?.['feudal'] || {};
        const libPatch = lib?.x?.provinceTerms?.[mode] || {};
        const out: ProvinceTermSet = { ...base, ...famPatch, ...libPatch };
        if (customTerms) {
            for (const key of ['royal', 'major', 'mid', 'minor', 'march', 'holderRole', 'holderFmt', 'directRole'] as const) {
                const v = customTerms[key];
                if (typeof v === 'string' && v.trim()) out[key] = v.trim();
            }
        }
        return out;
    }
    function formatHolder(terms: ProvinceTermSet | null | undefined, holderName: string | null | undefined): string {
        if (!holderName) return '';
        const fmt = terms?.holderFmt || '{name}氏';
        return fmt.includes('{name}') ? fmt.replace('{name}', holderName) : holderName + fmt;
    }
    function frontierVassalTerm(lib: { id?: string; cat?: string; x?: { family?: string } } | null | undefined, charter?: { id?: string; district?: string; style?: string; districtFamily?: string; terms?: { march?: string } } | null): FrontierVassalTerm {
        const fam = charter?.districtFamily || famOfLib(lib);
        const id = charter?.id || '';
        const styleKey = ['mage', 'arcane', 'guild', 'relief'].includes(id)
            ? 'arcane'
            : ['rank', 'iqta'].includes(id)
              ? 'military'
              : ['merchant', 'city'].includes(id)
                ? 'merchant'
                : ['theo', 'temple'].includes(id)
                  ? 'theo'
                  : charter?.district === 'nomad'
                    ? 'nomad'
                    : charter?.district === 'clan' || id === 'zhou' || id === 'dual'
                      ? 'clan'
                      : charter?.district === 'feudal' || id === 'feudal' || id === 'elective'
                        ? 'feudal'
                        : 'admin';
        const names = FRONTIER_VASSAL[fam];
        const term = names?.[styleKey] || names?.['admin'] || names?.['feudal'] || { suffix: '边区', role: '长官', label: '边疆属地' };
        const suffix = charter?.terms?.march?.trim();
        return suffix ? { suffix, label: suffix, role: term.role } : term;
    }
    function localizedRegimeName(profileId: string, lib: { id?: string; cat?: string; x?: { family?: string } } | null | undefined): string | null {
        const fam = famOfLib(lib);
        return REGIME_LOCAL_NAMES[fam]?.[profileId] || null;
    }
    applyBuiltin();
    G.CultureExt = { famOfLib, composition, autoComposition, looseTitles, LOOSE_DEF, LOOSE_FAM, FAMILIES: F, FAMILY_OF, ORG_KEYS, ext, extraTitle, preset, applyBuiltin, bareName, TITLE_PRESET: { family: TP_FAM, lib: TP_LIB }, personName, NUM, TEMPLE, GOV_STYLE: { bureaucratic: '官僚制', feudal: '封建制', tribal: '部族制', mercantile: '商贸型', temple: '神庙型' }, PROVINCE_TERMS, FRONTIER_VASSAL, REGIME_LOCAL_NAMES, provinceTerms, formatHolder, frontierVassalTerm, localizedRegimeName };
})(typeof self !== 'undefined' ? self : this);
