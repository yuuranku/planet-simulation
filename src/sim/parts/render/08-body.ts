declare const edit: any;
            G.Noise.setCoastVersion(coastV);
            const elevRenB = edit?.physical || PRen.elev, elevDRenB = edit?.display || HyRen.dispElev || PRen.elev;
            const marine = edit?.marine || (edit ? elevRenB : marineElev);
            const depthSoftRenB = edit?.sea || baseDepth, waterRen = edit?.water;
            const outlineRen = waterRen?.outlineLakes || PRen.outlineLakes;
            const drawnShore = edit ? drawnSampler(elevRenB, waterRen?.lake || HyRen.lake, outlineRen) : baseDrawnShore;
            const wetF = waterRen?.wetSoft || HyRen.wetSoft, deltaF = waterRen?.deltaSoft || HyRen.deltaSoft;
            const inputLakeField = waterRen?.inputLakes || inputLakesRen;
            const pad = req.pad || 0, s = req.s, w = req.w + 2 * pad, hRen = req.h + 2 * pad, x0 = req.x0 - pad * s, y0 = req.y0 - pad * s;
            const { topic, season = 0, aux = {}, transparentWater } = req;
            const transparentSea = transparentWater?.sea === true, transparentLakes = transparentWater?.lakes === true;
            const magic = topic === 'magic' && world.M;
            const realms = world.M?.surface && !edit && !aux.gray &&
                (topic === 'compo' || topic === 'terrain') && world.M;
            const paintRealm = realms && realmPainter(world,topic), tint = [0,0,0];
            const forest=realms && aux.landform!==false && PRen.ancient?.tree && forestSurface(PRen.ancient.tree,topic);
            const wind = magic && magicSampler(PRen, magic, aux.magicMode, x0, s, w);
            const manaColor = wind && wind.paint;
            const flowField = topic === 'smonsoon' ? KRen.monsoon[season] : topic === 'scurrent' ? KRen.coastalAnomaly : null;
            const seasonal = !!flowField || topic === 'stemp' || topic === 'sprecip';
            const seasonLake = waterRen?.lake || HyRen.lake, seasonLakeSurface = waterRen?.lakeLv || HyRen.lakeLv || elevDRenB;
            let openDepthField = edit?.open;
            const currentOpenDepth = () => openDepthField || (openDepthField = depthOpen());
            const distLayerRen = distributionTopicRen(req);
            const distributionRen = distLayerRen ? distributionPainterRen(world, distLayerRen, req, WRen, s, elevRenB, seasonLake) : null;
            const analytical = !!distributionRen || analyticalTopics.has(topic);
            // 贸易与资源图复用国家疆域的曲线边界：空白/无贸易区呈现与兴趣点地图一致的淡雅国家底图。
            const tradeTable = topic === 'trade' && Cv.countryF ? table('country') : null;
            const resCountryTable = topic === 'resources' && Cv.countryF && Cv.countries.length > 0 ? table('country') : null;
            const resMultiSelect = topic === 'resources' && (req.distributionIds?.length || 0) > 1;
            const tradeColors = topic === 'trade' ? new Map(TradeAtlas.display(world,req)?.panel.countries.map(c=>[c.id,c.color])) : null;
            const noTrade = [235,231,220];
            const geoView = topic === 'geology' || topic === 'hazard' || topic === 'ocean' ||
                (topic === 'basin' && req.basinMode === 'regime');
            const geoData: GeoWorldData | undefined = ((topic === 'geology' || topic === 'hazard') && world._soloGeoOverlay) || world.Geo;
            const paintKey = geoData && geoView ? [geoData.rev, topic, season, req.rockMode, req.hazard].join('/') : '';
            if (geoPaintKey !== paintKey) {
                geoPaintKey = paintKey;
                geoPaint = geoData && geoView ? geoPainterRen(geoData, req, HyRen.lake, PRen.elev, KRen, n2Ren) : null;
            }
            const blendTopic = topic === 'compo' && aux.humA > 0.001 ? aux.hum : topic;
            const influenceRen = blendTopic === 'culture' || blendTopic === 'language' || blendTopic === 'religion' || (!distributionRen && blendTopic === 'species');
            const classes = topic === 'koppen' ? ClRen.koppen : topic === 'biome' ? ClRen.biome :
              topic === 'soil' ? G.Soil.of(world).type : topic === 'basin' && !geoPaint ? HyRen.basinId : influenceRen ? Cv[blendTopic + 'F'] : null;
            const influenceEdits = influenceRen && classes ? Cv.influenceEdits?.[blendTopic] : null;
            const classColors = topic === 'koppen' ? KC : topic === 'biome' ? BC : topic === 'soil' ? SC : pal[blendTopic];
            const colorsRen = topic === 'soil' ? soilSampler(classes, SC, WRen, HRen, elevRenB, seasonLake, n2Ren, s) :
              classes ? classSampler(classes, classColors, WRen, HRen, elevRenB, seasonLake, influenceRen ? WILD : null) : null;
            const ST = analytical ? thematicStyle : (STYLES as any)[aux.style] || STYLES.default, CROSSD = ST.crossDeep ? hexRen(ST.crossDeep) : null, lakeDF = ST.lakeDepth ? (waterRen?.depth || lakeDFget()) : null, CROSS = ST.cross ? hexRen(ST.cross) : null, LKR = ST.lakeDepth || null, COASTA = ST.coastA || 0.9, LEC = ST.lakeEdge ? hexRen(ST.lakeEdge) : [92, 140, 176], LEA = ST.lakeEdgeA || 0.75, CTA = ST.contourA ?? 1, GLOWC = ST.glow ? hexRen(ST.glow) : null, GLOWF = GLOWC ? glowField() : null, SHMIN = ST.shMin || 0.55, SHMAX = ST.shMax || 1.2, LINEK = Math.max(1, Math.min(6, +aux.lineK || 1)), LANDR = ST.land || RAMPS.land, SEAR = ST.sea || RAMPS.sea, LAKEC = ST.lake ? hexRen(ST.lake) : LAKE, COASTC = ST.coast ? hexRen(ST.coast) : COAST, SHK = ST.shade || 0.62, BG = ST.bg ? hexRen(ST.bg) : [236, 242, 245];
            // 综合地图：群系水彩表；人文叠图（不透明度 humA）把底图褶成暖灰并以正片叠底叠上人文颜色
            const topicRamp = RAMPS[topic as keyof typeof RAMPS];
            const compo = topic === 'compo', dprK = compo ? Math.max(1, Math.min(3, aux.dpr || 1)) : 1, bioT = compo ? table('compoBio') : null;
            const humEnabled = compo && Object.hasOwn(HUM_OK, aux.hum) && aux.humA > 0.001;
            const humT = humEnabled && (!colorsRen || influenceEdits) ? table(aux.hum === 'dejure' && aux.djRoot && Cv.dejureRootF ? 'dejureRoot' : aux.hum) : null, humA = humEnabled ? Math.min(1, aux.humA) : 0, humCrisp = !!(humT && FULL[aux.hum] && Cv.countryF && humT.lab);
            const HLRen = humT && humCrisp ? new Int32Array(w * hRen).fill(-9) : null;
            const polAtlasShade = topic === 'country' || topic === 'province' || topic === 'govern';
            const polLabelBuf = polAtlasShade && FULL[topic] && Cv.countryF ? new Int32Array(w * hRen).fill(-9) : null;
            const detail = !req.preview && s < 0.9; // preview：跳过缩放细节（渐进瓦片的预览帧）
            const fastCoast = req.sharpOverview && s < 0.9 && !faithful ? G.Noise.coastProx(marine, WRen, HRen) : null;
            const octs = detail && !faithful ? Math.min(5, Math.ceil(Math.log2(1 / s)) + 1) : 0;
            // Consecutive topics share the same projection and physical shore. Retain only one screen of
            // fast terrain bands. The detailed pass and brush surfaces keep their original sampling.
            let terrainBand: {eb: Float32Array; cs: Float32Array; lb: Float32Array; physicalLakes?: Uint8Array | null} | undefined, bandKey = '';
            const firstFrame = !edit && req.sharpOverview && req.firstFrame;
            if (firstFrame) {
                const g = firstFrame, key = [g.x0, g.y0, g.s, g.w, g.h, pad, aux.lakes !== false].join('/');
                if (firstFrameTerrain?.key !== key) firstFrameTerrain = { key, bands: new Map(), bytes: 0 };
                bandKey = y0 + '/' + hRen;
                terrainBand = firstFrameTerrain.bands.get(bandKey);
            }
            const eb = terrainBand?.eb || new Float32Array(w * hRen), er = firstFrame ? eb : new Float32Array(w * hRen);
            const cs = terrainBand?.cs || new Float32Array(w * hRen), lb = terrainBand?.lb || new Float32Array(w * hRen);
            const physicalLakes = terrainBand?.physicalLakes || (inputLakeField && aux.lakes !== false ? new Uint8Array(w * hRen) : null);
            // 湖泊分级显示：全图只画大湖（≥ 40 格），区域级 ≥ 8 格，再放大全部
            const zr0 = WRen / (s * 1400), minLake = zr0 < 2.5 ? 40 : zr0 < 7 ? 8 : 0;
            const lakeVis = waterRen?.view || (LREL ? LAKE_VIEW : minLake ? (lakeMasks[minLake] || (lakeMasks[minLake] = hideLakes(minLake))) : LAKE_VIEW);
            const LR = aux.lakes !== false ? waterRen?.rel || (LREL && minLake ? (lakeRels[minLake] || (lakeRels[minLake] = hideRel(minLake))) : LREL) : null;
            if (LR && waterRen?.rel && waterRen.lakeNear)
                G.Noise.setLakeNear(LR, waterRen.lakeNear);
            const gyA = new Float32Array(hRen);
            const LV = lakeVis; // 湖泊场在整趟渲染中不变，提出循环
            const lakeGrid = magic && !octs && !edit && !surveyedRen && !physicalLakes && !PRen.surveyedLake && LR && LNR;
            // 1) 高程（双线性 + 缩放细节）与湖泊连续场
            for (let py = 0; py < hRen; py++) {
                const gy = y0 + (py + 0.5) * s;
                gyA[py] = gy;
                if (terrainBand) continue;
                const sy = Math.min(HRen - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * WRen, r1 = Math.min(HRen - 1, yi + 1) * WRen;
                for (let px = 0; px < w; px++) {
                    const gx = x0 + (px + 0.5) * s;
                    const sx = wind ? wind.surfaceX[px] : (((gx - 0.5) % WRen) + WRen) % WRen;
                    const xi = sx | 0, tx = sx - xi, xj = xi + 1 === WRen ? 0 : xi + 1;
                    let e: number, lv: number;
                    if (octs) {
                        const e2 = G.Noise.surfaceRaw2(elevDRenB, LV, WRen, HRen, gx, gy);
                        e = e2[0];
                        lv = e2[1];
                        // 近岸陆地随显示岸线一起弯曲（地形 v2）：高程在岸线弯曲后的同一位置取样
                        const wq = faithful ? null : G.Noise.elevPos(marine, WRen, HRen, gx, gy);
                        if (wq)
                            e = G.Noise.surfaceRaw(elevDRenB, WRen, HRen, wq[0], wq[1]);
                    }
                    else {
                        e = (elevDRenB[r0 + xi] * (1 - tx) + elevDRenB[r0 + xj] * tx) * (1 - ty) + (elevDRenB[r1 + xi] * (1 - tx) + elevDRenB[r1 + xj] * tx) * ty;
                        lv = LR ? 0 : (LV[r0 + xi] * (1 - tx) + LV[r0 + xj] * tx) * (1 - ty) + (LV[r1 + xi] * (1 - tx) + LV[r1 + xj] * tx) * ty;
                    }
                    if (PRen.surveyedRelief && !edit && s < 1.5) {
                        const blend = Math.min(1, 1.5 - s);
                        e += (PRen.surveyedRelief(gx, gy) - e) * blend;
                    }
                    const atShore = fastCoast && (Math.abs(fastCoast[r0 + xi]) < 1 || Math.abs(fastCoast[r0 + xj]) < 1
                      || Math.abs(fastCoast[r1 + xi]) < 1 || Math.abs(fastCoast[r1 + xj]) < 1);
                    let cv = surveyedRen || octs || atShore ? G.Noise.coastSurface(marine, WRen, HRen, gx, gy, true) : e; // 海陆判断
                    const o = py * w + px;
                    // 平面专题远离海湖时无需再定位湖岸、校正岸坡；仍保留原有的连续湖面场。
                    if (lakeGrid && !atShore && lakeGrid[r0 + xi] > 4 && lakeGrid[r0 + xj] > 4
                        && lakeGrid[r1 + xi] > 4 && lakeGrid[r1 + xj] > 4) {
                        cs[o] = er[o] = eb[o] = e;
                        const lkv = lakePlane(LR, xi, xj, r0, r1, tx, ty);
                        lb[o] = Math.max(0, Math.min(1, 0.5 - lkv / 200));
                        continue;
                    }
                    // 校准高度图的海拔零线直接给出水岸；有水文湖面的世界使用相对湖面。
                    const physicalLake = physicalLakes && (physicalLakes[o] = inputLakeAt(inputLakeField, gx, gy) ? 1 : 0);
                    let lkv = 100, Lp = 0, nearLk = false, lkw = 0, signedShore = false;
                    if (PRen.surveyedLake && !edit) {
                        lkv = -PRen.surveyedLake(gx, gy);
                        if (lkv < 0) cv = Math.max(.5, cv);
                    } else if (LR && !physicalLake) {
                        const q = lakeAt(LR, gx, gy, octs > 0 || !!fastCoast, waterRen?.lakeNear, waterRen?.lakeLv, edit || authoredLakes ? elevRenB : null, waterRen?.lake, drawnShore, outlineRen);
                        lkv = q[0];
                        Lp = q[1];
                        nearLk = q[2] === 1;
                        lkw = q[3];
                        signedShore = q[4] === 1;
                        // 湖面优先：低平湖底（与海同生的湖底只高出海面一两米）在近海处会被海岸地表判成“海”，湖里冒出一块块浅色海水
                        if (nearLk && lkv <= 0 && cv <= 0 && (q[4] || !oceanCell(gx, gy, elevRenB, waterRen?.lake)))
                            cv = 0.5;
                    }
                    if (!minLake && !edit && !waterRen && !physicalLake && lakePorts.size && aux.lakes !== false)
                        lkv = portBank(gx,gy,lkv);
                    cs[py * w + px] = cv;
                    if (octs)
                        e = G.Noise.coastElev(e, cv, marine, WRen, HRen, gx, gy); // 近岸高程收口：海岸线处归零、向内沿岸坡平滑回升（不再按海陆硬裁）
                    else if (cv > 0 && e <= 0)
                        e = 0.5;
                    else if (cv <= 0 && e > 0)
                        e = -0.5;
                    // 湖岸收口：与海岸同法——湖岸处恰为湖面高度、向外沿岸坡平滑回升，色带与等高线绕湖而行
                    // 湖岸 2 格内地表不低于湖面 + 0.5 m，2–4 格连续放开；低于湖面的陆地（出湖河谷）不抬升
                    const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - lkw) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
                    if (signedShore && cv > 0)
                        e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
                    else {
                        if (aboveL && octs)
                            e = Lp + G.Noise.coastLimit(e - Lp, lkv, LR, WRen, HRen, gx, gy);
                        if (aw > 0 && lkv > 0 && e < lkFloor)
                            e += (lkFloor - e) * aw;
                    }
                    er[py * w + px] = e;
                    // Only land illumination reads the detailed buffer. Submerged neighbours
                    // contribute zero to its slope regardless of their fine noise.
                    if (octs && cv > 0 && aux.elev !== false) {
                        const amp = (e > 0 ? 16 + Math.min(200, e * 0.04) : Math.min(60, 16 + (-e) * 0.02)) * (e > 0 ? (aux.detail || 1) : 1);
                        const d = wrappedReliefNoise(gx, gy, octs, amp);
                        // 细节只改变起伏，不改变海陆：近岸按 |高程| 收敛，海岸线与河口始终落在同一连续地表上
                        if (LR) { // 新规则：陆上低地细节按比例起伏（不越过海面 / 湖面），湖边以湖面为基准，两者按离湖远近连续过渡
                            if (cv > 0 && e > 0) {
                                const E0 = amp * 2.2, e1 = lowDetail(e, d, E0);
                                const lw = lkw * aw; // 湖边细节以湖面为基准的比例：随托底权重连续过渡
                                e = lw > 0 ? e1 + (Lp + lowDetail(e - Lp, d, E0) - e1) * lw : e1;
                            }
                            else
                                e += d * Math.min(1, Math.abs(e) / (amp * 2.2));
                            if (cv > 0 ? e < 0.5 : e > -0.5)
                                e = cv > 0 ? 0.5 : -0.5;
                            if (aw > 0 && lkv > 0 && e < lkFloor)
                                e += (lkFloor - e) * aw;
                        }
                        else {
                            const nearL = aux.lakes !== false ? Math.min(1, Math.max(0, lv) * 3) : 0; // 湖边不加细节起伏：否则岸上会起伏出比湖面还低的小洼圈
                            e += d * Math.min(1, Math.abs(e) / (amp * 2.2)) * (1 - nearL);
                            if (cv > 0 ? e < 0.5 : e > -0.5)
                                e = cv > 0 ? 0.5 : -0.5;
                        }
                    }
                    if (octs && valleys && cs[o] > 0 && !edit && !physicalLake && !(nearLk && lkv <= 0) && valleys.near(gx, gy)) {
                        const k = valleys.apply(gx, gy, er[o], e);
                        er[o] = k[0];
                        e = k[1];
                    }
                    eb[o] = e;
                    lb[o] = PRen.surveyedLake && !edit ? Math.max(0,Math.min(1,.5-lkv/200)) : physicalLake ? 0 : LR ? Math.max(0, Math.min(1, 0.5 - lkv / 200)) : lv > 0.02 ? lv : 0;
                }
            }
            if (firstFrame && !terrainBand) {
                const bytes = eb.byteLength + cs.byteLength + lb.byteLength + (physicalLakes?.byteLength || 0);
                if (firstFrameTerrain.bytes + bytes <= req.terrainBudget) {
                    firstFrameTerrain.bands.set(bandKey, { eb, cs, lb, physicalLakes });
                    firstFrameTerrain.bytes += bytes;
                }
            }
            // 导出：直接交出同一张连续地表（缩放细节、海岸与湖岸收口都已算入）的高程与湖面，不设色
            // 海底取地图海色所用的同一张平滑水深（陆架渐变、外海去斑驳），不沿网格走出台阶
            if (req.field === 'height') {
                const height = new Float32Array(req.w * req.h), lake = new Uint8Array(req.w * req.h);
                for (let y = 0; y < req.h; y++) {
                    const gy = gyA[y + pad], rp = rowP(gy, WRen, HRen);
                    for (let x = 0; x < req.w; x++) {
                        const o = (y + pad) * w + x + pad, k = y * req.w + x, land = cs[o] > 0, inland = !!physicalLakes?.[o];
                        let e = eb[o];
                        if (!land && !inland && aux.depth !== false) {
                            const gx = (((x0 + (x + pad + 0.5) * s) % WRen) + WRen) % WRen;
                            e = Math.min(-1, bilinR(depthSoftRenB, gx, rp, WRen));
                            if (ST.seaSmooth && e < -700) {
                                const o2 = Math.min(-1, bilinR(currentOpenDepth(), gx, rp, WRen)), t = Math.min(1, (-700 - e) / 1300);
                                e += (o2 - e) * t * 0.85;
                            }
                        }
                        height[k] = e;
                        lake[k] = aux.lakes !== false && (inland ? !land : land && lb[o] > 0.5) ? 1 : 0;
                    }
                }
                const band: { height: Float32Array; lake: Uint8Array; belts?: GeoBeltPatch[] } = { height, lake };
                if (req.mineralBelts && world.Geo) band.belts = beltPatchesRen(world.Geo, HyRen.lake, PRen.elev, DistributionAtlas.mines(world).belts);
                // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
                return band;
            }
            const outRen = new Uint8ClampedArray(w * hRen * 4), surfaceRen = req.surfaceMask ? new Uint8ClampedArray(w * hRen * 4) : null;
            const lx = -0.5, ly = -0.5, lz = 0.7071, Z = 12 * Math.pow(Math.min(1, Math.max(0.04, s)), 0.6) * (aux.relief || 1);
            const isHuman = !distributionRen && (Object.hasOwn(HUM_OK, topic) || topic === 'heritage' || topic === 'poi');
            const zoomR = WRen / (s * 1400), lfOn = !tradeColors && !distributionRen && aux.landform !== false && zoomR >= 2.2 && topic !== 'plates' && topic !== 'compo' && !ST.political;
            const polT = ST.political && topic === 'terrain' && Cv.countryF ? table('atlas') : null; // 政区图：底图陆地改用国家粉彩
            // 原版地貌面状图式：8×8 短线纹（屏幕像素对齐，跨瓦片连续）
            // 霜冻点阵与宣称斜纹按屏幕绝对坐标取相位（+2·pad 与原整帧相位一致），条带、瓦片之间连续
            const dash = (X: number, Y: number, k: number) => { const u = ((X % 10) + 10) % 10, v = ((Y % 10) + 10) % 10; return k === 0 ? ((v === 2 && u >= 1 && u <= 3) || (v === 6 && u >= 5 && u <= 8) || (v === 3 && u >= 2 && u <= 3)) : ((v === 2 && u >= 1 && u <= 4) || (v === 6 && u >= 5 && u <= 8)); };
            const softOn = (topic === 'country' || topic === 'province') && Cv.countryF && !!softLayer() && !!political();
            const jit = FULL[topic] && Cv.countryF ? 0 : 0.35, catTopic = (isHuman || topic === 'plates') && (!colorsRen || influenceEdits), catT = catTopic ? table(topic === 'dejure' && aux.djRoot && Cv.dejureRootF ? 'dejureRoot' : topic) : null;
            for (let py = 0; py < hRen; py++) {
                const gy = gyA[py], inMap = gy >= 0 && gy < HRen;
                if (colorsRen && inMap) colorsRen.setRow(gy);
                if (geoPaint && inMap) geoPaint.setRow(gy);
                if (distributionRen && inMap) distributionRen.setRow?.(gy);
                const latR = (90 - gy / HRen * 180) * Math.PI / 180, cl = Math.max(0.05, Math.cos(latR));
                const pxKmX = s * cellKmRen * cl, pxKmY = s * cellKmRen;
                const tide = magic ? magicTide(magic, gy / HRen, season) : 1;
                const Ys = Math.floor(gy / s), rpW = rowP(gy, WRen, HRen), rpC = rowP(gy, cWRen, cHRen), rpV = rowP(gy, vW, vH);
                for (let px = 0; px < w; px++) {
                    const o = py * w + px, oo = o * 4;
                    if (!inMap) {
                        outRen[oo] = BG[0];
                        outRen[oo + 1] = BG[1];
                        outRen[oo + 2] = BG[2];
                        outRen[oo + 3] = 255;
                        continue;
                    }
                    const gxr = x0 + (px + 0.5) * s;
                    const gx = wind ? wind.worldX[px] : ((gxr % WRen) + WRen) % WRen;
                    const e = er[o], land = cs[o] > 0;
                    const sampleClasses = influenceEdits && !influenceEdits[(gy | 0) * WRen + (gx | 0)] ? null : colorsRen;
                    const isLake = aux.lakes !== false && (physicalLakes?.[o] ? !land : land && lb[o] > 0.5);
                    const temp = seasonal && !isLake && (topic === 'stemp' || aux.snow)
                        ? seasonalTemperature(KRen.T0[season], gx, WRen, rpC, cWRen, elevRenB, seasonLake, seasonLakeSurface, (gy | 0) * WRen + (gx | 0), rpW) : 0;
                    if (surfaceRen && land && !isLake) {
                        surfaceRen[oo] = surfaceRen[oo + 1] = surfaceRen[oo + 2] = 255;
                        surfaceRen[oo + 3] = 255;
                    }
                    // 轻微扰动采样位置，使分类过渡更有机
                    let jx = gx, jy = gy;
                    if (catTopic && jit) {
                        jx = gx + j2(gx * 0.21, gy * 0.21) * jit * (WRen / vW);
                        jy = gy + j2(gy * 0.21 + 50, gx * 0.21) * jit * (HRen / vH);
                    }
                    let r: number, g: number, b: number, whirlpool=false;
                    if (land && !isLake) {
                        if (geoPaint) {
                            const color = geoPaint.paint(gx, gy, true, e);
                            r = color[0]; g = color[1]; b = color[2];
                        }
                        else if (tradeColors) {
                            const cc = tradeTable ? crispRen(tradeTable,gx,gy) : null;
                            const id = tradeTable ? Cv.countries[crispLab]?.fromHistory : undefined;
                            const color = tradeColors.get(id) ?? noTrade;
                            r = color[0]; g = color[1]; b = color[2];
                            if (cc && crispLab >= 0) {
                                const delta = Math.max(Math.abs(r - 235), Math.abs(g - 231), Math.abs(b - 220));
                                if (delta === 0) {
                                    r = 244 + (cc[0] - 244) * 0.22;
                                    g = 238 + (cc[1] - 238) * 0.22;
                                    b = 226 + (cc[2] - 226) * 0.22;
                                } else {
                                    const dataW = Math.min(1, delta / 45);
                                    const tintW = 0.22 * (1 - dataW) + 0.06 * dataW;
                                    r += (cc[0] - r) * tintW;
                                    g += (cc[1] - g) * tintW;
                                    b += (cc[2] - b) * tintW;
                                }
                            }
                        }
                        else if (distributionRen) {
                            const color = distributionRen.sample(gx, gy) || distributionRen.paper;
                            r = color[0]; g = color[1]; b = color[2];
                            if (resCountryTable) {
                                const cc = crispRen(resCountryTable, gx, gy);
                                if (crispLab >= 0) {
                                    const delta = Math.max(Math.abs(r - 235), Math.abs(g - 231), Math.abs(b - 220));
                                    if (delta === 0) {
                                        r = 244 + (cc[0] - 244) * 0.22;
                                        g = 238 + (cc[1] - 238) * 0.22;
                                        b = 226 + (cc[2] - 226) * 0.22;
                                    } else if (!resMultiSelect || delta < 12) {
                                        const dataW = Math.min(1, delta / 48);
                                        const tintW = 0.22 * (1 - dataW) + (resMultiSelect ? 0 : 0.05 * dataW);
                                        r += (cc[0] - r) * tintW;
                                        g += (cc[1] - g) * tintW;
                                        b += (cc[2] - b) * tintW;
                                    }
                                }
                            }
                        }
                        else if (polT) {
                            const c = crispRen(polT, gx, gy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                        }
                        else if (compo) {
                            const c = bl3(bioT, gx + j2(gx * 0.21, gy * 0.21) * 0.7, gy + j2(gy * 0.21 + 50, gx * 0.21) * 0.7);
                            const vv = Math.min(1, bilinR(ClRen.veg, gx, rpW, WRen) / 255 * 1.25), k = 0.62 + 0.38 * vv; // 植被越密，水彩越浓
                            r = CPAPER[0] + (c[0] - CPAPER[0]) * k;
                            g = CPAPER[1] + (c[1] - CPAPER[1]) * k;
                            b = CPAPER[2] + (c[2] - CPAPER[2]) * k;
                            if (e > CHYP[0][0]) {
                                let j = 1;
                                while (j < CHYP.length - 1 && e > CHYP[j][0])
                                    j++;
                                const lo = CHYP[j - 1], hi = CHYP[j], t = Math.max(0, Math.min(1, (e - lo[0]) / (hi[0] - lo[0]))), tt = t * t * (3 - 2 * t), A2 = 0.62;
                                const c0 = lo[1] || [r, g, b], c1 = hi[1], cr = c0[0] + (c1[0] - c0[0]) * tt, cg = c0[1] + (c1[1] - c0[1]) * tt, cb = c0[2] + (c1[2] - c0[2]) * tt, aa = j === 1 ? A2 * tt : A2;
                                r += (cr - r) * aa;
                                g += (cg - g) * aa;
                                b += (cb - b) * aa;
                            } // 分层设色：一眼看出哪里高
                            if (Cv.cultivated) {
                                const gain = bilinR(Cv.cultivated, gx, rpV, vW);
                                const cover = Math.min(.66, gain * 2.7);
                                r += (124 - r) * cover;
                                g += (157 - g) * cover;
                                b += (85 - b) * cover;
                            }
                            const mt = n2Ren(gx * 0.03 + 17, gy * 0.03) * 0.55 + n2Ren(gx * 0.11, gy * 0.11 + 9) * 0.3 + n2Ren(gx * 0.4 + 3, gy * 0.4) * 0.15, mk = 1 + mt * 0.045;
                            r *= mk;
                            g *= mk;
                            b *= mk; // 水彩的浓淡不匀
                        }
                        else if (topic === 'terrain') {
                            if (aux.elev !== false) {
                                // 连续色带在相邻两档之间线性插值（不再按档截断）
                                const f = Math.max(0, Math.min(254.999, e / 6000 * 255)), k0 = f | 0, t = f - k0, k = k0 * 3;
                                r = LANDR.out[k] + (LANDR.out[k + 3] - LANDR.out[k]) * t;
                                g = LANDR.out[k + 1] + (LANDR.out[k + 4] - LANDR.out[k + 1]) * t;
                                b = LANDR.out[k + 2] + (LANDR.out[k + 5] - LANDR.out[k + 2]) * t;
                            }
                            else {
                                r = LANDFLAT[0];
                                g = LANDFLAT[1];
                                b = LANDFLAT[2];
                            }
                        }
                        else if (sampleClasses) {
                            const color = sampleClasses.sample(gx, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else if (topic === 'plates') {
                            const c = bl3(catT, jx, jy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                        }
                        else if (isHuman) {
                            const c = FULL[topic] && Cv.countryF ? crispRen(catT, gx, gy) : bl3(catT, jx, jy);
                            r = c[0];
                            g = c[1];
                            b = c[2];
                            let isSoftFill = false;
                            if (polLabelBuf && crispLab >= 0) polLabelBuf[o] = crispLab;
                            void isSoftFill;
                            if (softOn) {
                                const lab = crispLab, k = lab >= 0 ? POL.topicOf(lab) : -9; // 松散国家与无主陆地：叠软层（由都城向外渐淡，与邻近部族之地晕开）
                                if ((k >= 0 && GRADK[k] && (topic === 'country' || lab >= 2000000)) || lab === -1 || lab === -3) {
                                    const a = Math.min(0.68, softAt(gx, rpV));
                                    if (a > 0 || k >= 0) {
                                        const base = k >= 0 || lab === -1 ? TRIBAL : WILD;
                                        r = base[0] + (softC[0] - base[0]) * a;
                                        g = base[1] + (softC[1] - base[1]) * a;
                                        b = base[2] + (softC[2] - base[2]) * a;
                                    }
                                }
                            }
                            if (aux.nominal && (topic === 'country' || topic === 'govern' || topic === 'province')) {
                                const vi = Math.min(vH - 1, (jy / HRen * vH) | 0) * vW + (((jx / WRen * vW) | 0) + vW) % vW;
                                const nom = Cv.nominal[vi];
                                if (Cv.country[vi] < 0 && nom >= 0 && ((Math.floor(gxr / s) + Ys + 2 * pad) % 7 + 7) % 7 < 2) {
                                    r = r * 0.5 + pal.country[nom * 3] * 0.5;
                                    g = g * 0.5 + pal.country[nom * 3 + 1] * 0.5;
                                    b = b * 0.5 + pal.country[nom * 3 + 2] * 0.5;
                                }
                            }
                        }
                        else if (topic === 'agri' || topic === 'habit' || topic === 'pop' || topic === 'veg') {
                            let v: number;
                            const L = topicRamp;
                            if (topic === 'veg')
                                v = bilinR(ClRen.veg, gx, rpW, WRen) / 255;
                            else if (topic === 'pop') {
                                const local = samplePopulation(gx, rpV, acc);
                                const coverage = Math.max(0, Math.min(1, (local[1] - 0.15) / 0.7));
                                v = popPosition(local[0]) * coverage * coverage * (3 - 2 * coverage);
                            } else {
                                v = bilinR(topic === 'agri' ? Cv.agri : Cv.hab, gx, rpV, vW);
                            }
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else if (magic) {
                            const tint = manaColor(px, rpC, tide);
                            r = tint[0]; g = tint[1]; b = tint[2];
                        }
                        else if (seasonal) {
                            const v = flowField ? bilinR(flowField, gx, rpC, cWRen) : topic === 'sprecip' ? bilinR(KRen.Ps[season], gx, rpC, cWRen) : temp;
                            const L = topicRamp;
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                        }
                        else {
                            r = LANDFLAT[0];
                            g = LANDFLAT[1];
                            b = LANDFLAT[2];
                        }
                        if (paintRealm) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            if (paintRealm(gx,gy,rpW,true,tint,e)) [r,g,b]=tint;
                        }
                        if (forest) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            if (forest(gx,gy,tint)) [r,g,b]=tint;
                        }
                        // 附庸不再画斜纹：同色系已能看出宗藩关系
                        let realSlope = 0;
                        if (aux.elev !== false) {
                            const xl = px > 0 ? eb[o - 1] : e, xr = px < w - 1 ? eb[o + 1] : e, yu = py > 0 ? eb[o - w] : e, yd = py < hRen - 1 ? eb[o + w] : e;
                            const dzxRaw = (Math.max(0, xr) - Math.max(0, xl)) / (2 * pxKmX * 1000), dzyRaw = (Math.max(0, yd) - Math.max(0, yu)) / (2 * pxKmY * 1000);
                            if (aux.snow)
                                realSlope = Math.sqrt(dzxRaw * dzxRaw + dzyRaw * dzyRaw);
                            const dzx = dzxRaw * Z, dzy = dzyRaw * Z;
                            const nl = Math.sqrt(dzx * dzx + dzy * dzy + 1);
                            let sh = ((-dzx) * lx + (-dzy) * ly + lz) / nl / lz;
                            sh = 1 + (sh - 1) * (topic === 'terrain' ? SHK : compo ? 0.78 : geoPaint ? .24 : polAtlasShade ? 0.26 * SHK / 0.62 : 0.4 * SHK / 0.62);
                            if (polAtlasShade) {
                                sh = Math.max(0.89, Math.min(1.09, sh));
                            } else {
                                if (sh < SHMIN)
                                    sh = SHMIN;
                                if (sh > SHMAX)
                                    sh = SHMAX;
                            }
                            if (compo) {
                                const w2 = sh < 1 ? 1 - sh : 0;
                                r *= sh;
                                g *= sh * (1 - w2 * 0.06);
                                b *= sh * (1 - w2 * 0.2);
                            } // 暖褐阴影：像墨里掺了赭石
                            else {
                                if (topic === 'terrain' && !polT && (edit || PRen.terrainImport?.editor || PRen.editedLakes))
                                    sh = reliefLight(sh, Math.max(r, g, b), e);
                                r *= sh;
                                g *= sh;
                                b *= sh;
                            }
                        }
                        // 地貌符号：湿地范围、三角洲平原（面状短线纹 + 极淡底色）
                        if (lfOn) {
                            const X = Math.floor(gxr / s), Y = Ys;
                            const wv = wetF ? bilinR(wetF, gx, rpW, WRen) : 0, dv = deltaF ? bilinR(deltaF, gx, rpW, WRen) : 0;
                            if (dv > 0.42) {
                                const a = Math.min(1, (dv - 0.42) * 6);
                                r += (222 - r) * 0.3 * a;
                                g += (210 - g) * 0.3 * a;
                                b += (160 - b) * 0.3 * a;
                                if (dash(X, Y, 1)) {
                                    const k = 0.62 * a;
                                    r += (154 - r) * k;
                                    g += (133 - g) * k;
                                    b += (86 - b) * k;
                                }
                            }
                            else if (wv > 0.42) {
                                const a = Math.min(1, (wv - 0.42) * 6);
                                r += (150 - r) * 0.1 * a;
                                g += (186 - g) * 0.1 * a;
                                b += (170 - b) * 0.1 * a;
                                if (dash(X, Y, 0)) {
                                    const k = 0.55 * a;
                                    r += (68 - r) * k;
                                    g += (125 - g) * k;
                                    b += (140 - b) * k;
                                }
                            }
                        }
                        if (aux.snow) {
                            const amt = landSnowAmount(gx, gy, rpW, e, eb[o], realSlope, seasonal, temp);
                            if (amt > 0.01) {
                                const glacial = realms && realms.surface.zone[(gy|0)*WRen+(gx|0)]===3;
                                const a = Math.min(0.9, amt)*(glacial ? 1-.82*bilinR(realms.surface.strength,gx,rpW,WRen)/255 : 1);
                                if (compo) {
                                    r += (246 - r) * a;
                                    g += (245 - g) * a;
                                    b += (240 - b) * a;
                                }
                                else {
                                    r += (250 - r) * a;
                                    g += (252 - g) * a;
                                    b += (253 - b) * a;
                                }
                            }
                        }
                        if (aux.frost) {
                            const fr = bilinR(frostField, gx, rpW, WRen);
                            if (fr > .05) {
                                const tint = Math.min(1,fr/2) * .27;
                                r += (111-r)*tint; g += (123-g)*tint; b += (155-b)*tint;
                            }
                        }
                        if (humEnabled) { // 人文叠图：不透明度越高，底图越褶成暖灰（山体明暗保留），人文颜色越浓；拉满即灰度底图上的人文图
                            const hc = sampleClasses ? sampleClasses.sample(gx, acc) : humCrisp ? crispRen(humT, gx, gy) : bl3(humT, gx, gy);
                            if (HLRen)
                                HLRen[o] = humCrisp ? crispLab : -9;
                            const hcx = hc, hl = 0.3 * hcx[0] + 0.59 * hcx[1] + 0.11 * hcx[2], h0 = hcx[0] + (hl + 6 - hcx[0]) * 0.28, h1 = hcx[1] + (hl + 2 - hcx[1]) * 0.28, h2 = hcx[2] + (hl - 8 - hcx[2]) * 0.28; // 人文色收成旧地图集的淡彩
                            const L = 0.3 * r + 0.59 * g + 0.11 * b, gv = L * 0.86 + 30;
                            r += (gv + 4 - r) * humA;
                            g += (gv + 2 - g) * humA;
                            b += (gv - 4 - b) * humA;
                            r += (r * h0 / 226 - r) * humA;
                            g += (g * h1 / 226 - g) * humA;
                            b += (b * h2 / 226 - b) * humA;
                        }
                    }
                    else if (isLake) {
                        if (compo) {
                            r = CLAKE[0];
                            g = CLAKE[1];
                            b = CLAKE[2];
                        }
                        else if (LKR && lakeDF) {
                            const t = Math.max(0, Math.min(1, bilinR(lakeDF, gx, rpW, WRen))), k = Math.min(255, (t * 255) | 0) * 3;
                            r = LKR.out[k];
                            g = LKR.out[k + 1];
                            b = LKR.out[k + 2];
                        }
                        else {
                            r = LAKEC[0];
                            g = LAKEC[1];
                            b = LAKEC[2];
                        }
                    }
                    else {
                        if (geoPaint && topic !== 'basin') {
                            const color = geoPaint.paint(gx, gy, false, e);
                            r = color[0]; g = color[1]; b = color[2];
                        }
                        else if (seasonal) {
                            const v = flowField ? bilinR(flowField, gx, rpC, cWRen) : topic === 'sprecip' ? bilinR(KRen.Ps[season], gx, rpC, cWRen) : temp;
                            const L = topicRamp;
                            const color = rampColor(L, v, acc);
                            r = color[0];
                            g = color[1];
                            b = color[2];
                            if (topic === 'smonsoon') {
                                // 海面保留浅灰蓝底，强季风处仍使用同一色标。
                                const tint = 0.82 / (1 + 2 * Math.abs(v));
                                r += (203 - r) * tint;
                                g += (219 - g) * tint;
                                b += (226 - b) * tint;
                            }
                        }
                        else if (magic) {
                            const tint = manaColor(px, rpC, tide);
                            const sea = 0.82 + Math.max(-0.24, e / 26000);
                            r = tint[0] * sea; g = tint[1] * sea; b = tint[2] * sea + 12;
                        }
                        else if (topic === 'plates') {
                            const c = bl3(catT, jx, jy);
                            r = c[0] * 0.75 + 42;
                            g = c[1] * 0.75 + 51;
                            b = c[2] * 0.75 + 57;
                        }
                        else if (compo) {
                            const ee = aux.depth !== false ? Math.min(-1, bilinR(currentOpenDepth(), gx, rpW, WRen) * 0.6 + bilinR(depthSoftRenB, gx, rpW, WRen) * 0.4) : -200, k = Math.max(0, Math.min(255, ((ee + 7000) / 7000 * 255) | 0)) * 3;
                            r = COMPO.sea.out[k];
                            g = COMPO.sea.out[k + 1];
                            b = COMPO.sea.out[k + 2];
                            const mt = n2Ren(gx * 0.03 + 5, gy * 0.03 + 11) * 0.7 + n2Ren(gx * 0.12, gy * 0.12) * 0.3, mk = 1 + mt * 0.04;
                            r *= mk;
                            g *= mk;
                            b *= mk;
                        }
                        else if (aux.depth !== false) {
                            let ee = Math.min(-1, bilinR(depthSoftRenB, gx, rpW, WRen));
                            if (ST.seaSmooth && ee < -700) {
                                const o2 = Math.min(-1, bilinR(currentOpenDepth(), gx, rpW, WRen)), t = Math.min(1, (-700 - ee) / 1300);
                                ee += (o2 - ee) * t * 0.85;
                            }
                            const banded = ST.post === 'bands', k = seaRampIndex(banded ? e : ee, banded);
                            r = SEAR.out[k];
                            g = SEAR.out[k + 1];
                            b = SEAR.out[k + 2];
                        }
                        else {
                            r = SEAFLAT[0];
                            g = SEAFLAT[1];
                            b = SEAFLAT[2];
                        }
                        if (paintRealm) {
                            tint[0]=r; tint[1]=g; tint[2]=b;
                            whirlpool=paintRealm(gx,gy,rpW,false,tint,e);
                            if (whirlpool) [r,g,b]=tint;
                        }
                        if (GLOWF && GLOWC) {
                            const gl = Math.min(1, 2 * bilinR(GLOWF, gx, rpW, WRen));
                            if (gl > 0.002) {
                                const a = gl * (0.75 + 0.25 * gl);
                                r += (GLOWC[0] - r) * a;
                                g += (GLOWC[1] - g) * a;
                                b += (GLOWC[2] - b) * a;
                            }
                        }
                        // （水下三角洲沉积前缘不在海面上画，避免像误画的地貌符号）
                        if (aux.snow) {
                            const amt = seaSnowAmount(gx, gy, rpW, seasonal, temp);
                            if (amt > 0.01) {
                                const a = Math.min(0.8, amt);
                                r += (244 - r) * a;
                                g += (249 - g) * a;
                                b += (252 - b) * a;
                            }
                        }
                    }
                    if (compo || geoPaint) {
                        // 地理专题跟随同一个经度采样纸纹，跨接缝移图后矿晕与海冰像素相同。
                        const X = Math.floor((geoPaint ? gx : gxr) / s), gn = n2Ren(X * 0.9, Ys * 0.9) * 0.4 + n2Ren(X * 0.012 + 7, Ys * 0.9) * 0.6, k = 1 + gn * (geoPaint ? .018 : .035);
                        r *= k;
                        g *= k;
                        b *= k;
                    } // 纸纹：细颗粒 + 横向纤维
                    else if (CROSS && !aux.gray && !land && !isLake && !whirlpool && topic !== 'plates') {
                        const dp = bilinR(depthSoftRenB, gx, rpW, WRen), a = crossAt(Math.floor(gxr / s), Ys, dp);
                        if (a > 0) {
                            const C = CROSSD && dp > -2200 ? CROSSD : CROSS, k = C === CROSS ? a * 0.95 : a * 0.8;
                            r += (C[0] - r) * k;
                            g += (C[1] - g) * k;
                            b += (C[2] - b) * k;
                        }
                    }
                    if (ST.post && stylePost(ST, r, g, b, land, Math.floor(gxr / s), Ys)) {
                        r = acc[0];
                        g = acc[1];
                        b = acc[2];
                    }
                    if (aux.gray) {
                        // 历史图保留山脊与浅滩明暗，降低等高线和深海色带的对比。
                        const light = .3 * r + .59 * g + .11 * b;
                        const tint = land ? 156 + light * .36 : 141 + light * .28;
                        r = land ? tint + 5 : tint;
                        g = land ? tint + 3 : tint + 21;
                        b = land ? tint - 4 : tint + 34;
                    }
                    outRen[oo] = r;
                    outRen[oo + 1] = g;
                    outRen[oo + 2] = b;
                    outRen[oo + 3] = (transparentLakes && isLake || transparentSea && !isLake && !land) ? 0 : 255;
                }
            }
