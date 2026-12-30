'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-view.js'), 'utf8');
const element = () => ({
    style: {},
    value: '100',
    nextElementSibling: {},
    addEventListener() {},
    setAttribute() {},
    remove() {}
});
function scene() {
    const nodes = {};
    const context = vm.createContext({
        document: {
            getElementById: (id) => (nodes[id] ||= element()),
            createElement: element,
            addEventListener() {}
        },
        console,
        clearTimeout,
        cancelAnimationFrame() {}
    });
    vm.runInContext(src, context);
    const map = {
        W: 500,
        H: 250,
        vw: 920,
        vh: 640,
        view: { s: 12, x: 460 - 12 * 500, y: 320 - 12 * 125 },
        cv: { ...element(), parentElement: { classList: { remove() {} } } },
        d: {},
        app: { topic: () => 'terrain', toast() {}, onHover() {} },
        fitScale: () => 1.84,
        draw() {},
        drawDynamic() {},
        clearMotionPreview() {}
    };
    const view = new context.TerrainView(map, false);
    const pixels = new Uint16Array(map.W * map.H);
    for (let y = 0; y < map.H; y++)
        for (let x = 0; x < map.W; x++)
            pixels[y * map.W + x] =
                16384 + Math.round(2500 + 1200 * Math.cos((x * 2 * Math.PI) / 100) + 480 * Math.sin(y * 0.06));
    view.field = { pixels, w: map.W, h: map.H, left: 0, right: map.W, top: 0, bottom: map.H };
    return { view, map, context };
}

test('terrain: perspective picking and pointer-anchored zoom across the longitude seam', () => {
    for (const pitch of [0, 45, 65])
        for (const yaw of [-170, 0, 32, 90]) {
            const { view, map } = scene();
            view.orient(yaw, pitch);
            for (const [u, v] of [
                [80, 90],
                [460, 320],
                [805, 513]
            ]) {
                const [x, y] = view.pick(u, v);
                view.pose = view.camera();
                const [sx, sy] = view.project(x, y);
                assert.ok(Math.hypot(sx - u, sy - v) < 0.01);
                view.place(x, y, u, v, map.view.s * 1.2);
                view.pose = view.camera();
                const [tx, ty] = view.project(x, y);
                assert.ok(Math.hypot(tx - u, ty - v) < 0.01);
            }
        }
});
test('terrain: first visible ridge wins over the far plain', () => {
    const { view } = scene();
    view.field.pixels.fill(16384);
    for (let y = 130; y < 134; y++) view.field.pixels.fill(16384 + 7200, y * 500, (y + 1) * 500);
    view.orient(0, 60);
    const [x, y] = view.pick(460, 320);
    assert.ok(Math.abs(x - 500) < 0.001 && y > 133 && y < 135);
});
test('terrain: closing during elevation transfer cannot reactivate a stale world', async () => {
    const { map, view } = scene();
    let reply,
        disposed = 0;
    map.app.call = () =>
        new Promise((resolve) => {
            reply = resolve;
        });
    // Exercise the generated script with the renderer factory in its own global scope.
    const context = vm.createContext({
        document: { getElementById: element, createElement: element, addEventListener() {} },
        createTerrainSurface: () => ({
            dispose() {
                disposed++;
            },
            upload() {
                assert.fail('late upload');
            }
        }),
        console,
        clearTimeout,
        cancelAnimationFrame() {}
    });
    vm.runInContext(src, context);
    const live = new context.TerrainView(map, false);
    const pending = live.start();
    live.stop();
    reply({ data: { fullW: 500, fullH: 250, full: view.field.pixels } });
    await pending;
    assert.equal(disposed, 1);
    assert.equal(live.active, false);
});

test('terrain: magic labels keep wrapped world anchors and a screen-space offset', () => {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/magic-map.js'), 'utf8'), context);
    const flat = [], raised = [];
    const ctx = {
        save() {}, restore() {}, strokeText() {},
        measureText: () => ({ width: 12 }),
        fillText: (text, x, y) => flat.push([text, x, y])
    };
    const magic = { schools: [], sites: [{ x: 10, y: 60, proto: 'magic-null' }], nodes: [], storms: [] };
    const args = [ctx, { W: 500, H: 250, magic }, { x: -950, y: -30, s: 2 }, 300, 180, 2, { labels: true }, 0];
    context.MagicMap.draw(...args, raised);
    assert.equal(flat.length, 0);
    assert.equal(raised.length, 1);
    assert.deepEqual({ ...raised[0] }, { gx: 510, gy: 60, offset: 14, text: '禁魔区' });
    context.MagicMap.draw(...args);
    assert.deepEqual(flat, [['禁魔区', 70, 76]]);
});

function settlementScene() {
    const { view, map, context } = scene();
    for (const script of ['terrain-architecture', 'terrain-settlements']) {
        const source = fs.readFileSync(path.join(__dirname, '../site/engine/app', script + '.js'), 'utf8');
        vm.runInContext(source, context);
    }
    // Exercise the real lattice sampler without creating any GL resources.
    const towns = vm.runInContext('Object.create(TerrainSettlements.prototype)', context);
    towns.setGrid({ left: 450.5, top: 75.5, right: 550.5, bottom: 175.5 }, 100, 100);
    view.surface = { towns };
    view.field.pixels.fill(16384);
    map.zoomRel = () => map.view.s / map.fitScale();
    const aim = (yaw, pitch) => {
        view.orient(yaw, pitch);
        view.pose = view.camera();
    };
    const city = { tradition: 'east', rank: 2, variant: 0, port: false };
    return { view, towns, aim, city, map, context };
}

test('terrain: giant sites and the mother tree keep their physical scale independently of their area of influence', () => {
    const { view, aim, map, context } = settlementScene();
    for (const file of ['data/naturals', 'town/landmark-terrain'])
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine', file + '.js'), 'utf8'), context);
    context.LandmarkKits = { seed: () => 42, height: () => 10, treeCrown: () => 'broad' };
    map.d.cfg = { seed: 141704712 };
    map.kmPerGrid = 18.48;
    view.models.checked = true;
    const site = { id: 'isle', x: 0, y: 125, metrics: { radius: 580 / map.kmPerGrid, spanKm: 1160 } };
    const tree = { ...site, proto: 'magic-worldtree', metrics: { radius: 45 } };
    // A user's icon scale can enlarge a chart symbol, never the land beneath it.
    view.surface.mods = { scale: (kind) => (kind === 'icons' ? 4 : 1), iconHeight: () => undefined };
    for (const zoom of [1, 4, 10, 72, 144]) {
        map.view.s = zoom * map.fitScale();
        map.view.x = map.vw / 2 - map.W * map.view.s;
        map.view.y = map.vh / 2 - site.y * map.view.s;
        aim(0, 45);
        const crown = view.landform(tree);
        // 切换点取决于投影尺寸。同一缩放下，大树可能已可分辨，岛上的林地仍然只需标记。
        if ((2049.4 * view.pose.scale) / (map.kmPerGrid * 1000) < 2) assert.equal(crown, null);
        else assert.ok(Math.abs((crown.radius * map.kmPerGrid * 1000) / view.pose.scale - 2049.4) < 1e-8);
        for (const proto of ['magic-amber', 'magic-tortoise', 'magic-skywater', 'magic-veil', 'magic-tidewall', 'magic-belfry']) {
            const model = view.landform({ ...site, proto });
            if ((132 * 9.6 * view.pose.scale) / (map.kmPerGrid * 1000) < 2) assert.equal(model, null, proto);
            else {
                assert.ok(Math.abs((model.unit * 1000 * map.kmPerGrid) / view.pose.scale - 132) < 1e-8, proto);
                assert.ok(Math.abs(model.radius - model.unit * 9.6) < 1e-8, proto);
            }
        }
        assert.equal(view.landform({ ...site, proto: 'magic-ringsea' }), null);
    }
});

test('terrain: measured monuments use their survey footprint, including foreshortening', () => {
    const { view, map, aim, context } = settlementScene();
    view.models.checked = true;
    map.kmPerGrid = 1;
    map.d.cfg = { seed: 141704712 };
    context.LandmarkKits = { seed: () => 42, height: () => 10 };
    context.LandmarkBuildings = { condition: () => 'whole' };
    context.LandmarkDistricts = {
        has: (id) => id === 'district',
        draft: (id, seed, size) => size,
        plotSpan: 20.6
    };
    const w = { id: 'w', proto: 'tower', x: 0, y: 125, culture: 'east', now: 'whole' };
    aim(0, 45);
    assert.equal(view.wonder({ ...w, size: { w: 0, d: 0, h: 0 } }), null);
    for (const proto of ['tower', 'district']) {
        const building = { ...w, proto, size: { w: 1200, d: 600, h: 130 } };
        assert.ok(Math.abs(view.wonder(building).radius / view.pose.scale - 0.6) < 1e-8);
        const near = view.wonder({ ...building, y: 135 });
        const far = view.wonder({ ...building, y: 115 });
        assert.equal(near.unit, far.unit);
        assert.ok(near.radius > far.radius);
    }
});

test('terrain: city foundations follow both triangles of the current relief mesh across the seam', () => {
    const { view, towns, aim, city } = settlementScene();
    aim(0, 0);
    // The coarse mesh spans four DEM columns and two rows. Its four corners are not coplanar.
    towns.setGrid({ left: 458.5, top: 104.5, right: 538.5, bottom: 144.5 }, 20, 20);
    const { pixels, w } = view.field;
    pixels[124 * w + 498] += 100;
    pixels[124 * w + 2] += 300;
    pixels[126 * w + 498] += 500;
    pixels[126 * w + 2] += 1100;
    for (const [x, y, expected] of [
        [499.5, 125, 250],
        [500.5, 125.5, 400],
        [501.5, 126, 750]
    ]) {
        assert.equal(towns.ground(x, y, (gx, gy) => view.height(gx, gy)), expected);
        const model = view.symbol(city, x % w, y);
        assert.ok(Math.abs(model.z - expected * view.pose.lift) < 1e-8);
        assert.equal(model.dx, (x - view.pose.cx) * view.pose.scale);
    }
});

test('terrain: only the foreground ridge hides a city or pass, and turning the camera reverses occlusion', () => {
    const { view, aim, city } = settlementScene();
    const { pixels, w } = view.field;
    pixels.fill(16384 + 7200, 130 * w, 134 * w);
    for (const design of [city, { ...city, fort: 'pass' }]) {
        for (const [yaw, pitch, northHidden, southHidden] of [
            [0, 60, true, false],
            [180, 60, false, true],
            [0, 0, false, false]
        ]) {
            aim(yaw, pitch);
            assert.equal(view.symbol(design, 0, 125).hidden, northHidden);
            assert.equal(view.symbol(design, 0, 139).hidden, southHidden);
        }
    }
});

test('terrain: camera rotation preserves the geographic anchor and exchanges near and far apparent sizes', () => {
    const { view, aim, city } = settlementScene();
    view.field.pixels.fill(16384 + 800);
    for (const yaw of [0, 90, 179.9, -179.9, -90, 0]) {
        aim(yaw, 55);
        const p = view.symbol(city, 3.5, 131.5);
        const [x, y] = view.project(503.5, 131.5);
        assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-7);
        assert.equal(p.dx, 3.5 * view.pose.scale);
        assert.equal(p.dy, 6.5 * view.pose.scale);
        assert.equal(p.hidden, false);
    }
    for (const yaw of [0, 180]) {
        aim(yaw, 55);
        const south = view.symbol(city, 0, 145);
        const north = view.symbol(city, 0, 105);
        assert.ok(yaw === 0 ? south.radius > north.radius : north.radius > south.radius);
        assert.ok(Math.abs(south.unit - north.unit) < 1e-7);
    }
});

test('三维地形默认彩绘设色，综合地图、灰度、专题、人文叠色与深层地图保留各自底图', () => {
    const { map, view } = scene();
    map.app.aux = { style: 'default', humA: 0 };
    assert.equal(view.reliefRegion, 'ground');
    map.app.topic = () => 'compo';
    assert.equal(view.reliefRegion, null);
    assert.equal(view.illustrated, false);
    map.app.aux.humA = 0.5;
    assert.equal(view.reliefRegion, null);
    map.app.topic = () => 'koppen';
    assert.equal(view.reliefRegion, null);
    map.app.topic = () => 'terrain';
    map.app.aux.gray = true;
    assert.equal(view.reliefRegion, null);
    map.app.aux = { style: 'night', humA: 0 };
    assert.equal(view.reliefRegion, null);
    view.layer = 'seabed';
    assert.equal(view.reliefRegion, 'reef');
    view.layer = 'cave';
    assert.equal(view.reliefRegion, 'cave');
});

test('手绘地形、纸色浮雕与专题地图切换时使用各自的底图纹理', () => {
    const { map, view } = scene();
    map.app.aux = { style: 'default', humA: 0 };
    map.texKey = 'relief';
    assert.equal(view.illustrated, true);
    const printed = view.textureKey;
    view.paper.checked = true;
    assert.equal(view.illustrated, false);
    assert.notEqual(view.textureKey, printed);
    map.app.topic = () => 'compo';
    assert.equal(view.illustrated, false);
    assert.equal(view.textureKey, map.texKey);
    map.app.topic = () => 'koppen';
    assert.equal(view.illustrated, false);
    assert.equal(view.textureKey, map.texKey);
    map.app.topic = () => 'terrain';
    view.paper.checked = false;
    assert.equal(view.textureKey, printed);
});
