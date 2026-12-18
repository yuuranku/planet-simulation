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
    const GLYPH: Record<string, { d: string; s?: number }> = {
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
        // ---- 1.6.6 奇观母体纹章 (13) ----
        wCity:      { d: 'M3 20.5V9.5h3v-3h4V4h4v2.5h4v3h3v11H3Z M7 11.5h2.5v3H7Z M14.5 11.5H17v3h-2.5Z M10.5 14.5h3v6h-3Z' },
        wPalace:    { d: 'M2 10.5 12 4l10 6.5h-2.5v2H21v2h-1.5v6h-15v-6H3v-2h1.5v-2H2Z M7 14.5h2v4H7Z M11 14.5h2v6h-2Z M15 14.5h2v4h-2Z' },
        wSanctuary: { d: 'M12 3c4.6 0 7.6 3.2 8 7.5H4c.4-4.3 3.4-7.5 8-7.5Z M11.2 1.2h1.6v2.2h-1.6Z M3 11.8h18v1.8H3Z M5 14.4h2.4v6.2H5Z M10.8 14.4h2.4v6.2h-2.4Z M16.6 14.4H19v6.2h-2.4Z M2.5 20.2h19v1.8h-19Z' },
        wTomb:      { d: 'M12 3 22 20.5H2L12 3Z M12 6.8 6.8 18.5h5.2V6.8Z' },
        wTower:     { d: 'M12 1.8 14.6 6h-5.2L12 1.8Z M8 7h8l-1 3.5H9L8 7Z M6.8 11.5h10.4l-1.2 3.8H8L6.8 11.5Z M5.5 16.3h13L17.2 21H6.8L5.5 16.3Z' },
        wMonument:  { d: 'M12 2.5a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8Z M8.8 8.2h6.4l1.2 6h-2l-.6-3.2h-.8V18h1.8v2.5H9.2V18H11v-7h-.8l-.6 3.2h-2l1.2-6Z' },
        wGarden:    { d: 'M4 17.5c2.2-2.2 4.8-3.3 8-3.3s5.8 1.1 8 3.3V20H4v-2.5Z M12 3.5c3 0 5.4 2.2 5.4 5 0 2.1-1.3 3.8-3.4 4.5v1h-4v-1c-2.1-.7-3.4-2.4-3.4-4.5 0-2.8 2.4-5 5.4-5Z' },
        wHarbor:    { d: 'M10 3h4l1 3H9l1-3Z M9.5 7h5l1.3 13H8.2L9.5 7Z M3 5.2l4.5 1.3-4.5 1.3Z M21 5.2l-4.5 1.3 4.5 1.3Z M4 20.5h16V22H4Z' },
        wMarket:    { d: 'M3 11.5a4.5 4.5 0 0 1 9 0 4.5 4.5 0 0 1 9 0V20H3v-8.5Z M6.2 14h2.6v4.5H6.2Z M15.2 14h2.6v4.5h-2.6Z M10.7 15h2.6v5h-2.6Z' },
        wAcademy:   { d: 'M12 3 22 8l-10 5L2 8l10-5Z M5.5 11.5v5.5c2 1.8 4.4 2.7 6.5 2.7s4.5-.9 6.5-2.7v-5.5L12 15l-6.5-3.5Z' },
        wArena:     { d: 'M3 8.5c0-2.8 4-5 9-5s9 2.2 9 5v7c0 2.8-4 5-9 5s-9-2.2-9-5v-7Z M6 9c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6-2.7-2.6-6-2.6-6 1.2-6 2.6Z' },
        wFort:      { d: 'M12 2.2 15.2 6.8 20.8 6l-2.4 5.2 3.2 4.8-5.6 1-1.6 5.2-2.4-4.2-2.4 4.2-1.6-5.2-5.6-1 3.2-4.8L3.2 6l5.6.8L12 2.2Z M12 8.2 9 12l3 3.8 3-3.8-3-3.8Z' },
        wBridge:    { d: 'M2 10h20v3H2v-3Z M2 13h3v7H2v-7Z M19 13h3v7h-3v-7Z M5 20a3.5 4.2 0 0 1 7 0h-2.2a1.5 2 0 0 0-2.6 0H5Z M12 20a3.5 4.2 0 0 1 7 0h-2.2a1.5 2 0 0 0-2.6 0H12Z' },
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
        // 魔法地貌点印，与自然胜景共用团花底纹。
        magicMaelstrom: { s: 1, d: 'M2 7C2 1 22 1 22 7C22 13 5 13 5 7C5 4 18 4 17 7C17 9 9 9 9 7 M5 14Q12 19 19 14 M8 19L12 22L16 19' },
        magicSpring:  { s: 1, d: 'M12 2Q4 11 12 14Q20 11 12 2Z M6 13Q-3 19 12 20Q27 19 18 13' },
        magicHub:     { d: 'M12 1L15 8L22 6L17 12L22 18L15 16L12 23L9 16L2 18L7 12L2 6L9 8Z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z' },
        magicIsle:    { d: 'M2 9H22L14 19L11 22L8 16Z M7 12L11 17L13 12Z M6 6L12 1L16 6Z M17 17L21 15L19 21Z' },
        magicCrystal: { s: 1, d: 'M12 2L17 9L12 21L7 9Z M7 9H17 M6 17L2 11 M18 17L22 11' },
        magicMiasma:  { s: 1, d: 'M3 6Q7 3 12 6T21 6 M3 12Q7 9 12 12T21 12 M3 18Q7 15 12 18T21 18' },
        magicEmber:   { d: 'M11 1Q22 9 20 15Q19 22 12 22Q1 22 4 8L9 12Q13 7 11 1Z M13 11Q5 18 12 19Q17 18 13 11Z' },
        magicFrost:   { s: 1, d: 'M12 2V22 M3 7L21 17 M3 17L21 7 M8 4L12 7L16 4 M8 20L12 17L16 20' },
        magicGrove:   { d: 'M12 1Q17 2 18 7Q24 9 21 14L17 15L15 13L13 16L17 21H7L11 16L9 13L7 15L3 14Q0 9 6 7Q7 2 12 1Z M7 8L12 14L17 8L12 10Z' },
        magicCrater:  { s: 1, d: 'M5 13C-4 22 27 22 19 13 M12 14L19 3 M8 11L11 6 M15 15L21 8' },
        magicRift:    { d: 'M13 1L4 14H10L7 23L21 9H14L18 1Z' },
        magicStorm:   { s: 1, d: 'M21 8C16 1 4 2 3 11C2 22 19 24 20 14C21 6 9 5 8 12C8 16 14 17 15 13' },
        magicFall:    { s: 1, d: 'M3 20Q8 22 9 16V4 M4 9L9 4L14 9 M15 20Q19 18 19 10' },
        magicNull:    { s: 1, d: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M5 19L19 5' },
        // ---- 1.6.6 自然胜景版画纹章 (12) ----
        natPeak:      { d: 'M1.5 20.5 9.2 5l4 7.2 3-4.6 6.3 12.9H1.5Z M9.2 5l2.2 4-2.2-1.1L7 9l2.2-4Z' },
        natVolcano:   { d: 'M2.5 20.5 8.5 10h7l6 10.5H2.5Z M10 8c0-2.5 2-4.5 4.5-4.5 1.8 0 3 .9 3.5 2.2-1.4-.5-2.8-.2-3.7.8-.7.8-1 1.5-4.3 1.5Z M10.5 10.5l1.5 3 1.5-3h-3Z' },
        natMesa:      { d: 'M2 20.5 6.5 8.5h11L22 20.5H2Z M6.8 11h10.4v1.8H6.8Z' },
        natWaterfall: { s: 1, d: 'M3 6h9c1.5 0 2 1 2 2.5V19 M10 8v11 M17 9v10 M4 20c3-1.5 6 1.5 9 0s5 1.5 7 0' },
        natLake:      { s: 1, d: 'M3 10c2.5-2 5 2 7.5 0s5 2 7.5 0 3 1 3 1 M3 15c2.5-2 5 2 7.5 0s5 2 7.5 0 3 1 3 1 M6 6c2-1.2 4 1.2 6 0s4 1.2 6 0' },
        natDelta:     { s: 1, d: 'M12 3v6 M12 9 6 20 M12 9l6 11 M12 9v11 M4 20h16' },
        natCanyon:    { d: 'M2 5h6.5l2.2 14.5H2V5Z M22 5h-6.5l-2.2 14.5H22V5Z' },
        natRift:      { s: 1, d: 'M4 4l5 6-3 5 4 5 M20 4l-5 6 3 5-4 5' },
        natReef:      { s: 1, d: 'M12 19V9 M12 14 7.5 9.5 M12 12l4.5-4.5 M7.5 14.5 5 12 M16.5 15l2.5-2.5 M4 20c4-1.5 12-1.5 16 0' },
        natStrait:    { d: 'M2 4h7c-2 4.5-2 11.5 0 16H2V4Z M22 4h-7c2 4.5 2 11.5 0 16h7V4Z' },
        natOasis:     { d: 'M11 19v-7h2v7h-2Z M12 12c-3.5-3.2-6.5-2.5-8-.5 2.5-.2 5 .6 8 2.2 3-1.6 5.5-2.4 8-2.2-1.5-2-4.5-2.7-8 .5Z M4 19.5c3-1.4 13-1.4 16 0v1.5H4v-1.5Z' },
        natForest:    { d: 'M12 3 6.5 11h3l-3.5 6h12l-3.5-6h3L12 3Z M10.8 17h2.4v4h-2.4Z' }
    };
    const cache: Record<string, Path2D> = {};
    const path = (k: string) => cache[k] || (cache[k] = new Path2D((GLYPH[k] || GLYPH['ruin']).d));
    // ---------- 形状 ----------
    function starPath(c: CanvasRenderingContext2D, x: number, y: number, R: number, r: number, n: number) { c.beginPath(); for (let i = 0; i < 2 * n; i++) {
        const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
        const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a);
        i ? c.lineTo(px, py) : c.moveTo(px, py);
    } c.closePath(); }
    const starD = (x: number, y: number, R: number, r: number, n: number) => { let d = ''; for (let i = 0; i < 2 * n; i++) {
        const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
        d += (i ? 'L' : 'M') + (x + rr * Math.cos(a)).toFixed(2) + ' ' + (y + rr * Math.sin(a)).toFixed(2);
    } return d + 'Z'; };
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
    function drawCity(c: CanvasRenderingContext2D, x: number, y: number, kind: string, o: any) {
        const r = drawCityBase(c, x, y, kind, o);
        if (o && o.port && kind !== 'site' && kind !== 'ancient') {
            const k = Math.max(3.2, Math.min(4.6, r * 1.05));
            drawAnchor(c, x, y + r + k * 1.05 + 1, k);
        }
        return r;
    }
    function drawCityBase(c: CanvasRenderingContext2D, x: number, y: number, kind: string, o: any) {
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
    function quatrefoilPath(c: CanvasRenderingContext2D, x: number, y: number, R: number) {
        const k = R * 0.56;
        c.beginPath();
        c.moveTo(x, y - R);
        c.bezierCurveTo(x + k, y - R, x + R, y - k, x + R, y);
        c.bezierCurveTo(x + R, y + k, x + k, y + R, x, y + R);
        c.bezierCurveTo(x - k, y + R, x - R, y + k, x - R, y);
        c.bezierCurveTo(x - R, y - k, x - k, y - R, x, y - R);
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

    function drawWonder(c: CanvasRenderingContext2D, x: number, y: number, key: any, state: any, prestige: number, R: number | undefined, buildFrac: number | undefined) {
        // 兼容以 (c, x, y, wonderObj, opts) 形式调用（供时间线/球体/导出共用）
        if (key && typeof key === 'object') {
            const wObj = key, opts = (state && typeof state === 'object') ? state : {};
            const baseMeta = G.DataWonders && G.DataWonders.BASES && G.DataWonders.BASES[wObj.base];
            key = wObj.glyph || (baseMeta && baseMeta.glyph) || 'wPalace';
            const rawSt = opts.building ? 'build' : (wObj.now || 'whole');
            state = rawSt === 'damaged' ? 'hurt' : rawSt === 'converted' ? 'convert' : rawSt === 'rebuilt' ? 'whole' : rawSt;
            prestige = wObj.prestige || 70;
            R = opts.size || (prestige >= 85 ? 8.4 : 7.4);
            buildFrac = opts.building || undefined;
        }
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
            c.setLineDash([]);
            starPath(c, x, y, R * 0.42, R * 0.18, 4);
            c.fillStyle = GOLD_DARK;
            c.fill();
            c.restore();
            return R;
        }
        const isRuin = state === 'ruin', isHurt = state === 'hurt', isUnfin = state === 'unfinished', isConv = state === 'convert';
        if (!isRuin && !isUnfin && prestige >= 85) {
            c.beginPath();
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                c.moveTo(x + dx * (R + 1.2), y + dy * (R + 1.2));
                c.lineTo(x + dx * (R + 3.0), y + dy * (R + 3.0));
            }
            c.strokeStyle = 'rgba(255,253,247,0.92)';
            c.lineWidth = 2.2;
            c.lineCap = 'round';
            c.stroke();
            c.strokeStyle = isHurt ? GOLD_DARK : GOLD;
            c.lineWidth = 1.05;
            c.stroke();
        }
        diamondPath(c, x, y, R);
        if (isUnfin) {
            c.fillStyle = 'rgba(255,253,247,0.94)';
            c.fill();
            c.setLineDash([2.6, 2.0]);
            c.lineWidth = 1.45;
            c.strokeStyle = GOLD;
            c.stroke();
            c.setLineDash([]);
            drawGlyph(c, x, y, key, (R * 1.12) / 24, GOLD_DARK, 2.1);
        } else {
            const g = c.createLinearGradient(x - R, y - R, x + R, y + R);
            if (isRuin) { g.addColorStop(0, '#85745f'); g.addColorStop(1, '#5e5142'); }
            else if (isHurt) { g.addColorStop(0, '#b58e42'); g.addColorStop(1, '#7c5c22'); }
            else { g.addColorStop(0, '#dfa93a'); g.addColorStop(0.55, '#c89024'); g.addColorStop(1, '#9d6b14'); }
            c.shadowColor = 'rgba(42,30,14,0.26)';
            c.shadowBlur = 2.4;
            c.shadowOffsetY = 0.8;
            c.fillStyle = g;
            c.fill();
            c.shadowBlur = 0;
            c.shadowOffsetY = 0;
            c.lineWidth = 1.45;
            c.strokeStyle = PAPER;
            c.stroke();
            diamondPath(c, x, y, Math.max(2, R - 1.75));
            c.lineWidth = 0.65;
            c.strokeStyle = isRuin ? 'rgba(255,250,240,0.42)' : 'rgba(255,246,214,0.75)';
            c.stroke();
            drawGlyph(c, x, y, key, (R * 1.12) / 24, '#fffdf7', 2.2);
            if (isHurt) {
                c.beginPath();
                c.moveTo(x + R * 0.25, y - R * 0.62);
                c.lineTo(x + R * 0.12, y - R * 0.26);
                c.lineTo(x + R * 0.34, y - R * 0.10);
                c.strokeStyle = '#3b2b18';
                c.lineWidth = 1.05;
                c.stroke();
            } else if (isConv) {
                c.beginPath();
                c.arc(x + R * 0.56, y - R * 0.52, 2.0, 0, Math.PI * 2);
                c.fillStyle = HOLY;
                c.fill();
                c.lineWidth = 0.9;
                c.strokeStyle = PAPER;
                c.stroke();
            }
        }
        if (state === 'build' && buildFrac !== undefined) {
            c.beginPath();
            c.arc(x, y, R + 2.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, Math.min(1, buildFrac)));
            c.strokeStyle = GOLD;
            c.lineWidth = 1.8;
            c.lineCap = 'round';
            c.stroke();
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

    function drawWorkPoint(c: CanvasRenderingContext2D, x: number, y: number, key: string, col: string | undefined, state: any, R: any) {
        // 防御性兼容旧调用顺序 (col, radius, isRuinBool)
        if (typeof state === 'number') {
            const oldR = state;
            state = R === true ? 'ruin' : 'active';
            R = oldR;
        }
        R = R || 5.2;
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

    function drawNatural(c: CanvasRenderingContext2D, x: number, y: number, key: any, col: any, isHoly: boolean | undefined, R: number | undefined) {
        // 兼容以 (c, x, y, naturalObj, opts) 形式调用（供球体/导出共用）
        if (key && typeof key === 'object') {
            const nObj = key, opts = (col && typeof col === 'object') ? col : {};
            key = nObj.glyph || 'natPeak';
            col = nObj.col || '#2a7c6f';
            isHoly = nObj.holyRel >= 0;
            R = opts.size || 7.6;
        }
        R = R || 7.6;
        c.save();
        if (isHoly) {
            c.beginPath();
            c.arc(x, y, R + 2.5, 0, Math.PI * 2);
            c.strokeStyle = 'rgba(255,253,247,0.9)';
            c.lineWidth = 2.2;
            c.stroke();
            c.strokeStyle = HOLY;
            c.lineWidth = 1.1;
            c.setLineDash([2.2, 1.8]);
            c.stroke();
            c.setLineDash([]);
        }
        quatrefoilPath(c, x, y, R);
        c.fillStyle = col || '#2a7c6f';
        c.shadowColor = 'rgba(20,45,42,0.22)';
        c.shadowBlur = 2.4;
        c.fill();
        c.shadowBlur = 0;
        c.lineWidth = 1.4;
        c.strokeStyle = PAPER;
        c.stroke();
        drawGlyph(c, x, y, key, (R * 1.26) / 24, '#fffdf7', 2.2);
        c.restore();
        return R;
    }

    function svgWonder(key: string, col = GOLD, size = 20) {
        const ic = GLYPH[key] || GLYPH['wPalace'];
        const bg = `<path d="M12 -2 L26 12 L12 26 L-2 12 Z" style="fill:${col};stroke:${PAPER};stroke-width:2.2"/><path d="M12 1.2 L22.8 12 L12 22.8 L1.2 12 Z" style="fill:none;stroke:rgba(255,246,214,.75);stroke-width:.9"/>`;
        const g = ic.s ? `<path d="${ic.d}" style="fill:none;stroke:#fffdf7;stroke-width:2.4;stroke-linecap:round" transform="translate(3.8 3.8) scale(.68)"/>`
            : `<path d="${ic.d}" style="fill:#fffdf7;stroke:none;fill-rule:evenodd" transform="translate(3.8 3.8) scale(.68)"/>`;
        return `<svg class="mi" viewBox="-5 -5 34 34" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none">${bg}${g}</svg>`;
    }
    function svgWonderCity(size = 20) {
        return `<svg class="mi" viewBox="0 0 24 24" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none"><rect x="3" y="3" width="18" height="18" style="fill:none;stroke:${GOLD};stroke-width:2"/><rect x="7" y="7" width="10" height="10" style="fill:${PAPER};stroke:${INK};stroke-width:1.6"/><rect x="10" y="10" width="4" height="4" style="fill:${INK}"/></svg>`;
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
        const ic = GLYPH[key] || GLYPH['natPeak'];
        const bg = `<path d="M12 -1 C19.5 -1 25 4.5 25 12 C25 19.5 19.5 25 12 25 C4.5 25 -1 19.5 -1 12 C-1 4.5 4.5 -1 12 -1 Z" style="fill:${col};stroke:${PAPER};stroke-width:2"/>`;
        const g = ic.s ? `<path d="${ic.d}" style="fill:none;stroke:#fffdf7;stroke-width:2.4;stroke-linecap:round" transform="translate(3.4 3.4) scale(.72)"/>`
            : `<path d="${ic.d}" style="fill:#fffdf7;stroke:none;fill-rule:evenodd" transform="translate(3.4 3.4) scale(.72)"/>`;
        return `<svg class="mi" viewBox="-4 -4 32 32" width="${size}" height="${size}" style="display:inline-block;vertical-align:-4px;margin-right:6px;flex:none">${bg}${g}</svg>`;
    }

    G.MapIcons = { GLYPH, R0, path, drawCity, drawAnchor, portOf, svgPort, drawFort, drawHoly, drawRuin, drawBadge, drawWonder, drawWonderCityHalo, drawCityWonderPip, drawWorkPoint, drawNatural, svgCity, svgFort, svgHoly, svgRuin, svgBadge, svgWonder, svgWonderCity, svgWorkPoint, svgWorkLine, svgNatural, hexPath, COLORS: { INK, RED, SEL, HOLY, RUIN, PAPER, GOLD, GOLD_DARK, GOLD_LIGHT } };
})(window);
