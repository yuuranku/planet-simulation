/* 星球推演 · 地理奇观、魔法地貌与自然胜景微观测绘（G.TownNaturalGrounds）
 * 严格遵循「自然地貌由地形算法生成，绝不手画矢量假山假地貌」铁律：
 *   - 真实城图（sk.terrainImage 存在）下：完全尊重后端 town-worker.js 原生地形高程场、Hillshade、等高线与海岸碎浪，
 *     前端仅叠极轻盈的微细节（火山口熔岩微光/圣山小坛、大瀑布跌水白丝与观瀑古径、峡谷激流细沫、裂谷热泉轻汽、绿洲树冠）；
 *   - 独立预览或旧存档（无 sk.terrainImage）下：调用 G.TownPrefabKit.renderTerrainPatch（100% 复刻 town-worker.js 的
 *     landscapeArt 色带 + FBM/Ridged Multifractal 高程场 + NW 45° Hillshade + Marching Squares 等高线 + 海岸碎浪）真实演算！ */
(function (G) {
    'use strict';
    const M = Math;
    const TAU = M.PI * 2;
    const smoothstep = (a, b, x) => {
        const t = M.max(0, M.min(1, (x - a) / ((b - a) || 1)));
        return t * t * (3 - 2 * t);
    };

    function shrineSite(sg, cx, cy, half) {
        let best = null, bestCost = Infinity;
        const rMin = M.max(240, half * 0.36), rMax = half * 0.68;
        for (let rr = rMin; rr <= rMax; rr += 45) {
            for (let k = 0; k < 24; k++) {
                const a = (k / 24) * TAU;
                const tx = M.cos(a) * rr, ty = M.sin(a) * rr;
                const g = sampleSiteGeo(sg, cx + tx, cy + ty);
                if (!g || g.land <= 14 || g.slope > 0.18 || (sg.creekDist && g.creekDist < 22)) continue;
                // 四邻域也必须平缓干地，避免贴在悬崖边缘
                let ok = true;
                for (const [dx, dy] of [[24, 0], [-24, 0], [0, 24], [0, -24]]) {
                    const g2 = sampleSiteGeo(sg, cx + tx + dx, cy + ty + dy);
                    if (!g2 || g2.land <= 10 || g2.slope > 0.22) { ok = false; break; }
                }
                if (!ok) continue;
                const cost = g.slope * 220 + rr * 0.04;
                if (cost < bestCost) { bestCost = cost; best = [tx, ty]; }
            }
        }
        return best;
    }

    // 1. 山岳火山簇（nat-summit / nat-volcano / nat-mesa）
    function drawPeakVolcano(c, kit, ns, cx, cy, half, hasNativeDem, city3d) {
        const meta = ns.geoMeta || {};
        const proto = ns.proto || 'nat-summit';
        const isVolcano = proto === 'nat-volcano';
        const isMesa = proto === 'nat-mesa';
        const isSummit = proto === 'nat-summit';
        const baseR = M.min(half * 0.42, 230);
        const seed = G.TownPrefabKit.hash32(ns.id || proto);
        const boxW = baseR * 3.4, boxH = baseR * 3.1;

        kit.pushFrame(cx, cy, 0);

        if (!hasNativeDem) {
            G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm, ridged) => {
                const rr = M.hypot(wx, wy);
                const warpX = wx + fbm(nz, wx / 160, wy / 160, 3) * 42;
                const warpY = wy + fbm(nz, wx / 160 + 7.3, wy / 160 - 4.1, 3) * 42;
                const d = M.hypot(warpX, warpY) / baseR;
                const bg = 18 + fbm(nz, wx / 240, wy / 240, 3) * 14;

                if (isVolcano) {
                    // 真实层状火山锥 DEM + 侵蚀放射冲沟 + 深陷破火山口洼地
                    const ang = M.atan2(wy, wx);
                    const gullies = M.sin(ang * 9 + fbm(nz, wx / 90, wy / 90, 2) * 2.5) * 0.045;
                    const cone = M.pow(M.max(0, 1 - d * 0.84), 1.42) * 320 * (1 + gullies);
                    const crD = M.hypot(wx, wy) / (baseR * 0.24);
                    const craterCut = (1 - smoothstep(0.65, 1.15, crD)) * 125;
                    const rimBump = M.exp(-M.pow((crD - 1.02) / 0.22, 2)) * 26;
                    const elev = bg + cone + rimBump - craterCut;
                    if (crD < 0.62) return { elev, depth: (0.62 - crD) * 28, kind: 4 }; // 破火山口底部炽热熔岩池
                    return { elev, depth: 0, kind: 0 };
                }
                if (isMesa) {
                    // 平顶方山（罗赖马式）：极陡阶梯峭壁 + 微起伏高原平桌 + 外围崩积坡脚
                    const edge = smoothstep(0.56, 0.72, d);
                    const talus = (1 - smoothstep(0.70, 1.16, d)) * 48;
                    const topDetail = (1 - edge) * (fbm(nz, wx / 75, wy / 75, 3) * 10);
                    return { elev: bg + (1 - edge) * 240 + talus + topDetail, depth: 0, kind: 0 };
                }
                // 世界第一高峰：Ridged Multifractal 尖锐冰斗山脊 + 冰川雪线
                const envSlope = M.pow(M.max(0, 1 - d * 0.78), 1.30);
                const rdg = ridged(nz, wx / 170, wy / 170, 4);
                const sub = ridged(nz, wx / 72 + 4.2, wy / 72 - 3.1, 3);
                const elev = bg + envSlope * (250 + 230 * rdg + 65 * sub);
                return { elev, depth: 0, kind: 0 };
            }, {
                cacheKey: `nat:${proto}:${seed}`,
                seed,
                zone: isMesa ? 'redrock' : isVolcano ? 'mountain' : 'alpine',
                snowLine: isSummit ? 245 : 1e9,
                treeLine: isSummit ? 175 : isVolcano ? 155 : 210,
                resW: 280, maxContours: 18, reliefK: isSummit ? 0.8 : isMesa ? 2.6 : 2.3
            });
        }

        // 轻量纯人工/微环境细节叠加（绝不覆盖原生地形，且绝不把建筑钉死在垂直绝壁上！）
        if (isVolcano) {
            // 破火山口极柔和热烟微晕
            const sm = c.createRadialGradient(14, -18, 6, 36, -38, baseR * 0.56);
            sm.addColorStop(0, 'rgba(226,214,196,.34)');
            sm.addColorStop(0.50, 'rgba(218,208,194,.12)');
            sm.addColorStop(1, 'rgba(218,208,194,0)');
            c.fillStyle = sm; c.beginPath(); c.arc(36, -38, baseR * 0.56, 0, TAU); c.fill();
        }

        // 仅在无原生 DEM 的离线展厅撒山脚树；真机已有后端按垂直林线真实分布的林木
        if (!hasNativeDem) {
            const nTrees = isMesa ? 14 : isVolcano ? 12 : 18;
            for (let k = 0; k < nTrees; k++) {
                const a = (k / nTrees) * TAU + (kit.rng() - 0.5) * 0.25;
                if ((meta.hasHolyShrine || ns.holyRel >= 0) && M.abs(M.atan2(M.sin(a - M.PI * 0.5), M.cos(a - M.PI * 0.5))) < 0.35) continue;
                const rr = baseR * (1.02 + kit.rng() * 0.26);
                kit.tryTree(M.cos(a) * rr, M.sin(a) * rr, 3.8 + kit.rng() * 3.4, 2.5);
            }
        }

        // 宗教圣山小坛：真机模式下必须经 sk.siteGeo 搜索真实山脚平缓干地（坡度 < 0.18、避水避溪），绝不挂在绝壁上也不拖断头尾巴！
        if (!city3d && (meta.hasHolyShrine || ns.holyRel >= 0)) {
            if (!hasNativeDem) {
                const sx = -14, sy = baseR * 1.04;
                kit.road([sx + 8, sy + 64, sx + 18, sy + 36, sx + 4, sy + 16], 6.0, 'trail', true, false);
                kit.terrace(sx - 16, sy - 14, 32, 28, { steps: 2, kind: 'hi', h: 5 });
                kit.dome(sx, sy, 7.5, { h: 10, ribs: 8 });
                kit.stair(sx - 4.5, sy + 12, 9, 9, false);
            } else if (kit._siteGeo) {
                const best = shrineSite(kit._siteGeo, cx, cy, half);
                if (best) {
                    const [sx, sy] = best;
                    kit.terrace(sx - 16, sy - 14, 32, 28, { steps: 2, kind: 'hi', h: 5 });
                    kit.dome(sx, sy, 7.5, { h: 10, ribs: 8 });
                    kit.stair(sx - 4.5, sy + 12, 9, 9, false);
                }
            }
        }

        kit.popFrame();
    }

    // 2. 瀑布 / 大湖 / 河口三角洲簇（nat-waterfall / nat-greatlake / nat-delta）
    function drawWaterFall(c, kit, ns, cx, cy, half, hasNativeDem) {
        const meta = ns.geoMeta || {};
        const proto = ns.proto || 'nat-waterfall';
        const fall = kit._siteGeo?.waterfall;
        const ang = fall?.heading ?? meta.heading ?? 0.32;
        const seed = G.TownPrefabKit.hash32(ns.id || proto);
        const boxW = 760, boxH = 560;

        kit.pushFrame(cx, cy, proto === 'nat-waterfall' ? ang - M.PI * 0.5 : 0);

        if (proto === 'nat-waterfall') {
            const riverW = fall ? fall.width : M.max(58, M.min(104, (meta.widthM || 94) * 0.84));
            const cliffLineX = (wx, nz, fbm) => fbm(nz, wx / 145, 1.3, 3) * 34 - M.exp(-M.pow(wx / (riverW * 0.92), 2)) * 20;

            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm, ridged) => {
                    const cyCliff = cliffLineX(wx, nz, fbm);
                    // 上游高台 (+140m) 经阶梯陡崖骤降至下游河谷 (+18m)
                    const dropF = smoothstep(cyCliff - 14, cyCliff + 18, wy);
                    const hill = fbm(nz, wx / 170, wy / 170, 4) * 32 + ridged(nz, wx / 240, wy / 240, 2) * 18;
                    const riverCenter = M.sin(wy * 0.0075) * 26 + fbm(nz, wy / 135, 3.1, 3) * 18;
                    const bankWarp = fbm(nz, wx / 68, wy / 68, 3) * 22;
                    const distR = M.abs(wx - riverCenter) + bankWarp * 0.55;
                    // 有机曲折跌水潭湾（用高程凹陷而非几何椭圆硬切！）
                    const poolD = M.hypot((wx - riverCenter - 4) * 0.78, (wy - (cyCliff + 44)) * 1.05) + fbm(nz, wx / 56, wy / 56, 3) * 26;
                    const poolCut = (1 - smoothstep(riverW * 0.42, riverW * 1.08, poolD)) * 34;
                    const chHalf = riverW * (0.48 + 0.08 * (1 - dropF));
                    const chCut = (1 - smoothstep(chHalf * 0.58, chHalf * 1.24, distR)) * 32;
                    const baseElev = (1 - dropF) * 124 + 18 + hill;
                    const valleyCarve = M.max(chCut, poolCut);
                    const riverFloor = (1 - dropF) * 114 + 6;
                    const elev = baseElev - valleyCarve;
                    if (elev < riverFloor) {
                        const rDepth = M.max(1.2, (riverFloor - elev) * 0.85 + poolCut * 0.25);
                        return { elev, depth: rDepth, kind: poolCut > 12 ? 2 : 3 };
                    }
                    return { elev, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:waterfall:v2:${seed}`,
                    seed, zone: 'temperate', resW: 280, maxContours: 16, shoreRipples: false, reliefK: 2.5
                });
            }

            const fallW = riverW * .99, span = fallW * .5;
            const length = M.max(27, M.min(66, fallW*.31, (meta.reliefM || 130)*.45));
            const rand = kit.rng;
            // 局部 y 顺流向，x 指向河道左侧。逐段沿实测水域裁切。
            c.save();
            if (fall?.profile) {
                const pts = fall.profile;
                c.beginPath();
                for (const [v,left] of pts) c.lineTo(left,v);
                for (let i=pts.length-1; i>=0; i--) c.lineTo(pts[i][2],pts[i][0]);
                c.closePath(); c.clip();
            }
            const lip = x => -16*M.exp(-((x/79)**2))-6*M.sin(x/36)-3*M.sin(x/17);
            const foot = x => lip(x)+length*(.88-.24*(x/span)**2+.10*M.cos(x/19)+.065*M.sin(x/8));
            c.lineCap='round';
            const current=(x,y,dx,dy,width,tint)=>{
                c.beginPath(); c.moveTo(x,y);
                c.quadraticCurveTo(x+dx*.16,y+dy*.53,x+dx,y+dy);
                c.lineWidth=width; c.strokeStyle=tint; c.stroke();
            };
            const count=M.ceil(fallW*.92);
            for(let j=0;j<count;j++){
                const x=fallW*((j+rand())/count-.5), y=lip(x), end=foot(x);
                const force=.70+.32*M.cos(x/11)+.20*M.sin(x/4.7);
                const dx=-x*.036+M.sin(x/13)*2;
                const flow=c.createLinearGradient(x,y-38,x,end+57);
                flow.addColorStop(0,'rgba(107,168,173,0)');
                flow.addColorStop(.21,'rgba(124,198,200,.27)');
                flow.addColorStop(.28,'rgba(184,222,214,.47)');
                flow.addColorStop(.43,'rgba(77,148,159,.57)');
                flow.addColorStop(.64,'rgba(39,109,124,.34)');
                flow.addColorStop(1,'rgba(62,123,144,0)');
                current(x,y-38,dx,end-y+95,5,flow);
                if(rand()<.55) current(x,y-9-rand()*48,dx*.65,13+rand()*26,.35+rand(),'rgba(207,237,232,.44)');
                // 水帘厚薄随横向流量连续变化，薄水处透出下方河色。
                c.globalAlpha = M.min(1, .24 + force*.68);
                const crest=y+(rand()-.5)*6;
                current(x,crest-4,dx*.15,4+rand()*10,1+rand()*3,'rgba(234,248,232,.74)');
                const veil=c.createLinearGradient(x,y,x,end);
                veil.addColorStop(0,'rgba(244,252,236,.93)');
                veil.addColorStop(.45,'rgba(214,241,237,.81)');
                veil.addColorStop(1,'rgba(196,233,235,.08)');
                current(x,crest,dx,(end-crest)*(.7+rand()*.48),1.0+force*rand()*4.3,veil);
                if(rand()<.56) current(x,crest+rand()*8,dx+rand()*2,(end-crest)*(.6+rand()*.57),.54+rand()*.96,'rgba(246,255,240,.55)');
                c.globalAlpha = 1;
            }
            for(let j=0;j<count*2;j++){
                const x=(rand()-.5)*fallW*.97, y=foot(x), drift=rand()**2;
                const r=(.7+rand()*2.5)*(1-drift*.65);
                current(x,y+(drift-.18)*29,rand()*4-2,r*(.8+rand()),r,'rgba(237,247,234,.69)');
                if(j%4===0) current(x,y+14+rand()*54,-x*.04+rand()*3,4+rand()*15,.4+rand(),'rgba(216,239,229,.36)');
                if(j%13===0){
                    const radius=length*(.19+rand()*.24);
                    const mist=c.createRadialGradient(x,y,0,x,y,radius);
                    mist.addColorStop(0,'rgba(243,249,238,.23)');mist.addColorStop(1,'rgba(238,247,241,0)');
                    c.fillStyle=mist;c.fillRect(x-radius,y-radius,radius*2,radius*2);
                }
            }
            c.restore();
            // 观瀑小亭与古径（严格避开真实水体与悬崖；真机有原生林地时不再胡乱撒满排树）
            kit.occ.forceAdd(kit.makeOBB(-riverW * 0.85, -320, riverW * 1.70, 640), 'wall');
            kit.occ.forceAdd(kit.makeCircle(0, 36, fallW * 1.05), 'wall');
            const tx = fallW * 1.12, ty = 32;
            if (!hasNativeDem && !kit.occ.conflicts(kit.makeCircle(tx, ty, 18), 'building', 2, false)) {
                kit.road([tx + 82, ty + 74, tx + 38, ty + 42, tx + 10, ty + 14], 5.8, 'trail', true, true);
                kit.terrace(tx - 12, ty - 12, 24, 24, { steps: 1, kind: 'hi', h: 4 });
                kit.dome(tx, ty, 6.8, { h: 9, ribs: 6 });
                kit.occ.forceAdd(kit.makeCircle(tx, ty, 20), 'building');
            }
            if (!hasNativeDem) {
                for (let k = 0; k < 28; k++) {
                    const sgn = k % 2 ? 1 : -1;
                    kit.tryTree(sgn * (riverW * 0.92 + 24 + kit.rng() * 155), (kit.rng() - 0.5) * 340, 4.0 + kit.rng() * 3.8, 3.0);
                }
            }
        } else if (proto === 'nat-greatlake') {
            // 瀚海大湖：纯 DEM 盆地凹陷 + FBM 曲折岸线 + 原生湖水浅深渐变 + 湖心原生岛丘 + 自动碎浪
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm) => {
                    const dx = wx / 245, dy = wy / 175;
                    const warp = fbm(nz, wx / 170, wy / 170, 4) * 0.34;
                    const basin = M.hypot(dx, dy) + warp;
                    const islD = M.hypot((wx + 32) / 56, (wy + 12) / 42) + fbm(nz, wx / 55, wy / 55, 3) * 0.22;
                    const islElev = (1 - smoothstep(0.65, 1.10, islD)) * 46;
                    const elev = (basin - 0.86) * 85 + fbm(nz, wx / 120, wy / 120, 3) * 14 + islElev;
                    if (elev < 0) return { elev, depth: -elev, kind: 2 };
                    return { elev, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:greatlake:${seed}`,
                    seed, zone: 'temperate', resW: 280, maxContours: 12, shoreRipples: true, hasCoastSand: true
                });
            }
            kit.treeRaw(-38, -14, 4.8); kit.treeRaw(-24, -8, 4.0);
        } else {
            // 巨型河口三角洲：上游主干大河 -> 扇形天然冲积沙洲群与自然分汊河网 -> 浅海入海口渐变（绝无粗白描边！）
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm) => {
                    const fanDist = M.hypot(wx * 0.82, (wy + 165) * 0.96);
                    const fanSlope = (295 - fanDist) * 0.14 + fbm(nz, wx / 120, wy / 120, 4) * 14;
                    const landBack = (-wy - 60) * 0.16;
                    let base = M.max(fanSlope, landBack) + fbm(nz, wx / 68, wy / 68, 3) * 5;
                    // 上游主河槽 + 五股自然曲折分汊支流（自然冲蚀河床低于 0m）
                    const t = smoothstep(-210, 210, wy);
                    const branches = [-0.95, -0.46, 0.04, 0.52, 0.98];
                    let cut = 0;
                    for (let b = 0; b < branches.length; b++) {
                        const bx = branches[b] * 250 * M.pow(t, 1.35) + fbm(nz, wy / 95, b * 2.3 + 1.1, 3) * 28;
                        const wHalf = (b === 2 ? 22 : 14) * (1.0 - 0.15 * t);
                        const d = M.abs(wx - bx);
                        const c1 = (1 - smoothstep(wHalf * 0.5, wHalf * 1.45, d)) * 22;
                        if (c1 > cut) cut = c1;
                    }
                    // 沙洲间横贯潮汐汊道
                    const crossD = M.abs(wy - 48 - fbm(nz, wx / 110, 4.5, 3) * 32);
                    if (M.abs(wx) < 165) {
                        const c2 = (1 - smoothstep(5, 16, crossD)) * 12;
                        if (c2 > cut) cut = c2;
                    }
                    const elev = base - cut;
                    if (elev < 0) return { elev, depth: -elev * 1.3, kind: fanDist > 215 ? 1 : 3 };
                    return { elev, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:delta:v2:${seed}`,
                    seed, zone: 'temperate', seaDepthScale: 24, resW: 280, maxContours: 7, shoreRipples: false, hasCoastSand: true
                });
            }
        }

        kit.popFrame();
    }

    // 3. 大峡谷 / 大裂谷簇（nat-canyon / nat-rift）：100% 真实高程场深切阶梯谷 + NW 45° Hillshade！
    function drawCanyonRift(c, kit, ns, cx, cy, half, hasNativeDem) {
        const meta = ns.geoMeta || {};
        const proto = ns.proto || 'nat-canyon';
        const isRift = proto === 'nat-rift';
        const ang = Number.isFinite(meta.heading) ? meta.heading : -0.22;
        const seed = G.TownPrefabKit.hash32(ns.id || proto);
        const boxW = 820, boxH = 600;

        kit.pushFrame(cx, cy, ang);

        if (!hasNativeDem) {
            G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm) => {
                const centerY = M.sin(wx * 0.0085) * 48 + fbm(nz, wx / 220, 1.4, 3) * 32;
                const dist = M.abs(wy - centerY) + fbm(nz, wx / 95, wy / 95, 3) * 16;
                const plateau = 220 + fbm(nz, wx / 200, wy / 200, 3) * 20;
                // 真实沉积岩地层阶梯剖面（绝非画色块，而是高程场台阶让 Hillshade 与等高线自然显现岩层！）
                const norm = M.max(0, M.min(1, (dist - 16) / 138));
                const stepped = norm * 0.70 + (M.floor(norm * 4) + smoothstep(0.15, 0.85, (norm * 4) % 1)) / 4 * 0.30;
                const elev = -14 + stepped * (plateau + 14);
                if (elev < 0) return { elev, depth: -elev, kind: isRift ? 2 : 3 };
                return { elev, depth: 0, kind: 0 };
            }, {
                cacheKey: `nat:${proto}:${seed}`,
                seed,
                zone: isRift ? 'mountain' : 'redrock',
                resW: 300, maxContours: 18, shoreRipples: false, reliefK: 2.8
            });
        }

        // 仅叠加极克制的水文/地热细节（大裂谷白色热泉微汽，或大峡谷谷底细白流纹）
        if (isRift) {
            for (const rx of [-115, 38, 168]) {
                const ry = M.sin(rx * 0.0085) * 48;
                const g = c.createRadialGradient(rx, ry, 2, rx, ry, 24);
                g.addColorStop(0, 'rgba(244,250,248,.58)'); g.addColorStop(1, 'rgba(244,250,248,0)');
                c.fillStyle = g; c.beginPath(); c.arc(rx, ry, 24, 0, TAU); c.fill();
            }
        }
        kit.popFrame();
    }

    // 4. 海岸与荒野簇（nat-reef / nat-strait / nat-oasis / nat-forest）：100% 真实水深/地形高程算法！
    function drawCoastWild(c, kit, ns, cx, cy, half, hasNativeDem) {
        const meta = ns.geoMeta || {};
        const proto = ns.proto || 'nat-reef';
        const seed = G.TownPrefabKit.hash32(ns.id || proto);
        const boxW = 780, boxH = 580;

        kit.pushFrame(cx, cy, 0);

        if (proto === 'nat-reef') {
            // 大珊瑚礁：真实海底高程场（深海 -55m -> 环状分形珊瑚礁盘 -4m..+5m 带礁门 -> 浅绿翡翠泻湖 -10m）+ 自动碎浪！
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm) => {
                    const atolls = [
                        { x: -24, y: 12, rx: 148, ry: 112, gap: 0.65 },
                        { x: 182, y: -74, rx: 72, ry: 56, gap: -0.45 },
                        { x: -186, y: -76, rx: 60, ry: 48, gap: -2.2 }
                    ];
                    let elev = -52 + fbm(nz, wx / 180, wy / 180, 3) * 8;
                    for (const a of atolls) {
                        const dx = (wx - a.x) / a.rx, dy = (wy - a.y) / a.ry;
                        const ang = M.atan2(dy, dx);
                        const dAng = M.abs(M.atan2(M.sin(ang - a.gap), M.cos(ang - a.gap)));
                        const gapCut = (1 - smoothstep(0.14, 0.34, dAng)) * 18;
                        const rr = M.hypot(dx, dy) + fbm(nz, wx / 82, wy / 82, 3) * 0.22;
                        // 环形珊瑚礁脊在 rr ≈ 0.85 处隆起接近/微露海面，内部 rr < 0.65 为浅翠泻湖
                        const rim = M.exp(-M.pow((rr - 0.84) / 0.19, 2)) * 56 - gapCut;
                        const lagoon = (1 - smoothstep(0.62, 0.92, rr)) * 42;
                        const eAtoll = -50 + M.max(rim, lagoon) + fbm(nz, wx / 36, wy / 36, 2) * 5;
                        if (eAtoll > elev) elev = eAtoll;
                    }
                    if (elev < 0) return { elev, depth: -elev, kind: 1 };
                    return { elev, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:reef:${seed}`,
                    seed, zone: 'sea', warmSea: true, seaDepthScale: 28,
                    resW: 280, contours: false, shoreRipples: true, hasCoastSand: true
                });
            }
        } else if (proto === 'nat-strait') {
            // 咽喉海峡：纯 DEM 双侧高山岬角 + 真实海岸浅滩与深海海峡水道 + 自动等高线与海岸碎浪
            const ang = Number.isFinite(meta.heading) ? meta.heading : 0.08;
            kit.pushFrame(0, 0, ang);
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm, ridged) => {
                    const chCenter = M.sin(wx * 0.007) * 26 + fbm(nz, wx / 180, 1.5, 3) * 22;
                    const halfW = 48 + M.pow(M.abs(wx) / 260, 1.6) * 85;
                    const dist = M.abs(wy - chCenter) + fbm(nz, wx / 90, wy / 90, 3) * 22;
                    const raw = (dist - halfW) * 0.95;
                    if (raw < 0) return { elev: raw, depth: -raw * 0.65, kind: 1 };
                    const ridge = ridged(nz, wx / 140, wy / 140, 3);
                    return { elev: raw * (0.75 + 0.55 * ridge), depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:strait:${seed}`,
                    seed, zone: 'sea', resW: 280, maxContours: 12, shoreRipples: true, hasCoastSand: true
                });
            }
            kit.popFrame();
        } else if (proto === 'nat-oasis') {
            // 大漠月牙泉绿洲：真实风成沙丘高程场 Hillshade + 洼地月牙碧泉 + 椰林/胡杨与古径
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm) => {
                    // 沙丘波纹高程 + 中央月牙形凹陷水塘
                    const dunes = M.sin((wx * 0.7 + wy * 0.5) * 0.025 + fbm(nz, wx / 160, wy / 160, 3) * 2.8) * 18 + 32;
                    const d1 = M.hypot(wx + 10, wy - 4), d2 = M.hypot(wx - 28, wy + 22);
                    const inMoon = d1 < 76 && d2 > 60;
                    const rimDip = smoothstep(55, 130, M.hypot(wx, wy));
                    if (inMoon) {
                        const dp = M.min(76 - d1, d2 - 60) * 0.35;
                        return { elev: -dp, depth: M.max(1, dp), kind: 2 };
                    }
                    return { elev: 4 + dunes * (0.35 + 0.65 * rimDip) + fbm(nz, wx / 95, wy / 95, 3) * 10, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:oasis:${seed}`,
                    seed, zone: 'desert', resW: 260, maxContours: 10, shoreRipples: true, hasCoastSand: true
                });
            }
            // 仅在离线展厅补绿洲树林；真机已有 shapeLand 完整林野，仅用 occ.tryTree 补少量环泉胡杨/椰林
            if (!hasNativeDem) {
                kit.occ.forceAdd(kit.makeCircle(-6, 6, 82), 'wall');
                kit.road([210, 135, 130, 82, 76, 44], 6.5, 'trail', true, true);
            }
            const oasisTrees = hasNativeDem ? 0 : 34;
            for (let k = 0; k < oasisTrees; k++) {
                const a = (k / oasisTrees) * TAU + kit.rng() * 0.2, rr = 88 + kit.rng() * 82;
                kit.tryTree(M.cos(a) * rr, M.sin(a) * rr, 4.2 + kit.rng() * 3.6, 2.5);
            }
        } else {
            // 太古巨林 / 极境冰川：全部由原生 DEM 起伏高程场 + Hillshade 生成基底
            const isIce = !!meta.isIce || !!(ns.metrics && ns.metrics.isIce);
            if (!hasNativeDem) {
                G.TownPrefabKit.renderTerrainPatch(c, [-boxW * 0.5, -boxH * 0.5, boxW, boxH], (wx, wy, nz, fbm, ridged) => {
                    if (isIce) {
                        // 宏阔极地 U 型冰川大冰舌 + 两侧裸岩山脊 + 沿冰流方向的淡蓝弧形冰裂隙
                        const u = (wx * 0.78 + wy * 0.62);  // 沿西北→东南冰川流动轴
                        const v = (-wx * 0.62 + wy * 0.78); // 垂直冰川横剖面
                        const vWarp = v + fbm(nz, wx / 170, wy / 170, 3) * 48;
                        const tongueMask = 1 - smoothstep(105, 195, M.abs(vWarp));
                        // 两侧高耸雪山与裸岩山脊
                        const sidePeaks = smoothstep(85, 210, M.abs(vWarp)) * (110 + ridged(nz, wx / 145, wy / 145, 3) * 145);
                        // 冰舌顺滑拱顶与沿流向的柔和弧形冰裂隙槽
                        const tongueElev = (120 - smoothstep(-280, 230, u) * 95) * tongueMask;
                        const arcWave = M.sin((u + (vWarp * vWarp) * 0.0022) * 0.085 + fbm(nz, wx / 120, wy / 120, 2) * 1.8);
                        const crevF = tongueMask * M.max(0, 1 - M.abs(arcWave) / 0.16);
                        const e = 24 + tongueElev + sidePeaks + fbm(nz, wx / 160, wy / 160, 3) * 18 - crevF * 14;
                        if (crevF > 0.32 && u < 145) return { elev: e, depth: crevF * 12, kind: 5 };
                        return { elev: e, depth: 0, kind: 0 };
                    }
                    const hill = 35 + fbm(nz, wx / 180, wy / 180, 4) * 58 + ridged(nz, wx / 240, wy / 240, 2) * 35;
                    return { elev: hill, depth: 0, kind: 0 };
                }, {
                    cacheKey: `nat:${isIce ? 'glacier:v3' : 'forest'}:${seed}`,
                    seed, zone: isIce ? 'ice' : 'temperate', snowLine: isIce ? 25 : 1e9, treeLine: isIce ? 120 : 1e9,
                    resW: 280, maxContours: isIce ? 10 : 14, reliefK: isIce ? 0.8 : 2.1
                });
            }
            if (!hasNativeDem && !isIce) {
                for (let k = 0; k < 68; k++) {
                    const a = k * 2.39996, rr = 14 + M.sqrt(k) * 28;
                    kit.tryTree(M.cos(a) * rr, M.sin(a) * rr, 5.8 + (k % 4) * 2.1, 2.0);
                }
            }
        }

        kit.popFrame();
    }

    function sampleSiteGeo(sg, x, y) {
        if (!sg || !sg.n || !sg.elev) return null;
        const n = sg.n, half = sg.half || 1100, cell = sg.cell || (half * 2 / M.max(1, n - 1));
        const gx = M.max(0, M.min(n - 1.0001, (x + half) / cell));
        const gy = M.max(0, M.min(n - 1.0001, (y + half) / cell));
        const ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
        const i00 = iy * n + ix, i10 = i00 + 1, i01 = i00 + n, i11 = i01 + 1;
        const lerp4 = (arr, def) => (!arr || arr.length <= i11) ? def : ((arr[i00] + (arr[i10] - arr[i00]) * fx) * (1 - fy) + (arr[i01] + (arr[i11] - arr[i01]) * fx) * fy);
        return { elev: lerp4(sg.elev, 0), land: lerp4(sg.land, 10), slope: lerp4(sg.slope, 0), creekDist: sg.creekDist ? lerp4(sg.creekDist, 999) : 999 };
    }

    // 上层树冠共用八种分枝轮廓。形状随树龄和种子变化，缩放时保持稳定。
    const crowns = [];
    function crownShape(index) {
        if(crowns[index]) return crowns[index];
        const layers=[];
        for(let j=0;j<3;j++){
            const p=new Path2D(), pts=[], n=24+index%3*4;
            for(let i=0;i<n;i++){
                const a=i*TAU/n, size=1-j*.25;
                const r=size*(.87+.10*M.cos(a*3+index+j)+.06*M.sin(5*a+index*.6)+.11*(i%2));
                pts.push([r*M.cos(a)-.09*j,r*.91*M.sin(a)-.085*j]);
            }
            for(let i=0;i<n;i++){
                const a=pts[i], b=pts[(i+1)%n];
                if(!i) p.moveTo((a[0]+pts[n-1][0])*.5,(a[1]+pts[n-1][1])*.5);
                p.quadraticCurveTo(a[0],a[1],(a[0]+b[0])*.5,(a[1]+b[1])*.5);
            }
            p.closePath(); layers.push(p);
        }
        crowns[index]=layers;
        return layers;
    }
    function ancientCanopy(c, trees) {
        const palette=[
            ['#1f5046','#38725a','#59875b','#91ad6d'],
            ['#214d43','#35624d','#507850','#809a59'],
            ['#255349','#387160','#548e70','#8bb585'],
            ['#365b3c','#597a48','#849650','#b4b96b']
        ];
        c.save();
        for(const [x,y,r] of trees){
            c.fillStyle='rgba(22,51,38,.30)';
            c.beginPath(); c.ellipse(x+r*.31,y+r*.32,r*1.04,r*.94,.4,0,TAU); c.fill();
        }
        for(const [x,y,r,seed] of trees){
            const layers=crownShape(seed%8), colors=palette[seed%13===0?3:seed%3];
            c.save(); c.translate(x,y); c.scale(r,r);
            c.rotate(.5*M.sin(seed));
            c.lineJoin='round'; c.strokeStyle='#294934'; c.lineWidth=.035;
            c.stroke(layers[0]);
            for(let j=0;j<3;j++){c.fillStyle=colors[j]; c.fill(layers[j]);}
            for(let j=0;j<9;j++){
                const a=TAU*j/9+seed*.7, t=.44+.16*M.sin(seed+4*j);
                const u=t*M.cos(a)-.09, v=t*.79*M.sin(a)-.09;
                c.fillStyle=j%3===0?colors[1]:colors[2];
                c.beginPath(); c.ellipse(u,v,.235,.168,a,0,TAU); c.fill();
                c.fillStyle=colors[3]; c.globalAlpha=.62;
                c.beginPath(); c.ellipse(u-.055,v-.078,.125,.078,a,0,TAU); c.fill();
                c.globalAlpha=1;
            }
            c.restore();
        }
        c.restore();
    }
    // 经脉出露点来自地形网格。每组晶轴从岩隙两侧生长，按南北顺序遮挡。
    function crystalBeds(c,sg,random) {
        const pts=sg.outcrops, shards=[], m=c.getTransform();
        const px=M.hypot(m.a,m.b), pad=90*px;
        const color=(v,blue)=>'rgb('+M.round(v)+','+M.round(v-5+blue*.37)+','+M.round(v+26+blue)+')';
        function face(points,fill) {
            c.beginPath();
            c.moveTo(...points[0]);
            for(let i=1;i<points.length;i++) c.lineTo(...points[i]);
            c.closePath();
            c.fillStyle=fill;
            c.fill();
        }
        c.save();
        c.lineJoin='round';
        for(let i=0;i<pts.length;i+=3) {
            const x=pts[i],y=pts[i+1],strength=pts[i+2];
            const seed=(random()*4294967296)|0;
            const sx=m.a*x+m.c*y+m.e, sy=m.b*x+m.d*y+m.f;
            if(sx < -pad || sy < -pad || sx>c.canvas.width+pad || sy>c.canvas.height+pad) continue;
            const rnd=G.NoiseCore.mulberry32(seed);
            let strike=sg.strike;
            if (strike === undefined) {
                const dx=sampleSiteGeo(sg,x+10,y).elev-sampleSiteGeo(sg,x-10,y).elev;
                const dy=sampleSiteGeo(sg,x,y+10).elev-sampleSiteGeo(sg,x,y-10).elev;
                strike=M.atan2(dx,-dy);
            }
            strike+=.5*(rnd()-.5);
            const extent=10+strength*strength*(21+21*rnd());
            const area=extent*(.4+.35*rnd()), blue=25*rnd()-6;
            const contact=c.createRadialGradient(x,y,0,x,y,area*1.6);
            contact.addColorStop(0,'rgba(39,30,54,.55)');
            contact.addColorStop(.48,'rgba(55,44,63,.28)');
            contact.addColorStop(1,'rgba(46,38,60,0)');
            c.fillStyle=contact;
            c.fillRect(x-2*area,y-2*area,4*area,4*area);
            // 贴着等高方向的断续岩缝与石英碎屑。
            c.save();
            c.translate(x,y); c.rotate(strike);
            const faults=rnd()<.48?1:2;
            for(let a=0;a<faults;a++) {
                const len=area*(.68+.66*rnd()), rise=(rnd()-.5)*.75;
                c.beginPath();
                for(let j=-4;j<=4;j++) {
                    const u=len*j/4,v=rise*u+area*(rnd()-.5)*.23;
                    if(j===-4)c.moveTo(u,v);else c.lineTo(u,v);
                }
                c.strokeStyle='rgba(51,42,58,.36)'; c.lineWidth=.82; c.stroke();
                c.strokeStyle='rgba(228,218,216,.26)'; c.lineWidth=.28; c.stroke();
                c.rotate(.54+.6*rnd());
            }
            for(let j=0;j<14;j++) {
                const a=TAU*rnd(),r=area*M.sqrt(rnd());
                const u=1.16*r*M.cos(a),v=.69*r*M.sin(a),d=(.045+.29*rnd())*(area-.57*r);
                const left=[u-d,v-.12*d],top=[u-.2*d,v-.66*d],right=[u+.83*d,v-.21*d];
                const foot=[u+.29*d,v+.83*d],edge=[u+.19*d,v+.08*d];
                face([left,top,right,foot],color(63+33*rnd(),blue*.26-10));
                face([left,top,right,edge],color(111+50*rnd(),blue*.25-9));
                face([right,foot,edge],color(84+26*rnd(),blue*.5));
            }
            c.restore();
            const count=2+M.floor((2+6*strength)*rnd()), tilt=(rnd()-.5)*.9;
            for(let j=0;j<count;j++) {
                const a=j*2.4+strike+.55*rnd(),r=j?(.14+.76*rnd())*area:0;
                const u=x+r*M.cos(a),v=y+.63*r*M.sin(a);
                const h=extent*(j ? .21+.57*rnd():.85+.51*rnd());
                const w=h*(.105+.105*rnd()), phase=TAU*rnd();
                const vx=h*(tilt+(j ? .67*M.cos(a):0)), vy=h*(-.63-.23*rnd()+(j ? .37*M.sin(a):0));
                const cut=.6+.23*rnd(), taper=.71+.31*rnd();
                const tip=[u+vx+w*(rnd()-.5),v+vy+w*(rnd()-.5)*.6];
                shards.push({u,v,h,w,phase,vx,vy,tip,cut,taper,blue:blue+14*rnd()});
                // 光来自西北，斜生晶体的落影也随晶轴偏移。
                const ox=u+vx*.68+h*.55,oy=v+h*.49+vy*.14;
                face([[u-w,v],[u+w*.42,v-w*.55],[ox+w*.57,oy-w*.24],[ox,oy+w*.44],[u,v+w*.6]],
                    'rgba(48,40,63,.16)');
            }
        }
        shards.sort((a,b)=>a.v-b.v);
        for(const {u,v,h,w,phase,vx,vy,tip,cut,taper,blue} of shards) {
            const base=[],rim=[];
            for(let j=0;j<6;j++) {
                const a=phase+j*TAU/6,dx=w*M.cos(a),dy=w*.63*M.sin(a);
                const t=cut+.052*M.sin(3*a+phase);
                base.push([u+dx,v+dy]);
                rim.push([u+vx*t+taper*dx,v+vy*t+taper*dy]);
            }
            const front=(a,b,d)=>(b[0]-a[0])*(d[1]-a[1])>(b[1]-a[1])*(d[0]-a[0]);
            for(let j=0;j<6;j++) {
                const k=(j+1)%6,a=phase+(j+.5)*TAU/6;
                const light=.5-.43*M.cos(a)-.24*M.sin(a);
                if(front(base[j],base[k],rim[k])) {
                    const grad=c.createLinearGradient(u,v,tip[0],tip[1]);
                    grad.addColorStop(0,color(59+34*light,blue*.6));
                    grad.addColorStop(.55,color(79+90*light,blue));
                    grad.addColorStop(.9,color(115+84*light,blue*.62));
                    face([base[j],base[k],rim[k],rim[j]],grad);
                    if(w*px>1.2) {
                        const part=(m,t)=>[base[m][0]+t*(rim[m][0]-base[m][0]),base[m][1]+t*(rim[m][1]-base[m][1])];
                        const t=.44+.21*M.sin(phase+h);
                        face([part(j,t),part(k,t+.15),part(k,t+.23),part(j,t+.025)],'rgba(234,226,250,.19)');
                    }
                }
                if(front(rim[j],rim[k],tip))
                    face([rim[j],rim[k],tip],color(116+104*light,blue*.37));
                if(light>.52) {
                    c.beginPath(); c.moveTo(...rim[j]); c.lineTo(...tip);
                    c.strokeStyle='rgba(242,240,255,.63)'; c.lineWidth=M.min(.65,w*.13); c.stroke();
                }
            }
        }
        c.restore();
    }
    // 地基与水面由城图 Worker 提供。地表细节只在实际出露点或泉池内绘制。
    // 水汽、矿化和出火口只在测得的岩缝、浅塘与潮湿洼地落笔。
    function drawLeyRims(c,sg,rand){
        const ley=sg.ley;
        if(!ley)return;
        c.save();
        c.lineCap='round'; c.lineJoin='round';
        const channels=new Path2D();
        for(const line of ley.paths){
            channels.moveTo(line[0],line[1]);
            for(let i=2;i<line.length;i+=2)channels.lineTo(line[i],line[i+1]);
        }
        for(const [width,col] of [[8,'rgba(84,66,42,.4)'],[4.1,'#d69e51'],[1.65,'#ffecad']]){
            c.lineWidth=width;c.strokeStyle=col;c.stroke(channels);
        }
        const a=ley.points;
        for(let i=0;i<a.length;i+=3){
            let x=a[i],y=a[i+1];
            for(let j=0;j<3;j++) {
                const r=(.06+.14*rand())*a[i+2];
                c.fillStyle=j?'#c59456':'#695342';
                c.beginPath();c.ellipse(x,y,r,r*.62,rand()*2,0,TAU);c.fill();
                c.fillStyle='#fce3a2'; c.beginPath();c.ellipse(x-r*.19,y-r*.28,r*.66,r*.29,-.1,0,TAU);c.fill();
                x+=r*(rand()-.5)*4;y+=r*(rand()-.5)*4;
            }
        }
        c.restore();
    }
    function drawThermalVents(c,sg,rand,px){
        const p=sg.vents;
        if(!p)return;
        c.save();
        for(let i=0;i<p.length;i+=4){
            const r=p[i+2], a=p[i+3];
            c.save();c.translate(p[i],p[i+1]);c.rotate(a);
            const rim=new Path2D();
            for(let j=0;j<18;j++){
                const t=TAU*j/18, f=r*(.71+.49*rand());
                rim.lineTo(f*M.cos(t),f*.49*M.sin(t));
            }
            rim.closePath();
            c.strokeStyle='#a87454';c.lineWidth=1.5;c.stroke(rim);
            c.fillStyle='#503a35';c.fill(rim);
            c.scale(.82,.64); c.fillStyle='#b24929';c.fill(rim);
            c.scale(.86,.66); c.fillStyle='#ffab52';c.fill(rim);
            c.scale(.84,.61); c.fillStyle='#ffdf87';c.fill(rim);
            c.restore();
            if(px>r*.53)continue;
            c.save();c.translate(p[i],p[i+1]);
            const glow=c.createRadialGradient(0,-r*.14,0,0,-r*.14,r*.88);
            glow.addColorStop(0,'rgba(198,234,227,.74)');
            glow.addColorStop(.48,'rgba(102,163,181,.43)');
            glow.addColorStop(1,'rgba(106,135,159,0)');
            c.fillStyle=glow;c.fillRect(-r,-1.2*r,r*2,r*2.4);
            c.lineCap='round';
            for(let j=0;j<5;j++){
                const t=(j-2)*r*.175,x=t*M.cos(a),y=t*M.sin(a),l=(.16+rand()*.46)*r;
                c.strokeStyle=j%2?'rgba(167,218,218,.8)':'rgba(217,239,219,.88)';
                c.lineWidth=1+rand()*1.48;
                c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x-l*.38,y-l*.4,x+l*.39,y-l*.61,x+l*.29,y-l);c.stroke();
            }
            c.restore();
        }
        c.restore();
    }
    function drawMagicSite(c, kit, ns, x, y, half, city3d) {
        const sg=kit._siteGeo, rand=kit.rng, id=ns.proto;
        if (!sg) return;
        if (id==='magic-fall') {
            if (city3d) return;
            drawWaterFall(c,kit,{...ns,proto:'nat-waterfall'},x,y,half,true);
            c.save();
            c.translate(x,y);
            c.rotate((sg.waterfall?.heading || 0)-M.PI*.5);
            const width=sg.waterfall?.width || 60;
            for(let i=0;i<67;i++){
                const a=(rand()-.5)*width, b=rand()*68, dx=(rand()-.5)*32;
                c.beginPath(); c.moveTo(a,b);
                c.quadraticCurveTo(a+dx,b-61,a+dx*2,b-109-rand()*55);
                c.lineWidth=.5+rand()*1.7; c.strokeStyle='rgba(188,254,255,.58)'; c.stroke();
            }
            c.restore();
            return;
        }
        const pts=sg.outcrops;
        if (!city3d && id==='magic-crystal' && pts) crystalBeds(c,sg,rand);
        if(id==='magic-hub')drawLeyRims(c,sg,rand);
        if(id==='magic-ember')drawThermalVents(c,sg,rand,kit.px);
        if(id==='magic-miasma' && pts){
            c.save();c.lineCap='round';
            for(let i=0;i<pts.length;i+=3){
                const x=pts[i],y=pts[i+1],r=pts[i+2];
                for(let j=0;j<6;j++){
                    const u=x+(rand()-.5)*64,v=y+(rand()-.5)*42;
                    if(sampleSiteGeo(sg,u,v).land<4)continue;
                    c.beginPath();c.moveTo(u,v);c.quadraticCurveTo(u+3,v-6,u+6+5*rand(),v-13*r);
                    c.lineWidth=1.8;c.strokeStyle=j%2?'#7d7649':'#4f604c';c.stroke();
                }
                if(i%9)continue;
                const len=56+rand()*102;
                const mist=c.createRadialGradient(x,y,0,x,y,len);
                mist.addColorStop(0,'rgba(186,157,192,.28)');mist.addColorStop(1,'rgba(151,142,184,0)');
                c.fillStyle=mist;c.beginPath();c.ellipse(x,y,len,len*.43,-.36,0,TAU);c.fill();
            }
            c.restore();
        }
        c.save();c.translate(x,y);
        if (id==='magic-spring' && sg.spring) {
            const ledges=sg.spring;
            c.lineCap='round';
            for(let i=0;i<ledges.length;i+=4){
                const d=ledges[i+3];
                c.save();c.translate(ledges[i],ledges[i+1]);c.rotate(ledges[i+2]);
                if(d<0){
                    c.strokeStyle='rgba(247,255,245,.81)';
                    for(let j=0;j<6;j++){
                        const y=(rand()-.5)*9, a=-2-3*rand(), b=3+rand()*5;
                        c.beginPath();c.moveTo(a,y);c.quadraticCurveTo(1,y+.8,b,y+rand());
                        c.lineWidth=.56+rand();c.stroke();
                    }
                }else{
                    // 细石岸以坡面切向为长轴，短边显露浅色的层状沉积。
                    const r=M.min(d*.46,1.5+4*rand());
                    c.beginPath();c.moveTo(-r*.85,-r*.25);c.lineTo(-r*.29,-r*1.62);
                    c.lineTo(r*.5,-r*.85);c.lineTo(r*.41,r*.84);c.lineTo(-r*.55,r*1.67);c.closePath();
                    c.fillStyle=rand()<.54?'rgba(171,131,87,.45)':'rgba(128,109,88,.46)';c.fill();
                    c.beginPath();c.moveTo(-r*.42,-r*1.46);c.lineTo(-r*.84,0);c.lineTo(-r*.44,r*1.34);
                    c.strokeStyle='rgba(250,242,209,.86)';c.lineWidth=1.1;c.stroke();
                }
                c.restore();
            }
            // 泉底只有少量星光，随深水泉眼分布。
            const bed=sampleSiteGeo(sg,x,y).elev;
            for(let i=0;i<105;i++){
                const a=(rand()-.5)*154,b=(rand()-.5)*147;
                const q=sampleSiteGeo(sg,x+a,y+b);
                if(q.land>-31 || q.elev>bed+5 || q.slope<.025)continue;
                const r=.45+rand()**6*1.22;
                c.fillStyle='rgba(235,255,252,.82)';
                c.beginPath();c.arc(a,b,r,0,TAU);c.fill();
                if(r>1.38){
                    c.strokeStyle='rgba(242,254,255,.67)';c.lineWidth=.8;
                    c.beginPath();c.moveTo(a-2*r,b);c.lineTo(a+2*r,b);
                    c.moveTo(a,b-3*r);c.lineTo(a,b+3*r);c.stroke();
                }
            }
        } else if (!city3d && id==='magic-isle') {
            drawSkyIsles(c,sg);
        }
        c.restore();
    }
    // 主体与崖台都取自同一组剖面。高程、岸线和等高线用城图的原生测绘器生成。
    const skyCharts = new WeakMap();
    function drawSkyIsles(c, sg) {
        const islands = sg.isles;
        if (!islands?.length || typeof document === 'undefined') return;
        const m=c.getTransform(), pad=c.canvas.width;
        for (const q of islands) {
            const dx=q.x*m.a+m.e, dy=q.y*m.d+m.f, reach=q.r*m.a;
            if (dx+1.5*reach<0 || dx-1.5*reach>pad || dy+2.4*reach<0 || dy-1.2*reach>c.canvas.height) continue;
            // 初见时只取总览所需细节，进入近景后精绘一次并沿用。
            const cached=skyCharts.get(q), detail=reach>132;
            if (!cached || (detail && !cached.detail)) skyCharts.set(q, skyChart(q,sg,detail));
        }
        // 地面投影统一落在岩体以下，移动镜头时不重新采样岛顶。
        for (const q of islands) {
            const chart=skyCharts.get(q);
            if(!chart) continue;
            const dx=q.r*.53, dy=q.r*1.19;
            c.save();c.translate(q.x+dx,q.y+dy);
            c.fillStyle='rgba(28,42,50,.18)';
            c.fill(chart.rim);
            c.lineJoin='round';
            c.strokeStyle='rgba(26,40,50,.022)';
            for(const f of [.07,.14,.21,.28,.35,.42]) {c.lineWidth=f*q.r;c.stroke(chart.rim);}
            c.restore();
        }
        for (const q of islands) {
            const chart=skyCharts.get(q);
            if(chart)c.drawImage(chart.cv,q.x+chart.left,q.y+chart.top,chart.width,chart.height);
        }
    }
    // 流线由池心到崖唇，在两端收束到同一条切线。上游地形与下游水帘都采它。
    function skyStreamX(f,t) {
        const a=t*(1-t);
        return f.dx+16*a*a*(f.bend+f.channel*.79*M.sin(TAU*t));
    }
    function skyStreamRadius(f,t) {
        return f.channel*(1+.14*M.sin(t*TAU*1.5)+.09*M.sin(t*TAU*3));
    }
    function skyChart(q,sg,detail) {
        const {r,grain,north,south,toe,fall}=q, n=north.length-1;
        const xl=i=>r*(i*2/n-1);
        const rim=new Path2D();
        for(let i=0;i<=n;i++)rim.lineTo(xl(i),north[i]);
        for(let i=n;i>=0;i--)rim.lineTo(xl(i),south[i]);
        rim.closePath();
        const top=M.min(...north)-6, bottom=M.max(...south)+6, left=-r-5, width=2*r+10;
        const height=M.max(...toe,fall?fall.drop+r*.21:0)+9-top;
        const scale=M.min(2, (detail?1350:600)/width),cv=document.createElement('canvas');
        cv.width=M.ceil(width*scale);cv.height=M.ceil(height*scale);
        const c=cv.getContext('2d'), random=G.TownPrefabKit.mkRng(grain);
        c.scale(cv.width/width,cv.height/height);c.translate(-left,-top);
        c.lineJoin='round';c.lineCap='round';
        // 风化层、岩层与向内崩塌的节理。崖脚沿剖面参差出露，背光面更深。
        const point=(i,f)=>[xl(i)*(1-f*.175)+M.sin(f*M.PI)*M.sin(.6*i+f*9)*r*.007,south[i]+f*(toe[i]-south[i])];
        const rock=new Path2D();
        for(let i=0;i<=n;i++)rock.lineTo(xl(i),south[i]);
        for(let i=n;i>=0;i--)rock.lineTo(...point(i,1));
        rock.closePath();
        c.fillStyle='#635e56';c.fill(rock);
        c.save();c.clip(rock);
        for(let i=1;i<=n;i++) {
            const a=point(i-1,0), b=point(i,0), u=point(i,1);
            const light=M.max(0,M.min(1,.42-((a[1]-b[1])/(b[0]-a[0]))*.17+(.5-i/n)*.35+.28*(random()-.5)));
            const fill=c.createLinearGradient(...a,...u);
            fill.addColorStop(0,`rgb(${83+light*94},${75+light*83},${64+light*73})`);
            fill.addColorStop(.82,`rgb(${59+light*42},${62+light*38},${64+light*26})`);
            fill.addColorStop(1,'#565c5a');
            c.fillStyle=fill;
            c.beginPath();c.moveTo(...a);c.lineTo(...b);
            for(let j=1;j<=7;j++)c.lineTo(...point(i,j/7));
            for(let j=7;j>=0;j--)c.lineTo(...point(i-1,j/7));
            c.fill();
            c.strokeStyle=light>.5?'rgba(255,237,194,.32)':'rgba(32,33,38,.38)';
            c.lineWidth=.5+random()*1.5;
            const run=.18+.68*random();
            c.beginPath();c.moveTo(...a);
            for(let j=1;j<=run*10;j++)c.lineTo(...point(i-1,j*.1));
            c.stroke();
        }
        for(let j=0;j<11;j++){
            const tilt=random()*.03-.015;
            c.beginPath();
            for(let i=0;i<=n;i++) {
                const y=r*(.24+.066*j+.018*M.sin(i*14/n+j*.45)+.019*random()+tilt*i/n);
                c.lineTo(xl(i),y);
            }
            c.lineWidth=1.2+random()*2.3;
            c.strokeStyle=j%3?'rgba(52,46,44,.29)':'rgba(230,204,161,.33)';c.stroke();
        }
        c.restore();
        c.save();c.clip(rim);
        const resW=M.max(56,M.round(width*(detail ? .78 : .31)));
        const resH=M.max(40,M.round((bottom-top)*resW/width));
        // 岛背两道山脊间的集水池，尾部越过岛唇便是瀑口。
        const relief = G.TownPrefabKit.renderTerrainPatch(c,[left,top,width,bottom-top],(x,y,nz,fbm,ridged)=>{
            const u=x/r,v=y/r,rough=fbm(nz,u*5+v*2,v*5-u*2,3);
            const crags=ridged(nz,u*1.8+.68*v+3+.46*rough,v*2.4-.68*u,3);
            const grit=nz(x/12+2.7,y/11-.63);
            let elevation=(.133-.071*v+.123*crags+.034*rough)*r+.88*grit, depth=0;
            if(fall && M.abs(x-fall.dx)<.49*r && y>fall.poolY-.4*r) {
                const {dx,poolY,poolRY,poolRX,lip}=fall;
                const t=M.max(0,M.min(1,(y-poolY)/(lip-poolY)));
                const U=(x-dx)/poolRX,V=(y-poolY)/poolRY;
                const basin=M.hypot(U+.14*V,V)+.15*rough+.12*nz(U*1.5+7,V*1.2);
                const pool=(1-basin)*poolRY;
                const flow=M.min(y-poolY,skyStreamRadius(fall,t)-M.abs(x-skyStreamX(fall,t)));
                const wet=M.max(pool,flow);
                const level=(.105-.048*t*t)*r;
                // 水边压出缓坡，流床低于两岸，避免在水岸出现人工垂直断面。
                depth=M.max(0,wet*.69);
                const bank=smoothstep(0,r*.156,-wet);
                elevation=level-depth+bank*(elevation-level);
            }
            return {elev:elevation,depth,kind:depth>0?2:0};
        },{seed:grain,zone:'temperate',resW,resH,maxContours:7,shoreRipples:!!fall});
        // 避开坡顶露岩与湿岸，在连片的缓坡上使用原生小乔木。
        const kit=G.TownPrefabKit.createKit(c,{seed:grain,px:1});
        for(let j=0;j<r*.092;j++){
            const ax=(random()-.5)*r*1.85, ay=(random()-.5)*r*.94;
            for(let k=0;k<8+random()*11;k++){
                const x=ax+(random()-.5)*r*.29,y=ay+(random()-.5)*r*.18;
                const i=M.floor((x-left)*relief.gw/width), t=M.floor((y-top)*relief.gh/(bottom-top));
                if(i<1 || i>=relief.gw-1 || t<1 || t>=relief.gh-1) continue;
                const p=t*relief.gw+i;
                const radius=2.4+5.1*random(), gap=M.ceil(radius*relief.gw/width);
                if(relief.elev[p]>r*.205 || i<=gap || i>=relief.gw-gap || t<=gap || t>=relief.gh-gap)continue;
                const col=M.round((x/r+1)*n/2);
                if(col<1||col>=n|| y<north[col]+radius || y>south[col]-radius)continue;
                if(relief.depth[p] || relief.depth[p+gap] || relief.depth[p-gap] || relief.depth[p+gap*relief.gw] || relief.depth[p-gap*relief.gw])continue;
                kit.treeRaw(x,y,radius);
            }
        }
        c.restore();
        c.strokeStyle='#746749';c.lineWidth=2.8;c.stroke(rim);
        c.strokeStyle='#dad199';c.lineWidth=1.4;c.stroke(rim);
        if(fall) skyWaterfall(c,q,sg,random);
        return {cv,top,left,width,height,rim,detail};
    }

    function skyWaterfall(c,q,sg,random) {
        const {dx,lip,drop,drift,channel,poolY}=q.fall,r=q.r;
        const bottom=dx+drift, wet=sampleSiteGeo(sg,q.x+bottom,q.y+drop).land<0;
        const foam=c.createRadialGradient(bottom,drop,0,bottom,drop,r*.17);
        foam.addColorStop(0,'rgba(236,247,238,.75)');
        foam.addColorStop(1,'rgba(226,240,239,0)');
        c.fillStyle=foam; c.fillRect(bottom-r*.17,drop-r*.17,.34*r,.34*r);
        if(wet) for(let i=0;i<5;i++){
            const radius=(.032+.018*i)*r;
            c.beginPath();c.ellipse(bottom,drop,radius,radius*.53,.05,i*.7,3+i*.7);
            c.lineWidth=1.6;c.strokeStyle='rgba(239,252,244,.79)';c.stroke();
        }
        const lit=c.createLinearGradient(dx,lip-channel*2,bottom,drop);
        lit.addColorStop(0,'#89adab');lit.addColorStop(.065,'#9ec1c3');
        lit.addColorStop(.28,'#6f939e');lit.addColorStop(1,'rgba(214,236,229,.41)');
        // 每一束水分别沿坡跟到真实断口，再转为垂直下落，崖顶不留横向截线。
        const n=q.south.length-1;
        function cascade(offset, length, spread, hue, width) {
            const u=(1+(dx+offset*channel)/r)*n/2, i=M.floor(u);
            const edge=q.south[i]+(q.south[i+1]-q.south[i])*(u-i);
            const end=drop+channel*(random()-.5);
            c.beginPath();
            for(let j=0;j<=6;j++) {
                const y=edge-length*(1-j/6), t=M.min(1,M.max(0,(y-poolY)/(lip-poolY)));
                c.lineTo(skyStreamX(q.fall,t)+offset*skyStreamRadius(q.fall,t),y);
            }
            c.bezierCurveTo(dx+offset*channel,edge+channel*2,
              dx+drift*.48+offset*.81*channel,drop-(drop-lip)*.36,
              bottom+(offset*1.22+spread)*channel,end);
            c.strokeStyle=hue; c.lineWidth=channel*width; c.stroke();
        }
        for(let i=0;i<=24;i++)cascade(i/12-1,channel*(.88+.66*random()),0,lit,.118);
        for(let i=0;i<15;i++)cascade(random()*1.94-.97,channel*(.56+2.4*random()),
            (random()-.5)*.82,'rgba(230,249,246,.55)',.041+.078*random());
        for(let i=0;i<29;i++) {
            const x=dx+(random()-.5)*channel*1.93, y=lip-channel*random()*.91;
            c.beginPath(); c.ellipse(x,y,channel*(.046+.125*random()),channel*.055,-.39,0,TAU);
            c.fillStyle='rgba(241,250,249,.73)'; c.fill();
        }
    }
    // Watercolour beneath the moving surface. These marks follow the same model
    // coordinates as the reef, vents and tidal front, in both plan and relief.
    function seaWash(c, proto) {
        const pool = (x, y, rx, ry, angle, ink, rim) => {
            c.save();
            c.translate(x,y);
            c.rotate(angle);
            c.scale(rx,ry);
            const tint = c.createRadialGradient(0,0,0,0,0,1);
            tint.addColorStop(0, ink);
            tint.addColorStop(.47, rim);
            tint.addColorStop(1, rim.slice(0, 7) + '00');
            c.fillStyle = tint;
            c.fillRect(-1,-1,2,2);
            c.restore();
        };
        if (proto === 'nat-smokers') {
            pool(0,0,15,13,-.65,'#172c4bec','#21426091');
            pool(0,0,10.4,9.6,-.2,'#78b3aaad','#458e9c63');
        }
    }
    function drawWorldLayer(c, sk, cityInput, s, px, renderer, city3d) {
        if (!sk || !cityInput || !cityInput.naturalSite || !G.TownPrefabKit) return;
        const ns = cityInput.naturalSite;
        // 湖泊奇景只做介绍卡片，不做实景渲染（仍保留离线展厅无 hasNativeDem 时的预览能力）
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        if (hasNativeDem && ns.proto === 'nat-greatlake') return;

        const sp = (sk.sitePlan && sk.sitePlan.kind === 'natural') ? sk.sitePlan : null;
        const cx = sp ? sp.cx : (sk.center ? sk.center[0] : 0);
        const cy = sp ? sp.cy : (sk.center ? sk.center[1] : 0);
        const half = sk.half || 1100;
        const cul = (renderer && renderer.culture) || (sk.axes && sk.axes.culture) || 'west';
        const sg = sk.siteGeo && sk.siteGeo.n ? sk.siteGeo : null;

        const occ = new G.TownPrefabKit.OccupancyRegistry({
            waterPredicate: sg && sg.land ? (x, y) => { const g = sampleSiteGeo(sg, x, y); return g.land <= 2.5 || g.creekDist <= 14; } : null,
            slopePredicate: sg && sg.slope ? (x, y) => sampleSiteGeo(sg, x, y).slope : null,
            maxSlope: 0.45
        });
        occ.seedFromSkeleton(sk, [cx, cy], 120);
        const kit = G.TownPrefabKit.createKit(c, {
            culture: cul, mat: 'stone', state: 'active', px,
            seed: G.TownPrefabKit.hash32(ns.id || ns.name || 'natural')
        }, occ);
        kit._siteGeo = sg;
        if (!city3d && sg?.oldGrowth?.length) ancientCanopy(c,sg.oldGrowth);

        if (renderer) renderer._naturalAnchor = { id: ns.id, x: cx, y: cy, radius: (sp && sp.radius) || 280 };

        switch (ns.siteMode) {
            case 'landmark-ground':
                if (!sg?.topography) break;
                if (!city3d) G.LandmarkKits.drawOutcrops(c, sg.topography);
                if (LandmarkPlan.sculptural.has(ns.proto) || ns.proto === 'nat-smokers') {
                    c.save();
                    c.translate(cx, cy);
                    c.rotate(sp?.heading || 0);
                    c.scale(sg.topography.unit, sg.topography.unit);
                    seaWash(c, ns.proto);
                    if (!city3d && LandmarkPlan.sculptural.has(ns.proto)) G.LandmarkKits.draw(c, ns.proto, 0, 0, 16 / .486, 'plan', 'whole', sg.topography.form, true);
                    c.restore();
                }
                break;
            case 'magic-ground':     drawMagicSite(c, kit, ns, cx, cy, half, city3d); break;
            case 'nat-peak-volcano': drawPeakVolcano(c, kit, ns, cx, cy, half, hasNativeDem, city3d); break;
            case 'nat-water-fall':   if (!city3d) drawWaterFall(c, kit, ns, cx, cy, half, hasNativeDem); break;
            case 'nat-canyon-rift':  drawCanyonRift(c, kit, ns, cx, cy, half, hasNativeDem); break;
            case 'nat-coast-wild':   drawCoastWild(c, kit, ns, cx, cy, half, hasNativeDem); break;
            default:                 drawPeakVolcano(c, kit, ns, cx, cy, half, hasNativeDem, city3d); break;
        }
        kit.flush();
    }

    function drawScreenLayer(c, sk, cityInput, cam2, renderer, boxes) {
        if (!sk || !cityInput || !cityInput.naturalSite) return;
        const ns = cityInput.naturalSite;
        const anc = renderer._naturalAnchor || { x: 0, y: 0, radius: 160 };
        const sx = cam2.w * 0.5 + (anc.x - cam2.cx) * cam2.s;
        const sy = cam2.h * 0.5 + (anc.y - cam2.cy) * cam2.s;
        if (sx < -120 || sy < -60 || sx > cam2.w + 120 || sy > cam2.h + 60) return;

        const ly = M.max(24, sy - M.min(115, anc.radius * cam2.s * 0.40) - 14);
        const label = ns.name || '自然胜景';
        c.save();
        c.font = '700 13px "Songti SC","Noto Serif SC","SimSun",serif';
        const tw = c.measureText(label).width;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        // 缩到河谷范围时给连续水面让位。近景由右下角的地名牌标识。
        if(renderer.region) {
            const falls=sk.siteGeo?.waterfall;
            if(cam2.s<.23 && falls) {
                const along=Math.abs(Math.sin(falls.heading))>.6;
                const tx=along ? sx+tw/2+Math.max(24,cam2.s*240) : sx;
                const ty=along ? sy : sy-Math.max(23,cam2.s*250);
                c.lineWidth=3.8; c.strokeStyle='rgba(250,244,226,.94)';
                c.strokeText(label,tx,ty); c.fillStyle='#1f4f47'; c.fillText(label,tx,ty);
                if(boxes)boxes.push([tx-tw/2-4,ty-10,tx+tw/2+4,ty+10]);
            }
            c.restore();
            return;
        }
        const ix = sx - tw * 0.5 - 10;
        c.fillStyle = ns.col || '#2a7c6f';
        c.strokeStyle = '#203c36'; c.lineWidth = 0.9;
        c.beginPath(); c.arc(ix, ly, 4.5, 0, TAU); c.fill(); c.stroke();
        c.lineWidth = 3.8; c.strokeStyle = 'rgba(250,244,226,.94)';
        c.strokeText(label, sx + 3, ly);
        c.fillStyle = '#1f4f47';
        c.fillText(label, sx + 3, ly);
        c.restore();
        if (boxes) boxes.push([sx - tw * 0.5 - 16, ly - 10, sx + tw * 0.5 + 10, ly + 10]);
    }

    function anchorOf(renderer, naturalId) {
        if (!renderer || !renderer._naturalAnchor) return null;
        const clean = String(naturalId || '').replace(/^natural:/, '');
        return !clean || renderer._naturalAnchor.id === clean ? renderer._naturalAnchor : null;
    }

    // 按城图 Worker 筛出的空地着色。晶簇与结晶荒原共用晶面、折光和落影。
    function drawCityTerrain(c, sites, scale) {
        c.save();
        c.lineJoin = 'round';
        for (const {x,y,r,angle,kind} of sites.plots) {
            if (kind === 'salt') continue;
            if (kind === 'mana') {
                const glow = c.createRadialGradient(x,y,0,x,y,r);
                glow.addColorStop(0,'rgba(222,251,255,.9)');
                glow.addColorStop(.6,'rgba(130,229,238,.55)');
                glow.addColorStop(1,'rgba(111,222,209,0)');
                c.fillStyle = glow;
                c.fillRect(x-r,y-r,2*r,2*r);
                crystalBeds(c, {outcrops:[x,y,.73,x+.38*r,y+.25*r,.38,x-.31*r,y-.28*r,.45], strike:angle+M.PI/2},
                    G.NoiseCore.mulberry32(M.round(x*317+y*719)));
                continue;
            }
            c.save();
            c.translate(x,y);
            c.rotate(angle);
            if (kind === 'spring') {
                for (const [a,b,color] of [[.96,.71,'#9fa95e'],[.74,.48,'#dec38a'],[.68,.42,'#7cc3af'],[.51,.32,'#598e94']]) {
                    c.beginPath(); c.ellipse(0,0,a*r,b*r,0,0,TAU);
                    c.fillStyle=color; c.fill();
                }
                for (let j=0;j<16;j++) {
                    const u=j*TAU/16;
                    fruitTree(c,.81*r*M.cos(u),.61*r*M.sin(u),scale);
                }
            }
            c.restore();
        }
        for (let i=0;i<sites.orchard.length;i+=2) fruitTree(c,sites.orchard[i],sites.orchard[i+1],scale);
        c.restore();
    }
    function fruitTree(c,x,y,scale) {
        for (const [d,r,color] of [[2,6,'rgba(73,56,31,.35)'],[0,5.5,'#485e30'],[-1.5,4.3,'#819445']]) {
            c.fillStyle=color; c.beginPath(); c.arc(x+d,y+d,r,0,TAU); c.fill();
        }
        if(scale>.4) {
            c.fillStyle='#e9be5b';
            for (let i=0;i<3;i++) c.fillRect(x+2*M.cos(2*i),y+2*M.sin(2*i),1.5,1.5);
        }
    }
    G.TownNaturalGrounds = { drawCityTerrain, drawWorldLayer, drawScreenLayer, anchorOf, shrineSite, skyStreamX, skyStreamRadius };
})(typeof window !== 'undefined' ? window : globalThis);
