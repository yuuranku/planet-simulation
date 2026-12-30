    function bindPrecip(instance: any) {
        const exprecipKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exprecipKernel || !exprecipKernel.memory || ['precip_buffer','precip_prepare','precip_run'].some(n => typeof exprecipKernel[n] !== 'function')) { bindPrecipFallback(); return; }
        precipKernel = exprecipKernel;
        registerWasmTrapCl(exprecipKernel, () => { if (precipKernel === exprecipKernel) bindPrecipFallback(); });
    }
    function bindPrecipFallback() {
        precipKernel = null;
    }
    function precipFinal(pr: Float32Array, passing: Float32Array, weightsByCell: Float32Array, s: number, rain: ArrayLike<number>, background: ArrayLike<number>, isLand: ArrayLike<number>, coastLand: ArrayLike<number>, distLand: ArrayLike<number>, distOcean: ArrayLike<number>, eC: ArrayLike<number>, regionalLand: ArrayLike<number>, coastalAnomaly: ArrayLike<number>, seaBreeze: ArrayLike<number>, windSea: ArrayLike<number>, T: ArrayLike<number>, Pp: ArrayLike<number>, u: ArrayLike<number>, v: ArrayLike<number>, contin: ArrayLike<number>, fetchEastSea: ArrayLike<number>, fetchWestSea: ArrayLike<number>, fetchEquatorSea: ArrayLike<number>, fetchEastLee: ArrayLike<number>, fetchWestLee: ArrayLike<number>, influence: ArrayLike<ArrayLike<number>>, transient: { fields: ArrayLike<ArrayLike<number>>; dirs: ArrayLike<ArrayLike<number>> }, latArr: ArrayLike<number>, itczArr: ArrayLike<number>, itczBase: number, itczMix: ArrayLike<number>, normalBands: ArrayLike<ArrayLike<number>>, declSeason: number, tilt: number, cellKm: number, moisture: number, vapourGain: number, extraMoisture: number, hE: number, fE: number, cW: number, cH: number) {
        if (!precipKernel || !validGridCl(cW, cH))
            return false;
        const kernel = precipKernel;
        try {
            const { memory, precip_prepare, precip_buffer, precip_run } = kernel;
            const n = cW * cH;
            if (!precip_prepare(cW, cH))
                return false;
            // 旧 wasm 没有 51/52 槽位（返回 0）时立刻解绑并走 JS 兜底，避免先白拷贝 48 张表或往地址 0 写入。
            if (!(precip_buffer(51) >>> 0) || !(precip_buffer(52) >>> 0)) {
                bindPrecipFallback();
                return false;
            }
            const bands = new Float64Array(cH * 4), ridge = new Float64Array(n);
            const summerRow = new Float64Array(cH), winterRow = new Float64Array(cH), springRow = new Float64Array(cH), warmRow = new Float64Array(cH);
            // normal_adjust 专用的钳制行（与 JS 的 normalAdjustment 同口径）；warm/spring 原行仍供其余计算，未钳制。
            const normalWarmRow = new Float64Array(cH), normalSpringRow = new Float64Array(cH);
            const tiltRatio = Math.min(1.55, tilt / EARTH_TILT);
            for (let y = 0; y < cH; y++) {
                for (let k = 0; k < 4; k++)
                    bands[y * 4 + k] = normalBands[y][k];
                const hemisphere = Math.tanh(latArr[y] / 9);
                const warm = (declSeason / 23.44) * hemisphere;
                warmRow[y] = warm;
                summerRow[y] = Math.max(0, Math.min(1, warm));
                winterRow[y] = Math.max(0, Math.min(1, -warm));
                springRow[y] = (s === 0 ? 1 : s === 2 ? -1 : 0) * hemisphere * tilt / EARTH_TILT;
                normalWarmRow[y] = (s === 1 ? 1 : s === 3 ? -1 : 0) * hemisphere * tiltRatio;
                normalSpringRow[y] = (s === 0 ? 1 : s === 2 ? -1 : 0) * hemisphere * tiltRatio;
            }
            for (let i = 0; i < n; i++) {
                const j = coastLand[i];
                if (j >= 0 && j < n) {
                    const b = normalBands[(i / cW) | 0];
                    ridge[i] = Math.log1p((b[2] * fetchWestLee[j] + b[0] * fetchEastLee[j]) / 650);
                }
            }
            const dirs = new Float64Array(16);
            for (let d = 0; d < 8; d++) {
                dirs[2 * d] = transient.dirs[d][0];
                dirs[2 * d + 1] = transient.dirs[d][1];
            }
            const buf = () => memory.buffer;
            new Float32Array(buf(), (precip_buffer(3) >>> 0), n).set(rain);
            new Float32Array(buf(), (precip_buffer(4) >>> 0), n).set(background);
            new Float32Array(buf(), (precip_buffer(5) >>> 0), n).set(coastalAnomaly);
            new Float32Array(buf(), (precip_buffer(6) >>> 0), n).set(seaBreeze);
            new Float32Array(buf(), (precip_buffer(7) >>> 0), n).set(windSea);
            new Float32Array(buf(), (precip_buffer(8) >>> 0), n).set(T);
            new Float32Array(buf(), (precip_buffer(9) >>> 0), n).set(Pp);
            new Float32Array(buf(), (precip_buffer(10) >>> 0), n).set(u);
            new Float32Array(buf(), (precip_buffer(11) >>> 0), n).set(v);
            new Float32Array(buf(), (precip_buffer(12) >>> 0), n).set(contin);
            new Float32Array(buf(), (precip_buffer(13) >>> 0), n).set(distLand);
            new Float32Array(buf(), (precip_buffer(14) >>> 0), n).set(distOcean);
            new Float32Array(buf(), (precip_buffer(15) >>> 0), n).set(eC);
            new Float32Array(buf(), (precip_buffer(16) >>> 0), n).set(regionalLand);
            new Float32Array(buf(), (precip_buffer(17) >>> 0), n).set(fetchEastSea);
            new Float32Array(buf(), (precip_buffer(18) >>> 0), n).set(fetchWestSea);
            new Float32Array(buf(), (precip_buffer(19) >>> 0), n).set(fetchEquatorSea);
            new Float32Array(buf(), (precip_buffer(20) >>> 0), n).set(fetchEastLee);
            new Float32Array(buf(), (precip_buffer(21) >>> 0), n).set(fetchWestLee);
            for (let k = 0; k < 7; k++)
                new Float32Array(buf(), (precip_buffer(22 + k) >>> 0), n).set(influence[k]);
            for (let d = 0; d < 8; d++)
                new Float32Array(buf(), (precip_buffer(29 + d) >>> 0), n).set(transient.fields[d]);
            new Uint8Array(buf(), (precip_buffer(37) >>> 0), n).set(isLand);
            new Int32Array(buf(), (precip_buffer(38) >>> 0), n).set(coastLand);
            new Float32Array(buf(), (precip_buffer(39) >>> 0), cH).set(latArr);
            new Float32Array(buf(), (precip_buffer(40) >>> 0), cW).set(itczArr);
            new Float32Array(buf(), (precip_buffer(41) >>> 0), cH).set(itczMix);
            new Float64Array(buf(), (precip_buffer(42) >>> 0), cH * 4).set(bands);
            new Float64Array(buf(), (precip_buffer(43) >>> 0), n).set(ridge);
            new Float64Array(buf(), (precip_buffer(44) >>> 0), 32).set(RAIN_NORMAL);
            new Float64Array(buf(), (precip_buffer(45) >>> 0), 20).set(MOISTURE_PATH);
            new Float64Array(buf(), (precip_buffer(46) >>> 0), 16).set(dirs);
            new Float64Array(buf(), (precip_buffer(47) >>> 0), cH).set(summerRow);
            new Float64Array(buf(), (precip_buffer(48) >>> 0), cH).set(winterRow);
            new Float64Array(buf(), (precip_buffer(49) >>> 0), cH).set(springRow);
            new Float64Array(buf(), (precip_buffer(50) >>> 0), cH).set(warmRow);
            new Float64Array(buf(), (precip_buffer(51) >>> 0), cH).set(normalWarmRow);
            new Float64Array(buf(), (precip_buffer(52) >>> 0), cH).set(normalSpringRow);
            precip_run(hE, fE, cellKm, moisture, vapourGain, extraMoisture, itczBase);
            pr.set(new Float32Array(buf(), (precip_buffer(0) >>> 0), n));
            passing.set(new Float32Array(buf(), (precip_buffer(1) >>> 0), n));
            weightsByCell.set(new Float32Array(buf(), (precip_buffer(2) >>> 0), n));
            return true;
        } catch (e) {
            poisonWasmCl(kernel, () => { if (precipKernel === kernel) bindPrecipFallback(); });
            return false;
        }
    }
    function simulate(P: any, cfg: any, progress: (stage: string, fraction: number) => void) {
        const { cW, cH, C } = P;
        const N = cW * cH, f = P.W / cW;
        const cellKm = 2 * Math.PI * cfg.radius / cW;
        const eC = P.downsample(P.elev, P.W, P.H, cW, cH, 'clamp');
        const landC = P.downsample(P.elev, P.W, P.H, cW, cH, 'land');
        const knownLakes = P.editedLakes || P.terrainImport?.lakes, lakeCover = new Float32Array(N);
        if (knownLakes) {
            const area = 1 / (f * f);
            for (let y = 0; y < P.H; y++) {
                const coarse = Math.floor(y / f) * cW;
                for (let x = 0; x < P.W; x++) {
                    const k = y * P.W + x;
                    if (!knownLakes[k]) continue;
                    const i = coarse + Math.floor(x / f);
                    lakeCover[i] += area;
                    if (P.elev[k] <= 0) landC[i] += area;
                }
            }
        }
        const isLand = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            isLand[i] = landC[i] >= 0.5 ? 1 : 0;
        const distOcean = chamfer(cW, cH, (i: number) => !isLand[i], cellKm, C.cosLat);
        const distLand = chamfer(cW, cH, (i: number): boolean => Boolean(isLand[i]), cellKm, C.cosLat);
        const retro = cfg.retro ? -1 : 1;
        const tilt = cfg.tilt, S0 = cfg.flux;
        const decl = [0, tilt, 0, -tilt], prev = [3, 0, 1, 2];
        const ring = cfg.moons === 'ring';
        // 日照（逐行）
        const Q = [0, 1, 2, 3].map(() => new Float32Array(cH));
        const Qann = new Float32Array(cH), annualAir = new Float32Array(cH);
        const ringShadow = (lat: number, declination: number) => ring ? 1 - .28 * smoothstepSim(0, 5, -Math.sign(lat) * declination)
            * smoothstepSim(4, 10, Math.abs(lat)) * (1 - smoothstepSim(28, 36, Math.abs(lat))) : 1;
        for (let y = 0; y < cH; y++) {
          const lat = C.lat[y];
          for (let s = 0; s < 4; s++)
            Q[s][y] = insolation(lat, decl[s], S0) * ringShadow(lat, decl[s]);
          let planetLight = 0, earthLight = 0;
          for (let month = 0; month < 12; month++) {
            const phase = Math.sin(month * Math.PI / 6), declination = tilt * phase;
            planetLight += insolation(lat, declination, S0) * ringShadow(lat, declination);
            earthLight += insolation(lat, EARTH_TILT * phase, S0);
          }
          Qann[y] = planetLight / 12;
          const band = Math.abs(lat) / 10, lo = Math.floor(band);
          const earthAir = EARTH_AIR[lo] + (EARTH_AIR[lo + 1] - EARTH_AIR[lo]) * (band - lo);
          annualAir[y] = earthAir + 80 * (S0 / EARTH_FLUX - 1) + 0.14 * (planetLight - earthLight) / 12 + cfg.tempBias;
        }
        // 在每条纬线上量到两侧海岸的距离，跨日期线的海盆连续。
        const westD = new Float32Array(N), eastD = new Float32Array(N);
        for (let y = 0; y < cH; y++) {
            const o = y * cW;
            let last = -1e9;
            for (let rep = 0; rep < 2; rep++)
                for (let x = 0; x < cW; x++) {
                    const i = o + x;
                    if (isLand[i])
                        last = x + rep * cW;
                    else if (rep === 1)
                        westD[i] = Math.min(999, x + cW - last);
                    else
                        westD[i] = Math.min(999, x - last);
                }
            last = 1e9;
            for (let rep = 0; rep < 2; rep++)
                for (let x = cW - 1; x >= 0; x--) {
                    const i = o + x;
                    if (isLand[i])
                        last = x - rep * cW;
                    else if (rep === 1)
                        eastD[i] = Math.min(999, last + cW - x);
                    else
                        eastD[i] = Math.min(999, last - x);
                }
        }
        const hE = Math.max(18, Math.min(42, 30 + (cfg.day - 24) * 4 / 6)), fE = Math.max(44, Math.min(74, 60 + (cfg.day - 24)));
        const { curU, curV, anomaly } = oceanTransport(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir);
        const regionalLand = blurSim(landC, cW, cH, Math.max(2, Math.round(650 / cellKm)), 2);
        const influence = circulationContext(C, regionalLand, eC, cellKm, retro);
        const coastLand = nearestCoastLand(C, isLand, distLand, cellKm);
        const fetch = marineExposure(C, isLand, eC, cellKm, retro);
        // 同一组海面回溯同时供过境天气和季风通道使用。暖湿世界的输送尺度上限仍为 4800 km。
        const extraMoisture = Math.max(0, Math.min(1, (cfg.moisture - 1) / 0.2));
        const oceanRain: Float32Array[] | null = cfg.climateV >= 9 ? [] : null;
        // 小行星按环流带的地理尺度截断，衰减距离至多跨 45° 大圆弧。
        const marineLimit = oceanRain ? Math.PI * cfg.radius / 4 : Infinity;
        const reachKm = oceanRain ? Math.min(marineLimit, 3800 + 1000 * extraMoisture) : 2400 * (1 + extraMoisture);
        const transient = transientFetch(C, landC, eC, cellKm, reachKm);
        const warming = Math.max(0, cfg.tempBias + 80 * (S0 / EARTH_FLUX - 1));
        // 暖空气能携带更多水汽，只放大海洋输送项，增益不超过一倍。
        const vapourGain = 1 + Math.min(1, 0.07 * warming);
        const fronts = [], frontWeight = [];
        const normalValues = new Float64Array(32);
        const normalBands = Array.from(C.lat, (latitude: number) => {
            const a = Math.abs(latitude);
            return [Math.exp(-Math.pow(a / Math.max(9, hE * 0.6), 2)),
                    Math.exp(-Math.pow((a - (hE - 3)) / 14, 2)),
                    Math.exp(-Math.pow((a - (hE + fE) / 2 - 2) / 15, 2)),
                    Math.max(0, Math.min(1, (a - fE + 5) / 25))];
        });
        function normalAdjustment(y: number, i: number, season: number, base: number, weights: ArrayLike<number>) {
            const j = coastLand[i];
            if (j < 0 || j >= N) return 0;
            const b = normalBands[y], hemisphere = Math.tanh(C.lat[y] / 9), tiltRatio = Math.min(1.55, tilt / EARTH_TILT);
            const warm = (season === 1 ? 1 : season === 3 ? -1 : 0) * hemisphere * tiltRatio;
            const spring = (season === 0 ? 1 : season === 2 ? -1 : 0) * hemisphere * tiltRatio;
            normalTerms(normalValues, b[0], b[1], b[2], b[3], fetch.east.sea[j], fetch.west.sea[j],
                fetch.equator.sea[j], fetch.east.lee[j], fetch.west.lee[j], Math.min(1, distOcean[j] / 1400),
                regionalLand[j], Math.max(0, eC[j]) / 2500, coastalAnomaly[j] / 4, warm, spring, base);
            let sum = 0;
            for (let k = 0; k < weights.length; k++) sum += weights[k] * normalValues[k];
            return sum * (isLand[i] ? 1 : Math.max(0, 1 - distLand[i] / (3 * cellKm)));
        }
        const coastX = new Float32Array(N), coastY = new Float32Array(N), coastReach = new Float32Array(N);
        const signedDistance = (i: number) => distOcean[i] - distLand[i];
        for (let y = 0; y < cH; y++) {
          const al = Math.abs(C.lat[y]);
          const dx = cellKm * Math.max(0.05, C.cosLat[y]);
          const monsoonBelt = 0.28 + 0.72 * Math.exp(-Math.pow((al - 22) / 24, 2));
          const row = y * cW, north = Math.max(0, y - 1) * cW, south = Math.min(cH - 1, y + 1) * cW;
          for (let x = 0; x < cW; x++) {
            const i = row + x, left = x ? i - 1 : row + cW - 1, right = x + 1 < cW ? i + 1 : row;
            // 有符号海岸距离的梯度从海指向内陆；封闭大陆或整片海上的无方向格不产生海陆风。
            const gx = (signedDistance(right) - signedDistance(left)) / (2 * dx);
            const gy = (signedDistance(north + x) - signedDistance(south + x)) / (2 * cellKm);
            const norm = Math.hypot(gx, gy);
            if (norm > 0.01) {
              coastX[i] = gx / norm;
              coastY[i] = gy / norm;
              const distance = isLand[i] ? distOcean[i] / 1200 : distLand[i] / 650;
              coastReach[i] = Math.min(1, norm) * monsoonBelt * Math.exp(-distance);
            }
          }
        }
        // 海洋气团沿岸向内陆输热；陆上标量沿风向和经向衰减，海上保留同一条洋流的海温偏差。
        const coastalAnomaly = Float32Array.from(anomaly);
        if (!coastalAdvect(anomaly, coastalAnomaly, isLand, C.lat, C.cosLat, hE, fE, retro, cellKm, cW, cH))
            coastalAdvectJs(anomaly, coastalAnomaly, isLand, C.lat, C.cosLat, hE, fE, retro, cellKm, cW, cH);
        // 一季越长，海陆越接近各自的季节平衡温度。问卷的年长单位为当地太阳日。
        const seasonResponse = Math.min(1.65, Math.max(0.45, Math.sqrt(cfg.yearDays * cfg.day / (365.242 * 24))));
        const T0 = [], Ps = [], U = [], V = [], Pr = [];
        const seasonalNoise = smoothstepSim(0, EARTH_TILT, tilt);
        const T0ann = new Float32Array(N);
        const itczN = G.Noise.simplex2(cfg.seed + 707);
        // 逐经度的赤道辐合带：跟随热赤道（夏季大陆把它拉向高纬 → 季风），沿经度平滑并带轻微摆动，
        // 不再是一条按纬度画死的直线（否则雨林带、沙漠边缘、风带都会被横向切成直线）。
        function itczOf(T: Float32Array, s: number) {
            const base = 0.45 * decl[s], lim = Math.abs(decl[s]) * 1.05 + 4, out = new Float32Array(cW);
            if (itczCore(out, T, isLand, C.cosLat, C.lat, base, cW, cH))
                return itczTailJs(out, s, base, lim, itczN, seasonalNoise, cW);
            return itczOfJs(T, s, isLand, C.cosLat, C.lat, decl[s], itczN, seasonalNoise, cW, cH);
        }
        // 某格所用的辐合带纬度：偏移只作用于热带与副热带，向高纬渐隐（否则极区格距极小，经向起伏会被放大成竖条纹）
        const itczMix = Float32Array.from(C.lat, (la: number) => 1 - smoothstepSim(28, 62, Math.abs(la)));
        const contin = new Float32Array(N);
        for (let i = 0; i < N; i++)
            contin[i] = isLand[i] ? Math.min(1, distOcean[i] / 1800) : 0;
        // 中高纬盛行风把大陆的冷暖信号带向下风岸。
        const continW = new Float32Array(N), continS = new Float32Array(N);
        {
            const adv = new Float32Array(N), keepOcean = Math.exp(-cellKm / 450), keepLand = Math.exp(-cellKm / 2600);
            for (let y = 0; y < cH; y++) {
                const o = y * cW, wBelt = smoothstepSim(hE - 10, hE + 6, Math.abs(C.lat[y]));
                if (wBelt <= 0)
                    continue;
                let c = 0;
                // 绕行两圈让环向连续；顺行时盛行西风自西向东吹
                for (let rep = 0; rep < 2; rep++)
                    for (let k = 0; k < cW; k++) {
                        const x = retro > 0 ? k : cW - 1 - k, i = o + x;
                        c = isLand[i] ? Math.max(contin[i], c * keepLand) : c * keepOcean;
                        if (rep === 1)
                            adv[i] = isLand[i] ? wBelt * c : 0;
                    }
            }
            const advB = blurSim(adv, cW, cH, 2, 1);
            for (let i = 0; i < N; i++)
                if (isLand[i]) {
                    const c = Math.max(contin[i], Math.min(1, advB[i]));
                    continW[i] = c;
                    continS[i] = 0.5 * (contin[i] + c);
                }
        }
        const correctWind = G.SeasonalNormals.windCorrection(P, cfg, isLand, eC, cellKm, hE, distOcean, distLand,
            coastX, coastY, coastReach, coastalAnomaly, fetch, curU, curV, blurSim);
        // 季均环流订正依赖典型的东西岸分布。保留真实风场输送的雨量证据，
        // 并估计八向平均容易漏掉的单条海风通道。两者描述同一水源，不能相加。
        function marineRain(
            rain: Float32Array, windSea: Float32Array, u: Float32Array, v: Float32Array,
            temperature: Float32Array, pressure: Float32Array, itcz: ArrayLike<number> & { base: number }
        ): Float32Array {
            // 本季平流已经结束，复用其雨量缓冲区。海格清零以免海上暴雨扩散进沿海。
            for (let y = 0; y < cH; y++) {
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x;
                    if (!isLand[i]) {
                        rain[i] = 0;
                        continue;
                    }
                    const speed = Math.hypot(u[i], v[i]);
                    let access = windSea[i] * Math.min(1, speed / 2), mean = 0;
                    // 季均风较弱时允许天气系统偏转约 3 m/s。每条路径已按沿途最高山脊衰减。
                    for (let d = 0; d < transient.dirs.length; d++) {
                        const [dx, dy] = transient.dirs[d];
                        const projection = (v[i] * dy - u[i] * dx) / (dx && dy ? Math.SQRT2 : 1);
                        const sea = transient.fields[d][i];
                        mean += sea / transient.dirs.length;
                        access = Math.max(access, sea * Math.max(0, 3 + projection) / (3 + speed));
                    }
                    // 多面临海的地区已有过境天气补给。仅保留突出于周围的上风向通道，
                    // 海面覆盖越广，留给这项修正的权重越低。
                    const corridor = Math.pow(Math.max(0, access - mean), 0.7) * (1 - mean) ** 5;
                    const latitude = C.lat[y] - (itcz.base + itcz[x] * itczMix[y]);
                    const convection = Math.exp(-((latitude / 16) ** 2));
                    const warm = smoothstepSim(-5, 19, temperature[i] - 0.0065 * Math.max(0, eC[i]));
                    const current = Math.max(0.3, Math.min(1, 1 + coastalAnomaly[i] * 0.3));
                    const lift = 1 - 0.8 * smoothstepSim(1011, 1023, pressure[i]);
                    // 同时考虑赤道辐合带和中纬度锋面，后者的位置随自转周期移动。
                    const front = Math.exp(-(((Math.abs(latitude) - (hE + fE) / 2) / 16) ** 2));
                    const frontal = (350 + 620 * convection + 690 * front) * corridor * warm * current * lift;
                    // 与 precipFinal 的陆地通量同单位（毫米/季），限制短时强降水对季节常值的影响。
                    const advected = Math.min(100, rain[i] * 12400 * warm * (0.5 + 0.5 * access));
                    rain[i] = cfg.moisture * Math.max(advected, frontal);
                }
            }
            return blurSim(rain, cW, cH, 1, 1);
        }
        let adv = null;
        for (let s = 0; s < 4; s++) {
            progress('四季气候 · ' + SEASONSSim[s], 0.55 + s * 0.05);
            const phase = s * seasonalNoise;
            const T = new Float32Array(N), seaBreeze = new Float32Array(N);
            if (!temperatureSeason(T, seaBreeze, T0ann, s === 0, s, tilt, isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, coastLand, coastReach, distOcean, distLand, eC, regionalLand, fetch.east.sea, fetch.west.sea, fetch.equator.sea, fetch.east.lee, fetch.west.lee, normalBands, annualAir, Q[s], Q[prev[s]], Qann, C.lat, decl[s], seasonResponse, hE, cellKm, cfg.tempBias, 80 * (S0 / EARTH_FLUX - 1), cW, cH))
                temperatureSeasonJs(T, seaBreeze, T0ann, s === 0, (y: number, i: number, base: number) => normalAdjustment(y, i, s, base, TEMP_NORMAL), isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, fetch.east.sea, fetch.west.sea, coastLand, coastReach, annualAir, Q[s], Q[prev[s]], Qann, C.lat, decl[s], seasonResponse, hE, cfg.tempBias, 80 * (S0 / EARTH_FLUX - 1), cW, cH);
            T0.push(T);
            // 气压：纬向带 + 热力异常（陆地夏低冬高 → 季风）
            const itczX = itczOf(T, s);
            const rowMean = new Float32Array(cH);
            for (let y = 0; y < cH; y++) {
                let a = 0;
                for (let x = 0; x < cW; x++)
                    a += T[y * cW + x];
                rowMean[y] = a / cW;
            }
            const th = new Float32Array(N);
            for (let i = 0; i < N; i++) {
                const y = (i / cW) | 0;
                th[i] = -0.55 * (T[i] - rowMean[y]);
            }
            const thB = blurSim(th, cW, cH, 5, 2);
            const Pp = new Float32Array(N);
            if (!pressureFields(Pp, thB, C.lat, itczX, itczX.base, itczMix, hE, fE, cW, cH))
                pressureFieldsJs(Pp, thB, C.lat, itczX, itczX.base, itczMix, hE, fE, cW, cH);
            Pr.push(Pp);
            const rowPressure = new Float32Array(cH);
            for (let y = 0; y < cH; y++) {
                let total = 0;
                for (let x = 0; x < cW; x++) total += Pp[y * cW + x];
                rowPressure[y] = total / cW;
            }
            // 风：三圈环流 + 气压梯度风（科氏偏转）
            const u = new Float32Array(N), v = new Float32Array(N);
            if (!windFields(u, v, seaBreeze, Pp, rowPressure, C.lat, C.cosLat, regionalLand, fetch.equator.sea, fetch.equatorDeep.sea, coastX, coastY, itczX, itczX.base, itczMix, decl[s], decl[prev[s]], cellKm, hE, fE, retro, cW, cH))
                windFieldsJs(u, v, seaBreeze, Pp, rowPressure, C.lat, C.cosLat, regionalLand, fetch.equator.sea, fetch.equatorDeep.sea, coastX, coastY, itczX, itczX.base, itczMix, decl[s], decl[prev[s]], cellKm, hE, fE, retro, cW, cH);
            correctWind(s, decl[s], u, v, seaBreeze);
            const windSea = windMarine(C, isLand, eC, cellKm, u, v, Math.min(marineLimit, 3000));
            U.push(u);
            V.push(v);
            // 降水：半拉格朗日水汽输送
            const M = new Float32Array(N), Mn = new Float32Array(N), rain = new Float32Array(N);
            const itczWidth = Float32Array.from({ length: cW }, (_, x) => 7 + 1.5 * itczN(x / cW * 7, 70 + phase));
            const evap = new Float32Array(N), rateB = new Float32Array(N), background = new Float32Array(N);
            if (!precipEvap(M, evap, rateB, background, T, u, v, Pp, anomaly, isLand, lakeCover, distOcean, eC, C.lat, itczX, itczX.base, itczMix, itczWidth, itczN, phase, hE, fE, cW, cH))
                precipEvapJs(M, evap, rateB, background, T, u, v, Pp, anomaly, isLand, lakeCover, distOcean, eC, C.lat, itczX, itczX.base, itczMix, itczWidth, itczN, phase, hE, fE, cW, cH);
            const tau = 16000; // 秒/步
            // 迭代步数要足以让水汽走完最宽的大陆（每步约 100 km）；步数过少时水汽前锋到不了内陆，
            // 大陆腹地会被硬性判成零降水，形成成片沙漠和一条条“前锋断层”。
            const IT = Math.max(44, Math.min(130, Math.round(11500 / Math.max(30, cellKm * 1.2))));
            // 风场在本季内不变：每格的上游采样点、插值权重、降水率与再循环系数只算一次，迭代中只搬运水汽（逐位等同于逐步重算）
            if (!adv)
                adv = { a: new Int32Array(N), b: new Int32Array(N), c: new Int32Array(N), d: new Int32Array(N), tx: new Float64Array(N), ty: new Float64Array(N), r: new Float64Array(N), rc: new Float64Array(N) };
            if (!advectUpstream(adv, u, v, eC, T, rateB, background, evap, isLand, C.cosLat, cW, cH, tau, cellKm))
                advectUpstreamJs(adv, u, v, eC, T, rateB, background, evap, isLand, C.cosLat, cW, cH, tau, cellKm);

            if (!advectIterate(M, rain, IT))
                advectIterateJs(adv, M, Mn, evap, rain, IT, cW, cH);

            const pr = new Float32Array(N), passing = new Float32Array(N), weightsByCell = new Float32Array(N);
            if (!precipFinal(pr, passing, weightsByCell, s, rain, background, isLand, coastLand, distLand, distOcean, eC, regionalLand, coastalAnomaly, seaBreeze, windSea, T, Pp, u, v, contin, fetch.east.sea, fetch.west.sea, fetch.equator.sea, fetch.east.lee, fetch.west.lee, influence, transient, C.lat, itczX, itczX.base, itczMix, normalBands, decl[s], tilt, cellKm, cfg.moisture, vapourGain, extraMoisture, hE, fE, cW, cH))
                precipFinalJs(pr, passing, weightsByCell, (y: number, i: number, base: number) => normalAdjustment(y, i, s, base, RAIN_NORMAL), s, rain, background, isLand, coastLand, distLand, distOcean, eC, regionalLand, coastalAnomaly, seaBreeze, windSea, T, Pp, u, v, contin, fetch.east.sea, fetch.west.sea, fetch.equator.sea, fetch.east.lee, fetch.west.lee, influence, transient, C.lat, itczX, itczX.base, itczMix, normalBands, decl[s], tilt, cellKm, cfg.moisture, vapourGain, extraMoisture, hE, fE, cW, cH);
            if (oceanRain) oceanRain.push(marineRain(rain, windSea, u, v, T, Pp, itczX));
            const precip = blurSim(pr, cW, cH, 1, 1);
            // Roundoff in the moving sum can leave a trace of negative rain in dry cells.
            for (let i = 0; i < precip.length; i++)
                if (precip[i] < 0)
                    precip[i] = 0;
            Ps.push(precip);
            fronts.push(blurSim(passing, cW, cH, 1, 1));
            frontWeight.push(blurSim(weightsByCell, cW, cH, 1, 1));
        }
        G.SeasonalNormals.adjust(C, landC, eC, cellKm, hE, cfg, T0, T0ann, Ps, U, V, distOcean, coastalAnomaly, blurSim);
        // 在气候常值订正后只补缺口，随后统一计算蒸散回收、水文和柯本分类。
        if (oceanRain) {
            for (let s = 0; s < oceanRain.length; s++)
                for (let i = 0; i < N; i++)
                    if (isLand[i] && oceanRain[s][i] > Ps[s][i]) Ps[s][i] = oceanRain[s][i];
        }
        seasonalWater(T0, Ps, landC, eC, fronts, frontWeight);
        const monsoon = seasonalOnshore(C, landC, U, V, cellKm);
        return { cW, cH, f, cellKm, T0, T0ann, Ps, U, V, Pr, isLand, distOcean, distLand, anomaly, coastalAnomaly, curU, curV, monsoon, decl, hE, fE };
    }
    // ---------- 全分辨率派生量 ----------
    const KOPPEN = [
        ['Af', '热带雨林气候', '#2f5fd6'], ['Am', '热带季风气候', '#3d8bf0'], ['Aw', '热带草原气候', '#74b8f4'],
        ['BWh', '热带沙漠气候', '#e8584c'], ['BWk', '温带沙漠气候', '#f2a39a'], ['BSh', '热带半干旱气候', '#eab04a'], ['BSk', '温带半干旱气候', '#f4d77a'],
        ['Csa', '地中海气候（炎夏）', '#e8e04a'], ['Csb', '地中海气候（温夏）', '#c8c45a'],
        ['Cwa', '冬干暖温气候（炎夏）', '#93db8a'], ['Cwb', '冬干暖温气候（温夏）', '#6cbf6a'],
        ['Cfa', '亚热带湿润气候', '#bfe36a'], ['Cfb', '温带海洋性气候', '#7fd45a'], ['Cfc', '亚寒带海洋性气候', '#4cb04a'],
        ['Dsa', '夏干大陆性气候（炎夏）', '#d878d8'], ['Dwa', '冬干大陆性气候（炎夏）', '#a9b0f0'],
        ['Dfa', '温带大陆性气候（炎夏）', '#53d6d6'], ['Dfb', '温带大陆性气候（温夏）', '#58b8e8'],
        ['Dfc', '亚寒带针叶林气候', '#2f8d8c'], ['Dfd', '极寒亚寒带气候', '#2b5d6e'],
        ['ET', '苔原气候', '#b4b8bc'], ['EF', '冰原气候', '#8a8f96'],
        ['Dwb', '冬干大陆性气候（温夏）', '#8e9bdc'], ['Dwc', '冬干亚寒带气候（短夏）', '#7378ab'],
        ['Dwd', '冬干亚寒带气候（严冬）', '#58517f'], ['Csc', '夏干暖温气候（短夏）', '#aba964'],
        ['Cwc', '冬干暖温气候（短夏）', '#55966b'], ['Dsb', '夏干大陆性气候（温夏）', '#b96cbd'],
        ['Dsc', '夏干亚寒带气候（短夏）', '#995ca6'], ['Dsd', '夏干亚寒带气候（严冬）', '#7a4c87']
    ];
    const BIOMESSim = [
        ['冰盖', '#eef3f6'], ['苔原', '#bfc6b4'], ['北方针叶林', '#5f8f6e'], ['温带草原', '#c9d38c'], ['温带落叶林', '#7fb069'],
        ['温带雨林', '#3f8f6a'], ['地中海灌丛', '#b9b96a'], ['温带荒漠', '#dccb9a'], ['热带荒漠', '#ecd29a'], ['稀树草原', '#d6c66c'],
        ['热带季雨林', '#8cbf5a'], ['热带雨林', '#3f9a4c'], ['高山草甸与裸岩', '#b3a79a'], ['山地常绿林', '#648c62'], ['山地疏林与草地', '#a6af73']
    ];
    // 年周期与半年周期穿过四季均值。归一系数让相邻三个月的均值恢复输入的季均温。
    // 每隔半年的月份只需反转年周期项，冷暖月数与极值都可在六次计算中取得。
    const monthCos = [1, Math.sqrt(3) / 2, 0.5, 0, -0.5, -Math.sqrt(3) / 2];
    const monthSin = [0, 0.5, Math.sqrt(3) / 2, 1, Math.sqrt(3) / 2, 0.5];
    const monthSemi = [1, 0.5, -0.5, -1, -0.5, 0.5];
    const annualScale = 1.5 / (1 + Math.sqrt(3));
    function temperatureMonths(t0: number, t1: number, t2: number, t3: number, out: any = {}) {
        const mean = (t0 + t1 + t2 + t3) / 4;
        const a = (t0 - t2) * annualScale, b = (t1 - t3) * annualScale;
        const c = (t0 + t2 - t1 - t3) * 0.375;
        let tmin = Infinity, tmax = -Infinity, warmMonths = 0;
        for (let m = 0; m < 6; m++) {
            const mid = mean + c * monthSemi[m], swing = Math.abs(a * monthCos[m] + b * monthSin[m]);
            const low = mid - swing, high = mid + swing;
            tmin = Math.min(tmin, low);
            tmax = Math.max(tmax, high);
            warmMonths += ((low > 10) as any) + (high > 10);
        }
        out.tmin = tmin;
        out.tmax = tmax;
        out.warmMonths = warmMonths;
        return out;
    }
    const continentalSummerDry = [14, 27, 28, 29], continentalWinterDry = [15, 22, 23, 24];
    const isPolar = (k: number) => k === 20 || k === 21;
    // Each season stores a three-month total. Reconstruct a limited slope and curvature
    // within the quarter, preserving its total even at a nearly rainless seasonal minimum.
    function monthlyRain(previous: number, current: number, next: number, out: Float64Array, i: number) {
        const mean = current / 3, slope = (next - previous) / 18, curve = (previous + next - 2 * current) / 162;
        const low = Math.min(curve - slope, -2 * curve, curve + slope);
        const limit = low < -0.70 * mean ? -0.70 * mean / low : 1;
        out[i] = mean + limit * (curve - slope);
        out[i + 1] = mean - limit * 2 * curve;
        out[i + 2] = Math.max(0, current - out[i] - out[i + 1]);
    }
    function derive(P: any, K: any, cfg: any, progress: any) {
        const W = P.W, H = P.H, N = W * H, cW = K.cW, cH = K.cH;
        progress('气候分类', 0.76);
        const up = (a: any) => P.upsample(a, cW, cH, W, H);
        const Ts = K.T0.map(up), Ps = K.Ps.map(up);
        const Tann = new Float32Array(N), Pann = new Float32Array(N), snowLine = new Float32Array(N);
        const koppen = new Uint8Array(N), biome = new Uint8Array(N), snow = new Uint8Array(N), frost = new Uint8Array(N), veg = new Uint8Array(N);
        const dryStress = new Uint8Array(N), wetStress = new Uint8Array(N), thermalStress = new Uint8Array(N);
        const cropRain = new Uint8Array(N), cropHeat = new Uint8Array(N);
        const e = P.elev, lakes = P.editedLakes || P.terrainImport?.lakes, month: any = {}, rainMonths = new Float64Array(12);
        const sn2 = G.Noise.simplex2(cfg.seed + 818);
        const reliefStep = Math.max(1, Math.round(50 * W / (2 * Math.PI * cfg.radius)));
        for (let y = 0; y < H; y++) {
            // 半球权重：赤道附近冬夏两季逐渐交换（±10° 内线性过渡），不再在赤道上硬翻转而切出一条直线
            const latY = 90 - (y + 0.5) / H * 180, wN = Math.max(0, Math.min(1, 0.5 + latY / 20)), wS = 1 - wN;
            const reliefX = Math.round(reliefStep / Math.max(.2, Math.cos(latY * Math.PI / 180)));
            const northRow = Math.max(0, y - reliefStep) * W, southRow = Math.min(H - 1, y + reliefStep) * W;
            const energy = K.decl.map((d: number) => Math.max(0.25, Math.min(1.65, insolation(latY, d, cfg.flux) / 340)));
            for (let x = 0; x < W; x++) {
                const i = y * W + x, h = e[i], land = h > 0 && !lakes?.[i];
                const lapse = 0.0065 * Math.max(0, h);
                const t0 = Ts[0][i] - lapse, t1 = Ts[1][i] - lapse, t2 = Ts[2][i] - lapse, t3 = Ts[3][i] - lapse;
                const ta = (t0 + t1 + t2 + t3) / 4;
                const p0 = Ps[0][i], p1 = Ps[1][i], p2 = Ps[2][i], p3 = Ps[3][i];
                const pa = p0 + p1 + p2 + p3;
                Tann[i] = ta;
                Pann[i] = pa;
                const winT = wN * t3 + wS * t1, winP = wN * p3 + wS * p1;
                const hiS = Math.max(t0, t1, t2, t3), loS = Math.min(t0, t1, t2, t3), ext = 0.06 * (hiS - loS);
                if (land) temperatureMonths(t0, t1, t2, t3, month);
                const tmax = land ? month.tmax : hiS + ext;
                // Absolute altitude where the warmest season ceases to melt the snow.
                const snowAnomaly = sn2(x * 0.03, y * 0.03) + sn2(x * 0.11, y * 0.11) * 0.5;
                snowLine[i] = (tmax + lapse + snowAnomaly - 0.5) / 0.0065;
                if (!land) {
                    const nz = sn2(x * 0.02, y * 0.02) * 3.5 + sn2(x * 0.07, y * 0.07) * 1.5;
                    snow[i] = ta + nz < -9 ? 4 : winT + nz < -1.5 ? 3 : 0;
                    koppen[i] = 255;
                    biome[i] = 255;
                    continue;
                }
                // 以每季实际水热配对估算生长季缺水、湿季盈水和冷热胁迫。
                // 只保存三个字节。海岸已继承上游洋流改变的温雨，不另加沿岸修正。
                let dryPeak = 0, drySum = 0, excessPeak = 0, heatPeak = 0, thaw = 0, freeze = 0;
                for (let season = 0; season < 4; season++) {
                  const temp = Ts[season][i] - lapse, rain = Ps[season][i];
                  // Quarterly degree-day sums share the same duration. Snow insulates the ground in winter.
                  if (temp < 0) freeze -= temp * (.96 - .34 * Math.min(1, rain / 110));
                  else thaw += temp * .91;
                  const demand = Math.max(12, (45 + 8.2 * Math.max(0, temp)) * (0.58 + 0.42 * energy[season]));
                  const growing = Math.max(0, Math.min(1, (temp - 1) / 13));
                  const deficit = Math.max(0, 1 - rain / demand) * growing;
                  dryPeak = Math.max(dryPeak, deficit);
                  drySum += deficit;
                  excessPeak = Math.max(excessPeak, (rain - demand - 120) / 520);
                  const humidity = Math.min(1, rain / demand);
                  heatPeak = Math.max(heatPeak, (temp - 27) / 12 * (0.65 + 0.35 * humidity));
                }
                dryStress[i] = Math.round(255 * (0.72 * dryPeak + 0.07 * drySum));
                wetStress[i] = Math.round(255 * Math.min(1, excessPeak));
                thermalStress[i] = Math.round(255 * Math.min(1, Math.max(heatPeak, (-12 - loS) / 28)));
                // A 90–180 day crop can use a dry summer, a wet monsoon or a mild winter.
                // Compare four planting windows. Moisture from the preceding quarter is limited by soil storage.
                let rainfed = 0, thermalWindow = 0;
                for (let season = 0; season < 4; season++) {
                    const next = (season + 1) % 4, prev = (season + 3) % 4;
                    const t = Ts[season][i] - lapse, shoulder = Ts[next][i] - lapse;
                    const water = Ps[season][i] + Math.min(65, 0.24 * Ps[prev][i]);
                    const nextWater = Ps[next][i] + Math.min(65, 0.24 * Ps[season][i]);
                    const heat = smoothstepSim(1, 14, t) * (1 - 0.9 * smoothstepSim(29, 39, t));
                    const laterHeat = smoothstepSim(0, 12, shoulder) * (1 - 0.82 * smoothstepSim(29, 39, shoulder));
                    const wet = smoothstepSim(20, 125 + 3.0 * Math.max(0, t), water);
                    const laterWet = smoothstepSim(15, 95 + 2.6 * Math.max(0, shoulder), nextWater);
                    thermalWindow = Math.max(thermalWindow, heat * (0.50 + 0.50 * laterHeat));
                    rainfed = Math.max(rainfed, heat * wet * (0.42 + 0.58 * laterHeat * laterWet));
                }
                cropHeat[i] = Math.round(255 * thermalWindow);
                cropRain[i] = Math.round(255 * rainfed);
                // 柯本
                let k: any;
                monthlyRain(p3, p0, p1, rainMonths, 0);
                monthlyRain(p0, p1, p2, rainMonths, 3);
                monthlyRain(p1, p2, p3, rainMonths, 6);
                monthlyRain(p2, p3, p0, rainMonths, 9);
                let aprilRain = 0, aprilMin = Infinity, octoberMin = Infinity, aprilMax = 0, octoberMax = 0;
                for (let m = 0; m < 12; m++) {
                    const r = rainMonths[m];
                    if (m >= 1 && m <= 6) {
                        aprilRain += r;
                        aprilMin = Math.min(aprilMin, r); aprilMax = Math.max(aprilMax, r);
                    } else {
                        octoberMin = Math.min(octoberMin, r); octoberMax = Math.max(octoberMax, r);
                    }
                }
                const aprilSummer = t1 === t3 ? latY >= 0 : t1 > t3;
                const summerShare = (aprilSummer ? aprilRain : pa - aprilRain) / Math.max(1, pa);
                const pth = 20 * ta + (summerShare >= 0.7 ? 280 : summerShare <= 0.3 ? 0 : 140);
                const sumDryM = aprilSummer ? aprilMin : octoberMin, winDryM = aprilSummer ? octoberMin : aprilMin;
                const sumWetM = aprilSummer ? aprilMax : octoberMax, winWetM = aprilSummer ? octoberMax : aprilMax;
                const pMinM = Math.min(aprilMin, octoberMin);
                const tmin = month.tmin, warmMonths = month.warmMonths;
                if (tmax <= 10)
                    k = tmax <= 0 ? 21 : 20;
                else if (pa < pth)
                    k = pa < pth / 2 ? (ta >= 18 ? 3 : 4) : (ta >= 18 ? 5 : 6);
                else if (tmin >= 18)
                    k = pMinM >= 60 ? 0 : pMinM >= 100 - pa / 25 ? 1 : 2;
                else {
                    const cold = tmin <= 0;
                    const s = sumDryM < 40 && sumDryM < winWetM / 3, w = winDryM * 10 < sumWetM;
                    const heat = tmax >= 22 ? 0 : warmMonths >= 4 ? 1 : cold && tmin < -38 ? 3 : 2;
                    if (!cold) {
                        if (s)
                            k = heat === 2 ? 25 : 7 + heat;
                        else if (w)
                            k = heat === 2 ? 26 : 9 + heat;
                        else
                            k = 11 + heat;
                    }
                    else {
                        k = s ? continentalSummerDry[heat] : w ? continentalWinterDry[heat] : 16 + heat;
                    }
                }
                koppen[i] = k;
                // 积雪/冰川
                const nz2 = snowAnomaly * 2;
                // Very cold plateaus can retain small annual snowfalls. Dry valleys below
                // surrounding icefields lose snow to descending winds and sublimation.
                let perennial = false;
                if (h > snowLine[i]) {
                    let loss = Math.max(4, 55 + 5 * tmax);
                    if (pa < 180) {
                        const crest = Math.max(e[northRow+x], e[southRow+x],
                            e[y*W+(x+reliefX)%W], e[y*W+(x+W-reliefX)%W]);
                        loss += Math.max(0, crest - h - 350) * .06;
                    }
                    perennial = pa > loss;
                }
                snow[i] = perennial ? 2 : winT + nz2 < -2 && winP > 12 ? 1 : 0;
                const ground = (thaw - freeze) * .25;
                frost[i] = snow[i] === 2 ? 0 : ground <= -4 ? 2 : ground < -.4 ? 1 : 0;
                // 群系
                const code = KOPPEN[k][0];
                const deficit = dryStress[i] / 255, seasonalExcess = wetStress[i] / 255;
                // 强湿季不能完全弥补生长季缺水。常年湿润的林地与湿地保留其水分收益。
                const productiveWater = pa * (1 - deficit * (0.34 + 0.12 * seasonalExcess));
                let b: any;
                if (snow[i] === 2)
                    b = 0;
                else if (h > 1800 && tmax < 8 && warmMonths < 2)
                    b = 12;
                else if (isPolar(k))
                    b = 1;
                else if (k >= 3 && k <= 6)
                    b = k === 3 ? 8 : k === 4 ? 7 : k === 5 ? 9 : 3;
                else if (h > 1100 && ta < 22 && tmax >= 10 && month.tmin + lapse >= 13 && ta + lapse >= 20)
                    b = productiveWater > 800 + 22 * Math.max(0, ta - 12) && deficit < 0.7 ? 13 : 14;
                else if ((code[0] === 'D' && (code[2] === 'c' || code[2] === 'd')) || ta < 2)
                    b = 2;
                else if (code[0] === 'C' && code[1] === 's')
                    b = 6;
                else if (k === 0)
                    b = 11;
                else if (k === 1)
                    b = 10;
                else if (k === 2)
                    b = productiveWater >= 1500 && deficit < 0.5 ? 10 : 9;
                else
                    b = productiveWater > 2300 && ta < 18 ? 5 : productiveWater > 650 ? 4 : 3;
                biome[i] = b;
                // Miami NPP 给出年度上限；暖季长度、有效雨水与酷热决定可实现的覆盖。
                const nT = 3000 / (1 + Math.exp(1.315 - 0.119 * ta)), nP = 3000 * (1 - Math.exp(-0.000664 * pa));
                const growingTime = 0.48 + 0.52 * Math.min(1, warmMonths / 6);
                const seasonalGrowth = (1 - deficit * (0.35 + 0.12 * seasonalExcess)) * (1 - 0.15 * Math.min(1, heatPeak));
                veg[i] = snow[i] === 2 ? 0 : Math.min(255, Math.min(nT, nP) * growingTime * seasonalGrowth / 2600 * 255);
            }
            if ((y & 127) === 0)
                progress('气候分类', 0.76 + 0.04 * y / H);
        }
        const weather = { cW, cH, curU: K.curU, curV: K.curV, U: K.U, V: K.V, monsoon: K.monsoon, anomaly: K.anomaly };
        return { Tann, Pann, koppen, biome, snow, snowLine, frost, veg, dryStress, wetStress, thermalStress, cropHeat, cropRain, Ts, Ps, weather };
    }
