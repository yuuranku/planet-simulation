/* 宗教库页面：勾选、查看、编辑、新建、导入导出（与文化库页面同一套做法）。勾选结果随世界冻结为快照。 */
interface Window {
    RELIGION_TYPES?: any;
    RELIGION_SPREAD?: any;
    RELIGION_LIBRARIES?: any;
}
(function (G: any) {
    'use strict';
    const $ = (id: any): any => document.getElementById(id);
    const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c: any) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const SEL = 'planet-religion-selection-v1', CUS = 'planet-religion-custom-v1', OVR = 'planet-religion-override-v1';
    const TYPES = () => window.RELIGION_TYPES || {}, SPREADS = () => window.RELIGION_SPREAD || {};
    const CAT: any = { agrarian: '农耕', pastoral: '游牧', maritime: '海洋', highland: '山地', tribal: '部族', 'new-world': '新大陆' };
    const NAME_KEYS = [['faiths', '教名（现成）'], ['suffix', '教名后缀（教名用完时：地名 + 后缀）'], ['branches', '派别（推演中的教派分裂）'], ['heresies', '异端（改写教义的异端教派与教民起义的名号）'], ['holy', '圣地与圣城'], ['pontiffs', '属灵领袖尊号（宗座即位时取用，重名按世代编号）']];
    const CLERGY_KEYS = [['head', '信仰领袖称号'], ['priest', '神职人员'], ['archbishop', '上级教区长官（总主教 / 都主教）'], ['bishop', '下级教区长官（主教）'], ['theocracy', '神权国称号'], ['ruler', '神权国君主称谓']];
    const HID = 'planet-religion-hidden-v1';
    const DOCS = () => G.HumanRules.DOCTRINES;
    // 所有宗教库一视同仁：内置库只是现成的起点，教义、教条、名称都可以改，也可以删
    const EFF: any = { religiousResistance: '抵抗改宗', religiousSpread: '传教强度', tolerance: '异教治理包容', governance: '治理触达', theocracyChance: '政教合一概率', deathRate: '死亡率', birthRate: '出生率', foodOutput: '粮食产出', foodNeed: '食物需求', defense: '防御', attack: '攻击', culturalResistance: '抵抗文化转变' };
    const pctTxt = (v: any) => (v > 0 ? '+' : '−') + Math.round(Math.abs(v) * 100) + '%';
    function optEffects(o: any) {
        const out = Object.entries(o.effects || {}).filter(([, v]) => v).map(([k, v]) => `${EFF[k] || k} ${pctTxt(v)}`);
        if (o.heresy)
            out.push(`异端倾向 ${pctTxt(o.heresy)}`);
        if (o.schism)
            out.push(`分派倾向 ${pctTxt(o.schism)}`);
        if (o.suppress)
            out.push(o.suppress >= 1 ? '严厉镇压异端' : '逐步纠正异端');
        return out.join('；');
    }
    function normalize(l: any) {
        const base = (builtin || []).find((b: any) => b.id === l.id), d = Object.assign({}, G.HumanRules.doctrineDefaults(l.type), base && base.doctrines, l.doctrines || {});
        for (const k of Object.keys(d))
            if (!DOCS().some((x: any) => x.id === k))
                delete d[k];
        return Object.assign({}, l, { doctrines: d, clergy: Object.assign({}, base && base.clergy, l.clergy || {}) });
    }
    function docEditor(doc: any) {
        const groups = new Map();
        for (const d of DOCS()) {
            if (!groups.has(d.group))
                groups.set(d.group, []);
            groups.get(d.group).push(d);
        }
        return `<fieldset class="tedit dedit"><legend>宗教教义</legend><p class="tedit-note">每一类选一项（仿 CK3）。教义决定有没有信仰领袖、教区怎样划分、神职能否掌权，也决定异端出现的多少与母教镇压的力度；异端就是改写了其中几条教义或教条的分支。</p>
      ${[...groups].map(([g, list]) => `<section class="tgroup"><h6>${esc(g)}</h6>${list.map((d: any) => `<div class="drow"><p class="dhead"><b>${esc(d.label)}</b><small>${esc(d.desc)}</small></p><div class="tgrid dgrid">${d.options.map((o: any) => `<label class="tchip dchip"><input type="radio" name="doc-${d.id}" data-doc="${d.id}" value="${o.id}" ${doc[d.id] === o.id ? 'checked' : ''}><span class="tbox"></span><span class="ttxt"><b>${esc(o.label)}</b><small>${esc(o.desc)}</small><small class="deff">${esc(optEffects(o) || '无数值效果')}</small></span></label>`).join('')}</div></div>`).join('')}</section>`).join('')}</fieldset>`;
    }
    function docSummary(l: any) {
        const d = l.doctrines || {};
        const o = (id: any) => { const D = DOCS().find((x: any) => x.id === id), x = D && D.options.find((y: any) => y.id === d[id]); return x ? x.label : '—'; };
        return `${o('head')} · ${o('structure')} · ${o('theocracy')} · 圣职${o('tenure').replace('终身', '')} · 任命权${o('appointment')}`;
    }
    const get = (k: any, d: any) => { try {
        const v = JSON.parse(localStorage.getItem(k) || 'null');
        if (v == null) return d;
        if (Array.isArray(d)) return Array.isArray(v) ? v : d;
        if (d && typeof d === 'object') return typeof v === 'object' && !Array.isArray(v) ? v : d;
        return v;
    }
    catch (e: any) {
        return d;
    } };
    const put = (k: any, v: any) => {
        try { localStorage.setItem(k, JSON.stringify(v)); return true; }
        catch (err) { console.warn('宗教库写入失败：', err); alert('本地存储空间不足或受限，无法保存宗教库更改。'); return false; }
    };
    const source = new URL('../core/religions.js', (document.currentScript as any).src);
    source.search = new URL((document.currentScript as any).src).search;
    let builtin: any = null, tab = 'all';
    function load() {
        if (builtin)
            return Promise.resolve(builtin);
        if (window.RELIGION_LIBRARIES)
            return Promise.resolve(builtin = window.RELIGION_LIBRARIES);
        return new Promise((res, rej) => { const s = document.createElement('script'); s.src = source.href; s.onload = () => res(builtin = window.RELIGION_LIBRARIES); s.onerror = rej; document.head.appendChild(s); });
    }
    const copyLabel = (raw: unknown) => {
        const suffix = '（副本）';
        const base = String(raw || '').replace(/（.*?）$/, '').trim();
        return base.slice(0, 100 - suffix.length) + suffix;
    };
    function faithReferrers(id: string): string[] {
        try {
            const speciesLib = G.SpeciesLib as { rawList?: () => PlanetSpecies[]; desk?: { list?: () => PlanetSpecies[] } } | undefined;
            const list: PlanetSpecies[] = speciesLib?.rawList?.() || speciesLib?.desk?.list?.() || [];
            return list
                .filter((s) => Array.isArray(s.cultures) && s.cultures.some((c) => Array.isArray(c.faiths) && c.faiths.some((f) => f.id === id)))
                .map((s) => s.label || s.id);
        } catch {
            return [];
        }
    }
    function all() {
        const o = get(OVR, {}), hid = new Set(get(HID, []));
        const out = [];
        const seen = new Set<string>();
        const base = builtin || window.RELIGION_LIBRARIES || [];
        for (const l of base) {
            if (hid.has(l.id) || seen.has(l.id)) continue;
            seen.add(l.id);
            out.push(normalize(o[l.id] ? { ...o[l.id], builtin: true, edited: true } : { ...l, builtin: true }));
        }
        for (const l of get(CUS, [])) {
            if (!l || typeof l.id !== 'string' || seen.has(l.id)) continue;
            seen.add(l.id);
            out.push(normalize({ ...l, builtin: false }));
        }
        return out;
    }
    function getSel() { const v = get(SEL, null); return Array.isArray(v) ? v : null; }
    function ensureFaithSelection() {
        const libs = all(), selected = getSel();
        if (!libs.length || !selected || libs.some((l:{id:string})=>selected.includes(l.id))) return '';
        const presets = libs.filter((l:{builtin:boolean})=>l.builtin);
        put(SEL,(presets.length ? presets : libs).map((l:{id:string})=>l.id));
        return '宗教库';
    }
    function snapshot() {
        if (!builtin)
            builtin = G.RELIGION_LIBRARIES;
        if (!builtin)
            throw new Error('宗教库尚未载入');
        ensureFaithSelection();
        const libs = all(), sel = getSel() || libs.map((l: {id:string}) => l.id);
        const custom = libs.filter((l: any) => sel.includes(l.id)).map(({ builtin, edited, ...l }: any) => JSON.parse(JSON.stringify(l)));
        if (!custom.length)
            throw new Error('至少选择一个宗教库');
        custom.forEach((l: any) => G.HumanRules.validateLibrary(l, 'religion'));
        return { ids: [], custom };
    }
    function selectedCount() {
        const libs = all();
        const s = getSel();
        if (!s) return libs.length || (window.RELIGION_LIBRARIES || []).length || 15;
        if (!libs.length) return new Set(s).size;
        const valid = new Set(libs.map((l: { id: string }) => l.id));
        return new Set(s.filter((id: string) => valid.has(id))).size;
    }
    function modal(title: any, body: any, foot?: any) { $('libModalBody').innerHTML = `<header class="lm-head"><h3>${title}</h3><button class="x" data-lm-close><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="lm-body">${body}</div>${foot ? `<footer class="lm-foot">${foot}</footer>` : ''}`; $('libModal').hidden = false; }
    const close = () => { $('libModal').hidden = true; };
    async function show() { G.LibNav && G.LibNav('relPage'); $('relPage').hidden = false; $('relGrid').innerHTML = '<p class="home-empty">正在载入宗教库…</p>'; await load(); render(); }
    function render() {
        const libs = all(), validIds = new Set(libs.map((l: { id: string }) => l.id)), sel = [...new Set((getSel() || libs.map((l: any) => l.id)).filter((id: string) => validIds.has(id)))], T = TYPES();
        const nh = get(HID, []).length;
        $('relSummary').innerHTML = esc(`已选 ${sel.length} / ${libs.length} 个宗教库 · 每个库都是可以改写的自定义宗教：教义（信仰领袖、教会制度、神职与圣职）、教条、名称都能改。推演时按宗教发源地的文明匹配所选库；教义决定宗座与教区、异端的出现与镇压。`) + (nh ? ` <button class="btn ghost" id="relRestoreHidden">恢复已删除的 ${nh} 个内置库</button>` : '');
        const rb = $('relRestoreHidden');
        if (rb)
            rb.onclick = () => { put(HID, []); render(); };
        $('relTabs').innerHTML = [['all', '全部']].concat(Object.entries(T)).map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-rtab="${k}">${n} <small>${k === 'all' ? libs.length : libs.filter((l: any) => l.type === k).length}</small></button>`).join('');
        $('relGrid').innerHTML = libs.filter((l: any) => tab === 'all' || l.type === tab).map((l: any) => {
            const on = sel.includes(l.id), nm = l.names || {};
            return `<div class="lcard${on ? ' on' : ''}"><label class="lcheck"><input type="checkbox" data-rsel="${esc(l.id)}" ${on ? 'checked' : ''}><span></span></label>
        <div class="lmain"><b><span style="color:rgb(${(l.color || [120, 100, 160]).join(',')})">${esc(l.symbol || '✦')}</span> ${esc(l.label)}</b><small>${esc(T[l.type] || l.type || '')} · ${esc((SPREADS()[l.spread] || '').split(' · ')[0])} · ${l.mode === 'fantasy' ? '架空' : '写实化名'} · ${l.builtin ? (l.edited ? '已改写' : '预设') : '自建'}</small>
        <p>${esc((nm.faiths || []).slice(0, 4).join('、'))} · 派别：${esc((nm.branches || []).slice(0, 3).join('、'))}…</p>
        <p class="ldoc">${esc(docSummary(l))}</p>
        ${G.TraitEditor.chips('religion', l.traits, 4)}
        <div class="lact"><button data-rview="${esc(l.id)}">查看</button><button data-redit="${esc(l.id)}">编辑</button><button data-rcopy="${esc(l.id)}">复制一份</button>${l.builtin && l.edited ? `<button data-rreset="${esc(l.id)}">恢复预设</button>` : ''}<button class="danger" data-rdel="${esc(l.id)}">删除</button></div></div></div>`;
        }).join('');
    }
    function view(l: any) { modal(esc((l.symbol || '') + ' ' + l.label), viewHtml(l)); }
    function viewHtml(l: any) {
        const nm = l.names || {}, cl = l.clergy || {};
        return (`<p class="lm-note">${esc(TYPES()[l.type] || '')} · ${esc(SPREADS()[l.spread] || '')} · 适合的文明：${esc((l.cats || []).map((c: any) => CAT[c] || c).join('、') || '不限')} · 圣物：${esc(l.relic || '—')}</p>`
            + `<h5>宗教教义</h5><ul class="tview dview">${DOCS().map((d: any) => { const o = d.options.find((x: any) => x.id === (l.doctrines || {})[d.id]); return `<li><b>${esc(d.label)}<em>${esc(o ? o.label : '—')}</em></b><small>${esc(o ? o.desc : '')}${o && optEffects(o) ? '（' + esc(optEffects(o)) + '）' : ''}</small></li>`; }).join('')}</ul>`
            + G.TraitEditor.view('religion', l.traits)
            + NAME_KEYS.map(([k, lab]) => `<h5>${lab} <small>${(nm[k] || []).length}</small></h5><p class="names">${esc((nm[k] || []).join('、')) || '—'}</p>`).join('')
            + `<h5>圣职与神权</h5><p class="names">${CLERGY_KEYS.map(([k, lab]) => `${lab}：${esc(cl[k] || '—')}`).join('<br>')}</p>`
            + `<h5>象征色</h5><p class="names"><i style="display:inline-block;width:40px;height:14px;border-radius:4px;background:rgb(${(l.color || [0, 0, 0]).join(',')})"></i> ${esc((l.color || []).join(', '))}</p>`);
    }
    function edit(l: any, isNew: any) {
        const nm = l.names || {}, cl = l.clergy || {}, hex = (c: any) => '#' + (c || [120, 100, 160]).map((v: any) => (v | 0).toString(16).padStart(2, '0')).join('');
        const opt = (o: any, v: any) => Object.entries(o).map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(n)}</option>`).join('');
        modal(isNew ? '新建宗教库' : '编辑宗教库：' + esc(l.label), `<div class="lform">
      <label>名称<input id="re-label" value="${esc(l.label || '我的宗教')}"></label>
      <label>类型<select id="re-type">${opt(TYPES(), l.type || 'polytheist')}</select></label>
      <label>传播方式<select id="re-spread">${opt(SPREADS(), l.spread || 'missionary')}</select></label>
      <label>风格<select id="re-mode"><option value="realistic" ${l.mode !== 'fantasy' ? 'selected' : ''}>写实化名</option><option value="fantasy" ${l.mode === 'fantasy' ? 'selected' : ''}>架空</option></select></label>
      <label>适合的文明（生计大类，可多选）<span class="re-cats">${Object.entries(CAT).map(([k, n]) => `<label class="inl"><input type="checkbox" data-rcat="${k}" ${(l.cats || []).includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</span></label>
      ${docEditor(normalize(l).doctrines)}
      ${G.TraitEditor.editor('religion', l.traits)}
      ${NAME_KEYS.map(([k, lab]) => `<label>${lab}（用顿号、逗号或换行分隔）<textarea data-rn="${k}" rows="2">${esc((nm[k] || []).join('、'))}</textarea></label>`).join('')}
      ${CLERGY_KEYS.map(([k, lab]) => `<label>${lab}<input data-rc="${k}" value="${esc(cl[k] || '')}"></label>`).join('')}
      <label>圣徽符号<input id="re-symbol" value="${esc(l.symbol || '✦')}" maxlength="2"></label><label>圣物<input id="re-relic" value="${esc(l.relic || '')}"></label>
      <label>象征色<input type="color" id="re-color" value="${hex(l.color)}"></label></div>`, `<button class="btn ghost" data-lm-close>取消</button><button class="btn primary" id="re-save">保存</button>`);
        G.TraitEditor.fitForm($('libModalBody'));
        $('re-save').onclick = () => {
            const split = (v: any) => v.split(/[、,，\n]+/).map((x: any) => x.trim()).filter(Boolean), c = $('re-color').value;
            const lib: any = { id: l.id && !isNew ? l.id : 'rcustom-' + Date.now().toString(36), label: $('re-label').value.trim() || '我的宗教', mode: $('re-mode').value, type: $('re-type').value, spread: $('re-spread').value,
                cats: [...document.querySelectorAll('#libModalBody [data-rcat]')].filter((x: any) => x.checked).map((x: any) => x.dataset.rcat), color: [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), symbol: $('re-symbol').value.trim() || '✦', relic: $('re-relic').value.trim(), names: {}, clergy: {}, doctrines: {} };
            document.querySelectorAll('#libModalBody [data-rn]').forEach((el: any) => { const v = split(el.value); if (v.length || el.dataset.rn !== 'pontiffs')
                lib.names[el.dataset.rn] = v; });
            document.querySelectorAll('#libModalBody [data-rc]').forEach((el: any) => { const v = el.value.trim(); if (v)
                lib.clergy[el.dataset.rc] = v; });
            document.querySelectorAll('#libModalBody [data-doc]:checked').forEach((el: any) => lib.doctrines[el.dataset.doc] = el.value);
            try {
                lib.traits = G.TraitEditor.read($('libModalBody'));
                G.HumanRules.validateLibrary(lib, 'religion');
            }
            catch (err: any) {
                alert('词条无效：' + err.message);
                return;
            }
            if (!lib.names.faiths.length && !lib.names.suffix.length) {
                alert('至少填写教名或教名后缀');
                return;
            }
            if (l.builtin && !isNew) {
                const o = get(OVR, {});
                o[lib.id] = lib;
                if (!put(OVR, o)) return;
                close();
                render();
                return;
            }
            const prevCu = get(CUS, []);
            const cu = prevCu.filter((x: { id: string }) => x.id !== lib.id);
            cu.push(lib);
            if (!put(CUS, cu)) return;
            const sel = getSel() || all().map((x: { id: string }) => x.id);
            if (!sel.includes(lib.id))
                sel.push(lib.id);
            if (!put(SEL, sel)) {
                put(CUS, prevCu);
                return;
            }
            close();
            render();
        };
    }
    function bind() {
        $('relBack').onclick = () => { if (G.LibNav)
            G.LibNav(null);
        else
            $('relPage').hidden = true; if (G.Home && !$('home').hidden)
            G.Home.renderHome(); };
        $('relTabs').addEventListener('click', (e: any) => { const b = e.target.closest('[data-rtab]'); if (b) {
            tab = b.dataset.rtab;
            render();
        } });
        $('relGrid').addEventListener('change', (e: any) => { const c = e.target.closest('[data-rsel]'); if (!c)
            return; let sel = getSel() || all().map((l: any) => l.id); if (c.checked) {
            if (!sel.includes(c.dataset.rsel))
                sel.push(c.dataset.rsel);
        }
        else {
            if (sel.length <= 1) {
                c.checked = true;
                alert('至少选择一个宗教库');
                return;
            }
            sel = sel.filter((x: any) => x !== c.dataset.rsel);
        } put(SEL, sel); render(); });
        $('relGrid').addEventListener('click', (e: any) => {
            const b = e.target.closest('button');
            if (!b)
                return;
            const find = (id: string) => all().find((l: { id: string; label?: string }) => l.id === id);
            if (b.dataset.rview)
                view(find(b.dataset.rview));
            if (b.dataset.redit)
                edit(find(b.dataset.redit), false);
            if (b.dataset.rcopy) {
                const src = find(b.dataset.rcopy);
                if (!src) return;
                edit({ ...JSON.parse(JSON.stringify(src)), id: null, builtin: false, label: copyLabel(src.label) }, true);
            }
            if (b.dataset.rreset && confirm('恢复这个内置宗教库的默认内容？已推演的世界不受影响。')) {
                const o = get(OVR, {});
                delete o[b.dataset.rreset];
                if (put(OVR, o)) render();
            }
            if (b.dataset.rdel) {
                const id = b.dataset.rdel, sel = getSel() || all().map((l: any) => l.id);
                const refs = faithReferrers(id);
                if (refs.length) {
                    alert(`无法删除：以下物种引用了该宗教库（${refs.join('、')}）。请先在物种库中移除对应引用。`);
                    return;
                }
                if (sel.includes(id) && sel.length <= 1) {
                    alert('至少保留一个已选择的宗教库');
                    return;
                }
                if (!confirm('删除这个宗教库？已推演的世界不受影响（保存时已冻结快照）。'))
                    return;
                if ((builtin || []).some((l: any) => l.id === id)) {
                    const prevHid = get(HID, []);
                    const h = prevHid.slice();
                    if (!h.includes(id))
                        h.push(id);
                    if (!put(HID, h)) return;
                    const prevOvr = get(OVR, {});
                    const o = { ...prevOvr };
                    delete o[id];
                    put(OVR, o);
                    if (!put(SEL, sel.filter((x: any) => x !== id))) {
                        put(HID, prevHid);
                        put(OVR, prevOvr);
                        return;
                    }
                }
                else {
                    const prevCu = get(CUS, []);
                    if (!put(CUS, prevCu.filter((l: { id: string }) => l.id !== id))) return;
                    if (!put(SEL, sel.filter((x: string) => x !== id))) {
                        put(CUS, prevCu);
                        return;
                    }
                }
                render();
            }
        });
        $('relAll').onclick = () => { put(SEL, all().map((l: any) => l.id)); render(); };
        $('relNew').onclick = () => edit({ type: 'polytheist', spread: 'missionary', mode: 'fantasy', cats: ['agrarian'], names: {}, clergy: {}, doctrines: G.HumanRules.doctrineDefaults('polytheist') }, true);
        $('relExport').onclick = () => { const sel = getSel() || all().map((l: any) => l.id); const data = { schema: 'planet-religion-libraries-v1', libraries: all().filter((l: any) => sel.includes(l.id)).map(({ builtin: b, edited: e, ...l }: any) => l) }; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = '宗教库.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };
        $('relImport').onclick = () => $('relFile').click();
        $('relFile').onchange = async (e: any) => {
            const f = e.target.files[0];
            e.target.value = '';
            if (!f)
                return;
            try {
                const d = JSON.parse(await f.text()), arr = d.libraries || d;
                if (!Array.isArray(arr) || !arr.length || arr.some(l => !l || !l.names || !l.id))
                    throw new Error('文件里没有有效宗教库');
                const seen = new Set([
                    ...(builtin || window.RELIGION_LIBRARIES || []).map((l: { id: string }) => l.id),
                    ...all().map((l: { id: string }) => l.id)
                ]);
                for (const l of arr) {
                    if (seen.has(l.id))
                        throw new Error('库 ID 已存在：' + l.id + '；已存在的库不会被覆盖。可复制为自定义库或使用其他 ID。');
                    seen.add(l.id);
                    G.HumanRules.validateLibrary(l, 'religion');
                }
                const prevCu = get(CUS, []);
                const cu = prevCu.slice(), sel = getSel() || all().map((l: any) => l.id);
                for (const { builtin, edited, ...l } of arr) {
                    cu.push(l);
                    sel.push(l.id);
                }
                if (!put(CUS, cu)) return;
                if (!put(SEL, sel)) {
                    put(CUS, prevCu);
                    return;
                }
                render();
                alert(`已导入 ${arr.length} 个宗教库`);
            }
            catch (err: unknown) {
                alert('导入失败：' + (err instanceof Error ? err.message : String(err)));
            }
        };
    }
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bind) : bind();
    load().catch(console.warn);
    const deskApi = {
        kind: 'religion', title: '宗教库', unit: '个宗教库',
        note: '推演时按宗教发源地的文明匹配已启用的库；教义决定宗座与教区、异端的出现与镇压。内置库也可以改写或删除。',
        load: () => load(),
        list: () => all(),
        enabled: () => getSel() || all().map((l: any) => l.id),
        ensureEnabled: ensureFaithSelection,
        setEnabled(id: string, on: boolean) { return this.setMany([id],on); },
        setMany(ids: string[], on: boolean) {
            const sel = new Set<string>(this.enabled());
            for (const id of ids) {
                if (on) sel.add(id);
                else sel.delete(id);
            }
            put(SEL,[...sel]);
            return '';
        },
        filters: () => Object.entries(TYPES()),
        filterOf: (l: any) => l.type,
        row(l: any) { const nm = l.names || {}; return { tag: TYPES()[l.type] || l.type || '—', origin: (l.mode === 'fantasy' ? '架空' : '写实') + (l.builtin ? (l.edited ? ' · 已改' : '') : ' · 自建'), size: (SPREADS()[l.spread] || '').split(' · ')[0] || '—', sample: (nm.faiths || []).slice(0, 3).join('、'), symbol: l.symbol || '✦', color: l.color }; },
        meta: (l: any) => `${TYPES()[l.type] || ''} · ${(SPREADS()[l.spread] || '').split(' · ')[0]} · ${l.mode === 'fantasy' ? '架空' : '写实化名'} · ${l.builtin ? (l.edited ? '已改写' : '预设') : '自建'}`,
        detail: (l: any) => `<p class="lm-note ld-doc">${esc(docSummary(l))}</p>` + viewHtml(l),
        edit: (l: any) => edit(l, false),
        copy: (l: any) => edit({ ...JSON.parse(JSON.stringify(l)), id: null, builtin: false, label: copyLabel(l.label) }, true),
        create: () => $('relNew').onclick(null),
        canReset: (l: any) => l.builtin && l.edited,
        reset(l: any) { if (!confirm('恢复这个内置宗教库的默认内容？已推演的世界不受影响。'))
            return false; const o = get(OVR, {}); delete o[l.id]; return put(OVR, o); },
        canDelete: () => true,
        remove(l: any) {
            const id = l.id, sel = getSel() || all().map((x: any) => x.id);
            const refs = faithReferrers(id);
            if (refs.length) {
                alert(`无法删除：以下物种引用了该宗教库（${refs.join('、')}）。请先在物种库中移除对应引用。`);
                return false;
            }
            if (all().length <= 1 || (sel.includes(id) && sel.length <= 1)) {
                alert('至少保留一个宗教库');
                return false;
            }
            if (!confirm('删除这个宗教库？已推演的世界不受影响（保存时已冻结快照）。'))
                return false;
            if ((builtin || []).some((x: any) => x.id === id)) {
                const h = get(HID, []);
                if (!h.includes(id))
                    h.push(id);
                if (!put(HID, h)) return false;
                const o = get(OVR, {});
                delete o[id];
                put(OVR, o);
            }
            else if (!put(CUS, get(CUS, []).filter((x: any) => x.id !== id))) return false;
            put(SEL, sel.filter((x: any) => x !== id));
            return true;
        },
        hiddenCount: () => get(HID, []).length,
        restoreHidden() { put(HID, []); },
        importFile: () => $('relFile').click(),
        exportEnabled: () => $('relExport').onclick(null),
    };
    G.RelLib = { show, snapshot, selectedCount, load, desk: deskApi };
})(window);
