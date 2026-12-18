// Run only in DesktopChecks' disposable WebView2 profile. No native chooser or user files.
(async () => {
    const e = document.getElementById('engine').contentWindow;
    const byId = id => e.document.getElementById(id);
    const report = [];
    function check(condition, label) {
        if (!condition) throw Error(label);
        report.push(label);
    }
    async function until(test, label, attempts = 600) {
        for (let i = 0; i < attempts; i++) {
            if (test()) return;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw Error(label);
    }
    function selectFile(frame, input, file) {
        const transfer = new frame.DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new frame.Event('change', { bubbles: true }));
    }
    // Capture the Blob URL of a download without opening the native Save dialog; fetch it before the app revokes it.
    async function capture(frame, button) {
        const state = { url: null, revoked: null, download: null };
        const anchor = frame.HTMLAnchorElement.prototype;
        const click = anchor.click;
        const revoke = frame.URL.revokeObjectURL;
        frame.URL.revokeObjectURL = value => { state.revoked = value; };
        try {
            anchor.click = function () { state.url = this.href; state.download = this.download; };
            button.click();
            await until(() => state.url?.startsWith('blob:'), 'Expected a Blob download: ' + button.id);
            const response = await frame.fetch(state.url);
            const blob = await response.blob();
            // Let the app finish its cleanup path (finally blocks / revoke) before checking busy state.
            await new Promise(resolve => setTimeout(resolve, 50));
            return { blob, download: state.download, released: () => state.revoked === state.url };
        } finally {
            anchor.click = click;
            frame.URL.revokeObjectURL = revoke;
        }
    }
    async function digest(blob) {
        const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        return Array.from(new Uint8Array(hash)).join(',');
    }
    // Read a stored (uncompressed) ZIP: end-of-central-directory -> central directory -> local headers.
    function readZip(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const enc = new TextDecoder();
        let eocd = -1;
        for (let i = bytes.length - 22; i >= 0; i--) {
            if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw Error('ZIP 缺少中央目录结束记录');
        const count = view.getUint16(eocd + 10, true);
        const cdSize = view.getUint32(eocd + 12, true);
        const cdOffset = view.getUint32(eocd + 16, true);
        if (view.getUint16(eocd + 8, true) !== count) throw Error('ZIP 目录条数不一致');
        const entries = [];
        let p = cdOffset;
        for (let k = 0; k < count; k++) {
            if (view.getUint32(p, true) !== 0x02014b50) throw Error('ZIP 中央目录签名无效');
            const flags = view.getUint16(p + 8, true), method = view.getUint16(p + 10, true);
            const crc = view.getUint32(p + 16, true), packed = view.getUint32(p + 20, true), size = view.getUint32(p + 24, true);
            const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
            const localOffset = view.getUint32(p + 42, true);
            const name = enc.decode(bytes.subarray(p + 46, p + 46 + nameLen));
            if (view.getUint32(localOffset, true) !== 0x04034b50) throw Error('ZIP 本地文件头签名无效: ' + name);
            const lNameLen = view.getUint16(localOffset + 26, true), lExtraLen = view.getUint16(localOffset + 28, true);
            const start = localOffset + 30 + lNameLen + lExtraLen;
            const data = bytes.subarray(start, start + packed);
            if (method !== 0 || packed !== size) throw Error('ZIP 条目应为存储模式且大小一致: ' + name);
            entries.push({ name, data, flags, crc, size });
            p += 46 + nameLen + extraLen + commentLen;
        }
        if (p - cdOffset !== cdSize) throw Error('ZIP 中央目录长度不一致');
        return entries;
    }
    function crc32(bytes) {
        let crc = 0xffffffff;
        for (const b of bytes) {
            crc ^= b;
            for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
        return (crc ^ 0xffffffff) >>> 0;
    }
    const eocdTail = bytes => {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        return view.getUint32(bytes.length - 22, true) === 0x06054b50 && view.getUint16(bytes.length - 12, true) === 4;
    };

    await until(() => byId('speciesExport')?.onclick && e.Home, 'engine init');
    await e.WorldStore.init();
    check(e.__planetDesktopHost && location.origin === 'https://planet-simulation.example', 'desktop origin');
    // Exercise HTML parsing and in-place updates in the actual WebView2 DOM.
    {
        const api = e.WorldFileExport;
        const records = [
            { key: '同名%世界', engineVersion: 'v1', rulesVersion: 'r1' },
            { key: '同名%世界', engineVersion: 'v2', rulesVersion: 'r1' },
            { key: '同名%世界', engineVersion: 'v2', rulesVersion: 'r2' }
        ];
        const keys = records.map(record => api.worldFileKey(record, '', ''));
        const box = e.document.createElement('div');
        box.innerHTML = keys.map(key => '<p data-filever="' + encodeURIComponent(key) + '" hidden>世界文件：<b></b></p>').join('');
        e.document.body.append(box);
        try {
            const nodes = Array.from(box.querySelectorAll('p'));
            const label = nodes[0].querySelector('b');
            check(nodes.every((node, i) => decodeURIComponent(node.dataset.filever) === keys[i]) &&
                new Set(keys).size === 3, 'versioned identity survives real HTML parsing');
            api.renderWorldFileInfo(nodes[0], async () => { throw Error('test read failure'); });
            await until(() => label.textContent.includes('无法读取'), 'card read failure');
            api.renderWorldFileInfo(nodes[0], async () => ({ name: '中文 <&>.planet.zip', needsConfirm: true }));
            await until(() => label.textContent.includes('中文 <&>.planet.zip'), 'same card recovery');
            check(nodes[0].querySelector('b') === label && !label.querySelector('*') &&
                label.textContent.includes('确认'), 'same DOM label preserved with safe text');
            let finish;
            api.renderWorldFileInfo(nodes[0], () => new Promise(resolve => { finish = resolve; }));
            api.renderWorldFileInfo(nodes[0], async () => ({ name: '', needsConfirm: false }));
            await until(() => nodes[0].hidden, 'card hidden after unlink');
            finish({ name: 'stale', needsConfirm: false });
            await new Promise(resolve => setTimeout(resolve, 0));
            check(nodes[0].hidden && label.textContent === '', 'stale result cannot restore removed association');
            api.renderWorldFileInfo(nodes[0], async () => ({ name: 'relinked', needsConfirm: false }));
            await until(() => !nodes[0].hidden && label.textContent === 'relinked', 'card relink');
            check(nodes[1].hidden && nodes[2].hidden, 'other cards remain independent');
        } finally { box.remove(); }
    }
    const alerts = [];
    e.alert = message => alerts.push(message);
    for (const [prefix, key] of [['rel', 'planet-religion-custom-v1'], ['species', 'planet-species-custom-v2']]) {
        const exported = JSON.parse(await (await capture(e, byId(prefix + 'Export'))).blob.text());
        const id = 'desktop.' + prefix;
        if (phase === 'write') {
            // Built-in IDs cannot overwrite existing libraries. Import one copy with a unique ID.
            const library = { ...exported.libraries[0], id };
            const file = new e.File([JSON.stringify({ ...exported, libraries: [library] })], '验收.json');
            selectFile(e, byId(prefix + 'File'), file);
            await until(() => localStorage.getItem(key) || alerts.some(s => s.includes('失败')), prefix);
            check(JSON.stringify(JSON.parse(localStorage.getItem(key))?.[0]) === JSON.stringify(library), prefix + ' import ' + alerts);
            selectFile(e, byId(prefix + 'File'), file);
            await until(() => alerts.some(s => s.includes('已存在')), 'duplicate ID');
            check(JSON.parse(localStorage.getItem(key)).length === 1, prefix + ' duplicate rejected');
            alerts.length = 0;
        } else {
            const stored = JSON.parse(localStorage.getItem(key))[0];
            check(stored.id === id && JSON.stringify(exported.libraries.find(x => x.id === id)) === JSON.stringify(stored), prefix + ' persisted');
        }
    }

    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('地球.planet.zip', { create: phase === 'write' });
    const expected = await e.BuiltinEarth.archive();
    const hash = await digest(expected);
    const linked = async () => (await digest(await handle.getFile())) === hash;
    const exportEarth = async () => {
        e.Home.renderHome();
        const button = byId('homeSaved').querySelector('[data-export]');
        button.click();
        check(window.__planetDesktopIsSavingWorld(), 'world export busy');
        await until(() => !window.__planetDesktopIsSavingWorld(), 'world export did not finish');
    };
    if (phase === 'read') {
        check(await linked(), 'ZIP persisted');
        // P0-02：重开进程后旧页面会话的信任已丢失，不能替用户在原生系统对话框里确认；
        // 仅在此隔离检查边界替换确认框，不触碰真实桌面用户输入。先注入拒绝，旧 OPFS 内容应保持 "fixture"。
        const prompts = [];
        const realConfirm = e.confirm;
        let called = false;
        try {
            e.confirm = message => { prompts.push(message); return false; };
            const fixture = await handle.createWritable();
            await fixture.write('fixture');
            await fixture.close();
            e.showSaveFilePicker = async () => { called = true; throw new DOMException('', 'AbortError'); };
            byId('toast').textContent = '';
            await exportEarth();
            const afterDecline = await (await handle.getFile()).text();
            check(prompts.length === 1 && prompts[0].includes('地球.planet.zip') && afterDecline === 'fixture',
                'P0-02 declined stale target untouched ' + prompts.length + ' ' + afterDecline);
            check(byId('toast').textContent.includes('已取消更新原文件') && byId('toast').textContent.includes('未写入或生成世界文件'),
                'P0-02 decline message: ' + byId('toast').textContent.slice(0, 80));
            // 明确点“确定”后才复用已记住的 OPFS 句柄，不再弹出选择器；同会话第二次普通保存不重复询问。
            e.confirm = message => { prompts.push(message); return true; };
            byId('toast').textContent = '';
            await exportEarth();
            check(prompts.length === 2 && await linked() && !called, 'P0-02 confirmed remembered target rewritten ' + expected.size + ' bytes');
            byId('toast').textContent = '';
            await exportEarth();
            check(prompts.length === 2 && await linked(), 'P0-02 confirmed target reused without repeat prompt');
        } finally {
            e.confirm = realConfirm;
        }
        // P1-04：无选择器时截获真实桌面回退路径的 a.download；先删除一次性 profile 里这份 OPFS 关联夹具，
        // 让回退真实走到下载分支。capture 替换 click 避免打开原生保存对话框；不是对真实系统对话框的验证。
        e.showSaveFilePicker = undefined;
        const tempLinks = e.WorldFileExport.createWorldFileLinks(
            () => e.WorldStore.openDb('planet-forge-files', 1, 'h'),
            e.WorldStore.moveFileHandle, e.Config.VERSION, e.HumanRules.VERSION
        );
        await tempLinks.del(e.WorldStore.list()[0]);
        byId('toast').textContent = '';
        const fallbackCapture = await capture(e, byId('homeSaved').querySelector('[data-export]'));
        check(fallbackCapture.download === '地球 · 现实地形对照.planet.zip',
            'P1-04 desktop fallback anchor.download single suffix: ' + fallbackCapture.download);
        check(byId('toast').textContent.includes('请在系统保存对话框中确认'), 'P1-04 desktop fallback stays pending host confirmation');
        e.showSaveFilePicker = async () => { called = true; throw new DOMException('', 'AbortError'); };
        const state = {
            ...e.Config.defaults(), seed: 20261214, res: 1088,
            libs: e.Home.snapshot(), rlibs: e.RelLib.snapshot(), slibs: e.SpeciesLib.snapshot()
        };
        state.a.age = 'classical';
        e.Config.validateState(state);
        const key = e.Config.encode(state);
        await e.WorldStore.save([{ name: '验收星', key, state, engineVersion: e.Config.VERSION,
            rulesVersion: e.HumanRules.VERSION, markers: [], names: {}, people: [] }]);
        check(e.app.openWorldKey(key), 'world started');
        await until(() => e.app.data && e.app.map.paths && e.app._lastSaveSucceeded, 'world generation', 2100);
        check(e.app.data.W > 0 && e.app.map.paths, 'generated map ready');
        const globeButton = e.document.querySelector('[data-tool="globe"]');
        globeButton.click();
        await until(() => {
            const d = byId('globeFrame')?.contentDocument;
            return d?.getElementById('globe-world-name')?.textContent === '验收星' &&
                !!d.querySelector('canvas')?.getContext('webgl2');
        }, 'WebGL globe ready', 1800);
        check(!byId('globeWrap').hidden, 'WebGL globe loaded');
        globeButton.click();
        check(byId('globeWrap').hidden, 'globe closed');
        e.ExportStudio.open();
        const options = e.ExportStudio._state();
        options.topics.m = 1;
        options.topics.format = 'png';
        options.topics.picked = new Set(['terrain']);
        const expectedW = e.app.data.W, expectedH = e.app.data.H;
        check(expectedW === 1088 && expectedH === 544, 'grid ' + expectedW + 'x' + expectedH);
        const decodePng = e.PngLibs.decodePng;
        function analyzePng(png, label) {
            check(png.width === expectedW && png.height === expectedH, label + ' dimensions ' + png.width + 'x' + png.height);
            check(png.depth === 8 && (png.channels === 4 || png.channels === 3), label + ' channels=' + png.channels);
            check(png.data.length === png.width * png.height * png.channels, label + ' raster bytes');
        }
        for (const tab of ['topics', 'layers']) {
            if (tab === 'layers') {
                // App publishes borders asynchronously via main's onOverlays; the export button stays disabled until ready.
                await until(() => e.app.data.borders && e.app.data.roads && (e.app.data.cities?.length || 0) > 0, 'layer data generation', 3000);
                Object.assign(options.layers, { country: true, province: true, roads: true, cities: true });
                const geo = { borders: e.app.data.borders, roads: e.app.data.roads, cities: e.app.data.cities };
                const roads = ['trunk', 'regional', 'local', 'rail'].reduce((s, k) => s + (geo.roads?.[k]?.length || 0), 0);
                check((geo.borders.country?.length || 0) > 0 && (geo.borders.province?.length || 0) > 0 && roads > 0 && geo.cities.length > 0,
                    'layer sources populated borders=' + (geo.borders.country?.length || 0) + '/' + (geo.borders.province?.length || 0) + ' roads=' + roads + ' cities=' + geo.cities.length);
            }
            e.document.querySelector('.xp-tabs [data-tab="' + tab + '"]').click();
            await until(() => {
                const go = e.document.querySelector('[data-xp="go"]');
                return go && !go.disabled;
            }, tab + ' available', 3000);
            const go = e.document.querySelector('[data-xp="go"]');
            check(!go.disabled, tab + ' button enabled');
            const pending = capture(e, go);
            check(window.__planetDesktopIsExporting(), tab + ' busy');
            const { blob, released } = await pending;
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (tab === 'topics') {
                const png = decodePng(bytes, { checkCrc: true });
                analyzePng(png, 'map PNG');
                // Full map PNG must be fully opaque (3-channel RGB); transparent water is the dedicated layer path only.
                let minAlpha = 255, colorVariety = 0;
                const seenColor = new Set();
                if (png.channels === 4) {
                    for (let i = 3; i < png.data.length; i += 4) if (png.data[i] < minAlpha) minAlpha = png.data[i];
                }
                for (let i = 0; i + 2 < png.data.length && seenColor.size < 64; i += png.channels * 131) {
                    const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
                    if (!seenColor.has(key)) { seenColor.add(key); colorVariety++; }
                }
                check(minAlpha === 255, 'map PNG opaque minAlpha=' + minAlpha + ' bytes=' + blob.size);
                check(colorVariety >= 4, 'map PNG has rendered content colors=' + colorVariety);
                const bitmap = await createImageBitmap(blob);
                check(bitmap.width === expectedW && bitmap.height === expectedH, 'browser decode ' + bitmap.width + 'x' + bitmap.height);
                bitmap.close();
            } else {
                check(eocdTail(bytes), '4 layers ZIP EOCD ' + blob.size);
                const entries = readZip(bytes);
                check(entries.length === 4, 'ZIP entries=' + entries.length);
                const labels = ['国界', '省界', '道路', '城市点位'];
                const seen = new Set();
                for (const entry of entries) {
                    check(entry.flags & 0x0800, 'UTF-8 filename ' + entry.name);
                    check(entry.data.length > 0, 'non-empty layer ' + entry.name);
                    // Stored ZIP entry: recompute CRC-32 over the extracted bytes and compare with both headers.
                    const actualCrc = crc32(entry.data);
                    check(actualCrc === entry.crc, 'layer CRC-32 ' + entry.name + ' ' + actualCrc.toString(16));
                    const match = labels.find(l => entry.name.includes(l));
                    check(match && !seen.has(match), 'layer label ' + entry.name);
                    seen.add(match);
                    const png = decodePng(entry.data, { checkCrc: true });
                    analyzePng(png, entry.name);
                    let transparent = 0, opaque = 0, partial = 0;
                    for (let i = 3; i < png.data.length; i += 4) {
                        const a = png.data[i];
                        if (a === 0) transparent++; else if (a === 255) opaque++; else partial++;
                    }
                    // Thin anti-aliased strokes may produce only partially transparent pixels (e.g. dashed province lines),
                    // so require a transparent background plus at least some visible stroke pixels.
                    check(transparent > 0 && opaque + partial > 0, 'layer alpha mix ' + entry.name + ' transparent=' + transparent + ' opaque=' + opaque + ' partial=' + partial);
                    report.push('layer ' + entry.name + ' transparent=' + transparent + ' opaque=' + opaque + ' partial=' + partial);
                    // Layer PNGs must be RGBA with mostly transparent background so they can overlay other maps.
                    check(png.channels === 4 && transparent > opaque, 'layer retains transparency ' + entry.name + ' transparent=' + transparent + ' opaque=' + opaque + ' partial=' + partial);
                }
                check(seen.size === 4, 'all four layer PNGs decoded');
            }
            check(!window.__planetDesktopIsExporting(), tab + ' finished');
            const status = e.document.querySelector('.xp-status').textContent;
            const doneStatus = status.includes('客户端通知栏') && !status.includes('已导出');
            check(doneStatus, tab + ' desktop pending status "' + status.slice(0, 40) + '"');
        }

        // Cancellation: start a high-resolution PNG topic export, cancel mid-run, and verify state + no output remains.
        e.document.querySelector('.xp-tabs [data-tab="topics"]').click();
        options.topics.m = 4;
        e.document.querySelector('.xp-tabs [data-tab="topics"]').click();
        await until(() => !e.document.querySelector('[data-xp="go"]').disabled, 'topics available again');
        {
            const go = e.document.querySelector('[data-xp="go"]');
            let exports = 0, savedHref = null;
            const anchor = e.HTMLAnchorElement.prototype;
            const oldClick = anchor.click;
            try {
                anchor.click = function () { exports++; savedHref = this.href; };
                go.click();
                check(window.__planetDesktopIsExporting(), 'cancel test export started');
                // Cancel after the first progress update (requires body.busy), while rendering is still in progress.
                await until(() => e.document.querySelector('.xp-body').classList.contains('busy'), 'job busy class');
                e.document.querySelector('[data-xp="cancel"]').click();
                await until(() => !window.__planetDesktopIsExporting(), 'cancelled export finished');
            } finally {
                anchor.click = oldClick;
            }
            const cancelStatus = e.document.querySelector('.xp-status').textContent;
            check(cancelStatus.includes('已停止') && exports === 0, 'cancelled export created no output "' + cancelStatus + '"');
            await until(() => !e.document.querySelector('[data-xp="go"]').disabled, 'export available after cancel');
        }
        options.topics.m = 1;
        e.document.querySelector('.xp-tabs [data-tab="topics"]').click();

        // Failure: JPG/WebP use canvas.toBlob -> MapImageExport.encode. Make the browser encoder report a controlled
        // failure (toBlob callback with null, as it does for oversized/unsupported encoding) and verify cleanup.
        {
            options.topics.format = 'jpg';
            e.document.querySelector('.xp-tabs [data-tab="svg"]').click();
            e.document.querySelector('.xp-tabs [data-tab="topics"]').click();
            await until(() => !e.document.querySelector('[data-xp="go"]').disabled, 'jpg export available');
            const go = e.document.querySelector('[data-xp="go"]');
            const originalToBlob = e.HTMLCanvasElement.prototype.toBlob;
            let encodeCalls = 0, exports = 0;
            e.HTMLCanvasElement.prototype.toBlob = function (callback) { encodeCalls++; callback(null); };
            const anchor = e.HTMLAnchorElement.prototype;
            const oldClick = anchor.click;
            anchor.click = function () { exports++; };
            try {
                go.click();
                check(window.__planetDesktopIsExporting(), 'failure test export started');
                await until(() => !window.__planetDesktopIsExporting(), 'failed export finished', 300);
            } finally {
                e.HTMLCanvasElement.prototype.toBlob = originalToBlob;
                anchor.click = oldClick;
                options.topics.format = 'png';
            }
            const failStatus = e.document.querySelector('.xp-status').textContent;
            check(encodeCalls === 1 && exports === 0 && failStatus.includes('导出失败') && failStatus.includes('无法生成 JPG 图片'),
                'failed export cleaned up: calls=' + encodeCalls + ' exports=' + exports + ' status="' + failStatus.slice(0, 60) + '"');
            await until(() => !e.document.querySelector('[data-xp="go"]').disabled, 'export available after failure');
        }
        e.document.querySelector('[data-xp="close"]').click();

        // P0-01 真实世界菜单路径：saveWorld() 返回 Promise，导出必须等待它并检查本机存档结果后才写文件。
        // 系统文件选择器不自动操作：仅注入 OPFS 句柄（真实可写流 + IndexedDB 存储），不触碰真实用户文件。
        byId('menu').hidden = false;
        const menuExport = byId('menu').querySelector('[data-act="export"]');
        const menuSave = await root.getFileHandle('菜单世界.planet.zip', { create: true });
        let pickerCalls = 0;
        e.showSaveFilePicker = async () => { pickerCalls++; return menuSave; };
        byId('toast').textContent = '';
        menuExport.click();
        check(window.__planetDesktopIsSavingWorld(), 'menu export busy before awaiting saveWorld');
        await until(() => !window.__planetDesktopIsSavingWorld(), 'menu export did not finish');
        const menuBytes = new Uint8Array(await (await menuSave.getFile()).arrayBuffer());
        check(menuBytes.length > 22 && menuBytes[0] === 0x50 && menuBytes[1] === 0x4b, 'menu export wrote real ZIP ' + menuBytes.length);
        check(byId('toast').textContent.includes('已保存到你选的位置') && !byId('toast').textContent.includes('旧版或未知规则'),
            'menu export success toast: ' + byId('toast').textContent.slice(0, 100));
        // 第二次普通保存必须复用刚刚记住的句柄，不再弹出选择器。
        const marker = await menuSave.createWritable();
        await marker.write('invalidate');
        await marker.close();
        e.showSaveFilePicker = async () => { pickerCalls++; throw new Error('normal save must reuse linked handle'); };
        byId('toast').textContent = '';
        menuExport.click();
        check(window.__planetDesktopIsSavingWorld(), 'menu second export busy');
        await until(() => !window.__planetDesktopIsSavingWorld(), 'menu second export did not finish');
        const linkedBytes = new Uint8Array(await (await menuSave.getFile()).arrayBuffer());
        check(pickerCalls === 1 && linkedBytes.length > 22 && linkedBytes[0] === 0x50 && linkedBytes[1] === 0x4b,
            'menu export reused remembered handle');
        check(byId('toast').textContent.includes('已更新世界文件'), 'menu second export toast');

        const saveAsHandle = await root.getFileHandle('菜单另存.planet.zip', { create: true });
        e.showSaveFilePicker = async () => { pickerCalls++; return saveAsHandle; };
        byId('toast').textContent = '';
        byId('menu').querySelector('[data-act="saveAs"]').click();
        check(window.__planetDesktopIsSavingWorld(), 'menu saveAs busy');
        await until(() => !window.__planetDesktopIsSavingWorld(), 'saveAs did not finish');
        const saveAsBytes = new Uint8Array(await (await saveAsHandle.getFile()).arrayBuffer());
        check(pickerCalls === 2 && saveAsBytes.length > 22 && saveAsBytes[0] === 0x50 && saveAsBytes[1] === 0x4b,
            'saveAs chose a new handle and wrote ZIP');
        check(byId('toast').textContent.includes('已保存到你选的位置') && byId('toast').textContent.includes('菜单另存.planet.zip'),
            'saveAs success toast');

        const shareHandle = await root.getFileHandle('菜单分享.planet.zip', { create: true });
        e.showSaveFilePicker = async () => { pickerCalls++; return shareHandle; };
        byId('toast').textContent = '';
        byId('menu').querySelector('[data-act="share"]').click();
        check(window.__planetDesktopIsSavingWorld(), 'menu share busy');
        await until(() => !window.__planetDesktopIsSavingWorld(), 'share did not finish');
        const shareBytes = new Uint8Array(await (await shareHandle.getFile()).arrayBuffer());
        check(pickerCalls === 3 && shareBytes.length > 22 && shareBytes[0] === 0x50 && shareBytes[1] === 0x4b &&
            byId('toast').textContent.includes('菜单分享.planet.zip'), 'share/menu export path wrote ZIP');

        // P1-04 真实普通世界名「验收星」无选择器：由 capture 拦下点击并抓取真实 Blob，核对最终 a.download 只追加一次后缀。
        e.showSaveFilePicker = undefined;
        byId('worldName').textContent = '验收星';
        e.app.names.world = '验收星';
        byId('menu').hidden = false;
        byId('toast').textContent = '';
        const fallbackWorld = await capture(e, byId('menu').querySelector('[data-act="saveAs"]'));
        check(fallbackWorld.download === '验收星.planet.zip' && fallbackWorld.blob.size > 0,
            'P1-04 no-picker normal world anchor.download=' + JSON.stringify(fallbackWorld.download) + ' bytes=' + fallbackWorld.blob.size);
        check(byId('toast').textContent.includes('请在系统保存对话框中确认'), 'P1-04 normal-named fallback pending host confirmation');
        return report;
    }
    for (const name of ['AbortError', 'NotAllowedError', 'QuotaExceededError']) {
        byId('toast').textContent = '';
        e.showSaveFilePicker = async () => {
            if (name === 'AbortError') throw new DOMException('', name);
            return { createWritable: async () => { throw new DOMException(name, name); } };
        };
        await exportEarth();
        const toast = byId('toast').textContent;
        check(name === 'AbortError' ? !toast : toast.includes('写入失败') && toast.includes(name), name);
    }
    e.showSaveFilePicker = async () => handle;
    await exportEarth();
    check(await linked(), 'OPFS ZIP ' + expected.size);

    const grid = { W: 512, H: 256 };
    for (const method of ['grayscale', 'color-map']) {
        const canvas = e.document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = method === 'grayscale' ? '#222' : '#186bbe';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = method === 'grayscale' ? '#ddd' : '#57aa45';
        ctx.fillRect(128, 64, 256, 128);
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        const file = new e.File([blob], '测试.png', { type: 'image/png' });
        const { input, gray, landFraction } = await e.MapImport.processFile(file, grid);
        check(input.processing.method === method && gray.length === grid.W * grid.H &&
            landFraction > 0 && landFraction < 1 && await digest(await e.WorldAssets.get(input.source.asset.hash)) === await digest(file),
        method + ' land=' + landFraction);
    }
    for (const bytes of ['not an image', new Uint8Array([137,80,78,71,...new Uint8Array(24)])]) {
        const error = await e.MapImport.processFile(new e.File([bytes], '坏图.png'), grid).then(() => null, err => err);
        check(error?.message, 'image rejected: ' + error?.message);
    }

    const frame = document.createElement('iframe');
    frame.src = 'engine/citygen/index.html';
    document.body.append(frame);
    const city = frame.contentWindow;
    const cityEl = id => city.document.getElementById(id);
    await until(() => city.cityMap && !cityEl('export-json').disabled, 'city startup');
    const layout = await capture(city, cityEl('export-json'));
    const value = JSON.parse(await layout.blob.text());
    check(cityEl('app-status').textContent.includes('请在系统保存对话框中确认') && !cityEl('app-status').textContent.includes('已导出'),
        'city layout desktop pending status: ' + cityEl('app-status').textContent);
    // 先对示例城市验证另外两个导出按钮，再导入改名的布局（导入快照没有原始输入载荷）。
    const cityInput = await capture(city, cityEl('export-input'));
    check(cityInput.blob.size > 0 && cityEl('app-status').textContent.includes('请在系统保存对话框中确认'),
        'city input desktop pending status');
    const citySvg = await capture(city, cityEl('export-svg'));
    check(citySvg.blob.size > 0 && cityEl('app-status').textContent.includes('请在系统保存对话框中确认') && !cityEl('app-status').textContent.includes('已导出'),
        'city svg desktop pending status ' + citySvg.blob.size);
    value.recipe.name = '验收城';
    selectFile(city, cityEl('import-layout'), new city.File([JSON.stringify(value)], '城市布局.json'));
    await until(() => !cityEl('export-json').disabled && city.cityMap.exportSnapshot().recipe.name === value.recipe.name, 'city import');
    const restored = JSON.parse(await (await capture(city, cityEl('export-json'))).blob.text());
    check(restored.cityId === value.cityId && restored.seed === value.seed &&
        JSON.stringify(restored.cityPlan) === JSON.stringify(value.cityPlan), 'city layout ' + layout.blob.size);
    frame.remove();

    const badZip = new e.File(['PK damaged'], '损坏.planet.zip');
    selectFile(e, byId('importFile'), badZip);
    await until(() => byId('toast').textContent.includes('导入失败'), 'corrupt archive');
    check(e.WorldStore.list().length === 1, 'damaged archive rejected');

    return report;
})().then(lines => { window.checkReport = 'PASS ' + lines.join('\n'); },
    error => { window.checkReport = 'FAIL ' + error + '\n' + error.stack; });
