/* 地图嵌字系统：支持单点/平滑曲线排布、四级缩放显示层级（全图/区域/地方/详图）、
 * 原生注记风格预设、完整撤销/重做与键盘快捷键，以及独立的嵌字清单视图。
 * 渲染接入 MapView.drawLabels，共用地图字体、描边、风格滤镜与避让体系。 */
(function (G: any) {
    'use strict';
    const LEVELS = [
        { lv: 0, name: '全图', sub: '<2.5×', fly: 1.4 },
        { lv: 1, name: '区域', sub: '2.5–7×', fly: 3.8 },
        { lv: 2, name: '地方', sub: '7–18×', fly: 10 },
        { lv: 3, name: '详图', sub: '≥18×', fly: 22 }
    ];
    const PRESETS = [
        { id: 'ocean', label: '大洋', size: 16, weight: 500, italic: false, color: '#5f88a8', ls: 4, halo: 3.2, minLv: 0, maxLv: 3, fitCurve: true, curveFill: 0.78 },
        { id: 'sea', label: '海域', size: 12, weight: 500, italic: false, color: '#6a93b3', ls: 2, halo: 3, minLv: 1, maxLv: 3, fitCurve: true, curveFill: 0.76 },
        { id: 'continent', label: '大陆', size: 15, weight: 600, italic: false, color: '#505a46', ls: 6, halo: 3.4, minLv: 0, maxLv: 1, fitCurve: true, curveFill: 0.8 },
        { id: 'state', label: '国名', size: 15, weight: 700, italic: false, color: '#3f3a36', ls: 2, halo: 3.4, minLv: 0, maxLv: 3, fitCurve: false, curveFill: 0.72 },
        { id: 'province', label: '省区', size: 12, weight: 600, italic: false, color: '#5c4f46', ls: 2, halo: 3, minLv: 1, maxLv: 3, fitCurve: false, curveFill: 0.72 },
        { id: 'range', label: '山脉', size: 13.5, weight: 600, italic: false, color: '#8a6446', ls: 3, halo: 3, minLv: 0, maxLv: 3, fitCurve: true, curveFill: 0.78 },
        { id: 'river', label: '河流', size: 11.5, weight: 600, italic: false, color: '#2f72a8', ls: 1, halo: 3, minLv: 1, maxLv: 3, fitCurve: true, curveFill: 0.72 },
        { id: 'plain', label: '平原', size: 13, weight: 600, italic: false, color: '#5c7044', ls: 4, halo: 3, minLv: 0, maxLv: 3, fitCurve: true, curveFill: 0.78 },
        { id: 'city', label: '城邑', size: 11.5, weight: 600, italic: false, color: '#3a2a1e', ls: 0.5, halo: 3, minLv: 2, maxLv: 3, fitCurve: false, curveFill: 0.65 }
    ];
    const PRESET_BY_ID: Record<string, (typeof PRESETS)[number]> = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
    const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
    const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
    const uid = () => 'cl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const MAX_UNDO = 60;

    function normalizeItem(raw: any): any {
        if (!raw || typeof raw !== 'object')
            return null;
        const text = typeof raw.text === 'string' ? raw.text.slice(0, 120) : '';
        if (!Array.isArray(raw.pts) || raw.pts.length < 1 || raw.pts.length > 64)
            return null;
        const pts: [number, number][] = [];
        for (const p of raw.pts) {
            if (!Array.isArray(p) || p.length < 2 || !Number.isFinite(+p[0]) || !Number.isFinite(+p[1]))
                return null;
            pts.push([+p[0], +p[1]]);
        }
        const preset = PRESET_BY_ID[raw.preset] ? raw.preset : 'ocean';
        const base = PRESET_BY_ID[preset];
        const rawMinLv = Number(raw.minLv);
        const minLv = clamp(Number.isFinite(rawMinLv) ? Math.round(rawMinLv) : base.minLv, 0, 3);
        const rawMaxLv = Number(raw.maxLv);
        const maxLv = clamp(Number.isFinite(rawMaxLv) ? Math.round(rawMaxLv) : base.maxLv, minLv, 3);
        const rawHalo = Number(raw.halo);
        return {
            id: typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(raw.id) ? raw.id : uid(),
            text,
            preset,
            pts,
            minLv,
            maxLv,
            size: clamp(Number(raw.size) || base.size, 8, 42),
            weight: [400, 500, 600, 700].includes(Number(raw.weight)) ? Number(raw.weight) : base.weight,
            italic: !!raw.italic,
            color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : base.color,
            halo: clamp(Number.isFinite(rawHalo) ? rawHalo : base.halo, 0, 8),
            ls: clamp(Number.isFinite(Number(raw.ls)) ? Number(raw.ls) : base.ls, 0, 20),
            fitCurve: raw.fitCurve !== undefined ? !!raw.fitCurve : base.fitCurve,
            curveFill: clamp(Number(raw.curveFill) || base.curveFill, 0.25, 0.96),
            angle: clamp(Number(raw.angle) || 0, -60, 60),
            flip: !!raw.flip,
            autoOrient: raw.autoOrient !== false,
            showInHistory: raw.showInHistory !== false
        };
    }

    function normalizeList(items: any): any[] {
        if (!Array.isArray(items))
            return [];
        const out: any[] = [];
        const seen = new Set<string>();
        for (const item of items) {
            const n = normalizeItem(item);
            if (!n)
                continue;
            while (seen.has(n.id))
                n.id = uid();
            seen.add(n.id);
            out.push(n);
        }
        return out;
    }

    function tierLabel(minLv: number, maxLv: number): string {
        if (minLv === 0 && maxLv === 3)
            return '全图–详图';
        if (minLv === maxLv)
            return '仅' + LEVELS[minLv].name;
        return LEVELS[minLv].name + '–' + LEVELS[maxLv].name;
    }

    function presetLabel(id: string): string {
        return PRESET_BY_ID[id]?.label || '注记';
    }

    function centerOf(cl: any, W: number): any {
        if (!cl?.pts?.length)
            return null;
        if (cl.pts.length === 1)
            return [cl.pts[0][0], cl.pts[0][1]];
        const sampled = G.MapView?.sampleCurve(cl.pts, W, 12);
        if (sampled && sampled.length >= 4) {
            const mid = ((sampled.length / 2) >> 1) * 2;
            return [((sampled[mid] % W) + W) % W, sampled[mid + 1]];
        }
        let sx = 0, sy = 0;
        const x0 = cl.pts[0][0];
        for (const [x, y] of cl.pts) {
            const ux = W > 0 ? x + Math.round((x0 - x) / W) * W : x;
            sx += ux;
            sy += y;
        }
        return [((sx / cl.pts.length) % W + W) % W, sy / cl.pts.length];
    }

    let host: any = null;
    let dragState: any = null; // { id, index, copy, committed }
    let selectedNode: any = null; // { id, index }
    let defaultPreset = 'ocean';
    let panelTab: string = 'edit'; // 'edit' | 'list'
    let listQuery = '';
    let listFilter: string = 'all'; // 'all' | 'visible'
    let undoStack: string[] = [];
    let redoStack: string[] = [];
    let lastInputUndo: any = { id: null, prop: null, at: 0 };
    let lastRenderedListLv = -1;
    let keyBound = false;

    function list(): any[] {
        return host ? (host.app.customLabels || (host.app.customLabels = [])) : [];
    }

    function active(): any {
        const id = host?.app.activeCustomLabelId;
        return id ? list().find(x => x.id === id) || null : null;
    }

    function snapshot(): string {
        return JSON.stringify({
            labels: list(),
            activeId: host?.app.activeCustomLabelId || null
        });
    }

    function commitUndo() {
        if (!host)
            return;
        const snap = snapshot();
        if (undoStack.length && undoStack[undoStack.length - 1] === snap)
            return;
        undoStack.push(snap);
        if (undoStack.length > MAX_UNDO)
            undoStack.shift();
        redoStack.length = 0;
    }

    function resetHistory() {
        dragState = null;
        undoStack.length = 0;
        redoStack.length = 0;
        selectedNode = null;
        lastInputUndo = { id: null, prop: null, at: 0 };
    }

    function restoreSnapshot(raw: any, persist: boolean = true): void {
        if (!host)
            return;
        let parsed: any;
        try {
            parsed = JSON.parse(raw);
        }
        catch (_) {
            return;
        }
        const restored = normalizeList(parsed.labels || []);
        host.app.customLabels = restored;
        host.app.activeCustomLabelId = parsed.activeId && restored.some(x => x.id === parsed.activeId) ? parsed.activeId : null;
        selectedNode = null;
        lastInputUndo = { id: null, prop: null, at: 0 };
        if (persist)
            changed(true);
        else {
            host.map.draw();
            host.updateCard();
        }
    }

    function undo() {
        dragState = null;
        if (!host || !undoStack.length)
            return false;
        redoStack.push(snapshot());
        if (redoStack.length > MAX_UNDO)
            redoStack.shift();
        restoreSnapshot(undoStack.pop());
        host.toast('已撤销');
        return true;
    }

    function redo() {
        dragState = null;
        if (!host || !redoStack.length)
            return false;
        undoStack.push(snapshot());
        if (undoStack.length > MAX_UNDO)
            undoStack.shift();
        restoreSnapshot(redoStack.pop());
        host.toast('已重做');
        return true;
    }

    function blurToolInput() {
        const ae = document.activeElement;
        if (ae && ae.closest && ae.closest('#toolCard') && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT'))
            (ae as any).blur();
    }

    function isTypingTarget(el: any): boolean {
        if (!el)
            return false;
        const tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
    }

    function setActive(id: any, switchToEdit: boolean = false): void {
        if (!host)
            return;
        dragState = null;
        host.app.activeCustomLabelId = id || null;
        selectedNode = null;
        if (switchToEdit && id)
            panelTab = 'edit';
        host.updateCard();
        host.map.draw();
    }

    function notifyEvidenceList() {
        try {
            if (G.Evidence && typeof G.Evidence.refreshList === 'function')
                G.Evidence.refreshList();
        }
        catch (_) { }
    }

    function changed(rerenderCard: boolean = false): void {
        if (!host)
            return;
        host.save();
        host.rebuildIndex();
        host.map.draw();
        if (rerenderCard)
            host.updateCard();
        notifyEvidenceList();
    }

    function canAddLabel() {
        const limit = G.WorldPackage.MAX_CUSTOM_LABELS;
        if (list().length < limit) return true;
        host.toast('地图嵌字最多支持 ' + limit + ' 项');
        return false;
    }
    function createLabel(gx: number, gy: number, presetId: string = defaultPreset) {
        if (!host.app?.data || !canAddLabel()) return;
        commitUndo();
        const p = PRESET_BY_ID[presetId] || PRESETS[0];
        const W = host.app.data.W, H = host.app.data.H;
        const x = ((gx % W) + W) % W, y = clamp(gy, 0, H);
        const item = normalizeItem({
            id: uid(),
            text: '新地名',
            preset: p.id,
            pts: [[x, y]],
            minLv: p.minLv,
            maxLv: p.maxLv,
            size: p.size,
            weight: p.weight,
            italic: p.italic,
            color: p.color,
            halo: p.halo,
            ls: p.ls,
            fitCurve: p.fitCurve,
            curveFill: p.curveFill,
            angle: 0,
            flip: false,
            autoOrient: true,
            showInHistory: true
        });
        list().push(item);
        host.app.activeCustomLabelId = item.id;
        selectedNode = null;
        panelTab = 'edit';
        host.save();
        host.rebuildIndex();
        host.updateCard(true);
        host.map.draw();
        notifyEvidenceList();
        return item;
    }

    function removeById(id: string, silent: boolean = false): boolean {
        if (!host)
            return false;
        dragState = null;
        const arr = list();
        const idx = arr.findIndex(x => x.id === id);
        if (idx < 0)
            return false;
        commitUndo();
        const name = arr[idx].text || '未命名';
        arr.splice(idx, 1);
        if (host.app.activeCustomLabelId === id)
            host.app.activeCustomLabelId = null;
        if (selectedNode && selectedNode.id === id)
            selectedNode = null;
        changed(true);
        if (!silent)
            host.toast(`已删除「${name}」· Ctrl+Z 可撤销`);
        return true;
    }

    function deleteSelected() {
        if (!host)
            return false;
        dragState = null;
        const cur = active();
        if (!cur)
            return false;
        if (selectedNode && selectedNode.id === cur.id && cur.pts.length > 1 && selectedNode.index >= 0 && selectedNode.index < cur.pts.length) {
            commitUndo();
            cur.pts.splice(selectedNode.index, 1);
            selectedNode = cur.pts.length > 1 ? { id: cur.id, index: Math.min(selectedNode.index, cur.pts.length - 1) } : null;
            changed(true);
            host.toast('已删除选中控制点 · Ctrl+Z 可撤销');
            return true;
        }
        return removeById(cur.id);
    }

    function flyToLabel(cl: any): void {
        if (!host || !cl || !host.app.data)
            return;
        const c = centerOf(cl, host.app.data.W);
        if (!c)
            return;
        const curLv = host.map.level ? host.map.level() : 0;
        const targetLv = curLv >= cl.minLv && curLv <= cl.maxLv ? curLv : cl.minLv;
        host.map.flyTo(c[0], c[1], LEVELS[targetLv].fly);
    }

    function applyPreset(cl: any, presetId: string): void {
        const p = PRESET_BY_ID[presetId];
        if (!cl || !p)
            return;
        commitUndo();
        defaultPreset = presetId;
        cl.preset = p.id;
        cl.size = p.size;
        cl.weight = p.weight;
        cl.italic = p.italic;
        cl.color = p.color;
        cl.halo = p.halo;
        cl.ls = p.ls;
        cl.minLv = p.minLv;
        cl.maxLv = p.maxLv;
        cl.fitCurve = p.fitCurve;
        cl.curveFill = p.curveFill;
        changed(true);
    }

    function hitHandle(sx: number, sy: number, mv: any): any {
        if (!host || host.app.tool !== 'inscribe' || !mv.d)
            return null;
        const cl = active();
        if (!cl || !cl.pts.length)
            return null;
        const W = mv.W, ks = mv.copies();
        // 1. 先检测已有控制点圆钮
        let best: any = null, bd: number = 13;
        for (let i = 0; i < cl.pts.length; i++) {
            const [px, py] = cl.pts[i];
            for (const k of ks) {
                const [hx, hy] = mv.toScreen(px + k * W, py);
                const d = Math.hypot(hx - sx, hy - sy);
                if (d < bd) {
                    bd = d;
                    best = { kind: 'node', id: cl.id, index: i, copy: k };
                }
            }
        }
        if (best)
            return best;
        // 2. 再检测曲线段中点加号（拖动中点即在两节点间插入控制点并顺手弯曲）
        if (cl.pts.length >= 2 && cl.pts.length < 24) {
            let bestMid: any = null, bdm: number = 11;
            const unwrapped: [number, number][] = [[cl.pts[0][0], cl.pts[0][1]]];
            for (let i = 1; i < cl.pts.length; i++) {
                const prev = unwrapped[i - 1][0];
                unwrapped.push([cl.pts[i][0] + Math.round((prev - cl.pts[i][0]) / W) * W, cl.pts[i][1]]);
            }
            for (let i = 0; i < unwrapped.length - 1; i++) {
                const mx = (unwrapped[i][0] + unwrapped[i + 1][0]) * 0.5;
                const my = (unwrapped[i][1] + unwrapped[i + 1][1]) * 0.5;
                for (const k of ks) {
                    const [hx, hy] = mv.toScreen(mx + k * W, my);
                    const d = Math.hypot(hx - sx, hy - sy);
                    if (d < bdm) {
                        bdm = d;
                        bestMid = { kind: 'mid', id: cl.id, insertAt: i + 1, gx: ((mx % W) + W) % W, gy: my, copy: k };
                    }
                }
            }
            if (bestMid)
                return bestMid;
        }
        return null;
    }

    function hitExistingLabel(sx: number, sy: number, mv: any): any {
        const hit = (mv.hits || []).slice().reverse().find((h: any) =>
            h.id && h.id.startsWith('custom:') &&
            sx >= h.box[0] - 4 && sx <= h.box[2] + 4 && sy >= h.box[1] - 4 && sy <= h.box[3] + 4
        );
        if (hit)
            return hit.id.slice(7);
        // 即使当前层级未渲染，也可点击非当前项的锚点选中
        const W = mv.W, ks = mv.copies();
        for (const cl of list()) {
            const mid = centerOf(cl, W);
            if (!mid)
                continue;
            for (const k of ks) {
                const [ax, ay] = mv.toScreen(mid[0] + k * W, mid[1]);
                if (Math.hypot(ax - sx, ay - sy) <= 10)
                    return cl.id;
            }
        }
        return null;
    }

    function drawOverlay(c: any, mv: any, ks: any): void {
        if (!host || host.app.tool !== 'inscribe' || !mv.d)
            return;
        const W = mv.W, v = mv.view, s = v.s;
        const curId = host.app.activeCustomLabelId;
        c.save();
        c.setTransform(mv.dpr, 0, 0, mv.dpr, 0, 0);
        for (const cl of list()) {
            if (!cl.pts?.length)
                continue;
            const isAct = cl.id === curId;
            if (!isAct) {
                const mid = centerOf(cl, W);
                if (mid) {
                    for (const k of ks) {
                        const [sx, sy] = mv.toScreen(mid[0] + k * W, mid[1]);
                        if (sx < -20 || sy < -20 || sx > mv.vw + 20 || sy > mv.vh + 20)
                            continue;
                        c.beginPath();
                        c.arc(sx, sy, 4.5, 0, 7);
                        c.fillStyle = 'rgba(255,255,255,.78)';
                        c.fill();
                        c.strokeStyle = 'rgba(42,108,162,.75)';
                        c.lineWidth = 1.4;
                        c.stroke();
                    }
                }
                continue;
            }
            if (cl.pts.length >= 2) {
                const sampled = G.MapView.sampleCurve(cl.pts, W, 24);
                if (sampled && sampled.length >= 4) {
                    const left = -v.x / s, right = (mv.vw - v.x) / s;
                    let x0 = Infinity, x1 = -Infinity;
                    for (let i = 0; i < sampled.length; i += 2) {
                        if (sampled[i] < x0) x0 = sampled[i];
                        if (sampled[i] > x1) x1 = sampled[i];
                    }
                    for (const k of G.MapView.lineCopies(W, x0, x1, left, right)) {
                        c.beginPath();
                        for (let i = 0; i < sampled.length; i += 2) {
                            const sx = v.x + (sampled[i] + k * W) * s, sy = v.y + sampled[i + 1] * s;
                            i ? c.lineTo(sx, sy) : c.moveTo(sx, sy);
                        }
                        c.setLineDash([5, 4]);
                        c.lineWidth = 3;
                        c.strokeStyle = 'rgba(255,255,255,.75)';
                        c.stroke();
                        c.lineWidth = 1.6;
                        c.strokeStyle = '#ff4f00';
                        c.stroke();
                        c.setLineDash([]);
                    }
                }
                if (cl.pts.length < 24) {
                    const unwrapped: [number, number][] = [[cl.pts[0][0], cl.pts[0][1]]];
                    for (let i = 1; i < cl.pts.length; i++) {
                        const prev = unwrapped[i - 1][0];
                        unwrapped.push([cl.pts[i][0] + Math.round((prev - cl.pts[i][0]) / W) * W, cl.pts[i][1]]);
                    }
                    for (let i = 0; i < unwrapped.length - 1; i++) {
                        const mx = (unwrapped[i][0] + unwrapped[i + 1][0]) * 0.5;
                        const my = (unwrapped[i][1] + unwrapped[i + 1][1]) * 0.5;
                        for (const k of ks) {
                            const [sx, sy] = mv.toScreen(mx + k * W, my);
                            if (sx < -16 || sy < -16 || sx > mv.vw + 16 || sy > mv.vh + 16)
                                continue;
                            c.beginPath();
                            c.arc(sx, sy, 5, 0, 7);
                            c.fillStyle = 'rgba(255,255,255,.92)';
                            c.fill();
                            c.strokeStyle = '#ff4f00';
                            c.lineWidth = 1.2;
                            c.stroke();
                            c.beginPath();
                            c.moveTo(sx - 2.4, sy);
                            c.lineTo(sx + 2.4, sy);
                            c.moveTo(sx, sy - 2.4);
                            c.lineTo(sx, sy + 2.4);
                            c.stroke();
                        }
                    }
                }
            }
            for (let i = 0; i < cl.pts.length; i++) {
                const [px, py] = cl.pts[i];
                const isSelNode = selectedNode && selectedNode.id === cl.id && selectedNode.index === i;
                for (const k of ks) {
                    const [sx, sy] = mv.toScreen(px + k * W, py);
                    if (sx < -20 || sy < -20 || sx > mv.vw + 20 || sy > mv.vh + 20)
                        continue;
                    if (isSelNode) {
                        c.beginPath();
                        c.arc(sx, sy, 11, 0, 7);
                        c.strokeStyle = '#ffb81c';
                        c.lineWidth = 2.2;
                        c.stroke();
                    }
                    c.beginPath();
                    c.arc(sx, sy, 7.5, 0, 7);
                    c.fillStyle = isSelNode ? '#ff4f00' : i === 0 ? '#d96b27' : '#224c78';
                    c.fill();
                    c.lineWidth = 2;
                    c.strokeStyle = '#ffffff';
                    c.stroke();
                    c.font = '700 9.5px sans-serif';
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.fillStyle = '#ffffff';
                    c.fillText(String(i + 1), sx, sy + 0.5);
                }
            }
        }
        c.restore();
    }

    function renderItemsHtml(items: any[], cur: any, lv: number, compact: boolean): string {
        const q = compact ? '' : listQuery.trim().toLowerCase();
        const filtered = items.filter((it: any) => {
            if (!compact && listFilter === 'visible' && (lv < it.minLv || lv > it.maxLv))
                return false;
            if (q) {
                const hay = (it.text + ' ' + presetLabel(it.preset) + ' ' + tierLabel(it.minLv, it.maxLv)).toLowerCase();
                if (!hay.includes(q))
                    return false;
            }
            return true;
        });
        if (!filtered.length) {
            return `<p class="ins-empty">${items.length ? '当前筛选下没有匹配的嵌字。' : '还没有嵌入文字。在「编辑」页点击地图任意位置即可放置。'}</p>`;
        }
        return `<div class="ins-list${compact ? ' compact' : ''}">${filtered.map((it: any) => {
            const on = cur && cur.id === it.id;
            const visibleNow = lv >= it.minLv && lv <= it.maxLv;
            const meta = `${presetLabel(it.preset)} · ${tierLabel(it.minLv, it.maxLv)} · ${it.pts.length >= 2 ? '曲线' + it.pts.length + '点' : '单点'}`;
            return `<div class="ins-item${on ? ' on' : ''}${visibleNow ? '' : ' dim'}" data-ins-sel="${esc(it.id)}">
                <div class="ins-item-main">
                    <i class="ins-swatch" style="background:${it.color}"></i>
                    <div class="ins-item-txt">
                        <b>${esc(it.text || '（未命名）')}</b>
                        <small>${meta}${visibleNow ? '' : ' · 当前层级隐藏'}</small>
                    </div>
                </div>
                <div class="ins-item-act">
                    <button type="button" class="chip" data-ins-go="${esc(it.id)}" title="飞往此地名并编辑">定位</button>
                    <button type="button" class="chip" data-ins-dup="${esc(it.id)}" title="复制样式与位置">复制</button>
                    <button type="button" class="chip danger" data-ins-del="${esc(it.id)}" title="删除">×</button>
                </div>
            </div>`;
        }).join('')}</div>`;
    }

    function renderCard(card: any, focusInput: boolean): void {
        if (!host || !host.app.data)
            return;
        const lv = host.map.level ? host.map.level() : 0;
        const zr = host.map.zoomRel ? host.map.zoomRel() : 1;
        const cur = active();
        const items = list();
        const visCount = items.filter(it => lv >= it.minLv && lv <= it.maxLv).length;
        const levelHint = `${LEVELS[lv].name} (${zr.toFixed(1)}×)`;

        let h = `<div class="ins-head"><h4>地图嵌字</h4><span class="ins-lv" id="insZoomBadge">当前：${levelHint}</span></div>`;
        h += `<div class="ins-tabs" role="tablist">
            <button type="button" class="ins-tab${panelTab === 'edit' ? ' on' : ''}" data-ins-tab="edit" role="tab">编辑</button>
            <button type="button" class="ins-tab${panelTab === 'list' ? ' on' : ''}" data-ins-tab="list" role="tab">清单 <em>${items.length}</em></button>
        </div>`;

        if (panelTab === 'list') {
            h += `<div class="ins-bar">
                <button type="button" class="chip primary" data-ins="new">＋ 新建嵌字</button>
                <button type="button" class="chip" data-ins="undo"${undoStack.length ? '' : ' disabled'} title="撤销 (Ctrl+Z)">撤销</button>
                <button type="button" class="chip" data-ins="redo"${redoStack.length ? '' : ' disabled'} title="重做 (Ctrl+Shift+Z)">重做</button>
            </div>`;
            h += `<div class="ins-list-tools">
                <input type="search" class="ins-search" id="insSearch" data-ins-search="1" placeholder="搜索已嵌入的地名或风格…" value="${esc(listQuery)}">
                <div class="ins-filter-row">
                    <button type="button" class="chip${listFilter === 'all' ? ' on' : ''}" data-ins-filter="all">全部 (${items.length})</button>
                    <button type="button" class="chip${listFilter === 'visible' ? ' on' : ''}" data-ins-filter="visible">当前可见 (${visCount})</button>
                </div>
            </div>`;
            h += renderItemsHtml(items, cur, lv, false);
            h += `<p class="ins-kbd-tip">点列表项定位并编辑 · Ctrl+Z 撤销 · Delete 删除当前选中项</p>`;
            card.innerHTML = h;
            return;
        }

        // 编辑标签页
        h += `<div class="ins-bar">
            <button type="button" class="chip primary" data-ins="new">＋ 新建嵌字</button>
            <button type="button" class="chip" data-ins="undo"${undoStack.length ? '' : ' disabled'} title="撤销 (Ctrl+Z)">撤销</button>
            <button type="button" class="chip" data-ins="redo"${redoStack.length ? '' : ' disabled'} title="重做 (Ctrl+Shift+Z)">重做</button>
            ${cur ? `<button type="button" class="chip danger" data-ins="delCur" title="删除当前嵌字 (Delete)">删除</button><button type="button" class="chip" data-ins="done">完成</button>` : ''}
        </div>`;

        if (cur) {
            const outOfTier = lv < cur.minLv || lv > cur.maxLv;
            const curveText = cur.pts.length <= 1 ? '单点排布（再点地图即延展成线）' : cur.pts.length === 2 ? '2 点直线（再点或拖中点变曲线）' : `平滑曲线 · ${cur.pts.length} 个控制点`;
            h += `<div class="ins-editor">
                <div class="ins-field">
                    <input type="text" id="insText" data-ins-prop="text" maxlength="120" placeholder="输入嵌入地图的地名或注记（回车确认）…" value="${esc(cur.text)}">
                </div>
                <div class="ins-sec">
                    <span class="ins-lbl">风格预设</span>
                    <div class="ins-presets">${PRESETS.map(p => `<button type="button" class="chip${cur.preset === p.id ? ' on' : ''}" data-ins-preset="${p.id}">${p.label}</button>`).join('')}</div>
                </div>
                <div class="ins-sec">
                    <span class="ins-lbl">显示层级 <small>${tierLabel(cur.minLv, cur.maxLv)}</small></span>
                    <div class="ins-tiers">${LEVELS.map(l => {
                        const on = l.lv >= cur.minLv && l.lv <= cur.maxLv;
                        const isCur = l.lv === lv;
                        return `<button type="button" class="ins-tier${on ? ' on' : ''}${isCur ? ' now' : ''}" data-ins-lv="${l.lv}" title="点击切换该层级（按住 Shift 设定区间）"><b>${l.name}</b><small>${l.sub}</small></button>`;
                    }).join('')}</div>
                    <div class="ins-tier-quick">
                        <button type="button" class="chip${cur.minLv === 0 && cur.maxLv === 3 ? ' on' : ''}" data-ins-range="0-3">全图起</button>
                        <button type="button" class="chip${cur.minLv === 1 && cur.maxLv === 3 ? ' on' : ''}" data-ins-range="1-3">区域起</button>
                        <button type="button" class="chip${cur.minLv === 2 && cur.maxLv === 3 ? ' on' : ''}" data-ins-range="2-3">地方起</button>
                        <button type="button" class="chip${cur.minLv === 3 && cur.maxLv === 3 ? ' on' : ''}" data-ins-range="3-3">仅详图</button>
                        <button type="button" class="chip${cur.minLv === 0 && cur.maxLv === 1 ? ' on' : ''}" data-ins-range="0-1">全图–区域</button>
                    </div>
                    ${outOfTier ? `<p class="ins-warn">当前缩放为「${LEVELS[lv].name}」，此字设在「${tierLabel(cur.minLv, cur.maxLv)}」显示（编辑中以半透明预览）。</p>` : ''}
                </div>
                <div class="ins-sec">
                    <span class="ins-lbl">曲线排布 <small>${curveText}</small></span>
                    <p class="ins-tip">点击地图追加控制点；拖动圆点微调，拖动「＋」插点弯曲，右键圆点或按 Delete 删除；Ctrl+Z 撤销。</p>
                    <div class="ins-row">
                        <button type="button" class="chip" data-ins="pop"${cur.pts.length <= 1 ? ' disabled' : ''}>撤销末点</button>
                        <button type="button" class="chip" data-ins="flip"${cur.pts.length < 2 ? ' disabled' : ''}>反转方向</button>
                        <button type="button" class="chip" data-ins="resetCurve"${cur.pts.length <= 1 ? ' disabled' : ''}>收为单点</button>
                    </div>
                    ${cur.pts.length >= 2 ? `<label class="ins-chk"><input type="checkbox" data-ins-prop="fitCurve"${cur.fitCurve ? ' checked' : ''}>沿整条曲线舒展字距（大洋/山脉风格）</label>` : ''}
                </div>
                <div class="ins-sec">
                    <span class="ins-lbl">字形与配色</span>
                    <div class="ins-grid">
                        <label><span>字号 <b data-ins-val="size">${Math.round(cur.size)}px</b></span><input type="range" min="9" max="36" step="0.5" value="${cur.size}" data-ins-prop="size"></label>
                        <label><span>${cur.pts.length >= 2 && cur.fitCurve ? '曲线占比' : '字距'} <b data-ins-val="${cur.pts.length >= 2 && cur.fitCurve ? 'curveFill' : 'ls'}">${cur.pts.length >= 2 && cur.fitCurve ? Math.round(cur.curveFill * 100) + '%' : cur.ls + 'px'}</b></span>${cur.pts.length >= 2 && cur.fitCurve
                            ? `<input type="range" min="0.3" max="0.95" step="0.02" value="${cur.curveFill}" data-ins-prop="curveFill">`
                            : `<input type="range" min="0" max="16" step="0.5" value="${cur.ls}" data-ins-prop="ls">`}</label>
                        <label><span>描边 <b data-ins-val="halo">${cur.halo}px</b></span><input type="range" min="0" max="6" step="0.2" value="${cur.halo}" data-ins-prop="halo"></label>
                        ${cur.pts.length <= 1 ? `<label><span>倾角 <b data-ins-val="angle">${Math.round(cur.angle)}°</b></span><input type="range" min="-45" max="45" step="1" value="${cur.angle}" data-ins-prop="angle"></label>` : `<label class="ins-color-row"><span>字色</span><input type="color" value="${cur.color}" data-ins-prop="color"></label>`}
                    </div>
                    <div class="ins-row">
                        ${cur.pts.length <= 1 ? `<label class="ins-color-inline">字色 <input type="color" value="${cur.color}" data-ins-prop="color"></label>` : ''}
                        <button type="button" class="chip${cur.weight >= 700 ? ' on' : ''}" data-ins="bold">加粗</button>
                        <button type="button" class="chip${cur.italic ? ' on' : ''}" data-ins="italic">斜体</button>
                        <label class="ins-chk inline"><input type="checkbox" data-ins-prop="showInHistory"${cur.showInHistory ? ' checked' : ''}>历史图显示</label>
                    </div>
                </div>
            </div>`;
        }
        else {
            h += `<p class="ins-tip">点击地图任意位置即可嵌入文字；连续点击多个点，文字会自动沿平滑曲线排布，与原生图名融为一体。支持 Ctrl+Z 撤销、Delete 删除。</p>`;
            if (items.length) {
                h += `<div class="ins-list-head"><span>已嵌入 ${items.length} 处文字</span><button type="button" class="ins-link-btn" data-ins-tab="list">查看完整清单 →</button></div>`;
                h += renderItemsHtml(items, cur, lv, true);
            }
        }
        card.innerHTML = h;
        lastRenderedListLv = lv;
        if (focusInput) {
            const inp = card.querySelector('#insText');
            if (inp) {
                inp.focus();
                inp.select();
            }
        }
    }

    function syncZoom() {
        const badge = document.getElementById('insZoomBadge');
        if (!badge || !host || host.app.tool !== 'inscribe')
            return;
        const lv = host.map.level ? host.map.level() : 0;
        const zr = host.map.zoomRel ? host.map.zoomRel() : 1;
        badge.textContent = `当前：${LEVELS[lv].name} (${zr.toFixed(1)}×)`;
        const card = document.getElementById('toolCard');
        if (card) {
            card.querySelectorAll('.ins-tier').forEach((b: any) => b.classList.toggle('now', +b.dataset.insLv === lv));
            if (panelTab === 'list' && lv !== lastRenderedListLv) {
                const searchInput = document.getElementById('insSearch');
                const searching = document.activeElement === searchInput;
                if (!searching) {
                    const listEl = card.querySelector<HTMLElement>('.ins-list');
                    const prevScroll = listEl ? listEl.scrollTop : 0;
                    renderCard(card, false);
                    const nextListEl = card.querySelector<HTMLElement>('.ins-list');
                    if (nextListEl) nextListEl.scrollTop = prevScroll;
                } else {
                    lastRenderedListLv = lv;
                }
            }
        }
    }

    function handleCardClick(e: any): boolean {
        if (!host || host.app.tool !== 'inscribe')
            return false;
        const tabBtn = e.target.closest('[data-ins-tab]');
        if (tabBtn) {
            panelTab = tabBtn.dataset.insTab === 'list' ? 'list' : 'edit';
            host.updateCard();
            return true;
        }
        const flt = e.target.closest('[data-ins-filter]');
        if (flt) {
            listFilter = flt.dataset.insFilter === 'visible' ? 'visible' : 'all';
            host.updateCard();
            return true;
        }
        const actBtn = e.target.closest('[data-ins]');
        if (actBtn) {
            const a = actBtn.dataset.ins;
            const cur = active();
            if (a === 'new') {
                host.app.activeCustomLabelId = null;
                selectedNode = null;
                panelTab = 'edit';
                host.updateCard();
                host.map.draw();
                host.toast('在地图上点击放置文字，继续点击可拉出曲线');
                return true;
            }
            if (a === 'undo') {
                undo();
                return true;
            }
            if (a === 'redo') {
                redo();
                return true;
            }
            if (a === 'delCur') {
                deleteSelected();
                return true;
            }
            if (a === 'done') {
                host.app.activeCustomLabelId = null;
                selectedNode = null;
                host.updateCard();
                host.map.draw();
                return true;
            }
            if (!cur)
                return true;
            if (a === 'pop' && cur.pts.length > 1) {
                commitUndo();
                cur.pts.pop();
                selectedNode = null;
                changed(true);
            }
            else if (a === 'flip' && cur.pts.length >= 2) {
                commitUndo();
                cur.flip = !cur.flip;
                changed(true);
            }
            else if (a === 'resetCurve' && cur.pts.length > 1) {
                commitUndo();
                cur.pts = [cur.pts[0]];
                selectedNode = null;
                changed(true);
            }
            else if (a === 'bold') {
                commitUndo();
                cur.weight = cur.weight >= 700 ? 500 : 700;
                changed(true);
            }
            else if (a === 'italic') {
                commitUndo();
                cur.italic = !cur.italic;
                changed(true);
            }
            return true;
        }
        const pre = e.target.closest('[data-ins-preset]');
        if (pre) {
            applyPreset(active(), pre.dataset.insPreset);
            return true;
        }
        const lvBtn = e.target.closest('[data-ins-lv]');
        if (lvBtn) {
            const cur = active();
            if (!cur)
                return true;
            commitUndo();
            const clicked = +lvBtn.dataset.insLv;
            if (e.shiftKey) {
                cur.minLv = Math.min(cur.minLv, clicked);
                cur.maxLv = Math.max(cur.maxLv, clicked);
            }
            else if (clicked < cur.minLv) {
                cur.minLv = clicked;
            }
            else if (clicked > cur.maxLv) {
                cur.maxLv = clicked;
            }
            else if (cur.minLv === cur.maxLv) {
                cur.minLv = 0;
                cur.maxLv = 3;
            }
            else if (clicked === cur.minLv) {
                cur.minLv = Math.min(cur.maxLv, clicked + 1);
            }
            else if (clicked === cur.maxLv) {
                cur.maxLv = Math.max(cur.minLv, clicked - 1);
            }
            else {
                cur.minLv = clicked;
                cur.maxLv = clicked;
            }
            changed(true);
            return true;
        }
        const rng = e.target.closest('[data-ins-range]');
        if (rng) {
            const cur = active();
            if (!cur)
                return true;
            commitUndo();
            const [a, b] = rng.dataset.insRange.split('-').map(Number);
            cur.minLv = a;
            cur.maxLv = b;
            changed(true);
            return true;
        }
        const go = e.target.closest('[data-ins-go]');
        if (go) {
            const cl = list().find(x => x.id === go.dataset.insGo);
            if (cl) {
                flyToLabel(cl);
                setActive(cl.id, true);
            }
            return true;
        }
        const dup = e.target.closest('[data-ins-dup]');
        if (dup) {
            if (!host.app?.data) return true;
            const cl = list().find(x => x.id === dup.dataset.insDup);
            if (cl && canAddLabel()) {
                commitUndo();
                const W = host.app.data.W, H = host.app.data.H;
                const copy = normalizeItem({
                    ...cl,
                    id: uid(),
                    text: cl.text + ' 副本',
                    pts: cl.pts.map(([x, y]: any) => [((x + 18) % W + W) % W, clamp(y + 12, 0, H)])
                });
                list().push(copy);
                host.app.activeCustomLabelId = copy.id;
                panelTab = 'edit';
                changed(true);
            }
            return true;
        }
        const del = e.target.closest('[data-ins-del]');
        if (del) {
            removeById(del.dataset.insDel);
            return true;
        }
        const sel = e.target.closest('[data-ins-sel]');
        if (sel) {
            const cl = list().find(x => x.id === sel.dataset.insSel);
            if (cl) {
                flyToLabel(cl);
                setActive(cl.id, true);
            }
            return true;
        }
        return false;
    }

    function handleCardInput(e: any): boolean {
        if (!host || host.app.tool !== 'inscribe')
            return false;
        if (e.target.dataset.insSearch) {
            listQuery = e.target.value;
            const card = document.getElementById('toolCard');
            if (card) {
                const lv = host.map.level ? host.map.level() : 0;
                const wrap = card.querySelector('.ins-list, .ins-empty');
                if (wrap) {
                    const tmp = document.createElement('div');
                    tmp.innerHTML = renderItemsHtml(list(), active(), lv, false);
                    wrap.replaceWith(tmp.firstElementChild as any);
                }
            }
            return true;
        }
        const prop = e.target.dataset.insProp;
        if (!prop)
            return false;
        const cur = active();
        if (!cur)
            return true;
        const now = Date.now();
        if (lastInputUndo.id !== cur.id || lastInputUndo.prop !== prop || now - lastInputUndo.at > 900) {
            commitUndo();
            lastInputUndo = { id: cur.id, prop, at: now };
        }
        else {
            lastInputUndo.at = now;
        }
        if (e.target.type === 'checkbox')
            cur[prop] = e.target.checked;
        else if (prop === 'text' || prop === 'color')
            cur[prop] = e.target.value;
        else
            cur[prop] = Number(e.target.value);
        const card = document.getElementById('toolCard');
        const valEl = card?.querySelector(`[data-ins-val="${prop}"]`);
        if (valEl) {
            valEl.textContent = prop === 'angle' ? `${Math.round(cur[prop])}°`
                : prop === 'curveFill' ? `${Math.round(cur[prop] * 100)}%`
                    : `${prop === 'size' ? Math.round(cur[prop]) : cur[prop]}px`;
        }
        if (prop === 'text' || prop === 'color') {
            const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(cur.id) : String(cur.id).replace(/["\\]/g, '\\$&');
            const row = card?.querySelector(`[data-ins-sel="${safeId}"]`);
            if (row) {
                const b: any = row.querySelector('b'), sw: any = row.querySelector('.ins-swatch');
                if (b && prop === 'text') b.textContent = cur.text || '（未命名）';
                if (sw && prop === 'color') sw.style.background = cur.color;
            }
        }
        changed(prop === 'fitCurve');
        return true;
    }

    function inscribeBlocked(): boolean {
        if (!host || host.app.tool !== 'inscribe' || !host.app.data) return true;
        if (document.querySelector('dialog[open]')) return true;
        if (document.body.classList.contains('city-open')) return true;
        if (G.Studio?.isOpen || G.Timeline?.on || host.map?.terrain3d?.active || host.map?.detail?.active) return true;
        for (const id of ['globeWrap', 'wizard', 'libDesk', 'rollDialog', 'wonderListsModal', 'personPanel']) {
            const el = document.getElementById(id);
            if (el && !el.hidden) return true;
        }
        const ev = G.Evidence as { isOpen?: boolean; _S?: { sel?: unknown; editing?: unknown } } | undefined;
        if (ev?.isOpen && (ev._S?.sel || ev._S?.editing)) return true;
        return false;
    }

    function handleShortcut(op: string): boolean {
        if (inscribeBlocked())
            return false;
        if (op === 'undo')
            return undo();
        if (op === 'redo')
            return redo();
        if (op === 'delete')
            return deleteSelected();
        return false;
    }

    function handleKeyDown(e: KeyboardEvent): void {
        if (inscribeBlocked() || e.isComposing || e.keyCode === 229)
            return;
        const ae = document.activeElement;
        if (ae && ae.id === 'insText') {
            if (e.key === 'Enter') {
                e.preventDefault();
                (ae as any).blur();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                (ae as any).blur();
                return;
            }
        }
        if (isTypingTarget(ae))
            return;
        if (e.repeat) return;
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && k === 'z') {
            e.preventDefault();
            e.stopPropagation();
            e.shiftKey ? redo() : undo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && k === 'y') {
            e.preventDefault();
            e.stopPropagation();
            redo();
            return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (active()) {
                e.preventDefault();
                e.stopPropagation();
                deleteSelected();
            }
        }
    }

    function init(h: any): void {
        host = h;
        const { app } = host;
        app.customLabels = app.customLabels || [];
        app.activeCustomLabelId = null;

        if (!keyBound) {
            keyBound = true;
            document.addEventListener('keydown', handleKeyDown, true);
        }

        app.onCanvasPointerDown = (e: any, mv: any) => {
            if (app.tool !== 'inscribe' || !mv.d)
                return false;
            blurToolInput();
            const hit = hitHandle(e.offsetX, e.offsetY, mv);
            if (!hit)
                return false;
            const cl = list().find(x => x.id === hit.id);
            if (!cl)
                return false;
            if (hit.kind === 'mid') {
                commitUndo();
                cl.pts.splice(hit.insertAt, 0, [hit.gx, hit.gy]);
                selectedNode = { id: cl.id, index: hit.insertAt };
                dragState = { id: cl.id, index: hit.insertAt, copy: hit.copy, committed: true };
                host.updateCard();
                mv.draw();
                return true;
            }
            selectedNode = { id: cl.id, index: hit.index };
            dragState = { id: cl.id, index: hit.index, copy: hit.copy, committed: false };
            mv.draw();
            return true;
        };

        app.onCanvasPointerMove = (e: any, mv: any) => {
            if (!dragState || !mv.d)
                return;
            const cl = list().find(x => x.id === dragState.id);
            if (!cl || !cl.pts[dragState.index])
                return;
            if (!dragState.committed) {
                commitUndo();
                dragState.committed = true;
            }
            const [gx, gy] = mv.toGrid(e.offsetX, e.offsetY);
            const W = mv.W, H = mv.H;
            cl.pts[dragState.index] = [((gx % W) + W) % W, clamp(gy, 0, H)];
            mv.draw();
        };

        app.onCanvasPointerUp = (ev?: PointerEvent) => {
            if (!dragState)
                return;
            const moved = dragState.committed;
            dragState = null;
            if (ev?.type === 'pointercancel') {
                if (moved && undoStack.length) {
                    restoreSnapshot(undoStack.pop(), false);
                }
                return;
            }
            if (moved)
                changed(true);
        };

        app.onCanvasContextMenu = (e: any, mv: any) => {
            if (app.tool !== 'inscribe' || !mv.d)
                return false;
            const hit = hitHandle(e.offsetX, e.offsetY, mv);
            if (!hit || hit.kind !== 'node')
                return false;
            const cl = list().find(x => x.id === hit.id);
            if (!cl || cl.pts.length <= 1)
                return false;
            commitUndo();
            cl.pts.splice(hit.index, 1);
            if (selectedNode && selectedNode.id === cl.id)
                selectedNode = null;
            changed(true);
            host.toast('已删除控制点 · Ctrl+Z 可撤销');
            return true;
        };

        app.getCanvasCursor = (e: any, mv: any) => {
            if (app.tool !== 'inscribe' || !mv.d)
                return '';
            if (dragState)
                return 'grabbing';
            const hit = hitHandle(e.offsetX, e.offsetY, mv);
            if (hit)
                return hit.kind === 'mid' ? 'cell' : 'grab';
            return 'crosshair';
        };
    }

    function onMapClick(gx: number, gy: number, sx: number, sy: number): void {
        if (!host || !host.app.data)
            return;
        blurToolInput();
        const W = host.app.data.W, H = host.app.data.H;
        const cur = active();
        if (!cur || panelTab === 'list') {
            const hitId = hitExistingLabel(sx, sy, host.map);
            if (hitId) {
                setActive(hitId, true);
                return;
            }
            if (panelTab === 'list')
                panelTab = 'edit';
            createLabel(gx, gy);
            return;
        }
        if (cur.pts.length >= 24) {
            host.toast('单条曲线最多 24 个控制点');
            return;
        }
        commitUndo();
        cur.pts.push([((gx % W) + W) % W, clamp(gy, 0, H)]);
        selectedNode = { id: cur.id, index: cur.pts.length - 1 };
        changed(true);
    }

    function openFor(id: string, fly: boolean = false): void {
        if (!host)
            return;
        const cl = list().find(x => x.id === id);
        if (!cl)
            return;
        host.app.activeCustomLabelId = cl.id;
        selectedNode = null;
        panelTab = 'edit';
        if (fly)
            flyToLabel(cl);
        if (host.app.tool !== 'inscribe')
            host.activateTool();
        else {
            host.updateCard(true);
            host.map.draw();
        }
    }

    G.Inscribe = {
        LEVELS,
        PRESETS,
        normalizeList,
        tierLabel,
        presetLabel,
        centerOf,
        init,
        resetHistory,
        onMapClick,
        drawOverlay,
        renderCard,
        handleCardClick,
        handleCardInput,
        handleShortcut,
        undo,
        redo,
        deleteSelected,
        removeById,
        syncZoom,
        openFor
    };
})(window);
