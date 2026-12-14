/* 世界编辑（画在世界地图上）：轮廓 → 地形 → 湖泊与河流 → 国家 → 省份 → 文化·语言·宗教 → 城市 → 陆路与水路 → 检查 → 生成历史。
 * 右侧图层条选择要改的内容，底部画笔栏选择工具与笔刷；编辑结果直接叠在地图上预览（可切回原图对比）。
 * 每一步都可以手绘、自动生成、生成后再改；任何时候都能回到前面的步骤。
 * 创作底稿单独保存（本机 IndexedDB），历史由底稿推演而来：历史推演完成后更新该底稿关联的地图。 */
(function (G) {
    'use strict';
    const C = G.Creation, $ = id => document.getElementById(id);
    const TerrainAnalysis = G.TerrainAnalysis;
    const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rgb = c => c ? `rgb(${c[0]},${c[1]},${c[2]})` : '#ccc';
    const hex = c => '#' + (c || [200, 200, 200]).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    const unhex = s => [1, 3, 5].map(k => parseInt(s.slice(k, k + 2), 16));
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    const BIOMES = [['冰盖', '#eef3f6'], ['苔原', '#bfc6b4'], ['北方针叶林', '#5f8f6e'], ['温带草原', '#c9d38c'], ['温带落叶林', '#7fb069'], ['温带雨林', '#3f8f6a'], ['地中海灌丛', '#b9b96a'], ['温带荒漠', '#dccb9a'], ['热带荒漠', '#ecd29a'], ['稀树草原', '#d6c66c'], ['热带季雨林', '#8cbf5a'], ['热带雨林', '#3f9a4c'], ['高山草甸与裸岩', '#b3a79a'], ['山地常绿林', '#648c62'], ['山地疏林与草地', '#a6af73']];
    const SUBSIST = [['', '按地理推断'], ['agrarian', '农耕'], ['pastoral', '游牧'], ['maritime', '海洋'], ['highland', '山地'], ['tribal', '部落']];
    const SIZES = [['metropolis', '大都会'], ['city', '城市'], ['town', '城镇']];
    const CITY_TYPES = [['market', '集镇'], ['port', '海港'], ['island-port', '岛港'], ['lake-port', '湖港'], ['river-city', '河港'], ['oasis', '绿洲']];
    const ROADCLS = [['trunk', '一级道路'], ['regional', '二级道路'], ['local', '三级道路']];
    const WATERCLS = [['trunk', '主航线'], ['regional', '普通航线']];
    const ROAD_STYLE = {
        land: { trunk: ['#c2462f', 2.6], regional: ['#bd6c31', 1.8], local: ['#93673f', 1.1] },
        water: { trunk: ['#24588c', 1.8], regional: ['#477ca9', 1.2] }
    };
    const roadClasses = kind => kind === 'water' ? WATERCLS : ROADCLS;
    const roadKind = tool => tool === 'road' ? 'land' : tool === 'waterway' ? 'water' : null;
    const gradeOptions = (classes, selected) => classes.map(([k, label]) => `<option value="${k}" ${selected === k ? 'selected' : ''}>${label}</option>`).join('');
    // ---------- 步骤与工具 ----------
    const STEPS = [
        { id: 'outline', t: '世界轮廓', d: '画出大陆与岛屿，或让系统生成', layer: 'terrain' },
        { id: 'terrain', t: '地形', d: '抬高、降低、山脉、高原、平原、盆地', layer: 'terrain' },
        { id: 'water', t: '湖泊与河流', d: '画湖泊、画河流或截断河流；气候由计算得出', layer: 'terrain' },
        { id: 'people', t: '文明 · 语言 · 宗教', d: '文明分布与当地语言、宗教', layer: 'culture' },
        { id: 'country', t: '国家', d: '染色、圈地画界，或自动划分', layer: 'country' },
        { id: 'province', t: '省份', d: '划定省界，设置治所，编辑本省城市', layer: 'province' },
        { id: 'roads', t: '陆路与水路', d: '绘制道路与航线，连接城市和港口', layer: 'roads' },
        { id: 'check', t: '检查并确认', d: '查漏补缺，一键补全', layer: null },
        { id: 'history', t: '生成历史', d: '根据当前世界重新推演历史', layer: null }
    ];
    const TOOLS = {
        outline: [['land', '画陆地', 'M4 17c3-1 4-6 8-6s5 4 8 3'], ['sea', '画海洋', 'M3 14c2-2 4 2 6 0s4 2 6 0 4 2 6 0'], ['lassoLand', '圈出陆地', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9z'], ['lassoSea', '圈出海洋', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9zM9 12h6'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        terrain: [['raise', '抬高', 'M12 5v14M6 11l6-6 6 6'], ['lower', '降低', 'M12 5v14M6 13l6 6 6-6'], ['smooth', '平滑', 'M3 12c3-3 6 3 9 0s6 3 9 0'], ['mountain', '山脉', 'M3 19l6-10 4 6 3-4 5 8z'], ['hills', '丘陵', 'M2 18c2-7 5-8 8-2 3-8 8-7 12 2z'], ['peak', '孤峰', 'M3 19L12 5l9 14z'], ['valley', '山谷', 'M3 6l5 10 4-6 4 6 5-10'], ['plateau', '高原', 'M3 18l4-7h10l4 7z'], ['plain', '平原', 'M3 15h18M3 11h18'], ['basin', '盆地', 'M3 8c2 9 16 9 18 0'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        water: [['lake', '画湖泊', 'M5 13c0-4 4-6 7-6s7 2 7 6-4 5-7 5-7-1-7-5z'], ['riverDraw', '画河流', 'M4 4c4 1 3 6 7 7s3 6 9 9M17 20h3v-3'], ['riverEdit', '编辑河流', 'M4 18c3-1 4-6 8-7s5-5 8-6M7 15.5a1.6 1.6 0 1 0 0 .1M16 8a1.6 1.6 0 1 0 0 .1'], ['riverCut', '截断河流', 'M4 6c4 1 4 4 8 5s4 4 8 5M9 15l6-6M9 9l6 6'], ['riverErase', '删除手绘河', 'M4 6c4 1 4 4 8 5s4 4 8 5M5 19l14-14'], ['land', '填湖为陆', 'M4 17c3-1 4-6 8-6s5 4 8 3'], ['smooth', '平滑湖岸', 'M3 12c3-3 6 3 9 0s6 3 9 0'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        label: [['pick', '选择', 'M5 3l12 8-6 1-3 6z'], ['paint', '涂抹改界', 'M4 20l4-1 11-11-3-3L5 16z'], ['lasso', '圈地改界', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9z'], ['fill', '整片填色', 'M5 12l7-7 7 7-7 7zM19 15c1 2 2 3 1 4'], ['erase', '擦除', 'M5 15l8-8 6 6-5 5H8z'], ['annexProvince', '吞并整省', 'M3 15h7M7 12l3 3-3 3M12 5l7-2 2 7-5 4-4-4z'], ['annex', '吞并整国', 'M3 12h8M8 9l3 3-3 3M17 12a4 4 0 1 0 0-.1'], ['origin', '设发源地', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 10h.01'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        roads: [['road', '画陆路', 'M5 21L10 3M14 3l5 18M12 6v2M12 11v2M12 16v2'], ['waterway', '画水路', 'M3 9c3-2 5 2 9 0s6 2 9 0M3 15c3-2 5 2 9 0s6 2 9 0'], ['select', '编辑路线', 'M5 3l12 8-6 1-3 6z'], ['pan', '移动视图', 'M12 3v18M3 12h18']]
    };
    TOOLS.province = [
        ...TOOLS.label.filter(([key]) => !['origin', 'annex', 'annexProvince', 'pan'].includes(key)),
        ['placeSeat', '设治所', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 8v4M10 10h4'],
        ['placeCity', '放置城市', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z'],
        ['citySelect', '编辑城市', 'M4 20V10l5-3v13M9 20V5l6-2v17M15 20v-9l5 2v7'],
        TOOLS.label.at(-1)
    ];
    const toolsOf = step => step === 'country' || step === 'people' ? TOOLS.label.filter(t => (t[0] !== 'origin' || step === 'people') && (!['annex', 'annexProvince'].includes(t[0]) || step === 'country')) : TOOLS[step] || [];
    const needsSelection = key => ['paint', 'lasso', 'fill', 'erase', 'annex', 'annexProvince', 'origin', 'placeSeat'].includes(key);
    const BRUSH_HELP = { land: '在海上画出陆地；大小调到 1 以下是细笔，直接画在地图原分辨率上，适合勾海岸、半岛和小岛', sea: '把陆地淹成海；大小调到 1 以下是细笔，可以刻出海峡、峡湾和细小水道', raise: '沿原有地势逐笔抬高', lower: '沿原有地势逐笔降低', smooth: '抹平局部高差', mountain: '沿笔迹塑造有峰峦和支脉的山地', hills: '绘制起伏柔和的丘陵', peak: '绘制独立山峰与周边坡地', valley: '沿笔迹切出山谷', plateau: '平顶陡边的高地', plain: '压平为低平原', basin: '四周高、中间低的内陆盆地', lake: '内陆积水成湖；连到外海就成了海湾' };
    const BRUSH_TOOLS = ['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'eraseT', 'paint', 'erase'];
    // ---------- 存储：草稿（底稿二进制，gzip）在 IndexedDB，目录在 localStorage ----------
    const LIST_KEY = 'planet-creation-list-v1';
    let dbp = null;
    const openDB = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('planet-creation-1', 1); r.onupgradeneeded = () => r.result.createObjectStore('drafts'); r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); }; }));
    const tx = (mode, fn) => openDB().then(db => new Promise((res, rej) => { const t = db.transaction('drafts', mode), q = fn(t.objectStore('drafts')); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error || new Error('草稿读写失败')); }));
    async function gzip(bytes) { if (typeof CompressionStream !== 'function')
        return bytes; const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }
    function gzipDraft(doc) { return new Promise((resolve, reject) => { const worker = new Worker('app/creation-save-worker.js?build=1704'); const done = (fn, value) => { worker.terminate(); fn(value); }; worker.onmessage = e => e.data.error ? done(reject, new Error(e.data.error)) : done(resolve, { bytes: new Uint8Array(e.data.bytes), land: e.data.land }); worker.onerror = e => done(reject, new Error(e.message || '草稿压缩失败')); worker.onmessageerror = () => done(reject, new Error('草稿压缩结果无效')); const snapshot = {}; for (const k of Object.keys(doc))
        if (k[0] !== '_' && k !== 'currentElevation' && k !== 'currentLakes')
            snapshot[k] = doc[k]; snapshot._summaryLakes = S?.doc === doc ? analysisLakes(S) : doc.generatedLakes || doc.currentLakes; worker.postMessage(snapshot); }); }
    async function gunzip(bytes) { if (bytes[0] !== 0x1f || bytes[1] !== 0x8b)
        return bytes; const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }
    const listDrafts = () => { try {
        const a = JSON.parse(localStorage.getItem(LIST_KEY) || '[]');
        return Array.isArray(a) ? a : [];
    }
    catch (e) {
        return [];
    } };
    const storeList = a => localStorage.setItem(LIST_KEY, JSON.stringify(a));
    async function saveDraft(doc, thumb) {
        const id = doc.id, name = doc.name, W = doc.W;
        const countries = doc.countries.length, cities = doc.cities.length;
        const { bytes, land } = await gzipDraft(doc);
        await tx('readwrite', s => s.put(new Blob([bytes], { type: 'application/octet-stream' }), id));
        const list = listDrafts().filter(d => d.id !== id);
        list.unshift({ id, name, updated: Date.now(), W, thumb: thumb || '', summary: `${countries} 国 · ${cities} 城 · 陆地 ${(land * 100).toFixed(0)}%` });
        storeList(list);
        return bytes.length;
    }
    async function loadDraft(id) {
        const blob = await tx('readonly', s => s.get(id));
        if (blob === undefined)
            return null;
        if (!(blob instanceof Blob))
            throw new Error('草稿数据格式无效');
        return C.validate(C.unpack(await gunzip(new Uint8Array(await blob.arrayBuffer()))));
    }
    async function deleteDraft(id) {
        const list = listDrafts(), entry = list.find(d => d.id === id);
        storeList(list.filter(d => d.id !== id));
        try {
            await tx('readwrite', s => s.delete(id));
        }
        catch (err) {
            const current = listDrafts();
            if (entry && !current.some(d => d.id === id))
                storeList([...current, entry].sort((a, b) => b.updated - a.updated));
            throw err;
        }
    }
    // 世界存档里引用的底稿包（WorldAssets，按内容摘要）→ 交给推演引擎的人文输入
    async function docFromAsset(asset) { const blob = await G.WorldAssets.get(asset.hash); return C.validate(C.unpack(await gunzip(new Uint8Array(await blob.arrayBuffer())))); }
    function engineInputFor(doc, opt = {}) {
        C.ensureHuman(doc);
        const input = C.engineInput(doc, opt);
        if (opt.current && doc.currentElevation)
            input.currentElevation = doc.currentElevation;
        return input;
    }
    // ---------- 状态 ----------
    let S = null, app = null, on = false, ui = null, openSequence = 0;
    const brushDefaults = { outline: { size: 10, strength: 0.5, jitter: 0.6, algorithm: 0.6 }, terrain: { size: 6, strength: 0.45, jitter: 0.55, algorithm: 0.6, protectCoast: true }, water: { size: 4, strength: 0.4, jitter: 0.4 }, label: { size: 6, strength: 1, jitter: 0.2 } };
    function freshState(doc) {
        const cfg = G.Config.toCfg(doc.baseState || G.Config.defaults());
        const land = +(100 * cfg.land).toFixed(1);
        return { doc, step: 'outline', sub: 'culture', tool: 'land', sel: { country: null, province: null, culture: null, language: null, religion: null }, city: null, road: null, roadNode: null,
            brushes: JSON.parse(JSON.stringify(brushDefaults)), palClosed: (() => { try {
                const v = localStorage.getItem('ed-pal-closed');
                if (v != null)
                    return v === '1';
            }
            catch (err) { /* */ } return G.AtlasViewport.android || G.AtlasViewport.compactLandscape.matches; })(), fillOnly: true, undo: [], redo: [], view: { scale: 1, ox: 0, oy: 0 }, nat: null, natRev: -1, A: null, ov: { rivers: true, borders: true, cities: true, roads: true, suit: false, nature: 'none' },
            stroke: null, lasso: null, draft: null, dirty: false, saveT: 0, busy: null, hover: null, baseDirty: true, labelDirty: true, rect: null,
            opt: { land, reliefScope: 'changed' }, metresPerCell: 2000 * Math.PI * cfg.radius / doc.W, riverWidth: 120, riverSize: 2, riverGesture: null, roadGrade: { land: 'auto', water: 'regional' }, follow: false, baseT: null, compare: false, panelOpen: !G.AtlasViewport.android };
    }
    const doc = () => S.doc;
    const curLayer = () => { const st = STEPS.find(s => s.id === S.step); return S.step === 'people' ? S.sub : st && st.layer; };
    const brushKey = () => GEO_STEPS.includes(S.step) ? S.step : 'label';
    const brush = () => S.brushes[brushKey()];
    // 无精确海陆图层与全零图层等价（旧底稿可能没有此字段）。
    function terrainDiffers(d, terrain, baseline, tolerance = 0) {
        if (baseline && riverKey(d) !== riverKey(baseline))
            return true;
        if (d.generatedLakes !== baseline?.generatedLakes && (d.generatedLakes || baseline?.generatedLakes))
            return true;
        if (d.generatedElevation !== baseline?.generatedElevation && (d.generatedElevation || baseline?.generatedElevation))
            return true;
        if (!terrain || d.terrain.length !== terrain.length || d.terrain.some((v, i) => Math.abs(v - terrain[i]) > tolerance))
            return true;
        const a = d.preciseOutline, b = baseline?.preciseOutline, n = Math.max(a?.length || 0, b?.length || 0);
        for (let i = 0; i < n; i++)
            if ((a?.[i] || 0) !== (b?.[i] || 0) || (a?.[i] && ((d.preciseHeight?.[i] || 0) !== (baseline?.preciseHeight?.[i] || 0) || (d.preciseOrigin?.[i] || 0) !== (baseline?.preciseOrigin?.[i] || 0))))
                return true;
        const fa = d.fineOutline, fb = baseline?.fineOutline, fn = Math.max(fa?.length || 0, fb?.length || 0);
        for (let i = 0; i < fn; i++)
            if ((fa?.[i] || 0) !== (fb?.[i] || 0))
                return true;
        return false;
    }
    const labelOptions = () => S.tool === 'erase' ? { onlyId: S.sel[curLayer()] } : { fillOnly: S.fillOnly };
    const STEP_ICON = { outline: 'M4 17c3-1 4-6 8-6s5 4 8 3M4 7c2 0 3 2 5 2', terrain: 'M3 19l6-10 4 6 3-4 5 8z', water: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z', country: 'M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16', province: 'M4 4h16v16H4zM4 12h16M12 4v16', people: 'M8 9a3 3 0 1 0 0-.1M16 9a3 3 0 1 0 0-.1M3 19c1-3 3-5 5-5s4 2 5 5M11 19c1-3 3-5 5-5s4 2 5 5', roads: 'M5 21L10 3M14 3l5 18M12 6v2M12 11v2M12 16v2', check: 'M5 12l4 4 10-10', history: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9' };
    const PEOPLE_ICON = { culture: STEP_ICON.people, language: 'M4 5h16v10H10l-5 4v-4H4z', religion: 'M12 4c2.2 2.6 2.2 5.4 0 8-2.2-2.6-2.2-5.4 0-8zM12 12c3.2-1.6 6-1 8 1.6-3 1.8-5.8 1.2-8-1.6zM12 12c-3.2-1.6-6-1-8 1.6 3 1.8 5.8 1.2 8-1.6zM12 12v8M8 20h8' };
    // 右侧图层条：每一项对应地图上的一张专题图，切到哪张就改哪张
    const STRIP = [
        { id: 'terrain', t: '地形', d: '海陆轮廓、地势起伏、湖泊（地形与水系图）', icon: STEP_ICON.terrain },
        { id: 'culture', t: '文明', d: '文明影响范围图', icon: PEOPLE_ICON.culture },
        { id: 'language', t: '语言', d: '语言影响范围图', icon: PEOPLE_ICON.language },
        { id: 'religion', t: '宗教', d: '宗教影响范围图', icon: PEOPLE_ICON.religion },
        { id: 'country', t: '国家', d: '国家疆域图：染色、圈地、吞并', icon: STEP_ICON.country },
        { id: 'province', t: '省份', d: '省份疆域图：在国家内部划分省份', icon: STEP_ICON.province },
        { id: 'roads', t: '道路', d: '编辑陆路、航线及等级', icon: STEP_ICON.roads },
        { sep: true },
        { id: 'check', t: '检查', d: '查漏补缺，一键补全', icon: STEP_ICON.check },
        { id: 'history', t: '历史', d: '按改好的地图重新推演历史', icon: STEP_ICON.history }
    ];
    const GEO_STEPS = ['outline', 'terrain', 'water'], PEOPLE = ['culture', 'language', 'religion'];
    // ---------- 手绘河流（1.6.3）：笔迹存成全图比例坐标；改动总是换一个新数组，按数组身份缓存比较键 ----------
    const CUT_SIZE = [['1', '窄'], ['2', '中'], ['3', '宽']];
    function riverWidthField(kind, metres, automatic, segment) {
        const label = kind === 'source' ? '新河起点宽度' : '第 ' + (segment + 1) + ' 段河宽';
        return `<label class="st-num"><span>${label}（米）</span><input type="number" inputmode="decimal" min="0.1" max="50000" step="any" data-river-width="${kind}" aria-label="${label}（米）" value="${metres || ''}" placeholder="自动"></label>${automatic ? '<button class="btn ghost" data-seg-size="0">随流量自动</button>' : ''}`;
    }
    const riverKeys = new WeakMap(), NO_RIVERS = [];
    const riverKey = d => { const list = d?.rivers || NO_RIVERS; let k = riverKeys.get(list); if (k === undefined) {
        k = JSON.stringify(list);
        riverKeys.set(list, k);
    } return k; };
    // 水系预览是否对应当前的地形与河流
    const natFresh = d => !!(S.nat && S.natRev === d.terrainRev && S.natRivers === riverKey(d));
    const stripOf = () => S.ro ? null : GEO_STEPS.includes(S.step) ? 'terrain' : S.step === 'people' ? S.sub : S.step;
    // 地图专题图 → 编辑内容；没有对应的（人口、气候……）是推演结果，不能直接画
    function stepForTopic(tab, topic) {
        if (tab === 'geo')
            return { step: GEO_STEPS.includes(S && S.step) ? S.step : (S && S.geoStep) || 'terrain' };
        if (tab !== 'human')
            return null;
        if (['country', 'govern', 'system', 'dejure'].includes(topic))
            return { step: 'country' };
        if (topic === 'province')
            return { step: 'province' };
        if (PEOPLE.includes(topic))
            return { step: 'people', sub: topic };
        return null;
    }
    const MAP_OF = { outline: ['geo', 'terrain'], terrain: ['geo', 'terrain'], water: ['geo', 'terrain'], country: ['human', 'country'], province: ['human', 'province'], roads: ['geo', 'terrain'] };
    const MAP_KEEP = { country: ['country', 'govern', 'system', 'dejure'] }; // 这几张图都画国界，不必强行换图
    function syncMap() {
        if (!follow() || !app.setTopic)
            return;
        const m = S.step === 'people' ? ['human', S.sub] : MAP_OF[S.step];
        if (!m)
            return;
        if (app.tab === m[0] && (m[0] === 'geo' ? app.topics.geo === 'terrain' : (MAP_KEEP[S.step] || [m[1]]).includes(app.topics.human)))
            return;
        S.syncing = true;
        try {
            app.setTopic(m[0], m[1]);
        }
        finally {
            S.syncing = false;
        }
    }
    function onMapTopic(tab, topic) {
        if (!on || !S || S.syncing || !S.follow)
            return;
        if (tab === 'geo' && (topic !== 'terrain' || S.follow && app.isBuiltinEarth())) {
            S.ro = (app.topicName && app.topicName(topic)) || '这张专题图';
            S.lasso = null;
            S.draft = null;
            S.roadGesture = null;
            renderAll();
            app.map?.refreshRaster?.();
            return;
        }
        const r = stepForTopic(tab, topic);
        if (!r) {
            S.ro = (app.topicName && app.topicName(topic)) || '这张专题图';
            S.lasso = null;
            S.draft = null;
            S.roadGesture = null;
            renderAll();
            app.map?.refreshRaster?.();
            return;
        }
        if (r.sub)
            S.sub = r.sub;
        S.ro = null;
        setStep(r.step, true);
    }
    function requestStep(id, sub) {
        const commit = () => { if (sub)
            S.sub = sub; setStep(id); };
        // 手工划界只需本次高程的陆地掩膜。气候、河流和农业由预览或生成步骤按需计算。
        const manual = !S.follow && ['country', 'province', 'people'].includes(id);
        if (!GEO_STEPS.includes(id) && terrainNeedsRebuild() && !(manual && S.terrainComputedRev === doc().terrainRev)) {
            finishTerrainEdit(commit, manual);
            return;
        }
        commit();
    }
    function goStrip(id) {
        if (id === 'terrain')
            requestStep(GEO_STEPS.includes(S.step) ? S.step : S.geoStep || 'terrain');
        else if (PEOPLE.includes(id))
            requestStep('people', id);
        else
            requestStep(id);
    }
    function deferMapTopic(tab, topic, commit) {
        if (!on || !S.follow || S.syncing)
            return false;
        if (S.terrainTransition)
            return true;
        if (tab === 'geo' && topic === 'terrain' || !terrainNeedsRebuild())
            return false;
        finishTerrainEdit(commit);
        return true;
    }
    function terrainNeedsRebuild() {
        return S.terrainReadyRev !== doc().terrainRev;
    }
    function rebuildTerrain(st) {
        const rev = st.doc.terrainRev;
        if (st.terrainJob?.rev === rev)
            return st.terrainJob.promise;
        const job = { rev };
        st.terrainJob = job;
        job.promise = rebuildTerrainRevision(st).finally(() => { if (st.terrainJob === job)
            st.terrainJob = null; });
        return job.promise;
    }
    function terrainRequest(st, forApply = false, type = 'creationRebuildTerrain') {
        const { W, H, seed, coastV, terrain, generatedElevation, generatedLakes, coastStrength, reliefStrength, sculptOrigin, substrateStrength, preciseOutline, preciseHeight, preciseOrigin, fineOutline } = st.doc;
        return app.call(type, {
            doc: { W, H, seed, coastV, terrain, generatedElevation, generatedLakes, coastStrength, reliefStrength, sculptOrigin, substrateStrength, preciseOutline, preciseHeight, preciseOrigin, fineOutline },
            base: st.full && { T: st.baseT, fineOutline: st.full.fineOutline, preciseOutline: st.full.preciseOutline,
                preciseHeight: st.full.preciseHeight, preciseOrigin: st.full.preciseOrigin },
            hasLakeOutline: !!(st.doc.generatedLakes || st.baseDoc?.currentLakes), forApply, key: forApply && st.terrainComputedRev === st.doc.terrainRev && st.terrainComputedRivers === riverKey(st.doc) ? st.terrainPreview?.key : null,
            riverEdits: st.doc.rivers || []
        });
    }
    // 同一版地形只计算一次；拖动中的粗稿不写回高程、存档或人文底稿。
    function blankSurface(st) {
        const rev = st.doc.terrainRev;
        if (st.blankSurface?.rev === rev)
            return st.blankSurface.job;
        const entry = st.blankSurface = { rev };
        entry.job = terrainRequest(st, false, 'creationLakePreview').then(result => {
            entry.raster = result.raster;
            return result;
        }, error => {
            if (st.blankSurface === entry) st.blankSurface = null;
            throw error;
        });
        return entry.job;
    }
    function blankRaster(st) {
        return !st.follow && st.blankSurface?.rev === st.doc.terrainRev && st.stroke?.kind !== 'terrain' ? st.blankSurface.raster : null;
    }
    function scheduleLakePreview(st) {
        clearTimeout(st.lakeTimer);
        const rev = st.doc.terrainRev;
        st.lakeTimer = setTimeout(async () => {
            if (!on || S !== st || st.doc.terrainRev !== rev)
                return;
            if (st.lakeJob || st.stroke) {
                scheduleLakePreview(st);
                return;
            }
            st.lakeJob = true;
            try {
                const { data } = await (st.follow ? terrainRequest(st, false, 'creationLakePreview') : blankSurface(st));
                if (!on || S !== st || st.doc.terrainRev !== rev)
                    return;
                if (!st.follow && st.stroke) {
                    scheduleLakePreview(st);
                    return;
                }
                const previous = st.lakePreview;
                st.lakePreview = data;
                st.lakePaintCells = data?.affectedLakes?.length ? new Set(data.affectedLakes) : null;
                st.lakePreviewRev = rev;
                if (st.doc.generatedLakes || st.doc.currentLakes || st.baseDoc?.currentLakes) {
                    if (!sameLakeMask(data?.lake, st.analysisLakeMask))
                        scheduleAnalysis();
                }
                if (!st.stroke)
                    st.liveLakeCells = null;
                if (st.follow && !previous && !data && !st.liveWaterPainted)
                    return;
                st.liveWaterPainted = !!st.liveLakeCells;
                if (data)
                    G.Hydro.bindLakeGeometry(data.lakeRel);
                st.scrKey = '';
                st.cameraAnchor = null;
                draw();
            }
            catch (error) {
                console.warn('湖面预览失败', error);
            }
            finally {
                st.lakeJob = false;
            }
        }, 400);
    }
    // Keep the last classified water bodies visible while the next stroke is in
    // flight. Reclaimed cells immediately follow the current physical terrain.
    function stillLake(full, i, z) {
        return z <= 0 || !!(full?.lakes?.[i] && full.full[i] > 0 && G.TerrainImport.retainsLake(full.full[i], z, true, full.display?.[i] ?? full.full[i]));
    }
    function lakeSampler(water, W, H, raw) {
        const live = S.liveLakeCells, original = terrainBase();
        if (!water && !live && !original?.lakes)
            return null;
        const z = new Float64Array(4), depth = new Float64Array(4), native = new Int32Array(4);
        const tileWidth = Math.ceil(W / 16), lakeTiles = new Map();
        // The shore sampler searches four cells past each of the four patch corners.
        // A tile with no possible lake in that halo has no lake colour or bank shading.
        function tileHasLake(x, y, key) {
            if (lakeTiles.has(key))
                return lakeTiles.get(key);
            const left = (x & ~15) - 4, right = Math.min(W, (x & ~15) + 16) + 5;
            const top = Math.max(0, (y & ~15) - 4), bottom = Math.min(H, (y & ~15) + 21);
            const lakes = water ? water.lake : original?.lakes;
            let found = false;
            for (let yy = top; yy < bottom && !found; yy++)
                for (let xx = left; xx < right; xx++) {
                    const col = xx >= 0 && xx < W ? xx : (xx % W + W) % W, i = yy * W + col;
                    if (lakes?.[i] || live?.depth.get(i) >= 0) {
                        found = true;
                        break;
                    }
                }
            lakeTiles.set(key, found);
            return found;
        }
        const settled = !S.stroke && S.lakePreviewRev === doc().terrainRev;
        function cellDepth(i, h) {
            const d = live?.depth.get(i);
            if (d !== undefined) return d;
            if (water && settled) return water.lake[i] ? water.depth[i] : -1;
            if (!stillLake(original, i, h)) return -1;
            return water ? (water.lake[i] ? water.depth[i] : -1) : original?.lakes?.[i] ? 0 : -1;
        }
        const generated = doc().generatedLakes;
        const signedBed = (x, y) => {
            const height = raw(x, y);
            return cellDepth(y * W + x, height) >= 0 ? Math.min(-0.01, height) : height;
        };
        // Natural lake beds can sit above sea level, so both old and newly
        // painted lake cells must carry the same sign in the shoreline spline.
        const shoreAt = G.Noise.drawnShoreSampler(W, H, signedBed,
            (x, y) => cellDepth(y * W + x, raw(x, y)) >= 0);
        let lastX = -1, lastY = -1, possible = false, marine = false;
        const sample = (x, y, tx, ty) => {
            sample.shore = 1;
            sample.level = 0;
            if (x !== lastX || y !== lastY) {
                lastX = x;
                lastY = y;
                const a = y * W + x, xn = (x + 1) % W, yn = Math.min(y + 1, H - 1);
                native[0] = a;
                native[1] = y * W + xn;
                native[2] = yn * W + x;
                native[3] = yn * W + xn;
                const near = water?.lakeNear;
                const tile = (y >> 4) * tileWidth + (x >> 4);
                possible = near && Math.min(near[a], near[native[1]], near[native[2]], near[native[3]]) <= 4 ||
                    ((!water && !!original?.lakes) || live?.tiles.has(tile)) && tileHasLake(x, y, tile);
                if (possible) {
                    z[0] = raw(x, y);
                    z[1] = raw(xn, y);
                    z[2] = raw(x, yn);
                    z[3] = raw(xn, yn);
                    marine = false;
                    for (let i = 0; i < 4; i++) {
                        depth[i] = cellDepth(native[i], z[i]);
                        marine ||= z[i] <= 0 && depth[i] < 0;
                        if (depth[i] >= 0) z[i] = Math.min(-0.01, z[i]);
                    }
                }
            }
            if (!possible)
                return 0;
            const shore = shoreAt(x, y, tx, ty);
            if (!shoreAt.nearLake || marine && !G.Render.drawnLakeAt(
                z[0], z[1], z[2], z[3], depth[0] >= 0, depth[1] >= 0, depth[2] >= 0, depth[3] >= 0, tx, ty)) return 0;
            const k = shoreAt.lakeCell;
            sample.shore = shore;
            sample.level = Math.max(0.5, live?.level.get(k) ?? water?.lakeLv?.[k] ?? original?.display?.[k] ?? 0.5);
            if (shore >= 0) return 0;
            if (!water && !live && S.follow && !generated)
                return -1; // The underlying published tile already contains this lake.
            const d = mixFour(Math.max(0, depth[0]), Math.max(0, depth[1]), Math.max(0, depth[2]), Math.max(0, depth[3]), tx, ty);
            return 1 + clamp(Math.floor(255 * d), 0, 255);
        };
        return sample;
    }
    // Classify only the new brush footprint. An existing sea on its rim is an
    // outlet; a land-bounded component inherits the regular lake material.
    function updateLiveWater(box) {
        const W = doc().W * 2, H = doc().H * 2, pad = C.coastReach * 2 + 5;
        const left = Math.floor(box[0] * 2) - pad, top = Math.max(0, Math.floor(box[1] * 2) - pad);
        const width = Math.min(W, Math.ceil(box[2] * 2) + pad - left + 1), bottom = Math.min(H, Math.ceil(box[3] * 2) + pad + 1);
        const guard = width === W ? 0 : 1, w = width + 2 * guard, h = bottom - top;
        if (h <= 0 || width <= 0)
            return;
        const elev = new Float32Array(w * h).fill(1), wet = new Uint8Array(elev.length), outside = new Uint8Array(elev.length);
        const base = terrainBase(), projected = S.lakePreview, previous = projected?.lake || base.lakes;
        const local = S.liveLakeCells || { depth: new Map(), level: new Map(), tiles: new Set() }, sampled = editedElevation();
        const worldX = x => ((left + x - guard) % W + W) % W;
        for (let y = 0; y < h; y++)
            for (let x = guard; x < width + guard; x++) {
                const gx = worldX(x), gy = y + top, i = y * w + x, k = gy * W + gx;
                const height = sampled(gx, gy);
                // Retained lake cells have a positive physical bed in some worlds.
                // Classify them together with newly painted water for one shoreline.
                elev[i] = previous?.[k] && height > 0 && stillLake(base, k, height) ? -0.01 : height;
                if (elev[i] <= 0 && (guard && (x === guard || x === width) || y === 0 && top > 0 || y === h - 1 && bottom < H)) {
                    const known = local.depth.get(k);
                    outside[i] = +(known === undefined ? !previous?.[k] : known < 0);
                }
            }
        G.TerrainImport.components(elev, w, h, false, cells => {
            if (!cells.some(i => outside[i]))
                for (const i of cells)
                    wet[i] = 1;
        });
        const depth = wet.includes(1) ? G.Render.lakeDepth(wet, null, w, h) : null;
        // Reuse the minimax spill solver on the active patch for a newly enclosed lake.
        const needsLevel = depth && wet.some((v, i) => v && !projected?.lake[(top + Math.floor(i / w)) * W + worldX(i % w)]);
        const spill = needsLevel && G.Hydro.authoredLakeSpills(elev, w, h, wet);
        if (depth) {
            const tw = Math.ceil(W / 16), x0 = left - 4, x1 = left + width + 4;
            for (let yy = Math.max(0, top - 4) >> 4; yy <= Math.min(H - 1, bottom + 4) >> 4; yy++) {
                for (let xx = x0; xx < x1; xx += 16)
                    local.tiles.add(yy * tw + (worldX(xx - left + guard) >> 4));
                local.tiles.add(yy * tw + (worldX(x1 - left + guard) >> 4));
            }
        }
        // The shading filter reads up to four neighbours. Publish the interior
        // only, keeping the outer stencil and wrap guard out of the workspace.
        let minX = w, maxX = -1, minY = h, maxY = -1;
        for (let y = top ? 4 : 0; y < h - (bottom < H ? 4 : 0); y++)
            for (let x = guard ? 5 : 0; x < w - (guard ? 5 : 0); x++) {
                const i = y * w + x, k = (top + y) * W + worldX(x), beforeDepth = local.depth.get(k), beforeLevel = local.level.get(k);
                if (wet[i]) {
                    let level = spill?.[i] || 0;
                    if (projected?.lake[k]) level = projected.surface[k];
                    else if (previous?.[k] && base.display) level = base.display[k];
                    level = Math.max(.5, level);
                    if (projected?.lake[k] && depth[i] === projected.depth[k] && level === projected.surface[k]) {
                        local.depth.delete(k);
                        local.level.delete(k);
                    }
                    else {
                        local.depth.set(k, depth[i]);
                        local.level.set(k, level);
                    }
                }
                else {
                    local.level.delete(k);
                    if (previous?.[k] && (elev[i] <= 0 || !stillLake(base, k, elev[i])))
                        local.depth.set(k, -1);
                    else
                        local.depth.delete(k);
                }
                if (beforeDepth !== local.depth.get(k) || beforeLevel !== local.level.get(k)) {
                    minX = Math.min(minX, x);
                    maxX = Math.max(maxX, x);
                    minY = Math.min(minY, y);
                    maxY = Math.max(maxY, y);
                }
            }
        S.liveLakeCells = local.depth.size ? local : null;
        S.liveWaterPainted = !!S.liveLakeCells;
        // A connected lake's level can change far behind this stamp. The bank and
        // lighting stencil must be repainted even there, where the raw bed stayed put.
        if (maxX >= minX)
            return [(left + minX - guard - 5) / 2, (top + minY - 5) / 2, (left + maxX - guard + 6) / 2, (top + maxY + 6) / 2];
    }
    function waterShapeMayChange(st) {
        return st.lakePreviewRev !== st.doc.terrainRev || st.stroke?.kind === 'terrain' && !st.stroke.lockCoast;
    }
    async function rebuildTerrainRevision(st) {
        const d = st.doc, rev = d.terrainRev, rivers = riverKey(d);
        if (st.terrainComputedRev === rev && st.terrainComputedRivers === rivers)
            return true;
        if (!st.follow && natFresh(d)) {
            // 已预演水系的湖岸包含积水形成的湖泊。手工划界沿用它，避免把湖床当成陆地。
            C.setHumanLand(d, st.nat.land, st.nat.W, st.nat.H);
        }
        else if (!st.follow) {
            const { raster } = await blankSurface(st);
            if (!on || S !== st || d.terrainRev !== rev || st.stroke) return false;
            const { elev, outlineLakes, W, H } = raster, land = new Uint8Array(elev.length);
            for (let i = 0; i < land.length; i++) land[i] = +(elev[i] > 0 && !outlineLakes?.[i]);
            C.setHumanLand(d, land, W, H);
            st.humanRevision = (st.humanRevision || 0) + 1;
            st.previewChanges = null;
        }
        else if (st.baseT && !terrainDiffers(d, st.baseT, st.baseDoc)) {
            updateHumanLand();
            if (st.terrainPreview)
                app.call('creationClearTerrain', { key: st.terrainPreview.key }).catch(console.warn);
            st.terrainPreview = null;
        }
        else {
            const { W, H } = d;
            const result = await terrainRequest(st);
            if (!on || S !== st || d.terrainRev !== rev || riverKey(d) !== rivers || st.stroke) {
                if (result.data.key)
                    app.call('creationClearTerrain', { key: result.data.key }).catch(console.warn);
                return false;
            }
            const { land, elev, ...mapData } = result.data;
            C.setHumanLand(d, land, W * 2, H * 2);
            st.humanRevision = (st.humanRevision || 0) + 1;
            st.previewChanges = null;
            if (st.terrainPreview)
                app.call('creationClearTerrain', { key: st.terrainPreview.key }).catch(console.warn);
            st.terrainPreview = mapData.key ? mapData : null;
            if (st.terrainPreview)
                st.terrainPreview.elev = elev;
        }
        st.terrainComputedRev = rev;
        st.terrainComputedRivers = rivers;
        return true;
    }
    async function finishTerrainEdit(commit, manual = false) {
        if (S.terrainTransition || S.busy || S.stroke || !ui.modal.hidden)
            return;
        const st = S;
        st.terrainTransition = true;
        try {
            busy('正在重建地形底图…');
            if (!(await rebuildTerrain(st)))
                return;
            if (!manual) await loadGeography(st);
            markDirty(false);
            if (!on || S !== st)
                return;
            if (!manual) st.terrainReadyRev = st.doc.terrainRev;
            st.compare = false;
            busy(null);
            commit();
        }
        catch (error) {
            toast('地形切换失败：' + error.message);
        }
        finally {
            st.terrainTransition = false;
            if (on && S === st && st.busy)
                busy(null);
        }
    }
    async function rebuildAfterTerrainUndo() {
        const st = S;
        busy('正在更新地形底图…');
        try {
            if (!(await rebuildTerrain(st)))
                return;
            if (st.follow || !['country', 'province', 'people'].includes(st.step)) {
                await loadGeography(st);
                st.terrainReadyRev = doc().terrainRev;
            }
            renderAll();
            app.map?.refreshRaster?.();
        }
        catch (error) {
            toast('更新地形失败：' + error.message);
        }
        finally {
            if (on && S === st)
                busy(null);
        }
    }
    const STEP_SHORT = { outline: '轮廓', terrain: '地形', water: '水系', country: '国家', province: '省份', people: '人文', roads: '道路', check: '检查', history: '历史' };
    // ---------- 外壳：右侧图层条 + 底部画笔栏 + 详情卡，全部浮在世界地图上 ----------
    function build() {
        if (ui)
            return;
        const stage = $('stage'), mk = (tag, id, cls, html) => { const el = document.createElement(tag); if (id)
            el.id = id; if (cls)
            el.className = cls; if (html)
            el.innerHTML = html; return el; };
        ui = {};
        ui.cv = mk('canvas', 'edOverlay', 'ed-overlay');
        stage.appendChild(ui.cv);
        ui.toggle = mk('button', 'edToggle', 'card ed-toggle', `<svg viewBox="0 0 24 24"><path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/></svg><span>编辑世界</span>`);
        ui.toggle.title = '用画笔直接在地图上改地形、国家、文化、城市与道路';
        ui.strip = mk('nav', 'edStrip', 'card ed-strip');
        ui.panel = mk('section', 'edPanel', 'card ed-panel', `<header class="ed-phead"><input class="st-name" id="stName" maxlength="40" aria-label="世界名称"><button class="st-icon" data-act="togglePanel" title="收起详情">›</button></header><div class="st-save" id="stSave"></div><div class="ed-pbody" id="stPanel"></div>`);
        ui.tab = mk('button', 'edTab', 'card ed-tab', '详情');
        ui.tab.dataset.act = 'togglePanel';
        ui.bar = mk('div', 'edBar', 'card ed-bar');
        ui.hint = mk('div', 'stHint', 'st-hint ed-hint');
        ui.busy = mk('div', 'stBusy', 'st-busy', '<i></i><span></span>');
        ui.busy.hidden = true;
        ui.legend = mk('div', 'stLegend', 'st-legend ed-legend');
        ui.legend.hidden = true;
        ui.modal = mk('div', 'stModal', 'st-modal ed-modal');
        ui.modal.hidden = true;
        for (const el of [ui.cv, ui.strip, ui.panel, ui.tab, ui.bar, ui.hint, ui.toggle])
            el.hidden = true;
        for (const el of [ui.toggle, ui.strip, ui.panel, ui.tab, ui.bar, ui.hint, ui.busy, ui.legend, ui.modal])
            document.body.appendChild(el);
        for (const el of [ui.strip, ui.panel, ui.tab, ui.bar]) {
            el.addEventListener('click', onClick);
            el.addEventListener('input', onInput);
            el.addEventListener('change', onChange);
        }
        ui.panel.addEventListener('toggle', e => { const g = e.target?.dataset?.gen; if (g && S)
            (S.genOpen ||= {})[g] = e.target.open; }, true);
        ui.toggle.addEventListener('click', () => { if (app.data && app.state)
            editWorld(app.state, app.names && app.names.world || $('worldName').textContent);
        else
            startDialog(); });
        $('stName').addEventListener('input', e => {
            const d = doc(), value = e.target.value.trim() || '未命名世界';
            if (d.name === value)
                return;
            S.nameBefore ??= C.snapshotState(d, ['name']);
            d.name = value;
            markDirty(true, false);
        });
        $('stName').addEventListener('change', e => {
            const d = doc(), before = S.nameBefore;
            S.nameBefore = null;
            e.target.value = d.name;
            if (before && before.name !== d.name) {
                push({ type: 'state', before, after: C.snapshotState(d, ['name']) });
            }
            if (before && S.follow && d.name === S.baseDoc?.name)
                setPending(differsFromBase(), false);
        });
        setupCanvas();
        window.addEventListener('keydown', onKey);
        window.addEventListener('beforeunload', e => {
            if (!on || !(S.dirty || S.saveP || S.stroke || dragCity?.moved))
                return;
            if (!S.stroke && !dragCity?.moved)
                void flushSave();
            e.preventDefault();
            e.returnValue = true;
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden' && on && S.dirty && !S.stroke)
                void flushSave();
        });
        window.addEventListener('resize', G.AtlasViewport.oncePerFrame(() => {
            if (on) resize();
        }));
        if (window.AndroidDownload && window.parent !== window) {
            window.__atlasCloseEditorPanel = () => {
                if (!on || ui.modal && !ui.modal.hidden)
                    return false;
                const palette = ui.bar.querySelector('[data-pal][aria-expanded="true"]');
                if (palette) {
                    palette.click();
                    return true;
                }
                if (S.panelOpen) {
                    ui.panel.querySelector('[data-act=togglePanel]').click();
                    return true;
                }
                return false;
            };
        }

        // 外层界面使用独立工具栏，内置编辑入口在此界面隐藏。
        if (!window.AndroidDownload || window.parent === window)
            setInterval(syncToggle, 800);
    }
    function mapLabel() { if (!app || !app.data)
        return '地图'; const r = stepForTopic(app.tab, app.topic()); if (app.tab === 'geo' && app.topic() !== 'terrain')
        return '地形'; return !r ? '地图' : r.step === 'people' ? C.LAYER_NAME[r.sub] : r.step === 'country' ? '国家' : r.step === 'province' ? '省份' : '地形'; }
    function syncToggle() {
        if (!ui)
            return;
        ui.toggle.hidden = on || !app.data || !$('home').hidden || !$('progress').hidden || !!(G.Timeline && G.Timeline.on);
        const sp = ui.toggle.querySelector('span'), lb = '编辑' + mapLabel();
        if (sp && sp.textContent !== lb)
            sp.textContent = lb;
        const rb = document.querySelector('.rail-btn[data-tool=edit]');
        if (rb)
            rb.classList.toggle('on', on);
    }
    function show(state) {
        build();
        S = state;
        if (!S.busy) ui.busy.hidden = true;
        on = true;
        document.body.classList.add('ed-on');
        document.body.classList.toggle('ed-solo', !S.follow);
        if (G.Timeline && G.Timeline.on)
            $('tlClose').click();
        G.Home.hide();
        if ($('wizard'))
            $('wizard').hidden = true;
        for (const el of [ui.cv, ui.strip, ui.bar, ui.hint])
            el.hidden = false;
        ui.toggle.hidden = true;
        $('stName').value = doc().name;
        if (app.map) {
            app.map.setSurfaceMaskEnabled(!!follow() && C.LABELS.includes(curLayer()));
            app.map.draw();
        }
        resize();
        if (!S.follow)
            fitView();
        if (S.doc.terrain.some(z => z > 0) && (!S.follow || S.pending))
            scheduleLakePreview(S);
        renderAll();
        saveBadge();
    }
    function close() {
        openSequence++;
        if (ui && !on) ui.busy.hidden = true;
        if (ui?.modal.querySelector('.st-publish, .mge'))
            ui.modal.querySelector('[data-r="0"]').click();
        if (!ui || !on)
            return;
        provinceTap = null;
        S.roadGesture = null;
        ptrs.clear();
        pinch = panning = null;
        cancelCityDrag();
        cancelStroke();
        // 只在保存成功、仍是原会话且没有重新打开时释放草稿。
        const closing = S;
        clearTimeout(closing.saveT);
        clearTimeout(closing.coastT);
        clearTimeout(closing.scrT);
        clearTimeout(closing.brushFrame?.timer);
        flushSave().then(() => {
            if (on || S !== closing || closing.dirty || closing.saveP || closing.saveErr || closing.busy || closing.applying) return;
            S = null;
        }).catch(console.warn);
        on = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        fullDrawPending = false;
        for (const cv of [ui.cv, scene, labels, natCv, scr, lakeCv, riverLayer?.cv])
            if (cv) cv.width = cv.height = 0;
        sceneOwner = scene = riverLayer = lakeCv = scr = scrCtx = null;
        sceneKey = '';
        ui.bar.replaceChildren();
        $('stPanel').replaceChildren();
        clearTimeout(S.lakeTimer);
        S.analysisWorker?.terminate();
        S.analysisWorker = null;
        S.coastWorker?.terminate();
        S.coastWorker = null;
        for (const el of [ui.cv, ui.strip, ui.bar, ui.hint, ui.panel, ui.tab, ui.legend])
            el.hidden = true;
        app.call('creationClearTerrain', { key: S.terrainPreview?.key, close: true }).catch(console.warn);
        S.terrainPreview = null;
        document.body.classList.remove('ed-on', 'ed-solo');
        syncToggle();
        if (app.map) {
            app.map.setSurfaceMaskEnabled(false);
            app.map.refreshRaster?.();
            app.map.draw();
        }
    }
    async function exitEdit() {
        cancelCityDrag();
        cancelStroke();
        const exiting = S;
        busy('正在保存草稿…');
        await flushSave();
        if (S !== exiting || !on) return;
        busy(null);
        if (S.saveErr) {
            toast('退出前未能保存草稿，修改仍在当前页面，请重试：' + S.saveErr);
            return;
        }
        const d = doc(), pending = S.follow && S.baseT && terrainDiffers(d, S.baseT, S.baseDoc);
        close();
        if (!app.data) {
            app.studioClosed();
            return;
        }
        toast(S.pending || pending ? `改动已保存在本机草稿，还没应用到地图。下次点“编辑”会接着改；要让地图变成这样，点「${!S.follow ? '生成世界' : magicChanged(d) ? '重新推演' : pending ? '应用地形修改' : '应用人文修改'}」。` : '已退出编辑');
    }
    // ---------- 右侧图层条 ----------
    function stepState(id) {
        const d = doc(), m = d.modes;
        if (id === 'outline' || id === 'terrain')
            return m.terrain;
        if (id === 'water')
            return natFresh(d) ? 'auto' : m.terrain === 'empty' ? 'empty' : 'stale';
        if (id === 'magic') {
            const magic = d.baseState?.magic;
            if (!magic?.enabled) return 'disabled';
            return magic.terrain && Array.isArray(magic.places) ? 'manual' : 'auto';
        }
        if (id === 'province' || id === 'roads') {
            const [a, b] = id === 'province' ? [m.province, m.cities] : [m.roads, m.waterways];
            if (a === b || b === 'empty') return a;
            return a === 'empty' ? b : 'edited';
        }
        if (id === 'people') {
            const a = ['culture', 'language', 'religion'].map(k => m[k]);
            return a.every(x => x === 'empty') ? 'empty' : a.some(x => x === 'manual' || x === 'edited') ? 'edited' : 'auto';
        }
        if (id === 'check') {
            if (S.checkDirty || !S.checkResult)
                return 'unchecked';
            const c = S.checkResult;
            return c.some(x => x.level === 'error') ? 'error' : c.some(x => x.level === 'warn') ? 'warn' : 'ok';
        }
        if (id === 'history')
            return S.worldKey ? 'done' : 'empty';
        return m[id] || 'empty';
    }
    const CHIP = { disabled: ['未开启', ''], empty: ['未设置', ''], auto: ['自动', 'auto'], manual: ['手绘', 'manual'], edited: ['已修改', 'edited'], stale: ['待计算', 'warn'], unchecked: ['待检查', ''], error: ['有问题', 'error'], warn: ['有提醒', 'warn'], ok: ['就绪', 'auto'], done: ['已生成', 'auto'] };
    function stepStatus(id) {
        const [label, tone] = CHIP[stepState(id)];
        return { label, tone };
    }
    function chooseStep(id) {
        if (!on || S.busy || !ui.modal.hidden) return;
        if (id === 'magic') return editMagic(doc());
        if (PEOPLE.includes(id)) requestStep('people', id);
        else requestStep(id);
    }
    function renderSteps() {
        const cur = stripOf();
        ui.strip.innerHTML = STRIP.filter(it => !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map(it => {
            if (it.sep)
                return '<i class="ed-sep"></i>';
            const st = PEOPLE.includes(it.id) ? doc().modes[it.id] : stepState(it.id), ch = CHIP[st] || CHIP.empty;
            return `<button class="ed-step${cur === it.id ? ' on' : ''}" data-strip="${it.id}" title="${it.t}：${it.d}（${ch[0]}）"><svg viewBox="0 0 24 24"><path d="${it.icon}"/></svg><span>${it.t}</span><i class="ed-dot ${ch[1]}"></i></button>`;
        }).join('');
    }
    function setStep(id, fromMap, labelTool = 'pick') {
        if (S.follow && app.isBuiltinEarth() && GEO_STEPS.includes(id)) { toast('地球的实测地形和河湖已固定'); return; }
        if (!GEO_STEPS.includes(id)) {
            ensureAnalysis();
            updateHumanLand();
        }
        if (id === 'province' && S.step !== 'province') {
            const d = doc(), p = C.entity(d, 'province', S.sel.province);
            const owner = C.entity(d, 'country', S.sel.country) || C.entity(d, 'country', S.provCountry);
            S.provCountry = S.sel.country = owner?.id ?? null;
            if (!p || p.country !== S.provCountry)
                S.sel.province = null;
        }
        const enteringGeo = GEO_STEPS.includes(id) && id !== S.step;
        S.step = id;
        S.city = null;
        S.road = null;
        S.roadNode = null;
        S.draft = null;
        S.roadGesture = null;
        S.roadHover = null;
        S.lasso = null;
        S.riverDraft = null;
        S.riverSel = null;
        S.riverGesture = null;
        S.riverWidthPreview = null;
        if (GEO_STEPS.includes(id))
            S.geoStep = id;
        if (!fromMap)
            S.ro = null;
        const tl = toolsOf(id);
        if (['country', 'province', 'people'].includes(id))
            S.tool = labelTool;
        else if (id === 'roads')
            S.tool = 'select';
        else if (!tl.length)
            S.tool = 'pan';
        else if (enteringGeo || !tl.some(t => t[0] === S.tool))
            S.tool = tl[0][0];
        if (id !== 'province')
            S.ov.suit = false;
        if (!G.AtlasViewport.android)
            S.panelOpen = true;
        S.labelDirty = true;
        if (id === 'province' && labelTool !== 'pick')
            showDrawingMap(editingCities());
        app.map?.setSurfaceMaskEnabled?.(!!follow() && !S.ro && C.LABELS.includes(curLayer()), false);
        if (!fromMap)
            syncMap();
        renderAll();
        if (app.map) {
            app.map.refreshRaster?.();
            app.map.draw();
        }
        if (id === 'water' && !natFresh(doc()) && doc().modes.terrain !== 'empty')
            hint(S.nat && S.natRev === doc().terrainRev ? '河流有改动：点右侧“预览水系与气候”，看新河道汇入哪里、两岸的土壤和农业怎样变化。' : '地形有改动：点右侧“预览水系与气候”，按当前地形推出河流、气温、降水与生态。');
    }
    function showDrawingMap(showCities) {
        if (showCities)
            S.ov.cities = true;
        if (matchMedia('(max-width: 980px)').matches) {
            S.panelOpen = false;
            ui.panel.hidden = true;
            ui.tab.hidden = false;
        }
    }
    function renderAll() { if (app.map)
        app.map.setSurfaceMaskEnabled(!!follow() && !S.ro && C.LABELS.includes(curLayer())); renderSteps(); renderTools(); renderPanel(); renderLegend(); ui.panel.hidden = !S.panelOpen; ui.tab.hidden = S.panelOpen; S.labelDirty = true; draw(); }
    // ---------- 底部画笔栏 ----------
    function renderTools() {
        const tl = toolsOf(S.step).filter(t => t[0] !== 'pan' || matchMedia('(pointer: coarse)').matches), b = brush(), isBrush = BRUSH_TOOLS.includes(S.tool), terrainish = ['outline', 'terrain', 'water'].includes(S.step);
        if (S.ro) {
            ui.bar.innerHTML = `<div class="ed-left"><div class="ed-note">「${esc(S.ro)}」是推演结果，不能直接画。切到可以改的图：</div><div class="ed-tools">${STRIP.filter(it => !it.sep && !['check', 'history'].includes(it.id) && !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map(it => `<button class="st-tool" data-strip="${it.id}" title="${it.d}"><svg viewBox="0 0 24 24"><path d="${it.icon}"/></svg><span>${it.t}</span></button>`).join('')}</div></div><div class="ed-acts">${actButtons()}</div>`;
            hint('');
            return;
        }
        const selected = ['country', 'province', 'people'].includes(S.step) ? C.entity(doc(), curLayer(), S.sel[curLayer()]) : null;
        const toolName = (k, t) => k === 'paint' ? '涂抹' : k === 'lasso' ? '圈地' : k === 'erase' ? '擦除所选' : t;
        const tools = tl.length ? `<div class="ed-tools">${tl.map(([k, t, d]) => `<button class="st-tool${S.tool === k ? ' on' : ''}" data-tool="${k}" ${needsSelection(k) && !selected ? 'disabled' : ''} title="${needsSelection(k) && !selected ? '请先选择或新建对象' : toolName(k, t)}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg><span>${toolName(k, t)}</span></button>`).join('')}</div>${selected && S.tool !== 'pick' ? `<span class="ed-target">${S.tool === 'erase' ? '只擦除' : '目标'}：${esc(selected.name)}</span>` : ''}`
            : `<div class="ed-note">${S.step === 'check' ? '在右侧查看检查结果，一键补全空白' : '在右侧生成历史，或打开以前的版本'}</div>`;
        // 地理三步的笔刷可以细到 0.25：海陆笔小于 1 时直接画在地图原分辨率上（细笔），地势笔最细约一格
        const fineBrush = terrainish || C.LABELS.includes(curLayer()), fineLine = fineBrush && b.size < 1;
        if (!fineBrush && b.size < 1)
            b.size = 1;
        const sliders = isBrush ? `<div class="ed-sliders"><label title="${fineBrush ? '小于 1 时为细笔，海陆和划界可细至一格' : '笔刷半径'}">大小<input type="range" data-brush="size" min="${fineBrush ? 0.25 : 1}" max="40" step="0.25" value="${b.size}"><b>${b.size}</b></label>
        ${terrainish && !['land', 'sea', 'eraseT'].includes(S.tool) ? `<label>强度<input type="range" data-brush="strength" min="0.05" max="1" step="0.05" value="${b.strength}"><b>${Math.round(b.strength * 100)}</b></label>` : ''}
        ${['outline', 'terrain'].includes(S.step) && !['eraseT', 'smooth'].includes(S.tool) ? `<label title="${S.step === 'terrain' ? '调节山脊、坡面等地势细节' : '控制岸线的海湾、岬角与细节'}">算法介入<input type="range" data-brush="algorithm" min="0" max="1" step="0.05" value="${b.algorithm}"><b>${Math.round(b.algorithm * 100)}</b></label>` : ''}
        <label title="笔迹左右摆动、边缘起伏的幅度；0 为沿着鼠标走">抖动<input type="range" data-brush="jitter" min="0" max="1" step="0.05" value="${b.jitter}"><b>${Math.round(b.jitter * 100)}</b></label></div>` : '';
        const coastLock = S.step === 'terrain' && isBrush && S.tool !== 'eraseT'
            ? `<label class="ed-coast-lock" title="开启时，地势笔刷保留落笔前的海岸和湖岸"><span>锁定海岸</span><input type="checkbox" role="switch" data-protect-coast ${b.protectCoast ? 'checked' : ''}></label>` : '';
        const prev = S.follow ? `<div class="st-seg ed-prev" title="预览：编辑后的样子 / 编辑前的原图（按住 Tab 也可临时看原图）"><button class="${S.compare ? '' : 'on'}" data-prev="edit">编辑后</button><button class="${S.compare ? 'on' : ''}" data-prev="orig">原图</button></div>` : '';
        const fillMode = selected && ['paint', 'lasso', 'fill'].includes(S.tool) ? `<div class="st-seg ed-fill-mode" role="group" aria-label="填充范围"><button data-fill-mode="empty" aria-pressed="${!!S.fillOnly}" class="${S.fillOnly ? 'on' : ''}" title="只填当前图层的空白，保留已有归属">只填空白</button><button data-fill-mode="overwrite" aria-pressed="${!S.fillOnly}" class="${S.fillOnly ? '' : 'on'}" title="允许将已有归属改划到选中对象">${S.step === 'country' ? '可吞并邻地' : '覆盖改界'}</button></div>` : '';
        const drawingKind = S.step === 'roads' ? roadKind(S.tool) : null;
        const roadActions = S.step === 'roads' ? '<div data-road-actions hidden></div>' : '';
        const newRoadGrade = drawingKind ? `<label class="st-num ed-road-grade"><span>${drawingKind === 'land' ? '新道路等级' : '新航线等级'}</span><select data-road-grade>${gradeOptions(drawingKind === 'land' ? [['auto', '按城市规模自动'], ...ROADCLS] : WATERCLS, S.roadGrade[drawingKind])}</select></label>` : '';
        // 画笔收进一扇可以折叠的小窗：窗头留在底栏左端（显示当前笔与大小），窗身向上展开
        const curTool = tl.find(t => t[0] === S.tool), stepInfo = STEPS.find(x => x.id === S.step), stepNo = String(STEPS.findIndex(x => x.id === S.step) + 1).padStart(2, '0');
        const palHead = `<button class="ed-pal-head" data-pal="1" aria-expanded="${!S.palClosed}" title="${S.palClosed ? '展开画笔窗' : '收起画笔窗'}"><span class="ed-pal-no">${stepNo}</span>${curTool ? `<svg viewBox="0 0 24 24"><path d="${curTool[2]}"/></svg>` : ''}<b>${curTool ? esc(toolName(curTool[0], curTool[1])) : esc(stepInfo ? stepInfo.t : '')}</b>${isBrush ? `<em>${fineLine ? '细笔 ' : ''}${b.size}</em>` : ''}<i aria-hidden="true"></i></button>`;
        ui.bar.innerHTML = `<div class="ed-left ed-palette${S.palClosed ? ' closed' : ''}">${palHead}<div class="ed-pal-body"><header class="ed-pal-cap"><span>${esc(stepInfo ? stepInfo.t : '')}</span><small>${tl.length ? tl.length + ' 支笔' : '拖动平移'}</small></header>${roadActions}${S.step === 'water' ? riverActionsHtml() : ''}${tools}${fillMode}${coastLock}${sliders}${newRoadGrade}</div></div><div class="ed-acts"><button class="st-icon" data-act="undo" title="撤销（Ctrl+Z）">↶</button><button class="st-icon" data-act="redo" title="重做（Ctrl+Y）">↷</button>${prev}
      ${actButtons()}</div>`;
        if (S.step === 'roads') {
            syncRoadActions();
            return;
        }
        const labelHelp = S.tool === 'erase' ? selected ? `只将「${selected.name}」擦为空白；其他区域保留` : '先选择要擦除的对象' : ['paint', 'lasso', 'fill'].includes(S.tool) ? (S.fillOnly ? '只填空白：已有归属保持不变' : '覆盖改界：将经过的区域划入所选对象') + (S.tool === 'fill' ? '；点选一片连通区域' : '') + (S.step === 'province' ? '；仅限所属国家境内' : '') : '';
        hint(labelHelp || (S.tool === 'eraseT' ? eraserHelp() : BRUSH_HELP[S.tool] || { lassoLand: '按住拖出一个圈，圈内全部变成陆地', lassoSea: '按住拖出一个圈，圈内全部变成海洋', annexProvince: '点另一国的省份，将全省划入当前国家', annex: '先选吞并方，再点地图上要吞并的国家', placeSeat: '点本省城市设为治所，点省内空地可建城并设为治所', placeCity: '点陆地连续放置城市，按位置自动归属省份', citySelect: '点城市编辑，拖动可迁城。跨省迁移后按新位置更新归属和治所', pick: S.step === 'province' ? '点省份选区，点城市标记编辑城市' : '点地图选择对象；选择不会改变边界', origin: '点地图，设为所选文化 / 语言 / 宗教的发源地', pan: '可直接拖动地图', riverDraw: '点源头和下游位置画出自然河曲；可加必经节点，也可按住拖动徒手画', riverEdit: '点选一段天然河或手绘河，编辑节点或逐段设宽度', riverCut: '按住拖过河道，河水在这里渗入地下，下游断流', riverErase: '点手绘河道或截断处的笔迹删除它' }[S.tool] || ''));
        if (S.step === 'water')
            riverHint();
    }
    function magicChanged(d=doc()) {
        return S.follow && G.MagicSettings.encodeKey(d.baseState?.magic)!==G.MagicSettings.encodeKey(app.state?.magic);
    }
    function publicationTerrain(d) {
        return C.heightmap(d,S.full,!!(d.generatedLakes || S.baseDoc?.currentLakes),true);
    }
    async function setMagic(d, magic) {
        const admin = G.AdminSys, linked = magic?.enabled ? [] :
            d.countries.filter(c=>admin.MAGIC_KEYS.includes(c.regimeOverride) || admin.MAGIC_KEYS.includes(c.currentRegime));
        const manual = linked.filter(c=>admin.MAGIC_KEYS.includes(c.regimeOverride));
        if (manual.length && !await confirmBox('关闭魔法并调整政体？',
            '以下 '+manual.length+' 个国家选择了魔法政体：'+manual.slice(0,6).map(c=>esc(c.name)).join('、')+(manual.length>6?'等':'')+
            '。关闭后将改为对应的普通政体，其他国家设置不变。可撤销。','关闭并调整')) return false;
        d.baseState ||= baseState(d);
        const parts = linked.length ? ['magic','countries'] : ['magic'];
        const before = C.snapshotState(d,parts);
        for (const c of linked) {
            if (c.regimeOverride) c.regimeOverride = admin.plainRegime(c.regimeOverride);
            if (c.currentRegime) c.currentRegime = admin.plainRegime(c.currentRegime);
        }
        if (magic) d.baseState.magic = magic;
        else delete d.baseState.magic;
        push({type:'state',before,after:C.snapshotState(d,parts)});
        S.nat=S.natureBinding=S.natPainted=null;
        markDirty();
        setPending(differsFromBase(),false);
        renderAll();
        return true;
    }
    async function editMagic(d) {
        if (!on || S.busy || !ui.modal.hidden || S.follow && app.isBuiltinEarth()) return;
        const editor=S, state=baseState(d), hm=publicationTerrain(d);
        const existing=S.follow && !magicChanged(d) ? S.full.magicSites || [] : [];
        const run=async st=>(await app.call('creationMagicPreview',{cfg:G.Config.toCfg(st),heightmap:hm})).data;
        const before=G.MagicSettings.encodeKey(state.magic);
        S.magicOpen = true;
        let accepted;
        try { accepted = await G.MagicEditor.open(ui.modal,state,hm,existing,run); }
        finally { editor.magicOpen = false; }
        if (!accepted || !on || S!==editor || before===G.MagicSettings.encodeKey(state.magic)) return;
        if (!await setMagic(d,state.magic)) return;
        await flushSave();
        toast(S.saveErr || (S.follow?'魔法设置已保存到草稿。点击「重新推演」更新地图和历史。':'魔法设置已保存到草稿，生成世界时生效。'));
    }
    function actButtons() {
        const pend = S.pending;
        const terrainChanged = S.baseT && terrainDiffers(doc(), S.baseT, S.baseDoc);
        const applyLabel = !S.follow ? '生成世界' : magicChanged() ? '重新推演' : terrainChanged ? '应用地形修改' : '应用人文修改';
        const applyTitle = !S.follow ? '根据草稿生成世界与历史' : magicChanged() ? '按魔法设置重新推演地形、水系、文明和历史' : terrainChanged ? '更新当前地形、气候与水系，保留既有历史' : '将人文修改应用到当前地图，保留地形与历史';
        return `<button class="btn ghost ed-save" data-act="save" title="立即保存到本机草稿">${saveButtonText()}</button>
      <button class="btn primary ed-go${pend ? ' pend' : ''}" data-act="apply" ${S.applying ? 'disabled' : ''} title="${applyTitle}">${pend ? '<i class="ed-pdot"></i>' : ''}${S.applying ? '应用中…' : applyLabel}</button>
      <button class="btn ghost ed-done" data-act="exit" title="离开编辑；改动保留在草稿里">退出</button>`;
    }
    function eraserHelp() { if (doc().generatedElevation)
        return '恢复笔刷经过处上次自动生成的地形'; return S.full ? '恢复笔刷经过处的原始地形' : '恢复笔刷经过处的初始海底'; }
    function eraserRef() { const B = terrainBase().T; return i => B[i]; }
    function hint(t) { if (!ui)
        return; ui.hint.textContent = t ? t + (matchMedia('(pointer: coarse)').matches ? '　·　双指拖动平移、捏合缩放' : '　·　右键或空格拖动平移，滚轮缩放') : ''; ui.hint.hidden = !t || !on; }
    // ---------- 视图：跟随世界地图的镜头；没有可跟随的世界时用自己的镜头 ----------
    const follow = () => S.follow && app.map && app.map.d && app.map.W === doc().W * 2;
    let dpr = 1;
    function vp() { if (follow()) {
        const v = app.map.view;
        return { s: v.s * 2, x0: v.x, y0: v.y };
    } const v = S.view, s = v.scale; return { s, x0: -v.ox * s, y0: -v.oy * s }; }
    const toCell = (px, py) => { const p = vp(); return [(px - p.x0) / p.s, (py - p.y0) / p.s]; };
    const wrapX = x => { const W = doc().W; return ((x % W) + W) % W; };
    function resize() { const r = $('stage').getBoundingClientRect(); dpr = G.AtlasViewport.pixelRatio(); const w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(10, Math.round(r.height * dpr)); if (ui.cv.width !== w)
        ui.cv.width = w; if (ui.cv.height !== h)
        ui.cv.height = h; S && (S.vw = r.width, S.vh = r.height); draw(); }
    function fitView() { const d = doc(), w = S.vw || 800, h = S.vh || 600, s = Math.min(w / d.W, h / d.H) * 0.96; S.view = { scale: s, ox: -(w / s - d.W) / 2, oy: -(h / s - d.H) / 2 }; }
    const minScale = () => Math.min((S.vw || 800) / doc().W, (S.vh || 600) / doc().H) * 0.6;
    function clampView() { const v = S.view, d = doc(), vh = (S.vh || 600) / v.scale; if (vh >= d.H)
        v.oy = -(vh - d.H) / 2;
    else
        v.oy = clamp(v.oy, -vh * 0.3, d.H - vh * 0.7); if (v.ox > d.W * 2)
        v.ox -= d.W; if (v.ox < -d.W * 2)
        v.ox += d.W; }
    let frameT = 0;
    const mapFrame = () => { clearTimeout(frameT); frameT = setTimeout(() => app.map.scheduleFrame && app.map.scheduleFrame(), 140); };
    function pan(dx, dy) { if (follow()) {
        const v = app.map.view;
        v.x += dx;
        v.y += dy;
        app.map.clamp();
        app.map.draw();
        mapFrame();
    }
    else {
        S.view.ox -= dx / S.view.scale;
        S.view.oy -= dy / S.view.scale;
        clampView();
    } draw(); }
    function zoomAt(f, px, py) { if (follow()) {
        app.map.setScaleAt(app.map.view.s * f, px, py);
        mapFrame();
    }
    else {
        const v = S.view, s = clamp(v.scale * f, minScale(), 60), wx = px / v.scale + v.ox, wy = py / v.scale + v.oy;
        S.view = { scale: s, ox: wx - px / s, oy: wy - py / s };
        clampView();
    } draw(); }
    function centerOn(x, y) { if (follow()) {
        const v = app.map.view;
        v.x = S.vw / 2 - x * 2 * v.s;
        v.y = S.vh / 2 - y * 2 * v.s;
        app.map.clamp();
        app.map.draw();
        mapFrame();
    }
    else {
        const v = S.view;
        v.ox = x - S.vw / v.scale / 2;
        v.oy = y - S.vh / v.scale / 2;
        clampView();
    } draw(); }
    // 镜头变化（地图自身的缩放按钮、键盘）时重画覆盖层
    let lastKey = '';
    function onMapDraw() { if (!on || !S || !follow())
        return; const p = vp(), k = [p.s, p.x0, p.y0, ui.cv.width, ui.cv.height, app.map.surfaceRevision || 0, app.map.texDataKey].join(':'); if (k !== lastKey) {
        lastKey = k;
        draw();
    } }
    // ---------- 绘制 ----------
    let labels, labCtx, natCv, natCtx, ctx;
    function setupCanvas() {
        ctx = ui.cv.getContext('2d');
        labels = document.createElement('canvas');
        natCv = document.createElement('canvas');
        const cv = ui.cv;
        cv.addEventListener('pointerdown', onDown);
        cv.addEventListener('pointermove', onMove);
        cv.addEventListener('pointerup', onUp);
        cv.addEventListener('pointercancel', onUp);
        // 道路手势由指针事件处理，避免触屏浏览器在快速拖绘后吞掉首次工具栏点击。
        cv.addEventListener('touchstart', e => {
            if ((S?.step === 'roads' && S.tool !== 'pan' || S?.step === 'water' && ['riverDraw', 'riverEdit', 'riverCut'].includes(S.tool)) && e.cancelable)
                e.preventDefault();
        }, { passive: false });
        cv.addEventListener('lostpointercapture', e => { if (S?.roadGesture?.pointerId === e.pointerId)
            onUp(e); });
        // 省份点选由 pointerup 完成。阻止浏览器再把兼容鼠标点击投给刚打开的属性面板。
        cv.addEventListener('touchend', e => { if (S?.step === 'province')
            e.preventDefault(); }, { passive: false });
        cv.addEventListener('pointerleave', () => { if (S) {
            S.hover = null;
            S.roadHover = null;
            draw(true);
        } });
        cv.addEventListener('wheel', onWheel, { passive: false });
        cv.addEventListener('contextmenu', e => e.preventDefault());
    }
    function terrainBase() { return C.generatedBase(doc()) || S.full || C.oceanBase(doc()); }
    // Live edits share the same smooth B-spline sampling in both standalone and map-following views.
    function liveLabelSampler(h, layer, stroke) {
        const W = h.W, H = h.H, L = h.layers[layer], ids = new Int32Array(16), weights = new Float64Array(16), wx = new Float64Array(4), wy = new Float64Array(4);
        const spline = (t, a) => { const u = 1 - t; a[0] = u * u * u / 6; a[1] = (3 * t * t * t - 6 * t * t + 4) / 6; a[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; a[3] = t * t * t / 6; };
        return (x, y) => { const fx = x * 2 - .5, fy = y * 2 - .5, ix = Math.floor(fx), iy = Math.floor(fy); spline(fx - ix, wx); spline(fy - iy, wy); let changed = false; for (let dy = 0; dy < 4; dy++)
            for (let dx = 0; dx < 4; dx++) {
                const xx = ((ix + dx - 1) % W + W) % W, yy = clamp(iy + dy - 1, 0, H - 1), f = yy * W + xx, n = dy * 4 + dx;
                ids[n] = h.land[f] ? L[f] : -2;
                weights[n] = wx[dx] * wy[dy];
                if (h.land[f] && L[f] !== stroke.base[f])
                    changed = true;
            } if (!changed)
            return undefined; let best = -2, score = -1; for (let n = 0; n < 16; n++) {
            const id = ids[n];
            if (id === -2 || id === best)
                continue;
            let sum = 0;
            for (let j = 0; j < 16; j++)
                if (ids[j] === id)
                    sum += weights[j];
            if (sum > score) {
                best = id;
                score = sum;
            }
        } return best; };
    }
    function paintLabels() {
        prepLabels();
        const h = doc().human, layer = curLayer(), overlay = S.humanPreview;
        const stroke = S.liveHuman && S.stroke;
        if (labels.width !== h.W || labels.height !== h.H) {
            labels.width = h.W;
            labels.height = h.H;
            labCtx = labels.getContext('2d');
            S.labelImg = null;
        }
        if (!labCtx)
            labCtx = labels.getContext('2d');
        const sameLayer = S.labelImg && S.labelRasterLayer === layer;
        const sameSample = sameLayer && S.labelRasterSample === overlay?.sample;
        if (sameSample && !stroke && !S.labelRasterLive) {
            S.dirtyBox = null;
            return;
        }
        if (!S.labelImg)
            S.labelImg = labCtx.createImageData(h.W, h.H);
        const img = S.labelImg, pixels = img.data, sample = stroke ? liveLabelSampler(h, layer, stroke) : null;
        let livePainted = !!(stroke && sameSample && S.labelRasterLive);
        let rects = [[0, 0, h.W, h.H]];
        if (stroke && sameSample && S.dirtyBox) {
            const [left, top, right, bottom] = S.dirtyBox;
            rects = [[Math.floor(left * 2) - 2, Math.max(0, Math.floor(top * 2) - 2),
                    Math.ceil(right * 2) + 2, Math.min(h.H, Math.ceil(bottom * 2) + 2)]];
        }
        else if (!stroke && sameLayer && overlay?.rasterRects && S.labelRasterSample === overlay.rasterFrom) {
            rects = overlay.rasterRects;
        }
        if (!overlay)
            pixels.fill(0);
        for (const [x0, y0, x1, y1] of rects) {
            const width = Math.min(h.W, x1 - x0);
            if (width <= 0 || y1 <= y0)
                continue;
            const first = ((x0 % h.W) + h.W) % h.W;
            if (overlay)
                for (let y = y0; y < y1; y++)
                    for (let dx = 0; dx < width; dx++) {
                        const x = (first + dx) % h.W, i = y * h.W + x, o = i * 4;
                        pixels[o] = pixels[o + 1] = pixels[o + 2] = pixels[o + 3] = 0;
                        if (!h.land[i])
                            continue;
                        const gx = (x + .5) / 2, gy = (y + .5) / 2;
                        const liveId = sample?.(gx, gy);
                        if (liveId !== undefined)
                            livePainted = true;
                        const c = overlay.colors.get(liveId ?? overlay.sample(gx, gy));
                        if (c) {
                            pixels[o] = c[0];
                            pixels[o + 1] = c[1];
                            pixels[o + 2] = c[2];
                            pixels[o + 3] = editingTerritory() ? TERRITORY_ALPHA : 180;
                        }
                    }
            const n = Math.min(width, h.W - first);
            labCtx.putImageData(img, 0, 0, first, y0, n, y1 - y0);
            if (n < width)
                labCtx.putImageData(img, 0, 0, 0, y0, width - n, y1 - y0);
        }
        S.labelRasterLayer = layer;
        S.labelRasterSample = overlay?.sample;
        S.labelRasterLive = livePainted;
        S.dirtyBox = null;
    }
    function paintNature() {
        const n = S.nat;
        if (!n)
            return;
        const { W, H } = n;
        if (natCv.width !== W || natCv.height !== H) {
            natCv.width = W;
            natCv.height = H;
        }
        if (!natCtx)
            natCtx = natCv.getContext('2d');
        const img = natCtx.createImageData(W, H), px = img.data, mode = S.ov.nature, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        for (let i = 0; i < W * H; i++) {
            if (n.biome[i] === 255)
                continue;
            let c = null;
            if (mode === 'biome') {
                const b = n.biome[i];
                if (b !== 255 && BIOMES[b])
                    c = unhex(BIOMES[b][1]);
            }
            else if (mode === 'pann') {
                const t = clamp(Math.log(1 + n.pann[i] / 100) / Math.log(41), 0, 1);
                c = t < 0.5 ? lerp([233, 216, 166], [159, 211, 168], t * 2) : lerp([159, 211, 168], [47, 127, 184], (t - 0.5) * 2);
            }
            else if (mode === 'tann') {
                const t = clamp((n.tann[i] + 20) / 50, 0, 1);
                c = t < 0.5 ? lerp([61, 111, 182], [243, 239, 196], t * 2) : lerp([243, 239, 196], [210, 83, 61], (t - 0.5) * 2);
            }
            if (c) {
                const o = i * 4;
                px[o] = c[0];
                px[o + 1] = c[1];
                px[o + 2] = c[2];
                px[o + 3] = 205;
            }
        }
        natCtx.putImageData(img, 0, 0);
        S.natPainted = mode + S.natRev;
    }
    let raf = 0, fullDrawPending = false, scene = null, sceneOwner = null, sceneKey = '';
    function draw(cursorOnly = false) { if (!S || !on)
        return; if (!cursorOnly)
        fullDrawPending = true; if (!raf)
        raf = requestAnimationFrame(drawNow); }
    function sceneViewKey() { const p = vp(), fol = follow(); return [p.s, p.x0, p.y0, ui.cv.width, ui.cv.height, !!fol, fol ? app.map.surfaceRevision || 0 : 0, !!S.compare, !!S.ro].join(':'); }
    function saveScene() { const cv = ui.cv; if (!scene)
        scene = document.createElement('canvas'); if (scene.width !== cv.width)
        scene.width = cv.width; if (scene.height !== cv.height)
        scene.height = cv.height; const g = scene.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(cv, 0, 0); sceneOwner = S; sceneKey = sceneViewKey(); }
    function drawNow() {
        raf = 0;
        if (!S || !on) {
            fullDrawPending = false;
            return;
        }
        const d = doc(), W = d.W, H = d.H, cv = ui.cv, fol = follow(), full = fullDrawPending;
        fullDrawPending = false;
        if (!full && scene && sceneOwner === S && sceneKey === sceneViewKey()) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, cv.width, cv.height);
            ctx.drawImage(scene, 0, 0);
            if (!(fol && S.ro))
                drawCursor();
            return;
        }
        if (fol && S.baseDirty && S.stroke?.kind === 'terrain' && S.dirtyBox) {
            // These tools preserve land/sea signs and coast strength, so the existing
            // distance field and flip mask remain valid throughout the stroke.
            const tool = S.stroke.tool;
            // A coast-locked relief operation cannot change the land mask. Even a
            // pristine world whose coast mask is null can reuse its known coastline.
            const stableCoast = S.coast?.source === d && (['mountain', 'hills', 'peak', 'valley', 'plain', 'basin', 'smooth'].includes(tool) ||
                S.stroke.opt.protectCoast !== false && ['raise', 'lower', 'plateau'].includes(tool));
            if (!stableCoast)
                updateLiveTerrain(S.dirtyBox);
        }
        let waterBounds = null;
        if (S.baseDirty && (!fol || GEO_STEPS.includes(S.step))) {
            prepTerrain();
            if (fol && S.dirtyBox && S.stroke?.kind === 'terrain' && !S.stroke.lockCoast)
                waterBounds = updateLiveWater(S.dirtyBox);
        }
        if (S.labelDirty) {
            if (fol)
                prepLabels();
            else
                paintLabels();
        }
        const showNature = S.step === 'water' && S.ov.nature !== 'none' && S.nat && S.natRev === d.terrainRev;
        if (showNature && S.natPainted !== S.ov.nature + S.natRev)
            paintNature();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
        if (!fol) {
            ctx.fillStyle = '#0f3439';
            ctx.fillRect(0, 0, cv.width, cv.height);
        }
        if ((S.compare || S.ro) && fol) {
            saveScene();
            if (!S.ro)
                drawCursor();
            return;
        } // 预览原图：覆盖层只留笔刷圈
        const p = vp(), s = p.s * dpr;
        if (!fol) {
            // The untouched standalone world has one physical depth everywhere.
            // Its uniform colour needs one fill, even on a high-DPI monitor.
            const style = rampOf(), sea = style.sea, level = C.oceanBase(d).full[0];
            const k = G.Render.seaRampIndex(level, style.seaBands);
            ctx.fillStyle = sea && app.aux?.depth !== false ? 'rgb(' + sea.out[k] + ',' + sea.out[k + 1] + ',' + sea.out[k + 2] + ')' : 'rgb(185,220,236)';
            const top = Math.ceil(p.y0 * dpr - .5), end = Math.ceil((p.y0 + H * p.s) * dpr - .5);
            ctx.fillRect(0, top, cv.width, end - top);
        }
        const physicalPreview = fol && GEO_STEPS.includes(S.step);
        if (physicalPreview)
            drawFollowTerrain(p, cv, waterBounds);
        const screenOverlay = fol ? S.humanPreview : S.anyChange;
        if (screenOverlay) {
            const viewKey = [p.s, p.x0, p.y0, cv.width, cv.height].join(':'), style = [fol && curLayer(), fol && S.step, app.aux?.detail, app.aux?.style, app.aux?.elev, app.aux?.depth, app.aux?.coast, app.aux?.relief].join(':'), key = viewKey + ':' + style;
            const footprint = !fol && S.terrainBounds ? screenBox(standaloneBounds(), p, dpr, cv.width, cv.height, W) : null;
            const sparse = !fol && (!footprint || (footprint[2] - footprint[0]) * (footprint[3] - footprint[1]) < cv.width * cv.height / 4);
            if (key !== S.scrKey) {
                const moving = !sparse && S.scrKey && viewKey !== S.scrViewKey && S.scrStyle === style && S.scrRev === S.rev;
                const reused = moving && !fol && reprojectTerrain(p, cv);
                S.scrReprojected = reused;
                S.scrKey = key;
                S.scrViewKey = viewKey;
                S.scrStyle = style;
                S.scrRev = S.rev;
                S.dirtyBox = null;
                if (!reused) {
                    S.cameraAnchor = null;
                    renderScreen();
                }
                S.scrPose = p;
                clearTimeout(S.scrT);
                if (reused) {
                    const state = S;
                    S.scrT = setTimeout(() => { if (S === state && on) {
                        S.scrKey = '';
                        draw();
                    } }, 160);
                }
            }
            else if (S.rev !== S.scrRev) {
                S.cameraAnchor = null;
                clearTimeout(S.scrT);
                if (S.scrReprojected) {
                    S.scrReprojected = false;
                    S.scrPose = p;
                    renderScreen();
                }
                else
                    renderScreen(S.dirtyBox);
                S.scrRev = S.rev;
                S.dirtyBox = null;
            }
            else if (fol && S.humanPreview && S.scrSurfaceRevision !== app.map.surfaceRevision)
                renderHumanScreen();
            S.scrSurfaceRevision = app.map?.surfaceRevision;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            if (sparse) {
                if (footprint) {
                    const [x, y, right, bottom] = footprint;
                    ctx.drawImage(scr, x, y, right - x, bottom - y, x, y, right - x, bottom - y);
                }
            }
            else
                ctx.drawImage(scr, 0, 0, cv.width, cv.height);
        }
        else {
            S.scrKey = '';
            S.cameraAnchor = null;
            S.scrPose = null;
            S.dirtyBox = null;
        }
        if (fol && S.step === 'roads') {
            ctx.fillStyle = 'rgba(251,246,234,.38)';
            ctx.fillRect(0, 0, cv.width, cv.height);
        }
        ctx.setTransform(s, 0, 0, s, p.x0 * dpr, p.y0 * dpr);
        const k0 = Math.floor(-p.x0 / p.s / W) - 1, k1 = Math.floor((cv.width / dpr - p.x0) / p.s / W) + 1;
        if (!fol)
            for (let k = k0; k <= k1; k++) {
                if (showNature) {
                    ctx.imageSmoothingEnabled = true;
                    ctx.drawImage(natCv, k * W, 0, W, H);
                }
                if (S.humanPreview || S.liveHuman) {
                    ctx.imageSmoothingEnabled = true;
                    ctx.drawImage(labels, k * W, 0, W, H);
                }
            }
        if (fol && showNature)
            for (let k = k0; k <= k1; k++) {
                ctx.imageSmoothingEnabled = true;
                ctx.drawImage(natCv, k * W, 0, W, H);
            }
        if (S.step === 'province' && S.ov.suit && S.suit && S.suitCanvas)
            for (let k = k0; k <= k1; k++)
                ctx.drawImage(S.suitCanvas, k * W, 0, W, H);
        ctx.lineJoin = ctx.lineCap = 'round';
        const drawCopies = draw => {
            for (let k = k0; k <= k1; k++) {
                ctx.save();
                ctx.translate(k * W, 0);
                draw(p.s, k * W);
                ctx.restore();
            }
        };
        // 河流预览：湖面之上、城市边界之下。视图不动时（塑形、涂色）直接贴上一帧画好的河流层
        const layer = riverPreview();
        if (layer?.field && S.ov.rivers) {
            const lakesFirst = !follow() && paintNatLakes();
            if (lakesFirst)
                drawCopies(sc => { const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(lakesFirst, 0, 0, W, H); ctx.imageSmoothingEnabled = sm; });
            if (S.step === 'water') drawRiverOverlay(p, true);
            drawRiverLayer(layer, p, s, k0, k1, W, !!(panning || pinch));
        } else if (S.step === 'water') {
            drawRiverOverlay(p, true);
        }
        drawCopies(drawVectors);
        if (layer && (S.step === 'water' || S.ov.rivers && layer.draw.length))
            drawCopies(sc => drawRiverEdits(sc, layer));
        if (S.ov.roads && (editingCities() || ['roads', 'check', 'history'].includes(S.step)))
            drawVisibleRoads(p);
        drawCopies(drawMapObjects);
        if (!fol) {
            ctx.strokeStyle = 'rgba(199,161,90,.6)';
            ctx.lineWidth = 1 / p.s;
            ctx.strokeRect(k0 * W, 0, (k1 - k0 + 1) * W, H);
        }
        if (panning || pinch || S.stroke?.kind === 'terrain')
            sceneOwner = null;
        else
            saveScene();
        drawCursor();
    }
    // ---------- 跟随世界地图时的预览：按屏幕分辨率逐像素绘制改动 ----------
    // 地形 = 地图原分辨率高程 + 改动量（与“应用到地图”时交给引擎的高度图完全相同），用地图自己的分层设色、晕渲与缩放细节，
    // 所以改动处与周围地图无缝衔接、放大也不糊；国家等图层的边界按相邻四格的双线性权重取主，画出平滑的边界而不是一格一格的台阶
    let scr = null, scrCtx = null;
    function unionBounds(a, b) {
        return a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice();
    }
    // Keep an exact camera frame as the source while navigating. Only newly
    // exposed strips need terrain sampling; once motion stops every pixel is
    // rendered at its final location and screen density.
    function reprojectTerrain(p, cv) {
        if (!S.scrPose || scr.width !== cv.width || scr.height !== cv.height)
            return false;
        const w = cv.width, h = cv.height;
        if (!S.cameraAnchor) {
            const image = S.cameraCanvas || (S.cameraCanvas = document.createElement('canvas'));
            if (image.width !== w)
                image.width = w;
            if (image.height !== h)
                image.height = h;
            const g = image.getContext('2d');
            g.clearRect(0, 0, w, h);
            g.drawImage(scr, 0, 0);
            S.cameraAnchor = { image, pose: S.scrPose };
        }
        const { image, pose } = S.cameraAnchor, scale = p.s / pose.s;
        const x = (p.x0 - pose.x0 * scale) * dpr, y = (p.y0 - pose.y0 * scale) * dpr;
        const left = clamp(Math.ceil(x), 0, w), right = clamp(Math.floor(x + w * scale), 0, w);
        const top = clamp(Math.ceil(y), 0, h), bottom = clamp(Math.floor(y + h * scale), 0, h);
        if (right <= left || bottom <= top)
            return false;
        scrCtx.clearRect(0, 0, w, h);
        scrCtx.drawImage(image, x, y, w * scale, h * scale);
        const visible = screenBox(standaloneBounds(), p, dpr, w, h, doc().W);
        if (visible) {
            const strips = [[0, 0, w, top], [0, bottom, w, h], [0, top, left, bottom], [right, top, w, bottom]];
            for (const r of strips) {
                const region = [Math.max(visible[0], r[0]), Math.max(visible[1], r[1]), Math.min(visible[2], r[2]), Math.min(visible[3], r[3])];
                if (region[2] > region[0] && region[3] > region[1])
                    renderScreen(null, region);
            }
        }
        if ((right - left) * (bottom - top) < .92 * w * h || scale > 1.5 || scale < .75)
            S.cameraAnchor = null;
        return true;
    }
    function standaloneBounds() {
        const [x0, y0, x1, y1] = S.terrainBounds;
        // Includes the finite influence of the coast mask and the shading stencil.
        const pad = C.coastReach + 3;
        return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    }
    function screenBox(box, p, rq, w, h, W) {
        const Y0 = Math.max(0, Math.floor((box[1] * p.s + p.y0) * rq) - 3), Y1 = Math.min(h, Math.ceil((box[3] * p.s + p.y0) * rq) + 3);
        const period = W * p.s * rq, left = (box[0] * p.s + p.x0) * rq, right = (box[2] * p.s + p.x0) * rq;
        const k0 = Math.ceil((-3 - right) / period), k1 = Math.floor((w + 3 - left) / period);
        if (k0 > k1 || Y1 <= Y0)
            return null;
        return [Math.max(0, Math.floor(left + k0 * period) - 3), Y0, Math.min(w, Math.ceil(right + k1 * period) + 3), Y1];
    }
    const FLAG_T = 1, FLAG_COAST = 32, FLAG_PRECISE = 64;
    function reliefBounds(box, coast = false) {
        if (!box || !(coast || doc().sculptOrigin))
            return box;
        const pad = C.coastReach + 1;
        return [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
    }
    function flagsArr() { const N = doc().W * doc().H; if (!S.flags || S.flags.length !== N) {
        S.flags = new Uint8Array(N);
        S.D = new Float32Array(N);
    } return S.flags; }
    function prepTerrain() {
        const d = doc(), T = d.terrain, B = terrainBase().T, F = flagsArr(), D = S.D, box = S.dirtyBox;
        const generated = d.generatedElevation, originalFull = S.full?.full || C.oceanBase(d).full;
        const partial = box && S.terrainFlags === F && S.terrainArray === T && S.terrainBase === B && Number.isInteger(S.terrainChanged);
        let rawGenerated = !!generated && !d.preciseOutline && !d.fineOutline && (!partial || S.rawGenerated);
        let count = partial ? S.terrainChanged : 0;
        const bounds = partial && S.terrainBounds ? S.terrainBounds : [d.W, d.H, -1, -1];
        const update = i => {
            const wasChanged = partial && (F[i] & (FLAG_T | FLAG_PRECISE));
            const precise = d.preciseOutline?.[i] || 0, original = S.baseDoc?.preciseOutline?.[i] || 0;
            const flip = (T[i] > 0) !== (B[i] > 0);
            let flags = F[i] & FLAG_COAST, delta = T[i] - B[i];
            if (fineMaskChanged(d, S.baseDoc, i) || precise !== original ||
                (precise && (delta !== 0 || (d.preciseHeight?.[i] || 0) !== (S.baseDoc?.preciseHeight?.[i] || 0) ||
                    (d.preciseOrigin?.[i] || 0) !== (S.baseDoc?.preciseOrigin?.[i] || 0))))
                flags |= FLAG_PRECISE;
            if (precise && precise !== 3 && flip)
                delta = 0;
            if (delta !== 0) {
                flags |= FLAG_T;
                rawGenerated = false;
            }
            if (generated) {
                const fw = d.W * 2, f = Math.floor(i / d.W) * 2 * fw + (i % d.W) * 2;
                if (generated[f] !== originalFull[f] || generated[f + 1] !== originalFull[f + 1] ||
                    generated[f + fw] !== originalFull[f + fw] || generated[f + fw + 1] !== originalFull[f + fw + 1])
                    flags |= FLAG_T;
            }
            if (wasChanged)
                count--;
            if (flags & (FLAG_T | FLAG_PRECISE)) {
                count++;
                const x = i % d.W, y = Math.floor(i / d.W);
                bounds[0] = Math.min(bounds[0], x);
                bounds[1] = Math.min(bounds[1], y);
                bounds[2] = Math.max(bounds[2], x);
                bounds[3] = Math.max(bounds[3], y);
            }
            D[i] = delta;
            F[i] = flags;
        };
        if (partial) {
            const x0 = Math.floor(box[0]) - 2, x1 = Math.ceil(box[2]) + 2, y0 = Math.max(0, Math.floor(box[1]) - 2), y1 = Math.min(d.H - 1, Math.ceil(box[3]) + 2), width = Math.min(d.W, x1 - x0 + 1);
            for (let y = y0; y <= y1; y++)
                for (let x = 0; x < width; x++)
                    update(y * d.W + (((x0 + x) % d.W) + d.W) % d.W);
        }
        else
            for (let i = 0; i < T.length; i++)
                update(i);
        S.terrainBounds = count ? bounds : null;
        S.rawGenerated = rawGenerated;
        S.terrainFlags = F;
        S.terrainArray = T;
        S.terrainBase = B;
        S.terrainChanged = count;
        S.anyChange = count > 0;
        S.baseDirty = false;
        S.rev = (S.rev || 0) + 1;
    }
    const editingTerritory = () => ['country', 'province'].includes(S.step);
    const TERRITORY_ALPHA = 126;
    function prepLabels() {
        if (S.busy && terrainNeedsRebuild() && !GEO_STEPS.includes(S.step))
            return;
        const layer = !S.ro && C.LABELS.includes(curLayer()) ? curLayer() : null;
        const previewLayer = layer;
        if (previewLayer)
            updateHumanLand();
        const wasLive = S.liveHuman, previous = S.humanPreview;
        S.liveHuman = !!(layer && S.stroke?.kind === 'label');
        if (S.liveHuman) {
            S.labelDirty = false;
            // 空白创作的人文色块已有单独画布，涂抹不改变地形缓存。
            if (follow()) S.rev = (S.rev || 0) + 1;
            return;
        }
        const preview = previewLayer ? G.CreationHumanPreview.build(doc(), previewLayer, layer ? S.sel[layer] : null, follow() && !editingTerritory() ? S.baseDoc : null, S.humanRevision || 0, S.previewChanges, !!S.terrainPreview) : null;
        S.humanPreview = layer ? preview : null;
        const cultureId = layer === 'language' ? S.sel.culture : null;
        const h = doc().human, outline = S.cultureOutline;
        if (cultureId == null)
            S.cultureOutline = null;
        else if (outline?.id !== cultureId || outline.field !== h.layers.culture || outline.land !== h.land) {
            S.cultureOutline = { id: cultureId, field: h.layers.culture, land: h.land, path: G.CreationHumanPreview.cultureOutline(h, cultureId) };
        }
        S.cityCountryPath = preview?.paths?.find(v => v.kind === 'country')?.path;
        S.cityProvincePath = preview?.paths?.find(v => v.kind === 'province')?.path;
        S.cityFrontierPath = preview?.frontierPath;
        S.previewChanges = [];
        S.politicalPaths = S.humanPreview?.paths || null;
        S.politicalLabels = S.humanPreview?.labels || [];
        S.selPath = S.humanPreview?.selPath || null;
        S.labelDirty = false;
        if (follow() && (wasLive || previous?.sample !== S.humanPreview?.sample))
            S.rev = (S.rev || 0) + 1;
    }
    // 国省归属以半透明色覆盖真实地形。颜色和边界取自同一组细网格曲线。
    function renderHumanScreen(box) {
        const d = doc(), h = d.human, p = vp(), rq = editingTerritory() ? dpr : Math.min(dpr, 1.5), overlay = S.humanPreview;
        const w = Math.max(8, Math.round((S.vw || 800) * rq)), height = Math.max(8, Math.round((S.vh || 600) * rq));
        if (!scr) {
            scr = document.createElement('canvas');
            scrCtx = scr.getContext('2d');
        }
        if (scr.width !== w || scr.height !== height) {
            scr.width = w;
            scr.height = height;
        }
        if (!overlay)
            return;
        const territory = editingTerritory();
        const live = S.liveHuman && S.stroke, viewKey = [w, height, p.s, p.x0, p.y0, curLayer(), app.aux?.elev, app.aux?.relief, S.terrainPreview?.key].join(':');
        if (!S.humanCanvas)
            S.humanCanvas = document.createElement('canvas');
        const raw = S.humanCanvas, rawCtx = raw.getContext('2d');
        if (raw.width !== w || raw.height !== height) {
            raw.width = w;
            raw.height = height;
            S.humanImg = null;
        }
        if (!S.humanImg) {
            S.humanImg = rawCtx.createImageData(w, height);
            box = null;
        }
        if (viewKey !== S.humanScreenKey)
            box = null;
        const compose = () => {
            scrCtx.setTransform(1, 0, 0, 1, 0, 0);
            scrCtx.clearRect(0, 0, w, height);
            scrCtx.drawImage(raw, 0, 0);
            scrCtx.globalCompositeOperation = 'destination-in';
            if (!app.map.drawSurfaceMask(scrCtx, w, height))
                scrCtx.clearRect(0, 0, w, height);
            scrCtx.globalCompositeOperation = 'source-over';
        };
        if (viewKey === S.humanScreenKey && S.humanScreenRev === S.rev) {
            compose();
            return;
        }
        if (S.territoryFrame) {
            cancelAnimationFrame(S.territoryFrame);
            S.territoryFrame = 0;
            // A preview is not an exact base for a partial brush update.
            box = null;
        }
        S.humanScreenKey = viewKey;
        S.humanScreenRev = S.rev;
        const img = S.humanImg, out = img.data, full = S.terrainPreview?.elev || S.full?.display || S.full?.full, FW = h.W, FH = h.H;
        if (!overlay.hasChanges && !live) {
            out.fill(0);
            rawCtx.clearRect(0, 0, w, height);
            compose();
            return;
        }
        let X0 = 0, Y0 = 0, X1 = w, Y1 = height;
        if (box) {
            const region = screenBox(box, p, rq, w, height, d.W);
            if (!region) {
                compose();
                return;
            }
            [X0, Y0, X1, Y1] = region;
        }
        for (let y = Y0; y < Y1; y++)
            out.fill(0, (y * w + X0) * 4, (y * w + X1) * 4);
        const liveSample = live ? liveLabelSampler(h, curLayer(), live) : null;
        const elevation = (x, y) => { if (!full)
            return 0; x = ((x % FW) + FW) % FW; y = clamp(y, 0, FH - 1.001); const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, j = iy * FW, k = Math.min(FH - 1, iy + 1) * FW, nx = (ix + 1) % FW; return (full[j + ix] * (1 - tx) + full[j + nx] * tx) * (1 - ty) + (full[k + ix] * (1 - tx) + full[k + nx] * tx) * ty; };
        const sMap = 2 / (p.s * rq), cellKm = 2 * Math.PI * (d.radius || 6400) / FW, Z = 12 * Math.pow(Math.min(1, Math.max(.04, sMap)), .6) * ((app.aux && app.aux.relief) || 1);
        function sampleRow(y, out, stride, rowWidth) {
            const gy = ((y + .5) * stride / rq - p.y0) / p.s;
            if (gy < 0 || gy >= d.H)
                return;
            const kmY = sMap * cellKm * 1000, kmX = kmY * Math.max(.05, Math.cos((90 - gy / d.H * 180) * Math.PI / 180));
            for (let x = X0; x < Math.min(X1, rowWidth); x++) {
                const gx = ((((x + .5) * stride / rq - p.x0) / p.s) % d.W + d.W) % d.W;
                const liveId = live ? liveSample(gx, gy) : undefined;
                if (liveId === undefined && !overlay.changed(gx, gy))
                    continue;
                const id = liveId === undefined ? overlay.sample(gx, gy) : liveId;
                if (id === -2)
                    continue;
                const color = overlay.colors.get(id);
                if (territory && !color)
                    continue;
                const ink = color || [243, 239, 230];
                let shade = 1;
                if (!territory && full && app.aux?.elev !== false) {
                    const fx = gx * 2 - .5, fy = gy * 2 - .5, dx = (Math.max(0, elevation(fx + sMap, fy)) - Math.max(0, elevation(fx - sMap, fy))) / (2 * kmX) * Z, dy = (Math.max(0, elevation(fx, fy + sMap)) - Math.max(0, elevation(fx, fy - sMap))) / (2 * kmY) * Z;
                    shade = clamp(1 + (((dx * .5 + dy * .5 + .7071) / Math.sqrt(dx * dx + dy * dy + 1) / .7071) - 1) * .4, .55, 1.2);
                }
                const i = (y * rowWidth + x) * 4;
                out[i] = ink[0] * shade;
                out[i + 1] = ink[1] * shade;
                out[i + 2] = ink[2] * shade;
                out[i + 3] = territory ? TERRITORY_ALPHA : 255;
            }
        }
        if (!live && !box && w * height > 100000) {
            // Bound the preview cost during zoom, then replace the whole layer at once.
            const stride = Math.ceil(Math.sqrt(w * height / 24000));
            const preview = S.territoryPreview ||= document.createElement('canvas');
            const pw = Math.ceil(w / stride), ph = Math.ceil(height / stride);
            if (preview.width !== pw || preview.height !== ph) {
                preview.width = pw;
                preview.height = ph;
            }
            const small = preview.getContext('2d');
            const draft = small.createImageData(pw, ph);
            for (let y = 0; y < ph; y++) sampleRow(y, draft.data, stride, pw);
            small.putImageData(draft, 0, 0);
            rawCtx.clearRect(0, 0, w, height);
            rawCtx.drawImage(preview, 0, 0, pw * stride, ph * stride);
            compose();

            const refined = G.PlayTrace?.begin(territory ? 'studio.refineTerritory' : 'studio.refineHuman');
            const state = S, revision = S.rev;
            let row = 0;
            function refine() {
                if (!on || S !== state || S.rev !== revision || S.humanImg !== img) return;
                const deadline = performance.now() + 6;
                do {
                    sampleRow(row++, out, 1, w);
                } while (row < height && performance.now() < deadline);
                if (row < height) {
                    state.territoryFrame = requestAnimationFrame(refine);
                    return;
                }
                state.territoryFrame = 0;
                rawCtx.putImageData(img, 0, 0);
                compose();
                refined?.();
                draw();
            }
            S.territoryFrame = requestAnimationFrame(refine);
            return;
        }
        for (let y = Y0; y < Y1; y++) sampleRow(y, out, 1, w);
        rawCtx.putImageData(img, 0, 0, X0, Y0, X1 - X0, Y1 - Y0);
        compose();
    }
    const draftContours = G.Render.contourLevels();
    function rampOf() {
        const { STYLES, RAMPS, hex } = G.Render, style = STYLES[app.aux?.style] || STYLES.default;
        return { land: !style.political && style.land || RAMPS.land, sea: style.sea || RAMPS.sea,
            lake: style.lake ? hex(style.lake) : [135, 187, 215], lakeRamp: style.lakeDepth?.out,
            seaBands: style.post === 'bands', coast: style.coast ? hex(style.coast) : [61, 90, 115],
            coastAlpha: style.coastA ?? .9, contour: style.contour ? hex(style.contour) : [118, 105, 79],
            contourAlpha: style.contourA ?? 1, shade: style.shade ?? .62 };
    }
    // Physical samples are independent of camera position and zoom. Invalidate
    // only the changed part of the fine grid, including its interpolation halo.
    function invalidateSamples(values, w, h, box) {
        if (!box) {
            values.fill(NaN);
            return;
        }
        const left = Math.floor(box[0] * 2) - 4, right = Math.ceil(box[2] * 2) + 5;
        const first = ((left % w) + w) % w, count = Math.min(w, right - left);
        const n = Math.min(count, w - first), endY = Math.min(h, Math.ceil(box[3] * 2) + 5);
        for (let y = Math.max(0, Math.floor(box[1] * 2) - 4); y < endY; y++) {
            values.fill(NaN, y * w + first, y * w + first + n);
            if (count > n)
                values.fill(NaN, y * w, y * w + count - n);
        }
    }
    const mixFour = (a, b, c, d, tx, ty) => (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    function fineMaskChanged(d, baseline, i) {
        const a = d.fineOutline, b = baseline?.fineOutline;
        if (!a && !b)
            return false;
        const width = d.W * 2, start = Math.floor(i / d.W) * 2 * width + (i % d.W) * 2;
        for (let y = 0; y < 2; y++)
            for (let x = 0; x < 2; x++) {
                const k = start + y * width + x;
                if ((a?.[k] || 0) !== (b?.[k] || 0))
                    return true;
            }
        return false;
    }
    function editedElevation() {
        const raster = blankRaster(S);
        if (raster) return (x, y) => raster.elev[y * raster.W + x];
        const base = terrainBase();
        if (S.sampleBase !== base || S.sampleRev !== S.rev || S.sampleCoast !== S.coast) {
            if (S.anyChange && !S.rawGenerated) {
                const w = base.fullW, h = base.fullH;
                if (!S.heights || S.heights.length !== w * h)
                    S.heights = new Float32Array(w * h).fill(NaN);
                else
                    invalidateSamples(S.heights, w, h, S.sampleBase === base ? reliefBounds(S.dirtyBox) : null);
                const heights = S.heights, sample = C.compositeSampler(doc(), base, { delta: S.D, any: true,
                    mask: S.coast?.M || null, cs: S.coast?.cs, coastDoc: S.coast?.source || doc(), stroke: S.stroke?.lockCoast ? S.stroke : null });
                S.sample = (x, y) => { const i = y * w + x, v = heights[i]; return Number.isNaN(v) ? (heights[i] = sample(x, y)) : v; };
            }
            else {
                S.heights = null;
                S.sample = (x, y) => base.full[y * base.fullW + x];
            }
            S.sampleBase = base;
            S.sampleRev = S.rev;
            S.sampleCoast = S.coast;
        }
        return S.sample;
    }
    function terrainColumns(w, p, rq, W, FW) {
        const key = [w, p.x0, p.s, rq, W, FW].join(':');
        let cols = S.screenColumns;
        if (cols?.key === key)
            return cols;
        if (!cols || cols.coarse.length !== w) {
            cols = S.screenColumns = { coarse: new Int32Array(w), coarseWeight: new Float32Array(w),
                fine: new Int32Array(w), weight: new Float64Array(w) };
        }
        for (let px = 0; px < w; px++) {
            const gx = ((((px + .5) / rq - p.x0) / p.s) % W + W) % W;
            const sx = (gx - .5 + W) % W;
            let fx = gx * 2 - .5;
            if (fx < 0)
                fx += FW;
            cols.coarse[px] = Math.floor(sx);
            cols.coarseWeight[px] = sx - cols.coarse[px];
            cols.fine[px] = Math.floor(fx);
            cols.weight[px] = fx - cols.fine[px];
        }
        cols.key = key;
        return cols;
    }
    function drawFollowTerrain(p, cv, waterBounds) {
        const st = S, d = st.doc;
        if (!st.anyChange || !st.terrainBounds) {
            st.brushFrame = null;
            return;
        }
        const scale = p.s * dpr / 2, g = app.map.tileGeom(app.map.tileZoom()).g, W = d.W * 2, H = d.H * 2;
        const style = JSON.stringify([app.topic(), app.season, app.auxObj()]);
        let frame = st.brushFrame;
        if (!frame || frame.style !== style)
            frame = st.brushFrame = { style, rev: -1, heights: st.full.full.slice(), display: st.full.display?.slice(), tiles: new Map() };
        const projection = st.lakePreview, waterChanged = frame.projection !== projection;
        const lakeInk = !!(st.liveLakeCells || projection?.bounds || waterChanged && frame.projection?.bounds);
        // Keep lake edits on the same screen-resolution surface for the whole
        // viewport. Terrain tiles can refine independently elsewhere.
        frame.native = !lakeInk;
        frame.projection = projection;
        frame.bounds = unionBounds(frame.bounds, standaloneBounds());
        const lakeBounds = S.lakePreview?.bounds;
        if (lakeBounds)
            frame.bounds = unionBounds(frame.bounds, lakeBounds);
        const [l, t, r, b] = frame.bounds, vx = -p.x0 * dpr / scale, vy = -p.y0 * dpr / scale;
        const vr = vx + cv.width / scale, vb = vy + cv.height / scale, k0 = Math.ceil((vx - 2 * r) / W), k1 = Math.floor((vr - 2 * l) / W);
        if (k1 < k0 || b * 2 <= vy || t * 2 >= vb) {
            frame.visible = null;
            frame.tiles.clear();
            return;
        }
        const visible = [Math.max(vx, 2 * l + k0 * W), Math.max(0, vy, 2 * t), Math.min(vr, 2 * r + k1 * W), Math.min(H, vb, 2 * b)];
        const x = 256 * Math.floor(visible[0] / (256 * g)), y = 256 * Math.floor(visible[1] / (256 * g));
        const right = 256 * Math.ceil(visible[2] / (256 * g)), bottom = Math.min(Math.ceil(H / g), 256 * Math.ceil(visible[3] / (256 * g)));
        let surface = frame.surface;
        const moved = !surface || surface.scale !== scale || surface.x !== x || surface.y !== y || surface.right !== right || surface.bottom !== bottom || surface.g !== g;
        const old = frame.visible, camera = !old || old.some((v, i) => Math.abs(v - visible[i]) > 1e-6);
        frame.visible = visible;
        if (moved) {
            const canvas = document.createElement('canvas'), fast = document.createElement('canvas');
            canvas.width = right - x;
            canvas.height = bottom - y;
            fast.width = Math.ceil((right - x) * g * scale);
            fast.height = Math.ceil((bottom - y) * g * scale);
            const graphics = canvas.getContext('2d'), ink = fast.getContext('2d');
            if (surface) {
                const ox = surface.x * surface.g - x * g, oy = surface.y * surface.g - y * g;
                graphics.drawImage(surface.canvas, ox / g, oy / g, surface.canvas.width * surface.g / g, surface.canvas.height * surface.g / g);
                const source = surface.refined ? surface.canvas : surface.fast;
                ink.drawImage(source, ox * scale, oy * scale, (surface.right - surface.x) * surface.g * scale, (surface.bottom - surface.y) * surface.g * scale);
                if (surface.g !== g)
                    frame.tiles.clear();
            }
            surface = frame.surface = { canvas, graphics, fast, ink, x, y, right, bottom, g, scale, refined: false };
        }
        if (moved || camera || frame.rev !== st.rev || waterChanged) {
            const sameGrid = old && frame.previousG === g;
            const exposed = !old || !sameGrid ? [visible] : newlyVisible(old, visible);
            // Pending native work has its own queue. Physical feedback uses the fine
            // height field immediately in this animation frame, even during a long drag.
            const dirty = st.dirtyBox;
            let bounds = dirty && frame.rev !== st.rev ? reliefBounds(dirty, true) : null;
            if (exposed.length || waterChanged || !bounds && frame.rev !== st.rev)
                bounds = frame.bounds;
            if (waterChanged) {
                exposed.push(visible);
                surface.refined = false;
            }
            if (waterBounds) {
                bounds = unionBounds(bounds, waterBounds);
                exposed.push(waterBounds.map(v => 2 * v));
            }
            frame.sample = editedElevation();
            frame.rev = st.rev;
            frame.previousG = g;
            if (bounds)
                updateBrushInk(st, frame, surface, bounds, exposed);
            frame.refineAfter = frame.native ? 0 : performance.now() + (st.stroke ? 120 : 70);
        }
        if (frame.native && !st.brushRequest && frame.tiles.size) {
            const delay = frame.refineAfter - performance.now();
            if (delay <= 0)
                refineBrushTile(st, frame);
            else if (!frame.timer)
                frame.timer = setTimeout(() => { frame.timer = null; if (on && S === st && st.brushFrame === frame)
                    draw(); }, delay + 1);
        }
        if (frame.native && !frame.tiles.size && !st.brushRequest)
            surface.refined = true;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const dx = p.x0 * dpr + x * g * scale, dy = p.y0 * dpr + y * g * scale;
        if (frame.native)
            ctx.drawImage(surface.canvas, dx, dy, (right - x) * g * scale, (bottom - y) * g * scale);
        else
            ctx.drawImage(surface.fast, dx, dy);
    }
    function newlyVisible(old, next) {
        const [l, t, r, b] = next, a = Math.max(l, old[0]), c = Math.min(r, old[2]), u = Math.max(t, old[1]), v = Math.min(b, old[3]);
        if (c <= a || v <= u)
            return [next];
        return [[l, t, r, u], [l, v, r, b], [l, u, a, v], [c, u, r, v]].filter(q => q[2] > q[0] && q[3] > q[1]);
    }
    function updateBrushInk(st, frame, surface, bounds, exposed) {
        const W = st.doc.W * 2, H = st.doc.H * 2, { g, scale } = surface, visible = frame.visible;
        const left = bounds[0] * 2, right = bounds[2] * 2;
        const k0 = Math.ceil((visible[0] - 8 - right) / W), k1 = Math.floor((visible[2] + 8 - left) / W);
        const x0 = Math.max(Math.floor(visible[0]) - 8, Math.floor(left + k0 * W)), x1 = Math.min(Math.ceil(visible[2]) + 8, Math.ceil(right + k1 * W) + 1);
        const y0 = Math.max(0, Math.floor(bounds[1] * 2), Math.floor(visible[1]) - 8), y1 = Math.min(H, Math.ceil(bounds[3] * 2) + 1, Math.ceil(visible[3]) + 8);
        if (k1 < k0 || x1 <= x0 || y1 <= y0)
            return;
        const raw = frame.heights, base = st.full.full, sample = frame.sample, lakes = st.lakePreview;
        const settled = !st.stroke && st.lakePreviewRev === st.doc.terrainRev;
        const halo = (frame.native ? 4 : 14) + Math.ceil(2 * g);
        let l = x1, r = x0, t = y1, b = y0;
        for (let yy = y0; yy < y1; yy++) {
            let start = -Infinity;
            for (let xx = x0; xx <= x1; xx++) {
                let changed = false;
                if (xx < x1) {
                    const col = (xx % W + W) % W, i = yy * W + col, value = sample(col, yy);
                    const wet = lakes && !!lakes.lake[i] && (settled || stillLake(st.full, i, value));
                    const waterChange = lakes && (wet !== !!st.full.lakes[i] || wet && lakes.surface[i] !== st.full.display?.[i]);
                    changed = value !== raw[i] || exposed.length > 0 && (value !== base[i] || waterChange || st.lakePaintCells?.has(i) || st.liveLakeCells?.depth.has(i)) && exposed.some(q => xx >= q[0] - halo && xx <= q[2] + halo && yy >= q[1] - halo && yy <= q[3] + halo);
                    if (frame.display && (raw[i] !== value || waterChange)) {
                        const old = base[i], surface = st.full.display[i], wasLake = !!st.full.lakes[i];
                        frame.display[i] = wet ? lakes.surface[i] : lakes && wasLake ? value : G.TerrainImport.editedDisplay(old, value, surface, wasLake, G.TerrainImport.retainsLake(old, value, wasLake, surface));
                    }
                    raw[i] = value;
                }
                if (changed && !Number.isFinite(start))
                    start = xx;
                if (!changed && Number.isFinite(start)) {
                    l = Math.min(l, start);
                    r = Math.max(r, xx);
                    t = Math.min(t, yy);
                    b = Math.max(b, yy + 1);
                    if (frame.native) queueBrushArea(frame, surface, start - halo, yy - halo, xx + halo, yy + 1 + halo);
                    start = -Infinity;
                }
            }
        }
        if (r <= l || b <= t || frame.native)
            return;
        if (surface.refined) {
            surface.ink.clearRect(0, 0, surface.fast.width, surface.fast.height);
            surface.ink.drawImage(surface.canvas, 0, 0, surface.fast.width, surface.fast.height);
            surface.refined = false;
        }
        const ox = surface.x * g, oy = surface.y * g;
        const area = [Math.max(0, Math.floor((Math.max(l - halo, visible[0]) - ox) * scale)), Math.max(0, Math.floor((Math.max(t - halo, visible[1]) - oy) * scale)),
            Math.min(surface.fast.width, Math.ceil((Math.min(r + halo, visible[2]) - ox) * scale)), Math.min(surface.fast.height, Math.ceil((Math.min(b + halo, visible[3]) - oy) * scale))];
        paintBrushInk(st, surface, frame, area);
    }
    function paintBrushInk(st, surface, frame, area) {
        const [l, t, r, b] = area, w = r - l, h = b - t;
        if (w <= 0 || h <= 0)
            return;
        const { g, scale, ink } = surface, W = st.doc.W * 2, H = st.doc.H * 2, base = st.full.full, raw = frame.heights, display = frame.display || raw;
        const ramp = rampOf(), land = ramp.land.out, sea = ramp.sea.out, aux = app.aux, water = st.lakePreview;
        const image = ink.createImageData(w, h), out = image.data, stride = w + 2, cols = new Int32Array(stride), tx = new Float64Array(stride);
        const ox = surface.x * g, oy = surface.y * g, cellKm = 2 * Math.PI * (st.doc.radius || 6400) / W;
        const relief = 12 * Math.pow(Math.max(.04, Math.min(1, 1 / scale)), .6) * (aux.relief || 1) / (1000 * cellKm);
        const levels = app.data?.contourLevels || draftContours, drawLines = aux.coast !== false && aux.style !== 'political';
        for (let i = 0; i < stride; i++) {
            const gx = ox + (l + i - .5) / scale - .5, ix = Math.floor(gx);
            cols[i] = (ix % W + W) % W;
            tx[i] = gx - ix;
        }
        const lakeAt = aux.lakes !== false && lakeSampler(water, W, H, frame.sample);
        const precise = scale > 1, shaded = precise || lakeAt ? new Float32Array(stride * (h + 2)) : null;
        const sampled = shaded ? new Float32Array(shaded.length) : null, lakeInk = lakeAt && new Int16Array(shaded.length);
        const bankPixels = lakeAt && !precise && new Uint8Array(shaded.length), live = st.liveLakeCells;
        const heightAt = live ? (x, y) => live.level.get(y * W + x) ?? display[y * W + x] : (x, y) => display[y * W + x];
        const coverage = new Map();
        function cover(x, y) {
            if (coverage.has(y * W + x)) return coverage.get(y * W + x);
            let nearest = 5;
            for (let row = Math.max(0, y - 4); row <= Math.min(H - 1, y + 4) && nearest; row++) {
                for (let col = -4; col <= 4; col++) {
                    const k = row * W + (x + col + W) % W;
                    const distance = Math.max(Math.abs(row - y), Math.abs(col));
                    if (distance >= nearest) continue;
                    if (raw[k] !== base[k] || st.lakePaintCells?.has(k) || live?.depth.has(k) || water &&
                        (!!water.lake[k] !== !!st.full.lakes[k] || water.lake[k] && water.surface[k] !== st.full.display?.[k]))
                        nearest = distance;
                }
            }
            const amount = clamp((5 - nearest) / 2, 0, 1);
            coverage.set(y * W + x, amount);
            return amount;
        }
        if (shaded) {
            const at = precise && G.Noise.reliefHeightSampler(W, H, heightAt);
            for (let j = 0; j < h + 2; j++) {
                const y = clamp(oy + (t + j - .5) / scale - .5, 0, H - 1), iy = Math.floor(y);
                for (let i = 0; i < stride; i++) {
                    const x = cols[i], fx = tx[i], fy = y - iy, idx = j * stride + i;
                    let z;
                    if (at)
                        z = at(x, iy, fx, fy);
                    else {
                        const xn = (x + 1) % W, yn = Math.min(iy + 1, H - 1);
                        z = mixFour(heightAt(x, iy), heightAt(xn, iy), heightAt(x, yn), heightAt(xn, yn), fx, fy);
                    }
                    const normal = at ? at.normalHeight(fx, z) : z;
                    if (lakeAt)
                        lakeInk[idx] = lakeAt(x, iy, fx, fy);
                    const bank = lakeAt && lakeAt.shore < 1;
                    if (bankPixels)
                        bankPixels[idx] = +bank;
                    sampled[idx] = bank ? G.Noise.drawnBankHeight(z, lakeAt.level, lakeAt.shore) : z;
                    shaded[idx] = bank ? G.Noise.drawnBankHeight(normal, lakeAt.level, lakeAt.shore) : normal;
                }
            }
        }
        for (let j = 0; j < h; j++) {
            const gy = clamp(oy + (t + j + .5) / scale - .5, 0, H - 1), iy = Math.floor(gy), ty = gy - iy, row = iy * W, next = Math.min(iy + 1, H - 1) * W;
            const slopeX = relief / Math.max(.05, Math.cos((gy / H - .5) * Math.PI));
            let last = -1, a0 = 0, a1 = 0;
            for (let i = 0; i < w; i++) {
                const x = cols[i + 1], xn = x + 1 === W ? 0 : x + 1, fx = tx[i + 1];
                if (last !== x) {
                    last = x;
                    const yn = Math.min(H - 1, iy + 1);
                    a0 = cover(x, iy) * (1 - ty) + cover(x, yn) * ty;
                    a1 = cover(xn, iy) * (1 - ty) + cover(xn, yn) * ty;
                }
                const alpha = 255 * (a0 + (a1 - a0) * fx);
                if (alpha < 1) continue;
                const center = (j + 1) * stride + i + 1, lake = lakeInk && lakeInk[center];
                if (lake) {
                    if (lake > 0) {
                        const ink = ramp.lakeRamp || ramp.lake, k = ramp.lakeRamp ? (lake - 1) * 3 : 0, o = (j * w + i) * 4;
                        out[o] = ink[k];
                        out[o + 1] = ink[k + 1];
                        out[o + 2] = ink[k + 2];
                        out[o + 3] = alpha;
                    }
                    continue;
                }
                let e, dx, dy;
                const reconstructed = precise || bankPixels && (bankPixels[center] || bankPixels[center - 1] || bankPixels[center + 1] || bankPixels[center - stride] || bankPixels[center + stride]);
                if (reconstructed) {
                    e = sampled[center];
                    dx = (shaded[center + 1] - shaded[center - 1]) * scale * .5;
                    dy = (shaded[center + stride] - shaded[center - stride]) * scale * .5;
                }
                else {
                    const a = display[row + x], v = display[row + xn], c = display[next + x], d = display[next + xn];
                    dx = (v - a) * (1 - ty) + (d - c) * ty;
                    dy = (c - a) * (1 - fx) + (d - v) * fx;
                    e = a + (c - a) * ty + dx * fx;
                }
                let rr, gg, bb;
                if (e > 0) {
                    const k = Math.min(255, Math.floor(e / 6000 * 255)) * 3, sx = dx * slopeX, sy = dy * relief;
                    const light = clamp(1 + ((.5 * sx + .5 * sy + .7071) / (.7071 * Math.sqrt(1 + sx * sx + sy * sy)) - 1) * ramp.shade, .55, 1.2);
                    const sh = aux.elev === false ? 1 : G.Render.reliefLight(light, Math.max(land[k], land[k + 1], land[k + 2]), e);
                    rr = (aux.elev === false ? 233 : land[k]) * sh;
                    gg = (aux.elev === false ? 228 : land[k + 1]) * sh;
                    bb = (aux.elev === false ? 210 : land[k + 2]) * sh;
                    if (drawLines && e > levels[0] * .3) {
                        const slope = reconstructed ? .5 * Math.hypot(sampled[center + 1] - sampled[center - 1], sampled[center + stride] - sampled[center - stride]) : Math.hypot(dx, dy) / scale;
                        if (slope > .01) {
                            let lo = 0, hi = levels.length;
                            while (lo < hi) {
                                const mid = (lo + hi) >> 1;
                                if (levels[mid] < e)
                                    lo = mid + 1;
                                else
                                    hi = mid;
                            }
                            if (lo === levels.length || lo && e - levels[lo - 1] < levels[lo] - e)
                                lo--;
                            const major = (lo + 1) % G.Render.CONTOUR_MAJOR === 0, cov = clamp((major ? 1.2 : .92) - Math.abs(e - levels[lo]) / slope, 0, 1);
                            const f = cov * (major ? .46 : .3) * ramp.contourAlpha;
                            rr += (ramp.contour[0] - rr) * f;
                            gg += (ramp.contour[1] - gg) * f;
                            bb += (ramp.contour[2] - bb) * f;
                        }
                    }
                }
                else {
                    const k = G.Render.seaRampIndex(e, ramp.seaBands);
                    rr = aux.depth === false ? 185 : sea[k];
                    gg = aux.depth === false ? 220 : sea[k + 1];
                    bb = aux.depth === false ? 236 : sea[k + 2];
                }
                const index = (j * w + i) * 4;
                out[index] = rr;
                out[index + 1] = gg;
                out[index + 2] = bb;
                out[index + 3] = alpha;
            }
        }
        ink.putImageData(image, l, t);
    }
    function queueBrushArea(frame, surface, l, t, r, b) {
        const g = surface.g, v = frame.visible;
        const x0 = Math.floor(Math.max(v[0], l) / g), y0 = Math.floor(Math.max(v[1], t) / g);
        const x1 = Math.ceil(Math.min(v[2], r) / g), y1 = Math.ceil(Math.min(v[3], b) / g);
        if (x1 <= x0 || y1 <= y0)
            return;
        const tile = 192;
        for (let yy = Math.floor(y0 / tile); yy < Math.ceil(y1 / tile); yy++)
            for (let xx = Math.floor(x0 / tile); xx < Math.ceil(x1 / tile); xx++) {
                const key = xx + '/' + yy, a = Math.max(x0, xx * tile), b = Math.max(y0, yy * tile), c = Math.min(x1, (xx + 1) * tile), d = Math.min(y1, (yy + 1) * tile);
                const old = frame.tiles.get(key);
                if (old) {
                    old[0] = Math.min(old[0], a);
                    old[1] = Math.min(old[1], b);
                    old[2] = Math.max(old[2], c);
                    old[3] = Math.max(old[3], d);
                }
                else
                    frame.tiles.set(key, [a, b, c, d]);
            }
    }
    function refineBrushTile(st, frame) {
        if (!frame.visible || st.compare || st.ro || st.liveLakeCells || !GEO_STEPS.includes(st.step))
            return;
        const surface = frame.surface, { g } = surface, W = st.doc.W * 2, H = st.doc.H * 2, v = frame.visible;
        let bounds;
        while (frame.tiles.size) {
            const [key, box] = frame.tiles.entries().next().value;
            frame.tiles.delete(key);
            const l = Math.max(Math.floor(v[0] / g), box[0]), t = Math.max(Math.floor(v[1] / g), box[1]), r = Math.min(Math.ceil(v[2] / g), box[2]), b = Math.min(Math.ceil(v[3] / g), box[3]);
            if (r > l && b > t) {
                bounds = [l, t, r, b];
                break;
            }
        }
        if (!bounds)
            return;
        const [l, t, r, b] = bounds, w = r - l, h = b - t;
        const lat = Math.max(Math.abs(t * g / H - .5), Math.abs(b * g / H - .5)) * Math.PI;
        const halo = Math.ceil(C.coastReach / Math.max(.15, Math.cos(lat)) + 2 * g);
        const x = Math.floor(l * g) - halo, y = Math.max(0, Math.floor(t * g) - halo);
        const fw = Math.ceil(r * g) + halo - x, fh = Math.min(H, Math.ceil(b * g) + halo) - y, values = new Float32Array(fw * fh);
        const projection = st.lakePreview;
        const check = projection && waterShapeMayChange(st), base = check && terrainBase();
        let useProjection = !!projection;
        for (let j = 0; j < fh; j++)
            for (let i = 0; i < fw; i++) {
                const gx = ((x + i) % W + W) % W, gy = y + j, k = gy * W + gx, z = frame.sample(gx, gy);
                values[j * fw + i] = z;
                if (check && projection.lake[k] && !stillLake(base, k, z))
                    useProjection = false;
            }
        const req = { w, h, x0: l * g, y0: t * g, s: g, pad: 1, topic: app.topic(), season: app.season, aux: app.auxObj() };
        const job = app.call('creationRenderBrush', { req, lakeKey: useProjection ? projection.key : null, patch: { x, y, w: fw, h: fh, values } });
        st.brushRequest = job;
        job.then(result => {
            if (!on || S !== st || st.brushFrame !== frame || frame.surface.g !== g || !result.data)
                return;
            const target = frame.surface;
            if (result.data.empty)
                target.graphics.clearRect(l - target.x, t - target.y, w, h);
            else
                target.graphics.putImageData(new ImageData(result.data, w, h), l - target.x, t - target.y);
        }, error => {
            if (!on || S !== st || st.brushFrame !== frame || !frame.visible || frame.surface.g !== g)
                return;
            console.warn('地形笔画预览失败', error);
            queueBrushArea(frame, surface, l * g, t * g, r * g, b * g);
            frame.refineAfter = performance.now() + 500;
        }).finally(() => {
            if (st.brushRequest === job)
                st.brushRequest = null;
            if (on && S === st) {
                draw();
            }
        });
    }
    function renderScreen(box, pixels) {
        if (S.follow && S.humanPreview) {
            renderHumanScreen(box);
            return;
        }
        const d = doc(), W = d.W, H = d.H, F = S.flags || flagsArr(), p = vp(), rq = dpr;
        const w = Math.max(8, Math.round((S.vw || 800) * rq)), h = Math.max(8, Math.round((S.vh || 600) * rq));
        if (!scr) {
            scr = document.createElement('canvas');
            scrCtx = scr.getContext('2d');
        }
        const g = scrCtx;
        if (scr.width !== w || scr.height !== h) {
            scr.width = w;
            scr.height = h;
            S.scrImg = null;
            box = null;
        }
        if (!S.scrImg || S.scrImg.width !== w || S.scrImg.height !== h) {
            S.scrImg = g.createImageData(w, h);
            S.eb = new Float32Array(w * h);
            S.waterIndex = new Uint8Array(w * h);
            box = null;
        }
        const img = S.scrImg, out = img.data, eb = S.eb;
        if (!pixels && !box && S.terrainBounds) {
            g.clearRect(0, 0, w, h);
            box = standaloneBounds();
        }
        if (box) {
            box = screenBox(box, p, rq, w, h, W);
            if (!box)
                return;
        }
        if (pixels)
            box = pixels;
        const X0 = box ? box[0] : 0, Y0 = box ? box[1] : 0, X1 = box ? box[2] : w, Y1 = box ? box[3] : h;
        if (box)
            for (let y = Y0; y < Y1; y++)
                out.fill(0, (y * w + X0) * 4, (y * w + X1) * 4);
        else
            out.fill(0);
        const full = terrainBase(), FW = full.fullW;
        const aux = app.aux || {}, R = rampOf();
        const fine = blankRaster(S), quick = !S.follow && !fine && !S.rawGenerated;
        const raw = quick ? (x, y) => {
            const i = (y >> 1) * W + (x >> 1), z = d.terrain[i];
            return d.fineOutline?.[y * FW + x] ? C.fineValue(d, x, y, z) : z;
        } : editedElevation();
        const flatDraft = quick && !d.generatedElevation && !d.fineOutline;
        const projection = flatDraft ? null : S.lakePreview, live = S.liveLakeCells;
        if (S.displayRaw !== raw || S.displayProjection !== projection || S.displayWater !== live) {
            S.displayRaw = raw;
            S.displayProjection = projection;
            S.displayWater = live;
            S.displayAt = projection || live ? (x, y) => {
                const i = y * FW + x, z = raw(x, y);
                if (live?.depth.has(i))
                    return live.level.get(i) ?? z;
                return projection?.lake[i] && stillLake(full, i, z) ? projection.surface[i] : z;
            } : raw;
        }
        const current = S.displayAt;
        const cols = terrainColumns(w, p, rq, W, FW);
        if (S.depthInput !== current) {
            S.depthInput = current;
            S.depthAt = G.Render.seaDepthSampler(current, FW, full.fullH);
        }
        const depthAt = S.depthAt, waterIndex = S.waterIndex, colorWater = aux.depth !== false && R.sea;
        const backgroundElevation = C.oceanBase(d).full[0];
        const oceanIndex = G.Render.seaRampIndex(backgroundElevation, R.seaBands) / 3;
        const sMap = 2 / (p.s * rq);
        const reliefAt = !quick && sMap < 1 ? G.Noise.reliefHeightSampler(FW, full.fullH, current) : null;
        if (reliefAt && S.lightHeights?.length !== eb.length)
            S.lightHeights = new Float32Array(eb.length);
        const lightHeights = reliefAt ? S.lightHeights : eb;
        const lakeAt = aux.lakes !== false && lakeSampler(projection, FW, full.fullH, raw);
        if (lakeAt && S.lakePixels?.length !== eb.length)
            S.lakePixels = new Uint16Array(eb.length);
        const lakePixels = lakeAt && S.lakePixels;
        const lakeInk = R.lake, lakeRamp = R.lakeRamp;
        // 1) 逐像素：改动量、地表高程、图层归属
        for (let py = Y0; py < Y1; py++) {
            const gy = ((py + 0.5) / rq - p.y0) / p.s, rowO = py * w;
            if (gy < 0 || gy >= H) {
                eb.fill(NaN, rowO + X0, rowO + X1);
                if (reliefAt)
                    lightHeights.fill(NaN, rowO + X0, rowO + X1);
                continue;
            }
            const sy = clamp(gy - .5, 0, H - 1), y0 = Math.floor(sy), r0 = y0 * W, r1 = Math.min(H - 1, y0 + 1) * W;
            const fy = gy * 2, fsy = clamp(fy - .5, 0, full.fullH - 1), fy0 = Math.floor(fsy), fty = fsy - fy0;
            const fy1 = Math.min(full.fullH - 1, fy0 + 1);
            for (let px = X0; px < X1; px++) {
                const o = rowO + px, x0 = cols.coarse[px], x1 = x0 + 1 === W ? 0 : x0 + 1;
                const i00 = r0 + x0, i01 = r0 + x1, i10 = r1 + x0, i11 = r1 + x1;
                if (flatDraft) {
                    // 深海与浅陆直接混合会吃掉细长的沿岸笔迹，预览沿用最近格的海陆符号。
                    const T = d.terrain, tx = cols.coarseWeight[px], ty = sy - y0;
                    const level = T[(ty < .5 ? r0 : r1) + (tx < .5 ? x0 : x1)];
                    const z = mixFour(T[i00], T[i01], T[i10], T[i11], tx, ty);
                    const e = eb[o] = (level > 0) === (z > 0) ? z : level;
                    if (e <= 0 && colorWater) waterIndex[o] = G.Render.seaRampIndex(e, R.seaBands) / 3;
                    continue;
                }
                const flags = F[i00] | F[i01] | F[i10] | F[i11];
                const modified = flags & (FLAG_T | FLAG_PRECISE | FLAG_COAST);
                const fx0 = cols.fine[px], fx1 = fx0 + 1 === FW ? 0 : fx0 + 1, ftx = cols.weight[px];
                const lake = lakeAt && lakeAt(fx0, fy0, ftx, fty);
                if (lakePixels)
                    lakePixels[o] = lake;
                // Closing a coastline turns untouched ocean bed into a lake. Its water
                // surface and shore must be sampled even where the bed has no edit flags.
                if (!fine && !modified && !d.sculptOrigin && !lake && !(lakeAt && lakeAt.shore < 1)) {
                    lightHeights[o] = eb[o] = backgroundElevation;
                    waterIndex[o] = oceanIndex;
                    continue;
                }
                const z = reliefAt ? reliefAt(fx0, fy0, ftx, fty) :
                    mixFour(current(fx0, fy0), current(fx1, fy0), current(fx0, fy1), current(fx1, fy1), ftx, fty);
                const bank = lakeAt && lakeAt.shore < 1;
                const e = eb[o] = bank ? G.Noise.drawnBankHeight(z, lakeAt.level, lakeAt.shore) : z;
                if (reliefAt) {
                    const normal = reliefAt.normalHeight(ftx, z);
                    lightHeights[o] = bank ? G.Noise.drawnBankHeight(normal, lakeAt.level, lakeAt.shore) : normal;
                }
                if (e <= 0 && colorWater) {
                    let depth = e;
                    if (!quick && !R.seaBands && e > -2500) {
                        const soft = mixFour(depthAt(fx0, fy0), depthAt(fx1, fy0), depthAt(fx0, fy1), depthAt(fx1, fy1), ftx, fty);
                        depth += (soft - depth) * Math.min(1, (e + 2500) / 900);
                    }
                    waterIndex[o] = G.Render.seaRampIndex(depth, R.seaBands) / 3;
                }
            }
        }
        // 2) 用连续地表的梯度计算岸线覆盖率与等高线，避免一格宽的硬边。
        const LANDR = R.land, SEAR = R.sea, SHK = R.shade, lx = -0.5, ly = -0.5, lz = 0.7071, Z = 12 * Math.pow(Math.min(1, Math.max(0.04, sMap)), 0.6) * (aux.relief || 1), cellKm = 2 * Math.PI * (d.radius || 6400) / FW;
        const flatLand = [233, 228, 210], flatSea = [185, 220, 236], CO = R.coast, CC = R.contour;
        const levels = draftContours;
        const detailLand = LANDR && aux.elev !== false, detailSea = SEAR && aux.depth !== false;
        const shoreLand = detailLand ? LANDR.out : flatLand, shoreSea = detailSea ? SEAR.out.subarray(765, 768) : flatSea;
        const drawCoast = aux.coast !== false, contour = !flatDraft && drawCoast && aux.style !== 'political' && levels?.length;
        const overview = FW / (sMap * 1400) < 2.5;
        for (let py = Y0; py < Y1; py++) {
            const gy = ((py + 0.5) / rq - p.y0) / p.s;
            if (gy < 0 || gy >= H)
                continue;
            const cl = Math.max(0.05, Math.cos((90 - gy / H * 180) * Math.PI / 180)), pxKmX = sMap * cellKm * cl, pxKmY = sMap * cellKm;
            for (let px = X0; px < X1; px++) {
                const o = py * w + px, e = eb[o];
                if (Number.isNaN(e))
                    continue;
                const oo = o * 4, land = e > 0;
                if (lakePixels?.[o]) {
                    const ink = lakeRamp || lakeInk, k = lakeRamp ? (lakePixels[o] - 1) * 3 : 0;
                    out[oo] = ink[k];
                    out[oo + 1] = ink[k + 1];
                    out[oo + 2] = ink[k + 2];
                    out[oo + 3] = 255;
                    continue;
                }
                const xl = px > 0 && Number.isFinite(eb[o - 1]) ? eb[o - 1] : e;
                const xr = px < w - 1 && Number.isFinite(eb[o + 1]) ? eb[o + 1] : e;
                const yu = py > 0 && Number.isFinite(eb[o - w]) ? eb[o - w] : e;
                const yd = py < h - 1 && Number.isFinite(eb[o + w]) ? eb[o + w] : e;
                let r, g, b;
                if (land && detailLand) {
                    const k = Math.max(0, Math.min(255, (e / 6000 * 255) | 0)) * 3;
                    const left = px > 0 ? lightHeights[o - 1] : e, right = px < w - 1 ? lightHeights[o + 1] : e;
                    const top = py > 0 && Number.isFinite(lightHeights[o - w]) ? lightHeights[o - w] : e, bottom = py < h - 1 && Number.isFinite(lightHeights[o + w]) ? lightHeights[o + w] : e;
                    const dzx = (Math.max(0, right) - Math.max(0, left)) / (2 * pxKmX * 1000) * Z, dzy = (Math.max(0, bottom) - Math.max(0, top)) / (2 * pxKmY * 1000) * Z;
                    const light = ((-dzx) * lx + (-dzy) * ly + lz) / Math.sqrt(dzx * dzx + dzy * dzy + 1) / lz;
                    const shade = G.Render.reliefLight(Math.min(1.2, Math.max(0.55, 1 + (light - 1) * SHK)), Math.max(LANDR.out[k], LANDR.out[k + 1], LANDR.out[k + 2]), e);
                    r = LANDR.out[k] * shade;
                    g = LANDR.out[k + 1] * shade;
                    b = LANDR.out[k + 2] * shade;
                }
                else if (!land && detailSea) {
                    const k = waterIndex[o] * 3;
                    r = SEAR.out[k];
                    g = SEAR.out[k + 1];
                    b = SEAR.out[k + 2];
                }
                else {
                    const flat = land ? flatLand : flatSea;
                    r = flat[0];
                    g = flat[1];
                    b = flat[2];
                }
                const crossesShore = (xl > 0) !== land || (xr > 0) !== land || (yu > 0) !== land || (yd > 0) !== land;
                if (crossesShore || (contour && e > levels[0] * 0.3)) {
                    const slope = Math.hypot(xr - xl, yd - yu) * 0.5;
                    if (crossesShore && slope > 1e-6) {
                        const distance = Math.abs(e) / slope, edge = Math.max(0, 0.5 - distance);
                        if (edge > 0) {
                            const other = land ? shoreSea : shoreLand;
                            r += (other[0] - r) * edge;
                            g += (other[1] - g) * edge;
                            b += (other[2] - b) * edge;
                        }
                        if (drawCoast && distance < 1.1) {
                            const alpha = R.coastAlpha * (1.1 - distance) / 1.1;
                            r += (CO[0] - r) * alpha;
                            g += (CO[1] - g) * alpha;
                            b += (CO[2] - b) * alpha;
                        }
                    }
                    if (contour && e > levels[0] * 0.3 && slope > 1e-4) {
                        let k = 0;
                        while (k < levels.length && levels[k] <= e)
                            k++;
                        if (k > 0 && (k === levels.length || e - levels[k - 1] < levels[k] - e))
                            k--;
                        const distance = Math.abs(e - levels[k]) / slope, major = (k + 1) % G.Render.CONTOUR_MAJOR === 0;
                        const coverage = Math.min(1, (major ? 1.2 : 0.92) - distance);
                        if (coverage > 0) {
                            const alpha = coverage * R.contourAlpha * (overview ? (major ? 0.32 : 0.2) : (major ? 0.46 : 0.3));
                            r += (CC[0] - r) * alpha;
                            g += (CC[1] - g) * alpha;
                            b += (CC[2] - b) * alpha;
                        }
                    }
                }
                out[oo] = r;
                out[oo + 1] = g;
                out[oo + 2] = b;
                out[oo + 3] = 255;
            }
        }
        if (box)
            g.putImageData(img, 0, 0, X0, Y0, X1 - X0, Y1 - Y0);
        else
            g.putImageData(img, 0, 0);
    }
    // 预览算出的湖泊（水量平衡成湖、尾闾湖）：河流的终点要看得见，不然河像是断在平地上
    let lakeCv = null;
    function paintNatLakes() {
        const n = S.nat, { W, H } = n;
        const projection = S.lakePreview, drawn = doc().generatedLakes;
        if (S.lakePainted === n && S.lakePaintedProjection === projection && lakeCv)
            return lakeCv;
        if (!lakeCv)
            lakeCv = document.createElement('canvas');
        if (lakeCv.width !== W || lakeCv.height !== H) {
            lakeCv.width = W;
            lakeCv.height = H;
        }
        const g = lakeCv.getContext('2d'), img = g.createImageData(W, H), px = img.data;
        for (let i = 0; i < W * H; i++)
            if (n.lake[i] && !projection?.lake[i] && !drawn?.[i] && n.biome[i] !== 255) {
                const o = i * 4;
                px[o] = 118;
                px[o + 1] = 172;
                px[o + 2] = 204;
                px[o + 3] = 235;
            }
        g.putImageData(img, 0, 0);
        S.lakePainted = n;
        S.lakePaintedProjection = projection;
        return lakeCv;
    }
    // 当前缩放对应的河流级别（与世界地图相同：全图 0 级干流 → 区域 1 → 地方 2 → 细部 3）
    function riverLevel() {
        let zr;
        if (follow() && app.map.zoomRel)
            zr = app.map.zoomRel();
        else {
            const d = doc(), fit = Math.min((S.vw || 800) / d.W, (S.vh || 600) / d.H) * 0.96;
            zr = S.view.scale / fit;
        }
        return zr < 2.5 ? 0 : zr < 7 ? 1 : zr < 18 ? 2 : 3;
    }
    function drawCity(c, px, selected, showName, isSeat = false) {
        const r = (selected ? 5 : c.capital ? 4 : c.size === 'metropolis' ? 3.4 : c.size === 'city' ? 2.8 : editingCities() ? 2.4 : 1.9) * px;
        ctx.fillStyle = selected ? '#d0342c' : c.capital ? '#7a1f12' : '#2c241a';
        ctx.strokeStyle = '#fbf6ea';
        ctx.lineWidth = 1.4 * px;
        ctx.beginPath();
        if (c.capital)
            ctx.rect(c.x - r, c.y - r, 2 * r, 2 * r);
        else
            ctx.arc(c.x, c.y, r, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        if (showName) {
            const label = isSeat ? c.name + ' · 治所' : c.name;
            ctx.lineWidth = 3 * px;
            ctx.strokeStyle = 'rgba(251,246,234,.9)';
            ctx.strokeText(label, c.x + r + 2 * px, c.y);
            ctx.fillStyle = selected ? '#b0231c' : '#2c241a';
            ctx.fillText(label, c.x + r + 2 * px, c.y);
        }
    }
    function editingCities() {
        return S.step === 'province' && ['citySelect', 'placeCity', 'placeSeat'].includes(S.tool);
    }
    // ---------- 手绘河流：面板、笔迹、绘制 ----------
    // 1.6.4 曲线河：像画路线一样按节点画（或徒手画后自动抽成节点），河道是穿过节点的平滑曲线；节点之间为一段，每段可单独定宽度
    function riverSection(d) {
        const list = d.rivers || [], drawn = list.filter(r => r.k === 'draw').length, cuts = list.length - drawn;
        const cutting = S.tool === 'riverCut';
        let h = sec('手绘河流', `<p class="st-p">点源头和下游位置就能画河。节点之间自动形成河曲，平原弯得更开，狭谷收窄。加节点可指定必经位置，也可按住拖动徒手画。靠近海岸、湖岸或已有河道时，末节点会吸附到河口或汇流处并收笔。也可双击、按回车或点“完成”。从现有河道起笔可改道，“截断河流”可让水在截断处渗入地下。</p>
        ${cutting ? `<div class="st-seg" role="group" aria-label="截断宽度">${CUT_SIZE.map(([v, t]) => `<button class="${String(S.riverSize) === v ? 'on' : ''}" data-river-size="${v}">${t}</button>`).join('')}</div>` : S.tool === 'riverDraw' ? riverWidthField('source', S.riverWidth, false) : ''}
        <p class="st-note">${cutting ? '截断宽度：笔迹两侧各 1–3 格。' : '起点河宽用米填写。下游各段默认随流量变化，画好后可逐段改宽。'}河道两旁会淤出冲积土，农业潜力随之变化。</p>
        <p class="st-p">已画 ${drawn} 条河道 · ${cuts} 处截断${list.length ? ` <button class="st-link" data-act="riverClear">全部清除</button>` : ''}</p>`, list.length ? chip('manual') : chip('empty'));
        const dr = S.tool === 'riverDraw' && S.riverDraft;
        if (dr) {
            const n = dr.knots.length / 2;
            h += sec('正在画河流', `<p class="st-p">已点 ${n} 个节点。继续点下一个转折点，靠近海岸、湖岸或已有河道时自动汇入。</p>
        <div class="st-row"><button class="btn primary" data-act="riverFinish" ${n < 2 ? 'disabled' : ''}>完成</button><button class="btn ghost" data-act="riverUndoPt">撤回一点</button><button class="btn ghost" data-act="riverCancel">取消</button></div>`);
        }
        const sel = S.tool === 'riverEdit' && selRiver();
        if (sel) {
            const { v, seg, node } = sel, N = v.w.length, n = v.knots.length / 2;
            const segLabel = i => v.w[i] ? v.w[i] + ' 米' : '随流量自动';
            const chips = N <= 30 ? `<p class="st-p st-segs">${v.w.map((x, i) => `<button class="st-link${i === seg ? ' on' : ''}" data-river-seg="${i}"${i === seg ? ' style="font-weight:700"' : ''}>${i + 1}·${x ? x + ' m' : '自动'}</button>`).join(' ')}</p>` : '';
            h += sec('选中的河流', `<div class="st-subhead">第 ${seg + 1} 段 / 共 ${N} 段 · <span data-river-segment-width>${esc(segLabel(seg))}</span></div>
        ${riverWidthField('segment', v.w[seg], seg > 0 || !!sel.r.channel, seg)}
        <div class="st-row"><button class="btn ghost" data-act="riverSegPrev" ${seg ? '' : 'disabled'}>‹ 上游一段</button><button class="btn ghost" data-act="riverSegNext" ${seg < N - 1 ? '' : 'disabled'}>下游一段 ›</button></div>
        ${chips}
        ${(() => { const P = riverPaths(v); return P.wet != null && v.j[seg] >= P.wet ? '<p class="st-note"><b>这一段在河流入海（入湖）之后，不成河道。</b>可以删掉后面的节点，或把它们拖回陆地。</p>' : ''; })()}
        <p class="st-note">输入米数时地图实时预览。按回车或点到别处保存这一段的宽度。</p>
        <div class="st-subhead">节点（${n}）</div>
        <p class="st-note">拖动节点调弯；在线上按住拖动即加一个节点。${v.legacy ? '这条河是徒手画的旧笔迹，拖动节点后会变成平滑曲线。' : ''}</p>
        <div class="st-row"><button class="btn ghost" data-act="riverAddNode">本段中点加节点</button><button class="btn ghost" data-act="riverDelNode" ${node != null && n > 2 ? '' : 'disabled'}>删除节点</button></div>
        <div class="st-row"><button class="btn ghost" data-act="riverNaturalize">按地形重塑河曲</button><button class="btn ghost" data-act="riverDelete">删除这条河</button></div>`);
        }
        else if (S.tool === 'riverEdit')
            h += sec('编辑河流', '<p class="st-p">点选地图上可见的天然河段或手绘河道，再拖节点调弯，或选择某一段设宽度。天然河段在第一次修改后加入草稿。</p>');
        return h;
    }
    // 画笔窗里的快捷按钮（右侧面板收起时用）
    function riverActionsHtml() {
        if (S.panelOpen)
            return '';
        if (S.tool === 'riverDraw' && S.riverDraft)
            return `<div data-road-actions><button class="btn primary" data-act="riverFinish" ${S.riverDraft.knots.length < 4 ? 'disabled' : ''}>完成</button><button class="btn ghost" data-act="riverUndoPt">撤回</button><button class="btn ghost" data-act="riverCancel">取消</button></div>`;
        if (S.tool === 'riverDraw') return `<div data-road-actions>${riverWidthField('source', S.riverWidth, false)}</div>`;
        const sel = S.tool === 'riverEdit' && selRiver();
        if (!sel)
            return '';
        return `<div data-road-actions>${riverWidthField('segment', sel.v.w[sel.seg], sel.seg > 0 || !!sel.r.channel, sel.seg)}<button class="btn ghost" data-act="riverDelNode" ${sel.node != null && sel.v.knots.length > 4 ? '' : 'disabled'}>删节点</button></div>`;
    }
    function riverHint() {
        if (S.tool === 'riverDraw')
            hint(S.riverDraft ? `已点 ${S.riverDraft.knots.length / 2} 个节点：继续点转折点，接近海岸、湖岸或已有河道即吸附完成，也可双击或回车；Esc 取消` : '点源头和下游位置画出自然河曲；可加必经节点，也可按住拖动徒手画');
        else if (S.tool === 'riverEdit')
            { const sel = selRiver(), outlet = sel?.r.outlet;
              const name = outlet?.kind === 'sea' ? '海岸' : outlet?.kind === 'lake' ? '湖岸' : outlet?.river ? '手绘主河' : '生成河道';
              hint(sel ? (outlet ? '河口已接入' + name + '。' : '') + '拖动末节点可改接下游，拖其他节点可调弯。' : '点选一段天然河或手绘河，编辑节点或逐段设宽度'); }
    }
    // 屏幕上 9 像素以内的手绘河流（笔迹按全图比例存，东西向环绕）
    function riverAt(d, x, y, kind) {
        const p = vp(), tol = Math.max(0.6, 9 / p.s), W = d.W, H = d.H;
        let best = null, bd = tol;
        for (const r of d.rivers || []) {
            if (kind && r.k !== kind)
                continue;
            for (let k = 0; k + 3 < r.p.length; k += 2) {
                const ax = r.p[k] * W, ay = r.p[k + 1] * H;
                let bx = r.p[k + 2] * W - ax;
                if (bx > W / 2)
                    bx -= W;
                else if (bx < -W / 2)
                    bx += W;
                const by = r.p[k + 3] * H - ay;
                let px = x - ax;
                px -= Math.round(px / W) * W;
                const py = y - ay, L = bx * bx + by * by, t = L ? clamp((px * bx + py * by) / L, 0, 1) : 0;
                const dd = Math.hypot(px - bx * t, py - by * t);
                if (dd < bd) {
                    bd = dd;
                    best = r;
                }
            }
        }
        return best;
    }
    function setRivers(d, next, message) {
        const before = C.snapshotState(d, ['rivers']);
        const connected = reattachTributaries(G.Hydro.uniqueRiverEdits(next));
        if (!connected) { hint('这次移动会使已连接的支流绕回上游，请缩小移动距离'); return false; }
        d.rivers = connected;
        push({ type: 'state', before, after: C.snapshotState(d, ['rivers']) });
        changed('objects');
        if (message)
            hint(message);
        return true;
    }
    // 折线抽稀（点序号，含首尾）
    function simplifyIdx(pts, tol) {
        const n = pts.length / 2, keep = new Uint8Array(n);
        keep[0] = keep[n - 1] = 1;
        const stack = [[0, n - 1]];
        while (stack.length) {
            const [a, b] = stack.pop();
            let far = -1, fd = tol;
            const ax = pts[a * 2], ay = pts[a * 2 + 1], dx = pts[b * 2] - ax, dy = pts[b * 2 + 1] - ay, L = Math.hypot(dx, dy);
            for (let k = a + 1; k < b; k++) {
                const dd = L ? Math.abs((pts[k * 2] - ax) * dy - (pts[k * 2 + 1] - ay) * dx) / L : Math.hypot(pts[k * 2] - ax, pts[k * 2 + 1] - ay);
                if (dd > fd) {
                    fd = dd;
                    far = k;
                }
            }
            if (far >= 0) {
                keep[far] = 1;
                stack.push([a, far], [far, b]);
            }
        }
        const out = [];
        for (let k = 0; k < n; k++)
            if (keep[k])
                out.push(k);
        return out;
    }
    // 河的节点视图：坐标展开成连续的格坐标（跨日界线不折返）；旧版徒手河从笔迹抽出节点，改动节点后才换成曲线
    const riverViews = new WeakMap();
    function riverView(r) {
        const d = doc(), W = d.W, H = d.H;
        let v = riverViews.get(r);
        if (v && v.W === W && v.H === H)
            return v;
        const pts = new Array(r.p.length);
        for (let k = 0, px = null; k < r.p.length; k += 2) {
            let x = r.p[k] * W;
            if (px != null)
                x += Math.round((px - x) / W) * W;
            pts[k] = x;
            pts[k + 1] = r.p[k + 1] * H;
            px = x;
        }
        const legacy = !(Array.isArray(r.j) && Array.isArray(r.w) && r.w.length === r.j.length - 1);
        const j = legacy ? simplifyIdx(pts, 0.5) : r.j.slice();
        const w = legacy ? j.slice(1).map((_, k) => k ? 0 : r.s) : r.w.slice();
        const knots = [];
        for (const i of j)
            knots.push(pts[i * 2], pts[i * 2 + 1]);
        v = { r, W, H, pts, j, w, knots, legacy, paths: null };
        riverViews.set(r, v);
        return v;
    }
  // 节点限定河道走向，距离按河长计算。弯幅在节点和陡岸收窄。
  function naturalRiverTrace(knots, d, ground) {
    const spans = [], count = knots.length / 2;
    let total = 0;
    for (let i = 0; i < count - 1; i++) {
      const line = C.roadCurve(knots, d.H, i, i + 1);
      const distances = [0];
      for (let j = 2; j < line.length; j += 2) {
        distances.push(distances.at(-1) + Math.hypot(line[j] - line[j - 2], line[j + 1] - line[j - 1]));
      }
      const length = distances.at(-1);
      total += length;
      spans.push({ line, distances, length });
    }
    const points = knots.slice(0, 2), guide = points.slice(), indices = [0];
    // 从每段分配额外样点，始终为全部节点留位，最多保存 2,000 个点。
    const spacing = Math.max(0.42, total / (2000 - count));
    for (const { line, distances, length } of spans) {
      const steps = 1 + Math.floor(length / spacing);
      const cx = line.at(-2) - line[0], cy = line.at(-1) - line[1], chord2 = cx * cx + cy * cy;
      const phase = G.Hydro.bendPhase(d.seed, ((line[0] % d.W) + d.W) % d.W, line[1]);
      const scale = Math.max(0.85, Math.min(2.4, length / 18));
      let j = 0, previousHeight = ground(line[0], line[1]);
      const interval = length / steps;
      for (let k = 1; k < steps; k++) {
        const distance = length * k / steps;
        while (j < distances.length - 2 && distances[j + 1] <= distance) j++;
        const span = distances[j + 1] - distances[j];
        if (span < 1e-8) continue;
        const dx = line[j * 2 + 2] - line[j * 2], dy = line[j * 2 + 3] - line[j * 2 + 1];
        const t = (distance - distances[j]) / span;
        const x = line[j * 2] + t * dx, y = line[j * 2 + 1] + t * dy;
        const envelope = Math.min(1, distance / (2.4 * scale), (length - distance) / (2.4 * scale));
        let offset = G.Hydro.riverBend(distance / scale, phase) * scale * envelope * envelope;
        const nx = -dy / span, ny = dx / span, height = ground(x, y);
        if (height > 0) {
          const bank = ground(x + nx * offset, y + ny * offset);
          const grade = Math.abs(height - previousHeight) / Math.max(0.1, interval);
          if (bank <= 0) offset = 0;
          else offset /= 1 + Math.max(Math.abs(bank - height) / 24, grade / 45);
        } else {
          offset = 0;
        }
        previousHeight = height;
        const along = chord2 ? clamp(((x - line[0]) * cx + (y - line[1]) * cy) / chord2, 0, 1) : 0;
        guide.push(line[0] + cx * along, line[1] + cy * along);
        points.push(x + nx * offset, clamp(y + ny * offset, 0, d.H - 0.001));
      }
      points.push(line.at(-2), line.at(-1));
      guide.push(line.at(-2), line.at(-1));
      indices.push(points.length / 2 - 1);
    }
    G.Hydro.constrainRiverBends(points, guide, [0, points.length / 2], 2, d.W);
    return { points, indices };
  }

  function validRiverKnots(knots) {
    if (G.Hydro.simpleRiverGuide(knots, doc().W)) return true;
    hint('这条河会绕回上游。请移开交叉节点，或撤回最后一点再画。');
    return false;
  }

  function riverFromKnots(id, knots, w, outlet = undefined) {
    const before = doc().rivers?.find(r => r.id === id) || (S.generatedSelection?.id === id && S.generatedSelection);
    if (outlet === undefined) outlet = before?.outlet;
    const channel = before?.channel && { ...before.channel, reshaped: true };
    const d = doc(), { points, indices } = naturalRiverTrace(knots, d, riverGround());
    const p = points.map((v, i) => {
      const unit = i % 2 ? v / d.H : ((v % d.W) + d.W) % d.W / d.W;
      return Math.min(0.999999, Math.max(0, Math.round(unit * 1e6) / 1e6));
    });
    const widths = w.slice();
    if (!widths[0] && !channel) widths[0] = S.riverWidth;
    return { id, k: 'draw', s: 1, p, j: indices, w: widths, ...(channel && { channel }), ...(outlet && { outlet }) };
  }
    // 每段实际宽度：“自动”段沿用上游最近一段设过的宽度（预览水系前的示意）
    function riverLevels(w, channel) {
        const out = [];
        let last = w[0] || 1;
        for (const x of w) {
            if (x)
                last = x;
            out.push(channel ? x : last);
        }
        return out;
    }
    function selRiver() {
        const sel = S.riverSel;
        if (!sel)
            return null;
        const r = (doc().rivers || []).find(x => x.id === sel.id && x.k === 'draw') || (S.generatedSelection?.id === sel.id && S.generatedSelection);
        if (!r)
            return null;
        const v = riverView(r), N = v.w.length, n = v.knots.length / 2;
        const seg = clamp(sel.seg ?? 0, 0, N - 1), node = sel.node != null && sel.node < n ? sel.node : null;
        return { r, v, seg, node };
    }
    function segOfPoint(v, pi) {
        let s = 0;
        while (s < v.w.length - 1 && v.j[s + 1] <= pi)
            s++;
        return s;
    }
    function projectRiver(v, x, y, limit) {
        const W = doc().W, P = v.pts;
        let best = null, bd = limit;
        for (let i = 1; i < P.length / 2; i++) {
            const ax = P[i * 2 - 2], ay = P[i * 2 - 1], bx = P[i * 2], by = P[i * 2 + 1];
            if (y < Math.min(ay, by) - limit || y > Math.max(ay, by) + limit)
                continue;
            const shift = Math.round((x - (ax + bx) / 2) / W) * W;
            const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? clamp(((x - shift - ax) * dx + (y - ay) * dy) / L, 0, 1) : 0;
            const qx = ax + dx * t, qy = ay + dy * t, dist = Math.hypot(qx + shift - x, qy - y);
            if (dist <= bd) {
                bd = dist;
                best = { i, t, x: qx, y: qy, dist, shift };
            }
        }
        if (best)
            best.seg = segOfPoint(v, best.i - 1);
        return best;
    }
    function nearKnot(v, x, y, radius) {
        const W = doc().W, k = v.knots;
        let best = null, bd = radius;
        for (let i = 0; i < k.length / 2; i++) {
            const dx = k[i * 2] - x, dd = Math.hypot(dx - Math.round(dx / W) * W, k[i * 2 + 1] - y);
            if (dd <= bd) {
                bd = dd;
                best = i;
            }
        }
        return best;
    }
    const riverRadius = pointerType => (pointerType === 'touch' ? 12 : 9) / vp().s;
  function riverGround() {
    const d = doc(), sample = editedElevation(), width = d.W * 2;
    const lakes = S.A?.lake, nativeLakes = S.natRev === d.terrainRev && S.nat?.lake;
    return (x, y) => {
      if (y < 0 || y >= d.H) return 0;
      const fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2);
      if (lakes?.[(fy >> 1) * d.W + (fx >> 1)] || nativeLakes?.[fy * width + fx]) return 0;
      return sample(fx, fy);
    };
  }

  function waterAt(x, y) {
    return y >= 0 && y < doc().H && riverGround()(x, y) <= 0;
  }
    const snapIndexes = new WeakMap();
    function nearbyGenerated(d, x, y, limit, exclude) {
        const layer = riverPreview(), r = layer?.field;
        if (!r?.cells) return null;
        let index = snapIndexes.get(r);
        const side = 12, cols = Math.ceil(d.W / side);
        if (!index) {
            index = new Map();
            for (let reach = 0; reach < r.offs.length - 1; reach++) {
                for (let i = r.offs[reach] + 1; i < r.offs[reach + 1]; i++) {
                    const j = i * 7, ax = r.pts[j - 7] / 2, ay = r.pts[j - 6] / 2;
                    let bx = r.pts[j] / 2; bx += Math.round((ax - bx) / d.W) * d.W;
                    const by = r.pts[j + 1] / 2, seg = { i, reach, ax, ay, dx: bx - ax, dy: by - ay };
                    for (let by0 = Math.floor(Math.min(ay, by) / side); by0 <= Math.floor(Math.max(ay, by) / side); by0++)
                        for (let bx0 = Math.floor(Math.min(ax, bx) / side); bx0 <= Math.floor(Math.max(ax, bx) / side); bx0++) {
                            const key = by0 * cols + (bx0 % cols + cols) % cols;
                            if (!index.has(key)) index.set(key, []);
                            index.get(key).push(seg);
                        }
                }
            }
            snapIndexes.set(r, index);
        }
        let best = null, dist = limit;
        const maxTier = riverLevel(), W = d.W * 2, H = d.H * 2;
        for (const sx of [wrapX(x) - d.W, wrapX(x), wrapX(x) + d.W]) {
            for (let by = Math.floor((y - limit) / side); by <= Math.floor((y + limit) / side); by++)
                for (let bx = Math.floor((sx - limit) / side); bx <= Math.floor((sx + limit) / side); bx++) {
                    if (bx < 0 || bx >= cols) continue;
                    for (const seg of index.get(by * cols + bx) || []) {
                        if (r.tiers?.[seg.reach] > maxTier || hiddenRiverEdge(layer, seg.reach, seg.i)) continue;
                        const { i, ax, ay, dx, dy } = seg, px = x - ax - Math.round((x - ax) / d.W) * d.W;
                        const t = clamp((px * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
                        const ex = x - px + t * dx, ey = ay + t * dy, dd = Math.hypot(ex - x, ey - y);
                        if (dd >= dist || (exclude && projectRiver(riverView(exclude), ex, ey, .6))) continue;
                        const cell = r.cells[t < .5 ? i - 1 : i];
                        dist = dd;
                        best = { x: ex, y: ey, dist, cell, point: i, reach: seg.reach, field: r, outlet: { kind: 'river', cell: [(cell % W + .5) / W, (Math.floor(cell / W) + .5) / H] } };
                    }
                }
        }
        return best;
    }
    function selectGenerated(hit, d) {
        const r = hit.field, lo = r.offs[hit.reach], hi = r.offs[hit.reach + 1], W = d.W * 2, H = d.H * 2;
        const owner = r.editIds?.[(r.owners?.[hit.point - 1] || 0) - 1];
        const existing = d.rivers?.find(edit => edit.id === owner || edit.channel?.width === W && edit.channel.start === r.cells[lo]);
        if (existing) return existing;
        if (hi - lo < 2) return null;
        const pts = [], p = [], cells = [], stride = Math.ceil((hi - lo - 1) / 1999);
        for (let i = lo; ; i = Math.min(hi - 1, i + stride)) {
            let x = r.pts[i*7]/2, y = r.pts[i*7+1]/2;
            if (pts.length) x += Math.round((pts.at(-2)-x)/d.W)*d.W;
            pts.push(x,y); p.push(wrapX(x)/d.W,clamp(y/d.H,0,.999999)); cells.push(r.cells[i]);
            if (i === hi - 1) break;
        }
        const j = simplifyIdx(pts,.32);
        if (j.length > 400) {
            const sparse = j.filter((v,i) => i === j.length-1 || i % Math.ceil(j.length/399) === 0);
            j.splice(0,j.length,...sparse);
        }
        const end = r.outlets[hit.reach], kind = r.ends[hit.reach];
        const cell = kind ? end : cells.at(-1);
        return { id: C.newId(), k: 'draw', s: 1, p, j, w: j.slice(1).map(() => 0),
            channel: { width: W, start: cells[0], cells },
            outlet: { kind: kind === 1 ? 'sea' : kind === 2 ? 'lake' : 'river', cell: [(cell % W+.5)/W,(Math.floor(cell/W)+.5)/H] } };
    }
    function arcOf(v) {
        if (v.arc) return v.arc;
        const arc = new Float64Array(v.pts.length / 2);
        for (let i = 1; i < arc.length; i++)
            arc[i] = arc[i - 1] + Math.hypot(v.pts[i * 2] - v.pts[i * 2 - 2], v.pts[i * 2 + 1] - v.pts[i * 2 - 1]);
        return v.arc = arc;
    }
    function atRiverFraction(v, fraction) {
        const arc = arcOf(v), d = fraction * arc.at(-1);
        let i = 1;
        while (i < arc.length - 1 && arc[i] < d) i++;
        const t = clamp((d - arc[i - 1]) / (arc[i] - arc[i - 1] || 1), 0, 1);
        return [v.pts[2*i-2] + (v.pts[2*i] - v.pts[2*i-2])*t, v.pts[2*i-1] + (v.pts[2*i+1] - v.pts[2*i-1])*t, i, t];
    }
    function unitCell(d, x, y) {
        const W = d.W * 2, H = d.H * 2;
        return [(Math.floor(wrapX(x) * 2) + .5) / W, (clamp(Math.floor(y * 2), 0, H - 1) + .5) / H];
    }
    function receiverCell(d, v, i, t, x, y) {
        const n = v.r.channel;
        if (n?.cells && !n.reshaped && n.width === d.W * 2) {
            const c = n.cells[t < .5 ? i-1 : i];
            return [(c % n.width + .5)/n.width,(Math.floor(c/n.width)+.5)/(d.H*2)];
        }
        return unitCell(d,x,y);
    }
    function outletWater(d) {
        const ground = editedElevation(), base = terrainBase(), fresh = (S.natRev === d.terrainRev && S.nat?.lake) ||
            (S.lakePreviewRev === d.terrainRev && S.lakePreview?.lake);
        return (x,y) => {
            if (y < 0 || y >= d.H) return '';
            const fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2), i = fy * d.W * 2 + fx, h = ground(fx, fy);
            if (fresh?.[i] || base.lakes?.[i] && stillLake(base, i, h) || S.A?.lake[(fy >> 1) * d.W + (fx >> 1)]) return 'lake';
            return h <= 0 ? 'sea' : '';
        };
    }
    function waterConnection(d,x,y,up,limit) {
        const wet = outletWater(d);
        let wx=x, wy=y, ax=x, ay=y, kind=wet(x,y);
        const direct = !!kind;
        if (kind && up) {
            ax=up[0]; ay=up[1];
            const dx=x-ax, dy=y-ay, n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*4));
            for (let i=1;i<=n;i++) {
                const px=ax+dx*i/n, py=ay+dy*i/n, w=wet(px,py);
                if (w) { wx=px; wy=py; kind=w; ax+=dx*(i-1)/n; ay+=dy*(i-1)/n; break; }
            }
        } else if (!kind) {
            let nearest=limit;
            const fx=Math.floor(x*2), fy=Math.floor(y*2), radius=Math.ceil(limit*2);
            for(let iy=Math.max(0,fy-radius);iy<=Math.min(d.H*2-1,fy+radius);iy++)
                for(let ix=fx-radius;ix<=fx+radius;ix++){
                    const tx=(ix+.5)/2, ty=(iy+.5)/2, dist=Math.hypot(tx-x,ty-y);
                    if(dist>nearest)continue;
                    const w=wet(tx,ty);
                    if(w){nearest=dist;wx=tx;wy=ty;kind=w;}
                }
            if(!kind)return null;
        }
        // Store the first wet physical cell while displaying the shore crossing.
        for(let n=0;n<12;n++){
            const mx=(ax+wx)/2,my=(ay+wy)/2;
            if(wet(mx,my)===kind){wx=mx;wy=my;}else{ax=mx;ay=my;}
        }
        return {x:wx,y:wy,direct,dist:Math.hypot(wx-x,wy-y),outlet:{kind,cell:unitCell(d,wx,wy)}};
    }
    function riverConnection(x,y,pointerType,exclude,up) {
        const d=doc(), radius=Math.min(6,riverRadius(pointerType));
        const water=waterConnection(d,x,y,up,radius);
        if (water?.direct) return water;
        let best=water, dist=water ? Math.min(radius,water.dist) : radius;
        const list=d.rivers||[], byId=new Map(list.map(r=>[r.id,r]));
        for(const r of list){
            if(r.k!=='draw'||r===exclude)continue;
            let parent=r;const seen=new Set();
            while(parent && parent!==exclude && !seen.has(parent)){seen.add(parent);parent=byId.get(parent.outlet?.river);}
            if(exclude && parent===exclude)continue;
            const v=riverView(r),hit=projectRiver(v,x,y,dist);
            if(!hit)continue;
            const arc=arcOf(v),at=(arc[hit.i-1]+hit.t*(arc[hit.i]-arc[hit.i-1]))/(arc.at(-1)||1);
            dist=hit.dist;best={x:hit.x+hit.shift,y:hit.y,dist,outlet:{kind:'river',river:r.id,at,cell:receiverCell(d,v,hit.i,hit.t,hit.x,hit.y)}};
        }
        // A saved hand-drawn line overrides its old generated preview in the same cell.
        return nearbyGenerated(d,x,y,Math.max(0,dist-(best?.outlet.river?.length ? .65 : 0)),exclude) || best;
    }
    function reattachTributaries(list) {
        const d=doc(), byId=new Map(list.map(r=>[r.id,r])), resolved=new Map();
        let invalid = false;
        function resolve(r) {
            if(resolved.has(r.id))return resolved.get(r.id);
            resolved.set(r.id,r);
            if(!r.outlet?.river)return r;
            const recipient=byId.get(r.outlet.river);
            if(!recipient){const {outlet,...rest}=r;resolved.set(r.id,rest);return rest;}
            const receivingView = riverView(resolve(recipient));
            const [x,y,i,t]=atRiverFraction(receivingView,r.outlet.at);
            const tip=r.p.length-2,ex=r.p[tip]*d.W,ey=r.p[tip+1]*d.H;
            const nx=x+Math.round((ex-x)/d.W)*d.W;
            if(Math.hypot(nx-ex,y-ey)<Math.max(d.W,d.H)*1.1e-6)return r;
            const v=riverView(r),knots=v.knots.slice();
            knots[knots.length-2]=nx+Math.round((knots.at(-2)-nx)/d.W)*d.W;knots[knots.length-1]=y;
            if (!G.Hydro.simpleRiverGuide(knots,d.W)) { invalid = true; return r; }
            const next=riverFromKnots(r.id,knots,v.w,{...r.outlet,cell:receiverCell(d,receivingView,i,t,x,y)});
            resolved.set(r.id,next);return next;
        }
        const result = list.map(resolve);
        return invalid ? null : result;
    }
    function riverUi() {
        renderTools();
        renderPanel();
        if (S.panelOpen) {
            const field = ui.panel.querySelector('[data-river-width], [data-river-size], [data-act="riverFinish"]');
            if (field) field.scrollIntoView({ block: 'nearest' });
        }
        draw();
    }
    function addRiver(item, message) {
        const d = doc();
        if ((d.rivers || []).length >= 400) {
            toast('手绘河流最多 400 条，请先删除一些');
            return false;
        }
        return setRivers(d, [...(d.rivers || []), item], message);
    }
    function replaceRiver(old, item, message) {
        const d = doc();
        if ((d.rivers || []).includes(old)) setRivers(d, d.rivers.map(r => r === old ? item : r), message);
        else if (addRiver(item, message)) S.generatedSelection = null;
    }
    function riverDraftLength(k) {
        let len = 0;
        for (let i = 2; i < k.length; i += 2)
            len += Math.hypot(k[i] - k[i - 2], k[i + 1] - k[i - 1]);
        return len;
    }
    function finishRiverDraft(hit) {
        const dr = S.riverDraft;
        if (!dr)
            return;
        const k = dr.knots;
        if (k.length < 4 || riverDraftLength(k) < 1.5) {
            hint('至少再点一个节点：河要从源头一路通到海边或湖边');
            return;
        }
        const w = new Array(k.length / 2 - 1).fill(0);
        w[0] = dr.size;
        const snapped = hit || riverConnection(k.at(-2), k.at(-1), dr.pointerType, null, k.slice(-4,-2));
        if (snapped) { k[k.length-2] = snapped.x; k[k.length-1] = snapped.y; }
        if (!validRiverKnots(k)) return;
        const item = riverFromKnots(C.newId(), k, w, snapped?.outlet);
        S.riverDraft = null;
        if (!addRiver(item, '已画好一条河：拖节点调弯，点某一段改它的宽度；点右侧“预览水系与气候”看它汇入哪里'))
            return;
        S.tool = 'riverEdit';
        S.riverSel = { id: item.id, node: null, seg: 0 };
        riverUi();
        riverHint();
    }
    // 画河：点一下加一个节点；同一处再点一下（双击）即完成
    function riverDraftTap(x, y, pointerType) {
        const d = doc();
        y = clamp(y, 0, d.H - 0.001);
        const dr = S.riverDraft;
        if (!dr) {
            if (outletWater(d)(x,y)) { hint('请从陆地或现有河道开始，再向下游绘制'); return; }
            S.riverDraft = { knots: [x, y], size: S.riverWidth, pointerType };
            riverUi();
            riverHint();
            return;
        }
        const k = dr.knots, lx = k[k.length - 2], ly = k[k.length - 1];
        x += Math.round((lx - x) / d.W) * d.W;
        if (Math.hypot(x - lx, y - ly) <= riverRadius(pointerType)) {
            finishRiverDraft();
            return;
        }
        if (k.length >= 800) {
            toast('一条河最多 400 个节点');
            return;
        }
        const hit = riverConnection(x, y, pointerType, null, [lx, ly]);
        k.push(hit?.x ?? x, hit?.y ?? y);
        if (hit && riverDraftLength(k) >= 1.5) {
            finishRiverDraft(hit);
            return;
        }
        riverUi();
        riverHint();
    }
    // 徒手笔迹（画河）→ 节点：误差 0.8 格抽稀。没有在画的河时一笔即一条河；正在画时接到后面
    function commitRiverStroke(g) {
        const d = doc(), pts = g.pts;
        if (pts.length < 4)
            return;
        const idx = simplifyIdx(pts, 0.8), knots = [];
        for (const i of idx)
            knots.push(pts[i * 2], clamp(pts[i * 2 + 1], 0, d.H - 0.001));
        const dr = S.riverDraft;
        if (dr) {
            const k = dr.knots;
            let start = 0;
            const sh = Math.round((k[k.length - 2] - knots[0]) / d.W) * d.W;
            if (Math.hypot(knots[0] + sh - k[k.length - 2], knots[1] - k[k.length - 1]) < 1.2)
                start = 2;
            for (let i = start; i < knots.length && k.length < 800; i += 2)
                k.push(knots[i] + sh, knots[i + 1]);
            const ex = k[k.length - 2], ey = k[k.length - 1];
            const hit = riverConnection(ex, ey, g.pointerType, null, k.slice(-4,-2));
            if (hit && riverDraftLength(k) >= 1.5)
                finishRiverDraft(hit);
            else {
                riverUi();
                riverHint();
            }
            return;
        }
        if (riverDraftLength(knots) < 1.5) {
            hint('按住从源头拖到入海或入湖处，或者一个一个点出节点');
            return;
        }
        if (outletWater(d)(knots[0],knots[1])) { hint('请从陆地或现有河道开始，再向下游绘制'); return; }
        S.riverDraft = { knots: knots.slice(0, 800), size: S.riverWidth, pointerType: g.pointerType };
        finishRiverDraft();
    }
    // 截断：松手抽稀笔迹（误差 0.2 格），存成全图比例
    function commitRiverGesture(g) {
        const d = doc(), pts = g.pts;
        let len = 0;
        for (let k = 2; k < pts.length; k += 2)
            len += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
        if (pts.length < 4 || len < 0.5) {
            hint('截断时按住拖过河道');
            return;
        }
        let out = [];
        for (const k of simplifyIdx(pts, 0.2))
            out.push(+(wrapX(pts[k * 2]) / d.W).toFixed(6), +(clamp(pts[k * 2 + 1], 0, d.H - 0.001) / d.H).toFixed(6));
        if (out.length > 4000)
            out = out.filter((_, i) => (i >> 1) % Math.ceil(out.length / 4000) === 0 || i >= out.length - 2);
        const size = Math.min(3, S.riverSize), W = d.W * 2, cells = new Set();
        const drafts = d.rivers.filter(r => r.k === 'draw').map(riverView);
        let hitDraft = false;
        // The displayed bend can lie outside its physical drainage cell.
        for (let i = 2; i < pts.length; i += 2) {
            const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
            const steps = Math.ceil(Math.hypot(dx, dy) * 4);
            for (let step = 0; step <= steps; step++) {
                const ratio = steps ? step / steps : 0, x = ax + dx * ratio, y = ay + dy * ratio;
                const hit = nearbyGenerated(d, x, y, size / 2 + 0.25);
                if (hit && cells.size < 2000) cells.add(hit.cell);
                if (!hitDraft) hitDraft = drafts.some(v => projectRiver(v, x, y, size / 2 + 0.25));
            }
        }
        if (!cells.size && !hitDraft) { hint('请把截断笔迹拖过一条可见河流'); return; }
        const item = { id: C.newId(), k: 'cut', s: size, p: out,
            ...(cells.size && { cutCells: { width: W, cells: [...cells] } }) };
        addRiver(item, '河道已断开。点右侧“预览水系与气候”可重算下游来水');
    }
    // 编辑：按下时判断是拖节点、在线上加节点（拖动）、选一段（轻点）还是改选别的河
    function beginRiverEdit(e, x, y) {
        const d = doc(), sel = selRiver(), radius = riverRadius(e.pointerType);
        const g = { pointerId: e.pointerId, kind: 'edit', sx: e.offsetX, sy: e.offsetY, x, y, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: false };
        if (sel) {
            g.river = sel.r;
            g.view = sel.v;
            g.node = nearKnot(sel.v, x, y, radius);
            if (g.node == null)
                g.hit = projectRiver(sel.v, x, y, radius);
        }
        if (g.node == null && !g.hit) {
            g.pick = riverAt(d, x, y, 'draw');
            if (!g.pick) {
                const hit = nearbyGenerated(d,x,y,radius);
                if (hit) {
                    g.pick = selectGenerated(hit, d);
                    g.generated = !!g.pick && !d.rivers.includes(g.pick);
                }
            }
        }
        S.riverGesture = g;
    }
    function moveRiverEdit(g, e, x, y) {
        if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < g.tolerance)
            return;
        g.moved = true;
        if (!g.view || (g.node == null && !g.hit))
            return;
        const d = doc();
        if (g.node == null && g.view.knots.length >= 800) {
          if (!g.hitLimit) toast('一条河最多 400 个节点');
          g.hitLimit = true;
          return;
        }
        if (!g.knots) {
            g.knots = g.view.knots.slice();
            g.w = g.view.w.slice();
            if (g.node == null) {
                const at = g.hit.seg + 1;
                g.knots.splice(at * 2, 0, g.hit.x, g.hit.y);
                g.w.splice(at, 0, g.w[at - 1]);
                g.node = at;
            }
            g.ox = g.knots[g.node * 2];
            g.oy = g.knots[g.node * 2 + 1];
        }
        g.knots[g.node * 2] = g.ox + (x - g.x);
        g.knots[g.node * 2 + 1] = clamp(g.oy + (y - g.y), 0, d.H - 0.001);
        let outlet = g.river.outlet;
        if (g.node === g.knots.length / 2 - 1) {
            g.snap = riverConnection(g.knots.at(-2), g.knots.at(-1), e.pointerType, g.river, g.knots.slice(-4,-2));
            if (g.snap) { g.knots[g.knots.length-2] = g.snap.x; g.knots[g.knots.length-1] = g.snap.y; }
            outlet = g.snap?.outlet || null;
        }
        g.preview = validRiverKnots(g.knots) ? riverFromKnots(g.river.id, g.knots, g.w, outlet) : null;
        draw();
    }
    function completeRiverEdit(g, e) {
        const d = doc();
        if (e.type !== 'pointerup') {
            draw();
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        moveRiverEdit(g, e, x, y);
        if (g.preview) {
            const seg = g.node > 0 ? g.node - 1 : 0;
            S.riverSel = { id: g.river.id, node: g.node, seg: S.riverSel?.seg != null && g.knots.length === g.view.knots.length ? S.riverSel.seg : seg };
            replaceRiver(g.river, g.preview, '已调整河道：重新预览水系后按新河道计算');
            riverUi();
            return;
        }
        if (g.moved) {
            draw();
            return;
        }
        if (g.node != null) {
            S.riverSel = { id: g.river.id, node: g.node, seg: g.node > 0 ? g.node - 1 : 0 };
        }
        else if (g.hit) {
            S.riverSel = { id: g.river.id, node: null, seg: g.hit.seg };
        }
        else if (g.pick) {
            if (g.generated) S.generatedSelection = g.pick;
            const v = riverView(g.pick), hit = projectRiver(v, x, y, riverRadius(e.pointerType));
            S.riverSel = { id: g.pick.id, node: null, seg: hit ? hit.seg : 0 };
            if (!matchMedia('(max-width: 980px)').matches) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
        }
        else
            S.riverSel = null;
        riverUi();
        riverHint();
    }
    function syncRiverWidthLabel(metres) {
        const label = ui.panel.querySelector('[data-river-segment-width]');
        if (label) label.textContent = metres ? metres + ' 米' : '随流量自动';
        const seg = S.riverSel?.seg;
        const button = ui.panel.querySelector('[data-river-seg].on');
        if (button && seg != null) button.textContent = (seg + 1) + '·' + (metres ? metres + ' m' : '自动');
    }
    function riverWidthValue(field, automatic) {
        if (!field.validity.valid) return NaN;
        return !field.value && automatic ? 0 : field.valueAsNumber;
    }
    function previewRiverWidth(field) {
        const selected = selRiver();
        if (!selected) return;
        const { r, v, seg } = selected, metres = riverWidthValue(field, seg > 0 || !!r.channel);
        const valid = Number.isFinite(metres);
        if (valid && metres !== v.w[seg]) {
            const widths = v.w.slice();
            widths[seg] = metres;
            S.riverWidthPreview = { river: r, widths };
        } else {
            S.riverWidthPreview = null;
        }
        syncRiverWidthLabel(valid ? metres : v.w[seg]);
        draw();
    }
    // Changing a width keeps the original centerline and creates one undo step.
    function setSegWidth(level) {
        const previewed = S.riverWidthPreview;
        S.riverWidthPreview = null;
        const sel = selRiver();
        if (!sel)
            return;
        const { r, v, seg } = sel;
        if (seg === 0 && !level && !r.channel) {
            hint('第一段决定源头水量，不能设为自动');
            return;
        }
        if (v.w[seg] === level) {
            if (previewed) { syncRiverWidthLabel(level); draw(); }
            return;
        }
        const w = v.w.slice();
        w[seg] = level;
        const item = { ...r, j: v.j.slice(), w };
        replaceRiver(r, item, `第 ${seg + 1} 段设为${level ? level + ' 米' : '自动'}，地图已更新河线`);
        riverUi();
    }
    function riverAddNode() {
        const sel = selRiver();
        if (!sel)
            return;
        const { r, v, seg } = sel, P = v.pts, a = v.j[seg], b = v.j[seg + 1];
        if (v.j.length >= 400) {
          toast('一条河最多 400 个节点');
          return;
        }
        let len = 0;
        for (let i = a + 1; i <= b; i++)
            len += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
        if (len < 0.5) {
            hint('这一段太短，放大地图再加节点');
            return;
        }
        let rest = len / 2, mx = P[a * 2], my = P[a * 2 + 1];
        for (let i = a + 1; i <= b; i++) {
            const l = Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
            if (l && rest <= l) {
                mx = P[i * 2 - 2] + (P[i * 2] - P[i * 2 - 2]) * rest / l;
                my = P[i * 2 - 1] + (P[i * 2 + 1] - P[i * 2 - 1]) * rest / l;
                break;
            }
            rest -= l;
        }
        const knots = v.knots.slice(), w = v.w.slice();
        knots.splice((seg + 1) * 2, 0, mx, my);
        w.splice(seg + 1, 0, w[seg]);
        if (!validRiverKnots(knots)) return;
        const item = riverFromKnots(r.id, knots, w);
        S.riverSel = { id: r.id, node: seg + 1, seg };
        replaceRiver(r, item, '已加节点：拖动它调弯；新分出的下半段宽度为“自动”');
        riverUi();
    }
    function riverDelNode() {
        const sel = selRiver();
        if (!sel || sel.node == null)
            return;
        const { r, v, node } = sel, n = v.knots.length / 2;
        if (n <= 2) {
            hint('河至少要保留源头和河口两个节点');
            return;
        }
        const knots = v.knots.slice(), w = v.w.slice();
        knots.splice(node * 2, 2);
        if (node === 0) {
            const first = w.shift();
            if (!w[0])
                w[0] = first;
        }
        else if (node === n - 1)
            w.pop();
        else
            w.splice(node, 1);
        if (!validRiverKnots(knots)) return;
        const item = riverFromKnots(r.id, knots, w, node === n - 1 ? null : r.outlet);
        S.riverSel = { id: r.id, node: null, seg: Math.max(0, Math.min(node - 1, w.length - 1)) };
        replaceRiver(r, item, '已删除节点');
        riverUi();
    }
    function riverDelete() {
        const sel = selRiver(), d = doc();
        if (!sel)
            return;
        S.riverSel = null;
        if (sel.r === S.generatedSelection) { S.generatedSelection = null; riverUi(); riverHint(); return; }
        setRivers(d, d.rivers.filter(r => r !== sel.r), '已删除一条手绘河道：重新预览水系后恢复原来的流向');
        riverUi();
        riverHint();
    }
    // 预览水系里河道的线宽（按流量 / 门槛）；编辑时的示意宽度与之一致
    const riverStroke = q => Math.min(3.2, 0.5 + Math.log2(Math.max(0.5, q)) * 0.35) * 1.4 + 0.25;
    const authoredStroke = (m, px) => G.Hydro.riverWidthPixels(m, S.metresPerCell * px);
    const nativeRiverStrokes = new WeakMap();
    function nativeAutoStrokes(v, layer) {
        const channel = v.r.channel, R = layer?.field;
        if (!channel || channel.reshaped || !R) return null;
        const cached = nativeRiverStrokes.get(v.r.p);
        if (cached?.field === R) return cached.strokes;
        const x = Math.fround(v.pts[0] * 2), y = Math.fround(v.pts[1] * 2);
        const reach = R.offs.findIndex(i => R.cells[i] === channel.start && R.pts[i * 7] === x && R.pts[i * 7 + 1] === y);
        let strokes = null;
        if (reach >= 0) {
            const a = R.offs[reach], last = R.offs[reach + 1] - 1;
            const stride = Math.ceil((last - a) / 1999);
            strokes = v.j.slice(1).map((j, i) => {
                const k = Math.min(last, a + Math.round((v.j[i] + j) / 2) * stride);
                return Math.round(riverStroke(R.pts[k * 7 + 2] / layer.qth) * 5) / 5;
            });
        }
        nativeRiverStrokes.set(v.r.p, { field: R, strokes });
        return strokes;
    }
    const RIVER_INK = 'rgba(40,110,170,.9)';
    // 笔迹第一次进入海或湖的点序号（之后的部分不成河）；没进水为 null
    function riverWetFrom(v) {
        const d = doc(), key = d.terrainRev + '|' + (S.natRev === d.terrainRev && S.nat ? 'n' : '-');
        if (v.wetKey === key)
            return v.wet;
        const P = v.pts, n = P.length / 2;
        let a = 0;
        while (a < n && waterAt(P[a * 2], P[a * 2 + 1]))
            a++;
        let wet = null;
        for (let i = a + 1; i < n; i++)
            if (waterAt(P[i * 2], P[i * 2 + 1])) {
                wet = i;
                break;
            }
        v.wetKey = key;
        v.wet = wet;
        return wet;
    }
    function riverPaths(v) {
        const wet = riverWetFrom(v), cut = riverPreview()?.cut;
        if (v.paths && v.paths.wet === wet && v.paths.cut === cut) return v.paths;
        const dry = [], P = v.pts, stop = wet == null ? Infinity : wet;
        const intersectsCut = cut?.size ? (ax, ay, bx, by) => {
            const dx = bx - ax, dy = by - ay, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 4));
            for (let n = 0; n <= steps; n++) {
                const x = Math.floor(2 * wrapX(ax + dx * n / steps)), y = Math.floor(2 * (ay + dy * n / steps));
                if (cut.has(y * v.W * 2 + x)) return true;
            }
            return false;
        } : null;
        for (let s = 0; s + 1 < v.j.length; s++) {
            const path = new Path2D();
            let open = false, drawn = false;
            for (let i = v.j[s] + 1; i <= Math.min(stop, v.j[s + 1]); i++) {
                const ax = P[i * 2 - 2], ay = P[i * 2 - 1], bx = P[i * 2], by = P[i * 2 + 1];
                if (intersectsCut?.(ax, ay, bx, by)) { open = false; continue; }
                if (!open) path.moveTo(ax, ay);
                path.lineTo(bx, by);
                open = drawn = true;
            }
            dry.push(drawn ? path : null);
        }
        let tail = null;
        if (wet != null) {
            tail = new Path2D();
            tail.moveTo(P[wet * 2], P[wet * 2 + 1]);
            for (let i = wet + 1; i < P.length / 2; i++) tail.lineTo(P[i * 2], P[i * 2 + 1]);
        }
        return v.paths = { dry, tail, wet, cut };
    }
    function paintRiver(v, px, layer, widths = v.w) {
        const { dry, tail } = riverPaths(v);
        if (tail && (S.tool === 'riverEdit' || S.tool === 'riverDraw')) {
            ctx.strokeStyle = 'rgba(70,80,92,.55)';
            ctx.lineWidth = px;
            ctx.setLineDash([3 * px, 3 * px]);
            ctx.stroke(tail);
            ctx.setLineDash([]);
        }
        const levels = riverLevels(widths, v.r.channel);
        const auto = levels.includes(0) ? nativeAutoStrokes(v, layer) : null;
        ctx.strokeStyle = RIVER_INK;
        dry.forEach((path, i) => {
            if (!path) return;
            ctx.lineWidth = (levels[i] ? authoredStroke(levels[i], px) : (auto?.[i] ?? 1.25)) * px;
            ctx.stroke(path);
        });
    }
    function drawRiverEdits(sc, layer) {
        const d = doc(), px = 1 / sc, W = d.W, H = d.H, g = S.riverGesture, widthPreview = S.riverWidthPreview;
        if (!layer.draw.length && !layer.cuts.length && !g && !widthPreview)
            return;
        const line = (p, scaled) => {
            const P = new Path2D();
            let x = scaled ? p[0] * W : p[0], y = scaled ? p[1] * H : p[1];
            P.moveTo(x, y);
            for (let k = 2; k + 1 < p.length; k += 2) {
                let dx = (scaled ? p[k] * W : p[k]) - (scaled ? p[k - 2] * W : p[k - 2]);
                if (scaled && dx > W / 2)
                    dx -= W;
                else if (scaled && dx < -W / 2)
                    dx += W;
                x += dx;
                y = scaled ? p[k + 1] * H : p[k + 1];
                P.lineTo(x, y);
            }
            return P;
        };
        const paintCut = (P, size, live) => {
            ctx.setLineDash([2.5 * px, 2 * px]);
            ctx.strokeStyle = 'rgba(255,250,240,.85)';
            ctx.lineWidth = (3.5 + 2 * size) * px;
            ctx.stroke(P);
            ctx.strokeStyle = live ? 'rgba(176,35,28,.9)' : 'rgba(150,52,40,.85)';
            ctx.lineWidth = (1.6 + 1.4 * size) * px;
            ctx.stroke(P);
            ctx.setLineDash([]);
        };
        const replacing = g?.preview || widthPreview?.river;
        for (const r of layer.draw) {
            if (r.id !== replacing?.id) paintRiver(riverView(r), px, layer);
        }
        if (g?.preview) paintRiver(riverView(g.preview), px, layer);
        else if (widthPreview) paintRiver(riverView(widthPreview.river), px, layer, widthPreview.widths);
        if (S.tool === 'riverCut')
            for (const r of layer.cuts) paintCut(line(r.p, true), r.s, false);
        if (g && g.kind === 'cut' && g.pts.length >= 4)
            paintCut(line(g.pts, false), Math.min(3, S.riverSize), true);
        else if (g && g.kind === 'draw' && g.moved && g.pts.length >= 4) {
            const P = line(g.pts, false), w = authoredStroke(S.riverDraft?.size || S.riverWidth, px) * px;
            ctx.strokeStyle = RIVER_INK;
            ctx.lineWidth = w;
            ctx.stroke(P);
        }
    }
    // 覆盖层：正在画的河（含跟着指针的下一段）、选中河的节点与选中段
    function drawRiverOverlay(p, highlight = false) {
        const d = doc(), W = d.W, H = d.H, s = p.s * dpr, px = 1 / p.s;
        let knots = null, curve = null, v = null, segPath = null, active = null, snap = null, width = 2.2;
        if (!highlight && S.tool === 'riverDraw' && S.riverDraft && !(S.riverGesture?.kind === 'draw' && S.riverGesture.moved)) {
            knots = S.riverDraft.knots.slice();
            width = authoredStroke(S.riverDraft.size, px);
            if (S.hover && S.hoverType !== 'touch') {
                const lx = knots[knots.length - 2], hx = S.hover[0] + Math.round((lx - S.hover[0]) / W) * W;
                if (S.hover[1] >= 0 && S.hover[1] < H)
                    {
                        snap = riverConnection(hx, S.hover[1], S.hoverType, null, knots.slice(-2));
                        knots.push(snap?.x ?? hx, snap?.y ?? S.hover[1]);
                    }
            }
            curve = new Path2D();
            const c = knots.length >= 4 ? naturalRiverTrace(knots, d, riverGround()).points : knots;
            curve.moveTo(c[0], c[1]);
            for (let i = 2; i < c.length; i += 2)
                curve.lineTo(c[i], c[i + 1]);
            knots = S.riverDraft.knots;
        }
        else if (S.tool === 'riverEdit') {
            const sel = selRiver();
            if (!sel)
                return;
            const g = S.riverGesture;
            v = g?.preview && g.river === sel.r ? riverView(g.preview) : sel.v;
            snap = g?.snap;
            knots = v.knots;
            active = g?.preview ? g.node : sel.node;
            const seg = g?.preview ? null : sel.seg, pendingWidth = S.riverWidthPreview;
            const lv = riverLevels(pendingWidth?.river === sel.r ? pendingWidth.widths : v.w, v.r.channel);
            if (highlight && seg != null && seg < v.w.length) {
                segPath = riverPaths(v).dry[seg];
                width = lv[seg] ? authoredStroke(lv[seg], px) : (nativeAutoStrokes(v, riverPreview())?.[seg] ?? 1.25);
            }
        }
        else
            return;
        if (highlight && !segPath) return;
        const margin = 8 * px, first = Math.floor((-p.x0 / p.s - margin) / W) - 1, last = Math.floor(((ui.cv.width / dpr - p.x0) / p.s + margin) / W) + 1;
        ctx.save();
        ctx.lineJoin = ctx.lineCap = 'round';
        for (let k = first; k <= last; k++) {
            ctx.setTransform(s, 0, 0, s, p.x0 * dpr + k * W * s, p.y0 * dpr);
            if (curve) {
                ctx.strokeStyle = RIVER_INK;
                ctx.lineWidth = width * px;
                ctx.stroke(curve);
            }
            if (highlight) {
                ctx.strokeStyle = 'rgba(255,196,60,.45)';
                ctx.lineWidth = (width + 4) * px;
                ctx.stroke(segPath);
                continue;
            }
            if (snap) {
                ctx.beginPath(); ctx.arc(snap.x, snap.y, 7 * px, 0, Math.PI * 2);
                ctx.strokeStyle = '#126b77'; ctx.lineWidth = 2 * px; ctx.stroke();
            }
            // 节点：屏幕上挤在一起的只画一个（首尾与选中节点总在）
            const occupied = new Set(), n = knots.length / 2;
            const order = [0, n - 1, ...(active != null ? [active] : []), ...Array.from({ length: n }, (_, i) => i)];
            const done = new Set();
            for (const i of order) {
                if (done.has(i) || i < 0 || i >= n)
                    continue;
                done.add(i);
                const x = knots[i * 2], y = knots[i * 2 + 1], cell = Math.floor(x * p.s / 12) + ',' + Math.floor(y * p.s / 12);
                const must = i === 0 || i === n - 1 || i === active;
                if (!must && occupied.has(cell))
                    continue;
                occupied.add(cell);
                const on = i === active, r = (on ? 5 : 4) * px;
                ctx.fillStyle = on ? '#17616a' : '#fff9e8';
                ctx.strokeStyle = on ? '#fff9e8' : '#1c4f86';
                ctx.lineWidth = 1.5 * px;
                ctx.beginPath();
                if (i === 0)
                    ctx.rect(x - r, y - r, r * 2, r * 2);
                else
                    ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
    }
    const editKeys = new WeakMap();
    function riverEditKey(edit) {
        if (!editKeys.has(edit)) editKeys.set(edit, JSON.stringify(edit));
        return editKeys.get(edit);
    }
    function riverPreview() {
        if (!on || S.compare || S.ro || !['water', 'province', 'roads', 'terrain', 'check'].includes(S.step)) return null;
        const d = doc(), fresh = natFresh(d), editing = S.step === 'water', fol = follow();
        if (!editing && fol && (!fresh || G.Studio.terrainPreview)) return null;
        if (!editing && !fresh && !d.rivers?.length) return null;
        const nat = fresh || editing && !fol ? S.nat : null;
        const field = nat?.rivers || (fol ? app.data?.rivers : null);
        const base = nat?.edits || (fol ? S.baseDoc?.rivers : null) || NO_RIVERS;
        const edits = d.rivers || NO_RIVERS;
        const replacing = (S.riverGesture?.preview && S.riverGesture.river) || S.riverWidthPreview?.river || null;
        const cache = S.riverLayers;
        if (cache && cache.field === field && cache.base === base && cache.edits === edits && cache.replacing === replacing) return cache;
        const prior = new Map(base.filter(r => r.k === 'draw').map(r => [r.id, r]));
        const current = new Map(edits.filter(r => r.k === 'draw').map(r => [r.id, r]));
        const draft = [...current.values()].filter(r => !prior.has(r.id) || riverEditKey(r) !== riverEditKey(prior.get(r.id)));
        const hidden = new Set([...prior.values()].filter(r => !current.has(r.id) || riverEditKey(r) !== riverEditKey(current.get(r.id))).map(r => r.id));
        const starts = new Set(), cells = new Set();
        for (const r of replacing ? [...draft, replacing] : draft) {
            if (r.channel?.width !== d.W * 2) continue;
            starts.add(r.channel.start);
            if (r.channel.reshaped)
                for (const c of r.channel.cells?.slice(0, -1) || []) cells.add(c);
        }
        if (replacing) hidden.add(replacing.id);
        const cuts = edits.filter(r => r.k === 'cut');
        const cut = G.Hydro.riverCutCells(cuts, d.W * 2, d.H * 2);
        return S.riverLayers = { field, base, edits, replacing, draw: draft, hidden, starts, cells, cuts, cut, qth: field?.qth || app.data?.qth };
    }
    function hiddenRiverEdge(layer, reach, point) {
        const r = layer.field, from = r.cells[point - 1];
        if (layer.cut.has(from) || layer.cut.has(r.cells[point])) return true;
        const owner = r.editIds?.[(r.owners?.[point - 1] || 0) - 1];
        return owner ? layer.hidden.has(owner) : layer.cells.has(from) || layer.starts.has(r.cells[r.offs[reach]]);
    }
    const riverPathCache = new WeakMap();
    function riverPathList(layer, W) {
        const R = layer.field, hit = riverPathCache.get(layer);
        if (hit) return hit;
        const list = [], q0 = layer.qth, tiers = R.tiers;
        for (let r = 0; r + 1 < R.offs.length; r++) {
            const a = R.offs[r], b = R.offs[r + 1];
            if (b - a < 2) continue;
            const q = R.pts[(b - 1) * 7 + 2] / q0, tier = tiers ? tiers[r] : 0;
            let path = null, previousWidth = null, previousX = R.pts[a * 7] / 2, previousY = R.pts[a * 7 + 1] / 2;
            for (let k = a + 1; k < b; k++) {
                const x = R.pts[k * 7] / 2, y = R.pts[k * 7 + 1] / 2;
                if (hiddenRiverEdge(layer, r, k) || Math.abs(x - previousX) > W / 2) {
                    previousWidth = null;
                } else {
                    const metres = R.widths?.[k - 1] || 0;
                    const width = metres ? -metres : Math.round(riverStroke(R.pts[k * 7 + 2] / q0) * 5) / 5;
                    if (width !== previousWidth) {
                        path = new Path2D();
                        path.moveTo(previousX, previousY);
                        list.push({ q, tier, w: width, path });
                        previousWidth = width;
                    }
                    path.lineTo(x, y);
                }
                previousX = x;
                previousY = y;
            }
        }
        riverPathCache.set(layer, list);
        return list;
    }
    function strokeRivers(c, layer, W, sc) {
        const tiers = layer.field.tiers, tMax = riverLevel(), px = 1 / sc;
        c.strokeStyle = RIVER_INK;
        for (const e of riverPathList(layer, W)) {
            if (e.w > 0 && (tiers ? e.tier > tMax : e.q < 2)) continue;
            c.lineWidth = (e.w < 0 ? authoredStroke(-e.w, px) : e.w) * px;
            c.stroke(e.path);
        }
    }
    let riverLayer = null;
    function drawRiverLayer(layer, p, s, k0, k1, W, moving) {
        const cv = ui.cv, paint = c => { for (let k = k0; k <= k1; k++) {
            c.save();
            c.translate(k * W, 0);
            strokeRivers(c, layer, W, p.s);
            c.restore();
        } };
        if (moving) {
            paint(ctx);
            return;
        } // 平移、缩放时每帧视图都变，直接画
        const key = [cv.width, cv.height, s, p.x0, p.y0, k0, k1, riverLevel()].join();
        if (!riverLayer || riverLayer.layer !== layer || riverLayer.key !== key) {
            const c = riverLayer?.cv || document.createElement('canvas');
            if (c.width !== cv.width || c.height !== cv.height) {
                c.width = cv.width;
                c.height = cv.height;
            }
            const x = c.getContext('2d');
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, c.width, c.height);
            x.setTransform(s, 0, 0, s, p.x0 * dpr, p.y0 * dpr);
            x.lineJoin = x.lineCap = 'round';
            paint(x);
            riverLayer = { cv: c, layer, key };
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(riverLayer.cv, 0, 0);
        ctx.restore();
    }
    function drawVectors(sc) {
        const px = 1 / sc;
        // 1.5.0：湖面与河流在 drawNow 里先画（河流见 drawRiverLayer），这里只画城市边界
        const cityContext = editingCities();
        if (cityContext && S.ov.borders && S.cityCountryPath) {
            if (S.cityProvincePath) {
                ctx.strokeStyle = 'rgba(255,250,235,.55)';
                ctx.lineWidth = 1.8 * px;
                ctx.stroke(S.cityProvincePath);
                ctx.setLineDash([3 * px, 2 * px]);
                ctx.strokeStyle = 'rgba(73,68,73,.73)';
                ctx.lineWidth = px;
                ctx.stroke(S.cityProvincePath);
                ctx.setLineDash([]);
            }
            ctx.strokeStyle = 'rgba(255,250,235,.77)';
            ctx.lineWidth = 3 * px;
            ctx.stroke(S.cityCountryPath);
            ctx.strokeStyle = 'rgba(77,56,46,.74)';
            ctx.lineWidth = 1.5 * px;
            ctx.stroke(S.cityCountryPath);
            if (S.cityFrontierPath) {
                ctx.setLineDash([2 * px, 2.5 * px]);
                ctx.stroke(S.cityFrontierPath);
                ctx.setLineDash([]);
            }
            if (S.step === 'province' && S.selPath) {
                ctx.setLineDash([4 * px, 3 * px]);
                ctx.strokeStyle = 'rgba(134,66,39,.55)';
                ctx.stroke(S.selPath);
                ctx.setLineDash([]);
            }
        }
    }
    function drawVisibleRoads(view) {
        const d = doc(), px = 1 / view.s, margin = 5 * px;
        const left = -view.x0 * px - margin, right = (ui.cv.width / dpr - view.x0) * px + margin;
        const top = -view.y0 * px - margin, bottom = (ui.cv.height / dpr - view.y0) * px + margin;
        let selected;
        for (const road of d.roads) {
            if (!C.roadIntersects(road, d.W, left, right, top, bottom))
                continue;
            if (road.id === S.road)
                selected = road;
            else
                drawRoad(road, px, left, right);
        }
        if (selected && (S.step !== 'roads' || S.tool !== 'select' || selected.needsRebuild))
            drawRoad(selected, px, left, right, true);
    }
    function drawMapObjects(sc, wrapOffset) {
        const d = doc(), px = 1 / sc, view = vp(), pad = 512 * px, cityContext = editingCities();
        const visible = { left: -view.x0 / sc - wrapOffset - pad, right: (ui.cv.width / dpr - view.x0) / sc - wrapOffset + pad,
            top: -view.y0 / sc - pad, bottom: (ui.cv.height / dpr - view.y0) / sc + pad };
        if (S.ov.cities && ['roads', 'country', 'province', 'people', 'check', 'history'].includes(S.step)) {
            const draftCities = !follow() || ['roads', 'province'].includes(S.step), detail = draftCities ? riverLevel() : 0;
            ctx.font = `${12 * px}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            // 绘制选中的城市及名称时放在最后，以便在密集区域仍可看清。
            let selected;
            const province = S.step === 'province' && S.sel.province != null ? C.entity(d, 'province', S.sel.province) : null;
            const seatId = province?.seat ?? province?.autoSeat;
            let visibleSeat;
            for (const c of d.cities) {
                if (c.x < visible.left || c.x > visible.right || c.y < visible.top || c.y > visible.bottom)
                    continue;
                if (c.id === seatId) {
                    const a = C.cityAffiliation(d, c);
                    if (a.province === province.id && a.country === province.country) {
                        visibleSeat = c;
                        continue;
                    }
                }
                if (c.id === S.city) {
                    selected = c;
                    continue;
                }
                if (!draftCities && c.src === 'auto')
                    continue;
                const major = c.capital || c.size === 'metropolis';
                drawCity(c, px, false, draftCities && (detail >= 3 || detail >= 2 && c.size !== 'town' || major && (detail >= 1 || d.cities.length < 60) || cityContext && d.cities.length < 30));
            }
            if (visibleSeat)
                drawCity(visibleSeat, px, visibleSeat.id === S.city, true, true);
            if (selected)
                drawCity(selected, px, true, true);
        }
        if (S.step === 'people') {
            const list = d[C.TABLE[S.sub]];
            ctx.font = `${13 * px}px serif`;
            for (const e of list)
                if (e.origin) {
                    ctx.fillStyle = rgb(e.color);
                    ctx.strokeStyle = '#2c241a';
                    ctx.lineWidth = 1.2 * px;
                    ctx.beginPath();
                    ctx.arc(e.origin[0], e.origin[1], 4 * px, 0, 7);
                    ctx.fill();
                    ctx.stroke();
                    ctx.fillStyle = '#2c241a';
                    ctx.fillText('⌂ ' + e.name, e.origin[0] + 6 * px, e.origin[1]);
                }
        }
        if (!cityContext && S.politicalPaths && S.ov.borders && !S.liveHuman) {
            for (const v of S.politicalPaths) {
                if (v.kind === 'province' && S.step === 'country' && S.tool !== 'annexProvince')
                    continue;
                ctx.setLineDash(v.kind === 'province' ? [3 * px, 2 * px] : []);
                ctx.strokeStyle = v.kind === 'country' ? 'rgba(255,255,255,.75)' : 'rgba(70,60,55,.65)';
                ctx.lineWidth = (v.kind === 'country' ? 2.5 : .8) * px;
                ctx.stroke(v.path);
                if (v.kind === 'country') {
                    ctx.strokeStyle = 'rgba(70,52,44,.9)';
                    ctx.lineWidth = 1.2 * px;
                    ctx.stroke(v.path);
                }
            }
            ctx.setLineDash([]);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const l of S.politicalLabels) {
                if (l.n * sc * sc < (l.kind === 'country' ? 1800 : 900))
                    continue;
                ctx.font = `${(l.kind === 'country' ? 15 : 11) * px}px "Noto Serif SC", serif`;
                ctx.lineWidth = 3 * px;
                ctx.strokeStyle = 'rgba(255,250,240,.95)';
                ctx.fillStyle = '#3c3530';
                ctx.strokeText(l.name, l.cx, l.cy);
                ctx.fillText(l.name, l.cx, l.cy);
            }
            ctx.textAlign = 'start';
        }
        if (!cityContext && S.selPath && !S.liveHuman) {
            ctx.strokeStyle = 'rgba(255,250,238,.95)';
            ctx.lineWidth = 4 * px;
            ctx.stroke(S.selPath);
            ctx.strokeStyle = '#b0261c';
            ctx.lineWidth = 2 * px;
            ctx.stroke(S.selPath);
        }
        if (S.step === 'people' && S.sub === 'language' && S.cultureOutline) {
            ctx.save();
            ctx.setLineDash([6 * px, 5 * px]);
            ctx.strokeStyle = '#fff9ed';
            ctx.lineWidth = 4 * px;
            ctx.stroke(S.cultureOutline.path);
            ctx.strokeStyle = '#522c78';
            ctx.lineWidth = 2 * px;
            ctx.stroke(S.cultureOutline.path);
            ctx.restore();
        }
        if (S.lasso && S.lasso.length > 2) {
            ctx.strokeStyle = '#b0331d';
            ctx.lineWidth = 2 * px;
            ctx.setLineDash([5 * px, 4 * px]);
            ctx.beginPath();
            for (let k = 0; k < S.lasso.length; k += 2)
                k ? ctx.lineTo(S.lasso[k], S.lasso[k + 1]) : ctx.moveTo(S.lasso[k], S.lasso[k + 1]);
            ctx.closePath();
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
    // 笔刷预览：按纬度修正的足迹圈；地形笔刷另标出主要作用区
    const displayedHumanAt = (layer, x, y) => layer === curLayer() && S.humanPreview ? S.humanPreview.sample(x, y) : C.humanAt(doc(), layer, x, y);
    function visibleSeed(layer, x, y) {
        const d = doc(), id = displayedHumanAt(layer, x, y), h = d.human;
        if (C.humanAt(d, layer, x, y) === id)
            return [x, y];
        let best = [x, y], dist = Infinity;
        const fx = Math.floor(x * 2), fy = Math.floor(y * 2);
        for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
                const xx = ((fx + dx) % h.W + h.W) % h.W, yy = fy + dy;
                if (yy < 0 || yy >= h.H)
                    continue;
                const i = yy * h.W + xx, ds = (fx + dx + .5 - x * 2) ** 2 + (yy + .5 - y * 2) ** 2;
                if (h.land[i] && h.layers[layer][i] === id && ds < dist) {
                    dist = ds;
                    best = [(xx + .5) / 2, (yy + .5) / 2];
                }
            }
        return best;
    }
    function ownerTag(x, y) {
        const d = doc(), lay = curLayer();
        if (S.ro || S.compare || !['country', 'province'].includes(S.step) || y < 0 || y >= d.H)
            return null;
        if (editingCities()) {
            const city = dragCity?.c || cityAt(x, y, cityPickRadius(S.hoverType));
            if (city) {
                const { country, province } = C.cityInfo(d, city);
                return [city.name + ' · ' + cityRegion(country, province), 0];
            }
            const px = +wrapX(x).toFixed(2) % d.W, py = +y.toFixed(2);
            if (!cityLand(d, x, y) || !cityLand(d, px, py))
                return ['水面 · 无法建城', 0];
            const a = C.cityAffiliation(d, { x: px, y: py });
            return [cityRegion(C.entity(d, 'country', a.country), C.entity(d, 'province', a.province)), 0];
        }
        const h = C.humanView(d), i = C.cellOf(h, x * 2, y * 2);
        if (!h.land[i])
            return null;
        const v = displayedHumanAt(lay, x, y), own = v >= 0 ? C.entity(d, lay, v) : null, sel = S.sel[lay], t = S.tool, nm = own ? own.name : lay === 'country' ? '无主之地' : '未分省';
        if (lay === 'province' && sel != null && ['paint', 'lasso', 'fill'].includes(t)) {
            const sp = C.entity(d, 'province', sel);
            if (sp && sp.country != null && C.humanAt(d, 'country', x, y) !== sp.country)
                return ['不在本国境内，涂不上', 0];
        }
        if (t === 'annexProvince') {
            const p = C.entity(d, 'province', C.humanAt(d, 'province', x, y));
            return p && p.country !== sel ? ['吞并整省 · ' + p.name, 1] : [p ? '本国省份 · ' + p.name : '这里尚未划省', 0];
        }
        if (t === 'annex')
            return own && v !== sel ? ['吞并 · ' + nm, 1] : own ? [nm + '（吞并方）', 0] : ['无主之地', 0];
        if (['paint', 'lasso', 'fill'].includes(t) && sel != null) {
            if (S.fillOnly && v !== -1)
                return [nm + ' · 保留（只填空白）', 0];
            return v === sel ? [nm + '（本' + (lay === 'country' ? '国' : '省') + '）', 0] : own ? [(lay === 'country' ? '夺取 · ' : '改划 · ') + nm, 1] : [nm + ' · 可划入', 0];
        }
        if (t === 'erase')
            return own ? [v === sel ? '擦除所选 · ' + nm : nm + ' · 保留（未选中）', v === sel ? 1 : 0] : null;
        return [nm, 0];
    }
    const roadPaths = new WeakMap();
    function drawRoad(road, px, left, right, selected = false, endpoint) {
        const pts = road.pts, widthInCells = doc().W;
        let cached = roadPaths.get(pts);
        if (endpoint || !cached || cached.width !== widthInCells || cached.length !== pts.length) {
            const path = new Path2D();
            G.MapView.traceLine(path, pts, widthInCells, endpoint);
            cached = { path, width: widthInCells, length: pts.length };
            if (!endpoint)
                roadPaths.set(pts, cached);
        }
        const styles = ROAD_STYLE[road.kind];
        const [color, width] = styles[road.cls] || styles.regional;
        ctx.setLineDash(road.kind === 'water' || road.needsRebuild ? [4 * px, 3 * px] : []);
        const path = cached.path;
        for (const k of G.MapView.lineCopies(widthInCells, path.west, path.east, left, right)) {
            ctx.save();
            ctx.translate(k * widthInCells, 0);
            if (selected) {
                ctx.strokeStyle = '#fff9e8';
                ctx.lineWidth = (width + 4) * px;
                ctx.stroke(path);
            }
            ctx.strokeStyle = color;
            ctx.lineWidth = (width + (selected ? 1.2 : 0)) * px;
            ctx.stroke(path);
            ctx.restore();
        }
        ctx.setLineDash([]);
    }
    function drawRoadOverlay(p, road, draft) {
        const W = doc().W, s = p.s * dpr, px = 1 / p.s;
        const hover = draft && (S.roadHover || (S.hover && { x: S.hover[0], y: S.hover[1] }));
        const end = hover && [hover.x, hover.y];
        const index = S.roadGesture?.node ?? S.roadNode;
        const knots = draft ? road.pts : C.roadKnots(road);
        const handles = draft ? [0] : visibleRoadNodes(road, index);
        const margin = 6 * px, first = Math.floor((-p.x0 / p.s - margin) / W);
        const last = Math.floor(((ui.cv.width / dpr - p.x0) / p.s + margin) / W);
        ctx.save();
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.setTransform(s, 0, 0, s, p.x0 * dpr, p.y0 * dpr);
        drawRoad(road, px, -p.x0 * px - margin, (ui.cv.width / dpr - p.x0) * px + margin, true, end);
        for (let k = first; k <= last; k++) {
            ctx.setTransform(s, 0, 0, s, p.x0 * dpr + k * W * s, p.y0 * dpr);
            for (const i of handles) {
                const x = ((knots[i * 2] % W) + W) % W, y = knots[i * 2 + 1];
                const active = !draft && i === index, radius = (active ? 5 : 4) * px;
                ctx.fillStyle = active ? '#17616a' : '#fff9e8';
                ctx.strokeStyle = active ? '#fff9e8' : '#795528';
                ctx.lineWidth = 1.5 * px;
                ctx.beginPath();
                if (i === 0 || i === knots.length / 2 - 1)
                    ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
                else
                    ctx.arc(x, y, radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
    }
    function drawCursor() {
        const p = vp();
        if (S.step === 'roads' && !S.compare && !S.ro && S.ov.roads) {
            const draft = S.draft || S.roadGesture?.start;
            const road = draft || S.roadGesture?.preview || (S.tool === 'select' && editingRoad(doc().roads.find(r => r.id === S.road)));
            if (road && !road.needsRebuild)
                drawRoadOverlay(p, road, !!draft);
        }
        if (S.step === 'water' && !S.compare && !S.ro)
            drawRiverOverlay(p);
        if (!S.hover)
            return;
        const [x, y] = S.hover, b = brush(), cl = Math.max(0.05, Math.cos((90 - (y / doc().H) * 180) * Math.PI / 180));
        const sx = (p.x0 + x * p.s) * dpr, sy = (p.y0 + y * p.s) * dpr, isB = BRUSH_TOOLS.includes(S.tool), rx = isB ? Math.min(doc().W / 3, b.size / cl) * p.s * dpr : 6 * dpr, ry = b.size * p.s * dpr;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const tag = !S.stroke && !S.lasso && ownerTag(x, y);
        if (tag) {
            ctx.font = `600 ${13 * dpr}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            const tw = ctx.measureText(tag[0]).width, w = tw + 16 * dpr, gap = rx + 10 * dpr;
            const bx = clamp(sx > ui.cv.width / 2 ? sx - gap - w : sx + gap, 0, Math.max(0, ui.cv.width - w));
            const bh = 22 * dpr, by = clamp(sy - bh / 2, 0, ui.cv.height - bh);
            ctx.fillStyle = tag[1] ? 'rgba(122,31,18,.92)' : 'rgba(251,246,234,.94)';
            ctx.strokeStyle = 'rgba(122,90,40,.5)';
            ctx.lineWidth = 1 * dpr;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(bx, by, tw + 16 * dpr, bh, 6 * dpr) : ctx.rect(bx, by, tw + 16 * dpr, bh);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = tag[1] ? '#fbf3e0' : '#2c241a';
            ctx.fillText(tag[0], bx + 8 * dpr, by + bh / 2 + 0.5 * dpr);
        }
        if (S.step === 'roads' && S.roadHover && ['road', 'waterway'].includes(S.tool)) {
            const h = S.roadHover, hx = h.x + Math.round((x - h.x) / doc().W) * doc().W, tx = (p.x0 + hx * p.s) * dpr, ty = (p.y0 + h.y * p.s) * dpr;
            ctx.beginPath();
            ctx.arc(tx, ty, 5 * dpr, 0, 2 * Math.PI);
            ctx.fillStyle = '#fff9e8';
            ctx.fill();
            ctx.lineWidth = 2 * dpr;
            ctx.strokeStyle = '#b0331d';
            ctx.stroke();
            ctx.font = `600 ${12 * dpr}px "Noto Serif SC", serif`;
            ctx.textBaseline = 'middle';
            const label = h.city ? '连接城市' : '连接道路', tw = ctx.measureText(label).width;
            ctx.fillStyle = 'rgba(251,246,234,.96)';
            ctx.fillRect(tx + 8 * dpr, ty - 10 * dpr, tw + 10 * dpr, 20 * dpr);
            ctx.fillStyle = '#7a1f12';
            ctx.fillText(label, tx + 13 * dpr, ty);
        }
        if (!isB)
            return;
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = 'rgba(255,255,255,.95)';
        ctx.beginPath();
        const fineCursor = b.size < 1;
        if (fineCursor) {
            const r = Math.max(1.5 * dpr, b.size * p.s * dpr), g = r + 4 * dpr, L = 7 * dpr;
            ctx.arc(sx, sy, r, 0, 7);
            ctx.moveTo(sx - g - L, sy);
            ctx.lineTo(sx - g, sy);
            ctx.moveTo(sx + g, sy);
            ctx.lineTo(sx + g + L, sy);
            ctx.moveTo(sx, sy - g - L);
            ctx.lineTo(sx, sy - g);
            ctx.moveTo(sx, sy + g);
            ctx.lineTo(sx, sy + g + L);
        }
        else
            ctx.ellipse(sx, sy, rx, ry, 0, 0, 7);
        ctx.stroke();
        ctx.lineWidth = 1 * dpr;
        ctx.strokeStyle = 'rgba(15,52,57,.85)';
        ctx.stroke();
        if (['raise', 'lower', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'smooth', 'eraseT'].includes(S.tool)) {
            ctx.setLineDash([3 * dpr, 3 * dpr]);
            ctx.beginPath();
            ctx.ellipse(sx, sy, rx * 0.5, ry * 0.5, 0, 0, 7);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
    // ---------- 指针 ----------
    const ptrs = new Map();
    let panning = null, pinch = null, dragCity = null, provinceTap = null;
    function editingRoad(road) {
        if (!road)
            return null;
        const d = doc(), cache = S.roadView;
        if (cache && cache.road === road && cache.pts === road.pts && cache.knots === road.knots &&
            cache.roads === d.roads && cache.count === d.roads.length)
            return cache.view;
        const view = C.roadEditView(d, road);
        S.roadView = { road, pts: road.pts, knots: road.knots, roads: d.roads, count: d.roads.length, view };
        return view;
    }
    function lockedRoadNode(road, node) {
        const view = editingRoad(road);
        S.roadView.locks ??= C.roadNodeLocks(doc(), view);
        return S.roadView.locks.has(node);
    }
    function visibleRoadNodes(road, selected) {
        const knots = C.roadKnots(road), W = doc().W, p = vp(), last = knots.length / 2 - 1;
        const center = (S.vw / 2 - p.x0) / p.s, occupied = new Set(), indices = [];
        function include(i, priority) {
            const x = knots[i * 2], y = knots[i * 2 + 1];
            const sx = p.x0 + (x + Math.round((center - x) / W) * W) * p.s, sy = p.y0 + y * p.s;
            if (sx < -12 || sx > S.vw + 12 || sy < -12 || sy > S.vh + 12)
                return;
            const cell = Math.floor(sx / 12) + ',' + Math.floor(sy / 12);
            if (priority || !occupied.has(cell)) {
                occupied.add(cell);
                indices.push(i);
            }
        }
        include(0, true);
        include(last, true);
        if (selected > 0 && selected < last)
            include(selected, true);
        for (let i = 1; i < last; i++)
            if (i !== selected)
                include(i, false);
        return indices;
    }
    function roadPoint(d, snap, x, y, reference) {
        let px = snap ? snap.x : +x.toFixed(2);
        if (reference != null)
            px += Math.round((reference - px) / d.W) * d.W;
        else if (px < 0 || px >= d.W)
            px -= Math.floor(px / d.W) * d.W;
        return [px, snap ? snap.y : clamp(+y.toFixed(2), 0, d.H - .01)];
    }
    function beginRoadGesture(e, x, y, kind) {
        const d = doc(), previous = S.draft;
        const gesture = {
            pointerId: e.pointerId, tool: S.tool, previous, selection: S.road,
            sx: e.offsetX, sy: e.offsetY, x, y, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: false
        };
        if (kind) {
            const snap = roadTarget(x, y, kind, e.pointerType);
            gesture.start = previous || {
                kind, cls: S.roadGrade[kind], pts: roadPoint(d, snap, x, y), a: snap?.city?.id ?? null,
                b: null, junctions: snap?.roadId != null ? [snap] : []
            };
        }
        else {
            gesture.road = d.roads.find(r => r.id === S.road);
            const radius = roadSnapRadius(e.pointerType);
            if (gesture.road && !gesture.road.needsRebuild) {
                gesture.base = editingRoad(gesture.road);
                const knots = C.roadKnots(gesture.base);
                let best = radius;
                for (const i of visibleRoadNodes(gesture.base, S.roadNode)) {
                    const dx = knots[i * 2] - x, dy = knots[i * 2 + 1] - y;
                    const distance = Math.hypot(dx - Math.round(dx / d.W) * d.W, dy);
                    if (distance < best) {
                        gesture.node = i;
                        best = distance;
                    }
                }
                if (gesture.node != null)
                    gesture.locked = lockedRoadNode(gesture.road, gesture.node);
                else
                    gesture.hit = C.projectRoad(d, gesture.base, x, y, radius);
            }
            if (gesture.node == null && !gesture.hit)
                gesture.pick = C.roadSnap(d, x, y, null, radius)?.roadId ?? null;
        }
        S.hover = [x, y];
        S.roadGesture = gesture;
        draw(true);
    }
    function cancelRoadGesture() {
        if (!S?.roadGesture)
            return;
        S.roadGesture = null;
        S.roadHover = null;
        draw(true);
    }
    function currentRoadGesture(g) {
        return S.step === 'roads' && S.tool === g.tool && !S.ro && !S.compare && !S.busy &&
            S.road === g.selection && S.draft === g.previous && (!g.road || doc().roads.find(r => r.id === g.selection) === g.road);
    }
    function prepareRoadNode(g) {
        if (g.preview || g.locked || !g.road || (g.node == null && !g.hit))
            return;
        if (g.hit) {
            const inserted = { ...g.base };
            const index = C.insertRoadNode(inserted, g.hit);
            if (index >= 0) {
                g.base = inserted;
                g.node = index;
            }
            else {
                // Dense roads can have a real node hidden between two visible handles.
                const at = C.roadKnotInsert(g.base, g.hit), k = C.roadKnots(g.base);
                const dist = i => Math.hypot(k[2 * i] - (g.hit.x - g.hit.shift), k[2 * i + 1] - g.hit.y);
                g.node = dist(at - 1) < dist(at) ? at - 1 : at;
                g.hit = null;
                g.locked = lockedRoadNode(g.road, g.node);
                if (!g.moved || g.locked)
                    return;
            }
        }
        g.preview = { ...g.base, knots: C.roadKnots(g.base).slice() };
        g.originX = g.preview.knots[g.node * 2];
        g.originY = g.preview.knots[g.node * 2 + 1];
    }
    function moveRoadGesture(g, e, x, y) {
        if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < g.tolerance)
            return;
        g.moved = true;
        if (g.start || y < 0 || y >= doc().H)
            return;
        prepareRoadNode(g);
        if (!g.preview)
            return;
        const k = g.node * 2, knots = g.preview.knots;
        const [nx, ny] = x === g.x && y === g.y ? [g.originX, g.originY] :
            roadPoint(doc(), null, g.originX + x - g.x, g.originY + y - g.y, g.originX);
        if (nx === knots[k] && ny === knots[k + 1])
            return;
        if (nx === knots[k - 2] && ny === knots[k - 1] || nx === knots[k + 2] && ny === knots[k + 3])
            return;
        knots[k] = nx;
        knots[k + 1] = ny;
        g.preview.pts = C.reshapeRoad(g.base, knots, doc().H);
    }
    function completeRoadGesture(g, e) {
        const d = doc(), [x, y] = toCell(e.offsetX, e.offsetY);
        const outside = e.offsetX < 0 || e.offsetX >= S.vw || e.offsetY < 0 || e.offsetY >= S.vh;
        if (e.type !== 'pointerup' || outside || y < 0 || y >= d.H || !currentRoadGesture(g)) {
            cancelRoadGesture();
            return;
        }
        moveRoadGesture(g, e, x, y);
        S.roadGesture = null;
        if (g.start) {
            if (g.previous || g.moved) {
                const snap = roadTarget(x, y, g.start.kind, e.pointerType);
                const [nx, ny] = roadPoint(d, snap, x, y, g.start.pts[0]);
                if (Math.hypot(nx - g.start.pts[0], ny - g.start.pts[1]) < 1e-7) {
                    draw(true);
                    return;
                }
                g.start.pts.push(nx, ny);
                g.start.b = snap?.city?.id ?? null;
                if (snap?.roadId != null)
                    g.start.junctions.push(snap);
                S.draft = g.start;
                finishDraft();
            }
            else {
                S.draft = g.start;
                S.road = null;
                S.roadNode = null;
                renderPanel();
                draw();
            }
            return;
        }
        if (g.hit && !g.moved)
            prepareRoadNode(g);
        if (g.preview) {
            commitRoadShape(g.road, g.preview.knots, g.node, g.preview.pts);
            return;
        }
        if (g.node != null) {
            S.roadNode = g.node;
            renderPanel();
            draw(true);
            if (g.locked)
                hint('此节点连接城市或其他道路，位置固定');
        }
        else if (!g.moved && !g.hit) {
            S.road = g.pick;
            S.roadNode = null;
            if (g.pick != null && !matchMedia('(max-width: 980px)').matches) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
            renderPanel();
            draw();
            if (S.panelOpen)
                $('stPanel').scrollTop = 0;
        }
    }
    function commitRoadShape(road, nextKnots, selectedIndex, points) {
        const d = doc();
        if (!road || road.needsRebuild || d.roads.find(r => r.id === S.road) !== road || nextKnots.length < 4)
            return;
        S.roadNode = selectedIndex;
        const view = editingRoad(road), prev = C.roadKnots(view);
        if (prev.length === nextKnots.length && prev.every((v, i) => v === nextKnots[i])) {
            renderPanel();
            draw(true);
            return;
        }
        const ids = new Set([road.id]), layer = road.kind === 'water' ? 'waterways' : 'roads';
        const before = C.snapshotRoadEdit(d, ids, layer);
        road.pts = points || C.reshapeRoad(view, nextKnots, d.H);
        road.knots = nextKnots;
        if (road.src !== 'manual')
            road.src = 'edited';
        C.touch(d, layer);
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
    }
    function cityLand(d, x, y) { const h = C.humanView(d); return y >= 0 && y < d.H && !!h.land[C.cellOf(h, x * 2, y * 2)]; }
    function recordRegionEdit(d, rec) {
        if (rec.layer === 'province') {
            const ids = new Set(rec.before);
            for (const id of rec.after)
                ids.add(id);
            let before;
            if (C.ensureProvinceSeats(d, ids, d._seatScores, () => { before = C.snapshotProvinceCities(d); })) {
                rec.provinceCities = { before, after: C.snapshotProvinceCities(d) };
            }
        }
        push(rec);
    }
    function placeCity(d, x, y) {
        const cell = C.cellOf(d, x, y), coastal = d.terrain[cell] > 0 && C.isCoastal(d, cell, S.A);
        const name = C.placeNamer(d)(coastal ? 'port' : 'city', x, y);
        const city = { id: C.nextId(d), name, x, y, size: 'city', pop: C.CITY_POPULATION.city,
            type: coastal ? 'port' : 'market', capital: false, src: 'manual' };
        d.cities.push(city);
        C.assignCapitals(d);
        C.touch(d, 'cities');
        return city;
    }
    function cancelCityDrag() { if (!dragCity)
        return; dragCity.c.x = dragCity.x; dragCity.c.y = dragCity.y; dragCity = null; draw(); }
    function pickProvinceAt(d, x, y, radius) {
        const city = S.ov.cities && cityAt(x, y, radius);
        if (city && showProvinceCity(city.id))
            return;
        const id = displayedHumanAt('province', x, y), province = id >= 0 && C.entity(d, 'province', id);
        const country = province ? province.country : C.humanAt(d, 'country', x, y);
        S.city = null;
        S.tool = 'pick';
        S.sel.province = province ? province.id : null;
        S.provCountry = S.sel.country = C.entity(d, 'country', country)?.id ?? null;
        S.panelOpen = true;
        renderAll();
        if (province)
            $('stPanel').scrollTop = 0;
        if (!province)
            hint(country >= 0 ? '这里还没有省份：选择省份后染色，或补全空白' : '这里没有省份');
    }
    function placeProvinceCity(d, tool, x, y, radius) {
        const province = C.entity(d, 'province', S.sel.province);
        if (tool === 'placeSeat' && !province) {
            hint('请先选择省份');
            return;
        }
        const existing = tool === 'placeCity' ? cityAt(x, y, radius) : cityAt(x, y, radius, city => {
            const a = C.cityAffiliation(d, city);
            return a.province === province.id && a.country === province.country;
        });
        const px = +wrapX(x).toFixed(2) % d.W, py = +y.toFixed(2);
        if (!existing) {
            if (cityAt(x, y, radius)) {
                hint('这座城市不属于选中的省份');
                return;
            }
            const inside = (cx, cy) => cityLand(d, cx, cy) && (tool === 'placeCity' || C.humanAt(d, 'province', cx, cy) === province.id && C.humanAt(d, 'country', cx, cy) === province.country);
            if (!inside(x, y) || !inside(px, py)) {
                hint(tool === 'placeCity' ? '城市必须放在陆地上' : '请点选中省份境内的陆地');
                return;
            }
        }
        const editSeat = tool === 'placeSeat' && (!existing || province.seat !== existing.id);
        const before = !existing || editSeat ? C.snapshotProvinceCities(d) : null;
        const city = existing || placeCity(d, px, py);
        if (editSeat)
            setProvinceSeat(d, province, city.id);
        if (before) {
            push({ type: 'provinceCity', before, after: C.snapshotProvinceCities(d) });
            changed('objects');
        }
        showProvinceCity(city.id, tool === 'placeCity' ? 'placeCity' : 'citySelect');
        hint(tool === 'placeSeat' ? '已将「' + city.name + '」设为治所' : (existing ? '已选中「' : '已新建「') + city.name + '」');
    }
    function tapMoved(tap, e) {
        return Math.hypot(e.offsetX - tap.sx, e.offsetY - tap.sy) >= tap.tolerance;
    }
    function onDown(e) {
        if (ptrs.size >= 2)
            return;
        ui.cv.setPointerCapture(e.pointerId);
        ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (ptrs.size === 2) {
            cancelStroke();
            cancelCityDrag();
            cancelRoadGesture();
            provinceTap = null;
            panning = null;
            S.lasso = null;
            S.riverGesture = null;
            const [a, b] = [...ptrs.values()];
            pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        if (e.button === 1 || e.button === 2 || S.tool === 'pan' || S.space) {
            panning = { x: e.offsetX, y: e.offsetY };
            return;
        }
        if (S.busy || S.ro)
            return;
        const d = doc(), t = S.tool, layer = curLayer();
        if (y < 0 || y >= d.H)
            return;
        if (['paint', 'erase', 'lasso', 'fill', 'annex', 'annexProvince'].includes(t) && (layer === 'province' || layer === 'country' && d.provinces.length) && !seatScoresReady(d)) {
            prepareSeatScores(d).then(ready => { if (ready && on)
                hint('治所选址已就绪，可以画界'); });
            return;
        }
        if (S.compare)
            setCompare(false);
        if (S.terrainPreview && !GEO_STEPS.includes(S.step) && app.map.texDataKey !== app.map.texKey) {
            toast('地形底图正在绘制…');
            return;
        }
        if (t === 'riverDraw' || t === 'riverCut') {
            S.riverGesture = { pointerId: e.pointerId, pointerType: e.pointerType, kind: t === 'riverCut' ? 'cut' : 'draw', pts: [x, y], sx: e.offsetX, sy: e.offsetY, tolerance: e.pointerType === 'touch' ? 8 : 4, moved: t === 'riverCut' };
            draw();
            return;
        }
        if (t === 'riverEdit') {
            const field = document.activeElement;
            if (field?.matches('[data-river-width=segment]')) field.blur();
            beginRiverEdit(e, x, y);
            return;
        }
        if (t === 'riverErase') {
            const hit = riverAt(d, x, y);
            if (hit && S.riverSel?.id === hit.id)
                S.riverSel = null;
            if (hit)
                setRivers(d, d.rivers.filter(r => r !== hit), hit.k === 'cut' ? '已删除一处截断：重新预览水系后下游恢复' : '已删除一条手绘河道：重新预览水系后恢复原来的流向');
            else
                hint('点手绘河道或截断处的笔迹即可删除；推演出的河流请用“截断河流”');
            return;
        }
        if (['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'eraseT'].includes(t)) {
            S.stroke = C.beginStroke(d, t, brush(), terrainBase());
            if (S.stroke.lockCoast && S.lakePreviewRev === d.terrainRev)
                S.stroke.knownLakes = S.lakePreview?.lake || null;
            if (t === 'eraseT') {
                const original = d.generatedElevation ? null : S.baseDoc;
                S.stroke.fineRef = original?.fineOutline;
                S.stroke.ref = eraserRef();
                S.stroke.coastRef = original?.coastStrength;
                S.stroke.reliefRef = original?.reliefStrength;
                S.stroke.preciseRef = original?.preciseOutline;
                S.stroke.preciseHeightRef = original?.preciseHeight;
                S.stroke.preciseOriginRef = original?.preciseOrigin;
            }
            C.strokeTo(d, S.stroke, x, y);
            growBox(x, y);
            growLiveBox(x, y, null);
            S.baseDirty = true;
            draw();
            return;
        }
        if (t === 'paint' || t === 'erase') {
            const val = t === 'erase' ? -1 : S.sel[layer];
            if (!C.entity(d, layer, S.sel[layer])) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            if (layer === 'country')
                S.cBefore = C.snapshotState(d, COUNTRY_PARTS);
            S.stroke = C.beginLabel(d, layer, val, { ...brush(), ...labelOptions() });
            C.labelTo(d, S.stroke, x, y);
            S.dirtyBox = null;
            growBox(x, y);
            S.labelDirty = true;
            draw();
            return;
        }
        if (t === 'lasso' || t === 'lassoLand' || t === 'lassoSea') {
            if (t === 'lasso' && S.sel[layer] == null) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            S.lasso = [x, y];
            return;
        }
        if (t === 'fill') {
            const val = S.sel[layer];
            if (val == null) {
                hint('先在右侧选中或新建一个' + C.LAYER_NAME[layer]);
                return;
            }
            const cb = layer === 'country' ? C.snapshotState(d, COUNTRY_PARTS) : null, rec = C.fill(d, layer, val, ...visibleSeed(layer, wrapX(x), y), labelOptions());
            if (rec) {
                if (cb)
                    countryDone(cb, rec.moved, val, rec.idx);
                else
                    recordRegionEdit(d, rec);
                changed('label', null, rec);
            }
            return;
        }
        if (t === 'annex' || t === 'annexProvince') {
            const A = S.sel.country, v = displayedHumanAt('country', x, y);
            if (A == null) {
                hint('先在右侧国家列表里选中吞并方（由哪个国家来吞并）');
                return;
            }
            if (!C.humanView(d).land[C.cellOf(C.humanView(d), x * 2, y * 2)])
                return;
            if (v < 0) {
                hint('这里是无主之地：用染色或圈地把它划进来');
                return;
            }
            if (v === A) {
                hint('这里已经是本国领土：点别国的土地');
                return;
            }
            const province = t === 'annexProvince' ? C.entity(d, 'province', C.humanAt(d, 'province', ...visibleSeed('country', x, y))) : null;
            if (t === 'annexProvince' && (!province || province.country !== v)) {
                hint('请点另一国已划定的省份');
                return;
            }
            annex(A, v, province).catch(err => toast('吞并失败：' + err.message));
            return;
        }
        if (layer === 'province' && ['pick', 'citySelect', 'placeSeat', 'placeCity'].includes(t)) {
            const touch = e.pointerType === 'touch', radius = cityPickRadius(e.pointerType);
            const hit = t === 'citySelect' && S.ov.cities && cityAt(x, y, radius);
            const a = hit && C.cityAffiliation(d, hit);
            if (hit) {
                dragCity = { c: hit, before: null, province: a.province >= 0 ? a.province : null, country: a.country, pointerId: e.pointerId, sx: e.offsetX, sy: e.offsetY, startX: x, startY: y, x: hit.x, y: hit.y, tolerance: touch ? 8 : 4, moved: false };
            }
            else {
                provinceTap = { session: S, tool: t, province: S.sel.province, pointerId: e.pointerId, sx: e.offsetX, sy: e.offsetY, radius, tolerance: touch ? 8 : 4 };
            }
            return;
        }
        if (t === 'pick') {
            const v = displayedHumanAt(layer, x, y);
            if (layer === 'language' && v < 0) {
                const parent = displayedHumanAt('culture', x, y);
                if (parent >= 0) {
                    selectMapEntity(d, 'culture', parent);
                    S.panelOpen = true;
                    renderAll();
                }
                return;
            }
            if (v >= 0) {
                selectMapEntity(d, layer, v);
                S.panelOpen = true;
                renderAll();
                $('stPanel').scrollTop = 0;
            }
            return;
        }
        if (t === 'origin') {
            const e2 = S.sel[layer] != null ? C.entity(d, layer, S.sel[layer]) : null;
            if (!e2) {
                hint('先在右侧选中一个条目');
                return;
            }
            if (C.humanAt(d, layer, x, y) !== e2.id) {
                hint('请在所选' + C.LAYER_NAME[layer] + '的陆地区域内指定发源地');
                return;
            }
            const before = C.snapshotState(d, [layer]);
            e2.origin = [+wrapX(x).toFixed(2), +y.toFixed(2)];
            if (e2.src === 'auto')
                e2.src = 'edited';
            C.touch(d, layer);
            push({ type: 'state', before, after: C.snapshotState(d, [layer]) });
            changed('table');
            return;
        }
        if (S.step === 'roads' && (t === 'select' || roadKind(t)))
            beginRoadGesture(e, x, y, roadKind(t));
    }
    function onMove(e) {
        if (!S)
            return;
        const prev = ptrs.get(e.pointerId);
        if (ptrs.size && !prev)
            return;
        if (prev)
            ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (provinceTap && provinceTap.pointerId === e.pointerId && tapMoved(provinceTap, e))
            provinceTap = null;
        if (pinch && ptrs.size === 2) {
            const [a, b] = [...ptrs.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            pan(c[0] - pinch.c[0], c[1] - pinch.c[1]);
            if (pinch.d > 0 && dd > 0)
                zoomAt(dd / pinch.d, c[0], c[1]);
            pinch = { d: dd, c };
            return;
        }
        if (panning) {
            pan(e.offsetX - panning.x, e.offsetY - panning.y);
            panning = { x: e.offsetX, y: e.offsetY };
            return;
        }
        const [x, y] = toCell(e.offsetX, e.offsetY);
        S.hover = [x, y];
        S.hoverType = e.pointerType;
        const d = doc();
        const kind = S.step === 'roads' ? roadKind(S.tool) : null;
        if (S.roadGesture?.pointerId === e.pointerId) {
            const g = S.roadGesture;
            if (!currentRoadGesture(g)) {
                cancelRoadGesture();
                return;
            }
            moveRoadGesture(g, e, x, y);
            S.roadHover = g.start && y >= 0 && y < d.H ? roadTarget(x, y, g.start.kind, e.pointerType) : null;
            draw(true);
            return;
        }
        S.roadHover = kind && !S.busy && !S.ro && !S.compare && y >= 0 && y < d.H ? roadTarget(x, y, kind, e.pointerType) : null;
        if (S.riverDraft && S.tool === 'riverDraw' && !S.riverGesture)
            draw(true);
        if (S.riverGesture && S.riverGesture.pointerId === e.pointerId) {
            const g = S.riverGesture;
            if (g.kind === 'edit') {
                moveRiverEdit(g, e, x, y);
                return;
            }
            if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) >= g.tolerance)
                g.moved = true;
            const lx = g.pts[g.pts.length - 2], ly = g.pts[g.pts.length - 1];
            if (Math.hypot(x - lx, y - ly) >= 0.3) {
                g.pts.push(x, clamp(y, 0, d.H - 0.001));
                draw();
            }
            return;
        }
        if (S.stroke && S.stroke.kind === 'terrain') {
            const last = S.stroke.last;
            C.strokeTo(d, S.stroke, x, y);
            if (!S.stroke.liveRect) {
                draw(true);
                return;
            }
            growBox(x, y, last);
            growLiveBox(x, y, last);
            S.baseDirty = true;
            draw();
            return;
        }
        if (S.stroke && S.stroke.kind === 'label') {
            const last = S.stroke.last;
            C.labelTo(d, S.stroke, x, y);
            growBox(x, y, last);
            S.labelDirty = true;
            draw();
            return;
        }
        if (S.lasso) {
            S.lasso.push(x, y);
            draw();
            return;
        }
        if (dragCity && dragCity.pointerId === e.pointerId) {
            const g = dragCity;
            if (!g.moved && Math.hypot(e.offsetX - g.sx, e.offsetY - g.sy) < (g.tolerance ?? 4))
                return;
            if (!g.moved)
                g.before = C.snapshotCityMoves(d, [g.c]);
            g.moved = true;
            const nx = +wrapX(g.x + x - g.startX).toFixed(2) % d.W, ny = +clamp(g.y + y - g.startY, 0, d.H - 0.01).toFixed(2);
            if (!cityLand(d, nx, ny)) {
                hint('城市必须放在陆地上');
                return;
            }
            g.c.x = nx;
            g.c.y = ny;
            draw();
            return;
        }
        hoverInfo(x, y);
        draw(true);
    }
    async function onUp(e) {
        if (!ptrs.has(e.pointerId))
            return;
        if (dragCity && dragCity.pointerId === e.pointerId) {
            if (e.type === 'pointercancel')
                cancelCityDrag();
            else
                onMove(e);
        }
        ptrs.delete(e.pointerId);
        if (pinch) {
            if (ptrs.size < 2)
                pinch = null;
            return;
        }
        if (panning) {
            panning = null;
            return;
        }
        if (S.roadGesture && S.roadGesture.pointerId === e.pointerId) {
            completeRoadGesture(S.roadGesture, e);
            return;
        }
        if (S.riverGesture && S.riverGesture.pointerId === e.pointerId) {
            const g = S.riverGesture;
            S.riverGesture = null;
            if (g.kind === 'edit') {
                if (!S.busy)
                    completeRiverEdit(g, e);
                else
                    draw();
                return;
            }
            if (e.type === 'pointerup' && !S.busy) {
                if (g.kind === 'draw' && !g.moved)
                    riverDraftTap(g.pts[0], g.pts[1], e.pointerType);
                else {
                    const [x, y] = toCell(e.offsetX, e.offsetY), lx = g.pts[g.pts.length - 2], ly = g.pts[g.pts.length - 1];
                    if (Math.hypot(x - lx, y - ly) >= 0.1)
                        g.pts.push(x, clamp(y, 0, doc().H - 0.001));
                    if (g.kind === 'cut')
                        commitRiverGesture(g);
                    else
                        commitRiverStroke(g);
                }
            }
            draw();
            return;
        }
        if (provinceTap && provinceTap.pointerId === e.pointerId) {
            const tap = provinceTap;
            provinceTap = null;
            if (e.type !== 'pointerup' || tapMoved(tap, e) || S !== tap.session || S.busy || S.ro || S.compare || S.step !== 'province' || S.tool !== tap.tool || S.sel.province !== tap.province)
                return;
            const [x, y] = toCell(e.offsetX, e.offsetY), d = doc();
            if (y < 0 || y >= d.H)
                return;
            if (tap.tool === 'pick' || tap.tool === 'citySelect')
                pickProvinceAt(d, x, y, tap.radius);
            else
                placeProvinceCity(d, tap.tool, x, y, tap.radius);
            return;
        }
        if (e.type === 'pointercancel') {
            S.lasso = null;
            cancelStroke();
            draw();
            return;
        }
        const d = doc();
        if (S.stroke) {
            const st = S.stroke, [x, y] = toCell(e.offsetX, e.offsetY), last = st.last;
            // pointerup 可能早于最后一个 pointermove；补上松开点及其整段预览。
            if (e.type === 'pointerup' && last && (x !== last[0] || y !== last[1])) {
                if (st.kind === 'terrain') {
                    C.strokeTo(d, st, x, y);
                    growBox(x, y, last);
                    growLiveBox(x, y, last);
                    S.baseDirty = true;
                }
                else {
                    C.labelTo(d, st, x, y);
                    growBox(x, y, last);
                    S.labelDirty = true;
                }
            }
            S.stroke = null;
            if (st.kind === 'terrain') {
                const rec = C.endStroke(d, st);
                if (rec) {
                    push(rec);
                    d.terrainRev++;
                    changed('terrain', rec.rect, rec);
                }
                else {
                    if (S.analysisRev !== d.terrainRev)
                        scheduleAnalysis();
                    if (S.liveBox)
                        scheduleCoast();
                    if (S.lakePreviewRev !== d.terrainRev)
                        scheduleLakePreview(S);
                }
            }
            else {
                const rec = C.endLabel(d, st), cb = S.cBefore;
                S.cBefore = null;
                if (st.blocked)
                    hint('省份只能画在所属国家境内：越过国界的部分没有涂上。');
                if (rec) {
                    if (st.layer === 'country' && cb)
                        countryDone(cb, rec.moved, st.value, rec.idx);
                    else
                        recordRegionEdit(d, rec);
                    changed('label', null, rec);
                }
                else {
                    S.labelDirty = true;
                    draw();
                }
            }
            return;
        }
        if (S.lasso) {
            const pts = S.lasso;
            S.lasso = null;
            const t = S.tool;
            if (t === 'lassoLand' || t === 'lassoSea') {
                const before = C.snapshotState(d, ['terrain']);
                if (lassoTerrain(pts, t === 'lassoLand')) {
                    d.terrainRev++;
                    C.touch(d, 'terrain');
                    push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
                    changed('terrain');
                }
            }
            else {
                const layer = curLayer(), cb = layer === 'country' ? C.snapshotState(d, COUNTRY_PARTS) : null, rec = C.lasso(d, layer, S.sel[layer], pts, labelOptions());
                if (rec) {
                    if (cb)
                        countryDone(cb, rec.moved, S.sel[layer], rec.idx);
                    else
                        recordRegionEdit(d, rec);
                    changed('label', null, rec);
                }
            }
            draw();
            return;
        }
        if (dragCity && dragCity.pointerId === e.pointerId) {
            const g = dragCity;
            dragCity = null;
            if (!g.moved) {
                showProvinceCity(g.c.id);
                return;
            }
            if (g.moved && (g.c.x !== g.x || g.c.y !== g.y)) {
                const to = C.cityAffiliation(d, g.c).province;
                const ids = [g.province, to].filter(id => id != null && id >= 0);
                if (ids.length && to !== g.province && !seatScoresReady(d)) {
                    const end = [g.c.x, g.c.y];
                    g.c.x = g.x;
                    g.c.y = g.y;
                    if (!await prepareSeatScores(d)) {
                        draw();
                        return;
                    }
                    [g.c.x, g.c.y] = end;
                }
                const seats = () => d.provinces.filter(p => ids.includes(p.id)).map(p => ({ id: p.id, seat: p.seat, autoSeat: p.autoSeat }));
                if (to !== g.province)
                    g.before.seats = seats();
                const stale = C.finishCityMoves(d, [g.c]);
                if (g.before.seats)
                    C.ensureProvinceSeats(d, ids);
                const after = C.snapshotCityMoves(d, [g.c]);
                if (g.before.seats)
                    after.seats = seats();
                push({ type: 'cityMove', before: g.before, after });
                showProvinceCity(g.c.id);
                changed('objects');
                if (stale)
                    hint('城市已移动：' + stale + ' 条自动路线需要按现有城市重算。');
            }
        }
    }
    // 覆盖事件之间插值过的整段笔迹，并按整段最靠近极点的纬度留出足迹和晕渲余量。
    function growBox(x, y, last) {
        const d = doc(), b = brush(), footprint = S.stroke?.kind === 'terrain' && S.stroke.liveRect;
        if (footprint) {
            const nb = [footprint[0] - 3, footprint[1] - 3, footprint[2] + 4, footprint[3] + 4], o = S.dirtyBox;
            S.dirtyBox = o ? [Math.min(o[0], nb[0]), Math.min(o[1], nb[1]), Math.max(o[2], nb[2]), Math.max(o[3], nb[3])] : nb;
            return;
        }
        const lx = last ? last[0] : x, ly = last ? last[1] : y, ry = b.size * (S.tool === 'mountain' ? 5 : Math.max(1.9, 1.6 + (b.jitter || 0))) + 3;
        const lat = Math.min(Math.max(0, Math.min(y, ly) - ry), Math.max(0, d.H - Math.max(y, ly) - ry)), cl = Math.max(0.05, Math.sin(Math.PI * lat / d.H)), rx = Math.min(d.W / 2, ry / cl);
        const nb = [Math.min(x, lx) - rx, Math.min(y, ly) - ry, Math.max(x, lx) + rx, Math.max(y, ly) + ry];
        if (!S.dirtyBox)
            S.dirtyBox = nb;
        else {
            const o = S.dirtyBox;
            S.dirtyBox = [Math.min(o[0], nb[0]), Math.min(o[1], nb[1]), Math.max(o[2], nb[2]), Math.max(o[3], nb[3])];
        }
    }
    // 收集上次自然预览后受影响的区域；海岸采样最多影响笔迹外 12 格。
    function growLiveBox(x, y, last) {
        const d = doc(), r = brush().size * (S.tool === 'mountain' ? 5 : 1.9) + 14, y0 = Math.max(0, Math.min(y, last ? last[1] : y) - r), y1 = Math.min(d.H, Math.max(y, last ? last[1] : y) + r), lat = Math.min(y0, d.H - y1), cl = Math.max(0.05, Math.sin(Math.PI * Math.max(0, lat) / d.H)), rx = Math.min(d.W / 2, r / cl), lx = last ? last[0] : x;
        let x0 = Math.min(x, lx) - rx, x1 = Math.max(x, lx) + rx;
        if (x0 < 0 || x1 >= d.W || x1 - x0 >= d.W) {
            x0 = 0;
            x1 = d.W;
        }
        const q = S.liveBox;
        S.liveBox = q ? [Math.min(q[0], x0), Math.min(q[1], y0), Math.max(q[2], x1), Math.max(q[3], y1)] : [x0, y0, x1, y1];
    }
    function onWheel(e) { e.preventDefault(); cancelRoadGesture(); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * 0.0022), e.offsetX, e.offsetY); }
    function cancelStroke() { if (S && S.stroke) {
        const st = S.stroke;
        S.stroke = null;
        S.cBefore = null;
        if (st.kind === 'terrain') {
            S.liveLakeCells = null;
            if (S.lakePreviewRev !== doc().terrainRev)
                scheduleLakePreview(S);
            doc().terrain.set(st.base);
            doc().sculptOrigin = st.sculptBase;
            doc().substrateStrength = st.substrateStrength;
            doc().coastStrength.set(st.coastBase);
            doc().reliefStrength.set(st.reliefBase);
            if (st.preciseBase) {
                C.ensurePreciseOutline(doc()).set(st.preciseBase);
                if (st.preciseHeightBase)
                    doc().preciseHeight.set(st.preciseHeightBase);
                if (st.preciseOriginBase)
                    doc().preciseOrigin.set(st.preciseOriginBase);
            }
            if (st.fineBase)
                C.ensureFine(doc()).set(st.fineBase);
            S.baseDirty = true;
            S.dirtyBox = null;
            S.fullCoastPending = true;
            scheduleCoast(true);
            if (on && S.analysisRev !== doc().terrainRev)
                scheduleAnalysis();
        }
        else {
            doc().human.layers[st.layer].set(st.base);
            C.syncHumanCoarse(doc(), st.layer);
            S.labelDirty = true;
        }
        draw();
    } }
    // ---------- 领土结算：夺取、开拓、吞并都要让人知道 ----------
    const COUNTRY_PARTS = ['country', 'province', 'cities'];
    const fmtArea = a => a >= 1e4 ? `${(a / 1e4).toFixed(a >= 1e5 ? 0 : 1)} 万平方公里` : `${Math.max(100, Math.round(a / 100) * 100).toLocaleString('zh-CN')} 平方公里`;
    const cellArea = (d, y) => { const R = d.radius || 6400; return (2 * Math.PI * R / d.W) * (Math.PI * R / d.H) * Math.max(0.02, Math.cos((0.5 - (y + 0.5) / d.H) * Math.PI)); };
    function countryDone(before, moved, actor, changedCells) {
        const d = doc(), h = C.humanView(d), B = before.h_country, L = h.layers.country, W = h.W, areaGrid = { W: h.W, H: h.H, radius: d.radius }, names = new Map((before.t_countries || []).map(e => [e.id, e.name]));
        const lost = new Map(), takers = new Map();
        let opened = 0;
        for (const i of changedCells) {
            if (!h.land[i])
                continue;
            const a = B[i], b = L[i];
            if (a === b)
                continue;
            const ar = cellArea(areaGrid, (i / W) | 0);
            if (a >= 0) {
                lost.set(a, (lost.get(a) || 0) + ar);
                if (b >= 0) {
                    const m = takers.get(a) || new Map();
                    m.set(b, (m.get(b) || 0) + ar);
                    takers.set(a, m);
                }
            }
            else if (b >= 0)
                opened += ar;
        }
        const landless = new Set(lost.keys());
        for (let i = 0; i < L.length && landless.size; i++)
            if (h.land[i])
                landless.delete(L[i]);
        // 一国被涂光、圈光：它被吞并了。从国家列表移除，剩下没有土地的省份一并移除；都城重新确定
        const gone = actor != null && actor >= 0 ? [...landless].filter(id => names.has(id)) : [];
        if (gone.length) {
            const g = new Set(gone), removed = new Set(d.provinces.filter(p => g.has(p.country)).map(p => p.id));
            d.countries = d.countries.filter(e => !g.has(e.id));
            d.provinces = d.provinces.filter(p => !g.has(p.country));
            for (let i = 0; i < h.layers.province.length; i++) {
                if (removed.has(h.layers.province[i]))
                    h.layers.province[i] = -1;
                if (g.has(L[i]))
                    L[i] = -1;
            }
            C.syncHumanCoarse(d, ['country', 'province']);
            if (S.sel.country != null && g.has(S.sel.country))
                S.sel.country = null;
        }
        // 吞并方保留自己原来的都城，被并入的都城降为普通城市
        if (actor != null && actor >= 0) {
            const was = (before.t_cities || []).find(c => c.capital && B[C.cellOf(h, c.x * 2, c.y * 2)] === actor), keep = was && d.cities.find(c => c.id === was.id && C.humanAt(d, 'country', c.x, c.y) === actor);
            if (keep)
                for (const c of d.cities)
                    if (c !== keep && c.capital && C.humanAt(d, 'country', c.x, c.y) === actor)
                        c.capital = false;
        }
        const affected = new Set();
        for (const i of changedCells) {
            if (before.h_province[i] >= 0)
                affected.add(before.h_province[i]);
            if (h.layers.province[i] >= 0)
                affected.add(h.layers.province[i]);
        }
        if (affected.size)
            C.ensureProvinceSeats(d, affected);
        C.assignCapitals(d);
        if (d.cities.length !== before.t_cities.length || d.cities.some((city, i) => city.capital !== before.t_cities[i].capital || city.size !== before.t_cities[i].size))
            C.touch(d, 'cities');
        if (d.provinces.length !== before.t_provinces.length)
            C.touch(d, 'province');
        push({ type: 'state', before, after: C.snapshotState(d, COUNTRY_PARTS) });
        const nm = id => names.get(id) || (C.entity(d, 'country', id) || {}).name || '某国', movedTo = (from, to) => (moved || []).filter(m => m.from === from && m.to === to).length;
        const lines = [];
        if (actor != null && actor >= 0) {
            const took = [...lost].filter(([id]) => id !== actor && !gone.includes(id)).sort((a, b) => b[1] - a[1]);
            const parts = took.slice(0, 3).map(([id, a]) => `从「${nm(id)}」夺取约 ${fmtArea(a)}${movedTo(id, actor) ? `（${movedTo(id, actor)} 个省整省归入）` : ''}`);
            if (took.length > 3)
                parts.push(`另从 ${took.length - 3} 国夺取约 ${fmtArea(took.slice(3).reduce((s2, x) => s2 + x[1], 0))}`);
            if (opened > 0)
                parts.push(`开拓无主之地约 ${fmtArea(opened)}`);
            for (const id of gone) {
                const by = [...(takers.get(id) || new Map())].sort((a, b) => b[1] - a[1]), main = by[0] && by[0][0];
                parts.push(main === actor || !main ? `吞并了「${nm(id)}」（全境约 ${fmtArea(lost.get(id))}${movedTo(id, actor) ? `，${movedTo(id, actor)} 个省随之并入` : ''}）` : `「${nm(id)}」被瓜分，主要并入「${nm(main)}」`);
            }
            if (parts.length)
                lines.push(`「${nm(actor)}」${parts.join('；')}`);
        }
        else {
            for (const [id, a] of lost)
                lines.push(landless.has(id) ? `「${nm(id)}」疆域已擦为空白，国家设置保留，可继续补画` : `「${nm(id)}」约 ${fmtArea(a)} 已擦为无主之地`);
        }
        if (!lines.length)
            return;
        const msg = lines.join('。') + (gone.length ? '。不是想要的结果可以撤销（Ctrl+Z）' : '');
        S.log = [{ t: lines.join('。'), annex: gone.length > 0, at: Date.now() }, ...(S.log || [])].slice(0, 8);
        toast(msg);
    }
    async function annex(A, v, province) {
        const d = doc(), a = C.entity(d, 'country', A), b = C.entity(d, 'country', v);
        if (!a || !b)
            return;
        const h = C.humanView(d), L = h.layers.country, areaGrid = { W: h.W, H: h.H, radius: d.radius };
        let area = 0;
        for (let i = 0; i < L.length; i++)
            if (L[i] === v && h.land[i] && (!province || h.layers.province[i] === province.id))
                area += cellArea(areaGrid, (i / h.W) | 0);
        const provs = province ? [province] : d.provinces.filter(p => p.country === v), towns = d.cities.filter(c => C.cityInfo(d, c).country?.id === v), cap = towns.find(c => c.capital);
        if (province ? !(await confirmBox(`将「${esc(province.name)}」并入「${esc(a.name)}」？`, `本省约 ${fmtArea(area)}，省界、城市和治所随省转移。`, '吞并整省')) : !(await confirmBox(`「${esc(a.name)}」吞并「${esc(b.name)}」？`, `「${esc(b.name)}」全境约 ${fmtArea(area)} 并入「${esc(a.name)}」：${provs.length ? `${provs.length} 个省原样保留，改属「${esc(a.name)}」` : '它没有划分省份'}${towns.length ? `，${towns.length} 座城市随之易主${cap ? `，原都城${esc(cap.name)}降为普通城市` : ''}` : ''}。「${esc(b.name)}」将从国家列表移除。<br>可以撤销。`, '吞并')))
            return;
        const before = C.snapshotState(d, COUNTRY_PARTS), moved = [], changedCells = [];
        for (let i = 0; i < L.length; i++)
            if (L[i] === v && h.land[i] && (!province || h.layers.province[i] === province.id)) {
                L[i] = A;
                changedCells.push(i);
            }
        for (const p of provs) {
            moved.push({ id: p.id, name: p.name, from: v, to: A });
            p.country = A;
            if (p.src === 'auto')
                p.src = 'edited';
        }
        C.syncHumanCoarse(d, ['country', 'province']);
        if (a.src === 'auto')
            a.src = 'edited';
        C.touch(d, 'country');
        if (moved.length)
            C.touch(d, 'province');
        countryDone(before, moved, A, changedCells);
        changed('label');
    }
    function lassoTerrain(pts, toLand) {
        let modified = false;
        const d = doc(), { W, H, terrain: T } = d, x0r = pts[0], P = [];
        C.brushWeights(d);
        for (let k = 0; k < pts.length; k += 2) {
            let x = pts[k];
            while (x - x0r > W / 2)
                x -= W;
            while (x0r - x > W / 2)
                x += W;
            P.push(x, pts[k + 1]);
        }
        let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
        for (let k = 0; k < P.length; k += 2) {
            a = Math.min(a, P[k]);
            b = Math.max(b, P[k]);
            c = Math.min(c, P[k + 1]);
            e = Math.max(e, P[k + 1]);
        }
        const inside = (x, y) => { let ins = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
            const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi)
                ins = !ins;
        } return ins; };
        for (let y = Math.max(0, Math.floor(c)); y <= Math.min(H - 1, Math.ceil(e)); y++)
            for (let xx = Math.floor(a); xx <= Math.ceil(b); xx++) {
                if (!inside(xx + 0.5, y + 0.5))
                    continue;
                const i = y * W + (((xx % W) + W) % W);
                if (d.preciseOutline?.[i]) {
                    if (d.preciseOutline[i] === 3 && d.fineOutline) {
                        const FW = W * 2, cx = i % W, cy = (i / W) | 0;
                        for (let k = 0; k < 4; k++)
                            d.fineOutline[(cy * 2 + (k >> 1)) * FW + cx * 2 + (k & 1)] = 0;
                    }
                    d.preciseOutline[i] = 0;
                    modified = true;
                }
                if (toLand === (T[i] > 0))
                    continue;
                modified = true;
                if (d.sculptOrigin)
                    d.sculptOrigin[i] = 0;
                d.coastStrength[i] = 255;
                d.reliefStrength[i] = 255;
                T[i] = toLand ? 30 + 120 * (0.5 + 0.5 * C.fbm(xx * 0.2, y * 0.2, d.seed, 3)) : -(150 + 700 * (0.5 + 0.5 * C.fbm(xx * 0.15, y * 0.15, d.seed + 3, 3)));
            }
        return modified;
    }
    const cityPickRadius = pointerType => (pointerType === 'touch' ? 12 : 7.2) / vp().s;
    function cityAt(x, y, radius, accepts) {
        const d = doc(), wx = wrapX(x);
        let best = null;
        for (const city of d.cities) {
            const dx = Math.abs(city.x - wx), distance = Math.hypot(Math.min(dx, d.W - dx), city.y - y);
            if (distance < radius && (!accepts || accepts(city))) {
                radius = distance;
                best = city;
            }
        }
        return best;
    }
    function roadSnapRadius(pointerType) { return (pointerType === 'touch' ? 12 : 10) / vp().s; }
    function roadTarget(x, y, kind, pointerType) {
        const d = doc(), radius = roadSnapRadius(pointerType);
        const city = cityAt(x, y, radius);
        if (city)
            return { city, x: city.x + Math.round((x - city.x) / d.W) * d.W, y: city.y };
        return kind === 'land' ? C.roadSnap(d, x, y, kind, radius) : null;
    }
    function finishDraft() {
        const d = doc(), dr = S.draft;
        if (S.roadGesture || !dr || dr.pts.length < 4)
            return;
        const layer = dr.kind === 'land' ? 'roads' : 'waterways';
        const ids = new Set(dr.junctions.map(snap => snap.roadId));
        const before = C.snapshotRoadEdit(d, ids, layer);
        const A = d.cities.find(c => c.id === dr.a), B = d.cities.find(c => c.id === dr.b);
        for (const snap of dr.junctions)
            C.addRoadJunction(d, snap);
        const cls = dr.cls === 'auto' ? (A && B ? C.roadClass(A, B) : 'regional') : dr.cls;
        const road = { id: C.nextId(d), kind: dr.kind, cls, a: dr.a, b: dr.b, knots: dr.pts.slice(), pts: dr.pts, src: 'manual' };
        d.roads.push(road);
        ids.add(road.id);
        S.draft = null;
        S.road = road.id;
        S.roadNode = null;
        S.roadHover = null;
        S.tool = 'select';
        C.touch(d, layer);
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
        renderTools();
        if (S.panelOpen)
            $('stPanel').scrollTop = 0;
    }
    function cancelRoadDraft() {
        S.roadGesture = null;
        S.draft = null;
        S.roadHover = null;
        renderPanel();
        draw(true);
    }
    function syncRoadActions() {
        const group = ui.bar.querySelector('[data-road-actions]');
        if (!group)
            return;
        const road = S.tool === 'select' && S.road != null && doc().roads.find(r => r.id === S.road);
        if (S.tool === 'select')
            hint(road?.needsRebuild ? '这条路线需要重算，请打开详情处理' : road ? '在线上点一下加节点，拖动节点调整弯度' : '点选一条路线，编辑节点或等级');
        else if (S.tool === 'pan')
            hint('拖动平移，滚轮缩放');
        else
            hint(S.draft ? '点终点完成直线，再在线上加节点调弯' : '点起点，再点终点画直线');
        const actions = S.panelOpen ? '' : S.draft ? '<button class="btn ghost" data-act="cancelRoad">取消绘制</button>'
            : road && !road.needsRebuild ? roadNodeButtons(road) : '';
        group.hidden = !actions;
        group.innerHTML = actions;
    }
    function roadNodeButtons(road) {
        const node = S.roadNode, last = C.roadKnots(editingRoad(road)).length / 2 - 1;
        const internal = Number.isInteger(node) && node > 0 && node < last;
        const locked = internal && lockedRoadNode(road, node);
        const title = locked ? '这个节点是路口' : internal ? '删除选中节点' : '请选择一个中间节点';
        return `<button class="btn primary" data-act="addRoadMidpoint" title="在最长线段的中点加节点">加中点</button>
      <button class="btn ghost" data-act="deleteRoadNode" title="${title}" ${internal && !locked ? '' : 'disabled'}>删除节点</button>`;
    }
    function addRoadMidpoint() {
        const road = doc().roads.find(r => r.id === S.road);
        if (!road || road.needsRebuild || S.roadGesture)
            return;
        const view = editingRoad(road), hit = C.roadMidpoint(view);
        if (!hit)
            return;
        const next = { ...view };
        const node = C.insertRoadNode(next, hit);
        if (node >= 0) {
            showDrawingMap(false);
            commitRoadShape(road, next.knots, node, next.pts);
        }
    }
    function deleteSelectedRoadNode() {
        const d = doc(), road = d.roads.find(r => r.id === S.road), node = S.roadNode;
        if (!road || road.needsRebuild || S.roadGesture || !Number.isInteger(node))
            return;
        const knots = C.roadKnots(editingRoad(road)).slice();
        if (node <= 0 || node >= knots.length / 2 - 1) {
            hint('路线需要保留起点和终点');
            return;
        }
        if (lockedRoadNode(road, node)) {
            hint('这个节点连接着另一条路线，需要保留');
            return;
        }
        knots.splice(2 * node, 2);
        commitRoadShape(road, knots, null);
    }
    function deleteRoad() {
        const d = doc(), index = d.roads.findIndex(r => r.id === S.road);
        if (index < 0)
            return;
        const layer = d.roads[index].kind === 'land' ? 'roads' : 'waterways';
        const ids = new Set([S.road]), before = C.snapshotRoadEdit(d, ids, layer);
        d.roads.splice(index, 1);
        C.touch(d, layer);
        S.road = null;
        S.roadNode = null;
        push({ type: 'roadEdit', layer, before, after: C.snapshotRoadEdit(d, ids, layer) });
        changed('objects');
    }
    function hoverInfo(x, y) {
        const el = document.getElementById('stHover');
        if (!el)
            return;
        const d = doc();
        if (y < 0 || y >= d.H) {
            el.textContent = '';
            return;
        }
        const i = C.cellOf(d, x, y), fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2), e = editedElevation()(fx, fy), lat = 90 - y / d.H * 180, lon = wrapX(x) / d.W * 360 - 180;
        const nativeCell = fy * d.W * 2 + fx, projected = S.lakePreview, natural = S.natRev === d.terrainRev && S.nat;
        const base = terrainBase(), lake = (natural ? natural.lake[nativeCell] : projected ? projected.lake[nativeCell] : base.lakes?.[nativeCell]) && stillLake(base, nativeCell, e);
        const surface = natural?.lakeSurface?.[nativeCell] ?? projected?.surface[nativeCell] ?? base.display?.[nativeCell];
        let t = `${lat >= 0 ? '北' : '南'}纬 ${Math.abs(lat).toFixed(1)}° · ${lon >= 0 ? '东' : '西'}经 ${Math.abs(lon).toFixed(1)}° · ${lake && Number.isFinite(surface) ? `湖面海拔 ${Math.round(surface)} 米` : e > 0 ? `海拔 ${Math.round(e)} 米` : S.A && S.A.lake[i] ? '湖泊' : `海深 ${Math.round(-e)} 米`}`;
        const previous = S.full?.full[fy * d.W * 2 + fx];
        if (previous !== undefined && Math.round(previous) !== Math.round(e))
            t += `（原${previous > 0 ? '海拔' : '海深'} ${Math.round(Math.abs(previous))} 米）`;
        if (S.nat && S.natRev === d.terrainRev && e > 0) {
            const index = fy * S.nat.W + fx;
            t += ` · 年均温 ${S.nat.tann[index].toFixed(1)}°C · 年降水 ${Math.round(S.nat.pann[index])} 毫米 · ${BIOMES[S.nat.biome[index]]?.[0] || ''}`;
        }
        el.textContent = t;
    }
    // ---------- 右侧面板 ----------
    const chip = m => { const c = CHIP[m] || CHIP.empty; return `<i class="chip ${c[1]}">${c[0]}</i>`; };
    const sec = (title, body, extra) => `<section class="st-sec"><h4>${title}${extra || ''}</h4>${body}</section>`;
    const num = (key, label, v, min, max, step) => `<label class="st-num"><span>${label}</span><input type="number" data-opt="${key}" value="${v}" min="${min}" max="${max}" step="${step || 1}"></label>`;
    function renderPanel() {
        const d = doc(), P = $('stPanel'), step = S.step;
        let h = '';
        if (document.activeElement !== $('stName'))
            $('stName').value = d.name;
        const head = STEPS.find(s => s.id === step);
        if (S.ro) {
            P.innerHTML = `<div class="st-phead"><h3>${esc(S.ro)}</h3><p>这张图由历史推演得出，不能直接画</p></div>` + sec('可以改的图', `<p class="st-p">切到下面任意一张图，地图会换成那张专题图，工具也随之换成改它的工具。</p><div class="st-row">${STRIP.filter(it => !it.sep && !['check', 'history'].includes(it.id) && !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map(it => `<button class="btn ghost" data-strip="${it.id}">${it.t}</button>`).join('')}</div>`);
            return;
        }
        const geo = GEO_STEPS.includes(step);
        if (S.pending && S.baseT)
            h += `<div class="st-pend"><b>草稿尚未应用</b> · <span data-draft-save>${saveStatus()}</span> <button class="st-link" data-act="discard">放弃改动</button></div>`;
        h += `<div class="st-phead"><h3>${geo ? '地形' : step === 'people' ? C.LAYER_NAME[S.sub] : head.t}</h3><p>${geo ? '在地形与水系图上改：' + head.d : step === 'people' ? { culture: '文明影响范围图：染色、圈地或自动划分', language: '语言影响范围图：染色、圈地或自动划分', religion: '宗教影响范围图：染色、圈地或自动划分' }[S.sub] : head.d}</p></div>`;
        if (['country', 'province', 'people'].includes(step))
            h += `<p class="st-draftstats">草稿：${d.countries.length} 国 · ${d.provinces.length} 省 · ${d.cities.length} 城市</p>`;
        if (geo)
            h += `<div class="st-seg st-tabs st-geo-tabs">${[['outline','海陆轮廓'],['terrain','地势起伏'],['water','湖泊水系']].map(([k,t])=>`<button class="${step===k?'on':''}" data-step="${k}">${t}</button>`).join('')}<button data-act="editMagic" title="设置魔法之风，预览和放置魔法地貌" class="${d.baseState?.magic?.enabled?'configured':''}">魔法地貌</button></div>`;
        if (step === 'outline') {
            const landSpec = G.Config.CUSTOM.land[0];
            h += genBlock('outline', '海陆', `${num('land', '陆地占比 %', S.opt.land, landSpec.min, landSpec.max, landSpec.step)}${S.follow ? '<p class="st-note">当前世界种子 ' + d.seed + '</p>' : num('seed', '随机种子', d.seed, -2147483648, 2147483647)}
        <div class="st-row"><button class="btn ghost" data-act="tectonic" title="使用世界生成器的板块构造引擎（与“创建世界”相同）">板块推演生成</button><button class="btn ghost" data-act="blank">清空为一片汪洋</button></div>
        <p class="st-note">两种都会覆盖当前轮廓与地形，可撤销。生成后照样可以继续画。</p>`, '', '', d.modes.terrain === 'empty');
            h += sec('当前轮廓', `<p class="st-p">陆地约 <b>${(S.A ? S.A.landFrac * 100 : 0).toFixed(1)}%</b> · ${S.A ? S.A.nLand : 0} 块陆地 · ${S.A ? (S.A.lakeN ? '有湖泊' : '无湖泊') : ''}</p>`, chip(d.modes.terrain));
            if (!S.follow)
                h += sec('世界精度', `<label class="st-num"><span>推演网格</span><select data-opt="res">${G.Config.GRID_WIDTHS.map(w => `<option value="${w}" ${d.W * 2 === w ? 'selected' : ''}>${w} × ${w / 2}</option>`).join('')}</select></label><p class="st-note">改精度会按比例重采样已画的内容（清空撤销记录）。</p>`);
        }
        else if (step === 'terrain') {
            const scope = S.full ? S.opt.reliefScope : 'all';
            h += sec('按轮廓生成地形', `<p class="st-p">按当前陆地与湖岸，用程序生成世界的板块、造山和侵蚀算法生成地势。</p>
        ${S.full ? `<div class="st-seg st-scope"><button class="${scope === 'changed' ? 'on' : ''}" data-act="reliefScope" data-v="changed">只改我改过的地方</button><button class="${scope === 'all' ? 'on' : ''}" data-act="reliefScope" data-v="all">整个世界</button></div>` : ''}
        <div class="st-row"><button class="btn primary" data-act="terrainFromOutline">按轮廓生成</button>${S.lastRelief?.rev === d.terrainRev && S.lastRelief.scope === scope && S.lastRelief.seed === d.seed ? `<button class="btn ghost" data-act="reliefAgain" title="同一轮廓、同样的范围，换一种山脉与平原的布局">换一版（第 ${S.lastRelief.k + 2} 版）</button>` : ''}</div><p class="st-note">换一版会用新种子重新安排山脉与平原，也可以撤销。</p>`, chip(d.modes.terrain));
            h += sec('笔刷说明', `<ul class="st-list">${TOOLS.terrain.filter(([k]) => BRUSH_HELP[k]).map(([k, name]) => `<li><b>${name}</b>${BRUSH_HELP[k]}</li>`).join('')}<li><b>橡皮擦</b>${eraserHelp()}</li></ul><p class="st-note">算法介入越高，山地的峰峦、支脉和纹理越丰富；强度控制高度变化。降低算法介入可更精确地手绘。一笔之内反复涂抹不会无限叠高；松开即为一步，可撤销。</p>`);
            h += hover();
        }
        else if (step === 'water') {
            const fresh = natFresh(d), riverOnly = !fresh && S.nat && S.natRev === d.terrainRev;
            h += sec('河流与气候', `<p class="st-p">按最终的地形高度、坡度和湖泊，用世界生成器的气候与水文模型推出水系、气温、降水与生态群系；你画的河道、截断的河段一并算进去。</p>
        <div class="st-row"><button class="btn ${fresh ? 'ghost' : 'primary'}" data-act="nature">${fresh ? '重新预览' : '预览水系与气候'}</button></div>
        <p class="st-note">${fresh ? `已按当前地形计算：${S.nat.riverN} 段主要河流（放大可看到更多支流）。` : riverOnly ? '河流已改动，需要重新计算水系。' : S.nat ? '地形已改动，河流需要重新计算。' : '大约需要十几秒到半分钟。'}</p>`, fresh ? chip('auto') : chip(S.nat ? 'stale' : 'empty'));
            h += riverSection(d);
            h += sec('显示', `<div class="st-seg">${[['none', '地形'], ['biome', '生态群系'], ['pann', '年降水'], ['tann', '年均温']].map(([k, t]) => `<button class="${S.ov.nature === k ? 'on' : ''}" data-nature="${k}" ${k !== 'none' && !S.nat ? 'disabled' : ''}>${t}</button>`).join('')}</div>`);
            h += sec('湖泊', `<p class="st-p">当前有 ${S.A ? S.A.lakeN : 0} 格内陆水面${fresh && S.nat.lake ? `；按水量平衡还会积水成湖 ${S.nat.lake.reduce((a, v) => a + v, 0)} 格（地图上浅蓝色）` : ''}。用“画湖泊”在陆地上画出湖盆；与外海相连会变成海湾。</p>`);
            h += hover();
        }
        else if (step === 'country' || step === 'province' || step === 'people') {
            if (step === 'people' && !S.follow)
                h += `<div class="st-seg st-tabs">${[['culture', '文明'], ['language', '语言'], ['religion', '宗教']].map(([k, t]) => `<button class="${S.sub === k ? 'on' : ''}" data-sub="${k}">${t} ${chip(d.modes[k])}</button>`).join('')}</div>`;
            if (step === 'province') {
                const cp = citiesPanel();
                h += labelPanel(curLayer()).replace('<!--gen-end-->', cp.gen) + cp.body;
            }
            else
                h += labelPanel(curLayer());
        }
        else if (step === 'roads')
            h += roadsPanel();
        else if (step === 'check')
            h += checkPanel();
        else if (step === 'history')
            h += historyPanel();
        P.innerHTML = h;
        if (step === 'roads')
            syncRoadActions();
    }
    function hover() { return `<div class="st-hover" id="stHover"></div>`; }
    function cultureLabels(d) {
        const names = new Map(C.cultureSpecies(d).map(s => [s.id, s.label]));
        return c => (names.get(c.species) || '待选种族') + ' · ' + c.name;
    }
    function cultureSelector(d) {
        const label = cultureLabels(d);
        return `<label class="st-num"><span>当前文明</span><select data-culture-scope><option value="">选择文明</option>${d.cultures.map(e => `<option value="${e.id}" ${S.sel.culture === e.id ? 'selected' : ''}>${esc(label(e))}</option>`).join('')}</select></label>`;
    }
    // 自动生成：每一步都放在同一个位置——步骤标题与范围选择下面的第一块；里面先“全世界”、再“本区域”。
    // 图层还是空的时默认展开；展开或收起之后按步骤记住，重绘面板不会跳回去
    function genBlock(key, name, world, local, localLabel, empty, extra) {
        if (!world && !local)
            return '';
        const open = S.genOpen && Object.prototype.hasOwnProperty.call(S.genOpen, key) ? S.genOpen[key] : !!empty;
        return `<details class="st-sec st-fold st-gen" data-gen="${key}" ${open ? 'open' : ''}><summary>自动生成${name ? ' · ' + name : ''}${extra || ''}</summary>${world ? `<div class="st-gen-part"><b>全世界</b>${world}</div>` : ''}${local ? `<div class="st-gen-part"><b>${localLabel}</b>${local}</div>` : ''}</details>`;
    }
    function selectMapEntity(d, layer, id) {
        S.sel[layer] = id;
        if (layer === 'country')
            S.provCountry = id;
        if (layer === 'language')
            S.sel.culture = C.entity(d, 'language', id)?.culture ?? null;
        if (layer === 'culture' && C.entity(d, 'language', S.sel.language)?.culture !== id)
            S.sel.language = null;
    }

    function countryFields(d, country) {
        const A=G.AdminSys, magic=!!d.baseState?.magic?.enabled;
        const auto=d.buildMode==='authored' || S.follow && !d.buildMode ? '未指定' : '自动推演';
        const option=(value,label,selected)=>`<option value="${esc(value)}"${selected===value?' selected':''}>${esc(label)}</option>`;
        const select=(key,label,rows)=>`<label class="st-num"><span>${label}</span><select data-country-attr="${key}">${rows}</select></label>`;
        const base=magic?country.currentRegime:A.plainRegime(country.currentRegime);
        const inherited=base?'沿用 · '+A.regimeName(base):auto;
        const groups=new Map();
        for (const {key,label,group} of A.REGIMES) {
            if (!magic && A.MAGIC_KEYS.includes(key)) continue;
            if (!groups.has(group)) groups.set(group,[]);
            groups.get(group).push(option(key,label,country.regimeOverride));
        }
        const list=[...groups].map(([group,rows])=>`<optgroup label="${esc(group)}">${rows.join('')}</optgroup>`).join('');
        let html=select('regime','政体',option('',inherited)+list);
        const regime=country.regimeOverride || base, cls=A.regimeClass(regime);
        if (regime && A.DESC[cls])
            html+=`<p class="st-note st-regime-info"><i style="background:${hex(A.COL[cls])}"></i>${esc(A.DESC[cls])}</p>`;
        const cities=d.cities.filter(c=>!c.ruined && c.size!=='site' && C.cityAffiliation(d,c).country===country.id);
        const capital=cities.find(c=>c.capital);
        const go=(key,label)=>`<button type="button" class="st-link" data-country-go="${key}">${label} ›</button>`;
        const empty=(title,key,text)=>`<div class="st-num"><span>${title}</span>${go(key,text)}</div>`;
        html+=cities.length ? select('capital','首都',option('',d.buildMode==='complete' || !S.follow && !d.buildMode ? '自动选都' : '不设首都')+
            cities.map(c=>option(c.id,c.name,capital?.id)).join('')) : empty('首都','province','去省市添加城市');
        for (const {key,layer,label,current,selected} of C.COUNTRY_LINKS) {
            let rows=d[C.TABLE[layer]];
            const liege=key==='liege';
            if (liege) rows=rows.filter(e=>e.id!==country.id);
            if (!rows.length && !liege && key!=='religion') {
                html+=empty(label,layer,layer==='culture'?'去创建文明':'去创建语言');
                continue;
            }
            const prior=rows.find(e=>e.id===country[current]);
            const mode=prior?'沿用 · '+prior.name:auto;
            const off=liege?'独立':key==='religion'?'无国教':null;
            html+=select(key,label,option('',mode)+(off?option(-1,off,country[selected]):'')+
                rows.map(r=>option(r.id,r.name,country[selected])).join(''));
            if (key==='religion' && !rows.length) html+=go('religion','去创建宗教');
        }
        if (['colony','vassal'].includes(regime) && (country.liegeOverride ?? country.currentLiege ?? -1)<0)
            html+='<p class="st-note warn">未指定宗主国，地图不会显示宗藩关系。可先创建另一国，再在这里选择。</p>';
        html+=`<p class="st-note">${cities.length?'':'先画国土，再在境内放置城市。'}国家属性与居民分布分别设置。</p>
          <div class="st-row st-country-nav">${go('province',d.provinces.filter(p=>p.country===country.id).length+' 省 · '+cities.length+' 城')}${go('culture','文明')}${go('language','语言')}${go('religion','宗教')}</div>`;
        return html;
    }
    function changeCountryField(d, field) {
        const country=C.entity(d,'country',S.sel.country);
        if (!country) return;
        const name=field.dataset.countryAttr;
        if (name==='capital') {
            const cities=d.cities.filter(c=>C.cityAffiliation(d,c).country===country.id);
            const city=field.value===''?null:cities.find(c=>c.id===+field.value);
            if (city) commitCityCapital(d,city,country.id);
            else if (field.value==='') {
                const before=C.snapshotState(d,['cities']);
                for (const c of cities) if (c.capital) {
                    c.capital=false;
                    if (c.src==='auto') c.src='edited';
                }
                C.touch(d,'cities');
                push({type:'state',before,after:C.snapshotState(d,['cities'])});
                changed('objects');
            }
            return;
        }
        const key=name==='regime'?'regimeOverride':C.COUNTRY_LINKS.find(r=>r.key===name)?.selected;
        if (!key) return;
        const state=()=>({value:country[key],src:country.src,mode:d.modes.country});
        const before=state();
        if (field.value==='') delete country[key];
        else country[key]=name==='regime'?field.value:+field.value;
        if (name==='liege' && C.liegeCycle(d.countries)!=null) {
            if (before.value==null) delete country[key];
            else country[key]=before.value;
            field.value=before.value??'';
            toast('宗主关系不能形成循环。请先把其中一个国家设为独立。');
            return;
        }
        if (country.src==='auto') country.src='edited';
        C.touch(d,'country');
        push({type:'countryAttr',id:country.id,key,before,after:state()});
        changed('objects');
    }
    function labelPanel(layer) {
        const d = doc(), list = d[C.TABLE[layer]], sel = S.sel[layer], name = C.LAYER_NAME[layer];
        const scopedLanguage = layer === 'language', culture = C.entity(d, 'culture', S.sel.culture);
        const current = sel != null && (!scopedLanguage || culture && C.entity(d, 'language', sel)?.culture === culture.id) ? C.entity(d, layer, sel) : null;
        const countrySel = layer === 'province' ? (C.entity(d, 'country', S.provCountry)?.id ?? null) : null;
        if (layer === 'province') {
            S.provCountry = countrySel;
            if (!C.entity(d, 'country', S.sel.country))
                S.sel.country = countrySel;
        }
        const shown = layer === 'province' && countrySel != null ? list.filter(p => p.country === countrySel) : scopedLanguage ? list.filter(l => culture && l.culture === culture.id) : list;
        const unbound = scopedLanguage ? list.filter(l => l.culture == null) : [];
        const selectedFields = current ? `<label class="st-num"><span>名称</span><input value="${esc(current.name)}" data-ename="${current.id}" maxlength="24"></label><label class="st-num"><span>颜色</span><input type="color" value="${hex(current.color)}" data-ecolor="${current.id}"></label>` : '';
        let body = selectedFields;
        if (layer === 'country' && current) {
            body += countryFields(d, current);
        }
        if (PEOPLE.includes(layer) && current) {
            const select = (title, key, options) => `<label class="st-num"><span>${title}</span><select data-eattr="${key}">${options.some(s => s.id === current[key]) ? '' : '<option selected disabled>请选择</option>'}${options.map(s => `<option value="${esc(s.id)}" ${s.id === current[key] ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>`;
            if (layer === 'culture') {
                const species = C.cultureSpecies(d), libraries = C.cultureLibraries(d);
                body += select('所属种族', 'species', species) + select('文化库', 'libraryId', libraries);
                body += `<label class="st-num"><span>生计</span><select data-eattr="subsistence">${SUBSIST.map(([k, t]) => `<option value="${k}" ${(current.subsistence || '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
            }
            if (scopedLanguage)
                body += `<p class="st-note">所属文明：${esc(culture.name)}。可在该文明范围内绘制语言。</p>`;
            if (layer === 'religion') {
                const libraries = C.religionLibraries(d), lib = libraries.find(l => l.id === current.lib);
                body += select('宗教库', 'lib', libraries);
                body += `<label class="st-num"><span>信仰类型</span><select data-eattr="type">${Object.entries(G.RELIGION_TYPES).map(([k, label]) => `<option value="${k}" ${current.type === k ? 'selected' : ''}>${label}${lib?.type === k ? ' · 库默认' : ''}</option>`).join('')}</select></label>`;
                if (lib) {
                    const faith = G.ReligionLibrary.attributes(lib, current.type);
                    const beliefs = G.HumanRules.DOCTRINES.map(d => G.HumanRules.doctrineOption(faith.doctrines, d.id)?.label).filter(Boolean);
                    body += `<p class="st-note">${esc(G.RELIGION_SPREAD[lib.spread])}<br>教义 · ${esc(beliefs.join('、'))}</p>`;
                }
            }
            body += `<p class="st-note">发源地：${current.origin ? `(${current.origin[0].toFixed(0)}, ${current.origin[1].toFixed(0)}) <button class="st-link" data-act="clearOrigin">改为自动</button>` : '自动'} · <button class="st-link" data-tool="origin">在地图上指定</button></p>`;
        }
        if (layer === 'province' && current)
            body += provinceCitiesPanel(d, current);
        if (current)
            body += `<div class="st-row"><button class="btn ghost" data-ent-center="${current.id}">地图定位</button><button class="btn ghost" data-tool="pick">地图选取</button><button class="btn ghost" data-tool="paint">涂抹改界</button><button class="btn ghost" data-tool="lasso">圈地改界</button>${layer === 'country' ? '<button class="btn ghost" data-tool="annexProvince">吞并整省</button><button class="btn ghost" data-tool="annex">吞并整国</button>' : ''}<button class="btn ghost" data-del="${current.id}">删除</button></div>`;
        else
            body = `<p class="st-p">在地图上选择已有${name}，或新建后绘制范围。</p><div class="st-row"><button class="btn ghost" data-tool="pick">地图选取</button><button class="btn ghost" data-act="addEnt" ${(layer === 'province' && countrySel == null || scopedLanguage && !culture) ? 'disabled' : ''}>＋ 新建${name}</button></div>${layer === 'province' && countrySel == null ? '<p class="st-note warn">先从国家列表选择，或在地图上点选国家。</p>' : ''}`;
        // 常用手工操作始终在自动生成之前。
        const search = (S.uiSearch && S.uiSearch[layer]) || '';
        const localProvince = layer === 'province';
        const country = localProvince && C.entity(d, 'country', countrySel);
        const countKey = layer === 'province' ? 'count_province_country' : 'count_' + layer;
        let scope = '';
        if (localProvince)
            scope = `<div class="st-sec st-scope-sec"><label class="st-num"><span>所属国家</span><select data-opt="provCountry"><option value="">选择国家</option>${d.countries.map(k => `<option value="${k.id}" ${k.id === countrySel ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label></div>`;
        if (scopedLanguage)
            scope = '<div class="st-sec st-scope-sec">' + cultureSelector(d) + '<p class="st-note">' + (culture ? '紫色虚线标出当前文明的边界。' : '选择文明后可查看边界、生成或绘制该文明的语言。') + '</p></div>';
        const countInput = label => `<label class="st-num"><span>${label}</span><input type="number" data-opt="${countKey}" min="1" max="600" value="${S.opt[countKey] || ''}" placeholder="按世界设置"></label>`;
        const fillAll = '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-mode="fill">只补全空白</button><button class="btn ghost" data-act="autoLayer" data-mode="all">全部重新生成</button></div>';
        let world = '', local = '';
        if (layer === 'province') {
            world = d.countries.length
                ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="fill">为所有国家补全省份</button><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="all">重新划分各国省份</button></div><p class="st-note">按各自国界划省并设置治所。补全保留已有省界。</p>'
                : '<p class="st-note">先在国家页划出国土，即可在这里自动划省。</p>';
            local = country ? countInput(`「${esc(country.name)}」省份目标数`) + fillAll + '<p class="st-note">只在本国境内划分。补全只填空白，重新生成保留手工省份，可撤销。</p>'
                : d.countries.length ? '<p class="st-note">在上面选择国家后，可以只为这一国划省。</p>' : '';
        }
        else if (scopedLanguage) {
            world = d.cultures.length
                ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-scope="world" data-mode="all">重新生成全世界语言</button></div><p class="st-note">按各文明的现有范围和世界语言数量设置重新分配，保留手工语言，可撤销。</p>'
                : '<p class="st-note">先<button class="st-link" data-step="culture">创建文明并划出范围 ›</button>，再分配语言。</p>';
            local = culture ? countInput(`「${esc(culture.name)}」语言目标数`) + fillAll + '<p class="st-note">只在本文明范围内划分语言。补全只填空白，重新生成保留手工语言，可撤销。</p>'
                : d.cultures.length ? '<p class="st-note">在上面选择文明后，可以只为这一文明生成语言。</p>' : '';
        }
        else {
            world = countInput(`全世界${name}目标数`) + fillAll + `<p class="st-note">补全只填空白。重新生成会更新自动划分的部分，保留手工设置，可撤销。${layer === 'country' ? (d.cities.length ? '以现有 ' + d.cities.length + ' 座城市为建国候选，建国数受城址数量和地理条件限制。' : '尚无城市，将按世界设置选择建国城址。') + '已有领土时，补全将无主地划入已有国家。重新建国也会影响省份。' : ''}</p>${layer === 'country' ? '<div class="st-row"><button class="btn ghost" data-act="humanSim">推演生成全部人文</button></div>' : ''}`;
            if (layer === 'country' && d.cultures.length)
                local = cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoLayer" data-mode="fill" data-scope="culture">补全本文明的国家</button></div><p class="st-note">只划分本文明的无主陆地。</p>' : '<p class="st-note">先选择要编辑的文明。</p>');
        }
        const empty = !list.length || (localProvince ? !!country : scopedLanguage ? !!culture : false) && !shown.length;
        const create = current ? `<button type="button" class="st-link" data-act="addEnt">＋ 新建${name}</button>` : '';
        let h = scope + sec(current ? `选中${name}` : `选择或新建${name}`, body, create);
        if (unbound.length) {
            const note = culture ? `可将以下语言归入「${esc(culture.name)}」。` : '请选择或新建文明，再将语言归入该文明。';
            h += sec(`未归属语言（${unbound.length}）`, `<p class="st-note">${note}未操作前保留原有范围。</p>` + unbound.map(l =>
                `<div class="st-row"><b>${esc(l.name)}</b><button class="btn ghost" data-ent-center="${l.id}">定位</button><button class="btn ghost" data-bind-language="${l.id}" ${culture ? '' : 'disabled'}>归入当前文明</button><button class="btn ghost" data-del="${l.id}">删除</button></div>`).join(''));
        }
        h += genBlock(layer, name, world, local, localProvince ? '本国' : '本文明', empty) + '<!--gen-end-->';
        const label = layer === 'culture' ? cultureLabels(d) : e => e.name;
        h += sec(`${name}列表（${shown.length}）`, `<input class="st-search" data-search="${layer}" value="${esc(search)}" placeholder="搜索${name}" aria-label="搜索${name}"><div class="st-ents">${shown.map(e => `<button class="st-entity-row${e.id === sel ? ' on' : ''}" data-ent="${e.id}" data-search-name="${esc(label(e).toLocaleLowerCase())}" ${search && !label(e).toLocaleLowerCase().includes(search.toLocaleLowerCase()) ? 'hidden' : ''}><i style="background:${hex(e.color)}"></i><span>${esc(label(e))}</span><small>${e.src === 'auto' ? '自动' : e.src === 'edited' ? '已改' : ''}</small></button>`).join('') || `<p class="st-note">${scopedLanguage && list.length ? (culture ? '当前文明还没有语言。' : '选择文明查看已归属语言。') : (layer === 'province' && countrySel != null ? '当前国家' : '') + '还没有' + name + '。'}</p>`}</div><div class="st-row"><button class="btn ghost" data-act="addEnt" ${(layer === 'province' && countrySel == null || scopedLanguage && !culture) ? 'disabled' : ''}>＋ 新建${name}</button></div>`);
        if (layer === 'country' && d.countries.length)
            h += sec('修整', '<div class="st-row"><button class="btn ghost" data-act="repairCountryShore">补齐岸边归属</button></div><p class="st-note">只修复周围陆地同属一国的海岸和湖岸空缺，并从该国已有省份接续省界。可撤销。</p>');
        if (list.length || layer === 'province') {
            let actions = list.length ? `<div class="st-row"><button class="btn ghost" data-act="clearTopic">清空所有${name}</button></div><p class="st-note">${layer === 'country' ? '各国领土变为无主之地，其下省份一并移除。' : `删除世界地图上的所有${name}及其范围。`}可撤销。</p>` : '';
            if (layer === 'province')
                actions += `<div class="st-row"><button class="btn ghost" data-act="clearCities" ${d.cities.length ? '' : 'disabled'}>清空所有城市</button></div><p class="st-note">删除全世界的城市，包括首都和省会。保留国家和省界，可撤销。</p>`;
            h += sec('专题维护', actions);
        }
        if (layer === 'country' && S.log && S.log.length)
            h += sec('最近的领土变动', `<ul class="st-terr">${S.log.slice(0, 4).map(x => `<li class="${x.annex ? 'annex' : ''}">${esc(x.t)}</li>`).join('')}</ul>`);
        return h;
    }
    function cityDetails(d, c) {
        const info = C.cityInfo(d, c), su = S.ov.suit && S.suit ? S.suit[info.cell] : null;
        return `${cityFields(c, info)}<p class="st-p">所属：${esc(cityRegion(info.country, info.province))}<br>
      文明：${esc(info.culture?.name || '—')} · 语言：${esc(info.language?.name || '—')} · 宗教：${esc(info.religion?.name || '—')}${su != null ? '<br>建城适宜度 ' + Math.round(su * 100) : ''}</p>
      ${info.land ? '' : '<p class="st-note warn">此城位于水面，可拖至附近陆地。</p>'}`;
    }
    function provinceCitiesPanel(d, p) {
        const cities = d.cities.filter(c => {
            const a = C.cityAffiliation(d, c);
            return a.province === p.id && a.country === p.country;
        });
        const manualSeat = cities.find(c => c.id === p.seat), inheritedSeat = cities.find(c => c.id === p.autoSeat);
        const seat = p.seat == null ? inheritedSeat : manualSeat;
        const city = cities.find(c => c.id === S.city);
        const invalidSeat = p.seat != null && !manualSeat;
        const seatHelp = invalidSeat ? '原治所已删除或划入其他省，可另设治所或取消指定。'
            : !cities.length ? '划出省界后，系统会在省内选址设治所。'
                : !seat ? (S.follow ? '应用时会自动选取本省城市。也可以从列表或地图指定治所。' : '可以选一座本省城市作为治所，也可以在地图上指定。') : '';
        const autoLabel = inheritedSeat ? '自动（' + esc(inheritedSeat.name) + '）' : '自动选取';
        const cityEditor = city ? `<div class="st-city-edit"><h4>${city.id === seat?.id ? '治所城市属性' : '本省城市属性'}</h4>
      ${cityDetails(d, city)}
      <div class="st-row">${city.id !== seat?.id ? '<button class="btn primary" data-act="assignSeatCity">设为本省治所</button>' : ''}
      <button class="btn ghost" data-seat-center="${city.id}">定位城市</button><button class="btn ghost" data-tool="citySelect">移动城市</button><button class="btn ghost" data-act="delCity">删除城市</button></div></div>` : '';
        return `<p class="st-p">所属国家：${esc(C.entity(d, 'country', p.country)?.name || '无')}</p>
      <label class="st-num"><span>治所</span><select data-prov-seat ${cities.length || invalidSeat ? '' : 'disabled'}>${invalidSeat ? '<option selected disabled>原治所无效</option>' : ''}<option value="">${cities.length ? autoLabel : invalidSeat ? '取消指定' : '尚无治所'}</option>${cities.map(c => `<option value="${c.id}" ${c.id === manualSeat?.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      ${seatHelp ? `<p class="st-note">${seatHelp}</p>` : ''}
      <div class="st-row">${seat ? `<button class="btn primary" data-act="editSeatCity" data-id="${seat.id}">编辑治所城市</button>` : ''}<button class="btn ${seat ? 'ghost' : 'primary'}" data-tool="placeSeat">${seat ? '在地图上更换治所' : '在地图上设治所'}</button></div>
      <div class="st-row"><button class="btn ghost" data-act="setCapitalProvince" ${!seat || seat.capital ? 'disabled' : ''}>${seat?.capital ? '已是首都省份' : '设为首都省份'}</button></div>
      ${seat?.capital ? `<p class="st-note">治所「${esc(seat.name)}」为骨架首都</p>` : ''}
      ${cityEditor}
      <div class="st-subhead">本省城市（${cities.length}）</div>
      <div class="st-city-list">${cities.map(c => `<button class="st-city-row${city?.id === c.id ? ' on' : ''}" data-cityid="${c.id}"><span>${esc(c.name)}</span><small>${c.id === seat?.id ? '治所' : c.capital ? '都城' : (SIZES.find(s => s[0] === c.size) || [, '城市'])[1]}</small></button>`).join('')}</div>
      <div class="st-row"><button class="btn ghost" data-tool="placeCity">在省内添加城市</button></div>`;
    }
    function showProvinceCity(id, tool = 'citySelect') {
        const d = doc(), c = d.cities.find(city => city.id === id);
        if (!c)
            return false;
        const a = C.cityAffiliation(d, c), p = C.entity(d, 'province', a.province);
        const provinceId = p && p.country === a.country ? p.id : null;
        if (S.sel.province !== provinceId)
            S.labelDirty = true;
        S.sel.province = provinceId;
        S.provCountry = S.sel.country = a.country >= 0 ? a.country : null;
        S.city = c.id;
        S.tool = tool;
        S.ov.cities = true;
        S.panelOpen = true;
        ui.panel.hidden = false;
        ui.tab.hidden = true;
        renderTools();
        renderPanel();
        draw();
        const panel = $('stPanel'), card = panel.querySelector('.st-city-edit');
        if (card)
            panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top;
        return true;
    }
    function provinceSeat(d, province) {
        const city = d.cities.find(c => c.id === (province.seat ?? province.autoSeat));
        const affiliation = city && C.cityAffiliation(d, city);
        return affiliation?.province === province.id && affiliation.country === province.country ? city : null;
    }
    function setProvinceSeat(d, province, id) {
        const wasCapital = provinceSeat(d, province)?.capital;
        province.seat = id;
        if (id == null)
            C.ensureProvinceSeats(d, [province.id]);
        if (province.src === 'auto')
            province.src = 'edited';
        C.touch(d, 'province');
        if (id != null)
            C.touch(d, 'cities');
        const seat = wasCapital && provinceSeat(d, province);
        if (seat)
            setCityCapital(d, seat, province.country);
    }
    async function chooseProvinceSeat(id) {
        const d = doc(), p = C.entity(d, 'province', S.sel.province);
        if (!p)
            return;
        if (id != null) {
            const city = d.cities.find(c => c.id === id), a = city && C.cityAffiliation(d, city);
            if (!a || a.province !== p.id || a.country !== p.country)
                return;
        }
        if ((p.seat ?? null) !== id) {
            if (id == null && !await prepareSeatScores(d))
                return;
            const before = C.snapshotProvinceCities(d);
            setProvinceSeat(d, p, id);
            push({ type: 'provinceCity', before, after: C.snapshotProvinceCities(d) });
            changed('objects');
        }
        if (id != null)
            showProvinceCity(id);
        else
            renderPanel();
    }
    function cityFields(c, info) {
        const sizes = SIZES.map(([value, label]) => `<option value="${value}" ${c.size === value ? 'selected' : ''}>${label}</option>`).join('');
        const types = CITY_TYPES.map(([value, label]) => `<option value="${value}" ${info.type === value ? 'selected' : ''}>${label}</option>`).join('');
        const unknownType = CITY_TYPES.some(([value]) => value === info.type) ? '' : '<option value="" selected disabled>未指定</option>';
        return `<label class="st-num"><span>城市名称</span><input data-city="name" value="${esc(c.name)}" maxlength="24"></label>
      <label class="st-num"><span>规模</span><select data-city="size">${sizes}</select></label>
      <label class="st-num"><span>类型</span><select data-city="type">${unknownType}${types}</select></label>
      <label class="st-num"><span>人口</span><input type="number" data-city="pop" min="0" step="1" value="${Number.isSafeInteger(info.pop) ? info.pop : ''}" placeholder="未估算"></label>
      <label class="st-chk"><input type="checkbox" data-city="capital" ${c.capital ? 'checked' : ''} ${c.capital || !info.country ? 'disabled' : ''}> ${c.capital ? '都城' : '设为都城'}</label>`;
    }
    function cityRegion(country, province) {
        return (country?.name || '无主之地') + ' · ' + (province?.name || '未分省');
    }
    function citiesPanel() {
        const d = doc(), c = S.city != null ? d.cities.find(x => x.id === S.city) : null;
        const world = `<div class="st-row"><button class="btn ghost" data-act="autoCities" data-mode="fill">只补充</button><button class="btn ghost" data-act="autoCities" data-mode="all">全部重新生成</button></div><p class="st-note">全部重新生成会替换自动城市，保留手工创建和修改过的城市，可撤销。</p>`;
        const local = d.cultures.length ? cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoCities" data-scope="culture" data-mode="fill">补充本文明的城市</button></div>' : '<p class="st-note">先选择要编辑的文明。</p>') : '';
        // 自动生成城市与省份的自动生成一起放在步骤最上面（见 renderPanel），这里是城市属性与列表
        const gen = genBlock('cities', '城市', world, local, '本文明', !d.cities.length);
        let h = `<div class="st-part-head">城市 · ${d.cities.length} 座</div>`;
        h += `<label class="st-chk"><input type="checkbox" data-ov="suit" ${S.ov.suit ? 'checked' : ''}> 显示建城适宜度</label>`;
        if (c && S.sel.province == null) {
            h += sec('城市属性', `<div class="st-city-edit">${cityDetails(d, c)}</div>
        <div class="st-row"><button class="btn ghost" data-seat-center="${c.id}">定位城市</button><button class="btn ghost" data-act="delCity">删除城市</button></div>`);
        }
        const search = (S.uiSearch && S.uiSearch.cities) || '';
        h += `<button class="btn ghost" data-act="toggleCityList" aria-expanded="${!!S.cityListOpen}">全世界城市（${d.cities.length}）</button>`;
        if (S.cityListOpen)
            h += sec('搜索城市', `<input class="st-search" data-search="cities" value="${esc(search)}" placeholder="搜索城市" aria-label="搜索城市"><div class="st-ents">${d.cities.map(x => `<button class="st-city-row${x.id === S.city ? ' on' : ''}" data-cityid="${x.id}" data-search-name="${esc(x.name.toLocaleLowerCase())}" ${search && !x.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) ? 'hidden' : ''}><span>${esc(x.name)}</span><small>${x.capital ? '都城' : (SIZES.find(s => s[0] === x.size) || [, '城市'])[1]}</small></button>`).join('')}</div>`);
        return { gen, body: h };
    }
    function roadsPanel() {
        const d = doc(), r = d.roads.find(x => x.id === S.road), dr = S.draft;
        const drawing = roadKind(S.tool), counts = { trunk: 0, regional: 0, local: 0 };
        let water = 0, stale = 0;
        for (const road of d.roads) {
            if (road.kind === 'water')
                water++;
            else
                counts[Object.hasOwn(counts, road.cls) ? road.cls : 'regional']++;
            if (road.needsRebuild)
                stale++;
        }
        let generation = '';
        if (d.cities.length < 2) {
            generation += `<p class="st-p">当前有 ${d.cities.length} 座城市。自动选线需要至少两座城市。</p>`;
            if (C.humanView(d).land.some(Boolean)) {
                generation += num('roadCityCount', '补建后城市总数', S.opt.roadCityCount || 8, 2, 800);
                generation += '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-cities="fill" data-kind="land" data-mode="fill">补建城市并生成陆路</button><button class="btn ghost" data-act="autoRoads" data-cities="fill" data-kind="water" data-mode="fill">补建城市并生成水路</button></div><button class="st-link" data-act="placeRoadCities">手动放置城市</button>';
            }
            else
                generation += '<p class="st-note">先画出可以放置城市的陆地。</p><button class="st-link" data-step="outline">去画陆地</button>';
        }
        else {
            generation += '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-kind="land" data-mode="all">生成陆路</button><button class="btn ghost" data-act="autoRoads" data-kind="land" data-mode="fill">补充陆路</button></div><div class="st-row"><button class="btn ghost" data-act="autoRoads" data-kind="water" data-mode="all">生成水路</button><button class="btn ghost" data-act="autoRoads" data-kind="water" data-mode="fill">补充水路</button></div>';
        }
        const genWorld = generation + '<p class="st-note">陆路连接同一陆块上的城市，航线连接可通航水域的港口。生成会更新自动路线，补充会保留可用路线。手绘路线保留。</p>' + (S.roadResult ? `<p class="st-p" role="status">${esc(S.roadResult)}</p>` : '');
        const genLocal = d.cultures.length ? cultureSelector(d) + (C.entity(d, 'culture', S.sel.culture) ? '<div class="st-row"><button class="btn ghost" data-act="autoRoads" data-scope="culture" data-mode="fill" data-kind="land">补充本文明的陆路</button><button class="btn ghost" data-act="autoRoads" data-scope="culture" data-mode="fill" data-kind="water">补充本文明的水路</button></div><p class="st-note">连接本文明已有城址，保留现有路线。</p>' : '<p class="st-note">先选择要编辑的文明。</p>') : '';
        // 1.5.0 统一排版：自动生成在最上面（先全世界、再本文明），再是手动编辑、待处理、统计与修复
        let h = genBlock('roads', '交通', genWorld, genLocal, '本文明', d.modes.roads === 'empty' && d.modes.waterways === 'empty' || !!S.roadResult, chip(d.modes.roads) + chip(d.modes.waterways));
        if (dr) {
            const title = dr.kind === 'land' ? '正在画陆路' : '正在画水路';
            h += sec(title, '<p class="st-p">已定起点。点终点画出直线，再加节点调整路线。</p><div class="st-row"><button class="btn ghost" data-act="cancelRoad">取消绘制</button></div>');
        }
        else if (r) {
            const info = C.roadInfo(d, r), A = d.cities.find(c => c.id === r.a), B = d.cities.find(c => c.id === r.b);
            h += sec(r.kind === 'land' ? '选中的道路' : '选中的航线', `<label class="st-num"><span>等级</span><select data-road="cls" ${r.needsRebuild ? 'disabled' : ''}>${gradeOptions(roadClasses(r.kind), r.cls)}</select></label>
        <p class="st-p">连接：${A ? esc(A.name) : '（地图节点）'} — ${B ? esc(B.name) : '（地图节点）'}<br>途经：${info.countries.map(id => esc(C.entity(d, 'country', id)?.name || '')).join('、') || '无主之地'}${info.provinces.length ? `（${info.provinces.length} 个省）` : ''}</p>
        ${r.needsRebuild ? '<p class="st-note warn">城市位置已改变，请先重算或删除该路线。</p>' : ''}
        ${r.needsRebuild ? '' : `<div class="st-subhead">路线节点（${C.roadKnots(editingRoad(r)).length / 2}）</div>
          <p class="st-note">点线上任意位置加节点，拖动节点调整弯度。</p>
          <div class="st-row">${roadNodeButtons(r)}</div>`}
        <div class="st-row"><button class="btn ghost" data-act="delRoad">删除路线</button></div>`);
        }
        else {
            const guide = drawing ? '点起点，再点终点画出直线。之后在线上加节点，拖动调弯。' : '选中地图上的路线，即可加节点、调弯或修改等级。';
            h += sec('手动编辑', `<p class="st-p">${guide}</p><div class="st-row"><button class="btn ghost" data-tool="select">选取路线</button><button class="btn ghost" data-tool="road">画陆路</button><button class="btn ghost" data-tool="waterway">画水路</button></div>`);
        }
        if (stale)
            h += sec('路线待处理', `<p class="st-note warn">${stale} 条路线因城市变动需要处理。补充对应路线，或删除失效路线，然后再应用地图。</p>`);
        h += sec('交通统计', `<p class="st-p">${ROADCLS.map(([key, name]) => `${name} ${counts[key]} 条`).join(' · ')}<br>水路 ${water} 条</p><label class="st-chk"><input type="checkbox" data-ov="rivers" ${S.ov.rivers ? 'checked' : ''} ${S.nat || d.rivers?.length ? '' : 'disabled'}> 显示河流</label>`);
        h += sec('交通修复', '<p class="st-note">按当前城市、海岸和湖岸重算自动陆路与航线，清理旧地图里的穿水道路和无港口航线。</p><div class="st-row"><button class="btn ghost" data-act="repairTransport">重算自动交通</button></div>');
        if (d.roads.length)
            h += sec('专题维护', '<div class="st-row"><button class="btn ghost" data-act="clearRoads">清空所有路线</button></div><p class="st-note">删除所有陆路与水路，可撤销。</p>');
        return h;
    }
    function checked() { ensureAnalysis(); if (S.checkDirty || !S.checkResult) {
        S.checkResult = C.check(doc(), S.A);
        const stale = doc().roads.filter(r => r.needsRebuild).length;
        if (stale) S.checkResult.unshift({ level: 'warn', text: `${stale} 条路线因城市变动而失效，请到「陆路与水路」重算自动交通或删除失效路线。` });
        S.checkDirty = false;
    } return S.checkResult; }
    function checkPanel() {
        const d = doc(), list = checked(), sm = C.summary(d, S.A);
        renderSteps();
        const rows = [['outline','海陆与地势',d.modes.terrain,`陆地 ${(sm.land * 100).toFixed(0)}%`],
            ['water','水系与气候',stepState('water'),natFresh(d) ? '已预演' : '生成时计算']];
        if (d.rivers?.length) {
            const n = d.rivers.filter(r => r.k === 'draw').length, cuts = d.rivers.length - n;
            rows.push(['water','河道','manual',n+' 条'+(cuts?' · 截断 '+cuts+' 处':'')]);
        }
        const magic=d.baseState?.magic;
        if (magic?.enabled) {
            const manual=magic.terrain && Array.isArray(magic.places);
            rows.push(['magic','魔法地貌',manual?'manual':'auto',!magic.terrain?'仅魔法之风':manual?magic.places.length+' 处':'自动选址']);
        }
        for (const k of worldLayers)
            rows.push([k,C.LAYER_NAME[k],d.modes[k],d[C.TABLE[k]].length+' 个']);
        rows.push(['province','城市',d.modes.cities,sm.cities+' 座'],['roads','陆路',d.modes.roads,sm.roads+' 条'],['roads','水路',d.modes.waterways,sm.waterways+' 条']);
        const entry=(step,title)=>{
            if (S.follow && app.isBuiltinEarth() && (GEO_STEPS.includes(step) || step==='magic')) return title;
            const target=step==='magic'?'data-act="editMagic"':`data-step="${step}"`;
            return `<button type="button" class="st-link" ${target}>${title} ›</button>`;
        };
        let h = sec('世界设定一览', `<table class="st-tab">${rows.map(([s,t,m,v])=>`<tr><td>${entry(s,t)}</td><td>${chip(m)}</td><td>${v}</td></tr>`).join('')}</table><p class="st-note">${!S.follow || d.buildMode ? '生成时可选择保留人文空白，或推演并填充细节。' : '编辑后应用到当前地图，或从历史页重新推演。'}</p>`);
        h += sec(`检查结果（${list.length}）`, list.length ? `<ul class="st-issues">${list.map((x, k) => `<li class="${x.level}"><span>${esc(x.text)}</span>${(x.fix || x.fixLayer) ? `<button class="st-link" data-fix="${k}">${x.fixLabel || '修复'}</button>` : ''}</li>`).join('')}</ul>` : '<p class="st-p">没有发现问题。</p>');
        h += sec('一键补全', `<p class="st-p">保留手绘内容，按地形和人口补全各图层。无人居住的地区可能仍无归属。</p><div class="st-row"><button class="btn ghost" data-act="completeAll">补全所有空白</button></div>`);
        h += `<div class="st-row st-cta"><button class="btn primary" data-step="history">下一步：生成历史</button></div>`;
        return h;
    }
    function historyPanel() {
        const canChoose = !S.follow || !!doc().buildMode;
        const errors = canChoose ? [] : checked().filter(x => x.level === 'error');
        return sec(S.follow ? '重新推演世界' : '生成世界', `<p class="st-p">${!S.follow || doc().buildMode ? '选择生成方式，可以调整文明时代、人口与军事设定。' : '从当前地形、城市和疆域推演完整历史。完成后保存到这张地图。'}</p>
      ${errors.map(e => '<p class="st-note warn">' + esc(e.text) + '</p>').join('')}
      <button class="btn primary" data-act="buildHistory" ${errors.length ? 'disabled' : ''}>${S.follow ? '重新推演并保存' : '生成世界'}</button>`);
    }
    function renderLegend() {
        const el = $('stLegend');
        if (!el)
            return;
        const L = curLayer(), d = doc();
        if (S.step === 'roads' && !S.ro) {
            el.innerHTML = ROADCLS.map(([key, name]) => `<span><i class="ed-road-swatch" style="background:${ROAD_STYLE.land[key][0]};height:${ROAD_STYLE.land[key][1]}px"></i>${name}</span>`).join('') + '<span><i class="ed-road-swatch water"></i>水路</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'biome' && S.nat) {
            const used = new Set();
            for (const b of S.nat.biome)
                if (b !== 255)
                    used.add(b);
            el.innerHTML = [...used].sort((a, b) => a - b).map(b => `<span><i style="background:${BIOMES[b] ? BIOMES[b][1] : '#ccc'}"></i>${BIOMES[b] ? BIOMES[b][0] : b}</span>`).join('');
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'pann') {
            el.innerHTML = '<span><i style="background:#e9d8a6"></i>干旱</span><span><i style="background:#9fd3a8"></i>适中</span><span><i style="background:#2f7fb8"></i>多雨</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'water' && S.ov.nature === 'tann') {
            el.innerHTML = '<span><i style="background:#3d6fb6"></i>寒冷</span><span><i style="background:#f3efc4"></i>温和</span><span><i style="background:#d2533d"></i>炎热</span>';
            el.hidden = false;
            return;
        }
        if (S.step === 'province' && (editingCities() || S.ov.suit) && !S.ro && !S.compare) {
            const entries = [];
            if (d.cities.length)
                entries.push('<span>● 城市</span>');
            if (d.countries.length)
                entries.push('<span>━ 国界</span>');
            if (d.provinces.length)
                entries.push('<span>┄ 省界</span>');
            if (S.ov.suit)
                entries.push(S.suit ? '<span><i style="background:rgba(40,40,40,.45)"></i>不宜</span><span><i style="background:#e9b150"></i>适宜</span>' : '<span>正在计算建城适宜度…</span>');
            el.innerHTML = entries.join('');
            el.hidden = !entries.length;
            return;
        }
        el.hidden = true;
        void L;
        void d;
    }
    // ---------- 撤销与变更 ----------
    // 撤销栈：最多 80 步，且总量不超过约 320 MB（大世界的整层快照较大，超出时丢弃最早的步骤）
    const recBytes = record => {
        if (record.bytes != null)
            return record.bytes;
        const seen = new Set();
        function size(value) {
            if (typeof value === 'string')
                return 16 + 2 * value.length;
            if (value == null || typeof value !== 'object')
                return 8;
            if (seen.has(value))
                return 0;
            seen.add(value);
            if (ArrayBuffer.isView(value)) {
                const buffer = value.buffer, bytes = seen.has(buffer) ? 0 : buffer.byteLength;
                seen.add(buffer);
                return 64 + bytes;
            }
            let bytes = 32;
            if (Array.isArray(value)) {
                for (const item of value)
                    bytes += typeof item === 'number' ? 8 : 8 + size(item);
            }
            else {
                for (const key of Object.keys(value))
                    bytes += 16 + 2 * key.length + size(value[key]);
            }
            return bytes;
        }
        return record.bytes = size(record);
    };
    function push(rec) {
        S.redo.length = 0;
        const limit = 320e6;
        if (recBytes(rec) > limit) {
            S.undo.length = 0;
            toast('本次修改超过 320 MB 撤销容量，已清空撤销历史。');
            return;
        }
        S.undo.push(rec);
        let total = S.undo.reduce((sum, r) => sum + recBytes(r), 0);
        while (S.undo.length > 80 || total > limit)
            total -= recBytes(S.undo.shift());
    }
    const kindOf = r => (r.type === 'countryAttr' || r.type === 'cityMove' || r.type === 'provinceCity' || r.type === 'roadClass' || r.type === 'roadEdit') || (r.type === 'state' && r.before && r.before.parts.every(p => p === 'cities' || p === 'roads' || p === 'rivers')) ? 'objects' : r.type === 'terrain' || (r.type === 'state' && r.before && r.before.parts.includes('terrain')) ? 'terrain' : 'label';
    function refreshAfterUndo(r, dir) {
        if (r.before?.parts?.includes('magic')) {
            S.nat=S.natureBinding=S.natPainted=null;
            renderTools();
        }
        if (kindOf(r) === 'terrain')
            S.liveLakeCells = null;
        if (r.before?.parts?.includes('roads'))
            S.roadResult = null;
        const d = doc();
        if (S.city != null && !d.cities.some(c => c.id === S.city))
            S.city = null;
        if (S.road != null && !d.roads.some(road => road.id === S.road))
            S.road = null;
        if (r.type === 'roadEdit' || S.road == null)
            S.roadNode = null;
        for (const layer of C.LABELS)
            if (S.sel[layer] != null && !C.entity(d, layer, S.sel[layer]))
                S.sel[layer] = null;
        if (S.sel.language != null && C.entity(d, 'language', S.sel.language)?.culture !== S.sel.culture) S.sel.language = null;
        if (S.provCountry != null && !C.entity(d, 'country', S.provCountry))
            S.provCountry = null;
        if (r.type === 'cityMove' && S.step === 'province' && S.city != null)
            showProvinceCity(S.city);
        changed(kindOf(r), r.type === 'terrain' ? r.rect : null, r, dir);
        setPending(differsFromBase());
    }
    function undo() { const r = S.undo.pop(); if (!r) {
        toast('没有可撤销的操作');
        return;
    } C.applyRecord(doc(), r, -1); S.redo.push(r); refreshAfterUndo(r, -1); }
    function redo() { const r = S.redo.pop(); if (!r)
        return; C.applyRecord(doc(), r, 1); S.undo.push(r); refreshAfterUndo(r, 1); }
    function analysisLakes(st) {
        const lakes = st.doc.generatedLakes || st.doc.currentLakes || st.baseDoc?.currentLakes;
        if (!lakes)
            return null;
        if (st.lakePreviewRev === st.doc.terrainRev)
            return st.lakePreview?.lake || null;
        return lakes;
    }
    function sameLakeMask(a, b) {
        if (a === b)
            return true;
        if (!a || !b)
            return !(a || b)?.includes(1);
        if (a.length !== b.length)
            return false;
        for (let i = 0; i < a.length; i++)
            if (a[i] !== b[i])
                return false;
        return true;
    }
    function analysisInput(st) {
        const { W, H, terrain } = st.doc;
        st.analysisLakeMask = analysisLakes(st);
        return { W, H, terrain, fineLakes: st.analysisLakeMask };
    }
    function analyzeNow(st = S) {
        st.analysisToken = (st.analysisToken || 0) + 1;
        st.analysisWorker?.terminate();
        st.analysisWorker = null;
        st.A = TerrainAnalysis.analyze(analysisInput(st));
        st.analysisRev = st.doc.terrainRev;
        st.suit = null;
        st.checkDirty = true;
    }
    function scheduleAnalysis() {
        const st = S, d = doc(), rev = d.terrainRev, token = st.analysisToken = (st.analysisToken || 0) + 1;
        st.suit = null;
        st.analysisWorker?.terminate();
        st.analysisWorker = null;
        let worker = null;
        const finish = () => {
            worker?.terminate();
            if (st.analysisWorker === worker)
                st.analysisWorker = null;
            return on && S === st && st.doc === d && st.analysisToken === token && d.terrainRev === rev && !st.stroke;
        };
        const renderAnalysis = () => {
            renderPanel();
            if (!follow())
                st.baseDirty = true;
            draw();
        };
        const reportError = error => {
            if (!finish())
                return;
            console.warn('地形分析 Worker 失败', error.message);
            try {
                analyzeNow(st);
                renderAnalysis();
            }
            catch (err) {
                toast('地形分析失败：' + err.message);
            }
        };
        try {
            worker = st.analysisWorker = TerrainAnalysis.start(analysisInput(st), analysis => {
                if (!finish())
                    return;
                st.A = analysis;
                st.analysisRev = rev;
                st.checkDirty = true;
                renderAnalysis();
            }, reportError);
        }
        catch (error) {
            reportError(error);
        }
    }
    function ensureAnalysis() { if (S.analysisRev !== doc().terrainRev)
        analyzeNow(); }
    // 自然海岸：地形改动停下来后再算（倒角距离 + 采样器），算好后预览换成自然海岸——跟随地图时补画新海岸，空世界整幅出 2 倍精度底图
    function scheduleCoast(now, retry = false) {
        if (!S.follow) {
            S.liveBox = null;
            if (now && S.anyChange !== false) scheduleLakePreview(S);
            return;
        }
        clearTimeout(S.coastT); if (!retry)
        S.coastAttempts = 0; S.coastJob = (S.coastJob || 0) + 1; S.coastWorker?.terminate(); S.coastWorker = null; const state = S; S.coastT = setTimeout(() => { if (!on || S !== state)
        return; S.coastT = null; if (S.stroke) {
        scheduleCoast(false, true);
        return;
    } const box = S.fullCoastPending ? null : S.liveBox; try {
        buildCoast(box);
    }
    catch (e) {
        coastFailed(state, state.coastJob, e.message);
    } }, now ? 0 : 120); }
    function coastFailed(st, job, error) { if (S !== st || !on || st.coastJob !== job)
        return; console.warn('海岸分析失败', error); if ((st.coastAttempts || 0) < 2) {
        st.coastAttempts = (st.coastAttempts || 0) + 1;
        toast('海岸预览更新失败，正在重试…');
        scheduleCoast(false, true);
    }
    else
        toast('海岸预览更新失败，请再次编辑以重试。草稿改动仍会保存。'); }
    // Rebuild only the area affected by a live stroke. The field is capped at 12
    // cells, so a 14-cell halo gives the same result as
    // a whole-world calculation while keeping pointer moves responsive.
    function updateLiveTerrain(box) {
        const d = doc(), { W, H, terrain: T } = d, pad = 14;
        // The coast source is stable for a stroke except inside its latest footprint.
        // Build it once, then update only those cells; never rescan/copy the world on
        // every pointer event. A new stroke or replaced input arrays invalidate it.
        const st = S.stroke, B = terrainBase().T, makeSource = () => C.coastSource(d, B);
        let cache = st?._liveCoastSource;
        if (!cache || cache.doc !== d || cache.terrain !== T || cache.base !== B || cache.precise !== d.preciseOutline || cache.origin !== d.preciseOrigin) {
            let source = makeSource();
            if (source !== d && source.terrain === T)
                source = { ...source, terrain: Float32Array.from(T) };
            cache = { doc: d, terrain: T, base: B, precise: d.preciseOutline, origin: d.preciseOrigin, source };
            if (st)
                st._liveCoastSource = cache;
        }
        const yb0 = Math.max(0, Math.floor(box[1]) - 1), yb1 = Math.min(H, Math.ceil(box[3]) + 1), xb0 = Math.floor(box[0]) - 1, width = Math.min(W, Math.ceil(box[2]) - xb0 + 1);
        if (cache.source === d && d.preciseOutline) {
            let hasPrecise = false;
            for (let y = yb0; y < yb1 && !hasPrecise; y++)
                for (let x = 0; x < width; x++)
                    if (d.preciseOutline[y * W + ((xb0 + x) % W + W) % W]) {
                        hasPrecise = true;
                        break;
                    }
            if (hasPrecise) {
                let source = makeSource();
                if (source !== d && source.terrain === T)
                    source = { ...source, terrain: Float32Array.from(T) };
                cache.source = source;
            }
        }
        const coastDoc = cache.source, CT = coastDoc.terrain;
        if (coastDoc !== d)
            for (let y = yb0; y < yb1; y++)
                for (let x = 0; x < width; x++) {
                    const i = y * W + ((xb0 + x) % W + W) % W, precise = d.preciseOutline?.[i];
                    CT[i] = precise && precise !== 3 && (T[i] > 0) !== (B[i] > 0) ? B[i] : T[i];
                }
        let ox0 = Math.floor(box[0]) - pad, ox1 = Math.ceil(box[2]) + pad;
        const oy0 = Math.max(0, Math.floor(box[1]) - pad), oy1 = Math.min(H, Math.ceil(box[3]) + pad);
        if (ox1 - ox0 >= W) {
            ox0 = 0;
            ox1 = W;
        }
        let cx0 = ox0 - pad, cx1 = ox1 + pad;
        if (cx1 - cx0 >= W) {
            cx0 = 0;
            cx1 = W;
        }
        const cy0 = Math.max(0, oy0 - pad), cy1 = Math.min(H, oy1 + pad), cw = cx1 - cx0, ch = cy1 - cy0;
        const terrain = new Float32Array(cw * ch), strength = new Uint8Array(cw * ch), precise = d.preciseOutline ? new Uint8Array(cw * ch) : null, base = new Float32Array(cw * ch);
        for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
                const i = (cy0 + y) * W + ((cx0 + x) % W + W) % W, j = y * cw + x;
                terrain[j] = CT[i];
                strength[j] = d.coastStrength[i];
                if (precise)
                    precise[j] = d.preciseOutline[i];
                base[j] = B[i];
            }
        const local = { W: cw, H: ch, terrain, coastStrength: strength, preciseOutline: precise }, field = C.coastField({ ...local, preciseOutline: null }), mask = base && C.flipMask(local, base);
        const previous = S.coast;
        const sdf = previous?.cs?.sdf || new Float32Array(W * H), hard = previous?.cs?.hard || new Uint8Array(W * H);
        const M = previous?.M || new Float32Array(W * H), F = flagsArr();
        for (let y = Math.max(0, oy0 - 2); y < Math.min(H, oy1 + 2); y++)
            for (let x = ox0 - 2; x < ox1 + 2; x++) {
                const xx = ((x % W) + W) % W, lx = ((xx - cx0) % W + W) % W, i = y * W + xx, j = (y - cy0) * cw + lx;
                sdf[i] = field.sdf[j];
                hard[i] = field.hard[j];
                M[i] = mask ? mask[j] : 0;
                F[i] = M[i] > 0 ? F[i] | FLAG_COAST : F[i] & ~FLAG_COAST;
            }
        cache.noiseAt ||= C.brushCoastNoise(d.seed, W * 2, d.coastV);
        const cs = C.coastSampler(coastDoc, W * 2, 1, { sdf, hard }, undefined, cache.noiseAt);
        S.coast = { M, cs, source: coastDoc };
        S.dirtyBox = [ox0, oy0, ox1, oy1];
    }
    // 距离场只由海陆符号和硬边决定；采样时仍读取当前高程与海岸强度。
    function coastSamplerCached(d, FW, amp, field) {
        const T = d.terrain, weights = d.coastStrength, old = S.coastSamplerCache;
        let same = old && old.terrain === T && old.weights === weights && old.W === d.W && old.H === d.H && old.seed === d.seed && old.FW === FW && old.amp === amp;
        if (same)
            for (let i = 0; i < T.length; i++)
                if (old.topology[i] !== ((T[i] > 0 ? 1 : 0) | (weights && weights[i] === 0 ? 2 : 0))) {
                    same = false;
                    break;
                }
        if (same)
            return old.sampler;
        const topology = new Uint8Array(T.length);
        for (let i = 0; i < T.length; i++)
            topology[i] = (T[i] > 0 ? 1 : 0) | (weights && weights[i] === 0 ? 2 : 0);
        const sampler = C.coastSampler(d, FW, amp, field);
        S.coastSamplerCache = { terrain: T, weights, W: d.W, H: d.H, seed: d.seed, FW, amp, topology, sampler };
        return sampler;
    }
    function buildCoast(box) {
        const st = S, d = doc(), rev = d.terrainRev, job = st.coastJob, B = terrainBase().T;
        const worker = st.coastWorker = new Worker('app/creation-coast-worker.js?build=1704');
        worker.onmessage = e => {
            worker.terminate();
            if (st.coastWorker === worker)
                st.coastWorker = null;
            if (S !== st || !on || st.doc !== d || st.coastJob !== job || d.terrainRev !== rev || st.stroke)
                return;
            if (e.data.error) {
                coastFailed(st, job, e.data.error);
                return;
            }
            const M = e.data.mask, F = flagsArr();
            for (let i = 0; i < F.length; i++)
                F[i] = M && M[i] > 0 ? F[i] | FLAG_COAST : F[i] & ~FLAG_COAST;
            const coastDoc = M ? C.coastSource(d, B) : d;
            st.coast = { rev, M, cs: M ? coastSamplerCached(coastDoc, d.W * 2, 1, e.data.field) : null, source: coastDoc };
            st.liveBox = null;
            st.fullCoastPending = false;
            st.rev = (st.rev || 0) + 1;
            if (box) {
                const old = st.dirtyBox;
                st.dirtyBox = old ? [Math.min(old[0], box[0]), Math.min(old[1], box[1]), Math.max(old[2], box[2]), Math.max(old[3], box[3])] : box;
            }
            else
                st.dirtyBox = null;
            draw();
        };
        worker.onerror = e => { worker.terminate(); if (st.coastWorker === worker)
            st.coastWorker = null; coastFailed(st, job, e.message); };
        worker.onmessageerror = () => { worker.terminate(); if (st.coastWorker === worker)
            st.coastWorker = null; coastFailed(st, job, '返回结果无效'); };
        worker.postMessage({ doc: { W: d.W, H: d.H, terrain: d.terrain, coastStrength: d.coastStrength, preciseOutline: d.preciseOutline }, base: B });
    }
    function changed(kind, rect, record, dir = 1) {
        S.roadView = null;
        if (kind === 'terrain' || record?.before?.parts?.includes('culture') || record?.layer === 'culture' || curLayer() === 'culture')
            S.cultureOutline = null;
        if ((S.step === 'people' && kind !== 'objects') || (record?.type === 'state' && record.before.parts.some(k => ['culture', 'language', 'religion'].includes(k)))) {
            S.suit = S.suitPending = null;
        }
        if (record?.type === 'entityName') {
            kind = 'objects';
            S.labelDirty = true;
            renderTools();
        }
        if (kind !== 'objects') {
            if (Array.isArray(S.previewChanges) && record?.type === 'label')
                S.previewChanges.push({ record, dir });
            else
                S.previewChanges = null;
            S.humanRevision = (S.humanRevision || 0) + 1;
        }
        const d = doc();
        if (kind === 'terrain' && !rect)
            S.liveLakeCells = null;
        if (kind === 'terrain' && rect) {
            const b = [rect[0] - 14, rect[1] - 14, rect[2] + 14, rect[3] + 14], old = S.dirtyBox;
            S.dirtyBox = old ? [Math.min(old[0], b[0]), Math.min(old[1], b[1]), Math.max(old[2], b[2]), Math.max(old[3], b[3])] : b;
        }
        else
            S.dirtyBox = null;
        if (kind === 'terrain') {
            if (S.nat && follow())
                app.map.draw();
            scheduleLakePreview(S);
            const sameLand = record?.type === 'terrain' && record.before.every((v, i) => (v > 0) === (record.after[i] > 0));
            S.suit = null;
            if (sameLand && S.analysisRev === d.terrainRev - 1)
                S.analysisRev = d.terrainRev;
            else
                scheduleAnalysis();
            const sameCoast = sameLand && S.coast?.rev === d.terrainRev - 1 && S.coast.source === d && !S.fullCoastPending &&
                record.coastBefore.every((v, i) => (v === 0) === (record.coastAfter[i] === 0) && record.preciseBefore[i] === record.preciseAfter[i]);
            if (sameCoast) {
                S.coast.rev = d.terrainRev;
                S.liveBox = null;
            }
            else {
                if (!rect)
                    S.fullCoastPending = true;
                scheduleCoast();
            }
            S.baseDirty = true;
            S.rect = null;
        }
        if (kind === 'terrain' && !GEO_STEPS.includes(S.step))
            rebuildAfterTerrainUndo();
        if (kind === 'terrain' && S.step === 'province' && S.ov.suit)
            refreshSuitability();
        if (kind !== 'objects' && (kind !== 'terrain' || !GEO_STEPS.includes(S.step)))
            S.labelDirty = true;
        markDirty(true, kind !== 'terrain');
        if (kind === 'terrain')
            renderTools();
        renderSteps();
        renderPanel();
        renderLegend();
        draw();
    }
    function markDirty(user, refreshPending = true) { S.dirty = true; if (user !== false)
        S.checkDirty = true; if (user !== false && S.opened)
        setPending(true, refreshPending); saveBadge(); clearTimeout(S.saveT); S.saveT = setTimeout(flushSave, 1200); }
    function setPending(v, refresh = true) {
        if (!!S.pending === !!v)
            return;
        S.pending = !!v;
        if (!on)
            return;
        if (refresh) {
            renderTools();
            renderPanel();
        }
        else
            ui.bar.querySelector('.ed-go')?.classList.toggle('pend', S.pending);
        saveBadge();
    }
    async function flushSave() {
        const st = S;
        if (!st)
            return;
        for (;;) {
            if (st.saveP) {
                await st.saveP;
                if (st.saveErr)
                    return;
                continue;
            }
            if (!st.dirty)
                return;
            if (st.stroke || dragCity?.moved) {
                clearTimeout(st.saveT);
                st.saveT = setTimeout(flushSave, 1200);
                return;
            }
            st.dirty = false;
            st.saveErr = null;
            const thumbnail = thumb();
            st.saveP = (async () => { try {
                await saveDraft(st.doc, thumbnail);
                if (st.worldKey)
                    linkDraft(st.worldKey, st.doc.id);
                st.savedAt = Date.now();
            }
            catch (e) {
                st.saveErr = e.message || String(e);
                st.dirty = true;
            }
            finally {
                st.saveP = null;
                if (S === st)
                    saveBadge();
            } })();
            if (S === st)
                saveBadge();
        }
    }
    async function saveNow() {
        if (S.stroke || dragCity?.moved) {
            toast('请先结束当前笔画或拖动，再保存草稿。');
            return;
        }
        const st = S;
        clearTimeout(st.saveT);
        await flushSave();
        if (S !== st || !on)
            return;
        if (st.saveErr)
            toast('保存失败：' + st.saveErr);
        else if (!st.follow)
            toast('草稿已保存，可从首页的「继续编辑草稿」打开。');
        else if (st.pending)
            toast('草稿已保存。要更新地图，请点击应用。');
        else
            toast('草稿已保存。');
    }
    function saveStatus() { return S.saveErr ? '保存失败' : S.saveP ? '正在保存…' : S.dirty ? '等待自动保存' : '已保存在本机'; }
    function saveButtonText() { return S.saveErr ? '重试保存' : S.saveP ? '保存中…' : '保存草稿'; }
    function saveBadge() {
        const el = $('stSave');
        if (!el)
            return;
        const tm = S.savedAt ? new Date(S.savedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
        const pending = S.follow && S.pending;
        el.innerHTML = S.saveErr ? `<b class="warn">保存失败：${esc(S.saveErr)}</b>` : S.dirty || S.saveP ? saveStatus() : S.savedAt ? `已保存 ${tm}${pending ? ' · <b class="warn">还没应用到地图</b>' : ''}` : pending ? '<b class="warn">有改动还没应用到地图</b>' : '没有改动';
        const ps = ui?.panel.querySelector('[data-draft-save]');
        if (ps)
            ps.textContent = saveStatus();
        const sb = ui && ui.bar.querySelector('.ed-save');
        if (sb)
            sb.textContent = saveButtonText();
    }
    function thumb() { try {
        if (S.follow && S.thumb)
            return S.thumb;
        const t = document.createElement('canvas');
        t.width = 256;
        t.height = 128;
        const g = t.getContext('2d');
        g.drawImage(ui.cv, 0, 0, 256, 128);
        return t.toDataURL('image/jpeg', 0.7);
    }
    catch (e) {
        return '';
    } }
    // ---------- 推演服务（Worker） ----------
    function busy(text) {
        S.busy = text;
        for (const node of [ui.panel, ui.strip, ui.bar, ui.tab])
            node.inert = !!text;
        ui.busy.hidden = !text;
        if (text)
            ui.busy.querySelector('span').textContent = text;
    }
    async function work(label, type, payload) {
        busy(label);
        try {
            const r = await (payload.bindNature ? callWithNature(type, payload) : app.call(type, payload));
            return r.data;
        }
        finally {
            busy(null);
        }
    }
    function cfgFor(d) { const st = baseState(d); return G.Config.toCfg(st); }
    function baseState(d) {
        const current = S?.follow ? app.state : null;
        const st = JSON.parse(JSON.stringify(d.baseState || current || G.Config.defaults()));
        // A linked draft follows the active map’s rerolled geography.
        if (current) st.rolls = G.Config.rollsOf(current);
        st.seed = d.seed | 0;
        st.res = d.W * 2;
        if (d.rivers?.length)
            st.rivers = JSON.parse(JSON.stringify(d.rivers));
        else
            delete st.rivers;
        delete st.terrainInput;
        delete st.creation;
        delete st.humanEdit;
        delete st.requiresLibraries;
        if (!st.libs)
            st.libs = G.Home.snapshot();
        if (!st.rlibs && G.RelLib)
            st.rlibs = G.RelLib.snapshot();
        if (!st.slibs && G.SpeciesLib)
            st.slibs = G.SpeciesLib.snapshot();
        return st;
    }
    async function tectonic() {
        const d = doc(), before = C.snapshotState(d, ['terrain']), cfg = cfgFor(d);
        const r = await work('板块构造推演中…', 'creationTerrain', { cfg });
        C.installGeneratedTerrain(d, r.full);
        d.terrainRev++;
        d.modes.terrain = 'auto';
        push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
        changed('terrain');
    }
    async function loadGeography(st) {
        const d = st.doc, rev = d.terrainRev, cfg = cfgFor(d), config = C.natureConfigKey(cfg), rivers = riverKey(d);
        if (st.nat && st.natRev === rev && st.natConfig === config && st.natRivers === rivers)
            return;
        busy('正在按当前地形推演气候、水系和农业适宜度…');
        const key = !magicChanged(d) && st.terrainComputedRev === rev && st.terrainComputedRivers === rivers && st.terrainPreview?.key;
        const { data: r } = await callWithNature('creationNature', { cfg, ...(key ? { previewKey: key, bindNature: true } : humanTerrainInput(d)) });
        if (!on || S !== st || rev !== d.terrainRev || rivers !== riverKey(d))
            throw Error('地形或河流在推演过程中已变化，请重试');
        C.setHumanLand(d, r.land, r.W, r.H);
        st.humanRevision = (st.humanRevision || 0) + 1;
        st.previewChanges = null;
        st.cultureOutline = null;
        st.checkDirty = true;
        keepSeatScores(d, r.seatScores);
        let n = 0;
        for (let k = 0; k + 1 < r.rivers.offs.length; k++)
            if (r.rivers.tiers ? r.rivers.tiers[k] <= 1 : r.rivers.pts[(r.rivers.offs[k + 1] - 1) * 7 + 2] / r.rivers.qth >= 2)
                n++;
        st.nat = { ...r, riverN: n, edits: d.rivers };
        st.natRev = rev;
        st.natRivers = rivers;
        st.natConfig = config;
        st.natPainted = null;
        if (follow())
            app.map.draw();
    }
    async function nature() {
        try {
            await loadGeography(S);
            renderAll();
            const unresolved = S.nat.rejectedRiverEdits?.length || 0;
            toast(unresolved ? '有 ' + unresolved + ' 处下游连接被地形阻隔或会形成回流，请调整末节点' : '水系与气候已更新，主要河段 ' + S.nat.riverN + ' 条');
        }
        finally {
            busy(null);
        }
    }
    async function callWithNature(type, payload) {
        const state = S, d = state.doc, rev = d.terrainRev, config = C.natureConfigKey(payload.cfg);
        const assertCurrent = () => {
            if (!on || S !== state || d.terrainRev !== rev || C.natureConfigKey(cfgFor(d)) !== config)
                throw Error('地形或世界设置已变化，请按当前地图重新操作');
        };
        let response = await app.call(type, payload);
        assertCurrent();
        if (response.needsTerrain) {
            // A worker restart or a world commit can retire a reference. Rebind once
            // using this session's validated original world or authored physical grid.
            state.natureBinding = null;
            const { natureKey, useCurrentNature, ...request } = payload;
            response = await app.call(type, { ...request, ...humanTerrainInput(d, true) });
            assertCurrent();
        }
        if (response.natureRef)
            state.natureBinding = { ...response.natureRef, rev, config, rivers: riverKey(d), base: state.baseDoc, full: state.full?.full };
        return response;
    }
    function humanTerrainInput(d, fullInput = false) {
        if(magicChanged(d))return {bindNature:true,heightmap:publicationTerrain(d)};
        const ref = S.natureBinding;
        // 绑定的水系是按当时的手绘河流算的：河流改了（加河、拖节点、改段宽）就要重算，不能沿用
        if (!fullInput && ref && d.terrain === S.doc.terrain && ref.rev === d.terrainRev && ref.rivers === riverKey(d) && ref.base === S.baseDoc &&
            ref.full === S.full?.full && ref.config === C.natureConfigKey(cfgFor(d)))
            return { bindNature: true, natureKey: ref.key, useCurrentNature: ref.current };
        const base = S.baseDoc;
        if (S.follow && base && S.full && !terrainDiffers(d, S.baseT, base) &&
            !d.coastStrength.some((v, i) => v !== base.coastStrength[i] || d.reliefStrength[i] !== base.reliefStrength[i] ||
                (d.sculptOrigin?.[i] || 0) !== (base.sculptOrigin?.[i] || 0))) {
            return { bindNature: true, useCurrentNature: true, referenceElev: S.full.full };
        }
        if (S.follow && S.full) {
            const physicalElev = C.composite(d, S.full).elev;
            const outlineLakes = (d.generatedLakes || S.baseDoc?.currentLakes) ? C.outlineLakes(d, physicalElev, S.full) : undefined;
            return { bindNature: true, physicalElev, outlineLakes, referenceElev: S.full.full };
        }
        const raster = d === S.doc && blankRaster(S);
        const hm = raster ? C.rasterHeightmap(raster, raster.outlineLakes) : C.heightmap(d);
        return { bindNature: true, heightmap: hm };
    }
    const worldLayers = ['culture', 'language', 'religion', 'country', 'province'];
    async function regenerateLayer(d, layer, { mode = 'fill', country = null, culture = null, count = null, publish = false } = {}) {
        updateHumanLand();
        const human = C.humanView(d);
        let languageCultures;
        if (layer === 'language') {
            const pending = new Set();
            for (let i = 0; i < human.land.length; i++) {
                const id = human.layers.culture[i];
                if (human.land[i] && id >= 0 && (culture == null || id === culture) &&
                    (mode !== 'fill' || human.layers.language[i] === -1))
                    pending.add(id);
            }
            languageCultures = d.cultures.filter(c => pending.has(c.id)).map(c => c.id);
        }
        let result;
        if (culture != null && !C.entity(d, 'culture', culture))
            throw Error('请先选择文明');
        if (culture != null && !human.layers.culture.some((v, i) => v === culture && human.land[i]))
            throw Error('请先在地图上画出该文明的范围');
        if (languageCultures ? !languageCultures.length : mode === 'fill' && !human.layers[layer].some((v, i) => (layer === 'country' ? v === -1 : v < 0) && human.land[i] && (culture == null || human.layers.culture[i] === culture) &&
            (layer !== 'province' || (country == null ? human.layers.country[i] >= 0 : human.layers.country[i] === country)))) {
            return { changed: 0, added: 0, updated: 0, removed: 0 };
        }
        if (layer === 'country' && mode === 'fill' && !publish && culture == null && human.layers.country.some((id, i) => id >= 0 && human.land[i])) {
            const { field } = await work('按现有国界补全无主陆地…', 'creationTheme', { cfg: cfgFor(d), ...humanTerrainInput(d), layer, countryOwners: human.layers.country });
            return C.applyCountryClaims(d, field);
        }
        if (layer === 'province') {
            const countries = d.countries.filter(c => country == null || c.id === country).map(c => ({ creation: c.id, name: c.name }));
            if (!countries.length)
                throw Error('请先创建国家');
            const provinceDraft = { countries, country: human.layers.country, land: human.land, cities: d.cities, roads: d.roads,
                language: d.layers.language, languages: d.languages, culture: d.layers.culture, cultures: d.cultures, usedNames: [...C.usedNames(d)], count };
            result = await work('按当前国界与城址划分省份…', 'creationProvinces', { cfg: cfgFor(d), ...humanTerrainInput(d), provinceDraft });
        }
        else {
            const cfg = cfgFor(d), table = C.TABLE[layer], terrain = humanTerrainInput(d), baseline = S.baseDoc;
            if (count)
                cfg[table] = count;
            // A saved majority map includes the accumulated historical changes. Use it
            // directly when the requested settings and its cultural input still match.
            const sameCultures = layer === 'culture' || baseline && d.cultures.length === baseline.cultures.length && d.cultures.every((c, i) => {
                const old = baseline.cultures[i];
                return c.id === old.id && c.libraryId === old.libraryId && c.species === old.species && c.subsistence === old.subsistence && c.origin?.[0] === old.origin?.[0] && c.origin?.[1] === old.origin?.[1];
            }) &&
                human.layers.culture.every((v, i) => v === baseline.human.layers.culture[i]);
            const sameCountryInputs = layer !== 'country' || baseline && ['cities', 'roads', 'languages', 'religions'].every(k => JSON.stringify(d[k]) === JSON.stringify(baseline[k])) && ['language', 'religion'].every(k => human.layers[k].every((v, i) => v === baseline.human.layers[k][i]));
            const readCurrent = !publish && !languageCultures && culture == null && !!terrain.useCurrentNature && (layer !== 'country' || mode === 'fill') && sameCountryInputs && sameCultures && (!count || count === cfgFor(d)[table]);
            const draftCultures = layer !== 'culture' && d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null;
            const sites = culture == null ? d.cities : d.cities.filter(c => C.humanAt(d, 'culture', c.x, c.y) === culture);
            result = await work('正在补全' + C.LAYER_NAME[layer] + '分布…', 'creationTheme', { cfg, ...terrain, layer, readCurrent, draftCultures,
                ...(languageCultures && { languageCultures, languageCount: count, fineCultures: human.layers.culture,
                    languageUsedNames: d.languages.filter(l => mode === 'fill' || !languageCultures.includes(l.culture) || l.src !== 'auto').map(l => l.name) }),
                ...(layer === 'country' && { ...cityRegionInput(d), siteCulture: culture, transportCities: sites.length ? sites : undefined,
                    countryRoads: sites.length && d.roads.length ? d.roads : undefined }) });
        }
        const change = C.applyGeneratedLayer(d, layer, result, { mode, country, culture, languageCultures });
        if (layer === 'province') {
            keepSeatScores(d, result.seatScores);
            const ids = d.provinces.filter(p => country == null || p.country === country).map(p => p.id);
            if (C.ensureProvinceSeats(d, ids))
                change.updated++;
        }
        return change;
    }
    function seatScoresReady(d) {
        return !!d._seatScores && d._seatRev === d.terrainRev && d._seatSeed === d.seed;
    }
    function keepSeatScores(d, scores) {
        if (!scores || scores.length !== d.W * d.H)
            throw Error('治所适宜度网格与地形不一致');
        d._seatScores = scores;
        d._seatRev = d.terrainRev;
        d._seatSeed = d.seed;
    }
    async function prepareSeatScores(d) {
        if (seatScoresReady(d))
            return true;
        const session = S, rev = d.terrainRev, seed = d.seed;
        busy('正在按地形、水源与农业潜力计算治所选址…');
        try {
            const { data } = await callWithNature('creationSeatScores', { cfg: cfgFor(d), ...humanTerrainInput(d) });
            if (!on || S !== session || d.terrainRev !== rev || d.seed !== seed)
                return false;
            keepSeatScores(d, data.seatScores);
            return true;
        }
        catch (err) {
            if (S === session)
                toast('治所选址计算失败：' + err.message);
            return false;
        }
        finally {
            if (S === session)
                busy(null);
        }
    }
    function cityRegionInput(d) {
        const district = k => d[C.TABLE[k]].length ? { rows: d[C.TABLE[k]], layer: d.layers[k] } : null;
        return { draftCultures: d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null,
            siteRegions: { language: district('language'), religion: district('religion') } };
    }
    async function refreshSuitability() {
        const state = S, d = doc(), rev = d.terrainRev, seed = d.seed;
        if (S.suit && S.suitRev === rev && S.suitSeed === seed)
            return;
        if (S.suitPending?.rev === rev && S.suitPending.seed === seed)
            return;
        const request = S.suitPending = { rev, seed };
        try {
            const { data } = await callWithNature('creationSuitability', { cfg: cfgFor(d), ...humanTerrainInput(d), ...cityRegionInput(d) });
            if (S !== state || S.suitPending !== request || d.terrainRev !== rev || d.seed !== seed)
                return;
            if (data?.values?.length !== d.W * d.H)
                throw Error('适宜度网格与地图不一致');
            const canvas = document.createElement('canvas');
            canvas.width = d.W;
            canvas.height = d.H;
            const g = canvas.getContext('2d'), img = g.createImageData(d.W, d.H);
            const land = C.humanView(d).land, fw = d.W * 2;
            for (let i = 0; i < data.values.length; i++) {
                const x = i % d.W, y = Math.floor(i / d.W), j = y * 2 * fw + x * 2;
                if (!(land[j] || land[j + 1] || land[j + fw] || land[j + fw + 1]))
                    continue;
                const v = data.values[i], k = i * 4;
                img.data[k] = 36 + 197 * v;
                img.data[k + 1] = 38 + 139 * v;
                img.data[k + 2] = 38 + 42 * v;
                img.data[k + 3] = 94;
            }
            g.putImageData(img, 0, 0);
            keepSeatScores(d, data.seatScores);
            S.suit = data.values;
            S.suitCanvas = canvas;
            S.suitRev = rev;
            S.suitSeed = seed;
            if (S.ov.suit) {
                renderPanel();
                renderLegend();
                draw();
            }
        }
        catch (err) {
            if (S === state && S.suitPending === request && S.ov.suit) {
                S.ov.suit = false;
                renderPanel();
                renderLegend();
                draw();
                toast('适宜度计算失败：' + err.message);
            }
        }
        finally {
            if (state.suitPending === request)
                state.suitPending = null;
        }
    }
    async function regenerateCities(d, mode = 'fill', target = null, culture = null) {
        const cfg = cfgFor(d);
        let sites = d.cities;
        if (culture != null) {
            const h = C.humanView(d);
            let area = 0, land = 0;
            for (let i = 0; i < h.land.length; i++)
                if (h.land[i]) {
                    land++;
                    if (h.layers.culture[i] === culture)
                        area++;
                }
            if (!area)
                throw Error('请先画出当前文明的范围');
            sites = sites.filter(city => C.humanAt(d, 'culture', city.x, city.y) === culture);
        }
        if (target)
            cfg.towns = Math.max(1, Math.round(target));
        else if (culture != null)
            cfg.towns = null;
        if (cfg.towns && mode === 'fill' && sites.length >= cfg.towns)
            return { added: 0, removed: 0, reached: true };
        const preserved = mode === 'all' ? sites.filter(c => c.src !== 'auto') : sites;
        if (cfg.towns && mode === 'all' && preserved.length >= cfg.towns)
            return C.mergeGeneratedCities(d, [], mode, cfg.towns);
        const r = await work('世界生成器正在推演城市…', 'creationCities', { cfg, ...humanTerrainInput(d), ...cityRegionInput(d),
            siteCulture: culture, preserveCities: preserved.map(c => ({ name: c.name, x: c.x, y: c.y })) });
        if (!Array.isArray(r?.cities))
            throw Error('城市选址没有返回结果');
        if (!r.cities.length)
            return { added: 0, removed: 0 };
        const candidates = culture == null ? r.cities : r.cities.filter(c => C.humanAt(d, 'culture', c.x, c.y) === culture);
        if (!candidates.length)
            return { added: 0, removed: 0 };
        return C.mergeGeneratedCities(d, candidates, mode, r.target + d.cities.length - sites.length);
    }
    async function humanSim() {
        const d = doc();
        if (!(await confirmBox('用人文推演生成全部人文？', '将在当前地形上运行世界生成器的人文推演，生成国家、省份、文化、语言、宗教、城市、陆路与水路，覆盖这些图层现有的内容（可撤销）。大约需要半分钟到一两分钟。', '开始生成')))
            return;
        const parts = ['country', 'province', 'culture', 'language', 'religion', 'cities', 'roads'], before = C.snapshotState(d, parts);
        const r = await work('人文推演中…', 'creationHuman', { cfg: cfgFor(d), ...humanTerrainInput(d) });
        if (!r)
            return;
        importHuman(d, r, 'auto');
        push({ type: 'state', before, after: C.snapshotState(d, parts) });
        changed('label');
        toast('人文已生成：可以继续修改任何一层');
    }
    // 交通重算复用世界生成器的人文道路/海运引擎，并以当前城市为节点。
    async function regenerateTransport(d, kinds, mode = 'fill', includeUnknown = false, culture = null) {
        const sites = culture == null ? d.cities : d.cities.filter(c => C.humanAt(d, 'culture', c.x, c.y) === culture);
        if (sites.length < 2)
            throw Error(culture == null ? '请先放置至少两座城市' : '请先在本文明内放置至少两座城市');
        if (sites.some(c => !cityLand(d, c.x, c.y) && !Number.isInteger(c.sourceIndex) && !Number.isInteger(c.sourceCreation)))
            throw Error('有城市位于水面，请先把城市移到陆地');
        const result = await work('按当前城址与地形推演路线…', 'creationTransport', {
            cfg: cfgFor(d), ...humanTerrainInput(d),
            kinds, draftCultures: d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null,
            ...(culture != null && { routeCulture: culture, fineCultures: C.humanView(d).layers.culture }),
            transportCities: sites.map(c => ({ id: c.id, name: c.name, x: c.x, y: c.y, size: c.size, type: c.type, existing: Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation) }))
        });
        if (!Array.isArray(result?.roads))
            throw Error('交通推演没有返回路线数据');
        const candidates = result.roads.filter(line => kinds.includes(line.kind) && line.pts?.length >= 4);
        const selected = new Set(kinds);
        const initial = d.roads.length;
        // 全部重算仅替换自动线；手绘线始终保留。补充时清理移动城市后失效的自动线。
        if (culture == null)
            d.roads = d.roads.filter(r => !selected.has(r.kind) || (r.src !== 'auto' && !(includeUnknown && r.src === 'unknown')) || (mode !== 'all' && !r.needsRebuild));
        const removed = initial - d.roads.length;
        // A shared corridor can serve several cities. Only a retained connection with
        // the same two endpoints counts as already present when filling the network.
        const endpointKey = (id, pts, i) => {
            if (id != null)
                return 'city/' + id;
            const x = ((pts[i] % d.W) + d.W) % d.W;
            return 'junction/' + x.toFixed(4) + '/' + pts[i + 1].toFixed(4);
        };
        const connectionKey = (kind, a, b, pts) => {
            const ends = [endpointKey(a, pts, 0), endpointKey(b, pts, pts.length - 2)].sort();
            return kind + '/' + ends.join('|');
        };
        const retained = new Set();
        for (const road of d.roads) {
            if (selected.has(road.kind) && road.pts?.length >= 4)
                retained.add(connectionKey(road.kind, road.a, road.b, road.pts));
        }
        let added = 0;
        for (const { kind, cls, pts, cityA, cityB } of candidates) {
            const a = sites[cityA]?.id ?? null, b = sites[cityB]?.id ?? null;
            if (retained.has(connectionKey(kind, a, b, pts)))
                continue;
            d.roads.push({ id: C.nextId(d), kind, cls, a, b, pts, src: 'auto' });
            added++;
        }
        if (added || removed) {
            for (const kind of selected) {
                const key = kind === 'land' ? 'roads' : 'waterways';
                d.modes[key] = d.roads.some(r => r.kind === kind && r.src !== 'auto') ? 'edited' : 'auto';
            }
            d.updated = Date.now();
        }
        return { added, removed, candidates: candidates.length };
    }
    async function generateRoads(d, kind, mode, addCities, repair = false, culture = null) {
        const kinds = repair ? ['land', 'water'] : [kind];
        const label = repair ? '交通线' : kind === 'land' ? '陆路' : '水路';
        const parts = addCities ? ['cities', 'roads'] : ['roads'];
        // Keep the live draft available to autosave while the two worker jobs run.
        const plan = { ...d, cities: addCities ? d.cities.map(city => ({ ...city })) : d.cities, roads: d.roads.slice(), modes: { ...d.modes } };
        const session = S;
        let cities = 0;
        try {
            busy(addCities ? '正在准备城市选址…' : '正在准备交通地形…');
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (addCities && plan.cities.length < 2) {
                const target = clamp(Math.round(S.opt.roadCityCount || 8), 2, 800);
                cities = (await regenerateCities(plan, 'fill', target)).added;
            }
            if (S !== session || !on)
                return;
            const r = plan.cities.length >= 2 ? await regenerateTransport(plan, kinds, mode, repair, culture) : { added: 0, removed: 0, candidates: 0 };
            // 城市不足时无法寻路，但仍能安全解除已失效的自动线；保留手工线路与有效支线。
            if (repair && plan.cities.length < 2) {
                plan.roads = plan.roads.filter(line => {
                    if (!line.needsRebuild || !['auto', 'unknown'].includes(line.src)) return true;
                    C.touch(plan, line.kind === 'land' ? 'roads' : 'waterways');
                    r.removed++;
                    return false;
                });
            }
            if (S !== session || !on)
                return;
            const prefix = cities ? `已补建 ${cities} 座城市。` : '';
            const noConnection = repair ? '这批城市之间没有可通行的路线。' : kind === 'land' ? '当前城市之间没有可通行的陆路。请在同一块可通行陆地上放置两座城市。' : '当前港口之间没有可通航的路线。请在同一片水域沿岸放置两座距离较近的城市。';
            S.roadResult = prefix + (plan.cities.length < 2 ? (r.removed ? `已清理 ${r.removed} 条失效路线，可撤销。城市不足两座，未生成新路线。` : '可用城市不足两座，请在陆地手动放置城市。')
                : !r.candidates ? noConnection + (r.removed ? `已清理 ${r.removed} 条旧${label}，可撤销。` : '')
                    : r.added || r.removed ? `新增 ${r.added} 条${label}，替换 ${r.removed} 条旧路线。现有${label} ${plan.roads.filter(v => kinds.includes(v.kind)).length} 条。`
                        : `已有线路已覆盖可生成的${label}，本次新增 0 条。`);
            if (r.candidates || r.removed || cities) {
                S.ov.roads = true;
                S.ov.cities = true;
                if (S.compare)
                    setCompare(false);
            }
            if (r.added || r.removed || cities) {
                const before = C.snapshotState(d, parts);
                if (cities)
                    d.cities = plan.cities;
                d.roads = plan.roads;
                d.modes = plan.modes;
                d.nextId = plan.nextId;
                d.updated = plan.updated;
                if (!d.roads.some(road => road.id === S.road)) {
                    S.road = null;
                    S.roadNode = null;
                }
                push({ type: 'state', before, after: C.snapshotState(d, parts) });
                changed('objects');
            }
            else {
                renderPanel();
                draw();
            }
        }
        catch (err) {
            if (S !== session || !on)
                return;
            S.roadResult = `${label}生成失败：${err.message}`;
            renderPanel();
        }
        finally {
            if (S === session)
                busy(null);
        }
        toast(S.roadResult);
    }
    // 把人文结果（推演结果或现有世界）写进底稿；全部标记为“自动生成”
    function importHuman(d, r, src) {
        if (r.seatScores)
            keepSeatScores(d, r.seatScores);
        const map = {};
        for (const table of [...C.LABELS.map(k => C.TABLE[k]), 'cities'])
            for (const e of r[table] || [])
                if (Number.isInteger(e.creation))
                    d.nextId = Math.max(d.nextId, e.creation + 1);
        for (const k of C.LABELS) {
            const list = r[C.TABLE[k]] || [], L = r[k];
            map[k] = list.map((e, j) => ({ id: C.nextId(d), name: e.name, color: e.color || C.color(j, k), src, sourceIndex: Object.hasOwn(e, 'sourceIndex') ? e.sourceIndex : j, sourceCreation: e.creation ?? null,
                ...(k === 'province' ? { country: null } : {}), ...(k === 'culture' ? { subsistence: e.subsistence || null, library: e.library, libraryId: e.libraryId, species: e.species } : {}), ...(k === 'religion' ? { lib: e.lib, type: e.type } : {}) }));
            if (k === 'province')
                map[k].forEach((ent, j) => { ent.country = map.country[r.provinces[j].country]?.id ?? null; });
            if (k === 'language')
                map[k].forEach((ent, j) => { ent.culture = map.culture[r.languages[j].culture]?.id ?? null; });
            d[C.TABLE[k]] = map[k];
            d.modes[k] = map[k].length ? 'auto' : 'empty';
            const ids = map[k].map(e => e.id);
            for (let i = 0; i < d.layers[k].length; i++)
                d.layers[k][i] = ids[L?.[i]] ?? -1;
        }
        map.country.forEach((e, j) => C.importCountry(e, r.countries[j], map, true));
        delete d.human;
        if (r.human) {
            const layers = {};
            for (const k of C.LABELS)
                layers[k] = Int16Array.from(r.human.layers[k], v => v < 0 ? v : map[k][v]?.id ?? -1);
            C.ensureHuman(d, { W: r.human.W, H: r.human.H, land: r.human.land, layers });
        }
        else
            C.ensureHuman(d);
        d.cities = (r.cities || []).map((c, j) => ({ id: C.nextId(d), name: c.name, x: c.x, y: c.y, size: c.size, pop: c.pop, type: c.type, capital: !!c.capital, src, sourceIndex: Object.hasOwn(c, 'sourceIndex') ? c.sourceIndex : j, sourceCreation: c.creation ?? null }));
        (r.cities || []).forEach((c, j) => { const p = map.province[c.seatProvince], city = d.cities[j]; if (p && city && c.province === c.seatProvince)
            p.autoSeat = city.id; });
        const near = (x, y) => { let best = null, dist = 1.5; for (const c of d.cities) {
            let dx = Math.abs(c.x - x);
            dx = Math.min(dx, d.W - dx);
            const dd = Math.hypot(dx, c.y - y);
            if (dd < dist) {
                dist = dd;
                best = c;
            }
        } return best; };
        d.roads = (r.roads || []).filter(l => l.pts.length >= 4).map((l, j) => ({ id: C.nextId(d), kind: l.kind, cls: l.cls, a: Object.hasOwn(l, 'cityA') ? (d.cities[l.cityA]?.id ?? null) : (near(l.pts[0], l.pts[1])?.id ?? null), b: Object.hasOwn(l, 'cityB') ? (d.cities[l.cityB]?.id ?? null) : (near(l.pts.at(-2), l.pts.at(-1))?.id ?? null), pts: l.pts.slice(), ...(l.knots && { knots: l.knots.slice() }), src: l.src || 'unknown', needsRebuild: !!l.needsRebuild, sourceIndex: j }));
        const roadMode = kind => { const lines = d.roads.filter(r => r.kind === kind); return !lines.length ? 'empty' : lines.some(r => r.src !== 'auto') ? 'edited' : 'auto'; };
        d.modes.cities = d.cities.length ? 'auto' : 'empty';
        d.modes.roads = roadMode('land');
        d.modes.waterways = roadMode('water');
    }
    // 打开的是推演后的当前地图；生成前底稿只用于识别尚未应用的编辑差量。
    function hydrateHuman(d, world, baseline) {
        const source = world.human;
        if (!source)
            throw new Error('当前世界没有完整精度的人文图层');
        const old = d.human, layers = {}, maps = {}, terrainChanged = baseline && terrainDiffers(d, baseline.terrain, baseline);
        for (const table of [...C.LABELS.map(k => C.TABLE[k]), 'cities'])
            for (const e of world[table] || [])
                if (Number.isInteger(e.creation))
                    d.nextId = Math.max(d.nextId, e.creation + 1);
        for (const k of C.LABELS) {
            const entries = d[C.TABLE[k]], list = world[C.TABLE[k]] || [];
            maps[k] = C.matchWorldEntries(entries, list);
            layers[k] = Int16Array.from(source.layers[k], v => v < 0 ? v : maps[k][v]?.id ?? -1);
            if (old && baseline?.human)
                for (let i = 0; i < layers[k].length; i++)
                    if (old.layers[k][i] !== baseline.human.layers[k][i])
                        layers[k][i] = old.layers[k][i];
            maps[k].forEach((e, j) => { if (!e)
                return;
                if (k === 'religion' && e.src === 'auto') {
                    e.lib = list[j].lib;
                    e.type = list[j].type;
                }
                if (k === 'culture' && e.src === 'auto') {
                    e.library = list[j].library;
                    e.libraryId = list[j].libraryId;
                    e.species = list[j].species;
                }
                e.sourceIndex = list[j].sourceIndex ?? null; e.sourceCreation = list[j].creation ?? null;
                if (e.src === 'auto') {
                const prior = baseline?.[C.TABLE[k]]?.find(b => b.id === e.id);
                if (list[j].color && (!prior || JSON.stringify(e.color) === JSON.stringify(prior.color)))
                    e.color = list[j].color;
                if (list[j].name && (!prior || e.name === prior.name))
                    e.name = list[j].name;
            } });
        }
        const cities = world.cities || [];
        C.matchWorldEntries(d.cities, cities).forEach((entry, i) => { if (entry) {
            entry.sourceIndex = cities[i].sourceIndex ?? null;
            entry.sourceCreation = cities[i].creation ?? null;
        } });
        const priorProvinces = new Map((baseline?.provinces || []).map(p => [p.id, p]));
        maps.province.forEach((p, i) => {
            if (!p)
                return;
            const prior = priorProvinces.get(p.id);
            if (!prior || p.country === prior.country)
                p.country = maps.country[world.provinces[i].country]?.id ?? null;
        });
        maps.country.forEach((e, j) => { if (e) C.importCountry(e, world.countries[j], maps, false); });
        maps.language.forEach((e, j) => { if (e && e.src === 'auto') {
            const prior = baseline?.languages?.find(b => b.id === e.id);
            if (!prior || (e.culture ?? null) === (prior.culture ?? null))
                e.culture = maps.culture[world.languages[j].culture]?.id ?? null;
        } });
        const land = terrainChanged && old ? old.land : source.land;
        for (const k of C.LABELS)
            for (let i = 0; i < land.length; i++)
                if (!land[i])
                    layers[k][i] = -1;
        delete d.human;
        C.ensureHuman(d, { W: source.W, H: source.H, land, layers });
    }
    function updateHumanLand() {
        const d = doc(), h = C.ensureHuman(d);
        if (d.humanTerrainRev === d.terrainRev)
            return;
        if (S.baseT && S.baseDoc?.human && !terrainDiffers(d, S.baseT, S.baseDoc)) {
            C.setHumanLand(d, S.baseDoc.human.land, h.W, h.H);
            return;
        }
        const raster = S.full ? C.composite(d, S.full) : blankRaster(S) || C.fullRaster(d);
        const lakes = (d.generatedLakes || S.baseDoc?.currentLakes) && C.outlineLakes(d, raster.elev, S.full);
        const mask = Uint8Array.from(raster.elev, (z, i) => +(z > 0 && !lakes?.[i]));
        if (!lakes && S.full && S.baseDoc?.human)
            for (let i = 0; i < mask.length; i++) {
                if (!S.baseDoc.human.land[i] && S.full.full[i] > 0 && Math.abs(raster.elev[i] - S.full.full[i]) <= .5)
                    mask[i] = 0;
            }
        C.setHumanLand(d, mask, h.W, h.H);
        return raster;
    }
    // 旧地图可能已有无治所省份；只要求新增或受边界、城市位置变动影响的省份具备治所。
    function requiredSeatIds(d, base) {
        if (!d.cities.length)
            return [];
        const current = new Set(d.provinces.map(p => p.id)), prior = new Set((base?.provinces || []).map(p => p.id)), required = new Set();
        for (const id of current)
            if (!prior.has(id))
                required.add(id);
        const before = base?.human?.layers.province, after = d.human?.layers.province;
        if (before && after && before.length === after.length)
            for (let i = 0; i < after.length; i++)
                if (before[i] !== after[i]) {
                    if (current.has(before[i]))
                        required.add(before[i]);
                    if (current.has(after[i]))
                        required.add(after[i]);
                }
        const oldCities = new Map((base?.cities || []).map(c => [c.id, c])), occupied = new Set();
        const addCityProvince = (world, c) => { if (!world || !c)
            return; const id = C.cityAffiliation(world, c).province; if (current.has(id))
            required.add(id); };
        for (const c of d.cities) {
            const old = oldCities.get(c.id);
            occupied.add(C.cityAffiliation(d, c).province);
            if (!old || old.x !== c.x || old.y !== c.y) {
                addCityProvince(base, old);
                addCityProvince(d, c);
            }
            oldCities.delete(c.id);
        }
        // 清空后只重建部分城市时，允许其余已清空的省份暂时没有治所。
        for (const c of oldCities.values()) {
            const id = C.cityAffiliation(base, c).province;
            if (occupied.has(id) && current.has(id))
                required.add(id);
            else
                required.delete(id);
        }
        return [...required];
    }
    // ---------- 应用到地图 / 放弃改动 ----------
    async function applyToMap() {
        if (S.applying)
            return;
        const d = doc();
        if (magicChanged(d)) return buildHistory();
        if (S.follow && S.baseDoc && d.name !== S.baseDoc.name && !differsFromBase(false)) {
            const previousName = d.baseWorldName;
            S.applying = true;
            busy('正在保存世界名称…');
            d.baseWorldName = d.name;
            S.dirty = true;
            try {
                await flushSave();
                if (S.saveErr)
                    throw new Error(S.saveErr);
                if (!await app.renameCurrentWorld(d.name))
                    throw new Error('世界存档未能更新');
                S.baseDoc.name = d.name;
                S.pending = false;
                S.applying = false;
                busy(null);
                close();
                toast('世界名称已保存');
            }
            catch (error) {
                d.baseWorldName = previousName;
                S.applying = false;
                busy(null);
                markDirty(true, false);
                renderTools();
                toast('改名未保存：' + error.message);
            }
            return;
        }
        if (!S.follow) {
            await buildHistory();
            return;
        }
        const stale = d.roads.filter(r => r.needsRebuild);
        if (stale.length) {
            setStep('roads');
            toast('有 ' + stale.length + ' 条路线因城市变动需要处理：请按现有城市重算自动路线，或删除失效路线。');
            return;
        }
        if (!app.data || !S.baseT || !S.full) {
            toast('当前世界的地形基准未就绪，请重新打开编辑器。');
            return;
        }
        if (!differsFromBase()) {
            setPending(false);
            toast('当前修改已经应用');
            return;
        }
        const terrainChanged = terrainDiffers(d, S.baseT, S.baseDoc);
        if (terrainChanged && app.isBuiltinEarth()) { toast('地球存档只接受人文修改'); return; }
        S.applying = true;
        busy(terrainChanged ? '正在保存地形…' : '正在应用人文修改…');
        renderTools();
        try {
            let currentElevation = S.baseDoc?.currentElevation, currentLakes = S.baseDoc?.currentLakes;
            let surface = null;
            if (terrainChanged) {
                const { data } = await terrainRequest(S, true);
                surface = data;
                currentElevation = surface.elev;
                currentLakes = surface.outlineLakes;
                C.setHumanLand(d, surface.land, d.W * 2, d.H * 2);
            }
            else
                updateHumanLand();
            const errs = C.check(d).filter(x => x.level === 'error');
            if (errs.length) {
                S.applying = false;
                busy(null);
                setStep('check');
                toast('应用前先处理：' + errs[0].text);
                return;
            }
            await flushSave();
            if (S.saveErr)
                throw new Error('草稿保存失败：' + S.saveErr);
            // Persist the exact physical raster for replay after a reopen or export. A later
            // human-only edit carries it forward without running the natural simulation.
            const packed = C.pack({ ...d, sculptOrigin: undefined, substrateStrength: undefined }, currentElevation, currentLakes), appliedDoc = C.unpack(packed), bytes = await gzip(packed), asset = await G.WorldAssets.put(new File([bytes], d.name + '.creation', { type: 'application/octet-stream' }));
            // 原地应用：手绘河流随底稿（humanEdit）保存，像地形修改一样叠在既有历史之上；st.rivers 只记生成历史时用过的河流
            const st = JSON.parse(JSON.stringify(app.state)), rev = (st.humanEdit?.rev || 0) + 1;
            st.humanEdit = { version: 1, draft: d.id, name: d.name, rev, at: Date.now(), pack: { hash: asset.hash, name: asset.name, mime: asset.mime, byteLength: asset.byteLength } };
            const input = C.engineInput(appliedDoc, { current: true });
            input.requiredSeatIds = requiredSeatIds(d, S.baseDoc);
            if (terrainChanged)
                input.currentElevation = currentElevation;
            const rec = await app.applyCreationCurrent(st, input, d.name !== S.baseDoc?.name ? d.name : undefined);
            const worldKey = rec?.key || curWorldKey();
            try {
                moveDraft(S.worldKey, worldKey, d.id);
            }
            catch (error) {
                console.warn('无法更新本机草稿关联', error);
            }
            S.worldKey = worldKey;
            delete d.sculptOrigin;
            delete d.substrateStrength;
            delete d.generatedElevation;
            delete d.generatedLakes;
            S.baseDoc = appliedDoc;
            S.baseL = appliedDoc.layers;
            S.baseT = appliedDoc.terrain;
            S.full = { ...S.full, full: currentElevation || S.full.full, T: S.baseT, display: surface ? surface.display : S.full.display,
                lakes: surface ? surface.lakes : S.full.lakes, fineOutline: appliedDoc.fineOutline,
                preciseOutline: appliedDoc.preciseOutline, preciseHeight: appliedDoc.preciseHeight, preciseOrigin: appliedDoc.preciseOrigin };
            S.pending = false;
            S.applying = false;
            busy(null);
            close();
            toast(terrainChanged ? '地形修改已保存' : '人文修改已应用并保存；地形与既有历史保留');
        }
        catch (e) {
            S.applying = false;
            busy(null);
            setPending(true);
            const issue = e.provinceSeat, province = issue && C.entity(d, 'province', issue.provinceId);
            if (province) {
                const focus = () => {
                    S.sel.province = province.id;
                    S.sel.country = S.provCountry = province.country;
                    S.compare = false;
                    setStep('province', false, issue.point ? 'placeSeat' : 'paint');
                    $('stPanel').scrollTop = 0;
                    if (issue.point)
                        centerOn(...issue.point);
                    hint('「' + province.name + '」' + (issue.point ? '待设治所。点本省城市设为治所，点省内空地可新建治所。' : '尚无省界。请在所属国家境内绘制省界后设置治所。'));
                    toast(e.message);
                };
                if (terrainNeedsRebuild()) {
                    renderTools();
                    await finishTerrainEdit(focus);
                }
                else
                    focus();
            }
            else {
                renderAll();
                toast((S.saveErr ? '未能应用，修改仍在当前页面，请重试保存：' : '未能应用，已保存的草稿仍可继续编辑：') + e.message);
            }
        }
    }
    async function discardAll() {
        const d = doc();
        if (!S.baseT)
            return;
        if (!(await confirmBox('放弃全部改动？', '地形、魔法、国家、省份、文化、城市与道路都回到这张地图原来的样子（可以撤销）。', '放弃改动')))
            return;
        const parts = ['name', 'magic', 'terrain', ...C.LABELS, 'cities', 'roads'], before = C.snapshotState(d, parts);
        if (S.baseDoc)
            d.name = S.baseDoc.name;
        if (app.state.magic) d.baseState.magic=structuredClone(app.state.magic);
        else delete d.baseState.magic;
        S.nat=S.natureBinding=S.natPainted=null;
        d.generatedLakes = S.baseDoc?.generatedLakes;
        d.generatedElevation = S.baseDoc?.generatedElevation;
        d.sculptOrigin = S.baseDoc?.sculptOrigin?.slice();
        d.substrateStrength = S.baseDoc?.substrateStrength?.slice();
        d.terrain.set(S.baseT);
        if (d.fineOutline || S.baseDoc?.fineOutline) {
            if (S.baseDoc?.fineOutline)
                C.ensureFine(d).set(S.baseDoc.fineOutline);
            else
                d.fineOutline.fill(0);
        }
        if (d.preciseOutline || S.baseDoc?.preciseOutline) {
            const a = C.ensurePreciseOutline(d);
            if (S.baseDoc?.preciseOutline)
                a.set(S.baseDoc.preciseOutline);
            else
                a.fill(0);
            if (S.baseDoc?.preciseHeight)
                d.preciseHeight.set(S.baseDoc.preciseHeight);
            else
                d.preciseHeight.fill(0);
            if (S.baseDoc?.preciseOrigin)
                d.preciseOrigin.set(S.baseDoc.preciseOrigin);
            else
                d.preciseOrigin.fill(0);
        }
        if (S.baseDoc) {
            d.coastStrength.set(S.baseDoc.coastStrength);
            d.reliefStrength.set(S.baseDoc.reliefStrength);
        }
        else {
            d.coastStrength.fill(255);
            d.reliefStrength.fill(255);
        }
        if (S.baseL)
            for (const k of C.LABELS)
                if (S.baseL[k] && S.baseL[k].length === d.layers[k].length)
                    d.layers[k].set(S.baseL[k]);
        if (S.baseDoc) {
            for (const k of ['countries', 'provinces', 'cultures', 'languages', 'religions', 'cities', 'roads'])
                d[k] = JSON.parse(JSON.stringify(S.baseDoc[k]));
            Object.assign(d.modes, S.baseDoc.modes);
        }
        if (S.baseDoc?.human)
            d.human = C.unpack(C.pack(S.baseDoc)).human;
        d.terrainRev++;
        push({ type: 'state', before, after: C.snapshotState(d, parts) });
        changed('terrain');
        setPending(false);
        S.dirty = true;
        flushSave();
        toast('已回到原来的地图');
    }
    // 按轮廓生成地形：交给世界生成器的地形引擎（受约束的假想板块 + 侵蚀），海岸线、岛屿、湖泊不动
    // again：换一版——回到上一次按轮廓生成之前的地形，换一个随机种子重新生成（同一轮廓、同样的范围，山脉与平原的布局不同）；撤销一步回到上一版
    async function reliefFromOutline(again) {
        if (S.busy)
            return;
        const d = doc(), scope = S.full ? S.opt.reliefScope : 'all';
        const previous = S.lastRelief, last = previous?.rev === d.terrainRev && previous.scope === scope ? previous : null;
        if (again && (!last || last.seed !== d.seed)) {
            toast('地形、范围或种子已更改，请重新按轮廓生成');
            return;
        }
        if (!again && last?.seed === d.seed && last.k === 0) {
            toast('已按当前轮廓和种子生成，可以换一版');
            return;
        }
        const input = last?.input || C.heightmap(d, S.full, true);
        if (!input.elev.some(z => z > 0)) {
            toast('先画出陆地');
            return;
        }
        const { W, H } = d, N = W * H, FW = 2 * W;
        let wgt = last?.weights;
        if (scope === 'changed' && !wgt) {
            const original = d.generatedElevation && previous?.output === d.generatedElevation ? d.generatedElevation : S.full.full;
            const RAD = 6, dist = new Uint8Array(N).fill(255), q = new Int32Array(N);
            wgt = new Float32Array(N);
            let n = 0;
            for (let i = 0; i < N; i++) {
                const f = Math.floor(i / W) * 2 * FW + (i % W) * 2, z = input.elev;
                if (z[f] !== original[f] || z[f + 1] !== original[f + 1] || z[f + FW] !== original[f + FW] || z[f + FW + 1] !== original[f + FW + 1]) {
                    dist[i] = 0;
                    q[n++] = i;
                }
            }
            if (!n) {
                toast('先在地图上修改地形，或选择整个世界');
                return;
            }
            for (let h = 0; h < n; h++) {
                const i = q[h], x = i % W, y = (i / W) | 0;
                if (dist[i] >= RAD)
                    continue;
                for (const j of [y * W + (x + 1) % W, y * W + (x - 1 + W) % W, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
                    if (j >= 0 && dist[j] === 255) {
                        dist[j] = dist[i] + 1;
                        q[n++] = j;
                    }
            }
            for (let i = 0; i < N; i++) {
                const t = dist[i] === 255 ? 0 : 1 - dist[i] / (RAD + 1);
                wgt[i] = t * t * (3 - 2 * t);
            }
        }
        const before = C.snapshotState(d, ['terrain']), k = again ? last.k + 1 : 0;
        const cfg = cfgFor(d);
        if (k)
            cfg.seed = (cfg.seed + 7919 * k) | 0;
        const r = await work('正在按轮廓生成地势…', 'creationRelief', { cfg, heightmap: input });
        const full = r.full;
        if (!(full instanceof Float32Array) || full.length !== input.elev.length)
            throw Error('生成的物理高程与底稿尺寸不符');
        if (wgt)
            for (let y = 0; y < H * 2; y++)
                for (let x = 0; x < FW; x++) {
                    const f = y * FW + x, w = wgt[(y >> 1) * W + (x >> 1)];
                    if (w < 1)
                        full[f] = input.elev[f] + (full[f] - input.elev[f]) * w;
                    if (w < .5)
                        r.lakes[f] = input.outlineLakes[f];
                }
        C.installGeneratedTerrain(d, full, r.lakes);
        S.lakePreview = null;
        S.lakePaintCells = null;
        S.liveLakeCells = null;
        d.terrainRev++;
        C.touch(d, 'terrain');
        push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
        S.lastRelief = { input, output: full, weights: wgt, k, scope, seed: d.seed, rev: d.terrainRev };
        changed('terrain');
        if (again)
            toast(`已换成第 ${k + 1} 版：海岸线没有动。撤销（Ctrl+Z）可回到上一版。`);
        else
            toast(scope === 'all' ? '已按轮廓重塑整个世界的地形：海岸线没有动。可以撤销，也可以换一版。' : '已重塑你改过的地方：新画的陆地有了山地、丘陵与平原，周围平滑衔接。不满意可以撤销。');
    }
    // ---------- 生成历史 ----------
    function publicationDialog(d) {
        const state = baseState(d), modal = ui.modal, rebuilding = S.follow, opener = document.activeElement;
        return new Promise(resolve => {
            modal.hidden = false;
            modal.innerHTML = `<div class="st-dlg st-publish" role="dialog" aria-modal="true" aria-labelledby="stPublishTitle">
        <h3 id="stPublishTitle">${rebuilding ? '重新推演世界' : '生成世界'}</h3>
        <div class="st-publish-body"><fieldset class="st-build-modes"><legend>生成方式</legend>
          <label><input type="radio" name="stBuildMode" value="authored" ${d.buildMode === 'authored' ? 'checked' : ''}><span><b>按当前编辑生成</b><small>保留已画的湖岸、人文范围、城市和道路。未画的人文区域保持空白，历史年表从空白开始。</small></span></label>
          <label><input type="radio" name="stBuildMode" value="complete" ${d.buildMode !== 'authored' ? 'checked' : ''}><span><b>填充所有细节</b><small>保留手绘设定，在适宜的空白地区补全国家、省份、城市与交通，再推演完整历史。</small></span></label>
        </fieldset><p>两种方式都按当前地形计算气候、河流和湖泊。开启魔法地貌可能改变海陆轮廓。${rebuilding ? '生成成功后更新这张地图。' : ''}</p>
        <details><summary>文明、军事与魔法设置</summary><div class="st-civilization wiz"></div></details></div>
        <div class="st-row"><button type="button" class="btn ghost" data-r="0">取消</button><button type="button" class="btn primary" data-r="1">${rebuilding ? '重新推演并保存' : '生成世界'}</button></div></div>`;
            G.Wizard.editCivilization(modal.querySelector('.st-civilization'), state);
            const finish = apply => {
                const result = apply ? { state, mode: modal.querySelector('input[name="stBuildMode"]:checked').value } : null;
                modal.hidden = true;
                modal.onclick = null;
                modal.onkeydown = null;
                modal.replaceChildren();
                if (opener?.isConnected)
                    opener.focus({ preventScroll: true });
                resolve(result);
            };
            modal.onclick = e => {
                const button = e.target.closest('[data-r]');
                if (button || e.target === modal)
                    finish(button?.dataset.r === '1');
            };
            modal.onkeydown = e => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    finish(false);
                }
            };
            modal.querySelector('input:checked').focus();
        });
    }
    async function fillPublication(d, recomputeAutoHuman) {
        // Untouched layers are generated by the historical simulation. Its fixed
        // inputs must first include the missing parts of partially drawn layers.
        const retained = key => d.modes[key] !== 'empty' && !(recomputeAutoHuman && d.modes[key] === 'auto');
        const keep = C.retainedLayers(d,retained);
        const layers = worldLayers.filter(k => keep.has(k));
        const roads = ['land', 'water'].filter(k => retained(k === 'land' ? 'roads' : 'waterways'));
        if (!layers.length && !retained('cities') && !roads.length)
            return d;
        const inputs = ['human', 'layers', 'modes', 'cities', 'roads', ...Object.values(C.TABLE)];
        const copy = { ...d, ...structuredClone(Object.fromEntries(inputs.map(k => [k, d[k]]))) };
        for (const layer of layers.filter(k => k !== 'country' && k !== 'province'))
            await regenerateLayer(copy, layer, { publish: true });
        // The country simulation uses settlements as seeds. Complete those first
        // when a player has placed only a few towns in one corner of the map.
        if (retained('cities') || roads.length)
            await regenerateCities(copy, 'fill');
        for (const layer of layers.filter(k => k === 'country' || k === 'province'))
            await regenerateLayer(copy, layer, { publish: true });
        if (copy.cities.length > 1 && roads.length)
            await regenerateTransport(copy, roads);
        return copy;
    }
    async function buildHistory() {
        if (!ui.modal.hidden || S.busy)
            return;
        const d = doc(), editor = S, hasModes = !S.follow || !!d.buildMode;
        const choice = hasModes ? await publicationDialog(d) : null;
        if ((hasModes && !choice) || !on || S !== editor)
            return;
        updateHumanLand();
        if (choice && G.MagicSettings.encodeKey(choice.state.magic) !== G.MagicSettings.encodeKey(d.baseState?.magic) &&
            !await setMagic(d,choice.state.magic)) return;
        const errs = C.check(choice ? { ...d, baseState: choice.state, buildMode: choice.mode } : d).filter(x => x.level === 'error');
        if (errs.length) {
            toast(errs[0].text);
            return;
        }
        const authored = choice?.mode === 'authored';
        if ((authored || d.cities.length < 2) && d.roads.some(r => r.needsRebuild)) {
            setStep('roads');
            toast('仍有失效路线，请先重算自动交通或删除失效路线，再生成世界。');
            return;
        }
        const changingMagic=choice ? G.MagicSettings.encodeKey(choice.state.magic)!==G.MagicSettings.encodeKey(app.state?.magic) : magicChanged(d);
        const recomputeAutoHuman = !authored && !!S.baseT && (changingMagic || terrainDiffers(d, S.baseT, S.baseDoc));
        const notes = [];
        const keepCities = d.modes.cities !== 'empty' && !(recomputeAutoHuman && d.modes.cities === 'auto');
        const transportKinds = !authored && keepCities && d.cities.length > 1 ? ['land', 'water'].filter(k => d.modes[k === 'land' ? 'roads' : 'waterways'] === 'empty' || d.roads.some(r => r.kind === k && r.needsRebuild)) : [];
        if (transportKinds.length)
            notes.push('按当前城市重新推演缺失或失效的交通');
        if (keepCities && d.cities.some(c => !cityLand(d, c.x, c.y) && !Number.isInteger(c.sourceIndex) && !Number.isInteger(c.sourceCreation))) {
            toast('有城市位于水面，请先在省份与城市中将它移到陆地');
            return;
        }
        const grid = d.W * 2, eta = grid >= 2720 ? '3–6 分钟' : grid >= 2176 ? '2–4 分钟' : '1–2 分钟';
        const ok = choice || await confirmBox('重新推演世界与历史？', `地图会按你的改动重新推演。先生成地形并显示预览，再计算气候、水系、人文与历史。${recomputeAutoHuman ? '旧世界自动生成的国家、省份、文化、城市和道路等会重新推演；你主动编辑的人文图层仍作为设定。' : '你设定的人文图层仍作为推演依据。'}历史从文明之初重新推演，因此王朝、附庸关系和游牧部族可能与原来不同。预计 ${eta}。<br>推演成功后保存到这张地图。${notes.length ? '<br><br>补全：' + notes.join('；') + '。' : ''}`, '应用到地图');
        if (!ok)
            return;
        if (choice) {
            d.buildMode = choice.mode;
            d.baseState = choice.state;
            markDirty();
        }
        if (!choice && transportKinds.length) {
            const before = C.snapshotState(d, ['roads']);
            try {
                await regenerateTransport(d, transportKinds);
                push({ type: 'state', before, after: C.snapshotState(d, ['roads']) });
            }
            catch (err) {
                toast('交通推演失败：' + err.message);
                return;
            }
            renderAll();
            markDirty();
        }
        busy('正在保存创作底稿…');
        try {
            await flushSave();
            if (S.saveErr)
                throw new Error('草稿保存失败：' + S.saveErr);
            const publication = choice?.mode === 'complete' ? await fillPublication(d, recomputeAutoHuman) : d;
            if (publication.roads.some(r => r.needsRebuild))
                throw new Error('仍有失效路线，请先重算自动交通或删除失效路线。');
            busy('正在保存创作底稿…');
            const st = baseState(d), rev = (S.follow && app.state?.creation?.rev || 0) + 1;
            const hm = st.earthReference ? null : publicationTerrain(d);
            if (hm) {
                const png = G.PngDecoder.encodeHeightmap(hm.width, hm.height, hm.gray);
                const asset = await G.WorldAssets.put(new File([png], `${d.name}·地形.png`, { type: 'image/png' }));
                st.terrainInput = C.heightmapManifest(hm, asset);
            }
            const packBytes = await gzip(C.pack(publication, hm?.elev, hm?.outlineLakes)), pack = await G.WorldAssets.put(new File([packBytes], `${d.name}.creation`, { type: 'application/octet-stream' }));
            delete st.humanEdit;
            st.sv = G.Config.SOIL_V; st.hv = G.Config.HISTORY_V; // 重新推演历史的世界用最新的土壤与历史规则
            st.creation = { version: 1, draft: d.id, name: d.name, rev, at: Date.now(), ...(d.buildMode ? { buildMode: d.buildMode } : {}), recomputeAutoHuman, pack: { hash: pack.hash, name: pack.name, mime: pack.mime, byteLength: pack.byteLength } };
            busy(null);
            const oldKey = S.follow ? (S.worldKey || curWorldKey()) : null, returnStep = S.step, savedAt = S.savedAt;
            close();
            app.startCreationBuild(st, { name: d.name, replacesKey: oldKey,
                onReturn: async ({ restartWorker = false } = {}) => {
                    if (!oldKey) {
                        await open(d, { step: returnStep, savedAt }).catch(e => toast('进入编辑失败：' + e.message));
                        return;
                    }
                    if (!restartWorker && oldKey === curWorldKey() && app.map?.d) {
                        await editWorld(app.state, app.names?.world || d.name);
                        return;
                    }
                    if (!app.openWorldKey(oldKey, { editAfterLoad: true }))
                        toast('原世界暂时无法打开，草稿已保存在本机。');
                },
                onDone: async (rec, data) => {
                    for (const c of (data && data.countries) || [])
                        if (c && c.creation != null) {
                            const e = d.countries.find(x => x.id === c.creation);
                            if (e && e.provisional) {
                                e.name = c.name;
                                delete e.provisional;
                            }
                        } /* 暂定国名换成历史里的国名，此后固定 */
                    await saveDraft(d, '');
                    moveDraft(oldKey, rec.key, d.id);
                },
                onFail: () => { } });
        }
        catch (e) {
            busy(null);
            toast('准备推演失败：' + e.message);
        }
    }
    // ---------- 事件 ----------
    async function onClick(e) {
        const t = e.target.closest('button, [data-ent], [data-cityid]');
        if (!t || !S || !on)
            return;
        const d = doc();
        if (t.dataset.pal) {
            S.palClosed = !S.palClosed;
            try {
                localStorage.setItem('ed-pal-closed', S.palClosed ? '1' : '0');
            }
            catch (err) { /* */ }
            renderTools();
            return;
        }
        if (t.dataset.strip) {
            goStrip(t.dataset.strip);
            return;
        }
        if (t.dataset.countryGo) {
            const dest=t.dataset.countryGo;
            if (dest==='province') requestStep('province');
            else {
                const country=C.entity(d,'country',S.sel.country);
                const civ=country?.cultureOverride ?? country?.currentCulture;
                if (dest==='language' && civ!=null) selectMapEntity(d,'culture',civ);
                requestStep('people',dest);
            }
            return;
        }
        if (t.dataset.step) {
            chooseStep(t.dataset.step);
            return;
        }
        if (t.dataset.tool) {
            const layer = curLayer(), tool = t.dataset.tool;
            if (['paint', 'erase', 'lasso', 'fill', 'annex', 'annexProvince'].includes(tool) && (layer === 'province' || layer === 'country' && d.provinces.length) && !seatScoresReady(d) && !await prepareSeatScores(d))
                return;
            if (needsSelection(tool) && S.sel[layer] == null) {
                toast('先在地图或列表中选择要修改的对象');
                return;
            }
            if (S.step === 'roads' && roadKind(tool)) {
                S.ov.roads = true;
                showDrawingMap(true);
            }
            if (S.step === 'roads' && S.tool === tool) {
                syncRoadActions();
                return;
            }
            if (tool !== S.tool) {
                S.riverDraft = null;
                S.riverGesture = null;
                S.riverWidthPreview = null;
            }
            S.tool = tool;
            /* 手机横屏：选好笔就收起画笔窗，把地图让出来；点窗头可再展开（不改记住的开合） */
            if (S.step !== 'roads' && t.closest('.ed-pal-body') && matchMedia('(orientation: landscape) and (max-height: 540px)').matches)
                S.palClosed = true;
            S.roadGesture = null;
            S.draft = null;
            S.roadHover = null;
            if (S.step === 'water') {
                riverUi();
                return;
            }
            if (S.step === 'province' && ['placeSeat', 'placeCity', 'citySelect'].includes(tool)) {
                showDrawingMap(true);
                renderPanel();
                renderLegend();
            }
            if (S.step === 'roads') {
                if (roadKind(tool)) {
                    S.road = null;
                    S.roadNode = null;
                }
                renderPanel();
            }
            renderTools();
            draw();
            return;
        }
        if (t.dataset.entCenter) {
            const id = +t.dataset.entCenter, l = S.humanPreview?.labels.find(x => x.id === id && x.kind === curLayer());
            if (l)
                centerOn(l.cx, l.cy);
            else {
                const h = d.human, L = h.layers[curLayer()], i = L.findIndex((v, j) => v === id && h.land[j]);
                if (i >= 0)
                    centerOn((i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                else
                    toast('还没有可定位的范围。请先在陆地上涂抹或圈地。');
            }
            return;
        }
        if (t.dataset.seatCenter) {
            const c = d.cities.find(c => c.id === +t.dataset.seatCenter);
            if (c)
                centerOn(c.x, c.y);
            return;
        }
        if (t.dataset.sub) {
            S.sub = t.dataset.sub;
            syncMap();
            renderAll();
            return;
        }
        if (t.dataset.prev) {
            setCompare(t.dataset.prev === 'orig');
            return;
        }
        if (t.dataset.fillMode) {
            S.fillOnly = t.dataset.fillMode === 'empty';
            renderTools();
            draw();
            return;
        }
        if (t.dataset.riverSize) {
            S.riverSize = +t.dataset.riverSize;
            renderPanel();
            draw();
            return;
        }
        if (t.dataset.segSize != null) {
            setSegWidth(+t.dataset.segSize);
            return;
        }
        if (t.dataset.riverSeg != null) {
            if (S.riverSel) {
                S.riverSel.seg = +t.dataset.riverSeg;
                S.riverSel.node = null;
            }
            riverUi();
            return;
        }
        if (t.dataset.nature) {
            S.ov.nature = t.dataset.nature;
            renderPanel();
            renderLegend();
            draw();
            return;
        }
        if (t.dataset.bindLanguage != null && curLayer() === 'language') {
            const language = C.entity(d, 'language', +t.dataset.bindLanguage);
            const owner = C.entity(d, 'culture', S.sel.culture);
            if (!language || language.culture != null || !owner) return;
            const session = S, h = C.humanView(d), L = h.layers.language, cultures = h.layers.culture;
            let outside = 0;
            for (let i = 0; i < L.length; i++)
                if (L[i] === language.id && cultures[i] !== owner.id) outside++;
            if (outside && !await confirmBox('调整语言范围？', `归入「${esc(owner.name)}」将清除「${esc(language.name)}」在该文明范围外的 ${outside} 格。语言本身保留，可撤销。`, '确认归属')) return;
            if (!on || S !== session || curLayer() !== 'language' || S.sel.culture !== owner.id || language.culture != null) return;
            const before = C.snapshotState(d, ['language']);
            language.culture = owner.id;
            if (language.src === 'auto') language.src = 'edited';
            if (outside) {
                for (let i = 0; i < L.length; i++)
                    if (L[i] === language.id && cultures[i] !== owner.id) L[i] = -1;
                C.syncHumanCoarse(d, ['language']);
            }
            C.touch(d, 'language');
            selectMapEntity(d, 'language', language.id);
            S.tool = 'pick';
            const record = { type: 'state', before, after: C.snapshotState(d, ['language']) };
            push(record);
            changed('label', null, record);
            renderTools();
            return;
        }
        if (t.dataset.del != null) {
            const layer = curLayer(), entry = C.entity(d, layer, +t.dataset.del);
            if (entry && await confirmBox(`删除「${esc(entry.name)}」？`, layer === 'country' ? '该国领土将变为无主之地，其省份也会移除。此操作可以撤销。' : layer === 'culture' ? '该文明范围将清空。所属语言保留在语言面板的「未归属语言」中，可重新归属或撤销。' : '该区域将变为空白。此操作可以撤销。', '删除'))
                deleteEntities(layer, new Set([entry.id]));
            return;
        }
        if (t.dataset.ent && !e.target.closest('input')) {
            const layer = curLayer();
            selectMapEntity(d, layer, +t.dataset.ent);
            if (layer === 'province') {
                const p = C.entity(d, 'province', S.sel.province);
                if (p && C.entity(d, 'country', p.country))
                    S.provCountry = S.sel.country = p.country;
            }
            S.city = null;
            S.tool = 'pick';
            renderTools();
            renderPanel();
            $('stPanel').scrollTop = 0;
            S.labelDirty = true;
            draw();
            return;
        }
        if (t.dataset.cityid) {
            const c = d.cities.find(x => x.id === +t.dataset.cityid);
            if (c) {
                if (S.step === 'province') {
                    showProvinceCity(c.id);
                    centerOn(c.x, c.y);
                    return;
                }
                S.city = c.id;
                renderPanel();
                draw();
            }
            return;
        }
        if (t.dataset.fix != null) {
            const it = checked()[+t.dataset.fix];
            if (it?.fixLayer) {
                const parts = C.entityEditParts(it.fixLayer), before = C.snapshotState(d, parts);
                try {
                    const r = await regenerateLayer(d, it.fixLayer);
                    if (r.changed || r.updated || r.added || r.removed) {
                        push({ type: 'state', before, after: C.snapshotState(d, parts) });
                        changed('label');
                        toast(it.fixLayer === 'country' ? `已将 ${r.claimed ?? r.changed} 格无主陆地划入国家。` : `已补全${C.LAYER_NAME[it.fixLayer]}。`);
                    }
                    else
                        toast('当前可划分的区域已补全。');
                }
                catch (err) {
                    toast('补全失败：' + err.message);
                }
            }
            else if (it?.fix === C.snapCities) {
                const record = it.fix(d);
                if (record) {
                    push(record);
                    changed('objects');
                }
            }
            else if (it?.fix) {
                const parts = ['terrain', ...C.LABELS, 'cities', 'roads'], before = C.snapshotState(d, parts);
                it.fix(d);
                push({ type: 'state', before, after: C.snapshotState(d, parts) });
                changed('label');
            }
            return;
        }
        const act = t.dataset.act;
        if (!act)
            return;
        if (act === 'editMagic') { await editMagic(d); return; }
        if (act === 'clearTopic') {
            const layer = curLayer(), entries = d[C.TABLE[layer]];
            if (!entries?.length)
                return;
            S.lasso = null;
            deleteEntities(layer, new Set(entries.map(entry => entry.id)));
            toast(`已清空所有${C.LAYER_NAME[layer]}，可以撤销`);
            return;
        }
        if (act === 'clearRoads') {
            if (!d.roads.length)
                return;
            const parts = ['roads'], before = C.snapshotState(d, parts);
            for (const road of d.roads)
                C.touch(d, road.kind === 'water' ? 'waterways' : 'roads');
            d.roads = [];
            S.draft = S.road = S.roadNode = S.roadGesture = S.roadHover = S.roadResult = null;
            push({ type: 'state', before, after: C.snapshotState(d, parts) });
            changed('objects');
            toast('已清空所有路线，可以撤销');
            return;
        }
        if (act === 'repairCountryShore') {
            updateHumanLand();
            const rec = C.repairCountryShore(d);
            if (rec) {
                push(rec);
                changed('label', null, rec);
            }
            toast(rec ? `已补齐 ${rec.idx.length} 个岸边陆地格，可撤销。` : '当前岸边没有可补齐的归属。');
            return;
        }
        if ((act === 'autoLayer' || act === 'autoCities') && t.dataset.mode === 'all') {
            const layer = curLayer(), local = act === 'autoLayer' && t.dataset.scope !== 'world' && (layer === 'language' || layer === 'province');
            const owner = local && (layer === 'language' ? C.entity(d, 'culture', S.sel.culture) : C.entity(d, 'country', S.provCountry));
            if (local && !owner) {
                toast(layer === 'language' ? '请先选择文明' : '请先选择国家');
                return;
            }
            const what = act === 'autoCities' ? '城市' : C.LAYER_NAME[layer], scope = local ? `「${esc(owner.name)}」` : '全世界';
            const count = layer === 'province' && act === 'autoLayer' ? (local ? d.provinces.filter(p => p.country === owner.id).length : d.provinces.length) : null;
            const amount = count == null ? '' : `当前范围有 ${count} 个省份。`;
            if (!(await confirmBox(`重新生成${scope}的${what}？`, `${amount}更新自动生成的${what}，保留手工创建和修改的内容。可以撤销。`, '重新生成')))
                return;
        }
        if (act === 'exit') {
            exitEdit();
            return;
        }
        if (act === 'toggleCityList') {
            S.cityListOpen = !S.cityListOpen;
            renderPanel();
            return;
        }
        if (act === 'togglePanel') {
            S.panelOpen = !S.panelOpen;
            ui.panel.hidden = !S.panelOpen;
            ui.tab.hidden = S.panelOpen;
            if (S.step === 'roads')
                syncRoadActions();
            return;
        }
        if (act === 'undo')
            return undo();
        if (act === 'redo')
            return redo();
        if (act === 'goHistory') {
            requestStep('check');
            return;
        }
        if (act === 'save') {
            saveNow();
            return;
        }
        if (act === 'apply') {
            applyToMap();
            return;
        }
        if (act === 'discard') {
            discardAll();
            return;
        }
        if (act === 'editSeatCity') {
            showProvinceCity(+t.dataset.id);
            return;
        }
        if (act === 'assignSeatCity') {
            chooseProvinceSeat(S.city);
            return;
        }
        if (act === 'setCapitalProvince') {
            const province = C.entity(d, 'province', S.sel.province);
            const seat = province && provinceSeat(d, province);
            if (seat && commitCityCapital(d, seat, province.country)) {
                toast(`已将「${province.name}」设为首都省份，治所「${seat.name}」成为骨架首都。`);
            }
            return;
        }
        if (act === 'reliefScope') {
            S.opt.reliefScope = t.dataset.v;
            renderPanel();
            return;
        }
        if (act === 'tectonic') {
            tectonic().catch(err => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'blank') {
            const before = C.snapshotState(d, ['terrain']);
            C.installGeneratedTerrain(d, C.oceanBase(d).full);
            if (!S.full)
                delete d.generatedElevation;
            delete d.sculptOrigin;
            delete d.substrateStrength;
            d.terrainRev++;
            d.modes.terrain = 'empty';
            push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
            changed('terrain');
            return;
        }
        if (act === 'terrainFromOutline') {
            reliefFromOutline().catch(err => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'reliefAgain') {
            reliefFromOutline(true).catch(err => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'nature') {
            nature().catch(err => toast('计算失败：' + err.message));
            return;
        }
        if (act === 'riverFinish') {
            finishRiverDraft();
            return;
        }
        if (act === 'riverUndoPt' || act === 'riverCancel') {
            if (S.riverDraft) {
                if (act === 'riverCancel')
                    S.riverDraft = null;
                else {
                    S.riverDraft.knots.length -= 2;
                    if (!S.riverDraft.knots.length)
                        S.riverDraft = null;
                }
            }
            riverUi();
            riverHint();
            return;
        }
        if (act === 'riverSegPrev' || act === 'riverSegNext') {
            const sel = selRiver();
            if (sel) {
                S.riverSel.seg = clamp(sel.seg + (act === 'riverSegNext' ? 1 : -1), 0, sel.v.w.length - 1);
                S.riverSel.node = null;
            }
            riverUi();
            return;
        }
        if (act === 'riverNaturalize') {
          const selected = selRiver();
          if (selected) {
            const { r, v } = selected;
            if (!validRiverKnots(v.knots)) return;
            const item = riverFromKnots(r.id, v.knots, v.w);
            if (r.p.length !== item.p.length || r.p.some((point, i) => point !== item.p[i])) {
              replaceRiver(r, item, '河曲已按地形更新，节点和分段宽度保留');
              riverUi();
            } else hint('这条河已经按当前地形形成河曲');
          }
          return;
        }
        if (act === 'riverAddNode') {
            riverAddNode();
            return;
        }
        if (act === 'riverDelNode') {
            riverDelNode();
            return;
        }
        if (act === 'riverDelete') {
            riverDelete();
            return;
        }
        if (act === 'riverClear') {
            if ((d.rivers || []).length && await confirmBox('清除全部手绘河流？', '画的河道和截断都会移除，水系回到按地形推演的样子。此操作可以撤销。', '全部清除'))
                setRivers(d, [], '已清除全部手绘河流');
            return;
        }
        if (act === 'humanSim') {
            humanSim().catch(err => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'autoLayer') {
            const layer = curLayer();
            if (layer === 'province' && !d.countries.length) {
                toast('请先画国家');
                return;
            }
            const local = layer === 'province' && t.dataset.scope !== 'world', countryId = local ? S.provCountry : null;
            if (local && !C.entity(d, 'country', countryId)) {
                toast('请先选择国家');
                return;
            }
            const byCulture = layer === 'language' && t.dataset.scope !== 'world' || t.dataset.scope === 'culture';
            const culture = byCulture ? S.sel.culture : null;
            if (byCulture && !C.entity(d, 'culture', culture)) {
                toast('请先选择文明');
                return;
            }
            const countKey = layer === 'province' ? 'count_province_country' : 'count_' + layer;
            const field = t.dataset.scope === 'world' ? null : $('stPanel').querySelector(`input[data-opt="${countKey}"]`), count = field?.value ? clamp(Math.round(+field.value), 1, 600) : null;
            const parts = C.entityEditParts(layer), before = C.snapshotState(d, parts), mode = t.dataset.mode;
            try {
                const r = await regenerateLayer(d, layer, { mode, count, country: countryId, culture });
                if (!(r.changed || r.added || r.updated || r.removed)) {
                    toast('当前划分与推演结果一致，或可更新的区域已由手工设定。');
                    return;
                }
                push({ type: 'state', before, after: C.snapshotState(d, parts) });
                const list = d[C.TABLE[layer]].filter(e => (!local || e.country === countryId) && (layer !== 'language' || e.culture === culture));
                S.sel[layer] = t.dataset.scope === 'world' ? null : (list.find(e => e.id === S.sel[layer]) || list[0])?.id ?? null;
                changed('label');
                toast(layer === 'province' ? `划省完成，新增 ${r.added} 个省份。` : C.LAYER_NAME[layer] + '推演完成');
            }
            catch (err) {
                toast('生成失败：' + err.message);
            }
            return;
        }
        if (act === 'autoCities') {
            if (d.provinces.length && !await prepareSeatScores(d))
                return;
            const parts = t.dataset.mode === 'all' ? ['cities', 'province', 'roads'] : ['cities', 'province'];
            const before = C.snapshotState(d, parts);
            try {
                const regional = t.dataset.scope === 'culture';
                if (regional && !C.entity(d, 'culture', S.sel.culture))
                    throw Error('请先选择文明');
                const result = await regenerateCities(d, t.dataset.mode, null, regional ? S.sel.culture : null);
                if (result.added || result.removed) {
                    if (!regional)
                        C.ensureProvinceSeats(d, d.provinces.map(p => p.id));
                    push({ type: 'state', before, after: C.snapshotState(d, parts) });
                    changed('objects');
                    toast(`已生成 ${result.added} 座城市${result.removed ? `，替换 ${result.removed} 座自动城市` : ''}。`);
                }
                else
                    toast(result.reached ? `现有 ${d.cities.length} 座城市，已达到目标数量。` : '当前地形没有更多合适的新城址。');
            }
            catch (err) {
                toast('城市推演失败：' + err.message);
            }
            return;
        }
        if (act === 'placeRoadCities') {
            setStep('province', false, 'placeCity');
            return;
        }
        if (act === 'repairTransport') {
            const unknown = d.roads.filter(r => r.src === 'unknown').length;
            const detail = unknown ? '另有 ' + unknown + ' 条线路未记录来源，也将一起重算。' : '';
            const scope = d.cities.length < 2 ? '城市不足两座，只清理已失效的自动路线和失效的来源不明路线。' : '将替换自动陆路与航线。' + detail;
            if (!(await confirmBox('重算自动交通？', scope + '手绘或手动修改过的线路会保留，此操作可撤销。', '重算交通')))
                return;
            await generateRoads(d, null, 'all', false, true);
            return;
        }
        if (act === 'autoRoads') {
            const regional = t.dataset.scope === 'culture';
            if (regional && !C.entity(d, 'culture', S.sel.culture)) {
                toast('请先选择文明');
                return;
            }
            if (!S.busy)
                await generateRoads(d, t.dataset.kind, t.dataset.mode, t.dataset.cities === 'fill', false, regional ? S.sel.culture : null);
            return;
        }
        if (act === 'addEnt') {
            const layer = curLayer();
            if (layer === 'language' && !C.entity(d, 'culture', S.sel.culture)) {
                hint('请先选择文明');
                return;
            }
            if (layer === 'province' && !C.entity(d, 'country', S.provCountry)) {
                hint('请先选择国家');
                return;
            }
            if (layer === 'province' && !await prepareSeatScores(d))
                return;
            const before = C.snapshotState(d, [C.TABLE[layer]]), props = layer === 'province' ? { country: S.provCountry } : layer === 'language' ? { culture: S.sel.culture } : layer === 'culture' ? { subsistence: null, species: C.entity(d, 'culture', S.sel.culture)?.species } : {};
            let e2;
            try { e2=C.addEntity(d,layer,props); }
            catch (err) { toast(err.message); return; }
            C.touch(d,layer);
            selectMapEntity(d, layer, e2.id);
            (S.genOpen ||= {})[layer]=false;
            if (S.uiSearch) S.uiSearch[layer]='';
            $('stPanel').scrollTop = 0;
            if (!['paint', 'lasso', 'fill'].includes(S.tool))
                S.tool = 'paint';
            push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
            renderTools();
            changed('table');
            return;
        }
        if (act === 'clearOrigin') {
            const layer = curLayer(), e2 = C.entity(d, layer, S.sel[layer]);
            if (e2) {
                const before = C.snapshotState(d, [layer]);
                e2.origin = null;
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [layer]) });
                changed('table');
            }
            return;
        }
        if (act === 'delCity' || act === 'clearCities') {
            const all = act === 'clearCities';
            const city = all ? null : d.cities.find(c => c.id === S.city);
            if (all ? !d.cities.length : !city)
                return;
            const confirmed = all
                ? await confirmBox(`清空全世界的 ${d.cities.length} 座城市？`, '首都和省会也会清空。国家、省界和已有交通线都会保留。可一次撤销。', '清空所有城市')
                : await confirmBox(`删除「${esc(city.name)}」？`, '关联的自动路线需要重算。若这座城是治所，将在省内重新选址。此操作可以撤销。', '删除');
            if (!confirmed)
                return;
            const ids = new Set(all ? d.cities.map(c => c.id) : [city.id]);
            const seats = d.provinces.filter(p => ids.has(p.seat) || ids.has(p.autoSeat));
            if (!all && seats.length && !await prepareSeatScores(d))
                return;
            const parts = ['cities', 'roads', 'provinces'], before = C.snapshotState(d, parts);
            const capitalProvince = city?.capital && seats.find(p => provinceSeat(d, p) === city);
            d.cities = d.cities.filter(c => !ids.has(c.id));
            for (const r of d.roads) {
                if (!ids.has(r.a) && !ids.has(r.b) && !(all && r.needsRebuild))
                    continue;
                if (ids.has(r.a))
                    r.a = null;
                if (ids.has(r.b))
                    r.b = null;
                if (all) {
                    // 保留线形。已解除城市端点的路线可独立应用到地图。
                    if (r.src === 'auto')
                        r.src = 'edited';
                    delete r.needsRebuild;
                }
                else if (r.src === 'auto')
                    r.needsRebuild = true;
                C.touch(d, r.kind === 'land' ? 'roads' : 'waterways');
            }
            for (const p of seats) {
                if (ids.has(p.seat)) {
                    p.seat = null;
                    C.touch(d, 'province');
                }
                if (ids.has(p.autoSeat))
                    p.autoSeat = null;
            }
            if (!all) {
                C.ensureProvinceSeats(d, seats.map(p => p.id));
                const capitalSeat = capitalProvince && provinceSeat(d, capitalProvince);
                if (capitalSeat)
                    setCityCapital(d, capitalSeat, capitalProvince.country);
                C.assignCapitals(d);
            }
            S.city = S.roadResult = null;
            C.touch(d, 'cities');
            push({ type: 'state', before, after: C.snapshotState(d, parts) });
            changed('objects');
            if (all)
                toast(`已清空 ${ids.size} 座城市，可以撤销`);
            return;
        }
        if (act === 'addRoadMidpoint') {
            addRoadMidpoint();
            return;
        }
        if (act === 'deleteRoadNode') {
            deleteSelectedRoadNode();
            return;
        }
        if (act === 'cancelRoad') {
            cancelRoadDraft();
            return;
        }
        if (act === 'delRoad') {
            deleteRoad();
            return;
        }
        if (act === 'completeAll') {
            const parts = [...C.LABELS, 'cities', 'roads'], before = C.snapshotState(d, parts);
            try {
                if (await completeAll(d)) {
                    push({ type: 'state', before, after: C.snapshotState(d, parts) });
                    changed('label');
                }
                else
                    toast('当前各图层已无可补充的内容。');
            }
            catch (err) {
                C.restoreState(d, before);
                changed('label');
                toast('补全失败：' + err.message);
            }
            return;
        }
        if (act === 'buildHistory') {
            buildHistory();
            return;
        }
    }
    async function completeAll(d) {
        updateHumanLand();
        const initialCityCount = d.cities.length;
        let modified = false;
        for (const layer of worldLayers) {
            if (layer === 'province' && !d.countries.length)
                continue;
            const result = await regenerateLayer(d, layer);
            if (result.changed || result.added || result.updated || result.removed)
                modified = true;
        }
        const cities = await regenerateCities(d, 'fill');
        if (cities.added || cities.removed)
            modified = true;
        const kinds = ['land', 'water'].filter(k => d.cities.length !== initialCityCount ||
            d.modes[k === 'land' ? 'roads' : 'waterways'] === 'empty' || d.roads.some(r => r.kind === k && r.needsRebuild));
        if (kinds.length && d.cities.length > 1) {
            const roads = await regenerateTransport(d, kinds);
            if (roads.added || roads.removed)
                modified = true;
        }
        return modified;
    }
    function deleteEntities(layer, ids) {
        const d = doc(), parts = C.entityEditParts(layer), before = C.snapshotState(d, parts);
        C.removeEntities(d, layer, ids);
        if (layer === 'culture' && ids.has(S.sel.culture)) S.sel.language = null;
        if (ids.has(S.sel[layer]))
            S.sel[layer] = null;
        if (layer === 'country' && ids.has(S.provCountry))
            S.provCountry = null;
        if (layer === 'country' && !C.entity(d, 'province', S.sel.province))
            S.sel.province = null;
        const record = { type: 'state', before, after: C.snapshotState(d, parts) };
        push(record);
        changed('label', null, record);
    }
    function onInput(e) {
        const t = e.target, d = doc();
        if (!S)
            return;
        if (t.dataset.riverWidth === 'segment') {
            previewRiverWidth(t);
            return;
        }
        if (t.dataset.search) {
            const key = t.dataset.search, q = t.value.trim().toLocaleLowerCase();
            (S.uiSearch ||= {})[key] = t.value;
            t.parentElement.querySelectorAll('[data-search-name]').forEach(row => { row.hidden = !row.dataset.searchName.includes(q); });
            return;
        }
        if (t.dataset.brush) {
            const k = t.dataset.brush, v = +t.value;
            brush()[k] = v;
            t.nextElementSibling.textContent = k === 'size' ? v : Math.round(v * 100);
            if (k === 'size') {
                const em = ui.bar.querySelector('.ed-pal-head em');
                if (em)
                    em.textContent = (v < 1 ? '细笔 ' : '') + v;
            }
            draw();
            return;
        }
        if (t.dataset.ename !== undefined)
            renameEntity(d, t);
    }
    function renameEntity(d, field) {
        const layer = curLayer(), entity = C.entity(d, layer, +field.dataset.ename);
        if (!entity)
            return;
        const snapshot = () => ({ name: entity.name, src: entity.src, provisional: entity.provisional, mode: d.modes[layer] });
        let record = field._peopleRename;
        if (!record || S.undo.at(-1) !== record)
            record = { type: 'entityName', layer, id: entity.id, before: snapshot() };
        const name = field.value.trim() || record.before.name;
        if (entity.name === name)
            return;
        if (field._peopleRename === record)
            S.undo.pop();
        if (name === record.before.name) {
            C.applyRecord(d, record, -1);
            delete field._peopleRename;
        }
        else {
            entity.name = name;
            delete entity.provisional;
            if (entity.src === 'auto')
                entity.src = 'edited';
            C.touch(d, layer);
            record.after = snapshot();
            delete record.bytes;
            push(record);
            field._peopleRename = record;
        }
        const row = $('stPanel').querySelector(`[data-ent="${entity.id}"]`);
        if (row) {
            row.querySelector('span').textContent = name;
            row.querySelector('small').textContent = entity.src === 'auto' ? '自动' : entity.src === 'edited' ? '已改' : '';
            row.dataset.searchName = name.toLocaleLowerCase();
            row.hidden = !row.dataset.searchName.includes((S.uiSearch?.[layer] || '').trim().toLocaleLowerCase());
        }
        const target = ui.bar.querySelector('.ed-target');
        if (target)
            target.textContent = (S.tool === 'erase' ? '只擦除：' : '目标：') + name;
        const label = S.politicalLabels?.find(item => item.kind === layer && item.id === entity.id);
        if (label)
            label.name = name;
        markDirty(true, false);
        if (name === record.before.name || (S.follow && S.baseDoc && name === C.entity(S.baseDoc, layer, entity.id)?.name))
            setPending(differsFromBase(), false);
        renderSteps();
        draw();
    }
    function setCityCapital(d, city, countryId) {
        if (city.capital)
            return false;
        for (const other of d.cities) {
            if (other.capital && C.cityAffiliation(d, other).country === countryId)
                other.capital = false;
        }
        city.capital = true;
        if (city.src === 'auto')
            city.src = 'edited';
        C.touch(d, 'cities');
        return true;
    }
    function commitCityCapital(d, city, countryId) {
        if (city.capital)
            return false;
        const before = C.snapshotState(d, ['cities']);
        setCityCapital(d, city, countryId);
        push({ type: 'state', before, after: C.snapshotState(d, ['cities']) });
        changed('objects');
        return true;
    }
    function changeCityField(d, field) {
        const city = d.cities.find(c => c.id === S.city);
        if (!city)
            return;
        const key = field.dataset.city;
        const info = C.cityInfo(d, city);
        if (key === 'capital') {
            if (field.checked && info.country)
                commitCityCapital(d, city, info.country.id);
            return;
        }
        let value = field.value;
        if (key === 'name') {
            value = value.trim() || city.name;
            field.value = value;
        }
        else if (key === 'pop') {
            value = field.valueAsNumber;
            if (!Number.isSafeInteger(value) || value < 0) {
                field.value = info.pop ?? '';
                toast('人口必须是非负整数。');
                return;
            }
        }
        if (value === (key === 'pop' || key === 'type' ? info[key] : city[key]))
            return;
        const before = C.snapshotState(d, ['cities']);
        city[key] = value;
        if (city.src === 'auto')
            city.src = 'edited';
        C.touch(d, 'cities');
        push({ type: 'state', before, after: C.snapshotState(d, ['cities']) });
        // Clicking another control commits the input before that control's click event.
        if (key === 'name' || key === 'pop') {
            markDirty(true, false);
            if (key === 'name') {
                const panel = $('stPanel'), row = panel.querySelector(`[data-cityid="${city.id}"]`);
                if (row) {
                    row.firstElementChild.textContent = city.name;
                    if (row.hasAttribute('data-search-name')) {
                        row.dataset.searchName = city.name.toLocaleLowerCase();
                        row.hidden = !row.dataset.searchName.includes((S.uiSearch?.cities || '').trim().toLocaleLowerCase());
                    }
                }
                const seat = panel.querySelector(`[data-prov-seat] option[value="${city.id}"]`);
                if (seat)
                    seat.textContent = city.name;
                if (S.step === 'province' && C.entity(d, 'province', S.sel.province)?.autoSeat === city.id) {
                    const autoOption = panel.querySelector('[data-prov-seat] option[value=""]');
                    if (autoOption)
                        autoOption.textContent = '自动（' + city.name + '）';
                }
                draw();
            }
            return;
        }
        changed('objects');
    }
    function onChange(e) {
        if (!S)
            return;
        const t = e.target, d = doc();
        if (t.dataset.riverWidth) {
            const isSource = t.dataset.riverWidth === 'source';
            const selected = isSource ? null : selRiver();
            const metres = riverWidthValue(t, selected?.seg > 0 || !!selected?.r.channel);
            if (!Number.isFinite(metres)) {
                toast('河宽可输入 0.1 至 50000 米');
                const width = isSource ? S.riverWidth : selected?.v.w[selected.seg];
                t.value = width || '';
                if (!isSource) {
                    S.riverWidthPreview = null;
                    syncRiverWidthLabel(width);
                    draw();
                }
                return;
            }
            if (isSource) {
                S.riverWidth = metres;
                if (S.riverDraft) S.riverDraft.size = metres;
                draw();
            } else setSegWidth(metres);
            return;
        }
        if (t.dataset.opt === 'land') {
            const { min, max } = G.Config.CUSTOM.land[0];
            if (!Number.isFinite(t.valueAsNumber)) {
                t.value = S.opt.land;
                return;
            }
            const value = +clamp(t.valueAsNumber, min, max).toFixed(1);
            t.value = S.opt.land = value;
            const state = d.baseState || (d.baseState = baseState(d));
            state.custom.land = { on: true, v: { landPercent: value } };
            markDirty();
            return;
        }
        if (t.hasAttribute('data-protect-coast')) {
            S.brushes.terrain.protectCoast = t.checked;
            return;
        }
        if (t.dataset.ename !== undefined) {
            t.value = C.entity(d, curLayer(), +t.dataset.ename)?.name || '';
            delete t._peopleRename;
            return;
        }
        if (t.dataset.opt) {
            const k = t.dataset.opt;
            if (k === 'res') {
                resampleTo(+t.value);
                return;
            }
            if (k === 'seed') {
                if (!S.follow) {
                    d.seed = parseInt(t.value, 10) | 0;
                    markDirty();
                }
            }
            else if (k === 'provCountry') {
                const country = t.value !== '' && C.entity(d, 'country', +t.value);
                S.provCountry = S.sel.country = country ? country.id : null;
                const p = C.entity(d, 'province', S.sel.province);
                if (!p || p.country !== S.provCountry) {
                    S.sel.province = null;
                    S.city = null;
                    S.tool = 'pick';
                }
                S.labelDirty = true;
                renderTools();
                renderPanel();
                draw();
            }
            else
                S.opt[k] = +t.value;
            return;
        }
        if (t.dataset.countryAttr) {
            changeCountryField(d,t);
            return;
        }
        if (t.hasAttribute('data-prov-seat')) {
            chooseProvinceSeat(t.value === '' ? null : +t.value);
            return;
        }
        if (t.dataset.ecolor) {
            const layer = curLayer(), e2 = C.entity(d, layer, +t.dataset.ecolor);
            if (e2) {
                const before = C.snapshotState(d, [C.TABLE[layer]]);
                e2.color = unhex(t.value);
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
                changed('label');
            }
            return;
        }
        if (t.hasAttribute('data-culture-scope')) {
            selectMapEntity(d, 'culture', t.value === '' ? null : +t.value);
            if (curLayer() === 'language')
                S.tool = 'pick';
            S.labelDirty = true;
            renderTools();
            renderPanel();
            draw();
            return;
        }
        if (t.dataset.eattr) {
            const layer = curLayer(), e2 = C.entity(d, layer, S.sel[layer]);
            if (e2) {
                const before = C.snapshotState(d, [C.TABLE[layer]]);
                if (layer === 'religion' && t.dataset.eattr === 'lib') {
                    const libraries = C.religionLibraries(d), old = libraries.find(l => l.id === e2.lib);
                    const lib = libraries.find(l => l.id === t.value);
                    if (lib.color && (!old?.color || old.color.every((v,i) => v === e2.color[i]))) e2.color = [...lib.color];
                    if (e2.provisional) e2.name = C.religionName(d, lib, e2.id);
                    e2.type = lib.type;
                }
                e2[t.dataset.eattr] = t.value || null;
                if (layer === 'culture' && t.dataset.eattr === 'libraryId') {
                    e2.library = C.cultureLibraries(d).find(l => l.id === e2.libraryId).label;
                    if (e2.provisional) e2.name = C.placeNamer(d)('culture', 0, 0, e2);
                }
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
                changed('table');
            }
            return;
        }
        if (t.dataset.ov) {
            S.ov[t.dataset.ov] = t.checked;
            if (t.dataset.ov === 'suit' && t.checked)
                refreshSuitability();
            renderLegend();
            S.labelDirty = true;
            draw();
            return;
        }
        if (t.dataset.city) {
            changeCityField(d, t);
            return;
        }
        if (t.hasAttribute('data-road-grade')) {
            const kind = roadKind(S.tool);
            if (S.step !== 'roads' || !kind)
                return;
            if (!(kind === 'land' && t.value === 'auto') && !roadClasses(kind).some(([key]) => key === t.value))
                return;
            S.roadGrade[kind] = t.value;
            if (S.draft?.kind === kind) {
                S.draft.cls = t.value;
                draw(true);
            }
            return;
        }
        if (t.dataset.road) {
            const r = d.roads.find(x => x.id === S.road);
            if (!r || r.needsRebuild || r.cls === t.value || !roadClasses(r.kind).some(([key]) => key === t.value))
                return;
            const layer = r.kind === 'land' ? 'roads' : 'waterways';
            const before = { cls: r.cls, src: r.src, mode: d.modes[layer] };
            r.cls = t.value;
            if (r.src !== 'manual')
                r.src = 'edited';
            C.touch(d, layer);
            push({ type: 'roadClass', id: r.id, layer, before, after: { cls: r.cls, src: r.src, mode: d.modes[layer] } });
            changed('objects');
        }
    }
    function onKey(e) {
        if (!S || !on || S.busy || ui.modal.querySelector('.st-publish, .mge'))
            return;
        if (e.target.dataset?.riverWidth === 'segment' && e.key === 'Escape') {
            const selected = selRiver();
            const width = selected?.v.w[selected.seg];
            e.preventDefault();
            e.target.value = width || '';
            S.riverWidthPreview = null;
            syncRiverWidthLabel(width);
            draw();
            return;
        }
        if (e.target.matches('[data-river-width]') && e.key === 'Enter') {
            e.preventDefault();
            e.target.blur();
            return;
        }
        if (e.target.matches('input, select, textarea'))
            return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            if (S.roadGesture) {
                cancelRoadGesture();
                return;
            }
            e.shiftKey ? redo() : undo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            if (S.roadGesture)
                cancelRoadGesture();
            else
                redo();
            return;
        }
        if (S.step === 'water' && (S.riverDraft && S.tool === 'riverDraw' || S.tool === 'riverEdit' && selRiver()) && ['Escape', 'Enter', 'Delete', 'Backspace'].includes(e.key)) {
            e.preventDefault();
            if (e.repeat || S.riverGesture || S.ro || S.compare)
                return;
            if (S.riverDraft && S.tool === 'riverDraw') {
                if (e.key === 'Enter')
                    finishRiverDraft();
                else if (e.key === 'Escape')
                    S.riverDraft = null;
                else {
                    S.riverDraft.knots.length -= 2;
                    if (!S.riverDraft.knots.length)
                        S.riverDraft = null;
                }
                riverUi();
                riverHint();
                return;
            }
            if (S.tool === 'riverEdit' && selRiver()) {
                if (e.key === 'Escape' || e.key === 'Enter')
                    S.riverSel = null;
                else if (S.riverSel.node != null)
                    riverDelNode();
                else
                    riverDelete();
                riverUi();
                riverHint();
                return;
            }
        }
        if (e.key === 'Escape' && S.step === 'roads') {
            S.roadNode = null;
            cancelRoadGesture();
            cancelRoadDraft();
            return;
        }
        if (e.key === 'Escape') {
            S.lasso = null;
            provinceTap = null;
            cancelStroke();
            if (S.step === 'province' && ['placeSeat', 'placeCity'].includes(S.tool)) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
            if (['country', 'province', 'people'].includes(S.step)) {
                S.tool = 'pick';
                renderTools();
            }
            draw();
            return;
        }
        if (e.key === 'Tab' && S.follow && !e.repeat) {
            e.preventDefault();
            setCompare(true);
            window.addEventListener('keyup', function up(ev) { if (ev.key === 'Tab') {
                if (on)
                    setCompare(false);
                window.removeEventListener('keyup', up);
            } });
            return;
        }
        if (e.key === ' ') {
            S.space = true;
            window.addEventListener('keyup', function up(ev) { if (ev.key === ' ') {
                S.space = false;
                window.removeEventListener('keyup', up);
            } });
            e.preventDefault();
            return;
        }
        if (e.key === '[' || e.key === ']') {
            const b = brush(), small = ['land', 'sea'].includes(S.tool), step = small && b.size <= 1 ? 0.5 : 1;
            b.size = clamp(b.size + (e.key === ']' ? step : -step), small ? 0.5 : 1, 40);
            renderTools();
            draw();
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && S.step === 'province' && S.city != null) {
            const b = document.createElement('button');
            b.dataset.act = 'delCity';
            onClick({ target: b });
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && S.step === 'roads' && S.road != null) {
            e.preventDefault();
            if (e.repeat || S.roadGesture || S.ro || S.compare)
                return;
            if (S.roadNode != null)
                deleteSelectedRoadNode();
            else
                deleteRoad();
        }
    }
    function setCompare(value) {
        if (value && S.roadGesture)
            cancelRoadGesture();
        S.compare = value;
        if (app.map) {
            app.map.refreshRaster?.();
            app.map.draw();
        }
        renderTools();
        renderLegend();
        draw();
    }
    function toast(t) { if (app && app.toast)
        app.toast(t, 5000); }
    function confirmBox(title, html, ok) {
        return new Promise(res => {
            const m = $('stModal');
            m.hidden = false;
            m.innerHTML = `<div class="st-dlg"><h3>${title}</h3><p>${html}</p><div class="st-row"><button class="btn ghost" data-r="0">取消</button><button class="btn primary" data-r="1">${ok}</button></div></div>`;
            m.onclick = e => { const b = e.target.closest('[data-r]'); if (!b && e.target !== m)
                return; m.hidden = true; m.innerHTML = ''; res(!!(b && b.dataset.r === '1')); };
        });
    }
    function resampleTo(res) {
        const d = doc(), W2 = res / 2, H2 = res / 4;
        if (W2 === d.W)
            return;
        const W = d.W, H = d.H, N2 = W2 * H2, map = new Int32Array(N2);
        const oldHuman = C.humanView(d), FW2 = W2 * 2, FH2 = H2 * 2, fineMap = new Int32Array(FW2 * FH2), human = { W: FW2, H: FH2, land: new Uint8Array(FW2 * FH2), layers: {} };
        for (let y = 0; y < FH2; y++)
            for (let x = 0; x < FW2; x++)
                fineMap[y * FW2 + x] = Math.min(oldHuman.H - 1, Math.floor((y + .5) * oldHuman.H / FH2)) * oldHuman.W + Math.min(oldHuman.W - 1, Math.floor((x + .5) * oldHuman.W / FW2));
        for (let i = 0; i < fineMap.length; i++)
            human.land[i] = oldHuman.land[fineMap[i]];
        for (const k of C.LABELS) {
            const L = human.layers[k] = new Int16Array(fineMap.length), source = oldHuman.layers[k];
            for (let i = 0; i < L.length; i++)
                L[i] = source[fineMap[i]];
        }
        for (let y = 0; y < H2; y++)
            for (let x = 0; x < W2; x++)
                map[y * W2 + x] = Math.min(H - 1, Math.floor((y + 0.5) * H / H2)) * W + Math.min(W - 1, Math.floor((x + 0.5) * W / W2));
        let physical, resampledLakes;
        if (d.generatedElevation) {
            const src = C.composite(d, terrainBase()).elev;
            const lake = C.outlineLakes(d, src, terrainBase());
            resampledLakes = Uint8Array.from(fineMap, i => lake[i]);
            physical = new Float32Array(N2 * 4);
            for (let y = 0; y < H2 * 2; y++)
                for (let x = 0; x < W2 * 2; x++)
                    physical[y * W2 * 2 + x] = src[Math.floor((y + .5) * H / H2) * W * 2 + Math.floor((x + .5) * W / W2)];
        }
        const T = new Float32Array(N2);
        for (let i = 0; i < N2; i++)
            T[i] = d.terrain[map[i]];
        d.terrain = T;
        if (d.substrateStrength) {
            const old = d.substrateStrength;
            d.substrateStrength = Uint8Array.from(map, i => old[i]);
        }
        if (d.sculptOrigin) {
            const old = d.sculptOrigin;
            d.sculptOrigin = Float32Array.from(map, i => old[i]);
        }
        for (const k of ['coastStrength', 'reliefStrength']) {
            const a = new Uint8Array(N2);
            for (let i = 0; i < N2; i++)
                a[i] = d[k][map[i]];
            d[k] = a;
        }
        if (d.preciseOutline) {
            const a = new Uint8Array(N2), height = new Float32Array(N2), origin = new Float32Array(N2);
            for (let i = 0; i < N2; i++) {
                a[i] = d.preciseOutline[map[i]];
                if (d.preciseHeight)
                    height[i] = d.preciseHeight[map[i]];
                if (d.preciseOrigin)
                    origin[i] = d.preciseOrigin[map[i]];
            }
            d.preciseOutline = a;
            d.preciseHeight = height;
            d.preciseOrigin = origin;
        }
        d.fineOutline = null;
        for (const k of C.LABELS) {
            const L = new Int16Array(N2);
            for (let i = 0; i < N2; i++)
                L[i] = d.layers[k][map[i]];
            d.layers[k] = L;
        }
        const f = W2 / W;
        for (const site of d.baseState?.magic?.places || []) {
            site.x=Math.floor(site.x*f)+.5;
            site.y=Math.floor(site.y*f)+.5;
            const {min,max}=G.MagicEditor.limits(site.kind,FW2);
            site.radius=clamp(Math.round(site.radius*f),min,max);
        }
        for (const c of d.cities) {
            c.x = +(c.x * f).toFixed(2);
            c.y = +(c.y * f).toFixed(2);
        }
        for (const r of d.roads) {
            r.pts = r.pts.map(v => v * f);
            if (r.knots)
                r.knots = r.knots.map(v => v * f);
        }
        for (const k of ['cultures', 'languages', 'religions'])
            for (const e of d[k])
                if (e.origin)
                    e.origin = e.origin.map(v => v * f);
        d.W = W2;
        d.H = H2;
        if (physical)
            C.installGeneratedTerrain(d, physical, resampledLakes);
        S.coast = null;
        S.coastSamplerCache = null;
        S.scrKey = '';
        d.human = human;
        C.syncHumanCoarse(d);
        d._g = null;
        d._A = null;
        d.terrainRev++;
        S.undo.length = 0;
        S.redo.length = 0;
        S.nat = null;
        fitView();
        changed('terrain');
        toast(`世界精度改为 ${res} 网格`);
    }
    // ---------- 入口 ----------
    // 创作世界：板块推演 / 继续草稿；空世界：直接从一片汪洋开始。都在世界地图上编辑。
    function startDialog(draftsOnly = false) {
        build();
        const drafts = listDrafts(), m = ui.modal;
        G.Home.hide();
        if ($('wizard'))
            $('wizard').hidden = true;
        m.hidden = false;
        const createOptions = `<h3>创作世界</h3><p>用板块推演先生成一版大陆，或从空白画起，也可以继续之前的草稿。之后在世界地图上用画笔修改地形、国家、文化与城市，每一步都能手绘、自动生成、生成后修改。</p>
      <div class="st-grid">
        <label class="st-num"><span>星球大小</span><select id="stRadius">${G.Config.Q.find(q => q.id === 'radius').o.map(([value, name, detail]) => `<option value="${value}" ${value === '6400' ? 'selected' : ''}>${esc(name)} · ${esc(detail)}</option>`).join('')}</select></label>
        <label class="st-num"><span>绘图网格</span><select id="stRes"><option value="">随星球大小</option>${G.Config.GRID_WIDTHS.map(w => `<option value="${w}">${w} × ${w / 2}</option>`).join('')}</select></label>
        <label class="st-num"><span>随机种子</span><input id="stSeed" type="number" value="${(Math.random() * 1e6) | 0}"></label></div>
      <div class="st-starts st-starts2"><button class="st-card" data-start="tectonic"><b>板块推演地形</b><small>用世界生成器的板块构造引擎生成</small></button><button class="st-card" data-start="blank"><b>空世界</b><small>一片汪洋，从画大陆开始</small></button></div>`;
        m.innerHTML = `<div class="st-dlg st-start">${draftsOnly ? '<h3>继续编辑草稿</h3>' : createOptions}
      ${drafts.length ? `${draftsOnly ? '' : '<h4>继续编辑草稿</h4>'}<div class="st-drafts">${drafts.map(x => `<div class="st-draft"><button class="st-open-draft" data-draft="${esc(x.id)}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="">` : '<i></i>'}<span><b>${esc(x.name)}</b><small>${esc(x.summary || '')} · ${new Date(x.updated).toLocaleString('zh-CN', { hour12: false })}</small></span></button><button class="st-x" data-deldraft="${esc(x.id)}" aria-label="删除草稿 ${esc(x.name)}">×</button></div>`).join('')}</div>` : draftsOnly ? '<p>本机还没有草稿。</p>' : ''}
      <div class="st-row"><button class="btn ghost" data-start="cancel">${draftsOnly ? '返回首页' : '取消'}</button></div></div>`;
        m.onclick = async (e) => {
            const b = e.target.closest('[data-start], [data-draft], [data-deldraft]');
            if (!b)
                return;
            if (b.dataset.deldraft) {
                e.stopPropagation();
                if (confirm('删除这份草稿？已保存的地图可在“我的世界”打开。')) {
                    try {
                        await deleteDraft(b.dataset.deldraft);
                        startDialog(draftsOnly);
                    }
                    catch (err) {
                        toast('删除草稿失败：' + err.message);
                    }
                }
                return;
            }
            if (b.dataset.draft) {
                try {
                    const d = await loadDraft(b.dataset.draft);
                    if (!d)
                        throw new Error('本机找不到这份草稿');
                    m.hidden = true;
                    await openDraft(d, drafts.find(entry => entry.id === d.id)?.updated);
                }
                catch (err) {
                    m.hidden = false;
                    toast('草稿读取失败：' + err.message);
                }
                return;
            }
            const k = b.dataset.start;
            if (k === 'cancel') {
                m.hidden = true;
                if (draftsOnly)
                    G.Home.show();
                else if (!on)
                    app.studioClosed();
                return;
            }
            const settings = G.Config.defaults();
            settings.a.radius = $('stRadius').value;
            settings.res = +$('stRes').value || null;
            settings.seed = parseInt($('stSeed').value, 10) | 0;
            m.hidden = true;
            await newWorld(k, settings);
        };
    }
    async function newWorld(kind, settings, name, geography) {
        if (settings)
            delete settings.worldName;
        const cfg = G.Config.toCfg(settings);
        const d = C.newDoc({ W: cfg.W / 2, H: cfg.H / 2, radius: cfg.radius, seed: cfg.seed, name: (name && String(name).trim().slice(0, 40)) || (kind === 'blank' ? '空白世界' : '新的世界') });
        d.baseState = settings;
        d.standalone = true;
        if (geography) {
            C.installGeneratedTerrain(d, geography.full, geography.lakes);
            d.modes.terrain = 'auto';
            const land = Uint8Array.from(geography.full, (height, i) => +(height > 0 && !geography.lakes?.[i]));
            C.ensureHuman(d, { W: geography.fullW, H: geography.fullH, land });
        }
        try {
            if (!await open(d, geography ? { step: 'people' } : {}))
                return;
        }
        catch (error) {
            if (!on)
                app.studioClosed();
            toast('进入编辑失败：' + error.message);
            return;
        }
        if (kind === 'tectonic')
            tectonic().then(() => { S.step = 'terrain'; S.tool = 'raise'; renderAll(); }).catch(err => toast('生成失败：' + err.message));
        if (kind === 'blank' && !geography)
            hint('用画陆地笔在海上起稿，再用抬高、降低或山脉笔调整起伏。');
    }
    // 已有世界的草稿需要还原对应地图，才能在原世界应用修改。
    async function openDraft(d, savedAt) {
        const st = app.state, edit = st && (st.humanEdit || st.creation);
        const links = worldDrafts();
        const linked = Object.values(links).includes(d.id);
        const cur = st && (links[curWorldKey()] === d.id || !linked && edit?.draft === d.id) && app.map?.d;
        if (cur && app.map.W === d.W * 2 && app.map.H === d.H * 2) {
            await editWorld(st, app.names.world || $('worldName').textContent);
            return;
        }
        const saved = app.loadSaved().find(w => links[w.key] === d.id || !linked && (w.state?.humanEdit || w.state?.creation)?.draft === d.id);
        if (saved && Number(saved.state?.res) === d.W * 2) {
            if (!app.openWorldKey(saved.key, { editAfterLoad: true }))
                G.Home.show();
            return;
        }
        if (!d.standalone && (saved || linked || d.terrainBinding || d.baseState)) {
            if (!await confirmBox('单独打开这份草稿？', '本机没有与这份草稿匹配的世界。可以继续绘制并生成独立世界，原地图保留。', '单独编辑草稿')) {
                startDialog(true);
                return;
            }
            // A standalone edit must never write back over the world-linked draft.
            d.id = C.newId();
            d.standalone = true;
            delete d.terrainBinding;
        }
        await open(d, { follow: false, savedAt });
    }
    async function open(d, opt) {
        const sequence = opt?.sequence ?? ++openSequence;
        await TerrainAnalysis.ready();
        if (sequence !== openSequence || (opt?.source && opt.source !== app.data))
            return false;
        opt = opt || {};
        C.ensureHuman(d);
        const st = freshState(d);
        st.follow = !!opt.follow;
        st.baseT = opt.baseT || null;
        st.baseL = opt.baseL || null; // 编辑态在细网格上绘制当前国界。
        st.baseDoc = opt.baseDoc || null;
        st.worldKey = opt.worldKey || null;
        st.full = opt.full && opt.baseT ? { ...opt.full, T: opt.baseT, explicitLakeOutline: !!st.baseDoc?.currentLakes, preciseOutline: st.baseDoc?.preciseOutline,
            fineOutline: st.baseDoc?.fineOutline, preciseHeight: st.baseDoc?.preciseHeight, preciseOrigin: st.baseDoc?.preciseOrigin } : null;
        const pendingTerrain = st.baseT && terrainDiffers(d, st.baseT, st.baseDoc);
        if (!pendingTerrain && opt.full?.seatScores)
            keepSeatScores(d, opt.full.seatScores);
        st.terrainReadyRev = pendingTerrain || !st.follow && d.modes.terrain !== 'empty' ? -1 : d.terrainRev;
        if (st.follow)
            d.humanTerrainRev = pendingTerrain ? -1 : d.terrainRev;
        try {
            st.thumb = app.map && app.map.cv ? (() => { const t = document.createElement("canvas"); t.width = 256; t.height = 128; t.getContext("2d").drawImage(app.map.cv, 0, 0, 256, 128); return t.toDataURL('image/jpeg', 0.7); })() : '';
        }
        catch (e) {
            st.thumb = '';
        }
        if (d.modes.terrain === 'empty') {
            st.geoStep = st.step = 'outline';
            st.tool = 'land';
        }
        else { // 跟随世界地图：当前看的是哪张图，就改哪张；人口、气候这类推演结果图换到最接近的可编辑图
            let r = st.follow && app ? (pendingTerrain || app.tab === 'geo' ? { step: 'terrain' } : stepForTopic(app.tab, app.topic())) : null;
            if (st.follow && app.isBuiltinEarth() && (!r || GEO_STEPS.includes(r.step))) r = { step: 'country' };
            if (!r && st.follow)
                r = { step: app.tab === 'human' ? 'country' : 'terrain' };
            st.step = (r && r.step) || opt.step || 'terrain';
            if (r && r.sub)
                st.sub = r.sub;
            st.tool = st.step === 'province' ? 'pick' : (toolsOf(st.step)[0]?.[0] || 'pan');
            if (GEO_STEPS.includes(st.step))
                st.geoStep = st.step;
        }
        st.savedAt = opt.savedAt;
        analyzeNow(st);
        show(st);
        if (st.follow)
            syncMap();
        S.pending = differsFromBase();
        S.opened = true;
        if (!st.savedAt)
            markDirty(false);
        renderAll();
        saveBadge();
        scheduleCoast(true);
        return true;
    }
    // 草稿与这张地图是否不同（上次没应用的改动）
    function differsFromBase(includeName = true) {
        const d = doc();
        if (!S.baseT)
            return true;
        if (magicChanged(d)) return true;
        if (includeName && S.baseDoc && d.name !== S.baseDoc.name)
            return true;
        if (d.human && S.baseDoc?.human)
            for (const k of C.LABELS) {
                const A = d.human.layers[k], B = S.baseDoc.human.layers[k];
                if (A.length !== B.length)
                    return true;
                for (let i = 0; i < A.length; i++)
                    if (A[i] !== B[i])
                        return true;
            }
        if (terrainDiffers(d, S.baseT, S.baseDoc))
            return true;
        if (S.baseL)
            for (const k of C.LABELS) {
                const A = d.layers[k], B = S.baseL[k];
                if (!B || B.length !== A.length)
                    continue;
                for (let i = 0; i < A.length; i++)
                    if (A[i] !== B[i] && d.terrain[i] > 0)
                        return true;
            }
        if (S.baseDoc) {
            const prov = new Set();
            for (const k of C.LABELS)
                for (const e of S.baseDoc[C.TABLE[k]])
                    if (e.provisional)
                        prov.add(k + e.id); // 暂定名在生成历史后换成了历史国名，不算玩家的改动
            // 包含实际可编辑属性，避免只改政体、国教、治所或发源地后重新打开时误报没有改动。
            const sig = x => JSON.stringify([
                x.cities.map(c => [c.id, c.name, c.x, c.y, c.size, c.pop ?? null, c.type ?? null, !!c.capital]),
                x.roads.map(r => [r.id, r.kind, r.cls, r.a, r.b, r.pts, r.knots]),
                ...C.LABELS.map(k => x[C.TABLE[k]].map(e => [e.id, prov.has(k + e.id) ? '' : e.name, e.color,
                    k === 'country' ? [e.regimeOverride, ...C.COUNTRY_LINKS.map(r => e[r.selected])] : null,
                    k === 'province' ? [e.country ?? null, e.seat ?? null] : null,
                    k === 'language' ? e.culture ?? null : null,
                    PEOPLE.includes(k) ? [e.species, e.libraryId, e.lib, e.origin ?? null, e.subsistence ?? null, e.type ?? null] : null]))
            ]);
            if (sig(d) !== sig(S.baseDoc))
                return true;
        }
        return false;
    }
    // 编辑当前世界：有底稿的世界打开底稿；程序生成的世界把地形与人文导入为“自动生成”的底稿（同一个世界只导入一次，之后接着上次的草稿改）。
    // 都直接画在这张地图上，并取得地图的原分辨率高程作为预览与应用的底图
    const WORLD_DRAFTS = 'planet-creation-world-drafts-v1';
    const worldDrafts = () => { try {
        const m = JSON.parse(localStorage.getItem(WORLD_DRAFTS) || '{}');
        return m && typeof m === 'object' ? m : {};
    }
    catch (e) {
        return {};
    } };
    function linkDraft(key, id) {
        if (!key)
            return;
        const links = worldDrafts();
        if (id && links[key] === id)
            return;
        if (id)
            links[key] = id;
        else
            delete links[key];
        localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
    }
    function moveDraft(from, to, id) {
        if (!to)
            return;
        const links = worldDrafts();
        if (from !== to && links[from] === id)
            delete links[from];
        links[to] = id;
        localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
    }
    const curWorldKey = () => { try {
        return app.worldKey ? app.worldKey() : app.state ? G.Config.encode(app.state) : '';
    }
    catch (e) {
        return '';
    } };
    // 已应用的自动图层来自推演结果，而不是打包前的旧世界。重新进入编辑时同步底稿和基准，保留尚未应用的手工修改。
    function refreshAutoHuman(base, draft, world, revision, recomputeAuto) {
        const baseline = { layers: Object.fromEntries(C.LABELS.map(k => [k, Int16Array.from(base.layers[k])])) };
        if (!base.human)
            hydrateHuman(base, world, null);
        if (draft !== base && !draft.human)
            hydrateHuman(draft, world, baseline);
        const temp = C.newDoc({ W: base.W, H: base.H, seed: base.seed, name: base.name, radius: base.radius });
        temp.coastV = base.coastV;
        temp.nextId = base.nextId;
        temp.terrain.set(base.terrain);
        importHuman(temp, world, 'auto');
        const derived = mode => mode === 'empty' || (recomputeAuto && mode === 'auto');
        const modes = Object.assign({}, base.modes);
        const retainedLayers = C.retainedLayers(base,k=>!derived(modes[k]));
        const copy = target => {
            const oldCultures = target.cultures, oldCities = target.cities, copied = new Set();
            for (const k of C.LABELS) {
                if (retainedLayers.has(k) || !['auto', 'empty'].includes(target.modes[k]))
                    continue;
                target.human.layers[k].set(temp.human.layers[k]);
                target[C.TABLE[k]] = JSON.parse(JSON.stringify(temp[C.TABLE[k]]));
                target.modes[k] = temp[C.TABLE[k]].length ? 'auto' : 'empty';
                copied.add(k);
            }
            if (copied.has('language') || copied.has('culture')) {
                const source = copied.has('language') ? temp.cultures : oldCultures;
                const culture = new Map(source.map(c => [c.id, (target.cultures.find(t => t.id === c.id) || target.cultures.find(t => c.sourceCreation != null && (t.sourceCreation ?? t.id) === c.sourceCreation) || target.cultures.find(t => Number.isInteger(c.sourceIndex) && t.sourceIndex === c.sourceIndex))?.id ?? null]));
                for (const language of target.languages)
                    if (language.culture != null)
                        language.culture = culture.get(language.culture) ?? null;
            }
            if (copied.has('province') && !copied.has('country')) {
                const country = new Map(temp.countries.map(c => [c.id, (target.countries.find(t => c.sourceCreation != null && (t.id === c.sourceCreation || t.sourceCreation === c.sourceCreation)) || target.countries.find(t => Number.isInteger(c.sourceIndex) && t.sourceIndex === c.sourceIndex) || target.countries.find(t => t.name === c.name))?.id]));
                const valid = new Set();
                target.provinces = target.provinces.filter(p => { p.country = country.get(p.country); if (p.country == null)
                    return false; valid.add(p.id); return true; });
                for (let i = 0; i < target.human.layers.province.length; i++)
                    if (!valid.has(target.human.layers.province[i]))
                        target.human.layers.province[i] = -1;
            }
            const replaceCities = derived(modes.cities) && ['auto', 'empty'].includes(target.modes.cities);
            if (replaceCities) {
                target.cities = structuredClone(temp.cities);
                target.modes.cities = temp.modes.cities;
            }
            const byId = new Map(target.cities.map(c => [c.id, c])), byCreation = new Map(), byIndex = new Map();
            for (const c of target.cities) {
                if (c.sourceCreation != null)
                    byCreation.set(c.sourceCreation, c);
                if (Number.isInteger(c.sourceIndex))
                    byIndex.set(c.sourceIndex, c);
            }
            function cityLinks(cities) {
                return new Map(cities.map(c => {
                    const stable = byId.get(c.id) || byCreation.get(c.id) || byId.get(c.sourceCreation) || byCreation.get(c.sourceCreation);
                    const prior = byIndex.get(c.sourceIndex), sameSite = prior && prior.x === c.x && prior.y === c.y;
                    return [c.id, stable?.id ?? (sameSite ? prior.id : null)];
                }));
            }
            const imported = cityLinks(temp.cities), retained = cityLinks(oldCities);
            const seats = copied.has('province') ? imported : retained;
            if (replaceCities || copied.has('province'))
                for (const p of target.provinces)
                    for (const field of ['seat', 'autoSeat']) {
                        if (p[field] != null)
                            p[field] = seats.get(p[field]) ?? null;
                    }
            for (const [mode, kind] of [['roads', 'land'], ['waterways', 'water']]) {
                const replace = derived(modes[mode]) && ['auto', 'empty'].includes(target.modes[mode]);
                if (replace) {
                    target.roads = target.roads.filter(r => r.kind !== kind).concat(structuredClone(temp.roads.filter(r => r.kind === kind)));
                    target.modes[mode] = temp.modes[mode];
                }
                if (replace || replaceCities)
                    for (const r of target.roads)
                        if (r.kind === kind) {
                            const ids = replace ? imported : retained;
                            for (const key of ['a', 'b'])
                                if (r[key] != null)
                                    r[key] = ids.get(r[key]) ?? null;
                        }
            }
            C.clipProvinces(target);
            C.syncHumanCoarse(target);
            target.nextId = Math.max(target.nextId, temp.nextId);
            target.autoHumanRevision = revision;
        };
        if (draft !== base && draft.autoHumanRevision !== revision)
            copy(draft);
        copy(base);
    }
    // A saved brush document stores authoring heights. Start the next session at the
    // measured mean of the published four physical cells, carrying just unpublished edits.
    function bindPublishedTerrain(draft, baseline, physicalMeans, packHash) {
        const authored = baseline.terrain;
        if (draft.terrainBinding !== packHash) {
            if (draft.generatedElevation && baseline.currentElevation) {
                // The saved draft may still include the generated substrate that was just published.
                const edited = C.fullRaster(draft).elev;
                if (edited.every((z, i) => z === baseline.currentElevation[i]) &&
                    (!draft.generatedLakes || !baseline.currentLakes || C.outlineLakes(draft, edited).every((v, i) => v === baseline.currentLakes[i]))) {
                    delete draft.generatedElevation;
                    delete draft.generatedLakes;
                }
            }
            if (!draft.generatedElevation) {
                for (let i = 0; i < authored.length; i++) {
                    const from = authored[i], edited = draft.terrain[i];
                    if (draft.sculptOrigin?.[i] && draft.sculptOrigin[i] === baseline.sculptOrigin?.[i])
                        draft.sculptOrigin[i] = 0;
                    if (edited === from)
                        draft.terrain[i] = physicalMeans[i];
                    else if ((from > 0) === (edited > 0))
                        draft.terrain[i] = clamp(physicalMeans[i] + (edited - from), -11000, 9500);
                }
            }
            draft.terrainBinding = packHash;
        }
        delete baseline.sculptOrigin;
        delete baseline.substrateStrength;
        baseline.terrain = physicalMeans;
    }
    function alignWorldName(draft, baseline, publishedName) {
        if (!publishedName)
            return;
        if (draft.name === draft.baseWorldName || draft.name === baseline.name)
            draft.name = publishedName;
        baseline.name = publishedName;
        draft.baseWorldName = publishedName;
    }
    const draftFits = (draft, world) => draft.W === world.W && draft.H === world.H;
    function keepDraftAndEditMap(draft, world) {
        ui.busy.hidden = true;
        return confirmBox('草稿与当前地图的尺寸不同', `旧草稿为 ${draft.W * 2}×${draft.H * 2}，会保留在草稿库。继续将从当前地图的 ${world.W * 2}×${world.H * 2} 原始地形开始编辑。`, '保留旧草稿，编辑当前地图');
    }
    async function editWorld(state, name) {
        build();
        const sequence = ++openSequence;
        S = S || freshState(C.newDoc({ W: 1088, H: 544, seed: 1 }));
        ui.busy.hidden = false;
        ui.busy.querySelector('span').textContent = '正在打开编辑…';
        const source = app.data;
        try {
            const creation = state && (state.humanEdit || state.creation), r = await app.call('creationExport', { elevOnly: false }), x = r.data;
            if (sequence !== openSequence || source !== app.data) return;
            if (!x)
                throw new Error('当前没有打开的世界');
            for (const k of C.LABELS) {
                const key = C.TABLE[k];
                for (let i = 0; i < (x[key] || []).length; i++)
                    if (app.data?.[key]?.[i]?.name)
                        x[key][i].name = app.data[key][i].name;
            }
            // 与原先 find 一样，重复的创作编号保留第一次出现的城市。
            const byCreation = new Map();
            for (const c of source?.cities || [])
                if (c.creation != null && !byCreation.has(c.creation)) byCreation.set(c.creation, c);
            for (const city of x.cities || []) {
                const found = city.creation != null ? byCreation.get(city.creation) : source?.cities?.[city.sourceIndex];
                if (found?.name)
                    city.name = found.name;
            }
            if (!app.map?.d || app.map.W !== x.fullW || app.map.H !== x.fullH ||
                x.fullW !== x.W * 2 || x.fullH !== x.H * 2 || x.full.length !== x.fullW * x.fullH)
                throw new Error('地图视图与当前世界网格不一致，请重新打开这张地图。');
            const full = { full: x.full, display: x.display, lakes: x.lakes, magicBase:x.magicBase, magicSites:x.magicSites,
                seatScores: x.seatScores, fullW: x.fullW, fullH: x.fullH };
            if (creation) {
                const key = curWorldKey(), links = worldDrafts(), linked = links[key];
                let d = await loadDraft(linked || creation.draft);
                const packDoc = await docFromAsset(creation.pack);
                if (sequence !== openSequence || source !== app.data) return;
                if (!packDoc)
                    throw new Error('找不到这个世界已应用的创作底稿');
                if (packDoc.W !== x.W || packDoc.H !== x.H)
                    throw new Error('已应用的底稿与当前地图尺寸不同，无法在这张地图上继续编辑。');
                const belongsElsewhere = d && !linked && (Object.entries(links).some(([world, id]) => world !== key && id === d.id)
                    || (d.terrainBinding && d.terrainBinding !== creation.pack.hash));
                const wrongSize = d && !draftFits(d, x);
                if (wrongSize && !await keepDraftAndEditMap(d, x))
                    return;
                if (!d || belongsElsewhere || wrongSize) {
                    d = C.unpack(C.pack(packDoc));
                    if (wrongSize || belongsElsewhere)
                        d.id = C.newId();
                    else if (linked)
                        d.id = linked;
                }
                d.seed = x.seed;
                bindPublishedTerrain(d, packDoc, x.elev, creation.pack.hash);
                alignWorldName(d, packDoc, name);
                if (packDoc.currentElevation)
                    packDoc.currentElevation = full.full;
                if (packDoc && x.countries && (!state.humanEdit || state.humanEdit.partial))
                    refreshAutoHuman(packDoc, d, x, creation.pack.hash, !!(creation.recomputeAutoHuman || creation.partial)); // 重摇过的世界：没编辑过的图层换成地图上的新版本
                hydrateHuman(d, x, packDoc);
                if (packDoc)
                    hydrateHuman(packDoc, x, null);
                C.bindCityAffiliations(d, x);
                C.bindCityAffiliations(packDoc, x);
                if (sequence !== openSequence || source !== app.data) return;
                const opened = await open(d, { sequence, source, follow: true, baseT: packDoc.terrain, baseL: packDoc.layers, full, baseDoc: packDoc, worldKey: curWorldKey() });
                if (opened && S.pending)
                    toast('接着上次的改动继续编辑：这些改动还没应用到地图。');
                return;
            }
            const key = curWorldKey();
            const fresh = C.newDoc({ W: x.W, H: x.H, seed: x.seed, name: name || '我的世界', radius: x.radius });
            fresh.terrain.set(x.elev);
            fresh.modes.terrain = 'auto';
            fresh.baseState = JSON.parse(JSON.stringify(state));
            fresh.rivers = JSON.parse(JSON.stringify(state.rivers || []));
            importHuman(fresh, x, 'auto');
            let d = null;
            const id = key && worldDrafts()[key];
            if (id) {
                d = await loadDraft(id);
                if (sequence !== openSequence || source !== app.data) return;
                if (state.earthReference && d?.baseState &&
                    G.Config.encode({ ...state, earthReference: false }) !== G.Config.encode({ ...d.baseState, earthReference: false })) d = null;
                if (d && !draftFits(d, x)) {
                    if (!await keepDraftAndEditMap(d, x))
                        return;
                    d = null;
                }
            }
            if (d) {
                d.seed = x.seed;
                hydrateHuman(d, x, fresh);
            }
            const resumed = !!d;
            if (!d)
                d = C.validate(C.unpack(C.pack(fresh)));
            alignWorldName(d, fresh, name);
            C.bindCityAffiliations(d, x);
            C.bindCityAffiliations(fresh, x);
            if (sequence !== openSequence || source !== app.data) return;
            const opened = await open(d, { sequence, source, follow: true, baseT: fresh.terrain, baseL: fresh.layers, full, baseDoc: fresh, worldKey: key });
            if (opened)
                toast(resumed && S.pending ? '接着上次的改动继续编辑：这些改动已保存在草稿里，还没应用到地图。' : state.earthReference ? '选择国家、省市、文明或道路，完成后点击应用。' : '可以直接在当前地图上画陆地、海洋或调整起伏，完成后点击应用。');
        }
        catch (e) {
            if (sequence === openSequence && source === app.data) toast('进入编辑失败：' + e.message);
        } finally {
            if (sequence === openSequence && !S?.busy) ui.busy.hidden = true;
        }
    }
    if (G.PlayTrace) {
        drawNow = G.PlayTrace.measure('studio.draw', drawNow);
        prepLabels = G.PlayTrace.measure('studio.preview', prepLabels);
        prepareSeatScores = G.PlayTrace.measure('studio.scores', prepareSeatScores);
        flushSave = G.PlayTrace.measure('studio.save', flushSave);
        applyToMap = G.PlayTrace.measure('studio.apply', applyToMap);
    }
    function progress(m) {
        if (S?.busy && m.stage)
            ui.busy.querySelector('span').textContent = m.stage;
    }
    G.Studio = { get hasDrafts() { return listDrafts().length > 0; }, linkWorld: (from, to, keepOld) => { const id = worldDrafts()[from]; if (id == null || !to || from === to)
            return; if (keepOld) {
            const links = worldDrafts();
            links[to] = id;
            localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
        }
        else
            moveDraft(from, to, id); }, init: a => { app = a; build(); syncToggle(); }, startDialog, chooseStep, stepStatus, blank: (settings, name, geography) => newWorld('blank', settings, name, geography), editWorld, open, close, exit: () => { if (on && !S.busy)
            exitEdit(); }, deferMapTopic, onMapTopic, onMapDraw, engineInputFor, docFromAsset, progress, get isOpen() { return on; }, get terrainPreview() { return on && !S.compare && (S.ro || !GEO_STEPS.includes(S.step)) ? S.terrainPreview : null; }, get replacesMapRivers() { return !!(on && follow() && riverPreview()); }, get territoryDraft() { return !!(on && S?.follow && !S.compare && !S.ro && editingTerritory()); }, get politicalDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && ['country', 'province', 'people'].includes(S.step)); }, get cityDraft() { return !!(on && follow() && !S.compare && !S.ro && ['roads', 'province'].includes(S.step)); }, get terrainDraft() { return !!(on && follow() && !S.compare && !S.ro && GEO_STEPS.includes(S.step)); }, get roadDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && S.step === 'roads'); }, _cellToScreen: (x, y) => { const p = vp(); return [p.x0 + x * p.s, p.y0 + y * p.s]; }, _doc: () => S && S.doc, _S: () => S };
})(window);
