'use strict';
// P0-02 回归：旧关联失效必须跨导出器/页面重建仍然生效，且在用户明确确认或重选前绝不自动写回。
// 使用真实 esbuild 转译的 TS、真实的 links 封装和持久内存 IndexedDB 替身；不触碰真实文件或用户档。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const srcPath = process.env.PLANET_WORLD_TEST_TS || path.join(root, 'src/ui/world-file-export.ts');
const VER = '1.7.0.5';
const RULES = 'r1';
const REC = Object.freeze({
    key: 'seed-a',
    engineVersion: VER,
    rulesVersion: RULES,
    name: '测试世界',
    state: {},
    people: [],
    markers: []
});
const cache = { key: '', api: null };

async function loadApi() {
    const source = fs.readFileSync(srcPath, 'utf8');
    if (cache.api && cache.key === source) return cache.api;
    const out = esbuild.buildSync({ entryPoints: [srcPath], write: false, format: 'iife', platform: 'neutral' });
    const window = {};
    const api = new Function('window', out.outputFiles[0].text + '\nreturn window.WorldFileExport;')(window);
    assert.equal(typeof api.createWorldExporter, 'function');
    cache.key = source;
    cache.api = api;
    return api;
}

function versionKey(key) {
    return `${key}\0${VER}\0${RULES}`;
}

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

// 同一 DB 可被多个 createWorldFileLinks 重新打开，相当于同一 profile 下刷新/重启页面。
function createDatabase() {
    const rows = new Map();
    const failure = { get: null, put: null, del: null };
    function injected(rule) {
        if (typeof rule === 'function') return rule();
        if (!rule) return null;
        return rule instanceof Error ? rule : new Error(String(rule));
    }
    function transaction() {
        const t = { error: null, oncomplete: null, onerror: null, onabort: null };
        t.objectStore = () => ({
            get(key) {
                const request = { result: undefined };
                queueMicrotask(() => {
                    const error = injected(failure.get);
                    if (error) {
                        t.error = error;
                        t.onerror?.();
                        return;
                    }
                    request.result = rows.get(key);
                    t.once?.();
                    t.oncomplete?.();
                });
                return request;
            },
            put(value, key) {
                queueMicrotask(() => {
                    // put 失败不能改动已提交的旧记录（真实 IDB 事务原子性）。
                    let error = null;
                    const rule = failure.put;
                    if (typeof rule === 'function') {
                        if (rule(key, value))
                            error = rule(key, value) === true ? new Error('注入：关联写入失败') : rule(key, value);
                    } else error = injected(rule);
                    if (error) {
                        t.error = error instanceof Error ? error : new Error(String(error));
                        t.onerror?.();
                        return;
                    }
                    rows.set(key, value);
                    t.oncomplete?.();
                });
                return {};
            },
            delete(key) {
                queueMicrotask(() => {
                    const error = injected(failure.del);
                    if (error) {
                        t.error = error;
                        t.onerror?.();
                        return;
                    }
                    rows.delete(key);
                    t.oncomplete?.();
                });
                return {};
            }
        });
        return t;
    }
    return { rows, failure, open: async () => ({ transaction }) };
}

function makeHandle(name, events, options = {}) {
    return {
        name,
        async createWritable() {
            return {
                async write(blob) {
                    const text = await blob.text();
                    events.push(['write', name, text]);
                    if (options.gate) await options.gate.promise;
                    if (options.failWrite) throw options.failWrite;
                },
                async close() {
                    events.push(['close', name]);
                    if (options.failClose) throw options.failClose;
                },
                async abort() {
                    events.push(['abort', name]);
                    if (options.failAbort) throw options.failAbort;
                }
            };
        }
    };
}

function makeHarness(api, overrides = {}, events = []) {
    let sequence = 0;
    const deps = {
        appVersion: VER,
        lastSaveSucceeded: () => true,
        isDesktop: false,
        canPick: () => true,
        pickSaveHandle: async (suggestedName) => {
            events.push(['pick', suggestedName]);
            return undefined;
        },
        encode: async (record) => ({
            blob: new Blob(['content-' + ++sequence]),
            markers: record.markers || [],
            names: record.names || {}
        }),
        isBuiltinEarth: () => false,
        links: {
            get: async () => null,
            set: async () => {},
            del: async () => {},
            transfer: async () => {}
        },
        download: (blob, name) => events.push(['download', name]),
        toast: (message) => events.push(['toast', message]),
        refreshLinks: () => events.push(['refresh']),
        isNativeAndroidDownload: () => false,
        ...overrides
    };
    const exporter = api.createWorldExporter(deps);
    const writes = (name) => events.filter((event) => event[0] === 'write' && (!name || event[1] === name));
    const toasts = () => events.filter((event) => event[0] === 'toast').map((event) => event[1]);
    return { exporter, events, writes, toasts };
}

test('P0-02 同会话：另存 B 成功但关联写入失败，普通保存绝不自动写回 A；删除旧关联可成功或失败/缺失', async () => {
    const api = await loadApi();
    for (const mode of ['delete-ok', 'delete-fails', 'delete-missing']) {
        const db = createDatabase();
        const events = [];
        const handleA = makeHandle('A.planet.zip', events);
        const handleB = makeHandle('B.planet.zip', events);
        db.rows.set(versionKey(REC.key), handleA);
        db.failure.put = new Error('injected IndexedDB write failure');
        db.failure.del = mode === 'delete-ok' ? null : new Error('injected IndexedDB delete failure');
        let links = db;
        if (mode === 'delete-missing') {
            links = {
                get: db.rows.get(versionKey(REC.key)) && (async () => handleA),
                set: async () => {
                    throw new Error('injected IndexedDB write failure');
                }
            };
        } else {
            links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        }
        let picks = 0;
        const h = makeHarness(
            api,
            {
                links,
                pickSaveHandle: async (suggestedName) => {
                    picks++;
                    events.push(['pick', suggestedName]);
                    return handleB;
                }
            },
            events
        );
        assert.equal(await h.exporter.exportWorld(REC, 'saveAs'), true, mode);
        assert.equal(await h.exporter.exportWorld(REC), true, mode);
        assert.equal(h.writes('A.planet.zip').length, 0, mode + '：未确认时旧 A 不得被写回');
        assert.deepEqual(
            h.writes('B.planet.zip').map((e) => e[2]),
            ['content-1', 'content-2'],
            mode + '：两次内容都写到了用户明确选择的 B'
        );
        assert.equal(picks, 2, mode + '：缺少确认回调时旧关联不可信，必须重新选择目标');
        assert.match(h.toasts().join(' | '), /未能记住这个保存位置.*已暂停更新此前关联的旧文件/);
        if (mode === 'delete-ok') assert.equal(db.rows.size, 0, '旧关联撤销成功后记录应消失');
        else
            assert.equal(
                db.rows.get(versionKey(REC.key)),
                handleA,
                '撤销失败/不可用时旧记录仍在，由会话失效与下次确认拦住'
            );
        assert.equal(h.exporter.isSaving(), false);
    }
});

test('P0-02 页面重建/重启：旧版 key 回退与完整 DB 不可写时，无确认不得自动写回 A；显式确认后才可更新', async () => {
    const api = await loadApi();
    for (const legacy of [false, true]) {
        const db = createDatabase();
        const events = [];
        const handleA = makeHandle('A.planet.zip', events);
        if (legacy) db.rows.set(REC.key, handleA);
        else db.rows.set(versionKey(REC.key), handleA);
        db.failure.put = new Error('injected IndexedDB write failure');
        db.failure.del = new Error('injected IndexedDB delete failure');
        const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        let picker = 0;
        const first = makeHarness(
            api,
            {
                links,
                pickSaveHandle: async (name) => {
                    picker++;
                    events.push(['pick', name]);
                    return makeHandle('B.planet.zip', events);
                }
            },
            events
        );
        assert.equal(await first.exporter.exportWorld(REC, 'saveAs'), true);
        assert.equal(events.filter((e) => e[0] === 'write').length, 1);

        // 重新打开同一 profile：新的封装实例、新的协调器，旧内存状态全部消失。
        const linksReopened = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        let picks = 0;
        const reopened = makeHarness(
            api,
            {
                links: linksReopened,
                pickSaveHandle: async (name) => {
                    picks++;
                    events.push(['pick', name]);
                    return makeHandle('B.planet.zip', events);
                }
            },
            events
        );
        assert.equal(await reopened.exporter.exportWorld(REC), true);
        assert.equal(
            reopened.writes('A.planet.zip').length,
            0,
            (legacy ? '旧版 key' : '版本 key') + '：重开后无确认不得写 A'
        );
        assert.equal(reopened.writes('B.planet.zip').length, 2, '只能写到用户重新选择的目标');
        assert.equal(picks, 1);
        assert.equal(db.rows.get(legacy ? REC.key : versionKey(REC.key)), handleA);

        // 用户明确取消确认：不写入、不下载，也不偷换到其他目标。
        const linksDeclined = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        const before = events.filter((e) => e[0] === 'write').length;
        let asked = 0;
        const declined = makeHarness(
            api,
            {
                links: linksDeclined,
                confirmTarget: async (handle) => {
                    asked++;
                    assert.equal(handle.name, 'A.planet.zip');
                    return false;
                },
                pickSaveHandle: async () => {
                    throw new Error('取消确认后不应再次弹出选择器');
                },
                download: () => {
                    throw new Error('取消确认后不应下载');
                }
            },
            events
        );
        assert.equal(await declined.exporter.exportWorld(REC), false);
        assert.equal(asked, 1);
        assert.equal(events.filter((e) => e[0] === 'write').length, before);
        assert.match(declined.toasts().join(' | '), /已取消更新.*未写入或生成世界文件/);

        // 只有明确点“确定”才允许写 A；同会话后续自动更新不再重复询问。
        const linksConfirmed = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        const beforeConfirmed = events.length;
        let confirms = 0;
        const confirmed = makeHarness(
            api,
            {
                links: linksConfirmed,
                confirmTarget: (handle) => {
                    confirms++;
                    assert.equal(handle.name, 'A.planet.zip');
                    return true;
                },
                pickSaveHandle: async () => {
                    throw new Error('确认更新旧目标后不应再选位置');
                }
            },
            events
        );
        assert.equal(await confirmed.exporter.exportWorld(REC), true);
        assert.equal(await confirmed.exporter.exportWorld(REC), true);
        assert.equal(confirms, 1, '每次页面重建至少重新明确确认一次，本会话内同一目标只确认一次');
        assert.deepEqual(
            events
                .slice(beforeConfirmed)
                .filter((e) => e[0] === 'write')
                .map((e) => e[1]),
            ['A.planet.zip', 'A.planet.zip']
        );
        assert.equal(confirmed.writes('A.planet.zip').length, 2);
        assert.equal(
            events.filter((e) => e[0] === 'write' && e[1] === 'B.planet.zip').length,
            2,
            '重开后重新选择 B 的两次写回早于对 A 的显式确认'
        );
        assert.equal(confirmed.exporter.isSaving(), false);
    }
});

test('P0-02 新关联成功：同会话普通保存只自动写 B；重开先确认 B 且只写 B，不碰旧 A', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const events = [];
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let picks = 0;
    const h = makeHarness(
        api,
        {
            links,
            pickSaveHandle: async (suggestedName) => {
                picks++;
                events.push(['pick', suggestedName]);
                assert.equal(suggestedName, '测试世界.planet.zip');
                return makeHandle('B.planet.zip', events);
            }
        },
        events
    );
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(picks, 1, '本次选择并记住的 B 可在本会话继续直接更新');
    assert.deepEqual(
        h.writes().map((e) => [e[1], e[2]]),
        [
            ['B.planet.zip', 'content-1'],
            ['B.planet.zip', 'content-2']
        ]
    );
    assert.equal(db.rows.get(versionKey(REC.key)).name, 'B.planet.zip');

    const nextLinks = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let confirms = 0;
    const next = makeHarness(
        api,
        {
            links: nextLinks,
            confirmTarget: (handle) => {
                confirms++;
                assert.equal(handle.name, 'B.planet.zip');
                return true;
            },
            pickSaveHandle: async () => {
                throw new Error('已关联 B 且确认后不需要重新选位置');
            }
        },
        events
    );
    assert.equal(await next.exporter.exportWorld(REC), true);
    assert.equal(confirms, 1);
    assert.equal(await next.exporter.exportWorld(REC), true);
    assert.equal(confirms, 1, '新会话明确确认后本次会话继续复用 B');
    assert.deepEqual(
        next.writes().map((e) => e[1]),
        ['B.planet.zip', 'B.planet.zip', 'B.planet.zip', 'B.planet.zip']
    );
    assert.equal(events.filter((e) => e[0] === 'write' && e[1] === 'A.planet.zip').length, 0);
});

test('P0-02 取消另存为保留原关联；新目标写入/关闭失败不误报、不改关联、不破坏原目标', async () => {
    const api = await loadApi();
    for (const stage of ['cancel', 'write', 'close']) {
        const db = createDatabase();
        const events = [];
        const handleA = makeHandle('A.planet.zip', events);
        db.rows.set(versionKey(REC.key), handleA);
        const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        let confirms = 0;
        let picker = 0;
        const h = makeHarness(
            api,
            {
                links,
                confirmTarget: (handle) => {
                    confirms++;
                    assert.equal(handle.name, 'A.planet.zip');
                    return true;
                },
                pickSaveHandle: async (suggestedName) => {
                    picker++;
                    events.push(['pick', suggestedName]);
                    if (stage === 'cancel') throw new DOMException('cancelled', 'AbortError');
                    const error = new DOMException('注入 ' + stage + ' 失败', 'QuotaExceededError');
                    return makeHandle(
                        'B.planet.zip',
                        events,
                        stage === 'write' ? { failWrite: error } : { failClose: error, failAbort: true }
                    );
                }
            },
            events
        );
        assert.equal(await h.exporter.exportWorld(REC), true);
        assert.equal(confirms, 1);
        assert.equal(events.filter((e) => e[0] === 'write').length, 1);
        const toastCountBefore = h.toasts().length;
        assert.equal(await h.exporter.exportWorld(REC, 'saveAs'), false, stage);
        assert.equal(picker, 1);
        assert.equal(
            events.filter((e) => e[0] === 'write' && e[1] === 'A.planet.zip').length,
            1,
            stage + ' 不得触碰 A'
        );
        assert.equal(db.rows.get(versionKey(REC.key)), handleA, stage + ' 保留原关联');
        if (stage === 'cancel') {
            assert.equal(h.toasts().length, toastCountBefore, '取消另存为不弹失败 toast');
            assert.equal(
                events.some((e) => e[0] === 'close' && e[1] === 'B.planet.zip'),
                false
            );
        } else {
            assert.equal(
                events.some((e) => e[0] === 'write' && e[1] === 'B.planet.zip'),
                true
            );
            assert.equal(
                events.some((e) => e[0] === 'close' && e[1] === 'B.planet.zip'),
                stage === 'close',
                '写入失败不应尝试关闭；关闭失败则关闭确实抛出'
            );
            assert.equal(
                events.some((e) => e[0] === 'abort' && e[1] === 'B.planet.zip'),
                true
            );
            const latest = h.toasts().slice(toastCountBefore).join(' | ');
            assert.match(
                latest,
                stage === 'write' ? /世界文件写入失败.*注入 write 失败/ : /世界文件写入失败.*注入 close 失败/
            );
            assert.ok(!latest.includes('已保存到'), 'B 写入/关闭失败绝不能报告已保存');
        }
        // 原关联仍是受信任会话目标，后续普通保存只自动更新 A。
        assert.equal(await h.exporter.exportWorld(REC), true);
        assert.equal(confirms, 1, stage + ' 原目标的会话确认仍有效');
        assert.deepEqual(
            h.writes('A.planet.zip').map((e) => e[2]),
            ['content-1', 'content-3']
        );
        assert.equal(h.writes('B.planet.zip').length, stage === 'cancel' ? 0 : 1);
        assert.equal(db.rows.get(versionKey(REC.key)), handleA);
        assert.equal(h.exporter.isSaving(), false);
    }
});

test('P0-02 成功改绑 B 后普通保存只写 B；失败改绑撤销信任并尽力清除旧关联', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const events = [];
    const handleA = makeHandle('A.planet.zip', events);
    const handleB = makeHandle('B.planet.zip', events);
    db.rows.set(versionKey(REC.key), handleA);
    db.rows.set(REC.key, makeHandle('旧格式-A.planet.zip', events));
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let confirms = 0;
    const h = makeHarness(
        api,
        {
            links,
            confirmTarget: (handle) => {
                confirms++;
                assert.equal(handle.name, 'A.planet.zip');
                return true;
            },
            pickSaveHandle: async () => handleB
        },
        events
    );
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(confirms, 1);
    assert.equal(await h.exporter.exportWorld(REC, 'saveAs'), true);
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(h.writes('A.planet.zip').length, 1, '改绑成功后普通保存只写 B，不再碰 A');
    assert.deepEqual(
        h.writes('B.planet.zip').map((e) => e[2]),
        ['content-2', 'content-3']
    );
    assert.equal(db.rows.get(versionKey(REC.key)), handleB);
    assert.equal(confirms, 1, 'B 是本会话用户选定并成功记住的目标');

    // 删除/转移等外部改动会让会话信任失效；即使删除失败旧记录仍在，也不能无确认自动写 A。
    db.failure.del = new Error('injected IndexedDB delete failure');
    const revisionBefore = links.revision();
    await assert.rejects(links.del(REC), /关联数据库操作失败|delete failure/);
    assert.ok(links.revision() > revisionBefore, '失败的删除尝试也必须使旧信任失效');
    let asked = 0;
    const deleteFailureMark = events.length;
    const afterDeleteFailure = makeHarness(
        api,
        {
            links,
            confirmTarget: (handle) => {
                asked++;
                assert.equal(handle.name, 'B.planet.zip');
                return false;
            },
            pickSaveHandle: async () => {
                throw new Error('拒绝确认后不得自动重选或写文件');
            }
        },
        events
    );
    assert.equal(await afterDeleteFailure.exporter.exportWorld(REC), false);
    assert.equal(asked, 1);
    assert.equal(events.slice(deleteFailureMark).filter((e) => e[0] === 'write').length, 0);
    assert.equal(db.rows.get(versionKey(REC.key)), handleB, '失败删除后旧记录（当前关联 B）仍真实存在，但已被拦截');

    db.failure.del = null;
    let externalAsks = 0;
    const externalMark = events.length;
    const external = makeHarness(
        api,
        {
            links,
            confirmTarget: (handle) => {
                externalAsks++;
                assert.equal(handle.name, 'C.planet.zip');
                return false;
            },
            pickSaveHandle: async () => {
                throw new Error('拒绝确认后不得自动写 C');
            }
        },
        events
    );
    await links.set(REC, makeHandle('C.planet.zip', events));
    assert.equal(await external.exporter.exportWorld(REC), false);
    assert.equal(externalAsks, 1, '导入等外部改绑的新目标同样要先确认或重选');
    assert.equal(events.slice(externalMark).filter((e) => e[0] === 'write').length, 0);
});

test('P0-02 连续保存串行：慢的另存 B 未完成时，后发普通保存不得抢写旧 A，完成后只写最新 B', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const events = [];
    const handleA = makeHandle('A.planet.zip', events);
    const gate = deferred();
    const handleB = makeHandle('B.planet.zip', events, { gate });
    db.rows.set(versionKey(REC.key), handleA);
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let confirms = 0,
        picks = 0;
    const h = makeHarness(
        api,
        {
            links,
            confirmTarget: (handle) => {
                confirms++;
                assert.equal(handle.name, 'A.planet.zip');
                return true;
            },
            pickSaveHandle: async () => {
                picks++;
                return handleB;
            }
        },
        events
    );
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(confirms, 1);
    const first = h.exporter.exportWorld(REC, 'saveAs');
    const second = h.exporter.exportWorld(REC);
    let secondSettled = false;
    second.then(() => {
        secondSettled = true;
    });
    for (let i = 0; i < 60 && !events.some((e) => e[0] === 'write' && e[1] === 'B.planet.zip'); i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(
        events.some((e) => e[0] === 'write' && e[1] === 'B.planet.zip'),
        true,
        '另存 B 应已开始写入并等待关闭前的异步步骤'
    );
    assert.equal(secondSettled, false, '后发保存必须排队等待前一次另存完成');
    assert.equal(h.exporter.isSaving(), true);
    assert.equal(h.writes('A.planet.zip').length, 1, '等待期间旧 A 不得收到抢跑的第二次内容');
    gate.resolve();
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.equal(picks, 1);
    assert.equal(confirms, 1);
    assert.deepEqual(
        h.writes().map((e) => [e[1], e[2]]),
        [
            ['A.planet.zip', 'content-1'],
            ['B.planet.zip', 'content-2'],
            ['B.planet.zip', 'content-3']
        ]
    );
    assert.equal(h.exporter.isSaving(), false);
    assert.equal(db.rows.get(versionKey(REC.key)), handleB);
});

test('P0-02 队列异常安全：回调抛错/取消失败都解除忙碌计数，后续保存可继续', async () => {
    const api = await loadApi();
    let attempts = 0;
    const h = makeHarness(api, {
        canPick: () => false,
        isDesktop: false,
        download: () => {
            attempts++;
            if (attempts === 1) throw new Error('injected DOM failure');
        }
    });
    await assert.rejects(h.exporter.exportWorld(REC), /injected DOM failure/);
    assert.equal(h.exporter.isSaving(), false);
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(attempts, 2);
    assert.equal(h.exporter.isSaving(), false);
});

test('P0-02 已确认的旧目标写入失败后撤销会话信任：下次普通保存必须重新确认', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const events = [];
    let attempts = 0;
    const handleA = {
        name: 'A.planet.zip',
        async createWritable() {
            return {
                async write(blob) {
                    const text = await blob.text();
                    events.push(['write', 'A.planet.zip', text]);
                    attempts++;
                    if (attempts === 2) throw new DOMException('注入磁盘空间不足', 'QuotaExceededError');
                },
                async close() {
                    events.push(['close', 'A.planet.zip']);
                },
                async abort() {
                    events.push(['abort', 'A.planet.zip']);
                }
            };
        }
    };
    db.rows.set(versionKey(REC.key), handleA);
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let confirms = 0;
    const h = makeHarness(
        api,
        {
            links,
            isDesktop: true,
            canPick: () => false,
            confirmTarget: (handle) => {
                confirms++;
                assert.equal(handle.name, 'A.planet.zip');
                return true;
            }
        },
        events
    );
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(confirms, 1);
    const secondMark = events.length;
    assert.equal(await h.exporter.exportWorld(REC), false, '写入失败后桌面回退只生成待系统确认的下载');
    assert.equal(confirms, 1, '已确认并成功的 A 在写入失败前可直接复用');
    assert.equal(attempts, 2);
    const secondToasts = h.toasts().slice(1);
    assert.ok(
        secondToasts.some(
            (message) =>
                message.includes('原位置写不进去') &&
                message.includes('注入磁盘空间不足') &&
                message.includes('原世界存档仍保留')
        )
    );
    assert.ok(!secondToasts.some((message) => message.includes('已更新世界文件')), '失败写入绝不能报告已更新');
    assert.equal(events.slice(secondMark).filter((e) => e[0] === 'download').length, 1);
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(confirms, 2, '写失败必须撤销信任，下一次普通保存重新确认');
    assert.equal(attempts, 3);
    assert.equal(h.exporter.isSaving(), false);
});

test('P0-02 新目标关联写入期间发生外部关联变更：旧代数确认不传递给下一次自动写', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const events = [];
    const raw = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    let interfere = false;
    const links = {
        revision: raw.revision,
        get: raw.get,
        del: raw.del,
        transfer: raw.transfer,
        async set(key, handle) {
            await raw.set(key, handle);
            if (interfere) {
                interfere = false;
                // 模拟另一次关联操作改动了代数但没改掉刚保存的 B（例如删除失败仍保留 B）；后续自动写不能借用本次确认。
                db.failure.del = new Error('注入并发关联删除失败');
                try {
                    await assert.rejects(raw.del(REC), /关联数据库操作失败|并发关联删除失败/);
                } finally {
                    db.failure.del = null;
                }
            }
        }
    };
    let picks = 0;
    let confirms = 0;
    const handleB = makeHandle('B.planet.zip', events);
    const h = makeHarness(
        api,
        {
            links,
            pickSaveHandle: async () => {
                picks++;
                return handleB;
            },
            confirmTarget: (handle) => {
                confirms++;
                assert.equal(handle.name, 'B.planet.zip');
                return false;
            }
        },
        events
    );
    interfere = true;
    assert.equal(await h.exporter.exportWorld(REC), true);
    assert.equal(picks, 1);
    assert.equal(raw.revision(), 2, 'set 与随后失败的 del 各自推进代数');
    assert.equal(db.rows.get(versionKey(REC.key)), handleB);
    const mark = events.length;
    assert.equal(await h.exporter.exportWorld(REC), false);
    assert.equal(confirms, 1, '关联代数被外部改动后，下一次普通保存必须先确认');
    assert.ok(h.toasts().at(-1).includes('已取消更新原文件「B.planet.zip」'));
    assert.equal(events.slice(mark).filter((e) => e[0] === 'write').length, 0, '未确认不得自动写 B');
    assert.equal(h.writes('B.planet.zip').length, 1);
    assert.equal(h.exporter.isSaving(), false);
});

for (const mode of ['reference', 'clone', 'different', 'renamed', 'missing', 'throw', 'race']) {
    test('P0-03 shared database identity ' + mode, async () => {
        const api = await loadApi();
        const db = createDatabase();
        const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        const other = api.createWorldFileLinks(db.open, undefined, VER, RULES);
        const events = [];
        const a = makeHandle('world.planet.zip', events);
        const b = mode === 'reference' ? a : makeHandle(mode === 'renamed' ? 'b.zip' : a.name, events);
        if (mode !== 'missing') {
            a.isSameEntry = async (h) => {
                if (mode === 'throw') throw new Error('identity unavailable');
                if (mode === 'race') await links.set(REC, a);
                return h === b && (mode === 'clone' || mode === 'race');
            };
        }
        const page = makeHarness(api, { links, pickSaveHandle: async () => a, confirmTarget: () => false }).exporter;
        await page.exportWorld(REC, 'saveAs');
        await other.set(REC, b);
        events.length = 0;
        await page.exportWorld(REC);
        assert.equal(events.filter((e) => e[0] === 'write').length, ['reference', 'clone'].includes(mode) ? 1 : 0);
        assert.equal(page.isSaving(), false);
    });
}

test('P1-05 independent world associations survive changes, failures and transfers', async () => {
    const api = await loadApi();
    const db = createDatabase();
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    const events = [];
    const handles = Object.fromEntries(['A','B','C'].map(n => [n, makeHandle(n + '.planet.zip', events)]));
    let target = handles.A;
    const h = makeHarness(api, { links, pickSaveHandle: async () => target, confirmTarget: () => false }, events);
    const records = Object.fromEntries(['A','B','C'].map(n => [n, {...REC, key:'world-' + n, name:'same name'}]));
    for (const n of ['A','B','C']) {
        target = handles[n];
        await h.exporter.exportWorld(records[n], 'saveAs');
    }
    for (const n of ['A','C','B','A']) {
        events.length = 0;
        await h.exporter.exportWorld(records[n]);
        assert.deepEqual(events.filter(e => e[0] === 'write').map(e => e[1]), [n + '.planet.zip']);
    }
    const rev = links.revision(records.A);
    await links.del(records.B);
    assert.equal(links.revision(records.A), rev);
    await links.transfer(records.C, {...records.C, key:'world-D'});
    assert.equal(links.revision(records.A), rev);
    events.length = 0;
    await h.exporter.exportWorld(records.A);
    assert.equal(events.filter(e => e[0] === 'write').length, 1);
});

test('P1-05 unrelated failed association preserves trusted target', async () => {
    const api = await loadApi(), db = createDatabase(), events = [];
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    const a = makeHandle('A.planet.zip', events), b = makeHandle('B.planet.zip', events);
    let target = a;
    const h = makeHarness(api, {links, pickSaveHandle:async()=>target, confirmTarget:()=>false}, events);
    const other = {...REC, key:'other'};
    await h.exporter.exportWorld(REC,'saveAs');
    db.failure.put = new Error('unavailable');
    target = b;
    await h.exporter.exportWorld(other,'saveAs');
    db.failure.put = null;
    events.length = 0;
    await h.exporter.exportWorld(REC);
    assert.deepEqual(h.writes().map(x=>x[1]), ['A.planet.zip']);
});
test('P1-05 same world revision invalidates on failed mutation and shared legacy keys', async () => {
    const api = await loadApi(), db = createDatabase();
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    const old = links.revision(REC);
    db.failure.del = new Error('unavailable');
    await assert.rejects(links.del(REC));
    assert.notEqual(links.revision(REC), old);
    assert.equal(links.revision(REC.key + '\0old\0rules'), links.revision(REC));
});
test('P1-05 bounded revision storage cannot revive an old trust stamp', async () => {
    const api = await loadApi(), db = createDatabase();
    const links = api.createWorldFileLinks(db.open, undefined, VER, RULES);
    const old = links.revision(REC);
    for (let i=0;i<4100;i++) await links.set('key-' + i, {name:'unused'});
    assert.notEqual(links.revision(REC), old);
});

test('versioned file identity separates engine and rules with legacy fallback',async()=>{
    const api=await loadApi(),db=createDatabase();
    const links=api.createWorldFileLinks(db.open,undefined,VER,RULES);
    const a={...REC,engineVersion:'old'},b={...REC,rulesVersion:'other'};
    const ha={name:'old'},hb={name:'rules'},hc={name:'current'};
    db.rows.set(REC.key,{name:'legacy'});
    await links.set(a,ha);await links.set(b,hb);await links.set(REC,hc);
    for(const [record,handle] of [[a,ha],[b,hb],[REC,hc]]) {
        const encoded=encodeURIComponent(api.worldFileKey(record,VER,RULES));
        assert.equal(await links.get(decodeURIComponent(encoded)),handle);
    }
    await links.del(REC,true);
    assert.equal((await links.get(REC)).name,'legacy');
});
for (const [scenario,linked] of [
    ['only historical',0], ['only current',1]
]) test('versioned association: '+scenario,async()=>{
    const api=await loadApi(),db=createDatabase();
    const links=api.createWorldFileLinks(db.open,undefined,VER,RULES);
    const records=[{...REC,engineVersion:'old'},REC];
    const handle={name:'同名.planet.zip',directory:scenario};
    await links.set(records[linked],handle);
    assert.equal(await links.get(records[linked]),handle);
    assert.equal(await links.get(records[1-linked]),null);
});
test('versioned association takes precedence over a legacy name',async()=>{
    const api=await loadApi(),db=createDatabase();
    const links=api.createWorldFileLinks(db.open,undefined,VER,RULES);
    const legacy={name:'legacy'},current={name:'current'};
    db.rows.set(REC.key,legacy);
    await links.set(REC,current);
    assert.equal(await links.get(REC),current);
    assert.equal(await links.get({...REC,rulesVersion:'old'}),legacy);
});
test('same display and file names retain distinct association identities',async()=>{
    const api=await loadApi(),db=createDatabase();
    const links=api.createWorldFileLinks(db.open,undefined,VER,RULES);
    const other={...REC,rulesVersion:'other'};
    const a={name:'同名.planet.zip',directory:'甲'},b={name:'同名.planet.zip',directory:'乙'};
    await links.set(REC,a);await links.set(other,b);
    assert.equal(await links.get(REC),a);
    assert.equal(await links.get(other),b);
});
