const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '../site/engine/app/main.js'), 'utf8');
function section(start, end) {
    const i = main.indexOf(start);
    const j = main.indexOf(end, i);
    assert.ok(i >= 0 && j > i, start);
    return main.slice(i, j);
}
async function exercise(android) {
    const calls = [];
    const cancel = async () => {
        calls.push('picker');
        throw Object.assign(new Error('cancel'), { name: 'AbortError' });
    };
    const env = {
        window: { showOpenFilePicker: cancel, showSaveFilePicker: cancel },
        G: { BuiltinEarth: { matches: () => false } },
        worldFile: async () => ({ blob: {}, markers: [], names: {} }),
        files: { get: async () => null },
        safeWorldFileName: () => 'test',
        download: () => calls.push('save'),
        mainDollar: (id) => ({ click: () => calls.push(id) })
    };
    if (android) env.window.AndroidDownload = {};
    vm.runInNewContext([
        section('const nativeWorldFiles', 'const FILE_TYPES'),
        'const FILE_TYPES = [];',
        section('async function exportWorld(', 'function download('),
        section('async function pickImport(', 'function bindPersonToWorld(')
    ].join('\n'), env);
    await env.exportWorld({ name: 'test' });
    await env.pickImport();
    return calls;
}
test('Android WebView uses native world file flows even when browser pickers are exposed', async () => {
    assert.deepEqual(await exercise(true), ['save', 'importFile']);
});
test('desktop cancellation never triggers a second picker or download', async () => {
    assert.deepEqual(await exercise(false), ['picker', 'picker']);
});

test('migration cancellation ends the pending import and a confirmed copy keeps its own title', async () => {
    const original = { name: 'A', names: { world: 'A' }, state: { codeMount: 'old' }, people: [] };
    const messages = [];
    const window = new EventTarget();
    const env = {
        window, Event, VER: 'test', pendingGeneration: null,
        send: (type, fields) => messages.push([type, fields.action]),
        G: {
            WorldPackage: { decode: async () => structuredClone(original) },
            HumanRules: {}, BuiltinEarth: {}, Wizard: { close() {} },
            Config: { validateState: (st) => st, encode: (st) => st.codeMount },
            PlanetMods: { canMigrate: () => true, migrateState: () => ({ codeMount: 'new' }) }
        },
        confirm: () => false,
        recordOf: () => null,
        mainDollar: () => ({}),
        generate: (_, __, ___, options) => messages.push(options),
        toastMain: (message) => { throw Error(message); }
    };
    const bridge = fs.readFileSync(path.join(__dirname, '../site/app/engine-bridge.js'), 'utf8');
    const listener = bridge.split(/\r?\n/).find((line) => line.includes("addEventListener('planet-import-cancel'"));
    assert.ok(listener);
    vm.runInNewContext(listener + '\n' + section('async function importWorld(', 'function readDraftLinksMain('), env);
    await env.importWorld({});
    assert.deepEqual(messages, [['cancel', 'import']]);
    env.confirm = () => true;
    await env.importWorld({}, { name: 'old.planet.zip' });
    const { importedRecord, importHandle } = messages[1];
    assert.equal(importedRecord.name, 'A（迁移副本）');
    assert.equal(importedRecord.names.world, importedRecord.name);
    assert.equal(importHandle, null);
    assert.equal(original.names.world, 'A');
});
