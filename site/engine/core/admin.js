/* 行政制度：把政权的政府组织（推演给出的 q.gov 键 + 文化库的组织风格）归成几大类，
 * 供历史时间线的“制度”图层与人文专题“行政制度”共用——一眼看出哪里行郡县、哪里行分封、哪里是游牧汗国。
 *  - 行政制（参考 CK3）：官僚按地域治民（郡县、行省、科层），官职不世袭。两条路：官僚传统的国家建省以后一直行行政制；
 *    任何文化的帝国称帝 80 年以上、建了省、疆土成过气候，也改行官僚治理；集权时代（发展阶段 ≥ 7）一律归此；
 *  - 封建制：土地与人民分封给贵族世袭领有；封建时代（阶段 6）的其余王国、帝国归此；
 *  - 氏族制：王族与宗亲各支分领土地，靠血缘与家族声望维系（伊朗、阿拉伯、草原、凯尔特等族系的王国，入主农耕之地的游牧征服者）；
 *  - 游牧制：随畜迁徙的部族联盟（左右翼、千户、库里台）；
 *  - 君主亲政：君主亲揽朝政，王畿由王室直领，外围委任总督（1.6.5.2 起与封建制分开）；
 *  - 其余：部落酋邦、城邦、共和、神权、起义政权。附庸关系是两国之间的事，不改变一国内部的制度。 */
(function (G) {
    'use strict';
    const ORDER = ['admin', 'feudal', 'clan', 'nomad', 'tribal', 'city', 'republic', 'theo', 'monarchy', 'rebel', 'unspecified'];
    const NAME = { admin: '行政制', feudal: '封建制', clan: '氏族制', nomad: '游牧制', tribal: '部落酋邦', city: '城邦制', republic: '共和制', theo: '神权制', monarchy: '君主亲政', rebel: '起义政权', unspecified: '未指定' };
    const DESC = {
        admin: '官僚按地域治民：郡县、行省与科层官僚，官员由朝廷任免、不世袭',
        feudal: '土地与人民分封给贵族世袭领有，君主通过封臣间接统治',
        clan: '王族与宗亲各支分领土地，靠血缘与家族声望维系，继承常在族中兄弟叔侄间推举',
        nomad: '随畜迁徙的部族联盟：可汗之下分左右翼与千户，大事由部族大会决定',
        tribal: '氏族长老与酋长治理，尚无常设官僚',
        city: '一城及其近郊自治，由公民大会、长老或豪族议事',
        republic: '无君主，由议会与选任的执政治理',
        theo: '教权与政权合一，祭司或教主统治',
        monarchy: '君主亲揽朝政：都城周边由王室直领，外围重镇委任总督，官职不世袭',
        rebel: '起义军控制，军营与大帐代行治理',
        unspecified: '此国的行政制度尚未设定'
    };
    const COL = { admin: [36, 92, 176], feudal: [186, 72, 52], clan: [58, 128, 58], nomad: [150, 160, 56], tribal: [190, 156, 108], city: [232, 160, 40], republic: [34, 150, 140], theo: [128, 72, 168], monarchy: [188, 132, 36], rebel: [200, 40, 32], unspecified: [212, 205, 190] };
    // 推演的政府组织键 → 制度类；king / empire 看组织风格
    function classOf(key, style) {
        switch (key) {
            case 'central': return 'admin';
            case 'feudal': return 'feudal';
            case 'clan': return 'clan';
            case 'king':
            case 'empire': return style === 'bureaucratic' ? 'admin' : style === 'feudal' ? 'feudal' : 'monarchy';
            case 'nomad': return 'nomad';
            case 'chief': return 'tribal';
            case 'city': return 'city';
            case 'republic': return 'republic';
            case 'theo': return 'theo';
            case 'vassal': return style === 'bureaucratic' ? 'admin' : style === 'feudal' ? 'feudal' : 'monarchy';
            case 'rebel': return 'rebel';
            case 'colony': return 'admin';
            default: return style === 'bureaucratic' ? 'admin' : style === 'tribal' ? 'tribal' : style === 'feudal' ? 'feudal' : 'monarchy';
        }
    }
    // 现在的国家：优先用推演终局的政府组织键，旧数据按政体推断
    const REGIME_KEY = { clan: 'clan', theo: 'theo', republic: 'republic', nomad: 'nomad', vassal: 'vassal', city: 'city', chief: 'chief', central: 'central', feudal: 'feudal', monarchy: 'king' };
    function classOfCountry(k) {
        if (!k)
            return 'feudal';
        if (k.form === 'unspecified' && !k.govKey)
            return 'unspecified';
        let key = k.govKey;
        if (!key)
            key = REGIME_KEY[k.regime] || (k.regime === 'monarchy' ? (k.imperial ? 'empire' : 'king') : ({ nomadic: 'nomad', chiefdom: 'chief', cityRepublic: 'city', republic: 'republic', league: 'chief', empire: 'empire', theocracy: 'theo', vassal: 'vassal' }[k.form] || 'king'));
        return classOf(key, k.govStyle);
    }
    G.AdminSys = { ORDER, NAME, DESC, COL, classOf, classOfCountry };
})(typeof self !== 'undefined' ? self : this);
