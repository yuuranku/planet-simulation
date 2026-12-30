'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class Plan {
    vertices = [];
    moveTo(x, y) {
        this.vertices.push([Math.fround(x), Math.fround(y)]);
    }
    lineTo(x, y) {
        this.moveTo(x, y);
    }
    closePath() {}
}

const context = vm.createContext({ Float32Array, Path2D: Plan, cityProjectionGLSL: '' });
for (const name of ['terrain-architecture', 'harbor-ships', 'city-harbor']) {
    const filename = path.join(__dirname, '../site/engine/app', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const CityHarbor = vm.runInContext('CityHarbor', context);

// 暮曜的岸台宽 4.7 米，栈桥从 6.8 米收窄至 4 米，渡艇靠在一侧。
function landing(seed = 2886605381) {
    return {
        params: { seed, tradition: 'arctic', axes: { culture: 'arctic', material: 'wood' }, quayKind: 'pier' },
        boats: Float32Array.of(4.5, 14, Math.PI / 2, 10.5, 3.24, 1),
        lights: new Float32Array(),
        docks: [
            ...Array.from({ length: 10 }, (_, i) => {
                const x = i * 10 - 50;
                return { kind: 'quay', poly: [x, 0, x + 10, 0, x + 10, 4.7, x, 4.7] };
            }),
            { kind: 'pier', poly: [-3.4, 0, -2, 22.4, 2, 22.4, 3.4, 0] }
        ]
    };
}

function mesh(sk, port, shadow = false) {
    let data;
    let start = 0;
    const commands = [];
    const gl = {
        createVertexArray() {},
        createBuffer() {},
        bindVertexArray() {},
        bindBuffer() {},
        enableVertexAttribArray() {},
        vertexAttribPointer() {},
        getUniformLocation() {
            return {};
        },
        uniform1i(_, value) {
            commands.push(value);
        },
        drawArrays(_, first, count) {
            start = first * 6;
            assert.equal(start + count * 6, data.length);
        },
        bufferData(_, vertices) {
            data = vertices;
        }
    };
    const harbor = new CityHarbor(gl, () => ({}), sk, port);
    if (shadow) {
        harbor.draw({ bind() {} }, true);
        assert.deepEqual(commands, [1]);
    }
    const points = [];
    for (let i = start; i < data.length; i += 6) {
        if (data[i + 5] >= 0) points.push([data[i], data[i + 1], data[i + 2]]);
    }
    return points;
}

test('小根港船位与通道不动，栈桥末端亮灯，沿岸吊架和木材束只占临水一侧', () => {
    const sk = landing();
    const original = structuredClone(sk);
    const points = mesh(sk, 'root');
    assert.deepEqual(sk, original);
    assert.ok(points.flat().every(Number.isFinite));
    const bank = points.filter(([x]) => Math.abs(x) > 10);
    assert.ok(bank.some(([, , z]) => z > 6));
    assert.ok(bank.some(([, , z]) => z > 0.3 && z < 1.5));
    assert.ok(bank.every(([, y, z]) => y > 2.4 && y < 4.7 && z >= 0.139));
    const pier = points.filter(([x]) => Math.abs(x) < 2.5);
    assert.ok(pier.some(([, y, z]) => y > 16 && z > 9));
    assert.ok(pier.every(([x, y, z]) => y > 4.7 && y < 22.4 && (z > 3.5 || Math.abs(x) > 0.44)));
    const vessel = (p) => p.filter(([x, y]) => x > 2.7 && x < 6.3 && y > 8 && y < 20);
    assert.ok(vessel(points).length > 0);
    assert.deepEqual(vessel(points), vessel(mesh(sk)));
    assert.deepEqual(mesh(sk), mesh(sk, 'strait'));
    assert.deepEqual(points, mesh(landing(), 'root'));
    assert.notDeepEqual(points, mesh(landing(sk.params.seed + 1), 'root'));
});

test('根港图纸与立体港具共用坐标，窄断台放不下吊架时保持净空', () => {
    const sk = landing();
    sk.docks.push({ kind: 'quay', poly: [60, 0, 70, 0, 63, 4.7, 60, 4.7] });
    const relief = mesh(sk, 'root');
    const projected = new Set(relief.map(([x, y]) => [x, y].join(',')));
    const plan = [];
    CityHarbor.deckPlan(sk, 'root')(
        {
            save() {},
            restore() {},
            fill(shape) {
                if (this.fillStyle.length === 7) plan.push(...shape.vertices);
            },
            stroke() {}
        },
        3
    );
    assert.ok(plan.some(([x]) => x < -12));
    assert.ok(plan.some(([, y]) => y > 17));
    assert.ok(plan.every((point) => projected.has(point.join(','))));
    assert.ok(relief.every(([x]) => x < 60));
});

test('大根港只设一处引航灯，其余栈桥保留装卸空间', () => {
    const sk = landing();
    sk.boats = new Float32Array();
    sk.docks = [0, 34, 68].map((x) => ({ kind: 'pier', poly: [x, 0, x, 42, x + 8, 42, x + 8, 0] }));
    const points = mesh(sk, 'root');
    assert.ok(points.some(([x, y, z]) => x < 8 && y > 34 && z > 9));
    assert.ok(points.some(([x, y, z]) => x < 8 && y > 24 && y < 34 && z > 6));
    assert.ok(points.some(([x, , z]) => x >= 34 && z > 3));
    assert.ok(points.every(([x, , z]) => x < 8 || z < 9));
});

test('门架跨过桥面，通道保持畅通，港具投影不重复绘制船体和水纹', () => {
    const sk = landing();
    const shadow = mesh(sk, 'root', true);
    const dry = mesh({ ...sk, boats: new Float32Array() }, 'root');
    assert.deepEqual(shadow, dry);
    const bridge = shadow.filter(([, y]) => y > 18);
    for (const side of [-1, 1]) {
        assert.ok(bridge.some(([x, , z]) => x * side > 1 && Math.abs(z - 0.14) < 0.001));
    }
    assert.ok(bridge.every(([x, , z]) => Math.abs(x) < 2 && (Math.abs(x) > 0.9 || z > 4)));
    assert.ok(bridge.some(([x, , z]) => Math.abs(x) < 0.5 && z > 6));
});

test('根港取景只拉近小港，母树、其他港口和大城保留各自的取景范围', () => {
    const sceneContext = vm.createContext({ terrainProjection: '', terrainInkGLSL: '' });
    const filename = path.join(__dirname, '../site/engine/app/city-scene.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), sceneContext, { filename });
    const CityScene = vm.runInContext('CityScene', sceneContext);
    const focus = (port, radius, stem) => {
        const city = { kind: 'city' };
        const sk = {
            ...landing(),
            blocks: [{ bbox: [-radius, -radius, radius, 0] }],
            terrainImage: { buttress: { stem } },
            sitePlan: { kind: 'city', cx: 0, cy: -radius }
        };
        const scene = Object.assign(Object.create(CityScene.prototype), {
            m: { detail: { selected: city, site: city }, vw: 1042, vh: 872, drawDynamic() {} },
            r: { sk, wonderInput: { ancientPort: port } },
            area: { cx: 0, cy: -radius / 2, width: 2 * radius, height: radius + 22.4 },
            pose: { cos: 1, sin: 0, tiltCos: 0.6, tiltSin: 0.8, lift: 1, focal: 2441.6 },
            rawHeight: () => 0,
            smoothBase: () => 0
        });
        scene.focus(undefined, true);
        return scene.scale;
    };
    assert.ok(focus('root', 73) > focus('strait', 73));
    assert.equal(focus('root', 600), focus('strait', 600));
    assert.ok(focus('root', 73, { cx: 2150, cy: 620 }) < 0.3);
});
