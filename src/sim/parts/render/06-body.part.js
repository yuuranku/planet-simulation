        // 双线性采样：行不变量（y0/ty/r0/r1）按行预计算一次，逐像素只算经向插值
        // 人口专题：有人居住的格（陆地、非冰盖、密度 > 0）为 1；水面格沿用岸上邻格（湖岸、海岸由逐像素的水陆判断决定，不会在岸边留出一格一格的空白）
        let POP_OCC = null, POP_DEN = null;
        const popPrep = () => {
            if (POP_OCC)
                return;
            const N = vW * vH, A = new Float32Array(N), D = new Float32Array(N), S = Cv.populationDensitySmoothed;
            for (let i = 0; i < N; i++)
                if (S[i] > 0) {
                    A[i] = 1;
                    D[i] = S[i];
                }
            for (let it = 0; it < 2; it++) {
                const A2 = Float32Array.from(A), D2 = Float32Array.from(D);
                for (let i = 0; i < N; i++) {
                    if (Cv.land[i] || A[i] > 0)
                        continue;
                    const y = (i / vW) | 0, x = i - y * vW;
                    let n = 0, sa = 0, sd = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= vH)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            const j = yy * vW + (x + dx + vW) % vW;
                            if (A[j] > 0) {
                                n++;
                                sa += A[j];
                                sd += D[j];
                            }
                        }
                    }
                    if (n) {
                        A2[i] = sa / n;
                        D2[i] = sd / n;
                    }
                }
                A.set(A2);
                D.set(D2);
            }
            for (let i = 0; i < N; i++)
                D[i] *= A[i];
            POP_OCC = A;
            POP_DEN = D;
        };
        function samplePopulation(gx, row, out) {
            popPrep();
            const occupation = bilinR(POP_OCC, gx, row, vW);
            out[0] = occupation > 0 ? bilinR(POP_DEN, gx, row, vW) / occupation : 0;
            out[1] = occupation;
            return out;
        }
        const rowP = (gy, gw, gh) => sampleRow(gy, H, gw, gh);
        const bilinR = (A, gx, rp, gw) => sampleGrid(A, gx, W, rp, gw);
        const plateAt = (i, o) => { const k = P.plate[i]; if (k < 0 || !P.plates.length) {
            o[0] = 216;
            o[1] = 221;
            o[2] = 217;
            return;
        } o[0] = pal.plate[k * 3]; o[1] = pal.plate[k * 3 + 1]; o[2] = pal.plate[k * 3 + 2]; };
        const snowAt = (i, o) => { o[0] = SNOW_AMT[Cl.snow[i]] || 0; o[1] = o[2] = 0; };
        let FORF = null;
        const forestField = () => {
            if (FORF)
                return FORF;
            const N = W * H, A = new Float32Array(N), FB = { 2: 1, 4: 1, 5: 1, 10: 1, 11: 1 };
            for (let i = 0; i < N; i++)
                if (elev[i] > 0 && FB[Cl.biome[i]])
                    A[i] = Math.max(0, Math.min(1, (Cl.veg[i] / 255 - 0.3) / 0.3));
            let B = A;
            for (let it = 0; it < 2; it++) {
                const T = new Float32Array(N), O = new Float32Array(N);
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let v = 0;
                        for (let d = -1; d <= 1; d++)
                            v += B[y * W + ((x + d) % W + W) % W];
                        T[y * W + x] = v / 3;
                    }
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let v = 0;
                        for (let d = -1; d <= 1; d++)
                            v += T[Math.min(H - 1, Math.max(0, y + d)) * W + x];
                        O[y * W + x] = v / 3;
                    }
                B = O;
            }
            return (FORF = B);
        };
        const lakeMasks = {};
        // 海色用平滑后的水深：陆架浅色带渐变展开，不再沿格子走出锯齿
        const depthSoft = (() => {
            const depth = seaDepthSampler((x, y) => elev[y * W + x], W, H), field = new Float32Array(W * H);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++)
                    field[y * W + x] = depth(x, y);
            return field;
        })();
        // 海面测绘十字标：按世界像素坐标分格（随地图平移、跨瓦片连续），每格至多一个，大小与浓淡随机；近岸淡出，只落在外海
        // 外海用更平滑的水深：只在陆架之外与原水深混合，消掉外海一块块的斑驳，近岸细节保持不动
        let depthOpenC = null;
        const depthOpen = () => depthOpenC || (depthOpenC = blurOpenDepth(depthSoft, W, H));
        // 岸边柔光：陆地掩膜做三遍盒式模糊（≈ 高斯，东西向首尾相接），半径随网格等比，任何分辨率下光晕宽度一致
        let glowC = null;
        const glowField = () => {
            if (glowC)
                return glowC;
            const R = Math.max(2, Math.round(W / 1088 * 5)), a = new Float32Array(W * H), b = new Float32Array(W * H), n = 2 * R + 1;
            for (let i = 0; i < W * H; i++)
                a[i] = elev[i] > 0 ? 1 : 0;
            for (let pass = 0; pass < 3; pass++) {
                for (let y = 0; y < H; y++) {
                    const r = y * W;
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += a[r + ((k % W) + W) % W];
                    for (let x = 0; x < W; x++) {
                        b[r + x] = acc / n;
                        acc += a[r + (x + R + 1) % W] - a[r + ((x - R) % W + W) % W];
                    }
                }
                for (let x = 0; x < W; x++) {
                    let acc = 0;
                    for (let k = -R; k <= R; k++)
                        acc += b[Math.min(H - 1, Math.max(0, k)) * W + x];
                    for (let y = 0; y < H; y++) {
                        a[y * W + x] = acc / n;
                        acc += b[Math.min(H - 1, y + R + 1) * W + x] - b[Math.max(0, y - R) * W + x];
                    }
                }
            }
            return (glowC = a);
        };
        function crossAt(X, Y, depth) {
            if (!(depth < -150))
                return 0;
            const C = 30, cx = Math.floor(X / C), cy = Math.floor(Y / C);
            let h = Math.imul(cx, 0x27d4eb2d) ^ Math.imul(cy + 7919, 0x165667b1);
            h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
            h ^= h >>> 13;
            h = Math.imul(h, 0xc2b2ae35);
            h ^= h >>> 16;
            h >>>= 0;
            if ((h & 255) > 105)
                return 0;
            const sz = (h >>> 8) & 15, arm = sz < 9 ? 2 : sz < 14 ? 3 : 5;
            const ox = 6 + ((h >>> 12) % (C - 12)), oy = 6 + ((h >>> 20) % (C - 12)), dx = X - cx * C - ox, dy = Y - cy * C - oy;
            if (!((dy === 0 && dx >= -arm && dx <= arm) || (dx === 0 && dy >= -arm && dy <= arm)))
                return 0;
            const fade = Math.min(1, (-depth - 150) / 700), base = 0.55 + ((h >>> 26) & 7) / 7 * 0.4;
            return base * fade * (arm === 5 ? 1 : 0.9);
        }
        function stylePost(ST, r, g, b, land, X, Y) {
            const p = ST.post;
            if (!p)
                return;
            if (p === 'paper') {
                const n = n2(X * 0.9, Y * 0.9) * 0.5 + n2(X * 0.13, Y * 0.13) * 0.5, L = (r + g + b) / 3;
                r = r * 0.6 + (L * 1.05 + 18) * 0.4;
                g = g * 0.6 + (L * 0.95 + 8) * 0.4;
                b = b * 0.6 + (L * 0.75) * 0.4;
                const k = 1 + n * 0.05;
                acc[0] = r * k;
                acc[1] = g * k;
                acc[2] = b * k;
                return true;
            }
            if (p === 'ink') {
                const L = 0.3 * r + 0.59 * g + 0.11 * b, n = n2(X * 0.6, Y * 0.6) * 0.03;
                const v = L * (1 + n);
                acc[0] = v * 1.01 + 2;
                acc[1] = v;
                acc[2] = v * 0.96;
                return true;
            }
            if (p === 'blueprint') {
                const L = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
                acc[0] = 18 + 70 * L;
                acc[1] = 52 + 110 * L;
                acc[2] = 98 + 140 * L;
                return true;
            }
            if (p === 'night') {
                acc[0] = r * 0.45 + 8;
                acc[1] = g * 0.45 + 14;
                acc[2] = b * 0.5 + 24;
                return true;
            }
            return false;
        }
        const LAKE_VIEW = Hy.lakeView || Hy.lakeSoft; // 显示用湖面（湖岸闭运算后的形状）
        // 缩小时隐藏小湖：湖格压到 0.3；湖岸补进的显示格（非湖格却显示为水）只在旁边还有可见湖格时保留
        function visibleLake(i, minimum, lake, size, view) {
            if (lake[i])
                return size?.[i] < minimum ? .3 : view[i];
            if (view[i] < .5)
                return view[i];
            const x = i % W, y = Math.floor(i / W);
            for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const k = yy * W + (x + dx + W) % W;
                    if (lake[k] && !(size?.[k] < minimum))
                        return view[i];
                }
            return .3;
        }
        function hideLakes(minimum) {
            return Float32Array.from(LAKE_VIEW, (_, i) => visibleLake(i, minimum, Hy.lake, Hy.lakeSize, LAKE_VIEW));
        }
        // 低地细节（新规则）：旧做法按“高出水面 / (2.2×振幅)”线性压低细节，海边、湖边 0–35 m 的低地几乎没有起伏，
        // 等高线只能平行于岸线绕成一圈圈光滑的斜边（岸线什么形状，近岸等高线就什么形状）。改为按比例起伏：h·exp(0.8·d/E0)——
        // 永不越过水面、岸线处仍归零，低地也有与高处同样丰富的细节；高出 E0 后平滑过渡回加性起伏。
        function lowDetail(h, d, E0) {
            if (h <= 0)
                return h;
            const mul = h * Math.exp(Math.max(-2, Math.min(2, 0.8 * d / E0)));
            if (h <= E0)
                return mul;
            const add = h + d;
            if (h >= 2 * E0)
                return add;
            const u = (h - E0) / E0, t = u * u * (3 - 2 * u);
            return mul + (add - mul) * t;
        }
        // 1.4.6 显示湖岸：相对湖面高度场（与海岸同一套连续地表），湖岸 = 湖面高度的等高线
        const terrainChannels = faithful ? null : G.Hydro.riverTerrain(Hy);
        const valleys = faithful ? null : valleyKit(P, marineElev, (gx, gy) => baseElevAt(gx, gy), terrainChannels);
        const LREL = Hy.lakeRel || null, LLV = Hy.lakeLv || null, LNR = Hy.lakeNear || null, lakeRels = {};
        G.Noise.setLakeNear(LREL, LNR);
        // 填平洼地遮罩：推演填平的成块平地（海边 0–2.5 m 的洼地、湖边填到湖面或溢口高度的平台）及其外一圈。
        // 这些平地四周是山，按格网画出来边缘笔直、成方框；显示时让边缘随扭曲场轻度弯曲。离河道一格内不弯，河线始终落在自己的河谷里
        if (!faithful) {
            const FM = new Float32Array(W * H), lake = Hy.lake;
            for (let y = 1; y < H - 1; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x, z = elevD[i];
                    if (!(z > 0) || lake?.[i])
                        continue;
                    let seed = z <= 2.5;
                    if (!seed && z > elev[i] + 0.5) {
                        const l = y * W + (x ? x - 1 : W - 1), r = y * W + (x + 1 === W ? 0 : x + 1);
                        for (const j of [l, r, i - W, i + W])
                            if (Math.abs(elevD[j] - z) < 0.01 && !lake?.[j]) {
                                seed = true;
                                break;
                            }
                    }
                    if (!seed)
                        continue;
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++)
                            FM[(y + dy) * W + ((x + dx) % W + W) % W] = 1;
                }
            const RV = terrainChannels.rivers;
            if (RV && RV.pts && RV.offs) {
                const { pts, offs } = RV, nR = offs.length - 1;
                for (let r = 0; r < nR; r++)
                    for (let k = offs[r]; k < offs[r + 1]; k++) {
                        const kx = Math.floor(pts[k * 7]), ky = Math.floor(pts[k * 7 + 1]);
                        for (let dy = -1; dy <= 1; dy++) {
                            const yy = ky + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -1; dx <= 1; dx++)
                                FM[yy * W + (((kx + dx) % W) + W) % W] = 0;
                        }
                    }
            }
            G.Noise.setFlatMask(marineElev, FM);
        }
        function hideRel(m) { const A = Float32Array.from(LREL), L = Hy.lake, S = Hy.lakeSize; G.Noise.setLakeNear(A, LNR); for (let i = 0; i < A.length; i++)
            if (L[i] && S[i] < m)
                A[i] = 300; if (authoredLakes)
            G.Hydro.bindLakeGeometry(A); return A; }
        // 湖深场：湖内到湖岸的距离（格），约 3 格饱和、按湖面积封顶，再平滑——大湖湖心最深，小湖只到浅色；只有带湖深色带的风格才算
        let lakeDepthMap;
        const lakeDFget = () => lakeDepthMap || (lakeDepthMap = lakeDepth(Hy.lake, Hy.lakeSize, W, H));
        function patchLakeDepth(target, lakes, sizes, left, top, width, height) {
            // Lake colour saturates at a distance of three cells. One more ring is used to smooth it.
            top = Math.max(0, top);
            width = Math.min(W, width);
            height = Math.min(height, H - top);
            if (width <= 0 || height <= 0)
                return;
            const x0 = left - 5, y0 = Math.max(0, top - 5), cw = Math.min(W, width + 10), ch = Math.min(H, top + height + 5) - y0;
            const lake = new Uint8Array(cw * ch), size = sizes && new Uint16Array(cw * ch);
            for (let j = 0; j < ch; j++)
                for (let i = 0; i < cw; i++) {
                    const k = (y0 + j) * W + ((x0 + i) % W + W) % W;
                    lake[j * cw + i] = lakes[k];
                    if (size)
                        size[j * cw + i] = sizes[k];
                }
            const depth = lakeDepth(lake, size, cw, ch);
            for (let j = 0; j < height; j++)
                for (let i = 0; i < width; i++) {
                    target[(top + j) * W + ((left + i) % W + W) % W] = depth[(top + j - y0) * cw + (i + 5) % cw];
                }
        }
        const drawnSampler = (raw, wet, outline) => G.Noise.drawnShoreSampler(W, H, (x, y) => { const i = y * W + x; return outline?.[i] && wet[i] ? -1 : raw[i]; }, (x, y) => wet[y * W + x]);
        const baseDrawnShore = liftedBeds || P.outlineLakes && Hy.lakeRel ? drawnSampler(elev, Hy.lake, P.outlineLakes) : null;
        const lakeOut = [100, 0, 0, 1, 0]; // 末项为 1 时使用手绘水陆格心重建的连续岸坡。 [湖岸值（≤0 为湖面，量级同 coastSurface）, 该点湖面高度, 是否在湖边, 湖边收口的淡出权重（离湖 2–4 格由 1 渐变到 0）]
        function lakePlane(LR, xi, xj, r0, r1, tx, ty) {
            const a = LR[r0 + xi] * (1 - tx) + LR[r0 + xj] * tx;
            const b = LR[r1 + xi] * (1 - tx) + LR[r1 + xj] * tx;
            return 100 * Math.tanh((a * (1 - ty) + b * ty) / 25);
        }
        function lakeAt(LR, gx, gy, full, near = LNR, level = LLV, raw = authoredLakes ? elev : null, wet = Hy.lake, shore = baseDrawnShore, outline = P.outlineLakes) {
            lakeOut[0] = 100;
            lakeOut[1] = 0;
            lakeOut[2] = 0;
            lakeOut[3] = 0;
            lakeOut[4] = 0;
            if (!LR)
                return lakeOut;
            const sy = Math.min(H - 1.001, Math.max(0, gy - 0.5)), yi = sy | 0, ty = sy - yi, r0 = yi * W, r1 = Math.min(H - 1, yi + 1) * W;
            let sx = gx - 0.5;
            sx = ((sx % W) + W) % W;
            const xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1;
            const na = near[r0 + xi], nb = near[r0 + xj], nc = near[r1 + xi], nd = near[r1 + xj];
            if (na > 4 && nb > 4 && nc > 4 && nd > 4) { // 离湖 4 格以外：湖岸收口（作用约 2.2 格）早已为零；湖面场取双线性（连续，不在此处描出假湖岸线）
                lakeOut[0] = lakePlane(LR, xi, xj, r0, r1, tx, ty);
                return lakeOut;
            }
            const dn = (Math.min(na, 6) * (1 - tx) + Math.min(nb, 6) * tx) * (1 - ty) + (Math.min(nc, 6) * (1 - tx) + Math.min(nd, 6) * tx) * ty;
            lakeOut[3] = Math.max(0, Math.min(1, (4 - dn) / 2));
            lakeOut[1] = (level[r0 + xi] * (1 - tx) + level[r0 + xj] * tx) * (1 - ty) + (level[r1 + xi] * (1 - tx) + level[r1 + xj] * tx) * ty;
            if (raw && shore) {
                const a = r0 + xi, b = r0 + xj, c = r1 + xi, d = r1 + xj;
                const za = outline?.[a] && wet[a] ? -1 : raw[a], zb = outline?.[b] && wet[b] ? -1 : raw[b], zc = outline?.[c] && wet[c] ? -1 : raw[c], zd = outline?.[d] && wet[d] ? -1 : raw[d];
                const signed = za <= 0 && wet[a] || zb <= 0 && wet[b] || zc <= 0 && wet[c] || zd <= 0 && wet[d];
                const dry = !wet[a] && !wet[b] && !wet[c] && !wet[d] && Math.min(raw[a], raw[b], raw[c], raw[d]) > 0;
                if (dry || signed && drawnLakeAt(za, zb, zc, zd, wet[a], wet[b], wet[c], wet[d], tx, ty)) {
                    const distance = shore(xi, yi, tx, ty);
                    if (!dry || shore.nearLake) {
                        lakeOut[0] = 100 * distance;
                        lakeOut[2] = 1;
                        lakeOut[4] = 1;
                        return lakeOut;
                    }
                }
                if (signed && !(za > 0 && wet[a] || zb > 0 && wet[b] || zc > 0 && wet[c] || zd > 0 && wet[d])) {
                    return lakeOut; // The local wet corners belong predominantly to the adjoining sea.
                }
            }
            lakeOut[0] = pinLake(full ? G.Noise.coastSurface(LR, W, H, gx, gy, true) : lakePlane(LR, xi, xj, r0, r1, tx, ty), gx, gy, near);
            lakeOut[2] = 1;
            return lakeOut;
        }
        // 湖畔城市：城址按推演湖岸选定，显示湖岸弯曲后可能盖过城址——城址周围约 0.35 格保留为陆地（湖岸在城下鼓出一个小岬）
        const PIN_R = 0.35, pins = new Map(), pinKey = (x, y) => y * 65536 + x;
        if (LREL && Cv.cities)
            for (const c of Cv.cities) {
                const cx = Math.floor(c.x), cy = Math.floor(c.y);
                if (cy < 0 || cy >= H)
                    continue;
                const i = cy * W + ((cx % W) + W) % W;
                if (LNR[i] > 3)
                    continue;
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const k = pinKey(((cx + dx) % W + W) % W, cy + dy);
                        (pins.get(k) || pins.set(k, []).get(k)).push(c.x, c.y);
                    }
            }
        function pinLake(v, gx, gy, near) {
            if (!pins.size)
                return v;
            const L = pins.get(pinKey(((Math.floor(gx) % W) + W) % W, Math.floor(gy)));
            if (!L)
                return v;
            for (let k = 0; k < L.length; k += 2) {
                if (near[Math.floor(L[k + 1]) * W + ((Math.floor(L[k]) % W) + W) % W] > 3)
                    continue;
                let dx = gx - L[k];
                dx -= Math.round(dx / W) * W;
                const d2 = (dx * dx + (gy - L[k + 1]) * (gy - L[k + 1])) / (PIN_R * PIN_R);
                if (d2 < 1 && v < 28) {
                    const w = (1 - d2) * (1 - d2);
                    v += (28 - v) * w;
                }
            }
            return v;
        } // 平滑抬到岸上，边缘连续
        const oceanCell = (gx, gy, physical = elev, lakes = Hy.lake) => { const yy = Math.min(H - 1, Math.max(0, Math.floor(gy))), xx = ((Math.floor(gx) % W) + W) % W, f = yy * W + xx; return physical[f] <= 0 && !lakes[f]; };
        const inputLakeAt = (field, gx, gy) => field && G.Noise.terrainSurface(field, W, H, gx, gy) > 0;
        // 某一点的显示地表（与 render 细节模式同一套：三次插值、海岸收口、湖岸收口；不含缩放细节起伏）
        // 湖边托底的权重：高出“湖面 − 8 m”起平滑升到 1（湖面 − 0.5 m 处满托）。旧做法以湖面 − 0.5 m 为硬阈值——
        // 湖口流出的河谷正好在湖面上下，阈值线又沿填平平台的格网走，两侧差出数米，画成笔直的短线与方框
        const LAKE_BAND = 8;
        function lakeLiftW(e, Lp) { const u = (e - (Lp - LAKE_BAND)) / (LAKE_BAND - 0.5); return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); }
        // 湖港附近沿用城图的连续湖面。按格索引，只在港区采样，远岸保留世界地形的细节。
        const lakePorts = new Map();
        const cellY = Math.PI * world.cfg.radius / H;
        function setLakePorts(cities) {
            lakePorts.clear();
            for (const c of cities) {
                if (c.type !== 'lake-port' || !(c.pop > 0)) continue;
                const cellX = 2*Math.PI*world.cfg.radius/W * Math.max(.05, Math.sin(Math.PI*c.y/H));
                const port = {x:c.x, y:c.y, cellX};
                for(let j=Math.floor(c.y-30/cellY); j<=c.y+30/cellY; j++)
                    for(let i=Math.floor(c.x-30/cellX); i<=c.x+30/cellX; i++) {
                        const k=j*W+(i%W+W)%W;
                        if(!lakePorts.has(k)) lakePorts.set(k,[]);
                        lakePorts.get(k).push(port);
                    }
            }
        }
        function portBank(gx,gy,level) {
            const ports=lakePorts.get(Math.floor(gy)*W+(Math.floor(gx)%W+W)%W);
            if(!ports)return level;
            let distance2=900;
            for(const p of ports) {
                const dx=gx-p.x;
                distance2=Math.min(distance2,((dx-Math.round(dx/W)*W)*p.cellX)**2+((gy-p.y)*cellY)**2);
            }
            if(distance2>=900)return level;
            const bank=(.45-G.Noise.surface(LAKE_VIEW,W,H,gx,gy))*200;
            const t=Math.max(0,(Math.sqrt(distance2)-12)/18);
            return bank+(level-bank)*t*t*(3-2*t);
        }
        function baseElevAt(gx, gy) {
            const wq = G.Noise.elevPos(marineElev, W, H, gx, gy);
            let e = wq ? G.Noise.surfaceRaw(elevD, W, H, wq[0], wq[1]) : G.Noise.surfaceRaw(elevD, W, H, gx, gy), cv = G.Noise.coastSurface(marineElev, W, H, gx, gy, true);
            let lkv = 100, Lp = 0, nearLk = false, lkw = 0, signedShore = false;
            if (LREL && !(inputLakes && inputLakeAt(inputLakes, gx, gy))) {
                const q = lakeAt(LREL, gx, gy, true);
                lkv = q[0];
                Lp = q[1];
                nearLk = q[2] === 1;
                lkw = q[3];
                signedShore = q[4] === 1;
                if (nearLk && lkv <= 0 && cv <= 0 && (q[4] || !oceanCell(gx, gy)))
                    cv = 0.5;
            }
            e = G.Noise.coastElev(e, cv, marineElev, W, H, gx, gy);
            const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - lkw) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
            if (signedShore && cv > 0)
                e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
            else {
                if (aboveL)
                    e = Lp + G.Noise.coastLimit(e - Lp, lkv, LREL, W, H, gx, gy);
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
            }
            return e;
        }
        let firstFrameTerrain;
        function render(req, edit) {
            return G.Noise.withCoastContext(coastCtx, () => renderBody(req, edit));
        }
