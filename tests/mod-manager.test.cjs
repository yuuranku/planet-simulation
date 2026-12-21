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
