'use strict';
const test = require('node:test'),
    assert = require('node:assert/strict');
const { zipSync, strToU8 } = require('fflate');
for (const name of ['mod-manifest', 'mod-archive', 'mod-overlay']) require('../site/engine/core/' + name + '.js');
const M = globalThis.ModOverlay,
    game = '1.7.11',
    path = 'engine/core/society.js',
    base = 'a'.repeat(64);
const catalog = { version: 1, files: { [path]: { sha256: base, replaceable: true } }, entries: { world: {} } };
function build(id, options = {}, content = id, level = 0) {
    const manifest = {
        schema: 3,
        apiVersion: '3.0.0',
        id,
        name: id,
        version: '1.0.0',
        gameVersions: ['1.7.*'],
        replace: [{ target: path, baseSha256: base }],
        ...options
    };
    return new Blob([
        zipSync({ 'mod.json': strToU8(JSON.stringify(manifest)), ['override/' + path]: strToU8(content) }, { level })
    ]);
}
test('旧页面不能用旧版本号为新版发布目录规划代码组合', async () => {
    const pkg = await M.read(build('alpha', { gameVersions: [game] }));
    const files = { ...catalog.files, 'engine/app/config.js': { gameVersion: '1.7.12' } };
    await assert.rejects(M.plan([pkg], { ...catalog, files }, game), /刷新页面/);
    await assert.rejects(M.plan([pkg], { ...catalog, files }, '1.7.12'), /不支持游戏版本/);
});
test('explicit compatibility patch, stale base and changes to parent bytes', async () => {
    const a = await M.read(build('alpha')),
        b = await M.read(build('beta'));
    const patch = await M.read(
        build('patch', {
            requires: { alpha: '1.0.0', beta: '1.0.0' },
            replace: [
                { target: path, baseSha256: base, supersedes: { alpha: a.files[0].digest, beta: b.files[0].digest } }
            ]
        })
    );
    await assert.rejects(M.plan([a, b], catalog, game), /冲突/);
    await assert.rejects(M.plan([patch, a], { ...catalog, files: {} }, game), /缺少依赖 beta[\s\S]*不允许替换/);
    const result = await M.plan([patch, a, b], catalog, game);
    assert.equal(result.plan.targets[0].owner, 'patch');
    assert.equal(result.codeKey, (await M.plan([a, b, patch], catalog, game)).codeKey);
    await assert.rejects(M.plan([await M.read(build('alpha', {}, 'different')), b, patch], catalog, game), /过期/);
    await assert.rejects(M.plan([a], { ...catalog, files: {} }, game), /不允许/);
    await assert.rejects(
        M.plan([a], { ...catalog, files: { [path]: { sha256: 'b'.repeat(64), replaceable: true } } }, game),
        /不匹配/
    );
});
test('stable content independent of compression, identical targets coalesce', async () => {
    const a = await M.read(build('alpha')),
        other = await M.read(build('alpha', {}, 'alpha', 6)),
        b = await M.read(build('beta', {}, 'alpha'));
    assert.deepEqual(a, other);
    assert.equal((await M.plan([a, b], catalog, game)).plan.targets.length, 1);
    await assert.rejects(M.plan([a, other], catalog, game), /重复/);
    await assert.rejects(M.plan([a], catalog, '1.8.0'), /版本/);
    await assert.rejects(M.read(build('bad', { rules: {} })), /rules/);
    await assert.rejects(M.read(build('bad', { add: ['missing.js'] })), /missing/);
    await assert.rejects(M.read(build('bad', { extra: 1 })), /字段/);
});
test('loop detected, altered stored content rejected', async () => {
    const a = await M.read(build('a', { loadAfter: ['b'] })),
        b = await M.read(build('b', { requires: { a: '*' } }));
    await assert.rejects(M.plan([a, b], catalog, game), /循环/);
    a.files[0].digest = base;
    await assert.rejects(M.plan([a], catalog, game), /摘要/);
});

test('automatic plans preserve legacy identity and never override explicit compatibility contracts', async () => {
    const a = await M.read(build('a')),
        b = await M.read(build('b'));
    const c = { ...catalog, files: { [path]: { ...catalog.files[path], size: 12 } } };
    let calls = 0;
    const output = 'f'.repeat(64);
    async function merge(target, original, sources) {
        calls++;
        assert.equal(target, path);
        assert.equal(original, base);
        assert.deepEqual(
            sources.map((s) => s.base),
            [base, base]
        );
        return output;
    }
    const plan = (items) => M.plan(items, c, game, merge);
    const old = await plan([a]);
    assert.equal(old.plan.resolver, 1);
    assert.deepEqual(old, await M.plan([a], c, game));
    const patch = await M.read(
        build('patch', {
            requires: { a: '1.0.0', b: '1.0.0' },
            replace: [{ target: path, baseSha256: base, supersedes: { a: a.files[0].digest, b: b.files[0].digest } }]
        })
    );
    assert.equal((await plan([a, b, patch])).plan.targets[0].owner, 'patch');
    await assert.rejects(plan([a, await M.read(build('b', {}, 'a')), patch]), /过期/);
    await assert.rejects(M.plan([a, b], c, '2.0.0', merge), /版本/);
    await assert.rejects(
        M.plan([a, b], { ...c, files: { [path]: { ...c.files[path], size: 524289 } } }, game, merge),
        /容量/
    );
    assert.equal(calls, 0);
    const merged = await plan([a, b]);
    assert.equal(merged.plan.resolver, 2);
    assert.deepEqual(merged.plan.targets, [{ path, original: base, output, contributors: ['a', 'b'] }]);
    assert.equal(merged.codeKey, (await plan([a, b])).codeKey);
    assert.notEqual(merged.codeKey, (await M.plan([a, b], c, game, async () => base)).codeKey);
    const changed = { ...c, files: { [path]: { ...c.files[path], sha256: output } } };
    await assert.rejects(M.plan([a, b, patch], changed, game, merge), /不匹配/);
    assert.equal(calls, 2);
    const migrated = await M.plan([a, b], changed, game, async (_, current, sources) => {
        assert.equal(current, output);
        assert.deepEqual(
            sources.map((s) => s.base),
            [base, base]
        );
        return output;
    });
    assert.notEqual(merged.codeKey, migrated.codeKey);
});
test('entries do not execute during inspection', async () => {
    const filename = 'abc.js';
    const pkg = await M.read(
        new Blob([
            zipSync({
                'mod.json': strToU8(
                    JSON.stringify({
                        schema: 3,
                        apiVersion: '3.0.0',
                        gameVersions: ['1.7.*'],
                        version: '1.0.0',
                        name: 'abc',
                        id: 'abc',
                        add: [filename],
                        entries: [{ context: 'world', path: filename }]
                    })
                ),
                'add/abc.js': strToU8('throw Error("never")')
            })
        ])
    );
    const entry = path => M.validate({...pkg.manifest,add:[path],entries:[{context:'world',path}]});
    for (const path of ['.js','dir/.js']) assert.throws(()=>entry(path));
    assert.doesNotThrow(()=>entry('a\u2028b.js'));
    const { plan } = await M.plan([pkg], catalog, game);
    assert.equal(plan.entries[0].path, 'mods/abc/abc.js');
    assert.equal(plan.targets[0].path, plan.entries[0].path);
});

test('重叠覆盖的入口必须在实际脚本前，不破坏严格模式', () => {
    const h = '<!doctype html><html lang="zh-CN"><head>',
        m = '<!--planet-mod-entry-->',
        w = '/*planet-mod-entry*/';
    assert.equal(M.entrySlot('index.html', h + m), m);
    for (const t of [h + '<!-- ' + m + ' -->', h + '<script>' + m + '</script>', h + m + m])
        assert.throws(() => M.entrySlot('index.html', t));
    assert.equal(M.entrySlot('worker.js', '"use strict";' + w), w);
    assert.throws(() => M.entrySlot('worker.js', w + '"use strict";'));
    assert.throws(() => M.entrySlot('worker.js', w + '// comment\n /**/ "use strict";'));
});
