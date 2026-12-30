'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const esbuild = require('esbuild');
const { IDBFactory } = require('fake-indexeddb');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '../src/ui', file + '.ts'), 'utf8');
function section(src, first, next) {
    const start = src.indexOf(first);
    const end = src.indexOf(next, start + 1);
    assert.ok(start >= 0 && end > start, first);
    return src.slice(start, end);
}
const compile = (source) => new vm.Script(esbuild.transformSync(source, { loader: 'ts' }).code);

test('另一个窗口首存或删除最后一份草稿后刷新首页，连续改名不重复加载库', async () => {
    const bridge = fs.readFileSync(path.resolve(__dirname, '../site/app/engine-bridge.js'), 'utf8');
    const messages = [];
    let loaded = 0, onStorage;
    const window = {
        localStorage: {},
        Studio: { hasDrafts: false },
        RelLib: { load() { loaded++; } },
        addEventListener(name, fn) { if (name === 'storage') onStorage = fn; }
    };
    const ctx = { window, byId: () => ({ textContent: '3' }), send: (_, { info }) => messages.push(info) };
    vm.runInNewContext(section(bridge, 'async function publishHomeInfo()', '// 库页'), ctx);
    await ctx.publishHomeInfo();
    const update = (key = 'planet-creation-list-v1') => onStorage({ storageArea: window.localStorage, key });
    window.Studio.hasDrafts = true;
    update('planet-creation-world-drafts-v1');
    assert.equal(messages.length, 1);
    update();
    update();
    window.Studio.hasDrafts = false;
    update();
    assert.deepEqual(messages.map(m => m.drafts), [false, true, false]);
    assert.ok(messages.every(m => m.counts.religions === '3'));
    assert.equal(loaded, 1);
});

test('首页操作的版本键经过 HTML 属性解析仍能定位同名世界，绑定文件保留原始版本键', () => {
    const script = compile(
        section(read('home'), 'const worldCardKey =', '// ---------- 首页') +
            'globalThis.cards = { worldCardKey, findSavedByCardKey };'
    );
    const ctx = {};
    script.runInNewContext(ctx);
    const worlds = ['A', 'B'].map((rulesVersion) => ({
        key: '世界 1&n="原名"%',
        engineVersion: '1.4.11',
        rulesVersion
    }));
    for (const world of worlds) {
        const raw = ctx.cards.worldCardKey(world);
        // 解析双引号属性时，浏览器会把原始 NUL 替换为 U+FFFD。
        assert.doesNotMatch(raw, /[\0"&<>]/);
        assert.equal(ctx.cards.findSavedByCardKey(worlds, raw), world);
        assert.equal(decodeURIComponent(raw), [world.key, world.engineVersion, world.rulesVersion].join('\0'));
    }
});

const store = compile(read('world-store'));
const repository = compile(read('world-repository'));
const first = read('parts/creation-studio/01-body');
const last = read('parts/creation-studio/06-body');
const storage = compile(
    [
        section(first, 'const LIST_KEY =', 'async function gzip('),
        section(first, 'const listDrafts =', 'async function docFromAsset('),
        section(first, 'async function exitEdit()', 'function stepState('),
        section(read('parts/creation-studio/05-body'), 'function draftSaveFailed(', 'function saveStatus('),
        section(last, 'function pointerBlocksCommand()', 'let closeActiveConfirm:'),
        section(last, 'const WORLD_DRAFTS =', 'const curWorldKey ='),
        section(last, '// 已有世界的草稿', 'async function open(d:'),
        'globalThis.api = {saveDraft, loadDraft, deleteDraft, listDrafts, loadedDrafts, worldDrafts, saveNow, exitEdit, openDraft, matchesWorldDraft};'
    ].join('\n')
);

// 两个窗口共用本机目录、IndexedDB 和写锁，保留各自独立的保存队列和编辑会话。
function pages() {
    const indexedDB = new IDBFactory();
    const values = new Map();
    const localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key)
    };
    let queue = Promise.resolve();
    const navigator = {
        locks: {
            request(name, opts, fn) {
                if (name === 'planet-storage') return fn();
                assert.equal(name, 'planet-world-save');
                const run = queue.then(opts);
                queue = run.catch(() => {});
                return run;
            }
        }
    };
    function tab() {
        const ctx = vm.createContext({
            Blob,
            indexedDB,
            navigator,
            localStorage,
            clearTimeout,
            ptrs: new Map(),
            pinch: null,
            panning: null,
            canvasTap: null,
            dragCity: null,
            saveBadge() {},
            toast() {},
            thumb: () => '',
            holdBusy: () => () => {},
            app: { data: {}, recordOf: () => true },
            C: { unpackAsset: async (blob) => JSON.parse(await blob.text()), newId: () => 'copy' },
            gzipDraft: async (doc) => ({ bytes: JSON.stringify(doc), land: 0.5 })
        });
        ctx.window = ctx.G = ctx;
        store.runInContext(ctx);
        repository.runInContext(ctx);
        storage.runInContext(ctx);
        return ctx;
    }
    return [tab(), tab()];
}
const doc = (id, name) => ({ id, name, W: 544, countries: [], cities: [] });
const source = () => ({ worldKey: 'world', savedWorld: true });

test('草稿与地图按实际关联、底稿哈希或发布后的未应用修改匹配，未绑定的旧版本不能混入', async () => {
    const [a, b] = pages();
    const session = {};
    await a.api.saveDraft(doc('d', '编辑中'), '', session);
    const d = await b.api.loadDraft('d');
    const applied = { draft: 'd', at: session.savedAt, pack: { hash: 'current' } };
    const matches = (links = {}) => b.api.matchesWorldDraft(d, 'world', links, applied);
    assert.equal(matches(), false);
    applied.at++;
    assert.equal(matches(), false);
    assert.equal(matches({ world: 'd' }), true);
    d.terrainBinding = 'current';
    assert.equal(matches(), true);
    assert.equal(matches({ other: 'd' }), false);
    applied.at = session.savedAt - 1;
    d.terrainBinding = 'foreign';
    assert.equal(matches(), false);
    delete d.terrainBinding;
    assert.equal(matches(), true);
    assert.equal(matches({ world: 'another' }), false);
    delete applied.at;
    assert.equal(matches(), false);
    assert.equal(matches({ world: 'd' }), true);
});

test('无链接的旧同号草稿留在列表，可单独打开，不能顶替已发布世界或新绑定的草稿', async () => {
    const [a, b] = pages();
    const session = {};
    await a.api.saveDraft({ ...doc('d', '旧稿'), H: 272, standalone: true }, '', session);
    const record = { key: 'world', state: { creation: { draft: 'd', at: session.savedAt + 1, pack: { hash: 'new' } } } };
    const opened = [];
    Object.assign(b, {
        Config: { gridOf: () => ({ W: 1088, H: 544 }) },
        app: { loadSaved: () => [record], openWorldKey() { assert.fail('误打开已发布世界'); } },
        confirmBox: async () => true,
        open: (draft, options) => opened.push([draft.id, draft.name, options.follow])
    });
    await b.api.openDraft(await b.api.loadDraft('d'));
    await a.api.saveDraft(doc('fresh', '新稿'), '', source());
    await b.api.openDraft(await b.api.loadDraft('d'));
    assert.deepEqual(opened, [['copy', '旧稿', false], ['copy', '旧稿', false]]);
    assert.equal((await a.api.loadDraft('d')).name, '旧稿');
    assert.equal(a.api.worldDrafts().world, 'fresh');
});

test('未改动直接退出不建稿，连点保存和退出必须等实际写入完成', async () => {
    const [a] = pages();
    Object.assign(a, {
        on: true,
        S: { ...source(), doc: doc('d', '原图'), follow: true, dirty: false, undo: [] },
        doc: () => a.S.doc,
        cancelCityDrag() {},
        cancelStroke() {},
        differsFromBase: () => false,
        busy: (label) => {
            a.S.busy = label;
        },
        close: () => {
            a.on = false;
        }
    });
    a.ptrs.set(4, {});
    await a.api.exitEdit();
    assert.equal(a.on, true);
    a.ptrs.clear();
    await a.api.exitEdit();
    assert.equal(a.on, false);
    assert.equal(a.api.listDrafts().length, 0);
    a.on = true;
    const pending = Promise.withResolvers();
    a.gzipDraft = () => pending.promise;
    const saving = a.api.saveNow();
    const exiting = a.api.exitEdit();
    assert.ok(a.on && a.S.busy && a.S.saveP);
    pending.resolve({ bytes: JSON.stringify(a.S.doc), land: 0.5 });
    await Promise.all([saving, exiting]);
    assert.equal(a.on, false);
    assert.equal((await a.api.loadDraft('d')).name, '原图');
});

test('草稿目录和世界关联写入失败时回滚正文，重开读取上次成功的版本，释放配额后可重试', async () => {
    const [a, b] = pages();
    const session = source();
    const write = a.localStorage.setItem;
    let blocked = 'planet-creation-world-drafts-v1';
    a.localStorage.setItem = (key, value) => {
        if (key === blocked) throw new DOMException('目录配额已满', 'QuotaExceededError');
        write(key, value);
    };
    await assert.rejects(a.api.saveDraft(doc('d', '关联失败'), '', session), /目录配额已满/);
    assert.equal(a.api.listDrafts().length, 0);
    assert.equal(await b.api.loadDraft('d'), null);
    blocked = '';
    await a.api.saveDraft(doc('d', '成功版本'), '', session);
    const savedAt = session.savedAt;
    blocked = 'planet-creation-list-v1';
    await assert.rejects(a.api.saveDraft(doc('d', '失败版本'), '', session), /目录配额已满/);
    assert.equal((await b.api.loadDraft('d')).name, '成功版本');
    assert.equal(session.savedAt, savedAt);
    blocked = 'planet-creation-world-drafts-v1';
    await assert.rejects(b.api.deleteDraft('d', savedAt), /目录配额已满/);
    assert.equal((await a.api.loadDraft('d')).name, '成功版本');
    assert.equal(a.api.listDrafts().length, 1);
    blocked = '';
    await a.api.saveDraft(doc('d', '重试版本'), '', session);
    assert.equal((await b.api.loadDraft('d')).name, '重试版本');
});

test('地图未修改时主动保存必须落盘，重复点击不重写，冲突取消后仍能另存并退出', async () => {
    const [a, b] = pages();
    a.on = true;
    a.S = { ...source(), doc: doc('d', '原图'), follow: true, dirty: false };
    await a.api.saveNow();
    const first = a.S.savedAt;
    assert.ok(first);
    assert.equal((await b.api.loadDraft('d')).name, '原图');
    await a.api.saveNow();
    assert.equal(a.S.savedAt, first);
    await b.api.deleteDraft('d', first);
    a.S.doc.name = '保留改动';
    a.S.dirty = true;
    a.confirmBox = async () => false;
    a.close = () => {
        a.on = false;
    };
    await a.api.saveNow();
    assert.ok(a.on && a.S.dirty && a.S.draftConflict);
    assert.equal(await b.api.loadDraft('d'), null);
    a.confirmBox = async () => true;
    await a.api.saveNow();
    assert.equal(a.on, false);
    assert.equal(a.api.worldDrafts().world, undefined);
    const copy = await b.api.loadDraft('copy');
    assert.equal(copy.name, '保留改动');
    assert.equal(copy.standalone, true);
});

test('两个窗口同时首次保存一个世界，后提交者不能挤掉已绑定草稿，可以另存独立副本', async () => {
    const [a, b] = pages();
    const writes = await Promise.allSettled([
        a.api.saveDraft(doc('a', '甲'), '', source()),
        b.api.saveDraft(doc('b', '乙'), '', source())
    ]);
    assert.equal(writes.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(writes.find((r) => r.status === 'rejected').reason.message, /其他窗口/);
    const linked = a.api.worldDrafts().world;
    assert.equal(a.api.listDrafts().length, 1);
    assert.equal((await b.api.loadDraft(linked)).id, linked);
    await b.api.saveDraft(doc('copy', '副本'), '', {});
    assert.equal(a.api.worldDrafts().world, linked);
    assert.equal(a.api.listDrafts().length, 2);
});

test('重新打开后保留实际读取的版本，旧窗口保存、发布和删除均不能覆盖另一窗口的新内容', async () => {
    const [a, b] = pages();
    const session = source();
    await a.api.saveDraft(doc('d', '初稿'), '', session);
    const old = await b.api.loadDraft('d');
    const savedAt = b.api.loadedDrafts.get(old).updated;
    assert.equal(savedAt, session.savedAt);
    const stale = { ...source(), savedAt, linkedDraft: 'd' };
    await a.api.saveDraft(doc('d', '甲新稿'), '', session);
    await assert.rejects(b.api.saveDraft(doc('d', '乙旧稿'), '', stale), /其他窗口/);
    await assert.rejects(b.api.saveDraft(old, '', stale, true), /其他窗口/);
    await assert.rejects(b.api.deleteDraft('d', savedAt), /另一窗口/);
    assert.equal((await a.api.loadDraft('d')).name, '甲新稿');
    await b.api.deleteDraft('d', session.savedAt);
    await assert.rejects(a.api.saveDraft(doc('d', '误复活'), '', session), /其他窗口/);
    assert.equal(await a.api.loadDraft('d'), null);
    assert.equal(a.api.listDrafts().length, 0);
    assert.equal(a.api.worldDrafts().world, undefined);
});

test('世界删除会清理草稿目录和关联，压缩中的旧保存不能在删除后落盘', async () => {
    const [a, b] = pages();
    const session = source();
    await a.api.saveDraft(doc('d', '原稿'), '', session);
    const started = Promise.withResolvers(),
        finish = Promise.withResolvers();
    a.gzipDraft = async () => {
        started.resolve();
        return finish.promise;
    };
    const late = a.api.saveDraft(doc('d', '过期'), '', session);
    await started.promise;
    const w = { key: 'world' };
    const plan = b.WorldRepository.planDeletion([w], w, b.api.worldDrafts());
    await b.WorldStore.withWorldLock(() => b.WorldRepository.executeDeletion(plan));
    finish.resolve({ bytes: '{}', land: 0 });
    await assert.rejects(late, /其他窗口/);
    assert.equal(a.api.listDrafts().length, 0);
    assert.equal(a.api.worldDrafts().world, undefined);
    assert.equal(await a.api.loadDraft('d'), null);
    a.app.recordOf = () => undefined;
    await assert.rejects(a.api.saveDraft(doc('fresh', '失去关联'), '', source()), /其他窗口/);
});
