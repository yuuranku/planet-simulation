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

test('折帆水门两岸的守楼与仓房在最大外偏时仍完整落入地界', () => {
    const districts = vm.runInContext('LandmarkDistricts', g);
    // First reproduce the rejected left keep, then sample near-maximum
    // offsets for both building types on four-, five- and six-lock sites.
    for (const form of [1857082353, 20240, 19907, 16649, 29089, 15790, 2357]) {
        const lots = districts.plan('magic-flightlocks', form, 82, 151, 54, 'east', () => true);
        assert.equal(lots.filter((lot) => lot.kind === 'keep').length, 2);
        assert.ok(lots.some((lot) => lot.kind === 'depot'));
        for (const lot of lots) {
            assert.ok(Math.abs(lot.x) + lot.w / 2 <= 82 / 2, lot.kind + ' ' + lot.form);
        }
    }
});

test('云上长河的泉眼沿弧线加密，河面、下缘和瀑口共用原始网格点', () => {
    for (const form of [plan.seed(362986652, 'n_aeb0e5'), 55, 632]) {
        const { flow, station, inlet, basins } = plan.aerialRiver(form);
        for (const end of [0, 1]) {
            const [x, y] = flow(end, 0),
                sign = end ? 1 : -1;
            assert.ok(inlet(x + sign * 0.05, y).distance > 0);
            assert.ok(inlet(x - sign * 0.05, y).distance < 0);
            const t = station(Math.abs(end - 1 / 72));
            const [a, b] = flow(t, 1);
            assert.ok(Math.abs(a - x) < 0.11);
            assert.ok(Math.abs(b - y) < 0.47);
        }
        for (const fine of [false, true]) {
            const mesh = kit.model('magic-skywater', fine, form, true);
            const top = new Map(),
                skirt = new Map(),
                falls = new Map();
            for (const [ink, a, b, c] of mesh) {
                if (ink !== 0x1886aa && ink !== 0x24628a && ink !== 0x96e6e7) continue;
                for (const p of [a, b, c]) {
                    if (ink === 0x1886aa) top.set(p.join('/'), p.tint);
                    else if (ink === 0x24628a) skirt.set(p.join('/'), p.tint);
                    else if (p.alpha === 1) falls.set(p.join('/'), p.tint);
                }
            }
            assert.ok(falls.size >= basins.length * 5);
            for (const [p, ink] of falls) {
                assert.equal(top.get(p), ink);
                assert.equal(skirt.get(p), ink);
            }
        }
    }
});

test('巨龟颈鳍在岸下收拢，外海保留伸展轮廓，背溪网格不穿入岩面', () => {
    for (const form of [plan.seed(362986652, 'n_26619f'), 205, 1218, 2244, 8742]) {
        const { surface, radius } = plan.carapace(form);
        const mesh = kit.model('magic-tortoise', true, form, true);
        const limbs = new Set(),
            shoreline = new Set(),
            seen = new Set();
        let stream = 0;
        for (const [ink, a, b, c] of mesh) {
            if (ink !== 0x3f6055 && ink !== 0x42554d && ink !== 0x73b8b4) continue;
            const middle = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3);
            for (const p of [a, b, c, middle]) {
                if (seen.has(p)) continue;
                if (p !== middle) seen.add(p);
                const [x, y, z] = p;
                if (ink === 0x73b8b4) {
                    assert.ok(z >= surface(x, y).z - 0.01);
                    stream++;
                } else if (z > 0) {
                    const h = surface(x, y).z;
                    if (h > 0) assert.ok(z <= h + 0.001);
                    const part = ink === 0x42554d ? 'head' : Math.sign(x) + '/' + Math.sign(y);
                    if (radius(x, y) > 1.06) limbs.add(part);
                    if (p === middle && h < -0.03 && h > -0.35) shoreline.add(part);
                }
            }
        }
        assert.equal(limbs.size, 5);
        assert.deepEqual(shoreline, limbs);
        assert.ok(stream > 0);
    }
});

test('平面图遮罩保留岛岸上低于颈鳍高度的入海溪段', () => {
    g.document = {
        createElement() {
            return {
                getContext() {
                    return this;
                },
                createImageData(w, h) {
                    return { data: new Uint8ClampedArray(w * h * 4) };
                },
                putImageData(image) {
                    this.pixels = image.data;
                }
            };
        }
    };
    const form = plan.seed(362986652, 'n_26619f');
    const { course, surface } = plan.carapace(form);
    let canvas;
    kit.draw(
        {
            drawImage(image) {
                canvas = image;
            }
        },
        'magic-tortoise',
        0,
        0,
        16 / 0.486,
        'plan',
        'whole',
        form,
        true
    );
    const { width: w, pixels } = canvas;
    let mouth = 0;
    for (let i = 0; i <= 300; i++) {
        const { x, y } = course(i / 300);
        const h = surface(x, y).z;
        if (h > 0.05 && h < 1.45) {
            const col = Math.floor((0.5 + (x * 0.486) / 16) * w),
                row = Math.floor((1 + (y * 0.486) / 16) * w);
            const k = (row * w + col) * 4;
            assert.ok(pixels[k + 3] > 0 && pixels[k + 2] > pixels[k] + 13);
            mouth++;
        }
    }
    assert.ok(mouth >= 3);
});
