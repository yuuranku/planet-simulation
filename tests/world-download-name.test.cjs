'use strict';
// P1-04：校验真实 main.js 的导出适配层传到 HTMLAnchorElement.download 的唯一后缀。
// 注入 File API/编码器/DOM 边界，不触发真实系统下载或选择器；P0-02 的跨重启/写回安全性由独立测试覆盖。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
// 默认验证本轮生成的发布前端；可用环境变量在受限的修复前产物上运行同一组用例。
const mainPath = process.env.PLANET_WORLD_TEST_MAIN || path.join(root, 'site/engine/app/main.js');
const exportPath = process.env.PLANET_WORLD_TEST_EXPORT || path.join(root, 'site/engine/app/world-file-export.js');

function loadRealAdapter(options = {}) {
    const code = fs.readFileSync(mainPath, 'utf8');
    const start = code.indexOf('const exporter = G.WorldFileExport');
    const end = code.indexOf('async function fileInfo(key)', start);
    assert.ok(start >= 0 && end > start, 'main.js 导出适配层提取边界已改变；请更新测试以加载实际发布代码');
    const adapter = code.slice(start, end);
    const exports = fs.readFileSync(exportPath, 'utf8');
    const anchors = [];
    const revoked = [];
    const picked = [];
    const log = [];
    let pickBehavior = Object.prototype.hasOwnProperty.call(options, 'pickBehavior')
        ? options.pickBehavior || 'none'
        : 'default';
    let canPick =
        options.canPick !== undefined
            ? options.canPick
            : typeof options.pickHandle === 'function' || typeof options.pickBehavior === 'string';
    const createdBlobs = [];
    const urlToBlob = new Map();
    let urlSeq = 0;
    const W = {
        __planetDesktopHost: !!options.desktop,
        AndroidDownload: options.android ? {} : undefined,
        BuiltinEarth: { matches: () => false },
        showSaveFilePicker: async (opts) => {
            picked.push(opts.suggestedName);
            if (pickBehavior === 'cancel') throw new DOMException('cancel', 'AbortError');
            if (pickBehavior === 'security') throw new DOMException('blocked', 'SecurityError');
            if (pickBehavior === 'denied') throw new DOMException('denied', 'NotAllowedError');
            if (pickBehavior === 'fail') throw new DOMException('picker broke', 'InvalidStateError');
            if (typeof options.pickHandle !== 'function') return options.linked || undefined;
            const handle = options.pickHandle(opts.suggestedName);
            return handle;
        }
    };
    const env = {
        window: W,
        G: W,
        console: { warn() {} },
        APP_VER: '1.7.0.5',
        appMain: { _lastSaveSucceeded: true },
        canPick: () => canPick,
        FILE_TYPES: [],
        worldFile: async () => {
            const blob = new Blob(['real-export-bytes-' + (createdBlobs.length + 1)]);
            createdBlobs.push(blob);
            return { blob, markers: [], names: {} };
        },
        files: {
            get: async () => options.linked || null,
            set: async () => {},
            del: async () => {},
            transfer: async () => {}
        },
        toastMain: (message) => log.push(message),
        renderFileInfo() {},
        document: {
            createElement: (tag) => {
                assert.equal(tag, 'a');
                const a = {
                    href: '',
                    download: '',
                    removed: false,
                    click() {
                        anchors.push({
                            href: this.href,
                            download: this.download,
                            attached: this.attached,
                            removedBeforeClick: this.removed
                        });
                    },
                    remove() {
                        this.removed = true;
                    }
                };
                return a;
            },
            body: {
                append(el) {
                    el.attached = true;
                }
            }
        },
        URL: {
            createObjectURL: (blob) => {
                const url = 'blob:fixture-' + ++urlSeq;
                urlToBlob.set(url, blob);
                return url;
            },
            revokeObjectURL: (url) => revoked.push(url)
        },
        setTimeout: (fn, ms) => {
            env.timers.push({ fn, ms });
            return env.timers.length;
        },
        timers: []
    };
    // download 函数通过 vm 上下文的全局绑定访问 document/URL/setTimeout。
    const vm = require('node:vm');
    vm.createContext(env);
    vm.runInContext(exports, env);
    vm.runInContext(
        adapter + '\nwindow.go = exportWorld; window.__setAppState = function(ok){ appMain._lastSaveSucceeded = ok; };',
        env
    );
    return {
        go: (record, mode) => W.go(record, mode),
        anchors,
        revoked,
        picked,
        log,
        timers: env.timers,
        createdBlobs,
        urlToBlob,
        setLastSaveSucceeded: (ok) => W.__setAppState(ok),
        setPickBehavior: (value) => {
            pickBehavior = value === undefined ? 'default' : value;
            canPick = typeof value === 'string';
        },
        releaseTimers: () => {
            const pending = env.timers.splice(0);
            for (const t of pending) {
                assert.equal(t.ms, 30000);
                t.fn();
            }
        }
    };
}

const REC = Object.freeze({ key: 'seed-1', engineVersion: '1.7.0.5', rulesVersion: 'r1', state: {} });
const named = (name) => ({ ...REC, name });

test('P1-04 真实锚点最终下载名：空名/异常名字符按原意保留，绝不自动重复追加 .planet.zip', async () => {
    const h = loadRealAdapter();
    const cases = [
        ['验收星', '验收星.planet.zip'],
        ['Expedition Alpha', 'Expedition Alpha.planet.zip'],
        ['v1.2', 'v1.2.planet.zip'],
        ['第2章.终稿', '第2章.终稿.planet.zip'],
        ['', '世界.planet.zip'],
        ['   ', '世界.planet.zip'],
        ['已命名.planet.zip', '已命名.planet.zip'],
        ['world.ZIP', 'world.ZIP.planet.zip']
    ];
    let i = 0;
    for (const [name, expected] of cases) {
        const ok = await h.go(named(name));
        assert.equal(ok, true, JSON.stringify(name));
        const anchor = h.anchors.at(-1);
        assert.equal(anchor.download, expected, JSON.stringify(name));
        assert.equal(anchor.href, 'blob:fixture-' + ++i);
        assert.equal(anchor.attached, true, '先挂到 DOM 再点击');
        assert.equal(anchor.removedBeforeClick, false);
        assert.equal(h.timers.length, i, '每次下载计划释放 Blob URL');
    }
    assert.equal(h.anchors.length, cases.length, '每个世界只触发一个下载锚点');
    h.releaseTimers();
    assert.deepEqual(
        h.revoked,
        h.anchors.map((a) => a.href),
        '30 秒后释放全部 Blob URL'
    );
    assert.equal(h.log.length, cases.length);
    assert.match(h.log[0], /已下载到默认的下载文件夹.*1.7.0.5/);
});

test('P1-04 无选择器、Android 原生、桌面回退以及允许回退的 picker 异常共用精确命名且无重复后缀', async () => {
    const android = loadRealAdapter({ android: true });
    assert.equal(await android.go(named('验收星')), true);
    assert.equal(android.anchors.at(-1).download, '验收星.planet.zip');
    assert.equal(android.log.length, 0, 'Android 原生下载不显示浏览器说明 toast');
    android.releaseTimers();
    assert.equal(android.revoked.length, 1);

    for (const behavior of ['cancel', 'security', 'denied', 'fail']) {
        const h = loadRealAdapter({ pickBehavior: behavior });
        const ok = await h.go(named('Fallback World v2.5'));
        const canFallback = behavior === 'security' || behavior === 'denied';
        assert.equal(
            ok,
            canFallback,
            behavior + '：允许回退的 SecurityError/NotAllowedError 走浏览器下载；桌面的回退仍返回待宿主确认'
        );
        if (behavior === 'cancel' || behavior === 'fail') {
            assert.equal(h.anchors.length, 0);
            if (behavior === 'cancel') assert.equal(h.log.length, 0, '取消不报错');
            else assert.match(h.log.join(' | '), /选择保存位置失败.*picker broke/, '选择器自身故障不冒充权限回退');
            assert.equal(h.picked.length, 1);
            assert.equal(h.picked[0], 'Fallback World v2.5.planet.zip');
            continue;
        }
        assert.equal(h.anchors.length, 1, behavior);
        assert.equal(h.anchors[0].download, 'Fallback World v2.5.planet.zip');
        assert.equal(h.picked[0], 'Fallback World v2.5.planet.zip', '建议保存名与实际下载名一致');
        h.releaseTimers();
        assert.equal(h.revoked.length, 1);
    }
    const desktop = loadRealAdapter({ pickBehavior: 'denied', desktop: true });
    assert.equal(await desktop.go(named('验收星')), false, '桌面回退等宿主确认下载完成');
    assert.equal(desktop.anchors.at(-1).download, '验收星.planet.zip');
    assert.match(desktop.log.at(-1), /请在系统保存对话框中确认/);
    desktop.releaseTimers();
});

test('P1-04 正常选择器路径只写文件，不触发下载；建议名始终是单后缀', async () => {
    const events = [];
    for (const saveAs of [false, true]) {
        const h = loadRealAdapter({
            pickHandle: (name) => ({
                name,
                async createWritable() {
                    return {
                        async write(blob) {
                            events.push(['write', name, await blob.text()]);
                        },
                        async close() {
                            events.push(['close', name]);
                        }
                    };
                }
            })
        });
        const ok = await h.go(named('验收星'), saveAs ? 'saveAs' : undefined);
        assert.equal(ok, true);
        assert.deepEqual(h.picked, ['验收星.planet.zip'], 'picker 只收到一次单后缀建议名');
        assert.equal(h.anchors.length, 0, 'FSA 成功路径不生成下载锚点');
        assert.equal(h.timers.length, 0, '不创建无意义的 Blob URL 释放定时器');
        assert.match(h.log.join(' | '), /已保存到你选的位置「验收星\.planet.zip」/);
        assert.equal(h.createdBlobs.length, 1, '每个世界仅编码一次');
    }
    assert.equal(events.filter((e) => e[0] === 'write').length, 2);
    assert.equal(events.filter((e) => e[0] === 'close').length, 2);
});

test('P1-04 本机存档 Promise 失败仍拦住导出（保留 P0-01 保护）', async () => {
    const h = loadRealAdapter();
    h.setLastSaveSucceeded(false);
    const pending = h.go(Promise.resolve({ key: 'k', engineVersion: '1', rulesVersion: '1', name: '不应下载' }));
    assert.equal(await pending, false);
    assert.equal(h.createdBlobs.length, 0);
    assert.equal(h.anchors.length, 0);
    assert.equal(h.picked.length, 0);
    assert.match(h.log.join(' | '), /未能保存，已停止导出/);
});

test('P1-04 共享文件名函数只加一次后缀，不重写合法名字', () => {
    const tsPath = process.env.PLANET_WORLD_TEST_TS || path.join(root, 'src/ui/world-file-export.ts');
    const out = require('esbuild').buildSync({
        entryPoints: [tsPath],
        write: false,
        format: 'iife',
        platform: 'neutral'
    });
    const window = {};
    const api = new Function('window', out.outputFiles[0].text + '\nreturn window.WorldFileExport;')(window);
    assert.equal(typeof api.worldArchiveFilename, 'function');
    assert.equal(api.worldArchiveFilename('验收星'), '验收星.planet.zip');
    assert.equal(api.worldArchiveFilename('v1.2'), 'v1.2.planet.zip');
    assert.equal(api.worldArchiveFilename('a.planet.zip'), 'a.planet.zip', '已有归档后缀的名字不再叠加');
    assert.equal(api.worldArchiveFilename('已含.planet.zip'), '已含.planet.zip');
    assert.equal(api.worldArchiveFilename(''), '世界.planet.zip');
    assert.equal(api.worldArchiveFilename('   '), '世界.planet.zip');
    assert.equal(api.worldArchiveFilename(undefined), '世界.planet.zip');
});
