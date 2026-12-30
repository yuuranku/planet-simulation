declare const WorldAtlasCityMap: any;
declare const WorldAtlasCityEra: any;
declare const WorldAtlasCityCharacter: any;
declare const WorldAtlasCityLayouts: any;
interface Window {
    cityAppReady?: boolean;
    cityMap?: { render?: unknown };
}
(() => {
    'use strict';
    const byId = (id: string): any => document.getElementById(id);
    const select = byId('city-select'), status = byId('app-status');
    const payloads: Map<any, any> = new Map(), sources: Map<any, any> = new Map();
    const eraSelect: HTMLSelectElement = byId('era-select'), cultureSelect: HTMLSelectElement = byId('culture-select');
    // Building cultures follow the generator's own architecture families; each
    // borrows its naming library from the example that carries that culture.
    const CULTURES: any[] = [
        { id: 'han', label: '华夏 · 合院', source: 'settlement-0001' },
        { id: 'dynastic', label: '东方王朝 · 合院', source: 'settlement-0006' },
        { id: 'japan', label: '日本 · 木构', source: 'border-site-001',
            layout: { prototype: 'planned_ward_capital', architecture: 'timber-frame', monumentTradition: 'east-asian', materials: { wall: 'timber', roof: 'tile' } } },
        { id: 'latin', label: '古典地中海 · 柱廊', source: 'settlement-0015' },
        { id: 'arab', label: '西亚 · 院落', source: 'settlement-0005' },
        { id: 'mesopotamian', label: '两河 · 泥砖台地', source: 'settlement-0005',
            layout: { prototype: 'organic_sacred_market_city', architecture: 'walled-compound', monumentTradition: 'mesopotamian', materials: { wall: 'earth', roof: 'lime' } } },
        { id: 'german', label: '西日耳曼 · 木构', source: 'settlement-0017' },
        { id: 'stone', label: '欧陆 · 石砌', source: 'settlement-0017',
            layout: { prototype: 'organic_sacred_market_city', architecture: 'stone-masonry', monumentTradition: 'european', materials: { wall: 'stone', roof: 'slate' } } },
        { id: 'terraced', label: '北海 · 联排砖屋', source: 'settlement-0017',
            layout: { prototype: 'river_port_market_city', architecture: 'terraced', monumentTradition: 'european', materials: { wall: 'brick', roof: 'slate' } } },
        { id: 'canal', label: '运河商港 · 窄屋', source: 'settlement-0017',
            layout: { prototype: 'river_port_market_city', architecture: 'canal-side', monumentTradition: 'european', materials: { wall: 'brick', roof: 'tile' } } },
        { id: 'vernacular', label: '乡土混合', source: 'settlement-0015',
            layout: { prototype: 'rural_market_hinterland', architecture: 'vernacular-mixed', monumentTradition: 'vernacular', materials: { wall: 'plaster', roof: 'tile' } } }
    ];
    let catalog: any[] = [], selected: any = null, map: any = null, mapIdentity = '', busy = false;
    let lastEra = 'input', lastCulture = 'input';
    window.cityAppReady = false;
    function identityOf(value: any): any {
        const gridDigest = value.gridDigest;
        if (typeof gridDigest !== 'string' || !gridDigest)
            throw new Error('城市文件缺少 gridDigest。');
        const worldId = value.worldId || value.recipe?.worldId || gridDigest;
        return { worldId, gridDigest };
    }
    function ensureMap(value: any): void {
        const identity = identityOf(value), key = JSON.stringify(identity);
        if (mapIdentity === key && map)
            return;
        map?.destroy();
        byId('city-map-viewport').querySelectorAll('.city-relief-key').forEach((node: any) => node.remove());
        map = WorldAtlasCityMap.create({
            viewport: byId('city-map-viewport'), container: byId('city-fabric-layer'), ...identity,
            loadCity: async (place: any): Promise<any> => {
                const payload = payloads.get(place.id);
                if (!payload)
                    throw new Error('重新生成需要导入该城市的原始输入文件。');
                return withChoices(payload);
            }
        });
        window.cityMap = map;
        mapIdentity = key;
    }
    async function sourceRecipe(id: string): Promise<any> {
        if (sources.has(id))
            return sources.get(id);
        const response = await fetch(`city-maps/${encodeURIComponent(id)}.json`);
        if (!response.ok)
            throw new Error('无法读取建筑文化示例。');
        const recipe = (await response.json()).recipe;
        sources.set(id, recipe);
        return recipe;
    }
    async function cultureOption(id: string): Promise<any> {
        const preset = CULTURES.find(culture => culture.id === id);
        if (!preset)
            return null;
        const source = await sourceRecipe(preset.source), layout = preset.layout || source.culture.cityLayout;
        return { id, culture: { ...source.culture, cityLayout: layout, style: layout.architecture }, naming: source.naming, namePool: source.namePool };
    }
    // Era and culture are generation inputs: the planner receives a recipe
    // already carrying them, so saved layouts and exports stay self-contained.
    async function withChoices(payload: any): Promise<any> {
        const era = eraSelect.value === 'input' ? null : eraSelect.value, culture = await cultureOption(cultureSelect.value);
        const recipe = era || culture ? WorldAtlasCityEra.apply(payload.recipe, { era, culture }) : structuredClone(payload.recipe);
        recipe.eraChoice = eraSelect.value;
        recipe.culturePreset = cultureSelect.value;
        return { ...payload, recipe };
    }
    function syncChoices(recipe: any): void {
        if (!recipe)
            return;
        eraSelect.value = recipe.eraChoice || 'input';
        cultureSelect.value = CULTURES.some(culture => culture.id === recipe.culturePreset) ? recipe.culturePreset : 'input';
        lastEra = eraSelect.value;
        lastCulture = cultureSelect.value;
    }
    function refreshControls(): void {
        const ready = Boolean(map?.recipe), hasInput = payloads.has(selected?.id);
        for (const id of ['city-select', 'import-city-button', 'import-layout-button', 'import-city', 'import-layout'])
            byId(id).disabled = busy;
        byId('regenerate').disabled = busy || !ready || !hasInput;
        eraSelect.disabled = cultureSelect.disabled = busy || !hasInput;
        byId('regenerate').title = hasInput ? '保留地形，更换布局种子' : '请先导入原始城市输入文件';
        byId('export-input').disabled = busy || !ready || !hasInput;
        byId('export-json').disabled = byId('export-svg').disabled = busy || !ready;
        byId('city-map-section').setAttribute('aria-busy', String(busy));
    }
    function setBusy(value: boolean): void { busy = value; refreshControls(); }
    function describe(recipe: any): void {
        const stats = map.stats();
        byId('city-name').textContent = recipe.name;
        byId('city-description').textContent = selected.label.split(' · ')[0];
        byId('population').textContent = recipe.population.estimate.toLocaleString('zh-CN');
        byId('building-count').textContent = stats.buildings.toLocaleString('zh-CN');
        byId('character').textContent = stats.character;
        const profile = WorldAtlasCityCharacter.profile(recipe);
        byId('era').textContent = WorldAtlasCityEra.eraLabel[recipe.era] || recipe.era;
        byId('layout-grammar').textContent = profile.eraPlan?.label || profile.prototypeLabel || '—';
        byId('layout-grammar').title = profile.eraPlan?.summary || '';
        byId('city-description').textContent = [selected.label.split(' · ')[0], byId('era').textContent, profile.eraPlan?.summary].filter(Boolean).join(' · ');
        syncChoices(recipe);
        byId('seed').textContent = stats.seed;
        byId('generation-hint').textContent = payloads.has(selected.id)
            ? '布局会自动保存在当前浏览器。' : '已载入完整布局；重新生成需原始城市输入。';
        document.title = `${recipe.name} · 城市生成器`;
        window.cityAppReady = true;
    }
    function validateInput(payload: any): any {
        if (payload?.schema !== 'world-atlas-city-map-v1' || !payload.recipe?.id || !payload.recipe?.urban
            || !payload.recipe?.population || payload.siteContext?.schema !== 'city-site-context-v2'
            || !Array.isArray(payload.siteContext.elevationMetres) || !payload.grid) {
            throw new Error('请选择新版城市输入 JSON，需包含 recipe、siteContext v2 和 grid。');
        }
        identityOf(payload);
        return payload;
    }
    async function loadInput(place: any): Promise<any> {
        if (payloads.has(place.id))
            return payloads.get(place.id);
        const response = await fetch(`city-maps/${encodeURIComponent(place.sourceId)}.json`);
        if (!response.ok)
            throw new Error('无法读取城市输入。');
        const payload = validateInput(await response.json());
        if (payload.recipe.id !== place.sourceId)
            throw new Error('城市目录与输入标识不一致。');
        payloads.set(place.id, payload);
        return payload;
    }
    async function openCity(place: any, { regenerate = false, snapshot = null, keepSeed = false, resetCamera = false, forceReload = false }: any = {}): Promise<void> {
        if (busy || !place)
            return;
        const prevSelected = selected;
        status.textContent = '';
        setBusy(true);
        try {
            let value;
            if (snapshot)
                value = snapshot;
            else if (place.snapshotIdentity)
                value = place.snapshotIdentity;
            else
                value = await loadInput(place);
            if (!snapshot && !place.snapshotIdentity && regenerate && payloads.has(place.id))
                await withChoices(payloads.get(place.id));
            if (embedPending)
                return;
            ensureMap(value);
            selected = place;
            const recipe = snapshot ? await map.importSnapshot(snapshot, place, { replace: true }) : await map.open(place, { regenerate, keepSeed, resetCamera, forceReload });
            if (!recipe) {
                if (embedPending)
                    return;
                throw new Error(byId('city-map-status').textContent || '城市生成失败。');
            }
            describe(recipe);
            const url = new URL(location.href);
            if (place.imported)
                url.searchParams.delete('city');
            else
                url.searchParams.set('city', place.id);
            history.replaceState(null, '', url);
        }
        catch (error: any) {
            const errMsg = error?.message || String(error);
            eraSelect.value = lastEra;
            cultureSelect.value = lastCulture;
            if (prevSelected && selected !== prevSelected) {
                selected = prevSelected;
                select.value = prevSelected.id;
            }
            if (!embedPending && map && !map.recipe && prevSelected) {
                try {
                    const restored = await map.open(prevSelected);
                    if (restored)
                        describe(restored);
                }
                catch {
                    // 回滚恢复失败时保留原错误提示
                }
            }
            status.textContent = errMsg;
        }
        finally {
            setBusy(false);
            if (embedPending)
                void drainEmbed();
        }
    }
    function download(content: BlobPart, filename: string, type: string): void {
        const url = URL.createObjectURL(new Blob([content], { type }));
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    function safeFilename(name: unknown): string { return String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'); }
    function refreshOptions(): void {
        select.replaceChildren(...catalog.map(city => {
            const option = document.createElement('option');
            option.value = city.id;
            option.textContent = `${city.name} · ${city.label}`;
            return option;
        }));
    }
    function safeUUID(): string {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
            return crypto.randomUUID();
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
            const b = new Uint8Array(16);
            crypto.getRandomValues(b);
            b[6] = (b[6] & 0x0f) | 0x40;
            b[8] = (b[8] & 0x3f) | 0x80;
            const hex = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        }
        return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 14)}`;
    }
    function addImported(value: any, label: string, snapshot: boolean = false): any {
        const place: any = {
            id: `import-${safeUUID()}`, sourceId: value.recipe.id, kind: 'city',
            name: value.recipe.name || value.recipe.id, label, imported: true
        };
        if (snapshot)
            place.snapshotIdentity = identityOf(value);
        else
            payloads.set(place.id, value);
        catalog.push(place);
        refreshOptions();
        select.value = place.id;
        return place;
    }
    select.addEventListener('change', () => openCity(catalog.find(city => city.id === select.value)));
    for (const node of [eraSelect, cultureSelect])
        node.addEventListener('change', () => {
            if (selected && payloads.has(selected.id))
                openCity(selected, { regenerate: true, keepSeed: true, resetCamera: true });
        });
    byId('regenerate').addEventListener('click', () => openCity(selected, { regenerate: true }));
    byId('import-city-button').addEventListener('click', () => byId('import-city').click());
    byId('import-layout-button').addEventListener('click', () => byId('import-layout').click());
    byId('export-input').addEventListener('click', () => {
        const payload = structuredClone(payloads.get(selected.id));
        payload.recipe.seed = map.stats().seed;
        download(JSON.stringify(payload), `${safeFilename(selected.sourceId)}-input.json`, 'application/json');
    });
    byId('export-json').addEventListener('click', () => {
        try {
            const snapshot = map.exportSnapshot();
            download(JSON.stringify(snapshot), `${safeFilename(snapshot.cityId)}-${snapshot.seed}-layout.json`, 'application/json');
            status.textContent = '完整布局已导出，包含当前地形、街道、建筑与标注几何。';
        }
        catch (error: any) {
            status.textContent = error.message;
        }
    });
    byId('export-svg').addEventListener('click', () => {
        const node = byId('city-map-canvas'), copy = node.cloneNode(true), box = node.getBoundingClientRect();
        const viewportBox = byId('city-map-viewport').getBoundingClientRect();
        const width = box.width > 0 ? box.width : viewportBox.width;
        const height = box.height > 0 ? box.height : viewportBox.height;
        if (!(width > 0 && height > 0)) {
            status.textContent = '画布当前不可见，无法导出 SVG。';
            return;
        }
        copy.setAttribute('width', String(width));
        copy.setAttribute('height', String(height));
        copy.setAttribute('viewBox', `0 0 ${width} ${height}`);
        copy.style.background = getComputedStyle(byId('city-map-viewport')).backgroundColor;
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = [...document.styleSheets].flatMap(sheet => {
            try { return [...sheet.cssRules].map(rule => rule.cssText); } catch { return []; }
        }).join('\n');
        copy.prepend(style);
        download(new XMLSerializer().serializeToString(copy), `${safeFilename(selected.sourceId)}-${map.stats().seed}.svg`, 'image/svg+xml');
    });
    byId('import-city').addEventListener('change', async (event: any): Promise<void> => {
        const input = event.currentTarget, file = input.files[0];
        if (!file || busy)
            return;
        setBusy(true);
        let place: unknown = null;
        try {
            const payload = validateInput(JSON.parse(await file.text()));
            place = addImported(payload, '导入的城市输入');
        }
        catch (error: any) {
            status.textContent = `导入失败：${error.message}`;
        }
        finally {
            input.value = '';
            setBusy(false);
        }
        if (place)
            await openCity(place);
        else if (embedPending)
            void drainEmbed();
    });
    byId('import-layout').addEventListener('change', async (event: any): Promise<void> => {
        const input = event.currentTarget, file = input.files[0];
        if (!file || busy)
            return;
        setBusy(true);
        let imported: { place: unknown; snapshot: unknown } | null = null;
        try {
            const snapshot = JSON.parse(await file.text());
            WorldAtlasCityLayouts.validate(snapshot);
            const place = addImported(snapshot, '导入的完整布局', true);
            imported = { place, snapshot };
        }
        catch (error: any) {
            status.textContent = `导入失败：${error.message}`;
        }
        finally {
            input.value = '';
            setBusy(false);
        }
        if (imported)
            await openCity(imported.place, { snapshot: imported.snapshot });
        else if (embedPending)
            void drainEmbed();
    });
    // ---- 星球推演：嵌入模式。由世界地图通过 postMessage 送来城市输入（与“导入城市输入”同一格式） ----
    const EMBED = new URLSearchParams(location.search).has('embed');
    const embedPlaces: Map<any, any> = new Map();
    let embedPending: any = null, embedDraining = false;
    async function drainEmbed(): Promise<void> {
        if (embedDraining || busy)
            return;
        embedDraining = true;
        try {
            while (embedPending && !busy) {
                const { place, payload, label, forceReload } = embedPending;
                embedPending = null;
                if (payload) {
                    payloads.set(place.id, payload);
                    place.name = payload.recipe?.name || payload.recipe?.id || place.name;
                    if (label) place.label = label;
                    refreshOptions();
                }
                select.value = place.id;
                await openCity(place, { forceReload: Boolean(forceReload) });
            }
        }
        finally {
            embedDraining = false;
        }
    }
    window.addEventListener('message', async (event: any): Promise<void> => {
        if (!EMBED || event.source !== parent || event.origin !== location.origin)
            return;
        const msg = event.data;
        if (!msg || msg.type !== 'planet-city')
            return;
        try {
            const payload = validateInput(msg.payload);
            const worldPart = identityOf(payload).worldId || payload.gridDigest || '';
            const fortYear = payload.fortification?.year ?? payload.recipe?.fortification?.year ?? null;
            const embedKey = `${worldPart}:${payload.recipe.id}`;
            const label = msg.label || '世界地图城市';
            let place = embedPlaces.get(embedKey);
            let deferredPayload: any = null;
            let forceReload = fortYear !== null;
            if (!place) {
                place = addImported(payload, label);
                place._fortYear = fortYear;
                embedPlaces.set(embedKey, place);
            }
            else {
                deferredPayload = payload;
                if (place._fortYear !== fortYear) {
                    place._fortYear = fortYear;
                    forceReload = true;
                }
            }
            const prevForce = Boolean(embedPending && embedPending.place === place && embedPending.forceReload);
            embedPending = { place, payload: deferredPayload, label, forceReload: forceReload || prevForce };
            if (busy && map)
                map.clear();
            await drainEmbed();
        }
        catch (error: any) {
            status.textContent = `载入失败：${error.message}`;
        }
    });
    async function start(): Promise<void> {
        if (EMBED) {
            document.documentElement.classList.add('embedded');
            try {
                const response = await fetch('city-maps/catalog.json');
                if (response.ok) {
                    catalog = await response.json();
                    refreshOptions();
                }
            }
            catch (e) { /* 示例目录可缺省 */ }
            cultureSelect.append(...CULTURES.map(culture => Object.assign(document.createElement('option'), { value: culture.id, textContent: culture.label })));
            parent.postMessage({ type: 'citygen-ready' }, '*');
            return;
        }
        try {
            const response = await fetch('city-maps/catalog.json');
            if (!response.ok)
                throw new Error('无法读取示例目录');
            catalog = await response.json();
            refreshOptions();
            cultureSelect.append(...CULTURES.map(culture => Object.assign(document.createElement('option'), { value: culture.id, textContent: culture.label })));
            const requested = new URLSearchParams(location.search).get('city');
            const first = catalog.find(city => city.id === requested) || catalog[0];
            if (!first)
                throw new Error('示例目录为空');
            select.value = first.id;
            await openCity(first);
        }
        catch (error: any) {
            status.textContent = `${error.message}。请用便携包内的启动程序打开。`;
        }
    }
    start();
})();
