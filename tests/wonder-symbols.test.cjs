'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Record both shape and ink, without relying on a platform-specific rasterizer.
function canvas() {
    const ink = [];
    const noop = () => {};
    const ctx = {
        save: noop,
        restore: noop,
        translate: noop,
        scale: noop,
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        closePath: noop,
        arc: (...args) => ink.push(['arc', ...args]),
        setLineDash: (dash) => ink.push(['dash', ...dash]),
        fill(shape) {
            ink.push(['fill', this.fillStyle, shape?.d]);
        },
        stroke(shape) {
            ink.push(['stroke', this.strokeStyle, shape?.d]);
        }
    };
    return { ink, getContext: () => ctx };
}
const g = vm.createContext({
    AtlasViewport: {},
    matchMedia: () => ({ matches: false }),
    document: { createElement: canvas },
    Path2D: class {
        constructor(d) {
            this.d = d;
        }
    }
});
g.window = g.self = g;
for (const part of ['data/wonders', 'data/naturals', 'app/icons', 'app/map']) {
    const filename = path.join(__dirname, '../site/engine', part + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), g, { filename });
}
const icons = g.MapIcons;
const wonder = (proto, now = 'whole') => ({
    proto,
    base: g.DataWonders.PROTOS.find((p) => p.id === proto).base,
    now,
    prestige: 76
});
const natural = (proto, holyRel = -1) => ({ ...g.DataNaturals.BY_ID[proto], proto, holyRel, prestige: 80 });

test('natural landmarks, magical wonders and pyramids have recognizable silhouettes in SVG legends', () => {
    const naturals = new Set();
    for (const n of g.DataNaturals.PROTOS) {
        const key = icons.naturalGlyph(natural(n.id));
        const { d } = icons.GLYPH[key];
        assert.ok(!naturals.has(d), n.id);
        naturals.add(d);
        assert.ok(icons.svgNatural(key, n.col).includes(d));
    }
    const wonders = new Set();
    for (const w of g.DataWonders.PROTOS.filter((p) => p.kit || p.id.startsWith('magic-') || p.id === 'tomb-pyramid')) {
        const key = icons.wonderGlyph(wonder(w.id));
        const { d, lit } = icons.GLYPH[key];
        assert.notEqual(d, icons.GLYPH[g.DataWonders.BASES[w.base].glyph].d, w.id);
        assert.ok(!wonders.has(d), w.id);
        wonders.add(d);
        const svg = icons.svgWonder(key);
        assert.ok(svg.includes(d) && svg.includes(lit), w.id);
    }
});

test('map sprites agree with direct export, retaining prototype, status and sacred site markings', () => {
    const wonders = ['magic-academy', 'magic-stars', 'magic-library', 'tomb-pyramid'].map((id) => wonder(id));
    wonders.push(wonder('magic-academy', 'ruin'), wonder('tomb-pyramid', 'lost'));
    const naturals = [natural('magic-worldtree'), natural('magic-grove'), natural('magic-worldtree', 0)];
    const noop = () => {};
    const map = Object.assign(Object.create(g.MapView.prototype), {
        stopMotion: noop,
        detail: { reset: noop },
        buildPaths: noop,
        clearTiles: noop,
        cancelTiles: noop,
        refreshRaster: noop
    });
    map.setData({ W: 96, H: 48, cfg: { radius: 6000 }, wonders, naturals }, 'symbols');
    const images = new Set();
    for (const [items, kind, draw] of [
        [wonders, 'wonder', icons.drawWonder],
        [naturals, 'natural', icons.drawNatural]
    ]) {
        for (const mark of items) {
            const direct = canvas();
            draw(direct.getContext(), 18, 18, mark, { size: 8 });
            const target = {
                drawImage(image) {
                    assert.deepEqual(image.ink, direct.ink, mark.proto);
                    images.add(image);
                }
            };
            map.symbols[kind](target, 18, 18, mark, 8);
        }
    }
    assert.equal(images.size, wonders.length + naturals.length);
    assert.equal(new Set([...images].map((image) => JSON.stringify(image.ink))).size, images.size);
});

test('history keeps a construction arc without changing the underlying wonder', () => {
    const mark = wonder('tomb-pyramid');
    const frame = canvas();
    icons.drawWonder(frame.getContext(), 18, 18, mark, { size: 7, building: 0.25 });
    const arc = frame.ink.find(([op]) => op === 'arc');
    assert.equal(arc[5] - arc[4], Math.PI / 2);
    assert.ok(frame.ink.some(([, , d]) => d === icons.GLYPH[icons.wonderGlyph(mark)].d));
    assert.equal(mark.now, 'whole');
});
