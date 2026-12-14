/* 噪声与随机数：simplex 2D/3D、fbm、ridged */
(function (G) {
    'use strict';
    // 海岸状态全部收进 context 对象：标量（版本/尺度/快速开关）+ 注册表 + 六个派生缓存。
    // 默认上下文即历史行为（旧 setter 写它）；多世界/多渲染器场景用 createCoastContext
    // 另开一份，采样期间用 withCoastContext(ctx, fn) 进入，返回时自动恢复上一份。
    function makeCoastContext() {
        return {
            coastVersion: 1, coastKm: 24, distFast: false,
            proxCache: new WeakMap(), tCache: new WeakMap(), shoreGradeCache: new WeakMap(),
            rgCache: new WeakMap(), sdCache: new WeakMap(), dtCache: new WeakMap(),
            terrainBindings: new WeakMap(), surveyedShore: new WeakMap(),
            warpAmp: new WeakMap(), roughOf: new WeakMap(), lakeNearOf: new WeakMap(), flatOf: new WeakMap(),
        };
    }
    let CTX = makeCoastContext();
    function createCoastContext() { return makeCoastContext(); }
    function withCoastContext(ctx, fn) {
        const prev = CTX;
        CTX = ctx;
        try { return fn(); } finally { CTX = prev; }
    }
    function mulberry32(a) {
        return function () {
            a |= 0;
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function perm(seed) {
        const r = mulberry32(seed), p = new Uint8Array(256);
        for (let i = 0; i < 256; i++)
            p[i] = i;
        for (let i = 255; i > 0; i--) {
            const j = (r() * (i + 1)) | 0;
            const t = p[i];
            p[i] = p[j];
            p[j] = t;
        }
        const q = new Uint8Array(512);
        for (let i = 0; i < 512; i++)
            q[i] = p[i & 255];
        return q;
    }
    const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
    const GX = [1, -1, 1, -1, 1, -1, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1, -1];
    function simplex2(seed) {
        const P = perm(seed);
        return function (x, y) {
            const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2;
            const x0 = x - (i - t), y0 = y - (j - t);
            const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
            const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
            const ii = i & 255, jj = j & 255;
            let n = 0, tt, g;
            tt = 0.5 - x0 * x0 - y0 * y0;
            if (tt > 0) {
                g = P[ii + P[jj]] & 7;
                tt *= tt;
                n += tt * tt * (GX[g] * x0 + GY[g] * y0);
            }
            tt = 0.5 - x1 * x1 - y1 * y1;
            if (tt > 0) {
                g = P[ii + i1 + P[jj + j1]] & 7;
                tt *= tt;
                n += tt * tt * (GX[g] * x1 + GY[g] * y1);
            }
            tt = 0.5 - x2 * x2 - y2 * y2;
            if (tt > 0) {
                g = P[ii + 1 + P[jj + 1]] & 7;
                tt *= tt;
                n += tt * tt * (GX[g] * x2 + GY[g] * y2);
            }
            return 70 * n;
        };
    }
    const F3 = 1 / 3, G3 = 1 / 6;
    const g3 = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1];
    function simplex3(seed) {
        const P = perm(seed);
        const pm = new Uint8Array(512);
        for (let i = 0; i < 512; i++)
            pm[i] = (P[i] % 12) * 3;
        return function (x, y, z) {
            const s = (x + y + z) * F3;
            const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
            const t = (i + j + k) * G3;
            const x0 = x - (i - t), y0 = y - (j - t), z0 = z - (k - t);
            let i1, j1, k1, i2, j2, k2;
            if (x0 >= y0) {
                if (y0 >= z0) {
                    i1 = 1;
                    j1 = 0;
                    k1 = 0;
                    i2 = 1;
                    j2 = 1;
                    k2 = 0;
                }
                else if (x0 >= z0) {
                    i1 = 1;
                    j1 = 0;
                    k1 = 0;
                    i2 = 1;
                    j2 = 0;
                    k2 = 1;
                }
                else {
                    i1 = 0;
                    j1 = 0;
                    k1 = 1;
                    i2 = 1;
                    j2 = 0;
                    k2 = 1;
                }
            }
            else {
                if (y0 < z0) {
                    i1 = 0;
                    j1 = 0;
                    k1 = 1;
                    i2 = 0;
                    j2 = 1;
                    k2 = 1;
                }
                else if (x0 < z0) {
                    i1 = 0;
                    j1 = 1;
                    k1 = 0;
                    i2 = 0;
                    j2 = 1;
                    k2 = 1;
                }
                else {
                    i1 = 0;
                    j1 = 1;
                    k1 = 0;
                    i2 = 1;
                    j2 = 1;
                    k2 = 0;
                }
            }
            const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
            const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
            const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
            const ii = i & 255, jj = j & 255, kk = k & 255;
            let n = 0, tt, g;
            tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
            if (tt > 0) {
                g = pm[ii + P[jj + P[kk]]];
                tt *= tt;
                n += tt * tt * (g3[g] * x0 + g3[g + 1] * y0 + g3[g + 2] * z0);
            }
            tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
            if (tt > 0) {
                g = pm[ii + i1 + P[jj + j1 + P[kk + k1]]];
                tt *= tt;
                n += tt * tt * (g3[g] * x1 + g3[g + 1] * y1 + g3[g + 2] * z1);
            }
            tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
            if (tt > 0) {
                g = pm[ii + i2 + P[jj + j2 + P[kk + k2]]];
                tt *= tt;
                n += tt * tt * (g3[g] * x2 + g3[g + 1] * y2 + g3[g + 2] * z2);
            }
            tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
            if (tt > 0) {
                g = pm[ii + 1 + P[jj + 1 + P[kk + 1]]];
                tt *= tt;
                n += tt * tt * (g3[g] * x3 + g3[g + 1] * y3 + g3[g + 2] * z3);
            }
            return 32 * n;
        };
    }
    function fbm3(n, x, y, z, oct, lac = 2.0, gain = 0.5) {
        let s = 0, a = 1, f = 1, norm = 0;
        for (let o = 0; o < oct; o++) {
            s += a * n(x * f, y * f, z * f);
            norm += a;
            a *= gain;
            f *= lac;
        }
        return s / norm;
    }
    function ridged3(n, x, y, z, oct) {
        let s = 0, a = 0.5, f = 1, w = 1, norm = 0;
        for (let o = 0; o < oct; o++) {
            let v = 1 - Math.abs(n(x * f, y * f, z * f));
            v *= v;
            v *= w;
            w = Math.min(1, v * 1.8);
            s += a * v;
            norm += a;
            a *= 0.5;
            f *= 2.1;
        }
        return s / norm;
    }
    function fbm2(n, x, y, oct) {
        let s = 0, a = 1, f = 1, norm = 0;
        for (let o = 0; o < oct; o++) {
            s += a * n(x * f, y * f);
            norm += a;
            a *= 0.5;
            f *= 2.03;
        }
        return s / norm;
    }
    // 三次 B 样条曲面采样（格心坐标 x+0.5），经度环绕：海岸、湖岸与河口共用这一连续地表，岸线为光滑曲线
    function bspline(A, W, H, x, y) {
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const ux = 1 - tx, uy = 1 - ty;
        const wx0 = ux * ux * ux / 6, wx1 = (3 * tx * tx * tx - 6 * tx * tx + 4) / 6, wx2 = (-3 * tx * tx * tx + 3 * tx * tx + 3 * tx + 1) / 6, wx3 = tx * tx * tx / 6;
        const wy = [uy * uy * uy / 6, (3 * ty * ty * ty - 6 * ty * ty + 4) / 6, (-3 * ty * ty * ty + 3 * ty * ty + 3 * ty + 1) / 6, ty * ty * ty / 6];
        let xa = x0 - 1;
        xa = ((xa % W) + W) % W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let s = 0;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const r = yy * W;
            s += wy[j] * (A[r + xa] * wx0 + A[r + xb] * wx1 + A[r + xc] * wx2 + A[r + xd] * wx3);
        }
        return s;
    }
    // 统一地表：Catmull-Rom 三次插值（经过每个格心原值、格间为圆滑曲线）。海岸、湖岸、分层设色、等高线交点、河口与港口都用它，彼此对齐。
    // 三次插值，但结果夹在两端格心值之间：保留圆滑，不产生过冲（落差大的岸边不会冒出假陆点 / 假水点）
    function cr(p0, p1, p2, p3, t) { const v = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); const lo = p1 < p2 ? p1 : p2, hi = p1 < p2 ? p2 : p1; return v < lo ? lo : v > hi ? hi : v; }
    const crRaw = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const bindSurveyedShore = (elev, sample) => CTX.surveyedShore.set(elev, sample);
    function bindTerrain(A, policy) { if (A && policy)
        CTX.terrainBindings.set(A, policy); }
    function terrainSurface(A, W, H, x, y) {
        const sx = ((x - 0.5) % W + W) % W, sy = Math.max(0, Math.min(H - 1, y - 0.5));
        const x0 = Math.floor(sx), x1 = (x0 + 1) % W, y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
        return (A[y0 * W + x0] * (1 - tx) + A[y0 * W + x1] * tx) * (1 - ty) + (A[y1 * W + x0] * (1 - tx) + A[y1 * W + x1] * tx) * ty;
    }
    // Reconstruct the visible relief between the original height samples. Monotone
    // Hermite slopes keep every sampled summit and valley, with no extra extrema.
    // Four cached columns are enough when scanning a screen row at high zoom.
    function reliefHeightSampler(W, H, read) {
        const columnId = [-1, -1, -1, -1], z = [0, 0, 0, 0], linear = [0, 0, 0, 0], normal = [0, 0, 0, 0];
        const tangent = (left, right) => left * right > 0 ? 2 * left * right / (left + right) : 0;
        let row = -1, fy = -1, last = -1, start = 0, span = 0, m0 = 0, m1 = 0, a = 0, b = 0;
        let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
        function column(x) {
            const slot = x & 3;
            if (columnId[slot] !== x) {
                columnId[slot] = x;
                const s = read(x, row), e = read(x, Math.min(H - 1, row + 1)), dy = e - s;
                const before = read(x, Math.max(0, row - 1)), after = read(x, Math.min(H - 1, row + 2));
                const up = tangent(s - before, dy), down = tangent(dy, after - e);
                normal[slot] = crRaw(before, s, e, after, fy);
                linear[slot] = s * (1 - fy) + e * fy;
                z[slot] = s + fy * (up + fy * (3 * dy - 2 * up - down + fy * (up + down - 2 * dy)));
            }
            return z[slot];
        }
        function sample(x, y, tx, ty) {
            if (row !== y || fy !== ty) {
                row = y;
                fy = ty;
                last = -1;
                columnId.fill(-1);
            }
            if (last !== x) {
                last = x;
                const next = (x + 1) % W, left = (x - 1 + W) % W, right = (next + 1) % W, prev = column(left);
                n0 = normal[left & 3];
                start = column(x);
                a = linear[x & 3];
                n1 = normal[x & 3];
                const end = column(next);
                b = linear[next & 3];
                n2 = normal[next & 3];
                span = end - start;
                m0 = tangent(start - prev, span);
                m1 = tangent(span, column(right) - end);
                n3 = normal[right & 3];
            }
            const original = a * (1 - tx) + b * tx;
            if (original <= 0)
                return original;
            const value = start + tx * (m0 + tx * (3 * span - 2 * m0 - m1 + tx * (m0 + m1 - 2 * span)));
            // The source's bilinear zero line defines the physical land/sea boundary.
            // Fade the correction into that line when it could move it.
            const offset = value - original, width = 2 * Math.abs(offset);
            if (original >= width)
                return value;
            const u = original / width;
            return original + offset * u * u * (3 - 2 * u);
        }
        // Only illumination uses these centred derivatives from the original sampled
        // surface. Slope limiting must not pin normals to each separate grid axis.
        sample.normalHeight = (tx, elevation) => {
            if (elevation <= 3900)
                return elevation;
            const t = Math.min(1, (elevation - 3900) / 1700);
            return elevation + (crRaw(n0, n1, n2, n3, tx) - elevation) * t * t * (3 - 2 * t);
        };
        return sample;
    }
    function surfaceRaw(A, W, H, x, y) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        let xa = (x0 - 1) % W;
        if (xa < 0)
            xa += W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let r0 = 0, r1 = 0, r2 = 0, r3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                r0 = v;
            else if (j === 1)
                r1 = v;
            else if (j === 2)
                r2 = v;
            else
                r3 = v;
        }
        return crRaw(r0, r1, r2, r3, ty);
    }
    const sr2out = [0, 0];
    function surfaceRaw2(A, B, W, H, x, y) {
        if (CTX.terrainBindings.has(A)) {
            sr2out[0] = terrainSurface(A, W, H, x, y);
            sr2out[1] = terrainSurface(B, W, H, x, y);
            return sr2out;
        }
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        let xa = (x0 - 1) % W;
        if (xa < 0)
            xa += W;
        const xb = xa + 1 === W ? 0 : xa + 1, xc = xb + 1 === W ? 0 : xb + 1, xd = xc + 1 === W ? 0 : xc + 1;
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                a0 = v;
            else if (j === 1)
                a1 = v;
            else if (j === 2)
                a2 = v;
            else
                a3 = v;
            const w = crRaw(B[o + xa], B[o + xb], B[o + xc], B[o + xd], tx);
            if (j === 0)
                b0 = w;
            else if (j === 1)
                b1 = w;
            else if (j === 2)
                b2 = w;
            else
                b3 = w;
        }
        sr2out[0] = crRaw(a0, a1, a2, a3, ty);
        sr2out[1] = crRaw(b0, b1, b2, b3, ty);
        return sr2out;
    }
    function surface(A, W, H, x, y) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const fx = x - 0.5, fy = Math.min(H - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
        const xa = ((x0 - 1) % W + W) % W, xb = (xa + 1) % W, xc = (xb + 1) % W, xd = (xc + 1) % W;
        let r0 = 0, r1 = 0, r2 = 0, r3 = 0, lo = Infinity, hi = -Infinity;
        for (let j = 0; j < 4; j++) {
            let yy = y0 - 1 + j;
            yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy;
            const o = yy * W;
            if (j === 1 || j === 2) {
                const a = A[o + xb], b = A[o + xc];
                if (a < lo)
                    lo = a;
                if (b < lo)
                    lo = b;
                if (a > hi)
                    hi = a;
                if (b > hi)
                    hi = b;
            }
            const v = crRaw(A[o + xa], A[o + xb], A[o + xc], A[o + xd], tx);
            if (j === 0)
                r0 = v;
            else if (j === 1)
                r1 = v;
            else if (j === 2)
                r2 = v;
            else
                r3 = v;
        }
        const v = crRaw(r0, r1, r2, r3, ty);
        return v < lo ? lo : v > hi ? hi : v; // 只夹在本格四角的范围内：各向同性，不产生横平竖直的台阶，也不过冲
    }
    // 海岸地表：在统一地表上叠加只在零线附近起作用的分形起伏（格网以下的小岬、小湾、礁石），
    // 所有判断“是不是海”的地方（设色、河口、港口、城市）都用它，彼此一致；远离海岸时与 surface 完全相同。
    const coastN = simplex3(424242);
    function coastProx(A, W, H) {
        let P = CTX.proxCache.get(A);
        if (P)
            return P;
        let B = Float32Array.from(A, v => v > 0 ? 1 : -1);
        for (let it = 0; it < 2; it++) {
            const C = new Float32Array(B.length);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    let s2 = 0, n = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            s2 += B[yy * W + ((x + dx) % W + W) % W];
                            n++;
                        }
                    }
                    C[y * W + x] = s2 / n;
                }
            B = C;
        }
        CTX.proxCache.set(A, B);
        return B;
    }
    // 海陆场压缩到 ±1。岸线的分形细节来自这张连续场，零线还须有邻近水陆样本支撑。
    function coastT(A) { let T = CTX.tCache.get(A); if (!T) {
        T = new Float32Array(A.length);
        for (let i = 0; i < A.length; i++)
            T[i] = Math.tanh(A[i] / 25);
        CTX.tCache.set(A, T);
    } return T; }
    function shoreGrade(A, W, H) {
        let field = CTX.shoreGradeCache.get(A);
        if (field)
            return field;
        field = new Float32Array(A.length);
        const proximity = coastProx(A, W, H);
        for (let y = 0; y < H; y++) {
            const row = y * W, north = Math.max(0, y - 1) * W, south = Math.min(H - 1, y + 1) * W;
            for (let x = 0; x < W; x++) {
                if (Math.abs(proximity[row + x]) >= 1)
                    continue;
                const dx = (A[row + (x + 1 === W ? 0 : x + 1)] - A[row + (x === 0 ? W - 1 : x - 1)]) * .5;
                const dy = (A[south + x] - A[north + x]) * .5;
                field[row + x] = Math.sqrt(dx * dx + dy * dy);
            }
        }
        CTX.shoreGradeCache.set(A, field);
        return field;
    }
    // 岸边反差用于在同一个高程场上定位零线（正值为陆，负值为水）。
    function coastRange(A, W, H) {
        let R = CTX.rgCache.get(A);
        if (R)
            return R;
        const T = coastT(A);
        R = new Float32Array(A.length);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let lo = 9, hi = -9;
                for (let dy = -1; dy <= 1; dy++) {
                    const yy = Math.min(H - 1, Math.max(0, y + dy));
                    for (let dx = -1; dx <= 1; dx++) {
                        const v = T[yy * W + ((x + dx) % W + W) % W];
                        if (v < lo)
                            lo = v;
                        if (v > hi)
                            hi = v;
                    }
                }
                R[y * W + x] = hi - lo;
            }
        CTX.rgCache.set(A, R);
        return R;
    }
    // view：显示用（设色、海岸线、近岸收口、等高线裁剪、城市图）。推演（河口、港口、城市选址）不传，同一种子的结果与旧版一致
    // 显示岸线的域扭曲（1.4.6）：海陆、湖陆零线来自格网，两格之间总落在中点附近，岸线于是沿格子走成圆角方块、笔直长边和等宽“手指”。
    // 显示时（view）按平滑噪声把采样位置偏移约半格（波长 2–3 格，再叠一层细波），只在岸线附近起作用（离岸两格外为零、连续过渡），
    // 岸线随之自然弯曲。只登记了幅度的场才扭曲（新规则世界的海岸与湖岸）；推演（不传 view）不变。
    const warpN = simplex3(737373);
    // amp：域扭曲幅度（格）；rough：零线附近格下小岬小湾的强度倍数（湖岸多为低平岸，取小一些，不成“云朵边”）
    function setCoastWarp(A, amp, rough) { if (A && amp > 0)
        CTX.warpAmp.set(A, amp); if (A && rough > 0)
        CTX.roughOf.set(A, rough); }
    const warpOut = [0, 0];
    function coastWarp(A, W, H, x, y, amp) {
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p);
        warpOut[0] = x;
        warpOut[1] = y;
        if (f <= 0.001)
            return warpOut;
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k, a = amp * Math.min(1, f * 1.6);
        warpOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.72 + warpN(px * 1.15 + 7.3, py * 1.15, pz * 1.15) * 0.28);
        warpOut[1] = y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.72 + warpN(px * 1.15, py * 1.15 - 3.9, pz * 1.15) * 0.28);
        return warpOut;
    }
    // 地形 v2（新世界）的海岸：由模拟与显示共用（不分 view），河口、港口、城址与地图看到的是同一条岸线。
    // ① 三层域扭曲（波长约 2.4 / 0.9 / 0.35 格）把格网里的圆角、等宽“手指”和长直边揉弯；
    // ② 五个倍频的分形起伏一直细到十分之一格，放大时岸线仍有小湾、小岬与礁石；
    // ③ 低频“海岸性格”让同一条海岸崎岖岩岸与平直沙岸交替。旧存档（v1）不受影响。
    // 湖岸已由 setCoastWarp 登记自己的参数，仍走原规则。
    function setCoastVersion(v) { CTX.coastVersion = v >= 2 ? 2 : 1; }
    const SEA_WARP = 0.7;
    const sea2 = A => CTX.coastVersion >= 2 && !CTX.roughOf.has(A) && !CTX.warpAmp.has(A);
    function coastWarp2(A, W, H, x, y, amp) {
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p);
        warpOut[0] = x;
        warpOut[1] = y;
        if (f <= 0.001)
            return warpOut;
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k, a = amp * Math.min(1, f * 1.6);
        warpOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.62 + warpN(px * 1.1 + 7.3, py * 1.1, pz * 1.1) * 0.26 + warpN(px * 2.9 - 2.1, py * 2.9, pz * 2.9 + 4.4) * 0.12) / Math.max(0.35, c);
        warpOut[1] = y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.62 + warpN(px * 1.1, py * 1.1 - 3.9, pz * 1.1) * 0.26 + warpN(px * 2.9, py * 2.9 + 8.8, pz * 2.9 - 1.7) * 0.12);
        return warpOut;
    }
    function shoreValue(A, W, H, x, y, view, boundDisplay) {
        if (CTX.terrainBindings.has(A))
            return terrainSurface(A, W, H, x, y);
        const s2 = sea2(A);
        if (s2) {
            const q = coastWarp2(A, W, H, x, y, SEA_WARP);
            x = q[0];
            y = q[1];
        }
        else if (view) {
            const amp = CTX.warpAmp.get(A);
            if (amp) {
                const q = coastWarp(A, W, H, x, y, amp);
                x = q[0];
                y = q[1];
            }
        }
        const T = coastT(A);
        const t = surfaceRaw(T, W, H, x, y);
        if (t > 0.85 || t < -0.85)
            return t * 100;
        const P = coastProx(A, W, H), RG = coastRange(A, W, H);
        const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const wgt = Math.max(0, 1 - Math.abs(p) * 1.4);
        let v = t * 100;
        if (wgt > 0) {
            const range = (RG[yi * W + xi] * (1 - tx) + RG[yi * W + xj] * tx) * (1 - ty) + (RG[yj * W + xi] * (1 - tx) + RG[yj * W + xj] * tx) * ty;
            const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
            const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k;
            if (s2) {
                const n = coastN(px * 0.9, py * 0.9, pz * 0.9) * 0.44 + coastN(px * 2.3 + 5, py * 2.3, pz * 2.3) * 0.26 + coastN(px * 5.7 - 9, py * 5.7, pz * 5.7) * 0.15
                    + coastN(px * 13.3 + 3, py * 13.3, pz * 13.3 - 6) * 0.09 + coastN(px * 31 - 4, py * 31 + 2, pz * 31) * 0.06;
                const ch = 0.5 + 0.5 * coastN(px * 0.075 + 31, py * 0.075, pz * 0.075 - 17); // 海岸性格：波长约十几格
                const amp = (0.1 + 0.32 * range) * (0.4 + 1.2 * ch);
                v = 100 * (t + amp * n * wgt * Math.max(0, 1 - Math.abs(t) / 0.85));
            }
            else {
                const n = coastN(px * 0.9, py * 0.9, pz * 0.9) * 0.55 + coastN(px * 2.3 + 5, py * 2.3, pz * 2.3) * 0.3 + coastN(px * 5.7 - 9, py * 5.7, pz * 5.7) * 0.15;
                const amp = Math.min(0.45, 0.06 + 0.2 * range) * (view && CTX.roughOf.has(A) ? CTX.roughOf.get(A) : 1); // 陡岸（陆海反差大）起伏大，低平海岸只轻微起伏
                v = 100 * (t + amp * n * wgt * wgt * Math.exp(-Math.abs(t) / 0.35) * Math.max(0, 1 - Math.abs(t) / 0.85));
            }
        }
        if (view && v <= 0.5)
            v = inlandLift(A, W, H, v, xi, xj, yi, yj, tx, ty);
        if (!boundDisplay)
            return v;
        // A cubic can cross zero between four submerged samples on a level shelf.
        // Limit that excursion by the continuous local support for the opposite side.
        // Within a mixed cell the original warped, textured shoreline has room to move.
        const a = T[yi * W + xi], b = T[yi * W + xj], c = T[yj * W + xi], d = T[yj * W + xj];
        const landWeight = (+(a > 0) * (1 - tx) + +(b > 0) * tx) * (1 - ty) + (+(c > 0) * (1 - tx) + +(d > 0) * tx) * ty;
        const linear = 100 * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
        if (v > linear && linear <= 0)
            return Math.min(v, 400 * landWeight + Math.max(-0.05, linear));
        if (v < linear && linear > 0)
            return Math.max(v, -400 * (1 - landWeight) + Math.min(0.05, linear));
        return v;
    }
    function coastClearance(A, W, H, x, y) { return shoreValue(A, W, H, x, y, true); }
    function coastSurface(A, W, H, x, y, view) {
        const surveyed = CTX.surveyedShore.get(A);
        if (surveyed) {
            const coast = surveyed(x, y);
            if (coast !== null) return coast;
        }
        const bank = shoreValue(A, W, H, x, y, view, view);
        if (!view || CTX.terrainBindings.has(A) || Math.abs(bank) >= 100)
            return bank;
        const grade = terrainSurface(shoreGrade(A, W, H), W, H, x, y);
        if (grade <= 25)
            return bank;
        // 陡坡格点若先压缩高度，正负值趋于一致，斜岸就会被拉成阶梯。
        // 加入先插值再压缩的原高程；两者给出相同海陆判断处，显示与通行判定一致。
        const z = terrainSurface(A, W, H, x, y);
        const support = Math.min(1, (100 - Math.abs(bank)) / 20);
        const mix = .85 * (1 - 25 / grade) * support * support * (3 - 2 * support);
        return bank + (100 * Math.tanh(z / grade) - bank) * mix;
    }
    // 内陆低地（湖底、填平的海平面以下洼地，高程仅 1–2 m）：不夹值三次插值在两侧高地之间会下冲到 0 以下，
    // 冒出一块块“海水”（湖里的浅色斑、平原上带一圈等高线的小坑）。离真正的海超过 1.6 格的地方不可能是海：按到海格的距离抬回陆面（连续，不留接缝）
    function inlandLift(A, W, H, v, xi, xj, yi, yj, tx, ty) {
        const S = coastSD(A, W, H), dg = (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty;
        return dg > 1.6 ? Math.max(v, Math.min(0.5, (dg - 1.6) * 10)) : v;
    }
    // 近岸高程收口：设色 / 晕渲 / 等高线所用高程是一张与海岸线严格对齐的连续地表——海岸线就是它的 0 m 等高线。
    // 做法：求每一点到“真实海岸线”（coastSurface 零线，含格下小岬小湾）的距离 d，
    //   近岸（海岸地表的起伏带内）用局部 |海岸地表| / 梯度 精确求距，离岸稍远处平滑过渡到格网带符号距离场；
    //   再以坡度包络 cap(d) = 岸坡 × d（离岸 COAST_REACH 格外放开）与原高程取平滑最小值。
    // 于是高程在海岸线上恰好归零、向内单调平滑回升，色带、晕渲、等高线都绕着海岸走，不会被海岸线截断。
    // 低平海岸远低于包络，几乎不受影响；内陆高山不受影响。
    const COAST_SLOPE = 22; // 远包络：平均岸坡（米 / 千米）
    const COAST_REACH = 2.2; // 远包络作用范围（格）
    function coastSD(A, W, H, globalH = H, firstRow = 0) {
        let S = CTX.sdCache.get(A);
        if (S)
            return S;
        const N = W * H, INF = 1e9, CAP = 8;
        const edt = (src) => {
            const D = new Float32Array(N);
            for (let i = 0; i < N; i++)
                D[i] = src(i) ? 0 : INF;
            const cx = new Float32Array(H);
            for (let y = 0; y < H; y++)
                cx[y] = Math.max(0.15, Math.cos((0.5 - (firstRow + y + 0.5) / globalH) * Math.PI));
            for (let pass = 0; pass < 2; pass++)
                for (let k = 0; k < H; k++) { // 先自上而下、再自下而上；每行先取相邻行，再沿行双向（含经向环绕）传播
                    const y = pass ? H - 1 - k : k, yy = pass ? y + 1 : y - 1, r = y * W, ax = cx[y], dg = Math.sqrt(ax * ax + 1);
                    if (yy >= 0 && yy < H) {
                        const q = yy * W;
                        for (let x = 0; x < W; x++) {
                            const xl = x === 0 ? W - 1 : x - 1, xr = x === W - 1 ? 0 : x + 1;
                            let v = D[r + x], t = D[q + x] + 1;
                            if (t < v)
                                v = t;
                            t = D[q + xl] + dg;
                            if (t < v)
                                v = t;
                            t = D[q + xr] + dg;
                            if (t < v)
                                v = t;
                            D[r + x] = v;
                        }
                    }
                    for (let j = 1; j < 2 * W; j++) {
                        const x = j % W, p = (j - 1) % W, t = D[r + p] + ax;
                        if (t < D[r + x])
                            D[r + x] = t;
                    }
                    for (let j = 2 * W - 2; j >= 0; j--) {
                        const x = j % W, p = (j + 1) % W, t = D[r + p] + ax;
                        if (t < D[r + x])
                            D[r + x] = t;
                    }
                }
            return D;
        };
        const Ds = edt(i => A[i] <= 0), Dl = edt(i => A[i] > 0);
        let B = new Float32Array(N);
        for (let i = 0; i < N; i++)
            B[i] = A[i] > 0 ? Math.min(CAP, Ds[i] - 0.5) : -Math.min(CAP, Dl[i] - 0.5);
        // 轻度模糊一次：消去倒角距离的折角，跨格平滑
        const C = new Float32Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                let s2 = 0, n = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= H)
                        continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const w = (dx ? 1 : 2) * (dy ? 1 : 2);
                        s2 += B[yy * W + ((x + dx) % W + W) % W] * w;
                        n += w;
                    }
                }
                C[y * W + x] = s2 / n;
            }
        S = C;
        CTX.sdCache.set(A, S);
        return S;
    }
    // Scratch elevations change between brush tiles. Rebuild their derived
    // coast fields over the sampled rectangle, preserving global latitude and wrap.
    function prepareCoastPatch(A, W, H, left, top, width, height) {
        const bottom = Math.min(H, top + height);
        top = Math.max(0, top);
        height = bottom - top;
        width = Math.min(W, width);
        if (height <= 0 || width <= 0)
            return;
        const y0 = Math.max(0, top - 12), y1 = Math.min(H, bottom + 12);
        const lowCos = Math.max(.15, Math.min(Math.sin((y0 + .5) * Math.PI / H), Math.sin((y1 - .5) * Math.PI / H)));
        const margin = Math.ceil(9 / lowCos) + 4, cw = Math.min(W, width + 2 * margin), ch = y1 - y0;
        const x0 = cw === W ? left : left - margin, offset = left - x0, local = new Float32Array(cw * ch);
        const wrap = x => ((x % W) + W) % W;
        const west = wrap(x0), firstIn = Math.min(cw, W - west);
        for (let y = 0; y < ch; y++) {
            const src = (y0 + y) * W, dst = y * cw;
            local.set(A.subarray(src + west, src + west + firstIn), dst);
            if (firstIn < cw)
                local.set(A.subarray(src, src + cw - firstIn), dst + firstIn);
        }
        CTX.dtCache.delete(A);
        const fields = [[CTX.tCache, coastT(local)], [CTX.proxCache, coastProx(local, cw, ch)], [CTX.shoreGradeCache, shoreGrade(local, cw, ch)],
            [CTX.rgCache, coastRange(local, cw, ch)], [CTX.sdCache, coastSD(local, cw, ch, H, y0)]];
        const x = wrap(left), first = Math.min(width, W - x);
        for (const [cache, data] of fields) {
            let field = cache.get(A);
            if (!field) {
                field = new Float32Array(A.length);
                cache.set(A, field);
            }
            for (let row = 0; row < height; row++) {
                const src = (row + top - y0) * cw + offset, dst = (row + top) * W;
                field.set(data.subarray(src, src + first), dst + x);
                if (first < width)
                    field.set(data.subarray(src + first, src + width), dst);
            }
        }
    }
    // 地形 v2：显示海岸是按 coastWarp2 弯曲后的岸线。近岸地表的高程与离岸距离也在同一弯曲位置取样，
    // 陆地随岸线一起移动——岬角不再一半是贴海面的平地、一半被岸线切成陡坎。离岸两格外不弯曲，连续过渡。
    const posOut = [0, 0];
    function coastPos(A, W, H, x, y) {
        if (!sea2(A) || CTX.terrainBindings.has(A))
            return null;
        const q = coastWarp2(A, W, H, x, y, SEA_WARP);
        posOut[0] = q[0];
        posOut[1] = Math.min(H - 0.001, Math.max(0.001, q[1]));
        return posOut;
    }
    // 地形 v2 的离岸距离：直接量到「画出来的那条海岸线」（coastSurface 零线）的真实距离。
    // 海岸附近按 16×16 格分块，每格 6×6 个采样点取海陆值，做精确的带符号欧氏距离变换（经向按纬度缩放），块外留 3 格边，
    // 任何一块算出的距离都与相邻块无缝一致。算一次缓存，地图、导出与取点高程共用。
    // 旧做法把「格网海岸的距离」与「岸线附近按坡度估的距离」拼在一起，岸线弯曲或陡岸处两者对不上：
    // 岸边的距离不归零，高程与等高线被岸线截断；岬角上距离忽大忽小，出现台地、陡坎与刮痕。
    // 全球批量取样（河谷谷底估高）时用格网距离的快速估算：不为几百个海岸块逐一求精确距离
    // 湖面场在远离湖的地方没有意义（地图只在离湖 4 格内按它画湖岸）：登记“离湖格数”，求距离时只把真正画成湖的地方当水面
    function setLakeNear(A, near) { if (A && near)
        CTX.lakeNearOf.set(A, near); }
    function setCoastDistFast(on) { CTX.distFast = !!on; }
    const DT_TILE = 16, DT_RES = 4, DT_MARGIN = 2.5, DT_MAX = 2.4, DT_KEEP = 1200, DT_BAND = 2.5;
    function edt1(f, n, scale2, d, v, z) {
        // Felzenszwalb 一维平方距离变换：d[q] = min_p scale2·(q−p)² + f[p]
        let k = 0;
        v[0] = 0;
        z[0] = -Infinity;
        z[1] = Infinity;
        for (let q = 1; q < n; q++) {
            if (f[q] >= 1e20)
                continue;
            if (f[v[k]] >= 1e20) {
                v[k] = q;
                continue;
            }
            let s;
            for (;;) {
                const p = v[k];
                s = ((f[q] + scale2 * q * q) - (f[p] + scale2 * p * p)) / (2 * scale2 * (q - p));
                if (s <= z[k] && k > 0)
                    k--;
                else
                    break;
            }
            if (s <= z[k]) {
                v[k] = q;
                continue;
            }
            k++;
            v[k] = q;
            z[k] = s;
            z[k + 1] = Infinity;
        }
        if (f[v[0]] >= 1e20) {
            for (let q = 0; q < n; q++)
                d[q] = 1e20;
            return;
        }
        k = 0;
        for (let q = 0; q < n; q++) {
            while (z[k + 1] < q)
                k++;
            const p = v[k];
            d[q] = scale2 * (q - p) * (q - p) + f[p];
        }
    }
    function gridSD(S, W, H, x, y) {
        const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        return (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty;
    }
    function buildCoastDT(A, W, H, tx, ty) {
        const S = coastSD(A, W, H), cx0 = tx * DT_TILE - DT_MARGIN, cy0 = ty * DT_TILE - DT_MARGIN, span = DT_TILE + 2 * DT_MARGIN;
        // 远离海岸的块不算（格网距离与显示岸线的差不超过一格半）
        let near = false;
        for (let y = Math.max(0, Math.floor(cy0) - 2); y < Math.min(H, cy0 + span + 2) && !near; y++)
            for (let x = Math.floor(cx0) - 2; x < cx0 + span + 2; x++)
                if (Math.abs(S[y * W + ((x % W) + W) % W]) < DT_MARGIN + 2) {
                    near = true;
                    break;
                }
        if (!near)
            return null;
        const n = span * DT_RES, N = n * n, cv = new Float32Array(N), NR = CTX.lakeNearOf.get(A);
        let any = false, all = true;
        for (let j = 0; j < n; j++) {
            const y = Math.min(H - 0.001, Math.max(0.001, cy0 + (j + 0.5) / DT_RES));
            for (let i = 0; i < n; i++) {
                // 离格网海岸 2.5 格以外海陆已定（显示岸线与格网岸线相差不过一格左右），不必逐点求值
                const gx = cx0 + (i + 0.5) / DT_RES, g = gridSD(S, W, H, gx, y);
                let v = g > DT_BAND ? 100 : g < -DT_BAND ? -100 : coastSurface(A, W, H, gx, y, true);
                if (NR && v <= 0) {
                    const sx = (((gx - 0.5) % W) + W) % W, xi = sx | 0, xj = xi + 1 === W ? 0 : xi + 1, yi = Math.min(H - 1, Math.max(0, Math.floor(y - 0.5))), yj = Math.min(H - 1, yi + 1);
                    if (NR[yi * W + xi] > 4 && NR[yi * W + xj] > 4 && NR[yj * W + xi] > 4 && NR[yj * W + xj] > 4)
                        v = 100;
                }
                cv[j * n + i] = v;
                if (v <= 0)
                    any = true;
                else
                    all = false;
            }
        }
        const m = DT_TILE * DT_RES + 2, out = new Float32Array(m * m);
        if (!any || all) {
            out.fill(any ? -DT_MAX : DT_MAX);
            return out;
        }
        // 亚采样精度：紧挨岸线的采样点按与邻点的线性插值给出到零线的距离，再做两遍（陆→海、海→陆）得带符号距离
        // land=true：源为“紧挨岸线的陆地采样点”，各自带上到零线的亚采样距离（与邻点线性插值）；land=false 同理为海侧
        const seed = (land) => {
            const f = new Float64Array(N).fill(1e20);
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const k = j * n + i, a = cv[k];
                    if ((a > 0) !== land)
                        continue;
                    let best = 1e20;
                    const nb = (b) => { if ((b > 0) === land)
                        return; const t = a / (a - b); if (t * t < best)
                        best = t * t; };
                    if (i > 0)
                        nb(cv[k - 1]);
                    if (i < n - 1)
                        nb(cv[k + 1]);
                    if (j > 0)
                        nb(cv[k - n]);
                    if (j < n - 1)
                        nb(cv[k + n]);
                    f[k] = best;
                }
            return f;
        };
        const col = new Float64Array(n), dd = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
        const pass = (f) => {
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++)
                    col[j] = f[j * n + i];
                edt1(col, n, 1, dd, v, z);
                for (let j = 0; j < n; j++)
                    f[j * n + i] = dd[j];
            }
            for (let j = 0; j < n; j++) {
                const y = cy0 + (j + 0.5) / DT_RES, c = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
                for (let i = 0; i < n; i++)
                    col[i] = f[j * n + i];
                edt1(col, n, c * c, dd, v, z);
                for (let i = 0; i < n; i++)
                    f[j * n + i] = dd[i];
            }
            return f;
        };
        const toSea = pass(seed(true)), toLand = pass(seed(false)), off = DT_MARGIN * DT_RES - 1;
        for (let j = 0; j < m; j++)
            for (let i = 0; i < m; i++) {
                const k = (j + off) * n + i + off;
                const d = cv[k] > 0 ? Math.sqrt(toSea[k]) : -Math.sqrt(toLand[k]);
                out[j * m + i] = Math.max(-DT_MAX, Math.min(DT_MAX, d / DT_RES));
            }
        return out;
    }
    // 到显示岸线的带符号距离（格，陆为正）；离岸太远的块返回 NaN
    function coastTrueDist(A, W, H, x, y) {
        let M = CTX.dtCache.get(A);
        if (!M) {
            M = new Map();
            CTX.dtCache.set(A, M);
        }
        x = ((x % W) + W) % W;
        y = Math.min(H - 0.001, Math.max(0.001, y));
        if (gridSD(coastSD(A, W, H), W, H, x, y) > DT_MAX + DT_BAND)
            return NaN; // 离岸很远：不必建块
        const tx = Math.floor(x / DT_TILE), ty = Math.floor(y / DT_TILE), key = ty * 65536 + tx;
        let T = M.get(key);
        if (T === undefined) {
            T = buildCoastDT(A, W, H, tx, ty);
            M.set(key, T);
            if (M.size > DT_KEEP)
                M.delete(M.keys().next().value);
        }
        if (!T)
            return NaN;
        const m = DT_TILE * DT_RES + 2, u = (x - tx * DT_TILE) * DT_RES - 0.5 + 1, w = (y - ty * DT_TILE) * DT_RES - 0.5 + 1;
        const i = Math.max(0, Math.min(m - 2, Math.floor(u))), j = Math.max(0, Math.min(m - 2, Math.floor(w))), fu = u - i, fw = w - j, k = j * m + i;
        return (T[k] * (1 - fu) + T[k + 1] * fu) * (1 - fw) + (T[k + m] * (1 - fu) + T[k + m + 1] * fu) * fw;
    }
    // 显示用高程的取样位置：近岸随岸线弯曲（同 coastPos）；推演里填平到海平面上一两米的洼地（成块的 1 m 平地，四周是山）
    // 也按同一扭曲场轻度弯曲，平地边缘不再沿格网走成直角方块。flat：每格 0–1 的平地遮罩（由 Render 登记）
    function setFlatMask(A, mask) { if (A && mask)
        CTX.flatOf.set(A, mask); }
    const FLAT_WARP = 0.45;
    function elevPos(A, W, H, x, y) {
        if (!sea2(A) || CTX.terrainBindings.has(A))
            return null;
        const F = CTX.flatOf.get(A);
        let af = 0;
        if (F) {
            const sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
            af = FLAT_WARP * ((F[yi * W + xi] * (1 - tx) + F[yi * W + xj] * tx) * (1 - ty) + (F[yj * W + xi] * (1 - tx) + F[yj * W + xj] * tx) * ty);
        }
        if (!(af > 0.001))
            return coastPos(A, W, H, x, y);
        const P = coastProx(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const p = (P[yi * W + xi] * (1 - tx) + P[yi * W + xj] * tx) * (1 - ty) + (P[yj * W + xi] * (1 - tx) + P[yj * W + xj] * tx) * ty;
        const f = 1 - Math.abs(p), ac = f <= 0.001 ? 0 : SEA_WARP * Math.min(1, f * 1.6), a = Math.max(ac, af);
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        const px = c * Math.cos(lo) * k, py = c * Math.sin(lo) * k, pz = Math.sin(la) * k;
        posOut[0] = x + a * (warpN(px * 0.42, py * 0.42, pz * 0.42) * 0.62 + warpN(px * 1.1 + 7.3, py * 1.1, pz * 1.1) * 0.26 + warpN(px * 2.9 - 2.1, py * 2.9, pz * 2.9 + 4.4) * 0.12) / Math.max(0.35, c);
        posOut[1] = Math.min(H - 0.001, Math.max(0.001, y + a * (warpN(px * 0.42 - 13.1, py * 0.42, pz * 0.42 + 5.2) * 0.62 + warpN(px * 1.1, py * 1.1 - 3.9, pz * 1.1) * 0.26 + warpN(px * 2.9, py * 2.9 + 8.8, pz * 2.9 - 1.7) * 0.12)));
        return posOut;
    }
    function coastDist(cv, A, W, H, x, y) {
        const s2 = sea2(A);
        if (!CTX.distFast && !CTX.terrainBindings.has(A)) { // 海岸与湖岸同法
            const de = coastTrueDist(A, W, H, x, y);
            if (de === de) {
                if (de >= 0.2)
                    return de;
                // 紧贴岸线：与本点的海岸值线性外推衔接，岸线上恰好为零（比采样间距更细的小岬小湾也归零）
                const h = 0.08, cl = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
                const gx = (coastSurface(A, W, H, x + h, y, true) - coastSurface(A, W, H, x - h, y, true)) / (2 * h) / cl, gy = (coastSurface(A, W, H, x, y + h, true) - coastSurface(A, W, H, x, y - h, true)) / (2 * h);
                const gm = Math.sqrt(gx * gx + gy * gy), dl = gm > 1e-6 ? Math.max(0, Math.min(0.2, cv / gm)) : Math.max(0, de);
                const u = Math.max(0, Math.min(1, (de - 0.05) / 0.15)), ww = u * u * (3 - 2 * u);
                return dl + (Math.max(0, de) - dl) * ww;
            }
        }
        const x1 = x, y1 = y;
        if (s2) {
            const q = coastWarp2(A, W, H, x, y, SEA_WARP);
            x = q[0];
            y = Math.min(H - 0.001, Math.max(0.001, q[1]));
        }
        const S = coastSD(A, W, H), sx0 = x - 0.5, sy0 = Math.min(H - 1.001, Math.max(0, y - 0.5)), sx = ((sx0 % W) + W) % W, xi = sx | 0, tx = sx - xi, xj = xi + 1 === W ? 0 : xi + 1, yi = sy0 | 0, ty = sy0 - yi, yj = Math.min(H - 1, yi + 1);
        const dg = Math.max(0, (S[yi * W + xi] * (1 - tx) + S[yi * W + xj] * tx) * (1 - ty) + (S[yj * W + xi] * (1 - tx) + S[yj * W + xj] * tx) * ty);
        const t = cv / 100;
        if (t >= 0.85)
            return dg;
        // v2：梯度取宽一些的差分（约 0.4 格），抹平岸线上十分之一格的细碎起伏——否则离岸距离随之乱跳，岸坡上出现一道道刮痕
        x = x1;
        y = y1;
        const h = s2 ? 0.2 : 0.03, cl = Math.max(0.15, Math.cos((0.5 - y / H) * Math.PI));
        const gx = (coastSurface(A, W, H, x + h, y, true) - coastSurface(A, W, H, x - h, y, true)) / (2 * h) / cl, gy = (coastSurface(A, W, H, x, y + h, true) - coastSurface(A, W, H, x, y - h, true)) / (2 * h);
        const gm = Math.sqrt(gx * gx + gy * gy), dl = gm > 1e-6 ? Math.min(1.5, cv / gm) : dg;
        const u = Math.max(0, Math.min(1, (t - 0.45) / 0.4)), w = u * u * (3 - 2 * u); // 起伏带内用局部距离，向外平滑交给格网距离
        const r = dl + (dg - dl) * w;
        // 离海 1.2 格以外改用格网距离：内陆的低洼平地（t 很小）不再被当成“海岸起伏带”，周围山坡不会被收口压成一圈圈下陷的坑
        const v = Math.max(0, Math.min(1, (dg - 1.2) / 1.0)), w2 = v * v * (3 - 2 * v);
        return r + (dg - r) * w2;
    }
    function coastCap(cv, A, W, H, x, y) {
        if (!A) {
            const t = cv / 100;
            return t >= 0.999 ? Infinity : t <= 0 ? 0 : 110 * t / (1 - t);
        }
        const u = coastDist(cv, A, W, H, x, y) / COAST_REACH;
        if (u >= 1)
            return Infinity;
        // v2：岸坡沿海岸变化（崖岸陡、冲积平原缓），近岸低地色带不再处处等宽
        let slope = COAST_SLOPE;
        if (sea2(A)) {
            const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
            const s = coastN(c * Math.cos(lo) * k * 0.11 - 23, c * Math.sin(lo) * k * 0.11, Math.sin(la) * k * 0.11 + 41) * 0.7 + coastN(c * Math.cos(lo) * k * 0.33, c * Math.sin(lo) * k * 0.33 + 12, Math.sin(la) * k * 0.33) * 0.3;
            slope *= Math.exp(1.1 * s + 0.9 * coastBulge(A, W, H, x, y));
        }
        return slope * CTX.coastKm * COAST_REACH * u / (1 - u);
    }
    // 岸线起伏与陆上地势同源：海岸零线的格下岬湾来自 shoreValue 里的分形起伏，这里取它最低频的一层（不扭曲，岸坡只随之缓变）——
    // 岬角（起伏为正、陆地被推向海里）岸坡陡、山脊一路伸到海边；海湾（为负）岸坡缓、湾后是低平谷地。等高线于是随岸线的岬湾起伏，不再与岸线各走各的。
    function coastBulge(A, W, H, x, y) {
        const lo = (x / W) * Math.PI * 2, la = (0.5 - y / H) * Math.PI, c = Math.cos(la), k = W / (2 * Math.PI);
        return coastN(c * Math.cos(lo) * k * 0.9, c * Math.sin(lo) * k * 0.9, Math.sin(la) * k * 0.9);
    }
    const smin = (b, c) => { if (c === Infinity)
        return b; const r = b / Math.max(1e-6, c), r4 = r * r * r * r; return b / Math.sqrt(Math.sqrt(1 + r4)); };
    function coastElev(e, cv, A, W, H, x, y) {
        if (CTX.terrainBindings.has(A))
            return e;
        if (cv <= 0)
            return e > -0.5 ? -0.5 : e; // 海侧：保持在海平面以下
        const b = e > 1 ? e : 1, v = smin(b, coastCap(cv, A, W, H, x, y));
        return v > 0.5 ? v : 0.5;
    }
    // 只做岸坡包络、不抬升（湖岸用）：高出水面的部分按到岸距离平滑收口，水面以下的陆地（出湖河谷等）原样保留
    function coastLimit(e, cv, A, W, H, x, y) { return e > 0 ? smin(e, coastCap(cv, A, W, H, x, y)) : e; }
    // 某一高程层（等高线）在该点是否仍落在收口后的地表之上（≥ 该层 60%）
    function coastKeeps(level, cv, A, W, H, x, y) { if (cv <= 0)
        return false; if (CTX.terrainBindings.has(A))
        return true; return smin(level, coastCap(cv, A, W, H, x, y)) >= 0.6 * level; }
    function setCoastScale(km) { if (km > 0 && isFinite(km))
        CTX.coastKm = km; }
    // Signed distance in native cells keeps a two-metre lake and an 8000 m summit
    // on opposite sides of the same shoreline without pinning it to a grid line.
    function drawnShoreSampler(W, H, read, isLake) {
        // Keep adjacent scanlines resident across a wide brush or render tile.
        const columns = 2 ** Math.ceil(Math.log2(Math.min(W, 512))), slots = columns * 8;
        const ids = new Int32Array(slots).fill(-1), rawIds = ids.slice();
        const values = new Float64Array(slots), raw = new Float64Array(slots), lakes = new Int32Array(slots);
        const metricIds = ids.slice(), metrics = new Float64Array(slots), metricLake = new Int32Array(slots);
        const rings = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
            [2, 0], [0, 2], [-2, 0], [0, -2], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1],
            [2, 2], [-2, 2], [-2, -2], [2, -2]];
        const lengths = rings.map(([dx, dy]) => Math.hypot(dx, dy) - .5);
        const wrap = x => x >= 0 && x < W ? x : (x % W + W) % W, bound = y => y < 0 ? 0 : y >= H ? H - 1 : y;
        const slot = (x, y) => (y & 7) * columns + (x & (columns - 1));
        function input(x, y) {
            const i = slot(x, y), id = y * W + x;
            if (rawIds[i] !== id) {
                rawIds[i] = id;
                raw[i] = read(x, y);
            }
            return raw[i];
        }
        function metric(x, y) {
            const id = y * W + x, i = slot(x, y);
            if (metricIds[i] === id)
                return i;
            const wet = input(x, y) <= 0;
            let distance = 2.5, nearest = wet && (!isLake || isLake(x, y)) ? id : -1;
            for (let k = 0; k < rings.length; k++) {
                const xx = wrap(x + rings[k][0]), yy = bound(y + rings[k][1]);
                if ((input(xx, yy) <= 0) === wet)
                    continue;
                distance = lengths[k];
                if (!wet && (!isLake || isLake(xx, yy)))
                    nearest = yy * W + xx;
                break;
            }
            metrics[i] = wet ? -distance : distance;
            metricIds[i] = id;
            metricLake[i] = nearest;
            return i;
        }
        const kernel = [1, 4, 6, 4, 1];
        function node(x, y) {
            x = wrap(x);
            y = bound(y);
            const id = y * W + x, i = slot(x, y);
            if (ids[i] === id)
                return i;
            const center = metric(x, y), dist = metrics[center], sign = dist > 0 ? 1 : -1;
            lakes[i] = metricLake[center];
            let z = 0;
            for (let j = -2; j <= 2; j++) {
                const yy = bound(y + j), weight = kernel[j + 2];
                for (let k = -2; k <= 2; k++) {
                    const n = metric(wrap(x + k), yy);
                    z += weight * kernel[k + 2] * metrics[n];
                    if (lakes[i] < 0 && metricLake[n] >= 0)
                        lakes[i] = metricLake[n];
                }
            }
            z = z / 256;
            if (Math.abs(dist) === .5) {
                // Preserve tips, islands and the spine of a one-cell strait. Ordinary
                // stair corners retain their category while the curvature spans cells.
                const l = (input(wrap(x - 1), y) > 0) === (dist > 0), r = (input(wrap(x + 1), y) > 0) === (dist > 0);
                const u = (input(x, bound(y - 1)) > 0) === (dist > 0), d = (input(x, bound(y + 1)) > 0) === (dist > 0);
                const spine = (!u && !d) || (!l && !r);
                z = sign * Math.max(spine ? .46 : .19, Math.min(.75, sign * z));
            }
            let variation = 0;
            if (Math.abs(z) < 2.4) {
                const lon = x * 2 * Math.PI / W, r = W / (2 * Math.PI) * .52;
                variation = .16 * warpN(Math.cos(lon) * r, Math.sin(lon) * r, y * .52);
            }
            values[i] = sign * Math.max(.035, Math.min(1, sign * (z + variation) / 2.5));
            ids[i] = id;
            return i;
        }
        // The interpolating cubic gives C1 banks and retains the height sign at
        // isolated native water/land centres. Cache one bicubic patch per sampler.
        let lastX = -1, lastY = -1, lastTy = -1, saddle = false, inside = 0;
        const patch = new Float64Array(16), cols = new Float64Array(4);
        function sample(x, y, tx, ty) {
            if (x !== lastX || y !== lastY) {
                lastX = x;
                lastY = y;
                lastTy = -1;
                sample.lakeCell = -1;
                let closest = Infinity;
                for (let j = 0; j < 4; j++)
                    for (let k = 0; k < 4; k++) {
                        const i = node(x + k - 1, y + j - 1);
                        patch[j * 4 + k] = values[i];
                        if (lakes[i] >= 0 && j >= 1 && j <= 2 && k >= 1 && k <= 2 && Math.abs(values[i]) < closest) {
                            sample.lakeCell = lakes[i];
                            closest = Math.abs(values[i]);
                        }
                    }
                sample.nearLake = sample.lakeCell >= 0;
                inside = Math.min(patch[5], patch[6], patch[9], patch[10]) > 0 ? 1 : Math.max(patch[5], patch[6], patch[9], patch[10]) < 0 ? -1 : 0;
                saddle = (patch[5] > 0) === (patch[10] > 0) && (patch[6] > 0) === (patch[9] > 0) && (patch[5] > 0) !== (patch[6] > 0);
            }
            if (lastTy !== ty) {
                lastTy = ty;
                for (let k = 0; k < 4; k++)
                    cols[k] = crRaw(patch[k], patch[4 + k], patch[8 + k], patch[12 + k], ty);
            }
            let v = crRaw(cols[0], cols[1], cols[2], cols[3], tx);
            if (inside && inside * v < .001)
                v = .001 * inside;
            // Separate diagonally touching pools, as in the four-neighbour flood.
            if (saddle) {
                const span = Math.min(tx, 1 - tx, ty, 1 - ty), gap = Math.abs(patch[5] > 0 ? tx - ty : tx + ty - 1);
                if (span > 0 && gap < span) {
                    const t = 1 - gap / span, margin = .04 - v, blend = Math.max(0, .04 - Math.abs(margin));
                    v += t * t * (3 - 2 * t) * (Math.max(0, margin) + blend * blend / .16);
                }
            }
            return Math.max(-1, Math.min(1, v));
        }
        sample.nearLake = false;
        sample.lakeCell = -1;
        return sample;
    }
    function drawnBankHeight(e, level, shore) {
        if (shore <= 0)
            return level;
        if (shore >= 1)
            return e;
        const t = shore * shore * (3 - 2 * shore);
        return level + (e - level) * t;
    }
    // 地形设色与道路断面使用同一组局部起伏，避免两种比例尺下山谷错位。
    function reliefSampler(W, n2, j2) {
        // 缩放细节：低地是柔和的分形起伏；起伏越大（山地）越多换成“脊状”多重分形——尖脊、支脊与其间的冲沟，
        // 坐标先做一次轻微域扭曲，山脊不再是均匀的圆团。均值为零，不整体抬高或压低地表。
        function reliefNoise(x, y, octaves, amplitude) {
            let sum = 0, frequency = 0.9, a = amplitude;
            for (let octave = 0; octave < octaves; octave++) {
                sum += n2(x * frequency, y * frequency) * a;
                frequency *= 2.1;
                a *= 0.5;
            }
            const rugged = Math.max(0, Math.min(1, (amplitude - 40) / 140));
            if (!(rugged > 0))
                return sum;
            // 山地：两到三层“脊状”起伏（波长约 2–3 格起），坐标先轻微扭曲，主脊连贯、支脊变细，脊间自然成沟
            const wx = x + 0.6 * j2(x * 0.22 + 11.3, y * 0.22), wy = y + 0.6 * j2(x * 0.22, y * 0.22 - 7.9);
            let ridge = 0, f2 = 0.42, a2 = amplitude * 1.6, weight = 1;
            for (let octave = 0; octave < Math.min(3, octaves); octave++) {
                let r = 1 - Math.abs(n2(wx * f2 + 3.7, wy * f2 - 1.3));
                r *= r;
                ridge += (r * weight - 0.4) * a2;
                weight = Math.min(1, r * 1.8);
                f2 *= 2.2;
                a2 *= 0.42;
            }
            return sum * (1 - 0.5 * rugged) + ridge * rugged;
        }
        function wrappedReliefNoise(x, y, octaves, amplitude) {
            if (x < 0 || x >= W)
                x = ((x % W) + W) % W;
            const detail = reliefNoise(x, y, octaves, amplitude);
            // Continue the western noise field through the last two native columns.
            // Smoothstep matches its slope at the join and the existing relief inland.
            if (x <= W - 2)
                return detail;
            const t = (x - (W - 2)) / 2;
            return detail + (reliefNoise(x - W, y, octaves, amplitude) - detail) * t * t * (3 - 2 * t);
        }
        return wrappedReliefNoise;
    }
    G.Noise = { reliefHeightSampler, mulberry32, simplex2, simplex3, fbm3, ridged3, fbm2, bspline, surface, surfaceRaw, surfaceRaw2, cr, drawnShoreSampler, drawnBankHeight, coastProx, coastSurface, coastClearance, coastPos, elevPos, setFlatMask, setCoastDistFast, setLakeNear, coastElev, coastLimit, coastKeeps, prepareCoastPatch, setCoastScale, setCoastWarp, setCoastVersion, bindTerrain, bindSurveyedShore, terrainSurface, reliefSampler, createCoastContext, withCoastContext };
})(typeof self !== 'undefined' ? self : this);
