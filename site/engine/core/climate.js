/* 气候：日照(轴倾角/季节/星环阴影) → 气温(热惯性/大陆度/洋流/递减率) → 三圈环流+热力气压(季风) → 水汽输送降水
 * 在粗网格上推演四季，再在全分辨率上做柯本分类、群系、积雪海冰、冻土。 */
(function (G) {
    'use strict';
    const D2R = Math.PI / 180;
    const SEASONS = ['春分', '夏至', '秋分', '冬至'];
    // 以每 10° 的近海面年均气温近似地球纬向温度梯度；海拔、海陆与洋流订正在格点计算。
    const EARTH_AIR = [27.3, 27.0, 25.5, 21.5, 15, 8, 2, -5, -14, -20];
    const EARTH_FLUX = 1361, EARTH_TILT = 23.4;
    function insolation(latDeg, declDeg, S0) {
        const p = latDeg * D2R, d = declDeg * D2R;
        const x = -Math.tan(p) * Math.tan(d);
        const h0 = x >= 1 ? 0 : x <= -1 ? Math.PI : Math.acos(x);
        return S0 / Math.PI * (h0 * Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.sin(h0));
    }
    function chamfer(W, H, isSrc, cellKm, cosLat) {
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
    function blur(a, W, H, r, passes) {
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
    function oceanTransport(C, isLand, distLand, westD, eastD, cellKm, hE, fE, retro, annualAir) {
      const W = C.W, H = C.H, N = W * H;
      let psi = new Float32Array(N), next = new Float32Array(N);
      const curU = new Float32Array(N), curV = new Float32Array(N), anomaly = new Float32Array(N);
      const seasonalMean = new Float32Array(H), lonKm = new Float32Array(H), upwelling = new Float32Array(N);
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
          psi[i] = retro * Math.sign(lat) * 930 * (subtropical - 0.52 * subpolar) * basin * coast;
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
    function simulate(P, cfg, progress) {
        const { cW, cH, C } = P;
        const N = cW * cH, f = P.W / cW;
        const cellKm = 2 * Math.PI * cfg.radius / cW;
        const eC = P.downsample(P.elev, P.W, P.H, cW, cH, v => Math.max(v, -200));
        const landC = P.downsample(P.elev, P.W, P.H, cW, cH, v => v > 0 ? 1 : 0);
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
        const ringShadow = (lat, declination) => ring && lat * declination < 0 && Math.abs(lat) > 6 && Math.abs(lat) < 34 ? 0.72 : 1;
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
        for (let y = 0; y < cH; y++) {
          const al = Math.abs(C.lat[y]), row = y * cW;
          const westerly = retro * Math.tanh((al - hE) / 7) * Math.tanh((fE - al) / 8);
          for (const step of [-1, 1]) {
            const exposure = 0.36 + step * 0.17 * westerly;
            const keep = Math.exp(-cellKm * Math.max(0.05, C.cosLat[y]) / (390 + 220 * (1 + step * westerly)));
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
        // 一季越长，海陆越接近各自的季节平衡温度。问卷的年长单位为当地太阳日。
        const seasonResponse = Math.min(1.65, Math.max(0.45, Math.sqrt(cfg.yearDays * cfg.day / (365.25 * 24))));
        const T0 = [], Ps = [], U = [], V = [], Pr = [], monsoon = [];
        const T0ann = new Float32Array(N);
        const itczN = G.Noise.simplex2(cfg.seed + 707);
        const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        // 逐经度的赤道辐合带：跟随热赤道（夏季大陆把它拉向高纬 → 季风），沿经度平滑并带轻微摆动，
        // 不再是一条按纬度画死的直线（否则雨林带、沙漠边缘、风带都会被横向切成直线）。
        function itczOf(T, s) {
            const base = 0.45 * decl[s], out = new Float32Array(cW), lim = Math.abs(decl[s]) * 1.05 + 4;
            for (let x = 0; x < cW; x++) {
                let tmax = -1e9;
                for (let y = 0; y < cH; y++)
                    if (Math.abs(C.lat[y]) <= 32) {
                        const t = T[y * cW + x];
                        if (t > tmax)
                            tmax = t;
                    }
                let sw = 0, sl = 0, lw = 0;
                for (let y = 0; y < cH; y++) {
                    const la = C.lat[y];
                    if (Math.abs(la) > 32)
                        continue;
                    const i = y * cW + x, w = Math.exp((T[i] - tmax) / 2.5) * C.cosLat[y];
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
                const wig = 3.5 * itczN(x / cW * 6, s * 3.1) + 1.5 * itczN(x / cW * 17, 40 + s);
                a[x] = Math.max(-lim, Math.min(lim, a[x] + wig)) - base;
            }
            a.base = base;
            return a; // 存的是相对基准纬度的偏移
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
        let adv = null;
        for (let s = 0; s < 4; s++) {
            progress('四季气候 · ' + SEASONS[s], 0.55 + s * 0.05);
            const T = new Float32Array(N), seaBreeze = new Float32Array(N);
            monsoon.push(seaBreeze);
            for (let y = 0; y < cH; y++) {
                const al = Math.abs(C.lat[y]), ta = annualAir[y];
                const seasonal = seasonResponse * (1 + 0.4 * smoothstep(42, 64, al) * (1 - smoothstep(72, 88, al))) * (0.6 + 0.4 * smoothstep(10, 30, al));
                const summerIce = 1 - 0.5 * smoothstep(66, 82, al);
                const tropicalLand = 1.5 * smoothstep(2, 12, al) * (1 - smoothstep(18, 35, al));
                const continentalCooling = 4 * smoothstep(25, 45, al) * (1 - smoothstep(55, 70, al)) + 2 * smoothstep(62, 80, al);
                const iceAlbedo = 2.5 * smoothstep(-9, -15, ta);
                const qL = 0.62 * Q[s][y] + 0.38 * Q[prev[s]][y], qO = 0.35 * Q[s][y] + 0.65 * Q[prev[s]][y];
                const dq = qL - Qann[y], oceanSwing = 0.036 * seasonResponse * (qO - Qann[y]);
                const landResponse = seasonal * (dq > 0 ? summerIce : 1) * 0.18 * dq;
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x;
                    // 离岸格按附近海岸带的热容量估计陆海温差；陆格使用当地实际大陆度。
                    const continentality = isLand[i] ? (dq < 0 ? continW[i] : continS[i]) : 0.15;
                    const landSwing = (0.36 + 0.6 * continentality) * landResponse;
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
                    T[i] = t;
                    if (s === 0)
                        T0ann[i] = 0;
                    T0ann[i] += t / 4;
                }
            }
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
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const ph = C.lat[y] - itczAt(itczX, x, y), ap = Math.abs(ph);
                    const p0 = 1011 - 5 * Math.exp(-Math.pow(ph / 8, 2)) + 10 * Math.exp(-Math.pow((ap - hE) / 9, 2)) - 11 * Math.exp(-Math.pow((ap - fE) / 9, 2)) + 9 * Math.exp(-Math.pow((ap - 90) / 14, 2));
                    Pp[y * cW + x] = p0 + thB[y * cW + x];
                }
            Pr.push(Pp);
            // 风：三圈环流 + 气压梯度风（科氏偏转）
            const u = new Float32Array(N), v = new Float32Array(N);
            for (let y = 0; y < cH; y++) {
                const dxKm = cellKm * Math.max(0.08, C.cosLat[y]);
                // 科氏偏转随纬度连续变化（赤道处为 0），不在赤道两侧突然翻转
                const defl = -retro * 45 * D2R * Math.max(-1, Math.min(1, C.lat[y] / 12));
                const cd = Math.cos(defl), sd = Math.sin(defl);
                for (let x = 0; x < cW; x++) {
                    const ph = C.lat[y] - itczAt(itczX, x, y), ap = Math.abs(ph), sg = ph >= 0 ? 1 : -1;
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
                    const gy = y > 0 && y < cH - 1 ? (Pp[i - cW] - Pp[i + cW]) / (2 * cellKm) : 0; // 北向
                    let ax = -gx * 650, ay = -gy * 650;
                    const rx = ax * cd - ay * sd, ry = ax * sd + ay * cd;
                    u[i] = u0 + rx + seaBreeze[i] * coastX[i];
                    v[i] = v0 + ry + seaBreeze[i] * coastY[i];
                }
            }
            U.push(u);
            V.push(v);
            // 降水：半拉格朗日水汽输送
            const M = new Float32Array(N), Mn = new Float32Array(N), rain = new Float32Array(N);
            const itczWidth = Float32Array.from({ length: cW }, (_, x) => 7 + 1.5 * itczN(x / cW * 7, 70 + s));
            const evap = new Float32Array(N), rateB = new Float32Array(N), background = new Float32Array(N);
            for (let y = 0; y < cH; y++) {
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x, ph = C.lat[y] - itczAt(itczX, x, y);
                    if (!isLand[i]) {
                      // 暖流维持海气湿差，冷流抑制蒸发；风速决定水汽交换的强弱。
                      const exchange = 0.89 + 0.025 * Math.min(12, Math.hypot(u[i], v[i]));
                      evap[i] = Math.max(0.1, Math.min(1.35, (T[i] + 7) / 34)) * (1 + 0.045 * anomaly[i]) * exchange;
                    }
                    // 辐合带降水强度沿经度起伏（云团、对流簇），雨带不再是一条均匀的直带
                    const cl = 1 + 0.38 * itczN(x / cW * 11 + s * 5.3, y / cH * 5) + 0.15 * itczN(x / cW * 31, y / cH * 13 + 9);
                    const convergence = Math.exp(-Math.pow(ph / itczWidth[x], 2));
                    const storm = Math.exp(-Math.pow((Math.abs(ph) - (hE + fE) * 0.5) / 14, 2));
                    // 单一季节风场无法解析逐日天气；保留锋面和热带对流的水汽交换。
                    // 距海、地形和冷空气可容纳的水汽共同限制内陆背景雨雪。
                    let reach = 1;
                    if (isLand[i])
                      reach = distOcean[i] >= 1e9 ? 0 : 0.28 + 0.72 / (1 + distOcean[i] / 1000 + Math.max(0, eC[i]) / 3000);
                    const capacity = Math.min(1.45, Math.max(0.18, (T[i] + 25) / 42));
                    const polarSnow = 24 * smoothstep(fE + 5, 80, Math.abs(C.lat[y]));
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
            const tau = 16000; // 秒/步
            // 迭代步数要足以让水汽走完最宽的大陆（每步约 100 km）；步数过少时水汽前锋到不了内陆，
            // 大陆腹地会被硬性判成零降水，形成成片沙漠和一条条“前锋断层”。
            const IT = Math.max(44, Math.min(130, Math.round(11500 / Math.max(30, cellKm * 1.2))));
            // 风场在本季内不变：每格的上游采样点、插值权重、降水率与再循环系数只算一次，迭代中只搬运水汽（逐位等同于逐步重算）
            if (!adv)
                adv = { a: new Int32Array(N), b: new Int32Array(N), c: new Int32Array(N), d: new Int32Array(N), tx: new Float64Array(N), ty: new Float64Array(N), r: new Float64Array(N), rc: new Float64Array(N) };
            {
                const { a: A0, b: B0, c: C0, d: D0, tx: TX, ty: TY, r: RR, rc: RC } = adv;
                for (let y = 0; y < cH; y++) {
                    const kx = tau / (cellKm * 1000 * Math.max(0.08, C.cosLat[y])), ky = tau / (cellKm * 1000);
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
                          const recycle = (0.25 + 0.45 * smoothstep(0, 20, T[i])) / (1 + Math.max(0, rise) / 1400);
                          RR[i] = r;
                          RC[i] = 1 - r * (1 - recycle);
                        } else {
                          RR[i] = 0.55 * r;
                          RC[i] = 0.78 * (1 - RR[i]);
                          evap[i] *= 0.22;
                        }
                    }
                }
            }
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
            const pr = new Float32Array(N);
            for (let i = 0; i < N; i++) {
              // 季累计毫米。海面输送场以蒸发持续补给；海、陆按各自的降水转换率标定。
              const rainMm = rain[i] * (isLand[i] ? 4950 : 14400);
              const stormMm = rainMm > 900 ? 900 + (rainMm - 900) * 0.4 : rainMm;
              pr[i] = (stormMm + background[i]) * cfg.moisture;
            }
            const precip = blur(pr, cW, cH, 1, 1);
            // Roundoff in the moving sum can leave a trace of negative rain in dry cells.
            for (let i = 0; i < precip.length; i++)
                if (precip[i] < 0)
                    precip[i] = 0;
            Ps.push(precip);
        }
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
        ['热带季雨林', '#8cbf5a'], ['热带雨林', '#3f9a4c'], ['高山草甸与裸岩', '#b3a79a']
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
    function derive(P, K, cfg, progress) {
        const W = P.W, H = P.H, N = W * H, cW = K.cW, cH = K.cH;
        progress('气候分类', 0.76);
        const up = a => P.upsample(a, cW, cH, W, H);
        const Ts = K.T0.map(up), Ps = K.Ps.map(up);
        const Tann = new Float32Array(N), Pann = new Float32Array(N), snowLine = new Float32Array(N);
        const koppen = new Uint8Array(N), biome = new Uint8Array(N), snow = new Uint8Array(N), frost = new Uint8Array(N), veg = new Uint8Array(N);
        const dryStress = new Uint8Array(N), wetStress = new Uint8Array(N), thermalStress = new Uint8Array(N);
        const e = P.elev, month = {};
        const sn2 = G.Noise.simplex2(cfg.seed + 818);
        for (let y = 0; y < H; y++) {
            // 半球权重：赤道附近冬夏两季逐渐交换（±10° 内线性过渡），不再在赤道上硬翻转而切出一条直线
            const latY = 90 - (y + 0.5) / H * 180, wN = Math.max(0, Math.min(1, 0.5 + latY / 20)), wS = 1 - wN;
            for (let x = 0; x < W; x++) {
                const i = y * W + x, h = e[i], land = h > 0;
                const lapse = land ? 0.0065 * h : 0;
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
                let dryPeak = 0, drySum = 0, excessPeak = 0, heatPeak = 0;
                for (let season = 0; season < 4; season++) {
                  const temp = Ts[season][i] - lapse, rain = Ps[season][i];
                  const demand = Math.max(40, 65 + 5.5 * temp);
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
                // 柯本
                let k;
                const summerShare = (sumP + (p0 + p2) * 0.5) / Math.max(1, pa);
                // 干旱阈值：按夏雨占比连续取值（0.3→0、0.5→140、0.7→280），避免在占比跨档处出现断层
                const pth = 20 * ta + 280 * Math.max(0, Math.min(1, (summerShare - 0.3) / 0.4));
                const pMinM = Math.min(p0, p1, p2, p3) / 3;
                const sumDryM = sumP / 3, winDryM = winP / 3, sumWetM = sumP / 3, winWetM = winP / 3;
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
                snow[i] = h > snowLine[i] ? 2 : winT + nz2 < -2 ? 1 : 0;
                frost[i] = ta + nz2 < -8 ? 2 : ta + nz2 < -2 ? 1 : 0;
                // 群系
                const code = KOPPEN[k][0];
                const deficit = dryStress[i] / 255, seasonalExcess = wetStress[i] / 255;
                // 强湿季不能完全弥补生长季缺水。常年湿润的林地与湿地保留其水分收益。
                const productiveWater = pa * (1 - deficit * (0.34 + 0.12 * seasonalExcess));
                let b;
                if (snow[i] === 2)
                    b = 0;
                else if (h > 3300 || (h > 2200 && tmax < 12))
                    b = 12;
                else if (isPolar(k))
                    b = 1;
                else if (k >= 3 && k <= 6)
                    b = k === 3 ? 8 : k === 4 ? 7 : k === 5 ? 9 : 3;
                else if ((code[0] === 'D' && (code[2] === 'c' || code[2] === 'd')) || ta < 2)
                    b = 2;
                else if (code[0] === 'C' && code[1] === 's')
                    b = 6;
                else if (k === 0)
                    b = 11;
                else if (k === 1)
                    b = 10;
                else if (k === 2)
                    b = 9;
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
        return { Tann, Pann, koppen, biome, snow, snowLine, frost, veg, dryStress, wetStress, thermalStress, Ts, Ps };
    }
    G.Climate = { simulate, derive, temperatureMonths, isPolar, KOPPEN, BIOMES, SEASONS, blur };
})(typeof self !== 'undefined' ? self : this);
