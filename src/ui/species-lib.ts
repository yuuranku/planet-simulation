(function (root: typeof globalThis) {
    'use strict';
    type Species = PlanetSpecies;
    type Culture = PlanetSpeciesCulture;
    type Choice = { id: string; label: string; cat?: string; builtin?: boolean };
    type Catalog = { load(): Promise<unknown>; list(): Choice[]; enabled(): string[] };
    type Saved = { changes: Species[]; enabled: string[] };
    const G = root as typeof globalThis & {
        HumanRules: {
            SPECIES: Species[];
            SPACES: Record<string, string>;
            HABITATS: Record<string, string>;
            SPECIES_USES: Record<string, string>;
            LIFE_DEFAULTS: Species['life'];
            DEFAULT_MAGIC_AFFINITY: number;
            needFactor(s: Pick<Species, 'foodNeed' | 'traits'>, need: ResourceNeed): number;
            canSetOrigin(intelligent: boolean, kingdom: string): boolean;
            validateLibrary(value: unknown, kind: 'species'): Species;
            species(cfg: { speciesLibraries: Species[] }): Species[];
            exclusiveCultures(defs: readonly Species[]): Map<string, string>;
        };
        TraitEditor: {
            editor(scope: 'species', traits: Species['traits']): string;
            view(scope: 'species', traits: Species['traits']): string;
            read(root: HTMLElement): Species['traits'];
            fitForm(root: HTMLElement): void;
        };
        Home: { desk: Catalog & { filters(): string[][] } };
        RelLib: { desk: Catalog };
        ResourceLib: {
            bindEnvironment(
                host: HTMLElement,
                rows?: readonly ResourcePreference[],
                natural?: boolean
            ): () => ResourcePreference[];
            productsFor(id: string): ResourceItem[];
            resetFor(id: string, commitSpecies: () => void): void;
            removeFor(id: string, commitSpecies: () => void): void;
            bindSpeciesEditor(
                host: HTMLElement,
                readSpecies: () => Species
            ): { refresh(): void; save(commitSpecies: () => void): void };
        };
        LibDesk: { open(kind: 'species'): void; refresh(kind: 'species', id: string): void };
    };
    const rules = G.HumanRules;
    const usualAffinity = rules.DEFAULT_MAGIC_AFFINITY;
    const affinityNote = `开启魔法后，0 无法施法，${usualAffinity} 为通常水平，100 的法师培养名额翻倍。亲合度与「魔法造物」独立。`;
    // 这些是新建世界的库预设。保存过的条目保留用户选定的文化和各自的社会规则。
    const tendency = (
        id: string,
        label: string,
        weight = 100,
        mode: Culture['mode'] = 'settled',
        settlement = 100,
        founding = 100
    ): Culture => ({ id, label, weight, mode, settlement, founding, exclusive: false, faiths: [] });
    const presets: Record<string, Culture[]> = {
        human: [
            tendency('historical-chinese', '农耕文明', 25),
            tendency('realistic-01', '城镇联盟', 20),
            tendency('historical-latin', '海邦', 15),
            tendency('realistic-04', '草原诸部', 15, 'nomad', 60, 90),
            tendency('realistic-07', '河谷诸国', 15),
            tendency('historical-gaelic', '高地氏族', 10)
        ],
        elf: [
            tendency('fantasy-sylvan', '林庭', 65, 'settled', 95, 85),
            tendency('fantasy-astral', '星庭', 25, 'settled', 90, 90),
            tendency('fantasy-island-leagues', '旅团', 10, 'guest', 70, 0)
        ],
        orc: [
            tendency('fantasy-eastern-steppe', '战部', 65, 'nomad', 45, 85),
            tendency('fantasy-elder', '部族同盟', 35, 'settled', 85, 75)
        ],
        dwarf: [
            tendency('fantasy-mountain-citadels', '石堡', 75),
            tendency('fantasy-eastern-highlands', '山城', 25, 'settled', 95, 85)
        ],
        goblin: [
            tendency('fantasy-caravan-sultanates', '商团', 60, 'guest', 85, 0),
            tendency('fantasy-island-leagues', '港市', 40, 'settled', 90, 60)
        ],
        treant: [
            tendency('fantasy-sylvan', '森庭', 80, 'settled', 80, 45),
            tendency('fantasy-elder', '古林', 20, 'solitary', 0, 0)
        ],
        dragon: [
            tendency('fantasy-mountain-citadels', '守巢', 70, 'solitary', 0, 0),
            tendency('fantasy-caravan-sultanates', '旅居', 25, 'guest', 65, 0),
            tendency('fantasy-astral', '龙庭', 5, 'settled', 90, 80)
        ]
    };
    const defaults = rules.SPECIES.map((s) => (Object.hasOwn(presets, s.id) ? { ...s, cultures: presets[s.id] } : s));
    const schema = 'planet-species-libraries-v5';
    const kingdoms = { animal: '动物', fungus: '真菌', other: '其他' };
    const origins = { multiple: '多起源', single: '单一起源' };
    const originNotes = {
        multiple: '多个适生区都可以独立出现这个物种。',
        single: '世界种子和生境条件决定唯一的起源地。起源于旧大陆时，逐年向其他适生区扩散。起源于新大陆时，只在本土扩散。'
    };
    const modes = { settled: '定居', guest: '寄居', solitary: '独居', nomad: '游牧' };
    const lifeFields = {
        maturity: '成年年龄',
        oldAge: '衰老年龄',
        maximum: '寿命上限',
        infantMortality: '幼年年死亡风险',
        adultMortality: '成年年死亡风险',
        oldAgeMortality: '衰老额外年风险'
    };
    const el = (id: string) => document.getElementById(id)!;
    const input = (id: string) => el(id) as HTMLInputElement;
    const esc = (s: string) =>
        s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const error = (e: unknown) => (e instanceof Error ? e.message : String(e));
    const labels = (keys: readonly string[], names: Record<string, string>) => keys.map((k) => names[k]).join('、');
    const builtin = (s: Species) => rules.SPECIES.some((b) => b.id === s.id);

    // Bind references by stable species ID, including imported and temporarily disabled species.
    function validateArray(data: unknown): Species[] {
        if (!Array.isArray(data)) throw Error('物种清单格式无效');
        const seen = new Set<string>();
        return data.map((row) => {
            const s = rules.validateLibrary(row, 'species');
            if (seen.has(s.id)) throw Error('重复物种 ID ' + s.id);
            seen.add(s.id);
            return s;
        });
    }
    const defaultIds = (items: Species[]) =>
        items.filter((s) => s.id === 'human' || (!s.intelligent && builtin(s))).map((s) => s.id);
    function readStore(): Saved {
        const raw = localStorage.getItem(schema);
        if (raw === null) return { changes: [], enabled: defaultIds(rules.SPECIES) };
        const data = JSON.parse(raw);
        const changes = validateArray(data.changes);
        const known = new Set(list(changes).map((s) => s.id));
        if (
            !Array.isArray(data.enabled) ||
            new Set(data.enabled).size !== data.enabled.length ||
            data.enabled.some((id: unknown) => typeof id !== 'string' || !known.has(id))
        )
            throw Error('物种库启用状态损坏');
        return { changes, enabled: data.enabled };
    }
    let store: Saved;
    try {
        store = readStore();
    } catch (e) {
        console.warn('物种库本地数据已损坏，已回退默认配置：', error(e));
        store = { changes: [], enabled: defaultIds(rules.SPECIES) };
    }
    function rawList(changes = store.changes) {
        const all = new Map(defaults.map((s) => [s.id, s]));
        for (const s of changes) all.set(s.id, s);
        return [...all.values()];
    }
    function list(changes = store.changes) {
        // 保留原始推荐与自定义倾向，解除专属后自动恢复可用。生效的列表、详情和导出始终一致。
        const entries = rawList(changes);
        const owners = rules.exclusiveCultures(entries);
        if (!owners.size) return entries;
        return entries.map((s) => {
            const filtered = s.cultures.filter((c) => !owners.has(c.id) || owners.get(c.id) === s.id);
            if (filtered.length === s.cultures.length) return s;
            // 若过滤后剩余文化倾向权重全为 0，归一化正权重避免停用或切回时校验报错锁死。
            const cultures = filtered.length && !filtered.some((c) => Number(c.weight) > 0)
                ? filtered.map((c) => ({ ...c, weight: 1 }))
                : filtered;
            return { ...s, cultures };
        });
    }
    function selected({ changes, enabled }: Saved) {
        const ids = new Set(enabled);
        const libraries = list(changes).filter((s) => ids.has(s.id));
        if (ids.size !== libraries.length) throw Error('找不到所选物种');
        // The desk may be empty while choosing a new combination. Only generation requires intelligence.
        if (libraries.some((s) => s.intelligent)) rules.species({ speciesLibraries: libraries });
        return libraries;
    }
    function commit(next: Saved) {
        selected(next);
        localStorage.setItem(schema, JSON.stringify(next));
        store = next;
    }
    function storeEntries(items: Species[], importing = false) {
        const incoming = new Set(items.map((s) => s.id));
        const changes = store.changes.filter((s) => !incoming.has(s.id)).concat(items);
        const existing = new Set(list().map((s) => s.id));
        const enabled = [
            ...new Set([...store.enabled, ...items.filter((s) => importing || !existing.has(s.id)).map((s) => s.id)])
        ];
        commit({ changes, enabled });
    }
    function rename(id: string, label: string) {
        const species = store.changes.find((s) => s.id === id) ?? defaults.find((s) => s.id === id);
        if (!species) throw Error('未找到资源对应的物种');
        if (species.label !== label) storeEntries([rules.validateLibrary({ ...species, label }, 'species')]);
    }
    function finishEdit(id: string) {
        el('libModal').hidden = true;
        G.LibDesk.refresh('species', id);
    }
    function setMany(ids: string[], on: boolean) {
        try {
            const enabled = new Set(store.enabled);
            for (const id of ids) {
                if (on) enabled.add(id);
                else enabled.delete(id);
            }
            commit({ ...store, enabled: [...enabled] });
            return '';
        } catch (e) {
            return error(e);
        }
    }
    function ensureEnabled() {
        const items = list();
        const empty = !store.enabled.length;
        const enabled = new Set(empty ? defaultIds(items) : store.enabled);
        let restored = '';
        if (!items.some((s) => s.intelligent && enabled.has(s.id))) {
            const first = items.find((s) => s.id === 'human' && s.intelligent) ?? items.find((s) => s.intelligent);
            if (!first) throw Error('物种库中没有智慧物种，请先创建或恢复一种智慧物种');
            enabled.add(first.id);
            restored = first.label;
        }
        if (!empty && !restored) return '';
        commit({ ...store, enabled: [...enabled] });
        return '物种库 · ' + (empty ? '默认物种' : restored);
    }
    function snapshot(magic = true) {
        ensureEnabled();
        const libraries = structuredClone(selected(store));
        const availableSpecies = magic ? libraries : libraries.filter((s) => !s.magical);
        const founder = (s: Species) => s.intelligent && s.spaces.includes('surface');
        if (availableSpecies.length < libraries.length && !availableSpecies.some(founder)) {
            // 用户修改过的内置物种也受开关限制。只为本次世界选补，不改变物种库的勾选。
            const first = list().find((s) => !s.magical && founder(s));
            if (!first) throw Error('请启用一种可在地表生活的非魔法智慧物种，或开启世界魔法');
            const extra = structuredClone(first);
            libraries.unshift(extra);
            availableSpecies.unshift(extra);
        }
        const active = new Set(G.Home.desk.enabled());
        const reserved = rules.exclusiveCultures(list());
        for (const s of availableSpecies) {
            if (!s.cultures.length) continue;
            const available = s.cultures.filter(
                (c) => c.id === '*' || (active.has(c.id) && (!reserved.has(c.id) || reserved.get(c.id) === s.id))
            );
            // 预设跟随整个文化库的开关。手动限制不能在生成时悄悄放宽。
            if (builtin(s) && !edited(s)) s.cultures = available;
            else if (!available.some((c) => c.weight > 0))
                throw Error('「' + s.label + '」没有可用的文化。请启用对应文化或检查专属设置。');
        }
        const enabled = new Set(libraries.map((s) => s.id));
        const reservedCultures = [...reserved].filter(([, owner]) => !enabled.has(owner)).map(([id]) => id);
        return { libraries, ...(reservedCultures.length && { reservedCultures }) };
    }
    const edited = (s: Species) => builtin(s) && store.changes.some((x) => x.id === s.id);
    const origin = (s: Species) => (edited(s) ? '已修改' : builtin(s) ? '内置' : '自定义');
    function discard(s: Species) {
        const reset = builtin(s);
        const products = reset ? [] : G.ResourceLib.productsFor(s.id);
        const extra = !products.length ? '' : products.some((l) => l.sources.some((src) => src.species !== s.id))
            ? '并移除它的产出途径，保留其他来源' : '及其独立产物';
        if (!confirm((reset ? '恢复默认物种' : '删除自定义物种') + '「' + s.label + '」' + extra + '？已保存的世界不受影响。'))
            return false;
        try {
            const save = () => commit({
                changes: store.changes.filter((x) => x.id !== s.id),
                enabled: reset ? store.enabled : store.enabled.filter((id) => id !== s.id)
            });
            if (reset && !s.intelligent) G.ResourceLib.resetFor(s.id, save);
            else if (products.length) G.ResourceLib.removeFor(s.id, save);
            else save();
            return true;
        } catch (e) {
            alert(error(e));
            return false;
        }
    }

    function choices(catalog: Catalog): Choice[] {
        const enabled = new Set(catalog.enabled());
        return catalog.list().map(({ id, label }) => ({ id, label: enabled.has(id) ? label : label + '（未启用）' }));
    }
    const cultures = () => [{ id: '*', label: '按地理匹配' }, ...choices(G.Home.desk)];
    const faiths = () => [{ id: 'none', label: '无宗教' }, ...choices(G.RelLib.desk)];
    const nameOf = (items: Choice[], id: string) => items.find((c) => c.id === id)?.label ?? '缺失 · ' + id;
    function needsOf(s: Pick<Species, 'foodNeed' | 'traits'>) {
        return ResourceRules.needs.flatMap(({ id, label }) => {
            const factor = rules.needFactor(s, id);
            return factor === 1 ? [] : [{ label, value: Number((factor * 100).toFixed(2)) + '%' }];
        });
    }
    function demandSummary(s: Species) {
        const changes = needsOf(s);
        const values = changes.map(({ label, value }) => `<div><dt>${esc(label)}</dt><dd>${value}</dd></div>`);
        return `<div class="se-section"><b>人均资源需求</b>
            ${values.length ? `<dl class="sstats ld-stats">${values.join('')}</dl>` : ''}
            <small>${values.length ? '未列项目' : '全部项目'}按基准的 100% 计算。各地根据实际人口构成汇总需求。</small></div>`;
    }
    const randomCultureHint = '未指定文化时，从世界已启用的文化中随机抽取，排除其他物种的专属文化。';
    function detail(s: Species) {
        const products = G.ResourceLib.productsFor(s.id);
        const active = s.resourceEnabled && store.enabled.includes(s.id);
        let html = s.description ? `<p>${esc(s.description)}</p>` : '';
        html += `<div class="se-section"><b>生境</b><p>${labels(s.spaces, rules.SPACES)} · ${s.temperature.join('～')} °C</p>
            ${!s.intelligent && s.habitats.length ? '<p>' + labels(s.habitats, rules.HABITATS) + '</p>' : ''}</div>`;
        if (rules.canSetOrigin(s.intelligent, s.kingdom)) {
            const mode = s.origin ?? 'multiple';
            html += `<div class="se-section"><b>${origins[mode]}</b><p>${originNotes[mode]}</p></div>`;
        }
        if (s.environment?.length) {
            html +=
                '<div class="se-section"><b>自然分布条件</b>' +
                s.environment
                    .map((row) => {
                        const factor = ResourceRules.environment.find((x) => x.id === row.factor)!;
                        return `<p>${esc(factor.label)}　${row.min}～${row.max} ${esc(factor.unit)} · 偏好 ${row.idealMin}～${row.idealMax}</p>`;
                    })
                    .join('') +
                '</div>';
        }
        if (!s.intelligent) {
            html += `<div class="se-section"><b>可作为资源　${s.resourceEnabled ? '是' : '否'}</b>
                ${s.uses.length ? '<p>' + labels(s.uses, rules.SPECIES_USES) + '</p>' : ''}
                ${products.length ? '<p>产出资源　' + products.map((l) =>
                    `<button type="button" class="res-jump" data-output-resource="${esc(l.id)}">${esc(l.label)} ↗</button>`
                ).join('') + '</p>' : ''}
                ${products.length && !active ? '<small>此物种已停止产出，资源设置保留。</small>' : ''}</div>`;
        }
        if (!s.intelligent) return html;
        html += `<div class="se-section"><b>魔法亲合度　${s.magicAffinity ?? usualAffinity} / 100</b><p>${affinityNote}</p></div>`;
        html += demandSummary(s);
        html += '<div class="se-section"><b>文化与初始宗教</b>';
        if (!s.cultures.length) html += `<p>${randomCultureHint}初始宗教按世界设定生成。</p>`;
        const availableCultures = s.cultures.length ? cultures() : [];
        const religions = s.cultures.some((c) => c.faiths.length) ? faiths() : [];
        for (const c of s.cultures) {
            const first = c.faiths.map((f) => esc(nameOf(religions, f.id)) + ' × ' + f.weight).join('、');
            html += `<div class="se-rule"><b>${esc(nameOf(availableCultures, c.id))} · ${modes[c.mode]}</b>
                <p>${esc(c.label)}${c.exclusive ? ' · 专属' : ''} · 权重 ${c.weight}</p>
                <p>形成聚落 ${c.settlement}%　建国 ${c.founding}%</p>
                <small>初始宗教　${first || '按世界生成'}</small></div>`;
        }
        return (
            html +
            `</div><dl class="sstats ld-stats"><div><dt>成年</dt><dd>${s.life.maturity} 岁</dd></div>
            <div><dt>衰老</dt><dd>${s.life.oldAge} 岁</dd></div><div><dt>寿限</dt><dd>${s.life.maximum} 岁</dd></div>
            <div><dt>山地</dt><dd>×${s.mountainMobility}</dd></div><div><dt>基础食量</dt><dd>×${s.foodNeed}</dd></div></dl>` +
            G.TraitEditor.view('species', s.traits)
        );
    }
    const options = (items: Choice[], value: string) => {
        const current = items.some((c) => c.id === value)
            ? items
            : [...items, { id: value, label: nameOf(items, value) }];
        return current
            .map((c) => `<option value="${esc(c.id)}" ${c.id === value ? 'selected' : ''}>${esc(c.label)}</option>`)
            .join('');
    };
    const enums = (names: Record<string, string>, value: string) =>
        options(
            Object.entries(names).map(([id, label]) => ({ id, label })),
            value
        );
    function boxes(group: string, names: Record<string, string>, checked: string[]) {
        return `<div class="se-row">${Object.entries(names)
            .map(
                ([id, name]) =>
                    `<label class="se-check"><input type="checkbox" name="${group}" value="${id}" id="se-${group}-${id}" ${checked.includes(id) ? 'checked' : ''}>${name}</label>`
            )
            .join('')}</div>`;
    }
    function checked(group: string) {
        return Array.from(
            el('libModalBody').querySelectorAll<HTMLInputElement>(`input[name="${group}"]:checked`),
            (i) => i.value
        );
    }
    const num = (label: string, key: string, n: number) =>
        `<label>${label}<input type="number" name="${key}" value="${n}" min="0" max="100" step="any"></label>`;
    const addFaith = (f: PlanetSpeciesFaith) => `<div class="se-grid" data-se-faith>
        <label>初始宗教<select name="faith">${options(faiths(), f.id)}</select></label>
        ${num('权重', 'faith-weight', f.weight)}
        <button type="button" class="ld-key" data-se-remove>移除宗教</button></div>`;
    function addCulture(c: Culture, title: string) {
        return `<details class="se-rule" data-se-culture>
            <summary><b>${esc(title)}</b><span data-sc-summary></span></summary>
            <input type="hidden" name="culture" value="${esc(c.id)}">
            <div class="se-grid">
                <label>倾向名称<input name="name" value="${esc(c.label)}" maxlength="100"></label>
                ${num('出现权重', 'weight', c.weight)}
                <label>社会形态<select name="mode">${enums(modes, c.mode)}</select></label>
                ${num('形成聚落 %', 'settlement', c.settlement)}${num('建国 %', 'founding', c.founding)}
            </div>
            <label class="se-check"><input type="checkbox" name="exclusive" ${c.exclusive ? 'checked' : ''}>仅此物种可用该文化</label>
            <div data-se-faiths>${c.faiths.map(addFaith).join('')}</div>
            <div class="se-row"><button class="ld-key" type="button" data-se-add-faith>＋ 初始宗教</button>
                <button class="ld-key" type="button" data-se-remove>移除倾向</button></div>
            <small>独居不建聚落，寄居可加入他国。初始宗教不限制之后改宗。</small></details>`;
    }
    const field = (node: Element, name: string) => node.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    function updateCulture(node: Element) {
        const mode = field(node, 'mode').value as Culture['mode'];
        const previous = node.getAttribute('data-current-mode');
        if (previous && previous !== mode) {
            if (previous === 'solitary' && mode !== 'solitary') field(node, 'settlement').value = '100';
            if ((previous === 'solitary' || previous === 'guest') && (mode === 'settled' || mode === 'nomad'))
                field(node, 'founding').value = '100';
        }
        node.setAttribute('data-current-mode', mode);
        node.querySelector('[data-sc-summary]')!.textContent =
            modes[mode] +
            ' · 权重 ' +
            field(node, 'weight').value +
            (field(node, 'exclusive').checked ? ' · 专属' : '');
        const exclusive = field(node, 'exclusive');
        exclusive.disabled = field(node, 'culture').value === '*';
        if (exclusive.disabled) exclusive.checked = false;
        field(node, 'settlement').disabled = mode === 'solitary';
        field(node, 'founding').disabled = mode === 'guest' || mode === 'solitary';
        for (const key of ['settlement', 'founding']) if (field(node, key).disabled) field(node, key).value = '0';
    }
    function readCulture(node: Element): Culture {
        return {
            id: field(node, 'culture').value,
            label: field(node, 'name').value.trim(),
            mode: field(node, 'mode').value as Culture['mode'],
            weight: field(node, 'weight').valueAsNumber,
            settlement: field(node, 'settlement').valueAsNumber,
            founding: field(node, 'founding').valueAsNumber,
            exclusive: field(node, 'exclusive').checked,
            faiths: Array.from(node.querySelectorAll('[data-se-faith]'), (item) => ({
                id: field(item, 'faith').value,
                weight: field(item, 'faith-weight').valueAsNumber
            }))
        };
    }

    function culturePicker(s: Species, id: string) {
        const entries = list();
        const owners = rules.exclusiveCultures(entries);
        const reserved = new Map<string, string>();
        for (const [culture, owner] of owners)
            if (owner !== id) reserved.set(culture, entries.find((x) => x.id === owner)!.label);
        const allowed = (c: Culture) => !reserved.has(c.id);
        const home = G.Home.desk;
        const options = home.list();
        const enabled = new Set(home.enabled());
        const cats = home.filters();
        const names = new Map(cats.map(([k, v]) => [k, v]));
        const chosen = new Set(s.cultures.filter(allowed).map((c) => c.id));
        const suggested = Object.hasOwn(presets, s.id) ? presets[s.id].filter(allowed) : [];
        const root = el('se-social');
        root.innerHTML = `<div class="sc-title"><b>文化与社会形态</b><small id="sc-count" aria-live="polite"></small></div>
        <div class="sc-filters"><input id="sc-search" type="search" placeholder="搜索文化库" aria-label="搜索文化库">
            <select id="sc-group" aria-label="筛选文化"><option value="">全部文化</option><option value="enabled">已启用</option>
            <option value="chosen">已选择</option><option value="custom">自定义</option>
            ${cats.map(([id, title]) => `<option value="${esc(id)}">${esc(title)}</option>`).join('')}</select>
        </div>
        <div class="sc-actions"><button type="button" class="ld-key" data-sc-action="all">全选当前</button>
        <button type="button" class="ld-key" data-sc-action="clear">取消当前</button>
        <button type="button" class="ld-key" data-sc-action="none">清空</button>
        ${suggested.length ? '<button type="button" class="ld-key" data-sc-action="preset">恢复推荐</button>' : ''}</div>
        <div class="sc-options" role="group" aria-label="选择已有文化">
        ${options
            .map(
                (o) => `<label class="se-check sc-option" title="${esc(o.label)}">
          <input type="checkbox" name="sc-choice" value="${esc(o.id)}" ${reserved.has(o.id) ? 'disabled' : chosen.has(o.id) ? 'checked' : ''}>
          <span>${esc(o.label)}<small>${reserved.has(o.id)
              ? esc(reserved.get(o.id)!) + '专属'
              : esc(names.get(o.cat ?? '') ?? '') + (o.builtin ? '' : ' · 自定义') + (enabled.has(o.id) ? '' : ' · 未启用')}</small></span></label>`
            )
            .join('')}
          <small id="sc-empty" hidden>没有匹配的文化</small>
        </div>
        <small id="sc-hint"></small>
        <div id="se-cultures"></div>`;
        const area = el('se-cultures');
        const checks = Array.from(root.querySelectorAll<HTMLInputElement>('[name=sc-choice]'));
        const labels = new Map(options.map((o) => [o.id, o.label]));
        const rows = () => Array.from(area.querySelectorAll<HTMLElement>('[data-se-culture]'));
        const filter = () => {
            const group = input('sc-group').value,
                q = input('sc-search').value.trim().toLowerCase();
            let found = 0;
            checks.forEach((box, i) => {
                const o = options[i];
                const match =
                    !group ||
                    (group === 'chosen'
                        ? box.checked
                        : group === 'enabled'
                          ? enabled.has(o.id)
                          : group === 'custom'
                            ? !o.builtin
                            : o.cat === group);
                const show =
                    match && (o.label + ' ' + o.id + ' ' + (names.get(o.cat ?? '') ?? '')).toLowerCase().includes(q);
                box.closest('label')!.hidden = !show;
                if (show) found++;
            });
            el('sc-empty').hidden = found > 0;
        };
        const summarize = () => {
            const selected = rows().map(readCulture);
            const ids = new Set(selected.map((c) => c.id));
            for (const box of checks) box.checked = ids.has(box.value);
            const active = selected.filter((c) => c.weight > 0 && (c.id === '*' || enabled.has(c.id)));
            el('sc-count').textContent = ids.size
                ? `已选 ${ids.size} · 可用 ${active.length}${selected.length === ids.size ? '' : ' 条倾向'}`
                : '未指定 · 随机抽取';
            el('sc-hint').textContent = !ids.size
                ? randomCultureHint
                : !active.length
                  ? '当前没有可用倾向，请启用相应文化并设置正权重。'
                  : (selected.some((c) => c.id !== '*' && !enabled.has(c.id)) ? '未启用的文化不参与抽取。' : '') +
                    '按权重抽取文化。展开可调整聚落、建国概率和初始宗教。';
            filter();
        };
        const add = (rule: Culture) => {
            const name = rule.id === '*' ? '按地理匹配' : (labels.get(rule.id) ?? '缺失 · ' + rule.id);
            area.insertAdjacentHTML('beforeend', addCulture(rule, name));
            updateCulture(area.lastElementChild!);
        };
        const apply = (boxes: HTMLInputElement[], on: boolean) => {
            const current = rows();
            const ids = new Set(boxes.filter((b) => !b.disabled).map((b) => b.value));
            if (on) {
                const present = new Set(current.map((r) => field(r, 'culture').value));
                const taken = new Set(current.map((r) => field(r, 'name').value.trim()));
                for (const o of options) {
                    if (!ids.has(o.id) || present.has(o.id)) continue;
                    const title =
                        o.label
                            .replace(/（[^）]*）$/, '')
                            .replace(/古地名|地名/g, '')
                            .trim() || o.label;
                    const preset = suggested.find((c) => c.id === o.id);
                    const rule = preset
                        ? { ...preset }
                        : tendency(
                              o.id,
                              title.slice(0, 40),
                              100,
                              o.cat === 'pastoral' ? 'nomad' : 'settled',
                              o.cat === 'pastoral' ? 60 : 100
                          );
                    const base = rule.label;
                    for (let n = 2; taken.has(rule.label); n++) rule.label = base + ' ' + n;
                    taken.add(rule.label);
                    add(rule);
                }
            } else {
                for (const row of current) if (ids.has(field(row, 'culture').value)) row.remove();
            }
            summarize();
        };
        input('sc-search').addEventListener('input', filter);
        el('sc-group').addEventListener('change', filter);
        root.addEventListener('change', (event) => {
            const node = event.target;
            if (node instanceof HTMLInputElement && node.name === 'sc-choice') apply([node], node.checked);
            else if (node instanceof Element && node.closest('[data-se-culture]')) {
                updateCulture(node.closest('[data-se-culture]')!);
                summarize();
            }
        });
        root.addEventListener('click', (event) => {
            if (!(event.target instanceof Element)) return;
            const btn = event.target.closest('button');
            if (!btn) return;
            const action = btn.dataset['scAction'];
            if (action === 'all' || action === 'clear')
                apply(
                    checks.filter((b) => !b.closest('label')!.hidden),
                    action === 'all'
                );
            else if (action === 'none' || action === 'preset') {
                area.replaceChildren();
                if (action === 'preset') suggested.forEach(add);
                input('sc-search').value = input('sc-group').value = '';
                summarize();
            } else if (btn.matches('[data-se-remove]')) {
                btn.closest('[data-se-faith],[data-se-culture]')?.remove();
                summarize();
            } else if (btn.matches('[data-se-add-faith]')) {
                const panel = btn.closest('[data-se-culture]')!.querySelector('[data-se-faiths]')!;
                const used = new Set(
                    Array.from(panel.querySelectorAll<HTMLSelectElement>('[name=faith]'), (sel) => sel.value)
                );
                const next = faiths().find((f) => !used.has(f.id));
                if (!next) return;
                panel.insertAdjacentHTML('beforeend', addFaith({ id: next.id, weight: 100 }));
                field(panel.lastElementChild!, 'faith').focus();
            }
        });
        s.cultures.filter(allowed).forEach(add);
        summarize();
    }

    function edit(s: Species, fresh = false) {
        const box = el('libModalBody');
        const color = '#' + s.color.map((x) => x.toString(16).padStart(2, '0')).join('');
        const ages = Object.entries(lifeFields)
            .map(
                ([key, label]) =>
                    `<label>${label}<input type="number" step="any" id="se-life-${key}" value="${s.life[key as keyof Species['life']]}"></label>`
            )
            .join('');
        box.innerHTML = `<header class="lm-head"><h3>${fresh ? '新建物种' : '编辑 · ' + esc(s.label)}</h3><button class="x" data-lm-close aria-label="关闭">×</button></header>
            <div class="lm-body"><div class="lform">
            <div class="se-section"><div class="se-grid">
                <label>名称<input id="se-label" maxlength="100" value="${esc(s.label)}"></label>
                <div class="se-paint">
                    <label for="se-color">地图颜色</label>
                    <div class="se-swatch">
                        <input type="color" id="se-color" value="${color}" title="选择地图颜色">
                        <input id="se-hex" aria-label="地图色号" value="${color.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off">
                    </div>
                </div>
                <label>智慧程度<select id="se-intelligent">${enums({ yes: '智慧', no: '非智慧' }, s.intelligent ? 'yes' : 'no')}</select></label>
                <label>物种大类<select id="se-kingdom">${enums(kingdoms, s.kingdom)}</select></label>
                <label>细分类型<input id="se-taxon" maxlength="40" placeholder="如牛科、鹿科、龙类" value="${esc(s.taxon)}"></label>
                <label id="se-origin-field">起源方式<select id="se-origin" aria-describedby="se-origin-note">${enums(origins, s.origin ?? 'multiple')}</select></label>
                <label id="se-affinity-field">魔法亲合度<input type="number" id="se-affinity" min="0" max="100" step="1" value="${s.magicAffinity ?? usualAffinity}" aria-describedby="se-affinity-note"></label>
                </div>
                <div class="se-row" id="se-origin-help"><small id="se-origin-note" aria-live="polite"></small></div>
                <div class="se-row" id="se-affinity-help"><small id="se-affinity-note">${affinityNote}</small></div>
                <div class="se-row">
                    <label class="se-check"><input type="checkbox" id="se-magical" ${s.magical ? 'checked' : ''}><b>魔法造物</b></label>
                    <small>勾选后，只有开启魔法的世界才会生成此物种。</small>
                </div>
                <label>简介<textarea id="se-description" rows="2" maxlength="300">${esc(s.description ?? '')}</textarea></label>
            </div>
            <div class="se-section" id="se-resource-settings">
                <label class="se-check"><input type="checkbox" id="se-resource" ${s.resourceEnabled ? 'checked' : ''}><b>可作为资源</b></label>
                <small id="se-resource-note"></small>
                <div id="se-uses">${boxes('use', rules.SPECIES_USES, s.uses)}</div>
                <div id="se-products"></div>
            </div>
            <div class="se-section"><b>生存空间</b>${boxes('space', rules.SPACES, s.spaces)}
                <div id="se-habitats"><b>适生环境</b>${boxes('habitat', rules.HABITATS, s.habitats)}</div>
                <small id="se-space-note"></small>
                <div class="se-grid"><label>最低适温 °C<input type="number" step="any" id="se-min" value="${s.temperature[0]}"></label>
                <label>最高适温 °C<input type="number" step="any" id="se-max" value="${s.temperature[1]}"></label></div>
            </div>
            <div class="se-section" id="se-environment"></div>
            <div class="se-section" id="se-social"></div>
            <div class="se-section" id="se-biology">
                <b>生理与天赋</b><p>年龄以生理年计算，人物按世界历法换算。年死亡风险取值 0～1。</p>
                <div class="se-grid"><label>山地通行（0.5～2）<input type="number" step="any" id="se-mountain" value="${s.mountainMobility}"></label>
                <label>基础食量（0.5～2）<input type="number" step="any" id="se-food" value="${s.foodNeed}"></label>${ages}</div>
                <p><b>人均资源需求</b>　<span id="se-demand" aria-live="polite"></span></p>
                <small>调整基础食量或勾选下方的资源需求词条。未列项目按基准的 100% 计算。</small>
                ${G.TraitEditor.editor('species', s.traits)}
            </div>
            </div></div>
            <footer class="lm-foot"><button class="btn ghost" data-lm-close>取消</button><button class="btn primary" id="se-save">保存</button></footer>`;
        el('libModal').hidden = false;
        const form = box.querySelector<HTMLElement>('.lform')!;
        const resource = input('se-resource');
        const wise = () => input('se-intelligent').value === 'yes';
        const showOrigin = () => rules.canSetOrigin(wise(), input('se-kingdom').value);
        const selectedOrigin = () => (input('se-origin').value === 'single' ? 'single' : 'multiple');
        const updateOriginNote = () => {
            el('se-origin-note').textContent = originNotes[selectedOrigin()];
        };
        const swatch = input('se-color');
        const code = input('se-hex');
        swatch.oninput = () => {
            code.setCustomValidity('');
            code.value = swatch.value.toUpperCase();
        };
        code.oninput = () => {
            const digits = code.value.trim().replace(/^#/, '');
            const valid = /^[0-9a-f]{6}$/i.test(digits);
            code.setCustomValidity(valid ? '' : '请输入六位十六进制色号，如 #B9824D');
            if (valid) swatch.value = '#' + digits;
        };
        code.onchange = () => {
            if (code.validity.valid) code.value = swatch.value.toUpperCase();
        };
        el('se-origin').addEventListener('change', updateOriginNote);
        updateOriginNote();
        const id = fresh ? 'species-' + crypto.randomUUID() : s.id;
        culturePicker(s, id);
        const readEnvironment = G.ResourceLib.bindEnvironment(el('se-environment'), s.environment, true);
        const draft = (): Species => {
            const life = { ...s.life };
            for (const key of Object.keys(lifeFields) as Array<keyof typeof lifeFields>)
                life[key] = input('se-life-' + key).valueAsNumber;
            const hex = input('se-color').value;
            const environment = wise() ? [] : readEnvironment();
            const magicAffinity = input('se-affinity').valueAsNumber;
            return {
                id,
                label: input('se-label').value.trim(),
                description: input('se-description').value.trim(),
                color: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
                intelligent: wise(),
                magical: input('se-magical').checked,
                ...(wise() && magicAffinity !== usualAffinity && { magicAffinity }),
                kingdom: input('se-kingdom').value as Species['kingdom'],
                taxon: input('se-taxon').value.trim(),
                ...(showOrigin() && selectedOrigin() === 'single' && { origin: 'single' }),
                spaces: checked('space'),
                habitats: checked('habitat'),
                resourceEnabled: resource.checked,
                uses: wise() ? [] : checked('use'),
                cultures: wise()
                    ? Array.from(el('se-cultures').querySelectorAll('[data-se-culture]'), readCulture)
                    : [],
                temperature: [input('se-min').valueAsNumber, input('se-max').valueAsNumber],
                ...(environment.length && { environment }),
                mountainMobility: input('se-mountain').valueAsNumber,
                foodNeed: input('se-food').valueAsNumber,
                life,
                traits: wise() ? G.TraitEditor.read(box) : []
            };
        };
        const linked = G.ResourceLib.bindSpeciesEditor(el('se-products'), draft);
        function update() {
            el('se-origin-field').hidden = el('se-origin-help').hidden = !showOrigin();
            el('se-affinity-field').hidden = el('se-affinity-help').hidden = !wise();
            el('se-social').hidden = el('se-biology').hidden = !wise();
            el('se-resource-settings').hidden = wise();
            el('se-habitats').hidden = wise();
            el('se-space-note').textContent = wise()
                ? '生存空间决定可定居的世界层，适温影响起源和迁徙。'
                : '至少符合一种生境，并同时满足下方选定的自然条件。资源的生产条件可单独设置。';
            el('se-environment').hidden = wise();
            resource.disabled = wise();
            if (wise()) resource.checked = false;
            el('se-uses').hidden = !resource.checked;
            el('se-products').hidden = !resource.checked;
            el('se-resource-note').textContent = resource.checked
                ? '先选择生产方式，再指定产物。多个物种可供应同一种资源。'
                : '关闭后停止产出，保留资源设置。';
            const spaces = checked('space');
            form.querySelectorAll<HTMLInputElement>('[name=habitat]').forEach((b) => {
                b.disabled = !spaces.includes(b.value === 'cave' || b.value === 'seabed' ? b.value : 'surface');
                if (b.disabled) b.checked = false;
            });
            linked.refresh();
        }
        update();
        function updateNeeds() {
            const foodNeed = input('se-food').valueAsNumber;
            if (!(foodNeed >= 0.5 && foodNeed <= 2)) {
                el('se-demand').textContent = '基础食量请填写 0.5 到 2 之间的数字';
                return;
            }
            try {
                const changes = needsOf({ foodNeed, traits: G.TraitEditor.read(box) });
                el('se-demand').textContent =
                    changes.map(({ label, value }) => label + ' ' + value).join(' · ') || '全部 100%';
            } catch (e: unknown) {
                el('se-demand').textContent = error(e);
            }
        }
        input('se-food').addEventListener('input', updateNeeds);
        form.addEventListener('change', (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            if (
                target.matches(
                    '#se-intelligent,#se-magical,#se-resource,#se-label,#se-kingdom,[name=space],[name=habitat],[name=use]'
                )
            )
                update();
            if (target.matches('[data-trait-check]')) updateNeeds();
        });
        G.TraitEditor.fitForm(box);
        updateNeeds();
        el('se-save').onclick = () => {
            if (!code.reportValidity()) return;
            try {
                const next = rules.validateLibrary(draft(), 'species');
                linked.save(() => storeEntries([next]));
                finishEdit(next.id);
            } catch (e) {
                alert(error(e));
            }
        };
    }
    function create() {
        edit(
            {
                id: '',
                label: '',
                color: [114, 145, 99],
                intelligent: false,
                magical: false,
                kingdom: 'animal',
                taxon: '',
                spaces: ['surface'],
                habitats: [],
                resourceEnabled: false,
                uses: [],
                cultures: [],
                temperature: [0, 30],
                mountainMobility: 1,
                foodNeed: 1,
                life: { ...rules.LIFE_DEFAULTS },
                traits: []
            },
            true
        );
    }

    function importFile() {
        const chooser = input('speciesFile');
        chooser.value = '';
        chooser.onchange = async () => {
            const file = chooser.files?.[0];
            if (!file) return;
            try {
                const data = JSON.parse(await file.text());
                if (data?.schema !== schema) throw Error('请选择物种库导出的 JSON 文件');
                const items = validateArray(data.libraries);
                if (!items.length) throw Error('文件里没有物种');
                const ids = new Set(list().map((s) => s.id));
                const conflicts = items.filter((s) => ids.has(s.id));
                if (
                    conflicts.length &&
                    !confirm(`导入将覆盖 ${conflicts.length} 个同 ID 物种。资源关联将继续使用这些 ID，确认导入？`)
                )
                    return;
                storeEntries(items, true);
                finishEdit(items[0].id);
            } catch (e) {
                alert('导入失败　' + error(e));
            }
        };
        chooser.click();
    }
    function exportEnabled() {
        const libraries = selected(store);
        if (!libraries.length) return alert('请选择要导出的物种');
        const data = JSON.stringify({ schema, libraries }, null, 2);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
        a.download = '物种库.json';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    const desk = {
        kind: 'species',
        title: '物种库',
        unit: '种',
        note: '智慧物种可指定文化倾向与初始宗教，未指定文化时随机抽取。动物可供应多项资源。农作物和林木在资源库设置。未选择智慧物种时自动补选一种，全关时恢复默认组合。',
        load: () => Promise.all([G.Home.desk.load(), G.RelLib.desk.load()]),
        list: () => list(),
        enabled: () => [...store.enabled],
        setEnabled: (id: string, on: boolean) => setMany([id], on),
        setMany,
        ensureEnabled,
        filters: () => [
            ['wise', '智慧'],
            ['wild', '非智慧'],
            ...Object.entries(kingdoms),
            ['resource', '可作为资源'],
            ['magical', '魔法造物']
        ],
        matches: (s: Species, key: string) => {
            if (key === 'wise') return s.intelligent;
            if (key === 'wild') return !s.intelligent;
            if (key === 'resource') return s.resourceEnabled;
            if (key === 'magical') return s.magical;
            return s.kingdom === key;
        },
        row: (s: Species) => ({
            tag: s.magical ? '魔法造物' : (s.intelligent ? '智慧' : '普通') + ' · ' + kingdoms[s.kingdom],
            origin: origin(s),
            size: s.intelligent
                ? s.cultures.length
                    ? s.cultures.length + ' 倾向'
                    : '随机文化'
                : s.resourceEnabled
                  ? s.uses.length + ' 用途'
                  : '—',
            sample:
                (s.magical ? (s.intelligent ? '智慧' : '非智慧') + ' · ' : '') +
                s.taxon +
                ' · ' +
                (s.intelligent ? labels(s.spaces, rules.SPACES) : labels(s.habitats, rules.HABITATS) || '不限生境'),
            color: s.color
        }),
        meta: (s: Species) =>
            [origin(s), s.intelligent ? '智慧' : '非智慧', kingdoms[s.kingdom], s.taxon, s.magical && '魔法造物']
                .filter(Boolean)
                .join(' · '),
        detail,
        edit: (s: Species) => edit(s),
        create,
        copy: (s: Species) => edit({ ...s, label: s.label.slice(0, 96) + '（副本）' }, true),
        canReset: edited,
        reset: discard,
        canDelete: (s: Species) => !builtin(s),
        remove: discard,
        importFile,
        exportEnabled
    };
    Object.assign(G, {
        SpeciesLib: { rename, rawList: () => rawList(), show: () => G.LibDesk.open('species'), snapshot, selectedCount: () => store.enabled.length, desk }
    });
})(globalThis);
