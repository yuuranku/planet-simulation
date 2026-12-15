/* On-demand overland A* on the unchanged full physical raster.
 * Navigation owns transport speeds and world-day conversion; this module only
 * supplies terrain/gradient measurements and minimizes that shared day cost.
 */
(function (G: any) {
    'use strict';
    // Relative ground resistance: ice, tundra, taiga, grassland, broadleaf forest,
    // temperate rainforest, scrub, cool/hot desert, savanna, seasonal/rain forest, alpine.
    const GROUND = [3, 1.6, 1.8, 1, 1.6, 2, 1.35, 1.5, 1.65, 1.15, 1.8, 2.2, 1.8];
    const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
    // Require agreement across the physical cell, interpolated elevation and
    // the detailed bank's clearance. The displayed shore lies in that envelope.
    function surface(P: any, Hy: any, landAllowed?: any) {
        const { W, H, elev } = P, lake = Hy.lake, lv = Hy.lakeView || Hy.lakeSoft || lake, rel = Hy.lakeRel;
        const wrap = (x: number) => ((x % W) + W) % W;
        const index = (x: number, y: number) => Math.floor(y) * W + (x >= 0 && x < W ? Math.floor(x) : wrap(Math.floor(x)));
        const physical = (i: number) => lake[i] ? 2 : elev[i] > 0 ? (landAllowed && !landAllowed(i) ? 3 : 0) : 1;
        const uniform = new Uint8Array(W * H);
        // 路径通常沿海，离湖很远。湖面插值及岸线扭曲的取样区全为同一干地值时，
        // 湖岸判定恒为干地。把该事实存到已有的岸格标记，海岸细节照常逐点判定。
        // 7×7 覆盖四个双线性格点及其两轮 3×3 平滑，符号一致时扭曲幅度为零。
        function noLake(cx: number, cy: number) {
            const field=rel || lv, empty=rel ? 300 : 0;
            for(let dy=-3;dy<=3;dy++) {
                const row=Math.max(0,Math.min(H-1,cy+dy))*W;
                for(let dx=-3;dx<=3;dx++)if(field[row+wrap(cx+dx)]!==empty)return false;
            }
            return true;
        }
        function medium(x: number, y: number) {
            if (y < 0 || y >= H)
                return -1;
            const i = index(x, y), m = physical(i);
            if (m === 3)
                return 3;
            if (!uniform[i]) {
                uniform[i] = 1;
                const cx = i % W, cy = Math.floor(i / W);
                for (let dy = -2; dy <= 2 && uniform[i] === 1; dy++) {
                    const row = Math.max(0, Math.min(H - 1, cy + dy)) * W;
                    for (let dx = -2; dx <= 2; dx++)
                        if (physical(row + wrap(cx + dx)) !== m) {
                            uniform[i] = 2;
                            break;
                        }
                }
                if (uniform[i] === 2 && noLake(cx,cy)) uniform[i] = 3;
            }
            if (uniform[i] === 1)
                return m;
            const sx = wrap(x - .5), sy = Math.max(0, Math.min(H - 1, y - .5));
            const xi = Math.floor(sx), yi = Math.floor(sy), xj = (xi + 1) % W, yj = Math.min(H - 1, yi + 1);
            const tx = sx - xi, ty = sy - yi, a = yi * W, b = yj * W;
            const bil = (field: any) => (field[a + xi] * (1 - tx) + field[a + xj] * tx) * (1 - ty) + (field[b + xi] * (1 - tx) + field[b + xj] * tx) * ty;
            const checkLake = uniform[i] === 2;
            const overviewLake = checkLake && (rel ? bil(rel) < 0 : bil(lv) > .5);
            if ((overviewLake ? 2 : bil(elev) > 0 ? 0 : 1) !== m) return -1;
            if (checkLake) {
                const detailLake = rel ? G.Noise.coastClearance(rel, W, H, x, y) < 0 : G.Noise.surfaceRaw(lv, W, H, x, y) > .5;
                if (detailLake || m === 2) return detailLake && m === 2 ? 2 : -1;
            }
            return (G.Noise.coastClearance(elev, W, H, x, y) > 0 ? 0 : 1) === m ? m : -1;
        }
        const delta = (x: number) => x - Math.round(x / W) * W;
        function segment(ax: number, ay: number, bx: number, by: number, m: number) {
            if (medium(ax, ay) !== m || medium(bx, by) !== m)
                return false;
            const dx = delta(bx - ax), dy = by - ay, length = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(length * 32));
            let x = Math.floor(ax), y = Math.floor(ay);
            const sx = Math.sign(dx), sy = Math.sign(dy), tx = Math.floor(ax + dx), ty = Math.floor(by);
            if (uniform[index(ax, ay)] === 1 && Math.abs(tx - x) <= 1 && Math.abs(ty - y) <= 1)
                return true;
            // Visit every physical cell cut by the chord, including both flanks of a
            // diagonal corner. A needle-thin wet crossing can fall between samples.
            const cellOK = (xx: number, yy: number) => yy >= 0 && yy < H && physical(yy * W + wrap(xx)) === m;
            const stepX = dx ? 1 / Math.abs(dx) : Infinity, stepY = dy ? 1 / Math.abs(dy) : Infinity;
            let nextX = dx ? (sx > 0 ? x + 1 - ax : ax - x) * stepX : Infinity;
            let nextY = dy ? (sy > 0 ? y + 1 - ay : ay - y) * stepY : Infinity;
            while (x !== tx || y !== ty) {
                const crossX = x !== tx && (y === ty || nextX <= nextY + 1e-12);
                const crossY = y !== ty && (x === tx || nextY <= nextX + 1e-12);
                if (crossX && crossY && (!cellOK(x + sx, y) || !cellOK(x, y + sy)))
                    return false;
                if (crossX) {
                    x += sx;
                    nextX += stepX;
                }
                if (crossY) {
                    y += sy;
                    nextY += stepY;
                }
                if (!cellOK(x, y))
                    return false;
            }
            // Leave a small subcell clearance on both sides of the centreline.
            // A smoothed curve tangent to a bay can graze the bank between samples.
            const nx = length ? -.035 * dy / length : 0, ny = length ? .035 * dx / length : 0;
            for (let k = 0; k <= n; k++) {
                const px = ax + dx * k / n, py = ay + dy * k / n;
                if (medium(px, py) !== m)
                    return false;
                if (uniform[index(px, py)] >= 2 && (medium(px + nx, py + ny) !== m || medium(px - nx, py - ny) !== m))
                    return false;
            }
            return true;
        }
        // A berth may leave dry ground only at its own harbour. The connector is
        // short and can enter its water body once; crossing another bank is invalid.
        function berth(ax: number, ay: number, bx: number, by: number, m: number) {
            const dx = delta(bx - ax), dy = by - ay, len = Math.hypot(dx, dy);
            if (len > 3 || medium(ax, ay) === m || medium(bx, by) !== m)
                return false;
            const n = Math.max(1, Math.ceil(len * 16));
            let afloat = false;
            for (let k = 0; k <= n; k++) {
                const v = medium(ax + dx * k / n, ay + dy * k / n);
                if (v === m)
                    afloat = true;
                else if (afloat || (v !== 0 && v !== -1) || len * k / n > 1.6)
                    return false;
            }
            return true;
        }
        return { medium, segment, berth };
    }
    function create(world: any) {
        const { P, Cl, Hy, cfg } = world;
        const { W, H, elev } = P, N = W * H, radius = cfg.radius, biome = (world._soloBackup?.biome?.[0]?.[0]) || Cl.biome, lake = Hy.lake;
        if (!Number.isInteger(W) || W < 2 || !Number.isInteger(H) || H < 2 || !(radius > 0) || elev.length !== N || biome.length !== N || lake.length !== N)
            throw Error('越野寻路缺少完整物理网格');
        const wrap = (x: number) => ((x % W) + W) % W, cell = (x: number, y: number) => y * W + wrap(x);
        const point = (p: any) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.y >= 0 && p.y < H ? { x: wrap(p.x), y: p.y, i: cell(Math.floor(p.x), Math.floor(p.y)) } : null;
        const hardDry = (i: number) => i >= 0 && i < N && Number.isFinite(elev[i]) && elev[i] > 0 && !lake[i];
        const center = (i: number) => ({ x: i % W + .5, y: Math.floor(i / W) + .5 });
        let pass: any, edgeKnown: any, edgeDry: any;
        function passability() { if (!pass) {
            pass = new Uint8Array(N);
            edgeKnown = new Uint8Array(N);
            edgeDry = new Uint8Array(N);
        } }
        const terrain = surface(P, Hy);
        function surfaceDry(p: any) {
            const q = point(p);
            return !!q && hardDry(q.i) && terrain.medium(q.x, q.y) === 0;
        }
        function dry(i: number) { if (!hardDry(i))
            return false; passability(); if (!pass[i])
            pass[i] = surfaceDry(center(i)) ? 1 : 2; return pass[i] === 1; }
        const delta = (x: number) => x > W / 2 ? x - W : x < -W / 2 ? x + W : x;
        function distance(a: any, b: any) {
            const lat1 = (.5 - a.y / H) * Math.PI, lat2 = (.5 - b.y / H) * Math.PI;
            const dlon = delta(wrap(b.x) - wrap(a.x)) * 2 * Math.PI / W;
            const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
            return radius * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
        }
        function dryLine(from: any, to: any) {
            const a = point(from), b = point(to);
            return !!a && !!b && dry(a.i) && dry(b.i) && terrain.segment(a.x, a.y, b.x, b.y, 0);
        }
        function clearEdge(i: number, k: number, j: number) {
            const bit = 1 << k;
            if (!(edgeKnown[i] & bit)) {
                const back = 1 << ((k + 4) % 8), clear = dryLine(center(i), center(j));
                edgeKnown[i] |= bit;
                edgeKnown[j] |= back;
                if (clear) {
                    edgeDry[i] |= bit;
                    edgeDry[j] |= back;
                }
            }
            return !!(edgeDry[i] & bit);
        }
        // Both-way clear test between the centres of two adjacent cells (k = DX/DY
        // direction). Pure in the immutable fields, so memoizing it per cell edge
        // returns exactly what the two dryLine calls would.
        let pairKnown: any, pairDry: any;
        const KOF = [5, 6, 7, 4, -1, 0, 3, 2, 1];
        function clearStep(i: number, dx: number, dy: number, j: number) {
            if (!pairKnown) {
                pairKnown = new Uint8Array(N);
                pairDry = new Uint8Array(N);
            }
            const k = KOF[(dy + 1) * 3 + dx + 1], bit = 1 << k;
            if (!(pairKnown[i] & bit)) {
                const a = center(i), b = center(j), ok = dryLine(a, b) && dryLine(b, a), back = 1 << ((k + 4) % 8);
                pairKnown[i] |= bit;
                pairKnown[j] |= back;
                if (ok) {
                    pairDry[i] |= bit;
                    pairDry[j] |= back;
                }
            }
            return !!(pairDry[i] & bit);
        }
        let dist: any, pred: any, seen: any, closed: any, epoch = 0, east: any, diagonal: any;
        const northSouth = radius * Math.PI / H;
        function workspace() {
            if (!dist) {
                // Allocated only when a route is requested, never during world generation.
                dist = new Float64Array(N);
                pred = new Int32Array(N);
                seen = new Uint32Array(N);
                closed = new Uint32Array(N);
                east = new Float64Array(H);
                diagonal = new Float64Array(H - 1);
                for (let y = 0; y < H; y++) {
                    east[y] = distance({ x: .5, y: y + .5 }, { x: 1.5, y: y + .5 });
                    if (y + 1 < H)
                        diagonal[y] = distance({ x: .5, y: y + .5 }, { x: 1.5, y: y + 1.5 });
                }
            }
            if (++epoch >= 0xffffffff) {
                seen.fill(0);
                closed.fill(0);
                epoch = 1;
            }
        }
        const ground = (i: number) => GROUND[biome[i]] || 1;
        function metrics(a: number, b: number, km: number) {
            const rise = elev[b] - elev[a], grade = km > 0 ? Math.abs(rise) / (km * 1000) : 0;
            return { km, climb: Math.max(0, rise), descent: Math.max(0, -rise), grade, terrainFactor: (ground(a) + ground(b)) * .5 * (1 + Math.min(6, 12 * grade)) };
        }
        function route({ from, to, segmentCost, maxKmPerDay, maxDays = Infinity, cellPen = null }: any) {
            // cellPen(i)≥1：领土偏好（他国领土加倍计价，只影响选路，不改实际天数）
            const pen = cellPen || (() => 1), penMax = cellPen ? (cellPen.max || 40) : 1, bound = maxDays * penMax;
            const a = point(from), b = point(to);
            if (!a || !b || !dry(a.i) || !dry(b.i) || !surfaceDry(a) || !surfaceDry(b))
                return null;
            if (typeof segmentCost !== 'function' || !Number.isFinite(maxKmPerDay) || maxKmPerDay <= 0 || !(maxDays >= 0))
                throw Error('越野寻路缺少有效统一时间 cost');
            const time = (e: any) => { if (!e.km)
                return 0; const value = segmentCost(e); if (value === Infinity)
                return value; if (!Number.isFinite(value) || value <= 0)
                throw Error('越野路径时间 cost 必须为正数或 Infinity'); return value; };
            const stepTime = (i: number, j: number, km: number) => time(metrics(i, j, km));
            const cA = center(a.i), cB = center(b.i);
            // Endpoints in one dry physical cell need no detour through its centre.
            if (a.i === b.i) {
                if (!dryLine(a, b))
                    return null;
                const km = distance(a, b), days = stepTime(a.i, b.i, km);
                if (!Number.isFinite(days) || days > maxDays)
                    return null;
                if (!km)
                    return { pts: Float32Array.from([from.x, from.y]), pointDays: Float64Array.of(0), km: 0, days: 0, cost: 0 };
                return { pts: Float32Array.from([from.x, from.y, from.x + delta(b.x - a.x), to.y]), pointDays: Float64Array.of(0, days), km, days, cost: days * pen(b.i) };
            }
            if (!dryLine(a, cA) || !dryLine(cB, b))
                return null;
            const startKm = distance(a, cA), endKm = distance(cB, b), startDays = stepTime(a.i, a.i, startKm), endDays = stepTime(b.i, b.i, endKm);
            if (!Number.isFinite(startDays + endDays))
                return null;
            const heuristic = (i: number) => distance(center(i), cB) / maxKmPerDay + endDays;
            if (startDays + heuristic(a.i) > bound)
                return null;
            workspace();
            const heap = new G.Hydro.Heap(1024);
            dist[a.i] = startDays;
            pred[a.i] = -1;
            seen[a.i] = epoch;
            heap.push(a.i, startDays + heuristic(a.i));
            let found = false;
            while (heap.n) {
                const i = heap.pop();
                if (closed[i] === epoch)
                    continue;
                closed[i] = epoch;
                if (i === b.i) {
                    found = true;
                    break;
                }
                const y = Math.floor(i / W), x = i - y * W;
                for (let k = 0; k < 8; k++) {
                    const yy = y + DY[k];
                    if (yy < 0 || yy >= H)
                        continue;
                    const j = cell(x + DX[k], yy);
                    if (!dry(j) || closed[j] === epoch)
                        continue;
                    if (DX[k] && DY[k] && (!dry(cell(x + DX[k], y)) || !dry(cell(x, yy))))
                        continue;
                    if (!clearEdge(i, k, j))
                        continue;
                    const km = DY[k] ? (DX[k] ? diagonal[Math.min(y, yy)] : northSouth) : east[y];
                    const days = stepTime(i, j, km), next = dist[i] + days * pen(j);
                    if (!Number.isFinite(next) || (seen[j] === epoch && next >= dist[j]))
                        continue;
                    const estimate = next + heuristic(j);
                    if (estimate > bound)
                        continue;
                    seen[j] = epoch;
                    dist[j] = next;
                    pred[j] = i;
                    heap.push(j, estimate);
                }
            }
            if (!found)
                return null;
            const cells = [];
            for (let i = b.i; i >= 0; i = pred[i])
                cells.push(i);
            cells.reverse();
            const pts = [from.x, from.y], pointDays = [0];
            let km = 0, days = 0, cost = 0, previous = a;
            function append(p: any, i: number, j: number) {
                const length = distance(previous, p);
                if (!length)
                    return;
                const d = stepTime(i, j, length);
                days += d;
                cost += d * pen(j);
                km += length;
                const last = pts[pts.length - 2], x = last + delta(wrap(p.x) - wrap(last));
                pts.push(x, p.y);
                pointDays.push(days);
                previous = p;
            }
            append(cA, a.i, a.i);
            for (let k = 1; k < cells.length; k++)
                append(center(cells[k]), cells[k - 1], cells[k]);
            append(b, b.i, b.i);
            if (days > maxDays)
                return null;
            return { pts: Float32Array.from(pts), pointDays: Float64Array.from(pointDays), km, days, cost };
        }
        return { route, dryLine, clearStep };
    }
    G.NavigationOverland = { create, surface };
})(typeof self !== 'undefined' ? self : globalThis);
