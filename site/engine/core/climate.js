/* 气候：日照(轴倾角/季节/星环阴影) → 气温(热惯性/大陆度/洋流/递减率) → 三圈环流+热力气压(季风) → 水汽输送降水
 * 在粗网格上推演四季，再在全分辨率上做柯本分类、群系、积雪海冰、冻土。 */
(function (G) {
    'use strict';
    const D2R = Math.PI / 180;
    function smoothstep(start, end, x) {
        const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
        return t * t * (3 - 2 * t);
    }
    const SEASONS = ['春分', '夏至', '秋分', '冬至'];
    // 以每 10° 的近海面年均气温近似地球纬向温度梯度；海拔、海陆与洋流订正在格点计算。
    const EARTH_AIR = [27.3, 27.0, 25.5, 21.5, 15, 8, 2, -5, -14, -20];
    const EARTH_FLUX = 1361, EARTH_TILT = 23.44;
    function insolation(latDeg, declDeg, S0) {
        const p = latDeg * D2R, d = declDeg * D2R;
        const x = -Math.tan(p) * Math.tan(d);
        const h0 = x >= 1 ? 0 : x <= -1 ? Math.PI : Math.acos(x);
        return S0 / Math.PI * (h0 * Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.sin(h0));
    }
    function chamferJs(W, H, isSrc, cellKm, cosLat) {
        // 两遍倒角距离（km），x 环绕近似：多做一轮
        const d = new Float32Array(W * H);
        for (let i = 0; i < d.length; i++)
            d[i] = isSrc(i) ? 0 : 1e9;
        for (let rep = 0; rep < 2; rep++) {
            for (let y = 0; y < H; y++) {
                const dx = cellKm * Math.max(0.05, cosLat[y]), dg = Math.hypot(dx, cellKm);
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    let v = d[i];
                    const l = y * W + (x - 1 + W) % W;
                    if (d[l] + dx < v)
                        v = d[l] + dx;
                    if (y > 0) {
                        const u = i - W;
                        if (d[u] + cellKm < v)
                            v = d[u] + cellKm;
                        const ul = (y - 1) * W + (x - 1 + W) % W, ur = (y - 1) * W + (x + 1) % W;
                        if (d[ul] + dg < v)
                            v = d[ul] + dg;
                        if (d[ur] + dg < v)
                            v = d[ur] + dg;
                    }
                    d[i] = v;
                }
            }
            for (let y = H - 1; y >= 0; y--) {
                const dx = cellKm * Math.max(0.05, cosLat[y]), dg = Math.hypot(dx, cellKm);
                for (let x = W - 1; x >= 0; x--) {
                    const i = y * W + x;
                    let v = d[i];
                    const r = y * W + (x + 1) % W;
                    if (d[r] + dx < v)
                        v = d[r] + dx;
                    if (y < H - 1) {
                        const u = i + W;
                        if (d[u] + cellKm < v)
                            v = d[u] + cellKm;
                        const dl = (y + 1) * W + (x - 1 + W) % W, dr = (y + 1) * W + (x + 1) % W;
                        if (d[dl] + dg < v)
                            v = d[dl] + dg;
                        if (d[dr] + dg < v)
                            v = d[dr] + dg;
                    }
                    d[i] = v;
                }
            }
        }
        return d;
    }
    let chamferKernel = null;
    function bindChamfer(instance) {
        chamferKernel = instance.exports;
    }
    function bindChamferFallback() {
        chamferKernel = null; // JS 兜底即 chamferJs 原两遍倒角传播
    }
    function chamfer(W, H, isSrc, cellKm, cosLat) {
        if (!chamferKernel)
            return chamferJs(W, H, isSrc, cellKm, cosLat);
        try {
            const { memory, chamfer_prepare, chamfer_buffer, chamfer_run } = chamferKernel;
            const n = W * H;
            if (!chamfer_prepare(W, H, cellKm))
                return chamferJs(W, H, isSrc, cellKm, cosLat);
            const mask = new Uint8Array(n);
            for (let i = 0; i < n; i++)
                mask[i] = isSrc(i) ? 1 : 0;
            const dxRow = new Float64Array(H), dgRow = new Float64Array(H);
            for (let y = 0; y < H; y++) {
                const dx = cellKm * Math.max(0.05, cosLat[y]);
                dxRow[y] = dx;
                dgRow[y] = Math.hypot(dx, cellKm);
            }
            new Uint8Array(memory.buffer, chamfer_buffer(0), n).set(mask);
            new Float64Array(memory.buffer, chamfer_buffer(2), H).set(dxRow);
            new Float64Array(memory.buffer, chamfer_buffer(3), H).set(dgRow);
            chamfer_run();
            return new Float32Array(memory.buffer, chamfer_buffer(1), n).slice();
        } catch (e) { return chamferJs(W, H, isSrc, cellKm, cosLat); }
    }
    let blurKernel;
    function bindBlur(instance) {
        blurKernel = instance.exports;
    }
    function bindBlurFallback() {
        blurKernel = null; // JS 兜底即下方 blurJs 原实现
    }
    function blur(a, W, H, r, passes) {
        if (!blurKernel || a.length !== W * H)
            return blurJs(a, W, H, r, passes);
        const { memory, blur_prepare, blur_buffer, blur_run } = blurKernel;
        if (!blur_prepare(W, H))
            return blurJs(a, W, H, r, passes);
        let buffer = memory.buffer;
        new Float32Array(buffer, blur_buffer(0), a.length).set(a);
        blur_run(r, passes);
        buffer = memory.buffer;
        return new Float32Array(buffer, blur_buffer(0), a.length).slice();
    }
    function blurJs(a, W, H, r, passes) {
        let src = Float32Array.from(a), tmp = new Float32Array(a.length);
        for (let p = 0; p < passes; p++) {
            for (let y = 0; y < H; y++) {
                let acc = 0;
                const o = y * W;
                for (let k = -r; k <= r; k++)
                    acc += src[o + (k + W) % W];
                for (let x = 0; x < W; x++) {
                    tmp[o + x] = acc / (2 * r + 1);
                    acc += src[o + (x + r + 1) % W] - src[o + (x - r + W) % W];
                }
            }
            for (let x = 0; x < W; x++) {
                let acc = 0;
                for (let k = -r; k <= r; k++)
                    acc += tmp[Math.min(H - 1, Math.max(0, k)) * W + x];
                for (let y = 0; y < H; y++) {
                    src[y * W + x] = acc / (2 * r + 1);
                    acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
                }
            }
        }
        return src;
    }
    // 风带驱动的表层输运流函数。海岸取同一等值线，西边界强化，副极地环流反向。
    function oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir) {
      const W = C.W, H = C.H, N = W * H;
      let psi = new Float32Array(N), next = new Float32Array(N);
      const curU = new Float32Array(N), curV = new Float32Array(N), anomaly = new Float32Array(N);
      const seasonalMean = new Float32Array(H), lonKm = new Float32Array(H), upwelling = new Float32Array(N);
      let northLand = 0, southLand = 0, bandArea = 0;
      for (let y = 0; y < H; y++) {
        if (Math.abs(C.lat[y]) > 50) continue;
        const weight = C.cosLat[y];
        for (let x = 0; x < W; x++) {
          if (C.lat[y] > 0) northLand += weight * isLand[y * W + x];
          else southLand += weight * isLand[y * W + x];
          bandArea += weight * 0.5;
        }
      }
      const convergenceLat = 7 * Math.tanh(14 * (northLand - southLand) / Math.max(1, bandArea));
      for (let y = 0; y < H; y++) {
        const lat = C.lat[y], absLat = Math.abs(lat), dx = lonKm[y] = cellKm * Math.max(0.12, C.cosLat[y]);
        seasonalMean[y] = Math.max(-1.8, annualAir[y] + 1.2);
        const equatorial = Math.exp(-Math.pow(lat / 10, 2));
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (isLand[i]) continue;
          const circumpolar = westD[i] >= 999, west = (retro > 0 ? westD[i] : eastD[i]) * dx;
          const east = (retro > 0 ? eastD[i] : westD[i]) * dx;
          const across = circumpolar ? 0.5 : west / (west + east);
          // 西侧窄急流与宽广的内区回流共同闭合；西侧分离的急流向盆地对岸缓慢偏极。
          const center = hE + 7 * (across - 0.5);
          const subtropical = Math.exp(-Math.pow((absLat - center) / 17, 2))
            - Math.exp(-Math.pow((absLat + center) / 17, 2));
          const subpolar = Math.exp(-Math.pow((absLat - fE) / 13, 2));
          const basin = circumpolar ? 0.68 : (1 - Math.exp(-west / 470)) * (1 - Math.exp(-east / 1050)) * (1.12 - 0.73 * across);
          // 南北两侧的海岸和海岛同样让等流函数线沿岸转向。
          const coast = 1 - Math.exp(-distLand[i] / 290);
          const equatorOffset = lat - convergenceLat;
          const counter = -0.35 * cellKm * H / 180 * 3.4 * Math.tanh(equatorOffset / 3.4) *
              Math.exp(-equatorOffset * equatorOffset / 160) * Math.min(1, Math.min(east, west) / 650);
          psi[i] = retro * (Math.sign(lat) * 610 * (subtropical - 0.52 * subpolar) * basin + counter) * coast;
          // 信风造成的赤道温跃层倾斜与东边界上升流使东侧表层偏冷。
          upwelling[i] = circumpolar ? 0 : (1.7 - 3.6 * across) * equatorial
            - 0.95 * Math.exp(-east / 550) * Math.exp(-Math.pow((absLat - hE + 7) / 15, 2));
        }
      }
      // 平滑输运势而非流向，差分仍然给出互相衔接的流线，陆地恒为零。
      const passes = Math.max(2, Math.min(8, Math.round(400 / cellKm)));
      for (let p = 0; p < passes; p++) {
        for (let y = 0; y < H; y++) {
          const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
          for (let x = 0; x < W; x++) {
            const i = row + x;
            if (isLand[i]) continue;
            next[i] = 0.4 * psi[i] + 0.15 * (psi[row + (x ? x - 1 : W - 1)] + psi[row + (x + 1 < W ? x + 1 : 0)] + psi[north + x] + psi[south + x]);
          }
        }
        [psi, next] = [next, psi];
      }
      for (let y = 0; y < H; y++) {
        const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
        for (let x = 0; x < W; x++) {
          const i = row + x;
          if (isLand[i]) continue;
          curU[i] = (psi[south + x] - psi[north + x]) / (2 * cellKm);
          curV[i] = (psi[row + (x + 1 < W ? x + 1 : 0)] - psi[row + (x ? x - 1 : W - 1)]) / (2 * lonKm[y]);
          curV[i] += 0.055 * Math.tanh(C.lat[y] / 2) * Math.exp(-Math.pow(C.lat[y] / 14, 2)) *
              (1 - Math.exp(-distLand[i] / 300));
          // 年平均流速。中纬内区的涡动抵消更强，赤道流、绕极流和沿岸急流的持续性更高。
          // 对两个分量使用同一系数，保留等流函数的方向并压低沿岸格距引起的局部尖峰。
          const lat = Math.abs(C.lat[y]);
          const persistence = 0.44 + 0.58 * Math.exp(-((lat / 10) ** 2))
              + 0.30 * Math.exp(-(((lat - fE + 5) / 10) ** 2)) + 0.20 * Math.exp(-distLand[i] / 450);
          const speed = Math.hypot(curU[i], curV[i]);
          const scale = persistence / Math.sqrt(1 + (speed / 0.48) ** 2);
          curU[i] *= scale;
          curV[i] *= scale;
        }
      }
      // 平流与局地海气热交换的平衡，用现有速度在相邻海格间输送实际温度。
      // 四个方向交替扫描；上游陆格屏蔽，跨日期线按同一邻域输热。
      const eastWeight = psi, northWeight = next, equilibrium = upwelling;
      for (let y = 0; y < H; y++) {
        const row = y * W;
        for (let x = 0; x < W; x++) {
          const i = row + x;
          if (isLand[i]) continue;
          const ux = curU[i] >= 0 ? (x ? x - 1 : W - 1) : (x + 1 < W ? x + 1 : 0);
          const uy = curV[i] >= 0 ? Math.min(H - 1, y + 1) : Math.max(0, y - 1);
          const a = isLand[row + ux] ? 0 : Math.abs(curU[i]) * 3200 / lonKm[y];
          const b = isLand[uy * W + x] ? 0 : Math.abs(curV[i]) * 3200 / cellKm;
          const total = 1 + a + b;
          eastWeight[i] = a / total;
          northWeight[i] = b / total;
          equilibrium[i] = (equilibrium[i] + b * (seasonalMean[uy] - seasonalMean[y])) / total;
        }
      }
      for (let p = 0; p < 8; p++) {
        const sx = p & 1 ? -1 : 1, sy = p & 2 ? -1 : 1;
        for (let j = 0, y = sy > 0 ? 0 : H - 1; j < H; j++, y += sy) {
          const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
          for (let k = 0, x = sx > 0 ? 0 : W - 1; k < W; k++, x += sx) {
            const i = row + x;
            if (isLand[i]) continue;
            const ux = curU[i] >= 0 ? (x ? x - 1 : W - 1) : (x + 1 < W ? x + 1 : 0);
            const urow = curV[i] >= 0 ? south : north;
            anomaly[i] = equilibrium[i] + eastWeight[i] * anomaly[row + ux] + northWeight[i] * anomaly[urow + x];
          }
        }
      }
      for (let i = 0; i < N; i++) anomaly[i] = Math.max(-7, Math.min(7, anomaly[i]));
      return { curU, curV, anomaly };
    }
    let oceanKernel = null;
    function bindOceanTransport(instance) {
        oceanKernel = instance.exports;
    }
    function bindOceanTransportFallback() {
        oceanKernel = null; // JS 兜底即 oceanTransportJs 原三段递推
    }
    function oceanTransport(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir) {
        if (!oceanKernel)
            return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir);
        try {
            const { W, H } = C, N = W * H;
            const { memory, ocean_prepare, ocean_buffer, ocean_run } = oceanKernel;
            if (!ocean_prepare(W, H))
                return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir);
            new Uint8Array(memory.buffer, ocean_buffer(3), N).set(isLand);
            new Float32Array(memory.buffer, ocean_buffer(4), N).set(distLand);
            new Float32Array(memory.buffer, ocean_buffer(5), N).set(westD);
            new Float32Array(memory.buffer, ocean_buffer(6), N).set(eastD);
            new Float32Array(memory.buffer, ocean_buffer(7), H).set(C.lat);
            new Float32Array(memory.buffer, ocean_buffer(8), H).set(C.cosLat);
            new Float32Array(memory.buffer, ocean_buffer(9), H).set(annualAir);
            ocean_run(cellKm, hE, fE, retro);
            const sl = k => new Float32Array(memory.buffer, ocean_buffer(k), N).slice();
            return { curU: sl(0), curV: sl(1), anomaly: sl(2) };
        } catch (e) { return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir); }
    }
    // Trace the reach of open-ocean air and the last upwind ridge on the climate grid.
    // Short crossings of bays or inland seas cannot supply a continental monsoon by themselves.
    function marineExposureJs(C, land, elevation, cellKm, retro) {
        const W = C.W, H = C.H, N = W * H;
        const flow = () => ({ sea: new Float32Array(N), lee: new Float32Array(N) });
        const east = flow(), west = flow(), equator = flow(), equatorDeep = flow();
        function trace(start, stride, length, km, field, wrap, writeFrom = 0, writeTo = N, keepKm = 950, rechargeKm = 800) {
            const keep = Math.exp(-km / keepKm), ridgeKeep = Math.exp(-km / 1500), recharge = Math.exp(-km / rechargeKm);
            let supply = 0, ridge = 0;
            for (let k = 0; k < length * (wrap ? 2 : 1); k++) {
                const i = start + stride * (k % length);
                if (land[i]) {
                    const h = Math.max(0, elevation[i]);
                    ridge = Math.max(h, ridge * ridgeKeep);
                    supply *= keep;
                    if (i < writeFrom || i >= writeTo) continue;
                    field.sea[i] = supply / (1 + Math.max(0, ridge - h) / 650);
                    field.lee[i] = Math.max(0, ridge - h);
                } else {
                    supply = 1 - (1 - supply) * recharge;
                    ridge *= ridgeKeep;
                    if (i >= writeFrom && i < writeTo) { field.sea[i] = supply; field.lee[i] = 0; }
                }
            }
        }
        for (let y = 0; y < H; y++) {
            const row = y * W, km = cellKm * Math.max(0.08, C.cosLat[y]);
            trace(row, 1, W, km, retro > 0 ? west : east, true);
            trace(row + W - 1, -1, W, km, retro > 0 ? east : west, true);
        }
        // 从南北两个方向追踪越过赤道的水汽，再按当地纬度混合两条路径。
        // 在跨赤道流动区，山脊和海峡对两支气流的作用可以不同。
        const fromSouth = flow(), fromNorth = flow();
        for (const [field, reach, recharge] of [[equator, 950, 800], [equatorDeep, 3200, 1700]]) {
            for (let x = 0; x < W; x++) {
                trace((H - 1) * W + x, -W, H, cellKm, fromSouth, false, 0, N, reach, recharge);
                trace(x, W, H, cellKm, fromNorth, false, 0, N, reach, recharge);
            }
            for (let y = 0; y < H; y++) {
                const w = smoothstep(-12, 12, C.lat[y]);
                for (let i = y * W; i < (y + 1) * W; i++) {
                    field.sea[i] = w * fromSouth.sea[i] + (1 - w) * fromNorth.sea[i];
                    field.lee[i] = w * fromSouth.lee[i] + (1 - w) * fromNorth.lee[i];
                }
            }
        }
        return { east, west, equator, equatorDeep };
    }

    let mexpKernel = null;
    function bindMarineExposure(instance) {
        mexpKernel = instance.exports;
    }
    function bindMarineExposureFallback() {
        mexpKernel = null; // JS 兜底即 marineExposureJs 原追踪循环
    }
    function marineExposure(C, land, elevation, cellKm, retro) {
        if (!mexpKernel)
            return marineExposureJs(C, land, elevation, cellKm, retro);
        try {
            const { W, H } = C, N = W * H;
            const { memory, mexp_prepare, mexp_buffer, mexp_run } = mexpKernel;
            if (!mexp_prepare(W, H))
                return marineExposureJs(C, land, elevation, cellKm, retro);
            const keepRow = new Float64Array(H), ridgeRow = new Float64Array(H), rechargeRow = new Float64Array(H), wRow = new Float64Array(H);
            for (let y = 0; y < H; y++) {
                const km = cellKm * Math.max(0.08, C.cosLat[y]);
                keepRow[y] = Math.exp(-km / 950);
                ridgeRow[y] = Math.exp(-km / 1500);
                rechargeRow[y] = Math.exp(-km / 800);
                wRow[y] = smoothstep(-12, 12, C.lat[y]);
            }
            new Uint8Array(memory.buffer, mexp_buffer(8), N).set(land);
            new Float32Array(memory.buffer, mexp_buffer(9), N).set(elevation);
            new Float64Array(memory.buffer, mexp_buffer(10), H).set(keepRow);
            new Float64Array(memory.buffer, mexp_buffer(11), H).set(ridgeRow);
            new Float64Array(memory.buffer, mexp_buffer(12), H).set(rechargeRow);
            new Float64Array(memory.buffer, mexp_buffer(13), H).set(wRow);
            mexp_run(retro, Math.exp(-cellKm / 950), Math.exp(-cellKm / 3200), Math.exp(-cellKm / 1500), Math.exp(-cellKm / 800), Math.exp(-cellKm / 1700));
            const sl = k => new Float32Array(memory.buffer, mexp_buffer(k), N).slice();
            return {
                east: { sea: sl(0), lee: sl(1) }, west: { sea: sl(2), lee: sl(3) },
                equator: { sea: sl(4), lee: sl(5) }, equatorDeep: { sea: sl(6), lee: sl(7) },
            };
        } catch (e) { return marineExposureJs(C, land, elevation, cellKm, retro); }
    }
    // 沿当季上风向回溯，越过山脊的海洋水汽按高度损失。
    function windMarineJs(C, isLand, height, cellKm, u, v, reachKm) {
        const W = C.W, H = C.H, N = W * H, out = new Float32Array(N);
        const reachSteps = Math.max(12, Math.round(reachKm / cellKm));
        const decay = Math.exp(-cellKm / 2200);
        for (let y = 0; y < H; y++) {
            const cos = Math.max(0.08, Math.cos((90 - (y + 0.5) / H * 180) * D2R));
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (!isLand[i]) { out[i] = 1; continue; }
                const speed = Math.hypot(u[i], v[i]);
                if (speed < 0.35) continue;
                let px = x, py = y, weight = 1, sum = 0, sea = 0, crest = Math.max(0, height[i]);
                for (let k = 0; k < reachSteps; k++) {
                    px -= u[i] / speed / cos;
                    py += v[i] / speed;
                    if (py < 0 || py > H - 1) break;
                    const yy = Math.min(H - 1, py + 0.5) | 0, xx = ((Math.round(px) % W) + W) % W;
                    const j = yy * W + xx;
                    crest = Math.max(crest, height[j]);
                    sum += weight;
                    if (!isLand[j]) sea += weight / (1 + (crest - Math.max(0, height[i])) / 650);
                    weight *= decay;
                }
                out[i] = sum > 0 ? sea / sum : 0;
            }
        }
        return out;
    }
    let windMarineKernel = null;
    function bindWindMarine(instance) {
        windMarineKernel = instance.exports;
    }
    function bindWindMarineFallback() {
        windMarineKernel = null; // JS 兜底即 windMarineJs 原回溯循环
    }
    function windMarine(C, isLand, height, cellKm, u, v, reachKm) {
        if (!windMarineKernel)
            return windMarineJs(C, isLand, height, cellKm, u, v, reachKm);
        try {
            const { W, H } = C, N = W * H;
            const { memory, windmarine_prepare, windmarine_buffer, windmarine_run } = windMarineKernel;
            if (!windmarine_prepare(W, H))
                return windMarineJs(C, isLand, height, cellKm, u, v, reachKm);
            const reachSteps = Math.max(12, Math.round(reachKm / cellKm));
            const cosRow = new Float64Array(H), speed = new Float64Array(N);
            for (let y = 0; y < H; y++)
                cosRow[y] = Math.max(0.08, Math.cos((90 - (y + 0.5) / H * 180) * D2R));
            for (let i = 0; i < N; i++)
                speed[i] = Math.hypot(u[i], v[i]);
            new Uint8Array(memory.buffer, windmarine_buffer(1), N).set(isLand);
            new Float32Array(memory.buffer, windmarine_buffer(2), N).set(height);
            new Float32Array(memory.buffer, windmarine_buffer(3), N).set(u);
            new Float32Array(memory.buffer, windmarine_buffer(4), N).set(v);
            new Float64Array(memory.buffer, windmarine_buffer(5), H).set(cosRow);
            new Float64Array(memory.buffer, windmarine_buffer(6), N).set(speed);
            windmarine_run(Math.exp(-cellKm / 2200), reachSteps);
            return new Float32Array(memory.buffer, windmarine_buffer(0), N).slice();
        } catch (e) { return windMarineJs(C, isLand, height, cellKm, u, v, reachKm); }
    }
    // A fine coastal land cell may sit inside a mostly marine climate cell. Sample both
    // sides of the same coastal air mass before the final bilinear interpolation.
    function nearestCoastLandJs(C, land, distance, cellKm) {
        const W = C.W, H = C.H, out = new Int32Array(W * H).fill(-1);
        for (let y = 0; y < H; y++) {
            const cos = Math.max(0.12, C.cosLat[y]);
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (land[i]) { out[i] = i; continue; }
                if (distance[i] > 2.5 * cellKm) continue;
                let best = Infinity;
                for (let dy = -2; dy <= 2; dy++) {
                    if (y + dy < 0 || y + dy >= H) continue;
                    for (let dx = -2; dx <= 2; dx++) {
                        const j = (y + dy) * W + (x + dx + W) % W, d = dx * dx * cos * cos + dy * dy;
                        if (land[j] && d < best) { best = d; out[i] = j; }
                    }
                }
            }
        }
        return out;
    }
    let coastLandKernel = null;
    function bindNearestCoastLand(instance) {
        coastLandKernel = instance.exports;
    }
    function bindNearestCoastLandFallback() {
        coastLandKernel = null; // JS 兜底即 nearestCoastLandJs 原 5x5 搜索
    }
    function nearestCoastLand(C, land, distance, cellKm) {
        if (!coastLandKernel)
            return nearestCoastLandJs(C, land, distance, cellKm);
        try {
            const { memory, coastland_prepare, coastland_buffer, coastland_run } = coastLandKernel;
            const n = C.W * C.H;
            if (!coastland_prepare(C.W, C.H))
                return nearestCoastLandJs(C, land, distance, cellKm);
            new Uint8Array(memory.buffer, coastland_buffer(1), n).set(land);
            new Float32Array(memory.buffer, coastland_buffer(2), n).set(distance);
            new Float32Array(memory.buffer, coastland_buffer(3), C.H).set(C.cosLat);
            coastland_run(cellKm);
            return new Int32Array(memory.buffer, coastland_buffer(0), n).slice();
        } catch (e) { return nearestCoastLandJs(C, land, distance, cellKm); }
    }
    // Low-order calibration of the circulation model. Latitude bands follow the simulated
    // Hadley edge, seasons follow tilt, and the coast axes follow the direction of rotation.
    function circulationContextJs(C, land, terrain, cellKm, retro) {
        const W = C.W, H = C.H, N = W * H;
        const highland = blur(terrain, W, H, Math.max(1, Math.round(240 / cellKm)), 1);
        const fields = Array.from({ length: 7 }, () => new Float32Array(N));
        const dy = Math.max(1, Math.round(1150 / cellKm));
        for (let y = 0; y < H; y++) {
            const dir = Math.tanh(C.lat[y] / 9);
            const nearEq = Math.max(0, Math.min(H - 1, y + Math.round(dy * dir)));
            const pole = Math.max(0, Math.min(H - 1, y - Math.round(dy * dir)));
            const dx = Math.min(W >> 2, Math.max(1, Math.round(dy / Math.max(0.15, C.cosLat[y])))) * retro;
            for (let x = 0; x < W; x++) {
                const i = y * W + x, l = (x - dx + W) % W, r = (x + dx + W) % W;
                const left = y * W + l, right = y * W + r, h = highland[i];
                fields[0][i] = 1 - (land[nearEq * W + r] + land[right]) / 2;
                fields[1][i] = 1 - (land[nearEq * W + l] + land[left]) / 2;
                fields[2][i] = 1 - land[nearEq * W + x];
                fields[3][i] = (land[pole * W + x] + land[pole * W + l] + land[pole * W + r]) / 3;
                fields[4][i] = Math.min(2, Math.max(0, highland[pole * W + x] - h) / 1600);
                fields[5][i] = Math.min(2, Math.max(0, Math.max(highland[left], highland[nearEq * W + l]) - h) / 1600);
                fields[6][i] = Math.min(2, Math.max(0, Math.max(highland[right], highland[nearEq * W + r]) - h) / 1600);
            }
        }
        return fields;
    }
    let circKernel = null;
    function bindCirculation(instance) {
        circKernel = instance.exports;
    }
    function bindCirculationFallback() {
        circKernel = null; // JS 兜底即 circulationContextJs 原逐行偏移取样
    }
    function circulationContext(C, land, terrain, cellKm, retro) {
        if (!circKernel)
            return circulationContextJs(C, land, terrain, cellKm, retro);
        try {
            const { W, H } = C, N = W * H;
            const highland = blur(terrain, W, H, Math.max(1, Math.round(240 / cellKm)), 1);
            const { memory, circ_prepare, circ_buffer, circ_run } = circKernel;
            if (!circ_prepare(W, H))
                return circulationContextJs(C, land, terrain, cellKm, retro);
            const dy = Math.max(1, Math.round(1150 / cellKm));
            const nearEq = new Int32Array(H), pole = new Int32Array(H), dxRow = new Int32Array(H);
            for (let y = 0; y < H; y++) {
                const dir = Math.tanh(C.lat[y] / 9);
                nearEq[y] = Math.max(0, Math.min(H - 1, y + Math.round(dy * dir)));
                pole[y] = Math.max(0, Math.min(H - 1, y - Math.round(dy * dir)));
                dxRow[y] = Math.min(W >> 2, Math.max(1, Math.round(dy / Math.max(0.15, C.cosLat[y])))) * retro;
            }
            new Float32Array(memory.buffer, circ_buffer(7), N).set(land);
            new Float32Array(memory.buffer, circ_buffer(8), N).set(highland);
            new Int32Array(memory.buffer, circ_buffer(9), H).set(nearEq);
            new Int32Array(memory.buffer, circ_buffer(10), H).set(pole);
            new Int32Array(memory.buffer, circ_buffer(11), H).set(dxRow);
            circ_run();
            return Array.from({ length: 7 }, (_, k) => new Float32Array(memory.buffer, circ_buffer(k), N).slice());
        } catch (e) { return circulationContextJs(C, land, terrain, cellKm, retro); }
    }
    function moistureTerms(out, fields, i, tropical, subtropical, middle, warm, spring) {
        const e = fields[0][i], w = fields[1][i], q = fields[2][i], land = fields[3][i];
        const mountain = fields[4][i], westRidge = fields[5][i], eastRidge = fields[6][i];
        out[0] = 1; out[1] = e; out[2] = w; out[3] = q; out[4] = land;
        out[5] = tropical * e; out[6] = tropical * w; out[7] = tropical * q;
        out[8] = subtropical * e; out[9] = subtropical * w; out[10] = subtropical * q;
        out[11] = middle * westRidge; out[12] = tropical * eastRidge;
        out[13] = mountain; out[14] = westRidge; out[15] = eastRidge;
        out[16] = warm * q * land; out[17] = warm * mountain * Math.max(e, w, q);
        out[18] = warm * westRidge; out[19] = spring * mountain;
    }
    function normalTerms(out, tropical, high, middle, polar, east, west, equator, eastLee, westLee,
                         inland, landmass, height, oceanHeat, warm, spring, base) {
        const dryInterior = high * inland, wetEast = high * east, dryWest = high * west;
        const tropicalSea = tropical * equator, frontalSea = middle * west;
        const upwindRidge = Math.log1p((middle * westLee + tropical * eastLee) / 650);
        out[0] = 1; out[1] = tropical; out[2] = high; out[3] = middle; out[4] = polar;
        out[5] = east; out[6] = west; out[7] = equator; out[8] = inland; out[9] = landmass;
        out[10] = height; out[11] = oceanHeat; out[12] = dryInterior; out[13] = wetEast;
        out[14] = dryWest; out[15] = tropicalSea; out[16] = frontalSea; out[17] = upwindRidge;
        out[18] = warm; out[19] = warm * inland; out[20] = warm * wetEast;
        out[21] = warm * dryWest; out[22] = warm * tropicalSea; out[23] = warm * frontalSea;
        out[24] = spring; out[25] = spring * inland; out[26] = spring * dryWest;
        out[27] = spring * tropical; out[28] = base; out[29] = base * tropical;
        out[30] = base * high; out[31] = base * polar;
    }
    // Fick & Hijmans (2017), WorldClim 2.1. Hold out one fifth of the 15-degree blocks.
    const MOISTURE_PATH = [0.04498,0.20434,0.10196,-0.17285,-0.30618,-0.91484,0.72304,-0.10415,0.03497,-0.38681,0.3773,-0.30954,0.29833,0.28976,0.25318,-0.11639,-0.34273,0.13804,0.13792,-0.10586];
    const RAIN_NORMAL = [-0.16547,0.26871,-0.66478,-0.23472,-1.00595,-0.1766,0.80939,0.43093,0.08285,0.04262,-0.25073,0.43209,-0.35087,0.93216,-0.85989,-0.94953,0.17622,0.49151,-0.02408,0.57904,0.67678,0.26607,0.72825,-0.83165,-0.07864,0.05588,-0.28211,-0.16778,-0.87519,0.46747,0.09575,0.10174];
    const TEMP_NORMAL = [-5.29878,2.67666,4.7234,4.03803,-6.44337,-0.92066,3.83152,-1.73804,1.02096,-0.17366,2.54976,-0.97938,2.09889,-2.12001,-1.24594,2.332,-0.14392,0.85189,2.462,-4.34343,-2.37203,-1.16875,-3.36893,-2.49775,5.63698,3.72958,-3.10673,-7.15672,-1.88247,3.13267,4.08236,-4.45011];
    // Maritime exposure of passing weather systems, independent of a quarter's mean wind.
    // Integrate finite ocean fetch along eight bearings. Water behind a divide is discounted;
    // the same ocean-free interior cannot recharge itself. Sample on physical km scales.
    function transientFetchJs(C, land, height, km, reachKm) {
        const W=C.W, H=C.H, dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
        const fields=dirs.map(()=>new Float32Array(W*H));
        const step=190, decay=Math.exp(-step/reachKm);
        for (let y=0;y<H;y++) for(let d=0;d<8;d++) {
            const [dx,dy]=dirs[d], len=Math.hypot(dx,dy), offsets=[];
            for(let k=1,w=1;k<=50;k++,w*=decay){
                const yy=y+Math.round(dy*k*step/(len*km)); if(yy<0||yy>=H) break;
                offsets.push([yy*W,Math.round(dx*k*step/(len*km*Math.max(.12,(C.cosLat[y]+C.cosLat[yy])/2))),w*(1-decay)]);
            }
            for(let x=0;x<W;x++) {const i=y*W+x;if(land[i]<.01)continue;
                let crest=Math.max(0,height[i]), value=0;
                for(const [row,off,w] of offsets){const j=row+((x+off)%W+W)%W;
                    crest=Math.max(crest,height[j]); value+=w*(1-land[j])/(1+Math.max(0,crest-height[i])/950);
                }fields[d][i]=value;
            }
        }
        return {fields,dirs};
    }
    let tfetchKernel = null;
    function bindTransientFetch(instance) {
        tfetchKernel = instance.exports;
    }
    function bindTransientFetchFallback() {
        tfetchKernel = null; // JS 兜底即 transientFetchJs 原偏移表累加
    }
    function transientFetch(C, land, height, km, reachKm) {
        if (!tfetchKernel)
            return transientFetchJs(C, land, height, km, reachKm);
        try {
            const { W, H } = C, N = W * H;
            const { memory, tfetch_prepare, tfetch_buffer, tfetch_run } = tfetchKernel;
            if (!tfetch_prepare(W, H))
                return transientFetchJs(C, land, height, km, reachKm);
            new Float32Array(memory.buffer, tfetch_buffer(8), N).set(land);
            new Float32Array(memory.buffer, tfetch_buffer(9), N).set(height);
            new Float32Array(memory.buffer, tfetch_buffer(10), H).set(C.cosLat);
            tfetch_run(km, Math.exp(-190 / reachKm));
            const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
            return { fields: Array.from({ length: 8 }, (_, d) => new Float32Array(memory.buffer, tfetch_buffer(d), N).slice()), dirs };
        } catch (e) { return transientFetchJs(C, land, height, km, reachKm); }
    }
    // 用气温图同一递减率把参考气压换算到地表，取类地重力和干空气气体常数。
    function surfacePressure(reference, seaLevelC, height) {
        const temperature = Math.max(100, 273.15 + seaLevelC);
        const ratio = Math.max(0.01, 1 - 0.0065 * Math.max(0, height) / temperature);
        return reference * ratio ** (9.80665 / (287.05 * 0.0065));
    }

    // 四季都以毫米计。先求周期初值，再按月序分配水量。净积雪不作为当年径流。
    // 单格计算无回调，复用四季缓冲，避免全图逐格分配数组。
    const liquid = new Float64Array(4), demand = new Float64Array(4);
    function waterYear(Ts, Ps, i, elevation, flow, evaporation) {
        const lapse = 0.0065 * Math.max(0, elevation);
        let snow = 0;
        for (let s = 0; s < 4; s++) {
            const t = Ts[s][i] - lapse, p = Math.max(0, Ps[s][i]);
            const solid = p * Math.max(0, Math.min(1, (2 - t) / 4));
            const melt = 180 * Math.max(0, t);
            snow = Math.max(0, snow + solid - melt);
            liquid[s] = solid - melt;
            demand[s] = Math.max(0, Math.min(375, 13.75 * t + 95)) * 0.72;
        }

        // 土层可用水上限 150 mm，扣除蒸散后 60% 留到下季，其余下渗进入基流。
        // 四次截断线性变换的复合仍是截断直线。直接解年末储水等于年初储水的固定点。
        const capacity = 150, retain = 0.60;
        let low = 0, high = capacity, offset = 0;
        for (let s = 0; s < 4; s++) {
            const nextSnow = Math.max(0, snow + liquid[s]);
            liquid[s] = Math.max(0, Ps[s][i] + snow - nextSnow);
            snow = nextSnow;
            const net = 0.88 * liquid[s] - demand[s];
            offset = retain * (offset + net);
            low = retain * Math.max(0, Math.min(capacity, low + net));
            high = retain * Math.max(0, Math.min(capacity, high + net));
        }
        let soil = Math.min(high, Math.max(low, offset / (1 - retain ** 4)));
        let annual = 0;
        for (let s = 0; s < 4; s++) {
            const supply = soil + 0.88 * liquid[s];
            const et = Math.min(supply, demand[s]);
            const excess = supply - et;
            soil = retain * Math.min(capacity, excess);
            const runoff = 0.12 * liquid[s] + (excess - soil);
            if (flow) flow[s] = runoff;
            if (evaporation) evaporation[s] = et;
            annual += runoff;
        }
        return annual;
    }

    // 天气系统只在有湿空气、可抬升处影响季均雨量。经校正的季雨量和锋面估计按占比混合。
    // 再从地表实际蒸散中回收一小部分。每轮从同一个外源降水场起算，不累加历次蒸散。
    function seasonalWaterJs(T0, Ps, land, height, fronts, weight) {
        const base = new Float64Array(4), share = new Float64Array(4), et = new Float64Array(4);
        for (let i = 0; i < land.length; i++) {
            if (land[i] === 0) continue;
            const h = Math.max(0, height[i]);
            const humid = smoothstep(900, 2000, Ps[0][i] + Ps[1][i] + Ps[2][i] + Ps[3][i]);
            for (let s = 0; s < 4; s++) {
                const rain = Ps[s][i];
                const wet = rain / (rain + 150);
                // 过境系统有独立的海洋水源，不用当地已下的雨限制补给。
                // 只补足未解析的降水，避免重复计算季均风场已带来的雨量。
                const missing = Math.max(0, fronts[s][i] - rain);
                base[s] = rain + land[i] * weight[s][i] * missing;
                const t = T0[s][i] - 0.0065 * h;
                share[s] = (0.13 + 0.20 * humid * smoothstep(20, 26, t)) * land[i] * wet * smoothstep(2, 22, t);
                Ps[s][i] = base[s];
            }
            for (let step = 0; step < 8; step++) {
                waterYear(T0, Ps, i, h, null, et);
                let change = 0;
                for (let s = 0; s < 4; s++) {
                    const next = base[s] + share[s] * et[s];
                    change = Math.max(change, Math.abs(Ps[s][i] - next));
                    Ps[s][i] = next;
                }
                if (change < 0.001) break;
            }
        }
    }

    let swaterKernel = null;
    function bindSeasonalWater(instance) {
        swaterKernel = instance.exports;
    }
    function bindSeasonalWaterFallback() {
        swaterKernel = null; // JS 兜底即 seasonalWaterJs 原体（含 waterYear 迭代）
    }
    function seasonalWater(T0, Ps, land, height, fronts, weight) {
        if (!swaterKernel)
            return seasonalWaterJs(T0, Ps, land, height, fronts, weight);
        try {
            const N = land.length;
            const { memory, swater_prepare, swater_buffer, swater_run } = swaterKernel;
            if (!swater_prepare(N))
                return seasonalWaterJs(T0, Ps, land, height, fronts, weight);
            for (let s = 0; s < 4; s++) {
                new Float32Array(memory.buffer, swater_buffer(s), N).set(Ps[s]);
                new Float32Array(memory.buffer, swater_buffer(4 + s), N).set(T0[s]);
                new Float32Array(memory.buffer, swater_buffer(8 + s), N).set(fronts[s]);
                new Float32Array(memory.buffer, swater_buffer(12 + s), N).set(weight[s]);
            }
            new Float32Array(memory.buffer, swater_buffer(16), N).set(land);
            new Float32Array(memory.buffer, swater_buffer(17), N).set(height);
            swater_run(1 - Math.pow(0.60, 4));
            for (let s = 0; s < 4; s++)
                Ps[s].set(new Float32Array(memory.buffer, swater_buffer(s), N));
        } catch (e) { return seasonalWaterJs(T0, Ps, land, height, fronts, weight); }
    }
    // 季风是相对全年平均风的季节变化。用区域陆地比例的梯度指向陆侧，
    // 不按最近海岸给每个格子划区。两侧同为陆地或海洋时，方向权重连续趋零。
    function seasonalOnshoreJs(C, landFraction, U, V, km) {
        const { W, H } = C, N = W * H;
        const span = Math.max(2, Math.round(430 / km));
        const land = blur(landFraction, W, H, span, 3);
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
        return fields.map(field => blur(field, W, H, radius, 2));
    }
    let onshoreKernel = null;
    function bindSeasonalOnshore(instance) {
        onshoreKernel = instance.exports;
    }
    function bindSeasonalOnshoreFallback() {
        onshoreKernel = null; // JS 兜底即 seasonalOnshoreJs 原梯度投影循环
    }
    function seasonalOnshore(C, landFraction, U, V, km) {
        if (!onshoreKernel)
            return seasonalOnshoreJs(C, landFraction, U, V, km);
        try {
            const { W, H } = C, N = W * H;
            const span = Math.max(2, Math.round(430 / km));
            const land = blur(landFraction, W, H, span, 3);
            const { memory, onshore_prepare, onshore_buffer, onshore_run } = onshoreKernel;
            if (!onshore_prepare(W, H))
                return seasonalOnshoreJs(C, landFraction, U, V, km);
            new Float32Array(memory.buffer, onshore_buffer(4), N).set(land);
            for (let s = 0; s < 4; s++) {
                new Float32Array(memory.buffer, onshore_buffer(5 + s), N).set(U[s]);
                new Float32Array(memory.buffer, onshore_buffer(9 + s), N).set(V[s]);
            }
            new Float32Array(memory.buffer, onshore_buffer(13), H).set(C.cosLat);
            onshore_run(span);
            const fields = Array.from({ length: 4 }, (_, s) => new Float32Array(memory.buffer, onshore_buffer(s), N).slice());
            const radius = Math.max(1, Math.round(150 / km));
            return fields.map(field => blur(field, W, H, radius, 2));
        } catch (e) { return seasonalOnshoreJs(C, landFraction, U, V, km); }
    }
    // 水汽输送两段（simulate 内拆出，编排留 simulate、纯段成函数）：上游采样场构建与搬运迭代。
    // JS 原实现为兜底，Rust 路径同签名同语义（见 adv.rs）。
    function advectUpstreamJs(adv, u, v, eC, T, rateB, background, evap, isLand, cosLat, cW, cH, tau, cellKm) {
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
                  const reevaporated = (0.25 + 0.45 * smoothstep(0, 20, T[i])) / (1 + Math.max(0, rise) / 1400);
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
    function advectIterateJs(adv, M, Mn, evap, rain, IT, cW, cH) {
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
    let advKernel = null, advRustReady = false;
    function bindAdvect(instance) {
        advKernel = instance.exports;
    }
    function bindAdvectFallback() {
        advKernel = null;
        advRustReady = false;
    }
    function advectUpstream(adv, u, v, eC, T, rateB, background, evap, isLand, cosLat, cW, cH, tau, cellKm) {
        advRustReady = false;
        if (!advKernel)
            return false;
        const bg0 = background.slice(), ev0 = evap.slice();
        try {
            const { memory, adv_prepare, adv_buffer, adv_upstream } = advKernel;
            const n = cW * cH;
            if (!adv_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, adv_buffer(0), n).set(u);
            new Float32Array(memory.buffer, adv_buffer(1), n).set(v);
            new Float32Array(memory.buffer, adv_buffer(2), n).set(eC);
            new Float32Array(memory.buffer, adv_buffer(3), n).set(T);
            new Float32Array(memory.buffer, adv_buffer(4), n).set(rateB);
            new Float32Array(memory.buffer, adv_buffer(5), n).set(background);
            new Float32Array(memory.buffer, adv_buffer(6), n).set(evap);
            new Uint8Array(memory.buffer, adv_buffer(7), n).set(isLand);
            new Float64Array(memory.buffer, adv_buffer(8), cH).set(cosLat);
            adv_upstream(tau, cellKm);
            adv.a.set(new Int32Array(memory.buffer, adv_buffer(9), n));
            adv.b.set(new Int32Array(memory.buffer, adv_buffer(10), n));
            adv.c.set(new Int32Array(memory.buffer, adv_buffer(11), n));
            adv.d.set(new Int32Array(memory.buffer, adv_buffer(12), n));
            adv.tx.set(new Float64Array(memory.buffer, adv_buffer(13), n));
            adv.ty.set(new Float64Array(memory.buffer, adv_buffer(14), n));
            adv.r.set(new Float64Array(memory.buffer, adv_buffer(15), n));
            adv.rc.set(new Float64Array(memory.buffer, adv_buffer(16), n));
            background.set(new Float32Array(memory.buffer, adv_buffer(5), n));
            evap.set(new Float32Array(memory.buffer, adv_buffer(6), n));
            advRustReady = true;
            return true;
        } catch (e) {
            background.set(bg0);
            evap.set(ev0);
            return false;
        }
    }
    function advectIterate(M, rain, IT) {
        if (!advKernel || !advRustReady)
            return false;
        try {
            const { memory, adv_buffer, adv_iterate } = advKernel;
            const n = M.length;
            new Float32Array(memory.buffer, adv_buffer(17), n).set(M);
            adv_iterate(IT);
            rain.set(new Float32Array(memory.buffer, adv_buffer(19), n));
            return true;
        } catch (e) { return false; }
    }
    // 海岸热异常平流（simulate 内拆出）：纬向两遍 + 经向两遍扫描，逐行常数含 tanh/exp 由 JS 预算传入 Rust。
    function coastalAdvectJs(anomaly, coastalAnomaly, isLand, lat, cosLat, hE, fE, retro, cellKm, cW, cH) {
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
    let cadvKernel = null;
    function bindCoastAdvect(instance) {
        cadvKernel = instance.exports;
    }
    function bindCoastAdvectFallback() {
        cadvKernel = null;
    }
    function coastalAdvect(anomaly, coastalAnomaly, isLand, lat, cosLat, hE, fE, retro, cellKm, cW, cH) {
        if (!cadvKernel)
            return false;
        try {
            const { memory, cadv_prepare, cadv_buffer, cadv_run } = cadvKernel;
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
            new Float32Array(memory.buffer, cadv_buffer(0), n).set(anomaly);
            new Float32Array(memory.buffer, cadv_buffer(1), n).set(coastalAnomaly);
            new Uint8Array(memory.buffer, cadv_buffer(2), n).set(isLand);
            new Float64Array(memory.buffer, cadv_buffer(3), cH).set(west);
            new Float64Array(memory.buffer, cadv_buffer(4), cH).set(kNeg);
            new Float64Array(memory.buffer, cadv_buffer(5), cH).set(kPos);
            cadv_run(Math.exp(-cellKm / 440));
            coastalAnomaly.set(new Float32Array(memory.buffer, cadv_buffer(1), n));
            return true;
        } catch (e) { return false; }
    }
    // 逐季温度场（simulate 季节循环内拆出）：逐行常量含 tanh/exp 由 JS 预算（Rust 路径）或行内现算（JS 路径）；
    // normalAdjustment 经 normAt 回调复用 simulate 闭包（Rust 路径不走回调，改预算 upwindRidge）。
    function temperatureSeasonJs(T, seaBreeze, T0ann, first, normAt, isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, fetchEastSea, fetchWestSea, coastLand, coastReach, annualAir, Qs, Qprev, Qann, lat, declSeason, seasonResponse, hE, tempBias, fluxTerm, cW, cH) {
        for (let y = 0; y < cH; y++) {
            const al = Math.abs(lat[y]), ta = annualAir[y];
            const seasonPhase = declSeason * Math.tanh(lat[y] / 9) / EARTH_TILT;
            const oceanWinter = 5.5 * Math.exp(-Math.pow((al - 51) / 12, 2)) * (1 - 0.65 * seasonPhase);
            const moistLowland = 2.8 * Math.exp(-Math.pow((al - 32) / 10, 2));
            const inversion = 5.5 * Math.exp(-Math.pow((al - hE + 13) / 11, 2));
            const seasonal = seasonResponse * (1 + 0.4 * smoothstep(42, 64, al) * (1 - smoothstep(72, 88, al))) * (0.6 + 0.4 * smoothstep(10, 30, al));
            const summerIce = 1 - 0.5 * smoothstep(66, 82, al);
            const tropicalLand = 1.5 * smoothstep(2, 12, al) * (1 - smoothstep(18, 35, al));
            const continentalCooling = 4 * smoothstep(25, 45, al) * (1 - smoothstep(55, 70, al)) + 2 * smoothstep(62, 80, al);
            const iceAlbedo = 2.5 * smoothstep(-9, -15, ta);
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
                let t;
                if (isLand[i]) {
                  const onshoreMix = Math.max(0, breeze) * 0.055;
                  t = ta + landSwing - onshoreMix * contrast + coastalAnomaly[i] + tropicalLand - continentalCooling * continW[i] - iceAlbedo;
                } else {
                  const offshoreMix = Math.max(0, -breeze) * 0.016;
                  t = ta + oceanSwing + offshoreMix * contrast + anomaly[i];
                  if (t < -1.8) t = -1.8 + 0.55 * (t + 1.8);
                }
                const shore = coastLand[i];
                if (shore >= 0) {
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
    let tempKernel = null;
    function bindTemperature(instance) {
        tempKernel = instance.exports;
    }
    function bindTemperatureFallback() {
        tempKernel = null;
    }
    function temperatureSeason(T, seaBreeze, T0ann, first, season, tilt, isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, coastLand, coastReach, distOcean, distLand, eC, regionalLand, fetchEastSea, fetchWestSea, fetchEquatorSea, fetchEastLee, fetchWestLee, normalBands, annualAir, Qs, Qprev, Qann, lat, declSeason, seasonResponse, hE, cellKm, tempBias, fluxTerm, cW, cH) {
        if (!tempKernel)
            return false;
        try {
            const { memory, temp_prepare, temp_buffer, temp_run } = tempKernel;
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
                const seasonal = seasonResponse * (1 + 0.4 * smoothstep(42, 64, al) * (1 - smoothstep(72, 88, al))) * (0.6 + 0.4 * smoothstep(10, 30, al));
                const summerIce = 1 - 0.5 * smoothstep(66, 82, al);
                const tropicalLand = 1.5 * smoothstep(2, 12, al) * (1 - smoothstep(18, 35, al));
                const continentalCooling = 4 * smoothstep(25, 45, al) * (1 - smoothstep(55, 70, al)) + 2 * smoothstep(62, 80, al);
                const iceAlbedo = 2.5 * smoothstep(-9, -15, ta);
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
                if (j >= 0) {
                    const b = normalBands[(i / cW) | 0];
                    ridge[i] = Math.log1p((b[2] * fetchWestLee[j] + b[0] * fetchEastLee[j]) / 650);
                }
            }
            const buf = () => memory.buffer;
            new Float32Array(buf(), temp_buffer(2), n).set(T0ann);
            new Uint8Array(buf(), temp_buffer(3), n).set(isLand);
            new Float32Array(buf(), temp_buffer(4), n).set(lakeCover);
            new Float32Array(buf(), temp_buffer(5), n).set(continW);
            new Float32Array(buf(), temp_buffer(6), n).set(continS);
            new Float32Array(buf(), temp_buffer(7), n).set(coastalAnomaly);
            new Float32Array(buf(), temp_buffer(8), n).set(anomaly);
            new Int32Array(buf(), temp_buffer(9), n).set(coastLand);
            new Float32Array(buf(), temp_buffer(10), n).set(coastReach);
            new Float32Array(buf(), temp_buffer(11), n).set(distOcean);
            new Float32Array(buf(), temp_buffer(12), n).set(distLand);
            new Float32Array(buf(), temp_buffer(13), n).set(eC);
            new Float32Array(buf(), temp_buffer(14), n).set(regionalLand);
            new Float32Array(buf(), temp_buffer(15), n).set(fetchEastSea);
            new Float32Array(buf(), temp_buffer(16), n).set(fetchWestSea);
            new Float32Array(buf(), temp_buffer(17), n).set(fetchEquatorSea);
            new Float32Array(buf(), temp_buffer(18), n).set(fetchEastLee);
            new Float32Array(buf(), temp_buffer(19), n).set(fetchWestLee);
            new Float64Array(buf(), temp_buffer(20), cH * ROWP).set(rc);
            new Float64Array(buf(), temp_buffer(21), cH * 4).set(bands);
            new Float64Array(buf(), temp_buffer(22), n).set(ridge);
            new Float64Array(buf(), temp_buffer(23), 32).set(TEMP_NORMAL);
            temp_run(first ? 1 : 0, cellKm, tempBias, fluxTerm);
            T.set(new Float32Array(buf(), temp_buffer(0), n));
            seaBreeze.set(new Float32Array(buf(), temp_buffer(1), n));
            T0ann.set(new Float32Array(buf(), temp_buffer(2), n));
            return true;
        } catch (e) { return false; }
    }
    // 逐季气压场 Pp（simulate 季节循环内拆出）：四项纬带高斯 exp 由 JS 兜底原样、Rust 直算（容差验收）。
    function pressureFieldsJs(Pp, thB, lat, itczArr, itczBase, itczMix, hE, fE, cW, cH) {
for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]), ap = Math.abs(ph);
                const p0 = 1011 - 5 * Math.exp(-Math.pow(ph / 8, 2)) + 10 * Math.exp(-Math.pow((ap - hE) / 9, 2)) - 11 * Math.exp(-Math.pow((ap - fE) / 9, 2)) + 9 * Math.exp(-Math.pow((ap - 90) / 14, 2));
                Pp[y * cW + x] = p0 + thB[y * cW + x];
            }
    }
    let pressKernel = null;
    function bindPressure(instance) {
        pressKernel = instance.exports;
    }
    function bindPressureFallback() {
        pressKernel = null;
    }
    function pressureFields(Pp, thB, lat, itczArr, itczBase, itczMix, hE, fE, cW, cH) {
        if (!pressKernel)
            return false;
        try {
            const { memory, press_prepare, press_buffer, press_run } = pressKernel;
            const n = cW * cH;
            if (!press_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, press_buffer(1), n).set(thB);
            new Float32Array(memory.buffer, press_buffer(2), cH).set(lat);
            new Float32Array(memory.buffer, press_buffer(3), cW).set(itczArr);
            new Float32Array(memory.buffer, press_buffer(4), cH).set(itczMix);
            press_run(hE, fE, itczBase);
            Pp.set(new Float32Array(memory.buffer, press_buffer(0), n));
            return true;
        } catch (e) { return false; }
    }
    // 逐季风场（simulate 季节循环内拆出）：三圈环流+梯度风+越赤道气流，sin/cos/tanh/exp 直算（容差验收）。
    function windFieldsJs(u, v, seaBreeze, Pp, rowPressure, lat, cosLat, regionalLand, fetchEquatorSea, fetchEquatorDeepSea, coastX, coastY, itczArr, itczBase, itczMix, declSeason, declPrev, cellKm, hE, fE, retro, cW, cH) {
for (let y = 0; y < cH; y++) {
            const dxKm = cellKm * Math.max(0.08, cosLat[y]);
            // 科氏偏转随纬度连续变化（赤道处为 0），不在赤道两侧突然翻转
            const defl = -retro * 45 * D2R * Math.max(-1, Math.min(1, lat[y] / 12));
            const cd = Math.cos(defl), sd = Math.sin(defl);
            for (let x = 0; x < cW; x++) {
                const ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]), ap = Math.abs(ph), sg = ph >= 0 ? 1 : -1;
                let u0, v0;
                // 三圈环流：各圈交界处风速连续（信风在副高处平滑减弱到 0，再接西风带）
                if (ap < hE) {
                    const t = ap / hE;
                    u0 = -6 * (0.5 + 0.5 * Math.sin(Math.PI * t)) * (1 - smoothstep(0.62, 1, t));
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
    let windKernel = null;
    function bindWind(instance) {
        windKernel = instance.exports;
    }
    function bindWindFallback() {
        windKernel = null;
    }
    function windFields(u, v, seaBreeze, Pp, rowPressure, lat, cosLat, regionalLand, fetchEquatorSea, fetchEquatorDeepSea, coastX, coastY, itczArr, itczBase, itczMix, declSeason, declPrev, cellKm, hE, fE, retro, cW, cH) {
        if (!windKernel)
            return false;
        try {
            const { memory, wind_prepare, wind_buffer, wind_run } = windKernel;
            const n = cW * cH;
            if (!wind_prepare(cW, cH))
                return false;
            const buf = () => memory.buffer;
            new Float32Array(buf(), wind_buffer(2), n).set(seaBreeze);
            new Float32Array(buf(), wind_buffer(3), n).set(Pp);
            new Float32Array(buf(), wind_buffer(4), cH).set(rowPressure);
            new Float32Array(buf(), wind_buffer(5), cH).set(lat);
            new Float32Array(buf(), wind_buffer(6), cH).set(cosLat);
            new Float32Array(buf(), wind_buffer(7), n).set(regionalLand);
            new Float32Array(buf(), wind_buffer(8), n).set(fetchEquatorSea);
            new Float32Array(buf(), wind_buffer(9), n).set(fetchEquatorDeepSea);
            new Float32Array(buf(), wind_buffer(10), n).set(coastX);
            new Float32Array(buf(), wind_buffer(11), n).set(coastY);
            new Float32Array(buf(), wind_buffer(12), cW).set(itczArr);
            new Float32Array(buf(), wind_buffer(13), cH).set(itczMix);
            wind_run(declSeason, declPrev, cellKm, hE, fE, retro, itczBase);
            u.set(new Float32Array(buf(), wind_buffer(0), n));
            v.set(new Float32Array(buf(), wind_buffer(1), n));
            seaBreeze.set(new Float32Array(buf(), wind_buffer(2), n));
            return true;
        } catch (e) { return false; }
    }
    // ITCZ（simulate 内拆出）：加权核（逐经度 exp 加权）入 Rust、平滑+摆动尾段留 JS；JS 全函数为兜底。
    function itczOfJs(T, s, isLand, cosLat, lat, declSeason, itczN, seasonalNoise, cW, cH) {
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
        a.base = base;
        return a; // 存的是相对基准纬度的偏移
    }
    function itczTailJs(a, s, base, lim, itczN, seasonalNoise, cW) {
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
        a.base = base;
        return a; // 存的是相对基准纬度的偏移
    }
    let itczKernel = null;
    function bindItcz(instance) {
        itczKernel = instance.exports;
    }
    function bindItczFallback() {
        itczKernel = null;
    }
    function itczCore(out, T, isLand, cosLat, lat, base, cW, cH) {
        if (!itczKernel)
            return false;
        try {
            const { memory, itcz_prepare, itcz_buffer, itcz_run } = itczKernel;
            if (!itcz_prepare(cW, cH))
                return false;
            new Float32Array(memory.buffer, itcz_buffer(1), cW * cH).set(T);
            new Uint8Array(memory.buffer, itcz_buffer(2), cW * cH).set(isLand);
            new Float32Array(memory.buffer, itcz_buffer(3), cH).set(cosLat);
            new Float32Array(memory.buffer, itcz_buffer(4), cH).set(lat);
            itcz_run(base);
            out.set(new Float32Array(memory.buffer, itcz_buffer(0), cW));
            return true;
        } catch (e) { return false; }
    }
    // 降水蒸发预备段（simulate 季节循环内拆出）：evap/background/rateB/M 逐格计算，cl 的 simplex 调用留 JS。
    function precipEvapJs(M, evap, rateB, background, T, u, v, Pp, anomaly, isLand, lakeCover, distOcean, eC, lat, itczArr, itczBase, itczMix, itczWidth, itczN, phase, hE, fE, cW, cH) {
for (let y = 0; y < cH; y++) {
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x, ph = lat[y] - (itczBase + itczArr[x] * itczMix[y]);
                if (!isLand[i]) {
                  // 暖流维持海气湿差，冷流抑制蒸发；风速决定水汽交换的强弱。
                  const exchange = 0.89 + 0.025 * Math.min(12, Math.hypot(u[i], v[i]));
                  evap[i] = Math.max(0.1, Math.min(1.35, (T[i] + 7) / 34)) * (1 + 0.045 * anomaly[i]) * exchange;
                }
                if (isLand[i] && lakeCover[i]) evap[i] = lakeCover[i] * Math.max(0, Math.min(0.045, (T[i] + 3) * 0.0015));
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
                const polarSnow = 24 * smoothstep(fE + 5, 80, Math.abs(lat[y]));
                background[i] = ((24 + 160 * convergence * cl + 84 * storm) * capacity + polarSnow) * reach;
                let r = 0.02 + 0.13 * cl * convergence + 0.0045 * Math.max(0, 1011 - Pp[i]);
                r *= Math.max(0.22, Math.min(1, 1 - Math.max(0, Pp[i] - 1014) * 0.06));
                if (isLand[i] && T[i] > 12)
                    r += 0.03 * Math.min(1, (T[i] - 12) / 14); // 夏季对流
                r *= 1 - 0.4 * smoothstep(-6, -14, T[i]);
                rateB[i] = r;
                M[i] = evap[i];
            }
        }
    }
    let evapKernel = null;
    function bindPrecipEvap(instance) {
        evapKernel = instance.exports;
    }
    function bindPrecipEvapFallback() {
        evapKernel = null;
    }
    function precipEvap(M, evap, rateB, background, T, u, v, Pp, anomaly, isLand, lakeCover, distOcean, eC, lat, itczArr, itczBase, itczMix, itczWidth, itczN, phase, hE, fE, cW, cH) {
        if (!evapKernel)
            return false;
        try {
            const { memory, evap_prepare, evap_buffer, evap_run } = evapKernel;
            const n = cW * cH;
            if (!evap_prepare(cW, cH))
                return false;
            const cl = new Float64Array(n);
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++)
                    cl[y * cW + x] = 1 + 0.38 * itczN(x / cW * 11 + phase * 5.3, y / cH * 5) + 0.15 * itczN(x / cW * 31, y / cH * 13 + 9);
            const buf = () => memory.buffer;
            new Float32Array(buf(), evap_buffer(4), n).set(T);
            new Float32Array(buf(), evap_buffer(5), n).set(u);
            new Float32Array(buf(), evap_buffer(6), n).set(v);
            new Float32Array(buf(), evap_buffer(7), n).set(Pp);
            new Float32Array(buf(), evap_buffer(8), n).set(anomaly);
            new Uint8Array(buf(), evap_buffer(9), n).set(isLand);
            new Float32Array(buf(), evap_buffer(10), n).set(lakeCover);
            new Float32Array(buf(), evap_buffer(11), n).set(distOcean);
            new Float32Array(buf(), evap_buffer(12), n).set(eC);
            new Float32Array(buf(), evap_buffer(13), cH).set(lat);
            new Float32Array(buf(), evap_buffer(14), cW).set(itczArr);
            new Float32Array(buf(), evap_buffer(15), cH).set(itczMix);
            new Float32Array(buf(), evap_buffer(16), cW).set(itczWidth);
            new Float64Array(buf(), evap_buffer(17), n).set(cl);
            evap_run(hE, fE, itczBase);
            evap.set(new Float32Array(buf(), evap_buffer(0), n));
            rateB.set(new Float32Array(buf(), evap_buffer(1), n));
            background.set(new Float32Array(buf(), evap_buffer(2), n));
            M.set(new Float32Array(buf(), evap_buffer(3), n));
            return true;
        } catch (e) { return false; }
    }
    // 降水终算段（simulate 季节循环内拆出）：海岸链闸门 + RAIN 归一订正 + 过境天气瞬时降水，exp/pow 直算（容差验收）。
    function precipFinalJs(pr, passing, weightsByCell, normAt, s, rain, background, isLand, coastLand, distLand, distOcean, eC, regionalLand, coastalAnomaly, seaBreeze, windSea, T, Pp, u, v, contin, fetchEastSea, fetchWestSea, fetchEquatorSea, fetchEastLee, fetchWestLee, influence, transient, latArr, itczArr, itczBase, itczMix, normalBands, declSeason, tilt, cellKm, moisture, vapourGain, extraMoisture, hE, fE, cW, cH) {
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
            const westWind = smoothstep(hE - 4, hE + 10, beltLatitude);
            const coastalMix = isLand[i] ? 1 : shore < 0 ? 0 : Math.max(0, 1 - distLand[i] / (3 * cellKm));
            // 此处的输送场为无量纲通量。海陆分别按一季有效输送量折合毫米。
            const rainMm = rain[i] * (14400 - 2000 * coastalMix);
            let mm = (rainMm > 900 ? 900 + (rainMm - 900) * 0.4 : rainMm) + background[i];
            if (shore >= 0) {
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
                const westerlyLee = smoothstep(hE + 6, hE + 17, al) *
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
            if (shore >= 0) {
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
            }
        
          }
        }
    }
    let precipKernel = null;
    function bindPrecip(instance) {
        precipKernel = instance.exports;
    }
    function bindPrecipFallback() {
        precipKernel = null;
    }
    function precipFinal(pr, passing, weightsByCell, s, rain, background, isLand, coastLand, distLand, distOcean, eC, regionalLand, coastalAnomaly, seaBreeze, windSea, T, Pp, u, v, contin, fetchEastSea, fetchWestSea, fetchEquatorSea, fetchEastLee, fetchWestLee, influence, transient, latArr, itczArr, itczBase, itczMix, normalBands, declSeason, tilt, cellKm, moisture, vapourGain, extraMoisture, hE, fE, cW, cH) {
        if (!precipKernel)
            return false;
        try {
            const { memory, precip_prepare, precip_buffer, precip_run } = precipKernel;
            const n = cW * cH;
            if (!precip_prepare(cW, cH))
                return false;
            const bands = new Float64Array(cH * 4), ridge = new Float64Array(n);
            const summerRow = new Float64Array(cH), winterRow = new Float64Array(cH), springRow = new Float64Array(cH), warmRow = new Float64Array(cH);
            for (let y = 0; y < cH; y++) {
                for (let k = 0; k < 4; k++)
                    bands[y * 4 + k] = normalBands[y][k];
                const warm = (declSeason / 23.44) * Math.tanh(latArr[y] / 9);
                warmRow[y] = warm;
                summerRow[y] = Math.max(0, Math.min(1, warm));
                winterRow[y] = Math.max(0, Math.min(1, -warm));
                springRow[y] = (s === 0 ? 1 : s === 2 ? -1 : 0) * Math.tanh(latArr[y] / 9) * tilt / EARTH_TILT;
            }
            for (let i = 0; i < n; i++) {
                const j = coastLand[i];
                if (j >= 0) {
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
            new Float32Array(buf(), precip_buffer(3), n).set(rain);
            new Float32Array(buf(), precip_buffer(4), n).set(background);
            new Float32Array(buf(), precip_buffer(5), n).set(coastalAnomaly);
            new Float32Array(buf(), precip_buffer(6), n).set(seaBreeze);
            new Float32Array(buf(), precip_buffer(7), n).set(windSea);
            new Float32Array(buf(), precip_buffer(8), n).set(T);
            new Float32Array(buf(), precip_buffer(9), n).set(Pp);
            new Float32Array(buf(), precip_buffer(10), n).set(u);
            new Float32Array(buf(), precip_buffer(11), n).set(v);
            new Float32Array(buf(), precip_buffer(12), n).set(contin);
            new Float32Array(buf(), precip_buffer(13), n).set(distLand);
            new Float32Array(buf(), precip_buffer(14), n).set(distOcean);
            new Float32Array(buf(), precip_buffer(15), n).set(eC);
            new Float32Array(buf(), precip_buffer(16), n).set(regionalLand);
            new Float32Array(buf(), precip_buffer(17), n).set(fetchEastSea);
            new Float32Array(buf(), precip_buffer(18), n).set(fetchWestSea);
            new Float32Array(buf(), precip_buffer(19), n).set(fetchEquatorSea);
            new Float32Array(buf(), precip_buffer(20), n).set(fetchEastLee);
            new Float32Array(buf(), precip_buffer(21), n).set(fetchWestLee);
            for (let k = 0; k < 7; k++)
                new Float32Array(buf(), precip_buffer(22 + k), n).set(influence[k]);
            for (let d = 0; d < 8; d++)
                new Float32Array(buf(), precip_buffer(29 + d), n).set(transient.fields[d]);
            new Uint8Array(buf(), precip_buffer(37), n).set(isLand);
            new Int32Array(buf(), precip_buffer(38), n).set(coastLand);
            new Float32Array(buf(), precip_buffer(39), cH).set(latArr);
            new Float32Array(buf(), precip_buffer(40), cW).set(itczArr);
            new Float32Array(buf(), precip_buffer(41), cH).set(itczMix);
            new Float64Array(buf(), precip_buffer(42), cH * 4).set(bands);
            new Float64Array(buf(), precip_buffer(43), n).set(ridge);
            new Float64Array(buf(), precip_buffer(44), 32).set(RAIN_NORMAL);
            new Float64Array(buf(), precip_buffer(45), 20).set(MOISTURE_PATH);
            new Float64Array(buf(), precip_buffer(46), 16).set(dirs);
            new Float64Array(buf(), precip_buffer(47), cH).set(summerRow);
            new Float64Array(buf(), precip_buffer(48), cH).set(winterRow);
            new Float64Array(buf(), precip_buffer(49), cH).set(springRow);
            new Float64Array(buf(), precip_buffer(50), cH).set(warmRow);
            precip_run(hE, fE, cellKm, moisture, vapourGain, extraMoisture, itczBase);
            pr.set(new Float32Array(buf(), precip_buffer(0), n));
            passing.set(new Float32Array(buf(), precip_buffer(1), n));
            weightsByCell.set(new Float32Array(buf(), precip_buffer(2), n));
            return true;
        } catch (e) { return false; }
    }
    function simulate(P, cfg, progress) {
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
        const distOcean = chamfer(cW, cH, i => !isLand[i], cellKm, C.cosLat);
        const distLand = chamfer(cW, cH, i => isLand[i], cellKm, C.cosLat);
        const retro = cfg.retro ? -1 : 1;
        const tilt = cfg.tilt, S0 = cfg.flux;
        const decl = [0, tilt, 0, -tilt], prev = [3, 0, 1, 2];
        const ring = cfg.moons === 'ring';
        // 日照（逐行）
        const Q = [0, 1, 2, 3].map(() => new Float32Array(cH));
        const Qann = new Float32Array(cH), annualAir = new Float32Array(cH);
        const ringShadow = (lat, declination) => ring ? 1 - .28 * smoothstep(0, 5, -Math.sign(lat) * declination)
            * smoothstep(4, 10, Math.abs(lat)) * (1 - smoothstep(28, 36, Math.abs(lat))) : 1;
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
        const regionalLand = blur(landC, cW, cH, Math.max(2, Math.round(650 / cellKm)), 2);
        const influence = circulationContext(C, regionalLand, eC, cellKm, retro);
        const coastLand = nearestCoastLand(C, isLand, distLand, cellKm);
        const fetch = marineExposure(C, isLand, eC, cellKm, retro);
        // 问卷中 1.0× 到 1.2× 的额外水汽延长天气系统的输送距离。
        // 仍沿八个方向追溯实际海面，途中最高山脊削弱背风侧的补给。
        const extraMoisture = Math.max(0, Math.min(1, (cfg.moisture - 1) / 0.2));
        const transient = transientFetch(C, landC, eC, cellKm, 2400 * (1 + extraMoisture));
        const warming = Math.max(0, cfg.tempBias + 80 * (S0 / EARTH_FLUX - 1));
        // 暖空气能携带更多水汽，只放大海洋输送项，增益不超过一倍。
        const vapourGain = 1 + Math.min(1, 0.07 * warming);
        const fronts = [], frontWeight = [];
        const normalValues = new Float64Array(32), pathValues = new Float64Array(MOISTURE_PATH.length);
        const normalBands = Array.from(C.lat, latitude => {
            const a = Math.abs(latitude);
            return [Math.exp(-Math.pow(a / Math.max(9, hE * 0.6), 2)),
                    Math.exp(-Math.pow((a - (hE - 3)) / 14, 2)),
                    Math.exp(-Math.pow((a - (hE + fE) / 2 - 2) / 15, 2)),
                    Math.max(0, Math.min(1, (a - fE + 5) / 25))];
        });
        function normalAdjustment(y, i, season, base, weights) {
            const j = coastLand[i];
            if (j < 0) return 0;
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
        const signedDistance = i => distOcean[i] - distLand[i];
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
        const seasonalNoise = smoothstep(0, EARTH_TILT, tilt);
        const T0ann = new Float32Array(N);
        const itczN = G.Noise.simplex2(cfg.seed + 707);
        // 逐经度的赤道辐合带：跟随热赤道（夏季大陆把它拉向高纬 → 季风），沿经度平滑并带轻微摆动，
        // 不再是一条按纬度画死的直线（否则雨林带、沙漠边缘、风带都会被横向切成直线）。
        function itczOf(T, s) {
            const base = 0.45 * decl[s], lim = Math.abs(decl[s]) * 1.05 + 4, out = new Float32Array(cW);
            if (itczCore(out, T, isLand, C.cosLat, C.lat, base, cW, cH))
                return itczTailJs(out, s, base, lim, itczN, seasonalNoise, cW);
            return itczOfJs(T, s, isLand, C.cosLat, C.lat, decl[s], itczN, seasonalNoise, cW, cH);
        }
        // 某格所用的辐合带纬度：偏移只作用于热带与副热带，向高纬渐隐（否则极区格距极小，经向起伏会被放大成竖条纹）
        const itczMix = Float32Array.from(C.lat, la => 1 - smoothstep(28, 62, Math.abs(la)));
        const itczAt = (A, x, y) => A.base + A[x] * itczMix[y];
        const contin = new Float32Array(N);
        for (let i = 0; i < N; i++)
            contin[i] = isLand[i] ? Math.min(1, distOcean[i] / 1800) : 0;
        // 中高纬盛行风把大陆的冷暖信号带向下风岸。
        const continW = new Float32Array(N), continS = new Float32Array(N);
        {
            const adv = new Float32Array(N), keepOcean = Math.exp(-cellKm / 450), keepLand = Math.exp(-cellKm / 2600);
            for (let y = 0; y < cH; y++) {
                const o = y * cW, wBelt = smoothstep(hE - 10, hE + 6, Math.abs(C.lat[y]));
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
            const advB = blur(adv, cW, cH, 2, 1);
            for (let i = 0; i < N; i++)
                if (isLand[i]) {
                    const c = Math.max(contin[i], Math.min(1, advB[i]));
                    continW[i] = c;
                    continS[i] = 0.5 * (contin[i] + c);
                }
        }
        const correctWind = G.SeasonalNormals.windCorrection(P, cfg, isLand, eC, cellKm, hE, distOcean, distLand,
            coastX, coastY, coastReach, coastalAnomaly, fetch, curU, curV, blur);
        let adv = null;
        for (let s = 0; s < 4; s++) {
            progress('四季气候 · ' + SEASONS[s], 0.55 + s * 0.05);
            const phase = s * seasonalNoise;
            const T = new Float32Array(N), seaBreeze = new Float32Array(N);
            if (!temperatureSeason(T, seaBreeze, T0ann, s === 0, s, tilt, isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, coastLand, coastReach, distOcean, distLand, eC, regionalLand, fetch.east.sea, fetch.west.sea, fetch.equator.sea, fetch.east.lee, fetch.west.lee, normalBands, annualAir, Q[s], Q[prev[s]], Qann, C.lat, decl[s], seasonResponse, hE, cellKm, cfg.tempBias, 80 * (S0 / EARTH_FLUX - 1), cW, cH))
                temperatureSeasonJs(T, seaBreeze, T0ann, s === 0, (y, i, base) => normalAdjustment(y, i, s, base, TEMP_NORMAL), isLand, lakeCover, continW, continS, coastalAnomaly, anomaly, fetch.east.sea, fetch.west.sea, coastLand, coastReach, annualAir, Q[s], Q[prev[s]], Qann, C.lat, decl[s], seasonResponse, hE, cfg.tempBias, 80 * (S0 / EARTH_FLUX - 1), cW, cH);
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
            const thB = blur(th, cW, cH, 5, 2);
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
            const windSea = windMarine(C, isLand, eC, cellKm, u, v, 3000);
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
                precipFinalJs(pr, passing, weightsByCell, (y, i, base) => normalAdjustment(y, i, s, base, RAIN_NORMAL), s, rain, background, isLand, coastLand, distLand, distOcean, eC, regionalLand, coastalAnomaly, seaBreeze, windSea, T, Pp, u, v, contin, fetch.east.sea, fetch.west.sea, fetch.equator.sea, fetch.east.lee, fetch.west.lee, influence, transient, C.lat, itczX, itczX.base, itczMix, normalBands, decl[s], tilt, cellKm, cfg.moisture, vapourGain, extraMoisture, hE, fE, cW, cH);
            const precip = blur(pr, cW, cH, 1, 1);
            // Roundoff in the moving sum can leave a trace of negative rain in dry cells.
            for (let i = 0; i < precip.length; i++)
                if (precip[i] < 0)
                    precip[i] = 0;
            Ps.push(precip);
            fronts.push(blur(passing, cW, cH, 1, 1));
            frontWeight.push(blur(weightsByCell, cW, cH, 1, 1));
        }
        G.SeasonalNormals.adjust(C, landC, eC, cellKm, hE, cfg, T0, T0ann, Ps, U, V, distOcean, coastalAnomaly, blur);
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
    const BIOMES = [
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
    function temperatureMonths(t0, t1, t2, t3, out = {}) {
        const mean = (t0 + t1 + t2 + t3) / 4;
        const a = (t0 - t2) * annualScale, b = (t1 - t3) * annualScale;
        const c = (t0 + t2 - t1 - t3) * 0.375;
        let tmin = Infinity, tmax = -Infinity, warmMonths = 0;
        for (let m = 0; m < 6; m++) {
            const mid = mean + c * monthSemi[m], swing = Math.abs(a * monthCos[m] + b * monthSin[m]);
            const low = mid - swing, high = mid + swing;
            tmin = Math.min(tmin, low);
            tmax = Math.max(tmax, high);
            warmMonths += (low > 10) + (high > 10);
        }
        out.tmin = tmin;
        out.tmax = tmax;
        out.warmMonths = warmMonths;
        return out;
    }
    const continentalSummerDry = [14, 27, 28, 29], continentalWinterDry = [15, 22, 23, 24];
    const isPolar = k => k === 20 || k === 21;
    // Each season stores a three-month total. Reconstruct a limited slope and curvature
    // within the quarter, preserving its total even at a nearly rainless seasonal minimum.
    function monthlyRain(previous, current, next, out, i) {
        const mean = current / 3, slope = (next - previous) / 18, curve = (previous + next - 2 * current) / 162;
        const low = Math.min(curve - slope, -2 * curve, curve + slope);
        const limit = low < -0.70 * mean ? -0.70 * mean / low : 1;
        out[i] = mean + limit * (curve - slope);
        out[i + 1] = mean - limit * 2 * curve;
        out[i + 2] = Math.max(0, current - out[i] - out[i + 1]);
    }
    function derive(P, K, cfg, progress) {
        const W = P.W, H = P.H, N = W * H, cW = K.cW, cH = K.cH;
        progress('气候分类', 0.76);
        const up = a => P.upsample(a, cW, cH, W, H);
        const Ts = K.T0.map(up), Ps = K.Ps.map(up);
        const Tann = new Float32Array(N), Pann = new Float32Array(N), snowLine = new Float32Array(N);
        const koppen = new Uint8Array(N), biome = new Uint8Array(N), snow = new Uint8Array(N), frost = new Uint8Array(N), veg = new Uint8Array(N);
        const dryStress = new Uint8Array(N), wetStress = new Uint8Array(N), thermalStress = new Uint8Array(N);
        const cropRain = new Uint8Array(N), cropHeat = new Uint8Array(N);
        const e = P.elev, lakes = P.editedLakes || P.terrainImport?.lakes, month = {}, rainMonths = new Float64Array(12);
        const sn2 = G.Noise.simplex2(cfg.seed + 818);
        const reliefStep = Math.max(1, Math.round(50 * W / (2 * Math.PI * cfg.radius)));
        for (let y = 0; y < H; y++) {
            // 半球权重：赤道附近冬夏两季逐渐交换（±10° 内线性过渡），不再在赤道上硬翻转而切出一条直线
            const latY = 90 - (y + 0.5) / H * 180, wN = Math.max(0, Math.min(1, 0.5 + latY / 20)), wS = 1 - wN;
            const reliefX = Math.round(reliefStep / Math.max(.2, Math.cos(latY * Math.PI / 180)));
            const northRow = Math.max(0, y - reliefStep) * W, southRow = Math.min(H - 1, y + reliefStep) * W;
            const energy = K.decl.map(d => Math.max(0.25, Math.min(1.65, insolation(latY, d, cfg.flux) / 340)));
            for (let x = 0; x < W; x++) {
                const i = y * W + x, h = e[i], land = h > 0 && !lakes?.[i];
                const lapse = 0.0065 * Math.max(0, h);
                const t0 = Ts[0][i] - lapse, t1 = Ts[1][i] - lapse, t2 = Ts[2][i] - lapse, t3 = Ts[3][i] - lapse;
                const ta = (t0 + t1 + t2 + t3) / 4;
                const p0 = Ps[0][i], p1 = Ps[1][i], p2 = Ps[2][i], p3 = Ps[3][i];
                const pa = p0 + p1 + p2 + p3;
                Tann[i] = ta;
                Pann[i] = pa;
                const sumT = wN * t1 + wS * t3, winT = wN * t3 + wS * t1, sumP = wN * p1 + wS * p3, winP = wN * p3 + wS * p1;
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
                    const heat = smoothstep(1, 14, t) * (1 - 0.9 * smoothstep(29, 39, t));
                    const laterHeat = smoothstep(0, 12, shoulder) * (1 - 0.82 * smoothstep(29, 39, shoulder));
                    const wet = smoothstep(20, 125 + 3.0 * Math.max(0, t), water);
                    const laterWet = smoothstep(15, 95 + 2.6 * Math.max(0, shoulder), nextWater);
                    thermalWindow = Math.max(thermalWindow, heat * (0.50 + 0.50 * laterHeat));
                    rainfed = Math.max(rainfed, heat * wet * (0.42 + 0.58 * laterHeat * laterWet));
                }
                cropHeat[i] = Math.round(255 * thermalWindow);
                cropRain[i] = Math.round(255 * rainfed);
                // 柯本
                let k;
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
                let b;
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
    G.Climate = { simulate, derive, waterYear, surfacePressure, temperatureMonths, isPolar, KOPPEN, BIOMES, SEASONS, blur, bindBlur, bindBlurFallback, bindAdvect, bindAdvectFallback, advectUpstream, advectIterate, advectUpstreamJs, advectIterateJs, bindCoastAdvect, bindCoastAdvectFallback, coastalAdvect, coastalAdvectJs, bindTemperature, bindTemperatureFallback, temperatureSeason, temperatureSeasonJs, normalTerms, TEMP_NORMAL, bindPressure, bindPressureFallback, pressureFields, pressureFieldsJs, bindWind, bindWindFallback, windFields, windFieldsJs, bindItcz, bindItczFallback, itczCore, itczOfJs, itczTailJs, bindPrecipEvap, bindPrecipEvapFallback, precipEvap, precipEvapJs, bindPrecip, bindPrecipFallback, precipFinal, precipFinalJs, bindChamfer, bindChamferFallback, chamfer, chamferJs, bindNearestCoastLand, bindNearestCoastLandFallback, nearestCoastLand, nearestCoastLandJs, bindCirculation, bindCirculationFallback, circulationContext, circulationContextJs, bindMarineExposure, bindMarineExposureFallback, marineExposure, marineExposureJs, bindWindMarine, bindWindMarineFallback, windMarine, windMarineJs, bindOceanTransport, bindOceanTransportFallback, oceanTransport, oceanTransportJs, bindTransientFetch, bindTransientFetchFallback, transientFetch, transientFetchJs, bindSeasonalOnshore, bindSeasonalOnshoreFallback, seasonalOnshore, seasonalOnshoreJs, bindSeasonalWater, bindSeasonalWaterFallback, seasonalWater, seasonalWaterJs };
})(typeof self !== 'undefined' ? self : this);
