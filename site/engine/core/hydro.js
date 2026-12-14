/* 水文（参考用户生成器 world_atlas.physical.hydrology / core.river_courses 的做法重写）：
 * 1. 真实地形上 Priority-Flood 填洼（不加扰动）；填平后的平地用“到出水口的加权距离”作伪坡度（正交 10 / 对角 14），避免梳状平行流。
 * 2. Kahn 拓扑序累积径流（年 / 四季）。
 * 3. 河道筛选：流量阈值 + 谷地支撑（局部均值凹陷，向上游传播有限距离）+ 并行河道非极大抑制 + 剪短源头支流 + 沿流向闭合断口。
 * 4. 河段在汇流点切开，所有支流与干流共享同一个汇合顶点；河口为“地面=水面”在连续（双线性）地形上的精确交点。
 * 5. 平滑与蜿蜒两端收为零，且顶点不得落入水面。 */
(function (G) {
    'use strict';
  // 相邻格共用平滑的排水倾向，减弱缓坡上八方向网格造成的平行直沟。
  function floodplainDrift(W, H, seed) {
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
    return i => {
      const y = Math.floor(i / W), gx = (i - y * W) * cols / W, gy = y / step;
      const col = Math.floor(gx), row = Math.floor(gy), tx = gx - col, ty = gy - row;
      const a = row * cols + col, b = row * cols + (col + 1) % cols;
      const blend = field => (1 - ty) * (field[a] + tx * (field[b] - field[a])) +
        ty * (field[a + cols] + tx * (field[b + cols] - field[a + cols]));
      direction[0] = blend(ax);
      direction[1] = blend(ay);
      return direction;
    };
  }

  // 按河长决定弯距，缓慢改变相位和振幅，编辑器与水系使用相同的河曲。
  function bendPhase(seed, x, y) {
    const phase = Math.sin((seed & 65535) * 0.021 + x * 0.17 + y * 0.29);
    return phase * 4.7;
  }
  function riverBend(distance, phase) {
    const wave = distance * 0.87 + phase + 0.82 * Math.sin(distance * 0.24 + phase);
    return Math.sin(wave) * (0.8 + 0.2 * Math.sin(distance * 0.31 - phase));
  }
  // Limit each normal displacement to the upstream and downstream cross sections.
  // Consecutive samples then advance along the original channel even inside a tight bend.
  function constrainRiverBends(points, guide, offsets, stride, width) {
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
      const hits = new Map();
      const mark = (reach, i) => {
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
  function riverConflicts(points, offsets, stride, width, mark, guide) {
    const cellSize = guide ? 3 : Math.max(3, width / Math.max(12, Math.sqrt(offsets.at(-1)) * 2));
    const cols = Math.max(1, Math.round(width / cellSize)), bin = width / cols, cells = new Map();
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
  function simpleRiverGuide(knots, width) {
    let simple = true;
    riverConflicts(knots, [0, knots.length / 2], 2, width, () => { simple = false; });
    return simple;
  }
  // Surface relief follows geological channels. Split only at authored stretches, so
  // an existing receiving river keeps its own valley immediately below a confluence.
  function riverTerrain(hydro) {
    if (hydro.terrainChannels) return hydro.terrainChannels;
    const rivers = hydro.riversView || hydro.rivers, drawn = hydro.drawnChannels;
    if (!drawn?.size) return { rivers, qth: hydro.qth };
    const pts = [], offs = [0], cells = rivers.cells;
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
    function Heap(cap) { this.k = new Int32Array(cap); this.v = new Float64Array(cap); this.n = 0; }
    Heap.prototype.push = function (key, val) {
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
    Heap.prototype.pop = function () {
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
    const bindLakeGeometry = lakeRel => G.Noise.setCoastWarp(lakeRel, LAKE_WARP, 0.4);
    const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1], DL = [1, 1.4142, 1, 1.4142, 1, 1.4142, 1, 1.4142], DC = [10, 14, 10, 14, 10, 14, 10, 14];
    const neighborsOf = (W, H) => (i, k) => {
        const y = (i / W) | 0, yy = y + DY[k];
        if (yy < 0 || yy >= H)
            return -1;
        let xx = i - y * W + DX[k];
        if (xx < 0)
            xx += W;
        else if (xx >= W)
            xx -= W;
        return yy * W + xx;
    };
    function touchesLand(i, nb, ocean) {
        for (let k = 0; k < 8; k++) {
            const j = nb(i, k);
            if (j >= 0 && !ocean[j])
                return true;
        }
        return false;
    }
    const FloodBuffer = { elevation: 0, ocean: 1, outlets: 2, filled: 3, from: 4, order: 5, levels: 6, mask: 7 };
    let floodKernel;
    function bindPriorityFlood(instance) {
        floodKernel = instance.exports;
    }
    function maxHeight(a, b) {
        if (a > b) return a;
        if (a < b) return b;
        if (a === b) return a === 0 && b === 0 ? 0 : a; // 与 Rust f32 位与一致：+0 与 -0 得 +0
        return NaN;
    }
    // JS 兜底内核：与 Rust priority_flood.rs 同接口同布局，供 WASM 加载失败时降级。
    // 堆的平局规则与 Rust 逐字对齐（等值不交换），保证 from/popOrder 归属一致。
    function makeJsFloodKernel() {
        const memory = { buffer: new ArrayBuffer(0) };
        let W = 0, cells = 0, offsets = {}, views = {};
        function prepare(w, h, track) {
            if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0)
                return 0;
            W = w; cells = w * h;
            const sizes = [cells * 4, cells, cells * 4, cells * 4, track ? cells * 4 : 0, track ? cells * 4 : 0, cells * 4, cells];
            let total = 0;
            offsets = {};
            for (let s = 0; s < sizes.length; s++) {
                total = (total + 3) & ~3; // 槽位按 4 字节对齐，与真身分配器的自然对齐一致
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
            if (views.from) views.from.fill(-1);
            return 1;
        }
        function runGrid(drawnShore, masked) {
            const { elevation: elev, ocean: oc, outlets: outs, filled: fl, from: fr, order: ord, levels, mask, visited } = views;
            const isPole = i => i < W || i >= cells - W;
            const neighbors = i => {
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
            const elevAt = j => j < 0 ? -Infinity : elev[j];
            const heap = new Heap(Math.min(cells, 1 << 18) || 16);
            for (let index = 0; index < cells; index++) {
                let level;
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
            flood_buffer: slot => offsets[slot] ?? 0,
            flood_run: drawnShore => runGrid(Boolean(drawnShore), false),
            flood_run_masked: drawnShore => runGrid(Boolean(drawnShore), true),
        };
    }
    function bindPriorityFloodFallback() {
        floodKernel = makeJsFloodKernel();
    }
    function fillFloodInputs(kernel, elevation, ocean, filled) {
        const cells = elevation.length;
        let buffer = kernel.memory.buffer;
        new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.elevation), cells).set(elevation);
        new Uint8Array(buffer, kernel.flood_buffer(FloodBuffer.ocean), cells).set(ocean);
        new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.filled), cells).set(filled);
        return cells;
    }
    function readFloodOutputs(kernel, filled, from, popOrder, count) {
        const cells = filled.length;
        const buffer = kernel.memory.buffer;
        filled.set(new Float32Array(buffer, kernel.flood_buffer(FloodBuffer.filled), cells));
        if (from && popOrder) {
            from.set(new Int32Array(buffer, kernel.flood_buffer(FloodBuffer.from), cells));
            popOrder.set(new Int32Array(buffer, kernel.flood_buffer(FloodBuffer.order), count));
        }
    }
    // The worker reuses the Wasm workspace for lake levels and drainage passes.
    function floodToOutlets(elevation, W, H, ocean, filled, outlet, from, popOrder, drawnShore = false) {
        if (!floodKernel)
            throw new Error('水文计算内核尚未就绪');
        const { flood_prepare, flood_buffer, flood_run } = floodKernel;
        if (!flood_prepare(W, H, Number(popOrder !== null)))
            throw new Error('水文网格尺寸无效');
        const cells = fillFloodInputs(floodKernel, elevation, ocean, filled);
        const outlets = new Float32Array(floodKernel.memory.buffer, flood_buffer(FloodBuffer.outlets), cells);
        for (let i = 0; i < cells; i++)
            outlets[i] = outlet(i);
        const count = flood_run(Number(drawnShore));
        readFloodOutputs(floodKernel, filled, from, popOrder, count);
        return count;
    }
    // 掩码版：出口判定（哪些格是出口、出口高程多少）仍由调用方按业务规则算，
    // 但整表只拷贝两次进内核，种子筛选与堆入在 Rust（或 JS 兜底）里完成。
    function floodToOutletsMasked(elevation, W, H, ocean, filled, levels, mask, from, popOrder, drawnShore = false) {
        if (!floodKernel)
            throw new Error('水文计算内核尚未就绪');
        if (typeof floodKernel.flood_run_masked !== 'function') {
            const outlets = new Float32Array(elevation.length);
            for (let i = 0; i < outlets.length; i++)
                outlets[i] = mask[i] ? levels[i] : NaN;
            return floodToOutlets(elevation, W, H, ocean, filled, i => outlets[i], from, popOrder, drawnShore);
        }
        const { flood_prepare, flood_buffer, flood_run_masked } = floodKernel;
        if (!flood_prepare(W, H, Number(popOrder !== null)))
            throw new Error('水文网格尺寸无效');
        const cells = fillFloodInputs(floodKernel, elevation, ocean, filled);
        let buffer = floodKernel.memory.buffer;
        new Float32Array(buffer, flood_buffer(FloodBuffer.levels), cells).set(levels);
        new Uint8Array(buffer, flood_buffer(FloodBuffer.mask), cells).set(mask);
        const count = flood_run_masked(Number(drawnShore));
        readFloodOutputs(floodKernel, filled, from, popOrder, count);
        return count;
    }
    let runoffKernel;
    function bindRunoff(instance) {
        runoffKernel = instance.exports;
    }
    function bindRunoffFallback() {
        runoffKernel = null; // JS 兜底即下方 accumulateRunoffJs 原实现
    }
    function accumulateRunoffJs(down, ocean, cutMask, q, qs) {
        const N = q.length;
        const indeg = new Int32Array(N);
        for (let i = 0; i < N; i++)
            if (down[i] >= 0)
                indeg[down[i]]++;
        const order = new Int32Array(N);
        let oh = 0, ot = 0;
        for (let i = 0; i < N; i++)
            if (!ocean[i] && indeg[i] === 0)
                order[ot++] = i;
        while (oh < ot) {
            const i = order[oh++], d = down[i];
            if (d >= 0 && !ocean[d] && --indeg[d] === 0)
                order[ot++] = d;
        }
        const nOrd = ot; // 上游 → 下游
        for (let k = 0; k < nOrd; k++) {
            const i = order[k], d = down[i];
            if (cutMask[i]) {
                q[i] = 0;
                continue;
            }
            if (d >= 0)
                q[d] += q[i];
        }
        for (const season of qs)
            for (let k = 0; k < nOrd; k++) {
                const i = order[k], d = down[i];
                if (cutMask[i]) {
                    season[i] = 0;
                    continue;
                }
                if (d >= 0)
                    season[d] += season[i];
            }
        const basin = new Int32Array(N).fill(-1);
        for (let k = nOrd - 1; k >= 0; k--) {
            const i = order[k], d = down[i];
            basin[i] = d >= 0 && !ocean[d] ? (basin[d] >= 0 ? basin[d] : d) : i;
        }
        return { order: order.slice(0, nOrd), nOrd, basin };
    }
    // 拓扑序 + 径流累积 + 流域编号：down/ocean/cutMask 为输入，q/qs 原地累加。
    function accumulateRunoff(down, ocean, cutMask, q, qs) {
        if (!runoffKernel || typeof runoffKernel.accum_prepare !== 'function')
            return accumulateRunoffJs(down, ocean, cutMask, q, qs);
        const N = q.length;
        const { memory, accum_prepare, accum_buffer, accum_run } = runoffKernel;
        if (!accum_prepare(N, qs.length))
            return accumulateRunoffJs(down, ocean, cutMask, q, qs);
        let buffer = memory.buffer;
        new Int32Array(buffer, accum_buffer(0), N).set(down);
        new Uint8Array(buffer, accum_buffer(1), N).set(ocean);
        new Uint8Array(buffer, accum_buffer(2), N).set(cutMask);
        new Float32Array(buffer, accum_buffer(4), N).set(q);
        qs.forEach((season, s) => new Float32Array(buffer, accum_buffer(5) + s * N * 4, N).set(season));
        const nOrd = accum_run(qs.length);
        buffer = memory.buffer;
        q.set(new Float32Array(buffer, accum_buffer(4), N));
        qs.forEach((season, s) => season.set(new Float32Array(buffer, accum_buffer(5) + s * N * 4, N)));
        return {
            order: new Int32Array(buffer, accum_buffer(3), nOrd).slice(),
            nOrd,
            basin: new Int32Array(buffer, accum_buffer(6), N).slice(),
        };
    }
    // The signed drawing stores underwater samples as depths. The lowest connected
    // escape saddle on the surrounding dry terrain supplies their absolute datum.
    function authoredLakeSpills(e, W, H, lakes) {
        const ocean = new Uint8Array(e.length), filled = new Float32Array(e.length);
        for (let i = 0; i < e.length; i++)
            ocean[i] = e[i] <= 0 && !lakes[i] ? 1 : 0;
        floodToOutletsMasked(e, W, H, ocean, filled, e, ocean, null, null, true);
        return filled;
    }
    const sourceSpills = new WeakMap();
    // Distinguish an intact lake, a moved spillway above an intact bed, and a
    // deliberately altered bed. Only the first two inherit the original water body.
    function unchangedLakeBasins(source, elevation, neighbor) {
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
    function editedLakeConstraints(e, W, H, marked, spill, source, lake, surface, kept, outline, authoredPresent = false) {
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
        let prior = source && sourceSpills.get(source.before), bedShift;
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
    function projectMountainLakes(e, W, H, marked, spill, lake, surface, diagonal = true) {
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
    function mountainLakeSurface(e, W, H, marked) {
        if (!marked?.some((v, i) => v && e[i] > 0))
            return;
        const surface = e.slice();
        projectMountainLakes(e, W, H, marked, null, new Uint8Array(e.length), surface);
        return surface;
    }
    function lakeGeometry(W, H, eD, dispElev, lake, lakeLevel, ocean, marked, bedShift, nb) {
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
    function authoredLakePreview(elev, W, H, marked, source, outline = false) {
        const N = elev.length, lake = new Uint8Array(N), surface = new Float32Array(N);
        const nb = neighborsOf(W, H), kept = source && unchangedLakeBasins(source, elev, nb);
        const needSpills = marked.some((v, i) => v && elev[i] <= 0) || kept?.includes(3);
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
    function riverCells(p, W, H, j) {
        const cells = [], seg = [], at = [], seen = new Map();
        let cur = 0;
        const push = (x, y) => {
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
        cells.seg = seg;
        cells.at = at;
        return cells;
    }
    const riverSourceKey = channel => channel ? channel.width + ':' + channel.start : null;
    function riverVertexKey(x, y, W) {
        x -= Math.floor(x / W) * W;
        return Math.fround(x) % W + ',' + Math.fround(y);
    }

    // A natural reach has one draft. A tributary keeps its receiver when a
    // saved edit contains multiple drafts of that same reach.
    function uniqueRiverEdits(list) {
        const latest = new Map(), aliases = new Map();
        for (const r of list)
            if (r.channel) latest.set(riverSourceKey(r.channel), r);
        for (const r of list) {
            const current = r.channel && latest.get(riverSourceKey(r.channel));
            if (current && current !== r) aliases.set(r.id, current.id);
        }
        if (!aliases.size) return list;
        const remaining = list.filter(r => !aliases.has(r.id));
        const byId = new Map(remaining.map(r => [r.id, r]));
        const recipient = r => aliases.get(r?.outlet?.river) || r?.outlet?.river;
        return remaining.map(r => {
            if (!aliases.has(r.outlet?.river)) return r;
            const seen = new Set([r.id]), target = recipient(r);
            for (let id = target; id; id = recipient(byId.get(id))) {
                if (seen.has(id)) return { ...r, outlet: { kind: 'river', cell: r.outlet.cell } };
                seen.add(id);
            }
            return { ...r, outlet: { ...r.outlet, river: target } };
        });
    }
    function riverCutCells(list, W, H) {
        const cut = new Set();
        for (const r of list) {
            if (r.k !== 'cut') continue;
            const cells = riverCells(r.p, W, H);
            if (r.cutCells?.width === W) cells.push(...r.cutCells.cells);
            for (const c of cells) {
                const x = c % W, y = Math.floor(c / W), radius = r.s;
                for (let row = Math.max(0, y - radius); row <= Math.min(H - 1, y + radius); row++)
                    for (let col = x - radius; col <= x + radius; col++)
                        cut.add(row * W + (col + W) % W);
            }
        }
        return cut;
    }

    // 画河：沿笔迹逐格改写流向（先到海、湖为止）；会让水流绕回自己上游的那一步不改，保证水系无环。截断：笔迹两侧的格让河水渗入地下
    function applyRiverEdits(list, W, H, ocean, lake, down, nb) {
        const N = W * H, paths = [], exact = new Map(), mouths = new Set(), rejected = [];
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
        const byId = new Map(list.map(r => [r.id, r])), ordered = [], visited = new Set();
        function visit(r) {
            if (visited.has(r.id)) return;
            visited.add(r.id);
            const recipient = byId.get(r.outlet?.river);
            if (recipient) visit(recipient);
            ordered.push(r);
        }
        list.forEach(visit);
        const junctions = new Map();
        for (const r of ordered) {
            if (r.k === 'cut') continue;
            const segmented = Array.isArray(r.w) && Array.isArray(r.j) && r.w.length === r.j.length - 1;
            const goal = r.outlet;
            const cell = goal ? Math.min(H - 1, Math.floor(goal.cell[1] * H)) * W + Math.floor(goal.cell[0] * W) % W : -1;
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
            const cells = riverCells(points, W, H, segmented ? (shifted ? r.j.map((v,i) => i ? v + 1 : v) : r.j) : null);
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
            const drainsFrom = start => {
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
                const tipCell = Math.min(H - 1, Math.floor(tip[1])) * W + Math.floor(tip[0]) % W;
                let bridge = false;
                for (let k = 0; k < path.length; k++) {
                    const c = path[k];
                    if (c === receivingCell) continue;
                    let segment = cells.at[a + k];
                    if (joined && c === tipCell) {
                        const nearest = segment.findIndex(p => Math.hypot(p[0]-tip[0],p[1]-tip[1]) < 1e-5);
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
            const stop = path.cells.findIndex(c => cut.has(c));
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
    function runoffSeasons(Cl, i, elevation, seasonal) {
        return G.Climate.waterYear(Cl.Ts, Cl.Ps, i, elevation, seasonal);
    }

    function simulate(P, Cl, cfg, progress, { annualOnly = false, lakeSource = null } = {}) {
        const W = P.W, H = P.H, N = W * H;
        let e = P.elev;
        const seed = P.lakeSeed;
        const imported = P.terrainImport, inputLakes = P.editedLakes || (imported && imported.lakes);
        const surveyed = imported?.surveyed === true;
        // 编辑器画出的地形（创作底稿 → 高度图）：笔刷与量化留下的封闭小洼不是真实的内流盆地。水系按程序生成世界的规则处理——
        // 小洼填平、湿润洼地被流水切穿、干旱洼地成尾闾湖、有余水的成外流湖；不再把每个小坑都当作“只进不出”的终点（断头河）
        const editorTerrain = !!(imported && cfg.creationTerrain), locked = imported && !editorTerrain && !surveyed && imported.lock;
        if (imported)
            G.TerrainImport.bind(P);
        const nb = neighborsOf(W, H);
        // 海平面以下但与世界海洋不连通的小洼地不是海：抬成近海平面的低平地（之后按填洼规则成湖或湿地），避免内陆出现零碎“海水”与断头河
        if (!imported && !P.editedLakes) {
            const comp = new Int32Array(N).fill(-1), minSea = Math.round(N * 0.0012);
            let id = 0;
            for (let s0 = 0; s0 < N; s0++) {
                if (e[s0] > 0 || comp[s0] >= 0)
                    continue;
                const list = [s0];
                comp[s0] = id;
                for (let h = 0; h < list.length; h++)
                    for (let k = 0; k < 8; k++) {
                        const j = nb(list[h], k);
                        if (j >= 0 && e[j] <= 0 && comp[j] < 0) {
                            comp[j] = id;
                            list.push(j);
                        }
                    }
                if (list.length < minSea) {
                    let mn = 0;
                    for (const i of list)
                        mn = Math.min(mn, e[i]);
                    for (const i of list)
                        e[i] = 1 + 0.05 * (e[i] - mn);
                }
                id++;
            }
        }
        // 之后的汇流在副本上计算：湖泊出口的下切只用于确定水流路径，不改写显示用的地形
        const eD = P.elev; // 显示地表（河口、岸线几何都按它求）
        e = Float32Array.from(P.elev);
        const ocean = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            ocean[i] = e[i] <= 0 && !(inputLakes && inputLakes[i]) ? 1 : 0;
        // ---------- 1. 填洼（真实地形）+ 按水量平衡定湖面 ----------
        progress('水系汇流', 0.8);
        const filled = new Float32Array(N);
        const hasLandNb = i => touchesLand(i, nb, ocean);
        const from = new Int32Array(N), popOrder = new Int32Array(N);
        let nPop = 0;
        function priorityFlood(levels, mask, track) {
            const n = floodToOutletsMasked(e, W, H, ocean, filled, levels, mask, track ? from : null, track ? popOrder : null, authored);
            if (track)
                nPop = n;
        }
        const authored = surveyed || !!(P.editedLakes || imported?.editor);
        const outletLevels = new Float32Array(N), outletMask = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            if (ocean[i]) { outletMask[i] = 1; outletLevels[i] = e[i]; }
            else if (!authored && inputLakes && inputLakes[i]) { outletMask[i] = 1; outletLevels[i] = 0; }
        }
        priorityFlood(outletLevels, outletMask, true);
        // ---- 湖泊：水量平衡（参照真实湖泊：湖面约占无冰陆地 1.8%，≥1 万 km² 的湖约 20 个） ----
        // 集水区来水：沿填洼排水树（水流向淹没父格）累积年径流；单位 mm·km²
        const cellKm0 = 2 * Math.PI * cfg.radius / W, cellA = new Float32Array(H);
        for (let y = 0; y < H; y++)
            cellA[y] = cellKm0 * cellKm0 * P.F.cosLat[y];
        const Q0 = new Float32Array(N);
        for (let i = 0; i < N; i++)
            if (!ocean[i])
                Q0[i] = runoffSeasons(Cl, i, eD[i]) * cellA[(i / W) | 0];
        for (let k = nPop - 1; k >= 0; k--) {
            const i = popOrder[k], f = from[i];
            if (f >= 0 && !ocean[f])
                Q0[f] += Q0[i];
        }
        const lakeFactor = cfg.lakeFactor || 1;
        const lake = new Uint8Array(N), endo = new Uint8Array(N), lakeLevel = new Float32Array(N), carvedLake = [];
        let kept, bedShift, drawnBanks;
        if (authored) {
            ({ kept, bedShift } = editedLakeConstraints(eD, W, H, inputLakes, filled, lakeSource, lake, lakeLevel, null, !!P.outlineLakes, cfg.authoredPresent));
            for (let i = 0; i < N; i++)
                if (lake[i]) {
                    if (eD[i] <= 0)
                        e[i] = lakeLevel[i] + Math.min(-.5, eD[i]);
                    if (kept?.[i] >= 2)
                        endo[i] = +(lakeSource.down[i] < 0);
                    if (bedShift?.has(i))
                        e[i] += bedShift.get(i);
                    if (surveyed) {
                        e[i] = lakeLevel[i];
                        if (imported.terminalLakes.has(i)) endo[i] = 1;
                    }
                }
        }
        else if (inputLakes)
            for (let i = 0; i < N; i++)
                if (inputLakes[i] && e[i] <= 0)
                    lake[i] = endo[i] = 1;
        {
            const comp = new Int32Array(N).fill(-1);
            let id = 0;
            for (let s0 = 0; s0 < N; s0++) {
                if (ocean[s0] || inputLakes && inputLakes[s0] || comp[s0] >= 0 || filled[s0] - e[s0] <= 0.5)
                    continue;
                const lv = filled[s0], list = [s0];
                comp[s0] = id;
                let hasDrawnShore = false;
                for (let h = 0; h < list.length; h++)
                    for (let k = 0; k < 8; k++) {
                        const j = nb(list[h], k);
                        if (j < 0 || ocean[j])
                            continue;
                        if (inputLakes && inputLakes[j]) {
                            if (authored && (eD[j] <= 0 || cfg.authoredPresent || P.outlineLakes) && filled[j] === lv)
                                hasDrawnShore = true;
                        }
                        else if (comp[j] < 0 && filled[j] - e[j] > 0.5 && Math.abs(filled[j] - lv) < 0.01) {
                            comp[j] = id;
                            list.push(j);
                        }
                    }
                id++;
                // The player already supplied this basin's water footprint. Its dry banks
                // still drain through the flood tree, including low islands and peninsulas.
                if (hasDrawnShore) {
                    drawnBanks ||= new Uint8Array(N);
                    for (const i of list)
                        drawnBanks[i] = 1;
                    continue;
                }
                if (kept) {
                    let low = -1, open = false;
                    for (const i of list)
                        if (kept[i] >= 2) {
                            if (low < 0 || e[i] < e[low])
                                low = i;
                            const j = lakeSource.down[i];
                            if (j >= 0 && !lakeSource.lake[j])
                                open = true;
                        }
                    if (low >= 0) {
                        // Use the regular outlet solver for a through-flowing lake. Its
                        // saved footprint and level already supply the inundation result.
                        if (open)
                            carvedLake.push({ low, L: lakeLevel[low], lv, list, keep: true, retained: true });
                        continue;
                    }
                }
                // 受保护盆地保留内流终点；不得在独立排水层强行开出穿过锁定山口的河谷。
                if (locked && list.some(i => locked[i])) {
                    let low = list[0];
                    for (const i of list)
                        if (e[i] < e[low])
                            low = i;
                    endo[low] = 1;
                    lakeLevel[low] = e[low];
                    continue;
                }
                if (list.length < 5)
                    continue;
                const born = seed && list.some(i => seed[i]); // 与海洋一起生成的湖盆
                let emin = Infinity, pm = 0, tm = 0, AD = 0, Qin = 0, low = list[0];
                for (const i of list) {
                    if (e[i] < emin) {
                        emin = e[i];
                        low = i;
                    }
                    pm += Cl.Pann[i];
                    tm += Cl.Tann[i];
                    AD += cellA[(i / W) | 0];
                    if (Q0[i] > Qin)
                        Qin = Q0[i];
                }
                pm /= list.length;
                tm /= list.length;
                const depth = lv - emin;
                if (depth < 2)
                    continue;
                // 编辑器地形：笔刷与画陆地时的低地起伏留下的封闭洼地，除非够大够深（约 10 万平方公里以上、深 40 米以上，才像真实的内流盆地），
                // 一律不成湖，被流水切穿，河流照常流向下游入海；玩家用“画湖泊”画的湖不受影响
                if (surveyed || cfg.authoredPresent || editorTerrain && (list.length < Math.max(60, N * 0.00012) || depth < 40)) {
                    carvedLake.push({ low, L: emin + 0.2, lv, list, keep: false });
                    continue;
                }
                // 湖面平衡面积 = 来水 /（湖面蒸发 − 湖面降水）
                const E = Math.max(350, Math.min(2200, 700 + 55 * tm)), net = E - pm;
                const AL = (net <= 40 ? Infinity : Qin / net * 0.5) * lakeFactor; // 0.5：浅水滩、盐沼与地下渗漏
                const sorted = list.slice().sort((a, b) => e[a] - e[b]);
                if (G.LAKEDBG && AD > 5e4)
                    G.LAKEDBG.push({ AD: Math.round(AD), AL: Math.round(AL), Qin: Math.round(Qin), net: Math.round(net), depth: Math.round(depth), n: list.length, pm: Math.round(pm), tm: Math.round(tm) });
                let L;
                if (!born && AL < AD * 0.92 && pm >= 600) {
                    carvedLake.push({ low, L: emin + 0.2, lv, list, keep: false });
                    continue;
                } // 湿润区的封闭小洼地会被流水切穿、泥沙填平，不成“只进不出”的死水湖
                if (AL < AD * 0.92) { // 内流湖：自低向高蓄到平衡面积。极干旱处（年降水 < 180 mm）只是季节性盐沼，不成常年湖；尾闾湖只占终端洼地的一部分
                    const AL2 = pm < 180 ? Math.min(AL, AD * 0.03) : Math.min(AL, AD * (born ? 1 : 0.2)); // 湖盆：按水量平衡蓄水，不再只占洼地两成 // 极干旱：最低处只有季节性盐湖（尾闾），但仍是水流终点
                    if (editorTerrain) { // 编辑器地形：尾闾湖从盆地最低点向上蓄水，连成一片（不在盆底各个小坑里各积一洼），其余小坑的水经填平的地表流进这片湖
                        const inL = new Uint8Array(0), mark = new Map(), hq = new Heap(256), got = [];
                        for (const i of list)
                            mark.set(i, 1);
                        hq.push(low, e[low]);
                        mark.set(low, 2);
                        let acc = 0, top = e[low];
                        while (hq.n && (acc < AL2 || got.length < 2)) {
                            const i = hq.pop();
                            got.push(i);
                            acc += cellA[(i / W) | 0];
                            if (e[i] > top)
                                top = e[i];
                            for (let k2 = 0; k2 < 8; k2++) {
                                const j = nb(i, k2);
                                if (j >= 0 && mark.get(j) === 1) {
                                    mark.set(j, 2);
                                    hq.push(j, e[j]);
                                }
                            }
                        }
                        L = top + 0.3;
                        for (const i of got) {
                            lake[i] = 1;
                            endo[i] = 1;
                            lakeLevel[i] = L;
                        }
                        void inL;
                    }
                    else {
                        let acc = 0, k = 0;
                        for (; k < sorted.length && acc < AL2; k++)
                            acc += cellA[(sorted[k] / W) | 0];
                        if (k < 2)
                            k = Math.min(sorted.length, 2);
                        L = e[sorted[Math.min(sorted.length - 1, k - 1)]] + 0.3;
                        for (const i of list)
                            if (e[i] < L) {
                                lake[i] = 1;
                                endo[i] = 1;
                                lakeLevel[i] = L;
                            }
                    }
                }
                else { // 外流湖：来水有余。宽浅洼地会被大河切穿、泥沙填平（如刚果、亚马孙盆地），只有相对深的洼地（裂谷、冰蚀盆地）留住大湖
                    const rho = depth / Math.sqrt(AD); // 起伏比 m/km：贝加尔、苏必利尔 > 1，宽浅盆地 < 0.2
                    const frac = born ? 1 : Math.min(0.85, Math.max(0, (rho - 0.22) / 1.6)) * Math.pow(lakeFactor, 0.8); // 湖盆：来水有余即蓄满到溢出口
                    const target = AD * (born ? 1.01 : Math.min(0.95, frac));
                    let acc = 0, k = 0;
                    for (; k < sorted.length && acc < target; k++)
                        acc += cellA[(sorted[k] / W) | 0];
                    const n = k;
                    L = n >= 4 ? e[sorted[k - 1]] + 0.3 : emin + 0.2;
                    carvedLake.push({ low, L, lv, list, keep: n >= 4 });
                }
            }
        }
        // 出口下切：从洼地最低处沿排水树走向出口，把高出湖面的格削到湖面以下，形成真实的出口河谷
        const breach = new Set(); // 外流湖出口下切线，以及后面筛出的干地河道。
        for (const c of carvedLake) {
            let x = c.low, k = 0, g = 0;
            while (x >= 0 && !ocean[x] && g++ < 4000) {
                if (locked && locked[x])
                    break;
                const tgt = c.L - 0.05 * (k + 1);
                if (e[x] > c.L - 0.01) {
                    if (e[x] > tgt) {
                        e[x] = tgt;
                        k++;
                        if (c.keep)
                            breach.add(x);
                    }
                }
                else if (k > 0 && e[x] < tgt && filled[x] < c.lv - 0.01)
                    break;
                x = from[x];
            }
        } // 只在离开本洼地、到达更低处后停止
        outletLevels.fill(0);
        outletMask.fill(0);
        for (let i = 0; i < N; i++) {
            if (ocean[i]) { outletMask[i] = 1; outletLevels[i] = e[i]; }
            else if (endo[i] || (!surveyed && authored && inputLakes[i] && lake[i])) { outletMask[i] = 1; outletLevels[i] = lakeLevel[i]; }
        }
        priorityFlood(outletLevels, outletMask, surveyed);
        if (G.LAKEDBG)
            for (const c of carvedLake)
                if (c.list.length > 900)
                    G.LAKEDBG.push({ carved: c.list.length, L: Math.round(c.L), lowE: Math.round(e[c.low]), filledLow: Math.round(filled[c.low]), keep: c.keep });
        for (const c of carvedLake)
            if (c.keep && !c.retained)
                for (const i of c.list)
                    if (filled[i] - e[i] > 0.3) {
                        lake[i] = 1;
                        lakeLevel[i] = filled[i];
                    }
        const fixedLakes = [];
        {
            const seen = new Uint8Array(N);
            for (let s = 0; s < N; s++) {
                if (!lake[s] || seen[s])
                    continue;
                const c = [s];
                seen[s] = 1;
                for (let h = 0; h < c.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(c[h], k);
                        if (j >= 0 && lake[j] && !seen[j]) {
                            seen[j] = 1;
                            c.push(j);
                        }
                    }
                if (authored && c.some(i => inputLakes[i] || kept?.[i] >= 2))
                    fixedLakes.push(c);
                else if (c.length < 6 && !c.some(i => endo[i] || inputLakes?.[i]))
                    for (const i of c) {
                        lake[i] = 0;
                        endo[i] = 0;
                    }
            }
        } // 尾闾湖和手绘湖不论大小都保留
        // ---------- 2. 流向：最陡下降；平地按到出水口的加权距离 ----------
        const down = new Int32Array(N).fill(-1);
        const flatDist = new Int32Array(N).fill(-1);
        const fh = new Heap(1 << 18);
        const drift = floodplainDrift(W, H, cfg.seed);
        const lowGrade = Math.max(3, Math.min(45, cellKm0 * 0.65));
        const fixedWater = i => lake[i] && (inputLakes?.[i] || kept?.[i] >= 2);
        const cutsDryCorner = (i, j, k) => {
            if (!(k & 1) || (!fixedWater(i) && !fixedWater(j)) || (!ocean[i] && !lake[i]) || (!ocean[j] && !lake[j]))
                return false;
            const a = nb(i, k - 1), b = nb(i, (k + 1) & 7);
            return !lake[a] && !ocean[a] && !lake[b] && !ocean[b];
        };
        for (let i = 0; i < N; i++) {
            if (authored && endo[i] && fixedWater(i)) {
                flatDist[i] = 0;
                fh.push(i, 0);
                continue;
            }
            if (ocean[i] || (imported && endo[i]) || (!authored && inputLakes?.[i]))
                continue;
            let best = 0, bj = -1, touchesFlat = false;
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const d = (filled[i] - filled[j]) / DL[k];
                if (d === 0) touchesFlat = true;
                if (d > best) {
                    best = d;
                    bj = j;
                }
            }
            if (bj >= 0 && best > 0) {
              if (best < lowGrade && !lake[i] && !ocean[bj] && !lake[bj]) {
                const [sx, sy] = drift(i);
                const weight = 1.25 * best * (1 - best / lowGrade);
                let score = -Infinity;
                for (let k = 0; k < 8; k++) {
                  const j = nb(i, k);
                  if (j < 0) continue;
                  const grade = (filled[i] - filled[j]) / DL[k];
                  if (grade < best * 0.45) continue;
                  const value = grade + weight * (sx * DX[k] + sy * DY[k]) / DL[k];
                  if (value > score) {
                    score = value;
                    bj = j;
                  }
                }
              }
              down[i] = bj;
              flatDist[i] = 0;
              // 只有邻接等高格的出口需要进入平地传播堆。
              if (touchesFlat) fh.push(i, 0);
            }
            else if (editorTerrain || surveyed) { // 与相邻的海面、尾闾湖面齐平（湖周填平的浅滩、下切到海平面以下的近岸河道）：直接汇入水面，不在岸边断流
                let wj = -1;
                for (let k = 0; k < 8; k++) {
                    const j = nb(i, k);
                    if (j >= 0 && (ocean[j] || endo[j] && lake[j]) && !cutsDryCorner(i, j, k) && filled[j] <= filled[i] && (wj < 0 || filled[j] < filled[wj]))
                        wj = j;
                }
                if (wj >= 0) {
                    down[i] = wj;
                    flatDist[i] = 0;
                    fh.push(i, 0);
                }
            }
        }
        // 平地（填洼后等高）：从有出口的格向内做加权 BFS，得到无环伪坡度
        while (fh.n) {
            const i = fh.pop(), di = flatDist[i];
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || ocean[j] || filled[j] !== filled[i] || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const nd = di + DC[k];
                if (flatDist[j] < 0 || nd < flatDist[j]) {
                    flatDist[j] = nd;
                    fh.push(j, nd);
                }
            }
        }
        for (let i = 0; i < N; i++) {
            if (ocean[i] || (imported && endo[i]) || (!authored && inputLakes?.[i]) || down[i] >= 0 || flatDist[i] < 0)
                continue;
            let best = -Infinity, bj = -1, slope = 0, valley = -1;
            const flow = !lake[i] && !drawnBanks?.[i] ? drift(i) : null;
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || ocean[j] || filled[j] !== filled[i] || flatDist[j] < 0 || flatDist[j] >= flatDist[i] || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const v = flow
                  ? (flatDist[i] - flatDist[j]) / DC[k] + 1.4 * (flow[0] * DX[k] + flow[1] * DY[k]) / DL[k]
                  : flatDist[i] - flatDist[j] - (k & 1 ? 1 : 0);
                if (v > best) {
                    best = v;
                    bj = j;
                }
                // The dry part of a drawn basin still has real valleys below the spill
                // level. Keep the decreasing flood rank, and follow them where possible.
                if (drawnBanks?.[i]) {
                    const grade = (e[i] - e[j]) / DL[k];
                    if (grade > slope) {
                        slope = grade;
                        valley = j;
                    }
                }
            }
            if (valley >= 0)
                bj = valley;
            down[i] = bj;
        }
        drawnBanks = null;
        let floodRank;
        if (surveyed) {
            // Preserve the geographic surface and use the final flood tree to
            // connect dry flats that lack a downhill D8 exit. Ranks prevent loops.
            floodRank = new Int32Array(N).fill(-1);
            for (let k = 0; k < nPop; k++) floodRank[popOrder[k]] = k;
            for (let k = 0; k < nPop; k++) {
                const i = popOrder[k], j = down[i];
                if (!ocean[i] && !lake[i] && (j < 0 || !ocean[j] && floodRank[j] >= k)) down[i] = from[i];
            }
        }
        // A fixed water surface drains as one body. Select a bank that already
        // drains below the lowest flood rank of the whole lake. Its downstream
        // chain therefore cannot return through a different part of the shoreline.
        const lower = (a, b) => floodRank ? floodRank[a] < floodRank[b]
            : filled[a] < filled[b] || (filled[a] === filled[b] && flatDist[a] < flatDist[b]);
        for (const cells of fixedLakes) {
            let lowest = cells[0], terminal = -1, outlet = -1;
            for (const i of cells) {
                if (lower(i, lowest))
                    lowest = i;
                if (endo[i] && (terminal < 0 || e[i] < e[terminal]))
                    terminal = i;
            }
            if (terminal < 0)
                for (const i of cells) {
                    const j = down[i];
                    if (j < 0 || lake[j] || (!ocean[j] && !lower(j, lowest)))
                        continue;
                    if (outlet < 0 || e[j] < e[down[outlet]] || (e[j] === e[down[outlet]] && lower(j, down[outlet])))
                        outlet = i;
                }
            if (surveyed && outlet < 0 && terminal < 0 && from[lowest] >= 0 && !lake[from[lowest]]) {
                outlet = lowest;
                down[outlet] = from[outlet];
            }
            const root = outlet >= 0 ? outlet : terminal >= 0 ? terminal : lowest, next = outlet >= 0 ? down[outlet] : -1;
            for (const i of cells)
                down[i] = -2;
            down[root] = next;
            cells.length = 1;
            cells[0] = root;
            for (let h = 0; h < cells.length; h++)
                for (let k = 0; k < 8; k += 2) {
                    const i = cells[h], j = nb(i, k);
                    if (j >= 0 && down[j] === -2) {
                        down[j] = i;
                        cells.push(j);
                    }
                }
        }
        fixedLakes.length = 0;
        const edits = cfg.riverEdits?.length ? applyRiverEdits(cfg.riverEdits, W, H, ocean, lake, down, nb) : null, cut = edits?.cut;
        // 湖泊已在第 1 步按水量平衡确定
        // ---------- 3. 拓扑序（Kahn）与径流累积 ----------
        progress('河流流量', 0.83);
        const cellKm = 2 * Math.PI * cfg.radius / W;
        const mmKm2PerYear = 3.17e-5; // 1 mm/year over 1 km², in m³/s
        const rowArea = new Float32Array(H);
        for (let y = 0; y < H; y++)
            rowArea[y] = cellKm * cellKm * P.F.cosLat[y] * mmKm2PerYear;
        const q = new Float32Array(N);
        const qs = annualOnly ? [] : Array.from({ length: 4 }, () => new Float32Array(N));
        const depths = annualOnly ? null : new Float64Array(4);
        for (let i = 0; i < N; i++) {
            if (ocean[i]) continue;
            const area = rowArea[Math.floor(i / W)];
            q[i] = runoffSeasons(Cl, i, eD[i], depths) * area;
            for (let s = 0; s < qs.length; s++) qs[s][i] = depths[s] * area * 4;
        }
        const cutMask = new Uint8Array(N);
        if (cut)
            for (const i of cut)
                if (i >= 0 && i < N) cutMask[i] = 1;
        const { basin } = accumulateRunoff(down, ocean, cutMask, q, qs);
        // ---------- 流域 ----------
        progress('流域划分', 0.85);
        const bArea = new Map();
        for (let i = 0; i < N; i++)
            if (basin[i] >= 0)
                bArea.set(basin[i], (bArea.get(basin[i]) || 0) + rowArea[(i / W) | 0]);
        const topB = [...bArea.entries()].sort((a, b) => b[1] - a[1]).slice(0, 90);
        const bIdx = new Map();
        topB.forEach(([b], k) => bIdx.set(b, k + 1));
        const basinId = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (basin[i] >= 0)
                basinId[i] = bIdx.get(basin[i]) || 0;
        // ---------- 4. 河道筛选 ----------
        progress('河道描绘', 0.86);
        let landN = 0;
        const qa = [];
        for (let i = 0; i < N; i++)
            if (!ocean[i] && !lake[i]) {
                landN++;
                if (q[i] > 30)
                    qa.push(q[i]);
            }
        qa.sort((a, b) => b - a);
        const qth = Math.max(60, qa[Math.min(qa.length - 1, Math.floor(landN * 0.03))] || 60);
        const mainQ = qth * 8;
        // 手绘河流的源头水量不够成河时补上泉水（小河 / 中河 / 大河），一路加到河口；遇到截断处就此渗入地下
        // 曲线河（1.6.4）每段可定宽度：第一段与旧版一样只补不减；之后设了宽度的段在段首补泉水变宽，或让多出的水渗入地下变窄；“自动”段随汇入的水量自然变化
        const RIVER_Q = [1.6, 6, 30, 120];
        const riverWidthsByCell = new Map(), riverEditsByCell = new Map(), riverVertexWidths = new Map(), nativeRiverWidths = new Map();
        const flowBeforeDraw = edits ? new Map() : null;
        const shiftFlow = (from, delta) => {
            for (let c = from, n = 0; c >= 0 && n < N; c = down[c], n++) {
                if (cut?.has(c))
                    break;
                const before = q[c], after = Math.max(0, before + delta);
                if (!flowBeforeDraw.has(c)) flowBeforeDraw.set(c, before);
                q[c] = after;
                // 泉源全年补水。渗漏按各季流量等比例扣除，四季平均始终等于年流量。
                for (const season of qs) season[c] = delta >= 0 ? season[c] + delta : before > 0 ? season[c] * after / before : 0;
                if (ocean[c])
                    break;
            }
        };
        if (edits)
            for (const { id, cells, s, seg, w, native } of edits.paths) {
                if (native) {
                    // The pen can share drainage cells with another reach at a confluence.
                    // Match the original visible reach before applying any widths to it.
                    const vertices = new Map(), byCell = new Map();
                    for (let i = 0, part = 0; i < native.p.length / 2; i++) {
                        while (part + 1 < w.length && native.j[part + 1] <= i) part++;
                        vertices.set(riverVertexKey(native.p[2 * i] * W, native.p[2 * i + 1] * H, W), w[part]);
                    }
                    for (let h = 0; h < cells.length; h++) byCell.set(cells[h], w[seg[h]]);
                    const first = riverVertexKey(native.p[0] * W, native.p[1] * H, W);
                    nativeRiverWidths.set(native.channel.start, { id, first, vertices, byCell });
                    continue;
                }
                if (!cells.length) continue;
                const vertices = w && new Map();
                for (let h = 0; h < cells.length; h++) {
                    const cell = cells[h];
                    riverEditsByCell.set(cell, id);
                    if (!w) continue;
                    riverWidthsByCell.set(cell, w[seg[h]]);
                    // A control point can divide two widths inside one drainage cell.
                    for (const [x, y, part] of edits.exact.get(cell) || [])
                        if (part !== undefined) vertices.set(riverVertexKey(x, y, W), w[part]);
                }
                if (vertices) riverVertexWidths.set(id, vertices);
                if (!w) {
                    const src = cells[0], need = qth * RIVER_Q[s - 1] - q[src];
                    if (need > 0 && !cut?.has(src))
                        shiftFlow(src, need);
                    continue;
                }
                for (let h = 0; h < cells.length; h++) {
                    const metres = w[seg[h]];
                    if (h && seg[h] === seg[h - 1])
                        continue;
                    const c = cells[h];
                    if (!metres || cut?.has(c))
                        continue;
                    const delta = qth * (1.35 + (metres / 60) ** 1.45) - q[c];
                    if (delta > 0 || h && delta < 0)
                        shiftFlow(c, delta);
                }
            }
        // 谷地支撑：局部均值 − 高程（相对局部起伏归一）
        const r = Math.max(2, Math.round(Math.min(W, H) * 0.006));
        const ls = new Float32Array(N), lc = new Float32Array(N);
        {
            const tmpS = new Float32Array(N), tmpC = new Float32Array(N);
            for (let y = 0; y < H; y++) {
                let s = 0, c = 0;
                const o = y * W;
                for (let k = -r; k <= r; k++) {
                    const j = o + ((k % W) + W) % W;
                    if (!ocean[j]) {
                        s += e[j];
                        c++;
                    }
                }
                for (let x = 0; x < W; x++) {
                    tmpS[o + x] = s;
                    tmpC[o + x] = c;
                    const a = o + (x + r + 1) % W, b = o + ((x - r) % W + W) % W;
                    if (!ocean[a]) {
                        s += e[a];
                        c++;
                    }
                    if (!ocean[b]) {
                        s -= e[b];
                        c--;
                    }
                }
            }
            for (let x = 0; x < W; x++) {
                let s = 0, c = 0;
                for (let k = -r; k <= r; k++) {
                    const yy = Math.min(H - 1, Math.max(0, k));
                    s += tmpS[yy * W + x];
                    c += tmpC[yy * W + x];
                }
                for (let y = 0; y < H; y++) {
                    ls[y * W + x] = s;
                    lc[y * W + x] = c;
                    const a = Math.min(H - 1, y + r + 1) * W + x, b = Math.max(0, y - r) * W + x;
                    s += tmpS[a] - tmpS[b];
                    c += tmpC[a] - tmpC[b];
                }
            }
        }
        const depth = new Float32Array(N);
        const pos = [];
        for (let i = 0; i < N; i++) {
            if (ocean[i] || lc[i] <= 0)
                continue;
            const d = ls[i] / lc[i] - e[i];
            if (d > 0) {
                depth[i] = d;
                pos.push(d);
            }
        }
        pos.sort((a, b) => a - b);
        const dScale = pos.length ? Math.max(1, pos[Math.floor(pos.length * 0.9)]) : 1;
        const supported = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (depth[i] / dScale >= 0.08)
                supported[i] = 1;
        {
            const dist = new Int32Array(N).fill(-1), maxD = Math.max(3, r);
            for (let i = 0; i < N; i++)
                if (supported[i])
                    dist[i] = 0;
            for (let k = nOrd - 1; k >= 0; k--) {
                const i = order[k], d = down[i];
                if (d < 0 || dist[i] === 0)
                    continue;
                const td = dist[d];
                if (td >= 0 && td < maxD) {
                    dist[i] = td + 1;
                    supported[i] = 1;
                }
            }
        }
        const stream = new Uint8Array(N), abandoned = edits?.replaced;
        for (let i = 0; i < N; i++) {
          const d = down[i];
          if (ocean[i] || lake[i] || d < 0 || q[i] < qth || abandoned?.has(i)) continue;
          // 宽阔冲积平原可能完全没有可辨谷地。只让已经汇集足量来水的河段成河。
          const alluvial = q[i] >= 1.8 * qth && Math.abs(e[i] - e[d]) < lowGrade * 0.35 &&
            Math.abs(ls[i] / lc[i] - e[i]) < lowGrade * 0.35;
          if (supported[i] || alluvial || q[i] >= mainQ) stream[i] = 1;
        }
        // 并行河道非极大抑制：源头分支若大部分与更大的另一河道相距 ≤ 2 格并行，则删除
        const incomingS = () => { const inc = new Uint8Array(N); for (let i = 0; i < N; i++)
            if (stream[i] && down[i] >= 0 && stream[down[i]])
                inc[down[i]]++; return inc; };
        for (let pass = 0; pass < 2; pass++) {
            const inc = incomingS(), branchOf = new Int32Array(N).fill(-1), branches = [];
            for (let s = 0; s < N; s++) {
                if (!stream[s] || inc[s])
                    continue;
                const path = [];
                let c = s;
                while (c >= 0 && stream[c] && (c === s || inc[c] === 1) && path.length < 4000) {
                    path.push(c);
                    branchOf[c] = branches.length;
                    c = down[c];
                }
                branches.push(path);
            }
            let removed = 0;
            branches.forEach((path, bi) => {
                if (path.length < 3)
                    return;
                let par = 0;
                for (const c of path) {
                    let hit = false;
                    const y = (c / W) | 0, x = c - y * W;
                    for (let dy = -2; dy <= 2 && !hit; dy++)
                        for (let dx = -2; dx <= 2 && !hit; dx++) {
                            if (!dx && !dy)
                                continue;
                            const yy = y + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            const j = yy * W + ((x + dx) % W + W) % W;
                            if (stream[j] && branchOf[j] !== bi && q[j] > q[c] * 1.5 && !(down[c] === j))
                                hit = true;
                        }
                    if (hit)
                        par++;
                }
                if (par > path.length * 0.6 && q[path[path.length - 1]] < mainQ) {
                    for (const c of path)
                        stream[c] = 0;
                    removed++;
                }
            });
            if (!removed)
                break;
        }
        // 剪掉过短的源头支流（迭代）
        const minLen = Math.max(3, Math.round(Math.min(W, H) * 0.0036));
        for (let it = 0; it < 6; it++) {
            const inc = incomingS();
            let removed = 0;
            for (let s = 0; s < N; s++) {
                if (!stream[s] || inc[s])
                    continue;
                const path = [];
                let c = s;
                while (c >= 0 && stream[c] && (c === s || inc[c] === 1) && path.length <= minLen) {
                    path.push(c);
                    c = down[c];
                }
                if (path.length < minLen && c >= 0 && stream[c]) {
                    for (const p of path)
                        stream[p] = 0;
                    removed++;
                }
            }
            if (!removed)
                break;
        }
        const drawnChannels = edits?.paths.length ? new Set() : null;
        // 手绘河道一定成河（不受谷地支撑与短支流剪枝影响）
        if (edits)
            for (const { cells, native } of edits.paths) {
                if (native) continue;
                for (const c of cells)
                    if (!ocean[c] && !lake[c] && !cut?.has(c) && down[c] >= 0) {
                        drawnChannels.add(c);
                        stream[c] = 1;
                    }
            }
        // 新添的泉水有时会让手绘末端以下的普通坡面也达到成河流量；这些段同样只输水。
        if (drawnChannels)
            for (const [cell, naturalFlow] of flowBeforeDraw)
                if (stream[cell] && naturalFlow < qth) drawnChannels.add(cell);
        // 沿流向闭合：任一河道格一路连到海、湖或终点
        { // 湖泊也参与闭合：大河穿湖而过不断流，外流湖都从出口接出河道（湖不再“只进不出”）；源头剪枝与并行抑制删掉的出湖河段在此补回
            const wetL = Uint8Array.from(lake);
            for (let k = 0; k < nOrd; k++) {
                const i = order[k], d = down[i];
                if (d < 0 || ocean[d] || cut?.has(d) || abandoned?.has(d))
                    continue;
                if (stream[i] || wetL[i]) {
                    if (lake[d])
                        wetL[d] = 1;
                    else {
                        if (!stream[d] && drawnChannels?.has(i)) drawnChannels.add(d);
                        stream[d] = 1;
                    }
                }
            }
            // 没有河流注入的 1～5 格内流小水洼不算湖（湿润平原上零散的“死水点”），只保留作为河流终点的尾闾湖
            const seen = new Uint8Array(N);
            for (let s0 = 0; s0 < N; s0++) {
                if (!lake[s0] || seen[s0])
                    continue;
                const c = [s0];
                seen[s0] = 1;
                for (let h = 0; h < c.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(c[h], k);
                        if (j >= 0 && lake[j] && !seen[j]) {
                            seen[j] = 1;
                            c.push(j);
                        }
                    }
                if (c.length >= 6 || authored && c.some(i => inputLakes[i] || kept?.[i] >= 2))
                    continue;
                let fed = false;
                for (const i of c)
                    for (let k = 0; k < 8 && !fed; k++) {
                        const j = nb(i, k);
                        if (j >= 0 && stream[j] && down[j] === i)
                            fed = true;
                    }
                if (!fed)
                    for (const i of c)
                        lake[i] = 0;
            }
        }
        // ---------- 5. 河段折线（在汇流点切开）与精确河口 ----------
        const bil = (A, x, y) => { let sx = x - 0.5, sy = Math.min(H - 1.001, Math.max(0, y - 0.5)); sx = ((sx % W) + W) % W; const x0 = sx | 0, tx = sx - x0, x1 = x0 + 1 === W ? 0 : x0 + 1, y0 = sy | 0, ty = sy - y0, y1 = Math.min(H - 1, y0 + 1); return (A[y0 * W + x0] * (1 - tx) + A[y0 * W + x1] * tx) * (1 - ty) + (A[y1 * W + x0] * (1 - tx) + A[y1 * W + x1] * tx) * ty; };
        const center = c => { const y = (c / W) | 0; return [c - y * W + 0.5, y + 0.5]; };
        // 在 first→last 线段上求 f=0 的交点（二分）
        function root(first, last, f) {
            let a = 0, b = 1, fa = f(first[0], first[1]);
            if (fa <= 0)
                return first;
            {
                let k = 1;
                while (k < 3 && f(first[0] + (last[0] - first[0]) * k, first[1] + (last[1] - first[1]) * k) > 0)
                    k += 0.25;
                last = [first[0] + (last[0] - first[0]) * k, first[1] + (last[1] - first[1]) * k];
            } /* 亚格网岸线可能比格心更靠外：沿流向延伸到真正入水 */
            for (let it = 0; it < 30; it++) {
                const m = (a + b) / 2, v = f(first[0] + (last[0] - first[0]) * m, first[1] + (last[1] - first[1]) * m);
                if (v > 0)
                    a = m;
                else
                    b = m;
            }
            const t = (a + b) / 2;
            return [first[0] + (last[0] - first[0]) * t, first[1] + (last[1] - first[1]) * t];
        }
        const lakeSoft = new Float32Array(N);
        if (!imported) { // 湖岸沿连续地表与水面的交线。
            const lvN = new Float32Array(N).fill(NaN);
            for (let i = 0; i < N; i++)
                if (lake[i])
                    lvN[i] = lakeLevel[i];
            for (let i = 0; i < N; i++)
                if (lake[i])
                    for (let k = 0; k < 8; k++) {
                        const j = nb(i, k);
                        if (j >= 0 && !lake[j] && !(lvN[j] >= lakeLevel[i]))
                            lvN[j] = lakeLevel[i];
                    }
            for (let i = 0; i < N; i++) {
                const L = lvN[i];
                if (L !== L) {
                    lakeSoft[i] = 0;
                    continue;
                }
                const v = 0.5 + 0.45 * Math.tanh((L - eD[i]) / 6);
                lakeSoft[i] = lake[i] ? Math.max(0.55, v) : Math.min(0.45, v);
            }
        }
        const lakeView = new Float32Array(N);
        if (imported) {
            for (let i = 0; i < N; i++)
                lakeSoft[i] = lakeView[i] = lake[i];
            G.Noise.bindTerrain(lakeSoft, imported);
            G.Noise.bindTerrain(lakeView, imported);
        }
        else
            lakeView.set(lakeSoft);
        const seaF = (x, y) => G.Noise.coastSurface(eD, W, H, x, y);
        const lakeF = (x, y) => !P.outlineLakes && inputLakes && bil(inputLakes, x, y) > 0 ? seaF(x, y) : 0.5 - G.Noise.surface(lakeSoft, W, H, x, y);
        const inc = incomingS();
        const lakeIn = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (lake[i] && down[i] >= 0 && stream[down[i]])
                lakeIn[down[i]] = 1;
        // 潮汐（第 8 题）：一颗大卫星潮差大，河口多成喇叭口三角湾、潮滩盐沼；无卫星或仅星环时潮差小，河口三角洲更发育
        const tide = { one: 1, many: 0.65, none: 0.2, ring: 0.2 }[cfg.moons] ?? 1;
        const reaches = [], meta = [], riverWraps = [], mouths = [], deltaCand = [];
        const vtx = (pts, p, c) => {
            (pts.cells ||= []).push(c);
            pts.push(p[0], p[1], q[c], annualOnly ? q[c] : qs[0][c], annualOnly ? q[c] : qs[1][c],
                annualOnly ? q[c] : qs[2][c], annualOnly ? q[c] : qs[3][c]);
        };
        // 湖泊出口与汇流点同为河段节点。出湖河段单独起笔，按流经的干流定级。
        // 河道擦过湖岸（两格中心连线掠过湖面）时在触水处入湖，下游从出水处另起一段，不再整段丢失
        const isNode = c => inc[c] !== 1 || lakeIn[c];
        // 曲线河（1.6.4）：画过的格按笔迹上的精确点出顶点，这些顶点记入 fixedV，之后不切角、不加蜿蜒——编辑成什么样，河就是什么样
        const exact = edits?.exact?.size ? edits.exact : null, fixedV = new Set();
        // 笔迹经过的陆上格一律照笔迹走：近海平面的低地上，显示岸线会冒出零星小水点，不能让河在那里断掉
        const spots = c => {
            const e = exact && !ocean[c] && !lake[c] ? exact.get(c) : null;
            if (!e)
                return [center(c)];
            const out = e.map(p => [p[0], p[1]]);
            for (const p of out)
                fixedV.add(p[0] + ',' + p[1]);
            return out;
        };
        // 下一格的入口：曲线河取笔迹进入该格的第一点（入海、入湖格要确实在水里才用），否则格心
        // 陆上格取 spots 的第一点，与从该格起笔的河段首点一致（汇流点共用顶点）
        const entry = (d, ref, wetAt) => {
            let pd;
            if (wetAt) {
                const e = exact ? exact.get(d) : null;
                pd = e && wetAt(e[0][0], e[0][1]) <= 0 ? [e[0][0], e[0][1]] : center(d);
            }
            else
                pd = spots(d)[0].slice();
            const fixed = fixedV.size && fixedV.has(pd[0] + ',' + pd[1]);
            pd[0] = ref[0] + (((pd[0] - ref[0]) + W / 2) % W + W) % W - W / 2;
            if (fixed)
                fixedV.add(pd[0] + ',' + pd[1]);
            return pd;
        };
        const restartFrom = new Map(), restartQ = [], begun = new Uint8Array(N);
        const traceReach = s => {
            begun[s] = 1;
            let pts = [], c = s, startCell = s, endKind = 'sink', endCell = -1;
            // 湖泊出口：从湖岸起笔
            if (restartFrom.has(s) && !lakeIn[s]) {
                const q1 = restartFrom.get(s), b = center(s);
                b[0] = q1[0] + (((b[0] - q1[0]) + W / 2) % W + W) % W - W / 2;
                vtx(pts, root(b, q1, lakeF), s);
            }
            else if (lakeIn[s]) {
                for (let k = 0; k < 8; k++) {
                    const j = nb(s, k);
                    if (j >= 0 && lake[j] && down[j] === s) {
                        const a = center(j), b = center(s);
                        b[0] = a[0] + (((b[0] - a[0]) + W / 2) % W + W) % W - W / 2;
                        vtx(pts, root(b, a, lakeF), s);
                        break;
                    }
                }
            }
            for (let guard = 0; guard < 20000; guard++) {
                const P = spots(c);
                let p = null;
                for (p of P) {
                if (pts.length && Math.abs(p[0] - pts[pts.length - 7]) > W / 2) { // 跨经度接缝：前段多画一格到接缝外（x 超出 0..W），后段从接缝另一侧的上一点起笔——两段在接缝处首尾相接，不再空出一格宽的竖条
                    const sh = p[0] < pts[pts.length - 7] ? W : -W, prev = pts.slice(-7);
                    prev.cells = [pts.cells.at(-1)];
                    if (pts.length >= 7) {
                        vtx(pts, [p[0] + sh, p[1]], c);
                    }
                    if (pts.length >= 14) {
                        riverWraps.push(reaches.length);
                        reaches.push(pts);
                        meta.push({ start: startCell, kind: 'wrap' });
                    }
                    if (fixedV.has(prev[0] + ',' + prev[1]))
                        fixedV.add((prev[0] - sh) + ',' + prev[1]);
                    if (fixedV.has(p[0] + ',' + p[1]))
                        fixedV.add((p[0] + sh) + ',' + p[1]);
                    prev[0] -= sh;
                    pts = prev;
                    startCell = -1;
                }
                vtx(pts, p, c);
                }
                const d = down[c];
                if (d < 0)
                    break;
                if (ocean[d] || lake[d]) { // 河口：地面 = 水面 的精确交点
                    const pd = entry(d, p, ocean[d] ? seaF : lakeF);
                    vtx(pts, root(p, pd, ocean[d] ? seaF : lakeF), c);
                    endKind = ocean[d] ? 'ocean' : 'lake';
                    endCell = d;
                    const mp = pts.slice(-7);
                    if (ocean[d] && q[c] > qth * 30)
                        mouths.push(p[0], p[1], q[c]);
                    if (ocean[d] && q[c] > qth * 30 * (0.45 + 0.75 * tide))
                        deltaCand.push({ x: mp[0], y: mp[1], dx: pd[0] - p[0], dy: pd[1] - p[1], q: q[c], cell: c });
                    break;
                }
                if (!stream[d])
                    break;
                if (!(exact && exact.has(c) && exact.has(d))) { // 两格中心之间若掠过水面（窄地峡、海湾），河流在第一处触水点入海，不横穿水面（照笔迹走的两格之间不查）
                    const pd = entry(d, p);
                    let hit = -1;
                    for (let t = 1; t <= 6; t++) {
                        const x = p[0] + (pd[0] - p[0]) * t / 6, y = p[1] + (pd[1] - p[1]) * t / 6;
                        if (G.Noise.coastSurface(eD, W, H, x, y) <= 0 || G.Noise.surface(lakeSoft, W, H, x, y) >= 0.5) {
                            hit = t;
                            break;
                        }
                    }
                    if (hit > 0) {
                        const q0 = [p[0] + (pd[0] - p[0]) * (hit - 1) / 6, p[1] + (pd[1] - p[1]) * (hit - 1) / 6], q1 = [p[0] + (pd[0] - p[0]) * hit / 6, p[1] + (pd[1] - p[1]) * hit / 6];
                        const sea = G.Noise.coastSurface(eD, W, H, q1[0], q1[1]) <= 0;
                        vtx(pts, root(q0, q1, sea ? seaF : lakeF), c);
                        endKind = sea ? 'ocean' : 'lake';
                        endCell = d;
                        if (!sea && !lake[d] && !ocean[d] && stream[d] && !isNode(d) && !begun[d] && !restartFrom.has(d)) {
                            restartFrom.set(d, q1);
                            restartQ.push(d);
                        }
                        break;
                    }
                }
                if (isNode(d)) {
                    const pd = entry(d, p);
                    vtx(pts, pd, d);
                    endKind = 'conf';
                    endCell = d;
                    break;
                } // 汇流点：共享顶点（跨接缝时取与本段同侧的副本，照样连上）
                c = d;
            }
            if (pts.length >= 14) {
                reaches.push(pts);
                meta.push({ start: startCell, kind: endKind, cell: endCell, fixedMouth: edits?.mouths.has(c) });
            }
        };
        for (let s = 0; s < N; s++)
            if (stream[s] && isNode(s))
                traceReach(s);
        for (let h = 0; h < restartQ.length; h++)
            if (!begun[restartQ[h]])
                traceReach(restartQ[h]);
        // ---------- 5b. 制图分级（原版 river_display：最长上游为主干，按长度分 世界/区域/地方/细部 四级） ----------
        const tiers = new Uint8Array(reaches.length).fill(3), stems = [];
        {
            const R = cfg.radius, nR = reaches.length, startIdx = new Map();
            meta.forEach((m, i) => { if (m.start >= 0 && !startIdx.has(m.start))
                startIdx.set(m.start, i); });
            const downR = new Int32Array(nR).fill(-1), lenKm = new Float64Array(nR), ink = new Float64Array(nR), yld = new Float64Array(nR);
            for (let i = 0; i < nR; i++) {
                const m = meta[i], L = reaches[i], n = L.length / 7;
                for (let k = 1; k < n; k++) {
                    const dx = L[k * 7] - L[k * 7 - 7], dy = L[k * 7 + 1] - L[k * 7 - 6], la = (90 - (L[k * 7 + 1] / H) * 180) * Math.PI / 180;
                    ink[i] += Math.hypot(dx, dy);
                    lenKm[i] += Math.hypot(dx * Math.cos(la), dy) * 2 * Math.PI * R / W;
                }
                for (let k = 0; k < n; k++)
                    yld[i] = Math.max(yld[i], L[k * 7 + 2]);
                if (m.kind === 'wrap')
                    downR[i] = i + 1 < nR && meta[i + 1].start === -1 ? i + 1 : -1;
                else if (m.kind === 'conf')
                    downR[i] = startIdx.has(m.cell) ? startIdx.get(m.cell) : -1;
                else if (m.kind === 'lake') {
                    let t = m.cell, g = 0;
                    while (t >= 0 && lake[t] && g++ < N)
                        t = down[t];
                    downR[i] = t >= 0 && startIdx.has(t) ? startIdx.get(t) : -1;
                }
                if (downR[i] === i)
                    downR[i] = -1;
            }
            const incoming = Array.from({ length: nR }, () => []);
            for (let i = 0; i < nR; i++)
                if (downR[i] >= 0)
                    incoming[downR[i]].push(i);
            const pend = incoming.map(a => a.length), queue = [], longest = Float64Array.from(lenKm), dom = new Int32Array(nR).fill(-1);
            for (let i = 0; i < nR; i++)
                if (!pend[i])
                    queue.push(i);
            for (let h = 0; h < queue.length; h++) {
                const i = queue[h];
                if (incoming[i].length) {
                    let best = -1;
                    for (const ch of incoming[i])
                        if (best < 0 || longest[ch] > longest[best] || (longest[ch] === longest[best] && yld[ch] > yld[best]))
                            best = ch;
                    dom[i] = best;
                    longest[i] += longest[best];
                }
                const t = downR[i];
                if (t >= 0 && --pend[t] === 0)
                    queue.push(t);
            }
            const circ = 2 * Math.PI * R, LIM = [[0.02, 1], [0.005, 2], [0.00125, Infinity]];
            const stack = [];
            for (let i = 0; i < nR; i++)
                if (downR[i] < 0)
                    stack.push([i, 1, 0]);
            const done = new Uint8Array(nR);
            while (stack.length) {
                let [i, depth, pt] = stack.pop();
                const stem = [];
                while (i >= 0 && !done[i]) {
                    stem.push(i);
                    done[i] = 1;
                    i = dom[i];
                }
                let phys = 0, pr = 0;
                for (const k of stem) {
                    phys += lenKm[k];
                    pr += ink[k];
                }
                let tier = 3;
                for (let t = 0; t < 3; t++)
                    if (depth <= LIM[t][1] && phys >= LIM[t][0] * circ && pr >= LIM[t][0] * W) {
                        tier = t;
                        break;
                    }
                tier = Math.max(tier, pt);
                if (stem.length)
                    stems.push({ r: stem, tier, km: Math.round(phys), mouth: meta[stem[0]].kind });
                for (const k of stem) {
                    tiers[k] = tier;
                    for (const ch of incoming[k])
                        if (ch !== dom[k])
                            stack.push([ch, depth + 1, tier]);
                }
            }
        }
        // ---------- 6. 平滑 + 蜿蜒（端点固定、两端收为零、不入水） ----------
        const bendScale = Math.max(0.85, Math.min(1.6, W / 900));
        const wet = (x, y) => G.Noise.coastSurface(eD, W, H, x, y) <= 0 || G.Noise.surface(lakeSoft, W, H, x, y) >= 0.5;
        const out = [], outCells = [], guide = [], offs = [0];
        for (const L of reaches) {
            let pts = L, cells = L.cells, fx = null;
            if (fixedV.size) { // 曲线河的顶点：原样保留
                fx = new Uint8Array(L.length / 7);
                let any = 0;
                for (let k = 0; k < fx.length; k++)
                    any |= fx[k] = fixedV.has(L[k * 7] + ',' + L[k * 7 + 1]) ? 1 : 0;
                if (!any)
                    fx = null;
            }
            for (let it = 0; it < 2; it++) {
                const n = pts.length / 7, np = [], nf = [], nc = [];
                const put = (k, f) => {
                    for (let c = 0; c < 7; c++)
                        np.push(pts[k * 7 + c]);
                    nf.push(f);
                    nc.push(cells[k]);
                };
                put(0, fx ? fx[0] : 0);
                for (let k = 0; k < n - 1; k++) {
                    if (fx && fx[k] && fx[k + 1]) { // 两端都是笔迹点：不切角
                        if (k > 0 && !(fx[k - 1] && fx[k]))
                            put(k, 1);
                        if (k + 1 < n - 1)
                            put(k + 1, 1);
                        continue;
                    }
                  for (const t of [0.25, 0.75]) {
                    const start = np.length;
                    for (let c = 0; c < 7; c++) {
                      np.push(pts[k * 7 + c] * (1 - t) + pts[(k + 1) * 7 + c] * t);
                    }
                    // 只退回本段较近的原顶点，避免在河曲贴近岸线时全河扫描。
                    if (wet(np[start], np[start + 1])) {
                      const source = (t < 0.5 ? k : k + 1) * 7;
                      np[start] = pts[source];
                      np[start + 1] = pts[source + 1];
                    }
                    nf.push(0);
                    nc.push(cells[t < 0.5 ? k : k + 1]);
                  }
                }
                put(n - 1, fx ? fx[n - 1] : 0);
                pts = np;
                cells = nc;
                if (fx)
                    fx = Uint8Array.from(nf);
            }
            const n = pts.length / 7;
            // 离笔迹点越近蜿蜒越弱，接上曲线河时不起折
            let near = null;
            if (fx) {
                near = new Float64Array(n).fill(1e9);
                for (let k = 0, last = -1e9; k < n; k++) {
                    if (fx[k])
                        last = k;
                    near[k] = k - last;
                }
                for (let k = n - 1, last = 1e9; k >= 0; k--) {
                    if (fx[k])
                        last = k;
                    near[k] = Math.min(near[k], last - k);
                }
            }
          for (let k = 0; k < n; k++) guide.push(pts[k * 7], pts[k * 7 + 1]);
          const phase = bendPhase(cfg.seed, pts[0], pts[1]);
          let distance = 0, prevX = pts[0], prevY = pts[1];
          for (let k = 1; k < n - 1; k++) {
            const j = k * 7, x = pts[j], y = pts[j + 1];
            distance += Math.hypot(x - prevX, y - prevY);
            const tx = pts[j + 7] - prevX, ty = pts[j + 8] - prevY;
            prevX = x;
            prevY = y;
            if (fx?.[k]) continue;
            const norm = Math.hypot(tx, ty);
            if (norm < 1e-6) continue;
            let cx = Math.floor(x) % W;
            if (cx < 0) cx += W;
            const cell = Math.max(0, Math.min(H - 1, Math.floor(y))) * W + cx;
            const downstream = down[cell];
            const drop = downstream >= 0 ? Math.abs(eD[cell] - eD[downstream]) : 0;
            const freedom = 0.16 + 0.77 / (1 + drop / lowGrade);
            const taper = Math.min(1, k / 7, (n - 1 - k) / 7, near ? near[k] / 7 : 1);
            const offset = riverBend(distance / bendScale, phase) * freedom * taper;
            const nx = x - ty / norm * offset, ny = y + tx / norm * offset;
            if (ny < 0 || ny >= H || wet(nx, ny)) continue;
            // 保持河道在谷底，尤其是两侧很陡、河床本身平坦的山谷。
            if (bil(eD, nx, ny) > bil(eD, x, y) + lowGrade) continue;
            pts[j] = nx;
            pts[j + 1] = ny;
          }
            for (const v of pts) out.push(v);
            for (const c of cells) outCells.push(c);
            offs.push(out.length / 7);
        }
        constrainRiverBends(out, guide, offs, 7, W);
        // 汇入湖泊出口的支流：出湖河段从湖岸起笔，平滑后经过出口格的位置已不在格心，支流末端贴到出湖河段上（不留缝）
        {
            const first = new Map();
            meta.forEach((m, i) => { if (m.start >= 0 && lakeIn[m.start] && !first.has(m.start))
                first.set(m.start, i); });
            meta.forEach((m, i) => {
                if (m.kind !== 'conf' || !first.has(m.cell))
                    return;
                const t = first.get(m.cell), c0 = center(m.cell), e0 = offs[i + 1] - 1;
                let best = -1, bd = Infinity;
                for (let k = offs[t]; k < Math.min(offs[t + 1], offs[t] + 12); k++) {
                    let dx = out[k * 7] - c0[0];
                    dx -= Math.round(dx / W) * W;
                    const d = Math.hypot(dx, out[k * 7 + 1] - c0[1]);
                    if (d < bd) {
                        bd = d;
                        best = k;
                    }
                }
                if (best >= 0) {
                    let x = out[best * 7];
                    x += Math.round((out[e0 * 7] - x) / W) * W;
                    out[e0 * 7] = x;
                    out[e0 * 7 + 1] = out[best * 7 + 1];
                }
            });
        }
        // ---------- 7. 河口三角洲（原版地貌符号：三角洲平原 + 水下三角洲沉积前缘，面状表达，不画分汊） ----------
        const deltas = [], plume = new Float32Array(N), wetland = new Uint8Array(N), deltaPlain = new Uint8Array(N);
        deltaCand.sort((a, b) => b.q - a.q);
        for (const D of deltaCand) {
            if (e[D.cell] > 80)
                continue; // 只在低平海岸成三角洲
            if (deltas.some(o => Math.hypot(o.x - D.x, o.y - D.y) < 7))
                continue;
            const l = Math.hypot(D.dx, D.dy) || 1, ux = D.dx / l, uy = D.dy / l;
            const size = Math.min(5, 1.6 + 0.9 * Math.log10(D.q / qth));
            deltas.push({ x: D.x, y: D.y, ux, uy, size, q: D.q });
            const R = Math.ceil(size * 2.6), cy = Math.round(D.y - 0.5), cx = Math.round(D.x - 0.5);
            for (let oy = -R; oy <= R; oy++)
                for (let ox = -R; ox <= R; ox++) {
                    const yy = cy + oy;
                    if (yy < 0 || yy >= H)
                        continue;
                    const j = yy * W + ((cx + ox) % W + W) % W;
                    const along = ox * ux + oy * uy, across = Math.abs(-ox * uy + oy * ux), dist = Math.hypot(ox, oy);
                    if (ocean[j]) {
                        if (along > -0.3 && e[j] > -300 && across < size * 0.5 + along * 0.9) {
                            const v = Math.max(0, 1 - dist / (size * 2.3));
                            if (v > plume[j])
                                plume[j] = v;
                        }
                    }
                    else if (!lake[j] && (e[j] < 60 || (e[j] < 160 && dist < size)) && along <= 0.6 && along > -size * 1.6 && across < size * 0.3 + (along + size * 1.6) * 0.55)
                        deltaPlain[j] = 1;
                }
        }
        // ---------- 8. 湿地：低平、排水不畅、近河湖或多雨 ----------
        {
            const nearW = new Uint8Array(N); // 2 格内有河道或湖
            for (let i = 0; i < N; i++)
                if (stream[i] || lake[i]) {
                    const y = (i / W) | 0, x = i - y * W;
                    const riverFed = stream[i] && q[i] >= mainQ && qs.length && qs.some(season => season[i] > 1.25 * q[i]);
                    for (let dy = -2; dy <= 2; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -2; dx <= 2; dx++)
                            {
                                const n = yy * W + ((x + dx) % W + W) % W;
                                nearW[n] = Math.max(nearW[n], riverFed && Math.abs(dx) + Math.abs(dy) <= 1 ? 2 : 1);
                            }
                    }
                }
            for (let i = 0; i < N; i++) {
                if (ocean[i] || lake[i] || wetland[i] || deltaPlain[i])
                    continue;
                const kp = Cl.koppen ? Cl.koppen[i] : 255;
                if (kp >= 3 && kp <= 6 && nearW[i] !== 2) continue;
                const h = e[i];
                if (h > 220)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                let rel = 0;
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(i, k);
                    if (j >= 0)
                        rel = Math.max(rel, Math.abs(e[j] - h));
                }
                const flat = rel < 28 || flatDist[i] > 0;
                const p = Cl.Pann[i], t = Cl.Tann[i];
                if (flat && (nearW[i] === 2 || (nearW[i] && (p > 620 || Cl.wetStress[i] > 155)) || p > 1400) && t > -6 && (filled[i] - h > 0.5 || h < 60 || (nearW[i] && rel < 14)))
                    wetland[i] = 1;
                void x;
            }
            // 潮滩盐沼：潮差越大，低平海岸越多
            if (tide > 0.3) {
                const tr = G.Noise.simplex2(cfg.seed + 777 * 3);
                for (let i = 0; i < N; i++) {
                    if (ocean[i] || lake[i] || wetland[i] || e[i] > 12)
                        continue;
                    let coast = false;
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(i, k);
                        if (j >= 0 && ocean[j]) {
                            coast = true;
                            break;
                        }
                    }
                    if (!coast)
                        continue;
                    const y = (i / W) | 0, x = i - y * W;
                    if (tr(x * 0.08, y * 0.08) * 0.5 + 0.5 < 0.25 + 0.45 * tide)
                        wetland[i] = 1;
                }
            }
            const seen = new Uint8Array(N);
            for (let s0 = 0; s0 < N; s0++) {
                if (!wetland[s0] || seen[s0])
                    continue;
                const comp = [s0];
                seen[s0] = 1;
                for (let h = 0; h < comp.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(comp[h], k);
                        if (j >= 0 && wetland[j] && !seen[j]) {
                            seen[j] = 1;
                            comp.push(j);
                        }
                    }
                if (comp.length < 8)
                    for (const i of comp)
                        wetland[i] = 0;
            }
        }
        // 面状地貌的平滑场（两次 3×3 盒滤波，边界圆顺、不成方块）
        const soft = (M) => {
            let A = Float32Array.from(M, v => v ? 1 : 0);
            for (let it = 0; it < 2; it++) {
                const B = new Float32Array(N);
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let sum = 0, n = 0;
                        for (let dy = -1; dy <= 1; dy++) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -1; dx <= 1; dx++) {
                                sum += A[yy * W + ((x + dx) % W + W) % W];
                                n++;
                            }
                        }
                        B[y * W + x] = sum / n;
                    }
                A = B;
            }
            return A;
        };
        const wetSoft = soft(wetland), deltaSoft = soft(deltaPlain);
        // ---------- 9. 小型湖泊（亚网格，矢量绘制）：冰蚀湖区、河漫滩牛轭湖、湿润小洼地、湿地水塘 ----------
        // 每项 [x, y, 半径(格), 种子, 层级]：层级 1 = 区域级起显示，2 = 地方级起显示
        const small = [];
        if (!surveyed) {
            const rr = G.Noise.mulberry32(cfg.seed + 4040), nL = G.Noise.simplex2(cfg.seed + 4041), lf = cfg.lakeFactor || 1;
            const okAt = (x, y, r) => { for (let k = 0; k < 8; k++) {
                const a = k / 8 * 6.283, px = x + Math.cos(a) * r * 1.2, py = y + Math.sin(a) * r * 1.2;
                const yy = Math.min(H - 1, Math.max(0, py | 0)), xx = ((px | 0) % W + W) % W, j = yy * W + xx;
                if (e[j] <= 3 || lake[j] || locked && locked[j] || stream[j] && q[j] > qth * 3)
                    return false;
            } return true; };
            const occ = new Set(), cellKey = (x, y) => ((y / 1.5) | 0) * 100000 + ((x / 1.5) | 0);
            const placed = new Map(), gk = (gx, gy) => gy * 100000 + gx; // 已放小湖的空间网格：小湖之间必须留出间距，不互相重叠（否则像“湖中湖”）
            const clear = (x, y, r) => { const gx = Math.floor(x / 2), gy = Math.floor(y / 2); for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const L = placed.get(gk(((gx + dx) % (W >> 1) + (W >> 1)) % (W >> 1), gy + dy));
                    if (L)
                        for (const o of L) {
                            let ddx = Math.abs(o[0] - x);
                            ddx = Math.min(ddx, W - ddx);
                            if (Math.hypot(ddx, o[1] - y) < (o[2] + r) * 1.6 + 0.25)
                                return false;
                        }
                } return true; };
            const add = (x, y, r, tier) => { const key = cellKey(x, y); if (occ.has(key) || !okAt(x, y, r) || !clear(x, y, r))
                return; occ.add(key); const g = gk(Math.floor(x / 2) % (W >> 1), Math.floor(y / 2)); (placed.get(g) || placed.set(g, []).get(g)).push([x, y, r]); small.push(x, y, r, (rr() * 1e6) | 0, tier); };
            for (let i = 0; i < N; i += 1) {
                if (ocean[i] || lake[i] || locked && locked[i])
                    continue;
                const y = (i / W) | 0, x = i - y * W, t = Cl.Tann[i], p = Cl.Pann[i], h = e[i];
                {
                    let nearLake = false;
                    for (let dy = -2; dy <= 2 && !nearLake; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -2; dx <= 2; dx++) {
                            const j = yy * W + ((x + dx) % W + W) % W;
                            if (lake[j] || ocean[j]) {
                                nearLake = true;
                                break;
                            }
                        }
                    }
                    if (nearLake)
                        continue;
                } // 不放在大湖的湖心岛上
                if (Cl.snow[i] === 2)
                    continue;
                let rel = 0;
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(i, k);
                    if (j >= 0)
                        rel = Math.max(rel, Math.abs(e[j] - h));
                }
                let dens = 0, rMax = 0.35;
                // 冰蚀湖区：凉而湿、低平（芬兰、加拿大地盾）——斑块状分布
                if (t > -9 && t < 7 && p > 350 && h < 700 && rel < 90) {
                    const patch = nL(x * 0.06, y * 0.06) * 0.5 + 0.5;
                    dens = Math.max(dens, 0.85 * patch * patch * Math.min(1, (p - 350) / 300));
                    rMax = 0.62;
                }
                // 河漫滩牛轭湖：大河两侧低平处
                if (q[i] > qth * 25 && rel < 40 && h < 500 && p > 400)
                    dens = Math.max(dens, 0.12);
                // 湿地水塘
                if (wetland[i])
                    dens = Math.max(dens, 0.1);
                dens *= lf * 1.6;
                if (dens <= 0 || rr() > dens)
                    continue;
                const r = 0.07 + rr() * rr() * (rMax - 0.07);
                add(x + 0.2 + rr() * 0.6, y + 0.2 + rr() * 0.6, r, r > 0.22 ? 1 : 2);
            }
        }
        const termLake = new Uint8Array(N);
        meta.forEach((m, k) => { if (m.kind === 'lake' && m.cell >= 0 && lake[m.cell]) {
            if (tiers[k] <= 2)
                termLake[m.cell] = 1;
            else if (!termLake[m.cell])
                termLake[m.cell] = 2;
        } });
        const basinOutlets = topB.map(([cell, weightedArea]) => {
            const kind = ocean[down[cell]] ? 'ocean' : lake[cell] ? 'lake' : 'inland';
            return { cell, kind, areaKm2: Math.round(weightedArea / mmKm2PerYear) };
        });
        const lakeSize = new Uint16Array(N), seenLake = new Uint8Array(N);
        let landArea = 0, lakeArea = 0;
        for (let i = 0; i < N; i++) {
            const area = cellA[(i / W) | 0];
            if (lake[i] || eD[i] > 0)
                landArea += area;
            if (!lake[i])
                continue;
            lakeArea += area;
            if (seenLake[i])
                continue;
            const cells = [i];
            seenLake[i] = 1;
            for (let h = 0; h < cells.length; h++)
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(cells[h], k);
                    if (j >= 0 && lake[j] && !seenLake[j]) {
                        seenLake[j] = 1;
                        cells.push(j);
                    }
                }
            // Keep a lake at the zoom level of the river that feeds it.
            const keep = cells.some(j => termLake[j] === 1), fed = cells.some(j => termLake[j] === 2);
            const size = keep ? 65535 : Math.min(65535, fed ? Math.max(8, cells.length) : cells.length);
            for (const j of cells)
                lakeSize[j] = size;
        }
        // ---------- 10. 显示地表与水系对齐（湖面、出口河谷、封闭洼地） ----------
        // 汇流只在副本上下切、填洼，显示地表若原样保留，湖边会露出一圈比湖面还低的湖床（双线性插值把湖底带到岸上，形成绿色洼环与一圈圈闭合等高线），
        // 未成湖的洼地成了“坑”，河流也像是翻过山脊流出。这里把显示地表改成与水系一致：
        //  1) 湖面格取湖面高度：岸边插值不再掉进湖底；缩小时隐藏的小湖显示为与湖面齐平的低地；
        //  2) 沿外流湖出口与已成河的干地下切线开出 V 形河谷，让显示的河道沿谷地流下；
        //  3) 其余封闭洼地以湖面、海洋为出口填平到溢出高度（泥沙充填的平地），河流经溢出口流出，与汇流一致。
        let dispElev = imported && imported.faithful && !editorTerrain && !authored ? eD : null;
        if (lakeSource?.preserveRelief) {
            dispElev = Float32Array.from(lakeSource.surface);
            for (let i = 0; i < N; i++) {
                if (lake[i] && !lakeSource.lake[i]) dispElev[i] = Math.max(0.5, lakeLevel[i]);
                if (!lake[i] && lakeSource.lake[i]) dispElev[i] = eD[i];
            }
        }
        if (!dispElev) {
            const disp = Float32Array.from(eD), isW = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                if (ocean[i]) {
                    isW[i] = 1;
                    continue;
                }
                if (lake[i]) {
                    if (lakeLevel[i] > 0)
                        disp[i] = Math.max(0.5, lakeLevel[i]);
                    if (lakeLevel[i] > 0 || inputLakes?.[i])
                        isW[i] = 1;
                }
                else if (!cfg.authoredPresent && stream[i] && !drawnChannels?.has(i) && e[i] < eD[i])
                    breach.add(i);
            }
            const RB = 2.5;
            for (const x of breach) {
                const base = Math.max(0.5, e[x]), cut = eD[x] - base;
                if (!(cut > 0))
                    continue;
                const y = (x / W) | 0, xx = x - y * W;
                // Give the smoothed river a continuous valley floor across diagonal steps.
                const floorWidth = stream[x] && !drawnChannels?.has(x) ? 1.35 : 0;
                for (let dy = -2; dy <= 2; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= H)
                        continue;
                    for (let dx = -2; dx <= 2; dx++) {
                        const j = yy * W + ((xx + dx) % W + W) % W;
                        if (isW[j] || locked?.[j])
                            continue;
                        const t = Math.max(0, (Math.hypot(dx, dy) - floorWidth) / (RB - floorWidth));
                        if (t > 1)
                            continue;
                        const v = base + (eD[j] - base) * t * t;
                        if (v < disp[j])
                            disp[j] = Math.max(0.5, v);
                    }
                }
            }
            if (lakeSource) {
                // Carry the visible base relief through the same displacement as the brush.
                // The drainage surface was already filled above; dry hand-drawn hollows
                // remain hollows on the map. Preserve actual lake surfaces and outlet cuts.
                for (let i = 0; i < N; i++) {
                    if (isW[i])
                        continue;
                    const surface = lakeSource.lake[i] ? eD[i] :
                        G.TerrainImport.editedDisplay(lakeSource.before[i], eD[i], lakeSource.surface[i], false, false);
                    disp[i] = disp[i] < eD[i] ? Math.min(disp[i], surface) : surface;
                }
            }
            else if (!editorTerrain) {
                const hp = new Heap(1 << 16), done = new Uint8Array(N);
                for (let i = 0; i < N; i++) {
                    const y = (i / W) | 0;
                    if (isW[i] || y === 0 || y === H - 1) {
                        done[i] = 1;
                        if (!ocean[i] || hasLandNb(i))
                            hp.push(i, disp[i]);
                    }
                }
                while (hp.n) {
                    const i = hp.pop(), fi = disp[i];
                    for (let k = 0; k < 8; k++) {
                        const j = nb(i, k);
                        if (j < 0 || done[j])
                            continue;
                        done[j] = 1;
                        if (disp[j] < fi + 0.01)
                            disp[j] = fi + 0.01;
                        hp.push(j, disp[j]);
                    }
                }
            }
            dispElev = disp;
        } // 只用于显示设色、晕渲与等高线：推演（城市、国家、地名）仍用原地表，同一种子推演结果不变
        if (inputLakes) {
            for (let i = 0; i < N; i++) {
                if (locked && locked[i] && !(authored && lake[i]))
                    dispElev[i] = eD[i];
                if (inputLakes[i])
                    lakeSize[i] = 65535;
            }
            if (imported && !imported.editor)
                G.Noise.bindTerrain(dispElev, imported);
        }
        // ---------- 11. 显示湖岸：湖岸沿湖面高度的等高线 ----------
        // lakeRel：相对湖面的高度（陆上 = 显示地表 − 最近湖面，湖内为负）。与海洋近岸陆架同理，岸边湖格的“水深”取相邻陆地高出湖面的平均值（2–60 m），
        // 湖岸零线因此落在两格之间、随岸坡陡缓偏移；渲染时与海岸共用 coastSurface（tanh 压缩 + 三次插值 + 零线附近的格下小岬小湾），
        // 再把近岸陆地按岸坡包络收口到湖面高度——湖岸就是湖面那条等高线，色带、晕渲与等高线都绕湖而行，不再被湖岸截断。
        // 同生湖（湖底齐平在 1 m）不再显示成按格子描出的圆角方块。只用于显示：推演仍按 lakeSoft，同一种子的河流、城市、国名不变。
        let lakeRel = null, lakeLv = null, lakeNear = null;
        if (!imported || authored && inputLakes.some((v, i) => v && (cfg.authoredPresent || P.outlineLakes || eD[i] <= 0))) {
            ({ lakeRel, lakeLv, lakeNear } = lakeGeometry(W, H, eD, dispElev, lake, lakeLevel, ocean, authored ? inputLakes : null, bedShift, nb));
            // 旧的 0–1 湖面场（政区、道路、通行判断按格读取）改由同一湖岸导出，与显示一致
            for (let i = 0; i < N; i++) {
                const v = 0.5 - 0.5 * Math.tanh(lakeRel[i] / 25);
                lakeView[i] = lake[i] ? Math.max(0.55, v) : Math.min(0.45, v);
            }
            bindLakeGeometry(lakeRel); // 显示湖岸的域扭曲：湖岸不再沿格子走（海岸不扭曲：城市、港口、河口都按推演海岸落位）
        }
        // 只在成河的格点计算。作物在暖季越缺水，这一季的实际河水在可靠度中权重就越大。
        const irrigationReliability = annualOnly ? null : new Uint8Array(N);
        if (irrigationReliability) {
            for (let i = 0; i < N; i++) {
                if (ocean[i] || lake[i] || q[i] < qth * 0.5) continue;
                let weight = 0, available = 0;
                for (let s = 0; s < 4; s++) {
                    const t = Cl.Ts[s][i] - 0.0065 * Math.max(0, eD[i]);
                    const growing = Math.max(0, Math.min(1, (t - 1) / 13));
                    const deficit = Math.max(0, Math.max(40, 65 + 5.5 * t) - Cl.Ps[s][i]) * growing;
                    weight += deficit;
                    available += deficit * Math.min(1, qs[s][i] / q[i]);
                }
                irrigationReliability[i] = Math.round(255 * (weight > 0 ? available / weight : 1));
            }
        }
        return {
            drawnChannels, riverWidthsByCell, riverEditsByCell, riverVertexWidths, nativeRiverWidths, irrigationReliability,
            smallLakes: Float32Array.from(small), lakeSize, lakeSoft, lakeView, dispElev, lakeRel, lakeLv, lakeNear, lakeBedShift: bedShift,
            deltas, plume, wetland, wetSoft, deltaSoft, filled,
            down, lake, q, basinId, basinCount: topB.length, basinOutlets, lakeLandShare: landArea ? lakeArea / landArea : 0, qth,
            rejectedRiverEdits: edits?.rejected || [],
            rivers: { pts: Float32Array.from(out), cells: Int32Array.from(outCells), offs: Int32Array.from(offs), tiers, stems,
                outlets: Int32Array.from(meta, m => m.cell ?? -1), ends: Uint8Array.from(meta, m => ({ ocean: 1, lake: 2, conf: 3 })[m.kind] || 0),
                fixedMouths: edits ? Uint8Array.from(meta, m => +!!m.fixedMouth) : null }, riverWraps,
            mouths, order: null, referenceDischarge: surveyed ? qs : null
        };
    }
    // Metres on the ground; the symbol stays legible at atlas scale.
    function riverWidthPixels(metres, metresPerPixel) {
        return Math.max(metres / metresPerPixel, 0.55 + 0.84 * Math.log1p(metres / 25));
    }
    G.Hydro = { riverWidthPixels, riverVertexKey, riverCutCells, riverSourceKey, uniqueRiverEdits, simulate, runoffSeasons, riverBend, bendPhase, riverTerrain, constrainRiverBends, simpleRiverGuide, Heap, mountainLakeSurface, bindLakeGeometry, authoredLakeSpills, authoredLakePreview, bindPriorityFlood, bindPriorityFloodFallback, floodToOutlets, floodToOutletsMasked, bindRunoff, bindRunoffFallback, accumulateRunoff };
})(typeof self !== 'undefined' ? self : this);
