/* 星球推演 1.6.7 · 纯 Canvas 2D 可组合预制件库与零穿模空间约束引擎（G.TownPrefabKit）
 * 严格对标 town/institution-art.js 与 town/town-view.js 测绘画风：
 *   - 恒定世界坐标西北 45° 来光 / 东南 45° 投影（任意旋转角下投影方向永不错乱）；
 *   - 复用 institution-art.js 同款 48x56 旋转对齐砖缝（DOMMatrix）；
 *   - 刚体 OccupancyRegistry（OBB SAT / Circle / Capsule / 水陆坡度校验）实现零穿模；
 *   - 绝不偷懒的 5 类断口与接缝工艺：锯齿断垣碎石锥、溃坝冲刷深潭与滚石扇、无横线接街口、八字桥台/隧道翼墙、古径喇叭收口。 */
(function (G) {
    'use strict';
    const M = Math;
    const TAU = M.PI * 2;

    function hash32(str) {
        let h = 2166136261 >>> 0;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = M.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }

    function mkRng(seed) {
        let x = (seed >>> 0) || 0x9e3779b9;
        return () => {
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            return (x >>> 0) / 4294967296;
        };
    }

    // 恒定世界东南 45° 阴影向量逆旋转到局部坐标
    function worldShadowInLocal(rotRad, dist) {
        const d = M.max(1.5, M.min(26, dist));
        const wx = d * 0.7071, wy = d * 0.7071;
        if (!rotRad) return [wx, wy];
        const c = M.cos(-rotRad), s = M.sin(-rotRad);
        return [wx * c - wy * s, wx * s + wy * c];
    }

    // 与 town-view.js / institution-art.js 100% 同步的基底环境色
    const ENV = {
        water: '#6795ab',
        waterDeep: '#4d7a92',
        scour: '#3c677f',
        pool: '#7599a6',
        bank: '#d4c99f',
        waterInk: 'rgba(52,86,104,.66)',
        ripple: 'rgba(232,244,236,.58)',
        wood: '#58733a',
        leaf: '#9eae6d',
        park: '#a5b277',
        shadow: 'rgba(48,34,22,.28)',
        treeShadow: 'rgba(40,36,24,.22)'
    };

    const MAT_PAL = {
        east:     { roof: '#6d7779', roofHi: '#8a9493', roofDark: '#4e585a', hall: '#9c523f', hallHi: '#bd725c', hallDark: '#6a3326', ink: '#3c3028', stone: '#cbbfa3', stoneHi: '#ddd0b0', walk: '#e9dec2', wall: '#b8aa8f', wallDark: '#6b5e4c', coreEarth: '#9f8b67', accent: '#c9a048' },
        west:     { roof: '#a95842', roofHi: '#c4745c', roofDark: '#7b3c2c', hall: '#a95842', hallHi: '#c4745c', hallDark: '#7b3c2c', ink: '#463226', stone: '#d6c6ad', stoneHi: '#e4d8bb', walk: '#e9dec2', wall: '#c7b89c', wallDark: '#73634e', coreEarth: '#a89270', accent: '#c59d4a' },
        mideast:  { roof: '#d6c49e', roofHi: '#e8dac0', roofDark: '#a6926d', hall: '#d2bf97', hallHi: '#e7d7b6', hallDark: '#9e8a66', ink: '#574834', stone: '#d9c6a0', stoneHi: '#e8d8b7', walk: '#e7d6b1', wall: '#cfb991', wallDark: '#826d4f', coreEarth: '#b2976c', accent: '#cfa652' },
        marble:   { roof: '#eae5d8', roofHi: '#f8f5ee', roofDark: '#bcb3a0', hall: '#eee9dd', hallHi: '#faf8f2', hallDark: '#beb5a2', ink: '#544b40', stone: '#e2dac8', stoneHi: '#f0eadc', walk: '#eee7d6', wall: '#e4ddd0', wallDark: '#8a8172', coreEarth: '#bfb5a1', accent: '#caa756' },
        gold:     { roof: '#cfa244', roofHi: '#ebd07a', roofDark: '#946d22', hall: '#d4a644', hallHi: '#f0d57d', hallDark: '#946c20', ink: '#4d3716', stone: '#d7cab0', stoneHi: '#e7dbc2', walk: '#ece0c4', wall: '#d1c19f', wallDark: '#7b6132', coreEarth: '#ac956a', accent: '#f2ce63' },
        glaze:    { roof: '#458386', roofHi: '#6ea8aa', roofDark: '#2c585b', hall: '#458386', hallHi: '#6ea8aa', hallDark: '#2c585b', ink: '#253e40', stone: '#d3c9b2', stoneHi: '#e2d9c4', walk: '#e8dec4', wall: '#c5bba4', wallDark: '#5b6866', coreEarth: '#9f9680', accent: '#cda44b' },
        bronze:   { roof: '#608072', roofHi: '#88a798', roofDark: '#3f594e', hall: '#608072', hallHi: '#88a798', hallDark: '#3f594e', ink: '#2c3d36', stone: '#cfc6b0', stoneHi: '#ded6c2', walk: '#e5ddc7', wall: '#bfb69f', wallDark: '#5a635a', coreEarth: '#968f7b', accent: '#c49b4a' },
        redstone: { roof: '#b36b52', roofHi: '#ce8c74', roofDark: '#7e4633', hall: '#b36b52', hallHi: '#ce8c74', hallDark: '#7e4633', ink: '#4d2b1f', stone: '#d4bca2', stoneHi: '#e4ceb6', walk: '#e6d3ba', wall: '#c4a488', wallDark: '#76523d', coreEarth: '#9d7658', accent: '#cca052' },
        mudbrick: { roof: '#c29e72', roofHi: '#d9ba91', roofDark: '#8d6c45', hall: '#c29e72', hallHi: '#d9ba91', hallDark: '#8d6c45', ink: '#513c24', stone: '#d5c09d', stoneHi: '#e3d0af', walk: '#e4d3b0', wall: '#c6a57a', wallDark: '#7a5d3b', coreEarth: '#9e7e56', accent: '#a87042' },
        ice:      { roof: '#9fc8d4', roofHi: '#d6edf4', roofDark: '#6492a3', hall: '#9fc8d4', hallHi: '#d6edf4', hallDark: '#6492a3', ink: '#345563', stone: '#cddfe5', stoneHi: '#e4f1f5', walk: '#dfeef2', wall: '#b8d5de', wallDark: '#5c8290', coreEarth: '#8fb4c2', accent: '#e7f5f9' },
        stone:    { roof: '#b6ac97', roofHi: '#d4cbb8', roofDark: '#807664', hall: '#b6ac97', hallHi: '#d4cbb8', hallDark: '#807664', ink: '#4b4337', stone: '#d1c7b1', stoneHi: '#e2dac6', walk: '#e7dec5', wall: '#bfb59e', wallDark: '#706858', coreEarth: '#9d937f', accent: '#c29c4c' },
        wood:     { roof: '#9c523f', roofHi: '#bd725c', roofDark: '#6a3326', hall: '#9c523f', hallHi: '#bd725c', hallDark: '#6a3326', ink: '#45241c', stone: '#d4c9b0', stoneHi: '#e3d9c2', walk: '#e9dec2', wall: '#c0b298', wallDark: '#6d5c48', coreEarth: '#9f8b67', accent: '#caa04d' }
    };

    function getPal(culture, mat, state) {
        const cul = (culture && culture !== 'auto' && MAT_PAL[culture]) ? culture : 'west';
        const base = (mat && mat !== 'auto' && MAT_PAL[mat]) ? MAT_PAL[mat] : MAT_PAL[cul];
        if (state === 'ruin' || state === 'lost' || state === 'abandoned') {
            return {
                ...base,
                fill: '#b4aa97', hi: '#c9c1af', dark: '#7b7365', base: '#cac2b0',
                roof: '#a99f8c', roofHi: '#c2b9a7', roofDark: '#797060',
                hall: '#9d927f', hallHi: '#b8ae9b', hallDark: '#6f6656',
                stone: '#c9bfaa', stoneHi: '#d8cfb9', wall: '#b2a792', wallDark: '#696050',
                ruined: true
            };
        }
        return {
            ...base,
            fill: base.hall, hi: base.hallHi, dark: base.hallDark, base: base.stone,
            ruined: false
        };
    }

    // 离线石板砖缝 pattern（复刻 institution-art.js）
    const groutCache = new WeakMap();
    function getGroutPattern(ctx) {
        let p = groutCache.get(ctx);
        if (!p && typeof document !== 'undefined') {
            const tile = document.createElement('canvas');
            tile.width = 48; tile.height = 56;
            const g = tile.getContext('2d');
            g.fillStyle = 'rgba(115,95,68,.26)';
            g.fillRect(0, 0, 48, 1.6);
            g.fillRect(0, 28, 48, 1.6);
            g.fillRect(0, 1.6, 1.6, 26.4);
            g.fillRect(24, 29.6, 1.6, 26.4);
            p = ctx.createPattern(tile, 'repeat');
            groutCache.set(ctx, p);
        }
        return p;
    }

    // ============================================================
    // 1. 刚体零穿模碰撞注册表：OccupancyRegistry（OBB SAT + Circle + Capsule）
    // ============================================================
    function distPtSeg(px, py, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        if (l2 < 1e-6) return M.hypot(px - ax, py - ay);
        const t = M.max(0, M.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        return M.hypot(px - (ax + dx * t), py - (ay + dy * t));
    }

    function obbCorners(o, pad = 0) {
        const hx = o.hx + pad * 0.5, hy = o.hy + pad * 0.5;
        const ux = o.cos * hx, uy = o.sin * hx, vx = -o.sin * hy, vy = o.cos * hy;
        return [
            [o.cx - ux - vx, o.cy - uy - vy],
            [o.cx + ux - vx, o.cy + uy - vy],
            [o.cx + ux + vx, o.cy + uy + vy],
            [o.cx - ux + vx, o.cy - uy + vy]
        ];
    }

    function obbOverlapOBB(a, b, pad = 0) {
        const ca = obbCorners(a, pad), cb = obbCorners(b, pad);
        const axes = [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]];
        for (const [ax, ay] of axes) {
            let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
            for (const [x, y] of ca) { const p = x * ax + y * ay; if (p < a0) a0 = p; if (p > a1) a1 = p; }
            for (const [x, y] of cb) { const p = x * ax + y * ay; if (p < b0) b0 = p; if (p > b1) b1 = p; }
            if (a1 <= b0 || b1 <= a0) return false;
        }
        return true;
    }

    function circleOverlapOBB(c, o, pad = 0) {
        const dx = c.cx - o.cx, dy = c.cy - o.cy;
        const lx = dx * o.cos + dy * o.sin, ly = -dx * o.sin + dy * o.cos;
        const qx = M.max(-o.hx, M.min(o.hx, lx)), qy = M.max(-o.hy, M.min(o.hy, ly));
        return M.hypot(lx - qx, ly - qy) < c.r + pad;
    }

    function shapeOverlapCapsule(shape, cap, pad = 0) {
        const pts = cap.pts, rad = cap.halfW + pad;
        if (!pts || pts.length < 4) return false;
        if (shape.kind === 'circle') {
            for (let i = 2; i < pts.length; i += 2) {
                if (distPtSeg(shape.cx, shape.cy, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) < rad + shape.r) return true;
            }
            return false;
        }
        if (shape.kind === 'obb') {
            const cs = obbCorners(shape, 0);
            const probes = [[shape.cx, shape.cy], ...cs];
            for (let k = 0; k < 4; k++) {
                const a = cs[k], b = cs[(k + 1) % 4];
                probes.push([(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]);
            }
            for (let i = 2; i < pts.length; i += 2) {
                for (const [px, py] of probes) {
                    if (distPtSeg(px, py, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) < rad) return true;
                }
                if (circleOverlapOBB({ cx: pts[i - 2], cy: pts[i - 1], r: rad }, shape, 0)) return true;
                if (circleOverlapOBB({ cx: pts[i], cy: pts[i + 1], r: rad }, shape, 0)) return true;
            }
            return false;
        }
        return false;
    }

    const LAYER_CONFLICT = {
        foundation: new Set([]),
        building:   new Set(['building', 'road', 'wall', 'prop']),
        road:       new Set(['building', 'wall', 'prop']),
        wall:       new Set(['building', 'prop']),
        prop:       new Set(['building', 'road', 'wall', 'prop'])
    };

    class OccupancyRegistry {
        constructor(opts) {
            opts = opts || {};
            this.items = [];
            this.rejectedCount = 0;
            this.waterPredicate = opts.waterPredicate || null;
            this.slopePredicate = opts.slopePredicate || null;
            this.maxSlope = opts.maxSlope ?? 0.45;
            this.creeks = [];
            this.rivers = [];
        }

        // 从城图 skeleton 预装环境既有障碍（主路、既有建筑块、城墙、溪流与河道）
        seedFromSkeleton(sk, excludeCenter, excludeRadius) {
            if (!sk) return;
            this.creeks = Array.isArray(sk.creeks) ? sk.creeks : [];
            this.rivers = Array.isArray(sk.rivers) ? sk.rivers : [];
            const ex = excludeCenter ? excludeCenter[0] : 1e9;
            const ey = excludeCenter ? excludeCenter[1] : 1e9;
            const er = excludeRadius || 0;
            for (const r of (sk.roads || [])) {
                if (!r.pts || r.pts.length < 4) continue;
                this.items.push({ kind: 'capsule', pts: r.pts, halfW: (r.w || 6) * 0.55, layer: 'road' });
            }
            if (sk.fort && sk.fort.walls) {
                for (const wl of sk.fort.walls) {
                    if (!wl.pts || wl.pts.length < 4) continue;
                    this.items.push({ kind: 'capsule', pts: wl.pts, halfW: (wl.w || 5) * 0.65, layer: 'wall' });
                }
            }
            for (const b of (sk.blocks || [])) {
                if (!b.bbox) continue;
                const cx = (b.bbox[0] + b.bbox[2]) * 0.5, cy = (b.bbox[1] + b.bbox[3]) * 0.5;
                if (er > 0 && M.hypot(cx - ex, cy - ey) < er) continue;
                this.items.push({
                    kind: 'obb', cx, cy,
                    hx: M.max(4, (b.bbox[2] - b.bbox[0]) * 0.48),
                    hy: M.max(4, (b.bbox[3] - b.bbox[1]) * 0.48),
                    cos: 1, sin: 0, layer: 'building'
                });
            }
        }

        conflicts(shape, layer, pad = 2, allowWater = false) {
            if (!allowWater && this.waterPredicate) {
                const probes = shape.kind === 'circle'
                    ? [[shape.cx, shape.cy], [shape.cx + shape.r, shape.cy], [shape.cx - shape.r, shape.cy], [shape.cx, shape.cy + shape.r], [shape.cx, shape.cy - shape.r]]
                    : shape.kind === 'obb' ? [[shape.cx, shape.cy], ...obbCorners(shape, 0)] : [];
                for (const [px, py] of probes) {
                    if (this.waterPredicate(px, py)) return true;
                }
            }
            if (this.slopePredicate && (layer === 'building') && Number.isFinite(shape.cx)) {
                if (this.slopePredicate(shape.cx, shape.cy) > this.maxSlope) return true;
            }
            const bad = LAYER_CONFLICT[layer];
            if (!bad || !bad.size) return false;
            for (const it of this.items) {
                if (!bad.has(it.layer)) continue;
                if (shape.kind === 'circle' && it.kind === 'circle') {
                    if (M.hypot(shape.cx - it.cx, shape.cy - it.cy) < shape.r + it.r + pad) return true;
                } else if (shape.kind === 'obb' && it.kind === 'obb') {
                    if (obbOverlapOBB(shape, it, pad)) return true;
                } else if (shape.kind === 'circle' && it.kind === 'obb') {
                    if (circleOverlapOBB(shape, it, pad)) return true;
                } else if (shape.kind === 'obb' && it.kind === 'circle') {
                    if (circleOverlapOBB(it, shape, pad)) return true;
                } else if (it.kind === 'capsule') {
                    if (shapeOverlapCapsule(shape, it, pad)) return true;
                } else if (shape.kind === 'capsule') {
                    if (shapeOverlapCapsule(it, shape, pad)) return true;
                }
            }
            return false;
        }

        tryAdd(shape, layer, pad = 2, allowWater = false) {
            if (this.conflicts(shape, layer, pad, allowWater)) {
                this.rejectedCount++;
                return false;
            }
            this.items.push({ ...shape, layer });
            return true;
        }

        forceAdd(shape, layer) {
            this.items.push({ ...shape, layer });
        }
    }

    // ============================================================
    // 1.5 原版 town-worker.js 同源地形算法引擎（DEM + FBM + Hillshade + Marching Squares）
    //     绝不用矢量色块硬画山川、峡谷、瀑布崖、环礁！全部由连续高程场与水深场真实算出来！
    // ============================================================
    const TERRAIN_PAL = {
        temperate: { low: [170,186,112], mid: [150,164,98],  high: [150,140,112], meadow: [169,183,106], rock: [150,142,130], snow: [242,244,246], sand: [226,212,168] },
        desert:    { low: [227,201,151], mid: [215,175,128], high: [178,153,128], meadow: [145,174,113], rock: [164,136,112], snow: [242,244,246], sand: [232,216,174] },
        mountain:  { low: [176,182,139], mid: [169,166,138], high: [170,162,154], meadow: [155,167,126], rock: [148,140,128], snow: [242,244,246], sand: [222,208,166] },
        alpine:    { low: [176,182,139], mid: [169,166,138], high: [170,162,154], meadow: [155,167,126], rock: [148,140,128], snow: [242,244,246], sand: [222,208,166] },
        ice:       { low: [229,233,232], mid: [208,216,216], high: [177,188,189], meadow: [178,187,169], rock: [146,154,158], snow: [244,247,248], sand: [212,216,214] },
        sea:       { low: [214,206,164], mid: [188,184,142], high: [160,152,130], meadow: [165,178,119], rock: [150,142,130], snow: [242,244,246], sand: [228,216,174] },
        redrock:   { low: [214,174,132], mid: [192,138,98],  high: [162,110,82],  meadow: [152,166,104], rock: [144,96,74],   snow: [242,244,246], sand: [228,204,162] },
        paddy:     { low: [148,182,134], mid: [158,184,116], high: [142,164,104], meadow: [146,184,148], rock: [134,122,92],  snow: [242,244,246], sand: [196,186,142] },
        marsh:     { low: [142,162,112], mid: [154,170,108], high: [164,174,114], meadow: [134,158,108], rock: [132,126,104], snow: [242,244,246], sand: [188,184,136] }
    };

    function makeNoise2(seed) {
        const s = (seed >>> 0) || 1337;
        const hash2 = (ix, iy) => {
            let h = M.imul(ix, 374761393) + M.imul(iy, 668265263) + M.imul(s, 1442695041);
            h = (h ^ (h >>> 13)) >>> 0;
            h = M.imul(h, 1274126177) >>> 0;
            return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
        };
        return (x, y) => {
            const ix = M.floor(x), iy = M.floor(y), fx = x - ix, fy = y - iy;
            const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
            const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
            return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
        };
    }

    function fbm2(nz, x, y, oct = 4) {
        let sum = 0, amp = 0.5, freq = 1, norm = 0;
        for (let k = 0; k < oct; k++) {
            sum += (nz(x * freq, y * freq) * 2 - 1) * amp;
            norm += amp;
            amp *= 0.5;
            freq *= 2.03;
        }
        return sum / (norm || 1);
    }

    function ridged2(nz, x, y, oct = 4) {
        let sum = 0, amp = 0.5, freq = 1, norm = 0;
        for (let k = 0; k < oct; k++) {
            const v = 1 - M.abs(nz(x * freq, y * freq) * 2 - 1);
            sum += v * v * amp;
            norm += amp;
            amp *= 0.5;
            freq *= 2.05;
        }
        return sum / (norm || 1);
    }

    const terrainPatchCache = new Map();

    // 真实 DEM 高程场 → 原版同源 Hillshade 栅格 + Marching Squares 等高线 + 海岸碎浪（支持离屏缓存）
    function renderTerrainPatch(ctx, bounds, evalFn, opts) {
        if (typeof document === 'undefined') return null; // Node 无头单测静默跳过像素光栅
        opts = opts || {};
        const cacheKey = opts.cacheKey || '';
        const [x0, y0, w, h] = bounds;
        let rec = cacheKey ? terrainPatchCache.get(cacheKey) : null;
        if (!rec) {
            const gw = opts.resW || 240, gh = opts.resH || M.max(120, M.round(gw * (h / (w || 1))));
            const elev = new Float32Array(gw * gh);
            const depth = new Float32Array(gw * gh);
            const wkind = new Uint8Array(gw * gh); // 0 land, 1 sea, 2 lake, 3 river, 4 lava
            const nz = makeNoise2(opts.seed || 7711);
            let lo = Infinity, hi = -Infinity;
            for (let j = 0; j < gh; j++) {
                const wy = y0 + (j + 0.5) / gh * h;
                for (let i = 0; i < gw; i++) {
                    const wx = x0 + (i + 0.5) / gw * w;
                    const res = evalFn(wx, wy, nz, fbm2, ridged2);
                    const idx = j * gw + i;
                    elev[idx] = res.elev;
                    depth[idx] = res.depth || 0;
                    wkind[idx] = res.kind || (res.depth > 0 ? 1 : 0);
                    if (depth[idx] <= 0) {
                        if (res.elev < lo) lo = res.elev;
                        if (res.elev > hi) hi = res.elev;
                    }
                }
            }
            if (!Number.isFinite(lo)) { lo = 0; hi = 100; }
            const span = M.max(40, hi - lo);
            const pal = TERRAIN_PAL[opts.zone || 'temperate'] || TERRAIN_PAL.temperate;
            const seaShallow = opts.warmSea ? [152, 196, 188] : [146, 186, 184];
            const seaDeep = [84, 128, 156];
            const lakeShallow = [148, 182, 170], lakeDeep = [90, 134, 156];
            const snowLine = opts.snowLine ?? 1e9;
            const treeLine = opts.treeLine ?? (snowLine - 120);
            const cellX = w / gw, cellY = h / gh;
            const k3 = opts.reliefK ?? (2.4 - 1.1 * M.min(1, span / 500));
            const alphaMask = !!opts.radialFeather;

            const cv = document.createElement('canvas');
            cv.width = gw; cv.height = gh;
            const gctx = cv.getContext('2d');
            if (!gctx || typeof gctx.createImageData !== 'function') return null;
            const img = gctx.createImageData(gw, gh);
            const px = img.data;
            const smooth01 = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

            for (let j = 0; j < gh; j++) {
                const j0 = M.max(0, j - 1), j1 = M.min(gh - 1, j + 1);
                const nyNorm = ((j + 0.5) / gh - 0.5) * 2;
                for (let i = 0; i < gw; i++) {
                    const i0 = M.max(0, i - 1), i1 = M.min(gw - 1, i + 1);
                    const idx = j * gw + i, o = idx * 4;
                    const e = elev[idx], dp = depth[idx], wk = wkind[idx];
                    const wx = x0 + (i + 0.5) * cellX, wy = y0 + (j + 0.5) * cellY;
                    const gx = (elev[j * gw + i1] - elev[j * gw + i0]) / ((i1 - i0) * cellX || 1);
                    const gy = (elev[j1 * gw + i] - elev[j0 * gw + i]) / ((j1 - j0) * cellY || 1);
                    const sl = M.hypot(gx, gy);
                    const nxv = -gx * k3, nyv = -gy * k3, nl = M.hypot(nxv, nyv, 1);
                    const shade = M.max(0.08, M.min(1, (nxv * -0.60 + nyv * -0.62 + 0.52) / nl));

                    let r, g, b;
                    if (wk === 4) {
                        // 炽热熔岩池（仅限真实破火山口底部）
                        const hot = smooth01(dp / 18);
                        r = 95 + 148 * hot; g = 34 + 132 * hot * hot; b = 24 + 54 * hot * hot;
                    } else if (wk === 5) {
                        // 冰川蓝冰裂隙 / 浅水梯田微泛光（受真实 Hillshade 光影控制）
                        const deepF = smooth01(dp / 14);
                        const shM = 0.84 + 0.30 * shade;
                        r = (196 - 68 * deepF) * shM;
                        g = (224 - 46 * deepF) * shM;
                        b = (234 - 30 * deepF) * shM;
                    } else if (dp > 0) {
                        const grain = (nz(wx / 60, wy / 60) - 0.5) * 0.05;
                        if (wk === 1) {
                            const t2 = M.max(0, M.min(1, M.pow(smooth01(dp / (opts.seaDepthScale || 36)), 0.72) + grain));
                            r = seaShallow[0] + (seaDeep[0] - seaShallow[0]) * t2;
                            g = seaShallow[1] + (seaDeep[1] - seaShallow[1]) * t2;
                            b = seaShallow[2] + (seaDeep[2] - seaShallow[2]) * t2;
                        } else if (wk === 2) {
                            const t2 = M.max(0, M.min(1, smooth01(dp / 24) + grain));
                            r = lakeShallow[0] + (lakeDeep[0] - lakeShallow[0]) * t2;
                            g = lakeShallow[1] + (lakeDeep[1] - lakeShallow[1]) * t2;
                            b = lakeShallow[2] + (lakeDeep[2] - lakeShallow[2]) * t2;
                        } else {
                            const f = M.min(1, dp / 10);
                            r = 116 - 18 * f; g = 156 - 14 * f; b = 172 - 8 * f;
                        }
                    } else if (opts.zone === 'alpine' || opts.zone === 'ice') {
                        const lee = 0.5 - 0.5 * (gx * 0.72 + gy * 0.62) / M.sqrt(0.24 + sl * sl);
                        const snow = smooth01((0.78 - sl * 0.68 + (e - lo) / span * 0.23 - lee * 0.19) * 2.4);
                        const grit = 4 * (nz(wx / 5, wy / 7) - 0.5);
                        r = 136 - 24 * lee + snow * (112 - 44 * lee) + grit;
                        g = 130 - 13 * lee + snow * (115 - 34 * lee) + grit;
                        b = 124 + snow * (110 - 18 * lee) + grit;
                    } else {
                        const t = M.max(0, M.min(1, (e - lo) / span));
                        const nv = fbm2(nz, wx / 190, wy / 190, 3) * 0.28 + (nz(wx / 42, wy / 42) - 0.5) * 0.14;
                        let c0, c1, u;
                        if (t < 0.5) { c0 = pal.low; c1 = pal.mid; u = t * 2; }
                        else { c0 = pal.mid; c1 = pal.high; u = (t - 0.5) * 2; }
                        r = (c0[0] + (c1[0] - c0[0]) * u) * (1 + nv * 0.16);
                        g = (c0[1] + (c1[1] - c0[1]) * u) * (1 + nv * 0.16);
                        b = (c0[2] + (c1[2] - c0[2]) * u) * (1 + nv * 0.16);
                        // 近水低岸带自然草甸与沙滩过渡（复刻原版 terrainImageFine）
                        if (e < 8 && e > 0 && opts.hasCoastSand) {
                            const f = 1 - e / 8;
                            r += (pal.sand[0] - r) * f * 0.85;
                            g += (pal.sand[1] - g) * f * 0.85;
                            b += (pal.sand[2] - b) * f * 0.85;
                        }
                        if (sl > 0.35) {
                            const f = M.min(1, (sl - 0.35) / 0.55) * 0.62;
                            r += (pal.rock[0] - r) * f;
                            g += (pal.rock[1] - g) * f;
                            b += (pal.rock[2] - b) * f;
                        }
                        if (e > treeLine) {
                            const f = M.min(1, (e - treeLine) / 140) * 0.58;
                            r += (pal.rock[0] - r) * f;
                            g += (pal.rock[1] - g) * f;
                            b += (pal.rock[2] - b) * f;
                        }
                        if ((e > snowLine || opts.zone === 'ice') && sl < 0.95) {
                            const sf = opts.zone === 'ice' ? 0.78 : M.min(1, (e - snowLine) / 55);
                            r += (pal.snow[0] - r) * sf;
                            g += (pal.snow[1] - g) * sf;
                            b += (pal.snow[2] - b) * sf;
                        }
                        const shM = 0.78 + 0.40 * shade;
                        r *= shM; g *= shM; b *= shM;
                    }

                    let a = 255;
                    if (alphaMask) {
                        const nxNorm = ((i + 0.5) / gw - 0.5) * 2;
                        const rr = M.hypot(nxNorm, nyNorm);
                        if (rr > 0.62) a = M.round(255 * (1 - smooth01((rr - 0.62) / 0.36)));
                    }
                    px[o] = M.max(0, M.min(255, r));
                    px[o + 1] = M.max(0, M.min(255, g));
                    px[o + 2] = M.max(0, M.min(255, b));
                    px[o + 3] = a;
                }
            }
            gctx.putImageData(img, 0, 0);

            // Marching Squares 提取原装柔和等高线（直接绘入缓存离屏画布，零逐帧开销）
            const drawIso = (field, maskWater, levels, strokeCol, lineW, dash) => {
                gctx.save();
                gctx.strokeStyle = strokeCol;
                gctx.lineWidth = lineW;
                if (dash) gctx.setLineDash(dash);
                gctx.beginPath();
                const interp = (a, b, L) => {
                    const d = b - a;
                    return M.abs(d) < 1e-6 ? 0.5 : M.max(0, M.min(1, (L - a) / d));
                };
                for (const L of levels) {
                    for (let j = 0; j < gh - 1; j++) {
                        for (let i = 0; i < gw - 1; i++) {
                            const k00 = j * gw + i, k10 = k00 + 1, k01 = k00 + gw, k11 = k01 + 1;
                            if (maskWater && (depth[k00] > 0 || depth[k10] > 0 || depth[k01] > 0 || depth[k11] > 0)) continue;
                            const v00 = field[k00], v10 = field[k10], v01 = field[k01], v11 = field[k11];
                            const code = (v00 >= L ? 1 : 0) | (v10 >= L ? 2 : 0) | (v11 >= L ? 4 : 0) | (v01 >= L ? 8 : 0);
                            if (code === 0 || code === 15) continue;
                            const pts = [];
                            if ((code & 1) !== ((code >> 1) & 1)) pts.push([i + interp(v00, v10, L), j]);
                            if (((code >> 1) & 1) !== ((code >> 2) & 1)) pts.push([i + 1, j + interp(v10, v11, L)]);
                            if (((code >> 2) & 1) !== ((code >> 3) & 1)) pts.push([i + interp(v01, v11, L), j + 1]);
                            if (((code >> 3) & 1) !== (code & 1)) pts.push([i, j + interp(v00, v01, L)]);
                            if (pts.length >= 2) {
                                gctx.moveTo(pts[0][0], pts[0][1]);
                                gctx.lineTo(pts[1][0], pts[1][1]);
                                if (pts.length === 4) {
                                    gctx.moveTo(pts[2][0], pts[2][1]);
                                    gctx.lineTo(pts[3][0], pts[3][1]);
                                }
                            }
                        }
                    }
                }
                gctx.stroke();
                gctx.restore();
            };

            if (opts.contours !== false && hi - lo > 6) {
                const steps = [5, 10, 20, 25, 40, 50, 80, 100];
                const iv = steps.find(v => (hi - lo) / v <= (opts.maxContours || 16)) || 100;
                const minor = [], major = [];
                for (let L = M.ceil(lo / iv) * iv; L < hi; L += iv) {
                    if (M.round(L / iv) % 4 === 0) major.push(L); else minor.push(L);
                }
                drawIso(elev, true, minor, 'rgba(116,98,70,.24)', 0.55, null);
                drawIso(elev, true, major, 'rgba(92,76,50,.40)', 0.85, null);
            }
            if (opts.shoreRipples) {
                drawIso(depth, false, [0.4], 'rgba(72,102,114,.55)', 0.8, null);
                drawIso(depth, false, [3.2], 'rgba(238,248,248,.62)', 0.75, [4, 3]);
                drawIso(depth, false, [9.5], 'rgba(232,244,246,.34)', 0.65, [6, 5]);
            }

            rec = { cv, elev, depth, gw, gh, x0, y0, w, h };
            if (cacheKey) {
                if (terrainPatchCache.size > 48) terrainPatchCache.delete(terrainPatchCache.keys().next().value);
                terrainPatchCache.set(cacheKey, rec);
            }
        }
        ctx.drawImage(rec.cv, x0, y0, w, h);
        return rec;
    }

    // ============================================================
    // 2. 预制件装配器 createKit(ctx, opts, occ)
    // ============================================================
    function createKit(ctx, opts, occ) {
        opts = opts || {};
        const culture = opts.culture || 'west';
        const mat = opts.mat || 'auto';
        const state = opts.state || 'active';
        const px = opts.px || 1;
        const pal = getPal(culture, mat, state);
        const env = opts.env ? { ...ENV, ...opts.env } : ENV;
        const rng = mkRng(opts.seed || 1337);

        const frames = [{ x: 0, y: 0, ang: 0, cos: 1, sin: 0 }];
        const curFrame = () => frames[frames.length - 1];
        const toWorld = (lx, ly) => {
            const f = curFrame();
            return [f.x + lx * f.cos - ly * f.sin, f.y + lx * f.sin + ly * f.cos];
        };
        const inkW = (mul = 1) => M.min(1.55 * mul, M.max(0.36 * mul, 0.78 * px * mul));

        // 四通道延迟渲染队列（Pass 0 terrainBlend -> 1 ground -> 2 structure -> 3 canopy）
        const passes = [[], [], [], []];

        // 真实 5 边不规则碎石堆（绝不用小方块糊弄）
        function drawRubbleFan(x, y, dirAng, spread, count, maxSize) {
            const ang0 = curFrame().ang;
            for (let k = 0; k < count; k++) {
                const a = dirAng + (rng() - 0.5) * spread;
                const d = 2.0 + rng() * (maxSize * 3.1);
                const rx = x + M.cos(a) * d, ry = y + M.sin(a) * d;
                const sz = maxSize * (0.42 + rng() * 0.62) * M.max(0.35, 1 - d / (maxSize * 4.5));
                const sh = worldShadowInLocal(ang0, sz * 0.65);
                const poly = [];
                for (let v = 0; v < 5; v++) {
                    const va = (v / 5) * TAU + rng() * 0.42;
                    const vr = sz * (0.62 + rng() * 0.46);
                    poly.push([M.cos(va) * vr, M.sin(va) * vr]);
                }
                ctx.fillStyle = 'rgba(48,34,22,.24)';
                ctx.beginPath();
                poly.forEach(([px0, py0], i) => i ? ctx.lineTo(rx + px0 + sh[0], ry + py0 + sh[1]) : ctx.moveTo(rx + px0 + sh[0], ry + py0 + sh[1]));
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = k % 3 === 0 ? pal.wallDark : k % 2 === 0 ? pal.wall : '#9a907d';
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.55);
                ctx.beginPath();
                poly.forEach(([px0, py0], i) => i ? ctx.lineTo(rx + px0, ry + py0) : ctx.moveTo(rx + px0, ry + py0));
                ctx.closePath(); ctx.fill(); ctx.stroke();
            }
        }

        // 绝不偷懒的墙体锯齿崩塌端帽（锯齿石茬 + 暴露土芯 + 半埋残基 + 碎石锥 + 墙缝杂草）
        function drawBrokenWallCap(x, y, tx, ty, w) {
            const nx = -ty, ny = tx, hw = w * 0.54;
            const sh = worldShadowInLocal(curFrame().ang, w * 0.45);
            ctx.save();
            ctx.strokeStyle = 'rgba(104,88,64,.42)';
            ctx.lineWidth = w * 0.70;
            ctx.setLineDash([2.4, 2.4]);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + tx * (w * 1.15), y + ty * (w * 1.15));
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            const jag = [
                [x + nx * hw, y + ny * hw],
                [x + nx * hw * 0.55 + tx * (w * 0.42), y + ny * hw * 0.55 + ty * (w * 0.42)],
                [x + tx * (w * 0.14), y + ty * (w * 0.14)],
                [x - nx * hw * 0.48 + tx * (w * 0.52), y - ny * hw * 0.48 + ty * (w * 0.52)],
                [x - nx * hw, y - ny * hw],
                [x - nx * hw - tx * 1.8, y - ny * hw - ty * 1.8],
                [x + nx * hw - tx * 1.8, y + ny * hw - ty * 1.8]
            ];
            ctx.fillStyle = env.shadow;
            ctx.beginPath();
            jag.forEach(([px0, py0], i) => i ? ctx.lineTo(px0 + sh[0], py0 + sh[1]) : ctx.moveTo(px0 + sh[0], py0 + sh[1]));
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = pal.coreEarth;
            ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.85);
            ctx.beginPath();
            jag.forEach(([px0, py0], i) => i ? ctx.lineTo(px0, py0) : ctx.moveTo(px0, py0));
            ctx.closePath(); ctx.fill(); ctx.stroke();

            drawRubbleFan(x + tx * 2, y + ty * 2, M.atan2(ty, tx), 1.9, 7, M.max(2.0, w * 0.30));
            kit.treeRaw(x + tx * (w * 0.45) + nx * (hw + 2.4), y + ty * (w * 0.45) + ny * (hw + 2.4), M.max(2.2, w * 0.28));
        }

        const kit = {
            pal, env, rng, occ, px, inkW, toWorld,
            drawRubbleFan, drawBrokenWallCap,

            pushFrame(x, y, ang = 0) {
                const p = curFrame();
                const wx = p.x + x * p.cos - y * p.sin, wy = p.y + x * p.sin + y * p.cos;
                const na = p.ang + ang;
                frames.push({ x: wx, y: wy, ang: na, cos: M.cos(na), sin: M.sin(na) });
                ctx.save(); ctx.translate(x, y); if (ang) ctx.rotate(ang);
            },
            popFrame() { frames.pop(); ctx.restore(); },

            queue(passIdx, fn) {
                const f = { ...curFrame() };
                passes[M.max(0, M.min(3, passIdx | 0))].push(() => {
                    frames.push(f);
                    ctx.save();
                    ctx.translate(f.x, f.y);
                    if (f.ang) ctx.rotate(f.ang);
                    fn();
                    ctx.restore();
                    frames.pop();
                });
            },
            queueWorld(passIdx, fn) {
                passes[M.max(0, M.min(3, passIdx | 0))].push(() => {
                    ctx.save();
                    fn();
                    ctx.restore();
                });
            },
            flush() {
                for (let p = 0; p < 4; p++) {
                    for (const fn of passes[p]) fn();
                    passes[p].length = 0;
                }
            },

            makeOBB(x, y, w, d) {
                const [cx, cy] = toWorld(x + w * 0.5, y + d * 0.5);
                const f = curFrame();
                return { kind: 'obb', cx, cy, hx: w * 0.5, hy: d * 0.5, cos: f.cos, sin: f.sin };
            },
            makeCircle(x, y, r) {
                const [cx, cy] = toWorld(x, y);
                return { kind: 'circle', cx, cy, r };
            },
            makeCapsule(pts, halfW) {
                const wpts = new Float32Array(pts.length);
                for (let i = 0; i < pts.length; i += 2) {
                    const [wx, wy] = toWorld(pts[i], pts[i + 1]);
                    wpts[i] = wx; wpts[i + 1] = wy;
                }
                return { kind: 'capsule', pts: wpts, halfW };
            },

            softTerrainBlend(rx, ry, rgbStr, innerAlpha = 0.52, ox = 0, oy = 0) {
                ctx.save();
                ctx.translate(ox, oy);
                ctx.scale(1, ry / (rx || 1));
                const g = ctx.createRadialGradient(0, 0, rx * 0.22, 0, 0, rx);
                g.addColorStop(0, `rgba(${rgbStr},${innerAlpha})`);
                g.addColorStop(0.62, `rgba(${rgbStr},${(innerAlpha * 0.52).toFixed(3)})`);
                g.addColorStop(1, `rgba(${rgbStr},0)`);
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
                ctx.restore();
            },

            // [1] 石砌台基与旋转对齐砖缝
            terrace(x, y, w, d, o) {
                o = o || {};
                const steps = o.steps ?? 1, kind = o.kind || 'stone', h = o.h ?? 6, outline = o.outline !== false;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(x, y, w, d), o.layer || 'foundation');
                const sh = worldShadowInLocal(curFrame().ang, h * 0.42);
                if (h > 0) { ctx.fillStyle = env.shadow; ctx.fillRect(x + sh[0], y + sh[1], w, d); }
                ctx.fillStyle = kind === 'walk' ? pal.walk : kind === 'hi' ? pal.stoneHi : pal.stone;
                ctx.fillRect(x, y, w, d);
                if (px < 1.8) {
                    const pat = getGroutPattern(ctx);
                    if (pat && typeof DOMMatrix !== 'undefined') {
                        pat.setTransform(new DOMMatrix().scale(0.32, 0.32).translate(x, y));
                        ctx.fillStyle = pat; ctx.fillRect(x, y, w, d);
                    }
                }
                if (steps >= 2) {
                    ctx.strokeStyle = 'rgba(104,82,56,.40)'; ctx.lineWidth = inkW(0.68);
                    for (let k = 1; k < steps; k++) {
                        const ins = k * M.min(3.5, M.min(w, d) * 0.08);
                        ctx.strokeRect(x + ins, y + ins, w - ins * 2, d - ins * 2);
                    }
                }
                if (outline) { ctx.strokeStyle = 'rgba(84,64,44,.64)'; ctx.lineWidth = inkW(0.88); ctx.strokeRect(x, y, w, d); }
            },

            // [2] 无横线融合接街口（严格仅描左右两侧，上下接缝融合铺装无横黑线）
            streetMouth(x, y, w, d, horiz = false) {
                ctx.fillStyle = pal.walk; ctx.fillRect(x, y, w, d);
                if (px < 1.8) {
                    const pat = getGroutPattern(ctx);
                    if (pat && typeof DOMMatrix !== 'undefined') {
                        pat.setTransform(new DOMMatrix().scale(0.32, 0.32).translate(x, y));
                        ctx.fillStyle = pat; ctx.fillRect(x, y, w, d);
                    }
                }
                ctx.strokeStyle = 'rgba(104,82,56,.52)'; ctx.lineWidth = inkW(0.82);
                ctx.beginPath();
                if (horiz) {
                    ctx.moveTo(x, y); ctx.lineTo(x + w, y);
                    ctx.moveTo(x, y + d); ctx.lineTo(x + w, y + d);
                } else {
                    ctx.moveTo(x, y); ctx.lineTo(x, y + d);
                    ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + d);
                }
                ctx.stroke();
            },

            // [3] 殿宇屋顶（四坡重檐/平顶；废墟绘 L 形断垣+锯齿端帽+瓦砾，残损绘破洞露梁）
            hall(x, y, w, d, o) {
                o = o || {};
                const h = o.h ?? 14, style = o.style || 'auto', doubleEave = !!o.doubleEave, isHall = o.isHall !== false;
                const roofStyle = style === 'auto' ? (culture === 'mideast' ? 'flat' : 'hipped') : style;
                const sh = worldShadowInLocal(curFrame().ang, h * 0.40);
                if (o.dais && w > 34 && d > 18) {
                    kit.terrace(x, y, w, d, { kind: 'hi', steps: 3, h: 4 });
                    kit.stair(x + w * 0.38, y + d * 0.78, w * 0.24, d * 0.22, false);
                    const inset = Math.min(d * 0.14, 6);
                    return kit.hall(x + inset, y + inset, w - 2 * inset, d * 0.79 - inset, { ...o, dais: false });
                }
                const glazed = o.glazed && mat === 'auto';
                const colMain = glazed ? '#b7873c' : isHall ? pal.hall : pal.roof;
                const colHi = glazed ? '#d9af62' : isHall ? pal.hallHi : pal.roofHi;
                const colDark = glazed ? '#946132' : isHall ? pal.hallDark : pal.roofDark;

                if (state === 'ruin' || state === 'lost' || state === 'abandoned') {
                    ctx.fillStyle = pal.stone; ctx.fillRect(x, y, w, d);
                    const cutX = x + w * (0.45 + rng() * 0.28), cutY = y + d * (0.45 + rng() * 0.28);
                    const ww = M.max(1.8, M.min(3.2, M.min(w, d) * 0.10));
                    kit.wallSegSolid([x + 1, cutY, x + 1, y + 1, cutX, y + 1], ww, false, 1);
                    drawBrokenWallCap(cutX, y + 1, 1, 0, ww);
                    drawBrokenWallCap(x + 1, cutY, 0, 1, ww);
                    drawRubbleFan(x + w * 0.58, y + d * 0.56, 0.7, TAU, 6, M.max(1.6, ww * 0.85));
                    return;
                }

                ctx.fillStyle = env.shadow; ctx.fillRect(x + sh[0], y + sh[1], w, d);
                if (roofStyle === 'flat') {
                    ctx.fillStyle = colHi; ctx.fillRect(x, y, w, d);
                    const p = M.min(w, d) * 0.16;
                    ctx.fillStyle = colMain; ctx.fillRect(x + p, y + p, w - p * 2, d - p * 2);
                    ctx.strokeStyle = 'rgba(92,72,48,.55)'; ctx.lineWidth = inkW(0.75);
                    ctx.strokeRect(x + p, y + p, w - p * 2, d - p * 2);
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.95); ctx.strokeRect(x, y, w, d);
                } else {
                    const horiz = w >= d, cx = x + w * 0.5, cy = y + d * 0.5, ins = M.min(w, d) * 0.29;
                    ctx.fillStyle = colMain; ctx.fillRect(x, y, w, d);
                    if (horiz) {
                        const r0 = x + ins, r1 = x + w - ins;
                        ctx.fillStyle = colHi;
                        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(r1, cy); ctx.lineTo(r0, cy); ctx.closePath(); ctx.fill();
                        ctx.fillStyle = colDark;
                        ctx.beginPath(); ctx.moveTo(x, y + d); ctx.lineTo(x + w, y + d); ctx.lineTo(r1, cy); ctx.lineTo(r0, cy); ctx.closePath(); ctx.fill();
                        if (px < 1.65 && w > 12 && d > 8) {
                            const nT = M.max(3, M.min(16, M.round((r1 - r0) / 3.8)));
                            ctx.strokeStyle = 'rgba(46,34,24,.18)'; ctx.lineWidth = M.max(0.22, 0.30 * px);
                            ctx.beginPath();
                            for (let k = 1; k < nT; k++) { const tx = r0 + (r1 - r0) * (k / nT); ctx.moveTo(tx, y + 0.8); ctx.lineTo(tx, y + d - 0.8); }
                            ctx.stroke();
                        }
                        ctx.strokeStyle = 'rgba(54,38,26,.54)'; ctx.lineWidth = inkW(0.68);
                        ctx.beginPath();
                        ctx.moveTo(x, y); ctx.lineTo(r0, cy); ctx.lineTo(x, y + d);
                        ctx.moveTo(x + w, y); ctx.lineTo(r1, cy); ctx.lineTo(x + w, y + d);
                        ctx.stroke();
                        ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.25);
                        ctx.beginPath(); ctx.moveTo(r0, cy); ctx.lineTo(r1, cy); ctx.stroke();
                        ctx.strokeStyle = 'rgba(248,232,196,.60)'; ctx.lineWidth = inkW(0.55);
                        ctx.beginPath(); ctx.moveTo(r0, cy - 0.5); ctx.lineTo(r1, cy - 0.5); ctx.stroke();
                    } else {
                        const r0 = y + ins, r1 = y + d - ins;
                        ctx.fillStyle = colHi;
                        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + d); ctx.lineTo(cx, r1); ctx.lineTo(cx, r0); ctx.closePath(); ctx.fill();
                        ctx.fillStyle = colDark;
                        ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + d); ctx.lineTo(cx, r1); ctx.lineTo(cx, r0); ctx.closePath(); ctx.fill();
                        ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.2);
                        ctx.beginPath(); ctx.moveTo(cx, r0); ctx.lineTo(cx, r1); ctx.stroke();
                    }
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.92); ctx.strokeRect(x, y, w, d);
                    if (doubleEave && w > 18 && d > 12) {
                        kit.hall(x + w * 0.17, y + d * 0.17, w * 0.66, d * 0.66, { h: h * 0.45, style: 'hipped', doubleEave: false, isHall, glazed: o.glazed });
                    }
                }
                if (o.ceremonial && w>20 && d>12 && !pal.ruined) {
                    // Raised eaves, roof tile courses, ridge caps and column bays.
                    ctx.save();
                    const pitch=M.min(w,d)*.12;
                    ctx.strokeStyle='rgba(247,224,177,.57)';ctx.lineWidth=inkW(.7);
                    ctx.strokeRect(x+pitch*.36,y+pitch*.36,w-pitch*.72,d-pitch*.72);
                    ctx.strokeStyle='rgba(78,52,32,.3)';ctx.lineWidth=inkW(.52);ctx.beginPath();
                    const bays=M.max(5,M.min(32,M.floor(w/5)));
                    for(let k=1;k<bays;k++){
                        const u=k/bays*w;
                        ctx.moveTo(x+u,y+1);ctx.lineTo(x+u,y+pitch);
                        ctx.moveTo(x+u,y+d-pitch);ctx.lineTo(x+u,y+d-1);
                    }
                    ctx.stroke();ctx.strokeStyle=pal.accent;ctx.lineWidth=inkW(1.3);
                    ctx.beginPath();ctx.moveTo(x+w*.23,y+d*.5);ctx.lineTo(x+w*.77,y+d*.5);ctx.stroke();
                    for(const u of [.23,.77]){ctx.fillStyle=pal.accent;ctx.beginPath();ctx.arc(x+w*u,y+d*.5,M.max(.8,pitch*.21),0,TAU);ctx.fill();}
                    ctx.restore();
                }
                if (state === 'decay' || state === 'hurt' || state === 'breach') {
                    ctx.fillStyle = 'rgba(54,44,34,.45)';
                    ctx.beginPath();
                    ctx.moveTo(x + w * 0.62, y + d * 0.14);
                    ctx.lineTo(x + w * 0.90, y + d * 0.24);
                    ctx.lineTo(x + w * 0.78, y + d * 0.56);
                    ctx.closePath(); ctx.fill();
                    drawRubbleFan(x + w * 0.84, y + d * 0.42, 0.5, 1.5, 4, 1.8);
                }
            },

            // [4] 放射肋纹穹顶
            dome(x, y, r, o) {
                o = o || {};
                const h = o.h ?? 18, ribs = o.ribs ?? 12;
                const sh = worldShadowInLocal(curFrame().ang, h * 0.42);
                ctx.fillStyle = env.shadow; ctx.beginPath(); ctx.arc(x + sh[0], y + sh[1], r, 0, TAU); ctx.fill();
                if (o.drum) {
                    // Buttresses, gallery and roof fit in the dome's surveyed circle.
                    for (const [scale, tone] of [[1, pal.stone], [.91, pal.stoneHi], [.84, pal.wall]]) {
                        ctx.fillStyle = tone;
                        ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(.8);
                        ctx.beginPath();
                        for (let i = 0; i < 8; i++) {
                            const a = (i + .5) * TAU / 8, vx = x + M.cos(a) * r * scale, vy = y + M.sin(a) * r * scale;
                            if (i) ctx.lineTo(vx, vy); else ctx.moveTo(vx, vy);
                        }
                        ctx.closePath(); ctx.fill(); ctx.stroke();
                    }
                    for (let i = 0; i < 8; i++) {
                        const a = i * TAU / 8;
                        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
                        ctx.fillStyle = pal.stoneHi; ctx.fillRect(r * .72, -r * .06, r * .23, r * .12);
                        ctx.strokeRect(r * .72, -r * .06, r * .23, r * .12); ctx.restore();
                    }
                    r *= .74;
                }
                const g = ctx.createRadialGradient(x - r * 0.30, y - r * 0.30, r * 0.08, x, y, r);
                g.addColorStop(0, o.hi || pal.hallHi);
                g.addColorStop(0.65, o.col || pal.hall);
                g.addColorStop(1, o.dark || pal.hallDark);
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
                if (ribs > 0) {
                    ctx.strokeStyle = 'rgba(54,38,24,.30)'; ctx.lineWidth = inkW(0.55); ctx.beginPath();
                    for (let k = 0; k < ribs; k++) { const a = k / ribs * TAU; ctx.moveTo(x, y); ctx.lineTo(x + M.cos(a) * r, y + M.sin(a) * r); }
                    ctx.stroke();
                }
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.92); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
                ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(x, y, M.max(1.6, r * 0.14), 0, TAU); ctx.fill();
            },

            // [5] 踏步石阶
            stair(x, y, w, d, horiz = false) {
                ctx.fillStyle = pal.stoneHi; ctx.fillRect(x, y, w, d);
                ctx.strokeStyle = 'rgba(112,90,62,.68)'; ctx.lineWidth = inkW(0.65);
                const n = M.max(3, M.min(18, M.round((horiz ? w : d) / 2.8)));
                ctx.beginPath();
                for (let k = 1; k < n; k++) {
                    if (horiz) { const tx = x + w * k / n; ctx.moveTo(tx, y + 0.5); ctx.lineTo(tx, y + d - 0.5); }
                    else { const ty = y + d * k / n; ctx.moveTo(x + 0.5, ty); ctx.lineTo(x + w - 0.5, ty); }
                }
                ctx.stroke();
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.78); ctx.strokeRect(x, y, w, d);
            },

            // [6] 列柱廊（废墟态画柱础圆印 + 倒伏断柱筒）
            colonnade(x0, y0, x1, y1, count, colR = 2.0) {
                const sh = worldShadowInLocal(curFrame().ang, colR * 1.35);
                const ruined = state === 'ruin' || state === 'lost' || state === 'abandoned';
                for (let i = 0; i < count; i++) {
                    const t = count > 1 ? i / (count - 1) : 0.5;
                    const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
                    if (ruined && rng() < 0.36) {
                        ctx.fillStyle = pal.stone; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.55);
                        ctx.beginPath(); ctx.arc(cx, cy, colR * 1.05, 0, TAU); ctx.fill(); ctx.stroke();
                        ctx.save(); ctx.translate(cx + colR * 1.1, cy + colR * 0.7); ctx.rotate(rng() * 1.8);
                        ctx.fillStyle = pal.wall; ctx.fillRect(0, -colR * 0.65, colR * 3.4, colR * 1.3);
                        ctx.strokeRect(0, -colR * 0.65, colR * 3.4, colR * 1.3); ctx.restore();
                        continue;
                    }
                    ctx.fillStyle = env.shadow; ctx.beginPath(); ctx.arc(cx + sh[0], cy + sh[1], colR, 0, TAU); ctx.fill();
                    ctx.fillStyle = pal.wallDark; ctx.beginPath(); ctx.arc(cx, cy, colR, 0, TAU); ctx.fill();
                    ctx.fillStyle = pal.stoneHi; ctx.beginPath(); ctx.arc(cx - colR * 0.25, cy - colR * 0.25, colR * 0.45, 0, TAU); ctx.fill();
                }
            },

            // [7] 墙体与绝不偷懒的锯齿断垣
            wallSegSolid(pts, w, crenels = false, crenelSide = 1) {
                if (!pts || pts.length < 4) return;
                const sh = worldShadowInLocal(curFrame().ang, w * 0.52);
                const trace = (ox, oy) => {
                    ctx.beginPath(); ctx.moveTo(pts[0] + ox, pts[1] + oy);
                    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + ox, pts[i + 1] + oy);
                };
                ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
                trace(sh[0], sh[1]); ctx.strokeStyle = env.shadow; ctx.lineWidth = w + 1; ctx.stroke();
                trace(0, 0); ctx.strokeStyle = pal.ink; ctx.lineWidth = w + inkW(1.4); ctx.stroke();
                trace(0, 0); ctx.strokeStyle = pal.wall; ctx.lineWidth = M.max(1, w - 0.5); ctx.stroke();
                trace(0, 0); ctx.strokeStyle = pal.stoneHi; ctx.lineWidth = w * 0.36; ctx.stroke();
                if (crenels) {
                    ctx.fillStyle = pal.wallDark;
                    for (let i = 2; i < pts.length; i += 2) {
                        const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1], L = M.hypot(bx - ax, by - ay);
                        const nx = -(by - ay) / (L || 1) * crenelSide, ny = (bx - ax) / (L || 1) * crenelSide;
                        const n = M.floor(L / M.max(5.5, w * 0.8));
                        for (let k = 0; k < n; k++) {
                            const t = (k + 0.5) / n;
                            const s = M.max(1.6, w * 0.28);
                            ctx.fillRect(ax + (bx - ax) * t + nx * (w * 0.54) - s * 0.5, ay + (by - ay) * t + ny * (w * 0.54) - s * 0.5, s, s);
                        }
                    }
                }
                ctx.restore();
            },

            wallPolyline(pts, w = 6, o) {
                o = o || {};
                const crenels = !!o.crenels, crenelSide = o.crenelSide ?? 1;
                if (!pts || pts.length < 4) return;
                if (o.register !== false && occ) occ.forceAdd(kit.makeCapsule(pts, w * 0.65), 'wall');
                const broken = state === 'ruin' || state === 'breach' || state === 'abandoned' || state === 'lost';
                if (!broken) { kit.wallSegSolid(pts, w, crenels, crenelSide); return; }

                const cum = [0];
                for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + M.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
                const totalL = cum[cum.length - 1];
                if (totalL < 28) { kit.wallSegSolid(pts, w, false, crenelSide); return; }
                const sampleAt = (d) => {
                    d = M.max(0, M.min(totalL, d));
                    let idx = 0;
                    while (idx < cum.length - 2 && cum[idx + 1] < d) idx++;
                    const span = M.max(1e-5, cum[idx + 1] - cum[idx]), t = (d - cum[idx]) / span;
                    const x = pts[idx * 2] + (pts[(idx + 1) * 2] - pts[idx * 2]) * t;
                    const y = pts[idx * 2 + 1] + (pts[(idx + 1) * 2 + 1] - pts[idx * 2 + 1]) * t;
                    const dx = pts[(idx + 1) * 2] - pts[idx * 2], dy = pts[(idx + 1) * 2 + 1] - pts[idx * 2 + 1], dl = M.hypot(dx, dy) || 1;
                    return { x, y, tx: dx / dl, ty: dy / dl };
                };
                const gapCount = state === 'breach' ? M.max(1, M.min(2, M.floor(totalL / 180))) : M.max(2, M.min(6, M.floor(totalL / 130)));
                const breaks = [];
                for (let g = 0; g < gapCount; g++) {
                    const cD = totalL * ((g + 0.5) / gapCount) + (rng() - 0.5) * M.min(34, totalL * 0.12);
                    const gW = (state === 'breach' ? 28 : 38) + rng() * 24;
                    breaks.push([M.max(20, cD - gW * 0.5), M.min(totalL - 20, cD + gW * 0.5)]);
                }
                breaks.sort((a, b) => a[0] - b[0]);

                for (const [b0, b1] of breaks) {
                    const gPts = [];
                    for (let d = b0; d <= b1; d += 8) { const p = sampleAt(d); gPts.push(p.x, p.y); }
                    if (gPts.length >= 4) {
                        ctx.save(); ctx.strokeStyle = 'rgba(116,98,72,.35)'; ctx.lineWidth = w * 0.62;
                        ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(gPts[0], gPts[1]);
                        for (let i = 2; i < gPts.length; i += 2) ctx.lineTo(gPts[i], gPts[i + 1]);
                        ctx.stroke(); ctx.restore();
                    }
                }
                let cursor = 0;
                for (const [b0, b1] of [...breaks, [totalL, totalL]]) {
                    if (b0 - cursor > 12) {
                        const sub = [];
                        for (let d = cursor; d < b0; d += 12) { const p = sampleAt(d); sub.push(p.x, p.y); }
                        const endP = sampleAt(b0); sub.push(endP.x, endP.y);
                        kit.wallSegSolid(sub, w, crenels && state === 'breach', crenelSide);
                        if (cursor > 1) { const sp = sampleAt(cursor); drawBrokenWallCap(sp.x, sp.y, -sp.tx, -sp.ty, w); }
                        if (b0 < totalL - 1) drawBrokenWallCap(endP.x, endP.y, endP.tx, endP.ty, w);
                    }
                    cursor = b1;
                }
            },

            // [8] 关城门楼 / 敌台
            bastion(cx, cy, w, d, o) {
                o = o || {};
                if (o.register !== false && occ) occ.forceAdd(kit.makeOBB(cx - w * 0.5, cy - d * 0.5, w, d), 'wall');
                kit.terrace(cx - w * 0.5, cy - d * 0.5, w, d, { steps: 1, h: 12 });
                if (o.gatePass) kit.streetMouth(cx - w * 0.20, cy - d * 0.65, w * 0.40, d * 1.30, false);
                kit.hall(cx - w * 0.42, cy - d * 0.36, w * 0.84, d * 0.72, { h: 14, doubleEave: true, isHall: true });
            },

            // [9] 重力弧形拦河大坝（修复：去除突兀半透明浮框与横黑线；改为顺河石砌导墙 + 河床内柔和消力渐变 + 渐隐卷浪白沫）
            damBody(cx, cy, span, thick, o) {
                o = o || {};
                const sluices = o.sluices ?? 3, arch = o.arch ?? 22;
                const hw = span * 0.5, sh = worldShadowInLocal(curFrame().ang, 16);
                const isBreach = state === 'breach' || state === 'ruin' || state === 'abandoned';
                const dnHalf = M.min(hw * 0.52, (o.riverW || span * 0.36) * 0.50);
                if (occ) occ.forceAdd(kit.makeOBB(cx - hw - 20, cy - thick - arch, span + 40, thick * 2 + arch + 48), 'wall');

                // 下游河床内柔和消力水下护坦（严格限于河道内，绝不溢出河岸，且无任何生硬横黑边框！）
                const apronG = ctx.createLinearGradient(cx, cy + thick * 0.35, cx, cy + thick * 0.35 + 58);
                apronG.addColorStop(0, 'rgba(196,214,218,.34)');
                apronG.addColorStop(0.55, 'rgba(132,172,188,.18)');
                apronG.addColorStop(1, 'rgba(103,149,171,0)');
                ctx.fillStyle = apronG;
                ctx.fillRect(cx - dnHalf + 2, cy + thick * 0.35, (dnHalf - 2) * 2, 58);

                // 两侧紧贴下游河岸的石砌导水护墙（避免生硬浮框，溃坝态自然局部崩缺）
                for (const sgn of [-1, 1]) {
                    const wx = cx + sgn * (dnHalf + 2.5);
                    if (isBreach) {
                        kit.wallSegSolid([wx, cy + thick * 0.35, wx + sgn * 2, cy + thick * 0.35 + 24], 5.2, false, sgn);
                        drawBrokenWallCap(wx + sgn * 2, cy + thick * 0.35 + 24, 0, 1, 5.2);
                    } else {
                        kit.wallSegSolid([wx, cy + thick * 0.35, wx + sgn * 3, cy + thick * 0.35 + 48], 5.2, false, sgn);
                    }
                }

                const yTopAt = (x) => { const u = (x - cx) / hw; return cy - thick * 0.5 - arch * (1 - u * u); };
                const yBotAt = (x) => { const u = (x - cx) / hw; return cy + thick * 0.5 - arch * 0.72 * (1 - u * u); };
                const traceDam = (ox, oy, x0, x1, jagL, jagR) => {
                    const segs = 18;
                    ctx.beginPath();
                    for (let i = 0; i <= segs; i++) {
                        const x = x0 + (x1 - x0) * (i / segs);
                        if (i === 0) ctx.moveTo(x + ox, yTopAt(x) + oy); else ctx.lineTo(x + ox, yTopAt(x) + oy);
                    }
                    if (jagR) {
                        const yt = yTopAt(x1), yb = yBotAt(x1);
                        ctx.lineTo(x1 + 7 + ox, yt + (yb - yt) * 0.25 + oy);
                        ctx.lineTo(x1 - 5 + ox, yt + (yb - yt) * 0.52 + oy);
                        ctx.lineTo(x1 + 9 + ox, yt + (yb - yt) * 0.78 + oy);
                    }
                    for (let i = segs; i >= 0; i--) {
                        const x = x0 + (x1 - x0) * (i / segs);
                        ctx.lineTo(x + ox, yBotAt(x) + oy);
                    }
                    if (jagL) {
                        const yt = yTopAt(x0), yb = yBotAt(x0);
                        ctx.lineTo(x0 - 8 + ox, yt + (yb - yt) * 0.74 + oy);
                        ctx.lineTo(x0 + 5 + ox, yt + (yb - yt) * 0.48 + oy);
                        ctx.lineTo(x0 - 6 + ox, yt + (yb - yt) * 0.22 + oy);
                    }
                    ctx.closePath();
                };

                const bL = cx - hw * 0.24, bR = cx + hw * 0.22;
                const segments = isBreach ? [[cx - hw, bL, false, true], [bR, cx + hw, true, false]] : [[cx - hw, cx + hw, false, false]];

                if (isBreach) {
                    // 溃口深切冲刷深潭（柔和径向渐变，严格处于河道内，自然淡入下游河水）
                    ctx.fillStyle = env.water;
                    ctx.fillRect(bL - 5, yTopAt(cx) - 8, (bR - bL) + 10, thick + 30);
                    const sg = ctx.createRadialGradient(cx, cy + 20, 4, cx, cy + 26, dnHalf * 0.92);
                    sg.addColorStop(0, env.scour); sg.addColorStop(0.55, 'rgba(60,103,127,.46)'); sg.addColorStop(1, 'rgba(103,149,171,0)');
                    ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(cx, cy + 24, dnHalf * 0.88, 38, 0, 0, TAU); ctx.fill();

                    // 长短错落、平滑淡出的溃坝急流白沫（绝不齐头截断！）
                    const flowLens = [68, 86, 98, 82, 64];
                    ctx.lineCap = 'round';
                    for (let idx = 0; idx < 5; idx++) {
                        const k = idx - 2;
                        const y0 = cy - arch * 0.85, y1 = cy + flowLens[idx];
                        const fg = ctx.createLinearGradient(cx + k * 7, y0, cx + k * 14, y1);
                        fg.addColorStop(0, 'rgba(246,252,252,.88)');
                        fg.addColorStop(0.55, 'rgba(226,244,246,.52)');
                        fg.addColorStop(1, 'rgba(103,149,171,0)');
                        ctx.strokeStyle = fg;
                        ctx.lineWidth = M.max(1.2, inkW(idx === 2 ? 2.1 : 1.55));
                        ctx.beginPath();
                        ctx.moveTo(cx + k * 6.5, y0);
                        ctx.bezierCurveTo(cx + k * 8, cy + 12, cx + k * 12, cy + 36, cx + k * 15, y1);
                        ctx.stroke();
                    }
                    // 逐圈减淡的柔和扩散水跃弧（无横线压盖）
                    const waves = [[18, 0.56], [31, 0.36], [46, 0.20]];
                    for (const [rr, al] of waves) {
                        ctx.strokeStyle = `rgba(238,249,250,${al})`;
                        ctx.lineWidth = inkW(1.1);
                        ctx.beginPath(); ctx.arc(cx, cy + 12, M.min(rr, dnHalf * 0.88), 0.26 * M.PI, 0.74 * M.PI); ctx.stroke();
                    }
                }

                for (const [x0, x1, jagL, jagR] of segments) {
                    traceDam(sh[0], sh[1], x0, x1, jagL, jagR); ctx.fillStyle = env.shadow; ctx.fill();
                    traceDam(0, 0, x0, x1, jagL, jagR); ctx.fillStyle = pal.wall; ctx.fill();
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.3); ctx.stroke();
                    ctx.beginPath();
                    for (let i = 0; i <= 16; i++) {
                        const x = x0 + (x1 - x0) * (i / 16), y = (yTopAt(x) + yBotAt(x)) * 0.5 - 2;
                        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    }
                    ctx.strokeStyle = pal.walk; ctx.lineWidth = thick * 0.36; ctx.stroke();
                    const nP = M.max(2, M.round((x1 - x0) / 22));
                    for (let k = 1; k < nP; k++) {
                        const px0 = x0 + (x1 - x0) * (k / nP);
                        ctx.fillStyle = pal.wallDark; ctx.fillRect(px0 - 2.6, yBotAt(px0) - 3, 5.2, 11);
                        ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.75); ctx.strokeRect(px0 - 2.6, yBotAt(px0) - 3, 5.2, 11);
                    }
                    if (jagR) {
                        ctx.fillStyle = pal.coreEarth; ctx.fillRect(x1 - 5, yTopAt(x1) + 3, 8, thick - 6);
                        drawRubbleFan(x1 + 3, yBotAt(x1) + 2, M.PI * 0.32, 1.5, 11, 4.0);
                    }
                    if (jagL) {
                        ctx.fillStyle = pal.coreEarth; ctx.fillRect(x0 - 3, yTopAt(x0) + 3, 8, thick - 6);
                        drawRubbleFan(x0 - 3, yBotAt(x0) + 2, M.PI * 0.68, 1.5, 11, 4.0);
                    }
                }

                if (!isBreach) {
                    for (let s = 0; s < sluices; s++) {
                        const sx = cx + (s - (sluices - 1) / 2) * M.min(26, (dnHalf * 1.45) / M.max(1, sluices));
                        const yC = (yTopAt(sx) + yBotAt(sx)) * 0.5;
                        const fg = ctx.createLinearGradient(sx, yC + 8, sx, yC + 62);
                        fg.addColorStop(0, 'rgba(244,251,250,.90)');
                        fg.addColorStop(0.55, 'rgba(182,216,226,.50)');
                        fg.addColorStop(1, 'rgba(103,149,171,0)');
                        ctx.fillStyle = fg; ctx.fillRect(sx - 6.0, yC + 8, 12, 54);
                        kit.hall(sx - 6, yC - 6, 12, 9, { h: 7, isHall: false });
                    }
                }
                kit.terrace(cx - hw - 18, cy - thick * 0.65, 24, thick * 1.35, { steps: 2, h: 10 });
                kit.terrace(cx + hw - 6, cy - thick * 0.65, 24, thick * 1.35, { steps: 2, h: 10 });
            },

            // [10] 双级运河船闸室
            lockChamber(cx, cy, chW, chLen, chambers = 2) {
                const totalL = chLen * chambers, y0 = cy - totalL * 0.5;
                if (occ) occ.forceAdd(kit.makeOBB(cx - chW * 0.5 - 24, y0 - 14, chW + 48, totalL + 28), 'wall');
                kit.terrace(cx - chW * 0.5 - 22, y0 - 12, 22, totalL + 24, { steps: 1, kind: 'walk', h: 5 });
                kit.terrace(cx + chW * 0.5, y0 - 12, 22, totalL + 24, { steps: 1, kind: 'walk', h: 5 });
                for (let k = 0; k < chambers; k++) {
                    const sy = y0 + k * chLen;
                    ctx.fillStyle = k === 0 ? env.waterDeep : env.water; ctx.fillRect(cx - chW * 0.5, sy, chW, chLen);
                    ctx.strokeStyle = env.ripple; ctx.lineWidth = inkW(0.8);
                    ctx.beginPath(); ctx.moveTo(cx - chW * 0.3, sy + chLen * 0.45); ctx.lineTo(cx + chW * 0.3, sy + chLen * 0.45); ctx.stroke();
                }
                const broken = state === 'ruin' || state === 'abandoned' || state === 'breach';
                ctx.strokeStyle = '#3f2c1b'; ctx.lineWidth = M.max(2.2, inkW(3.0));
                for (let k = 0; k <= chambers; k++) {
                    const gy = y0 + k * chLen;
                    if (broken && k === 1) {
                        ctx.beginPath(); ctx.moveTo(cx - chW * 0.5, gy + 5); ctx.lineTo(cx - chW * 0.14, gy - 2); ctx.stroke();
                        continue;
                    }
                    ctx.beginPath(); ctx.moveTo(cx - chW * 0.5, gy + 5); ctx.lineTo(cx, gy - 6); ctx.lineTo(cx + chW * 0.5, gy + 5); ctx.stroke();
                    ctx.strokeStyle = '#b9935a'; ctx.lineWidth = inkW(1.1); ctx.stroke();
                    ctx.strokeStyle = '#3f2c1b'; ctx.lineWidth = M.max(2.2, inkW(3.0));
                }
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.15); ctx.strokeRect(cx - chW * 0.5, y0, chW, totalL);
            },

            // [11] 跨水石拱桥 + 八字翼墙桥台（可选廊桥屋檐）
            bridgeSpan(cx, cy, span, deckW, o) {
                o = o || {};
                const hw = span * 0.5, hd = deckW * 0.5;
                const apron = o.apron ?? 14, flare = apron * .5;
                if (occ) occ.forceAdd(kit.makeOBB(cx - hw - 16, cy - hd - 6, span + 32, deckW + 12), 'wall');
                // 八字石砌桥台翼墙
                for (const sgn of [-1, 1]) {
                    const bx = cx + sgn * hw;
                    ctx.fillStyle = pal.wall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                    ctx.beginPath();
                    ctx.moveTo(bx, cy - hd - 1); ctx.lineTo(bx + sgn * apron, cy - hd - flare);
                    ctx.lineTo(bx + sgn * apron, cy + hd + flare); ctx.lineTo(bx, cy + hd + 1);
                    ctx.closePath(); ctx.fill(); ctx.stroke();
                }
                // 迎水尖墩
                const nPiers = M.max(2, M.min(22, M.round(span / (o.bay || 36))));
                const pierHalf = M.min(7, M.max(1, hd * 0.35), span/nPiers*.21);
                ctx.fillStyle = pal.wallDark;
                for (let k = 1; k < nPiers; k++) {
                    const px0 = cx - hw + span * (k / nPiers);
                    ctx.beginPath();
                    ctx.moveTo(px0 - pierHalf, cy - hd + 1); ctx.lineTo(px0, cy - hd - pierHalf * 1.8); ctx.lineTo(px0 + pierHalf, cy - hd + 1);
                    ctx.moveTo(px0 - pierHalf, cy + hd - 1); ctx.lineTo(px0, cy + hd + pierHalf * 1.2); ctx.lineTo(px0 + pierHalf, cy + hd - 1);
                    ctx.fill();
                }
                kit.terrace(cx - hw, cy - hd, span, deckW, { steps: 1, kind: 'walk', h: 9 });
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.3);
                ctx.beginPath();
                ctx.moveTo(cx - hw, cy - hd + 1); ctx.lineTo(cx + hw, cy - hd + 1);
                ctx.moveTo(cx - hw, cy + hd - 1); ctx.lineTo(cx + hw, cy + hd - 1);
                ctx.stroke();
                // The side face is visible on the shadowed bank of the deck.
                // Spring each arch between the same piers that carry the parapet above.
                for (let i = 0; i < nPiers; i++) {
                    const start = cx - hw + i * span / nPiers, end = start + span / nPiers;
                    const base = cy + hd, spring = M.min(8, hd * 0.46);
                    ctx.fillStyle = pal.wallDark;
                    ctx.beginPath(); ctx.moveTo(start, base - 0.6); ctx.lineTo(end, base - 0.6);
                    ctx.lineTo(end, base + spring); ctx.lineTo(end - pierHalf * 0.58, base + spring);
                    ctx.quadraticCurveTo((start + end) / 2, base - spring * 0.56, start + pierHalf * 0.58, base + spring);
                    ctx.lineTo(start, base + spring); ctx.closePath(); ctx.fill();
                    for (const side of [-1, 1]) {
                        ctx.fillStyle = pal.stoneHi; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.65);
                        ctx.fillRect(start - 1.3, cy + side * (hd - 1.8) - 1.3, 2.6, 2.6);
                        ctx.strokeRect(start - 1.3, cy + side * (hd - 1.8) - 1.3, 2.6, 2.6);
                    }
                }
                if (o.covered) {
                    // 桥变长就增加廊亭的间数，中央一间为正亭。
                    const depth=deckW*.68, length=span*.84;
                    const bays=2*M.ceil(M.max(0,length/(depth*2.3)-1)/2)+1, pitch=length/bays;
                    for (let i=0; i<bays; i++) {
                        const x=cx-length/2+(i+.5)*pitch, main=i===M.floor(bays/2);
                        const w=pitch*.94, d=M.min(depth*(main ? 1.16 : 1),w*1.32);
                        kit.hall(x-w/2,cy-d/2,w,d,{h:main ? 13 : 8,isHall:main});
                    }
                }
                const stairW=M.min(apron,12), stairD=M.max(deckW*.65,deckW-5);
                kit.stair(cx-hw-stairW,cy-stairD/2,stairW,stairD,true);
                kit.stair(cx+hw,cy-stairD/2,stairW,stairD,true);
                if (o.towers) {
                    kit.bastion(cx - hw - 16, cy, 18, deckW * 1.15, { gatePass: true, register: false });
                    kit.bastion(cx + hw + 16, cy, 18, deckW * 1.15, { gatePass: true, register: false });
                }
            },

            // [12] 原版同源地形算法山丘/崖坡补丁（DEM + FBM + Hillshade + Marching Squares 等高线，绝非矢量假山！）
            terrainHill(cx, cy, rx, ry, o) {
                o = o || {};
                const hMax = o.hMax ?? 145, seed = o.seed ?? 37, zone = o.zone || 'mountain';
                const bw = rx * 2.6, bh = ry * 2.6;
                return renderTerrainPatch(ctx, [cx - bw * 0.5, cy - bh * 0.5, bw, bh], (wx, wy, nz, fbm, ridged) => {
                    const dx = (wx - cx) / rx, dy = (wy - cy) / ry;
                    const rr = M.hypot(dx, dy);
                    const nWarp = fbm(nz, wx / (rx * 0.75), wy / (ry * 0.75), 3) * 0.24;
                    const d = M.max(0, rr + nWarp);
                    const base = d >= 1.15 ? 0 : M.pow(M.max(0, 1 - d / 1.15), 1.65);
                    const ridge = ridged(nz, wx / (rx * 0.62), wy / (ry * 0.62), 3);
                    return { elev: 12 + base * hMax * (0.68 + 0.48 * ridge), depth: 0, kind: 0 };
                }, {
                    cacheKey: `hill:${zone}:${M.round(cx)}:${M.round(cy)}:${M.round(rx)}:${M.round(ry)}:${seed}`,
                    seed, zone, resW: 190, radialFeather: true, maxContours: 12
                });
            },

            // [12b] 穿山隧道洞口（深嵌山崖切坡 + 八字挡土翼墙 + 拱券石额 + 幽暗洞口 + 平滑石铺引道）
            tunnelPortal(x, y, dirX, width = 18, o) {
                o = o || {};
                const hw = width * 0.5;
                ctx.save(); ctx.translate(x, y);
                if (dirX < 0) ctx.scale(-1, 1);
                // 洞口前切坡引道铺装（无缝接外部公路，绝不出现悬空浮洞）
                ctx.fillStyle = pal.walk;
                ctx.fillRect(0, -hw * 0.72, 28, width * 0.72);
                ctx.strokeStyle = 'rgba(104,82,56,.48)'; ctx.lineWidth = inkW(0.8);
                ctx.beginPath();
                ctx.moveTo(4, -hw * 0.72); ctx.lineTo(28, -hw * 0.72);
                ctx.moveTo(4, hw * 0.72); ctx.lineTo(28, hw * 0.72);
                ctx.stroke();
                // 切入山体的石砌挡土护坡切口阴影
                const cg = ctx.createLinearGradient(-16, 0, 6, 0);
                cg.addColorStop(0, '#181410'); cg.addColorStop(0.6, '#2a221a'); cg.addColorStop(1, 'rgba(42,34,26,.1)');
                ctx.fillStyle = cg;
                ctx.fillRect(-16, -hw * 0.68, 20, width * 0.68);
                // 石砌拱券门额（带顶檐压石块纹理）
                kit.terrace(-4, -hw * 1.16, 10, width * 1.16, { steps: 1, kind: 'hi', h: 9 });
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.75);
                for (let ky = -hw * 0.7; ky <= hw * 0.7; ky += hw * 0.45) {
                    ctx.beginPath(); ctx.moveTo(-4, ky); ctx.lineTo(6, ky); ctx.stroke();
                }
                // 八字外扩石砌挡土翼墙（加斜顶阴影，严密嵌合山体与道路边缘）
                ctx.fillStyle = pal.wall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.95);
                ctx.beginPath();
                ctx.moveTo(5, -hw * 1.02); ctx.lineTo(25, -hw * 1.56); ctx.lineTo(27, -hw * 1.16); ctx.lineTo(6, -hw * 0.72);
                ctx.closePath(); ctx.fill(); ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(5, hw * 1.02); ctx.lineTo(25, hw * 1.56); ctx.lineTo(27, hw * 1.16); ctx.lineTo(6, hw * 0.72);
                ctx.closePath(); ctx.fill(); ctx.stroke();
                ctx.restore();
            },

            // [13] 同心等高封土王冢
            mound(x, y, r, o) {
                o = o || {};
                const ringStones = o.ringStones !== false, altar = !!o.altar, h = o.h ?? 16;
                const bg = ctx.createRadialGradient(x, y, r * 0.55, x, y, r * 1.45);
                bg.addColorStop(0, 'rgba(182,164,118,.48)'); bg.addColorStop(1, 'rgba(182,164,118,0)');
                ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, TAU); ctx.fill();
                const sh = worldShadowInLocal(curFrame().ang, h * 0.42);
                ctx.fillStyle = 'rgba(48,34,22,.22)'; ctx.beginPath(); ctx.arc(x + sh[0], y + sh[1], r * 0.96, 0, TAU); ctx.fill();
                const g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.08, x, y, r);
                g.addColorStop(0, '#dbd0a4'); g.addColorStop(0.55, '#bfb182'); g.addColorStop(1, '#8c7d55');
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(84,70,46,.38)'; ctx.lineWidth = inkW(0.68);
                for (const f of [0.34, 0.62, 0.86]) { ctx.beginPath(); ctx.arc(x, y, r * f, 0, TAU); ctx.stroke(); }
                const nH = M.max(12, M.round(r * 0.8));
                ctx.strokeStyle = 'rgba(84,70,46,.24)'; ctx.lineWidth = inkW(0.52); ctx.beginPath();
                for (let k = 0; k < nH; k++) {
                    const a = k / nH * TAU;
                    ctx.moveTo(x + M.cos(a) * r * 0.38, y + M.sin(a) * r * 0.38);
                    ctx.lineTo(x + M.cos(a) * r * 0.90, y + M.sin(a) * r * 0.90);
                }
                ctx.stroke();
                if (ringStones) {
                    const nS = M.max(10, M.round(r * 0.65));
                    for (let k = 0; k < nS; k++) {
                        const a = k / nS * TAU;
                        if (altar && M.abs(a) < 0.26) continue;
                        if (pal.ruined && rng() < 0.24) continue;
                        const sx = x + M.cos(a) * (r + 3.2), sy = y + M.sin(a) * (r + 3.2);
                        ctx.fillStyle = 'rgba(46,36,24,.26)'; ctx.beginPath(); ctx.arc(sx + 1.4, sy + 1.4, 2.1, 0, TAU); ctx.fill();
                        ctx.fillStyle = '#978d7a'; ctx.strokeStyle = '#4e4538'; ctx.lineWidth = inkW(0.5);
                        ctx.beginPath(); ctx.arc(sx, sy, 2.0, 0, TAU); ctx.fill(); ctx.stroke();
                    }
                }
                if (altar) {
                    kit.terrace(x + r + 5, y - r * 0.28, r * 0.44, r * 0.56, { steps: 2, h: 4 });
                    kit.stair(x + r - 3, y - 5, 9, 10, true);
                }
            },

            // [14] 立石 / 鹿石 / 烽火墩 + 渐隐 45° 长影
            monolith(x, y, r = 2.6, h = 15, shape = 'stone') {
                const sh = worldShadowInLocal(curFrame().ang, h * 0.78);
                const lg = ctx.createLinearGradient(x, y, x + sh[0], y + sh[1]);
                lg.addColorStop(0, 'rgba(44,32,20,.34)'); lg.addColorStop(1, 'rgba(44,32,20,.02)');
                const dl = M.hypot(sh[0], sh[1]) || 1, nx = -sh[1] / dl, ny = sh[0] / dl;
                ctx.fillStyle = lg; ctx.beginPath();
                ctx.moveTo(x + nx * r * 0.85, y + ny * r * 0.85); ctx.lineTo(x - nx * r * 0.85, y - ny * r * 0.85);
                ctx.lineTo(x + sh[0] - nx * r * 0.3, y + sh[1] - ny * r * 0.3); ctx.lineTo(x + sh[0] + nx * r * 0.3, y + sh[1] + ny * r * 0.3);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = shape === 'beacon' ? pal.wall : '#999081';
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.8);
                if (shape === 'beacon') {
                    ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2);
                    ctx.fillStyle = pal.stoneHi; ctx.fillRect(x - r * 0.48, y - r * 0.48, r * 0.96, r * 0.96);
                } else {
                    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke();
                }
            },

            // [15] 多层塔楼（圆/八角/偏心斜塔/螺旋/灯塔）
            tower(x, y, r, o) {
                o = o || {};
                const tiers = o.tiers ?? 4, lean = !!o.lean, oct = !!o.oct, beacon = !!o.beacon, h = o.h ?? 52;
                const sh = worldShadowInLocal(curFrame().ang, M.max(r * 1.9, h * 0.68));
                const dl = M.hypot(sh[0], sh[1]) || 1, nx = -sh[1] / dl, ny = sh[0] / dl;
                const lg = ctx.createLinearGradient(x, y, x + sh[0], y + sh[1]);
                lg.addColorStop(0, 'rgba(44,32,20,.30)'); lg.addColorStop(1, 'rgba(44,32,20,.02)');
                ctx.fillStyle = lg; ctx.beginPath();
                ctx.moveTo(x + nx * r * 0.72, y + ny * r * 0.72); ctx.lineTo(x - nx * r * 0.72, y - ny * r * 0.72);
                ctx.lineTo(x + sh[0] - nx * r * 0.25, y + sh[1] - ny * r * 0.25); ctx.lineTo(x + sh[0] + nx * r * 0.25, y + sh[1] + ny * r * 0.25);
                ctx.closePath(); ctx.fill();

                kit.terrace(x - r * 1.12, y - r * 1.12, r * 2.24, r * 2.24, { steps: 1, h: 5 });
                const dx = lean ? r * 0.16 : 0, dy = lean ? r * 0.12 : 0;
                // 塔身逐层收分，最高一层保留可绘制的塔顶。
                const taper = M.min(.21, .8 / M.max(1,tiers-1));
                for (let t = 0; t < tiers; t++) {
                    const rr = r * (1 - t * taper), ox = x + dx * t * 0.6, oy = y + dy * t * 0.6;
                    ctx.fillStyle = 'rgba(46,34,22,.18)'; ctx.beginPath(); ctx.arc(ox + 2, oy + 2, rr, 0, TAU); ctx.fill();
                    const g = ctx.createRadialGradient(ox - rr * 0.28, oy - rr * 0.28, rr * 0.1, ox, oy, rr);
                    g.addColorStop(0, pal.hallHi); g.addColorStop(0.65, t % 2 ? pal.hallHi : pal.hall); g.addColorStop(1, pal.hallDark);
                    ctx.fillStyle = g; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.88);
                    ctx.beginPath();
                    if (oct) {
                        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + M.PI / 8; k ? ctx.lineTo(ox + M.cos(a) * rr, oy + M.sin(a) * rr) : ctx.moveTo(ox + M.cos(a) * rr, oy + M.sin(a) * rr); }
                        ctx.closePath();
                    } else ctx.arc(ox, oy, rr, 0, TAU);
                    ctx.fill(); ctx.stroke();
                }
                if (o.monumental && !pal.ruined) {
                    const sides=oct?8:12;
                    for(let t=0;t<tiers;t++) {
                        const rr=r*(1-t*taper), inner=t<tiers-1? r*(1-(t+1)*taper):rr*.27;
                        const ox=x+dx*t*.6,oy=y+dy*t*.6;
                        for(let k=0;k<sides;k++){
                            const a=k/sides*TAU+M.PI/8,b=a+TAU/sides;
                            ctx.beginPath();ctx.moveTo(ox+rr*M.cos(a),oy+rr*M.sin(a));ctx.lineTo(ox+rr*M.cos(b),oy+rr*M.sin(b));
                            ctx.lineTo(ox+inner*M.cos(b),oy+inner*M.sin(b));ctx.lineTo(ox+inner*M.cos(a),oy+inner*M.sin(a));ctx.closePath();
                            ctx.fillStyle=k<sides/2?'rgba(45,36,33,.18)':'rgba(249,221,170,.25)';ctx.fill();
                            ctx.strokeStyle='rgba(86,62,40,.48)';ctx.lineWidth=inkW(.55);ctx.stroke();
                        }
                    }
                    const topX=x+dx*(tiers-1)*.6,topY=y+dy*(tiers-1)*.6;
                    ctx.beginPath();ctx.arc(topX,topY,M.max(1,r*.075),0,TAU);ctx.fillStyle=pal.accent;ctx.fill();
                }
                if (beacon && !pal.ruined) {
                    const g = ctx.createRadialGradient(x, y, 2, x, y, r * 1.55);
                    g.addColorStop(0, 'rgba(252,216,104,.75)'); g.addColorStop(0.45, 'rgba(235,168,58,.20)'); g.addColorStop(1, 'rgba(235,168,58,0)');
                    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.55, 0, TAU); ctx.fill();
                    ctx.fillStyle = '#fff1b3'; ctx.beginPath(); ctx.arc(x, y, r * 0.21, 0, TAU); ctx.fill();
                }
            },

            // [16] 道路绘笔 + 喇叭形古径收口 + 自动跨溪流石拱小桥
            road(pts, w = 8, kind = 'paved', register = true, flareEnd = false) {
                if (!pts || pts.length < 4) return;
                if (register && occ) occ.forceAdd(kit.makeCapsule(pts, w * 0.65), 'road');
                ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
                for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
                if (kind === 'trail') {
                    ctx.strokeStyle = 'rgba(138,118,84,.58)'; ctx.lineWidth = w + 1.6; ctx.stroke();
                    ctx.strokeStyle = '#dfd2b0'; ctx.lineWidth = w; ctx.setLineDash([7, 4]); ctx.stroke();
                    ctx.setLineDash([]);
                } else {
                    ctx.strokeStyle = 'rgba(116,96,68,.72)'; ctx.lineWidth = w + 2.4; ctx.stroke();
                    ctx.strokeStyle = pal.walk; ctx.lineWidth = w; ctx.stroke();
                }
                if (flareEnd) {
                    const ex = pts[pts.length - 2], ey = pts[pts.length - 1];
                    ctx.fillStyle = pal.walk; ctx.beginPath(); ctx.arc(ex, ey, w * 1.18, 0, TAU); ctx.fill();
                    ctx.strokeStyle = 'rgba(116,96,68,.52)'; ctx.lineWidth = inkW(0.8); ctx.stroke();
                }
                ctx.restore();
                // 检测道路是否跨越原生溪流（occ.creeks），在交点处自动压入 Pass 2 石拱小桥（杜绝道路生碾水面！）
                const creeks = occ && occ.creeks;
                if (creeks && creeks.length) {
                    const wPts = [];
                    for (let i = 0; i < pts.length; i += 2) {
                        const wp = toWorld(pts[i], pts[i + 1]);
                        wPts.push(wp[0], wp[1]);
                    }
                    const hits = [];
                    for (let i = 2; i < wPts.length; i += 2) {
                        const ax = wPts[i - 2], ay = wPts[i - 1], bx = wPts[i], by = wPts[i + 1];
                        const dx = bx - ax, dy = by - ay, segL = M.hypot(dx, dy);
                        if (segL < 1) continue;
                        const ang = M.atan2(dy, dx);
                        for (const cr of creeks) {
                            for (let j = 3; j < cr.length; j += 3) {
                                const cx0 = cr[j - 3], cy0 = cr[j - 2], cx1 = cr[j], cy1 = cr[j + 1];
                                const denom = dx * (cy1 - cy0) - dy * (cx1 - cx0);
                                if (M.abs(denom) < 1e-6) continue;
                                const t = ((cx0 - ax) * (cy1 - cy0) - (cy0 - ay) * (cx1 - cx0)) / denom;
                                const u = ((cx0 - ax) * dy - (cy0 - ay) * dx) / denom;
                                if (t >= 0.04 && t <= 0.96 && u >= 0 && u <= 1) {
                                    const ix = ax + dx * t, iy = ay + dy * t;
                                    if (!hits.some(h => M.hypot(h.x - ix, h.y - iy) < 18)) {
                                        const cw = M.max(cr[j - 1] || 3, cr[j + 2] || 3);
                                        hits.push({ x: ix, y: iy, ang, span: M.max(14, cw * 2.2 + 8) });
                                    }
                                }
                            }
                        }
                    }
                    if (hits.length) {
                        const bw = M.max(w + 2.2, 7.5);
                        kit.queueWorld(2, () => {
                            for (const h of hits) {
                                const hs = h.span * 0.5, hb = bw * 0.5;
                                ctx.save();
                                ctx.translate(h.x, h.y);
                                ctx.rotate(h.ang);
                                const sh = worldShadowInLocal(h.ang, 4.5);
                                ctx.fillStyle = env.shadow;
                                ctx.fillRect(-hs + sh[0], -hb + sh[1], h.span, bw);
                                ctx.fillStyle = pal.stoneHi;
                                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                                ctx.fillRect(-hs, -hb, h.span, bw);
                                ctx.strokeStyle = 'rgba(116,96,68,.38)'; ctx.lineWidth = inkW(0.6);
                                for (let xx = -hs + 4; xx < hs - 2; xx += 4.5) {
                                    ctx.beginPath(); ctx.moveTo(xx, -hb + 1.2); ctx.lineTo(xx, hb - 1.2); ctx.stroke();
                                }
                                ctx.fillStyle = pal.wall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.85);
                                ctx.fillRect(-hs - 1.5, -hb - 1.4, h.span + 3, 2.2);
                                ctx.strokeRect(-hs - 1.5, -hb - 1.4, h.span + 3, 2.2);
                                ctx.fillRect(-hs - 1.5, hb - 0.8, h.span + 3, 2.2);
                                ctx.strokeRect(-hs - 1.5, hb - 0.8, h.span + 3, 2.2);
                                ctx.restore();
                            }
                        });
                    }
                }
            },

            // [17] 原生树冠（含防穿模版 tryTree）
            treeRaw(x, y, r = 4.8) {
                const sh = worldShadowInLocal(curFrame().ang, r * 0.65);
                ctx.fillStyle = env.treeShadow; ctx.beginPath(); ctx.arc(x + sh[0], y + sh[1], r * 0.94, 0, TAU); ctx.fill();
                ctx.fillStyle = env.wood; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
                ctx.fillStyle = env.leaf; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.54, 0, TAU); ctx.fill();
                ctx.strokeStyle = 'rgba(38,52,26,.54)'; ctx.lineWidth = inkW(0.55); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
            },
            tryTree(x, y, r = 4.8, pad = 2.5) {
                if (occ && !occ.tryAdd(kit.makeCircle(x, y, r), 'prop', pad, false)) return false;
                kit.treeRaw(x, y, r);
                return true;
            },

            // [可复用子模块 A] 12 类职能差异化防穿模建筑群落（彻底告别单一“三合院图章”！）
            // archetype 支持:
            //   'auto' (随机5态) | 'hydraulic-works' | 'warehouse' | 'customs-port' | 'toll-inn' |
            //   'tunnel-camp' | 'barracks' | 'horse-yard' | 'watch-enclosure' | 'coastal-depot' |
            //   'levee-yard' | 'village-cluster' | 'courtyard-L' | 'twin-bar' | 'cloister-yard' | 'courtyard-u'
            placeCourtyardSafe(x0, y0, w, d, doorSide = 'south', offsets, o) {
                o = o || {};
                const tries = offsets || [[0, 0], [14, 10], [-14, 10], [18, 22], [-18, 22], [28, 0], [-28, 0]];
                const autoPool = ['courtyard-L', 'twin-bar', 'cloister-yard', 'village-cluster', 'courtyard-u'];
                const arch = (!o.archetype || o.archetype === 'auto')
                    ? autoPool[M.floor(rng() * autoPool.length) % autoPool.length]
                    : o.archetype;

                const drawCrateStack = (sx, sy, cols, rows, sz) => {
                    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
                        const bx = sx + i * (sz + 1.4), by = sy + j * (sz + 1.4);
                        if (kit.detail) { kit.detail('crate', bx + sz / 2, by + sz / 2, sz); continue; }
                        ctx.fillStyle = (i + j) % 2 ? '#b89f72' : '#9c835c';
                        ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.55);
                        ctx.fillRect(bx, by, sz, sz); ctx.strokeRect(bx, by, sz, sz);
                    }
                };
                const drawHayOrStonePile = (px0, py0, r0, kind = 'hay') => {
                    if (kit.detail) return kit.detail(kind, px0, py0, r0);
                    const sh = worldShadowInLocal(curFrame().ang, r0 * 0.7);
                    ctx.fillStyle = env.shadow; ctx.beginPath(); ctx.arc(px0 + sh[0], py0 + sh[1], r0, 0, TAU); ctx.fill();
                    ctx.fillStyle = kind === 'hay' ? '#c8ad68' : '#9a9080';
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.65);
                    ctx.beginPath(); ctx.arc(px0, py0, r0, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.fillStyle = kind === 'hay' ? '#e2cb88' : '#bab09e';
                    ctx.beginPath(); ctx.arc(px0 - r0 * 0.22, py0 - r0 * 0.22, r0 * 0.44, 0, TAU); ctx.fill();
                };
                const wallPtsWithDoor = (x, y, cw, cd, side) => side === 'south'
                    ? [x + cw * 0.36, y + cd, x, y + cd, x, y, x + cw, y, x + cw, y + cd, x + cw * 0.64, y + cd]
                    : side === 'north'
                        ? [x + cw * 0.36, y, x, y, x, y + cd, x + cw, y + cd, x + cw, y, x + cw * 0.64, y]
                        : side === 'west'
                            ? [x, y + cd * 0.34, x, y, x + cw, y, x + cw, y + cd, x, y + cd, x, y + cd * 0.66]
                            : [x + cw, y + cd * 0.34, x + cw, y, x, y, x, y + cd, x + cw, y + cd, x + cw, y + cd * 0.66];

                for (const sc of [1.0, 0.84]) {
                    const cw = w * sc, cd = d * sc;
                    for (const [ox, oy] of tries) {
                        const x = x0 + ox, y = y0 + oy;
                        const shape = kit.makeOBB(x, y, cw, cd);
                        if (!occ || occ.tryAdd(shape, 'building', 3.5, false)) {
                            // 统一按 doorSide 将内部建筑布局旋转对齐，使正门永远开在基准正南中点（绝不出现兵营或草垛堵门！）
                            const rotMap = { south: 0, west: M.PI * 0.5, north: M.PI, east: -M.PI * 0.5 };
                            const doorRot = rotMap[doorSide] || 0;
                            const swapped = doorSide === 'west' || doorSide === 'east';
                            const lx = -(swapped ? cd : cw) * 0.5;
                            const ly = -(swapped ? cw : cd) * 0.5;
                            const lw = swapped ? cd : cw;
                            const ld = swapped ? cw : cd;
                            const pad = M.max(3, lw * 0.055);
                            const ww = M.max(1.8, lw * 0.030);

                            kit.pushFrame(x + cw * 0.5, y + cd * 0.5, doorRot);

                            if (arch === 'warehouse') {
                                // 漕运/海运/铁路大型排仓：开放石砌晒粮装卸坪 + 平行长条大仓 + 整齐货垛（正南为装卸出入口）
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 2.5 });
                                const nBars = ld > 72 ? 3 : 2;
                                const barH = M.max(10, (ld * 0.56) / nBars - 4);
                                for (let k = 0; k < nBars; k++) {
                                    const by = ly + pad + k * (barH + 4.5);
                                    kit.hall(lx + pad, by, lw * 0.64, barH, { h: 9.5, isHall: false });
                                }
                                drawCrateStack(lx + lw * 0.72, ly + pad + 3, 2, 3, M.max(3.4, lw * 0.056));
                                drawCrateStack(lx + pad + 2, ly + ld - pad - 10, 2, 1, M.max(3.4, lw * 0.054));
                            } else if (arch === 'customs-port') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'stone', h: 3.5 });
                                kit.hall(lx + pad, ly + pad, lw - pad * 2, ld * 0.28, { h: 11, isHall: false });
                                kit.terrace(lx + pad, ly + ld * 0.42, lw * 0.40, ld * 0.36, { steps: 1, kind: 'hi', h: 4 });
                                kit.dome(lx + pad + lw * 0.20, ly + ld * 0.60, M.min(lw, ld) * 0.14, { h: 15, ribs: 8 });
                                kit.tower(lx + lw - pad - 11, ly + ld * 0.58, 7.2, { tiers: 2, h: 22 });
                                drawCrateStack(lx + lw * 0.56, ly + ld * 0.44, 2, 2, 3.8);
                            } else if (arch === 'hydraulic-works') {
                                kit.terrace(lx, ly, lw * 0.72, ld * 0.54, { steps: 1, kind: 'stone', h: 3.5 });
                                kit.terrace(lx, ly + ld * 0.48, lw, ld * 0.52, { steps: 1, kind: 'walk', h: 2.0, outline: false });
                                kit.hall(lx + pad, ly + pad, lw * 0.58, ld * 0.36, { h: 10, isHall: true });
                                kit.pavilion(lx + lw * 0.84, ly + ld * 0.28, M.max(6.0, ld * 0.13), { style: 'auto', h: 12 });
                                drawHayOrStonePile(lx + lw * 0.18, ly + ld * 0.74, 5.4, 'stone');
                                drawHayOrStonePile(lx + lw * 0.32, ly + ld * 0.78, 4.8, 'stone');
                                ctx.fillStyle = '#7e5a38'; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.6);
                                ctx.fillRect(lx + lw * 0.66, ly + ld * 0.66, lw * 0.24, 6.0); ctx.strokeRect(lx + lw * 0.66, ly + ld * 0.66, lw * 0.24, 6.0);
                            } else if (arch === 'toll-inn') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 2.2 });
                                kit.hall(lx + pad, ly + pad, lw * 0.62, ld * 0.36, { h: 9, isHall: false });
                                kit.hall(lx + pad, ly + ld * 0.44, lw * 0.26, ld * 0.40, { h: 8, isHall: false });
                                kit.pavilion(lx + lw * 0.80, ly + ld * 0.28, M.max(5.2, ld * 0.12), { style: 'east-oct', h: 10 });
                                ctx.strokeStyle = '#6c4d32'; ctx.lineWidth = inkW(1.1);
                                ctx.beginPath(); ctx.moveTo(lx + lw * 0.68, ly + ld * 0.62); ctx.lineTo(lx + lw * 0.90, ly + ld * 0.62); ctx.stroke();
                                kit.treeRaw(lx + lw * 0.82, ly + ld * 0.80, M.max(3.4, lw * 0.056));
                            } else if (arch === 'tunnel-camp') {
                                kit.softTerrainBlend(lw * 0.65, ld * 0.65, '166,154,132', 0.45, 0, 0);
                                kit.hall(lx + pad, ly + pad, lw * 0.54, ld * 0.34, { h: 8.5, isHall: false });
                                kit.hall(lx + lw * 0.40, ly + ld * 0.54, lw * 0.50, ld * 0.30, { h: 8, isHall: false });
                                drawHayOrStonePile(lx + lw * 0.80, ly + ld * 0.28, 6.8, 'stone');
                                drawRubbleFan(lx + lw * 0.78, ly + ld * 0.30, 0.5, TAU, 7, 2.2);
                                drawCrateStack(lx + pad + 2, ly + ld * 0.56, 2, 2, 3.6);
                            } else if (arch === 'barracks') {
                                // 夯土军营校场：基准正南开大门！中军厅坐北朝南，东西兵舍分列两侧，正门前方为开阔校场绝不堵门！
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'stone', h: 3.5 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww * 1.25, { crenels: true, crenelSide: -1, register: false });
                                for (const [cx0, cy0] of [[lx, ly], [lx + lw, ly], [lx, ly + ld], [lx + lw, ly + ld]]) {
                                    kit.terrace(cx0 - 4, cy0 - 4, 8, 8, { steps: 1, kind: 'hi', h: 6 });
                                }
                                kit.hall(lx + lw * 0.22, ly + pad + 2, lw * 0.56, ld * 0.25, { h: 11, doubleEave: true, isHall: true });
                                kit.hall(lx + pad + 2, ly + ld * 0.38, lw * 0.19, ld * 0.48, { h: 7.5, isHall: false });
                                kit.hall(lx + lw - pad - 2 - lw * 0.19, ly + ld * 0.38, lw * 0.19, ld * 0.48, { h: 7.5, isHall: false });
                                ctx.strokeStyle = 'rgba(116,96,64,.45)'; ctx.lineWidth = inkW(0.7);
                                ctx.strokeRect(lx + lw * 0.32, ly + ld * 0.42, lw * 0.36, ld * 0.40);
                            } else if (arch === 'horse-yard') {
                                // 军马厩与草料场：基准正南大敞口！北侧长马棚 + 西侧草棚 + 东角三座草料垛 + 正中饮马池，正南门前全敞开零堵门！
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 2.0 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww * 0.9, { register: false });
                                kit.hall(lx + pad + 2, ly + pad + 2, lw - pad * 2 - 4, ld * 0.24, { h: 7.5, isHall: false });
                                kit.hall(lx + pad + 2, ly + ld * 0.36, lw * 0.20, ld * 0.48, { h: 7.0, isHall: false });
                                const px0 = lx + lw * 0.50, py0 = ly + ld * 0.58, pr = M.min(lw, ld) * 0.135;
                                if (kit.detail) kit.detail('well', px0, py0, pr);
                                else {
                                ctx.fillStyle = pal.stoneHi; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.8);
                                ctx.beginPath(); ctx.arc(px0, py0, pr, 0, TAU); ctx.fill(); ctx.stroke();
                                ctx.fillStyle = env.pool; ctx.beginPath(); ctx.arc(px0, py0, pr * 0.72, 0, TAU); ctx.fill();
                                }
                                drawHayOrStonePile(lx + lw * 0.82, ly + ld * 0.42, 4.8, 'hay');
                                drawHayOrStonePile(lx + lw * 0.82, ly + ld * 0.60, 4.6, 'hay');
                                drawHayOrStonePile(lx + lw * 0.82, ly + ld * 0.78, 4.2, 'hay');
                            } else if (arch === 'watch-enclosure') {
                                // 烽燧/栈驿戍卒小土坞：基准正南敞开！北侧贴墙小哨舍 + 东角狼烟薪垛
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 2.0, outline: false });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww * 1.1, { register: false });
                                kit.hall(lx + pad + 2, ly + pad + 2, lw * 0.52, ld * 0.30, { h: 7.5, isHall: false });
                                drawHayOrStonePile(lx + lw * 0.78, ly + ld * 0.32, 4.6, 'hay');
                                drawHayOrStonePile(lx + lw * 0.82, ly + ld * 0.56, 4.8, 'hay');
                                drawHayOrStonePile(lx + lw * 0.22, ly + ld * 0.68, 4.2, 'hay');
                            } else if (arch === 'coastal-depot') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'stone', h: 3.0 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww * 1.2, { register: false });
                                kit.terrace(lx + lw * 0.14, ly + ld * 0.16, lw * 0.46, ld * 0.54, { steps: 2, kind: 'hi', h: 8 });
                                kit.dome(lx + lw * 0.37, ly + ld * 0.43, M.min(lw, ld) * 0.16, { h: 11, ribs: 6 });
                                kit.hall(lx + lw * 0.68, ly + ld * 0.16, lw * 0.20, ld * 0.56, { h: 7.5, isHall: false });
                            } else if (arch === 'levee-yard') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 1.8 });
                                kit.hall(lx + pad, ly + pad, lw * 0.48, ld * 0.32, { h: 8, isHall: false });
                                drawCrateStack(lx + pad + 2, ly + ld * 0.46, 3, 2, M.max(3.8, lw * 0.06));
                                drawHayOrStonePile(lx + lw * 0.74, ly + ld * 0.32, 5.6, 'stone');
                                drawHayOrStonePile(lx + lw * 0.78, ly + ld * 0.66, 6.0, 'stone');
                            } else if (arch === 'village-cluster') {
                                const gx = lx + lw * 0.52, gy = ly + ld * 0.54, gr = M.min(lw, ld) * 0.23;
                                ctx.fillStyle = '#dfd0a4'; ctx.strokeStyle = 'rgba(116,96,62,.52)'; ctx.lineWidth = inkW(0.8);
                                ctx.beginPath(); ctx.arc(gx, gy, gr, 0, TAU); ctx.fill(); ctx.stroke();
                                const huts = [
                                    [lx + lw * 0.08, ly + ld * 0.08, lw * 0.36, ld * 0.26, -0.06],
                                    [lx + lw * 0.56, ly + ld * 0.10, lw * 0.32, ld * 0.24, 0.08],
                                    [lx + lw * 0.06, ly + ld * 0.60, lw * 0.26, ld * 0.24, 0.05],
                                    [lx + lw * 0.68, ly + ld * 0.62, lw * 0.24, ld * 0.22, -0.09]
                                ];
                                for (const [hx, hy, hw0, hd0, rot] of huts) {
                                    kit.pushFrame(hx + hw0 * 0.5, hy + hd0 * 0.5, rot);
                                    kit.hall(-hw0 * 0.5, -hd0 * 0.5, hw0, hd0, { h: 7.5, isHall: false });
                                    kit.popFrame();
                                }
                                kit.treeRaw(lx + lw * 0.40, ly + ld * 0.84, 3.8);
                                kit.treeRaw(lx + lw * 0.90, ly + ld * 0.42, 3.4);
                            } else if (arch === 'courtyard-L') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'stone', h: 3.0 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww, { register: false });
                                kit.hall(lx + pad + 2, ly + pad + 2, lw - pad * 2 - 4, ld * 0.28, { h: 10, isHall: false });
                                kit.hall(lx + pad + 2, ly + ld * 0.38, lw * 0.24, ld * 0.46, { h: 8, isHall: false });
                                ctx.fillStyle = 'rgba(130,156,88,.55)';
                                ctx.fillRect(lx + lw * 0.44, ly + ld * 0.42, lw * 0.42, ld * 0.36);
                                ctx.fillStyle = env.pool;
                                ctx.fillRect(lx + lw * 0.54, ly + ld * 0.50, lw * 0.22, ld * 0.18);
                                kit.treeRaw(lx + lw * 0.48, ly + ld * 0.46, 3.2);
                                kit.treeRaw(lx + lw * 0.82, ly + ld * 0.72, 3.0);
                            } else if (arch === 'twin-bar') {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'walk', h: 3.0 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww, { register: false });
                                kit.hall(lx + pad + 2, ly + pad + 3, lw * 0.26, ld - pad * 2 - 6, { h: 8.5, isHall: false });
                                kit.hall(lx + lw - pad - 2 - lw * 0.26, ly + pad + 3, lw * 0.26, ld - pad * 2 - 6, { h: 8.5, isHall: false });
                                kit.pavilion(lx + lw * 0.5, ly + ld * 0.30, M.max(4.6, M.min(lw, ld) * 0.11), { style: 'auto', h: 10 });
                            } else if (arch === 'cloister-yard') {
                                kit.courtyardEnclosure(lx, ly, lw, ld, { doors: ['south'], style: 'cloister', wallW: ww * 1.2, registerWalls: false });
                                kit.gardenPool(lx + lw * 0.28, ly + ld * 0.26, lw * 0.44, ld * 0.42, { style: 'fountain-plaza' });
                            } else {
                                kit.terrace(lx, ly, lw, ld, { steps: 1, kind: 'stone', h: 3.5 });
                                kit.wallPolyline(wallPtsWithDoor(lx, ly, lw, ld, 'south'), ww, { register: false });
                                kit.hall(lx + pad + 3, ly + pad + 2, lw - pad * 2 - 6, ld * 0.32, { h: 9.5, isHall: false });
                                kit.hall(lx + pad, ly + ld * 0.46, lw * 0.22, ld * 0.36, { h: 7.2, isHall: false });
                                kit.hall(lx + lw - pad - lw * 0.22, ly + ld * 0.46, lw * 0.22, ld * 0.36, { h: 7.2, isHall: false });
                                const pick = M.floor(rng() * 3);
                                if (pick === 0) {
                                    ctx.fillStyle = pal.stoneHi; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.7);
                                    ctx.beginPath(); ctx.arc(lx + lw * 0.5, ly + ld * 0.64, 4.2, 0, TAU); ctx.fill(); ctx.stroke();
                                    ctx.fillStyle = env.pool; ctx.beginPath(); ctx.arc(lx + lw * 0.5, ly + ld * 0.64, 2.4, 0, TAU); ctx.fill();
                                } else if (pick === 1) {
                                    kit.treeRaw(lx + lw * 0.40, ly + ld * 0.60, 3.4);
                                    kit.treeRaw(lx + lw * 0.60, ly + ld * 0.70, 3.0);
                                } else {
                                    kit.terrace(lx + lw * 0.38, ly + ld * 0.74, lw * 0.24, 4.2, { steps: 1, kind: 'hi', h: 3 });
                                }
                            }
                            kit.popFrame();

                            // 计算当前帧坐标下的精确院门外沿中心与正交外法向引导点（保证道路垂直正交进出院门，绝不穿墙撞房顶！）
                            const gateX = doorSide === 'west' ? x : doorSide === 'east' ? x + cw : x + cw * 0.5;
                            const gateY = doorSide === 'north' ? y : doorSide === 'south' ? y + cd : y + cd * 0.5;
                            const nx = doorSide === 'west' ? -1 : doorSide === 'east' ? 1 : 0;
                            const ny = doorSide === 'north' ? -1 : doorSide === 'south' ? 1 : 0;
                            const lead = 16;
                            return { x, y, w: cw, d: cd, archetype: arch, doorSide, gateX, gateY, outX: gateX + nx * lead, outY: gateY + ny * lead };
                        }
                    }
                }
                return null;
            },

            // [可复用子模块 B] 多层收分悬园叠台（严格避开南向仪阶，绝不穿模！）
            terraceStack(cx, cy, bw, bd, tiers = 4, o) {
                o = o || {};
                const hasPool = o.hasPool !== false;
                const clearStairAngle = o.stairDir ?? (M.PI * 0.5);
                for (let t = 0; t < tiers; t++) {
                    const f = 1 - t * (0.76 / tiers);
                    const tw = bw * f, td = bd * f;
                    kit.terrace(cx - tw * 0.5, cy - td * 0.5, tw, td, { steps: 1, kind: t % 2 ? 'hi' : 'stone', h: 6 + t * 3.5 });
                    // 绿带描边
                    ctx.strokeStyle = 'rgba(104,130,72,.46)'; ctx.lineWidth = M.max(1.4, tw * 0.032);
                    ctx.strokeRect(cx - tw * 0.45, cy - td * 0.45, tw * 0.90, td * 0.90);
                    const nT = M.max(4, 9 - t);
                    for (let k = 0; k < nT; k++) {
                        const a = k / nT * TAU + t * 0.44;
                        const da = M.abs(M.atan2(M.sin(a - clearStairAngle), M.cos(a - clearStairAngle)));
                        if (da < 0.46) continue; // 严格留出仪阶/水瀑净空走廊！
                        kit.treeRaw(cx + M.cos(a) * tw * 0.44, cy + M.sin(a) * td * 0.44, M.max(2.4, 4.4 - t * 0.42));
                    }
                }
                if (hasPool) {
                    ctx.fillStyle = env.pool;
                    ctx.fillRect(cx - bw * 0.14, cy + bd * 0.01, bw * 0.28, bd * 0.12);
                    ctx.strokeStyle = env.waterInk; ctx.lineWidth = inkW(0.68);
                    ctx.strokeRect(cx - bw * 0.14, cy + bd * 0.01, bw * 0.28, bd * 0.12);
                }
                kit.hall(cx - bw * 0.18, cy - bd * 0.19, bw * 0.36, bd * 0.17, { h: 16, doubleEave: true, isHall: true });
                const stW = M.max(7, bw * 0.11);
                kit.stair(cx - stW * 0.5, cy + bd * 0.14, stW, bd * 0.36, false);
            },

            // [可复用子模块 C] 礼制神道 + 石像生/列树 + 牌坊阙门
            axialProcession(x0, y0, length, width = 14) {
                kit.terrace(x0 - width * 0.5, y0, width, length, { steps: 1, kind: 'walk', h: 1.5, outline: false });
                ctx.strokeStyle = 'rgba(104,82,56,.48)'; ctx.lineWidth = inkW(0.75);
                ctx.beginPath();
                ctx.moveTo(x0 - width * 0.5, y0); ctx.lineTo(x0 - width * 0.5, y0 + length);
                ctx.moveTo(x0 + width * 0.5, y0); ctx.lineTo(x0 + width * 0.5, y0 + length);
                ctx.stroke();
                const pairs = M.max(3, M.min(10, M.floor(length / 26)));
                for (let k = 1; k <= pairs; k++) {
                    const py = y0 + length * (k / (pairs + 1));
                    kit.monolith(x0 - width * 0.78, py, 2.3, 10, 'stone');
                    kit.monolith(x0 + width * 0.78, py, 2.3, 10, 'stone');
                }
                // 外端双阙门
                kit.bastion(x0 - width * 0.82, y0 + length - 8, 12, 12, { register: false });
                kit.bastion(x0 + width * 0.82, y0 + length - 8, 12, 12, { register: false });
            },

            // ============================================================
            // 2.5 高组合性人文奇观乐高预制件扩展库（供程序化随机拼装）
            //     全部遵循：恒定世界 NW45° 光影 + 3 文化 + 4 状态退化 + 刚体防穿模
            // ============================================================

            // [18] 回廊围合院落 / 宫墙环廓 / 修道院中庭
            courtyardEnclosure(x, y, w, d, o) {
                o = o || {};
                const wallW = o.wallW ?? M.max(3.2, M.min(7.5, M.min(w, d) * 0.042));
                const doors = new Set(o.doors || ['south']);
                const doorRatio = o.doorRatio ?? 0.24;
                const cornerTowers = o.cornerTowers || 'none'; // none | bastion | pavilion | dome
                const style = o.style || 'wall'; // wall | cloister | roofed
                const crenels = !!o.crenels;
                const fillCourt = o.fillCourt !== false;

                if (fillCourt) {
                    kit.terrace(x, y, w, d, { steps: 1, kind: o.courtKind || 'walk', h: o.h ?? 3, outline: false, register: !!o.register, layer: 'foundation' });
                }

                // 按门洞切分四边墙段（绝不在门洞处画贯穿黑线，门洞无缝接 streetMouth）
                const halfGapX = w * doorRatio * 0.5, halfGapY = d * doorRatio * 0.5;
                const cx = x + w * 0.5, cy = y + d * 0.5;
                const drawEdge = (pts, side) => {
                    if (style === 'cloister') {
                        const len = M.hypot(pts[2] - pts[0], pts[3] - pts[1]);
                        kit.colonnade(pts[0], pts[1], pts[2], pts[3], M.max(3, M.round(len / 9)), M.max(1.5, wallW * 0.34));
                    } else if (style === 'roofed') {
                        const horiz = M.abs(pts[2] - pts[0]) >= M.abs(pts[3] - pts[1]);
                        const rw = horiz ? M.abs(pts[2] - pts[0]) : wallW * 2.1;
                        const rd = horiz ? wallW * 2.1 : M.abs(pts[3] - pts[1]);
                        kit.hall(M.min(pts[0], pts[2]) - (horiz ? 0 : rw * 0.5), M.min(pts[1], pts[3]) - (horiz ? rd * 0.5 : 0), rw, rd, { h: 8, isHall: false });
                    } else {
                        kit.wallPolyline(pts, wallW, { crenels, crenelSide: side, register: o.registerWalls !== false });
                    }
                };

                // 北边
                if (doors.has('north')) {
                    drawEdge([x, y, cx - halfGapX, y], -1);
                    drawEdge([cx + halfGapX, y, x + w, y], -1);
                    kit.streetMouth(cx - halfGapX, y - wallW * 1.1, halfGapX * 2, wallW * 2.2, false);
                } else drawEdge([x, y, x + w, y], -1);
                // 南边
                if (doors.has('south')) {
                    drawEdge([x, y + d, cx - halfGapX, y + d], 1);
                    drawEdge([cx + halfGapX, y + d, x + w, y + d], 1);
                    kit.streetMouth(cx - halfGapX, y + d - wallW * 1.1, halfGapX * 2, wallW * 2.2, false);
                } else drawEdge([x, y + d, x + w, y + d], 1);
                // 西边
                if (doors.has('west')) {
                    drawEdge([x, y, x, cy - halfGapY], 1);
                    drawEdge([x, cy + halfGapY, x, y + d], 1);
                    kit.streetMouth(x - wallW * 1.1, cy - halfGapY, wallW * 2.2, halfGapY * 2, true);
                } else drawEdge([x, y, x, y + d], 1);
                // 东边
                if (doors.has('east')) {
                    drawEdge([x + w, y, x + w, cy - halfGapY], -1);
                    drawEdge([x + w, cy + halfGapY, x + w, y + d], -1);
                    kit.streetMouth(x + w - wallW * 1.1, cy - halfGapY, wallW * 2.2, halfGapY * 2, true);
                } else drawEdge([x + w, y, x + w, y + d], -1);

                // 四角角楼/宣礼塔/攒尖亭
                if (cornerTowers !== 'none') {
                    const cr = M.max(5.5, M.min(13, M.min(w, d) * 0.085));
                    for (const [tx, ty] of [[x, y], [x + w, y], [x, y + d], [x + w, y + d]]) {
                        if (cornerTowers === 'bastion') kit.bastion(tx, ty, cr * 1.7, cr * 1.7, { register: false });
                        else if (cornerTowers === 'dome') kit.dome(tx, ty, cr, { h: 16, ribs: 8 });
                        else kit.pavilion(tx, ty, cr, { style: 'auto', h: 15 });
                    }
                }
            },

            // [19] 园林水景套件（四分波斯园 / 倒影镜池 / 喷泉广场 / 金水玉带河）
            gardenPool(x, y, w, d, o) {
                o = o || {};
                const style = o.style || 'mirror'; // mirror | chahar-bagh | fountain-plaza | golden-stream
                const dry = state === 'ruin' || state === 'lost' || state === 'abandoned';
                const waterCol = dry ? '#b8ad8e' : env.pool;
                const cx = x + w * 0.5, cy = y + d * 0.5;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(x, y, w, d), 'foundation');

                if (style === 'chahar-bagh') {
                    // 四分园：四个青绿植栽象限 + 十字石砌水渠 + 中心八角喷泉池
                    const cw = M.max(5, M.min(w, d) * 0.09);
                    const qw = (w - cw) * 0.5, qd = (d - cw) * 0.5;
                    for (const [qx, qy] of [[x, y], [x + qw + cw, y], [x, y + qd + cw], [x + qw + cw, y + qd + cw]]) {
                        ctx.fillStyle = dry ? 'rgba(176,164,126,.46)' : 'rgba(128,154,88,.62)';
                        ctx.fillRect(qx + 2, qy + 2, qw - 4, qd - 4);
                        ctx.strokeStyle = 'rgba(84,102,54,.55)'; ctx.lineWidth = inkW(0.7);
                        ctx.strokeRect(qx + 2, qy + 2, qw - 4, qd - 4);
                        if (o.trees !== false) {
                            const tr = M.max(2.2, M.min(4.2, M.min(qw, qd) * 0.14));
                            kit.treeRaw(qx + qw * 0.30, qy + qd * 0.30, tr);
                            kit.treeRaw(qx + qw * 0.70, qy + qd * 0.30, tr);
                            kit.treeRaw(qx + qw * 0.30, qy + qd * 0.70, tr);
                            kit.treeRaw(qx + qw * 0.70, qy + qd * 0.70, tr);
                        }
                    }
                    ctx.fillStyle = pal.stoneHi;
                    ctx.fillRect(cx - cw * 0.5 - 2, y, cw + 4, d);
                    ctx.fillRect(x, cy - cw * 0.5 - 2, w, cw + 4);
                    ctx.fillStyle = waterCol;
                    ctx.fillRect(cx - cw * 0.36, y + 2, cw * 0.72, d - 4);
                    ctx.fillRect(x + 2, cy - cw * 0.36, w - 4, cw * 0.72);
                    const fr = M.max(6, cw * 1.05);
                    ctx.fillStyle = pal.stoneHi; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.8);
                    ctx.beginPath(); ctx.arc(cx, cy, fr, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.fillStyle = waterCol; ctx.beginPath(); ctx.arc(cx, cy, fr * 0.72, 0, TAU); ctx.fill();
                    if (!dry) { ctx.fillStyle = '#e8f5f6'; ctx.beginPath(); ctx.arc(cx, cy, fr * 0.22, 0, TAU); ctx.fill(); }
                } else if (style === 'golden-stream') {
                    // 东亚弧形金水玉带河 + 1/3/5 座白玉拱桥
                    const bridges = o.bridges ?? 3;
                    const riverH = M.max(9, d * 0.42);
                    ctx.save();
                    const x0 = x + (riverH + 5) / 2, x1 = x + w - (riverH + 5) / 2;
                    ctx.strokeStyle = pal.stoneHi; ctx.lineWidth = riverH + 5; ctx.lineCap = 'round';
                    ctx.beginPath(); ctx.moveTo(x0, cy + d * 0.18); ctx.quadraticCurveTo(cx, cy - d * 0.26, x1, cy + d * 0.18); ctx.stroke();
                    ctx.strokeStyle = env.waterInk; ctx.lineWidth = riverH + 1; ctx.stroke();
                    ctx.strokeStyle = waterCol; ctx.lineWidth = riverH; ctx.stroke();
                    for (let k = 0; k < bridges; k++) {
                        const t = bridges === 1 ? 0.5 : 0.24 + (k / (bridges - 1)) * 0.52;
                        const bx = x0 + (x1 - x0) * t;
                        const by = (1 - t) * (1 - t) * (cy + d * 0.18) + 2 * (1 - t) * t * (cy - d * 0.26) + t * t * (cy + d * 0.18);
                        const bw0 = k === M.floor(bridges / 2) ? 9.5 : 6.5;
                        kit.terrace(bx - bw0 * 0.5, by - riverH * 0.72, bw0, riverH * 1.44, { steps: 1, kind: 'hi', h: 3 });
                    }
                    ctx.restore();
                } else if (style === 'fountain-plaza') {
                    const r = M.min(w, d) * 0.48;
                    ctx.fillStyle = pal.walk; ctx.strokeStyle = 'rgba(104,82,56,.58)'; ctx.lineWidth = inkW(0.9);
                    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.strokeStyle = 'rgba(124,104,74,.28)'; ctx.lineWidth = inkW(0.5);
                    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + M.cos(a) * r, cy + M.sin(a) * r); ctx.stroke(); }
                    ctx.fillStyle = pal.stoneHi; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.85);
                    ctx.beginPath(); ctx.arc(cx, cy, r * 0.48, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.fillStyle = waterCol; ctx.beginPath(); ctx.arc(cx, cy, r * 0.36, 0, TAU); ctx.fill();
                    if (!dry) { ctx.fillStyle = '#e8f5f6'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.12, 0, TAU); ctx.fill(); }
                } else {
                    // 倒影镜池（石驳岸 + 内水纹 + 可选池畔列树）
                    kit.terrace(x - 3, y - 3, w + 6, d + 6, { steps: 1, kind: 'hi', h: 2.5 });
                    ctx.fillStyle = waterCol; ctx.fillRect(x, y, w, d);
                    ctx.strokeStyle = env.waterInk; ctx.lineWidth = inkW(0.8); ctx.strokeRect(x, y, w, d);
                    if (!dry) {
                        ctx.strokeStyle = 'rgba(232,246,248,.42)'; ctx.lineWidth = inkW(0.6);
                        ctx.beginPath(); ctx.moveTo(x + w * 0.16, cy); ctx.lineTo(x + w * 0.84, cy); ctx.stroke();
                    } else {
                        drawRubbleFan(cx, cy, 0.4, TAU, 5, 2.2);
                    }
                }
            },

            // [20] 恒定光照四坡金字塔 / 阶梯神庙 / 覆斗截顶帝陵
            pyramid(cx, cy, size, o) {
                o = o || {};
                const kind = o.kind || 'smooth'; // smooth | stepped | frustum | ziggurat
                const tiers = o.tiers ?? 5;
                const stairSides = new Set(o.stairSides || (kind === 'ziggurat' || kind === 'stepped' ? ['south'] : []));
                const s2 = size * 0.5;
                const h = o.h ?? size * 0.55;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(cx - s2, cy - s2, size, size), 'building');

                const sh = worldShadowInLocal(curFrame().ang, h * 0.56);
                if (kind === 'stepped' || kind === 'ziggurat') {
                    for (let t = 0; t < tiers; t++) {
                        const f = 1 - t * (0.76 / tiers);
                        const tw = size * f;
                        kit.terrace(cx - tw * 0.5, cy - tw * 0.5, tw, tw, { steps: 1, kind: t % 2 ? 'hi' : 'stone', h: 5 + t * 2.5 });
                    }
                    const stW = M.max(5.5, size * 0.12), stL = size * 0.42;
                    if (stairSides.has('south')) kit.stair(cx - stW * 0.5, cy + size * 0.08, stW, stL, false);
                    if (stairSides.has('north')) kit.stair(cx - stW * 0.5, cy - size * 0.50, stW, stL, false);
                    if (stairSides.has('east'))  kit.stair(cx + size * 0.08, cy - stW * 0.5, stL, stW, true);
                    if (stairSides.has('west'))  kit.stair(cx - size * 0.50, cy - stW * 0.5, stL, stW, true);
                    if (o.topShrine !== false) {
                        const topW = size * 0.24;
                        kit.hall(cx - topW * 0.5, cy - topW * 0.42, topW, topW * 0.84, { h: 12, isHall: true });
                    }
                    return;
                }

                // 渐隐 45° 尖锥斜影（恒定世界东南 45°）
                const sg = ctx.createLinearGradient(cx, cy, cx + sh[0] * 1.9, cy + sh[1] * 1.9);
                sg.addColorStop(0, 'rgba(44,32,20,.30)'); sg.addColorStop(1, 'rgba(44,32,20,.02)');
                ctx.fillStyle = sg;
                ctx.beginPath();
                ctx.moveTo(cx + s2, cy - s2); ctx.lineTo(cx + sh[0] * 1.9, cy + sh[1] * 1.9);
                ctx.lineTo(cx - s2, cy + s2); ctx.lineTo(cx + s2, cy + s2);
                ctx.closePath(); ctx.fill();

                // 按局部光照反向量动态分配四坡明暗
                const lx = -sh[0], ly = -sh[1], ln = M.hypot(lx, ly) || 1;
                const faces = [
                    [[[cx - s2, cy - s2], [cx + s2, cy - s2], [cx, cy]], [0, -1]],
                    [[[cx - s2, cy - s2], [cx - s2, cy + s2], [cx, cy]], [-1, 0]],
                    [[[cx + s2, cy - s2], [cx + s2, cy + s2], [cx, cy]], [1, 0]],
                    [[[cx - s2, cy + s2], [cx + s2, cy + s2], [cx, cy]], [0, 1]]
                ];
                for (const [tri, [nx, ny]] of faces) {
                    const dot = (nx * lx + ny * ly) / ln;
                    ctx.fillStyle = dot > 0.35 ? pal.stoneHi : dot > -0.1 ? pal.stone : dot > -0.55 ? pal.wallDark : '#6d604c';
                    ctx.beginPath(); ctx.moveTo(tri[0][0], tri[0][1]); ctx.lineTo(tri[1][0], tri[1][1]); ctx.lineTo(tri[2][0], tri[2][1]); ctx.closePath(); ctx.fill();
                }
                ctx.strokeStyle = 'rgba(58,46,32,.26)'; ctx.lineWidth = inkW(0.55);
                for (const f of [0.30, 0.56, 0.78]) ctx.strokeRect(cx - s2 * f, cy - s2 * f, size * f, size * f);
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.0); ctx.strokeRect(cx - s2, cy - s2, size, size);
                ctx.beginPath();
                ctx.moveTo(cx - s2, cy - s2); ctx.lineTo(cx + s2, cy + s2);
                ctx.moveTo(cx + s2, cy - s2); ctx.lineTo(cx - s2, cy + s2);
                ctx.stroke();

                if (kind === 'frustum') {
                    const cap = s2 * 0.32;
                    kit.terrace(cx - cap, cy - cap, cap * 2, cap * 2, { steps: 1, kind: 'hi', h: 3 });
                } else if (o.capAccent !== false) {
                    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy, M.max(2.2, s2 * 0.08), 0, TAU); ctx.fill();
                }
                if (state === 'ruin' || state === 'lost' || state === 'breach') {
                    drawRubbleFan(cx + s2 * 0.78, cy + s2 * 0.72, 0.8, 1.8, 7, M.max(2.0, s2 * 0.07));
                }
            },

            // [21] 重檐角亭 / 八角攒尖亭 / 宣礼塔 / 钟塔
            pavilion(cx, cy, r, o) {
                o = o || {};
                const rawStyle = o.style || 'auto';
                const style = rawStyle === 'auto' ? (culture === 'east' ? 'east-oct' : culture === 'mideast' ? 'minaret' : 'west-belfry') : rawStyle;
                const h = o.h ?? (style === 'minaret' ? 42 : style === 'west-belfry' ? 30 : 18);
                if (o.register && occ) occ.forceAdd(kit.makeCircle(cx, cy, r * 1.15), 'building');
                if (state === 'ruin' || state === 'lost') {
                    kit.terrace(cx - r, cy - r, r * 2, r * 2, { steps: 1, kind: 'stone', h: 2.5 });
                    drawRubbleFan(cx, cy, 0.6, TAU, 6, M.max(1.8, r * 0.35));
                    return;
                }
                if (style === 'minaret') {
                    kit.tower(cx, cy, r * 0.76, { tiers: 3, oct: false, h });
                    return;
                }
                const sh = worldShadowInLocal(curFrame().ang, h * 0.48);
                if (style === 'west-belfry') {
                    const s = r * 1.75;
                    ctx.fillStyle = env.shadow; ctx.fillRect(cx - s * 0.5 + sh[0], cy - s * 0.5 + sh[1], s, s);
                    kit.terrace(cx - s * 0.5, cy - s * 0.5, s, s, { steps: 1, kind: 'hi', h: 0 });
                    ctx.fillStyle = pal.hall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                    ctx.beginPath();
                    ctx.moveTo(cx - s * 0.44, cy - s * 0.44); ctx.lineTo(cx + s * 0.44, cy - s * 0.44);
                    ctx.lineTo(cx + s * 0.44, cy + s * 0.44); ctx.lineTo(cx - s * 0.44, cy + s * 0.44);
                    ctx.closePath(); ctx.fill(); ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(cx - s * 0.44, cy - s * 0.44); ctx.lineTo(cx + s * 0.44, cy + s * 0.44);
                    ctx.moveTo(cx + s * 0.44, cy - s * 0.44); ctx.lineTo(cx - s * 0.44, cy + s * 0.44);
                    ctx.stroke();
                    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy, M.max(1.5, r * 0.18), 0, TAU); ctx.fill();
                    return;
                }
                // 东亚八角攒尖亭（石基 + 45°阴影 + 八角屋顶 + 放射垂脊 + 鎏金宝顶）
                const traceOct = (ox, oy, rad) => {
                    ctx.beginPath();
                    for (let k = 0; k < 8; k++) {
                        const a = k / 8 * TAU + M.PI / 8;
                        k ? ctx.lineTo(ox + M.cos(a) * rad, oy + M.sin(a) * rad) : ctx.moveTo(ox + M.cos(a) * rad, oy + M.sin(a) * rad);
                    }
                    ctx.closePath();
                };
                traceOct(cx + sh[0], cy + sh[1], r); ctx.fillStyle = env.shadow; ctx.fill();
                traceOct(cx, cy, r * 1.08); ctx.fillStyle = pal.stone; ctx.fill();
                traceOct(cx, cy, r); ctx.fillStyle = pal.hall; ctx.fill();
                ctx.strokeStyle = 'rgba(248,232,196,.48)'; ctx.lineWidth = inkW(0.65); ctx.beginPath();
                for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + M.PI / 8; ctx.moveTo(cx, cy); ctx.lineTo(cx + M.cos(a) * r, cy + M.sin(a) * r); }
                ctx.stroke();
                traceOct(cx, cy, r); ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9); ctx.stroke();
                ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy, M.max(1.7, r * 0.19), 0, TAU); ctx.fill();
            },

            // [22] 凯旋门 / 牌坊 / 伊万门 / 鸟居（自带无横线门道）
            archGate(cx, cy, w, d, o) {
                o = o || {};
                const rawStyle = o.style || 'auto';
                const style = rawStyle === 'auto' ? (culture === 'east' ? 'paifang' : culture === 'mideast' ? 'iwan' : 'triumphal') : rawStyle;
                const hw = w * 0.5, hd = d * 0.5;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(cx - hw, cy - hd, w, d), 'wall');
                kit.streetMouth(cx - hw * 0.42, cy - hd * 1.45, w * 0.42, d * 1.45, false);

                if (style === 'paifang' || style === 'torii') {
                    const colMain = style === 'torii' ? '#b33c2a' : pal.hall;
                    const sh = worldShadowInLocal(curFrame().ang, 12);
                    ctx.fillStyle = env.shadow; ctx.fillRect(cx - hw + sh[0], cy - hd * 0.55 + sh[1], w, d * 0.55);
                    ctx.fillStyle = colMain; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.95);
                    ctx.fillRect(cx - hw, cy - hd * 0.55, w, d * 0.55); ctx.strokeRect(cx - hw, cy - hd * 0.55, w, d * 0.55);
                    for (const sx of [-0.42, -0.16, 0.16, 0.42]) {
                        if (style === 'torii' && M.abs(sx) < 0.25) continue;
                        ctx.fillStyle = pal.stoneHi; ctx.beginPath(); ctx.arc(cx + sx * w, cy, M.max(1.8, d * 0.18), 0, TAU); ctx.fill(); ctx.stroke();
                    }
                } else {
                    // 罗马凯旋门 / 波斯伊万拱门
                    kit.terrace(cx - hw, cy - hd, w, d, { steps: 1, kind: 'hi', h: 14 });
                    ctx.fillStyle = style === 'iwan' ? '#3f7688' : pal.accent;
                    ctx.fillRect(cx - hw * 0.72, cy - hd * 0.46, w * 0.72, d * 0.46);
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.75);
                    ctx.strokeRect(cx - hw * 0.72, cy - hd * 0.46, w * 0.72, d * 0.46);
                }
            },

            // [23] 圆形竞技场 / 半圆露天剧场（支持任意起止角度弧段与废墟残缺）
            amphitheater(cx, cy, rx, ry, o) {
                o = o || {};
                // 看台、内场与拱廊共用一个半径，任何调用都不能把圆形拉成椭圆。
                rx = ry = M.min(rx, ry);
                const a0 = o.arcStart ?? 0, a1 = o.arcEnd ?? TAU;
                const full = M.abs(a1 - a0) >= TAU - 0.05;
                const innerRatio = o.innerRatio ?? 0.54;
                if (o.register && occ) occ.forceAdd(kit.makeCircle(cx, cy, M.max(rx, ry)), 'building');
                const sh = worldShadowInLocal(curFrame().ang, 12);
                const ruined = state === 'ruin' || state === 'lost';
                const drawArc = (ox, oy, xR, yR, start, end) => {
                    ctx.beginPath();
                    ctx.ellipse(ox, oy, xR, yR, 0, start, end);
                    if (!full) {
                        ctx.ellipse(ox, oy, xR * innerRatio, yR * innerRatio, 0, end, start, true);
                        ctx.closePath();
                    }
                };
                const endA = ruined && full ? a1 - 1.15 : a1;
                drawArc(cx + sh[0], cy + sh[1], rx, ry, a0, endA); ctx.fillStyle = env.shadow; ctx.fill();
                drawArc(cx, cy, rx, ry, a0, endA); ctx.fillStyle = pal.stoneHi; ctx.fill();
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(1.05); ctx.stroke();
                drawArc(cx, cy, rx * 0.86, ry * 0.86, a0, endA); ctx.fillStyle = pal.hall; ctx.fill();

                // 放射廊道线
                const nRib = M.max(10, M.round(M.abs(endA - a0) / TAU * 28));
                ctx.strokeStyle = 'rgba(64,50,34,.36)'; ctx.lineWidth = inkW(0.55); ctx.beginPath();
                for (let k = 0; k <= nRib; k++) {
                    const a = a0 + (endA - a0) * (k / nRib);
                    ctx.moveTo(cx + M.cos(a) * rx * innerRatio, cy + M.sin(a) * ry * innerRatio);
                    ctx.lineTo(cx + M.cos(a) * rx * 0.98, cy + M.sin(a) * ry * 0.98);
                }
                ctx.stroke();

                // 两层坐席之间的环廊和成组的出入口随看台残损一同截断。
                if (rx > 9) {
                    const mid=rx*(innerRatio+.86)*.5;
                    ctx.beginPath();
                    ctx.arc(cx,cy,mid,a0,endA);
                    ctx.strokeStyle='rgba(255,229,175,.68)';
                    ctx.lineWidth=inkW(.88);
                    ctx.stroke();
                    for (let a=0;a<TAU-.01;a+=M.PI/4) {
                        if (a<a0 || a>endA || !full && a===a0) continue;
                        ctx.save();
                        ctx.translate(cx,cy);
                        ctx.rotate(a);
                        const wide=rx*(M.abs(M.sin(2*a))<.01 ? .098 : .058);
                        ctx.fillStyle=pal.stoneHi;
                        ctx.fillRect(mid,-wide/2,rx*.96-mid,wide);
                        ctx.fillStyle=pal.ink;
                        ctx.fillRect(rx*.88,-wide*.48,rx*.076,wide*.96);
                        ctx.restore();
                    }
                }
                // 中央沙场 / 半圆乐池（半圆剧场自动贴齐弦边，绝不溢出舞台楼）
                ctx.fillStyle = '#e5d6b4'; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.85);
                ctx.beginPath();
                if (full) {
                    ctx.ellipse(cx, cy, rx * innerRatio, ry * innerRatio, 0, 0, TAU);
                } else {
                    ctx.ellipse(cx, cy, rx * innerRatio, ry * innerRatio, 0, a0, a1);
                    ctx.closePath();
                }
                ctx.fill(); ctx.stroke();
                if (!full) {
                    // 希腊半圆剧场幕景舞台楼（紧贴乐池弦边）
                    kit.hall(cx - rx * 0.62, cy + 1, rx * 1.24, ry * 0.25, { h: 11, isHall: true });
                }
                if (ruined) {
                    drawRubbleFan(cx + M.cos(endA) * rx * 0.8, cy + M.sin(endA) * ry * 0.8, endA + 0.5, 1.5, 9, 3.2);
                }
            },

            // [24] 穹顶大巴扎 / 蜂巢商栈 / 多进书院阵列
            bazaarGrid(x, y, w, d, o) {
                o = o || {};
                const cols = o.cols ?? 6, rows = o.rows ?? 5;
                const cellStyle = o.cellStyle || 'dome'; // dome | hall
                const centerPlaza = o.centerPlaza !== false;
                const cw = w / cols, ch = d / rows;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(x, y, w, d), 'building');
                kit.terrace(x, y, w, d, { steps: 1, kind: 'stone', h: 5 });

                for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
                    const cx0 = x + (i + 0.5) * cw, cy0 = y + (j + 0.5) * ch;
                    if (centerPlaza && M.abs(cx0 - (x + w * 0.5)) < w * 0.19 && M.abs(cy0 - (y + d * 0.5)) < d * 0.19) continue;
                    if ((state === 'ruin' || state === 'lost') && rng() < 0.38) {
                        drawRubbleFan(cx0, cy0, rng() * TAU, 2.2, 4, M.min(cw, ch) * 0.14);
                        continue;
                    }
                    if (cellStyle === 'hall') {
                        const frontage = (j % 2 ? 0.81 : 0.74) * cw, depth = ch * 0.53;
                        kit.hall(cx0 - frontage / 2, cy0 - ch * 0.37, frontage, depth, { h: 6.5, isHall: false });
                        if (cw > 9 && ch > 8 && state !== 'ruin' && state !== 'lost' && state !== 'abandoned') {
                            const shades = ['#ba8a59', '#8b9b88', '#ae7560', '#c4af7a'];
                            const bays = M.min(5, M.max(2, M.floor(frontage / 5)));
                            for (let n = 0; n < bays; n++) {
                                ctx.fillStyle = shades[(i * 7 + j + n) % shades.length];
                                ctx.fillRect(cx0 - frontage/2 + n*frontage/bays, cy0 + ch*0.16, frontage/bays - 0.45, ch*0.14);
                            }
                        }
                    } else {
                        kit.dome(cx0, cy0, M.min(cw, ch) * 0.35, { h: 6.5, ribs: 0 });
                    }
                }
                if (centerPlaza) {
                    const pw = w * 0.34, pd = d * 0.34;
                    kit.gardenPool(x + (w - pw) * 0.5, y + (d - pd) * 0.5, pw, pd, { style: 'fountain-plaza' });
                }
            },

            // [25] 星形内城。截平星尖留出角亭台基，正门永远对着局部 +y。
            starBastionRing(cx, cy, r, o = {}) {
                const n = o.points ?? 6;
                if (o.register && occ) occ.forceAdd(kit.makeCircle(cx, cy, r * 1.15), 'wall');
                const outline = (tip, waist) => {
                    const pts = [];
                    for (let i = 0; i < n; i++) {
                        for (const [step, dist] of [[0,waist],[.21,waist*1.035],[.36,tip],[.64,tip],[.79,waist*1.035]]) {
                            const a = M.PI/2 + (i+step)*TAU/n;
                            pts.push(cx+r*dist*M.cos(a),cy+r*dist*M.sin(a));
                        }
                    }
                    return pts;
                };
                function fill(points, color, ink) {
                    ctx.beginPath();
                    ctx.moveTo(points[0],points[1]);
                    for(let k=2;k<points.length;k+=2)ctx.lineTo(points[k],points[k+1]);
                    ctx.closePath();
                    ctx.fillStyle=color;
                    ctx.fill();
                    ctx.lineWidth=inkW(.75);
                    ctx.strokeStyle=ink;
                    ctx.stroke();
                }
                if (o.moat!==false) {
                    fill(outline(1.116,.841),pal.stoneHi,pal.ink);
                    fill(outline(1.08,.81),state==='ruin' ? '#b8ad8e' : env.water,env.waterInk);
                }
                fill(outline(.968,.70),pal.wallDark,pal.ink);
                fill(outline(.914,.648),pal.stoneHi,pal.ink);
                fill(outline(.705,.566),pal.walk,pal.wall);
                if (r>=15) {
                    const wall=outline(.942,.67);
                    wall.splice(0,2,cx-r*.09,cy+r*.666);
                    wall.push(cx+r*.09,cy+r*.666);
                    kit.wallSegSolid(wall, M.min(4,r*.056), true,-1);
                    if (o.approach) kit.streetMouth(cx-r*.077,cy+r*.305,r*.154,r*.85+.65,false);
                    kit.stair(cx-r*.092,cy+r*.435,r*.184,r*.116,false);
                }
                if (o.keep==='hall') kit.hall(cx-r*.24,cy-r*.2,r*.48,r*.4,{h:13,isHall:true});
            },

            // [26] 迦太基式圆港船坞（支持指定入海航道角！）
            roundHarbor(cx, cy, r, o) {
                o = o || {};
                const slips = o.slips ?? 20;
                const entAng = o.entranceAngle ?? (M.PI * 0.5);
                const gapHalf = 0.28;
                if (o.register && occ) occ.forceAdd(kit.makeCircle(cx, cy, r * 1.08), 'wall');
                ctx.fillStyle = env.waterDeep; ctx.beginPath(); ctx.arc(cx, cy, r * 0.96, 0, TAU); ctx.fill();
                ctx.strokeStyle = pal.wall; ctx.lineWidth = M.max(7, r * 0.19);
                ctx.beginPath(); ctx.arc(cx, cy, r * 0.88, entAng + gapHalf, entAng + TAU - gapHalf); ctx.stroke();
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.95);
                ctx.beginPath(); ctx.arc(cx, cy, r * 0.98, entAng + gapHalf, entAng + TAU - gapHalf); ctx.stroke();
                ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, entAng + gapHalf, entAng + TAU - gapHalf); ctx.stroke();
                // 放射状船棚隔墙
                ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.65);
                for (let k = 0; k < slips; k++) {
                    const a = k / slips * TAU;
                    if (M.abs(M.atan2(M.sin(a - entAng), M.cos(a - entAng))) < gapHalf + 0.06) continue;
                    if ((state === 'ruin' || state === 'lost') && rng() < 0.3) continue;
                    ctx.beginPath();
                    ctx.moveTo(cx + M.cos(a) * r * 0.78, cy + M.sin(a) * r * 0.78);
                    ctx.lineTo(cx + M.cos(a) * r * 0.97, cy + M.sin(a) * r * 0.97);
                    ctx.stroke();
                }
                if (o.centerIsland !== false) {
                    const ir = r * 0.36;
                    ctx.fillStyle = pal.stone; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                    ctx.beginPath(); ctx.arc(cx, cy, ir, 0, TAU); ctx.fill(); ctx.stroke();
                    kit.dome(cx, cy, ir * 0.44, { h: 12, ribs: 8 });
                }
                if (o.lighthouse) {
                    const lx = cx + M.cos(entAng + gapHalf) * r * 0.88, ly = cy + M.sin(entAng + gapHalf) * r * 0.88;
                    kit.tower(lx, ly, M.max(5.5, r * 0.09), { tiers: 3, beacon: true, h: 36 });
                }
            },

            // 矿场交易所的露天采坑。阶梯式采面沿斜坡降到晶簇层。
            crystalPit(x,y,r,color) {
                ctx.save(); ctx.translate(x,y); ctx.scale(r,r);
                const beds=['#9b7958','#785d50','#564644','#302f3c'];
                ctx.lineWidth=.04; ctx.strokeStyle='#d6b382';
                for (let i=0;i<beds.length;i++) {
                    ctx.beginPath(); ctx.arc(0,.06*i,1-i*.18,0,TAU);
                    ctx.fillStyle=beds[i]; ctx.fill(); ctx.stroke();
                }
                for (const [dx,h] of [[-.2,.4],[0,.74],[.2,.52]]) {
                    ctx.beginPath();ctx.moveTo(dx-.11,.29);ctx.lineTo(dx-.13,.38-h);
                    ctx.lineTo(dx,.21-h);ctx.lineTo(dx+.11,.35-h);ctx.lineTo(dx+.09,.29);ctx.closePath();
                    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#defafa';ctx.stroke();
                    ctx.beginPath();ctx.moveTo(dx,.21-h);ctx.lineTo(dx+.04,.27);ctx.stroke();
                }
                ctx.restore();
            },

            // 测风盘。八角嵌线随建筑一起转动，被毁时只剩失色的石基。
            windDial(x, y, r, color) {
                const broken = state === 'ruin' || state === 'lost' || state === 'unfinished';
                ctx.save();
                ctx.translate(x, y);
                ctx.scale(r, r);
                ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU);
                ctx.fillStyle = broken ? '#9f9585' : '#203748';
                ctx.fill(); ctx.lineWidth = .055; ctx.strokeStyle = '#594333'; ctx.stroke();
                ctx.strokeStyle = broken ? '#c7b6a1' : '#e6c382';
                ctx.lineWidth = .028;
                for (const radius of [.93,.79,.37]) {
                    ctx.beginPath(); ctx.arc(0,0,radius,0,TAU); ctx.stroke();
                }
                for(let i=0;i<32;i++) {
                    ctx.rotate(TAU/32);
                    if (broken && i%5 < 2) continue;
                    if(i%4) {
                        ctx.beginPath(); ctx.moveTo(0,-.82); ctx.lineTo(0,-.89); ctx.stroke();
                    } else {
                        ctx.beginPath(); ctx.moveTo(0,-.92); ctx.lineTo(-.11,-.31);
                        ctx.lineTo(0,-.19); ctx.lineTo(.11,-.31); ctx.closePath();
                        ctx.fillStyle=broken?'#968776':color; ctx.fill(); ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(0,-.92); ctx.lineTo(0,-.19); ctx.stroke();
                    }
                }
                ctx.fillStyle = broken ? '#74624c' : '#fff4bd';
                ctx.beginPath(); ctx.arc(0,0,.115,0,TAU); ctx.fill();
                ctx.restore();
            },

            // [27] 巨石圈 / 祭天圆坛 / 观星台 / 圣树环廊
            stoneCircle(cx, cy, r, o) {
                o = o || {};
                const kind = o.kind || 'henge'; // henge | altar | observatory | sacred-tree
                const stones = o.stones ?? 18;
                const openAng = o.solsticeAngle ?? (-M.PI * 0.25);
                if (o.register && occ) occ.forceAdd(kit.makeCircle(cx, cy, r * 1.05), 'building');

                if (kind === 'sacred-tree') {
                    ctx.strokeStyle = pal.hall; ctx.lineWidth = M.max(6.5, r * 0.22);
                    ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, 0, TAU); ctx.stroke();
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                    ctx.beginPath(); ctx.arc(cx, cy, r * 0.95, 0, TAU); ctx.stroke();
                    ctx.beginPath(); ctx.arc(cx, cy, r * 0.73, 0, TAU); ctx.stroke();
                    for (let k = 0; k < 7; k++) {
                        const a = k / 7 * TAU;
                        kit.treeRaw(cx + M.cos(a) * r * 0.26, cy + M.sin(a) * r * 0.26, r * 0.30);
                    }
                    kit.treeRaw(cx, cy, r * 0.32);
                    return;
                }
                if (kind === 'henge') {
                    ctx.strokeStyle = 'rgba(84,74,56,.36)'; ctx.lineWidth = M.max(6.0, r * 0.13);
                    ctx.beginPath(); ctx.arc(cx, cy, r * 0.98, openAng + 0.35, openAng + TAU - 0.35); ctx.stroke();
                    if (o.lintels !== false) {
                        ctx.strokeStyle = 'rgba(98,90,78,.68)'; ctx.lineWidth = 4.4;
                        for (let k = 0; k < stones; k++) {
                            const a0 = k / stones * TAU, a1 = (k + 0.90) / stones * TAU;
                            if (M.abs(M.atan2(M.sin(a0 - openAng), M.cos(a0 - openAng))) < 0.36) continue;
                            if ((state === 'ruin' || state === 'lost') && rng() < 0.38) continue;
                            ctx.beginPath(); ctx.arc(cx, cy, r * 0.68, a0, a1); ctx.stroke();
                        }
                    }
                    for (let k = 0; k < stones; k++) {
                        const a = k / stones * TAU;
                        if (M.abs(M.atan2(M.sin(a - openAng), M.cos(a - openAng))) < 0.22) continue;
                        if ((state === 'ruin' || state === 'lost') && rng() < 0.24) continue;
                        kit.monolith(cx + M.cos(a) * r * 0.68, cy + M.sin(a) * r * 0.68, 3.4, 16, 'stone');
                    }
                    for (let k = 0; k < 5; k++) {
                        const a = openAng + M.PI - 1.3 + k / 4 * 2.6;
                        kit.monolith(cx + M.cos(a) * r * 0.36, cy + M.sin(a) * r * 0.36, 4.2, 22, 'stone');
                    }
                    kit.monolith(cx + M.cos(openAng) * r * 1.25, cy + M.sin(openAng) * r * 1.25, 3.2, 18, 'stone');
                    return;
                }
                // 祭天圆坛 / 大观星台
                const sh = worldShadowInLocal(curFrame().ang, 8);
                for (let t = 0; t < 3; t++) {
                    const rr = r * (0.90 - t * 0.24);
                    ctx.fillStyle = 'rgba(48,34,22,.20)';
                    ctx.beginPath(); ctx.arc(cx + sh[0] * (0.3 + t * 0.14), cy + sh[1] * (0.3 + t * 0.14), rr, 0, TAU); ctx.fill();
                    ctx.fillStyle = t === 2 ? pal.stoneHi : t === 1 ? '#e5decb' : pal.stone;
                    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.fill();
                    ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.82); ctx.stroke();
                }
                kit.stair(cx - 4.5, cy - r * 0.90, 9, r * 1.80, false);
                kit.stair(cx - r * 0.90, cy - 4.5, r * 1.80, 9, true);
                if (kind === 'observatory') {
                    ctx.fillStyle = '#807452'; ctx.beginPath(); ctx.arc(cx,cy,r*.35,0,TAU); ctx.fill();
                    ctx.strokeStyle = '#d9c391'; ctx.lineWidth = inkW(.8); ctx.beginPath();
                    for (let k=0;k<32;k++) {
                        const a=k*TAU/32, outer=k%4===0?.84:.79;
                        ctx.moveTo(cx+r*.74*M.cos(a),cy+r*.74*M.sin(a));
                        ctx.lineTo(cx+r*outer*M.cos(a),cy+r*outer*M.sin(a));
                    }
                    ctx.stroke();
                    for (const [tilt,minor] of [[-.42,.19],[.72,.21],[1.48,.35]]) {
                        ctx.beginPath(); ctx.ellipse(cx,cy,r*.415,r*minor,tilt,0,TAU);
                        ctx.strokeStyle='#5b4a32'; ctx.lineWidth=inkW(M.max(1.25,r*.07)); ctx.stroke();
                        ctx.strokeStyle='#dfb96e'; ctx.lineWidth=inkW(M.max(.55,r*.032)); ctx.stroke();
                    }
                    ctx.fillStyle='#e8d6a5'; ctx.beginPath();ctx.arc(cx,cy,r*.085,0,TAU);ctx.fill();
                } else {
                    kit.dome(cx, cy, r * 0.25, { h: 18, ribs: 12, col: '#458386', hi: '#6ea8aa', dark: '#2c585b' });
                }
            },

            // [28] 崖壁人工凿窟立面 / 摩艾像台 / 巨佛岩龛（绝不画假山，只雕凿人工立面与栈道！）
            cliffFacade(cx, cy, w, d, o) {
                o = o || {};
                const kind = o.kind || 'grotto-row'; // grotto-row | colossus-niche | rockcut-temple | moai-row
                const count = o.count ?? (kind === 'moai-row' ? 5 : 7);
                const hw = w * 0.5, hd = d * 0.5;
                if (o.register && occ) occ.forceAdd(kit.makeOBB(cx - hw, cy - hd, w, d), 'building');

                if (kind === 'moai-row') {
                    kit.terrace(cx - hw, cy - hd * 0.45, w, d * 0.45, { steps: 2, h: 6 });
                    for (let k = 0; k < count; k++) {
                        const t = count > 1 ? (k / (count - 1)) * 2 - 1 : 0;
                        const mx = cx + t * hw * 0.78;
                        if ((state === 'ruin' || state === 'lost') && k === M.floor(count / 2)) {
                            drawRubbleFan(mx, cy + 5, 1.5, 1.4, 5, 2.5);
                            continue;
                        }
                        kit.monolith(mx, cy, 4.0, 22, 'beacon');
                    }
                    return;
                }
                if (kind === 'rockcut-temple') {
                    kit.terrace(cx - hw * 0.85, cy - hd * 0.45, w * 0.85, d * 0.45, { steps: 2, kind: 'hi', h: 12 });
                    kit.colonnade(cx - hw * 0.74, cy - hd * 0.16, cx + hw * 0.74, cy - hd * 0.16, M.max(4, count), 2.2);
                    return;
                }
                if (kind === 'colossus-niche') {
                    const rN = M.min(w, d) * 0.42;
                    ctx.fillStyle = 'rgba(42,34,24,.30)';
                    ctx.beginPath(); ctx.arc(cx, cy - hd * 0.12, rN * 1.12, M.PI * 1.06, M.PI * 1.94);
                    ctx.lineTo(cx + rN * 1.04, cy + hd * 0.16); ctx.lineTo(cx - rN * 1.04, cy + hd * 0.16); ctx.closePath(); ctx.fill();
                    kit.terrace(cx - rN * 0.82, cy - hd * 0.28, rN * 1.64, rN * 1.0, { steps: 2, h: 9 });
                    ctx.fillStyle = pal.hall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.95);
                    ctx.beginPath(); ctx.ellipse(cx, cy + hd * 0.04, rN * 0.68, rN * 0.38, 0, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.fillStyle = pal.hallHi; ctx.beginPath(); ctx.ellipse(cx, cy - hd * 0.12, rN * 0.46, rN * 0.24, 0, 0, TAU); ctx.fill(); ctx.stroke();
                    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(cx, cy - hd * 0.16, rN * 0.19, 0, TAU); ctx.fill(); ctx.stroke();
                    return;
                }
                // grotto-row：弧形木栈连廊 + 若干窟檐
                ctx.strokeStyle = '#755336'; ctx.lineWidth = M.max(3.2, px * 2.2);
                ctx.beginPath(); ctx.moveTo(cx - hw * 0.94, cy + hd * 0.14); ctx.quadraticCurveTo(cx, cy - hd * 0.16, cx + hw * 0.94, cy + hd * 0.14); ctx.stroke();
                for (let k = 0; k < count; k++) {
                    const t = count > 1 ? k / (count - 1) : 0.5;
                    const fx = cx - hw * 0.82 + t * w * 0.82;
                    const fy = cy - M.sin(t * M.PI) * hd * 0.22;
                    const cw0 = w / M.max(4, count * 1.15), ch0 = d * 0.42;
                    kit.hall(fx - cw0 * 0.5, fy - ch0 * 0.5, cw0, ch0, { h: 12, doubleEave: count <= 3 && k === 1, isHall: true });
                }
            },

            // [29] 自由轴线礼制通道（支持任意起终点、神道石像生、柱廊大道、古径与牌坊挂装）
            sacredRoadNet(x0, y0, x1, y1, o) {
                o = o || {};
                const w = o.width ?? 12;
                const style = o.style || 'processional'; // processional | colonnaded | trail | causeway
                const dx = x1 - x0, dy = y1 - y0, L = M.hypot(dx, dy);
                if (L < 6) return;
                const ang = M.atan2(dy, dx) - M.PI * 0.5;
                kit.pushFrame(x0, y0, ang);
                if (style === 'trail') {
                    const midX = (rng() - 0.5) * M.min(28, L * 0.16);
                    kit.road([0, 0, midX, L * 0.5, 0, L], M.max(4.5, w * 0.55), 'trail', o.register !== false, !!o.flareEnd);
                } else {
                    if (o.register !== false && occ) occ.forceAdd(kit.makeCapsule([0, 0, 0, L], w * 0.65), 'road');
                    kit.streetMouth(-w * 0.5, 0, w, L, false);
                    // 神道跨越原生溪流时自动架设同宽石拱神道桥（绝不让白神道生碾蓝色溪水！）
                    if (occ && occ.creeks && occ.creeks.length) {
                        const w0 = toWorld(0, 0), w1 = toWorld(0, L);
                        const dx = w1[0] - w0[0], dy = w1[1] - w0[1], bAng = M.atan2(dy, dx);
                        const hits = [];
                        for (const cr of occ.creeks) {
                            for (let j = 3; j < cr.length; j += 3) {
                                const cx0 = cr[j - 3], cy0 = cr[j - 2], cx1 = cr[j], cy1 = cr[j + 1];
                                const denom = dx * (cy1 - cy0) - dy * (cx1 - cx0);
                                if (M.abs(denom) < 1e-6) continue;
                                const t = ((cx0 - w0[0]) * (cy1 - cy0) - (cy0 - w0[1]) * (cx1 - cx0)) / denom;
                                const u = ((cx0 - w0[0]) * dy - (cy0 - w0[1]) * dx) / denom;
                                if (t >= 0.03 && t <= 0.97 && u >= 0 && u <= 1) {
                                    const ix = w0[0] + dx * t, iy = w0[1] + dy * t;
                                    if (!hits.some(h => M.hypot(h.x - ix, h.y - iy) < 18)) {
                                        const cw = M.max(cr[j - 1] || 3, cr[j + 2] || 3);
                                        hits.push({ x: ix, y: iy, span: M.max(16, cw * 2.4 + 10) });
                                    }
                                }
                            }
                        }
                        if (hits.length) {
                            const bw = M.max(w + 2.4, 9.5);
                            kit.queueWorld(2, () => {
                                for (const h of hits) {
                                    const hs = h.span * 0.5, hb = bw * 0.5;
                                    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(bAng);
                                    const sh = worldShadowInLocal(bAng, 5);
                                    ctx.fillStyle = env.shadow; ctx.fillRect(-hs + sh[0], -hb + sh[1], h.span, bw);
                                    ctx.fillStyle = pal.stoneHi; ctx.fillRect(-hs, -hb, h.span, bw);
                                    ctx.fillStyle = pal.wall; ctx.strokeStyle = pal.ink; ctx.lineWidth = inkW(0.9);
                                    ctx.fillRect(-hs - 1.5, -hb - 1.5, h.span + 3, 2.4); ctx.strokeRect(-hs - 1.5, -hb - 1.5, h.span + 3, 2.4);
                                    ctx.fillRect(-hs - 1.5, hb - 0.9, h.span + 3, 2.4); ctx.strokeRect(-hs - 1.5, hb - 0.9, h.span + 3, 2.4);
                                    ctx.restore();
                                }
                            });
                        }
                    }
                    const pairs = M.max(2, M.min(10, M.floor(L / 26)));
                    if (style === 'colonnaded') {
                        kit.colonnade(-w * 0.72, 8, -w * 0.72, L - 8, pairs, 2.0);
                        kit.colonnade(w * 0.72, 8, w * 0.72, L - 8, pairs, 2.0);
                    } else if (style === 'processional') {
                        for (let k = 1; k <= pairs; k++) {
                            const py = L * (k / (pairs + 1));
                            kit.monolith(-w * 0.80, py, 2.2, 10, 'stone');
                            kit.monolith(w * 0.80, py, 2.2, 10, 'stone');
                        }
                    } else if (style === 'causeway') {
                        ctx.strokeStyle = pal.wall; ctx.lineWidth = 2.4;
                        ctx.beginPath(); ctx.moveTo(-w * 0.58, 0); ctx.lineTo(-w * 0.58, L); ctx.moveTo(w * 0.58, 0); ctx.lineTo(w * 0.58, L); ctx.stroke();
                    }
                    if (o.gateAtEnd) kit.archGate(0, L - 8, w * 1.9, 10, { style: o.gateStyle || 'auto', register: false });
                    if (o.gateAtMid && L > 70) kit.archGate(0, L * 0.5, w * 1.7, 9, { style: o.gateStyle || 'auto', register: false });
                }
                kit.popFrame();
            },

            // ============================================================
            // 2.6 程序化组合拼装引擎（防穿模试放 + 环形/对称阵列 + 声明式蓝图解释器）
            // ============================================================

            // 防穿模试放器：支持给定备选偏移/缩比或自动螺旋微调，绝不穿模、绝不落水！
            tryPlace(kind, params, layer, drawFn, o) {
                o = o || {};
                const pad = o.pad ?? 3.0;
                const allowWater = !!o.allowWater;
                const scales = o.scales || [1.0, 0.88];
                let offsets = o.offsets;
                if (!offsets) {
                    if (o.spiralSearch) {
                        const baseSpan = kind === 'circle' ? (params.r || 12) * 2 : M.max(params.w || 24, params.d || 24);
                        const s1 = M.max(14, baseSpan * 0.65), s2 = M.max(26, baseSpan * 1.15 + pad), s3 = M.max(40, baseSpan * 1.65 + pad);
                        offsets = [
                            [0, 0],
                            [s1, 0], [-s1, 0], [0, s1], [0, -s1],
                            [s2, 0], [-s2, 0], [0, s2], [0, -s2],
                            [s2 * 0.78, s2 * 0.78], [-s2 * 0.78, s2 * 0.78], [s2 * 0.78, -s2 * 0.78], [-s2 * 0.78, -s2 * 0.78],
                            [s3, 0], [-s3, 0], [0, s3], [0, -s3]
                        ];
                    } else {
                        offsets = [[0, 0]];
                    }
                }
                for (const sc of scales) {
                    for (const [ox, oy] of offsets) {
                        const shape = kind === 'circle'
                            ? kit.makeCircle(params.x + ox, params.y + oy, params.r * sc)
                            : kit.makeOBB(params.x + ox, params.y + oy, params.w * sc, params.d * sc);
                        if (!occ || occ.tryAdd(shape, layer || 'building', pad, allowWater)) {
                            const out = kind === 'circle'
                                ? { placed: true, x: params.x + ox, y: params.y + oy, r: params.r * sc, scale: sc }
                                : { placed: true, x: params.x + ox, y: params.y + oy, w: params.w * sc, d: params.d * sc, scale: sc };
                            drawFn(out);
                            return out;
                        }
                    }
                }
                return { placed: false };
            },

            // 环形防穿模阵列摆件（自动跳过入口/神道禁区角 skipAngles）
            placeRing(cx, cy, rx, ry, count, drawItemFn, o) {
                o = o || {};
                const startAngle = o.startAngle ?? 0;
                const skipAngles = o.skipAngles || [];
                const skipArc = o.skipArc ?? 0.36;
                const jitter = o.jitter ?? 0;
                const placed = [];
                for (let k = 0; k < count; k++) {
                    const a = startAngle + (k / count) * TAU + (jitter ? (rng() - 0.5) * jitter : 0);
                    let skip = false;
                    for (const sa of skipAngles) {
                        if (M.abs(M.atan2(M.sin(a - sa), M.cos(a - sa))) < skipArc) { skip = true; break; }
                    }
                    if (skip) continue;
                    const ix = cx + M.cos(a) * rx, iy = cy + M.sin(a) * ry;
                    const res = drawItemFn(ix, iy, a, k);
                    if (res !== false) placed.push({ x: ix, y: iy, a, k });
                }
                return placed;
            },

            // 左右对称配殿/双塔/双院/双阙防穿模摆件（同成同退或独立校验）
            placeBilateral(axisX, y, dx, drawItemFn, o) {
                o = o || {};
                const requireBoth = !!o.requireBoth;
                const rCheck = o.checkRadius || 0;
                if (requireBoth && rCheck > 0 && occ) {
                    const sL = kit.makeCircle(axisX - dx, y, rCheck);
                    const sR = kit.makeCircle(axisX + dx, y, rCheck);
                    if (occ.conflicts(sL, o.layer || 'building', o.pad ?? 3, false) || occ.conflicts(sR, o.layer || 'building', o.pad ?? 3, false)) {
                        return { left: false, right: false };
                    }
                }
                const left = drawItemFn(axisX - dx, y, -1) !== false;
                const right = drawItemFn(axisX + dx, y, 1) !== false;
                return { left, right };
            },

            // 声明式蓝图批量装配器：接受构件数组 [{ type, pass, args }] 并按通道顺序渲染
            assemble(ops) {
                if (!Array.isArray(ops)) return 0;
                let executed = 0;
                for (const op of ops) {
                    if (!op || typeof op.type !== 'string' || typeof kit[op.type] !== 'function') continue;
                    const args = Array.isArray(op.args) ? op.args : [];
                    if (typeof op.pass === 'number') {
                        kit.queue(op.pass, () => kit[op.type](...args));
                    } else {
                        kit[op.type](...args);
                    }
                    executed++;
                }
                return executed;
            }
        };

        return kit;
    }

    // 机器可读预制件清册（供随机拼装生成器、展厅与自动化测试自省）
    const CATALOG = {
        foundation: ['softTerrainBlend', 'terrace', 'streetMouth', 'terrainHill'],
        building:   ['hall', 'dome', 'pavilion', 'tower', 'pyramid', 'amphitheater', 'bazaarGrid', 'bastion', 'archGate', 'cliffFacade'],
        enclosure:  ['wallPolyline', 'wallSegSolid', 'colonnade', 'courtyardEnclosure', 'starBastionRing', 'roundHarbor', 'stoneCircle'],
        landscape:  ['gardenPool', 'mound', 'monolith', 'stair', 'treeRaw', 'tryTree', 'windDial'],
        corridor:   ['road', 'sacredRoadNet', 'axialProcession', 'bridgeSpan', 'tunnelPortal', 'damBody', 'lockChamber'],
        modules:    ['placeCourtyardSafe', 'terraceStack', 'tryPlace', 'placeRing', 'placeBilateral', 'assemble']
    };

    G.TownPrefabKit = {
        OccupancyRegistry,
        createKit,
        getPal,
        worldShadowInLocal,
        renderTerrainPatch,
        hash32,
        mkRng,
        ENV,
        MAT_PAL,
        CATALOG
    };
})(typeof window !== 'undefined' ? window : globalThis);
