'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const { IDBFactory, IDBDatabase, IDBObjectStore } = require('fake-indexeddb');

// 只复用编译结果，每次启动仍创建全新的窗口和模块状态。
function uiScript(name) {
    const filename = path.resolve(__dirname, '../src/ui', name + '.ts');
    return new vm.Script(esbuild.transformSync(fs.readFileSync(filename, 'utf8'), { loader: 'ts' }).code, { filename });
}
const repositoryScript = uiScript('world-repository');
const storeScript = uiScript('world-store');

function bootStore(WorldRepository, indexedDB, { localStorage, navigator = {}, seed = 7, record = {} } = {}) {
    const window = {
        WorldRepository, indexedDB, localStorage,
        BuiltinEarth: { matches: () => false, newSeed: () => seed, record, state: () => ({}) }
    };
    storeScript.runInNewContext({ window, console, navigator, Blob, structuredClone });
    return window.WorldStore;
}

function repository(env = {}) {
    const rows = new Map();
    const bridge = {
        ping: () => 'ok',
        putBlob() {},
        getBlob() {},
        deleteBlob() {},
        putKV(store, key, value) {
            rows.set(store + '/' + key, value);
            return true;
        },
        getKV(store, key) {
            return rows.get(store + '/' + key) ?? null;
        },
        deleteKV(store, key) {
            return rows.delete(store + '/' + key);
        },
        listKV(store) {
            return JSON.stringify(
                [...rows.keys()].filter((k) => k.startsWith(store + '/')).map((k) => k.slice(store.length + 1))
            );
        }
    };
    function restart(indexedDB = env.indexedDB, WorldStore = env.WorldStore) {
        const window = { AndroidWorldData: bridge, indexedDB, localStorage: env.localStorage, WorldStore };
        repositoryScript.runInNewContext({ window, crypto, TextEncoder, Blob, setInterval, clearInterval, console, ...env });
        return window.WorldRepository;
    }
    const api = restart();
    const key = 'w=1&code=v1.hash';
    const cityKey = 'city-layouts/' + JSON.stringify([api.cityWorldIdForKey(key), 'a']);
    function save(importId) {
        rows.set('world-store/worlds', JSON.stringify([{ key, importId }]));
    }
    const layouts = [{ cityId: 'a', record: { v: 2 } }];
    async function commitImport(items = layouts) {
        const id = await api.stagePackImport(key, false, items);
        assert.ok(id);
        save(id);
        return id;
    }
    return { rows, key, cityKey, save, api, restart, layouts, bridge, commitImport };
}

test('布局日志只凭主存档 importId 向前提交，未提交时保留旧布局', async () => {
    const f = repository();
    const old = JSON.stringify({ v: 1 });
    f.rows.set(f.cityKey, old);
    const id = await f.api.stagePackImport(f.key, false, f.layouts);
    assert.ok(id);
    assert.equal(f.rows.get(f.cityKey), old);
    // 主记录未变，确认没有提交方可清理。
    await f.restart().resumePackImports();
    assert.equal(f.rows.get(f.cityKey), old);
    assert.ok(![...f.rows.keys()].some((k) => k.startsWith('meta/pack-import/')));
    const second = await f.commitImport();
    await f.restart().resumePackImports(second);
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
    assert.equal(await f.api.stagePackImport(f.key, false, f.layouts), undefined);
    await f.restart().resumePackImports();
});

test('恢复时拒绝第三个值与损坏的暂存块，保留恢复凭据', async () => {
    const f = repository();
    const id = await f.commitImport();
    f.rows.set(f.cityKey, '{"v":3}');
    await assert.rejects(f.restart().resumePackImports(), /其他窗口/);
    assert.equal(f.rows.get(f.cityKey), '{"v":3}');
    const prefix = 'meta/pack-import/' + id + '/';
    f.rows.set(prefix + '0', '{}');
    await assert.rejects(f.restart().resumePackImports(), /恢复块/);
    assert.ok(f.rows.has(prefix + 'manifest'));
});

test('原生城图写入失败后重启补完，不能只凭 put 返回值报成功', async () => {
    const f = repository();
    const id = await f.commitImport();
    const write = f.bridge.putKV;
    f.bridge.putKV = () => true;
    await assert.rejects(f.restart().resumePackImports(id), /副本/);
    f.bridge.putKV = write;
    await f.restart().resumePackImports(id);
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
});

test('解码原请求号是唯一提交令牌，取消和迟到回调不会覆盖下一次解码', async () => {
    const read = (part) =>
        fs.readFileSync(path.resolve(__dirname, '../src/sim/parts/worker/' + part + '-body.ts'), 'utf8');
    const head = read('01');
    const decl = head.slice(head.indexOf('interface StagedWorldPack'), head.indexOf('let packSnapshotTimer'));
    const code = esbuild.transformSync(decl + read('06'), { loader: 'ts' }).code;
    const deferred = new Map();
    const box = {
        GWor: {
            WorldSnapshot: {},
            WorldPackage: {
                decodeFull(file, codec, opts) {
                    return new Promise((resolve, reject) => deferred.set(file, { resolve, reject, opts }));
                }
            }
        }
    };
    vm.runInNewContext(code, box);
    const events = [];
    const send = (type, id, token) => box.handle({ type, id, file: id, token, cfg: {} }, (msg) => events.push(msg));
    send('decodeWorldPack', 41);
    send('decodeWorldPack', 42);
    assert.equal(events.filter((e) => e.id === 41 && e.type === 'error').length, 1);
    deferred.get(41).opts.onProgress('late', 0.5);
    deferred.get(41).resolve({});
    send('discardWorldPack', 44, 41);
    send('discardWorldPack', 45);
    deferred.get(42).resolve({ state: { codeMount: { codeKey: 'abc' } } });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(events.filter((e) => e.id === 41).length, 1);
    assert.equal(events.find((e) => e.id === 42).token, 42);
    send('commitWorldPack', 46, 42);
    assert.match(events.at(-1).message, /过期/);
    send('decodeWorldPack', 47);
    send('discardWorldPack', 48, 47);
    deferred.get(47).reject(new Error('late'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(events.filter((e) => e.id === 47).length, 1);
    assert.match(events.find((e) => e.id === 47).message, /取消/);
});

function uiFragment(from, until, env, file = 'main/03-body.ts') {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/ui/parts', file), 'utf8');
    const start = src.indexOf(from);
    const end = src.indexOf(until, start);
    assert.ok(start >= 0 && end > start);
    vm.runInNewContext(esbuild.transformSync(src.slice(start, end), { loader: 'ts' }).code, env);
    return env;
}

test('地球设置在代码窗口只复制问卷，原版和已建副本沿用各自实际重摇来源', () => {
    const binding = { codeKey: 'a'.repeat(64) };
    let active = binding;
    const calls = [];
    const box = uiFragment('function rebuildEarth(', 'function worldThumb(', {
        structuredClone, recordOf:()=>null,
        generate: (...args) => calls.push(args),
        G: {
            NativeMods: { binding: () => active,selection:()=>st=>{st.modSnapshot=[{id:'preset'}]} },
            Home:{snapshot:()=>({})},RelLib:{snapshot:()=>({})},SpeciesLib:{snapshot:()=>({})},Config:{encode:()=> 'copy'},
            BuiltinEarth: { state: (seed) => ({ seed, earthReference: true }) }
        }
    });
    const personal = { builtin: true, key: 'personal', markers: ['keep'] };
    const source = {
        seed: 33,
        earthReference: true,
        custom: { climate: 1 },
        creation: { pack: 'private' },
        rolls: { a: 1 }
    };
    box.rebuildEarth(personal, source);
    const [copy] = calls[0];
    assert.equal(copy.codeMount, binding);
    assert.equal(copy.modSnapshot[0].id,'preset');
    assert.equal(copy.earthReference, true);
    assert.equal(copy.seed, 33);
    assert.deepEqual(copy.custom, source.custom);
    assert.notEqual(copy.custom, source.custom);
    assert.equal(copy.creation, undefined);
    assert.equal(source.creation.partial, undefined);
    assert.equal(calls[0].length, 1);
    box.rebuildEarth({ key: 'copy' }, copy);
    assert.equal(calls[1][3].reroll.oldKey, 'copy');
    active = null;
    box.rebuildEarth(personal, source);
    assert.equal(calls[2][3].reroll.oldKey, 'personal');
});

test('导入持锁到写入回调，错误后可重试，过期持久化回调不释放其他记录的锁', async () => {
    const locks = [];
    const box = uiFragment('let pendingSave =', 'async function persistWorld(', {
        pendingGeneration: null, setTimeout, clearTimeout, window:{dispatchEvent(){}},Event,
        appMain: { state: {} }, toastMain() {},
        G: {},
        navigator: {
            locks: {
                async request(name, ...args) {
                    assert.ok(!locks.includes(name));
                    locks.push(name);
                    try {
                        return await args.at(-1)();
                    } finally {
                        assert.equal(locks.pop(), name);
                    }
                }
            }
        }
    });
    box.sessionStorage = { getItem:()=>'{', removeItem(){} };
    assert.equal(box.reselectWorld(), undefined);
    Object.defineProperty(box,'sessionStorage',{get(){throw Error('denied');}});
    assert.equal(box.reselectWorld(), undefined);
    box.clearReselectWorld();
    box.setTimeout = () => assert.fail('发布世界后不能靠定时器释放锁');
    const rec = { key: 'world' };
    const work = () => box.withWorldLocks(() => box.awaitImportedSave(rec, async () => {}));
    const fail = work();
    box.settleWorldImport({}, new Error('stale'));
    assert.deepEqual(locks, ['planet-storage', 'planet-world-save']);
    box.settleWorldImport(undefined, new Error('cancelled'));
    await assert.rejects(fail, /cancelled/);
    assert.deepEqual(locks, []);
    box.persistWorld = async () => {
        throw new Error('quota');
    };
    box.appMain.importReadOnly = true;
    const retry = work();
    await assert.rejects(box.saveWorld(true, undefined, undefined, rec), /quota/);
    await assert.rejects(retry, /quota/);
    assert.equal(await box.saveWorld(), undefined);
    assert.equal(box.appMain.importReadOnly, true);
    assert.deepEqual(locks, []);
    box.persistWorld = async () => rec;
    const ok = work();
    await box.saveWorld(true, undefined, undefined, rec);
    await ok;
    assert.equal(box.appMain.importReadOnly, false);
    delete box.navigator.locks;
    let busy=false, saves=0;
    box.G.Config={encode:()=>rec.key};
    box.G.WorldRepository={resumePackImports:async()=>{},pendingLayout:()=>false,async withStorageLease(run){
        if(busy)throw Error('重入');
        busy=true;
        try{return await run();}finally{busy=false;}
    }};
    box.persistWorld=async()=>++saves;
    assert.deepEqual(await Promise.all([box.saveWorld(),box.saveWorld()]),[1,2]);
    assert.deepEqual(locks, []);
});

test('旧草稿不自动绑定运行组合，联动编辑还须复核当前世界', async () => {
    const G = {NativeMods: {async assertWorld(state) {
        if (state.codeMount !== 'A') throw Error('组合不匹配');
    }}};
    const app = {state: {codeMount:'B'}};
    const box = uiFragment('async function assertDraftBinding(', 'function cfgFor(', {G, app}, 'creation-studio/05-body.ts');
    const draft = {baseState:{codeMount:'A'}};
    await box.assertDraftBinding(draft, false);
    await assert.rejects(box.assertDraftBinding({}, false), /组合不匹配/);
    await assert.rejects(box.assertDraftBinding(draft, true), /组合不匹配/);
    app.state.codeMount = 'A';
    await box.assertDraftBinding(draft, true);
    delete G.NativeMods;
    await assert.rejects(box.assertDraftBinding(draft, false), /无法验证/);
});

test('中断暂存和中断清理留下的编号块可回收，损坏清单的块仍保留', async () => {
    const f = repository();
    const put = f.bridge.putKV;
    f.bridge.putKV = (store, key, value) => !key.endsWith('/1') && put(store, key, value);
    await assert.rejects(
        f.api.stagePackImport(f.key, false, [...f.layouts, { cityId: 'b', record: { v: 2 } }]),
        /无法保存/
    );
    f.bridge.putKV = put;
    assert.equal(f.rows.size, 1);
    const pending = 'meta/pack-import/' + crypto.randomUUID() + '/';
    f.rows.set(pending + 'manifest', '{}');
    f.rows.set(pending + '0', 'keep');
    await assert.rejects(f.restart().resumePackImports(), /清单损坏/);
    assert.deepEqual([...f.rows.keys()], [pending + 'manifest', pending + '0']);
    f.rows.clear();
    const id = await f.commitImport();
    const remove = f.bridge.deleteKV;
    f.bridge.deleteKV = (store, key) => !key.endsWith('/0') && remove(store, key);
    await assert.rejects(f.restart().resumePackImports(id), /清理/);
    assert.ok(f.rows.has('meta/pack-import/' + id + '/0'));
    f.bridge.deleteKV = remove;
    await f.restart().resumePackImports();
    assert.equal(f.rows.has('meta/pack-import/' + id + '/0'), false);
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
});

test('原生真源标记不可读时拒绝回退，恢复后重试，后续探活失败也不写旧库', async () => {
    const f = repository();
    f.rows.set('meta/native-source-v1', '{"verified":true}');
    f.save('current');
    const get = f.bridge.getKV;
    f.bridge.getKV = (store, key) => (store === 'meta' ? null : get(store, key));
    const hints = new Map();
    const localStorage = { getItem: (k) => hints.get(k), setItem: (k, v) => hints.set(k, v) };
    const boot = () => bootStore(f.restart(), undefined, { localStorage, seed: 1 });
    const store = boot();
    await assert.rejects(store.init(), /原生记录读取失败/);
    await assert.rejects(store.save([]), /尚未初始化/);
    f.bridge.getKV = get;
    await store.init();
    assert.equal(store.list()[1].key, f.key);
    f.bridge.ping = () => 'offline';
    const offline = boot();
    await assert.rejects(offline.init(), /原生存储暂不可用/);
    await assert.rejects(offline.save([]), /尚未初始化/);
});

test('原生引用列表或内容不可读时，清理必须在第一次删除之前中止', async () => {
    const { rows, bridge, api } = repository();
    const hash = 'a'.repeat(64);
    const deleted = [];
    bridge.deleteBlob = key => deleted.push(key);
    bridge.listBlobs = () => JSON.stringify([hash]);
    rows.set('snapshots/good', JSON.stringify({ bodyHash: hash }));
    const list = bridge.listKV;
    for (const store of ['snapshots', 'versions', 'drafts']) {
        bridge.listKV = name => name === store ? null : list(name);
        await assert.rejects(api.purgeOrphans([], {}), /原生存储目录/);
    }
    bridge.listKV = list;
    rows.set('snapshots/bad', '!kv-read-error');
    await assert.rejects(api.purgeOrphans([], {}), /原生资源索引/);
    rows.set('snapshots/bad', '{}');
    await assert.rejects(api.purgeOrphans([], {}), /停止清理/);
    rows.delete('snapshots/bad');
    rows.set('world-store/earth-reference-hash', 'truncated');
    await assert.rejects(api.purgeOrphans([], {}), /地球档案引用/);
    rows.delete('world-store/earth-reference-hash');
    assert.equal((await api.scanOrphans([], {})).totalCount, 0);
    assert.deepEqual(deleted, []);
});

test('世界清单写入同步配额异常保留原始错误、回滚并允许重试', async (t) => {
    const repo = { detectNative:async()=>false, assertWritable:async()=>{}, withStorageLease:run=>run() };
    const store = bootStore(repo, new IDBFactory(), { seed: 1, record: { key: 'earth' } });
    await store.init();
    await store.save([{ key: 'before' }]);
    const put = IDBObjectStore.prototype.put;
    const mock = t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
        if (args[1] === 'worlds') throw new DOMException('quota', 'QuotaExceededError');
        return put.apply(this, args);
    });
    await assert.rejects(store.save([{ key: 'after' }]), { name: 'QuotaExceededError' });
    assert.equal(store.list()[1].key, 'before');
    assert.equal(await store.withWorldSnapshot(rows=>rows[0].key), 'before');
    mock.mock.restore();
    await store.save([{ key: 'after' }]);
    assert.equal(store.list()[1].key, 'after');
});

test('缺少 randomUUID 时可取得目录租约并使用标准 UUID 恢复导入', async () => {
    const f = repository({
        indexedDB: new IDBFactory(),
        crypto: { getRandomValues: crypto.getRandomValues.bind(crypto), subtle: crypto.subtle }
    });
    await f.api.withStorageLease(async () => {
        await assert.rejects(f.api.withStorageLease(async () => {}), /其他窗口/);
        const id = await f.api.stagePackImport(f.key, false, f.layouts);
        assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        f.save(id);
        await f.api.resumePackImports(id);
    });
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
});

test('Android 部分目录可浏览健康记录，禁止据此清理或恢复', async () => {
    const { api, bridge } = repository();
    bridge.listKV = () => JSON.stringify({ incomplete: true, keys: ['healthy'] });
    assert.deepEqual([...await api.nativeListKV('snapshots')], ['healthy']);
    await assert.rejects(api.nativeListKVWithValues('snapshots', true), /原生存储目录/);
    await assert.rejects(api.resumePackImports(), /原生存储目录/);
});

test('首次迁移不把残缺目录、旧库占用或摘要能力缺失当成空库', async () => {
    const f = repository();
    const list = f.bridge.listKV;
    const state = { worlds: [{ key: f.key }] };
    for (const store of ['city-layouts', 'photos', 'versions', 'drafts', 'entities']) {
        f.bridge.listKV = name => name === store ? JSON.stringify({ incomplete: true, keys: [] }) : list(name);
        assert.equal((await f.api.ensureNativePrimary(state)).active, false);
        assert.equal(f.rows.size, 0);
    }
    f.bridge.listKV = list;
    assert.equal((await f.api.ensureNativePrimary(state)).verified, true);

    const noDigest = repository({ crypto: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
    assert.match((await noDigest.api.ensureNativePrimary(state)).error, /SHA-256/);
    assert.equal(noDigest.rows.size, 0);

    const blocked = repository({ indexedDB: {
        databases: async () => [{ name: 'planet-evidence-1' }],
        open() {
            const request = {};
            queueMicrotask(() => request.onblocked());
            return request;
        }
    } });
    assert.match((await blocked.api.ensureNativePrimary(state)).error, /planet-evidence-1/);
    assert.equal(blocked.rows.size, 0);
});

test('旧世界库无法打开时不确认首次迁移，已切换的原生库仍可使用', async () => {
    const f = repository();
    const store = bootStore(f.api, { open() { throw Error('offline'); } }, { seed: 1 });
    await assert.rejects(store.init(), /暂停首次迁移/);
    assert.equal(f.rows.size, 0);
    f.rows.set('meta/native-source-v1', '{"verified":true}');
    f.save('current');
    await store.init();
    assert.equal(store.list()[1].key, f.key);
});

test('storage generation tolerates denied access at startup but stops writes on a change', async () => {
    let denied = true;
    const localStorage = { getItem() {
        if (denied) throw new Error('SecurityError');
        return null;
    } };
    const { api, restart } = repository({ localStorage });
    await api.assertWritable();
    denied = false;
    await assert.rejects(api.assertWritable(), /切换存档目录/);
    const reopened = restart();
    denied = true;
    await assert.rejects(reopened.assertWritable(), /切换存档目录/);
});

test('首次原生迁移先恢复浏览器中主世界已提交、城图未落盘的导入', async () => {
    const indexedDB = new IDBFactory();
    const f = repository({ indexedDB, WorldStore: { isNative: () => false } });
    f.bridge.ping = () => 'offline';
    const browser = bootStore(f.restart(), indexedDB);
    await browser.init();
    const importId = await f.api.stagePackImport(f.key, false, f.layouts);
    await browser.save([{ key: f.key, importId }]);
    f.bridge.ping = () => 'ok';
    const native = bootStore(f.restart(), indexedDB);
    await native.init();
    assert.equal(native.isNative(), true);
    assert.equal(JSON.parse(f.rows.get(f.cityKey) ?? 'null')?.v, 2);
    assert.ok(f.rows.has('meta/native-source-v1'));
});

test('另一个窗口持有目录租约时首次迁移不写入，释放后重试', async () => {
    const indexedDB = new IDBFactory();
    const f = repository({ indexedDB });
    const store = bootStore(f.restart(), indexedDB);
    await f.api.withStorageLease(async () => {
        await assert.rejects(store.init(), /其他窗口/);
        assert.equal(f.rows.size, 0);
    });
    await store.init();
    assert.equal(store.isNative(), true);
});

test('首次迁移读取目录和写入完成标记都在同一把独占锁内', async () => {
    const indexedDB = new IDBFactory();
    const navigator = {};
    const f = repository({ indexedDB, navigator });
    let held = false;
    const events = [];
    for (const name of ['getKV','putKV']) {
        const original = f.bridge[name];
        f.bridge[name] = (...args) => {
            events.push([name, args[1], held]);
            return original(...args);
        };
    }
    navigator.locks = { async request(name, run) {
        assert.equal(name, 'planet-storage');
        held = true;
        try { return await run(); } finally { held = false; }
    } };
    const store = bootStore(f.restart(), indexedDB, { navigator });
    await store.init();
    assert.ok(events.some(([op,key]) => op === 'putKV' && key === 'native-source-v1'));
    assert.ok(events.every(([, , locked]) => locked));
});

test('搬迁目录前在独占锁内恢复城图，恢复失败不发出复制或清理请求', async () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../site/app/site.js'), 'utf8');
    const start = source.indexOf('const change = async () => {', source.indexOf('const cleanupOld = modeVal'));
    const end = source.indexOf('const res = await lockedChange();', start);
    assert.ok(start > 0 && end > start);
    for (const webLocks of [true, false]) {
        const f = repository();
        const id = await f.commitImport();
        const part = 'meta/pack-import/' + id + '/0';
        const original = f.rows.get(part);
        f.rows.delete(part);
        const events = [];
        let held = false;
        async function lock(run) {
            assert.equal(held, false);
            held = true;
            try { return await run(); } finally { held = false; }
        }
        const repositoryApi = {
            ...f.api, withStorageLease: lock,
            resumePackImports: async () => {
                assert.ok(held);
                events.push('resume');
                await f.api.resumePackImports();
            }
        };
        const run = vm.runInNewContext('(async () => {' + source.slice(start,end) + 'return lockedChange();})', {
            modeVal: 'migrate', targetPath: 'B', cleanupOld: true, storageInfo: { currentDir: 'A' },
            engine: { contentWindow: { WorldRepository: repositoryApi } },
            ensureEngine: async () => { assert.equal(held, false); },
            navigator: webLocks ? { locks: { request: (name, fn) => { assert.equal(name,'planet-storage'); return lock(fn); } } } : {},
            localStorage: { setItem() {} }, crypto,
            fetch: async url => {
                assert.ok(held);
                if (url.endsWith('/location')) return Response.json({ currentDir: 'A' });
                assert.ok(url.endsWith('/location/set'));
                assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
                assert.ok(![...f.rows.keys()].some(k => k.startsWith('meta/pack-import/')));
                events.push('copy');
                return Response.json({});
            }
        });
        await assert.rejects(run(), err => err.message.includes('搬迁目录') && err.message.includes(f.key));
        assert.deepEqual(events, ['resume']);
        f.rows.set(part, original);
        await run();
        assert.deepEqual(events, ['resume', 'resume', 'copy']);
    }
});

test('原生导入中断后可换浏览器、无 IDB 或仅有新 IDB 恢复，新旧日志都支持', async () => {
    for (const legacy of [false, true]) for (const target of [null, new IDBFactory()]) {
        const f = repository({ indexedDB: new IDBFactory() });
        const first = await f.commitImport([{cityId:'a',record:{v:1}}]);
        await f.api.resumePackImports(first);
        const id = await f.commitImport();
        const prefix = 'meta/pack-import/' + id + '/';
        const delta = JSON.parse(f.rows.get(prefix + '0'));
        assert.ok(delta.original.native);
        if (legacy) {
            const body = JSON.stringify({...delta, original: Array(3).fill(delta.original.native)});
            const manifest = JSON.parse(f.rows.get(prefix + 'manifest'));
            manifest.hashes[0] = require('node:crypto').createHash('sha256').update(body).digest('hex');
            f.rows.set(prefix + '0', body);
            f.rows.set(prefix + 'manifest', JSON.stringify(manifest));
        }
        const api = f.restart(target);
        await api.resumePackImports(id);
        assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
        assert.ok(!f.rows.has(prefix + 'manifest'));
        assert.equal(await api.stagePackImport(f.key, false, f.layouts), undefined);
    }
});

test('浏览器回退时按原生世界凭据恢复原生日志，不写入浏览器城图', async () => {
    const f = repository();
    const id = await f.commitImport();
    const db = new IDBFactory();
    const api = f.restart(db, {isNative: () => false});
    await api.resumePackImports(id);
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v, 2);
    assert.ok(!(await db.databases()).some(x => x.name === 'world-atlas-city-layouts-v3'));
    assert.equal(api.pendingLayout(f.key), false);
});

test('释放租约失败保留成功结果及操作本身的错误', async (t) => {
    const transaction = IDBDatabase.prototype.transaction;
    let remaining = Infinity;
    t.mock.method(IDBDatabase.prototype, 'transaction', function (...args) {
        if (--remaining === 0) throw Error('connection closed');
        return transaction.apply(this,args);
    });
    const make = () => repository({indexedDB:new IDBFactory()}).api;
    assert.equal(await make().withStorageLease(async () => { remaining=2; return 7; }), 7);
    await assert.rejects(make().withStorageLease(async () => { remaining=1; throw Error('original'); }), /original/);
});

test('纯原生 Android 无浏览器库时仍可保存、恢复，按复合键字节数拒绝过长编号', async () => {
    const f = repository();
    f.rows.set('meta/native-source-v1','{}');
    const store = bootStore(f.api, undefined);
    await store.init();
    assert.ok(store.isNative());
    await f.api.withStorageLease(async () => {
        await assert.rejects(f.api.stagePackImport(f.key,false,[{cityId:'城'.repeat(1365),record:{}}]), /编号过长/);
        assert.equal(f.rows.has('world-store/worlds'), false);
        const importId = await f.api.stagePackImport(f.key,false,f.layouts);
        await store.save([{key:f.key,importId}]);
        await f.api.resumePackImports(importId);
    });
    assert.equal(JSON.parse(f.rows.get(f.cityKey)).v,2);
});

test('导入已结束时只接收当前世界的延迟图层', () => {
    const env = { appMain:{data:{},_worldGen:2,topic:()=>''}, importReading:false,
        map:{buildPaths(){},draw(){},scheduleFrame(){}}, window:{dispatchEvent(){}}, Event };
    uiFragment('function onOverlays(', '// ---------- 地图', env, 'main/01-body.ts');
    uiFragment('function onMsg(', 'appMain.render =', env, 'main/01-body.ts');
    for (const worldGen of [2,1]) env.onMsg({type:'overlays',importTask:7,worldGen,data:{worldGen}});
    assert.equal(env.appMain.data.worldGen,2);
});

test('恢复保留编辑库后写的城图，另一窗口恢复后重试解除封锁',async()=>{
    const indexedDB=new IDBFactory(), f=repository({indexedDB});
    await f.commitImport();
    const req=indexedDB.open('world-atlas-city-layouts-v3');
    const db=await new Promise(resolve=>req.onsuccess=()=>resolve(req.result));
    const key=f.cityKey.slice('city-layouts/'.length);
    db.transaction('layouts','readwrite').objectStore('layouts').put({v:3},key);
    await assert.rejects(f.api.resumePackImports(),/其他窗口/);
    assert.equal(f.api.pendingLayout(f.key),true);
    const read=db.transaction('layouts').objectStore('layouts').get(key);
    assert.equal(await new Promise(resolve=>read.onsuccess=()=>resolve(read.result.v)),3);
    db.close();
    await f.restart(null).resumePackImports();
    await f.api.resumePackImports(undefined,f.key);
    assert.equal(f.api.pendingLayout(f.key),false);
});

test('世界重新导入后废弃旧删除计划，不再清除城图',async()=>{
    const f=repository({indexedDB:new IDBFactory()});
    const rec={key:f.key}, plan=f.api.planDeletion([rec],rec);
    const db=await f.api.openDb();
    db.transaction('deletions','readwrite').objectStore('deletions').put({plan},plan.worldId);
    f.rows.set(f.cityKey,'{"v":3}');
    assert.equal(await f.api.resumeDeletions([rec],{}),0);
    assert.equal(await f.api.resumeDeletions([],{}),0);
    assert.ok(f.rows.has(f.cityKey));
});

test('未提交的导入地图禁止直接重摇',()=>{
    const messages=[];
    const env={appMain:{importReadOnly:true,state:{},data:{}},toastMain:s=>messages.push(s)};
    uiFragment('appMain.rerollTopic =','function rollDialog(',env,'main/01-body.ts');
    env.appMain.rerollTopic('terrain');
    assert.match(messages[0],/未提交/);
});
