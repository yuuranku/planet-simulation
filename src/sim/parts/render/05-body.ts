        const { P: PRen, Cl: ClRen, K: KRen, Hy: HyRen, Cv } = world;
        const plateSourceRen = world._soloGeoOverlay?.P || PRen;
        // 分条绘制期间保持同一张稀疏矿晕，切换图层即释放上一张。
        let geoPaintKey = '', geoPaint: ReturnType<typeof geoPainterRen> | null = null;
        const popPosition = (value: number) => {
            if (!(value > 0))
                return 0;
            if (Cv.stats.populationDensityUniform)
                return 2.5;
            const cuts = Cv.stats.populationDensityBreaks;
            let c = 0;
            while (c < cuts.length && (c === 0 ? value > cuts[c] : value >= cuts[c]))
                c++;
            const lo = c ? cuts[c - 1] : 0, hi = c < cuts.length ? cuts[c] : Cv.stats.populationDensityHigh;
            return c + (hi > lo ? (lo > 0 ? Math.max(0, Math.min(1, Math.log(value / lo) / Math.log(hi / lo))) : Math.max(0, Math.min(1, (value - lo) / (hi - lo)))) : 0.5); // 档内按对数插值：密度是等比变化的
        };
        const WRen = PRen.W, HRen = PRen.H, cWRen = PRen.cW, cHRen = PRen.cH, vW = Cv.W, vH = Cv.H;
        const elevRen = PRen.elev, elevDRen = HyRen.dispElev || PRen.elev; // elevD：与水系对齐的显示地表（湖面齐平、洼地填平、湖口开谷），只用于设色、晕渲与等高线
        const faithful = !!(PRen.terrainImport && !PRen.terrainImport.editor); // 上传图纸：逐像素忠实；编辑器地形：按程序世界渲染
        const surveyedRen = !!PRen.surveyedShore;
        const authoredLakes = surveyedRen || !!(PRen.editedLakes || PRen.terrainImport?.editor);
        // Negative authored lake samples encode depth below their local water surface.
        // Only the marine field may be tested against sea level to draw the ocean.
        const liftedBeds = authoredLakes && HyRen.lakeLv && HyRen.lake.some((wet: number, i: number) => wet && elevRen[i] <= 0);
        const marineElev = liftedBeds ? Float32Array.from(elevRen, (z: number, i: number) => z <= 0 && HyRen.lake[i] ? Math.max(.5, HyRen.lakeLv[i]) : z) : elevRen;
        const inputLakesRen = authoredLakes && HyRen.lakeRel ? null : PRen.editedLakes || PRen.terrainImport?.lakes;
        if (faithful) {
            G.TerrainImport.bind(PRen);
            for (const field of [elevDRen, marineElev, HyRen.lakeSoft, HyRen.lakeView])
                G.Noise.bindTerrain(field, PRen.terrainImport);
            if (surveyedRen) G.Noise.bindSurveyedShore(marineElev, PRen.surveyedShore);
        }
        const n2Ren = G.Noise.simplex2(world.cfg.seed + 4242), j2 = G.Noise.simplex2(world.cfg.seed + 4343);
        const wrappedReliefNoise = G.Noise.reliefSampler(WRen,n2Ren,j2);
        const KC = Uint8Array.from(G.Climate.KOPPEN.flatMap((k: any) => hexRen(k[2])));
        const BC = Uint8Array.from(G.Climate.BIOMES.flatMap((b: any) => hexRen(b[1])));
        const SC = Uint8Array.from(G.Soil.TYPES.flatMap((t: any) => hexRen(t[2])));
        const provCountry = Int16Array.from(Cv.provinces.map((p: any) => p.country));
        const pal: any = {
            ...humanPalette(Cv, provCountry),
            species: Uint8Array.from(Cv.speciesLibraries.flatMap((s: any) => s.color)),
            plate: catPalette(plateSourceRen.plates.length, 0.4, 0.78, 6),
            basin: catPalette(HyRen.basinCount + 1, 0.45, 0.76, 7),
            dejure: Uint8Array.from((Cv.dejureTitles || []).flatMap((t: any) => t.rgb)) // 法理头衔：配色与历史时间线同一套
        };
        pal.basin.set([236, 232, 222], 0);
        // 行政制度：每个国家按制度类着色（行政制 / 封建制 / 游牧制……），同一制度的相邻国家靠国界区分
        pal.system = new Uint8Array(Math.max(1, Cv.countries.length) * 3);
        // 一种制度一种颜色（参考 CK3 政体地图），同制度的国家连成一片；附庸保留本国制度色、略浅
        if (G.AdminSys) {
            const A = G.AdminSys, top = (i: number) => { let x = i; for (let g = 0; g < 8; g++) {
                const l = Cv.countries[x].liege;
                if (l === undefined || l < 0 || l === x || !Cv.countries[l])
                    break;
                x = l;
            } return x; };
            Cv.countries.forEach((k: any) => { k.sys = A.mapClass(k); });
            Cv.countries.forEach((k: any, i: number) => { const t = top(i), cl = k.sys, c = A.COL[cl], w = t !== i ? 0.5 : 0.36; for (let j = 0; j < 3; j++)
                pal.system[i * 3 + j] = Math.round(c[j] * (1 - w) + 255 * w); });
        }
        const cellKmRen = 2 * Math.PI * world.cfg.radius / WRen;
        G.Noise.setCoastScale(cellKmRen);
        // 地形 v2 的海岸（新世界）；旧存档为 v1；编辑器与上传图纸的海岸是作者画定的，不加扭曲。
        // Worker 里可能同时有多个渲染器（地形预览），每次出图前重设一次
        const coastV = world.cfg.earthReference || world.cfg.terrainInput ? 1 : world.cfg.terrainV;
        G.Noise.setCoastVersion(coastV);
        // 陆地等高线层（与 worker 中 23 层 hypsometry 相同：档界按平方递增，低地加密）
        const CLV = contourLevels(PRen.maxE || 6000);
        const CPAPER = hexRen(COMPO.paper), CBIO = COMPO.bio.map(hexRen), CHYP: any = COMPO.hyp.map(([e, c]) => [e, c && hexRen(c as any)]), CLAKE = hexRen(COMPO.lake), CCOAST = hexRen(COMPO.coast), CWAVE = hexRen(COMPO.wave), CSHORE = hexRen(COMPO.shore), CLIFT = hexRen(COMPO.lift);
        const TRIBAL = hexRen('#efe6d2'), WILD = hexRen('#f3efe6'), LAKE = hexRen('#a7d3ea'), COAST = hexRen('#3d5a73'), SEAFLAT = hexRen('#b9dcec'), LANDFLAT = hexRen('#e9e4d2');
        // 分类数据的颜色：四邻格按双线性权重混合 → 自然渐变（不出现方块）
        const SNOW_AMT = [0, 0.34, 0.86, 0.22, 0.8];
        const civCol = (topic: string, vi: number, out: any) => {
            let id = -1, arr: any = null;
            if (topic === 'country' || topic === 'govern' || topic === 'heritage' || topic === 'poi') {
                id = Cv.country[vi];
                arr = pal.country;
            }
            else if (topic === 'system') {
                id = Cv.country[vi];
                arr = pal.system;
            }
            else if (topic === 'province') {
                id = Cv.province[vi];
                arr = pal.province;
            }
            else if (topic === 'culture') {
                id = Cv.culture[vi];
                arr = pal.culture;
            }
            else if (topic === 'species') {
                id = Cv.species[vi];
                arr = pal.species;
            }
            else if (topic === 'language') {
                id = Cv.language[vi];
                arr = pal.language;
            }
            else if (topic === 'religion') {
                id = Cv.religion[vi];
                arr = pal.religion;
            }
            if (id >= 0 && (topic === 'culture' || topic === 'language') && (topic === 'culture' ? Cv.civInf : Cv.langInf)) { // 与实际治理同样的晕染：核心浓、外围淡
                const g = (topic === 'culture' ? Cv.civInf : Cv.langInf)[vi] / 255;
                out[0] = 246 + (arr[id * 3] - 246) * g;
                out[1] = 241 + (arr[id * 3 + 1] - 241) * g;
                out[2] = 230 + (arr[id * 3 + 2] - 230) * g;
                return;
            }
            if (id >= 0) {
                out[0] = arr[id * 3];
                out[1] = arr[id * 3 + 1];
                out[2] = arr[id * 3 + 2];
                if (topic === 'govern') {
                    const g = Cv.gov[vi] / 255;
                    out[0] = 246 + (out[0] - 246) * g;
                    out[1] = 241 + (out[1] - 241) * g;
                    out[2] = 230 + (out[2] - 230) * g;
                }
                return;
            }
            const c = Cv.nominal[vi] >= 0 || Cv.country[vi] >= 0 ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        const tmpC = [0, 0, 0], acc = [0, 0, 0];
        // 国家 / 实际治理 / 省份：使用全分辨率细化疆界（与矢量国界、省界完全一致）
        const FULL: any = { country: 1, govern: 1, province: 1, heritage: 1, poi: 1, atlas: 1, system: 1, dejure: 1 };
        // 法理疆域：全分辨率区块编号图上的最高法理头衔；有国家而无法理头衔的土地画浅灰褐，无主之地沿用部族 / 荒野底色
        const DJ_NONE = hexRen('#e4ddcf');
        const dejureCol = (f: number, out: any, A?: any) => {
            const t = (A || Cv.dejureF)[f];
            if (t >= 0) {
                out[0] = pal.dejure[t * 3];
                out[1] = pal.dejure[t * 3 + 1];
                out[2] = pal.dejure[t * 3 + 2];
                return;
            }
            const k = Cv.countryF ? Cv.countryF[f] : -1, c = k >= 0 ? DJ_NONE : k === -1 ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        // 地图上附庸国色已在 pal.country 中由顶层宗主同色系派生，不画斜纹
        const fullCol = (topic: string, f: number, out: number[]) => {
            const y = (f / WRen) | 0, x = f - y * WRen, vi = Math.min(vH - 1, y >> 1) * vW + Math.min(vW - 1, x >> 1);
            // 标签取政区标签场（与显示用湖岸一致）：显示为陆地的湖岸格也有国家，显示为湖面的格不画国界
            const m = POL ? POL.MF[f] : null, k = m === null ? Cv.countryF[f] : m >= 2000000 ? m - 2000000 : m >= 1000000 ? provCountry[m - 1000000] : m < -1 ? -2 : m;
            if (k >= 0) {
                let arr = topic === 'atlas' ? pal.atlas : topic === 'system' ? pal.system : pal.country, id = k;
                if (topic === 'province') {
                    const p = m === null ? Cv.provinceF[f] : m >= 1000000 && m < 2000000 ? m - 1000000 : -1;
                    if (p >= 0) {
                        arr = pal.province;
                        id = p;
                    }
                    else if (world.authoredGeography) {
                        out[0] = WILD[0];
                        out[1] = WILD[1];
                        out[2] = WILD[2];
                        return;
                    }
                }
                if (topic === 'dejure' && world.authoredGeography) {
                    out[0] = DJ_NONE[0];
                    out[1] = DJ_NONE[1];
                    out[2] = DJ_NONE[2];
                    return;
                }
                out[0] = arr[id * 3];
                out[1] = arr[id * 3 + 1];
                out[2] = arr[id * 3 + 2];
                if (topic === 'govern') {
                    const g = G.HistoryAdministration.presentValue(world, f, vi, false) / 255;
                    out[0] = 246 + (out[0] - 246) * g;
                    out[1] = 241 + (out[1] - 241) * g;
                    out[2] = 230 + (out[2] - 230) * g;
                }
                if (topic === 'heritage' || topic === 'poi') {
                    out[0] = 244 + (out[0] - 244) * 0.22;
                    out[1] = 238 + (out[1] - 238) * 0.22;
                    out[2] = 226 + (out[2] - 226) * 0.22;
                } // 遗迹地图：淡化的国家疆域作底
                return;
            }
            const c = (m === null ? k !== -4 && Cv.nominal[vi] >= 0 : m === -1) ? TRIBAL : WILD;
            out[0] = c[0];
            out[1] = c[1];
            out[2] = c[2];
        };
        // 疆界松散的国家（apply.js 标出 gradKm）：与历史时间线一样由都城向外渐淡、与相邻的部族之地相互晕开，不画硬边。
        // 软层在半分辨率网格上：松散国家的格记“预乘透明度的颜色”，无主陆地记透明（参与平均、使边缘淡出），疆界清晰的国家与水面不参与；
        // 两遍方框模糊后逐像素双线性取样，叠在部族底色上
        const GRADK = Cv.countries.map((k: any) => k.gradKm > 0 ? k.gradKm : 0), anyGrad = GRADK.some((v: number) => v > 0);
        let SOFT: any = null;
        function softLayer() {
            if (SOFT || !anyGrad)
                return SOFT;
            const N0 = vW * vH, Rk = (Cv.hist && Cv.hist.R) || world.cfg.radius || 6371;
            const L = [new Float32Array(N0), new Float32Array(N0), new Float32Array(N0), new Float32Array(N0), new Float32Array(N0)]; // R·a, G·a, B·a, a, 覆盖
            const unit = (i: number) => { const y = (i / vW) | 0, x = i - y * vW, lon = (x + 0.5) / vW * 2 * Math.PI, lat = (0.5 - (y + 0.5) / vH) * Math.PI; return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]; };
            const capU = Cv.countries.map((k: any, i: number) => GRADK[i] ? unit(k.gradCell >= 0 ? k.gradCell : 0) : null);
            for (let i = 0; i < N0; i++) {
                if (!Cv.land[i] || Cv.ice[i])
                    continue;
                const k = Cv.country[i];
                if (k >= 0 && !GRADK[k])
                    continue; // 疆界清晰的国家：不参与
                L[4][i] = 1;
                if (k < 0)
                    continue;
                const u = unit(i), c = capU[k], dx = u[0] - c[0], dy = u[1] - c[1], dz = u[2] - c[2], km = Math.sqrt(dx * dx + dy * dy + dz * dz) * Rk;
                const t = Math.max(0.3, Math.min(1, 1.25 - km / GRADK[k])); // 与时间线同式：都城一带最浓，远处淡到三成
                L[0][i] = pal.country[k * 3] * t;
                L[1][i] = pal.country[k * 3 + 1] * t;
                L[2][i] = pal.country[k * 3 + 2] * t;
                L[3][i] = t;
            }
            const T = new Float32Array(N0), Rb = 2;
            const pass = (A: any) => {
                for (let y = 0; y < vH; y++) {
                    const row = y * vW;
                    let v = 0;
                    for (let k = -Rb; k <= Rb; k++)
                        v += A[row + ((k % vW) + vW) % vW];
                    for (let x = 0; x < vW; x++) {
                        T[row + x] = v;
                        v += A[row + (x + Rb + 1) % vW] - A[row + ((x - Rb) % vW + vW) % vW];
                    }
                }
                for (let x = 0; x < vW; x++) {
                    let v = 0;
                    for (let k = 0; k <= Rb && k < vH; k++)
                        v += T[k * vW + x];
                    for (let y = 0; y < vH; y++) {
                        A[y * vW + x] = v;
                        const a = y - Rb, b = y + Rb + 1;
                        if (b < vH)
                            v += T[b * vW + x];
                        if (a >= 0)
                            v -= T[a * vW + x];
                    }
                }
            };
            for (const A of L)
                for (let it = 0; it < 2; it++)
                    pass(A);
            SOFT = L;
            return SOFT;
        }
        // 软层取样：返回透明度（0 表示不覆盖），颜色写入 softC
        const softC = [0, 0, 0];
        function softAt(gx: number, rp: any) {
            const L = SOFT, cov = bilinR(L[4], gx, rp, vW);
            if (!(cov > 1e-4))
                return 0;
            const a = bilinR(L[3], gx, rp, vW);
            if (!(a > 1e-4))
                return 0;
            softC[0] = bilinR(L[0], gx, rp, vW) / a;
            softC[1] = bilinR(L[1], gx, rp, vW) / a;
            softC[2] = bilinR(L[2], gx, rp, vW) / a;
            return Math.min(1, a / cov);
        }
        // 文明 / 语言影响：核心浓、边缘淡，交界处两侧颜色相互渗透（与实际治理同样的渐变表达）
        function gradient(name: string, arr: any, gw: number, gh: number) {
            const id = name === 'culture' ? Cv.culture : Cv.language, N0 = gw * gh;
            // 到异族（或无主地）边界的距离 → 影响强度
            const dd = new Float32Array(N0).fill(1e9), qq = new Int32Array(N0);
            let h = 0, t = 0;
            for (let i = 0; i < N0; i++) {
                if (id[i] < 0)
                    continue;
                const y = (i / gw) | 0, x = i - y * gw;
                const ns = [y > 0 ? i - gw : -1, y + 1 < gh ? i + gw : -1, y * gw + (x + 1) % gw, y * gw + (x - 1 + gw) % gw];
                if (ns.some(j => j >= 0 && Cv.land[j] && id[j] !== id[i])) {
                    dd[i] = 0;
                    qq[t++] = i;
                }
            }
            while (h < t) {
                const i = qq[h++], y = (i / gw) | 0, x = i - y * gw;
                for (const j of [y > 0 ? i - gw : -1, y + 1 < gh ? i + gw : -1, y * gw + (x + 1) % gw, y * gw + (x - 1 + gw) % gw])
                    if (j >= 0 && id[j] === id[i] && dd[j] > dd[i] + 1) {
                        dd[j] = dd[i] + 1;
                        qq[t++] = j;
                    }
            }
            // 颜色渗透：只在陆地上做两次可分离盒滤波（半径 5 半格）
            let A = Float32Array.from(arr), Wt = new Float32Array(N0);
            for (let i = 0; i < N0; i++)
                Wt[i] = id[i] >= 0 ? 1 : 0;
            for (let i = 0; i < N0; i++) {
                A[i * 3] *= Wt[i];
                A[i * 3 + 1] *= Wt[i];
                A[i * 3 + 2] *= Wt[i];
            }
            const R = 5;
            const pass = (S: any, ch: number, horiz: boolean) => {
                const O = new Float32Array(S.length);
                if (horiz)
                    for (let y = 0; y < gh; y++) {
                        for (let c = 0; c < ch; c++) {
                            let acc2 = 0;
                            for (let k = -R; k <= R; k++)
                                acc2 += S[(y * gw + ((k % gw) + gw) % gw) * ch + c];
                            for (let x = 0; x < gw; x++) {
                                O[(y * gw + x) * ch + c] = acc2;
                                acc2 += S[(y * gw + (x + R + 1) % gw) * ch + c] - S[(y * gw + ((x - R) % gw + gw) % gw) * ch + c];
                            }
                        }
                    }
                else
                    for (let x = 0; x < gw; x++)
                        for (let c = 0; c < ch; c++) {
                            for (let y = 0; y < gh; y++) {
                                let acc2 = 0;
                                for (let k = -R; k <= R; k++) {
                                    const yy = Math.min(gh - 1, Math.max(0, y + k));
                                    acc2 += S[(yy * gw + x) * ch + c];
                                }
                                O[(y * gw + x) * ch + c] = acc2;
                            }
                        }
                return O;
            };
            for (let it = 0; it < 2; it++) {
                A = pass(pass(A, 3, true), 3, false);
                Wt = pass(pass(Wt, 1, true), 1, false);
            }
            for (let i = 0; i < N0; i++) {
                if (id[i] < 0 || !Wt[i])
                    continue;
                const d = dd[i], core = Math.min(1, d / 9), mixB = 0.75 * (1 - Math.min(1, d / 5)); // 交界 5 格内渗透邻族颜色
                const br = A[i * 3] / Wt[i], bg = A[i * 3 + 1] / Wt[i], bb = A[i * 3 + 2] / Wt[i];
                let r = arr[i * 3] + (br - arr[i * 3]) * mixB, g = arr[i * 3 + 1] + (bg - arr[i * 3 + 1]) * mixB, b = arr[i * 3 + 2] + (bb - arr[i * 3 + 2]) * mixB;
                const fade = 0.42 * (1 - core); // 影响由核心向外减弱
                arr[i * 3] = r + (244 - r) * fade;
                arr[i * 3 + 1] = g + (240 - g) * fade;
                arr[i * 3 + 2] = b + (230 - b) * fade;
            }
        }
        // 预计算每格颜色表（RGB），渲染时只做无闭包的双线性混合
        const tables = new Map();
        function table(name: string) {
            if (tables.has(name))
                return tables.get(name);
            let gw: number, gh: number, fn: any;
            if (name === 'compoBio') {
                gw = WRen;
                gh = HRen;
                fn = (i: number, o: any) => { const k = ClRen.biome[i], c = k === 255 || !CBIO[k] ? CPAPER : CBIO[k]; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; };
            }
            else if (name === 'plates') {
                gw = cWRen;
                gh = cHRen;
                fn = plateAt;
            }
            else if (name === 'dejure' && Cv.dejureF) {
                gw = WRen;
                gh = HRen;
                fn = dejureCol;
            }
            else if (name === 'dejureRoot' && Cv.dejureRootF) {
                gw = WRen;
                gh = HRen;
                fn = (f: number, o: any) => dejureCol(f, o, Cv.dejureRootF);
            }
            else if (FULL[name] && Cv.countryF) {
                gw = WRen;
                gh = HRen;
                political();
                fn = (f: number, o: any) => fullCol(name, f, o);
            }
            else {
                gw = vW;
                gh = vH;
                fn = (i: number, o: any) => civCol(name, i, o);
            }
            const arr = new Uint8Array(gw * gh * 3);
            for (let i = 0; i < gw * gh; i++) {
                fn(i, tmpC);
                arr[i * 3] = tmpC[0];
                arr[i * 3 + 1] = tmpC[1];
                arr[i * 3 + 2] = tmpC[2];
            }
            if (name === 'compoBio') { // 群系水彩：在陆地上模糊约 2.5 格，交界处颜色晕开，不留硬边
                const N0 = gw * gh, Wt = new Float32Array(N0), A = new Float32Array(N0 * 3);
                for (let i = 0; i < N0; i++)
                    if (ClRen.biome[i] !== 255 && elevRen[i] > 0) {
                        Wt[i] = 1;
                        A[i * 3] = arr[i * 3];
                        A[i * 3 + 1] = arr[i * 3 + 1];
                        A[i * 3 + 2] = arr[i * 3 + 2];
                    }
                const R = 2, T = new Float32Array(N0 * 3), T1 = new Float32Array(N0);
                const pass = (S3: any, S1: any) => {
                    for (let y = 0; y < gh; y++)
                        for (let x = 0; x < gw; x++) {
                            let r = 0, g2 = 0, b2 = 0, w2 = 0;
                            for (let k = -R; k <= R; k++) {
                                const j = y * gw + ((x + k) % gw + gw) % gw;
                                r += S3[j * 3];
                                g2 += S3[j * 3 + 1];
                                b2 += S3[j * 3 + 2];
                                w2 += S1[j];
                            }
                            const i = y * gw + x;
                            T[i * 3] = r;
                            T[i * 3 + 1] = g2;
                            T[i * 3 + 2] = b2;
                            T1[i] = w2;
                        }
                    for (let y = 0; y < gh; y++)
                        for (let x = 0; x < gw; x++) {
                            let r = 0, g2 = 0, b2 = 0, w2 = 0;
                            for (let k = -R; k <= R; k++) {
                                const j = Math.min(gh - 1, Math.max(0, y + k)) * gw + x;
                                r += T[j * 3];
                                g2 += T[j * 3 + 1];
                                b2 += T[j * 3 + 2];
                                w2 += T1[j];
                            }
                            const i = y * gw + x;
                            S3[i * 3] = r;
                            S3[i * 3 + 1] = g2;
                            S3[i * 3 + 2] = b2;
                            S1[i] = w2;
                        }
                };
                pass(A, Wt);
                pass(A, Wt);
                for (let i = 0; i < N0; i++)
                    if (Wt[i] > 1e-3) {
                        arr[i * 3] = A[i * 3] / Wt[i];
                        arr[i * 3 + 1] = A[i * 3 + 1] / Wt[i];
                        arr[i * 3 + 2] = A[i * 3 + 2] / Wt[i];
                    }
            }
            const t: any = { arr, gw, gh };
            if (name === 'dejure' && Cv.dejureF && gw === WRen)
                t.lab = Cv.dejureF; // 法理：按头衔取清晰边缘
            else if (name === 'dejureRoot' && Cv.dejureRootF && gw === WRen)
                t.lab = Cv.dejureRootF;
            else if (FULL[name] && Cv.countryF && gw === WRen) { // 标签：省份图按省，其余按国；无国家的陆地区分名义宣称与荒野
                const M = political().MF, toLab = name === 'province' ? ((m: any) => m) : topicOf;
                t.lab = name === 'province' ? M : Int32Array.from(M, topicOf);
                t.map = toLab;
            }
            tables.set(name, t);
            return t;
        }
        // 政区标签（全分辨率）：1000000+省 / 2000000+无省的国家 / -1 名义宣称的无主地 / -3 荒野 / -4 冰盖 / -2 水
        const topicOf = (m: number) => m >= 2000000 ? m - 2000000 : m >= 1000000 ? provCountry[m - 1000000] : m;
        // 政区界线：所有陆地标签之间的界线只算一次（edges.js，与历史时间线同一套算法），国界、省界、边疆线与政区填色都取自这里
        let POL: any = null;
        function political() {
            if (POL || !Cv.countryF)
                return POL;
            const M = new Int32Array(WRen * HRen), LV = HyRen.lakeView || HyRen.lakeSoft, NEED = -9;
            // 湖岸以显示用湖面（闭运算、平滑后的形状）为准：显示为湖面的格不属任何国家（国界不会伸进湖里），
            // 显示为陆地、而逐格湖泊掩膜算作湖面的格，取最近的陆上政区（湖湾尽头不会留下未填色的空白）
            const dispLake = (f: number) => LV && HyRen.lake[f] ? LV[f] > 0.5 : !!(LV && LV[f] > 0.5 && PRen.elev[f] > 0);
            for (let f = 0; f < WRen * HRen; f++) {
                const k = Cv.countryF[f];
                if (k === -2) {
                    M[f] = HyRen.lake[f] && PRen.elev[f] > 0 && LV && !(LV[f] > 0.5) ? NEED : -2;
                    continue;
                }
                if (k !== -4 && dispLake(f)) {
                    M[f] = -2;
                    continue;
                }
                if (k >= 0) {
                    const p = Cv.provinceF[f];
                    M[f] = p >= 0 ? 1000000 + p : 2000000 + k;
                }
                else if (k === -4)
                    M[f] = -4;
                else {
                    const vi = Math.min(vH - 1, ((f / WRen) | 0) >> 1) * vW + Math.min(vW - 1, (f % WRen) >> 1);
                    M[f] = Cv.nominal[vi] >= 0 ? -1 : -3;
                }
            }
            {
                const qq: any[] = [], nb4 = (f: number, fn: any) => { const y = (f / WRen) | 0, x = f - y * WRen; if (y > 0)
                    fn(f - WRen); if (y < HRen - 1)
                    fn(f + WRen); fn(y * WRen + (x + 1) % WRen); fn(y * WRen + (x - 1 + WRen) % WRen); };
                const ok = (m: number) => m !== -2 && m !== -4 && m !== NEED;
                for (let f = 0; f < WRen * HRen; f++)
                    if (M[f] === NEED) {
                        let lab = NEED;
                        nb4(f, (j: number) => { if (lab === NEED && ok(M[j]))
                            lab = M[j]; });
                        if (lab !== NEED)
                            qq.push(f, lab);
                    }
                for (let i = 0; i < qq.length; i += 2) {
                    const f = qq[i];
                    if (M[f] !== NEED)
                        continue;
                    M[f] = qq[i + 1];
                    nb4(f, (j: number) => { if (M[j] === NEED)
                        qq.push(j, M[f]); });
                }
                for (let f = 0; f < WRen * HRen; f++)
                    if (M[f] === NEED)
                        M[f] = -3;
            }
            // 填色用的标签：湖面格也带上最近的陆上政区（低缩放时小湖隐去、显示为陆地，也不会露出空白）；界线仍用 M
            const MF = Int32Array.from(M);
            {
                const qq: any[] = [];
                for (let f = 0; f < WRen * HRen; f++)
                    if (MF[f] === -2 && HyRen.lake[f]) {
                        const y = (f / WRen) | 0, x = f - y * WRen;
                        for (const j of [y > 0 ? f - WRen : -1, y < HRen - 1 ? f + WRen : -1, y * WRen + (x + 1) % WRen, y * WRen + (x - 1 + WRen) % WRen])
                            if (j >= 0 && MF[j] !== -2 && MF[j] !== -4) {
                                qq.push(f, MF[j]);
                                break;
                            }
                    }
                for (let i = 0; i < qq.length; i += 2) {
                    const f = qq[i];
                    if (MF[f] !== -2)
                        continue;
                    MF[f] = qq[i + 1];
                    const y = (f / WRen) | 0, x = f - y * WRen;
                    for (const j of [y > 0 ? f - WRen : -1, y < HRen - 1 ? f + WRen : -1, y * WRen + (x + 1) % WRen, y * WRen + (x - 1 + WRen) % WRen])
                        if (j >= 0 && MF[j] === -2 && HyRen.lake[j])
                            qq.push(j, MF[f]);
                }
            }
            const C = G.Edges.chains(M, WRen, HRen, (a: number, b: number) => a !== -2 && b !== -2);
            POL = { M, MF, C, I: G.Edges.index(C, WRen, HRen), topicOf };
            return POL;
        }
        // 积雪叠色：无 snowLine 的旧存档/简化桩沿用按行双线性回退；标准世界按逐像素连续高程与雪线渲染，消除粗格锯齿。
        const snowRows = new Float32Array(WRen * 2);
        const snowRow = { ty: 0, r0: 0, r1: WRen };
        let snowStart = -1;
        function snowAmount(gx: number, row: ReturnType<typeof sampleRow>) {
            if (snowStart !== row.r0) {
                snowStart = row.r0;
                for (let j = 0; j < snowRows.length; j++) {
                    const i = j < WRen ? row.r0 + j : row.r1 + j - WRen;
                    snowRows[j] = ClRen.snow[i] === 1 ? .08 + .14 * Math.max(0, Math.min(1, -ClRen.Tann[i]/12)) :
                        SNOW_AMT[ClRen.snow[i]] || 0;
                }
            }
            snowRow.ty = row.ty;
            return sampleGrid(snowRows, gx, WRen, snowRow, WRen);
        }
        interface SnowSmoothFields {
            perm: Float32Array;
            winter: Float32Array;
            seaIce: Float32Array;
        }
        let snowFieldsCache: SnowSmoothFields | null = null;
        function blurMaskedSnow(raw: Float32Array, mask: Uint8Array, outsideDefault: number): Float32Array {
            const N = WRen * HRen;
            const tmpV = new Float32Array(N);
            const tmpW = new Float32Array(N);
            const outV = new Float32Array(N);
            let src = raw;
            let dst = outV;
            // 仅对掩膜内部做 2 遍加权 3×3 盒式模糊；紧邻掩膜的外部 1 格顺带外推岸边值，避免海陆双线性边界被 0 拉低。
            for (let pass = 0; pass < 2; pass++) {
                for (let y = 0; y < HRen; y++) {
                    const row = y * WRen;
                    for (let x = 0; x < WRen; x++) {
                        const xl = x === 0 ? WRen - 1 : x - 1;
                        const xr = x + 1 === WRen ? 0 : x + 1;
                        const i0 = row + xl, i1 = row + x, i2 = row + xr;
                        const w0 = mask[i0], w1 = mask[i1], w2 = mask[i2];
                        tmpV[i1] = (w0 ? src[i0] : 0) + (w1 ? src[i1] : 0) + (w2 ? src[i2] : 0);
                        tmpW[i1] = w0 + w1 + w2;
                    }
                }
                for (let y = 0; y < HRen; y++) {
                    const yu = (y > 0 ? y - 1 : 0) * WRen;
                    const ym = y * WRen;
                    const yd = (y + 1 < HRen ? y + 1 : HRen - 1) * WRen;
                    for (let x = 0; x < WRen; x++) {
                        const sv = tmpV[yu + x] + tmpV[ym + x] + tmpV[yd + x];
                        const sw = tmpW[yu + x] + tmpW[ym + x] + tmpW[yd + x];
                        const idx = ym + x;
                        dst[idx] = sw > 0 ? sv / sw : (mask[idx] ? src[idx] : outsideDefault);
                    }
                }
                if (pass === 0) {
                    const next = new Float32Array(N);
                    src = dst;
                    dst = next;
                }
            }
            return dst;
        }
        function ensureSnowFields(): SnowSmoothFields {
            if (snowFieldsCache) return snowFieldsCache;
            const N = WRen * HRen;
            const landMask = new Uint8Array(N);
            const seaMask = new Uint8Array(N);
            const permRaw = new Float32Array(N);
            const winterRaw = new Float32Array(N);
            const seaRaw = new Float32Array(N);
            const snowArr = ClRen.snow;
            const snowLineArr = ClRen.snowLine;
            const pannArr = ClRen.Pann;
            const tannArr = ClRen.Tann;
            const lakeArr = HyRen.lake;
            for (let y = 0; y < HRen; y++) {
                const row = y * WRen;
                const yu = (y > 0 ? y - 1 : 0) * WRen;
                const yd = (y + 1 < HRen ? y + 1 : HRen - 1) * WRen;
                for (let x = 0; x < WRen; x++) {
                    const i = row + x;
                    const isLandCell = elevRen[i] > 0 && !lakeArr[i];
                    const code = snowArr[i];
                    if (isLandCell) {
                        landMask[i] = 1;
                        if (code === 2) {
                            permRaw[i] = 1;
                            // 仅在高纬/寒带与冬雪带接壤的常年雪格延续冬雪底值，防止低纬孤立雪山脚下渗出粗格白晕。
                            const xl = x === 0 ? WRen - 1 : x - 1;
                            const xr = x + 1 === WRen ? 0 : x + 1;
                            const nearWinter = snowArr[row + xl] === 1 || snowArr[row + xr] === 1 ||
                                snowArr[yu + x] === 1 || snowArr[yd + x] === 1;
                            if (nearWinter) {
                                winterRaw[i] = 0.08 + 0.14 * Math.max(0, Math.min(1, -tannArr[i] / 12));
                            }
                        } else {
                            if (snowLineArr && elevRen[i] > snowLineArr[i] + 30) {
                                // 海拔已超雪线但气候引擎因干旱/背风升华判无常年雪，不误涂白。
                                permRaw[i] = 0;
                            } else if (pannArr) {
                                const pu = Math.max(0, Math.min(1, (pannArr[i] - 18) / 57));
                                permRaw[i] = pu * pu * (3 - 2 * pu);
                            } else {
                                permRaw[i] = 1;
                            }
                            if (code === 1) {
                                winterRaw[i] = 0.08 + 0.14 * Math.max(0, Math.min(1, -tannArr[i] / 12));
                            }
                        }
                    } else if (!lakeArr[i]) {
                        seaMask[i] = 1;
                        seaRaw[i] = code === 4 ? 0.8 : code === 3 ? 0.22 : 0;
                    }
                }
            }
            snowFieldsCache = {
                perm: blurMaskedSnow(permRaw, landMask, 1),
                winter: blurMaskedSnow(winterRaw, landMask, 0),
                seaIce: blurMaskedSnow(seaRaw, seaMask, 0)
            };
            return snowFieldsCache;
        }
        function landSnowAmount(
            gx: number,
            gy: number,
            row: ReturnType<typeof sampleRow>,
            eBase: number,
            eFine: number,
            realSlope: number,
            seasonal: boolean,
            temp: number
        ): number {
            const snowLineArr = ClRen.snowLine;
            if (!snowLineArr || snowLineArr.length < WRen * HRen) {
                if (seasonal) {
                    const u = Math.max(0, Math.min(1, (-1 - temp) / 4));
                    return Math.max(sampleGrid(ClRen.snow, gx, WRen, row, WRen) >= 1.5 ? 0.86 : 0, 0.34 * u * u * (3 - 2 * u));
                }
                return snowAmount(gx, row);
            }
            const fields = ensureSnowFields();
            // 融合等高线同源连续高程与山影精细山脊/河谷起伏，使雪线严丝合缝贴合等高线与山体立体脉络。
            const eSnow = eBase + (eFine - eBase) * 0.62;
            const sl = sampleGrid(snowLineArr, gx, WRen, row, WRen);
            const halfBand = sl < 450 ? 220 : 165;
            let perennial = 0;
            if (eSnow > sl - halfBand - 115) {
                const perm = sampleGrid(fields.perm, gx, WRen, row, WRen);
                if (perm > 0.005) {
                    const jitter = wrappedReliefNoise(gx, gy + 37.3, 2, 36) * 1.4;
                    const steepShift = realSlope > 0.16 ? Math.min(130, (realSlope - 0.16) * 260) : 0;
                    const u = (eSnow - (sl + jitter + steepShift - halfBand)) / (2 * halfBand);
                    if (u > 0) {
                        const t = u >= 1 ? 1 : u * u * (3 - 2 * u);
                        perennial = 0.86 * t * perm;
                    }
                }
            }
            if (seasonal) {
                const localTemp = temp - 0.0065 * (eSnow - eBase);
                const u = Math.max(0, Math.min(1, (-0.6 - localTemp) / 4.2));
                const seasonSnow = 0.34 * u * u * (3 - 2 * u);
                return perennial > seasonSnow ? perennial : seasonSnow;
            }
            const winter = sampleGrid(fields.winter, gx, WRen, row, WRen);
            return perennial > winter ? perennial : winter;
        }
        function seaSnowAmount(
            gx: number,
            gy: number,
            row: ReturnType<typeof sampleRow>,
            seasonal: boolean,
            temp: number
        ): number {
            if (seasonal) {
                const u = Math.max(0, Math.min(1, (-1.5 - temp) / 3));
                return 0.4 * u * u * (3 - 2 * u);
            }
            if (!ClRen.snowLine || ClRen.snowLine.length < WRen * HRen) {
                return snowAmount(gx, row);
            }
            const base = sampleGrid(ensureSnowFields().seaIce, gx, WRen, row, WRen);
            if (base <= 0.015) return 0;
            if (base >= 0.785) return base;
            // 在海冰过渡边缘引入跨经线无缝微扰，打破粗格直线感。
            const edge = wrappedReliefNoise(gx, gy + 71.7, 2, 24) * 0.0042;
            const v = base + edge;
            return v <= 0 ? 0 : v >= 0.8 ? 0.8 : v;
        }
        // 双线性采样只读，直接复用气候层的逐格霜冻值。
        const frostField: Uint8Array = ClRen.frost;
        function bl3(t: any, gx: number, gy: number) {
            const gw = t.gw, gh = t.gh, A = t.arr;
            const fx = gx / WRen * gw - 0.5, fy = Math.min(gh - 1.001, Math.max(0, gy / HRen * gh - 0.5));
            const x0 = Math.floor(fx), y0 = fy | 0, tx = fx - x0, ty = fy - y0;
            const xa = ((x0 % gw) + gw) % gw, xb = xa + 1 === gw ? 0 : xa + 1, r0 = y0 * gw, r1 = (y0 + 1 < gh ? y0 + 1 : y0) * gw;
            const a = (r0 + xa) * 3, b = (r0 + xb) * 3, c = (r1 + xa) * 3, d = (r1 + xb) * 3;
            const w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
            acc[0] = A[a] * w0 + A[b] * w1 + A[c] * w2 + A[d] * w3;
            acc[1] = A[a + 1] * w0 + A[b + 1] * w1 + A[c + 1] * w2 + A[d + 1] * w3;
            acc[2] = A[a + 2] * w0 + A[b + 2] * w1 + A[c + 2] * w2 + A[d + 2] * w3;
            return acc;
        }
        // 国家 / 省份硬边填色：界线附近按最近一段政区界线（edges.js 的曲线）判断点在哪一侧——填色边界与矢量国界、省界是同一条线；
        // 查不到界线时（如只有海岸）退回 4×4 邻格按 B 样条权重取多数标签。同一标签内部（治理强度等）仍做平滑插值。
        const cIds = new Int32Array(16), cWt = new Float64Array(16), wx4 = new Float64Array(4), wy4 = new Float64Array(4);
        const bspW = (t: number, o4: any) => { const u = 1 - t; o4[0] = u * u * u / 6; o4[1] = (3 * t * t * t - 6 * t * t + 4) / 6; o4[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; o4[3] = t * t * t / 6; };
        let crispLab = -9; // 最近一次 crisp() 取到的标签（松散国家的软层要知道这一像素归谁）
        function crispRen(t: any, gx: number, gy: number) {
            if (surveyedRen) {
                const at = Math.floor(gy) * WRen + ((Math.floor(gx) % WRen + WRen) % WRen);
                if (elevRen[at] <= 0 || HyRen.lake[at]) {
                    const f = PRen.surveyedAnchor(gx,gy);
                    if (f >= 0) { crispLab=t.lab[f]; for(let j=0;j<3;j++) acc[j]=t.arr[3*f+j]; return acc; }
                }
            }
            const fx = gx - 0.5, fy = Math.min(HRen - 1.001, Math.max(0, gy - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), L = t.lab, A = t.arr;
            bspW(fx - x0, wx4);
            bspW(fy - y0, wy4);
            for (let j = 0; j < 4; j++) {
                const yy = Math.min(HRen - 1, Math.max(0, y0 - 1 + j));
                for (let k = 0; k < 4; k++) {
                    const n = j * 4 + k;
                    cIds[n] = yy * WRen + ((x0 - 1 + k) % WRen + WRen) % WRen;
                    cWt[n] = wy4[j] * wx4[k];
                }
            }
            // 快路径：16 格标签一致时跳过多数标签扫描（累加项与顺序和慢路径一致，结果相同）
            const l0 = L[cIds[0]];
            let uni = l0 !== -2;
            for (let n = 1; uni && n < 16; n++)
                if (L[cIds[n]] !== l0)
                    uni = false;
            let best: any, bw: any;
            if (uni) {
                best = l0;
                bw = 1;
            }
            else {
                best = -9;
                bw = -1;
                // 先看离这里最近的界线：点在线的哪一侧就取哪一侧的颜色（填色与界线是同一条曲线）
                const m = t.map && POL ? G.Edges.side(POL.I, gx, gy, 1) : undefined;
                if (m !== undefined) {
                    const lab = t.map ? t.map(m) : m;
                    for (let n = 0; n < 16; n++)
                        if (L[cIds[n]] === lab) {
                            best = lab;
                            bw = 1;
                            break;
                        }
                }
                if (best === -9)
                    for (let n = 0; n < 16; n++) {
                        const lab = L[cIds[n]];
                        if (lab === -2 || lab === best)
                            continue;
                        let sw = 0;
                        for (let m = 0; m < 16; m++)
                            if (L[cIds[m]] === lab)
                                sw += cWt[m];
                        if (sw > bw) {
                            bw = sw;
                            best = lab;
                        }
                    }
            }
            crispLab = best;
            if (best === -9) {
                acc[0] = WILD[0];
                acc[1] = WILD[1];
                acc[2] = WILD[2];
                return acc;
            }
            let sr = 0, sg = 0, sb = 0, sw = 0;
            for (let n = 0; n < 16; n++) {
                const f = cIds[n];
                if (L[f] !== best)
                    continue;
                const o = f * 3;
                sr += A[o] * cWt[n];
                sg += A[o + 1] * cWt[n];
                sb += A[o + 2] * cWt[n];
                sw += cWt[n];
            }
            if (!(sw > 0)) {
                // 格心正落在 B 样条零权重边格时该标签的权重全为 0：退回取该标签任意一格的颜色，避免 0/0 = NaN 写成黑噪点。
                for (let n = 0; n < 16; n++) {
                    const f = cIds[n];
                    if (L[f] === best) {
                        acc[0] = A[f * 3];
                        acc[1] = A[f * 3 + 1];
                        acc[2] = A[f * 3 + 2];
                        break;
                    }
                }
                return acc;
            }
            acc[0] = sr / sw;
            acc[1] = sg / sw;
            acc[2] = sb / sw;
            return acc;
        }
        // 在 (gx, gy) 处对“格 → 颜色”函数做双线性混合；gw/gh 为该数据网格尺寸
        function blend(gx: number, gy: number, gw: number, gh: number, colorAt: any) {
            const fx = gx / WRen * gw - 0.5, fy = Math.min(gh - 1.001, Math.max(0, gy / HRen * gh - 0.5));
            const x0 = Math.floor(fx), y0 = fy | 0, tx = fx - x0, ty = fy - y0;
            const xa = ((x0 % gw) + gw) % gw, xb = (xa + 1) % gw, ya = y0, yb = Math.min(gh - 1, y0 + 1);
            acc[0] = acc[1] = acc[2] = 0;
            colorAt(ya * gw + xa, tmpC);
            let w = (1 - tx) * (1 - ty);
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(ya * gw + xb, tmpC);
            w = tx * (1 - ty);
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(yb * gw + xa, tmpC);
            w = (1 - tx) * ty;
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            colorAt(yb * gw + xb, tmpC);
            w = tx * ty;
            acc[0] += tmpC[0] * w;
            acc[1] += tmpC[1] * w;
            acc[2] += tmpC[2] * w;
            return acc;
        }
