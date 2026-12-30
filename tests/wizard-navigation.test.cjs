'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

// 运行实际向导与编辑器的异步入口。仅替换 DOM、地图导入和地形分析，以便控制完成顺序。
const ui = path.join(__dirname, '../src/ui');
const studio = path.join(ui, 'parts/creation-studio');
const read = (file) => fs.readFileSync(file, 'utf8');
const script = new vm.Script(
    transformSync(
        [
            read(path.join(ui, 'config.ts')),
            read(path.join(ui, 'wizard.ts')),
            ...fs
                .readdirSync(studio)
                .filter((name) => /^\d+-(?:head\.part\.js|body\.ts|tail\.part\.js)$/.test(name))
                .sort()
                .map((name) => read(path.join(studio, name)))
        ].join('\n'),
        { loader: 'ts' }
    ).code
);
const nextTask = () => new Promise((resolve) => setImmediate(resolve));

function fixture() {
    class Element {
        listeners = {};
        classList = { toggle() {}, add() {} };
        constructor(selector, dataset = {}) {
            this.selector = selector;
            this.dataset = dataset;
        }
        closest(selector) {
            return this.selector === selector ? this : null;
        }
        matches(selector) {
            return this.selector === selector;
        }
        querySelector(selector) {
            return selector === '[data-map-message]' ? get('message') : null;
        }
        addEventListener(type, listener) {
            (this.listeners[type] ??= []).push(listener);
        }
        fire(type, event = {}) {
            return Promise.all(this.listeners[type].map((fn) => fn({ target: this, ...event })));
        }
    }
    const nodes = new Map();
    const get = (id) => {
        if (!nodes.has(id)) nodes.set(id, new Element(id));
        return nodes.get(id);
    };
    const document = Object.assign(new Element('document'), { getElementById: get });
    const submitted = [],
        analyzing = [],
        entered = [],
        errors = [];
    const settings = { snapshot: () => ({ libraries: [] }) };
    const scope = vm.createContext({
        document,
        Element,
        HTMLButtonElement: Element,
        AbortController,
        structuredClone,
        alert: (text) => errors.push(text),
        Home: { show() {}, selectedCount: () => 0 },
        SpeciesLib: settings,
        ResourceLib: settings,
        Military: { validateRules: (input) => input },
        HumanRules: { exclusiveCultures: () => [] },
        MagicSettings: { html: () => '', click: () => false, change: () => false, summary: () => [] },
        Render: { contourLevels: () => [] },
        MapImport: { cancel() {}, validateForGenerate: () => true, async ensureGrid() {} },
        Creation: { newDoc: (doc) => doc, ensureHuman: (doc) => entered.push(doc) },
        TerrainAnalysis: { ready: () => new Promise((resolve) => analyzing.push(resolve)) }
    });
    scope.window = scope;
    script.runInContext(scope);
    document.fire('DOMContentLoaded');
    const click = (id, detail = 1, target = get(id)) => get(id).fire('click', { detail, target });
    const start = (worldSource = 'procedural') => {
        scope.Wizard.open(scope.Config.defaults(), (state) => submitted.push(state), true, false);
        return click('wizBody', 0, new Element('[data-world-source]', { worldSource }));
    };
    const jump = (page) => click('wizSteps', 1, new Element('button', { p: String(page) }));
    return { scope, get, click, start, jump, submitted, analyzing, entered, errors };
}

test('向导双击与长按 Enter 只切换一步，查看总结不会直接提交', async () => {
    const { get, start, jump, click, submitted } = fixture();
    await start();
    await click('wizNext');
    await click('wizNext', 2);
    assert.match(get('wizSub').textContent, /第 2 /);
    await click('wizPrev');
    await click('wizPrev', 2);
    assert.match(get('wizSub').textContent, /第 1 /);
    await jump(5);
    await click('wizNext');
    await click('wizNext', 2);
    assert.equal(get('wizNext').textContent, '开始推演');
    assert.equal(submitted.length, 0);
    for (const repeat of [true, false]) {
        let prevented = false;
        await get('wizard').fire('keydown', {
            target: get('wizNext'),
            repeat,
            key: 'Enter',
            preventDefault: () => {
                prevented = true;
            }
        });
        assert.equal(prevented, repeat);
    }
    await click('wizNext', 0);
    assert.equal(submitted.length, 1);
    assert.equal(get('wizard').hidden, true);
});

test('关闭后迟到的高度图错误不会重开向导，当前错误保留修正和重试入口', async () => {
    const { scope, get, start, jump, click, submitted } = fixture();
    await start();
    await jump(6);
    let fail;
    scope.MapImport.ensureGrid = () =>
        new Promise((resolve, reject) => {
            fail = reject;
        });
    const pending = click('wizNext');
    assert.equal(get('wizNext').disabled, true);
    await click('wizClose');
    fail(new Error('旧高度图丢失'));
    await pending;
    assert.equal(get('wizard').hidden, true);
    await start();
    await jump(6);
    const current = click('wizNext');
    fail(new Error('当前高度图失败'));
    await current;
    assert.match(get('message').textContent, /当前高度图失败/);
    assert.equal(get('wizNext').disabled, false);
    assert.equal(submitted.length, 0);
    await jump(0);
    assert.match(get('wizSub').textContent, /第 1 /);
});

test('自定义字段跳转到总结再提交，参数遵守输入框范围和步长', async () => {
    const { start, jump, click, get, submitted, scope } = fixture();
    await start();
    const change = async (dataset, value) => {
        const target = Object.assign(new scope.Element('input', dataset), { checked: true, value });
        await get('wizBody').fire('change', { target });
        return target.value;
    };
    await change({ cu: 'radius' });
    assert.equal(await change({ cq: 'radius', ck: 'radiusKm' }, '3000.7'), '3001');
    await jump(1);
    await change({ cu: 'moons' });
    assert.equal(await change({ cq: 'moons', ck: 'moonCount' }, '1.7'), '2');
    await change({ cu: 'orbit' });
    assert.equal(await change({ cq: 'orbit', ck: 'orbitalPeriodDays' }, '365.2476'), '365.248');
    assert.equal(await change({ cq: 'orbit', ck: 'axialTiltDegrees' }, '-2'), '0');
    await jump(6);
    await click('wizNext');
    const cfg = scope.Config.toCfg(submitted[0]);
    assert.equal(cfg.radius, 3001);
    assert.equal(cfg.moonCount, 2);
    assert.equal(cfg.yearDays, 365.248);
    assert.equal(cfg.tilt, 0);
});

test('修改设置时若规则冲突，步骤条与总结正文仍同步并保留返回入口', async () => {
    const { scope, start, jump, get, click } = fixture();
    await start();
    scope.Military.validateRules = () => {
        throw new Error('军事设置冲突');
    };
    await jump(6);
    assert.match(get('wizSub').textContent, /世界总结/);
    assert.match(get('wizBody').innerHTML, /军事设置冲突/);
    assert.match(get('wizBody').innerHTML, /class="summary"/);
    await click('wizPrev');
    assert.match(get('wizSub').textContent, /魔法与奥秘/);
});

test('空世界取消后可以立即另开底稿，旧地形分析完成不进入编辑也不解锁新任务', async () => {
    const { get, start, click, analyzing, entered, errors } = fixture();
    await start('blank');
    const first = click('wizNext');
    await nextTask();
    assert.equal(analyzing.length, 1);
    await click('wizClose');
    await start('blank');
    const second = click('wizNext');
    await nextTask();
    assert.equal(analyzing.length, 2);
    analyzing[0]();
    await first;
    assert.equal(get('wizBody').inert, true);
    assert.equal(get('wizard').hidden, false);
    await click('wizClose');
    await start();
    analyzing[1]();
    await second;
    assert.equal(get('wizBody').inert, false);
    assert.match(get('wizSub').textContent, /第 1 /);
    assert.deepEqual(entered, []);
    assert.deepEqual(errors, []);
});
