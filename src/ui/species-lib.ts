(function (G: any) {
    'use strict';
    const $ = (id: any): any => document.getElementById(id), clone = (x: any) => JSON.parse(JSON.stringify(x));
    const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c: any) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
    const SEL = 'planet-species-selection-v2', CUS = 'planet-species-custom-v2', OVR = 'planet-species-override-v2';
    const get = (k: any, d: any) => { try {
        const v = JSON.parse(localStorage.getItem(k) || 'null');
        return v == null ? d : v;
    }
    catch (_: any) {
        return d;
    } };
    const put = (k: any, v: any) => localStorage.setItem(k, JSON.stringify(v));
    const all = () => { const o = get(OVR, {}); return G.HumanRules.SPECIES.map((l: any) => ({ ...(o[l.id] || l), builtin: true, edited: !!o[l.id] })).concat(get(CUS, []).map((l: any) => ({ ...l, builtin: false }))).map((l: any)=>({...l,spaces:G.HumanRules.spaces(l)})); };
    function selection(libs = all()) {
        const stored = get(SEL, null), ids = new Set(libs.map((l: any) => l.id)), selected = [...new Set((Array.isArray(stored) ? stored : []).filter(id => ids.has(id)))];
        if (!selected.length)
            selected.push('human');
        if (stored !== null && JSON.stringify(stored) !== JSON.stringify(selected))
            put(SEL, selected);
        return selected;
    }
    function snapshot() { const libs = all(), sel = selection(libs); const libraries = libs.filter((l: any) => sel.includes(l.id)).map(({ builtin, edited, ...l }: any) => clone(l)); if (!libraries.length)
        throw new Error('至少选择一个种族'); libraries.forEach((l: any) => G.HumanRules.validateLibrary(l, 'species')); return { libraries }; }
    function selectedCount() { return selection().length; }
    const traitSummary = (l: any) => (l.traits || []).map((t: any) => G.HumanRules.TRAITS.find((x: any) => x.id === t.id && x.scope === 'species')?.label || t.id).join('、') || '无';
    function modal(title: any, body: any, foot = '') { $('libModalBody').innerHTML = `<header class="lm-head"><h3>${esc(title)}</h3><button class="x" data-lm-close>×</button></header><div class="lm-body">${body}</div><footer class="lm-foot">${foot}</footer>`; $('libModal').hidden = false; }
    function show() { G.LibNav && G.LibNav('speciesPage'); $('speciesPage').hidden = false; render(); }
    function render() {
        const libs = all(), sel = selection(libs);
        $('speciesSummary').textContent = `已选 ${sel.length} / ${libs.length} 个种族。生理参数与天赋影响适居性、食物需求、迁徙、劳动和战斗；每个种族可形成多个文明，不同种族可以混居、信奉同一宗教。`;
        $('speciesGrid').innerHTML = libs.map((l: any) => `<div class="lcard${sel.includes(l.id) ? ' on' : ''}"><label class="lcheck"><input type="checkbox" data-ssel="${esc(l.id)}" ${sel.includes(l.id) ? 'checked' : ''}><span></span></label><div class="lmain"><b>${esc(l.label)}</b><small>${l.builtin ? '内置' + (l.edited ? ' · 已修改' : '') : '自定义'} · ${esc(spaceNames(l))}</small>${l.description ? `<p>${esc(l.description)}</p>` : ''}<dl class="sstats"><div><dt>适温</dt><dd>${esc(l.temperature.join('～'))}°C</dd></div><div><dt>成年</dt><dd>${l.life.maturity} 岁</dd></div><div><dt>衰老</dt><dd>${l.life.oldAge} 岁</dd></div><div><dt>寿限</dt><dd>${l.life.maximum} 岁</dd></div><div><dt>山地</dt><dd>×${esc(l.mountainMobility)}</dd></div><div><dt>食量</dt><dd>×${esc(l.foodNeed)}</dd></div></dl>${G.TraitEditor.chips('species', l.traits, 5)}<div class="lact"><button data-sview="${esc(l.id)}">查看</button><button data-sedit="${esc(l.id)}">编辑</button><button data-scopy="${esc(l.id)}">复制为自定义</button>${l.builtin ? (l.edited ? `<button data-sreset="${esc(l.id)}">恢复默认</button>` : '') : `<button class="danger" data-sdel="${esc(l.id)}">删除</button>`}</div></div></div>`).join('');
    }
    function view(l: any) { modal(l.label, viewHtml(l)); }
    function viewHtml(l: any) { return (`${l.description ? `<p>${esc(l.description)}</p>` : ''}<p>生存空间　${esc(spaceNames(l))}</p><p>适温 ${esc(l.temperature.join('～'))} °C；山地通行 ${esc(l.mountainMobility)}；食物需求 ${esc(l.foodNeed)}</p><p>成年 ${l.life.maturity}、衰老 ${l.life.oldAge}、寿命上限 ${l.life.maximum} 生理年；人物按世界历法换算。</p>${G.TraitEditor.view('species', l.traits)}`); }
    const lifeFields = { maturity: '成年年龄', oldAge: '衰老年龄', maximum: '寿命上限', infantMortality: '幼年年死亡风险', adultMortality: '成年年死亡风险', oldAgeMortality: '衰老额外年风险' };
    function lifeForm(life: any) { return '<p style="grid-column:1/-1">年龄按 365.25 个 24 小时日为一生理年，人物会换算世界年长。死亡风险为年危险率；寿命是分布，不是固定死期。</p>' + Object.entries(lifeFields).map(([key, label]) => `<label>${label}<input id="se-life-${key}" type="number" min="0" step="${key.endsWith('Mortality') ? '.001' : '1'}" value="${life[key]}"></label>`).join(''); }
    const spaceNames = (l: any) => G.HumanRules.spaces(l).map((key: any) => G.HumanRules.SPACES[key]).join('、');
    function spaceForm(l: any) {
        const choices=Object.entries(G.HumanRules.SPACES).map(([key,name])=>
            `<label style="display:inline-flex;flex-direction:row;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="se-space-${key}" style="width:16px;height:16px;margin:0" ${G.HumanRules.spaces(l).includes(key)?'checked':''}>${name}</label>`);
        return `<div style="grid-column:1/-1"><b>生存空间</b>　<small>可多选，至少一项</small>
            <div style="display:flex;flex-wrap:wrap;gap:10px 24px;margin:9px 0">${choices.join('')}</div>
            <small>该种族只在勾选的空间定居。地下和海底须在世界设置中开启相应文明。</small></div>`;
    }
    function edit(l: any, fresh: any) {
        const color = '#' + (l.color || [120, 120, 120]).map((x: any) => x.toString(16).padStart(2, '0')).join('');
        modal(fresh ? '新建种族' : '编辑：' + l.label, `<div class="lform"><label>名称<input id="se-label" value="${esc(l.label || '')}"></label><label>颜色<input type="color" id="se-color" value="${color}"></label><label style="grid-column:1 / -1">简介（选填，最多300字）<textarea id="se-description" rows="3" maxlength="300">${esc(l.description || '')}</textarea></label>${spaceForm(l)}<label>适宜最低温度（°C）<input id="se-min" type="number" value="${l.temperature[0]}"></label><label>适宜最高温度（°C）<input id="se-max" type="number" value="${l.temperature[1]}"></label><label>山地通行能力（0.5～2）<input id="se-mountain" type="number" min="0.5" max="2" step="0.1" value="${l.mountainMobility}"></label><label>食物需求（0.5～2）<input id="se-food" type="number" min="0.5" max="2" step="0.1" value="${l.foodNeed}"></label>${lifeForm(l.life)}${G.TraitEditor.editor('species', l.traits)}</div>`, '<button class="btn ghost" data-lm-close>取消</button><button class="btn primary" id="se-save">保存</button>');
        G.TraitEditor.fitForm($('libModalBody'));
        $('se-save').onclick = () => { try {
            const c = $('se-color').value;
            const lib = { id: fresh ? 'species-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) : l.id, label: $('se-label').value.trim(), description: $('se-description').value.trim(), spaces: Object.keys(G.HumanRules.SPACES).filter(k=>$('se-space-'+k).checked), color: [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), temperature: [Number($('se-min').value), Number($('se-max').value)], mountainMobility: Number($('se-mountain').value), foodNeed: Number($('se-food').value), life: Object.fromEntries(Object.keys(lifeFields).map(key => [key, Number($('se-life-' + key).value)])), traits: G.TraitEditor.read($('libModalBody')) };
            G.HumanRules.validateLibrary(lib, 'species');
            if (l.builtin && !fresh) {
                const o = get(OVR, {});
                o[lib.id] = lib;
                put(OVR, o);
            }
            else {
                const cu = get(CUS, []).filter((x: any) => x.id !== lib.id), sel = selection();
                cu.push(lib);
                if (!sel.includes(lib.id))
                    sel.push(lib.id);
                put(CUS, cu);
                put(SEL, sel);
            }
            $('libModal').hidden = true;
            render();
        }
        catch (e: any) {
            alert('保存失败：' + e.message);
        } };
    }
    function bind() {
        $('speciesBack').onclick = () => { if (G.LibNav)
            G.LibNav(null);
        else
            $('speciesPage').hidden = true; if (G.Home && !$('home').hidden)
            G.Home.renderHome(); };
        $('speciesAll').onclick = () => { put(SEL, all().map((l: any) => l.id)); render(); };
        $('speciesNew').onclick = () => edit({ spaces:['surface'], label: '', description: '', color: [100, 150, 100], temperature: [0, 30], mountainMobility: 1, foodNeed: 1, life: { ...G.HumanRules.LIFE_DEFAULTS }, traits: [] }, true);
        $('speciesGrid').addEventListener('change', (e: any) => { const c = e.target.closest('[data-ssel]'); if (!c)
            return; let sel = selection(); if (c.checked)
            sel = [...new Set([...sel, c.dataset.ssel])];
        else {
            if (sel.length <= 1) {
                c.checked = true;
                alert('至少选择一个种族');
                return;
            }
            sel = sel.filter(x => x !== c.dataset.ssel);
        } put(SEL, sel); render(); });
        $('speciesGrid').addEventListener('click', (e: any) => {
            const b = e.target.closest('button');
            if (!b)
                return;
            const lib = all().find((l: any) => l.id === (b.dataset.sview || b.dataset.sedit || b.dataset.scopy || b.dataset.sreset || b.dataset.sdel));
            if (!lib)
                return;
            if (b.dataset.sview)
                view(lib);
            if (b.dataset.sedit)
                edit(lib, false);
            if (b.dataset.scopy)
                edit({ ...clone(lib), label: lib.label + '（副本）', builtin: false }, true);
            if (b.dataset.sreset && confirm('恢复默认种族设定？')) {
                const o = get(OVR, {});
                delete o[lib.id];
                put(OVR, o);
                render();
            }
            if (b.dataset.sdel && confirm('删除这个自定义种族？已保存世界的快照不受影响。')) {
                const sel = selection();
                if (sel.includes(lib.id) && sel.length <= 1) {
                    alert('至少保留一个已选择的种族');
                    return;
                }
                put(CUS, get(CUS, []).filter((x: any) => x.id !== lib.id));
                put(SEL, sel.filter(x => x !== lib.id));
                render();
            }
        });
        $('speciesExport').onclick = () => { const data = { schema: 'planet-species-libraries-v2', libraries: snapshot().libraries }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = '种族库.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
        $('speciesImport').onclick = () => $('speciesFile').click();
        $('speciesFile').onchange = async (e: any) => { const f = e.target.files[0]; e.target.value = ''; if (!f)
            return; try {
            const d = JSON.parse(await f.text()), arr = d.libraries || d;
            if (!Array.isArray(arr) || !arr.length)
                throw new Error('文件里没有种族库');
            const seen = new Set(all().map((l: any) => l.id));
            for (const l of arr) {
                G.HumanRules.validateLibrary(l, 'species');
                if (seen.has(l.id))
                    throw new Error('库 ID 已存在：' + l.id + '；已存在的库不会被覆盖。可复制为自定义库或使用其他 ID。');
                seen.add(l.id);
            }
            const cu = get(CUS, []), sel = selection();
            for (const { builtin, edited, ...l } of arr) {
                cu.push(l);
                sel.push(l.id);
            }
            put(CUS, cu);
            put(SEL, sel);
            render();
        }
        catch (err: any) {
            alert('导入失败：' + err.message);
        } };
    }
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bind) : bind();
    const deskApi = {
        kind: 'species', title: '种族库', unit: '个种族',
        note: '生存空间决定各层可定居的种族。生理参数与天赋影响适居性、食物需求、迁徙、劳动和战斗；每个文明只属于一个种族，不同种族可以混居、信奉同一宗教。至少启用一个种族。',
        load: () => Promise.resolve(),
        list: () => all(),
        enabled: () => selection(),
        setEnabled(id: any, on: any) { let sel = selection(); if (on)
            sel = [...new Set([...sel, id])];
        else {
            if (sel.length <= 1 && sel.includes(id))
                return '至少启用一个种族。';
            sel = sel.filter(x => x !== id);
        } put(SEL, sel); return ''; },
        enableAll() { put(SEL, all().map((l: any) => l.id)); },
        filters: () => [],
        filterOf: () => '',
        row: (l: any) => ({ tag: esc(l.temperature.join('～')) + '°C', origin: l.builtin ? '内置' + (l.edited ? ' · 已改' : '') : '自定义', size: '寿 ' + l.life.maximum, sample: spaceNames(l)+(l.description?' · '+l.description:''), color: l.color }),
        meta: (l: any) => `${l.builtin ? '内置' + (l.edited ? ' · 已修改' : '') : '自定义'} · ${spaceNames(l)} · 适温 ${l.temperature.join('～')}°C · 寿限 ${l.life.maximum} 岁`,
        detail: (l: any) => `<dl class="sstats ld-stats"><div><dt>适温</dt><dd>${esc(l.temperature.join('～'))}°C</dd></div><div><dt>成年</dt><dd>${l.life.maturity} 岁</dd></div><div><dt>衰老</dt><dd>${l.life.oldAge} 岁</dd></div><div><dt>寿限</dt><dd>${l.life.maximum} 岁</dd></div><div><dt>山地</dt><dd>×${esc(l.mountainMobility)}</dd></div><div><dt>食量</dt><dd>×${esc(l.foodNeed)}</dd></div></dl>` + (l.description ? `<p>${esc(l.description)}</p>` : '') + G.TraitEditor.view('species',l.traits),
        edit: (l: any) => edit(l, false),
        copy: (l: any) => edit({ ...clone(l), label: l.label + '（副本）', builtin: false }, true),
        create: () => $('speciesNew').onclick(null),
        canReset: (l: any) => l.builtin && l.edited,
        reset(l: any) { if (!confirm('恢复默认种族设定？'))
            return false; const o = get(OVR, {}); delete o[l.id]; put(OVR, o); return true; },
        canDelete: (l: any) => !l.builtin,
        remove(l: any) { const sel = selection(); if (sel.includes(l.id) && sel.length <= 1) {
            alert('至少保留一个已启用的种族');
            return false;
        } if (!confirm('删除这个自定义种族？已保存世界的快照不受影响。'))
            return false; put(CUS, get(CUS, []).filter((x: any) => x.id !== l.id)); put(SEL, sel.filter(x => x !== l.id)); return true; },
        importFile: () => $('speciesFile').click(),
        exportEnabled: () => $('speciesExport').onclick(null),
    };
    G.SpeciesLib = { show, snapshot, selectedCount, desk: deskApi };
})(window);
