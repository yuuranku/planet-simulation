/* 植物生长、通用来源和生产规则在资源库设置，具名来源的资格和适生地由物种库提供。 */
(function (root: typeof globalThis) {
    'use strict';
    const G = root as typeof globalThis & {
        Creation: { hsl(h: number, s: number, l: number): number[] };
        HumanRules: { SPECIES: PlanetSpecies[] };
        SpeciesLib: {
            desk: { list(): PlanetSpecies[]; enabled(): string[] };
            rename(id: string, label: string): void;
        };
        LibDesk: { refresh(kind: string, id: string): void; open(kind: string): void };
    };
    const R = ResourceRules;
    const version = 3;
    const key = 'planet-resource-library-v' + version;
    const focusKey = 'planet-resource-focus';
    function safeStorageGet(k: string): string | null {
        try { return localStorage.getItem(k); } catch { return null; }
    }
    function safeStorageSet(k: string, v: string): boolean {
        try { localStorage.setItem(k, v); return true; } catch { return false; }
    }
    let focusId = safeStorageGet(focusKey) ?? '';
    document.addEventListener('click', (event) => {
        if (!(event.target instanceof Element)) return;
        const sourceId = event.target.closest('#libDesk [data-source-species]')?.getAttribute('data-source-species');
        if (sourceId) G.LibDesk.refresh('species', sourceId);
        const productId = event.target.closest('#libDesk [data-output-resource]')?.getAttribute('data-output-resource');
        if (productId) G.LibDesk.refresh('resource', productId);
        const button = event.target.closest('#libDesk [data-resource-focus]');
        const id = button?.getAttribute('data-resource-focus');
        if (!button || !id) return;
        focusId = focusId === id ? '' : id;
        safeStorageSet(focusKey, focusId);
        button.setAttribute('aria-pressed', String(!!focusId));
        button.textContent = focusId ? '取消关注' : '关注此资源';
    });
    const builtins = R.defaults();
    const suppliers = (sources: readonly ResourceSource[]) => new Set(sources.flatMap((s) => s.species ? [s.species] : []));
    const suppliedBy = (item: ResourceItem, id: string) => item.sources.some((s) => s.species === id);
    const hasSpecies = (item: ResourceItem) => item.sources.some((s) => !!s.species);
    const hasLiveSpecies = (item: ResourceItem) => {
        const known = new Set(species().map((s) => s.id));
        return item.sources.some((s) => !!s.species && known.has(s.species));
    };
    const generalHunt = (s: ResourceSource) => s.species === '' && template(s).method === 'hunt';
    function generalSource(s: ResourceSource) {
        if (generalHunt(s)) return '本地猎物（含未收录物种）';
        if (template(s).method === 'forest') return '本地林木（含未收录树种）';
        return '';
    }
    const template = (s: ResourceSource) => R.templates.find((t) => t.id === s.template)!;
    const label = (opts: ResourceOption[], id: string) => opts.find((o) => o.id === id)?.label ?? id;
    const species = () => G.SpeciesLib.desk.list();
    const enabledSpecies = () => new Set(G.SpeciesLib.desk.enabled());
    const supports = (l: PlanetSpecies, method: string) =>
        !l.intelligent && l.resourceEnabled && l.uses.includes(method);
    const biological = (method: string) => method !== 'mine' && method !== 'water';
    const esc = (text: string) =>
        text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const options = (opts: ResourceOption[], value?: string) =>
        opts
            .map((o) => `<option value="${esc(o.id)}"${value === o.id ? ' selected' : ''}>${esc(o.label)}</option>`)
            .join('');
    const $ = (id: string) => document.getElementById(id)!;
    interface Saved {
        items: ResourceItem[];
        disabled: string[];
    }
    // 同名独立资源与共用产物互斥。更换产物时只移除对应来源，保留同一预设下的其他物种。
    function catalogOf(items: ResourceItem[]) {
        const assigned = suppliers(items.flatMap((l) => l.sources));
        const separate = suppliers(items.filter((l) => !l.shared).flatMap((l) => l.sources));
        const entries = new Map<string, ResourceItem>();
        const overrides = new Map(items.map((item) => [item.id, item]));
        for (const item of builtins) {
            const taken = item.shared ? separate : assigned;
            const sources = item.sources.filter((s) => !s.species || !taken.has(s.species));
            if (sources.length || overrides.has(item.id)) entries.set(item.id, { ...item, sources });
        }
        for (const item of items) entries.set(item.id, item);
        return entries;
    }
    function validateEntries(items: ResourceItem[]) {
        for (const item of items) {
            const original = builtins.find((l) => l.id === item.id);
            if (original && !original.shared && hasSpecies(original) !== hasSpecies(item))
                throw Error('不能在这里更改物种关联状态：' + item.label);
        }
        R.validateAll([...catalogOf(items).values()]);
        return items;
    }
    function read(): Saved {
        const data = safeStorageGet(key);
        if (!data) return { items: [], disabled: [] };
        try {
            const parsed = JSON.parse(data);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                throw Error('资源库格式损坏');
            if (!Array.isArray(parsed.disabled) || parsed.disabled.some((id: unknown) => typeof id !== 'string'))
                throw Error('资源库启用状态损坏');
            return { items: validateEntries(R.validateAll(parsed.items)), disabled: parsed.disabled };
        } catch (err) {
            console.warn('资源库本地数据损坏或受限，已安全回退默认库：', err);
            return { items: [], disabled: [] };
        }
    }
    let saved: Saved;
    function data() {
        return (saved ??= read());
    }
    const list = () => {
        const all = catalogOf(data().items);
        for (const s of species()) {
            const entry = [...all.values()].find((item) => suppliedBy(item, s.id));
            if (entry) {
                if (!entry.shared && entry.label !== s.label) all.set(entry.id, { ...entry, label: s.label });
            } else if (s.resourceEnabled && !s.intelligent) {
                // 单独导入物种时与新建表单共用默认选择。资源库有明确配置时始终沿用它。
                const matches = defaultProducts(s, [...all.values()]);
                if (matches.length) {
                    for (const item of matches) {
                        const sources = suggestedSources(s, item);
                        all.set(item.id, { ...item, sources: [...item.sources, ...sources] });
                    }
                } else {
                    const item = speciesProduct(s, all);
                    all.set(item.id, item);
                }
            }
        }
        return [...all.values()];
    };
    const productsFor = (id: string) => list().filter((l) => suppliedBy(l, id));
    // 删除物种、改换产物和更新本物种产地使用同一个事务。
    function replaceSupply(id: string, commitSpecies: () => void, values: ResourceItem[] = []) {
        const changes = new Map(data().items.map((item) => [item.id, item]));
        const disabled = new Set(data().disabled);
        const pending = new Map(values.map((item) => [item.id, item]));
        for (const item of catalogOf(data().items).values()) {
            const edited = pending.get(item.id);
            const index = item.sources.findIndex((s) => s.species === id);
            if (index < 0 && !edited) continue;
            const sources = item.sources.filter((s) => s.species !== id);
            if (edited) {
                sources.splice(index < 0 ? sources.length : index, 0, ...edited.sources);
                pending.delete(item.id);
            }
            if (sources.length) changes.set(item.id, { ...(edited ?? item), sources });
            else {
                changes.delete(item.id);
                disabled.delete(item.id);
            }
        }
        commit([...changes.values(), ...pending.values()], [...disabled], commitSpecies);
    }
    function resetFor(id: string, commitSpecies: () => void) {
        const catalog = catalogOf(data().items);
        const original = builtins.filter((item) => suppliedBy(item, id));
        const values = original.map((item) => {
            const current = catalog.get(item.id) ?? item;
            const existing = current.sources.filter((s) => s.species === id);
            const sources = existing.length ? existing : item.sources.filter((s) => s.species === id);
            return { ...current, sources };
        });
        replaceSupply(id, commitSpecies, values);
    }
    function ensureEnabled() {
        if (enabledItems().length) return '';
        const defaults = new Set(builtins.map((l) => l.id));
        commit(
            data().items,
            data().disabled.filter((id) => !defaults.has(id))
        );
        return '资源库';
    }
    const enabledItems = () => list().filter((l) => !data().disabled.includes(l.id));
    function commit(items: ResourceItem[], disabled: string[], commitSpecies?: () => void) {
        const next = { items: validateEntries(R.validateAll(items)), disabled };
        const previous = saved;
        const raw = commitSpecies ? localStorage.getItem(key) : null;
        localStorage.setItem(key, JSON.stringify(next));
        saved = next;
        try {
            commitSpecies?.();
        } catch (error) {
            saved = previous;
            if (raw === null) localStorage.removeItem(key);
            else localStorage.setItem(key, raw);
            throw error;
        }
    }
    function put(items: ResourceItem[], enable: boolean, commitSpecies?: () => void) {
        const changes = new Map(data().items.map((l) => [l.id, l]));
        for (const l of items) {
            const prior = changes.get(l.id);
            if (prior && !prior.shared && hasSpecies(prior) !== hasSpecies(l))
                throw Error('不能在这里更改物种关联状态：' + l.label);
            changes.set(l.id, l);
        }
        commit(
            [...changes.values()],
            data().disabled.filter((id) => !enable || !items.some((l) => l.id === id)),
            commitSpecies
        );
        if (!commitSpecies) G.LibDesk.refresh('resource', items[0].id);
    }
    function ownerFor(source: ResourceSource, draft?: PlanetSpecies) {
        if (!source.species) return;
        return source.species === draft?.id ? draft : species().find((l) => l.id === source.species);
    }
    function status(s: ResourceSource, draft?: PlanetSpecies) {
        if (!s.species) return '';
        const l = ownerFor(s, draft);
        if (!l) return '请先导入对应的物种';
        if (l !== draft && !enabledSpecies().has(l.id)) return '物种已停用';
        if (!l.resourceEnabled || l.intelligent) return '物种未开放资源用途';
        if (!supports(l, template(s).method)) return '物种未开放此生产方式';
        const habitats = s.habitats?.length ? s.habitats : template(s).habitats;
        if (habitats.length && l.habitats.length && !habitats.some((h) => l.habitats.includes(h)))
            return '产地与物种的适生地不重叠';
        return '';
    }
    const thresholds = { forage: '牧草', winter: '越冬', water: '水源', open: '开阔度' };
    const levels = ['地表', '浅层', '中层', '深层'];
    const depthOptions = levels.map((label, i) => ({ id: String(i), label }));
    const factor = (id: string) => R.environment.find((x) => x.id === id)!;
    function rangeInputs(id: string, row?: ResourcePreference) {
        const f = factor(id);
        const field = (key: Exclude<keyof ResourcePreference, 'factor'>, title: string, placeholder: number) =>
            `<label>${title}<input type="number" step="any" min="${f.min}" max="${f.max}" data-limit="${key}"
                placeholder="${placeholder}" value="${row?.[key] ?? ''}"></label>`;
        return `<small>${esc(f.description)}　${f.min}～${f.max} ${esc(f.unit)}</small>
            <div class="res-limits">${field('min', '允许下限', f.min)}${field('idealMin', '偏好下限', row?.min ?? f.min)}
                ${field('idealMax', '偏好上限', row?.max ?? f.max)}${field('max', '允许上限', f.max)}</div>`;
    }
    function readPreference(row: HTMLElement): ResourcePreference {
        const f = factor(row.querySelector('select')!.value);
        const value = (key: string, empty: number) => {
            const input = row.querySelector<HTMLInputElement>(`[data-limit=${key}]`)!;
            return input.value === '' && !input.validity.badInput ? empty : input.valueAsNumber;
        };
        const min = value('min', f.min);
        const max = value('max', f.max);
        return { factor: f.id, min, idealMin: value('idealMin', min), idealMax: value('idealMax', max), max };
    }
    function readEnvironment(host: HTMLElement): ResourcePreference[] {
        return [...host.querySelectorAll<HTMLElement>('.res-pref')].map(readPreference);
    }
    // 每个物种和每条生产途径只读写自己的条件，草稿可暂时越界，保存时由统一规则校验。
    function bindEnvironment(host: HTMLElement, rows: readonly ResourcePreference[] = [], natural = false) {
        const choices = R.environment.filter(({ id }) => !natural || (id !== 'water' && id !== 'irrigation'));
        const groups = [...new Set(choices.map((x) => x.group))];
        const content = `<div class="res-heading"><b>${natural ? '自然分布条件' : '环境因子'}</b>
            <button type="button" class="ld-key" data-pref-add>＋ 添加条件</button></div>
            <small>偏好范围内最适宜，超出允许范围后为零。允许值留空取因子边界，偏好值留空取对应的允许值。</small>
            <div class="res-prefs"></div>`;
        host.innerHTML = natural ? content :
            `<details class="res-extra"><summary>生产环境<small></small></summary>${content}</details>`;
        const list = host.querySelector<HTMLElement>('.res-prefs')!;
        const add = host.querySelector<HTMLButtonElement>('[data-pref-add]')!;
        function available() {
            const selects = [...list.querySelectorAll('select')];
            const used = new Set(selects.map((s) => s.value));
            for (const select of selects)
                for (const option of select.options) option.disabled = !option.selected && used.has(option.value);
            add.disabled = used.size === choices.length;
            if (!natural) {
                const names = selects.map((select) => factor(select.value).label);
                host.querySelector('summary small')!.textContent = names.length
                    ? names.slice(0, 2).join('、') + (names.length > 2 ? ' 等 ' + names.length + ' 项' : '')
                    : '未额外限制';
            }
            return choices.find((x) => !used.has(x.id));
        }
        function append(id: string, row?: ResourcePreference) {
            const entry = document.createElement('div');
            entry.className = 'res-pref';
            const menu = groups.map(
                (group) =>
                    `<optgroup label="${esc(group)}">${options(
                        choices.filter((x) => x.group === group),
                        id
                    )}</optgroup>`
            );
            entry.innerHTML = `<div class="res-heading"><select aria-label="环境因子">${menu.join('')}</select>
                <button type="button" class="ld-key" data-pref-remove>删除条件</button></div>
                <div class="res-range">${rangeInputs(id, row)}</div>`;
            const select = entry.querySelector('select')!;
            select.onchange = () => {
                entry.querySelector('.res-range')!.innerHTML = rangeInputs(select.value);
                available();
            };
            entry.oninput = (event) => {
                const input = event.target;
                if (!(input instanceof HTMLInputElement)) return;
                const anchor = entry.querySelector<HTMLInputElement>('[data-limit=min]')!;
                try {
                    R.validateEnvironment([readPreference(entry)], natural);
                    anchor.setCustomValidity('');
                } catch (error) {
                    anchor.setCustomValidity(error instanceof Error ? error.message : '请检查环境条件');
                }
                const key = input.dataset['limit'];
                if (key !== 'min' && key !== 'max') return;
                entry.querySelector<HTMLInputElement>(
                    key === 'min' ? '[data-limit=idealMin]' : '[data-limit=idealMax]'
                )!.placeholder = input.value || input.placeholder;
            };
            entry.querySelector('button')!.onclick = () => {
                entry.remove();
                available();
                host.dispatchEvent(new Event('input', { bubbles: true }));
            };
            list.append(entry);
            return select;
        }
        for (const row of rows) append(row.factor, row);
        available();
        add.onclick = () => {
            const next = available();
            if (!next) return;
            const select = append(next.id);
            available();
            select.focus();
            host.dispatchEvent(new Event('input', { bubbles: true }));
        };
        return () => readEnvironment(host);
    }
    function describe(s: ResourceSource) {
        const t = template(s);
        const source = s.species && species().find((x) => x.id === s.species);
        const jump = source
            ? `<button type="button" class="res-jump" data-source-species="${esc(source.id)}" title="在物种库查看">${esc(source.label)} ↗</button>`
            : '';
        const parts = [
            source && source.magical && '魔法造物',
            s.species === '' ? generalSource(s) : s.species && !source && s.species,
            s.mineral && label(R.minerals, s.mineral),
            s.rock && label(R.rocks, s.rock),
            t.method === 'mine' && '矿床埋深 ' + levels[s.minDepth ?? 0] + '～' + levels[s.maxDepth ?? 3],
            s.depth != null && '可开采至' + levels[s.depth]
        ];
        const more = (Object.keys(thresholds) as (keyof typeof thresholds)[])
            .filter((k) => s[k] != null)
            .map((k) => thresholds[k] + ' ≥ ' + s[k]);
        for (const row of s.environment ?? []) {
            const f = factor(row.factor);
            more.push(`${f.label} ${row.min}～${row.max}${f.unit}（偏好 ${row.idealMin}～${row.idealMax}${f.unit}）`);
        }
        const places = (s.habitats?.length ? s.habitats : t.habitats).map((id) => label(R.habitats, id));
        const issue = status(s);
        return `<section class="res-route"><strong>${esc(label(R.methods, t.method))} · ${esc(t.label)}</strong>
            <p>${jump}${esc([...parts, ...places].filter(Boolean).join(' · '))}</p>
            <p>${esc([...more, s.template === 'pen' && (s.pen ? '已有圈舍' : '缺少圈舍'), '出现率 ' + s.chance + '%', '开发份额 ' + s.share + '%'].filter(Boolean).join('　'))}</p>
            ${issue ? `<p class="res-alert">本途径暂停 · ${issue}</p>` : ''}</section>`;
    }
    const modal = () => $('libModal');
    const close = () => {
        modal().hidden = true;
    };
    function sourceSummary(item: ResourceItem) {
        const methods = new Set(item.sources.map((s) => label(R.methods, template(s).method)));
        const places = new Set(item.sources.flatMap((s) => s.habitats ?? template(s).habitats));
        const area = [...places].map((id) => label(R.habitats, id)).join('、');
        const warning = item.sources.some((s) => status(s));
        const intro = item.shared ? item.sources.length + ' 条来源 · ' :
            item.plant ? (item.plant.origin === 'single' ? '单一起源 · ' : '多起源 · ') : '';
        return `<details class="ru-summary" ${warning ? 'open' : ''}>
            <summary>${intro}${esc([...methods].join('、'))} · ${esc(area || item.sources.length + ' 条途径')}<span class="res-view"></span></summary>
            ${item.sources.map(describe).join('')}</details>`;
    }
    function panel(title: string, html: string, submit: string, save: (form: HTMLFormElement) => void) {
        const host = $('libModalBody');
        host.innerHTML = `<header class="lm-head"><h3>${esc(title)}</h3><button type="button" class="x" data-lm-close aria-label="关闭">×</button></header>
            <form class="lm-body res-form" id="resForm">${html}</form>
            <footer class="lm-foot"><span role="alert" class="res-alert"></span><button type="button" class="btn ghost" data-lm-close>取消</button><button type="submit" form="resForm" class="btn primary">${submit}</button></footer>`;
        modal().hidden = false;
        const form = host.querySelector('form')!;
        form.onsubmit = (e) => {
            e.preventDefault();
            try {
                save(form);
            } catch (err) {
                host.querySelector('[role=alert]')!.textContent = err instanceof Error ? err.message : String(err);
            }
        };
        return form;
    }
    function routesHtml(sources: readonly ResourceSource[], draft?: PlanetSpecies) {
        const ids = suppliers(sources);
        const choices = Array.from(ids, id => ({ id, label: label(species(), id) }));
        const general = sources.some(generalHunt);
        if (general) choices.unshift({ id: '', label: '本地猎物' });
        return `<details class="res-routes" ${ids.size ? '' : 'open'}>
            <summary><strong></strong><span class="res-origin"></span><span class="res-edit"></span></summary>
            <div class="res-sources">${sources.map((s) => routeHtml(s, sources.length === 1, draft)).join('')}</div>
            ${choices.length > 1 ? `<label>为以下来源添加生产方式<select data-supplier>${options(choices)}</select></label>` : ''}
            <button type="button" class="ld-key" data-add>＋ 添加生产方式</button>
            ${ids.size > 1 || general ? '<p>要增减来源物种，请在物种库修改「产出资源」。</p>' : ''}
        </details>`;
    }
    function refreshRoutes(form: HTMLFormElement, draft?: PlanetSpecies) {
        const group = form.querySelector<HTMLDetailsElement>('.res-routes')!;
        const boxes = [...group.querySelectorAll('fieldset')];
        const sources = boxes.map(readRoute);
        refreshStock(form, sources);
        const plant = form.querySelector<HTMLDetailsElement>('[data-plant]');
        if (plant) {
            const visible = sources.some(plantSource);
            plant.hidden = !visible;
            for (const field of plant.querySelectorAll<HTMLInputElement>('input,select')) field.disabled = !visible;
        }
        const kind = form.querySelector<HTMLElement>('[data-era-kind]')!;
        const previous = kind.dataset['template'];
        const source = sources[0];
        if (previous && previous !== source.template) {
            // 换主要来源时只替换未调整过的预设，保留用户已设定的整条曲线。
            const before = R.eraDefaults(R.source(previous)).eraRates;
            const inputs = [...form.querySelectorAll<HTMLInputElement>('.res-era input')];
            if (inputs.every((input, i) => input.valueAsNumber === (before?.[R.eras[i].stage] ?? 100))) {
                const after = R.eraDefaults(source).eraRates;
                inputs.forEach((input, i) => input.value = String(after?.[R.eras[i].stage] ?? 100));
                inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
        kind.dataset['template'] = source.template;
        kind.textContent = eraKind(sources);
        const ids = suppliers(sources);
        const names = new Set(sources.map((s) => label(R.methods, template(s).method)));
        const places = new Set(sources.flatMap((s) => s.habitats ?? template(s).habitats));
        const general = sources.some(generalHunt);
        const name = general ? (ids.size ? '本地通用来源与 ' + ids.size + ' 种指定物种' : '本地通用来源')
            : ids.size > 1 ? ids.size + ' 种共同供应'
            : ownerFor(source, draft)?.label ?? form.querySelector<HTMLInputElement>('[name=label]')!.value;
        const summary = ids.size || general
            ? [name, [...names].join('、'), [...places].map((h) => label(R.habitats, h)).join('/')]
            : [boxes.length + ' 条', [...names].join('、')];
        group.querySelector('summary strong')!.textContent = ids.size || general ? '来源' : '生产方式';
        group.querySelector('.res-origin')!.textContent = summary.filter(Boolean).join(' · ');
        group.querySelector('button[data-add]')!.toggleAttribute('disabled', boxes.length >= 64);
        for (const box of boxes) {
            const count = sources.filter((s) => (s.species ?? '') === box.dataset['species']).length;
            box.querySelector('[data-remove]')!.toggleAttribute('hidden', count === 1);
        }
    }
    function bindRoutes(form: HTMLFormElement, sources: readonly ResourceSource[], draft?: PlanetSpecies) {
        form.querySelectorAll<HTMLFieldSetElement>('.res-sources > fieldset')
            .forEach((box, i) => bindRoute(box, sources[i], draft));
        refreshRoutes(form, draft);
    }
    function resetRoutes(form: HTMLFormElement, sources: readonly ResourceSource[], draft?: PlanetSpecies) {
        form.querySelector('.res-routes')!.outerHTML = routesHtml(sources, draft);
        bindRoutes(form, sources, draft);
    }
    function routeHtml(s: ResourceSource, open: boolean, draft?: PlanetSpecies) {
        const t = template(s);
        const pct = (k: 'chance' | 'share' | keyof typeof thresholds, title: string) =>
            `<label>${title}<input type="number" min="0" max="100" required name="${k}" value="${s[k] ?? 0}"></label>`;
        const select = (k: string, title: string, choices: ResourceOption[], value?: string) =>
            `<label>${title}<select name="${k}" required>${options(choices, value)}</select></label>`;
        const allowed = ownerFor(s, draft)?.uses;
        const methods = R.methods.filter(({ id }) => {
            if (s.species) return id === t.method || allowed?.includes(id);
            if (generalHunt(s)) return id === 'hunt';
            return !biological(id) || R.templates.some((entry) => entry.method === id && R.direct(entry.id));
        });
        const method = select('method', '生产方式', methods, t.method);
        const sites = R.templates.filter((x) =>
            x.method === t.method && (!!s.species || !biological(t.method) || R.direct(x.id))
        );
        const site = select('template', '产地类型', sites, t.id);
        let source = '', limits = '';
        if (t.method === 'mine') {
            const unrestricted = { id: '*', label: '不限' };
            source = select('mineral', '矿种', [unrestricted, ...R.mineralsFor(t.id)], s.mineral || '*')
                + select('rock', '岩性', [unrestricted, ...R.rocks], s.rock || '*');
            limits = `<details class="res-extra"><summary>矿床与开采深度<small data-limits></small></summary>
                <div class="res-fields">${select('minDepth', '最浅埋深', depthOptions, String(s.minDepth ?? 0))}
                    ${select('maxDepth', '最深埋深', depthOptions, String(s.maxDepth ?? 3))}
                    ${select('depth', '可开采至', depthOptions, String(s.depth))}</div>
                <p>埋深范围用于筛选矿床。超过开采能力的矿床暂时没有产量。</p>
            </details>`;
        }
        if (t.method === 'herd') {
            limits = `<details class="res-extra"><summary>畜牧条件<small data-limits></small></summary>
                <div class="res-fields">${(Object.keys(thresholds) as (keyof typeof thresholds)[])
                    .map((k) => pct(k, thresholds[k] + '下限')).join('')}</div>
                ${s.template === 'pen' ? `<label class="res-check"><input type="checkbox" name="pen" ${s.pen ? 'checked' : ''}>当地有圈舍</label>` : ''}
            </details>`;
        }
        const habitats = s.habitats?.length ? s.habitats : t.habitats;
        return `<fieldset class="res-route" data-template="${esc(t.id)}" data-species="${esc(s.species ?? '')}">
            <details class="res-path" ${open ? 'open' : ''}>
                <summary><span class="res-path-title"><strong></strong><small></small></span>
                    <span class="res-ratio"></span></summary>
                <div class="res-path-body">
                    <div class="res-fields">${method}${site}${source}</div>
                    <p>${esc(t.description)}</p>
                    <div class="res-path-rate">${pct('chance', '出现率 %')}${pct('share', '开发份额 %')}
                        <button type="button" class="ld-key" data-remove>移除此方式</button></div>
                    <p class="res-path-note">出现率是符合条件的地区形成产地的概率。开发份额是当地可用产能中投入生产的比例。</p>
                    <details class="res-extra"><summary>生境<small data-sites></small></summary>
                        <div class="res-habitats">${R.habitats.map((h) => `<label class="res-check"><input type="checkbox" name="habitats" value="${esc(h.id)}" ${habitats.includes(h.id) ? 'checked' : ''}>${esc(h.label)}</label>`).join('')}</div>
                        <p>可选多项，满足其中一项即可。全部清空时使用产地的默认生境。</p>
                    </details>
                    ${limits}
                    ${biological(t.method) ? '<div class="res-environment"></div>' : ''}
                </div>
            </details>
            <p class="res-alert"></p>
        </fieldset>`;
    }
    function refreshRoute(box: HTMLFieldSetElement, draft?: PlanetSpecies) {
        const s = readRoute(box), t = template(s);
        const sites = (s.habitats ?? t.habitats).map((id) => label(R.habitats, id)).join('、') || '不限';
        const name = s.species === '' ? generalSource(s)
            : s.species ? ownerFor(s, draft)?.label ?? s.species : s.mineral && label(R.minerals, s.mineral);
        const count = s.environment?.length;
        const note = [label(R.methods, t.method), sites, count && count + ' 项环境条件'];
        let issue = status(s, draft);
        if (t.method === 'mine') {
            const range = levels[s.minDepth!] + '～' + levels[s.maxDepth!];
            note[1] = (s.rock ? label(R.rocks, s.rock) + ' · ' : '') + range;
            box.querySelector('[data-limits]')!.textContent = range + ' · 可开采至' + levels[s.depth!];
            if (s.minDepth! > s.maxDepth!) issue = '最浅埋深不能超过最深埋深';
            else if (s.minDepth! > s.depth!) issue = '尚未达到最浅埋深，此方式暂无产量';
            box.querySelector<HTMLSelectElement>('[name=maxDepth]')!.setCustomValidity(s.minDepth! > s.maxDepth! ? issue : '');
        }
        if (t.method === 'herd') {
            box.querySelector('[data-limits]')!.textContent = (Object.keys(thresholds) as (keyof typeof thresholds)[])
                .map((k) => thresholds[k] + ' ≥ ' + s[k]).join(' · ');
            if (!issue && s.pen === false) issue = '缺少圈舍，暂时无法繁育';
        }
        box.querySelector('[data-sites]')!.textContent = sites;
        box.querySelector('.res-path-title strong')!.textContent = name ? t.label + ' · ' + name : t.label;
        box.querySelector('.res-path-title small')!.textContent = note.filter(Boolean).join(' · ');
        box.querySelector('.res-ratio')!.textContent = `出现 ${s.chance}%　开发 ${s.share}%`;
        box.querySelector('p.res-alert')!.textContent = issue;
    }
    function bindRoute(box: HTMLFieldSetElement, s: ResourceSource, draft?: PlanetSpecies) {
        box.dataset['sourceKey'] = R.sourceKey(s);
        const host = box.querySelector<HTMLElement>('.res-environment');
        if (host) bindEnvironment(host, s.environment);
        refreshRoute(box, draft);
    }
    function replaceRoute(box: HTMLFieldSetElement, s: ResourceSource, draft?: PlanetSpecies) {
        const open = box.querySelector('details')!.open;
        box.insertAdjacentHTML('beforebegin', routeHtml(s, open, draft));
        const next = box.previousElementSibling as HTMLFieldSetElement;
        box.remove();
        bindRoute(next, s, draft);
        next.dataset['sourceKey'] = box.dataset['sourceKey'];
        return next;
    }
    function readRoute(box: HTMLFieldSetElement): ResourceSource {
        const val = (k: string) => (box.elements.namedItem(k) as HTMLInputElement).value;
        const s: ResourceSource = { template: val('template'), chance: +val('chance'), share: +val('share') };
        const method = template(s).method;
        if (biological(method)) {
            s.species = box.dataset['species']!;
            const rows = readEnvironment(box);
            if (rows.length) s.environment = rows;
        }
        if (method === 'mine') {
            if (val('mineral') !== '*') s.mineral = val('mineral');
            if (val('rock') !== '*') s.rock = val('rock');
            s.depth = +val('depth');
            s.minDepth = +val('minDepth');
            s.maxDepth = +val('maxDepth');
        }
        if (method === 'herd') {
            for (const k of Object.keys(thresholds) as (keyof typeof thresholds)[]) s[k] = +val(k);
            const pen = box.querySelector<HTMLInputElement>('[name=pen]');
            if (pen) s.pen = pen.checked;
        }
        const habitats = [...box.querySelectorAll<HTMLInputElement>('[name=habitats]:checked')].map((h) => h.value);
        if (habitats.length) s.habitats = habitats;
        return s;
    }
    // Choose the most distant swatch from the whole library, including disabled items.
    function freshColor() {
        const items = list();
        let best: number[] = [],
            score = -1;
        for (let i = 0; i < 96; i++) {
            const candidate = G.Creation.hsl((i + items.length) * 137.508, i % 2 ? 0.48 : 0.6, [0.4, 0.51, 0.6][i % 3]);
            let closest = Infinity;
            for (const { color } of items) {
                const red = candidate[0] - color[0],
                    green = candidate[1] - color[1],
                    blue = candidate[2] - color[2];
                closest = Math.min(closest, 2 * red * red + 4 * green * green + 3 * blue * blue);
                if (closest <= score) break;
            }
            if (closest > score) {
                best = candidate;
                score = closest;
            }
        }
        return best;
    }
    type Weights = ResourceItem['needs'];
    function defaultNeeds(s: ResourceSource): Weights {
        const method = template(s).method;
        if (method === 'mine') return { tools: 50 };
        if (method === 'forest') return { housing: 50, fuel: 60, tools: 20 };
        if (method === 'water') return { water: 50 };
        return { food: 50 };
    }
    // 魔法亲合度借用六维图编辑，仅在图表中与用途并列。
    // 运输的物资需求由现有账目保留，路线运力不在物品面板中调节。
    const useOrder: ResourceNeed[] = ['food', 'clothing', 'housing', 'fuel', 'tools', 'military', 'water', 'health', 'luxury'];
    type Axis = ResourceNeed | 'magicAffinity';
    type ChartValues = Weights & Pick<ResourceItem, 'magicAffinity'>;
    const axisOrder: Axis[] = [...useOrder, 'magicAffinity'];
    const useName = (id: Axis) => id === 'magicAffinity' ? '魔法亲合度' : label(R.needs, id);
    const axisLabel = (id: Axis) => useName(id) + (id === 'magicAffinity' ? '' : '权重');
    const directions = Array.from({ length: 6 }, (_, i) => {
        const angle = i * Math.PI / 3;
        return { x: Math.sin(angle), y: -Math.cos(angle) };
    });
    function axisPoint(i: number, radius: number) {
        const { x, y } = directions[i];
        return [155 + radius * x, 130 + radius * y];
    }
    function useChart(axes: Axis[], needs: ChartValues, edit: boolean) {
        const polygon = (value: (id: Axis) => number) =>
            axes.map((id, i) => axisPoint(i, 16 + .76 * value(id)).join(',')).join(' ');
        const guides = [0, 25, 50, 75, 100].map((v) => `<polygon points="${polygon(() => v)}"/>`).join('');
        const spokes = axes.map((id, i) => {
            const [x, y] = axisPoint(i, 92);
            const [tx, ty] = axisPoint(i, 113);
            return `<line x1="155" y1="130" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty}">${esc(useName(id))}</text>`;
        }).join('');
        const handles = axes.map((id, i) => {
            const v = needs[id] ?? 0;
            const attr = edit ? `role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-label="${esc(axisLabel(id))}"` : '';
            return `<g data-axis="${id}" transform="translate(${axisPoint(i, 16 + .76*v).join(' ')})" ${attr}>
                <circle class="ru-hit" r="10"/><circle class="ru-dot" r="4.5"/></g>`;
        }).join('');
        return `<svg class="ru-radar" viewBox="0 0 310 260" role="${edit ? 'group' : 'img'}" aria-label="资源用途六维图">
            <g class="ru-grid">${guides}${spokes}</g>
            <polygon class="ru-shape" points="${polygon((id) => needs[id] ?? 0)}"/>${handles}</svg>`;
    }
    function useRow(id: Axis, needs: ChartValues, emergency?: Weights) {
        const name = esc(useName(id)), weight = needs[id] ?? 0;
        const field = id === 'magicAffinity' ? id : 'weight-' + id;
        const row = `<div class="ru-row" data-need="${id}">
            <label><span>${name}</span>
                <input type="number" name="${field}" aria-label="${esc(axisLabel(id))}" min="0" max="100" step="1" inputmode="numeric" value="${weight}"></label>`;
        if (id === 'magicAffinity') return row + '<span class="ru-attr">估值</span></div>';
        const limit = emergency?.[id];
        return `${row}
            <button type="button" data-rescue aria-label="${name}仅应急" aria-pressed="${!!limit}" ${weight ? '' : 'disabled'}>${limit ? '应急' : '常规'}</button>
            <label class="ru-limit" ${limit ? '' : 'hidden'}><input type="number" name="emergency-${id}" aria-label="${name}应急上限（%）" min="1" max="100" required inputmode="numeric" value="${limit ?? ''}" ${limit ? '' : 'disabled'}>%</label>
        </div>`;
    }
    function needPanel({ needs, emergency, magicAffinity = 0 }: ResourceItem, edit = false) {
        const chart: ChartValues = { ...needs, magicAffinity };
        const active = axisOrder.filter((id) => chart[id]);
        const shown = [...active, ...useOrder.filter((id) => !needs[id])].slice(0, Math.max(6, active.length));
        const axes: Axis[] = useOrder.filter((id) => shown.includes(id));
        if (magicAffinity) axes.splice(5, 0, 'magicAffinity');
        const summary = active.map((id) => {
            const mode = id === 'magicAffinity' ? '估值' : emergency?.[id] ? '应急 ≤ ' + emergency[id] + '%' : '常规';
            return `<div class="ru-stat" data-need="${id}"><span>${esc(useName(id))}</span><b>${chart[id]}</b><small>${mode}</small></div>`;
        }).join('');
        return `<section class="res-needs" aria-label="资源用途">
            <div class="ru-head"><strong>资源用途</strong><span>权重 0 – 100</span></div>
            ${edit ? '<p>拖动圆点或输入权重。数值越高越优先，0 停用。各用途共用一份库存。</p>' : ''}
            <div class="ru-body">
                <div class="ru-plot">${useChart(axes.slice(0, 6), chart, edit)}</div>
                <div class="ru-values">${edit ? axes.map((id) => useRow(id, chart, emergency)).join('') : summary}</div>
            </div>
            ${edit ? `<div class="ru-add"></div>
                <p class="ru-help">点「常规」可改为仅在短缺时使用，并设置最多能动用的库存比例。</p>
                <p class="res-alert" aria-live="polite" hidden></p>` : ''}
            ${edit || magicAffinity ? `<p class="ru-magic" ${magicAffinity ? '' : 'hidden'}>魔法亲合度比奢侈品更稀有，仅在开启魔法的世界参与估值，不消耗库存。勾选「魔法造物」才会限制物品只在魔法世界生成。</p>` : ''}
            </section>`;
    }
    function readNeeds(values: FormData, item: ResourceItem) {
        const needs: Weights = {}, emergency: Weights = {};
        if (item.needs.transport) needs.transport = item.needs.transport;
        if (item.emergency?.transport) emergency.transport = item.emergency.transport;
        for (const id of useOrder) {
            const v = Number(values.get('weight-' + id));
            if (!v) continue;
            needs[id] = v;
            const limit = values.get('emergency-' + id);
            if (limit) emergency[id] = Number(limit);
        }
        return { needs, ...(Object.keys(emergency).length && { emergency }) };
    }
    function bindNeeds(form: HTMLFormElement) {
        const area = form.querySelector<HTMLElement>('.res-needs')!;
        const plot = area.querySelector<HTMLElement>('.ru-plot')!;
        const values = area.querySelector<HTMLElement>('.ru-values')!;
        const add = area.querySelector<HTMLElement>('.ru-add')!;
        const warning = area.querySelector<HTMLElement>('.res-alert')!;
        const rows = () => [...values.querySelectorAll<HTMLElement>('[data-need]')];
        const weight = (row: Element) => row.querySelector<HTMLInputElement>('input')!;
        const key = (row: HTMLElement) => row.dataset['need'] as Axis;
        const level = (row: Element) => Math.min(100, Math.max(0, weight(row).valueAsNumber || 0));
        function update() {
            const points: string[] = [];
            let regular = false;
            const inputs = rows();
            for (const [i, row] of inputs.entries()) {
                const v = level(row);
                const mode = row.querySelector<HTMLButtonElement>('[data-rescue]');
                if (mode) {
                    const limit = row.querySelector<HTMLInputElement>('[name^="emergency-"]')!;
                    mode.disabled = !v;
                    const emergency = !!v && mode.getAttribute('aria-pressed') === 'true';
                    limit.disabled = !emergency;
                    limit.parentElement!.hidden = !emergency;
                    regular ||= v > 0 && !emergency;
                }
                if (i >= 6) continue;
                const point = axisPoint(i, 16 + .76 * v).join(' ');
                points.push(point);
                const dot = plot.querySelector<SVGGElement>(`[data-axis="${key(row)}"]`)!;
                dot.setAttribute('transform', `translate(${point})`);
                dot.setAttribute('aria-valuenow', String(v));
            }
            plot.querySelector('.ru-shape')!.setAttribute('points', points.join(' '));
            warning.hidden = regular;
            warning.textContent = regular ? '' : '请至少保留一项权重大于 0 的常规用途。';
            weight(inputs[0]).setCustomValidity(warning.textContent);
        }
        function showAxes() {
            const inputs = rows();
            const ids = inputs.map(key);
            const remaining = axisOrder.filter((id) => !ids.includes(id));
            area.querySelector<HTMLElement>('.ru-magic')!.hidden = !ids.includes('magicAffinity');
            add.innerHTML = remaining.map((id) =>
                `<button type="button" data-use="${id}">＋ ${esc(useName(id))}</button>`
            ).join('') + (ids.length > 6 ? '<small>图中显示前六项，其余可直接输入数值。</small>' : '');
            plot.innerHTML = useChart(ids.slice(0, 6), {}, true);
            update();
        }
        showAxes();
        function change(row: HTMLElement, v: number) {
            const input = weight(row);
            input.value = String(Math.min(100, Math.max(0, Math.round(v))));
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        area.addEventListener('input', update);
        area.addEventListener('click', (e) => {
            if (!(e.target instanceof HTMLButtonElement)) return;
            const button = e.target;
            if (button.hasAttribute('data-rescue')) {
                const enabled = button.getAttribute('aria-pressed') !== 'true';
                button.setAttribute('aria-pressed', String(enabled));
                button.textContent = enabled ? '应急' : '常规';
                const input = button.parentElement!.querySelector<HTMLInputElement>('[name^="emergency-"]')!;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                if (enabled) input.focus();
            }
            const id = button.dataset['use'] as Axis | undefined;
            if (!id) return;
            const unused = rows().reverse().find((row) => !level(row));
            if (unused) unused.outerHTML = useRow(id, {});
            else values.insertAdjacentHTML('beforeend', useRow(id, {}));
            const entries = rows();
            const row = entries.find((r) => key(r) === id)!;
            if (id === 'magicAffinity' && entries.indexOf(row) >= 6) values.insertBefore(row, entries[5]);
            showAxes();
            weight(row).select();
        });
        let drag: { pointer: number; index: number } | undefined;
        function move(e: PointerEvent) {
            const svg = plot.querySelector('svg')!;
            const matrix = svg.getScreenCTM();
            if (!matrix) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
            const x = p.x - 155, y = p.y - 130;
            if (e.type === 'pointerdown') {
                const index = (Math.round(Math.atan2(x, -y) * 3 / Math.PI) + 6) % 6;
                drag = { pointer: e.pointerId, index };
                plot.setPointerCapture(e.pointerId);
            }
            if (drag?.pointer !== e.pointerId) return;
            const d = directions[drag.index];
            change(rows()[drag.index], (x * d.x + y * d.y - 16) / .76);
        }
        plot.onpointerdown = (e) => { if (e.isPrimary && e.button === 0) move(e); };
        plot.onpointermove = (e) => { if (drag?.pointer === e.pointerId) move(e); };
        plot.onlostpointercapture = () => { drag = undefined; };
        plot.onkeydown = (e) => {
            if (!(e.target instanceof SVGElement)) return;
            const id = e.target.dataset['axis'];
            const row = rows().find((r) => key(r) === id);
            if (!row) return;
            const step = e.shiftKey ? 10 : 1;
            const actions: Record<string, number> = {
                ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, Home: -100, End: 100
            };
            if (!Object.hasOwn(actions, e.key)) return;
            e.preventDefault();
            change(row, level(row) + actions[e.key]);
        };
    }
    type Production = Pick<ResourceItem, 'yieldRate' | 'rarity'>;
    const productionFields = [
        { key: 'yieldRate', label: '出产率', max: 500 },
        { key: 'rarity', label: '稀有度', max: 100 }
    ] as const;
    function productionNote({ yieldRate, rarity }: Production) {
        if (!yieldRate || rarity === 100) return '当前设置下，所有地区的产量均为 0。';
        return `计入时代修正前，产量为原来的 ${(yieldRate / 100).toFixed(2)} 倍${rarity ? '，按稀有度约保留 ' + (100 - rarity) + '% 的候选产地' : '，稀有度不额外排除产地'}。`;
    }
    function eraKind(sources: readonly ResourceSource[]) {
        return template(sources[0]).method === 'mine' ? '开采率' : '出产率';
    }
    function eraSummary(rates: number[]) {
        if (rates.every((v) => v === rates[0])) return '全部 ' + rates[0] + '%';
        const changed = rates.filter((v) => v !== 100);
        if (changed.length === 1) return R.eras[rates.indexOf(changed[0])].name + ' ' + changed[0] + '%';
        return Math.min(...rates) + '%～' + Math.max(...rates) + '%';
    }
    function eraPanel(item: ResourceItem, editing: boolean) {
        const rates = R.eras.map(({ stage }) => item.eraRates?.[stage] ?? 100);
        const rows = R.eras.map(({ name, stage }, i) => {
            const v = rates[i];
            const field = editing
                ? `<input name="era-${stage}" type="number" min="0" max="500" step="1" inputmode="numeric" value="${v}" required>`
                : `<b>${v}</b>`;
            const tag = editing ? 'label' : 'div';
            return `<${tag} class="res-era-row" ${v !== 100 ? 'data-adjusted' : ''}><span>${esc(name)}</span>${field}%</${tag}>`;
        }).join('');
        return `<details class="res-extra res-era">
            <summary><strong>时代修正</strong><small><span data-era-kind>${eraKind(item.sources)}</span> · <span data-era-note>${esc(eraSummary(rates))}</span></small></summary>
            <div class="res-era-hint"><p>按世界年份切换，古典以前沿用第一档。0% 停产，100% 不变，150% 增产一半。</p>
                ${editing ? '<button type="button" class="ld-key" data-era-reset>全部设为 100%</button>' : ''}</div>
            <div class="res-era-grid">${rows}</div>
        </details>`;
    }
    function bindEra(form: HTMLFormElement) {
        const panel = form.querySelector('.res-era')!;
        const inputs = [...panel.querySelectorAll('input')];
        panel.addEventListener('input', () => {
            const rates = inputs.map((field) => {
                field.closest('.res-era-row')!.toggleAttribute('data-adjusted', field.valueAsNumber !== 100);
                return field.valueAsNumber;
            });
            panel.querySelector('[data-era-note]')!.textContent = inputs.some((field) => !field.validity.valid)
                ? '请输入 0～500 的整数' : eraSummary(rates);
        });
        panel.querySelector<HTMLButtonElement>('[data-era-reset]')!.onclick = () => {
            for (const field of inputs) field.value = '100';
            inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        };
    }
    function stockInfo(sources: ResourceSource[], unit: string, density?: number, rate?: number) {
        const defaults = R.stockDefaults(sources);
        const methods = new Set(sources.map((s) => template(s).method));
        const labels: string[] = [], notes: string[] = [];
        const densityUnit = methods.has('hunt') ? '份猎获' : unit;
        if (methods.has('mine')) {
            labels.push('矿床扣减');
            notes.push('矿产储量由当地矿床决定。所有采自同一矿床的资源共享储量，按实际开采量扣减，不会自然恢复。');
        }
        if (methods.has('crop') || methods.has('water')) {
            labels.push('按年产出');
            notes.push('耕作和水文来源按当年条件计算产量，不消耗多年储量。');
        }
        if (defaults) {
            const recovery = rate === 0 ? '不恢复' : rate === undefined && defaults.localForest
                ? '随林地恢复' : `每年恢复 ${rate ?? defaults.regenRate}%`;
            labels.push(`${density ?? defaults.stockDensity} ${densityUnit}/km²`, recovery);
            if (methods.has('forest'))
                notes.push('同一地区的采伐品按所需林地面积分摊储量和年采伐量。复制木材不会增加林地。');
            if (methods.has('hunt'))
                notes.push('同一批猎物只扣一次。肉和毛皮同时产出，地图分别折算可得量。两者不能相加当作猎物数。');
            if (!methods.has('hunt') && !methods.has('forest'))
                notes.push('适生度 100 时，满储量等于产地面积乘以储量密度。');
            notes.push('每年按满储量的一定比例恢复，最多补至满储量。');
            if (methods.has('hunt')) notes.push('同种猎物的密度或恢复率设置不一致时，取手动设置中的较低值。');
            else if (methods.has('forest')) notes.push('同一林地有多项手动恢复率时，取较低值。');
        }
        return { defaults, densityUnit, summary: labels.join(' · '), note: notes.join('') };
    }
    function stockPanel(item: ResourceItem, editing: boolean) {
        const info = stockInfo(item.sources, item.unit, item.stockDensity, item.regenRate);
        return `<details class="res-extra res-stock">
            <summary><strong>储量与恢复</strong><small>${esc(info.summary)}</small></summary>
            <div class="res-era-hint"><p>${esc(info.note)}</p></div>
            ${editing ? `<div data-stock-fields>
                <div class="res-fields">
                    <label><span>储量密度（<span data-stock-unit></span>/km²）</span><input type="number" name="stockDensity" min="0" step="any" inputmode="decimal" value="${item.stockDensity ?? ''}"></label>
                    <label>年恢复率（%）<input type="number" name="regenRate" min="0" max="100" step="any" inputmode="decimal" value="${item.regenRate ?? ''}"></label>
                </div>
                <p>留空按来源自动设置。年恢复率填 0 表示采完后不再恢复。</p>
            </div>` : ''}
        </details>`;
    }
    function refreshStock(form: HTMLFormElement, sources: ResourceSource[]) {
        const panel = form.querySelector<HTMLElement>('.res-stock')!;
        const unit = form.querySelector<HTMLInputElement>('[name=unit]')!.value.trim() || '份';
        const density = panel.querySelector<HTMLInputElement>('[name=stockDensity]')!;
        const rate = panel.querySelector<HTMLInputElement>('[name=regenRate]')!;
        const info = stockInfo(sources, unit, density.value ? density.valueAsNumber : undefined, rate.value ? rate.valueAsNumber : undefined);
        const { defaults } = info;
        panel.querySelector<HTMLElement>('[data-stock-fields]')!.hidden = !defaults;
        density.disabled = rate.disabled = !defaults;
        if (defaults) {
            density.placeholder = '自动 · ' + defaults.stockDensity;
            rate.placeholder = defaults.localForest ? '自动 · 随当地林地' : '自动 · ' + defaults.regenRate;
            density.setCustomValidity(density.valueAsNumber <= 0 ? '储量密度必须大于 0，留空可使用默认值' : '');
            panel.querySelector('[data-stock-unit]')!.textContent = info.densityUnit;
        }
        panel.querySelector('summary small')!.textContent = density.validity.valid && rate.validity.valid
            ? info.summary : '请检查密度或恢复率';
        panel.querySelector('p')!.textContent = info.note;
    }
    function productionPanel(item: ResourceItem, scope?: string) {
        const fields = productionFields.map(({ key, label, max }) => {
            const value = item[key];
            if (!scope) return `<div class="res-rate"><span>${label}</span><b>${value}%</b></div>`;
            const attrs = `min="0" max="${max}" step="1" value="${value}"`;
            const explanation = key === 'yieldRate' ? '调节每个产地的产量。100% 保持原产量。' : '从适宜地区中排除一部分。越高，产地越少。';
            return `<div class="res-rate">
                <label for="${scope}-${key}">${label}</label>
                <input type="range" ${attrs} data-rate="${key}" aria-label="${label}滑杆">
                <input type="number" ${attrs} id="${scope}-${key}" name="${key}" inputmode="numeric" required>
                <span>%</span><small>${explanation}</small></div>`;
        }).join('');
        return `<section class="res-production" aria-label="资源产出">${fields}
            <output aria-live="polite">${productionNote(item)}</output></section>${stockPanel(item, !!scope)}${eraPanel(item, !!scope)}`;
    }
    function bindProduction(form: HTMLFormElement) {
        const panel = form.querySelector('.res-production')!;
        const field = (key: keyof Production) => panel.querySelector<HTMLInputElement>(`[name="${key}"]`)!;
        panel.addEventListener('input', (event) => {
            const target = event.target;
            if (!(target instanceof HTMLInputElement)) return;
            if (target.validity.valid) {
                const other = target.type === 'range' ? 'number' : 'range';
                target.closest('.res-rate')!.querySelector<HTMLInputElement>(`input[type=${other}]`)!.value = target.value;
            }
            const invalid = productionFields.find(({ key }) => !field(key).validity.valid);
            panel.querySelector('output')!.textContent = invalid
                ? `${invalid.label}请输入 0～${invalid.max} 的整数。`
                : productionNote({ yieldRate: field('yieldRate').valueAsNumber, rarity: field('rarity').valueAsNumber });
        });
    }
    function newProduct(source: ResourceSource, label: string, id = 'resource-' + crypto.randomUUID(), color = freshColor()): ResourceItem {
        const terms = { annualYield: 25, yieldRate: 100, rarity: 0, needs: defaultNeeds(source) };
        return {
            id,
            label,
            unit: '份',
            magical: false,
            description: '',
            color,
            ...terms,
            ...R.eraDefaults(source),
            pricing: 'auto',
            anchorValue: R.estimate(terms),
            sources: [source]
        };
    }
    const plantSource = (s: ResourceSource) => s.species === '' && !generalHunt(s);
    function plantPanel(plant?: PlantProfile) {
        const temp = plant?.temperature;
        return `<details class="res-extra" data-plant hidden>
            <summary>植物生长与起源<small></small></summary>
            <div class="res-fields">
                <label>起源方式<select name="plantOrigin"><option value="multiple">多起源</option>
                    <option value="single" ${plant?.origin === 'single' ? 'selected' : ''}>单一起源</option></select></label>
                <label>最低年均温 °C<input type="number" step="any" min="-80" max="80" name="plantMin" placeholder="不限" value="${temp?.[0] ?? ''}"></label>
                <label>最高年均温 °C<input type="number" step="any" min="-80" max="80" name="plantMax" placeholder="不限" value="${temp?.[1] ?? ''}"></label>
            </div>
            <p>多起源可在各适生区出现。单一起源从一处逐年扩散，起源于新大陆时限于本土。进口不改变产地。</p>
            <div data-plant-env></div>
        </details>`;
    }
    function productHtml(item: ResourceItem, draft?: PlanetSpecies) {
        const color = item.color.map((c) => c.toString(16).padStart(2, '0')).join('');
        const namesake = hasSpecies(item) && !item.shared;
        const multi = item.sources.some((s) => s.species === '') || suppliers(item.sources).size > 1 ||
            (item.shared && productsFor(item.sources[0].species!).length > 1);
        const shareControl = !draft && hasSpecies(item)
            ? `<label class="res-check"><input type="checkbox" name="shared" ${item.shared ? 'checked' : ''} ${multi ? 'disabled' : ''}>多物种共用，资源独立命名</label>`
            : '';
        return `${shareControl}<div class="ru-identity">
            <label><span data-label-title>${namesake ? draft ? '物种名称' : '名称（同步物种）' : '资源名称'}</span><input name="label" maxlength="100" ${draft ? 'readonly' : 'required'} value="${esc(namesake && draft ? draft.label : item.label)}"></label>
            <label>单位<input name="unit" maxlength="12" required value="${esc(item.unit)}"></label>
            <label>色标<input type="color" name="color" value="#${color}"></label>
            <label class="res-check" title="仅在开启魔法的世界生成"><input type="checkbox" name="magical" ${item.magical ? 'checked' : ''}>魔法造物</label>
        </div>
        <label class="ru-desc">简介<textarea name="description" rows="1" maxlength="500" placeholder="选填，用于说明物品的来源或用途">${esc(item.description)}</textarea></label>
        ${productionPanel(item, draft ? 'res-' + item.id : 'res')}
        ${needPanel(item, true)}
        ${!draft && !hasSpecies(item) ? plantPanel(item.plant) : ''}
        ${routesHtml(item.sources, draft)}`;
    }
    function readProduct(form: HTMLFormElement, item: ResourceItem) {
        const { id, annualYield, pricing, anchorValue } = item;
        const values = new FormData(form);
        const value = (k: string) => String(values.get(k)).trim();
        const magicAffinity = Number(values.get('magicAffinity'));
        const sources = [...form.querySelectorAll('fieldset')].map(readRoute);
        const shared = (form.querySelector<HTMLInputElement>('[name=shared]')?.checked ?? item.shared) || sources.some(generalHunt);
        const plantPanel = form.querySelector<HTMLElement>('[data-plant-env]');
        let plant: PlantProfile | undefined;
        if (plantPanel && sources.some(plantSource)) {
            const env = readEnvironment(plantPanel);
            plant = {};
            if (value('plantOrigin') === 'single') plant.origin = 'single';
            if (value('plantMin') || value('plantMax'))
                plant.temperature = [Number(value('plantMin') || -80), Number(value('plantMax') || 80)];
            if (env.length) plant.environment = env;
            if (!Object.keys(plant).length) plant = undefined;
        }
        return R.validate({
            id,
            label: value('label'),
            ...(shared && { shared: true }),
            description: value('description'),
            unit: value('unit'),
            magical: values.has('magical'),
            ...(magicAffinity && { magicAffinity }),
            pricing,
            annualYield,
            anchorValue,
            yieldRate: Number(value('yieldRate')),
            rarity: Number(value('rarity')),
            ...(values.get('stockDensity') && { stockDensity: Number(value('stockDensity')) }),
            ...(values.get('regenRate') && { regenRate: Number(value('regenRate')) }),
            eraRates: Object.fromEntries(R.eras.map(({ stage }) => [stage, Number(value('era-' + stage))])),
            color: [1, 3, 5].map((i) => parseInt(value('color').slice(i, i + 2), 16)),
            ...readNeeds(values, item),
            ...(plant && { plant }),
            sources
        });
    }
    function matchingMethods(s: PlanetSpecies, item: ResourceItem) {
        return s.uses.filter((method) => item.sources.some((src) => template(src).method === method));
    }
    function defaultProducts(s: PlanetSpecies, items: ResourceItem[]) {
        if (!s.uses.includes('hunt')) return [];
        return items.filter((item) => item.shared && builtin(item) && item.sources.some(generalHunt));
    }
    // 以修改前后的产路键查找联产品。同一次采收共用产地和开发参数，成品的用途和出产率各自保留。
    function syncHarvest(form: HTMLFormElement, value: ResourceItem, catalog: ResourceItem[]) {
        if (!value.shared) return [value];
        const routes = new Map<string, ResourceSource>();
        const boxes = [...form.querySelectorAll('fieldset')];
        value.sources.forEach((source, i) => {
            routes.set(boxes[i].dataset['sourceKey']!, source);
            routes.set(R.sourceKey(source), source);
        });
        return updateHarvest(value, catalog, routes);
    }
    function updateHarvest(value: ResourceItem, catalog: ResourceItem[], routes: Map<string, ResourceSource>) {
        const changed = [value];
        for (const item of catalog) {
            if (!item.shared || item.id === value.id) continue;
            if (!item.sources.some((s) => routes.has(R.sourceKey(s)))) continue;
            const sources = item.sources.map((s) => routes.get(R.sourceKey(s)) ?? s);
            changed.push({ ...item, sources });
        }
        return changed;
    }
    function suggestedSources(s: PlanetSpecies, item?: ResourceItem) {
        const methods = item?.shared ? matchingMethods(s, item) : s.uses;
        return methods.flatMap((method) => {
            const matches = R.templates.filter(
                (t) => t.method === method && t.habitats.some((h) => s.habitats.includes(h))
            );
            if (matches.length) return matches.map((t) => R.source(t.id, s.id));
            return [speciesSource({ ...s, uses: [method] })];
        });
    }
    function speciesProduct(s: PlanetSpecies, catalog: Map<string, ResourceItem>) {
        const base = ('resource-' + s.id).slice(0, 100);
        let id = base;
        for (let n = 1; catalog.has(id); n++) id = base.slice(0, 99 - String(n).length) + '-' + n;
        const sources = suggestedSources(s);
        return { ...newProduct(sources[0], s.label, id, s.color), magical: s.magical, sources };
    }
    function editor(item?: ResourceItem, copy = false) {
        if (item && copy && hasSpecies(item)) {
            alert('请到物种库选择产出资源。');
            return;
        }
        const fresh = !item || copy;
        const product: ResourceItem = item
            ? copy
                ? {
                      ...item,
                      id: 'resource-' + crypto.randomUUID(),
                      color: freshColor(),
                      label: item.label.slice(0, 97).trimEnd() + ' 副本',
                      pricing: 'auto'
                  }
                : item
            : newProduct(R.source('vein'), '');
        const note = fresh ? '<p>选择耕作、采伐、采集或狩猎可直接设置产地。指定来源物种时，请在物种库选择产物。</p>'
            : product.shared ? '<p>同一次采收的产地和开发条件同步修改。每项产物的出产率、用途各自设置。</p>' : '';
        const form = panel(fresh ? '新建资源' : '编辑资源', note + productHtml(product), '保存', (f) => {
            const value = readProduct(f, product);
            const id = !value.shared && value.sources[0].species;
            if (hasSpecies(product) !== hasSpecies(value)) throw Error('请在物种库选择产出资源');
            if (id && value.label !== product.label) {
                put([value], fresh, () => G.SpeciesLib.rename(id, value.label));
                G.LibDesk.refresh('resource', value.id);
            } else put(syncHarvest(f, value, list()), fresh);
            close();
        });
        bindProduct(form, product);
        if (!item) {
            // 新建时按生产方式推荐用途，手调过的权重和应急条件始终保留。
            let customUses = false;
            form.addEventListener('input', (e) => {
                if (e.target instanceof Element && e.target.closest('.res-needs')) customUses = true;
            });
            form.addEventListener('click', (e) => {
                if (e.target instanceof Element && e.target.closest('.res-needs button')) customUses = true;
            }, true);
            form.addEventListener('change', (e) => {
                if (customUses || !(e.target instanceof HTMLSelectElement) || e.target.name !== 'method') return;
                const routes = form.querySelectorAll<HTMLFieldSetElement>('fieldset.res-route');
                if (routes.length !== 1) return;
                const needs = defaultNeeds(readRoute(routes[0]));
                form.querySelector('.res-needs')!.outerHTML = needPanel({ ...product, needs }, true);
                bindNeeds(form);
            });
        }
        const field = form.querySelector<HTMLInputElement>('[name=label]')!;
        const shared = form.querySelector<HTMLInputElement>('[name=shared]');
        if (shared) shared.onchange = () => {
            form.querySelector('[data-label-title]')!.textContent = shared.checked ? '资源名称' : '名称（同步物种）';
            if (!shared.checked) field.value = ownerFor(product.sources[0])?.label ?? product.label;
            field.select();
        };
        field.select();
    }
    function bindProduct(form: HTMLFormElement, item: ResourceItem, readSpecies?: () => PlanetSpecies) {
        bindProduction(form);
        bindEra(form);
        bindNeeds(form);
        const plant = form.querySelector<HTMLElement>('[data-plant]');
        if (plant) {
            bindEnvironment(plant.querySelector<HTMLElement>('[data-plant-env]')!, item.plant?.environment, true);
            const origin = plant.querySelector<HTMLSelectElement>('[name=plantOrigin]')!;
            const refresh = () => {
                plant.querySelector('summary small')!.textContent = origin.value === 'single' ? '单一起源' : '多起源';
            };
            origin.onchange = refresh;
            refresh();
        }
        bindRoutes(form, item.sources, readSpecies?.());
        // 让浏览器在报告输入错误之前打开相应的来源和条件。
        form.addEventListener('invalid', (event) => {
            if (!(event.target instanceof Element)) return;
            for (let panel = event.target.closest('details'); panel; panel = panel.parentElement?.closest('details') ?? null)
                panel.open = true;
        }, true);
        form.addEventListener('input', (event) => {
            const target = event.target;
            if (!(target instanceof HTMLElement) || target.matches('[name=method],[name=template]')) return;
            if (target.matches('[name=label]')) refreshRoutes(form, readSpecies?.());
            if (target.matches('[name=unit],[name=stockDensity],[name=regenRate]'))
                refreshStock(form, [...form.querySelectorAll('fieldset')].map(readRoute));
            const box = target.closest<HTMLFieldSetElement>('fieldset.res-route');
            if (!box) return;
            refreshRoute(box, readSpecies?.());
            if (target.matches('[name=habitats]')) refreshRoutes(form, readSpecies?.());
        });
        form.addEventListener('change', (event) => {
            const control = event.target;
            if (!(control instanceof HTMLSelectElement)) return;
            const box = control.closest<HTMLFieldSetElement>('fieldset.res-route');
            if (!box || !['method', 'template'].includes(control.name)) return;
            const draft = readSpecies?.();
            const t = control.name === 'method'
                ? R.templates.find((entry) => entry.method === control.value &&
                    (!!box.dataset['species'] || !biological(entry.method) || R.direct(entry.id)))!
                : R.templates.find((entry) => entry.id === control.value)!;
            const old = readRoute(box);
            const next = R.source(t.id, old.species);
            // 下拉框已切到新值，按当前表单原来的模板判断哪些数值由玩家自定。
            const previous = R.source(box.dataset['template']!, old.species);
            if (old.chance !== previous.chance) next.chance = old.chance;
            if (old.share !== previous.share) next.share = old.share;
            if (control.name === 'template') {
                if (old.environment) next.environment = old.environment;
                if (old.rock) next.rock = old.rock;
                if (old.mineral && R.mineralsFor(t.id).some((m) => m.id === old.mineral)) next.mineral = old.mineral;
            }
            const replacement = replaceRoute(box, next, draft);
            refreshRoutes(form, draft);
            replacement.querySelector<HTMLSelectElement>(`[name=${control.name}]`)!.focus({ preventScroll: true });
        });
        form.addEventListener('click', (event) => {
            const target = event.target;
            if (!(target instanceof Element) || !target.closest('[data-add],[data-remove]')) return;
            const routes = form.querySelector<HTMLElement>('.res-sources')!;
            if (target.closest('[data-remove]')) {
                const box = target.closest('fieldset')!;
                if (routes.children.length === 1) return;
                const neighbor = box.nextElementSibling ?? box.previousElementSibling;
                box.remove();
                refreshRoutes(form, readSpecies?.());
                neighbor?.querySelector('summary')?.focus();
                return;
            }
            const draft = readSpecies?.();
            const sources = [...routes.querySelectorAll('fieldset')].map(readRoute);
            const id = form.querySelector<HTMLSelectElement>('[data-supplier]')?.value ?? sources.find(s => s.species)?.species;
            const selected = id !== undefined ? sources.filter((s) => s.species === id) : sources;
            const used = selected.map((s) => s.template);
            const last = selected[selected.length - 1];
            const method = template(last).method;
            const owner = ownerFor(last, draft);
            const choice = R.templates.find((t) => t.method === method && !used.includes(t.id) &&
                (last.species !== '' || R.direct(t.id)));
            const next = owner?.uses.length
                ? speciesSource(owner, used)
                : R.source(choice?.id ?? last.template, last.species);
            routes.insertAdjacentHTML('beforeend', routeHtml(next, true, draft));
            const added = routes.lastElementChild as HTMLFieldSetElement;
            bindRoute(added, next, draft);
            refreshRoutes(form, draft);
            added.querySelector<HTMLSelectElement>('[name=method]')!.focus({ preventScroll: true });
            added.scrollIntoView({ block: 'nearest' });
        });
    }
    function speciesSource(s: PlanetSpecies, used: string[] = []): ResourceSource {
        const choices = R.templates.filter((t) => s.uses.includes(t.method));
        const fits = (t: ResourceTemplate) => !s.habitats.length || t.habitats.some((h) => s.habitats.includes(h));
        const t = choices.find((entry) => fits(entry) && !used.includes(entry.id)) ?? choices.find(fits) ?? choices[0];
        const source = R.source(t.id, s.id);
        if (!fits(t)) source.habitats = [...s.habitats];
        return source;
    }
    // 产物可多选，一次只显示一张表。每个草稿只含当前物种的来源，保存时再并回资源库。
    function bindSpeciesEditor(host: HTMLElement, readSpecies: () => PlanetSpecies) {
        const catalog = new Map(list().map((l) => [l.id, l]));
        const initial = readSpecies();
        const original = [...catalog.values()].filter((l) => suppliedBy(l, initial.id));
        const drafts = new Map<string, ResourceItem>();
        const manual = new Set<string>();
        for (const item of original) {
            drafts.set(item.id, { ...item, sources: item.sources.filter((src) => src.species === initial.id) });
            manual.add(item.id);
        }
        const selected = new Set(original.filter((item) => item.shared).map((item) => item.id));
        let separate = original.find((l) => !l.shared);
        let current: ResourceItem | undefined;
        let previousUses = initial.uses;
        let auto = !original.length;
        host.classList.add('res-species', 'se-section');
        host.innerHTML = `<div class="res-heading"><strong>产出资源</strong>
            <small data-product-note></small></div>
            <div class="se-row" data-products></div><div class="se-row" data-editing></div>
            <small data-sharing></small><form class="res-form"></form>`;
        const picker = host.querySelector<HTMLElement>('[data-products]')!;
        const tabs = host.querySelector<HTMLElement>('[data-editing]')!;
        let form = host.querySelector('form')!;
        const activeIds = () => selected.size ? [...selected] : [separate!.id];
        function capture() {
            if (!current) return;
            if (!form.reportValidity()) throw Error('请检查资源的计量单位、用途及数值范围');
            const value = readProduct(form, current);
            if (value.sources.some((src) => src.species !== initial.id)) throw Error('资源来源与当前物种不符');
            for (const item of syncHarvest(form, value, [...drafts.values()])) drafts.set(item.id, item);
        }
        function show(s: PlanetSpecies, id: string) {
            const item = drafts.get(id)!;
            current = item;
            const next = document.createElement('form');
            next.className = 'res-form';
            next.innerHTML = productHtml(item, s);
            next.onsubmit = (e) => e.preventDefault();
            next.addEventListener('input', (e) => {
                if (e.target instanceof Element && e.target.closest('.res-routes')) manual.add(id);
            });
            next.addEventListener('click', (e) => {
                if (e.target instanceof Element && e.target.closest('.res-routes button')) manual.add(id);
            });
            form.replaceWith(next);
            form = next;
            bindProduct(form, item, readSpecies);
            host.querySelector('[data-sharing]')!.textContent = item.shared
                ? '用途、出产率适用于所有来源。下方只列本物种的产地，同次采收条件对其他产物同步生效。'
                : '资源与物种同名，保存后同步到资源库。';
            host.querySelector('[data-product-note]')!.textContent = data().disabled.includes(id)
                ? '已在资源库停用' : selected.size ? '可多选，共用采收条件' : '独立产出';
            tabs.hidden = selected.size < 2;
            tabs.innerHTML = [...selected].map((key) => {
                const name = esc(drafts.get(key)!.label);
                return key === id ? `<strong>正在编辑 · ${name}</strong>`
                    : `<button type="button" class="ld-key" data-edit-product="${esc(key)}">编辑${name}</button>`;
            }).join('');
        }
        function refresh(focus?: string) {
            const s = readSpecies();
            if (s.intelligent || !s.resourceEnabled) return;
            host.hidden = !s.uses.length;
            if (!s.uses.length) return;
            const matches = [...catalog.values()].filter((item) => item.shared && matchingMethods(s, item).length);
            if (auto) {
                selected.clear();
                for (const item of defaultProducts(s, matches)) selected.add(item.id);
            }
            for (const key of selected) if (!matches.some((item) => item.id === key)) selected.delete(key);
            separate ??= speciesProduct(s, catalog);
            const choices = [{ id: '', label: '独立同名' }, ...matches];
            picker.hidden = !matches.length;
            picker.innerHTML = choices.map(({ id, label }) => {
                const checked = id ? selected.has(id) : !selected.size;
                return `<label><input type="checkbox" name="product" value="${esc(id)}" ${checked ? 'checked' : ''}>${esc(label)}</label>`;
            }).join('');
            const ids = activeIds();
            const active = focus && ids.includes(focus) ? focus : current && ids.includes(current.id) ? current.id : ids[0];
            // 允许先选生产方式再填名称。已手调的产地在改生境时保留。
            if (current) {
                const sources = [...form.querySelectorAll('fieldset')].map(readRoute);
                drafts.set(current.id, { ...drafts.get(current.id)!, sources });
            }
            for (const id of ids) {
                const base = drafts.get(id) ?? catalog.get(id) ?? separate;
                const linked = base.shared ? catalog.get(id) : undefined;
                const defaults = suggestedSources(s, linked);
                let sources = manual.has(id)
                    ? base.sources.filter((src) => s.uses.includes(template(src).method))
                        .concat(defaults.filter((src) => !previousUses.includes(template(src).method)))
                    : defaults;
                if (!sources.length) sources = defaults;
                if (!manual.has(id) && base.shared) {
                    const shared = [...drafts.values()].filter((l) => l.shared && manual.has(l.id)).flatMap((l) => l.sources);
                    sources = sources.map((src) => shared.find((x) => R.sourceKey(x) === R.sourceKey(src)) ?? src);
                }
                drafts.set(id, { ...base, label: base.shared ? base.label : s.label, sources });
            }
            const changed = previousUses.join() !== s.uses.join();
            previousUses = s.uses;
            if (current?.id !== active || focus) show(s, active);
            else {
                current = drafts.get(active)!;
                form.querySelector<HTMLInputElement>('[name=label]')!.value = current.label;
                if (!manual.has(active) || changed) resetRoutes(form, current.sources, s);
                else {
                    for (const box of form.querySelectorAll('fieldset')) refreshRoute(box, s);
                    refreshRoutes(form, s);
                }
            }
        }
        picker.onchange = (e) => {
            if (!(e.target instanceof HTMLInputElement)) return;
            const { value, checked } = e.target;
            try {
                if (current?.shared) capture();
                auto = false;
                if (!value) selected.clear();
                else if (checked) selected.add(value);
                else selected.delete(value);
                refresh(checked && value ? value : activeIds()[0]);
            } catch (err) {
                e.target.checked = !checked;
                alert(String(err));
            }
        };
        tabs.onclick = (e) => {
            if (!(e.target instanceof HTMLButtonElement)) return;
            try {
                capture();
                show(readSpecies(), e.target.dataset['editProduct']!);
            } catch (err) {
                alert(String(err));
            }
        };
        function save(commitSpecies: () => void) {
            const s = readSpecies();
            if (s.intelligent) {
                if (original.length) return replaceSupply(s.id, commitSpecies, []);
                return commitSpecies();
            }
            if (!s.resourceEnabled) return commitSpecies();
            if (!current || !s.uses.length) throw Error('请先选择资源的生产方式');
            if (!current.shared) form.querySelector<HTMLInputElement>('[name=label]')!.value = s.label;
            capture();
            replaceSupply(s.id, commitSpecies, activeIds().map((id) => drafts.get(id)!));
        }
        return { refresh, save };
    }

    function importFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const payload = JSON.parse(await file.text());
                if (payload.kind !== 'planet-resource-library' || payload.version !== version)
                    throw Error('请选择资源库导出的 JSON 文件');
                const items = R.validateAll(payload.libraries);
                if (!items.length) throw Error('文件中没有物品');
                const ids = new Set(list().map((l) => l.id));
                const n = items.filter((l) => ids.has(l.id)).length;
                if (n && !confirm(`将覆盖 ${n} 种同 ID 物品，并启用本次导入的 ${items.length} 种物品。继续吗？`))
                    return;
                put(items, true);
            } catch (e) {
                alert('导入失败 · ' + String(e));
            }
        };
        input.click();
    }
    function exportEnabled() {
        if (!enabledItems().length) {
            alert('请先启用至少一种物品');
            return;
        }
        const a = document.createElement('a');
        const blob = new Blob(
            [JSON.stringify({ kind: 'planet-resource-library', version, libraries: enabledItems() }, null, 2)],
            { type: 'application/json' }
        );
        a.href = URL.createObjectURL(blob);
        a.download = '资源库.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    const builtin = (l: ResourceItem) => builtins.some((b) => b.id === l.id);
    function drop(l: ResourceItem) {
        if (hasLiveSpecies(l) && !builtin(l)) {
            alert('可在资源库停用，或到物种库取消「可作为资源」。');
            return false;
        }
        if (!confirm((builtin(l) ? '恢复默认设置' : '删除资源') + '「' + l.label + '」？')) return false;
        const base = builtins.find((item) => item.id === l.id);
        const changes = new Map(data().items.map((item) => [item.id, item]));
        changes.delete(l.id);
        if (base?.shared) {
            // 恢复共用产物时沿用当前物种选择，并从全量目录同步同次采收的联产品条件（含尚未改过的内置联产品）。
            const sources = base.sources.filter((s) => !s.species || suppliedBy(l, s.species))
                .concat(l.sources.filter((s) => s.species && !suppliedBy(base, s.species)));
            const routes = new Map(sources.map((s) => [R.sourceKey(s), s]));
            const fullCatalog = [...catalogOf([...changes.values()]).values()];
            for (const item of updateHarvest({ ...base, sources }, fullCatalog, routes)) {
                const origBuiltin = builtins.find((b) => b.id === item.id);
                if (!origBuiltin || JSON.stringify(item) !== JSON.stringify(origBuiltin))
                    changes.set(item.id, item);
                else
                    changes.delete(item.id);
            }
        }
        commit([...changes.values()], data().disabled.filter((id) => !!base || id !== l.id));
        return true;
    }
    const desk = {
        kind: 'resource',
        title: '资源库',
        unit: '种',
        note: '作物和林木在此设置。木材来自当地林木，狩猎可同时产肉和毛皮。要指定来源动物，请到物种库选择产物。更改用于新世界。',
        load: async () => {
            data();
        },
        list,
        enabled: () => enabledItems().map((x) => x.id),
        setEnabled(id: string, on: boolean) {
            return this.setMany([id], on);
        },
        ensureEnabled,
        setMany(ids: string[], on: boolean) {
            const off = new Set(data().disabled);
            for (const id of ids) {
                if (on) off.delete(id);
                else off.add(id);
            }
            commit(data().items, [...off]);
            return '';
        },
        filters: () => [
            ['magical', '魔法造物'],
            ...R.methods.map((m) => [m.id, m.label]),
            ...useOrder.map((id) => ['need:' + id, '用 · ' + useName(id)])
        ],
        matches: (l: ResourceItem, k: string) => {
            if (k === 'magical') return l.magical;
            if (k.startsWith('need:')) return Object.hasOwn(l.needs, k.slice(5));
            return l.sources.some((s) => template(s).method === k);
        },
        row: (l: ResourceItem) => ({
            color: l.color,
            tag: l.magical ? '魔法造物' : label(R.methods, template(l.sources[0]).method),
            origin: builtin(l) ? '内置' : '自建',
            size: l.sources.length + ' 途径',
            sample: l.sources.map((s) => template(s).label).join(' · ')
        }),
        meta: (l: ResourceItem) =>
            (l.magical ? '魔法造物 · ' : '') + '计量单位 · ' + l.unit + '　' + l.sources.length + ' 条产出途径',
        detail: (l: ResourceItem) => `<p>${esc(l.description)}</p>
            <div class="res-follow" ${hasSpecies(l) ? 'data-biological' : ''}><button type="button" class="ld-key" data-resource-focus="${esc(l.id)}" aria-pressed="${focusId === l.id}">${focusId === l.id ? '取消关注' : '关注此资源'}</button>
            <small>在综合地图、地质和农业潜力的地区提示里优先显示，数值为 0～100 的相对指数。</small></div>${productionPanel(l)}${needPanel(l)}${sourceSummary(l)}`,
        edit: (l: ResourceItem) => editor(l),
        create: () => editor(),
        copy: (l: ResourceItem) => editor(l, true),
        canReset: (l: ResourceItem) => builtin(l) && data().items.some((x) => x.id === l.id),
        reset: drop,
        canDelete: (l: ResourceItem) => !builtin(l) && !hasLiveSpecies(l),
        remove: drop,
        importFile,
        exportEnabled
    };
    Object.assign(G, {
        ResourceLib: {
            desk,
            focus: () => focusId,
            show: () => G.LibDesk.open('resource'),
            productsFor,
            resetFor,
            removeFor: (id: string, commitSpecies: () => void) => replaceSupply(id, commitSpecies),
            bindSpeciesEditor,
            bindEnvironment,
            selectedCount: () => enabledItems().length,
            snapshot: () => {
                ensureEnabled();
                return { libraries: structuredClone(enabledItems()) };
            }
        }
    });
})(globalThis);
