'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'site', file), 'utf8');
const bridge = read('app/engine-bridge.js');
const shell = read('app/site.js');
const main = read('engine/app/main.js');
const tick = () => new Promise((resolve) => setImmediate(resolve));
function between(source, start, end) {
    const a = source.indexOf(start);
    const b = source.indexOf(end, a + 1);
    assert.ok(a >= 0 && b > a, start);
    return source.slice(a, b);
}

test('引擎首条依赖报错可在通信桥加载前上报，忽略外部资源并只报告一次', () => {
    class HTMLScriptElement {}
    const window = new EventTarget();
    const document = new EventTarget();
    const messages = [];
    const location = { origin: 'http://127.0.0.1:18971' };
    const context = {
        window,
        document,
        HTMLScriptElement,
        location,
        URL,
        parent: { postMessage: (data, target) => messages.push({ data, target }) },
        addEventListener: (type, fn, capture) => window.addEventListener(type, fn, { capture }),
        removeEventListener: (type, fn, capture) => window.removeEventListener(type, fn, { capture })
    };
    vm.runInNewContext(read('engine/entry-init.js'), context);
    const fail = (filename) => window.dispatchEvent(Object.assign(new Event('error'), { filename, lineno: 45 }));
    fail('https://example.invalid/bad.js');
    assert.equal(messages.length, 0);
    fail(location.origin + '/engine/app/config.js?build=1');
    fail(location.origin + '/engine/app/main.js');
    assert.equal(messages.length, 1);
    assert.equal(messages[0].target, location.origin);
    assert.equal(messages[0].data.context, 'boot');
    assert.match(messages[0].data.message, /config\.js.*45/);
});

test('脚本资源缺失时显示文件名，页面加载结束后不再拦截运行中错误', () => {
    class HTMLScriptElement {}
    for (const loaded of [false, true]) {
        const sent = [],
            handlers = new Map(),
            document = new EventTarget();
        const location = { origin: 'http://127.0.0.1:18971' };
        vm.runInNewContext(read('engine/entry-init.js'), {
            window: {},
            document,
            HTMLScriptElement,
            location,
            URL,
            parent: { postMessage: (data) => sent.push(data) },
            addEventListener: (key, fn) => handlers.set(key, fn),
            removeEventListener: (key) => handlers.delete(key)
        });
        if (loaded) document.dispatchEvent(new Event('DOMContentLoaded'));
        handlers.get('error')?.({
            target: Object.assign(new HTMLScriptElement(), { src: location.origin + '/app/engine-bridge.js?v=1' })
        });
        assert.equal(sent.length, loaded ? 0 : 1);
        if (!loaded) assert.match(sent[0].message, /engine-bridge\.js 加载失败/);
    }
});

test('退出编辑等待异步保存，并区分取消、保存异常和保存完成', async () => {
    const sent = [];
    const modal = { hidden: true };
    const editor = {};
    const Studio = { isOpen: true, _S: () => editor };
    let observer;
    const leave = vm.runInNewContext(
        between(bridge, 'async function leaveEditor()', 'function chooseTopic(') + '\nleaveEditor',
        {
            Studio,
            byId: (id) => (id === 'stModal' ? modal : { hidden: true }),
            send: (_, { open }) => sent.push(open),
            MutationObserver: class {
                constructor(f) {
                    observer = f;
                }
                observe() {}
                disconnect() {
                    observer = null;
                }
            }
        }
    );
    editor.applying = true;
    await assert.rejects(leave(), /请先完成/);
    editor.applying = false;
    Studio.exit = async () => {
        throw Error('存储空间已满');
    };
    await assert.rejects(leave(), /已满/);
    assert.equal(observer, null);
    Studio.exit = async () => {};
    await assert.rejects(leave(), /已取消/);
    const save = Promise.withResolvers();
    Studio.exit = async () => {
        await save.promise;
        Studio.isOpen = false;
    };
    let closed = false;
    const job = leave().then(() => (closed = true));
    modal.hidden = false;
    observer();
    assert.equal(sent.at(-1), true);
    modal.hidden = true;
    observer();
    await tick();
    assert.equal(closed, false);
    save.resolve();
    await job;
    assert.equal(closed, true);
    assert.equal(observer, null);
    assert.equal(sent.at(-1), false);
});

test('魔法设置完成后，编辑栏恢复实际工具。新面板收到的迟到回执也以当前工具为准', async () => {
    const states = [];
    const edit = Promise.withResolvers();
    let mode = 'magic';
    const choose = vm.runInNewContext(between(bridge, 'function chooseStep(', 'function search(') + '\nchooseStep', {
        steps: new Set(['magic', 'terrain', 'water']),
        Studio: { chooseStep: (step) => (step === 'magic' ? edit.promise : undefined) },
        publishMode: () => states.push(mode)
    });
    choose('magic');
    mode = 'water';
    choose('water');
    edit.resolve();
    await tick();
    assert.deepEqual(states, ['water']);
});

test('快速点地势、水系再回海陆时不丢最后一次点击，退出后不再触发过期步骤', () => {
    const requests = [];
    const context = {
        mode: 'edit',
        nativeMode: 'edit',
        step: 'outline',
        navigating: false,
        gateBusy: false,
        driveMode: (target, step) => {
            context.navigating = true;
            requests.push([target, step]);
        }
    };
    const selectStep = vm.runInNewContext(
        between(shell, 'function selectStep(', 'function applyTheme(') + '\nselectStep',
        context
    );
    for (const step of ['terrain', 'water', 'outline']) selectStep(step);
    context.gateBusy = true;
    selectStep('country');
    context.gateBusy = false;
    context.nativeMode = 'map';
    selectStep('province');
    assert.deepEqual(requests, [
        ['edit', 'terrain'],
        ['edit', 'water'],
        ['edit', 'outline']
    ]);
});

test('载入编辑器时点总览，先前编辑回执不能覆盖返回操作', async () => {
    const inflight = Promise.withResolvers();
    const sent = [],
        states = [];
    const ctx = {
        world: {},
        draft: null,
        navigation: 0,
        navigating: false,
        job: null,
        progress: { active: false },
        controls: {},
        gateBusy: false,
        nativeMode: 'map',
        mode: 'map',
        gateClose: async () => {},
        gateOpen() {},
        wait: async () => {},
        motion: {},
        $: () => ({ classList: { remove() {} } }),
        render() {},
        refreshHomeInfo() {},
        setWorkspace: (v) => states.push(v),
        command: (fields) => {
            sent.push(fields.action);
            return fields.mode === 'edit' ? inflight.promise : Promise.resolve();
        }
    };
    const { driveMode, gated } = vm.runInNewContext(
        between(shell, 'async function driveMode(', 'function editorRecoveryButton(') +
            between(shell, 'async function gated(', 'function openTab(') +
            '\n({driveMode,gated})',
        ctx
    );
    const incoming = driveMode('edit');
    await gated('overview');
    inflight.resolve();
    assert.equal(await incoming, false);
    assert.deepEqual(sent, ['mode', 'suspend']);
    assert.deepEqual(states, ['overview']);
    assert.equal(ctx.navigating, false);
    assert.equal(ctx.gateBusy, false);
});

test('线程崩溃拒绝在途请求、清理旧地图和首页引用，连续失败后下次操作按需恢复', async () => {
    const workers = [],
        events = [];
    let blocked = false;
    const appMain = {
        data: {},
        state: {},
        history: {},
        planetData: {},
        planetCanvas: {},
        onWorldCleared() {
            events.push('cleared');
        }
    };
    const { startWorker, call } = vm.runInNewContext(
        between(main, 'let worker, seq =', 'appMain.call = call;') + '\n({startWorker,call})',
        {
            Worker: class {
                constructor() {
                    if (blocked) throw Error('拒绝构造');
                    workers.push(this);
                }
                terminate() {}
                postMessage(data) {
                    events.push(data.type);
                }
            },
            appMain,
            G: {
                WorldRepository: { bindSnapshotWorker() {}, unbindSnapshotWorker() {} },
                Home: {
                    setJob() {},
                    show() {
                        events.push('home');
                    }
                }
            },
            clearTimeout,
            toastMain: (message) => events.push(message),
            discardGlobeMain() {},
            clearTools() {},
            map: {
                clearWorld() {
                    events.push('map');
                }
            },
            committingWorld: false,
            applyingHuman: false,
            activeSaveSource: undefined,
            pendingGeneration: null,
            planetReq: {},
            index: [],
            resList: []
        }
    );
    startWorker();
    const pending = call('history', {});
    const fail = () => workers.at(-1).onerror({ preventDefault() {} });
    fail();
    await assert.rejects(pending, /worker\.js/);
    assert.equal(appMain.data, null);
    assert.equal(appMain.planetData, null);
    assert.equal(appMain.state, null);
    assert.deepEqual(events.slice(1, 4), ['map', 'cleared', 'home']);
    fail();
    fail();
    fail();
    assert.equal(workers.length, 4);
    blocked = true;
    await assert.rejects(call('reroll', {}), /拒绝构造/);
    blocked = false;
    const next = call('history', {});
    assert.equal(workers.length, 5);
    assert.equal(events.at(-1), 'history');
    fail();
    await assert.rejects(next, /worker\.js/);
});

test('综合图集按需加载，导出和实时画面共用解码，失败后仅重试缺失图片', async () => {
    const urls = [],
        warnings = [];
    let draws = 0,
        fields = 0,
        fail = true;
    const barrier = Promise.withResolvers();
    const app = {
        data: { W: 128 },
        call: async () => {
            fields++;
            return { data: {} };
        },
        auxForTopic: () => ({}),
        map: { draw: () => draws++ }
    };
    const G = { app };
    vm.runInNewContext(read('engine/app/compo-map.js'), {
        window: G,
        console: { warn: (message) => warnings.push(message) },
        Image: class {
            async decode() {
                urls.push(this.src);
                await barrier.promise;
                if (fail && this.src.includes('compo-trees')) throw Error('404');
            }
        }
    });
    const map = G.CompoMap;
    assert.equal(urls.length, 0);
    const exp = () => map.exportSymbols(app, 128, 0, 1);
    const first = exp();
    assert.equal(map.ready(), false);
    assert.match(map.legend(), /加载中/);
    assert.equal(new Set(urls).size, 8);
    assert.equal(fields, 1);
    barrier.resolve();
    await assert.rejects(first, /图集加载失败.*trees/);
    assert.equal(map.ready(), false);
    assert.match(map.legend(), /图集加载失败/);
    assert.equal(urls.length, 8);
    assert.equal(warnings.length, 1);
    fail = false;
    const draw = await exp();
    assert.equal(typeof draw, 'function');
    assert.equal(map.ready(), true);
    assert.equal(urls.length, 9);
    assert.match(urls[8], /compo-trees/);
    assert.equal(fields, 1);
    assert.ok(draws >= 2);
    map.resetWorld();
    assert.throws(() => draw({}, 0, 20), /世界已切换/);
});

test('清空地图后，同一世界的首帧尚未收到海岸线时仍建立空路径，后续图层可补齐', () => {
    const g = { AtlasViewport: {}, MapIcons: {}, Noise: {}, matchMedia: () => ({ matches: false }) };
    class Path2D {}
    vm.runInNewContext(read('engine/app/map.js'), { window: g, self: g, Path2D, matchMedia: g.matchMedia });
    const map = Object.assign(Object.create(g.MapView.prototype), {
        d: { plateSegs: [], W: 128 },
        stopMotion() {},
        clearMotionPreview() {},
        clearTiles() {},
        cancelTiles() {},
        buildRoadPaths: () => ({}),
        smallLakePaths: () => [],
        newPath: () => new Path2D(),
        draftPaths: { key: '旧底稿' },
        stillView: { d: {} }
    });
    map.buildPaths();
    const first = map.paths.cont.sea;
    map.buildPaths();
    assert.equal(map.paths.cont.sea, first);
    map.clearWorld();
    assert.equal(map.draftPaths, null);
    assert.equal(map.stillView, null);
    map.d = { plateSegs: [], W: 128 };
    map.buildPaths();
    assert.ok(map.paths.cont.sea instanceof Path2D);
    assert.notEqual(map.paths.cont.sea, first);
    const placeholder = map.paths.cont;
    map.d.contours = [];
    map.buildPaths();
    assert.notEqual(map.paths.cont, placeholder);
});

test('局部应用的历史缓存归新版世界所有，完整包和重摇不会读未应用的快照', () => {
    const signature = vm.runInNewContext(
        between(main, 'const POLITY_CACHE_MAIN', 'async function generate(') + '\nsnapshotSignatureFor',
        { G: { Config: { encode: (s) => s.key }, HumanRules: { VERSION: 'rules' } }, VER: 'engine' }
    );
    const cfg = { terrainV: 2, soilV: 1, climateV: 9, histV: 4, geoV: 2 };
    const original = { key: 'original' };
    const edited = { key: 'edited', humanEdit: { pack: { hash: 'a'.repeat(64) } } };
    const published = { ...edited, creation: { pack: { hash: 'b'.repeat(64) } }, terrainInput: {} };
    assert.equal(signature(original, cfg), signature(original, cfg, true));
    assert.equal(signature(edited, cfg), undefined);
    assert.equal(signature(published, cfg), undefined);
    const local = signature(edited, cfg, true);
    assert.equal(local, signature(original, cfg).replace('original', 'edited') + '|pre-edit=1');
    assert.match(signature(published, cfg, true), /\|creation=b{64}\|pre-edit=1$/);
    for (const excluded of [
        { ...edited, terrainInput: {} },
        { ...edited, earthReference: true },
        { ...edited, humanEdit: { partial: true } },
        { ...published, creation: { ...published.creation, partial: true } }
    ])
        assert.equal(signature(excluded, cfg, true), undefined);
});

test('编辑框尚未关闭时禁止外层跳步和换页，不能把预览或确认框直接隐藏', () => {
    let closed = 0;
    const modal = { hidden: false, querySelector: () => null };
    const context = {
        window: {},
        byId: (id) => (id === 'stModal' ? modal : null),
        sheetOpen: false,
        sheetVisible: () => !modal.hidden
    };
    const { editorPromptBlocks, closeSheets } = vm.runInNewContext(
        between(bridge, 'function editorPromptBlocks(', 'async function handle(') +
            '\n({ editorPromptBlocks, closeSheets })',
        context
    );
    for (const action of ['mode', 'step', 'overview', 'suspend', 'create', 'open', 'import', 'closeSheets']) {
        assert.ok(editorPromptBlocks(action), action);
    }
    assert.equal(editorPromptBlocks('editor-layout'), false);
    closeSheets();
    assert.equal(modal.hidden, false);
    const events = {};
    const engine = { contentDocument: { getElementById: context.byId } };
    vm.runInNewContext(between(shell, 'function studioPromptVisible(', "$('stepStrip').addEventListener('mousedown'"), {
        engine,
        toast() {},
        document: {
            addEventListener(type, fn, capture) {
                assert.equal(capture, true);
                events[type] = fn;
            }
        }
    });
    for (const blocked of [true, false]) {
        let prevented = 0;
        for (const send of [events.pointerdown, events.click]) {
            send({
                target: { closest: () => true },
                preventDefault: () => prevented++,
                stopImmediatePropagation() {}
            });
        }
        assert.equal(prevented, blocked ? 2 : 0);
        // 首页草稿列表和正在编辑时的弹窗共用同一容器，只有列表可以用自己的取消按钮关闭。
        modal.querySelector = (selector) =>
            selector.includes('data-start') && {
                click() {
                    closed++;
                    modal.hidden = true;
                }
            };
    }
    assert.equal(editorPromptBlocks('mode'), false);
    closeSheets();
    assert.equal(closed, 1);
    assert.equal(modal.hidden, true);
});

test('Android 空白草稿先取消当前弹窗，保留编辑器和底下的草稿', () => {
    let canceled = 0;
    const modal = { hidden: false, querySelector: () => null };
    const engine = {
        contentDocument: { getElementById: () => modal },
        contentWindow: {
            __androidBack() {
                canceled++;
                return true;
            }
        }
    };
    const window = {};
    const source =
        between(shell, 'function studioPromptVisible(', 'function guardStudioNavigation(') +
        between(shell, 'window.__androidBack = () => {', '\n    }\n');
    vm.runInNewContext(source, {
        window,
        engine,
        document: { querySelector: () => null },
        $: () => null,
        uiHidden: false,
        gateBusy: true,
        draft: {},
        mode: 'edit'
    });
    assert.equal(window.__androidBack(), true);
    assert.equal(canceled, 1);
    assert.equal(modal.hidden, false);
});
