/* 库工作台：文化库、宗教库、物种库、资源库合在一张台面上。
   左栏分类与启用概况 → 中栏索引表（一行一个库，行首开关决定是否参与推演）→ 右栏当前库的全部内容与操作。
   编辑表单就地出现在右栏，不再弹出覆盖整页的卡片。 */
(function (G: any) {
    'use strict';
    const $ = (id: string) => document.getElementById(id)!;
    const KINDS: any[] = [
        ['culture', 'L1', '文化库', 'Cultures', () => G.Home?.desk],
        ['religion', 'L2', '宗教库', 'Faiths', () => G.RelLib?.desk],
        ['species', 'L3', '物种库', 'Species', () => G.SpeciesLib?.desk],
        ['resource', 'L4', '资源库', 'Resources', () => G.ResourceLib?.desk],
    ];
    const state: any = { kind: 'culture', filter: { culture: 'all', religion: 'all', species: 'all', resource: 'all' }, current: {}, query: '' };
    let root: any, built = false, opener: any = null;
    const el = (tag: any, props: any = {}, ...kids: any[]) => {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(props)) {
            if (v == null || v === false)
                continue;
            if (k === 'class')
                node.className = v;
            else if (k === 'text')
                node.textContent = v;
            else if (k === 'html')
                node.innerHTML = v;
            else if (k === 'data')
                Object.assign(node.dataset, v);
            else
                node.setAttribute(k, v === true ? '' : v);
        }
        node.append(...kids.filter(k => k != null && k !== false));
        return node;
    };
    const api = (kind: string) => KINDS.find(k => k[0] === kind)?.[4]?.();
    const loadingKinds = new Set<string>();
    function safeList(a = api(state.kind)) {
        if (!a) return [];
        try {
            const items = a.list();
            return Array.isArray(items) ? items : [];
        } catch {
            return [];
        }
    }
    function safeEnabled(a = api(state.kind)): string[] {
        if (!a) return [];
        try {
            const ids = a.enabled();
            return Array.isArray(ids) ? ids : [];
        } catch {
            return [];
        }
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const rgb = (c: any) => Array.isArray(c) ? `rgb(${c.join(',')})` : '';
    const layoutKey = 'planet-library-layout';
    let layout = (() => {
        try { return localStorage.getItem(layoutKey) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
    })();
    function renderLayout() {
        root.dataset.layout = layout;
        for (const control of root.querySelectorAll('[data-layout-choice]'))
            control.setAttribute('aria-pressed',String(control.dataset.layoutChoice === layout));
    }
    function build() {
        if (built)
            return;
        built = true;
        root = el('section', { class: 'lib-desk', id: 'libDesk', hidden: true, 'aria-label': '生成素材库' });
        root.innerHTML = `
      <header class="ld-top">
        <button type="button" class="ld-back" data-ld="back"><svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>返回</button>
        <nav class="ld-kinds" role="tablist"></nav>
        <span class="ld-acts">
          <button type="button" class="ld-key" data-ld="import">导入</button>
          <button type="button" class="ld-key" data-ld="export">导出已启用</button>
          <button type="button" class="ld-key ld-primary" data-ld="create">＋ 新建</button>
        </span>
      </header>
      <aside class="ld-side">
        <section class="ld-usage"></section>
        <section class="ld-filter-sec"><h3><span class="code">F</span>分类<i></i></h3><div class="ld-filters"></div></section>
        <p class="ld-note"></p>
      </aside>
      <main class="ld-index">
        <div class="ld-toolbar"><label class="ld-search"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5.5 5.5"/></svg><input type="search" placeholder="按名称筛选" aria-label="按名称筛选"></label>
          <div class="ld-views" role="group" aria-label="排列方式">
            <button type="button" data-layout-choice="grid" title="横排网格" aria-label="横排网格"><svg aria-hidden="true" viewBox="0 0 18 18"><path d="M2 2h5v5H2zM11 2h5v5h-5zM2 11h5v5H2zM11 11h5v5h-5z"/></svg><span>横排</span></button>
            <button type="button" data-layout-choice="list" title="竖排列表" aria-label="竖排列表"><svg aria-hidden="true" viewBox="0 0 18 18"><path d="M2 3h2m2 0h10M2 9h2m2 0h10M2 15h2m2 0h10"/></svg><span>竖排</span></button>
          </div>
        </div>
        <div class="ld-bulk">
          <small class="ld-range"></small>
          <button type="button" data-ld="all">一键开启</button>
          <button type="button" data-ld="none">一键关闭</button>
        </div>
        <div class="ld-thead" aria-hidden="true"><span>启用</span><span>No.</span><span>名称</span><span class="c-tag">类别</span><span class="c-org">来源</span><span class="c-size">规模</span></div>
        <div class="ld-rows" role="listbox" aria-label="库"></div>
      </main>
      <section class="ld-detail" aria-live="polite"></section>`;
        document.body.append(root);
        renderLayout();
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKey);
        root.querySelector('.ld-search input').addEventListener('input', (event: any) => { state.query = event.target.value.trim(); renderIndex(); renderDetail(); });
        // 旧页面上的导入、编辑保存都会重绘它们自己的网格：借此得知数据变了
        const watch = new MutationObserver(() => { if (!root.hidden)
            render(); });
        for (const id of ['libGrid', 'relGrid'])
            if ($(id))
                watch.observe($(id), { childList: true });
        const modal = $('libModal');
        new MutationObserver(() => {
            if (root.hidden) return;
            if (modal.hidden) render();
            // 编辑器开合会改变索引列数，重排后仍让当前卡片可见。
            if (layout === 'grid') revealSelection();
        }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
    }
    function revealSelection() {
        const selected: HTMLElement | null = root.querySelector('.ld-row[aria-selected="true"]');
        selected?.scrollIntoView({ block: 'nearest' });
    }
    function resetSearch() {
        state.query = '';
        root.querySelector('.ld-search input').value = '';
    }
    function refresh(kind: string, id: string) {
        if (!root || root.hidden) return;
        state.kind = kind;
        resetSearch();
        state.current[kind] = id;
        state.filter[kind] = 'all';
        render();
        revealSelection();
    }
    async function open(kind: string) {
        build();
        if (G.LibNav)
            G.LibNav(null);
        state.kind = kind;
        resetSearch();
        opener = document.activeElement;
        root.hidden = false;
        root.classList.remove('enter');
        void root.offsetWidth;
        root.classList.add('enter');
        root.querySelector('.ld-rows').replaceChildren(el('p', { class: 'ld-empty', text: '正在载入…' }));
        try {
            await Promise.allSettled(KINDS.map(k => Promise.resolve().then(() => k[4]().load())));
        }
        catch (_: any) { }
        render();
        root.querySelector('.ld-kinds [aria-selected="true"]')?.focus({ preventScroll: true });
    }
    function close() {
        if (!$('libModal').hidden)
            $('libModal').hidden = true;
        const restored: string[] = [];
        try {
            for (const [, , , , get] of KINDS) {
                const note = get().ensureEnabled();
                if (note) restored.push(note);
            }
        } catch (err) { toast(String(err)); return; }
        root.hidden = true;
        window.dispatchEvent(new Event('library-close'));
        if (restored.length) {
            const message = '已自动启用默认项 · ' + restored.join('、');
            if (G.app?.onNotice) G.app.onNotice(message);
            else toast(message);
        }
        if (G.Home && !$('home').hidden)
            G.Home.renderHome();
        try {
            opener?.focus?.({ preventScroll: true });
        }
        catch (_: any) { }
    }
    function list() { return safeList(); }
    function shown() {
        const a = api(state.kind), f = state.filter[state.kind], q = state.query.toLowerCase();
        if (!a) return [];
        return list().filter((l: any) => (f === 'all' || (a.matches ? a.matches(l, f) : a.filterOf(l) === f)) && (!q || String(l.label).toLowerCase().includes(q)));
    }
    function render() {
        if (!root || root.hidden)
            return;
        renderKinds();
        renderSide();
        renderIndex();
        renderDetail();
    }
    function renderKinds() {
        root.querySelector('.ld-kinds').replaceChildren(...KINDS.map(([k, code, name, en, get]) => {
            const a = get();
            let on: number | string = '—', all: number | string = '—';
            try {
                const items = a.list();
                const validIds = new Set(items.map((item: { id: string }) => item.id));
                const enabledIds = Array.isArray(a.enabled()) ? a.enabled() : [];
                on = new Set(enabledIds.filter((id: string) => validIds.has(id))).size;
                all = items.length;
            }
            catch (_: any) { }
            return el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === state.kind), data: { kind: k } }, el('span', { class: 'code', text: code }), el('b', { text: name }), el('span', { class: 'en', text: en }), el('span', { class: 'cnt', text: on + '/' + all }));
        }));
    }
    function renderSide() {
        const a = api(state.kind), libs = list(), en = new Set(safeEnabled(a));
        const n = libs.filter((l: any) => en.has(l.id)).length;
        const usage = root.querySelector('.ld-usage');
        usage.replaceChildren(el('p', { class: 'ld-big' }, el('b', { text: pad(n) }), el('span', { text: '/ ' + pad(libs.length) })), el('p', { class: 'ld-cap', text: n ? '已启用，参与下一次推演' : '退出时将自动启用默认项' }), el('div', { class: 'ld-meter', 'aria-hidden': 'true' }, el('i', { style: `width:${libs.length ? n / libs.length * 100 : 0}%` })), el('div', { class: 'ld-side-acts' }, a?.hiddenCount && a.hiddenCount() ? el('button', { type: 'button', class: 'ld-key', data: { ld: 'restore' } }, '找回已删 ' + a.hiddenCount()) : null));
        let filters: [string, string][] = [];
        try { filters = a?.filters ? a.filters() : []; } catch { filters = []; }
        const sec = root.querySelector('.ld-filter-sec');
        sec.hidden = !filters.length;
        const f = state.filter[state.kind];
        const row = (key: any, label: any, items: any, i?: any) => {
            const on = items.filter((l: any) => en.has(l.id)).length;
            return el('button', { type: 'button', class: 'ld-frow', 'aria-pressed': String(f === key), data: { filter: key } }, el('span', { class: 'code', text: i == null ? '00' : pad(i + 1) }), el('span', { text: label }), el('small', { text: on + '/' + items.length }));
        };
        sec.querySelector('.ld-filters').replaceChildren(row('all', '全部', libs), ...filters.map(([k, label]: any, i: any) => row(k, label, libs.filter((l: any) => a?.matches ? a.matches(l, k) : a?.filterOf(l) === k), i)));
        root.querySelector('.ld-note').textContent = a?.note || '';
        root.dataset.deskKind = state.kind;
    }
    function renderIndex() {
        const a = api(state.kind), rows = shown(), en = new Set(safeEnabled(a));
        const count = rows.filter((l: {id:string})=>en.has(l.id)).length;
        const scope = state.query || state.filter[state.kind] !== 'all' ? '筛选结果' : '全库';
        root.querySelector('.ld-range').textContent = scope + ' · ' + count + ' / ' + rows.length + ' 已开启';
        root.querySelector('[data-ld=all]').disabled = !rows.length || count === rows.length;
        root.querySelector('[data-ld=none]').disabled = !count;
        if (!rows.some((l: {id:string}) => l.id === state.current[state.kind]))
            state.current[state.kind] = rows[0]?.id;
        const box = root.querySelector('.ld-rows');
        if (!a || (!rows.length && loadingKinds.has(state.kind))) {
            box.replaceChildren(el('p', { class: 'ld-empty', text: '正在载入…' }));
            renderDetail();
            return;
        }
        if (!rows.length) {
            box.replaceChildren(el('p', { class: 'ld-empty', text: state.query ? '没有名称含「' + state.query + '」的库。' : '这一类还没有库。' }));
            renderDetail();
            return;
        }
        const order = new Map<string,number>(list().map((x: {id:string}, i: number) => [x.id, i + 1]));
        box.replaceChildren(...rows.map((l: any) => {
            const r = a.row(l), on = en.has(l.id), cur = l.id === state.current[state.kind];
            const swatch = r.symbol ? el('i', { class: 'ld-sym', style: r.color ? `color:${rgb(r.color)}` : null, text: r.symbol }) : r.color ? el('i', { class: 'ld-chip', style: `background:${rgb(r.color)}` }) : null;
            return el('div', { class: 'ld-row', role: 'option', tabindex: cur ? '0' : '-1', 'aria-selected': String(cur), data: { id: l.id, on: String(on) } }, el('button', { type: 'button', class: 'ld-switch', role: 'switch', 'aria-checked': String(on), 'aria-label': (on ? '停用 ' : '启用 ') + l.label, data: { toggle: l.id } }, el('i')), el('span', { class: 'no', text: pad(order.get(l.id)!) }), el('span', { class: 'nm' }, swatch, el('b', { text: l.label }), el('small', { text: r.sample || '' })), el('span', { class: 'c-tag', text: r.tag }), el('span', { class: 'c-org', text: r.origin }), el('span', { class: 'c-size', text: r.size }));
        }));
    }
    function renderDetail() {
        const a = api(state.kind), box = root.querySelector('.ld-detail');
        const l = a ? list().find((x: any) => x.id === state.current[state.kind]) : null;
        if (!l) {
            box.replaceChildren(el('p', { class: 'ld-empty', text: loadingKinds.has(state.kind) ? '正在载入…' : '从左侧选一个库，这里显示它的全部内容。' }));
            return;
        }
        const on = safeEnabled(a).includes(l.id), r = a.row(l);
        const head = el('header', { class: 'ld-dhead' }, el('div', { class: 'ld-dtitle' }, r.symbol ? el('i', { class: 'ld-sym', style: r.color ? `color:${rgb(r.color)}` : null, text: r.symbol }) : r.color ? el('i', { class: 'ld-chip', style: `background:${rgb(r.color)}` }) : null, el('h2', { text: l.label })), el('p', { class: 'ld-dmeta', text: a.meta(l) }), el('div', { class: 'ld-dacts' }, el('button', { type: 'button', class: 'ld-use', role: 'switch', 'aria-checked': String(on), data: { toggle: l.id } }, el('i'), on ? '已启用' : '未启用'), el('span', { class: 'gap' }), el('button', { type: 'button', class: 'ld-key ld-primary', data: { ld: 'edit' } }, '编辑'), el('button', { type: 'button', class: 'ld-key', data: { ld: 'copy' } }, '复制'), a.canReset(l) ? el('button', { type: 'button', class: 'ld-key', data: { ld: 'reset' } }, '恢复默认') : null, a.canDelete(l) ? el('button', { type: 'button', class: 'ld-key danger', data: { ld: 'delete' } }, '删除') : null));
        const body = el('div', { class: 'ld-dbody', html: a.detail(l) });
        box.replaceChildren(head, body);
        body.scrollTop = 0;
    }
    function current() { return list().find((x: any) => x.id === state.current[state.kind]); }
    let toastTimer: ReturnType<typeof setTimeout> | undefined;
    function toast(message: string) { const t = $('toast'); if (!t) {
        alert(message);
        return;
    } t.textContent = message; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600); }
    function onClick(event: MouseEvent) {
        const target = event.target as HTMLElement | null;
        if (!target) return;
        const a = api(state.kind);
        const view = target.closest('[data-layout-choice]') as HTMLElement | null;
        if (view) {
            layout = view.dataset['layoutChoice'] || layout;
            try { localStorage.setItem(layoutKey, layout); } catch { /* 隐私模式忽略持久化失败 */ }
            renderLayout();
            revealSelection();
            return;
        }
        const kind = target.closest('.ld-kinds [data-kind]') as HTMLElement | null;
        if (kind) {
            const targetKind = kind.dataset['kind'] || state.kind;
            state.kind = targetKind;
            resetSearch();
            if (!$('libModal').hidden)
                $('libModal').hidden = true;
            const nextApi = api(targetKind);
            if (typeof nextApi?.load === 'function') {
                loadingKinds.add(targetKind);
                Promise.resolve(nextApi.load()).then(
                    () => {
                        loadingKinds.delete(targetKind);
                        if (!root.hidden && state.kind === targetKind) render();
                    },
                    (err: unknown) => {
                        loadingKinds.delete(targetKind);
                        console.warn(err);
                        if (!root.hidden && state.kind === targetKind) render();
                    }
                );
            }
            render();
            return;
        }
        const filter = target.closest('[data-filter]') as HTMLElement | null;
        if (filter) {
            state.filter[state.kind] = filter.dataset['filter'];
            renderSide();
            renderIndex();
            renderDetail();
            return;
        }
        const toggle = target.closest('[data-toggle]') as HTMLElement | null;
        if (toggle) {
            if (!a) return;
            const id = toggle.dataset['toggle'] || '', on = !safeEnabled(a).includes(id);
            try {
                const err = a.setEnabled(id, on);
                if (err) toast(err);
            } catch (err) { toast(String(err)); }
            render();
            root.querySelector(`.ld-row[data-id="${CSS.escape(id)}"] .ld-switch`)?.focus({ preventScroll: true });
            return;
        }
        const act = target.closest('[data-ld]') as HTMLElement | null;
        if (act) {
            const l = current(), op = act.dataset['ld'];
            if (op === 'back')
                close();
            else if (!a)
                return;
            else if (op === 'import')
                a.importFile();
            else if (op === 'export')
                a.exportEnabled();
            else if (op === 'create')
                a.create();
            else if (op === 'all' || op === 'none') {
                try {
                    const err = a.setMany(shown().map((item:{id:string})=>item.id),op === 'all');
                    if (err) toast(err);
                } catch (err) { toast(String(err)); }
                render();
            }
            else if (op === 'restore') {
                try {
                    a.restoreHidden();
                    render();
                } catch (err) { toast(err instanceof Error ? err.message : String(err)); }
            }
            else if (!l)
                return;
            else if (op === 'edit')
                a.edit(l);
            else if (op === 'copy')
                a.copy(l);
            else if (op === 'reset') {
                try {
                    if (a.reset(l))
                        render();
                } catch (err) { toast(err instanceof Error ? err.message : String(err)); }
            }
            else if (op === 'delete') {
                try {
                    if (a.remove(l)) {
                        state.current[state.kind] = null;
                        render();
                    }
                } catch (err) { toast(err instanceof Error ? err.message : String(err)); }
            }
            return;
        }
        const row = target.closest('.ld-row') as HTMLElement | null;
        if (row)
            select(row.dataset['id']);
    }
    function select(id: any) {
        if (!$('libModal').hidden)
            $('libModal').hidden = true;
        state.current[state.kind] = id;
        for (const r of root.querySelectorAll('.ld-row')) {
            const on = r.dataset.id === id;
            r.setAttribute('aria-selected', String(on));
            r.tabIndex = on ? 0 : -1;
        }
        renderDetail();
    }
    function onKey(event: any) {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
            const target = event.target as HTMLElement | null;
            if (target instanceof HTMLInputElement && target.closest('.ld-search')) {
                if (target.value) {
                    target.value = '';
                    target.dispatchEvent(new Event('input', { bubbles: true }));
                } else {
                    target.blur();
                }
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            if (!$('libModal').hidden) {
                $('libModal').hidden = true;
            }
            else
                close();
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const row = event.target.closest?.('.ld-row');
        if (!row || event.target !== row)
            return;
        if (['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(event.key)) {
            event.preventDefault();
            const rows = Array.from<HTMLElement>(row.parentElement.children);
            const cols = layout==='grid' ? getComputedStyle(row.parentElement).gridTemplateColumns.split(' ').length : 1;
            const i = rows.indexOf(row);
            const offset = event.key==='ArrowLeft' ? -1 : event.key==='ArrowRight' ? 1 : event.key==='ArrowUp' ? -cols : cols;
            const next = rows[i+offset];
            if (next?.classList.contains('ld-row')) {
                select(next.dataset['id']);
                next.focus();
                next.scrollIntoView({ block: 'nearest' });
            }
        }
        else if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            row.querySelector('.ld-switch').click();
        }
    }
    function install() {
        if (!G.Home || !G.RelLib || !G.SpeciesLib)
            return;
        G.Home.showLibrary = () => open('culture');
        G.RelLib.show = () => open('religion');
        G.SpeciesLib.show = () => open('species');
        G.ResourceLib.show = () => open('resource');
        G.LibDesk = { open, close, refresh, isOpen: () => !!root && !root.hidden };
    }
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', install) : install();
})(window);
