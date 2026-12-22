'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { buildCatalog } = require('../scripts/mod-catalog.cjs');

const head = '\uFEFF<!doctype html>\r\n<html lang="zh-CN"><head><meta charset="utf-8"><title>星球🌏</title>\r\n';
const init = '<script src="entry-init.js"></script>';
const strict = '"use strict";';
const templates = {
    shell: ['index.html', head, init],
    engine: ['engine/index.html', head, init],
    globe: ['engine/globe/globe.html', head, '<script src="../../app/globe-shell.js?v=123r2"></script>'],
    world: ['engine/core/worker.js', "/* 推演 */\r\n(function () {\r\n'use strict';", '\r\nrun();})();'],
    city: ['engine/citygen/assets/city-worker.js', strict, '\nrun();'],
    export: ['engine/app/export-worker.js', strict, '\nrun();'],
    town: ['engine/town/town-worker.js', '', 'importScripts("institution-placement.js?build=abc");']
};

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-catalog-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    function write(file, content) {
        const dest = path.join(root, file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, content);
    }
    for (const [file, before, after] of Object.values(templates)) write(file, before + after);
    return { root, write, build: () => buildCatalog(root) };
}

test('配置脚本的版本号来自游戏版本源，纳入现有构建摘要', (t) => {
    const { write, build } = fixture(t);
    write('engine/app/config.js', '// fixture');
    const { readVersion } = require('../scripts/payload-info.cjs');
    assert.equal(build().files['engine/app/config.js'].gameVersion, readVersion(path.resolve(__dirname, '..')));
});
test('七个共同源入口的 UTF-8 插入点、原始字节和严格模式', (t) => {
    const { root, build } = fixture(t);
    const { entries, files, version } = build();
    assert.equal(version, 1);
    assert.equal(Object.keys(entries).length, 7);
    for (const [context, [file, before, after]] of Object.entries(templates)) {
        const kind = file.endsWith('.html') ? 'html' : 'worker';
        const bytes = fs.readFileSync(path.join(root, file));
        assert.deepEqual(entries[context], { path: file, kind, offset: Buffer.byteLength(before) });
        assert.equal(bytes.subarray(entries[context].offset).toString(), after);
        assert.deepEqual(files[file], {
            size: Buffer.byteLength(before + after),
            mime: kind === 'html' ? 'text/html' : 'text/javascript',
            sha256: createHash('sha256')
                .update(before + after)
                .digest('hex'),
            replaceable: true
        });
    }
    assert.equal(fs.existsSync(path.join(root, 'mod-catalog.json')), false);
});

test('索引自身和挂载目录不参与摘要，受保护文件仍决定 build', (t) => {
    const { write, build } = fixture(t);
    const protectedFiles = [
        'app/site.js',
        'app/engine-bridge.js',
        'recovery.html',
        'native-download.js',
        'engine/core/mod-overlay.js',
        'engine/app/mod-manager.js',
        'app/mod-runtime.js',
        'userdata/save.json'
    ];
    for (const file of protectedFiles) write(file, 'base');
    write('engine/地形.wasm', Buffer.from([0, 255, 128]));
    write('engine/\uE000.png', '');
    write('engine/🌏.png', '');
    const first = build();
    for (const file of protectedFiles) assert.equal(first.files[file].replaceable, false, file);
    assert.equal(first.files['engine/地形.wasm'].size, 3);
    assert.equal(first.files['engine/地形.wasm'].mime, 'application/wasm');
    assert.equal(first.files['engine/地形.wasm'].replaceable, true);
    assert.match(first.build, /^[a-f0-9]{64}$/);
    const paths = Object.keys(first.files);
    assert.deepEqual(
        paths,
        [...paths].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    );
    for (const file of ['mod-catalog.json', '__mods/sw.js', 'mods/demo/mod.json']) write(file, 'ignore');
    assert.deepEqual(build(), first);
    write('app/site.js', 'edit');
    assert.notEqual(build().build, first.build);
    write('app/site.js', 'base');
    write('engine/地形.wasm', Buffer.from([0, 255, 129]));
    assert.notEqual(build().build, first.build);
});

test('拒绝重复、注释包裹、原生加工、无效 UTF-8 和失去严格模式的入口', (t) => {
    const { root, write, build } = fixture(t);
    for (const bad of [
        head + init + init,
        head + '<!--' + init + '-->',
        head + '<script src="/native-download.js"></script>' + init,
        Buffer.concat([Buffer.from(head + init), Buffer.from([255])])
    ]) {
        write('index.html', bad);
        assert.throws(build, /index\.html/);
    }
    write('index.html', head + init);
    write(templates.world[0], 'run();');
    assert.throws(build, /engine\/core\/worker\.js/);
    fs.unlinkSync(path.join(root, templates.world[0]));
    assert.throws(build, { code: 'MOD_ENTRY_MISSING', message: /world.*engine\/core\/worker\.js/ });
});

test('拒绝编码路径与链接，禁止跨根目录读取', (t) => {
    const { root, write, build } = fixture(t);
    write('bad%2fpath.js', 'x');
    assert.throws(build, /bad%2fpath/);
    fs.unlinkSync(path.join(root, 'bad%2fpath.js'));
    fs.symlinkSync(root, path.join(root, 'cycle'), 'junction');
    assert.throws(build, /cycle/);
});

test('页面导航、授权父链和构建入口一致，城市降级页单列', () => {
    const site = path.join(__dirname, '../site');
    const nav = fs.readFileSync(path.join(site, 'app/mod-navigation.js'), 'utf8');
    const sw = fs.readFileSync(path.join(site, '__mods/sw.js'), 'utf8');
    const actual = Object.fromEntries([...nav.split('const paths = {')[1].split('};')[0].matchAll(/(\w+): '([^']+)'/g)].map(([, key, value]) => [key, value]));
    const expected = Object.fromEntries(Object.entries(templates).filter(([, [file]]) => file.endsWith('.html')).map(([key, [file]]) => [key, file]));
    expected.citygen = 'engine/citygen/index.html';
    assert.deepEqual(actual, expected);
    assert.ok(fs.existsSync(path.join(site, expected.citygen)));
    const parents = [...sw.split('const parents = new Map([')[1].split(']);')[0].matchAll(/\['(\w+)', (null|'\w+')\]/g)];
    assert.deepEqual(Object.fromEntries(parents.map(([, k, v]) => [k, v.replaceAll("'", '')])),
        { shell: 'null', engine: 'shell', globe: 'engine', citygen: 'engine' });
    assert.ok(sw.includes("'" + expected.citygen + "'"));
});
