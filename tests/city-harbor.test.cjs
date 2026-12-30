'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ Float32Array, cityProjectionGLSL: '' });
for (const file of [
    'town/harbor-fleet.js',
    'app/terrain-architecture.js',
    'app/harbor-ships.js',
    'app/city-harbor.js'
]) {
    const filename = path.join(__dirname, '../site/engine', file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const CityHarbor = vm.runInContext('CityHarbor', context);
const { SKIFF, FERRY, FISHING, LIGHTER, COASTER, dimensions } = context;

// 从实际绘制绑定的顶点属性读取世界坐标，允许网格调整面数、顶点顺序和配色。
function render(overrides = {}) {
    const live = new Set();
    const points = [],
        ripples = [];
    let vao,
        buffer,
        program,
        solid = true,
        allocations = 0;
    const create = () => {
        const handle = {};
        live.add(handle);
        allocations++;
        return handle;
    };
    const release = (handle) => assert.ok(live.delete(handle));
    const gl = {
        TRIANGLES: 4,
        createBuffer: create,
        createVertexArray: create,
        deleteBuffer: release,
        deleteVertexArray: release,
        deleteProgram: release,
        bindVertexArray(value) {
            vao = value;
        },
        bindBuffer(_, value) {
            buffer = value;
        },
        bufferData(_, data) {
            assert.ok(data.every(Number.isFinite));
            buffer.data = data;
        },
        enableVertexAttribArray() {},
        depthMask(on) {
            solid = on;
        },
        enable() {},
        disable() {},
        blendFuncSeparate() {},
        vertexAttribPointer(index, size, type, normalized, stride, offset) {
            if (index !== 0) return;
            const bytes = buffer.data.BYTES_PER_ELEMENT;
            vao.position = { buffer, stride: stride / bytes || size, offset: offset / bytes };
        },
        drawArrays(mode, first, count) {
            assert.ok(live.has(program) && live.has(vao));
            assert.equal(mode, this.TRIANGLES);
            assert.ok(count > 0 && count % 3 === 0);
            const { buffer, stride, offset } = vao.position;
            assert.ok(live.has(buffer));
            for (let i = first; i < first + count; i++) {
                const at = offset + i * stride;
                assert.ok(at + 2 < buffer.data.length);
                if (solid) points.push([buffer.data[at], buffer.data[at + 1], buffer.data[at + 2]]);
                else if (buffer.data[at + 5] === -3 || buffer.data[at + 5] === -4)
                    ripples.push([buffer.data[at], buffer.data[at + 1]]);
            }
        }
    };
    const harbor = new CityHarbor(gl, create, {
        boats: new Float32Array(),
        lights: new Float32Array(),
        docks: [],
        params: { axes: { culture: 'east', material: 'wood' }, tradition: 'korean', quayKind: 'quay', seed: 34 },
        ...overrides
    });
    harbor.draw({
        gl,
        bind(value) {
            program = value;
        }
    });
    assert.equal(solid, true);
    harbor.dispose();
    assert.equal(live.size, 0, '退出城市须释放所有港口缓冲、顶点数组和程序');
    return { points, ripples, allocations };
}

test('船队沿用生成器的泊位、船长、船宽与艏向，渔船和海商船有独立桅杆', () => {
    const fleet = [SKIFF, FERRY, FISHING, LIGHTER, COASTER].map((kind, i) => {
        const [min, max, ratio] = dimensions[kind];
        const length = (min + max) / 2;
        return [i * 50 - 100, 38, i * 0.86, length, length * ratio, kind];
    });
    const { points } = render({ boats: Float32Array.from(fleet.flat()) });
    for (const [cx, cy, yaw, length, width, kind] of fleet) {
        const c = Math.cos(yaw),
            s = Math.sin(yaw);
        const local = points
            .filter(([x]) => Math.abs(x - cx) < 25)
            .map(([x, y, z]) => [(x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s, z]);
        assert.ok(local.length);
        for (const [axis, span] of [
            [0, length],
            [1, width]
        ]) {
            const values = local.map((p) => p[axis]);
            assert.ok(Math.abs(Math.max(...values) - span / 2) < 0.1);
            assert.ok(Math.abs(Math.min(...values) + span / 2) < 0.1);
        }
        const [mastX, , peak] = local.reduce((a, b) => (a[2] > b[2] ? a : b));
        assert.ok(local.some(([, , z]) => z < -0.65) && peak > -0.65, '船体须与水面相交');
        if (kind === FISHING || kind === COASTER) {
            assert.ok(peak > length * 0.35);
            assert.ok(mastX > 0, '桅杆应在船体中心偏船首的一侧');
        } else {
            assert.ok(peak < length * 0.3);
        }
    }
});

test('宽栈桥近岸设货栈、末端设吊臂，窄栈桥保留通道，灯塔独立定位', () => {
    const pier = (x, w) => ({ kind: 'pier', poly: Float32Array.of(x, 0, x, 32, x + w, 32, x + w, 0) });
    const { points } = render({ docks: [pier(0, 8), pier(40, 3)], lights: Float32Array.of(-24, 55) });
    const height = (x0, x1, y0, y1) =>
        Math.max(...points.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1).map(([, , z]) => z));
    assert.ok(height(0, 8, 0, 16) > 3);
    assert.ok(height(-2, 10, 16, 34) > 5);
    const narrow = height(39, 44, 0, 32);
    assert.ok(narrow > 0 && narrow < 3, '窄栈桥只摆放小件货物');
    assert.ok(height(-28, -20, 51, 59) > 9);
});

test('无港口的城市不分配港口渲染资源', () => {
    assert.deepEqual(render(), { points: [], ripples: [], allocations: 0 });
});

test('港池平静区随栈桥朝向和防波堤范围变化，空岸不绘制港池', () => {
    const piers = [4, 28].map((x) => ({ kind: 'pier', poly: [x, 0, x, 32, x + 8, 32, x + 8, 0] }));
    const mole = { kind: 'mole', poly: [-30, 0, -30, 47, -27, 47, -27, 0] };
    assert.equal(CityHarbor.basin([mole]), null);
    assert.deepEqual({ ...CityHarbor.basin(piers) }, { cx: 20, cy: 0, dx: 0, dy: 1, reach: 32, span: 12 });
    assert.deepEqual({ ...CityHarbor.basin([...piers, mole]) }, { cx: 20, cy: 0, dx: 0, dy: 1, reach: 47, span: 50 });
});

test('大型商港的信号楼来自同一套平面与立体构件，栈桥入口保留净空', () => {
    const piers = [0, 24, 48].map((x) => ({ kind: 'pier', poly: [x, 0, x, 32, x + 8, 32, x + 8, 0] }));
    const quay = { kind: 'quay', poly: [-34, -14, -24, -14, -24, 0, -34, 0] };
    const busy = {
        docks: [quay, ...piers, { kind: 'quay', poly: [-1, -14, 9, -14, 9, 0, -1, 0] }],
        params: { axes: { culture: 'west', material: 'stone' }, tradition: 'west', quayKind: 'quay', seed: 34 },
        lights: new Float32Array(),
        boats: Float32Array.of(-60, 40, 0, 14, 4.5, COASTER),
        landscape: { geo: { port: 'deep', fishery: 6 } }
    };
    const { points } = render(busy);
    assert.ok(points.some(([x, y, z]) => x < -24 && x > -34 && y < 0 && z > 14));
    assert.ok(!points.some(([x, y, z]) => x >= -1 && x <= 9 && y < -1 && z > 1.5));
    context.Path2D = class {
        xy = [];
        moveTo(x, y) {
            this.xy.push([x, y]);
        }
        lineTo(x, y) {
            this.xy.push([x, y]);
        }
        closePath() {}
    };
    const vertices = [];
    const ctx = {
        save() {},
        restore() {},
        fill(path) {
            if (this.fillStyle.length === 7) vertices.push(...path.xy);
        },
        stroke() {}
    };
    const paint = CityHarbor.deckPlan(busy);
    paint(ctx, 0.1);
    assert.equal(vertices.length, 0);
    paint(ctx, 1);
    const projected = new Set(points.map(([x, y]) => [x.toFixed(3), y.toFixed(3)].join('/')));
    assert.ok(vertices.some(([x, y]) => x < -24 && x > -34 && y < 0));
    assert.ok(
        vertices.every(([x, y]) => projected.has([Math.fround(x).toFixed(3), Math.fround(y).toFixed(3)].join('/')))
    );
});

test('泊船两舷贴水纹，防波堤外侧有碎浪，平面与立体的落点相同', () => {
    const layout = {
        boats: Float32Array.of(16, 13, 0, 15, 4, COASTER),
        docks: [
            { kind: 'pier', poly: [4, 0, 4, 32, 12, 32, 12, 0] },
            { kind: 'mole', poly: [-30, 0, -30, 47, -27, 47, -27, 0] }
        ]
    };
    const { ripples } = render(layout);
    const waves = ripples.filter(([x]) => x < 0);
    assert.ok(waves.length > 12 && waves.every(([x]) => x < -30));
    const hull = ripples.filter(([x]) => x > 0);
    assert.ok(hull.some(([, y]) => y < 12) && hull.some(([, y]) => y > 14));
    assert.ok(hull.every(([x, y]) => Math.abs(x - 16) < 9 && Math.abs(y - 13) < 4));
    context.Path2D = class {
        path = [];
        moveTo(x, y) {
            this.path.push([x, y]);
        }
        lineTo(x, y) {
            this.path.push([x, y]);
        }
        closePath() {}
    };
    const flat = [];
    const ctx = {
        save() {},
        restore() {},
        fill(path) {
            flat.push(...path.path);
        }
    };
    const water = CityHarbor.waterPlan(layout);
    water(ctx, 0.1);
    assert.equal(flat.length, 0);
    water(ctx, 1);
    const key = ([x, y]) => [Math.fround(x), Math.fround(y)].join('/');
    assert.deepEqual(flat.map(key).sort(), ripples.map(key).sort());
});
