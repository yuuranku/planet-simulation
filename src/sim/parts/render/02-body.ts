    function lakeDepth(L: ArrayLike<number>, SZ: any, W: number, H: number, drawn?: any) {
        const N = W * H, D = new Float32Array(N), INF = 1e9;
        for (let i = 0; i < N; i++)
            D[i] = L[i] ? INF : 0;
        const pass = (y0: number, y1: number, dy: number, x0: number, x1: number, dx: number) => {
            for (let y = y0; y !== y1; y += dy)
                for (let x = x0; x !== x1; x += dx) {
                    const i = y * W + x;
                    if (!D[i])
                        continue;
                    let v = D[i];
                    const yp = y - dy;
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, D[yp * W + x] + 1, D[yp * W + ((x - dx + W) % W)] + 1.414, D[yp * W + ((x + dx + W) % W)] + 1.414);
                    }
                    v = Math.min(v, D[y * W + ((x - dx + W) % W)] + 1);
                    D[i] = v;
                }
        };
        pass(0, H, 1, 0, W, 1);
        pass(H - 1, -1, -1, W - 1, -1, -1);
        const LG = Math.log(400);
        let A = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            if (!L[i])
                continue;
            const sf = SZ && !drawn?.[i] ? Math.max(0.35, Math.min(1, Math.log(Math.max(1, SZ[i])) / LG)) : 1; // 湖越大，湖心能到的深度越深
            A[i] = Math.min(1, D[i] >= INF ? 1 : (D[i] - 0.3) / 2.6) * sf;
        }
        for (let it = 0; it < 1; it++) {
            const B = new Float32Array(N);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!L[i]) {
                        B[i] = A[i];
                        continue;
                    }
                    let s2 = 0, n = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            s2 += A[yy * W + ((x + dx) % W + W) % W];
                            n++;
                        }
                    }
                    B[i] = s2 / n;
                }
            A = B;
        }
        for (let i = 0; i < N; i++)
            A[i] = A[i] * A[i] * (3 - 2 * A[i]) * 0.92 + A[i] * 0.08; // 缓入缓出，岸边留宽一点的浅色
        return A;
    }
    function sampleRow(gy: number, H: number, width: number, height: number) {
        const fy = Math.min(height - 1, Math.max(0, gy / H * height - 0.5)), y = Math.floor(fy);
        return { ty: fy - y, r0: y * width, r1: Math.min(height - 1, y + 1) * width };
    }
    function sampleGrid(A: ArrayLike<number>, gx: number, W: number, row: { ty: number; r0: number; r1: number }, width: number) {
        const fx = gx / W * width - 0.5;
        const x = Math.floor(fx), tx = fx - x, a = ((x % width) + width) % width, b = (a + 1) % width;
        return (A[row.r0 + a] * (1 - tx) + A[row.r0 + b] * tx) * (1 - row.ty)
            + (A[row.r1 + a] * (1 - tx) + A[row.r1 + b] * tx) * row.ty;
    }
    // 二次 B 样条在九个格心间平滑过渡。按扫描行复用纵向混色，放大时每列只访问三格。
    function classSampler(field: ArrayLike<number>, palette: ArrayLike<number> | null, width: number, height: number, elevation: ArrayLike<number>, lake: ArrayLike<number>, unclaimed: any) {
      const stamp = new Int32Array(width), columns = new Float64Array(width * 4);
      const rows = new Int32Array(3), weights = new Float64Array(3);
      let line = 0;
      function setRow(gy: number) {
        line++;
        const y = Math.min(height - 1, Math.max(0, Math.floor(gy))), t = gy - Math.floor(gy);
        rows[0] = Math.max(0, y - 1) * width;
        rows[1] = y * width;
        rows[2] = Math.min(height - 1, y + 1) * width;
        weights[0] = 0.5 * (1 - t) * (1 - t);
        weights[2] = 0.5 * t * t;
        weights[1] = 1 - weights[0] - weights[2];
      }
      function column(x: number) {
        const offset = x * 4;
        if (stamp[x] === line) return offset;
        stamp[x] = line;
        let red = 0, green = 0, blue = 0, total = 0;
        for (let j = 0; j < 3; j++) {
          const i = rows[j] + x, id = field[i], w = weights[j];
          if (elevation[i] <= 0 || lake[i] || (!unclaimed && id === 255)) continue;
          const colors = id < 0 ? unclaimed : palette, k = id < 0 ? 0 : id * 3;
          if (!colors || k >= colors.length) continue;
          red += colors[k] * w;
          green += colors[k + 1] * w;
          blue += colors[k + 2] * w;
          total += w;
        }
        columns[offset] = red;
        columns[offset + 1] = green;
        columns[offset + 2] = blue;
        columns[offset + 3] = total;
        return offset;
      }
      function sample(gx: number, out: number[]) {
        const x = Math.floor(gx), t = gx - x;
        const a = column(x === 0 ? width - 1 : x - 1), b = column(x), c = column(x + 1 === width ? 0 : x + 1);
        const wa = 0.5 * (1 - t) * (1 - t), wc = 0.5 * t * t, wb = 1 - wa - wc;
        const sum = columns[a + 3] * wa + columns[b + 3] * wb + columns[c + 3] * wc;
        for (let k = 0; k < 3; k++) {
          out[k] = sum > 0 ? (columns[a + k] * wa + columns[b + k] * wb + columns[c + k] * wc) / sum : (unclaimed ? unclaimed[k] : 222);
        }
        return out;
      }
      return { setRow, sample };
    }

    // 快图与精绘共用插值和色表。列的气候格、权重只算一次，主导风边界仍逐风插值。
    function magicSampler(P: any, M: any, mode: string, x0: number, s: number, w: number) {
        const { W, cW } = P, { winds, mana } = M;
        const palette = mode === 'dominant' && M.schools.map((t: any) => hexRen(t.color));
        const scalar = winds[mode] || mana;
        const left = new Int32Array(w), right = new Int32Array(w), weight = new Float64Array(w);
        const worldX = new Float64Array(w), surfaceX = new Float64Array(w), color = [0, 0, 0];
        for (let x = 0; x < w; x++) {
            const raw = x0 + (x + 0.5) * s, gx = worldX[x] = ((raw % W) + W) % W;
            surfaceX[x] = (((raw - 0.5) % W) + W) % W;
            const f = gx / W * cW - 0.5, k = Math.floor(f);
            left[x] = k < 0 ? cW - 1 : k;
            right[x] = k + 1 === cW ? 0 : k + 1;
            weight[x] = f - k;
        }
        function sample(A: ArrayLike<number>, a: number, b: number, c: number, d: number, tx: number, ty: number) {
            return (A[a] * (1 - tx) + A[b] * tx) * (1 - ty) + (A[c] * (1 - tx) + A[d] * tx) * ty;
        }
        function paint(x: number, row: { ty: number; r0: number; r1: number }, tide: number) {
            const a = row.r0 + left[x], b = row.r0 + right[x], c = row.r1 + left[x], d = row.r1 + right[x];
            const tx = weight[x], ty = row.ty, value = sample(scalar, a, b, c, d, tx, ty) * tide;
            if (!palette) return rampColor(RAMPS.magic, value, color);
            let idx = 0, max = -1;
            for (let k = 0; k < winds.length; k++) {
                const v = sample(winds[k], a, b, c, d, tx, ty);
                if (v > max) { idx = k; max = v; }
            }
            const strength = Math.min(1, 0.47 + value * 0.007), rgb = palette[idx];
            color[0] = rgb[0] * strength;
            color[1] = rgb[1] * strength;
            color[2] = rgb[2] * strength;
            return color;
        }
        return { paint, worldX, surfaceX };
    }

    // 第一帧只采样真实地表与气候网格，按相邻像素勾海岸。山影、湖岸细节由精绘条带接替。
    function magicPreview({ P, M, Hy }: any, { w, h, x0, y0, s, season = 0, aux = {} }: any) {
        const { W, H, cW, cH, elev } = P, lakes = aux.lakes !== false && Hy.lake;
        const { paint, worldX } = magicSampler(P, M, aux.magicMode, x0, s, w);
        const out = new Uint8ClampedArray(w * h * 4), land: any = new Uint8Array(w * h);
        const lake = hexRen(thematicStyle.lake), coast = hexRen(thematicStyle.coast), alpha = thematicStyle.coastA;
        for (let y = 0; y < h; y++) {
            const gy = Math.fround(y0 + (y + 0.5) * s), offset = Math.min(H - 1, Math.max(0, gy | 0)) * W;
            const row = sampleRow(gy, H, cW, cH), tide = magicTide(M, gy / H, season);
            for (let x = 0; x < w; x++) {
                const i = offset + (worldX[x] | 0), o = y * w + x, j = 4 * o, e = elev[i];
                const rgb = lakes && lakes[i] ? lake : paint(x, row, tide);
                const sea: boolean = e <= 0 && rgb !== lake, gain = sea ? 0.82 + Math.max(-0.24, e / 26000) : 1;
                land[o] = !sea;
                out[j] = rgb[0] * gain;
                out[j + 1] = rgb[1] * gain;
                out[j + 2] = rgb[2] * gain + (sea ? 12 : 0);
                out[j + 3] = 255;
            }
        }
        if (aux.coast === false) return out;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                if (!land[i] || (land[x ? i - 1 : i + w - 1] && land[x + 1 < w ? i + 1 : i - w + 1]
                    && (!y || land[i - w]) && (y + 1 === h || land[i + w]))) continue;
                for (let k = 0; k < 3; k++) out[4*i+k] += (coast[k] - out[4*i+k]) * alpha;
            }
        }
        return out;
    }

    // 土壤色缘由相邻土样共同决定。底层保留较宽的扩散带，表层色团在世界坐标中轻微弯曲；
    // 图例、点读、土壤模拟均继续使用原始类别。海、湖不参与陆上混色。
    function soilSampler(field: ArrayLike<number>, palette: ArrayLike<number>, width: number, height: number, elevation: ArrayLike<number>, lake: ArrayLike<number>, noise: (x: number, y: number) => number, pixelSize: number) {
        const diffuseColor = classSampler(field, palette, width, height, elevation, lake, null);
        const fineDetail = Math.max(0, Math.min(1, 1.3 - 2.4 * pixelSize));
        const broadDetail = Math.max(0, Math.min(1, (1.4 - pixelSize) * 2));
        let gy = 0, previousKnot = -Infinity;
        const left = new Float64Array(3), right = new Float64Array(3);
        function setRow(y: number) {
            gy = y;
            diffuseColor.setRow(y);
            previousKnot = -Infinity;
        }
        // 东侧最后两格接入西侧的同一噪声场，放大或跨日界线时色缘连续。
        function wash(x: number, frequency: number, ox: number, oy: number) {
            const y = gy * frequency + oy;
            const a = noise(x * frequency + ox, y);
            if (x <= width - 2) return a;
            const t = (x - width + 2) * .5;
            return a + (noise((x - width) * frequency + ox, y) - a) * t * t * (3 - 2 * t);
        }
        // 极端放大时将同一扫描线的色纹按 1/8 模型格取样，避免重复计算同一段噪声。
        function knot(k: number, dest: Float64Array) {
            const x = k / 8;
            dest[0] = wash(x, .46, 13.6, 27.8) * broadDetail;
            dest[1] = wash(x, .52, 53.1, -9.2) * broadDetail;
            dest[2] = fineDetail ? wash(x, 1.65, -18.1, 32.7) * fineDetail : 0;
        }
        function pigment(weight: number, edge: number) {
            const w2 = weight * weight;
            return w2 * weight * (edge + (1 - edge) * weight);
        }
        function sample(x: number, out: number[]) {
            let flow = 0, cross = 0, detail = 0;
            if (broadDetail && pixelSize < .125) {
                const k = Math.floor(x * 8);
                if (previousKnot !== k) {
                    if (previousKnot + 1 === k) left.set(right);
                    else knot(k, left);
                    knot(k + 1, right);
                    previousKnot = k;
                }
                const t = x * 8 - k;
                flow = left[0] + (right[0] - left[0]) * t;
                cross = left[1] + (right[1] - left[1]) * t;
                detail = left[2] + (right[2] - left[2]) * t;
            } else if (broadDetail) {
                flow = wash(x, .46, 13.6, 27.8) * broadDetail;
                cross = wash(x, .52, 53.1, -9.2) * broadDetail;
                detail = fineDetail ? wash(x, 1.65, -18.1, 32.7) * fineDetail : 0;
            }
            const fx = x - .5 + .35 * flow + .065 * detail;
            const fy = Math.min(height - 1, Math.max(0, gy - .5 + .35 * cross - .065 * detail));
            const ix = Math.floor(fx), iy = Math.floor(fy);
            const x0 = (ix + width) % width, x1 = x0 + 1 === width ? 0 : x0 + 1;
            const r0 = iy * width, r1 = Math.min(height - 1, iy + 1) * width;
            const ia = r0 + x0, ib = r0 + x1, ic = r1 + x0, id = r1 + x1;
            const a = elevation[ia] > 0 && !lake[ia] ? field[ia] : 255;
            const b = elevation[ib] > 0 && !lake[ib] ? field[ib] : 255;
            const c = elevation[ic] > 0 && !lake[ic] ? field[ic] : 255;
            const d = elevation[id] > 0 && !lake[id] ? field[id] : 255;
            let red: number, green: number, blue: number, halo: number = 0;
            if (a === b && a === c && a === d && a !== 255) {
                const p = a * 3;
                red = palette[p]; green = palette[p + 1]; blue = palette[p + 2];
            } else {
                const u = fx - ix, v = fy - iy;
                let wa = a === 255 ? 0 : (1 - u) * (1 - v), wb = b === 255 ? 0 : u * (1 - v);
                let wc = c === 255 ? 0 : (1 - u) * v, wd = d === 255 ? 0 : u * v;
                // 先合并同类土样的覆盖率，再收束色缘；孤立小区和三类交界不会收成直角。
                if (a === b) { wa += wb; wb = 0; }
                if (a === c) { wa += wc; wc = 0; } else if (b === c) { wb += wc; wc = 0; }
                if (a === d) { wa += wd; wd = 0; } else if (b === d) { wb += wd; wd = 0; }
                else if (c === d) { wc += wd; wd = 0; }
                const total = wa + wb + wc + wd;
                if (!total) return diffuseColor.sample(x, out);
                const boundary = Math.min(1, (1 - Math.max(wa, wb, wc, wd) / total) * 3.3);
                const wet = Math.max(0, Math.min(1, .51 + .62 * cross + .32 * detail));
                halo = boundary * (.12 + 0.58 * wet);
                const edge = .28 + .65 * wet;
                const ka = pigment(wa, edge), kb = pigment(wb, edge), kc = pigment(wc, edge), kd = pigment(wd, edge);
                const ink = .85 + .045 * cross, surface = ink / (ka + kb + kc + kd), washWeight = (1 - ink) / total;
                wa = ka * surface + wa * washWeight; wb = kb * surface + wb * washWeight;
                wc = kc * surface + wc * washWeight; wd = kd * surface + wd * washWeight;
                const pa = a === 255 ? 0 : a * 3, pb = b === 255 ? 0 : b * 3;
                const pc = c === 255 ? 0 : c * 3, pd = d === 255 ? 0 : d * 3;
                red = palette[pa] * wa + palette[pb] * wb + palette[pc] * wc + palette[pd] * wd;
                green = palette[pa + 1] * wa + palette[pb + 1] * wb + palette[pc + 1] * wc + palette[pd + 1] * wd;
                blue = palette[pa + 2] * wa + palette[pb + 2] * wb + palette[pc + 2] * wc + palette[pd + 2] * wd;
            }
            if (halo > 0) {
                // 邻色先在较宽的底层渐淡，再露出表层土斑。沿轮廓改变渗量，格心保留本色。
                diffuseColor.sample(x, out);
                red += (out[0] - red) * halo;
                green += (out[1] - green) * halo;
                blue += (out[2] - blue) * halo;
            }
            out[0] = red; out[1] = green; out[2] = blue;
            return out;
        }
        return { setRow, sample };
    }

    function rampColor(ramp: { n: number; lo: number; hi: number; out: ArrayLike<number> }, value: number, out: number[]) {
      const f = Math.max(0, Math.min(ramp.n - 1, (value - ramp.lo) / (ramp.hi - ramp.lo) * (ramp.n - 1)));
      const i = Math.min(ramp.n - 2, Math.floor(f)), t = f - i, k = i * 3;
      for (let j = 0; j < 3; j++) out[j] = ramp.out[k + j] + (ramp.out[k + j + 3] - ramp.out[k + j]) * t;
      return out;
    }

    function seasonalTemperature(T: ArrayLike<number>, gx: number, W: number, climateRow: { ty: number; r0: number; r1: number }, climateWidth: number, elev: ArrayLike<number>, lake: ArrayLike<number>, lakeSurface: any, cell: number, terrainRow: { ty: number; r0: number; r1: number }) {
        let height = 0;
        if (lake[cell])
            height = lakeSurface?.[cell] ?? elev[cell];
        else if (elev[cell] > 0)
            height = sampleGrid(elev, gx, W, terrainRow, W);
        return sampleGrid(T, gx, W, climateRow, climateWidth) - 0.0065 * Math.max(0, height);
    }
    function seasonalSample(P: any, Hy: any, K: any, gx: number, gy: number, season: number) {
        const { W, H } = P, { cW, cH } = K;
        const climateRow = sampleRow(gy, H, cW, cH), terrainRow = sampleRow(gy, H, W, H);
        const cell = Math.floor(gy) * W + Math.floor(gx);
        const lakeSurface = Hy.lakeLv || Hy.dispElev;
        return { ts: seasonalTemperature(K.T0[season], gx, W, climateRow, cW, P.elev, Hy.lake, lakeSurface, cell, terrainRow),
            ps: sampleGrid(K.Ps[season], gx, W, climateRow, cW) };
    }
    // 河谷只调整陆地高程。港城和航线在 projectSites 中贴合真实岸线，显示层不再挖湾。
    function valleyKit({ W, H }: any, marine: any, baseAt: (x: number, y: number) => number, terrainChannels: any) {
        const N = W * H;
        const wrapX = (x: number) => ((x % W) + W) % W;
        let kit: any; // 首次放大出图时才建（约百万次地表采样），之后整张世界复用
        const cellOf = (gx: number, gy: number) => Math.min(H - 1, Math.max(0, Math.floor(gy))) * W + wrapX(Math.floor(gx));
        const out = [0, 0];
        return {
            near(gx: number, gy: number) {
                if (kit === undefined) {
                    G.Noise.setCoastDistFast(true);
                    try {
                        kit = buildKit();
                    }
                    finally {
                        G.Noise.setCoastDistFast(false);
                    }
                }
                if (!kit)
                    return false;
                const c = cellOf(gx, gy);
                return kit.cnt[c + 1] > kit.cnt[c];
            },
            apply(gx: number, gy: number, eR: number, eB: number) { return applyKit(kit, gx, gy, eR, eB); }
        };
        function buildKit() {
        const R = terrainChannels.rivers, qth = terrainChannels.qth || 1;
        const seaV = (x: number, y: number) => G.Noise.coastSurface(marine, W, H, x, y, true);
        const S: number[] = []; // 河谷段：x0 y0 x1 y1 f0 f1 r0 r1 b0 b1 k0 k1（f 谷底高程，r 谷壁影响半径，b 谷底半宽，单位：格；k 下切强度）
        if (R && R.pts && R.offs) {
            const { pts, offs } = R, nR = offs.length - 1, keyAt = (v: number) => Math.round(((pts[v * 7] % W) + W) % W * 64) * 1e6 + Math.round(pts[v * 7 + 1] * 64);
            const startOf = new Map(), into = new Map(); // 节点 → 从这里起笔的河段；节点 → 在这里收笔的河段
            for (let r = 0; r < nR; r++)
                if (offs[r + 1] - offs[r] >= 2) {
                    const ks = keyAt(offs[r]), ke = keyAt(offs[r + 1] - 1);
                    (startOf.get(ks) || startOf.set(ks, []).get(ks)).push(r);
                    (into.get(ke) || into.set(ke, []).get(ke)).push(r);
                }
            // 第一遍：几何与原始地表
            const RS = new Array(nR);
            for (let r = 0; r < nR; r++) {
                const a = offs[r], n = offs[r + 1] - a;
                if (n < 2)
                    continue;
                const xs = new Float64Array(n), ys = new Float64Array(n), z = new Float64Array(n), rw = new Float64Array(n), bw = new Float64Array(n), sEnd = new Float64Array(n);
                for (let k = 0; k < n; k++) {
                    let x = pts[(a + k) * 7];
                    if (k)
                        x = xs[k - 1] + (((x - xs[k - 1]) + W / 2) % W + W) % W - W / 2;
                    xs[k] = x;
                    ys[k] = pts[(a + k) * 7 + 1];
                    z[k] = baseAt(wrapX(x), ys[k]); // 与地图同一张地表（三次插值 + 海岸、湖岸收口，不含细节起伏）
                    const lq = Math.log10(Math.max(1, pts[(a + k) * 7 + 2] / qth));
                    rw[k] = Math.max(0.3, Math.min(1.3, 0.32 + 0.24 * lq));
                    bw[k] = Math.min(0.14, 0.04 + 0.03 * lq);
                }
                for (let k = n - 2; k >= 0; k--)
                    sEnd[k] = sEnd[k + 1] + Math.hypot(xs[k + 1] - xs[k], ys[k + 1] - ys[k]);
                RS[r] = { a, n, xs, ys, z, rw, bw, sEnd, f: null, ks: keyAt(a), ke: keyAt(a + n - 1) };
            }
            // 第二遍：自上游往下游（拓扑序）定谷底——每段起点承接所有来水河段末端的最低谷底，顺流只降不升，汇流处不再“回升”
            const pend = new Int32Array(nR), order = [];
            for (let r = 0; r < nR; r++)
                if (RS[r])
                    pend[r] = (into.get(RS[r].ks) || []).filter((i: number) => i !== r).length;
            for (let r = 0; r < nR; r++)
                if (RS[r] && !pend[r])
                    order.push(r);
            for (let h = 0; h < order.length; h++)
                for (const t of startOf.get(RS[order[h]].ke) || [])
                    if (t !== order[h] && --pend[t] === 0)
                        order.push(t);
            const seen = new Uint8Array(nR);
            for (const r of order)
                seen[r] = 1;
            for (let r = 0; r < nR; r++)
                if (RS[r] && !seen[r])
                    order.push(r); // 成环（极少）：按原序补上
            for (const r of order) {
                const Q = RS[r];
                let f0 = Q.z[0];
                for (const i of into.get(Q.ks) || [])
                    if (i !== r && RS[i]?.f)
                        f0 = Math.min(f0, RS[i].f[RS[i].n - 1]);
                const f = Q.f = new Float64Array(Q.n);
                for (let k = 0; k < Q.n; k++)
                    f[k] = k ? Math.min(f[k - 1], Q.z[k]) : f0;
            }
            // 第三遍：支流末段平滑落到干流谷底（不留悬谷台阶）、源头渐深、入海口降到岸边，再切成谷段
            for (let r = 0; r < nR; r++) {
                const Q = RS[r];
                if (!Q)
                    continue;
                const { n, xs, ys, rw, bw, sEnd, f } = Q, source = !(into.get(Q.ks) || []).some((i: number) => i !== r);
                const down = (startOf.get(Q.ke) || []).find((i: number) => i !== r);
                if (down !== undefined && RS[down]) {
                    const fJ = RS[down].f[0], Lb = 1;
                    for (let k = 0; k < n; k++)
                        if (sEnd[k] < Lb && f[k] > fJ) {
                            const u = sEnd[k] / Lb;
                            f[k] = fJ + (f[k] - fJ) * u * u * (3 - 2 * u);
                        }
                }
                const dep = new Float64Array(n).fill(1); // 下切强度：源头为 0，约 1.2 格内平滑到满
                if (source)
                    for (let k = 0; k < n; k++) {
                        const u = Math.min(1, (sEnd[0] - sEnd[k]) / 1.2);
                        dep[k] = u * u * (3 - 2 * u);
                    }
                // 入海河段：末端落在显示海岸上（riversForView 已贴岸），谷底顺坡降到岸边（约 0.5 m）。
                // 不再把谷底压到海平面以下“造”一个河口水面——河尾落在小湖或离岸稍远处时会冒出孤立的圆潭、楔形水面
                if (down === undefined && Math.abs(seaV(wrapX(xs[n - 1]), ys[n - 1])) < 6)
                    for (let k = 0; k < n; k++)
                        f[k] = Math.min(f[k], 0.5 + 60 * sEnd[k]);
                for (let k = 0; k < n; k++)
                    if (f[k] < 0.5)
                        f[k] = 0.5; // 谷底不低于海面：下切只改陆地起伏，不改海陆
                for (let k = 0; k + 1 < n; k++)
                    S.push(xs[k], ys[k], xs[k + 1], ys[k + 1], f[k], f[k + 1], rw[k], rw[k + 1], bw[k], bw[k + 1], dep[k], dep[k + 1]);
            }
        }
        if (!S.length) return null;
        // 按格分桶（CSR），只登记影响各格的河谷段。
        const nS = S.length / SN, cnt = new Int32Array(N + 1);
        const cover = (x0: number, y0: number, x1: number, y1: number, r: number, fn: (c: number) => void) => {
            const ya = Math.max(0, Math.floor(Math.min(y0, y1) - r)), yb = Math.min(H - 1, Math.floor(Math.max(y0, y1) + r));
            const xa = Math.floor(Math.min(x0, x1) - r), xb = Math.floor(Math.max(x0, x1) + r);
            if (xb - xa > W / 2)
                return;
            for (let y = ya; y <= yb; y++)
                for (let x = xa; x <= xb; x++)
                    fn(y * W + wrapX(x));
        };
        const each = (fn: (c: number, i: number) => void) => {
            for (let i = 0; i < nS; i++) {
                const o = i * SN;
                cover(S[o], S[o + 1], S[o + 2], S[o + 3], WIDEN * Math.max(S[o + 6], S[o + 7]), c => fn(c, i));
            }
        };
        each(c => cnt[c + 1]++);
        for (let i = 0; i < N; i++)
            cnt[i + 1] += cnt[i];
        const fill = Int32Array.from(cnt.subarray(0, N)), ids = new Int32Array(cnt[N]);
        each((c, i) => { ids[fill[c]++] = i; });
        return { cnt, ids, Sf: Float64Array.from(S) };
        }
        function applyKit({ cnt, ids, Sf }: any, gx: number, gy: number, eR: number, eB: number) {
            const c = cellOf(gx, gy);
            let r0 = eR, b0 = eB, gR = 1, fR = 0, gB = 1, fB = 0;
            for (let k = cnt[c]; k < cnt[c + 1]; k++) {
                const id = ids[k];
                const o = id * SN, ax = Sf[o], ay = Sf[o + 1], dx = Sf[o + 2] - ax, dy = Sf[o + 3] - ay;
                let px = gx - ax;
                px -= Math.round(px / W) * W;
                const py = gy - ay, L2 = dx * dx + dy * dy;
                const t = L2 > 1e-12 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0;
                const qx = px - t * dx, qy = py - t * dy, d = Math.sqrt(qx * qx + qy * qy);
                const r1 = Sf[o + 6] + (Sf[o + 7] - Sf[o + 6]) * t;
                if (d >= WIDEN * r1)
                    continue;
                const kk = Sf[o + 10] + (Sf[o + 11] - Sf[o + 10]) * t;
                if (!(kk > 0))
                    continue;
                const f = Sf[o + 4] + (Sf[o + 5] - Sf[o + 4]) * t, bb = Sf[o + 8] + (Sf[o + 9] - Sf[o + 8]) * t;
                const rr = Math.min(WIDEN * r1, Math.max(r1, (Math.max(eR, eB) - f) / SLOPE));
                if (d >= rr)
                    continue;
                const u = Math.max(0, (d - bb) / (rr - bb)), g = 1 - kk * (1 - 0.5 * u * (2 - u) - 0.5 * u * u * (3 - 2 * u)); // 谷底略平、谷壁上缓下陡
                if (eR > f) {
                    const v = f + (eR - f) * g;
                    if (v < r0)
                        r0 = v;
                }
                else if (g < gR && f - eR < RAISE) { // 河床上的小坑（细节起伏、收口）抬平到谷底：顺流不再忽高忽低
                    gR = g;
                    fR = f;
                }
                if (eB > f) {
                    const v = f + (eB - f) * g;
                    if (v < b0)
                        b0 = v;
                }
                else if (g < gB && f - eB < RAISE) {
                    gB = g;
                    fB = f;
                }
            }
            if (r0 === eR && gR < 1)
                r0 = fR + (eR - fR) * gR;
            if (b0 === eB && gB < 1)
                b0 = fB + (eB - fB) * gB;
            out[0] = Math.max(.5, r0);
            out[1] = Math.max(.5, b0);
            return out;
        }
    }
    const SN = 12, WIDEN = 1.8, SLOPE = 1100, RAISE = 150; // 河谷段字段数；深切处谷壁放缓（坡度约 ≤ SLOPE 米 / 格，谷宽最多放到 WIDEN 倍）；河床小坑最多抬平 RAISE 米
