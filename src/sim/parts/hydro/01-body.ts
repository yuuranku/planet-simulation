  // 相邻格共用平滑的排水倾向，减弱缓坡上八方向网格造成的平行直沟。
  function floodplainDrift(W: number, H: number, seed: number) {
    const step = Math.max(5, Math.min(16, W / 110));
    const cols = Math.max(2, Math.round(W / step)), rows = Math.ceil(H / step) + 1;
    const ax = new Float32Array(cols * rows), ay = new Float32Array(ax.length);
    const random = G.Noise.mulberry32(seed + 7193);
    for (let i = 0; i < ax.length; i++) {
      const angle = random() * 2 * Math.PI;
      ax[i] = Math.cos(angle);
      ay[i] = Math.sin(angle);
    }
    const direction = [0, 0];
    return (i: number) => {
      const y = Math.floor(i / W), gx = (i - y * W) * cols / W, gy = y / step;
      const col = Math.floor(gx), row = Math.floor(gy), tx = gx - col, ty = gy - row;
      const a = row * cols + col, b = row * cols + (col + 1) % cols;
      const blend = (field: any) => (1 - ty) * (field[a] + tx * (field[b] - field[a])) +
        ty * (field[a + cols] + tx * (field[b + cols] - field[a + cols]));
      direction[0] = blend(ax);
      direction[1] = blend(ay);
      return direction;
    };
  }

  // 按河长决定弯距，缓慢改变相位和振幅，编辑器与水系使用相同的河曲。
  function bendPhase(seed: number, x: number, y: number) {
    const phase = Math.sin((seed & 65535) * 0.021 + x * 0.17 + y * 0.29);
    return phase * 4.7;
  }
  function riverBend(distance: number, phase: number) {
    const wave = distance * 0.87 + phase + 0.82 * Math.sin(distance * 0.24 + phase);
    return Math.sin(wave) * (0.8 + 0.2 * Math.sin(distance * 0.31 - phase));
  }
  // Limit each normal displacement to the upstream and downstream cross sections.
  // Consecutive samples then advance along the original channel even inside a tight bend.
  function constrainRiverBends(points: any, guide: any, offsets: any, stride: number, width: number) {
    const n = guide.length / 2, weight = new Float32Array(n).fill(1);
    for (let r = 1; r < offsets.length; r++) {
      const start = offsets[r - 1], end = offsets[r];
      for (let i = start + 1; i + 1 < end; i++) {
        const k = 2 * i, p = stride * i, dx = points[p] - guide[k], dy = points[p + 1] - guide[k + 1];
        for (const side of [-2, 2]) {
          const x = guide[k + side] - guide[k], y = guide[k + side + 1] - guide[k + 1];
          const dot = dx * x + dy * y;
          if (dot > 0) weight[i] = Math.min(weight[i], 0.35 * (x * x + y * y) / dot);
        }
      }
    }
    const target = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      target[i * 2] = points[i * stride] - guide[i * 2];
      target[i * 2 + 1] = points[i * stride + 1] - guide[i * 2 + 1];
    }
    // Refine only the offending turns. The last pass uses the original guide for any
    // reaches still in conflict. Shared endpoints and the order of discharge samples stay fixed.
    for (let pass = 0; pass < 5; pass++) {
      for (let i = 0; i < n; i++) {
        points[i * stride] = guide[i * 2] + target[i * 2] * weight[i];
        points[i * stride + 1] = guide[i * 2 + 1] + target[i * 2 + 1] * weight[i];
      }
      if (pass === 4) break;
      const hits = new Map<any, any>();
      const mark = (reach: any, i: any) => {
        if (!hits.has(reach)) hits.set(reach, new Set());
        hits.get(reach).add(i);
      };
      riverConflicts(points, offsets, stride, width, mark, guide);
      if (!hits.size) break;
      for (const [r, segments] of hits) {
        const a = offsets[r], b = offsets[r + 1];
        if (pass >= 2) {
          weight.fill(0, a, b);
          continue;
        }
        for (const j of segments) {
          for (let k = Math.max(a, j - 6); k < Math.min(b, j + 6); k++) {
            const distance = Math.min(Math.abs(k - j), Math.abs(k - j + 1));
            weight[k] = Math.min(weight[k], (pass ? 0 : 0.12) + 0.18 * distance);
          }
        }
      }
    }
  }

  // Intersections on the wrapped world; shared confluences may meet at segment endpoints.
  function riverConflicts(points: any, offsets: any, stride: number, width: number, mark: any, guide?: any) {
    const cellSize = guide ? 3 : Math.max(3, width / Math.max(12, Math.sqrt(offsets.at(-1)) * 2));
    const cols = Math.max(1, Math.round(width / cellSize)), bin = width / cols, cells = new Map<any, any>();
    const stamps = new Int32Array(offsets.at(-1));
    for (let r = 0; r + 1 < offsets.length; r++) {
      const a = offsets[r], b = offsets[r + 1];
      let previous = -1;
      for (let i = a + 1; i < b; i++) {
        const p = i * stride, ax = points[p - stride], ay = points[p - stride + 1];
        const bx = points[p], by = points[p + 1], ux = bx - ax, uy = by - ay;
        if (Math.abs(ux) + Math.abs(uy) < 1e-8) continue;
        // A very sharp reversal can make a visible hook without a mathematical intersection.
        if (i + 1 < b) {
          const vx = points[p + stride] - bx, vy = points[p + stride + 1] - by;
          const dot = ux * vx + uy * vy;
          if (!guide && dot < 0 && Math.abs(ux * vy - uy * vx) < 1e-8) mark(r, i);
          if (guide && dot < -0.28 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) {
            const k = 2 * i, gx = guide[k] - guide[k - 2], gy = guide[k + 1] - guide[k - 1];
            const hx = guide[k + 2] - guide[k], hy = guide[k + 3] - guide[k + 1];
            if (gx * hx + gy * hy >= 0) mark(r, i);
          }
        }
        const seg = { i, r, ax, ay, bx, by };
        for (let y = Math.floor(Math.min(ay, by) / bin); y <= Math.floor(Math.max(ay, by) / bin); y++) {
          for (let x = Math.floor(Math.min(ax, bx) / bin); x <= Math.floor(Math.max(ax, bx) / bin); x++) {
            const key = y * cols + (x % cols + cols) % cols;
            let bucket = cells.get(key);
            if (!bucket) cells.set(key, bucket = []);
            for (const s of bucket) {
              if (stamps[s.i] === i || (s.r === r && s.i === previous)) continue;
              stamps[s.i] = i;
              const shift = Math.round((ax + bx - s.ax - s.bx) / (2 * width)) * width;
              const cx = s.ax + shift, cy = s.ay, vx = s.bx - s.ax, vy = s.by - s.ay;
              const dx = cx - ax, dy = cy - ay, det = ux * vy - uy * vx;
              let conflict = false;
              if (Math.abs(det) > 1e-9) {
                const t = (dx * vy - dy * vx) / det, u = (dx * uy - dy * ux) / det;
                const inside = t > 1e-6 && t < 1 - 1e-6 || u > 1e-6 && u < 1 - 1e-6;
                conflict = t >= -1e-7 && t <= 1 + 1e-7 && u >= -1e-7 && u <= 1 + 1e-7 && (inside || r === s.r);
              } else if (Math.abs(dx * uy - dy * ux) <= 1e-8) {
                const d = ux * ux + uy * uy, t = (dx * ux + dy * uy) / d, v = t + (ux * vx + uy * vy) / d;
                conflict = Math.min(1, Math.max(t, v)) - Math.max(0, Math.min(t, v)) > 1e-6;
              }
              if (conflict) { mark(r, i); mark(s.r, s.i); }
            }
            bucket.push(seg);
          }
        }
        previous = i;
      }
    }
  }
  function simpleRiverGuide(knots: any, width: number) {
    let simple = true;
    riverConflicts(knots, [0, knots.length / 2], 2, width, () => { simple = false; });
    return simple;
  }
  // Surface relief follows geological channels. Split only at authored stretches, so
  // an existing receiving river keeps its own valley immediately below a confluence.
  function riverTerrain(hydro: any) {
    if (hydro.terrainChannels) return hydro.terrainChannels;
    const rivers = hydro.riversView || hydro.rivers, drawn = hydro.drawnChannels;
    if (!drawn?.size) return { rivers, qth: hydro.qth };
    const pts: number[] = [], offs = [0], cells = rivers.cells;
    for (let r = 0; r + 1 < rivers.offs.length; r++) {
      let start = -1;
      const end = rivers.offs[r + 1];
      for (let i = rivers.offs[r]; i <= end; i++) {
        if (i < end && !drawn.has(cells[i])) {
          if (start < 0) start = i;
        } else if (start >= 0) {
          if (i - start >= 2) {
            for (let p = start * 7; p < i * 7; p++) pts.push(rivers.pts[p]);
            offs.push(pts.length / 7);
          }
          start = -1;
        }
      }
    }
    return { rivers: { pts: Float32Array.from(pts), offs: Int32Array.from(offs) }, qth: hydro.qth };
  }
    function HeapHyd(this: any, cap: number): any { this.k = new Int32Array(cap); this.v = new Float64Array(cap); this.n = 0; }
    HeapHyd.prototype.push = function (this: any, key: number, val: number) {
        if (this.n >= this.k.length) {
            const k = new Int32Array(this.k.length * 2);
            k.set(this.k);
            this.k = k;
            const v = new Float64Array(this.v.length * 2);
            v.set(this.v);
            this.v = v;
        }
        let i = this.n++;
        const k = this.k, v = this.v;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (v[p] <= val)
                break;
            k[i] = k[p];
            v[i] = v[p];
            i = p;
        }
        k[i] = key;
        v[i] = val;
    };
    HeapHyd.prototype.pop = function (this: any) {
        const k = this.k, v = this.v, top = k[0], lk = k[--this.n], lv = v[this.n];
        let i = 0;
        for (;;) {
            let c = 2 * i + 1;
            if (c >= this.n)
                break;
            if (c + 1 < this.n && v[c + 1] < v[c])
                c++;
            if (v[c] >= lv)
                break;
            k[i] = k[c];
            v[i] = v[c];
            i = c;
        }
        k[i] = lk;
        v[i] = lv;
        return top;
    };
    const LAKE_WARP = 0.75; // 显示湖岸的域扭曲幅度（格）
    const bindLakeGeometry = (lakeRel: any) => G.Noise.setCoastWarp(lakeRel, LAKE_WARP, 0.4);
    const DXHyd = [1, 1, 0, -1, -1, -1, 0, 1], DYHyd = [0, 1, 1, 1, 0, -1, -1, -1], DLHyd = [1, 1.4142, 1, 1.4142, 1, 1.4142, 1, 1.4142], DC = [10, 14, 10, 14, 10, 14, 10, 14];
    const neighborsOf = (W: number, H: number) => (i: number, k: number) => {
        const y = (i / W) | 0, yy = y + DYHyd[k];
        if (yy < 0 || yy >= H)
            return -1;
        let xx = i - y * W + DXHyd[k];
        if (xx < 0)
            xx += W;
        else if (xx >= W)
            xx -= W;
        return yy * W + xx;
    };
    function touchesLand(i: number, nb: any, ocean: any) {
        for (let k = 0; k < 8; k++) {
            const j = nb(i, k);
            if (j >= 0 && !ocean[j])
                return true;
        }
        return false;
    }
    const trapMapHyd: WeakMap<object, Set<() => void>> = ((G as any).__atlasWasmTraps ||= new WeakMap());
    function registerWasmTrapHyd(ex: object | null | undefined, fb: () => void) {
        if (!ex || typeof ex !== 'object') return;
        let set = trapMapHyd.get(ex);
        if (!set) trapMapHyd.set(ex, set = new Set());
        set.add(fb);
    }
    function poisonWasmHyd(ex: object | null | undefined, fb: () => void) {
        const set = ex && trapMapHyd.get(ex);
        if (set) {
            trapMapHyd.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    }
    const FloodBuffer = { elevation: 0, ocean: 1, outlets: 2, filled: 3, from: 4, order: 5, levels: 6, mask: 7 };
    let floodKernel: any;
    let floodIsJs = false;
    function bindPriorityFlood(instance: any) {
        const exfloodKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exfloodKernel || !exfloodKernel.memory || ['flood_buffer','flood_prepare','flood_run','flood_run_masked'].some(n => typeof exfloodKernel[n] !== 'function')) { bindPriorityFloodFallback(); return; }
        floodKernel = exfloodKernel;
        floodIsJs = false;
        registerWasmTrapHyd(exfloodKernel, () => { if (floodKernel === exfloodKernel) bindPriorityFloodFallback(); });
    }
    function maxHeight(a: number, b: number) {
        if (a > b) return a;
        if (a < b) return b;
        if (a === b) return a === 0 && b === 0 ? 0 : a; // 与 Rust f32 位与一致：+0 与 -0 得 +0
        return NaN;
    }
    // JS 兜底内核：与 Rust priority_flood.rs 同接口同布局，供 WASM 加载失败时降级。
    // 堆的平局规则与 Rust 逐字对齐（等值不交换），保证 from/popOrder 归属一致。
    function makeJsFloodKernel() {
        const memory = { buffer: new ArrayBuffer(0) };
        let W = 0, cells = 0, offsets: any = {}, views: any = {};
        function prepare(w: number, h: number, track: any) {
            if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0)
                return 0;
            W = w; cells = w * h;
            const sizes = [cells * 4, cells, cells * 4, cells * 4, track ? cells * 4 : 0, track ? cells * 4 : 0, cells * 4, cells];
            let total = 0;
            offsets = {};
            for (let s = 0; s < sizes.length; s++) {
                total = Math.ceil(total / 4) * 4; // 槽位按 4 字节对齐，避免 32 位位运算溢出
                offsets[s] = total;
                total += sizes[s];
            }
            memory.buffer = new ArrayBuffer(total);
            const b = memory.buffer;
            views = {
                elevation: new Float32Array(b, offsets[0], cells),
                ocean: new Uint8Array(b, offsets[1], cells),
                outlets: new Float32Array(b, offsets[2], cells),
                filled: new Float32Array(b, offsets[3], cells),
                from: track ? new Int32Array(b, offsets[4], cells) : null,
                order: track ? new Int32Array(b, offsets[5], cells) : null,
                levels: new Float32Array(b, offsets[6], cells),
                mask: new Uint8Array(b, offsets[7], cells),
                visited: new Uint8Array(cells),
            };
            views.outlets.fill(NaN);
            views.filled.fill(0);
            views.mask.fill(0);
            if (views.from) views.from.fill(-1);
            return 1;
        }
        function runGrid(drawnShore: boolean, masked: boolean) {
            const { elevation: elev, ocean: oc, outlets: outs, filled: fl, from: fr, order: ord, levels, mask, visited } = views;
            visited.fill(0);
            fl.fill(0);
            if (fr) fr.fill(-1);
            const isPole = (i: number) => i < W || i >= cells - W;
            const neighbors = (i: number) => {
                const x = i % W;
                const west = x === 0 ? i + W - 1 : i - 1;
                const east = x + 1 === W ? i - x : i + 1;
                const c = [east, -1, -1, -1, west, -1, -1, -1];
                if (i < cells - W) { c[1] = east + W; c[2] = i + W; c[3] = west + W; }
                if (i >= W) { c[5] = west - W; c[6] = i - W; c[7] = east - W; }
                return c;
            };
            // 兜底与 Rust 的分工差异：极行对角格的高程在 JS 侧按“不存在”（-Infinity）处理，
            // 不会像直译 Rust 那样越界读网格外索引；其余判定逐字对齐。
            const elevAt = (j: number) => j < 0 ? -Infinity : elev[j];
            const heap = new (HeapHyd as any)(Math.min(cells, 1 << 18) || 16);
            for (let index = 0; index < cells; index++) {
                let level: number;
                if (masked) {
                    if (!mask[index] && !isPole(index)) continue;
                    level = mask[index] ? levels[index] : elev[index];
                } else {
                    const outlet = outs[index];
                    if (Number.isNaN(outlet) && !isPole(index)) continue;
                    level = Number.isNaN(outlet) ? elev[index] : outlet;
                }
                fl[index] = level;
                visited[index] = 1;
                const nb = neighbors(index);
                if (!oc[index] || nb.some(next => next >= 0 && !oc[next]))
                    heap.push(index, level);
            }
            let count = 0;
            while (heap.n > 0) {
                const index = heap.pop();
                if (ord) ord[count++] = index;
                const level = fl[index];
                const nb = neighbors(index);
                const elevation = elev[index];
                for (let direction = 0; direction < 8; direction++) {
                    const next = nb[direction];
                    if (next < 0 || visited[next]) continue;
                    const nextElevation = elev[next];
                    if (drawnShore && direction % 2 === 1 && elevation <= 0 && nextElevation <= 0
                        && (!oc[index] || !oc[next])
                        && elevAt(nb[direction - 1]) > 0 && elevAt(nb[(direction + 1) % 8]) > 0)
                        continue;
                    const nextLevel = maxHeight(nextElevation, level);
                    visited[next] = 1;
                    fl[next] = nextLevel;
                    if (fr) fr[next] = index;
                    heap.push(next, nextLevel);
                }
            }
            return count;
        }
        return {
            memory,
            flood_prepare: prepare,
            flood_buffer: (slot: number) => offsets[slot] ?? 0,
            flood_run: (drawnShore: unknown) => runGrid(Boolean(drawnShore), false),
            flood_run_masked: (drawnShore: unknown) => runGrid(Boolean(drawnShore), true),
        };
    }
    function bindPriorityFloodFallback() {
        floodKernel = makeJsFloodKernel();
        floodIsJs = true;
    }
    function fillFloodInputs(kernel: any, elevation: any, ocean: any, filled: any) {
        const cells = elevation.length;
        let buffer = kernel.memory.buffer;
        new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.elevation) >>> 0, cells).set(elevation);
        new Uint8Array(buffer, kernel.flood_buffer(FloodBuffer.ocean) >>> 0, cells).set(ocean);
        new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.filled) >>> 0, cells).set(filled);
        return cells;
    }
    function readFloodOutputs(kernel: any, filled: any, from: any, popOrder: any, count: number) {
        const cells = filled.length;
        const buffer = kernel.memory.buffer;
        filled.set(new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.filled) >>> 0, cells));
        if (from && popOrder) {
            from.set(new Int32Array(buffer, kernel.flood_buffer(FloodBuffer.from) >>> 0, cells));
            popOrder.set(new Int32Array(buffer, kernel.flood_buffer(FloodBuffer.order) >>> 0, count));
        }
    }
    // The worker reuses the Wasm workspace for lake levels and drainage passes.
    function floodToOutlets(elevation: any, W: number, H: number, ocean: any, filled: any, outlet: (i: number) => number, from: any, popOrder: any, drawnShore = false) {
        if (!floodKernel)
            bindPriorityFloodFallback();
        const track = Boolean(from && popOrder);
        if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !elevation || elevation.length !== W * H
            || !ocean || ocean.length !== W * H || !filled || filled.length !== W * H
            || (track && (from.length !== W * H || popOrder.length < W * H)))
            throw new Error('水文网格尺寸无效');
        const cells = elevation.length;
        // 先在 WASM try 块之外采样外部回调，避免回调业务异常误卸载 WASM 内核或期间 memory.buffer 失效。
        const outletValues = new Float32Array(cells);
        for (let i = 0; i < cells; i++)
            outletValues[i] = outlet(i);
        const kernel = floodKernel;
        let prepFailed = false;
        try {
            const { flood_prepare, flood_buffer, flood_run } = kernel;
            if (!flood_prepare(W, H, Number(track))) {
                prepFailed = true;
                throw new Error('水文网格尺寸无效');
            }
            fillFloodInputs(kernel, elevation, ocean, filled);
            new Float32Array(kernel.memory.buffer, (flood_buffer(FloodBuffer.outlets) >>> 0), cells).set(outletValues);
            const count = flood_run(Number(drawnShore));
            readFloodOutputs(kernel, filled, from, popOrder, count);
            return count;
        } catch (e) {
            if (prepFailed || floodIsJs) throw e;
            // panic="abort" 下 WASM trap 毒化同实例，联动熔断后用 JS 内核重试一次。
            poisonWasmHyd(kernel, () => { if (floodKernel === kernel) bindPriorityFloodFallback(); });
            return floodToOutlets(elevation, W, H, ocean, filled, (i: number) => outletValues[i], from, popOrder, drawnShore);
        }
    }
    // 掩码版：出口判定（哪些格是出口、出口高程多少）仍由调用方按业务规则算，
    // 但整表只拷贝两次进内核，种子筛选与堆入在 Rust（或 JS 兜底）里完成。
    function floodToOutletsMasked(elevation: any, W: number, H: number, ocean: any, filled: any, levels: any, mask: any, from: any, popOrder: any, drawnShore = false) {
        if (!floodKernel)
            bindPriorityFloodFallback();
        const track = Boolean(from && popOrder);
        if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !elevation || elevation.length !== W * H
            || !ocean || ocean.length !== W * H || !filled || filled.length !== W * H
            || !levels || levels.length !== W * H || !mask || mask.length !== W * H
            || (track && (from.length !== W * H || popOrder.length < W * H)))
            throw new Error('水文网格尺寸无效');
        const kernel = floodKernel;
        if (typeof kernel.flood_run_masked !== 'function') {
            const outlets = new Float32Array(elevation.length);
            for (let i = 0; i < outlets.length; i++)
                outlets[i] = mask[i] ? levels[i] : NaN;
            return floodToOutlets(elevation, W, H, ocean, filled, (i: number) => outlets[i], from, popOrder, drawnShore);
        }
        let prepFailed = false;
        try {
            const { flood_prepare, flood_buffer, flood_run_masked } = kernel;
            if (!flood_prepare(W, H, Number(track))) {
                prepFailed = true;
                throw new Error('水文网格尺寸无效');
            }
            const cells = fillFloodInputs(kernel, elevation, ocean, filled);
            const buffer = kernel.memory.buffer;
            new Float32Array(buffer, (flood_buffer(FloodBuffer.levels) >>> 0), cells).set(levels);
            new Uint8Array(buffer, (flood_buffer(FloodBuffer.mask) >>> 0), cells).set(mask);
            const count = flood_run_masked(Number(drawnShore));
            readFloodOutputs(kernel, filled, from, popOrder, count);
            return count;
        } catch (e) {
            if (prepFailed || floodIsJs) throw e;
            poisonWasmHyd(kernel, () => { if (floodKernel === kernel) bindPriorityFloodFallback(); });
            return floodToOutletsMasked(elevation, W, H, ocean, filled, levels, mask, from, popOrder, drawnShore);
        }
    }
    let runoffKernel: any;
    function bindRunoff(instance: any) {
        const exrunoffKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exrunoffKernel || !exrunoffKernel.memory || ['accum_buffer','accum_prepare','accum_run'].some(n => typeof exrunoffKernel[n] !== 'function')) { bindRunoffFallback(); return; }
        runoffKernel = exrunoffKernel;
        registerWasmTrapHyd(exrunoffKernel, () => { if (runoffKernel === exrunoffKernel) bindRunoffFallback(); });
    }
    function bindRunoffFallback() {
        runoffKernel = null; // JS 兜底即下方 accumulateRunoffJs 原实现
    }
    function accumulateRunoffJs(down: any, ocean: any, cutMask: any, q: any, qs: any) {
        const N = q.length;
        const indeg = new Int32Array(N);
        for (let i = 0; i < N; i++) {
            const d = down[i];
            if (d >= 0 && d < N)
                indeg[d]++;
        }
        const order = new Int32Array(N);
        let oh = 0, ot = 0;
        for (let i = 0; i < N; i++)
            if (!ocean[i] && indeg[i] === 0)
                order[ot++] = i;
        while (oh < ot) {
            const i = order[oh++], d = down[i];
            if (d >= 0 && d < N && !ocean[d] && --indeg[d] === 0)
                order[ot++] = d;
        }
        const nOrd = ot; // 上游 → 下游
        for (let k = 0; k < nOrd; k++) {
            const i = order[k], d = down[i];
            if (cutMask[i]) {
                q[i] = 0;
                continue;
            }
            if (d >= 0 && d < N)
                q[d] += q[i];
        }
        for (const season of qs)
            for (let k = 0; k < nOrd; k++) {
                const i = order[k], d = down[i];
                if (cutMask[i]) {
                    season[i] = 0;
                    continue;
                }
                if (d >= 0 && d < N)
                    season[d] += season[i];
            }
        const basin = new Int32Array(N).fill(-1);
        for (let k = nOrd - 1; k >= 0; k--) {
            const i = order[k], d = down[i];
            basin[i] = d >= 0 && d < N && !ocean[d] ? (basin[d] >= 0 ? basin[d] : d) : i;
        }
        return { order: order.slice(0, nOrd), nOrd, basin };
    }
    // 拓扑序 + 径流累积 + 流域编号：down/ocean/cutMask 为输入，q/qs 原地累加。
    function accumulateRunoff(down: ArrayLike<number>, ocean: ArrayLike<number>, cutMask: ArrayLike<number>, q: Float32Array, qs: Float32Array[]) {
        if (!runoffKernel || typeof runoffKernel.accum_prepare !== 'function' || !q || !Array.isArray(qs))
            return accumulateRunoffJs(down, ocean, cutMask, q, qs);
        const N = q.length;
        if (!down || !ocean || !cutMask || down.length !== N || ocean.length !== N || cutMask.length !== N || qs.some(s => !s || s.length !== N))
            return accumulateRunoffJs(down, ocean, cutMask, q, qs);
        const kernel = runoffKernel;
        const qBackup = q.slice(), qsBackup = qs.map((season: Float32Array) => season.slice());
        try {
            const { memory, accum_prepare, accum_buffer, accum_run } = kernel;
            if (!accum_prepare(N, qs.length))
                return accumulateRunoffJs(down, ocean, cutMask, q, qs);
            let buffer = memory.buffer;
            new Int32Array(buffer, accum_buffer(0) >>> 0, N).set(down);
            new Uint8Array(buffer, accum_buffer(1) >>> 0, N).set(ocean);
            new Uint8Array(buffer, accum_buffer(2) >>> 0, N).set(cutMask);
            new Float32Array(buffer, accum_buffer(4) >>> 0, N).set(q);
            const qsBase = accum_buffer(5) >>> 0;
            qs.forEach((season: Float32Array, s: number) => new Float32Array(buffer, qsBase + s * N * 4, N).set(season));
            const nOrd = accum_run(qs.length);
            buffer = memory.buffer;
            const qOut = new Float32Array(buffer, accum_buffer(4) >>> 0, N).slice();
            const qsOutBase = accum_buffer(5) >>> 0;
            const qsOut = qs.map((_: Float32Array, s: number) => new Float32Array(buffer, qsOutBase + s * N * 4, N).slice());
            const order = new Int32Array(buffer, accum_buffer(3) >>> 0, nOrd).slice();
            const basin = new Int32Array(buffer, accum_buffer(6) >>> 0, N).slice();
            q.set(qOut);
            qs.forEach((season: Float32Array, s: number) => season.set(qsOut[s]));
            return { order, nOrd, basin };
        } catch (e) {
            // 还原原数组再走 JS 兜底，避免半写回造成二次累加，并联动熔断同实例。
            q.set(qBackup);
            qs.forEach((season: Float32Array, s: number) => season.set(qsBackup[s]));
            poisonWasmHyd(kernel, () => { if (runoffKernel === kernel) bindRunoffFallback(); });
            return accumulateRunoffJs(down, ocean, cutMask, q, qs);
        }
    }
    // The signed drawing stores underwater samples as depths. The lowest connected
    // escape saddle on the surrounding dry terrain supplies their absolute datum.
    function authoredLakeSpills(e: any, W: number, H: number, lakes: any) {
        const ocean = new Uint8Array(e.length), filled = new Float32Array(e.length);
        for (let i = 0; i < e.length; i++)
            ocean[i] = e[i] <= 0 && !lakes[i] ? 1 : 0;
        floodToOutletsMasked(e, W, H, ocean, filled, e, ocean, null, null, true);
        return filled;
    }
    const sourceSpills = new WeakMap<any, any>();
    // Distinguish an intact lake, a moved spillway above an intact bed, and a
    // deliberately altered bed. Only the first two inherit the original water body.
    function unchangedLakeBasins(source: any, elevation: any, neighbor: (i: number, k: number) => number) {
        const flags = new Uint8Array(elevation.length);
        const { lake, before } = source;
        for (let start = 0; start < lake.length; start++) {
            if (flags[start] || !lake[start] || before[start] <= 0)
                continue;
            const cells = [start];
            flags[start] = 1;
            let bedIntact = true, shoreIntact = true;
            for (let pos = 0; pos < cells.length; pos++) {
                const i = cells[pos];
                if (elevation[i] !== before[i])
                    bedIntact = false;
                for (let k = 0; k < 8; k += 2) {
                    const j = neighbor(i, k);
                    if (j < 0)
                        continue;
                    if (lake[j] && before[j] > 0) {
                        if (!flags[j]) {
                            flags[j] = 1;
                            cells.push(j);
                        }
                    }
                    else if (lake[j] && before[j] <= 0)
                        bedIntact = false;
                    else if (elevation[j] !== before[j])
                        shoreIntact = false;
                }
            }
            if (bedIntact)
                for (const i of cells)
                    flags[i] = shoreIntact ? 2 : 3;
        }
        return flags;
    }
    function editedLakeConstraints(e: any, W: number, H: number, marked: any, spill: any, source: any, lake: any, surface: any, kept: any, outline: any, authoredPresent = false) {
        // Connectivity supplies the drawn shoreline. The spill elevation sets only its water level.
        for (let i = 0; i < e.length; i++)
            if (marked[i] && e[i] <= 0) {
                lake[i] = 1;
                surface[i] = Math.max(.5, spill[i]);
            }
        const nb = neighborsOf(W, H);
        if (source && !kept)
            kept = unchangedLakeBasins(source, e, nb);
        if (kept && outline)
            for (let i = 0; i < e.length; i++)
                if (!marked[i])
                    kept[i] = 0;
        let prior: any = source && sourceSpills.get(source.before), bedShift: any;
        if (kept)
            for (let i = 0; i < e.length; i++)
                if (kept[i] >= 2) {
                    let level = source.surface[i];
                    if (kept[i] === 3) {
                        if (!prior) {
                            prior = authoredLakeSpills(source.before, W, H, source.lake);
                            sourceSpills.set(source.before, prior);
                        }
                        level = Math.max(.5, level + (spill[i] - prior[i]));
                    }
                    lake[i] = 1;
                    surface[i] = level;
                    const shift = (source.bedShift?.get(i) || 0) + surface[i] - source.surface[i];
                    if (shift) {
                        (bedShift || (bedShift = new Map())).set(i, shift);
                    }
                }
        if (outline || authoredPresent)
            projectMountainLakes(e, W, H, marked, spill, lake, surface, !!outline);
        return { kept, bedShift };
    }
    function projectMountainLakes(e: any, W: number, H: number, marked: any, spill: any, lake: any, surface: any, diagonal = true) {
        const nb = neighborsOf(W, H);
        // In an absolute-height lakebed the original shoreline bounds the water
        // level. Every wet cell of a connected lake shares the same surface.
        for (let start = 0; start < e.length; start++)
            if (marked[start] && e[start] > 0 && !lake[start]) {
                const cells = [start];
                lake[start] = 1;
                let bed = e[start], bank = Infinity;
                for (let n = 0; n < cells.length; n++) {
                    const i = cells[n];
                    bed = Math.max(bed, e[i]);
                    for (let k = 0; k < 8; k += diagonal ? 1 : 2) {
                        const j = nb(i, k);
                        if (j < 0)
                            continue;
                        if (!marked[j])
                            bank = Math.min(bank, e[j]);
                        else if (!(k & 1) && !lake[j] && e[j] > 0) {
                            lake[j] = 1;
                            cells.push(j);
                        }
                    }
                }
                const level = Math.max(bed + .01, Math.min(spill?.[start] ?? bank, bank));
                for (const i of cells)
                    surface[i] = Number.isFinite(level) ? level : bed + .01;
            }
    }
    function mountainLakeSurface(e: any, W: number, H: number, marked: any) {
        if (!marked?.some((v: any, i: number) => v && e[i] > 0))
            return;
        const surface = e.slice();
        projectMountainLakes(e, W, H, marked, null, new Uint8Array(e.length), surface);
        return surface;
    }
    function lakeGeometry(_W: number, _H: number, eD: any, dispElev: any, lake: any, lakeLevel: any, ocean: any, marked: any, bedShift: any, nb: any) {
        const N = eD.length;
        const lakeRel = new Float32Array(N).fill(300), lakeLv = new Float32Array(N);
        const dist = new Uint8Array(N).fill(255), qq = new Int32Array(N);
        let qt = 0;
        for (let i = 0; i < N; i++)
            if (lake[i]) {
                dist[i] = 0;
                lakeLv[i] = Math.max(0.5, lakeLevel[i]);
                qq[qt++] = i;
            }
        for (let h = 0; h < qt; h++) {
            const i = qq[h];
            if (dist[i] >= 6)
                continue;
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || dist[j] !== 255 || ocean[j])
                    continue;
                dist[j] = dist[i] + 1;
                lakeLv[j] = lakeLv[i];
                qq[qt++] = j;
            }
        }
        for (let i = 0; i < N; i++) {
            if (lake[i]) {
                const L = lakeLv[i];
                let s2 = 0, n = 0;
                for (let k = 0; k < 8; k++) {
                    const j = nb(i, k);
                    if (j < 0 || lake[j] || ocean[j])
                        continue;
                    s2 += Math.max(0.5, dispElev[j] - L);
                    n++;
                }
                const deep = marked?.[i] && eD[i] <= 0 ? -eD[i] : Math.max(0, L - (eD[i] + (bedShift?.get(i) || 0)));
                lakeRel[i] = -(n ? Math.max(Math.min(60, Math.max(2, s2 / n)), deep) : Math.max(120, deep));
            }
            else if (dist[i] !== 255 && !ocean[i])
                lakeRel[i] = dispElev[i] >= lakeLv[i] - 0.5 ? Math.max(0.5, dispElev[i] - lakeLv[i]) : 300; // 低于湖面的陆地（出湖河谷、崖下低地）不是湖岸
        }
        return { lakeRel, lakeLv, lakeNear: dist };
    }
    function authoredLakePreview(elev: any, W: number, H: number, marked: any, source: any, outline = false) {
        const N = elev.length, lake = new Uint8Array(N), surface = new Float32Array(N);
        const nb = neighborsOf(W, H), kept = source && unchangedLakeBasins(source, elev, nb);
        const needSpills = marked.some((v: any, i: number) => v && elev[i] <= 0) || kept?.includes(3);
        const spills = needSpills ? authoredLakeSpills(elev, W, H, marked) : null;
        const { bedShift } = editedLakeConstraints(elev, W, H, marked, spills, source, lake, surface, kept, outline);
        const display = Float32Array.from(elev), ocean = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            ocean[i] = +(elev[i] <= 0 && !marked[i]);
            if (lake[i])
                display[i] = surface[i];
            else if (source && !source.lake[i])
                display[i] = G.TerrainImport.editedDisplay(source.before[i], elev[i], source.surface[i], false, false);
        }
        const geometry = lakeGeometry(W, H, elev, display, lake, surface, ocean, marked, bedShift, nb);
        return { lake, surface, bedShift, ...geometry };
    }
    // ---------- 手绘河流（1.6.3） ----------
    // 笔迹坐标是全图比例（0–1）。按半格步长取样成 8 邻接的格链，东西方向走最短的一边（跨日界线）；笔迹自己绕回时剪掉回环
    // 曲线河（1.6.4）：j 是各节点在 p 里的点序号，返回的 seg 记下每一格属于第几段（两节点之间为一段）
    // 曲线河另记 at：每格里笔迹经过的精确点（格坐标），河道就照这些点画，不再走格心
    function riverCells(p: any, W: number, H: number, j?: any): any {
        const cells: number[] = [], seg: number[] = [], at: any[] = [], seen = new Map<any, any>();
        let cur = 0;
        const push = (x: number, y: number) => {
            const yy = Math.min(H - 1, Math.max(0, Math.floor(y))), xx = ((Math.floor(x) % W) + W) % W, c = yy * W + xx;
            const pt = [((x % W) + W) % W, Math.min(H - 1e-3, Math.max(0, y)), cur];
            if (cells[cells.length - 1] === c) {
                at[at.length - 1].push(pt);
                return;
            }
            const back = seen.get(c);
            if (back !== undefined) {
                for (let k = back + 1; k < cells.length; k++)
                    seen.delete(cells[k]);
                cells.length = seg.length = at.length = back + 1;
                at[back] = [at[back][0], pt];
                return;
            }
            seen.set(c, cells.length);
            cells.push(c);
            seg.push(cur);
            at.push([pt]);
        };
        const last = j ? j.length - 2 : 0;
        let px = p[0] * W, py = p[1] * H;
        push(px, py);
        for (let k = 2; k + 1 < p.length; k += 2) {
            if (j)
                while (cur < last && j[cur + 1] <= (k >> 1) - 1) {
                    cur++;
                    at.at(-1).at(-1)[2] = cur;
                }
            let dx = p[k] * W - px;
            dx -= Math.round(dx / W) * W;
            const dy = p[k + 1] * H - py, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2));
            for (let t = 1; t <= n; t++)
                push(px + dx * t / n, py + dy * t / n);
            px += dx;
            py += dy;
        }
        (cells as any).seg = seg;
        (cells as any).at = at;
        return cells;
    }
    const riverSourceKey = (channel: any) => channel ? channel.width + ':' + channel.start : null;
    function riverVertexKey(x: number, y: number, W: number) {
        x -= Math.floor(x / W) * W;
        return Math.fround(x) % W + ',' + Math.fround(y);
    }

    // A natural reach has one draft. A tributary keeps its receiver when a
    // saved edit contains multiple drafts of that same reach.
    function uniqueRiverEdits(list: any) {
        const latest = new Map<any, any>(), aliases = new Map<any, any>();
        for (const r of list)
            if (r.channel) latest.set(riverSourceKey(r.channel), r);
        for (const r of list) {
            const current = r.channel && latest.get(riverSourceKey(r.channel));
            if (current && current !== r) aliases.set(r.id, current.id);
        }
        if (!aliases.size) return list;
        const remaining = list.filter((r: any) => !aliases.has(r.id));
        const byId = new Map<any, any>(remaining.map((r: any) => [r.id, r]));
        const recipient = (r: any) => aliases.get(r?.outlet?.river) || r?.outlet?.river;
        return remaining.map((r: any) => {
            if (!aliases.has(r.outlet?.river)) return r;
            const seen = new Set([r.id]), target = recipient(r);
            for (let id = target; id; id = recipient(byId.get(id))) {
                if (seen.has(id)) return { ...r, outlet: { kind: 'river', cell: r.outlet.cell } };
                seen.add(id);
            }
            return { ...r, outlet: { ...r.outlet, river: target } };
        });
    }
    function riverCutCells(list: any, W: number, H: number) {
        const cut = new Set<number>();
        for (const r of list) {
            if (r.k !== 'cut') continue;
            const cells = riverCells(r.p, W, H);
            if (r.cutCells?.width === W) {
                for (let i = 0; i < r.cutCells.cells.length; i++)
                    cells.push(r.cutCells.cells[i]);
            }
            for (const c of cells) {
                const x = c % W, y = Math.floor(c / W), radius = Math.max(0, r.s | 0);
                const fullRow = radius * 2 + 1 >= W;
                for (let row = Math.max(0, y - radius); row <= Math.min(H - 1, y + radius); row++) {
                    if (fullRow) {
                        for (let col = 0; col < W; col++) cut.add(row * W + col);
                    } else {
                        for (let col = x - radius; col <= x + radius; col++)
                            cut.add(row * W + (((col % W) + W) % W));
                    }
                }
            }
        }
        return cut;
    }

    // 画河：沿笔迹逐格改写流向（先到海、湖为止）；会让水流绕回自己上游的那一步不改，保证水系无环。截断：笔迹两侧的格让河水渗入地下
    function applyRiverEdits(list: any, W: number, H: number, ocean: any, lake: any, down: any, _nb: unknown) {
        const N = W * H, paths: any[] = [], exact = new Map<any, any>(), mouths = new Set<any>(), rejected: any[] = [];
        list = uniqueRiverEdits(list);
        const cut = riverCutCells(list, W, H), replaced = new Set();
        for (const c of cut)
            if (ocean[c] || lake[c]) cut.delete(c);
        // Track the original course before modifying any of the drainage links.
        for (const { channel } of list) {
            if (!channel?.reshaped || channel.width !== W || !channel.cells) continue;
            const last = channel.cells.at(-1), oldCells = new Set(channel.cells.slice(0, -1));
            let c = channel.start;
            for (let n = 0; c >= 0 && c !== last && n < 8 * channel.cells.length + 32; n++, c = down[c])
                oldCells.add(c);
            for (const cell of c === last ? oldCells : channel.cells.slice(0, -1)) replaced.add(cell);
        }
        // Install the recipient channel before its tributaries, also after draft reordering.
        const byId = new Map<any, any>(list.map((r: any) => [r.id, r])), ordered: any[] = [], visited = new Set<any>();
        function visit(r: any) {
            if (visited.has(r.id)) return;
            visited.add(r.id);
            const recipient = byId.get(r.outlet?.river);
            if (recipient) visit(recipient);
            ordered.push(r);
        }
        list.forEach(visit);
        const junctions = new Map<any, any>();
        for (const r of ordered) {
            if (r.k === 'cut') continue;
            const segmented = Array.isArray(r.w) && Array.isArray(r.j) && r.w.length === r.j.length - 1;
            const goal = r.outlet;
            const cell = goal ? Math.min(H - 1, Math.max(0, Math.floor(goal.cell[1] * H))) * W + ((Math.floor(goal.cell[0] * W) % W) + W) % W : -1;
            const valid = cell >= 0 && (goal.kind === 'sea' ? ocean[cell] : goal.kind === 'lake' ? lake[cell] : !ocean[cell] && !lake[cell]);
            // The visible river can meander outside its drainage cell. Route to the
            // selected physical channel while keeping the user’s exact visual junction.
            const source = r.channel, nativeStart = source && source.width === W ? source.start : -1;
            const drawn = nativeStart >= 0 && (source.reshaped || !source.cells) ? [(nativeStart % W + .5) / W, (Math.floor(nativeStart / W) + .5) / H, ...r.p] : r.p;
            const points = valid ? [...drawn, ...goal.cell] : drawn;
            if (source?.cells && !source.reshaped && source.width === W) {
                // A width-only change follows the existing drainage chain without redrawing or diverting it.
                const land = [], seg = [];
                let part = 0, c = source.start;
                const end = source.cells.at(-1), byCell = new Map();
                for (let i = 0; i < source.cells.length; i++) {
                    while (part < r.w.length - 1 && i >= r.j[part + 1]) part++;
                    byCell.set(source.cells[i], part);
                }
                part = 0;
                for (let n = 0; c >= 0 && n < Math.min(N, 8 * source.cells.length + 32) && !ocean[c] && !lake[c]; n++, c = down[c]) {
                    if (c === end && goal?.kind === 'river') break;
                    part = byCell.get(c) ?? part;
                    land.push(c); seg.push(part);
                    if (c === end) break;
                }
                if (c === end) paths.push({ id: r.id, cells: land, seg, w: r.w, s: r.s, native: r });
                else rejected.push(r.id);
                continue;
            }
            const shifted = drawn !== r.p;
            const cells = riverCells(points, W, H, segmented ? (shifted ? r.j.map((v: any, i: number) => i ? v + 1 : v) : r.j) : null);
            let a = 0;
            while (a < cells.length && (ocean[cells[a]] || lake[cells[a]]))
                a++;
            const path = [];
            let severed = false;
            for (let k = a; k < cells.length; k++) {
                const c = cells[k];
                path.push(c);
                severed = cut.has(c);
                if (severed || ocean[c] || lake[c]) break;
            }
            if (path.length < 2)
                continue;
            // Two wet cells can meet at a shoreline corner. The authored subpixel
            // endpoint can round into either one; keep the selected receiving cell.
            if (!severed && valid && goal.kind !== 'river' && path.at(-1) !== cell) {
                const firstWet = path.at(-1), lastLand = path.at(-2);
                const sameWater = goal.kind === 'sea' ? ocean[firstWet] : lake[firstWet];
                const dx = Math.abs(lastLand % W - cell % W), dy = Math.abs(Math.floor(lastLand/W)-Math.floor(cell/W));
                if (sameWater && Math.min(dx, W-dx) <= 1 && dy <= 1) {
                    path[path.length-1] = cell;
                    cells.at[a+path.length-1] = [[r.p.at(-2)*W,r.p.at(-1)*H]];
                }
            }
            const joined = !severed && valid && path.at(-1) === cell && goal.kind === 'river';
            const drainsFrom = (start: number) => {
                const downstream = new Set();
                for (let c = start; c >= 0 && !downstream.has(c); c = cut.has(c) ? -1 : down[c])
                    downstream.add(c);
                return downstream;
            };
            let tail = drainsFrom(path.at(-1)), receivingCell = joined ? cell : -1;
            let tip = [r.p.at(-2) * W, r.p.at(-1) * H];
            if (joined) {
                // An edited bend can meet its own downstream trunk earlier.
                // Join on first contact so the new line cannot feed back into itself.
                const entry = path.findIndex(c => tail.has(c));
                if (entry < path.length - 1) {
                    receivingCell = path[entry];
                    tip = cells.at[a + entry][0];
                    path.length = entry + 1;
                    tail = drainsFrom(receivingCell);
                }
            }
            if (!severed && goal && !joined && (!valid || path.at(-1) !== cell)) rejected.push(r.id);
            if (!severed && valid && goal.kind !== 'river' && path.at(-1) === cell) mouths.add(path.at(-2));
            if (segmented) {
                const tipCell = Math.min(H - 1, Math.max(0, Math.floor(tip[1]))) * W + ((Math.floor(tip[0]) % W) + W) % W;
                let bridge = false;
                for (let k = 0; k < path.length; k++) {
                    const c = path[k];
                    if (c === receivingCell) continue;
                    let segment = cells.at[a + k];
                    if (joined && c === tipCell) {
                        const nearest = segment.findIndex((p: any) => Math.hypot(p[0]-tip[0],p[1]-tip[1]) < 1e-5);
                        if (nearest >= 0) segment = segment.slice(0,nearest + 1);
                    }
                    exact.set(c, bridge ? [tip] : segment);
                    if (joined && c === tipCell) bridge = true;
                }
                if (joined) junctions.set(receivingCell, tip);
            }
            // 只走一次末端的排水链；向上游拼接时维护从下一格能到达的格集合。
            for (let k = path.length - 2; k >= 0; k--) {
              const i = path[k], next = path[k + 1];
              if (!tail.has(i)) {
                down[i] = next;
                tail.add(i);
              } else {
                // 原排水链先经过下一格、再到当前格。保留当前格的出口以免成环。
                for (let c = next; c !== i; c = down[c]) tail.delete(c);
              }
            }
            const land = [], seg = [];
            for (let k = 0; k < path.length; k++)
                if (!ocean[path[k]] && !lake[path[k]] && path[k] !== receivingCell) {
                    land.push(path[k]);
                    seg.push(cells.seg[a + k]);
                }
            paths.push({ id: r.id, cells: land, s: r.s, seg: segmented ? seg : null, w: segmented ? r.w : null });
        }
        for (const c of cut) down[c] = -1;
        for (const path of paths) {
            // Runoff can still start a separate downstream reach after a cut.
            const stop = path.cells.findIndex((c: any) => cut.has(c));
            if (stop >= 0) {
                path.cells.length = stop;
                if (path.seg) path.seg.length = stop;
            }
            for (const c of path.cells) replaced.delete(c);
        }
        for (const [cell, point] of junctions) {
            const authored = exact.get(cell);
            if (!authored) { exact.set(cell, [point]); continue; }
            let nearest = 0, distance = Infinity;
            for (let j = 0; j < authored.length; j++) {
                let dx = authored[j][0] - point[0]; dx -= Math.round(dx / W) * W;
                const d = dx * dx + (authored[j][1] - point[1]) ** 2;
                if (d < distance) { distance = d; nearest = j; }
            }
            exact.set(cell, [point, ...authored.slice(nearest + 1)]);
        }
        return { paths, cut: cut.size ? cut : null, replaced, exact, mouths, rejected };
    }
    // 汇流和点读共享气候场的周期储水与融雪计算。
    function runoffSeasons(Cl: { Ts: Float32Array[]; Ps: Float32Array[] }, i: number, elevation: number, seasonal?: Float64Array, snowRunoff?: Float64Array): number {
        return G.Climate.waterYear(Cl.Ts, Cl.Ps, i, elevation, seasonal, null, snowRunoff);
    }

