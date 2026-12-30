'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ Math });
for (const file of ['core/noise-core', 'town/landmark-plan', 'town/landmark-sections', 'town/landmark-terrain']) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}
const { terrain, plan, seabed } = vm.runInContext(
    '({terrain:LandmarkTerrain, plan:LandmarkPlan, seabed:SeafloorPlan})',
    worker
);
const ids = ['sea-bluehole', 'sea-whalefall', 'sea-brine', 'sea-harp', 'sea-ribbons', 'sea-pumice', 'sea-snow'];

function survey(id, form, heading = Math.PI / 2) {
    const nf = 165,
        half = 1120,
        cf = (half * 2) / (nf - 1);
    const dem = new Float32Array(nf * nf);
    const depth = new Float32Array(nf * nf);
    const kind = new Uint8Array(nf * nf);
    const wd = new Float32Array(nf * nf).fill(half);
    const { site, tint } = terrain.sculpt(
        { dem, depth, kind, wd, nf, cf },
        { id, form, half, siteHalf: half, heading, seaHeading: 0 }
    );
    const { unit } = site;
    const at = (x, y) => (nf * nf - 1) / 2 + Math.round((x * unit) / cf) + nf * Math.round((y * unit) / cf);
    const bed = (x, y) => dem[at(x, y)] / unit;
    const parts = site.features.map(({ x, y, size, ...part }) => ({
        ...part,
        x: x / unit,
        y: y / unit,
        size: size / unit
    }));
    return { dem, bed, parts, at, tint, kind };
}

test('海底七景的海床与附着位置可复现，换种子同时改变地貌和群落', () => {
    for (const id of ids) {
        const form = plan.seed(362986652, id);
        const a = survey(id, form),
            b = survey(id, form),
            c = survey(id, plan.seed(822507608, id));
        assert.deepEqual(a.dem, b.dem, id);
        assert.deepEqual(a.parts, b.parts, id);
        assert.notDeepEqual(a.dem, c.dem, id);
        assert.notDeepEqual(a.parts, c.parts, id);
        assert.ok(
            a.parts.every((p) => Number.isFinite(p.x + p.y + p.angle + p.size) && p.size > 0),
            id
        );
    }
});

test('蓝穴有陡壁与开阔暗水，盐瀑只在卤水槽内落下，海沟两肩高于琴弦下方', () => {
    const hole = survey('sea-bluehole', 3089704306);
    assert.ok(hole.bed(0, 0) < hole.bed(8, 0) - 4);
    assert.ok(hole.parts.every((p) => Math.hypot(p.x, p.y) > 2.5));
    const salt = survey('sea-brine', 3836275825);
    const falls = salt.parts.filter((p) => p.type === 'brineFall');
    assert.ok(falls.length && falls.every((p) => salt.kind[salt.at(p.x, p.y)]));
    assert.ok(salt.kind.filter(Boolean).length < salt.kind.length * 0.12);
    const harp = survey('sea-harp', 2583555394);
    assert.ok(Math.min(harp.bed(-8, 0), harp.bed(8, 0)) > harp.bed(0, 0) + 1);
});

test('鲸落和光带共用模型与海床的锚点，浮石主礁位于上涌区，暗痕跟随鱼群', () => {
    const form = 4216997755;
    const { head, span, axis } = seabed.whale(form);
    const whale = survey('sea-whalefall', form);
    const worms = whale.parts.filter((p) => p.type === 'nautilus');
    assert.ok(worms.length && worms.every((p) => Math.abs(p.y - axis((p.x - head) / span)) < 3.1));
    const flow = survey('sea-ribbons', form);
    for (const p of seabed.saddle(form).rocks) assert.ok(flow.bed(p.x, p.y) > flow.bed(0, 0) + 1);
    const reef = survey('sea-pumice', 527843552);
    const largest = reef.parts.filter((p) => p.type === 'pumice').sort((a, b) => b.size - a.size)[0];
    assert.ok(Math.hypot(largest.x, largest.y) < 1.6);
    assert.ok(reef.bed(largest.x, largest.y) < reef.bed(8, 0));
    const snow = survey('sea-snow', 1354515235);
    const schools = snow.parts.filter((p) => p.type === 'nightShoal');
    assert.ok(schools.length && schools.every((p) => snow.tint[snow.at(p.x, p.y)] < 0.31));
    const rotated = survey('sea-snow', 1354515235, Math.PI);
    for (const p of schools) {
        const q = rotated.parts.find((o) => o.type === p.type && o.key === p.key);
        assert.ok(Math.hypot(q.x + p.y, q.y - p.x) < 1e-8);
        assert.ok(rotated.tint[rotated.at(q.x, q.y)] < 0.31);
    }
});

test('沉船礁床避开厅堂和入口，随底层岩向转折且在测区边缘归零', () => {
    const meta = {
        proto: 'sea-wrecks',
        size: { w: 309, d: 309 },
        compoundRadius: 300,
        worldSeed: 822507608,
        id: 'wreck'
    };
    const half = 1200;
    const nf = 301,
        cf = (half * 2) / (nf - 1);
    function survey(angle) {
        const data = () => new Uint8Array(nf * nf);
        const grid = {
            nf,
            cf,
            dem: new Float32Array(nf * nf),
            kind: data(),
            deep: {
                cs: Math.cos(angle),
                sn: Math.sin(angle),
                cave: false,
                glow: data(),
                ridge: data()
            }
        };
        const carve = terrain.rockBanks(grid, meta);
        for (let j = 0; j < nf; j++)
            for (let i = 0; i < nf; i++) {
                const x = i * cf - half,
                    y = j * cf - half;
                const k = j * nf + i;
                const edge = Math.min(1, (half - Math.max(Math.abs(x), Math.abs(y))) / 150);
                carve(k, y, x, x, y, edge);
                if (!edge || Math.max(Math.abs(x), Math.abs(y)) < 204 || Math.abs(y) < 12) {
                    assert.equal(grid.dem[k], 0);
                    assert.equal(grid.deep.ridge[k] + grid.deep.glow[k], 0);
                }
            }
        return grid;
    }
    const first = survey(0);
    assert.deepEqual(first.dem, survey(0).dem);
    assert.notDeepEqual(first.dem, survey(1).dem);
    assert.ok(first.dem.every(Number.isFinite));
    assert.ok(first.dem.some((z) => z > 46));
    const fringe = terrain.fringe(first, meta, 0, false).features;
    assert.ok(fringe.some((q) => q.type === 'gorgonian'));
    assert.ok(fringe.some((q) => q.type === 'reefMat'));
    for (const { x, y, size } of fringe) {
        assert.ok(Math.max(Math.abs(x), Math.abs(y)) > 204 + size);
        if (x > 0) assert.ok(Math.abs(y) > size + 11);
    }
});
