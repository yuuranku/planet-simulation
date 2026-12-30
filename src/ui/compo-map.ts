/* 综合地图 · 符号层：地形水系 × 植被覆盖。
 * 符号取自两张照参考图笔法生成的手绘符号表（地形植被、聚落图例），透明底，切成图集。
 * 摆放：世界坐标上的“错行格点”（每一行错开半格，行距小于列距，像老地图上一排排叠起来的山与林），
 *   各级格点逐级嵌套：放大时上一级的点全部保留、只补新点（淡入）；抖动只按点的世界坐标取，缩放平移时符号不跳。
 *   山落在粗一级的格点上（大而疏），林落在细一级上（小而密）；山的大小与样式随海拔，雪线以上画雪山。
 *   疏密由数据连续决定（起伏、植被覆盖度），在边缘按点的随机数逐个褪去——没有硬分界线。
 * 绘制：从前到后按纵坐标排序，每个符号内部不透明，叠在一起像山脉与林冠；叠人文图时符号褪成单色墨线。
 * 拖动时用上一帧（带边距）的符号层缩放平移顶替，停下再精画。 */
(function (G: any) {
    'use strict';
    const S: any = { data: null, F: null, pending: null, tiles: new Map(), sprites: new Map(), cache: null };
    // ---------- 场 ----------
    function fields(app: any, d: any = G.Studio?.terrainPreview || app.data) {
        if (!d)
            return null;
        if (S.data === d)
            return S.F;
        if (S.pending !== d) {
            S.pending = d;
            S.loading = app.call('compoFields', { terrainKey: d === app.data ? undefined : d.key }).then((m: {data:unknown}) => {
                if (S.pending !== d)
                    return;
                S.pending = null;
                if ((app.data !== d && G.Studio?.terrainPreview !== d) || !m.data)
                    return;
                S.data = d;
                S.F = m.data;
                S.F.ancients = (d.magic?.sites || []).filter((o: { metrics?: { ancient?: boolean }; proto?: string }) => o?.metrics?.ancient && o.proto!=='magic-worldtree')
                    .map((s: {y:number}) => ({...s,cos:Math.cos((s.y/d.H-.5)*Math.PI)}));
                if (d.magic) S.F.maelstroms = (d.magic.sites || []).filter((s: {proto?:string}) => s?.proto === 'magic-maelstrom');
                S.tiles.clear();
                S.cache = null;
                app.map?.draw();
            }).catch((e: unknown) => { if (S.pending === d)
                S.pending = null; console.warn(e); });
        }
        return null;
    }
    const wrapX = (x: number, W: number) => ((x % W) + W) % W;
    function bil(A: ArrayLike<number>, F: { W: number; H: number }, gx: number, gy: number) {
        const W = F.W, H = F.H;
        const sx = wrapX(gx - 0.5, W), sy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy | 0, ty = sy - yi, yj = Math.min(H - 1, yi + 1);
        return (A[yi * W + xi] * (1 - tx) + A[yi * W + xj] * tx) * (1 - ty) + (A[yj * W + xi] * (1 - tx) + A[yj * W + xj] * tx) * ty;
    }
    const cellOf = (F: { W: number; H: number }, gx: number, gy: number) => Math.min(F.H - 1, Math.max(0, Math.floor(gy))) * F.W + Math.floor(wrapX(gx, F.W));
    function hash(a: number, b: number, c: number) { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 7919, 0x165667b1) ^ Math.imul((c | 0) + 104729, 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
    const rnd = (h: number, k: number) => (hash(h, k, 77) & 0xffff) / 65536;
    const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // ---------- 错行格点：第 n 级列距 g = G0/2^n、行距 0.58g，奇数行错开半格；各级嵌套 ----------
    const G0 = 8, NMIN = -3, NMAX = 12, ROW = 0.58, TB = 24;
    // 点的身份：最细一级上的整数坐标 X=(2i+(j&1))·2^(11-n)，Y=j·2^(12-n)；出生级 = 最粗的那一级
    function birth(X: number, Y: number) { for (let m = NMIN; m <= NMAX; m++) {
        const sy = Math.pow(2, NMAX - m);
        if (Y % sy)
            continue;
        const jm = Y / sy, sx = Math.pow(2, NMAX - 1 - m);
        if (X % sx)
            continue;
        if (((X / sx) & 1) === (jm & 1))
            return m;
    } return NMAX; }
    // 同一种地物轮换几个手绘版本（同一只手画的不同剪影），一片山、一片林不再像复制粘贴
    const VAR: Record<string, [string, number][]> = { T0: [['T', 0], ['M', 0], ['M', 1], ['M', 2], ['M', 3]], T1: [['T', 1], ['M', 4], ['M', 5], ['M', 6], ['M', 7]], T2: [['T', 2], ['M', 8], ['M', 10], ['M', 11]], T3: [['T', 3], ['M', 9], ['M', 10]],
        T4: [['T', 4], ['M', 12], ['M', 15]], T5: [['T', 5], ['M', 13], ['M', 14]], T8: [['T', 8], ['W', 0], ['W', 1], ['W', 2], ['W', 3]], T9: [['T', 9], ['W', 4], ['W', 5]],
        T10: [['T', 10], ['W', 6], ['W', 7], ['W', 8]], T11: [['T', 11], ['W', 9], ['W', 10]], T12: [['T', 12], ['W', 12], ['W', 13], ['T', 12], ['W', 11]], T13: [['T', 13], ['W', 14], ['W', 15]] };
    function tile(F: any, n: number, tx: number, ty: number, clr: boolean, enchanted: boolean) {
        const key = n + ':' + tx + ':' + ty + ':' + (clr ? 1 : 0) + ':' + +enchanted;
        let T = S.tiles.get(key);
        if (T) {
            S.tiles.delete(key);
            S.tiles.set(key, T);
            return T;
        }
        const g = G0 / Math.pow(2, n), h = g * ROW, ny = Math.ceil(F.H / h);
        T = [];
        for (let j = ty * TB; j < (ty + 1) * TB && j <= ny; j++) {
            if (j < 0)
                continue;
            for (let i = tx * TB; i < (tx + 1) * TB; i++) {
                const X = (2 * i + (j & 1)) * Math.pow(2, NMAX - 1 - n), Y = j * Math.pow(2, NMAX - n), b = birth(X, Y), gb = G0 / Math.pow(2, b);
                const sd = hash(X, Y, 3), x = (i + 0.5 * (j & 1)) * g + (rnd(sd, 1) - 0.5) * 0.36 * gb, y = j * h + (rnd(sd, 2) - 0.5) * 0.3 * gb * ROW;
                if (y < 0 || y >= F.H)
                    continue;
                const k = classify(F, x, y, sd, b, n, enchanted);
                if (k) {
                    // 树冠和草叶从落点向上延伸，给相邻冰原、熔岩及荒地的边沿留白。
                    if (F.magicStrength && ((k.a === 'T' && k.s >= 8 && k.s !== 14) ||
                        (k.a === 'P' && (k.s === 10 || k.s === 11 || k.s === 13 || k.s === 15)))) {
                        if (barren(F.fl[cellOf(F, x, y - g * 1.6)] >>> 4) ||
                            barren(F.fl[cellOf(F, x - .65 * g, y - g * .8)] >>> 4) ||
                            barren(F.fl[cellOf(F, x + .65 * g, y - g * .8)] >>> 4)) continue;
                    }
                    k.x = x;
                    k.y = y;
                    k.born = b;
                    k.tv = (sd >>> 9) % 3;
                    k.fx = (k.a === 'P' || k.a === 'W' || (k.a === 'A' && (k.s >= 4 && k.s < 8 || k.s >= 12)) || (k.a === 'T' && k.s >= 8)) && ((sd >>> 13) & 1);
                    k.z *= 0.92 + 0.16 * rnd(sd, 9);
                    {
                        const V = VAR[k.a + k.s];
                        if (V) {
                            const pick = V[(sd >>> 17) % V.length];
                            k.a = pick[0];
                            k.s = pick[1];
                        }
                    }
                    if (clr && F.rd) {
                        const big = (k.a === 'T' && k.s < 8) || k.a === 'M' || (k.a === 'A' && k.z > .7), hg = (big ? 1.5 : 1.25) * g * k.z, need = (big ? 0.75 : 0.5) * g; // 符号向上伸展：沿它的高度取三处，任一处压到路就让开
                        if (bil(F.rd, F, x, y) / 16 < need || bil(F.rd, F, x, y - hg * 0.5) / 16 < need || bil(F.rd, F, x, y - hg) / 16 < need * 0.8)
                            continue;
                    }
                    T.push(k);
                }
            }
        }
        T.sort((a: {y:number}, b: {y:number}) => a.y - b.y);
        S.tiles.set(key, T);
        while (S.tiles.size > 1200)
            S.tiles.delete(S.tiles.keys().next().value);
        return T;
    }
    // ---------- 这一点画什么 ----------
    // 地形图集槽位：0 低山 1 中山 2 高山 3 双峰高山 4 雪山 5 雪峰群 6 丘 7 双丘 8 北方针叶 9 冷杉 10 落叶树 11 热带阔叶 12 雨林簇 13 金合欢 14 沙丘 15 湿地
    // 聚落图集槽位：0 都城 1 大都会 2 城市 3 城镇 4 村落 5 港口 6 圣城 7 要塞 8 遗迹 9 火山 10 草丛 11 灌丛 12 岩石 13 苔原 14 砾石 15 仙人掌
    const FOREST: Partial<Record<number, number[]>> = { 2: [8, 8, 8, 9], 4: [10, 10, 10, 9], 5: [9, 9, 9, 10], 10: [11, 11, 10, 11], 11: [12, 12, 11, 12] };
    const barren = (z: number) => z === 2 || z === 3 || z === 4 || z === 6 || z === 8;
    function classify(F: any, gx: number, gy: number, sd: number, b: number, n: number, enchanted: boolean): any {
        const i = cellOf(F, gx, gy), fl = F.fl[i], zone = fl >>> 4;
        if (fl & 1) return null; // 水涡与浪花沿实际涡流排布，不使用陆地格点。
        const shore = bil(F.sd, F, gx, gy) / 16;
        if (shore < 0.7)
            return null; // 离水边不足 0.7 格：让出海岸与湖岸
        const u = rnd(sd, 3), u2 = rnd(sd, 4), e = bil(F.ev, F, gx, gy), relief = bil(F.rg, F, gx, gy) * 16, lat = Math.abs(90 - gy / F.H * 180);
        const coarse = b <= n - 1, keep = Math.min(1, smooth(0.7, 1.6, shore));
        const frost = zone === 3, fire = zone === 2, dry = barren(zone);
        const strength = zone ? bil(F.magicStrength, F, gx, gy) / 255 : 0;
        // 地貌常驻，特殊图符只占粗格的一小部分。放大后在同一片地上补岩屑，不反复补火舌。
        const accent = zone && enchanted && coarse && G0 / Math.pow(2, b) >= F.W / 240 &&
            rnd(sd, 6) < keep * (.03 + .18 * smooth(.1, .86, strength)) * (b === n - 1 ? .18 : 1);
        const ink = fire ? 1 : zone === 8 ? 2 : zone === 4 || zone === 6 ? 3 : 0;
        // 使用图集中与原生阔叶林相同的木刻。枝缝和根脊为山形与道路留白。
        if (F.tree && Math.abs(gy-.5-F.tree.y)<1.3*F.tree.radius) {
            const p=G.WorldTree.sample(F.tree,gx-.5,gy-.5);
            if(p && coarse && enchanted && p.root>.5 && u<.045*keep) return {a:'D',s:0,z:.70};
            if (p && p.crown>.12 && p.branch<.46 && p.root<.7) {
                if (coarse && enchanted && u2 < .11*keep && p.crown>.28)
                    return {a:'D',s:shore<2.2 ? 3 : 1,z:.59+.28*p.crown};
                if (u < keep*(.19+.55*p.crown)) return {a:'T',s:p.crown>.54 ? 12 : u2>.42 ? 11 : 10,z:.47+.36*p.crown};
                return null;
            }
        }
        if (enchanted && coarse && u < .22*keep && (shore<3.6 || relief>390)) {
            for (const a of F.ancients) {
                const dy=gy-a.y, r=a.metrics.radius;
                if (Math.abs(dy)>1.18*r) continue;
                const dx=(gx-a.x-Math.round((gx-a.x)/F.W)*F.W)*a.cos;
                if (dx*dx+dy*dy>1.4*r*r) continue;
                if (a.proto==='magic-shatter' && shore<3.6) return {a:'D',s:u2<.55?5:6,z:.83+.27*u2};
                if (a.proto==='magic-ringsea' && shore<3.6) return {a:'D',s:dx*dx+dy*dy<.21*r*r?5:6,z:.89};
                if (a.proto==='magic-greatrift' || a.proto==='magic-saltbasin')
                    return {a:'D',s:shore<3.6?7:4,z:.74+.27*u2};
            }
        }
        // 山脊优先；海拔、坡度与原版山脉使用同一套选位规则。
        const mtn = smooth(650, 1250, relief) * Math.max(0.35, smooth(300, 1200, e)) * keep;
        if (mtn > 0.02 && coarse && u < mtn) {
            const hf = smooth(400, 4600, e), snowLine = 4700 - 3400 * Math.pow(Math.min(1, lat / 70), 1.3), bi0 = F.bi[i];
            const ice = frost || (!fire && (lat > 60 || bi0 === 0 || (bi0 === 1 && lat > 52)));
            const snow = ice || (!fire && ((fl & 4) || e > snowLine + (u2 - 0.5) * 500));
            if (frost && accent) return { a: 'A', s: hf > .55 ? 2 : 3, z: .7 + .44 * hf };
            const slot = snow ? (hf > 0.72 && u2 > 0.4 ? 5 : 4) : hf > 0.62 ? (u2 > 0.5 ? 3 : 2) : hf > 0.3 ? (u2 > 0.3 ? 1 : 2) : (u2 > 0.35 ? 0 : 1);
            return { a: 'T', s: slot, z: 0.72 + 0.7 * hf + 0.12 * u2, ice, ink };
        }
        if (mtn > 0.5)
            return null; // 山区里的细格点：留白，山形才读得清
        const hil = smooth(330, 650, relief) * keep * (1 - mtn);
        if (accent) {
            const z = .62 + .27 * strength + .15 * u2;
            if (fire) {
                const flame = smooth(.42, .95, strength) * (.54 + .26 * hil);
                const slot = u > flame ? 6 : u2 < .38 ? 5 : u2 < .78 ? 4 : 7;
                return { a: 'A', s: slot, z };
            }
            if (frost) return { a: 'A', s: hil > .45 ? (u2 < .5 ? 1 : 3) : 0, z };
            if (zone === 4) return { a: 'D', s: u2<.48?8:9, z: z*.88 };
            if (zone === 5) return { a: 'A', s: 13, z: z * 1.12 };
            if (zone === 6) return u2<.52?{a:'D',s:4,z}:{ a: 'A', s: 14, z };
            if (zone === 7) return { a: 'A', s: 15, z: z * .8 };
        }
        if (hil > 0.02 && coarse && u < hil * 0.7)
            return { a: 'T', s: u2 > 0.55 ? 7 : 6, z: 0.62 + 0.15 * u2, ice: frost || (!fire && (lat > 60 || F.bi[i] === 0)), ink };
        // 原有群系在这些地表已经被熔岩、冰川或裸岩替代。关闭胜景标记也不恢复旧林地。
        if (dry) {
            if (!coarse || u >= keep * (.06 + .075 * strength)) return null;
            return { a: 'P', s: u2 < .45 + .25 * hil ? 12 : 14, z: .36 + .18 * u2, ice: frost, ink };
        }
        if (zone === 7)
            return coarse && u < .31 * keep ? { a: 'T', s: 15, z: .48 + .1 * u2 } : null;
        if (fl & 2)
            return u < 0.3 * keep ? { a: 'T', s: 15, z: 0.5 } : null; // 湿地与三角洲
        // 群系：取点附近一格的抖动位置，交界处两种笔法犬牙交错
        const bi = F.bi[cellOf(F, gx + (u2 - 0.5) * 1.8, gy + (rnd(sd, 5) - 0.5) * 1.8)], veg = bil(F.vg, F, gx, gy) / 255;
        const L = FOREST[bi];
        if (L) {
            const dens = smooth(0.22, 0.7, veg) * keep * (1 - 0.6 * hil) * 0.82;
            if (u < dens)
                return { a: 'T', s: L[(sd >>> 6) & 3], z: (bi === 11 ? 0.62 : 0.7) + 0.1 * u2 };
            return null;
        }
        if (!coarse)
            return null; // 疏林草地与荒漠的点景只落在粗格点上：疏朗
        switch (bi) {
            case 1: return u < 0.06 * keep ? { a: 'P', s: 13, z: 0.42 } : null;
            case 3: return u < 0.1 * keep ? { a: 'P', s: 10, z: 0.44 } : null;
            case 6: return u < 0.14 * keep ? { a: 'P', s: 11, z: 0.44 } : null;
            case 7: return u < 0.1 * keep ? { a: 'P', s: 14, z: 0.42 } : u < 0.13 * keep ? { a: 'P', s: 11, z: 0.42 } : null;
            case 8: return u < 0.2 * keep ? { a: 'T', s: 14, z: 0.7 } : u < 0.225 * keep ? { a: 'P', s: 15, z: 0.42 } : u < 0.27 * keep ? { a: 'P', s: 14, z: 0.42 } : null;
            case 9: return u < (0.04 + 0.12 * veg) * keep ? { a: 'T', s: 13, z: 0.6 } : u < 0.16 * keep ? { a: 'P', s: 10, z: 0.42 } : null;
            case 12: return u < 0.14 * keep ? { a: 'P', s: 12, z: 0.44 } : null;
            default: return null;
        }
    }
    // ---------- 图集 ----------
    // 冰脊四式、火隙四式、涡心两式、浪花两式、晶簇、灵树、裂隙、魔瘴。
    const arcane = [
        [23,140,285,126], [346,102,266,166], [665,36,252,252], [963,106,283,160],
        [24,380,270,188], [350,405,254,166], [656,465,269,105], [964,364,287,209],
        [37,689,263,155], [357,685,254,178], [657,696,249,150], [963,700,277,152],
        [39,970,238,212], [312,922,324,269], [643,1042,293,145], [980,925,246,264]
    ].map(([x,y,w,h]) => ({x,y,w,h,pad:0}));
    // 与原木刻同一印刷比例，按每枚剪影独立裁框，避免把相邻图形带进来。
    const ancient = [
        [24,149,293,144],[338,87,274,203],[637,46,282,249],[941,113,294,173],
        [19,379,303,196],[333,384,285,203],[625,391,304,194],[937,407,299,153],
        [34,655,256,231],[328,680,292,198],[625,695,302,186],[951,650,272,232],
        [25,936,291,276],[319,960,302,267],[630,1005,300,207],[933,976,306,226]
    ].map(([x,y,w,h])=>({x,y,w,h,pad:0}));
    const GLY: Record<string, { x: number; y: number; w: number; h: number; pad: number }[]> = { D: ancient, A: arcane, M: [{ "x": 0, "y": 0, "w": 178, "h": 67, "pad": 4 }, { "x": 178, "y": 0, "w": 156, "h": 79, "pad": 4 }, { "x": 334, "y": 0, "w": 197, "h": 81, "pad": 4 }, { "x": 531, "y": 0, "w": 192, "h": 72, "pad": 4 }, { "x": 723, "y": 0, "w": 222, "h": 115, "pad": 4 }, { "x": 0, "y": 115, "w": 220, "h": 120, "pad": 4 }, { "x": 220, "y": 115, "w": 215, "h": 150, "pad": 4 }, { "x": 435, "y": 115, "w": 223, "h": 130, "pad": 4 }, { "x": 658, "y": 115, "w": 177, "h": 206, "pad": 4 }, { "x": 0, "y": 321, "w": 223, "h": 199, "pad": 4 }, { "x": 223, "y": 321, "w": 236, "h": 164, "pad": 4 }, { "x": 459, "y": 321, "w": 231, "h": 180, "pad": 4 }, { "x": 690, "y": 321, "w": 208, "h": 184, "pad": 4 }, { "x": 0, "y": 520, "w": 244, "h": 159, "pad": 4 }, { "x": 244, "y": 520, "w": 245, "h": 164, "pad": 4 }, { "x": 489, "y": 520, "w": 246, "h": 140, "pad": 4 }], W: [{ "x": 0, "y": 0, "w": 101, "h": 156, "pad": 4 }, { "x": 101, "y": 0, "w": 114, "h": 173, "pad": 4 }, { "x": 215, "y": 0, "w": 147, "h": 181, "pad": 4 }, { "x": 362, "y": 0, "w": 168, "h": 182, "pad": 4 }, { "x": 530, "y": 0, "w": 104, "h": 198, "pad": 4 }, { "x": 634, "y": 0, "w": 190, "h": 201, "pad": 4 }, { "x": 824, "y": 0, "w": 131, "h": 139, "pad": 4 }, { "x": 0, "y": 201, "w": 210, "h": 160, "pad": 4 }, { "x": 210, "y": 201, "w": 184, "h": 170, "pad": 4 }, { "x": 394, "y": 201, "w": 202, "h": 167, "pad": 4 }, { "x": 596, "y": 201, "w": 207, "h": 207, "pad": 4 }, { "x": 803, "y": 201, "w": 154, "h": 182, "pad": 4 }, { "x": 0, "y": 408, "w": 191, "h": 158, "pad": 4 }, { "x": 191, "y": 408, "w": 188, "h": 175, "pad": 4 }, { "x": 379, "y": 408, "w": 215, "h": 148, "pad": 4 }, { "x": 594, "y": 408, "w": 178, "h": 116, "pad": 4 }], B: [{ "x": 0, "y": 0, "w": 237, "h": 90, "pad": 4 }, { "x": 237, "y": 0, "w": 225, "h": 87, "pad": 4 }], T: [{ "x": 0, "y": 0, "w": 164, "h": 74, "pad": 4 }, { "x": 164, "y": 0, "w": 214, "h": 119, "pad": 4 }, { "x": 378, "y": 0, "w": 212, "h": 187, "pad": 4 }, { "x": 590, "y": 0, "w": 228, "h": 152, "pad": 4 }, { "x": 0, "y": 187, "w": 213, "h": 172, "pad": 4 }, { "x": 213, "y": 187, "w": 242, "h": 189, "pad": 4 }, { "x": 455, "y": 187, "w": 200, "h": 73, "pad": 4 }, { "x": 655, "y": 187, "w": 232, "h": 93, "pad": 4 }, { "x": 887, "y": 187, "w": 99, "h": 185, "pad": 4 }, { "x": 0, "y": 376, "w": 146, "h": 209, "pad": 4 }, { "x": 146, "y": 376, "w": 153, "h": 158, "pad": 4 }, { "x": 299, "y": 376, "w": 223, "h": 171, "pad": 4 }, { "x": 522, "y": 376, "w": 222, "h": 173, "pad": 4 }, { "x": 744, "y": 376, "w": 227, "h": 145, "pad": 4 }, { "x": 0, "y": 585, "w": 222, "h": 94, "pad": 4 }, { "x": 222, "y": 585, "w": 200, "h": 134, "pad": 4 }], P: [{ "x": 0, "y": 0, "w": 225, "h": 243, "pad": 4 }, { "x": 225, "y": 0, "w": 246, "h": 228, "pad": 4 }, { "x": 471, "y": 0, "w": 217, "h": 155, "pad": 4 }, { "x": 688, "y": 0, "w": 221, "h": 206, "pad": 4 }, { "x": 0, "y": 243, "w": 197, "h": 108, "pad": 4 }, { "x": 197, "y": 243, "w": 246, "h": 182, "pad": 4 }, { "x": 443, "y": 243, "w": 216, "h": 224, "pad": 4 }, { "x": 659, "y": 243, "w": 211, "h": 198, "pad": 4 }, { "x": 0, "y": 467, "w": 216, "h": 161, "pad": 4 }, { "x": 216, "y": 467, "w": 236, "h": 205, "pad": 4 }, { "x": 452, "y": 467, "w": 194, "h": 116, "pad": 4 }, { "x": 646, "y": 467, "w": 216, "h": 118, "pad": 4 }, { "x": 0, "y": 672, "w": 216, "h": 145, "pad": 4 }, { "x": 216, "y": 672, "w": 205, "h": 78, "pad": 4 }, { "x": 421, "y": 672, "w": 196, "h": 79, "pad": 4 }, { "x": 617, "y": 672, "w": 116, "h": 174, "pad": 4 }] };
    const ROADTEX = [{ "y": 0, "h": 66, "len": 1352, "thick": 60 }, { "y": 68, "h": 31, "len": 1352, "thick": 25 }, { "y": 101, "h": 24, "len": 1352, "thick": 18 }], FILES: Record<string, string> = { T: 'terrain', P: 'places', M: 'mtn', W: 'trees', B: 'bridges', R: 'roads', A: 'magic', D:'ancient' };
    const IMG: Record<string, HTMLImageElement> = {};
    let atlasLoad: Promise<void> | undefined;
    let atlasError = '';
    let atlasReady = false;
    // 首页、地形底图不使用图集。首次绘制、图例和导出共用一次加载，失败的图不能送入 drawImage。
    function loadAtlases(): Promise<void> {
        if (atlasLoad) return atlasLoad;
        atlasError = '';
        atlasLoad = Promise.all(Object.entries(FILES).map(async ([key, name]) => {
            if (IMG[key]) return undefined;
            const image = new Image();
            image.src = 'app/compo-' + name + (key === 'A' || key === 'D' ? '.png' : '.webp') + '?build=180010';
            try {
                await image.decode();
                IMG[key] = image;
                return undefined;
            } catch {
                return name;
            }
        })).then(results => {
            const failed = results.filter(Boolean);
            atlasReady = !failed.length;
            if (failed.length) {
                atlasError = '综合地图图集加载失败（' + failed.join('、') + '）。请重新打开世界或重试导出。';
                console.warn(atlasError);
            }
            refreshLegend();
            G.app?.map?.draw();
        });
        return atlasLoad;
    }
    function ok(): boolean {
        if (!atlasLoad) void loadAtlases();
        return atlasReady;
    }
    // 小图：按目标宽度（设备像素，按四分之一倍频程分档）从图集缩出；mono>0 时褪成棕墨单色（叠人文图用）
    // 版画式分色：把生成图里的细碎渐变压成三档平涂（亮面 / 中间 / 暗面），墨线统一成一种棕墨，颜色略褪、略向纸色靠——
    // 整张图的符号像同一块木版套色印出来的，而不是一张张贴图。tone：每个符号的深浅微差；ice：极地与高寒的白山
    const ROCK_INKS = [
        null,
        [[94,63,50], [146,100,71], [196,150,107]], // 火山岩
        [[91,86,95], [145,138,141], [197,188,182]], // 禁魔区的灰岩
        [[108,87,83], [167,136,118], [215,188,160]] // 结晶与裂谷
    ];
    function stylize(d: Uint8ClampedArray, tone: number, ice: boolean, ink: number) {
        const pigments = ROCK_INKS[ink];
        for (let i = 0; i < d.length; i += 4) {
            if (!d[i + 3])
                continue;
            let r = d[i], g = d[i + 1], b = d[i + 2];
            const L = 0.3 * r + 0.59 * g + 0.11 * b;
            if (L < 92) {
                const t = Math.min(1, (92 - L) / 40);
                const ir = ice ? 84 : 72, ig = ice ? 94 : 56, ib = ice ? 106 : 36;
                d[i] = r + (ir - r) * (0.55 + 0.45 * t);
                d[i + 1] = g + (ig - g) * (0.55 + 0.45 * t);
                d[i + 2] = b + (ib - b) * (0.55 + 0.45 * t);
                continue;
            }
            if (ice) {
                const q = L < 150 ? 0.74 : L < 200 ? 0.87 : 0.97, v = q * 255 * tone;
                d[i] = v - 6;
                d[i + 1] = v - 1;
                d[i + 2] = v + 6;
                continue;
            }
            if (pigments) {
                const rock = pigments[L < 140 ? 0 : L < 192 ? 1 : 2];
                d[i] = rock[0] * tone;
                d[i + 1] = rock[1] * tone;
                d[i + 2] = rock[2] * tone;
                continue;
            }
            const q = L < 140 ? 0.56 : L < 192 ? 0.74 : 0.9, k = q * 255 / L;
            r *= k;
            g *= k;
            b *= k;
            const m = (r + g + b) / 3;
            r = m + (r - m) * 0.82;
            g = m + (g - m) * 0.82;
            b = m + (b - m) * 0.82;
            d[i] = r * 0.98 * tone;
            d[i + 1] = g * 0.96 * tone;
            d[i + 2] = b * 0.88 * tone;
        }
    }
    const TONES: number[] = [0.94, 1, 1.05];
    // 小图：按目标宽度（设备像素，按四分之一倍频程分档）从图集缩出；fx 水平翻转、tv 深浅档、ice 白山；mono>0 时褪成棕墨单色（叠人文图用）
    function evictOldestSprite() {
        const oldestKey = S.sprites.keys().next().value;
        if (oldestKey === undefined) return;
        const old = S.sprites.get(oldestKey);
        if (old?.cv) old.cv.width = old.cv.height = 0;
        S.sprites.delete(oldestKey);
    }
    function sprite(a: string, s: number, wd: number, mono: number, fx?: boolean | 0 | 1, tv?: number, ice?: boolean | 0 | 1, ink = 0) {
        fx = fx ? 1 : 0;
        tv = tv || 1;
        ice = ice ? 1 : 0;
        const g = GLY[a][s], b = Math.max(4, Math.round(Math.pow(2, Math.round(Math.log2(wd) * 4) / 4))), key = a + s + ':' + b + ':' + mono + fx + tv + ice + ink;
        let sp = S.sprites.get(key);
        if (sp)
            return sp;
        const iw = b, ih = Math.max(1, Math.round((g.h - 2 * g.pad) * b / (g.w - 2 * g.pad))), cv = document.createElement('canvas');
        cv.width = iw + 2;
        cv.height = ih + 2;
        const c = cv.getContext('2d')!;
        c.imageSmoothingQuality = 'high';
        if (fx) {
            c.translate(cv.width, 0);
            c.scale(-1, 1);
        }
        const sw = g.w - 2 * g.pad, sh = g.h - 2 * g.pad; // 大幅缩小时分两步，线条不发虚
        if (sw > iw * 3) {
            const t = document.createElement('canvas');
            t.width = iw * 2;
            t.height = ih * 2;
            const tc = t.getContext('2d')!;
            tc.imageSmoothingQuality = 'high';
            tc.drawImage(IMG[a], g.x + g.pad, g.y + g.pad, sw, sh, 0, 0, t.width, t.height);
            c.drawImage(t, 1, 1, iw, ih);
            t.width = t.height = 0;
        }
        else
            c.drawImage(IMG[a], g.x + g.pad, g.y + g.pad, sw, sh, 1, 1, iw, ih);
        c.setTransform(1, 0, 0, 1, 0, 0);
        const D = c.getImageData(0, 0, cv.width, cv.height), d = D.data;
        // 冰脊使用雪山的冷色墨线。涡心和浪花保留图集的蓝灰色，不染成陆地的赭墨。
        if (a !== 'B' && !(a === 'A' && s >= 8 && s < 12))
            stylize(d, TONES[tv], !!ice || (a === 'A' && s < 4), ink);
        if (a === 'A' && (s === 8 || s === 9)) {
            // 在缓存图符上削去涡心外圈实边，避免缩放时盖住海水中的螺旋流纹。
            for (let y = 0, i = 3; y < cv.height; y++)
                for (let x = 0; x < cv.width; x++, i += 4) {
                    const r2 = ((2 * x + 1 - cv.width) / iw) ** 2 + ((2 * y + 1 - cv.height) / ih) ** 2;
                    d[i] *= 1 - smooth(.43, 1.05, r2);
                }
        }
        if (mono > 0) {
            const k = mono / 4;
            for (let i = 0; i < d.length; i += 4) {
                const L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] * 0.85 + 52, r = L * 1.02 + 4, gg = L * 0.96, bb = L * 0.84;
                d[i] += (r - d[i]) * k;
                d[i + 1] += (gg - d[i + 1]) * k;
                d[i + 2] += (bb - d[i + 2]) * k;
            }
        }
        c.putImageData(D, 0, 0);
        sp = { cv, w: iw, h: ih };
        if(a==='D' && s===2) {
            sp.alpha=new Uint8Array(iw*ih);
            for(let y=0;y<ih;y++)for(let x=0;x<iw;x++)
                sp.alpha[y*iw+x]=d[((y+1)*(iw+2)+x+1)*4+3];
        }
        S.sprites.set(key, sp);
        if (S.sprites.size > 2400)
            evictOldestSprite();
        return sp;
    }
    // ---------- 道路贴图：生成的手绘路面长条（已拉直、首尾无缝），按弧长沿路线一段段铺上去 ----------
    const RGRADE: Record<string, number> = { trunk: 0, regional: 1, local: 2 }, RTHICK: Record<string, number> = { trunk: 3.1, regional: 2.15, local: 1.45 };
    function roadStrip(gi: number, hDev: number) {
        const m = ROADTEX[gi], hb = Math.max(2, Math.round(hDev * 2) / 2), key = 'R' + gi + ':' + hb;
        let sp = S.sprites.get(key);
        if (sp)
            return sp;
        const k = hb / m.thick, cv = document.createElement('canvas');
        cv.width = Math.max(4, Math.round(m.len * k));
        cv.height = Math.max(2, Math.round(m.h * k));
        const c = cv.getContext('2d')!;
        c.imageSmoothingQuality = 'high';
        if (k < 0.34) {
            const t = document.createElement('canvas');
            t.width = cv.width * 2;
            t.height = cv.height * 2;
            const tc = t.getContext('2d')!;
            tc.imageSmoothingQuality = 'high';
            tc.drawImage(IMG['R'], 0, m.y, m.len, m.h, 0, 0, t.width, t.height);
            c.drawImage(t, 0, 0, cv.width, cv.height);
            t.width = t.height = 0;
        }
        else
            c.drawImage(IMG['R'], 0, m.y, m.len, m.h, 0, 0, cv.width, cv.height);
        sp = { cv, len: cv.width, h: cv.height };
        S.sprites.set(key, sp);
        if (S.sprites.size > 2400)
            evictOldestSprite();
        return sp;
    }
    function paintRoads(mv: any, c: CanvasRenderingContext2D, app: { aux: { roads: boolean } }, ox: number, oy: number, gx0: number, gx1: number, gy0: number, gy1: number) {
        if (app.aux.roads === false || (G.Studio && (G.Studio.terrainDraft || G.Studio.roadDraft)))
            return;
        roadPaths(mv);
        if (!RP || !RP.pts)
            return;
        const v = mv.view, s = v.s, dpr = mv.dpr, W = mv.W, zr = mv.zoomRel(), lv = mv.level(), rw = Math.min(1.45, .76 + .13 * Math.log2(Math.max(1, zr)));
        c.save();
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'medium';
        for (const k of ['local', 'regional', 'trunk']) {
            if (lv < (k === 'local' ? 2 : 1))
                continue;
            const sp = roadStrip(RGRADE[k], RTHICK[k] * rw * dpr), hh = sp.h;
            for (const L of RP.pts[k]) {
                if (L.y1 < gy0 || L.y0 > gy1)
                    continue;
                for (const copy of G.MapView.lineCopies(W, L.x0, L.x1, gx0, gx1)) {
                    const off = copy * W, P = L.p;
                    let u = 0, px = (v.x + (P[0] + off) * s - ox) * dpr, py = (v.y + P[1] * s - oy) * dpr;
                    for (let q = 2; q < P.length; q += 2) {
                        const qx = (v.x + (P[q] + off) * s - ox) * dpr, qy = (v.y + P[q + 1] * s - oy) * dpr;
                        const dx = qx - px, dy = qy - py, length = Math.hypot(dx, dy);
                        if (length < 0.01)
                            continue;
                        const ca = dx / length, sa = dy / length;
                        let done = 0;
                        while (done < length) {
                            const at = u % sp.len, piece = Math.min(length - done, sp.len - at);
                            c.setTransform(ca, sa, -sa, ca, px + ca * done, py + sa * done);
                            c.drawImage(sp.cv, at, 0, Math.max(1, Math.min(piece + 0.6, sp.len - at)), hh, 0, -hh / 2, piece + 0.6, hh);
                            done += piece;
                            u += piece;
                        }
                        px = qx;
                        py = qy;
                    }
                }
            }
        }
        c.restore();
    }
    // ---------- 桥：生成的石拱桥（驿道、官道）与木桥（乡道），顺着道路方向转正，横跨河面 ----------
    function drawBridge(c: CanvasRenderingContext2D, sx: number, sy: number, ang: number, imp: number, wcls: number, zk: number, dpr: number) {
        if (!ok())
            return false;
        const slot = imp >= 2 ? 1 : 0;
        let a = ang;
        while (a > Math.PI / 2)
            a -= Math.PI;
        while (a < -Math.PI / 2)
            a += Math.PI;
        const wCss = Math.max(12, 9 + (wcls || 0) * 2.6) * zk, wd = wCss * dpr, sp = sprite('B', slot, wd, 0), k = wd / sp.w;
        c.save();
        c.setTransform(Math.cos(a) * dpr, Math.sin(a) * dpr, -Math.sin(a) * dpr, Math.cos(a) * dpr, sx * dpr, sy * dpr);
        c.imageSmoothingQuality = 'high';
        const w = sp.cv.width * k / dpr, h = sp.cv.height * k / dpr;
        c.drawImage(sp.cv, -w / 2, -h * 0.58, w, h);
        c.restore();
        return true;
    }
    interface CompoMark {
        a: string; s: number; x: number; y: number; z: number; born: number;
        fx: boolean; tv: number; ice: boolean; ink: number;
    }
    // ---------- 逐帧绘制 ----------
    function paint(mv: any, c: CanvasRenderingContext2D, app: any, ox: number, oy: number, W2: number, H2: number) {
        const F = S.F, v = mv.view, s = v.s, dpr = mv.dpr, zf = Math.max(1, Math.min(2.4, Math.pow(Math.max(1, mv.zoomRel()), 0.3)));
        const enchanted = !!F.magicStrength && !!F.maelstroms && app.aux.naturals !== false;
        const cards: TerrainPaperBatch | undefined = mv.paperBatch;
        const U = 26 * zf, SPT = (cards ? .49 : .36) * U, nStar = Math.log2(G0 * s / SPT); // U：中号山的宽（CSS 像素）；林的格距约为它的 0.36
        const n = Math.max(NMIN + 1, Math.min(NMAX - 1, Math.ceil(nStar - 1e-6))), fade = Math.max(0, Math.min(1, (nStar - (n - 1)) * 1.8 - 0.25));
        const g = G0 / Math.pow(2, n), mg = U * 1.2 / s, clr = !cards && app.aux.roads !== false && mv.zoomRel() >= 2.5; // 道路显示时（区域级起）才让出路廊
        const gx0 = (ox - v.x) / s - mg, gx1 = (ox + W2 - v.x) / s + mg, gy0 = Math.max(0, (oy - v.y) / s - mg * 0.3), gy1 = Math.min(F.H, (oy + H2 - v.y) / s + mg * 1.4);
        const span = TB * g, spanY = TB * g * ROW, rows: CompoMark[][] = [];
        for (let ty = Math.floor(gy0 / spanY); ty <= Math.floor(gy1 / spanY); ty++) {
            const row: CompoMark[] = [];
            for (let tx = Math.floor(gx0 / span); tx <= Math.floor(gx1 / span); tx++)
                for (const o of tile(F, n, tx, ty, clr, enchanted))
                    if (o.x >= gx0 && o.x <= gx1 && o.y >= gy0 && o.y <= gy1)
                        row.push(o);
            row.sort((a, b) => a.y - b.y);
            rows.push(row);
        }
        if (!mv.surfacePass) paintRoads(mv, c, app, ox, oy, gx0, gx1, gy0, gy1); // 道路在符号之下：两侧的山林已让出路廊
        const humA = app.aux.humA > 0.04 ? Math.min(1, app.aux.humA) : 0, mono = Math.round(humA * 4);
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'medium';
        const tree = enchanted && !mv.sphere && F.tree;
        const treeW = tree && AncientArt.width('magic-worldtree', tree.radius * s);
        const clearance = cards && TerrainPaper.clearance(mv, U);
        if (cards) cards.wash = mono / 4;
        const base = U / 214 * dpr; // 图集里中号山宽 214 px
        for (const row of rows)
            for (const o of row) {
                const plant = cards && TerrainPaper.plant(o.a, o.s);
                // 三维山体由高程网格表现，不再叠加手绘山峰、沙丘与碎石。
                if (cards && !plant && o.a !== 'A' && o.a !== 'D') continue;
                let growth = o.born === n ? fade : 1;
                if (plant && growth < 1) {
                    const origin = rnd(hash(Math.round(o.x * 1024), Math.round(o.y * 1024), 53), 4) * .83;
                    growth = smooth(origin, origin + .17, growth);
                }
                let al = growth * (1 - humA * 0.22);
                // 林木退到树干两侧，让主树的轮廓在不同缩放级别都能辨认。
                if (tree && Math.abs(o.y-tree.y-.5)*s < 1.2*treeW) {
                    const dx = o.x-tree.x-.5, dy = (o.y-tree.y-.5)*s;
                    const side = (dx-Math.round(dx/F.W)*F.W)*s;
                    al *= smooth(.21,.68,Math.hypot(side,dy+.25*treeW)/treeW);
                }
                if (al <= 0.02)
                    continue;
                const wd = (o.a === 'A' || o.a === 'D' ? 178 : GLY[o.a][o.s].w) * base * o.z;
                if (cards && plant && clearance) {
                    const room = clearance(o.x, o.y);
                    if (room < .15) continue;
                    const sp = sprite(o.a, o.s, 64, 0, false, 1, o.ice, o.ink);
                    const width = wd / dpr * (.4 + .6 * growth) * (.37 + .63 * room);
                    cards.items.push({
                        image: sp.cv, x: o.x, y: o.y, width, height: width * sp.h / sp.w,
                        flip: !!o.fx, tone: TONES[o.tv], alpha: al
                    });
                    continue;
                }
                const sp = sprite(o.a, o.s, wd, mono, o.fx, o.tv, o.ice, o.ink), k = wd / sp.w;
                const sx = (v.x + o.x * s - ox) * dpr, sy = (v.y + o.y * s - oy) * dpr;
                c.globalAlpha = al;
                // 经纬贴图在高纬会横向压缩，按纬圈长度调整图符宽高。
                const ratio = mv.sphere ? Math.sqrt(Math.max(.32,Math.sin(Math.PI*o.y/F.H))) : 1;
                const dw = sp.cv.width * k / ratio;
                c.drawImage(sp.cv, sx - dw / 2, sy - (sp.h + 1)*k*ratio, dw, sp.cv.height*k*ratio);
            }
        if (enchanted) drawWhirlpools(c, F, mv, ox, oy, W2, H2, U, mono, humA);
        c.restore();
    }
    // 地图底色画旋流，木刻只点出涡眼和外缘的浪头。方向与位置使用地貌生成时的参数。
    function drawWhirlpools(c: CanvasRenderingContext2D, F: any, mv: any, ox: number, oy: number, W2: number, H2: number, U: number, mono: number, humA: number) {
        const v = mv.view, dpr = mv.dpr, span = F.W * v.s;
        for (const p of F.maelstroms) {
            const { phase, spin, radius } = p.metrics, r = radius * v.s;
            if (r < 2) continue;
            const cx = v.x + p.x * v.s - ox, cy = v.y + p.y * v.s - oy;
            if (cy < -r || cy > H2 + r) continue;
            const stretch = 1 / Math.max(.5, Math.sin(Math.PI * p.y / F.H)), rx = stretch * r;
            const detail = smooth(.48, 1.7, r / U);
            const w = Math.min(r * (1.2 + .19 * Math.cos(phase)), U * 1.76);
            const alpha = (1 - humA * .22) * smooth(2, 7, r);
            const core = sprite('A', 8 + (Math.cos(phase) < 0 ? 1 : 0), w * dpr, mono, spin < 0);
            const h = w * core.h / core.w * (.91 + .13 * Math.sin(phase));
            for (let j = Math.ceil((-cx - rx) / span); j <= (W2 + rx - cx) / span; j++) {
                c.save();
                c.translate((cx + j * span) * dpr, cy * dpr);
                c.scale(stretch * dpr, dpr);
                c.save();
                c.rotate(.5 * Math.sin(phase) * spin);
                c.globalAlpha = alpha * (.76 - .42 * detail);
                c.drawImage(core.cv, -w / 2, -h / 2, w, h);
                c.restore();
                // 浪头留在原来的水域，放大时逐步显出，避免涡眼周围重复铺一圈符号。
                if (detail > .01) for (let k = 0; k < 3; k++) {
                    const a = phase + spin * k * 2.14, d = .61 + .17 * Math.sin(phase * 2 + k);
                    const x = Math.cos(a) * d, y = Math.sin(a) * d;
                    const at = cellOf(F, p.x + x * radius * stretch, p.y + y * radius);
                    if ((F.fl[at] >>> 4) !== 1 || !(F.fl[at] & 1)) continue;
                    const width = Math.min(r * .34, U * (.34 + .05 * k));
                    const wave = sprite('A', 10 + (k & 1), width * dpr, mono, spin * x < 0);
                    const height = width * wave.h / wave.w;
                    c.save();
                    c.translate(x * r, y * r);
                    c.rotate(.45 * spin * x);
                    c.globalAlpha = alpha * detail * (.49 + .14 * Math.sin(a));
                    c.drawImage(wave.cv, -width / 2, -height / 2, width, height);
                    c.restore();
                }
                c.restore();
            }
        }
    }
    function draw(mv: any, c: CanvasRenderingContext2D, app: any) {
        const imagesReady = ok();
        if (!fields(app) || !imagesReady || !(mv.vw > 0) || !(mv.vh > 0))
            return;
        // 三维渲染已有带边距的底图缓存，每次换底图需同步更新世界坐标下的纸片实例。
        if (mv.paperBatch) {
            paint(mv, c, app, 0, 0, mv.vw, mv.vh);
            return;
        }
        const v = mv.view, dpr = mv.dpr, key = [S.F.W, app.aux.naturals !== false, Math.round((app.aux.humA || 0) * 4), mv.vw, mv.vh, dpr, app.aux.roads !== false, mv.level(), mv.roadView().level].join(':'), C = S.cache;
        // 拖动 / 缩放中：用上一张精画的符号层（四周带边距）按新视图缩放平移顶替
        if (C && C.key === key && (mv.motionFrame || (!G.Studio?.isOpen && v.s === C.s && v.x === C.x && v.y === C.y && app.aux.humA === C.humA))) {
            const k = v.s / C.s;
            if (k > 0.55 && k < 1.9) {
                c.save();
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.imageSmoothingEnabled = true;
                c.imageSmoothingQuality = 'low';
                const dx = v.x + (C.ox - C.x) * k, dy = v.y + (C.oy - C.y) * k;
                c.drawImage(C.cv, dx * dpr, dy * dpr, C.cv.width * k, C.cv.height * k);
                c.restore();
                return;
            }
        }
        const M = Math.round(Math.max(mv.vw, mv.vh) * 0.22), W2 = mv.vw + 2 * M, H2 = mv.vh + 2 * M;
        const cv = (C && C.cv) || document.createElement('canvas');
        if (cv.width !== Math.round(W2 * dpr) || cv.height !== Math.round(H2 * dpr)) {
            cv.width = Math.round(W2 * dpr);
            cv.height = Math.round(H2 * dpr);
        }
        const cc = cv.getContext('2d');
        cc.setTransform(1, 0, 0, 1, 0, 0);
        cc.clearRect(0, 0, cv.width, cv.height);
        paint(mv, cc, app, -M, -M, W2, H2);
        S.cache = { cv, key, humA: app.aux.humA, s: v.s, x: v.x, y: v.y, ox: -M, oy: -M };
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.drawImage(cv, -M * dpr, -M * dpr);
        c.restore();
    }
    // Use the display's symbol placement for exported raster strips as well.
    async function exportSymbols(app: any, width: number, shift: number, humA: number, sphere = false) {
      const world = app.data;
      if (atlasError) atlasLoad = undefined;
      await Promise.all([loadAtlases(), fields(app, world) ? undefined : S.loading]);
      if (atlasError) throw Error(atlasError);
      if (!S.F || S.data !== world) throw Error('综合地图符号数据未就绪。');
      const scale = width / world.W, zoom = Math.max(1, width / 1400);
      const view = { sphere, view: { x: -shift * scale, y: 0, s: scale }, dpr: 1, zoomRel: () => zoom };
      const style = { aux: { roads: false, humA, naturals: app.auxForTopic('compo').naturals } };
      return (ctx: CanvasRenderingContext2D, y: number, height: number) => {
        if (S.data !== world) throw Error('导出期间世界已切换。');
        paint(view, ctx, style, 0, y, width, height);
        if (sphere || !style.aux.naturals) return;
        for (const site of (world.naturals || [])) {
            const metrics = site?.metrics;
            if (!metrics) continue;
            const kit = metrics.giant;
            const r = (metrics.radius || 0) * scale, w = kit ? LandmarkKits.width(site.proto,r) : AncientArt.width(site.proto, r), cy = site.y * scale - y;
            if (!kit && site.proto !== 'magic-worldtree') continue;
            if (cy < -w || cy > height + w) continue;
            const x = wrapX(site.x - shift, world.W) * scale;
            for (const cx of [x - width, x, x + width]) {
                if (cx < -w || cx > width+w) continue;
                if (kit) LandmarkKits.draw(ctx,site.proto,cx,cy,w,'atlas','whole',LandmarkKits.seed(world.cfg.seed,site.id));
                else AncientArt.draw(ctx, cx, cy, site.proto, r, humA, LandmarkKits.seed(world.cfg.seed,site.id));
            }
        }
      };
    }
    // ---------- 聚落与点景（地图上的城市、要塞、遗迹、火山都用聚落图集） ----------
    const PLACE: Record<string, number> = { capital: 0, metro: 1, city: 2, town: 3, site: 4, port: 5, holy: 6, fort: 7, ruin: 8, volcano: 9 };
    const PLACE_W: Record<string, number> = { capital: 30, metro: 28, city: 23, town: 18, site: 13, port: 22, holy: 22, fort: 16, ruin: 15, volcano: 18 }; // CSS 像素
    const localPlace: Record<string, number[]> ={wizard:[12,20],refuge:[13,22],pier:[14,22],sanctuary:[15,20]};
    // 画在 (sx, sy)：符号底边中点落在聚落位置下方一点；返回符号的屏幕外框 [x0, y0, x1, y1]
    function placeBox(kind: string, sx: number, sy: number, zr: number) { const w = (localPlace[kind]?.[1] || PLACE_W[kind]) * Math.max(0.8, Math.min(1.5, 0.75 + 0.12 * Math.log2(Math.max(1, zr) + 1))), g = localPlace[kind]?ancient[localPlace[kind][0]]:GLY['P'][PLACE[kind]], h = w * (g.h - 2 * g.pad) / (g.w - 2 * g.pad); return [sx - w / 2, sy + w * 0.18 - h, sx + w / 2, sy + w * 0.18]; }
    function drawPlace(c: CanvasRenderingContext2D, kind: string, sx: number, sy: number, zr: number, mono: number) {
        if (!ok() || !localPlace[kind] && PLACE[kind] === undefined)
            return null;
        const dpr = (G.app && G.app.map && G.app.map.dpr) || 1, bx = placeBox(kind, sx, sy, zr), w = (bx[2] - bx[0]) * dpr, sp = localPlace[kind]?sprite('D',localPlace[kind][0],w,mono||0):sprite('P', PLACE[kind], w, mono || 0), k = w / sp.w;
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.imageSmoothingQuality = 'high';
        c.drawImage(sp.cv, bx[0] * dpr - k, bx[1] * dpr - k, sp.cv.width * k, sp.cv.height * k);
        c.restore();
        return bx;
    }
    // 直接绘制寻路后的实测路线，交叉口、过河点和历史地图共用坐标。
    type RoadBounds = Record<string, { p: ArrayLike<number>; x0: number; x1: number; y0: number; y1: number }[]>;
    let RP: { view: object; pts: RoadBounds } | null = null;
    function roadPaths(mv: any) {
        const view = mv.roadView();
        if (RP && RP.view === view)
            return view.paths;
        const pts0: RoadBounds = {};
        for (const k of ['trunk', 'regional', 'local']) {
            pts0[k] = [];
            for (const pts of (view?.lines?.[k] || [])) {
                if (pts.length < 4) continue;
                let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
                for (let q = 0; q < pts.length; q += 2) {
                    if (pts[q] < x0)
                        x0 = pts[q];
                    if (pts[q] > x1)
                        x1 = pts[q];
                    if (pts[q + 1] < y0)
                        y0 = pts[q + 1];
                    if (pts[q + 1] > y1)
                        y1 = pts[q + 1];
                }
                pts0[k].push({ p: pts, x0, x1, y0, y1 });
            }
        }
        RP = { view, pts: pts0 };
        return view.paths;
    }
    // ---------- 悬浮信息用：此处的地貌 ----------
    function landformAt(gx: number, gy: number) {
        const F = S.F;
        if (!F || S.data !== (G.Studio?.terrainPreview || G.app?.data))
            return null;
        const i = cellOf(F, gx, gy);
        if (F.fl[i] & 1)
            return null;
        const e = bil(F.ev, F, gx, gy), r = bil(F.rg, F, gx, gy) * 16;
        const t = r > 1250 ? (e > 3500 ? '高山' : '山地') : r > 650 ? (e > 1500 ? '山地' : '低山') : r > 330 ? (e > 1500 ? '高原丘陵' : '丘陵') : e > 1500 ? '高原' : e > 500 ? '台地与高平原' : '平原';
        return [t, '周边起伏约 ' + Math.round(r / 10) * 10 + ' m'];
    }
    // ---------- 图例 ----------
    const LEG_T: [string, number, string][] = [['T', 1, '山地（起伏越大越密，越高越大）'], ['T', 5, '雪线以上与极地的白山'], ['T', 7, '丘陵'], ['T', 8, '北方针叶林'], ['T', 9, '温带雨林'], ['T', 10, '温带落叶林'], ['T', 11, '热带季雨林'], ['T', 12, '热带雨林'], ['T', 13, '稀树草原'], ['P', 10, '草原'], ['P', 11, '地中海灌丛'], ['T', 14, '沙丘（热带荒漠）'], ['P', 14, '砾漠'], ['P', 13, '冻原'], ['P', 12, '高山草甸与裸岩'], ['T', 15, '湿地与三角洲'], ['P', 9, '火山']];
    const LEG_P: [string, number, string][] = [['P', 0, '都城'], ['P', 1, '大都会'], ['P', 2, '城市'], ['P', 3, '城镇'], ['P', 4, '村落与小聚落'], ['P', 5, '港口城市'], ['P', 6, '圣城'], ['P', 7, '边境要塞'], ['P', 8, '撤守旧关与遗址']];
    function icon(a: string, s: number, ink = 0) { const cv = document.createElement('canvas'), W = 88, H = 64; cv.width = W; cv.height = H; const c: any = cv.getContext('2d'), sp = sprite(a, s, 150, 0, 0, 1, a === 'T' && s === 5 ? 1 : 0, ink), k = Math.min((W - 6) / sp.cv.width, (H - 6) / sp.cv.height); c.imageSmoothingQuality = 'high'; c.drawImage(sp.cv, (W - sp.cv.width * k) / 2, (H - sp.cv.height * k) / 2, sp.cv.width * k, sp.cv.height * k); return cv.toDataURL('image/png'); }
    function roadIcon(kind: string) {
        const cv = document.createElement('canvas'), W = 88, H = 32;
        cv.width = W;
        cv.height = H;
        const c = cv.getContext('2d');
        if (!c || !ok())
            return '';
        if (kind === 'bridge0' || kind === 'bridge1') {
            const g = GLY['B'][kind === 'bridge0' ? 0 : 1], sw = g.w - 2 * g.pad, sh = g.h - 2 * g.pad, k = Math.min((W - 6) / sw, (H - 4) / sh);
            c.drawImage(IMG['B'], g.x + g.pad, g.y + g.pad, sw, sh, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
            return cv.toDataURL('image/png');
        }
        const m = ROADTEX[RGRADE[kind]], hh = ({ trunk: 12, regional: 8, local: 6 } as Record<string, number>)[kind], k = hh / m.thick;
        c.drawImage(IMG['R'], 0, m.y, Math.min(m.len, W / k), m.h, 0, H / 2 - m.h * k / 2, Math.min(m.len * k, W), m.h * k);
        return cv.toDataURL('image/png');
    }
    let legendCache: { t: string; r: string; p: string } | null = null;
    const featureKeys = new Map();
    function cut(slot: number, label: string) {
        if(!featureKeys.has(slot)) featureKeys.set(slot,icon('D',slot));
        return '<span class="cm-leg"><img src="'+featureKeys.get(slot)+'" width="44" height="32" alt=""><em>'+label+'</em></span>';
    }
    function legend() {
        if (!ok())
            return '<p>' + (atlasError || '符号加载中…') + '</p>';
        if (!legendCache)
            legendCache = { t: LEG_T.map(([a, s, n]) => `<span class="cm-leg"><img src="${icon(a, s)}" alt="" width="44" height="32"><em>${n}</em></span>`).join(''), r: [['trunk', '驿道（一级道路）'], ['regional', '官道（二级道路）'], ['local', '乡道（三级道路）'], ['bridge0', '石拱桥（驿道、官道）'], ['bridge1', '木桥（乡道）']].map(([k, n]) => `<span class="cm-leg"><img src="${roadIcon(k)}" alt="" width="44" height="16" style="height:16px"><em>${n}</em></span>`).join(''), p: LEG_P.map(([a, s, n]) => `<span class="cm-leg"><img src="${icon(a, s)}" alt="" width="44" height="32"><em>${n}</em></span>`).join('') };
        if (G.app?.data?.magic?.sites?.length && G.app.aux.naturals) {
            const regions = new Set(G.app.data.magic.sites.map((site:{metrics?:{region?:number}}) => site?.metrics?.region));
            const marks = ([[8,'大漩涡'],[7,'永燃火原'],[1,'霜魂冰原'],[12,'结晶荒原'],[13,'古灵森林'],[14,'虚空裂隙'],[15,'魔瘴沼泽']] as const)
                .filter((_, i) => regions.has(i + 1));
            const woodcuts = G.DataNaturals.PROTOS
                .filter((n: { id: string }) => G.app.data.magic.sites.some(
                    (site: { proto: string; metrics: { ancient?: boolean } }) => site.proto === n.id && site.metrics.ancient
                ))
                .map((n: { id: string; name: string }) =>
                    `<span class="cm-leg"><img src="${AncientArt.icon(n.id)}" width="44" height="32" alt=""><em>${n.name}</em></span>`
                ).join('');
            return { ...legendCache, p:legendCache.p+cut(12,'法师城')+cut(13,'隐修院')+cut(14,'根港')+cut(15,'林地圣所'),
                t:legendCache.t + woodcuts + (regions.has(4)?cut(8,'晶簇'):'') + marks.map(([s,n]) => '<span class="cm-leg"><img src="' + icon('A',s) + '" width="44" height="32" alt=""><em>' + n + '</em></span>').join('') +
                (regions.has(8) ? '<span class="cm-leg"><img src="' + icon('P', 12, 2) + '" width="44" height="32" alt=""><em>禁魔区</em></span>' : '') };
        }
        return legendCache;
    }
    function refreshLegend(): void {
        if (G.app?.topic?.() === 'compo' || G.DeepMap?.layer) G.app?.refreshLegend?.();
    }
    function drawFeature(c: CanvasRenderingContext2D, slot: number, x: number, y: number, width: number){
        if(!ok() || !ancient[slot])return;
        const dpr=Math.max(1,c.getTransform().a), sp=sprite('D',slot,width*dpr,0);
        const h=width*sp.cv.height/sp.cv.width;
        c.drawImage(sp.cv,x-width/2,y-h,width,h);
    }
    function resetWorld(): void {
        if (atlasError) atlasLoad = undefined;
        S.pending = S.loading = S.data = S.F = null;
        RP = null;
        S.tiles.clear();
        for (const sp of S.sprites.values()) {
            if (sp?.cv) sp.cv.width = sp.cv.height = 0;
        }
        S.sprites.clear();
        if (S.cache?.cv) S.cache.cv.width = S.cache.cv.height = 0;
        S.cache = null;
    }
    G.CompoMap = { resetWorld, drawFeature, draw, legend, fields, exportSymbols, roadPaths, drawBridge, roadIcon, drawPlace, placeBox, landformAt, ready: ok, _S: S, _classify: classify };
})(window);
