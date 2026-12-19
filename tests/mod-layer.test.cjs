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

test('author CLI init, pack, validate, TS build differences and patch rebase use the same resolution rules', async (t) => {
    const os = require('node:os'),
        path = require('node:path'),
        cp = require('node:child_process');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-sdk-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const run = (...args) => cp.execFileSync(process.execPath, ['scripts/mod-sdk.cjs', ...args], { encoding: 'utf8' });
    const src = path.join(tmp, 'pkg'),
        zip = path.join(tmp, 'example.zip');
    run('init', src, 'sdk.test');
    run('pack', src, zip);
    assert.match(run('validate', zip), /mods\/sdk.test\/main.js/);
    const target = 'entry-init.js',
        base = fs.readFileSync('site/' + target, 'utf8');
    const old = path.join(tmp, 'old'),
        after = path.join(tmp, 'after');
    for (const [folder, text] of [
        [old, base],
        [after, base + '\n// edited']
    ]) {
        fs.mkdirSync(folder);
        fs.writeFileSync(path.join(folder, target), text);
        fs.writeFileSync(
            path.join(folder, 'mod-catalog.json'),
            JSON.stringify({ game: cat.game, files: { [target]: await M.hash(text) } })
        );
    }
    const diff = path.join(tmp, 'changes.zip');
    run('from-build', old, after, 'sdk.patch', diff);
    assert.match(run('validate', diff), /entry-init/);
    const ancestor = '// old base\n' + base;
    fs.writeFileSync(path.join(old, target), ancestor);
    const stale = pkg(
        'sdk.old',
        [{ op: 'replace', target, file: 'x', baseSha256: await M.hash(ancestor) }],
        {},
        { x: ancestor + '\n// author' }
    );
    const outdated = path.join(tmp, 'old.zip'),
        rebuilt = path.join(tmp, 'rebuilt.zip');
    fs.writeFileSync(outdated, stale);
    run('rebase', outdated, old, rebuilt);
    assert.equal(
        new TextDecoder().decode((await verify([fs.readFileSync(rebuilt)])).output.get(target)),
        base + '\n// author'
    );
});
test('two contexts of one world can register stages and tear down without sharing mutable globals', () => {
    const vm = require('node:vm');
    const create = () => {
        const context = {
            location: { href: 'https://host/site/__mods/' + 'a'.repeat(64) + '/engine/core/worker.js' },
            URL
        };
        vm.runInNewContext(fs.readFileSync('site/app/mod-runtime.js', 'utf8'), context);
        return context.PlanetMods;
    };
    const a = create(),
        b = create();
    assert.throws(() =>
        a.registerSystem('broken', {
            failed: () => {
                throw Error('leaked');
            },
            invalid: null
        })
    );
    a.run('failed', {});
    const clear = a.registerContent('key', 1);
    clear();
    a.registerContent('key', 2);
    clear();
    assert.equal(a.entries('content')[0][1], 2);
    const cfg = { value: 1 };
    const dispose = a.registerSystem('one', {
        'history.stage': (c) => {
            c.value *= 4;
        }
    });
    b.run('history.stage', cfg);
    assert.equal(cfg.value, 1);
    a.run('history.stage', cfg);
    assert.equal(cfg.value, 4);
    dispose();
    a.run('history.stage', cfg);
    assert.equal(cfg.value, 4);
    assert.equal(a.resolveAsset('mods/test.js'), 'https://host/site/__mods/' + 'a'.repeat(64) + '/mods/test.js');
});

test('SDK accepts page modules, rejects invalid module syntax and classic boot imports', async () => {
    const modulePackage = (path, source, entries = []) =>
        pkg('esm', [{ op: 'add', target: path, file: 'js' }], { entries }, { js: source });
    await verify([modulePackage('mods/page.js', 'export const value=import.meta.url;')]);
    await assert.rejects(verify([modulePackage('mods/broken.mjs', 'export const = 1')]), /broken.mjs/);
    await assert.rejects(
        verify([
            modulePackage('mods/boot.js', 'export const value=1', [
                { context: 'shell', phase: 'boot', path: 'mods/boot.js' }
            ])
        ]),
        SyntaxError
    );
});

test('author schema and handbook example match the runtime targets and API', () => {
    const schema = require('../docs/代码模组清单.schema.json');
    const targets = schema.properties.entries.items.oneOf[0].properties.context.enum;
    assert.deepEqual([...targets].sort(), Object.keys(M.targets).sort());
    const text = fs.readFileSync('docs/代码模组制作与加载.md', 'utf8');
    const example = JSON.parse(text.split('~~~json')[1].split('~~~')[0]);
    assert.equal(example.apiVersion, schema.properties.apiVersion.const);
    assert.equal(example.schema, schema.properties.schema.const);
    M.validate(example);
});

test('migration only accepts declared source, isolates changes and invalidates computed results', async () => {
    const key = 'a'.repeat(64),
        old = 'b'.repeat(64);
    const ctx = { location: { href: 'https://host/__mods/' + key + '/engine/index.html' }, structuredClone };
    require('node:vm').runInNewContext(fs.readFileSync('site/app/mod-runtime.js', 'utf8'), ctx);
    const api = ctx.PlanetMods;
    const original = { codeMount: old, systemState: { n: 2 }, systemResult: { n: 4 } };
    await assert.rejects(api.migrateState(original), /迁移规则/);
    const off = api.registerMigration(old, async ({ state, previousResult }) => {
        state.systemState.n += previousResult.n;
    });
    const migrated = await api.migrateState(original);
    assert.deepEqual(migrated, { codeMount: key, systemState: { n: 6 } });
    assert.throws(() => api.registerMigration(old, () => {}), /重复/);
    off();
    api.registerMigration(old, ({ state }) => {
        state.systemState.n = 7;
        throw Error('failed');
    });
    await assert.rejects(api.migrateState(original), /failed/);
    assert.deepEqual(original, { codeMount: old, systemState: { n: 2 }, systemResult: { n: 4 } });
});
