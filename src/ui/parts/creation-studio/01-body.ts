    'use strict';
    const C = G.Creation, $ = (id: string): any => document.getElementById(id);
    const TerrainAnalysis = G.TerrainAnalysis;
    const esc = (x: unknown): string => String(x ?? '').replace(/[&<>"']/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
    const rgbStudio = (c: readonly number[] | null | undefined): string => c ? `rgb(${c[0]},${c[1]},${c[2]})` : '#ccc';
    const hex = (c: readonly number[] | null | undefined): string => '#' + (c || [200, 200, 200]).map((v: number) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const unhex = (s: string) => [1, 3, 5].map(k => parseInt(s.slice(k, k + 2), 16));
    const clampStudio = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
    const BIOMES = [['冰盖', '#eef3f6'], ['苔原', '#bfc6b4'], ['北方针叶林', '#5f8f6e'], ['温带草原', '#c9d38c'], ['温带落叶林', '#7fb069'], ['温带雨林', '#3f8f6a'], ['地中海灌丛', '#b9b96a'], ['温带荒漠', '#dccb9a'], ['热带荒漠', '#ecd29a'], ['稀树草原', '#d6c66c'], ['热带季雨林', '#8cbf5a'], ['热带雨林', '#3f9a4c'], ['高山草甸与裸岩', '#b3a79a'], ['山地常绿林', '#648c62'], ['山地疏林与草地', '#a6af73']];
    const SUBSIST = [['', '按地理推断'], ['agrarian', '农耕'], ['pastoral', '游牧'], ['maritime', '海洋'], ['highland', '山地'], ['tribal', '部落']];
    const SIZES = [['metropolis', '大都会'], ['city', '城市'], ['town', '城镇']];
    const CITY_TYPES = [['market', '集镇'], ['port', '海港'], ['island-port', '岛港'], ['lake-port', '湖港'], ['river-city', '河港'], ['oasis', '绿洲']];
    const ROADCLS = [['trunk', '一级道路'], ['regional', '二级道路'], ['local', '三级道路']];
    const WATERCLS = [['trunk', '主航线'], ['regional', '普通航线']];
    const ROAD_STYLE: Record<string, Record<string, [string, number]>> = {
        land: { trunk: ['#c2462f', 2.6], regional: ['#bd6c31', 1.8], local: ['#93673f', 1.1] },
        water: { trunk: ['#24588c', 1.8], regional: ['#477ca9', 1.2] }
    };
    const roadClasses = (kind: string) => kind === 'water' ? WATERCLS : ROADCLS;
    const roadKind = (tool: string) => tool === 'road' ? 'land' : tool === 'waterway' ? 'water' : null;
    const gradeOptions = (classes: readonly string[][], selected: string) => classes.map(([k, label]: string[]) => `<option value="${k}" ${selected === k ? 'selected' : ''}>${label}</option>`).join('');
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
    const TOOLS: any = {
        outline: [['land', '画陆地', 'M4 17c3-1 4-6 8-6s5 4 8 3'], ['sea', '画海洋', 'M3 14c2-2 4 2 6 0s4 2 6 0 4 2 6 0'], ['lassoLand', '圈出陆地', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9z'], ['lassoSea', '圈出海洋', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9zM9 12h6'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        terrain: [['raise', '抬高', 'M12 5v14M6 11l6-6 6 6'], ['lower', '降低', 'M12 5v14M6 13l6 6 6-6'], ['smooth', '平滑', 'M3 12c3-3 6 3 9 0s6 3 9 0'], ['mountain', '山脉', 'M3 19l6-10 4 6 3-4 5 8z'], ['hills', '丘陵', 'M2 18c2-7 5-8 8-2 3-8 8-7 12 2z'], ['peak', '孤峰', 'M3 19L12 5l9 14z'], ['valley', '山谷', 'M3 6l5 10 4-6 4 6 5-10'], ['plateau', '高原', 'M3 18l4-7h10l4 7z'], ['plain', '平原', 'M3 15h18M3 11h18'], ['basin', '盆地', 'M3 8c2 9 16 9 18 0'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        water: [['lake', '画湖泊', 'M5 13c0-4 4-6 7-6s7 2 7 6-4 5-7 5-7-1-7-5z'], ['riverDraw', '画河流', 'M4 4c4 1 3 6 7 7s3 6 9 9M17 20h3v-3'], ['riverEdit', '编辑河流', 'M4 18c3-1 4-6 8-7s5-5 8-6M7 15.5a1.6 1.6 0 1 0 0 .1M16 8a1.6 1.6 0 1 0 0 .1'], ['riverCut', '截断河流', 'M4 6c4 1 4 4 8 5s4 4 8 5M9 15l6-6M9 9l6 6'], ['riverErase', '删除手绘河', 'M4 6c4 1 4 4 8 5s4 4 8 5M5 19l14-14'], ['land', '填湖为陆', 'M4 17c3-1 4-6 8-6s5 4 8 3'], ['smooth', '平滑湖岸', 'M3 12c3-3 6 3 9 0s6 3 9 0'], ['eraseT', '橡皮擦', 'M5 15l8-8 6 6-5 5H8z'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        label: [['pick', '选择', 'M5 3l12 8-6 1-3 6z'], ['paint', '涂抹改界', 'M4 20l4-1 11-11-3-3L5 16z'], ['lasso', '圈地改界', 'M6 7c4-4 12-3 13 2s-5 8-9 7-7-6-4-9z'], ['fill', '整片填色', 'M5 12l7-7 7 7-7 7zM19 15c1 2 2 3 1 4'], ['erase', '擦除', 'M5 15l8-8 6 6-5 5H8z'], ['annexProvince', '吞并整省', 'M3 15h7M7 12l3 3-3 3M12 5l7-2 2 7-5 4-4-4z'], ['annex', '吞并整国', 'M3 12h8M8 9l3 3-3 3M17 12a4 4 0 1 0 0-.1'], ['origin', '设发源地', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 10h.01'], ['pan', '移动视图', 'M12 3v18M3 12h18']],
        roads: [['road', '画陆路', 'M5 21L10 3M14 3l5 18M12 6v2M12 11v2M12 16v2'], ['waterway', '画水路', 'M3 9c3-2 5 2 9 0s6 2 9 0M3 15c3-2 5 2 9 0s6 2 9 0'], ['select', '编辑路线', 'M5 3l12 8-6 1-3 6z'], ['pan', '移动视图', 'M12 3v18M3 12h18']]
    };
    TOOLS.province = [
        ...TOOLS.label.filter(([key]: any) => !['origin', 'annex', 'annexProvince', 'pan'].includes(key)),
        ['placeSeat', '设治所', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 8v4M10 10h4'],
        ['placeCity', '放置城市', 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z'],
        ['citySelect', '编辑城市', 'M4 20V10l5-3v13M9 20V5l6-2v17M15 20v-9l5 2v7'],
        TOOLS.label.at(-1)
    ];
    const toolsOf = (step: string) => step === 'country' || step === 'people' ? TOOLS.label.filter((t: [string, string, string]) => (t[0] !== 'origin' || step === 'people') && (!['annex', 'annexProvince'].includes(t[0]) || step === 'country')) : TOOLS[step] || [];
    const needsSelection = (key: string) => ['paint', 'lasso', 'fill', 'erase', 'annex', 'annexProvince', 'origin', 'placeSeat'].includes(key);
    const BRUSH_HELP: Record<string, string> = { land: '在海上画出陆地；大小调到 1 以下是细笔，直接画在地图原分辨率上，适合勾海岸、半岛和小岛', sea: '把陆地淹成海；大小调到 1 以下是细笔，可以刻出海峡、峡湾和细小水道', raise: '沿原有地势逐笔抬高', lower: '沿原有地势逐笔降低', smooth: '抹平局部高差', mountain: '沿笔迹塑造有峰峦和支脉的山地', hills: '绘制起伏柔和的丘陵', peak: '绘制独立山峰与周边坡地', valley: '沿笔迹切出山谷', plateau: '平顶陡边的高地', plain: '压平为低平原', basin: '四周高、中间低的内陆盆地', lake: '内陆积水成湖；连到外海就成了海湾' };
    const BRUSH_TOOLS = ['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake', 'eraseT', 'paint', 'erase'];
    // ---------- 存储：草稿（底稿二进制，gzip）在 IndexedDB，目录在 localStorage ----------
    const LIST_KEY = 'planet-creation-list-v1';
    const openDB = () => G.WorldStore.openDb('planet-creation-1', 1, 'drafts');
    const tx = (mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest | undefined) => openDB().then((db: IDBDatabase) => new Promise((res, rej) => { const t = db.transaction('drafts', mode), q = fn(t.objectStore('drafts')); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error || new Error('草稿读写失败')); }));
    async function gzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> { if (typeof CompressionStream !== 'function')
        return bytes; const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }
    function gzipDraft(doc: { [key: string]: unknown }): Promise<{ bytes: Uint8Array<ArrayBuffer>; land: number }> {
        return new Promise((resolve, reject) => {
            const worker = new Worker('app/creation-save-worker.js?build=1711overlay11');
            const done = <T>(fn: (v: T) => void, value: T) => { worker.terminate(); fn(value); };
            worker.onmessage = e => e.data?.error ? done(reject, new Error(e.data.error)) : done(resolve, { bytes: new Uint8Array(e.data.bytes), land: e.data.land });
            worker.onerror = e => done(reject, new Error(e.message || '草稿压缩失败'));
            worker.onmessageerror = () => done(reject, new Error('草稿压缩结果无效'));
            const snapshot: Record<string, unknown> = {};
            for (const k of Object.keys(doc))
                if (k[0] !== '_' && k !== 'currentElevation' && k !== 'currentLakes')
                    snapshot[k] = doc[k];
            snapshot['_summaryLakes'] = S?.doc === doc ? analysisLakes(S) : doc['generatedLakes'] || doc['currentLakes'];
            try {
                worker.postMessage(snapshot);
            } catch (err: unknown) {
                done(reject, err instanceof Error ? err : new Error(String(err)));
            }
        });
    }
    async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> { if (bytes[0] !== 0x1f || bytes[1] !== 0x8b)
        return bytes; const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }
    const listDrafts = () => { try {
        const a = JSON.parse(localStorage.getItem(LIST_KEY) || '[]');
        return Array.isArray(a) ? a : [];
    }
    catch (e) {
        return [];
    } };
    const storeList = (a: unknown) => localStorage.setItem(LIST_KEY, JSON.stringify(a));
    interface DraftRecord extends Record<string, unknown> {
        id: string; name: string; W: number; countries: unknown[]; cities: unknown[];
    }
    async function saveDraft(doc: DraftRecord, thumb: string) {
        const op = globalThis.window?.PlanetDiagnostics?.begin('DRAFT_STARTED');
        try {
            const size = await persistDraft(doc, thumb);
            globalThis.window?.PlanetDiagnostics?.log('DRAFT_SAVED', op);
            return size;
        } catch (error) {
            globalThis.window?.PlanetDiagnostics?.log('DRAFT_FAILED', op, error);
            throw error;
        }
    }
    async function persistDraft(doc: DraftRecord, thumb: string) {
        const id = doc.id, name = doc.name, W = doc.W;
        const countries = doc.countries.length, cities = doc.cities.length;
        const { bytes, land } = await gzipDraft(doc);
        await tx('readwrite', (s: IDBObjectStore) => s.put(new Blob([bytes], { type: 'application/octet-stream' }), id));
        const list = listDrafts().filter(d => d.id !== id);
        list.unshift({ id, name, updated: Date.now(), W, thumb: thumb || '', summary: `${countries} 国 · ${cities} 城 · 陆地 ${(land * 100).toFixed(0)}%` });
        storeList(list);
        return bytes.length;
    }
    async function loadDraft(id: string, metadataOnly = false) {
        const blob = await tx('readonly', s => s.get(id));
        if (blob === undefined)
            return null;
        if (!(blob instanceof Blob))
            throw new Error('草稿数据格式无效');
        const draft = C.unpack(await gunzip(new Uint8Array(await blob.arrayBuffer())), metadataOnly);
        return metadataOnly ? draft : C.validate(draft);
    }
    async function deleteDraft(id: string) {
        const list = listDrafts(), entry = list.find(d => d.id === id);
        storeList(list.filter(d => d.id !== id));
        try {
            await tx('readwrite', (s: any) => s.delete(id));
        }
        catch (err) {
            const current = listDrafts();
            if (entry && !current.some(d => d.id === id))
                storeList([...current, entry].sort((a, b) => b.updated - a.updated));
            throw err;
        }
    }
    // 世界存档里引用的底稿包（WorldAssets，按内容摘要）→ 交给推演引擎的人文输入
    async function docFromAsset(asset: any) { const blob = await G.WorldAssets.get(asset.hash); return C.validate(C.unpack(await gunzip(new Uint8Array(await blob.arrayBuffer())))); }
    function engineInputFor(doc: any, opt: any = {}) {
        C.ensureHuman(doc);
        const input = C.engineInput(doc, opt);
        if (opt.current && doc.currentElevation)
            input.currentElevation = doc.currentElevation;
        return input;
    }
    // ---------- 状态 ----------
    let S: any = null, app: any = null, on = false, ui: any = null, openSequence = 0;
    const brushDefaults = { outline: { size: 10, strength: 0.5, jitter: 0.6, algorithm: 0.6 }, terrain: { size: 6, strength: 0.45, jitter: 0.55, algorithm: 0.6, protectCoast: true }, water: { size: 4, strength: 0.4, jitter: 0.4 }, label: { size: 6, strength: 1, jitter: 0.2 } };
    function freshState(doc: any) {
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
    function terrainDiffers(d: any, terrain: any, baseline: any, tolerance = 0) {
        if (baseline && riverKey(d) !== riverKey(baseline))
            return true;
        if (d.generatedLakes !== baseline?.generatedLakes && (d.generatedLakes || baseline?.generatedLakes))
            return true;
        if (d.generatedElevation !== baseline?.generatedElevation && (d.generatedElevation || baseline?.generatedElevation))
            return true;
        if (!terrain || d.terrain.length !== terrain.length || d.terrain.some((v: number, i: number) => Math.abs(v - terrain[i]) > tolerance))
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
    const STRIP: any = [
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
    function riverWidthField(kind: any, metres: any, automatic: any, segment?: any) {
        const label = kind === 'source' ? '新河起点宽度' : '第 ' + (segment + 1) + ' 段河宽';
        return `<label class="st-num"><span>${label}（米）</span><input type="number" inputmode="decimal" min="0.1" max="50000" step="any" data-river-width="${kind}" aria-label="${label}（米）" value="${metres || ''}" placeholder="自动"></label>${automatic ? '<button class="btn ghost" data-seg-size="0">随流量自动</button>' : ''}`;
    }
    const riverKeys = new WeakMap(), NO_RIVERS: any = [];
    const riverKey = (d: any) => { const list = d?.rivers || NO_RIVERS; let k = riverKeys.get(list); if (k === undefined) {
        k = JSON.stringify(list);
        riverKeys.set(list, k);
    } return k; };
    // 水系预览是否对应当前的地形与河流
    const natFresh = (d: any) => !!(S.nat && S.natRev === d.terrainRev && S.natRivers === riverKey(d));
    const stripOf = () => S.ro ? null : GEO_STEPS.includes(S.step) ? 'terrain' : S.step === 'people' ? S.sub : S.step;
    // 地图专题图 → 编辑内容；没有对应的（人口、气候……）是推演结果，不能直接画
    function stepForTopic(tab: any, topic: any) {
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
    const MAP_OF: any = { outline: ['geo', 'terrain'], terrain: ['geo', 'terrain'], water: ['geo', 'terrain'], country: ['human', 'country'], province: ['human', 'province'], roads: ['geo', 'terrain'] };
    const MAP_KEEP: any = { country: ['country', 'govern', 'system', 'dejure'] }; // 这几张图都画国界，不必强行换图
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
    function onMapTopic(tab: any, topic: any) {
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
    function requestStep(id: any, sub?: any) {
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
    function goStrip(id: any) {
        if (id === 'terrain')
            requestStep(GEO_STEPS.includes(S.step) ? S.step : S.geoStep || 'terrain');
        else if (PEOPLE.includes(id))
            requestStep('people', id);
        else
            requestStep(id);
    }
    function deferMapTopic(tab: any, topic: any, commit: any) {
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
    function rebuildTerrain(st: any) {
        const rev = st.doc.terrainRev;
        if (st.terrainJob?.rev === rev)
            return st.terrainJob.promise;
        const job: any = { rev };
        st.terrainJob = job;
        job.promise = rebuildTerrainRevision(st).finally(() => { if (st.terrainJob === job)
            st.terrainJob = null; });
        return job.promise;
    }
    function terrainRequest(st: any, forApply = false, type = 'creationRebuildTerrain') {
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
    function blankSurface(st: any) {
        const rev = st.doc.terrainRev;
        if (st.blankSurface?.rev === rev)
            return st.blankSurface.job;
        const entry: any = st.blankSurface = { rev };
        entry.job = terrainRequest(st, false, 'creationLakePreview').then((result: any) => {
            entry.raster = result.raster;
            return result;
        }, (error: any) => {
            if (st.blankSurface === entry) st.blankSurface = null;
            throw error;
        });
        return entry.job;
    }
    function blankRaster(st: any) {
        return !st.follow && st.blankSurface?.rev === st.doc.terrainRev && st.stroke?.kind !== 'terrain' ? st.blankSurface.raster : null;
    }
    function scheduleLakePreview(st: any) {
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
    function stillLake(full: any, i: any, z: any) {
        return z <= 0 || !!(full?.lakes?.[i] && full.full[i] > 0 && G.TerrainImport.retainsLake(full.full[i], z, true, full.display?.[i] ?? full.full[i]));
    }
    function lakeSampler(water: any, W: any, H: any, raw: any) {
        const live = S.liveLakeCells, original = terrainBase();
        if (!water && !live && !original?.lakes)
            return null;
        const z = new Float64Array(4), depth = new Float64Array(4), native = new Int32Array(4);
        const tileWidth = Math.ceil(W / 16), lakeTiles = new Map();
        // The shore sampler searches four cells past each of the four patch corners.
        // A tile with no possible lake in that halo has no lake colour or bank shading.
        function tileHasLake(x: any, y: any, key: any) {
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
        function cellDepth(i: any, h: any) {
            const d = live?.depth.get(i);
            if (d !== undefined) return d;
            if (water && settled) return water.lake[i] ? water.depth[i] : -1;
            if (!stillLake(original, i, h)) return -1;
            return water ? (water.lake[i] ? water.depth[i] : -1) : original?.lakes?.[i] ? 0 : -1;
        }
        const generated = doc().generatedLakes;
        const signedBed = (x: any, y: any) => {
            const height = raw(x, y);
            return cellDepth(y * W + x, height) >= 0 ? Math.min(-0.01, height) : height;
        };
        // Natural lake beds can sit above sea level, so both old and newly
        // painted lake cells must carry the same sign in the shoreline spline.
        const shoreAt = G.Noise.drawnShoreSampler(W, H, signedBed,
            (x: any, y: any) => cellDepth(y * W + x, raw(x, y)) >= 0);
        let lastX = -1, lastY = -1, possible = false, marine = false;
        const sample: any = (x: any, y: any, tx: any, ty: any) => {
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
            return 1 + clampStudio(Math.floor(255 * d), 0, 255);
        };
        return sample;
    }
    // Classify only the new brush footprint. An existing sea on its rim is an
    // outlet; a land-bounded component inherits the regular lake material.
    function updateLiveWater(box: [number, number, number, number]): [number, number, number, number] | undefined {
        const W = doc().W * 2, H = doc().H * 2, pad = C.coastReach * 2 + 5;
        const left = Math.floor(box[0] * 2) - pad, top = Math.max(0, Math.floor(box[1] * 2) - pad);
        const width = Math.min(W, Math.ceil(box[2] * 2) + pad - left + 1), bottom = Math.min(H, Math.ceil(box[3] * 2) + pad + 1);
        const guard = width === W ? 0 : 1, w = width + 2 * guard, h = bottom - top;
        if (h <= 0 || width <= 0)
            return undefined;
        const elev = new Float32Array(w * h).fill(1), wet = new Uint8Array(elev.length), outside = new Uint8Array(elev.length);
        const base = terrainBase(), projected = S.lakePreview, previous = projected?.lake || base.lakes;
        const local = S.liveLakeCells || { depth: new Map(), level: new Map(), tiles: new Set() }, sampled = editedElevation();
        const worldX = (x: number): number => ((left + x - guard) % W + W) % W;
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
        G.TerrainImport.components(elev, w, h, false, (cells: number[]) => {
            if (!cells.some((i: number) => outside[i]))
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
        return undefined;
    }
    function waterShapeMayChange(st: any) {
        return st.lakePreviewRev !== st.doc.terrainRev || st.stroke?.kind === 'terrain' && !st.stroke.lockCoast;
    }
    async function rebuildTerrainRevision(st: any) {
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
    async function finishTerrainEdit(commit: any, manual = false) {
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
            toast('地形切换失败：' + (error instanceof Error ? error.message : String(error)));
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
        catch (error: any) {
            toast('更新地形失败：' + error.message);
        }
        finally {
            if (on && S === st)
                busy(null);
        }
    }
    const STEP_SHORT = { outline: '轮廓', terrain: '地形', water: '水系', country: '国家', province: '省份', people: '人文', roads: '道路', check: '检查', history: '历史' };
    // ---------- 外壳：右侧图层条 + 底部画笔栏 + 详情卡，全部浮在世界地图上 ----------
    function buildStudio() {
        if (ui)
            return;
        const stage = $('stage'), mk = (tag: any, id: any, cls: any, html?: any) => { const el = document.createElement(tag); if (id)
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
        ui.panel.addEventListener('toggle', (e: any) => { const g = e.target?.dataset?.gen; if (g && S)
            (S.genOpen ||= {})[g] = e.target.open; }, true);
        ui.toggle.addEventListener('click', () => { if (app.data && app.state)
            editWorld(app.state, app.names && app.names.world || $('worldName').textContent);
        else
            startDialog(); });
        $('stName').addEventListener('input', (e: any) => {
            const d = doc(), value = e.target.value.trim() || '未命名世界';
            if (d.name === value)
                return;
            S.nameBefore ??= C.snapshotState(d, ['name']);
            d.name = value;
            markDirty(true, false);
        });
        $('stName').addEventListener('change', (e: any) => {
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
            (window as any).__atlasCloseEditorPanel = () => {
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
    function show(state: any) {
        buildStudio();
        S = state;
        if (!S.busy) ui.busy.hidden = true;
        on = true;
        if (!studioDiagnosticOperation) studioDiagnosticOperation = G.PlanetDiagnostics?.begin('STUDIO_STARTED') || 0;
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
        if (S.doc.terrain.some((z: any) => z > 0) && (!S.follow || S.pending))
            scheduleLakePreview(S);
        renderAll();
        saveBadge();
    }
    let studioDiagnosticOperation = 0;
    function close() {
        if (studioDiagnosticOperation) {
            G.PlanetDiagnostics?.log('STUDIO_DONE', studioDiagnosticOperation);
            G.PlanetDiagnostics?.finish(studioDiagnosticOperation);
            studioDiagnosticOperation = 0;
        }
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
    function stepState(id: string): string {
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
            const c = S.checkResult as { level: string }[];
            return c.some((x: { level: string }) => x.level === 'error') ? 'error' : c.some((x: { level: string }) => x.level === 'warn') ? 'warn' : 'ok';
        }
        if (id === 'history')
            return S.worldKey ? 'done' : 'empty';
        return m[id] || 'empty';
    }
    const CHIP: Record<string, [string, string]> = { disabled: ['未开启', ''], empty: ['未设置', ''], auto: ['自动', 'auto'], manual: ['手绘', 'manual'], edited: ['已修改', 'edited'], stale: ['待计算', 'warn'], unchecked: ['待检查', ''], error: ['有问题', 'error'], warn: ['有提醒', 'warn'], ok: ['就绪', 'auto'], done: ['已生成', 'auto'] };
    function stepStatus(id: string): { label: string; tone: string } {
        const [label, tone] = CHIP[stepState(id)];
        return { label, tone };
    }
    function chooseStep(id: string): Promise<void> | undefined {
        if (!on || S.busy || !ui.modal.hidden) return undefined;
        if (id === 'magic') return editMagic(doc());
        if (PEOPLE.includes(id)) requestStep('people', id);
        else requestStep(id);
        return undefined;
    }
    function renderSteps() {
        const cur = stripOf();
        ui.strip.innerHTML = STRIP.filter((it: any) => !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map((it: any) => {
            if (it.sep)
                return '<i class="ed-sep"></i>';
            const st = PEOPLE.includes(it.id) ? doc().modes[it.id] : stepState(it.id), ch = CHIP[st] || CHIP['empty'];
            return `<button class="ed-step${cur === it.id ? ' on' : ''}" data-strip="${it.id}" title="${it.t}：${it.d}（${ch[0]}）"><svg viewBox="0 0 24 24"><path d="${it.icon}"/></svg><span>${it.t}</span><i class="ed-dot ${ch[1]}"></i></button>`;
        }).join('');
    }
    function setStep(id: any, fromMap?: any, labelTool = 'pick') {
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
        else if (enteringGeo || !tl.some((t: any) => t[0] === S.tool))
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
    function showDrawingMap(showCities: any) {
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
        const tl = toolsOf(S.step).filter((t: any) => t[0] !== 'pan' || matchMedia('(pointer: coarse)').matches), b = brush(), isBrush = BRUSH_TOOLS.includes(S.tool), terrainish = ['outline', 'terrain', 'water'].includes(S.step);
        if (S.ro) {
            ui.bar.innerHTML = `<div class="ed-left"><div class="ed-note">「${esc(S.ro)}」是推演结果，不能直接画。切到可以改的图：</div><div class="ed-tools">${STRIP.filter((it: any) => !it.sep && !['check', 'history'].includes(it.id) && !(S.follow && app.isBuiltinEarth() && it.id === 'terrain')).map((it: any) => `<button class="st-tool" data-strip="${it.id}" title="${it.d}"><svg viewBox="0 0 24 24"><path d="${it.icon}"/></svg><span>${it.t}</span></button>`).join('')}</div></div><div class="ed-acts">${actButtons()}</div>`;
            hint('');
            return;
        }
        const selected = ['country', 'province', 'people'].includes(S.step) ? C.entity(doc(), curLayer(), S.sel[curLayer()]) : null;
        const toolName = (k: any, t: any) => k === 'paint' ? '涂抹' : k === 'lasso' ? '圈地' : k === 'erase' ? '擦除所选' : t;
        const tools = tl.length ? `<div class="ed-tools">${tl.map(([k, t, d]: any) => `<button class="st-tool${S.tool === k ? ' on' : ''}" data-tool="${k}" ${needsSelection(k) && !selected ? 'disabled' : ''} title="${needsSelection(k) && !selected ? '请先选择或新建对象' : toolName(k, t)}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg><span>${toolName(k, t)}</span></button>`).join('')}</div>${selected && S.tool !== 'pick' ? `<span class="ed-target">${S.tool === 'erase' ? '只擦除' : '目标'}：${esc(selected.name)}</span>` : ''}`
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
        const curTool = tl.find((t: any) => t[0] === S.tool), stepInfo = STEPS.find(x => x.id === S.step), stepNo = String(STEPS.findIndex(x => x.id === S.step) + 1).padStart(2, '0');
        const palHead = `<button class="ed-pal-head" data-pal="1" aria-expanded="${!S.palClosed}" title="${S.palClosed ? '展开画笔窗' : '收起画笔窗'}"><span class="ed-pal-no">${stepNo}</span>${curTool ? `<svg viewBox="0 0 24 24"><path d="${curTool[2]}"/></svg>` : ''}<b>${curTool ? esc(toolName(curTool[0], curTool[1])) : esc(stepInfo ? stepInfo.t : '')}</b>${isBrush ? `<em>${fineLine ? '细笔 ' : ''}${b.size}</em>` : ''}<i aria-hidden="true"></i></button>`;
        ui.bar.innerHTML = `<div class="ed-left ed-palette${S.palClosed ? ' closed' : ''}">${palHead}<div class="ed-pal-body"><header class="ed-pal-cap"><span>${esc(stepInfo ? stepInfo.t : '')}</span><small>${tl.length ? tl.length + ' 支笔' : '拖动平移'}</small></header>${roadActions}${S.step === 'water' ? riverActionsHtml() : ''}${tools}${fillMode}${coastLock}${sliders}${newRoadGrade}</div></div><div class="ed-acts"><button class="st-icon" data-act="undo" title="撤销（Ctrl+Z）">↶</button><button class="st-icon" data-act="redo" title="重做（Ctrl+Y）">↷</button>${prev}
      ${actButtons()}</div>`;
        if (S.step === 'roads') {
            syncRoadActions();
            return;
        }
        const labelHelp = S.tool === 'erase' ? selected ? `只将「${selected.name}」擦为空白；其他区域保留` : '先选择要擦除的对象' : ['paint', 'lasso', 'fill'].includes(S.tool) ? (S.fillOnly ? '只填空白：已有归属保持不变' : '覆盖改界：将经过的区域划入所选对象') + (S.tool === 'fill' ? '；点选一片连通区域' : '') + (S.step === 'province' ? '；仅限所属国家境内' : '') : '';
        hint(labelHelp || (S.tool === 'eraseT' ? eraserHelp() : BRUSH_HELP[S.tool] || ({ lassoLand: '按住拖出一个圈，圈内全部变成陆地', lassoSea: '按住拖出一个圈，圈内全部变成海洋', annexProvince: '点另一国的省份，将全省划入当前国家', annex: '先选吞并方，再点地图上要吞并的国家', placeSeat: '点本省城市设为治所，点省内空地可建城并设为治所', placeCity: '点陆地连续放置城市，按位置自动归属省份', citySelect: '点城市编辑，拖动可迁城。跨省迁移后按新位置更新归属和治所', pick: S.step === 'province' ? '点省份选区，点城市标记编辑城市' : '点地图选择对象；选择不会改变边界', origin: '点地图，设为所选文化 / 语言 / 宗教的发源地', pan: '可直接拖动地图', riverDraw: '点源头和下游位置画出自然河曲；可加必经节点，也可按住拖动徒手画', riverEdit: '点选一段天然河或手绘河，编辑节点或逐段设宽度', riverCut: '按住拖过河道，河水在这里渗入地下，下游断流', riverErase: '点手绘河道或截断处的笔迹删除它' } as any)[S.tool] || ''));
        if (S.step === 'water')
            riverHint();
    }
    function magicChanged(d=doc()) {
        return S.follow && G.MagicSettings.encodeKey(d.baseState?.magic)!==G.MagicSettings.encodeKey(app.state?.magic);
    }
    function publicationTerrain(d: any) {
        return C.heightmap(d,S.full,!!(d.generatedLakes || S.baseDoc?.currentLakes),true);
    }
    async function setMagic(d: any, magic: any) {
        const admin = G.AdminSys, linked = magic?.enabled ? [] :
            d.countries.filter((c: any)=>admin.MAGIC_KEYS.includes(c.regimeOverride) || admin.MAGIC_KEYS.includes(c.currentRegime));
        const manual = linked.filter((c: any)=>admin.MAGIC_KEYS.includes(c.regimeOverride));
        if (manual.length && !await confirmBox('关闭魔法并调整政体？',
            '以下 '+manual.length+' 个国家选择了魔法政体：'+manual.slice(0,6).map((c: any)=>esc(c.name)).join('、')+(manual.length>6?'等':'')+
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
    async function editMagic(d: any) {
        if (!on || S.busy || !ui.modal.hidden || S.follow && app.isBuiltinEarth()) return;
        const editor=S, state=baseState(d), hm=publicationTerrain(d);
        const existing=S.follow && !magicChanged(d) ? S.full.magicSites || [] : [];
        const run=async (st: any)=>(await app.call('creationMagicPreview',{cfg:G.Config.toCfg(st),heightmap:hm})).data;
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
    function eraserHelp() { return '把经过处的陆地擦回海洋。可撤销、重做。'; }
    function hint(t: any) { if (!ui)
        return; ui.hint.textContent = t ? t + (matchMedia('(pointer: coarse)').matches ? '　·　双指拖动平移、捏合缩放' : '　·　右键或空格拖动平移，滚轮缩放') : ''; ui.hint.hidden = !t || !on; }
    // ---------- 视图：跟随世界地图的镜头；没有可跟随的世界时用自己的镜头 ----------
    const follow = () => S.follow && app.map && app.map.d && app.map.W === doc().W * 2;
    let dpr = 1;
    function vp() { if (follow()) {
        const v = app.map.view;
        return { s: v.s * 2, x0: v.x, y0: v.y };
    } const v = S.view, s = v.scale; return { s, x0: -v.ox * s, y0: -v.oy * s }; }
    const toCell = (px: any, py: any) => { const p = vp(); return [(px - p.x0) / p.s, (py - p.y0) / p.s]; };
    const wrapX = (x: any) => { const W = doc().W; return ((x % W) + W) % W; };
    function resize() { const r = $('stage').getBoundingClientRect(); dpr = G.AtlasViewport.pixelRatio(); const w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(10, Math.round(r.height * dpr)); if (ui.cv.width !== w)
        ui.cv.width = w; if (ui.cv.height !== h)
        ui.cv.height = h; S && (S.vw = r.width, S.vh = r.height); draw(); }
    function fitView() { const d = doc(), w = S.vw || 800, h = S.vh || 600, s = Math.min(w / d.W, h / d.H) * 0.96; S.view = { scale: s, ox: -(w / s - d.W) / 2, oy: -(h / s - d.H) / 2 }; }
    const minScale = () => Math.min((S.vw || 800) / doc().W, (S.vh || 600) / doc().H) * 0.6;
    function clampView() { const v = S.view, d = doc(), vh = (S.vh || 600) / v.scale; if (vh >= d.H)
        v.oy = -(vh - d.H) / 2;
    else
        v.oy = clampStudio(v.oy, -vh * 0.3, d.H - vh * 0.7); if (v.ox > d.W * 2)
        v.ox -= d.W; if (v.ox < -d.W * 2)
        v.ox += d.W; }
    let frameT = 0;
    const mapFrame = () => { clearTimeout(frameT); frameT = setTimeout(() => app.map.scheduleFrame && app.map.scheduleFrame(), 140); };
    function pan(dx: any, dy: any) { if (follow()) {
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
    function zoomAt(f: any, px: any, py: any) { if (follow()) {
        app.map.setScaleAt(app.map.view.s * f, px, py);
        mapFrame();
    }
    else {
        const v = S.view, s = clampStudio(v.scale * f, minScale(), 60), wx = px / v.scale + v.ox, wy = py / v.scale + v.oy;
        S.view = { scale: s, ox: wx - px / s, oy: wy - py / s };
        clampView();
    } draw(); }
    function centerOn(x: any, y: any) { if (follow()) {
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
    let labels: any, labCtx: any, natCv: any, natCtx: any, ctx: any;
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
        cv.addEventListener('touchstart', (e: any) => {
            if ((S?.step === 'roads' && S.tool !== 'pan' || S?.step === 'water' && ['riverDraw', 'riverEdit', 'riverCut'].includes(S.tool)) && e.cancelable)
                e.preventDefault();
        }, { passive: false });
        cv.addEventListener('lostpointercapture', (e: any) => { if (S?.roadGesture?.pointerId === e.pointerId)
            onUp(e); });
        // 省份点选由 pointerup 完成。阻止浏览器再把兼容鼠标点击投给刚打开的属性面板。
        cv.addEventListener('touchend', (e: any) => { if (S?.step === 'province')
            e.preventDefault(); }, { passive: false });
        cv.addEventListener('pointerleave', () => { if (S) {
            S.hover = null;
            S.roadHover = null;
            draw(true);
        } });
        cv.addEventListener('wheel', onWheel, { passive: false });
        cv.addEventListener('contextmenu', (e: any) => e.preventDefault());
    }
    function terrainBase() { return C.generatedBase(doc()) || S.full || C.oceanBase(doc()); }
    // Live edits share the same smooth B-spline sampling in both standalone and map-following views.
    function liveLabelSampler(h: any, layer: any, stroke: any) {
        const W = h.W, H = h.H, L = h.layers[layer], ids = new Int32Array(16), weights = new Float64Array(16), wx = new Float64Array(4), wy = new Float64Array(4);
        const spline = (t: any, a: any) => { const u = 1 - t; a[0] = u * u * u / 6; a[1] = (3 * t * t * t - 6 * t * t + 4) / 6; a[2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; a[3] = t * t * t / 6; };
        return (x: any, y: any) => { const fx = x * 2 - .5, fy = y * 2 - .5, ix = Math.floor(fx), iy = Math.floor(fy); spline(fx - ix, wx); spline(fy - iy, wy); let changed = false; for (let dy = 0; dy < 4; dy++)
            for (let dx = 0; dx < 4; dx++) {
                const xx = ((ix + dx - 1) % W + W) % W, yy = clampStudio(iy + dy - 1, 0, H - 1), f = yy * W + xx, n = dy * 4 + dx;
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
        const img = natCtx.createImageData(W, H), px = img.data, mode = S.ov.nature, lerp = (a: any, b: any, t: any) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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
                const t = clampStudio(Math.log(1 + n.pann[i] / 100) / Math.log(41), 0, 1);
                c = t < 0.5 ? lerp([233, 216, 166], [159, 211, 168], t * 2) : lerp([159, 211, 168], [47, 127, 184], (t - 0.5) * 2);
            }
            else if (mode === 'tann') {
                const t = clampStudio((n.tann[i] + 20) / 50, 0, 1);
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
    let raf = 0, fullDrawPending = false, scene: any = null, sceneOwner: any = null, sceneKey = '';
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
            ctx.fillStyle = '#17181b';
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
        const drawCopies = (draw: any) => {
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
                drawCopies((_sc: any) => { const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(lakesFirst, 0, 0, W, H); ctx.imageSmoothingEnabled = sm; });
            if (S.step === 'water') drawRiverOverlay(p, true);
            drawRiverLayer(layer, p, s, k0, k1, W, !!(panning || pinch));
        } else if (S.step === 'water') {
            drawRiverOverlay(p, true);
        }
        drawCopies(drawVectors);
        if (layer && (S.step === 'water' || S.ov.rivers && layer.draw.length))
            drawCopies((sc: any) => drawRiverEdits(sc, layer));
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
    let scr: any = null, scrCtx: any = null;
    function unionBounds(a: any, b: any) {
        return a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice();
    }
    // Keep an exact camera frame as the source while navigating. Only newly
    // exposed strips need terrain sampling; once motion stops every pixel is
    // rendered at its final location and screen density.
    function reprojectTerrain(p: any, cv: any) {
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
        const left = clampStudio(Math.ceil(x), 0, w), right = clampStudio(Math.floor(x + w * scale), 0, w);
        const top = clampStudio(Math.ceil(y), 0, h), bottom = clampStudio(Math.floor(y + h * scale), 0, h);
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
    function screenBox(box: any, p: any, rq: any, w: any, h: any, W: any) {
        const Y0 = Math.max(0, Math.floor((box[1] * p.s + p.y0) * rq) - 3), Y1 = Math.min(h, Math.ceil((box[3] * p.s + p.y0) * rq) + 3);
        const period = W * p.s * rq, left = (box[0] * p.s + p.x0) * rq, right = (box[2] * p.s + p.x0) * rq;
        const k0 = Math.ceil((-3 - right) / period), k1 = Math.floor((w + 3 - left) / period);
        if (k0 > k1 || Y1 <= Y0)
            return null;
        return [Math.max(0, Math.floor(left + k0 * period) - 3), Y0, Math.min(w, Math.ceil(right + k1 * period) + 3), Y1];
    }
