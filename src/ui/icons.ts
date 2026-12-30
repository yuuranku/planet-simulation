/* 地图符号 · 舆图式（界面焕新版）
 * 参考：罗洪先《广舆图》（1555）卷首图例——府从□、州从◇、县从○、驿从△、卫从■——中国最早成体系的地图图例；
 *       现代简洁用圆点标城，其余风格以平面“方城”表示城郭，按行政等级由小到大、由实到框：
 *         小聚落 △ 驿 · 城镇 ■ 实心小方 · 城市 □ 方城 · 大都会 回 府城 · 都城 朱印（红底白框的方印）· 古城 赭色缺角方城；
 *       要塞画成带雉堞与拱门的城堡，关隘为“墙中开门”，废弃旧关为只剩四角的残垣；
 *       圣城为紫色光轮；遗迹、摇篮、圣地、思潮为六角形徽章（白色图形画在类别色上）。
 * 画布用 draw*()，图例用 svg*()，两边画出来一模一样。 */
(function (G: any) {
    'use strict';
    const INK = '#2a2622', RED = '#b8322a', SEL = '#1a73e8', OLD_FILL = '#f3e6c9', OLD_INK = '#8a6236', RUIN = '#6f6150', HOLY = '#7a3fc0', PAPER = '#fffdf7';
    // 24×24 视框的白色图形：s = 描线，其余为填充（evenodd 挖空）
    const GLYPH: Record<string, { d: string; s?: number; lit?: string; shine?: string }> = {
        holy: { d: 'M12 2.5 21 8H3Z M5 9.5h2.4v8H5Z M10.8 9.5h2.4v8h-2.4Z M16.6 9.5H19v8h-2.4Z M3 18.8h18V21H3Z' }, // 神殿：圣地
        mountain: { d: 'M1.5 20.5 9 6.5l3.6 6.2L15.5 8l7 12.5Z M9 6.5l2 3.5-2-.9-2 .9Z' }, // 山峰：圣山
        tomb: { d: 'M6 21.5V10a6 6 0 0 1 12 0v11.5Z M11 9h2v3h3v2h-3v5h-2v-5H8v-2h3Z' }, // 带十字的墓碑：圣墓
        siege: { d: 'M2.5 21.5v-11h3v2.5h3v-2.5h3v2.5h3v-2.5h3v2.5h3v-2.5h3v11Z M12.6 12.5l-2.2 3.2 2.6 1.8-1.8 4h1.9l2-4.3-2.5-1.7 2-3Z' }, // 裂开的城墙：围城
        battle: { s: 1, d: 'M5 5 18.5 18.5 M19 5 5.5 18.5 M14.5 20.5l6-6 M3.5 14.5l6 6 M15 6l3-3 M9 6 6 3' }, // 交叉的双剑：古战场
        burned: { d: 'M12.5 2c1.2 4 6 6.2 6 12a6.5 6.5 0 0 1-13 0c0-3.2 2-4.8 3.2-6.6.2 2.2 1.3 3.4 2.6 3.6-.6-3.6.4-6.4 1.2-9Z' }, // 火焰：毁于战火
        fort: { d: 'M4.5 21.5V9.2L3 7.6V3.5h3.2v2h2.3v-2h2.3v2h1.4v-2h2.3v2h2.3v-2H21v4.1l-1.5 1.6v12.3Z M9.6 21.5v-4.3a2.4 2.4 0 0 1 4.8 0v4.3Z M7.2 11.4h2v3h-2Z M14.8 11.4h2v3h-2Z' }, // 城堡：雉堞、箭窗与拱门（关塞、要塞）
        revolt: { d: 'M4.5 2.5h2.2v19H4.5Z M6.7 3.5h13l-3.3 4.3 3.3 4.3h-13Z' }, // 旗帜：起事处
        ruin: { d: 'M3 3h6v2.4H5.4V9H3Z M15 3h6v6h-2.4V5.4H15Z M3 15h2.4v3.6H9V21H3Z M18.6 15H21v6h-6v-2.4h3.6Z M10.5 10.5h3v3h-3Z' }, // 残垣：古城废墟
        capital: { d: 'M3 3h18v18H3Z M6.5 6.5v11h11v-11Z M9.5 9.5h5v5h-5Z' }, // 回字方印：古都
        mausoleum: { d: 'M12 2.5 22.5 21H1.5Z M6.6 15.2h10.8v1.5H6.6Z M9.2 10.6h5.6v1.4H9.2Z' }, // 金字塔：帝王陵
        cradle: { d: 'M11 21.5V12h2v9.5Z M12 13.5C12 8.3 8.3 5.6 3.5 6.3 3.6 11 7.3 13.8 12 13.5Z M12 11.5c0-5.2 3.7-7.9 8.5-7.2-.1 4.7-3.8 7.5-8.5 7.2Z' }, // 嫩芽：文明摇篮
        idea: { d: 'M11 6.6C8.9 5.2 6.2 4.7 2.5 5v13.4c3.6-.3 6.3.2 8.5 1.6Z M13 6.6c2.1-1.4 4.8-1.9 8.5-1.6v13.4c-3.6-.3-6.3.2-8.5 1.6Z' }, // 翻开的书：思潮发源
        // 以檐线、门洞和受光面区分母体。轮廓控制在 24 格内，缩至地图尺寸仍有一整像素的开口。
        wCity: { d: 'M1 21V9L5 5L8 8V6L12 1L16 6V8L19 5L23 9V21H15V17A3 3 0 0 0 9 17V21Z',
            lit: 'M3 10H7V18H3Z M10 7H14V12H10Z M17 10H21V18H17Z' },
        wPalace: { d: 'M12 1L18 6L21 5L19 9H5L3 5L6 6Z M5 10H19L23 14H21V22H14V16H10V22H3V14H1Z',
            lit: 'M6 7L12 3L18 7Z M3 14L7 11H17L21 14Z M5 16H8V20H5Z M16 16H19V20H16Z' },
        wSanctuary: { d: 'M2 22V19H4V12H2Q3 5 10 4L12 1L14 4Q21 5 22 12H20V19H22V22Z M10 13V19H14V13Z',
            lit: 'M5 10Q6 5 13 5L11 10Z M6 13H8V19H6Z M16 13H18V19H16Z' },
        wTomb: { d: 'M2 18Q2 8 10 7V2H14V7Q22 8 22 18H23V21H1V18Z M10 13H14V19H10Z',
            lit: 'M4 16Q5 8 15 9L8 14V17Z' },
        wTower: { d: 'M9 22L6 22L8 17L3 15L9 12L5 10L10 7L7 6L12 1L17 6L14 7L19 10L15 12L21 15L16 17L18 22H14V18H10V22Z',
            lit: 'M7 15L12 12L17 15Z M8 10L12 8L16 10Z' },
        wMonument: { d: 'M14 1L16 4L14 8L20 9L22 17L18 18L16 13L17 19H20V23H4V19H7L8 12L3 9L2 1H5L7 6L10 7L9 3Z',
            lit: 'M10 9L16 10L9 18Z M6 20H18V21.5H6Z' },
        wGarden: { d: 'M3 9Q2 4 7 5Q10 0 14 4Q20 1 20 8Q25 13 14 13V15H20V18H23V22H1V18H4V15H10V13Q0 14 3 9Z',
            lit: 'M5 10Q7 4 14 6L9 10Z M6 16H18V18H6Z M3 19H21V20.5H3Z' },
        wHarbor: { d: 'M8 6L12 1L16 6V10L18 19L22 22H2L6 19L8 10Z M1 4L6 7L1 10Z M23 4L18 7L23 10Z',
            lit: 'M10 6H14V9H10Z M10 11H14L8 19Z' },
        wMarket: { d: 'M2 5H22L24 11L22 14V22H14V15H10V22H2V14L0 11Z',
            lit: 'M4 7H7L6 12H2Z M10 7H14V12H10Z M17 7H20L22 12H18Z M4 15H8V19H4Z M16 15H20V19H16Z' },
        wAcademy: { d: 'M1 9L12 2L23 9V11H1Z M3 13H7V19H10V13H14V19H17V13H21V19H23V22H1V19H3Z',
            lit: 'M5 9L12 5L19 9Z' },
        wArena: { d: 'M1 9C1 1 23 1 23 9V17C23 24 1 24 1 17Z M5 9C5 12 19 12 19 9C19 6 5 6 5 9Z',
            lit: 'M4 13L7 14V19L4 17Z M10 15H14V20H10Z M17 14L20 13V17L17 19Z' },
        wFort: { d: 'M1 4H4V7H6V4H9V10H15V4H18V7H20V4H23V22H15V17A3 3 0 0 0 9 17V22H1Z',
            lit: 'M3 9H7V19H3Z M17 9H21V19H17Z' },
        wBridge: { d: 'M1 10Q12 3 23 10V21H19A7 7 0 0 0 5 21H1Z',
            lit: 'M2 11Q12 5 22 11L22 14Q12 8 2 14Z' },
        // 具有独特轮廓的原型共用母体规则，但在地图上单独刻绘。
        'w:tomb-pyramid': { d: 'M0 20L10 2L24 19L14 23Z', lit: 'M2.5 18.8L10 5L12.2 20.5Z' },
        'w:tomb-dolmen': { d: 'M1 5L18 3L23 5V10L2 11Z M4 12H9L8 22H3Z M15 12H20L21 22H16Z',
            lit: 'M3 6L18 4L21 6L4 8Z' },
        'w:sanc-ziggurat': { d: 'M1 22V17H4V12H7V7H9V2H15V7H17V12H20V17H23V22Z',
            lit: 'M11 7H13L15 21H9Z M6 13H9V15H6Z M15 13H18V15H15Z' },
        'w:sanc-henge': { d: 'M0 10L5 7L6 20H1Z M7 5L19 3L20 8H7Z M8 9H12V21H8Z M16 9H20L21 21H16Z',
            lit: 'M8 6L18 4V6Z M17 10H19V18H17Z' },
        'w:tower-leaning': { d: 'M4 22L5 18L10 5L13 2L21 5L17 16L16 22Z',
            lit: 'M11 6L18 8L17 10L10 8Z M9 11L16 13L15 15L8 13Z M7 16L14 18V20L6 18Z' },
        'w:tower-clock': { d: 'M6 22V9H4L12 1L20 9H18V22Z', lit: 'M12 10A4 4 0 1 0 16 14L12 14Z' },
        'w:monu-arch': { d: 'M2 22V6H5V3H19V6H22V22H16V15A4 4 0 0 0 8 15V22Z',
            lit: 'M4 7H20V9H4Z M4 12H6V20H4Z M18 12H20V20H18Z' },
        'w:acad-library': { d: 'M1 4Q5 2 12 6Q19 2 23 4V20Q19 19 12 22Q5 19 1 20Z',
            lit: 'M3 6Q7 6 11 8V19Q7 17 3 17Z M14 8L21 6V9L14 11Z' },
        'w:fort-star': { d: 'M12 0L16 6L23 7L20 13L22 21L14 19L9 23L6 18L0 16L5 10L4 3L9 6Z',
            lit: 'M12 5L15 9L19 10L16 14L16 17L9 16L6 13L9 10Z' },
        'w:bridge-gate': { d: 'M0 6L4 7L12 3L20 7L24 6L22 11H20V22H16V15H8V22H4V11H2Z',
            lit: 'M3 9L12 5L21 9Z M6 12H18V13H6Z' },
        'w:city-floating': { d: 'M1 13H4V7L8 10V5L12 0L16 5V10L20 7V13H23L18 18L16 17L12 24L9 18L6 19Z',
            lit: 'M10 6H14V12H10Z M4 14H19L10 17Z' },
        // 城镇营造、地质胜景与大范围魔法地形。
        'w:market-grain': { d: 'M2 9L7 4L12 9L17 4L22 9V18H24V22H0V18H2Z',
            lit: 'M4 10H10V12H4ZM14 10H20V12H14ZM6 14H8V18H6ZM16 14H18V18H16Z' },
        'w:arena-moot': { d: 'M11 1H20L16 4L20 7H13V9L23 18V22H1V18L11 9Z',
            lit: 'M12 11L7 19H17ZM3 18H6V21H3Z' },
        'w:monument-stepwell': { d: 'M1 2H23V9H20V14H17V19H14V23H10V19H7V14H4V9H1Z',
            lit: 'M4 5H20V7H4ZM7 10H17V12H7ZM10 15H14V17H10Z' },
        'w:market-kilns': { d: 'M1 21V16Q1 11 5 10V6H9V11L12 13V8H16V2H20V10Q23 12 23 21Z',
            lit: 'M4 19Q5 11 9 19ZM14 18L18 10L20 18Z' },
        'w:arena-crescent': { d: 'M1 10Q12 -3 23 10V19H17A5 5 0 0 0 7 19H1Z',
            lit: 'M3 11Q12 1 21 11L20 13Q12 5 4 13Z' },
        'w:harbor-salt': { d: 'M0 13L6 4L10 10L15 1L24 13L12 23Z',
            lit: 'M3 13H21L12 20ZM15 4L15 11H11Z' },
        'w:arena-horses': { d: 'M1 16V8L8 2H17L23 8V16L17 22H8ZM5 14L9 17H15L19 14V10L15 7H9L5 10Z',
            lit: 'M9 9H15L17 12L14 15H8L7 12Z' },
        'w:academy-senate': { d: 'M1 6H6V12Q12 21 18 12V6H23V13Q12 30 1 13ZM9 1H15V10H9Z',
            lit: 'M3 8H5V12H3ZM19 8H21V12H19ZM11 3H13V7H11Z' },
        'w:tomb-longboat': { d: 'M1 4L6 9H18L21 3L24 5L21 12L17 16L23 21H1L7 16L3 12Z',
            lit: 'M5 11H20L15 14H8ZM7 19H17L12 17Z' },
        'w:academy-print': { d: 'M1 2H23V6H20V19H23V22H1V19H4V6H1ZM7 6V18H17V6ZM10 6H14V10H16V14H8V10H10Z',
            lit: 'M9 16H15V18H9Z' },
        'w:market-dye': { d: 'M3 1H21V7L19 6L16 12L13 9L11 11L8 6L5 9H3ZM1 17A6 5 0 1 1 13 17A6 5 0 1 1 1 17M13 17A5 5 0 1 1 23 17A5 5 0 1 1 13 17',
            lit: 'M4 16H10V18H4ZM15 16H21V18H15Z' },
        'w:monument-mills': { d: 'M9 9L3 5L7 1L12 8L17 1L21 5L15 10L22 15L19 18L15 14L17 22H7L9 14L4 18L1 14Z',
            lit: 'M10 10L12 8L14 10L12 12ZM11 16H13V21H11Z' },
        'n:nat-pinnacles': { d: 'M1 22L4 6L7 13L11 1L14 16L18 4L23 22Z',
            lit: 'M10 8L8 20H11ZM18 12L16 21H19Z' },
        'n:nat-arches': { d: 'M0 18L1 6L7 3L14 7L19 5L23 10V19H20Q18 8 15 19H11Q7 4 4 18Z',
            lit: 'M3 8L7 5L10 8L6 7ZM14 9L19 7L21 10Z' },
        'n:nat-travertine': { d: 'M2 7Q2 1 13 2Q23 3 18 10Q25 11 22 15Q25 22 13 23Q2 23 1 19L4 15Q-2 12 2 7Z',
            lit: 'M5 6Q9 4 16 6Q11 9 5 6ZM4 12H20Q11 16 4 12ZM5 18H21Q15 22 5 18Z' },
        'n:nat-mangrove': { d: 'M1 12Q0 5 6 6Q10 -2 16 4Q23 4 23 11L16 14L22 22L13 17L11 23L8 17L1 22L6 14Z',
            lit: 'M4 10L10 5L15 7L10 8L9 13Z' },
        'n:nat-dunes': { d: 'M0 18Q11 1 22 5Q11 10 24 18L15 21L9 18L3 21Z',
            lit: 'M4 17Q9 10 15 8L10 15L18 18L9 16Z' },
        'n:nat-sinkholes': { d: 'M1 4L20 1L23 16L8 23L2 15Z',
            lit: 'M4 8Q6 3 11 6Q10 11 4 8ZM12 11Q17 6 20 11Q16 14 12 11ZM7 17Q9 12 14 15Q12 20 7 17Z' },
        'n:nat-smokers': { d: 'M2 22L4 10H8L9 15L12 5H16L17 14L21 10L23 22ZM11 3Q17 -2 22 3L17 5Z',
            lit: 'M5 12H7V20H5ZM13 8H15V20H13ZM19 16H21V20H19Z' },
        'n:nat-icefjord': { d: 'M0 17L3 3L8 6L11 1L18 6L21 4L24 16L16 18L10 16L6 20ZM12 21L20 19L21 22H15Z',
            lit: 'M5 7L8 8L9 16L5 14ZM12 4L16 8L14 15Z' },
        'w:magic-windsails': { d: 'M1 17L6 4L9 13L14 0L17 13L20 5L23 17L13 22Z',
            lit: 'M5 14L6 9L7 15ZM13 5L11 16H15ZM5 18H20L13 20Z' },
        'w:magic-mirrors': { d: 'M2 18L0 8L7 12L5 2L11 7L14 0L17 9L23 6L20 18L12 22Z',
            lit: 'M4 13L8 14L11 18ZM10 7L14 12L12 17ZM15 17L20 11L18 16Z' },
        'w:magic-dream': { d: 'M12 22Q0 21 2 12L4 5L7 8Q10 -3 16 6L17 9L21 6Q26 21 12 22Z',
            lit: 'M12 4Q5 12 12 19Q18 11 12 4ZM4 12L8 18L4 16Z' },
        'w:magic-seasons': { d: 'M2 6L8 1L12 4L17 1L23 6L20 12L22 18L16 23L12 20L6 23L1 18L4 12Z',
            lit: 'M6 5L11 9L10 11H5ZM14 5H19L15 11H13ZM5 15L11 13L8 19ZM14 14L20 15L16 20Z' },
        'w:magic-echo': { d: 'M0 20L1 8L4 12L7 3L11 11L17 1L18 11L23 7L21 20Z',
            lit: 'M4 16Q12 7 20 16L18 18Q12 12 6 18Z' },
        'w:magic-blades': { d: 'M2 22L3 17H7L2 9V2L8 6L12 13L15 8L16 1L22 6L18 13L14 17H21L23 22Z',
            lit: 'M5 6L11 15L9 16ZM18 6L19 8L14 14ZM6 19H18V20H6Z' },
        'n:magic-skywater': { d: 'M0 13Q4 1 12 7Q18 11 24 3L22 11L18 14V23L14 20V13L10 12V19L7 22L6 12Z',
            lit: 'M3 10Q6 4 13 9L21 8L16 12Q9 7 3 10Z' },
        'n:magic-tortoise': { d: 'M1 13L4 8L2 4L9 5L16 4L19 10L23 9L24 13L19 15L18 21L13 18L6 19L2 22L4 15Z',
            lit: 'M6 9L11 6L14 11L11 15L6 13ZM13 6L17 8L18 12L16 14Z' },
        'n:magic-tidewall': { d: 'M0 20Q8 18 5 11Q4 1 17 1L22 7Q10 3 17 14L23 19L23 22H1Z',
            lit: 'M7 18Q12 12 9 8Q12 4 15 4Q10 9 15 16L18 18Z' },
        'n:magic-amber': { d: 'M2 17L4 7L12 0L21 6L23 17L14 23L6 21Z',
            lit: 'M11 5L6 13H9L5 17H12ZM14 4L19 9L20 14L15 18Z' },
        'n:magic-veil': { d: 'M1 4L7 7L13 2L23 5L20 21L13 17L6 22L3 14Z',
            lit: 'M4 7L7 9L6 18ZM10 8L14 4L12 15ZM16 6L20 7L19 17Z' },
        'n:magic-belfry': { d: 'M1 6L6 2L10 4L13 1L17 5L22 2L19 10L20 14L23 18H1L5 13L6 10ZM9 20H15L13 23H11Z',
            lit: 'M9 7L14 5L10 14H7ZM5 15H19V17H5Z' },
        'w:harbor-slips': { d: 'M2 1H22V20H19V8H16V22H13V8H10V20H7V8H5V17H2Z',
            lit: 'M4 3H20V5H4ZM8 11L9 16H8ZM14 12L15 18H14Z' },
        'w:harbor-tidewheels': { d: 'M0 19V12L6 6L12 11L17 3L24 8V19L17 23L11 19L7 22Z',
            lit: 'M2 15L6 11L10 15L6 19ZM13 14L18 9L22 14L18 19Z' },
        'w:harbor-haulway': { d: 'M0 19L7 8L10 7V1H14V6H21L17 12H13L22 20H17L10 13L5 21Z',
            lit: 'M4 17L10 9L12 10L8 15ZM14 8H18L16 10Z' },
        'w:harbor-ropes': { d: 'M1 5H5V10L9 7L15 9L19 7V4H23V21H19V15L14 17L8 15L5 18V21H1Z',
            lit: 'M3 14L9 10L15 12L21 9V12L15 15L9 13L3 17Z' },
        'w:market-barges': { d: 'M0 14H3V7L7 3L11 7V14L14 17L9 21H4ZM13 11V5L17 1L21 5V11H24L20 16H16L11 11Z',
            lit: 'M5 8H9V12H5ZM15 6H19V9H15ZM3 16H10L6 18Z' },
        'w:magic-whales': { d: 'M2 7L8 2L18 3L23 11L17 14L13 13L16 22H6L10 14L4 13Z',
            lit: 'M6 6L11 12L4 10ZM10 4H14L12 11ZM16 5L20 10L14 12Z' },
        'w:magic-flightlocks': { d: 'M0 20V11L4 6L8 11V15H12V6L16 1L21 5V14H24V19L15 16L10 22Z',
            lit: 'M3 12H5V18H3ZM15 7H18V13H15ZM7 18L15 14L11 19Z' },
        'w:magic-stardial': { d: 'M1 10Q12 2 23 10L22 15L16 18L20 22H4L8 18L2 15ZM11 4L12 0L14 4L12 6Z',
            lit: 'M4 11L10 10L12 7L14 10L20 11L14 12L12 16L10 12Z' },
        'n:magic-cloudridge': { d: 'M0 17L7 5L10 9L15 1L23 16Q19 20 13 18T0 17ZM3 21Q9 18 14 20T23 20Q20 24 14 23T3 21Z',
            lit: 'M10 13L15 5L18 11L14 9ZM3 16Q7 12 13 14T21 15Q18 18 13 16T3 16Z' },
        'n:magic-rainshadow': { d: 'M11 6A5 5 0 1 1 21 6A5 5 0 1 1 11 6ZM0 16Q7 4 14 13Q18 17 24 12L21 22H1Z',
            lit: 'M3 17Q8 11 12 14T21 17Q17 21 11 17T3 17Z', shine: '#fff0b9' },
        'n:magic-springvale': { d: 'M11 16V12Q3 12 2 4Q10 3 12 9Q13 1 22 1Q21 11 14 11V16ZM0 12Q5 12 12 19Q19 12 24 12L20 22H4Z',
            lit: 'M15 8L20 3Q19 8 15 8ZM5 6L10 10Q6 10 5 6Z', shine: '#f6f8c6' },
        'n:magic-thunder': { d: 'M0 21L4 16L5 9H10L13 1H19L15 9H20L21 16L24 21Z',
            lit: 'M14 3H17L12 11H17L8 20L11 13H7Z', shine: '#fff2ae' },
        'n:magic-skysteps': { d: 'M0 17L8 13L13 16L7 23ZM5 10L12 6L18 9L13 15ZM13 4L18 1L24 4L19 9Z',
            lit: 'M2 17L8 15L11 16L7 19ZM8 10L13 8L16 10L12 12Z' },
        'n:magic-risesnow': { d: 'M1 21L9 5L12 9L17 1L23 21H17L13 18L8 21Z',
            lit: 'M4 19L9 11L10 14L13 12L9 17ZM17 6L20 16L16 13L14 16Z' },
        'n:magic-candles': { d: 'M0 22L4 9H7L9 16L10 6L13 1L16 7V15L19 8H21L24 22Z',
            lit: 'M5 11L7 19H4ZM13 5L15 11L12 17L11 10ZM20 12L21 19H19Z' },
        'n:magic-saltglass': { d: 'M1 7L9 2L17 6L22 5L23 17L15 22L6 21L1 17Z',
            lit: 'M3 8L9 5L14 8L9 12ZM11 14L19 9L21 16L16 19Z' },
        'n:magic-tidemeadow': { d: 'M1 9L9 4L6 11L18 1L13 11L23 7L18 16L12 19L6 16L1 17ZM1 20L7 18L13 21L23 17V20L14 24L7 21L1 23Z',
            lit: 'M4 14L15 8L11 14L18 12L14 16Z' },
        'n:magic-mistflowers': { d: 'M0 20L6 12L10 15L9 11L4 8L6 3L11 5L14 1L16 6L21 4L20 10L14 12V17L20 13L24 20Z',
            lit: 'M8 8L13 6L18 8L13 10ZM6 18L11 17L9 20Z' },
        // 魔法建筑。受光面呈冷玉色，普通建筑则为泥金。
        'w:magic-spire': { d: 'M12 0L17 7L14 9L19 20L22 23H2L5 20L10 9L7 7Z',
            lit: 'M12 3L14 7L12 9L10 7Z M11 11L7 21L12 17Z' },
        'w:magic-academy': { d: 'M1 9L12 3L23 9L12 15Z M4 13L12 17L20 13V19L12 23L4 19Z',
            lit: 'M6 9L12 6L18 9L12 12Z' },
        'w:magic-stars': { d: 'M11 3A8 8 0 1 1 10 19L14 23H3L7 18A8 8 0 0 1 11 3M8 9L10 15L15 12L13 7Z',
            lit: 'M2 14L20 4L22 6L4 17Z' },
        'w:magic-well': { d: 'M1 12L5 8L7 12H17L19 8L23 12L18 21H6Z M12 0L16 5L12 10L8 5Z',
            lit: 'M5 14H19L16 17H8Z M12 2V8L10 5Z' },
        'w:magic-seal': { d: 'M2 22V5L12 1L22 5V22H17V10H7V22Z M12 10L16 15L12 20L8 15Z',
            lit: 'M4 7L12 3L20 7Z M12 13L14 15L12 17L10 15Z' },
        'w:magic-rainbow': { d: 'M1 20C0 -3 24 -3 23 20H17A5 9 0 0 0 7 20Z',
            lit: 'M3 18C3 2 21 2 21 18H19C19 5 5 5 5 18Z' },
        'w:magic-tree': { d: 'M2 12L6 8L4 7L8 4L12 0L16 4L20 7L18 8L22 12L16 14V18L21 22H3L8 18V14Z',
            lit: 'M4 12L12 6L20 12Z M10 14H14V20H10Z' },
        'w:magic-forge': { d: 'M0 10H23L20 15L14 17L18 22H5L9 17L3 15Z M12 0L16 5L14 9H8L7 4L10 6Z',
            lit: 'M3 11H20L19 13H5Z' },
        'w:magic-library': { d: 'M1 6L11 10V21L1 17Z M23 6L13 10V21L23 17Z M12 0L15 5L12 8L9 5Z',
            lit: 'M3 9L9 11V17L3 15Z M15 11L21 9V12L15 14Z' },
        'w:magic-gate': { d: 'M2 22L5 18C-6 -3 30 -3 19 18L22 22H15L12 18L9 22Z M12 6C5 6 6 16 12 16C18 16 19 6 12 6Z',
            lit: 'M12 7L15 11L12 15L9 11Z M5 12Q5 2 15 4Q9 4 5 12Z' },
        'w:magic-fire': { d: 'M1 14H23L15 19L19 23H5L9 19Z M11 0Q22 9 17 13H7Q3 10 6 4L9 8Z',
            lit: 'M12 5L15 12H10Z M5 15H19L12 18Z' },
        'w:magic-dragon': { d: 'M1 12L9 6L6 1L14 4L22 1L18 8L22 12L18 13L22 20L16 17L12 23L10 17L14 12L8 14L6 17L1 16Z',
            lit: 'M7 11L14 6L12 10Z M14 13L17 12L16 16Z' },
        'w:magic-guard': { d: 'M1 22V8H5V12H7V5L12 1L17 5V12H19V8H23V22Z',
            lit: 'M9 6L12 8L15 6V10L12 12L9 10Z M9 14H15L12 20Z' },
        'w:magic-garden': { d: 'M1 12H10V10Q3 11 5 5Q10 5 11 8Q8 2 14 1L15 8Q18 6 21 6Q20 12 14 10V12H23L20 16H17L12 23L7 16H4Z',
            lit: 'M4 13H20L17 15H7Z M10 16H14L12 20Z' },
        'w:magic-tide': { d: 'M3 13Q3 6 10 4L12 0L14 4Q21 6 21 13Z M1 16Q6 13 12 16T23 16V21Q18 24 12 21T1 21Z',
            lit: 'M6 11Q7 6 13 6L10 11Z' },
        'w:magic-frost': { d: 'M2 21L1 7L7 11L12 0L17 11L23 7L22 21Z',
            lit: 'M12 5L15 13L12 19L9 13Z M3 11L7 15V19H5Z M21 11L17 15V19H19Z' },
        // ---- 1.6.6 重大工程点印纹章 ----
        workCanal:    { s: 1, d: 'M3 8c3-2 6 2 9 0s6 2 9 0 M3 16c3-2 6 2 9 0s6 2 9 0 M8 6v12 M16 6v12' },
        workIrrig:    { s: 1, d: 'M4 5h16 M4 12h16 M4 19h16 M8 5v14 M16 5v14' },
        workLevee:    { s: 1, d: 'M2 14h20 M5 14l-2 5 M10 14l-2 5 M15 14l-2 5 M20 14l-2 5 M3 9c3-2 6 2 9 0s6 2 9 0' },
        workPolder:   { s: 1, d: 'M4 4h16v16H4Z M12 4v16 M4 12h16' },
        workDam:      { d: 'M3 6h18v4c-2.5 5.5-5.5 8-9 8s-6.5-2.5-9-8V6Z M6 9h12v2H6Z' },
        workAqueduct: { d: 'M2 6h20v3H2Z M2 9h2.5v11H2Z M19.5 9H22v11h-2.5Z M6.8 9h2.2v11H6.8Z M15 9h2.2v11H15Z M11 9h2v11h-2Z' },
        workRoad:     { s: 1, d: 'M8 3 4 21 M16 3l4 18 M12 4v4 M12 11v4 M12 18v3' },
        workRail:     { s: 1, d: 'M8 3v18 M16 3v18 M5 6h14 M5 12h14 M5 18h14' },
        workBridge:   { d: 'M2 10h20v3H2Z M2 13h3v7H2Z M19 13h3v7h-3Z M5 20a7 6 0 0 1 14 0h-3a4 3.4 0 0 0-8 0H5Z' },
        workTunnel:   { d: 'M2 20 8 6l4 4 4-4 6 14H2Z M9.2 20v-4.5a2.8 2.8 0 0 1 5.6 0V20H9.2Z' },
        workWall:     { d: 'M2 20V8h3v3h3V8h3v3h2V8h3v3h3V8h3v12H2Z M10 14h4v6h-4Z' },
        workTerrace:  { s: 1, d: 'M3 18c4-3 14-3 18 0 M5 13c3.5-2.6 10.5-2.6 14 0 M7 8c2.8-2 7.2-2 10 0' },
        // 自然地貌保留各自的类别色。水面、雪线和叶冠留出完整受光面。
        natPeak: { d: 'M0 21L9 2L14 12L17 7L24 21Z', lit: 'M3 19L9 5L12 13L9 11Z M17 11L20 17L16 14Z' },
        natVolcano: { d: 'M1 22L8 10H16L23 22Z M10 8Q4 2 12 1Q21 0 21 5Q15 3 15 8Z',
            lit: 'M9 12H15L17 18L12 15L6 20Z', shine: '#ffc374' },
        natMesa: { d: 'M1 21L5 14L4 5H20L19 14L23 21Z', lit: 'M6 7H18L16 10H6Z M7 12H11L8 18H5Z' },
        natWaterfall: { d: 'M1 3H16Q22 3 22 11V18H23V22H2V18H5V10H1Z',
            lit: 'M4 5H12Q15 8 14 17H11V9H4Z M15 5Q21 7 20 18H17Z M5 19H20V20.5H5Z', shine: '#c4f3ff' },
        natLake: { d: 'M1 9Q7 7 10 3L15 7L20 6L23 14Q15 21 5 20L8 16L1 14Z', lit: 'M4 11H19L12 13H5Z M10 15H17L11 17Z' },
        natDelta: { d: 'M1 21L10 8V2H14V8L23 21Z', lit: 'M12 7L13 19H10Z M12 10L19 19H16Z M10 12L7 19H4Z' },
        natCanyon: { d: 'M1 3H10L8 11L11 21H1Z M23 6H14L12 14L15 21H23Z',
            lit: 'M3 5H8L6 10H3Z M16 8H21V12H14Z M17 14H21V18H18Z' },
        natRift: { d: 'M1 5L14 2L9 11L13 12L7 21H1Z M23 21H10L17 11L13 9L19 3L23 4Z',
            lit: 'M3 7L10 5L7 10H3Z M16 18L21 12V18Z' },
        natReef: { d: 'M2 8H5V11L10 13V9L7 6V2H10L13 6L17 3L19 6L14 10V14L19 12V9H22V15L14 18L18 22H6L10 18L2 14Z',
            lit: 'M10 15L15 16L12 19Z' },
        natStrait: { d: 'M1 3H13Q4 11 10 15L13 21H1Z M23 3H17L13 9Q10 14 18 21H23Z',
            lit: 'M3 5H9L5 11L3 10Z M15 13L21 8V17Z' },
        natOasis: { d: 'M10 19L12 10L3 15Q4 9 8 8L1 8Q4 3 10 5Q11 1 16 1L14 6Q21 2 23 9H17L21 15L15 12L14 19L22 21H2Z',
            lit: 'M5 7L13 5L11 7Z M13 8L19 7L16 9Z' },
        natForest: { d: 'M1 18L5 12H2L7 3L12 12H9L13 18H9V22H5V18Z M12 9L17 1L23 13H20L24 19H18V22H15V17L13 14H16Z',
            lit: 'M4 16L7 10L7 16Z M14 8L17 4L18 10Z' },
        magicMaelstrom: { d: 'M1 8C1 0 23 0 23 8L19 15L13 23L5 15Z', lit: 'M4 8C4 4 20 4 20 8C20 13 4 13 4 8Z M7 14H17L14 17Z M8 8A4 1.5 0 1 0 16 8A4 1.5 0 1 0 8 8Z' },
        magicSpring: { d: 'M12 1Q24 15 12 16Q0 15 12 1Z M6 11Q-1 20 12 18Q25 20 18 11Q32 21 12 23Q-8 21 6 11Z', lit: 'M12 5L12 13Q8 12 12 5Z' },
        magicHub: { d: 'M12 0L15 7L23 5L18 12L23 19L15 17L12 24L9 17L1 19L6 12L1 5L9 7Z', lit: 'M12 6L16 12L12 18L8 12Z' },
        magicIsle: { d: 'M1 10H23L19 15L17 14L12 23L6 16Z M4 8L9 2L13 6L16 3L20 8Z',lit: 'M5 12H17L12 20Z' },
        magicCrystal: { d: 'M12 0L18 9L12 23L6 9Z M1 9L5 11L8 20L2 17Z M23 9L19 11L16 20L22 17Z',
            lit: 'M8 9L12 3L16 9H12V19Z' },
        magicMiasma: { d: 'M3 10L1 7Q5 0 13 5T21 4L23 9Q18 15 12 10T3 10Z M1 16Q5 10 12 15T21 14L23 18Q19 24 12 20T3 21Z', lit: 'M4 7Q6 3 13 8Z' },
        magicEmber: { d: 'M11 0Q24 11 20 17Q12 28 4 18Q0 13 5 5L9 10Z', lit: 'M13 9C2 23 20 23 13 9Z', shine: '#ffd986' },
        magicFrost: { s: 1, d: 'M12 2V22 M3 7L21 17 M3 17L21 7 M8 4L12 7L16 4 M8 20L12 17L16 20' },
        magicGrove: { d: 'M3 16Q0 9 6 7Q7 2 12 1Q17 2 18 7Q24 9 21 16L16 16L14 18L19 22H5L10 18L8 16Z',
            lit: 'M6 8L12 12L18 8L12 17Z' },
        magicCrater: { d: 'M20 0L14 14L9 16L7 12L10 8Z M7 9Q-2 18 11 18Q26 18 17 9Q33 20 12 23Q-9 20 7 9Z',lit: 'M16 5L11 14L10 11Z' },
        magicRift: { d: 'M11 0L2 15H9L6 24L22 9H14L18 0Z',lit: 'M12 2L7 12H11L10 16L17 11H11L15 2Z' },
        magicStorm: { d: 'M23 9C11 -7 -6 14 8 21C15 25 25 16 20 9Q27 14 18 21C4 30 -5 6 10 2Q19 -1 23 9Z M12 6A6 6 0 1 1 11.9 6Z',
            lit: 'M12 9A3 3 0 1 1 11.9 9Z' },
        magicFall: { d: 'M5 10H1L9 1L17 10H13V17L9 21L3 22L6 17Z M17 13H22V20L13 22L17 18Z',
            lit: 'M9 5L12 9H10L8 17V9H6Z' },
        magicNull: { s: 1, d: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M5 19L19 5' },
        // 远古地貌。海湾缺口、裸露板根和肋骨等特征在兴趣点图也可读。
        'n:magic-worldtree': { d: 'M1 12Q-1 6 5 6Q6 1 11 2Q16 -1 19 5Q25 5 23 11L19 14L15 12L14 16L18 19L23 21H15L12 18L10 23L8 20L1 22L8 17L9 13L5 15Z',
            lit: 'M3 10Q4 7 8 7Q9 3 14 4L19 7L13 7L11 11L8 9Z M12 15L20 9L14 11L12 9Z', shine: '#d6ec77' },
        'n:magic-ringsea': { d: 'M22 9C19 -3 1 1 1 13C1 24 22 25 23 14L18 13Q9 23 6 12Q7 4 16 9Z M12 9L15 12L12 15L9 12Z',
            lit: 'M3 13Q2 4 15 4L6 7Z' },
        'n:magic-greatrift': { d: 'M1 7L15 1L8 11L11 14L6 22L1 17Z M23 6L18 2L12 10L16 13L10 23L23 17Z',
            lit: 'M3 8L10 5L6 11L3 13Z M17 15L21 9V15L15 18Z' },
        'n:magic-shatter': { d: 'M1 6L10 1L9 8L3 11Z M13 4L20 2L23 8L13 11Z M1 15L9 11L13 16L6 22Z M16 14L22 11L21 19L17 23Z',
            lit: 'M3 7L8 4L6 8Z M15 5L19 4L21 6L14 8Z M3 16L8 14L7 18Z' },
        'n:magic-spine': { d: 'M1 19Q2 11 9 9L11 6L17 5L21 1L23 8L17 9L22 16Q17 11 14 11Q19 16 18 21Q13 14 11 14L12 22L7 15L5 21L3 17Z',
            lit: 'M4 14L13 7L20 6L13 10Z' },
        'n:magic-terrace': { d: 'M1 15L5 13V9L9 7V4L20 1V9L23 11V18L7 23L1 20Z',
            lit: 'M10 6L18 3V6L10 8Z M6 10L18 8L8 13Z M3 16L17 12L21 13L8 18Z' },
        'n:magic-pearls': { d: 'M2 8A4 4 0 1 1 10 8A4 4 0 1 1 2 8Z M7 17A5 5 0 1 1 17 17A5 5 0 1 1 7 17Z M16 7A3.5 3.5 0 1 1 23 7A3.5 3.5 0 1 1 16 7Z',
            lit: 'M4 8L7 5L7 8Z M9 17L13 14V17Z' },
        'n:magic-sails': { d: 'M0 20L6 5L7 18Z M8 20L14 1L16 20L9 23Z M18 20L20 7L24 17Z',
            lit: 'M9 19L14 7L12 19Z M2 18L5 12L5 16Z' },
        'n:magic-saltbasin': { d: 'M2 8L8 2L19 3L23 10L20 19L9 22L1 17Z M5 11L9 6L17 7L20 11L16 16L8 17Z M9 12L13 7L16 13L11 15Z',
            lit: 'M4 16L10 19L17 17L11 21Z' }
    };
    const cache: Record<string, Path2D> = Object.create(null);
    const path = (k: string) => cache[k] || (cache[k] = new Path2D((GLYPH[k] || GLYPH['ruin']).d));
    // ---------- 形状 ----------
    function starPath(c: CanvasRenderingContext2D, x: number, y: number, R: number, r: number, n: number) { c.beginPath(); for (let i = 0; i < 2 * n; i++) {
        const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
        const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a);
        i ? c.lineTo(px, py) : c.moveTo(px, py);
    } c.closePath(); }
    const hexD = (x: number, y: number, R: number) => { let d = ''; for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 3;
        d += (i ? 'L' : 'M') + (x + R * Math.cos(a)).toFixed(2) + ' ' + (y + R * Math.sin(a)).toFixed(2);
    } return d + 'Z'; };
    function hexPath(c: CanvasRenderingContext2D, x: number, y: number, R: number) { c.beginPath(); for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 3;
        i ? c.lineTo(x + R * Math.cos(a), y + R * Math.sin(a)) : c.moveTo(x + R * Math.cos(a), y + R * Math.sin(a));
    } c.closePath(); }
    // 城市的标准“半边长”（屏幕像素）：方城的中心到边
    const R0: Record<string, number> = { town: 1.55, site: 2.4, city: 2.5, metro: 3.2, capital: 3.1, ancient: 3.1 };
    /* 聚落：kind = town | city | metro | capital | ancient（古城）| site（小聚落）
     *  o.r 自定半边长（历史图按人口连续缩放），o.sel 选中（蓝框） */
    // 港口：城市符号正下方的蓝色小锚（海港、岛港、湖港），不挡左右两侧的城名
    const PORT = '#1f5f93', portOf = (ct: { type?: string } | null | undefined) => !!ct && (ct.type === 'port' || ct.type === 'island-port' || ct.type === 'lake-port');
    function anchorPath(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
        c.beginPath();
        c.arc(x, y - k * 0.78, k * 0.24, 0, Math.PI * 2);
        c.moveTo(x, y - k * 0.54);
        c.lineTo(x, y + k * 0.9);
        c.moveTo(x - k * 0.42, y - k * 0.28);
        c.lineTo(x + k * 0.42, y - k * 0.28);
        c.moveTo(x - k * 0.78, y + k * 0.22);
        c.quadraticCurveTo(x - k * 0.62, y + k * 0.92, x, y + k * 0.9);
        c.quadraticCurveTo(x + k * 0.62, y + k * 0.92, x + k * 0.78, y + k * 0.22);
    }
    function drawAnchor(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
        c.save();
        c.lineCap = 'round';
        c.lineJoin = 'round';
        anchorPath(c, x, y, k);
        c.lineWidth = Math.max(2.6, k * 0.62);
        c.strokeStyle = 'rgba(255,253,247,.95)';
        c.stroke();
        anchorPath(c, x, y, k);
        c.lineWidth = Math.max(1.05, k * 0.26);
        c.strokeStyle = PORT;
        c.stroke();
        c.restore();
    }
    interface CityIconStyle { r?: number; port?: boolean; sel?: boolean }
    function drawCity(c: CanvasRenderingContext2D, x: number, y: number, kind: string, o?: CityIconStyle) {
        const r = drawCityBase(c, x, y, kind, o);
        if (o && o.port && kind !== 'site' && kind !== 'ancient') {
            const k = Math.max(3.2, Math.min(4.6, r * 1.05));
            drawAnchor(c, x, y + r + k * 1.05 + 1, k);
        }
        return r;
    }
    function drawCityBase(c: CanvasRenderingContext2D, x: number, y: number, kind: string, o?: CityIconStyle) {
        o = o || {};
        const r = o.r || R0[kind] || 3;
        c.save();
        c.lineJoin = 'miter';
        c.lineCap = 'butt';
        if (o.sel) {
            c.beginPath();
            c.rect(x - r - 4.5, y - r - 4.5, 2 * r + 9, 2 * r + 9);
            c.fillStyle = 'rgba(26,115,232,.14)';
            c.fill();
            c.strokeStyle = 'rgba(26,115,232,.9)';
            c.lineWidth = 2;
            c.stroke();
        }
        if (kind === 'site') { // 驿从△
            const h = r * 1.15;
            c.beginPath();
            c.moveTo(x, y - h);
            c.lineTo(x + h, y + h * 0.8);
            c.lineTo(x - h, y + h * 0.8);
            c.closePath();
            c.fillStyle = PAPER;
            c.fill();
            c.lineWidth = 1.3;
            c.strokeStyle = '#5b4636';
            c.stroke();
            c.restore();
            return r;
        }
        if (G.app.aux.style === 'modern' && kind !== 'ancient') {
            const cap = kind === 'capital', town = kind === 'town';
            c.beginPath();
            c.arc(x, y, r + (cap ? 1 : 0), 0, Math.PI * 2);
            c.fillStyle = town ? '#b56a47' : PAPER;
            c.fill();
            c.lineWidth = cap ? 1.25 : .95;
            c.strokeStyle = town ? PAPER : RED;
            c.stroke();
            if (cap || kind === 'metro') {
                c.beginPath();
                c.arc(x, y, r * (cap ? .51 : .36), 0, Math.PI * 2);
                c.fillStyle = RED;
                c.fill();
            }
            c.restore();
            return cap ? r + 1 : r;
        }
        if (kind === 'town') { // 实心小方，白边
            c.beginPath();
            c.rect(x - r, y - r, 2 * r, 2 * r);
            c.lineWidth = 2;
            c.strokeStyle = 'rgba(255,253,247,.95)';
            c.stroke();
            c.fillStyle = INK;
            c.fill();
            c.restore();
            return r;
        }
        if (kind === 'ancient') { // 古城：赭色方城，缺角
            c.beginPath();
            c.rect(x - r, y - r, 2 * r, 2 * r);
            c.fillStyle = OLD_FILL;
            c.fill();
            const k = r * 0.55;
            c.beginPath();
            c.moveTo(x - r, y - r + k);
            c.lineTo(x - r, y - r);
            c.lineTo(x - r + k, y - r);
            c.moveTo(x + r - k, y - r);
            c.lineTo(x + r, y - r);
            c.lineTo(x + r, y - r + k);
            c.moveTo(x + r, y + r - k);
            c.lineTo(x + r, y + r);
            c.lineTo(x + r - k, y + r);
            c.moveTo(x - r + k, y + r);
            c.lineTo(x - r, y + r);
            c.lineTo(x - r, y + r - k);
            c.lineWidth = 1.5;
            c.strokeStyle = OLD_INK;
            c.stroke();
            if (r >= 4) {
                c.fillStyle = OLD_INK;
                c.fillRect(x - r * 0.28, y - r * 0.28, r * 0.56, r * 0.56);
            }
            c.restore();
            return r;
        }
        if (kind === 'capital') { // 朱印：外框 + 红方 + 白色小方孔
            const R = r + 1.5;
            c.beginPath();
            c.rect(x - R, y - R, 2 * R, 2 * R);
            c.fillStyle = PAPER;
            c.fill();
            c.lineWidth = 1;
            c.strokeStyle = INK;
            c.stroke();
            c.fillStyle = RED;
            c.fillRect(x - r, y - r, 2 * r, 2 * r);
            const s = Math.max(1.1, r * 0.36);
            c.fillStyle = PAPER;
            c.fillRect(x - s, y - s, 2 * s, 2 * s);
            c.restore();
            return R;
        }
        // 城市 □ / 大都会 回
        c.beginPath();
        c.rect(x - r, y - r, 2 * r, 2 * r);
        c.fillStyle = PAPER;
        c.fill();
        c.lineWidth = kind === 'metro' ? 1.35 : 1.1;
        c.strokeStyle = INK;
        c.stroke();
        if (kind === 'metro') {
            const s = Math.max(1.1, r * 0.42);
            c.fillStyle = INK;
            c.fillRect(x - s, y - s, 2 * s, 2 * s);
        }
        c.restore();
        return r;
    }
    // 要塞（城堡）与关隘（墙中开门）
    function drawFort(c: CanvasRenderingContext2D, x: number, y: number, type: string, k: number | undefined) {
        k = k || 4.2;
        c.save();
        c.lineJoin = 'miter';
        if (type === 'pass-fort') {
            const w = k * 1.15, h = k * 0.42, g = k * 0.36, t = k * 0.5;
            c.beginPath();
            c.rect(x - w, y - h, w - g, 2 * h);
            c.rect(x + g, y - h, w - g, 2 * h);
            c.rect(x - g - t, y - t * 1.35, t, t * 2.7);
            c.rect(x + g, y - t * 1.35, t, t * 2.7);
            c.lineWidth = 2.2;
            c.strokeStyle = 'rgba(255,253,247,.95)';
            c.stroke();
            c.fillStyle = '#4b3a2c';
            c.fill();
        }
        else {
            // 城堡：雉堞、箭窗、拱门（白边描出，深褐填色）
            const sc = k * 2.75 / 24;
            c.translate(x - 12 * sc, y - 12.5 * sc);
            c.scale(sc, sc);
            c.lineJoin = 'round';
            c.lineWidth = 3.6;
            c.strokeStyle = 'rgba(255,253,247,.95)';
            c.stroke(path('fort'));
            c.fillStyle = '#5a4430';
            c.fill(path('fort'), 'evenodd');
        }
        c.restore();
        return k;
    }
    // 圣城：紫色光轮（col 可换成宗教自己的颜色）
    function drawHoly(c: CanvasRenderingContext2D, x: number, y: number, col: string | undefined, k: number | undefined) {
        k = k || 6.5;
        c.save();
        const r = k * 0.42;
        col = col || HOLY;
        c.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            c.moveTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
            c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
        }
        c.lineCap = 'round';
        c.lineWidth = 3.4;
        c.strokeStyle = 'rgba(255,253,247,.95)';
        c.stroke();
        c.lineWidth = 1.4;
        c.strokeStyle = col;
        c.stroke();
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.lineWidth = 2.4;
        c.strokeStyle = 'rgba(255,253,247,.95)';
        c.stroke();
        c.fillStyle = col;
        c.fill();
        c.restore();
    }
    // 废墟：只剩四角的残垣（不带底，赭灰色，白边）
    function drawRuin(c: CanvasRenderingContext2D, x: number, y: number, size: number | undefined) {
        const s = (size || 13) / 24;
        c.save();
        c.translate(x - 12 * s, y - 12 * s);
        c.scale(s, s);
        c.lineJoin = 'round';
        c.lineWidth = 4.5;
        c.strokeStyle = 'rgba(255,253,247,.95)';
        c.stroke(path('ruin'));
        c.fillStyle = RUIN;
        c.fill(path('ruin'), 'evenodd');
        c.restore();
    }
    // 徽章：六角形（遗迹、摇篮、圣地）或圆形（思潮），白色图形
    function drawBadge(c: CanvasRenderingContext2D, x: number, y: number, key: string, col: string | undefined, R: number | undefined, round: boolean | undefined) {
        R = R || 8.5;
        c.save();
        if (round) {
            c.beginPath();
            c.arc(x, y, R, 0, 7);
        }
        else
            hexPath(c, x, y, R * 1.12);
        c.fillStyle = col || '#666';
        c.shadowColor = 'rgba(0,0,0,.28)';
        c.shadowBlur = 3;
        c.fill();
        c.shadowBlur = 0;
        c.lineWidth = 1.5;
        c.strokeStyle = '#fff';
        c.stroke();
        const ic = GLYPH[key] || GLYPH['ruin'], sc = (R * (round ? 1.3 : 1.36)) / 24;
        c.translate(x - 12 * sc, y - 12 * sc);
        c.scale(sc, sc);
        if (ic.s) {
            c.strokeStyle = '#fff';
            c.lineWidth = 2.6;
            c.lineCap = 'round';
            c.stroke(path(key));
        }
        else {
            c.fillStyle = '#fff';
            c.fill(path(key), 'evenodd');
        }
        c.restore();
        return R;
    }
    // ---------- 图例用的同款 SVG（viewBox 28×14 的符号条，或徽章） ----------
    const wrap = (inner: string, w = 28, h = 14) => `<svg class="mi" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:inline-block;vertical-align:-3px;flex:none;fill:none;stroke:none">${inner}</svg>`;
    const sq = (x: number, y: number, r: number, style: string) => `<rect x="${(x - r).toFixed(2)}" y="${(y - r).toFixed(2)}" width="${(2 * r).toFixed(2)}" height="${(2 * r).toFixed(2)}" style="${style}"/>`;
    function svgCity(kind: string) {
        const x = 14, y = 7, r = R0[kind] || 3;
        if (kind === 'site') {
            const h = r * 1.15;
            return wrap(`<path d="M${x} ${y - h}L${x + h} ${y + h * 0.8}L${x - h} ${y + h * 0.8}Z" style="fill:${PAPER};stroke:#5b4636;stroke-width:1.3;stroke-linejoin:miter"/>`);
        }
        if (G.app.aux.style === 'modern' && kind !== 'ancient') {
            const cap = kind === 'capital', town = kind === 'town';
            return wrap(`<circle cx="14" cy="7" r="${r + (cap ? 1 : 0)}" style="fill:${town ? '#b56a47' : PAPER};stroke:${town ? PAPER : RED};stroke-width:${cap ? 1.25 : .95}"/>` +
                (cap || kind === 'metro' ? `<circle cx="14" cy="7" r="${r * (cap ? .51 : .36)}" style="fill:${RED};stroke:none"/>` : ''));
        }
        if (kind === 'town')
            return wrap(sq(x, y, r, `fill:${INK};stroke:none`));
        if (kind === 'ancient') {
            const k = r * 0.55;
            return wrap(sq(x, y, r, `fill:${OLD_FILL};stroke:none`) + `<path d="M${x - r} ${y - r + k}V${y - r}H${x - r + k}M${x + r - k} ${y - r}H${x + r}V${y - r + k}M${x + r} ${y + r - k}V${y + r}H${x + r - k}M${x - r + k} ${y + r}H${x - r}V${y + r - k}" style="stroke:${OLD_INK};stroke-width:1.5;fill:none"/>`);
        }
        if (kind === 'capital') {
            const R = r + 1.7, s = Math.max(1.1, r * 0.36);
            return wrap(sq(x, y, R, `fill:${PAPER};stroke:${INK};stroke-width:1.1`) + sq(x, y, r, `fill:${RED};stroke:none`) + sq(x, y, s, `fill:${PAPER};stroke:none`));
        }
        let s = sq(x, y, r, `fill:${PAPER};stroke:${INK};stroke-width:${kind === 'metro' ? 1.35 : 1.1}`);
        if (kind === 'metro')
            s += sq(x, y, Math.max(1.1, r * 0.42), `fill:${INK};stroke:none`);
        return wrap(s);
    }
    const svgPort = () => {
        const x = 11, y = 7, k = 4.2, d = `M${x} ${y - k * 0.54}V${y + k * 0.9}M${x - k * 0.42} ${y - k * 0.28}H${x + k * 0.42}M${x - k * 0.78} ${y + k * 0.22}Q${x - k * 0.62} ${y + k * 0.92} ${x} ${y + k * 0.9}Q${x + k * 0.62} ${y + k * 0.92} ${x + k * 0.78} ${y + k * 0.22}`;
        return wrap(sq(3.6, 7, 3.1, `fill:${PAPER};stroke:${INK};stroke-width:1.4`) + `<g transform="translate(6 0)"><circle cx="${x}" cy="${y - k * 0.78}" r="${k * 0.24}" style="stroke:${PORT};stroke-width:1.1"/><path d="${d}" style="stroke:${PORT};stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round"/></g>`);
    };
    const svgFort = (type: string) => {
        if (type === 'pass-fort') {
            const k = 4.4, x = 14, y = 7, w = k * 1.15, h = k * 0.42, g = k * 0.36, t = k * 0.5;
            return wrap(`<path d="M${x - w} ${y - h}h${w - g}v${2 * h}h${-(w - g)}Z M${x + g} ${y - h}h${w - g}v${2 * h}h${-(w - g)}Z M${x - g - t} ${y - t * 1.35}h${t}v${t * 2.7}h${-t}Z M${x + g} ${y - t * 1.35}h${t}v${t * 2.7}h${-t}Z" style="fill:#4b3a2c;stroke:none"/>`);
        }
        return wrap(`<path d="${GLYPH['fort'].d}" transform="translate(8.2 1.1) scale(.5)" style="fill:#5a4430;stroke:rgba(255,253,247,.95);stroke-width:2.4;paint-order:stroke;stroke-linejoin:round;fill-rule:evenodd"/>`);
    };
    const svgHoly = (col: string | undefined) => {
        col = col || HOLY;
        let rays = '';
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            rays += `M${(14 + Math.cos(a) * 3.4).toFixed(2)} ${(7 + Math.sin(a) * 3.4).toFixed(2)}L${(14 + Math.cos(a) * 6).toFixed(2)} ${(7 + Math.sin(a) * 6).toFixed(2)}`;
        }
        return wrap(`<path d="${rays}" style="stroke:${col};stroke-width:1.3;stroke-linecap:round"/><circle cx="14" cy="7" r="2.5" style="fill:${col}"/>`);
    };
    const svgRuin = () => `<svg class="mi" viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex:none"><path d="${GLYPH['ruin'].d}" style="fill:${RUIN};stroke:rgba(255,253,247,.95);stroke-width:3;paint-order:stroke;stroke-linejoin:round;fill-rule:evenodd"/></svg>`;
    function svgBadge(key: string, col: string | undefined, size = 20, round?: boolean) {
        const ic = GLYPH[key] || GLYPH['ruin'], bg = round ? `<circle cx="12" cy="12" r="15" style="fill:${col};stroke:none"/>` : `<path d="${hexD(12, 12, 16.4)}" style="fill:${col};stroke:none"/>`;
        const g = ic.s ? `<path d="${ic.d}" style="fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round" transform="translate(2.4 2.4) scale(.8)"/>` : `<path d="${ic.d}" style="fill:#fff;stroke:none;fill-rule:evenodd" transform="translate(2.4 2.4) scale(.8)"/>`;
        return `<svg class="mi" viewBox="-5 -5 34 34" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none">${bg}${g}</svg>`;
    }
    // ---------- 1.6.6 奇观泥金菱印 · 奇观城双金框 · 工程方印 · 自然胜景海棠团花 ----------
    const GOLD = '#c8942a', GOLD_DARK = '#8e6b29', GOLD_LIGHT = '#f2d388';
    function diamondPath(c: CanvasRenderingContext2D, x: number, y: number, R: number) {
        c.beginPath();
        c.moveTo(x, y - R);
        c.lineTo(x + R, y);
        c.lineTo(x, y + R);
        c.lineTo(x - R, y);
        c.closePath();
    }

    function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.quadraticCurveTo(x + w, y, x + w, y + r);
        c.lineTo(x + w, y + h - r);
        c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        c.lineTo(x + r, y + h);
        c.quadraticCurveTo(x, y + h, x, y + h - r);
        c.lineTo(x, y + r);
        c.quadraticCurveTo(x, y, x + r, y);
        c.closePath();
    }
    function drawGlyph(c: CanvasRenderingContext2D, x: number, y: number, key: string, sc: number, color: string, strokeW: number | undefined) {
        const ic = GLYPH[key] || GLYPH['wPalace'];
        c.save();
        c.translate(x - 12 * sc, y - 12 * sc);
        c.scale(sc, sc);
        if (ic.s) {
            c.strokeStyle = color;
            c.lineWidth = strokeW || 2.3;
            c.lineCap = 'round';
            c.lineJoin = 'round';
            c.stroke(path(key));
        } else {
            c.fillStyle = color;
            c.fill(path(key), 'evenodd');
        }
        c.restore();
    }

    interface WonderMark {
        base: string;
        proto?: string;
        glyph?: string;
        prestige?: number;
        now?: string;
    }
    interface NaturalMark {
        proto?: string;
        glyph?: string;
        col?: string;
        holyRel?: number;
    }
    function wonderGlyph(w: WonderMark): string {
        const key = 'w:' + w.proto;
        return GLYPH[key] ? key : w.glyph || G.DataWonders?.BASES?.[w.base]?.glyph || 'wPalace';
    }
    function naturalGlyph(n: NaturalMark): string {
        const key = 'n:' + n.proto;
        return GLYPH[key] ? key : n.glyph || G.DataNaturals?.BY_ID?.[n.proto || '']?.glyph || 'natPeak';
    }

    const facets = new Map<string, Path2D>();
    function pigment(key: string, col: string, state: string) {
        if (state === 'ruin') return { ink: '#6f6150', light: '#c6b8a5' };
        if (state === 'hurt') return { ink: '#642f22', light: '#d89056' };
        if (state === 'unfinished') return { ink: GOLD_DARK, light: PAPER };
        if (key.startsWith('w:magic-') || key === 'w:city-floating') return { ink: '#43356e', light: '#99f4ef' };
        if (key.startsWith('w')) return { ink: '#65370f', light: col === GOLD ? '#ffc450' : col };
        return { ink: col, light: GLYPH[key]?.shine || '#d5f5ea' };
    }

    // 同一版画路径用于地图、历史、导出和 SVG 图例。白边只沿轮廓，不占用原来菱形框内的空间。
    function landmark(c: CanvasRenderingContext2D, x: number, y: number, key: string, r: number, col: string, state = '') {
        const plate = GLYPH[key];
        const { ink, light } = pigment(key, col, state);
        const scale = r / 12;
        const cut = path(key);
        const halo = Math.max(2.3, 2.4 / scale);
        c.save();
        c.translate(x - r, y - r);
        c.scale(scale, scale);
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.lineWidth = (plate.s ? 3 : 0) + halo;
        c.strokeStyle = PAPER;
        c.stroke(cut);
        if (plate.s) {
            c.strokeStyle = ink;
            c.lineWidth = 3;
            c.stroke(cut);
        } else {
            c.fillStyle = ink;
            c.fill(cut, 'evenodd');
            if (plate.lit) {
                let facet = facets.get(key);
                if (!facet) {
                    facet = new Path2D(plate.lit);
                    facets.set(key, facet);
                }
                c.fillStyle = light;
                c.fill(facet, 'evenodd');
            }
        }
        c.restore();
    }
    function drawWonder(
        c: CanvasRenderingContext2D, x: number, y: number, mark: WonderMark | string,
        options?: string | { size?: number; building?: number }, prestige = 70, R?: number, buildFrac?: number
    ) {
        const key = typeof mark === 'string' ? mark : wonderGlyph(mark);
        let state = typeof options === 'string' ? options : 'whole';
        if (typeof mark === 'object') {
            const opts = typeof options === 'object' ? options : {};
            state = opts.building ? 'build' : mark.now || 'whole';
            prestige = mark.prestige ?? 70;
            R = opts.size;
            buildFrac = opts.building;
        }
        if (state === 'damaged') state = 'hurt';
        if (state === 'converted') state = 'convert';
        R = R || (prestige >= 85 ? 8.4 : 7.4);
        c.save();
        if (state === 'lost') {
            c.setLineDash([2.6, 2.6]);
            c.beginPath();
            c.arc(x, y, R * 1.12, 0, Math.PI * 2);
            c.fillStyle = 'rgba(200,148,42,0.11)';
            c.fill();
            c.lineWidth = 1.15;
            c.strokeStyle = 'rgba(150,116,56,0.75)';
            c.stroke();
            starPath(c, x, y, R * 0.42, R * 0.18, 4);
            c.fillStyle = GOLD_DARK;
            c.fill();
            c.restore();
            return R;
        }
        landmark(c, x, y, GLYPH[key] ? key : 'wPalace', R, GOLD, state);
        if (state === 'unfinished') {
            c.setLineDash([2.6, 2.0]);
            c.beginPath();
            c.arc(x, y, R + 1.4, 0, Math.PI * 2);
            c.lineWidth = 1.2;
            c.strokeStyle = GOLD_DARK;
            c.stroke();
        } else if (state === 'hurt') {
            c.beginPath();
            c.moveTo(x + R * 0.32, y - R * 0.7);
            c.lineTo(x - R * 0.13, y);
            c.lineTo(x + R * 0.24, y + R * 0.07);
            c.lineTo(x - R * 0.15, y + R * 0.75);
            c.lineWidth = 1.3;
            c.strokeStyle = PAPER;
            c.stroke();
        } else if (state === 'convert') {
            c.beginPath();
            c.arc(x + R * 0.62, y - R * 0.62, 2.0, 0, Math.PI * 2);
            c.fillStyle = HOLY;
            c.fill();
            c.lineWidth = 0.9;
            c.strokeStyle = PAPER;
            c.stroke();
        } else if (state === 'build') {
            c.beginPath();
            c.arc(x, y, R + 2.1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, Math.min(1, buildFrac ?? 0.5)));
            c.strokeStyle = GOLD;
            c.lineWidth = 1.8;
            c.lineCap = 'round';
            c.stroke();
        } else if (prestige >= 85 && state !== 'ruin') {
            starPath(c, x + R * 0.73, y - R * 0.73, 2.8, 1.15, 4);
            c.lineJoin = 'round';
            c.strokeStyle = PAPER;
            c.lineWidth = 1.55;
            c.stroke();
            c.fillStyle = GOLD;
            c.fill();
        }
        c.restore();
        return R;
    }

    function drawWonderCityHalo(c: CanvasRenderingContext2D, x: number, y: number, r: number | undefined, ruined: boolean | undefined) {
        const R = (r || 4) + 2.6;
        c.save();
        if (ruined) c.setLineDash([2.4, 2.0]);
        c.strokeStyle = 'rgba(255,253,247,0.92)';
        c.lineWidth = 2.4;
        c.strokeRect(x - R, y - R, R * 2, R * 2);
        c.strokeStyle = ruined ? GOLD_DARK : GOLD;
        c.lineWidth = 1.2;
        c.strokeRect(x - R, y - R, R * 2, R * 2);
        c.setLineDash([]);
        if (!ruined) {
            c.fillStyle = GOLD_LIGHT;
            for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                c.fillRect(x + sx * R - 0.9, y + sy * R - 0.9, 1.8, 1.8);
            }
        }
        c.restore();
    }

    function drawCityWonderPip(c: CanvasRenderingContext2D, x: number, y: number, r: number | undefined, count: number) {
        const px = x + (r || 3.5) + 2.6, py = y - (r || 3.5) - 2.2, pr = count > 1 ? 3.8 : 3.0;
        c.save();
        diamondPath(c, px, py, pr);
        c.fillStyle = GOLD;
        c.fill();
        c.lineWidth = 1.05;
        c.strokeStyle = PAPER;
        c.stroke();
        if (count > 1) {
            c.font = '700 7px sans-serif';
            c.fillStyle = '#fffdf7';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(String(count), px, py + 0.3);
        }
        c.restore();
    }

    function drawWorkPoint(c: CanvasRenderingContext2D, x: number, y: number, key: string, col: string | undefined, state: string, R = 5.2) {
        c.save();
        const isRuin = state === 'ruin' || state === 'abandoned';
        const isDecay = state === 'decay' || state === 'breach';
        roundRectPath(c, x - R, y - R, R * 2, R * 2, 1.6);
        c.fillStyle = isRuin ? 'rgba(255,253,247,0.92)' : (col || '#255d87');
        if (isDecay) c.globalAlpha = 0.80;
        c.shadowColor = 'rgba(0,0,0,0.20)';
        c.shadowBlur = 1.6;
        c.fill();
        c.shadowBlur = 0;
        if (isRuin) c.setLineDash([2.0, 1.8]);
        c.lineWidth = isRuin ? 1.1 : 1.25;
        c.strokeStyle = isRuin ? (col || '#6f6150') : PAPER;
        c.stroke();
        c.setLineDash([]);
        drawGlyph(c, x, y, key, (R * 1.44) / 24, isRuin ? (col || '#6f6150') : '#fffdf7', 2.15);
        c.restore();
        return R;
    }

    function drawNatural(
        c: CanvasRenderingContext2D, x: number, y: number, mark: NaturalMark | string,
        style?: string | { size?: number }, isHoly = false, R = 7.6
    ) {
        const key = typeof mark === 'string' ? mark : naturalGlyph(mark);
        const col = typeof style === 'string' ? style : typeof mark === 'object' && mark.col || '#2a7c6f';
        if (typeof mark === 'object') {
            isHoly = (mark.holyRel ?? -1) >= 0;
            if (typeof style === 'object') R = style.size ?? R;
        }
        if (isHoly) {
            c.save();
            c.beginPath();
            c.arc(x, y, R + 2.5, 0, Math.PI * 2);
            c.strokeStyle = 'rgba(255,253,247,0.9)';
            c.lineWidth = 2.2;
            c.stroke();
            c.strokeStyle = HOLY;
            c.lineWidth = 1.1;
            c.setLineDash([2.2, 1.8]);
            c.stroke();
            c.restore();
        }
        landmark(c, x, y, GLYPH[key] ? key : 'natPeak', R, col);
        return R;
    }

    function svgLandmark(key: string, col: string, size: number) {
        const plate = GLYPH[key];
        const { ink, light } = pigment(key, col, '');
        const halo = Math.max(2.3, 2.4 * 28 / size);
        const border = `<path d="${plate.d}" style="fill:none;stroke:${PAPER};stroke-width:${halo + (plate.s ? 3 : 0)};stroke-linejoin:round;stroke-linecap:round"/>`;
        const face = plate.s
            ? `<path d="${plate.d}" style="fill:none;stroke:${ink};stroke-width:3;stroke-linecap:round;stroke-linejoin:round"/>`
            : `<path d="${plate.d}" style="fill:${ink};stroke:none;fill-rule:evenodd"/>`;
        const detail = plate.lit ? `<path d="${plate.lit}" style="fill:${light};stroke:none;fill-rule:evenodd"/>` : '';
        return `<svg class="mi" viewBox="-2 -2 28 28" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none">${border}${face}${detail}</svg>`;
    }
    function svgWonder(key: string, col = GOLD, size = 20) {
        return svgLandmark(GLYPH[key] ? key : 'wPalace', col, size);
    }
    function svgWonderCity(size = 20) {
        return svgWonder('wCity', GOLD, size);
    }

    function svgWorkPoint(key: string, col = '#255d87', size = 18) {
        const ic = GLYPH[key] || GLYPH['workDam'];
        const bg = `<rect x="0" y="0" width="24" height="24" rx="3.2" style="fill:${col};stroke:${PAPER};stroke-width:1.8"/>`;
        const g = ic.s ? `<path d="${ic.d}" style="fill:none;stroke:#fffdf7;stroke-width:2.3;stroke-linecap:round" transform="translate(3.2 3.2) scale(.73)"/>`
            : `<path d="${ic.d}" style="fill:#fffdf7;stroke:none;fill-rule:evenodd" transform="translate(3.2 3.2) scale(.73)"/>`;
        return `<svg class="mi" viewBox="-3 -3 30 30" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none">${bg}${g}</svg>`;
    }
    function svgWorkLine(style: string, col: string | undefined) {
        if (style === 'canal') return wrap(`<path d="M1 7c6-3 10 3 26 0" style="stroke:#4b8fc6;stroke-width:2.1;stroke-linecap:round"/><path d="M10 4.6v4.8M18 4.6v4.8" style="stroke:#2d6694;stroke-width:1.05;stroke-linecap:round"/>`);
        if (style === 'wall') return wrap(`<path d="M1 8.5h26" style="stroke:#524034;stroke-width:1.8;stroke-linecap:round"/><path d="M4 8.5V5.6M10 8.5V5.6M16 8.5V5.6M22 8.5V5.6" style="stroke:#524034;stroke-width:1.25;stroke-linecap:round"/>`);
        if (style === 'rail') return wrap(`<path d="M1 7h26" style="stroke:#3a3f46;stroke-width:2.4"/><path d="M1 7h26" style="stroke:#fffdf7;stroke-width:1.2;stroke-dasharray:3.5 3.5"/>`);
        if (style === 'road') return wrap(`<path d="M1 7h26" style="stroke:rgba(255,255,255,.85);stroke-width:3.2;stroke-linecap:round"/><path d="M1 7h26" style="stroke:#c2462f;stroke-width:1.7;stroke-linecap:round"/>`);
        if (style === 'area') return wrap(`<rect x="8.5" y="1.5" width="11" height="11" rx="1.6" style="fill:${col || '#3f7349'};stroke:${PAPER};stroke-width:1.2"/><path d="M10.5 9.2c2-1.4 5-1.4 7 0M11.2 6.8c1.6-1.1 4-1.1 5.6 0M12 4.6c1.2-.8 2.8-.8 4 0" style="stroke:#fffdf7;stroke-width:1;stroke-linecap:round"/>`);
        return wrap(`<path d="M1 7h26" style="stroke:${col || '#255d87'};stroke-width:2"/>`);
    }
    function svgNatural(key: string, col = '#2a7c6f', size = 20) {
        return svgLandmark(GLYPH[key] ? key : 'natPeak', col, size);
    }

    G.MapIcons = { GLYPH, R0, path, wonderGlyph, naturalGlyph, drawCity, drawAnchor, portOf, svgPort, drawFort, drawHoly, drawRuin, drawBadge, drawWonder, drawWonderCityHalo, drawCityWonderPip, drawWorkPoint, drawNatural, svgCity, svgFort, svgHoly, svgRuin, svgBadge, svgWonder, svgWonderCity, svgWorkPoint, svgWorkLine, svgNatural, hexPath, COLORS: { INK, RED, SEL, HOLY, RUIN, PAPER, GOLD, GOLD_DARK, GOLD_LIGHT } };
})(window);
