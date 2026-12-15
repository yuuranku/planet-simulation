const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ self: {}, Float32Array, structuredClone });
for (const name of ['noise-core.js', 'noise.js', 'creation.js', 'creation-human.js']) {
    const file = path.join(__dirname, '../site/engine/core', name);
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: name });
}
const C = context.self.Creation;
const makeDoc = () => C.newDoc({ W: 32, H: 16, seed: 0 });

test('erasing generated land replaces it with ocean and round-trips precise heights', () => {
    const doc = makeDoc();
    C.installGeneratedTerrain(doc, new Float32Array(doc.W * doc.H * 4).fill(850));
    const center = 8 * doc.W + 16;
    C.ensurePreciseOutline(doc);
    doc.preciseOutline[center] = 1;
    doc.preciseHeight[center] = 850;
    const stroke = C.beginStroke(doc, 'eraseT', { size: 3, jitter: 0 });
    C.strokeTo(doc, stroke, 16.5, 8.5);
    const record = C.endStroke(doc, stroke);
    const depth = C.oceanBase(doc).T[0];
    assert.equal(doc.terrain[center], depth);
    assert.equal(doc.terrain[0], 850);
    assert.equal(doc.preciseOutline[center], 0);
    C.applyRecord(doc, record, -1);
    assert.equal(doc.terrain[center], 850);
    assert.equal(doc.preciseHeight[center], 850);
    assert.equal(doc.preciseOutline[center], 1);
    C.applyRecord(doc, record, 1);
    assert.equal(doc.terrain[center], depth);
    assert.equal(doc.preciseOutline[center], 0);
});

test('plate undo and redo restore the matching seed, including seed zero', () => {
    const doc = makeDoc();
    const snapshot = () => ({ ...C.snapshotState(doc, ['terrain']), plateSeed: doc.seed });
    const before = snapshot();
    C.installGeneratedTerrain(doc, new Float32Array(doc.W * doc.H * 4).fill(310));
    doc.seed = 731;
    const record = { type: 'state', before, after: snapshot() };
    C.applyRecord(doc, record, -1);
    assert.equal(doc.seed, 0);
    assert.ok(doc.terrain[0] < 0);
    C.applyRecord(doc, record, 1);
    assert.equal(doc.seed, 731);
    assert.equal(doc.terrain[0], 310);
});

for (const layer of ['country', 'province', 'culture', 'language', 'religion']) {
    test('erase, undo and redo on the ' + layer + ' layer', () => {
        const doc = makeDoc();
        doc.terrain.fill(200);
        doc.countries.push({ id: 1 });
        doc.provinces.push({ id: 2, country: 1 });
        doc.cultures.push({ id: 3 });
        doc.languages.push({ id: 4, culture: 3 });
        doc.religions.push({ id: 5 });
        for (const key of C.LABELS) doc.layers[key].fill(doc[C.TABLE[key]][0].id);
        const human = C.ensureHuman(doc);
        const center = 16 * human.W + 32;
        const original = human.layers[layer][center];
        const stroke = C.beginLabel(doc, layer, -1, { size: 2, jitter: 0 });
        C.labelTo(doc, stroke, 16.25, 8.25);
        const record = C.endLabel(doc, stroke);
        assert.equal(human.layers[layer][center], -1);
        assert.equal(human.layers[layer][0], original);
        C.applyRecord(doc, record, -1);
        assert.equal(human.layers[layer][center], original);
        C.applyRecord(doc, record, 1);
        assert.equal(human.layers[layer][center], -1);
    });
}
