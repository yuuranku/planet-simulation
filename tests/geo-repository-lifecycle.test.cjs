'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { MessageChannel } = require('node:worker_threads');
const { IDBFactory } = require('fake-indexeddb');
const { createFakeIndexedDB, createMockAndroidBridge, sha256Hex } = require('./helpers/world-backends.cjs');

const earthKey =
    'w=1311303013111111100121&s=6371&r=2176&v=2&o=1&k=3&x=uradius%253AradiusKm%253D6371&h=20986ffc756afdaa';
const earth1 = 'earth-personal|gv=1&gs=4:配置甲:地球底图';
const earth2 = 'earth-personal|gv=2&gs=4:配置甲:地球底图';
const oldEarth = '1703r9:配置甲:地球底图';
const dbName = 'planet-world-snapshots-v1';

function load(files, globals) {
    const realm = vm.createContext({
        crypto: globalThis.crypto,
        MessageChannel,
        AbortController,
        URL,
        URLSearchParams,
        TextEncoder,
        TextDecoder,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        btoa,
        atob,
        Response,
        Blob,
        ArrayBuffer,
        Uint8Array,
        Uint16Array,
        Float32Array,
        ...globals
    });
    realm.self = realm.window = realm;
    for (const file of files) {
        const filename = path.resolve(__dirname, '../site/engine', file + '.js');
        vm.runInContext(fs.readFileSync(filename, 'utf8'), realm, { filename });
    }
    return realm;
}

function worker(globals) {
    return load(['core/world-snapshot', 'core/earth-cache'], globals);
}

// 页面、Worker 分属两个执行环境。Android 只把 Java 接口注入到页面。
function connectAndroid(t, repo) {
    const runtime = worker({});
    repo.bindSnapshotWorker({
        postMessage(message, transfer) {
            assert.equal(message.type, 'snapshotPort');
            const { port } = structuredClone(message, { transfer });
            runtime.WorldSnapshot.bindPort(port);
            t.after(() => port.close());
        }
    });
    return runtime;
}

// 桌面端两个端口复用同一内容仓库。所有读写都要经过实际的 HTTP 路径、URL 编码与内容摘要校验。
function desktop(data, port) {
    return async (path, { method = 'GET', body } = {}) => {
        const url = new URL(path, 'http://127.0.0.1:' + port);
        const [, prefix, kind, name, key] = url.pathname.split('/').map(decodeURIComponent);
        assert.equal(prefix, '__planet_data__');
        const result = (ok) => new Response(null, { status: ok ? 200 : 500 });
        const read = (value) => (value == null ? new Response(null, { status: 404 }) : new Response(value));
        if (kind === 'ping') return new Response('ok');
        if (kind === 'location') return Response.json({ currentDir: 'test' });
        if (kind === 'blob') {
            if (!name) return Response.json([...data.blobs.keys()]);
            if (method === 'DELETE') return result(data.deleteBlob(name));
            if (method === 'PUT') {
                const bytes = Buffer.from(await body.arrayBuffer());
                return result(data.putBlob(name, bytes.toString('base64')));
            }
            return read(data.blobs.get(name));
        }
        assert.equal(kind, 'kv');
        if (method === 'PUT') return result(data.putKV(name, key, body));
        if (method === 'DELETE') return result(data.deleteKV(name, key));
        if (key) return read(data.getKV(name, key));
        if (!url.searchParams.has('values')) return new Response(data.listKV(name));
        return Response.json(
            Array.from(data.kvs.get(name) || [], ([key, value]) => ({ key, value, sha256: sha256Hex(value) }))
        );
    };
}

function sample(marker) {
    return {
        Geo: {
            schemaVersion: 4,
            marker,
            rockDisplay: new Uint8Array(65536).fill(4),
            iceMonthMask: new Uint16Array(32768).fill(marker)
        },
        Hc: { Pol: { military: { campaigns: [{ id: marker }], effects: [], armies: [] } } }
    };
}

function records(repo) {
    const record = { key: 'w=普通世界&s=12&e=2', engineVersion: '1.7.1', rulesVersion: 16 };
    const earth = { ...record, key: earthKey, builtin: true };
    const ordinary = [record.key, record.engineVersion, record.rulesVersion].join('\0') + '|2|1|3|2|{}|gv=2&gs=4';
    assert.ok(ordinary.startsWith(repo.legacyIdentity(record) + '|'));
    assert.equal(repo.worldIdFor(earth), 'earth-personal');
    return { record, earth, ordinary };
}

async function openEarth(storage) {
    const files = [
        'core/human-rules',
        'core/military',
        'app/config',
        'app/builtin-earth',
        'app/world-store',
        'app/world-repository'
    ];
    const { WorldStore, WorldRepository, BuiltinEarth, HumanRules } = load(files, {
        document: { baseURI: 'http://127.0.0.1/engine/' },
        navigator: {},
        structuredClone,
        ...storage
    });
    await WorldStore.init();
    return { store: WorldStore, repo: WorldRepository, earth: BuiltinEarth, rules: HumanRules };
}

test('个人地球按原种子与现行规则重演，成功前保留原档，成功后仍可单独取回', async () => {
    const indexedDB = new IDBFactory();
    const boot = () => openEarth({ indexedDB });
    const { store, earth } = await boot();
    const old = {
        ...earth.record,
        rulesVersion: 'anchors-1.4.3-three-systems',
        updated: 123,
        name: '旧地球',
        state: { ...earth.state(622479311), tempBias: 2, slibs: [{ id: 'old' }] },
        people: [{ id: 1 }],
        markers: [{ x: 12, y: 13 }]
    };
    await store.saveEarth(old);
    const { store: opened } = await boot();
    const w = opened.list()[0];
    assert.equal(w.key, earthKey);
    assert.equal(w.updated, 0);
    assert.equal(w.rulesVersion, earth.record.rulesVersion);
    assert.equal(w.name, old.name);
    assert.equal(w.state.seed, old.state.seed);
    assert.equal(w.state.tempBias, 2);
    assert.equal(w.markers[0].x, 12);
    assert.equal(w.people.length, 0);
    assert.notEqual(w.state.slibs?.[0]?.id, 'old');
    assert.equal(JSON.stringify(await opened.previousEarth()), JSON.stringify(old));
    await opened.saveEarth({ ...w, updated: 456 });
    await opened.saveEarth({ ...w, updated: 789 });
    const { store: reopened } = await boot();
    assert.equal(reopened.list()[0].updated, 789);
    assert.equal(JSON.stringify(await reopened.previousEarth()), JSON.stringify(old));
    for (const change of [
        { key: 'other' },
        { rulesVersion: 'anchors-99.0.0-future' },
        { rulesVersion: 'invalid' },
        { state: { ...old.state, codeMount: {} } },
        { state: { ...old.state, modSnapshot: [{}] } },
        { state: { ...old.state, earthReference: false } },
        { state: { ...old.state, seed: null } }
    ]) {
        const record = { ...old, ...change };
        assert.equal(earth.survey(record), record);
    }
});

for (const backend of ['IndexedDB', '原生 KV']) {
    test(backend + ' 同规则版本的个人地球含旧植物时只重演一次，保留原档且不影响其他世界', async () => {
        const bridge = backend === '原生 KV' ? createMockAndroidBridge() : null;
        const storage = bridge ? { AndroidWorldData: bridge } : { indexedDB: new IDBFactory() };
        const { store, earth, rules } = await openEarth(storage);
        assert.equal(store.isNative(), backend === '原生 KV');
        const human = rules.SPECIES.find((s) => s.id === 'human');
        const mushroom = rules.SPECIES.find((s) => s.id === 'mushroom');
        const wheat = { ...mushroom, id: 'wheat', label: '小麦', kingdom: 'plant' };
        const slibs = { libraries: [human, wheat] };
        assert.throws(() => rules.species({ speciesLibraries: slibs.libraries }), /物种大类/);
        const state = { ...earth.state(622479311), climateCustom: true, tempBias: 2, slibs };
        const old = { ...earth.record, updated: 123, state, people: [{ id: 1 }], markers: [{ x: 12, y: 13 }] };
        for (const extra of [{ modSnapshot: [{ id: 'example' }] }, { codeMount: { codeKey: 'example' } }]) {
            const bound = { ...old, state: { ...state, ...extra } };
            assert.equal(earth.survey(bound), bound);
        }
        const ordinary = { key: 'ordinary', state: { slibs }, rulesVersion: old.rulesVersion };
        await store.save([ordinary]);
        await store.saveEarth(old);

        const { store: opened } = await openEarth(storage);
        const pending = opened.list()[0];
        assert.equal(pending.updated, 0);
        assert.equal(pending.state.seed, state.seed);
        assert.equal(pending.state.climateCustom, true);
        assert.equal(pending.state.tempBias, state.tempBias);
        assert.equal(pending.state.slibs, undefined);
        assert.equal(pending.markers[0].x, 12);
        assert.equal(pending.people.length, 0);
        assert.equal(JSON.stringify(await opened.previousEarth()), JSON.stringify(old));

        const stateAfter = { ...pending.state, slibs: { libraries: [human, mushroom] } };
        const saved = { ...pending, state: stateAfter, updated: 456 };
        if (bridge) {
            const put = bridge.putKV;
            bridge.putKV = (table, key, value) => key !== 'earth-previous' && put(table, key, value);
            await assert.rejects(opened.saveEarth(saved), /无法保留原地球存档/);
            assert.equal(bridge.getKV('world-store', 'earth-world'), JSON.stringify(old));
            bridge.putKV = put;
        }
        await opened.saveEarth(saved);
        const { store: reopened } = await openEarth(storage);
        assert.equal(JSON.stringify(reopened.list()), JSON.stringify([saved, ordinary]));
        assert.equal(JSON.stringify(await reopened.previousEarth()), JSON.stringify(old));
    });
}

test('地理版本在普通分享键中分离，旧链接默认 gv=1，个人地球保留固定键', () => {
    const { Config, BuiltinEarth } = load(['core/human-rules', 'core/military', 'app/config', 'app/builtin-earth'], {
        document: { baseURI: 'http://127.0.0.1:18971/engine/' }
    });
    const current = { ...Config.defaults(), seed: 123, res: 1088 };
    const previous = { ...current, gv: 1 };
    const oldKey = Config.encode(previous);
    const newKey = Config.encode(current);
    assert.equal(current.gv, 2);
    assert.equal(new URLSearchParams(oldKey).has('e'), false);
    assert.equal(new URLSearchParams(newKey).get('e'), '2');
    assert.equal(Config.toCfg(Config.decode(oldKey)).geoV, 1);
    assert.equal(Config.toCfg(Config.decode(newKey)).geoV, 2);
    assert.equal(Config.encode(Config.decode(oldKey)), oldKey);
    assert.equal(Config.decode(oldKey + '&e=3'), null);
    assert.throws(() => Config.validateState({ ...current, gv: 3 }));
    Config.randomize(previous);
    assert.equal(previous.gv, 2);
    assert.equal(BuiltinEarth.record.key, earthKey);
    for (const gv of [1, 2]) assert.equal(Config.encode({ ...BuiltinEarth.state(), gv }), earthKey);
});

test('IndexedDB 旧签名不能复活旧正文，事务中断保留完整旧行，删除个人地球不波及普通世界', async () => {
    let interrupt = false;
    const db = createFakeIndexedDB({
        beforeWrite(name) {
            if (name === dbName && interrupt) throw Error('模拟写入中断');
        }
    });
    const globals = { indexedDB: db.indexedDB };
    const { WorldRepository: repo } = load(['app/world-store', 'app/world-repository'], globals);
    const { WorldSnapshot, EarthCache } = worker(globals);
    const { record, earth, ordinary } = records(repo);
    db.seed('planet-personal-earth', 'world', [
        ['signature', earth2],
        ['snapshot', { body: sample(9), packed: [], archives: {} }]
    ]);
    assert.equal(await EarthCache.read(earth2), null);
    await WorldSnapshot.save(earth2, { K: {} });
    assert.equal(await EarthCache.read(earth2), null);
    await assert.rejects(EarthCache.save(earth2, { K: {} }));
    await WorldSnapshot.save(oldEarth, { K: {} });
    await EarthCache.save(earth1, sample(1));
    await EarthCache.save(earth2, sample(2));
    const previous = ordinary.slice(0, ordinary.lastIndexOf('|'));
    await WorldSnapshot.save(previous, { K: {} });
    await WorldSnapshot.save(ordinary, sample(3));
    interrupt = true;
    await assert.rejects(EarthCache.save(earth2, sample(8)), /模拟写入中断/);
    interrupt = false;
    const restored = worker(globals).EarthCache;
    assert.equal((await restored.read(earth1)).Geo.marker, 1);
    assert.equal((await restored.read(earth2)).Geo.marker, 2);
    await repo.executeDeletion(repo.planDeletion([earth, record], earth));
    assert.deepEqual([...db.readStore(dbName, 'snapshots').keys()], [previous, ordinary]);
    assert.equal(db.readStore('planet-personal-earth', 'world').size, 0);
    assert.equal((await WorldSnapshot.read(ordinary)).Geo.marker, 3);
    await repo.executeDeletion(repo.planDeletion([record], record));
    assert.equal(db.readStore(dbName, 'snapshots').size, 0);
});

for (const platform of ['桌面 HTTP 换端口', 'AndroidWorldData 经 MessageChannel']) {
    test(platform + '恢复地理快照、按需读军史、回收中断写入与专属块、保留共享块', async (t) => {
        const data = createMockAndroidBridge();
        data.listBlobs = () => JSON.stringify([...data.blobs.keys()]);
        const open = async (port) => {
            const android = platform.startsWith('Android');
            const env = android ? { AndroidWorldData: data } : { fetch: desktop(data, port) };
            const { repo, store } = await openEarth({
                ...env,
                navigator: { locks: { request: (_name, run) => run() } }
            });
            assert.equal(store.isNative(), true);
            return { repo, ...(android ? connectAndroid(t, repo) : worker(env)) };
        };
        const writer = await open(18971);
        const { record, earth, ordinary } = records(writer.repo);
        const worlds = [earth, record];
        await writer.WorldSnapshot.save(oldEarth, { K: {} });
        await writer.EarthCache.save(earth1, sample(1));
        await writer.EarthCache.save(earth2, sample(2));
        await writer.WorldSnapshot.save(ordinary, sample(3));
        const manifest = (key) => JSON.parse(data.getKV('snapshots', key));
        const saved = manifest(earth2);
        const shared = saved.packed[0].hash;
        assert.equal(manifest(ordinary).packed[0].hash, shared);
        assert.notEqual(manifest(ordinary).packed[1].hash, saved.packed[1].hash);

        const putKV = data.putKV;
        data.putKV = (store, ...args) => store !== 'snapshots' && putKV(store, ...args);
        await assert.rejects(writer.EarthCache.save(earth2, sample(7)));
        data.putKV = putKV;
        assert.deepEqual(manifest(earth2), saved);
        const { repo, WorldSnapshot, EarthCache } = await open(18972);
        const garbage = await repo.scanOrphans(worlds);
        assert.ok(garbage.totalCount > 0);
        assert.equal(garbage.contents.includes(shared), false);
        assert.equal((await repo.purgeOrphans(worlds)).totalCount, garbage.totalCount);
        assert.equal((await repo.scanOrphans(worlds)).totalCount, 0);

        const archiveHash = saved.archives.campaigns[0];
        const archive = data.blobs.get(archiveHash);
        data.blobs.delete(archiveHash);
        const restored = await EarthCache.read(earth2);
        assert.equal(restored.Geo.marker, 2);
        assert.equal(restored.Geo.iceMonthMask[32767], 2);
        const military = restored.Hc.Pol.military;
        assert.equal(military.campaigns.length, 0);
        data.blobs.set(archiveHash, archive);
        await EarthCache.history(military);
        assert.equal(military.campaigns[0].id, 2);

        const body = data.blobs.get(saved.bodyHash);
        data.blobs.set(saved.bodyHash, Buffer.from([0, 1]));
        assert.equal(await EarthCache.read(earth2), null);
        data.blobs.set(saved.bodyHash, body);
        const deleteBlob = data.deleteBlob;
        data.deleteBlob = (hash) => hash !== saved.bodyHash && deleteBlob(hash);
        await repo.executeDeletion(repo.planDeletion(worlds, earth));
        assert.ok(data.getKV('deletions', 'earth-personal'));
        data.deleteBlob = deleteBlob;
        assert.equal(await repo.resumeDeletions([record], {}), 1);
        assert.equal(data.getKV('deletions', 'earth-personal'), null);
        assert.deepEqual(JSON.parse(data.listKV('snapshots')), [ordinary]);
        assert.ok(data.blobs.has(shared));
        assert.equal(data.blobs.has(saved.bodyHash), false);
        assert.equal(data.blobs.has(archiveHash), false);
        assert.equal((await WorldSnapshot.read(ordinary)).Geo.marker, 3);
        await repo.executeDeletion(repo.planDeletion([record], record));
        assert.equal(data.blobs.size, 0);
        assert.equal(await WorldSnapshot.read(ordinary), null);
    });
}
