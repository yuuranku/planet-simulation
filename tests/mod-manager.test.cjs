'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { IDBFactory } = require('fake-indexeddb');
const { transformSync, buildSync } = require('esbuild');
const { zipSync, strToU8, unzipSync } = require('fflate');
const root = join(__dirname, '..', 'src');
const modules = [
    'mod-archive',
    'mod-manifest',
    'mod-overlay',
    'ui/world-store',
    'ui/mod-library',
    'ui/config',
    'ui/mod-launch',
    'ui/mod-manager'
].map(
    (file) =>
        new vm.Script(
            transformSync(readFileSync(join(root, file + '.ts'), 'utf8'), { loader: 'ts', target: 'es2022' }).code,
            { filename: file + '.ts' }
        )
);
const world = new vm.Script(
    buildSync({
        entryPoints: [join(root, 'world-package.ts')],
        bundle: true,
        write: false,
        format: 'iife',
        globalName: 'WorldPackage'
    }).outputFiles[0].text
);
function memoryStorage() {
    const entries = new Map();
    return {
        setItem: (k, v) => entries.set(k, v),
        getItem: (k) => entries.get(k) ?? null,
        removeItem: (k) => entries.delete(k)
    };
}
function workspace(indexedDB = new IDBFactory(), mount = '') {
    const nodes = new Map(),
        downloads = [],
        prompts = [],
        navigations = [];
    const base = 'https://localhost/sub/' + (mount ? '__mods/' + mount + '/' : '');
    function node() {
        const handlers = {};
        return {
            children: [],
            hidden: true,
            value: '',
            style: {},
            before() {},
            remove() {},
            setAttribute() {},
            append(...items) {
                this.children.push(...items);
            },
            replaceChildren(...items) {
                this.children = items;
            },
            addEventListener(type, fn) {
                handlers[type] = fn;
            },
            showModal() {
                this.open = true;
                if (this.className === 'mod-launch-review') {
                    const [, , details, cancel, accept] = this.children;
                    prompts.push(details.value);
                    (host.confirm(details.value) ? accept : cancel).click();
                }
            },
            close() {
                this.open = false;
                handlers.close?.();
            },
            click() {
                this.onclick?.();
            },
            querySelector(selector) {
                if (!nodes.has(selector)) nodes.set(selector, node());
                return nodes.get(selector);
            }
        };
    }
    class LocalURL extends URL {
        static createObjectURL(blob) {
            downloads.push(blob);
            return 'blob:test';
        }
    }
    const document = {
        body: node(),
        getElementById: (id) => (id === 'homeCreate' ? node() : null),
        createElement: node
    };
    const host = {
        document,
        location: new URL(base),
        confirm: (text) => {
            prompts.push(text);
            return true;
        },
        __modCheck: async () => {},
        __modNavigate: async (...args) => navigations.push(args),
        __modVanilla: () => navigations.push(['vanilla'])
    };
    const g = vm.createContext({
        document,
        parent: host,
        location: new URL('engine/index.html', base),
        indexedDB,
        sessionStorage: memoryStorage(),
        localStorage: memoryStorage(),
        crypto,
        Blob,
        URL: LocalURL,
        URLSearchParams,
        TextEncoder,
        TextDecoder,
        Uint8Array,
        DataView,
        ArrayBuffer,
        DecompressionStream,
        DOMException,
        structuredClone,
        confirm: host.confirm,
        Option: function () {},
        queueMicrotask,
        clearTimeout,
        setTimeout(fn, delay) {
            if (delay < 30000 || delay === undefined) return setTimeout(fn, delay);
        },
        fetch: async (url) => {
            assert.equal(String(url), 'https://localhost/sub/mod-catalog.json');
            return { ok: true, json: async () => ({ version: 1, build: 'test', files: {}, entries: {} }) };
        }
    });
    g.window = g;
    world.runInContext(g);
    for (const script of modules) script.runInContext(g);
    async function upload(blob) {
        const input = nodes.get('[type=file]');
        input.files = [blob];
        await input.onchange();
        return nodes.get('footer').textContent;
    }
    return { g, upload, downloads, prompts, navigations, nodes, indexedDB };
}
function sample(g, overrides = {}, extraFiles = {}) {
    const meta = { version: '1.0.0', gameVersions: [g.Config.APP_VERSION] };
    const plain = { ...meta, id: 'plain', name: 'Plain', schema: 1 };
    const code = { ...meta, id: 'code', name: 'Code', schema: 3, apiVersion: '3.0.0', add: ['test.js'], ...overrides };
    const files = {
        'mod.json': strToU8(JSON.stringify(code)),
        'add/test.js': strToU8('throw Error("author script")'),
        ...extraFiles
    };
    return { plain: new Blob([JSON.stringify(plain)]), code: new Blob([zipSync(files)]), files };
}

test('单包预检沿用当前启用的代码依赖，不提前启用新包', async () => {
    const { g, upload, nodes } = workspace();
    await g.NativeMods.open();
    await upload(sample(g).code);
    nodes.get('main').children[0].children[0].onclick();
    const status = await upload(sample(g, { id: 'dependent', requires: { code: '*' } }).code);
    assert.match(status, /已导入 dependent/);
    assert.doesNotMatch(status, /缺少依赖|暂时无法启动/);
    await nodes.get('#mcSave').onclick();
    const saved = await g.ModLibrary.load();
    assert.deepEqual([...saved.profiles[saved.current].order], ['code@1.0.0']);
});
test('Android 重建 WebView 后仅一次交接重选摘要，过期及错误目标失效，网页沿用会话', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const storage = memoryStorage();
    function fresh(mount = '') {
        const { g } = workspace(a.indexedDB, mount);
        g.parent.AndroidDownload = {};
        g.localStorage = storage;
        return g.NativeMods;
    }
    const mounted = fresh(a.navigations[0][0]),
        digest = 'c'.repeat(64);
    await mounted.switchWorld({}, '', digest);
    const vanilla = fresh();
    assert.equal((await vanilla.consumeWorld()).digest, digest);
    assert.equal(await fresh().consumeWorld(), undefined);
    await mounted.switchWorld({}, '', digest, Date.now() - 1);
    assert.equal(await fresh().consumeWorld(), undefined);
    await mounted.switchWorld({}, '', digest);
    assert.equal(await fresh(a.navigations[0][0]).consumeWorld(), undefined);
    assert.equal(await fresh().consumeWorld(), undefined);
    await mounted.switchWorld({}, '#w=123');
    assert.equal((await fresh().consumeWorld()).hash, '#w=123');
    const web = workspace(a.indexedDB, a.navigations[0][0]).g;
    await web.NativeMods.switchWorld({}, '', digest);
    assert.equal(web.localStorage.getItem('planet-world-transfer'), null);
    assert.ok(web.sessionStorage.getItem('planet-world-transfer'));
});
for (const direct of [true, false])
    test('世界 Worker ' + (direct ? '直接替换' : '脚本入口') + '须握手并在确认页列出路径及摘要', async () => {
        const { g, nodes, upload, navigations, prompts, indexedDB } = workspace();
        const path = 'engine/core/worker.js',
            original = strToU8('/* base */'),
            sha256 = await g.ModOverlay.digest(original);
        const catalog = {
            version: 1,
            build: 'test',
            files: { [path]: { sha256, mime: 'text/javascript', replaceable: true } },
            entries: { world: { path, kind: 'worker', offset: 0 } }
        };
        g.fetch = async (url) =>
            String(url).endsWith('mod-catalog.json')
                ? { ok: true, json: async () => catalog }
                : { ok: true, blob: async () => new Blob([original]) };
        await g.NativeMods.open();
        const { code, files } = direct
            ? sample(g, { replace: [{ target: path, baseSha256: sha256 }] }, { ['override/' + path]: strToU8('/* replacement */') })
            : sample(g, { entries: [{ context: 'world', path: 'test.js' }] });
        const digest = await g.ModOverlay.digest(files[direct ? 'override/' + path : 'add/test.js']);
        const result = await upload(code);
        assert.doesNotMatch(result, /暂时无法启动/);
        nodes.get('main').children[0].children[0].onclick();
        await nodes.get('#mcStart').onclick();
        assert.equal(navigations.length, 1, nodes.get('footer').textContent);
        assert.ok(
            prompts
                .at(-1)
                .includes((direct ? '替换 code ' + path : 'world code mods/code/test.js') + ' SHA-256 ' + digest)
        );
        const api = workspace(indexedDB, navigations[0][0]).g.NativeMods;
        await api.ready;
        assert.equal(api.requiresWorldBoot(), true);
    });
test('并行取回需要的原版入口，跳过替换和未启用项，校验失败不留下挂载或暂存任务', async () => {
    const { g, upload, nodes, navigations } = workspace();
    const original = '<!doctype html><html><head>';
    const sha256 = await g.ModOverlay.digest(strToU8(original));
    const entries = {
        shell: { path: 'index.html', kind: 'html', offset: original.length },
        engine: { path: 'engine/index.html', kind: 'html', offset: original.length },
        globe: { path: 'engine/globe/globe.html', kind: 'html', offset: original.length },
        world: { path: 'engine/core/worker.js', kind: 'worker', offset: 0 }
    };
    const files = Object.fromEntries(Object.values(entries).map(({ path }) => [
        path, { sha256, size: original.length, mime: 'text/html', replaceable: true }
    ]));
    const paths = [];
    let active = 0, peak = 0, broken = false;
    g.fetch = async (url) => {
        if (url.pathname.endsWith('mod-catalog.json')) return Response.json({ version: 1, build: 'test', files, entries });
        paths.push(url.pathname);
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        return new Response(broken && url.pathname.endsWith('engine/') ? 'changed' : original);
    };
    await g.NativeMods.open();
    const target = entries.globe.path;
    const { code } = sample(g, {
        entries: ['shell', 'engine', 'globe'].map((context) => ({ context, path: 'test.js' })),
        replace: [{ target, baseSha256: sha256 }]
    }, { ['override/' + target]: strToU8(original + '<!--planet-mod-entry-->') });
    assert.doesNotMatch(await upload(code), /暂时无法启动/);
    assert.deepEqual(paths.sort(), ['/sub/', '/sub/engine/']);
    assert.equal(peak, 2);
    nodes.get('main').children[0].children[0].onclick();
    await nodes.get('#mcSave').onclick();
    const { codePackages, revision } = await g.ModLibrary.load();
    const { receipt } = await g.ModLaunch.preview(codePackages);
    broken = true;
    await assert.rejects(g.ModLaunch.start(codePackages, revision), /入口已更新.*engine\/index\.html/);
    assert.equal(navigations.length, 0);
    const db = await g.WorldStore.openDb('planet-native-mods-1', 0, 'library');
    const keys = await new Promise((resolve, reject) => {
        const req = db.transaction('library').objectStore('library').getAllKeys();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    assert.deepEqual(keys.filter((key) => /^(job|mount)\//.test(key)), []);
    broken = false;
    await g.ModLaunch.start(codePackages, revision);
    assert.equal(navigations.length, 1);
    assert.equal((await g.ModLibrary.receipt(navigations[0][0])).manifestDigest, receipt.manifestDigest);
});

async function overwriteLibrary(g, key, value) {
    const db = await g.WorldStore.openDb('planet-native-mods-1', 0, 'library');
    await new Promise((resolve, reject) => {
        const tx = db.transaction('library', 'readwrite');
        tx.objectStore('library').put(value, key);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
    });
}

async function mixed() {
    const ctx = workspace(),
        { g, nodes, upload } = ctx;
    await g.NativeMods.open();
    const input = sample(g);
    assert.match(await upload(input.plain), /已导入 plain/);
    assert.match(await upload(input.code), /已导入 code/);
    nodes.get('main').children[0].children[0].onclick();
    nodes.get('main').children[1].children[0].onclick();
    assert.equal(nodes.get('#mcStart').hidden, false);
    await nodes.get('#mcPreview').onclick();
    assert.match(nodes.get('footer').textContent, /检查通过/);
    await nodes.get('#mcExport').onclick();
    assert.match(nodes.get('footer').textContent, /已请求下载组合/);
    return ctx;
}
test('混合 ZIP 导入、导出、保存和版本锁往返；伪造引用整批撤销', async () => {
    const a = await mixed();
    assert.equal(a.navigations.length, 0);
    const blob = a.downloads.at(-1);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const profile = JSON.parse(new TextDecoder().decode(files['profile.json']));
    assert.deepEqual(profile.order, ['plain@1.0.0', 'code@1.0.0']);
    const digest = profile.codePackages[0].content;
    assert.ok(files['packages/' + digest + '.zip']);
    const b = workspace();
    await b.g.NativeMods.open();
    profile.codePackages[0].version = '1.0.1';
    profile.order[1] = 'code@1.0.1';
    files['profile.json'] = strToU8(JSON.stringify(profile));
    assert.match(await b.upload(new Blob([zipSync(files)])), /身份不符/);
    assert.equal((await b.g.ModLibrary.load()).revision, 0);
    assert.equal(b.nodes.get('main').children.length, 0);
    assert.match(await b.upload(blob), /已导入组合/);
    await b.nodes.get('#mcSave').onclick();
    const saved = await b.g.ModLibrary.load();
    assert.equal(saved.profiles[saved.current].pins.code, digest);
    assert.deepEqual(saved.profiles[saved.current].order, ['plain@1.0.0', 'code@1.0.0']);
    assert.equal(b.navigations.length, 0);
    assert.equal(b.g.NativeMods.binding(), undefined);
});
test('挂载页首次核对目录失败后手动重试成功，筛选不会重用过期失败', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const { g, nodes } = workspace(a.indexedDB, a.navigations[0][0]);
    const fetch = g.fetch;
    let reads = 0;
    g.fetch = async (url) => {
        if (++reads === 1) throw Error('Failed to fetch');
        return fetch(url);
    };
    await g.NativeMods.open();
    assert.match(nodes.get('#mcStatus').textContent, /未能核对/);
    assert.equal(nodes.get('#mcStart').hidden, true);
    await nodes.get('#mcPreview').onclick();
    assert.match(nodes.get('footer').textContent, /检查通过/);
    assert.doesNotMatch(nodes.get('#mcStatus').textContent, /未能核对|待启动/);
    nodes.get('#mcFilter').onchange();
    await Promise.resolve();
    assert.equal(reads, 2);
    assert.equal(nodes.get('#mcStart').hidden, true);
    assert.doesNotMatch(nodes.get('#mcStatus').textContent, /未能核对|待启动/);
});

test('挂载中切换筛选和查看详情保留一次预检，快速换包后迟到的结果不再生效', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const { g, nodes, upload, downloads } = workspace(a.indexedDB, a.navigations[0][0]);
    await g.NativeMods.open();
    await upload(sample(g, { id: 'second', name: 'Second' }).code);
    const toggleSecond = () => nodes.get('main').children.at(-1).children[0].onclick();
    const timers = new Set();
    g.setTimeout = (run, delay) => {
        assert.equal(delay, 180);
        timers.add(run);
        return run;
    };
    g.clearTimeout = (run) => timers.delete(run);
    const checks = [];
    const { preview } = g.ModLaunch;
    let release;
    const gate = new Promise((resolve) => {
        release = resolve;
    });
    g.ModLaunch = {
        ...g.ModLaunch,
        preview(...args) {
            const result = preview(...args);
            const task = checks.length === 1 ? Promise.all([result, gate]).then(([plan]) => plan) : result;
            checks.push(task);
            return task;
        }
    };
    function flush() {
        assert.equal(timers.size, 1);
        const [run] = timers;
        timers.delete(run);
        const count = checks.length;
        run();
        assert.equal(checks.length, count + 1);
        return checks.at(-1);
    }
    toggleSecond();
    const [pending] = timers;
    nodes.get('#mcFilter').onchange();
    nodes.get('main').children[0].children[1].onclick();
    assert.deepEqual([...timers], [pending]);
    await flush();
    assert.equal(nodes.get('#mcStart').hidden, false);
    toggleSecond();
    const stale = flush();
    // 原组合的检查仍在途中。快速加入、移出、再加入后只检查最后一次选择。
    toggleSecond();
    toggleSecond();
    toggleSecond();
    await flush();
    release();
    await stale;
    assert.equal(nodes.get('#mcStart').hidden, false);
    assert.match(nodes.get('#mcStatus').textContent, /待启动 2 个代码包/);
    nodes.get('#mcReport').onclick();
    const report = JSON.parse(await downloads.at(-1).text());
    assert.deepEqual(report.plan.packages.map((ref) => ref.id), ['code', 'second']);
});

test('清空组合后迟到的预览不会覆盖按钮或写入诊断', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const { g, nodes, downloads } = workspace(a.indexedDB, a.navigations[0][0]);
    await g.NativeMods.ready;
    const { preview } = g.ModLaunch;
    let release, started;
    const waiting = new Promise((resolve) => { started = resolve; });
    g.ModLaunch = { ...g.ModLaunch, async preview(...args) {
        await new Promise((resolve) => { release = resolve; started(); });
        return preview(...args);
    }};
    const opening = g.NativeMods.open();
    await waiting;
    nodes.get('#mcReset').onclick();
    release();
    await opening;
    nodes.get('#mcReport').onclick();
    const report = JSON.parse(await downloads.at(-1).text());
    assert.deepEqual(report.selected, []);
    assert.equal(report.plan, undefined);
    assert.equal(nodes.get('#mcStart').hidden, false);
});

test('取消启动保留保存结果；运行收据绑定向导，关闭预设仍绑定；跨组合切换只导航一次', async () => {
    const a = await mixed();
    const { g, nodes, navigations } = a;
    g.parent.confirm = () => false;
    await nodes.get('#mcStart').onclick();
    assert.match(nodes.get('footer').textContent, /已保存，未启动/);
    assert.equal((await g.ModLibrary.load()).revision, 1);
    assert.equal(navigations.length, 0);
    assert.match(a.prompts.at(-1), /新增 code mods\/code\/test\.js SHA-256 [a-f0-9]{64}/);
    assert.match(a.prompts.at(-1), /收据 SHA-256 [a-f0-9]{64}/);
    g.parent.confirm = () => true;
    await nodes.get('#mcStart').onclick();
    assert.equal(navigations.length, 1, nodes.get('footer').textContent);
    const mount = navigations[0][0];
    const active = workspace(a.indexedDB, mount);
    await active.g.NativeMods.ready;
    const api = active.g.NativeMods;
    const binding = api.binding();
    assert.equal(binding.packages[0].id, 'code');
    active.g.confirm = () => false;
    const st = { a: {}, modSnapshot: [{}] };
    api.selection()(st);
    assert.equal(st.modSnapshot, undefined);
    assert.deepEqual(st.codeMount, binding);
    await api.open();
    assert.equal(active.nodes.get('#mcStart').hidden, true);
    assert.equal(active.nodes.get('#mcSave').textContent, '保存组合');
    active.nodes.get('#mcReset').onclick();
    assert.equal(active.nodes.get('#mcStart').textContent, '保存并回原版');
    await api.assertWorld(st);
    assert.equal(await api.switchWorld(st), false);
    await assert.rejects(api.assertWorld({}), /原版/);
    assert.equal(await api.switchWorld({}), true);
    assert.deepEqual(active.navigations, [['vanilla']]);
    assert.equal(await g.NativeMods.switchWorld(st, '#world'), true);
    assert.equal(navigations.at(-1)[3], '#world');
    st.codeMount.packages[0].content = '0'.repeat(64);
    await assert.rejects(g.NativeMods.switchWorld(st), /缺少/);
    assert.deepEqual(api.binding(), binding);
});
test('挂载收据缺失时不得当作原版创建世界，非法引用也不得触发导航', async () => {
    const damaged = workspace(new IDBFactory(), 'a'.repeat(64));
    const api = damaged.g.NativeMods;
    await api.ready;
    assert.throws(() => api.binding(), /收据/);
    assert.throws(() => api.selection()({ a: {} }), /收据/);
    await assert.rejects(api.assertWorld({}), /收据/);
    const plain = workspace();
    await assert.rejects(plain.g.NativeMods.switchWorld({ codeMount: { codeKey: 'x', packages: [] } }), /无效/);
    assert.equal(plain.navigations.length, 0);
});

test('首次导入代码前确认升级，取消保留原库，确认时备份原声明式组合', async () => {
    const ctx = workspace(),
        { g, nodes, upload } = ctx;
    await g.NativeMods.open();
    const input = sample(g);
    await upload(input.plain);
    nodes.get('main').children[0].children[0].onclick();
    await nodes.get('#mcSave').onclick();
    await g.NativeMods.open();
    g.confirm = () => false;
    assert.match(await upload(input.code), /已导入/);
    await nodes.get('#mcSave').onclick();
    assert.match(nodes.get('footer').textContent, /取消/);
    assert.equal((await g.WorldStore.openDb('planet-native-mods-1', 0, 'library')).version, 1);
    g.confirm = () => true;
    await nodes.get('#mcSave').onclick();
    const backup = JSON.parse(await ctx.downloads[0].text());
    assert.equal(backup.library, 1);
    assert.equal(backup.data.packages[0].id, 'plain');
    assert.equal(ctx.downloads.length, 1);
    assert.equal((await g.WorldStore.openDb('planet-native-mods-1', 0, 'library')).version, 1);
    await nodes.get('#mcBackup').onclick();
    assert.equal(ctx.downloads.length, 2);
    await nodes.get('#mcSave').onclick();
    assert.equal((await g.WorldStore.openDb('planet-native-mods-1', 0, 'library')).version, 2);
});

test('错误代码包不升级、不备份、不写入暂存块，拒绝未知组合字段与无效引用', async () => {
    const { g, upload, downloads } = workspace();
    await g.NativeMods.open();
    const invalid = sample(g, {}, { 'add/unlisted.js': strToU8('x') });
    assert.match(await upload(invalid.code), /未声明/);
    const profile = (value) => upload(new Blob([zipSync({ 'profile.json': strToU8(JSON.stringify(value)) })]));
    assert.match(await profile({ profile: 2, order: [], packages: [], codePackages: [null] }), /第 1 个/);
    assert.match(await profile({ profile: 2, order: [], packages: [], codePackages: [], extra: 1 }), /未知/);
    assert.match(await upload(new Blob(['{"profile":1,"packages":[],"codePackages":[]}'])), /未知/);
    assert.equal(await g.ModLibrary.version(), 1);
    assert.equal(downloads.length, 0);
    assert.equal((await g.ModLibrary.collect([], false)).count, 0);
});
test('实际收据与声明式互斥时向导和恢复均拒绝；挂载中保存缺少依赖的组合也失败', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const active = workspace(a.indexedDB, a.navigations[0][0]);
    const { g, upload, nodes } = active;
    await g.NativeMods.open();
    const p = { ...JSON.parse(await sample(g).plain.text()), id: 'other', conflicts: ['code'] };
    await assert.rejects(g.NativeMods.assertWorld({ codeMount: g.NativeMods.binding(), modSnapshot: [p] }), /互斥/);
    nodes.get('#mcReset').onclick();
    await upload(new Blob([JSON.stringify({ profile: 1, packages: [p] })]));
    await nodes.get('#mcSave').onclick();
    assert.throws(() => g.NativeMods.selection()({ a: {} }), /互斥/);
    await g.NativeMods.open();
    nodes.get('#mcReset').onclick();
    const other = sample(g, { id: 'othercode', requires: { missing: '*' } });
    assert.match(await upload(other.code), /缺少依赖/);
    nodes.get('main').children.at(-1).children[0].onclick();
    const revision = (await g.ModLibrary.load()).revision;
    await nodes.get('#mcSave').onclick();
    assert.match(nodes.get('footer').textContent, /缺少依赖/);
    assert.equal((await g.ModLibrary.load()).revision, revision);
});
test('跨类型排序不静默忽略，第 257 项启用前阻止修改', async () => {
    const { g, upload, nodes } = workspace();
    await g.NativeMods.open();
    const p = { ...JSON.parse(await sample(g).plain.text()), loadAfter: ['code'] };
    await upload(sample(g).code);
    await upload(new Blob([JSON.stringify({ profile: 1, packages: [p] })]));
    nodes.get('main').children[1].children[0].onclick();
    assert.match(nodes.get('footer').textContent, /跨类型/);
    nodes.get('#mcReset').onclick();
    const list = Array.from({ length: 256 }, (_, i) => ({ ...p, id: 'p' + i, loadAfter: [] }));
    await upload(new Blob([JSON.stringify({ profile: 1, packages: list })]));
    nodes.get('main').children.at(-1).children[0].onclick();
    assert.match(nodes.get('footer').textContent, /256/);
    assert.equal(nodes.get('#mcTotal').textContent, '256');
});
test('旧世界精确导出归档包和过期声明快照，导入保留为非当前组合，缺包列出全部', async () => {
    const a = await mixed();
    await a.nodes.get('#mcSave').onclick();
    const lib = a.g.ModLibrary;
    const saved = await lib.load();
    const ref = saved.codePackages[0].ref;
    const state = {
        modSnapshot: [{ ...saved.packages[0], gameVersions: ['1.0.0'] }],
        codeMount: { codeKey: 'a'.repeat(64), packages: [ref] }
    };
    await lib.commit({ ...saved, codePackages: [], profiles: [{ name: 'A', order: [] }] }, saved.revision);
    const cleaner = workspace(a.indexedDB);
    cleaner.g.WorldStore = {...cleaner.g.WorldStore,init:async()=>{},withWorldSnapshot:fn=>fn([])};
    cleaner.g.Studio = {async *draftStates(){yield state;}};
    await cleaner.g.NativeMods.open();
    await cleaner.nodes.get('#mcCleanup').onclick();
    assert.match(cleaner.nodes.get('footer').textContent,/已移除/);
    assert.ok(await lib.lookup(ref.content));
    const large = Array.from({length:256},(_,i)=>({...saved.packages[0],id:'mod'+i}));
    await assert.rejects(a.g.NativeMods.exportWorldProfile({...state,modSnapshot:large}),/256/);
    await a.g.NativeMods.exportWorldProfile(state);
    const b = workspace();
    await b.g.NativeMods.open();
    assert.match(await b.upload(a.downloads.at(-1)), /未启用备份/);
    await b.nodes.get('#mcSave').onclick();
    const latest = await b.g.ModLibrary.load();
    assert.equal(latest.current, 0);
    assert.equal(latest.profiles[1].pins.code, ref.content);
    state.codeMount.packages = [
        { ...ref, id: 'one', content: 'b'.repeat(64) },
        { ...ref, id: 'two', content: 'c'.repeat(64) }
    ];
    await assert.rejects(a.g.NativeMods.exportWorldProfile(state), /one@.*two@/);
});
test('导出复验重建包内容，篡改清单不生成错误备份', async () => {
    const a = await mixed();
    await a.nodes.get('#mcSave').onclick();
    const lib = a.g.ModLibrary,
        data = await lib.load();
    data.codePackages[0].manifest.name = 'changed';
    await overwriteLibrary(a.g, 'data', data);
    await a.g.NativeMods.open();
    const count = a.downloads.length;
    await a.nodes.get('#mcExport').onclick();
    assert.match(a.nodes.get('footer').textContent, /身份不符/);
    assert.equal(a.downloads.length, count);
});

test('包装后的外壳和引擎入口必须分别确认同一挂载和协议', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const mount = a.navigations[0][0],
        receipt = await a.g.ModLibrary.receipt(mount);
    const { manifestDigest, ...body } = receipt;
    body.files = ['index.html', 'engine/index.html', 'engine/core/worker.js'].map((path) => ({
        path,
        source: 'wrapped'
    }));
    const amended = { ...body, manifestDigest: await a.g.ModOverlay.hash(body) };
    await overwriteLibrary(a.g, 'mount/' + mount, amended);
    const missing = workspace(a.indexedDB, mount).g;
    await assert.rejects(missing.NativeMods.assertWorld({}), /index.html.*未完成/);
    const boot = { ready: true, protocol: 2, mountId: mount };
    const bad = workspace(a.indexedDB, mount).g;
    bad.parent.__modBoot = { ...boot, context: 'shell' };
    bad.__modBoot = { ...boot, context: 'engine', protocol: 1 };
    await assert.rejects(bad.NativeMods.assertWorld({}), /engine\/index.html.*未完成/);
    const ok = workspace(a.indexedDB, mount).g;
    ok.parent.__modBoot = { ...boot, context: 'shell' };
    ok.__modBoot = { ...boot, context: 'engine' };
    await ok.NativeMods.ready;
    assert.equal(ok.NativeMods.binding().codeKey, receipt.codeKey);
    assert.equal(ok.NativeMods.requiresWorldBoot(), true);
});

test('选错 ZIP、存档、嵌套目录和损坏文件时给出不同操作建议，草稿和已保存组合不变', async () => {
    const { g, upload, nodes } = workspace();
    await g.NativeMods.open();
    await upload(sample(g).plain);
    const previous = await g.ModLibrary.load();
    const count = nodes.get('main').children.length;
    for (const [path, expected] of [
        ['photo.jpg', /无法识别此模组.*mod.json/],
        ['world.json', /首页.*导入存档/],
        ['folder/mod.json', /子文件夹.*不要压缩外层文件夹/],
        ['folder/profile.json', /子文件夹/]
    ]) {
        assert.match(await upload(new Blob([zipSync({ [path]: strToU8('{}') })])), expected);
    }
    assert.match(await upload(new Blob(['PK'])), /下载已完成/);
    assert.match(await upload(new Blob(['{"bad":'])), /配置文件写法有误/);
    const details = nodes.get('footer').children.at(-1);
    assert.equal(details.children[0].textContent, '技术详情');
    assert.match(details.children[1].textContent, /JSON 清单语法错误/);
    assert.equal(nodes.get('main').children.length, count);
    assert.deepEqual(await g.ModLibrary.load(), previous);
    assert.match(await upload(sample(g).code), /已导入 code/);
});

test('保存遇到空间不足时保留草稿，浏览器原始报错仅放在详情', async (t) => {
    const { g, nodes, upload } = workspace();
    await g.NativeMods.open();
    await upload(sample(g).plain);
    t.mock.method(require('fake-indexeddb').IDBObjectStore.prototype, 'put', () => {
        throw new DOMException('disk error', 'QuotaExceededError');
    });
    await nodes.get('#mcSave').onclick();
    const footer = nodes.get('footer');
    assert.match(footer.textContent, /存储空间不足.*备份/);
    assert.doesNotMatch(footer.textContent, /disk error|QuotaExceededError/);
    assert.match(footer.children.at(-1).children[1].textContent, /disk error/);
    assert.equal(nodes.get('main').children.length, 1);
});

test('受损挂载重新载入不能解锁，仍可安全导出诊断', async () => {
    const { g, nodes, downloads, upload } = workspace(new IDBFactory(), 'a'.repeat(64));
    await g.NativeMods.open();
    const revision = (await g.ModLibrary.load()).revision;
    assert.equal(nodes.get('#mcReload').disabled, true);
    await nodes.get('#mcReload').onclick();
    assert.equal(nodes.get('#mcRaw').hidden, false);
    assert.doesNotMatch(await upload(sample(g).plain), /已导入/);
    for (const id of ['#mcSave','#mcStart']) await nodes.get(id).onclick();
    assert.equal((await g.ModLibrary.load()).revision, revision);
    nodes.get('#mcReport').onclick();
    assert.match(JSON.parse(await downloads[0].text()).error, /收据/);
});

test('异步返回原版失败撤回交接，失效记录和被禁存储不阻止普通启动', async () => {
    const a = await mixed();
    await a.nodes.get('#mcStart').onclick();
    const { g } = workspace(a.indexedDB, a.navigations[0][0]);
    const key = 'planet-world-transfer';
    g.parent.__modVanilla = async () => { throw Error('navigation failed'); };
    await assert.rejects(g.NativeMods.switchWorld({}, '#w=123'), /navigation failed/);
    assert.equal(g.sessionStorage.getItem(key), null);
    g.sessionStorage.setItem(key,'{');
    assert.equal(await g.NativeMods.consumeWorld(), undefined);
    assert.equal(g.sessionStorage.getItem(key), null);
    g.sessionStorage.getItem = () => { throw Error('denied'); };
    assert.equal(await g.NativeMods.consumeWorld(), undefined);
    Object.defineProperty(g.parent,'AndroidDownload',{get(){throw Error('cross-origin');}});
    assert.equal(await g.NativeMods.consumeWorld(), undefined);
    await assert.rejects(g.NativeMods.switchWorld({}, '#w=123'), /存储/);
});

test('另一窗口卸载包后合并当前组合，按归档正文重新保存',async()=>{
    const a=await mixed(), lib=a.g.ModLibrary;
    await a.nodes.get('#mcSave').onclick();
    const saved=await lib.load();
    await lib.commit({...saved,codePackages:[],profiles:[{name:'other',order:[]}]},saved.revision);
    await a.nodes.get('#mcMerge').onclick();
    assert.match(a.nodes.get('footer').textContent,/已合并/);
    await a.nodes.get('#mcSave').onclick();
    const merged=await lib.load();
    assert.equal(merged.codePackages[0]?.ref.content,saved.codePackages[0].ref.content);
    assert.equal(merged.profiles[0].name,'other');
});

test('停用包缺少规则导致首次绘制失败时，仍可导出原始记录',async()=>{
    const {g,nodes,downloads}=workspace();
    await g.NativeMods.ready;
    const state=await g.ModLibrary.load();
    state.packages.push({id:'damaged',version:'1.0.0'});
    await overwriteLibrary(g,'data',state);
    await g.NativeMods.open();
    assert.equal(nodes.get('#mcRaw').hidden,false);
    await nodes.get('#mcRaw').onclick();
    assert.equal(JSON.parse(await downloads.at(-1).text()).raw.packages[0].id,'damaged');
});

// Each test workspace runs the real worker bundle in memory, without a prior build or a third-party script.
const workerBundle = new vm.Script(
    buildSync({
        entryPoints: [join(root, 'mod-compat-worker.ts')],
        bundle: true,
        write: false,
        format: 'iife'
    }).outputFiles[0].text
);
async function migrationWorkspace(updated, indexedDB) {
    const ctx = workspace(indexedDB);
    const path = 'engine/core/test.js';
    const source = 'let population = 10;\nlet a = 0;\nlet b = 1;\nlet c = 2;\nlet road = 1;\n';
    const current = strToU8(updated ? source.replace('road = 1', 'road = 2') : source);
    const sha256 = await ctx.g.ModOverlay.digest(current);
    const files = { [path]: { sha256, size: current.length, mime: 'text/javascript', replaceable: true } };
    const tasks = [];
    ctx.g.Worker = class {
        constructor() {
            this.env = vm.createContext({
                crypto, TextEncoder, TextDecoder, Uint8Array,
                postMessage: (data) => this.onmessage({ data })
            });
            workerBundle.runInContext(this.env);
        }
        postMessage(task) {
            tasks.push(task.kind);
            this.env.onmessage({ data: structuredClone(task) });
        }
        terminate() {}
    };
    ctx.g.fetch = async (url) => {
        const catalog = { version: 1, build: updated ? 'new' : 'old', files, entries: {} };
        if (String(url).endsWith('mod-catalog.json')) return { ok: true, json: async () => catalog };
        assert.ok(String(url).endsWith(path));
        return { ok: true, arrayBuffer: async () => current.buffer };
    };
    await ctx.g.NativeMods.open();
    const modified = strToU8(source.replace('population = 10', 'population = 20'));
    const { code } = sample(ctx.g, { replace: [{ target: path, baseSha256: sha256 }] }, { ['override/' + path]: modified });
    return { ...ctx, tasks, code, path };
}
test('旧库禁用包每页只查缺一次，首次保存补建缺少的恢复资料', async (t) => {
    const { g, nodes, upload, code, indexedDB } = await migrationWorkspace(false);
    await upload(code);
    await nodes.get('#mcSave').onclick();
    const [pkg] = (await g.ModLibrary.load()).codePackages;
    const [pair] = g.ModLibrary.undoKeys([pkg]);
    const db = await g.WorldStore.openDb('planet-native-mods-1', 0, 'library');
    await new Promise((resolve, reject) => {
        const tx = db.transaction('library', 'readwrite');
        tx.objectStore('library').delete('undo/1/' + pair);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
    });
    const proto = require('fake-indexeddb').IDBObjectStore.prototype;
    const count = t.mock.method(proto, 'count');
    const next = await migrationWorkspace(false, indexedDB);
    await next.nodes.get('#mcSave').onclick();
    await next.g.NativeMods.open();
    await next.nodes.get('#mcSave').onclick();
    assert.deepEqual(next.tasks, ['capture']);
    assert.equal(count.mock.calls.filter(c => c.arguments[0] === 'undo/1/' + pair).length, 1);
});

test('禁用包重装和重新打开后保存启用包均能修复损坏的本地资料', async () => {
    const { g, nodes, upload, code, tasks } = await migrationWorkspace(false);
    await upload(code);
    await nodes.get('#mcSave').onclick();
    assert.deepEqual(tasks, ['capture']);
    const [pkg] = (await g.ModLibrary.load()).codePackages;
    const [pair] = g.ModLibrary.undoKeys([pkg]);
    const [input, base] = pair.split('/');
    const expected = await g.ModLibrary.getUndo(input, base);
    await g.NativeMods.open();
    await nodes.get('#mcSave').onclick();
    assert.deepEqual(tasks, ['capture']);
    for (const action of ['reinstall', 'enable', 'reopen']) {
        await overwriteLibrary(g, 'undo/1/' + pair, { input, base, edits: [] });
        await g.NativeMods.open();
        if (action === 'reinstall') await upload(code);
        if (action === 'enable') nodes.get('main').children[0].children[0].onclick();
        await nodes.get('#mcSave').onclick();
        assert.deepEqual(await g.ModLibrary.getUndo(input, base), expected, action);
        assert.deepEqual(tasks.slice(-2), ['restore', 'capture']);
    }
    await g.NativeMods.open();
    const state = { codeMount: { codeKey: 'a'.repeat(64), packages: [pkg.ref] } };
    g.WorldStore = { ...g.WorldStore, init: async () => {}, withWorldSnapshot: (fn) => fn([{ state }]) };
    g.Studio = { async *draftStates() {} };
    const uninstall = () => nodes.get('#mcDetail').children.find((el) => el.textContent === '卸载').onclick();
    let warning;
    g.confirm = (text) => { warning = text; return false; };
    await uninstall();
    assert.match(warning, /存档或创作草稿仍在使用/);
    assert.equal(nodes.get('#mcTotal').textContent, '1');
    g.confirm = () => true;
    await uninstall();
    assert.equal(nodes.get('#mcTotal').textContent, '0');
    await nodes.get('#mcSave').onclick();
    assert.equal((await g.ModLibrary.load()).codePackages.length, 0);
    await g.NativeMods.open();
    await nodes.get('#mcCleanup').onclick();
    assert.match(nodes.get('footer').textContent, /已移除/);
    assert.ok(await g.ModLibrary.lookup(pkg.ref.content));
    await g.NativeMods.exportWorldProfile(state);
});

test('合并时 Worker 或原文读取故障不会被提示成需要兼容补丁', async () => {
    const { g, nodes, upload, code, path } = await migrationWorkspace(false);
    await upload(code);
    nodes.get('main').children[0].children[0].onclick();
    const { files } = await (await g.fetch('mod-catalog.json')).json();
    const original = new TextDecoder().decode(await (await g.fetch(path)).arrayBuffer());
    const other = sample(g, {
        id: 'other',
        replace: [{ target: path, baseSha256: files[path].sha256 }]
    }, { ['override/' + path]: strToU8(original.replace('road = 1', 'road = 2')) });
    const Worker = g.Worker;
    g.Worker = class { constructor() { throw Error('unavailable'); } };
    assert.match(await upload(other.code), /兼容检查未完成/);
    nodes.get('main').children[1].children[0].onclick();
    const fetch = g.fetch;
    g.fetch = async (url) => {
        if (String(url).endsWith(path)) throw Error('Failed to fetch');
        return fetch(url);
    };
    await nodes.get('#mcPreview').onclick();
    assert.match(nodes.get('footer').textContent, /资源暂时无法读取/);
    for (const reason of ['原版摘要不匹配', '暂存摘要不匹配', '文件缺失或损坏']) {
        g.fetch = async (url) => {
            if (String(url).endsWith(path)) throw Error(reason);
            return fetch(url);
        };
        await nodes.get('#mcPreview').onclick();
        assert.match(nodes.get('footer').textContent, /所需文件缺失或内容有变化/);
    }
    g.Worker = Worker;
    g.fetch = fetch;
    await nodes.get('#mcPreview').onclick();
    assert.match(nodes.get('footer').textContent, /检查通过/);
});

test('旧世界原包未变但新构建合成身份变化，导出前可取消或保留备份', async () => {
    const old = await migrationWorkspace(false);
    await old.upload(old.code);
    old.nodes.get('main').children[0].children[0].onclick();
    await old.nodes.get('#mcStart').onclick();
    const receipt = await old.g.ModLibrary.receipt(old.navigations[0][0]);
    const state = { codeMount: { codeKey: receipt.codeKey, packages: receipt.packages } };
    const next = await migrationWorkspace(true);
    old.g.fetch = next.g.fetch;
    let notice;
    old.g.confirm = (message) => { notice = message; return false; };
    await assert.rejects(old.g.NativeMods.exportWorldProfile(state), /已取消导出/);
    assert.match(notice, /旧世界绑定的组合不同/);
    assert.equal(old.downloads.length, 0);
    old.g.confirm = () => true;
    await old.g.NativeMods.exportWorldProfile(state);
    assert.equal(old.downloads.length, 1);
    assert.equal(old.tasks.filter((t) => t === 'merge').length, 1);
});

test('profile 3 换机先按草稿还原再预览，取消不写入，保存后新原版与作者修改共同生效', async () => {
    const old = await migrationWorkspace(false);
    await old.upload(old.code);
    old.nodes.get('main').children[0].children[0].onclick();
    await old.nodes.get('#mcSave').onclick();
    assert.deepEqual(old.tasks, ['capture']);
    await old.g.NativeMods.open();
    await old.nodes.get('#mcSave').onclick();
    assert.deepEqual(old.tasks, ['capture', 'restore'], '重新打开后首次保存只验证完好的资料，无需重新捕获');
    await old.g.NativeMods.open();
    await old.nodes.get('#mcExport').onclick();
    const blob = old.downloads.at(-1);
    assert.ok(blob, old.nodes.get('footer').textContent);
    const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const profile = JSON.parse(new TextDecoder().decode(zip['profile.json']));
    assert.equal(profile.profile, 3);
    const [undo] = profile.undo;
    const { g, tasks, upload, nodes, navigations, path } = await migrationWorkspace(true);
    const lib = g.ModLibrary;
    for (const bad of [[undo, undo], [{ ...undo, base: '0'.repeat(64) }], [{ ...undo, edits: [] }]]) {
        zip['profile.json'] = strToU8(JSON.stringify({ ...profile, undo: bad }));
        assert.doesNotMatch(await upload(new Blob([zipSync(zip)])), /已导入/);
        assert.equal(nodes.get('main').children.length, 0);
    }
    assert.doesNotMatch(await upload(blob), /暂时无法启动/);
    assert.ok(tasks.includes('merge'));
    assert.equal(await lib.getUndo(undo.input, undo.base), undefined);
    nodes.get('#mcClose').onclick();
    await g.NativeMods.open();
    assert.equal(nodes.get('main').children.length, 0);
    assert.match(await upload(blob), /已导入组合/);
    await nodes.get('#mcStart').onclick();
    assert.equal(navigations.length, 1, nodes.get('footer').textContent);
    assert.deepEqual(await lib.getUndo(undo.input, undo.base), undo);
    const receipt = await lib.receipt(navigations[0][0]);
    const result = await (await lib.getBlob(receipt.files.find((f) => f.path === path).digest)).text();
    assert.match(result, /population = 20/);
    assert.match(result, /road = 2/);
});

test('仅在明确同意后跳过可选恢复资料，配额不足不得丢弃导入备份所需记录', async (t) => {
    const { g, nodes, upload, code, downloads } = await migrationWorkspace(false);
    await upload(code);
    nodes.get('main').children[0].children[0].onclick();
    await nodes.get('#mcExport').onclick();
    const proto = require('fake-indexeddb').IDBObjectStore.prototype;
    const put = proto.put;
    t.mock.method(proto, 'put', function (value, k) {
        if (k.startsWith('undo/')) throw new DOMException('quota', 'QuotaExceededError');
        return put.call(this, value, k);
    });
    const other = await migrationWorkspace(true);
    await other.upload(downloads.at(-1));
    await other.nodes.get('#mcSave').onclick();
    assert.equal((await other.g.ModLibrary.load()).revision, 0);
    assert.match(other.nodes.get('footer').textContent, /存储空间不足/);
    g.confirm = (notice) => !notice.includes('跳过本次补建');
    await nodes.get('#mcSave').onclick();
    assert.equal((await g.ModLibrary.load()).revision, 0);
    g.confirm = () => true;
    await nodes.get('#mcSave').onclick();
    assert.equal((await g.ModLibrary.load()).revision, 1);
});

test('播放集独立保存，复制后禁用、排序和移出不影响原集', async () => {
    const { g, nodes, upload } = workspace();
    await g.NativeMods.open();
    const click = (id) => nodes.get('#mc' + id).onclick();
    const row = (i, j = 0) => nodes.get('main').children[i].children[j].onclick();
    const plain = JSON.parse(await sample(g).plain.text());
    await upload(new Blob([JSON.stringify({ profile: 1, packages: [plain, { ...plain, id: 'second' }] })]));
    g.prompt = () => '空白';
    click('New');
    assert.equal(nodes.get('#mcTotal').textContent, '0');
    row(0);
    row(1);
    g.prompt = () => '副本';
    click('Copy');
    row(0);
    const filter = nodes.get('#mcFilter');
    filter.value = 'off';
    filter.onchange();
    row(0, 3);
    assert.equal(filter.value, 'off');
    filter.value = 'on';
    filter.onchange();
    row(0, 3);
    assert.equal(filter.value, 'on');
    row(0, 2);
    const notice = await upload(sample(g).plain);
    assert.match(notice, /当前播放集.*开关/);
    assert.doesNotMatch(notice, /点「加入」/);
    await click('Save');
    await g.NativeMods.open();
    const { profiles, current } = await g.ModLibrary.load();
    const [a, b] = ['plain@1.0.0', 'second@1.0.0'];
    assert.equal(profiles[current].name, '副本');
    assert.deepEqual(profiles[current].order, [b]);
    assert.deepEqual(profiles[current].members, [b, a]);
    click('Playset');
    row(1);
    row(0, 4);
    nodes.get('#mcSets').children[current - 1].onclick();
    assert.equal(nodes.get('#mcTotal').textContent, '2');
    await click('Save');
    const saved = await g.ModLibrary.load();
    assert.deepEqual(saved.profiles[current].order, [a]);
    assert.deepEqual(saved.profiles[current - 1].order, [a, b]);
});

test('卸载前置包只停用依赖项，并提示声明式存档和草稿引用', async () => {
    const { g, nodes, upload, prompts } = workspace();
    await g.NativeMods.open();
    const p = JSON.parse(await sample(g).plain.text());
    const dependent = { ...p, id: 'other', requires: { plain: '*' } };
    await upload(new Blob([JSON.stringify({ profile: 1, packages: [p, dependent] })]));
    const state = { modSnapshot: [p] };
    g.WorldStore = { ...g.WorldStore, init: async () => {}, withWorldSnapshot: (fn) => fn([{ state }]) };
    g.Studio = { async *draftStates() { yield state; } };
    await nodes.get('#mcDetail').children.find((el) => el.textContent === '卸载').onclick();
    assert.match(prompts.at(-1), /2 份存档或创作草稿.*[\s\S]*同时禁用 other/);
    await nodes.get('#mcSave').onclick();
    const saved = await g.ModLibrary.load();
    assert.deepEqual(saved.profiles[saved.current].order, []);
    assert.deepEqual(saved.profiles[saved.current].members, ['other@1.0.0']);
});
