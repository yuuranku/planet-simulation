'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = require('node:path').join(__dirname, '../site/engine/app/city-pastures.js');
const CityPastures = vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\nCityPastures', { cityProjectionGLSL: '' });

function render(open) {
    const live = new Set(),
        calls = [];
    let buffer, vao, casting;
    const create = () => {
        const o = {};
        live.add(o);
        return o;
    };
    const remove = (o) => assert.ok(live.delete(o));
    const gl = {
        ARRAY_BUFFER: 1,
        ELEMENT_ARRAY_BUFFER: 2,
        createBuffer: create,
        createVertexArray: create,
        deleteVertexArray: remove,
        deleteBuffer: remove,
        deleteProgram: remove,
        bindVertexArray(value) {
            vao = value;
        },
        bindBuffer(target, value) {
            buffer = value;
            if (vao && target === 2) vao.indices = value;
        },
        bufferData(_, data) {
            assert.ok(data.every(Number.isFinite));
            buffer.data = data;
        },
        enableVertexAttribArray() {},
        vertexAttribDivisor() {},
        getUniformLocation() {},
        vertexAttribPointer(i) {
            vao[i] = buffer.data;
        },
        uniform1i(_, value) {
            casting = value;
        },
        drawElementsInstanced(_, count, type, offset, n) {
            const ids = vao.indices.data.slice(offset / 2, offset / 2 + count);
            assert.equal(ids.length, count);
            assert.ok(ids.every((k) => k * 4 < vao[0].length));
            assert.equal(vao[1].length, 10 * n);
            calls.push({ count, offset, n, casting, items: vao[1] });
        }
    };
    const horses = [
        [4, 1, 0, 1, 1],
        [-3, -2, 1, 5, 0.92],
        [8, 3, 2, 4, 1.12]
    ];
    const field = { x: 8, y: 11, a: 23, b: 14, r: 29, angle: Math.PI / 2, horses, open };
    const layer = new CityPastures(gl, create, { pastures: [field, { ...field, x: 500 }] });
    const frame = { pose: { scale: 4 }, bounds: { left: -60, right: 60, top: -60, bottom: 60 }, bind() {} };
    layer.draw(frame);
    const close = calls.splice(0);
    layer.draw(frame, true);
    assert.deepEqual(
        calls.splice(0),
        close.map((batch) => ({ ...batch, casting: 1 }))
    );
    frame.pose.scale = 1;
    layer.draw(frame);
    const far = calls.splice(0);
    assert.deepEqual(
        close.map((b) => b.n),
        far.map((b) => b.n)
    );
    assert.ok(far.at(-1).count < close.at(-1).count);
    layer.dispose();
    assert.equal(live.size, 0);
    return close;
}

test('野牧按原场地旋转马群，站立、俯首分批绘制，远处简化网格，场外不绘制', () => {
    const herd = render(true);
    assert.equal(herd.length, 2);
    assert.equal(
        herd.reduce((n, b) => n + b.n, 0),
        3
    );
    assert.notEqual(herd[0].offset, herd[1].offset);
    assert.ok(herd.some((b) => b.items[0] === 7 && b.items[1] === 15 && b.items[3] === 1));
});

test('围场额外实例化围栏、门柱与草棚，影子复用相同的网格和变换', () => {
    const [timber, ...herd] = render(false);
    assert.equal(
        herd.reduce((n, b) => n + b.n, 0),
        3
    );
    const at = (x, y, z) =>
        Array.from({ length: timber.n }, (_, i) => timber.items.slice(i * 10, i * 10 + 10)).some(
            (b) => b[0] === x && b[1] === y && b[6] + b[7] > z
        );
    for (const y of [8, 14]) assert.ok(at(-6, y, 2));
    for (const x of [-6, 22]) for (const y of [-12, 34]) assert.ok(at(x, y, 1.5));
});
