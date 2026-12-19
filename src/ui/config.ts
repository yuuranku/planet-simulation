/* 21 道推演题与参数映射（另有 3 题见 military-settings.js） */
(function (G: any) {
    'use strict';
    const POLE = [['land', '有大陆', '极地被陆地覆盖'], ['ocean', '以海洋为主', '极点处为开阔海洋'], ['random', '随机', '由推演决定'], ['separate', '单独大陆', '与宜居大陆隔海']];
    const Q = [
        { id: 'north', t: '北极是否有大陆', o: POLE, d: 'ocean' },
        { id: 'south', t: '南极是否有大陆', o: POLE, d: 'separate' },
        { id: 'star', t: '恒星与光照', o: [['1260', '暖橙恒星、柔和光照', '1260 W/m²'], ['1361', '黄色恒星、类地光照', '1361 W/m²'], ['1460', '偏亮恒星、较强光照', '1460 W/m²']], d: '1361' },
        { id: 'radius', t: '星球大小', o: [['5200', '较小类地星球', '半径 5200 公里'], ['6400', '约地球大小', '半径 6400 公里'], ['8000', '较大类地星球', '半径 8000 公里'], ['6371', '地球平均半径', '6371 公里']], d: '6371' },
        { id: 'day', t: '一天多长', o: [['20', '20 小时', '环流带更窄'], ['26', '26 小时', '环流带略宽'], ['32', '32 小时', '哈德来环流更宽'], ['24', '24 小时', '地球平均太阳日']], d: '24' },
        { id: 'spin', t: '自转方向', o: [['pro', '顺行', '盛行西风带'], ['retro', '逆行', '风带与洋流反向'], ['random', '随机', '由推演决定']], d: 'pro' },
        { id: 'orbit', t: '公转与季节', o: [['A', '一年 360 日', '轴倾角 12°'], ['B', '一年 320 日', '轴倾角 18°'], ['C', '一年 420 日', '轴倾角 28°'], ['earth', '一年 365.242 日', '类地四季 · 轴倾角 23.44°']], d: 'earth' },
        { id: 'moons', t: '卫星与星环', o: [['one', '一颗主要卫星', '潮差大 · 河口多三角湾与潮滩'], ['many', '多颗小卫星', '潮差中等'], ['none', '无卫星', '几乎无潮汐 · 河口三角洲发育'], ['ring', '仅主星环', '无卫星 · 星环投影降温']], d: 'one' },
        { id: 'plates', t: '板块与构造', o: [['8', '8 块', '偏稳定'], ['14', '14 块主要板块', '类地简化构造 · 中等活动'], ['20', '20 块', '活动较强'], ['earth', '类地板块体系', '随机世界按主要板块简化，地球档采用实测构造']], d: 'earth' },
        { id: 'land', t: '陆地占比', o: [['0.25', '25%', '海洋世界'], ['0.35', '35%', '大陆稍多'], ['0.45', '45%', '大陆世界'], ['0.29', '29%', '类地海陆比例']], d: '0.29' },
        { id: 'structure', t: '大陆总体结构', o: [['A', '偏聚合', '3–5 个大陆核心'], ['B', '相对分散', '6–8 个大陆核心'], ['C', '裂解附属陆块丰富', '9–12 个核心']], d: 'B' },
        { id: 'coast', t: '海岸与岛屿倾向', o: [['A', '完整陆缘', '岛链适量'], ['B', '海湾半岛与岛弧均衡', '介于两者之间'], ['C', '破碎陆缘', '丰富岛链和群岛']], d: 'B' },
        { id: 'interior', t: '内陆地形倾向', o: [['A', '低地较广', '平原与缓丘'], ['B', '山系、高原与盆地多样', '起伏丰富'], ['C', '山地较多', '崎岖多山']], d: 'B' },
        { id: 'era', t: '人口承载基线', o: [['A', '较低基线', '参考 1 亿–1.6 亿'], ['B', '中等基线', '参考 2.5 亿–4 亿'], ['C', '较高基线', '参考 6.5 亿–9.5 亿']], d: 'B', extra: 'pop' }, // 文明时代由 age 设定，最终人口由历史推演决定
        { id: 'culture', t: '文化与宗教复杂度', o: [['A', '8 个文化圈', '12 种语言 · 6 个宗教'], ['B', '14 个文化圈', '24 种语言 · 10 个宗教'], ['C', '20 个文化圈', '36 种语言 · 16 个宗教']], d: 'B' },
        // 国家数量按类地星球估算：有国家治理的陆地约 1.4 亿 km²。旧下限 45 国时中位国家直径约 1600 km、最大帝国超过 4000 km，偏大；
        { id: 'politics', t: '政治格局（国家数量）', o: [['S', '约 120 国', '少数大国 · 含游牧与部落政体'], ['M', '约 210 国', '列国并立 · 含游牧与部落政体'], ['L', '约 320 国', '列国林立 · 含游牧与部落政体']], d: 'M' },
        { id: 'climate', t: '气候调节——冷热与水汽', o: [['A', '类地平均', '参考温偏 ±0 °C · 水汽 1.0×'], ['B', '偏热偏湿润', '+3 °C · 1.1×'], ['C', '更热更湿润', '+6 °C · 1.2×'], ['D', '偏冷偏干燥', '−3 °C · 0.9×'], ['E', '很冷很干燥', '−6 °C · 0.8×']], d: 'A', extra: 'climate' },
        { id: 'newWorld', t: '是否有新大陆', o: [['yes', '有新大陆', '远隔大洋、晚接触的陆块'], ['no', '没有新大陆', '所有大陆同属旧世界'], ['random', '随机', '由推演决定']], d: 'yes' },
        { id: 'lakes', t: '湖泊与内陆水体', o: [['A', '湖泊稀少', '洼地较少蓄水'], ['B', '类地', '按盆地容量与当地水量蓄水'], ['C', '湖泊众多', '能蓄水的洼地更易成湖']], d: 'B' },
        { id: 'age', t: '文明时代（现在是文明纪元第几年）', o: [['classical', '古典时代', '约第 2700–3500 年 · 古典近海桨帆船 · 相当于公元前 300 – 公元 500 年'], ['medieval', '中世纪', '约第 3500–4450 年 · 区域商帆船 · 相当于公元 500 – 1450 年'], ['preind', '前工业时代', '约第 4450–4760 年 · 远洋盖伦帆船 · 相当于公元 1450 – 1760 年'], ['industrial', '早期工业时代', '约第 4780–4840 年 · 蒸汽远洋轮与铁路 · 相当于公元 1780 – 1840 年']], d: 'preind' },
        // 第 21 题：国家总数中游牧汗国、部落联盟等松散政体所占比例。
        { id: 'nomad', t: '游牧与部落政体占比', o: [['A', '约 35%', '游牧广布 · 草原与边疆多汗国、部落联盟'], ['B', '约 25%', '定居与游牧并存'], ['C', '约 15%', '定居国家为主 · 游牧部落退居边缘']], d: 'B' }
    ];
    // 选项影响提示：每个选项右侧灰色小标记，悬浮可见。行格式 [类别, 方向, 说明]，方向 '+' 变多/变强、'-' 变少/变弱、'·' 说明或位置变化。
    // 每一条都对应推演中的实际机制（planet / climate / hydro / society / history），只写方向与大致幅度，具体分布由种子决定。
    const poleHint = (p: string) => ({
        land: [['地理', '·', `${p}极点是一块覆冰大陆，约占星球表面积 2–5%`], ['地理', '-', '陆地总量不变，分给其他大陆的陆地相应变少'], ['群系', '+', '冰盖'], ['文明', '·', '极地大陆基本无人居住']],
        ocean: [['地理', '·', `${p}极点是开阔海洋，没有极地大陆`], ['群系', '-', '冰盖（极点没有陆地可积冰）'], ['地理', '+', '分给宜居大陆的陆地']],
        random: [['说明', '·', '按种子在“有大陆 / 以海洋为主 / 单独大陆”中等概率抽一种']],
        separate: [['地理', '·', `${p}极有一块覆冰大陆（约 2–5%），与其他大陆隔海`], ['地理', '-', `宜居大陆的核心只落在 46° 以内，${p}半球高纬陆地少`], ['群系', '-', `${p}半球宜居大陆上的苔原与北方针叶林`], ['群系', '+', '冰盖（集中在孤立的极地大陆上）'], ['文明', '·', '极地大陆与人居大陆隔海，基本无人']]
    });
    const HINTS: Record<string, any> = {
        north: poleHint('北'), south: poleHint('南'),
        star: {
            1260: [['温度', '-', '全球约 −6 °C（与第 17 题叠加）'], ['群系', '+', '冰盖、苔原、北方针叶林'], ['群系', '-', '热带雨林、热带季雨林'], ['水汽', '-', '海面蒸发随温度降低，整体偏干'], ['文明', '-', '高纬可耕地，人口更集中到中低纬']],
            1361: [['温度', '·', '类地基准，各气候带比例接近地球']],
            1460: [['温度', '+', '全球约 +6 °C（与第 17 题叠加）'], ['群系', '+', '热带雨林、季雨林、稀树草原'], ['群系', '-', '冰盖、苔原'], ['水汽', '+', '海面蒸发增强，整体偏湿'], ['文明', '+', '高纬可耕地']]
        },
        radius: {
            5200: [['地理', '-', '表面积约为地球的 0.66 倍'], ['地形', '+', '山地起伏略高'], ['气候', '-', '大陆腹地离海较近，大陆性与内陆干旱'], ['文明', '+', '人口基线与国家分布较密（受第 14、16 题影响）'], ['推演', '·', '网格较小，推演更快']],
            6371: [['地理', '·', '地球平均半径，类地标准']],
            6400: [['地理', '·', '约地球大小，标准网格']],
            8000: [['地理', '+', '表面积约为地球的 1.56 倍'], ['地形', '-', '山地起伏略低'], ['气候', '+', '大陆腹地离海更远，大陆性与内陆干旱'], ['文明', '-', '人口与国家更稀，单国疆域更大'], ['推演', '·', '网格较大，推演更慢']]
        },
        day: {
            20: [['环流', '·', '副热带高压移到约 27°、极锋约 56°，风带整体向赤道收拢'], ['群系', '-', '热带与稀树草原带变窄'], ['气候', '·', '副热带荒漠带更靠近赤道']],
            24: [['环流', '·', '类地风带：副热带高压约 30°、极锋约 60°']],
      26: [['环流', '·', '副热带高压约 31°、极锋约 62°']],
            32: [['环流', '·', '副热带高压推到约 35°、极锋约 68°，风带整体向极地推'], ['群系', '+', '热带与稀树草原带变宽'], ['气候', '·', '荒漠带、地中海气候与西风带往高纬移']]
        },
        spin: {
            pro: [['风带', '·', '与地球相同：中纬西风；大洋西侧暖流、东侧寒流'], ['气候', '·', '副热带大陆西岸贴寒流偏干，东岸偏湿润']],
            retro: [['风带', '·', '风带与洋流整体反向，暖流与寒流换边'], ['气候', '·', '大陆东西两岸气候对调：干旱海岸换到东岸，湿润海岸换到西岸'], ['总量', '·', '各类气候总量变化不大，变的是在大陆哪一侧']],
            random: [['说明', '·', '按种子在顺行与逆行中各一半概率抽取']]
        },
        orbit: {
            A: [['季节', '-', '轴倾角 12°，四季平缓，内陆冬夏温差小'], ['温度', '-', '极地年均更冷（极区全年日照少）'], ['群系', '+', '冰盖'], ['气候', '-', '雨带随季节南北摆动小，季风弱']],
            B: [['季节', '·', '轴倾角 18°，季节比地球（23.44°）略弱']],
      earth: [['季节', '·', '类地季节节律与南北半球相反的冷暖季']],
            C: [['季节', '+', '轴倾角 28°，季节强烈，内陆冬冷夏热'], ['温度', '+', '极地年均更暖，热带年均略凉'], ['群系', '-', '冰盖'], ['气候', '+', '季风与大陆性气候']]
        },
        moons: {
            one: [['海岸', '+', '潮差大：河口多三角湾，沿海潮滩湿地多'], ['海岸', '-', '三角洲（大潮冲刷，河口难淤积）']],
            many: [['海岸', '·', '潮差中等：仍有潮滩湿地，三角洲比一颗主卫星时多']],
            none: [['海岸', '+', '大河口三角洲'], ['海岸', '-', '几乎无潮汐，没有潮滩湿地']],
            ring: [['海岸', '+', '三角洲（潮汐微弱）'], ['海岸', '-', '潮滩湿地'], ['温度', '-', '星环在冬季半球投影：纬度 6–34° 冬季日照减约三成'], ['季节', '+', '低纬冬夏温差']]
        },
        plates: {
            8: [['地形', '-', '构造活动弱，山地更少更矮'], ['群系', '-', '高山草甸与裸岩'], ['文明', '-', '高地生计文明'], ['边界', '·', '山脊阻隔少，文化与国家疆域更连片']],
            14: [['地形', '·', '构造活动中等，山地比例接近地球']],
            earth: [['地理', '·', '随机世界按 14 块主要板块简化；地球档读入 PB2002 的 52 块实测板块']],
            20: [['地形', '+', '构造活动强，山地更多更高'], ['群系', '+', '高山草甸与裸岩'], ['气候', '+', '迎风坡多雨、背风坡雨影干旱'], ['文明', '+', '高地生计文明'], ['边界', '·', '国界与文化边界多沿山脊划分']]
        },
        land: {
            0.25: [['地理', '-', '陆地 25%，海洋世界'], ['气候', '-', '大陆性与内陆干旱（处处离海近）'], ['群系', '-', '温带荒漠与草原'], ['文明', '+', '沿海、航海生计文明']],
            0.29: [['地理', '·', '类地基准：陆地约 29%，海洋约 71%']],
      0.35: [['地理', '+', '陆地 35%，海洋调节较弱，内陆偏干']],
            0.45: [['地理', '+', '陆地 45%，大陆世界'], ['气候', '+', '大陆性气候与内陆干旱'], ['群系', '+', '温带荒漠与草原'], ['文明', '+', '游牧生计文明']]
        },
        structure: {
            A: [['地理', '·', '3–5 个大陆核心，大多并成少数大块'], ['气候', '+', '内陆深远，大陆性与干旱'], ['群系', '+', '内陆荒漠与草原'], ['文明', '+', '游牧生计文明']],
            B: [['地理', '·', '6–8 个大陆核心，接近地球']],
            C: [['地理', '·', '9–12 个核心很少合并，另有较多微大陆'], ['气候', '+', '海洋性气候'], ['群系', '-', '内陆荒漠'], ['文明', '+', '沿海、航海生计文明']]
        },
        coast: {
            A: [['海岸', '-', '海岸平直，岛群少（约 3 组），零碎小岛少'], ['文明', '-', '沿海、航海生计文明']],
            B: [['海岸', '·', '海湾、半岛与岛弧均衡（约 12 组岛群）']],
            C: [['海岸', '+', '海岸曲折，岛链与群岛多（约 36 组）'], ['文明', '+', '沿海、航海生计文明']]
        },
        interior: {
            A: [['地形', '-', '山地被压低，平原缓丘为主'], ['群系', '+', '平坦低地上的湿地'], ['文明', '+', '连片农耕区'], ['文明', '-', '高地生计文明']],
            B: [['地形', '·', '山系、高原与盆地交错']],
            C: [['地形', '+', '崎岖多山，山地更高更多'], ['群系', '+', '高山草甸与裸岩'], ['文明', '+', '高地生计文明'], ['边界', '·', '疆域被山脊切得更碎']]
        },
        era: {
            A: [['人口', '-', '参考承载基线 1–1.6 亿；实际人口随历史变化'], ['城市', '-', '城市模型的规模基准']],
            B: [['人口', '·', '参考承载基线 2.5–4 亿；实际人口随历史变化']],
            C: [['人口', '+', '参考承载基线 6.5–9.5 亿；实际人口随历史变化'], ['城市', '+', '城市模型的规模基准']]
        },
        culture: {
            A: [['文化', '-', '8 个文化圈、12 种语言、6 个宗教'], ['文化', '+', '每个文化圈覆盖范围更大']],
            B: [['文化', '·', '14 个文化圈、24 种语言、10 个宗教']],
            C: [['文化', '+', '20 个文化圈、36 种语言、16 个宗教'], ['文化', '-', '每个文化圈覆盖范围更小，语言区更细碎']]
        },
        politics: {
            S: [['政治', '-', '约 120 个有明确疆界的国家，类地星球上中位国家直径约 1000 km，最大的帝国约 2700 km'], ['政治', '·', '游牧汗国、部落联盟与落后政体也各算一国，占几成见第 21 题'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']],
            M: [['政治', '·', '约 210 个有明确疆界的国家，类地星球上中位国家直径约 700 km（近似前近代的欧亚格局）'], ['政治', '·', '游牧汗国、部落联盟与落后政体也各算一国，占几成见第 21 题'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']],
            L: [['政治', '+', '约 320 个有明确疆界的国家，类地星球上中位国家直径约 600 km，最大的国家约 1900 km，小邦林立'], ['政治', '·', '游牧汗国、部落联盟与落后政体也各算一国，占几成见第 21 题'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']],
            A: [['政治', '-', '约 45 个有明确疆界的国家，游牧汗国、部落联盟与落后政体也各算一国'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']],
            B: [['政治', '·', '约 80 个有明确疆界的国家，游牧汗国、部落联盟与落后政体也各算一国'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']],
            C: [['政治', '+', '约 120 个有明确疆界的国家，游牧汗国、部落联盟与落后政体也各算一国'], ['边疆', '·', '草原、荒漠、密林、冻原上有多少松散政体，由地理决定']]
        },
        nomad: {
            A: [['政治', '+', '国家总数里约 35% 是游牧汗国、部落联盟与落后政体'], ['边疆', '+', '草原、荒漠、密林、冻原上多松散政体，地图上由都城向外渐淡'], ['政治', '-', '有明确疆界的定居国家相应变少']],
            B: [['政治', '·', '国家总数里约 25% 是游牧汗国、部落联盟与落后政体'], ['边疆', '·', '定居国家与游牧部落并存']],
            C: [['政治', '-', '国家总数里约 15% 是游牧汗国、部落联盟与落后政体'], ['政治', '+', '有明确疆界的定居国家更多'], ['边疆', '·', '松散政体多退居草原深处与冻原']]
        },
        climate: {
            A: [['温度', '·', '温偏 ±0 °C，水汽 1.0×（类地）']],
            B: [['温度', '+', '全球 +3 °C'], ['水汽', '+', '可用水汽 ×1.1，降水增多'], ['群系', '+', '热带雨林、季雨林'], ['群系', '-', '冰盖、荒漠']],
            C: [['温度', '+', '全球 +6 °C'], ['水汽', '+', '可用水汽 ×1.2，降水明显增多'], ['群系', '+', '热带雨林、季雨林、湿润森林'], ['群系', '-', '冰盖、苔原、荒漠'], ['文明', '+', '高纬可耕地']],
            D: [['温度', '-', '全球 −3 °C'], ['水汽', '-', '可用水汽 ×0.9，降水减少'], ['群系', '+', '苔原、北方针叶林、荒漠与草原'], ['群系', '-', '热带雨林'], ['文明', '+', '游牧与部族生计']],
            E: [['温度', '-', '全球 −6 °C，接近冰期'], ['水汽', '-', '可用水汽 ×0.8，降水明显减少'], ['群系', '+', '冰盖、苔原、冷荒漠'], ['群系', '-', '热带雨林'], ['文明', '-', '可耕地，人口挤向中低纬'], ['文明', '+', '游牧与部族生计']]
        },
        newWorld: {
            yes: [['地理', '·', '在旧大陆的另一面另放 1–2 个大陆，旧大陆彼此更靠拢'], ['文明', '-', '新大陆人口承载低，起源文明也较少'], ['历史', '·', '学会远洋航海前，新旧大陆互不相通；远洋航海要到前工业时代才出现']],
            no: [['地理', '·', '所有大陆同属旧世界'], ['历史', '·', '没有新旧大陆的隔绝与接触']],
            random: [['说明', '·', '按种子在有、无新大陆中各一半概率抽取']]
        },
        lakes: {
            A: [['水体', '-', '洼地较少蓄水，湖面受地形与来水限制']],
            B: [['水体', '·', '按盆地容量、来水和蒸发决定湖面']],
            C: [['水体', '+', '提高蓄水倾向，增幅取决于地形与来水']]
        },
        age: {
            classical: [['时代', '·', '现在约第 2700–3500 年'], ['科技', '·', '上限：文字、城邑、成文法、冶铁、官僚驿传、货币'], ['航运', '-', '古典桨帆船为主，航线限于近海、内海与季风陆缘海'], ['科技', '-', '还没有封建契约、印刷、火药、远洋航海'], ['历史', '·', '若有新大陆，仍与旧大陆隔绝']],
            medieval: [['时代', '·', '现在约第 3500–4450 年'], ['科技', '+', '新增封建契约、经院与书院'], ['航运', '·', '中世纪商帆船可通跨内海与区域季风干线，深海远洋仍受限'], ['科技', '-', '还没有印刷、火药、远洋航海'], ['历史', '·', '若有新大陆，仍与旧大陆隔绝']],
            preind: [['时代', '·', '现在约第 4450–4760 年'], ['科技', '+', '新增印刷术、火药与常备军、远洋航海'], ['航运', '+', '远洋盖伦帆船可借信风、西风与洋流环流跨越大洋'], ['历史', '+', '若有新大陆，可能已被航海国家接触']],
            industrial: [['时代', '·', '现在约第 4780–4840 年（早期工业）'], ['科技', '+', '工场与蒸汽动力兴起，少数城市间率先通车'], ['航运', '+', '蒸汽远洋轮船无惧无风带与逆风，航速更快、航程更远，直连跨洋枢纽大港'], ['历史', '+', '陆运仍以公路为主，港口之间依靠水运']]
        }
    };
    const hintOf = (qid: string, v: string) => (HINTS[qid] || {})[v] || null;
    interface CustomFieldSpec {
        key: string;
        label: string;
        def: number;
        min: number;
        max: number;
        step: number;
    }
    const N_ = (key: string, label: string, def: number, min: number, max: number, step = 1): CustomFieldSpec => ({ key, label, def, min, max, step });
    const CUSTOM: Record<string, CustomFieldSpec[]> = {
        north: [N_('areaPercent', '北极大陆占星球表面积（%）', 3.5, 0.5, 10, 0.1)],
        south: [N_('areaPercent', '南极大陆占星球表面积（%）', 3.5, 0.5, 10, 0.1)],
        star: [N_('solarConstantWm2', '辐照度（W/m²）', 1361, 800, 1800, 0.1)],
        radius: [N_('radiusKm', '星球半径（公里）', 6371, 3000, 10000)],
        day: [N_('rotationPeriodHours', '一天长度（小时）', 24, 6, 96, 0.1)],
        orbit: [N_('orbitalPeriodDays', '一年长度（世界日）', 365.242, 60, 1200, 0.001), N_('axialTiltDegrees', '轴倾角（°）', 23.44, 0, 90, 0.01)],
        moons: [N_('moonCount', '卫星数量（无主星环）', 1, 0, 8)],
        plates: [N_('plateCount', '板块数量', 14, 4, 32), N_('tectonicActivity', '构造活动程度', 0.34, 0, 1, 0.01)],
        land: [N_('landPercent', '陆地占比（%）', 29, 5, 80, 0.1)],
        structure: [N_('continentCount', '大陆核心数量', 7, 3, 12)],
        culture: [N_('civilizationCount', '文化圈数量', 14, 1, 40), N_('languageCount', '语言数量', 24, 1, 80), N_('religionCount', '宗教数量', 10, 1, 40)],
        politics: [N_('stateCount', '现存国家数量目标（含游牧、部落等松散政体）', 210, 1, 480)],
        nomad: [N_('nomadPercent', '游牧、部落等松散政体占国家总数的比例（%）', 25, 0, 60, 1)],
        age: [N_('year', '文明纪元年份（1800–4840；4780 年后进入早期工业，4840 年约相当于维多利亚前期的 1840 年）', 4700, 1800, 4840)]
    };
    const PAGES = [
        { t: '星球与恒星', q: [0, 1, 2, 3, 4] },
        { t: '运转与卫星', q: [5, 6, 7] },
        { t: '地质与大陆', q: [8, 9, 10, 11, 12] },
        { t: '文明与军事', q: [19, 13, 14, 15, 20], military: true },
        { t: '气候、水体与新大陆', q: [16, 18, 17] },
        { t: '魔法与奥秘', q: [], magic: true },
        { t: '世界总结', q: [], final: true }
    ];
    const CLIMATE: Record<string, number[]> = { A: [0, 1], B: [3, 1.1], C: [6, 1.2], D: [-3, 0.9], E: [-6, 0.8] };
    const ERA_RANGE = [[1, 1.6], [2.5, 4], [6.5, 9.5]]; // 人口承载基线参数范围（亿）
    const AGE: Record<string, number[]> = { classical: [2700, 3500], medieval: [3500, 4450], preind: [4450, 4760], industrial: [4780, 4840] }; // 文明纪元：现实世界约 4700 年为前工业，4780 起进入近现代早期工业
    const AGE_MAX = 4840, AGE_MIN = 1800, INDUSTRIAL_FROM = 4780;
    const GRID_WIDTHS = [1088, 1632, 2176, 2720];
    const ageLabel = (y: number) => y >= INDUSTRIAL_FROM ? '早期工业时代' : y >= 4450 ? '前工业时代' : y >= 3500 ? '中世纪' : y >= 2500 ? '古典时代' : '青铜时代';
    // 地形规则版本：2 = 岛屿分型、沿岸性格、分形海岸与内陆起伏分区（新世界默认）。
    // 旧存档的设置里没有 tv（视为 1），仍按原地形规则逐字节复现，存档里的人物、标注与历史不会错位。
    const TERRAIN_V = 2;
    const TERRAIN_VERSIONS = [1, TERRAIN_V];
    const SOIL_V = 1; // 1.6.3：土壤肥力计入农业潜力。没有 sv 的旧世界按原规则（柯本带粗估）重放
    const SOIL_VERSIONS = [SOIL_V];
    // 类地季节、纬向热量与海陆水汽收支共用此版本的物理缓存。
    const CLIMATE_V = 8; // 暖湿环境下的大陆水汽输送。
    const CLIMATE_VERSIONS = [2, 3, 4, 5, 6, 7, CLIMATE_V];
    // 1.6.5：参照地球史校准的通用人口、城市与列国史规则；1.6.5.2：按政体分省（hv=3）；1.6.6：重大工程实时反哺历史数值（hv=4）。旧世界按它自己的版本重放。
    const HISTORY_V = 4;
    const HISTORY_V_MIN = 2;
    const POI_DEFAULTS: Record<string, string> = { workScale: 'normal', wonderDensity: 'normal', wonderSurvival: 'normal', wonderMyth: 'legend' };
    const POI_OPTS: Record<string, string[][]> = {
        workScale:      [['off', '关闭', '经典无工程推演'], ['modest', '节制', '工程较少，历史影响温和'], ['normal', '常见', '平衡的长城、运河与灌区（默认）'], ['grand', '宏大', '更多史诗工程与显著历史影响']],
        wonderDensity:  [['sparse', '稀少', '奇观更为珍稀'], ['normal', '常见', '地球尺度约 30–50 座（默认）'], ['rich', '繁多', '列国争奇斗艳，奇观更密']],
        wonderSurvival: [['low', '多毁于历史', '劫难频繁，遗址众多'], ['normal', '默认', '约半数留存至今（默认）'], ['high', '多数留存', '更多古构完好传世']],
        wonderMyth:     [['realistic', '写实', '纯史实考据句式'], ['legend', '传说', '写实原型配民间志异传说（默认）'], ['fantasy', '奇幻', '开放浮空城与神异词条']]
    };
    function normalizePoi(p: any) {
        const o = { ...POI_DEFAULTS };
        if (p && typeof p === 'object') {
            for (const k of Object.keys(POI_DEFAULTS)) {
                if (POI_OPTS[k].some(x => x[0] === p[k])) o[k] = p[k];
            }
        }
        return o;
    }
    function defaults(bindMount = true) {
        const a: Record<string, string> = {};
        for (const q of Q)
            a[q.id] = q.d;
        return {
            ...(bindMount && G.PlanetMods ? {codeMount:G.PlanetMods.key}:{}),
            a, seed: (Math.random() * 1e9) | 0, res: null, tv: TERRAIN_V, sv: SOIL_V, cv: CLIMATE_V, hv: HISTORY_V,
            popMode: 'env', popLo: null, popHi: null,
            climateCustom: false, tempBias: 0, moisture: 1, custom: {},
            poi: { ...POI_DEFAULTS }
        };
    }
    const VERSION = '1.4.11'; // 区域生计、市场路网与海运。
    const APP_VERSION = '1.7.11';
    const verOf = (f: { engineVersion?: unknown } | null | undefined) => f && f.engineVersion ? String(f.engineVersion) : '';
    const verCmp = (a: unknown, b: unknown) => { const pa = String(a).split('.').map(n => parseInt(n, 10) || 0), pb = String(b).split('.').map(n => parseInt(n, 10) || 0); const len = Math.max(pa.length, pb.length, 3); for (let k = 0; k < len; k++) {
        const d = (pa[k] || 0) - (pb[k] || 0);
        if (d)
            return d;
    } return 0; };
    // 手绘河流（1.6.3）：坐标是占全图宽、高的比例（0–1），与网格精度无关。st.rivers 是推演历史时就有的河流（编辑器“生成历史”时写入）；
    // 在现有地图上原地应用的河流存在人文编辑底稿里，像地形修改一样叠在既有历史之上。
    // k: draw 画河（沿笔迹强制流向，起点不足时补泉水）| cut 截断（河水在此渗入地下）；s: 1 小河 2 中河 3 大河 4 巨川（截断时为宽度 1–3）
    // 曲线河（1.6.4，可选）：j 各节点在 p 里的点序号（节点之间为一段，p 是穿过节点的平滑曲线），w 每段宽度（米，0 表示随流量自动计算）
    function validateRivers(list: any[]) {
        if (!Array.isArray(list) || list.length > 400)
            throw new Error('手绘河流记录无效');
        const unit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
        for (const r of list) {
            if (!r || (r.k !== 'draw' && r.k !== 'cut') || !(r.k === 'cut' ? [1, 2, 3] : [1, 2, 3, 4]).includes(r.s) || typeof r.id !== 'string' || r.id.length > 40 ||
                !Array.isArray(r.p) || r.p.length < 4 || r.p.length > 4000 || r.p.length % 2 || !r.p.every(unit))
                throw new Error('手绘河流记录无效');
            if (r.channel !== undefined) {
                const n = r.channel, maxCell = n && n.width * n.width / 2;
                if (r.k !== 'draw' || !Number.isInteger(n?.width) || n.width < 2 || n.width > 10000 || !Number.isInteger(n.start) || n.start < 0 || n.start >= maxCell ||
                    (n.reshaped !== undefined && n.reshaped !== true) ||
                    (n.cells !== undefined && (!Array.isArray(n.cells) || n.cells.length < 2 || n.cells.length > 2000 ||
                        (!n.reshaped && n.cells.length !== r.p.length / 2) || n.cells.some((c: unknown) => typeof c !== 'number' || !Number.isInteger(c) || c < 0 || c >= maxCell))))
                    throw new Error('天然河道连接无效');
            }
            if (r.cutCells !== undefined) {
                const cut = r.cutCells;
                if (r.k !== 'cut' || !Number.isInteger(cut?.width) || cut.width < 2 || cut.width > 10000 ||
                    !Array.isArray(cut.cells) || cut.cells.length > 2000 ||
                    cut.cells.some((c: unknown) => !Number.isInteger(c) || (c as number) < 0 || (c as number) >= cut.width * cut.width / 2))
                    throw new Error('河流截断位置无效');
            }
            if (r.outlet !== undefined) {
                const o = r.outlet;
                if (r.k !== 'draw' || !o || !['sea', 'lake', 'river'].includes(o.kind) ||
                    !Array.isArray(o.cell) || o.cell.length !== 2 || !o.cell.every((v: any) => unit(v) && v < 1) ||
                    (o.river !== undefined && (o.kind !== 'river' || typeof o.river !== 'string' || o.river === r.id || !unit(o.at))))
                    throw new Error('河流下游连接无效');
            }
            if (r.j === undefined && r.w === undefined)
                continue;
            if (r.k !== 'draw' || !Array.isArray(r.j) || r.j.length < 2 || r.j.length > 400 || r.j[0] !== 0 || r.j[r.j.length - 1] !== r.p.length / 2 - 1 ||
                r.j.some((v: number, i: number) => !Number.isInteger(v) || i && v <= r.j[i - 1]) ||
                !Array.isArray(r.w) || r.w.length !== r.j.length - 1 || r.w.some((v: any) => !Number.isFinite(v) || (v !== 0 && v < 0.1) || v > 50000) || (!r.w[0] && !r.channel))
                throw new Error('手绘河流记录无效');
        }
        const byId = new Map(list.map(r => [r.id,r])), done = new Set();
        if (byId.size !== list.length) throw new Error('河流标识重复');
        for (const r of list) {
            const path = new Set();
            for (let current = r; current && !done.has(current.id); current = byId.get(current.outlet?.river)) {
                if (path.has(current.id) || current.outlet?.river && !byId.has(current.outlet.river)) throw new Error('河流下游连接无效');
                path.add(current.id);
            }
            for (const id of path) done.add(id);
        }
        return list;
    }
    // 世界文件必须包含可复现的完整设定；缺项或无效值明确报错，不重写用户的数据。
    function validateState(st: any) {
        if (!st || typeof st !== 'object' || !st.a || typeof st.a !== 'object')
            throw new Error('世界设置缺失');
        if (st.codeMount !== undefined && (typeof st.codeMount !== 'string' || !/^[a-f0-9]{64}$/.test(st.codeMount)))
            throw new Error('代码组合摘要无效');
        if (st.modRuntime?.programs !== undefined) {
            const programs: {owner:string;key:string}[] = G.ModManifest.programs(st.modRuntime.programs);
            for (const p of programs) {
                if (!Object.hasOwn(st.modRuntime.modules ?? {},p.owner)) throw Error('公式缺少所属模块');
                if ((p.key==='terrain.delta'||p.key==='geology.rotation') && (st.earthReference||st.terrainInput||st.creation))
                    throw Error('地形与板块公式仅支持程序生成的世界');
            }
        }
        if (st.modSnapshot !== undefined) {
            const mixed = (G as typeof globalThis & { ModApi?: { analyze(items: unknown, game: string | null): { rules: Record<string, string> } } }).ModApi;
            G.ModManifest.presets(mixed ? mixed.analyze(st.modSnapshot, null).rules : G.ModManifest.restore(st.modSnapshot), Q);
        }
        for (const q of Q)
            if (!q.o.some(x => x[0] === st.a[q.id]))
                throw new Error('无效或缺失的选项：' + q.t);
        if (!Number.isInteger(st.seed) || st.seed < -2147483648 || st.seed > 2147483647)
            throw new Error('种子无效');
        if (st.res !== null && st.res !== undefined && !GRID_WIDTHS.includes(st.res))
            throw new Error('地图网格无效');
        if (st.tv !== undefined && !TERRAIN_VERSIONS.includes(st.tv))
            throw new Error('地形规则版本无效');
        if (st.sv !== undefined && !SOIL_VERSIONS.includes(st.sv))
            throw new Error('土壤规则版本无效');
        if (st.cv !== undefined && !CLIMATE_VERSIONS.includes(st.cv))
            throw new Error('气候规则版本无效');
        if (st.hv !== undefined && (!Number.isInteger(st.hv) || st.hv < HISTORY_V_MIN || st.hv > HISTORY_V))
            throw new Error('历史规则版本无效');
        if (st.earthReference === true && (st.res !== 2176 || st.terrainInput || st.rivers?.length || st.soloRolls?.plates))
            throw new Error('个人地球必须使用完整的实测地形、板块和河湖');
        if (st.rivers !== undefined)
            validateRivers(st.rivers);
        if (st.climateCustom !== undefined && typeof st.climateCustom !== 'boolean')
            throw new Error('自定义气候开关无效');
        if (st.climateCustom) {
            const tb = Number(st.tempBias), mo = Number(st.moisture);
            if (!Number.isFinite(tb) || tb < -15 || tb > 15 || !Number.isFinite(mo) || mo < 0.2 || mo > 3)
                throw new Error('自定义冷热或水汽数值无效');
        }
        if (st.popMode !== undefined && st.popMode !== 'env' && st.popMode !== 'range')
            throw new Error('人口基线方式无效');
        if (st.popMode === 'range') {
            const hasLo = st.popLo !== null && st.popLo !== undefined && st.popLo !== '';
            const hasHi = st.popHi !== null && st.popHi !== undefined && st.popHi !== '';
            if (hasLo && (!Number.isFinite(Number(st.popLo)) || Number(st.popLo) <= 0 || Number(st.popLo) > 50))
                throw new Error('人口基线下限无效');
            if (hasHi && (!Number.isFinite(Number(st.popHi)) || Number(st.popHi) <= 0 || Number(st.popHi) > 50))
                throw new Error('人口基线上限无效');
            if (hasLo && hasHi && Number(st.popLo) > Number(st.popHi))
                throw new Error('人口基线下限不能大于上限');
        }
        if (!st.custom || typeof st.custom !== 'object' || Array.isArray(st.custom))
            throw new Error('自定义设置无效');
        for (const [key, rawEntry] of Object.entries(st.custom as Record<string, unknown>)) {
            if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype' || !Object.hasOwn(CUSTOM, key))
                throw new Error('未知自定义设置：' + key);
            const entry = rawEntry as { on?: unknown; v?: unknown } | null;
            if (!entry || typeof entry !== 'object' || typeof entry.on !== 'boolean')
                throw new Error('自定义设置无效：' + key);
            if (!entry.on)
                continue;
            const specs = CUSTOM[key];
            if (!entry.v || typeof entry.v !== 'object' || Array.isArray(entry.v))
                throw new Error('未知自定义设置：' + key);
            for (const [field, value] of Object.entries(entry.v as Record<string, unknown>)) {
                const spec = specs.find((x: CustomFieldSpec) => x.key === field);
                if (!spec || typeof value !== 'number' || !Number.isFinite(value) || value < spec.min || value > spec.max)
                    throw new Error('自定义数值无效：' + field);
            }
        }
        for (const [key, scope] of [['libs', 'culture'], ['rlibs', 'religion']]) {
            const lib = st[key];
            if (!lib || !Array.isArray(lib.ids) || lib.ids.length || !Array.isArray(lib.custom) || !lib.custom.length)
                throw new Error('缺少完整' + (scope === 'culture' ? '文化' : '宗教') + '库快照');
            const ids = new Set();
            for (const def of lib.custom) {
                G.HumanRules.validateLibrary(def, scope);
                if (ids.has(def.id))
                    throw new Error('重复库 ID：' + def.id);
                ids.add(def.id);
                if (scope === 'culture' && (!def.n || typeof def.n !== 'object'))
                    throw new Error('文化名称库无效');
                if (scope === 'religion' && (!def.names || typeof def.names !== 'object'))
                    throw new Error('宗教名称库无效');
            }
        }
        if (!st.slibs || !Array.isArray(st.slibs.libraries))
            throw new Error('缺少完整种族库快照');
        G.HumanRules.species({ speciesLibraries: st.slibs.libraries });
        if (st.terrainInput) {
            const input = G.TerrainImport.validateInput(st.terrainInput), grid = gridOf(st);
            if (input.width > grid.W || input.height > grid.H)
                throw new Error('原图超过当前物理网格，请选择更大网格或明确缩小原图；不会自动降低精度');
        }
        if (st.creation !== undefined) {
            const c = st.creation;
            if (!c || c.version !== 1 || typeof c.draft !== 'string' || !Number.isInteger(c.rev) || c.rev < 1 || !c.pack || !/^[a-f0-9]{64}$/.test(c.pack.hash) || c.pack.mime !== 'application/octet-stream' || !Number.isInteger(c.pack.byteLength) || c.pack.byteLength < 16)
                throw new Error('世界创作底稿引用无效');
            if (c.recomputeAutoHuman !== undefined && typeof c.recomputeAutoHuman !== 'boolean')
                throw new Error('世界创作重算设置无效');
            if (c.partial !== undefined && c.partial !== true)
                throw new Error('世界创作重摇设置无效');
            if (!st.terrainInput && st.earthReference !== true)
                throw new Error('世界创作底稿缺少地形');
        }
        if (st.humanEdit !== undefined) {
            const c = st.humanEdit;
            if (!c || c.version !== 1 || typeof c.draft !== 'string' || !Number.isInteger(c.rev) || c.rev < 1 || !c.pack || !/^[a-f0-9]{64}$/.test(c.pack.hash) || c.pack.mime !== 'application/octet-stream' || !Number.isInteger(c.pack.byteLength) || c.pack.byteLength < 16)
                throw new Error('人文编辑存档引用无效');
            if (c.partial !== undefined && c.partial !== true)
                throw new Error('人文编辑重摇设置无效');
        }
        G.Military.validateRules(st.militaryRules);
        if (st.magic !== undefined)
            G.MagicSettings.validate(st.magic);
        if (st.rolls !== undefined && st.rolls !== null) {
            if (typeof st.rolls !== 'object' || Array.isArray(st.rolls))
                throw new Error('专题重摇记录无效');
            for (const [k, v] of Object.entries(st.rolls) as any[])
                if (!ROLL_KEYS.includes(k) || !Number.isInteger(v) || v < 0 || v > 9999)
                    throw new Error('专题重摇记录无效：' + k);
        }
        if (st.soloRolls !== undefined && st.soloRolls !== null) {
            if (typeof st.soloRolls !== 'object' || Array.isArray(st.soloRolls))
                throw new Error('单图重摇记录无效');
            for (const [k, v] of Object.entries(st.soloRolls) as any[])
                if (!Number.isInteger(v) || v < 0 || v > 9999)
                    throw new Error('单图重摇记录无效：' + k);
        }
        return st;
    }
    // 专题图单独重摇：t 地形与水系 · c 气候 · s 人文分布 · h 列国历史；soloRolls 记录仅重摇本图的独立版本
    const ROLL_KEYS = ['t', 'c', 's', 'h', 'm'];
    // 能单独重摇的图：地形与水系是整颗星球的底座，重大工程内嵌于列国历史；奇观拥有独立种子（poi）支持单独重摇
    const SOLO_ROLL_TOPICS = ['plates', 'koppen', 'biome', 'soil', 'agri', 'habit', 'veg', 'sprecip', 'stemp', 'smonsoon', 'scurrent', 'pop', 'species', 'culture', 'language', 'religion', 'province', 'poi'];
    const rollsOf = (st: any) => { const r: Record<string, number> = {}; for (const k of ROLL_KEYS) {
        if (k === 'm' && !st?.magic) continue;
        const v = st && st.rolls && st.rolls[k];
        if (Number.isInteger(v) && v > 0)
            r[k] = v;
    } return r; };
    const soloRollsOf = (st: any) => { const r: Record<string, number> = {}; for (const k of SOLO_ROLL_TOPICS) {
        const v = st && st.soloRolls && st.soloRolls[k];
        if (Number.isInteger(v) && v > 0)
            r[k] = v;
    } return r; };
    function randomize(st: any) {
        const r = Math.random;
        for (const q of Q)
            st.a[q.id] = q.o[(r() * q.o.length) | 0][0];
        st.seed = (r() * 1e9) | 0;
        st.tv = TERRAIN_V;
        st.sv = SOIL_V;
        st.cv = CLIMATE_V;
        st.hv = HISTORY_V;
        delete st.rivers;
        st.climateCustom = false;
        st.popMode = 'env';
        st.custom = {};
        if (G.MilitarySettings)
            G.MilitarySettings.randomize(st);
        if (st.magic)
            G.MagicSettings.randomize(st);
        return st;
    }
    function toCfg(st: any) {
        const a = st.a, rnd = mulberry(st.seed ^ 0x5bd1e995);
        const idx = (id: string) => ({ A: 0, B: 1, C: 2, D: 3, E: 4 } as Record<string, number>)[a[id]];
        const era = idx('era');
        const cl = CLIMATE[a.climate];
        let W = 0, H = 0;
        const orbit = ({ A: [360, 12], B: [320, 18], C: [420, 28], earth: [365.242, 23.44] } as Record<string, number[]>)[a.orbit];
        const cult = ({ A: [8, 12, 6], B: [14, 24, 10], C: [20, 36, 16] } as Record<string, number[]>)[a.culture];
        const pol = ({ S: 120, M: 210, L: 320 } as Record<string, number>)[a.politics];
        const range = ERA_RANGE[era];
        let popRange: number[] | null = null;
        if (st.popMode === 'range') {
            const lo = Math.max(range[0], Math.min(range[1], +st.popLo || range[0])), hi = Math.max(lo, Math.min(range[1], +st.popHi || range[1]));
            popRange = [lo * 1e8, hi * 1e8];
        }
        const cu = (q: string, k: string) => { const o = st.custom && st.custom[q]; return o && o.on && o.v && o.v[k] !== undefined && o.v[k] !== '' && isFinite(+o.v[k]) ? +o.v[k] : undefined; };
        const pick = <T,>(v: T | undefined, d: T): T => v === undefined ? d : v;
        const moonCount = cu('moons', 'moonCount');
        const out: any = {
            seed: st.seed, W, H, terrainV: st.tv >= 2 ? 2 : 1,
            northPole: a.north, southPole: a.south,
            flux: +a.star, radius: +a.radius, day: +a.day,
            retro: a.spin === 'retro' || (a.spin === 'random' && rnd() < 0.5),
            yearDays: orbit[0], tilt: orbit[1], moons: a.moons,
            plates: a.plates === 'earth' ? (st.earthReference ? 52 : 14) : +a.plates,
            activity: ({ 8: 0.78, 14: 1, 20: 1.25, earth: 1 } as Record<string, number>)[a.plates],
            land: +a.land, cores: ({ A: [3, 5], B: [6, 8], C: [9, 12] } as Record<string, number[]>)[a.structure], coreSpread: ({ A: 62, B: 100, C: 160 } as Record<string, number>)[a.structure],
            coast: idx('coast'), interior: idx('interior'), structIdx: idx('structure'),
            era, popIdx: era, popMode: st.popMode, popRange,
            cultures: cult[0], languages: cult[1], religions: cult[2],
            countries: pol, // 国家总数（含游牧、部落等松散政体）
            nomadShare: ({ A: 0.35, B: 0.25, C: 0.15 } as Record<string, number>)[a.nomad], // 其中松散政体所占的比例（第 21 题）
            admin: 1, transport: 1,
            tempBias: st.climateCustom ? +st.tempBias : cl[0], moisture: st.climateCustom ? +st.moisture : cl[1],
            lakeFactor: ({ A: 0.45, B: 1, C: 2.2 } as Record<string, number>)[a.lakes || 'B'],
            newWorld: a.newWorld === 'yes' ? true : a.newWorld === 'no' ? false : 'random',
            rolls: rollsOf(st), soloRolls: soloRollsOf(st), soilV: st.sv >= 1 ? st.sv : 0, climateV: st.cv || 1, histV: st.earthReference === true ? HISTORY_V : st.hv >= 2 ? st.hv : 0,
            ...normalizePoi(st.poi)
        };
        if (st.earthReference === true) out.earthReference = true;
        if (!st.earthReference && Array.isArray(st.rivers) && st.rivers.length)
            out.riverEdits = st.rivers;
        // 文化库快照（所选内置库 id + 自定义库内容）
        if (st.libs) {
            out.cultureSelection = st.libs.ids;
            out.customLibraries = st.libs.custom || [];
        }
        if (st.rlibs) {
            out.religionSelection = st.rlibs.ids;
            out.customReligions = st.rlibs.custom || [];
        } // 宗教库快照
        if (st.slibs)
            out.speciesLibraries = st.slibs.libraries;
        if (st.terrainInput)
            out.terrainInput = G.TerrainImport.validateInput(st.terrainInput);
        out.militaryRules = G.Military.validateRules(st.militaryRules);
        if (st.magic) {
            out.magic = G.MagicSettings.validate(st.magic);
            out.wonderMyth = 'magic';
        }
        // 自定义数值覆盖（与原版问卷的“自定义”字段一致）
        out.polarArea = { N: cu('north', 'areaPercent'), S: cu('south', 'areaPercent') };
        out.flux = pick(cu('star', 'solarConstantWm2'), out.flux);
        out.radius = pick(cu('radius', 'radiusKm'), out.radius);
        // 网格精度由星球大小决定：每格约 18.5 km（与原版类地星球 2176 格一致），宽度取 544 的整数倍
        out.creationTerrain = !!(st.creation && st.terrainInput); // 地形来自世界编辑器：水系按程序地形的规则处理小洼（不留断头河）
        out.W = st.res || gridFor(out.radius);
        out.H = out.W / 2;
        out.day = pick(cu('day', 'rotationPeriodHours'), out.day);
        out.yearDays = pick(cu('orbit', 'orbitalPeriodDays'), out.yearDays);
        out.tilt = pick(cu('orbit', 'axialTiltDegrees'), out.tilt);
        if (a.moons !== 'ring') {
            out.moonCount = moonCount;
            if (moonCount !== undefined)
                out.moons = moonCount === 0 ? 'none' : moonCount === 1 ? 'one' : 'many';
        }
        const pc = cu('plates', 'plateCount'), act = cu('plates', 'tectonicActivity');
        if (pc)
            out.plates = Math.round(pc);
        if (act !== undefined)
            out.activity = 0.55 + 1.3 * act;
        const lp = cu('land', 'landPercent');
        if (lp)
            out.land = lp / 100;
        const cc = cu('structure', 'continentCount');
        if (cc)
            out.cores = [Math.round(cc), Math.round(cc)];
        const cv = cu('culture', 'civilizationCount'), lv = cu('culture', 'languageCount'), rv = cu('culture', 'religionCount');
        if (cv)
            out.cultures = Math.round(cv);
        if (lv)
            out.languages = Math.round(lv);
        if (rv)
            out.religions = Math.round(rv);
        const sc = cu('politics', 'stateCount');
        if (sc)
            out.countries = Math.round(sc);
        const ns = cu('nomad', 'nomadPercent');
        if (ns !== undefined)
            out.nomadShare = ns / 100;
        // 文明时代：自定义年份优先；否则在所选时代的范围内按种子随机（结束年份不取整）
        {
            let y = cu('age', 'year');
            if (y === undefined) {
                const r2 = mulberry(st.seed ^ 0x2545f491), rg = AGE[a.age] || AGE['preind'];
                y = rg[0] + r2() * (rg[1] - rg[0]);
            }
            out.endYear = Math.round(Math.max(AGE_MIN, Math.min(AGE_MAX, y)));
            out.era = out.endYear >= INDUSTRIAL_FROM ? 2 : 1;
            out.ageLabel = ageLabel(out.endYear);
        }
        let hooks: readonly unknown[] = [];
        if (st.modSnapshot?.length) {
            const mixedApi = (G as typeof globalThis & { ModApi?: { analyze(items: unknown, game: string | null): { rules: Record<string, string>; content: readonly unknown[]; regions: readonly unknown[]; periods: readonly unknown[]; cells: boolean } } }).ModApi;
            const plan=mixedApi ? mixedApi.analyze(st.modSnapshot,null) : G.ModManifest.plan(st.modSnapshot);
            const {rules,content,regions,periods,cells}=plan;
            hooks=plan.hooks??[];
            // A whole worker module may change any cached stage, even without formula hooks.
            if(st.modSnapshot.some((m:{workerOverlay?:string})=>m.workerOverlay))out.hasModPrograms=true;
            if(cells)out.modCells=true;
            for(const {kind,...entry} of content){
                const key=kind==='culture'?'customLibraries':kind==='religion'?'customReligions':'speciesLibraries';
                const existing=out[key]??(kind==='species'?[G.HumanRules.SPECIES[0]]:[]);
                if(existing.some((d:{id:string})=>d.id===entry.id))throw Error('世界资料 ID 重复 '+entry.id);
                out[key]=[...existing,JSON.parse(JSON.stringify(entry))];
            }
            if(periods.length)out.historyPeriods=periods;
            if(regions.length)out.regionRules=regions;
            out.modVisuals=G.ModManifest.pick(rules,'map','town');
            applyRuleValues(out, rules);
        }
        const runtime = (st as { modRuntime?: { format?: unknown; programs?: unknown; rules?: unknown; libraries?: unknown; periods?: unknown; regions?: unknown; terrainPatches?: unknown; metrics?: unknown; modifiers?: unknown } }).modRuntime;
        if(hooks.length && runtime?.format!==1){
            applyPrograms(out,hooks,!!(st.earthReference || st.terrainInput || st.creation));
            out.hasModPrograms=true;
        }
        if (runtime && runtime.format === 1) {
            if (runtime.rules && typeof runtime.rules === 'object' && !Array.isArray(runtime.rules)) {
                const runtimeRules: Record<string, string> = {};
                for (const [key, value] of Object.entries(runtime.rules as Record<string, unknown>))
                    if (typeof value === 'string' && G.ModManifest.describe(key)) runtimeRules[key] = value;
            applyRuleValues(out, runtimeRules);
            }
            if (Array.isArray(runtime.metrics) && runtime.metrics.some(row => row?.scope === 'cells')) out.modCells = true;
            if (runtime.programs !== undefined || hooks.length) {
                if(runtime.programs!==undefined&&!Array.isArray(runtime.programs))throw Error('公式列表无效');
                applyPrograms(out, [...hooks,...(runtime.programs??[])], !!(st.earthReference || st.terrainInput || st.creation));
                if (hooks.length || (Array.isArray(runtime.programs) && runtime.programs.length)) out.hasModPrograms = true;
            }
            applyRuntimeModifiers(out, runtime.modifiers);
            if (Array.isArray(runtime.libraries))
                for (const raw of runtime.libraries) {
                    if (!raw || typeof raw !== 'object') continue;
                    const { kind, ...entry } = raw as { kind?: unknown; id?: unknown };
                    if (kind !== 'culture' && kind !== 'religion' && kind !== 'species') continue;
                    const key = kind === 'culture' ? 'customLibraries' : kind === 'religion' ? 'customReligions' : 'speciesLibraries';
                    const existing = out[key] ?? (kind === 'species' ? [G.HumanRules.SPECIES[0]] : []);
                    if (existing.some((d: { id: string }) => d.id === entry.id)) throw Error('世界资料 ID 重复 ' + String(entry.id));
                    out[key] = [...existing, JSON.parse(JSON.stringify(entry))];
                }
            if (Array.isArray(runtime.periods) && runtime.periods.length)
                out.historyPeriods = [...(out.historyPeriods ?? []), ...runtime.periods];
            if (Array.isArray(runtime.regions) && runtime.regions.length)
                out.regionRules = [...(out.regionRules ?? []), ...runtime.regions];
            if (Array.isArray(runtime.terrainPatches) && runtime.terrainPatches.length) {
                const tp = (G as typeof globalThis & { TerrainPatches?: { validate(raw: unknown): readonly { x: number; y: number; radius: number; delta: number }[] } }).TerrainPatches;
                if (!tp) throw Error('地形补丁需要 terrain-patches.js');
                const patches = runtime.terrainPatches.map((raw) => {
                    const p = (raw ?? {}) as { x?: unknown; y?: unknown; radius?: unknown; delta?: unknown };
                    return { x: p.x, y: p.y, radius: p.radius, delta: p.delta };
                });
                if (patches.some((p) => p.x === undefined)) throw Error('地形补丁数据无效');
                out.terrainPatches = tp.validate(patches);
            }
        }
        if(G.PlanetMods){
            out.codeMount=G.PlanetMods.key;
            out.hasModPrograms=true;
            out.systemState=structuredClone(st.systemState??{});
            G.PlanetMods.run('config',{state:st,cfg:out});
        }
        return out;
    }
    // 声明式规则与运行时事务写入共用同一张表，避免两边字段映射漂移。
    const channelFields = (): Readonly<Record<string, string>> => G.ModManifest.channelFields;
    function applyRuleValues(out: Record<string, unknown>, rules: Record<string, string>) {
        for (const [key, field] of Object.entries(channelFields())) {
            const value = rules[key];
            if (typeof value !== 'string' || value === '') continue;
            const spec = G.ModManifest.describe(key);
            if (!spec || !spec.validate(value)) throw Error('运行时规则值无效 ' + key);
            out[field] = spec.type === 'number' ? Number(value) : value;
        }
    }
    // History workers evaluate these keys against simulation time, including default multipliers.
    const historyKeys = new Set(['history.birthRate', 'culture.assimilation', 'religion.spread',
        'history.famine', 'history.unrest', 'history.revolt']);
    const modifierDefaults: Readonly<Record<string, number>> = Object.freeze({
        soilExponent: 0.78, irrigationGain: 1, floodPenalty: 0.12, capitalWeight: 1.6, metroWeight: 3.2,
        townWeight: 0.55, foodDaily: 2100, habitatExponent: 1.1, wonderFrequency: 1, wonderRetention: 1,
        channelThreshold: 1, plateSpeed: 1, policyInterval: 50, builtDensity: 1, blockLength: 1, blockDepth: 1,
        projectFrequency: 1, projectDuration: 1, projectBurden: 1, empireSize: 20, republicStage: 7, foodMultiplier: 1,
        capacityBaseline: 1, temperatureOffset: 0, precipitationMultiplier: 1, fertilityMultiplier: 1, storeysScale: 1,
        coverageScale: 1, lotFrontScale: 1
    });
    // World-scoped modifiers are evaluated on top of explicit runtime rules at cfg build time.
    // Each modifier targets a numeric runtime rule key and transforms its cfg field (in declaration order).
    function applyPrograms(out: Record<string, unknown>, raw: unknown, fixedTerrain: boolean) {
        const api = G.ModManifest as {
            programs(raw:unknown):{key:string;owner:string;code:(string|number)[]}[];
            compilePrograms(raw:unknown):Record<string,(...values:number[])=>number>;
            programKeys:readonly string[];
        };
        const entries = api.programs(raw);
        if (fixedTerrain && entries.some(p=>p.key==='terrain.delta'||p.key==='geology.rotation'))
            throw Error('地形与板块公式仅支持程序生成的世界');
        const local = entries.filter(p=>api.programKeys.includes(p.key));
        if(local.length) out['modPrograms'] = local;
        const settings = api.compilePrograms(entries.filter(p=>!api.programKeys.includes(p.key)));
        const inputs = ['endYear','radius','day','tilt','land','seed'].map(name=>Number(out[name] ?? 0));
        for (const [key,run] of Object.entries(settings)) {
            const field = channelFields()[key];
            if (!field) throw Error('未映射的公式目标 '+key);
            const base = out[field] ?? modifierDefaults[field] ?? (historyKeys.has(key)?1:undefined);
            if (typeof base !== 'number' && entries.some(p=>p.key===key&&p.code.includes('base'))) throw Error('请先显式设定公式基值 '+key);
            const value = Number(run(typeof base==='number'?base:0,...inputs).toFixed(6));
            if (!G.ModManifest.describe(key)?.validate(String(value))) throw Error('公式结果超出字段范围 '+key);
            out[field]=value;
        }
    }
    function applyRuntimeModifiers(out: Record<string, unknown>, raw: unknown): void {
        if (!Array.isArray(raw)) return;
        for (const item of raw) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
            const m = item as Record<string, unknown>;
            if (m['scope'] !== 'world' || typeof m['key'] !== 'string' || typeof m['mode'] !== 'string' || typeof m['value'] !== 'number' || !Number.isFinite(m['value'])) continue;
            if (historyKeys.has(m['key'])) continue;
            const field = channelFields()[m['key']];
            if (!field) continue;

            const year = typeof out['endYear'] === 'number' ? out['endYear'] : null;
            if (year !== null) {
                if (typeof m['fromYear'] === 'number' && year < m['fromYear']) continue;
                if (typeof m['untilYear'] === 'number' && year > m['untilYear']) continue;
            }
            const cur = out[field] ?? (m['mode'] === 'set' ? m['value'] : modifierDefaults[field]);
            if (typeof cur !== 'number' || !Number.isFinite(cur)) throw Error('修正器需要显式基值 ' + m['key']);
            let v = cur;
            if (m['mode'] === 'add') v = cur + m['value'];
            else if (m['mode'] === 'multiply') v = cur * m['value'];
            else if (m['mode'] === 'set') v = m['value'];
            else if (m['mode'] === 'min') v = Math.min(cur, m['value']);
            else if (m['mode'] === 'max') v = Math.max(cur, m['value']);
            else continue;
            if (!Number.isFinite(v)) throw Error('修正结果不是有限数 ' + m['key']);
            const rounded = Number(v.toFixed(6));
            if (!G.ModManifest.describe(m['key'])?.validate(String(rounded))) throw Error('修正后数值超出规则范围 ' + m['key']);
            out[field] = rounded;
        }
        // Workers receive only bounds derived from the trusted rule table.
        const copied: Record<string, unknown>[] = JSON.parse(JSON.stringify(raw));
        for (const entry of copied) {
            if (!entry || typeof entry !== 'object') continue;
            delete entry['min'];
            delete entry['max'];
            if (typeof entry['key'] !== 'string') continue;
            const spec = G.ModManifest.describe(entry['key']) as { min?: number; max?: number } | undefined;
            if (spec?.min !== undefined && spec.max !== undefined) {
                entry['min'] = spec.min;
                entry['max'] = spec.max;
            }
        }
        out['modifiers'] = copied;
    }
    function gridFor(radiusKm: number) { const k = Math.round(2 * Math.PI * radiusKm / 18.48 / 544); return 544 * Math.max(2, Math.min(5, k)); }
    function gridOf(st: any) { const r = st.custom && st.custom.radius && st.custom.radius.on && isFinite(+st.custom.radius.v.radiusKm) ? +st.custom.radius.v.radiusKm : +st.a.radius; const W = st.res || gridFor(r); return { W, H: W / 2, km: 2 * Math.PI * r / W }; }
    function mulberry(a: number) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    // 对库快照做稳定摘要；对象键顺序不影响结果，数组顺序仍然有意义。
    function libraryDigest(st: any) {
        if (!st.libs && !st.rlibs && !st.slibs && st.requiresLibraries)
            return st.requiresLibraries;
        function stable(value: any): string {
            if (Array.isArray(value))
                return '[' + value.map(stable).join(',') + ']';
            if (value && typeof value === 'object')
                return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
            return JSON.stringify(value === undefined ? null : value);
        }
        const data = stable({ ...(st.codeMount ? {codeMount:st.codeMount,systemState:st.systemState} : {}), ...(st.modLock ? {modLock:st.modLock} : {}), ...(st.modSnapshot?.length ? { modSnapshot: st.modSnapshot } : {}), ...(st.modRuntime ? { modRuntime: st.modRuntime } : {}), engine: VERSION, rules: G.HumanRules.VERSION, libs: st.libs || null, rlibs: st.rlibs || null, slibs: st.slibs || null, ...(st.rivers?.length ? { rivers: st.rivers } : {}), terrain: st.terrainInput || null, creation: st.creation ? { pack: st.creation.pack.hash, rev: st.creation.rev, ...(st.creation.recomputeAutoHuman ? { recomputeAutoHuman: true } : {}), ...(st.creation.partial ? { partial: true } : {}) } : null, ...(st.humanEdit ? { humanEdit: { pack: st.humanEdit.pack.hash, rev: st.humanEdit.rev, ...(st.humanEdit.partial ? { partial: true } : {}) } } : {}), military: G.Military.validateRules(st.militaryRules) });
        let a = 2166136261, b = 2246822519;
        for (let i = 0; i < data.length; i++) {
            const n = data.charCodeAt(i);
            a = Math.imul(a ^ n, 16777619);
            b = Math.imul(b ^ n, 16777619);
        }
        return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
    }
    // URL：#w=<答案串>&s=<种子>&r=<分辨率>&x=<附加>
    // 瓦片缓存键与分享链接分离：个人地球的分享键固定不变，但种子/重摇/编辑一变，
    // 旧像素必须失效，故瓦片键走普通编码（种子 s、重摇 x 段、编辑摘要 h 全在内）。
    function tileKey(st: any) {
        return st.earthReference === true ? 'earth:' + encode({ ...st, earthReference: false }) : encode(st);
    }
    function popRangeBounds(st: { a?: Record<string, string>; popLo?: unknown; popHi?: unknown }): [number, number] {
        const eraIdx = ({ A: 0, B: 1, C: 2 } as Record<string, number>)[st?.a?.['era'] || 'B'] ?? 1;
        const range = ERA_RANGE[eraIdx] || ERA_RANGE[1];
        const rawLo = st.popLo !== null && st.popLo !== undefined && st.popLo !== '' ? Number(st.popLo) : NaN;
        const rawHi = st.popHi !== null && st.popHi !== undefined && st.popHi !== '' ? Number(st.popHi) : NaN;
        const lo = Number.isFinite(rawLo) ? Math.max(range[0], Math.min(range[1], rawLo)) : range[0];
        const hi = Number.isFinite(rawHi) ? Math.max(lo, Math.min(range[1], rawHi)) : range[1];
        return [lo, hi];
    }
    function encode(st: any): string {
        if (st.earthReference === true) return st.codeMount ? 'mod-earth:'+st.codeMount+':'+encode({...st,earthReference:false}) : G.BuiltinEarth.record.key;
        const ans = Q.map(q => q.o.findIndex(o => o[0] === st.a[q.id])).join('');
        const cj = (Object.entries(st.custom || {}) as [string, { on?: boolean; v?: Record<string, unknown> }][]).filter(([, o]) => o.on).map(([q, o]) => q + ':' + Object.entries(o.v || {}).map(([k, v]) => k + '=' + v).join(',')).join(';');
        const poiP = normalizePoi(st.poi);
        const poiTag = Object.keys(POI_DEFAULTS).some(k => poiP[k] !== POI_DEFAULTS[k])
            ? 'w' + [poiP['workScale'], poiP['wonderDensity'], poiP['wonderSurvival'], poiP['wonderMyth']].join('-') : '';
        const popTag = st.popMode === 'range' ? (() => { const [lo, hi] = popRangeBounds(st); return `p${lo}-${hi}`; })() : '';
        const x = [cj ? 'u' + encodeURIComponent(cj) : '', popTag, st.climateCustom ? `c${st.tempBias}_${st.moisture}` : '', (r => Object.keys(r).length ? 'g' + ROLL_KEYS.filter(k => k !== 'm' || r['m']).map(k => r[k] || 0).join('-') : '')(rollsOf(st)), (sr => Object.keys(sr).length ? 'm' + Object.entries(sr).map(([k, v]) => k + ':' + v).join(',') : '')(soloRollsOf(st)), poiTag].filter(Boolean).join('~');
        const q = new URLSearchParams({ w: ans, s: st.seed });
        if (st.res)
            q.set('r', st.res);
        if (st.tv >= 2)
            q.set('v', String(st.tv));
        if (st.sv >= 1)
            q.set('o', String(st.sv));
        if (st.cv >= 2)
            q.set('k', String(st.cv));
        if (st.hv >= 2)
            q.set('y', String(st.hv));
        if (x)
            q.set('x', x);
        if (st.magic)
            q.set('m', G.MagicSettings.encode(st.magic));
        q.set('h', libraryDigest(st));
        return q.toString();
    }
    function decode(hash: string) {
        const q = new URLSearchParams(hash.replace(/^#/, ''));
        const ans = q.get('w'), seedText = q.get('s'), digest = q.get('h');
        if (!ans || ans.length !== Q.length || !/^[0-9]+$/.test(ans) || !/^-?\d+$/.test(seedText || '') || !/^[0-9a-f]{16}$/.test(digest || ''))
            return null;
        const seed = Number(seedText);
        if (!Number.isInteger(seed) || seed < -2147483648 || seed > 2147483647)
            return null;
        const st: any = defaults();
        for (let i = 0; i < ans.length; i++) {
            const opt = Q[i].o[Number(ans[i])];
            if (!opt)
                return null;
            st.a[Q[i].id] = opt[0];
        }
        st.seed = seed;
        st.tv = 1; // 没有 v 参数的链接与存档键来自旧版地形规则
        if (q.has('v')) {
            const v = Number(q.get('v'));
            if (v === 1 || !TERRAIN_VERSIONS.includes(v))
                return null;
            st.tv = v;
        }
        delete st.sv; // 没有 o 参数：1.6.3 以前的世界，农业潜力不计土壤
        if (q.has('o')) {
            const sv = Number(q.get('o'));
            if (!SOIL_VERSIONS.includes(sv))
                return null;
            st.sv = sv;
        }
        delete st.hv; // 没有 y 参数：1.6.5 以前的世界，人口、城市与列国史按原规则
        if (q.has('y')) {
            const hvNum = Number(q.get('y'));
            if (!Number.isInteger(hvNum) || hvNum < HISTORY_V_MIN || hvNum > HISTORY_V)
                return null;
            st.hv = hvNum;
        }
        delete st.cv;
        if (q.has('k')) {
            const version = Number(q.get('k'));
            if (!CLIMATE_VERSIONS.includes(version))
                return null;
            st.cv = version;
        }
        if (q.has('r')) {
            const r = Number(q.get('r'));
            if (!GRID_WIDTHS.includes(r))
                return null;
            st.res = r;
        }
        st.requiresLibraries = digest;
        if (q.has('m')) {
            try {
                st.magic = G.MagicSettings.decode(q.get('m'));
            } catch {
                return null;
            }
        }
        for (const part of (q.get('x') || '').split('~')) {
            if (part[0] === 'u') {
                let decodedCustom = '';
                try {
                    decodedCustom = decodeURIComponent(part.slice(1));
                } catch {
                    return null;
                }
                st.custom = {};
                for (const seg of decodedCustom.split(';')) {
                    const [q, kv] = seg.split(':');
                    if (!q || q === '__proto__' || q === 'constructor' || q === 'prototype' || !Object.hasOwn(CUSTOM, q))
                        continue;
                    const v: Record<string, number> = {};
                    const specs = CUSTOM[q];
                    (kv || '').split(',').forEach(p => {
                        const [k, val] = p.split('=');
                        const numVal = +val;
                        const spec = k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype'
                            ? specs.find((x: CustomFieldSpec) => x.key === k)
                            : undefined;
                        if (spec && Number.isFinite(numVal) && numVal >= spec.min && numVal <= spec.max)
                            v[k] = numVal;
                    });
                    st.custom[q] = { on: true, v };
                }
            }
            if (part[0] === 'p') {
                const [lo, hi] = part.slice(1).split('-');
                const nLo = +lo, nHi = +hi;
                if (!Number.isFinite(nLo) || !Number.isFinite(nHi) || nLo <= 0 || nHi <= 0)
                    return null;
                st.popMode = 'range';
                st.popLo = nLo;
                st.popHi = nHi;
            }
            if (part[0] === 'c') {
                const [tb, mo] = part.slice(1).split('_');
                const nTb = +tb, nMo = +mo;
                if (!Number.isFinite(nTb) || nTb < -15 || nTb > 15 || !Number.isFinite(nMo) || nMo < 0.2 || nMo > 3)
                    return null;
                st.climateCustom = true;
                st.tempBias = nTb;
                st.moisture = nMo;
            }
            if (part[0] === 'g') {
                const v = part.slice(1).split('-').map(Number);
                const r: Record<string, number> = {};
                ROLL_KEYS.forEach((k, i) => { if (Number.isInteger(v[i]) && v[i] > 0 && v[i] <= 9999)
                    r[k] = v[i]; });
                if (Object.keys(r).length)
                    st.rolls = r;
            }
            if (part[0] === 'm') {
                const sr: Record<string, number> = {};
                for (const seg of part.slice(1).split(',')) {
                    const [k, vn] = seg.split(':');
                    const n = Number(vn);
                    if (SOLO_ROLL_TOPICS.includes(k) && Number.isInteger(n) && n > 0 && n <= 9999)
                        sr[k] = n;
                }
                if (Object.keys(sr).length)
                    st.soloRolls = sr;
            }
            if (part[0] === 'w') {
                const [ws, wd, wsv, wm] = part.slice(1).split('-');
                st.poi = normalizePoi({ workScale: ws, wonderDensity: wd, wonderSurvival: wsv, wonderMyth: wm });
            }
        }
        return st;
    }
    // 选项查找：含只为旧存档保留的档位（问卷只显示 q.o）
    function optOf(q: {o:string[][]}, v: string) { return q.o.find((x: string[]) => x[0] === v) || null; }
    // 用旧存档的设置重新打开问卷时，把旧档位换成新问卷里对应的档位（重新推演会生成新世界，原存档不变）
    G.Config = { TERRAIN_V, SOIL_V, CLIMATE_V, HISTORY_V, HISTORY_V_MIN, POI_DEFAULTS, POI_OPTS, normalizePoi, validateRivers, optOf, ROLL_KEYS, SOLO_ROLL_TOPICS, rollsOf, soloRollsOf, Q, PAGES, CUSTOM, HINTS, hintOf, VERSION, APP_VERSION, verOf, verCmp, validateState, defaults, randomize, toCfg, encode, decode, tileKey, ERA_RANGE, AGE, ageLabel, CLIMATE, GRID_WIDTHS, gridFor, gridOf };
})(window);
