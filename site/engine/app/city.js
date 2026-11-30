/* 城市：点地图上的城市，打开新版城市生成器（src/town，TownView + town-worker）。
 * 世界 Worker 只读输出 town-input-v1（core/city-input.js）；关塞也用同一个生成器（fortInput：按驻军生成堡垒或关城）。 */
(function (G) {
    'use strict';
    const $ = id => document.getElementById(id);
    const TIER = { metropolis: '大都会', city: '城市', town: '城镇', site: '聚落' };
    const TYPE = { port: '海港', 'island-port': '岛港', 'lake-port': '湖港', 'river-city': '河港', oasis: '绿洲', market: '集镇' };
    const ERA = { preindustrial: '前工业时代', industrial: '早期工业时代', tribal: '部落时代', ancient: '古典时代', medieval: '中世纪', 'early-modern': '近代早期', contemporary: '当代' };
    let app = null, current = null, currentFort = null, currentLocation = null, pendingToken = 0;
    // 本文化库的组合词根与街道名（关塞布局页使用）
    function ownNaming(lib) {
        const CE = window.CultureExt, nlib = { id: lib.id, n: lib.n || { cities: lib.cities, rivers: lib.rivers, lakes: lib.lakes, mountains: lib.mountains, regions: lib.regions } };
        // 旧规则存档里，没填组合词根的自定义库被推演代入了内置通用字（安、宁、平、川、岚）：城内地名改按本库名称重组
        const legacyGeneric = lib.c && (lib.c.roots || []).join() === '安,宁,平,川,岚' && !(window.CITY_LIBRARIES || {})[lib.id];
        const base = legacyGeneric || !(lib.c && lib.c.roots && lib.c.roots.length) ? (CE ? CE.autoComposition(nlib) : { roots: [] }) : lib.c;
        const comp = { roots: (base.roots || []).slice(), prefixes: (base.prefixes || []).slice(), suffixes: (base.suffixes || []).slice() };
        if (!comp.roots.length)
            comp.roots = (lib.cities || lib.regions || ['无名']).slice(0, 40);
        if (!comp.prefixes.length && !comp.suffixes.length) {
            const a = CE ? CE.autoComposition(nlib) : null;
            comp.suffixes = a && a.suffixes.length ? a.suffixes.slice() : comp.roots.slice();
        }
        // 街道：库里有街道名单就用；内置库用它自带的街名；自定义库没填时，用本库的城名、地区名与词根加“街、路、大街、巷”
        const streets = builtin => {
            if (lib.streets && lib.streets.length >= 60)
                return lib.streets;
            const out = new Set(lib.streets || []);
            if (builtin && builtin.length)
                builtin.forEach(x => out.add(x));
            if (out.size < 60) {
                const stems = [...(lib.cities || []), ...(lib.regions || []), ...comp.roots].map(x => String(x).replace(/(城|镇|村|州|府|郡|平原|高原|盆地|地区)$/, '')).filter(Boolean);
                for (const end of ['街', '路', '大街', '巷'])
                    for (const st of stems)
                        out.add(st + end);
            }
            return [...out];
        };
        return { comp, streets };
    }
    // 关塞配方 → 关塞布局页输入
    function preparePayload(p, city, idx) {
        if (!p || !p.recipe)
            throw new Error('该地点没有可用的城市配方');
        const lib = p.lib || {}, libs = window.CITY_LIBRARIES || {};
        const sameCat = () => { const all = window.CULTURE_LIBRARIES || []; const b = all.find(l => l.cat === lib.cat && libs[l.id]); return b ? libs[b.id] : libs['realistic-00']; };
        const extra = libs[lib.id] || sameCat() || Object.values(libs)[0];
        const r = p.recipe;
        r.name = city ? city.name : r.name;
        if (r.harbor)
            r.harbor.name = r.name.slice(0, 3) + (r.harbor.kind === 'lake' ? '湖港' : '港');
        const lay = extra.cityLayout;
        r.culture = { ...r.culture, style: lay.architecture, cityLayout: { prototype: lay.prototype, architecture: lay.architecture, monumentTradition: lay.monumentTradition, materials: lay.materials } };
        const fill = (a, b) => (a && a.length ? a : b);
        // 城内地名只取本文化库：没填组合词根时拆本库名称重组；没填前缀与后缀时用本库名称的后半作后缀——不借用其他库，也不用内置通用字
        const own = ownNaming(lib), comp = own.comp;
        r.naming = { libraryId: lib.id || 'custom', composition: comp };
        const first = comp.roots[0] + (comp.suffixes[0] || '');
        r.namePool = { cities: fill(lib.cities, [first]), rivers: fill(lib.rivers, [comp.roots[0] + '河']), lakes: fill(lib.lakes, [comp.roots[0] + '湖']), mountains: fill(lib.mountains, [comp.roots[0] + '山']), regions: fill(lib.regions, [first]), streets: own.streets(libs[lib.id] && libs[lib.id].streets) };
        // 城内保存的改名
        const saved = idx !== undefined ? app.names['citylocal:' + idx] : null;
        if (saved)
            r.localNames = saved;
        const digest = String(app.worldKey()).replace(/[^\w-]/g, '_');
        return { schema: 'world-atlas-city-map-v1', gridDigest: digest, worldId: 'planet-' + digest, grid: p.grid, recipe: r, siteContext: p.site, ...(p.fortification ? { fortification: p.fortification } : {}) };
    }
    // 城图的布局设定（类型、形制、文化、结构、地形、第几版）按城存进世界存档：第一次生成就记下，下次打开还是这一版
    const townStore = key => ({
        get: () => { const v = app.names[key]; return v && typeof v === 'object' ? v : null; },
        set: v => { app.setRaw(key, v); },
    });
    // 人口组成：按城所在地区的人口快照（种族、文化、信仰的比例）
    async function townMix(c) {
        const d = app.data, m = await app.call('probe', { gx: c.x, gy: c.y, season: app.season || 0 });
        const p = m && (m.data || m), groups = p && p.human && p.human.groups;
        if (!groups || !groups.length)
            return { mixNote: '这一带没有人口快照，暂不能推算人口组成。' };
        const total = groups.reduce((a, g) => a + g.population, 0) || 1;
        const mix = (field, nameOf) => {
            const cnt = new Map();
            for (const g of groups)
                cnt.set(g[field], (cnt.get(g[field]) || 0) + g.population);
            return [...cnt].sort((a, b) => b[1] - a[1]).map(([id, n]) => [nameOf(id), n / total]);
        };
        const sp = d.species || [];
        return { mix: {
                species: mix('species', id => (sp[id] && (sp[id].name || sp[id].label)) || '未知'),
                culture: mix('culture', id => groups.find(g => g.culture === id)?.cultureName || (d.cultures[id] && d.cultures[id].name) || '早期文化'),
                religion: mix('religion', id => groups.find(g => g.religion === id)?.religionName || (d.religions[id] && d.religions[id].name) || '未归属宗教'),
            }, mixNote: `按城所在地区（${p.human.year < 0 ? '公元前' + -p.human.year : p.human.year} 年快照）的人口比例推算。` };
    }
    function fact(label, value, extra) { return `<div${extra ? ' class="x"' : ''}><dt>${label}</dt><dd>${value}</dd></div>`; }
    const fmtPop = n => n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 0 : 1) + ' 万' : n.toLocaleString('zh-CN');
    function openEmptySite(idx) {
        const d = app.data, c = d.cities[idx];
        if (!c)
            return;
        current = idx;
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        const k = c.country >= 0 ? d.countries[c.country] : null, pv = c.prov >= 0 ? d.provinces[c.prov] : null;
        const absorbed = G.FortLifecycle.linked(d.forts || [], idx, Infinity, false);
        const safe = x => String(x ?? '').replace(/[&<>"']/g, v => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[v]));
        const cu = c.civ >= 0 && d.cultures[c.civ] ? d.cultures[c.civ].name : '—', la = c.lang >= 0 && d.languages[c.lang] ? d.languages[c.lang].name : '—', re = c.rel >= 0 && d.religions[c.rel] ? d.religions[c.rel].name : '—';
        const f = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
        $('cityCard').innerHTML = `<button class="city-x" id="cityCardX" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="city-eyebrow">${safe(['无人聚落', TYPE[c.type], k ? k.name : '无国家统治'].filter(Boolean).join(' · '))}</p><h3 data-name-id="city:${idx}" title="双击改名">${safe(c.name)}</h3>
      <dl class="city-facts">${f('人口', fmtPop(c.pop))}${f('省份', pv ? `<span data-name-id="province:${c.prov}">${safe(pv.name)}</span>` : '—')}${absorbed.map(([fort, st]) => f('旧关沿革', `${safe(app.nameOf('fort:' + fort.id, fort.name))} · ${G.HistoryDate.label(fort.year)}建造，${G.HistoryDate.label(st.since)}并入已有聚落`)).join('')}${f('文明', safe(cu))}${f('语言', safe(la))}${f('宗教', safe(re))}</dl>
      <div class="row" style="gap:6px;margin-top:8px"><button class="chip" id="cityZoom">地图定位</button><button class="chip" id="cityFrom">从这里出发</button><button class="chip" id="cityTo">到这里去</button></div>`;
        {
            const el = $('cityCard');
            el.classList.add('has-vig');
            el.style.setProperty('--vig', `url("${new URL('app/ui/vig-city.webp', location.href).href}")`);
        } // 卡头插画
        $('cityCard').hidden = false;
        const zoomTo = () => app.map.flyTo(c.x, c.y, 10);
        zoomTo();
        $('cityCardX').onclick = close;
        $('cityZoom').onclick = zoomTo;
        $('cityFrom').onclick = () => app.routeFromCity && app.routeFromCity(idx, 0);
        $('cityTo').onclick = () => app.routeFromCity && app.routeFromCity(idx, 1);
        app.map.draw();
    }
    // ---------- 关塞布局页（iframe）：世界推演提供关塞输入 ----------
    let frame = null, frameReady = null, pendingIdx = null;
    function ensureFrame() {
        if (frame)
            return frameReady;
        const box = document.createElement('div');
        box.id = 'cityGenBox';
        box.className = 'citygen-box';
        box.hidden = true;
        box.innerHTML = '<div class="citygen-bar"><b id="cityGenTitle">城市</b><span id="cityGenSub"></span><span class="sp"></span><button class="btn ghost" id="cityGenRegen" title="换一个布局种子重新生成">重新生成</button><button class="btn ghost" id="cityGenLocate">在地图中定位</button><button class="city-x" id="cityGenClose" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><iframe id="cityGenFrame" title="关塞布局" src="citygen/index.html?embed=1"></iframe>';
        frame = box.querySelector('#cityGenFrame');
        frameReady = new Promise(res => { const on = e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data && e.data.type === 'citygen-ready') {
            window.removeEventListener('message', on);
            res();
        } }; window.addEventListener('message', on); });
        document.body.appendChild(box);
        $('cityGenClose').onclick = close;
        $('cityGenRegen').onclick = () => { const b = frame.contentWindow.document.getElementById('regenerate'); if (b)
            b.click(); };
        $('cityGenLocate').onclick = () => { if (currentLocation)
            app.map.flyTo(currentLocation.column, currentLocation.row, 10); };
        return frameReady;
    }
    async function cityLibraries() {
        if (!window.CULTURE_LIBRARIES && G.Home)
            await G.Home.loadBuiltin();
        if (!window.CITY_LIBRARIES)
            await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'city/city-libraries.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
    }
    const targetOrigin = () => location.origin === 'null' ? '*' : location.origin;
    function showFrame(payload, subtitle) {
        currentLocation = payload.recipe.location;
        $('cityGenBox').hidden = false;
        document.body.classList.add('city-open');
        $('cityGenTitle').textContent = payload.recipe.name;
        $('cityGenSub').textContent = subtitle;
        app.map.draw();
        frame.contentWindow.postMessage({ type: 'planet-city', payload, label: subtitle }, targetOrigin());
    }
    function open(idx) {
        const d = app.data, c = d && d.cities[idx];
        if (!c)
            return;
        G.Person?.hide();
        G.MilitaryMap?.hide();
        if (c.pop === 0) {
            close();
            openEmptySite(idx);
            return;
        }
        const t0 = performance.now();
        ++pendingToken;
        current = idx;
        currentFort = null;
        currentLocation = { column: c.x, row: c.y };
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        const k = c.country >= 0 ? d.countries[c.country] : null, pv = c.prov >= 0 ? d.provinces[c.prov] : null, role = c.capital !== undefined ? '首都' : c.seat !== undefined ? '省会' : TIER[c.tier] || '城镇';
        const nm = (arr, i) => (i >= 0 && arr && arr[i] ? arr[i].name : '—');
        const facts = [['人口', fmtPop(c.pop)], ['等级', TIER[c.tier] || ''], ['国家', k ? k.name : '无国家统治'], ['省份', pv ? pv.name : '—'], ['文明', nm(d.cultures, c.civ)], ['语言', nm(d.languages, c.lang)], ['宗教', nm(d.religions, c.rel)], ['时代', ERA[d.stats.era] || d.stats.eraLabel || '']];
        document.body.classList.add('city-open');
        G.TownView.open({ host: app, idx, t0, eyebrow: [role, TYPE[c.type] || '', k ? k.name : '无国家统治'].filter(Boolean).join(' · '), eyebrowParts: [role, TYPE[c.type] || '', k ? k.name : '无国家统治'], riverPort: c.type === 'river-city' ? TYPE[c.type] : '', title: c.name, facts, population: c.pop,
            store: townStore('town:c:' + idx), tagKey: 'c:' + idx, extra: () => townMix(c),
            onClose: () => { if (current === idx)
                close(); }, onLocate: () => app.map.flyTo(c.x, c.y, 10),
            onRoute: slot => { close(); if (app.routeFromCity)
                app.routeFromCity(idx, slot); } });
        app.map.draw();
    }
    function lastActiveYear(fort, year) {
        let result = null;
        for (let i = 0; i < fort.statusLog.length; i++) {
            const entry = fort.statusLog[i];
            if (entry[0] > year)
                break;
            if (entry[1] !== 'active')
                continue;
            const next = fort.statusLog[i + 1];
            const end = next ? next[0] - 1 : year;
            const value = Math.min(year, end);
            if (value >= entry[0])
                result = value;
        }
        return result;
    }
    function fortCard(fort, year, token) {
        const info = app.fortInfo(fort, year), safe = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const previous = lastActiveYear(fort, year);
        const box = $('cityCard');
        box.innerHTML = `<button class="city-x" id="cityCardX" title="关闭">×</button><p class="city-eyebrow">关塞沿革</p><h3>${safe(info.title)}</h3><dl class="city-facts">${info.rows.map(([a, b]) => fact(safe(a), safe(b))).join('')}</dl><div class="row" style="gap:6px;margin-top:8px"><button class="chip" id="cityZoom">地图定位</button>${previous !== null ? '<button class="chip" id="fortPrevious">查看撤守前布局</button>' : ''}</div>`;
        box.classList.add('has-vig');
        box.style.setProperty('--vig', `url("${new URL('app/ui/vig-fort.webp', location.href).href}")`);
        box.hidden = false;
        $('cityCardX').onclick = close;
        $('cityZoom').onclick = () => app.map.flyTo(fort.x, fort.y, 10);
        if (previous !== null)
            $('fortPrevious').onclick = () => { if (token === pendingToken)
                openFort(fort, previous); };
        app.map.draw();
    }
    async function openFort(fort, year = Infinity) {
        const state = G.FortLifecycle.at(fort, year);
        if (!state) {
            app.toast('该年份关塞尚未建成');
            return;
        }
        G.Person?.hide();
        G.MilitaryMap?.hide();
        const token = ++pendingToken;
        current = null;
        currentFort = fort;
        pendingIdx = null;
        currentLocation = { column: fort.x, row: fort.y };
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        document.body.classList.remove('city-open');
        if (state.status === 'inactive' || state.status === 'abandoned') {
            fortCard(fort, year, token);
            return;
        }
        // 驻守中（或已转为聚落）的关塞：用新的城市生成器画出堡垒、关城或聚落
        if (G.TownView) {
            const info = app.fortInfo(fort, year);
            document.body.classList.add('city-open');
            G.TownView.open({ host: app, idx: -1, t0: performance.now(), nameId: 'fort:' + fort.id, store: townStore('town:f:' + fort.id + (Number.isFinite(year) ? ':' + year : '')), tagKey: 'f:' + fort.id,
                inputType: 'fortInput', inputArgs: Number.isFinite(year) ? { fortId: fort.id, year } : { fortId: fort.id },
                eyebrow: ['关塞', G.FortLifecycle.label(fort, year)].filter(Boolean).join(' · '), title: info.title, facts: info.rows,
                onClose: () => { if (currentFort === fort)
                    close(); }, onLocate: () => app.map.flyTo(fort.x, fort.y, 10) });
            app.map.draw();
            return;
        }
        try {
            await ensureFrame();
            if (token !== pendingToken)
                return;
            await cityLibraries();
            if (token !== pendingToken)
                return;
            const request = { fortId: fort.id };
            if (Number.isFinite(year))
                request.year = year;
            const response = await app.call('fortSite', request);
            if (token !== pendingToken)
                return;
            const p = response.data;
            if (!p || !p.fortification)
                throw new Error('该关塞没有可用配方');
            const payload = preparePayload(p);
            if (token !== pendingToken)
                return;
            const m = p.fortification, status = G.FortLifecycle.label(fort, year), subtitle = m.status === 'settlement' ? `${G.HistoryDate.label(m.year)} · ${status} · ${payload.recipe.population.estimate.toLocaleString('zh-CN')} 位居民` : `${G.HistoryDate.label(m.year)} · ${status} · ${m.guards.toLocaleString('zh-CN')} 人驻守`;
            showFrame(payload, subtitle);
        }
        catch (e) {
            if (token === pendingToken)
                app.toast('关塞打开失败：' + e.message);
        }
    }
    function close() {
        ++pendingToken;
        current = null;
        currentFort = null;
        currentLocation = null;
        pendingIdx = null;
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        document.body.classList.remove('city-open');
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        app.map.draw();
    }
    function init(a) {
        app = a;
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && (current !== null || currentFort !== null) && !document.querySelector('.name-editor') && !document.body.classList.contains('ev-openTown'))
            close(); });
    }
    G.City = { init, open, openFort, close, get current() { return current; }, refresh() { if (current !== null && G.TownView && G.TownView.isOpen) {
            const h = document.querySelector('#townBox .town-name');
            if (h)
                h.textContent = app.data.cities[current].name;
        } } };
})(window);
