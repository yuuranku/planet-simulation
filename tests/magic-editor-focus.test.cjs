'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = new vm.Script(fs.readFileSync(path.join(__dirname, '../site/engine/app/magic-editor.js'), 'utf8'));

// 运行实际打开、预览和关闭流程。仅替代浏览器控件和地形渲染，不模拟 Tab 的默认行为。
function openEditor(preview, magic = { terrain: true }) {
    const document = new EventTarget();
    class Element extends EventTarget {
        classList = { toggle() {} };
        dataset = {};
        controls = new Map();
        setAttribute() {}
        append() {}
        scrollIntoView() {}
        setPointerCapture() {}
        focus() {
            document.activeElement = this;
        }
        closest() {
            return this;
        }
        replaceChildren(child) {
            this.firstChild = child;
        }
        contains(node) {
            return this === node || Array.from(this.controls.values()).includes(node);
        }
        querySelector(selector) {
            if (!this.controls.has(selector)) this.controls.set(selector, new Element());
            return this.controls.get(selector);
        }
        getContext() {
            const noop = () => {};
            const paint = Object.fromEntries(
                'putImageData setTransform drawImage beginPath rect clip ellipse fill stroke arc fillText'
                    .split(' ')
                    .map((name) => [name, noop])
            );
            return { ...paint, createImageData: () => ({ data: new Uint8ClampedArray(8) }) };
        }
    }
    class Dialog extends Element {
        showModal() {
            this.opener = document.activeElement;
            this.open = true;
        }
        close() {
            this.open = false;
            this.opener.focus();
        }
    }
    class ResizeObserver {
        observe() {}
        disconnect() {}
    }
    const opener = new Element(),
        overlay = new Element(),
        modal = new Element();
    document.body = new Element();
    document.createElement = (tag) => (tag === 'dialog' ? new Dialog() : new Element());
    document.getElementById = (id) => (id === 'edOverlay' ? overlay : null);
    const window = {
        DataNaturals: {
            wideRegion: () => false,
            ancientKinds: [],
            regions: ['none'],
            BY_ID: Object.fromEntries(
                ['spring', 'hub', 'isle', 'crater', 'storm', 'fall'].map((name) => ['magic-' + name, { name }])
            )
        },
        Config: { toCfg: () => ({ radius: 1000 }) },
        MagicSettings: { validate() {} }
    };
    script.runInNewContext({
        document,
        window,
        structuredClone,
        ResizeObserver,
        Element,
        HTMLElement: Element,
        HTMLButtonElement: Element
    });
    opener.focus();
    const result = window.MagicEditor.open(modal, { magic }, { width: 2, height: 1, elev: [1, -1] }, [], preview);
    const dialog = modal.firstChild;
    const button = (name) => dialog.querySelector('[data-do="' + name + '"]');
    function key(key, options = {}) {
        const e = Object.assign(new Event('keydown', { cancelable: true }), { key, ...options });
        Object.defineProperty(e, 'target', { value: document.activeElement });
        return !document.dispatchEvent(e);
    }
    function click(name) {
        const target = button(name);
        target.dataset.do = name;
        target.focus();
        return dialog.onclick({ target });
    }
    function cancel() {
        const e = new Event('cancel', { cancelable: true });
        dialog.oncancel(e);
        assert.ok(e.defaultPrevented);
    }
    return {
        document,
        opener,
        overlay,
        modal,
        dialog,
        result,
        button,
        key,
        click,
        cancel,
        forceClose: window.MagicEditor.forceClose
    };
}

test('魔法地貌首尾 Tab 循环，标题失焦后仍可取消并归还键盘', async () => {
    const { dialog, document, modal, opener, result, button, key, cancel } = openEditor();
    assert.equal(dialog.open, true);
    assert.equal(document.activeElement, button('map'));
    assert.ok(key('Tab', { shiftKey: true }));
    assert.equal(document.activeElement, button('save'));
    assert.ok(key('Tab'));
    assert.equal(document.activeElement, button('map'));
    assert.equal(key('Tab'), false);
    document.body.focus();
    assert.ok(key('Tab', { shiftKey: true }));
    assert.equal(document.activeElement, button('save'));
    dialog.focus();
    assert.ok(key('Tab'));
    assert.equal(document.activeElement, button('map'));
    assert.ok(key('Enter', { repeat: true }));
    assert.equal(key('Enter', { repeat: true, isComposing: true }), false);
    cancel();
    assert.equal(await result, false);
    assert.ok(modal.hidden);
    assert.equal(dialog.open, false);
    assert.equal(document.activeElement, opener);
    assert.equal(key('Tab'), false);
});

test('预览中 Tab 不跳出，预览失败可重试，保存后画布接收快捷键', async () => {
    const preview = Promise.withResolvers();
    let attempts = 0;
    const { dialog, document, overlay, result, button, key, click, cancel } = openEditor(() =>
        ++attempts === 1 ? preview.promise : Promise.resolve({ sites: [], elev: [1, -1] })
    );
    const running = click('preview');
    assert.equal(dialog.inert, true);
    document.body.focus();
    assert.ok(key('Tab'));
    cancel();
    assert.ok(dialog.open);
    preview.reject(Error('试验中断'));
    await running;
    assert.equal(dialog.inert, false);
    assert.equal(document.activeElement, button('preview'));
    await click('preview');
    assert.equal(attempts, 2);
    assert.equal(document.activeElement, button('preview'));
    await click('save');
    assert.equal(await result, true);
    assert.equal(document.activeElement, overlay);
    assert.equal(key('Tab'), false);
});

test('强制关闭后到达的预览结果不重新激活弹窗或抢走焦点', async () => {
    const preview = Promise.withResolvers();
    const { dialog, document, result, click, key, forceClose } = openEditor(() => preview.promise);
    const running = click('preview');
    forceClose();
    assert.equal(await result, false);
    document.body.focus();
    preview.resolve({ sites: [], elev: [1, -1] });
    await running;
    assert.equal(dialog.open, false);
    assert.equal(document.activeElement, document.body);
    assert.equal(key('Tab'), false);
});

test('魔法地貌的捏合、失去指针捕获或取消均不落点，下一次单指点按仍有效', async () => {
    const places = [];
    const { dialog, cancel, result } = openEditor(undefined, { terrain: true, places });
    const canvas = dialog.querySelector('canvas');
    canvas.clientWidth = 200;
    canvas.clientHeight = 100;
    dialog.querySelector('[data-kind]').value = 'spring';
    const tap = { isPrimary: true, pointerId: 1, button: 0, clientX: 45, clientY: 50, offsetX: 45, offsetY: 50 };
    canvas.onpointerdown(tap);
    canvas.onpointerdown({ ...tap, isPrimary: false, pointerId: 2 });
    canvas.onpointerup(tap);
    assert.equal(places.length, 0);
    for (const cancelPointer of [canvas.onlostpointercapture, canvas.onpointercancel]) {
        canvas.onpointerdown(tap);
        cancelPointer(tap);
        canvas.onpointerup(tap);
        assert.equal(places.length, 0);
    }
    canvas.onpointerdown(tap);
    canvas.onpointerup({ ...tap, clientX: 75, offsetX: 75 });
    assert.equal(places.length, 0);
    canvas.onpointerdown(tap);
    canvas.onpointerup(tap);
    assert.equal(places.length, 1);
    assert.equal(places[0].kind, 'spring');
    cancel();
    assert.equal(await result, false);
});
