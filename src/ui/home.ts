/* 首页（生成任务 + 已保存的世界）与文化库页面 —— 对应原版 studio-home / studio-cultures */
interface Window {
    CULTURE_LIBRARIES?: any;
    CultureExt?: any;
}

(function (G: any) {
    'use strict';
    const $ = (id: string): any => document.getElementById(id);
    const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
    const CATS = [['agrarian', '农耕', '以定居农耕为主要参考。'], ['pastoral', '游牧', '以牧业与流动聚落为主要参考。'], ['maritime', '海洋', '以海运、港口和岛屿为主要参考。'], ['highland', '山地', '以山地聚落和区域联系为主要参考。'], ['tribal', '部族联盟', '以部族和联盟组织为主要参考。'], ['new-world', '新大陆原住民', '仅用于自然划定的新大陆原住民。']];
    const CAT_LABEL: Record<string, string> = Object.fromEntries(CATS.map(c => [c[0], c[1]]));
    const MODE_LABEL: Record<string, string> = { realistic: '写实', historical: '历史', fantasy: '幻想' };
    const KEYS = [['states', '国家'], ['provinces', '省区'], ['cities', '城市'], ['mountains', '山脉'], ['rivers', '河流'], ['lakes', '湖泊'], ['seas', '海域'], ['regions', '地区'], ['streets', '街道（城市详情）']];
    const TITLE_KEYS = [['monarchy', '君主国'], ['duchy', '公国'], ['empire', '帝国'], ['republic', '共和国'], ['city', '早期城邦'], ['cityRepublic', '海洋城邦 / 一城之国'], ['nomadEmpire', '游牧帝国'], ['chiefdom', '酋邦'], ['league', '联盟'], ['jimi', '羁縻称谓'],
        ['nomadic', '游牧政体'], ['tribal', '部落政体'], ['primitive', '落后政体'], ['nomad', '游牧政体境内各部'], ['tribe', '部落政体境内各部'], ['clan', '落后政体境内各部']];
    // 松散政体（游牧、部落、落后政体）各有国号后缀；它们不设省份，境内各地以“某某部、某某旗、某某盟”称呼。没填的项用族系预设
    const LOOSE_KEYS = new Set(['nomadic', 'tribal', 'primitive', 'nomad', 'tribe', 'clan']);
    // 文化库扩展设定（lib.x）：路径、标签、类型（list 列表 / text 文本 / sel 选择）
    const TITLE_PH: Record<string, string> = { nomadic: '松散政体 · 草原游牧的国家：汗国、部族邦联……；留空用族系预设', tribal: '松散政体 · 已有酋长与村社的部落国家：部落联盟、诸部会盟……', primitive: '松散政体 · 仍以采集渔猎为生的落后部族：诸部、林中百姓……', nomad: '游牧政体不设省份，境内各部称：部、旗、盟、鄂托克……（随机取用）', tribe: '部落政体境内各部称：部落、寨、峒……', clan: '落后政体境内各部称：氏族、部落……', monarchy: '第一项是王国级后缀；其余项只在现今地图上给大国换着用', duchy: '王国之下一级（小国用），可填多个：公国、伯国、雅尔国……；留空则从君主国后缀里找“公国 / 侯国”，没有就不设，大小国都用君主国后缀', city: '城邦时代的后缀（农耕、山地文明）；留空为“城邦”', cityRepublic: '海洋文明的城邦，以及现今地图上只有一座城的国家', empire: '称帝以后的国号后缀（帝号是文化圈里最高的法理名分）', nomadEmpire: '游牧政权称帝后的后缀；留空则用帝国后缀' };
    const RULER_KEYS = [['chief', '酋邦首领'], ['city', '城邦之主'], ['king', '国王'], ['empire', '皇帝'], ['nomad', '游牧君主'], ['nomadEmpire', '游牧帝国君主'], ['republic', '共和执政'], ['vassal', '附庸之主'], ['colony', '殖民地长官'], ['rebel', '起义首领']];
    const ORG_LABEL = [['chief', '酋邦'], ['city', '城邦'], ['king', '王国'], ['empire', '帝国'], ['feudal', '封建时代'], ['clan', '氏族制'], ['central', '集权时代'], ['nomad', '游牧政权'], ['republic', '共和'], ['theo', '神权'], ['vassal', '附庸'], ['colony', '殖民地'], ['rebel', '起义军']];
    const XFIELDS = (): any => {
        const CE = window.CultureExt;
        const fam = CE ? Object.entries(CE.FAMILIES).map(([k, f]: any) => [k, f.label]) : [];
        return [['族系与人名', [['family', '族系（提供以下各项的默认值）', 'sel', fam], ['people.surnames', '姓氏 / 家族名', 'list'], ['people.given', '人名', 'list'], ['regnal', '君主名号', 'sel', [['number', '名字加序数（亨利三世）'], ['temple', '庙号（太祖、太宗……）'], ['plain', '直呼其名']]], ['house', '王朝名格式（{s} 为姓氏）', 'text'], ['succession', '改朝换代', 'sel', [['state', '新朝换国号（汉 → 唐）'], ['house', '国号不变，只换王朝（安茹 → 金雀花 → 都铎；拜占庭）']]]]],
            ['君主称谓', RULER_KEYS.map(([k, l]) => ['ruler.' + k, l, 'text'])],
            ['政府组织', [['gov.style', '风格（影响历史推演）', 'sel', [['bureaucratic', '官僚制：较能维系大国，少封附庸'], ['feudal', '封建制：多附庸，分裂后诸侯仍奉旧主'], ['tribal', '部族制：凝聚力易散'], ['mercantile', '商贸型：善于跨海'], ['temple', '神庙型：易成神权国']]], ['gov.minister', '首席大臣称谓', 'text']].concat(ORG_LABEL.map(([k, l]) => ['gov.org.' + k, '官制 · ' + l, 'text']))],
            ['起义名号', [['rebel.style', '命名方式', 'sel', [['symbol', '象征名号（赤眉、黄巾……）'], ['place', '以起事地命名']]], ['rebel.fmt', '格式（{sym} 象征，{place} 地名）', 'text'], ['rebel.symbols', '象征名号', 'list']]],
            ['地名后缀', [['places.port', '港口', 'list'], ['places.fort', '要塞', 'list'], ['places.pass', '关隘', 'list']]],
            ['附加称号', [['titles.vassal', '附庸国称号', 'text'], ['titles.colony', '殖民地称号', 'text'], ['titles.theocracy', '神权国称号（留空则用宗教库的）', 'text']]],
            ['城市规划（城市地图）', [
                ['city.tradition', '建筑传统', 'sel', [['auto', '随文化库'], ['east', '华夏'], ['jiangnan', '江南'], ['shancheng', '山城'], ['japanese', '和风'], ['korean', '朝鲜半岛'],
                    ['west', '西欧'], ['mediterranean', '地中海'], ['slavic', '斯拉夫'], ['celtic', '凯尔特'], ['boreal', '北方林地'], ['fjord', '峡湾'], ['arctic', '极地'],
                    ['steppe', '草原'], ['iranian', '波斯'], ['mideast', '中东'], ['southasian', '南亚'], ['swahili', '东非海岸'], ['archipelago', '群岛'],
                    ['sylvan', '精灵林地'], ['astral', '星辉'], ['dwarven', '矮人石城']]],
                    ['city.plan', '街巷形制', 'sel', [['auto', '自动'], ['axial', '中轴方城：坐北朝南、十字街、左右对称'], ['grid', '方格：棋盘街、广场居中'], ['organic', '依地形：顺山势河岸自然生长'], ['radial', '环形放射：广场为心、放射街与环街'], ['maze', '院落巷城：主街串起尽端巷']]],
                    ['city.wall', '城墙', 'sel', [['auto', '自动（按形制与地形：平原多方城，临河靠山多随形、椭圆）'], ['rect', '方城：四面直墙'], ['follow', '顺地形：沿山脊河岸绕城'], ['round', '圆城'], ['bastion', '棱堡：转角外伸尖角堡'], ['none', '不筑外城（堡垒、关隘照样筑城）']]],
                    ['city.wallFrom', '筑城人口门槛（市镇低于此数不筑城；治所、都城不受限）', 'text'],
                    ['city.moat', '护城河', 'sel', [['auto', '自动'], ['water', '引水护城河'], ['ditch', '旱壕'], ['none', '不设']]],
                    ['city.orient', '朝向', 'sel', [['auto', '自动'], ['south', '坐北朝南'], ['terrain', '顺山水与大道']]],
                    ['city.gates', '城门', 'sel', [['auto', '自动'], ['4', '四门'], ['3', '三门（北面不开门，丁字街）'], ['many', '多门']]],
                    ['city.core', '城市核心', 'sel', [['auto', '自动'], ['yamen', '衙署与鼓楼、文庙、城隍庙'], ['palace', '宫城'], ['castle', '城堡（内城）'], ['cathedral', '教堂与集市广场'], ['mosque', '清真寺与巴扎'], ['forum', '广场与神庙'], ['temple', '神庙'], ['none', '无']]],
                    ['city.suburb', '城外街区', 'sel', [['auto', '自动'], ['ribbon', '关厢：城门外沿大道'], ['none', '不设']]]]]];
    };
    const getP = (o: any, path: string) => path.split('.').reduce((a: any, k: string) => a == null ? a : a[k], o);
    const setP = (o: any, path: string, v: any) => { const ks = path.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++)
        a = a[ks[i]] = a[ks[i]] || {}; a[ks[ks.length - 1]] = v; };
    const xOf = (l: any) => window.CultureExt ? window.CultureExt.ext(JSON.parse(JSON.stringify(l))) : null;
    const SEL_KEY = 'planet-culture-selection-v1', CUSTOM_KEY = 'planet-culture-custom-v1', OVR_KEY = 'planet-culture-override-v1';
    // ---------- 更新说明（最新在前） ----------
    // 第一条是当前版本，展开显示；其余折叠
    const NOTES: any[] = [
      ['1.7.0.2', '暖湿气候下的荒漠分布修复', ['修复暖湿设定下大陆内陆降水偏少、荒漠连成大片的问题。水汽从海洋到达内陆的距离、沿途山脉和风向都会影响降雨。', '已有的程序生成世界可在 A3「柯本气候分类」或 A4「生物群系」的重摇菜单中选择「同种子重算新版气候」。重算会影响水系和人文等关联图层，建议先导出存档。']],
      ['1.7.0.1', '球体地图修复', ['修复关闭球体地图后再次进入出现黑屏的问题。', '修复文化库中的筑城人口门槛以数字文本保存时计算失败的问题。']],
      ['1.7.0', '魔法、奇观与重大工程', [
        '新建世界的第六步可开启「魔法与奥秘」。从魔力浓度、源头、风系和流动方式，到社会、危险、纪元、特殊地貌、远古地貌与独立地图，均可单独调整。默认关闭魔法。',
        '选择单一以太、四元素、八风或自定义风系。在 A10「魔法之风」按季节查看潮汐，用「循迹探访」寻找魔源、城镇与胜景。历史中的「魔潮纪事」记录思潮与各地的变化。',
        '远古地貌可从九种中多选，或指定种数随机组合。导入「遗脊与高原」看巨兽遗脊和星落珠湖，导入「母树与环海」点望海母树，进入树干里的城市。',
        '地表、地下和海底共用经纬度和历史年轴。种族可以选定居空间。海底有护泡城市与开放礁城，地下有菌丛和矿簇。魔力浓度影响法师人数，学院数量取决于生源和传授方式。',
        'B11「兴趣点地图」汇集奇观、重大工程、自然胜景和历史遗迹。点击奇观打开实景，查看营造者、年代、保存状况或仿建渊源。在城内奇观与所在城市之间往返。',
        '运河、堤防、长城等 22 类工程参与历史推演。工程可分段修建，影响交通、防灾和供养。点击工程线查看沿途实景，也可从导出地图中保存「奇观大工志」。',
        '点城名或城标直接居中放大，也可将目标拖至画面中心后滚轮放大。近邻可同屏。进入实景后标签随场景切换，可从介绍定位街区、建筑、奇观与工程。',
        '分级道路绕行山地并接入港口、城市和关塞。水城河道与外围水系相连，游牧营地外可见牧场与马群。边关、旧关、废城及多种建筑布局保留当地历史。',
        '空白世界与已有地图都可使用创作台。右侧 1.4 进入魔法地貌，手工调整选址。绘制地形与人文范围后，可在检查页核对、补全或保留空白。',
        '一个种族可有多个文明，每个文明归属一个种族。国家的主体文明、官方语言、国教和宗主国可以手动指定。支持 16 种普通政体，开启魔法后增加 9 种魔法政体。',
        '种族库可调整适温、食量、成年年龄、衰老与寿命上限，并指定能在哪些空间定居。历史中的「人口与族群」可以查看不同居民的构成与去向。',
        '在「魔潮纪事」选择魔法思潮，可追溯风脉观测等思潮的发源、接纳和传播。点事件可跳到对应的历史时间。',
        '首都与省治可分开设置。历史中的主动迁都以长期稳定的本土核心区和交通为依据，近期扩张不会直接触发迁都。'
      ]],
      ['1.6.5.6', '有城再设省 · 跨赤道气候', [
        '问卷移除了城镇数量选项。城镇根据人口、可居住土地和当地供养条件自动生成。正式省份从本国有居民的城镇中选省会，重划时也检查城市与省界的归属。',
        '海洋水汽可由南北两侧跨过赤道，季节校正连续过渡。降水带随热赤道移动；群系、土壤和农业沿用当地算出的温雨。'
      ]],
      ['1.6.5.5', '省界随山川划分', [
        '划省时分别计算沿河、渡河和翻山的行程。河谷两侧有山时，聚落更容易沿谷归入同一省。横过大河或山脊较难时，两侧更容易分属不同省份。',
        '省界在地形原图上细化。新建世界和省份划分图中的「只重摇本图」都使用新版规则。'
      ]],
      ['1.6.5.3', '全年降水与大陆干旱带', [
        '生成地形的四季降水现在分别估算季平均风和过境天气：沿八个方向查找可供水汽的海面，按海程、山脊、季节风向与气温折算。赤道辐合带与中纬度锋面可以给内陆补雨，背风盆地、寒流海岸和副热带高压区仍可形成荒漠。',
        '没有改变柯本阈值，也没有设定沙漠面积配额。默认地球保留原有降水校准。旧档不会自动采用这次改动；在柯本气候分类图的重摇菜单中选「同种子重算新版气候」，可在相同地形上更新气候及其下游推演。建议先保存旧档副本。'
      ]],
      ['1.6.5.4', '季风深入大陆 · 干旱带回到两成', [
        '夏季风现在按大陆尺度输送，而不是一出海岸就衰减：赤道水汽有一条约三千二百公里的深通道，向陆风越过大片陆地仍能维持；副热带高压只压得住干热的空气，压不住已经带水的向陆季风。大陆腹地的夏季雨带因此与海岸连成一片，不再只剩沿海一圈湿气。',
        '湿润地面会把上一季的雨水蒸回空气，让季风再向内陆多走一两千公里；干沙、干草原与寒流海岸留不住水，回供很弱，荒漠核心仍按原位置出现。赤道辐合带改为跟随湿热赤道，不再被最热的沙漠拉过去，撒哈拉与阿拉伯的沙漠核因此更干净。',
        '以默认问卷生成的世界的干旱区面积（柯本 B 类，含沙漠与半干旱）从约三成半降到两成上下；默认地球保留原有实测校准，外观不变。没有设定沙漠面积配额。',
        '旧档不会自动采用：已保存的世界继续按原气候重放；在柯本气候分类图的重摇菜单中选「同种子重算新版气候」即可在相同地形上更新，建议先保存旧档副本。'
      ]],
      ['1.6.5.2', '政体分省 · 君主亲政', [
        '省份按人口疏密来切：膏腴稠密之地切得细，一省不过数县大小；荒漠、冻原、深山这类人烟稀少之地划成大块。同一条大河两岸的平原因此省界密，荒原上省界疏。',
        '小国也分省，麻雀虽小五脏俱全：荷兰、比利时这样的小国也有五六个省；只有国土小到放不下两个省、或只有一座城的城邦，才只有一个省。',
        '分法随政体：封建制最碎，王领之外是公、伯、男爵领，边地设边伯领，封地登记到封臣家族；行政制由朝廷统筹、规模相当，行府、郡、州，边地设都护府；君主亲政是王畿加总督区与边镇。',
        '省名带后缀，后缀跟政体走：伯爵领、男爵领、郡、州、府、都护府、总督区、支领、属地、省、教区、盟、军区。都城的省叫王领、王畿、府、首府区、圣城等。',
        '氏族、城邦、共和、神权、部落、起义政权各按自己的中心分省。宗主与附庸是两国之间的关系，附庸国按它自己的政体分省。',
        '点选地图时，信息框显示省名与类别、封臣家族；「距治所」是本省治所的路程。',
        '游牧与部落政体仍按部、旗、盟表达，不进省份图层。',
        '首页不再一打开就自动推演：进入地图才开始推演；推演失败或中途停下来时，「回到总览」会收起失败卡，所有按钮恢复可用。',
        '本次之前保存的世界与个人地球，第一次打开时按新规则重划省份。'
      ]],
      ['1.6.5.1', '海岸与岛屿、冻土和历史推演', [
        '地球采用更细的实测海岸、湖岸和地形。疆域着色、时间线与地图查询共用水陆边界。',
        '冻土潜势由全年冻结、融化和冬季积雪估算，地图单独标出多年积雪和冰盖。',
        '早期部落沿适宜的迁徙路线形成。思潮可以在多个地区独立出现，分裂后的继承国可以尝试收复旧疆。',
        '地图上的君主即位日期显示到年、月。'
      ]],
      ['1.6.5', '人口与城市分布 · 大国小邦 · 政体与时代 · 文化宗教扩张', [
        '人口分布按气候与河流重新校准：以地球前工业时代的人口分布为参照，规则只看气候、河流与地势，对所有世界通用。干旱区大河的冲积平原靠灌溉成为粮仓，湿热雨林人口稀疏，亚热带夏雨低地可种水稻、人口最密。最早的文明摇篮因此多出现在干旱、半干旱地区的大河两岸，同一条大河的上下游只算一个摇篮。',
        '城镇数量随国土与人口：一国的城镇数低于世界平均份额时，会在本国有人烟、尚无城镇的地方补设集镇，优先离现有城镇较远的地方。大国不再只有一座都城，城网铺得更均匀。',
        '大国与小邦：每个政权各有一份长期的治国之能，少数政权远胜常人，官僚传统与帝国名分再加一层。同一个时代里既有横跨一方的大国，也有许多守着一两省的小邦；国家数不够时先拆人心离散、治理薄弱的国家。',
        '时代气质拉开差距：古典时代更容易出现一统一方的大帝国，封建时代更碎、诸侯割据，近代早期大国兼并小国，时间线上能看出分合的节奏。',
        '政体不再一律集权：近代早期疆域大、建了省、有官僚传统的国家行集权；疆域大而人心离散，或有封建、氏族传统的国家仍分封诸侯；中小国家按传统分为君主、封建、氏族。「行政制度」专题与国家面板随之区分。',
        '文化与宗教随征服扩张：异族统治六十年起开始同化，统治者更开化、或身为帝国时同化更快；国教随征服推行得更快。「文明影响范围」与「宗教影响范围」专题能看出帝国留下的文化圈与宗教版图。',
        '1.6.5 以前保存的世界按原规则重放，地图与历史不变；新建的世界和个人地球使用新规则，个人地球第一次打开时会按新规则重新推演一次。'
      ]],
      ['1.6.4.3', '单图重摇 · 时代船型与航程 · 新大陆航线与殖民', [
        '重摇时可以选范围：「只重置本图」只换这一张图，国家、城市、改过的地名、人物与标注都原样保留，可以回到本图上一版；「相关图一起重摇」照旧按因果链重算本环节与下游的图。板块、气候类各图、人口、种族、文明、语言、宗教与省份可以单独重摇；地形、水系、国家疆域、实际治理、行政制度、法理疆域与遗迹和其他图连在一起，弹窗里会说明原因，只能连同相关图一起重摇。',
        '航线随时代换船：新增「近现代（早期工业）」时代档位。海运从青铜近岸艇、古典桨帆船、中世纪商帆船、大航海远洋帆船到蒸汽远洋轮船逐代换代，航速、单程航程与抗风能力一代比一代强，近现代可以直航跨洋枢纽；地图图例与世界总结标出当前时代的船型与航程。历史时间线上，每条航线按航程等到两端港口进入对应时代才开通。',
        '新大陆航线：进入大航海时代后，新大陆沿岸的主要港口各自与跨洋最近的旧大陆大港开辟跨洋航线。这些航线要等有船队抵达新大陆之后才开通，开通时记入编年史。',
        '谁先殖民新大陆：先看科技，越早掌握远洋航海、越早进入蒸汽时代、海洋传统越深的国家越先出海；其次看航线，掌握新大陆航线端港的国家抢先一步，并多在航线另一端登陆。古典与中世纪的世界没有远洋航海，新旧大陆之间不通航。'
      ]],
      ['1.6.4.2', '地形草稿修复 · 地图嵌字 · 季风与洋流航线', [
        '地图嵌字：新增「嵌字」工具，可在地图上直接嵌入自定义地名或注记；单点可调倾角，连续点选或拖动线段中点即可沿平滑曲线排布文字，支持四级缩放显示层级（全图、区域、地方、详图）与多种原生图名风格预设，并与地图字体、描边及风格滤镜融为一体，随世界与存档一同保存。',
        '季风与洋流航线：海运航线改由表层洋流与冬夏季风共同驱动——顺流顺风的远洋不再被强制贴岸，信风与西风环流带可自然分出带航向标的去返双轨环线，季风海区形成冬夏换季往返航道，中小港口汇入主航道而非简单两两直连；路线导航的航速也随洋流与风向调整。',
        '重摇气候后，可以继续应用原地图的地形和水系草稿。应用会使用当前世界的设置和重算出的地形。'
      ]],
      ['1.6.4.1', '河曲、气候与地图着色', [
        '编辑天然河道时，新线直接替换原线。选中某一段后输入米数，河宽随输入实时变化。按回车或离开输入框可保存这一段。用截断工具划过河道可切断来水，画湖时岸线连贯更新。',
        '城市的城堡、寺观与礼拜院调整了院门到街道、庭院到门前的通路，拐角和交叉口的石板连贯铺设。',
        '历史政权图与 B6 国家疆域沿用同一国家底色。拖动年份可以追踪同一个国家，属国保留自己的颜色，图例中的宗主色边框标明从属关系。',
        '画河时先点源头，再点下游。平原上的节点之间会形成河曲，峡谷里的弯幅更小。末端可接到海岸、湖岸或已有河道。选中某一段即可输入河宽（米），拆分节点会继承宽度。手绘河道保留原地势。安卓版默认横屏，可向左右翻转。',
        '新建世界默认采用 24 小时太阳日、365.25 日公转周期、23.4° 地轴倾角和 29% 陆地。第 18 题可以分别调节冷热与水汽；世界总结会显示相对类地基准的偏移。',
            '在“季风与洋流”的 C4 专题查看全年洋流。红蓝线束分别标示暖流和寒流，箭头指向海水流动方向，放大可见区域支流。季风改变水汽输送和迎风坡降水，洋流调节沿岸温度和海面蒸发。各地按四季温雨计算缺水、积涝与冷热压力，供土壤、农业和宜居度使用。',
        '切换地理或人文专题时，先显示所选专题的全图，再补上高清细节。土壤图保留各土区的底色，小块土斑也可辨认。相邻土类沿边缘晕染，放大时可看到过渡带的宽窄变化。气候、群系和人文影响图也显示相邻区域的颜色过渡。',
        '气候图细分冬干大陆性与冬干亚寒带气候。指向陆地可查最暖月、最冷月、暖月数和夏冬雨量。冬雪融水按季进入河流，农业会考虑作物缺水时河里还有多少水。',
        '地理专题图更新了分类边界、配色和图例。气候和群系图例列出本世界各类所占的陆地面积比例，水文图例列出流域汇水面积，综合地图也可导出。'
      ]],
        ['1.6.4', '曲线河流', [
                '<b>像画路线一样画河</b>：「湖泊与水系」的“画河流”改成按节点画——点源头，再一路点下转折点，河道是穿过节点的平滑曲线；点进海或湖里自动收尾，也可以双击、回车或点“完成”。按住拖动仍能徒手画，松手后自动抽成节点。',
                '<b>每段单独定宽度</b>：新增“编辑河流”。拖节点调弯，在线上按住拖动加节点；点中两节点之间的一段，就能设它为小河、中河、大河、巨川或“自动”。设了宽度的段在段首补泉水变宽，或让多出的水渗入地下变窄；“自动”随汇入的支流自然变化。',
                '<b>修复</b>：只改了手绘河流、没动地形时，“重新预览”会沿用上一次的水系结果；现在河流一改就按新河重算。旧的徒手河照常可用，也能选中后逐段设宽度。'
            ]],
        ['1.6.3.1', '气候校准：温带季风', [
                '<b>以地球为基线</b>：默认的类地选项（类地光照、约地球大小、类地平均气候）现在推出的气候贴近地球——各纬度陆地年均温与冬夏反差按地球校准。以前中纬普遍偏暖 3–4 °C，亚热带气候一路铺到 45°，冷温带（D）只占陆地 7%；现在中纬年均温与地球相差在 1.5 °C 内，冷温带约占两成，与地球相当。其他选项（更亮或更暗的恒星、更大或更小的轴倾角、偏热或偏冷）都从这条基线往两边偏。',
                '<b>温带季风</b>：大陆性会顺着盛行风吹到下风岸，大陆东岸（逆行自转的星球为西岸）冬季干冷、夏季多雨，温带季风气候（Dw，原名“冬干大陆性气候”）在类地星球上约占陆地 7–8%；轴倾角越大、大陆越宽，越容易出现。温带与冷温带改以最冷月 0 °C 分界。',
                '<b>其他校准</b>：热带陆地冬夏反差变小，热带高原不再成片划进亚热带季风；高纬陆地夏季更暖，针叶林带不再整片退成苔原；极地冰原夏季不再回暖。',
                '1.6.3.1 以前的世界与存档仍按原气候规则重放，地图、土壤、人文与历史都不变；想用上新规则，可以“同样设定，换一颗星球”或新建世界。'
            ]],
        ['1.6.3', '河流编辑与土壤', [
                '<b>画河流</b>：编辑地图的「湖泊与水系」里新增“画河流”“截断河流”“删除手绘河”。从源头一路画到海边或湖边，水就顺着笔迹流，源头水量不够时补上泉水（小河 / 中河 / 大河）；从现有河上起笔就是改道，原来的下游随之干涸；截断处河水渗入地下，下游失去这股水。画好后点“预览水系与气候”，应用后存进世界，重新打开、导出世界文件都会按你画的河重新推演。',
                '<b>土壤系统</b>：按成土因素给每块陆地划出 14 种土类——冲积土、黑钙土、火山灰土、棕壤、栗钙土、变性土、红壤、砖红壤、灰化土、泥炭沼泽土、荒漠土、盐碱土、石质薄土与冻土，并估出肥力、酸碱度与土层厚度。河道两旁淤出冲积土，画一条河，两岸的土就跟着变。',
                '<b>土壤分析</b>：地理专题新增「土壤分析」图，图例列出各土类所占陆地面积与肥力，悬停可看土壤、肥力、pH 与土层厚度；导出台也能导出这张图。',
                '<b>土质影响农业</b>：新建的世界里，土壤肥力计入农业潜力，人口、城市与国家的分布随之改变。1.6.3 以前的世界与存档仍按原规则重放，结果不变；想用上土壤规则，可以“同样设定，换一颗星球”或新建世界。'
            ]],
        ['1.6.2', '旧世界存档', [
                '可以从「导入存档」打开 1.5.0、1.5.1、1.5.2 和 1.5.2.1 的 ZIP 世界存档，也支持使用 1.4.3 推演规则的 ZIP 存档。',
                '旧世界按本版规则重新推演，已保存的底图、编辑稿、人物、改名和标记随存档导入。'
            ]],
        ['1.6.1', '上传地图修复', [
                '修复上传高度图或海陆配色图后，地图在绘制湖泊时中断的问题。',
                '实测可恢复 1.5.2.2 和 1.5.2.4 存档中的底图。使用不同推演规则的存档，请用对应版本打开。'
            ]],
        ['1.6.0', '城市与导出', [
                '<b>城市地图</b>：世界地图上的每一座城市都能点开成一张可放大的城图。先按世界地形放大出城址四周的山、河、湖与海岸，再筑城墙、街巷、建筑、港口与城外田野；城市类型有市镇、治所、都城、港城、堡垒与关隘。',
                '<b>城市风格</b>：中轴方城、方格城、依地形城、环形放射城、院落巷城；城堡内城、教堂与集市广场、清真寺与巴扎、广场与神庙；华夏军堡、罗马营堡、游牧汗廷、部落长屋与城邦广场；幻想文化的星辉法城、精灵林城与矮人石阶山城。每个文化库都有「城市规划」设定，可在库工作台里改。',
                '<b>城内标签</b>：侦探墙也能钉进城市地图：纸张、相框、照片、图钉与红线，跟着这座城一起保存。双击城图上任何地名即可改名。',
                '<b>导出地图</b>：新的导出台——高程图（SVG 矢量分层设色）、灰度地形（晕渲底图，或给引擎与建模用的 16 / 8 位高程数据 PNG）、各张专题图（PNG，多张打包成 ZIP）。分辨率按这台机器实测的出图速度给出 1×、2×、4×、8× 与“约五分钟”一档，高于网格时补上放大后的山体细节，不是简单拉伸。',
                '1.5.2.1 至 1.5.2.4 预览版里的城图、水系、海岸与地形修复都已并入本版，详见下方各条。'
            ]],
        ['1.5.2.4', '城图：关塞形制、松散政体、幻想风格与水系', [
                '<b>关塞与堡垒</b>：按真实原型分出形制——华夏军堡（方城、角台马面、瓮城，丁字街 / 十字街 / 一字街三种街制，守备署、营房、校场、关帝庙）、墩堡、罗马式营堡、四边形城堡、方堡（卡斯尔）、土丘外庭堡；平地上的关隘改建关城军堡，不再在平原上拉出弯曲关墙。',
                '<b>松散政体</b>：游牧政权的都城不筑城墙，毡帐按部众围绕汗廷斡耳朵；部落联盟是长屋与圆屋院落，大聚落只围木栅；诸部聚落是茅草圆屋群；城邦以议事厅与市民广场为心。',
                '<b>幻想风格</b>：新增星辉法城（环形放射、靛紫屋顶）、精灵林城（林间圆舍）、矮人石阶山城（石砌方格、平顶连屋），对应的幻想文化库自动采用，也可在城图「布局设定」里手选。',
                '<b>城内改名</b>：双击城图上任何地名（城门、街道、建筑、河流、港口……）或概况里的街名、建筑名即可改名，存进世界存档。同一面城墙有几座门时分称大东门、小东门、东便门。',
                '<b>山多地少的城址</b>：陡岸港城和山城不再生成成空城——城心会挪到最近一片容得下城区的缓地，平地实在不够时房屋顺坡筑在台地上。',
                '<b>水系</b>：大河急弯不再夹出尖嘴，两岸添砂滩；海岸浅水按平滑水深渐变；河口不再被一道浪线横着封住，河水渐渐并入海水；城门外的路改为正对城门过濠。'
            ]],
        ['1.5.2.3', '城市地图：先地形后城市、城防与城外田野', [
                '<b>地形</b>：城图地形按世界地形放大——世界给出城址四周的起伏量级与坡向，城图按同一尺度继续细分（山地成脊、平原缓丘），再用流水侵蚀切出沟谷；山口城市的道路翻过垭口。',
                '<b>河流</b>：先塑河谷、滩地与河床（深槽靠凹岸、凸岸是边滩、宽处有江心洲、旧河道留下牛轭湖），再按沿程水位把低处填成水，河宽随地形变化；河曲由曲率迁移与裁弯取直演化而来，山谷里的河受谷底约束。小溪按汇水面积从坡上汇入。',
                '<b>城市类型</b>：市镇、治所、都城、港城、堡垒、关隘。关城跨路建在垭口，两翼关墙顺山脊爬升；堡垒建在路旁高处。',
                '<b>形制与城防</b>：中轴方城（十字街、鼓楼、衙署、文庙、城隍庙、瓮城、护城河、关厢）、方格城、依地形城、环形放射城、院落巷城；城墙可为方城、顺地形、圆城、棱堡，河流可穿城而过（水门）；城堡或内城占城内高处；工业时代城墙拆为环城大街。',
                '<b>文化库</b>：每个文化库新增「城市规划」设定（形制、城墙、筑城门槛、护城河、朝向、城门、核心建筑、城外街区），各族系有默认值，可在库工作台里改；改完重新打开城市即按新设定生成。城市地图顶栏也可直接切换类型与形制。',
                '<b>城外田野</b>：不再满铺农田。先按坡度、离水高差、离城离村距离与气候定用途：林地、草甸牧场、湿地、菜园果园、梯田与耕地；耕地按“田畈”分区，田垄顺道路或等高线，西方系长条犁田或圈地篱笆、东方系水田方块、中东系灌渠方田；沿路有村落。'
            ]],
        ['1.5.2.2', '历史顺序与专题地图优化', [
                '<b>历史</b>：都城按建城与疆域日期生效。道路和航线依照聚落与通行条件开通。',
                '<b>地图</b>：季节气温与降水统一底图和悬浮取样。流域标明汇入海洋、湖泊或内流洼地，世界总览显示实际湖面比例。',
                '<b>存档</b>：本版使用 1.4.7 推演规则。已有世界请用导出时的版本打开。'
            ]],
        ['1.5.2.1', '地形编辑与季风图修复', [
                '<b>地形编辑</b>中，应用人文修改后重新进入编辑，「按轮廓生成」默认选中「只改我改过的地方」。',
                '<b>季风图</b>恢复风向、冷暖洋流、气压和季节河流的显示开关。'
            ]],
        ['1.5.2', '引擎与构建升级', [
                '<b>地图编辑</b>：地形分析使用新的计算模块，陆块、水域、湖泊和各项统计沿用原有计算规则。',
                '<b>水系推演</b>：溢流搜索使用同一个 WebAssembly 模块，处理湖泊预览和排水网络。',
                '<b>发布</b>：Windows 和 Android 从同一份 TypeScript 与 Rust 源码构建。'
            ]],
        ['1.5.1', '世界编辑和地图导入', [
                '<b>专题图</b>：编辑时可以一键清空当前专题，例如清空所有国家，再重新绘制疆域。',
                '<b>地图导入</b>：上传自己的地图时可以选“仅导入地理”。导入后直接接到空世界完成地理编辑后的步骤，可以自己绘制人文专题。',
                '<b>首都省份</b>：在“省份与城市”中可将选中的省份设为首都省份，该省治所随即成为所属国家的骨架首都。',
                '<b>手机横屏</b>：恢复历史时间轴上的倍率数字，点按数字可切换播放速度。'
            ]],
        ['1.5.0', '黑色工作台、世界编辑器与专题图重摇', [
                '<b>黑色工作台</b>：整套界面换成黑白两色的测绘工作台。首页左边是当前世界的星球与读数，右边是“推演一颗新星球”的三种起点（程序生成、上传世界地图、空世界）、导入存档、继续草稿与“星图”；右侧三条竖轨就是地图、历史、编辑三个工作区，抽屉里依次是专题、工具、搜索和档案；Ctrl+K 搜索地名，也可以隐藏界面只看地图。手机横屏时界面按 2K 画面的比例收在边缘。',
                '<b>世界编辑器</b>：可以从一片汪洋画起，也可以在已有地图上点“编辑”原地修改。编辑步骤收成画布右缘的一条细条：海陆轮廓、地势起伏、湖泊与水系、文明、语言、宗教、国家、省份与城市、陆路与水路、检查、生成历史。“应用地形修改”“应用人文修改”直接写回当前世界；空世界生成时可选“按当前编辑生成”（保留人文留白）或“填充所有细节”。',
                '<b>内湖与山地</b>：手绘内湖按所在盆地的溢流口定湖面，抬升或压低湖盆出口，水位随之变化；“锁定海岸”时可以沿海抬山而不动海岸线；“按轮廓生成”沿已画的大陆轮廓，用世界生成器的地形算法重算山脉、平原和盆地，湖边山坡可以一直延伸到水边。',
                '<b>分区创作</b>：在一个文明的范围里生成语言、国家、城市与道路，再换到另一处接着建设；国名、省名读取当地文明与语言。涂抹、圈地可以只填空白或跨境吞并，也可吞并整省、整国；手绘新省自动设治所；道路页可“补建城市并生成陆路”。',
                '<b>综合地图</b>：地形、水系与植被画在一张手绘地图集风格的图上，山、林、草原、沙漠、城市、驿道与桥都是手绘符号；“人文叠图”可以把国家、省份、文明、宗教等任意一张人文图按不透明度叠上去。',
                '<b>标签（侦探墙）</b>：把纸张、相框、图钉、夹子、胶带与小纸件钉在地图坐标上，画箭头、圈与符号，用线在图钉之间缠绕，双击纸张写字、盖章、贴照片；标签随世界保存与导出。',
                '<b>库工作台</b>：文化库、宗教库、种族库合在一张工作台上：左栏分类，中间一行一个库、行首开关，右栏查看与编辑。',
                '<b>专题图重摇回来了</b>：地图抽屉的“专题”里，每张能重摇的图行尾有一枚骰子，第 2 版起标出版本号；列表末尾的“重摇本图”说明哪些图会一起变化，也可以回到上一版。',
                '<b>编辑过的世界也能重摇</b>：你画过、改过的图（国家疆域、省份、文明、语言、宗教、城市、道路）标一把锁，重摇时原样保留；没编辑过的专题图照常重摇。原地改过地势的世界在你改好的地势上重新推演，地形与河湖不变；“按当前编辑生成”时留白的图，重摇后由推演补上。各环节都退回第 1 版，就回到原来的世界。重摇之后再打开编辑，没编辑过的图层会换成地图上的新版本。',
                '<b>编辑面板统一</b>：每一步的“自动生成”都固定在最上面，里面先“全世界”、再“本文明 / 本国”；省份页的省份与城市两块一起放在顶部，道路、海陆轮廓也一样。图层还空着时自动展开，展开或收起之后按步骤记住。',
                '<b>更流畅</b>：平移、悬停地图时不再每次鼠标移动都触发界面重排，长卡顿明显减少；编辑器里塑形、涂色时，河流预览缓存成一层，不再每帧重画上万段河道；本地服务改为长连接，并按版本缓存脚本与素材，再次打开更快。',
                '<b>包更小</b>：便携包从 93 MB 减到约 45 MB。素材制作用的源文件、没有被引用的图片和运行时里用不到的组件（SSL、数据库、XML 等）不再打包；画面、素材与字体一律原样，没有重新压缩。',
                '<b>存档</b>：推演规则仍是 1.4.6，1.4.x 保存的世界照常打开、逐位重现。世界与草稿保存在本机浏览器里，换个文件夹解压新版不影响。'
            ]],
        ['1.4.6', '湖海同生、河流连通与文化库命名', [
                '<b>历史地图</b>：国名按缩放分级——全图只标疆域最大的若干国家，部落、游牧与附庸往后排；放大一级放出中等国家，再放大才标小国、部落和宗主注记。名字比疆域还宽的先缩字号，仍放不下就等放大后再出现；城市名让开国名。',
                '<b>历史图表</b>：单国卡片的种族、文化、信仰构成改为环形图；国家、制度、军制、思潮、文明、宗教图例改为条形图，直接比较份额。',
                '<b>文化与宗教</b>：文明从邻区向尚无文化的早期农人推进，文明国家治下的编户之民几代内归化，已有主流文化之地的残余人群逐代融入；宗教向原始宗教人群传播更快，主流宗教已立之地的旧俗逐代皈依。“尚无成形信仰”统一改称“原始宗教”。',
                '<b>湖泊</b>：湖泊改为与海洋一起生成——海平面切割时被陆地围住的水域就是湖，和海岸一样经过岬湾与陆架塑造，再按所在盆地的溢出口与水量平衡定湖面：湿润区蓄满并从出口流出成河，干旱区退成咸水湖或盐沼。湖岸按地形等高线求出，不再是圆团与细颈。',
                '<b>湖泊</b>：湿润平原上不连河的一两格“死水点”不再成湖，也不再随机撒小湖（冰蚀湖区、牛轭湖与湿地水塘照旧）；每个外流湖都画出出湖河道。湖名随湖显示：区域级只注大湖。',
                '<b>河流</b>：修复大河穿湖后被并进小支流、缩小地图时断在湖里的问题；修复河道擦过湖岸后下游整段不画的问题；出湖河段与汇入它的支流严丝合缝。',
                '<b>文化库</b>：自定义文化库删掉组合词根后，不再代入内置的通用字（安、宁、川、岚、东西南北……）；名称用尽时只拆本库已有的名称重新组合。城市详图的街道、村镇名同样只取本库，不再借用其他文化库的街名。关隘名的后缀取文化库“要塞”后缀。',
                '<b>存档</b>：1.4.3～1.4.5 保存的世界照常打开，按原规则逐位重现（地形、城市、人物与标记不变）；换种子或改设置后按新规则推演。'
            ]],
        ['1.4.5.3', '历史地图加载修复', [
                '<b>历史地图</b>：优化大型历史军报的加载方式，减少打开历史地图时的数据复制压力。'
            ]],
        ['1.4.5.2', '文化库保存修复', [
                '<b>文化库</b>：修复新建、复制或编辑文化库时，国家后缀字段导致保存失败的问题。'
            ]],
        ['1.4.5.1', '历史地图内新增国力排行版', [
                '<b>综合国力排行</b>：历史地图时间线新增国力排行，可按综合、经济、人口、军力、疆域与文治查看各国排名，并点击国家进入单国视角。'
            ]],
        ['1.4.5', '界面与地图分级', [
                '<b>右栏纸页</b>：城市、省份、国家与人物的详情像卷轴一样从顶栏下自上而下卷开，纸轴随展开的边滚下；纸纹铺满整页，长页下半截不再透出地图，关闭键留在纸面上；国家详情分为人口与族群、兵制与战史、制度与思潮、君统、都城与行省、编年六栏，可开可合，开合状态会记住。',
                '<b>官称随制度</b>：人物的官职、军阶、使节与医官称谓随效力之国的统治文化（华夏、日本、日耳曼、阿拉伯……）与政体（酋邦、游牧、神权、共和、起义军）而定；传道人用所奉宗教的圣职名。',
                '<b>战役命名</b>：战地无城时借附近的山川或城邑方位命名，按战法与规模分出会战、遭遇战、伏击战、夜袭、粮道之战；同名战役依次称“第二次……”，再多则冠以年份。',
                '<b>库页面切换</b>：在文化库、宗教库、种族库之间切换时只保留当前一页，按一次返回就回到首页。',
                '<b>古籍星图界面</b>：墨青顶栏与工具栏、描金细线、米黄纸卡与宋体标题；首页换上星图书房插画，图标与装饰全部为矢量线描。',
                '<b>城市按重要性分级</b>：全图只显示大国都城与大都会，放大后按屏幕面积逐级加入城市、城镇；同一片区域保持最小间距，不再挤成一团。',
                '<b>历史图按视角取舍</b>：国家图显示都城与主要城市；单国视角只显示本国城市与本国相关的事；军制图只留都城、驻军与关塞；省份、文明、宗教等图层只留少数大城；地理名称在历史图中让位给国名。',
                '<b>事件栏简化</b>：近事只留三条，战斗只说结果并按国合并（“某国连战 3 场，得 2 地”），关塞撤守、边地归附不再刷屏；伤亡与过程仍在战事簿。图例默认只列颜色，说明收进“说明”。',
                '<b>附庸国</b>：附庸沿用宗主的色相，与宗主以虚线相隔，不再画斜纹；国名下注明“附庸 · 奉某国为宗主”；图例单列附庸国。',
                '<b>地名不再空缺</b>：部族地带或文明尚未成形处建起的城邑、省份与政权，借这一带日后或邻近的文化起名，不再出现“未命名城邑”；无城可依的古战场借最近城邑的方位称呼。',
                '<b>盟约与联合进军</b>：受同一强邻威胁的国家会结盟，盟国互不攻伐、遇袭相援，出征时接壤的盟国联合进军；国家详情显示盟约与宗藩。',
                '<b>国内道路</b>：同一国的主要城市只能借道他国相通时，在本国境内补修官道；人物在本国奔走、赴任优先走本国领土。',
                '<b>镜头定位</b>：点城市、事件、人物经历时，镜头落在右侧纸页与时间轴之外的可见区域中央，不再漂移。',
                '<b>界面层次</b>：工具栏浮于顶栏之前，地图嵌入图版，纸卡加纸纹与落影；球体与星系界面换成同一风格；向导与详情卡配插画，关塞图标改为城堡。',
                '<b>专题图单独重摇</b>：图层面板每张专题图右上角有骰子，左下角有“重摇本图”。按环节重摇——地形与水系、气候、人文分布、列国历史——上游不变、下游随之重算，可回到上一版；重摇记录写进世界链接与世界文件。'
            ]],
        ['1.4.3.1', '修复说明', [
                '<b>修复国家过多</b>：历史推演会参考所选的现存国家数量目标；国家仍会随战争、建国和分裂发生变化。',
                '<b>人物经历修复</b>：修正宗主国接纳附庸时，人物年表将事件误记为本国称臣的问题。',
                '<b>边疆扩张调整</b>：有居民的相邻边疆可逐步归附具备治理能力的国家，部族文化会继续自然演变。'
            ]],
        ['1.4.3', '更新说明', [
                '<b>自定义上传地图</b>：上传高度图或海陆配色图，生成属于自己的世界；可调整高程与生成程度，并保护指定区域。',
                '<b>军事</b>：加入军制与军事思潮，推演征兵、驻军调防和攻守城；通过战棋、战报和战事簿查看战役经过与伤亡。',
                '<b>人物</b>：在历史城市或省份创建人物，自定义姓名、志向与性情；人物经历随战争、朝代和信仰变化发展，可查看生平与年表。',
                '<b>其他优化与修复</b>：优化创建向导、地图符号、词条和历史时间条；减少安卓地图的无用绘制，新增横屏使用建议；修复无文明地区错误建国的问题。'
            ]],
        ['1.4.2', '更新说明', [
                '性能优化',
                '优化道路生成',
                '优化省界国界',
                '优化湖泊生成',
                '优化历史生成',
                '新增历史地图中的省份信息'
            ]],
        ['1.4.1', '更新说明', [
                '<b>新功能</b>：为 21 项生成选项增加对应的影响提示，并可查看总影响；历史时间线新增制度图层，并可查看国家人口及人口组成。',
                '<b>优化与修复</b>：适配手机界面；修正游牧过多的问题；优化历史推演与思潮产生；修复等高线溢出和飞地问题；调整事件发生年份；附庸国使用同色系；统一历史图与专题图的图标；优化界面及各专题图显示。'
            ]],
        ['1.4.0', '思潮、宗教库与遗迹', [
                '<b>思潮接纳</b>：发展阶段改由 13 条思潮推动。思潮在世界某处兴起、向四周传播，同一文明之内传得快，各类文明接纳快慢不同；接纳了一个阶段的全部思潮才进入下一阶段。历史时间线的“思潮”图层可单看一条思潮的传播。',
                '<b>远洋航海</b>：只有接纳了这条思潮的沿海国家才能殖民新大陆。',
                '<b>思潮与国力</b>：冶铁、火药等军事思潮带来战场优势，官僚、律法等治理思潮让国家更富、更稳、管得更远；落后于时代的国家人心浮动。人口与疆土仍是根本。',
                '<b>宗教库</b>：新增 15 个宗教库（写实化名与架空），设定类型、传播方式、教名、派别、异端、圣地、圣职、象征色与圣徽；宗教会传教、分裂出教派、建立神权国。可在首页或向导里勾选与编辑。',
                '<b>文化库扩展</b>：人名与王朝、君主称谓、政府组织、起义名号、地名后缀、附庸与殖民地称号；政府风格（官僚、封建、部族、商贸、神庙）影响历史推演。每个国家有君主世系与官制变迁。',
                '<b>遗迹地图</b>：人文专题新增遗迹地图，收录圣地、圣山、圣墓、围城、古战场、旧关塞、古城废墟、古都、帝王陵等，均来自推演出的历史；圣城在城市旁以紫色星标出。'
            ]]
    ];
    // ---------- 文化库数据 ----------
    let builtin: any = null;
    function loadBuiltin() {
        if (builtin)
            return Promise.resolve(builtin);
        const sc = (src: string) => new Promise<void>((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res as any; s.onerror = rej as any; document.head.appendChild(s); });
        return (window.CULTURE_LIBRARIES ? Promise.resolve() : sc('core/libraries.js')).then(() => window.CultureExt ? null : sc('core/culture-ext.js')).then(() => builtin = window.CULTURE_LIBRARIES);
    }
    const getCustom = () => { try {
        return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    }
    catch (e) {
        return [];
    } };
    const setCustom = (v: any) => localStorage.setItem(CUSTOM_KEY, JSON.stringify(v));
    const getOvr = () => { try {
        return JSON.parse(localStorage.getItem(OVR_KEY) || '{}');
    }
    catch (e) {
        return {};
    } };
    const setOvr = (v: any) => localStorage.setItem(OVR_KEY, JSON.stringify(v));
    const getSel = () => { try {
        const v = JSON.parse(localStorage.getItem(SEL_KEY) || 'null');
        return Array.isArray(v) ? v : null;
    }
    catch (e) {
        return null;
    } };
    const setSel = (v: any) => localStorage.setItem(SEL_KEY, JSON.stringify(v));
    // 冻结每个所选库的完整定义，避免内置库变化改变既有世界。
    function snapshot() {
        if (!builtin)
            builtin = G.CULTURE_LIBRARIES;
        if (!builtin)
            throw new Error('文化库尚未载入');
        const libs = allLibs(), sel = getSel() || libs.map((l: any) => l.id);
        const custom = libs.filter((l: any) => sel.includes(l.id)).map(({ builtin, edited, ...l }: any) => JSON.parse(JSON.stringify(l)));
        if (!custom.length)
            throw new Error('至少选择一个文化库');
        custom.forEach((l: any) => G.HumanRules.validateLibrary(l, 'culture'));
        return { ids: [], custom };
    }
    function selectedCount() { const sel = getSel(); return sel ? sel.length : (builtin ? builtin.length : 32); }
    // ---------- 首页 ----------
    let hooks: any = null, job: any = null;
    function init(h: any) { hooks = h; bind(); }
    function show() { $('home').hidden = false; renderHome(); }
    function hide() { $('home').hidden = true; }
    function setJob(j: any) { job = j; if (!$('home').hidden)
        renderJob(); }
    function renderJob() {
        const box = $('homeJobs');
        $('homeJobSec').hidden = !job || !!job.done;
        if (!job || job.done) {
            box.innerHTML = '<p class="home-empty">当前没有正在推演的世界。点击右上角“创建世界”，回答 25 个问题开始推演。</p>';
            $('homeJobCount').textContent = '0 项任务';
            return;
        }
        $('homeJobCount').textContent = '1 项任务';
        box.innerHTML = `<div class="wcard"><div class="wthumb">${job.thumb ? `<img src="${job.thumb}" alt="">` : '<div class="wthumb-ph"><i></i></div>'}</div><div class="wcap">地形与水系</div>
      <div class="wbody"><span class="badge run">${job.done ? '已完成' : '正在推演'}</span><h4>${esc(job.name || '新世界')} <code>${job.seed}</code></h4>
      <p class="wmeta">${esc(job.stage || '')} · ${Math.round((job.f || 0) * 100)}%</p><div class="bar"><i style="width:${Math.round((job.f || 0) * 100)}%"></i></div>
      ${job.done ? '<button class="wlink" data-home="current">打开世界地图 ↗</button>' : ''}</div></div>`;
    }
    function renderHome() {
        renderJob();
        $('homeDrafts').hidden = !G.Studio?.hasDrafts;
        const list = hooks.loadSaved();
        $('homeCount').textContent = `${list.length} 个世界`;
        $('homeSaved').classList.toggle('is-empty', !list.length);
        $('home').classList.toggle('is-empty', !list.length);
        $('homeLibCount').textContent = `已选 ${selectedCount()} 个文化库`;
        if ($('homeSpeciesCount') && G.SpeciesLib)
            $('homeSpeciesCount').textContent = `已选 ${G.SpeciesLib.selectedCount()} 个种族`;
        if ($('homeRelCount') && G.RelLib) {
            $('homeRelCount').textContent = `已选 ${G.RelLib.selectedCount()} 个宗教库`;
            G.RelLib.load().then(() => { $('homeRelCount').textContent = `已选 ${G.RelLib.selectedCount()} 个宗教库`; });
        }
        $('homeSaved').innerHTML = list.length ? list.map((w: any, i: number) => `<div class="wcard"><div class="wthumb">${w.thumb ? `<img src="${w.thumb}" alt="">` : '<div class="wthumb-ph"></div>'}</div><div class="wcap">地形与水系</div>
      <div class="wbody"><span class="badge">${w.builtin ? (w.updated ? '个人地球 · 已保存' : '地球 · 待推演') : hooks.currentRecord(w) ? (w.engineVersion !== G.Config.VERSION ? '已保存 · 1.4.5 规则' : '已保存') : '旧规则 · 请用原版本打开'}</span><h4><span data-wname="${i}" title="双击改名">${esc(w.name)}</span> <code>${w.state.seed}</code></h4>
      <p class="wmeta">${w.ms ? '用时 ' + (w.ms / 1000).toFixed(1) + ' 秒 · ' : ''}${!w.updated ? '' : new Date(w.updated).toLocaleString('zh-CN', { hour12: false })}${w.summary ? '<br>' + esc(w.summary) : ''}</p>
      <p class="wfile" data-fileinfo="${esc(w.key)}" hidden>世界文件：<b></b></p>
      <button class="wlink" data-open="${i}">打开世界地图 ↗</button></div>
      <div class="wfoot"><button data-settings="${i}">查看生成设置</button><button data-export="${i}">${w.builtin ? "导出地球存档" : "保存到文件"}</button>${w.builtin ? '' : `<button class="danger" data-delete="${i}">删除世界</button>`}</div></div>`).join('')
            : `<div class="home-empty-card"><span class="hec-ico">${G.UIIcons ? G.UIIcons.logo : ''}</span><h3>还没有保存的世界</h3><p>推演完成后会自动保存在这里；<br>也可以导入之前导出的世界文件。</p><button class="btn primary hec-go" data-home-create="1">＋ 创建你的第一个世界</button><button class="link hec-imp" data-home-import="1"><svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>导入世界文件 · ${list.length} 个世界</button></div>`;
        if (hooks.fileInfo)
            $('homeSaved').querySelectorAll('[data-fileinfo]').forEach(async (el: any) => { const n = await hooks.fileInfo(el.dataset.fileinfo); el.hidden = !n; if (n)
                el.querySelector('b').textContent = n; });
    }
    function settingsHtml(st: any) {
        const Q = G.Config.Q, cu = st.custom || {};
        const rows = Q.map((q: any, i: number) => {
            const o = G.Config.optOf(q, st.a[q.id]) || q.o[0];
            const c = cu[q.id] && cu[q.id].on ? ' · 自定义：' + Object.entries(cu[q.id].v || {}).map(([k, v]) => { const f = (G.Config.CUSTOM[q.id] || []).find((x: any) => x.key === k); return (f ? f.label : k) + ' ' + v; }).join('，') : '';
            return `<tr><td>${i + 1}</td><td>${q.t}</td><td><b>${'ABCDE'[Math.max(0, q.o.indexOf(o), (q.legacy || []).indexOf(o))]}</b> ${o[1]}${o[2] ? ' · ' + o[2] : ''}${c}</td></tr>`;
        }).join('');
        const libs = st.libs ? (st.libs.ids === null ? '全部内置文化库' : `${(st.libs.ids || []).length + (st.libs.custom || []).length} 个库`) : '全部内置文化库';
        const magic = st.magic ? G.MagicSettings.summary(st).map((r: any) => `<tr><td>${r.n}</td><td>${esc(r.t)}</td><td>${esc(r.b)} · ${esc(r.s)}</td></tr>`).join('') : '';
        return `<table class="settings">${rows}${magic}<tr><td>⚙</td><td>种子 / 网格</td><td>${st.seed} · ${((g: any) => g.W + '×' + g.H)(G.Config.gridOf(st))}（由星球大小决定）</td></tr><tr><td>📚</td><td>文化库</td><td>${libs}</td></tr><tr><td>✦</td><td>宗教库</td><td>${st.rlibs ? (st.rlibs.ids === null ? '全部内置宗教库' : `${(st.rlibs.ids || []).length + (st.rlibs.custom || []).length} 个库`) : '全部内置宗教库'}</td></tr><tr><td>◉</td><td>种族库</td><td>${st.slibs ? (st.slibs.libraries || []).length + ' 个种族' : '默认种族'}</td></tr></table>`;
    }
    function modal(title: string, body: string, foot = '') { $('libModalBody').innerHTML = `<header class="lm-head"><h3>${title}</h3><button class="x" data-lm-close><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="lm-body">${body}</div>${foot ? `<footer class="lm-foot">${foot}</footer>` : ''}`; $('libModal').hidden = false; }
    function closeModal() { $('libModal').hidden = true; }
    // ---------- 文化库页面 ----------
    let libCat = 'all';
    // 三个库页面互为切换：同一时间只开一页，返回一次就回到打开它的地方（首页或向导）
    const LIB_PAGES = { libPage: 'homeLib', relPage: 'homeRel', speciesPage: 'homeSpecies' };
    function libNav(active: string | null) { for (const [pg, btn] of Object.entries(LIB_PAGES)) {
        if (pg !== active && $(pg))
            $(pg).hidden = true;
        if ($(btn))
            $(btn).classList.toggle('on', pg === active);
    } }
    G.LibNav = libNav;
    async function showLibrary() {
        libNav('libPage');
        $('libPage').hidden = false;
        $('libGrid').innerHTML = '<p class="home-empty">正在载入文化库…</p>';
        await loadBuiltin();
        renderLibrary();
    }
    function allLibs(): any[] { const ovr = getOvr(); return builtin.map((l: any) => ovr[l.id] ? { ...ovr[l.id], builtin: true, edited: true } : { ...l, builtin: true }).concat(getCustom().map((l: any) => ({ ...l, builtin: false }))); }
    function renderLibrary() {
        const libs = allLibs(), sel = getSel() || libs.map((l: any) => l.id);
        $('libTabs').innerHTML = [['all', '全部']].concat(CATS.map(c => [c[0], c[1]])).map(([k, n]) => `<button class="${libCat === k ? 'on' : ''}" data-cat="${k}">${n} <small>${k === 'all' ? libs.length : libs.filter(l => l.cat === k).length}</small></button>`).join('');
        $('libSummary').textContent = `已选 ${sel.length} / ${libs.length} 个文化库 · 生成时按文明的生计大类（农耕、游牧、海洋、山地、部族、新大陆）匹配所选库，至少选择一个库。`;
        const shown = libs.filter((l: any) => libCat === 'all' || l.cat === libCat);
        $('libGrid').innerHTML = shown.map((l: any) => {
            const on = sel.includes(l.id), n = l.n || {};
            const total = KEYS.reduce((s, [k]) => s + (n[k] || []).length, 0);
            return `<div class="lcard${on ? ' on' : ''}"><label class="lcheck"><input type="checkbox" data-sel="${esc(l.id)}" ${on ? 'checked' : ''}><span></span></label>
        <div class="lmain"><b>${esc(l.label)}</b><small>${esc(CAT_LABEL[l.cat] || l.cat)} · ${l.builtin ? (MODE_LABEL[l.mode] || '内置') + (l.edited ? ' · 已修改' : '') : '自定义'} · ${total} 个名称</small>
        <p>${esc(((n.states || []).slice(0, 4).concat((n.cities || []).slice(0, 4))).join('、'))}…</p>
        ${G.TraitEditor.chips('culture', l.traits, 4)}
        <div class="lact"><button data-view="${esc(l.id)}">查看</button><button data-edit="${esc(l.id)}">编辑</button><button data-copy="${esc(l.id)}">复制为自定义</button>${l.builtin ? (l.edited ? `<button data-reset="${esc(l.id)}">恢复默认</button>` : '') : `<button class="danger" data-del="${esc(l.id)}">删除</button>`}</div></div></div>`;
        }).join('');
    }
    function viewLib(l: any) { modal(esc(l.label), viewHtml(l)); }
    function viewHtml(l: any) {
        const n = l.n || {}, t = l.t || {};
        return (`<p class="lm-note">${CAT_LABEL[l.cat] || ''} · ${l.builtin ? MODE_LABEL[l.mode] || '' : '自定义'}库。名称用尽后按本库的组合词根生成新名称；没填组合词根时，拆分本库已有的名称重新组合，不借用其他文化的字词。</p>`
            + G.TraitEditor.view('culture', l.traits)
            + KEYS.map(([k, lab]) => `<h5>${lab} <small>${(n[k] || []).length}</small></h5><p class="names">${esc((n[k] || []).join('、')) || '—'}</p>`).join('')
            + `<h5>国家后缀</h5><p class="names">${TITLE_KEYS.map(([k, lab]) => `${lab}：${esc(((t[k] && t[k].length ? t[k] : LOOSE_KEYS.has(k) && window.CultureExt ? window.CultureExt.looseTitles(l, k) : t[k]) || []).join('、'))}`).join('<br>')}</p>`
            + (() => { const x = xOf(l); if (!x)
                return ''; return XFIELDS().map(([g, fs]: any) => `<h5>${g}</h5><p class="names">${fs.map(([path, lab, ty, opts]: any) => { let v = getP(x, path); if (ty === 'sel') {
                const o = (opts || []).find((o: any) => o[0] === v);
                v = o ? o[1] : v;
            } return `${lab}：${esc(Array.isArray(v) ? v.join('、') : v || '—')}`; }).join('<br>')}</p>`).join(''); })()
            + (l.c ? `<h5>组合词根</h5><p class="names">前缀：${esc((l.c.prefixes || []).join(' '))}<br>词根：${esc((l.c.roots || []).join(' '))}<br>后缀：${esc((l.c.suffixes || []).join(' '))}</p>` : ''));
    }
    function editLib(l: any, isNew: boolean) {
        const n = l.n || {}, t = l.t || {}, c = l.c || { roots: [], prefixes: [], suffixes: [] };
        modal(isNew ? '新建自定义文化库' : (l.builtin ? '编辑内置库：' : '编辑：') + esc(l.label), `<div class="lform">
      <label>名称<input id="le-label" value="${esc(l.label || '我的文化库')}"></label>
      <label>生计大类<select id="le-cat">${CATS.map(cc => `<option value="${cc[0]}" ${l.cat === cc[0] ? 'selected' : ''}>${cc[1]}</option>`).join('')}</select></label>
      ${G.TraitEditor.editor('culture', l.traits)}
      ${KEYS.map(([k, lab]) => `<label>${lab}（用顿号、逗号或换行分隔）<textarea data-k="${k}" rows="2">${esc((n[k] || []).join('、'))}</textarea></label>`).join('')}
      ${TITLE_KEYS.map(([k, lab]) => `<label>${lab}${/各部$/.test(lab) ? '称谓' : '后缀'}<input data-t="${k}" value="${esc((t[k] || []).join('、'))}"${TITLE_PH[k] ? ` placeholder="${esc(TITLE_PH[k])}"` : ''}></label>`).join('')}
      ${(() => { const x = xOf(l); if (!x)
            return ''; return `<details class="lx"><summary>更多设定：人名与世系、君主称谓、政府组织、起义名号、地名后缀、附加称号、城市规划</summary><div class="lx-body">` + XFIELDS().map(([g, fs]: any) => `<h5>${g}</h5>` + fs.map(([path, lab, ty, opts]: any) => { const v = getP(x, path); return ty === 'sel' ? `<label>${lab}<select data-x="${path}">${opts.map((o: any) => `<option value="${o[0]}" ${o[0] === v ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>` : ty === 'list' ? `<label>${lab}<textarea data-x="${path}" data-xl="1" rows="2">${esc((v || []).join('、'))}</textarea></label>` : `<label>${lab}<input data-x="${path}" value="${esc(v || '')}"></label>`; }).join('')).join('') + '</div></details>'; })()}
      <p class="lm-note" style="grid-column:1/-1;margin:6px 0 0">组合词根用于库里的名称用完之后拼新名；三项都可留空——留空时只把本库已有的名称拆开重组，不会借用其他文化的字词。</p>
      <label>组合前缀<input data-c="prefixes" value="${esc(c.prefixes.join('、'))}" placeholder="留空：不加前缀"></label><label>组合词根<input data-c="roots" value="${esc(c.roots.join('、'))}" placeholder="留空：拆本库名称的前半"></label><label>组合后缀<input data-c="suffixes" value="${esc(c.suffixes.join('、'))}" placeholder="留空：拆本库名称的后半"></label></div>`, `<button class="btn ghost" data-lm-close>取消</button><button class="btn primary" id="le-save">保存</button>`);
        G.TraitEditor.fitForm($('libModalBody'));
        $('le-save').onclick = () => {
            const split = (v: string) => v.split(/[、,，\n\s]+/).map((x: string) => x.trim()).filter(Boolean);
            const lib: any = { id: l.id && !isNew ? l.id : 'custom-' + Date.now().toString(36), label: $('le-label').value.trim() || '我的文化库', cat: $('le-cat').value, mode: l.builtin && !isNew ? l.mode : 'custom', style: l.style, religion: l.religion, n: {}, t: {}, c: {} };
            document.querySelectorAll('#libModalBody [data-k]').forEach((el: any) => lib.n[el.dataset.k] = split(el.value));
            document.querySelectorAll('#libModalBody [data-t]').forEach((el: any) => lib.t[el.dataset.t] = split(el.value));
            document.querySelectorAll('#libModalBody [data-c]').forEach((el: any) => lib.c[el.dataset.c] = split(el.value));
            try {
                lib.traits = G.TraitEditor.read($('libModalBody'));
                const xs = document.querySelectorAll('#libModalBody [data-x]');
                if (xs.length) {
                    lib.x = {};
                    xs.forEach((el: any) => {
                        const path = el.dataset.x, value = el.value.trim();
                        // 城门数与自动、多门共用字符串枚举，筑城人口则参与数值比较。
                        const v = path === 'city.wallFrom' && /^\d+$/.test(value) ? Number(value) : value;
                        setP(lib.x, path, el.dataset.xl ? split(value) : v);
                    });
                }
                G.HumanRules.validateLibrary(lib, 'culture');
            }
            catch (err: any) {
                alert('文化库设置无效：' + err.message);
                return;
            }
            if (l.builtin && !isNew) {
                const o = getOvr();
                o[lib.id] = lib;
                setOvr(o);
                closeModal();
                renderLibrary();
                return;
            }
            const custom = getCustom().filter((x: any) => x.id !== lib.id);
            custom.push(lib);
            setCustom(custom);
            const sel = getSel() || allLibs().map((x: any) => x.id);
            if (!sel.includes(lib.id))
                sel.push(lib.id);
            setSel(sel);
            closeModal();
            renderLibrary();
        };
    }
    // ---------- 事件 ----------
    function bind() {
        $('homeCreate').onclick = () => hooks.createWorld();
        $('homeDrafts').onclick = () => G.Studio.startDialog(true);
        $('homeLib').onclick = () => showLibrary();
        if ($('homeSpecies'))
            $('homeSpecies').onclick = () => G.SpeciesLib && G.SpeciesLib.show();
        if ($('homeRel'))
            $('homeRel').onclick = () => G.RelLib && G.RelLib.show();
        if ($('homeNotes'))
            $('homeNotes').onclick = (e: any) => {
                e.preventDefault();
                const note = ([v, title, items]: any) => `<h5>${v} · ${title}</h5><ul class="notes">${items.map((x: any) => `<li>${x}</li>`).join('')}</ul>`;
                modal('更新说明', note(NOTES[0]) + (NOTES.length > 1 ? `<details class="notes-old"><summary>${NOTES[1][0]} 及更早版本（${NOTES.slice(1).reduce((n, x) => n + x[2].length, 0)} 条）</summary>${NOTES.slice(1).map(note).join('')}</details>` : ''), `<button class="btn primary" data-lm-close>知道了</button>`);
            };
        $('homeImport').onclick = () => hooks.pickImport ? hooks.pickImport() : $('importFile').click();
        $('homeSaved').addEventListener('click', (e: any) => {
            const b = e.target.closest('button');
            if (!b)
                return;
            if (b.dataset.homeCreate) {
                hooks.createWorld();
                return;
            }
            if (b.dataset.homeImport) {
                hooks.pickImport();
                return;
            }
            const list = hooks.loadSaved();
            const i = +(b.dataset.open ?? b.dataset.settings ?? b.dataset.export ?? b.dataset.delete), w = list[i];
            if (!w)
                return;
            if (b.dataset.open !== undefined && hooks.openWorld(w))
                hide();
            if (b.dataset.settings !== undefined && hooks.checkWorld(w)) {
                if (w.builtin) {
                    const state = JSON.parse(JSON.stringify(w.state));
                    modal('地球生成设置', '<p>板块、地形地貌、河流和湖泊沿用实测底图。修改以下设置可重新推演个人地球。</p><div id="earthQuestions" class="wiz"></div>',
                        '<button class="btn ghost" data-lm-close>关闭</button><button class="btn ghost" id="earthReseed">换种子推演</button><button class="btn primary" id="earthApplySettings">应用设置并推演</button>');
                    G.Wizard.editEarth($('earthQuestions'), state);
                    const apply = (changeSeed: boolean) => {
                        if (changeSeed) state.seed = G.BuiltinEarth.newSeed();
                        closeModal(); hide(); hooks.rebuildEarth(w, state);
                    };
                    $('earthReseed').onclick = () => apply(true);
                    $('earthApplySettings').onclick = () => apply(false);
                } else {
                modal('生成设置 · ' + esc(w.name), settingsHtml(w.state), `<button class="btn ghost" data-lm-close>关闭</button><button class="btn primary" data-recreate="${i}">${w.builtin ? '保留地球底图，换种子推演' : '用此设置换种子再推演'}</button>`);
                }
            }
            if (b.dataset.export !== undefined)
                hooks.exportWorld(w);
            if (!w.builtin && b.dataset.delete !== undefined && confirm(`删除「${w.name}」？该世界的标记与改名也会一起删除。`)) {
                hooks.deleteWorld(w);
                renderHome();
            }
        });
        $('homeSaved').addEventListener('dblclick', async (e: any) => { const el = e.target.closest('[data-wname]'); if (!el)
            return; const list = hooks.loadSaved(), w = list[+el.dataset.wname]; const n = prompt('世界名称', w.name); if (n?.trim()) {
            await hooks.renameWorld(w, n.trim());
            renderHome();
        } });
        $('homeJobs').addEventListener('click', (e: any) => { if (e.target.closest('[data-home=current]'))
            hide(); });
        $('libBack').onclick = () => { libNav(null); if (!$('home').hidden)
            renderHome(); };
        $('libTabs').addEventListener('click', (e: any) => { const b = e.target.closest('[data-cat]'); if (b) {
            libCat = b.dataset.cat;
            renderLibrary();
        } });
        $('libGrid').addEventListener('change', (e: any) => { const c = e.target.closest('[data-sel]'); if (!c)
            return; const libs = allLibs(); let sel = getSel() || libs.map((l: any) => l.id); if (c.checked) {
            if (!sel.includes(c.dataset.sel))
                sel.push(c.dataset.sel);
        }
        else {
            if (sel.length <= 1) {
                c.checked = true;
                alert('至少选择一个文化库才能生成世界');
                return;
            }
            sel = sel.filter((x: any) => x !== c.dataset.sel);
        } setSel(sel); renderLibrary(); });
        $('libGrid').addEventListener('click', (e: any) => {
            const b = e.target.closest('button');
            if (!b)
                return;
            const libs = allLibs();
            const find = (id: string) => libs.find((l: any) => l.id === id);
            if (b.dataset.view)
                viewLib(find(b.dataset.view));
            if (b.dataset.copy) {
                const src = find(b.dataset.copy);
                editLib({ ...JSON.parse(JSON.stringify(src)), id: null, label: src.label.replace(/（.*?）$/, '') + '（副本）' }, true);
            }
            if (b.dataset.edit)
                editLib(find(b.dataset.edit), false);
            if (b.dataset.reset && confirm('恢复这个内置文化库的默认名单？你的修改会被删除；已推演的世界不受影响。')) {
                const o = getOvr();
                delete o[b.dataset.reset];
                setOvr(o);
                renderLibrary();
            }
            if (b.dataset.del && confirm('删除这个自定义文化库？已推演的世界不受影响（保存时已冻结文化快照）。')) {
                setCustom(getCustom().filter((l: any) => l.id !== b.dataset.del));
                const sel = (getSel() || []).filter((x: any) => x !== b.dataset.del);
                setSel(sel.length ? sel : libs.filter((l: any) => l.builtin).map((l: any) => l.id));
                renderLibrary();
            }
        });
        $('libAll').onclick = () => { setSel(allLibs().map((l: any) => l.id)); renderLibrary(); };
        $('libNew').onclick = () => editLib({ cat: 'agrarian', n: {}, t: { monarchy: ['王国'], empire: ['帝国'], republic: ['共和国'], cityRepublic: ['城邦共和国'], nomadic: ['部族邦联'], tribal: ['部落联盟'], primitive: ['诸部'], chiefdom: ['酋邦'], league: ['联盟'], jimi: ['羁縻州', '土司'], nomad: ['部', '旗', '盟'], tribe: ['部落', '寨'], clan: ['氏族'] }, c: { roots: [], prefixes: [], suffixes: [] } }, true);
        $('libExport').onclick = () => { const sel = getSel() || allLibs().map((l: any) => l.id); const data = { schema: 'planet-culture-libraries-v1', libraries: allLibs().filter((l: any) => sel.includes(l.id)).map(({ builtin: b, ...l }: any) => l) }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = '文化库.json'; a.click(); };
        $('libImport').onclick = () => $('libFile').click();
        $('libFile').onchange = async (e: any) => {
            const f = e.target.files[0];
            e.target.value = '';
            if (!f)
                return;
            try {
                const d = JSON.parse(await f.text()), arr = d.libraries || d;
                if (!Array.isArray(arr) || !arr.length || arr.some((l: any) => !l || !l.n || !l.id))
                    throw new Error('文件里没有有效文化库');
                const seen = new Set(allLibs().map(l => l.id));
                for (const l of arr) {
                    if (seen.has(l.id))
                        throw new Error('库 ID 已存在：' + l.id + '；已存在的库不会被覆盖。可复制为自定义库或使用其他 ID。');
                    seen.add(l.id);
                    G.HumanRules.validateLibrary(l, 'culture');
                }
                const custom = getCustom(), sel = getSel() || allLibs().map((l: any) => l.id);
                for (const { builtin, edited, ...l } of arr) {
                    custom.push(l);
                    sel.push(l.id);
                }
                setCustom(custom);
                setSel(sel);
                renderLibrary();
            }
            catch (err: any) {
                alert('导入失败：' + err.message);
            }
        };
        $('libModal').addEventListener('click', (e: any) => { if (e.target.closest('[data-lm-close]') || e.target === $('libModal'))
            closeModal(); const r = e.target.closest('[data-recreate]'); if (r) {
            const w = hooks.loadSaved()[+r.dataset.recreate];
            if (hooks.recreate(w)) {
                closeModal();
                hide();
            }
        } });
    }
    // 库工作台读写接口：列表、启用、详情与各项操作（界面在 library-desk.js）
    const deskApi = {
        kind: 'culture', title: '文化库', unit: '个文化库',
        note: '推演时按文明的生计大类（农耕、游牧、海洋、山地、部族、新大陆）匹配已启用的库；至少启用一个。',
        load: () => loadBuiltin(),
        list: () => allLibs(),
        enabled: () => getSel() || allLibs().map((l: any) => l.id),
        setEnabled(id: string, on: boolean) { const libs = allLibs(); let sel = getSel() || libs.map((l: any) => l.id); if (on) {
            if (!sel.includes(id))
                sel.push(id);
        }
        else {
            if (sel.length <= 1 && sel.includes(id))
                return '至少启用一个文化库才能生成世界。';
            sel = sel.filter((x: any) => x !== id);
        } setSel(sel); return ''; },
        enableAll() { setSel(allLibs().map((l: any) => l.id)); },
        filters: () => CATS.map(c => [c[0], c[1]]),
        filterOf: (l: any) => l.cat,
        row(l: any) { const n = l.n || {}; return { tag: CAT_LABEL[l.cat] || l.cat || '—', origin: l.builtin ? (MODE_LABEL[l.mode] || '内置') + (l.edited ? ' · 已改' : '') : '自定义', size: KEYS.reduce((s, [k]) => s + (n[k] || []).length, 0) + ' 名', sample: (n.states || []).slice(0, 3).concat((n.cities || []).slice(0, 3)).join('、') }; },
        meta: (l: any) => `${CAT_LABEL[l.cat] || ''} · ${l.builtin ? (MODE_LABEL[l.mode] || '内置') + (l.edited ? ' · 已修改' : '') : '自定义'}`,
        detail: (l: any) => viewHtml(l),
        edit: (l: any) => editLib(l, false),
        copy: (l: any) => editLib({ ...JSON.parse(JSON.stringify(l)), id: null, label: l.label.replace(/（.*?）$/, '') + '（副本）' }, true),
        create: () => $('libNew').onclick(null),
        canReset: (l: any) => l.builtin && l.edited,
        reset(l: any) { if (!confirm('恢复这个内置文化库的默认名单？你的修改会被删除；已推演的世界不受影响。'))
            return false; const o = getOvr(); delete o[l.id]; setOvr(o); return true; },
        canDelete: (l: any) => !l.builtin,
        remove(l: any) { if (!confirm('删除这个自定义文化库？已推演的世界不受影响（保存时已冻结文化快照）。'))
            return false; const libs = allLibs(); setCustom(getCustom().filter((x: any) => x.id !== l.id)); const sel = (getSel() || []).filter((x: any) => x !== l.id); setSel(sel.length ? sel : libs.filter((x: any) => x.builtin).map((x: any) => x.id)); return true; },
        importFile: () => $('libFile').click(),
        exportEnabled: () => $('libExport').onclick(null),
    };
    G.Home = { init, show, hide, setJob, renderHome, showLibrary, snapshot, selectedCount, loadBuiltin, settingsHtml, desk: deskApi };
})(window);
