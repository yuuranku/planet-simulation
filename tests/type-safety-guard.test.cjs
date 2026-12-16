'use strict';
// 类型安全棘轮（scripts/check-type-safety.cjs）：基线只许下降、新文件零容忍、抑制注释单独计数。
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { scanText, compareBaseline, compareTouched } = require('../scripts/check-type-safety.cjs');

function fixture(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'type-guard-'));
    for (const [rel, text] of Object.entries(files)) {
        const full = path.join(root, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, text);
    }
    const { scanTree } = require('../scripts/check-type-safety.cjs');
    return scanTree(root, path.join(root, 'src'));
}

test('scanText: 显式 any 各形态计数，整行注释不计', () => {
    const text = [
        'function f(a: any, b: string): any { return a; }',
        '// 注释里写 x: any 不计数',
        'const y = z as any;',
        'const w: Array<any> = [];',
        'const arr: any[] = [];',
        'const u = (g as unknown as Scope).x;',
        'const casted = value as unknown as Target;'
    ].join('\n');
    const counts = scanText(text);
    assert.equal(counts.colonAny, 3); // a、返回值、arr 各 1（w 行冒号后是 Array<any>，计入 genericAny）
    assert.equal(counts.asAny, 1);
    assert.equal(counts.genericAny, 1);
    assert.equal(counts.arrayAny, 1);
    assert.equal(counts.doubleAssert, 2);
});

test('scanText: 抑制注释单独计数（含 parts 顶层 return 场景）', () => {
    const counts = scanText('// @ts-ignore 段内 return\nconst x: number = 1;\n// @ts-nocheck\n');
    assert.equal(counts.suppressIgnore, 1);
    assert.equal(counts.suppressNoCheck, 1);
    assert.equal(counts.colonAny, undefined);
});

test('scanText: 块注释不误报、行首内联注释不逃逸、三元泛型中间位 any 可检出', () => {
    assert.deepEqual(scanText('/*\n example: any\n cast as any\n*/\nconst ok: number = 1;\n'), {});
    const inline = scanText('/* cast */ const x: any = y as any;\n');
    assert.equal(inline.colonAny, 1);
    assert.equal(inline.asAny, 1);
    const tri = scanText('type T = Foo<string, any, number>;\n');
    assert.equal(tri.genericAny, 1);
    // 元组 [any, any, any] 不误计入 genericAny
    const tup = scanText('const b = x as [any, any, any];\n');
    assert.equal(tup.genericAny, undefined);
});

test('compareBaseline: 等于基线通过、增加失败、减少通过、新文件失败', () => {
    const baseline = { 'src/a.ts': { colonAny: 2 } };
    assert.deepEqual(compareBaseline({ 'src/a.ts': { colonAny: 2 } }, baseline), []);
    assert.deepEqual(compareBaseline({ 'src/a.ts': { colonAny: 1 } }, baseline), []);
    assert.equal(compareBaseline({ 'src/a.ts': { colonAny: 3 } }, baseline).length, 1);
    assert.equal(compareBaseline({ 'src/b.ts': { colonAny: 1 } }, baseline).length, 1);
    assert.equal(compareBaseline({ 'src/a.ts': { colonAny: 2, suppressIgnore: 1 } }, baseline).length, 1);
});

test('compareTouched: 改了命中文件但总数未下降时失败，净下降通过', () => {
    const baseline = { 'src/a.ts': { colonAny: 3, asAny: 1 } };
    // 总数不变
    assert.equal(compareTouched({ 'src/a.ts': { colonAny: 3, asAny: 1 } }, baseline, ['src/a.ts']).length, 1);
    // 净下降 1
    assert.deepEqual(compareTouched({ 'src/a.ts': { colonAny: 2, asAny: 1 } }, baseline, ['src/a.ts']), []);
    // 换类别凑总数不变：asAny 超基线 + 总数未降，双双被拦
    assert.equal(compareTouched({ 'src/a.ts': { colonAny: 2, asAny: 2 } }, baseline, ['src/a.ts']).length, 2);
    // 已清零（current 无条目）通过；文件删除同理
    assert.deepEqual(compareTouched({}, baseline, ['src/a.ts']), []);
    // 未改动文件不验
    assert.deepEqual(compareTouched({ 'src/other.ts': { colonAny: 9 } }, baseline, []), []);
});

test('compareTouched: 新文件零容忍，空白豁免只免净下降不免逐类上限', () => {
    assert.equal(compareTouched({ 'src/new.ts': { colonAny: 1 } }, {}, ['src/new.ts']).length, 1);
    const baseline = { 'src/a.ts': { colonAny: 2 } };
    const spaced = { whitespaceOnly: new Set(['src/a.ts']) };
    assert.deepEqual(compareTouched({ 'src/a.ts': { colonAny: 2 } }, baseline, ['src/a.ts'], spaced), []);
    assert.equal(compareTouched({ 'src/a.ts': { colonAny: 3 } }, baseline, ['src/a.ts'], spaced).length, 1);
    const allowed = { allowUnchanged: new Set(['src/a.ts']) };
    assert.deepEqual(compareTouched({ 'src/a.ts': { colonAny: 2 } }, baseline, ['src/a.ts'], allowed), []);
});

test('scanTree: 临时 src 树端到端扫描', () => {
    const current = fixture({
        'src/clean.ts': 'export const n: number = 1;\n',
        'src/dirty.ts': 'export function g(v: any) { return v; }\n'
    });
    assert.equal(current['src/clean.ts'], undefined);
    assert.equal(current['src/dirty.ts'].colonAny, 1);
    assert.equal(compareBaseline(current, {}).length, 1);
    assert.deepEqual(compareBaseline(current, { 'src/dirty.ts': { colonAny: 1 } }), []);
});

test('CLI --changed: 先 --write-baseline 压低基线再跑 --changed 仍以 merge-base 为锚通过', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'type-changed-cli-'));
    try {
        const git = (args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
        git(['init']);
        git(['config', 'user.email', 'test@example.com']);
        git(['config', 'user.name', 'Test']);
        fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
        fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
        fs.writeFileSync(path.join(repo, 'src/a.ts'), 'export function f(a: any, b: any) { return [a, b]; }\n');
        fs.copyFileSync(
            path.join(__dirname, '../scripts/check-type-safety.cjs'),
            path.join(repo, 'scripts/check-type-safety.cjs')
        );
        const script = path.join(repo, 'scripts/check-type-safety.cjs');
        execFileSync(process.execPath, [script, '--write-baseline'], { cwd: repo });
        git(['add', '.']);
        git(['commit', '-m', 'base']);

        fs.writeFileSync(path.join(repo, 'src/a.ts'), 'export function f(a: number, b: any) { return [a, b]; }\n');
        execFileSync(process.execPath, [script, '--write-baseline'], { cwd: repo });
        const okRes = spawnSync(process.execPath, [script, '--changed', 'HEAD'], { cwd: repo, encoding: 'utf8' });
        assert.equal(okRes.status, 0, okRes.stdout + okRes.stderr);

        fs.writeFileSync(path.join(repo, 'src/a.ts'), 'export function f(a: any, b: any) { return [a, b]; }\n');
        const badRes = spawnSync(process.execPath, [script, '--changed', 'HEAD'], { cwd: repo, encoding: 'utf8' });
        assert.notEqual(badRes.status, 0, '未压低基线或回升必须被拦截');
    } finally {
        fs.rmSync(repo, { recursive: true, force: true });
    }
});
