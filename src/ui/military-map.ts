/* 按月回放真实战役。底图为行军通道留白，动态层绘制进军、撤退和战地纪年。 */
(function (G: any) {
    'use strict';
    const indexes = new WeakMap<any, any>(), paths = new WeakMap<any, any>(), PAGE = 12, month = (t: number) => Math.floor(t * 12 + 1e-7);
    let view = 'here', log: any = { q: '', sort: 'recent', big: false, page: 0, open: null }, app: any, panel: any, world: any = null, time: any = null, enabled = true, revision = 0, drawn: any[] = [], selection: any = null, selected: any = null, page = 0, frame: any = null, animation: any = null, raf = 0;
    function rows(H: any, t: number) {
        let index = indexes.get(H);
        if (!index) {
            index = new Map<any, any>();
            for (const c of H.military?.campaigns || []) {
                if (!c.battle || !c.route) continue;
                for (let m = month(c.startTime); m <= month(c.endTime); m++) {
                    if (!index.has(m))
                        index.set(m, []);
                    index.get(m).push(c);
                }
            }
            indexes.set(H, index);
        }
        return index.get(month(t)) || [];
    }
    let searchTimer: any;
    function init(a: any) {
        app = a;
        panel = document.createElement('section');
        panel.id = 'militaryPanel';
        panel.className = 'card tl-focus military-panel';
        panel.hidden = true;
        panel.setAttribute('aria-label', '战事记录');
        document.body.appendChild(panel);
        panel.addEventListener('click', (e: any) => {
            if (e.target.closest('[data-military-close]'))
                return hide();
            const tab = e.target.closest('[data-mtab]');
            if (tab) {
                view = tab.dataset.mtab;
                log.page = 0;
                renderPanel();
                panel.scrollTop = 0;
                return;
            }
            const nav = e.target.closest('[data-military-page]');
            if (nav) {
                const list = currentList(), n = Math.max(1, Math.ceil(list.length / PAGE));
                if (view === 'history') {
                    log.page = Math.max(0, Math.min(n - 1, log.page + Number(nav.dataset.militaryPage)));
                }
                else {
                    page = Math.max(0, Math.min(n - 1, page + Number(nav.dataset.militaryPage)));
                    selected = list[page * PAGE] || selected;
                }
                renderPanel();
                panel.scrollTop = 0;
                revision++;
                app.map.drawDynamic();
                return;
            }
            const go = e.target.closest('[data-mgo]');
            if (go) {
                const c = world?.military?.campaigns?.find((x: any) => x.id === go.dataset.mgo);
                if (c) {
                    selected = c;
                    G.Timeline?.pause();
                    G.Timeline?.setYear(Math.min(c.resultTime, c.endTime));
                    fly(c);
                    renderPanel();
                }
                return;
            }
            const row = e.target.closest('[data-mrow]');
            if (row) {
                log.open = log.open === row.dataset.mrow ? null : row.dataset.mrow;
                selected = world?.military?.campaigns?.find((x: any) => x.id === log.open) || selected;
                renderPanel();
                revision++;
                app.map.drawDynamic();
                return;
            }
            if (e.target.closest('[data-military-fly]') && selected) {
                fly(selected);
                return;
            }
            const summary = e.target.closest('summary'), detail = summary?.parentElement;
            if (detail?.dataset.militaryCampaign) {
                selected = world?.military?.campaigns?.find((c: any) => c.id === detail.dataset.militaryCampaign) || selected;
                revision++;
                app.map.drawDynamic();
            }
        });
        panel.addEventListener('input', (e: any) => { if (e.target.id === 'mlQ') {
            log.q = e.target.value.trim();
            log.page = 0;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                if (!world || !G.Timeline?.on || panel.hidden) return;
                renderPanel();
                const q = panel.querySelector('#mlQ');
                if (q) {
                    q.focus();
                    q.setSelectionRange(q.value.length, q.value.length);
                }
            }, 220);
        } });
        panel.addEventListener('change', (e: any) => { if (e.target.id === 'mlSort') {
            log.sort = e.target.value;
            log.page = 0;
            renderPanel();
        } if (e.target.id === 'mlBig') {
            log.big = e.target.checked;
            log.page = 0;
            renderPanel();
        } });
        document.addEventListener('keydown', e => {
            if (e.defaultPrevented || e.isComposing || e.key !== 'Escape' || panel.hidden) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || t.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))) return;
            hide();
            e.preventDefault();
            e.stopImmediatePropagation();
        });
    }
    function fly(c: any) {
        const map = app.map, p = route(c, map.W);
        if (!p) return;
        if (G.DeepMap?.layer) G.DeepMap.setTopic('country');
        else if (!['state', 'alliance', 'army', 'sys'].includes(G.Timeline.layer))
            G.Timeline.setLayer('state');
        if (!enabled) {
            enabled = true;
            const toggle = document.getElementById('tlMilitaryToggle');
            if (toggle instanceof HTMLInputElement) toggle.checked = true;
        }
        // 展示完整行程，避开战事簿。经度跨接缝时仍取短边的中心。
        const sx = map.vw * .37 / Math.max(p.east - p.west, 1);
        const sy = map.vh * .44 / Math.max(p.south - p.north, 1);
        map.flyTo((p.west + p.east) / 2, (p.north + p.south) / 2, Math.max(3, Math.min(sx, sy) / map.fitScale()));
    }
    function stopAnimation() { animation = null; if (raf)
        cancelAnimationFrame(raf); raf = 0; }
    function clear() { clearTimeout(searchTimer); searchTimer = 0; stopAnimation(); drawn = []; routes = []; occupied = null; selection = null; selected = null; page = 0; frame = null; if (panel)
        panel.hidden = true; revision++; }
    function hide() { clearTimeout(searchTimer); searchTimer = 0; selection = null; selected = null; log.open = null; if (panel)
        panel.hidden = true; revision++; app?.map?.drawDynamic(); }
    function reset() { clearTimeout(searchTimer); searchTimer = 0; log.q=''; log.open=null; log.page=0; world = null; time = null; enabled = true; clear(); }
    function animate() { raf = 0; if (!animation)
        return; if (G.Timeline?.on === false) {
        stopAnimation();
        return;
    } app?.map?.drawDynamic(); if (performance.now() - animation.start < animation.duration)
        raf = requestAnimationFrame(animate);
    else
        animation = null; }
    function onTime(t: number, { animate: move = false, duration = 420 }: { animate?: boolean; duration?: number } = {}) {
        if (t === time)
            return;
        const previous = time;
        time = t;
        drawn = [];
        frame = null;
        stopAnimation();
        if (enabled && world && previous !== null && visible) {
            const prior = rows(world, previous), next = rows(world, t);
            if (prior.length !== next.length || next.some((c: any, i: number) => c !== prior[i]))
                app.map.draw();
        }
        if (enabled && visible && world && move && previous !== null && month(t) - month(previous) === 1 && rows(world, t).length) {
            animation = { from: previous, start: performance.now(), duration: Math.max(40, Math.min(600, duration)) };
            raf = requestAnimationFrame(animate);
        }
        if (selection) {
            selection = selection.filter((c: any) => G.MilitaryUI.atMonth(c, t));
            if (!selection.length) {
                selection = null;
                if (view === 'here')
                    view = 'month';
            }
            else if (view === 'here' && !selection.includes(selected))
                selected = selection[0];
        }
        if (panel && !panel.hidden && world && (view !== 'history' || !G.Timeline?.playing))
            renderPanel();
        revision++;
    }
    function setEnabled(value: boolean) { if (enabled === !!value)
        return; enabled = !!value; clear(); app?.map?.draw(); }
    const BATTLE_PHASES = ['naval', 'encounter', 'siege', 'battle'];
    function monthList() { return world ? rows(world, time).filter((c: any) => c.battle && G.MilitaryUI.atMonth(c, time)) : []; }
    function totalMob(c: any) { return (c.forces?.attacker?.mobilized || 0) + (c.forces?.defender?.mobilized || 0); }
    function totalDead(c: any) { let n = 0; for (const k of ['attacker', 'defender']) {
        const d = c.forces?.[k]?.deaths;
        if (d)
            n += d.combat + d.disease + d.starvation;
    } return n; }
    function historyList() {
        const U = G.MilitaryUI, through = (month(time) + 1) / 12 - 1e-7, q = log.q;
        let L = world.military.campaigns.filter((c: any) => c.battle && c.resultTime <= through && (!log.big || totalMob(c) >= 1e4));
        if (q)
            L = L.filter((c: any) => { const t = c.resultTime; return U.name(world, c.attacker, t).includes(q) || U.name(world, c.defender, t).includes(q) || U.title(world, c, t).includes(q); });
        if (log.sort === 'recent')
            L = L.sort((a: any, b: any) => b.resultTime - a.resultTime);
        else if (log.sort === 'size')
            L = L.slice().sort((a: any, b: any) => totalMob(b) - totalMob(a));
        else if (log.sort === 'deaths')
            L = L.slice().sort((a: any, b: any) => totalDead(b) - totalDead(a));
        else if (log.sort === 'siege')
            L = L.filter((c: any) => c.siege).sort((a: any, b: any) => b.resultTime - a.resultTime);
        return L;
    }
    function currentList() { return view === 'here' ? (selection || []) : view === 'month' ? monthList() : historyList(); }
    function logRow(c: any) {
        const U = G.MilitaryUI, t = c.resultTime, won = c.status === 'won', open = log.open === c.id;
        return `<li class="ml-item${open ? ' open' : ''}"><button class="ml-row" data-mrow="${c.id}"><time>${U.dateShort(t)}</time><span class="ml-main"><b>${esc(U.title(world, c, t))}</b><small><i style="background:${U.colorOf(world, c.attacker)}"></i>${esc(U.name(world, c.attacker, t))} <em>对</em> <i style="background:${U.colorOf(world, c.defender)}"></i>${esc(U.name(world, c.defender, t))}</small></span><span class="ml-num"><b>${U.short(totalMob(c))}</b><small>亡 ${U.short(totalDead(c))}</small></span><span class="ml-seal ${won ? 'win' : 'lose'}">${c.siege ? (won ? (c.siege.outcome === 'surrender' ? '降' : '克') : (c.siege.outcome === 'relieved' ? '解' : '退')) : (won ? '克' : '退')}</span></button>
      ${open ? `<div class="ml-open">${U.campaign(world, c, { open: true, time })}<div class="tl-city-acts"><button data-mgo="${c.id}">跳到此战并定位</button></div></div>` : ''}</li>`;
    }
    const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
    function renderPanel() {
        if (!world?.military || !panel)
            return;
        const scroll = panel.scrollTop, U = G.MilitaryUI;
        if (view === 'here' && !selection?.length)
            view = 'month';
        const list = currentList(), pg = view === 'history' ? log.page : page, n = Math.max(1, Math.ceil(list.length / PAGE)), slice = list.slice(pg * PAGE, (pg + 1) * PAGE);
        const month0 = monthList(), fighting = month0.filter((c: any) => BATTLE_PHASES.includes(U.atMonth(c, time)?.phase)).length;
        const tabs = `<nav class="ml-tabs">${selection?.length ? `<button data-mtab="here" class="${view === 'here' ? 'on' : ''}">此处<small>${selection.length}</small></button>` : ''}<button data-mtab="month" class="${view === 'month' ? 'on' : ''}">当月战斗<small>${month0.length}</small></button><button data-mtab="history" class="${view === 'history' ? 'on' : ''}">历代战役</button></nav>`;
        let body = '';
        if (view === 'history') {
            const done = world.military.campaigns.filter((c: any) => c.battle && c.resultTime <= (month(time) + 1) / 12 - 1e-7), big = done.filter((c: any) => totalMob(c) >= 1e4).length, dead = done.reduce((s: any, c: any) => s + totalDead(c), 0);
            body = `<div class="mr-sum ml-sum"><div><b>${done.length.toLocaleString('zh-CN')}</b><small>场交战</small></div><div><b>${big.toLocaleString('zh-CN')}</b><small>万人以上大战</small></div><div><b>${done.filter((c: any) => c.siege).length.toLocaleString('zh-CN')}</b><small>攻守城</small></div><div><b>${U.short(dead)}</b><small>累计阵亡与病饥</small></div></div>
        <div class="ml-filter"><input id="mlQ" type="search" placeholder="搜国名或地名" value="${esc(log.q)}" autocomplete="off"><select id="mlSort"><option value="recent"${log.sort === 'recent' ? ' selected' : ''}>最近</option><option value="size"${log.sort === 'size' ? ' selected' : ''}>规模最大</option><option value="deaths"${log.sort === 'deaths' ? ' selected' : ''}>伤亡最重</option><option value="siege"${log.sort === 'siege' ? ' selected' : ''}>只看攻守城</option></select><label><input id="mlBig" type="checkbox"${log.big ? ' checked' : ''}>只看大战</label></div>
        <p class="ml-count">${list.length.toLocaleString('zh-CN')} 条记录 · 截至${U.date(time)}</p>
        <ol class="ml-list">${slice.map(logRow).join('') || '<li class="tf-none">没有符合条件的战役。</li>'}</ol>`;
        }
        else {
            body = `<div class="military-body">${slice.map((c: any) => U.campaign(world, c, { open: c === selected, time })).join('') || '<p class="tf-none">这个月没有交战。可以切到“历代战役”查看过去的战斗。</p>'}</div>`;
        }
        const pager = list.length > PAGE ? `<div class="tl-city-acts mr-pager"><button data-military-page="-1"${pg === 0 ? ' disabled' : ''}>上一页</button><span>${pg + 1} / ${n}</span><button data-military-page="1"${pg + 1 >= n ? ' disabled' : ''}>下一页</button></div>` : '';
        panel.innerHTML = `<button class="tl-icon tl-city-x" data-military-close aria-label="关闭战事簿"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <header class="tf-head mr-head"><p class="tf-eyebrow"><i></i>战事簿</p><h3>${U.date(time)}</h3><p class="tf-sub">本月 ${month0.length} 场战役${fighting ? ` · ${fighting} 场正在交战` : ''}</p></header>${tabs}${body}${pager}
      ${selected && view !== 'history' ? `<footer class="tl-city-acts tf-acts"><button class="pri" data-military-fly>定位所选战役</button></footer>` : ''}`;
        panel.hidden = false;
        panel.scrollTop = scroll;
        U.hydrateReports?.(panel);
    }
    function syncWorld() {
        const active = G.DeepMap?.layer?.history ?? G.Timeline?.data ?? null;
        if (world !== active) {
            reset();
            world = active;
        }
    }
    function openCampaign(id: string) {
        syncWorld();
        const c = world?.military?.campaigns?.find((x: any) => x.id === id);
        if (!c)
            return;
        G.Timeline?.clearDetails();
        G.Person?.hide();
        G.City?.close();
        if (!world.military.campaigns.length)
            return;
        if (time === null && G.Timeline)
            time = G.Timeline.year;
        const st = G.MilitaryUI.atMonth(c, time);
        if (st && c.resultTime > (month(time) + 1) / 12 - 1e-7) {
            view = 'here';
            selection = [c];
            selected = c;
            page = 0;
            renderPanel();
            revision++;
            app.map.drawDynamic();
            return;
        }
        view = 'history';
        log.q = '';
        log.sort = 'recent';
        log.big = false;
        log.open = id;
        selected = c;
        const L = historyList(), k = L.indexOf(c);
        log.page = k < 0 ? 0 : Math.floor(k / PAGE);
        renderPanel();
        revision++;
        app.map.drawDynamic();
        requestAnimationFrame(() => { const row = panel?.querySelector('.ml-item.open'); if (row && panel)
            panel.scrollTop = row.offsetTop - 80; });
    }
    function openLog(tab = 'month') {
        syncWorld();
        if (!world?.military || !panel)
            return;
        if (time === null && G.Timeline)
            time = G.Timeline.year;
        G.Timeline?.clearDetails();
        G.Person?.hide();
        G.City?.close();
        view = tab;
        selection = null;
        renderPanel();
        panel.scrollTop = 0;
    }
    function hit(sx: number, sy: number) {
        if (!enabled) return false;
        const marker = (drawn as any).findLast((m: any) => m.box
            ? sx >= m.box[0] && sx <= m.box[2] && sy >= m.box[1] && sy <= m.box[3]
            : Math.hypot(sx - m.x, sy - m.y) <= m.r);
        if (!marker) return false;
        G.Timeline?.pause();
        G.Timeline?.clearDetails();
        G.Person?.hide();
        G.City?.close();
        selection = marker.camps ? [...marker.camps] : [marker.cp];
        selected = selection[0];
        page = 0;
        view = 'here';
        renderPanel();
        revision++;
        app?.map?.drawDynamic();
        return true;
    }
    // 在连续的世界坐标中平滑格网转角。端点与真实路线一致，不把相邻战役拼成一条行军线。
    function route(cp: any, W: number) {
        if (paths.has(cp))
            return paths.get(cp);
        const raw: number[][] | undefined = cp.route?.points;
        if (!raw?.length)
            return null;
        const line = [raw[0]];
        for (const [x, y] of raw.slice(1)) {
            const last = line.at(-1) as number[], next = x - Math.round((x - last[0]) / W) * W;
            if (next !== last[0] || y !== last[1])
                line.push([next, y]);
        }
        const points = [line[0]], lengths = [0];
        let west = line[0][0], east = west, north = line[0][1], south = north;
        const add = ([x, y]: number[]) => {
            const p = points.at(-1) as number[], d = Math.hypot(x - p[0], y - p[1]);
            if (d < 1e-6) return;
            points.push([x, y]);
            lengths.push((lengths.at(-1) as number) + d);
            west = Math.min(west, x);
            east = Math.max(east, x);
            north = Math.min(north, y);
            south = Math.max(south, y);
        };
        // 直线航程略作弯曲；陆路只在原有通道内圆角。
        if (cp.route.kind === 'sea-crossing' && line.length <= 3) {
            const [a, b] = line[0], [x, y] = line.at(-1) as number[];
            line.splice(1, line.length - 2, [(a + x) / 2 - (y - b) * .19, (b + y) / 2 + (x - a) * .19]);
        }
        const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const smooth = line.map((p: any, i: number) => i && i < line.length - 1 ? mid(p, mid(line[i - 1], line[i + 1])) : p);
        for (let i = 1; i < smooth.length - 1; i++) {
            const a = points.at(-1) as number[], p = smooth[i], b = i === smooth.length - 2 ? smooth.at(-1) : mid(p, smooth[i + 1]);
            const n = smooth.length === 3 ? 20 : 6;
            for (let j = 1; j <= n; j++) {
                const t = j / n, u = 1 - t;
                add([a[0] * u * u + p[0] * 2 * u * t + b[0] * t * t, a[1] * u * u + p[1] * 2 * u * t + b[1] * t * t]);
            }
        }
        add(line.at(-1) as number[]);
        const path = { points, lengths, total: lengths.at(-1), west, east, north, south };
        paths.set(cp, path);
        return path;
    }
    function position(path: any, progress: number) {
        const d = Math.max(0, Math.min(1, progress)) * path.total;
        let lo = 0, hi = path.points.length - 1;
        if (!hi) return path.points[0];
        while (hi > lo + 1) {
            const i = (lo + hi) >>> 1;
            if (path.lengths[i] < d) lo = i;
            else hi = i;
        }
        const a = path.points[lo], b = path.points[hi], t = (d - path.lengths[lo]) / (path.lengths[hi] - path.lengths[lo]);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    const PAPER = '#fffef8';
    // 从领土原色派生深色墨线，三个通道同倍率拉开，保持色相。灰色国保持灰色。
    function armyInk(p: number, label = false) {
        const rgb = world?.polities?.[p]?.color || [120, 110, 95];
        const hi = Math.max(...rgb), lo = Math.min(...rgb), mid = (hi + lo) / 2;
        const light = Math.min(mid, label ? 74 : 109);
        const gain = Math.min(2.5, 2 * light / Math.max(1, hi - lo));
        return 'rgb(' + Array.from(rgb, (v: any) => Math.round(light + (v - mid) * gain)).join(',') + ')';
    }
    const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", SimSun, serif';
    const flame = new Path2D('M0 10 C-8 10 -10 2 -5 -5 Q-5 -1 -3 0 C-4 -5 2 -8 0 -14 C9 -6 11 9 0 10Z');
    let routes: any[] = [], occupied: any = null, visible = false;
    // 先让地名避开当月通道，播放时只更新前锋和战报，画面不会逐帧跳字。
    function layout(map: any, H: any, t: number, filter: ((c: any) => boolean) | undefined, reserve: (box: number[]) => void, overlaps: (...box: number[]) => boolean) {
        if (world !== H) {
            world = H;
            time = null;
            clear();
        }
        onTime(t);
        frame = null;
        routes = [];
        occupied = overlaps;
        visible = !!(enabled && filter && H.military);
        if (!visible) return;
        const v = map.view, s = v.s;
        function project(cp: any, unit: any, side: string | null) {
            const p = route(unit, map.W);
            if (!p || p.north * s + v.y > map.vh + 40 || p.south * s + v.y < -40) return;
            for (const k of map.lineCopies(p.west - 40 / s, p.east + 40 / s)) {
                const ox = v.x + k * map.W * s;
                const at = (t: number) => {
                    const [x, y] = position(p, t);
                    return [ox + s * x, v.y + s * y];
                };
                const len = p.total * s;
                routes.push({ cp, side, at, len, ink: armyInk(side ? unit.p : cp.attacker) });
                if (side) continue;
                const r = len > 125 ? 13 : 9, n = Math.ceil(len / r);
                for (let i = 0; i <= n; i++) {
                    const [x, y] = at(i / (n || 1));
                    if (x >= -r && x <= map.vw + r && y >= -r && y <= map.vh + r)
                        reserve([x - r, y - r, x + r, y + r]);
                }
            }
        }
        for (const cp of rows(H, t)) {
            if (!(filter as any)(cp)) continue;
            project(cp, cp, null);
            for (const side of ['attacker', 'defender'])
                for (const ally of cp.allies?.[side] || [])
                    project(cp, ally, side);
        }
    }
    // 以屏幕弧长控制箭身粗细与箭镞长度，短程与远征在不同缩放下都能看出方向。
    function arrow(c: CanvasRenderingContext2D, at: (t: number) => number[], length: number, start: number, end: number, ink: string, width: number, dash: boolean) {
        const span = length * Math.abs(end - start);
        if (span < 5) return;
        const L = Math.min(span * .44, width * 2.45), tip = at(end), neck = end - Math.sign(end - start) * L / length;
        const n = Math.ceil((span - L) / 5);
        const axis = Array.from({ length: n + 1 }, (_: any, i: number) => at(start + (neck - start) * i / n));
        const left: number[][] = [], right: number[][] = [];
        for (let i = 0; i <= n; i++) {
            const a = axis[Math.max(0, i - 1)], b = axis[i + 1] || tip, p = axis[i];
            const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const off = (w: number) => [p[0] - Math.sin(angle) * w, p[1] + Math.cos(angle) * w];
            const radius = width * (.21 + .29 * i / n);
            left.push(off(radius));
            right.push(off(-radius));
            if (i === n) {
                const wing = Math.min(width * 1.32, L * .62);
                left.push(off(wing));
                right.push(off(-wing));
            }
        }
        const outline = new Path2D();
        if (dash) {
            outline.moveTo(...(axis[0] as [number, number]));
            for (const p of axis.slice(1)) outline.lineTo(...(p as [number, number]));
            c.setLineDash([6, 5]);
            c.strokeStyle = PAPER;
            c.lineWidth = width + 2;
            c.stroke(outline);
            c.strokeStyle = ink;
            c.lineWidth = width;
            c.stroke(outline);
            c.setLineDash([]);
            left.splice(0, n);
            right.splice(0, n);
        }
        const shape = new Path2D();
        shape.moveTo(...(left[0] as [number, number]));
        for (const pt of [...left.slice(1), tip, ...right.reverse()]) shape.lineTo(...(pt as [number, number]));
        shape.closePath();
        c.strokeStyle = PAPER;
        c.lineWidth = Math.max(2.4, Math.min(5.8, width * .37));
        c.stroke(shape);
        c.fillStyle = ink;
        c.fill(shape);
    }
    function draw(c: CanvasRenderingContext2D, map: any) {
        drawn = [];
        if (!enabled || !routes.length) return;
        const mix = animation ? Math.min(1, (performance.now() - animation.start) / animation.duration) : 1;
        if (!frame) {
            frame = new Map<any, any>();
            for (const { cp } of routes)
                if (!frame.has(cp))
                    frame.set(cp, { state: G.MilitaryUI.atMonth(cp, time), before: animation && G.MilitaryUI.atMonth(cp, animation.from) });
        }
        const active = frame.has(selected), notes: any[] = [], fires: any[] = [], U = G.MilitaryUI;
        const detail = map.zoomRel() >= 7;
        c.save();
        c.lineCap = c.lineJoin = 'round';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const order = routes.slice().sort((a: any, b: any) => Number(a.cp === selected) - Number(b.cp === selected) || Number(!!b.side) - Number(!!a.side) || a.len - b.len);
        for (const { cp, at, len, side, ink } of order) {
            const { state, before } = frame.get(cp);
            if (!state) continue;
            const on = selected === cp, dim = active && !on;
            c.globalAlpha = dim ? .32 : 1;
            const unit = side || 'attacker', prev = before?.[unit], now = state[unit];
            const progress = prev?.active ? prev.progress + (now.progress - prev.progress) * mix : now.progress;
            const back = state.finished && cp.status !== 'won';
            const sea = cp.route.kind === 'sea-crossing';
            if (side) {
                if (!back && (detail || on))
                    arrow(c, at, len, 0, progress, ink, 3.6, true);
                continue;
            }
            const nodes: { at: number; phase: string; attacker: { progress: number } }[] = U.timelineOf ? U.timelineOf(cp) : (cp.timeline || []);
            const peak = back ? nodes.reduce((mx, n) => Math.max(mx, n.attacker?.progress || 0), progress) : progress;
            const width = Math.min(on ? 21 : 17, 4.4 + len * .027, Math.max(3, len * peak * .16));
            const decided = state.finished && month(cp.resultTime) === month(time);
            const clash = BATTLE_PHASES.includes(state.phase) || decided;
            const naval = sea && cp.naval?.fought && nodes.find((n) => n.phase === 'naval');
            const showNaval = naval && month(naval.at) === month(time);
            const atSea = cp.battle?.kind === 'naval' || state.phase === 'naval';
            const contact = nodes.find((n) => n.phase === 'battle');
            const front = atSea ? .5 : cp.siege ? 1 : contact?.attacker.progress ?? peak;
            const tip = clash && len > 36 ? Math.min(peak, front - Math.min(.25, (width * .55 + 10) / len)) : peak;
            if (!back && !state.finished && progress < .97 && (detail || on)) {
                c.strokeStyle = ink;
                c.globalAlpha *= .58;
                c.lineWidth = 1.6;
                c.setLineDash([3, 5]);
                c.beginPath();
                c.moveTo(...(at(progress) as [number, number]));
                for (let i = 1; i <= 40; i++) c.lineTo(...(at(progress + (1 - progress) * i / 40) as [number, number]));
                c.stroke();
                c.setLineDash([]);
                c.globalAlpha = dim ? .32 : 1;
            }
            if (back) {
                if (decided) {
                    c.save();
                    c.globalAlpha *= .52;
                    arrow(c, at, len, 0, tip, ink, width * .75, false);
                    c.restore();
                }
                arrow(c, at, len, peak, progress, ink, Math.min(5, width), true);
            }
            else {
                arrow(c, at, len, 0, tip, ink, width, false);
                // 渡海用白色短划标出航道，仍保留出兵国的箭身底色。
                if (sea && len * tip > 55) {
                    c.beginPath();
                    c.moveTo(...(at(0) as [number, number]));
                    for (let j = 1; j <= 32; j++) c.lineTo(...(at(tip * .65 * j / 32) as [number, number]));
                    c.strokeStyle = PAPER;
                    c.lineWidth = Math.max(1.2, width * .14);
                    c.setLineDash([5, 7]);
                    c.stroke();
                    c.setLineDash([]);
                }
            }
            const [x, y] = at(0);
            if (len > 44 || !clash) {
                c.fillStyle = PAPER;
                c.strokeStyle = ink;
                c.lineWidth = 1.9;
                c.beginPath();
                c.arc(x, y, on || len > 165 ? 4.2 : 3.1, 0, Math.PI * 2);
                c.fill();
                c.stroke();
            }
            const steps = Math.ceil(len * peak / 11);
            for (let j = 0; j <= steps; j++) {
                const [x, y] = at(peak * j / (steps || 1));
                drawn.push({ x, y, r: Math.max(7, width * .64), cp });
            }
            if (dim) continue;
            if (showNaval)
                fires.push({ pt: at(.5), cp, stamp: naval.at, text: state.phase === 'naval' ? '海战' : cp.naval.won ? '海战告捷' : '海战失利' });
            if (clash && !atSea) {
                const stamp = decided ? cp.resultTime : time;
                const place = U.placeName(world, cp.target, stamp, '');
                let text;
                if (!decided) text = cp.siege ? '围攻' + place : place + '交战';
                else if (back) text = place + '败退';
                else if (cp.control?.to === cp.attacker) text = '攻取' + (place || '边地');
                else text = place + '告捷';
                fires.push({ pt: at(front), cp, stamp, text });
            }
            if (on || len > 112 || (detail && len >= 68)) {
                const label = U.name(world, cp.attacker, cp.startTime);
                const force = U.short(cp.forces.attacker.mobilized);
                notes.push({ pt: [x, y], cp, text: label, sub: Math.floor(cp.startTime) + ' 年 · ' + force + ' 人' });
            }
        }
        c.globalAlpha = 1;
        const boxes: number[][] = [];
        const groups: any[] = [];
        for (const f of fires.reverse()) {
            const [x, y] = f.pt;
            if (x < -16 || x > map.vw + 16 || y < -16 || y > map.vh + 16) continue;
            const group = groups.find((g: any) => Math.hypot(g.pt[0] - x, g.pt[1] - y) < 20);
            if (group) {
                group.camps.add(f.cp);
                continue;
            }
            f.camps = new Set([f.cp]);
            groups.push(f);
            boxes.push([x - 9, y - 13, x + 9, y + 11]);
            c.save();
            c.translate(x, y);
            const z = f.cp === selected ? 1.3 : detail ? 1 : .79;
            c.scale(z, z);
            c.strokeStyle = PAPER;
            c.lineWidth = 3.7;
            c.stroke(flame);
            c.fillStyle = '#d63928';
            c.fill(flame);
            c.restore();
        }
        const caption = ({ pt: [x, y], cp, text, sub, camps }: any) => {
            const fs = sub ? 17 : 15, font = 'bold ' + fs + 'px ' + SERIF;
            c.font = font;
            const w = Math.max(c.measureText(text).width, sub ? c.measureText(sub).width * .76 : 0) / 2 + 5, h = sub ? 20 : 11;
            for (const [dx, dy] of [[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]]) {
                const sx = x + dx * (w + 13), sy = y + dy * (h + 16), box = [sx-w, sy-h, sx+w, sy+h];
                if (box[0] < 3 || box[2] > map.vw - 3 || box[1] < 3 || box[3] > map.vh - 3 || occupied(...box) ||
                    boxes.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
                boxes.push(box);
                c.strokeStyle = PAPER;
                c.lineWidth = 4;
                c.strokeText(text, sx, sy - (sub ? 8 : 0));
                c.fillStyle = armyInk(cp.attacker, true);
                c.fillText(text, sx, sy - (sub ? 8 : 0));
                if (sub) {
                    c.font = '600 12px ' + SERIF;
                    c.strokeText(sub, sx, sy + 9);
                    c.fillText(sub, sx, sy + 9);
                }
                drawn.push({ box, cp, camps });
                break;
            }
        };
        for (const f of groups) {
            drawn.push({ x: f.pt[0], y: f.pt[1], r: 14, cp: f.cp, camps: f.camps });
            if (detail || selected === f.cp || f.camps.size > 1 || map.zoomRel() >= 4)
                caption({ ...f, text: f.camps.size > 1 ? f.camps.size + ' 场交战' : U.dateShort(f.stamp) + '  ' + f.text });
        }
        for (const note of notes.reverse()) caption(note);
        c.restore();
    }
    G.MilitaryMap = { openLog, openCampaign, get open() { return !!panel && !panel.hidden; }, init, layout, draw, hit, onTime, reset, hide, setEnabled, get enabled() { return enabled; }, get revision() { return revision; } };
})(window);
