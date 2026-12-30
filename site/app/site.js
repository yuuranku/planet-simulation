(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const shell = $('shell');
    const engine = $('engine');
    const channel = 'daylight-atlas';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { android, compactPortrait, compactLandscape: phoneMQ, navigationTiming, oncePerFrame } = window.AtlasViewport;
    const motion = navigationTiming(reduced);
    /* 手机横屏（高 ≤ 540）与窄屏一样：抽屉盖在地图上，选完就收起 */
    const narrow = () => innerWidth <= 820 || phoneMQ.matches;
    /* ---------- 工作区目录 ---------- */
    const MODES = {
        overview: { name: '世界总览', code: 'O', en: 'OVERVIEW' },
        map: { name: '地图', code: 'M', en: 'SURVEY', tabs: [['topics', '专题'], ['tools', '工具'], ['search', '搜索'], ['archive', '档案']] },
        history: { name: '历史', code: 'H', en: 'CHRONO', tabs: [['history', '时代'], ['search', '搜索'], ['archive', '档案']] },
        edit: { name: '编辑', code: 'E', en: 'BUILD', tabs: [['steps', '步骤']] },
    };
    const topicGroups = [
        ['A', '地理', [['terrain', '地形与水系'], ['compo', '综合地图'], ['koppen', '柯本气候分类'], ['biome', '生物群系'], ['soil', '土壤分析'], ['basin', '水文流域'], ['agri', '农业潜力'], ['habit', '宜居度'], ['veg', '植被覆盖'], ['resources', '资源分布'], ['magic', '魔法之风']]],
        ['B', '人文', [['pop', '人口分布'], ['species', '物种分布'], ['culture', '文明影响范围'], ['language', '语言影响范围'], ['religion', '宗教影响范围'], ['country', '国家疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['province', '省份疆域'], ['dejure', '法理疆域'], ['poi', '兴趣点地图'], ['trade', '贸易地图']]],
        ['C', '季风与洋流', [['sprecip', '季节降水'], ['stemp', '季节气温'], ['smonsoon', '季风风场'], ['scurrent', '洋流与沿岸气温'], ['ocean', '海洋生态与航境']]],
        ['D', '板块与地质', [['plates', '板块构造'], ['geology', '岩性'], ['hazard', '自然灾害风险']]],
    ];
    /* 编辑步骤在右侧细条里只露两个字，悬停再展开全名 */
    const stepShort = { outline: '海陆', terrain: '地势', water: '水系', magic: '魔法', country: '国家', province: '省市', roads: '道路', culture: '文明', language: '语言', religion: '宗教', check: '检查', history: '历史' };
    const editGroups = [
        ['1', '自然环境', [['outline', '海陆轮廓'], ['terrain', '地势起伏'], ['water', '地质、湖泊与水系'], ['magic', '魔法地貌']]],
        ['2', '文明、语言与宗教', [['culture', '文明'], ['language', '语言'], ['religion', '宗教']]],
        ['3', '行政与聚落', [['country', '国家'], ['province', '省份与城市'], ['roads', '陆路与水路']]],
        ['4', '世界推演', [['check', '检查世界'], ['history', '生成历史']]],
    ];
    const mapTools = [['globe', '球体', 'g-globe'], ['route', '路线', 'g-arrowplane'], ['measure', '测距', 'g-tally'], ['marker', '标记', 'g-cross'], ['inscribe', '嵌字', 'g-inscribe'], ['style', '风格', 'g-circles'], ['hover', '悬浮信息', 'g-eyeg'], ['info', '星球档案', 'g-alert'], ['layers', '辅助图层', 'g-layers']];
    const worldActs = [['export', '保存到文件', 'g-boxarrow'], ['saveAs', '另存为', 'g-enter'], ['exportPack', '完整数据包', 'g-boxarrow'], ['png', '导出地图', 'g-steps'], ['reseed', '换一颗星球', 'g-cycle10']];
    const historyTools = [['tlPowerBtn', '国力', 'g-steps'], ['tlWar', '战事', 'g-burst'], ['tlRiverBtn', '世系', 'g-waves'], ['tlPeople', '人物', 'g-head'], ['tlRows', '脉络', 'g-tally'], ['tlPrefix', '去前缀', 'g-diamond']];
    const codeOf = (groups, key) => { for (const [g, , list] of groups) {
        const i = list.findIndex(([k]) => k === key);
        if (i >= 0)
            return g + (i + 1);
    } return ''; };
    const topics = Object.fromEntries(topicGroups.flatMap(([, , list]) => list));
    const steps = Object.fromEntries(editGroups.flatMap(([, , list]) => list));
    const seasons = ['春分', '夏至', '秋分', '冬至'];
    const seasonal = () => topic === 'magic' ? !!controls?.magic : topicGroups[2][2].some(([key]) => key === topic);
    /* ---------- 状态 ---------- */
    let mode = 'overview';
    let topic = 'terrain';
    let step = 'terrain';
    let season = 0;
    let basinMode = 'basins';
    let nativeMode = 'map';
    let world = null;
    let records = [];
    let homeInfo = null;
    let controls = null, lastRolls = '';
    let job = null;
    let progress = { active: false };
    let failure = null;
    let draft = null;
    let sheet = false;
    let drawerOpen = !narrow();
    let theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    let uiHidden = false;
    let evidenceOpen = false; // 标签面板（侦探墙）在地图里是否展开
    let evidenceHidden = false, evidenceCount = 0; // 地图上的标签是否被隐藏、一共有几件
    const tabs = { map: 'topics', history: 'history', edit: 'steps' };
    let searchQuery = '';
    let pendingNav = null;
    let gateBusy = false;
    let searchRows = null;
    let ready = false;
    let bootFailed = false;
    let shownKey = null;
    const dropped = new Set();
    let bootPromise, bootResolve, bootReject, bootTimer;
    let sequence = 0;
    let navigation = 0;
    let navigating = false;
    let toastTimer;
    const requests = new Map();
    const el = (tag, props = {}, ...kids) => {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(props)) {
            if (v == null || v === false)
                continue;
            if (k === 'class')
                node.className = v;
            else if (k === 'text')
                node.textContent = v;
            else if (k === 'data')
                Object.assign(node.dataset, v);
            else
                node.setAttribute(k, v === true ? '' : v);
        }
        node.append(...kids.filter(k => k != null));
        return node;
    };
    const glyph = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'g'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };
    const icon = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'icon'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    const fmt = n => Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
    function toast(message) {
        clearTimeout(toastTimer);
        $('toast').textContent = message;
        $('toast').classList.add('visible');
        toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3600);
    }
    /* ---------- 引擎通讯 ---------- */
    let engineAttempt = 0;
    function ensureEngine() {
        if (ready)
            return Promise.resolve();
        if (bootPromise)
            return bootPromise;
        if (bootFailed) {
            clearTimeout(toastTimer);
            $('toast').classList.remove('visible');
            $('toast').textContent = '';
        }
        bootFailed = false;
        bootPromise = new Promise((resolve, reject) => {
            bootResolve = resolve;
            bootReject = reject;
            const attempt = ++engineAttempt;
            const fail = message => { if (attempt === engineAttempt) failBoot(message); };
            bootTimer = setTimeout(() => fail('地图引擎未响应，请重试。'), window.__modMount ? 80000 : 30000);
            const worldHash = location.hash.startsWith('#w=') ? location.hash : '';
            const cacheBust = attempt > 1 ? '&_r=' + attempt : '';
            if (window.__modMount)
                window.__modNavigate(window.__modMount, 'engine', engine, worldHash).catch(e => fail(e.message));
            else engine.src = 'engine/index.html?v=180010' + cacheBust + worldHash;
        });
        bootPromise.catch(() => { });
        return bootPromise;
    }
    engine.addEventListener('load', () => {
        if (!bootPromise || ready || window.__modMount) return;
        const doc = engine.contentDocument;
        if (doc?.URL !== 'about:blank' && !doc?.getElementById('homeCreate'))
            failBoot('地图引擎页面加载失败，请重试。');
    });
    $('openNativeMods').onclick = async () => {
        if (job || progress.active) return toast('请等本次推演完成。');
        try {
            await ensureEngine();
            if (!job && !progress.active && !sheet) await engine.contentWindow.NativeMods.open();
        } catch(e) { toast('模组中心暂不可用 · '+e.message); }
    };
    function failPendingRequests(message) {
        for (const [id, req] of requests) {
            requests.delete(id);
            req.reject(new Error(message));
        }
    }
    function failBoot(message) {
        if (ready || !bootPromise)
            return;
        clearTimeout(bootTimer);
        bootFailed = true;
        bootReject(new Error(message));
        bootPromise = null;
        failPendingRequests(message);
        // 停止残缺页面继续运行，不让迟到的 ready 盖过错误或触发自动读档。
        engine.src = 'about:blank';
        render();
        if (mode === 'overview')
            toast(message);
    }
    function post(fields) { engine.contentWindow.postMessage({ channel, type: 'command', ...fields }, location.origin); }
    async function command(fields) {
        await ensureEngine();
        const requestId = ++sequence;
        if (fields.action === 'import' && job) job.importCommand = requestId;
        return new Promise((resolve, reject) => {
            requests.set(requestId, { resolve, reject });
            try { post({ ...fields, requestId }); }
            catch (error) { requests.delete(requestId); reject(error); }
        });
    }
    const issue = fields => command(fields).catch(error => toast(error.message));
    /* ---------- 阶段 ---------- */
    const isWizard = () => job?.action === 'create' && !job.started;
    function phase() {
        if (failure && mode !== 'overview')
            return 'error';
        if (isWizard() && ready)
            return 'wizard';
        if (mode === 'overview')
            return sheet ? 'sheet' : 'cover';
        if (job || progress.active)
            return 'busy';
        return world || draft ? 'live' : 'cover';
    }
    /* ---------- 抽屉开合：抽屉盖在静止的地图上滑动，地图只在一端改一次尺寸，且右缘锚定、画面不动 ---------- */
    let mapTimer = 0;
    function syncMapWidth(full, state) {
        const cur = shell.dataset.mapfull === '1';
        clearTimeout(mapTimer);
        mapTimer = 0;
        if (full === cur)
            return;
        const live = state === 'live' && (mode === 'map' || mode === 'history');
        if (!live || reduced) {
            shell.dataset.mapfull = full ? '1' : '0';
            return;
        }
        const apply = () => { post({ action: 'anchor' }); requestAnimationFrame(() => { shell.dataset.mapfull = full ? '1' : '0'; }); };
        if (full)
            apply(); // 收起：地图先铺到抽屉底下，抽屉再退去
        else
            mapTimer = setTimeout(() => { mapTimer = 0; if (drawerOpen)
                apply(); }, 560); // 展开：抽屉先盖过来，再让出位置
    }
    /* ---------- 渲染 ---------- */
    function renderStatus() {
        const info = MODES[mode], deep = (mode === 'map' || mode === 'history') && controls?.deep;
        if (deep) {
            $('topicStatus').textContent = deep.label + (mode === 'history' ? '历史' : deep.title);
            $('sbCode').textContent = info.code + '·' + (deep.label === '地下' ? 'C' : 'S');
            $('worldStats').textContent = deep.summary;
            return;
        }
        const historyLayer = mode === 'history' && controls?.history?.layers?.find(l => l.on);
        const label = mode === 'edit' ? steps[step] : mode === 'history' ? historyLayer?.label || '历史时间轴' : topic === 'basin' && basinMode === 'regime' ? '水文节律与地下水' : topics[topic];
        $('topicStatus').textContent = mode === 'map' && controls?.distribution?.topic === topic ? label + ' · ' + controls.distribution.caption : mode === 'map' && seasonal() ? label + ' · ' + (topic === 'scurrent' ? '全年' : seasons[season]) : label || '';
        $('sbCode').textContent = info.code + '·' + (mode === 'map' ? codeOf(topicGroups, topic) : mode === 'edit' ? codeOf(editGroups, step) : historyLayer?.number || 'T');
        $('worldStats').textContent = draft ? draft.name : world?.summary || '';
    }
    function syncWorldTheme(theme) {
        for (const [element, property, color] of [
            [document.documentElement, '--accent', theme?.accent],
            [$('currentName'), 'color', theme?.titleColor],
            [$('drawerWorld'), 'color', theme?.titleColor],
            [$('worldStats'), 'color', theme?.statsColor]
        ]) {
            if (typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color))
                element.style.setProperty(property, color, 'important');
            else element.style.removeProperty(property);
        }
    }
    function render() {
        syncWorldTheme(draft ? null : (world || latestRecord())?.theme);
        const state = phase();
        shell.dataset.mode = mode;
        shell.dataset.engine = state;
        shell.dataset.drawer = drawerOpen ? 'open' : 'closed';
        // 抽屉和总览退场时仍会短暂覆盖画布，立即让出点击和键盘焦点。
        $('drawer').inert = !drawerOpen || state !== 'live' || mode === 'edit';
        $('home').inert = mode !== 'overview' || state !== 'cover';
        // 安卓横屏的抽屉覆盖在地图上，开合时保持画布尺寸与视角。
        syncMapWidth(!drawerOpen || (android && phoneMQ.matches), state);
        if (mode === 'overview' || state !== 'live')
            uiHidden = false;
        shell.dataset.ui = uiHidden ? 'hidden' : 'shown';
        for (const rail of $('rails').querySelectorAll('[data-mode]')) {
            rail.setAttribute('aria-pressed', String(rail.dataset.mode === mode));
        }
        const info = MODES[mode];
        renderStatus();
        $('drawerCode').textContent = info.code;
        $('drawerTitle').textContent = info.name;
        $('drawerEn').textContent = info.en;
        $('drawerWorld').textContent = draft?.name || world?.name || '—';
        $('drawerStats').textContent = draft || world ? 'SEED ' + (draft || world).seed : '';
        $('pullLabel').textContent = info.tabs ? (info.tabs.find(([k]) => k === tabs[mode]) || info.tabs[0])[1] : '';
        for (const b of $('spine').querySelectorAll('[data-tab]'))
            b.setAttribute('aria-pressed', String(drawerOpen && tabs[mode] === b.dataset.tab));
        renderHome();
        renderStrip();
        renderBoot(state);
        $('failure').hidden = state !== 'error';
        if (failure) {
            $('failure').querySelector('p').textContent = failure.message;
            $('returnEditor').hidden = !editorRecoveryButton();
            const legacyOpen = Boolean(failure.fields?.action === 'open' &&
                (records.find(r => r.key === failure.fields.key)?.legacy || /旧版或未知规则/.test(failure.message || '')));
            $('retry').textContent = legacyOpen ? '按当前规则重新推演' : '重新推演';
        }
    }
    /* ---------- 首页：观测窗 ---------- */
    let globe = null;
    const factAngles = [-40, -13, 14, 41];
    function placeFacts(geo) {
        const stage = $('obStage');
        stage.classList.toggle('compact', geo.compact);
        stage.classList.toggle('tight', !!geo.tight);
        stage.classList.toggle('phone', !!geo.phone);
        const facts = [...$('obFacts').children];
        const svg = $('obLeaders');
        if (geo.phone || android && compactPortrait.matches) {
            svg.replaceChildren();
            fitName();
            return;
        }
        if (geo.compact || geo.tight) {
            const top = Math.round(geo.cy + geo.R + 66);
            stage.style.setProperty('--facts-top', top + 'px');
            if (geo.compact) {
                const want = top + 86 + ($('obStage').querySelector('.ob-base').offsetHeight || 140) + 28;
                if (Math.abs(stage.offsetHeight - want) > 2)
                    stage.style.setProperty('--stage-h', want + 'px');
            }
            svg.replaceChildren();
            return;
        }
        const col = Math.min(geo.W - 150, geo.cx + geo.R + 44);
        const ns = 'http://www.w3.org/2000/svg';
        const parts = [];
        facts.forEach((f, i) => {
            const a = factAngles[i] * Math.PI / 180;
            const ex = geo.cx + Math.cos(a) * geo.R, ey = geo.cy + Math.sin(a) * geo.R;
            f.style.setProperty('--x', col + 'px');
            f.style.setProperty('--y', ey + 'px');
            const line = document.createElementNS(ns, 'line');
            line.setAttribute('x1', String(ex + 4));
            line.setAttribute('y1', String(ey));
            line.setAttribute('x2', String(col));
            line.setAttribute('y2', String(ey));
            const dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('cx', String(ex));
            dot.setAttribute('cy', String(ey));
            dot.setAttribute('r', '2.5');
            const ring = document.createElementNS(ns, 'circle');
            ring.setAttribute('class', 'ring');
            ring.setAttribute('cx', String(ex));
            ring.setAttribute('cy', String(ey));
            ring.setAttribute('r', '6');
            parts.push(line, ring, dot);
        });
        svg.replaceChildren(...parts);
        fitName();
    }
    function fitName() {
        const stage = $('obStage'), name = $('currentName').textContent || '';
        const h = stage.clientHeight || 600;
        const len = Math.max(1, [...name].length);
        /* 手机横屏：名字横排在左栏，按左栏宽度定字号 */
        if (android && compactPortrait.matches)
            return;
        const size = phoneMQ.matches ? Math.max(22, Math.min(stage.clientWidth * .44 / len, h * .14, 40)) : Math.max(40, Math.min(h * .6 / len, h * .17, 150));
        const next = Math.round(size) + 'px';
        if (stage.style.getPropertyValue('--name-size') !== next) {
            stage.style.setProperty('--name-size', next);
            if (globe)
                requestAnimationFrame(() => globe.layout());
        }
    }
    function ensureGlobe() {
        if (globe || !window.AtlasPlanet)
            return globe;
        globe = new AtlasPlanet.Globe($('planet'), { reduced, onDemand: android || reduced, onLayout: placeFacts });
        return globe;
    }
    const popText = v => v >= 1e8 ? [(v / 1e8).toFixed(2), '亿'] : v >= 1e4 ? [String(Math.round(v / 1e4)), '万'] : [fmt(v), ''];
    /* 重新播放一次 CSS 入场动画 */
    function replay(node, cls) { if (reduced)
        return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
    function setName(name) {
        const node = $('currentName');
        if (node.textContent === name)
            return;
        node.textContent = name;
        fitName();
        if (name.trim())
            replay(node, 'swap');
    }
    /* 数字从 0 走到读数；单位跟着淡入 */
    function setStat(dd, text, unit, animate) {
        const sig = text + '|' + unit;
        if (dd.dataset.sig === sig)
            return;
        dd.dataset.sig = sig;
        cancelAnimationFrame(dd._raf);
        const target = Number(String(text).replace(/,/g, ''));
        const paint = v => dd.replaceChildren(v, unit ? el('span', { class: 'u', text: unit }) : '');
        if (!animate || reduced || android || !Number.isFinite(target)) {
            paint(text);
            return;
        }
        const dec = (String(text).split('.')[1] || '').length;
        const t0 = performance.now(), dur = 900 + Math.min(500, String(text).length * 60);
        const step = now => {
            const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);
            paint(p < 1 ? (target * e).toLocaleString('zh-CN', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : text);
            if (p < 1)
                dd._raf = requestAnimationFrame(step);
        };
        dd._raf = requestAnimationFrame(step);
    }
    /* 推演线程悄无声息（没崩、也没再报进度）时，别让首页一直停在灰色：给出错误与重试 */
    let watchdog = 0, lastSignal = 0;
    function checkStall() {
        if (!progress.active) {
            clearInterval(watchdog);
            watchdog = 0;
            return;
        }
        if (document.hidden || performance.now() - lastSignal < 240000)
            return;
        clearInterval(watchdog);
        watchdog = 0;
        progress = { active: false };
        const note = '本机推演线程长时间没有响应，这一次推演没有完成。';
        if (ready) {
            try { post({ action: 'abort-generation', silent: true, message: note }); }
            catch (_) { }
        }
        if (job) {
            jobFailure(job, note, 'generation');
            if (failure) failure.stalled = true;
        }
        else {
            setWorkspace('map');
            failure = { message: note, context: 'generation', stalled: true, fields: { action: 'open', key: world?.key }, destination: 'map' };
        }
        render();
    }
    function renderHome() {
        const latest = world ? null : latestRecord();
        /* 引擎回话之前不知道本机有没有世界：先不猜，等它答了再一次性过渡到结果 */
        const pending = !world && !ready && !bootFailed && !records.length;
        const empty = !pending && !world && !latest;
        /* 等待时用四个全角空格占住名字那一栏，星球不会先占位再让开 */
        const name = pending ? '\u3000\u3000\u3000\u3000' : world?.name || latest?.name || '尚无星球';
        const key = pending ? null : world?.key || latest?.key || '';
        const swap = key !== shownKey;
        shownKey = key;
        setName(name);
        $('obStage').classList.toggle('pending', pending);
        $('obStage').classList.toggle('empty', empty);
        if (swap && !pending)
            replay($('obStage'), 'arrive');
        $('currentSeed').textContent = world?.seed ?? latest?.seed ?? '—';
        $('currentSeed').parentElement.hidden = empty;
        $('enterLabel').textContent = empty ? '推演第一颗星球' : '进入地图';
        $('currentName').title = empty ? '推演第一颗星球' : '打开地图';
        $('enterLabel').closest('button').dataset.go = $('currentName').dataset.go = empty ? 'create' : 'map';
        const st = $('currentState');
        st.textContent = world ? '已推演' : job || progress.active ? '推演中' : !ready ? '正在连接本机引擎' : latest?.builtin ? (latest.updated ? '个人地球已保存在本机' : '首次打开将推演并保存个人地球') : latest ? '上次打开的世界 · 进入地图后在本机推演' : (android && compactPortrait.matches ? '本机还没有世界' : '本机还没有世界，从右侧选一种起点');
        st.classList.toggle('live', !!world);
        const es = $('engineState'), esText = ready ? '本机引擎就绪' : bootFailed ? '引擎未连接' : '正在连接本机引擎';
        if (es.textContent !== esText) {
            es.textContent = esText;
            if (ready)
                replay(es, 'flip');
        }
        es.classList.toggle('on', ready);
        es.classList.toggle('wait', !ready && !bootFailed);
        const fromSummary = latest ? summaryStats(latest.summary) : null;
        for (const dd of document.querySelectorAll('[data-stat]')) {
            const k = dd.dataset.stat;
            if (!world && fromSummary?.[k]) {
                const [n, u] = fromSummary[k];
                setStat(dd, n, u, swap);
                continue;
            }
            const v = world?.[k];
            if (!world || !Number.isFinite(v)) {
                setStat(dd, '—', '', false);
                continue;
            }
            if (k === 'population') {
                const [n, u] = popText(v);
                setStat(dd, n, u, swap);
            }
            else
                setStat(dd, fmt(v), '', swap);
        }
        const rec = world ? records.find(r => r.key === world.key) : latest;
        const src = world?.preview || rec?.thumb || '';
        const g = ensureGlobe();
        if (g) {
            g.setPending(pending);
            g.setSource(src, world?.realms);
            if (mode === 'overview' && !sheet && !document.hidden)
                g.start();
            else
                g.stop();
        }
        $('worldGrid').textContent = world ? '地图 ' + world.width + ' × ' + world.height : '';
        const busy = !!job || progress.active;
        $('exportCurrent').disabled = !world || busy;
        for (const b of $('obStage').querySelectorAll('.ob-actions button, #currentName'))
            b.inert = pending;
        for (const b of document.querySelectorAll('[data-create]'))
            b.disabled = busy;
        $('importWorld').disabled = busy;
        const drafts = !!homeInfo?.drafts;
        $('homeDrafts').disabled = !drafts || busy;
        $('draftNote').textContent = drafts ? '回到编辑器里的草稿' : '暂无草稿';
        for (const s of document.querySelectorAll('[data-count]')) {
            const n = (homeInfo?.counts?.[s.dataset.count] || '').match(/\d+/);
            const text = n ? n[0] : '—';
            if (s.textContent !== text) {
                s.textContent = text;
                if (n)
                    replay(s, 'arrive');
            }
        }
        renderCatalog();
        const n = records.length;
        $('savedCount').textContent = String(n);
        $('worldTally').textContent = '本机 ' + n + ' 颗星球';
    }
    function worldActions(r, busy = false) {
        const acts = el('span', { class: 'acts' });
        acts.append(actBtn('settings', r.key, 'i-gear', r.builtin ? '编辑地球生成设置' : '查看生成设置', undefined, busy), actBtn('export', r.key, 'i-export', r.builtin ? '导出地球存档' : '保存到文件', undefined, busy));
        if (r.code) acts.append(actBtn('profile', r.key, 'i-layers', '备份此世界的模组组合', undefined, busy));
        if (r.recovery) acts.append(actBtn('recover', r.key, 'i-route', '重试恢复城市布局', undefined, busy));
        if (!r.builtin && !r.recovery) acts.append(actBtn('delete', r.key, 'i-trash', '删除世界', 'danger', busy));
        return acts;
    }
    function renderCatalog() {
        const box = $('savedWorlds');
        const busy = !!job || progress.active;
        if (!ready && !records.length && !bootFailed) {
            if (box.dataset.sig !== 'wait') {
                box.dataset.sig = 'wait';
                box.replaceChildren(el('p', { class: 'saved-empty wait', text: '正在连接本机世界存档' }));
            }
            return;
        }
        const rows = records;
        const sig = JSON.stringify([rows.map(r => [r.key, r.name, r.updated, r.recovery, r.code, r.builtin, r.legacy, r.mods, r.seed, (r.thumb || '').length]), world?.key, busy]);
        if (sig === box.dataset.sig)
            return;
        const arriving = box.dataset.sig === 'wait' || !box.dataset.sig;
        box.dataset.sig = sig;
        if (arriving)
            replay(box, 'arrive');
        if (!rows.length) {
            box.replaceChildren(el('p', { class: 'saved-empty', text: '还没有保存的世界。推演完成的星球会自动出现在这里。' }));
            return;
        }
        box.replaceChildren(...rows.map((r, i) => {
            const date = r.updated ? new Date(r.updated).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
            const sph = el('span', { class: 'sph', 'aria-hidden': 'true' });
            const cv = el('canvas');
            sph.append(cv);
            const acts = worldActions(r, busy);
            const current = world ? world.key : latestRecord()?.key;
            const card = el('div', { class: 'orb', style: '--i:' + i, role: 'listitem', 'aria-current': String(r.key === current), title: [r.name, r.legacy ? '旧规则' : '', r.mods?.join(' / '), r.recovery ? '布局待恢复' : '', r.seed != null ? '种子 ' + r.seed : '', date].filter(Boolean).join(' · ') }, sph, el('b', { text: r.name }), el('small', { text: r.legacy ? '旧规则' : r.seed != null ? String(r.seed) : '—' }), acts, el('button', { type: 'button', class: 'open', data: { world: r.key }, disabled: busy, 'aria-label': '打开「' + r.name + '」' }));
            if (window.AtlasPlanet)
                AtlasPlanet.mini(cv, r.thumb || '', { size: 64, host: card, rot: 120 + i * 47, onDemand: android || reduced });
            return card;
        }));
    }
    /* 存档摘要形如「12 国 · 86 省 · 1204 聚落 · 3.2亿人 · 2048×1024」 */
    function summaryStats(text) {
        if (!text)
            return null;
        const num = re => { const m = text.match(re); return m ? [Number(m[1]).toLocaleString('zh-CN'), ''] : null; };
        const pop = text.match(/([\d.,]+)\s*(亿|万)?\s*人/);
        return { countries: num(/(\d+)\s*国/), provinces: num(/(\d+)\s*省/), settlements: num(/(\d+)\s*聚落/), population: pop ? [pop[1], pop[2] || ''] : null };
    }
    /* 没有打开中的世界时，首页优先显示最近一次保存的当前规则世界，避免默认打开旧规则存档报错 */
    function latestRecord() {
        const pool = records.some(r => !r.legacy) ? records.filter(r => !r.legacy) : records;
        return pool.reduce((a, r) => !a || (r.updated || 0) > (a.updated || 0) ? r : a, null);
    }
    function renderRecords(box, withThumb) {
        const busy = !!job || progress.active;
        const rows = records;
        if (!ready && !records.length) {
            box.replaceChildren(el('p', { class: 'saved-empty', text: '正在连接本机世界存档…' }));
            return;
        }
        box.replaceChildren(...rows.map((r, i) => {
            const date = r.updated ? new Date(r.updated).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
            const meta = [r.legacy ? '旧规则' : '', r.seed != null ? 'SEED ' + r.seed : '', date, r.mods?.join(' / '), r.recovery ? '布局待恢复' : '', r.summary || ''].filter(Boolean).join(' · ');
            const thumb = withThumb ? el('span', { class: 'thumb', 'aria-hidden': 'true' }) : null;
            if (thumb && r.thumb)
                thumb.style.backgroundImage = `url("${r.thumb}")`;
            const acts = worldActions(r, busy);
            return el('div', { class: 'wrow', role: 'listitem', 'aria-current': String(r.key === world?.key) }, el('span', { class: 'idx', text: pad(i + 1) }), thumb, el('button', { type: 'button', class: 'open', data: { world: r.key }, disabled: busy, title: '打开「' + r.name + '」' }, el('b', { text: r.name }), el('small', { text: meta })), acts);
        }));
    }
    function actBtn(op, key, ic, title, cls, disabled = false) {
        const b = el('button', { type: 'button', class: cls, title, 'aria-label': title, disabled, data: { op, key } });
        b.append(icon(ic));
        return b;
    }
    /* ---------- 抽屉 ---------- */
    let lastDrawerKey = '';
    function renderDrawer(animate) {
        const info = MODES[mode];
        if (!info.tabs)
            return;
        const tab = tabs[mode];
        $('drawerTabs').replaceChildren(...info.tabs.map(([k, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), data: { tab: k } }, label)));
        const body = $('drawerBody');
        const parts = tab === 'topics' ? drawTopics() : tab === 'tools' ? drawTools() : tab === 'history' ? drawHistory()
            : tab === 'steps' ? drawSteps() : tab === 'search' ? drawSearch() : drawArchive();
        const key = mode + ':' + tab;
        const fresh = animate || key !== lastDrawerKey;
        /* 同一页里按按钮只换状态：不重播入场动画、不跳滚动、焦点留在刚按的那一格 */
        const scroll = body.scrollTop;
        const previousPanel = body.querySelector('.d-distribution');
        const itemScroll = previousPanel?.querySelector('.distribution-items')?.scrollTop || 0;
        const activeHistory = '[data-hlayer][aria-pressed="true"]';
        const previousLayer = tab === 'history' && body.querySelector(activeHistory)?.dataset.hlayer;
        const focused = !fresh && body.contains(document.activeElement) ? focusKey(document.activeElement) : null;
        body.classList.remove('enter');
        body.replaceChildren(...parts);
        if (fresh) {
            void body.offsetWidth;
            body.classList.add('enter');
            body.scrollTop = 0;
        }
        else {
            body.scrollTop = scroll;
            if (focused)
                body.querySelector(focused)?.focus({ preventScroll: true });
        }
        const panel = body.querySelector('.d-distribution');
        if (panel && drawerOpen) {
            const list = panel.querySelector('.distribution-items');
            if (!fresh && previousPanel?.dataset.layer === panel.dataset.layer) {
                if (list) list.scrollTop = itemScroll;
            } else panel.scrollIntoView({ block: 'nearest' });
        }
        if (tab === 'history' && drawerOpen) {
            // 从地图直达靠后的历史专题时，短屏也能看到选中行。刷新工具状态不重置滚动位置。
            const selected = body.querySelector(activeHistory);
            if (selected && (fresh || selected.dataset.hlayer !== previousLayer))
                selected.scrollIntoView({ block: 'nearest' });
        }
        lastDrawerKey = key;
        if (tab === 'search')
            requestAnimationFrame(() => body.querySelector('input')?.focus({ preventScroll: true }));
    }
    function focusKey(node) {
        if (node.id)
            return '#' + CSS.escape(node.id);
        if (node.dataset?.seasonOverlay)
            return `[data-season-overlay="${CSS.escape(node.dataset.seasonOverlay)}"]`;
        for (const k of ['topic', 'distribution', 'season', 'magic', 'step', 'tool', 'act', 'hlayer', 'htool', 'deep', 'result']) {
            if (node.dataset?.[k] !== undefined)
                return `[data-${k}="${CSS.escape(node.dataset[k])}"]`;
        }
        return null;
    }
    const sec = (code, title, ...kids) => el('section', { class: 'd-sec' }, el('h3', {}, el('span', { class: 'code', text: code }), title, el('i', { class: 'h3-rule', 'aria-hidden': 'true' })), ...kids);
    function rowBtn(code, label, pressed, data, tail) {
        return el('button', { type: 'button', class: 'd-row', 'aria-pressed': String(!!pressed), data }, el('span', { class: 'code', text: code }), el('span', { text: label }), tail || null);
    }
    /* 综合地图的人文叠图：选一张人文图，拖不透明度（0 只看地理；拉满 = 灰度底图上的人文图） */
    const humLayers = [['country', '国家'], ['province', '省份'], ['govern', '治理'], ['system', '行政制度'], ['culture', '文明'], ['language', '语言'], ['religion', '宗教'], ['species', '种族'], ['dejure', '法理']];
    let compoState = null, compoDragging = false, compoTimer = 0;
    function drawCompo() {
        const st = compoState || { hum: 'country', humA: 0 }, pct = Math.round(st.humA * 100);
        const range = el('input', { type: 'range', id: 'cmHumA', min: '0', max: '100', step: '1', value: String(pct), 'aria-label': '人文叠图不透明度' });
        return sec('A·L', '人文叠图', el('div', { class: 'd-seg d-seg-wrap' }, ...humLayers.map(([k, label]) => el('button', { type: 'button', 'aria-pressed': String(k === st.hum), data: { hum: k } }, label))), el('label', { class: 'd-range' }, el('span', { text: '不透明度' }), range, el('b', { id: 'cmHumPct', text: pct + '%' })), el('p', { class: 'd-note', text: '0% 只看地形、水系与植被；越往右，地理底色越褪成灰度、人文颜色越浓，拉满就是灰度底图上的人文图。山林符号始终保留。' }));
    }
    /* 专题图重摇：每张能重摇的图行尾一枚骰子（第 2 版起标版本号）；编辑过的图上一把锁，重摇时保留 */
    function rollTail(k) {
        const r = controls?.rolls?.[k];
        if (!r || !world || job)
            return null;
        if (r.locked) {
            const t = el('span', { class: 'd-roll locked', title: r.note || '', 'aria-label': r.note || '' });
            t.append(icon('i-lock'));
            return t;
        }
        const t = el('span', { class: 'd-roll', title: `单独重摇这张图（当前第 ${r.ver} 版）`, 'aria-label': '重摇' + (topics[k] || ''), data: { roll: k } });
        t.append(icon('i-dice'));
        if (r.ver > 1)
            t.append(el('em', { text: String(r.ver) }));
        return t;
    }
    function drawRoll() {
        const r = controls?.rolls?.[topic];
        if (!r || !world || job)
            return null;
        if (r.locked)
            return sec('R', '重摇本图', el('p', { class: 'd-note', text: r.note }));
        const b = el('button', { type: 'button', class: 'd-tile act d-roll-go', data: { roll: topic } }, `重摇「${topics[topic] || ''}」` + (r.ver > 1 ? ` · 第 ${r.ver} 版` : ''));
        b.prepend(icon('i-dice'));
        return sec('R', '重摇本图', el('div', { class: 'd-tiles one' }, b), el('p', { class: 'd-note', text: '点击可选择「只重置本图」或「相关图一起重摇」；编辑过的图保留不动，并可回到上一版。' }));
    }
    function magicPanel(m) {
        const option = (key, label, active) => el('button', { type: 'button', 'aria-pressed': String(active), data: { magic: key } }, label);
        const buttons = (...items) => el('div', { class: 'd-seg d-seg-wrap magic-seg' }, ...items);
        const winds = m.schools.map(({name, color}, i) => {
            const b = option('mode:' + i, name, m.mode === String(i));
            b.style.setProperty('--wind', color);
            return b;
        });
        const layers = [['flows','流线'], ['ley','灵脉'], ['labels','标注']];
        if (m.sites) layers.push(['marks','地貌']);
        const visits = [['node','节点'], ['city','城市'], ['natural','胜景'], ['wonder','奇观']];
        return sec('A·10', '魔法之风', el('div', {class:'magic-panel'},
            buttons(option('mode:total','魔力强度',m.mode === 'total'), option('mode:dominant','主导风系',m.mode === 'dominant')),
            el('div', {class:'magic-winds'}, ...winds),
            el('div', { class: 'd-seg' }, ...seasons.map((s,i) => el('button',{ type:'button','aria-pressed':String(i===season),data:{season:String(i)} },s))),
            buttons(...layers.map(([k,n]) => option(k,n,m[k]))),
            buttons(option('monsoon','季风',m.monsoon),option('currents','冷暖洋流',m.currents)),
            m.monsoon || m.currents ? el('p',{class:'d-note',text:[m.monsoon?'箭头表示当季盛行风':'', m.currents?'红色为暖流，蓝色为寒流':''].filter(Boolean).join(' · ')}) : null,
            el('p',{class:'d-note',text:m.source + ' · ' + m.count.node + ' 处节点 · ' + m.leys + ' 条灵脉'}),
            m.landforms.length ? el('p', {class:'d-note', text:'本世界有 ' + m.landforms.length + ' 种魔法地貌。展开左下角图例，可按种类逐处定位。'}) : null,
            el('b',{text:'循迹探访'}),
            buttons(...visits.filter(([k]) => m.count[k]).map(([k,n]) => option('visit:' + k, n + ' ' + m.count[k], false))),
            el('p',{class:'d-note',text: m.focus || '点选一类地点，再点一次前往下一处。'})));
    }
    function mapLayers() {
        const spaces = controls?.spaces;
        if (!spaces) return [];
        const segment = (key, items, value) => el('div', { class: 'd-seg', style: 'grid-template-columns:repeat(' + items.length + ',minmax(0,1fr))' }, ...items.map(([id, name]) =>
            el('button', { type: 'button', 'aria-pressed': String(id === value), data: { deep: key + ':' + id } }, name)));
        return [sec('M', '地图层', segment('space', spaces.choices, spaces.current),
            spaces.views.length ? segment('view', spaces.views, spaces.mode) : null)];
    }
    function tradePanel(p) {
        const root = el('div', { class: 'd-distribution d-trade', data: { layer: 'trade' }, role: 'group', 'aria-label': '贸易筛选' });
        const group = (kind, rows) => el('div', { class: 'd-seg distribution-layers' }, ...rows.map(([value, text]) =>
            el('button', { type: 'button', text, data: { distribution: kind + ':' + value }, 'aria-pressed': String(p[kind] === value) })));
        const select = (key, title, options, value) => {
            const menu = el('select', { id: 'trade-' + key, 'aria-label': title, data: { trade: key } },
                ...options.map(([id, text]) => el('option', { value: id, text })));
            menu.value = value;
            menu.addEventListener('change', () => issue({ action: 'press', target: 'distribution', key: key + ':' + menu.value }));
            return menu;
        };
        const country = (id, text) => el('button', {
            type: 'button', text, title: text, data: { distribution: 'country:' + id }
        });
        root.append(
            group('group', [['all', '全部'], ['food', '粮食'], ['goods', '货物'], ['minerals', '矿产']]),
            group('mode', [['any', '全部路线'], ['road', '道路'], ['river', '河运'], ['sea', '海运']])
        );
        root.append(select('good', '贸易货物', [['', '全部货物'], ...p.items.map(i => [i.id, i.label])], p.good));

        const { focus, countries, leaders } = p;
        const menu = select('country', '贸易国家', [['all', '全部国家'], ...countries.map(c => [c.id, c.name])], focus?.id ?? 'all');
        menu.disabled = !countries.length;
        root.append(el('div', { class: 'trade-scope' }, menu, focus ? country('all', '返回全球') : null));
        if (!countries.length) {
            root.append(el('p', { class: 'd-note', text: '没有符合条件的跨国贸易。请换一种货物或运输方式。' }));
            return root;
        }

        const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 2 });
        const amount = (tag, value) => {
            const n = p.price ? value / p.price : value * 100 / p.received;
            return el(tag, {
                text: (n > 0 && n < .01 ? '<0.01' : compact.format(n)) + (p.price ? '' : '%'),
                title: (n > 0 && n < .01 ? n.toPrecision(3) : fmt(n)) + (p.price ? ' ' + p.unit : '% · 占全球成交')
            });
        };
        const stat = (label, n) => el('div', {}, el('span', { text: label }), amount('b', n));
        const net = focus ? focus.exports - focus.imports : 0;
        const overview = (label, value) => el('div', {}, el('span', { text: label }), el('b', { text: value }));
        const volume = p.received + p.loss;
        const summary = focus ? focus.name : '全球 · ' + countries.length + ' 个贸易国';
        root.append(
            el('div', { class: 'trade-scale', role: 'group', 'aria-label': focus ? '伙伴与所选国的净贸易方向' : '贸易净额图例' },
                el('span', { class: 'trade-buyer' }, focus ? '净买家' : '净进口'),
                el('span', { class: focus ? 'trade-focus' : 'trade-none' }, focus ? '所选国' : '无成交'),
                el('span', { class: 'trade-seller' }, focus ? '净卖家' : '净出口')),
            el('p', { class: 'd-note', text: focus
                ? '地图显示伙伴的买卖方向，下表按所选国统计。'
                : '颜色越深，净额越大。点击国家查看伙伴。' }),
            el('section', { class: 'trade-stats', 'aria-live': 'polite' },
                el('div', { class: 'trade-heading' }, el('b', { text: summary }), el('span', { text: p.unit })),
                el('div', { class: 'trade-values' },
                    focus ? stat('出口', focus.exports) : overview('净出口国', countries.filter(c => c.exports > c.imports).length + ' 国'),
                    focus ? stat('进口', focus.imports) : overview('净进口国', countries.filter(c => c.exports < c.imports).length + ' 国'),
                    focus ? stat(net > 0 ? '净出口' : net < 0 ? '净进口' : '净额', Math.abs(net)) : overview('运损率', fmt(volume ? 100 * p.loss / volume : 0) + '%')))
        );
        const headers = focus ? ['贸易伙伴 · ' + leaders.length, '向其出口', '从其进口'] : ['主要贸易国', '出口', '进口'];
        const table = el('table', { 'aria-label': focus ? focus.name + '的贸易伙伴' : '主要贸易国' },
            el('thead', {}, el('tr', {}, ...headers.map(text => el('th', { scope: 'col', text })))),
            el('tbody', {}, ...leaders.map(c => el('tr', {},
                el('td', {}, country(c.id, c.name)), amount('td', c.exports), amount('td', c.imports)))));
        root.append(el('div', { class: 'trade-ranking' }, table));
        return root;
    }
    function productionPanel(panel, items, ids, ranking) {
        const product = items.find(item => item.id === ids[0]);
        const menu = el('select', { id:'production-product', 'aria-label':'排行产物' },
            el('option', { value:'', text:'全部产物 · 总产值占比' }),
            ...items.map(i => el('option', { value:i.id, text:i.label + ' · ' + i.unit + '/年' })));
        menu.value = product?.id ?? '';
        menu.addEventListener('change', () => issue({ action:'press', target:'distribution', key:'product:' + menu.value }));
        panel.append(menu);
        const data = ranking.data;
        if (!data?.rows.length) {
            const text = data === undefined ? '正在汇总各国产量…' : data === null ? '暂无国家统计数据' : '本年度没有国家生产该产物。';
            panel.append(el('p', { class:'d-note', role:'status', text }));
            return panel;
        }
        const compact = new Intl.NumberFormat('zh-CN', { notation:'compact', maximumFractionDigits:2 });
        const amount = n => n > 0 && n < .01 ? '<0.01' : compact.format(n);
        const percent = n => !n ? '0%' : n < .0001 ? '<0.01%' : (n * 100).toFixed(2) + '%';
        const { year, rows, total } = data;
        const stocked = rows.some(r => r.reserve !== undefined);
        const full = n => n.toLocaleString('zh-CN', { maximumSignificantDigits: 10 }) + ' ' + product.unit;
        const volume = n => full(n) + '/年';
        const stockHint = stocked ? '年初储量以' + product.unit + '计，年度数据以' + product.unit + '/年计。' + (product.stockNote || '') : '';
        const capacityHint = '年产能按本地人口、环境和当年技术，单独将这一产物的非采矿来源充分开发估算。各品类的产能不可相加。';
        const title = product ? '合计 ' + amount(total) + ' ' + product.unit + '/年' : '各国年产值占比';
        const details = ({ regeneration, capacity, mined, quantity }) => {
            const parts = [];
            const line = (label, n) => parts.push(el('span', { text:label + ' ' + amount(n), title:volume(n) }));
            if (regeneration !== undefined) line('年恢复', regeneration);
            if (mined !== undefined) {
                line('采矿', mined);
                line('其他', Math.max(0, quantity-mined));
            }
            if (stocked && capacity !== undefined) line(mined === undefined ? '年产能' : '其他产能', capacity);
            return parts.length ? el('tr', { class:'production-sources' },
                el('td', { colspan:4, title:capacityHint }, ...parts)) : null;
        };
        const table = el('table', { 'aria-label':(product?.label ?? '总产值') + '国家排行', class:product ? 'with-reserves' : '' },
            el('thead', {}, el('tr', {}, el('th', { scope:'col', text:'排名 · 国家' }),
                stocked ? el('th', { scope:'col', text:'年初储量', title:stockHint })
                    : product ? el('th', { scope:'col', text:'年产能', title:capacityHint }) : null,
                product ? el('th', { scope:'col', text:'年产量' }) : null,
                el('th', { scope:'col', text:product ? '产量占比' : '占比' }))),
            el('tbody', {}, ...rows.flatMap(({ name, country, share, quantity, reserve, initialReserve, capacity }, i) => [
                el('tr', {},
                    el('td', {}, el('button', { type:'button', title:'定位 ' + name, data:{ distribution:'producer:' + country } },
                        el('span', { text:product && !quantity ? '—' : i+1 }), el('b', { text:name }))),
                    stocked ? el('td', { text:amount(reserve), title:'年初 ' + full(reserve) + ' · 上限 ' + full(initialReserve) })
                        : product ? el('td', { text:amount(capacity), title:volume(capacity) }) : null,
                    product ? el('td', { text:amount(quantity), title:volume(quantity) }) : null,
                    el('td', { text:percent(share), style:'--share:' + (share ? 100 * share / rows[0].share : 0) + '%' })
                ),
                details(rows[i])
            ])));
        panel.append(el('div', { class:'production-heading', 'aria-live':'polite' },
            el('b', { text:title }), el('span', { text:year + ' 年 · ' + rows.length + ' 国' })));
        if (stocked) {
            const remaining = rows.reduce((sum, row) => sum + row.reserve, 0);
            const upper = rows.reduce((sum, row) => sum + row.initialReserve, 0);
            panel.append(el('div', { class:'production-heading' },
                el('b', { text:'年初 ' + amount(remaining) + ' ' + product.unit, title:full(remaining) }),
                el('span', { text:'上限 ' + amount(upper) + ' ' + product.unit, title:full(upper) })));
        }
        panel.append(
            el('div', { class:'production-list' }, table),
            el('p', { class:'d-note', text:(stocked ? stockHint : rows[0].capacity !== undefined ? capacityHint : '') +
                (rows[0].mined === undefined ? '' : '耕作、取水、晒盐等来源只计年产。') +
                '只计本国产出。点击国名定位。' })
        );
        return panel;
    }
    function distributionPanel({ topic: key, layer, items, ids, match, caption, ramp, metric, max, products, ranking, balanceTrade = 'after' }) {
        const selected = new Set(ids);
        const toggle = (id, label, active, disabled = false) => el('button', {
            type: 'button', 'aria-pressed': String(active), disabled, data: { distribution: id }
        }, label);
        const panel = el('div', { class: 'd-distribution', data: { layer }, role: 'group', 'aria-label': topics[key] + '筛选' });
        if (key === 'species')
            panel.append(el('div', { class: 'd-seg' },
                toggle('layer:biodiversity', '全部物种', layer === 'biodiversity'),
                toggle('layer:civilizations', '文明种族', layer === 'civilizations')));
        else
            panel.append(el('div', { class: 'd-seg distribution-layers resource-layers' },
                toggle('layer:resources', '产地分布', layer === 'resources' && !ranking),
                toggle('layer:needs', '需求大项', layer === 'needs'),
                toggle('layer:goods', '单项供需', layer === 'goods'),
                toggle('layer:production', '产值排行', !!ranking)));
        if (!items.length) {
            const text = layer === 'civilizations' ? '当前世界尚无形成文明的种族'
                : key === 'resources' ? '当前世界没有启用的资源' : '当前世界没有启用的物种';
            panel.append(el('p', { class: 'd-note', text }));
            return panel;
        }
        if (ranking) return productionPanel(panel, items, ids, ranking);
        const balance = layer === 'needs' || layer === 'goods';
        if (balance) {
            const choice = items.find(item => selected.has(item.id));
            const overview = toggle('all', '总览', !choice);
            const impact = balanceTrade === 'impact';
            const metricLabel = impact ? '满足率变化' : '满足率';
            const legend = impact
                ? [['下降','#b85842'],['无变化','#e7e4d8'],['改善','#19837d'],['无需求','#ebe7dc']]
                : [['短缺','#bc5841'],['偏紧','#d8ad5f'],['平衡','#9ab5a3'],['有余','#318482'],['无需求','#ebe7dc']];
            const note = impact
                ? '图上数字为满足率变化的百分点。增减 30 个百分点达到最深色。'
                : balanceTrade === 'before'
                  ? '保留国内调剂，暂不计跨境进口和出口。悬停查看年度供需和缺口。'
                  : '跨境进口按实际到货计算，已扣除出口。悬停查看年度供需和缺口。';
            panel.append(
                el('div', { class: 'd-seg distribution-layers', role: 'group', 'aria-label': '贸易前后对比' },
                    toggle('trade:before', '贸易前', balanceTrade === 'before'),
                    toggle('trade:after', '贸易后', balanceTrade === 'after'),
                    toggle('trade:impact', '贸易影响', impact)),
                el('div', { class: 'balance-caption' }, overview,
                    el('span', { text: (choice ? choice.label + ' · ' : '各需求大项综合') + metricLabel })),
                el('div', { class: 'balance-legend', role:'group', 'aria-label':metricLabel + '图例',
                    style: impact ? 'grid-template-columns:repeat(4,minmax(0,1fr))' : undefined },
                    ...legend.map(([text, color]) => el('span', { text, style: 'border-color:' + color }))),
                el('p', { class:'d-note', 'aria-live':'polite', text: choice?.description || '单选查看分布，再点一次返回总览。' }),
                el('p', { class:'d-note', 'aria-live':'polite', text: note })
            );
        } else {
            const intersect = selected.size >= 2 && match === 'all';
            const title = selected.size ? caption : layer === 'civilizations' ? '已形成文明，含未建国种族' : caption;
            const hint = key==='resources' ? (selected.size===1 ? items.find(item=>selected.has(item.id))?.description : '100% 对应每千人基准年产。悬停查看估算年产和单位，可多选比较。') : products?.length ? '关联产出　' + products.join('、') : !selected.size ? '点选一项筛选，可多选' : selected.size === 1 ? '继续选择可比较分布' : intersect ? '仅显示所有选项共存的地区' : '显示任一选项出现的地区';
            if (ramp?.length) panel.append(el('div', { class: 'distribution-scale' },
                el('div', { class:'distribution-ramp', style:'background:linear-gradient(90deg,' + ramp.join(',') + ')' }),
                el('div', { class:'distribution-ticks' },el('span', { text:'低 0' }),el('b',{ text:metric }),el('span',{text:max+' 高'}))));
            panel.append(
                el('div', { class: 'distribution-caption' }, el('span', { text: title }),
                    el('span', { class: 'code', text: (selected.size || items.length) + ' / ' + items.length })),
                el('div', { class: 'd-seg distribution-matches' },
                    toggle('all', '全部', !selected.size),
                    toggle('any', '并集', !!selected.size && !intersect, selected.size < 2),
                    toggle('intersection', '只看交集', intersect, selected.size < 2)),
                el('p', { class: 'd-note', 'aria-live': 'polite', text: hint }));
        }
        panel.append(el('div', { class: 'distribution-items' }, ...items.map(({ id, label, color, description, icon }) => {
            const swatch = icon ? el('img', { alt:'', width:18, height:18, src:'data:image/svg+xml,' + encodeURIComponent(icon) }) : el('i', { 'aria-hidden': 'true' });
            if (!icon) swatch.style.backgroundColor = Array.isArray(color) ? 'rgb(' + color.join(',') + ')' : color;
            return el('button', { type: 'button', title: description ? label + ' · ' + description : label,
                'aria-pressed': String(selected.has(id)), data: { distribution: 'item:' + id } },
                swatch, el('span', { text: label }));
        })));
        return panel;
    }
    function deepSights(d) {
        const active = d.wonders.find(n => n.selected);
        const details = active ? el('div', { class: 'd-distribution' },
            el('strong', { text: active.name + ' · ' + active.category }),
            el('p', { class: 'd-note', text: active.detail }),
            rowBtn('↗', '进入实景', false, { deep: 'visit:' + active.index }),
            active.town ? rowBtn('↗', active.town, false, { deep: 'host:' + active.city }) : null) : null;
        const items = d.wonders.map((n, i) => rowBtn(String(i + 1).padStart(2, '0'), n.name, n.selected,
            { deep: 'sight:' + n.index }, el('small', { text: n.category })));
        return el('div', { class: 'd-list' }, details, ...items);
    }
    function drawTopics() {
        const d = controls?.deep, current = d ? d.topic : topic;
        const panel = d ? null : controls?.distribution;
        const out = topicGroups.map(([g, title, list]) => {
            const entries = d && g === 'A' ? [...list, ['wonders', '奇观与魔法地形']] : list;
            const rows = entries.filter(([k]) => d ? d.topics.includes(k) : k !== 'magic' || controls?.magic).flatMap(([k, label], i) => {
                const row = rowBtn(g + (i + 1), label, k === current, { topic: k }, d ? null : rollTail(k));
                if (k === 'wonders' && d && k === current)
                    return [row, d.wonders.length ? deepSights(d) : el('p', { class: 'd-note', text: '本层没有符合条件的奇观。' })];
                return k === topic && panel?.topic === k ? [row, k==='trade' ? tradePanel(panel) : distributionPanel(panel)] : [row];
            });
            return rows.length ? sec(g, title, el('div', { class: 'd-list' }, ...rows)) : null;
        }).filter(Boolean);
        if (d) {
            if (d.empty) out.push(el('p', { class: 'd-note', text: d.empty }));
            for (const s of d.residents) out.push(el('p', { class: 'd-note', text: s.name + '　' + fmt(s.pop) + ' 人 · ' + (s.pop * 100 / d.population).toFixed(1) + '%' }));
            return [...mapLayers(), ...out];
        }
        const roll = drawRoll();
        if (roll)
            out.push(roll);
        if (topic === 'basin')
            out.splice(1, 0, sec('A6', '水文图层', el('div', { class: 'd-seg' },
                ...[['basins', '流域分区'], ['regime', '水文节律与地下水']].map(([key, name]) =>
                    el('button', { type: 'button', 'aria-pressed': String(key === basinMode), data: { basinMode: key } }, name)))));
        if (topic === 'compo')
            out.splice(1, 0, drawCompo());
        if (topic === 'magic' && controls?.magic)
            out.splice(1, 0, magicPanel(controls.magic));
        if (topic !== 'magic' && seasonal() && topic !== 'scurrent') {
            out.splice(3, 0, sec('C·S', '季节', el('div', { class: 'd-seg' }, ...seasons.map((s, i) => el('button', { type: 'button', 'aria-pressed': String(i === season), data: { season: String(i) } }, s)))));
        }
        if (topic !== 'magic' && seasonal() && controls?.seasonOverlays?.length) {
            const currents = topic === 'scurrent';
            out.splice(currents ? 3 : 4, 0, sec('C·L', currents ? '洋流线束' : '风场与水文叠图', el('div', { class: 'd-seg' }, ...controls.seasonOverlays.map(({ key, label, on }) => el('button', { type: 'button', 'aria-pressed': String(on), data: { seasonOverlay: key } }, label)))));
        }
        return [...mapLayers(), ...out];
    }
    function drawTools() {
        const on = controls?.tools || {};
        const tiles = mapTools.map(([k, label, ic]) => { const b = el('button', { type: 'button', class: 'd-tile', 'aria-pressed': String(!!on[k]), data: { tool: k } }, label); b.prepend(glyph(ic)); return b; });
        const acts = worldActs.map(([k, label, ic]) => { const b = el('button', { type: 'button', class: 'd-tile act', data: { act: k } }, world?.usesEarthBase && k === 'reseed' ? '保留底图，重掷地球' : label); b.prepend(glyph(ic)); return b; });
        if (world?.builtin) { const settings = el('button', { type: 'button', class: 'd-tile act', data: { op: 'settings', key: world.key } }, '编辑地球生成设置'); settings.prepend(icon('i-gear')); acts.unshift(settings); }
        return [
            sec('T1', '地图工具', el('div', { class: 'd-tiles' }, ...tiles), el('p', { class: 'd-note', text: '路线、测距、标记、嵌字在地图上点选；再次点击同一工具即可关闭。' })),
            sec('T2', '当前世界', el('div', { class: 'd-tiles' }, ...acts), el('p', { class: 'd-note', text: world?.usesEarthBase ? '重掷会沿用实测底图和已编辑的人文图层。' : '「换一颗星球」沿用同样设定、换一个种子重新推演。' })),
        ];
    }
    function drawHistory() {
        const h = controls?.history;
        if (!h || !h.layers?.length)
            return [el('p', { class: 'd-empty', text: '历史正在推演，完成后可在这里切换历史专题与时间轴工具。' })];
        return [
            ...mapLayers(),
            sec('H1', '历史专题', el('div', { class: 'd-list' }, ...h.layers.map(l => {
                const row = rowBtn('H' + l.number, l.label, l.on, { hlayer: l.key });
                row.title = l.title;
                return row;
            }))),
            sec('H2', '时间轴工具', el('div', { class: 'd-tiles' }, ...historyTools.filter(([id]) => Object.hasOwn(h.tools, id)).map(([id, label, ic]) => {
                const b = el('button', { type: 'button', class: 'd-tile', data: { htool: id } }, label);
                // 人物只打开列表，其余按钮切换图层或面板。
                if (id !== 'tlPeople')
                    b.setAttribute('aria-pressed', String(!!h.tools[id]));
                b.prepend(glyph(ic));
                return b;
            }))),
            el('p', { class: 'd-note', style: 'padding:0 12px', text: '播放与拖动年份在画布底部的时间轴上进行。' }),
        ];
    }
    function drawSteps() {
        const dots = controls?.strips || {};
        return editGroups.map(([g, title, list]) => sec('E' + g, title, el('div', { class: 'd-list' }, ...list.map(([k, label], i) => {
            const dot = el('i', { class: 'dot ' + (dots[k]?.tone || ''), 'aria-hidden': 'true' });
            return rowBtn('E' + g + '.' + (i + 1), label, k === step, { step: k }, dot);
        }))));
    }
    /* 编辑步骤细条：贴在画布右缘，一格一步 */
    let stripSig = '';
    function renderStrip() {
        const box = $('stepStrip');
        const dots = controls?.strips || {};
        const sig = JSON.stringify([step, dots, !!world?.usesEarthBase]);
        if (sig === stripSig)
            return;
        stripSig = sig;
        const kids = [el('span', { class: 'ss-head', 'aria-hidden': 'true' }, el('b', { class: 'x-ext', text: 'E' }))];
        for (const [g, title, list] of editGroups) {
            if (world?.usesEarthBase && g === '1') continue;
            kids.push(el('span', { class: 'ss-group', title, 'aria-hidden': 'true', text: 'E' + g }));
            list.forEach(([k, label], i) => {
                const state = dots[k];
                const tip = state ? label + ' · ' + state.label : label;
                kids.push(el('button', { type: 'button', class: 'ss-step', 'aria-pressed': String(k === step), 'aria-label': label, 'aria-description': state?.label, data: { step: k } }, el('span', { class: 'code', text: g + '.' + (i + 1) }), el('b', { text: stepShort[k] || label }), el('i', { class: 'dot ' + (state?.tone || ''), 'aria-hidden': 'true' }), el('span', { class: 'ss-tip', 'aria-hidden': 'true' }, el('span', { class: 'code', text: 'E' + g + '.' + (i + 1) }), tip)));
            });
        }
        box.replaceChildren(...kids);
        requestAnimationFrame(() => box.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }));
    }
    function studioPromptVisible() {
        const modal = engine.contentDocument?.getElementById('stModal');
        return modal && !modal.hidden && !modal.querySelector('[data-start="cancel"]');
    }
    // 弹窗在 iframe 内，外侧工作区和步骤栏不会被浏览器的模态焦点保护覆盖。
    function guardStudioNavigation(event) {
        if (!event.target.closest('#stepStrip, #spine, #rails') || !studioPromptVisible()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'click') toast('请先完成或取消当前编辑。');
    }
    document.addEventListener('pointerdown', guardStudioNavigation, true);
    document.addEventListener('click', guardStudioNavigation, true);
    // 鼠标点当前步骤、忙碌中的按钮或连续跳步，都不要把画布快捷键的焦点留在外壳。
    $('stepStrip').addEventListener('mousedown', event => {
        if (event.button === 0 && event.target.closest('[data-step]')) event.preventDefault();
    });
    $('stepStrip').addEventListener('click', event => {
        const b = event.target.closest('[data-step]');
        if (b) selectStep(b.dataset.step);
    });
    function selectStep(next) {
        if (mode !== 'edit' || nativeMode !== 'edit' || gateBusy) return;
        driveMode('edit', next);
    }
    /* 黑白两套界面；隐藏界面只留地图 */
    function applyTheme(next) {
        theme = next;
        document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem('atlas-theme', theme);
        }
        catch (_) { }
        document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f4f4f1' : '#0b0c0b';
        for (const b of document.querySelectorAll('[data-theme-toggle]')) {
            b.setAttribute('aria-pressed', String(theme === 'light'));
            b.title = theme === 'light' ? '切换到黑色界面' : '切换到白色界面';
            const n = b.querySelector('.theme-name');
            if (n)
                n.textContent = theme === 'light' ? '黑色' : '白色';
        }
        if (ready)
            post({ action: 'theme', theme });
    }
    function setUiHidden(hidden) {
        if (hidden && (mode === 'overview' || phase() !== 'live'))
            return;
        uiHidden = hidden;
        render();
        if (ready)
            post({ action: 'ui', hidden: uiHidden });
        if (!hidden)
            $('uiHide').focus({ preventScroll: true });
        else
            $('uiShow').focus({ preventScroll: true });
    }
    document.addEventListener('click', event => { if (event.target.closest('[data-theme-toggle]'))
        applyTheme(theme === 'light' ? 'dark' : 'light'); });
    $('uiHide').addEventListener('click', () => setUiHidden(true));
    $('uiShow').addEventListener('click', () => setUiHidden(false));
    applyTheme(theme);
    function drawSearch() {
        const input = el('input', { type: 'search', id: 'searchInput', placeholder: controls?.deep ? controls.deep.label + '城市、国家、省份或奇观' : '地名、矿带、种族、文明、语言或宗教', autocomplete: 'off', 'aria-label': '搜索地名' });
        input.value = searchQuery;
        const box = el('label', { class: 'd-search' }, icon('i-search'), input);
        const results = el('div', { class: 'd-results', id: 'searchResults' });
        fillResults(results);
        return [box, results];
    }
    function fillResults(box) {
        if (!searchQuery) {
            box.replaceChildren(el('p', { class: 'd-empty', text: '输入地名、矿带或人文名称，选择结果即可定位。快捷键 Ctrl+K。' }));
            return;
        }
        if (!world || job || progress.active) {
            box.replaceChildren(el('p', { class: 'd-empty', text: '正在载入世界，稍后显示搜索结果。' }));
            return;
        }
        if (!searchRows) {
            box.replaceChildren(el('p', { class: 'd-empty', text: '检索中…' }));
            return;
        }
        if (!searchRows.length) {
            box.replaceChildren(el('p', { class: 'd-empty', text: '没有找到相关名称。' }));
            return;
        }
        box.replaceChildren(...searchRows.map(row => el('button', { type: 'button', class: 'd-row', data: { result: String(row.index) } }, el('span', { text: row.name }), el('small', { text: row.kind }))));
    }
    function drawArchive() {
        const list = el('div', { class: 'd-list' });
        renderRecords(list, false);
        const busy = !!job || progress.active;
        const actions = el('div', { class: 'd-actions' }, el('button', { type: 'button', class: 'key key-build wide', data: { home: 'create' }, disabled: busy }, '＋ 创建世界'), el('button', { type: 'button', class: 'key key-line', data: { home: 'import' }, disabled: busy }, '导入存档'), el('button', { type: 'button', class: 'key key-line', data: { home: 'export' }, disabled: !world || busy }, '导出当前'), el('button', { type: 'button', class: 'key key-line wide', data: { home: 'storage' }, disabled: busy }, '存档位置'));
        return [sec('A1', '已保存的世界', list), actions];
    }
    /* ---------- 加载：逐步记录真实的推演阶段与用时 ---------- */
    const boot = { shown: false, last: '', t0: 0, stepT: 0, n: 0, timer: 0, high: 0 };
    function renderBoot(state) {
        const show = state === 'busy';
        if (show && !boot.shown)
            startBoot();
        if (!show && boot.shown)
            stopBoot();
        if (!show)
            return;
        const stage = progress.active && progress.stage ? progress.stage : ready ? '正在打开世界' : '正在载入地图引擎';
        const rawPercent = progress.active ? Math.max(0, Math.min(100, progress.percent | 0)) : -1;
        if (rawPercent >= 0) boot.high = Math.max(boot.high, rawPercent);
        const finishing = !progress.active && boot.high >= 90;
        const percent = rawPercent >= 0 ? rawPercent : finishing ? Math.min(99, boot.high) : 0;
        $('bootStage').textContent = stage;
        $('bootPercent').textContent = rawPercent >= 0 || finishing ? String(percent) : '…';
        $('bootFill').style.width = (rawPercent >= 0 || finishing ? percent : 0) + '%';
        $('bootFill').parentElement.classList.toggle('wait', !progress.active && !finishing);
        // 向导、文件导入和刷新链接都会从引擎发起，未必有外壳的存档记录。
        const running = progress.active ? engine.contentWindow?.Home?.activeJob : null;
        const target = running || ((job?.action === 'open' || job?.action === 'resimulate') ? records.find(r => r.key === job.fields.key) : job ? null : world);
        $('bootWorld').textContent = target?.name || '新世界';
        $('bootSeed').textContent = target?.seed != null ? 'SEED ' + target.seed : 'SEED —';
        if (stage !== boot.last) {
            logStage(stage);
            boot.last = stage;
        }
    }
    function clockText(ms) {
        const s = ms / 1000;
        const seconds = android ? pad(Math.floor(s % 60)) : (s % 60).toFixed(1).padStart(4, '0');
        return pad(Math.floor(s / 60)) + ':' + seconds;
    }
    function logStage(stage) {
        const log = $('bootLog');
        const now = performance.now();
        const prev = log.querySelector('li.run');
        if (prev) {
            prev.classList.replace('run', 'ok');
            prev.querySelector('.s').textContent = '完成';
            prev.querySelector('.t').textContent = ((now - boot.stepT) / 1000).toFixed(1) + 's';
        }
        boot.stepT = now;
        boot.n += 1;
        log.append(el('li', { class: 'run' }, el('span', { class: 'n', text: pad(boot.n) }), el('span', { text: stage }), el('span', { class: 't', text: '' }), el('span', { class: 's', text: '进行中' })));
        while (log.children.length > 12)
            log.firstElementChild.remove();
        $('bootPost').textContent = 'STEP ' + pad(boot.n);
    }
    function startBoot() {
        boot.shown = true;
        boot.last = '';
        boot.n = 0;
        boot.high = 0;
        boot.t0 = boot.stepT = performance.now();
        const node = $('boot');
        node.classList.remove('off');
        node.hidden = false;
        $('bootLog').replaceChildren();
        $('bootTime').textContent = clockText(0);
        syncBootClock();
    }
    function stopBoot() {
        boot.shown = false;
        syncBootClock();
        const prev = $('bootLog').querySelector('li.run');
        if (prev) {
            prev.classList.replace('run', 'ok');
            prev.querySelector('.s').textContent = '完成';
        }
        const node = $('boot');
        if (reduced) {
            node.hidden = true;
            return;
        }
        node.classList.add('off');
        setTimeout(() => { if (!boot.shown) {
            node.hidden = true;
            node.classList.remove('off');
        } }, 470);
    }
    function syncBootClock() {
        clearInterval(boot.timer);
        if (!boot.shown || document.hidden)
            return;
        const update = () => { $('bootTime').textContent = clockText(performance.now() - boot.t0); };
        update();
        boot.timer = setInterval(update, android ? 1000 : 100);
    }
    /* ---------- 导航 ---------- */
    const wait = ms => ms ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
    /* 闸门：两扇门合拢，门缝里写着要去的工作区，工作区在门后切换 */
    const gateNames = { overview: ['00', '总览', 'Overview'], map: ['01', '地图', 'Survey'], history: ['02', '历史', 'Chrono'], edit: ['03', '编辑', 'Build'] };
    /* 闸门颜色直接取样式表里的任务色，黑白两版各自对得上 */
    const gateVar = { overview: '--ink', map: '--survey', history: '--chrono', edit: '--build' };
    async function gateClose(next) {
        const g = $('gate');
        g.style.setProperty('--g', `var(${gateVar[next]})`);
        $('gateNo').textContent = gateNames[next][0];
        $('gateName').textContent = gateNames[next][1];
        $('gateEn').textContent = gateNames[next][2];
        if (reduced)
            return;
        g.classList.remove('opening');
        g.classList.add('shut');
        await wait(motion.gateClose);
    }
    let gateOpening = null;
    function gateOpen() {
        if (gateOpening)
            return gateOpening;
        const g = $('gate');
        gateOpening = (async () => {
            g.classList.add('opening');
            g.classList.remove('shut');
            await wait(motion.gateOpen);
            g.classList.remove('opening');
        })();
        gateOpening.then(() => { gateOpening = null; }, () => { gateOpening = null; });
        return gateOpening;
    }
    function setWorkspace(next) {
        const changed = next !== mode;
        if (changed && uiHidden) {
            uiHidden = false;
            if (ready)
                post({ action: 'ui', hidden: false });
        }
        mode = next;
        render();
        if (next !== 'overview')
            renderDrawer(changed);
        if (next === 'edit' && changed)
            requestAnimationFrame(() => post({ action: 'editor-layout' }));
    }
    async function driveMode(target = mode, requestedStep) {
        if (!world && !draft || job || progress.active)
            return;
        const id = ++navigation;
        const fields = target === 'overview' ? { action: 'suspend' }
            : target === 'map' ? { action: 'mode', mode: 'map', topicKey: controls?.deep ? undefined : topic, season }
                : target === 'edit' ? { action: 'mode', mode: 'edit', step: requestedStep }
                    : { action: 'mode', mode: 'history' };
        navigating = true;
        try {
            await command(fields);
            return id === navigation;
        }
        catch (error) {
            if (id === navigation)
                toast(error.message);
            return false;
        }
        finally {
            if (id === navigation)
                navigating = false;
        }
    }
    function editorRecoveryButton() {
        if (failure?.context !== 'generation') return null;
        return engine.contentDocument?.querySelector('#progress:not([hidden]) #generationErrorActions:not([hidden]) #resumeCreation');
    }
    function navigate(next) {
        if (next === 'edit' && failure) {
            const resume = editorRecoveryButton();
            if (!resume) return toast('请先返回总览或重试推演。');
            // 引擎保留原草稿及恢复回调。回到同一编辑会话，不重新从当前地图创建底稿。
            failure = null;
            job = null;
            resume.click();
            render();
            return;
        }
        // 推演失败后回到总览：把这次没跑完的推演放下（引擎那边也收起失败卡），首页恢复可用
        if (next === 'overview' && failure) {
            failure = null;
            job = null;
            post({ action: 'dismiss' });
            setWorkspace('overview');
            refreshHomeInfo();
            return;
        }
        if (isWizard()) {
            pendingNav = next;
            post({ action: 'cancel' });
            return;
        }
        if (sheet)
            closeSheet();
        if (gateBusy)
            return;
        if (job && !failure) {
            if (next === 'edit') {
                toast('正在加载地图，请等加载完成后再进入编辑。');
                return;
            }
            job.destination = next;
            if (next === 'overview') {
                setWorkspace(next);
                refreshHomeInfo();
            }
            else if (mode === 'overview')
                setWorkspace('map');
            return;
        }
        // 引擎自己开始的推演（例如首页的「进入地图」）：没有 job，进度已经在跑，直接切去看进度；加载期间不直接跳进编辑
        if (progress.active) {
            if (next === 'edit') {
                toast('正在加载地图，请等加载完成后再进入编辑。');
                return;
            }
            if (next === 'overview') {
                setWorkspace('overview');
                refreshHomeInfo();
                return;
            }
            if (mode === 'overview' && (next === 'map' || next === 'history')) {
                setWorkspace(next);
                return;
            }
            return;
        }
        if (next === mode) {
            if (next !== 'overview' && next !== 'edit')
                setDrawer(!drawerOpen);
            return;
        }
        if (draft && (next === 'map' || next === 'history')) {
            toast('请先生成这个草稿的世界，或返回总览保存草稿。');
            return;
        }
        if ((world || draft) && !job && !progress.active && !failure) {
            gated(next);
            return;
        }
        if (next === 'overview') {
            setWorkspace(next);
            refreshHomeInfo();
            return;
        }
        if (!world && !draft && !job && !failure) {
            const latest = latestRecord();
            if (latest)
                begin({ action: 'open', key: latest.key }, next);
            else
                toast(ready ? '请先从总览创建、导入世界，或打开创作草稿。' : '正在读取本机存档，请稍候。');
        }
    }
    async function gated(next) {
        gateBusy = true;
        try {
            await gateClose(next);
            const hadActiveEditor = nativeMode === 'edit';
            if (next === 'overview') {
                if ((navigating || nativeMode !== 'map' || controls?.tools?.globe) && !await driveMode('overview'))
                    return;
                draft = null;
                setWorkspace(next);
                refreshHomeInfo();
                await wait(motion.workspaceSlide);
            }
            else if (next === 'edit' || hadActiveEditor) {
                /* 进出编辑器要在引擎里搬整张地形与人文图层，前后要几秒：这期间门就是加载页（扫描线），
                   引擎备好后轨道竖条再扫过去，然后开门；开关不会卡在半途。 */
                $('gate').classList.add('loading');
                const done = await driveMode(next);
                $('gate').classList.remove('loading');
                if (done) {
                    setWorkspace(next);
                    await wait(motion.workspaceSlide);
                }
            }
            else {
                if (await driveMode(next))
                    setWorkspace(next);
                await wait(motion.workspaceSlide);
            }
        }
        finally {
            gateBusy = false;
            $('gate').classList.remove('loading');
            gateOpen();
            render();
        }
    }
    function openTab(tab) {
        if (mode === 'overview') {
            if (tab === 'search' || tab === 'archive') {
                tabs.map = tab;
                navigate('map');
                drawerOpen = true;
                render();
                renderDrawer(true);
            }
            return;
        }
        const fresh = !drawerOpen || tabs[mode] !== tab;
        if (MODES[mode].tabs.some(([k]) => k === tab))
            tabs[mode] = tab;
        drawerOpen = true;
        render();
        renderDrawer(fresh);
    }
    function setDrawer(open) { drawerOpen = open; render(); if (open)
        renderDrawer(true); }
    function jobFailure(operation, message, context) {
        if (!operation)
            return;
        if (mode === 'overview' && context === 'generation') {
            job = null;
            setWorkspace('map');
            failure = { message, context, fields: operation.fields, destination: 'map' };
            render();
            return;
        }
        if (job !== operation)
            return;
        if ((world || draft || operation.action === 'create' || operation.action === 'import') &&
            (!operation.started || operation.action === 'import') && context !== 'boot' && context !== 'generation') {
            job = null;
            failure = null;
            setWorkspace(operation.previous);
            toast(message);
            return;
        }
        failure = { message, context, fields: operation.fields, destination: operation.destination };
        render();
    }
    function begin(fields, destination = 'map') {
        if (job)
            return;
        if (sheet)
            closeSheet();
        const op = { fields, action: fields.action, previous: mode, destination, started: false, incoming: null };
        job = op;
        failure = null;
        progress = { active: false };
        setWorkspace('map');
        command(fields).catch(error => jobFailure(op, error.message, ready ? 'command' : 'boot'));
    }
    async function acceptWorld(data) {
        if (!job && dropped.has(data.key))
            return;
        dropped.delete(data.key);
        if (job?.action === 'open' && job.fields.key !== data.key)
            return;
        if ((job?.action === 'create' || job?.action === 'import') && !job.started)
            return;
        const destination = job?.destination;
        world = data;
        job = null;
        failure = null;
        render();
        if (mode !== 'overview')
            renderDrawer();
        if (destination && await driveMode(destination))
            setWorkspace(destination);
        if (searchQuery)
            querySearch();
    }
    /* ---------- 首页：库与草稿以整页方式展开 ---------- */
    function openSheet(target, key) {
        if (gateBusy || job || progress.active) {
            toast('请等当前操作完成。');
            return;
        }
        ensureEngine().then(() => {
            sheet = true;
            render();
            return command({ action: 'sheet', target, key });
        }).catch(error => { sheet = false; render(); toast(error.message); });
    }
    function closeSheet() { if (!sheet)
        return; sheet = false; if (ready) post({ action: 'closeSheets' }); render(); refreshHomeInfo(); }
    function refreshHomeInfo() { if (ready)
        post({ action: 'homeinfo' }); }
    /* ---------- 搜索 ---------- */
    function querySearch() {
        searchRows = null;
        const box = $('searchResults');
        if (box)
            fillResults(box);
        if (searchQuery && world && !job && !progress.active)
            post({ action: 'search', query: searchQuery });
    }
    function shortcuts(key) {
        if (key === 'search' && mode !== 'edit' && !uiHidden)
            openTab('search');
        if (key === 'escape' && uiHidden) {
            setUiHidden(false);
            return;
        }
        if (key === 'escape') {
            if (sheet)
                return;
            if (mode !== 'overview' && drawerOpen && narrow())
                setDrawer(false);
        }
    }
    /* ---------- 消息 ---------- */
    window.addEventListener('message', event => {
        const msg = event.data;
        if (event.origin !== location.origin || event.source !== engine.contentWindow || msg?.channel !== channel)
            return;
        if (bootFailed && !bootPromise) return;
        if (msg.importCommand && msg.importCommand !== job?.importCommand) return;
        if (msg.type === 'ready') {
            if (ready && requests.size)
                failPendingRequests('地图引擎已重新载入，请重试刚才的操作。');
            ready = true;
            bootFailed = false;
            clearTimeout(bootTimer);
            bootResolve?.();
            post({ action: 'theme', theme });
            post({ action: 'ui', hidden: uiHidden });
            render();
            refreshHomeInfo();
        }
        else if (msg.type === 'ack' || (msg.type === 'error' && requests.has(msg.requestId))) {
            const request = requests.get(msg.requestId);
            requests.delete(msg.requestId);
            if (msg.type === 'error')
                request?.reject(new Error(msg.message));
            else
                request?.resolve();
        }
        else if (msg.type === 'worlds') {
            const before = new Set(records.map(r => r.key));
            records = msg.worlds;
            /* 正在看的世界的存档被删掉了：退出空白地图画布、清理残留 hash 并回到总览 */
            if (world && !job && !progress.active && before.has(world.key) && !records.some(r => r.key === world.key)) {
                dropped.add(world.key);
                world = null;
                if (location.hash) try { history.replaceState(null, '', location.pathname + location.search); } catch {}
                if (mode === 'map' || mode === 'history') setWorkspace('overview');
            }
            render();
            if (mode !== 'overview' && tabs[mode] === 'archive')
                renderDrawer();
        }
        else if (msg.type === 'world-deleted') {
            const wasViewing = !!(msg.key && world?.key === msg.key);
            if (msg.key) {
                dropped.add(msg.key);
                if (wasViewing)
                    world = null;
            }
            if (wasViewing) {
                if (location.hash) try { history.replaceState(null, '', location.pathname + location.search); } catch {}
                if (mode === 'map' || mode === 'history') setWorkspace('overview');
            }
            render();
            if (mode !== 'overview' && tabs[mode] === 'archive')
                renderDrawer();
        }
        else if (msg.type === 'world-cleared') {
            world = null;
            if (!failure && !job && (mode === 'map' || mode === 'history' || mode === 'edit' && !draft))
                setWorkspace('overview');
            render();
        }
        else if (msg.type === 'homeinfo') {
            homeInfo = msg.info;
            renderHome();
        }
        else if (msg.type === 'controls') {
            const nextOverlays = msg.controls.seasonOverlays, previousOverlays = controls?.seasonOverlays;
            const seasonOverlaysChanged = nextOverlays?.length !== previousOverlays?.length || nextOverlays?.some(({ key, on }, i) => key !== previousOverlays?.[i]?.key || on !== previousOverlays?.[i]?.on);
            const magicChanged = JSON.stringify(controls?.magic) !== JSON.stringify(msg.controls.magic);
            const deepChanged = JSON.stringify(controls?.deep) !== JSON.stringify(msg.controls.deep) || JSON.stringify(controls?.spaces) !== JSON.stringify(msg.controls.spaces);
            const distributionChanged = JSON.stringify(controls?.distribution) !== JSON.stringify(msg.controls.distribution);
            controls = msg.controls;
            if (deepChanged || distributionChanged || mode === 'history') renderStatus();
            if (deepChanged && $('searchInput')) {
                $('searchInput').placeholder = controls.deep ? controls.deep.label + '城市、国家、省份或奇观' : '城市、国家、地貌或矿带';
                querySearch();
            }
            if (!controls.magic && topic === 'magic') topic = 'terrain';
            shell.toggleAttribute('data-aux-open', !!controls.tools?.layers); // 辅助图层面板开着时，「标签」拉手让到面板右边，不压住面板
            if (controls.compo && !compoDragging) {
                const c = controls.compo, changed = !compoState || compoState.hum !== c.hum || Math.abs(compoState.humA - c.humA) > 0.005;
                compoState = { hum: c.hum, humA: c.humA };
                if (changed && mode === 'map' && tabs.map === 'topics' && topic === 'compo')
                    renderDrawer();
            }
            renderStrip();
            const rollKey = JSON.stringify(controls.rolls || null), rollsChanged = rollKey !== lastRolls;
            lastRolls = rollKey;
            if (mode !== 'overview' && (['tools', 'history', 'steps'].includes(tabs[mode]) || mode === 'map' && tabs.map === 'topics' && (deepChanged || distributionChanged || magicChanged || rollsChanged || (seasonal() || topic === 'koppen') && seasonOverlaysChanged)))
                renderDrawer();
        }
        else if (msg.type === 'evidence') {
            evidenceOpen = !!msg.open;
            const pull=$('tagPull'), label=msg.scope ? (msg.scope==='city' ? '城市标签' : '实景标签') : '标签';
            pull.setAttribute('aria-pressed',String(evidenceOpen));
            pull.toggleAttribute('data-local',!!msg.scope);
            pull.firstElementChild.textContent=label;
            pull.title=msg.scope ? label+' · '+msg.place : '在世界地图上添加纸条、照片、图钉和连线';
            pull.setAttribute('aria-label',msg.scope ? pull.title : label);
            evidenceHidden = !!msg.hidden;
            evidenceCount = msg.count || 0;
            const eye = $('tagEye');
            pull.hidden = !!msg.terrain;
            eye.hidden = !!msg.terrain || (!evidenceHidden && !evidenceCount);
            eye.setAttribute('aria-pressed', String(evidenceHidden));
            eye.querySelector('use').setAttribute('href', evidenceHidden ? '#i-eye-off' : '#i-eye');
            eye.querySelector('span').textContent = evidenceHidden ? '显示标签' : '隐藏标签';
            eye.title = (evidenceHidden ? '显示' : '隐藏') + (msg.scope ? msg.place+'的标签' : '世界地图的标签');
        }
        else if (msg.type === 'editor-prompt') {
            if (msg.open && gateBusy)
                gateOpen();
            if (mode === 'overview') {
                sheet = msg.open;
                render();
            }
        }
        else if (msg.type === 'wizard-library') {
            $('wizardExit').style.display=msg.open?'none':'';
        }
        else if (msg.type === 'sheet') {
            if (!msg.open)
                closeSheet();
        }
        else if (msg.type === 'notice') toast(msg.message);
        else if (msg.type === 'import-failed') {
            if (msg.readOnly) {
                world = null;
                if (job?.action === 'import') job.previous = 'overview';
            }
            if (job?.action === 'import') jobFailure(job,msg.message,'command');
            else toast(msg.message);
        }
        else if (msg.type === 'world') {
            if (progress.active && job)
                job.incoming = msg.world;
            else
                acceptWorld(msg.world);
        }
        else if (msg.type === 'progress') {
            const startedInEngine = msg.active && !progress.active && !job;
            progress = msg;
            lastSignal = performance.now();
            if (msg.active && !watchdog)
                watchdog = setInterval(checkStall, 15000);
            if (startedInEngine) {
                sheet = false;
                draft = null;
                setWorkspace('map');
            }
            if (msg.active && job)
                job.started = true;
            if (!msg.active && job?.incoming)
                acceptWorld(job.incoming);
            else
                render();
        }
        else if (msg.type === 'cancel') {
            if (job && job.action === msg.action) {
                const previous = job.previous;
                job = null;
                failure = null;
                setWorkspace(previous);
                if (world && previous !== 'overview')
                    driveMode();
                if (pendingNav) {
                    const n = pendingNav;
                    pendingNav = null;
                    if (n !== mode)
                        navigate(n);
                }
            }
        }
        else if (msg.type === 'map-view') {
            if (!topics[msg.topicKey] || !msg.hash?.startsWith('#w=')) return;
            if (msg.hash !== location.hash) history.replaceState(null, '', msg.hash);
            const changed = topic !== msg.topicKey || season !== msg.season || basinMode !== msg.basinMode;
            topic = msg.topicKey;
            season = msg.season;
            basinMode = msg.basinMode;
            if (changed && mode === 'map') {
                renderStatus();
                if (tabs.map === 'topics') renderDrawer();
            }
        }
        else if (msg.type === 'mode') {
            const enteringEditor = nativeMode !== 'edit' && msg.mode === 'edit';
            nativeMode = msg.mode;
            if (msg.step && steps[msg.step])
                step = msg.step;
            if (msg.mode === 'edit')
                draft = msg.draft;
            if (job?.action === 'create' && draft && msg.mode === 'edit' && !progress.active) {
                job = null;
                setWorkspace('edit');
                return;
            }
            if (enteringEditor && !job && !navigating && (sheet || mode === 'overview')) {
                sheet = false;
                setWorkspace('edit');
                return;
            }
            if (job || navigating || mode === 'overview') {
                if (msg.mode === 'edit' && mode === 'edit') {
                    render();
                    renderDrawer();
                }
                return;
            }
            if (draft && msg.mode === 'map') {
                draft = null;
                setWorkspace(progress.active ? 'map' : 'overview');
                refreshHomeInfo();
                return;
            }
            if (msg.mode === 'map' && topics[msg.topicKey])
                topic = msg.topicKey;
            if (Number.isInteger(msg.season))
                season = msg.season;
            if (world || draft) {
                setWorkspace(msg.mode);
                renderDrawer();
            }
        }
        else if (msg.type === 'results') {
            if (msg.query === searchQuery) {
                searchRows = msg.results;
                const box = $('searchResults');
                if (box)
                    fillResults(box);
            }
        }
        else if (msg.type === 'shortcut') {
            shortcuts(msg.key);
        }
        else if (msg.type === 'error') {
            if (msg.context === 'boot')
                failBoot(msg.message);
            else if (msg.context === 'generation') {
                if (!job)
                    job = { fields: { action: 'retry' }, action: 'retry', previous: mode, started: true };
                jobFailure(job, msg.message, 'generation');
            }
            else if (job && !progress.active)
                jobFailure(job, msg.message, 'command');
            else
                toast(msg.message);
        }
    });
    /* ---------- 交互 ---------- */
    $('rails').addEventListener('click', event => {
        const rail = event.target.closest('[data-mode]');
        if (!rail)
            return;
        navigate(rail.dataset.mode);
    });
    document.addEventListener('click', event => {
        const go = event.target.closest('[data-go]');
        if (go) {
            if (go.dataset.go === 'create')
                begin({ action: 'create' });
            else
                navigate(go.dataset.go);
            return;
        }
        const tab = event.target.closest('#spine [data-tab]');
        if (tab) {
            if (drawerOpen && tabs[mode] === tab.dataset.tab)
                setDrawer(false);
            else
                openTab(tab.dataset.tab);
            return;
        }
        const sh = event.target.closest('[data-sheet]');
        if (sh) {
            openSheet(sh.dataset.sheet);
            return;
        }
        const open = event.target.closest('button[data-world]');
        if (open && !open.disabled) {
            const key = open.dataset.world;
            if (world?.key === key)
                navigate(mode === 'overview' ? 'map' : mode);
            else
                begin({ action: 'open', key });
            return;
        }
        const op = event.target.closest('button[data-op]');
        if (op && !op.disabled) {
            if (op.dataset.op === 'settings')
                openSheet('settings', op.dataset.key);
            else if (op.dataset.op === 'delete') {
                op.disabled = true;
                command({ action: 'record', op: 'delete', key: op.dataset.key })
                    .catch(error => toast(error.message))
                    .finally(() => { if (op.isConnected) op.disabled = false; });
            }
            else {
                issue({ action: 'record', op: op.dataset.op, key: op.dataset.key });
            }
            return;
        }
        const home = event.target.closest('[data-home]');
        if (home) {
            if (home.dataset.home === 'create')
                begin({ action: 'create' });
            if (home.dataset.home === 'import')
                $('worldFile').click();
            if (home.dataset.home === 'export' && world)
                issue({ action: 'export' });
            if (home.dataset.home === 'storage')
                openStorageDialog();
        }
    });
    $('drawerFold').addEventListener('click', () => setDrawer(false));
    $('scrim').addEventListener('click', () => setDrawer(false));
    $('wizardExit').addEventListener('click', () => { pendingNav = 'overview'; post({ action: 'cancel' }); });
    $('drawerPull').addEventListener('click', () => setDrawer(true));
    $('tagPull').addEventListener('click', () => { if (ready)
        post({ action: 'evidence', open: !evidenceOpen }); });
    $('tagEye').addEventListener('click', () => { if (ready)
        post({ action: 'evidence-hidden', hidden: !evidenceHidden }); });
    $('drawerTabs').addEventListener('click', event => {
        const b = event.target.closest('[data-tab]');
        if (b) {
            const fresh = tabs[mode] !== b.dataset.tab;
            tabs[mode] = b.dataset.tab;
            render();
            renderDrawer(fresh);
        }
    });
    $('drawerBody').addEventListener('click', event => {
        const rb = event.target.closest('[data-roll]');
        if (rb) {
            event.stopPropagation();
            if (!world || job)
                return;
            issue({ action: 'roll', topicKey: rb.dataset.roll });
            if (narrow())
                setDrawer(false);
            return;
        }
        const b = event.target.closest('button');
        if (!b)
            return;
        const d = b.dataset;
        if (d.topic && controls?.deep) {
            issue({ action: 'press', target: 'deep', key: 'topic:' + d.topic });
            if (narrow()) setDrawer(false);
        }
        else if (d.topic) {
            topic = d.topic;
            render();
            renderDrawer();
            if (topic === 'magic' && !narrow())
                $('drawerBody').querySelector('.magic-panel')?.scrollIntoView({block:'nearest'});
            driveMode();
            if (narrow() && topic !== 'species' && topic !== 'resources')
                setDrawer(false);
        }
        else if (d.distribution)
            issue({ action: 'press', target: 'distribution', key: d.distribution });
        else if (d.basinMode) {
            issue({ action: 'press', target: 'basin-mode', key: d.basinMode });
            if (narrow()) setDrawer(false);
        }
        else if (d.season) {
            season = Number(d.season);
            render();
            renderDrawer();
            driveMode();
        }
        else if (d.magic) {
            issue({ action: 'press', target: 'magic', key: d.magic });
            if (narrow() && d.magic.startsWith('visit:')) setDrawer(false);
        }
        else if (d.seasonOverlay)
            issue({ action: 'press', target: 'season-overlay', key: d.seasonOverlay });
        else if (d.hum) {
            if (!world || job)
                return;
            compoState = { hum: d.hum, humA: compoState && compoState.humA > 0 ? compoState.humA : 0.6 };
            renderDrawer();
            issue({ action: 'compo', hum: compoState.hum, humA: compoState.humA });
        }
        else if (d.step)
            selectStep(d.step);
        else if (d.tool) {
            if (!world || job) {
                toast('地图就绪后可使用工具。');
                return;
            }
            issue({ action: 'tool', tool: d.tool });
            if (d.tool === 'inscribe')
                setTimeout(() => { try { engine.contentWindow?.focus?.(); } catch (_) { } }, 60);
            if (narrow())
                setDrawer(false);
        }
        else if (d.act) {
            if (!world || job)
                return;
            if (d.act === 'png' && narrow())
                setDrawer(false);
            issue({ action: 'act', act: d.act });
        }
        else if (d.deep) {
            issue({ action: 'press', target: 'deep', key: d.deep });
            if (narrow()) setDrawer(false);
        }
        else if (d.hlayer) {
            issue({ action: 'press', target: 'hlayer', key: d.hlayer });
            if (narrow()) setDrawer(false);
        }
        else if (d.htool)
            issue({ action: 'press', target: 'htool', key: d.htool });
        else if (d.result) {
            issue({ action: 'locate', query: searchQuery, index: Number(d.result) });
            if (narrow())
                setDrawer(false);
            engine.focus({ preventScroll: true });
        }
    });
    $('drawerBody').addEventListener('pointerdown', event => { if (event.target.id === 'cmHumA')
        compoDragging = true; });
    addEventListener('pointerup', () => { compoDragging = false; });
    $('drawerBody').addEventListener('input', event => {
        if (event.target.id === 'cmHumA') {
            const v = Number(event.target.value) / 100;
            compoState = { hum: compoState?.hum || 'country', humA: v };
            const p = $('cmHumPct');
            if (p)
                p.textContent = event.target.value + '%';
            clearTimeout(compoTimer);
            compoTimer = setTimeout(() => { if (world && !job)
                issue({ action: 'compo', humA: v }); }, 120);
            return;
        }
        if (event.target.id !== 'searchInput')
            return;
        searchQuery = event.target.value.trim();
        querySearch();
    });
    $('importWorld').addEventListener('click', () => $('worldFile').click());
    for (const b of document.querySelectorAll('[data-create]'))
        b.addEventListener('click', () => begin({ action: 'create', source: b.dataset.create }));
    $('homeDrafts').addEventListener('click', () => openSheet('drafts'));
    $('exportCurrent').addEventListener('click', () => { if (world)
        issue({ action: 'export' }); });
    $('worldFile').addEventListener('change', () => {
        const input = $('worldFile');
        const file = input.files[0];
        input.value = '';
        if (file)
            begin({ action: 'import', file });
    });
    if (android) {
        window.__androidBack = () => {
            const stDlg = $('storageDlg');
            if (stDlg?.open) {
                if (!storageBusy) stDlg.close();
                return true;
            }
            const dialog = document.querySelector('dialog.mod-launch-review[open]') || document.querySelector('dialog[open]');
            if (dialog) {
                if (dialog.dispatchEvent(new Event('cancel', {cancelable:true})) && dialog.open)
                    dialog.close();
                return true;
            }
            if (uiHidden) {
                setUiHidden(false);
                return true;
            }
            if (studioPromptVisible()) {
                engine.contentWindow?.__androidBack?.();
                return true;
            }
            if (isWizard()) {
                navigate('overview');
                return true;
            }
            if (gateBusy || job || progress.active)
                return true;
            if (sheet && engine.contentWindow?.__androidBack?.())
                return true;
            if (sheet) {
                closeSheet();
                return true;
            }
            if ((mode === 'map' || mode === 'history') && drawerOpen && narrow()) {
                setDrawer(false);
                return true;
            }
            if (mode === 'overview')
                return false;
            if (!draft && engine.contentWindow?.__androidBack?.(mode === 'history'))
                return true;
            if (mode === 'edit' && engine.contentWindow?.__atlasCloseEditorPanel?.())
                return true;
            navigate('overview');
            return true;
        };
    }
    document.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229)
            return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            if (event.repeat || sheet || document.querySelector('dialog[open]')) return;
            event.preventDefault();
            shortcuts('search');
            return;
        }
        if (event.key === 'Escape') {
            if (event.repeat || document.querySelector('dialog[open]')) return;
            if (isWizard()) {
                event.preventDefault();
                post({ action: 'cancel' });
                return;
            }
            const aeEsc = document.activeElement;
            if (aeEsc && aeEsc.id === 'searchInput') {
                if (aeEsc.value) {
                    aeEsc.value = '';
                    aeEsc.dispatchEvent(new Event('input', { bubbles: true }));
                } else {
                    aeEsc.blur();
                }
                event.preventDefault();
                return;
            }
            shortcuts('escape');
            return;
        }
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable))
            return;
        if (event.repeat || sheet || document.querySelector('dialog[open]'))
            return;
        if (ready && world && !job && mode === 'map') {
            const k = event.key.toLowerCase();
            if ((event.ctrlKey || event.metaKey) && k === 'z') {
                event.preventDefault();
                post({ action: 'key-action', op: event.shiftKey ? 'redo' : 'undo' });
            }
            else if ((event.ctrlKey || event.metaKey) && k === 'y') {
                event.preventDefault();
                post({ action: 'key-action', op: 'redo' });
            }
            else if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault();
                post({ action: 'key-action', op: 'delete' });
            }
        }
    });
    $('retry').addEventListener('click', () => {
        if (!failure)
            return;
        const prevFailure = failure;
        const { fields, context, destination } = failure;
        const legacyOpen = Boolean(fields?.action === 'open' && fields?.key &&
            (records.find(r => r.key === fields.key)?.legacy || /旧版或未知规则/.test(prevFailure.message || '')));
        failure = null;
        if (context === 'generation') {
            if (prevFailure.stalled && fields && fields.action && fields.action !== 'retry') {
                job = null;
                command({ action: 'abort-generation', silent: true }).catch(() => { }).finally(() => begin(fields, destination));
                return;
            }
            render();
            command({ action: 'retry', fallback: fields }).catch(error => {
                if (job) {
                    jobFailure(job, error.message, context);
                } else {
                    failure = { message: error.message || prevFailure.message, context, fields, destination: destination || 'map' };
                    render();
                }
            });
        }
        else if (legacyOpen) {
            job = null;
            begin({ action: 'resimulate', key: fields.key }, destination);
        }
        else {
            job = null;
            begin(fields, destination);
        }
    });
    /* ---------- 自定义存档位置（桌面原生存储管理） ---------- */
    let storageInfo = null;
    let storageInspect = null;
    let storageBusy = false;
    let storageStale = false;
    const leaveStorage = () => {
        storageBusy = true;
        updateStorageControls();
        if (typeof window.__modVanilla === 'function') {
            Promise.resolve(window.__modVanilla()).catch(err => {
                storageBusy = false;
                updateStorageControls();
                setStorageStatus('重新加载失败：' + (err instanceof Error ? err.message : String(err)), 'err');
            });
        }
        else location.replace(new URL('./',document.baseURI).href);
    };
    window.addEventListener('storage', event => {
        if (event.key === 'planet-storage-generation') {
            storageStale = true;
            updateStorageControls();
            if ($('storageDlg')?.open)
                setStorageStatus('其他窗口已更换存档目录。当前页面已停止写入，请先关闭此窗口并备份当前世界，再重新打开游戏。', 'err');
            toast('其他窗口已更换存档目录。当前页面已停止写入，请先备份打开的世界，再返回原版。');
        }
    });
    let storageInspectSeq = 0;
    let storageInspectTimer = 0;
    let storageModeTouched = false;
    const fmtStorageBytes = n => {
        if (!Number.isFinite(n) || n <= 0)
            return '0 B';
        if (n < 1024)
            return Math.round(n) + ' B';
        if (n < 1024 * 1024)
            return (n / 1024).toFixed(1) + ' KB';
        if (n < 1024 * 1024 * 1024)
            return (n / (1024 * 1024)).toFixed(1) + ' MB';
        return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    };
    function shortStoragePath(dir) {
        if (!dir)
            return '';
        if (dir.length <= 28)
            return dir;
        const sep = dir.includes('\\') ? '\\' : '/';
        const parts = dir.split(/[\\/]+/).filter(Boolean);
        if (parts.length >= 3)
            return parts[0] + sep + '…' + sep + parts[parts.length - 1];
        return '…' + dir.slice(-24);
    }
    function updateStorageBar() {
        const bar = $('storageBar');
        const note = $('storagePathNote');
        const act = $('storageActLabel');
        if (!bar || !note || !act)
            return;
        if (!storageInfo) {
            bar.dataset.custom = '0';
            note.textContent = android ? '应用私有目录' : '浏览器本地存储';
            act.textContent = '说明';
            bar.title = '查看存档保存位置说明';
            return;
        }
        bar.dataset.custom = storageInfo.isCustom ? '1' : '0';
        const sizeText = storageInfo.stats?.bytes > 0 ? ' · ' + fmtStorageBytes(storageInfo.stats.bytes) : '';
        note.textContent = (storageInfo.isCustom ? shortStoragePath(storageInfo.currentDir) : '默认位置') + sizeText;
        act.textContent = storageInfo.locked ? '查看' : '更改';
        bar.title = '当前存档目录：' + storageInfo.currentDir;
        const footNote = document.querySelector('.ob-foot .note');
        if (footNote)
            footNote.textContent = '世界保存在本机存档文件夹，换端口或升级版本均保留；可在上方「存档位置」自由更改目录。';
    }
    async function refreshStorageInfo() {
        if (android) {
            storageInfo = null;
            updateStorageBar();
            return null;
        }
        try {
            const res = await fetch('/__planet_data__/location', { cache: 'no-store' });
            if (!res.ok)
                throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (!data || typeof data.currentDir !== 'string' || !data.currentDir)
                throw new Error('empty');
            storageInfo = data;
        }
        catch (_) {
            storageInfo = null;
        }
        updateStorageBar();
        return storageInfo;
    }
    function selectedStorageMode() {
        return document.querySelector('input[name="stMode"]:checked')?.value || 'migrate';
    }
    function setStorageMode(val) {
        const radio = document.querySelector(`input[name="stMode"][value="${val}"]`);
        if (radio)
            radio.checked = true;
        updateStorageControls();
    }
    function setStorageStatus(msg, tone) {
        const box = $('stStatus');
        if (!box)
            return;
        box.hidden = !msg;
        box.textContent = msg || '';
        box.dataset.tone = tone || 'info';
    }
    function updateStorageControls() {
        const modeVal = selectedStorageMode();
        const cleanupWrap = $('stCleanupWrap');
        if (cleanupWrap)
            cleanupWrap.hidden = modeVal !== 'migrate';
        const applyBtn = $('stApplyBtn');
        const pickBtn = $('stPickBtn');
        const openBtn = $('stOpenBtn');
        const resetBtn = $('stResetBtn');
        const cancelBtn = $('stCancelBtn');
        const closeBtn = $('stClose');
        const input = $('stTargetInput');
        const cleanupChk = $('stCleanupOld');
        const nativeOk = Boolean(storageInfo);
        const locked = Boolean(storageInfo?.locked);
        const writeLocked = storageBusy || storageStale || locked;
        if (applyBtn) {
            applyBtn.hidden = !nativeOk || locked;
            const inspectOk = Boolean(storageInspect && storageInspect.valid && !storageInspect.sameAsCurrent);
            const conflictMigrate = Boolean(storageInspect?.hasExistingData && modeVal === 'migrate');
            applyBtn.disabled = writeLocked || !nativeOk || !inspectOk || conflictMigrate;
        }
        if (pickBtn)
            pickBtn.disabled = writeLocked;
        if (openBtn)
            openBtn.disabled = storageBusy || !nativeOk;
        if (resetBtn) {
            resetBtn.hidden = !nativeOk || locked || !storageInfo.isCustom;
            resetBtn.disabled = storageBusy || storageStale;
        }
        if (cancelBtn)
            cancelBtn.disabled = storageBusy;
        if (closeBtn)
            closeBtn.disabled = storageBusy;
        if (input)
            input.disabled = writeLocked;
        if (cleanupChk)
            cleanupChk.disabled = writeLocked;
        for (const r of document.querySelectorAll('input[name="stMode"]'))
            r.disabled = writeLocked;
    }
    function renderStorageInspect() {
        const box = $('stInspectBox');
        if (!box)
            return;
        if (!storageInspect) {
            box.hidden = true;
            updateStorageControls();
            return;
        }
        box.hidden = false;
        if (!storageInspect.valid) {
            box.dataset.tone = 'err';
            box.textContent = storageInspect.error || '目标文件夹不可用';
            updateStorageControls();
            return;
        }
        if (storageInspect.sameAsCurrent) {
            box.dataset.tone = 'info';
            box.textContent = '这就是当前正在使用的存档文件夹，无需更改。';
            updateStorageControls();
            return;
        }
        if (storageInspect.hasExistingData) {
            const st = storageInspect.stats || {};
            const worldPart = st.worlds > 0 ? st.worlds + ' 颗世界、' : '';
            const infoText = `检测到目标文件夹内已有星球推演存档（${worldPart}${st.files || 0} 个文件，共 ${fmtStorageBytes(st.bytes || 0)}）。`;
            if (selectedStorageMode() === 'migrate') {
                box.dataset.tone = 'err';
                box.textContent = infoText + '为防止覆盖原有存档，不能把当前数据直接迁移进非空存档目录；请改选下方「直接切换」读取它，或另选一个空文件夹。';
            }
            else {
                box.dataset.tone = 'info';
                box.textContent = infoText + '选择「直接切换」将保留原位置不动，立即读取该目录中的世界。';
            }
            updateStorageControls();
            return;
        }
        box.dataset.tone = 'ok';
        box.textContent = (storageInspect.exists ? '目标文件夹可用（当前无存档文件）' : '目标文件夹尚不存在，应用时将自动新建') + '，可安全迁移或切换。';
        updateStorageControls();
    }
    async function runStorageInspect(pathValue) {
        const trimmed = String(pathValue || '').trim();
        const mySeq = ++storageInspectSeq;
        if (!trimmed) {
            storageInspect = null;
            renderStorageInspect();
            return;
        }
        const box = $('stInspectBox');
        if (box) {
            box.hidden = false;
            box.dataset.tone = 'info';
            box.textContent = '正在检查目标文件夹权限与内容…';
        }
        try {
            const res = await fetch('/__planet_data__/location/inspect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: trimmed }),
            });
            if (mySeq !== storageInspectSeq)
                return;
            if (!res.ok)
                throw new Error(await res.text() || ('检查失败（HTTP ' + res.status + '）'));
            const data = await res.json();
            if (mySeq !== storageInspectSeq)
                return;
            storageInspect = data;
            if (data.valid && data.hasExistingData && !storageModeTouched)
                setStorageMode('switch');
            renderStorageInspect();
        }
        catch (err) {
            if (mySeq !== storageInspectSeq)
                return;
            storageInspect = { valid: false, error: err instanceof Error ? err.message : String(err) };
            renderStorageInspect();
        }
    }
    function renderStorageDialogBody() {
        const browserOnly = $('stBrowserOnly');
        const nativePane = $('stNativePane');
        if (!storageInfo) {
            browserOnly.hidden = false;
            nativePane.hidden = true;
            updateStorageControls();
            return;
        }
        browserOnly.hidden = true;
        nativePane.hidden = false;
        $('stCurrentDir').textContent = storageInfo.currentDir;
        const badge = $('stBadge');
        if (storageInfo.locked) {
            badge.textContent = '启动参数固定';
            badge.dataset.tone = 'locked';
        }
        else if (storageInfo.isCustom) {
            badge.textContent = '自定义位置';
            badge.dataset.tone = 'custom';
        }
        else {
            badge.textContent = '默认位置';
            badge.dataset.tone = 'default';
        }
        const st = storageInfo.stats || {};
        const worldText = st.worlds > 0 ? st.worlds + ' 颗世界 · ' : '';
        $('stStats').textContent = st.files > 0 ? `${worldText}${st.files} 个文件 · ${fmtStorageBytes(st.bytes || 0)}` : '当前目录暂无存档文件';
        const lockNote = $('stLockNote');
        if (storageInfo.locked) {
            lockNote.hidden = false;
            lockNote.textContent = `当前存档位置已由${storageInfo.lockReason}固定，如需在界面里自由更改，请取消该环境变量或启动参数后重启程序。`;
        }
        else {
            lockNote.hidden = true;
        }
        $('stChangeSec').hidden = Boolean(storageInfo.locked);
        $('stPickBtn').hidden = !storageInfo.canPickFolder;
        $('stOpenBtn').hidden = !storageInfo.canOpenFolder;
        updateStorageControls();
    }
    async function openStorageDialog() {
        if (job || progress.active) {
            toast('请先等当前世界推演完成后再查看或更改存档位置。');
            return;
        }
        const dlg = $('storageDlg');
        if (!dlg)
            return;
        storageInspect = null;
        storageModeTouched = false;
        if (storageStale)
            setStorageStatus('其他窗口已更换存档目录。当前页面已停止写入，请先关闭此窗口并备份当前世界，再重新打开游戏。', 'err');
        else
            setStorageStatus('');
        $('stTargetInput').value = '';
        $('stCleanupOld').checked = false;
        setStorageMode('migrate');
        renderStorageInspect();
        renderStorageDialogBody();
        if (!dlg.open)
            dlg.showModal();
        await refreshStorageInfo();
        renderStorageDialogBody();
    }
    $('storageBar')?.addEventListener('click', () => openStorageDialog());
    $('stClose')?.addEventListener('click', () => { if (!storageBusy) $('storageDlg')?.close(); });
    $('stCancelBtn')?.addEventListener('click', () => { if (!storageBusy) $('storageDlg')?.close(); });
    $('storageDlg')?.addEventListener('cancel', event => { if (storageBusy) event.preventDefault(); });
    $('storageDlg')?.addEventListener('click', event => { if (event.target === $('storageDlg') && !storageBusy) $('storageDlg').close(); });
    $('stOpenBtn')?.addEventListener('click', async () => {
        if (storageBusy || !storageInfo)
            return;
        try {
            const res = await fetch('/__planet_data__/location/open', { method: 'POST' });
            if (!res.ok)
                throw new Error((await res.text()).trim() || '无法打开文件夹');
        }
        catch (err) {
            setStorageStatus('打开文件夹失败：' + (err instanceof Error ? err.message : String(err)), 'err');
        }
    });
    $('stPickBtn')?.addEventListener('click', async () => {
        if (storageBusy || storageStale || !storageInfo || storageInfo.locked)
            return;
        const btn = $('stPickBtn');
        const oldLabel = btn.textContent;
        storageBusy = true;
        btn.textContent = '等待选择…';
        setStorageStatus('');
        updateStorageControls();
        try {
            const res = await fetch('/__planet_data__/location/pick', { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok)
                throw new Error(data.error || ('打开文件夹选择器失败（HTTP ' + res.status + '）'));
            if (data.supported === false) {
                setStorageStatus('当前系统未安装图形文件夹选择工具，请直接将目标文件夹的完整路径粘贴到输入框中。', 'info');
            }
            else if (!data.cancelled && data.path) {
                $('stTargetInput').value = data.path;
                storageModeTouched = false;
                storageBusy = false;
                updateStorageControls();
                await runStorageInspect(data.path);
                return;
            }
        }
        catch (err) {
            setStorageStatus('选择文件夹失败：' + (err instanceof Error ? err.message : String(err)), 'err');
        }
        finally {
            btn.textContent = oldLabel;
            storageBusy = false;
            updateStorageControls();
        }
    });
    $('stTargetInput')?.addEventListener('input', event => {
        clearTimeout(storageInspectTimer);
        storageModeTouched = false;
        setStorageStatus('');
        const val = event.target.value;
        storageInspectTimer = setTimeout(() => runStorageInspect(val), 350);
    });
    for (const r of document.querySelectorAll('input[name="stMode"]')) {
        r.addEventListener('change', () => {
            storageModeTouched = true;
            renderStorageInspect();
        });
    }
    $('stResetBtn')?.addEventListener('click', () => {
        if (storageBusy || storageStale || !storageInfo?.defaultDir)
            return;
        $('stTargetInput').value = storageInfo.defaultDir;
        storageModeTouched = false;
        setStorageStatus('已填入默认存档目录，请确认下方的「迁移」或「直接切换」方式后点击应用。', 'info');
        void runStorageInspect(storageInfo.defaultDir);
    });
    $('stApplyBtn')?.addEventListener('click', async () => {
        if (storageBusy || storageStale || !storageInfo || storageInfo.locked)
            return;
        if (job || progress.active) {
            setStorageStatus('请先等当前世界推演完成后再更换存档位置。', 'err');
            return;
        }
        const targetPath = $('stTargetInput').value.trim();
        if (!targetPath)
            return;
        const modeVal = selectedStorageMode();
        const cleanupOld = modeVal === 'migrate' && Boolean($('stCleanupOld')?.checked);
        storageBusy = true;
        updateStorageControls();
        setStorageStatus(modeVal === 'migrate' ? '正在复制并逐文件校验存档，请勿关闭页面…' : '正在切换存档目录…', 'info');
        try {
            const change = async () => {
                const current = await fetch('/__planet_data__/location', {cache:'no-store'});
                if (!current.ok || (await current.json()).currentDir !== storageInfo.currentDir)
                    throw Error('目录已被其他窗口更改，请重新打开游戏');
                if (modeVal === 'migrate') {
                    const repo = engine.contentWindow.WorldRepository;
                    try {
                        if (!await repo.detectNative()) throw Error('暂时无法访问原存档目录，请重新打开游戏');
                        await repo.resumePackImports();
                        await repo.assertWritable();
                    } catch (err) {
                        throw Error('请先完成存档导入恢复，再搬迁目录。' + (err?.message || String(err)));
                    }
                }
                const generation = crypto.randomUUID?.() || String(Date.now());
                // 先确认通知通道可写，防止迁移后旧标签仍通过原代次保存。
                localStorage.setItem('planet-storage-probe', generation);
                const response = await fetch('/__planet_data__/location/set', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: targetPath, mode: modeVal, cleanupOld }),
                });
                if (response.ok) localStorage.setItem('planet-storage-generation', generation);
                return response;
            };
            const lockedChange = async () => {
                // 引擎初始化也会申请目录锁，必须在进入独占区前完成。
                if (modeVal === 'migrate' || !navigator.locks) await ensureEngine();
                if (navigator.locks) return navigator.locks.request('planet-storage', change);
                const repository = engine.contentWindow.WorldRepository;
                if (!repository?.withStorageLease) throw Error('无法锁定存储目录，请重新打开游戏');
                return repository.withStorageLease(change);
            };
            const res = await lockedChange();
            if (!res.ok)
                throw new Error((await res.text()).trim() || ('操作失败（HTTP ' + res.status + '）'));
            const result = await res.json();
            if (result.location)
                storageInfo = result.location;
            updateStorageBar();
            const summary = modeVal === 'migrate'
                ? `已完成迁移（复制 ${result.copiedFiles || 0} 个文件，共 ${fmtStorageBytes(result.copiedBytes || 0)}；${result.cleanedOld ? '已清理旧目录备份' : (result.keptBackup ? '原目录保留为备份' : '无需搬运')}）`
                : '已切换至目标存档文件夹';
            const warnPart = result.cleanupWarn ? '；提示：' + result.cleanupWarn : '';
            setStorageStatus(summary + warnPart + '，正在重新加载世界列表…', 'info');
            leaveStorage();
        }
        catch (err) {
            storageBusy = false;
            updateStorageControls();
            setStorageStatus('更换存档位置失败：' + (err instanceof Error ? err.message : String(err)), 'err');
        }
    });

    /* 开场：标题逐字、操作台逐块 */
    document.querySelectorAll('.way').forEach((s, i) => s.style.setProperty('--i', String(i)));
    document.querySelectorAll('.ob-facts > div').forEach((s, i) => s.style.setProperty('--i', String(i)));
    document.addEventListener('visibilitychange', () => { render(); syncBootClock(); });
    addEventListener('resize', oncePerFrame(fitName));
    if (document.fonts)
        document.fonts.ready.then(fitName);
    document.querySelectorAll('.rail').forEach((s, i) => s.style.setProperty('--i', String(i)));
    setTimeout(() => { shell.dataset.intro = 'done'; }, reduced || android ? 0 : 1000);
    /* 首页安静地连上本机存档，不触发推演 */
    void refreshStorageInfo();
    if (motion.preload) setTimeout(ensureEngine, motion.preload);
    else ensureEngine();
    render();
})();

if (window.AndroidDownload?.isCameraBarEnabled && window.AndroidDownload?.setCameraBarEnabled) {
    const bar = document.createElement('button');
    bar.id = 'cameraBar';
    bar.className = 'theme-btn';
    bar.type = 'button';
    bar.title = '开启后在摄像头一侧留出黑边';
    document.querySelector('.ob-top-r [data-theme-toggle]').before(bar);
    function showCameraMode() {
        const enabled = window.AndroidDownload.isCameraBarEnabled();
        bar.setAttribute('aria-pressed', String(enabled));
        bar.textContent = enabled ? '摄像头条 · 开' : '摄像头条 · 关';
    }
    bar.onclick = () => {
        window.AndroidDownload.setCameraBarEnabled(bar.getAttribute('aria-pressed') !== 'true');
        showCameraMode();
    };
    showCameraMode();
}
