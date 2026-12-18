'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { merge, build } = require('../scripts/mod-overlay.cjs');
function sample(t) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-overlay-test-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const root = path.join(tmp, 'proj');
    const put = (file, text) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
    };
    const base = 'const x=1;\nconst y=2;\nconst z=3;\n';
    const target = 'site/engine/core/demo.js';
    put(path.join(root, target), base);
    put(
        path.join(root, 'site/engine/core/worker.js'),
        'importScripts(...["demo.js"].map((src) => src + "?build=" + RESOURCE_BUILD));'
    );
    put(path.join(root, 'site/engine/index.html'), '<script src="core/mod-api.js?build=test"></script>');
    put(path.join(root, 'site/engine/app/config.js'), 'const APP_VERSION = "1.7.11";');
    function pack(id, modified, where = target) {
        const dir = path.join(tmp, id);
        put(path.join(dir, 'base.js'), base);
        put(path.join(dir, 'edited.js'), modified);
        put(
            path.join(dir, 'overlay.json'),
            JSON.stringify({
                format: 1,
                id,
                files: [
                    {
                        target: where,
                        base: 'base.js',
                        modified: 'edited.js',
                        baseSha256: createHash('sha256').update(base).digest('hex')
                    }
                ]
            })
        );
        return dir;
    }
    return { root, tmp, put, base, pack, target };
}
test('author overlay merges independent edits, preserves original files and hashes final module bytes', (t) => {
    const { root, tmp, base, pack, target } = sample(t);
    const dirs = [pack('left', base.replace('x=1', 'x=11')), pack('right', base.replace('z=3', 'z=33'))];
    const dest = path.join(tmp, 'out');
    const report = build(root, dest, dirs),
        again = build(root, path.join(tmp, 'again'), dirs);
    assert.deepEqual(report, again);
    const text = fs.readFileSync(
        path.join(dest, 'site/engine/core/extension-' + report.hashes[target] + '.js'),
        'utf8'
    );
    assert.equal(text, 'const x=11;\nconst y=2;\nconst z=33;\n');
    assert.equal(fs.readFileSync(path.join(root, target), 'utf8'), base);
    const entry = fs.readFileSync(path.join(dest, 'site/engine/core/worker-' + report.workerOverlay + '.js'));
    assert.equal(createHash('sha256').update(entry).digest('hex'), report.workerOverlay);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dest, 'mod.json'))).workerOverlay, report.workerOverlay);
    assert.throws(() => build(root, dest, dirs), /不存在/);
});
test('conflicts, invalid syntax, traversal and unknown targets never overwrite a workspace', (t) => {
    const { root, tmp, base, pack } = sample(t);
    const dest = path.join(tmp, 'out');
    const left = pack('left', base.replace('x=1', 'x=11')),
        right = pack('right', base.replace('x=1', 'x=8'));
    assert.throws(() => build(root, dest, [left, right]), /冲突/);
    assert.throws(() => build(root, dest, [pack('broken', 'const =;')]), SyntaxError);
    assert.throws(() => build(root, dest, [pack('escape', base, 'src/../../file.ts')], true), /非法路径/);
    assert.throws(() => build(root, dest, [pack('ui', base, 'site/app/site.js')]), /不受支持/);
    assert.equal(fs.existsSync(dest), false);
    assert.equal(merge(base, base, base, 'test'), base);
});
test('source patches rebase onto a newer TS file in a separate destination', (t) => {
    const { root, tmp, base, pack, put } = sample(t);
    const dest = path.join(tmp, 'out'),
        file = 'src/society/parts/demo.ts';
    put(path.join(root, file), base.replace('z=3', 'z=44'));
    build(root, dest, [pack('left', base.replace('x=1', 'x=22'), file)], true);
    assert.equal(fs.readFileSync(path.join(dest, file), 'utf8'), 'const x=22;\nconst y=2;\nconst z=44;\n');
});
