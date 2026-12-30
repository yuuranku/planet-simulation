            // The editor uses the exact same continuous coast and lake classification as this raster.
            if (surfaceRen)
                for (let py = 1; py < hRen - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, a = o * 4 + 3;
                        if (!surfaceRen[a])
                            continue;
                        const gx = (cs[o + 1] - cs[o - 1]) * .5, gy = (cs[o + w] - cs[o - w]) * .5, gm = Math.hypot(gx, gy);
                        const cross = cs[o + 1] <= 0 || cs[o - 1] <= 0 || cs[o + w] <= 0 || cs[o - w] <= 0 || cs[o + w + 1] <= 0 || cs[o - w - 1] <= 0;
                        let coverage = cross && gm > 1e-6 ? Math.max(0, Math.min(1, cs[o] / gm - .3)) : 1;
                        if (aux.lakes !== false && (lb[o + 1] > .5 || lb[o - 1] > .5 || lb[o + w] > .5 || lb[o - w] > .5)) {
                            const lx = (lb[o + 1] - lb[o - 1]) * .5, ly = (lb[o + w] - lb[o - w]) * .5, lm = Math.hypot(lx, ly);
                            if (lm > 1e-6)
                                coverage = Math.min(coverage, Math.max(0, Math.min(1, (.5 - lb[o]) / lm - .3)));
                        }
                        surfaceRen[a] = Math.round(255 * coverage);
                    }
            // 1b) 综合地图的水线：在屏幕像素里求到真实海岸线（与上面同一张海陆地表）的欧氏距离——
            //     瓦片外扩 M 像素取海岸上下文，线在瓦片与条带之间连续；离岸三道平行水线逐道变淡，近岸一带海水泛白，岸上一线略加深
            if (compo && !req.sharpOverview && aux.coast !== false) {
                const M = Math.ceil(19 * dprK) + 3, EW = w + 2 * M, EH = hRen + 2 * M, NE = EW * EH, ES = new Float32Array(NE);
                for (let ey = 0; ey < EH; ey++) {
                    const py = ey - M, gy = y0 + (py + 0.5) * s, sy = Math.min(HRen - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * WRen, r1 = Math.min(HRen - 1, yi + 1) * WRen;
                    for (let ex = 0; ex < EW; ex++) {
                        const px = ex - M;
                        let v: any;
                        if (px >= 0 && px < w && py >= 0 && py < hRen)
                            v = cs[py * w + px];
                        else {
                            const gx = x0 + (px + 0.5) * s;
                            if (surveyedRen || octs)
                                v = G.Noise.coastSurface(marine, WRen, HRen, gx, gy, true);
                            else {
                                let sx = gx - 0.5;
                                sx = ((sx % WRen) + WRen) % WRen;
                                const xi = sx | 0, tx = sx - xi, xj = xi + 1 === WRen ? 0 : xi + 1;
                                v = (elevDRenB[r0 + xi] * (1 - tx) + elevDRenB[r0 + xj] * tx) * (1 - ty) + (elevDRenB[r1 + xi] * (1 - tx) + elevDRenB[r1 + xj] * tx) * ty;
                            }
                        }
                        ES[ey * EW + ex] = v;
                    }
                }
                const SX = new Float32Array(NE).fill(-1e6), SY = new Float32Array(NE).fill(-1e6);
                for (let ey = 1; ey < EH - 1; ey++)
                    for (let ex = 1; ex < EW - 1; ex++) {
                        const i = ey * EW + ex, v = ES[i], L = v > 0;
                        if (L === (ES[i + 1] > 0) && L === (ES[i - 1] > 0) && L === (ES[i + EW] > 0) && L === (ES[i - EW] > 0))
                            continue;
                        const gxv = (ES[i + 1] - ES[i - 1]) * 0.5, gyv = (ES[i + EW] - ES[i - EW]) * 0.5, gm = Math.hypot(gxv, gyv);
                        if (gm < 1e-6) {
                            SX[i] = ex;
                            SY[i] = ey;
                            continue;
                        }
                        const d = Math.max(-1, Math.min(1, v / gm));
                        SX[i] = ex - gxv / gm * d;
                        SY[i] = ey - gyv / gm * d;
                    } // 种子落在亚像素的海岸点上
                const tryN = (i: number, j: number, ex: number, ey: number) => { if (SX[j] < -1e5)
                    return; const dx = ex - SX[j], dy = ey - SY[j], ox = ex - SX[i], oy = ey - SY[i]; if (dx * dx + dy * dy < ox * ox + oy * oy) {
                    SX[i] = SX[j];
                    SY[i] = SY[j];
                } };
                for (let ey = 0; ey < EH; ey++) {
                    for (let ex = 0; ex < EW; ex++) {
                        const i = ey * EW + ex;
                        if (ex > 0)
                            tryN(i, i - 1, ex, ey);
                        if (ey > 0) {
                            tryN(i, i - EW, ex, ey);
                            if (ex > 0)
                                tryN(i, i - EW - 1, ex, ey);
                            if (ex < EW - 1)
                                tryN(i, i - EW + 1, ex, ey);
                        }
                    }
                    for (let ex = EW - 2; ex >= 0; ex--)
                        tryN(ey * EW + ex, ey * EW + ex + 1, ex, ey);
                }
                for (let ey = EH - 1; ey >= 0; ey--) {
                    for (let ex = EW - 1; ex >= 0; ex--) {
                        const i = ey * EW + ex;
                        if (ex < EW - 1)
                            tryN(i, i + 1, ex, ey);
                        if (ey < EH - 1) {
                            tryN(i, i + EW, ex, ey);
                            if (ex < EW - 1)
                                tryN(i, i + EW + 1, ex, ey);
                            if (ex > 0)
                                tryN(i, i + EW - 1, ex, ey);
                        }
                    }
                    for (let ex = 1; ex < EW; ex++)
                        tryN(ey * EW + ex, ey * EW + ex - 1, ex, ey);
                }
                const LW = [4.2 * dprK, 9.4 * dprK, 15.6 * dprK], LA = [0.78, 0.58, 0.38], hw = 0.5 * dprK, SH = 13 * dprK, BAND = 5 * dprK;
                for (let py = 0; py < hRen; py++) {
                    const gy = gyA[py];
                    if (gy < 0 || gy >= HRen)
                        continue;
                    for (let px = 0; px < w; px++) {
                        const o = py * w + px;
                        if (aux.lakes !== false && (lb[o] > 0.5 || physicalLakes?.[o] && cs[o] <= 0))
                            continue;
                        const i = (py + M) * EW + px + M;
                        if (SX[i] < -1e5)
                            continue;
                        const D = Math.hypot(px + M - SX[i], py + M - SY[i]), oo = o * 4;
                        if (cs[o] <= 0) { // 海：近岸泛白 + 水线
                            if (D < SH) {
                                const t = 1 - D / SH, a = 0.62 * Math.sqrt(t);
                                outRen[oo] += (CSHORE[0] - outRen[oo]) * a;
                                outRen[oo + 1] += (CSHORE[1] - outRen[oo + 1]) * a;
                                outRen[oo + 2] += (CSHORE[2] - outRen[oo + 2]) * a;
                            }
                            for (let k = 0; k < 3; k++) {
                                const ch = Math.min(1, hw + 0.5 - Math.abs(D - LW[k] - 1.1 * dprK));
                                if (ch > 0) {
                                    const a = ch * LA[k] * 0.55;
                                    outRen[oo] += (CLIFT[0] - outRen[oo]) * a;
                                    outRen[oo + 1] += (CLIFT[1] - outRen[oo + 1]) * a;
                                    outRen[oo + 2] += (CLIFT[2] - outRen[oo + 2]) * a;
                                }
                                const cov = Math.min(1, hw + 0.5 - Math.abs(D - LW[k]));
                                if (cov > 0) {
                                    const a = cov * LA[k];
                                    outRen[oo] += (CWAVE[0] - outRen[oo]) * a;
                                    outRen[oo + 1] += (CWAVE[1] - outRen[oo + 1]) * a;
                                    outRen[oo + 2] += (CWAVE[2] - outRen[oo + 2]) * a;
                                }
                            }
                        }
                        else if (D < BAND) {
                            const t = 1 - D / BAND, a = 0.12 * t * t;
                            outRen[oo] += (150 - outRen[oo]) * a;
                            outRen[oo + 1] += (132 - outRen[oo + 1]) * a;
                            outRen[oo + 2] += (104 - outRen[oo + 2]) * a; // 岸上：沿岸一线略深
                            const cov = Math.min(1, 0.55 * dprK + 0.5 - Math.abs(D - 1.75 * dprK));
                            if (cov > 0) {
                                const a2 = cov * 0.7;
                                outRen[oo] += (CLIFT[0] - outRen[oo]) * a2;
                                outRen[oo + 1] += (CLIFT[1] - outRen[oo + 1]) * a2;
                                outRen[oo + 2] += (CLIFT[2] - outRen[oo + 2]) * a2;
                            }
                        } // 压印高光：岸线内侧一道浅线，像墨线压进纸里
                    }
                }
            }
            // 1c) 人文叠图的界线：相邻像素政区不同处描一道细棕墨线；界线内侧几像素里颜料略积（水彩边），像手绘地图集的政区
            if (HLRen) {
                const R = Math.max(2, Math.round(3 * dprK)), D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
                for (let py = 1; py < hRen - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, L0 = HLRen[o];
                        if (L0 === -9 || !(cs[o] > 0))
                            continue;
                        const oo = o * 4;
                        const nb = (j: number) => { const L = HLRen[j]; return L !== -9 && L !== L0; };
                        if (nb(o + 1) || nb(o - 1) || nb(o + w) || nb(o - w)) {
                            const a = 0.55 * humA + 0.15;
                            outRen[oo] += (78 - outRen[oo]) * a;
                            outRen[oo + 1] += (56 - outRen[oo + 1]) * a;
                            outRen[oo + 2] += (38 - outRen[oo + 2]) * a;
                            continue;
                        }
                        let pool = 0;
                        for (const [dx, dy] of D8) {
                            const x2 = px + dx * R, y2 = py + dy * R;
                            if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= hRen)
                                continue;
                            if (nb(y2 * w + x2)) {
                                pool = 1;
                                break;
                            }
                        }
                        if (pool) {
                            const k = 1 - 0.1 * humA;
                            outRen[oo] *= k;
                            outRen[oo + 1] *= k * 0.99;
                            outRen[oo + 2] *= k * 0.97;
                        }
                    }
            }
            // 1d) 国家/省份/治理图：清亮精致紧致包边（微提纯色度、极轻收亮），绝不发灰或晕染做旧
            if (polLabelBuf) {
                const w2 = w * 2;
                for (let py = 1; py < hRen - 1; py++) {
                    const row = py * w;
                    for (let px = 1; px < w - 1; px++) {
                        const o = row + px, L0 = polLabelBuf[o];
                        if (L0 < 0 || !(cs[o] > 0)) continue;
                        const oo = o * 4;
                        if (polLabelBuf[o - 1] !== L0 || polLabelBuf[o + 1] !== L0 || polLabelBuf[o - w] !== L0 || polLabelBuf[o + w] !== L0) {
                            const r0 = outRen[oo], g0 = outRen[oo + 1], b0 = outRen[oo + 2];
                            const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
                            outRen[oo] = Math.max(0, Math.min(255, (lum + (r0 - lum) * 1.20) * 0.95));
                            outRen[oo + 1] = Math.max(0, Math.min(255, (lum + (g0 - lum) * 1.20) * 0.95));
                            outRen[oo + 2] = Math.max(0, Math.min(255, (lum + (b0 - lum) * 1.20) * 0.95));
                        } else if (px >= 2 && px < w - 2 && py >= 2 && py < hRen - 2 && (polLabelBuf[o - 2] !== L0 || polLabelBuf[o + 2] !== L0 || polLabelBuf[o - w2] !== L0 || polLabelBuf[o + w2] !== L0)) {
                            const r0 = outRen[oo], g0 = outRen[oo + 1], b0 = outRen[oo + 2];
                            const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
                            outRen[oo] = Math.max(0, Math.min(255, (lum + (r0 - lum) * 1.08) * 0.98));
                            outRen[oo + 1] = Math.max(0, Math.min(255, (lum + (g0 - lum) * 1.08) * 0.98));
                            outRen[oo + 2] = Math.max(0, Math.min(255, (lum + (b0 - lum) * 1.08) * 0.98));
                        }
                    }
                }
            }
            // 2) 抗锯齿海岸线与湖岸线：按到等值线的像素距离着色
            const CWID = compo ? 0.85 + 0.55 * dprK : 1.1 * LINEK, LWID = compo ? 1 : LINEK, CAA = compo ? 0.92 : COASTA, CCOL = compo ? CCOAST : COASTC, LEC2 = compo ? CCOAST : LEC, LEA2 = compo ? 0.55 : LEA;
            if (aux.coast !== false)
                for (let py = 1; py < hRen - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px, oo = o * 4, e = cs[o];
                        const gxv = (cs[o + 1] - cs[o - 1]) * 0.5, gyv = (cs[o + w] - cs[o - w]) * 0.5, gm = Math.sqrt(gxv * gxv + gyv * gyv);
                        const cross = (e > 0) !== (cs[o + 1] > 0) || (e > 0) !== (cs[o - 1] > 0) || (e > 0) !== (cs[o + w] > 0) || (e > 0) !== (cs[o - w] > 0) || (e > 0) !== (cs[o + w + 1] > 0) || (e > 0) !== (cs[o - w - 1] > 0);
                        if (cross && gm > 1e-6) {
                            const d = Math.abs(e) / gm;
                            if (d < CWID) {
                                const a = CAA * Math.min(1, (CWID - d) / 1.1);
                                outRen[oo] += (CCOL[0] - outRen[oo]) * a;
                                outRen[oo + 1] += (CCOL[1] - outRen[oo + 1]) * a;
                                outRen[oo + 2] += (CCOL[2] - outRen[oo + 2]) * a;
                            }
                        }
                        if (aux.lakes !== false && e > 0) {
                            const l = lb[o] - 0.5, lgx = (lb[o + 1] - lb[o - 1]) * 0.5, lgy = (lb[o + w] - lb[o - w]) * 0.5, lg = Math.sqrt(lgx * lgx + lgy * lgy);
                            // 湖岸线描黑：只在真正跨过湖岸的像素上画（与海岸线同法），免得湖面高度的平台（湖面值贴近 0.5）被描出一道道直线、方框
                            const lcross = (l > 0) !== (lb[o + 1] > 0.5) || (l > 0) !== (lb[o - 1] > 0.5) || (l > 0) !== (lb[o + w] > 0.5) || (l > 0) !== (lb[o - w] > 0.5) || (l > 0) !== (lb[o + w + 1] > 0.5) || (l > 0) !== (lb[o - w - 1] > 0.5);
                            if (lg > 1e-6 && lcross) {
                                const d = Math.abs(l) / lg;
                                if (d < LWID) {
                                    const a = LEA2 * Math.min(1, LWID - d);
                                    outRen[oo] += (LEC2[0] - outRen[oo]) * a;
                                    outRen[oo + 1] += (LEC2[1] - outRen[oo + 1]) * a;
                                    outRen[oo + 2] += (LEC2[2] - outRen[oo + 2]) * a;
                                }
                            }
                        }
                    }
            // 3) 陆地等高线：直接在设色所用的同一张连续地表（er，已与海岸线对齐、海岸线即 0 m 线）上逐像素描出，
            //    因而等高线与色带、晕渲、海岸线处处一致：沿海岸绕行、在半岛与海湾处自然折返，不会在岸边断开。
            if (aux.coast !== false && !aux.gray && !ST.political && !compo && CTA > 0) {
                const lv0 = WRen / (s * 1400) < 2.5, aR = lv0 ? 0.2 : 0.3, aI = lv0 ? 0.32 : 0.46, CC = ST.contour ? hexRen(ST.contour) : [118, 105, 79], NL = CLV.length;
                for (let py = 1; py < hRen - 1; py++)
                    for (let px = 1; px < w - 1; px++) {
                        const o = py * w + px;
                        if (!(cs[o] > 0))
                            continue;
                        if (aux.lakes !== false && lb[o] > 0.5)
                            continue;
                        const E = er[o];
                        if (E < CLV[0] * 0.3)
                            continue;
                        const egx = (er[o + 1] - er[o - 1]) * 0.5, egy = (er[o + w] - er[o - w]) * 0.5, gm = Math.sqrt(egx * egx + egy * egy);
                        if (gm < 1e-4)
                            continue;
                        let k = 0;
                        while (k < NL && CLV[k] <= E)
                            k++; // CLV[k-1] ≤ E < CLV[k]
                        let best = Infinity, bk = -1;
                        if (k > 0) {
                            const d = (E - CLV[k - 1]) / gm;
                            if (d < best) {
                                best = d;
                                bk = k - 1;
                            }
                        }
                        if (k < NL) {
                            const d = (CLV[k] - E) / gm;
                            if (d < best) {
                                best = d;
                                bk = k;
                            }
                        }
                        if (bk < 0)
                            continue;
                        const idx = (bk + 1) % CONTOUR_MAJOR === 0;
                        const hw = idx ? 0.7 : 0.42, cov = Math.min(1, hw + 0.5 - best);
                        if (cov <= 0)
                            continue;
                        const a = cov * (idx ? aI : aR) * CTA, oo = o * 4;
                        outRen[oo] += (CC[0] - outRen[oo]) * a;
                        outRen[oo + 1] += (CC[1] - outRen[oo + 1]) * a;
                        outRen[oo + 2] += (CC[2] - outRen[oo + 2]) * a;
                    }
            }
            if (!pad) {
                if (surfaceRen)
                    (outRen as any).surfaceMask = surfaceRen;
                // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
                return outRen;
            }
            const crop: any = new Uint8ClampedArray(req.w * req.h * 4), mask = surfaceRen ? new Uint8ClampedArray(req.w * req.h * 4) : null;
            for (let y = 0; y < req.h; y++) {
                const from = ((y + pad) * w + pad) * 4, to = from + req.w * 4, at = y * req.w * 4;
                crop.set(outRen.subarray(from, to), at);
                if (mask && surfaceRen)
                    mask.set(surfaceRen.subarray(from, to), at);
            }
            if (mask)
                crop.surfaceMask = mask;
            // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
            return crop;
