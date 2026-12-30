'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
const script = (file) => fs.readFileSync(path.join(__dirname, '../site/engine', file), 'utf8');
for (const name of [
    'rng',
    'geom',
    'archipelago-shelf',
    'river-frontage',
    'landform',
    'capital-estate',
    'rural',
    'skeleton'
]) {
    vm.runInContext(script('town/' + name + '.js'), town, { filename: name + '.js' });
}

const half = 820;
function landscape(cave, fields, blocks = [], roads = [], defenses = []) {
    const site = {
        half,
        fine: { deep: { cave, sealed: false, ...fields } },
        fbil: (layer, x, y) => (typeof layer === 'function' ? layer(x, y) : layer),
        wet: (x, y, r) => Math.abs(y - 310) < r + 8
    };
    const { colonies } = town.deepLandscape(site, blocks, roads, { tone: [] }, 362986652, [], defenses);
    const result = [];
    for (let i = 0; i < colonies.length; i += 4) result.push(Array.from(colonies.subarray(i, i + 4)));
    return result;
}

test('洞穴晶簇沿矿化岩脊出现，海底的礁缘、台顶与低地各有群落', () => {
    const fields = {
        ridge: (x) => (x < 0 ? 235 : 0),
        food: (x) => (x < 0 ? 30 : 240),
        glow: (x, y) => (y < 0 ? 240 : 0)
    };
    const forms = (points, at) => new Set(points.filter(([x, y]) => at(x, y)).map((p) => Math.floor(p[3] / 6)));
    const cave = landscape(true, fields);
    assert.deepEqual(
        forms(cave, (x, y) => x < -20 && y < 0),
        new Set([1, 5])
    );
    assert.deepEqual(
        forms(cave, (x, y) => x < -20 && y > 0),
        new Set([0])
    );
    assert.deepEqual(
        forms(cave, (x) => x > 20),
        new Set([2, 3, 4])
    );
    const sea = landscape(false, fields);
    assert.deepEqual(
        forms(sea, (x) => Math.abs(x) < 13),
        new Set([5])
    );
    assert.deepEqual(
        forms(sea, (x, y) => x < -20 && y < 0),
        new Set([1])
    );
    assert.deepEqual(
        forms(sea, (x) => x > 20),
        new Set([2, 4])
    );
});

test('城郊尺寸和密度渐退，窄地块、转弯后的路段和墙体保持净空，远处不漂移', () => {
    const poly = town.box(12, 36, Math.cos(0.71), Math.sin(0.71), 388, 2);
    const plot = { ring: poly, bounds: town.bbox(poly), mode: 'urban' };
    const roads = [{ pts: Float32Array.of(-250, 0, -250, -250, 330, -250), w: 14 }];
    const walls = [[-310, 185, 370, 201, 11]];
    for (const cave of [true, false]) {
        const fields = { ridge: 180, glow: 225, food: 164 };
        const wild = landscape(cave, fields);
        const q = landscape(cave, fields, [{ poly }], roads, walls);
        assert.ok(wild.some(([x, y, r]) => !town.wonderClear([plot], x, y, x, y, r)));
        // 城旁新增的细株能填入街旁空地，净空大于可见半径。
        const verge = q.filter(([x, y]) => !town.wonderClear([plot], x, y, x, y, 14));
        assert.ok(verge.length > 10);
        assert.ok(verge.some((p) => p[2] < 5));
        const beyond = ([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > 520;
        assert.deepEqual(q.filter(beyond), wild.filter(beyond));
        const near = [],
            far = [];
        for (const [x, y, r] of q) {
            assert.ok(Math.abs(y - 310) >= r + 8);
            assert.ok(town.wonderClear([plot], x, y, x, y, r));
            assert.ok(town.distPtSeg(x, y, -250, 0, -250, -250) > r + 7);
            assert.ok(town.distPtSeg(x, y, -250, -250, 330, -250) > r + 7);
            assert.ok(town.distPtSeg(x, y, -310, 185, 370, 201) > r + 11);
            const pos = Math.max(Math.abs(x), Math.abs(y)) / half;
            if (pos > 0.47 && pos < 0.64) near.push(r);
            if (pos > 0.85) far.push(r);
            assert.ok(pos + r / half < 1);
        }
        const mean = (a) => a.reduce((s, r) => s + r, 0) / a.length;
        assert.ok(far.length > 0 && near.length > far.length * 2);
        assert.ok(mean(far) < mean(near) * 0.65);
    }
});

test('平面与三维共用深层材质，短晶簇和菌伞分开绘制', () => {
    const colors = new Set();
    const pen = new Proxy(
        {},
        {
            get: () => () => {},
            set: (_, key, value) => {
                if (key === 'fillStyle' || key === 'strokeStyle') colors.add(value);
                return true;
            }
        }
    );
    const ctx = vm.createContext({
        document: { createElement: () => ({ getContext: () => pen }) },
        Path2D: class {
            moveTo() {}
            lineTo() {}
        }
    });
    ctx.self = ctx;
    const scenery = vm.runInContext(script('app/city-scenery.js') + '\nCityScenery', ctx);
    vm.runInContext(
        script('town/town-view.js').replace('self.TownView = TownView;', 'self.colonyArt = colonyArt;'),
        ctx
    );
    for (const cave of [true, false])
        for (let index = 0; index < 36; index++) {
            colors.clear();
            const { color, form } = scenery.colonyStyle(cave, index);
            ctx.colonyArt(cave, index);
            assert.ok(colors.has('#' + color.toString(16).padStart(6, '0')));
            if (index >= 30) assert.equal(form, cave ? 'crystal' : 'antler');
        }
});
