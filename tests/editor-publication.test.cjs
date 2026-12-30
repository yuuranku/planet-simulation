'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// 在内存中接入编辑器私有事件，只替换页面控件和服务，不改变生产入口。
const script = fs.readFileSync(path.join(__dirname, '../site/engine/app/creation-studio.js'), 'utf8');
const run = new vm.Script(
    script.replace(
        /\}\)\(window\);\s*$/,
        [
            'S = G.session; app = G.app; ui = G.ui; on = true;',
            'G.events = { buildHistory, applyToMap, onClick };',
            '})(window);'
        ].join('\n')
    )
);

function editor() {
    const document = new EventTarget();
    document.getElementById = (id) => (id === 'stModal' ? modal : null);
    class Button {
        isConnected = true;
        focus() {
            document.activeElement = this;
        }
    }
    const opener = new Button(),
        cancel = new Button(),
        submit = new Button(),
        mode = new Button();
    opener.focus();
    const modal = {
        hidden: true,
        contains: (node) => [mode, cancel, submit].includes(node),
        querySelector(selector) {
            if (selector.includes('stBuildMode') && this.innerHTML.includes('stBuildMode')) return mode;
            if (selector.includes('data-r="0"')) return cancel;
            if (selector.includes('data-r="1"')) return submit;
            return null;
        },
        replaceChildren() {
            this.innerHTML = '';
        }
    };
    const doc = {
        seed: 3,
        W: 64,
        cities: [],
        roads: [],
        modes: {},
        terrainRev: 1,
        humanTerrainRev: 1,
        baseState: { libs: [], rlibs: [], slibs: [], resourceLib: {} }
    };
    const notices = [];
    const window = {
        session: { doc, follow: true },
        app: { toast: (msg) => notices.push(msg) },
        ui: { modal, panel: {}, bar: {}, strip: {}, tab: {}, busy: { querySelector: () => ({}) } },
        NativeMods: { assertWorld() {} },
        Creation: { ensureHuman() {}, check: () => [] },
        Render: { contourLevels: () => [] },
        MagicSettings: { encodeKey: () => '' },
        Wizard: { editCivilization() {} }
    };
    run.runInNewContext({
        document,
        window,
        Element: Button,
        HTMLElement: Button,
        HTMLButtonElement: Button,
        AbortSignal
    });
    function key(key, shiftKey = false) {
        modal.onkeydown({ key, shiftKey, target: document.activeElement, preventDefault() {}, stopPropagation() {} });
        return document.activeElement;
    }
    return { window, document, modal, opener, submit, cancel, mode, key, notices, ...window.events };
}

test('重新推演的绑定检查期间不能再应用或推演，失败可重试，更换草稿使旧校验失效', async () => {
    const { window, buildHistory, applyToMap, modal, notices } = editor();
    let resolve,
        reject,
        calls = 0;
    window.NativeMods.assertWorld = () => {
        calls++;
        return new Promise((ok, fail) => {
            resolve = ok;
            reject = fail;
        });
    };
    const first = buildHistory();
    assert.equal(window.ui.bar.inert, true);
    await buildHistory();
    await applyToMap();
    assert.equal(calls, 1);
    reject(Error('读取失败'));
    await first;
    assert.match(notices.at(-1), /读取失败/);
    assert.equal(window.ui.bar.inert, false);
    assert.equal(window.session.buildingHistory, false);
    const retry = buildHistory();
    assert.equal(calls, 2);
    window.Studio._S().doc = { ...window.session.doc };
    window.NativeMods.assertWorld = () => {};
    resolve();
    await retry;
    assert.equal(notices.length, 1);
    assert.equal(modal.hidden, true);
    assert.equal(window.ui.bar.inert, false);
});

test('两种生成对话框约束键盘焦点，取消恢复原按钮，底层命令不穿透', async () => {
    const { window, document, modal, opener, submit, cancel, mode, key, buildHistory, onClick } = editor();
    for (const follow of [true, false]) {
        window.session.follow = follow;
        const pending = buildHistory();
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(modal.hidden, false);
        const first = follow ? cancel : mode;
        assert.equal(document.activeElement, first);
        document.activeElement = null;
        modal.onclick({ target: { tagName: 'H3' }, detail: 1 });
        assert.equal(document.activeElement, first);
        assert.equal(key('Tab', true), submit);
        assert.equal(key('Tab'), first);
        let prevented = false;
        modal.onkeydown({
            key: 'Enter',
            repeat: true,
            target: cancel,
            preventDefault() {
                prevented = true;
            }
        });
        assert.ok(prevented);
        const button = { dataset: { act: 'exit' } };
        await onClick({ target: { closest: () => button } });
        assert.equal(window.Studio.isOpen, true);
        assert.equal(key('Escape'), opener);
        await pending;
        assert.equal(modal.hidden, true);
        assert.equal(modal.onkeydown, null);
        assert.equal(window.session.buildingHistory, false);
    }
});

test('双击生成时弹框保留，双击取消时不在画布上误落笔，移到别处能立刻画', async () => {
    for (const follow of [true, false]) {
        const { window, document, modal, cancel, buildHistory } = editor();
        window.session.follow = follow;
        const pending = buildHistory();
        await new Promise((resolve) => setImmediate(resolve));
        modal.onclick({ target: modal, detail: 2 });
        assert.equal(modal.hidden, false);
        cancel.closest = () => cancel;
        cancel.dataset = { r: '0' };
        modal.onclick({ target: cancel, detail: 1, clientX: 32, clientY: 48 });
        await pending;
        assert.equal(modal.hidden, true);
        const fire = (type, clientX) =>
            document.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { clientX, clientY: 48 }));
        for (const type of ['pointerdown', 'click', 'dblclick']) {
            assert.equal(fire(type, 34), false);
            assert.equal(fire(type, 120), true);
        }
    }
});

test('笔画、路线和选区尚未完成时，应用和重新推演均不会保存半成品', async () => {
    const { window, buildHistory, applyToMap, modal, notices } = editor();
    let bindings = 0;
    window.NativeMods.assertWorld = () => {
        bindings++;
        throw Error('绘制未完成时不应进入校验');
    };
    for (const key of ['stroke', 'riverDraft', 'draft', 'roadGesture', 'lasso']) {
        window.session[key] = {};
        await applyToMap();
        await buildHistory();
        assert.equal(bindings, 0);
        assert.equal(modal.hidden, true);
        assert.match(notices.at(-1), /绘制/);
        delete window.session[key];
    }
});
