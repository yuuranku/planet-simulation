/* 主程序：推演调度、图层面板、图例、搜索、工具、信息 */
(function (G) {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const fmtPop = n => n >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + ' 亿' : n >= 1e4 ? Math.round(n / 1e4) + ' 万' : String(Math.round(n));
    const SEASONS = ['春分', '夏至', '秋分', '冬至'];
    const SEASON_OVERLAYS = [['wind', '风向'], ['pressure', '气压'], ['currents', '冷暖洋流'], ['srivers', '季节河流']];
    const TOPICS = {
        geo: [['terrain', '地形与水系'], ['compo', '综合地图'], ['koppen', '柯本气候分类'], ['biome', '生物群系'], ['soil', '土壤分析'], ['basin', '水文流域'], ['agri', '农业潜力'], ['habit', '宜居度'], ['veg', '植被覆盖'], ['magic', '魔法之风']],
        human: [['pop', '人口分布'], ['species', '种族分布'], ['culture', '文明影响范围'], ['language', '语言影响范围'], ['religion', '宗教影响范围'], ['country', '国家疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['province', '省份疆域'], ['dejure', '法理疆域'], ['poi', '兴趣点地图']]
    };
    const TOPIC_NAME = Object.fromEntries([...TOPICS.geo, ...TOPICS.human, ['heritage', '兴趣点地图'], ['sprecip', '季节降水'], ['stemp', '季节气温'], ['smonsoon', '季风风场'], ['scurrent', '洋流与沿岸气温'], ['plates', '板块构造']]);
    const AUX = [['elev', '高程'], ['depth', '海深'], ['grid', '经纬线'], ['coast', '海岸与等高线'], ['lakes', '湖泊'], ['snow', '积雪与海冰（估计）'], ['landform', '地貌符号'], ['frost', '冻土潜势'], ['polar', '极圈与极点'], ['rivers', '河流'], ['names', '地理名称（山脉、湖海、河流）'], ['cities', '城市聚落'], ['roads', '交通网络'], ['borders', '国界与国名'], ['nominal', '名义势力范围'], ['works', '重大工程'], ['wonders', '奇观'], ['naturals', '自然胜景']];
    const app = {
        data: null, tab: 'geo', topics: { geo: 'terrain', human: 'country', season: 'sprecip', plates: 'plates' }, season: 0,
        aux: { elev: true, depth: true, grid: false, coast: true, lakes: true, snow: true, landform: true, style: (() => { try {
                return localStorage.getItem('planet-map-style') || 'default';
            }
            catch (e) {
                return 'default';
            } })(), frost: false, polar: true, rivers: true, names: true, cities: true, roads: true, borders: false, nominal: false, works: true, wonders: true, naturals: true,
            // 综合地图的人文叠图：叠哪一张人文图、不透明度（0 只看地理；拉满时地理底色褪成灰度，人文颜色盖在上面）
            hum: (() => { try {
                return localStorage.getItem('planet-compo-hum') || 'country';
            }
            catch (e) {
                return 'country';
            } })(), humA: (() => { try {
                const v = parseFloat(localStorage.getItem('planet-compo-huma'));
                return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
            }
            catch (e) {
                return 0;
            } })() },
        sx: { wind: false, pressure: false, currents: false, srivers: true },
        tool: null, hover: true, state: null, thumbs: {},
        topic() { return this.topics[this.tab]; },
        auxObj() { const a = this.aux; return { magicMode: this.magic?.mode, naturals: a.naturals, elev: a.elev, depth: a.depth, lakes: a.lakes, snow: a.snow, frost: a.frost, landform: a.landform, style: a.style, coast: a.coast, borders: a.borders, nominal: a.nominal, gray: !!a.gray, djRoot: !!this.djRoot, hum: a.hum, humA: this.topic() === 'compo' ? a.humA : 0, dpr: Math.min(3, window.devicePixelRatio || 1) }; }
    };
    G.app = app;
    app.magicCommand = key => G.MagicMap.command(app, key, pick);
    // ---------- 专题注记文字：类别名 + 小字说明 + 注记颜色（取该类配色加深）+ 可改名的对象 ----------
    const BINS = {
        pop: [['人烟稀少'], ['人口稀疏'], ['人口中等'], ['人口稠密'], ['人口密集']],
        agri: [['不宜农耕', '低于 20 分'], ['农业潜力低', '20–45 分'], ['农业潜力中等', '45–70 分'], ['农业潜力高', '70 分及以上']],
        habit: [['不宜居', '低于 20 分'], ['宜居度低', '20–45 分'], ['宜居度中等', '45–70 分'], ['宜居度高', '70 分及以上']],
        veg: [['低覆盖地表', '覆盖低于 25%'], ['植被稀疏', '25–50%'], ['植被中等', '50–75%'], ['植被茂密', '覆盖 ≥ 75%']],
        govern: [['直接治理', '朝廷直辖'], ['间接治理', '委托地方'], ['名义统治', '宣称而难以控制']]
    };
    const BIN_INK = { pop: ['#7a6a52', '#8a6a3a', '#9a5a2a', '#8a2f24', '#5a1430'], agri: ['#7a6a52', '#7a6a2a', '#4f6a2a', '#1f5a32'], habit: ['#7a6a52', '#8a5a2a', '#6a6a2a', '#1f6a52'], veg: ['#7a6a52', '#7a6a3a', '#3f6a2f', '#1f5a32'], govern: ['#3f3a36', '#5a524a', '#7a6e62'] };
    const hexInk = (h, k = 0.5) => { const n = parseInt(h.slice(1), 16); return `rgb(${Math.round((n >> 16 & 255) * k)},${Math.round((n >> 8 & 255) * k)},${Math.round((n & 255) * k)})`; };
    const palInk = (arr, i, k = 0.5) => arr && arr.length >= i * 3 + 3 ? `rgb(${Math.round(arr[i * 3] * k)},${Math.round(arr[i * 3 + 1] * k)},${Math.round(arr[i * 3 + 2] * k)})` : null;
    const fmtDensity = n => n === 0 ? '0' : n < 0.001 ? n.toPrecision(2) : String(Number(n.toPrecision(3)));
    const populationRange = (category, stats) => {
        if (stats.populationDensityUniform)
            return `约 ${fmtDensity(stats.populationDensityMean)} 人/km²`;
        const limits = stats.populationDensityBreaks.map(fmtDensity);
        return (category === 0 ? `≤ ${limits[0]}` : category === 4 ? `≥ ${limits[3]}` : `${limits[category - 1]}–${limits[category]}`) + ' 人/km²';
    };
    const cultureOwner = (d, c) => d.species.find(s => s.id === c.species)?.label || '未指定种族';
    const topicKinds = { country: '国家', province: '省份', culture: '文明', language: '语言', religion: '宗教', species: '种族' };
    const topicKind = topic => topic === 'govern' || topic === 'system' ? 'country' : topic;
    const topicItems = (d, kind) => kind === 'species' ? d.species : (d.mapTables[NAME_SRC[kind]] || d[NAME_SRC[kind]]);
    // 法定身份取自国家本身，地图上的地方分布（含独立重摇）与历史人口构成分别展示。
    function countryFacts(d, k) {
        const culture = d.cultures[k.civ] || d.cultures[k.culture], liege = d.countries[k.liege];
        const regime = k.regimeOverride ? G.AdminSys.regimeName(k.regimeOverride) : k.formLabel;
        return {
            identity: [['简称', k.short || k.name], ['首都', d.cities[k.capital]?.name || '未设首都'],
                ['主体文明', culture ? culture.name + ' · ' + cultureOwner(d, culture) : '未指定'],
                ['官方语言', d.languages[k.language]?.name || '未指定'], ['国教', d.religions[k.religion]?.name || '无国教']],
            polity: [['政体', regime || '未指定'], ['宗主关系', liege ? '宗主国 · ' + liege.name : '独立']]
        };
    }
    const factsList = rows => `<dl class="kv">${rows.map(([k,v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    function countryProfile(d, k) {
        const {identity, polity} = countryFacts(d, k);
        const facts = [...identity, ...polity, ['行政制度', G.AdminSys.NAME[G.AdminSys.mapClass(k)]]];
        const subjects = d.countries.filter(c => d.countries[c.liege] === k);
        if (subjects.length) facts.push(['附庸国', subjects.map(c => c.name).join('、')]);
        return factsList(facts);
    }
    app.dejureName = o => app.noPrefix && o.aliasBare ? o.aliasBare : app.noPrefix && o.bare ? o.bare + o.suffix : o.name; // 直属头衔（分治后旧帝国的余部称“西×”）
    app.dejureRootName = o => app.noPrefix && o.bare ? o.bare + o.suffix : o.rootName || o.name; // 按法统看：本名
    app.zoneText = (t, z) => {
        const d = app.data, pal = d.pal, c = z.c;
        if (t === 'species') {
            const o = d.species[c];
            return o ? [o.label, '', palInk(pal.species, c, 0.45)] : [];
        }
        if (t === 'culture') {
            const o = d.mapTables.cultures[c];
            return o ? [o.name, d.species.length > 1 ? cultureOwner(d, o) : '', palInk(pal.culture, c, 0.45), 'culture:' + c] : [];
        }
        if (t === 'language') {
            const o = d.mapTables.languages[c];
            return o ? [o.name, '', palInk(pal.language, c, 0.45), 'language:' + c] : [];
        }
        if (t === 'religion') {
            const o = d.mapTables.religions[c];
            return o ? [o.name, '', palInk(pal.religion, c, 0.45), 'religion:' + c] : [];
        }
        if (t === 'dejure') {
            const o = (d.dejure || [])[c];
            return o ? [app.djRoot ? app.dejureRootName(o) : app.dejureName(o), '', palInk(pal.dejure, c, o.rank === 'e' ? 0.38 : 0.45)] : [];
        }
        if (t === 'system' && G.AdminSys) {
            const k = G.AdminSys.ORDER[c], col = G.AdminSys.COL[k];
            return k ? [G.AdminSys.NAME[k], '', col ? `rgb(${col.map(v => Math.round(v * 0.55)).join(',')})` : null] : [];
        }
        if (t === 'koppen') {
            const k = d.koppenTypes[c];
            return k ? [k[1], k[0], hexInk(k[2], 0.48)] : [];
        }
        if (t === 'biome') {
            const k = d.biomeTypes[c];
            return k ? [k[0], '', hexInk(k[1], 0.45)] : [];
        }
        if (t === 'soil') {
            const k = G.Soil.TYPES[c];
            return k ? [k[1], '', hexInk(k[2], c === 1 || c === 6 || c === 11 ? 0.42 : 0.5)] : [];
        }
        if (t === 'basin') {
            const preview = G.Studio?.terrainPreview, r = (preview?.riverNames || d.riverNames)[z.ri];
            return r ? [r.name + '流域', '', palInk(preview?.basinPalette || pal.basin, c, 0.45), 'river:' + z.ri] : [];
        }
        const b = BINS[t];
        if (b && b[c])
            return [b[c][0], t === 'pop' ? populationRange(c, d.stats) : b[c][1], BIN_INK[t][c]];
        return [];
    };
    // ---------- 辅助图层按专题记忆：地形图默认全开，国家专题默认显示城市，其余专题默认关闭这些辅助项，打开后各专题分别记住 ----------
    const TOPIC_AUX = ['cities', 'roads', 'names', 'borders', 'landform', 'snow', 'rivers', 'works', 'wonders', 'naturals'];
    const auxDefault = t => {
      const physical = t === 'terrain' || t === 'compo';
      const analytic = G.Render.analyticalTopics.has(t);
      const isPoi = t === 'poi' || t === 'heritage';
      return { cities: physical || t === 'country', roads: physical, names: physical, borders: false,
        landform: !analytic, snow: !analytic, rivers: !analytic || t === 'basin',
        works: physical || t === 'country' || isPoi,
        wonders: t === 'compo' || t === 'country' || isPoi,
        naturals: t === 'terrain' || t === 'compo' || isPoi };
    };
    app.auxForTopic = t => t === app._auxTopic ? app.aux : app.auxMem[t] || auxDefault(t);
    const weatherTopics = new Set(['sprecip', 'stemp', 'smonsoon', 'scurrent']);
    const weatherSettings = new Map();
    const usesWeatherOverlays = t => weatherTopics.has(t);
    const allowsWeatherOverlay = (topic, key) => weatherTopics.has(topic) && (topic === 'scurrent' ? key === 'currents' : key !== 'currents');
    app.weatherForTopic = t => t === app._auxTopic ? app.sx : weatherSettings.get(t) || {
      wind: t === 'smonsoon', currents: t === 'scurrent', pressure: false, srivers: t === 'sprecip' || t === 'stemp'
    };
    app.auxMem = {};
    app._auxTopic = 'terrain';
    app.syncAux = () => {
        if (document.body.classList.contains('tl-on'))
            return; // 历史时间线期间由时间线自己管辅助图层，退出时原样恢复
        const t = app.topic();
        if (t === app._auxTopic)
            return;
        const m = app.auxMem[app._auxTopic] = {};
        for (const k of TOPIC_AUX)
            m[k] = app.aux[k];
        Object.assign(app.aux, app.auxMem[t] || auxDefault(t));
        if (usesWeatherOverlays(app._auxTopic)) weatherSettings.set(app._auxTopic, { ...app.sx });
        if (usesWeatherOverlays(t)) app.sx = { ...app.weatherForTopic(t) };
        app._auxTopic = t;
    };
    // ---------- 名称：任何地名、国名、自然名都可双击改名（按世界保存） ----------
    app.names = {};
    app.people = [];
    app.savePeople = async () => { const rec = await saveWorld(); if (!rec || !app._lastSaveSucceeded)
        throw new Error('人物未写入本机存档，请导出世界文件保存'); return rec; };
    const NAME_SRC = { country: 'countries', province: 'provinces', city: 'cities', label: 'labels', river: 'riverNames', tribe: 'tribes', jimi: 'jimis', plate: 'plates', culture: 'cultures', language: 'languages', religion: 'religions' };
    function objOf(id) {
        const idx = id.indexOf(':');
        if (idx < 0 || !app.data) return null;
        const k = id.slice(0, idx), v = id.slice(idx + 1);
        if (k === 'wonder') return (app.data.wonders || []).find(x => x.id === v) || null;
        if (k === 'work') return (app.data.works || []).find(x => x.id === v) || null;
        if (k === 'natural') return (app.data.naturals || []).find(x => x.id === v) || null;
        const arr = app.data[NAME_SRC[k]];
        return arr ? arr[+v] : null;
    }
    app.nameOf = (id, def) => app.names[id] || def;
    function applyNames() {
        for (const [id, v] of Object.entries(app.names)) {
            if (id === 'world' || fixedEarthName(id))
                continue;
            const o = objOf(id);
            if (o) {
                if (o._orig === undefined)
                    o._orig = o.name;
                o.name = v;
            }
        }
    }
    // ---------- 关闭国号前缀（人文图与历史图共用）：后唐帝国 → 唐帝国；改过名的国家照用你起的名字 ----------
    app.noPrefix = (() => { try {
        return localStorage.getItem('planet-no-prefix') === '1';
    }
    catch (e) {
        return false;
    } })();
    function applyPrefix() {
        const d = app.data;
        if (!d || !d.countries)
            return;
        d.countries.forEach((k, i) => {
            if (k._s0 === undefined) {
                k._s0 = k.short;
                k._n0 = k._orig !== undefined ? k._orig : k.name;
            }
            const strip = app.noPrefix && k.bare && k.bare !== k._s0 && String(k._n0).startsWith(k._s0);
            const gen = strip ? k.bare + String(k._n0).slice(k._s0.length) : k._n0;
            k.short = strip ? k.bare : k._s0;
            if (k._orig !== undefined)
                k._orig = gen;
            if (!app.names['country:' + i])
                k.name = gen;
        });
    }
    app.setNoPrefix = v => {
        app.noPrefix = !!v;
        try {
            localStorage.setItem('planet-no-prefix', app.noPrefix ? '1' : '0');
        }
        catch (e) { /* */ }
        applyPrefix();
        if (!app.data)
            return;
        buildIndex();
        renderLegend();
        renderInfo();
        if (!$('layerPanel').hidden)
            renderPanel();
        map.draw();
        globeSent = false;
        if (G.Timeline && G.Timeline.prefixChanged)
            G.Timeline.prefixChanged();
        toast(app.noPrefix ? '已关闭国号前缀：后唐帝国显示为唐帝国' : '已恢复国号前缀', 2200);
    };
    const fixedEarthName = id => app.isBuiltinEarth() && /^(plate|river|label|lake):/.test(id);
    function setName(id, value) {
        if (fixedEarthName(id)) return;
        value = (value || '').trim();
        if (id === 'world') {
            if (value)
                app.names.world = value;
            else
                delete app.names.world;
            $('worldName').textContent = app.names.world || (app.data.stats.worldName + '星');
        }
        else {
            const o = objOf(id);
            if (!o)
                return;
            if (o._orig === undefined)
                o._orig = o.name;
            if (value && value !== o._orig) {
                app.names[id] = value;
                o.name = value;
            }
            else {
                delete app.names[id];
                o.name = o._orig;
            }
        }
        applyPrefix();
        buildIndex();
        renderLegend();
        renderInfo();
        map.draw();
        saveWorld();
        globeSent = false;
        if (G.City)
            G.City.refresh();
    }
    let nameEditor = null;
    app.objName = id => { if (id === 'world')
        return $('worldName').textContent; const o = objOf(id); return o ? o.name : null; };
    app.worldKey = () => G.Config.encode(app.state);
    app.isBuiltinEarth = () => app.state?.earthReference === true;
    app.setRaw = (id, v) => { if (!fixedEarthName(id)) { app.names[id] = v; saveWorld(); } };
    app.editName = (current, cx, cy, onSave) => {
        if (nameEditor)
            nameEditor.remove();
        const box = document.createElement('div');
        box.className = 'name-editor';
        box.innerHTML = `<input value="${(current || '').replace(/"/g, '&quot;')}" maxlength="40"><small>回车保存 · Esc 取消</small>`;
        document.body.appendChild(box);
        nameEditor = box;
        box.style.left = Math.max(8, Math.min(innerWidth - 260, cx - 120)) + 'px';
        box.style.top = Math.max(8, Math.min(innerHeight - 80, cy - 22)) + 'px';
        const inp = box.querySelector('input');
        inp.focus();
        inp.select();
        let done = false;
        const finish = ok => { if (done)
            return; done = true; const v = inp.value.trim(); box.remove(); nameEditor = null; if (ok && v && v !== current)
            onSave(v); };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter')
            finish(true); if (e.key === 'Escape')
            finish(false); e.stopPropagation(); });
        inp.addEventListener('blur', () => finish(true));
    };
    app.onRename = (id, current, cx, cy) => {
        if (fixedEarthName(id)) { toast('这个名称属于实测底图'); return; }
        if (id && id.startsWith('custom:') && G.Inscribe) {
            G.Inscribe.openFor(id.slice(7));
            return;
        }
        if (nameEditor)
            nameEditor.remove();
        const box = document.createElement('div');
        box.className = 'name-editor';
        box.innerHTML = `<input value="${(current || '').replace(/"/g, '&quot;')}" maxlength="40"><small>回车保存 · Esc 取消 · 清空恢复原名</small>`;
        document.body.appendChild(box);
        nameEditor = box;
        box.style.left = Math.max(8, Math.min(innerWidth - 260, cx - 120)) + 'px';
        box.style.top = Math.max(8, Math.min(innerHeight - 80, cy - 22)) + 'px';
        const inp = box.querySelector('input');
        inp.focus();
        inp.select();
        let done = false;
        const finish = ok => { if (done)
            return; done = true; if (ok)
            setName(id, inp.value); box.remove(); nameEditor = null; };
        inp.addEventListener('keydown', e => { if (e.key === 'Enter')
            finish(true); if (e.key === 'Escape')
            finish(false); e.stopPropagation(); });
        inp.addEventListener('blur', () => finish(true));
    };
    document.addEventListener('dblclick', e => { const el = e.target.closest('[data-name-id]'); if (!el || !app.data)
        return; e.preventDefault(); const id = el.dataset.nameId; const cur = id === 'world' ? $('worldName').textContent : (objOf(id) || {}).name; app.onRename(id, cur, e.clientX, e.clientY); });
    // ---------- Worker ----------
    let worker = null, seq = 0;
    const pending = new Map();
    function startWorker() {
        worker = new Worker('core/worker.js?build=170-2');
        worker.onmessage = e => onMsg(e.data);
        worker.onerror = e => {
            const error = new Error('推演线程失败：' + e.message);
            for (const request of pending.values())
                request.reject(error);
            pending.clear();
            if (pendingGeneration)
                generationFailed(error, true);
            else
                toast(error.message, 9000);
        };
    }
    function post(m) { worker.postMessage(m); }
    function call(type, payload) {
        const id = ++seq;
        const promise = new Promise((resolve, reject) => { pending.set(id, { resolve, reject, type }); try {
            post({ type, id, ...payload });
        }
        catch (error) {
            pending.delete(id);
            reject(error);
        } });
        return Object.assign(promise, { requestId: id });
    }
    app.call = call;
    app.cancelHistory = id => {
        const request = pending.get(id);
        if (!request || request.type !== 'history')
            return;
        pending.delete(id);
        try {
            post({ type: 'historyCancel', id });
        }
        catch (_) { /* Worker 已不可用 */ }
        request.reject(new DOMException('历史加载已取消', 'AbortError'));
    };
    app.generatePerson = async (request) => {
        const worldKey = app.worldKey();
        if (request.worldKey !== worldKey)
            throw new Error('人物请求不属于当前世界。');
        const response = await call('personGenerate', { request });
        if (app.worldKey() !== worldKey)
            throw new Error('生成期间已切换世界，请在当前世界重新生成人物。');
        return G.Life.validateRecord(response.data, worldKey);
    };
    function onMsg(m) {
        if (m.type === 'progress')
            return onProgress(m);
        if (m.type === 'terrainPreview') {
            if (!pendingGeneration || !(pendingGeneration.opts && pendingGeneration.opts.creationBuild))
                return;
            const canvas = $('terrainPreview');
            canvas.width = m.width;
            canvas.height = m.height;
            canvas.getContext('2d').putImageData(new ImageData(m.pixels, m.width, m.height), 0, 0);
            $('terrainPreviewWrap').hidden = false;
            $('spinGlobe').hidden = true;
            $('progress').querySelector('.progress-card').classList.add('has-terrain-preview');
            return;
        }
        if (m.type === 'creationProgress') {
            if (G.Studio)
                G.Studio.progress(m);
            return;
        }
        if (m.type === 'histProgress')
            return G.Timeline && G.Timeline.progress(m);
        if (m.type === 'historyStart' || m.type === 'historyChunk') {
            const request = pending.get(m.id);
            if (!request || request.type !== 'history')
                return;
            try {
                if (m.type === 'historyStart')
                    request.history = m.data;
                else
                    for (const item of m.data)
                        request.history.military[m.key].push(item);
                post({ type: 'historyNext', id: m.id });
            }
            catch (error) {
                pending.delete(m.id);
                try {
                    post({ type: 'historyCancel', id: m.id });
                }
                catch (_) { /* Worker 已不可用 */ }
                request.reject(error);
            }
            return;
        }
        if (m.type === 'ready')
            return onReady(m);
        if (m.type === 'overlays')
            return onOverlays(m);
        if (m.type === 'strip' || m.type === 'stripEnd' || m.type === 'frame') {
            const tile = pending.get(m.id);
            if (tile?.onPixels) {
                try {
                    if (m.buf)
                        tile.onPixels(m);
                    if (m.type === 'stripEnd' || (m.type === 'frame' && !m.preview)) {
                        pending.delete(m.id);
                        tile.resolve();
                    }
                }
                catch (error) {
                    pending.delete(m.id);
                    tile.reject(error);
                    post({ type: 'cancelRender', id: m.id });
                }
                return;
            }
        }
        if (m.type === 'contoursFine') {
            if (app.data) {
                app.data.contoursFine = m.contours;
                if (map.paths) {
                    map.paths.cont.fine = null;
                    map.draw();
                }
            }
            return;
        }
        if (m.type === 'error') {
            const request = pending.get(m.id);
            if (!request && m.requestType === 'history')
                return; // 已取消的请求可能仍在 Worker 中完成
            if (request) {
                pending.delete(m.id);
                const error = new Error(m.message);
                if (m.provinceSeat)
                    error.provinceSeat = m.provinceSeat;
                request.reject(error);
                if (m.provinceSeat && m.requestType === 'creationPrepareCurrent')
                    return;
            }
            if (m.requestType === 'generate' && pendingGeneration) {
                console.error(m.stack || m.message);
                generationFailed(new Error(m.message));
                return;
            }
            // 只重置本图没算完：推演内核已把这张图放回原来的版本，地图保持原样
            if (m.requestType === 'soloReroll' && pendingGeneration) {
                console.error(m.stack || m.message);
                pendingGeneration = null;
                G.Home.setJob(null);
                $('progress').hidden = true;
                toast('这张图没能重摇成功，地图保持原样：' + m.message, 8000);
                return;
            }
            // 人物条件和地貌选址错误由对应表单呈现，不应误报为整个世界推演失败。
            if (request && (m.requestType === 'personGenerate' || m.requestType === 'creationMagicPreview'))
                return;
            console.error(m.stack || m.message);
            if (request && m.requestType?.startsWith('creation'))
                return;
            toast('推演出错：' + m.message.split('\n')[0]);
            return;
        }
        const r = pending.get(m.id);
        if (r) {
            pending.delete(m.id);
            if (m.type === 'history' && m.done)
                m.data = r.history;
            r.resolve(m);
        }
    }
    app.render = function (req, onPixels) {
        const id = ++seq;
        const p = new Promise((resolve, reject) => pending.set(id, { resolve, reject, onPixels }));
        post({ type: 'render', id, req });
        const out = onPixels ? p : p.then(async (m) => {
            const img = new ImageData(new Uint8ClampedArray(m.buf.buffer || m.buf), req.w, req.h);
            let result;
            if (window.createImageBitmap && !req.surfaceMask)
                result = await createImageBitmap(img);
            else {
                result = document.createElement('canvas');
                result.width = req.w;
                result.height = req.h;
                result.getContext('2d').putImageData(img, 0, 0);
            }
            if (m.mask) {
                const c = document.createElement('canvas');
                c.width = req.w;
                c.height = req.h;
                c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.mask.buffer || m.mask), req.w, req.h), 0, 0);
                result.surfaceMask = c;
            }
            return result;
        });
        return Object.assign(out, { renderId: id });
    };
    app.cancelRender = function (id) { const request = pending.get(id); if (request) {
        pending.delete(id);
        request.reject(new DOMException('渲染已取消', 'AbortError'));
    } post({ type: 'cancelRender', id }); };
    // ---------- 推演 ----------
    const STAGES = ['板块漂移', '大陆核心', '板块边界', '地壳均衡', '山脉细节', '水力侵蚀', '四季气候', '气候分类', '水系汇流', '河流流量', '流域划分', '河道描绘', '文明', '等高线与气象场'];
    // 加载大标题：趣味说法（按当前阶段切换）；下方小字是实际正在计算的内容
    const FUN = [
        [/板块|大陆核心|地壳/, ['正在揉捏大陆的形状', '正在把地壳推来推去', '正在等大陆慢慢漂开']],
        [/山脉|侵蚀/, ['正在雕刻山脊与峡谷', '正在让雨水慢慢磨平山棱']],
        [/气候|季/, ['正在给星球安排四季', '正在研究风往哪里吹', '正在决定哪里下雨']],
        [/水系|河|流域|湖|湿地|水/, ['正在帮河流找到回家的路', '正在往低洼处倒一点湖水']],
        [/人口|聚落|宜居|文明|语言|宗教/, ['正在考虑人类会在哪里定居', '正在研究人体结构与耐寒能力', '正在发明第一批语言']],
        [/道路|航线|交通|城市/, ['正在踩出第一条商路', '正在规划城镇之间的距离']],
        [/国家|疆域|省份|治理|边塞|商镇/, ['正在划定国境线', '正在任命第一批地方官', '正在和边疆部族谈判']],
        [/命名|文化库/, ['正在给山河城邑起名字', '正在翻阅古老的地名册']],
        [/等高线|气象场|渲染|图/, ['正在给地图上色', '正在描绘等高线']]
    ];
    let funKey = '';
    let genCfg = null, pendingGeneration = null, spinT = 0, progMax = 0;
    function generationFailed(error, restartWorker = false) {
        const failed = pendingGeneration;
        if (!failed)
            return;
        pendingGeneration = null;
        G.Home.setJob(null);
        $('progress').hidden = false;
        $('terrainPreviewWrap').hidden = true;
        $('spinGlobe').hidden = false;
        $('progress').querySelector('.progress-card').classList.remove('has-terrain-preview');
        $('progTitle').textContent = '世界推演失败';
        $('progTitle').style.opacity = '1';
        $('progStage').textContent = '已保留这次的世界设置';
        const note = $('progNote');
        note.hidden = false;
        note.textContent = error.message.split('\n')[0];
        let actions = $('generationErrorActions');
        if (!actions) {
            actions = document.createElement('div');
            actions.id = 'generationErrorActions';
            Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '14px' });
            note.after(actions);
        }
        actions.replaceChildren();
        const add = (label, action, primary) => {
            const button = document.createElement('button');
            button.className = 'btn ' + (primary ? 'primary' : 'ghost');
            button.textContent = label;
            button.onclick = action;
            actions.append(button);
        };
        add('重试', () => {
            $('progress').hidden = true;
            if (restartWorker) {
                worker.terminate();
                startWorker();
            }
            generate(failed.state, failed.restore, failed.preparedTerrain, failed.opts);
        }, true);
        add('修改设置', () => {
            $('progress').hidden = true;
            if (restartWorker) {
                worker.terminate();
                startWorker();
            }
            const libraries = [['libs', () => G.Home.snapshot()], ['rlibs', () => G.RelLib.snapshot()], ['slibs', () => G.SpeciesLib.snapshot()]];
            const before = libraries.map(([, snapshot]) => { try {
                return JSON.stringify(snapshot());
            }
            catch (_) {
                return null;
            } });
            G.Wizard.open(failed.state, st => {
                freshRules(st);
                try {
                    libraries.forEach(([key, snapshot], i) => { const current = snapshot(); if (JSON.stringify(current) !== before[i])
                        st[key] = current; });
                }
                catch (error) {
                    pendingGeneration = { state: st };
                    generationFailed(error);
                    return;
                }
                generate(st);
            }, true, true);
        });
        const cb = failed.opts && failed.opts.creationBuild;
        if (cb) {
            try {
                cb.onFail && cb.onFail(error);
            }
            catch (_) { /* 回调失败不影响错误界面 */ }
            note.textContent += '　创作底稿已保存，没有受到影响。';
            add('返回编辑修改', () => { $('progress').hidden = true; if (restartWorker) {
                worker.terminate();
                startWorker();
            } cb.onReturn({ restartWorker }); });
        }
        add(app.data ? '返回地图' : '返回首页', () => {
            $('progress').hidden = true;
            if (!app.data)
                G.Home.show();
        });
        actions.hidden = false;
        actions.style.display = 'flex';
    }
    // restore：从存档 / 世界文件打开时传入 { name, ms }，进度卡说明这是按存档设置重新推演
    async function generate(st, restore, preparedTerrain, opts) {
        if (pendingGeneration) {
            toast('当前世界仍在推演，请等待完成');
            return;
        }
        G.Timeline?.cancelLoading();
        pendingGeneration = { state: st, restore, preparedTerrain, opts };
        try {
            await Promise.all([G.Home.loadBuiltin(), G.RelLib.load()]);
            if (G.City && G.City.current !== null)
                G.City.close();
            map.cancelTiles();
            if (!st.libs)
                st.libs = G.Home.snapshot();
            if (!st.rlibs && G.RelLib)
                st.rlibs = G.RelLib.snapshot();
            if (!st.slibs)
                st.slibs = G.SpeciesLib.snapshot();
            if (!restore)
                await G.MapImport.ensureGrid(st);
            G.Config.validateState(st);
            // 世界创作底稿：读出玩家确认的人文设定，随推演请求一起交给引擎（底稿本身只读，推演失败也不受影响）
            // 1.5.0 重摇编辑过的世界（partial）：只把你画过、改过的图层当设定，其余图层按种子与重摇版本重新推演
            const editRef = st.humanEdit?.partial ? st.humanEdit : null;
            const draft = editRef ? await G.Studio.docFromAsset(editRef.pack) : st.creation ? await G.Studio.docFromAsset(st.creation.pack) : null;
            const creationFull = draft ? G.Studio.engineInputFor(draft, { current: true }) : undefined;
            const partial = !!(editRef || st.creation?.partial), recompute = partial || !!st.creation?.recomputeAutoHuman;
            const creation = draft?.buildMode === 'authored' && !partial ? creationFull : draft ? G.Studio.engineInputFor(draft, { recomputeAutoHuman: recompute }) : undefined;
            if (creation) {
                creation.recomputeAutoHuman = recompute;
                if (partial)
                    delete creation.buildMode;
                if (!st.earthReference && editRef && !st.terrainInput && creationFull?.currentElevation)
                    creation.overlayTerrain = true; // 原地改过地势的程序世界：在程序地形上叠回编辑后的高程
            }
            let terrainRaster;
            if (st.terrainInput) {
                terrainRaster = creationFull?.currentElevation
                    ? { width: st.terrainInput.width, height: st.terrainInput.height, elev: creationFull.currentElevation, outlineLakes: creationFull.outlineLakes }
                    : preparedTerrain || await G.MapImport.prepare(st.terrainInput);
            }
            const earthReference = st.earthReference ? opts?.earthReference ?? await G.BuiltinEarth.load() : undefined;
            const current = st.humanEdit && !editRef ? G.Studio.engineInputFor(await G.Studio.docFromAsset(st.humanEdit.pack), { current: true }) : undefined;
            delete st.requiresLibraries;
            G.Home.hide();
            $('libPage').hidden = true;
            genCfg = G.Config.toCfg(st);
            pendingGeneration.cfg = genCfg;
            pendingGeneration.earthGeography = earthReference;
            G.Home.setJob({ name: st.worldName || '新世界', seed: st.seed, stage: '准备推演', f: 0 });
            $('progress').hidden = false;
            $('terrainPreviewWrap').hidden = true;
            $('spinGlobe').hidden = false;
            $('progress').querySelector('.progress-card').classList.remove('has-terrain-preview');
            progMax = 0;
            $('progBar').style.width = '0%';
            $('progStage').textContent = '准备推演…';
            funKey = '';
            $('progTitle').textContent = st.earthReference && restore && !recordOf(G.BuiltinEarth.record.key)?.updated && !opts?.importedRecord ? '首次推演个人地球' : restore ? `正在还原「${restore.name}」` : opts && opts.reroll ? `正在重摇「${opts.reroll.label}」` : opts && opts.creationBuild ? (draft?.buildMode === 'authored' ? `正在按当前编辑生成「${opts.creationBuild.name}」` : `正在根据「${opts.creationBuild.name}」推演历史`) : '正在构思一颗新的星球';
            const actions = $('generationErrorActions');
            if (actions) {
                actions.hidden = true;
                actions.style.display = 'none';
            }
            const note = $('progNote');
            if (note) {
                note.hidden = !restore?.upgradedFrom;
                note.textContent = restore?.upgradedFrom ? '正在按新版规则重新推演旧存档。原存档文件保留，可另存新版世界文件。' : '';
            }
            if (restore || (opts && opts.reroll))
                funKey = 'restore';
            spinT = performance.now();
            spinGlobe(pendingGeneration);
            const earthCacheKey = st.earthReference ? G.Config.encode({ ...st, earthReference: false, soloRolls: {}, humanEdit: editRef || undefined }) : undefined;
            post({ type: 'generate', cfg: genCfg, terrainRaster, creation, creationFull, current, earthReference, earthCacheKey });
        }
        catch (error) {
            generationFailed(error);
        }
    }
    function onProgress(m) {
        // 进度只进不退：各阶段的报告值偶有交错，界面上取已到达的最大值
        const f = progMax = Math.max(progMax, Math.min(1, m.f || 0));
        $('progStage').textContent = m.stage;
        $('progBar').style.width = Math.floor(f * 100) + '%';
        G.Home.setJob({ name: pendingGeneration?.state.worldName || '新世界', seed: pendingGeneration?.state.seed ?? app.state?.seed, stage: m.stage, f });
        const k = funKey !== 'restore' && FUN.find(([re]) => re.test(m.stage));
        if (k && k[0].source !== funKey) {
            funKey = k[0].source;
            const list = k[1], job = pendingGeneration;
            const t = $('progTitle');
            t.style.opacity = '0';
            setTimeout(() => { if (!job || pendingGeneration !== job)
                return; t.textContent = list[Math.floor(Math.random() * list.length)]; t.style.opacity = '1'; }, 160);
        }
    }
    function spinGlobe(job) {
        if ($('progress').hidden || pendingGeneration !== job)
            return;
        const c = $('spinGlobe').getContext('2d'), t = (performance.now() - spinT) / 1000;
        c.clearRect(0, 0, 120, 120);
        c.fillStyle = '#d9edf5';
        c.beginPath();
        c.arc(60, 60, 46, 0, 7);
        c.fill();
        c.strokeStyle = 'rgba(26,115,232,.55)';
        c.lineWidth = 1.2;
        for (let k = 0; k < 6; k++) {
            const a = ((t * 0.6 + k / 6) % 1) * Math.PI;
            const rx = Math.abs(Math.cos(a)) * 46;
            c.beginPath();
            c.ellipse(60, 60, rx, 46, 0, 0, 7);
            c.stroke();
        }
        for (const la of [-0.5, 0, 0.5]) {
            c.beginPath();
            c.ellipse(60, 60 - la * 46, Math.sqrt(1 - la * la) * 46, 5, 0, 0, 7);
            c.stroke();
        }
        c.strokeStyle = '#1a73e8';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(60, 60, 46, 0, 7);
        c.stroke();
        requestAnimationFrame(() => spinGlobe(job));
    }
    async function onReady(m) {
        if (!pendingGeneration)
            return;
        const { reroll, creationBuild, editAfterLoad, importedRecord, earthArchive } = pendingGeneration.opts || {};
        app.state = pendingGeneration.state;
        const reference = pendingGeneration.earthGeography;
        app.historyShore = reference ? (() => {
            const {width:w,height:h,elev,outlineLakes:lakes,shoreline,lakeShore,shoreSubdivisions:size=32} = reference;
            let sample;
            return (x,y) => {
                if(!sample) {
                    const shore=G.TerrainImport.surveyedMask(w,h,size,shoreline,i=>elev[i]>0 || !!lakes[i]);
                    const lake=lakeShore && G.TerrainImport.surveyedMask(w,h,size,lakeShore,i=>!!lakes[i]);
                    const anchor=G.TerrainImport.shoreAnchor(w,h,elev,lakes,shore,lake);
                    sample=(x,y)=>shore(x,y)>0 && !(lake?.(x,y)>0) ? anchor(x,y) : -1;
                }
                return sample(x,y);
            };
        })() : null;
        genCfg = pendingGeneration.cfg;
        pendingGeneration = null;
        const newKey = G.Config.encode(app.state);
        const previous = importedRecord || recordOf(creationBuild?.replacesKey || newKey);
        const stored = app.isBuiltinEarth() && reroll ? null : previous;
        // 只重置本图：国家、城市与历史都没变，已保存的人物与改过的名字照旧带过来（被重摇的那张图自己的改名除外）
        const soloKeep = reroll?.scope === 'only' && !stored ? reroll.keep : null;
        app.people = (stored?.people || soloKeep?.people || []).map(person => G.Life.validateRecord({ ...person, worldKey: newKey,
            request: person.request ? { ...person.request, worldKey: newKey } : person.request }, newKey));
        app.history = null;
        history.replaceState(null, '', '#' + G.Config.encode(app.state));
        if (G.Timeline)
            G.Timeline.reset();
        m.cfg = genCfg;
        app.data = m;
        G.DeepMap.reset(app);
        app.magic = m.magic ? G.MagicMap.create(m) : null;
        if (!m.magic && app.topics.geo === 'magic') app.topics.geo = 'terrain';
        app.thumbs = {};
        app.names = creationBuild ? { world: creationBuild.name } : stored?.names || soloKeep?.names || (reroll?.name ? { world: reroll.name } : {});
        {
            const picked = typeof app.state.worldName === 'string' ? app.state.worldName.trim() : '';
            delete app.state.worldName; // 创建向导里填的或随机抽的世界名字
            if (picked && !creationBuild && !reroll)
                app.names = { ...app.names, world: picked };
        }
        $('progress').hidden = true;
        const s = m.stats;
        if (stored?.name && !app.names.world && stored.name !== s.worldName + '星')
            app.names.world = stored.name;
        $('worldName').textContent = app.names.world || s.worldName + '星';
        $('worldStats').textContent = `${s.countries} 个国家${s.looseCountries ? `（含 ${s.looseCountries} 个游牧与部落政体）` : ''} · ${s.provinces} 个省份 · ${s.settlements} 处聚落`;
        document.title = $('worldName').textContent + ' · 星球推演 ' + G.Config.APP_VERSION;
        applyNames();
        applyPrefix();
        buildIndex();
        const keepGeoOverlays = reroll && (reroll.scope === 'only' || reroll.group !== 't');
        tools.markers = stored?.markers || [];
        if (keepGeoOverlays && !stored && reroll.markers)
            tools.markers = reroll.markers; // 海陆轮廓没变：标记照旧
        const rawCustomLabels = reroll && !stored ? (keepGeoOverlays ? reroll.customLabels : []) : stored?.customLabels;
        app.customLabels = G.Inscribe ? G.Inscribe.normalizeList(rawCustomLabels) : (Array.isArray(rawCustomLabels) ? rawCustomLabels : []);
        app.activeCustomLabelId = null;
        if (G.Inscribe && G.Inscribe.resetHistory)
            G.Inscribe.resetHistory();
        buildIndex();
        if (G.Evidence)
            G.Evidence.load(reroll && !stored ? (keepGeoOverlays ? reroll.evidence : null) : stored?.evidence, tools.markers);
        clearTools();
        const prevView = reroll?.scope === 'only' && reroll.view ? reroll.view : null;
        map.setData(m);
        if (prevView) {
            Object.assign(map.view, prevView);
            map.clamp();
            map.draw();
            map.scheduleFrame();
        }
        globeSent = false;
        if (!$('globeWrap').hidden)
            showGlobe(false);
        renderPanel();
        renderLegend();
        renderInfo();
        syncRollBtn();
        app.editInfo = null;
        app.loadEditInfo().catch(console.warn);
        if (creationBuild) {
            const cs = m.stats && m.stats.creation;
            const extra = cs ? (cs.layers.includes('country') ? `：${cs.matched} 国承袭历史政权、${cs.created} 国在终年立国，${cs.transfers} 片土地按你的国界定界` : `：采用了你设定的${cs.layers.map(k => ({ cities: '城市', country: '国家', province: '省份', culture: '文化', language: '语言', religion: '宗教', roads: '陆路', waterways: '水路' })[k]).join('、')}`) + (cs.notes && cs.notes.length ? `。注意：${cs.notes.join('；')}` : '') : '';
            setTimeout(() => toast(`历史已按你的世界重新推演${extra}`, 7000), 3400);
        }
        const savedRec = await saveWorld(true, creationBuild?.replacesKey, earthArchive);
        if (creationBuild && savedRec && app._lastSaveSucceeded) {
            if (creationBuild.replacesKey && creationBuild.replacesKey !== newKey) {
                const linked = await files.get(creationBuild.replacesKey);
                if (linked)
                    await files.set(newKey, linked);
            }
            try {
                await creationBuild.onDone(savedRec, m);
            }
            catch (e) {
                toast('地图已保存，关联创作草稿时出错：' + e.message);
            }
        }
        if (reroll && reroll.oldKey !== newKey) {
            const keep = loadSaved();
            const old = keep.find(w => w.key === reroll.oldKey), drop = !!old && !(old.people && old.people.length);
            if (drop)
                storeSaved(keep.filter(w => w.key !== reroll.oldKey));
            try {
                G.Studio.linkWorld?.(reroll.oldKey, newKey, !drop);
                const h = await files.get(reroll.oldKey);
                if (h && !(await files.get(newKey)))
                    await files.set(newKey, h);
            }
            catch (e) {
                console.warn('重摇后未能带上草稿关联', e);
            }
        }
        G.Home.setJob({ name: $('worldName').textContent, seed: app.state.seed, stage: m.info.fromEarthCache ? '已读取本机地球存档' : '推演完成 · 用时 ' + (m.info.ms / 1000).toFixed(1) + ' 秒', f: 1, done: true, thumb: worldThumb() });
        const rollToast = () => {
            if (m.info.cacheWarning) return '已保存个人设置。浏览器空间不足或写入失败，下次打开需重新推演：' + m.info.cacheWarning;
            if (!reroll && m.info.fromEarthCache) return '已打开本机保存的个人地球';
            if (!reroll)
                return `推演完成 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒 · 网格 ${m.W}×${m.H}`;
            if (reroll.topic === 'magic') return '已重新推演魔法与文明 · 第 ' + app.groupRollVersion('magic') + ' 版';
            if (reroll.scope === 'upgrade-climate') return '已在同一种子与地形上重新计算气候及相关图层';
            if (reroll.scope === 'only') {
                const sv = (G.Config.soloRollsOf(app.state)[reroll.topic] || 0) + 1;
                return sv === 1 ? `「${reroll.label}」已恢复为初始版本 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒` : `「${reroll.label}」已仅重摇本图 · 本图第 ${sv} 版 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒`;
            }
            return `「${reroll.label}」及相关图已重摇 · 环节第 ${(G.Config.rollsOf(app.state)[reroll.group] || 0) + 1} 版 · 用时 ${(m.info.ms / 1000).toFixed(1)} 秒`;
        };
        toast(rollToast(), m.info.cacheWarning ? 9000 : 3200);
        renderFileInfo();
        if (editAfterLoad)
            G.Studio.editWorld(app.state, $('worldName').textContent);
    }
    // 覆盖层（等高线 / 气象场 / 国界省界 / 专题注记）在 ready 之后补算完成，合并进数据并重画
    function onOverlays(m) {
        if (!app.data)
            return;
        Object.assign(app.data, m.data);
        map.buildPaths();
        map.draw();
        map.scheduleFrame();
        if (app.topic() === 'basin') renderLegend();
        window.dispatchEvent(new Event('planet-map-overlays'));
    }
    // ---------- 地图 / 球体 ----------
    const map = new G.MapView($('map'), app);
    app.map = map;
    // 把主要河流画进球体纹理
    const paintRivers = (x, w) => { if (!(app.aux.rivers && map.paths))
        return; const k = w / app.data.W; x.setTransform(k, 0, 0, k, 0, 0); x.strokeStyle = '#4b8fc6'; x.lineCap = 'round'; const rp = map.riverPaths(null); [0, 1].forEach(t => [1, 2, 3, 4].forEach(i => { x.lineWidth = (0.5 + i * 0.35) / k; x.stroke(rp.byTier[t].cls[i]); })); map.strokeMeasuredRivers(x, rp, k); x.setTransform(1, 0, 0, 1, 0, 0); };
    // 首页星球与星图小星球靠海色分陆海、描海岸线，所以它们的纹理固定按默认地形风格出，
    // 不随所选地图风格（羊皮纸、水墨……海不是蓝的）、专题或历史里的灰度走。
    const PLANET_THUMB_V = 2;
    let planetReq = null;
    const planetCurrent = () => !!app.planetCanvas && app.planetData === app.data && app.planetTerrain === (G.Studio?.terrainPreview?.key || '');
    function setPlanet(c) {
        app.planetCanvas = c;
        app.planetData = app.data;
        app.planetTerrain = G.Studio?.terrainPreview?.key || '';
        if (app.state) {
            // 旧存档的缩略图是按当时的地图风格截的，换成这张
            const key = G.Config.encode(app.state), list = loadSaved(), rec = list.find(w => w.key === key && currentRecord(w));
            if (rec && rec.thumbV !== PLANET_THUMB_V) {
                rec.thumb = worldThumb() || rec.thumb;
                rec.thumbV = PLANET_THUMB_V;
                storeSaved(list);
            }
        }
        window.dispatchEvent(new Event('planet-texture'));
    }
    function ensurePlanet() {
        if (!app.data || planetCurrent())
            return;
        const data = app.data, terrain = G.Studio?.terrainPreview?.key || '';
        if (planetReq && planetReq.data === data && planetReq.terrain === terrain)
            return;
        if (planetReq)
            app.cancelRender(planetReq.id);
        const w = 1024, h = 512;
        const req = app.render({ w, h, pad: 1, terrainKey: G.Studio?.terrainPreview?.key, x0: 0, y0: 0, s: data.W / w, topic: 'terrain', season: app.season, aux: { elev: true, depth: true, lakes: true, snow: true, coast: true, landform: app.aux.landform, borders: false, nominal: false, gray: false, style: 'default' } });
        planetReq = { id: req.renderId, data, terrain };
        req.then(img => {
            const mine = planetReq && planetReq.id === req.renderId;
            if (mine)
                planetReq = null;
            if (!mine || app.data !== data || (G.Studio?.terrainPreview?.key || '') !== terrain) {
                img.close?.();
                return;
            }
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const x = c.getContext('2d');
            x.drawImage(img, 0, 0);
            img.close?.();
            paintRivers(x, w);
            setPlanet(c);
        }, error => { if (planetReq && planetReq.id === req.renderId)
            planetReq = null; if (error.name !== 'AbortError')
            console.warn(error); });
    }
    app.onTexture = (img) => {
      let source = img;
      if (app.topic() === 'terrain' && app.aux.style === 'default' && !app.aux.gray) {
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0);
        paintRivers(ctx, img.width);
        setPlanet(cv);
        source = cv;
      } else {
        ensurePlanet();
      }
        if (app.state && app.topic() === 'terrain') {
            const rec = loadSaved().find(w => w.key === G.Config.encode(app.state) && currentRecord(w));
            if (rec && !rec.thumb) {
                saveWorld();
                G.Home.setJob({ name: $('worldName').textContent, seed: app.state.seed, stage: '推演完成 · 用时 ' + (app.data.info.ms / 1000).toFixed(1) + ' 秒', f: 1, done: true, thumb: worldThumb() });
            }
        }
        const t = document.createElement('canvas');
        t.width = 152;
        t.height = 152;
        const tx = t.getContext('2d');
        tx.drawImage(source, source.width * 0.18, 0, source.height, source.height, 0, 0, 152, 152);
        $('layerThumb').src = t.toDataURL('image/jpeg', 0.8);
    };
    new ResizeObserver(() => { map.resize(); }).observe($('stage'));
    app.persistEvidence = () => saveWorld();
    if (G.Evidence)
        G.Evidence.init(app);
    if (G.Inscribe)
        G.Inscribe.init({
            app, map,
            save: () => saveWorld(),
            rebuildIndex: () => buildIndex(),
            updateCard: (focus) => updateToolCard(focus),
            activateTool: () => setTool('inscribe'),
            toast
        });
    app.onViewChange = () => {
        if (!app.data)
            return;
        if (G.Evidence)
            G.Evidence.sync();
        if (G.Inscribe)
            G.Inscribe.syncZoom();
        const kmPerPx = map.kmPerGrid / map.view.s;
        const nice = [.001, .002, .005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
        let km = nice[0];
        for (const n of nice)
            if (n / kmPerPx <= 110)
                km = n;
        $('scaleBar').style.width = (km / kmPerPx).toFixed(1) + 'px';
        $('scaleText').textContent = km < 1 ? Math.round(km * 1000) + ' m' : km + ' km';
    };
    $('zin').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1.6);
    $('zout').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1 / 1.6);
    $('zfit').onclick = () => { map.stopMotion(); map.fit(); map.draw(); map.scheduleFrame(); };
    // ---------- 专题图单独重摇：每张专题图都可在生成后单独重新随机；上游不变，下游随之重算 ----------
    const ROLL_GROUP = { magic: 'm', terrain: 't', plates: 't', basin: 't', koppen: 'c', biome: 'c', soil: 'c', agri: 'c', habit: 'c', veg: 'c', sprecip: 'c', stemp: 'c', smonsoon: 'c', scurrent: 'c', pop: 's', species: 's', culture: 's', language: 's', religion: 's', country: 'h', govern: 'h', system: 'h', province: 'h', dejure: 'h', poi: 'h', heritage: 'h' };
    const ROLL_INFO = {
        m: ['魔法之风', '改变魔法种子，重新推演灵脉、胜景、文明与历史。手动指定的中心不变。特殊地貌可能改变海岸、地势和水系。'],
        t: ['地形与水系', '大陆、山川、海岸与河流整体重塑；气候、人文与历史随新地形重新推演。'],
        c: ['气候', '地形与河流不变；重摇大气环流与降水格局，气候带、植被、农业潜力随之改变，人文与历史据此重新推演。'],
        s: ['人文分布', '自然环境不变；重摇人口、聚落、文明、语言与宗教的分布，列国历史随之重新推演。'],
        h: ['列国历史', '自然环境与文明、语言、宗教的分布不变；重摇各文明兴起的先后与列国兴亡，国家疆域、省份与遗迹随之改变。']
    };
    // 编辑过的世界：读出底稿里你画过、改过的图层。重摇时这些图保留，其余专题图照常可以重摇
    const EDIT_LAYER = { country: 'country', province: 'province', culture: 'culture', language: 'language', religion: 'religion' };
    const LAYER_LABEL = { country: '国家疆域', province: '省份', culture: '文明', language: '语言', religion: '宗教', cities: '城市', roads: '陆路', waterways: '水路', terrain: '地形' };
    app.editInfo = null;
    const editRefOf = st => st && (st.humanEdit || st.creation) || null;
    app.loadEditInfo = async () => {
        const st = app.state, ref = editRefOf(st);
        if (!ref) {
            app.editInfo = null;
            window.dispatchEvent(new Event('planet-rolls'));
            return null;
        }
        const key = ref.pack.hash + '/' + !!st.terrainInput;
        if (app.editInfo && app.editInfo.key === key)
            return app.editInfo;
        let doc = null;
        try {
            doc = await G.Studio.docFromAsset(ref.pack);
        }
        catch (e) {
            console.warn(e);
        }
        if (app.state !== st)
            return app.editInfo;
        const m = (doc && doc.modes) || {}, touched = k => m[k] === 'manual' || m[k] === 'edited';
        app.editInfo = { key, edited: new Set(Object.keys(LAYER_LABEL).filter(k => k !== 'terrain' && touched(k))),
            terrain: !!st.terrainInput || !!(doc && doc.currentElevation) || touched('terrain'), ok: !!doc };
        syncRollBtn();
        if (!$('layerPanel').hidden)
            renderPanel();
        window.dispatchEvent(new Event('planet-rolls'));
        return app.editInfo;
    };
    app.rollLock = t => {
        const info = app.editInfo, layer = EDIT_LAYER[t];
        return info && layer && info.edited.has(layer) ? LAYER_LABEL[layer] : '';
    };
    app.rollGroupOf = t => {
        const g = ROLL_GROUP[t] || null, st = app.state;
        if (t === 'magic' && !app.data?.magic) return null;
        if (app.isBuiltinEarth() && (t === 'terrain' || t === 'plates')) return null;
        if (app.isBuiltinEarth() && t === 'basin') return 'c';
        if (!g || !st)
            return g;
        if (g === 't' && st.humanEdit)
            return null; // 原地编辑过的世界：人文画在这片地势上，地形与水系不单独重摇
        if (g === 't' && st.creation && t !== 'basin')
            return null; // 编辑器画出的地形：只能重摇水文细节
        if ((t === 'terrain' || t === 'plates') && st.terrainInput)
            return null;
        if (app.rollLock(t))
            return null;
        return g;
    };
    // 外层抽屉用：每张专题图能否重摇、第几版、为什么不能
    app.rollStates = () => {
        const out = {};
        if (!app.state || !app.data)
            return out;
        for (const k of Object.keys(ROLL_GROUP)) {
            if (!TOPIC_NAME[k])
                continue;
            const g = app.rollGroupOf(k), lock = app.rollLock(k);
            if (g)
                out[k] = { ver: app.rollVersion(k) };
            else if (app.isBuiltinEarth() && (k === 'terrain' || k === 'plates'))
                out[k] = { locked: true, note: k === 'plates' ? '固定的实测板块' : '固定的实测地形地貌、河流和湖泊' };
            else if (lock)
                out[k] = { locked: true, note: `「${lock}」是你编辑过的图：重摇其他专题图时保留不动` };
            else if (ROLL_GROUP[k] === 't')
                out[k] = { locked: true, note: app.state.humanEdit ? '这颗星球在编辑器里改过：你画的内容都落在当前地形上，地形与水系不单独重摇' : app.state.creation ? '地形是你在编辑器里画的：地形与板块不单独重摇，水文流域可以重摇' : '地形来自上传的原图：地形与板块不单独重摇' };
        }
        return out;
    };
    // 「只重置本图」：只换这张图自己的随机，其余专题图、国家、城市与标注原样保留
    const SOLO_DESC = {
        plates: '在现在的地形上重新划分板块与板块边界；地形、气候、人文与历史都不变。',
        koppen: '换一种大气环流下的气候分区；生物群系、季节图与人文、历史都不变。',
        biome: '换一种气候格局下的群系分布；柯本气候、季节图与人文、历史都不变。',
        soil: '换一种气候格局下的成土结果；其余气候图与人文、历史都不变。',
        agri: '换一种气候格局下的农业潜力；人口、城市、国家与历史都不变。',
        habit: '换一种气候格局下的宜居度；人口、城市、国家与历史都不变。',
        veg: '换一种气候格局下的植被覆盖；其余气候图与人文、历史都不变。',
        sprecip: '换一种季风与水汽输送下的四季降水；其余气候图与人文、历史都不变。',
        stemp: '换一种环流下的四季气温；其余气候图与人文、历史都不变。',
        smonsoon: '换一组冬夏季风与风场；洋流、航线与人文、历史都不变。',
        scurrent: '换一组表层洋流与沿岸水温；季风、航线与人文、历史都不变。',
        pop: '重新分配各地人口的疏密；总人口、城市、国家与历史都不变。',
        species: '重新划分各种族的分布；文明、语言、宗教、国家与历史都不变。',
        culture: '重新推演文明影响范围；语言、宗教、国家与历史都不变。',
        language: '重新推演语言影响范围；文明、宗教、国家与历史都不变。',
        religion: '重新推演宗教影响范围；文明、语言、国家与历史都不变。',
        province: '国家疆域、城市与历史不变，只在各国境内重新划分省份。',
        poi: '国家疆域、城市、重大工程与自然胜景保持不变，用独立种子仅重新推演世界奇观与奇观城。'
    };
    // 不能单独重摇的图：换掉它，别的图就会和它对不上
    const SOLO_NO = {
        terrain: '地形是整颗星球的底座：河流、气候、城市与国家都建在它上面，单独换掉会让山河与城市错位。',
        basin: '河流与流域决定了农田、城市、道路与桥梁的位置，单独换掉会让城市和桥梁落在没有河的地方。',
        country: '国家疆域是整部列国历史推演出的结果，省份、治理、制度、法理与遗迹都出自同一段历史，单独换掉会和历史时间线对不上。',
        govern: '实际治理由国家疆域、都城与道路算出，没有自己的随机成分；要换，只能让列国历史一起重摇。',
        system: '行政制度是各国在历史中走出来的结果，与时间线上的政体演变一一对应；要换，只能让列国历史一起重摇。',
        dejure: '法理疆域记录的是历史上真实存在过的王国与帝国，没有自己的随机成分；要换，只能让列国历史一起重摇。',
        heritage: '遗迹来自历史上真实发生过的建城、战争与朝圣，没有自己的随机成分；要换，只能让列国历史一起重摇。'
    };
    const GROUP_ORDER = ['t', 'c', 'm', 's', 'h'];
    app.groupRollVersion = t => { const g = app.isBuiltinEarth() && t === 'basin' ? 'c' : ROLL_GROUP[t]; return g && app.state ? (G.Config.rollsOf(app.state)[g] || 0) + 1 : 1; };
    app.soloRollVersion = t => app.state && G.Config.soloRollsOf ? (G.Config.soloRollsOf(app.state)[t] || 0) + 1 : 1;
    app.rollVersion = t => {
        const gv = app.groupRollVersion(t), sv = app.soloRollVersion(t);
        return gv + (sv - 1);
    };
    function soloRerollActive(st, topic, count, rerollMeta) {
        if (pendingGeneration) {
            toast('当前世界仍在推演，请等待完成');
            return;
        }
        G.Timeline?.cancelLoading();
        if (G.City && G.City.current !== null)
            G.City.close();
        map.cancelTiles();
        G.Config.validateState(st);
        const cfg = G.Config.toCfg(st);
        pendingGeneration = { state: st, cfg, opts: { reroll: rerollMeta } };
        genCfg = cfg;
        G.Home.setJob({ name: rerollMeta.name || '世界', seed: st.seed, stage: `正在仅重摇「${rerollMeta.label}」`, f: 0.25 });
        $('progress').hidden = false;
        $('terrainPreviewWrap').hidden = true;
        $('spinGlobe').hidden = false;
        $('progress').querySelector('.progress-card').classList.remove('has-terrain-preview');
        progMax = 0;
        $('progBar').style.width = '20%';
        $('progStage').textContent = `正在仅重摇「${rerollMeta.label}」…`;
        funKey = 'restore';
        $('progTitle').textContent = `正在仅重摇「${rerollMeta.label}」`;
        const actions = $('generationErrorActions');
        if (actions) {
            actions.hidden = true;
            actions.style.display = 'none';
        }
        spinT = performance.now();
        spinGlobe(pendingGeneration);
        post({ type: 'soloReroll', topic, count, cfg });
    }
    app.rerollTopic = (topic, delta = 1, scope = 'related') => {
        if (!app.state || !app.data)
            return;
        const g = app.rollGroupOf(topic);
        if (!g)
            return;
        const st = JSON.parse(JSON.stringify(app.state));
        const label = TOPIC_NAME[topic] || ROLL_INFO[g][0];
        const baseMeta = {
            group: g, topic, scope, label,
            oldKey: G.Config.encode(app.state),
            name: app.names.world || $('worldName').textContent,
            markers: tools.markers.slice(),
            customLabels: (app.customLabels || []).slice(),
            evidence: G.Evidence ? G.Evidence.snapshot() : null,
            view: { ...map.view }
        };
        if (G.Timeline && G.Timeline.on)
            G.Timeline.close();
        if (scope === 'only') {
            const ownKind = { plates: 'plate:', culture: 'culture:', language: 'language:', religion: 'religion:', province: 'province:' }[topic];
            baseMeta.keep = {
                people: JSON.parse(JSON.stringify(app.people || [])),
                names: Object.fromEntries(Object.entries(app.names || {}).filter(([id]) => !ownKind || !id.startsWith(ownKind)))
            };
            const sr = G.Config.soloRollsOf(st);
            const n = Math.max(0, (sr[topic] || 0) + delta);
            if (n)
                sr[topic] = n;
            else
                delete sr[topic];
            if (Object.keys(sr).length)
                st.soloRolls = sr;
            else
                delete st.soloRolls;
            soloRerollActive(st, topic, n, baseMeta);
            return;
        }
        if (g === 'c' && (scope === 'upgrade-climate' || delta > 0)) st.cv = G.Config.CLIMATE_V;
        const r = G.Config.rollsOf(st), n = Math.max(0, (r[g] || 0) + delta);
        if (n)
            r[g] = n;
        else
            delete r[g];
        st.rolls = r;
        // 关联重摇时清理本环节及下游环节的旧单图覆写，避免旧单图结果遮盖新推演
        const gi = GROUP_ORDER.indexOf(g);
        const sr = G.Config.soloRollsOf(st);
        for (const k of Object.keys(sr)) {
            const kg = ROLL_GROUP[k];
            if (kg && GROUP_ORDER.indexOf(kg) >= gi)
                delete sr[k];
        }
        if (Object.keys(sr).length)
            st.soloRolls = sr;
        else
            delete st.soloRolls;
        // 编辑过的世界：重摇只换没编辑过的图；所有重摇都退回到 0 时，回到原来那张图
        const ref = st.humanEdit || st.creation;
        if (ref && g !== 't') {
            if (scope === 'upgrade-climate' || ['c', 'm', 's', 'h'].some(k => r[k]))
                ref.partial = true;
            else
                delete ref.partial;
        }
        generate(st, null, undefined, { reroll: baseMeta });
    };
    function rollDialog(topic) {
        const g = app.rollGroupOf(topic);
        if (!g) {
            const s = app.rollStates()[topic];
            if (s && s.note)
                toast(s.note);
            return;
        }
        const soloVer = app.soloRollVersion(topic), groupVer = app.groupRollVersion(topic);
        const name = TOPIC_NAME[topic] || ROLL_INFO[g][0];
        const same = Object.entries(ROLL_GROUP).filter(([k, v]) => v === g && k !== topic && TOPIC_NAME[k] && !app.rollLock(k)).map(([k]) => TOPIC_NAME[k]);
        const info = app.editInfo, kept = info ? [...info.edited].map(k => LAYER_LABEL[k]) : [];
        if (info && info.terrain)
            kept.unshift('地形');
        const editNote = editRefOf(app.state) ? `<p class="roll-same">这颗星球编辑过：${kept.length ? '你画过、改过的' + kept.map(esc).join('、') + '保留不动，' : ''}其余没编辑过的专题图按新的随机重新推演。</p>` : '';
        const singleSpecies = topic === 'species' && (app.data?.species?.length || 0) <= 1;
        const soloOk = G.Config.SOLO_ROLL_TOPICS.includes(topic) && !singleSpecies;
        const soloDesc = singleSpecies
            ? '这个世界只启用了 1 个种族，在「文化与物种库」里开启多个种族后，才能单独重摇种族分布。'
            : soloOk ? SOLO_DESC[topic] : (SOLO_NO[topic] || '这张图和其他图连在一起，只能连同相关图一起重摇。');
        let box = $('rollDialog');
        if (!box) {
            box = document.createElement('div');
            box.className = 'overlay roll-overlay';
            box.id = 'rollDialog';
            document.body.appendChild(box);
            box.addEventListener('click', e => {
                const b = e.target.closest('[data-roll-act]');
                if (e.target === box || (b && b.dataset.rollAct === 'x')) {
                    box.hidden = true;
                    return;
                }
                if (!b)
                    return;
                const act = b.dataset.rollAct;
                const target = box.dataset.topic;
                box.hidden = true;
                if (act === 'solo-go')
                    app.rerollTopic(target, 1, 'only');
                else if (act === 'solo-back')
                    app.rerollTopic(target, -1, 'only');
                else if (act === 'upgrade-climate')
                    app.rerollTopic(target, 0, 'upgrade-climate');
                else if (act === 'group-back')
                    app.rerollTopic(target, -1, 'related');
                else
                    app.rerollTopic(target, 1, 'related');
            });
        }
        box.dataset.topic = topic;
        box.innerHTML = `<div class="card roll-card">
          <div class="roll-ico">${G.UIIcons ? G.UIIcons.dice : ''}</div>
          <h3>重摇「${esc(name)}」</h3>
          <p class="roll-ver">选择重摇范围 · ${soloVer > 1 ? `本图第 ${soloVer} 版` : '本图初始版'} · ${ROLL_INFO[g][0]}第 ${groupVer} 版</p>
          <div class="roll-choices">
            <div class="roll-opt${soloOk ? '' : ' off'}">
              <div class="roll-opt-head"><b>只重置本图</b><em>${soloOk ? '其余图不变' : '这张图不能单独重摇'}</em></div>
              <p>${esc(soloDesc)}</p>
              ${soloOk ? `<div class="roll-opt-acts">
                <button class="btn primary" data-roll-act="solo-go">只重摇本图</button>
                ${soloVer > 1 ? '<button class="btn ghost" data-roll-act="solo-back">回到本图上一版</button>' : ''}
              </div>` : ''}
            </div>
            <div class="roll-opt">
              <div class="roll-opt-head"><b>相关图一起重摇</b><em>${esc(ROLL_INFO[g][0])}</em></div>
              <p>${esc(ROLL_INFO[g][1])}</p>
              ${same.length ? `<p class="roll-same">一起变化：${same.map(esc).join('、')}</p>` : ''}
              <div class="roll-opt-acts">
                ${g === 'c' && !app.state.earthReference && (app.state.cv || 1) < G.Config.CLIMATE_V ? '<button class="btn primary" data-roll-act="upgrade-climate">同种子重算新版气候</button>' : ''}
                <button class="btn ${soloOk ? 'ghost' : 'primary'} roll-rel-btn" data-roll-act="group-go">相关图一起重摇</button>
                ${groupVer > 1 ? '<button class="btn ghost" data-roll-act="group-back">回到上一版</button>' : ''}
              </div>
            </div>
          </div>
          ${editNote}
          <p class="roll-note">${soloOk ? '只重置本图时，国家、城市、地名、人物与标注都原样保留。' : ''}相关图一起重摇时，世界名称${g === 't' ? '' : '与地图标签'}保留；改过的地名与已保存人物不会带到新版本。</p>
          <div class="roll-acts"><button class="btn ghost" data-roll-act="x">取消</button></div>
        </div>`;
        box.hidden = false;
    }
    app.rollDialog = rollDialog;
    // ---------- 图层面板 ----------
    function toggle(key, label, on, group) { return `<button class="tg${on ? ' on' : ''}" data-${group}="${key}"><span>${label}</span><i class="sw-ui"></i></button>`; }
    app.seasonOverlays = () => SEASON_OVERLAYS
      .filter(([key]) => allowsWeatherOverlay(app.topic(), key))
      .map(([key, label]) => ({ key, label, on: app.sx[key] }));
    app.toggleSeasonOverlay = (key) => {
        if (!Object.hasOwn(app.sx, key) || !allowsWeatherOverlay(app.topic(), key))
            return;
        app.sx[key] = !app.sx[key];
        if (!$('layerPanel').hidden)
            renderPanel();
        map.draw();
        renderLegend();
        window.dispatchEvent(new Event('planet-season-overlays'));
    };
    // 辅助图层面板：专题图在左侧栏里切换，这里只管叠在专题图上的辅助内容，按用途分四组
    const AUX_GROUPS = [
        ['地表', [['elev', '高程'], ['depth', '海深'], ['coast', '海岸与等高线'], ['landform', '地貌符号', '火山、湿地与林冠']]],
        ['水与冰', [['rivers', '河流'], ['lakes', '湖泊'], ['snow', '积雪与海冰', '估计'], ['frost', '冻土潜势', '按四季冻融与积雪估算']]],
        ['经纬', [['grid', '经纬线'], ['polar', '极圈与极点']]],
        ['注记与人文', [['names', '地理名称', '山脉湖海河流'], ['cities', '城市聚落'], ['roads', '交通网络'], ['borders', '国界与国名'], ['works', '重大工程', '运河、长城、驰道、灌区…'], ['wonders', '奇观', '城旁金印与城外圣域'], ['naturals', '自然胜景', '极峰、瀑布、峡谷、火山…'], ['nominal', '名义势力范围', '宣称地画条纹'], ['nopre', '去掉国号前缀', '后唐 → 唐']]],
    ];
    function auxTile(k, label, sub) {
        const on = k === 'nopre' ? app.noPrefix : app.aux[k];
        return `<button class="ax-tg${on ? ' on' : ''}" ${k === 'nopre' ? 'data-pre="1"' : `data-aux="${k}"`} aria-pressed="${!!on}"><span class="ax-t"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><i class="sw-ui"></i></button>`;
    }
    function renderPanel() {
        const tab = app.tab;
        document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        let h = `<p class="ax-now">当前专题 <b>${esc(TOPIC_NAME[app.topic()] || '')}</b></p>`;
        if (usesWeatherOverlays(app.topic())) {
            h += '<h3>' + (app.topic() === 'scurrent' ? '洋流线束' : '风场与水文叠图') + '</h3>';
            h += '<div class="ax-grid">' + app.seasonOverlays().map(({ key, label, on }) =>
                '<button class="ax-tg' + (on ? ' on' : '') + '" data-sx="' + key + '" aria-pressed="' + on + '"><span class="ax-t"><b>' + label + '</b></span><i class="sw-ui"></i></button>').join('') + '</div>';
        }
        for (const [title, list] of AUX_GROUPS)
            h += `<h3>${title}</h3><div class="ax-grid">${list.map(([k, n, sub]) => auxTile(k, k === 'coast' && G.Render.analyticalTopics.has(app.topic()) ? '海岸与湖岸' : n, sub)).join('')}</div>`;
        h += `<p class="note">地貌、冰雪、河流、地名、城市、交通和国界的开关按专题分别记忆。</p>`;
        $('panelBody').innerHTML = h;
    }
    // ---------- 综合地图：人文叠图（选一张人文图 + 不透明度）----------
    const HUM_LAYERS = [['country', '国家疆域'], ['province', '省份疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['culture', '文明'], ['language', '语言'], ['religion', '宗教'], ['species', '种族'], ['dejure', '法理疆域']];
    function compoPanel() {
        const a = app.aux, pct = Math.round((a.humA || 0) * 100);
        return `<h3>人文叠图</h3><div class="cm-hum">${HUM_LAYERS.map(([k, n]) => `<button class="cm-chip${a.hum === k ? ' on' : ''}" data-hum="${k}">${n}</button>`).join('')}</div>
      <label class="cm-range"><span>不透明度</span><input type="range" min="0" max="100" step="1" value="${pct}" data-huma><b id="cmHumPct">${pct}%</b></label>
      <p class="note">0% 只看地形、水系与植被；越往右，地理底色越褪成灰度、人文颜色越浓，拉满就是灰度底图上的人文图。山、林、草、沙的符号始终保留。</p>`;
    }
    let humTimer = 0;
    const applyHum = (refresh = true) => { try {
        localStorage.setItem('planet-compo-hum', app.aux.hum);
        localStorage.setItem('planet-compo-huma', String(app.aux.humA));
    }
    catch (e) { /* */ } if (refresh) {
        map.refreshRaster();
        map.draw();
        renderLegend();
    } };
    app.setCompoOverlay = ({ hum, humA }) => {
        if (hum && HUM_LAYERS.some(x => x[0] === hum))
            app.aux.hum = hum;
        if (humA !== undefined && isFinite(+humA))
            app.aux.humA = Math.max(0, Math.min(1, +humA));
        applyHum();
        if (!$('layerPanel').hidden)
            renderPanel();
    };
    $('panelBody').addEventListener('input', e => { const r = e.target.closest('[data-huma]'); if (!r)
        return; app.aux.humA = (+r.value) / 100; const p = $('cmHumPct'); if (p)
        p.textContent = r.value + '%'; clearTimeout(humTimer); humTimer = setTimeout(() => applyHum(), 140); });
    $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b)
        app.setTopic(b.dataset.tab); });
    $('panelBody').addEventListener('click', e => {
        const rb = e.target.closest('[data-roll]');
        if (rb) {
            e.stopPropagation();
            rollDialog(rb.dataset.roll);
            return;
        }
        const hb = e.target.closest('[data-hum]');
        if (hb) {
            app.aux.hum = hb.dataset.hum;
            if (!(app.aux.humA > 0))
                app.aux.humA = 0.6;
            renderPanel();
            applyHum();
            return;
        }
        const t = e.target.closest('[data-topic]');
        if (t) {
            app.setTopic(app.tab, t.dataset.topic);
            return;
        }
        const s = e.target.closest('[data-season]');
        if (s) {
            app.season = +s.dataset.season;
            renderPanel();
            onTopicChange();
            return;
        }
        const sb = e.target.closest('[data-sbase]');
        if (sb) {
            app.setTopic('season', sb.dataset.sbase);
            return;
        }
        const sx = e.target.closest('[data-sx]');
        if (sx) {
            app.toggleSeasonOverlay(sx.dataset.sx);
            return;
        }
        const a = e.target.closest('[data-aux]');
        if (a) {
            const k = a.dataset.aux;
            app.aux[k] = !app.aux[k];
            renderPanel();
            map.refreshRaster();
            map.draw();
            renderLegend();
            return;
        }
        if (e.target.closest('[data-pre]')) {
            app.setNoPrefix(!app.noPrefix);
            return;
        }
        if (e.target.closest('#auxHead')) {
            auxOpen = !auxOpen;
            renderPanel();
        }
    });
    function onTopicChange() { renderTipPanel(); refreshTip(); app.syncAux(); if (!$('layerPanel').hidden)
        renderPanel(); if (G.Studio?.isOpen)
        G.Studio.onMapTopic(app.tab, app.topic()); map.refreshRaster(); map.draw(); renderLegend(); syncRollBtn(); }
    // 编辑器切换要改的内容时，地图跟着换到对应的专题图（改国家就看国家疆域图）
    app.topicName = k => TOPIC_NAME[k] || '';
    app.setTopic = (tab, topic) => {
        if (topic === 'heritage') topic = 'poi';
        if (topic === 'magic' && !app.data?.magic) topic = 'terrain';
        const next = topic || app.topics[tab];
        if (G.DeepMap.layer && G.DeepMap.setTopic(next)) return;
        G.DeepMap.surface();
        if (app.tab === tab && next === app.topics[tab])
            return;
        const commit = () => {
            app.tab = tab;
            if (topic)
                app.topics[tab] = topic;
            if ($('layerPanel').hidden)
                document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
            onTopicChange();
            if (tab === 'human' && topic)
                app.syncHistoryLayer?.();
        };
        if (!G.Studio?.deferMapTopic?.(tab, next, commit))
            commit();
    };
    function syncRollBtn() { const b = $('rollBtn'); if (!b)
        return; const t = app.topic(), g = app.data && app.rollGroupOf(t); b.hidden = !g; if (g) {
        $('rollVer').textContent = app.rollVersion(t) > 1 ? '第 ' + app.rollVersion(t) + ' 版' : '';
        b.title = `单独重摇「${TOPIC_NAME[t] || ''}」：${ROLL_INFO[g][1]}`;
    } }
    app.syncRollBtn = syncRollBtn;
    $('rollBtn').onclick = () => rollDialog(app.topic());
    app.ui = { refresh() { renderPanel(); onTopicChange(); } };
    $('layerBtn').onclick = () => { $('layerPanel').hidden = !$('layerPanel').hidden; if (!$('layerPanel').hidden)
        renderPanel(); };
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { $(b.dataset.close).hidden = true; if (b.dataset.close === 'infoPanel')
        setTool(null, 'info'); });
    // ---------- 图例 ----------
    const grad = (stops, lo, hi) => `linear-gradient(90deg,${stops.map(([v, c]) => `${c} ${((v - lo) / (hi - lo) * 100).toFixed(1)}%`).join(',')})`;
    const palColor = (arr, i) => `rgb(${arr[i * 3]},${arr[i * 3 + 1]},${arr[i * 3 + 2]})`;
    function symLegend() {
        return `<h5>符号（随缩放分级显示）</h5><div class="sym">
      <span><svg viewBox="0 0 28 14"><path d="M1 7c6-5 10 5 26 0" stroke="#4b8fc6" stroke-width="2"/></svg>河流（全图只显示干流，放大逐级显示支流）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7c6-4 14 4 26 0" stroke="#76694f" stroke-width="1"/></svg>等高线（35 层，低地加密，每 6 层一条计曲线）</span>
      <span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="rgba(214,204,160,.35)"/><path d="M3 4h6M15 4h6M8 10h6M20 10h6" stroke="#9a8556" stroke-width="1.1"/></svg>三角洲平原（地貌符号）</span>
            <span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="rgba(150,186,170,.25)"/><path d="M2 4h5M4 5.5h2M14 4h5M8 10h6M20 10h6" stroke="#447d8c" stroke-width="1.1"/></svg>湿地范围（地貌符号）</span>
      <span><svg viewBox="0 0 28 14"><path d="M11 4h6M11 10h6" stroke="#5b4636" stroke-width="1.4"/></svg>桥梁（地方级起）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#463428" stroke-width="1.6"/></svg>国界</span>
      <span>${G.MapIcons.svgFort('fort')}边境关塞（区域级起）</span>
      <span>${G.MapIcons.svgRuin()}撤守或废弃旧关（细部级）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#6e503c" stroke-width="1.2" stroke-dasharray="1.5 2.5"/></svg>国家与部族边疆</span>
      ${G.MapView.roadStrokes(10, app.aux.style === 'modern').slice(-3).reverse().map(({color, width}, i) =>
          `<span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="${color}" stroke-width="${width}"/></svg>${'一二三'[i]}级道路</span>`).join('')}
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#24588c" stroke-width="1.5" stroke-dasharray="5 3.5"/><path d="M12 4.2l4 2.8-4 2.8" fill="none" stroke="#1c4e84" stroke-width="1.3"/></svg>${app.data?.travel?.maritime ? `海运航线 · ${app.data.travel.maritime.shipName}（${app.data.travel.maritime.label}）` : '洋流 / 远洋航线（顺流顺风，箭头示航向）'}</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#1a707e" stroke-width="1.4" stroke-dasharray="6 2.5 2 2.5"/></svg>季风航线（冬夏换季往返）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#4b8fc6" stroke-width="1.6"/><path d="M1 7h26" stroke="#103e70" stroke-width="1.7" stroke-dasharray="5 3.2"/></svg>内河航道</span>
      ${app.data && app.data.travel.era === 'industrial' ? '<span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#3a3f46" stroke-width="2.5"/><path d="M1 7h26" stroke="#fff" stroke-dasharray="3 3"/></svg>铁路</span>' : ''}
      <span>${G.MapIcons.svgCity('capital')}首都</span>
      <span>${G.MapIcons.svgCity('metro')}大都会</span>
      <span>${G.MapIcons.svgCity('city')}城市</span><span>${G.MapIcons.svgCity('town')}城镇</span><span>${G.MapIcons.svgHoly()}圣城</span>
      <span>${G.MapIcons.svgCity('site')}小聚落</span><span>${G.MapIcons.svgPort()}港口城市（海港、岛港、湖港）</span></div>
      <p style="margin-top:8px">世界级显示首都与大都会。区域级可见一、二级道路，地方级逐步展开三级支路。放大到细部级可见完整路网、小聚落与更多地名。</p>`;
    }
    app.refreshLegend = () => renderLegend();
    const shareText = share => (share < 0.001 ? '<0.1' : (100 * share).toFixed(1).replace(/\.0$/, '')) + '%';
    const outletType = { ocean: '入海河口', lake: '内陆湖', inland: '内流洼地' };
    const basinLabel = (geo, id) => {
      const zone = geo.zones?.basin?.find(z => z.c === id);
      const river = zone && geo.riverNames?.[zone.ri];
      return river ? river.name + '流域' : id + ' 号流域';
    };
    function scaleLegend(title, ramp, ticks) {
      const labels = ticks.map(([v, label]) => {
        const p = (v - ramp.lo) / (ramp.hi - ramp.lo) * 100;
        return `<span style="left:${p}%">${label}</span>`;
      }).join('');
      return `<h5>${title}</h5><div class="ramp" style="background:${grad(ramp.stops, ramp.lo, ramp.hi)}"></div><div class="geo-ticks">${labels}</div>`;
    }
    function areaLegend(types, shares, climate) {
      const groups = new Map(), groupNames = { A: '热带', B: '干旱带', C: '温带', D: '冷温带', E: '极地与高山寒带' };
      const ids = shares.map((_, i) => i).filter(i => shares[i] > 0);
      if (!climate) ids.sort((a, b) => shares[b] - shares[a]);
      for (const i of ids) {
        const [name, color] = climate ? [types[i][0] + ' · ' + types[i][1], types[i][2]] : types[i];
        const group = climate ? groupNames[types[i][0][0]] : '生物群系';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(`<div class="geo-row"><i style="background:${color}"></i><span>${name}</span><b>${esc(shareText(shares[i]))}</b></div>`);
      }
      return groups.size ? Array.from(groups, ([k, rows]) => `<h5>${k}</h5>${rows.join('')}`).join('') : '<p>当前世界没有可分类的陆地。</p>';
    }
    function soilLegend(geo, d) {
        const share = geo.soilShare || d.soilShare || [], T = G.Soil.TYPES;
        const rows = T.map((t, i) => [i, share[i] || 0]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
        let h = `<p>土类交界处会融入邻近土色。指向地图可查看当地的主要土类。</p><h5>土类（占陆地面积 · 肥力）</h5><div class="soil-leg">${rows.map(([i, v]) => `<div class="soil-row" title="${esc(T[i][6])}"><i style="background:${T[i][2]}"></i><em>${esc(T[i][1])}</em><span>${esc(shareText(v))}</span><b title="典型肥力 ${Math.round(T[i][3] * 100)} 分"><u style="width:${Math.round(T[i][3] * 100)}%"></u></b></div>`).join('')}</div>`;
        h += `<p>按成土因素推出：母质（火山灰、河流冲积、盐湖与海滨）、气候（年均温、年降水）、地形（坡度、海拔、洼地）、植被与水文（河漫滩、三角洲、沼泽、冻土）。改地形、画河流后随之变化。</p>`;
        h += (d.soilV || 0) >= 1 ? '<p>土壤肥力已计入农业潜力：冲积土、黑土、火山灰土最肥，盐碱土、冻土、泥炭与石质薄土最瘦，人口与城市随之分布。</p>'
            : '<p>这颗星球按 1.6.3 以前的规则推演，农业潜力里的土壤仍按气候带粗估；用“同样设定，换一颗星球”或新建世界即可用上土壤规则。</p>';
        return h;
    }
    function topicRow(d, kind, i) {
        const item = topicItems(d, kind)[i];
        const pos = kind === 'country' ? (Number.isFinite(item.lx) && Number.isFinite(item.ly)
            ? { x: item.lx, y: item.ly } : d.cities[item.capital])
            : kind === 'province' ? (d.cities[item.seat] || d.topicAnchors.province[i]) : d.topicAnchors[kind][i];
        const keywords = kind === 'country' ? [item.short, item.formLabel, G.AdminSys.NAME[G.AdminSys.mapClass(item)]].join(' ')
            : kind === 'culture' ? cultureOwner(d, item) : kind === 'religion' ? item.libLabel : '';
        return { kind, i, n: item.name, keywords, t: topicKinds[kind], x: pos?.x, y: pos?.y, z: kind === 'province' ? 7 : 4 };
    }
    function topicSummary(kind, i, point) {
        const d = app.data, item = topicItems(d, kind)[i], panel = $('topicSummary');
        if (!panel) return;
        let h = item ? `<h5>${topicKinds[kind]} · ${esc(item.name)}</h5>` : `<p>此处未划入${topicKinds[kind]}范围。</p>`;
        if (point && point.country >= 0 && app.topic() === 'govern')
            h += `<p>本格实际治理 ${Math.round(point.gov * 100)}%</p>`;
        if (kind === 'country' && item) h += countryProfile(d, item);
        if (kind === 'province' && item)
            h += factsList([['所属国家', d.countries[item.country]?.name || '未指定'], ['治所', d.cities[item.seat]?.name || '未设治所']]);
        if (kind === 'culture' && item) h += factsList([['种族', cultureOwner(d, item)], ['文化库', item.library]]);
        if (kind === 'language' && item && d.mapTables.cultures[item.culture])
            h += factsList([['所属文明', d.mapTables.cultures[item.culture].name]]);
        if (kind === 'religion' && item) {
            const facts = [['宗教库', item.libLabel], ['信仰类型', G.RELIGION_TYPES[item.type]], ['传播方式', G.RELIGION_SPREAD[item.spread]]];
            if (item.doctrines) for (const doctrine of G.HumanRules.DOCTRINES)
                facts.push([doctrine.label, G.HumanRules.doctrineOption(item.doctrines, doctrine.id)?.label]);
            h += factsList(facts.filter(([key, value]) => key && value));
        }
        if (kind === 'species' && item) {
            const names = d.mapTables.cultures.filter(c => c.species === item.id).map(c => c.name);
            if (names.length) h += factsList([['所属文明', names.join('、')]]);
        }
        if (point && kind !== 'country' && d.countries[point.country]) {
            const country = d.countries[point.country];
            h += '<h5>' + esc(country.name) + '</h5>' + countryProfile(d, country);
        }
        if (item && topicRow(d, kind, i).x == null) h += '<p>此项尚无可定位的范围。</p>';
        panel.innerHTML = h;
        $('legend').hidden = false;
        $('legendBtn').classList.add('open');
        $('legend').scrollTop = 0;
    }
    function flyTopic(e) {
        const row = e.target.closest('[data-fly]');
        if (!row || e.detail > 1) return;
        const [kind, id] = row.dataset.fly.split(':');
        pick(topicRow(app.data, kind, +id));
    }
    function topicSwatch(kind, i, name, color) {
        const id = kind + ':' + i, rename = kind !== 'species' && !app.data.cfg.soloRolls?.[kind];
        return `<button class="dj-pick" data-fly="${id}" ${rename ? 'data-name-id="' + id + '"' : ''} title="定位${rename ? ' · 双击改名' : ''}"><span><i style="background:${color}"></i><em>${esc(name)}</em></span></button>`;
    }
    function renderLegend() {
        if (!app.data)
            return;
        if (G.DeepMap?.layer) return G.DeepMap.legend(scaleLegend);
        const d = app.data, t = app.topic(), pal = d.pal, geo = G.Studio?.terrainPreview || d;
        $('legendTitle').textContent = (TOPIC_NAME[t] || '图') + '图例';
        const key = $('currentKey');
        key.hidden = !(t === 'scurrent' && app.sx.currents);
        if (!key.hidden && !key.firstChild) {
            const { warm, cold } = G.Render.CURRENT_INK;
            key.innerHTML = '<span style="--flow-ink:' + warm + '">暖流</span><span style="--flow-ink:' + cold + '">寒流</span>';
        }
        let h = '';
        if (t === 'terrain') {
            if (d.magic?.sites.length && app.aux.naturals) h += '<h5>魔法地貌</h5><p>海上旋纹是大漩涡，赭红火隙为永燃火原，青白冰脊为霜魂冰原。点选图上的地貌名称可查阅地方传闻。在综合地图中放大可看成片地物。</p>';
            const style = G.Render.STYLES[app.aux.style] || G.Render.STYLES.default;
            if (style.political) h += '<h5>政区底色</h5><p>陆地按国家着色，河流与海岸叠绘其上。</p>';
            else if (app.aux.elev) h += scaleLegend('海拔（米）', style.land || G.Render.RAMPS.land, [[0, '0'], [1500, '1500'], [3000, '3000'], [6000, '≥6000']]);
            if (app.aux.depth) h += scaleLegend('海深（米）', style.sea || G.Render.RAMPS.sea, [[-7000, '≥7000'], [-3500, '3500'], [0, '0']]);
            h += symLegend();
        }
        else if (t === 'compo') {
            const L = G.CompoMap ? G.CompoMap.legend() : '';
            h += `<p>地形水系与植被覆盖画在一张图上：分层淡彩与晕渲看高低，群系水彩看植被，符号按真实的起伏与植被落笔——山越高画得越大，雪线以上是雪山，林越密林冠挤得越紧。放大逐级加密。</p>`;
            h += typeof L === 'string' ? L : `<h5>地貌与植被</h5><div class="cm-legs">${L.t}</div><h5>聚落</h5><div class="cm-legs">${L.p}</div>`;
            h += '<h5>高程底色</h5><p>海拔 700 米以下以群系淡彩为主。向上逐渐叠加海拔色，积雪另由当地雪线决定。</p><div class="sw">' + G.Render.COMPO.hyp.slice(1).map(([m, color]) => `<span><i style="background:${color}"></i><em>${m} 米</em></span>`).join('') + '</div>';
            h += `<h5>交通</h5><div class="cm-legs">${typeof L === 'string' ? '' : L.r}</div><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#34546a" stroke-dasharray="4 3"/><path d="M12 4.5l3.5 2.5-3.5 2.5" fill="none" stroke="#2a4a62" stroke-width="1.2"/></svg>洋流 / 远洋航线</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#226872" stroke-dasharray="5 2.5 2 2.5"/></svg>季风往返航线</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#4b8fc6" stroke-width="1.6"/><path d="M1 7h26" stroke="#103e70" stroke-width="1.7" stroke-dasharray="5 3.2"/></svg>内河航道</span></div>`;
            h += `<h5>水系与界线</h5><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7c6-5 10 5 26 0" stroke="#4d7590" stroke-width="1.3" fill="none"/></svg>河流（放大逐级显示支流）</span><span><svg viewBox="0 0 28 14"><rect width="28" height="14" fill="#c3d5cf"/><path d="M1 3h26" stroke="#5a4a32" stroke-width="1.4"/><path d="M1 7h26" stroke="#5b7c80" stroke-width=".8" opacity=".75"/><path d="M1 10.5h26" stroke="#5b7c80" stroke-width=".8" opacity=".5"/></svg>海岸线与离岸水线</span><span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="#aec7c4" stroke="#5a4a32" stroke-width=".8"/></svg>湖泊</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#efe6cf" stroke-width="2.6"/><path d="M1 7h26" stroke="#5c3e28" stroke-width="1"/></svg>国界（叠人文图时）</span></div>`;
            if (app.aux.humA > 0)
                h += `<h5>人文叠图</h5><p>${esc((HUM_LAYERS.find(x => x[0] === app.aux.hum) || [])[1] || '')} · 不透明度 ${Math.round(app.aux.humA * 100)}%。颜色与「人文」里的同名专题图一致；叠图时符号褪成棕墨，只写够大的国名，放大后再显示部众与小国。</p>`;
        }
        else if (t === 'magic' && d.magic) {
            const m = d.magic, pick = m.schools[app.magic.mode];
            if (app.magic.mode !== 'dominant')
                h += scaleLegend((pick ? esc(pick.name) : '魔力') + '强度', G.Render.RAMPS.magic, [0, 25, 50, 75, 100].map(n => [n, String(n)]));
            h += '<h5>风系与流向</h5><div class="sw">' + m.schools.map(w => '<span><i style="background:' + w.color + '"></i><em>' + esc(w.name) + '</em></span>').join('') + '</div>';
            h += '<p>箭头指向魔风去向，金色虚线标出灵脉。圆环越大，节点越强。沿海域追踪风带，放大可看局地支流。</p>';
            h += '<h5>魔力节点 ' + m.nodes.length + ' · 灵脉 ' + m.ley.length + ' · 魔暴 ' + m.storms.length + '</h5>';
            if (d.cfg.magic.flow === 'tide') h += '<p>当前为' + SEASONS[app.season] + '。二至时南北半球交替涨落，二分时赤道潮差最大。</p>';
        }
        else if (t === 'koppen') {
          h += '<p>按四季温雨近似划分。冬干大陆性与冬干亚寒带按暖季长短和冬季严寒程度细分。指向陆地可查暖月数及夏冬雨量。表中列出各类占本世界陆地的面积比例。</p>';
          h += areaLegend(d.koppenTypes, geo.koppenShare, true);
        }
        else if (t === 'biome') {
          h += '<p>按热量、水分与海拔划分。颜色在相邻群系间渐变，各群系按其占陆地面积排序。</p>';
          h += areaLegend(d.biomeTypes, geo.biomeShare, false);
        }
        else if (t === 'soil') h += soilLegend(geo, d);
        else if (t === 'basin') {
          const colors = geo.basinPalette || pal.basin;
          const rows = geo.basins.map((outlet, i) => `<div class="geo-row"><i style="background:${palColor(colors, i + 1)}"></i><span>${esc(basinLabel(geo, i + 1))}<small>${outletType[outlet.kind]}</small></span><b>${outlet.areaKm2.toLocaleString()}</b></div>`);
          h += '<h5>主要流域 · 汇水面积（km²）</h5>' + rows.slice(0, 8).join('');
          if (rows.length > 8) h += `<details class="geo-more"><summary>其余 ${rows.length - 8} 个流域</summary>${rows.slice(8).join('')}</details>`;
          h += `<div class="geo-row"><i style="background:${palColor(colors, 0)}"></i><span>其他小流域</span></div><p>同色区域汇向同一终点。指向陆地可查出口与本地产流；河道流量还包含来自上游的水。</p>`;
        }
        else if (t === 'agri' || t === 'habit' || t === 'veg') {
          const cover = t === 'veg', ramp = G.Render.RAMPS[t], unit = cover ? '%' : '分';
          h += scaleLegend(TOPIC_NAME[t] + '（' + unit + '）', ramp, ramp.stops.map(([v]) => [v, Math.round(v * 100)]));
          h += '<p>' + { agri: '作物受积温、水分、灌溉、坡度和土壤影响；点读可比较旱季缺水、湿季积涝和冷热压力。', habit: '综合农业潜力、淡水、海岸可达性及季节水热压力。', veg: '根据热量和水分估算地表植被覆盖比例。' }[t] + '</p>';
        }
        else if (t === 'pop') {
            const mean = d.stats.populationDensityMean, stops = [[0, '#f6f1e8'], [1, '#f4dfb4'], [2, '#f2b46a'], [3, '#e07a46'], [4, '#b8403c'], [5, '#6e1d3c']];
            h += `<h5>人口密度（人/km²）</h5><div class="ramp" style="background:${grad(stops, 0, 5)}"></div><div class="ramp-l"><span>少</span><span>多</span></div><p>按本世界有人居住陆地的密度分布分级（地图区域经过平滑），无人区不参与分级。有人陆地平均密度 ${fmtDensity(mean)} 人/km²；总人口 ${fmtPop(d.stats.population)}</p>`;
        }
        else if (weatherTopics.has(t)) {
          const scales = {
            sprecip: ['降水（mm/季）', [[0, '0'], [500, '500'], [1000, '1000'], [1500, '≥1500']]],
            stemp: ['近地气温（°C）', [[-45, '≤−45'], [0, '0'], [20, '20'], [44, '≥44']]],
            smonsoon: ['季风分量（相对年均风，m/s）', [[-5, '≤−5'], [-2.5, '−2.5'], [0, '0'], [2.5, '+2.5'], [5, '≥+5']]],
            scurrent: ['洋流热量贡献（°C）', [[-5, '≤−5'], [-2, '−2'], [0, '0'], [2, '+2'], [5, '≥+5']]]
          };
          const [title, ticks] = scales[t];
          h += scaleLegend((t === 'scurrent' ? '全年' : SEASONS[app.season]) + ' · ' + title, G.Render.RAMPS[t], ticks);
          if (t === 'smonsoon') h += '<p>青绿表示相对全年平均风更偏向陆地，棕色表示更偏向海洋。浅灰蓝为海面，米白为陆地。底色显示区域季风，箭头显示当季实际风向。切换冬夏可检查风向是否反转。</p>';
          if (t === 'scurrent') h += '<p>底色表示全年洋流对海温和沿岸气温的影响。粗线描绘主要环流，细线沿邻近海水的真实流向展开。放大可查看区域支流。</p>';
          h += seasonSym();
        }
        else if (t === 'plates') {
            if (d.info.geologyStatus === 'not-generated')
                h += '<p>这张图纸未定义板块构造；当前仅展示地图范围。</p>';
            else if (d.info.geologyStatus === 'hypothetical')
                h += '<p>假想构造：依照导入地形生成，并非从图片反推出真实板块历史。</p>';
            h += `<h5>构造边界</h5><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#2f5b4f" stroke-width="2.4"/><path d="M9 7l3-5 3 5z" fill="#2f5b4f"/></svg>汇聚边界（造山 / 海沟 / 岛弧）</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#d14b42" stroke-width="2"/></svg>离散边界（洋中脊 / 裂谷）</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#e09a37" stroke-width="1.7" stroke-dasharray="5 3"/></svg>转换断层</span></div>`;
            h += `<h5>板块</h5><div class="sw">${d.plates.map((p, i) => `<span data-name-id="plate:${i}"><i style="background:${palColor(pal.plate, i)}"></i><em>${p.name}</em></span>`).join('')}</div>`;
        }
        else if (t === 'poi' || t === 'heritage') {
            h += G.PoiUI ? G.PoiUI.renderLegendHtml(app, d) : '<p>兴趣点地图</p>';
        }
        else if (t === 'dejure') {
            if (app.djData !== d) {
                app.djData = d;
                app.djSel = -1;
            }
            const L = (d.dejure || []).map((o, i) => [o, i]), fam = L.some(([o]) => o.chain && o.chain.length), root = !!app.djRoot && fam;
            const nm = o => root ? app.dejureRootName(o) : app.dejureName(o);
            const inView = ([o]) => root ? (o.isRoot && (!o.chain || !o.chain.length)) : o.isTop !== false;
            const size = o => root ? (o.regionsAll || o.regions) : o.regions;
            const emp = L.filter(x => x[0].rank === 'e' && inView(x)).sort((a, b) => size(b[0]) - size(a[0])), kin = L.filter(x => x[0].rank === 'k' && inView(x)).sort((a, b) => size(b[0]) - size(a[0]));
            const row = ([o, i]) => `<span class="dj-pick${app.djSel === i ? ' on' : ''}" data-dj="${i}" title="${esc(nm(o) + ' · ' + G.HistoryDate.label(o.created) + '由' + o.founder + '所立' + (o.vacant ? ' · 空缺' : o.holderName ? ' · 今属' + o.holderName : '') + ' · 点击看法理内的国家')}"><i style="background:${palColor(pal.dejure, i)}${o.vacant ? ';opacity:.75' : ''}"></i><em>${esc(nm(o))}${o.formName && o.form !== 'unitary' ? `<small> ${esc(o.formName)}</small>` : ''}${o.vacant ? '<small> 空缺</small>' : ''}</em></span>`;
            if (fam)
                h += `<div class="dj-seg"><button data-djv="0" class="${root ? '' : 'on'}">直属头衔</button><button data-djv="1" class="${root ? 'on' : ''}">按法统</button></div>`;
            h += root ? `<p>按法统看：在旧帝国法理之内兴起的帝国，仍画作旧帝国的一部分（淡虚线是法统内部各帝国的分界）。帝国的法理一旦确立便很难消亡——无人承继只是空缺，只有下辖王国尽数离去才断绝。</p>`
                : `<p>每片土地法理上直属的最高头衔：在帝国之内画帝国，否则画王国。法理只沿陆路与窄海峡连成一片；被一国连续统治够久（无法理 30 年、空缺头衔 60 年、他人头衔 120 年）就并入他相邻的王国。帝国无人承继只是空缺，法理照旧存在。帝位怎样运转看法理内的地形：平原大河是<b>大一统</b>，山地破碎是<b>共主邦联</b>，门户向草原敞开是<b>松散宗主</b>，牧地为主是<b>草原汗统</b>。${fam ? '切到“按法统”看各帝国的承继关系。' : ''}</p>`;
            const sel = app.djSel >= 0 ? (d.dejure || [])[app.djSel] : null;
            if (sel) {
                const o = sel, i = app.djSel, all = root && o.membersAll, M = all ? o.membersAll : o.members || [], n = all ? o.memberAllN : o.memberN, none = all ? o.unruledAll : o.unruled;
                const cname = k => { const c = d.countries[k]; if (!c)
                    return ['—', '']; const L2 = c.liege !== undefined && c.liege >= 0 ? d.countries[c.liege] : null; return [app.nameOf ? app.nameOf('country:' + k, c.name) : c.name, L2 ? '奉' + (L2.short || L2.name) + '为宗主' : '']; };
                const bar = (k, f) => { const [a, b] = cname(k); return `<span class="dj-mem" data-name-id="country:${k}" title="${esc(a + (b ? ' · ' + b : '') + ' · 占法理之地 ' + Math.round(f * 100) + '%')}"><i style="background:${palColor(pal.country, k)}"></i><b>${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}</b><s><u style="width:${Math.max(2, f * 100).toFixed(1)}%"></u></s><em>${f < 0.01 ? '<1' : Math.round(f * 100)}%</em></span>`; };
                h += `<div class="dj-card"><div class="dj-hd"><i style="background:${palColor(pal.dejure, i)}"></i><b>${esc(nm(o))}</b><small>${o.rank === 'e' ? '帝国' : '王国'}</small>${o.x !== null && o.x !== undefined ? `<button data-djfly="${i}" title="在地图上找到它">定位</button>` : ''}<button data-djx="1" title="收起">✕</button></div>`
                    + `<p>${G.HistoryDate.label(o.created)}由${esc(o.founder)}所立 · ${o.vacant ? '空缺（' + G.HistoryDate.label(o.vacantSince) + '起无人承继）' : (o.holderTitle || '持有者') + ' ' + esc(o.holderName || '—')}</p>`
                    + (o.formName ? `<p class="dj-form"><b>${esc(o.formName)}</b>${o.reformed ? '<small>由共主邦联改革而来</small>' : ''}<br>${esc(o.formDesc)}${o.terrain ? `<span>法理之内：崎岖 ${Math.round(o.terrain.rug * 100)} · 牧地 ${Math.round(o.terrain.pasture * 100)}% · 草原门户 ${Math.round(o.terrain.exposure * 100)}%</span>` : ''}</p>` : '')
                    + (o.chain && o.chain.length ? `<p class="dj-chain">法理上仍属 ${o.chain.map(x => `<b>${esc(x)}</b>`).join(' · ')}</p>` : '')
                    + (o.heirs && o.heirs.length ? `<p class="dj-chain">其法理之内另立 ${o.heirs.map(x => `<b>${esc(x)}</b>`).join('、')}</p>` : '')
                    + `<h6>法理范围内现存的国家 <small>${n} 国${all ? ' · 含整个法统' : ''}${o.form === 'confed' && !o.vacant ? ' · 各自独立，共奉 ' + esc(o.holderName || '') + ' 为共主' : o.form === 'suzerain' && !o.vacant ? ' · 名义上奉 ' + esc(o.holderName || '') + ' 为宗主' : ''}</small></h6>`
                    + (M.length ? `<div class="dj-mems">${M.map(([k, f]) => bar(k, f)).join('')}${n > M.length ? `<span class="dj-more">另有 ${n - M.length} 国</span>` : ''}</div>` : '<p>法理之内已没有国家。</p>')
                    + (none > 0.005 ? `<p class="dj-none">另有 ${Math.round(none * 100)}% 是无国家的部族与荒野</p>` : '');
                if (o.rank === 'e' && o.kingdomsInfo && o.kingdomsInfo.length && (!root || !o.membersAll || true)) {
                    const KI = root ? o.kingdomsInfo : o.kingdomsInfo.filter(K => !K.sub);
                    if (KI.length)
                        h += `<h6>法理王国 <small>${KI.length}</small></h6><div class="dj-kings">${KI.map(K => `<p><b>${esc(app.noPrefix && K.bare ? K.bare + K.suffix : K.name)}</b>${K.sub ? `<small>属${esc(K.sub)}</small>` : ''}<span>${K.vacant ? '空缺' : '持有 ' + esc(K.holderName || '—')}</span><em>${K.members.slice(0, 4).map(([k, f]) => esc(cname(k)[0]) + ' ' + Math.round(f * 100) + '%').join('、') || '无国家'}</em></p>`).join('')}</div>`;
                }
                h += '</div>';
            }
            if (emp.length)
                h += `<h5>法理帝国 <small>${emp.length}${root ? ' 个法统' : ''}</small></h5><div class="sw">${emp.map(row).join('')}</div>`;
            h += `<h5>法理王国 <small>${kin.length}</small></h5><div class="sw">${kin.slice(0, 24).map(row).join('')}</div>`;
            if (kin.length > 24)
                h += `<p>另有 ${kin.length - 24} 个王国；在地图上点一处也能看它的法理。</p>`;
            h += `<div class="sw" style="margin-top:8px"><span><i style="background:#e4ddcf"></i><em>有国家而尚无法理</em></span><span><i style="background:#efe6d2"></i><em>部落与游牧空间</em></span></div><p>点名称或在地图上点一处，查看这个头衔法理之内现存的国家。颜色较浅的是空缺头衔：法统犹在，无人承继。</p>`;
        }
        else if (t === 'system' && G.AdminSys) {
            const A = G.AdminSys, cnt = {}, area = {}, list = {};
            let tot = 0;
            d.countries.forEach((k, i) => { const c = A.mapClass(k); cnt[c] = (cnt[c] || 0) + 1; area[c] = (area[c] || 0) + (k.area || 0); tot += k.area || 0; (list[c] = list[c] || []).push([k, i]); });
            const arcane=d.magic ? A.MAGIC_KEYS.filter(c=>cnt[c]) : [];
            const n=arcane.reduce((v,c)=>v+cnt[c],0);
            h += '<p>同一制度使用同一颜色，附庸颜色较浅。点击国名定位，点地图查看一国详情。' + (d.info.hasHistory ? '历史的「制度」图层可回看历次变化。' : '') + '</p>';
            if (n) h += '<p><b>法师参政 · '+n+' 国</b>　按原有权力结构分别着色。君主个人会施法并不代表法师集团已参政。</p>';
            for (const c of [...arcane,...A.ORDER.filter(k=>!A.MAGIC_KEYS.includes(k))]) {
                if (!cnt[c])
                    continue;
                const col = palColor(pal.system, (list[c].find(([k]) => !d.countries[k.liege]) || list[c][0])[1]);
                const top = list[c].sort((a,b) => b[0].pop - a[0].pop).slice(0, 4);
                h += `<h5><i class="sys-sw" style="background:${col}"></i>${A.NAME[c]} <small>${cnt[c]} 国 · ${Math.round(area[c] / Math.max(1, tot) * 100)}% 国土</small></h5><p class="sys-desc">${A.DESC[c]}</p><div class="sw">${top.map(([k, i]) => topicSwatch('country', i, k.name, palColor(pal.system, i))).join('')}${list[c].length > 4 ? `<span><em>等 ${list[c].length} 国</em></span>` : ''}</div>`;
            }
            if (!d.countries.length) h += '<p>当前地图还没有国家。</p>';
            h += `<div class="sw" style="margin-top:8px"><span><i style="background:#efe6d2"></i><em>无国家的部落与游牧空间</em></span><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>无人荒野 / 冰盖</em></span></div>`;
        }
        else {
            const pk = topicKind(t), list = topicItems(d, pk);
            const items = list.map((x, i) => [x, i]);
            if (pk === 'country')
                items.sort((a, b) => b[0].pop - a[0].pop);
            if (t === 'language')
                h += '<p>自动推演的语言分布来自初始人文阶段，手动设定以编辑结果为准。</p>';
            if (t === 'species') h += d.info.hasHistory ? '<p>按当地主要种族着色，区域人口可以混居。</p>' : '<p>按绘制的文明所属种族着色。</p>';
            h += `<h5>${TOPIC_NAME[t]}${t === 'govern' ? ' · 颜色越淡，实际控制越弱' : ''}</h5>`;
            if (!items.length) h += `<p>暂无${topicKinds[pk]}。</p>`;
            else h += `<p>点击名称定位，点地图查看当地详情。</p><div class="sw">${items.slice(0, 24).map(([x,i]) => topicSwatch(pk, i, x.name, palColor(pal[pk], i))).join('')}</div>`;
            if (items.length > 24)
                h += `<p>另有 ${items.length - 24} 项，可在搜索框中查找。</p>`;
            if (pk === 'country') h += `<div class="sw" style="margin-top:8px"><span><i style="background:#efe6d2"></i><em>部落与游牧空间</em></span><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>无人荒野 / 冰盖</em></span></div>`;
            else h += `<div class="sw" style="margin-top:8px"><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>未划入${topicKinds[pk]}</em></span></div>`;
            if (pk === 'country') {
                const vas = d.countries.map((k, i) => [k, i]).filter(([k]) => k.liege !== undefined && d.countries[k.liege]);
                if (vas.length)
                    h += `<h5>附庸国 <small>${vas.length} 国 · 内填国色，边框为宗主色</small></h5><div class="sw">${vas.slice(0, 12).map(([k, i]) => { const L = d.countries[k.liege], c = palColor(pal.country, i), lc = palColor(pal.country, k.liege); return `<span class="dj-pick" data-fly="country:${i}" data-name-id="country:${i}" title="${esc(k.name)} 奉 ${esc(L.name)} 为宗主"><i style="background:${c};box-shadow:inset 0 0 0 1.5px ${lc}"></i><em>${esc(k.short || k.name)} → ${esc(L.short || L.name)}</em></span>`; }).join('')}</div>`;
            }
        }
        if (topicKinds[topicKind(t)]) h = '<div id="topicSummary"></div>' + h;
        $('legend').innerHTML = h;
    }
    function seasonSym() {
      const { wind, pressure, currents, srivers } = app.sx;
      const arrow = (color, text) => `<span><svg viewBox="0 0 28 14"><path d="M3 7h20M23 7l-5-3M23 7l-5 3" fill="none" stroke="${color}" stroke-width="1.7"/></svg>${text}</span>`;
      let symbols = wind ? arrow('#37465a', '箭头指向风吹去的方向，长度表示风速') : '';
      if (currents) {
        const ink = G.Render.CURRENT_INK;
        const stream = (color, name) => `<span><svg viewBox="0 0 28 14" aria-hidden="true"><g fill="none" stroke="${color}" stroke-linecap="round"><path d="M1 9C10 10 13 3 20 4" stroke-width="1.8"/><path d="M2 6C10 7 12 1 18 2M4 12C11 12 15 6 19 7" stroke-width=".75"/></g><path d="m26 4-7-3 1 3-1 3z" fill="${color}"/></svg>${name}</span>`;
        symbols += stream(ink.warm, '暖流') + stream(ink.cold, '寒流') + stream(ink.neutral, '近中性洋流');
      }
      if (pressure) symbols += '<span><b>H / L</b>参考气压的高压 / 低压中心，等压距 4 hPa</span>';
      if (srivers) symbols += '<span>蓝色虚线 · 当季流量低于该河段年平均的四分之一</span>';
      const note = currents ? '<p>箭头指向下游。流经海水的温度偏差超过 +' + G.Render.CURRENT_INK.threshold + ' °C 标为暖流，低于 −' + G.Render.CURRENT_INK.threshold + ' °C 标为寒流。在辅助图层中开启「道路与航线」，可对照观察航线如何顺应洋流与季风展开。</p>' : '';
      return (symbols ? '<h5>当前叠图</h5><div class="sym">' + symbols + '</div>' + note : '') + '<p>指向地图可查看当地读数。</p>';
    }
    $('legend').addEventListener('change', e => {
        const pfEl = e.target.closest('[data-pf]');
        if (pfEl) { app.poiFilter = app.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' }; app.poiFilter[pfEl.dataset.pf] = pfEl.checked ? 1 : 0; map.draw(); return; }
        const wbEl = e.target.closest('[data-wb]');
        if (wbEl) { app.wonderBase = app.wonderBase || {}; app.wonderBase[wbEl.dataset.wb] = wbEl.checked ? 1 : 0; map.draw(); return; }
        const wkEl = e.target.closest('[data-wkc]');
        if (wkEl) { app.workCat = app.workCat || { water: 1, transport: 1, defense: 1, reclaim: 1 }; app.workCat[wkEl.dataset.wkc] = wkEl.checked ? 1 : 0; map.draw(); return; }
        const ncEl = e.target.closest('[data-nc]');
        if (ncEl) { app.natCat = app.natCat || { peak: 1, water: 1, canyon: 1, coast: 1, wild: 1 }; app.natCat[ncEl.dataset.nc] = ncEl.checked ? 1 : 0; map.draw(); return; }
        const c = e.target.closest('[data-her]');
        if (!c) return;
        app.herCat = app.herCat || { religious: 1, war: 1, culture: 1 };
        app.herCat[c.dataset.her] = c.checked ? 1 : 0;
        map.draw();
    });
    $('legend').addEventListener('click', flyTopic);
    $('legend').addEventListener('click', e => {
        if (!app.data)
            return;
        const stBtn = e.target.closest('[data-poi-st]');
        if (stBtn) {
            app.poiFilter = app.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' };
            app.poiFilter.status = stBtn.dataset.poiSt;
            app.poiFilter.showLost = stBtn.dataset.poiSt === 'ruin';
            renderLegend();
            map.draw();
            return;
        }
        if (e.target.closest('[data-poi-lists]')) {
            G.PoiUI && G.PoiUI.openWonderLists(app);
            return;
        }
        const v = e.target.closest('[data-djv]');
        if (v) {
            app.djRoot = v.dataset.djv === '1';
            map.refreshRaster();
            map.draw();
            renderLegend();
            return;
        }
        if (e.target.closest('[data-djx]')) {
            app.djSel = -1;
            renderLegend();
            return;
        }
        const f = e.target.closest('[data-djfly]');
        if (f) {
            const o = app.data.dejure[+f.dataset.djfly];
            if (o && o.x !== null)
                map.flyTo(o.x, o.y, Math.max(1.6, map.zoomRel ? map.zoomRel() : 2));
            return;
        }
        const p = e.target.closest('[data-dj]');
        if (p) {
            const i = +p.dataset.dj;
            app.djSel = app.djSel === i ? -1 : i;
            renderLegend();
            $('legend').scrollTop = 0;
        }
    });
    app.selectDejure = i => { if (!(i >= 0))
        return; app.djSel = i; $('legend').hidden = false; $('legendBtn').classList.add('open'); renderLegend(); $('legend').scrollTop = 0; };
    $('legendBtn').onclick = () => { $('legend').hidden = !$('legend').hidden; $('legendBtn').classList.toggle('open', !$('legend').hidden); };
    // ---------- 信息 ----------
    function renderInfo() {
        const d = app.data;
        if (!d)
            return;
        const c = d.cfg, s = d.stats, st = app.state;
        const q = id => { const qq = G.Config.Q.find(x => x.id === id); const o = G.Config.optOf(qq, st.a[id]) || qq.o[0]; return o[1] + (o[2] ? ' · ' + o[2] : ''); };
        const polarName = { land: '有大陆', ocean: '以海洋为主', separate: '单独大陆', imported: '按导入图纸' };
        const kv = (a) => `<dl class="kv">${a.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
        const pal = d.pal;
        const missing=(d.info.ancientSelection||[]).filter(k=>!d.naturals.some(n=>n.proto==='magic-'+G.DataNaturals.ancientKeys[k]));
        const ranked = d.countries.map((k,i) => [k,i]).sort((a,b) => b[0].pop - a[0].pop);
        const group = (kind,i,k,sub = '') => `<button data-fly="${kind}:${i}" ${kind !== 'species' && !d.cfg.soloRolls?.[kind] ? 'data-name-id="' + kind + ':' + i + '"' : ''}><i style="background:${palColor(pal[kind], i)}"></i><em>${esc(k.name)}</em><small>${esc(sub)}</small></button>`;
        $('infoBody').innerHTML = `
      <h3>${esc(app.names.world || s.worldName + '星')}</h3>
      ${kv([['种子', c.seed], ['网格', `${d.W} × ${d.H}`], ['推演用时', (d.info.ms / 1000).toFixed(1) + ' 秒']])}
      <h3>天文</h3>
      ${kv([['恒星', q('star')], ['半径', c.radius + ' km'], ['一天', c.day + ' 小时'], ['自转', c.retro ? '逆行' : '顺行'], ['公转', `${c.yearDays} 日 · 轴倾角 ${c.tilt}°`], ['卫星与星环', q('moons')], ['环流带', `哈德来 ${d.info.hE}° · 费雷尔 ${d.info.fE}°`]])}
      <h3>地质</h3>
      ${c.magic?.terrain && (c.magic.ancient!=='none' || d.naturals.some(n=>n.metrics?.ancient)) ? kv([['远古地貌',d.naturals.filter(n=>n.metrics.ancient).map(n=>esc(n.name)+' · '+n.metrics.spanKm+' km').join('、') || ((d.info.terrain && !st.creation) || app.isBuiltinEarth() ? '保留底图原始岸线' : c.magic.ancient==='rare' ? '本次没有形成远古地貌' : '未找到符合地形要求的地点')]]) : ''}
      ${missing.length ? kv([['未形成', (c.magic.ancient==='mixed' ? '目标 '+d.info.ancientTarget+' 种，剩余候选 ' : '')+missing.map(k=>G.DataNaturals.ancientNames[k]).join('、')+'（没有足够的适宜海岸或连续陆地）']]) : ''}
      ${d.info.terrainEdited ? kv([['当前地形', '按编辑后的高程更新气候与水系']]) : ''}
      ${app.isBuiltinEarth() ? kv([['底图', '实测板块、地形、河流与湖泊'], ['其余图层', '按当前引擎推演']]) : ''}
      ${d.info.terrain && st.terrainInput ? kv([['原始图纸', esc((st.terrainInput.source?.asset || st.terrainInput.asset).name)], ['算法介入', d.info.terrain.intervention + ' / 100'], ['高程依据', st.terrainInput.processing ? '根据上传图片自动估算' : '原始灰度高度图']]) : ''}
      ${kv([['板块', app.isBuiltinEarth() ? d.info.plates + ' 块 · 实测' : d.info.geologyStatus === 'not-generated' ? '图纸未提供构造信息' : d.info.geologyStatus === 'hypothetical' ? `${d.info.plates} 块 · 假想构造` : `${d.info.plates} 块 · ${q('plates').split(' · ')[1]}`], ['初始陆地占比', app.isBuiltinEarth() ? '依实测地形' : c.terrainInput ? '依导入图纸及介入设置' : Math.round(c.land * 100) + '%'], ['湖面占陆域（含湖）', (d.info.lakeLandShare * 100).toFixed(2) + '%'], ['北极', polarName[d.info.polar.N]], ['南极', polarName[d.info.polar.S]], ['新大陆', d.info.newWorld ? (app.isBuiltinEarth() ? '北美洲、南美洲及其附属岛屿' : '有') : '无'], ['最高峰', Math.round(d.info.maxE) + ' m'], ['最深海沟', Math.round(-d.info.minE) + ' m']])}
      <h3>文明</h3>
      ${kv([['时代', !d.info.hasHistory ? '当前编辑地图 · 尚未推演历史' : s.endYear ? `文明纪元第 ${s.endYear} 年 · ${G.Config.ageLabel(s.endYear)}` : q('era')], ...(d.travel?.maritime ? [['航海能力', `${d.travel.maritime.shipName} · ${d.travel.maritime.label}（单程约 ${d.travel.maritime.maxKm.toLocaleString()} km）`]] : []), ['人口规模', q('era')], ['总人口', fmtPop(s.population)], ['环境承载区间', fmtPop(s.supportRange[0]) + ' – ' + fmtPop(s.supportRange[1])], ['道路 / 海运航线 / 桥梁', `${s.roads} / ${s.seaRoutes} / ${s.bridges}`], ['边疆部族', s.tribes], ['国家', s.countries], ...(s.looseCountries !== undefined ? [['其中游牧、部落等松散政体', s.looseCountries]] : []), ['省份', s.provinces], ['聚落', s.settlements], ['种族 / 文明 / 语言 / 宗教', `${d.species.length} / ${s.cultures} / ${s.languages} / ${s.religions}`], ['无国家管辖陆地（含无人区）', Math.round(s.tribalShare * 100) + '%'], ['有人陆地中的无国家管辖区', (s.independentInhabitedShare * 100).toFixed(1) + '%']])}
      <h3>国家档案</h3>
      ${ranked.length ? `<select id="countryArchive" aria-label="选择国家">${ranked.map(([k,i]) => `<option value="${i}">${esc(k.name)} · ${fmtPop(k.pop)}</option>`).join('')}</select><div id="countryRecord"></div>` : '<p>暂无国家</p>'}
      <h3>种族与文明</h3>
      ${d.species.map((s,j) => {
          const civs = d.mapTables.cultures.map((c,i) => [c,i]).filter(([c]) => c.species === s.id);
          return `<div class="list">${group('species', j, s, civs.length + ' 个文明')}${civs.map(([k,i]) => group('culture', i, k, k.library)).join('')}</div>`;
      }).join('')}
      <h3>语言</h3>
      <div class="list">${d.mapTables.languages.map((k,i) => group('language', i, k, d.mapTables.cultures[k.culture]?.name)).join('')}</div>
      <h3>宗教</h3>
      <div class="list">${d.mapTables.religions.map((k,i) => group('religion', i, k, k.libLabel)).join('')}</div>`;
        const select = $('countryArchive');
        if (select) {
            const update = () => {
                const i = +select.value, k = d.countries[i];
                $('countryRecord').innerHTML = `<div class="list">${group('country', i, k, '地图定位')}</div>` + countryProfile(d, k);
            };
            select.onchange = update;
            update();
        }
    }
    $('infoBody').addEventListener('click', flyTopic);
    // ---------- 地图风格预设 ----------
    const STYLE_LIST = [['default', '地形（默认）', '分层设色与晕渲，外海测绘十字', ['#bcd98f', '#e6b878', '#a6d2ea']], ['antique', '古典羊皮纸', '褐色纸本，宋体注记', ['#e2cf9f', '#a87e58', '#bcc8b7']],
        ['modern', '现代简洁', '浅色地形、橙色道路与蓝色水系', ['#f7f8f7', '#f59c32', '#abcaf7']], ['nautical', '航海图', '海洋分深度带，陆地素色', ['#f2e2ae', '#a6cfe2', '#dceaf2']],
        ['blueprint', '蓝图', '工程蓝底白线', ['#1a4478', '#3a76b4', '#e8f2ff']], ['ink', '水墨', '宣纸水墨，浓淡晕渲', ['#ece7dc', '#8f877b', '#3b3732']], ['night', '夜间', '深色底图，护眼', ['#0f1c2e', '#344030', '#5e7d99']],
        ['political', '政区图', '粉彩国家色块，细线国界', ['#f7c8d8', '#f8efa2', '#a9d4ee']]];
    function renderStyles() {
        $('styleGrid').innerHTML = STYLE_LIST.map(([k, n, d, c]) => `<button class="style-card${app.aux.style === k ? ' on' : ''}" data-style="${k}"><i style="background:linear-gradient(135deg,${c[0]} 0 40%,${c[1]} 40% 70%,${c[2]} 70%)"></i><b>${n}</b><small>${d}</small></button>`).join('');
    }
    $('styleGrid').addEventListener('click', e => {
        const b = e.target.closest('[data-style]');
        if (!b)
            return;
        app.aux.style = b.dataset.style;
        try {
            localStorage.setItem('planet-map-style', app.aux.style);
        }
        catch (er) { /* */ }
        document.body.dataset.mapStyle = app.aux.style;
        renderStyles();
        renderLegend();
        map.refreshRaster();
        map.draw();
    });
    document.body.dataset.mapStyle = app.aux.style;
    // ---------- 搜索 ----------
    let index = [];
    function buildIndex() {
        const d = app.data;
        index = [];
        for (const kind of Object.keys(topicKinds))
            topicItems(d, kind).forEach((o,i) => index.push(topicRow(d, kind, i)));
        const TIER = { metropolis: '大都会', city: '城市', town: '城镇', site: '聚落' };
        d.cities.forEach((c, ci) => index.push({ ci, n: c.name, keywords:c.treeCity?'树下城 树中城 树洞城':'' , t: c.pop === 0 ? '无人聚落' : c.treeCity ? '树中城' : c.refuge ? ({monastery:'冰原隐修城',geothermal:'冰原地热谷城',dome:'冰原冰穹城'})[c.refuge.kind] : c.ancientPort ? (c.ancientPort==='root'?'母树根港':'环海海峡港') : (c.capital !== undefined ? '首都 · ' : c.seat !== undefined ? '省会 · ' : '') + (c.tier === 'site' ? '聚落' : TIER[c.populationTier || c.tier] || '城镇'), x: c.x, y: c.y, z: 10, pop: c.pop }));
        (d.forts || []).forEach(f => { const info = G.FortLifecycle.search(f, Infinity, d.cities, false); if (info)
            index.push({ fort: f.id, n: app.nameOf('fort:' + f.id, f.name), keywords:'边关 关塞 '+info.t, ...info }); });
        const tn = { ridge: '山岭', hills: '丘陵', range: '山脉', plateau: '高原', plain: '平原', basin: '盆地', peninsula: '半岛', bay: '海湾', snow: '雪山', peak: '山峰', ocean: '大洋', sea: '海域', continent: '大陆', island: '岛屿', lake: '湖泊' };
        d.labels.forEach(l => index.push({ n: l.name, t: tn[l.type] || '地貌', x: l.x, y: l.y, z: l.type === 'ocean' || l.type === 'continent' ? 1.6 : l.type === 'peak' || l.type === 'snow' ? 12 : 4, pop: l.h }));
        d.plates.forEach(p => index.push({ n: p.name, t: '板块', x: p.x, y: p.y, z: 1.4, plate: true }));
        (d.tribes || []).forEach(t => index.push({ n: t.name, t: '部族', x: t.x, y: t.y, z: 4 }));
        (d.jimis || []).forEach(t => index.push({ n: t.name, t: '羁縻', x: t.x, y: t.y, z: 5 }));
        (d.riverNames || []).forEach(r => { if (!r.offRiver)
            index.push({ n: r.name, t: '河流', x: r.x, y: r.y, z: r.tier >= 2 ? 9 : r.tier === 1 ? 6 : 5 }); });
        (d.wonders || []).forEach(w => {
            const b = G.DataWonders && G.DataWonders.BASES[w.base];
            index.push({ n: app.nameOf('wonder:' + w.id, w.name), t: '奇观 · ' + (b ? b.name : w.base), x: w.x, y: w.y, z: 8, wonder: w.id, pop: (w.prestige || 70) * 1e5 });
        });
        (d.works || []).forEach(wk => {
            const c = G.DataWorks && G.DataWorks.CATS[wk.cat];
            index.push({ n: app.nameOf('work:' + wk.id, wk.name), t: '重大工程 · ' + (c ? c.name : wk.cat), x: wk.x, y: wk.y, z: 6, work: wk.id, pop: (wk.prestige || 70) * 8e4 });
        });
        (d.naturals || []).forEach(nat => {
            const c = G.DataNaturals && G.DataNaturals.CATS[nat.cat];
            index.push({ n: app.nameOf('natural:' + nat.id, nat.name), t: '自然胜景 · ' + (c ? c.name : nat.cat), keywords:nat.proto==='magic-spine'?'巨兽遗脊 巨大生物残骸 巨兽遗骸 巨兽残骸 骸骨 化石':nat.proto==='magic-worldtree'?'望海母树 巨树 世界树':G.DataNaturals.BY_ID[nat.proto]?.name, x: nat.x, y: nat.y, z: 7, natural: nat.id, pop: (nat.prestige || 75) * 9e4 });
        });
        (app.customLabels || []).forEach(cl => {
            if (!cl?.text || !cl.pts?.length)
                return;
            const c = G.Inscribe ? G.Inscribe.centerOf(cl, d.W) : cl.pts[0];
            if (c) {
                const flyZ = G.Inscribe?.LEVELS?.[cl.minLv ?? 0]?.fly || 2.5;
                index.push({ n: cl.text, t: '嵌字', x: c[0], y: c[1], z: flyZ, customLabel: cl.id });
            }
        });
    }
    let resSel = 0, resList = [];
    $('q').addEventListener('input', () => {
        const v = $('q').value.trim();
        if (!v || !app.data) {
            $('results').hidden = true;
            return;
        }
        const history = G.Timeline && G.Timeline.on ? G.Timeline.data : null, selectedYear = history ? G.Timeline.year : Infinity;
        resList = index.map(r => {
            if (!history || !r.fort)
                return r;
            const f = (history.forts || []).find(x => x.id === r.fort), info = f && G.FortLifecycle.search(f, selectedYear, history.cities, true);
            return info ? { ...r, ...info } : null;
        }).filter(r => r && (r.n.includes(v) || r.keywords?.includes(v) || (r.ci!=null && (app.data.cities[r.ci].treeCity||app.data.cities[r.ci].refuge||app.data.cities[r.ci].ancientPort) && r.t.includes(v)))).sort((a, b) => (Number(!a.n.includes(v)) - Number(!b.n.includes(v))) || (a.n.indexOf(v) - b.n.indexOf(v)) || ((b.pop || 1e9) - (a.pop || 1e9))).slice(0, 9);
        resSel = 0;
        $('results').innerHTML = resList.length ? resList.map((r, i) => `<button data-i="${i}" class="${i ? '' : 'on'}"><span>${esc(r.n)}</span><small>${esc(r.t)}</small></button>`).join('') : '<button disabled><span>没有找到</span></button>';
        $('results').hidden = false;
    });
    $('q').addEventListener('keydown', e => {
        if ($('results').hidden)
            return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            resSel = (resSel + (e.key === 'ArrowDown' ? 1 : -1) + resList.length) % resList.length;
            [...$('results').children].forEach((b, i) => b.classList.toggle('on', i === resSel));
            e.preventDefault();
        }
        if (e.key === 'Enter' && resList[resSel])
            pick(resList[resSel]);
        if (e.key === 'Escape')
            $('results').hidden = true;
    });
    $('results').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b)
        pick(resList[+b.dataset.i]); });
    function pick(r) {
        $('results').hidden = true;
        $('q').value = r.n;
        if (r.kind) {
            if (!G.Timeline?.on && !G.Studio?.isOpen) {
                if (app.tab !== 'human' || topicKind(app.topic()) !== r.kind) app.setTopic('human', r.kind);
                topicSummary(r.kind, r.i);
            }
            if (r.x == null) return;
        }
        if (r.plate && app.tab !== 'plates') {
            app.tab = 'plates';
            renderPanel();
            onTopicChange();
        }
        if ((r.ci !== undefined || r.fort) && !app.aux.cities) {
            app.aux.cities = true;
            renderPanel();
        } // 搜到的城市要看得见：当前专题关着城市时为它打开
        if (r.wonder && app.data) {
            const w = (app.data.wonders || []).find(x => x.id === r.wonder);
            if (w && !app.aux.wonders) { app.aux.wonders = true; renderPanel(); }
        }
        if (r.work && app.data) {
            const wk = (app.data.works || []).find(x => x.id === r.work);
            if (wk && !app.aux.works) { app.aux.works = true; renderPanel(); }
        }
        if (r.natural && app.data) {
            const nat = (app.data.naturals || []).find(x => x.id === r.natural);
            if (nat && !app.aux.naturals) { app.aux.naturals = true; renderPanel(); }
        }
        if (r.t === '河流' && !app.aux.rivers) {
            app.aux.rivers = true;
            renderPanel();
        }
        if ((r.customLabel || /山|高原|平原|盆地|半岛|海|湾|湖|岛|大陆|大洋|丘陵|岭|地貌/.test(r.t)) && !app.aux.names) {
            app.aux.names = true;
            renderPanel();
        }
        showGlobe(false);
        map.flyTo(r.x, r.y, r.z);
        app.highlight = { x: r.x, y: r.y, t: performance.now(), n: r.n };
        if (r.wonder && app.data) {
            const w = (app.data.wonders || []).find(x => x.id === r.wonder);
            if (w) {
                if (G.PoiUI && G.PoiUI.openWonder) G.PoiUI.openWonder(app, w);
                else if (G.City && G.City.openWonder) G.City.openWonder(w);
            }
        }
        else if (r.work && app.data) {
            const wk = (app.data.works || []).find(x => x.id === r.work);
            if (wk && G.PoiUI && G.PoiUI.openWork) G.PoiUI.openWork(app, wk);
        }
        else if (r.natural && app.data) {
            const nat = (app.data.naturals || []).find(x => x.id === r.natural);
            if (nat && G.PoiUI && G.PoiUI.openNatural) G.PoiUI.openNatural(app, nat);
        }
        else if (r.fort && G.City) {
            const f = (app.data.forts || []).find(x => x.id === r.fort);
            if (f)
                G.City.openFort(f, G.Timeline && G.Timeline.on ? G.Timeline.year : Infinity);
        }
        else if (r.ci !== undefined && G.City)
            G.City.open(r.ci);
        const tick = () => { map.draw(); if (performance.now() - app.highlight.t < 2600)
            requestAnimationFrame(tick); };
        tick();
    }
    document.addEventListener('pointerdown', e => { if (!e.target.closest('.search'))
        $('results').hidden = true; if (!e.target.closest('#menu') && !e.target.closest('[data-tool=menu]'))
        $('menu').hidden = true; });
    // ---------- 工具 ----------
    const tools = { route: [null, null], routeRes: null, pick: -1, measure: [], markers: [] }; // route：起点、途经点…、终点
    function setTool(t, btnKey) {
        if (t && t!=='hover' && t!=='history') G.DeepMap.surface();
        if (btnKey === 'hover') {
            app.hover = !app.hover;
            document.querySelector('[data-tool=hover]').classList.toggle('on', app.hover);
            if (!app.hover)
                if (!$('tip').hidden)
                    $('tip').hidden = true;
            return;
        }
        // 路线沿“现在”的道路网规划：在历史地图里发起导航时先回到现在
        if (t === 'route' && app.tool !== 'route' && G.Timeline && G.Timeline.on) {
            tools.parked = null;
            G.Timeline.close();
            toast('路线按现在的道路网规划，已回到现在的地图');
        }
        if (t !== null)
            tools.parked = null;
        app.tool = app.tool === t ? null : t;
        if (app.tool !== 'inscribe')
            app.activeCustomLabelId = null;
        document.querySelectorAll('.rail-btn').forEach(b => { if (b.dataset.tool !== 'hover')
            b.classList.toggle('on', b.dataset.tool === app.tool || (b.dataset.tool === 'globe' && !$('globeWrap').hidden) || (b.dataset.tool === 'info' && !$('infoPanel').hidden)); });
        $('map').classList.toggle('crosshair', !!app.tool && app.tool !== 'info');
        updateToolCard();
        map.draw();
    }
    function clearTools() { tools.route = [null, null]; tools.routeRes = null; tools.pick = -1; tools.measure = []; app.tool = null; app.activeCustomLabelId = null; $('toolCard').hidden = true; document.querySelectorAll('.rail-btn').forEach(b => { if (b.dataset.tool !== 'hover')
        b.classList.remove('on'); }); }
    $('rail').addEventListener('click', e => {
        const b = e.target.closest('.rail-btn');
        if (!b)
            return;
        if (!app.data && b.dataset.tool !== 'menu') {
            toast('先创建或打开一个世界');
            return;
        }
        const t = b.dataset.tool;
        if (t !== 'menu' && !$('home').hidden)
            G.Home.hide(); // 首页上点工具：回到地图再用
        if (t === 'menu') {
            $('menu').hidden = !$('menu').hidden;
            return;
        }
        if (t === 'style') {
            const p = $('stylePanel');
            p.hidden = !p.hidden;
            renderStyles();
            document.querySelector('[data-tool=style]').classList.toggle('on', !p.hidden);
            return;
        }
        if (t === 'hover') {
            openTipPanel($('tipPanel').hidden);
            return;
        }
        if (t === 'globe') {
            showGlobe($('globeWrap').hidden);
            return;
        }
        if (t === 'history' && app.data?.info.hasHistory === false) {
            toast('这个世界按当前编辑生成，尚未推演历史。');
            return;
        }
        if (t === 'history') {
            if (!G.Timeline)
                return;
            const entering = !G.Timeline.on;
            G.Timeline.toggle();
            if (entering) {
                if (G.DeepMap.kind) {
                    toast('拖动时间轴查看本层纪年，点选事件回到当年的城址');
                    return;
                }
                const h = app.topics.human, l = HIST_OF[h] || 'state', n = TOPIC_NAME[h] || '';
                toast(TOPIC_OF[l] === h ? `「${n}」进入历史视角：拖动时间轴看它的演变` : `「${n}」没有单独的历史记录，以${HIST_NAME[l]}的历史展开`);
            }
            return;
        }
        if (t === 'marker' && G.Evidence) {
            if (G.Studio?.isOpen) {
                toast('先退出编辑，再在地图上摆标签');
                return;
            }
            G.Evidence.toggle();
            return;
        } // 标记升级为标签系统（侦探墙）
        if (t === 'edit') {
            if (G.Studio) {
                if (G.Studio.isOpen)
                    G.Studio.exit();
                else if (app.state)
                    G.Studio.editWorld(app.state, app.names.world || $('worldName').textContent);
            }
            return;
        }
        if (t === 'info') {
            $('infoPanel').hidden = !$('infoPanel').hidden;
            b.classList.toggle('on', !$('infoPanel').hidden);
            return;
        }
        if (!$('globeWrap').hidden)
            showGlobe(false);
        setTool(t);
    });
    $('searchRoute').onclick = () => { if (app.data) {
        showGlobe(false);
        if (app.tool !== 'route')
            setTool('route');
    } };
    // 打开历史地图：规划好的路线属于“现在”，先收起（路线保留），关闭历史后原样恢复
    const hasRoute = () => tools.route.some(Boolean) || !!tools.routeRes;
    // 历史并入人文图：点「历史」时，当前（或上次选的）人文专题图进入它自己的历史视角；在历史里换图层，人文专题跟着换，回到现在仍是同一张图
    const HIST_OF = { country: 'state', govern: 'state', pop: 'pop', poi: 'state', heritage: 'state', province: 'prov', dejure: 'dejure', system: 'sys', culture: 'culture', language: 'culture', species: 'culture', religion: 'religion' };
    app.addPoiMarker = (gx, gy, label) => {
        if (!app.data) return;
        tools.markers.push({ x: ((gx % app.data.W) + app.data.W) % app.data.W, y: gy, n: label });
        saveMarkers();
        map.draw();
    };
    app.jumpToHistoryYear = (year, gx, gy) => {
        const go = () => {
            if (G.Timeline && G.Timeline.on) {
                if (typeof G.Timeline.setYear === 'function') G.Timeline.setYear(year);
                else if (typeof G.Timeline.jump === 'function') G.Timeline.jump(year);
                if (gx !== undefined && gy !== undefined) map.flyTo(gx, gy, 5.5);
            }
        };
        if (G.Timeline && G.Timeline.on) { go(); return; }
        const btn = document.querySelector('[data-tool="history"]');
        if (btn) btn.click();
        let tries = 0;
        const iv = setInterval(() => {
            tries++;
            if (G.Timeline && G.Timeline.on && G.Timeline.data) { clearInterval(iv); go(); }
            else if (tries > 40) clearInterval(iv);
        }, 180);
    };
    const TOPIC_OF = { pop: 'pop', state: 'country', prov: 'province', dejure: 'dejure', sys: 'system', culture: 'culture', religion: 'religion' };
    const HIST_NAME = { state: '国家疆域', prov: '省份疆域', dejure: '法理疆域', sys: '行政制度', culture: '文明影响范围', religion: '宗教影响范围' };
    app.historyLayerFor = () => HIST_OF[app.topics.human] || 'state';
    app.onHistoryLayer = l => { const t = TOPIC_OF[l]; if (t && HIST_OF[app.topics.human] !== l)
        app.topics.human = t; };
    // 取同一年、同一辖区的人口与法师数，避免与含附庸的户口总数混用。
    app.mageCount = state => {
        const pct = state.mages * 100 / state.population;
        const share = pct < .01 ? '不足 0.01' : String(+pct.toFixed(2));
        return state.mages.toLocaleString('zh-CN')+' 人（占 '+share+'%）';
    };
    app.syncHistoryLayer = () => { if (!G.Timeline || !G.Timeline.on)
        return; const l = HIST_OF[app.topics.human]; if (l && G.Timeline.layer !== l)
        G.Timeline.setLayer(l); };
    app.onHistory = on => {
        setTimeout(() => app.renderTipPanel && app.renderTipPanel(), 0); // 悬浮信息面板换成历史 / 现在的那一套
        if (on) {
            const wasRoute = app.tool === 'route';
            if (wasRoute) {
                tools.pick = -1;
                setTool('route');
            }
            tools.parked = wasRoute ? 'route' : null;
            if (hasRoute())
                toast('已收起规划的路线，关闭历史地图后恢复');
        }
        else {
            const p = tools.parked;
            tools.parked = null;
            if (p === 'route' && !app.tool && hasRoute())
                setTool('route');
        }
    };
    // ---------- 球体：沿用用户生成器的天体与球面显示（独立页面，按需加载） ----------
    let globeSent = false, globeLoaded = false;
    function showGlobe(on) {
        const wrap = $('globeWrap');
        wrap.hidden = !on;
        document.querySelector('[data-tool=globe]').classList.toggle('on', on);
        if (!on) {
            map.resize();
            return;
        }
        if (!$('tip').hidden)
            $('tip').hidden = true;
        let frame = $('globeFrame');
        if (!frame) {
            frame = document.createElement('iframe');
            frame.id = 'globeFrame';
            frame.src = 'globe/globe.html';
            frame.title = '球体';
            wrap.appendChild(frame);
        }
        else if (!globeSent && globeLoaded)
            frame.contentWindow.location.reload();
        else if (globeSent && app.magic && ['magic','compo'].includes(app.topic()))
            frame.contentWindow.postMessage({type:'globe-magic-view',options:G.MagicMap.globeOptions(app)},location.origin);
    }
    function bitmapFrom(rgba, w, h) {
        const data = new ImageData(new Uint8ClampedArray(rgba.buffer || rgba), w, h);
        return createImageBitmap(data, { imageOrientation:'flipY', colorSpaceConversion:'none' });
    }
    const globeList = [['terrainMap', 'terrain', '地形与水系'], ['country', 'country', '国家疆域'], ['poi', 'poi', '兴趣点与奇观'], ['koppen', 'koppen', '柯本气候分类'], ['biome', 'biome', '生物群系'], ['culture', 'culture', '文明影响范围']];
    // 进入球体只加载地表。切换专题时在当前世界按需制图。
    app.globeTheme = async function(key, options) {
        const d = app.data;
        if (key === 'magic' && d.magic) return G.MagicMap.globeTexture(app, options);
        const topic = key === 'compo' ? 'compo' : globeList.find(entry => entry[0] === key)?.[1];
        if (!topic) throw new Error('没有这个球体专题');
        const tw = topic === 'compo' ? 4096 : 2048, th = tw / 2;
        const img = await app.render({ w: tw, h: th, x0: 0, y0: 0, s: d.W / tw, topic, season: 0, aux: { elev: true, depth: true, lakes: true, snow: true, coast: true,
            naturals: topic !== 'compo' || app.auxForTopic('compo').naturals } });
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        img.close?.();
        if (topic === 'terrain' || topic === 'compo' || topic === 'country' || topic === 'poi') {
            const k = tw / d.W;
            x.setTransform(k, 0, 0, k, 0, 0);
            x.lineCap = 'round';
            x.lineJoin = 'round';
            if (topic === 'country' || topic === 'poi') {
                const boundary = map.paths.borders.country;
                x.strokeStyle = topic === 'poi' ? 'rgba(80,62,48,.45)' : 'rgba(60,45,38,.85)';
                x.lineWidth = (topic === 'poi' ? 1.0 : 1.6) / k;
                for (const world of G.MapView.lineCopies(d.W, boundary.west ?? 0, boundary.east ?? d.W, 0, d.W)) {
                    x.setTransform(k, 0, 0, k, world * tw, 0);
                    x.stroke(boundary);
                }
                x.setTransform(k, 0, 0, k, 0, 0);
            }
            x.strokeStyle = '#4b8fc6';
            const rp = map.riverPaths(null);
            [0, 1].forEach(t => [1, 2, 3, 4].forEach(i => { x.lineWidth = (0.5 + i * 0.3) / k; x.stroke(rp.byTier[t].cls[i]); }));
            map.strokeMeasuredRivers(x, rp, k);
            if (topic === 'poi' || topic === 'country') {
                x.setTransform(1, 0, 0, 1, 0, 0);
                if (G.PoiRender && d.works && d.works.length) {
                    G.PoiRender.drawWorks(x, { W: d.W, vx: 0, vy: 0, s: k, vw: tw, vh: th, lv: 1, copies: [0] }, d.works, { detailed: topic === 'poi', riverColor: '#4b8fc6' });
                }
                if (topic === 'poi' && G.MapIcons) {
                    for (const n of d.naturals || []) {
                        G.MapIcons.drawNatural(x, n.x * k, n.y * k, n.glyph || 'natPeak', n.col || '#2a7c6f', n.holyRel >= 0, 6.5);
                    }
                    for (const w of d.wonders || []) {
                        if (w.now === 'lost') continue;
                        const bm = G.DataWonders && G.DataWonders.BASES && G.DataWonders.BASES[w.base];
                        G.MapIcons.drawWonder(x, w.x * k, w.y * k, (bm && bm.glyph) || 'wPalace', w.now, w.prestige || 70, 7.5);
                    }
                }
            }
        }
        if (topic === 'compo') {
            x.resetTransform();
            const symbols = await G.CompoMap.exportSymbols(app,tw,0,0,true);
            symbols(x,0,th);
        }
        return createImageBitmap(c, { imageOrientation: 'flipY' });
    };
    async function sendGlobe(win) {
        const d = app.data;
        if (!d)
            return;
        const w = 4096, h = 2048; // 地表贴图 4K
        const a = await call('globeAssets', { w, h });
        const [albedo, water, relief] = await Promise.all([bitmapFrom(a.albedo, w, h), bitmapFrom(a.water, w, h), bitmapFrom(a.relief, w, h)]);
        if (app.data !== d || win !== $('globeFrame')?.contentWindow) {
            for (const img of [albedo, water, relief]) img.close();
            return;
        }
        const themes = {};
        const magic = d.magic && G.MagicMap.globeOptions(app);
        for (const [key, , label] of globeList) themes[key] = { label };
        themes.compo = {label:'综合地图'};
        if (magic) themes.magic = {label:'魔法之风'};
        const lon = gx => gx / d.W * 360 - 180, lat = gy => 90 - gy / d.H * 180;
        const places = magic ? G.MagicMap.globePlaces(app) : [];
        d.countries.forEach((k, ki) => { if (k.lx !== undefined && (k.lsize || 0) >= 3)
            places.push({ name: app.names['country:' + ki] || k.short || k.name, kind: 'state', lon: lon(k.lx), lat: lat(k.ly) }); });
        d.cities.forEach(c => { if (c.capital !== undefined || c.tier === 'metropolis')
            places.push({ name: c.name + (c.magicCity?.legendary ? ' · 传说方位' : ''), kind: 'city', major: c.capital !== undefined, lon: lon(c.x), lat: lat(c.y) }); });
        (d.wonders || []).filter(w => w.now !== 'lost' && w.now !== 'ruin').sort((a, b) => (b.prestige || 0) - (a.prestige || 0)).slice(0, 14).forEach(w => {
            places.push({ name: '◆ ' + w.name + (w.legendary ? ' · 传说方位' : ''), kind: 'city', major: true, lon: lon(w.x), lat: lat(w.y) });
        });
        const c = d.cfg;
        const msg = { type: 'globe-world', name: $('worldName').textContent, cfg: { seed: c.seed >>> 0, radius: c.radius, day: c.day, retro: c.retro, yearDays: c.yearDays, tilt: c.tilt, moons: c.moons, moonCount: c.moonCount }, albedo, water, relief, themes, places, magic };
        win.postMessage(msg, location.origin, [albedo, water, relief]);
        globeSent = true;
    }
    window.addEventListener('message', e => {
        const f = $('globeFrame');
        if (!f || e.source !== f.contentWindow)
            return;
        if (e.data.type === 'globe-loaded') {
            globeLoaded = true;
            const loading = f.contentWindow.WorldAtlasMapLoading;
            sendGlobe(f.contentWindow).catch(err => {
                console.error(err);
                loading.fail('球体数据准备失败：' + err.message);
            });
        }
        if (app.data?.magic && ['globe-magic-texture','globe-magic-probe'].includes(e.data.type))
            G.MagicMap.globeRequest(app,e);
        if (e.data.type === 'globe-close')
            showGlobe(false);
    });
    const D2R = Math.PI / 180;
    function gc(a, b) {
        const d = app.data, la1 = (90 - a[1] / d.H * 180) * D2R, la2 = (90 - b[1] / d.H * 180) * D2R, dl = (b[0] - a[0]) / d.W * 2 * Math.PI;
        const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
        return 2 * d.cfg.radius * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function gcPath(a, b) {
        const d = app.data, toV = p => { const la = (90 - p[1] / d.H * 180) * D2R, lo = (p[0] / d.W * 360 - 180) * D2R; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
        const A = toV(a), B = toV(b), om = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
        const n = Math.max(2, Math.ceil(om / D2R)), out = [];
        let px = a[0];
        for (let i = 0; i <= n; i++) {
            const t = i / n, s0 = om < 1e-6 ? 1 - t : Math.sin((1 - t) * om) / Math.sin(om), s1 = om < 1e-6 ? t : Math.sin(t * om) / Math.sin(om);
            const v = [A[0] * s0 + B[0] * s1, A[1] * s0 + B[1] * s1, A[2] * s0 + B[2] * s1];
            const la = Math.asin(v[2] / Math.hypot(...v)), lo = Math.atan2(v[1], v[0]);
            let x = (lo / D2R + 180) / 360 * d.W;
            const y = (90 - la / D2R) / 180 * d.H;
            while (x - px > d.W / 2)
                x -= d.W;
            while (px - x > d.W / 2)
                x += d.W;
            px = x;
            out.push([x, y]);
        }
        return out;
    }
    function nearestCity(sx, sy, r) {
        let best = null, bd = r || 16;
        for (const c of app.data.cities)
            for (const k of map.copies()) {
                const [x, y] = map.toScreen(c.x + k * app.data.W, c.y);
                const dd = Math.hypot(x - sx, y - sy);
                if (dd < bd) {
                    bd = dd;
                    best = c;
                }
            }
        return best;
    }
    app.onMapClick = async (gx, gy, sx, sy) => {
        const d = app.data;
        if (!d || gy < 0 || gy >= d.H)
            return;
        if (app.tool === 'route') {
            const c = nearestCity(sx, sy);
            const p = c ? { x: c.x, y: c.y, n: c.name, city: d.cities.indexOf(c) } : { x: ((gx % d.W) + d.W) % d.W, y: gy, n: '地图选点' };
            // 正在“选点”的格优先；否则依次填起点、终点；都已填则替换终点
            let slot = tools.pick >= 0 ? tools.pick : tools.route.findIndex(v => !v);
            if (slot < 0)
                slot = tools.route.length - 1;
            tools.route[slot] = p;
            tools.pick = -1;
            tools.routeRes = null;
            updateToolCard();
            map.draw();
            if (tools.route.every(Boolean))
                await runRoute();
        }
        else if (app.tool === 'measure') {
            const x = gx >= 0 && gx < d.W ? gx : ((gx % d.W) + d.W) % d.W;
            tools.measure.push([x, gy]);
            updateToolCard();
            map.draw();
        }
        else if (app.tool === 'inscribe' && G.Inscribe) {
            G.Inscribe.onMapClick(gx, gy, sx, sy);
        }
        else if (app.tool === 'marker') {
            tools.markers.push({ x: ((gx % d.W) + d.W) % d.W, y: gy, n: '标记 ' + (tools.markers.length + 1) });
            saveMarkers();
            updateToolCard(true);
            map.draw();
        }
        else if (G.Timeline && G.Timeline.on) {
            const fort = G.Timeline.fortAt(sx, sy);
            if (fort)
                G.City.openFort(fort, G.Timeline.year);
            else
                G.Timeline.click(sx, sy); // 时间线：点城市看它的兴衰
        }
        else if (G.City) {
            const target = map.detailAt(sx, sy);
            if (target) {
                map.detail.inspect(target, [gx, gy]);
                return;
            }
            const topic = app.topic(), kind = topicKind(topic);
            if (app.tab === 'human' && topicKinds[kind] && !TOUCH && !G.Studio?.isOpen) {
                const { data: point } = await call('probe', {gx, gy, season: app.season});
                if (d === app.data && topic === app.topic() && point?.land)
                    topicSummary(kind, point[kind], point);
                return;
            }
            if (app.tab === 'human' && app.topic() === 'dejure' && !TOUCH) {
                const m = await call('probe', { gx, gy, season: app.season });
                const p = m && m.data;
                if (p && p.land) {
                    const k = app.djRoot && p.dejureRoot >= 0 ? p.dejureRoot : p.dejure;
                    if (k >= 0)
                        app.selectDejure(k);
                    else {
                        app.djSel = -1;
                        renderLegend();
                    }
                }
            }
            else if (TOUCH && app.hover) {
                if (!$('tip').hidden)
                    $('tip').hidden = true;
                else
                    app.onHover({ offsetX: sx, offsetY: sy });
            } // 触屏没有悬停：轻点查看该处信息，再点收起
        }
    };
    app.routeFromCity = (idx, slot) => {
        const c = app.data.cities[idx];
        if (app.tool !== 'route') {
            document.querySelector('[data-tool=route]').click();
        }
        const p = { x: c.x, y: c.y, n: c.name, city: idx };
        if (slot === 0)
            tools.route[0] = p;
        else
            tools.route[tools.route.length - 1] = p;
        tools.routeRes = null;
        updateToolCard();
        map.draw();
        if (tools.route.every(Boolean))
            runRoute();
    };
    async function runRoute() {
        if (!tools.route.every(Boolean))
            return;
        tools.busy = true;
        updateToolCard();
        const m = await call('route', { points: tools.route.map(p => ({ x: p.x, y: p.y, city: p.city })), mode: tools.mode || 'walk' });
        tools.busy = false;
        tools.routeRes = m.data || { fail: true };
        updateToolCard();
        map.draw();
    }
    const fmtDays = d => d < 1 ? Math.max(1, Math.round(d * (app.data ? app.data.cfg.day : 24))) + ' 小时' : d < 10 ? d.toFixed(1) + ' 天' : Math.round(d) + ' 天';
    function updateToolCard(focusName) {
        const card = $('toolCard');
        if (!app.tool) {
            card.hidden = true;
            return;
        }
        card.hidden = false;
        if (app.tool === 'route') {
            const r = tools.route, res = tools.routeRes, tp = app.data.travel, last = r.length - 1;
            const modes = tp.modes.map(m => `<button class="chip${(tools.mode || 'walk') === m.id ? ' on' : ''}" data-mode="${m.id}">${m.label}</button>`).join('');
            const slot = (p, i) => {
                const tag = i === 0 ? '起' : i === last ? '终' : '经', cls = i === 0 ? 'st' : i === last ? 'en' : 'vi';
                return `<div class="nav-slot"><i class="nav-dot ${cls}">${tag}</i><input list="navCities" data-slot="${i}" placeholder="${i === 0 ? '起点' : i === last ? '终点' : '途经点'}：输入地名或在地图上点选" value="${p ? p.n.replace(/"/g, '&quot;') : ''}">
          <button class="nav-pick${tools.pick === i ? ' on' : ''}" data-pick="${i}" title="在地图上选点">选点</button>${i > 0 && i < last ? `<button class="nav-x" data-unvia="${i}" title="移除途经点">✕</button>` : ''}</div>`;
            };
            let h = `<h4>路线导航 · ${tp.era === 'industrial' ? '工业时代' : '前工业时代'}</h4><div class="nav-slots">${r.map(slot).join('')}</div>
        <div class="row" style="margin:6px 0 8px;gap:6px"><button class="chip" data-tc="via">＋ 途经点</button><button class="chip" data-tc="swap">⇅ 交换起终点</button><button class="chip" data-tc="clear">清除</button></div>
        <div class="row" style="flex-wrap:wrap;margin:0 0 8px">${modes}</div>`;
            h += `<datalist id="navCities">${app.data.cities.filter(c => c.tier !== 'site').map(c => `<option value="${c.name}">`).join('')}</datalist>`;
            if (tools.pick >= 0)
                h += `<p class="nav-hint">在地图上点击一个城市或任意位置，作为${tools.pick === 0 ? '起点' : tools.pick === last ? '终点' : '途经点'}。</p>`;
            if (tools.busy)
                h += '<p class="nav-hint">正在比较道路与可通行地形…</p>';
            else if (res && res.fail)
                h += `<p class="nav-hint">第 ${(res.leg || 0) + 1} 段没有该交通方式可通行的路线；海湖需要可用渡运或航线。</p>`;
            else if (res) {
                const segs = [];
                let cur = null;
                const CLS = { trunk: '一级道路', regional: '二级道路', local: '三级道路', sea: res.shipName + '渡运', rail: '铁路', path: '小路', offroad: '越野' };
                for (const p of res.passed) {
                    const nm = app.data.cities[p.city].name;
                    if (!cur || cur.cls !== p.cls) {
                        cur = { cls: p.cls, towns: [] };
                        segs.push(cur);
                    }
                    if (cur.towns[cur.towns.length - 1] !== nm)
                        cur.towns.push(nm);
                }
                h += `<div class="big">${fmtDays(res.days)}</div>${res.mode} · 全程 ${res.km.toLocaleString()} km${res.seaKm > 20 ? ` · 其中${res.shipName} ${res.seaKm.toLocaleString()} km` : ''}${res.canalKm > 10 ? ` · 运河水运 ${res.canalKm.toLocaleString()} km` : ''}${res.railKm > 20 ? ` · 铁路 ${res.railKm.toLocaleString()} km` : ''}${res.worksPassed && res.worksPassed.length ? `<div class="muted" style="margin-top:4px;font-size:12px;color:#7a561e">经由重大工程：${res.worksPassed.map(esc).join('、')}</div>` : ''}`;
                if (res.legs.length > 1)
                    h += `<div class="nav-legs">${res.legs.map((L, k) => `<span>第 ${k + 1} 段 ${L.km.toLocaleString()} km · ${fmtDays(L.days)}</span>`).join('')}</div>`;
                h += `<ol class="nav-steps">${segs.slice(0, 14).map(sg => `<li><b>${CLS[sg.cls] || sg.cls}</b> 经 ${sg.towns.slice(0, 6).join('、')}${sg.towns.length > 6 ? ' 等' : ''}</li>`).join('')}</ol><p class="nav-note">${(res.segments || []).slice(0, 20).map(sg => `${CLS[sg.cls] || sg.cls} ${fmtDays(sg.endDay - sg.startDay)}`).join(' · ')}<br>${tp.note} 越野按实际地形和坡度减速。</p>`;
            }
            else
                h += '<p class="nav-hint">填好起点和终点后自动规划；可添加多个途经点，按顺序经过。</p>';
            card.innerHTML = h;
        }
        else if (app.tool === 'measure') {
            const m = tools.measure;
            let km = 0;
            for (let i = 1; i < m.length; i++)
                km += gc(m[i - 1], m[i]);
            card.innerHTML = `<h4>测距</h4>${m.length < 2 ? '点击地图添加测量点（按大圆航线计算）。' : `<div class="big">${Math.round(km).toLocaleString()} km</div>${m.length} 个点 · 星球周长 ${Math.round(2 * Math.PI * app.data.cfg.radius).toLocaleString()} km`}<div class="row"><button class="chip" data-tc="undo">撤销</button><button class="chip" data-tc="clear">清除</button></div>`;
        }
        else if (app.tool === 'inscribe' && G.Inscribe) {
            G.Inscribe.renderCard(card, focusName);
        }
        else if (app.tool === 'marker') {
            const ms = tools.markers;
            card.innerHTML = `<h4>标记</h4>${ms.length ? '' : '点击地图放置标记，可在此改名。'}<div class="list">${ms.map((m, i) => `<div style="display:flex;gap:6px;align-items:center"><input data-mk="${i}" value="${m.n.replace(/"/g, '&quot;')}" style="flex:1;height:30px;border:1px solid #e3e8ec;border-radius:8px;padding:0 8px;font:13px inherit"><button class="chip" data-go="${i}">定位</button><button class="chip" data-del="${i}">删除</button></div>`).join('')}</div>`;
            if (focusName) {
                const ins = card.querySelectorAll('input');
                const last = ins[ins.length - 1];
                if (last) {
                    last.focus();
                    last.select();
                }
            }
        }
    }
    $('toolCard').addEventListener('click', e => {
        if (G.Inscribe && G.Inscribe.handleCardClick(e))
            return;
        const md = e.target.closest('[data-mode]');
        if (md) {
            tools.mode = md.dataset.mode;
            if (tools.route.every(Boolean))
                runRoute();
            else
                updateToolCard();
            return;
        }
        const pk = e.target.closest('[data-pick]');
        if (pk) {
            tools.pick = tools.pick === +pk.dataset.pick ? -1 : +pk.dataset.pick;
            updateToolCard();
            return;
        }
        const uv = e.target.closest('[data-unvia]');
        if (uv) {
            tools.route.splice(+uv.dataset.unvia, 1);
            tools.routeRes = null;
            updateToolCard();
            map.draw();
            if (tools.route.every(Boolean))
                runRoute();
            return;
        }
        const t = e.target.closest('[data-tc]');
        if (t) {
            if (t.dataset.tc === 'clear') {
                tools.route = [null, null];
                tools.routeRes = null;
                tools.pick = -1;
                tools.measure = [];
            }
            if (t.dataset.tc === 'via') {
                tools.route.splice(tools.route.length - 1, 0, null);
                tools.pick = tools.route.length - 2;
                tools.routeRes = null;
            }
            if (t.dataset.tc === 'swap') {
                tools.route.reverse();
                tools.routeRes = null;
                if (tools.route.every(Boolean)) {
                    runRoute();
                    return;
                }
            }
            if (t.dataset.tc === 'undo')
                tools.measure.pop();
            updateToolCard();
            map.draw();
        }
        const del = e.target.closest('[data-del]');
        if (del) {
            tools.markers.splice(+del.dataset.del, 1);
            saveMarkers();
            updateToolCard();
            map.draw();
        }
        const go = e.target.closest('[data-go]');
        if (go) {
            const m = tools.markers[+go.dataset.go];
            map.flyTo(m.x, m.y, 6);
        }
    });
    $('toolCard').addEventListener('change', e => {
        const i = e.target.dataset.slot;
        if (i === undefined)
            return;
        const v = e.target.value.trim(), d = app.data;
        const ci = d.cities.findIndex(c => c.name === v);
        if (ci < 0) {
            if (v)
                toast('没有找到「' + v + '」，请从下拉中选择或在地图上点选');
            return;
        }
        const c = d.cities[ci];
        tools.route[+i] = { x: c.x, y: c.y, n: c.name, city: ci };
        tools.routeRes = null;
        updateToolCard();
        map.draw();
        if (tools.route.every(Boolean))
            runRoute();
    });
    $('toolCard').addEventListener('input', e => {
        if (G.Inscribe && G.Inscribe.handleCardInput(e))
            return;
        const i = e.target.dataset.mk; if (i !== undefined) {
        tools.markers[+i].n = e.target.value;
        saveMarkers();
        map.draw();
    } });
    $('toolCard').addEventListener('change', e => {
        if (G.Inscribe && e.target.dataset.insProp && G.Inscribe.handleCardInput(e))
            return;
    });
    function saveMarkers() { saveWorld(); }
    function loadMarkers() { tools.markers = recordOf(G.Config.encode(app.state))?.markers || []; }
    app.drawTools = (c, mv, ks) => {
        const d = app.data, W = d.W;
        const line = (pts, color, width, dash) => {
            if (pts.length < 2)
                return;
            const path = new Path2D();
            G.MapView.traceLine(path, pts.flat(), W);
            c.save();
            for (const k of mv.lineCopies(path.west, path.east)) {
                const v = mv.view, scale = v.s * mv.dpr;
                c.setTransform(scale, 0, 0, scale, (v.x + k * W * v.s) * mv.dpr, v.y * mv.dpr);
                c.setLineDash(dash ? dash.map(n => n / v.s) : []);
                c.lineWidth = (width + 3) / v.s;
                c.strokeStyle = 'rgba(255,255,255,.85)';
                c.stroke(path);
                c.lineWidth = width / v.s;
                c.strokeStyle = color;
                c.stroke(path);
            }
            c.restore();
        };
        const dot = (x, y, color, label) => {
            for (const k of ks) {
                const [sx, sy] = mv.toScreen(x + k * W, y);
                c.beginPath();
                c.arc(sx, sy, 6, 0, 7);
                c.fillStyle = color;
                c.fill();
                c.lineWidth = 2;
                c.strokeStyle = '#fff';
                c.stroke();
                if (label) {
                    c.font = '600 12px sans-serif';
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.lineWidth = 3;
                    c.strokeStyle = '#fff';
                    c.strokeText(label, sx + 10, sy);
                    c.fillStyle = '#1f2933';
                    c.fillText(label, sx + 10, sy);
                }
            }
        };
        const routeOn = !(G.Timeline && G.Timeline.on); // 历史地图期间不画路线
        if (routeOn && tools.routeRes && tools.routeRes.pts) {
            const a = tools.routeRes.pts, pts = [];
            for (let i = 0; i < a.length; i += 2)
                pts.push([a[i], a[i + 1]]);
            line(pts, '#1a73e8', 3.5);
        }
        if (routeOn)
            tools.route.forEach((p, i) => { if (!p)
                return; const lastI = tools.route.length - 1; dot(p.x, p.y, i === 0 ? '#188038' : i === lastI ? '#d93025' : '#f29900', i === 0 ? '起点 ' + p.n : i === lastI ? '终点 ' + p.n : '途经 ' + p.n); });
        if (tools.measure.length) {
            const m = tools.measure;
            let all = [];
            for (let i = 1; i < m.length; i++)
                all = all.concat(gcPath(m[i - 1], m[i]));
            if (all.length)
                line(all, '#e8710a', 2.2, [7, 5]);
            let acc = 0;
            m.forEach((p, i) => { if (i)
                acc += gc(m[i - 1], p); dot(p[0], p[1], '#e8710a', i ? Math.round(acc).toLocaleString() + ' km' : ''); });
        }
        if (G.Inscribe)
            G.Inscribe.drawOverlay(c, mv, ks);
        if (!G.Evidence)
            for (const mk of tools.markers)
                for (const k of ks) { // 有标签系统时，标记由它画成图钉
                    const [sx, sy] = mv.toScreen(mk.x + k * W, mk.y);
                    c.beginPath();
                    c.moveTo(sx, sy);
                    c.bezierCurveTo(sx - 9, sy - 12, sx - 9, sy - 24, sx, sy - 24);
                    c.bezierCurveTo(sx + 9, sy - 24, sx + 9, sy - 12, sx, sy);
                    c.fillStyle = '#d93025';
                    c.fill();
                    c.beginPath();
                    c.arc(sx, sy - 17, 3.2, 0, 7);
                    c.fillStyle = '#fff';
                    c.fill();
                    c.font = '600 12px sans-serif';
                    c.textAlign = 'center';
                    c.textBaseline = 'bottom';
                    c.lineWidth = 3;
                    c.strokeStyle = '#fff';
                    c.strokeText(mk.n, sx, sy - 27);
                    c.fillStyle = '#1f2933';
                    c.fillText(mk.n, sx, sy - 27);
                }
        if (app.highlight) {
            const t = (performance.now() - app.highlight.t) / 1000;
            if (t < 2.6)
                for (const k of ks) {
                    const [sx, sy] = mv.toScreen(app.highlight.x + k * W, app.highlight.y);
                    c.beginPath();
                    c.arc(sx, sy, 8 + (t % 0.9) * 26, 0, 7);
                    c.strokeStyle = `rgba(26,115,232,${1 - (t % 0.9) / 0.9})`;
                    c.lineWidth = 2.5;
                    c.stroke();
                }
        }
    };
    document.addEventListener('keydown', e => { if (e.key === 'Escape') {
        if (app.tool)
            setTool(app.tool);
    } });
    // ---------- 悬浮信息 ----------
    // 悬浮信息显示哪些内容：默认跟随当前专题图，只显示该专题相关的几项；可在「悬浮信息」面板里按专题自定义（本机记住）
    const TIP_FIELDS = [
        ['coord', '经纬度', '位置'], ['landform', '地貌', '地理'], ['elev', '海拔 / 水深', '地理'], ['basin', '流域终点', '地理'], ['flow', '全年估计流量', '地理'], ['frost', '冻土潜势', '地理'], ['plate', '板块构造', '地理'],
        ['koppen', '气候类型', '气候'], ['climateLimits', '气候分类依据', '气候'], ['localRunoff', '本地产流', '水文'], ['tann', '年均气温', '气候'], ['pann', '年降水', '气候'], ['sst', '海表气温', '气候'], ['seaice', '海冰', '气候'],
        ['season', '季节气温与降水', '季节'], ['wind', '气压与风', '季节'], ['monsoon', '季风分量（相对年均风）', '季节'], ['current', '洋流热量与流向', '季节'],
        ['biome', '生物群系', '生态'], ['veg', '植被覆盖', '生态'], ['soil', '土壤', '生态'], ['soilfert', '土壤肥力', '生态'], ['soilph', '酸碱度', '生态'], ['soildepth', '土层厚度', '生态'], ['stress', '季节水热胁迫', '生态'], ['agri', '农业潜力', '生态'], ['hab', '宜居度', '生态'],
        ['pop', '人口密度', '人口'], ['food', '粮食供需', '人口'], ['speciesMix', '种族构成', '人口'], ['fortGuard', '要塞驻守', '人口'],
        ['culture', '文明', '文化'], ['cultureMix', '文化构成', '文化'], ['language', '语言', '文化'], ['religion', '宗教', '文化'], ['religionMix', '信仰构成', '文化'],
        ['province', '省份 / 部众 / 羁縻', '政治'], ['nominal', '名义宣称', '政治'], ['identity', '国家档案', '政治'], ['polity', '政体与盟约', '政治'], ['admin', '行政制度与政府', '政治'], ['ideas', '思潮与国力', '政治'], ['ruler', '在位君主', '政治'], ['govern', '实际治理', '政治'], ['dejure', '法理头衔', '政治']
    ];
    const TIP_LABEL = Object.fromEntries(TIP_FIELDS.map(([k, n]) => [k, n]));
    const TIP_DEFAULT = {
        magic: ['coord', 'elev'],
        terrain: ['coord', 'elev', 'flow', 'frost', 'seaice'], compo: ['coord', 'landform', 'elev', 'flow', 'biome', 'veg', 'koppen', 'tann', 'pann', 'province', 'culture', 'religion', 'pop'], koppen: ['coord', 'koppen', 'climateLimits', 'tann', 'pann', 'sst', 'seaice'], biome: ['coord', 'biome', 'veg', 'koppen', 'soil'], soil: ['coord', 'soil', 'soilfert', 'soilph', 'soildepth', 'stress', 'agri', 'koppen', 'elev'],
        basin: ['coord', 'basin', 'flow', 'localRunoff', 'pann', 'elev'], agri: ['coord', 'agri', 'soil', 'soilfert', 'stress', 'koppen', 'pann'], habit: ['coord', 'hab', 'agri', 'stress', 'tann', 'pann'], veg: ['coord', 'veg', 'biome', 'stress', 'pann'],
        pop: ['coord', 'pop', 'food'], species: ['coord', 'speciesMix', 'pop'], culture: ['coord', 'culture', 'cultureMix'], language: ['coord', 'language', 'culture'],
        religion: ['coord', 'religion', 'religionMix'], country: ['coord', 'province', 'identity', 'polity', 'admin', 'ruler'], govern: ['coord', 'govern', 'polity'], system: ['coord', 'admin', 'polity'],
        province: ['coord', 'province', 'govern'], dejure: ['coord', 'dejure', 'province'], poi: ['coord', 'province', 'religion', 'culture'], heritage: ['coord', 'province', 'religion', 'culture'], sprecip: ['coord', 'season', 'wind', 'monsoon'], stemp: ['coord', 'season', 'wind', 'current'], smonsoon: ['coord', 'monsoon', 'wind', 'season'], scurrent: ['coord', 'current', 'season', 'wind'], plates: ['coord', 'plate', 'elev']
    };
    // 历史地图另有一套：按当年的国家、法理、文明……分组，每个历史图层默认只显示两三项
    const TL_TIP_FIELDS = [
        ['polity', '国家与宗藩', '政治'], ['province', '省份', '政治'], ['admin', '行政制度', '政治'], ['army', '军制', '政治'], ['dejure', '法理头衔', '政治'],
        ['stage', '发展阶段', '文化'], ['ideas', '思潮', '文化'], ['culture', '文明', '文化'], ['religion', '宗教', '文化'],
        ['density', '人口与密度', '人口'], ['pop', '人口记录', '人口'], ['speciesMix', '种族构成', '人口'], ['cultureMix', '文化构成', '人口'], ['religionMix', '信仰构成', '人口'], ['traits', '种族与文化词条', '人口'], ['exchange', '交流与迁徙', '人口'], ['food', '粮食供需（终年）', '人口'],
        ['city', '主要城市', '位置'], ['today', '如今归属', '位置'], ['coord', '经纬度', '位置'], ['elev', '海拔', '地理'], ['koppen', '气候类型', '地理']
    ];
    const TL_TIP_LABEL = Object.fromEntries(TL_TIP_FIELDS.map(([k, n]) => [k, n]));
    const TL_TIP_DEFAULT = { 'tl-alliance': ['polity'], 'tl-state': ['polity', 'city'], 'tl-prov': ['polity', 'province'], 'tl-dejure': ['dejure', 'polity'], 'tl-sys': ['polity', 'admin'], 'tl-army': ['polity', 'army'], 'tl-stage': ['stage', 'ideas'], 'tl-pop': ['density', 'city'], 'tl-culture': ['culture', 'cultureMix'], 'tl-religion': ['religion', 'religionMix'] };
    const TL_LAYER_NAME = { state: '国家', alliance: '同盟', prov: '省份', dejure: '法理', sys: '制度', army: '军制', stage: '思潮', pop: '人口', culture: '文明', religion: '宗教' };
    const histTip = () => !!(G.Timeline && G.Timeline.on);
    const tipList = () => histTip() ? TL_TIP_FIELDS : TIP_FIELDS, tipLabel = () => histTip() ? TL_TIP_LABEL : TIP_LABEL, tipDefaults = t => (histTip() ? TL_TIP_DEFAULT : TIP_DEFAULT)[t] || [];
    const TIP_KEY = 'planet-tip-fields';
    let tipCustom = (() => { try {
        const o = JSON.parse(localStorage.getItem(TIP_KEY) || '{}');
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    }
    catch (er) {
        return {};
    } })();
    const tipTopic = () => histTip() ? 'tl-' + (G.Timeline.layer || 'state') : app.tab === 'plates' ? 'plates' : app.topic();
    const tipTopicName = t => t.startsWith('tl-') ? '历史地图 · ' + (TL_LAYER_NAME[t.slice(3)] || '') : t === 'season' ? '季节' : TOPIC_NAME[t] || t;
    function tipFields() { const t = tipTopic(), c = tipCustom[t], L = tipLabel(); return new Set(Array.isArray(c) ? c.filter(k => L[k]) : tipDefaults(t).length ? tipDefaults(t) : ['coord', 'elev']); }
    function saveTipCustom() { try {
        localStorage.setItem(TIP_KEY, JSON.stringify(tipCustom));
    }
    catch (er) { /* */ } }
    // 每一项只在该处有意义时给出行；没有的就不显示
    function tipRows(p, d) {
        const number=n=>Math.round(n).toLocaleString('zh-CN');
        const F = {}, put = (k, ...r) => { if (r.length)
            (F[k] || (F[k] = [])).push(...r); };
        const nm = (kind, i, o) => app.nameOf ? app.nameOf(kind + ':' + i, o.name) : o.name;
        if (p.lake)
            put('elev', ['湖面海拔', p.elev + ' m'], ['湖深', p.lakeDepth + ' m']);
        else
            put('elev', [p.land ? '海拔' : '水深', Math.abs(p.elev) + ' m']);
        if (p.basinOutlet) {
            const { kind, lat, lon } = p.basinOutlet;
            const geo = G.Studio?.terrainPreview || d, name = outletType[kind];
            const basin = geo.basins[p.basin - 1];
            put('basin', ...(basin ? [['流域', basinLabel(geo, p.basin)], ['汇水面积', basin.areaKm2.toLocaleString() + ' km²']] : []), ['流域终点', `${name} · ${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`]);
        }
        if (p.land && G.CompoMap && p.gx !== undefined) {
            const lf = G.CompoMap.landformAt(p.gx, p.gy);
            if (lf)
                put('landform', ['地貌', lf[0] + ' · ' + lf[1]]);
        }
        const plate = d.plates[p.plate];
        if (plate)
            put('plate', ...(app.tab === 'plates' ? [] : [['所属板块', plate.name]]), ['板块类型', plate.continental ? '大陆板块' : '大洋板块'], ['运动速度', plate.speed.toFixed(1) + ' cm/年']);
        else
            put('plate', ['板块构造', '导入图纸只定义了地形']);
        if (d.info.geologyStatus === 'hypothetical')
            put('plate', ['构造来源', '依据导入地形生成的假想板块']);
        put('season', ['季节', SEASONS[app.season]], [p.land || p.lake ? '气温' : '海表气温', p.ts.toFixed(1) + ' °C'], ['降水', Math.round(p.ps) + ' mm/季']);
        put('wind', ['当地气压（估算）', p.pres.toFixed(0) + ' hPa'], ['环流参考气压', p.referencePressure.toFixed(0) + ' hPa'], ['风', windStr(p.wind)]);
        const signed = n => (Math.abs(n) < 0.05 ? '0.0' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(1));
        put('monsoon', ['季风分量（相对年均风）', signed(p.monsoon) + ' m/s' + (Math.abs(p.monsoon) < 0.05 ? '' : p.monsoon > 0 ? ' · 偏向陆地' : ' · 偏向海洋')]);
        if (!p.lake) {
          put('current', [p.land ? '洋流对陆地气温贡献' : '洋流海温异常', signed(p.currentHeat) + ' °C']);
          if (p.current && Math.hypot(...p.current) >= 0.08) {
            const towards = Math.atan2(p.current[0], p.current[1]) * 180 / Math.PI;
            const direction = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round((towards + 360) / 45) % 8];
            put('current', ['表层洋流', '向' + direction + ' · ' + Math.hypot(...p.current).toFixed(2) + ' m/s']);
          }
        }
        if (p.lake)
            return F;
        if (!p.land) {
            put('sst', ['海表气温', p.ts.toFixed(1) + ' °C']);
            if (p.snow >= 3)
                put('seaice', ['海冰', p.snow === 4 ? '常年海冰' : '季节性海冰']);
            return F;
        }
        put('koppen', ['气候', p.koppen < 255 ? d.koppenTypes[p.koppen][0] + ' ' + d.koppenTypes[p.koppen][1] : '—']);
        if (p.climateCell) {
            const c = p.climateCell;
            put('climateLimits', ['估计最暖月 / 最冷月', c.tmax.toFixed(1) + ' / ' + c.tmin.toFixed(1) + ' °C'],
                ['月均温 > 10 °C', c.warmMonths + ' 个月（四季推估）'],
                ['夏 / 冬代表季降水', Math.round(c.summerRain) + ' / ' + Math.round(c.winterRain) + ' mm']);
            if (typeof c.monsoonReversal === 'boolean') {
                put('climateLimits', ['季风证据', c.monsoonReversal ? '夏季偏向陆地、冬季偏向海洋，主风向反转' : '当地冬夏主风向未出现明显季风反转']);
            }
            put('localRunoff', ['本地产流（全年）', Math.round(c.annualRunoff) + ' mm'],
                ['本地产流（' + SEASONS[app.season] + '）', Math.round(c.seasonRunoff) + ' mm']);
        }
        put('biome', ['群系', p.biome < 255 ? d.biomeTypes[p.biome][0] : '—']);
        if (p.veg >= 0)
            put('veg', ['植被覆盖', Math.round(p.veg * 100) + '%']);
        if (p.soil && G.Soil) {
            const t = G.Soil.TYPES[p.soil.type];
            put('soil', ['土壤', t[1]]);
            if (p.soil.type) {
              const stresses = [['旱季缺水', p.soil.dryStress], ['湿季积涝', p.soil.wetStress], ['冷热胁迫', p.soil.thermalStress]];
              for (const [label, value] of stresses) {
                if (Number.isFinite(value)) put('stress', [label, Math.round(value * 100) + ' / 100']);
              }
                put('soilfert', ['土壤肥力', Math.round(p.soil.fert * 100) + '%']);
                put('soilph', ['酸碱度', 'pH ' + p.soil.ph.toFixed(1) + (p.soil.ph < 5.5 ? '（酸性）' : p.soil.ph > 8 ? '（碱性）' : '（近中性）')]);
                put('soildepth', ['土层厚度', '约 ' + (p.soil.depth >= 100 ? (p.soil.depth / 100).toFixed(1) + ' m' : p.soil.depth + ' cm')]);
            }
        }
        const { stemp, sprecip } = d.cfg.soloRolls || {};
        const cell = p.climateCell, total = a => a.reduce((s,v) => s + v, 0);
        if (stemp && cell) put('tann', ['本图四季均温', (total(cell.temperatures) / 4).toFixed(1) + ' °C']);
        if (sprecip && cell) put('pann', ['本图四季合计', Math.round(total(cell.rain)) + ' mm']);
        put('tann', [stemp ? '原世界年均气温' : '年均气温', p.tann.toFixed(1) + ' °C']);
        put('pann', [sprecip ? '原世界年降水' : '年降水', Math.round(p.pann) + ' mm']);
        put('agri', ['农业潜力', Math.round(p.agri * 100) + ' 分']);
        put('hab', ['宜居度', Math.round(p.hab * 100) + ' 分']);
        if (p.irrigation != null) put('flow', ['生长季缺水时河水可用度', Math.round(100 * p.irrigation) + '%']);
        if (p.flow > (G.Studio?.terrainPreview?.qth ?? d.qth) * 0.5)
            put('flow', ['全年估计流量', Math.round(p.flow).toLocaleString() + ' m³/s']);
        if (p.frost)
            put('frost', ['冻土潜势', p.frost === 2 ? '连续' : '不连续']);
        if (p.province >= 0) {
            const pv = d.provinces && d.provinces[p.province];
            if (pv) {
                // 省名已带政体后缀（伯爵领、郡、总督区……），这里只标都城那一块与封臣
                const ROYAL = { feudal: '王室直领', admin: '京畿', monarchy: '王畿', clan: '王族本支', city: '主城', republic: '首府', theo: '圣城直辖', rebel: '大本营', tribal: '酋长直辖', unspecified: '首府' };
                const kw = pv.royal && ROYAL[pv.kind];
                put('province', ['省份', nm('province', p.province, pv) + (kw ? ' · ' + kw : '')]);
                if (pv.holder)
                    put('province', [pv.kind === 'clan' ? '支系' : '封臣', pv.holder + '家']);
            }
        }
        else if (p.country >= 0 && p.tribe >= 0 && d.tribes[p.tribe] && d.tribes[p.tribe].unit)
            put('province', ['所属部众', nm('tribe', p.tribe, d.tribes[p.tribe]) + '（松散政体，不设省份）']);
        else if (p.country >= 0) put('province', ['省份', '未划省']);
        if (p.jimi >= 0 && d.jimis && d.jimis[p.jimi])
            put('province', ['羁縻', nm('jimi', p.jimi, d.jimis[p.jimi])]);
        if (p.land && d.dejure && d.dejure.length) {
            const o = p.dejure >= 0 ? d.dejure[p.dejure] : null; // 法理：最高法理头衔、其下的法理王国与持有者
            if (o) {
                put('dejure', ['法理', app.dejureName(o) + (o.rank === 'e' ? ' · 帝国' : ' · 王国')]);
                if (o.rank === 'e' && p.dejureKing >= 0 && d.dejureKings && d.dejureKings[p.dejureKing])
                    put('dejure', ['法理王国', d.dejureKings[p.dejureKing]]);
                put('dejure', ['持有', o.vacant ? '空缺（' + G.HistoryDate.label(o.vacantSince) + '起无人承继）' : o.holderName || '—']);
                if (o.formName)
                    put('dejure', ['帝位', o.formName + (o.vacant ? '' : ' · ' + (o.holderTitle || '') + ' ' + (o.holderName || ''))]);
                if (o.chain && o.chain.length)
                    put('dejure', ['法统', '法理上仍属' + o.chain.join(' · ')]);
                if (o.members && o.members.length)
                    put('dejure', ['法理内国家', o.members.slice(0, 5).map(([k, f]) => ((d.countries[k] || {}).short || (d.countries[k] || {}).name || '—') + ' ' + (f < 0.01 ? '<1' : Math.round(f * 100)) + '%').join('、') + (o.memberN > 5 ? ` 等 ${o.memberN} 国` : '')]);
                if (o.holder >= 0 && p.country >= 0 && o.holder !== p.country && !(d.countries[p.country] && d.countries[p.country].liege === o.holder))
                    put('dejure', ['实控', (d.countries[p.country] || {}).name + '（法理不属其国）']);
            }
            else if (p.country >= 0)
                put('dejure', ['法理', '尚无法理归属']);
        }
        if (p.nominal >= 0 && p.country < 0 && d.countries[p.nominal])
            put('nominal', ['名义宣称', d.countries[p.nominal].name]);
        if (p.culture >= 0 && d.mapTables.cultures[p.culture])
            put('culture', ['文明', cultureOwner(d, d.mapTables.cultures[p.culture]) + ' · ' + d.mapTables.cultures[p.culture].name]);
        if (p.language >= 0 && d.mapTables.languages[p.language])
            put('language', ['语言', d.mapTables.languages[p.language].name]);
        if (p.religion >= 0 && d.mapTables.religions[p.religion]) {
            const RG = d.mapTables.religions[p.religion], TY = G.RELIGION_TYPES;
            put('religion', [d.cfg.soloRolls?.religion ? '本图主导宗教' : '宗教', RG.name + (TY[RG.type] ? ' · ' + TY[RG.type] : '') + (RG.parent >= 0 && d.mapTables.religions[RG.parent] ? '（' + d.mapTables.religions[RG.parent].name + (RG.kind === 'heresy' ? '的异端）' : '的一派）') : '')]);
            if (RG.libLabel) put('religion', ['宗教库', RG.libLabel]);
            if (RG.doctrines && G.HumanRules) {
                const o = id => G.HumanRules.doctrineOption(RG.doctrines, id);
                put('religion', ['教义', [o('head') && o('head').label, o('structure') && o('structure').label, o('theocracy') && o('theocracy').label, o('appointment') && '任命权' + o('appointment').label].filter(Boolean).join(' · ') + (d.info.hasHistory ? '（历史地图的宗教图层可看宗座、教区与异端）' : '')]);
            }
        }
        if (d.species[p.species]) put('speciesMix', [d.info.hasHistory ? '主要种族' : '文明所属种族', d.species[p.species].label]);
        put('pop', ['本格人口密度', fmtDensity(p.pop) + ' 人/km²']);
        if (p.populationMap != null) put('pop', ['图面邻域密度', fmtDensity(p.populationMap) + ' 人/km²']);
        if (p.human && p.human.groups.length) {
            const total = p.human.groups.reduce((s, g) => s + g.population, 0);
            for (const [key, field, label, defs] of [['speciesMix', 'species', '区域种族', d.species], ['cultureMix', 'culture', '区域文化', d.cultures], ['religionMix', 'religion', '区域信仰', d.religions]]) {
                const counts = new Map();
                for (const g of p.human.groups)
                    counts.set(g[field], (counts.get(g[field]) || 0) + g.population);
                const nameOf = id => (field === 'culture' ? p.human.groups.find(g => g.culture === id)?.cultureName : field === 'religion' ? p.human.groups.find(g => g.religion === id)?.religionName : null) || defs[id]?.name || defs[id]?.label || (field === 'religion' ? '未归属宗教' : '早期文化');
                if (total > 0)
                    put(key, [label, [...counts].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${nameOf(id)} ${(100 * n / total).toFixed(1)}%`).join('、')]);
            }
            const food = p.human.economy;
            if (food) {
                put('food', ['区域年度粮食', `可用 ${number(food.available)} / 需求 ${number(food.demand)} 人年粮`], ['粮食来源', `本地产出 ${number(food.production)} + 输入 ${number(food.imported)} − 输出 ${number(food.exported)}`]);
                if (Number.isFinite(food.hoursPerFoodYear))
                    put('food', ['单位供粮劳动', `${food.hoursPerFoodYear.toFixed(1)} 工时/人年粮`]);
                if (food.guards > 0)
                    put('fortGuard', ['要塞驻守', `${number(food.guards)} 人 · 供养后余粮 ${number(food.afterFort - food.demand)} 人年粮`]);
            }
        }
        const k = p.country >= 0 ? d.countries[p.country] : null;
        if (k) {
            const {identity, polity} = countryFacts(d, k);
            put('identity', ...identity);
            put('polity', ...polity);
            if (k.community) {
                const q=k.community;
                put('polity',['国策',q.policy]);
                if (q.policyReason) put('polity',['施政缘由',q.policyReason]);
                if (d.magic && q.mageRuler) put('polity',['法师君主',q.mageRuler.name+' · '+d.magic.schools[q.mageRuler.wind].name+' · 在位 '+Math.max(0,Math.floor(q.year-q.mageRuler.from))+' 年']);
                put('polity',['居民',q.speciesCount+' 个种族 · '+q.ethnicCount+' 个民族']);
                if(d.magic && q.mages) put('polity',['境内法师',app.mageCount(q)]);
                if(q.victims || q.refugees || q.asylum) put('polity',['历年动荡','遇害 '+number(q.victims)+' · 逃离 '+number(q.refugees)+' · 接纳 '+number(q.asylum)]);
            }
            if (k.allies && k.allies.length)
                put('polity', ['盟约', '与 ' + k.allies.map(i => d.countries[i]?.name).filter(Boolean).join('、') + ' 结盟']);
            if (G.AdminSys)
                put('admin', ['行政制度', G.AdminSys.NAME[G.AdminSys.mapClass(k)]]);
            if (k.gov)
                put('admin', ['政府组织', k.gov]);
            if (k.ideas && k.ideas.length)
                put('ideas', ['思潮', `已接纳 ${k.ideas.length} 条 · 最新：${k.ideas[k.ideas.length - 1]}${k.ideas.includes('远洋航海') ? ' · 可远洋殖民' : ''}`], ['军事 / 治理', `${'●'.repeat(Math.round(k.mil * 2))}${'○'.repeat(Math.max(0, 7 - Math.round(k.mil * 2)))} / ${'●'.repeat(Math.round(k.adm * 2))}${'○'.repeat(Math.max(0, 6 - Math.round(k.adm * 2)))}`]);
            if (k.ruler && !k.rulerUnresolved)
                put('ruler', ['在位君主', k.ruler[2] + ' ' + k.ruler[1] + (k.house ? ' · ' + k.house : '') + ' · ' + G.HistoryDate.label(k.ruler[0]) + '即位']);
            put('govern', ['实际治理', Math.round(p.gov * 100) + '%' + (isFinite(p.govDays) ? ` · 距治所 ${p.govDays < 1 ? '<1' : Math.round(p.govDays)} 日` : '')]);
        }
        else if (p.tribe >= 0 && d.tribes[p.tribe])
            put('polity', ['生计', { pastoral: '游牧', highland: '山地', forest: '林地狩猎', maritime: '海岸', foraging: '采集渔猎' }[d.tribes[p.tribe].livelihood] || '—']);
        return F;
    }
    // 「悬浮信息」面板：总开关 + 当前专题要显示的项目
    function renderTipPanel() {
        const box = $('tipPanel');
        if (!box || box.hidden)
            return;
        const t = tipTopic(), on = tipFields(), custom = Array.isArray(tipCustom[t]);
        const groups = [];
        for (const [k, n, g] of tipList()) {
            let gr = groups.find(x => x[0] === g);
            if (!gr)
                groups.push(gr = [g, []]);
            gr[1].push([k, n]);
        }
        box.innerHTML = `<div class="tp-head"><h4>悬浮信息</h4>${toggle('on', app.hover ? '开' : '关', app.hover, 'tp')}</div>
      <div class="tp-topic"><span>当前${histTip() ? '图层' : '专题'} <b>${esc(tipTopicName(t))}</b> · ${custom ? '已自定义' : histTip() ? '跟随图层默认' : '跟随专题默认'}</span>${custom ? '<button class="tp-reset" data-tp="reset">恢复默认</button>' : ''}</div>
      <div class="tp-groups${app.hover ? '' : ' off'}">${groups.map(([g, list]) => `<div class="tp-group"><span class="tp-cap">${g}</span><div class="tp-chips">${list.map(([k, n]) => `<button class="tp-chip${on.has(k) ? ' on' : ''}${tipDefaults(t).includes(k) ? ' def' : ''}" data-tf="${k}">${n}</button>`).join('')}</div></div>`).join('')}</div>
      <p class="note">${histTip() ? '历史地图的每个图层分别记住自己的选择；带圆点的是该图层默认显示的项目。想看人口、词条、粮食等细节，在这里点开对应的项目。' : '每张专题图分别记住自己的选择；带圆点的是该专题默认显示的项目。'}城市、要塞与遗迹仍显示各自的详情。</p>`;
    }
    function openTipPanel(show) {
        const box = $('tipPanel');
        box.hidden = !show;
        document.querySelector('[data-tool=hover]').classList.toggle('open', show);
        if (show)
            renderTipPanel();
    }
    $('tipPanel').addEventListener('click', e => {
        const t = tipTopic();
        if (e.target.closest('[data-tp=on]')) {
            app.hover = !app.hover;
            document.querySelector('[data-tool=hover]').classList.toggle('on', app.hover);
            if (!app.hover)
                if (!$('tip').hidden)
                    $('tip').hidden = true;
            renderTipPanel();
            return;
        }
        if (e.target.closest('[data-tp=reset]')) {
            delete tipCustom[t];
            saveTipCustom();
            renderTipPanel();
            refreshTip();
            return;
        }
        const c = e.target.closest('[data-tf]');
        if (!c)
            return;
        const set = tipFields(), k = c.dataset.tf;
        set.has(k) ? set.delete(k) : set.add(k);
        const def = tipDefaults(t);
        if (set.size === def.length && def.every(x => set.has(x)))
            delete tipCustom[t];
        else
            tipCustom[t] = tipList().map(f => f[0]).filter(x => set.has(x));
        saveTipCustom();
        if (!app.hover) {
            app.hover = true;
            document.querySelector('[data-tool=hover]').classList.add('on');
        }
        renderTipPanel();
        refreshTip();
    });
    document.addEventListener('pointerdown', e => { const box = $('tipPanel'); if (box && !box.hidden && !e.target.closest('#tipPanel') && !e.target.closest('[data-tool=hover]') && !e.target.closest('#map'))
        openTipPanel(false); });
    app.renderTipPanel = renderTipPanel;
    let hoverBusy = false, hoverNext = null;
    app.onHover = (e) => {
        if (!e || map.detail.entry || (!app.hover && !e.force) || !app.data || app.tool) {
            hoverNext = app._lastHover = null;
            if (!$('tip').hidden)
                $('tip').hidden = true;
            return;
        }
        hoverNext = app._lastHover = e;
        if (!hoverBusy)
            doHover();
    };
    // 换专题或改了显示项目时，就地刷新正在显示的悬浮信息
    function refreshTip() { const h = app._lastHover; if (h && !$('tip').hidden)
        app.onHover({ offsetX: h.offsetX, offsetY: h.offsetY, force: h.force }); }
    async function doHover() {
        const e = hoverNext;
        hoverNext = null;
        if (!e)
            return;
        hoverBusy = true;
        const [gx, gy] = map.toGrid(e.offsetX, e.offsetY);
        const m = await call('probe', { gx, gy, season: app.season, topic: app.topic(), wantBasin: tipFields().has('basin'), terrainKey: G.Studio?.terrainPreview?.key });
        hoverBusy = false;
        // 切换到实景或指针已离开时，丢弃尚在计算的世界地图查询。
        if (map.detail.entry || app._lastHover !== e) {
            if (hoverNext) doHover();
            return;
        }
        const p = m.data;
        if (p) {
            p.gx = gx;
            p.gy = gy;
        }
        if (!p || (!app.hover && !e.force)) {
            if (!$('tip').hidden)
                $('tip').hidden = true;
        }
        else
            showTip(p, e);
        if (hoverNext)
            doHover();
    }
    const TOUCH = matchMedia('(hover: none)').matches || matchMedia('(pointer: coarse)').matches;
    function showTip(p, e) {
        const d = app.data, tip = $('tip');
        const isPoiTopic = app.tab === 'human' && (app.topic() === 'poi' || app.topic() === 'heritage');
        const entryHint=map.detail.supported ? '单击居中放大 · 滚轮按画面中心缩放' : '';
        if (!histTip() && d) {
            const wHit = map.wonderAt(e.offsetX, e.offsetY);
            if (wHit) {
                const baseMeta = G.DataWonders && G.DataWonders.BASES[wHit.base];
                const stTxt = (G.PoiUI && G.PoiUI.STATE_LABEL[wHit.now]) || wHit.now;
                const nm = app.nameOf ? app.nameOf('wonder:' + wHit.id, wHit.name) : wHit.name;
                const wRows = [
                    ['兴建', `${wHit.builder?.country || '古邦'} · ${G.HistoryDate.shortLabel(wHit.start)}`]
                ];
                if (wHit.legendary) wRows.unshift(['位置', '传说方位，确址未明']);
            if (wHit.city >= 0 && d.cities && d.cities[wHit.city]) {
                    wRows.push(['所在', app.nameOf ? app.nameOf('city:' + wHit.city, d.cities[wHit.city].name) : d.cities[wHit.city].name]);
                }
                if (wHit.core) wRows.push(['特征', wHit.core]);
                tip.innerHTML = `<h4>${esc(nm)}</h4><div class="sub">奇观 · ${esc(baseMeta ? baseMeta.name : wHit.base)} · ${esc(stTxt)}</div><dl>${wRows.slice(0, 3).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;color:var(--signal, #ff4f00)">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
            const nHit = !map.cityAt(e.offsetX,e.offsetY) && map.naturalAt(e.offsetX, e.offsetY);
            if (nHit) {
                const cMeta = G.DataNaturals && G.DataNaturals.CATS[nHit.cat];
                const pMeta = G.DataNaturals && G.DataNaturals.BY_ID && G.DataNaturals.BY_ID[nHit.proto];
                const nm = app.nameOf ? app.nameOf('natural:' + nHit.id, nHit.name) : nHit.name;
                const mt = nHit.metrics || {};
                const nRows = [['地貌', pMeta ? pMeta.name : (cMeta ? cMeta.name : '胜景')]];
                if (mt.drop > 0) nRows.push(['落差', `约 ${Math.round(mt.drop).toLocaleString('zh-CN')} m`]);
                else if (mt.areaKm2 > 0) nRows.push(['面积', `约 ${Math.round(mt.areaKm2).toLocaleString('zh-CN')} km²`]);
                else if (mt.elev > 0) nRows.push(['海拔', `${Math.round(mt.elev).toLocaleString('zh-CN')} m`]);
                if (nHit.cat === 'magic' && d.magic) {
                    const m = nHit.metrics;
                    nRows.push(['主导风系',d.magic.schools[m.wind].name],['年均魔力',m.mana+' / 100']);
                }
                nRows.push(['声望', `${Math.min(100, Math.round(nHit.prestige || 75))} / 100`]);
                if(pMeta?.worldOnly) {
                    tip.innerHTML='<h4>'+esc(nm)+'</h4><div class="sub">地貌跨度约 '+mt.spanKm.toLocaleString('zh-CN')+
                        ' km · 点击查看全貌</div><p style="max-width:19em;white-space:normal;line-height:1.55">'+esc(nHit.text)+'</p>';
                } else tip.innerHTML = `<h4>${esc(nm)}</h4><div class="sub">自然胜景 · ${esc(cMeta ? cMeta.name : nHit.cat)}${nHit.holyRel >= 0 ? ' · 宗教圣地' : ''}</div><dl>${nRows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;opacity:.85">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
            const wkHit = !map.cityAt(e.offsetX,e.offsetY) && (!isPoiTopic || map.heritageAt(e.offsetX,e.offsetY)<0) && map.workAt(e.offsetX, e.offsetY, isPoiTopic ? 10 : 7);
            if (wkHit) {
                const wk = wkHit.work, seg = wkHit.seg;
                const cMeta = G.DataWorks && G.DataWorks.CATS[wk.cat];
                const pMeta = G.DataWorks && G.DataWorks.BY_ID && G.DataWorks.BY_ID[wk.proto];
                const stTxt = (G.PoiUI && G.PoiUI.STATE_LABEL[seg?.now || wk.now]) || wk.now;
                const nm = app.nameOf ? app.nameOf('work:' + wk.id, wk.name) : wk.name;
                const scaleTxt = wk.geom === 'line'
                    ? `约 ${(wk.lenKm || 0).toLocaleString('zh-CN')} km${wk.locks ? ` · ${wk.locks} 闸` : ''}`
                    : wk.areaKm2 > 0 ? `约 ${wk.areaKm2.toLocaleString('zh-CN')} km²` : '关键枢纽';
                const wkRows = [
                    ['类型', pMeta ? pMeta.name : (cMeta ? cMeta.name : '工程')],
                    ['修建', `${seg?.builder?.country || '古国'} · ${G.HistoryDate.shortLabel(seg?.start || 0)}`],
                    ['规模', scaleTxt]
                ];
                tip.innerHTML = `<h4>${esc(nm)}</h4><div class="sub">重大工程 · ${esc(cMeta ? cMeta.name : wk.cat)} · ${esc(stTxt)}</div><dl>${wkRows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;opacity:.85">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
        }
        if (isPoiTopic && d.heritage) {
            const hi = map.heritageAt(e.offsetX, e.offsetY);
            if (hi >= 0) {
                const o=d.heritage[hi], rows=G.DetailInfo.heritageFacts(d,o);
                tip.innerHTML=`<h4>${esc(app.nameOf('heritage:'+hi,o.name))}</h4><div class="sub">${esc(rows[0][1])}</div><dl>${rows.slice(1).map(([a,b])=>`<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl><div class="sub">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
        }
        const ll = `${Math.abs(p.lat).toFixed(1)}°${p.lat >= 0 ? 'N' : 'S'} · ${Math.abs(p.lon).toFixed(1)}°${p.lon >= 0 ? 'E' : 'W'}`;
        const on = tipFields(), F = tipRows(p, d), rows = [];
        if (!histTip())
            for (const key of new Set([...(TIP_DEFAULT[tipTopic()] || []), ...TIP_FIELDS.map(f => f[0])]))
                if (on.has(key) && F[key])
                    rows.push(...F[key]); // 本专题的主项排在前面
        let title;
        if (app.tab === 'plates')
            title = d.plates[p.plate] ? d.plates[p.plate].name : '未设定板块构造';
        else if (!p.land)
            title = p.lake ? '湖泊' : '海洋';
        else {
            const k = p.country >= 0 ? d.countries[p.country] : null;
            title = p.lake ? '湖泊' : k ? k.name : p.pop > 0 ? (p.tribe >= 0 && d.tribes[p.tribe] ? d.tribes[p.tribe].name : '未归国家的居民区') : '无人荒野';
        }
        let sub = on.has('coord') ? ll : '';
        if (!histTip() && p.magic && ['terrain','compo','magic'].includes(app.topic())) {
            if (p.magic.root>12) rows.unshift(['地貌','望海母树 · 板根']);
            if (p.magic.canopy>6) rows.unshift(['树冠','望海母树 · 林冠相对高度 '+p.magic.canopy+'%']);
        }
        if (!histTip() && p.magic?.zone && p.magic.strength >= 24 && ['terrain','compo','magic'].includes(app.topic())) {
            const proto = ['','maelstrom','ember','frost','crystal','grove','rift','miasma','null'][p.magic.zone];
            const site = G.DataNaturals.BY_ID['magic-' + proto];
            rows.unshift(['地貌',site.name + (p.magic.strength < 96 ? ' · 边缘' : '')]);
        }
        if (!histTip() && app.topic() === 'magic' && p.magic) {
            const m = p.magic, name = d.magic.schools[m.wind].name;
            title = name + ' · ' + title;
            rows.unshift(['魔力强度', m.mana + ' / 100'], ['主导风系', name + ' · ' + m.share + '%'],
                ['魔风去向', '向' + m.direction + ' · 流速 ' + m.speed], ['最近节点', m.node]);
        }
        if (histTip()) {
            const ht = p.land && !p.lake ? G.Timeline.tip(map.toGrid(e.offsetX, e.offsetY)) : null; // 历史地图：当年的情况，只列面板里选中的几组（本图层的主项在前）
            if (ht) {
                title = ht.title;
                sub = ht.sub + (on.has('coord') ? ' · ' + ll : '');
                for (const key of new Set([...tipDefaults(tipTopic()), ...TL_TIP_FIELDS.map(f => f[0])]))
                    if (on.has(key))
                        rows.push(...(key === 'elev' || key === 'koppen' ? F[key] || [] : ht.F[key] || []));
            }
            else
                for (const key of ['elev', 'koppen'])
                    if (on.has(key) && F[key])
                        rows.push(...F[key]);
        }
        const historical = G.Timeline && G.Timeline.on, fort = historical ? G.Timeline.fortAt(e.offsetX, e.offsetY) : map.fortAt(e.offsetX, e.offsetY);
        if (fort) {
            const info = app.fortInfo(fort, historical ? G.Timeline.year : Infinity);
            title = info.title;
            rows.splice(0, rows.length, ...info.rows);
        }
        else {
            const cityHit = historical ? G.Timeline.dots().find(dot => Math.hypot(dot.x - e.offsetX, dot.y - e.offsetY) < dot.r + 4)?.i : (() => { const id = map.cityAt(e.offsetX, e.offsetY); return id ? +id.split(':')[1] : undefined; })();
            if (cityHit !== undefined) {
                if(!historical && entryHint) {
                    title=app.nameOf('city:'+cityHit,d.cities[cityHit].name);
                    sub=[sub,entryHint].filter(Boolean).join(' · ');
                }
                const cityMagic = !historical && d.cities[cityHit]?.magicCity;
                if (cityMagic) rows.unshift([cityMagic.kind, cityMagic.wind + (cityMagic.legendary ? ' · 传说方位' : '')]);
                const when = historical ? G.Timeline.year : Infinity, source = historical ? G.Timeline.data : app.data;
                if (!historical && source.cities[cityHit]?.pop === 0) {
                    title = app.nameOf('city:' + cityHit, source.cities[cityHit].name);
                    rows.unshift(['聚落状态', '无人聚落']);
                }
                for (const [old, st] of G.FortLifecycle.linked(source.forts || [], cityHit, when, !!historical))
                    rows.push(['旧关沿革', `${app.nameOf('fort:' + old.id, old.name)} · ${G.HistoryDate.label(old.year)}建造，${G.HistoryDate.label(st.since)}并入已有聚落`]);
            }
        }
        tip.innerHTML = `<h4>${esc(title)}</h4>${sub ? `<div class="sub">${sub}</div>` : ''}${rows.length ? `<dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}`;
        placeTip(tip, e);
    }
    function placeTip(tip, e) {
        tip.hidden = map.detail.active;
        if (innerWidth <= 760) {
            tip.style.left = '';
            tip.style.top = '';
            return;
        } // 手机：固定为底部信息卡（见样式）
        const r = $('stage').getBoundingClientRect();
        let x = e.offsetX + r.left + 16, y = e.offsetY + r.top + 16;
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        if (x + tw > innerWidth - 8)
            x = e.offsetX + r.left - tw - 16;
        if (y + th > innerHeight - 8)
            y = e.offsetY + r.top - th - 16;
        x = Math.max(8, x);
        y = Math.max(8, Math.min(y, innerHeight - th - 8)); // 再长也不出屏幕
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
    }
    app.fortInfo = (fort, year = Infinity) => {
        let entry = null;
        for (const log of fort.log) {
            if (log[0] > year)
                break;
            entry = log;
        }
        const state = G.FortLifecycle.at(fort, year), history = G.Timeline && G.Timeline.on ? G.Timeline.data : null;
        const city = state && state.status === 'settlement' ? (history ? history.cities[state.cityIndex] : app.data.cities[state.settlementIndex]) : null;
        return { title: app.nameOf('fort:' + fort.id, fort.name), rows: [
                ['建造年代', `${G.HistoryDate.label(fort.year)}`],
                ['当前状态', state ? `${G.FortLifecycle.label(fort, year)} · 第 ${state.since} 年起` : '尚未建成'],
                ...(state && G.FortLifecycle.reasons[state.reason] ? [['变更缘由', G.FortLifecycle.reasons[state.reason]]] : []),
                ...(city ? [['关联聚落', history && city.names ? city.names.filter(n => n[0] <= year).at(-1)?.[1] || city.name : city.name]] : []),
                ['选址依据', '当年道路、边界威胁、绕行代价与供养能力'],
                ['额外绕行', fort.detourDisconnected ? '区域陆路图上无替代路径' : `${fort.detourDays.toFixed(1)} 日（区域陆路估计）`],
                ['筑防劳动', `${Math.round(fort.constructionPersonDays).toLocaleString('zh-CN')} 人日`],
                ['当期驻守', entry ? `${entry[1].toLocaleString('zh-CN')} 人 · 第 ${entry[0]} 年记录` : '尚未建成'],
                ['额外供养', entry ? `${entry[2].toLocaleString('zh-CN')} 人年粮/年` : '—']
            ] };
    };
    function windStr([u, v]) {
        const sp = Math.hypot(u, v);
        if (sp < 0.5)
            return '静风';
        const from = (Math.atan2(-u, -v) / D2R + 360) % 360;
        return ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(from / 45) % 8] + '风 ' + sp.toFixed(1) + ' m/s';
    }
    // ---------- 世界保存（浏览器本地 + 文件导入导出） ----------
    const VER = G.Config.VERSION, APP_VER = G.Config.APP_VERSION;
    const RESTORE_NOTE = '文件包含生成设定、地图资源、人物与标记。手绘或编辑过的地形随创作底稿保存，打开时按世界设定还原。';
    const loadSaved = () => G.WorldStore.list();
    const storeSaved = list => G.WorldStore.save(list).then(() => true).catch(error => { toast('世界保存失败：' + error.message + '，请导出世界文件', 9000); return false; });
    const currentRecord = w => w?.engineVersion === VER && w.rulesVersion === G.HumanRules.VERSION;
    function recordOf(key, records = loadSaved()) {
        return records.find(w => w.key === key && currentRecord(w));
    }
    const requireCurrent = w => { if (!currentRecord(w))
        throw new Error('该世界使用旧版或未知规则，请用原版本打开；原记录已保留'); };
    const stateOf = w => { requireCurrent(w); return w.builtin && !w.updated ? G.BuiltinEarth.state(w.state.seed) : G.Config.validateState(JSON.parse(JSON.stringify(w.state))); };
    const freshRules = st => { delete st.humanEdit; if (st.creation && !st.terrainInput)
        delete st.creation; if (!st.creation)
        delete st.rivers; st.tv = G.Config.TERRAIN_V; st.sv = G.Config.SOIL_V; st.cv = G.Config.CLIMATE_V; st.hv = G.Config.HISTORY_V; return st; }; // 新推演的世界用最新地形、土壤与气候规则；手绘河流只跟着编辑过的地形走
    // 创建向导从当前世界的设置起步：编辑器做出来的世界（带创作底稿与它的地形图）不把底稿和编辑地形带进新世界，新世界照常按设置推演
    const wizardState = () => { if (!app.state || app.isBuiltinEarth())
        return G.Config.defaults(); const st = JSON.parse(JSON.stringify(app.state)); delete st.humanEdit; delete st.rivers; delete st.slibs; st.sv = G.Config.SOIL_V; st.cv = G.Config.CLIMATE_V; st.hv = G.Config.HISTORY_V; if (st.creation) {
        delete st.creation;
        delete st.terrainInput;
    } return st; };
    const checkWorld = w => { try {
        stateOf(w);
        return true;
    }
    catch (e) {
        toast(e.message, 8000);
        return false;
    } };
    function rebuildEarth(record, state) {
        const edited = state.humanEdit || state.creation;
        if (edited) edited.partial = true;
        delete state.rolls;
        delete state.soloRolls;
        generate(state, null, undefined, { reroll: {
            scope: 'related', group: 'c', label: '地球', name: record.name, oldKey: record.key,
            markers: record.markers || [], customLabels: record.customLabels || [], evidence: record.evidence
        } });
    }
    function worldThumb() { const c = planetCurrent() ? app.planetCanvas : null; if (!c)
        return ''; const t = document.createElement('canvas'); t.width = 224; t.height = 112; t.getContext('2d').drawImage(c, 0, 0, 224, 112); return t.toDataURL('image/jpeg', 0.72); }
    async function saveWorld(silent = true, replacesKey, earthArchive) {
        if (!app.data || !app.state)
            return;
        const key = G.Config.encode(app.state), list = loadSaved(), s = app.data.stats;
        const existing = recordOf(replacesKey || key, list);
        const rec = { key, engineVersion: VER, rulesVersion: G.HumanRules.VERSION, state: app.state, names: app.names, markers: G.Evidence ? G.Evidence.markers() : tools.markers, customLabels: app.customLabels || [], evidence: G.Evidence ? G.Evidence.snapshot() : existing?.evidence, people: app.people, name: app.names.world || existing?.name || s.worldName + '星', created: existing?.created || Date.now(), updated: Date.now(), ...(() => { const thumb = worldThumb(); return thumb ? { thumb, thumbV: PLANET_THUMB_V } : { thumb: existing?.thumb || '', thumbV: existing?.thumbV }; })(),
            summary: `${s.countries} 国 · ${s.provinces} 省 · ${s.settlements} 聚落 · ${fmtPop(s.population)}人 · ${app.data.W}×${app.data.H}`, ms: app.data.info.ms, ver: VER };
        if (app.isBuiltinEarth()) rec.builtin = true;
        const next = [rec, ...list.filter(w => (w.key !== key && w.key !== replacesKey) || !currentRecord(w))];
        app._lastSaveSucceeded = rec.builtin ? await G.WorldStore.saveEarth(rec, earthArchive).catch(error => { toast('地球存档保存失败：' + error.message, 9000); return false; }) : await storeSaved(next);
        if (app._lastSaveSucceeded && !silent)
            toast('已保存到“我的世界”');
        if (!$('savedPanel').hidden)
            renderSaved();
        return rec;
    }
    // 关联的世界文件句柄（File System Access）：按世界 key 存在 IndexedDB，刷新页面后仍记得保存位置
    const files = (() => {
        let dbp = null;
        const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('planet-forge-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
        const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('h', mode), q = fn(t.objectStore('h')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
        return { get: k => tx('readonly', s => s.get(k)).catch(() => null), set: (k, h) => tx('readwrite', s => s.put(h, k)).catch(() => null), del: k => tx('readwrite', s => s.delete(k)).catch(() => null) };
    })();
    const canPick = () => typeof window.showSaveFilePicker === 'function';
    const FILE_TYPES = [{ description: '星球推演世界文件', accept: { 'application/zip': ['.zip'] } }];
    async function writeHandle(h, text) {
        if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted')
            throw new Error('没有获得写入这个文件的权限');
        const w = await h.createWritable();
        await w.write(text);
        await w.close();
    }
    async function worldFile(rec, extra) {
        if (rec.builtin && !rec.updated) return { blob: await G.BuiltinEarth.archive(), markers: [], names: {} };
        stateOf(rec);
        const markers = rec.markers || [], customLabels = rec.customLabels || [], names = rec.names || {};
        const file = Object.assign({ engineVersion: rec.engineVersion, rulesVersion: rec.rulesVersion, name: rec.name, note: RESTORE_NOTE, state: rec.state, people: rec.people || [], markers, customLabels, names, evidence: rec.evidence || null, evidencePhotos: G.Evidence ? await G.Evidence.photosFor(rec.evidence) : {}, summary: rec.summary, created: rec.created, exported: Date.now(), ms: rec.ms || null,
            engine: `星球推演 ${APP_VER} · 规则移植自世界生成器 1.4.0.dev164` }, extra || {}, { engineVersion: rec.engineVersion, rulesVersion: rec.rulesVersion });
        return { blob: await G.WorldPackage.encode(file, G.WorldAssets, rec.builtin ? await G.BuiltinEarth.archive() : null), markers, names };
    }
    const secs = ms => Math.max(1, Math.round(ms / 1000));
    // mode：undefined = 有关联文件就直接更新，否则选位置；'saveAs' = 总是重新选位置
    async function exportWorld(rec, mode, extra) {
        let data;
        try {
            data = await worldFile(rec, extra);
        }
        catch (e) {
            toast(e.message, 8000);
            return false;
        }
        const { blob, markers, names } = data;
        const what = ['生成设置与种子', rec.state.terrainInput ? '原始地图' : '', rec.people?.length ? `${rec.people.length} 位人物` : '', Object.keys(names).length ? '改名' : '', markers.length ? `${markers.length} 个标记` : ''].filter(Boolean).join('、');
        const tail = G.BuiltinEarth.matches(rec.key) ? "已包含实测底图。个人档案同时保存推演设置、编辑和标注。" : `记录了${what}；打开时会按同样设置重新推演${rec.ms ? `（约 ${secs(rec.ms)} 秒）` : ''}。`;
        const linked = mode === 'saveAs' ? null : await files.get(rec.key);
        if (linked) {
            try {
                await writeHandle(linked, blob);
                toast(`已更新世界文件「${linked.name}」（${APP_VER}）：${tail}`, 6500);
                renderFileInfo();
                return true;
            }
            catch (e) {
                if (e.name === 'AbortError')
                    return false;
                toast('原位置写不进去（' + (e.message || e.name) + '），请重新选择保存位置');
            }
        }
        if (canPick()) {
            try {
                const h = await window.showSaveFilePicker({ suggestedName: `${rec.name}.planet.zip`, types: FILE_TYPES, id: 'planet-world' });
                await writeHandle(h, blob);
                await files.set(rec.key, h);
                renderFileInfo();
                toast(`已保存到你选的位置「${h.name}」（${APP_VER}）：${tail}之后“保存到世界文件”会直接更新这个文件。`, 7000);
                return true;
            }
            catch (e) {
                if (e.name === 'AbortError')
                    return false; // 用户取消
                download(blob, rec.name);
                toast(`当前环境不允许选择保存位置（例如页面嵌在其他页面中），已下载到浏览器默认的下载文件夹；在新标签页打开本页即可自选位置。${tail}`, 8000);
                return true;
            }
        }
        download(blob, rec.name);
        toast(`这个浏览器不支持自选保存位置，已下载到默认的下载文件夹（${APP_VER}）：${tail}`, 7000);
        return true;
    }
    function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.planet.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
    // 各处显示“已关联的世界文件”
    async function fileInfo(key) { const h = await files.get(key); return h ? h.name : ''; }
    function renderFileInfo() {
        document.querySelectorAll('[data-fileinfo]').forEach(async (el) => { const n = await fileInfo(el.dataset.fileinfo); el.hidden = !n; if (n)
            el.querySelector('b').textContent = n; });
        const cur = app.state ? G.Config.encode(app.state) : null, mi = $('menuFile');
        if (mi) {
            if (!cur)
                mi.textContent = '设置 + 改名 + 标记，打开时重新推演';
            else
                fileInfo(cur).then(n => { mi.textContent = n ? `更新「${n}」` : canPick() ? '首次保存时选择位置' : '设置 + 改名 + 标记，打开时重新推演'; });
        }
    }
    app.renderFileInfo = renderFileInfo;
    // 导入：能拿到文件句柄时（showOpenFilePicker）关联保存位置。
    async function pickImport() {
        if (typeof window.showOpenFilePicker === 'function') {
            try {
                const [h] = await window.showOpenFilePicker({ types: FILE_TYPES, id: 'planet-world' });
                if (h)
                    importWorld(await h.getFile(), h);
                return;
            }
            catch (e) {
                if (e.name === 'AbortError')
                    return;
            }
        }
        $('importFile').click();
    }
    function bindPersonToWorld(person, key) {
        return G.Life.validateRecord({ ...person, worldKey: key, request: person.request ? { ...person.request, worldKey: key } : person.request }, key);
    }
    async function importWorld(fileObj, handle) {
        try {
            const f = await G.WorldPackage.decode(fileObj, { engineVersion: VER, rulesVersion: G.HumanRules.VERSION, validateState: G.Config.validateState, validatePeople: (people, state, upgradedFrom) => {
                    if (people.length > 10000)
                        throw new Error('人物数量超过本版存档上限');
                    const ids = new Set(), key = G.Config.encode(state);
                    const sourceKey = upgradedFrom ? people[0]?.worldKey : key;
                    for (let i = 0; i < people.length; i++) {
                        const person = people[i];
                        if (upgradedFrom && (!sourceKey || person?.worldKey !== sourceKey))
                            throw new Error('人物的世界归属与旧存档不一致');
                        const validated = upgradedFrom ? bindPersonToWorld(person, key) : G.Life.validateRecord(person, key);
                        if (ids.has(validated.id))
                            throw new Error('人物编号重复');
                        ids.add(validated.id);
                        people[i] = validated;
                    }
                }, assets: G.WorldAssets, decodeEarth: G.BuiltinEarth.decode });
            if (f.earthReference) {
                const earth = recordOf(G.BuiltinEarth.record.key);
                $('savedPanel').hidden = true;
                G.Wizard.close();
                await generate(stateOf(earth), { name: earth.name }, undefined, { earthReference: f.earthReference, earthArchive: fileObj });
                return;
            }
            const st = f.state, key = G.Config.encode(st), name = f.name || '导入的世界';
            const list = loadSaved();
            if (G.Evidence)
                await G.Evidence.importPhotos(f.evidencePhotos);
            const terrainRaster = st.terrainInput && !st.creation ? await G.MapImport.prepare(st.terrainInput) : undefined;
            const importedRecord = { key, engineVersion: f.engineVersion, rulesVersion: f.rulesVersion, state: st, names: f.names || {}, markers: f.markers || [], customLabels: G.Inscribe ? G.Inscribe.normalizeList(f.customLabels) : (f.customLabels || []), evidence: f.evidence && f.evidence.v === 1 ? f.evidence : null, people: f.people, name, created: f.created || Date.now(), updated: Date.now(), thumb: '', summary: f.summary || '', ms: f.ms || null, ver: f.engineVersion };
            if (!st.earthReference && !await storeSaved([importedRecord, ...list.filter(w => w.key !== key || !currentRecord(w))]))
                return;
            if (handle && !f.upgradedFrom)
                await files.set(key, handle);
            $('savedPanel').hidden = true;
            G.Wizard.close();
            await generate(st, { name, ms: f.ms, upgradedFrom: f.upgradedFrom }, terrainRaster, st.earthReference ? { importedRecord, earthReference: f.earthData, earthArchive: f.earthArchive } : undefined);
        }
        catch (e) {
            toast('导入失败：' + e.message, 8000);
        }
    }
    function renderSaved() {
        const list = loadSaved();
        $('savedBody').innerHTML = (list.length ? list.map((w, i) => `<div class="saved-item"><img src="${esc(w.builtin || /^data:image\/(jpeg|png);base64,/.test(w.thumb || '') ? w.thumb : '')}" alt=""><div><b>${esc(w.name)}</b><small>${esc(w.summary || '')}<br>种子 ${w.state.seed}${w.builtin ? (w.updated ? ' · 本机个人地球' : ' · 待推演') : ' · 保存于 ' + new Date(w.updated).toLocaleString('zh-CN', { hour12: false })}</small>
      <small class="file-info" data-fileinfo="${w.key}" hidden>世界文件：<b></b></small>
      <div class="row"><button class="chip primary" data-open="${i}">打开</button>${w.builtin ? `<button class="chip" data-export="${i}">导出地球存档</button>` : `<button class="chip" data-rename="${i}">改名</button><button class="chip" data-export="${i}">保存到文件</button><button class="chip" data-saveas="${i}">另存为…</button><button class="chip" data-delete="${i}">删除</button>`}</div></div></div>`).join('')
            : '<p class="saved-empty">还没有保存的世界。每次推演完成都会自动保存在这个浏览器里；也可以从菜单导入之前导出的世界文件。</p>')
            + '<p class="saved-note">世界文件包含生成设置、原始地图、人物、改名与标记；打开时按当前规则重新推演世界。保存到文件时可以自选位置。</p>'
            + '<div class="row" style="display:flex;gap:8px;margin-top:6px"><button class="btn ghost" id="savedImport">导入世界文件…</button></div>';
        renderFileInfo();
    }
    function openSaved() { G.Home.show(); }
    async function renameSavedWorld(w, name) {
        const list = loadSaved(), record = list.find(item => item.key === w.key && item.engineVersion === w.engineVersion);
        if (!record)
            return;
        record.name = name;
        record.names = { ...record.names, world: name };
        if (record.builtin ? !await G.WorldStore.saveEarth(record) : !await storeSaved(list))
            return;
        if (app.state && G.Config.encode(app.state) === w.key) {
            app.names.world = name;
            $('worldName').textContent = name;
        }
        return record;
    }
    app.renameCurrentWorld = name => renameSavedWorld({ key: G.Config.encode(app.state), engineVersion: VER }, name);
    $('savedBody').addEventListener('click', async (e) => {
        const list = loadSaved(), b = e.target.closest('button');
        if (!b)
            return;
        if (b.id === 'savedImport') {
            pickImport();
            return;
        }
        const i = +(b.dataset.open ?? b.dataset.rename ?? b.dataset.export ?? b.dataset.saveas ?? b.dataset.delete), w = list[i];
        if (!w)
            return;
        if (b.dataset.open !== undefined && checkWorld(w)) {
            $('savedPanel').hidden = true;
            G.Wizard.close();
            generate(stateOf(w), { name: w.name, ms: w.ms });
        }
        if (!w.builtin && b.dataset.rename !== undefined) {
            const n = prompt('新的名称', w.name);
            if (n?.trim()) {
                await renameSavedWorld(w, n.trim());
                renderSaved();
            }
        }
        if (b.dataset.export !== undefined)
            exportWorld(w);
        if (b.dataset.saveas !== undefined)
            exportWorld(w, 'saveAs');
        if (!w.builtin && b.dataset.delete !== undefined && confirm(`删除「${w.name}」？`)) {
            storeSaved(list.filter((_, k) => k !== i));
            files.del(w.key);
            renderSaved();
        }
    });
    $('importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f)
        importWorld(f); e.target.value = ''; });
    $('wizSaved').addEventListener('click', openSaved);
    // ---------- 菜单 ----------
    $('menu').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b)
            return;
        $('menu').hidden = true;
        const act = b.dataset.act;
        if (act === 'home')
            G.Home.show();
        if (act === 'studio') {
            if (app.data && app.state)
                G.Studio.editWorld(app.state, app.names.world || $('worldName').textContent);
            else
                toast('先创建或打开一个世界');
        }
        if (act === 'library')
            G.Home.showLibrary();
        if (act === 'religions')
            G.RelLib.show();
        if (act === 'species')
            G.SpeciesLib.show();
        if ((act === 'export' || act === 'saveAs') && app.data) {
            const rec = await saveWorld();
            if (rec)
                exportWorld(rec, act === 'saveAs' ? 'saveAs' : undefined);
        }
        if (act === 'import')
            pickImport();
        if (act === 'wizard')
            G.Wizard.open(wizardState(), st => { freshRules(st); st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs ||= G.SpeciesLib.snapshot(); generate(st); }, true);
        if (act === 'reseed' && app.state) {
            if (app.isBuiltinEarth()) {
                const record = recordOf(G.BuiltinEarth.record.key);
                const st = stateOf(record);
                st.seed = G.BuiltinEarth.newSeed();
                rebuildEarth(record, st);
                return;
            }
            const st = freshRules(JSON.parse(JSON.stringify(app.state)));
            st.seed = (Math.random() * 1e9) | 0;
            delete st.rolls;
            delete st.soloRolls;
            generate(st);
        }
        if (act === 'png' && app.data) {
            if (G.ExportStudio)
                G.ExportStudio.open();
            else
                $('map').toBlob(b2 => { const a = document.createElement('a'); a.href = URL.createObjectURL(b2); a.download = `${app.data.stats.worldName}星.png`; a.click(); });
        }
        if (act === 'share' && app.data) {
            const rec = await saveWorld();
            if (rec)
                exportWorld(rec, 'saveAs');
        }
    });
    let toastT = 0;
    app.toast = (s, ms) => toast(s, ms);
    // 创作台接口：生成历史、打开某一版历史、关闭后回到地图或首页
    app.loadSaved = () => loadSaved();
    app.recordOf = recordOf;
    let applyingHuman = false;
    app.applyCreationCurrent = async (st, input, worldName) => {
        if (applyingHuman || pendingGeneration || !app.data)
            throw new Error('当前无法应用人文修改');
        G.Config.validateState(st);
        applyingHuman = true;
        const oldState = app.state, oldNames = app.names, oldPeople = app.people, oldData = app.data, oldView = { ...map.view };
        let committed = false;
        const install = (m, state, names, people) => {
            app.state = state;
            app.names = names;
            app.people = people;
            m.cfg = oldData.cfg;
            G.Timeline?.reset();
            app.data = m;
            G.DeepMap.reset(app);
            app.magic = m.magic ? G.MagicMap.create(m) : null;
            $('worldName').textContent = names.world || m.stats.worldName + '星';
            applyNames();
            applyPrefix();
            buildIndex();
            map.setData(m);
            Object.assign(map.view, oldView);
            map.clamp();
            map.draw();
            map.scheduleFrame();
            const s = m.stats;
            $('worldStats').textContent = `${s.countries} 个国家${s.looseCountries ? `（含 ${s.looseCountries} 个游牧与部落政体）` : ''} · ${s.provinces} 个省份 · ${s.settlements} 处聚落`;
            globeSent = false;
            app.thumbs = {};
            renderPanel();
            renderLegend();
            renderInfo();
            app.editInfo = null;
            app.loadEditInfo().then(syncRollBtn, console.warn);
            syncRollBtn();
        };
        try {
            const key = G.Config.encode(st), people = oldPeople.map(person => bindPersonToWorld(person, key));
            await call('creationPrepareCurrent', { input });
            const m = await call('creationCommitCurrent', {});
            committed = true;
            const names = Object.fromEntries(Object.entries(oldNames).filter(([k]) => !/^(country|province|city|culture|language|religion):/.test(k)));
            if (worldName)
                names.world = worldName;
            const oldKey = G.Config.encode(oldState);
            install(m, st, names, people);
            const rec = await saveWorld(true, oldKey);
            if (!rec || !app._lastSaveSucceeded)
                throw new Error('世界未能保存，已撤回人文修改');
            await call('creationConfirmCurrent', {});
            if (oldKey !== key) {
                const linked = await files.get(oldKey);
                if (linked)
                    await files.set(key, linked);
            }
            history.replaceState(null, '', '#' + key);
            return rec;
        }
        catch (error) {
            if (committed) {
                try {
                    const m = await call('creationRollbackCurrent', {});
                    install(m, oldState, oldNames, oldPeople);
                }
                catch (rollbackError) {
                    throw new Error(error.message + '；恢复原地图失败：' + rollbackError.message);
                }
            }
            else {
                try {
                    await call('creationCancelCurrent', {});
                }
                catch (_) { }
            }
            throw error;
        }
        finally {
            applyingHuman = false;
        }
    };
    app.startCreationBuild = (st, cb) => generate(st, null, null, { creationBuild: cb });
    app.openWorldKey = (key, opts) => {
        const rec = recordOf(key);
        if (!rec) {
            toast('找不到这版世界的存档');
            return false;
        }
        if (pendingGeneration) {
            toast('请等当前世界推演完成后再打开草稿');
            return false;
        }
        if (!checkWorld(rec))
            return false;
        generate(stateOf(rec), { name: rec.name, ms: rec.ms }, undefined, opts);
        return true;
    };
    app.studioClosed = () => { if (!app.data && !pendingGeneration)
        G.Home.show(); };
    function toast(s, ms) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms || 3200); }
    // ---------- 启动 ----------
    async function boot() {
        await Promise.all([G.WorldStore.init(), G.Home.loadBuiltin(), G.RelLib.load()]);
        startWorker();
        map.resize();
        const fromHash = G.Config.decode(location.hash);
        if (G.City)
            G.City.init(app);
        if (G.Person)
            G.Person.init(app);
        if (G.MilitaryMap)
            G.MilitaryMap.init(app);
        if (G.Timeline)
            G.Timeline.init(app);
        if (G.Studio)
            G.Studio.init(app);
        G.Home.init({
            loadSaved, exportWorld, pickImport, fileInfo, currentRecord, checkWorld, rebuildEarth,
            openWorld: w => { if (!checkWorld(w))
                return false; generate(stateOf(w), { name: w.name, ms: w.ms }); return true; },
            recreate: w => { if (!checkWorld(w))
                return false; const st = freshRules(stateOf(w)); st.seed = (Math.random() * 1e9) | 0; delete st.rolls; delete st.soloRolls; generate(st); return true; },
            deleteWorld: w => { if (w.builtin) return; files.del(w.key); storeSaved(loadSaved().filter(x => x.key !== w.key)); },
            renameWorld: renameSavedWorld,
            createWorld: () => G.Wizard.open(wizardState(), st => { freshRules(st); st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs ||= G.SpeciesLib.snapshot(); generate(st); }, true)
        });
        if (G.BuiltinEarth.matches(location.hash.slice(1))) {
            const rec = recordOf(G.BuiltinEarth.record.key);
            await generate(stateOf(rec), { name: rec.name });
        }
        else if (fromHash) {
            const records = loadSaved().filter(w => w.key === G.Config.encode(fromHash));
            const rec = records.find(currentRecord) || records[0];
            if (rec && checkWorld(rec))
                await generate(stateOf(rec), { name: rec.name, ms: rec.ms });
            else if (rec)
                G.Home.show();
            else {
                G.Home.show();
                toast('此链接缺少本机世界设定，请导入完整世界文件或创建世界', 8000);
            }
        }
        // 本机只有一颗待推演的地球时，不再一打开就自动推演：首页应当立刻可用，
        // 由「进入地图」开始推演，推演中回首页也不会卡住。
        else {
            G.Home.show();
            if (location.hash)
                toast('世界链接不完整，请导入完整世界文件', 7000);
        }
    }
    boot().catch(error => toast('启动失败：' + error.message, 9000));
})(window);
