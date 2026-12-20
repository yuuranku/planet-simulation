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
