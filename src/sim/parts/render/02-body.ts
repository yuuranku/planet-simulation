    function lakeDepth(L: ArrayLike<number>, SZ: ArrayLike<number> | null, W: number, H: number, drawn?: ArrayLike<number>, wrapX = true) {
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
                    const xPrev = x - dx, xNext = x + dx;
                    const xp = wrapX ? (xPrev + W) % W : (xPrev >= 0 && xPrev < W ? xPrev : -1);
                    const xn = wrapX ? (xNext + W) % W : (xNext >= 0 && xNext < W ? xNext : -1);
                    if (yp >= 0 && yp < H) {
                        v = Math.min(v, D[yp * W + x] + 1);
                        if (xp >= 0) v = Math.min(v, D[yp * W + xp] + 1.414);
                        if (xn >= 0) v = Math.min(v, D[yp * W + xn] + 1.414);
                    }
                    if (xp >= 0) v = Math.min(v, D[y * W + xp] + 1);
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
                            const nx = x + dx;
                            if (!wrapX && (nx < 0 || nx >= W)) continue;
                            s2 += A[yy * W + ((nx % W + W) % W)];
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
    function classSampler(field: ArrayLike<number>, palette: ArrayLike<number> | null, width: number, height: number, elevation: ArrayLike<number>, lake: ArrayLike<number>, unclaimed: ArrayLike<number> | null,
        colorAt?: (id: number, i: number) => ArrayLike<number>) {
      const stamp = new Int32Array(width), columns = new Float64Array(width * 4);
      function weight(x: number) {
        return .5 * x * x;
      }
      const rows = new Int32Array(3), weights = new Float64Array(3);
      let line = 0;
      function setRow(gy: number) {
        line++;
        const y = Math.min(height - 1, Math.max(0, Math.floor(gy))), t = gy - Math.floor(gy);
        rows[0] = Math.max(0, y - 1) * width;
        rows[1] = y * width;
        rows[2] = Math.min(height - 1, y + 1) * width;
        weights[0] = weight(1 - t);
        weights[2] = weight(t);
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
          const colors = colorAt ? colorAt(id, i) : id < 0 ? unclaimed : palette;
          const k = id < 0 || colorAt ? 0 : id * 3;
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
        const wa = weight(1 - t), wc = weight(t), wb = 1 - wa - wc;
        const sum = columns[a + 3] * wa + columns[b + 3] * wb + columns[c + 3] * wc;
        for (let k = 0; k < 3; k++) {
          out[k] = sum > 0 ? (columns[a + k] * wa + columns[b + k] * wb + columns[c + k] * wc) / sum : (unclaimed ? unclaimed[k] : 222);
        }
        return out;
      }
      return { setRow, sample };
    }

    // 快图与精绘共用插值和色表。列的气候格、权重只算一次，主导风边界仍逐风插值。
    function magicSampler(P: { W: number; cW: number }, M: any, mode: string, x0: number, s: number, w: number) {
        const { W, cW } = P, { winds, mana } = M;
        const palette = mode === 'dominant' && M.schools.map((t: { color: string }) => hexRen(t.color));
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
        const out = new Uint8ClampedArray(w * h * 4), land = new Uint8Array(w * h);
        const lake = hexRen(thematicStyle.lake), coast = hexRen(thematicStyle.coast), alpha = thematicStyle.coastA;
        for (let y = 0; y < h; y++) {
            const gy = Math.fround(y0 + (y + 0.5) * s), offset = Math.min(H - 1, Math.max(0, gy | 0)) * W;
            const row = sampleRow(gy, H, cW, cH), tide = magicTide(M, gy / H, season);
            for (let x = 0; x < w; x++) {
                const i = offset + (worldX[x] | 0), o = y * w + x, j = 4 * o, e = elev[i];
                const rgb = lakes && lakes[i] ? lake : paint(x, row, tide);
                const sea: boolean = e <= 0 && rgb !== lake, gain = sea ? 0.82 + Math.max(-0.24, e / 26000) : 1;
                land[o] = Number(!sea);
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

    interface GeoRenderRequest extends DistributionView {
        topic: string;
        season?: number;
        basinMode?: 'regime' | 'basins';
        rockMode?: 'rock' | 'grey';
        hazard?: HazardKey | 'all';
    }

    function distributionTopicRen(view: GeoRenderRequest): DistributionTopic | undefined {
        if (view.topic === 'resources') return 'resources';
        if (view.topic === 'species') return view.distributionLayer;
        return undefined;
    }

    // 地区统计没有逐像素的边界。先沿连续陆地做两次一维二项平滑，再由格心样条采样。
    // 经度环绕，遇海、湖即停。只缓存瓦片扫描所需的行，放大不会重复查询同一个格子的供需。
    function distributionColorsRen(cells: ArrayLike<number>, width: number, elevation: ArrayLike<number>, lake: ArrayLike<number>,
        paper: number[], scale: number, palette: Float32Array | undefined, balance?: (id: number) => number[]) {
        // 一格不足两像素时，格心插值已经足够。继续放大到四像素，逐步补足 [1,6,15,20,15,6,1]。
        if (scale >= .5) return balance;
        const t = Math.min(1, 2 - 4 * scale);
        const weights = [64 - 44 * t, 15 * t, 6 * t, t];
        const cache = (size: number) => ({
            keys: new Int32Array(width * size).fill(-1), rgb: new Float32Array(width * size * 3)
        });
        const horizontal = cache(2 * weights.length - 1), vertical = cache(3);
        function filter(i: number, across: boolean): number {
            const {keys, rgb} = across ? horizontal : vertical;
            const slot = i % keys.length, offset = slot * 3;
            if (keys[slot] === i) return offset;
            keys[slot] = i;
            let red = 0, green = 0, blue = 0, total = 0;
            const x = i % width;
            for (let sign = -1; sign <= 1; sign += 2) {
                // 左半含格心，右半从邻格开始；不跨水面向另一岸借色。
                for (let d = sign < 0 ? 0 : 1; d < weights.length; d++) {
                    const j = across ? i - x + (x + width + sign * d) % width : i + width * sign * d;
                    if (j < 0 || j >= cells.length || elevation[j] <= 0 || lake[j]) break;
                    const id = cells[j], w = weights[d];
                    const colors = across ? (id <= 0 ? paper : balance ? balance(id) : palette) : horizontal.rgb;
                    const k = across ? (id > 0 && palette ? id * 3 : 0) : filter(j, true);
                    if (!colors || k >= colors.length) continue;
                    red += colors[k] * w;
                    green += colors[k + 1] * w;
                    blue += colors[k + 2] * w;
                    total += w;
                }
            }
            rgb[offset] = total ? red / total : paper[0];
            rgb[offset + 1] = total ? green / total : paper[1];
            rgb[offset + 2] = total ? blue / total : paper[2];
            return offset;
        }
        const color = [0, 0, 0];
        return (_id: number, i: number) => {
            const k = filter(i, false);
            for (let c = 0; c < 3; c++) color[c] = vertical.rgb[k + c];
            return color;
        };
    }

    // 一次按区块计算色带。仅改变颜色的浓度，不混合不同资源的色相。
    // 世界总览先读主色，放大后最多呈现前三项。用户点选的多项始终轮替显示。
    function distributionPainterRen(world: {Geo?: GeoWorldData; Hc?: {regionF: ArrayLike<number>}}, topic: DistributionTopic,
        view: GeoRenderRequest, width: number, scale: number, elevation: ArrayLike<number>, lake: ArrayLike<number>) {
        const paper = [235, 231, 220];
        const cells = world.Hc?.regionF, palette = new Map<number, number[][]>();
        const paint = topic === 'resources' && view.balanceLayer
            ? ResourceBalance.paint(world, view.balanceLayer, view.distributionIds?.[0], view.balanceTrade) : null;
        const field = !paint && cells ? DistributionAtlas.heat(world, topic, view.distributionIds ?? []) : null;
        // 供需账目仅在采样列第一次触及地区时计算。无人口的地区按底色参与混合，避免切出整格空洞。
        const balance = paint ? (id: number) => (palette.get(id) || inks(id))[0] : undefined;
        const ore = world.Geo && field && view.topic === 'resources' && view.distributionIds?.length === 1
            ? oreOverlayRen(world.Geo, DistributionAtlas.mines(world), view.distributionIds[0], lake, elevation) : null;
        const smooth = cells && (field || balance)
            ? classSampler(cells, field?.palette ?? null, width, cells.length / width, elevation, lake, paper,
                distributionColorsRen(cells, width, elevation, lake, paper, scale, field?.palette, balance)) : null;
        const rgb = [0, 0, 0];
        const pixels = width / scale, selected = !!view.distributionIds?.length;
        const limit = selected ? Infinity : pixels <= 4096 ? 1 : pixels <= 8192 ? 2 : 3;
        // 总览、首屏预览和第一级高清瓦片用同一经纬间距。更近时才加密。
        const band = Math.min(width / 256, 16 * scale);
        function inks(region: number) {
            if (paint) {
                const colors = [region > 0 ? paint(region) ?? paper : paper];
                palette.set(region, colors);
                return colors;
            }
            const marks = DistributionAtlas.query(world, topic, region, view.distributionIds, view.distributionMatch);
            const colors: number[][] = [];
            for (let i = 0; i < marks.length && i < limit; i++) {
                const {color, value} = marks[i];
                const intensity = .32 + .64 * Math.sqrt(Math.min(value, 100) / 100);
                colors.push(paper.map((base, k) => base + (color[k] - base) * intensity));
            }
            if (!selected && colors.length > 1) colors.push(colors[0]);
            palette.set(region, colors);
            return colors;
        }
        function sample(gx: number, gy: number) {
            if (smooth) {
                smooth.sample(gx, rgb);
                if (ore) ore(gx, gy, rgb);
                return rgb;
            }
            const region = cells?.[Math.floor(gy) * width + Math.floor(gx)];
            if (!region || region < 0) return;
            const colors = palette.get(region) || inks(region);
            if (colors.length <= 1) return colors[0];
            // 斜纹相位取环绕后的经纬位置，在分条、瓦片、跨经线重绘时保持连续。
            return colors[Math.floor((gx + gy) / band) % colors.length];
        }
        return {sample, paper, setRow: smooth?.setRow};
    }

    // 单选采掘物品时才生成矿晕。各瓦片共享当前物品的稀疏场，不随平移重复扩散。
    const oreFieldsRen = new WeakMap<MineralDisplayIndex, { id: string; halo: Map<number, number> }>();
    function oreOverlayRen(geo: GeoWorldData, mines: MineralDisplayIndex, id: string, lake: ArrayLike<number>, elev: ArrayLike<number>) {
        let field = oreFieldsRen.get(mines);
        if (field?.id !== id) {
            field = { id, halo: mineralHaloRen(geo, lake, elev, k => !!mines.products[k]?.includes(id)) };
            oreFieldsRen.set(mines, field);
        }
        const { halo } = field;
        if (!halo.size) return null;
        const W = geo.identity.W;
        return (gx: number, gy: number, rgb: number[]) => {
            const i = Math.floor(gy) * W + Math.floor(gx);
            if (!halo.has(i)) return;
            const a = (i % W) + (gx % 1 < .5 ? -1 : 1);
            const dx = (a + W) % W - i % W, dy = gy % 1 < .5 ? -W : W;
            const tx = Math.abs(gx % 1 - .5), ty = Math.abs(gy % 1 - .5);
            const grade = ((halo.get(i) || 0) * (1 - tx) + (halo.get(i + dx) || 0) * tx) * (1 - ty)
                + ((halo.get(i + dy) || 0) * (1 - tx) + (halo.get(i + dx + dy) || 0) * tx) * ty;
            const tone = 1 - .3 * grade / 255;
            for (let j = 0; j < 3; j++) rgb[j] *= tone;
        };
    }
    // 矿晕从真实露头沿同岩性四邻域展开，不能隔水生成矿床。
    function mineralHaloRen(geo: GeoWorldData, lake: ArrayLike<number>, elev: ArrayLike<number>, include: (i:number) => boolean, belt?: MineralBelt) {
        const { W, H, cW } = geo.identity, { rockDisplay, marineClass } = geo.surface;
        const d = geo.deposits;
        const radius = Math.max(1, Math.round(W / cW * .85));
        const halo = new Map<number, number>();
        for (let k = 0; k < (belt ? 1 : d.count); k++) {
            if (!belt && !include(k)) continue;
            const start = belt ? belt.cell : d.headCell[k], host = rockDisplay[start] & 15;
            const grade = belt ? belt.grade : d.grade[k];
            const queue = [start], seen = new Set(queue);
            for (let head = 0, r = 0; r <= radius && head < queue.length; r++) {
                const end = queue.length;
                for (; head < end; head++) {
                    const i = queue[head];
                    if (i < 0 || i >= W * H || marineClass[i] || lake[i] || elev[i] <= 0 || (rockDisplay[i] & 15) !== host) continue;
                    halo.set(i, Math.max(halo.get(i) || 0, grade * (1 - r / (radius + 1))));
                    if (r === radius) continue;
                    const x = i % W;
                    for (const j of [i - W, i + W, i + (x ? -1 : W - 1), i + (x === W - 1 ? 1 - W : 1)]) {
                        if (seen.has(j)) continue;
                        seen.add(j);
                        queue.push(j);
                    }
                }
            }
        }
        return halo;
    }

    interface GeoBeltPatch extends MineralBelt {
        side: number;
        scores: Uint8Array;
        ink: string;
    }

    // 只在 SVG 首条带取命名大矿带。沿用 A10 的同岩性连通场，以矿心为原点跨经线展开，四边留一格零值闭环。
    function beltPatchesRen(geo: GeoWorldData, lake: ArrayLike<number>, elev: ArrayLike<number>, belts: MineralBelt[]): GeoBeltPatch[] {
        const { W, cW } = geo.identity;
        const pad = Math.max(1, Math.round(W / cW * .85)) + 1, side = 2 * pad + 1;
        return belts.map(belt => {
            const scores = new Uint8Array(side * side);
            const halo = mineralHaloRen(geo, lake, elev, () => true, belt);
            for (const [cell, score] of halo) {
                const dx = cell % W - belt.cell % W, dy = Math.floor(cell / W) - Math.floor(belt.cell / W);
                scores[(dy + pad) * side + pad + dx - W * Math.round(dx / W)] = Math.round(score);
            }
            return { ...belt, side, scores, ink: atlasRen.ink[belt.resource] };
        });
    }

    // 连续量在格心之间用二次 B 样条重建。各灾种、海冰和上升流共用权重，
    // 经度环绕，极点截断。先插值再取最大值，避免把两种灾害之间的谷地填平。
    function geoGridRen({ W, H, cW, cH }: GeoWorldData['identity']) {
        let left = 0, mid = 0, right = 0, north = 0, row = 0, south = 0;
        let wx0 = 0, wx1 = 0, wx2 = 0, wy0 = 0, wy1 = 0, wy2 = 0;
        function setRow(gy: number) {
            const v = gy * cH / H, y = Math.floor(v), t = v - y;
            north = Math.max(0, y - 1) * cW;
            row = y * cW;
            south = Math.min(cH - 1, y + 1) * cW;
            wy0 = .5 * (1 - t) * (1 - t);
            wy2 = .5 * t * t;
            wy1 = 1 - wy0 - wy2;
        }
        function setColumn(gx: number) {
            const u = gx * cW / W;
            mid = Math.floor(u);
            left = mid ? mid - 1 : cW - 1;
            right = mid + 1 === cW ? 0 : mid + 1;
            const t = u - mid;
            wx0 = .5 * (1 - t) * (1 - t);
            wx2 = .5 * t * t;
            wx1 = 1 - wx0 - wx2;
        }
        function horizontal(a: ArrayLike<number>, r: number) {
            return wx0 * a[r + left] + wx1 * a[r + mid] + wx2 * a[r + right];
        }
        function sample(a: ArrayLike<number>) {
            return wy0 * horizontal(a, north) + wy1 * horizontal(a, row) + wy2 * horizontal(a, south);
        }
        return { setRow, setColumn, sample };
    }

    // 岩性和地下水的分区来自粗格。先按陆地覆盖计算各格的平均颜色和面积，
    // 再在格心间做连续的圆形加权，消除重复铺色造成的阶梯。
    function geoLandRen(geo: GeoWorldData, rocks: string[] | null, lake: ArrayLike<number>, elev: ArrayLike<number>,
        noise: (x: number, y: number) => number) {
        const { W, H, cW, cH } = geo.identity;
        const { rockDisplay, regolithAndConfidence, marineClass, coastAndAquifer } = geo.surface;
        const palette = (rocks ?? atlasRen.aquifer).map(hexRen);
        const sx = cW / W, sy = cH / H;
        const pigment = new Float32Array(cW * cH * 4), local = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) {
            const row = Math.floor(y * sy) * cW;
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (elev[i] <= 0 || lake[i] || marineClass[i]) continue;
                const b = rockDisplay[i], top = regolithAndConfidence[i];
                const id = rocks ? (b >> 4 ? 10 : (top & 3) ? 9 : (top & 8) ? 7 : b & 15) : coastAndAquifer[i] & 15;
                if (!id) continue;
                const bin = (row + Math.floor(x * sx)) * 4;
                for (let k = 0; k < 3; k++) pigment[bin + k] += palette[id][k];
                pigment[bin + 3]++;
                local[i] = id;
            }
        }
        for (let i = 0; i < cW * cH; i++) {
            const area = pigment[4 * i + 3];
            if (!area) continue;
            for (let k = 0; k < 3; k++) pigment[4 * i + k] /= area;
        }
        return (gx: number, gy: number, out: number[]) => {
            const u = gx * sx, v = gy * sy;
            // 水彩纹理固定在世界坐标中，跨日界线连续。岸线、矿床和探针仍取原坐标。
            const grain = .04 * geoNoiseRen(noise, u, v, cW, 2.25, 39);
            const x = u - .5 + .29 * geoNoiseRen(noise, u, v, cW, .24, 11)
                + .085 * geoNoiseRen(noise, u, v, cW, .84, 77) + grain;
            const y = v - .5 + .29 * geoNoiseRen(noise, u, v, cW, .24, 71)
                + .085 * geoNoiseRen(noise, u, v, cW, .84, 43) - grain;
            const ix = Math.floor(x), iy = Math.floor(y);
            let r = 0, g = 0, b = 0, sum = 0;
            for (let j = Math.max(0, iy - 1); j <= Math.min(cH - 1, iy + 2); j++) {
                const dy = y - j;
                for (let k = ix - 1; k <= ix + 2; k++) {
                    const dx = x - k, t = 1 - .25 * (dx * dx + dy * dy);
                    if (t <= 0) continue;
                    const bin = (j * cW + (k + cW) % cW) * 4;
                    const w = t * t * t * t * pigment[bin + 3];
                    r += w * pigment[bin];
                    g += w * pigment[bin + 1];
                    b += w * pigment[bin + 2];
                    sum += w;
                }
            }
            out[0] = sum ? r / sum : palette[0][0];
            out[1] = sum ? g / sum : palette[0][1];
            out[2] = sum ? b / sum : palette[0][2];
            // 只恢复粗格内部的局部色差，留下河滩和山前扇，整格同色处没有阶梯残影。
            const fx = gx + grain * 3, fy = gy - grain * 3;
            const col = Math.floor(fx), row = Math.floor(fy);
            for (let j = Math.max(0, row - 1); j <= Math.min(H - 1, row + 1); j++) {
                const dy = fy - j - .5, offset = Math.floor(j * sy) * cW;
                for (let k = col - 1; k <= col + 1; k++) {
                    const dx = fx - k - .5, t = 1 - (dx * dx + dy * dy) / 2.25;
                    if (t <= 0) continue;
                    const a = (k + W) % W, id = local[j * W + a];
                    if (!id) continue;
                    const bin = (offset + Math.floor(a * sx)) * 4;
                    const w = .25 * t * t;
                    for (let n = 0; n < 3; n++) out[n] += w * (palette[id][n] - pigment[bin + n]);
                }
            }
        };
    }

    function geoNoiseRen(noise: (x: number, y: number) => number, x: number, y: number, width: number, f: number, offset: number) {
        const a = noise(x * f + offset, y * f);
        if (x <= width - 4) return a;
        const t = (x - width + 4) * .25;
        return a + (noise((x - width) * f + offset, y * f) - a) * t * t * (3 - 2 * t);
    }

    // 海岸生态带可窄至一个地形格。将生态区、生产力预混为
    // 海色，使用与气候分区相同的三列样条，仅采海格，不把陆色带进海湾。
    function geoOceanRen(geo: GeoWorldData, season: number, lake: ArrayLike<number>) {
        const { W, H, cW, cH } = geo.identity, { marineClass } = geo.surface;
        const colors = atlasRen.sea.map(hexRen), shoal = [49, 126, 115];
        const palette = new Uint8Array(256 * 3);
        for (let code = 0; code < 256; code++) {
            const type = code & 15, base = colors[type] || colors[0];
            const food = .65 * (code >> 4) / 15 * (type <= 2 ? .86 : .24);
            for (let k = 0; k < 3; k++) palette[code * 3 + k] = base[k] + (shoal[k] - base[k]) * food;
        }
        const ice = 1 << [2, 5, 8, 11][season];
        return {
            colors: classSampler(marineClass, palette, W, H, marineClass, lake, null),
            frozen: Uint8Array.from(geo.coarse.iceMonthMask, m => Number(!!(m & ice))),
            upwelling: geo.coarse.upwSeason.subarray(season * cW * cH, (season + 1) * cW * cH)
        };
    }

    function geoPainterRen(geo: GeoWorldData, req: GeoRenderRequest, lake: ArrayLike<number>, elev: ArrayLike<number>,
        K: { U: ArrayLike<number>[]; V: ArrayLike<number>[] }, noise: (x: number, y: number) => number) {
        const { W } = geo.identity, { coarse } = geo, { topic, season = 0 } = req;
        const ink = atlasRen, rgb = [0, 0, 0], grid = geoGridRen(geo.identity);
        const hazard = req.hazard && req.hazard !== 'all' && Object.hasOwn(ink.hazards, req.hazard) ? req.hazard : null;
        const dangers = hazard ? [hazard] : Object.keys(coarse.hazard) as HazardKey[];
        // 洪涝取河床细格，其余危险场取气候格。分别插值后才可比较。
        const flood = topic === 'hazard' && (!hazard || hazard === 'flood')
            ? geoGridRen({ ...geo.identity, cW: W, cH: geo.identity.H }) : null;
        const ocean = topic === 'ocean' ? geoOceanRen(geo, season, lake) : null;
        const rocks = req.rockMode === 'grey' ? ink.rockGrey : ink.rock;
        const wash = topic === 'basin' || topic === 'geology'
            ? geoLandRen(geo, topic === 'geology' ? rocks : null, lake, elev, noise) : null;
        const blend = (a: number[], b: number[], t: number) => {
            for (let j = 0; j < 3; j++) rgb[j] = a[j] + (b[j] - a[j]) * t;
            return rgb;
        };
        const paper = [236, 226, 202], frozen = [233, 244, 241], shoal = [49, 126, 115];
        const sea = hexRen(ink.sea[0]), basalt = hexRen(rocks[1]), shelf = hexRen(rocks[8]);
        function paint(gx: number, gy: number, land: boolean, height: number): number[] {
            if (topic === 'geology') {
                if (!land) return blend(shelf, basalt, Math.min(1, Math.max(0, -height / 2400)));
                if (wash) wash(gx, gy, rgb);
                return rgb;
            }
            if (topic === 'hazard') {
                grid.setColumn(gx);
                if (land) flood?.setColumn(gx);
                let maximum = 0;
                for (let k = 0; k < dangers.length; k++) {
                    const key = dangers[k];
                    if (!land && (key === 'flood' || key === 'drought' || key === 'blizzard')) continue;
                    if (key === 'tsunami' && (height >= 25 || elev[Math.floor(gy) * W + Math.floor(gx)] >= 25)) continue;
                    maximum = Math.max(maximum, key === 'flood' && flood ? flood.sample(geo.surface.flood) : grid.sample(coarse.hazard[key]));
                }
                rampColor(ink.danger, maximum, rgb);
                return land ? rgb : blend(sea, rgb, maximum / 350);
            }
            if (ocean) {
                if (land) return paper;
                grid.setColumn(gx);
                ocean.colors.sample(gx, rgb);
                const food = .35 * grid.sample(ocean.upwelling) / 255;
                const u = grid.sample(K.U[season]), v = grid.sample(K.V[season]);
                blend(rgb, shoal, food);
                blend(rgb, paper, .36 * Math.min(1, Math.max(0, (4 - u * u - v * v) / 3)));
                blend(rgb, frozen, grid.sample(ocean.frozen));
            } else wash?.(gx, gy, rgb);
            return rgb;
        }
        function setRow(gy: number) {
            grid.setRow(gy);
            flood?.setRow(gy);
            ocean?.colors.setRow(gy);
        }
        return { setRow, paint };
    }

    function seasonalTemperature(T: ArrayLike<number>, gx: number, W: number, climateRow: { ty: number; r0: number; r1: number }, climateWidth: number, elev: ArrayLike<number>, lake: ArrayLike<number>, lakeSurface: ArrayLike<number> | null | undefined, cell: number, terrainRow: { ty: number; r0: number; r1: number }) {
        let height = 0;
        if (lake[cell])
            height = lakeSurface?.[cell] ?? elev[cell];
        else if (elev[cell] > 0)
            height = sampleGrid(elev, gx, W, terrainRow, W);
        return sampleGrid(T, gx, W, climateRow, climateWidth) - 0.0065 * Math.max(0, height);
    }
    function seasonalSample(P: {W: number; H: number; elev: ArrayLike<number>}, Hy: {lake: ArrayLike<number>; lakeLv?: ArrayLike<number>; dispElev?: ArrayLike<number>}, K: { cW: number; cH: number; T0: ArrayLike<number>[]; Ps: ArrayLike<number>[] }, gx: number, gy: number, season: number) {
        const { W, H } = P, { cW, cH } = K;
        const climateRow = sampleRow(gy, H, cW, cH), terrainRow = sampleRow(gy, H, W, H);
        const cell = Math.floor(gy) * W + Math.floor(gx);
        const lakeSurface = Hy.lakeLv || Hy.dispElev;
        return { ts: seasonalTemperature(K.T0[season], gx, W, climateRow, cW, P.elev, Hy.lake, lakeSurface, cell, terrainRow),
            ps: sampleGrid(K.Ps[season], gx, W, climateRow, cW) };
    }
    // 河谷只调整陆地高程。港城和航线在 projectSites 中贴合真实岸线，显示层不再挖湾。
    function valleyKit({ W, H }: { W: number; H: number }, marine: ArrayLike<number>, baseAt: (x: number, y: number) => number, terrainChannels: { rivers?: { pts: ArrayLike<number>; offs: ArrayLike<number> }; qth?: number }) {
        const N = W * H;
        const wrapX = (x: number) => ((x % W) + W) % W;
        let kit: ReturnType<typeof buildKit> | undefined; // 首次放大出图时才建（约百万次地表采样），之后整张世界复用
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
            apply(gx: number, gy: number, eR: number, eB: number) { return applyKit(kit!, gx, gy, eR, eB); }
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
        function applyKit({ cnt, ids, Sf }: NonNullable<ReturnType<typeof buildKit>>, gx: number, gy: number, eR: number, eB: number) {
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
