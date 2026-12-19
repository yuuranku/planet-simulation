'use strict';
const test = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs');
const { makeZip } = require('../scripts/mod-zip.cjs');
const { verify } = require('../scripts/mod-sdk.cjs');
const M = global.ModLayer,
    cat = require('../site/mod-catalog.json');
function pkg(id, files, extra = {}, payload = {}) {
    return makeZip({
        'mod.json': JSON.stringify({
            schema: 3,
            apiVersion: '2.0.0',
            name: id,
            id,
            version: '1.0.0',
            gameVersions: [cat.game],
            files,
            ...extra
        }),
        ...payload
    });
}
const add = (id, extra = {}) =>
    pkg(id, [{ op: 'add', target: 'mods/' + id + '.js', file: 'a.js' }], extra, { 'a.js': 'globalThis.loaded=true;' });
test('trusted modules cover shell, engine and worker trees with deterministic identities', async () => {
    const a = add('alpha'),
        b = add('beta', {
            requires: { alpha: '1.0.0' },
            entries: [{ context: 'world', path: 'mods/beta.js', phase: 'ready' }]
        });
    const x = await verify([b, a]),
        y = await verify([a, b]);
    assert.equal(x.key, y.key);
    for (const path of Object.values(M.targets))
        assert.match(new TextDecoder().decode(x.output.get(path)), /mod-runtime.js/);
    assert.match(new TextDecoder().decode(x.output.get(M.targets.world)), /mods\/beta.js/);
    assert.notEqual((await verify([a])).key, x.key);
    await assert.rejects(verify([b]), /需要/);
    await assert.rejects(verify([a, a]), /多个版本/);
    await assert.rejects(verify([add('alpha', { loadAfter: ['beta'] }), b]), /循环/);
    await assert.rejects(verify([a, add('beta', { conflicts: ['alpha'] })]), /互斥/);
});
test('two whole-file edits and a patch share a base without mutating the site', async () => {
    const target = 'entry-init.js',
        base = fs.readFileSync('site/' + target, 'utf8');
    const change = (id, text, patch = false) =>
        pkg(
            id,
            [{ op: patch ? 'patch' : 'replace', target, baseSha256: cat.files[target], file: 'b' }],
            {},
            { b: patch ? JSON.stringify(M.diff(base, text)) : text }
        );
    const a = change('a', '// first\n' + base),
        b = change('b', base + '\n// last');
    for (const c of [b, change('c', base + '\n// last', true)]) {
        const x = await verify([a, c]);
        assert.equal(new TextDecoder().decode(x.output.get(target)), '// first\n' + base + '\n// last');
    }
    await assert.rejects(verify([a, change('c', '// other\n' + base)]), /冲突/);
    assert.equal(fs.readFileSync('site/' + target, 'utf8'), base);
});
test('trusted packages reject path escape, unknown declarations, invalid code and stale baselines', async () => {
    for (const path of ['../a', 'a/..', '/a', 'a\\b', 'a?x', 'x%2fa', 'a#b', 'a/__proto__'])
        assert.throws(() => M.path(path));
    await assert.rejects(verify([add('beta', { unknown: 3 })]), /未知字段/);
    await assert.rejects(
        verify([pkg('c', [{ op: 'add', target: 'x.js', file: 'x' }], {}, { x: 'let = ;' })]),
        SyntaxError
    );
    await assert.rejects(
        verify([pkg('c', [{ op: 'remove', target: 'entry-init.js', baseSha256: 'a'.repeat(64) }])]),
        /基线/
    );
    await assert.rejects(verify([pkg('c', [{ op: 'alias', target: 'x', source: 'x' }])]), /循环/);
    assert.throws(() => M.merge('a', [['b', [{ at: 0, old: ['b'], put: ['c'] }]]], 'target'), /基线/);
});
test('line edits round trip with unicode, duplicate lines, BOM and mixed endings', () => {
    for (const base of ['', 'a\nb\nc\n', '\uFEFFx\r\n测试\nx\nx', 'a\n'.repeat(300)])
        for (const next of ['', '一\n', 'a\nc\nb\n', 'a\nx\nb\nc\n', '\uFEFFx\r\n新增\nx\nx'])
            assert.equal(M.merge(base, [['test', M.diff(base, next)]], 'file'), next);
});
