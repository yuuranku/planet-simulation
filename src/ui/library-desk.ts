/* 库工作台：文化库、宗教库、种族库合在一张台面上。
   左栏分类与启用概况 → 中栏索引表（一行一个库，行首开关决定是否参与推演）→ 右栏当前库的全部内容与操作。
   编辑表单就地出现在右栏，不再弹出覆盖整页的卡片。 */
(function (G: any) {
    'use strict';
    const $ = (id: any): any => document.getElementById(id);
    const KINDS: Array<[string, string, string, string, () => any]> = [
        ['culture', 'L1', '文化库', 'Cultures', () => G.Home?.desk],
        ['religion', 'L2', '宗教库', 'Faiths', () => G.RelLib?.desk],
        ['species', 'L3', '种族库', 'Species', () => G.SpeciesLib?.desk],
        ['map', 'L4', '地图库', 'Maps', () => G.MapLib?.desk],
    ];
    const state: any = { kind: 'culture', filter: { culture: 'all', religion: 'all', species: 'all', map: 'all' }, current: {}, query: '' };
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
    const api = (kind: string) => KINDS.find(k => k[0] === kind)?.[4]();
    const pad = (n: number | undefined) => String(n ?? 0).padStart(2, '0');
    const rgb = (c: unknown) => Array.isArray(c) ? `rgb(${c.join(',')})` : '';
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
        <label class="ld-search"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5.5 5.5"/></svg><input type="search" placeholder="按名称筛选" aria-label="按名称筛选"></label>
        <div class="ld-thead" aria-hidden="true"><span>启用</span><span>No.</span><span>名称</span><span class="c-tag">类别</span><span class="c-org">来源</span><span class="c-size">规模</span></div>
        <div class="ld-rows" role="listbox" aria-label="库"></div>
      </main>
      <section class="ld-detail" aria-live="polite"></section>`;
        document.body.append(root);
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKey);
        root.querySelector('.ld-search input').addEventListener('input', (event: any) => { state.query = event.target.value.trim(); renderIndex(); });
        // 旧页面上的导入、编辑保存都会重绘它们自己的网格：借此得知数据变了
        const watch = new MutationObserver(() => { if (!root.hidden)
            render(); });
        for (const id of ['libGrid', 'relGrid', 'speciesGrid'])
            if ($(id))
                watch.observe($(id), { childList: true });
        new MutationObserver(() => { if (!root.hidden && $('libModal').hidden)
            render(); }).observe($('libModal'), { attributes: true, attributeFilter: ['hidden'] });
        window.addEventListener('maplib-change', (event: Event) => {
            const detail = (event as CustomEvent<{ addedId?: string }>).detail;
            if (detail?.addedId)
                state.current.map = detail.addedId;
            if (!root.hidden)
                render();
        });
    }
    async function open(kind: string) {
        build();
        if (G.LibNav)
            G.LibNav(null);
        state.kind = kind;
        opener = document.activeElement;
        root.hidden = false;
        root.classList.remove('enter');
        void root.offsetWidth;
        root.classList.add('enter');
        root.querySelector('.ld-rows').replaceChildren(el('p', { class: 'ld-empty', text: '正在载入…' }));
        try {
            await api(kind).load();
        }
        catch (_: any) { }
        render();
        root.querySelector('.ld-kinds [aria-selected="true"]')?.focus({ preventScroll: true });
    }
    function close() {
        if (!$('libModal').hidden)
            $('libModal').hidden = true;
        root.hidden = true;
        window.dispatchEvent(new Event('library-close'));
        if (G.Home && !$('home').hidden)
            G.Home.renderHome();
        try {
            opener?.focus?.({ preventScroll: true });
        }
        catch (_: any) { }
    }
    function list() { return api(state.kind).list(); }
    function shown() {
        const a = api(state.kind), f = state.filter[state.kind], q = state.query.toLowerCase();
        return list().filter((l: any) => (f === 'all' || a.filterOf(l) === f) && (!q || String(l.label).toLowerCase().includes(q)));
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
        const curApi = api(state.kind);
        const impBtn = root.querySelector('[data-ld="import"]');
        const expBtn = root.querySelector('[data-ld="export"]');
        const newBtn = root.querySelector('[data-ld="create"]');
        if (impBtn) impBtn.textContent = curApi?.importLabel || '导入';
        if (expBtn) expBtn.textContent = curApi?.exportLabel || '导出已启用';
        if (newBtn) newBtn.textContent = curApi?.createLabel || '＋ 新建';
        root.querySelector('.ld-kinds').replaceChildren(...KINDS.map(([k, code, name, en, get]) => {
            const a = get();
            if (!a) return null;
            let on = '—', all = '—';
            try {
                on = a.enabled().length;
                all = a.list().length;
            }
            catch (_: unknown) { }
            return el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === state.kind), data: { kind: k } }, el('span', { class: 'code', text: code }), el('b', { text: name }), el('span', { class: 'en', text: en }), el('span', { class: 'cnt', text: on + '/' + all }));
        }).filter(Boolean));
    }
    function renderSide() {
        const a = api(state.kind), libs = list(), en = new Set(a.enabled());
        const n = libs.filter((l: any) => en.has(l.id)).length;
        const usage = root.querySelector('.ld-usage');
        usage.replaceChildren(el('p', { class: 'ld-big' }, el('b', { text: pad(n) }), el('span', { text: '/ ' + pad(libs.length) })), el('p', { class: 'ld-cap', text: a.cap || '已启用，参与下一次推演' }), el('div', { class: 'ld-meter', 'aria-hidden': 'true' }, el('i', { style: `width:${libs.length ? n / libs.length * 100 : 0}%` })), el('div', { class: 'ld-side-acts' }, el('button', { type: 'button', class: 'ld-key', data: { ld: 'all' }, disabled: n === libs.length }, '全部启用'), a.hiddenCount && a.hiddenCount() ? el('button', { type: 'button', class: 'ld-key', data: { ld: 'restore' } }, '找回已删 ' + a.hiddenCount()) : null));
        const filters = a.filters();
        const sec = root.querySelector('.ld-filter-sec');
        sec.hidden = !filters.length;
        const f = state.filter[state.kind];
        const row = (key: any, label: any, items: any, i?: any) => {
            const on = items.filter((l: any) => en.has(l.id)).length;
            return el('button', { type: 'button', class: 'ld-frow', 'aria-pressed': String(f === key), data: { filter: key } }, el('span', { class: 'code', text: i == null ? '00' : pad(i + 1) }), el('span', { text: label }), el('small', { text: on + '/' + items.length }));
        };
        sec.querySelector('.ld-filters').replaceChildren(row('all', '全部', libs), ...filters.map(([k, label]: any, i: any) => row(k, label, libs.filter((l: any) => a.filterOf(l) === k), i)));
        root.querySelector('.ld-note').textContent = a.note;
        root.dataset.deskKind = state.kind;
    }
    function renderIndex() {
        const a = api(state.kind), rows = shown(), en = new Set(a.enabled());
        if (!rows.some((l: any) => l.id === state.current[state.kind]))
            state.current[state.kind] = rows[0]?.id;
        const box = root.querySelector('.ld-rows');
        if (!rows.length) {
            box.replaceChildren(el('p', { class: 'ld-empty', text: state.query ? '没有名称含「' + state.query + '」的库。' : '这一类还没有库。' }));
            renderDetail();
            return;
        }
        const order = new Map<string, number>(list().map((x: { id: string }, i: number) => [x.id, i + 1]));
        box.replaceChildren(...rows.map((l: any) => {
            const r = a.row(l), on = en.has(l.id), cur = l.id === state.current[state.kind];
            const swatch = r.thumb ? el('img', { class: 'ld-thumb', src: r.thumb, alt: '' }) : r.symbol ? el('i', { class: 'ld-sym', style: r.color ? `color:${rgb(r.color)}` : null, text: r.symbol }) : r.color ? el('i', { class: 'ld-chip', style: `background:${rgb(r.color)}` }) : null;
            return el('div', { class: 'ld-row', role: 'option', tabindex: cur ? '0' : '-1', 'aria-selected': String(cur), data: { id: l.id, on: String(on) } }, el('button', { type: 'button', class: 'ld-switch', role: 'switch', 'aria-checked': String(on), 'aria-label': (on ? '停用 ' : '启用 ') + l.label, data: { toggle: l.id } }, el('i')), el('span', { class: 'no', text: pad(order.get(l.id)) }), el('span', { class: 'nm' }, swatch, el('b', { text: l.label }), el('small', { text: r.sample || '' })), el('span', { class: 'c-tag', text: r.tag }), el('span', { class: 'c-org', text: r.origin }), el('span', { class: 'c-size', text: r.size }));
        }));
    }
    function renderDetail() {
        const a = api(state.kind), box = root.querySelector('.ld-detail');
        const l = list().find((x: any) => x.id === state.current[state.kind]);
        if (!l) {
            box.replaceChildren(el('p', { class: 'ld-empty', text: '从左侧选一个库，这里显示它的全部内容。' }));
            return;
        }
        const on = a.enabled().includes(l.id), r = a.row(l);
        const canEdit = a.canEdit ? a.canEdit(l) : true;
        const canCopy = a.canCopy ? a.canCopy(l) : true;
        const head = el('header', { class: 'ld-dhead' }, el('div', { class: 'ld-dtitle' }, r.symbol ? el('i', { class: 'ld-sym', style: r.color ? `color:${rgb(r.color)}` : null, text: r.symbol }) : r.color ? el('i', { class: 'ld-chip', style: `background:${rgb(r.color)}` }) : null, el('h2', { text: l.label })), el('p', { class: 'ld-dmeta', text: a.meta(l) }), el('div', { class: 'ld-dacts' }, el('button', { type: 'button', class: 'ld-use', role: 'switch', 'aria-checked': String(on), data: { toggle: l.id } }, el('i'), on ? '已启用' : '未启用'), el('span', { class: 'gap' }), canEdit ? el('button', { type: 'button', class: 'ld-key ld-primary', data: { ld: 'edit' } }, '编辑') : null, canCopy ? el('button', { type: 'button', class: 'ld-key', data: { ld: 'copy' } }, '复制') : null, a.canReset(l) ? el('button', { type: 'button', class: 'ld-key', data: { ld: 'reset' } }, '恢复默认') : null, a.canDelete(l) ? el('button', { type: 'button', class: 'ld-key danger', data: { ld: 'delete' } }, '删除') : null));
        const body = el('div', { class: 'ld-dbody', html: a.detail(l) });
        box.replaceChildren(head, body);
        body.scrollTop = 0;
    }
    function current() { return list().find((x: any) => x.id === state.current[state.kind]); }
    let toastTimer: any;
    function toast(message: string) { const t = $('toast'); if (!t) {
        alert(message);
        return;
    } t.textContent = message; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600); }
    function onClick(event: any) {
        const a = api(state.kind);
        const kind = event.target.closest('.ld-kinds [data-kind]');
        if (kind) {
            state.kind = kind.dataset.kind;
            if (!$('libModal').hidden)
                $('libModal').hidden = true;
            a.load && api(state.kind).load().then(render);
            render();
            return;
        }
        const filter = event.target.closest('[data-filter]');
        if (filter) {
            state.filter[state.kind] = filter.dataset.filter;
            renderSide();
            renderIndex();
            renderDetail();
            return;
        }
        const toggle = event.target.closest('[data-toggle]');
        if (toggle) {
            const id = toggle.dataset.toggle, on = !a.enabled().includes(id);
            const err = a.setEnabled(id, on);
            if (err)
                toast(err);
            render();
            root.querySelector(`.ld-row[data-id="${CSS.escape(id)}"] .ld-switch`)?.focus({ preventScroll: true });
            return;
        }
        const act = event.target.closest('[data-ld]');
        if (act) {
            const l = current(), op = act.dataset.ld;
            if (op === 'back')
                close();
            else if (op === 'import')
                a.importFile();
            else if (op === 'export')
                a.exportEnabled(l);
            else if (op === 'create')
                a.create();
            else if (op === 'all') {
                a.enableAll();
                render();
            }
            else if (op === 'restore') {
                a.restoreHidden();
                render();
            }
            else if (!l)
                return;
            else if (op === 'edit')
                a.edit(l);
            else if (op === 'copy')
                a.copy(l);
            else if (op === 'reset') {
                if (a.reset(l))
                    render();
            }
            else if (op === 'delete') {
                if (a.remove(l)) {
                    state.current[state.kind] = null;
                    render();
                }
            }
            return;
        }
        const row = event.target.closest('.ld-row');
        if (row)
            select(row.dataset.id);
    }
    function select(id: string) {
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
        if (event.key === 'Escape') {
            if (!$('libModal').hidden) {
                $('libModal').hidden = true;
            }
            else
                close();
            event.stopPropagation();
            return;
        }
        const row = event.target.closest?.('.ld-row');
        if (!row || event.target !== row)
            return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = event.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
            if (next?.classList.contains('ld-row')) {
                select(next.dataset.id);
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
        if (G.MapLib)
            G.MapLib.show = () => open('map');
        G.LibDesk = { open, close, isOpen: () => !!root && !root.hidden };
    }
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', install) : install();
})(window);
