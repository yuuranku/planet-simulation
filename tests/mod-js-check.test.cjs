'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { buildSync } = require('esbuild');

// Exercise the browser bundle without Node shims. Test scripts are *inputs*
// to the parser only. They must never execute in the checker.
const bundle = buildSync({
    entryPoints: [path.join(__dirname, '../src/mod-js-check.ts')],
    platform: 'browser',
    format: 'iife',
    globalName: 'checker',
    bundle: true,
    write: false
});
const { checkJavaScript } = runInNewContext(bundle.outputFiles[0].text + ';checker');

// Plain strings are unchanged. [text] protects a source edit. [before,after]
// represents an edit made by the other source. Offsets count UTF-16 units.
function check(...parts) {
    let source = '',
        result = '';
    const spans = [],
        changes = [];
    for (const part of parts) {
        if (typeof part === 'string') {
            source += part;
            result += part;
            continue;
        }
        const [before, after = before] = part;
        const start = source.length,
            afterStart = result.length;
        source += before;
        result += after;
        (part.length === 1 ? spans : changes).push({ start, end: source.length, afterStart, afterEnd: result.length });
    }
    checkJavaScript(source, result, spans, changes);
}

test('同一函数内的独立编辑可合并，嵌套函数内的退出不影响外层', () => {
    check(
        '(function(){\nfunction run(input){\n',
        ['', 'function location(){\n if(!input) throw Error("⛰️");\n}\n'],
        'const rate = input.density;\n',
        ['const cap = rate * 2;\n'],
        'return cap;\n}\n})();'
    );
});

test('先改函数前的文本长度，既有引用仍绑定到同一声明', () => {
    check(['// x\n', '// 变长🙂\r\n'], 'const scale = 2;\nfunction city(){\n', ['use(scale);\n'], '}\n');
});

test('一行声明后的回调形参改名不影响外部绑定，声明本身改名仍阻止', () => {
    const old = 'const items = rows.map((entry, index) => entry);\n';
    const protectedUse = ['save(items);\n'];
    check([old, old.replace('index', '_index')], protectedUse);
    assert.throws(() => check([old, old.replace('items', '_items')], protectedUse), /items/);
});

test('语法可解析但修改被新分支包围时拒绝', () => {
    check('function f(){\n', ['old();\n', 'newMethod();\n'], ['other();\n'], '}');
    assert.throws(
        () => check('function f(){\n', ['', 'if(pillar){} else {\n'], 'seed();\n', ['step();\n'], ['', '}\n'], '}'),
        /条件分支/
    );
    assert.throws(() => check('function f(){\n', ['if(ok){\n', 'if(!ok){\n'], ['step();\n'], '}\n}'), /条件分支/);
    assert.throws(() => check(['', 'try {\n'], ['step();\n'], ['', '} catch(e) {}\n']), /条件分支/);
});

test('删除也保护执行间隙，不能将它包进新的分支', () => {
    assert.throws(() => check(['', 'if(flag){\n'], 'a();\n', [''], 'b();\n', ['', '}\n']), /条件分支/);
});

test('同一多行表达式、自动分号插入和注释吞语句均拒绝', () => {
    assert.throws(() => check(['const total = 3 +\n'], ['4;\n', '5;\n']), /语句/);
    assert.throws(() => check(['let n = read()\n'], ['consume(n);\n', '(consume)(n);\n']), /语句/);
    assert.throws(() => check(['', '/*\n'], ['step();\n'], ['', '*/\n']), /注释/);
});

test('对象的独立字段和可确定字段名的条件展开可合并', () => {
    check('send({\n', ['a:1,\n'], ['b:2,\n', 'b:3,\n'], '});');
    const fields = ['...(enabled ? {ranks: read()} : {}),\n'];
    const legend = ['...legend(data)\n', '...legend({...data, layer})\n'];
    const wrap = (fn) => check(fn + '\nsend({\n', fields, '...reuse ? {cached:true} : {\n', legend, '}\n});');
    wrap('function legend(d){return {labels:d.labels};}');
    for (const fn of [
        'function legend(d){return {ranks:d.labels};}',
        'function legend(d){return {...d};}',
        'function legend(d){if(d.layer)return {ranks:1};return {labels:2};}',
        'function legend(){return {labels:1};} legend = other;',
        ''
    ])
        assert.throws(() => wrap(fn), /字段|语句/);
});

test('静态字符串键按实际名称比较，条件展开只在同一路径上检查重名', () => {
    const wrap = (field) => check('send({\n', ['"name":1,\n'], ['', field + ',\n'], '});');
    wrap('"display-name":2');
    wrap('...enabled ? {level:1} : {"level":0}');
    for (const field of ['name:2', '...ok ? {x:1} : {name:2}', '...ok ? {x:1,x:2} : {}', '"__proto__":{}'])
        assert.throws(() => wrap(field), /字段/);
    assert.throws(() => wrap('...ok ? {level:1} : {level:0}, level:2'), /字段/);
});

test('重复键、动态键、未知展开和同一字段内的交叉编辑仍拦截', () => {
    for (const field of ['a:2', '"a":2', '[key]:2', '...data', '...getData()', '...flag ? {a:2} : {}'])
        assert.throws(() => check('send({\n', ['a:1,\n'], ['', field + ',\n'], '});'), /字段|语句/);
    assert.throws(() => check('send({\n', ['a: left +\n'], ['right\n', 'other\n'], '});'), /语句/);
});

test('原有动态展开只允许两侧独立改值，不能借此增删或改名', () => {
    const wrap = (change) => check('send({\n', ['a:1,\n'], '...external(),\n', change, '});');
    wrap(['b:2,\n', 'b:3,\n']);
    for (const change of [
        ['b:2,\n', 'c:2,\n'],
        ['', 'b:2,\n'],
        ['b:2,\n', '']
    ])
        assert.throws(() => wrap(change), /字段|语句/);
});

test('原有声明被改名或遮蔽，语法正常也必须停止', () => {
    assert.throws(() => check(['function unit() {}\n', 'function clampUnit() {}\n'], ['unit();\n']), /unit/);
    assert.throws(
        () => check('const score = 10;\nfunction f(){\n', ['', 'const score=20;\n'], ['record(score);\n'], '}'),
        /score/
    );
    assert.throws(() => check('function f(){\n', ['let item = 0;\n', ''], ['record(item);\n'], '}'), /item/);
    assert.throws(() => check(['', 'const api={};\n'], ['api.process();\n']), /api/);
});

test('修改声明时，原先使用该声明的未改语句不能被另一包遮蔽', () => {
    assert.throws(
        () => check(['const score = 1;\n'], 'function f(){\n', ['', 'let score=0;\n'], 'use(score);\n}'),
        /score/
    );
});

test('多个不相邻的语句之间加入提前退出，守卫变化或移除退出也会阻止', () => {
    const middle = 'work();\n'.repeat(7);
    for (const early of ['return;', 'throw Error();']) {
        const exit = 'if(flag) ' + early + '\n';
        assert.throws(() => check('function f(){\n', ['', exit], middle, ['step();\n'], '}'), /提前退出/);
        assert.throws(() => check('function f(){\n', [exit, ''], middle, ['step();\n'], '}'), /提前退出/);
    }
    assert.throws(
        () => check('function f(){\n', ['if(a){\n', 'if(b){\n'], 'return;\n}\n', middle, ['step();\n'], '}'),
        /提前退出/
    );
});

test('break 和 continue 只检查实际跳转目标，不阻止循环后的修改', () => {
    for (const jump of ['break', 'continue']) {
        const exit = ['', 'if(flag) ' + jump + ';\n'];
        assert.throws(() => check('while(ok){\n', exit, 'a();\n', ['b();\n'], '}'), /提前退出/);
        check('while(ok){\n', exit, 'a();\n}\n', ['b();\n']);
        assert.throws(
            () =>
                check(
                    'outer: while(ok){\nwhile(inner){\n',
                    ['', 'if(flag) ' + jump + ' outer;\n'],
                    '}\n',
                    ['b();\n'],
                    '}'
                ),
            /提前退出/
        );
    }
});

test('允许不同作用域的同名函数、独立分支和只修改返回值', () => {
    check('function a(){\n', ['function calc(){}\n'], '}\nfunction b(){\n', ['', 'function calc(){}\n'], '}');
    check('function f(){\n', ['if(ok)return 1;\n', 'if(ok)return 2;\n'], ['step();\n'], '}');
    const start = 'function f(){\nif(ok){\n';
    const edit = ['a();\n', 'b();\n'];
    check(start, edit, '}else{\nreturn;\n}\n', ['step();\n'], '}');
    check(start, edit, '}else{\n', ['step();\n'], '}\n}');
    check(start, ['', 'return;\n'], '}else{\n', ['step();\n'], '}\n}');
    assert.throws(() => check(start, ['', 'return;\n'], '}else{\na();\n}\n', ['step();\n'], '}'), /提前退出/);
});
test('缩进和赋值间距不制造退出或只读冲突，真实写入仍拦截', () => {
    check('function f(){\n', ['if(ok) return 1;\n', '  if(ok) return 2;\n'], ['step();\n'], '}');
    const declaration = ['let cap=1;\n', 'const cap = 1;\n'];
    check(declaration, ['save(cap);\n']);
    assert.throws(() => check(declaration, ['cap++;\n']), /cap.*常量/);
    assert.throws(
        () => check('function f(){\nif(ok)\n', ['', 'work();\n'], 'return;\n', ['step();\n'], '}'),
        /提前退出/
    );
});

test('互斥的 else if、无括号分支与独立 break 分支，保留贯穿和条件冲突', () => {
    const a = ['a();\n', 'aa();\n'],
        b = ['bb();\n'];
    check('if(x){\n', a, '} else if(y){\n', b, '}\n');
    check('if(x)\n', a, 'else\n', b);
    const indented = ['  a();\n', '  aa();\n'],
        second = ['  bb();\n'];
    check('if(x)\n', indented, 'else\n', second);
    const start = 'switch(x){\ncase 1:\n',
        tail = 'break;\n}\n';
    check(start, a, 'break;\ncase 2:\n', b, tail);
    check(start, indented, '  break;\ncase 2:\n', second, tail);
    assert.throws(() => check(start, a, 'case 2:\n', b, tail), /分支|退出/);
    assert.throws(() => check(start, ['break;\n', ''], 'case 2:\n', b, tail), /分支|退出/);
    assert.throws(() => check(['if(x)\n', 'if(!x)\n'], 'a();\nelse\n', b), /分支/);
});

test('正文后方的 return 不会误阻止前方修改', () => {
    check('function f(){\n', ['write();\n'], 'step();\n', ['', 'if(flag) return;\n'], '}');
});

test('拒绝动态作用域和严格模式变动，不执行作者脚本', () => {
    assert.throws(() => check(['', 'eval(input);\n'], ['write();\n']), /动态作用域/);
    assert.throws(() => check(['', 'with (api) work();\n'], ['write();\n']), /动态作用域/);
    assert.throws(() => check(['', '"use strict";\n'], ['write();\n']), /严格模式/);
    assert.throws(() => check(['', 'run();\n'], '"use strict";\n', ['write();\n']), /严格模式/);
    check(['throw Error("不会执行");\n']);
});

test('限制密集小语句和重复声明的分析开销', () => {
    assert.throws(() => check([';'.repeat(163841)]), /词法单元过多/);
    assert.throws(
        () => check('var x;\n'.repeat(750), ['use(x);\n'], ['', 'step();\n'], 'x;\n'.repeat(750)),
        /声明关系过于复杂/
    );
});

test('输出或独立文件有语法错误时拒绝，相同修改去重后也必须解析', () => {
    assert.throws(() => check(['bad = ;\n']), /语法错误/);
    assert.throws(() => check(['valid();\n'], ['', 'return;\n']), /语法错误/);
    assert.throws(() => check(['return;\n', ''], ['valid();\n']), /语法错误/);
});
