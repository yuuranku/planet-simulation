'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const file = path.join(__dirname, '../site/engine/app/city-scenery.js');
const CityScenery = vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\nCityScenery', { filename: file });

// Project a lateral offset onto each run, as on the two edges of the wall mesh.
function edge(run, end, across) {
    const along = end ? run.length + run.end * across : run.start * across;
    return [run.x + run.c * along - run.s * across, run.y + run.s * along + run.c * across];
}
function matches(a, b) {
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001, `joint mismatch ${a} - ${b}`);
}
test('宫墙顺逆向闭合，直角、斜角及凹角的墙身与压顶内外缘接齐', () => {
    for (const pts of [
        [0, 0, 110, 0, 110, 62, 0, 62, 0, 0],
        [0, 0, 0, 62, 110, 62, 110, 0],
        [0, 0, 120, 0, 107, 34, 64, 34, 64, 68, 0, 68]
    ]) {
        const runs = CityScenery.wallRuns({ pts, w: 4, kind: 'palace', closed: true });
        assert.equal(runs.length, pts.length === 12 ? 6 : 4);
        for (let i = 0; i < runs.length; i++) {
            const a = runs[i],
                b = runs[(i + 1) % runs.length];
            for (const d of [-2.14, -2, 2, 2.14]) matches(edge(a, true, d), edge(b, false, d));
        }
    }
});
test('宫墙门洞两侧齐平，转角不挤占十米通道', () => {
    const runs = CityScenery.wallRuns({
        pts: [0, 0, 110, 0, 110, 62, 0, 62, 0, 0],
        w: 4,
        kind: 'palace',
        closed: true,
        openings: [{ edge: 0, x: 54, y: 0, width: 10 }]
    });
    for (const d of [-2.14, -2, 2, 2.14]) {
        matches(edge(runs[0], true, d), [49, d]);
        matches(edge(runs[1], false, d), [59, d]);
        matches(edge(runs[1], true, d), edge(runs[2], false, d));
        matches(edge(runs.at(-1), true, d), edge(runs[0], false, d));
    }
});
