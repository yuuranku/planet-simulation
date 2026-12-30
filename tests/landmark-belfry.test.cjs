'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const g = vm.createContext({ Math });
g.self = g.window = g;
for (const part of [
    'core/noise-core',
    'town/landmark-plan',
    'town/landmark-sections',
    'town/landmark-terrain',
    ...[
        'parts',
        'relief',
        'halls',
        'docks',
        'arcana',
        'ruins',
        'depths',
        'underways',
        'reefs',
        'derelicts',
        'sea-courts',
        'buildings',
        'districts',
        'kits'
    ].map((name) => 'app/landmark-' + name)
]) {
    const filename = path.join(__dirname, '../site/engine', part + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), g, { filename });
}
const kit = g.LandmarkKits;
const plan = vm.runInContext('LandmarkPlan', g);

const terrain = vm.runInContext('LandmarkTerrain', g);
const id = 'magic-belfry';
function ground(form, angle, slope) {
    const nf = 241,
        half = 1440,
        cf = (2 * half) / (nf - 1);
    const dem = Float32Array.from({ length: nf * nf }, (_, i) => 300 + slope * ((i % nf) * cf - half));
    const depth = new Float32Array(nf * nf),
        kind = new Uint8Array(nf * nf),
        wd = new Float32Array(nf * nf).fill(half);
    const { site } = terrain.sculpt(
        { nf, cf, dem, depth, kind, wd },
        { id, half, form, siteHalf: 1120, heading: angle + Math.PI / 2, seaHeading: 0 }
    );
    const c = Math.cos(angle),
        s = Math.sin(angle);
    return ([x, y]) => {
        const u = (half + site.unit * (x * c - y * s)) / cf,
            v = (half + site.unit * (x * s + y * c)) / cf;
        const k = Math.floor(v) * nf + Math.floor(u),
            du = u % 1,
            dv = v % 1;
        const row = (i) => dem[i] * (1 - du) + dem[i + 1] * du;
        return (row(k) * (1 - dv) + row(k + nf) * dv - 300) / site.unit;
    };
}

const sample = plan.seed(362986652, 'n_3891ec');
const bedrock = 0x514c43;

test('倒悬山钟的拱脊沿周向合缝，两端成面，所有边都有反向邻面', () => {
    for (const fine of [false, true]) {
        const vertices = new Map();
        const edges = new Set();
        const index = (p) => {
            const key = p.join('/');
            if (!vertices.has(key)) vertices.set(key, vertices.size);
            return vertices.get(key);
        };
        // Sample the coarse atlas model and the detailed relief from their actual cache entries.
        for (const [ink, a, b, c] of kit.model(id, fine, sample, fine)) {
            if (ink !== bedrock) continue;
            const ring = [index(a), index(b), index(c)];
            for (let i = 0; i < 3; i++) {
                const u = ring[i],
                    v = ring[(i + 1) % 3];
                assert.notEqual(u, v);
                assert.ok(!edges.has(u + '/' + v));
                edges.add(u + '/' + v);
            }
        }
        assert.ok(vertices.size > 100);
        for (const e of edges) {
            const [u, v] = e.split('/');
            assert.ok(edges.has(v + '/' + u));
        }
    }
});

test('倒悬山钟两岸封口随崖脊入岩，钟槌与谷底分离', () => {
    for (const [form, angle, slope] of [
        [sample, 0, 0],
        [1, 1.37, 0.21],
        [923, 2.12, -0.16],
        [14413, 4.2, 0.12]
    ]) {
        const land = ground(form, angle, slope);
        const { abutment } = plan.chasm(form);
        const onRim = ([x, y]) => Math.abs(x - abutment(Math.sign(x), y).x) < 1e-7;
        for (const fine of [false, true]) {
            const banks = new Set();
            let gap = Infinity;
            for (const [ink, a, b, c] of kit.model(id, fine, form, fine)) {
                if (ink === 0x966033) {
                    for (const p of [a, b, c]) gap = Math.min(gap, p[2] - land(p));
                }
                if (ink !== bedrock || !onRim(a) || !onRim(b) || !onRim(c)) continue;
                banks.add(Math.sign(a[0]));
                const center = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3);
                for (const p of [a, b, c, center]) assert.ok(p[2] < land(p), '露出桥端 ' + form);
            }
            assert.equal(banks.size, 2);
            assert.ok(Number.isFinite(gap) && gap > 1);
        }
    }
});

test('倒悬山钟顶端遇到深岩缝也能嵌入拱底', () => {
    const form = 150617174;
    const top = plan.chasm(form).arch - 1.03;
    for (const fine of [false, true]) {
        const mesh = kit.model(id, fine, form, fine);
        // Trace a vertical ray through the outside of the bell's top rim.
        const rim = ([x, y, z]) => x > 0.1 && y === 0 && Math.abs(z - top) < 1e-7;
        const face = mesh.find(([ink, a, b, c]) => ink === 0x373739 && [a, b, c].some(rim));
        const [x, y, z] = face.slice(1).find(rim);
        const area = (a, b) => (a[0] - x) * (b[1] - y) - (a[1] - y) * (b[0] - x);
        let bottom = Infinity;
        for (const [ink, a, b, c] of mesh) {
            if (ink !== bedrock) continue;
            const u = area(b, c),
                v = area(c, a),
                w = area(a, b);
            if (Math.min(u, v, w) < 0 && Math.max(u, v, w) > 0) continue;
            if (u + v + w === 0) continue;
            bottom = Math.min(bottom, (u * a[2] + v * b[2] + w * c[2]) / (u + v + w));
        }
        assert.ok(bottom < z);
    }
});
