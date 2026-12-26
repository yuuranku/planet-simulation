const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
require('../site/engine/core/mod-compat-worker.js');
const { run } = globalThis.ModCompat;
const bytes = (s) => new TextEncoder().encode(s);
const hash = (s) => createHash('sha256').update(s).digest('hex');
const decode = (b) => new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(b);
function source(owner, original, modified, undo) {
    return { owner, base: hash(original), output: hash(modified), modified: bytes(modified), undo };
}
async function historical(owner, base, mod) {
    const undo = await run({
        kind: 'capture',
        input: hash(mod),
        base: hash(base),
        current: bytes(base),
        modified: bytes(mod)
    });
    return source(owner, base, mod, undo);
}
async function merge(n, ...sources) {
    return decode(await run({ kind: 'merge', original: hash(n), current: bytes(n), sources }));
}

const base = Array.from({ length: 22 }, (_, i) => 'work(' + i + ');\n').join('');
function replace(s, i, v) {
    const updated = s.replace('work(' + i + ');', 'work(' + v + ');');
    assert.notEqual(updated, s, 'expected to replace work(' + i + ')');
    return updated;
}

test('one diff reverses inserts, deletions, BOM, mixed endings, unicode and missing final newline', async () => {
    for (const [old, mod] of [
        ['', 'a();'],
        ['abc();', ''],
        ['\uFEFFx();\r\ny();\rz();\n😀', '\uFEFFy();\rnewCall();\nz();\n😀\n'],
        [base, replace(base, 7, 400)]
    ]) {
        const p = await historical('a', old, mod);
        assert.equal(decode(await run({ kind: 'restore', record: p.undo, modified: p.modified })), old);
    }
});
test('malformed, forged, oversized and missing recovery inputs never authorize a stale override', async () => {
    const p = await historical('a', base, replace(base, 8, 80));
    const n = 'extra();\n' + base;
    const fake = (edits) => merge(n, { ...p, undo: { ...p.undo, edits } });
    await assert.rejects(fake([[8, 1, 'bad']]), /摘要/);
    for (const bad of [
        [[0, 0, '']],
        [[23, 1, '']],
        [
            [1, 1, ''],
            [1, 2, '']
        ],
        [
            [3, 1, ''],
            [0, 2, '']
        ],
        [[0, 0, 'x'.repeat(524289)]]
    ])
        await assert.rejects(fake(bad), /越界|重叠/);
    await assert.rejects(merge(n, { ...p, undo: undefined }), /缺少/);
    await assert.rejects(merge(n, { ...p, modified: bytes('other') }), /摘要/);
    await assert.rejects(merge(n, { ...p, modified: new Uint8Array(524289) }), /512/);
    const bad = new Uint8Array([0xc0, 0x80]);
    await assert.rejects(merge(base, { ...p, modified: bad, output: hash(bad) }), /utf-8/i);
});

test('three mods share a function, all six permutations preserve the same output once', async () => {
    const b = 'function run(){\n' + base + '}\n';
    const mods = [2, 9, 17].map((i) => source('m' + i, b, replace(b, i, i + 100)));
    const expected = [2, 9, 17].reduce((s, i) => replace(s, i, i + 100), b);
    for (const i of [0, 1, 2])
        for (const j of [0, 1, 2])
            if (i !== j) assert.equal(await merge(b, mods[i], mods[j], mods[3 - i - j]), expected);
    assert.equal(await merge(b, ...mods, { ...mods[1], owner: 'copy' }), expected);
});
test('old and current packages use one coordinate system, keep upstream fixes, never reuse a prior merge', async () => {
    const b = 'removed();\n' + base;
    const v2 = 'v2();\n' + base;
    const v3 = 'v3();\n' + base + 'roadFix();\n';
    const a = await historical('a', b, replace(b, 6, 60)),
        c = await historical('c', v2, replace(v2, 14, 140));
    assert.equal(await merge(v2, a), replace(v2, 6, 60));
    const d = source('d', v3, replace(v3, 18, 180));
    const expected = replace(replace(replace(v3, 6, 60), 14, 140), 18, 180);
    assert.equal(await merge(v3, c, d, a), expected);
    assert.equal(await merge(v3, a, c, d), expected);
    assert.equal(await merge(base, a), replace(base, 6, 60));
});
test('mixed versions preserve current overrides and untouched parts of an upstream edit', async () => {
    const current = replace(replace(base, 0, 100), 1, 101);
    const old = await historical('old', base, replace(base, 9, 900));
    const second = await historical('second', base, replace(base, 16, 800));
    const single = replace(base, 0, 100);
    const patched = replace(single, 100, 200);
    assert.equal(await merge(single, old, source('fresh', single, patched)), replace(patched, 9, 900));
    for (const text of [replace(current, 100, 200), current.replace('work(100);\n', ''), 'init();\n' + current]) {
        const fresh = source('fresh', current, text);
        const expected = replace(text, 9, 900);
        assert.equal(await merge(current, old, fresh), expected);
        assert.equal(await merge(current, fresh, old), expected);
        assert.equal(await merge(current, second, fresh, old), replace(expected, 16, 800));
    }
    const stale = await historical('stale', base, replace(base, 0, 200));
    await assert.rejects(merge(current, stale, source('fresh', current, replace(current, 100, 200))), /本体/);
});
test('a verified v2 edit remains valid alongside v1 edits after an unrelated v3 update', async () => {
    const v2 = replace(base, 0, 100),
        v3 = replace(v2, 21, 221);
    const a = await historical('a', base, replace(base, 9, 900));
    const b = await historical('b', v2, replace(v2, 100, 200));
    const c = source('c', v3, replace(v3, 14, 1400));
    const expected = replace(replace(v3, 100, 200), 9, 900);
    assert.equal(await merge(v3, a, b), expected);
    for (const order of [
        [a, b, c],
        [a, c, b],
        [b, a, c],
        [b, c, a],
        [c, a, b],
        [c, b, a]
    ])
        assert.equal(await merge(v3, ...order), replace(expected, 14, 1400));
    await assert.rejects(merge(replace(v3, 100, 300), a, b), /本体/);
    await assert.rejects(merge(v3, a, b, source('x', v3, replace(v3, 100, 300))), /冲突/);
});
test('a current author can tune a value inside newly added upstream code', async () => {
    const old = await historical('old', base, replace(base, 9, 900));
    for (const head of [
        'function price(){\nreturn 1;\n}\n',
        'const obj={\nx:1,\ny:2\n};\n',
        'if(test){\nwork(1);\n}\n'
    ]) {
        const current = head + base,
            updated = current.replace('1', '3');
        const fresh = source('fresh', current, updated);
        assert.equal(await merge(current, old, fresh), replace(updated, 9, 900));
        assert.equal(await merge(current, fresh, old), replace(updated, 9, 900));
    }
});
test('upstream wrappers still protect guards, exits and untouched statements', async () => {
    const old = await historical('old', base, replace(base, 9, 900));
    const current = 'function price(){\nwork(45);\nsave();\n}\n' + base;
    const early = current.replace('work(45);', 'return;');
    const wrapped = current.replace('work(45);', 'if(ok){').replace('save();', 'save();\n}');
    await assert.rejects(merge(current, old, source('fresh', current, early)), /提前退出/);
    await assert.rejects(merge(current, old, source('fresh', current, wrapped)), /条件分支/);
    const guarded = 'if(ok){\n' + base + '}\n';
    const edit = await historical('edit', guarded, replace(guarded, 9, 900));
    await assert.rejects(merge(guarded.replace('if(ok)', 'if(no)'), edit), /条件分支/);
});
test('a current override cannot remove protection from the rest of an upstream block', async () => {
    const original = 'function f(){\n' + base + '}\n';
    const current = replace(original, 19, 119).replace('work(20);', 'save();');
    const fresh = source('fresh', current, replace(current, 119, 219));
    const early = await historical('old', original, original.replace('work(2);', 'return;'));
    await assert.rejects(merge(current, early, fresh), /提前退出/);
    const old = await historical('old', original, replace(original, 2, 102));
    const unsafe = source('fresh', current, current.replace('work(119);', 'return;'));
    await assert.rejects(merge(current, old, unsafe), /新版原文.*提前退出/);
    const inserted = source('fresh', current, current.replace('save();', 'prepare();\nsave();'));
    assert.equal(await merge(current, old, inserted), replace(decode(inserted.modified), 2, 102));
});
test('deduplication keeps every possible conflict range in all six orders', () => {
    // Inject normalized writes directly to isolate ambiguous ranges from the diff engine's choice of alignment.
    const dir = require('node:path').join(__dirname, '../src');
    const contents = require('node:fs').readFileSync(dir + '/mod-compat.ts', 'utf8') + '\nexport { combine, split };';
    const { outputFiles } = require('esbuild').buildSync({
        stdin: { contents, resolveDir: dir, loader: 'ts' },
        bundle: true,
        write: false,
        format: 'iife',
        globalName: 'compat'
    });
    const { combine, split } = require('node:vm').runInNewContext(outputFiles[0].text + ';compat', {
        TextEncoder,
        TextDecoder
    });
    const write = (owner, start, end, right) => ({
        owner,
        start,
        end,
        possible: { start, end: right },
        text: '',
        satisfied: false
    });
    const a = write('a', 1, 2, 5),
        b = write('b', 1, 2, 7),
        c = write('c', 6, 7, 7);
    const file = split(base);
    for (const order of [
        [a, b, c],
        [a, c, b],
        [b, a, c],
        [b, c, a],
        [c, a, b],
        [c, b, a]
    ])
        assert.throws(() => combine(file, order), /冲突/);
    assert.equal(
        combine(file, [a, b, write('d', 8, 9, 9)]).text,
        base.replace('work(1);\n', '').replace('work(8);\n', '')
    );
});
test('same historical base, upstream fulfillment and protected deletion gaps', async () => {
    const n = replace(base, 9, 90);
    const a = await historical('a', base, n);
    const b = await historical('b', base, replace(base, 17, 170));
    assert.equal(await merge(n, a, b), replace(n, 17, 170));
    await assert.rejects(merge(n, a, { ...b, undo: { ...b.undo, edits: [] } }), /摘要/);
    await assert.rejects(merge(n, a, source('c', n, replace(n, 90, 900))), /冲突/);
    const deleted = base.replace('work(7);\n', '');
    const p = await historical('p', base, deleted);
    await assert.rejects(merge(deleted, p, source('q', deleted, base)), /冲突/);
});
test('same-line, same-gap, delete vs edit, ambiguous copies and upstream collisions stop', async () => {
    const a = source('a', base, replace(base, 9, 900));
    await assert.rejects(merge(base, a, source('b', base, replace(base, 9, 909))), /冲突/);
    await assert.rejects(merge(base, a, source('b', base, base.replace('work(9);\n', ''))), /冲突/);
    await assert.rejects(merge(base, source('c', base, 'a();\n' + base), source('d', base, 'b();\n' + base)), /冲突/);
    const repeat = 'tick();\ntick();\n';
    for (const change of ['a();\ntick();\n', 'tick();\na();\n'])
        await assert.rejects(
            merge(repeat, source('a', repeat, 'tick();\n'), source('b', repeat, change)),
            /冲突|不唯一/
        );
    const old = await historical('a', base, replace(base, 9, 90));
    await assert.rejects(merge(replace(base, 9, 900), old), /本体/);
    await assert.rejects(merge(base + base, old), /唯一/);
    await assert.rejects(merge(replace(base, 7, 70), old), /唯一/);
});
test('same insertion deduplicates but wrapping, exit, invalid syntax and lost binding fail closed', async () => {
    const b = 'function run(){\nfunction unit(){}\n' + base + '}\n';
    const insert = (s, line, text) => s.replace('work(' + line + ');', text + '\nwork(' + line + ');');
    const unit = insert(b, 14, 'unit();');
    const a = source('a', b, unit);
    assert.equal(await merge(b, a, { ...a, owner: 'copy' }), unit);
    for (const [mod, reason] of [
        [insert(insert(b, 5, 'if(active){'), 18, '}'), /分支|边界/],
        [insert(b, 5, 'if(active)return;'), /退出/],
        [insert(b, 5, 'if('), /语法/],
        [insert(insert(b, 5, '/*'), 18, '*/'), /注释|词法/]
    ]) {
        await assert.rejects(merge(b, a, source('b', b, mod)), reason);
    }
    await assert.rejects(merge(b.replace('unit', 'clampUnit'), await historical('old', b, unit)), /变量|绑定|声明/);
});
// Exercise both load orders and either edit arriving from a game update.
async function conflict(original, left, right, reason) {
    for (const [first, second] of [
        [left, right],
        [right, left]
    ]) {
        const mod = await historical('mod', original, second);
        await assert.rejects(merge(original, source('first', original, first), mod), reason);
        await assert.rejects(merge(first, mod), reason);
    }
}
test('a spread helper cannot silently overwrite another edit, even when the call stays unchanged', async () => {
    const original =
        'function details(){\nreturn {weather:1};\n}\n' +
        base +
        'send({\nid:5,\na:1,\nb:2,\nc:3,\nd:4,\n...details()\n});\n';
    const a = original.replace('id:5,', 'id:5,\nranks:10,');
    const b = original.replace('weather:1', 'weather:1, ranks:20');
    await conflict(original, a, b, /字段/);
    const prior = original.replace('id:5,', 'id:5,\nranks:0,');
    await conflict(prior, a, prior.replace('weather:1', 'weather:1, ranks:20').replace('d:4', 'd:6'), /字段/);
    const safe = b.replace('ranks:20', 'cloud:20');
    assert.equal(
        await merge(original, source('a', original, a), source('b', original, safe)),
        a.replace('weather:1', 'weather:1, cloud:20')
    );
});
test('changing a spread helper still triggers checks when its return keys become unknown', async () => {
    const fn = 'function details(){\nreturn {weather:1};\n}';
    const replacement = '{weather:1,ranks:20}';
    const cases = [
        [fn, fn.replace('return', 'if(flag) return ' + replacement + ';\nreturn')],
        [
            'function details(){\nconst out={};\nreturn out;\n}',
            'function details(){\nconst out={};\nout.ranks=20;\nreturn out;\n}'
        ],
        [fn, fn + '\ndetails=()=>(' + replacement + ');'],
        ['let details;\ndetails=()=>{\nreturn {};\n};', 'let details;\ndetails=()=>{\nreturn ' + replacement + ';\n};'],
        [fn, fn + '\nfunction details(){return ' + replacement + ';}']
    ];
    for (const helper of ['const details=()=>({weather:1});', 'const details=function(){return {weather:1};};'])
        cases.push([helper, helper.replace('{weather:1}', replacement)]);
    const changed = fn.replace('{weather:1}', replacement);
    for (const call of ['flag && details()', 'details() || {}', 'details() ?? {}', 'details?.()'])
        cases.push([fn, changed, call]);
    for (const [before, after, call = 'details()'] of cases) {
        const original = before + '\n' + base + 'send({\nid:5,\n...(' + call + ')\n});\n';
        await conflict(
            original,
            original.replace('id:5,', 'id:5,\nranks:10,'),
            original.replace(before, after),
            /字段|重复声明/
        );
    }
    const original =
        'function run(external){\nfunction tick(){return 1;}\n' + base + 'send({\nid:5,\n...external()\n});\n}\n';
    const a = original.replace('id:5,', 'id:5,\nranks:10,');
    const b = original.replace('return 1', 'return 2');
    assert.equal(
        await merge(original, source('a', original, a), source('b', original, b)),
        a.replace('return 1', 'return 2')
    );
});
test('upstream value edits do not authorize renaming a key beside an unknown spread', async () => {
    const original = 'send({\na:1,\nb:2,\nc:3,\nd:4,\n...external(),\ne:5\n});\n';
    const current = original.replace('a:1', 'a:10');
    await conflict(original, current, original.replace('e:5', 'ranks:5'), /字段/);
    const old = await historical('old', original, original.replace('e:5', 'e:50'));
    assert.equal(await merge(current, old), current.replace('e:5', 'e:50'));
});
test('both orders reject competing functions, writes to new constants and reads before initialization', async () => {
    const b = 'function run(){\nlet cap=0;\n' + base + 'tick();\nreturn cap;\n}\n';
    const v = 'function run(){\nsetup();\n' + base + 'var cap=0;\n}\n';
    await conflict(b, b.replace('let', 'const'), b.replace('tick();', 'cap++;'), /cap.*常量/);
    await conflict(v, v.replace('var', 'let'), v.replace('setup()', 'use(cap)'), /cap.*初始化/);
    await conflict(
        base,
        'function calculate(){return 1;}\n' + base,
        base + 'function calculate(){return 2;}\n',
        /calculate/
    );
    const read = b.replace('tick()', 'use(cap)');
    assert.equal(
        await merge(b, source('a', b, b.replace('let', 'const')), source('b', b, read)),
        read.replace('let', 'const')
    );
});
test('suffix removal and a shadowed function body cannot silently lose an edit', async () => {
    const names = 'function calcA(){return 1;}\n' + base + 'function calcB(){return 2;}\n';
    const renamed = names.replace('calcA', 'calc');
    await conflict(names, renamed, names.replace('calcB', 'calc'), /calc/);
    const body = 'function calc(){\nreturn 1;\n}\n' + base;
    await conflict(body, body.replace('1;', '3;'), body + 'function calc(){return 4;}\n', /calc/);
    const distinct = await historical('other', names, names.replace('calcB', 'score'));
    assert.equal(await merge(renamed, distinct), renamed.replace('calcB', 'score'));
});
test('moving only the closing brace can make a guarded return unconditional', async () => {
    const original = 'function run(flag){\nif(flag){\nprep();\nmid();\nreturn;\n}\n' + base + 'step();\n}\n';
    const moved = original.replace('prep();', 'prep();\n}').replace('return;\n}', 'return;');
    const later = original.replace('step()', 'after()');
    await conflict(original, moved, later, /提前退出/);
    const ordinary = await historical('other', original, original.replace('prep()', 'prepare()'));
    assert.equal(await merge(later, ordinary), later.replace('prep()', 'prepare()'));
});
test('a closure can read a newly lexical variable before its declaration despite a later function body', async () => {
    const original = 'function run(){\nprep();\n' + base + 'var cap=1;\nfunction read(){\na();\nb();\nstep();\n}\n}\n';
    const lexical = original.replace('var', 'let');
    const early = original.replace('prep()', 'read()');
    await conflict(original, lexical, early.replace('step()', 'save(cap)'), /cap/);
    const unrelated = await historical('other', original, early.replace('step()', 'save(0)'));
    assert.equal(await merge(lexical, unrelated), lexical.replace('prep()', 'read()').replace('step()', 'save(0)'));
});
test('direct calls before lexical initialization are unsafe even for earlier function bodies', async () => {
    for (const fn of [
        'function read(){return 0;}',
        'const read = () => 0;',
        'const read = function(){return 0;};',
        'const read = function inner(){return 0;};'
    ]) {
        const original = 'function run(){\n' + fn + '\n' + base + 'const cap=1;\ntick();\n}\n';
        const read = original.replace(' 0;', ' cap;');
        await conflict(original, original.replace('work(10)', 'read()'), read, /cap/);
        const prior = read.replace('const cap', 'var cap');
        await conflict(prior, prior.replace('work(10)', 'read()'), read, /cap/);
        const late = original.replace('tick()', 'read()');
        assert.equal(
            await merge(original, source('a', original, late), source('b', original, read)),
            read.replace('tick()', 'read()')
        );
    }
});
test('immediately invoked expressions retain initialization checks', async () => {
    const original = 'function run(){\n(()=>{save(0);})();\n' + base + 'var cap=1;\n}\n';
    await conflict(original, original.replace('var cap', 'let cap'), original.replace('save(0)', 'save(cap)'), /cap/);
});
test('fixed line and edit budgets apply only to automatic processing', async () => {
    const capture = (s) => historical('a', '', s);
    await assert.rejects(capture('x'.repeat(16385)), /行宽/);
    await assert.rejects(capture('\n'.repeat(16385)), /行数/);
    await assert.rejects(capture('a();\n'.repeat(1025)), /1024/);
});
