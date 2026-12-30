    'use strict';
    const D2RSim = Math.PI / 180;
    function smoothstepSim(start: number, end: number, x: number) {
        const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
        return t * t * (3 - 2 * t);
    }
    const SEASONSSim = ['春分', '夏至', '秋分', '冬至'];
    // 以每 10° 的近海面年均气温近似地球纬向温度梯度；海拔、海陆与洋流订正在格点计算。
    const EARTH_AIR = [27.3, 27.0, 25.5, 21.5, 15, 8, 2, -5, -14, -20];
    const EARTH_FLUX = 1361, EARTH_TILT = 23.44;
    function insolation(latDeg: number, declDeg: number, S0: number) {
        const p = latDeg * D2RSim, d = declDeg * D2RSim;
        const x = -Math.tan(p) * Math.tan(d);
        const h0 = x >= 1 ? 0 : x <= -1 ? Math.PI : Math.acos(x);
        return S0 / Math.PI * (h0 * Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.sin(h0));
    }
    function chamferJs(W: number, H: number, isSrc: (i: number) => boolean, cellKm: number, cosLat: ArrayLike<number>) {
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
    const trapMapCl: WeakMap<object, Set<() => void>> = ((G as any).__atlasWasmTraps ||= new WeakMap());
    const validGridCl = (w: number, h: number) => Number.isInteger(w) && w > 0 && Number.isInteger(h) && h > 0;
    function registerWasmTrapCl(ex: object | null | undefined, fb: () => void) {
        if (!ex || typeof ex !== 'object') return;
        let set = trapMapCl.get(ex);
        if (!set) trapMapCl.set(ex, set = new Set());
        set.add(fb);
    }
    function poisonWasmCl(ex: object | null | undefined, fb: () => void) {
        const set = ex && trapMapCl.get(ex);
        if (set) {
            trapMapCl.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    }
    let chamferKernel: any = null;
    function bindChamfer(instance: any) {
        const exchamferKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exchamferKernel || !exchamferKernel.memory || ['chamfer_buffer','chamfer_prepare','chamfer_run'].some(n => typeof exchamferKernel[n] !== 'function')) { bindChamferFallback(); return; }
        chamferKernel = exchamferKernel;
        registerWasmTrapCl(exchamferKernel, () => { if (chamferKernel === exchamferKernel) bindChamferFallback(); });
    }
    function bindChamferFallback() {
        chamferKernel = null; // JS 兜底即 chamferJs 原两遍倒角传播
    }
    function chamfer(W: number, H: number, isSrc: (i: number) => boolean, cellKm: number, cosLat: ArrayLike<number>) {
        if (!chamferKernel || !validGridCl(W, H))
            return chamferJs(W, H, isSrc, cellKm, cosLat);
        const n = W * H;
        // 外部回调 isSrc 留在 WASM try 之外，避免业务异常误卸载内核。
        const mask = new Uint8Array(n);
        for (let i = 0; i < n; i++)
            mask[i] = isSrc(i) ? 1 : 0;
        const dxRow = new Float64Array(H), dgRow = new Float64Array(H);
        for (let y = 0; y < H; y++) {
            const dx = cellKm * Math.max(0.05, cosLat[y]);
            dxRow[y] = dx;
            dgRow[y] = Math.hypot(dx, cellKm);
        }
        const kernel = chamferKernel;
        try {
            const { memory, chamfer_prepare, chamfer_buffer, chamfer_run } = kernel;
            if (!chamfer_prepare(W, H, cellKm))
                return chamferJs(W, H, isSrc, cellKm, cosLat);
            new Uint8Array(memory.buffer, (chamfer_buffer(0) >>> 0), n).set(mask);
            new Float64Array(memory.buffer, (chamfer_buffer(2) >>> 0), H).set(dxRow);
            new Float64Array(memory.buffer, (chamfer_buffer(3) >>> 0), H).set(dgRow);
            chamfer_run();
            return new Float32Array(memory.buffer, (chamfer_buffer(1) >>> 0), n).slice();
        } catch (e) { poisonWasmCl(kernel, () => { if (chamferKernel === kernel) bindChamferFallback(); }); return chamferJs(W, H, isSrc, cellKm, cosLat); }
    }
    let blurKernel: any;
    function bindBlur(instance: any) {
        const exblurKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exblurKernel || !exblurKernel.memory || ['blur_buffer','blur_prepare','blur_run'].some(n => typeof exblurKernel[n] !== 'function')) { bindBlurFallback(); return; }
        blurKernel = exblurKernel;
        registerWasmTrapCl(exblurKernel, () => { if (blurKernel === exblurKernel) bindBlurFallback(); });
    }
    function bindBlurFallback() {
        blurKernel = null; // JS 兜底即下方 blurJs 原实现
    }
    function blurSim(a: ArrayLike<number>, W: number, H: number, r: number, passes = 1) {
        if (!blurKernel || !validGridCl(W, H) || a.length !== W * H || !Number.isInteger(r) || r < 0 || r >= Math.max(W, H) || !Number.isInteger(passes) || passes < 0 || passes > 0xFFFFFFFF)
            return blurJs(a, W, H, r, passes);
        const kernel = blurKernel;
        try {
            const { memory, blur_prepare, blur_buffer, blur_run } = kernel;
            if (!blur_prepare(W, H))
                return blurJs(a, W, H, r, passes);
            let buffer = memory.buffer;
            new Float32Array(buffer, (blur_buffer(0) >>> 0), a.length).set(a);
            blur_run(r, passes);
            buffer = memory.buffer;
            return new Float32Array(buffer, (blur_buffer(0) >>> 0), a.length).slice();
        } catch (e) {
            // WASM trap 时联动熔断同实例并走 JS 兜底。
            poisonWasmCl(kernel, () => { if (blurKernel === kernel) bindBlurFallback(); });
            return blurJs(a, W, H, r, passes);
        }
    }
    function blurJs(a: ArrayLike<number>, W: number, H: number, r: number, passes = 1) {
        let src = Float32Array.from(a), tmp = new Float32Array(a.length);
        for (let p = 0; p < passes; p++) {
            for (let y = 0; y < H; y++) {
                let acc = 0;
                const o = y * W;
                // 环绕取模须对负数也生效（r > W 时 (k+W)%W 仍可为负）：与 Rust 的 rem_euclid 对齐，
                // 否则半径大于宽度时读到 undefined 整行变 NaN，与 WASM 路径分叉。
                for (let k = -r; k <= r; k++)
                    acc += src[o + (((k % W) + W) % W)];
                for (let x = 0; x < W; x++) {
                    tmp[o + x] = acc / (2 * r + 1);
                    acc += src[o + ((x + r + 1) % W + W) % W] - src[o + (((x - r) % W) + W) % W];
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
    function oceanTransportJs(C: any, isLand: ArrayLike<number>, distLand: ArrayLike<number>, westD: ArrayLike<number>, eastD: ArrayLike<number>, cellKm: number, hE: number, fE: number, retro: number, annualAir: ArrayLike<number>) {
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
    let oceanKernel: any = null;
    function bindOceanTransport(instance: any) {
        const exoceanKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exoceanKernel || !exoceanKernel.memory || ['ocean_buffer','ocean_prepare','ocean_run'].some(n => typeof exoceanKernel[n] !== 'function')) { bindOceanTransportFallback(); return; }
        oceanKernel = exoceanKernel;
        registerWasmTrapCl(exoceanKernel, () => { if (oceanKernel === exoceanKernel) bindOceanTransportFallback(); });
    }
    function bindOceanTransportFallback() {
        oceanKernel = null; // JS 兜底即 oceanTransportJs 原三段递推
    }
    function oceanTransport(C: any, isLand: ArrayLike<number>, distLand: ArrayLike<number>, westD: ArrayLike<number>, eastD: ArrayLike<number>, cellKm: number, hE: number, fE: number, retro: number, annualAir: ArrayLike<number>) {
        if (!oceanKernel || !C || !validGridCl(C.W, C.H))
            return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir);
        const kernel = oceanKernel;
        try {
            const { W, H } = C, N = W * H;
            const { memory, ocean_prepare, ocean_buffer, ocean_run } = kernel;
            if (!ocean_prepare(W, H))
                return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir);
            new Uint8Array(memory.buffer, (ocean_buffer(3) >>> 0), N).set(isLand);
            new Float32Array(memory.buffer, (ocean_buffer(4) >>> 0), N).set(distLand);
            new Float32Array(memory.buffer, (ocean_buffer(5) >>> 0), N).set(westD);
            new Float32Array(memory.buffer, (ocean_buffer(6) >>> 0), N).set(eastD);
            new Float32Array(memory.buffer, (ocean_buffer(7) >>> 0), H).set(C.lat);
            new Float32Array(memory.buffer, (ocean_buffer(8) >>> 0), H).set(C.cosLat);
            new Float32Array(memory.buffer, (ocean_buffer(9) >>> 0), H).set(annualAir);
            ocean_run(cellKm, hE, fE, retro);
            const sl = (k: number) => new Float32Array(memory.buffer, (ocean_buffer(k) >>> 0), N).slice();
            return { curU: sl(0), curV: sl(1), anomaly: sl(2) };
        } catch (e) { poisonWasmCl(kernel, () => { if (oceanKernel === kernel) bindOceanTransportFallback(); }); return oceanTransportJs(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir); }
    }
    // Trace the reach of open-ocean air and the last upwind ridge on the climate grid.
    // Short crossings of bays or inland seas cannot supply a continental monsoon by themselves.
    function marineExposureJs(C: any, land: ArrayLike<number>, elevation: ArrayLike<number>, cellKm: number, retro: number) {
        const W = C.W, H = C.H, N = W * H;
        const flow = () => ({ sea: new Float32Array(N), lee: new Float32Array(N) });
        const east = flow(), west = flow(), equator = flow(), equatorDeep = flow();
        function trace(start: number, stride: number, length: number, km: number, field: { sea: Float32Array; lee: Float32Array }, wrap: boolean, writeFrom = 0, writeTo = N, keepKm = 950, rechargeKm = 800) {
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
        for (const [field, reach, recharge] of [[equator, 950, 800], [equatorDeep, 3200, 1700]] as Array<[{ sea: Float32Array; lee: Float32Array }, number, number]>) {
            for (let x = 0; x < W; x++) {
                trace((H - 1) * W + x, -W, H, cellKm, fromSouth, false, 0, N, reach, recharge);
                trace(x, W, H, cellKm, fromNorth, false, 0, N, reach, recharge);
            }
            for (let y = 0; y < H; y++) {
                const w = smoothstepSim(-12, 12, C.lat[y]);
                for (let i = y * W; i < (y + 1) * W; i++) {
                    field.sea[i] = w * fromSouth.sea[i] + (1 - w) * fromNorth.sea[i];
                    field.lee[i] = w * fromSouth.lee[i] + (1 - w) * fromNorth.lee[i];
                }
            }
        }
        return { east, west, equator, equatorDeep };
    }

    let mexpKernel: any = null;
    function bindMarineExposure(instance: any) {
        const exmexpKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exmexpKernel || !exmexpKernel.memory || ['mexp_buffer','mexp_prepare','mexp_run'].some(n => typeof exmexpKernel[n] !== 'function')) { bindMarineExposureFallback(); return; }
        mexpKernel = exmexpKernel;
        registerWasmTrapCl(exmexpKernel, () => { if (mexpKernel === exmexpKernel) bindMarineExposureFallback(); });
    }
    function bindMarineExposureFallback() {
        mexpKernel = null; // JS 兜底即 marineExposureJs 原追踪循环
    }
    function marineExposure(C: any, land: ArrayLike<number>, elevation: ArrayLike<number>, cellKm: number, retro: number) {
        if (!mexpKernel || !C || !validGridCl(C.W, C.H))
            return marineExposureJs(C, land, elevation, cellKm, retro);
        const kernel = mexpKernel;
        try {
            const { W, H } = C, N = W * H;
            const { memory, mexp_prepare, mexp_buffer, mexp_run } = kernel;
            if (!mexp_prepare(W, H))
                return marineExposureJs(C, land, elevation, cellKm, retro);
            const keepRow = new Float64Array(H), ridgeRow = new Float64Array(H), rechargeRow = new Float64Array(H), wRow = new Float64Array(H);
            for (let y = 0; y < H; y++) {
                const km = cellKm * Math.max(0.08, C.cosLat[y]);
                keepRow[y] = Math.exp(-km / 950);
                ridgeRow[y] = Math.exp(-km / 1500);
                rechargeRow[y] = Math.exp(-km / 800);
                wRow[y] = smoothstepSim(-12, 12, C.lat[y]);
            }
            new Uint8Array(memory.buffer, (mexp_buffer(8) >>> 0), N).set(land);
            new Float32Array(memory.buffer, (mexp_buffer(9) >>> 0), N).set(elevation);
            new Float64Array(memory.buffer, (mexp_buffer(10) >>> 0), H).set(keepRow);
            new Float64Array(memory.buffer, (mexp_buffer(11) >>> 0), H).set(ridgeRow);
            new Float64Array(memory.buffer, (mexp_buffer(12) >>> 0), H).set(rechargeRow);
            new Float64Array(memory.buffer, (mexp_buffer(13) >>> 0), H).set(wRow);
            mexp_run(retro, Math.exp(-cellKm / 950), Math.exp(-cellKm / 3200), Math.exp(-cellKm / 1500), Math.exp(-cellKm / 800), Math.exp(-cellKm / 1700));
            const sl = (k: number) => new Float32Array(memory.buffer, (mexp_buffer(k) >>> 0), N).slice();
            return {
                east: { sea: sl(0), lee: sl(1) }, west: { sea: sl(2), lee: sl(3) },
                equator: { sea: sl(4), lee: sl(5) }, equatorDeep: { sea: sl(6), lee: sl(7) },
            };
        } catch (e) { poisonWasmCl(kernel, () => { if (mexpKernel === kernel) bindMarineExposureFallback(); }); return marineExposureJs(C, land, elevation, cellKm, retro); }
    }
    // 沿当季上风向回溯，越过山脊的海洋水汽按高度损失。
    function windMarineJs(C: any, isLand: ArrayLike<number>, height: ArrayLike<number>, cellKm: number, u: ArrayLike<number>, v: ArrayLike<number>, reachKm: number) {
        const W = C.W, H = C.H, N = W * H, out = new Float32Array(N);
        const reachSteps = Math.max(12, Math.round(reachKm / cellKm));
        const decay = Math.exp(-cellKm / 2200);
        for (let y = 0; y < H; y++) {
            const cos = Math.max(0.08, Math.cos((90 - (y + 0.5) / H * 180) * D2RSim));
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
    let windMarineKernel: any = null;
    function bindWindMarine(instance: any) {
        const exwindMarineKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exwindMarineKernel || !exwindMarineKernel.memory || ['windmarine_buffer','windmarine_prepare','windmarine_run'].some(n => typeof exwindMarineKernel[n] !== 'function')) { bindWindMarineFallback(); return; }
        windMarineKernel = exwindMarineKernel;
        registerWasmTrapCl(exwindMarineKernel, () => { if (windMarineKernel === exwindMarineKernel) bindWindMarineFallback(); });
    }
    function bindWindMarineFallback() {
        windMarineKernel = null; // JS 兜底即 windMarineJs 原回溯循环
    }
    function windMarine(C: { W: number; H: number } | null | undefined, isLand: ArrayLike<number>, height: ArrayLike<number>, cellKm: number, u: ArrayLike<number>, v: ArrayLike<number>, reachKm: number) {
        if (!windMarineKernel || !C || !validGridCl(C.W, C.H) || !(cellKm > 0))
            return windMarineJs(C, isLand, height, cellKm, u, v, reachKm);
        const { W, H } = C, N = W * H;
        if (!isLand || !height || !u || !v || isLand.length !== N || height.length !== N || u.length !== N || v.length !== N)
            return windMarineJs(C, isLand, height, cellKm, u, v, reachKm);
        const kernel = windMarineKernel;
        try {
            const { memory, windmarine_prepare, windmarine_buffer, windmarine_run } = kernel;
            if (!windmarine_prepare(W, H))
                return windMarineJs(C, isLand, height, cellKm, u, v, reachKm);
            const rawSteps = Math.round(reachKm / cellKm);
            const reachSteps = Number.isNaN(rawSteps) ? 12 : Math.min(0xFFFFFFFF, Math.max(12, rawSteps));
            const cosRow = new Float64Array(H), speed = new Float64Array(N);
            for (let y = 0; y < H; y++)
                cosRow[y] = Math.max(0.08, Math.cos((90 - (y + 0.5) / H * 180) * D2RSim));
            for (let i = 0; i < N; i++)
                speed[i] = Math.hypot(u[i], v[i]);
            new Uint8Array(memory.buffer, windmarine_buffer(1) >>> 0, N).set(isLand);
            new Float32Array(memory.buffer, windmarine_buffer(2) >>> 0, N).set(height);
            new Float32Array(memory.buffer, windmarine_buffer(3) >>> 0, u.length).set(u);
            new Float32Array(memory.buffer, windmarine_buffer(4) >>> 0, v.length).set(v);
            new Float64Array(memory.buffer, windmarine_buffer(5) >>> 0, H).set(cosRow);
            new Float64Array(memory.buffer, windmarine_buffer(6) >>> 0, N).set(speed);
            windmarine_run(Math.exp(-cellKm / 2200), reachSteps);
            return new Float32Array(memory.buffer, windmarine_buffer(0) >>> 0, N).slice();
        } catch (e) { poisonWasmCl(kernel, () => { if (windMarineKernel === kernel) bindWindMarineFallback(); }); return windMarineJs(C, isLand, height, cellKm, u, v, reachKm); }
    }
    // A fine coastal land cell may sit inside a mostly marine climate cell. Sample both
    // sides of the same coastal air mass before the final bilinear interpolation.
    function nearestCoastLandJs(C: { W: number; H: number; cosLat: ArrayLike<number> }, land: ArrayLike<number>, distance: ArrayLike<number>, cellKm: number) {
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
    let coastLandKernel: any = null;
    function bindNearestCoastLand(instance: any) {
        const excoastLandKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!excoastLandKernel || !excoastLandKernel.memory || ['coastland_buffer','coastland_prepare','coastland_run'].some(n => typeof excoastLandKernel[n] !== 'function')) { bindNearestCoastLandFallback(); return; }
        coastLandKernel = excoastLandKernel;
        registerWasmTrapCl(excoastLandKernel, () => { if (coastLandKernel === excoastLandKernel) bindNearestCoastLandFallback(); });
    }
    function bindNearestCoastLandFallback() {
        coastLandKernel = null; // JS 兜底即 nearestCoastLandJs 原 5x5 搜索
    }
    function nearestCoastLand(C: any, land: ArrayLike<number>, distance: ArrayLike<number>, cellKm: number) {
        if (!coastLandKernel || !C || !validGridCl(C.W, C.H))
            return nearestCoastLandJs(C, land, distance, cellKm);
        const kernel = coastLandKernel;
        try {
            const { memory, coastland_prepare, coastland_buffer, coastland_run } = kernel;
            const n = C.W * C.H;
            if (!coastland_prepare(C.W, C.H))
                return nearestCoastLandJs(C, land, distance, cellKm);
            new Uint8Array(memory.buffer, (coastland_buffer(1) >>> 0), n).set(land);
            new Float32Array(memory.buffer, (coastland_buffer(2) >>> 0), n).set(distance);
            new Float32Array(memory.buffer, (coastland_buffer(3) >>> 0), C.H).set(C.cosLat);
            coastland_run(cellKm);
            return new Int32Array(memory.buffer, (coastland_buffer(0) >>> 0), n).slice();
        } catch (e) { poisonWasmCl(kernel, () => { if (coastLandKernel === kernel) bindNearestCoastLandFallback(); }); return nearestCoastLandJs(C, land, distance, cellKm); }
    }
    // Low-order calibration of the circulation model. Latitude bands follow the simulated
    // Hadley edge, seasons follow tilt, and the coast axes follow the direction of rotation.
    function circulationContextJs(C: any, land: ArrayLike<number>, terrain: ArrayLike<number>, cellKm: number, retro: number) {
        const W = C.W, H = C.H, N = W * H;
        const highland = blurSim(terrain, W, H, Math.max(1, Math.round(240 / cellKm)), 1);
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
    let circKernel: any = null;
    function bindCirculation(instance: any) {
        const excircKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!excircKernel || !excircKernel.memory || ['circ_buffer','circ_prepare','circ_run'].some(n => typeof excircKernel[n] !== 'function')) { bindCirculationFallback(); return; }
        circKernel = excircKernel;
        registerWasmTrapCl(excircKernel, () => { if (circKernel === excircKernel) bindCirculationFallback(); });
    }
    function bindCirculationFallback() {
        circKernel = null; // JS 兜底即 circulationContextJs 原逐行偏移取样
    }
    function circulationContext(C: any, land: ArrayLike<number>, terrain: ArrayLike<number>, cellKm: number, retro: number) {
        if (!circKernel || !C || !validGridCl(C.W, C.H))
            return circulationContextJs(C, land, terrain, cellKm, retro);
        const { W, H } = C, N = W * H;
        const highland = blurSim(terrain, W, H, Math.max(1, Math.round(240 / cellKm)), 1);
        const kernel = circKernel;
        if (!kernel)
            return circulationContextJs(C, land, terrain, cellKm, retro);
        try {
            const { memory, circ_prepare, circ_buffer, circ_run } = kernel;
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
            new Float32Array(memory.buffer, (circ_buffer(7) >>> 0), N).set(land);
            new Float32Array(memory.buffer, (circ_buffer(8) >>> 0), N).set(highland);
            new Int32Array(memory.buffer, (circ_buffer(9) >>> 0), H).set(nearEq);
            new Int32Array(memory.buffer, (circ_buffer(10) >>> 0), H).set(pole);
            new Int32Array(memory.buffer, (circ_buffer(11) >>> 0), H).set(dxRow);
            circ_run();
            return Array.from({ length: 7 }, (_, k) => new Float32Array(memory.buffer, (circ_buffer(k) >>> 0), N).slice());
        } catch (e) { poisonWasmCl(kernel, () => { if (circKernel === kernel) bindCirculationFallback(); }); return circulationContextJs(C, land, terrain, cellKm, retro); }
    }
    function moistureTerms(out: Float64Array, fields: ArrayLike<ArrayLike<number>>, i: number, tropical: number, subtropical: number, middle: number, warm: number, spring: number) {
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
    function normalTerms(out: Float64Array, tropical: number, high: number, middle: number, polar: number, east: number, west: number, equator: number, eastLee: number, westLee: number,
                         inland: number, landmass: number, height: number, oceanHeat: number, warm: number, spring: number, base: number) {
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
    function transientFetchJs(C: { W: number; H: number; cosLat: ArrayLike<number> }, land: ArrayLike<number>, height: ArrayLike<number>, km: number, reachKm: number) {
        const W=C.W, H=C.H, dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
        const fields=dirs.map(()=>new Float32Array(W*H));
        const step=190, decay=Math.exp(-step/reachKm);
        for (let y=0;y<H;y++) for(let d=0;d<8;d++) {
            const [dx,dy]=dirs[d], len=Math.hypot(dx,dy), offsets: number[][] = [];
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
    let tfetchKernel: any = null;
    function bindTransientFetch(instance: any) {
        const extfetchKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!extfetchKernel || !extfetchKernel.memory || ['tfetch_buffer','tfetch_prepare','tfetch_run'].some(n => typeof extfetchKernel[n] !== 'function')) { bindTransientFetchFallback(); return; }
        tfetchKernel = extfetchKernel;
        registerWasmTrapCl(extfetchKernel, () => { if (tfetchKernel === extfetchKernel) bindTransientFetchFallback(); });
    }
    function bindTransientFetchFallback() {
        tfetchKernel = null; // JS 兜底即 transientFetchJs 原偏移表累加
    }
    function transientFetch(C: any, land: ArrayLike<number>, height: ArrayLike<number>, km: number, reachKm: number) {
        if (!tfetchKernel || !C || !validGridCl(C.W, C.H))
            return transientFetchJs(C, land, height, km, reachKm);
        const kernel = tfetchKernel;
        try {
            const { W, H } = C, N = W * H;
            const { memory, tfetch_prepare, tfetch_buffer, tfetch_run } = kernel;
            if (!tfetch_prepare(W, H))
                return transientFetchJs(C, land, height, km, reachKm);
            new Float32Array(memory.buffer, (tfetch_buffer(8) >>> 0), N).set(land);
            new Float32Array(memory.buffer, (tfetch_buffer(9) >>> 0), N).set(height);
            new Float32Array(memory.buffer, (tfetch_buffer(10) >>> 0), H).set(C.cosLat);
            tfetch_run(km, Math.exp(-190 / reachKm));
            const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
            return { fields: Array.from({ length: 8 }, (_, d) => new Float32Array(memory.buffer, (tfetch_buffer(d) >>> 0), N).slice()), dirs };
        } catch (e) { poisonWasmCl(kernel, () => { if (tfetchKernel === kernel) bindTransientFetchFallback(); }); return transientFetchJs(C, land, height, km, reachKm); }
    }
    // 用气温图同一递减率把参考气压换算到地表，取类地重力和干空气气体常数。
    function surfacePressure(reference: number, seaLevelC: number, height: number) {
        const temperature = Math.max(100, 273.15 + seaLevelC);
        const ratio = Math.max(0.01, 1 - 0.0065 * Math.max(0, height) / temperature);
        return reference * ratio ** (9.80665 / (287.05 * 0.0065));
    }

    // 四季都以毫米计。先求周期初值，再按月序分配水量。净积雪不作为当年径流。
    // 单格计算无回调，复用四季缓冲，避免全图逐格分配数组。
    const liquid = new Float64Array(4), demand = new Float64Array(4), snowWater = new Float64Array(4);
    function waterYear(Ts: ArrayLike<ArrayLike<number>>, Ps: Float32Array[], i: number, elevation: number, flow: { [index: number]: number } | null, evaporation: { [index: number]: number } | null, snowRunoff?: Float64Array): number {
        const lapse = 0.0065 * Math.max(0, elevation);
        let snow = 0;
        for (let s = 0; s < 4; s++) {
            const t = Ts[s][i] - lapse, p = Math.max(0, Ps[s][i]);
            const solid = p * Math.max(0, Math.min(1, (2 - t) / 4));
            const melt = 180 * Math.max(0, t);
            snow = Math.max(0, snow + solid - melt);
            liquid[s] = solid - melt;
            if (snowRunoff) snowWater[s] = solid;
            demand[s] = Math.max(0, Math.min(375, 13.75 * t + 95)) * 0.72;
        }

        // 土层可用水上限 150 mm，扣除蒸散后 60% 留到下季，其余下渗进入基流。
        // 四次截断线性变换的复合仍是截断直线。直接解年末储水等于年初储水的固定点。
        const capacity = 150, retain = 0.60;
        let low = 0, high = capacity, offset = 0;
        for (let s = 0; s < 4; s++) {
            const nextSnow = Math.max(0, snow + liquid[s]);
            liquid[s] = Math.max(0, Ps[s][i] + snow - nextSnow);
            // 同一积雪库的实际释放量。无降雪的暖区即使潜融能力很高也没有融水。
            if (snowRunoff) snowWater[s] = Math.min(liquid[s], Math.max(0, snow + snowWater[s] - nextSnow));
            snow = nextSnow;
            const net = 0.88 * liquid[s] - demand[s];
            offset = retain * (offset + net);
            low = retain * Math.max(0, Math.min(capacity, low + net));
            high = retain * Math.max(0, Math.min(capacity, high + net));
        }
        let soil = Math.min(high, Math.max(low, offset / (1 - retain ** 4)));
        let annual = 0;
        // 土层内均匀混合。年初土层所含融水为 x，各季留存与累计径流均可写成 a*x+b。
        let soilA = 1, soilB = 0, runoffA = 0, runoffB = 0;
        for (let s = 0; s < 4; s++) {
            const supply = soil + 0.88 * liquid[s];
            const et = Math.min(supply, demand[s]);
            const excess = supply - et;
            soil = retain * Math.min(capacity, excess);
            const runoff = 0.12 * liquid[s] + (excess - soil);
            if (snowRunoff) {
                const baseFraction = supply > 0 ? (excess - soil) / supply : 0;
                const keptFraction = supply > 0 ? soil / supply : 0;
                soilB += 0.88 * snowWater[s];
                runoffA += baseFraction * soilA;
                runoffB += 0.12 * snowWater[s] + baseFraction * soilB;
                soilA *= keptFraction;
                soilB *= keptFraction;
            }
            if (flow) flow[s] = runoff;
            if (evaporation) evaporation[s] = et;
            annual += runoff;
        }
        // 周期边界 x = soilA*x + soilB；soilA <= retain^4，因此分母严格为正。
        if (snowRunoff) snowRunoff[0] = Math.min(annual, runoffA * soilB / (1 - soilA) + runoffB);
        return annual;
    }

    // 天气系统只在有湿空气、可抬升处影响季均雨量。经校正的季雨量和锋面估计按占比混合。
    // 再从地表实际蒸散中回收一小部分。每轮从同一个外源降水场起算，不累加历次蒸散。
    function seasonalWaterJs(T0: ArrayLike<ArrayLike<number>>, Ps: Float32Array[], land: ArrayLike<number>, height: ArrayLike<number>, fronts: Float32Array[], weight: ArrayLike<ArrayLike<number>>) {
        const base = new Float64Array(4), share = new Float64Array(4), et = new Float64Array(4);
        for (let i = 0; i < land.length; i++) {
            if (land[i] === 0) continue;
            const h = Math.max(0, height[i]);
            const humid = smoothstepSim(900, 2000, Ps[0][i] + Ps[1][i] + Ps[2][i] + Ps[3][i]);
            for (let s = 0; s < 4; s++) {
                const rain = Ps[s][i];
                const wet = rain / (rain + 150);
                // 过境系统有独立的海洋水源，不用当地已下的雨限制补给。
                // 只补足未解析的降水，避免重复计算季均风场已带来的雨量。
                const missing = Math.max(0, fronts[s][i] - rain);
                base[s] = rain + land[i] * weight[s][i] * missing;
                const t = T0[s][i] - 0.0065 * h;
                share[s] = (0.13 + 0.20 * humid * smoothstepSim(20, 26, t)) * land[i] * wet * smoothstepSim(2, 22, t);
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

    let swaterKernel: any = null;
    function bindSeasonalWater(instance: any) {
        const exswaterKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exswaterKernel || !exswaterKernel.memory || ['swater_buffer','swater_prepare','swater_run'].some(n => typeof exswaterKernel[n] !== 'function')) { bindSeasonalWaterFallback(); return; }
        swaterKernel = exswaterKernel;
        registerWasmTrapCl(exswaterKernel, () => { if (swaterKernel === exswaterKernel) bindSeasonalWaterFallback(); });
    }
    function bindSeasonalWaterFallback() {
        swaterKernel = null; // JS 兜底即 seasonalWaterJs 原体（含 waterYear 迭代）
    }
    function seasonalWater(T0: ArrayLike<ArrayLike<number>>, Ps: Float32Array[], land: ArrayLike<number>, height: ArrayLike<number>, fronts: Float32Array[], weight: ArrayLike<ArrayLike<number>>) {
        if (!swaterKernel)
            return seasonalWaterJs(T0, Ps, land, height, fronts, weight);
        const kernel = swaterKernel;
        const psBackup = Ps.map(p => p.slice());
        try {
            const N = land.length;
            const { memory, swater_prepare, swater_buffer, swater_run } = kernel;
            if (!swater_prepare(N))
                return seasonalWaterJs(T0, Ps, land, height, fronts, weight);
            for (let s = 0; s < 4; s++) {
                new Float32Array(memory.buffer, (swater_buffer(s) >>> 0), N).set(Ps[s]);
                new Float32Array(memory.buffer, (swater_buffer(4 + s) >>> 0), N).set(T0[s]);
                new Float32Array(memory.buffer, (swater_buffer(8 + s) >>> 0), N).set(fronts[s]);
                new Float32Array(memory.buffer, (swater_buffer(12 + s) >>> 0), N).set(weight[s]);
            }
            new Float32Array(memory.buffer, (swater_buffer(16) >>> 0), N).set(land);
            new Float32Array(memory.buffer, (swater_buffer(17) >>> 0), N).set(height);
            swater_run(1 - Math.pow(0.60, 4));
            const out = Array.from({ length: 4 }, (_, s) => new Float32Array(memory.buffer, (swater_buffer(s) >>> 0), N).slice());
            for (let s = 0; s < 4; s++)
                Ps[s].set(out[s]);
        } catch (e) {
            for (let s = 0; s < 4; s++) Ps[s].set(psBackup[s]);
            poisonWasmCl(kernel, () => { if (swaterKernel === kernel) bindSeasonalWaterFallback(); });
            return seasonalWaterJs(T0, Ps, land, height, fronts, weight);
        }
    }
    // 季风是相对全年平均风的季节变化。用区域陆地比例的梯度指向陆侧，
    // 不按最近海岸给每个格子划区。两侧同为陆地或海洋时，方向权重连续趋零。
