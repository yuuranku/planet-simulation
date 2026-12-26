'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const diagnostics = read('src/diagnostics.ts');
const exportStudio = read('src/ui/export-studio.ts');
function section(source, start, end) {
    const a = source.indexOf(start);
    const b = source.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
}
function evaluate(source, globals) {
    const js = esbuild.transformSync(source, { loader: 'ts', target: 'es2022' }).code;
    return vm.runInNewContext(js, { URL, ...globals });
}
function context(src, userAgent) {
    class ScriptElement {
        constructor(src) {
            this.src = src;
        }
    }
    const location = new URL('https://example.test/planet-simulation/engine/index.html');
    return evaluate(
        section(diagnostics, '    const scriptSource', '    const dbName') +
            section(diagnostics, '    function environment()', '    function frames(') +
            '\n({ environment, script });',
        {
            HTMLScriptElement: ScriptElement,
            document: { currentScript: new ScriptElement(src) },
            navigator: { userAgent },
            location,
            schema: { scripts: ['engine/app/main.js', 'app/site.js'] }
        }
    );
}
test('diagnostics resolves only allowlisted scripts under the installation prefix', () => {
    const c = context('https://example.test/planet-simulation/app/diagnostics.js?build=1', '');
    assert.equal(c.script('https://example.test/planet-simulation/engine/app/main.js?build=2'), 'engine/app/main.js');
    assert.equal(c.script('https://example.test/planet-simulation/app/site.js'), 'app/site.js');
    assert.equal(c.script('https://example.test/engine/app/main.js'), undefined);
    assert.equal(c.script('https://other.test/planet-simulation/engine/app/main.js'), undefined);
    assert.equal(c.script('https://example.test/planet-simulation/private.js'), undefined);
    const rootContext = context('https://example.test/app/diagnostics.js', '');
    assert.equal(rootContext.script('https://example.test/app/site.js'), 'app/site.js');
});
test('diagnostics identifies Android and Edge before their compatibility tokens', () => {
    const script = 'https://example.test/app/diagnostics.js';
    assert.equal(
        context(script, 'Mozilla/5.0 (Linux; Android 14) Chrome/125.0 Mobile Safari/537.36').environment(),
        'Android14/Chrome125'
    );
    assert.equal(
        context(script, 'Mozilla/5.0 (Windows NT 10.0) Chrome/125.0 Safari/537.36 Edg/125.0').environment(),
        'Windows NT10/Edg125'
    );
    assert.equal(
        context(script, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Mobile Safari/604.1').environment(),
        'iPhone OS17/Version17'
    );
});
test('storage failure is recorded only while recording is authorized', () => {
    const body = section(diagnostics, '    function fallback()', '    function reset()');
    function run(authorized) {
        const events = [];
        const globals = {
            events,
            memory: false,
            consentReady: authorized,
            paused: !authorized,
            current: { active: 1 },
            activeOperations: new Map(),
            opened: false,
            db: undefined,
            refreshStatus() {}
        };
        evaluate(
            'const api = { log(code) { if (consentReady && !paused) events.push(code); } };\n' +
                body +
                '\nfallback(); fallback();',
            globals
        );
        return events;
    }
    assert.deepEqual(run(true), ['STORAGE_UNAVAILABLE']);
    assert.deepEqual(run(false), []);
});
test('export emits success only after completion and always finishes', async () => {
    const body = section(exportStudio, '    async function run(): Promise<void>', '    function eta(');
    for (const outcome of ['success', 'failure', 'cancel']) {
        const events = [];
        const CANCEL = Symbol('cancel');
        const diag = { begin: () => 1, log: (code) => events.push(code), finish: () => events.push('finish') };
        const task = async () => {
            if (outcome === 'failure') throw Error('test');
            if (outcome === 'cancel') throw CANCEL;
        };
        const globals = {
            globalThis: { window: { PlanetDiagnostics: diag } },
            CANCEL,
            job: null,
            startJob: () => ({}),
            world: () => ({}),
            S: { tab: 'svg' },
            exportSvg: task,
            status() {},
            endJob() {},
            console: { error() {} }
        };
        await evaluate(body + '\nrun();', globals);
        assert.deepEqual(
            events,
            outcome === 'success'
                ? ['IMAGE_EXPORT_DONE', 'finish']
                : outcome === 'failure'
                  ? ['IMAGE_EXPORT_FAILED', 'finish']
                  : ['finish']
        );
    }
});

test('Android WebView prefers the Chromium version over Version/4.0', () => {
    assert.equal(
        context(
            'https://example.test/app/diagnostics.js',
            'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Version/4.0 Chrome/125.0 Mobile Safari/537.36'
        ).environment(),
        'Android14/Chrome125'
    );
});
test('build stamps preserve supported release names and reject paths and oversized text', () => {
    const build = evaluate(section(diagnostics, '    const known =', '    function environment()') + '\nbuild;', {});
    for (const stamp of ['1711compat4', '1711maptpl1', '1711diag4', '1711r11'])
        assert.equal(build({ stamp }).stamp, stamp);
    for (const stamp of ['1711a/private', '1711' + 'a'.repeat(21)]) assert.equal(build({ stamp }).stamp, null);
});
test('pack save cancellation retains its UI status and never reports success', async () => {
    const body = section(exportStudio, '    async function exportWorldPackTask(', '    function eta(');
    for (const cancelled of [true, false]) {
        const events = [],
            messages = [];
        const diag = { begin: () => 1, log: (code) => events.push(code), finish: () => events.push('finish') };
        await evaluate(body + '\nrun();', {
            globalThis: { window: { PlanetDiagnostics: diag } },
            job: null,
            startJob: () => ({ t0: 0 }),
            world: () => ({}),
            S: { tab: 'pack' },
            app: () => ({
                exportWorldPack: async () => ({ blob: { size: 1 } }),
                saveWorldPackFile: async () => ({ cancelled, fileName: 'test' })
            }),
            check() {},
            status: (m) => messages.push(m),
            endJob() {},
            performance,
            fmtTime: String,
            fmtBytes: String,
            esc: String,
            CANCEL: Symbol()
        });
        assert.deepEqual(events, cancelled ? ['finish'] : ['IMAGE_EXPORT_DONE', 'finish']);
        if (cancelled) assert.equal(messages.at(-1), '已取消保存。');
    }
});
