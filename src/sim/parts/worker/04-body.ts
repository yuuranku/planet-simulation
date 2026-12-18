    function compoFields(fields: any) {
        const { P, Cl, Hy, Cv } = fields, W = P.W, H = P.H, N = W * H, E = Hy.dispElev || P.elev;
        const ev = new Int16Array(N), rg = new Uint8Array(N), bi = new Uint8Array(N), vg = new Uint8Array(N), fl = new Uint8Array(N), sd = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            ev[i] = Math.max(-32000, Math.min(32000, Math.round(E[i])));
            bi[i] = Cl.biome[i];
            vg[i] = Math.max(0, Math.min(255, Math.round(Cl.veg[i])));
        }
        // 起伏：可分离的最大 / 最小滤波（半径 2 格，经向环绕）
        const R = 2, mx = new Float32Array(N), mn = new Float32Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let a = -1e9, b = 1e9;
                for (let k = -R; k <= R; k++) {
                    const v = Math.max(0, E[y * W + ((x + k) % W + W) % W]);
                    if (v > a)
                        a = v;
                    if (v < b)
                        b = v;
                }
                mx[y * W + x] = a;
                mn[y * W + x] = b;
            }
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let a = -1e9, b = 1e9;
                for (let k = -R; k <= R; k++) {
                    const yy = Math.min(H - 1, Math.max(0, y + k)), j = yy * W + x;
                    if (mx[j] > a)
                        a = mx[j];
                    if (mn[j] < b)
                        b = mn[j];
                }
                rg[y * W + x] = Math.min(255, Math.round((a - b) / 16));
            }
        // 到水边（海或湖）的距离：两遍倒角距离变换，单位 1/16 格
        const D = new Float32Array(N), INF = 1e6;
        for (let i = 0; i < N; i++) {
            const water = P.elev[i] <= 0 || Hy.lake[i];
            D[i] = water ? 0 : INF;
            if (water)
                fl[i] |= 1;
            // 低四位是水陆、湿地、冰雪和湖泊，高四位是同一位置的魔法地貌。
            const surface = fields.M?.surface;
            if (surface && !Hy.lake[i]) fl[i] |= surface.zone[i] << 4;
            if (Hy.lake[i])
                fl[i] |= 8;
            if ((Hy.wetSoft && Hy.wetSoft[i] > 0.42) || (Hy.deltaSoft && Hy.deltaSoft[i] > 0.42))
                fl[i] |= 2;
            if (Cl.snow[i] === 2 || Cl.snow[i] === 4)
                fl[i] |= 4;
        }
        const pass = (fw: boolean) => {
            for (let yy = 0; yy < H; yy++) {
                const y = fw ? yy : H - 1 - yy;
                for (let xx = 0; xx < W; xx++) {
                    const x = fw ? xx : W - 1 - xx, i = y * W + x;
                    if (!D[i])
                        continue;
                    let v = D[i];
                    const dx = fw ? -1 : 1, yp = y - (fw ? 1 : -1);
                    v = Math.min(v, D[y * W + ((x + dx + W) % W)] + 1);
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, D[yp * W + x] + 1, D[yp * W + ((x - 1 + W) % W)] + 1.4142, D[yp * W + ((x + 1) % W)] + 1.4142);
                    }
                    D[i] = v;
                }
            }
        };
        pass(true);
        pass(false);
        pass(true);
        for (let i = 0; i < N; i++)
            sd[i] = Math.min(255, Math.round(D[i] * 16));
        // 到驿道 / 官道（含铁路）的距离：山与林在道路两侧让出一条路廊，路像是画进地形里的
        const rd = new Uint8Array(N), RD = new Float32Array(N).fill(1e6), Rv = Cv.roads || {};
        for (const key of ['trunk', 'regional', 'rail'])
            for (const l of Rv[key] || [])
                for (let k = 0; k + 3 < l.length; k += 2) {
                    const ax = l[k], ay = l[k + 1];
                    let bx = l[k + 2];
                    const by = l[k + 3];
                    bx -= Math.round((bx - ax) / W) * W;
                    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
                    for (let t = 0; t <= n; t++) {
                        const x = ax + (bx - ax) * t / n, y = ay + (by - ay) * t / n, yi = Math.floor(y);
                        if (yi < 0 || yi >= H)
                            continue;
                        RD[yi * W + ((Math.floor(x) % W) + W) % W] = 0;
                    }
                }
        const pass2 = (fw: boolean) => {
            for (let yy = 0; yy < H; yy++) {
                const y = fw ? yy : H - 1 - yy;
                for (let xx = 0; xx < W; xx++) {
                    const x = fw ? xx : W - 1 - xx, i = y * W + x;
                    if (!RD[i])
                        continue;
                    let v = RD[i];
                    const dx = fw ? -1 : 1, yp = y - (fw ? 1 : -1);
                    v = Math.min(v, RD[y * W + ((x + dx + W) % W)] + 1);
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, RD[yp * W + x] + 1, RD[yp * W + ((x - 1 + W) % W)] + 1.4142, RD[yp * W + ((x + 1) % W)] + 1.4142);
                    }
                    RD[i] = v;
                }
            }
        };
        pass2(true);
        pass2(false);
        pass2(true);
        for (let i = 0; i < N; i++)
            rd[i] = Math.min(255, Math.round(RD[i] * 16));
        return { W, H, ev, rg, bi, vg, fl, sd, rd, tree: fields.P.ancient?.tree, magicStrength: fields.M?.surface?.strength.slice() };
    }
    function globeBiomeColors(biomes: any) {
        // Keep established globe colors for biome IDs 0–12; newer biomes use climate's color definitions.
        const legacy = [[236, 240, 243], [138, 136, 112], [58, 86, 56], [146, 152, 92], [78, 118, 60], [44, 92, 52], [134, 132, 84], [184, 162, 122], [210, 180, 132], [162, 152, 92], [92, 124, 54], [40, 88, 40], [142, 130, 118]];
        return biomes.map(([, color]: any, index: number) => {
            if (legacy[index])
                return legacy[index];
            const rgb = parseInt(color.slice(1), 16);
            return [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
        });
    }
    function globeAssets(w: number, h: number) {
        const { P, Cl, Hy } = world, W = P.W, H = P.H, N = W * H, e = P.elev;
        const albedo = new Uint8ClampedArray(w * h * 4), water = new Uint8ClampedArray(w * h * 4), relief = new Uint8ClampedArray(w * h * 4);
        const BIO = globeBiomeColors(GWor.Climate.BIOMES);
        const SNOW = [0, 0.45, 1, 0.3, 1];
        // 1) 每格地表色（含高山裸岩、积雪），只在陆地上做加权模糊：群系来自较粗的气候网格，直接取格会出现方块
        let C = new Float32Array(N * 3), Wt = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            if (e[i] <= 0 || Hy.lake[i])
                continue;
            const bi = Cl.biome[i] === 255 ? 3 : Cl.biome[i], c = BIO[bi] || BIO[3];
            let r = c[0], g = c[1], b = c[2];
            if (e[i] > 2200 && bi !== 0) {
                const t = Math.min(1, (e[i] - 2200) / 2600) * 0.6;
                r += (128 - r) * t;
                g += (120 - g) * t;
                b += (112 - b) * t;
            }
            C[i * 3] = r;
            C[i * 3 + 1] = g;
            C[i * 3 + 2] = b;
            Wt[i] = 1;
        }
        const blur = (S: any, ch: number, R: number) => {
            const O = new Float32Array(S.length), T = new Float32Array(S.length);
            for (let y = 0; y < H; y++)
                for (let c = 0; c < ch; c++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += S[(y * W + ((k % W) + W) % W) * ch + c];
                    for (let x = 0; x < W; x++) {
                        T[(y * W + x) * ch + c] = acc;
                        acc += S[(y * W + (x + R + 1) % W) * ch + c] - S[(y * W + ((x - R) % W + W) % W) * ch + c];
                    }
                }
            for (let x = 0; x < W; x++)
                for (let c = 0; c < ch; c++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += T[(Math.min(H - 1, Math.max(0, k)) * W + x) * ch + c];
                    for (let y = 0; y < H; y++) {
                        O[(y * W + x) * ch + c] = acc;
                        acc += T[(Math.min(H - 1, y + R + 1) * W + x) * ch + c] - T[(Math.max(0, y - R) * W + x) * ch + c];
                    }
                }
            return O;
        };
        const RB = Math.max(2, Math.round(W / 700));
        for (let it = 0; it < 2; it++) {
            C = blur(C, 3, RB);
            Wt = blur(Wt, 1, RB);
        }
        const snowF = new Float32Array(N);
        for (let i = 0; i < N; i++)
            snowF[i] = SNOW[Cl.snow[i]] || 0;
        const snowB = blur(blur(snowF, 1, 2), 1, 2);
        const kS = 1 / 25 / 25;
        const depthB = blur(blur(Float32Array.from(e, (v: number) => Math.min(0, v)), 1, 3), 1, 3);
        const kD = 1 / 49 / 49;
        const lakeF = blur(Float32Array.from(Hy.lake), 1, 1).map(v => v / 9);
        const bil = (A: any, x: number, y: number, ch = 1, c = 0) => {
            let sx = x - 0.5, sy = Math.min(H - 1.001, Math.max(0, y - 0.5));
            sx = ((sx % W) + W) % W;
            const x0 = sx | 0, tx = sx - x0, x1 = x0 + 1 === W ? 0 : x0 + 1, y0 = sy | 0, ty = sy - y0, y1 = Math.min(H - 1, y0 + 1);
            return (A[(y0 * W + x0) * ch + c] * (1 - tx) + A[(y0 * W + x1) * ch + c] * tx) * (1 - ty) + (A[(y1 * W + x0) * ch + c] * (1 - tx) + A[(y1 * W + x1) * ch + c] * tx) * ty;
        };
        const n2 = GWor.Noise.simplex2(world.cfg.seed + 5150), R = world.cfg.radius * 1000, dyM = Math.PI * R / H;
        const sx = W / w, sy = H / h;
        const M = world.M, paintRealm = M?.surface && GWor.Render.realmPainter(world,'globe');
        const forest=P.ancient?.tree && GWor.Render.forestSurface(P.ancient.tree,'globe');
        const tint = [0,0,0,0,0,0];
        for (let py = 0; py < h; py++) {
            const row = paintRealm && GWor.Render.sampleRow((py+.5)*sy,H,W,H);
            const gy = (py + 0.5) * sy, lat = (90 - gy / H * 180) * Math.PI / 180, dxM = Math.max(0.05, Math.cos(lat)) * 2 * Math.PI * R / W;
            for (let px = 0; px < w; px++) {
                const gx = (px + 0.5) * sx, o = (py * w + px) * 4;
                // 轻微的域扭曲让群系过渡呈有机形状
                const wx = gx + n2(gx * 0.11, gy * 0.11) * 0.9, wy = gy + n2(gy * 0.11 + 40, gx * 0.11) * 0.9;
                const h0 = bil(e, gx, gy), lk = bil(lakeF, gx, gy) >= 0.5, isWater = h0 <= 0 || lk;
                const sn = bil(snowB, gx, gy) * kS;
                let r: number, g: number, b: number;
                if (isWater) {
                    const d = lk ? 900 : Math.max(-h0 * 0.35, -bil(depthB, gx, gy) * kD), t = Math.min(1, d / 4500); // 湖泊与外海同一水色（按深水处理）
                    r = 46 - 34 * t;
                    g = 112 - 70 * t;
                    b = 142 - 62 * t;
                    if (d < 160) {
                        const s = 1 - d / 160;
                        r += 18 * s;
                        g += 34 * s;
                        b += 22 * s;
                    }
                    if (sn > 0.55) {
                        const a = Math.min(1, (sn - 0.55) / 0.3);
                        r += (226 - r) * a;
                        g += (233 - g) * a;
                        b += (240 - b) * a;
                    }
                }
                else {
                    const wt = Math.max(1e-6, bil(Wt, wx, wy));
                    // 多尺度颗粒：大片植被疏密 + 中尺度斑块 + 细颗粒，避免“平涂色块”
                    const nz = n2(gx * 0.35, gy * 0.35) * 0.07 + n2(gx * 1.6, gy * 1.6) * 0.05 + n2(gx * 5.3, gy * 5.3) * 0.035 + n2(gx * 13, gy * 13) * 0.02;
                    r = bil(C, wx, wy, 3, 0) / wt * (1 + nz);
                    g = bil(C, wx, wy, 3, 1) / wt * (1 + nz * 1.1);
                    b = bil(C, wx, wy, 3, 2) / wt * (1 + nz);
                    // 坡度裸岩与高海拔碎石：陡坡露出岩石色，高山更灰
                    const sl = Math.hypot((bil(e, gx + 0.5, gy) - bil(e, gx - 0.5, gy)) / dxM, (bil(e, gx, gy - 0.5) - bil(e, gx, gy + 0.5)) / dyM);
                    const rock = Math.min(0.75, Math.max(0, (sl - 0.012) * 18) + Math.max(0, (h0 - 2600) / 3000));
                    if (rock > 0) {
                        const rr2 = 122 + 18 * n2(gx * 4, gy * 4);
                        r += (rr2 - r) * rock;
                        g += (rr2 - 8 - g) * rock;
                        b += (rr2 - 16 - b) * rock;
                    }
                    if (sn > 0.05) {
                        const a = Math.min(0.95, sn * 1.05);
                        r += (240 - r) * a;
                        g += (243 - g) * a;
                        b += (246 - b) * a;
                    }
                }
                if (paintRealm && !lk) {
                    tint[0]=r; tint[1]=g; tint[2]=b;
                    if (paintRealm(gx,gy,row,!isWater,tint,h0)) {
                        r=tint[0]; g=tint[1]; b=tint[2];
                    }
                }
                if (forest && !isWater) {
                    tint[0]=r; tint[1]=g; tint[2]=b;
                    if (forest(gx,gy,tint)) {
                        r=tint[0]; g=tint[1]; b=tint[2];
                    }
                }
                albedo[o] = r;
                albedo[o + 1] = g;
                albedo[o + 2] = b;
                albedo[o + 3] = 255;
                const wv = isWater && sn < 0.85 ? 255 : 0;
                water[o] = water[o + 1] = water[o + 2] = wv;
                water[o + 3] = 255;
                if (isWater) {
                    relief[o] = 128;
                    relief[o + 1] = 128;
                    relief[o + 2] = 255;
                    relief[o + 3] = 255;
                    continue;
                }
                const ex = (Math.max(0, bil(e, gx + 0.6, gy)) - Math.max(0, bil(e, gx - 0.6, gy))) / (1.2 * dxM), ey = (Math.max(0, bil(e, gx, gy - 0.6)) - Math.max(0, bil(e, gx, gy + 0.6))) / (1.2 * dyM);
                let tx = -ex * 12, ty = -ey * 12, tz = 1;
                const l = Math.hypot(tx, ty, tz);
                tx /= l;
                ty /= l;
                tz /= l;
                relief[o] = Math.round(tx * 127 + 128);
                relief[o + 1] = Math.round(ty * 127 + 128);
                relief[o + 2] = Math.round(tz * 127 + 128);
                relief[o + 3] = 255;
            }
        }
        return { albedo, water, relief };
    }
    function basinOutlet(P: any, Hy: any, cell: number) {
        const shown = Hy.basinOutlets[Hy.basinId[cell] - 1];
        if (shown)
            return shown;
        const markedLakes = P.editedLakes || P.terrainImport?.lakes;
        for (let steps = 0; steps < Hy.down.length; steps++) {
            const next = Hy.down[cell];
            if (next < 0)
                return { cell, kind: Hy.lake[cell] ? 'lake' : 'inland' };
            if (P.elev[next] <= 0 && !markedLakes?.[next])
                return { cell, kind: 'ocean' };
            cell = next;
        }
        return null;
    }
    // 总览球体共用地貌索引，风系的浮点栅格仍留在推演线程。
    function magicView({ schools, nodes, ley, lines, storms, sites, source, settings, regions, cW, cH, surface }: any) {
        // 星球预览使用低分辨率 regions，地图点选与地貌查询共用逐格的 zone。
        return { schools, nodes, ley, lines, storms, sites, source,
            ...(settings.terrain ? { regions, cW, cH, zone:surface.zone } : {}) };
    }
    function magicProbe(fields: any, i: number, gx: number, gy: number, season: number) {
        const { M, P } = fields;
        const wind = M.dom[i], tide = GWor.Render.magicTide(M, gy / P.H, season);
        const u = M.U[i], v = M.V[i];
        let node: any, best = Infinity;
        for (const n of M.nodes) {
            const dx = Math.abs(n.x - gx);
            const dist = Math.hypot(Math.min(dx, P.W - dx) * Math.sin(Math.PI * gy / P.H), n.y - gy);
            if (dist < best) { best = dist; node = n; }
        }
        const j = Math.floor(gy)*P.W + Math.floor(gx);
        const zone = M.surface?.zone[j], strength = zone ? M.surface.strength[j] : 0;
        const tree=P.ancient?.tree;
        const leaf=tree && P.elev[j]>0 && !fields.Hy.lake[j] && GWor.WorldTree.sample(tree,gx-.5,gy-.5);
        return { zone, strength, canopy: leaf && Math.round(leaf.crown*100), root: leaf && Math.round(leaf.root*100), mana: Math.min(100, Math.round(M.mana[i] * tide)), wind, node: node?.name,
            share: Math.round(100 * M.winds[wind][i] / Math.max(0.0001, M.mana[i])),
            speed: (Math.hypot(u, v) * tide).toFixed(1),
            direction: ['北','东北','东','东南','南','西南','西','西北'][(Math.round(Math.atan2(u, v) * 4 / Math.PI) + 8) % 8] };
    }
    function probe(gx: number, gy: number, season: number, fields: any = world, wantBasin = false, populationRenderer?: any) {
        const { P, Cl, Hy, K } = fields, Cv = mapSociety(fields);
        const W = P.W, H = P.H;
        gx = ((gx % W) + W) % W;
        if (gy < 0 || gy >= H)
            return null;
        const rawCell = (gy | 0) * W + (gx | 0);
        const surveyedCoast = P.surveyedShore?.(gx, gy);
        const lake = P.surveyedLake ? P.surveyedLake(gx,gy)>0 : !!Hy.lake[rawCell];
        const land = !lake && (surveyedCoast ?? P.elev[rawCell]) > 0;
        const anchor = land && P.surveyedAnchor ? P.surveyedAnchor(gx,gy) : -1;
        const fi = anchor >= 0 ? anchor : rawCell;
        const vi = (Math.floor(fi/W) >> 1)*Cv.W + ((fi%W) >> 1);
        const ci = Math.min(P.cH - 1, (gy / H * P.cH) | 0) * P.cW + Math.min(P.cW - 1, (gx / W * P.cW) | 0);
        const bed=P.elev[fi], measured=P.surveyedRelief?.(gx,gy) ?? bed;
        const e = lake ? Math.max(0, Hy.lakeLv?.[fi] ?? Hy.dispElev[fi])
            : surveyedCoast == null ? bed : land ? Math.max(.5,measured) : Math.min(-.5,measured);
        const lakeDepth: any = lake ? Math.max(0, bed <= 0 ? -bed : e - (bed + (Hy.lakeBedShift?.get(fi) || 0))) : null;
        const row = GWor.Render.sampleRow(gy, H, W, H);
        // 各专题都查指针所在的同一原始网格。分类交界的混色仅影响显示。
        const outlet = wantBasin && (land || lake) ? basinOutlet(P, Hy, fi) : null;
        let climateCell: any = null;
        if (land) {
            const lapse = Math.max(0, bed) * 0.0065;
            // 世界完成后释放全图四季细网格。按推演时的相同格心插值取回本格的八个样本。
            const centerX = Math.floor(gx) + 0.5, centerY = Math.floor(gy) + 0.5;
            const climateRow = GWor.Render.sampleRow(centerY, H, K.cW, K.cH);
            const center = (field: any) => [Math.fround(GWor.Render.sampleGrid(field, centerX, W, climateRow, K.cW))];
            const cellWeather = { Ts: K.T0.map(center), Ps: K.Ps.map(center) };
            const temperatures = cellWeather.Ts.map(([v]: any) => v - lapse);
            const rain = cellWeather.Ps.map(([v]: any) => v);
            const latitude = 90 - (Math.floor(gy) + 0.5) / H * 180;
            const north = Math.max(0, Math.min(1, 0.5 + latitude / 20));
            const runoff = new Float64Array(4);
            const annualRunoff = GWor.Hydro.runoffSeasons(cellWeather, 0, bed, runoff);
            climateCell = {
                ...GWor.Climate.temperatureMonths(...temperatures),
                temperatures, rain, summerRain: rain[1] * north + rain[3] * (1 - north),
                winterRain: rain[3] * north + rain[1] * (1 - north),
                annualRunoff, seasonRunoff: runoff[season]
            };
        }
        const weatherRow = GWor.Render.sampleRow(gy, H, K.cW, K.cH);
        const weatherAt = (field: any) => GWor.Render.sampleGrid(field, gx, W, weatherRow, K.cW);
        const referencePressure = weatherAt(K.Pr[season]);
        if (climateCell && GWor.Climate.KOPPEN[Cl.koppen[fi]]?.[0].startsWith('Dw')) {
            const summer = gy <= H / 2 ? 1 : 3, winter = 4 - summer;
            const su = weatherAt(K.U[summer]), sv = weatherAt(K.V[summer]);
            const wu = weatherAt(K.U[winter]), wv = weatherAt(K.V[winter]);
            climateCell.monsoonReversal = weatherAt(K.monsoon[summer]) > 0.5 && weatherAt(K.monsoon[winter]) < -0.5 &&
                Math.hypot(su, sv) > 0.5 && Math.hypot(wu, wv) > 0.5 && su * wu + sv * wv < 0;
        }
        const vRow = GWor.Render.sampleRow(gy, H, Cv.W, Cv.H);
        const valueAt = (field: any) => GWor.Render.sampleGrid(field, gx, W, vRow, Cv.W);
        const k = Cv.countryF ? Cv.countryF[fi] : Cv.country[vi], pr = Cv.provinceF ? Cv.provinceF[fi] : Cv.province[vi];
        const human = fields.Hc?.Pol.human, snapshot = human?.snapshots.at(-1), region = fields.Hc ? Math.max(0, fields.Hc.regionF[fi]) : 0;
        const govDays = GWor.HistoryAdministration.presentValue(fields, fi, vi, true);
        const gov = GWor.HistoryAdministration.presentValue(fields, fi, vi, false);
        const groups: any[] = [];
        if (land && region && snapshot)
            for (let p = snapshot.offsets[region]; p < snapshot.offsets[region + 1]; p++) {
                const culture = snapshot.culture[p];
                const religion = snapshot.religion[p], source = fields.historyCv || Cv;
                const ancientList = fields.Hc?.D?.ancient;
                groups.push({ species: snapshot.species[p], culture, cultureName: culture <= -2 ? (ancientList?.[-2 - culture]?.name || null) : source.cultures[culture]?.name || null, religion, religionName: source.religions[religion]?.name || null, population: snapshot.population[p] });
            }
        const economy = human?.economy;
        return {
            human: snapshot ? { region, year: snapshot.year, calculatedThroughYear: snapshot.calculatedThroughYear, groups, economy: land && region ? {
                    demand: economy.foodDemand[region], available: economy.foodAvailable[region],
                    production: economy.foodProduction[region], imported: economy.foodImport[region], exported: economy.foodExport[region],
                    extra: economy.militaryExtra?.[region], laborLoss: economy.militaryLaborLoss?.[region],
                    hoursPerFoodYear: economy.unitCost[region], guards: economy.guards[region], afterFort: economy.foodAfterFort[region]
                } : null } : null,
            magic: fields.M ? magicProbe(fields, ci, gx, gy, season) : null,
            newWorld: land && !!Cv.hist?.newW?.[vi], lat: 90 - gy / H * 180, lon: gx / W * 360 - 180, elev: Math.round(e), land, lake, lakeDepth: lake ? Math.round(lakeDepth) : null,
            tann: Cl.Tann[fi], pann: Cl.Pann[fi], koppen: Cl.koppen[fi], biome: Cl.biome[fi], climateCell,
            ...(climateCell ? { ts: climateCell.temperatures[season], ps: climateCell.rain[season] } : GWor.Render.seasonalSample(P, Hy, K, gx, gy, season)), referencePressure,
            pres: GWor.Climate.surfacePressure(referencePressure, weatherAt(K.T0[season]), e),
            wind: [weatherAt(K.U[season]), weatherAt(K.V[season])],
            monsoon: weatherAt(K.monsoon[season]), currentHeat: weatherAt(K.coastalAnomaly),
            current: !land && !lake ? [weatherAt(K.curU), weatherAt(K.curV)] : null,
            plate: P.plate[ci], basin: Hy.basinId[fi], flow: land ? Hy.q[fi] : 0,
            irrigation: land && Hy.q[fi] >= Hy.qth * 0.5 && Hy.irrigationReliability ? Hy.irrigationReliability[fi] / 255 : null,
            basinOutlet: outlet ? { kind: outlet.kind, lat: 90 - (Math.floor(outlet.cell / W) + 0.5) / H * 180,
                lon: (outlet.cell % W + 0.5) / W * 360 - 180 } : null,
            country: k, province: pr, dejure: Cv.dejureF ? Cv.dejureF[fi] : -1, dejureRoot: Cv.dejureRootF ? Cv.dejureRootF[fi] : -1, dejureKing: Cv.dejureKing && region ? Cv.dejureKing.of[region] : -1, species: Cv.speciesF ? Cv.speciesF[fi] : Cv.species[vi], culture: Cv.cultureF ? Cv.cultureF[fi] : Cv.culture[vi], language: Cv.languageF ? Cv.languageF[fi] : Cv.language[vi], religion: Cv.religionF ? Cv.religionF[fi] : Cv.religion[vi], nominal: Cv.nominal[vi],
            gov: gov / 255, govDays, tribe: Cv.tribe[vi], jimi: Cv.jimi ? Cv.jimi[vi] : -1, pop: land ? Cv.popDensity[vi] : 0, populationMap: populationRenderer && land ? populationRenderer.samplePopulation(gx, vRow, [0, 0])[0] : null, agri: land ? valueAt(Cv.agri) : 0, hab: land ? valueAt(Cv.hab) : 0, snow: Cl.snow[fi], frost: Cl.frost[fi], veg: land && Cl.veg ? GWor.Render.sampleGrid(Cl.veg, gx, W, row, W) / 255 : -1,
            soil: land ? GWor.Soil.sample(fields, fi) : null
        };
    }
    // ---------- 地图与人物共用的道路、渡运及越野导航 ----------
    let roadNet: any = null;
    function roadRoute(points: any, mode: any, year: any) {
        if (year != null) {
            if (!world.history)
                throw Error('请先载入该世界已有历史。');
            const navigate = GWor.Navigation.historyRouter(world.historySource || world);
            if (points.length !== 2)
                throw Error('历史旅程需要起点与终点。');
            const place = (p: any) => ({ kind: p.city == null ? 'rural' : 'city', id: p.city, x: p.x, y: p.y });
            return navigate(place(points[0]), place(points[1]), year, mode);
        }
        if (!roadNet)
            roadNet = GWor.Navigation.buildNetwork(atlas);
        return GWor.Navigation.route(roadNet, points, mode);
    }
    // ---------- 城市生成器：只读世界输入（town-input-v1），由城市 Worker 生成街区 ----------
    // ---------- 渐进瓦片：先发预览帧（关闭缩放细节，快数倍），再按横条带补全细节 ----------
    // 条带之间会让出控制权：取消的请求不再继续算，悬浮查询等消息也能及时处理
    interface StripRenderRegion {
        w: number;
        h: number;
        x0: number;
        y0: number;
        s: number;
    }
    interface StripRenderReq extends StripRenderRegion {
        pad?: number;
        topic?: string;
        overview?: boolean;
        nativeBands?: boolean;
        firstFrame?: StripRenderRegion | null;
        aux?: { dpr?: number; [key: string]: unknown };
        [key: string]: unknown;
    }
    interface StripRenderBuffer extends Uint8ClampedArray {
        surfaceMask?: Uint8ClampedArray;
    }
    interface StripRenderJob {
        id: number;
        req: StripRenderReq;
        renderer: { render: (req: Record<string, unknown>) => StripRenderBuffer };
        post: (msg: Record<string, unknown>, transfers?: Transferable[]) => void;
        previewed: boolean;
        row: number;
        pixels?: Uint8ClampedArray | null;
        cancelled?: boolean;
    }
    function abortStripJobs() {
        for (const job of STRIP_JOBS.values())
            job.post({ type: 'aborted', requestType: 'render', id: job.id });
        STRIP_JOBS.clear();
    }
    const STRIP_JOBS = new Map<number, StripRenderJob>(); // id -> job
    let stripScheduled = false;
    const STRIP_ROWS = 64;
    // Yield between strips for cancellations and input without chaining timers.
    const stripChannel = inWorker && typeof MessageChannel === 'function' ? new MessageChannel() : null;
    if (stripChannel) stripChannel.port1.onmessage = runStrips;
    function scheduleStrips() {
        if (stripScheduled) return;
        stripScheduled = true;
        if (stripChannel) stripChannel.port2.postMessage(null);
        else setTimeout(runStrips, 0);
    }
    // 缩小与跨经线平移也要有完整底图，完整地表与条带在其后细化。
    function renderOverviewStep(job: StripRenderJob) {
        const req = job.req, first = !job.previewed, region = first && req.firstFrame ? req.firstFrame : req;
        const { w,h,x0,y0,s } = region;
        if (first && req.topic==='magic' && world.M && job.renderer===RWor) {
            const buf=GWor.Render.magicPreview(world,{...req,...region});
            job.previewed=true;
            job.post({type:'frame',id:job.id,w,h,buf,preview:true},[buf.buffer]);
            return false;
        }
        const band = first ? Math.max(12, Math.floor((req.topic === 'compo' ? 100000 : 220000) / w)) : STRIP_ROWS;
        const rows = Math.min(band, h - job.row);
        const overlap = req.topic === 'compo' ? Math.ceil(3 * Math.min(3, req.aux?.dpr || 1)) : 0;
        const top = Math.min(job.row, overlap), bottom = Math.min(h - job.row - rows, overlap);
        const strip = job.renderer.render({ ...req, x0, y0: y0 + (job.row - top) * s, s,
            w, h: top + rows + bottom, preview: first, sharpOverview: first });
        job.pixels ||= new Uint8ClampedArray(w * h * 4);
        job.pixels.set(strip.subarray(top * w * 4, (top + rows) * w * 4), job.row * w * 4);
        job.row += rows;
        if (job.row < h) return false;
        const complete = !first || (s >= .9 && w === req.w && req.topic !== 'compo');
        job.post({ type: 'frame', id: job.id, w, h, buf: job.pixels, preview: !complete }, [job.pixels.buffer]);
        if (complete) return true;
        job.previewed = true;
        job.row = 0;
        job.pixels = null;
        return false;
    }
    function runStrips() {
        stripScheduled = false;
        let job = STRIP_JOBS.values().next().value;
        let firstNative: StripRenderJob | null = null;
        for (const queued of STRIP_JOBS.values()) {
            if (queued.req.overview && !queued.previewed) {
                job = queued;
                firstNative = null;
                break;
            }
            if (!firstNative && queued.req.nativeBands)
                firstNative = queued;
        }
        // 首帧底图已送达后，当前可见视口的全部高清瓦片条带均优先于后台全图精化，消除放大后等待全图条带的延迟。
        if (firstNative && job?.req.overview && job.previewed)
            job = firstNative;
        if (!job)
            return;
        STRIP_JOBS.delete(job.id);
        try {
            if (job.req.overview) {
                if (!renderOverviewStep(job)) STRIP_JOBS.set(job.id, job);
            } else if (!job.previewed) {
                job.previewed = true;
                const buf = job.renderer.render(Object.assign({}, job.req, { preview: true }));
                const mask = buf.surfaceMask;
                job.post({ type: 'frame', id: job.id, req: job.req, buf, mask, preview: true }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                STRIP_JOBS.set(job.id, job); // 预览已发，排到队尾继续细节条带
            }
            else {
                const pad = job.req.pad || 0, s = job.req.s;
                const n = Math.min(STRIP_ROWS, job.req.h - job.row);
                let buf: Uint8ClampedArray = job.renderer.render(Object.assign({}, job.req, { h: n + 2 * pad, y0: job.req.y0 + (job.row - pad) * s })); // 条带自带 pad 圈（render 会再向外扩一圈）提供接缝上下文，裁剪后与整幅逐位一致
                let mask = (buf as StripRenderBuffer).surfaceMask;
                if (pad) { // render 返回的已是裁剪后（req.w 宽）的图，pad 圈落在首尾各 pad 行；取中间内容行
                    const w2 = job.req.w, c2 = new Uint8ClampedArray(w2 * n * 4);
                    for (let r = 0; r < n; r++)
                        c2.set(buf.subarray((r + pad) * w2 * 4, (r + pad + 1) * w2 * 4), r * w2 * 4);
                    if (mask) {
                        const m2 = new Uint8ClampedArray(w2 * n * 4);
                        for (let r = 0; r < n; r++)
                            m2.set(mask.subarray((r + pad) * w2 * 4, (r + pad + 1) * w2 * 4), r * w2 * 4);
                        mask = m2;
                    }
                    buf = c2;
                }
                job.post({ type: 'strip', id: job.id, y: job.row, h: n, buf, mask }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                job.row += n;
                if (job.row < job.req.h)
                    STRIP_JOBS.set(job.id, job);
                else
                    job.post({ type: 'stripEnd', id: job.id });
            }
        }
        catch (err: unknown) {
            const msg = err instanceof Error ? (err.stack || err.message) : String(err);
            job.post({ type: 'error', id: job.id, requestType: 'render', message: msg });
        }
        if (STRIP_JOBS.size)
            scheduleStrips();
    }
    // ---------- 生成后的覆盖层（等高线 / 风场 / 洋流 / 等压线 / 国界省界 / 专题注记）----------
    // 世界一建好就发 ready 让地图开始渲染，覆盖层拆成小块任务在后台分时推进：
    // 每个任务之间让出控制权，且瓦片渲染（STRIP_JOBS）优先，全部完成后一次送达主线程
    let OVERLAY_DATA: any = null, OVERLAY_GEN = 0, overlayPost: any = null;
    const OVERLAY_TASKS: Array<() => void> = [];
    let overlayTimer = 0;
    function scheduleOverlays() { if (!overlayTimer && overlayPost)
        overlayTimer = setTimeout(runOverlay, 0); }
    function runOverlay() {
        overlayTimer = 0;
        if (!overlayPost || rollbackCurrent)
            return;
        if (Array.from(STRIP_JOBS.values()).some((job: StripRenderJob)=>!job.previewed)) {
            overlayTimer = setTimeout(runOverlay, 20);
            return;
        } // 首张底图优先，图层与精绘交替，拖动时也能拿到国界和河流。
        if (!OVERLAY_TASKS.length) { // 全部完成：一次送达
            const p = overlayPost, data = OVERLAY_DATA, gen = OVERLAY_GEN;
            OVERLAY_DATA = null;
            overlayPost = null;
            if (p && data)
                p({ type: 'overlays', data, worldGen: gen });
            return;
        }
        try {
            const task = OVERLAY_TASKS.shift();
            if (task) task();
        }
        catch (err: unknown) {
            OVERLAY_TASKS.length = 0;
            const p = overlayPost;
            OVERLAY_DATA = null;
            overlayPost = null;
            if (p)
                p({ type: 'error', message: err instanceof Error ? (err.stack || err.message) : String(err) });
            return;
        }
        scheduleOverlays();
    }
    // 首开只传地图、战史统计与折叠卡片需要的字段。完整军报和结算流水由当前世界持有。
    const waitingHistory = new Set<any>();
    const historyJobs = new Map(), historyIds = new WeakMap();
    function campaignBrief(c: any) {
        const { id, attacker, defender, source, target, startTime, resultTime, endTime, objective, status,
            route, forces, battle, siege, naval, allies, control } = c;
        const brief: any = { id, attacker, defender, source, target, startTime, resultTime, endTime, objective, status };
        if (!forces) return brief;
        const force = (f: any) => ({ mobilized: f.mobilized, deaths: f.deaths });
        brief.forces = { attacker: force(forces.attacker), defender: force(forces.defender) };
        if (allies) brief.allies = allies;
        // 连续行军只需时点、阶段与双方进度，实际查询月份时才解出逐帧对象。
        const motion: any = brief.motion = [];
        for (const n of c.timeline)
            motion.push(n.at, n.phase, n.attacker.progress, n.attacker.active, n.defender.progress, n.defender.active);
        if (!battle) return brief;
        brief.battle = { kind: battle.kind };
        brief.route = { kind: route.kind, points: route.points };
        brief.control = { to: control.to };
        if (naval) brief.naval = { fought: naval.fought, won: naval.won };
        if (siege) brief.siege = { city: siege.city, fort: !!siege.fort, walls: !!siege.walls,
            outcome: siege.outcome, posture: siege.posture,
            garrison: { total: siege.garrison.total }, relief: { n: siege.relief.n } };
        if (c.tactics?.length) brief.tactics = c.tactics.map((t: any) => t.id === 'ambush' ? { id: t.id, detail: t.detail } :
            t.id === 'supply-raid' ? { id: t.id, effect: { attackerShortage: t.effect?.attackerShortage } } : { id: t.id });
        return brief;
    }
    function sendHistoryBatch(id: any, post: any) {
        const job = historyJobs.get(id);
        if (!job)
            return;
        while (job.field < job.fields.length) {
            const key = job.fields[job.field], items = job.military[key];
            if (job.offset >= items.length) {
                job.field++;
                job.offset = 0;
                continue;
            }
            const batch = items.slice(job.offset, job.offset + (key === 'campaigns' ? 768 : 128));
            job.offset += batch.length;
            post({ type: 'historyChunk', id, key, data: key === 'campaigns' ? batch.map(campaignBrief) : batch });
            return;
        }
        historyJobs.delete(id);
        post({ type: 'history', id, done: true });
    }
    // ---------- 世界创作台的推演服务（不改动当前世界） ----------
    const half = (A: any, W: number, H: number) => {
        const w = W >> 1, hh = H >> 1, o = new Float32Array(w * hh);
        for (let y = 0; y < hh; y++)
            for (let x = 0; x < w; x++) {
                const a = A[2 * y * W + 2 * x], b = A[2 * y * W + 2 * x + 1], c = A[(2 * y + 1) * W + 2 * x], d = A[(2 * y + 1) * W + 2 * x + 1];
                o[y * w + x] = (a + b + c + d) / 4;
            }
        return o;
    };
    const geographicPotential: any = new WeakMap();
    function geographicFields(fields: any, cfg: any, progress: any) {
        const key = humanConfigKey(cfg), cached = geographicPotential.get(fields.Cl);
        if (cached?.key === key && cached.M === fields.M)
            return cached.values;
        const values = GWor.Society.run(fields.P, fields.Cl, fields.Hy, stageConfig(cfg, 's'), progress, { M: fields.M, geographyOnly: true });
        geographicPotential.set(fields.Cl, { key, M: fields.M, values });
        return values;
    }
    function currentCell(cv: any, city: any) {
        return Math.max(0, Math.min(cv.H - 1, Math.floor(city.y / 2))) * cv.W +
            ((Math.floor(city.x / 2) % cv.W) + cv.W) % cv.W;
    }
    // The recorded census already contains the original urban inhabitants.
    // Remove only the difference at their original location, then put urban
    // additions at today's actual site. Restart this calculation from history
    // every time, including when restoring or reverting a saved edit.
    function currentPopulation(world: any, base: any, geography: any) {
        const cv = world.Cv, h = base.hist, R = world.Hc.R, delta = new Map();
        function add(city: any, sign: number) {
            if (!city.pop || city.tier === 'site')
                return;
            const i = currentCell(cv, city);
            delta.set(i, (delta.get(i) || 0) + sign * city.pop);
        }
        for (const city of base.cities)
            add(city, -1);
        for (const city of cv.cities)
            add(city, 1);
        for (const [i, n] of delta)
            if (!n)
                delta.delete(i);
        if (!delta.size && !geography) {
            cv.popDensity = base.popDensity;
            cv.populationDensitySmoothed = base.populationDensitySmoothed;
            for (const key of Object.keys(base.stats))
                if (key === 'population' || key.startsWith('populationDensity'))
                    cv.stats[key] = base.stats[key];
            return false;
        }
        const current = geography || h, regions = R.regionOf;
        let additions = 0, removals = 0;
        for (const n of delta.values()) {
            if (n > 0)
                additions += n;
            else
                removals -= n;
        }
        let remaining = Math.max(0, base.stats.population - removals);
        cv.popDensity = geography ? new Float32Array(h.N) : base.popDensity.slice();
        if (geography || removals) {
            const totals = new Float64Array(R.nR + 1), census = world.Hc.Pol.human.snapshots.at(-1);
            for (let r = 1; r <= R.nR; r++)
                for (let j = census.offsets[r]; j < census.offsets[r + 1]; j++)
                    totals[r] += census.population[j];
            for (const [i, n] of delta)
                if (n < 0 && regions[i])
                    totals[regions[i]] = Math.max(0, totals[regions[i]] + n);
            const weight = geography ? new Float64Array(R.nR + 1) : R.weight;
            if (geography)
                for (let i = 0; i < h.N; i++)
                    if (regions[i] && current.land[i] && !current.ice[i])
                        weight[regions[i]] += current.weight[i];
            GWor.HistoryApply.distributePopulation(cv, { ...h, weight: current.weight, area: current.area }, { ...R, weight }, totals);
            let distributed = 0;
            for (let i = 0; i < h.N; i++) {
                if (!current.land[i] || current.ice[i])
                    cv.popDensity[i] = 0;
                distributed += cv.popDensity[i] * current.area[Math.floor(i / h.W)];
            }
            if (!distributed)
                remaining = 0;
            const factor = distributed ? remaining / distributed : 0;
            for (let i = 0; i < h.N; i++)
                cv.popDensity[i] *= factor;
        }
        // Editor cities occupy the fine dry mask. A real coastal settlement may
        // fall in a population cell whose sampled center lies offshore.
        const settledCoasts = new Set();
        for (const [i, n] of delta)
            if (n > 0) {
                cv.popDensity[i] += n / current.area[Math.floor(i / h.W)];
                if (!current.land[i] || current.ice[i])
                    settledCoasts.add(i);
            }
        cv.stats.population = Math.round(remaining + additions);
        populationDensityScale(cv, settledCoasts);
        return true;
    }
    function refreshAdministration(world: any, base: any, geography: any, affected: any, changedCells: any, realms: any = new Set()) {
        const cv = world.Cv, h = base.hist || world.authoredGeography, current = geography || h, { N, W, cellKm } = h;
        const D = GWor.HistoryAdministration;
        // 沿用分省的治理半径。松散诸部用该政体已标出的直辖范围，交通速度照时代计算。
        const limits = cv.countries.map((c: any) => {
            const profile = GWor.RegimeProvinces.PROFILE[GWor.AdminSys.classOfCountry(c)];
            const range = c.loose ? c.gradKm / cv.admin.walk : profile?.cap;
            return (c.regimeOverride || world.authoredGeography) && range > 0 ? Math.min(range,cv.admin.response) : cv.admin.response;
        });
        const direct = new Set(), fallback = new Map();
        const district = (i: number) => cv.province[i] >= 0 ? cv.province[i] : -2-cv.country[i];
        // 底稿可只画国家。行政中心用于估算路程，不据此新建城市、省份或指定首都。
        const capitals = cv.countries.map((c: any) => cv.cities[c.capital]);
        for (const city of cv.cities) {
            const k = city.country;
            if (k < 0 || city.tier === 'site' || city.ruined || cv.countries[k]?.capital >= 0) continue;
            if (!capitals[k] || city.pop > capitals[k].pop) capitals[k] = city;
        }
        const centers = cv.countries.map((c: any, k: number) => {
            const pole = capitals[k] || (Number.isFinite(c.lx) && Number.isFinite(c.ly) ? {x:c.lx,y:c.ly} : null);
            const i = pole ? currentCell(cv,pole) : -1;
            if (c.gradKm && (c.regimeOverride || !(c.gradCell>=0))) c.gradCell = i;
            return i;
        });
        const tier = new Uint8Array(N), legs = new Map(), walk = new Float32Array(N), road = new Float32Array(N);
        const cell = (x: number, y: number) => currentCell(cv, { x, y });
        function trace(line: any, visit?: any) {
            let km = 0;
            for (let i = 2; i < line.length; i += 2) {
                let dx = line[i] - line[i - 2];
                dx -= Math.round(dx / (W * 2)) * W * 2;
                const dy = line[i + 1] - line[i - 1], n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
                const row = Math.max(0, Math.min(h.H - 1, Math.floor((line[i - 1] + line[i + 1]) / 4)));
                km += Math.hypot(dx * h.cosL[row], dy) * cellKm / 2;
                if (visit)
                    for (let j = 0; j <= n; j++)
                        visit(cell(line[i - 2] + dx * j / n, line[i - 1] + dy * j / n));
            }
            return km;
        }
        for (const [k, v] of [['local', 1], ['regional', 2], ['trunk', 3]] as any[])
            for (const line of cv.roads[k])
                trace(line, (i: number) => { tier[i] = Math.max(tier[i], v); });
        cv.roads.sea.forEach((line: any, i: number) => {
            const s = cv.roadSources?.sea?.[i];
            if (!s || s.needsRebuild || s.cityA == null || s.cityB == null)
                return;
            const a = cv.cities[s.cityA], b = cv.cities[s.cityB];
            if (!a || !b)
                return;
            const x = currentCell(cv, a), y = currentCell(cv, b), days = trace(line) / cv.admin.sea;
            for (const [from, to] of [[x, y], [y, x]]) {
                if (!legs.has(from))
                    legs.set(from, []);
                legs.get(from).push([to, days]);
            }
        });
        const days = cv.govDays = base.govDays.slice(), gov = cv.gov = base.gov.slice(), distance = new Float64Array(N).fill(Infinity);
        const queue = new GWor.HistoryRegions.Heap(1024);
        for (let i = 0; i < N; i++) {
            const p = cv.province[i];
            const k = cv.country[i];
            if (!geography && !affected.has(p) && !changedCells[i] && !realms.has(k)) continue;
            gov[i] = 0;
            days[i] = Infinity;
            if (!current.land[i] || current.ice[i] || k < 0 || p>=0 && cv.provinces[p]?.country!==k) continue;
            const country = cv.countries[k];
            if (country.gradKm && !(country.gradCell>=0)) country.gradCell=i;
            if (p<0) direct.add(k);
            if (p<0 || !(cv.provinces[p].seat>=0)) {
                const d=district(i), province=cv.provinces[p];
                const pole=province && Number.isFinite(province.lx) && Number.isFinite(province.ly)
                    ? currentCell(cv,{x:province.lx,y:province.ly}) : centers[k];
                if (!fallback.has(d) || i===centers[k] || (i===pole && fallback.get(d)!==centers[k])) fallback.set(d,i);
            }
            const edge = { km: 1, rough: 4 * current.eN[i] + 20 * current.slopeN[i] };
            walk[i] = D.landDays(edge, cv.admin, false);
            road[i] = D.landDays(edge, cv.admin, true);
        }
        cv.directCountries = direct;
        const seatCells = [], sites = new Map(cv.cities.filter((c: any) => c.tier === 'site').map((c: any) => [c.baseIndex, c]));
        for (const p of affected) {
            const provincial = cv.provinces[p];
            let seat = cv.cities[provincial.seat];
            if (!seat) {
                const site: any = sites.get(base.provinces[provincial.baseIndex]?.seat);
                if (!site)
                    continue;
                const x = (Math.floor(site.x) % world.P.W + world.P.W) % world.P.W, f = Math.floor(site.y) * world.P.W + x;
                if (cv.provinceF[f] !== p)
                    continue;
                seat = site;
            }
            const i = currentCell(cv, seat), budget=limits[provincial.country];
            fallback.delete(p);
            seatCells.push(i);
            if (cv.province[i] === p && current.land[i] && !current.ice[i]) {
                distance[i] = 0;
                queue.push(i, 0);
                continue;
            }
            // A fine-grid promontory or small island can contain the seat although
            // the coarse center falls offshore. Connect only across its actual land.
            const y0 = Math.floor(i / W), FW = world.P.W;
            for (let k = 0; k < 8; k++) {
                const j = h.NB[i * 8 + k];
                if (j < 0 || !walk[j] || cv.province[j] !== p)
                    continue;
                let dx = (j % W + .5) - seat.x / 2;
                dx -= Math.round(dx / W) * W;
                const dy = (Math.floor(j / W) + .5) - seat.y / 2;
                const steps = Math.max(1, Math.ceil(4 * Math.max(Math.abs(dx), Math.abs(dy))));
                let inside = true;
                for (let n = 0; n <= steps; n++) {
                    const x = (Math.floor(seat.x + 2 * dx * n / steps) % FW + FW) % FW, y = Math.floor(seat.y + 2 * dy * n / steps);
                    if (cv.provinceF[y * FW + x] !== p) {
                        inside = false;
                        break;
                    }
                }
                const cost = Math.hypot(dx * h.cosL[y0], dy) * cellKm * walk[j];
                if (inside && cost <= budget && cost < distance[j]) {
                    distance[j] = cost;
                    queue.push(j, cost);
                }
            }
        }
        for (const i of fallback.values()) {
            distance[i]=0;
            queue.push(i,0);
        }
        function relax(i: number, j: number, d: number) {
            if (j < 0 || !walk[j] || cv.country[j] !== cv.country[i] || cv.province[j] !== cv.province[i] || d > limits[cv.country[i]] || d >= distance[j])
                return;
            distance[j] = d;
            queue.push(j, d);
        }
        while (queue.n) {
            const i = queue.pop(), d = queue.top;
            if (d !== distance[i])
                continue;
            gov[i] = D.control(d, limits[cv.country[i]]);
            days[i] = d;
            const cos = h.cosL[Math.floor(i / W)];
            for (let k = 0; k < 8; k++) {
                const j = h.NB[i * 8 + k];
                if (j < 0)
                    continue;
                const len = cellKm * (k === 1 || k === 6 ? 1 : k === 3 || k === 4 ? cos : Math.hypot(1, cos));
                const costs = tier[i] && tier[j] ? road : walk;
                relax(i, j, d + len * .5 * (costs[i] + costs[j]));
            }
            for (const [j, days] of legs.get(i) || [])
                relax(i, j, d + days);
        }
        for (const i of seatCells) {
            gov[i] = 255;
            days[i] = 0;
        }
        cv.roadTier = tier;
    }
    // 现世改地后重新定位魔法胜景，原推演的历史场址仍由 historySource 保存。
