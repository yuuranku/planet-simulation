/* 重大工程原版融合渲染引擎（1.6.7）
 * 严格遵循原版地图（app/map.js）河流、道路与疆界画法，彻底取消亮橙色悬停高光与多余重绘：
 *   - 零荧光橙色悬停外晕：鼠标悬停工程仅显示悬浮信息卡与切换指针，保持底图沉静克制；
 *   - 自动跳过被长城升格替代的旧烽燧分段（seg.supersededBy）与整体 superseded 工程；
 *   - 运河端点绘 2.2px 微型水闸圆环收口，无要塞长城端点绘 3.2px 深墨石墩收口；
 *   - 远景 lv === 0 完全隐藏点状工程，中近景按最小屏幕像素间距避让。 */
(function (G: any) {
    'use strict';

    const PAPER_HALO = 'rgba(255,255,255,.82)';
    const COMPO_HALO = 'rgba(240,232,212,.72)';
    const DEFAULT_RIVER = '#4b8fc6';

    function layerOfWork(w: any) {
        if (w.geom === 'point') return 'point';
        if (w.geom !== 'line') return null;
        const st = w.style || 'road';
        if (st === 'canal') return 'canal';
        if (st === 'wall' || st === 'beacon' || st === 'coastdef') return 'defense';
        return 'transport';
    }

    function samplePolyline(pts: any, stepPx: any) {
        const out: any = [];
        if (pts.length < 2) return out;
        let carry = stepPx * 0.5;
        for (let i = 1; i < pts.length; i++) {
            const x0 = pts[i - 1][0], y0 = pts[i - 1][1], x1 = pts[i][0], y1 = pts[i][1];
            const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
            if (len < 0.01) continue;
            const ang = Math.atan2(dy, dx);
            let d = carry;
            while (d <= len) {
                const t = d / len;
                out.push({ x: x0 + dx * t, y: y0 + dy * t, ang });
                d += stepPx;
            }
            carry = d - len;
        }
        return out;
    }

    function tracePoints(c: any, pts: any) {
        if (pts.length < 2) return;
        c.beginPath();
        c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    }

    function clipPolylineProgress(pts: any, frac: any) {
        if (frac >= 0.999 || pts.length < 2) return pts;
        if (frac <= 0.001) return [];
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const target = total * frac;
        const out = [pts[0]];
        let acc = 0;
        for (let i = 1; i < pts.length; i++) {
            const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            if (acc + d >= target) {
                const t = d > 1e-4 ? (target - acc) / d : 0;
                out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
                break;
            }
            out.push(pts[i]);
            acc += d;
        }
        return out;
    }

    function drawWorkLineSeg(c: any, pts: any, style: any, state: any, opts: any) {
        if (pts.length < 2) return;
        const { detailed, progress, freshDone, lv, zr, compo, riverColor, terminals } = opts || {};
        const drawPts = progress !== undefined && progress < 1 ? clipPolylineProgress(pts, progress) : pts;
        if (drawPts.length < 2) return;

        const isRuin = state === 'ruin' || state === 'abandoned';
        const isDecay = state === 'decay' || state === 'breach';
        const zrVal = Math.max(1, zr || (lv >= 3 ? 18 : lv === 2 ? 7 : lv === 1 ? 2.5 : 1));
        const wf = Math.min(2.4, 0.85 + 0.35 * Math.log2(zrVal));
        const rw = Math.min(1.9, 0.85 + 0.28 * Math.log2(zrVal));
        const zoomF = Math.min(1.35, 0.85 + 0.16 * Math.log2(zrVal));

        c.save();
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.globalAlpha = isRuin ? 0.62 : isDecay ? 0.84 : 0.98;

        // 1. 大运河 / 地峡运河
        if (style === 'canal') {
            const col = riverColor || (compo ? '#4d7590' : DEFAULT_RIVER);
            const baseW = Math.max(lv === 0 ? 0.9 : 0.65, 1.55 * wf * (lv === 0 ? 1.25 : 1) * (compo ? 0.72 : 1));
            if (compo && !isRuin) {
                c.save();
                c.translate(0.8, 0.9);
                tracePoints(c, drawPts);
                c.strokeStyle = 'rgba(244,237,224,.8)';
                c.lineWidth = Math.max(lv === 0 ? 0.8 : 0.6, 1.55 * wf * 0.75);
                c.stroke();
                c.restore();
            }
            tracePoints(c, drawPts);
            c.strokeStyle = col;
            c.lineWidth = isRuin ? Math.max(0.8, baseW * 0.78) : baseW;
            if (isRuin) c.setLineDash([4, 3]);
            c.stroke();
            c.setLineDash([]);
            if (detailed && !isRuin && lv >= 1) {
                const locks = samplePolyline(drawPts, lv >= 2 ? 28 : 38);
                c.strokeStyle = compo ? 'rgba(54,84,104,.75)' : 'rgba(45,102,148,.78)';
                c.lineWidth = 0.85;
                c.beginPath();
                const half = Math.min(2.2, baseW * 0.72 + 0.65);
                for (const tk of locks) {
                    const nx = -Math.sin(tk.ang) * half, ny = Math.cos(tk.ang) * half;
                    c.moveTo(tk.x - nx, tk.y - ny);
                    c.lineTo(tk.x + nx, tk.y + ny);
                }
                c.stroke();
            }
            // 运河两端 2.2px 微型水闸圆环收口
            if (!isRuin && lv >= 1 && (progress === undefined || progress >= 0.99)) {
                const ends = [drawPts[0], drawPts[drawPts.length - 1]];
                c.fillStyle = compo ? '#eef3f4' : '#e6f2fa';
                c.strokeStyle = col;
                c.lineWidth = 1.05;
                for (const ep of ends) {
                    c.beginPath();
                    c.arc(ep[0], ep[1], 2.2, 0, Math.PI * 2);
                    c.fill();
                    c.stroke();
                }
            }
        }
        // 2. 长城 / 烽燧线 / 海防线
        else if (style === 'wall' || style === 'beacon' || style === 'coastdef') {
            const haloCol = compo ? 'rgba(240,232,212,.52)' : 'rgba(255,255,255,.62)';
            const inkCol = style === 'coastdef'
                ? (compo ? '#425d6d' : '#3c5a6e')
                : (compo ? '#5a4230' : '#524034');
            tracePoints(c, drawPts);
            c.strokeStyle = haloCol;
            c.lineWidth = 2.35 * zoomF;
            c.stroke();

            tracePoints(c, drawPts);
            c.strokeStyle = inkCol;
            c.lineWidth = (detailed ? 1.15 : 0.95) * zoomF;
            if (isRuin || style === 'beacon') c.setLineDash(style === 'beacon' ? [2.2, 5.2] : [3.8, 3]);
            c.stroke();
            c.setLineDash([]);

            if (lv >= 1 && style === 'wall' && !isRuin) {
                const ticks = samplePolyline(drawPts, lv >= 2 ? 13 : 19);
                c.strokeStyle = inkCol;
                c.lineWidth = detailed ? 0.95 : 0.85;
                c.beginPath();
                const len = (detailed ? 1.95 : 1.55) * zoomF;
                for (const tk of ticks) {
                    const nx = -Math.sin(tk.ang) * len, ny = Math.cos(tk.ang) * len;
                    c.moveTo(tk.x, tk.y);
                    c.lineTo(tk.x + nx, tk.y + ny);
                }
                c.stroke();
                // 无要塞长城端点绘 3.2px 深墨石墩收口
                if (progress === undefined || progress >= 0.99) {
                    const endIdx = [0, drawPts.length - 1];
                    for (let ei = 0; ei < 2; ei++) {
                        const term = Array.isArray(terminals) ? terminals[ei] : null;
                        if (term && term.kind === 'fort') continue;
                        const ep = drawPts[endIdx[ei]];
                        c.fillStyle = inkCol;
                        c.strokeStyle = haloCol;
                        c.lineWidth = 0.9;
                        c.fillRect(ep[0] - 1.6, ep[1] - 1.6, 3.2, 3.2);
                        c.strokeRect(ep[0] - 1.6, ep[1] - 1.6, 3.2, 3.2);
                    }
                }
            } else if (detailed && lv >= 1 && style === 'beacon') {
                const posts = samplePolyline(drawPts, lv >= 2 ? 16 : 22);
                c.fillStyle = '#6b4c32';
                for (const tk of posts) c.fillRect(tk.x - 1.1, tk.y - 1.1, 2.2, 2.2);
            }
        }
        // 3. 铁路干线
        else if (style === 'rail') {
            c.lineCap = 'butt';
            tracePoints(c, drawPts);
            c.strokeStyle = '#fff5d9'; c.lineWidth = 4.8 * rw; c.stroke();
            c.strokeStyle = '#222f3d'; c.lineWidth = 3.35 * rw; c.stroke();
            c.strokeStyle = '#fff9e9'; c.lineWidth = 1.68 * rw;
            c.setLineDash([3.6 * rw, 3.6 * rw]); c.stroke(); c.setLineDash([]);
            if (!isRuin && lv >= 1) for (const [x,y] of [drawPts[0], drawPts.at(-1)]) {
                c.fillStyle = '#1f303b'; c.fillRect(x-5, y-5, 10, 10);
                c.fillStyle = '#ffe6a1'; c.fillRect(x-3, y-3, 6, 6);
            }
        }
        // 4. 驰道 / 栈道
        else {
            const isPlank = style === 'plank';
            const casingCol = compo ? COMPO_HALO : PAPER_HALO;
            const coreCol = isPlank
                ? (compo ? '#855732' : '#a66534')
                : (compo ? '#8d3c28' : '#a3533b');
            tracePoints(c, drawPts);
            c.strokeStyle = casingCol;
            c.lineWidth = (isPlank ? 2.15 : 2.5) * rw;
            c.stroke();
            tracePoints(c, drawPts);
            c.strokeStyle = coreCol;
            c.lineWidth = (isPlank ? (detailed ? 1.25 : 1.05) : (detailed ? 1.6 : 1.35)) * rw;
            if (isRuin) c.setLineDash([4, 3]);
            else if (isPlank && !detailed) c.setLineDash([5, 2.5]);
            c.stroke();
            c.setLineDash([]);
        }

        // 时间线刚落成的极淡琥珀提示
        if (freshDone) {
            tracePoints(c, drawPts);
            c.strokeStyle = 'rgba(230, 174, 48, .38)';
            c.lineWidth = 3.4;
            c.stroke();
        }
        c.restore();
    }

    function drawWorks(c: any, view: any, works: any, opts: any) {
        if (!works || !works.length) return { workHits: [], workPoints: [] };
        opts = opts || {};
        const { W, vx, vy, s, vw, vh, lv } = view;
        const zr = view.zr || (lv >= 3 ? 18 : lv === 2 ? 7 : lv === 1 ? 2.5 : 1);
        const poiLv = zr < 2.2 ? 0 : zr < 5.0 ? 1 : zr < 11.0 ? 2 : 3;
        const detailed = !!opts.detailed;
        const year = opts.year;
        const catFilter = opts.catFilter || null;
        const onlyAlive = !!opts.onlyAlive;
        const layers = opts.layers ? new Set(opts.layers) : null;
        const compo = !!opts.compo;
        const riverColor = opts.riverColor || (compo ? '#4d7590' : DEFAULT_RIVER);
        const workHits = [], workPoints = [];
        const copies = (view.copies && view.copies.length) ? view.copies : [-1, 0, 1];
        const CATS = (G.DataWorks && G.DataWorks.CATS) || {};

        // 1. 线性重大工程（自动过滤被长城升格替代的旧烽燧段）
        const wantLine = !layers || layers.has('canal') || layers.has('defense') || layers.has('transport');
        if (wantLine) {
            for (const w of works) {
                if (w.geom !== 'line') continue;
                if (year === undefined && w.now === 'superseded') continue;
                const lyr = layerOfWork(w);
                if (layers && !layers.has(lyr)) continue;
                if (catFilter && catFilter[w.cat] === 0) continue;
                if (lv === 0 && !detailed && w.lenKm < 380 && w.style !== 'rail' && w.proto !== 'work-great-wall' && w.proto !== 'work-grand-canal' && w.proto !== 'work-isthmus-canal') continue;
                for (const seg of (w.segs || [])) {
                    if (year === undefined && seg.supersededBy) continue;
                    if (year !== undefined && seg.start > year) continue;
                    const st = year !== undefined ? stateAtYear(seg, year) : seg.now;
                    if (st === 'superseded') continue;
                    if (onlyAlive && (st === 'ruin' || st === 'abandoned')) continue;
                    if (!seg.pts || seg.pts.length < 4) continue;
                    let progress = 1, freshDone = false;
                    if (year !== undefined && seg.done && year < seg.done) {
                        progress = Math.max(0.05, (year - seg.start) / Math.max(1, seg.done - seg.start));
                    } else if (year !== undefined && seg.done && year >= seg.done && year <= seg.done + 6) {
                        freshDone = true;
                    }
                    const unwrapped = [];
                    let prevX = seg.pts[0];
                    for (let i = 0; i + 1 < seg.pts.length; i += 2) {
                        let gx = seg.pts[i];
                        if (i > 0 && Math.abs(gx - prevX) > W * 0.5) {
                            gx += Math.round((prevX - gx) / W) * W;
                        }
                        prevX = gx;
                        unwrapped.push(gx, seg.pts[i + 1]);
                    }
                    for (const cp of copies) {
                        const screenPts: any = [];
                        let anyIn = false;
                        for (let i = 0; i + 1 < unwrapped.length; i += 2) {
                            const px = vx + (unwrapped[i] + cp * W) * s, py = vy + unwrapped[i + 1] * s;
                            if (px >= -80 && px <= vw + 80 && py >= -80 && py <= vh + 80) anyIn = true;
                            screenPts.push([px, py]);
                        }
                        if (!anyIn && !screenPts.some(([x,y]: any,i: any)=>i && Math.min(x,screenPts[i-1][0])<=vw+80 && Math.max(x,screenPts[i-1][0])>=-80 && Math.min(y,screenPts[i-1][1])<=vh+80 && Math.max(y,screenPts[i-1][1])>=-80)) continue;
                        drawWorkLineSeg(c, screenPts, w.style || 'road', st, {
                            detailed, progress, freshDone, lv, zr, compo, riverColor, terminals: seg.terminals
                        });
                        workHits.push({ type: 'line', work: w, seg, pts: progress<1?clipPolylineProgress(screenPts,progress):screenPts });
                    }
                }
            }
        }

        // 2. 精准点状重大工程（lv=0 严格隐藏，lv>=1 按声望与屏幕最小像素间距克制排布）
        const wantPoint = !layers || layers.has('point');
        if (wantPoint && poiLv >= 1) {
            const minSep = poiLv === 1 ? 82 : poiLv === 2 ? 48 : 26;
            const placedPts: any = [];
            const sortedPts = works.filter((w: any) => w.geom === 'point').sort((a: any, b: any) => (b.prestige || 70) - (a.prestige || 70));
            for (const w of sortedPts) {
                if (catFilter && catFilter[w.cat] === 0) continue;
                const seg = w.segs && w.segs[0];
                if (!seg || (year !== undefined && seg.start > year)) continue;
                const st = year !== undefined ? stateAtYear(seg, year) : seg.now;
                if (onlyAlive && (st === 'ruin' || st === 'abandoned')) continue;
                if (poiLv === 1 && (w.prestige || 70) < 76) continue;
                const cat = CATS[w.cat] || { col: '#3a4a58' };
                const ptR = poiLv >= 2 ? 5.6 : 5.0;
                for (const cp of copies) {
                    const px = vx + (w.x + cp * W) * s, py = vy + w.y * s;
                    if (px < -24 || px > vw + 24 || py < -24 || py > vh + 24) continue;
                    if (minSep > 0 && placedPts.some((q: any) => Math.hypot(q[0] - px, q[1] - py) < minSep)) continue;
                    placedPts.push([px, py]);
                    if (G.MapIcons && G.MapIcons.drawWorkPoint) {
                        G.MapIcons.drawWorkPoint(c, px, py, w.glyph || 'workDam', cat.col, st, ptR);
                    }
                    workPoints.push({ work: w, seg, x: px, y: py, r: ptR });
                }
            }
        }

        return { workHits, workPoints };
    }

    function stateAtYear(seg: any, year: any) {
        if (!seg || !seg.log || !seg.log.length) return seg?.now || 'active';
        let st = 'build';
        for (const row of seg.log) {
            if (row[0] > year) break;
            st = row[1] === 'repair' ? 'active' : row[1];
        }
        return st;
    }

    function wonderStateAtYear(w: any, year: any) {
        if (!w || year < w.start) return null;
        let st = 'build';
        for (const row of (w.log || [])) {
            if (row[0] > year) break;
            st = row[1] === 'fix' ? 'whole' : row[1] === 'rediscover' ? 'ruin' : row[1];
        }
        return st;
    }

    function distToSeg(px: any, py: any, ax: any, ay: any, bx: any, by: any) {
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }

    function hitWork(sx: any, sy: any, cache: any, _view: unknown, maxDist = 8) {
        if (!cache) return null;
        let bestPt = null, bdPt = 9.5;
        for (const p of (cache.workPoints || [])) {
            const d = Math.hypot(p.x - sx, p.y - sy);
            if (d <= bdPt) { bdPt = d; bestPt = { work: p.work, seg: p.seg }; }
        }
        if (bestPt) return bestPt;
        let best = null, bd = maxDist;
        for (const h of (cache.workHits || [])) {
            if (h.type === 'line') {
                const pts = h.pts;
                for (let i = 1; i < pts.length; i++) {
                    const d = distToSeg(sx, sy, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
                    if (d < bd) { bd = d; best = { work: h.work, seg: h.seg }; }
                }
            }
        }
        return best;
    }

    G.PoiRender = { drawWorks, drawWorkLineSeg, hitWork, stateAtYear, wonderStateAtYear, layerOfWork };
})(window);
