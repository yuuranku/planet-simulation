    type OnshoreGrid = { W: number; H: number; cosLat: ArrayLike<number> };
    function seasonalOnshoreJs(C: OnshoreGrid, landFraction: Float32Array, U: Float32Array[], V: Float32Array[], km: number): Float32Array[] {
        const { W, H } = C, N = W * H;
        const span = Math.max(2, Math.round(430 / km));
        const land = blurSim(landFraction, W, H, span, 3);
        const fields = U.map(() => new Float32Array(N));
        for (let y = 0; y < H; y++) {
            const row = y * W, north = Math.max(y - 1, 0) * W, south = Math.min(H - 1, y + 1) * W;
            const cos = Math.max(0.25, C.cosLat[y]);
            for (let x = 0; x < W; x++) {
                const i = row + x;
                const dx = (land[row + (x + 1) % W] - land[row + (x + W - 1) % W]) * span / (2 * cos);
                const dy = (land[north + x] - land[south + x]) * span / 2;
                const scale = 1 / Math.sqrt(dx * dx + dy * dy + 0.20 ** 2);
                const u = (U[0][i] + U[1][i] + U[2][i] + U[3][i]) / 4;
                const v = (V[0][i] + V[1][i] + V[2][i] + V[3][i]) / 4;
                for (let s = 0; s < 4; s++)
                    fields[s][i] = ((U[s][i] - u) * dx + (V[s][i] - v) * dy) * scale;
            }
        }
        const radius = Math.max(1, Math.round(150 / km));
        return fields.map((field: Float32Array) => blurSim(field, W, H, radius, 2));
    }
    let onshoreKernel: any = null;
    function bindSeasonalOnshore(instance: any) {
        const exonshoreKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exonshoreKernel || !exonshoreKernel.memory || ['onshore_buffer','onshore_prepare','onshore_run'].some(n => typeof exonshoreKernel[n] !== 'function')) { bindSeasonalOnshoreFallback(); return; }
        onshoreKernel = exonshoreKernel;
        registerWasmTrapCl(exonshoreKernel, () => { if (onshoreKernel === exonshoreKernel) bindSeasonalOnshoreFallback(); });
    }
    function bindSeasonalOnshoreFallback() {
        onshoreKernel = null; // JS 兜底即 seasonalOnshoreJs 原梯度投影循环
    }
    function seasonalOnshore(C: OnshoreGrid, landFraction: Float32Array, U: Float32Array[], V: Float32Array[], km: number): Float32Array[] {
        if (!onshoreKernel || !C || !validGridCl(C.W, C.H))
            return seasonalOnshoreJs(C, landFraction, U, V, km);
        const { W, H } = C, N = W * H;
        const span = Math.max(2, Math.round(430 / km));
        const land = blurSim(landFraction, W, H, span, 3);
        const kernel = onshoreKernel;
        if (!kernel)
            return seasonalOnshoreJs(C, landFraction, U, V, km);
        let fields: Float32Array[];
        try {
            const { memory, onshore_prepare, onshore_buffer, onshore_run } = kernel;
            if (!onshore_prepare(W, H))
                return seasonalOnshoreJs(C, landFraction, U, V, km);
            new Float32Array(memory.buffer, (onshore_buffer(4) >>> 0), N).set(land);
            for (let s = 0; s < 4; s++) {
                new Float32Array(memory.buffer, (onshore_buffer(5 + s) >>> 0), N).set(U[s]);
                new Float32Array(memory.buffer, (onshore_buffer(9 + s) >>> 0), N).set(V[s]);
            }
            new Float32Array(memory.buffer, (onshore_buffer(13) >>> 0), H).set(C.cosLat);
            onshore_run(span);
            fields = Array.from({ length: 4 }, (_: unknown, s: number) => new Float32Array(memory.buffer, (onshore_buffer(s) >>> 0), N).slice());
        } catch (e) { poisonWasmCl(kernel, () => { if (onshoreKernel === kernel) bindSeasonalOnshoreFallback(); }); return seasonalOnshoreJs(C, landFraction, U, V, km); }
        const radius = Math.max(1, Math.round(150 / km));
        return fields.map((field) => blurSim(field, W, H, radius, 2));
    }
    // 水汽输送两段（simulate 内拆出，编排留 simulate、纯段成函数）：上游采样场构建与搬运迭代。
    // JS 原实现为兜底，Rust 路径同签名同语义（见 adv.rs）。
    function advectUpstreamJs(adv: any, u: any, v: any, eC: any, T: any, rateB: any, background: any, evap: any, isLand: any, cosLat: any, cW: number, cH: number, tau: number, cellKm: number) {
        const { a: A0, b: B0, c: C0, d: D0, tx: TX, ty: TY, r: RR, rc: RC } = adv;
        for (let y = 0; y < cH; y++) {
            const kx = tau / (cellKm * 1000 * Math.max(0.08, cosLat[y])), ky = tau / (cellKm * 1000);
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                let sx = x - u[i] * kx, sy = y + v[i] * ky;
                if (sy < 0)
                    sy = 0;
                else if (sy > cH - 1.001)
                    sy = cH - 1.001;
                const x0 = Math.floor(sx), tx = sx - x0, y0 = sy | 0, ty = sy - y0;
                const xa = (x0 % cW + cW) % cW, xb = (xa + 1) % cW, r0 = y0 * cW, r1 = Math.min(cH - 1, y0 + 1) * cW;
                const eu = (eC[r0 + xa] * (1 - tx) + eC[r0 + xb] * tx) * (1 - ty) + (eC[r1 + xa] * (1 - tx) + eC[r1 + xb] * tx) * ty;
                const rise = isLand[i] ? Math.max(0, eC[i]) - Math.max(0, eu) : 0;
                const lee = 1 / (1 + Math.max(0, -rise) / 550);
                let r = rateB[i] * (0.30 + 0.70 * lee) + Math.max(0, rise) * 0.00052;
                background[i] *= 0.5 + 0.5 * lee;
                if (r > 0.65)
                    r = 0.65;
                A0[i] = r0 + xa;
                B0[i] = r0 + xb;
                C0[i] = r1 + xa;
                D0[i] = r1 + xb;
                TX[i] = tx;
                TY[i] = ty;
                // 风场和蒸散率在本季不变，预先合并每步的水汽释放、留存和海面补给。
                if (isLand[i]) {
                  // 云下再蒸发留在气团中，只有实际落地的部分离开水汽库。
                  const reevaporated = (0.25 + 0.45 * smoothstepSim(0, 20, T[i])) / (1 + Math.max(0, rise) / 1400);
                  RR[i] = r * (1 - reevaporated);
                  RC[i] = 1 - RR[i];
                } else {
                  RR[i] = 0.55 * r;
                  RC[i] = 0.78 * (1 - RR[i]);
                  evap[i] *= 0.22;
                }
            }
        }
    }
    function advectIterateJs(adv: any, M: any, Mn: any, evap: any, rain: any, IT: number, cW: number, cH: number) {
        const N = cW * cH;
        const { a: A0, b: B0, c: C0, d: D0, tx: TX, ty: TY, r: RR, rc: RC } = adv;
        for (let it = 0; it < IT; it++) {
            const last = it + 1 === IT;
            for (let i = 0; i < N; i++) {
                const tx = TX[i], ty = TY[i];
                const mu = (M[A0[i]] * (1 - tx) + M[B0[i]] * tx) * (1 - ty) + (M[C0[i]] * (1 - tx) + M[D0[i]] * tx) * ty;
                if (last) rain[i] = mu * RR[i];
                else Mn[i] = mu * RC[i] + evap[i];
            }
            if (last) break;
            // 涡动扩散；极区使用单侧邻格，经度按球面环绕。
            for (let y = 0; y < cH; y++) {
              const row = y * cW, north = Math.max(0, y - 1) * cW, south = Math.min(cH - 1, y + 1) * cW;
              for (let x = 0; x < cW; x++) {
                const i = row + x, left = x ? i - 1 : row + cW - 1, right = x + 1 < cW ? i + 1 : row;
                M[i] = 0.8 * Mn[i] + 0.05 * (Mn[left] + Mn[right] + Mn[north + x] + Mn[south + x]);
              }
            }
        }
    }
    let advKernel: any = null, advRustReady = false, advPreparedCells = 0;
    function bindAdvect(instance: any) {
        const exadvKernel = instance && instance.exports;
        // 重绑新实例必须重置就绪态与尺寸，防止 advectIterate 向未 prepare 的悬垂地址写入。
        advRustReady = false;
        advPreparedCells = 0;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exadvKernel || !exadvKernel.memory || ['adv_buffer','adv_iterate','adv_prepare','adv_upstream'].some(n => typeof exadvKernel[n] !== 'function')) { bindAdvectFallback(); return; }
        advKernel = exadvKernel;
        registerWasmTrapCl(exadvKernel, () => { if (advKernel === exadvKernel) bindAdvectFallback(); });
    }
    function bindAdvectFallback() {
        advKernel = null;
        advRustReady = false;
        advPreparedCells = 0;
    }
    function advectUpstream(adv: any, u: any, v: any, eC: any, T: any, rateB: any, background: any, evap: any, isLand: any, cosLat: any, cW: number, cH: number, tau: number, cellKm: number) {
        advRustReady = false;
        advPreparedCells = 0;
        if (!advKernel || !validGridCl(cW, cH))
            return false;
        const kernel = advKernel;
        const bg0 = background.slice(), ev0 = evap.slice();
        try {
            const { memory, adv_prepare, adv_buffer, adv_upstream } = kernel;
            const n = cW * cH;
            if (!adv_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, (adv_buffer(0) >>> 0), n).set(u);
            new Float32Array(memory.buffer, (adv_buffer(1) >>> 0), n).set(v);
            new Float32Array(memory.buffer, (adv_buffer(2) >>> 0), n).set(eC);
            new Float32Array(memory.buffer, (adv_buffer(3) >>> 0), n).set(T);
            new Float32Array(memory.buffer, (adv_buffer(4) >>> 0), n).set(rateB);
            new Float32Array(memory.buffer, (adv_buffer(5) >>> 0), n).set(background);
            new Float32Array(memory.buffer, (adv_buffer(6) >>> 0), n).set(evap);
            new Uint8Array(memory.buffer, (adv_buffer(7) >>> 0), n).set(isLand);
            new Float64Array(memory.buffer, (adv_buffer(8) >>> 0), cH).set(cosLat);
            adv_upstream(tau, cellKm);
            adv.a.set(new Int32Array(memory.buffer, (adv_buffer(9) >>> 0), n));
            adv.b.set(new Int32Array(memory.buffer, (adv_buffer(10) >>> 0), n));
            adv.c.set(new Int32Array(memory.buffer, (adv_buffer(11) >>> 0), n));
            adv.d.set(new Int32Array(memory.buffer, (adv_buffer(12) >>> 0), n));
            adv.tx.set(new Float64Array(memory.buffer, (adv_buffer(13) >>> 0), n));
            adv.ty.set(new Float64Array(memory.buffer, (adv_buffer(14) >>> 0), n));
            adv.r.set(new Float64Array(memory.buffer, (adv_buffer(15) >>> 0), n));
            adv.rc.set(new Float64Array(memory.buffer, (adv_buffer(16) >>> 0), n));
            background.set(new Float32Array(memory.buffer, (adv_buffer(5) >>> 0), n));
            evap.set(new Float32Array(memory.buffer, (adv_buffer(6) >>> 0), n));
            advRustReady = true;
            advPreparedCells = n;
            return true;
        } catch (e) {
            poisonWasmCl(kernel, () => { if (advKernel === kernel) bindAdvectFallback(); });
            background.set(bg0);
            evap.set(ev0);
            return false;
        }
    }
    function advectIterate(M: any, rain: any, IT: number) {
        if (!advKernel || !advRustReady || !M || !rain || M.length !== advPreparedCells || rain.length !== advPreparedCells)
            return false;
        // IT<=0 与 JS 兜底同语义：循环不进、rain 保持调用方原值。Rust 侧 0 步不写输出槽会返回上次残留雨量，故在此守卫。
        if (!(IT > 0))
            return true;
        if (!Number.isInteger(IT) || IT > 0xFFFFFFFF)
            return false;
        const kernel = advKernel;
        try {
            const { memory, adv_buffer, adv_iterate } = kernel;
            const n = advPreparedCells;
            new Float32Array(memory.buffer, (adv_buffer(17) >>> 0), n).set(M);
            adv_iterate(IT);
            rain.set(new Float32Array(memory.buffer, (adv_buffer(19) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (advKernel === kernel) bindAdvectFallback(); }); return false; }
    }
    // 海岸热异常平流（simulate 内拆出）：纬向两遍 + 经向两遍扫描，逐行常数含 tanh/exp 由 JS 预算传入 Rust。
    function coastalAdvectJs(anomaly: any, coastalAnomaly: any, isLand: any, lat: any, cosLat: any, hE: number, fE: number, retro: number, cellKm: number, cW: number, cH: number) {
    for (let y = 0; y < cH; y++) {
      const al = Math.abs(lat[y]), row = y * cW;
      const westerly = retro * Math.tanh((al - hE) / 7) * Math.tanh((fE - al) / 8);
      for (const step of [-1, 1]) {
        const exposure = 0.36 + step * 0.17 * westerly;
        const keep = Math.exp(-cellKm * Math.max(0.05, cosLat[y]) / (390 + 220 * (1 + step * westerly)));
        let heat = 0;
        for (let pass = 0; pass < 2; pass++)
          for (let k = 0; k < cW; k++) {
            const i = row + (step > 0 ? k : cW - 1 - k);
            heat = isLand[i] ? heat * keep : anomaly[i];
            if (pass && isLand[i]) coastalAnomaly[i] += exposure * heat;
          }
      }
    }
    const meridionalKeep = Math.exp(-cellKm / 440);
    for (let x = 0; x < cW; x++) {
      for (const step of [-1, 1]) {
        let heat = 0;
        for (let k = 0; k < cH; k++) {
          const i = (step > 0 ? k : cH - 1 - k) * cW + x;
          heat = isLand[i] ? heat * meridionalKeep : anomaly[i];
          if (isLand[i]) coastalAnomaly[i] += 0.14 * heat;
        }
      }
    }
    }
    let cadvKernel: any = null;
    function bindCoastAdvect(instance: any) {
        const excadvKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!excadvKernel || !excadvKernel.memory || ['cadv_buffer','cadv_prepare','cadv_run'].some(n => typeof excadvKernel[n] !== 'function')) { bindCoastAdvectFallback(); return; }
        cadvKernel = excadvKernel;
        registerWasmTrapCl(excadvKernel, () => { if (cadvKernel === excadvKernel) bindCoastAdvectFallback(); });
    }
    function bindCoastAdvectFallback() {
        cadvKernel = null;
    }
    function coastalAdvect(anomaly: any, coastalAnomaly: any, isLand: any, lat: any, cosLat: any, hE: number, fE: number, retro: number, cellKm: number, cW: number, cH: number) {
        if (!cadvKernel || !validGridCl(cW, cH))
            return false;
        const kernel = cadvKernel;
        try {
            const { memory, cadv_prepare, cadv_buffer, cadv_run } = kernel;
            const n = cW * cH;
            if (!cadv_prepare(cW, cH))
                return false;
            const west = new Float64Array(cH), kNeg = new Float64Array(cH), kPos = new Float64Array(cH);
            for (let y = 0; y < cH; y++) {
                const al = Math.abs(lat[y]);
                const westerly = retro * Math.tanh((al - hE) / 7) * Math.tanh((fE - al) / 8);
                west[y] = westerly;
                const base = cellKm * Math.max(0.05, cosLat[y]);
                kNeg[y] = Math.exp(-base / (390 + 220 * (1 - westerly)));
                kPos[y] = Math.exp(-base / (390 + 220 * (1 + westerly)));
            }
            new Float32Array(memory.buffer, (cadv_buffer(0) >>> 0), n).set(anomaly);
            new Float32Array(memory.buffer, (cadv_buffer(1) >>> 0), n).set(coastalAnomaly);
            new Uint8Array(memory.buffer, (cadv_buffer(2) >>> 0), n).set(isLand);
            new Float64Array(memory.buffer, (cadv_buffer(3) >>> 0), cH).set(west);
            new Float64Array(memory.buffer, (cadv_buffer(4) >>> 0), cH).set(kNeg);
            new Float64Array(memory.buffer, (cadv_buffer(5) >>> 0), cH).set(kPos);
            cadv_run(Math.exp(-cellKm / 440));
            coastalAnomaly.set(new Float32Array(memory.buffer, (cadv_buffer(1) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (cadvKernel === kernel) bindCoastAdvectFallback(); }); return false; }
    }
    // 逐季温度场（simulate 季节循环内拆出）：逐行常量含 tanh/exp 由 JS 预算（Rust 路径）或行内现算（JS 路径）；
    // normalAdjustment 经 normAt 回调复用 simulate 闭包（Rust 路径不走回调，改预算 upwindRidge）。
    function temperatureSeasonJs(T: any, seaBreeze: any, T0ann: any, first: boolean, normAt: any, isLand: any, lakeCover: any, continW: any, continS: any, coastalAnomaly: any, anomaly: any, fetchEastSea: any, fetchWestSea: any, coastLand: any, coastReach: any, annualAir: any, Qs: any, Qprev: any, Qann: any, lat: any, declSeason: number, seasonResponse: number, hE: number, tempBias: number, fluxTerm: number, cW: number, cH: number) {
        for (let y = 0; y < cH; y++) {
            const al = Math.abs(lat[y]), ta = annualAir[y];
            const seasonPhase = declSeason * Math.tanh(lat[y] / 9) / EARTH_TILT;
            const oceanWinter = 5.5 * Math.exp(-Math.pow((al - 51) / 12, 2)) * (1 - 0.65 * seasonPhase);
            const moistLowland = 2.8 * Math.exp(-Math.pow((al - 32) / 10, 2));
            const inversion = 5.5 * Math.exp(-Math.pow((al - hE + 13) / 11, 2));
            const seasonal = seasonResponse * (1 + 0.4 * smoothstepSim(42, 64, al) * (1 - smoothstepSim(72, 88, al))) * (0.6 + 0.4 * smoothstepSim(10, 30, al));
            const summerIce = 1 - 0.5 * smoothstepSim(66, 82, al);
            const tropicalLand = 1.5 * smoothstepSim(2, 12, al) * (1 - smoothstepSim(18, 35, al));
            const continentalCooling = 4 * smoothstepSim(25, 45, al) * (1 - smoothstepSim(55, 70, al)) + 2 * smoothstepSim(62, 80, al);
            const iceAlbedo = 2.5 * smoothstepSim(-9, -15, ta);
            const qL = 0.62 * Qs[y] + 0.38 * Qprev[y], qO = 0.35 * Qs[y] + 0.65 * Qprev[y];
            const dq = qL - Qann[y], oceanSwing = 0.036 * seasonResponse * (qO - Qann[y]);
            const landResponse = seasonal * (dq > 0 ? summerIce : 1) * 0.18 * dq;
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                // 离岸格按附近海岸带的热容量估计陆海温差；陆格使用当地实际大陆度。
                const continentality = isLand[i] ? (dq < 0 ? continW[i] : continS[i]) : 0.15;
                const landSwing = (1 - lakeCover[i]) * (0.36 + 0.6 * continentality) * landResponse + lakeCover[i] * oceanSwing;
                const contrast = landSwing - oceanSwing;
                const breeze = coastReach[i] * Math.max(-7, Math.min(7, contrast * 0.75));
                seaBreeze[i] = breeze;
                let t: any;
                if (isLand[i]) {
                  const onshoreMix = Math.max(0, breeze) * 0.055;
                  t = ta + landSwing - onshoreMix * contrast + coastalAnomaly[i] + tropicalLand - continentalCooling * continW[i] - iceAlbedo;
                } else {
                  const offshoreMix = Math.max(0, -breeze) * 0.016;
                  t = ta + oceanSwing + offshoreMix * contrast + anomaly[i];
                  if (t < -1.8) t = -1.8 + 0.55 * (t + 1.8);
                }
                const shore = coastLand[i];
                if (shore >= 0 && shore < cW * cH) {
                  const east = fetchEastSea[shore], west = fetchWestSea[shore];
                  const coolSea = Math.min(1, Math.max(0, 0.28 - coastalAnomaly[i] / 2));
                  t += west * oceanWinter - moistLowland * east - west * coolSea * inversion;
                }
                const referenceT = t - tempBias - fluxTerm;
                const norm = normAt(y, i, Math.max(-2, Math.min(2, (referenceT - 12) / 20)));
                t += 0.85 * Math.max(-9, Math.min(9, norm));
                T[i] = t;
                if (first)
                    T0ann[i] = 0;
                T0ann[i] += t / 4;
            }
        }
    }
    let tempKernel: any = null;
    function bindTemperature(instance: WebAssembly.Instance | null | undefined) {
        const extempKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!extempKernel || !extempKernel['memory'] || ['temp_buffer','temp_prepare','temp_run'].some(n => typeof extempKernel[n] !== 'function')) { bindTemperatureFallback(); return; }
        tempKernel = extempKernel;
        registerWasmTrapCl(extempKernel, () => { if (tempKernel === extempKernel) bindTemperatureFallback(); });
    }
    function bindTemperatureFallback() {
        tempKernel = null;
    }
    function temperatureSeason(T: any, seaBreeze: any, T0ann: any, first: boolean, season: number, tilt: number, isLand: any, lakeCover: any, continW: any, continS: any, coastalAnomaly: any, anomaly: any, coastLand: any, coastReach: any, distOcean: any, distLand: any, eC: any, regionalLand: any, fetchEastSea: any, fetchWestSea: any, fetchEquatorSea: any, fetchEastLee: any, fetchWestLee: any, normalBands: any, annualAir: any, Qs: any, Qprev: any, Qann: any, lat: any, declSeason: number, seasonResponse: number, hE: number, cellKm: number, tempBias: number, fluxTerm: number, cW: number, cH: number) {
        if (!tempKernel || !validGridCl(cW, cH))
            return false;
        const kernel = tempKernel;
        try {
            const { memory, temp_prepare, temp_buffer, temp_run } = kernel;
            const n = cW * cH;
            if (!temp_prepare(cW, cH))
                return false;
            const ROWP = 12, rc = new Float64Array(cH * ROWP), tiltRatio = Math.min(1.55, tilt / EARTH_TILT);
            for (let y = 0; y < cH; y++) {
                const al = Math.abs(lat[y]), ta = annualAir[y];
                const hemisphere = Math.tanh(lat[y] / 9);
                const seasonPhase = declSeason * hemisphere / EARTH_TILT;
                const oceanWinter = 5.5 * Math.exp(-Math.pow((al - 51) / 12, 2)) * (1 - 0.65 * seasonPhase);
                const moistLowland = 2.8 * Math.exp(-Math.pow((al - 32) / 10, 2));
                const inversion = 5.5 * Math.exp(-Math.pow((al - hE + 13) / 11, 2));
                const seasonal = seasonResponse * (1 + 0.4 * smoothstepSim(42, 64, al) * (1 - smoothstepSim(72, 88, al))) * (0.6 + 0.4 * smoothstepSim(10, 30, al));
                const summerIce = 1 - 0.5 * smoothstepSim(66, 82, al);
                const tropicalLand = 1.5 * smoothstepSim(2, 12, al) * (1 - smoothstepSim(18, 35, al));
                const continentalCooling = 4 * smoothstepSim(25, 45, al) * (1 - smoothstepSim(55, 70, al)) + 2 * smoothstepSim(62, 80, al);
                const iceAlbedo = 2.5 * smoothstepSim(-9, -15, ta);
                const qL = 0.62 * Qs[y] + 0.38 * Qprev[y], qO = 0.35 * Qs[y] + 0.65 * Qprev[y];
                const dq = qL - Qann[y], oceanSwing = 0.036 * seasonResponse * (qO - Qann[y]);
                const landResponse = seasonal * (dq > 0 ? summerIce : 1) * 0.18 * dq;
                const warm = (season === 1 ? 1 : season === 3 ? -1 : 0) * hemisphere * tiltRatio;
                const spring = (season === 0 ? 1 : season === 2 ? -1 : 0) * hemisphere * tiltRatio;
                const o = y * ROWP;
                rc[o] = ta; rc[o + 1] = oceanWinter; rc[o + 2] = moistLowland; rc[o + 3] = inversion;
                rc[o + 4] = landResponse; rc[o + 5] = oceanSwing; rc[o + 6] = tropicalLand;
                rc[o + 7] = continentalCooling; rc[o + 8] = iceAlbedo; rc[o + 9] = warm; rc[o + 10] = spring;
                rc[o + 11] = dq < 0 ? 1 : 0;
            }
            const bands = new Float64Array(cH * 4), ridge = new Float64Array(n);
            for (let y = 0; y < cH; y++)
                for (let k = 0; k < 4; k++)
                    bands[y * 4 + k] = normalBands[y][k];
            for (let i = 0; i < n; i++) {
                const j = coastLand[i];
                if (j >= 0 && j < n) {
                    const b = normalBands[(i / cW) | 0];
                    ridge[i] = Math.log1p((b[2] * fetchWestLee[j] + b[0] * fetchEastLee[j]) / 650);
                }
            }
            const buf = () => memory.buffer;
            new Float32Array(buf(), (temp_buffer(2) >>> 0), n).set(T0ann);
            new Uint8Array(buf(), (temp_buffer(3) >>> 0), n).set(isLand);
            new Float32Array(buf(), (temp_buffer(4) >>> 0), n).set(lakeCover);
            new Float32Array(buf(), (temp_buffer(5) >>> 0), n).set(continW);
            new Float32Array(buf(), (temp_buffer(6) >>> 0), n).set(continS);
            new Float32Array(buf(), (temp_buffer(7) >>> 0), n).set(coastalAnomaly);
            new Float32Array(buf(), (temp_buffer(8) >>> 0), n).set(anomaly);
            new Int32Array(buf(), (temp_buffer(9) >>> 0), n).set(coastLand);
            new Float32Array(buf(), (temp_buffer(10) >>> 0), n).set(coastReach);
            new Float32Array(buf(), (temp_buffer(11) >>> 0), n).set(distOcean);
            new Float32Array(buf(), (temp_buffer(12) >>> 0), n).set(distLand);
            new Float32Array(buf(), (temp_buffer(13) >>> 0), n).set(eC);
            new Float32Array(buf(), (temp_buffer(14) >>> 0), n).set(regionalLand);
            new Float32Array(buf(), (temp_buffer(15) >>> 0), n).set(fetchEastSea);
            new Float32Array(buf(), (temp_buffer(16) >>> 0), n).set(fetchWestSea);
            new Float32Array(buf(), (temp_buffer(17) >>> 0), n).set(fetchEquatorSea);
            new Float32Array(buf(), (temp_buffer(18) >>> 0), n).set(fetchEastLee);
            new Float32Array(buf(), (temp_buffer(19) >>> 0), n).set(fetchWestLee);
            new Float64Array(buf(), (temp_buffer(20) >>> 0), cH * ROWP).set(rc);
            new Float64Array(buf(), (temp_buffer(21) >>> 0), cH * 4).set(bands);
            new Float64Array(buf(), (temp_buffer(22) >>> 0), n).set(ridge);
            new Float64Array(buf(), (temp_buffer(23) >>> 0), 32).set(TEMP_NORMAL);
            temp_run(first ? 1 : 0, cellKm, tempBias, fluxTerm);
            T.set(new Float32Array(buf(), (temp_buffer(0) >>> 0), n));
            seaBreeze.set(new Float32Array(buf(), (temp_buffer(1) >>> 0), n));
            T0ann.set(new Float32Array(buf(), (temp_buffer(2) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (tempKernel === kernel) bindTemperatureFallback(); }); return false; }
    }
    // 逐季气压场 Pp（simulate 季节循环内拆出）：四项纬带高斯 exp 由 JS 兜底原样、Rust 直算（容差验收）。
    function pressureFieldsJs(Pp: any, thB: any, lat: any, itczArr: any, itczBase: number, itczMix: any, hE: number, fE: number, cW: number, cH: number) {
for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]), ap = Math.abs(ph);
                const p0 = 1011 - 5 * Math.exp(-Math.pow(ph / 8, 2)) + 10 * Math.exp(-Math.pow((ap - hE) / 9, 2)) - 11 * Math.exp(-Math.pow((ap - fE) / 9, 2)) + 9 * Math.exp(-Math.pow((ap - 90) / 14, 2));
                Pp[y * cW + x] = p0 + thB[y * cW + x];
            }
    }
    let pressKernel: any = null;
    function bindPressure(instance: any) {
        const expressKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!expressKernel || !expressKernel.memory || ['press_buffer','press_prepare','press_run'].some(n => typeof expressKernel[n] !== 'function')) { bindPressureFallback(); return; }
        pressKernel = expressKernel;
        registerWasmTrapCl(expressKernel, () => { if (pressKernel === expressKernel) bindPressureFallback(); });
    }
    function bindPressureFallback() {
        pressKernel = null;
    }
    function pressureFields(Pp: any, thB: any, lat: any, itczArr: any, itczBase: number, itczMix: any, hE: number, fE: number, cW: number, cH: number) {
        if (!pressKernel || !validGridCl(cW, cH))
            return false;
        const kernel = pressKernel;
        try {
            const { memory, press_prepare, press_buffer, press_run } = kernel;
            const n = cW * cH;
            if (!press_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, (press_buffer(1) >>> 0), n).set(thB);
            new Float32Array(memory.buffer, (press_buffer(2) >>> 0), cH).set(lat);
            new Float32Array(memory.buffer, (press_buffer(3) >>> 0), cW).set(itczArr);
            new Float32Array(memory.buffer, (press_buffer(4) >>> 0), cH).set(itczMix);
            press_run(hE, fE, itczBase);
            Pp.set(new Float32Array(memory.buffer, (press_buffer(0) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (pressKernel === kernel) bindPressureFallback(); }); return false; }
    }
    // 逐季风场（simulate 季节循环内拆出）：三圈环流+梯度风+越赤道气流，sin/cos/tanh/exp 直算（容差验收）。
    function windFieldsJs(u: any, v: any, seaBreeze: any, Pp: any, rowPressure: any, lat: any, cosLat: any, regionalLand: any, fetchEquatorSea: any, fetchEquatorDeepSea: any, coastX: any, coastY: any, itczArr: any, itczBase: number, itczMix: any, declSeason: number, declPrev: number, cellKm: number, hE: number, fE: number, retro: number, cW: number, cH: number) {
for (let y = 0; y < cH; y++) {
            const dxKm = cellKm * Math.max(0.08, cosLat[y]);
            // 科氏偏转随纬度连续变化（赤道处为 0），不在赤道两侧突然翻转
            const defl = -retro * 45 * D2RSim * Math.max(-1, Math.min(1, lat[y] / 12));
            const cd = Math.cos(defl), sd = Math.sin(defl);
            for (let x = 0; x < cW; x++) {
                const ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]), ap = Math.abs(ph), sg = ph >= 0 ? 1 : -1;
                let u0: any, v0: any;
                // 三圈环流：各圈交界处风速连续（信风在副高处平滑减弱到 0，再接西风带）
                if (ap < hE) {
                    const t = ap / hE;
                    u0 = -6 * (0.5 + 0.5 * Math.sin(Math.PI * t)) * (1 - smoothstepSim(0.62, 1, t));
                    v0 = -sg * 3.2 * Math.sin(Math.PI * t);
                }
                else if (ap < fE) {
                    const t = (ap - hE) / (fE - hE);
                    u0 = 9 * Math.sin(Math.PI * t);
                    v0 = sg * 1.6 * Math.sin(Math.PI * t);
                }
                else {
                    const t = Math.min(1, (ap - fE) / (90 - fE));
                    u0 = -4 * Math.sin(Math.PI * t);
                    v0 = -sg * 1.5 * Math.sin(Math.PI * t);
                }
                u0 *= retro;
                const i = y * cW + x;
                const gx = (Pp[y * cW + (x + 1) % cW] - Pp[y * cW + (x - 1 + cW) % cW]) / (2 * dxKm);
                const gy = y > 0 && y < cH - 1 ? (Pp[i - cW] - Pp[i + cW] - rowPressure[y - 1] + rowPressure[y + 1]) / (2 * cellKm) : 0;
                const ax = -gx * 200, ay = -gy * 200;
                const rx = ax * cd - ay * sd, ry = ax * sd + ay * cd;
                const hemi = Math.tanh(lat[y] / 9), al = Math.abs(lat[y]);
                const poleRow = Math.max(0, Math.min(cH - 1, y - Math.round(hemi * 850 / cellKm)));
                const thermalLow = regionalLand[poleRow * cW + x];
                const summerContrast = (declSeason + 0.18 * declPrev) * hemi / EARTH_TILT;
                const tropicalBelt = Math.exp(-Math.pow((al - hE + 12) / 16, 2));
                const equatorAir = 0.5 * (fetchEquatorSea[i] + fetchEquatorDeepSea[i]);
                const crossFlow = 10 * summerContrast * tropicalBelt * thermalLow * equatorAir;
                u[i] = u0 + rx + seaBreeze[i] * coastX[i] + retro * 0.90 * crossFlow;
                v[i] = v0 + ry + seaBreeze[i] * coastY[i] + hemi * 0.85 * crossFlow;
                seaBreeze[i] += crossFlow;
            }
        }
    }
    let windKernel: any = null;
    function bindWind(instance: any) {
        const exwindKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exwindKernel || !exwindKernel.memory || ['wind_buffer','wind_prepare','wind_run'].some(n => typeof exwindKernel[n] !== 'function')) { bindWindFallback(); return; }
        windKernel = exwindKernel;
        registerWasmTrapCl(exwindKernel, () => { if (windKernel === exwindKernel) bindWindFallback(); });
    }
    function bindWindFallback() {
        windKernel = null;
    }
    function windFields(u: any, v: any, seaBreeze: any, Pp: any, rowPressure: any, lat: any, cosLat: any, regionalLand: any, fetchEquatorSea: any, fetchEquatorDeepSea: any, coastX: any, coastY: any, itczArr: any, itczBase: number, itczMix: any, declSeason: number, declPrev: number, cellKm: number, hE: number, fE: number, retro: number, cW: number, cH: number) {
        if (!windKernel || !validGridCl(cW, cH))
            return false;
        const kernel = windKernel;
        try {
            const { memory, wind_prepare, wind_buffer, wind_run } = kernel;
            const n = cW * cH;
            if (!wind_prepare(cW, cH))
                return false;
            const buf = () => memory.buffer;
            new Float32Array(buf(), (wind_buffer(2) >>> 0), n).set(seaBreeze);
            new Float32Array(buf(), (wind_buffer(3) >>> 0), n).set(Pp);
            new Float32Array(buf(), (wind_buffer(4) >>> 0), cH).set(rowPressure);
            new Float32Array(buf(), (wind_buffer(5) >>> 0), cH).set(lat);
            new Float32Array(buf(), (wind_buffer(6) >>> 0), cH).set(cosLat);
            new Float32Array(buf(), (wind_buffer(7) >>> 0), n).set(regionalLand);
            new Float32Array(buf(), (wind_buffer(8) >>> 0), n).set(fetchEquatorSea);
            new Float32Array(buf(), (wind_buffer(9) >>> 0), n).set(fetchEquatorDeepSea);
            new Float32Array(buf(), (wind_buffer(10) >>> 0), n).set(coastX);
            new Float32Array(buf(), (wind_buffer(11) >>> 0), n).set(coastY);
            new Float32Array(buf(), (wind_buffer(12) >>> 0), cW).set(itczArr);
            new Float32Array(buf(), (wind_buffer(13) >>> 0), cH).set(itczMix);
            wind_run(declSeason, declPrev, cellKm, hE, fE, retro, itczBase);
            u.set(new Float32Array(buf(), (wind_buffer(0) >>> 0), n));
            v.set(new Float32Array(buf(), (wind_buffer(1) >>> 0), n));
            seaBreeze.set(new Float32Array(buf(), (wind_buffer(2) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (windKernel === kernel) bindWindFallback(); }); return false; }
    }
    // ITCZ（simulate 内拆出）：加权核（逐经度 exp 加权）入 Rust、平滑+摆动尾段留 JS；JS 全函数为兜底。
    function itczOfJs(T: any, s: number, isLand: any, cosLat: any, lat: any, declSeason: number, itczN: any, seasonalNoise: number, cW: number, cH: number) {
        const base = 0.45 * declSeason, out = new Float32Array(cW), lim = Math.abs(declSeason) * 1.05 + 4;
        for (let x = 0; x < cW; x++) {
            let tmax = -1e9;
            for (let y = 0; y < cH; y++)
                if (Math.abs(lat[y]) <= 32) {
                    const t = T[y * cW + x];
                    if (t > tmax)
                        tmax = t;
                }
            let sw = 0, sl = 0, lw = 0;
            for (let y = 0; y < cH; y++) {
                const la = lat[y];
                if (Math.abs(la) > 32)
                    continue;
                const i = y * cW + x;
                const w = Math.exp((T[i] - tmax) / 2.5) * cosLat[y];
                sw += w;
                sl += w * la;
                lw += w * isLand[i];
            }
            const lt = sw > 0 ? sl / sw : base, land = sw > 0 ? lw / sw : 0;
            // 海上辐合带贴近基准位置，陆上随热低压明显偏移
            out[x] = base + (0.3 + 0.7 * land) * (lt - base);
        }
        let a = out;
        const R = Math.max(2, Math.round(cW / 64));
        for (let p = 0; p < 2; p++) {
            const b = new Float32Array(cW);
            let acc = 0;
            for (let k = -R; k <= R; k++)
                acc += a[(k + cW) % cW];
            for (let x = 0; x < cW; x++) {
                b[x] = acc / (2 * R + 1);
                acc += a[(x + R + 1) % cW] - a[(x - R + cW) % cW];
            }
            a = b;
        }
        for (let x = 0; x < cW; x++) {
            const phase = s * seasonalNoise;
            const wig = 3.5 * itczN(x / cW * 6, phase * 3.1) + 1.5 * itczN(x / cW * 17, 40 + phase);
            a[x] = Math.max(-lim, Math.min(lim, a[x] + wig)) - base;
        }
        (a as any).base = base;
        return a; // 存的是相对基准纬度的偏移
    }
    function itczTailJs(a: any, s: number, base: number, lim: number, itczN: any, seasonalNoise: number, cW: number) {
        const R = Math.max(2, Math.round(cW / 64));
        for (let p = 0; p < 2; p++) {
            const b = new Float32Array(cW);
            let acc = 0;
            for (let k = -R; k <= R; k++)
                acc += a[(k + cW) % cW];
            for (let x = 0; x < cW; x++) {
                b[x] = acc / (2 * R + 1);
                acc += a[(x + R + 1) % cW] - a[(x - R + cW) % cW];
            }
            a = b;
        }
        for (let x = 0; x < cW; x++) {
            const phase = s * seasonalNoise;
            const wig = 3.5 * itczN(x / cW * 6, phase * 3.1) + 1.5 * itczN(x / cW * 17, 40 + phase);
            a[x] = Math.max(-lim, Math.min(lim, a[x] + wig)) - base;
        }
        (a as any).base = base;
        return a; // 存的是相对基准纬度的偏移
    }
    let itczKernel: any = null;
    function bindItcz(instance: any) {
        const exitczKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exitczKernel || !exitczKernel.memory || ['itcz_buffer','itcz_prepare','itcz_run'].some(n => typeof exitczKernel[n] !== 'function')) { bindItczFallback(); return; }
        itczKernel = exitczKernel;
        registerWasmTrapCl(exitczKernel, () => { if (itczKernel === exitczKernel) bindItczFallback(); });
    }
    function bindItczFallback() {
        itczKernel = null;
    }
    function itczCore(out: any, T: any, isLand: any, cosLat: any, lat: any, base: number, cW: number, cH: number) {
        if (!itczKernel || !validGridCl(cW, cH))
            return false;
        const kernel = itczKernel;
        try {
            const { memory, itcz_prepare, itcz_buffer, itcz_run } = kernel;
            if (!itcz_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, (itcz_buffer(1) >>> 0), cW * cH).set(T);
            new Uint8Array(memory.buffer, (itcz_buffer(2) >>> 0), cW * cH).set(isLand);
            new Float32Array(memory.buffer, (itcz_buffer(3) >>> 0), cH).set(cosLat);
            new Float32Array(memory.buffer, (itcz_buffer(4) >>> 0), cH).set(lat);
            itcz_run(base);
            out.set(new Float32Array(memory.buffer, (itcz_buffer(0) >>> 0), cW));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (itczKernel === kernel) bindItczFallback(); }); return false; }
    }
    // 降水蒸发预备段（simulate 季节循环内拆出）：evap/background/rateB/M 逐格计算，cl 的 simplex 调用留 JS。
    function precipEvapJs(M: any, evap: any, rateB: any, background: any, T: any, u: any, v: any, Pp: any, anomaly: any, isLand: any, lakeCover: any, distOcean: any, eC: any, lat: any, itczArr: any, itczBase: number, itczMix: any, itczWidth: any, itczN: any, phase: number, hE: number, fE: number, cW: number, cH: number) {
for (let y = 0; y < cH; y++) {
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x, ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]);
                if (!isLand[i]) {
                  // 暖流维持海气湿差，冷流抑制蒸发；风速决定水汽交换的强弱。
                  const exchange = 0.89 + 0.025 * Math.min(12, Math.hypot(u[i], v[i]));
                  evap[i] = Math.max(0.1, Math.min(1.35, (T[i] + 7) / 34)) * (1 + 0.045 * anomaly[i]) * exchange;
                } else if (lakeCover[i]) {
                  evap[i] = lakeCover[i] * Math.max(0, Math.min(0.045, (T[i] + 3) * 0.0015));
                } else {
                  // 与 Rust evap.rs 对齐：无湖陆格显式清零，避免复用旧缓冲残留值。
                  evap[i] = 0;
                }
                // 辐合带降水强度沿经度起伏（云团、对流簇），雨带不再是一条均匀的直带
                const cl = 1 + 0.38 * itczN(x / cW * 11 + phase * 5.3, y / cH * 5) + 0.15 * itczN(x / cW * 31, y / cH * 13 + 9);
                const convergence = Math.exp(-Math.pow(ph / itczWidth[x], 2));
                const storm = Math.exp(-Math.pow((Math.abs(ph) - (hE + fE) * 0.5) / 14, 2));
                // 单一季节风场无法解析逐日天气；保留锋面和热带对流的水汽交换。
                // 距海、地形和冷空气可容纳的水汽共同限制内陆背景雨雪。
                let reach = 1;
                if (isLand[i])
                  reach = distOcean[i] >= 1e9 ? 0 : 0.28 + 0.72 / (1 + distOcean[i] / 1000 + Math.max(0, eC[i]) / 3000);
                const capacity = Math.min(1.45, Math.max(0.18, (T[i] + 25) / 42));
                const polarSnow = 24 * smoothstepSim(fE + 5, 80, Math.abs(lat[y]));
                background[i] = ((24 + 160 * convergence * cl + 84 * storm) * capacity + polarSnow) * reach;
                let r = 0.02 + 0.13 * cl * convergence + 0.0045 * Math.max(0, 1011 - Pp[i]);
                r *= Math.max(0.22, Math.min(1, 1 - Math.max(0, Pp[i] - 1014) * 0.06));
                if (isLand[i] && T[i] > 12)
                    r += 0.03 * Math.min(1, (T[i] - 12) / 14); // 夏季对流
                r *= 1 - 0.4 * smoothstepSim(-6, -14, T[i]);
                rateB[i] = r;
                M[i] = evap[i];
            }
        }
    }
    let evapKernel: any = null;
    function bindPrecipEvap(instance: any) {
        const exevapKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exevapKernel || !exevapKernel.memory || ['evap_buffer','evap_prepare','evap_run'].some(n => typeof exevapKernel[n] !== 'function')) { bindPrecipEvapFallback(); return; }
        evapKernel = exevapKernel;
        registerWasmTrapCl(exevapKernel, () => { if (evapKernel === exevapKernel) bindPrecipEvapFallback(); });
    }
    function bindPrecipEvapFallback() {
        evapKernel = null;
    }
    function precipEvap(M: any, evap: any, rateB: any, background: any, T: any, u: any, v: any, Pp: any, anomaly: any, isLand: any, lakeCover: any, distOcean: any, eC: any, lat: any, itczArr: any, itczBase: number, itczMix: any, itczWidth: any, itczN: any, phase: number, hE: number, fE: number, cW: number, cH: number) {
        if (!evapKernel || !validGridCl(cW, cH))
            return false;
        const n = cW * cH;
        // 外部噪声回调 itczN 放在 WASM try 之外，避免非 WASM 异常误卸载内核。
        const cl = new Float64Array(n);
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++)
                cl[y * cW + x] = 1 + 0.38 * itczN(x / cW * 11 + phase * 5.3, y / cH * 5) + 0.15 * itczN(x / cW * 31, y / cH * 13 + 9);
        const kernel = evapKernel;
        try {
            const { memory, evap_prepare, evap_buffer, evap_run } = kernel;
            if (!evap_prepare(cW, cH))
                return false;
            const buf = () => memory.buffer;
            new Float32Array(buf(), (evap_buffer(4) >>> 0), n).set(T);
            new Float32Array(buf(), (evap_buffer(5) >>> 0), n).set(u);
            new Float32Array(buf(), (evap_buffer(6) >>> 0), n).set(v);
            new Float32Array(buf(), (evap_buffer(7) >>> 0), n).set(Pp);
            new Float32Array(buf(), (evap_buffer(8) >>> 0), n).set(anomaly);
            new Uint8Array(buf(), (evap_buffer(9) >>> 0), n).set(isLand);
            new Float32Array(buf(), (evap_buffer(10) >>> 0), n).set(lakeCover);
            new Float32Array(buf(), (evap_buffer(11) >>> 0), n).set(distOcean);
            new Float32Array(buf(), (evap_buffer(12) >>> 0), n).set(eC);
            new Float32Array(buf(), (evap_buffer(13) >>> 0), cH).set(lat);
            new Float32Array(buf(), (evap_buffer(14) >>> 0), cW).set(itczArr);
            new Float32Array(buf(), (evap_buffer(15) >>> 0), cH).set(itczMix);
            new Float32Array(buf(), (evap_buffer(16) >>> 0), cW).set(itczWidth);
            new Float64Array(buf(), (evap_buffer(17) >>> 0), n).set(cl);
            evap_run(hE, fE, itczBase);
            evap.set(new Float32Array(buf(), (evap_buffer(0) >>> 0), n));
            rateB.set(new Float32Array(buf(), (evap_buffer(1) >>> 0), n));
            background.set(new Float32Array(buf(), (evap_buffer(2) >>> 0), n));
            M.set(new Float32Array(buf(), (evap_buffer(3) >>> 0), n));
            return true;
        } catch (e) { poisonWasmCl(kernel, () => { if (evapKernel === kernel) bindPrecipEvapFallback(); }); return false; }
    }
    // 降水终算段（simulate 季节循环内拆出）：海岸链闸门 + RAIN 归一订正 + 过境天气瞬时降水，exp/pow 直算（容差验收）。
    function precipFinalJs(pr: any, passing: any, weightsByCell: any, normAt: any, s: number, rain: any, background: any, isLand: any, coastLand: any, distLand: any, distOcean: any, eC: any, _regionalLand: any, coastalAnomaly: any, seaBreeze: any, windSea: any, T: any, Pp: any, u: any, v: any, contin: any, fetchEastSea: any, fetchWestSea: any, fetchEquatorSea: any, fetchEastLee: any, fetchWestLee: any, influence: any, transient: any, latArr: any, itczArr: any, itczBase: number, itczMix: any, normalBands: any, declSeason: number, tilt: number, cellKm: number, moisture: number, vapourGain: number, extraMoisture: number, hE: number, fE: number, cW: number, cH: number) {
        const pathValues = new Float64Array(20);
for (let y = 0; y < cH; y++) {
          const lat = latArr[y], al = Math.abs(lat), warm = (declSeason / 23.44) * Math.tanh(lat / 9);
          const summer = Math.max(0, Math.min(1, warm)), winter = Math.max(0, Math.min(1, -warm));
          for (let x = 0; x < cW; x++) {
            const i = y * cW + x, shore = coastLand[i];
            const beltLatitude = Math.abs(lat - .65 * (itczBase + itczArr[x] * itczMix[y]));
            const highBelt = Math.exp(-Math.pow((beltLatitude - hE + 4) / 13, 2));
            const dryWest = Math.exp(-Math.pow((beltLatitude - hE + 3 - 7 * warm) / 15, 2));
            const moistEast = Math.exp(-Math.pow((beltLatitude - hE - 1) / 15, 2));
            const equatorial = Math.exp(-Math.pow(beltLatitude / 12, 2));
            const westWind = smoothstepSim(hE - 4, hE + 10, beltLatitude);
            const coastalMix = isLand[i] ? 1 : shore < 0 ? 0 : Math.max(0, 1 - distLand[i] / (3 * cellKm));
            // 此处的输送场为无量纲通量。海陆分别按一季有效输送量折合毫米。
            const rainMm = rain[i] * (14400 - 2000 * coastalMix);
            let mm = (rainMm > 900 ? 900 + (rainMm - 900) * 0.4 : rainMm) + background[i];
            if (shore >= 0 && shore < cW * cH) {
                const marineRain = mm;
                const east = fetchEastSea[shore], west = fetchWestSea[shore], south = fetchEquatorSea[shore];
                const onshore = Math.max(east, south * (0.28 + 0.72 * summer));
                const lee = westWind * fetchWestLee[shore] + (1 - westWind) * fetchEastLee[shore];
                const subsidence = 1 - 0.85 * highBelt * (1 - onshore);
                const coldMargin = Math.min(1, 1.85 * west) * dryWest * (1 - 0.85 * east) * (1 - 0.87 * winter);
                const shadow = 0.22 + 0.78 / (1 + lee / 550);
                mm *= subsidence * (1 - 0.95 * coldMargin) * shadow;
                // Warm boundary currents supply fronts even outside summer. On equator-facing
                // shores, marine inflow grows with the measured seasonal land/sea wind.
                const warmSea = Math.max(0.55, Math.min(1.35, 1 + coastalAnomaly[i] * 0.07));
                const seasonalInflow = summer * Math.min(1, Math.max(0, seaBreeze[i]) / 2 + 0.3);
                const easternAir = moistEast * east * (130 + 145 * summer + 60 * winter)
                    / (1 + Math.max(0, fetchWestLee[shore] - 350) * westWind / 530);
                const tropicalFetch = Math.exp(-Math.pow((al - hE + 12) / 11, 2));
                const moistureSource = easternAir + tropicalFetch * south * south *
                    (95 + 1360 * seasonalInflow) * Math.max(0.15, 1 - 0.38 * Math.max(0, -coastalAnomaly[shore]));
                mm += warmSea * moistureSource + equatorial * (0.38 * mm + 115 * east);
                mm = coastalMix * mm + (1 - coastalMix) * marineRain;
                const norm = normAt(y, i, Math.log((mm + 20) / 180));
                const b = normalBands[y], spring = (s === 0 ? 1 : s === 2 ? -1 : 0) * Math.tanh(lat / 9) * tilt / EARTH_TILT;
                moistureTerms(pathValues, influence, shore, b[0], b[1], b[2], warm, spring);
                let route = 0;
                for (let j = 0; j < MOISTURE_PATH.length; j++) route += pathValues[j] * MOISTURE_PATH[j];
                const factor = 0.9 * Math.max(-2.2, Math.min(2.2, norm)) +
                    coastalMix * (0.19 + 0.93 * Math.max(-1.7, Math.min(1.7, route)));
                mm = Math.max(0, (mm + 12) * Math.exp(factor) - 12);
                // A current can cool and stabilise nearshore air at the same time as a
                // high upwind divide cuts off continental moisture. Both gates must be open.
                const tradeInversion = Math.exp(-Math.pow((al - hE + 12) / 15, 2)) *
                    Math.min(1, 2 * west) * Math.max(0, Math.min(1, -coastalAnomaly[shore] / 1.3)) *
                    Math.min(1, Math.max(fetchEastLee[shore] / 1400, influence[6][shore]));
                const westerlyLee = smoothstepSim(hE + 6, hE + 17, al) *
                    Math.min(1.5, Math.max(0, fetchWestLee[shore] - 350) / 1150);
                const moistInflow = Math.max(0, seaBreeze[i]) / (2.5 + Math.abs(seaBreeze[i]));
                const plateauLift = Math.min(1.5, influence[4][shore]) * influence[3][shore];
                const deepLowland = Math.min(1, distOcean[shore] / 950) /
                    (1 + Math.max(0, eC[shore]) / 600 + fetchEastLee[shore] / 550);
                mm = mm * Math.exp(-coastalMix * (3.4 * tradeInversion + 1.25 * westerlyLee)) +
                    coastalMix * (360 * b[0] * deepLowland * Math.sqrt(east) +
                    480 * b[1] * summer * moistInflow * Math.max(east, south) * plateauLift);

            }
            pr[i] = mm * moisture;
            if (shore >= 0 && shore < cW * cH) {
                const u0=u[i], v0=v[i], speed=3+Math.hypot(u0,v0);
                let vapour=0, weights=0;
                for(let d=0;d<8;d++){const [dx,dy]=transient.dirs[d];
                    const w=1+.85*(-dx*u0+dy*v0)/(speed*(dx&&dy?Math.SQRT2:1));
                    vapour+=w*transient.fields[d][shore]; weights+=w;
                }
                const ph=lat-(itczBase + itczArr[x] * itczMix[y]), conv=Math.exp(-((ph/15)**2));
                const front=Math.exp(-(((Math.abs(ph)-(hE+fE)/2)/16)**2));
                const capacity=Math.max(.10,Math.min(1.5,(T[i]+14)/30));
                const inflow=summer*Math.max(0,seaBreeze[i])/(2+Math.abs(seaBreeze[i]));
                const fallingAir=Math.min(.85,highBelt*Math.max(0,(Pp[i]-1009)/10));
                const marineStability = 1-.75*dryWest*Math.min(1,fetchWestSea[shore]*1.8)*
                    Math.min(1,Math.max(0,-coastalAnomaly[shore]/2));
                const transientMm=(150+830*conv+370*front+340*inflow)*capacity*
                    Math.pow(vapour/weights,.78)*(1-.82*fallingAir)*marineStability;
                // 只估算未分辨的锋面与对流，不把已计算的输送降水再加一次。
                passing[i] = moisture * vapourGain * transientMm;
                const lift = Math.max(conv, front, inflow);
                // 季均风场越难覆盖的大陆腹地，越依赖过境天气系统。
                // 这里改变两者的权重，实际雨量仍受海洋来流、下沉气流和寒流约束。
                const inlandMix = extraMoisture * (0.10 + (0.50 + 0.20 * conv) * contin[i]);
                weightsByCell[i] = (0.15 * lift + inlandMix) * (1 - fallingAir) * marineStability;
                // 季风补水必须同时有抬升和经过地形衰减的海洋来流。
                passing[i] += 340 * moisture * inflow * windSea[i] * capacity;
            } else {
                // 与 Rust precip.rs 对齐：非近岸格显式清零，避免复用旧缓冲残留值。
                passing[i] = 0;
                weightsByCell[i] = 0;
            }
        
          }
        }
    }
    let precipKernel: any = null;
