'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// 使用组装后的编辑器事件处理器，只替换绘图、排版和数据计算。
const source = fs.readFileSync(path.resolve(__dirname, '../site/engine/app/creation-studio.js'), 'utf8');
const script = new vm.Script(
    source.replace(
        'G.Studio =',
        `
    G.mount = (state, nodes) => {
        on = true;
        S = state;
        ui = nodes;
        app = {};
        draw = renderTools = renderPanel = riverUi = riverHint = refreshAfterUndo = () => {};
        requestStep = (id) => { S.step = id; S.riverDraft = null; };
        closeActiveConfirm = () => { ui.modal.hidden = true; };
        riverAt = d => d.rivers[0];
        setRivers = (d, rivers) => { d.rivers = rivers; S.undo.push('river'); };
        return { onKey, releaseStudioKeys, onClick, onDown, onMove, onUp, onChange, chooseStep, renderLegend };
    };
    G.Studio =`
    )
);

function mount() {
    const state = {
        step: 'water',
        tool: 'riverDraw',
        follow: true,
        compare: false,
        view: { scale: 1, ox: 0, oy: 0 },
        doc: { W: 64, H: 32, terrainRev: 1, value: 1, rivers: [{ id: 1 }] },
        sel: {},
        undo: [1],
        redo: [],
        ov: { nature: 'pann' }
    };
    const ui = {
        modal: { hidden: true },
        panel: {},
        tab: {},
        cv: {
            focus() {
                ui.focused = true;
            },
            setPointerCapture() {}
        }
    };
    const legend = {};
    const document = Object.assign(new EventTarget(), {
        querySelector: (sel) => sel === 'dialog[open]' && ui.nativeDialog,
        getElementById: (id) => (id === 'stLegend' ? legend : null)
    });
    const window = {
        Creation: {
            applyRecord(d, delta, dir) {
                d.value += delta * dir;
            }
        },
        Render: { contourLevels: () => [] }
    };
    script.runInNewContext({ document, window, AbortSignal, matchMedia: () => ({ matches: true }) });
    const api = window.mount(state, ui);
    function key(key, options = {}) {
        let prevented = false;
        api.onKey({
            key,
            preventDefault() {
                prevented = true;
            },
            stopImmediatePropagation() {},
            ...options
        });
        return prevented;
    }
    const click = (dataset) => api.onClick({ target: { closest: () => ({ dataset }) } });
    return { ...api, state, ui, legend, key, click, document };
}

test('按住 Tab 不抢焦点、不落笔，松开或失焦只结束临时对比', async () => {
    const { state, key, click, onDown, onUp, releaseStudioKeys } = mount();
    assert.ok(key('Tab'));
    assert.ok(key('Tab', { repeat: true }));
    const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', offsetX: 10, offsetY: 8 };
    onDown(pointer);
    assert.equal(state.compare, true);
    assert.ok(!state.riverGesture);
    releaseStudioKeys({ key: 'Tab' });
    await onUp({ ...pointer, type: 'pointerup' });
    assert.equal(state.compare, false);
    assert.ok(!state.riverDraft);
    key(' ');
    key('Tab');
    releaseStudioKeys({ type: 'blur' });
    assert.equal(state.space, false);
    assert.equal(state.compare, false);
    await click({ prev: 'orig' });
    key('Tab');
    releaseStudioKeys({ key: 'Tab' });
    assert.equal(state.compare, true);
    await click({ act: 'undo' });
    key('z', { ctrlKey: true });
    assert.equal(state.doc.value, 1);
});

test('撤销按钮和快捷键先处理未完成的手势与节点，保留已提交历史', async () => {
    const { state, key, click } = mount();
    state.riverDraft = { knots: [1, 2, 3, 4] };
    state.riverGesture = {};
    await click({ act: 'undo' });
    assert.equal(state.riverGesture, null);
    assert.equal(state.riverDraft.knots.length, 4);
    key('z', { ctrlKey: true });
    assert.deepEqual(state.riverDraft.knots, [1, 2]);
    await click({ act: 'undo' });
    assert.equal(state.riverDraft, null);
    assert.equal(state.doc.value, 1);
    key('z', { metaKey: true });
    assert.equal(state.doc.value, 0);
    state.step = 'roads';
    state.draft = { kind: 'land' };
    await click({ act: 'redo' });
    assert.ok(state.draft);
    assert.equal(state.doc.value, 0);
    key('z', { ctrlKey: true });
    assert.equal(state.draft, null);
    key('Z', { ctrlKey: true, shiftKey: true });
    assert.equal(state.doc.value, 1);
});

test('调整画笔滑块和开关后仍能撤销重做，文字输入框保留原生撤销', () => {
    const { state, key } = mount();
    const input = (type) => ({ matches: (sel) => sel.startsWith('input,') || sel.includes('[type=' + type + ']') });
    assert.equal(key('z', { ctrlKey: true, target: input('text') }), false);
    assert.equal(state.doc.value, 1);
    assert.ok(key('z', { ctrlKey: true, target: input('range') }));
    assert.equal(state.doc.value, 0);
    assert.ok(key('y', { ctrlKey: true, target: input('checkbox') }));
    assert.equal(state.doc.value, 1);
    assert.equal(key(' ', { target: input('checkbox') }), false);
});

test('弹窗取消后按住回车不再触发底层按钮，长按退出也不会接着取消河道', () => {
    const { key, state, ui } = mount();
    const button = { matches: (sel) => sel === 'button' };
    const input = { matches: (sel) => sel.startsWith('input,') };
    state.riverDraft = { knots: [1, 2] };
    ui.modal.hidden = false;
    assert.ok(key('Escape'));
    assert.ok(key('Escape', { repeat: true, target: button }));
    assert.deepEqual(state.riverDraft.knots, [1, 2]);
    state.riverDraft = null;
    for (const busy of [false, true]) {
        state.busy = busy;
        assert.ok(key('Enter', { repeat: true, target: button }));
        assert.equal(key('Enter', { target: button }), false);
        assert.equal(key('Enter', { repeat: true, target: input }), false);
        assert.equal(key('Enter', { repeat: true, target: button, isComposing: true }), false);
    }
});

test('重复选择当前步骤只恢复画布焦点，输入法和确认框保留自己的快捷键', () => {
    const { ui, state, chooseStep, key } = mount();
    state.riverDraft = { knots: [1, 2] };
    assert.equal(key('Backspace', { target: { matches: (sel) => sel.includes('input') } }), false);
    assert.equal(key('Escape', { isComposing: true }), false);
    state.busy = true;
    ui.modal.hidden = false;
    chooseStep('terrain');
    assert.ok(!ui.focused);
    assert.ok(key('Escape'));
    assert.equal(ui.modal.hidden, true);
    chooseStep('terrain');
    assert.ok(!ui.focused);
    state.busy = false;
    ui.nativeDialog = true;
    chooseStep('terrain');
    assert.ok(!ui.focused);
    assert.equal(state.step, 'water');
    ui.nativeDialog = false;
    chooseStep('water');
    assert.ok(ui.focused);
    assert.equal(state.step, 'water');
    assert.deepEqual(state.riverDraft.knots, [1, 2]);
    assert.ok(key('Backspace'));
    assert.equal(state.riverDraft, null);
});

test('地形变更或显示原图时隐藏气候图例，重新预览后恢复', () => {
    const { state, legend, renderLegend, key, releaseStudioKeys } = mount();
    state.nat = {};
    state.natRev = state.doc.terrainRev;
    renderLegend();
    assert.equal(legend.hidden, false);
    key('Tab');
    assert.equal(legend.hidden, true);
    releaseStudioKeys({ key: 'Tab' });
    assert.equal(legend.hidden, false);
    state.doc.terrainRev++;
    renderLegend();
    assert.equal(legend.hidden, true);
    state.natRev = state.doc.terrainRev;
    renderLegend();
    assert.equal(legend.hidden, false);
});

test('小窗自动收起画笔或侧栏时阻止同点连击穿透，其他位置仍能落笔', async () => {
    for (const tool of ['land', 'road']) {
        const { state, ui, document, onClick } = mount();
        state.step = tool === 'road' ? 'roads' : 'outline';
        state.tool = tool === 'road' ? 'select' : 'sea';
        const button = { dataset: { tool }, closest: () => tool === 'land' };
        await onClick({
            detail: 1,
            clientX: 80,
            clientY: 60,
            currentTarget: tool === 'road' ? ui.panel : null,
            target: { closest: () => button }
        });
        assert.equal(tool === 'land' ? state.palClosed : ui.panel.hidden, true);
        const press = (x) =>
            document.dispatchEvent(
                Object.assign(new Event('pointerdown', { cancelable: true }), { clientX: x, clientY: 60 })
            );
        assert.equal(press(80), false);
        assert.equal(press(130), true);
    }
});

test('删除手绘河只在有效抬笔时提交，取消、移开再回来、缩放、失焦、换工具与重复抬笔都不多删', async () => {
    const p = { pointerId: 1, pointerType: 'touch', button: 0, offsetX: 10, offsetY: 10 };
    const q = { ...p, pointerId: 2, offsetX: 24 };
    for (const interrupt of ['cancel', 'move', 'pinch', 'blur', 'escape', 'tool', 'modal']) {
        const { state, ui, onDown, onMove, onUp, releaseStudioKeys, key } = mount();
        state.tool = 'riverErase';
        onDown(p);
        assert.equal(state.doc.rivers.length, 1);
        if (interrupt === 'cancel') await onUp({ ...p, type: 'pointercancel' });
        if (interrupt === 'move') onMove({ ...p, offsetX: 26 });
        if (interrupt === 'pinch') {
            onDown(q);
            await onUp({ ...q, type: 'pointerup' });
        }
        if (interrupt === 'blur') releaseStudioKeys({ type: 'blur' });
        if (interrupt === 'escape') key('Escape');
        if (interrupt === 'tool') state.tool = 'riverDraw';
        if (interrupt === 'modal') ui.modal.hidden = false;
        await onUp({ ...p, type: 'pointerup' });
        assert.equal(state.doc.rivers.length, 1, interrupt);
        assert.equal(state.undo.length, 1, interrupt);
        state.tool = 'riverErase';
        ui.modal.hidden = true;
        onDown(p);
        await onUp({ ...p, type: 'pointerup' });
        await onUp({ ...p, type: 'pointerup' });
        assert.equal(state.doc.rivers.length, 0, interrupt);
        assert.equal(state.undo.length, 2, interrupt);
    }
});

test('手指未离开画布时，另一指或鼠标不能换套索、清空地形、改精度或打开魔法编辑器', async () => {
    const { state, key, onDown, onChange, onUp, click, chooseStep } = mount();
    state.follow = false;
    state.step = 'outline';
    state.tool = 'lassoSea';
    const p = { pointerId: 1, pointerType: 'touch', button: 0, offsetX: 10, offsetY: 10 };
    onDown(p);
    await click({ tool: 'lassoLand' });
    await click({ act: 'blank' });
    const field = { value: '256', dataset: { opt: 'res' }, hasAttribute: () => false };
    onChange({ target: field });
    assert.equal(field.value, '128');
    assert.equal(chooseStep('magic'), undefined);
    chooseStep('terrain');
    assert.equal(state.step, 'outline');
    assert.equal(state.tool, 'lassoSea');
    assert.ok(state.lasso);
    key('Escape');
    await onUp({ ...p, type: 'pointerup' });
    assert.equal(state.lasso, null);
    assert.equal(state.undo.length, 1);
    chooseStep('terrain');
    assert.equal(state.step, 'terrain');
});
