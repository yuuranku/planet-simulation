/* 星球推演 · 人文奇观蓝图、场地测绘与组装。Canvas 只重放已通过校验的预制件方案。 */
(function (G) {
    'use strict';

    const M = Math;
    const TAU = M.PI * 2;
    const EPS = 1e-6;
    const PK = G.TownPrefabKit;
    const { hash32, mkRng } = PK;
    const CULTURE = {
        east: { gate: 'paifang', tower: 'east-oct', pool: 'golden-stream', court: 'roofed', roof: 'hipped' },
        west: { gate: 'triumphal', tower: 'west-belfry', pool: 'fountain-plaza', court: 'cloister', roof: 'hipped' },
        mideast: { gate: 'iwan', tower: 'minaret', pool: 'chahar-bagh', court: 'wall', roof: 'flat' }
    };
    const ANCIENT = new Set(['tomb-kurgan', 'tomb-dolmen', 'sanc-henge', 'sanc-tree', 'monu-moai', 'monu-geoglyph']);
    const CLIFF_PREVIEW = new Set(['sanc-grotto', 'monu-buddha']);
    const clamp = (v, lo, hi) => M.max(lo, M.min(v, hi));
    const point = v => v && Number.isFinite(v[0]) && Number.isFinite(v[1]);
    const positive = (v, fallback) => Number.isFinite(v) && v > 0 ? v : fallback;
    const angleOf = v => point(v) && M.hypot(v[0], v[1]) > EPS ? M.atan2(v[1], v[0]) : null;
    const toLocal = (f, x, y) => rotate(x - f.x, y - f.y, -f.angle);
    function rotate(x, y, angle) {
        const c = M.cos(angle), s = M.sin(angle);
        return [x * c - y * s, x * s + y * c];
    }

    function normalizeState(now) {
        if (now === 'ruin' || now === 'lost' || now === 'abandoned') return 'ruin';
        if (now === 'hurt' || now === 'damaged' || now === 'decay') return 'hurt';
        if (now === 'build') return 'unfinished';
        if (now === 'breach' || now === 'unfinished') return now;
        return now === 'converted' || now === 'convert' ? 'converted' : 'active';
    }

    function envColors(renderer, sk, culture) {
        const art = renderer?.groundArt || {};
        const zone = sk.landscape?.zone || 'temperate';
        const blendRgb = zone === 'desert' ? '218,194,148'
            : zone === 'ice' || zone === 'tundra' ? '204,210,206'
            : culture === 'mideast' ? '217,198,160' : '205,194,162';
        return { ...PK.ENV, zone, blendRgb, wood: art.wood || PK.ENV.wood, leaf: art.leaf || PK.ENV.leaf, park: art.park || PK.ENV.park };
    }

    function inkW(px, mul = 1) {
        return clamp(0.76 * px, 0.38, 1.5) * mul;
    }

    function dimension(value, fallback, rng) {
        if (point(value)) return positive(value[0] + (value[1] - value[0]) * (0.35 + rng() * 0.3), fallback);
        return positive(value, fallback);
    }

    function placement(w, sk, info) {
        const data = G.DataWonders;
        const proto = data?.PRECINCT_BY_ID[w.proto || w.id];
        const protoId = proto?.id || w.proto || w.id;
        const bp = w.bp || proto?.bp;
        const isCity = (w.base || proto?.base) === 'city';
        const seed = hash32(w.id + ':' + (sk.params?.architectureSeed ?? sk.key ?? ''));
        const rng = mkRng(seed ^ 0x591ab);
        const traits = [...new Set((w.traits || []).map(t => typeof t === 'string' ? t : t?.id))]
            .filter(id => data?.TRAIT_BY_ID[id]).sort();
        const traitsData = traits.map(id => data.TRAIT_BY_ID[id]);
        const culture = [sk.params?.civicCulture, w.culture, info.culture, sk.axes?.culture].find(v => Object.hasOwn(CULTURE, v)) || 'west';
        const state = normalizeState(w.now);
        const materialTrait = traitsData.find(t => t.mat);
        const mat = materialTrait?.mat || (w.mat && w.mat !== 'auto' ? w.mat
            : protoId === 'palace-ice' ? 'ice' : protoId === 'tomb-pyramid' ? 'mideast'
            : ANCIENT.has(protoId) || protoId === 'tomb-terracotta' ? 'stone' : sk.params?.civicMaterial || 'auto');
        const pr = info.precinct || sk.wonderPrecincts?.find(item => String(item.wonderId) === String(w.id));
        const sitePlan = sk.sitePlan?.kind === 'wonder' ? sk.sitePlan : null;
        const isWild = info.isWild ?? (!pr && Boolean(sitePlan));
        const site = isWild ? sitePlan : null;
        const center = point(sk.center) ? sk.center : [0, 0];
        const x = (isWild ? site?.cx : pr?.x) ?? center[0];
        const y = (isWild ? site?.cy : pr?.y) ?? center[1];
        const portal = (isWild ? site?.portal : pr?.portal) || null;
        const front = (isWild ? site?.front : pr?.front) || null;
        const worldFront = angleOf(front) ?? (point(portal) ? angleOf([portal[0] - x, portal[1] - y]) : null);
        const siteHeading = site?.heading ?? info.wonderSite?.entryHeading;
        const angle = isWild ? (worldFront ?? (Number.isFinite(siteHeading) ? siteHeading : M.PI / 2)) - M.PI / 2
            : (pr?.angle ?? sk.axes?.main ?? 0);
        const radius = positive(site?.radius, positive(info.wonderSite?.compoundRadius, positive(w.compoundRadius, proto?.compoundRadius || 220)));
        const roadPolicy = isWild && w.now === 'lost' ? 'none'
            : site?.roadPolicy || (isWild && info.wonderSite?.roadPolicy) || w.roadPolicy || proto?.roadPolicy || 'processional';
        const size = w.size || proto?.size || {};
        const landscapeScale = isWild && !ANCIENT.has(protoId) ? 1.32 : 1;
        const bw = positive(isWild ? null : pr?.bw, M.min(radius * 1.36, dimension(size.w, 108, rng)*landscapeScale));
        const bd = positive(isWild ? null : pr?.bd, M.min(radius * 1.36, dimension(size.d, bw / landscapeScale, rng)*landscapeScale));
        const bh = clamp(dimension(size.h, 32, rng), 2, 160);
        return {
            w, protoId, bp, opt: { ...proto?.bpOpt, ...w.bpOpt }, isCity, seed, traits, culture, state, mat,
            x, y, angle, bw, bd, bh, isWild, precinct: pr || null, portal, front, roadPolicy,
            replacedSeat: Boolean(pr?.replacedSeat), mode: isWild ? 'wild' : (pr?.mode || (isCity ? 'city-wide' : 'urban')),
            compoundR: isWild ? radius : M.hypot(bw, bd) / 2, pal: PK.getPal(culture, mat, state)
        };
    }

    function entryFrame(p) {
        const { x, y, angle, bw, bd } = p;
        const portal = point(p.portal) ? toLocal(p, ...p.portal) : null;
        const frontAngle = angleOf(p.front);
        const [fx, fy] = frontAngle !== null ? rotate(M.cos(frontAngle), M.sin(frontAngle), -angle) : [0, 0];
        // A portal on a parcel edge determines the face; front breaks corner ties.
        const [px, py] = portal ? [portal[0] / (bw / 2), portal[1] / (bd / 2)] : [fx, fy];
        const across = M.abs(M.abs(px) - M.abs(py)) < 0.06 ? M.abs(fx) > M.abs(fy) : M.abs(px) > M.abs(py);
        const side = p.isWild ? 'south' : across ? (px || fx) > 0 ? 'east' : 'west' : (py || fy) < 0 ? 'north' : 'south';
        const turn = { south: 0, east: -M.PI / 2, north: M.PI, west: M.PI / 2 }[side];
        const turned = side === 'east' || side === 'west';
        const w = turned ? bd : bw, d = turned ? bw : bd;
        const frame = { x, y, angle: angle + turn };
        const target = portal ? rotate(portal[0], portal[1], -turn) : [0, p.isWild ? p.compoundR * 0.86 : d / 2];
        return { frame, w, d, side, target };
    }

    function boundsOf(pts) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < pts.length; i += 2) {
            x0 = M.min(x0, pts[i]); y0 = M.min(y0, pts[i + 1]);
            x1 = M.max(x1, pts[i]); y1 = M.max(y1, pts[i + 1]);
        }
        return [x0, y0, x1, y1];
    }

    function boxOf(shape) {
        if (shape.kind === 'circle') return [shape.r, shape.r];
        const { cos, sin, hx, hy } = shape;
        return [M.abs(cos) * hx + M.abs(sin) * hy, M.abs(sin) * hx + M.abs(cos) * hy];
    }

    function insidePolygon(pts, x, y) {
        let odd = false;
        for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
            const yi = pts[i + 1], yj = pts[j + 1];
            if ((yi > y) !== (yj > y) && x < pts[i] + (pts[j] - pts[i]) * (y - yi) / (yj - yi)) odd = !odd;
        }
        return odd;
    }

    function segmentTouches(shape, ax, ay, bx, by) {
        const { cx, cy } = shape;
        const x = (ax + bx) / 2 - cx, y = (ay + by) / 2 - cy;
        const dx = (bx - ax) / 2, dy = (by - ay) / 2;
        if (shape.kind === 'circle') {
            const t = clamp(-(x * dx + y * dy) / (dx * dx + dy * dy || 1), -1, 1);
            return M.hypot(x + dx * t, y + dy * t) <= shape.r + EPS;
        }
        // Separating axes of a segment and a rectangle, in the rectangle's frame.
        const { cos, sin, hx, hy } = shape;
        const ux = x * cos + y * sin, uy = -x * sin + y * cos;
        const vx = dx * cos + dy * sin, vy = -dx * sin + dy * cos;
        return M.abs(ux) <= hx + M.abs(vx) + EPS && M.abs(uy) <= hy + M.abs(vy) + EPS &&
            M.abs(ux * vy - uy * vx) <= hx * M.abs(vy) + hy * M.abs(vx) + EPS;
    }

    // The same offset banks as TownView's river ribbon, with width stored per vertex.
    function riverPolygon(river) {
        const left = [], right = [];
        for (let i = 0; i < river.length; i += 3) {
            const a = M.max(0, i - 3), b = M.min(river.length - 3, i + 3);
            const dx = river[b] - river[a], dy = river[b + 1] - river[a + 1];
            const scale = river[i + 2] / (2 * (M.hypot(dx, dy) || 1));
            left.push([river[i] - dy * scale, river[i + 1] + dx * scale]);
            right.push([river[i] + dy * scale, river[i + 1] - dx * scale]);
        }
        return left.concat(right.reverse()).flat();
    }

    function nearestWaterNormal(polygons, x, y, maxDistance) {
        let best = maxDistance, angle = null;
        for (const { pts, box: [x0, y0, x1, y1] } of polygons) {
            if (x < x0 - best || x > x1 + best || y < y0 - best || y > y1 + best) continue;
            for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
                const ax = pts[j], ay = pts[j + 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
                const len = M.hypot(dx, dy);
                if (len <= EPS) continue;
                const t = clamp(((x - ax) * dx + (y - ay) * dy) / (len * len), 0, 1);
                const distance = M.hypot(x - ax - dx * t, y - ay - dy * t);
                if (distance >= best) continue;
                // Probe both sides of the shoreline away from a possible vertex.
                const u = clamp(t, 0.05, 0.95);
                const px = ax + dx * u, py = ay + dy * u;
                const step = M.min(0.5, len * 0.025);
                const nx = -dy / len, ny = dx / len;
                const inside = insidePolygon(pts, px + nx * step, py + ny * step);
                if (inside === insidePolygon(pts, px - nx * step, py - ny * step)) continue;
                best = distance;
                angle = inside ? M.atan2(ny, nx) : M.atan2(-ny, -nx);
            }
        }
        return angle;
    }

    function sampleSiteGeoField(sg, arr, x, y, fallback) {
        if (!sg || !sg.n || !arr) return fallback;
        const n = sg.n, half = sg.half || 900, cell = sg.cell || (half * 2 / M.max(1, n - 1));
        const gx = clamp((x + half) / cell, 0, n - 1.0001);
        const gy = clamp((y + half) / cell, 0, n - 1.0001);
        const ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
        const i00 = iy * n + ix, i10 = i00 + 1, i01 = i00 + n, i11 = i01 + 1;
        if (arr.length <= i11) return fallback;
        const a = arr[i00] + (arr[i10] - arr[i00]) * fx;
        const b = arr[i01] + (arr[i11] - arr[i01]) * fx;
        return a + (b - a) * fy;
    }

    function siteGeometry(sk, p, info) {
        const polygons = [
            ...(sk.water || []),
            ...(sk.rivers || []).filter(r => r.length >= 6).map(r => ({ kind: 3, ribbon:true, pts: riverPolygon(r) }))
        ].filter(w => w.pts?.length >= 6).map(({ kind, pts, ribbon }) => ({ kind, pts, ribbon, box: boundsOf(pts) }));
        const sg = sk.siteGeo && sk.siteGeo.n ? sk.siteGeo : null;
        const creeks = (sk.creeks || []).filter(cr => cr && cr.length >= 6);
        const hitsCreek = creeks.length ? (x, y) => {
            for (const cr of creeks) {
                for (let i = 3; i < cr.length; i += 3) {
                    const ax = cr[i - 3], ay = cr[i - 2], bx = cr[i], by = cr[i + 1];
                    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
                    const t = l2 > 1e-4 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
                    const pad = M.max(cr[i - 1] || 3, cr[i + 2] || 3) * 0.65 + 10;
                    if (M.hypot(x - (ax + dx * t), y - (ay + dy * t)) < pad) return true;
                }
            }
            return false;
        } : null;
        const sgWaterMain = sg && sg.land ? (x, y) => sampleSiteGeoField(sg, sg.land, x, y, 10) <= 2.5 : null;
        const sgCreek = sg && sg.creekDist ? (x, y) => sampleSiteGeoField(sg, sg.creekDist, x, y, 999) <= 10.5 : null;
        const sgSlope = sg && sg.slope ? (x, y) => sampleSiteGeoField(sg, sg.slope, x, y, 0) : null;
        const extWater = info.waterPredicate || sk.waterPredicate;
        const waterMain = (extWater || sgWaterMain) ? (x, y) => Boolean(extWater?.(x, y)) || Boolean(sgWaterMain?.(x, y)) : null;
        const waterCreek = (hitsCreek || sgCreek) ? (x, y) => Boolean(hitsCreek?.(x, y)) || Boolean(sgCreek?.(x, y)) : null;
        const water = (waterMain || waterCreek) ? (x, y) => Boolean(waterMain?.(x, y)) || Boolean(waterCreek?.(x, y)) : null;
        const slope = info.slopePredicate || sk.slopePredicate || sgSlope;
        const maxSlope = info.maxSlope ?? 0.45;
        const seeded = new PK.OccupancyRegistry();
        const obstacles = new PK.OccupancyRegistry();
        const reach = M.max(p.compoundR, point(p.portal) ? M.hypot(p.portal[0] - p.x, p.portal[1] - p.y) : 0) + 32;
        // Street blocks can be concave around a reserved precinct.
        // Use their real boundary for contact tests; the box only limits the search.
        const blockFaces = (sk.blocks || []).filter(b => b.poly?.length >= 6).map(b => ({
            pts: b.poly, box: b.bbox || boundsOf(b.poly)
        })).filter(({box}) => box[0] <= p.x + reach && box[2] >= p.x - reach &&
            box[1] <= p.y + reach && box[3] >= p.y - reach);
        seeded.seedFromSkeleton({ ...sk, blocks: (sk.blocks || []).filter(b => !b.poly?.length) });
        for (const item of seeded.items) {
            if (item.kind !== 'capsule') {
                if (M.abs(item.cx - p.x) <= reach + item.hx && M.abs(item.cy - p.y) <= reach + item.hy) obstacles.items.push(item);
                continue;
            }
            const { pts, halfW, layer } = item;
            // Use square envelopes for the skeleton's rounded segments. This also rejects
            // a thin street crossing a large lot between the prefab kit's capsule probes.
            for (let i = 2; i < pts.length; i += 2) {
                const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
                if (M.min(ax, bx) - halfW > p.x + reach || M.max(ax, bx) + halfW < p.x - reach ||
                    M.min(ay, by) - halfW > p.y + reach || M.max(ay, by) + halfW < p.y - reach) continue;
                const dx = bx - ax, dy = by - ay, len = M.hypot(dx, dy);
                obstacles.forceAdd({ kind: 'obb', cx: (ax + bx) / 2, cy: (ay + by) / 2,
                    hx: len / 2 + halfW, hy: halfW, cos: len ? dx / len : 1, sin: len ? dy / len : 0 }, layer);
            }
        }
        // Shore rings include dry islands. Apply the same even-odd rule as the map fill.
        const polygonWater=(x,y)=>{
            const inside=new Set();
            for(const {kind,pts,box:[l,t,r,b],ribbon} of polygons){
                if(x<l||x>r||y<t||y>b||!insidePolygon(pts,x,y))continue;
                if(ribbon)return true;
                if(inside.has(kind))inside.delete(kind);else inside.add(kind);
            }
            return inside.size>0;
        };
        const onWater=(x,y)=>Boolean(water?.(x,y)) || (!sgWaterMain && polygonWater(x,y));
        return {
            obstacles, slope,
            touchesBlock(shape) {
                const [ex, ey] = boxOf(shape), {cx, cy} = shape;
                return blockFaces.some(({pts, box}) => {
                    if (cx + ex < box[0] || cx - ex > box[2] || cy + ey < box[1] || cy - ey > box[3]) return false;
                    if(insidePolygon(pts,cx,cy)) return true;
                    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2)
                        if (segmentTouches(shape, pts[j], pts[j+1], pts[i], pts[i+1])) return true;
                    return false;
                });
            },
            wet(shape, allowCreek = false) {
                const { cx, cy } = shape;
                const [ex, ey] = boxOf(shape);
                const wFn = allowCreek ? waterMain : water;
                if (wFn && probeShape(shape, wFn)) return true;
                if(sgWaterMain)return false;
                if(polygonWater(cx,cy))return true;
                for (const { pts, box: [x0, y0, x1, y1] } of polygons) {
                    if (cx + ex < x0 || cx - ex > x1 || cy + ey < y0 || cy - ey > y1) continue;
                    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
                        if (segmentTouches(shape, pts[j], pts[j + 1], pts[i], pts[i + 1])) return true;
                    }
                }
                return false;
            },
            steep: shape => slope && probeShape(shape, (x, y) => slope(x, y) > maxSlope),
            waterHeading(frame, front) {
                const side = sk.waterSide || {};
                const vector = info.waterDir ?? side.waterDir ?? side.direction ?? side.dir ?? side.normal;
                if (Number.isFinite(vector)) return vector;
                const supplied = angleOf(vector) ?? angleOf([vector?.x ?? side.dx, vector?.y ?? side.dy]);
                if (supplied !== null) return supplied;
                if (Number.isFinite(side.waterAngle ?? side.heading)) return side.waterAngle ?? side.heading;
                const step = M.max(8, M.min(p.bw, p.bd) * 0.24);
                const openWater = polygons.filter(w => w.kind === 1 || w.kind === 2);
                const shoreline = nearestWaterNormal(openWater, frame.x, frame.y, step * 5)
                    ?? nearestWaterNormal(polygons, frame.x, frame.y, step * 5);
                if (shoreline !== null) return shoreline;
                let vx = 0, vy = 0;
                for (let i = 0; i < 12; i++) {
                    const angle = front + i / 24 * TAU;
                    let score = 0;
                    for (const k of [0.75, 1.5, 2.5, 4]) {
                        const dx = M.cos(angle) * step * k, dy = M.sin(angle) * step * k;
                        score += (onWater(frame.x + dx, frame.y + dy) ? 1 : 0) - (onWater(frame.x - dx, frame.y - dy) ? 1 : 0);
                    }
                    vx += M.cos(angle) * score;
                    vy += M.sin(angle) * score;
                }
                return M.hypot(vx, vy) > EPS ? M.atan2(vy, vx) : front;
            }
        };
    }

    function probeShape(shape, predicate) {
        const circle = shape.kind === 'circle';
        const hx = circle ? shape.r : shape.hx, hy = circle ? shape.r : shape.hy;
        const nx = M.max(2, 2 * M.ceil(hx / 8)), ny = M.max(2, 2 * M.ceil(hy / 8));
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
            const x = (2 * i / nx - 1) * hx, y = (2 * j / ny - 1) * hy;
            if (circle && M.hypot(x, y) > shape.r + EPS) continue;
            const wx = circle ? x : x * shape.cos - y * shape.sin;
            const wy = circle ? y : x * shape.sin + y * shape.cos;
            if (predicate(shape.cx + wx, shape.cy + wy)) return true;
        }
        return false;
    }


    function inReserve(shape, plan, outsideRoad) {
        if (outsideRoad && plan.isWild) return true;
        const { plot } = plan;
        const [x, y] = toLocal(plot, shape.cx, shape.cy);
        if (shape.kind === 'circle') {
            return plan.isWild ? M.hypot(x, y) + shape.r <= plan.compoundRadius + EPS
                : M.abs(x) + shape.r <= plot.bw / 2 + EPS && M.abs(y) + shape.r <= plot.bd / 2 + EPS;
        }
        const c = shape.cos * M.cos(plot.angle) + shape.sin * M.sin(plot.angle);
        const s = shape.sin * M.cos(plot.angle) - shape.cos * M.sin(plot.angle);
        if (!plan.isWild) return M.abs(x) + M.abs(c) * shape.hx + M.abs(s) * shape.hy <= plot.bw / 2 + EPS &&
            M.abs(y) + M.abs(s) * shape.hx + M.abs(c) * shape.hy <= plot.bd / 2 + EPS;
        for (const a of [-1, 1]) for (const b of [-1, 1]) {
            if (M.hypot(x + a * c * shape.hx - b * s * shape.hy, y + a * s * shape.hx + b * c * shape.hy) > plan.compoundRadius + EPS) return false;
        }
        return true;
    }

    class LayoutOccupancy extends PK.OccupancyRegistry {
        constructor(plan, site) {
            super();
            this.plan = plan;
            this.site = site;
            this.rule = {};
            this.rejections = { bounds: 0, water: 0, slope: 0, existing: 0, occupied: 0 };
        }

        blocked(shape, layer, pad, allowWater, rule, groundOnly = false) {
            if (!inReserve(shape, this.plan, rule.outsideRoad)) return 'bounds';
            if (!allowWater && this.site.wet(shape, layer === 'road' && rule.role === 'site-approach')) return 'water';
            if (!rule.carved && this.site.steep(shape)) return 'slope';
            const siteLayer = layer === 'road' || rule.joinsStreet ? 'road' : 'prop';
            if (this.site.touchesBlock(shape) || this.site.obstacles.conflicts(shape, siteLayer, 0, true)) return 'existing';
            if (!groundOnly && super.conflicts(shape, layer, pad, true)) return 'occupied';
            return null;
        }

        conflicts(shape, layer, pad = 1, allowWater = false) {
            return Boolean(this.blocked(shape, layer, pad, allowWater, this.rule));
        }

        tryAdd(shape, layer, pad = 1, allowWater = false) {
            if (this.rule.halo) shape = { ...shape, hx: shape.hx + this.rule.halo, hy: shape.hy + this.rule.halo };
            return this.addGroup([shape], layer, this.rule, pad, allowWater);
        }

        addGroup(shapes, layer, rule = {}, pad = 1, allowWater = Boolean(rule.allowWater)) {
            for (const shape of shapes) {
                const reason = this.blocked(shape, layer, pad, allowWater, rule);
                if (reason) {
                    this.rejections[reason]++;
                    return false;
                }
            }
            for (const shape of shapes) this.items.push({ ...shape, layer, allowWater, carved: Boolean(rule.carved), outsideRoad: Boolean(rule.outsideRoad) });
            return true;
        }

        stats() {
            const accepted = new PK.OccupancyRegistry();
            const stats = { accepted: this.items.length, rejected: { ...this.rejections }, conflicts: 0, outOfBounds: 0, waterConflicts: 0, slopeConflicts: 0 };
            // Check each admitted group against earlier groups. Shared joints inside one prefab
            // are intentional, including wall corners and the harbor's island.
            let pending = [];
            for (const item of this.items) {
                if (pending.length && pending[0].opId !== item.opId) {
                    accepted.items.push(...pending);
                    pending = [];
                }
                if (accepted.conflicts(item, item.layer, -EPS, true)) stats.conflicts++;
                if (!inReserve(item, this.plan, item.outsideRoad)) stats.outOfBounds++;
                if (!item.allowWater && this.site.wet(item)) stats.waterConflicts++;
                if (!item.carved && this.site.steep(item)) stats.slopeConflicts++;
                pending.push(item);
            }
            return stats;
        }
    }

    // Safe modules perform their own occupancy checks while planning against this surface.
    // Rendering uses their approved arguments and runs on the live Canvas.
    const noop = () => {};
    const measureGradient = () => ({ addColorStop: noop });
    const measureContext = {
        save: noop, restore: noop, translate: noop, rotate: noop, beginPath: noop, closePath: noop,
        moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop, setLineDash: noop,
        fillRect: noop, strokeRect: noop, createLinearGradient: measureGradient, createRadialGradient: measureGradient
    };
    const BOX_CENTER = new Set(['archGate', 'bastion', 'cliffFacade', 'amphitheater', 'terraceStack']);
    const GROUND = new Set(['terrace', 'gardenPool', 'streetMouth', 'sacredRoadNet', 'stair', 'geoglyph']);

    class Assembly {
        constructor(p, sk, plan, entry, site) {
            this.p = p;
            this.sk = sk;
            this.plan = plan;
            this.site = site;
            this.occ = new LayoutOccupancy(plan, site);
            this.kit = PK.createKit(measureContext, { culture: p.culture, mat: p.mat, state: p.state, px: 4, seed: p.seed ^ 0x94fa3 }, this.occ);
            this.kit.pushFrame(entry.frame.x, entry.frame.y, entry.frame.angle);
            this.rng = this.kit.rng;
            this.w = entry.w;
            this.d = entry.d;
            this.m = M.min(this.w, this.d);
            this.height = p.bh;
            this.entry = entry;
            this.look = CULTURE[p.culture];
            this.has = id => p.traits.includes(id);
        }

        op(type, args, rule = {}, from = this.occ.items.length) {
            const id = this.plan.ops.length + 1;
            const zone = rule.zone || 'core';
            const pass = rule.pass ?? (GROUND.has(type) ? 1 : type === 'treeRaw' ? 3 : 2);
            this.plan.ops.push({ id, type, pass, zone, args, ...(rule.turn ? { turn: rule.turn } : {}),
                ...(rule.role ? { role: rule.role } : {}), ...(rule.supportedBy ? { supportedBy: rule.supportedBy } : {}) });
            for (let i = from; i < this.occ.items.length; i++) this.occ.items[i].opId = id;
            return id;
        }

        fit(kind, params, rule, commit) {
            const before = this.occ.items.length;
            this.occ.rule = rule;
            try {
                this.kit.tryPlace(kind, params, rule.layer || 'building', found => commit(found, before), {
                    pad: rule.pad ?? 0.8, allowWater: rule.allowWater, scales: rule.scales || [1],
                    spiralSearch: Boolean(rule.spiral), offsets: rule.offsets
                });
            } finally {
                this.occ.rule = {};
            }
        }

        box(type, x, y, w, d, options, rule = {}) {
            // 按原比例放入可用空间，验地和绘制共用同一组尺寸。
            if (type === 'amphitheater' || type === 'dolmenChamber') {
                const ratio = type === 'dolmenChamber' ? 1.44 : 1;
                w = M.min(w,d*ratio);
                d = w/ratio;
            } else if (type === 'hall' || type === 'archGate') {
                w = M.min(w,d*(type === 'archGate' ? 3.5 : 3));
                d = M.min(d,w*3);
            }
            if (w < 2 || d < 2) return false;
            let ex = 0.35, ey = 0.35;
            if (type === 'archGate') ey += d * 0.23;
            if (type === 'bastion' && options?.gatePass) ey += d * 0.16;
            if (type === 'gardenPool' && options.style === 'mirror') { ex += 3; ey += 3; }
            if (type === 'gardenPool' && options.style === 'golden-stream') ey += M.max(0, (M.max(9, d * 0.42) + 5) / 2 - d * 0.32);
            if (type === 'terraceStack') { ex += M.max(0, 4.4 - w * 0.06); ey += M.max(0, 4.4 - d * 0.06); }
            if (type === 'streetMouth') { ex = rule.edge ? 0 : 0.25; ey = 0; }
            let id = false;
            this.fit('obb', { x: x - w / 2 - ex, y: y - d / 2 - ey, w: w + 2 * ex, d: d + 2 * ey }, rule, (at, before) => {
                const w0 = w * at.scale, d0 = d * at.scale;
                const cx = at.x + at.w / 2, cy = at.y + at.d / 2;
                const args = BOX_CENTER.has(type) ? [cx, cy, w0, d0] : [cx - w0 / 2, cy - d0 / 2, w0, d0];
                if (type === 'amphitheater') { args[2] /= 2; args[3] /= 2; }
                if (Array.isArray(options)) args.push(...options);
                else if (options !== undefined) args.push(options);
                id = this.op(type, args, rule, before);
            });
            return id;
        }

        round(type, x, y, r, extra, options, rule = {}) {
            if (r < 1.5) return false;
            let id = false;
            this.fit('circle', { x, y, r: r + extra }, rule, (at, before) => {
                id = this.op(type, [at.x, at.y, r * at.scale, ...options], rule, before);
            });
            return id;
        }

        group(type, args, shapes, rule = {}) {
            const before = this.occ.items.length;
            if (!this.occ.addGroup(shapes, rule.layer || 'building', rule, rule.pad ?? 0.8)) return false;
            return this.op(type, args, rule, before);
        }

        segment(x0, y0, x1, y1, width, endPad = 0) {
            const [dx, dy] = [x1 - x0, y1 - y0];
            this.kit.pushFrame((x0 + x1) / 2, (y0 + y1) / 2, M.atan2(dy, dx));
            const length = M.hypot(dx, dy) + 2 * endPad;
            const shape = this.kit.makeOBB(-length / 2, -width / 2, length, width);
            this.kit.popFrame();
            return shape;
        }

        hall(x, y, w, d, h = 16, rule = {}, options = {}) {
            return this.box('hall', x, y, w, d, {
                h, style: this.look.roof, doubleEave: this.p.culture === 'east', ...options
            }, rule);
        }

        mainHall(x, y, w, d, options = {}) {
            const size = this.has('tr-largest') ? 1.14 : 1;
            const dx = this.w * 0.22, dy = this.d * 0.19;
            return this.hall(x, y, w * size, d * size, this.height * 0.62 * size, {
                role: 'principal', scales: [1, 0.78, 0.58], offsets: [[0, 0], [dx, 0], [-dx, 0], [0, dy], [dx, dy], [-dx, dy]]
            }, options);
        }

        pool(x, y, w, d, style = this.look.pool, rule = {}) {
            if (M.min(w, d) < (style === 'chahar-bagh' ? 16 : style === 'mirror' ? 8 : 10)) return false;
            const bridges = w > 76 ? [3, 5][M.floor(this.rng() * 2)] : w >= 46 ? 3 : 1;
            return this.box('gardenPool', x, y, w, d, { style, bridges, trees: false, register: false }, rule);
        }

        tower(x, y, r, options = {}, rule = {}) {
            const state = this.p.state;
            const n = state === 'ruin' ? 2 : state === 'breach' || state === 'unfinished' ? 3 : 5;
            const tiers = M.min(n, options.tiers ?? 4);
            return this.round('tower', x, y, r, r * 0.59 + 0.3, [{
                h: this.height, oct: this.p.culture === 'east', ...options, tiers
            }], rule);
        }

        pavilion(x, y, r, rule = {}, h) {
            const rubble = this.p.state === 'ruin' ? 2 : 0;
            return this.round('pavilion', x, y, r, r * 0.42 + rubble + 0.25, [{ style: this.look.tower, h }], rule);
        }

        gate(x, y, w, d, rule = {}) {
            return this.box('archGate', x, y, w, d, { style: this.look.gate, register: false }, rule);
        }

        dome(x, y, r, rule = {}, options = {}) {
            const ruined = this.p.state === 'ruin';
            return this.round('dome', x, y, r, 0.45, [{ h: ruined ? 3 : 18, ribs: ruined ? 4 : 12, ...options }], rule);
        }

        pyramid(x, y, size, options, rule = {}) {
            if (size < 4) return false;
            const ruined = (this.p.state === 'ruin' || this.p.state === 'breach') && ['smooth', 'frustum'].includes(options.kind);
            const halo = ruined ? M.max(8, size * 0.04) : 0.45;
            const shape = this.kit.makeOBB(x - size / 2 - halo, y - size / 2 - halo, size + 2 * halo, size + 2 * halo);
            return this.group('pyramid', [x, y, size, { register: false, ...options }], [shape], rule);
        }

        mound(x, y, r, altar, rule = {}, ringStones = true) {
            return this.round('mound', x, y, r, altar ? r * 0.47 + 5.2 : ringStones ? 5.5 : 0.4,
                [{ ringStones, altar, h: this.height * 0.52 }], rule);
        }

        stone(x, y, r, h, rule = {}, shape = 'stone') {
            return this.round('monolith', x, y, r, shape === 'beacon' ? r * 0.42 + 0.3 : 0.3, [h, shape],
                { layer: 'prop', ...rule });
        }

        circle(x, y, r, kind, options = {}, rule = {}) {
            const solsticeAngle = options.solsticeAngle ?? -M.PI / 4 - this.entry.frame.angle;
            if (kind === 'henge' && (r < 40 || this.p.protoId === 'tomb-dolmen')) {
                let first = false;
                const spacing = M.max(2.4, r * 0.17);
                this.kit.placeRing(x, y, r, r, M.min(options.stones || 12, M.max(6, M.floor(TAU * r / spacing))), (ix, iy) => {
                    const id = this.stone(ix, iy, clamp(r * 0.095, 1.9, 5.4), 12, rule);
                    first ||= id;
                    return Boolean(id);
                }, { skipAngles: [solsticeAngle], skipArc: 0.33, startAngle: solsticeAngle + 0.3 });
                return first;
            }
            const extent = kind === 'henge' ? r * 0.25 + 3.7 : 1;
            const stones = M.min(options.stones || 18, M.max(6, M.floor(TAU * r * 0.68 / 7.6)));
            return this.round('stoneCircle', x, y, r, extent, [{ ...options, kind, stones, solsticeAngle, register: false }], rule);
        }

        tree(x, y, r, zone) {
            const before = this.occ.items.length;
            if (!this.kit.tryTree(x, y, r, 1.1)) return false;
            return this.op('treeRaw', [x, y, r], { zone }, before);
        }

        columns(x0, y0, x1, y1, count, r = 2, rule = {}) {
            const span = M.hypot(x1 - x0, y1 - y0);
            const n = M.min(count, 1 + M.floor(span / (2.25 * r)));
            if (n < 2) return false;
            const broken = this.p.state === 'ruin';
            const envelope = this.segment(x0, y0, x1, y1, r * (broken ? 9.3 : 2.2), r * (broken ? 4.7 : 1.1));
            return this.group('colonnade', [x0, y0, x1, y1, n, r], [envelope], rule);
        }

        wall(x0, y0, x1, y1, width, options, rule = {}) {
            const broken = ['breach', 'ruin'].includes(this.p.state) && M.hypot(x1 - x0, y1 - y0) >= 28;
            const envelope = this.segment(x0, y0, x1, y1, broken ? width * 2 + 13 : width * 1.4 + 2, broken ? 7 : 1);
            return this.group('wallPolyline', [[x0, y0, x1, y1], width, { ...options, register: false }], [envelope], rule);
        }

        enclosure(cx, cy, w, d, options = {}, rule = {}) {
            if (M.min(w, d) < 20) return false;
            const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
            const style = options.style || this.look.court;
            const wallW = clamp(M.min(w, d) * 0.032, 1.8, 4.6);
            const ratio = options.doorRatio || 0.3;
            const doors = options.doors || ['south'];
            const rough = this.p.state === 'breach' || this.p.state === 'ruin';
            const edge = style === 'cloister' ? (rough ? 7.2 : 2.4)
                : style === 'roofed' ? wallW * 1.05 + (rough ? 4.5 : 0.5)
                : wallW * 0.72 + (rough ? 7 : 1);
            const edges = [];
            for (const [side, ax, ay, bx, by] of [
                ['north', x0, y0, x1, y0], ['south', x0, y1, x1, y1],
                ['west', x0, y0, x0, y1], ['east', x1, y0, x1, y1]
            ]) {
                const lerp = t => [ax + (bx - ax) * t, ay + (by - ay) * t];
                if (doors.includes(side)) {
                    edges.push(this.segment(ax, ay, ...lerp((1 - ratio) / 2), edge * 2, edge * 0.5));
                    edges.push(this.segment(...lerp((1 + ratio) / 2), bx, by, edge * 2, edge * 0.5));
                } else edges.push(this.segment(ax, ay, bx, by, edge * 2, edge * 0.5));
            }
            // The courtyard paving can support halls and the entrance. Reserve the wall
            // strips, and verify the paved interior against the actual site separately.
            const court = this.kit.makeOBB(x0, y0, w, d);
            const reason = this.occ.blocked(court, 'road', 0, false, rule, true);
            if (reason) { this.occ.rejections[reason]++; return false; }
            return this.group('courtyardEnclosure', [x0, y0, w, d, {
                style, wallW, doors, doorRatio: ratio, crenels: Boolean(options.crenels),
                fillCourt: options.fillCourt, register: false, registerWalls: false, h: 0
            }], edges, { ...rule, pass: 1 });
        }

        safeCourtyard(x, y, w, d, doorSide) {
            const before = this.occ.items.length;
            const archetypes = this.p.bp === 'bp-cliff-sanctuary' ? ['cloister-yard', 'courtyard-L', 'twin-bar']
                : this.p.w.base === 'fort' ? ['barracks', 'courtyard-L', 'cloister-yard']
                : this.p.w.base === 'market' ? ['toll-inn', 'courtyard-L', 'cloister-yard']
                : ['courtyard-L', 'twin-bar', 'cloister-yard', 'courtyard-u'];
            const archetype = archetypes[M.floor(this.rng() * archetypes.length)];
            this.occ.rule = { halo: ['ruin', 'breach'].includes(this.p.state) ? 12 : 5.4 };
            let found;
            try {
                found = this.kit.placeCourtyardSafe(x - w / 2, y - d / 2, w, d, doorSide, undefined, { archetype });
            } finally {
                this.occ.rule = {};
            }
            return found && this.op('placeCourtyardSafe', [found.x, found.y, found.w, found.d, doorSide, [[0, 0]], { archetype }],
                { zone: 'annex', role: archetype }, before);
        }

        bilateral(y, dx, r, fn) {
            return this.kit.placeBilateral(0, y, dx, fn, { requireBoth: true, checkRadius: r * 1.42 + 2.5, pad: 1 });
        }

        finish() {
            this.kit.popFrame();
            this.plan.occupancy = this.occ.items;
            this.plan.occStats = this.occ.stats();
            this.plan.annexes = this.plan.ops.filter(o => o.zone === 'annex').map(({ id, type, role }) => ({ id, type, role }));
            return this.plan;
        }
    }


    const principal = { role: 'principal' };
    const annex = { zone: 'annex' };

    function palaceBasin(a, variant) {
        const treatments = [
            ['tr-mirror', 'mirror', 1],
            ['tr-island', 'chahar-bagh', 1.08],
            ['tr-mechanism', 'fountain-plaza', 1.03],
            ['tr-hydro-lift', 'golden-stream', 1.14],
            ['tr-water', a.look.pool, 1.10]
        ];
        const [id, style, size] = treatments.find(([id]) => a.has(id)) || [null, a.look.pool, 1];
        const imperial = a.p.protoId === 'palace-grand' && a.m >= 190;
        const basin = a.pool(0, a.d * (imperial ? 0.128 : 0.118), a.w * (imperial ? 0.34 : variant === 2 ? 0.36 : 0.46) * size, a.d * (imperial ? 0.124 : 0.18) * size,
            style, { role: 'ceremonial-basin' });
        if (id && basin) a.basinTrait = { id, basin };
    }

    function imperialCourts(a, variant) {
        const { w, d, m } = a;
        const gilded = { glazed: a.p.culture === 'east', ceremonial: true, dais: true };
        a.mainHall(0, -d * 0.064, w * 0.34, d * 0.16, gilded);
        a.enclosure(0, 0, w * 0.94, d * 0.92, { doorRatio: 0.16, crenels: a.has('tr-star') });
        palaceBasin(a, variant);
        a.gate(0, d * 0.248, w * 0.164, d * 0.053);
        a.gate(0, d * 0.404, w * 0.142, d * 0.059);
        a.bilateral(d * 0.386, w * 0.175, m * 0.018, x => a.pavilion(x, d * 0.386, m * 0.018));
        addTraits(a);
        a.hall(0, -d * 0.368, w * 0.264, d * 0.088, 18, {}, gilded);
        if (variant === 1) {
            a.pavilion(0, -d * 0.227, m * 0.043, {}, 22);
            a.enclosure(0, -d * 0.228, w * 0.26, d * 0.145, { doors: ['north', 'south'], fillCourt: false });
        } else if (variant === 2) {
            for (const side of [-1, 1]) a.hall(side * w * 0.098, -d * 0.234, w * 0.151, d * 0.085, 15, {}, gilded);
        } else {
            a.hall(0, -d * 0.234, w * 0.22, d * 0.087, 17, {}, gilded);
            if (variant === 3) a.gate(0, -d * 0.151, w * 0.122, d * 0.037);
        }
        for (const side of [-1, 1]) {
            // Paired residential courts have inward-facing gates and their own small houses.
            for (const row of [-0.29, -0.061, 0.177])
                a.safeCourtyard(side * w * 0.346, d * row, w * 0.183, d * 0.178, side < 0 ? 'east' : 'west');
            a.hall(side * w * 0.238, d * 0.028, w * 0.035, d * 0.36, 10, annex, { isHall: false });
            a.hall(side * w * 0.167, d * 0.317, w * 0.22, d * 0.044, 10, annex, { isHall: false });
            a.tower(side * w * 0.403, d * 0.377, m * 0.03, { tiers: 3 }, annex);
            for (const y of [-0.34, -0.22, -0.13]) a.tree(side * w * 0.192, d * y, m * 0.014, 'annex');
        }
        // Short returns define the threshold between the public forecourt and the inner palace.
        for (const side of [-1, 1]) {
            a.wall(side * w * 0.09, d * 0.25, side * w * 0.217, d * 0.25, 2.6, {});
            a.columns(side * w * 0.21, d * 0.032, side * w * 0.21, d * 0.203, 11, m * 0.004);
            a.hall(side * w * 0.34, d * 0.366, w * 0.072, d * 0.048, 10, annex);
        }
    }

    function palace(a, v) {
        const { w, d, m } = a;
        const grand = a.p.protoId === 'palace-grand';
        if (grand && m >= 190) return imperialCourts(a, v);
        const hall=a.mainHall(0,-d*(grand ? 0.13 : 0.215),w*(grand ? 0.51 : v === 3 ? 0.50 : 0.42),d*(grand ? 0.19 : 0.16),
            {ceremonial:true});
        if (v === 2 && hall) {
            const [x, y, width, depth] = a.plan.ops[hall - 1].args;
            a.op('terrace', [x, y, width, depth, { steps: 3, kind: 'hi', h: 3, outline: false }],
                { role: 'raised-dais', supportedBy: hall });
        }
        if (m < 36) return;
        const defense = a.has('tr-star') ? { style: 'wall', crenels: true } : {};
        a.enclosure(0, grand ? 0 : -d*.055,w*(grand ? 0.93 : 0.86),d*(grand ? 0.91 : 0.72),{doorRatio:.32,...defense});
        a.gate(0, d*(grand ? .39 : .307),w*(grand ? .192 : .16),d*.057);
        palaceBasin(a, v);
        a.bilateral(d * 0.205, w * 0.35, m * 0.032, x => a.pavilion(x, d * 0.205, m * 0.032));
        addTraits(a);
        if (grand && m>=55) {
            // 各形制先保留自己的内廷及侧廊，最后才落前院耳房。
            if (v===0) {
                a.hall(0,-d*.33,w*.38,d*.106,14);
                for (const s of [-1,1]) a.hall(s*w*.346,-d*.17,w*.112,d*.26,12,{}, {isHall:false});
            } else if (v===1) {
                for (const s of [-1,1]) {
                    a.hall(s*w*.329,-d*.134,w*.103,d*.237,12);
                    a.pavilion(s*w*.274,-d*.328,m*.046);
                }
                a.gate(0,-d*.33,w*.194,d*.07);
            } else if (v===2) {
                a.hall(0,-d*.33,w*.33,d*.099,14);
                for (const s of [-1,1]) a.columns(s*w*.333,-d*.281,s*w*.333,d*.079,8,m*.012);
            } else {
                a.hall(0,-d*.33,w*.36,d*.106,14);
                for (const s of [-1,1]) a.gate(s*w*.334,-d*.178,w*.123,d*.07);
            }
            for (const s of [-1,1]) a.hall(s*w*.286,d*.314,w*.19,d*.075,9,annex,{isHall:false});
            return;
        }
        if (v === 0) {
            a.hall(0, -d * 0.375, w * 0.35, d * 0.09, 13);
            a.hall(0, -d * 0.063, w * 0.33, d * 0.092, 12);
        } else if (v === 1) {
            a.enclosure(0, -d * 0.206, w * 0.55, d * 0.30, { doorRatio: 0.29, fillCourt: false });
            for (const side of [-1, 1]) a.hall(side * w * 0.329, -d * 0.155, w * 0.10, d * 0.24, 12);
        } else if (v === 2) {
            a.pool(-w * 0.312, -d * 0.02, w * 0.139, d * 0.247, a.look.pool);
            a.columns(w * 0.325, -d * 0.17, w * 0.325, d * 0.105, 8, m * 0.01);
        } else {
            a.hall(0, -d * 0.383, w * 0.36, d * 0.106, 14);
            for (const side of [-1, 1]) a.gate(side * w * 0.315, -d * 0.26, w * 0.13, d * 0.06);
        }
    }

    function colonnadedHall(a, v) {
        const { w, d, m } = a;
        a.mainHall(0, -d * (v === 0 ? 0.08 : 0.23), w * 0.48, d * (v === 0 ? 0.31 : 0.21));
        if (v === 0) {
            for (const side of [-1, 1]) a.columns(side * w * 0.32, -d * 0.29, side * w * 0.32, d * 0.22, 10, m * 0.014);
            a.columns(-w * 0.23, d * 0.19, w * 0.23, d * 0.19, 9, m * 0.013);
            a.gate(0, d * 0.31, w * 0.20, d * 0.075);
        } else if (v === 1) {
            a.enclosure(0, d * 0.10, w * 0.62, d * 0.30, { style: 'cloister', doors: ['north', 'south'] });
            a.dome(0, d * 0.10, m * 0.102);
            a.bilateral(-d * 0.13, w * 0.32, m * 0.044, x => a.pavilion(x, -d * 0.13, m * 0.044));
        } else {
            a.pool(0, d * 0.082, w * 0.36, d * 0.26);
            for (const side of [-1, 1]) {
                a.hall(side * w * 0.324, d * 0.109, w * 0.12, d * 0.31, 12, {}, { isHall: false });
                a.columns(side * w * 0.231, -d * 0.05, side * w * 0.231, d * 0.25, 6, m * 0.011);
            }
        }
    }

    function domedComplex(a, v) {
        const { w, d, m } = a;
        const tomb = a.p.protoId === 'tomb-dome';
        const crown = a.dome(0, -d * 0.17, m * (v === 0 ? 0.225 : 0.17), principal, { h: a.height * 0.8, ribs: v === 0 ? 20 : 16, drum: true });
        if (v === 0) {
            a.columns(-w * 0.27, d * 0.123, w * 0.27, d * 0.123, 10, m * 0.012);
            a.gate(0, d * 0.30, w * 0.205, d * 0.084);
        } else if (v === 1) {
            for (const x of [-1, 1]) for (const y of [-1, 1]) a.dome(x * w * 0.245, -d * 0.17 + y * d * 0.173, m * 0.078, {}, { ribs: 8 });
        } else {
            for (const side of [-1, 1]) a.hall(side * w * 0.29, -d * 0.17, w * 0.15, d * 0.34, 12);
            a.pool(0, d * 0.104, w * 0.43, d * 0.20);
        }
        a.enclosure(0, -d * 0.035, w * 0.88, d * 0.81, { style: 'cloister', doorRatio: 0.25 });
        if (crown && v !== 2) {
            const [cx,cy,r] = a.plan.ops[crown-1].args;
            // Two low roof ridges carry the principal drum and its satellite cupolas.
            const extent = Math.min(w*.32,r*1.85), length = Math.min(d*.24,r*1.50);
            const transept = [cx-extent,cy-r*.46,extent*2,r*.92];
            const nave = [cx-r*.64,cy-length,r*1.28,length*2];
            for (const roof of [transept,nave]) {
                if (!a.occ.blocked(a.kit.makeOBB(...roof),'building',0,false,{},true))
                    a.op('hall',[...roof,{h:8,isHall:true,doubleEave:false}],{pass:1,role:'sanctuary-roof',supportedBy:crown});
            }
        }
        for (const side of [-1, 1]) a.tower(side * w * 0.344, -d * 0.31, m * 0.046, {tiers: 3}, annex);
        if (tomb || a.p.protoId === 'arena-baths') a.pool(0, d * 0.25, w * 0.43, d * 0.17, tomb ? 'mirror' : a.look.pool);
        if (tomb || v === 2) {
            a.bilateral(d * 0.226, w * 0.331, m * 0.05, x => a.pavilion(x, d * 0.226, m * 0.05));
        }
    }

    function steppedTemple(a, v) {
        const { w, d, m } = a;
        const ziggurat = a.p.protoId === 'sanc-ziggurat';
        const tiers = a.has('tr-nine-tier') ? 9 : a.has('tr-seven-tier') ? 7 : v === 0 ? 4 : 5;
        a.pyramid(0, -d * 0.15, m * (v === 0 ? 0.58 : 0.46), {
            kind: ziggurat ? 'ziggurat' : 'stepped', tiers,
            stairSides: v === 0 ? ['south'] : v === 1 ? ['south', 'north'] : ['south', 'west', 'east'],
            topShrine: true, h: a.height
        }, principal);
        if (!ziggurat && m>=45) {
            for (const s of [-1,1]) {
                a.pyramid(s*w*.376,-d*.226,m*.14,{kind:'stepped',tiers:3,topShrine:true},annex);
                a.hall(s*w*.346,d*.306,w*.16,d*.095,8,annex);
                a.columns(s*w*.164,d*.217,s*w*.164,d*.394,5,m*.013,annex);
            }
        }
        if (v === 0) {
            a.enclosure(0, d * 0.218, w * 0.57, d * 0.18, { doors: ['north', 'south'] });
        } else if (v === 1) {
            for (const s of [-1, 1]) a.pyramid(s * w * 0.326, d * 0.115, m * 0.205, { kind: 'stepped', tiers: 3, topShrine: false });
            a.pool(0, d * 0.25, w * 0.35, d * 0.16);
        } else {
            a.columns(-w * 0.24, d * 0.14, w * 0.24, d * 0.14, 7, m * 0.013);
            a.bilateral(d * 0.22, w * 0.32, m * 0.047, x => a.pavilion(x, d * 0.22, m * 0.047));
            a.gate(0, d * 0.30, w * 0.17, d * 0.063);
        }
    }

    function spiralStones(a, r, y, zone = 'core') {
        let first = false;
        for (let k = 0; k < 7; k++) {
            const angle = -M.PI / 2 + k * 0.62;
            const distance = r * (0.68 + k * 0.075);
            const size = r * (0.19 - k * 0.012);
            const id = a.box('terrace', M.cos(angle) * distance, y + M.sin(angle) * distance,
                size, size, { kind: 'hi', h: 2 + k * 1.9, steps: 1 }, { zone });
            first ||= id;
        }
        return first;
    }

    function tallTower(a, v) {
        const { w, d, m } = a;
        const opt = a.p.opt;
        const beacon = Boolean(opt.beacon);
        const r = m * (v === 0 ? 0.197 : v === 1 ? 0.177 : 0.185);
        a.tower(0, -d * 0.12, r, { lean: Boolean(opt.lean), tiers: v === 0 ? 5 : 4, beacon, monumental:true }, principal);
        a.enclosure(0, -d * 0.055, w * 0.88, d * 0.79, { doors: ['south'], doorRatio: 0.28 });
        if (opt.spiral || a.has('tr-spiral')) spiralStones(a, m * 0.35, -d * 0.075);
        if (v === 0) {
            a.columns(-w * 0.28, d * 0.196, w * 0.28, d * 0.196, 7, clamp(m * 0.021, 0.9, 2.0));
            a.gate(0, d * 0.326, w * 0.21, d * 0.066);
        } else if (v === 1) {
            a.bilateral(d * 0.19, w * 0.269, m * 0.059, x => a.pavilion(x, d * 0.19, m * 0.059));
            a.hall(0, d * 0.208, w * 0.27, d * 0.15, 11);
        } else {
            a.enclosure(0, -d * 0.068, w * 0.76, d * 0.57, { doors: ['south', 'north'] });
            a.pool(0, d * 0.28, w * 0.36, d * 0.14, 'fountain-plaza');
            if (a.p.protoId === 'tower-clock') a.pavilion(-w * 0.25, d * 0.25, m * 0.052);
        }
    }

    function pyramidTomb(a, v) {
        const { w, d, m } = a;
        const proto = a.p.protoId;
        if (proto === 'tomb-kurgan' || proto === 'tomb-dolmen') {
            if (proto === 'tomb-dolmen') {
                const r = m * 0.32;
                // A passage grave has a load-bearing stone chamber at its heart.
                a.box('dolmenChamber', 0, 0, m * 0.36, m * 0.25, [a.height], principal);
                a.circle(0, 0, r, 'henge', { stones: v === 0 ? 13 : 10, lintels: v !== 2 }, principal);
                if (v !== 0) a.mound(-w * 0.27, d * 0.24, m * 0.092, v === 1, {}, false);
            } else {
                a.mound(0, -d * 0.058, m * (v === 0 ? 0.225 : 0.194), v !== 2, principal);
            }
            const count = 3 + v + M.floor(a.rng() * 3);
            const ringX = a.p.isWild ? a.p.compoundR * (v === 2 ? 0.57 : 0.47) : w * 0.33;
            const ringY = a.p.isWild ? a.p.compoundR * (v === 1 ? 0.29 : 0.40) : d * 0.32;
            a.kit.placeRing(0, 0, ringX, ringY, count, (x, y, angle, i) => {
                if (proto === 'tomb-dolmen' || (v === 1 && i % 2 === 1)) {
                    return Boolean(a.stone(x, y, clamp(m * 0.027, 1.5, 4.3), 13, annex));
                }
                return Boolean(a.mound(x, y, m * (0.064 + a.rng() * 0.032), v === 1 && i === 0, annex, v !== 2));
            }, { startAngle: v * 0.74, jitter: v === 2 ? 0.32 : 0.16, skipAngles: a.p.isWild ? [] : [M.PI / 2] });
            return;
        }
        const terracotta = proto === 'tomb-terracotta';
        a.pyramid(terracotta ? -w * 0.146 : 0, -d * 0.12, m * (v === 1 ? 0.52 : 0.58), {
            kind: terracotta ? 'frustum' : 'smooth', h: a.height, capAccent: v !== 2
        }, principal);
        if (terracotta) {
            for (const row of [-1, 0, 1]) {
                a.hall(w * 0.27, d * (row * 0.212 + 0.007), w * (0.19 + (v === 1 && row === 0 ? 0.055 : 0)),
                    d * (row === 0 ? 0.15 : 0.13), 9, { role: 'excavation-shelter' }, { isHall: false });
            }
        } else if (v !== 2) {
            const side = v === 1 ? -1 : 1;
            for (const row of [-1, 0, 1]) a.pyramid(side * w * (0.33 + a.rng() * 0.03), d * row * 0.24,
                m * (0.127 + a.rng() * 0.035), { kind: 'smooth', h: a.height * 0.38, capAccent: v === 0 });
        }
        if (v === 0) {
            a.box('stair', 0, d * 0.278, w * 0.12, d * 0.08, [false]);
        } else if (v === 1) {
            a.pool(-w * (terracotta ? 0.15 : 0), d * 0.24, w * 0.29, d * 0.158, 'mirror');
            a.bilateral(d * 0.31, w * 0.30, m * 0.037, x => a.pavilion(x, d * 0.31, m * 0.037));
        } else {
            a.enclosure(0, d * 0.203, w * 0.48, d * 0.21, { doors: ['south', 'north'] });
            a.gate(0, d * 0.335, w * 0.16, d * 0.065);
        }
    }

    function circularAltar(a, v) {
        const { w, d, m } = a;
        if (a.p.protoId === 'monu-geoglyph') {
            const size = M.min(m * .91, (a.approachStart ?? d/2) * 2 - 2);
            const shape = a.kit.makeOBB(-size / 2, -size / 2, size, size);
            a.group('geoglyph', [size, v], [shape], { ...principal, layer: 'prop' });
            return;
        }
        const ancient = a.p.protoId === 'sanc-henge';
        const kind = ancient ? 'henge' : ['acad-observatory','magic-stars'].includes(a.p.protoId) ? 'observatory' : 'altar';
        const r = m * (v === 0 ? 0.337 : v === 1 ? 0.253 : 0.27);
        // 门前的引道和外侧指向石也占地，石圈不能被北侧地界挤掉。
        const cy = -d * (v === 0 ? 0.03 : ancient ? .09 : .156);
        const centerId = a.circle(0, cy, r, kind, { stones: [17, 12, 23][v], lintels: v !== 1 }, principal);
        if (centerId && ['magic-well','magic-gate'].includes(a.p.protoId)) {
            const base = a.plan.ops.find(op=>op.id===centerId);
            const [x,y,radius]=base.args;
            a.op('windDial',[x,y,radius*.62,a.p.protoId==='magic-well'?'#47b5bc':'#ad87ee'],{pass:3,supportedBy:centerId});
        }
        if (kind === 'observatory') {
            for (const side of [-1, 1]) {
                a.hall(side*w*.34,-d*.055,w*.125,d*.34,13,{}, {isHall:false});
                a.pavilion(side*w*.31,d*.30,m*.052);
            }
        }
        if (ancient) {
            if (v === 1) a.mound(0, d * 0.298, m * 0.081, false, {}, false);
            if (v === 2) a.kit.placeRing(0, cy, w * 0.395, d * 0.27, 6,
                (x, y) => Boolean(a.stone(x, y, clamp(m * 0.018, 1.5, 4), 15)), { skipAngles: [M.PI / 2], jitter: 0.32 });
        } else if (v === 0) {
            a.stone(w * 0.33, d * 0.28, m * 0.027, a.height);
        } else if (v === 1) {
            a.hall(0, d * 0.245, w * 0.35, d * 0.15, 12);
            a.columns(-w * 0.27, d * 0.11, w * 0.27, d * 0.11, 7, m * 0.011);
        } else {
            a.circle(w * 0.25, d * 0.235, m * 0.095, 'observatory');
            a.gate(-w * 0.19, d * 0.268, w * 0.17, d * 0.077);
        }
    }

    function monument(a, v) {
        const { w, d, m } = a;
        if (a.p.protoId === 'monu-moai') {
            const span = w * (v === 0 ? 0.78 : 0.63);
            const count = M.max(1, M.min(4 + v + M.floor(a.rng() * 3), 1 + M.floor(span * 0.78 / 10)));
            a.box('cliffFacade', 0, v ? -d * 0.16 : 0, span, d * 0.26, { kind: 'moai-row', count }, principal);
            if (v === 1) a.box('cliffFacade', w * 0.07, d * 0.194, span * 0.83, d * 0.25,
                { kind: 'moai-row', count: M.max(1, count - 2) });
            if (v === 2) a.mound(0, d * 0.205, m * 0.091, false, {}, false);
            return;
        }
        if (a.p.protoId === 'monu-arch') a.gate(0, -d * 0.11, w * 0.48, d * 0.18, principal);
        else a.stone(0, -d * 0.11, m * 0.15, a.height, principal, 'beacon');
        if (v === 0) {
            a.columns(-w * 0.28, d * 0.18, w * 0.28, d * 0.18, 8, m * 0.017);
        } else if (v === 1) {
            a.pool(0, d * 0.19, w * 0.43, d * 0.21);
            a.bilateral(-d * 0.12, w * 0.334, m * 0.048, x => a.pavilion(x, -d * 0.12, m * 0.048));
        } else {
            const r = m * 0.022;
            a.kit.placeRing(0, -d * 0.08, w * 0.32, d * 0.30, 8, (x, y) =>
                Boolean(a.stone(x, y, M.max(1.5, r), a.height * 0.38)), { skipAngles: [M.PI / 2], jitter: 0.18 });
            a.gate(0, d * 0.297, w * 0.18, d * 0.068);
        }
    }


    function cliffSanctuary(a, v) {
        const { w, d, m } = a;
        const proto = a.p.protoId;
        const kind = proto === 'monu-buddha' || proto === 'monu-relief' ? 'colossus-niche'
            : proto === 'sanc-grotto' ? 'grotto-row' : 'rockcut-temple';
        const count = a.has('tr-hundred-cave') ? 12 : M.round(4 + a.rng() * 4);
        const depth = d * (a.has('tr-deepest') ? 0.35 : 0.26);
        if (a.p.isWild && CLIFF_PREVIEW.has(proto) && !a.sk.terrainImage?.w) {
            a.op('terrainPatch', [w, d], { pass: 0, zone: 'landscape' });
        }
        a.box('cliffFacade', 0, -d * (a.has('tr-deepest') ? 0.28 : 0.245), w * (v === 1 ? 0.79 : 0.69), depth,
            { kind, count: M.max(3, M.min(count, M.floor(w / (kind === 'grotto-row' ? 6.5 : 7.1)))) }, { ...principal, carved: true });
        if (v === 0) {
            a.box('stair', 0, d * 0.062, w * 0.19, d * 0.25, [false]);
            a.gate(0, d * 0.292, w * 0.21, d * 0.095);
        } else if (v === 1) {
            for (const s of [-1, 1]) a.hall(s * w * 0.277, d * 0.11, w * 0.23, d * 0.218, 12);
            a.pool(0, d * 0.06, w * 0.25, d * 0.21, 'mirror');
        } else {
            a.enclosure(0, d * 0.104, w * 0.57, d * 0.26, { doors: ['north', 'south'] });
            a.box('terrace', 0, d * 0.104, w * 0.32, d * 0.16, { kind: 'hi', h: 5, steps: 3 });
            a.bilateral(d * 0.19, w * 0.365, m * 0.049, x => a.pavilion(x, d * 0.19, m * 0.049));
        }
    }

    function waterGarden(a, v) {
        const { w, d, m } = a;
        if (a.p.protoId === 'garden-menagerie') {
            const w=m, d=m;
            const lodge=mkRng(hash32(a.p.seed+':lodge'))();
            const gate = 0;
            a.op('menagerie', [m, gate, v], { pass: 0, role: 'principal' });
            a.hall(0, -d*.347, w*.29, d*.124, 12, principal, { doubleEave: true });
            for (const side of [-1, 1]) {
                a.hall(side*w*.32, d*.273, w*.16, d*.086, 5, annex, { isHall: false });
                if (lodge<.33) a.pavilion(side*w*.321, -d*.35, m*.051, annex, 8);
                else if (lodge<.66) a.hall(side*w*.321,-d*.35,w*.14,d*.08,8,annex);
                else a.dome(side*w*.321,-d*.35,m*.05,annex,{h:8});
            }
            a.gate(gate, d*.422, w*.16, d*.061);
            return;
        }
        if (a.p.protoId === 'sanc-tree') {
            a.tree(0, -d * 0.08, m * (v === 0 ? 0.13 : 0.10), 'core');
            a.kit.placeRing(0, -d * 0.08, w * (v === 2 ? 0.26 : 0.32), d * 0.24, 9 + v * 2,
                (x, y) => Boolean(a.stone(x, y, clamp(m * 0.021, 1.5, 4), v === 1 ? 7 : 11)),
                { startAngle: v * 0.43, skipAngles: [M.PI / 2], jitter: v === 2 ? 0.37 : 0.16 });
            if (v === 2) a.mound(0, d * 0.25, m * 0.079, false, {}, false);
            return;
        }
        const floating = a.p.protoId === 'garden-floating';
        if (v === 0) {
            a.mainHall(0, -d * 0.22, w * 0.43, d * 0.192);
            a.pool(0, d * 0.082, w * 0.67, d * 0.29, a.look.pool, principal);
            a.bilateral(d * 0.28, w * 0.31, m * 0.05, x => a.pavilion(x, d * 0.28, m * 0.05));
        } else if (v === 1) {
            for (const s of [-1, 1]) a.pool(w * s * 0.263, -d * 0.03, w * 0.346, d * 0.48, s < 0 ? a.look.pool : 'mirror', principal);
            a.gate(0, d * 0.283, w * 0.184, d * 0.068);
            a.mainHall(0, -d * 0.325, w * 0.39, d * 0.14);
        } else {
            a.pool(0, -d * 0.165, w * 0.487, d * 0.336, 'mirror', principal);
            a.enclosure(0, -d * 0.113, w * 0.81, d * 0.63, { doors: ['south', 'east'] });
            for (const side of [-1, 1]) a.hall(side * w * 0.228, d * 0.28, w * 0.24, d * 0.139, 12);
        }
        if (floating) {
            for (const s of [-1, 1]) a.box('terrace', s * w * 0.26, d * 0.37, w * 0.19, d * 0.10,
                { kind: 'walk', steps: 2, h: 3 }, { allowWater: true, role: 'floating-bed' });
        }
    }

    function roundHarbor(a, v) {
        const { w, d, m } = a;
        const lighthouse = v === 1 || (v === 2 && a.rng() > 0.5);
        const r = m * (lighthouse ? 0.30 : v === 0 ? 0.39 : 0.32);
        const x = 0, y = -d * 0.105;
        const entranceAngle = a.plan.waterAngle - a.entry.frame.angle;
        const extent = lighthouse ? M.max(0.99 * r, r * 0.88 + M.max(5.5, r * 0.09) * 1.584) + 0.6 : r * 0.073 + 0.5 + r;
        const centerIsland = v !== 1 && a.p.culture !== 'east';
        const slips = [15, 19, 24][v] + M.floor(a.rng() * 5) + (a.p.protoId === 'harbor-arsenal' ? 3 : 0);
        const basin = a.round('roundHarbor', x, y, r, extent - r, [{
            slips, entranceAngle, centerIsland, lighthouse, register: false
        }], { ...principal, allowWater: true });
        if (basin && v !== 1 && !centerIsland) {
            // The breakwater and its engineered island form one prefab footprint.
            const deck = r * 0.44;
            a.op('terrace', [x - deck / 2, y - deck / 2, deck, deck, { h: 3, kind: 'hi', steps: 2 }],
                { pass: 2, role: 'engineered-island', supportedBy: basin });
            a.op('hall', [x - deck * 0.38, y - deck * 0.31, deck * 0.76, deck * 0.62,
                { style: a.look.roof, h: 13, doubleEave: true }], { role: 'island-harbor-office', supportedBy: basin });
        }
        if (v === 0) {
            a.columns(-w * 0.22, d * 0.335, w * 0.22, d * 0.335, 7, m * 0.011);
        } else if (v === 1) {
            a.hall(0, d * 0.32, w * 0.37, d * 0.115, 12, {}, { isHall: false });
        } else {
            for (const s of [-1, 1]) a.box('bazaarGrid', s * w * 0.276, d * 0.284, w * 0.286, d * 0.164,
                { cols: 3, rows: 2, cellStyle: s > 0 || a.p.culture === 'east' ? 'hall' : 'dome', centerPlaza: false });
        }
    }

    function bazaar(a, v) {
        const { w, d } = a;
        const preferred = a.p.culture === 'mideast' ? 'dome' : 'hall';
        const grid = (x, y, width, depth, cellStyle, centerPlaza) => {
            // Even rows and select odd counts keep occupied cells clear of the prefab's fountain.
            const counts = width > 145 ? [6, 7, 8] : width > 58 ? [4, 6] : [width > 32 ? 4 : 3];
            const cols = counts[M.floor(a.rng() * counts.length)];
            const rows = depth > 120 ? (a.rng() < 0.5 ? 6 : 7) : depth > 48 ? 4 : depth > 24 || centerPlaza ? 3 : 2;
            return a.box('bazaarGrid', x, y, width, depth, { cols, rows, cellStyle, centerPlaza }, principal);
        };
        if (v === 0) {
            grid(0, -d * 0.096, w * 0.75, d * 0.59, preferred, true);
            a.gate(0, d * 0.272, w * 0.20, d * 0.078);
        } else if (v === 1) {
            grid(-w * 0.277, -d * 0.11, w * 0.28, d * 0.68, 'dome', false);
            grid(w * 0.277, -d * 0.11, w * 0.28, d * 0.68, 'hall', false);
            a.pool(0, -d * 0.057, w * 0.21, d * 0.28, 'fountain-plaza');
            a.gate(0, d * 0.26, w * 0.21, d * 0.084);
        } else {
            grid(0, -d * 0.268, w * 0.67, d * 0.29, preferred, false);
            a.enclosure(0, d * 0.105, w * 0.64, d * 0.38, { doors: ['north', 'south'] });
            a.pool(0, d * 0.10, w * 0.31, d * 0.20, a.look.pool, principal);
            a.bilateral(d * 0.255, w * 0.378, a.m * 0.042, x => a.pavilion(x, d * 0.255, a.m * 0.042));
        }
    }

    function arena(a, v) {
        const { w, d, m } = a;
        if (a.p.protoId === 'arena-ballcourt') {
            a.box('terrace', 0, -d * 0.04, w * 0.65, d * 0.32, { kind: 'walk', outline: true, steps: 1, h: 0 }, principal);
            for (const s of [-1, 1]) {
                const y = s * d * 0.28;
                if (v === 0) a.hall(0, y, w * 0.66, d * 0.145, 10);
                else a.columns(-w * 0.29, y, w * 0.29, y, 10, m * 0.019);
            }
            if (v === 2) a.bilateral(-d * 0.075, w * 0.405, m * 0.046, x => a.pavilion(x, -d * 0.075, m * 0.046));
            return;
        }
        const diameter = M.min(w*.87,d*(v===1 ? .675 : .736));
        a.box('amphitheater', 0, -d * (v === 1 ? .112 : .067), diameter, diameter, {
                arcStart: v === 1 ? M.PI : 0, arcEnd: TAU, innerRatio: v === 2 ? 0.61 : 0.54, register: false
            }, principal);
        if (v === 0) {
            a.gate(0, d * 0.397, w * 0.21, d * 0.068);
            for (const s of [-1,1]) a.pavilion(s*w*.328,d*.362,m*.045,annex);
        } else if (v === 1) {
            a.hall(0, d * 0.265, w * 0.41, d * 0.15, 16);
            a.bilateral(d * 0.19, w * 0.343, m * 0.056, x => a.pavilion(x, d * 0.19, m * 0.056));
        } else {
            a.columns(-w * 0.35, d * 0.303, -w * 0.10, d * 0.303, 5, m * 0.012);
            a.columns(w * 0.10, d * 0.303, w * 0.35, d * 0.303, 5, m * 0.012);
            a.gate(0, d * 0.32, w * 0.17, d * 0.088);
        }
    }

    function bridgeBearing(a) {
        let best = Infinity, bearing;
        for (const bridge of a.sk.bridges || []) {
            const pts = bridge.pts;
            if (!pts || pts.length < 4) continue;
            const n = pts.length;
            const x = (pts[0] + pts[n - 2]) / 2, y = (pts[1] + pts[n - 1]) / 2;
            const dist = M.hypot(x - a.p.x, y - a.p.y);
            if (dist < best) {
                best = dist;
                bearing = M.atan2(pts[n - 1] - pts[1], pts[n - 2] - pts[0]) - a.entry.frame.angle;
            }
        }
        if (best < a.m) return bearing;
        for (const river of a.sk.rivers || []) for (let i = 3; i + 2 < river.length; i += 3) {
            const ax = river[i - 3], ay = river[i - 2], dx = river[i] - ax, dy = river[i + 1] - ay;
            const len = M.hypot(dx, dy);
            if (len <= EPS) continue;
            const t = clamp(((a.p.x - ax) * dx + (a.p.y - ay) * dy) / (len * len), 0, 1);
            const distance = M.hypot(a.p.x - ax - dx * t, a.p.y - ay - dy * t);
            if (distance < best && distance <= a.m) {
                best = distance;
                bearing = M.atan2(dy, dx) + M.PI / 2 - a.entry.frame.angle;
            }
        }
        return bearing ?? (a.w >= a.d ? 0 : M.PI / 2);
    }

    function bridge(a, v, covered) {
        // 现成的过河街段已给出两岸桥头。入口坐标系的纵轴就是过河方向。
        if (a.p.mode==='bridge') {
            const deck=M.min(18,a.w*.46), maxApron=M.min(14,a.w*.35,a.d*.19);
            const rule={...principal,turn:{x:0,y:0,angle:-M.PI/2},allowWater:true,joinsStreet:true};
            // 桥头临城门时按两岸分别量净空。保留原有通行桥面，先收翼墙，再调整廊亭位置和长度。
            const reach=sign=>{
                for(let d=a.d/2;d>0;d-=.5){
                    const part=a.segment(0,0,0,sign*d,a.w*.985);
                    if(!a.occ.blocked(part,'building',0,true,rule))return d;
                }
                return 0;
            };
            const left=reach(-1),right=reach(1),length=left+right;
            if(!left || !right || length<12)return;
            const towers=v===0 && length>=100 && a.w>=29;
            const apron=M.max(2,M.min(maxApron-(a.d-length)/2,length*.19));
            const span=length-2*(towers?26:apron+.55);
            const envelope=a.segment(0,-left,0,right,a.w*.985);
            rule.turn.y=(right-left)/2;
            a.group('bridgeSpan',[0,0,span,deck,{towers,covered,apron}],[envelope],rule);
            return;
        }
        const turn = { x: 0, y: 0, angle: bridgeBearing(a) };
        const cs = M.abs(M.cos(turn.angle)), sn = M.abs(M.sin(turn.angle));
        const deck = clamp(a.m * (v === 2 ? 0.32 : 0.25), 8, 29);
        const dep = M.max(deck * 1.15 / 2, deck / 2 + 7.6);
        const fitW = cs > EPS ? (a.w * 0.48 - sn * dep) / cs : Infinity;
        const maxY = M.min(a.d * 0.48, a.approachStart ?? Infinity);
        const fitD = sn > EPS ? (maxY - cs * dep) / sn : Infinity;
        const room = M.min(fitW, fitD, a.p.isWild ? a.p.compoundR * 0.82 : Infinity);
        const towers = v === 0 && room > 42;
        const rails = towers ? 25.8 : 14.8;
        const half = room - rails - 0.9;
        if (half < 6) return;
        const xEnd = M.cos(turn.angle) * half, yEnd = M.sin(turn.angle) * half;
        const shape = a.segment(-xEnd, -yEnd, xEnd, yEnd, dep * 2, rails);
        a.group('bridgeSpan', [0, 0, half * 2, deck, { towers, covered }], [shape],
            { ...principal, turn, allowWater: true, joinsStreet: true });
        if (v !== 0) {
            const offset = dep + a.m * 0.115;
            if (v === 1) a.gate(-M.sin(turn.angle) * offset, M.cos(turn.angle) * offset, a.m * 0.20, a.m * 0.084);
            else a.pavilion(-M.sin(turn.angle) * offset, M.cos(turn.angle) * offset, a.m * 0.071);
        }
    }

    // 城墙预留的关口只建两翼。既有进城道路和城门中心均原样保留。
    function cliffGate(a, v) {
        const { w, d, m }=a;
        a.gate(0,0,m*.32,m*.105,{...principal,layer:'road',offsets:[[0,0],[0,-d*.184],[0,d*.184]]});
        for (const s of [-1,1]) {
            const x=s*w*.293;
            // 侧院的门朝向主街，过道只铺到实际落地的院心。
            const wall=a.enclosure(x,0,w*.332,d*.818,
                {style:'wall',crenels:true,doorRatio:.28,doors:[s<0?'east':'west']},annex);
            if (wall) a.box('streetMouth',x*.5,0,M.abs(x),m*.093,[true],
                {role:'side-lane',layer:'road',zone:'landscape',pad:0});
            // 原城墙穿过侧院时，墙内外分设两座小台院，不用大院覆盖旧墙。
            else for (const t of [-1,1]) {
                if (a.box('terrace',x,t*d*.267,w*.318,d*.322,{steps:2,kind:'stone',h:1},
                    {...annex,layer:'foundation',pass:0,role:'split-court'}))
                    a.box('streetMouth',x*.5,t*d*.132,M.abs(x),m*.064,[true],
                        {role:'side-lane',layer:'road',zone:'landscape',pad:0});
            }
            const z=d*(wall ? .183 : .284);
            if (v===0) a.tower(x,-z,m*.063,{tiers:3,oct:true},principal);
            else a.hall(x,-z,w*.208,d*.138,15,principal,{doubleEave:true});
            if (v===2) a.dome(x,z,m*.081,annex);
            else a.box('bastion',x,z,m*.198,m*.16,{register:false},annex);
            for (const t of [-1,1]) {
                const end=t*d*(wall ? .316 : .407);
                a.columns(x-s*w*.082,end,x+s*w*.082,end,4,m*.015,annex);
                a.stone(s*w*.077,t*d*.304,m*.024,6,annex);
            }
        }
    }

    // 海堡以灯塔和双仓为中心，山堡为逐级抬升的前坪、门廊和高堂。
    function fortCourt(a, v, maritime) {
        const { w, d, m }=a;
        const door=d*.363;
        const wall=a.enclosure(0,-d*.033,w*.842,d*.792,
            {style:'wall',crenels:true,doorRatio:.305,fillCourt:false});
        const floor=(x,y,b,h,steps)=>{
            if (!wall) return;
            a.op('terrace',[(x-b/2)*w,(y-h/2)*d,b*w,h*d,{kind:'hi',steps,h:steps*1.35}],
                {pass:0,role:'raised-court',supportedBy:wall});
        };
        if (maritime) {
            floor(0,-.153,.38,.35,2);
            a.tower(0,-d*.158,m*.106,{tiers:4,oct:true,beacon:true,h:a.height},principal);
            for(const s of [-1,1]) {
                a.hall(s*w*.284,-d*.054,w*.105,d*.245,11,annex,{isHall:false});
                if(v===1) a.dome(s*w*.282,-d*.26,m*.054,annex);
                else a.tower(s*w*.283,-d*.265,m*.048,{tiers:2,h:14},annex);
            }
            if(v===2) a.pool(0,d*.114,w*.203,d*.094,'mirror',annex);
            else a.columns(-w*.136,d*.081,w*.136,d*.081,6,m*.012);
        } else {
            floor(0,-.181,.688,.338,3);
            floor(0,-.186,.404,.262,2);
            if (v===1) a.tower(0,-d*.184,m*.105,{oct:true,tiers:4},principal);
            else a.mainHall(0,-d*.185,w*.337,d*.168,{ceremonial:true});
            for(const s of [-1,1]) {
                if(v===2) a.box('bastion',s*w*.287,-d*.218,m*.141,m*.153,{register:false});
                else a.tower(s*w*.279,-d*.219,m*.046,{tiers:3,h:17});
                a.hall(s*w*.294,d*.043,w*.108,d*.205,12,annex,{isHall:false});
                a.columns(s*w*.191,d*.006,s*w*.191,d*.141,4,m*.012);
            }
            a.box('stair',0,-d*.016,w*.147,d*.113,[false],{role:'court-stair'});
        }
        const approach=a.plan.entrance.approachId;
        if (approach) {
            const start=maritime ? d*.205 : d*.052;
            a.box('streetMouth',0,(start+d*.476)/2,m*.073,d*.476-start,[false],
                {layer:'road',zone:'landscape',role:'court-axis',pad:0});
        }
        a.gate(0,door,w*.166,d*.078,{layer:approach?'road':'building',role:'court-gate',pad:0});
        for (const s of [-1,1]) {
            const y=d*.237;
            if(v===0) a.box('bastion',s*w*.246,y,m*.168,m*.123,{register:false});
            if(v===1) a.pavilion(s*w*.235,y,m*.047,{},15);
            if(v===2) a.hall(s*w*.232,y,w*.185,d*.086,10);
        }
    }

    // 同心星院共用完整验地过的圆形基座。塔亭沿截角环列，内圈留出通向正门的轴线。
    function starCourt(a, v) {
        const y=-a.d*.016, n=[5,6,8][v];
        const space=(a.approachStart ?? a.d*.5)-y;
        const r=M.min(a.m*.389,(space-1.6)/1.155);
        if(r<5) return;
        const id=a.round('starBastionRing',0,y,r,r*.155+.65,[{
            points:n,moat:v!==1,approach:!!a.plan.entrance.approachId
        }],principal);
        if(!id) return;
        const emit=(type,...args)=>a.op(type,args,{supportedBy:id,role:'inner-court'});
        const hall=(x,z,b,h,main=false)=>emit('hall',(x-b/2)*r,y+(z-h/2)*r,b*r,h*r,
            {style:a.look.roof,h:main?15:8,isHall:main,doubleEave:main&&a.p.culture==='east'});
        if(v===0) emit('tower',0,y-r*.091,r*.134,{tiers:4,h:a.height,oct:true});
        else if(v===1) hall(0,-.092,.456,.204,true);
        else emit('dome',0,y-r*.093,r*.136,{ribs:12,drum:true,h:18});
        if (r<15) return;
        hall(0,-.381,.36,.133);
        for(const s of [-1,1]) {
            hall(s*.353,-.041,.13,.368);
            emit('pavilion',s*.209*r,y+r*.328,r*.049,{style:a.look.tower,h:9});
        }
        emit('archGate',0,y+r*.671,r*.26,r*.10,{style:a.look.gate,register:false});
        for(let i=0;i<n;i++) {
            const t=M.PI/2+TAU*(i+.5)/n;
            const x=r*.787*M.cos(t), z=y+r*.787*M.sin(t);
            if (v===1 && i%2) emit('dome',x,z,r*.064,{h:10,ribs:8});
            else emit('tower',x,z,r*.052,{h:13,oct:true,tiers:2});
        }
    }

    function fortBridge(a, v) {
        const { w, d, m } = a;
        const kind = a.p.opt.kind;
        if (kind === 'grand-bridge' || kind === 'covered-bridge') {
            bridge(a, v, kind === 'covered-bridge');
            return;
        }
        if(kind==='cliff-fort' && a.p.mode==='gate') return cliffGate(a,v);
        if(kind==='sea-fort') return fortCourt(a,v,true);
        if(kind==='cliff-fort' && !a.has('tr-star')) return fortCourt(a,v,false);
        if(kind!=='grand-gate' && (kind==='star-fort' || a.has('tr-star') || v===2)) return starCourt(a,v);
        if (kind === 'grand-gate') {
            // 城墙预留通道的中心、外法线和道路入口控制整座门楼。
            const front = clamp(a.entry.target[0], -w*.30, w*.30);
            if (a.p.mode==='gate') {
                a.op('grandGate',[w,d,front,v],{...principal,joinsStreet:true});
            } else {
                for (const scale of [.95,.82,.68,.56]) {
                    const bw=w*scale, bd=d*scale;
                    const shape=a.kit.makeOBB(-bw/2,-bd*.38,bw,bd*.74);
                    if (a.group('grandGate',[bw,bd,front,v],[shape],{...principal,joinsStreet:true,pad:0})) break;
                }
            }
            return;
        } else {
            a.enclosure(0, -d * 0.095, w * 0.66, d * 0.59, { style: 'wall', crenels: true }, principal);
            a.mainHall(0, -d * 0.143, w * 0.34, d * 0.23);
        }
        if (v === 0) {
            for (const s of [-1, 1]) a.box('bastion', w * s * 0.337, d * 0.303, w * 0.13, d * 0.099, { register: false });
        } else if (v === 1) {
            a.wall(-w * 0.336, d * 0.28, -w * 0.10, d * 0.28, clamp(m * 0.029, 2, 4), { crenels: true });
            a.wall(w * 0.10, d * 0.28, w * 0.336, d * 0.28, clamp(m * 0.029, 2, 4), { crenels: true });
            a.gate(0, d * 0.278, w * 0.174, d * 0.094);
        } else {
            a.bilateral(d * 0.268, w * 0.30, m * 0.045, x => a.pavilion(x, d * 0.268, m * 0.045));
        }
    }

    function terraceGarden(a, v) {
        const { w, d, m } = a;
        const tiers = a.has('tr-nine-tier') ? 9 : a.has('tr-seven-tier') ? 7 : 3 + (v % 2);
        const stack = (x, y, width, depth, hasPool) => {
            if (M.min(width, depth) < 36) {
                return a.pyramid(x, y, M.min(width, depth) * 0.94,
                    { kind: 'stepped', tiers, stairSides: ['south'], topShrine: true }, principal);
            }
            return a.box('terraceStack', x, y, width, depth, [tiers, { hasPool, stairDir: M.PI / 2 }], principal);
        };
        if (v === 0) {
            stack(0, -d * 0.148, w * 0.67, d * 0.57, true);
            a.gate(0, d * 0.283, w * 0.22, d * 0.085);
        } else if (v === 1) {
            stack(-w * 0.222, -d * 0.123, w * 0.394, d * 0.59, true);
            stack(w * 0.233, d * 0.033, w * 0.34, d * 0.46, false);
            a.pool(0, d * 0.33, w * 0.34, d * 0.14, 'mirror');
        } else {
            stack(0, -d * 0.208, w * 0.56, d * 0.49, false);
            a.pool(0, d * 0.162, w * 0.575, d * 0.225);
            a.bilateral(-d * 0.086, w * 0.359, m * 0.041, x => a.pavilion(x, -d * 0.086, m * 0.041));
        }
    }

    const BLUEPRINTS = {
        'bp-palace-axial': [palace, 'three-courts', 'nested-courts', 'raised-garden', 'inner-and-outer-halls'],
        'bp-colonnade-hall': [colonnadedHall, 'peristyle', 'domed-cloister', 'collegiate-forum'],
        'bp-grand-dome': [domedComplex, 'single-domed-court', 'satellite-cupolas', 'cross-wing-court'],
        'bp-stepped-temple': [steppedTemple, 'axial-flight', 'twin-shrines', 'cross-stairs'],
        'bp-tall-tower': [tallTower, 'columned-base', 'sister-towers', 'walled-tower-court'],
        'bp-pyramid-tomb': [pyramidTomb, 'burial-ring', 'paired-burials', 'ritual-forecourt'],
        'bp-circular-altar': [circularAltar, 'concentric', 'altar-and-hall', 'paired-circles'],
        'bp-monument-plaza': [monument, 'columned-plaza', 'paired-sentinels', 'stone-procession'],
        'bp-cliff-sanctuary': [cliffSanctuary, 'stair-forecourt', 'twin-chapels', 'terraced-pilgrimage'],
        'bp-water-garden': [waterGarden, 'water-axis', 'canal-wings', 'island-court'],
        'bp-round-harbor': [roundHarbor, 'island-office', 'beacon-moles', 'arsenal-docks'],
        'bp-bazaar-complex': [bazaar, 'market-grid', 'split-trading-halls', 'caravan-court'],
        'bp-oval-arena': [arena, 'round-precinct', 'theater-and-temple', 'processional-arena'],
        'bp-fort-bridge': [fortBridge, 'towers', 'curtains', 'outer-works'],
        'bp-terrace-garden': [terraceGarden, 'axial-terraces', 'paired-slopes', 'upper-garden']
    };


    function approach(a) {
        const { p, w, d, m, entry } = a;
        const width = clamp(m * 0.12, 4, 17);
        if (!p.isWild) {
            const x = clamp(entry.target[0], -w / 2 + width / 2, w / 2 - width / 2);
            const depth = clamp(d * 0.103, 2.6, 14);
            const id = a.box('streetMouth', x, d / 2 - depth / 2, width, depth, [false],
                { edge: true, layer: 'road', zone: 'landscape', role: 'street-connection', pad: 0 });
            if (id) a.approachStart = d / 2 - depth;
            a.plan.entrance.approachId = id || null;
            return;
        }
        if (!['processional', 'trail'].includes(p.roadPolicy)) return;
        const [ex, ey] = entry.target;
        const sy = d * 0.351;
        const len = M.hypot(ex, ey - sy);
        if (len < 6 || ey < sy) return;
        const trail = p.roadPolicy === 'trail';
        const style = trail ? 'trail' : len >= 28 && (p.culture === 'west' || a.has('tr-thousand-col')) ? 'colonnaded'
            : len >= 20 ? 'processional' : 'causeway';
        const roadWidth = trail ? width * 0.77 : width;
        // Include the meander and flared entrance, or the complete paired rows of
        // pillars and standing stones, in the approach reservation.
        const clearWidth = trail ? M.min(28, len * 0.16) + roadWidth * 1.45 + 3 : roadWidth * 1.62 + 4.8;
        const shapes = [a.segment(0, sy, ex, ey, clearWidth, trail ? 3.8 : 0.35)];
        if (trail) shapes.push(a.kit.makeCircle(ex, ey, M.max(4.5, roadWidth * 0.55) * 1.18 + 0.5));
        const id = a.group('sacredRoadNet', [0, sy, ex, ey, { width: roadWidth, style, flareEnd: trail, register: false }],
            shapes, { layer: 'road', zone: 'landscape', role: 'site-approach', outsideRoad: true, pad: 0 });
        if (id) a.approachStart = sy - clearWidth * M.abs(ex) / (2 * len) - (trail ? 3.8 : 0.35);
        a.plan.entrance.approachId = id || null;
    }

    // Town buildings, paths and working berths enter the same spatial registry
    // as the earlier palace courts. No square reservation for a whole icon.
    function buildDistrict(a) {
        const {plan,p,entry}=a;
        const quay=Boolean(G.DataWonders.PRECINCT_BY_ID[p.protoId].waterfront);
        plan.quay = quay;
        const align=quay ? p.angle-entry.frame.angle : 0;
        const w=quay ? p.bw : a.w, d=quay ? p.bd : a.d;
        const height=M.min(a.height,M.max(18,.69*M.min(w,d)));
        const admit=lot=>{
            const berth=lot.kind==='tideStair';
            lot.quay=quay && (p.protoId!=='magic-flightlocks' || lot.kind==='lock');
            lot.zone=a.sk.landscape?.zone;
            const [x,y]=rotate(lot.x,lot.y,align);
            const turn={x,y,angle:align+lot.angle};
            if(lot.role==='foundation') {
                a.op('districtBuilding',[0,0,lot.w,lot.d,lot],{turn,zone:'landscape',pass:0,role:lot.role});
                return true;
            }
            if(lot.role==='walk') {
                // The pavement lies flush under entrances, on the city texture.
                a.op('streetMouth',[-lot.w/2,-lot.d/2,lot.w,lot.d,false],{turn,zone:'landscape',pass:1,role:'district-walk'});
                return true;
            }
            a.kit.pushFrame(x,y,turn.angle);
            const shape=a.kit.makeOBB(-lot.w/2,-lot.d/2,lot.w,lot.d);
            a.kit.popFrame();
            return !!a.group('districtBuilding',[0,0,lot.w,lot.d,lot],[shape],{
                role:lot.role,turn,pad:0.08,carved:quay||berth,allowWater:quay||berth,joinsStreet:quay
            });
        };
        LandmarkDistricts.plan(p.protoId,plan.formSeed,w,d,height,G.DataWonders.PRECINCT_BY_ID[p.protoId].tradition || p.culture,admit);
        if (p.protoId==='harbor-salt' && p.precinct?.intake?.length) {
            // The intake runs under existing roads. Only its open reaches
            // appear above ground, using the same channel as the salt pans.
            const {width,length}=p.precinct.intake, n=M.ceil(length), step=length/n;
            let start=0;
            for(let i=0;i<=n;i++) {
                if(i<n) {
                    const shape=a.kit.makeOBB(-width/2,-d/2-(i+1)*step,width,step);
                    if(!a.site.touchesBlock(shape) && !a.site.obstacles.conflicts(shape,'prop',0,true))continue;
                }
                if(i>start)admit({kind:'saltpan',x:0,y:-d/2-(start+i)*step/2,w:width,d:(i-start)*step,
                    h:0,angle:0,variant:5,role:'foundation',form:plan.formSeed,culture:p.culture});
                start=i+1;
            }
        }
        plan.arrangement=p.protoId;
    }

    function outerCompound(a) {
        const { p, m, plan } = a;
        if (!p.isWild || p.protoId === 'monu-geoglyph') return;
        const radius = p.compoundR;
        const cliff = p.bp === 'bp-cliff-sanctuary' || p.opt.kind === 'cliff-fort' || a.has('tr-cliff');
        const sign = a.rng() < 0.5 ? -1 : 1;
        const road = p.roadPolicy === 'processional' || p.roadPolicy === 'trail';
        if (road) {
            const desired = 1 + M.floor(a.rng() * 4);
            const features = [
                (x, y) => a.safeCourtyard(x, y, clamp(radius * 0.19, 34, 66), clamp(radius * 0.155, 29, 53), x < 0 ? 'east' : 'west'),
                (x, y) => a.pavilion(x, y, clamp(m * 0.055, 6, 12), { ...annex, spiral: true, scales: [1, 0.88], role: 'pilgrims-pavilion' }),
                (x, y) => a.pool(x, y, clamp(radius * 0.19, 27, 56), clamp(radius * 0.13, 20, 38), a.look.pool,
                    { ...annex, spiral: true, scales: [1, 0.88], role: 'fountain-court' }),
                (x, y) => a.gate(x, y, clamp(radius * 0.11, 18, 30), clamp(radius * 0.043, 8, 13),
                    { ...annex, spiral: true, role: 'ceremonial-gate' })
            ];
            const turn = M.floor(a.rng() * features.length);
            let built = 0;
            for (const y of cliff ? [0.25, 0.48, 0.61] : [0.18, 0.42, -0.35]) {
                for (const side of [sign, -sign]) {
                    if (built >= desired) break;
                    const x = side * radius * (0.53 + a.rng() * 0.10);
                    const cy = (y + (a.rng() - 0.5) * 0.072) * radius;
                    const start = (turn + built) % features.length;
                    for (let i = 0; i < features.length; i++) {
                        if (features[(start + i) % features.length](x, cy)) { built++; break; }
                    }
                }
            }
        }

        if (p.roadPolicy === 'water') return;
        const arid = ['desert', 'ice', 'tundra'].includes(a.sk.landscape?.zone);
        const trees = (arid || p.roadPolicy === 'none' ? 6 : 14) + M.floor(a.rng() * (arid ? 3 : 8));
        const bands = cliff ? [0.70, 0.87] : [0.75, 0.91];
        const skip = road ? [M.atan2(a.entry.target[1], a.entry.target[0])] : [];
        for (const [i, band] of bands.entries()) {
            a.kit.placeRing(0, 0, radius * band, radius * band, M.ceil(trees / 2), (x, y) => {
                if (cliff && y < -a.d * 0.12) return false;
                return Boolean(a.tree(x, y, 3 + a.rng() * 3.8, 'landscape'));
            }, { startAngle: i * TAU / trees, skipAngles: skip, skipArc: 0.25, jitter: 0.36 });
        }
        if (!plan.ops.some(op => op.zone === 'landscape') && !arid) a.tree(radius * 0.76, radius * 0.39, 4, 'landscape');
    }

    function firstSite(a, draw) {
        const { w, d } = a;
        for (const fy of [0.26, -0.04, -0.31, -0.23, 0.05, -0.38, 0.30, 0.40, -0.445]) {
            for (const fx of [-0.30, 0.30, 0, -0.355, 0.355, -0.233, 0.233, -0.42, 0.42]) {
                const result = draw(fx * w, fy * d);
                if (result) return result;
            }
        }
        return false;
    }

    function pairTowers(a, tall = false) {
        for (const [row, offset] of [[-0.27, 0.32], [-0.22, 0.34], [0.105, 0.30], [0.27, 0.24], [-0.08, 0.335]]) {
            const r = clamp(a.m * 0.028, 3.4, 7.5);
            const y = row * a.d;
            const outcome = a.bilateral(y, a.w * offset, r, x =>
                a.pavilion(x, y, r, {}, tall ? a.height * 1.12 : undefined));
            if (outcome.left && outcome.right) return;
        }
    }

    function traitPool(a, style) {
        const minimum = style === 'chahar-bagh' ? 17 : 11;
        return firstSite(a, (x, y) => a.pool(x, y, clamp(a.w * 0.131, minimum, 28), clamp(a.d * 0.118, minimum, 25), style));
    }

    function traitColumns(a, count) {
        return firstSite(a, (x, y) => a.columns(x - a.w * 0.071, y, x + a.w * 0.071, y, count, clamp(a.m * 0.0058, 0.72, 1.45)));
    }

    function standingStones(a, count, height, r = 2.2) {
        let first = false;
        for (const sign of [-1, 1]) for (let k = 0; k < count; k++) {
            const x = sign * a.w * (0.34 + (k % 2) * 0.054);
            const y = a.d * (-0.34 + k * 0.70 / count);
            const id = a.stone(x, y, r, height);
            first ||= id;
        }
        return first;
    }

    function traitDefense(a) {
        firstSite(a, (x, y) => {
            const r = clamp(a.m * 0.052, 6, 13);
            return a.round('starBastionRing', x, y, r, r * 0.15 + 0.5,
                [{ points: 5, moat: false, keep: 'hall', register: false }]);
        });
        if (!a.plan.ops.some(op => op.type === 'courtyardEnclosure' && op.args[4]?.crenels)) {
            firstSite(a, (x, y) => a.wall(x - a.w * 0.074, y, x + a.w * 0.074, y, clamp(a.m * 0.016, 2, 4), { crenels: true }));
        }
        firstSite(a, (x, y) => a.box('bastion', x, y, a.w * 0.082, a.d * 0.065, { register: false }));
        return a.plan.ops.filter(op => op.type === 'courtyardEnclosure' && op.args[4]?.crenels).map(op => op.id);
    }

    function tierShrine(a, tiers) {
        return firstSite(a, (x, y) => a.pyramid(x, y, a.m * 0.115, { kind: 'stepped', tiers, topShrine: true, stairSides: ['south'] }));
    }

    function lightTower(a) {
        return firstSite(a, (x, y) => a.tower(x, y, clamp(a.m * 0.033, 4, 8), { tiers: 3, h: a.height * 0.65, beacon: true }));
    }

    const TRAITS = {
        'tr-ember': ['永燃灯塔', a => {
            lightTower(a);
            a.op('aura',[a.w*.44,a.d*.42,'244,137,61'],{pass:0});
        }],
        'tr-crystal': ['晶柱阵', a => {
            standingStones(a, 6, 16, 2);
            a.op('aura',[a.w*.45,a.d*.45,'96,224,243'],{pass:0});
        }],
        'tr-runes': ['测风盘', a => {
            if (a.p.protoId==='magic-gate') return coreIds(a,'windDial');
            if (a.p.protoId==='magic-spire') {
                const top=a.plan.ops.find(o=>o.role==='principal' && o.type==='tower');
                if (top) {
                    const [x,y,r]=top.args;
                    return a.op('windDial',[x,y,r*.62,'#60d1d7'],{pass:3,supportedBy:top.id});
                }
            }
            firstSite(a,(x,y)=>a.round('windDial',x,y,a.m*.061,1.4,['#60d1d7'],{pass:3}));
        }],
        'tr-mend': ['回流池', a => traitPool(a,'golden-stream')],
        'tr-hour': ['停晷石环', a => firstSite(a,(x,y)=>a.circle(x,y,a.m*.09,'observatory',{}, {scales:[1,.82,.60]}))],
        'tr-fold': ['重叠拱廊', a => {
            for (let i=0;i<3;i++) firstSite(a,(x,y)=>a.gate(x,y,a.w*(.10+i*.012),a.d*.044));
        }],
        'tr-guardian': ['双塔守门', a => {
            const r=clamp(a.m*.036,1.6,7.5);
            for (const [offset,row] of [[.19,.383],[.14,.422],[.37,.396],[.416,.132],[.395,-.38],[.31,.28],[.327,-.032]]) {
                const y=a.d*row;
                const pair=a.kit.placeBilateral(0,y,a.w*offset,
                    x=>a.tower(x,y,r,{tiers:3,h:a.height*.8}),
                    {requireBoth:true,checkRadius:r*1.59+.3,pad:.8});
                if (pair.left && pair.right) return;
            }
        }],
        'tr-tallest': ['tall pavilion pair', a => pairTowers(a, true)],
        'tr-largest': ['expanded principal hall and ceremonial dais', a => {
            firstSite(a, (x, y) => a.box('terrace', x, y, a.w * 0.13, a.d * 0.128, { steps: 3, h: 8 }));
            return a.plan.ops.filter(op => op.type === 'hall' && op.role === 'principal').map(op => op.id);
        }],
        'tr-longest': ['elongated colonnade', a => traitColumns(a, 16)],
        'tr-deepest': ['deep rock-cut frontage', a => a.p.bp === 'bp-cliff-sanctuary' ? coreIds(a, 'cliffFacade') :
            firstSite(a, (x, y) => a.box('cliffFacade', x, y, a.w * 0.158, a.d * 0.14, { kind: 'rockcut-temple', count: 5 }))],
        'tr-colossal': ['colossal stele', a => firstSite(a, (x, y) => a.stone(x, y, clamp(a.m * 0.045, 4, 12), a.height * 1.25, {}, 'beacon'))],
        'tr-nested': ['second enclosure', a => {
            const court = (x,y) => a.enclosure(x,y,M.max(20,a.w*.132),M.max(20,a.d*.16),
                { style:'cloister',doors:['south','north'] });
            if (!court(-a.w*.352,-a.d*.156)) firstSite(a,court);
        }],
        'tr-water': ['cultural water garden', a => traitPool(a, a.look.pool)],
        'tr-island': ['walled island pool', a => traitPool(a, 'chahar-bagh')],
        'tr-cliff': ['carved frontage', a => firstSite(a, (x, y) => a.box('cliffFacade', x, y, a.w * 0.16, a.d * 0.125, { kind: 'rockcut-temple', count: 4 }))],
        'tr-peak': ['ridge shrine', a => tierShrine(a, 4)],
        'tr-underground': ['cut-stone hypogeum entrance', a => firstSite(a, (x, y) =>
            a.box('cliffFacade', x, y, a.w * 0.13, a.d * 0.105, { kind: 'grotto-row', count: 3 }))],
        'tr-sea': ['coastal beacon', lightTower],
        'tr-crossroad': ['paired approach arches', a => {
            for (let n = 0; n < 2; n++) if (!firstSite(a, (x, y) => a.gate(x, y, a.w * 0.108, a.d * 0.065))) break;
        }],
        'tr-gold': ['gold palette'], 'tr-marble': ['marble palette'], 'tr-glaze': ['glaze palette'],
        'tr-bronze': ['bronze palette'], 'tr-monolith': ['stone palette and standing slab', a => standingStones(a, 2, a.height * 0.74, 3.1)],
        'tr-megalith': ['stone palette and megalith ring', a => firstSite(a, (x, y) => a.circle(x, y, a.m * 0.063, 'henge', { stones: 6 }))],
        'tr-redstone': ['red sandstone palette'], 'tr-mudbrick': ['mudbrick palette'], 'tr-ice': ['ice palette'],
        'tr-thousand-col': ['dense column rows', a => { traitColumns(a, 20); traitColumns(a, 20); }],
        'tr-hundred-gate': ['gate procession', a => {
            for (let n = 0; n < 4; n++) if (!firstSite(a, (x, y) => a.gate(x, y, a.w * 0.08, a.d * 0.045))) break;
        }],
        'tr-nine-tier': ['nine-tier stair shrine', a => tierShrine(a, 9)],
        'tr-seven-tier': ['seven-tier stair shrine', a => tierShrine(a, 7)],
        'tr-hundred-cave': ['dense rock-cut niches', a => a.p.bp === 'bp-cliff-sanctuary' && a.p.protoId === 'sanc-grotto' ?
            coreIds(a, 'cliffFacade') : firstSite(a, (x, y) =>
                a.box('cliffFacade', x, y, a.w * 0.215, a.d * 0.10, { kind: 'grotto-row', count: 8 }))],
        'tr-twin': ['twin pavilions', a => pairTowers(a)],
        'tr-myriad': ['paired rows of standing figures', a => standingStones(a, 6, 11)],
        'tr-circular': ['circular altar', a => firstSite(a, (x, y) => a.circle(x, y, a.m * 0.068, 'observatory'))],
        'tr-stepped': ['stepped shrine', a => tierShrine(a, 5)],
        'tr-hanging': ['planted terraces', a => {
            const stack = firstSite(a, (x, y) =>
                a.box('terraceStack', x, y, a.w * 0.16, a.d * 0.142, [3, { hasPool: false, stairDir: M.PI / 2 }]));
            if (!stack && tierShrine(a, 3)) firstSite(a, (x, y) => a.tree(x, y, 3.7, 'core'));
        }],
        'tr-symmetric': ['paired pavilions and a central stair', a => {
            pairTowers(a);
            firstSite(a, (x, y) => a.box('stair', x, y, a.w * 0.088, a.d * 0.07, [false]));
        }],
        'tr-spiral': ['ascending spiral terraces', a => {
            spiralStones(a, a.m * 0.34, -a.d * 0.02);
            firstSite(a, (x, y) => a.circle(x, y, a.m * 0.064, 'observatory', { stones: 12 }));
        }],
        'tr-mirror': ['reflecting basin', a => {
            const basin = a.plan.ops.find(op => op.role === 'ceremonial-basin' && op.args[4]?.style === 'mirror');
            if (basin) return [basin.id];
            traitPool(a, 'mirror');
        }],
        'tr-star': ['crenels, bastion and star fort', traitDefense],
        'tr-mechanism': ['mechanism fountain', a => traitPool(a, 'fountain-plaza')],
        'tr-echo': ['acoustic half-theatre', a => firstSite(a, (x, y) =>
            a.box('amphitheater', x, y, a.w * 0.13, a.d * 0.104, { arcStart: M.PI, arcEnd: TAU, innerRatio: 0.57 }))],
        'tr-solstice': ['solstice axis', a => firstSite(a, (x, y) =>
            a.circle(x, y, a.m * 0.084, 'henge', { stones: 9, solsticeAngle: -M.PI / 4 - a.entry.frame.angle }))],
        'tr-eternal-fire': ['fire beacon', lightTower],
        'tr-hydro-lift': ['lift-water sluices', a => traitPool(a, 'golden-stream')],
        'tr-acoustics': ['ceremonial bell pavilion', a => firstSite(a, (x, y) => a.pavilion(x, y, a.m * 0.044, {}, 35))],
        'tr-floating': ['raised translucent platform', a => a.op('aura', [a.w * 0.41, a.d * 0.38, '121,171,212'], { pass: 0 })],
        'tr-immortal': ['preserved white cupola', a => firstSite(a, (x, y) =>
            a.dome(x, y, a.m * 0.061, {}, { ribs: 18, hi: '#fff6de', col: '#eae5d8', dark: '#a4967e' }))],
        'tr-singing': ['wind-cut stone ranks', a => standingStones(a, 5, 15, 1.9)],
        'tr-shifting': ['alternating passage arches', a => {
            for (let n = 0; n < 3; n++) if (!firstSite(a, (x, y) => a.gate(x, y, a.w * (0.092 + n * 0.017), a.d * 0.048))) break;
        }],
        'tr-luminous': ['luminous beacon and halo', a => {
            lightTower(a);
            a.op('aura', [a.w * 0.31, a.d * 0.29, '234,208,113'], { pass: 0 });
        }]
    };

    function coreIds(a, type) {
        return a.plan.ops.filter(op => op.zone === 'core' && (!type || op.type === type)).map(op => op.id);
    }

    function addTraits(a) {
        if (a.plan.traitEffects.length) return;
        const materialTraits = a.p.traits.filter(id => G.DataWonders.TRAIT_BY_ID[id].mat);
        // Find the space for symmetric pairs before fitting single objects into either half.
        const pairs = a.p.traits.filter(id => ['tr-twin', 'tr-tallest', 'tr-symmetric', 'tr-guardian'].includes(id));
        for (const id of [...pairs, ...a.p.traits.filter(id => !pairs.includes(id))]) {
            const [effect, build] = TRAITS[id];
            const from = a.plan.ops.length;
            let linked = [];
            if (a.p.opt.kind==='grand-gate' || a.p.protoId==='monu-geoglyph') {
                a.plan.traitEffects.push({ id, effect, opIds: coreIds(a) });
                continue;
            }
            if (a.basinTrait?.id === id) {
                linked.push(a.basinTrait.basin);
            } else if (ANCIENT.has(a.p.protoId) && a.p.isWild && build && !['tr-floating', 'tr-monolith', 'tr-megalith'].includes(id)) {
                firstSite(a, (x, y) => a.stone(x, y, a.m * 0.017 + 1.5, a.height * 0.36));
                if (id === 'tr-luminous') a.op('aura', [a.w * 0.31, a.d * 0.29, '234,208,113'], { pass: 0 });
            } else if (build) {
                const existing = build(a);
                if (Array.isArray(existing)) linked = existing;
            }
            if (id === materialTraits[0]) {
                linked = [...new Set([...linked, ...coreIds(a)])];
            } else if (materialTraits.includes(id) && !(ANCIENT.has(a.p.protoId) && a.p.isWild)) {
                const palette = PK.getPal(a.p.culture, G.DataWonders.TRAIT_BY_ID[id].mat, a.p.state);
                firstSite(a, (x, y) => a.dome(x, y, a.m * 0.052, {}, { hi: palette.hallHi, col: palette.hall, dark: palette.hallDark }));
            }
            const opIds = [...new Set([...linked, ...a.plan.ops.slice(from).map(op => op.id)])];
            a.plan.traitEffects.push({ id, effect, opIds });
        }
    }


    function cityLandmark(a, variant) {
        const { w, d, m } = a;
        const kind = a.p.protoId;
        const x = (variant - 1) * w * 0.116;
        if (kind === 'city-under') {
            a.box('cliffFacade', x, -d * 0.13, w * 0.32, d * 0.13, { kind: 'rockcut-temple', count: 4 }, principal);
        } else if (kind === 'city-temples' || kind === 'city-mudtower') {
            a.tower(x, -d * 0.12, m * 0.102, { tiers: kind === 'city-temples' ? 4 : 3 }, principal);
            a.bilateral(d * 0.124, w * 0.25, m * 0.051, px => a.pavilion(px, d * 0.124, m * 0.051));
        } else if (kind === 'city-cliff' || kind === 'city-peak') {
            a.pyramid(x, -d * 0.12, m * 0.37, { kind: 'stepped', tiers: 3, stairSides: ['south'] }, principal);
        } else if (kind === 'city-round' || kind === 'city-floating') {
            a.dome(x, -d * 0.13, m * 0.14, principal);
            a.circle(x, d * 0.219, m * 0.076, 'altar');
        } else if (['city-canal', 'city-lake', 'city-reef'].includes(kind)) {
            a.mainHall(x, -d * 0.18, w * 0.35, d * 0.16, { isHall: false });
            a.pool(0, d * 0.08, w * 0.36, d * 0.195, a.look.pool);
        } else {
            a.mainHall(x, -d * 0.15, w * 0.38, d * 0.17);
            a.enclosure(0, -d * 0.044, w * 0.62, d * 0.45);
        }
    }

    function reserveSmallCore(a) {
        if (a.plan.ops.some(op => op.zone === 'core' && op.role === 'principal')) return;
        const { m, p } = a;
        if (ANCIENT.has(p.protoId)) {
            if (!a.plan.ops.some(op => op.zone === 'core')) {
                firstSite(a, (x, y) => a.stone(x, y, clamp(m * 0.071, 1.5, 5), a.height, principal));
            }
            return;
        }
        // Very narrow or partly unusable parcels retain a smaller building of the
        // same architectural family where the larger assembly could not fit.
        const small = (x, y) => {
            if (p.bp === 'bp-tall-tower') return a.tower(x, y, m * 0.11, {}, principal);
            if (p.bp === 'bp-grand-dome') return a.dome(x, y, m * 0.13, principal);
            if (p.bp === 'bp-stepped-temple' || p.bp === 'bp-pyramid-tomb') return a.pyramid(x, y, m * 0.27,
                { kind: p.bp === 'bp-pyramid-tomb' ? 'frustum' : 'stepped', topShrine: true }, principal);
            if (p.opt.kind === 'grand-bridge' || p.opt.kind === 'covered-bridge' || p.opt.kind === 'grand-gate') {
                return a.gate(x, y, m * 0.26, m * 0.12, { ...principal, joinsStreet: true });
            }
            return a.hall(x, y, a.w * 0.26, a.d * 0.142, a.height * 0.48, principal);
        };
        firstSite(a, small);
    }


    // Attach each exposed foundation to its original structure. Courtyards
    // reserve a single plot, but their wings and galleries are separate lots.
    function buryStructures(plan, sk) {
        function footprint(op, x, y, angle, w, d) {
            if (!(w > 0 && d > 0)) return;
            const form = hash32(plan.seed + ':strata:' + op.id + ':' + op.traces.length);
            const h = clamp(M.min(w,d) * .057, .35, op.role === 'principal' ? 2.1 : .94);
            const turn = { x,y,angle };
            const lot = { ...turn, w,d,h,kind:'vestige',role:op.type,variant:0,culture:plan.culture,
                form,zone:sk.landscape?.zone };
            op.traces.push({id:op.id,type:'districtBuilding',zone:op.zone,role:'vestige',pass:2,turn,args:[0,0,w,d,lot]});
        }
        for (const op of plan.ops) {
            if (op.type === 'geoglyph' || op.type === 'terrainPatch') continue;
            op.traces = [];
            if (!op.supportedBy) continue;
            const [x,y,w,d] = op.args;
            const place = (u,v,b,h,angle=0) => {
                const frame = op.turn ?? {x:0,y:0,angle:0};
                const [dx,dy] = rotate(u,v,frame.angle);
                footprint(op,frame.x+dx,frame.y+dy,frame.angle+angle,b,h);
            };
            switch (op.type) {
                case 'hall': case 'stair': case 'gardenPool':
                    place(x+w/2,y+d/2,w,d);
                    break;
                case 'tower': case 'dome': case 'pavilion': case 'monolith':
                    place(x,y,w*2,w*2);
                    break;
                case 'pyramid':
                    place(x,y,w,w);
                    break;
                case 'colonnade':
                    place((x+w)/2,(y+d)/2,M.hypot(w-x,d-y),op.args[5]*3,M.atan2(d-y,w-x));
                    break;
            }
        }
        for (const s of plan.occupancy) {
            const op = plan.ops[s.opId - 1];
            if (!op.traces || op.supportedBy || (op.type === 'terrace' && op.zone === 'annex')) continue;
            const sacred = op.type === 'treeRaw' && op.zone === 'core' && plan.proto === 'sanc-tree';
            if (s.layer !== 'building' && !sacred && op.type !== 'monolith') continue;
            const [x,y] = toLocal(plan.frame, s.cx, s.cy);
            const angle = s.kind === 'obb' ? M.atan2(s.sin, s.cos) - plan.frame.angle : 0;
            footprint(op,x,y,angle,2*(s.r ?? s.hx),2*(s.r ?? s.hy));
        }
    }

    function planWonderLayout(w, sk, ctxInfo = {}) {
        if (!w || !sk) return null;
        const p = placement(w, sk, ctxInfo);
        const district = G.DataWonders.PRECINCT_BY_ID[p.protoId]?.kit;
        const blueprint = district ? [buildDistrict, p.protoId] : p.isCity ? [cityLandmark, 'central-landmark', 'civic-landmark', 'market-landmark'] : BLUEPRINTS[p.bp];
        if (!blueprint) return null;
        const [build, ...variants] = blueprint;
        const index = p.seed % variants.length;
        const entry = entryFrame(p);
        const site = siteGeometry(sk, p, ctxInfo);
        const plan = {
            wonderId: w.id, proto: p.protoId, kit: !!district, blueprint: p.bp, variantId: variants[index], seed: p.seed,
            culture: p.culture, material: p.mat, state: p.state, lost: w.now === 'lost', mode: p.mode, isWild: p.isWild, roadPolicy: p.roadPolicy,
            compoundRadius: p.compoundR, plot: { x: p.x, y: p.y, angle: p.angle, bw: p.bw, bd: p.bd, replacedSeat: p.replacedSeat },
            frame: entry.frame,
            entrance: { portal: point(p.portal) ? Array.from(p.portal) : null, front: point(p.front) ? Array.from(p.front) : null,
                side: entry.side, heading: entry.frame.angle + M.PI / 2, approachId: null },
            waterAngle: p.roadPolicy === 'water' || p.bp === 'bp-round-harbor' || p.traits.includes('tr-sea') || p.traits.includes('tr-water')
                ? site.waterHeading(entry.frame, entry.frame.angle + M.PI / 2) : null,
            ops: [], traitEffects: []
        };
        const a = new Assembly(p, sk, plan, entry, site);
        if ((!p.isCity || p.precinct) && !['offshore','gate','bridge'].includes(p.mode) &&
            !G.DataWonders.PRECINCT_BY_ID[p.protoId]?.waterfront &&
            !(p.isWild && G.DataWonders.PRECINCT_BY_ID[p.protoId]?.deep)) approach(a);
        if (p.isWild && !ANCIENT.has(p.protoId) && ['processional', 'trail'].includes(p.roadPolicy) &&
            !site.wet(a.kit.makeOBB(-a.w * 0.45, -a.d * 0.45, a.w * 0.90, a.d * 0.90))) {
            a.op('softTerrainBlend', [a.w * 0.45, a.d * 0.45, envColors(null, sk, p.culture).blendRgb, 0.26],
                { pass: 0, zone: 'landscape' });
        }
        if (plan.kit) {
            plan.formSeed = G.LandmarkKits.seed(w.worldSeed, w.id);
            build(a);
            if (p.isWild && !plan.quay && !G.DataWonders.PRECINCT_BY_ID[p.protoId].deep && !plan.lost)
                outerCompound(a);
            return a.finish();
        }
        const drawCore = () => {
            build(a, index);
            reserveSmallCore(a);
            addTraits(a);
        };
        if (ANCIENT.has(p.protoId)) {
            drawCore();
            G.TownWonderCompounds.ancient(a);
        }
        else G.TownWonderCompounds.compose(a,drawCore);
        if (!ANCIENT.has(p.protoId)) {
            if (p.state === 'converted') firstSite(a, (x, y) => a.dome(x, y, a.m * 0.06, { role: 'later-dedication' }));
            if (p.state === 'unfinished') firstSite(a, (x, y) =>
                a.columns(x - a.w * 0.075, y, x + a.w * 0.075, y, 5, a.m * 0.010, { role: 'unfinished-piers' }));
        }
        if (!p.isCity) outerCompound(a);
        a.finish();
        if (plan.lost) buryStructures(plan, sk);
        return plan;
    }

    function resolvePlacements(sk, cityInput, renderer) {
        if (!sk || !cityInput) return [];
        const list = cityInput.wonders || [];
        const wild = cityInput.wonderSite;
        if (wild) {
            const w = list.find(entry => String(entry?.id) === String(wild.id)) || wild;
            return [placement(w, sk, { culture: renderer?.culture, isWild: true, wonderSite: wild })];
        }
        const precincts = new Map((sk.wonderPrecincts || []).map(pr => [String(pr.wonderId), pr]));
        return list.filter(w => w && w.base !== 'city' && precincts.has(String(w.id))).map(w =>
            placement(w, sk, { culture: renderer?.culture, precinct: precincts.get(String(w.id)) }));
    }

    function ensurePlacements(renderer, sk, cityInput) {
        const cached = renderer._wonderCache;
        const signature = cityInput?.wonderSig;
        if (!cached || cached.sk !== sk || cached.input !== cityInput || cached.signature !== signature || cached.culture !== renderer.culture) {
            const placements = resolvePlacements(sk, cityInput, renderer);
            renderer._wonderCache = { sk, input: cityInput, signature, culture: renderer.culture, plans: new Map() };
            renderer._wonderPlacements = placements;
            renderer._undergroundPlan = null;
        }
        return renderer._wonderPlacements;
    }

    function grandGate(c,plan,lotW,lotD,front,variant) {
        const w=M.min(lotW,lotD*1.4), d=w/1.4;
        const kit=PK.createKit(c,{culture:plan.culture,mat:plan.material,state:plan.state,seed:plan.seed,px:1});
        const east=plan.culture==='east';
        const roof={style:CULTURE[plan.culture].roof,doubleEave:east,glazed:east,h:24};
        const wall=clamp(d*.067,2.1,5);
        const depth=M.min(d*.245,w*.168);
        // 原生城门内外街宽可不同，直接保留街道与交叉口，门楼只在两翼落基。
        if (plan.mode !== 'gate') {
            kit.terrace(-w*.39,-d*.317,w*.78,d*.64,{kind:'walk',steps:2,h:2});
            kit.road([0,-lotD*.50,0,d*.24,front,lotD*.50],w*.116,'paved',false,false);
        }
        for (const s of [-1,1]) {
            kit.road([s*w*.166,-d*.29,s*w*.166,d*.27],w*.055,'paved',false,false);
            kit.wallSegSolid([s*lotW*.50,0,s*w*.28,0,s*w*.28,d*.25,s*w*.19,d*.336,s*w*.085,d*.336],wall,true,s);
            kit.wallSegSolid([s*w*.342,0,s*w*.342,-d*.24,s*w*.245,-d*.24],wall,false,s);
            for(const [u,v,k] of [[.39,0,1],[.277,.238,.80],[.319,-.218,.67]]){
                const x=s*w*u,y=d*v,b=w*.14*k,h=depth*.9*k;
                kit.terrace(x-b*.60,y-h*.61,b*1.20,h*1.22,{steps:2,h:7});
                if(variant===1 && k===1) kit.tower(x,y,M.min(b,h)*.38,{tiers:3,h:19,oct:east});
                else if(variant===2 && k!==1) kit.pavilion(x,y,M.min(b,h)*.39,{style:CULTURE[plan.culture].tower,h:12});
                else if(east) kit.hall(x-b*.5,y-h*.5,b,h,{...roof,h:13,glazed:false});
                else kit.dome(x,y,M.min(b,h)*.51,{ribs:8,h:15});
            }
            kit.hall(s*w*.215-w*.044,-d*.24,w*.088,d*.087,{h:8,isHall:false});
            kit.stair(s*w*.105-w*.035,d*.109,w*.07,d*.098,false);
        }
        kit.terrace(-w*.271,-depth*.63,w*.542,depth*1.26,{steps:3,h:10});
        for(const s of [-1,0,1]){
            const b=w*(s===0?.084:.054);
            kit.streetMouth(s*w*.167-b/2,-depth*.79,b,depth*1.58,false);
        }
        kit.hall(-w*.253,-depth*.5,w*.506,depth,roof);
        kit.hall(-w*.164,-depth*.36,w*.328,depth*.66,{...roof,h:12});
        kit.hall(-w*.113,d*.276,w*.226,d*.116,{...roof,h:11,glazed:false});
        for(const s of [-1,1]) kit.hall(s*w*.131-w*.025,d*.285,w*.05,d*.093,{h:8,isHall:false});
    }

    // 地画的主槽、浅色砾土和内部刻线共用路径，以百格场地为坐标。
    function geoglyphLines(variant) {
        const lines=[];
        const outline=2.1, detail=1.22;
        const line=(width,points,closed=false)=>lines.push({width,points:closed?[...points,points[0]]:points});
        const ring=(x,y,r)=>line(detail,Array.from({length:20},(_,i)=>[x+r*M.cos(TAU*i/20),y+r*M.sin(TAU*i/20)]),true);
        if(variant===0) {
            // 双翼神鸟
            line(outline,[[-6,-17],[-6,-29],[-11,-34],[-4,-40],[5,-40],[12,-35],[6,-34],[5,-20],
                [8,-12],[7,12],[15,32],[10,39],[-10,39],[-15,32],[-7,12]],true);
            ring(1,-36,1.75);
            for(const s of [-1,1]){
                const side=pts=>pts.map(([x,y])=>[s*x,y]);
                line(outline,side([[6,-17],[23,-24],[47,-40],[45,-26],[41,-17],[35,-9],[25,2],[7,12]]));
                for(let j=0;j<6;j++){
                    line(detail,side([[10+2.6*j,6-3.1*j],[22+j*4.05,-1-j*4.65],[26+j*3.85,-3-j*4.74]]));
                }
                line(detail,side([[7,-12],[16,-16],[16,-12],[22,-15],[22,-19],[32,-24]]));
                line(detail,side([[3,14],[5,23],[10,34]]));
                line(detail,side([[17,11],[25,10],[32,4],[39,4],[39,11],[34,11],[34,8]]));
            }
            line(detail,[[0,-13],[5,-5],[0,6],[-5,-5]],true);
            line(detail,[[0,13],[0,38]]);
        } else if(variant===1) {
            // 长角鹿
            line(outline,[[-33,-7],[-38,-15],[-26,-12],[-10,-10],[12,-13],[22,-24],[18,-30],[26,-28],
                [34,-28],[43,-23],[42,-19],[32,-18],[27,0],[18,9],[15,21],[24,35],[16,35],[8,22],
                [8,10],[-12,9],[-21,18],[-32,36],[-40,36],[-31,16],[-26,6]],true);
            ring(31,-24,1.5);
            for(const x of [-21,-7,7]){
                line(detail,[[x-6,-2],[x,-7],[x+6,-2],[x,4]],true); ring(x,-2,1.1);
            }
            line(outline,[[25,-29],[17,-37],[3,-37],[-8,-44],[-19,-44]]);
            line(outline,[[23,-28],[12,-30],[-8,-30],[-17,-36],[-32,-36]]);
            for(let j=0;j<4;j++) line(detail,[[11-j*9,-30],[7-j*9,-34],[7-j*9,-39]]);
            line(detail,[[15,-11],[24,-14],[20,-4],[14,2]]);
            line(detail,[[-20,15],[-15,25],[-8,32],[-13,32],[-22,23]]);
            line(detail,[[18,9],[26,13],[36,26],[30,26],[24,19],[16,16]]);
        } else {
            // 长喙蜂鸟
            line(outline,[[-44,-17],[-17,-15],[-11,-21],[-4,-20],[1,-14],[12,-14],[28,-20],[44,-36],
                [43,-21],[34,-8],[20,1],[7,5],[5,12],[19,31],[9,39],[-1,36],[-8,27],[-9,10],[-15,4],
                [-27,13],[-36,25],[-41,22],[-41,10],[-34,-2],[-21,-7],[-15,-10]],true);
            ring(-9,-15,2);
            for(let i=0;i<5;i++){
                line(detail,[[1+i,-10+i*3],[18+i,-11+i*2],[40-i*4,-26+i*6]]);
                line(detail,[[-15-i,-7+i*2.2],[-30-i,-2+i*2.8],[-39,9+i*2.7]]);
            }
            line(detail,[[-11,-8],[-1,-3],[2,9],[-5,5]],true);
            for(let i=0;i<4;i++) line(detail,[[-6+i*3,12],[-4+i*6,32]]);
            ring(-30,-32,6); ring(-30,-32,3);
        }
        for(const s of [-1,1]){
            line(detail,[[s*21,40],[s*33,40],[s*43,31]]);
            for(let i=0;i<3;i++)ring(s*(25+5*i),44,1.1);
        }
        return lines;
    }
    function geoglyph(c,size,variant) {
        c.save();
        c.scale(size/100,size/100);
        c.lineJoin='round'; c.lineCap='round';
        const paths=new Map();
        for(const {width,points} of geoglyphLines(variant)){
            if(!paths.has(width))paths.set(width,new Path2D());
            const path=paths.get(width);
            path.moveTo(...points[0]);
            for(const p of points.slice(1))path.lineTo(...p);
        }
        for(const [width,target] of paths){
            c.strokeStyle='rgba(91,60,36,.81)'; c.lineWidth=width; c.stroke(target);
            c.strokeStyle='rgba(232,201,143,.90)'; c.lineWidth=width*.49; c.stroke(target);
        }
        c.restore();
    }

    function menagerie(c, plan, w, gate, variant) {
        const random = mkRng(plan.seed);
        const abandoned = plan.state === 'ruin';
        c.save();
        c.scale(w/100, w/100);
        const oval = (x,y,rx,ry,color,angle=0) => {
            c.fillStyle=color;
            c.beginPath();
            c.ellipse(x,y,rx,ry,angle,0,TAU);
            c.fill();
        };
        const path = (pts, width, color) => {
            c.beginPath();
            c.moveTo(pts[0],pts[1]);
            for (let i=2; i<pts.length; i+=2) c.lineTo(pts[i],pts[i+1]);
            c.strokeStyle=color;
            c.lineWidth=width;
            c.stroke();
        };
        c.lineJoin='round';
        c.lineCap='round';
        c.fillStyle=abandoned ? '#b6ae83' : '#a6b575';
        c.fillRect(-47,-47,94,94);
        const trail = pts => {
            path(pts,3.7,'#93845e');
            path(pts,2.7,'#ebd5a2');
        };
        trail([gate/w*100,48,gate/w*100,39,0,34,0,-34]);
        for (const sign of [-1,1]) {
            c.save();
            c.scale(sign,1);
            trail([0,34,32,35,44,26,44,-21,32,-34,0,-34]);
            trail([0,5,12,5,28,0,44,1]);
            c.fillStyle='#bdbb7c';
            c.fillRect(8,10,32,20);
            const fence=[22,30,8,30,8,10,40,10,40,30,27,30];
            path(fence,1.45,'#6e5436');
            path(fence,.54,'#e1ba81');
            for (let x=8; x<=40; x+=4) {
                oval(x,10,.68,.68,'#584024');
                if (x<22||x>27) oval(x,30,.68,.68,'#584024');
            }
            if (!abandoned) for (let i=0; i<4; i++) {
                const x=14+i*5.6, y=14+random()*6, angle=random()*4;
                oval(x+.5,y+.5,1.8,.8,'#897c53',angle);
                oval(x,y,1.65,.76,sign<0?'#a15f32':'#f3e3be',angle);
                oval(x+1.8*M.cos(angle),y+1.8*M.sin(angle),.62,.56,'#583e26');
            }
            c.restore();
        }
        const side = variant === 1 ? 1 : -1;
        c.scale(side,1);
        for (const [x,y,r,t] of [[22,-15,14,9],[32,-11,7,6],[14,-20,7,7]]) {
            oval(x,y,r+1.5,t+1.5,'#dbca98');
        }
        oval(22,-15,14,9,'#629999');
        oval(32,-11,7,6,'#629999');
        oval(14,-20,7,7,'#629999');
        oval(20,-15,6,4,'#dfc790');
        oval(20,-15,5.4,3.5,'#91a565');
        path([0,-15,17,-15],3.2,'#745339');
        path([0,-15,17,-15],2.25,'#dfb886');
        for (let i=1;i<17;i++) path([i,-16,i,-14],.2,'#846041');
        for (const [x,y,n] of [[21,-15,3],[-22,-16,21],[-36,-12,9],[10,23,3],[-14,26,3],[38,18,3],[-37,16,3]]) {
            for (let i=0;i<n;i++) {
                const a=random()*TAU, r=random()*(n>4?10:3), size=1.6+random()*1.48;
                const tx=x+r*M.cos(a), ty=y+r*M.sin(a);
                oval(tx+1,ty+1,size+.5,size+.5,'rgba(50,51,27,.34)');
                oval(tx,ty,size,size,'#526836');
                oval(tx-.28,ty-.45,size*.78,size*.78,random()<.25?'#bd874c':'#829550');
            }
        }
        c.restore();
    }

    const CUSTOM_DRAW = {
        districtBuilding(c,plan,x,y,w,d,lot) {
            G.LandmarkKits.drawLot(c,lot,LandmarkBuildings.condition(plan.state,plan.lost));
        },
        menagerie,
        grandGate,
        dolmenChamber(c, plan, x, y, w, d, height) {
            const slab = [[.02,.23],[.18,.03],[.74,0],[.98,.19],[1,.69],[.78,.94],[.27,1],[0,.75]];
            const face = (ox, oy, fill) => {
                c.beginPath();
                slab.forEach(([u,v],i) => i ? c.lineTo(x+ox+u*w,y+oy+v*d) : c.moveTo(x+ox+u*w,y+oy+v*d));
                c.closePath(); c.fillStyle=fill; c.fill(); c.stroke();
            };
            c.strokeStyle='#514b40'; c.lineWidth=w*.028;
            c.fillStyle='rgba(47,39,33,.23)'; c.fillRect(x+w*.12,y+d*.36,w*.93,d*.88);
            for (const u of [.12,.66]) {c.fillStyle='#827768'; c.fillRect(x+w*u,y+d*.62,w*.21,d*.42);}
            face(0,0,'#8e8473');
            face(-w*.025,-Math.min(height*.10,d*.15),'#c5bca6');
            c.beginPath(); c.moveTo(x+w*.20,y+d*.29); c.lineTo(x+w*.46,y+d*.40);
            c.lineTo(x+w*.53,y+d*.68); c.strokeStyle='#938a78'; c.stroke();
        },
        geoglyph(c, plan, size, variant) {
            c.save();
            if (plan.lost) {
                c.globalAlpha *= .41;
                c.setLineDash([6.5, 1.6, 2.5, 1.8]);
            }
            geoglyph(c, size, variant);
            c.restore();
        },
        aura(c, plan, w, d, rgb) {
            c.save();
            c.scale(1, d / w);
            const g = c.createRadialGradient(0, 0, w * 0.22, 0, 0, w);
            g.addColorStop(0, 'rgba(' + rgb + ',.28)');
            g.addColorStop(1, 'rgba(' + rgb + ',0)');
            c.fillStyle = g;
            c.beginPath(); c.arc(0, 0, w, 0, TAU); c.fill();
            c.restore();
        },
        terrainPatch(c, plan, w, d) {
            const { frame } = plan;
            const corners = [[-0.83, -1.09], [0.83, -1.09], [0.83, 0.04], [-0.83, 0.04]].flatMap(([u, v]) => {
                const [x, y] = rotate(u * w, v * d, frame.angle);
                return [frame.x + x, frame.y + y];
            });
            const [x0, y0, x1, y1] = boundsOf(corners);
            PK.renderTerrainPatch(c, [x0, y0, x1 - x0, y1 - y0], (wx, wy, noise, fbm, ridged) => {
                const [x, y] = toLocal(frame, wx, wy);
                const face = 1 / (1 + M.exp((y + d * 0.39 + fbm(noise, x * 0.014, y * 0.014, 3) * d * 0.055) / (d * 0.062)));
                return { elev: face * (93 + 24 * ridged(noise, x * 0.013, y * 0.017, 4)) };
            }, { seed: plan.seed, zone: 'desert', resW: 160, resH: 128, radialFeather: true,
                cacheKey: ['wonder-cliff', plan.seed, w, d, frame.x, frame.y, frame.angle].join(':') });
        }
    };

    // In 3D the same layout feeds the solid architecture and its single shadow pass.
    const floorOps = new Set(['softTerrainBlend', 'gardenPool', 'streetMouth', 'sacredRoadNet',
        'geoglyph', 'roundHarbor', 'menagerie', 'terrace', 'stair']);
    // Fit the stone court to the surveyed axis, including the gap between
    // the mortuary stairs and the first segment of the processional road.
    function pyramidCourt(c, plan) {
        const main = plan.ops.find(o => o.type === 'pyramid' && o.role === 'principal');
        if (!main) return;
        const { frame, plot } = plan, [x,y,w] = main.args;
        const road = plan.ops.find(o => o.type === 'sacredRoadNet');
        const end = (road ? road.args[3] : .49*plot.bd) - (main.turn?.y || 0);
        c.save();
        c.translate(frame.x,frame.y);
        c.rotate(frame.angle);
        c.save();
        if (main.turn) { c.translate(main.turn.x, main.turn.y); c.rotate(main.turn.angle); }
        c.translate(x, y);
        const r = M.max(plot.bw,plot.bd)*.67;
        const sand = c.createRadialGradient(0,0,.34*r,0,0,r);
        sand.addColorStop(0, 'rgba(203,169,112,.91)');
        sand.addColorStop(.62, 'rgba(223,191,137,.58)');
        sand.addColorStop(1,'rgba(216,193,140,0)');
        c.fillStyle=sand;
        c.fillRect(-r,-r,r*2,r*2);
        c.restore();
        const first=.49*w, length=end-y-first;
        if (plan.variantId !== 'burial-ring' || road && M.abs(road.args[2]) > 1 || length<=0) {
            c.restore();
            return false;
        }
        // The outer courts open onto the boundary used by the layout planner.
        // Stroke the ring and all branches together, before the axial paving.
        const ring=plan.courtRing;
        if (ring) {
            c.beginPath();
            c.rect(ring.x,ring.y,ring.w,ring.d);
            for (const {role,turn,args} of plan.ops) {
                if (role!=='court-walk' || !turn) continue;
                const dx=-M.sin(turn.angle)*args[3]/2, dy=M.cos(turn.angle)*args[3]/2;
                c.moveTo(turn.x-dx,turn.y-dy);
                c.lineTo(turn.x+dx,turn.y+dy);
            }
            c.lineCap='square';
            c.lineJoin='miter';
            c.strokeStyle='#b99568';
            c.lineWidth=ring.width+.64;
            c.stroke();
            c.strokeStyle='#e1c69a';
            c.lineWidth=ring.width;
            c.stroke();
        }
        if (main.turn) { c.translate(main.turn.x, main.turn.y); c.rotate(main.turn.angle); }
        c.translate(x,y);
        const b=road?.args[4]?.width || M.min(.18*w,17);
        c.fillStyle='#af875a';
        c.fillRect(-b*.58,first,b*1.16,length+.4);
        c.fillStyle='#ead4aa';
        c.fillRect(-b*.53,first,b*1.06,length+.4);
        const rows=M.ceil(length/3);
        const rand=mkRng(plan.seed);
        for(let j=0;j<rows;j++) for(let i=0;i<4;i++){
            c.fillStyle=rand()<.5?'#d1af80':'#dbbd90';
            c.fillRect((i-2)*b/4, first+j*length/rows, b/4-.12,length/rows-.11);
        }
        c.restore();
        return true;
    }
    // Follow the surveyed building footprints, including rotated annexes. A
    // separate seed keeps the scars still across scales and camera changes.
    function drawWeathering(c, plan) {
        const ruined = plan.state === 'ruin';
        if (!ruined && plan.state !== 'hurt' && plan.state !== 'breach') return;
        const rand = mkRng(plan.seed ^ 0x3285ac);
        for (const shape of plan.occupancy) {
            if (shape.layer !== 'building') continue;
            const op = plan.ops[shape.opId - 1];
            if (!ruined && op?.role !== 'principal' && (plan.seed + shape.opId*41) % 101 >= 32) continue;
            const w = shape.r ?? shape.hx, d = shape.r ?? shape.hy;
            if (!(w > 2 && d > 2)) continue;
            c.save();
            c.translate(shape.cx, shape.cy);
            if (shape.kind !== 'circle') c.rotate(M.atan2(shape.sin,shape.cos));
            const groups = plan.lost ? 11 : ruined ? 6 : 2;
            for (let i=0; i<groups; i++) {
                const a = rand()*TAU, x = w*M.cos(a), y = d*M.sin(a);
                const r = M.min(w,d,8)*(.25+.48*rand());
                c.fillStyle = i%2 ? 'rgba(107,98,68,.28)' : 'rgba(145,144,87,.38)';
                c.beginPath(); c.ellipse(x,y,r*1.6,r,a,0,TAU); c.fill();
                for (let j=0;j<5;j++) {
                    const u=x+(rand()-.5)*r*3, v=y+(rand()-.5)*r*2;
                    const edge=.47+rand()*1.38;
                    c.fillStyle='#6e604d'; c.fillRect(u+.34,v+.41,edge*1.5,edge);
                    c.fillStyle=j%2?'#b7a485':'#d3bea0'; c.fillRect(u,v,edge*1.5,edge);
                }
            }
            c.restore();
        }
    }

    // Only short stretches of the original foundation survive along a ruined court.
    function brokenPaving(c, kit, plan, op) {
        const [x, y, w, d] = op.args;
        const rng = mkRng(plan.seed ^ (op.id * 751));
        kit.softTerrainBlend(w * .76, d * .73, '110,100,88', plan.lost ? .22 : .46, x + w/2, y + d/2);
        for (const side of [-1, 1]) {
            for (const horizontal of [true, false]) {
                const length = horizontal ? w : d, n = M.ceil(length / 2.2), step = length / n;
                const phase = rng() * TAU;
                for (let i = 0; i < n; i++) {
                    if (rng() + .48 * M.cos(i * .71 + phase) < (plan.lost ? .96 : .61)) continue;
                    const u = (i + .5) * step, v = .55 + rng() * .43;
                    const a = x + (horizontal ? u : side < 0 ? v : w - v);
                    const b = y + (horizontal ? side < 0 ? v : d - v : u);
                    const dx = horizontal ? step * .91 : v, dy = horizontal ? v : step * .91;
                    c.fillStyle = 'rgba(79,68,59,.48)';
                    c.fillRect(a - dx/2 + .27, b - dy/2 + .35, dx, dy);
                    c.fillStyle = rng() < .32 ? '#948c7d' : '#bab1a0';
                    c.fillRect(a - dx/2, b - dy/2, dx, dy);
                }
            }
        }
    }

    // A vacant plot collects soil irregularly, preserving the direction of
    // vanished streets. This is drawn under both the flat and raised ruins.
    function reclaimedGround(c, plan, env) {
        const {x,y,bw,bd,angle}=plan.plot;
        const {sample, jitter}=LandmarkPlan.variation((plan.formSeed ?? plan.seed) ^ 0x164bb);
        const dry=env.zone==='desert', cold=env.zone==='ice'||env.zone==='tundra';
        const hues=dry?['#af8d5b','#ceaf79','#9d8754']:cold?['#b7bebb','#d9dacf','#84948c']:['#7d884d','#aaac61','#5b783e'];
        c.save();
        c.translate(x,y); c.rotate(angle);
        const mm=M.min(bw,bd), lost=plan.lost;
        // Cluster plants on the same side of several neighbouring ruins.
        for(let i=0;i<(lost?26:11);i++) {
            const cx=bw*.394*jitter(i+214),cy=bd*.366*jitter(i+295);
            const radius=mm*(.041+.099*sample(i+722));
            for(let j=0;j<13;j++) {
                const k=i*741+j;
                const r=radius*(.157+.792*sample(k+25));
                c.fillStyle=hues[(i+j)%3];
                c.globalAlpha=(lost?.087:.054)+.056*sample(k+63);
                c.beginPath();
                c.ellipse(cx+radius*jitter(k+92),cy+radius*jitter(k+201),r,r*(.26+.371*sample(k+321)),.814*jitter(k+311),0,TAU);
                c.fill();
            }
        }
        c.restore();
    }

    // Shop doors, light pools and the side lanes follow the admitted buildings.
    // This paint also becomes the ground texture for the orthographic 3D scene.
    function lockTowpaths(c, plan) {
        const {frame, plot, formSeed} = plan;
        const {bw:w,bd:d} = plot;
        const {middle,bays,half} = LandmarkPlan.flight(formSeed,w,d);
        const {jitter,sample} = LandmarkPlan.variation(formSeed);
        const flood = plan.lost || plan.state==='ruin';
        c.save();
        c.translate(frame.x,frame.y); c.rotate(frame.angle);
        c.lineJoin='round'; c.lineCap='round';
        const trace=(points,b)=>{
            c.beginPath();
            for (const [x,y] of points) c.lineTo(x,y);
            c.lineWidth=b*1.43; c.strokeStyle=flood?'#64514139':'#7960447a'; c.stroke();
            c.lineWidth=b; c.strokeStyle=flood?'#b09a7142':'#d0b783d8'; c.stroke();
        };
        for(const s of [-1,1]){
            const way=s*.292*w;
            for(let i=0;i<bays;i++) {
                const y=middle(i);
                if(!plan.lost || sample(i+74+s)>.57) trace([[way,y],[s*w*.477,y]],5.5);
                if (i && (!flood||sample(901+i+s)>.36)) trace([[way,middle(i-1)],[way,y]],6.7);
                c.fillStyle=flood?'#856e4931':'#ac92667b';
                for(let j=0;j<113;j++){
                    const key=i*121+j+2*s;
                    c.beginPath();
                    c.ellipse(s*w*(.266+.22*sample(key+51)),y+.453*d/bays*jitter(key),1.3+2.45*sample(key+141),.8+1.54*sample(key+55),j*.317,0,TAU);
                    c.fill();
                }
            }
            if(plan.lost)continue;
            for (const dir of [-1,1]) {
                const offset=jitter(41+s+dir*5);
                const start=middle(dir===1?bays-1:0);
                trace([[way,start],[way,dir*half],[s*.338*w,dir*(half+13)],
                    [s*.397*w,dir*(half+17+offset*4)],[s*.461*w,dir*(half+14+offset*7)]],4.68);
            }
        }
        c.restore();
    }

    // Shells collect in sheltered pockets on the reef apron. In the
    // cave the same rock seams support patches of luminous lichen.
    function foundationStones(c, { form, w, d }, submerged, shadow, sample, jitter) {
        const phase = sample(form) * TAU;
        const scale = M.min(3.5, M.min(w, d) * .07);
        const tint = submerged ? ['#739a91', '#3e7274', '#aaa580'] : ['#655761', '#393748', '#a87548'];
        for (let i = 0; i < 5; i++) {
            const k = (form & 65535) + i * 83, a = phase + i * 2.4 + .37 * jitter(k);
            const u = w * .51 * M.cos(a), v = d * .51 * M.sin(a);
            for (let j = 0; j < 9; j++) {
                const index = k + j * 6;
                const x = u + scale * 3.6 * jitter(index + 1), y = v + scale * 2.4 * jitter(index + 2);
                const r = scale * (.22 + .48 * sample(index + 3));
                c.fillStyle = shadow + '97';
                c.beginPath();
                c.ellipse(x + .3 * r, y + .4 * r, r * 1.36, r, a, 0, TAU);
                c.fill();
                c.fillStyle = tint[j % 3];
                c.beginPath();
                c.ellipse(x, y, r, r * .68, a + jitter(index + 4), 0, TAU);
                c.fill();
                if (j % 3 === 2) {
                    c.fillStyle = submerged ? '#f6ce9e' : '#ffc671';
                    c.fillRect(x - .5 * r, y - .6 * r, r * .7, r * .7);
                }
            }
        }
    }

    // Reuse the surveyed floor in both renderers. In an abandoned precinct
    // silt and rock chips settle along its former foundations, even after the
    // upper floors and their pools of light have disappeared.
    function deepFoundations(c, plan, submerged) {
        const dim = plan.lost || plan.state === 'ruin';
        const { sample, jitter } = LandmarkPlan.variation(plan.formSeed);
        c.save();
        c.translate(plan.frame.x, plan.frame.y);
        c.rotate(plan.frame.angle);
        for (const op of plan.ops) {
            if (op.type !== 'districtBuilding') continue;
            const lot = op.args[4];
            if (lot.role === 'foundation' || (!dim && lot.kind === 'tideStair')) continue;
            const { kind, form, w, d } = lot;
            const { x, y, angle } = op.turn;
            c.save();
            c.translate(x, y);
            c.rotate(angle);
            const lamp = kind === 'prismHall' || kind === 'lanternCap';
            const warm = kind === 'mirrorStair' || kind === 'lampBooth' || (lamp && lot.variant % 3 === 0);
            const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
            const ink = dim ? (submerged ? '#77a9a1' : '#938375') : warm ? '#ffc479' : submerged ? '#66c8bf' : '#72d4ca';
            const shadow = submerged ? '#083744' : '#222031';
            light.addColorStop(0, shadow + (dim ? '7c' : 'b0'));
            if (dim) light.addColorStop(0.38, ink + '39');
            else {
                light.addColorStop(0.39, shadow + '9f');
                light.addColorStop(0.56, ink + (lamp ? '68' : '41'));
            }
            light.addColorStop(1, ink + '00');
            c.save();
            c.scale(w * 0.96, d * 0.96);
            c.fillStyle = light;
            c.fillRect(-1, -1, 2, 2);
            c.restore();
            if (!dim && w > 8 && d > 8)
                foundationStones(c, lot, submerged, shadow, sample, jitter);
            for (let i = 0; i < 42; i++) {
                const k = i * 7 + (form & 65535);
                const a = sample(k) * TAU, r = 0.52 + 0.094 * jitter(k + 1);
                const size = M.min(w, d) * (0.004 + 0.009 * sample(k + 2));
                c.fillStyle = i % 3 ? shadow + '70' : ink + '8c';
                const t = dim ? r / M.max(M.abs(M.cos(a)), M.abs(M.sin(a))) : r;
                c.beginPath();
                c.ellipse(w * t * M.cos(a), d * t * M.sin(a), size * (submerged ? 2.4 : 1),
                    size * 0.62, submerged ? -angle + 0.21 * jitter(k + 3) : a, 0, TAU);
                c.fill();
            }
            c.restore();
        }
        c.restore();
    }
    function lampMarket(c, plan) {
        const {frame, plot}=plan;
        const stalls=[], lamps=[], lane=[];
        for(const op of plan.ops) {
            if(op.type!=='districtBuilding')continue;
            const lot=op.args[4];
            if(lot.kind==='lampLane')lane.push(lot);
            else if(lot.kind==='lampBooth')stalls.push(lot);
            else lamps.push(lot);
        }
        const abandoned=plan.lost || plan.state==='ruin';
        const {jitter,sample}=LandmarkPlan.variation(plan.formSeed);
        const glow=(x,y,r,tint,falloff)=>{
            const light=c.createRadialGradient(x,y,0,x,y,r);
            light.addColorStop(0,tint);
            light.addColorStop(.51,falloff);
            light.addColorStop(1,falloff.slice(0,7)+'00');
            c.fillStyle=light;
            c.fillRect(x-r,y-r,2*r,2*r);
        };
        // Separate the pool of light from the surface it falls on. Cobble
        // joints and the two service lanes should still be legible at night.
        function path(p,q,width,seed){
            const dx=q.x-p.x,dy=q.y-p.y,length=M.hypot(dx,dy);
            if(length<1)return;
            c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
            c.strokeStyle=abandoned?'#433e4843':'#392d39b8';c.lineWidth=width+2.1;c.stroke();
            c.strokeStyle=abandoned?'#75635a32':'#a68368ad';c.lineWidth=width;c.stroke();
            if(abandoned)return;
            for(let i=0;i<length/2.52;i++){
                const k=seed+29*i, t=2.52*(i+.38)/length;
                const side=jitter(264+k)*.23*width/length;
                c.fillStyle=i%4?'#edba81a0':'#976353a8';
                c.beginPath();
                c.ellipse(p.x+t*dx-side*dy,p.y+t*dy+side*dx,width*(.29+.115*sample(k)),.716+sample(198+k)*.45,M.atan2(dx,-dy)+.11*jitter(110+k),0,TAU);
                c.fill();
            }
        }
        c.save();
        c.translate(frame.x,frame.y);
        c.rotate(frame.angle);
        c.lineCap='round';
        c.lineJoin='round';
        const size=M.min(plot.bw,plot.bd);
        for(const [j,q] of [...lamps,...stalls].entries()){
            glow(q.x,q.y,q.w*1.64,'#543d3e9c','#7159544e');
            const target=lane.reduce((best,node)=>M.hypot(node.x-q.x,node.y-q.y)<M.hypot(best.x-q.x,best.y-q.y)?node:best);
            path(q,target,M.min(q.w*.237,5.6),90+j*33);
            for(let i=0;i<24;i++) {
                const k=j*24+i+23;
                const a=TAU*sample(k+154),r=q.w*(.346+.23*sample(k+912));
                c.fillStyle=i%3?'#e5c08f5a':'#2d24285b';
                c.beginPath();
                c.ellipse(q.x+M.cos(a)*r,q.y+M.sin(a)*r,.602+sample(k),.291+.314*sample(351+k),a,0,TAU);
                c.fill();
            }
        }
        for(const lane of [-1,1]){
            const row=stalls.filter(q=>q.x*lane>0).sort((p,q)=>p.y-q.y);
            for(let j=1;j<row.length;j++)path(row[j-1],row[j],3.79,j*163);
        }
        if(!abandoned)for(const [j,lamp] of lamps.entries()){
            const r=lamp.w*1.043;
            const warm=lamp.variant%4===2;
            glow(lamp.x,lamp.y,r*1.08,warm?'#ffb55e9a':'#66bfc469',warm?'#ff974630':'#33cbcb24');
            for(let i=0;i<5;i++){
                const a=TAU*(.2*i+.063*jitter(i+j));
                const d=r*(.274+.052*jitter(184+i+j));
                glow(lamp.x+M.cos(a)*d,lamp.y+M.sin(a)*d,r*(.175+.12*sample(99+i+j)),'#ffc67be5','#ffa04240');
            }
        }
        const entry=lane[0];
        if(!abandoned){
            c.strokeStyle='#7e634eae';
            c.lineWidth=size*.026;
            c.beginPath();c.moveTo(entry.x,entry.y);c.lineTo(0,plot.bd*.523);c.stroke();
        }
        c.restore();
    }

    function drawPlan(c, plan, px, env, city3d) {
        const kit = PK.createKit(c, { culture: plan.culture, state: plan.state, mat: plan.material, px, env, seed: plan.seed });
        const precinct = G.DataWonders.PRECINCT_BY_ID[plan.proto];
        if (precinct?.deep) kit.pal.walk = precinct.tradition === 'dwarven' ? '#aa9381' : '#87afad';
        const { frame, plot } = plan;
        c.save();
        try {
            if (!plan.isWild && typeof c.clip === 'function') {
                c.beginPath();
                const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
                for (const [i, [sx, sy]] of corners.entries()) {
                    const [x, y] = rotate(sx * plot.bw / 2, sy * plot.bd / 2, plot.angle);
                    if (i) c.lineTo(plot.x + x, plot.y + y);
                    else c.moveTo(plot.x + x, plot.y + y);
                }
                c.closePath();
                if (plan.proto === 'harbor-salt') {
                    // Keep the town clip, adding just the surveyed open reaches.
                    c.save();
                    c.translate(frame.x, frame.y);
                    c.rotate(frame.angle);
                    for (const op of plan.ops) {
                        if (op.type !== 'districtBuilding' || op.role !== 'foundation') continue;
                        const lot = op.args[4];
                        if (lot.kind === 'saltpan' && lot.y < -plot.bd / 2)
                            c.rect(lot.x - lot.w / 2, lot.y - lot.d / 2, lot.w, lot.d);
                    }
                    c.restore();
                }
                c.clip();
            }
            if (precinct?.deep) {
                deepFoundations(c, plan, precinct.tradition === 'astral');
            } else if ((plan.kit || plan.lost) && !plan.quay && plan.state === 'ruin') {
                reclaimedGround(c, plan, env);
            }
            const paved = city3d && !plan.lost && plan.proto === 'tomb-pyramid' && pyramidCourt(c, plan);
            if(plan.proto==='cave-lamps')lampMarket(c,plan);
            if(plan.proto==='magic-flightlocks')lockTowpaths(c,plan);
            const terrain = plan.ops.find(op => op.type === 'terrainPatch');
            if (terrain) kit.queue(terrain.pass, () => CUSTOM_DRAW.terrainPatch(c, plan, ...terrain.args));
            kit.pushFrame(frame.x, frame.y, frame.angle);
            for (const op of plan.lost ? plan.ops.flatMap(item => item.traces ?? item) : plan.ops) {
                if (op === terrain || (city3d && !floorOps.has(op.type))) continue;
                if (city3d && op.type==='sacredRoadNet' && (plan.proto==='fort-cliff'||plan.proto==='palace-peak')) continue;
                if (city3d && op.zone==='core' && (op.type==='geoglyph' || (op.type==='roundHarbor' && plan.proto==='harbor-cothon') ||
                    (op.type==='gardenPool' && ['tomb-island','palace-water','sanc-sea','garden-floating','garden-myriad'].includes(plan.proto)))) continue;
                if (paved && (op.role === 'entry-walk' || op.role === 'court-walk' || op.role === 'site-approach' || op.type === 'stair')) continue;
                if (city3d && op.type === 'sacredRoadNet' && op.args[4]?.style === 'processional') {
                    const [x,y,u,v,{width}] = op.args;
                    kit.pushFrame(x,y,M.atan2(v-y,u-x)-M.PI/2);
                    kit.queue(op.pass, () => kit.streetMouth(-width*.5, 0, width, M.hypot(u-x,v-y)));
                    kit.popFrame();
                    continue;
                }
                if (op.turn) kit.pushFrame(op.turn.x, op.turn.y, op.turn.angle);
                if (plan.state === 'ruin' && ((op.type === 'terrace' && op.zone === 'annex' && op.supportedBy == null)
                    || (plan.kit && op.type === 'streetMouth'))) {
                    kit.queue(op.pass, () => brokenPaving(c, kit, plan, op));
                } else if (precinct?.deep && op.type === 'streetMouth') {
                    // Leave the ends open at crossings. The two verges are
                    // inlaid with short courses of stone instead of solid lines.
                    kit.queue(op.pass, () => {
                        kit.streetMouth(...op.args);
                        const [x, y, w, d] = op.args;
                        const n = M.ceil(d / 4), step = d / n, edge = M.min(1.4, w * .13);
                        c.fillStyle = precinct.tradition === 'astral' ? '#204956a6' : '#4837309c';
                        for (let i = 0; i < n; i++) {
                            const start = y + (i + .06) * step;
                            c.fillRect(x, start, edge, step * .87);
                            c.fillRect(x + w - edge, start, edge, step * .87);
                        }
                    });
                } else if (Object.hasOwn(CUSTOM_DRAW, op.type)) kit.queue(op.pass, () => CUSTOM_DRAW[op.type](c, plan, ...op.args));
                else kit.assemble([op]);
                if (op.turn) kit.popFrame();
            }
            kit.popFrame();
            kit.flush();
            if (!city3d && !plan.kit && !plan.lost) drawWeathering(c, plan);
        } finally {
            c.restore();
        }
    }

    function getRenderedPlan(renderer, w, sk, info) {
        const plans = renderer._wonderCache.plans;
        const id = w.id;
        if (!plans.has(id)) plans.set(id, planWonderLayout(w, sk, info));
        return plans.get(id);
    }

    function scenePlans(renderer, sk, cityInput) {
        if (!sk || !cityInput) return [];
        const list = ensurePlacements(renderer, sk, cityInput);
        const plans = [];
        const cityProto = {
            canal: 'city-canal', 'lake-island': 'city-lake', cliff: 'city-cliff', underground: 'city-under', round: 'city-round',
            planned: 'city-planned', temples: 'city-temples', mudtower: 'city-mudtower', gleam: 'city-gleam'
        };
        const wc = cityInput.wonderCity;
        const cityWonder = cityInput.wonders?.find(w => w?.base === 'city' && (!wc?.id || w.id === wc.id)) ||
            (wc && Object.hasOwn(cityProto, wc.kind) ? { ...wc, proto: wc.proto || cityProto[wc.kind], base: 'city' } : null);
        if (cityWonder && !list.some(p => p.w.id === cityWonder.id)) {
            const plan = getRenderedPlan(renderer, cityWonder, sk, { culture: renderer.culture });
            if (plan) plans.push(plan);
        }
        for (const p of list) {
            const plan = getRenderedPlan(renderer, p.w, sk, { culture: renderer.culture, isWild: p.isWild, wonderSite: cityInput.wonderSite, precinct: p.precinct });
            if (plan) plans.push(plan);
        }
        return plans;
    }

    function drawWorldLayer(c, sk, cityInput, s, px, renderer = {}, city3d = false) {
        if (!sk || !cityInput) return;
        if (renderer.underground && cityInput.wonderCity?.kind === 'underground') {
            ensurePlacements(renderer, sk, cityInput);
            renderer._undergroundPlan = drawUndergroundLayer(c, sk, cityInput, s, px);
            return;
        }
        if (!city3d && cityInput.deep && cityInput.wonderSite && sk.siteGeo?.topography)
            G.LandmarkKits.drawOutcrops(c, sk.siteGeo.topography);
        drawMicroWorks(c, sk, cityInput, px, envColors(renderer, sk, renderer.culture));
        for (const plan of scenePlans(renderer, sk, cityInput)) {
            drawPlan(c, plan, px, envColors(renderer, sk, plan.culture), city3d);
        }
    }

    function buildUndergroundPlan(sk, wc) {
        const cx = sk.center ? sk.center[0] : 0;
        const cy = sk.center ? sk.center[1] : 0;
        const R = M.max(240, M.min(540, ((sk.waterSide && sk.waterSide.builtR) || 340) * 0.92));
        const rng = mkRng(hash32('ug:' + (wc && wc.id || '0') + ':' + (sk.key || '')));
        const rooms = [
            { x: cx, y: cy, r: R * 0.16, kind: 'hall', name: '地下大礼堂' },
            { x: cx, y: cy - R * 0.48, r: R * 0.11, kind: 'cistern', name: '暗泉蓄水厅' },
            { x: cx + R * 0.50, y: cy - R * 0.18, r: R * 0.10, kind: 'granary', name: '储备大粮仓' },
            { x: cx + R * 0.36, y: cy + R * 0.46, r: R * 0.10, kind: 'chapel', name: '岩洞圣堂' },
            { x: cx - R * 0.42, y: cy + R * 0.42, r: R * 0.10, kind: 'quarters', name: '避兵居室群' },
            { x: cx - R * 0.52, y: cy - R * 0.16, r: R * 0.095, kind: 'forge', name: '铁匠与风井厅' }
        ];
        for (let k = 0; k < 10; k++) {
            const a = k / 10 * TAU + 0.18;
            const rr = R * (0.74 + (k % 2) * 0.12);
            rooms.push({ x: cx + M.cos(a) * rr, y: cy + M.sin(a) * rr, r: R * (0.055 + rng() * 0.025), kind: 'cell', name: '' });
        }
        return { cx, cy, R, rooms };
    }

    function drawUndergroundLayer(c, sk, cityInput, s, px) {
        const wc = cityInput && cityInput.wonderCity;
        const plan = buildUndergroundPlan(sk, wc);
        const { cx, cy, R, rooms } = plan;
        const H = (sk.half || 1500) * 1.4;

        c.fillStyle = '#191614'; c.fillRect(-H, -H, H * 2, H * 2);
        c.strokeStyle = 'rgba(130,104,72,.12)'; c.lineWidth = M.max(1, px);
        for (let k = 1; k <= 6; k++) { c.beginPath(); c.arc(cx, cy, R * (0.28 * k), 0, TAU); c.stroke(); }
        if (sk.fort && sk.fort.walls) {
            c.strokeStyle = 'rgba(210,180,126,.16)'; c.lineWidth = M.max(2, px * 1.5); c.setLineDash([8, 6]);
            for (const wl of sk.fort.walls) {
                if (!wl.pts || wl.pts.length < 4) continue;
                c.beginPath(); c.moveTo(wl.pts[0], wl.pts[1]);
                for (let i = 2; i < wl.pts.length; i += 2) c.lineTo(wl.pts[i], wl.pts[i + 1]);
                c.stroke();
            }
            c.setLineDash([]);
        }
        c.lineCap = 'round'; c.lineJoin = 'round';
        const drawTunnel = (x0, y0, x1, y1, w) => {
            c.strokeStyle = '#3b2d20'; c.lineWidth = w + 5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
            c.strokeStyle = '#b98944'; c.lineWidth = w; c.stroke();
            c.strokeStyle = 'rgba(255,226,158,.42)'; c.lineWidth = M.max(1.2, w * 0.28); c.stroke();
        };
        c.strokeStyle = '#3b2d20'; c.lineWidth = 17; c.beginPath(); c.arc(cx, cy, R * 0.48, 0, TAU); c.stroke();
        c.strokeStyle = '#a87c3c'; c.lineWidth = 11; c.stroke();
        c.strokeStyle = '#36291d'; c.lineWidth = 13; c.beginPath(); c.arc(cx, cy, R * 0.78, 0, TAU); c.stroke();
        c.strokeStyle = '#8d6530'; c.lineWidth = 7.5; c.stroke();

        for (let i = 1; i < rooms.length; i++) {
            const rm = rooms[i];
            const parent = i <= 5 ? rooms[0] : rooms[1 + ((i - 6) % 5)];
            drawTunnel(parent.x, parent.y, rm.x, rm.y, i <= 5 ? 10 : 6);
            if (i <= 5) {
                const mx = (parent.x + rm.x) * 0.5, my = (parent.y + rm.y) * 0.5;
                c.fillStyle = '#73685a'; c.strokeStyle = '#e7bd68'; c.lineWidth = M.max(1.1, px);
                c.beginPath(); c.arc(mx, my, 6.5, 0, TAU); c.fill(); c.stroke();
            }
        }
        for (const rm of rooms) {
            const g = c.createRadialGradient(rm.x, rm.y, rm.r * 0.1, rm.x, rm.y, rm.r * 1.9);
            g.addColorStop(0, rm.kind === 'cistern' ? 'rgba(92,184,210,.32)' : 'rgba(246,196,94,.34)');
            g.addColorStop(1, 'rgba(246,196,94,0)');
            c.fillStyle = g; c.beginPath(); c.arc(rm.x, rm.y, rm.r * 1.9, 0, TAU); c.fill();
            c.fillStyle = rm.kind === 'cistern' ? '#2c687c' : '#574129';
            c.strokeStyle = '#e7bd68'; c.lineWidth = M.max(1.4, px * 1.1);
            c.beginPath();
            if (rm.kind === 'hall' || rm.kind === 'chapel') {
                for (let k = 0; k < 8; k++) {
                    const a = k / 8 * TAU + M.PI / 8;
                    const vx = rm.x + M.cos(a) * rm.r, vy = rm.y + M.sin(a) * rm.r;
                    if (k === 0) c.moveTo(vx, vy); else c.lineTo(vx, vy);
                }
                c.closePath();
            } else c.arc(rm.x, rm.y, rm.r, 0, TAU);
            c.fill(); c.stroke();
            if (rm.kind === 'hall') {
                c.fillStyle = '#e7bd68';
                for (let k = 0; k < 8; k++) {
                    const a = k / 8 * TAU;
                    c.beginPath(); c.arc(rm.x + M.cos(a) * rm.r * 0.56, rm.y + M.sin(a) * rm.r * 0.56, 3.2, 0, TAU); c.fill();
                }
            } else if (rm.kind === 'forge' || rm.kind === 'quarters') {
                c.strokeStyle = '#f3d48c'; c.lineWidth = M.max(0.9, px * 0.9);
                c.beginPath();
                for (let a = 0; a < TAU * 2.2; a += 0.35) {
                    const rr = rm.r * 0.45 * (a / (TAU * 2.2));
                    const px0 = rm.x + M.cos(a) * rr, py0 = rm.y + M.sin(a) * rr;
                    if (a === 0) c.moveTo(px0, py0); else c.lineTo(px0, py0);
                }
                c.stroke();
            }
        }
        return plan;
    }

    // 地图定位与城内工程绘制共用端点。
    function microSpan(sk,proto) {
        const [cx,cy]=sk.center, R=sk.waterSide?.builtR || 320, half=sk.half;
        if(proto==='work-aqueduct')return {x0:cx-M.min(half*.88,R*2.1),y0:cy-M.min(half*.55,R*1.1),x1:cx-R*.14,y1:cy-R*.08};
        if(proto==='work-causeway')return {x0:cx,y0:cy+R*.35,x1:cx,y1:cy+M.min(half*.88,R*2.2)};
        if(proto==='work-breakwater') {
            const dock=sk.docks?.[0]?.poly;
            const x=dock?.[0]??cx+R*.85, y=dock?.[1]??cy+R*.45;
            return {x0:x-145,y0:y-145,x1:x+145,y1:y+145};
        }
        return null;
    }
    function drawMicroWorks(c, sk, cityInput, px, env) {
        const list = (cityInput && cityInput.microWorks) || [];
        if (!list.length) return;
        const lw = inkW(px, 0.95);

        for (let i = 0; i < list.length; i++) {
            const mw = list[i];
            if (mw.proto === 'work-aqueduct') {
                const {x0,y0,x1,y1}=microSpan(sk,mw.proto);
                const ang = M.atan2(y1 - y0, x1 - x0);
                const len = M.hypot(x1 - x0, y1 - y0);
                c.save(); c.translate(x0, y0); c.rotate(ang);
                c.fillStyle = 'rgba(46,34,22,.24)'; c.fillRect(0, 5.5, len, 10.5);
                c.fillStyle = '#dcd2bc'; c.strokeStyle = '#5a4e3e'; c.lineWidth = lw;
                c.fillRect(0, -4.8, len, 9.6); c.strokeRect(0, -4.8, len, 9.6);
                c.strokeStyle = env.water; c.lineWidth = 3.2;
                c.beginPath(); c.moveTo(0, 0); c.lineTo(len, 0); c.stroke();
                c.fillStyle = '#6c5f4c';
                for (let x = 18; x < len - 10; x += 24) c.fillRect(x - 1.8, -6.4, 3.6, 12.8);
                // 末端入城分水石池收口（杜绝突兀硬截断）
                c.fillStyle = '#d6cab0'; c.strokeStyle = '#5a4e3e'; c.lineWidth = lw;
                c.beginPath(); c.arc(len, 0, 10.5, 0, TAU); c.fill(); c.stroke();
                c.fillStyle = env.pool; c.beginPath(); c.arc(len, 0, 6.2, 0, TAU); c.fill();
                c.restore();
            } else if (mw.proto === 'work-causeway') {
                const {x0,y0,x1,y1}=microSpan(sk,mw.proto);
                c.fillStyle = '#dcd2ba'; c.strokeStyle = '#5b4d3b'; c.lineWidth = lw;
                c.fillRect(x0 - 8.5, y0, 17, y1 - y0); c.strokeRect(x0 - 8.5, y0, 17, y1 - y0);
                // 堤头八字石翼收口
                c.beginPath();
                c.moveTo(x0 - 8.5, y0); c.lineTo(x0 - 16, y0 - 12); c.lineTo(x0 + 16, y0 - 12); c.lineTo(x0 + 8.5, y0);
                c.closePath(); c.fill(); c.stroke();
                c.strokeStyle = 'rgba(130,104,64,.42)'; c.setLineDash([6, 4]);
                c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.setLineDash([]);
            } else if (mw.proto === 'work-breakwater') {
                const a=microSpan(sk,mw.proto),bx=a.x0+145,by=a.y0+145;
                c.strokeStyle = '#605c50'; c.lineWidth = M.max(13, px * 3.8); c.lineCap = 'round';
                c.beginPath(); c.arc(bx, by, 145, -0.4, 1.85); c.stroke();
                c.strokeStyle = '#bab09b'; c.lineWidth = M.max(9.5, px * 2.6); c.stroke();
                for (const a of [-0.4, 1.85]) {
                    const lx = bx + M.cos(a) * 145, ly = by + M.sin(a) * 145;
                    c.fillStyle = '#e5be58'; c.strokeStyle = '#4e3818'; c.lineWidth = lw;
                    c.beginPath(); c.arc(lx, ly, 6.5, 0, TAU); c.fill(); c.stroke();
                }
            }
        }
    }


    function drawScreenLayer(c, sk, cityInput, cam2, renderer, boxes, hits) {
        if (!sk || !cityInput) return;
        const s = cam2.s;
        const font = '"Songti SC","Noto Serif SC","SimSun",serif';

        if (renderer && renderer.underground && renderer._undergroundPlan) {
            const plan = renderer._undergroundPlan;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            for (const rm of plan.rooms) {
                if (!rm.name) continue;
                const sx = cam2.w / 2 + (rm.x - cam2.cx) * s;
                const sy = cam2.h / 2 + (rm.y - cam2.cy) * s;
                if (sx < -80 || sy < -30 || sx > cam2.w + 80 || sy > cam2.h + 30) continue;
                c.font = `600 ${rm.kind === 'hall' ? 13 : 11.5}px ${font}`;
                c.lineWidth = 3.5; c.strokeStyle = 'rgba(19,21,25,.92)';
                c.strokeText(rm.name, sx, sy + (rm.kind === 'hall' ? 0 : rm.r * s + 12));
                c.fillStyle = rm.kind === 'cistern' ? '#9be0f2' : '#f2efe6';
                c.fillText(rm.name, sx, sy + (rm.kind === 'hall' ? 0 : rm.r * s + 12));
            }
            c.save();
            c.textAlign = 'left'; c.textBaseline = 'middle';
            c.font = '600 12px "Atlas Hei","Noto Sans SC","Microsoft YaHei UI",sans-serif';
            const badgeText = '地下城深岩测绘 · 地下三层';
            const bw0 = c.measureText(badgeText).width + 24;
            c.fillStyle = 'rgba(19,21,25,.90)'; c.strokeStyle = '#464c56'; c.lineWidth = 1;
            c.fillRect(12, 12, bw0, 28); c.strokeRect(12, 12, bw0, 28);
            c.fillStyle = '#c89e4e'; c.fillRect(12, 12, 3, 28);
            c.fillStyle = '#f2efe6'; c.fillText(badgeText, 24, 26);
            c.restore();
            return;
        }

        const list = ensurePlacements(renderer, sk, cityInput);
        if (!list.length) return;
        const now = performance.now();

        for (const p of list) {
            const sx = cam2.w / 2 + (p.x - cam2.cx) * s;
            const sy = cam2.h / 2 + (p.y - cam2.cy) * s;
            if (sx < -120 || sy < -60 || sx > cam2.w + 120 || sy > cam2.h + 60) continue;

            const isFocus = renderer && renderer.focusWonderId === p.w.id;
            const halfW = M.max(22, (p.bw * 0.56) * s);
            const halfH = M.max(22, (p.bd * 0.56) * s);
            const age = isFocus ? (now - (renderer.focusAt || 0)) : 9999;
            if (isFocus && age < 2400) {
                const pulse = 0.42 + 0.45 * M.sin(age / 180);
                const corner = M.max(7, M.min(15, M.min(halfW, halfH) * 0.34));
                c.save();
                c.strokeStyle = `rgba(170,118,34,${pulse.toFixed(2)})`;
                c.lineWidth = 1.6;
                c.beginPath();
                c.moveTo(sx - halfW, sy - halfH + corner); c.lineTo(sx - halfW, sy - halfH); c.lineTo(sx - halfW + corner, sy - halfH);
                c.moveTo(sx + halfW - corner, sy - halfH); c.lineTo(sx + halfW, sy - halfH); c.lineTo(sx + halfW, sy - halfH + corner);
                c.moveTo(sx - halfW, sy + halfH - corner); c.lineTo(sx - halfW, sy + halfH); c.lineTo(sx - halfW + corner, sy + halfH);
                c.moveTo(sx + halfW - corner, sy + halfH); c.lineTo(sx + halfW, sy + halfH); c.lineTo(sx + halfW, sy + halfH - corner);
                c.stroke();
                c.restore();
            }

            const ly = M.max(22, p.precinct ? sy - M.min(halfH * 0.66, 80) : sy - halfH - 12);
            const text = p.w.name || p.w.form || '奇观';
            c.font = `700 ${isFocus ? 13 : 12.5}px ${font}`;
            const tw = c.measureText(text).width;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            const dx = sx - tw / 2 - 9;
            c.fillStyle = p.pal.ruined ? '#8f7d5e' : '#c08e32';
            c.strokeStyle = '#3f2c12'; c.lineWidth = 0.9;
            c.beginPath();
            c.moveTo(dx, ly - 4.5); c.lineTo(dx + 4.5, ly); c.lineTo(dx, ly + 4.5); c.lineTo(dx - 4.5, ly);
            c.closePath(); c.fill(); c.stroke();
            c.lineWidth = 3.8; c.strokeStyle = 'rgba(250,244,226,.94)';
            c.strokeText(text, sx + 3, ly);
            c.fillStyle = p.pal.ruined ? '#68553b' : '#5e3914';
            c.fillText(text, sx + 3, ly);
            if (boxes) boxes.push([sx - tw / 2 - 14, ly - 10, sx + tw / 2 + 10, ly + 10]);
            if (hits) hits.push({ kind: 'wonder', id: p.w.id, name: text, x: sx, y: ly, r: M.max(18, tw * 0.5) });
        }
    }


    function placementOf(renderer, wonderId) {
        const clean = String(wonderId ?? '').replace(/^wonder:/, '');
        return renderer?._wonderPlacements?.find(p => String(p.w.id) === clean) || null;
    }

    function anchorOf(renderer, wonderId) {
        return wonderId == null ? renderer?._wonderPlacements?.[0] || null : placementOf(renderer, wonderId);
    }

    function isInsideWonder(renderer, wx, wy) {
        return (renderer?._wonderPlacements || []).some(p => {
            const [x, y] = toLocal(p, wx, wy);
            return M.abs(x) <= p.bw / 2 + EPS && M.abs(y) <= p.bd / 2 + EPS;
        });
    }

    G.TownWonderGrounds = {
        planWonderLayout, resolvePlacements, ensurePlacements, scenePlans, drawWorldLayer, drawScreenLayer,
        placementOf, anchorOf, isInsideWonder, microSpan, geoglyphLines
    };
})(typeof window !== 'undefined' ? window : globalThis);
