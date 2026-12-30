'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

class Path2D {
    points = [];
    moveTo(x, y) {
        this.points.push([x, y]);
    }
    lineTo(x, y) {
        this.points.push([x, y]);
    }
    addPath(path) {
        this.points.push(...path.points);
    }
    closePath() {}
}
const g = vm.createContext({ Path2D, Float32Array, cityProjectionGLSL: '' });
g.self = g;
for (const file of [
    'terrain-architecture',
    'terrain-settlements',
    'city-regional',
    'city-buildings',
    '../town/town-view'
]) {
    const name = path.resolve(__dirname, '../site/engine/app', file + '.js');
    vm.runInContext(fs.readFileSync(name, 'utf8'), g, { filename: name });
}
const { CityBuildings, CityRegional, TownView } = vm.runInContext('({CityBuildings, CityRegional, TownView})', g);

function town(layer, seed = 3408581843) {
    const cave = layer === 'cave',
        sealed = layer === 'sealed';
    const d = {
        id: 0,
        parts: Float32Array.of(0, 0, 0, 16, 7, 15, 8, 0),
        partH: [2],
        partRoof: [1],
        partAxis: [1],
        partBld: [0],
        partTone: [0],
        doors: Float32Array.of(0, 4, 0, 1.6),
        stalls: [],
        trees: [],
        lotOff: [],
        yardKind: [],
        walls: [],
        lanes: []
    };
    return {
        deep: { cave, sealed, shells: [] },
        params: { seed, axes: { culture: 'west', material: 'stone' }, tradition: cave ? 'dwarven' : 'astral' },
        landscape: { deep: cave ? '地热洞' : sealed ? '深海平原' : '珊瑚礁', zone: 'temperate', cover: 'forest' },
        blocks: [{ id: 0, kind: 0, housingRoofs: { parts: d.parts, tone: d.partTone } }],
        cityDetails: [d]
    };
}

// Record the two buffers read by the instanced draw, including the actual
// winding and frontage after the worker's axis has been resolved.
function uploads(sk, ground = () => 0) {
    let buffer, vertices;
    const out = [];
    const gl = {
        ARRAY_BUFFER: 1,
        ELEMENT_ARRAY_BUFFER: 2,
        createBuffer: () => ({}),
        createVertexArray: () => ({}),
        bindVertexArray() {},
        enableVertexAttribArray() {},
        vertexAttribDivisor() {},
        getUniformLocation() {},
        bindBuffer(_, value) {
            buffer = value;
        },
        bufferData(_, data) {
            buffer.data = data;
        },
        vertexAttribPointer(i, size, type, norm, stride) {
            if (!i) vertices = buffer.data;
            if (i === 1) {
                const data = buffer.data,
                    n = stride / data.BYTES_PER_ELEMENT;
                for (let j = 0; j < data.length; j += n) out.push({ vertices, lot: data.slice(j, j + n) });
            }
        }
    };
    new CityBuildings(gl, () => ({}), sk, undefined, undefined, ground);
    return out;
}

test('深层住宅沿地块长轴落位，城图屋片、远景底色和实例共享同一选材和轮廓', () => {
    for (const layer of ['cave', 'sealed', 'reef']) {
        const sk = town(layer),
            d = sk.cityDetails[0];
        const flat = TownView.createRenderer({ getContext() {} });
        flat.sk = sk;
        flat.housing = CityRegional.housing(sk);
        flat.palette = flat.housing.roofs.map((c) => '#' + c.toString(16).padStart(6, '0'));
        flat.addDetail(d);
        const { vertices, lot } = uploads(sk)[0];
        assert.ok(lot[22] > 0);
        const projected = [];
        for (let i = 0; i < vertices.length; i += 4) {
            const u = vertices[i],
                v = vertices[i + 1];
            assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
            const at = (j) =>
                (lot[j] * (1 - u) + lot[j + 2] * u) * (1 - v) + (lot[j + 6] * (1 - u) + lot[j + 4] * u) * v;
            projected.push([at(0), at(1)]);
        }
        const mass = flat.massPaths(sk);
        const index = mass.findIndex((p) => p.points.length);
        const rgb = Array.from(lot.slice(12, 15), (v) =>
            Math.round(v * 255)
                .toString(16)
                .padStart(2, '0')
        ).join('');
        assert.equal(flat.palette[index], '#' + rgb);
        const block = flat.blocks.get(0);
        assert.ok([...block.roofs.keys()].some((k) => k.startsWith('#' + rgb + '|')));
        for (const p of [block.outline, ...block.roofs.values()]) {
            assert.ok(p.points.length >= 3);
            for (const [x, y] of p.points) assert.ok(projected.some(([a, b]) => Math.hypot(x - a, y - b) < 1e-4));
        }
        flat.addDetail(d, true);
        const base = flat.blocks.get(0);
        assert.deepEqual(base.outline.points, block.outline.points);
        assert.equal(base.roofs.size, 0);
    }
});

test('各类深层民居有多种实心剖面，地方石材、用途和街坊种子有效，几何限于原地块', () => {
    const shapes = new Set();
    for (const layer of ['cave', 'sealed', 'reef']) {
        const profiles = new Set();
        function settle(seed) {
            const sk = town(layer, seed),
                d = sk.cityDetails[0],
                h = CityRegional.housing(sk);
            const rows = [];
            for (let i = 0; i < 48; i++) {
                sk.blocks[i] = { id: i, kind: 0 };
                d.parts[3] = i % 2 ? 9 : 16;
                d.parts[5] = d.parts[3] - 1;
                d.partH[0] = 1 + (i % 4);
                d.partTone[0] = i % 6;
                const part = h.part(i, d, 0);
                profiles.add(part.shape);
                rows.push([part.shape, part.wall, part.roof]);
            }
            return rows;
        }
        const original = settle(401);
        assert.deepEqual(original, settle(401));
        assert.notDeepEqual(original, settle(509));
        assert.ok(profiles.size >= 3 && new Set(original.map((v) => v[1])).size >= 4);
        for (const shape of profiles) {
            const { vertices, indices } = CityBuildings.profile(shape);
            assert.ok(indices.length / 3 <= 118);
            for (let i = 0; i < vertices.length; i += 4) {
                assert.ok(vertices[i] >= 0 && vertices[i] <= 1 && vertices[i + 1] >= 0 && vertices[i + 1] <= 1);
                assert.notEqual(vertices[i + 3], 44, '水晶簇不能成为普通民居构件');
            }
            shapes.add(JSON.stringify(vertices.filter((_, i) => i % 4 !== 3)));
        }
        const sk = town(layer),
            d = sk.cityDetails[0],
            living = CityRegional.housing(sk).part(0, d, 0);
        sk.landscape.deep = layer === 'cave' ? '菌田' : '海藻林';
        const builders = CityRegional.housing(sk);
        assert.notEqual(living.roof, builders.part(0, d, 0).roof);
        d.parts[3] = 9;
        d.parts[5] = 8;
        d.partH[0] = 3;
        sk.blocks[0].kind = 2;
        const hall = builders.part(0, d, 0);
        sk.blocks[0].role = 'granary';
        const store = builders.part(0, d, 0);
        assert.notEqual(hall.shape, store.shape);
    }
    assert.ok(shapes.size >= 9);
});

test('陡坡檐下留空，密闭住房受真实穹顶约束，专用街区不重复生成住房', () => {
    const sk = town('cave'),
        d = sk.cityDetails[0];
    d.partH[0] = 1;
    const ground = (x, y) => y * 0.5;
    const [{ lot }] = uploads(sk, ground);
    assert.ok(Math.abs(lot[11] - (8 - 31 / 8)) < 1e-5);
    const sealed = town('sealed'),
        h = sealed.cityDetails[0];
    h.partH[0] = 9;
    const shell = { x: 4, y: 8, r: 23 };
    sealed.deep.shells.push(shell);
    const [{ lot: p, vertices }] = uploads(sealed);
    for (let i = 0; i < vertices.length; i += 4) {
        const u = vertices[i],
            v = vertices[i + 1],
            z = vertices[i + 2];
        const at = (j) => (p[j] * (1 - u) + p[j + 2] * u) * (1 - v) + (p[j + 6] * (1 - u) + p[j + 4] * u) * v;
        const roof = 0.32 + 0.56 * Math.sqrt(shell.r ** 2 - (at(0) - shell.x) ** 2 - (at(1) - shell.y) ** 2);
        assert.ok(p[9] + Math.max(0, z) * p[10] < roof);
    }
    sk.blocks[0] = {
        kind: 2,
        courtFrame: { x: 10, y: 20, angle: 0 },
        wonderQuarter: 'deep-vault',
        civicAssembly: { parts: [{ id: 'hall', u: 0, v: 0, width: 8, depth: 8 }] }
    };
    d.partTone = [];
    assert.equal(uploads(sk).length, 0);
});
