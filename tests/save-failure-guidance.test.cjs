'use strict';
// P2-02 回归：本机保存持续失败时，提示保留窗口、检查空间或权限后重试；
// 不再建议用户导出/另存为（导出入口被保留的 P0-01 存档守卫拦住）。
// 使用真实 build 产物中的 storeSaved / saveEarth 失败分支执行结果 + 源文件分支断言。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function loadMainSave(overrides = {}) {
    const main = read('site/engine/app/main.js');
    const start = main.indexOf('const saveFailureTip =');
    const end = main.indexOf('const currentRecord =', start);
    assert.ok(start >= 0 && end > start, 'main.js 保存提示边界改变，请更新提取范围');
    const store = overrides.store || (async () => true);
    const log = [];
    const env = {
        G: {
            WorldStore: {
                save: (...args) => store(...args),
                saveEarth: (...args) => (overrides.earth || store)(...args)
            },
            HumanRules: { VERSION: 'r-test' }
        },
        toastMain: (message, ms) => log.push([message, ms]),
        console: { warn() {} },
        appMain: { _lastSaveSucceeded: true },
        mainDollar: () => ({ hidden: true }),
        renderSaved() {},
        silent: true,
        rec: { builtin: overrides.builtin === true },
        next: [{ key: 'fixture' }],
        earthArchive: { fixture: 'earth-archive' }
    };
    const assignmentStart = main.indexOf(
        'appMain._lastSaveSucceeded = rec.builtin ? await G.WorldStore.saveEarth',
        start
    );
    const assignmentEnd = main.indexOf(': await storeSaved(next);', assignmentStart);
    assert.ok(
        start >= 0 && assignmentStart >= start && assignmentEnd > assignmentStart,
        'main.js saveWorld 结果赋值边界改变'
    );
    const assignment = main.slice(assignmentStart, assignmentEnd) + ': await storeSaved(next);';
    vm.createContext(env);
    vm.runInContext(
        main.slice(start, end) +
            '\nglobalThis.__saveGateway = { storeSaved: (list) => storeSaved(list), assign: async (rec, next) => { rec.builtin; ' +
            assignment +
            ' return appMain._lastSaveSucceeded; } };',
        env
    );
    return { main, start, end, env, log, assignment };
}

test('P2-02 真实 main 产物的普通保存失败：返回 false、仅提示保留窗口并重试，建议不含不可执行的导出/另存为', async () => {
    const failure = new Error('QuotaExceededError: injected local save failure');
    const { env, log } = loadMainSave({
        store: async () => {
            throw failure;
        }
    });
    assert.equal(await env.__saveGateway.storeSaved(env.next), false);
    assert.equal(env.appMain._lastSaveSucceeded, true, 'storeSaved 本身不应伪造存档成功状态；状态由 saveWorld 赋值');
    assert.equal(log.length, 1);
    const [message, ms] = log[0];
    assert.equal(ms, 9000);
    assert.match(message, /世界保存失败：QuotaExceededError: injected local save failure。当前世界保留在当前窗口。/);
    assert.match(message, /检查磁盘空间或权限后重试保存/);
    assert.match(message, /本机保存恢复前暂不能导出世界文件/);
    assert.ok(
        !/请导出|另存为|保存或导出|导出世界文件备份|请保存.*后再关闭/.test(message),
        '失败提示不得建议被存档守卫拦住的导出/另存为: ' + message
    );
});

test('P2-02 真实 main 产物的 saveWorld 失败赋值：普通世界与地球存档失败均记 false；恢复成功后记 true', async () => {
    const failure = new Error('NotEnoughSpace: injected saveEarth failure');
    let fail = true;
    const { env, log, main, start, end, assignment } = loadMainSave({
        earth: async () => {
            if (fail) throw failure;
            return true;
        },
        store: async () => {
            if (fail) throw new Error('QuotaExceededError: injected save failure');
            return true;
        }
    });
    assert.match(
        assignment,
        /^appMain\._lastSaveSucceeded = rec\.builtin \? await G\.WorldStore\.saveEarth\(rec, earthArchive\)\.catch\(/
    );
    assert.match(assignment, /\) : await storeSaved\(next\);$/);
    // 普通世界失败
    let rec = { builtin: false };
    env.appMain._lastSaveSucceeded = true;
    await env.__saveGateway.assign(rec, env.next);
    assert.equal(env.appMain._lastSaveSucceeded, false);
    assert.equal(log.at(-1)[0].includes('世界保存失败：QuotaExceededError: injected save failure'), true);
    // 地球存档失败
    rec = { builtin: true };
    env.appMain._lastSaveSucceeded = true;
    await env.__saveGateway.assign(rec, env.next);
    assert.equal(env.appMain._lastSaveSucceeded, false);
    assert.equal(log.at(-1)[0].includes('地球存档保存失败：NotEnoughSpace: injected saveEarth failure'), true);
    for (const [text] of log) {
        assert.match(text, /检查磁盘空间或权限后重试保存/);
        assert.ok(!/请导出|另存为|请保存或导出/.test(text), '失败指导不一致: ' + text);
    }
    // 恢复后成功；失败状态在没有成功前绝不改成 true
    fail = false;
    rec = { builtin: false };
    const count = log.length;
    await env.__saveGateway.assign(rec, env.next);
    assert.equal(env.appMain._lastSaveSucceeded, true);
    assert.equal(log.length, count, '成功时 storeSaved 不弹失败 toast');
    rec = { builtin: true };
    fail = true;
    await env.__saveGateway.assign(rec, env.next);
    assert.equal(env.appMain._lastSaveSucceeded, false);
    assert.ok(main.includes(assignment.trim()) && start < end);
});

test('P2-02 源码各保存失败提示与人物入口：保留窗口/重试指导，不删除 P0-01 守卫或误伤缓存警告', () => {
    const main01 = read('src/ui/parts/main/01-body.ts');
    const main03 = read('src/ui/parts/main/03-body.ts');
    const person = read('src/ui/person.ts');
    const exporter = read('src/ui/world-file-export.ts');

    // 导出器原始守卫必须保留：必须等待真实记录，只有 _lastSaveSucceeded===true 才可继续编码/写文件。
    assert.match(exporter, /if \(awaited && deps\.lastSaveSucceeded\(\) !== true\)/);
    assert.match(exporter, /世界存档未能保存，已停止导出；未写入或生成世界文件。请检查本机存储空间或权限后重试。/);
    assert.match(exporter, /if \(!isWorldExportRecord\(record\)\)/);

    // main 中存储/存档失败的 toast 都走统一指引；saveWorld 仍把结果赋值给守卫变量并返回 rec（不改存档契约）。
    assert.match(
        main03,
        /const saveFailureTip = '当前世界保留在当前窗口。请检查磁盘空间或权限后重试保存；本机保存恢复前暂不能导出世界文件。';/
    );
    assert.match(
        main03,
        /const storeSaved = .*G\.WorldStore\.save\(list\).*\.catch\(\(error: unknown\) => \{ toastMain\('世界保存失败：' \+ errorTextMain\(error\) \+ '。' \+ saveFailureTip, 9000\); return false; \}\);/
    );
    assert.match(
        main03,
        /toastMain\('地球存档保存失败：' \+ errorTextMain\(error\) \+ '。' \+ saveFailureTip, 9000\); return false;/
    );
    assert.match(main03, /appMain\._lastSaveSucceeded = rec\.builtin \? await G\.WorldStore\.saveEarth/);
    assert.match(main03, /if \(appMain\._lastSaveSucceeded && !silent\)\s*toastMain\('已保存到“我的世界”'\);/);
    assert.match(main03, /return rec;\s*\}\s*\/\/ 关联的世界文件句柄/);

    // 人物入口：saveWorld 抛错时 main 的 savePeople 守卫保留；person 渲染用的可达错误文案也不能建议导出。
    assert.match(
        main01,
        /appMain\.savePeople = async \(\) => \{ const rec = await saveWorld\(\); if \(!rec \|\| !appMain\._lastSaveSucceeded\)\s*throw new Error\('人物已保留在当前会话，但未能写入本机存档。请保留当前窗口，检查磁盘空间或权限后重试保存；本机保存恢复前暂不能导出世界文件。'\); return rec; \};/
    );
    assert.match(person, /app\.people = list;\s*const saved = await app\.savePeople\(\);/);
    assert.match(
        person,
        /人物已保留在当前会话，但未能写入本机存档。请保留当前窗口，检查磁盘空间或权限后重试保存；本机保存恢复前暂不能导出世界文件。/
    );
    assert.ok(!person.includes('请保存或导出世界后再关闭'), '旧不可执行建议应移除');
    // 人物重命名/删除 catch 原样显示 main.savePeople 的错误；确认没有吞错或另写旧指导。
    assert.equal((person.match(/catch \(error: any\) \{\s*app\.toast\?\.\(error\.message\);\s*\}/g) || []).length, 2);

    // 导入/重推/创作地图未落盘时的会话保留说明 + 重试指引；旧备份/另存为建议不再出现。
    const failureBranches = [
        main01.match(/if \(importedRecord && !appMain\._lastSaveSucceeded\) return '([^']+)';/),
        main01.match(/if \(reroll && !appMain\._lastSaveSucceeded\) return '([^']+)';/),
        main01.match(/if \(creationNotice\) return appMain\._lastSaveSucceeded \? creationNotice : '([^']+)';/)
    ];
    for (const match of failureBranches) {
        assert.ok(match, '缺少保存失败的提示分支');
        const branch = match[1];
        assert.match(branch, /保留在(?:本窗口|当前窗口)/);
        assert.match(branch, /检查磁盘空间或权限后重试保存/);
        assert.match(branch, /暂不能导出世界文件/);
        assert.ok(!/导出世界文件备份|另存为文件|请先另存为|请导出世界文件/.test(branch), branch);
    }
    assert.match(
        main01,
        /if \(reroll && !appMain\._lastSaveSucceeded\) return '[^']*原世界仍保留在「我的世界」里，新地图保留在当前窗口。/
    );
    // 缓存失败但世界已经落盘是另一层语义，不篡改该提示。
    assert.match(
        main01,
        /if \(m\.info\.cacheWarning\) return '已保存个人设置。浏览器空间不足或写入失败，下次打开需重新推演：' \+ m\.info\.cacheWarning;/
    );
    assert.match(
        main01,
        /if \(creationNotice\) return appMain\._lastSaveSucceeded \? creationNotice : '地图已生成，但未能保存到本机。当前地图保留在本窗口；请检查磁盘空间或权限后重试保存，本机保存恢复前暂不能导出世界文件。';/
    );
    // 成功/关联失败（文件已写好但关联未落定）提示不再声称下次可直接覆盖旧目标，而是提示确认/重新选择。
    assert.match(
        main01,
        /未能记住导入文件的保存位置（' \+ reason \+ '）；已暂停自动更新此前关联的旧文件，下次保存需要重新选择位置。/
    );
    assert.match(
        main01,
        /未能更新旧世界文件的位置关联（' \+ reason \+ '）；已暂停自动更新旧文件，下次保存需要确认或重新选择位置。/
    );
    assert.match(
        main01,
        /未能带上重摇前的草稿或文件位置关联（' \+ reason \+ '）；已暂停自动更新旧文件，下次保存需要确认或重新选择位置。/
    );
    assert.match(
        main03,
        /人文世界已保存，但未能转移旧文件位置关联：' \+ reason \+ '；已暂停自动更新旧文件，下次保存需要确认或重新选择位置。/
    );

    // 相关内置提示/工具函数不得重新引入旧文案。
    for (const [name, text] of [
        ['main03', main03],
        ['main01', main01],
        ['person', person]
    ]) {
        assert.ok(
            !/请导出世界文件保存|请保存或导出世界后再关闭|请先另存为文件。|请导出世界文件备份/.test(text),
            name + ' 还存在不可执行的保存失败建议'
        );
    }
});
