'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();
vm.runInThisContext(fs.readFileSync(path.resolve(__dirname, '../site/engine/core/deep-atlas.js'), 'utf8'));
const human = HumanRules.SPECIES[0];
const library = NameGen.libraries({})[0].id;
const faith = ReligionLibrary.selected({})[0].id;
const guest = {
    id: library,
    label: '旅居',
    weight: 100,
    mode: 'guest',
    settlement: 100,
    founding: 0,
    exclusive: true,
    faiths: [{ id: faith, weight: 100 }]
};
function species(...cultures) {
    return { ...human, cultures };
}

test('同一智慧物种的聚居、寄居与独居倾向按权重抽取，受专属文化与启用宗教约束', () => {
    const citizen = { ...guest, id: '*', label: '建国', mode: 'settled', weight: 70, founding: 100, exclusive: false };
    const alone = { ...citizen, label: '独居', mode: 'solitary', weight: 20, settlement: 0, founding: 0 };
    const dragon = species(citizen, alone, { ...guest, weight: 10 });
    const choices = HumanAnchors.socialOrigins([dragon, { ...human, id: 'other' }], NameGen.libraries({}), 43, {});
    assert.ok(!choices.available(1).some((c) => c.id === library));
    const counts = { settled: 0, solitary: 0, guest: 0 };
    for (let cell = 0; cell < 1000; cell++) {
        const r = choices.sample(0, cell);
        counts[r.mode]++;
        assert.equal(r.settles, r.mode !== 'solitary');
        assert.equal(r.canFound, r.mode === 'settled');
        assert.equal(r.faith, faith);
        assert.deepEqual(r, choices.sample(0, cell));
    }
    assert.ok(counts.settled > counts.solitary && counts.solitary > counts.guest && counts.guest > 0);
    assert.throws(() => choices.sample(1, 0, library), /专属/);
    const disabled = HumanAnchors.socialOrigins([dragon], NameGen.libraries({}), 43, { religionSelection: [] });
    assert.throws(() => disabled.sample(0, 1), /初始宗教/);
});

test('未选文化时每个发源地在可用文化中随机抽取，排除其他物种专属，固定种子可复现', () => {
    const libs = NameGen.libraries({}).slice(0, 5);
    const reserved = { ...species({ ...guest, id: libs[0].id }), id: 'other' };
    const speciesLibraries = [species(), reserved];
    const origins = (seed) => HumanAnchors.socialOrigins(speciesLibraries, libs, seed, { speciesLibraries });
    const draw = (pool) =>
        Array.from({ length: 120 }, (_, cell) => {
            const allowed = pool.available(0, cell);
            assert.equal(allowed.length, 1);
            assert.equal(pool.sample(0, cell), undefined);
            return allowed[0].id;
        });
    const result = draw(origins(19));
    assert.deepEqual(new Set(result), new Set(libs.slice(1).map((l) => l.id)));
    assert.deepEqual(draw(origins(19)), result);
    assert.notDeepEqual(draw(origins(42)), result);
    assert.equal(origins(19).sample(1, 4).id, libs[0].id);
});

test('专属权独立于抽取权重和当前世界层，未启用的物种也保留专属文化', () => {
    const libs = NameGen.libraries({}).slice(0, 3);
    const owner = {
        ...species({ ...guest, weight: 0 }, { ...guest, id: libs[1].id, label: '通用', exclusive: false }),
        spaces: ['cave']
    };
    const other = { ...species(), id: 'other' };
    const cfg = { speciesLibraries: [other, owner], reservedCultures: [libs[2].id] };
    const pool = HumanAnchors.socialOrigins(HumanRules.species(cfg), libs, 73, cfg);
    assert.deepEqual(pool.available(0), [libs[1]]);
    for (const i of [0, 2]) assert.throws(() => pool.sample(0, 42, libs[i].id), /专属/);
    const wildcard = { ...other, cultures: [{ ...guest, id: '*', exclusive: false }] };
    assert.deepEqual(HumanAnchors.socialOrigins([wildcard], libs, 73, cfg).available(0), [libs[1]]);
    assert.throws(() => HumanAnchors.socialOrigins([other], [libs[0], libs[2]], 73, cfg), /缺少可用文化/);
    assert.throws(() => HumanRules.species({ speciesLibraries: [owner, { ...species(guest), id: 'other' }] }), /多个智慧物种/);
});

test('手绘文明的候选和随机建文明共享专属限制，拒绝显式指定他族模板', () => {
    const doc = Creation.newDoc({ W: 8, H: 4, seed: 73 });
    const ids = NameGen.libraries({}).slice(0, 4).map(l => l.id);
    const other = { ...species(), id: 'other' };
    const magical = { ...species({ ...guest, id: ids[2] }), id: 'magical', magical: true };
    doc.baseState = { libs: { ids }, slibs: { libraries: [species(guest), other, magical], reservedCultures: [ids[3]] } };
    assert.deepEqual(Creation.cultureLibraries(doc, other.id).map(l => l.id), [ids[1]]);
    assert.equal(Creation.addEntity(doc, 'culture', { species: human.id }).libraryId, library);
    for (const i of [0, 2, 3])
        assert.throws(() => Creation.addEntity(doc, 'culture', { species: other.id, libraryId: ids[i] }), /专属/);
    for (let i = 0; i < 16; i++)
        assert.equal(Creation.addEntity(doc, 'culture', { species: other.id }).libraryId, ids[1]);
    assert.equal(doc.cultures.length, 17);
    doc.baseState.libs.ids = [ids[0]];
    assert.throws(() => Creation.addEntity(doc, 'culture', { species: other.id }), /缺少可用文化/);
});

test('直接载入人文底稿也不能绕过他族专属绑定', () => {
    const other = { ...species(), id: 'other' };
    const cfg = { speciesLibraries: [species(guest), other] };
    const draft = Creation.newDoc({ W: 2, H: 2, seed: 17 });
    draft.cultures.push({ id: 1, species: other.id, libraryId: library, name: '外来文明' });
    draft.layers.culture.fill(1);
    draft.human = { W: 2, H: 2, land: [1, 1, 1, 1], layers: draft.layers };
    const hist = { W: 1, H: 1, LIBS: NameGen.libraries({}), domain: [1], NB: new Int32Array(8).fill(-1) };
    const world = { cfg, P: { W: 2, H: 2 }, Cv: { W: 1, H: 1, hist, cities: [], cultures: [], speciesLibraries: cfg.speciesLibraries } };
    assert.throws(() => CreationCurrent.prepare(world, draft), /专属文化/);
    assert.throws(() => CreationBridge.society(world, draft), /重新选择/);
});

test('新大陆自动文明保留地理选出的地名库，重推时另按物种倾向确定社会规则', () => {
    const race = species({ ...guest, mode: 'settled', founding: 100 });
    const arctic = 'fantasy-new-world-arctic';
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 73 });
    doc.baseState = { libs: { ids: [library, arctic] }, slibs: { libraries: [race], reservedCultures: [] } };
    doc.terrain.fill(100);
    doc.terrain[0] = -1;
    doc.modes.terrain = doc.modes.culture = 'auto';
    Creation.ensureHuman(doc);
    doc.human.land.fill(1);
    doc.human.land[0] = 0;
    doc.human.layers.culture.fill(1);
    doc.layers.culture.fill(1);
    doc.cultures.push({
        id: 1, species: race.id, name: '北地文明', src: 'auto', libraryId: arctic, subsistence: 'new-world'
    });
    const conflict = d => Creation.check(d).find(issue => issue.text.includes('专属绑定冲突'));
    assert.equal(conflict(doc), undefined);
    assert.deepEqual(Creation.cultureLibraries(doc, race.id).map(l => l.id), [library]);
    assert.throws(() => Creation.addEntity(doc, 'culture', { species: race.id, libraryId: arctic }), /文化倾向/);

    doc.cultures[0].src = 'edited';
    const saved = Creation.unpack(Creation.pack(doc));
    const row = saved.cultures[0];
    assert.equal(conflict(saved), undefined);
    assert.deepEqual(Creation.cultureLibraries(saved, race.id, row).map(l => l.id), [library, arctic]);
    const w = generate(419, 3, { speciesLibraries: [race] });
    const draftCultures = { layer: new Int32Array(w.Cv.culture.length).fill(row.id), cultures: [row] };
    const replay = Society.run(w.P, w.Cl, w.Hy, w.cfg, () => {}, { theme: 'culture', K: w.K, Geo: w.Geo, draftCultures });
    assert.equal(replay.cultures[0].libraryId, arctic);
    assert.equal(replay.cultures[0].social.id, library);

    saved.baseState.slibs.reservedCultures = [arctic];
    assert.ok(conflict(saved), '其他种族预留的文化仍然不可用');
    saved.baseState.slibs.reservedCultures = [];
    saved.baseState.libs.ids = [library];
    assert.ok(conflict(saved), '停用的地名库仍须重新匹配');
    saved.baseState.libs.ids = [arctic];
    assert.ok(conflict(saved), '没有可供抽取的社会倾向时不能重推');
});

test('只有独居文化时无聚落、国家和初始宗教', () => {
    const race = species({ ...guest, mode: 'solitary', settlement: 0, faiths: [{ id: 'none', weight: 1 }] });
    const w = generate(419, 3, { speciesLibraries: [race] }, false, true);
    assert.ok(w.Cv.cultures.length);
    assert.equal(w.Cv.cities.length, 0);
    assert.equal(w.Hc.Pol.polities.length, 0);
    assert.equal(w.Cv.religions.length, 0);
});

test('寄居文化可以形成城镇但不能从历史时期或其他途径自行立国', () => {
    const w = generate(419, 3, { speciesLibraries: [species(guest)] }, false, true);
    assert.ok(w.Cv.cities.length);
    assert.equal(w.Cv.countries.length, 0);
    assert.equal(w.Hc.Pol.polities.length, 0);
    assert.ok(w.Cv.religions.some((r) => r.lib === faith));
    for (const c of w.Cv.cultures) {
        assert.match(c.name, /文明$/);
        assert.equal(c.social.label, guest.label);
        assert.equal(c.style, guest.label);
    }
    const draftCultures = {
        layer: new Int32Array(w.Cv.culture.length).fill(1),
        cultures: [{ id: 1, name: '旅居海邦', species: human.id, libraryId: library }]
    };
    const authored = Society.run(w.P, w.Cl, w.Hy, w.cfg, () => {}, { theme: 'culture', K: w.K, Geo: w.Geo, draftCultures });
    assert.equal(authored.cultures[0].name, '旅居海邦');
});

test('地表、地下与海底的寄居者共用专属文化，可以加入其他物种的国家', () => {
    const ids = NameGen.libraries({}).slice(0, 3).map(l => l.id);
    // 这张图同时有古文明和现存文明，不能只核对终年的国家。
    const w = generate(14526, 3, {
        radius: 6200,
        speciesLibraries: [species(guest), { ...human, id: 'settlers' }],
        cultureSelection: ids, reservedCultures: [ids[2]]
    }, true, true);
    assert.ok(w.Cv.countries.length);
    const expected = (c) => c.species === human.id ? library : ids[1];
    for (const c of w.Cv.cultures) assert.equal(c.libraryId, expected(c));
    assert.ok(w.Hc.D.ancient.length);
    for (const c of w.Hc.D.ancient) assert.equal(c.libId, expected(c));
    for (const p of w.Hc.Pol.polities) {
        const c = p.civ >= 0 ? w.Cv.cultures[p.civ] : w.Hc.D.ancient[-2 - p.civ];
        assert.notEqual(c.species, human.id);
    }
    for (const kind of ['cave', 'seabed']) {
        const layer = DeepAtlas.build(w, kind);
        assert.ok(layer.cities.some((c) => c.social?.mode === 'guest'));
        for (const c of layer.cultures) {
            assert.equal(c.libraryId, expected(c));
            assert.match(c.name, /文明$/);
        }
        for (const state of layer.countries) assert.doesNotMatch(state.name, /文明$/);
        for (const city of layer.cities) {
            assert.ok(layer.countries[city.country - 1]);
            if (city.social?.mode === 'guest') {
                assert.equal(city.capital, false);
                assert.equal(layer.cultures[city.civ].libraryId, library);
                assert.equal(city.social.faith, faith);
            }
        }
    }
});
