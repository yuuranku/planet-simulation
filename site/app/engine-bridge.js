(() => {
    'use strict';
    if (window.parent === window)
        return;
    const channel = 'daylight-atlas';
    const byId = id => document.getElementById(id);
    const send = (type, fields = {}) => parent.postMessage({ channel, type, ...fields }, location.origin);
    const topics = new Map(Object.entries({
        geo: 'terrain compo koppen biome soil basin agri habit veg resources magic',
        human: 'pop species culture language religion country govern system province dejure poi heritage trade',
        season: 'sprecip stemp smonsoon scurrent ocean',
        plates: 'plates geology hazard',
    }).flatMap(([tab, keys]) => keys.split(' ').map(key => [key, tab])));
    const steps = new Set('outline terrain water magic country province roads culture language religion check history'.split(' '));
    let initialized = false;
    let lastWorldData = null;
    let lastWorldState = null;
    let lastWorldName = '';
    let lastWorldKey = '';
    let lastPlanet = null;
    let lastProgress = '';
    let lastMode = '';
    let editorView = null;
    let generationError = '';
    let importDialog;
    let importCommand;
    let commandQueue = Promise.resolve();
    function summary(record) {
        const { key, name, updated, thumb, summary, builtin } = record;
        let theme = null;
        const snapshot = record.state?.modSnapshot;
        if (snapshot?.length) {
            try { theme = window.ModManifest.pick(window.ModManifest.restore(snapshot),'ui'); }
            catch { /* Keep incompatible worlds visible in the library. */ }
        }
        const code = record.state?.codeMount;
        const mods = [snapshot,code?.packages].flatMap(list => Array.isArray(list) ? list.map(m=>m?.id+'@'+m?.version) : []);
        const legacy = !(builtin || (record.engineVersion === Config.VERSION && record.rulesVersion === window.HumanRules?.VERSION));
        return { key, name, updated, thumb, summary, builtin, legacy, theme, mods, code:!!code, recovery:!!window.WorldRepository?.pendingLayout?.(key),seed:record.state?.seed };
    }
    function publishWorlds() {
        send('worlds', { worlds: WorldStore.list().map(summary) });
    }
    // 按默认地形风格补渲的星球纹理到了：把首页星球换上
    window.addEventListener('planet-map-view', () => {
        send('map-view', { hash: location.hash, topicKey: app.topic(), season: app.season, basinMode: app.basinMode });
        if (initialized) publishControls();
    });
    window.addEventListener('planet-rolls', () => { if (initialized)
        publishControls(); });
    window.addEventListener('planet-season-overlays', () => { if (initialized)
        publishControls(); });
    window.addEventListener('planet-texture', () => { if (initialized && byId('progress').hidden)
        publishCurrentWorld(); });
    function clearCachedWorld() {
        if (app.data) return;
        lastWorldData = null;
        lastWorldState = null;
        lastWorldName = '';
        lastWorldKey = '';
        lastPlanet = null;
        send('world-cleared');
    }
    function publishCurrentWorld(force = false) {
        if (app.importReadOnly || app.importStatus?.active || !app.data || !app.state || !byId('progress').hidden || Studio.isOpen && !Studio._S().follow)
            return;
        const name = byId('worldName').textContent;
        const key = app.state === lastWorldState ? lastWorldKey : Config.encode(app.state);
        const planet = app.planetData === app.data ? app.planetCanvas : null;
        if (!force && lastWorldData === app.data && name === lastWorldName && key === lastWorldKey && planet === lastPlanet)
            return;
        lastPlanet = planet;
        lastWorldData = app.data;
        lastWorldState = app.state;
        lastWorldName = name;
        lastWorldKey = key;
        const stats = app.data.stats;
        let preview = '';
        try {
            // 首页星球只用按默认地形风格渲染的那张纹理：别的地图风格里海不是蓝的，会分不出陆海、丢掉海岸线
            const c = planet;
            if (c && c.width) {
                const t = document.createElement('canvas');
                t.width = 720;
                t.height = 360;
                t.getContext('2d').drawImage(c, 0, 0, 720, 360);
                preview = t.toDataURL('image/jpeg', .78);
                t.width = 0;
            }
        }
        catch (_) { }
        // 只随总览纹理发送地貌网格，不让它进入工具栏的高频状态消息。
        const field = app.data.magic;
        const realms = preview && app.state.magic?.terrain && field?.regions ?
            { key, cW: field.cW, cH: field.cH, regions: field.regions } : null;
        let theme = null;
        try { theme = app.state.modSnapshot?.length ? window.ModManifest.pick(window.ModManifest.restore(app.state.modSnapshot),'ui') : null; }
        catch (err) { console.warn('无法读取模组主题', err); }
        send('world', { importCommand, world: { preview, realms, key, name, theme, usesEarthBase: app.isBuiltinEarth(), builtin: app.isBuiltinEarth() && !app.state.codeMount, summary: byId('worldStats').textContent, seed: app.state.seed,
                width: app.data.W, height: app.data.H, countries: stats.countries, provinces: stats.provinces,
                settlements: stats.settlements, population: stats.population } });
    }
    // 抽屉里的工具、历史专题与编辑步骤状态，镜像自引擎原生控件
    let lastControls = '';
    let controlsFrame = 0;
    const historyButtons = () => [...document.querySelectorAll('#tlLayer button[data-l]')];
    function readControls() {
        const tools = {};
        for (const b of document.querySelectorAll('#rail .rail-btn[data-tool]'))
            tools[b.dataset.tool] = b.classList.contains('on');
        tools.style = !byId('stylePanel')?.hidden;
        tools.info = !byId('infoPanel')?.hidden;
        tools.layers = !byId('layerPanel')?.hidden;
        tools.globe = !byId('globeWrap')?.hidden;
        const deep = DeepMap.summary();
        const layers = historyButtons().filter(b => !deep || deep.historyTopics.includes(b.dataset.l)).map((b, i) => ({
            key: b.dataset.l, number: i + 1, label: b.textContent.trim(), title: b.title, on: b.classList.contains('on')
        }));
        const htools = {};
        for (const id of deep ? ['tlPowerBtn', 'tlWar', 'tlRiverBtn', 'tlPeople'] : ['tlPowerBtn', 'tlWar', 'tlRiverBtn', 'tlPeople', 'tlRows', 'tlPrefix'])
            htools[id] = !!byId(id)?.classList.contains('on');
        const strips = Studio.isOpen ? Object.fromEntries([...steps].map(k => [k, Studio.stepStatus(k)])) : {};
        const compo = app && app.aux ? { hum: app.aux.hum || 'country', humA: +app.aux.humA || 0 } : null;
        let rolls = null;
        try {
            rolls = byId('progress').hidden && app.rollStates ? app.rollStates() : null;
        }
        catch (_) { }
        return { tools, spaces: DeepMap.spaces(), deep, history: { layers, tools: htools }, strips, compo, rolls, magic: app.magic || null, distribution: app.tradePanel?.() ? {topic:'trade', ...app.tradePanel(), caption:app.tradePanel().year+' 年'} : app.distributionPanel?.() ?? null, seasonOverlays: app.seasonOverlays() };
    }
    // 历史与地图里的右侧详情栏同一时间只开一块：新打开的那块留下，其余按各自的关闭键收起
    const dockSel = '.tl-power, .tl-city, .tl-feedall, .tl-focus';
    let dockOpen = new Set();
    function settleDock() {
        const open = [...document.querySelectorAll(dockSel)].filter(el => !el.hidden && el.getClientRects().length > 0);
        const fresh = open.filter(el => !dockOpen.has(el));
        if (fresh.length) {
            const keep = fresh[fresh.length - 1];
            for (const el of open) {
                if (el === keep)
                    continue;
                const x = el.querySelector('[data-military-close], [data-close], :scope > header .x, button[aria-label="关闭"], .tf-x, button.x');
                if (x)
                    x.click();
                else
                    el.hidden = true;
            }
        }
        dockOpen = new Set([...document.querySelectorAll(dockSel)].filter(el => !el.hidden && el.getClientRects().length > 0));
    }
    function publishControls() {
        if (controlsFrame)
            return;
        controlsFrame = requestAnimationFrame(() => {
            controlsFrame = 0;
            const controls = readControls();
            const serial = JSON.stringify(controls);
            if (serial !== lastControls) {
                lastControls = serial;
                send('controls', { controls });
            }
        });
    }
    async function publishHomeInfo() {
        try {
            window.Home?.renderHome();
        }
        catch (_) { }
        try {
            await window.RelLib?.load?.();
        }
        catch (_) { }
        sendHomeInfo(!!window.Studio?.hasDrafts);
    }
    let lastDrafts = false;
    function sendHomeInfo(drafts) {
        lastDrafts = drafts;
        const text = id => (byId(id)?.textContent || '').trim();
        send('homeinfo', { info: {
                drafts,
                counts: { library: text('homeLibCount'), religions: text('homeRelCount'), species: text('homeSpeciesCount'), resources: text('homeResourceCount') },
            } });
    }
    window.addEventListener('storage', event => {
        if (event.key !== 'planet-creation-list-v1' && event.key !== null)
            return;
        if (event.storageArea !== window.localStorage)
            return;
        const drafts = !!window.Studio?.hasDrafts;
        if (drafts !== lastDrafts)
            sendHomeInfo(drafts);
    });
    // 库页与对话框以整页方式在首页展开；全部收起时通知外壳
    const sheetIds = ['libDesk', 'libPage', 'relPage', 'libModal', 'stModal'];
    let sheetOpen = false;
    function sheetVisible() { return sheetIds.some(id => byId(id)?.hidden === false); }
    let nestedLibrary=false;
    function watchSheet() {
        const nested=!byId('wizard').hidden && !!window.LibDesk?.isOpen();
        if (nested!==nestedLibrary) {
            nestedLibrary=nested;
            send('wizard-library',{open:nested});
        }
        if (!sheetOpen || sheetVisible())
            return;
        sheetOpen = false;
        send('sheet', { open: false });
    }
    async function openSheet(target, key) {
        app.leaveGlobe?.();
        if (target === 'library')
            await window.Home.showLibrary();
        else if (target === 'religions')
            await window.RelLib.show();
        else if (target === 'species')
            window.SpeciesLib.show();
        else if (target === 'resources')
            window.ResourceLib.show();
        else if (target === 'notes')
            byId('homeNotes').click();
        else if (target === 'drafts')
            window.Studio.startDialog(true);
        else if (target === 'settings')
            recordCard(key).querySelector('[data-settings]').click();
        else
            throw new Error('未知页面。');
        sheetOpen = true;
        setTimeout(watchSheet, 60);
    }
    function recordCard(key) {
        window.Home.renderHome();
        const matches = [...document.querySelectorAll('#homeSaved [data-fileinfo]')].filter(el => el.dataset.fileinfo === key).map(el => el.closest('.wcard')).filter(Boolean);
        const card = matches.find(c => !c.querySelector('.old-ver, [data-old-ver]')) || matches[0];
        if (!card)
            throw new Error('找不到这个世界的存档。');
        return card;
    }
    function recordAction(op, key) {
        if (window.BuiltinEarth.matches(key) && op === 'delete')
            throw new Error('默认地球固定保留。');
        if (op === 'recover') return app.retryWorldLayouts(key);
        if (op === 'profile') {
            const record = WorldStore.list().find(row=>row.key===key);
            if (!record?.state) throw Error('找不到本机世界');
            return NativeMods.exportWorldProfile(record.state);
        }
        const card = recordCard(key);
        if (op === 'export')
            card.querySelector('[data-export]').click();
        else if (op === 'delete')
            card.querySelector('[data-delete]').click();
        else if (op === 'rename')
            card.querySelector('[data-wname]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        else
            throw new Error('未知操作。');
        setTimeout(publishWorlds, 120);
    }
    function useTool(tool) {
        if (!app.data)
            throw new Error('请先创建或打开一个世界。');
        if (tool !== 'globe')
            app.leaveGlobe?.();
        if (tool === 'layers') {
            byId('layerBtn').click();
            publishControls();
            return;
        }
        const b = document.querySelector('#rail .rail-btn[data-tool="' + tool + '"]');
        if (!b)
            throw new Error('找不到这个工具。');
        b.click();
        publishControls();
    }
    function worldAct(act) {
        if (!app.data)
            throw new Error('请先创建或打开一个世界。');
        const b = document.querySelector('#menu [data-act="' + act + '"]');
        if (!b)
            throw new Error('找不到这个操作。');
        b.click();
    }
    function press(target, key) {
        if (target === 'magic' && app.data?.magic && app.topic() === 'magic')
            app.magicCommand(key);
        else if (target === 'deep') {
            app.leaveGlobe?.();
            DeepMap.action(key);
        }
        else if (target === 'hlayer')
            historyButtons().find(b => b.dataset.l === key)?.click();
        else if (target === 'htool' && ['tlPowerBtn', 'tlWar', 'tlRiverBtn', 'tlPeople', 'tlRows', 'tlPrefix'].includes(key))
            byId(key)?.click();
        else if (target === 'basin-mode' && app.data && app.topic() === 'basin')
            app.setGeoView('basinMode', key);
        else if (target === 'distribution' && app.data && (app.topic() === 'species' || app.topic() === 'resources' || app.topic() === 'trade'))
            app.setDistribution(key);
        else if (target === 'season-overlay' && app.data && app.tab === 'season')
            app.toggleSeasonOverlay(key);
        publishControls();
    }
    function getMode() {
        return Studio.isOpen ? 'edit' : Timeline.on ? 'history' : 'map';
    }
    function publishMode() {
        const mode = getMode();
        const editor = mode === 'edit' ? Studio._S() : null;
        const step = editor?.magicOpen ? 'magic' : editor?.step === 'people' ? editor.sub : editor?.step;
        const draft = editor && !editor.follow ? { name: editor.doc.name, seed: editor.doc.seed } : null;
        const state = { mode, step, draft, topicKey: app.topic(), season: app.season, overview: document.body.classList.contains('atlas-overview') };
        document.documentElement.dataset.shellMode = mode;
        const serial = JSON.stringify(state);
        if (serial !== lastMode) {
            lastMode = serial;
            send('mode', state);
        }
    }
    function publishProgress() {
        const active = !byId('progress').hidden;
        const failed = active && byId('generationErrorActions') && !byId('generationErrorActions').hidden;
        const stage = active ? byId('progStage').textContent : '';
        const percent = active ? parseInt(byId('progBar').style.width, 10) || 0 : 0;
        const task = app.importStatus;
        const state = {active: !!task?.active || active && !failed, stage: task?.active && (!active || failed) ? task.stage : stage, percent, importCommand};
        const serial = JSON.stringify(state);
        if (lastProgress !== serial) {
            lastProgress = serial;
            send('progress', state);
        }
        const error = failed ? byId('progNote').textContent || '推演失败' : '';
        if (!importCommand && error && error !== generationError) {
            send('error', { message: error, context: 'generation' });
        }
        generationError = error;
        if (!active && !importCommand) publishCurrentWorld();
    }
    // The native lineage chart paints its chrome as pixels, outside the CSS cascade; its colours follow the current theme.
    const chartTokens = { '#e4ddc8': '--raised', '#f4f1ea': '--console', '#7a6e58': '--type',
        '#2e2a26': '--type', '#6b5a48': '--secondary', '#8b7f70': '--muted', '#8b96a0': '--muted' };
    let chartColors = null;
    const chartColor = value => {
        if (!chartColors) {
            const root = getComputedStyle(document.documentElement);
            chartColors = new Map(Object.entries(chartTokens).map(([hex, token]) => [hex, root.getPropertyValue(token).trim()]));
        }
        return chartColors.get(value) || value;
    };
    function themeTimelineCharts() {
        const proto = CanvasRenderingContext2D.prototype;
        const font = Object.getOwnPropertyDescriptor(proto, 'font');
        const fill = Object.getOwnPropertyDescriptor(proto, 'fillStyle');
        const ctx = byId('tlRowsCv').getContext('2d');
        Object.defineProperties(ctx, {
            font: {
                get() { return font.get.call(this); },
                set(value) { font.set.call(this, String(value).replace(/([\d.]+)px/, (_, size) => Math.max(13, Number(size)) + 'px')); }
            },
            fillStyle: {
                get() { return fill.get.call(this); },
                set(value) { fill.set.call(this, chartColor(value)); }
            }
        });
    }
    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
        chartColors = null;
        // 画布上的时间轴与脉络图按新配色重画
        window.dispatchEvent(new Event('resize'));
        try {
            window.Timeline?.redraw?.();
        }
        catch (_) { }
    }
    try {
        applyTheme(localStorage.getItem('atlas-theme'));
    }
    catch (_) { }
    // The engine only builds its controls after its IndexedDB and library reads finish.
    function initialize() {
        if (initialized || typeof byId('homeCreate')?.onclick !== 'function')
            return;
        initialized = true;
        bootObserver.disconnect();
        themeTimelineCharts();
        app.onDeepChange = publishControls;
        app.onWorldCleared = clearCachedWorld;
        window.addEventListener('world-import-state', () => {
            publishProgress();
            if (!app.importStatus?.active) {
                publishWorlds();
                if (app.importStatus?.error && importCommand) send('import-failed',{importCommand,message:app.importStatus.error,readOnly:!!app.importReadOnly});
                else publishCurrentWorld(true);
                importCommand = undefined;
            }
        });
        const saveEarth = WorldStore.saveEarth;
        WorldStore.saveEarth = async (...args) => { const saved = await saveEarth(...args); publishWorlds(); publishCurrentWorld(); return saved; };
        const save = WorldStore.save;
        WorldStore.save = async (...args) => {
            await save(...args);
            publishWorlds();
            publishCurrentWorld();
        };
        window.addEventListener('planet-world-deleted', (event) => {
            const key = event?.detail?.key;
            if (key) send('world-deleted', { key });
            publishWorlds();
        });
        const changes = new MutationObserver(records => {
            if (records.some(r => r.target.id === 'edStrip')) publishControls();
            publishProgress();
            publishMode();
        });
        const textChanges = { childList: true, characterData: true, subtree: true };
        for (const id of ['progStage', 'progNote', 'worldName', 'worldStats', 'legendTitle', 'edStrip'])
            changes.observe(byId(id), textChanges);
        byId('stModal') && changes.observe(byId('stModal'), { attributes:true, attributeFilter:['hidden'] });
        for (const id of ['progress', 'progBar'])
            changes.observe(byId(id), { attributes: true, attributeFilter: ['hidden', 'style'] });
        changes.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        byId('stName')?.addEventListener('change', publishMode);
        const errors = new MutationObserver(() => {
            const message = byId('toast').textContent;
            if (!importCommand && !byId('toast').hidden && /失败|无法导入|未能保存/.test(message)) {
                send('error', { message });
            }
        });
        errors.observe(byId('toast'), textChanges);
        // 平移、悬停时地图上的提示框与标签层每帧都会改 hidden / class：合并到下一帧处理一次；
        // 只有详情栏本身开合时才去量布局（getClientRects 会强制重排）
        let controlFrame = 0, dockDirty = false;
        const controlChanges = new MutationObserver(records => {
            if (!dockDirty)
                for (const r of records) {
                    const t = r.target;
                    if (t.nodeType === 1 && (t.matches(dockSel) || t.closest(dockSel))) {
                        dockDirty = true;
                        break;
                    }
                }
            if (controlFrame)
                return;
            controlFrame = requestAnimationFrame(() => { controlFrame = 0; if (dockDirty) {
                dockDirty = false;
                settleDock();
            } publishControls(); watchSheet(); });
        });
        controlChanges.observe(document.body, { attributes: true, attributeFilter: ['class', 'hidden'], subtree: true });
        byId('wizClose').addEventListener('click', () => send('cancel', { action: 'create' }));
        send('ready');
        app.onNotice = message => send('notice', {message});
        if (app.pendingNotice) {
            app.onNotice(app.pendingNotice);
            delete app.pendingNotice;
        }
        publishWorlds();
        publishProgress();
        publishMode();
        publishControls();
    }
    function checkBoot() {
        const message = byId('toast')?.textContent || '';
        if (!initialized && message.startsWith('启动失败')) {
            bootObserver.disconnect();
            send('error', { message, context: 'boot' });
            return;
        }
        initialize();
    }
    const bootObserver = new MutationObserver(checkBoot);
    bootObserver.observe(byId('home'), { attributes: true, attributeFilter: ['hidden'] });
    bootObserver.observe(byId('toast'), { childList: true, subtree: true });
    // main.js 可能在本脚本加载前已经报告启动失败。
    checkBoot();
    const visibleToast = () => {
        const el = byId('toast');
        return el && !el.hidden ? (el.textContent || '').trim() : '';
    };
    async function leaveEditor() {
        if (!Studio.isOpen)
            return;
        const modalEl = byId('stModal');
        const editor = Studio._S();
        if (!byId('stBusy').hidden || !modalEl.hidden || editor.busy || editor.applying || editor.buildingHistory)
            throw new Error('请先完成当前编辑操作。');
        // 弹窗只负责让外层打开遮罩。真正的退出结果由保存、确认和关闭完成后的 Promise 决定。
        const prompt = open => send('editor-prompt', { open });
        const prompts = new MutationObserver(() => prompt(!modalEl.hidden));
        prompts.observe(modalEl, { attributes: true, attributeFilter: ['hidden'] });
        try {
            await Studio.exit();
            if (Studio.isOpen)
                throw new Error('已取消退出编辑。');
        }
        finally {
            prompts.disconnect();
            prompt(false);
        }
    }
    function chooseTopic(key, season) {
        if (key === 'magic' && !app.data?.magic) key = 'terrain';
        const tab = topics.get(key);
        if (!tab)
            throw new Error('找不到所选专题图。');
        if ((tab === 'season' || key === 'magic') && Number.isInteger(season) && season >= 0 && season < 4)
            app.season = season;
        app.setTopic(tab, key);
        if (tab === 'season' || key === 'magic')
            app.ui.refresh();
    }
    function chooseStep(step) {
        if (!steps.has(step))
            throw new Error('找不到所选编辑工具。');
        // 窗口关闭时 magicOpen 尚未复位，等异步操作结束后再同步一次实际工具。
        // 不让模态窗口占住指令队列，否则点在遮罩上的切换会在关闭后执行。
        const changing = Studio.chooseStep(step);
        if (changing) {
            changing.then(publishMode, error => {
                publishMode();
                send('error', { message: error instanceof Error ? error.message : String(error) });
            });
        }
    }
    function search(query) {
        const field = byId('q');
        field.value = query;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return query.trim() ? [...byId('results').querySelectorAll('button[data-i]')] : [];
    }
    async function changeMode({ mode, topicKey, step, season, overview = false }) {
        if (!['map', 'history', 'edit'].includes(mode))
            throw new Error('未知工作区。');
        if (mode === 'edit' && step && !Studio.isOpen)
            throw new Error('编辑已经结束，请重新进入编辑。');
        if (!app.data && !(mode === 'edit' && Studio.isOpen))
            throw new Error('请先创建或打开一个世界。');
        if (!byId('progress').hidden)
            throw new Error('请等本次推演完成。');
        if (!byId('wizard').hidden)
            throw new Error('请先完成或关闭创建向导。');
        if (mode === 'history' && !DeepMap.layer && app.data?.info?.hasHistory === false)
            throw new Error('这个世界按当前编辑生成，尚未推演历史。');
        if (mode !== 'edit' && Studio.isOpen && !Studio._S().follow)
            throw new Error('请先生成这个草稿的世界，或返回总览保存草稿。');
        if (mode !== 'edit')
            await leaveEditor();
        // 切回总览或进入编辑前无条件退出地底/海底（同步递增 token 中止异步加载防幽灵回弹），并关闭所有临时弹窗。
        if (overview || mode === 'edit') {
            DeepMap.surface();
            window.ExportStudio?.close?.();
            window.PoiUI?.closeAll?.();
            window.City?.close?.();
            const rollDlg = byId('rollDialog');
            if (rollDlg) rollDlg.hidden = true;
        }
        if (overview || mode !== 'map' || (topicKey && topicKey !== app.topic()))
            app.leaveGlobe?.();
        document.body.classList.toggle('atlas-overview', overview);
        if (overview || mode !== 'map')
            byId('layerPanel').hidden = true;
        if (mode !== 'history' && Timeline.on)
            Timeline.close(true);
        if (mode === 'map' && topicKey)
            chooseTopic(topicKey, season);
        if (mode === 'history' && !Timeline.on) {
            window.ExportStudio?.close?.();
            window.City?.close?.();
            // History may still be computing when the user leaves its rail.
            void Timeline.open().catch(error => send('error', { message: error.message }));
        }
        if (mode === 'edit') {
            if (!Studio.isOpen) {
                const map = app.map;
                map.stopMotion();
                map.detail?.menu?.(false);
                map.detail?.exit?.();
                map.terrain3d?.stop?.();
                const center = map.toGrid(map.vw / 2, map.vh / 2), scale = map.view.s;
                const modal = byId('stModal');
                const prompts = new MutationObserver(() => send('editor-prompt', { open: !modal.hidden }));
                prompts.observe(modal, { attributes: true, attributeFilter: ['hidden'] });
                try {
                    await Studio.editWorld(app.state, byId('worldName').textContent);
                }
                finally {
                    prompts.disconnect();
                    send('editor-prompt', { open: false });
                }
                editorView = Studio.isOpen && Studio._S().follow ? { data: app.data, center, scale } : null;
            }
            if (!Studio.isOpen)
                throw new Error('未进入编辑器，请查看地图中的提示。');
            if (step) {
                if (!byId('stModal').hidden || !byId('stBusy').hidden || Studio._S().busy)
                    throw new Error('请先完成当前编辑操作。');
                chooseStep(step);
            }
        }
        publishMode();
    }
    function requestImport(file) {
        if (file instanceof File) {
            const transfer = new DataTransfer();
            transfer.items.add(file);
            const input = byId('importFile');
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return;
        }
        if (!importDialog) {
            importDialog = document.createElement('dialog');
            importDialog.className = 'daylight-import';
            importDialog.innerHTML = '<form method="dialog"><h2>导入世界</h2><p>选择已导出的 .planet.zip 世界文件或完整世界数据包。</p><div><button class="btn ghost" value="cancel">取消</button><label class="btn primary">选择文件<input type="file" accept=".zip,application/zip" aria-label="选择世界文件"></label></div></form>';
            const picker = importDialog.querySelector('input');
            picker.addEventListener('change', () => {
                const file = picker.files[0];
                if (!file)
                    return;
                importDialog.close('file');
                requestImport(file);
                picker.value = '';
            });
            importDialog.addEventListener('close', () => {
                if (importDialog.returnValue !== 'file') {
                    send('cancel',{action:'import',importCommand});
                    importCommand = undefined;
                }
            });
            document.body.append(importDialog);
        }
        importDialog.returnValue = '';
        if (!importDialog.open)
            importDialog.showModal();
    }
    function editorPromptBlocks(action) {
        if (['theme', 'list', 'homeinfo', 'editor-layout', 'ui', 'abort-generation'].includes(action))
            return false;
        const modal = byId('stModal');
        return modal && !modal.hidden && !modal.querySelector('[data-start="cancel"]');
    }
    function closeSheets() {
        if (!sheetVisible())
            return;
        // 草稿列表属于首页。编辑对话框必须由自己的确认或取消处理器收尾。
        const modal = byId('stModal');
        if (modal && !modal.hidden) {
            const cancel = modal.querySelector('[data-start="cancel"]');
            if (!cancel) return;
            cancel.click();
        }
        try {
            window.LibNav?.(null);
        }
        catch (_) { }
        if(window.LibDesk?.isOpen()) window.LibDesk.close();
        for (const id of ['libPage', 'relPage', 'libModal'])
            if (byId(id))
                byId(id).hidden = true;
        sheetOpen = false;
    }
    async function handle(command) {
        const { action } = command;
        if (action === 'closeSheets') {
            closeSheets();
            return;
        }
        if (['open', 'resimulate', 'create', 'import', 'mode', 'overview', 'topic', 'step', 'dismiss'].includes(action))
            closeSheets();
        if (parent.__modExpired && ['open','resimulate','create','retry','roll'].includes(action)) throw Error('模组会话失效，请备份后返回原版重新启动');
        if (app.importReadOnly && (action === 'roll' || (action === 'mode' && command.mode === 'edit')))
            throw Error('当前地图只读，请重新打开存档后再编辑或重摇');
        if (app.importStatus?.active && ['open','resimulate','create','import','record','sheet','retry'].includes(action)) throw Error('请先等待世界导入完成');
        if (action === 'list') {
            publishWorlds();
            return;
        }
        if (action === 'theme') {
            applyTheme(command.theme);
            return;
        }
        if (action === 'key-action') {
            if (document.querySelector('dialog[open]') || document.body.classList.contains('city-open') ||
                Studio.isOpen || Timeline.on || app.map?.terrain3d?.active || app.map?.detail?.active ||
                !byId('globeWrap').hidden || !byId('wizard').hidden || sheetVisible())
                return;
            if (app.tool === 'inscribe' && window.Inscribe && window.Inscribe.handleShortcut(command.op))
                return;
            if (window.Evidence && window.Evidence.isOpen && window.Evidence.handleShortcut && window.Evidence.handleShortcut(command.op))
                return;
            return;
        }
        if (action === 'evidence-hidden') {
            if (window.Evidence)
                window.Evidence.setHidden(command.hidden);
            return;
        }
        if (action === 'evidence') {
            if (!app.data)
                throw new Error('请先创建或打开一个世界。');
            if (window.Evidence)
                window.Evidence.toggle(command.open);
            return;
        }
        if (action === 'anchor') {
            window.mapAnchor = { side: 'right', until: performance.now() + 900 };
            return;
        }
        if (action === 'editor-layout') {
            const view = editorView;
            editorView = null;
            if (view && app.data === view.data && Studio.isOpen && Studio._S().follow) {
                const map = app.map;
                window.mapAnchor = null;
                map.resize();
                map.view.s = view.scale;
                map.view.x = map.vw / 2 - view.center[0] * view.scale;
                map.view.y = map.vh / 2 - view.center[1] * view.scale;
                map.clamp();
                map.draw();
                map.scheduleFrame();
            }
            return;
        }
        if (action === 'ui') {
            document.documentElement.classList.toggle('ui-hidden', !!command.hidden);
            window.dispatchEvent(new Event('resize'));
            return;
        }
        if (action === 'homeinfo') {
            await publishHomeInfo();
            return;
        }
        if (action === 'sheet') {
            await leaveEditor();
            if (Timeline.on)
                Timeline.close(true);
            await openSheet(command.target, command.key);
            return;
        }
        if (action === 'record') {
            await recordAction(command.op, command.key);
            return;
        }
        if (action === 'tool') {
            useTool(command.tool);
            return;
        }
        if (action === 'roll') {
            if (!app.data)
                throw new Error('请先创建或打开一个世界。');
            if (!byId('progress').hidden)
                throw new Error('请等本次推演完成。');
            if (Studio.isOpen)
                throw new Error('请先退出编辑，再重摇专题图。');
            if (command.topicKey && command.topicKey !== app.topic())
                chooseTopic(command.topicKey);
            app.rollDialog(command.topicKey || app.topic());
            return;
        }
        if (action === 'compo') {
            if (!app.data)
                throw new Error('请先创建或打开一个世界。');
            app.setCompoOverlay?.(command);
            return;
        }
        if (action === 'act') {
            worldAct(command.act);
            return;
        }
        if (action === 'press') {
            press(command.target, command.key);
            return;
        }
        if (action === 'abort-generation') {
            app.abortGeneration?.(command.message, { silent: !!command.silent });
            clearCachedWorld();
            publishProgress();
            publishMode();
            return;
        }
        if (action === 'retry') {
            const retry = document.querySelector('#generationErrorActions:not([hidden]) button.primary');
            if (retry && !byId('progress').hidden) {
                retry.click();
                return;
            }
            // 看门狗触发或假死后引擎无失败按钮：先强杀重启推演线程，若有源指令则直接重演，避免死循环。
            app.abortGeneration?.('正在重启推演线程', { silent: true });
            clearCachedWorld();
            const fb = command.fallback;
            if (fb?.action === 'open' && fb.key && app.openWorldKey(fb.key)) {
                publishMode();
                return;
            }
            if (fb?.action === 'resimulate' && fb.key && app.resimulateWorldKey(fb.key)) {
                publishMode();
                return;
            }
            publishProgress();
            publishMode();
            throw new Error('当前没有待重试的推演，请重新选择世界。');
        }
        if (action === 'cancel') {
            if(window.LibDesk?.isOpen()) return window.LibDesk.close();
            if (importDialog?.open)
                importDialog.close('cancel');
            else if (!byId('wizard').hidden)
                byId('wizClose').click();
            else if (!Studio.isOpen && byId('progress').hidden)
                send('cancel', { action: 'create' });
            return;
        }
        if (action === 'dismiss') {
            // 外层放弃这次没跑完的推演（推演失败或超时后从首页回到总览）：收起失败卡与进度卡，必要时强杀卡死线程。
            const actions = byId('generationErrorActions');
            const stalledActive = !byId('progress').hidden && (!actions || actions.hidden);
            if (stalledActive && typeof app.abortGeneration === 'function')
                app.abortGeneration('已中止当前推演', { silent: true });
            if (actions)
                actions.hidden = true;
            byId('progress').hidden = true;
            byId('home').hidden = false;
            clearCachedWorld();
            publishProgress();
            publishMode();
            return;
        }
        if (action === 'overview')
            return changeMode({ mode: 'map', topicKey: 'terrain', overview: true });
        if (action === 'mode')
            return changeMode(command);
        if (action === 'topic')
            return changeMode({ ...command, mode: 'map' });
        if (action === 'step')
            return changeMode({ ...command, mode: 'edit' });
        if (action === 'layers' || action === 'export') {
            if (!app.data)
                throw new Error('请先创建或打开一个世界。');
            if (action === 'layers')
                byId('layerBtn').click();
            else
                document.querySelector('#menu [data-act="export"]').click();
            return;
        }
        if (action === 'search' || action === 'locate') {
            const query = typeof command.query === 'string' ? command.query : '';
            if (DeepMap.layer) {
                const results = DeepMap.search(query);
                if (action === 'search') send('results', { query, results: results.map(({name,kind}, index) => ({index,name,kind})) });
                else if (Number.isInteger(command.index) && results[command.index]) DeepMap.locateResult(results[command.index]);
                return;
            }
            const rows = search(query);
            if (action === 'search') {
                send('results', { query, results: rows.map((button, index) => ({
                        index, name: button.querySelector('span').textContent, kind: button.querySelector('small').textContent
                    })) });
            }
            else if (Number.isInteger(command.index)) {
                rows[command.index]?.click();
            }
            return;
        }
        if (action === 'zoom') {
            const id = { in: 'zin', out: 'zout', fit: 'zfit' }[command.direction];
            if (id && app.data)
                byId(id).click();
            return;
        }
        if (!['open', 'resimulate', 'create', 'import', 'suspend'].includes(action))
            throw new Error('未知工作台操作：' + action);
        if (!byId('progress').hidden && action !== 'suspend')
            throw new Error('请先完成当前推演。');
        await leaveEditor();
        app.leaveGlobe?.();
        if (Timeline.on)
            Timeline.close(true);
        if (action === 'open') {
            if (!app.openWorldKey(command.key))
                throw new Error(visibleToast() || '无法打开所选世界。');
        }
        else if (action === 'resimulate') {
            if (!app.resimulateWorldKey(command.key))
                throw new Error(visibleToast() || '无法按当前规则重新推演所选世界。');
        }
        else if (action === 'create') {
            await window.NativeMods?.ready;
            byId('homeCreate').click();
            if (command.source)
                byId('wizBody').querySelector(`[data-world-source="${command.source}"]`)?.click();
        }
        else if (action === 'import') {
            importCommand = command.requestId;
            requestImport(command.file);
        }
        publishMode();
    }
    window.addEventListener('message', event => {
        const command = event.data;
        if (event.origin !== location.origin || event.source !== parent || command?.channel !== channel || command.type !== 'command')
            return;
        if (!initialized) {
            if (command.requestId)
                send('error', { requestId: command.requestId, message: '引擎正在初始化，请稍候重试。' });
            return;
        }
        // 在排队前拒绝遮罩期间的操作，否则等待确认的命令完成后还会再跳一次。
        if (editorPromptBlocks(command.action)) {
            if (command.requestId !== undefined)
                send('error', { action: command.action, requestId: command.requestId, message: '请先完成或取消当前编辑。' });
            return;
        }
        commandQueue = commandQueue.then(async () => {
            await handle(command);
            if (command.requestId !== undefined)
                send('ack', { action: command.action, requestId: command.requestId });
        }).catch(error => {
            send('error', { message: error.message, action: command.action, requestId: command.requestId });
            lastMode = '';
            publishMode();
        });
    });
    window.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229 || event.repeat)
            return;
        if (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) {
            if (document.querySelector('dialog[open]') || !byId('wizard').hidden || sheetVisible())
                return;
            event.preventDefault();
            send('shortcut', { key: 'search' });
        }
        else if (event.key === 'Escape') {
            if (event.defaultPrevented || document.querySelector('dialog[open]'))
                return;
            const closeDrafts = byId('stModal')?.querySelector('[data-start="cancel"]');
            if (closeDrafts && !byId('stModal').hidden) {
                event.preventDefault();
                closeDrafts.click();
                return;
            }
            const wizard = byId('wizard');
            const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
            if (!wizard.hidden && wizard.contains(top)) {
                byId('wizClose').click();
                event.preventDefault();
                return;
            }
            const rollDlg = byId('rollDialog');
            if (rollDlg && !rollDlg.hidden) {
                rollDlg.hidden = true;
                event.preventDefault();
                return;
            }
            send('shortcut', { key: 'escape' });
        }
    });
})();
