    function commitRiverStroke(g: any) {
        const d = doc(), pts = g.pts;
        if (pts.length < 4)
            return;
        const idx = simplifyIdx(pts, 0.8), knots = [];
        for (const i of idx)
            knots.push(pts[i * 2], clampStudio(pts[i * 2 + 1], 0, d.H - 0.001));
        const dr = S.riverDraft;
        if (dr) {
            const k = dr.knots;
            let start = 0;
            const sh = Math.round((k[k.length - 2] - knots[0]) / d.W) * d.W;
            if (Math.hypot(knots[0] + sh - k[k.length - 2], knots[1] - k[k.length - 1]) < 1.2)
                start = 2;
            for (let i = start; i < knots.length && k.length < 800; i += 2)
                k.push(knots[i] + sh, knots[i + 1]);
            const ex = k[k.length - 2], ey = k[k.length - 1];
            const hit = riverConnection(ex, ey, g.pointerType, null, k.slice(-4,-2));
            if (hit && riverDraftLength(k) >= 1.5)
                finishRiverDraft(hit);
            else {
                riverUi();
                riverHint();
            }
            return;
        }
        if (riverDraftLength(knots) < 1.5) {
            hint('按住从源头拖到入海或入湖处，或者一个一个点出节点');
            return;
        }
        if (outletWater(d)(knots[0],knots[1])) { hint('请从陆地或现有河道开始，再向下游绘制'); return; }
        S.riverDraft = { knots: knots.slice(0, 800), size: S.riverWidth, pointerType: g.pointerType };
        finishRiverDraft();
        if (S.riverDraft) {
            // 徒手单笔起河若因自交等校验未提交，不保留悬空草稿节点。
            S.riverDraft = null;
            riverUi();
        }
    }
    // 截断：松手抽稀笔迹（误差 0.2 格），存成全图比例
    function commitRiverGesture(g: any) {
        const d = doc(), pts = g.pts;
        let len = 0;
        for (let k = 2; k < pts.length; k += 2)
            len += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
        if (pts.length < 4 || len < 0.5) {
            hint('截断时按住拖过河道');
            return;
        }
        let out = [];
        for (const k of simplifyIdx(pts, 0.2))
            out.push(+(wrapX(pts[k * 2]) / d.W).toFixed(6), +(clampStudio(pts[k * 2 + 1], 0, d.H - 0.001) / d.H).toFixed(6));
        if (out.length > 4000)
            out = out.filter((_, i) => (i >> 1) % Math.ceil(out.length / 4000) === 0 || i >= out.length - 2);
        const size = Math.min(3, S.riverSize), W = d.W * 2, cells = new Set();
        const drafts = (d.rivers || []).filter((r: any) => r.k === 'draw').map(riverView);
        let hitDraft = false;
        // The displayed bend can lie outside its physical drainage cell.
        for (let i = 2; i < pts.length; i += 2) {
            const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
            const steps = Math.ceil(Math.hypot(dx, dy) * 4);
            for (let step = 0; step <= steps; step++) {
                const ratio = steps ? step / steps : 0, x = ax + dx * ratio, y = ay + dy * ratio;
                const hit = nearbyGenerated(d, x, y, size / 2 + 0.25);
                if (hit && cells.size < 2000) cells.add(hit.cell);
                if (!hitDraft) hitDraft = drafts.some((v: any) => projectRiver(v, x, y, size / 2 + 0.25));
            }
        }
        if (!cells.size && !hitDraft) { hint('请把截断笔迹拖过一条可见河流'); return; }
        const item = { id: C.newId(), k: 'cut', s: size, p: out,
            ...(cells.size && { cutCells: { width: W, cells: [...cells] } }) };
        addRiver(item, '河道已断开。点右侧“预览水系与气候”可重算下游来水');
    }
    // 编辑：按下时判断是拖节点、在线上加节点（拖动）、选一段（轻点）还是改选别的河
    function beginRiverEdit(e: PointerEvent, x: number, y: number) {
        const d = doc(), sel = selRiver(), radius = riverRadius(e.pointerType);
        const g: any = { pointerId: e.pointerId, kind: 'edit', sx: e.offsetX, sy: e.offsetY, x, y, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: false };
        if (sel) {
            g.river = sel.r;
            g.view = sel.v;
            g.node = nearKnot(sel.v, x, y, radius);
            if (g.node == null)
                g.hit = projectRiver(sel.v, x, y, radius);
        }
        if (g.node == null && !g.hit) {
            g.pick = riverAt(d, x, y, 'draw');
            if (!g.pick) {
                const hit = nearbyGenerated(d,x,y,radius);
                if (hit) {
                    g.pick = selectGenerated(hit, d);
                    g.generated = !!g.pick && !(d.rivers || []).includes(g.pick);
                }
            }
        }
        S.riverGesture = g;
    }
    function moveRiverEdit(g: any, e: any, x: any, y: any) {
        if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < g.tolerance)
            return;
        g.moved = true;
        if (!g.view || (g.node == null && !g.hit))
            return;
        const d = doc();
        if (g.node == null && g.view.knots.length >= 800) {
          if (!g.hitLimit) toast('一条河最多 400 个节点');
          g.hitLimit = true;
          return;
        }
        if (!g.knots) {
            g.knots = g.view.knots.slice();
            g.w = g.view.w.slice();
            if (g.node == null) {
                const at = g.hit.seg + 1;
                g.knots.splice(at * 2, 0, g.hit.x, g.hit.y);
                g.w.splice(at, 0, g.w[at - 1]);
                g.node = at;
            }
            g.ox = g.knots[g.node * 2];
            g.oy = g.knots[g.node * 2 + 1];
        }
        g.knots[g.node * 2] = g.ox + (x - g.x);
        g.knots[g.node * 2 + 1] = clampStudio(g.oy + (y - g.y), 0, d.H - 0.001);
        let outlet = g.river.outlet;
        if (g.node === g.knots.length / 2 - 1) {
            g.snap = riverConnection(g.knots.at(-2), g.knots.at(-1), e.pointerType, g.river, g.knots.slice(-4,-2));
            if (g.snap) { g.knots[g.knots.length-2] = g.snap.x; g.knots[g.knots.length-1] = g.snap.y; }
            outlet = g.snap?.outlet || null;
        }
        g.preview = validRiverKnots(g.knots) ? riverFromKnots(g.river.id, g.knots, g.w, outlet) : null;
        draw();
    }
    function completeRiverEdit(g: any, e: any) {
        if (e.type !== 'pointerup') {
            draw();
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        moveRiverEdit(g, e, x, y);
        if (g.preview) {
            const seg = g.node > 0 ? g.node - 1 : 0;
            S.riverSel = { id: g.river.id, node: g.node, seg: S.riverSel?.seg != null && g.knots.length === g.view.knots.length ? S.riverSel.seg : seg };
            replaceRiver(g.river, g.preview, '已调整河道：重新预览水系后按新河道计算');
            riverUi();
            return;
        }
        if (g.moved) {
            draw();
            return;
        }
        if (g.node != null) {
            S.riverSel = { id: g.river.id, node: g.node, seg: g.node > 0 ? g.node - 1 : 0 };
        }
        else if (g.hit) {
            S.riverSel = { id: g.river.id, node: null, seg: g.hit.seg };
        }
        else if (g.pick) {
            if (g.generated) S.generatedSelection = g.pick;
            const v = riverView(g.pick), hit = projectRiver(v, x, y, riverRadius(e.pointerType));
            S.riverSel = { id: g.pick.id, node: null, seg: hit ? hit.seg : 0 };
            if (!matchMedia('(max-width: 980px)').matches) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
        }
        else
            S.riverSel = null;
        riverUi();
        riverHint();
    }
    function syncRiverWidthLabel(metres: number) {
        const label = ui.panel.querySelector('[data-river-segment-width]');
        if (label) label.textContent = metres ? metres + ' 米' : '随流量自动';
        const seg = S.riverSel?.seg;
        const button = ui.panel.querySelector('[data-river-seg].on');
        if (button && seg != null) button.textContent = (seg + 1) + '·' + (metres ? metres + ' m' : '自动');
    }
    function riverWidthValue(field: any, automatic: any) {
        if (!field.validity.valid) return NaN;
        return !field.value && automatic ? 0 : field.valueAsNumber;
    }
    function previewRiverWidth(field: any) {
        const selected = selRiver();
        if (!selected) return;
        const { r, v, seg } = selected, metres = riverWidthValue(field, seg > 0 || !!r.channel);
        const valid = Number.isFinite(metres);
        if (valid && metres !== v.w[seg]) {
            const widths = v.w.slice();
            widths[seg] = metres;
            S.riverWidthPreview = { river: r, widths };
        } else {
            S.riverWidthPreview = null;
        }
        syncRiverWidthLabel(valid ? metres : v.w[seg]);
        draw();
    }
    // Changing a width keeps the original centerline and creates one undo step.
    function setSegWidth(level: any) {
        const previewed = S.riverWidthPreview;
        S.riverWidthPreview = null;
        const sel = selRiver();
        if (!sel)
            return;
        const { r, v, seg } = sel;
        if (seg === 0 && !level && !r.channel) {
            hint('第一段决定源头水量，不能设为自动');
            return;
        }
        if (v.w[seg] === level) {
            if (previewed) { syncRiverWidthLabel(level); draw(); }
            return;
        }
        const w = v.w.slice();
        w[seg] = level;
        const item = { ...r, j: v.j.slice(), w };
        replaceRiver(r, item, `第 ${seg + 1} 段设为${level ? level + ' 米' : '自动'}，地图已更新河线`);
        riverUi();
    }
    function riverAddNode() {
        const sel = selRiver();
        if (!sel)
            return;
        const { r, v, seg } = sel, P = v.pts, a = v.j[seg], b = v.j[seg + 1];
        if (v.j.length >= 400) {
          toast('一条河最多 400 个节点');
          return;
        }
        let len = 0;
        for (let i = a + 1; i <= b; i++)
            len += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
        if (len < 0.5) {
            hint('这一段太短，放大地图再加节点');
            return;
        }
        let rest = len / 2, mx = P[a * 2], my = P[a * 2 + 1];
        for (let i = a + 1; i <= b; i++) {
            const l = Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
            if (l && rest <= l) {
                mx = P[i * 2 - 2] + (P[i * 2] - P[i * 2 - 2]) * rest / l;
                my = P[i * 2 - 1] + (P[i * 2 + 1] - P[i * 2 - 1]) * rest / l;
                break;
            }
            rest -= l;
        }
        const knots = v.knots.slice(), w = v.w.slice();
        knots.splice((seg + 1) * 2, 0, mx, my);
        w.splice(seg + 1, 0, w[seg]);
        if (!validRiverKnots(knots)) return;
        const item = riverFromKnots(r.id, knots, w);
        S.riverSel = { id: r.id, node: seg + 1, seg };
        replaceRiver(r, item, '已加节点：拖动它调弯；新分出的下半段宽度为“自动”');
        riverUi();
    }
    function riverDelNode() {
        const sel = selRiver();
        if (!sel || sel.node == null)
            return;
        const { r, v, node } = sel, n = v.knots.length / 2;
        if (n <= 2) {
            hint('河至少要保留源头和河口两个节点');
            return;
        }
        const knots = v.knots.slice(), w = v.w.slice();
        knots.splice(node * 2, 2);
        if (node === 0) {
            const first = w.shift();
            if (!w[0])
                w[0] = first;
        }
        else if (node === n - 1)
            w.pop();
        else
            w.splice(node, 1);
        if (!validRiverKnots(knots)) return;
        const item = riverFromKnots(r.id, knots, w, node === n - 1 ? null : r.outlet);
        S.riverSel = { id: r.id, node: null, seg: Math.max(0, Math.min(node - 1, w.length - 1)) };
        replaceRiver(r, item, '已删除节点');
        riverUi();
    }
    function riverDelete() {
        const sel = selRiver(), d = doc();
        if (!sel)
            return;
        S.riverSel = null;
        if (sel.r === S.generatedSelection) { S.generatedSelection = null; riverUi(); riverHint(); return; }
        setRivers(d, d.rivers.filter((r: any) => r !== sel.r), '已删除一条手绘河道：重新预览水系后恢复原来的流向');
        riverUi();
        riverHint();
    }
    // 预览水系里河道的线宽（按流量 / 门槛）；编辑时的示意宽度与之一致
    const riverStroke = (q: any) => Math.min(3.2, 0.5 + Math.log2(Math.max(0.5, q)) * 0.35) * 1.4 + 0.25;
    const authoredStroke = (m: any, px: any) => G.Hydro.riverWidthPixels(m, S.metresPerCell * px);
    const nativeRiverStrokes = new WeakMap();
    function nativeAutoStrokes(v: any, layer: any) {
        const channel = v.r.channel, R = layer?.field;
        if (!channel || channel.reshaped || !R) return null;
        const cached = nativeRiverStrokes.get(v.r.p);
        if (cached?.field === R) return cached.strokes;
        const x = Math.fround(v.pts[0] * 2), y = Math.fround(v.pts[1] * 2);
        const reach = R.offs.findIndex((i: any) => R.cells[i] === channel.start && R.pts[i * 7] === x && R.pts[i * 7 + 1] === y);
        let strokes = null;
        if (reach >= 0) {
            const a = R.offs[reach], last = R.offs[reach + 1] - 1;
            const stride = Math.ceil((last - a) / 1999);
            strokes = v.j.slice(1).map((j: any, i: any) => {
                const k = Math.min(last, a + Math.round((v.j[i] + j) / 2) * stride);
                return Math.round(riverStroke(R.pts[k * 7 + 2] / layer.qth) * 5) / 5;
            });
        }
        nativeRiverStrokes.set(v.r.p, { field: R, strokes });
        return strokes;
    }
    const RIVER_INK = 'rgba(40,110,170,.9)';
    // 笔迹第一次进入海或湖的点序号（之后的部分不成河）；没进水为 null
    function riverWetFrom(v: any) {
        const d = doc(), key = d.terrainRev + '|' + (S.natRev === d.terrainRev && S.nat ? 'n' : '-');
        if (v.wetKey === key)
            return v.wet;
        const P = v.pts, n = P.length / 2;
        let a = 0;
        while (a < n && waterAt(P[a * 2], P[a * 2 + 1]))
            a++;
        let wet = null;
        for (let i = a + 1; i < n; i++)
            if (waterAt(P[i * 2], P[i * 2 + 1])) {
                wet = i;
                break;
            }
        v.wetKey = key;
        v.wet = wet;
        return wet;
    }
    function riverPaths(v: any) {
        const wet = riverWetFrom(v), cut = riverPreview()?.cut;
        if (v.paths && v.paths.wet === wet && v.paths.cut === cut) return v.paths;
        const dry = [], P = v.pts, stop = wet == null ? Infinity : wet;
        const intersectsCut = cut?.size ? (ax: any, ay: any, bx: any, by: any) => {
            const dx = bx - ax, dy = by - ay, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 4));
            for (let n = 0; n <= steps; n++) {
                const x = Math.floor(2 * wrapX(ax + dx * n / steps)), y = Math.floor(2 * (ay + dy * n / steps));
                if (cut.has(y * v.W * 2 + x)) return true;
            }
            return false;
        } : null;
        for (let s = 0; s + 1 < v.j.length; s++) {
            const path = new Path2D();
            let open = false, drawn = false;
            for (let i = v.j[s] + 1; i <= Math.min(stop, v.j[s + 1]); i++) {
                const ax = P[i * 2 - 2], ay = P[i * 2 - 1], bx = P[i * 2], by = P[i * 2 + 1];
                if (intersectsCut?.(ax, ay, bx, by)) { open = false; continue; }
                if (!open) path.moveTo(ax, ay);
                path.lineTo(bx, by);
                open = drawn = true;
            }
            dry.push(drawn ? path : null);
        }
        let tail = null;
        if (wet != null) {
            tail = new Path2D();
            tail.moveTo(P[wet * 2], P[wet * 2 + 1]);
            for (let i = wet + 1; i < P.length / 2; i++) tail.lineTo(P[i * 2], P[i * 2 + 1]);
        }
        return v.paths = { dry, tail, wet, cut };
    }
    function paintRiver(v: any, px: any, layer: any, widths = v.w) {
        const { dry, tail } = riverPaths(v);
        if (tail && (S.tool === 'riverEdit' || S.tool === 'riverDraw')) {
            ctx.strokeStyle = 'rgba(70,80,92,.55)';
            ctx.lineWidth = px;
            ctx.setLineDash([3 * px, 3 * px]);
            ctx.stroke(tail);
            ctx.setLineDash([]);
        }
        const levels = riverLevels(widths, v.r.channel);
        const auto = levels.includes(0) ? nativeAutoStrokes(v, layer) : null;
        ctx.strokeStyle = RIVER_INK;
        dry.forEach((path: any, i: any) => {
            if (!path) return;
            ctx.lineWidth = (levels[i] ? authoredStroke(levels[i], px) : (auto?.[i] ?? 1.25)) * px;
            ctx.stroke(path);
        });
    }
    function drawRiverEdits(sc: any, layer: any) {
        const d = doc(), px = 1 / sc, W = d.W, H = d.H, g = S.riverGesture, widthPreview = S.riverWidthPreview;
        if (!layer.draw.length && !layer.cuts.length && !g && !widthPreview)
            return;
        const line = (p: any, scaled: any) => {
            const P = new Path2D();
            let x = scaled ? p[0] * W : p[0], y = scaled ? p[1] * H : p[1];
            P.moveTo(x, y);
            for (let k = 2; k + 1 < p.length; k += 2) {
                let dx = (scaled ? p[k] * W : p[k]) - (scaled ? p[k - 2] * W : p[k - 2]);
                if (scaled && dx > W / 2)
                    dx -= W;
                else if (scaled && dx < -W / 2)
                    dx += W;
                x += dx;
                y = scaled ? p[k + 1] * H : p[k + 1];
                P.lineTo(x, y);
            }
            return P;
        };
        const paintCut = (P: any, size: any, live: any) => {
            ctx.setLineDash([2.5 * px, 2 * px]);
            ctx.strokeStyle = 'rgba(255,250,240,.85)';
            ctx.lineWidth = (3.5 + 2 * size) * px;
            ctx.stroke(P);
            ctx.strokeStyle = live ? 'rgba(176,35,28,.9)' : 'rgba(150,52,40,.85)';
            ctx.lineWidth = (1.6 + 1.4 * size) * px;
            ctx.stroke(P);
            ctx.setLineDash([]);
        };
        const replacing = g?.preview || widthPreview?.river;
        for (const r of layer.draw) {
            if (r.id !== replacing?.id) paintRiver(riverView(r), px, layer);
        }
        if (g?.preview) paintRiver(riverView(g.preview), px, layer);
        else if (widthPreview) paintRiver(riverView(widthPreview.river), px, layer, widthPreview.widths);
        if (S.tool === 'riverCut')
            for (const r of layer.cuts) paintCut(line(r.p, true), r.s, false);
        if (g && g.kind === 'cut' && g.pts.length >= 4)
            paintCut(line(g.pts, false), Math.min(3, S.riverSize), true);
        else if (g && g.kind === 'draw' && g.moved && g.pts.length >= 4) {
            const P = line(g.pts, false), w = authoredStroke(S.riverDraft?.size || S.riverWidth, px) * px;
            ctx.strokeStyle = RIVER_INK;
            ctx.lineWidth = w;
            ctx.stroke(P);
        }
    }
    // 覆盖层：正在画的河（含跟着指针的下一段）、选中河的节点与选中段
    function drawRiverOverlay(p: any, highlight = false) {
        const d = doc(), W = d.W, H = d.H, s = p.s * dpr, px = 1 / p.s;
        let knots = null, curve = null, v = null, segPath = null, active = null, snap = null, width = 2.2;
        if (!highlight && S.tool === 'riverDraw' && S.riverDraft && !(S.riverGesture?.kind === 'draw' && S.riverGesture.moved)) {
            knots = S.riverDraft.knots.slice();
            width = authoredStroke(S.riverDraft.size, px);
            if (S.hover && S.hoverType !== 'touch') {
                const lx = knots[knots.length - 2], hx = S.hover[0] + Math.round((lx - S.hover[0]) / W) * W;
                if (S.hover[1] >= 0 && S.hover[1] < H)
                    {
                        snap = riverConnection(hx, S.hover[1], S.hoverType, null, knots.slice(-2));
                        knots.push(snap?.x ?? hx, snap?.y ?? S.hover[1]);
                    }
            }
            curve = new Path2D();
            const c = knots.length >= 4 ? naturalRiverTrace(knots, d, riverGround()).points : knots;
            curve.moveTo(c[0], c[1]);
            for (let i = 2; i < c.length; i += 2)
                curve.lineTo(c[i], c[i + 1]);
            knots = S.riverDraft.knots;
        }
        else if (S.tool === 'riverEdit') {
            const sel = selRiver();
            if (!sel)
                return;
            const g = S.riverGesture;
            v = g?.preview && g.river === sel.r ? riverView(g.preview) : sel.v;
            snap = g?.snap;
            knots = v.knots;
            active = g?.preview ? g.node : sel.node;
            const seg = g?.preview ? null : sel.seg, pendingWidth = S.riverWidthPreview;
            const lv = riverLevels(pendingWidth?.river === sel.r ? pendingWidth.widths : v.w, v.r.channel);
            if (highlight && seg != null && seg < v.w.length) {
                segPath = riverPaths(v).dry[seg];
                width = lv[seg] ? authoredStroke(lv[seg], px) : (nativeAutoStrokes(v, riverPreview())?.[seg] ?? 1.25);
            }
        }
        else
            return;
        if (highlight && !segPath) return;
        const margin = 8 * px, first = Math.floor((-p.x0 / p.s - margin) / W) - 1, last = Math.floor(((ui.cv.width / dpr - p.x0) / p.s + margin) / W) + 1;
        ctx.save();
        ctx.lineJoin = ctx.lineCap = 'round';
        for (let k = first; k <= last; k++) {
            ctx.setTransform(s, 0, 0, s, p.x0 * dpr + k * W * s, p.y0 * dpr);
            if (curve) {
                ctx.strokeStyle = RIVER_INK;
                ctx.lineWidth = width * px;
                ctx.stroke(curve);
            }
            if (highlight) {
                ctx.strokeStyle = 'rgba(255,196,60,.45)';
                ctx.lineWidth = (width + 4) * px;
                ctx.stroke(segPath);
                continue;
            }
            if (snap) {
                ctx.beginPath(); ctx.arc(snap.x, snap.y, 7 * px, 0, Math.PI * 2);
                ctx.strokeStyle = '#126b77'; ctx.lineWidth = 2 * px; ctx.stroke();
            }
            // 节点：屏幕上挤在一起的只画一个（首尾与选中节点总在）
            const occupied = new Set(), n = knots.length / 2;
            const order = [0, n - 1, ...(active != null ? [active] : []), ...Array.from({ length: n }, (_, i) => i)];
            const done = new Set();
            for (const i of order) {
                if (done.has(i) || i < 0 || i >= n)
                    continue;
                done.add(i);
                const x = knots[i * 2], y = knots[i * 2 + 1], cell = Math.floor(x * p.s / 12) + ',' + Math.floor(y * p.s / 12);
                const must = i === 0 || i === n - 1 || i === active;
                if (!must && occupied.has(cell))
                    continue;
                occupied.add(cell);
                const on = i === active, r = (on ? 5 : 4) * px;
                ctx.fillStyle = on ? '#17616a' : '#fff9e8';
                ctx.strokeStyle = on ? '#fff9e8' : '#1c4f86';
                ctx.lineWidth = 1.5 * px;
                ctx.beginPath();
                if (i === 0)
                    ctx.rect(x - r, y - r, r * 2, r * 2);
                else
                    ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
    }
    const editKeys = new WeakMap();
    function riverEditKey(edit: any) {
        if (!editKeys.has(edit)) editKeys.set(edit, JSON.stringify(edit));
        return editKeys.get(edit);
    }
    function riverPreview() {
        if (!on || S.compare || S.ro || !['water', 'province', 'roads', 'terrain', 'check'].includes(S.step)) return null;
        const d = doc(), fresh = natFresh(d), editing = S.step === 'water', fol = follow();
        if (!editing && fol && (!fresh || G.Studio.terrainPreview)) return null;
        if (!editing && !fresh && !d.rivers?.length) return null;
        const nat = fresh || editing && !fol ? S.nat : null;
        const field = nat?.rivers || (fol ? app.data?.rivers : null);
        const base = nat?.edits || (fol ? S.baseDoc?.rivers : null) || NO_RIVERS;
        const edits = d.rivers || NO_RIVERS;
        const replacing = (S.riverGesture?.preview && S.riverGesture.river) || S.riverWidthPreview?.river || null;
        const cache = S.riverLayers;
        if (cache && cache.field === field && cache.base === base && cache.edits === edits && cache.replacing === replacing) return cache;
        const prior: any = new Map(base.filter((r: any) => r.k === 'draw').map((r: any) => [r.id, r]));
        const current: any = new Map(edits.filter((r: any) => r.k === 'draw').map((r: any) => [r.id, r]));
        const draft = [...current.values()].filter(r => !prior.has(r.id) || riverEditKey(r) !== riverEditKey(prior.get(r.id)));
        const hidden = new Set([...prior.values()].filter(r => !current.has(r.id) || riverEditKey(r) !== riverEditKey(current.get(r.id))).map(r => r.id));
        const starts = new Set(), cells = new Set();
        for (const r of replacing ? [...draft, replacing] : draft) {
            if (r.channel?.width !== d.W * 2) continue;
            starts.add(r.channel.start);
            if (r.channel.reshaped)
                for (const c of r.channel.cells?.slice(0, -1) || []) cells.add(c);
        }
        if (replacing) hidden.add(replacing.id);
        const cuts = edits.filter((r: any) => r.k === 'cut');
        const cut = G.Hydro.riverCutCells(cuts, d.W * 2, d.H * 2);
        return S.riverLayers = { field, base, edits, replacing, draw: draft, hidden, starts, cells, cuts, cut, qth: field?.qth || app.data?.qth };
    }
    function hiddenRiverEdge(layer: any, reach: any, point: any) {
        const r = layer.field, from = r.cells[point - 1];
        if (layer.cut.has(from) || layer.cut.has(r.cells[point])) return true;
        const owner = r.editIds?.[(r.owners?.[point - 1] || 0) - 1];
        return owner ? layer.hidden.has(owner) : layer.cells.has(from) || layer.starts.has(r.cells[r.offs[reach]]);
    }
    const riverPathCache = new WeakMap();
    function riverPathList(layer: any, W: any) {
        const R = layer.field, hit = riverPathCache.get(layer);
        if (hit) return hit;
        const list = [], q0 = layer.qth, tiers = R.tiers;
        for (let r = 0; r + 1 < R.offs.length; r++) {
            const a = R.offs[r], b = R.offs[r + 1];
            if (b - a < 2) continue;
            const q = R.pts[(b - 1) * 7 + 2] / q0, tier = tiers ? tiers[r] : 0;
            let path: any = null, previousWidth = null, previousX = R.pts[a * 7] / 2, previousY = R.pts[a * 7 + 1] / 2;
            for (let k = a + 1; k < b; k++) {
                const x = R.pts[k * 7] / 2, y = R.pts[k * 7 + 1] / 2;
                if (hiddenRiverEdge(layer, r, k) || Math.abs(x - previousX) > W / 2) {
                    previousWidth = null;
                } else {
                    const metres = R.widths?.[k - 1] || 0;
                    const width = metres ? -metres : Math.round(riverStroke(R.pts[k * 7 + 2] / q0) * 5) / 5;
                    if (width !== previousWidth) {
                        path = new Path2D();
                        path.moveTo(previousX, previousY);
                        list.push({ q, tier, w: width, path });
                        previousWidth = width;
                    }
                    path.lineTo(x, y);
                }
                previousX = x;
                previousY = y;
            }
        }
        riverPathCache.set(layer, list);
        return list;
    }
    function strokeRivers(c: any, layer: any, W: any, sc: any) {
        const tiers = layer.field.tiers, tMax = riverLevel(), px = 1 / sc;
        c.strokeStyle = RIVER_INK;
        for (const e of riverPathList(layer, W)) {
            if (e.w > 0 && (tiers ? e.tier > tMax : e.q < 2)) continue;
            c.lineWidth = (e.w < 0 ? authoredStroke(-e.w, px) : e.w) * px;
            c.stroke(e.path);
        }
    }
    let riverLayer: any = null;
    function drawRiverLayer(layer: any, p: any, s: any, k0: any, k1: any, W: any, moving: any) {
        const cv = ui.cv, paint = (c: any) => { for (let k = k0; k <= k1; k++) {
            c.save();
            c.translate(k * W, 0);
            strokeRivers(c, layer, W, p.s);
            c.restore();
        } };
        if (moving) {
            paint(ctx);
            return;
        } // 平移、缩放时每帧视图都变，直接画
        const key = [cv.width, cv.height, s, p.x0, p.y0, k0, k1, riverLevel()].join();
        if (!riverLayer || riverLayer.layer !== layer || riverLayer.key !== key) {
            const c = riverLayer?.cv || document.createElement('canvas');
            if (c.width !== cv.width || c.height !== cv.height) {
                c.width = cv.width;
                c.height = cv.height;
            }
            const x = c.getContext('2d');
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, c.width, c.height);
            x.setTransform(s, 0, 0, s, p.x0 * dpr, p.y0 * dpr);
            x.lineJoin = x.lineCap = 'round';
            paint(x);
            riverLayer = { cv: c, layer, key };
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(riverLayer.cv, 0, 0);
        ctx.restore();
    }
    function drawVectors(sc: any) {
        const px = 1 / sc;
        // 1.5.0：湖面与河流在 drawNow 里先画（河流见 drawRiverLayer），这里只画城市边界
        const cityContext = editingCities();
        if (cityContext && S.ov.borders && S.cityCountryPath) {
            if (S.cityProvincePath) {
                ctx.strokeStyle = 'rgba(255,250,235,.55)';
                ctx.lineWidth = 1.8 * px;
                ctx.stroke(S.cityProvincePath);
                ctx.setLineDash([3 * px, 2 * px]);
                ctx.strokeStyle = 'rgba(73,68,73,.73)';
                ctx.lineWidth = px;
                ctx.stroke(S.cityProvincePath);
                ctx.setLineDash([]);
            }
            ctx.strokeStyle = 'rgba(255,250,235,.77)';
            ctx.lineWidth = 3 * px;
            ctx.stroke(S.cityCountryPath);
            ctx.strokeStyle = 'rgba(77,56,46,.74)';
            ctx.lineWidth = 1.5 * px;
            ctx.stroke(S.cityCountryPath);
            if (S.cityFrontierPath) {
                ctx.setLineDash([2 * px, 2.5 * px]);
                ctx.stroke(S.cityFrontierPath);
                ctx.setLineDash([]);
            }
            if (S.step === 'province' && S.selPath) {
                ctx.setLineDash([4 * px, 3 * px]);
                ctx.strokeStyle = 'rgba(134,66,39,.55)';
                ctx.stroke(S.selPath);
                ctx.setLineDash([]);
            }
        }
    }
    function drawVisibleRoads(view: any) {
        const d = doc(), px = 1 / view.s, margin = 5 * px;
        const left = -view.x0 * px - margin, right = (ui.cv.width / dpr - view.x0) * px + margin;
        const top = -view.y0 * px - margin, bottom = (ui.cv.height / dpr - view.y0) * px + margin;
        let selected;
        for (const road of d.roads) {
            if (!C.roadIntersects(road, d.W, left, right, top, bottom))
                continue;
            if (road.id === S.road)
                selected = road;
            else
                drawRoad(road, px, left, right);
        }
        if (selected && (S.step !== 'roads' || S.tool !== 'select' || selected.needsRebuild))
            drawRoad(selected, px, left, right, true);
    }
    function drawMapObjects(sc: any, wrapOffset: any) {
        const d = doc(), px = 1 / sc, view = vp(), pad = 512 * px, cityContext = editingCities();
        const visible = { left: -view.x0 / sc - wrapOffset - pad, right: (ui.cv.width / dpr - view.x0) / sc - wrapOffset + pad,
            top: -view.y0 / sc - pad, bottom: (ui.cv.height / dpr - view.y0) / sc + pad };
        if (S.ov.cities && ['roads', 'country', 'province', 'people', 'check', 'history'].includes(S.step)) {
            const draftCities = !follow() || ['roads', 'province'].includes(S.step), detail = draftCities ? riverLevel() : 0;
            ctx.font = `${12 * px}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            // 绘制选中的城市及名称时放在最后，以便在密集区域仍可看清。
            let selected;
            const province = S.step === 'province' && S.sel.province != null ? C.entity(d, 'province', S.sel.province) : null;
            const seatId = province?.seat ?? province?.autoSeat;
            let visibleSeat;
            for (const c of d.cities) {
                if (c.x < visible.left || c.x > visible.right || c.y < visible.top || c.y > visible.bottom)
                    continue;
                if (c.id === seatId) {
                    const a = C.cityAffiliation(d, c);
                    if (a.province === province.id && a.country === province.country) {
                        visibleSeat = c;
                        continue;
                    }
                }
                if (c.id === S.city) {
                    selected = c;
                    continue;
                }
                if (!draftCities && c.src === 'auto')
                    continue;
                const major = c.capital || c.size === 'metropolis';
                drawCity(c, px, false, draftCities && (detail >= 3 || detail >= 2 && c.size !== 'town' || major && (detail >= 1 || d.cities.length < 60) || cityContext && d.cities.length < 30));
            }
            if (visibleSeat)
                drawCity(visibleSeat, px, visibleSeat.id === S.city, true, true);
            if (selected)
                drawCity(selected, px, true, true);
        }
        if (S.step === 'people') {
            const list = d[C.TABLE[S.sub]];
            ctx.font = `${13 * px}px serif`;
            for (const e of list)
                if (e.origin) {
                    ctx.fillStyle = rgbStudio(e.color);
                    ctx.strokeStyle = '#2c241a';
                    ctx.lineWidth = 1.2 * px;
                    ctx.beginPath();
                    ctx.arc(e.origin[0], e.origin[1], 4 * px, 0, 7);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = '#2c241a';
                    ctx.fillText('⌂ ' + e.name, e.origin[0] + 6 * px, e.origin[1]);
                }
        }
        if (!cityContext && S.politicalPaths && S.ov.borders && !S.liveHuman) {
            for (const v of S.politicalPaths) {
                if (v.kind === 'province' && S.step === 'country' && S.tool !== 'annexProvince')
                    continue;
                ctx.setLineDash(v.kind === 'province' ? [3 * px, 2 * px] : []);
                ctx.strokeStyle = v.kind === 'country' ? 'rgba(255,255,255,.75)' : 'rgba(70,60,55,.65)';
                ctx.lineWidth = (v.kind === 'country' ? 2.5 : .8) * px;
                ctx.stroke(v.path);
                if (v.kind === 'country') {
                    ctx.strokeStyle = 'rgba(70,52,44,.9)';
                    ctx.lineWidth = 1.2 * px;
                    ctx.stroke(v.path);
                }
            }
            ctx.setLineDash([]);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const l of S.politicalLabels) {
                if (l.n * sc * sc < (l.kind === 'country' ? 1800 : 900))
                    continue;
                ctx.font = `${(l.kind === 'country' ? 15 : 11) * px}px "Noto Serif SC", serif`;
                ctx.lineWidth = 3 * px;
                ctx.strokeStyle = 'rgba(255,250,240,.95)';
                ctx.fillStyle = '#3c3530';
                ctx.strokeText(l.name, l.cx, l.cy);
                ctx.fillText(l.name, l.cx, l.cy);
            }
            ctx.textAlign = 'start';
        }
        if (!cityContext && S.selPath && !S.liveHuman) {
            ctx.strokeStyle = 'rgba(255,250,238,.95)';
            ctx.lineWidth = 4 * px;
            ctx.stroke(S.selPath);
            ctx.strokeStyle = '#b0261c';
            ctx.lineWidth = 2 * px;
            ctx.stroke(S.selPath);
        }
        if (S.step === 'people' && S.sub === 'language' && S.cultureOutline) {
            ctx.save();
            ctx.setLineDash([6 * px, 5 * px]);
            ctx.strokeStyle = '#fff9ed';
            ctx.lineWidth = 4 * px;
            ctx.stroke(S.cultureOutline.path);
            ctx.strokeStyle = '#522c78';
            ctx.lineWidth = 2 * px;
            ctx.stroke(S.cultureOutline.path);
            ctx.restore();
        }
        if (S.lasso && S.lasso.length > 2) {
            ctx.strokeStyle = '#b0331d';
            ctx.lineWidth = 2 * px;
            ctx.setLineDash([5 * px, 4 * px]);
            ctx.beginPath();
            for (let k = 0; k < S.lasso.length; k += 2)
                k ? ctx.lineTo(S.lasso[k], S.lasso[k + 1]) : ctx.moveTo(S.lasso[k], S.lasso[k + 1]);
            ctx.closePath();
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
    // 笔刷预览：按纬度修正的足迹圈；地形笔刷另标出主要作用区
    const displayedHumanAt = (layer: any, x: any, y: any) => layer === curLayer() && S.humanPreview ? S.humanPreview.sample(x, y) : C.humanAt(doc(), layer, x, y);
    function visibleSeed(layer: any, x: any, y: any) {
        const d = doc(), id = displayedHumanAt(layer, x, y), h = d.human;
        if (C.humanAt(d, layer, x, y) === id)
            return [x, y];
        let best = [x, y], dist = Infinity;
        const fx = Math.floor(x * 2), fy = Math.floor(y * 2);
        for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
                const xx = ((fx + dx) % h.W + h.W) % h.W, yy = fy + dy;
                if (yy < 0 || yy >= h.H)
                    continue;
                const i = yy * h.W + xx, ds = (fx + dx + .5 - x * 2) ** 2 + (yy + .5 - y * 2) ** 2;
                if (h.land[i] && h.layers[layer][i] === id && ds < dist) {
                    dist = ds;
                    best = [(xx + .5) / 2, (yy + .5) / 2];
                }
            }
        return best;
    }
    function ownerTag(x: any, y: any) {
        const d = doc(), lay = curLayer();
        if (S.ro || S.compare || !['country', 'province'].includes(S.step) || y < 0 || y >= d.H)
            return null;
        if (editingCities()) {
            const city = dragCity?.c || cityAt(x, y, cityPickRadius(S.hoverType));
            if (city) {
                const { country, province } = C.cityInfo(d, city);
                return [city.name + ' · ' + cityRegion(country, province), 0];
            }
            const px = +wrapX(x).toFixed(2) % d.W, py = Math.min(d.H - 0.01, Math.max(0, +y.toFixed(2)));
            if (!cityLand(d, x, y) || !cityLand(d, px, py))
                return ['水面 · 无法建城', 0];
            const a = C.cityAffiliation(d, { x: px, y: py });
            return [cityRegion(C.entity(d, 'country', a.country), C.entity(d, 'province', a.province)), 0];
        }
        const h = C.humanView(d), i = C.cellOf(h, x * 2, y * 2);
        if (!h.land[i])
            return null;
        const v = displayedHumanAt(lay, x, y), own = v >= 0 ? C.entity(d, lay, v) : null, sel = S.sel[lay], t = S.tool, nm = own ? own.name : lay === 'country' ? '无主之地' : '未分省';
        if (lay === 'province' && sel != null && ['paint', 'lasso', 'fill'].includes(t)) {
            const sp = C.entity(d, 'province', sel);
            if (sp && sp.country != null && C.humanAt(d, 'country', x, y) !== sp.country)
                return ['不在本国境内，涂不上', 0];
        }
        if (t === 'annexProvince') {
            const p = C.entity(d, 'province', C.humanAt(d, 'province', x, y));
            return p && p.country !== sel ? ['吞并整省 · ' + p.name, 1] : [p ? '本国省份 · ' + p.name : '这里尚未划省', 0];
        }
        if (t === 'annex')
            return own && v !== sel ? ['吞并 · ' + nm, 1] : own ? [nm + '（吞并方）', 0] : ['无主之地', 0];
        if (['paint', 'lasso', 'fill'].includes(t) && sel != null) {
            if (S.fillOnly && v !== -1)
                return [nm + ' · 保留（只填空白）', 0];
            return v === sel ? [nm + '（本' + (lay === 'country' ? '国' : '省') + '）', 0] : own ? [(lay === 'country' ? '夺取 · ' : '改划 · ') + nm, 1] : [nm + ' · 可划入', 0];
        }
        if (t === 'erase')
            return own ? [v === sel ? '擦除所选 · ' + nm : nm + ' · 保留（未选中）', v === sel ? 1 : 0] : null;
        return [nm, 0];
    }
    const roadPaths = new WeakMap();
    function drawRoad(road: any, px: any, left: any, right: any, selected = false, endpoint?: any) {
        const pts = road.pts, widthInCells = doc().W;
        let cached = roadPaths.get(pts);
        if (endpoint || !cached || cached.width !== widthInCells || cached.length !== pts.length) {
            const path = new Path2D();
            G.MapView.traceLine(path, pts, widthInCells, endpoint);
            cached = { path, width: widthInCells, length: pts.length };
            if (!endpoint)
                roadPaths.set(pts, cached);
        }
        const styles = ROAD_STYLE[road.kind];
        const [color, width] = styles[road.cls] || styles['regional'];
        ctx.setLineDash(road.kind === 'water' || road.needsRebuild ? [4 * px, 3 * px] : []);
        const path = cached.path;
        for (const k of G.MapView.lineCopies(widthInCells, path.west, path.east, left, right)) {
            ctx.save();
            ctx.translate(k * widthInCells, 0);
            if (selected) {
                ctx.strokeStyle = '#fff9e8';
                ctx.lineWidth = (width + 4) * px;
                ctx.stroke(path);
            }
            ctx.strokeStyle = color;
            ctx.lineWidth = (width + (selected ? 1.2 : 0)) * px;
            ctx.stroke(path);
            ctx.restore();
        }
        ctx.setLineDash([]);
    }
    function drawRoadOverlay(p: any, road: any, draft: any) {
        const W = doc().W, s = p.s * dpr, px = 1 / p.s;
        const hover = draft && (S.roadHover || (S.hover && { x: S.hover[0], y: S.hover[1] }));
        const end = hover && [hover.x, hover.y];
        const index = S.roadGesture?.node ?? S.roadNode;
        const knots = draft ? road.pts : C.roadKnots(road);
        const handles = draft ? [0] : visibleRoadNodes(road, index);
        const margin = 6 * px, first = Math.floor((-p.x0 / p.s - margin) / W);
        const last = Math.floor(((ui.cv.width / dpr - p.x0) / p.s + margin) / W);
        ctx.save();
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.setTransform(s, 0, 0, s, p.x0 * dpr, p.y0 * dpr);
        drawRoad(road, px, -p.x0 * px - margin, (ui.cv.width / dpr - p.x0) * px + margin, true, end);
        for (let k = first; k <= last; k++) {
            ctx.setTransform(s, 0, 0, s, p.x0 * dpr + k * W * s, p.y0 * dpr);
            for (const i of handles) {
                const x = ((knots[i * 2] % W) + W) % W, y = knots[i * 2 + 1];
                const active = !draft && i === index, radius = (active ? 5 : 4) * px;
                ctx.fillStyle = active ? '#17616a' : '#fff9e8';
                ctx.strokeStyle = active ? '#fff9e8' : '#795528';
                ctx.lineWidth = 1.5 * px;
                ctx.beginPath();
                if (i === 0 || i === knots.length / 2 - 1)
                    ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
                else
                    ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
    }
    function drawCursor() {
        const p = vp();
        if (S.step === 'roads' && !S.compare && !S.ro && S.ov.roads) {
            const draft = S.draft || S.roadGesture?.start;
            const road = draft || S.roadGesture?.preview || (S.tool === 'select' && editingRoad(doc().roads.find((r: any) => r.id === S.road)));
            if (road && !road.needsRebuild)
                drawRoadOverlay(p, road, !!draft);
        }
        if (S.step === 'water' && !S.compare && !S.ro)
            drawRiverOverlay(p);
        if (!S.hover)
            return;
        const [x, y] = S.hover, b = brush(), cl = Math.max(0.05, Math.cos((90 - (y / doc().H) * 180) * Math.PI / 180));
        const sx = (p.x0 + x * p.s) * dpr, sy = (p.y0 + y * p.s) * dpr, isB = BRUSH_TOOLS.includes(S.tool), rx = isB ? Math.min(doc().W / 3, b.size / cl) * p.s * dpr : 6 * dpr, ry = b.size * p.s * dpr;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const tag = !S.stroke && !S.lasso && ownerTag(x, y);
        if (tag) {
            ctx.font = `600 ${13 * dpr}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            const tw = ctx.measureText(tag[0]).width, w = tw + 16 * dpr, gap = rx + 10 * dpr;
            const bx = clampStudio(sx > ui.cv.width / 2 ? sx - gap - w : sx + gap, 0, Math.max(0, ui.cv.width - w));
            const bh = 22 * dpr, by = clampStudio(sy - bh / 2, 0, ui.cv.height - bh);
            ctx.fillStyle = tag[1] ? 'rgba(122,31,18,.92)' : 'rgba(251,246,234,.94)';
            ctx.strokeStyle = 'rgba(122,90,40,.5)';
            ctx.lineWidth = 1 * dpr;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(bx, by, tw + 16 * dpr, bh, 6 * dpr) : ctx.rect(bx, by, tw + 16 * dpr, bh);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = tag[1] ? '#fbf3e0' : '#2c241a';
            ctx.fillText(tag[0], bx + 8 * dpr, by + bh / 2 + 0.5 * dpr);
        }
        if (S.step === 'roads' && S.roadHover && ['road', 'waterway'].includes(S.tool)) {
            const h = S.roadHover, hx = h.x + Math.round((x - h.x) / doc().W) * doc().W, tx = (p.x0 + hx * p.s) * dpr, ty = (p.y0 + h.y * p.s) * dpr;
            ctx.beginPath();
            ctx.arc(tx, ty, 5 * dpr, 0, 2 * Math.PI);
            ctx.fillStyle = '#fff9e8';
            ctx.fill();
            ctx.lineWidth = 2 * dpr;
            ctx.strokeStyle = '#b0331d';
            ctx.stroke();
            ctx.font = `600 ${12 * dpr}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            const label = h.city ? '连接城市' : '连接道路', tw = ctx.measureText(label).width;
            ctx.fillStyle = 'rgba(251,246,234,.96)';
            ctx.fillRect(tx + 8 * dpr, ty - 10 * dpr, tw + 10 * dpr, 20 * dpr);
            ctx.fillStyle = '#7a1f12';
            ctx.fillText(label, tx + 13 * dpr, ty);
        }
        if (!isB)
            return;
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = 'rgba(255,255,255,.95)';
        ctx.beginPath();
        const fineCursor = b.size < 1;
        if (fineCursor) {
            const r = Math.max(1.5 * dpr, b.size * p.s * dpr), g = r + 4 * dpr, L = 7 * dpr;
            ctx.arc(sx, sy, r, 0, 7);
            ctx.moveTo(sx - g - L, sy);
            ctx.lineTo(sx - g, sy);
            ctx.moveTo(sx + g, sy);
            ctx.lineTo(sx + g + L, sy);
            ctx.moveTo(sx, sy - g - L);
            ctx.lineTo(sx, sy - g);
            ctx.moveTo(sx, sy + g);
            ctx.lineTo(sx, sy + g + L);
        }
        else
            ctx.ellipse(sx, sy, rx, ry, 0, 0, 7);
        ctx.stroke();
        ctx.lineWidth = 1 * dpr;
        ctx.strokeStyle = 'rgba(15,52,57,.85)';
        ctx.stroke();
        if (['raise', 'lower', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'smooth', 'eraseT'].includes(S.tool)) {
            ctx.setLineDash([3 * dpr, 3 * dpr]);
            ctx.beginPath();
            ctx.ellipse(sx, sy, rx * 0.5, ry * 0.5, 0, 0, 7);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
    // ---------- 指针 ----------
    const ptrs = new Map<number, [number, number]>();
    let panning: any = null, pinch: any = null, dragCity: any = null;
    interface CanvasTapStudio {
        session: object;
        step: string;
        layer: string;
        tool: string;
        selected: number | null | undefined;
        pointerId: number;
        sx: number;
        sy: number;
        tolerance: number;
    }
    let canvasTap: CanvasTapStudio | null = null;
    function editingRoad(road: any) {
        if (!road)
            return null;
        const d = doc(), cache = S.roadView;
        if (cache && cache.road === road && cache.pts === road.pts && cache.knots === road.knots &&
            cache.roads === d.roads && cache.count === d.roads.length)
            return cache.view;
        const view = C.roadEditView(d, road);
        S.roadView = { road, pts: road.pts, knots: road.knots, roads: d.roads, count: d.roads.length, view };
        return view;
    }
    function lockedRoadNode(road: any, node: any) {
        const view = editingRoad(road);
        S.roadView.locks ??= C.roadNodeLocks(doc(), view);
        return S.roadView.locks.has(node);
    }
    function visibleRoadNodes(road: any, selected: any) {
        const knots = C.roadKnots(road), W = doc().W, p = vp(), last = knots.length / 2 - 1;
        const center = (S.vw / 2 - p.x0) / p.s, occupied = new Set(), indices: any = [];
        function include(i: any, priority: any) {
            const x = knots[i * 2], y = knots[i * 2 + 1];
            const sx = p.x0 + (x + Math.round((center - x) / W) * W) * p.s, sy = p.y0 + y * p.s;
            if (sx < -12 || sx > S.vw + 12 || sy < -12 || sy > S.vh + 12)
                return;
            const cell = Math.floor(sx / 12) + ',' + Math.floor(sy / 12);
            if (priority || !occupied.has(cell)) {
                occupied.add(cell);
                indices.push(i);
            }
        }
        include(0, true);
        include(last, true);
        if (selected > 0 && selected < last)
            include(selected, true);
        for (let i = 1; i < last; i++)
            if (i !== selected)
                include(i, false);
        return indices;
    }
    function roadPoint(d: any, snap: any, x: any, y: any, reference?: any) {
        let px = snap ? snap.x : +x.toFixed(2);
        if (reference != null)
            px += Math.round((reference - px) / d.W) * d.W;
        else if (px < 0 || px >= d.W)
            px -= Math.floor(px / d.W) * d.W;
        return [px, snap ? snap.y : clampStudio(+y.toFixed(2), 0, d.H - .01)];
    }
    function beginRoadGesture(e: any, x: any, y: any, kind: any) {
        const d = doc(), previous = S.draft;
        const gesture: any = {
            pointerId: e.pointerId, tool: S.tool, previous, selection: S.road,
            sx: e.offsetX, sy: e.offsetY, x, y, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: false
        };
        if (kind) {
            const snap = roadTarget(x, y, kind, e.pointerType);
            gesture.start = previous || {
                kind, cls: S.roadGrade[kind], pts: roadPoint(d, snap, x, y), a: snap?.city?.id ?? null,
                b: null, junctions: snap?.roadId != null ? [snap] : []
            };
        }
        else {
            gesture.road = d.roads.find((r: any) => r.id === S.road);
            const radius = roadSnapRadius(e.pointerType);
            if (gesture.road && !gesture.road.needsRebuild) {
                gesture.base = editingRoad(gesture.road);
                const knots = C.roadKnots(gesture.base);
                let best = radius;
                for (const i of visibleRoadNodes(gesture.base, S.roadNode)) {
                    const dx = knots[i * 2] - x, dy = knots[i * 2 + 1] - y;
                    const distance = Math.hypot(dx - Math.round(dx / d.W) * d.W, dy);
                    if (distance < best) {
                        gesture.node = i;
                        best = distance;
                    }
                }
                if (gesture.node != null)
                    gesture.locked = lockedRoadNode(gesture.road, gesture.node);
                else
                    gesture.hit = C.projectRoad(d, gesture.base, x, y, radius);
            }
            if (gesture.node == null && !gesture.hit)
                gesture.pick = C.roadSnap(d, x, y, null, radius)?.roadId ?? null;
        }
        S.hover = [x, y];
        S.roadGesture = gesture;
        draw(true);
    }
    function cancelRoadGesture() {
        if (!S?.roadGesture)
            return;
        S.roadGesture = null;
        S.roadHover = null;
        draw(true);
    }
    function currentRoadGesture(g: any) {
        return S.step === 'roads' && S.tool === g.tool && !S.ro && !S.compare && !S.busy &&
            S.road === g.selection && S.draft === g.previous && (!g.road || doc().roads.find((r: any) => r.id === g.selection) === g.road);
    }
    function prepareRoadNode(g: any) {
        if (g.preview || g.locked || !g.road || (g.node == null && !g.hit))
            return;
        if (g.hit) {
            const inserted = { ...g.base };
            const index = C.insertRoadNode(inserted, g.hit);
            if (index >= 0) {
                g.base = inserted;
                g.node = index;
            }
            else {
                // Dense roads can have a real node hidden between two visible handles.
                const at = C.roadKnotInsert(g.base, g.hit), k = C.roadKnots(g.base);
                const dist = (i: any) => Math.hypot(k[2 * i] - (g.hit.x - g.hit.shift), k[2 * i + 1] - g.hit.y);
                g.node = dist(at - 1) < dist(at) ? at - 1 : at;
                g.hit = null;
                g.locked = lockedRoadNode(g.road, g.node);
                if (!g.moved || g.locked)
                    return;
            }
        }
        g.preview = { ...g.base, knots: C.roadKnots(g.base).slice() };
        g.originX = g.preview.knots[g.node * 2];
        g.originY = g.preview.knots[g.node * 2 + 1];
    }
    function moveRoadGesture(g: any, e: any, x: any, y: any) {
        if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < g.tolerance)
            return;
        g.moved = true;
        if (g.start || y < 0 || y >= doc().H)
            return;
        prepareRoadNode(g);
        if (!g.preview)
            return;
        const k = g.node * 2, knots = g.preview.knots;
        const [nx, ny] = x === g.x && y === g.y ? [g.originX, g.originY] :
            roadPoint(doc(), null, g.originX + x - g.x, g.originY + y - g.y, g.originX);
        if (nx === knots[k] && ny === knots[k + 1])
            return;
        if (nx === knots[k - 2] && ny === knots[k - 1] || nx === knots[k + 2] && ny === knots[k + 3])
            return;
        knots[k] = nx;
        knots[k + 1] = ny;
        g.preview.pts = C.reshapeRoad(g.base, knots, doc().H);
    }
    function completeRoadGesture(g: any, e: any) {
        const d = doc(), [x, y] = toCell(e.offsetX, e.offsetY);
        const outside = e.offsetX < 0 || e.offsetX >= S.vw || e.offsetY < 0 || e.offsetY >= S.vh;
        if (e.type !== 'pointerup' || outside || y < 0 || y >= d.H || !currentRoadGesture(g)) {
            cancelRoadGesture();
            return;
        }
        moveRoadGesture(g, e, x, y);
        S.roadGesture = null;
        if (g.start) {
            if (g.previous || g.moved) {
                const snap = roadTarget(x, y, g.start.kind, e.pointerType);
                const [nx, ny] = roadPoint(d, snap, x, y, g.start.pts[0]);
                if (Math.hypot(nx - g.start.pts[0], ny - g.start.pts[1]) < 1e-7) {
                    draw(true);
                    return;
                }
                g.start.pts.push(nx, ny);
                g.start.b = snap?.city?.id ?? null;
                if (snap?.roadId != null)
                    g.start.junctions.push(snap);
                S.draft = g.start;
                finishDraft();
            }
            else {
                S.draft = g.start;
                S.road = null;
                S.roadNode = null;
                renderPanel();
                draw();
            }
            return;
        }
        if (g.hit && !g.moved)
            prepareRoadNode(g);
        if (g.preview) {
            commitRoadShape(g.road, g.preview.knots, g.node, g.preview.pts);
            return;
        }
        if (g.node != null) {
            S.roadNode = g.node;
            renderPanel();
            draw(true);
            if (g.locked)
                hint('此节点连接城市或其他道路，位置固定');
        }
        else if (!g.moved && !g.hit) {
            S.road = g.pick;
            S.roadNode = null;
            if (g.pick != null && !matchMedia('(max-width: 980px)').matches) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
            renderPanel();
            draw();
            if (S.panelOpen)
                $('stPanel').scrollTop = 0;
        }
    }
    function commitRoadShape(road: any, nextKnots: any, selectedIndex: any, points: any) {
        const d = doc();
        if (!road || road.needsRebuild || d.roads.find((r: any) => r.id === S.road) !== road || nextKnots.length < 4)
            return;
        S.roadNode = selectedIndex;
        const view = editingRoad(road), prev = C.roadKnots(view);
        if (prev.length === nextKnots.length && prev.every((v: any, i: any) => v === nextKnots[i])) {
            renderPanel();
            draw(true);
            return;
        }
        const ids = new Set([road.id]), layer = road.kind === 'water' ? 'waterways' : 'roads';
        const before = C.snapshotRoadEdit(d, ids, layer);
        road.pts = points || C.reshapeRoad(view, nextKnots, d.H);
        road.knots = nextKnots;
        if (road.src !== 'manual')
            road.src = 'edited';
        C.touch(d, layer);
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
    }
    function cityLand(d: any, x: number, y: number) { const h = C.humanView(d); return y >= 0 && y < d.H && !!h.land[C.cellOf(h, x * 2, y * 2)]; }
    function commitLabelStudio<T>(edit: () => T): T | null {
        try {
            return edit();
        } catch (error) {
            S.labelDirty = true;
            draw();
            toast(error instanceof Error ? error.message : String(error));
            return null;
        }
    }
    function recordRegionEdit(d: any, rec: any) {
        if (rec.layer === 'province') {
            const ids = new Set(rec.before);
            for (const id of rec.after)
                ids.add(id);
            let before;
            if (C.ensureProvinceSeats(d, ids, d._seatScores, () => { before = C.snapshotProvinceCities(d); })) {
                rec.provinceCities = { before, after: C.snapshotProvinceCities(d) };
            }
        }
        push(rec);
    }
    function placeCity(d: any, x: any, y: any) {
        const cell = C.cellOf(d, x, y), h = C.humanView(d), fi = C.cellOf(h, x * 2, y * 2);
        const coastal = !!h.land[fi] && C.isCoastal(d, cell, S.A);
        const name = C.placeNamer(d)(coastal ? 'port' : 'city', x, y);
        const city = { id: C.nextId(d), name, x, y, size: 'city', pop: C.CITY_POPULATION.city,
            type: coastal ? 'port' : 'market', capital: false, src: 'manual' };
        d.cities.push(city);
        C.assignCapitals(d);
        C.touch(d, 'cities');
        return city;
    }
    function cancelCityDrag() { if (!dragCity)
        return; dragCity.c.x = dragCity.x; dragCity.c.y = dragCity.y; dragCity = null; draw(); }
    function pickProvinceAt(d: any, x: any, y: any, radius: any) {
        const city = S.ov.cities && cityAt(x, y, radius);
        if (city && showProvinceCity(city.id))
            return;
        const id = displayedHumanAt('province', x, y), province = id >= 0 && C.entity(d, 'province', id);
        const country = province ? province.country : C.humanAt(d, 'country', x, y);
        S.city = null;
        S.tool = 'pick';
        S.sel.province = province ? province.id : null;
        S.provCountry = S.sel.country = C.entity(d, 'country', country)?.id ?? null;
        S.panelOpen = true;
        renderAll();
        if (province)
            $('stPanel').scrollTop = 0;
        if (!province)
            hint(country >= 0 ? '这里还没有省份：选择省份后染色，或补全空白' : '这里没有省份');
    }
    function placeProvinceCity(d: any, tool: any, x: any, y: any, radius: any) {
        const province = C.entity(d, 'province', S.sel.province);
        if (tool === 'placeSeat' && !province) {
            hint('请先选择省份');
            return;
        }
        const existing = tool === 'placeCity' ? cityAt(x, y, radius) : cityAt(x, y, radius, (city: any) => {
            const a = C.cityAffiliation(d, city);
            return a.province === province.id && a.country === province.country;
        });
        const px = +wrapX(x).toFixed(2) % d.W, py = Math.min(d.H - 0.01, Math.max(0, +y.toFixed(2)));
        if (!existing) {
            if (cityAt(x, y, radius)) {
                hint('这座城市不属于选中的省份');
                return;
            }
            const inside = (cx: any, cy: any) => cityLand(d, cx, cy) && (tool === 'placeCity' || C.humanAt(d, 'province', cx, cy) === province.id && C.humanAt(d, 'country', cx, cy) === province.country);
            if (!inside(x, y) || !inside(px, py)) {
                hint(tool === 'placeCity' ? '城市必须放在陆地上' : '请点选中省份境内的陆地');
                return;
            }
        }
        const editSeat = tool === 'placeSeat' && (!existing || province.seat !== existing.id);
        const before = !existing || editSeat ? C.snapshotProvinceCities(d) : null;
        const city = existing || placeCity(d, px, py);
        if (editSeat)
            setProvinceSeat(d, province, city.id);
        if (before) {
            push({ type: 'provinceCity', before, after: C.snapshotProvinceCities(d) });
            changed('objects');
        }
        showProvinceCity(city.id, tool === 'placeCity' ? 'placeCity' : 'citySelect');
        hint(tool === 'placeSeat' ? '已将「' + city.name + '」设为治所' : (existing ? '已选中「' : '已新建「') + city.name + '」');
    }
    interface GeoGestureStudio {
        pointerId: number;
        tool: string;
        x: number;
        y: number;
        cells: Set<number>;
        ground: (x: number, y: number) => number;
    }
    function extendGeoStudio(g: GeoGestureStudio, x: number, y: number): void {
        const { W, H } = doc(), size = g.tool === 'geoRock' ? S.geoPen.radius : 0;
        const allowWater = (g.tool === 'geoRock' && S.geoPen.rock === 0) ||
            (g.tool === 'geoOre' && S.geoPen.ore === 0) ||
            (g.tool === 'geoSpring' && S.geoPen.spring === 0);
        const dx = (x - g.x) - Math.round((x - g.x) / W) * W, dy = y - g.y;
        const steps = size ? Math.max(1, Math.ceil(2 * Math.hypot(dx, dy))) : 1;
        const radius = Math.max(0, size - 1);
        for (let step = 1; step <= steps; step++) {
            const cx = Math.floor((g.x + dx * step / steps) * 2), cy = Math.floor((g.y + dy * step / steps) * 2);
            for (let j = Math.max(0, cy - radius); j <= Math.min(2 * H - 1, cy + radius); j++) {
                const half = Math.floor(Math.sqrt(radius * radius - (j - cy) ** 2));
                for (let k = cx - half; k <= cx + half; k++) {
                    const i = ((k % (2 * W)) + 2 * W) % (2 * W), cell = j * 2 * W + i;
                    if (!g.cells.has(cell) && (allowWater || g.ground((i + .5) / 2, (j + .5) / 2) > 0)) g.cells.add(cell);
                }
            }
        }
        g.x = x;
        g.y = y;
    }
    function commitGeoStudio(g: GeoGestureStudio, pointer: string): void {
        const d = doc(), pen = S.geoPen;
        try {
            let record;
            if (g.tool === 'geoWadi') {
                const hit = nearbyGenerated(d, g.x, g.y, Math.min(6, riverRadius(pointer)));
                if (!hit) return hint('没有点中河段。请先预览水系，放大后点河道中段');
                record = C.editGeo(d, { tool: 'wadi', river: hit.field, reach: hit.reach, value: pen.wadi });
            } else {
                if (!g.cells.size) return hint('请在陆地上落笔');
                const tool = g.tool === 'geoRock' ? 'rock' : g.tool === 'geoOre' ? 'ore' : 'spring';
                if (tool === 'ore') syncOreKindsStudio(d);
                record = C.editGeo(d, { tool, cells: g.cells, value: pen[tool], kind: pen.kind });
            }
            if (!record) return hint('此处已是所选状态');
            push(record);
            changed('objects', null, record);
            hint('已更新地理笔迹，Ctrl+Z 可撤销。应用后可在岩性图、资源分布图或水文节律图查看');
        } catch (err) {
            toast(err instanceof Error ? err.message : '地理画笔未能落笔');
        }
    }
    function drawGeoStudio(scale: number): void {
        const d: GeoDocSim = doc(), W = d.W * 2, px = 1 / scale;
        const center = (cell: number) => [(cell % W + .5) / 2, (Math.floor(cell / W) + .5) / 2];
        const drawRock = (i: number, v: number) => {
            const [x,y] = center(i);
            ctx.fillStyle = v === 6 ? 'rgba(35,132,127,.62)' : v === 4 ? 'rgba(151,53,28,.65)' : 'rgba(255,255,255,.65)';
            ctx.fillRect(x - .25, y - .25, .52, .52);
        };
        d.geoRockIdx?.forEach((cell, j) => drawRock(cell, d.geoRockVal[j]));
        if (S.geoGesture?.tool === 'geoRock')
            S.geoGesture.cells.forEach((i: number) => drawRock(i, S.geoPen.rock));
        const mark = (cell: number, value: number, kind?: number) => {
            if (!value) return;
            const [x, y] = center(cell), spring = kind == null, mask = value === (spring ? 65535 : 255);
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(px, px);
            ctx.strokeStyle = '#fff6df';
            ctx.lineWidth = 1.25;
            ctx.fillStyle = mask ? '#812916' : spring ? '#086393' : G.GeoAtlas.ink[Object.keys(G.GeoAtlas.resources)[kind]];
            ctx.beginPath();
            if (spring) ctx.arc(0, 0, 4, 0, 2 * Math.PI);
            else { ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0); ctx.closePath(); }
            ctx.fill();
            ctx.stroke();
            if (mask) { ctx.beginPath(); ctx.moveTo(-3, 3); ctx.lineTo(3, -3); ctx.stroke(); }
            ctx.restore();
        };
        d.geoOreIdx?.forEach((cell, j) => mark(cell, d.geoOreGrade[j], d.geoOreKind[j]));
        d.geoSpringIdx?.forEach((cell, j) => mark(cell, d.geoSpringFlow[j]));
        if (!d.geoWadiMode?.length) return;
        const field = riverPreview()?.field;
        if (field && (S.wadiView?.field !== field || S.wadiView?.anchors !== d.geoWadiAnchors)) {
            const hits: Int32Array = C.snapWadi(d, field), reaches = new Map<number, number>();
            hits.forEach((r, i) => { if (r >= 0) reaches.set(r, d.geoWadiMode[i]); });
            S.wadiView = { field, anchors: d.geoWadiAnchors, hits, reaches };
        }
        d.geoWadiMode.forEach((mode, k) => {
            if (!mode || field && S.wadiView.hits[k] >= 0) return;
            ctx.fillStyle = '#9e6936';
            ctx.fillRect(d.geoWadiAnchors[2*k] * d.W - px, d.geoWadiAnchors[2*k+1] * d.H - px, 2 * px, 2 * px);
        });
        if (!field) return;
        for (const [reach, mode] of S.wadiView.reaches) {
            if (!mode) continue;
            ctx.beginPath();
            ctx.strokeStyle = mode === 1 ? '#a85521' : '#115578';
            ctx.lineWidth = 2.8 * px;
            ctx.setLineDash(mode === 1 ? [5*px, 2*px, px, 2*px] : []);
            let prior = 0;
            for (let k = field.offs[reach]; k < field.offs[reach+1]; k++) {
                const x = field.pts[k*7] / 2, y = field.pts[k*7+1] / 2;
                if (k === field.offs[reach] || Math.abs(prior - x) > d.W / 2) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
                prior = x;
            }
            ctx.stroke();
        }
        ctx.setLineDash([]);
    }
    function tapMoved(tap: { sx: number; sy: number; tolerance: number }, e: PointerEvent) {
        return Math.hypot(e.offsetX - tap.sx, e.offsetY - tap.sy) >= tap.tolerance;
    }
    function onDown(e: PointerEvent) {
        if (!S || !on || !ui.modal.hidden || S.busy) return;
        if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2)
            return;
        if (ptrs.size >= 2)
            return;
        ui.cv.setPointerCapture(e.pointerId);
        ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (ptrs.size === 2) {
            cancelStroke();
            cancelCityDrag();
            cancelRoadGesture();
            canvasTap = null;
            S.geoGesture = null;
            panning = null;
            S.lasso = null;
            S.riverGesture = null;
            const [a, b] = [...ptrs.values()];
            pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        if (e.button === 1 || e.button === 2 || S.tool === 'pan' || S.space || S.compare) {
            panning = { x: e.offsetX, y: e.offsetY };
            return;
        }
        if (S.ro)
            return;
        const d = doc(), t = S.tool, layer = curLayer();
        if (y < 0 || y >= d.H)
            return;
        if (['paint', 'erase', 'lasso', 'fill', 'annex', 'annexProvince'].includes(t) && (layer === 'province' || layer === 'country' && d.provinces.length) && !seatScoresReady(d)) {
            prepareSeatScores(d).then((ready: any) => { if (ready && on)
                hint('治所选址已就绪，可以画界'); });
            return;
        }
        if (S.terrainPreview && !GEO_STEPS.includes(S.step) && app.map.texDataKey !== app.map.texKey) {
            toast('地形底图正在绘制…');
            return;
        }
        if (geoPenStudio(t)) {
            if (S.follow && (app.state.gv || 1) < 2) return hint('旧版世界的地理图只供查看，请重新推演历史后再编辑');
            const g: GeoGestureStudio = { pointerId: e.pointerId, tool: t, x, y, cells: new Set(), ground: riverGround() };
            if (t !== 'geoWadi') extendGeoStudio(g, x, y);
            S.geoGesture = g;
            draw();
            return;
        }
        if (t === 'riverDraw' || t === 'riverCut') {
            S.riverGesture = { pointerId: e.pointerId, pointerType: e.pointerType, kind: t === 'riverCut' ? 'cut' : 'draw', pts: [x, y], sx: e.offsetX, sy: e.offsetY, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: t === 'riverCut' };
            draw();
            return;
        }
        if (t === 'riverEdit') {
            const field: any = document.activeElement;
            if (field?.matches('[data-river-width=segment]')) field.blur();
            beginRiverEdit(e, x, y);
            return;
        }
        if (['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'eraseT'].includes(t)) {
            S.stroke = C.beginStroke(d, t, brush(), terrainBase());
            if (S.stroke.lockCoast && S.lakePreviewRev === d.terrainRev)
                S.stroke.knownLakes = S.lakePreview?.lake || null;
            C.strokeTo(d, S.stroke, x, y);
            growBox(x, y);
            growLiveBox(x, y, null);
            S.baseDirty = true;
            draw();
            return;
        }
        if (t === 'paint' || t === 'erase') {
            const val = t === 'erase' ? -1 : S.sel[layer];
            if (!C.entity(d, layer, S.sel[layer])) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            if (layer === 'country')
                S.cBefore = C.snapshotState(d, COUNTRY_PARTS);
            S.stroke = C.beginLabel(d, layer, val, { ...brush(), ...labelOptions() });
            C.labelTo(d, S.stroke, x, y);
            S.dirtyBox = null;
            growBox(x, y);
            S.labelDirty = true;
            draw();
            return;
        }
        if (t === 'lasso' || t === 'lassoLand' || t === 'lassoSea') {
            if (t === 'lasso' && !C.entity(d, layer, S.sel[layer])) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            S.lasso = [x, y];
            return;
        }
        if (layer === 'province' && ['pick', 'citySelect', 'placeSeat', 'placeCity'].includes(t)) {
            const touch = e.pointerType === 'touch', radius = cityPickRadius(e.pointerType);
            const hit = t === 'citySelect' && S.ov.cities && cityAt(x, y, radius);
            const a = hit && C.cityAffiliation(d, hit);
            if (hit) {
                dragCity = { c: hit, before: null, province: a.province >= 0 ? a.province : null, country: a.country, pointerId: e.pointerId, sx: e.offsetX, sy: e.offsetY, startX: x, startY: y, x: hit.x, y: hit.y, tolerance: touch ? 8 : 4, moved: false };
                return;
            }
        }
        // 可能是缩放的第一根手指。单击工具只在同一位置抬起后写入，拖动或失去捕获时作废。
        if (['pick', 'fill', 'annex', 'annexProvince', 'origin', 'riverErase', 'citySelect', 'placeSeat', 'placeCity'].includes(t)) {
            canvasTap = {
                session: S, step: S.step, layer, tool: t, selected: S.sel?.[layer],
                pointerId: e.pointerId, sx: e.offsetX, sy: e.offsetY, tolerance: e.pointerType === 'touch' ? 8 : 4
            };
            return;
        }
        if (S.step === 'roads' && (t === 'select' || roadKind(t)))
            beginRoadGesture(e, x, y, roadKind(t));
    }
    function applyCanvasTap(tap: CanvasTapStudio, e: PointerEvent): void {
        const { layer, tool: t } = tap;
        if (e.type !== 'pointerup' || tapMoved(tap, e) || !on || S !== tap.session || S.busy || S.ro || S.compare || !ui.modal.hidden ||
            S.step !== tap.step || S.tool !== t || curLayer() !== layer || S.sel?.[layer] !== tap.selected)
            return;
        const [x, y] = toCell(e.offsetX, e.offsetY), d = doc();
        if (y < 0 || y >= d.H) return;
        if (layer === 'province' && ['pick', 'citySelect', 'placeSeat', 'placeCity'].includes(t)) {
            const radius = cityPickRadius(e.pointerType);
            if (t === 'pick' || t === 'citySelect')
                pickProvinceAt(d, x, y, radius);
            else
                placeProvinceCity(d, t, x, y, radius);
            return;
        }
        if (t === 'riverErase') {
            const hit = riverAt(d, x, y);
            if (hit && S.riverSel?.id === hit.id)
                S.riverSel = null;
            if (hit)
                setRivers(d, d.rivers.filter((r: unknown) => r !== hit), hit.k === 'cut' ? '已删除一处截断：重新预览水系后下游恢复' : '已删除一条手绘河道：重新预览水系后恢复原来的流向');
            else
                hint('点手绘河道或截断处的笔迹即可删除；推演出的河流请用“截断河流”');
            return;
        }
        if (t === 'fill') {
            const val = S.sel[layer];
            if (!C.entity(d, layer, val)) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            const cb = layer === 'country' ? C.snapshotState(d, COUNTRY_PARTS) : null, rec = commitLabelStudio(() => C.fill(d, layer, val, ...visibleSeed(layer, wrapX(x), y), labelOptions()));
            if (rec) {
                if (cb)
                    countryDone(cb, rec.moved, val, rec.idx);
                else
                    recordRegionEdit(d, rec);
                changed('label', null, rec);
            }
            return;
        }
        if (t === 'annex' || t === 'annexProvince') {
            const A = S.sel.country, v = displayedHumanAt('country', x, y);
            if (A == null) {
                hint('先在右侧国家列表里选中吞并方（由哪个国家来吞并）');
                return;
            }
            if (!C.humanView(d).land[C.cellOf(C.humanView(d), x * 2, y * 2)])
                return;
            if (v < 0) {
                hint('这里是无主之地：用染色或圈地把它划进来');
                return;
            }
            if (v === A) {
                hint('这里已经是本国领土：点别国的土地');
                return;
            }
            const province = t === 'annexProvince' ? C.entity(d, 'province', C.humanAt(d, 'province', ...visibleSeed('country', x, y))) : null;
            if (t === 'annexProvince' && (!province || province.country !== v)) {
                hint('请点另一国已划定的省份');
                return;
            }
            annex(A, v, province).catch((err: unknown) => toast('吞并失败：' + (err instanceof Error ? err.message : String(err))));
            return;
        }
        if (t === 'pick') {
            const v = displayedHumanAt(layer, x, y);
            if (layer === 'language' && v < 0) {
                const parent = displayedHumanAt('culture', x, y);
                if (parent >= 0) {
                    selectMapEntity(d, 'culture', parent);
                    S.panelOpen = true;
                    renderAll();
                }
                return;
            }
            if (v >= 0) {
                selectMapEntity(d, layer, v);
                S.panelOpen = true;
                renderAll();
                $('stPanel').scrollTop = 0;
            }
            return;
        }
        if (t === 'origin') {
            const e2 = S.sel[layer] != null ? C.entity(d, layer, S.sel[layer]) : null;
            if (!e2) {
                hint('先在右侧选中一个条目');
                return;
            }
            if (C.humanAt(d, layer, x, y) !== e2.id) {
                hint('请在所选' + C.LAYER_NAME[layer] + '的陆地区域内指定发源地');
                return;
            }
            const before = C.snapshotState(d, [layer]);
            e2.origin = [+wrapX(x).toFixed(2) % d.W, Math.min(d.H - 0.01, Math.max(0, +y.toFixed(2)))];
            if (e2.src === 'auto')
                e2.src = 'edited';
            C.touch(d, layer);
            push({ type: 'state', before, after: C.snapshotState(d, [layer]) });
            changed('table');
            return;
        }
    }
    function onMove(e: any) {
        if (!S)
            return;
        const prev = ptrs.get(e.pointerId);
        if (ptrs.size && !prev)
            return;
        if (prev)
            ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (canvasTap && canvasTap.pointerId === e.pointerId && tapMoved(canvasTap, e))
            canvasTap = null;
        if (pinch && ptrs.size === 2) {
            const [a, b] = [...ptrs.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            pan(c[0] - pinch.c[0], c[1] - pinch.c[1]);
            if (pinch.d > 0 && dd > 0)
                zoomAt(dd / pinch.d, c[0], c[1]);
            pinch = { d: dd, c };
            return;
        }
        if (panning) {
            pan(e.offsetX - panning.x, e.offsetY - panning.y);
            panning = { x: e.offsetX, y: e.offsetY };
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        S.hover = [x, y];
        S.hoverType = e.pointerType;
        if (S.geoGesture?.pointerId === e.pointerId) {
            if (S.geoGesture.tool === 'geoRock') {
                extendGeoStudio(S.geoGesture, x, y);
                draw();
            }
            return;
        }
        const d = doc();
        const kind = S.step === 'roads' ? roadKind(S.tool) : null;
        if (S.roadGesture?.pointerId === e.pointerId) {
            const g = S.roadGesture;
            if (!currentRoadGesture(g)) {
                cancelRoadGesture();
                return;
            }
            moveRoadGesture(g, e, x, y);
            S.roadHover = g.start && y >= 0 && y < d.H ? roadTarget(x, y, g.start.kind, e.pointerType) : null;
            draw(true);
            return;
        }
        S.roadHover = kind && !S.busy && !S.ro && !S.compare && y >= 0 && y < d.H ? roadTarget(x, y, kind, e.pointerType) : null;
        if (S.riverDraft && S.tool === 'riverDraw' && !S.riverGesture)
            draw(true);
        if (S.riverGesture && S.riverGesture.pointerId === e.pointerId) {
            const g = S.riverGesture;
            if (g.kind === 'edit') {
                moveRiverEdit(g, e, x, y);
                return;
            }
            if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) >= g.tolerance)
                g.moved = true;
            const lx = g.pts[g.pts.length - 2], ly = g.pts[g.pts.length - 1];
            if (Math.hypot(x - lx, y - ly) >= 0.3) {
                g.pts.push(x, clampStudio(y, 0, d.H - 0.001));
                draw();
            }
            return;
        }
        if (S.stroke && S.stroke.kind === 'terrain') {
            const last = S.stroke.last;
            C.strokeTo(d, S.stroke, x, y);
            if (!S.stroke.liveRect) {
                draw(true);
                return;
            }
            growBox(x, y, last);
            growLiveBox(x, y, last);
            S.baseDirty = true;
            draw();
            return;
        }
        if (S.stroke && S.stroke.kind === 'label') {
            const last = S.stroke.last;
            C.labelTo(d, S.stroke, x, y);
            growBox(x, y, last);
            S.labelDirty = true;
            draw();
            return;
        }
        if (S.lasso) {
            S.lasso.push(x, y);
            draw();
            return;
        }
        if (dragCity && dragCity.pointerId === e.pointerId) {
            const g = dragCity;
            if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < (g.tolerance ?? 4))
                return;
            if (!g.moved)
                g.before = C.snapshotCityMoves(d, [g.c]);
            g.moved = true;
            const nx = +wrapX(g.x + x - g.startX).toFixed(2) % d.W, ny = +clampStudio(g.y + y - g.startY, 0, d.H - 0.01).toFixed(2);
            if (!cityLand(d, nx, ny)) {
                hint('城市必须放在陆地上');
                return;
            }
            g.c.x = nx;
            g.c.y = ny;
            draw();
            return;
        }
        hoverInfo(x, y);
        draw(true);
    }
