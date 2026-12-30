'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

function sample() {
    const W = 8,
        H = 4;
    // 新历史中乙、丙已成为甲的附庸。底稿来自旧世界，甲曾是乙的附庸，且实体 ID 不等于任何表下标。
    const world = {
        P: { W, H },
        cfg: Config.toCfg(Config.defaults()),
        Cv: {
            countries: [{ name: '乙国', liege: 1 }, { name: '甲国' }, { name: '丙国', liege: 1 }],
            provinces: [],
            cities: [],
            religions: [],
            cultures: [],
            languages: [],
            W: W / 2,
            H: H / 2,
            roads: {},
            stats: {}
        }
    };
    const layers = Object.fromEntries(
        ['country', 'province', 'language', 'culture', 'religion'].map((k) => [k, new Int16Array(W * H).fill(-1)])
    );
    const input = {
        human: { W, H, land: new Uint8Array(W * H).fill(1), layers },
        countries: [
            { name: '甲国', id: 900, sourceIndex: 1, currentLiege: 801 },
            { name: '乙国', id: 801, sourceIndex: 0 },
            { name: '丙国', id: 707, sourceIndex: 2 }
        ],
        provinces: [],
        cities: [],
        cultures: [],
        religions: [],
        languages: [],
        roads: [],
        waterways: []
    };
    return { world, input };
}

test('历史重推时新独立国家不继承草稿里的旧宗主，其他附庸按原国家映射', () => {
    const { world, input } = sample();
    const before = structuredClone(world.Cv.countries);
    assert.equal(Creation.liegeCycle(input.countries), null);
    const { Cv } = CreationCurrent.prepare(world, input);
    assert.deepEqual(
        Cv.countries.map((c) => c.liege ?? -1),
        [-1, 0, 0]
    );
    assert.deepEqual(world.Cv.countries, before);
    assert.equal(input.countries[0].currentLiege, 801);
});

test('现世手绘关系和明确指定的宗主优先保留，人工循环仍会被拒绝', () => {
    const { world, input } = sample();
    input.countries.push({ name: '丁国', id: 480, currentLiege: 707 });
    input.countries[1].liegeOverride = 707;
    input.countries[2].liegeOverride = -1;
    const { Cv } = CreationCurrent.prepare(world, input);
    assert.deepEqual(
        Cv.countries.map((c) => c.liege ?? -1),
        [-1, 2, -1, 2]
    );
    assert.equal(Cv.countries[1].currentLiege, 0);
    input.countries[2].liegeOverride = 801;
    assert.throws(() => CreationCurrent.prepare(world, input), /宗主国不能形成循环/);
});

function confederation() {
    const { world, input } = sample();
    const [lord, first, second] = input.countries;
    delete lord.currentLiege;
    lord.institutionOverride = { base: 'elective', impAuthority: 0.73 };
    first.currentLiege = second.currentLiege = lord.id;
    first.electorOverride = true;
    second.electorOverride = false;
    world.Cv.countries[2].isElector = true;
    for (const [i, kind] of ['submit', 'submit', 'tributary', 'colony', 'satellite', 'protectorate'].entries()) {
        input.countries.push({ name: '新国' + i, id: 120 + i, liegeOverride: lord.id, vassalKindOverride: kind });
    }
    return { world, input, lord };
}

test('现世邦联计入继承和手选的普通附庸，朝贡国、殖民地、卫星国和都护府不参与选举', () => {
    const { world, input, lord } = confederation();
    for (const row of input.countries.slice(5)) row.electorOverride = true;
    const first = CreationCurrent.prepare(world, input);
    const [leader, elected, removed] = first.Cv.countries;
    assert.equal(leader.confederation, true);
    assert.equal(leader.impAuthority, 0.73);
    assert.equal(elected.isElector, true);
    assert.equal(removed.isElector, undefined);
    assert.equal(removed.electorOverride, false);
    assert.equal(world.Cv.countries[2].isElector, true);
    assert.deepEqual(
        first.Cv.countries.slice(5).map((c) => c.vassalKind),
        ['tributary', 'colony', 'satellite', 'protectorate']
    );
    assert.ok(first.Cv.countries[8].protectorate.label);
    assert.ok(first.Cv.countries.slice(5).every((c) => !c.isElector && !c.electorOverride));
    input.countries[4].vassalKindOverride = 'colony';
    const union = CreationCurrent.prepare(first, input);
    assert.equal(union.Cv.countries[0].personalUnion, true);
    assert.equal(union.Cv.countries[0].confederation, undefined);
    assert.ok(!union.Cv.countries.some((c) => c.isElector));
    input.countries[4].vassalKindOverride = 'submit';
    const again = CreationCurrent.prepare(union, input);
    assert.deepEqual(again.Cv.countries, first.Cv.countries);
    delete lord.institutionOverride;
    lord.regimeOverride = 'central';
    const plain = CreationCurrent.prepare(again, input).Cv.countries;
    assert.equal(plain[0].constitution.id, 'county');
    assert.equal(plain[0].impAuthority, undefined);
    assert.equal(plain[0].institutionOverride, undefined);
    assert.ok(plain.every((c) => !c.isElector && !c.confederation && !c.personalUnion));
});

test('未改宗主保留地方称号，改奉、独立和取消指定都不沿用错误身份', () => {
    const { world, input } = sample();
    const [lord, subject, other] = input.countries;
    delete lord.currentLiege;
    other.liegeOverride = -1;
    const original = { suffix: '镇守府', label: '北疆镇守府', created: 1200, role: '镇守使' };
    Object.assign(world.Cv.countries[0], { vassalKind: 'protectorate', protectorate: original });
    const first = CreationCurrent.prepare(world, input);
    assert.deepEqual(first.Cv.countries[1].protectorate, original);
    subject.liegeOverride = other.id;
    const switched = CreationCurrent.prepare(first, input);
    assert.equal(switched.Cv.countries[1].liege, 2);
    assert.equal(switched.Cv.countries[1].vassalKind, 'protectorate');
    assert.equal(switched.Cv.countries[1].protectorate.lord, 2);
    assert.notEqual(switched.Cv.countries[1].protectorate.label, original.label);
    assert.equal(switched.Cv.countries[1].name, '乙' + switched.Cv.countries[1].protectorate.suffix);
    subject.vassalKindOverride = 'satellite';
    const satellite = CreationCurrent.prepare(switched, input);
    assert.equal(satellite.Cv.countries[1].vassalKind, 'satellite');
    subject.liegeOverride = -1;
    const independent = CreationCurrent.prepare(satellite, input);
    for (const k of ['liege', 'vassalKind', 'vassalKindOverride', 'protectorate', 'isElector', 'electorOverride'])
        assert.equal(independent.Cv.countries[1][k], undefined, k);
    delete subject.vassalKindOverride;
    delete subject.liegeOverride;
    assert.deepEqual(CreationCurrent.prepare(independent, input).Cv.countries[1].protectorate, original);
});

test('底稿往返保留手动取消选侯，删除宗主清除关系，非法附庸类型被拒绝', () => {
    const { world, input } = confederation();
    const published = CreationCurrent.prepare(world, input).Cv.countries;
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 731993, name: '诸侯' });
    doc.countries = input.countries.map(({ id, name }) => ({ id, name }));
    Creation.ensureHuman(doc);
    const tables = { country: doc.countries, language: [], religion: [], culture: [] };
    published.forEach((c, i) => Creation.importCountry(doc.countries[i], Creation.exportCountry(c), tables, true));
    const saved = Creation.validate(Creation.unpack(Creation.pack(doc)));
    assert.equal(saved.countries[0].institutionOverride.base, 'elective');
    assert.equal(saved.countries[1].electorOverride, true);
    assert.equal(saved.countries[2].electorOverride, false);
    assert.equal(saved.countries[6].vassalKindOverride, 'colony');
    const prior = saved.countries[6];
    Creation.removeEntities(saved, 'country', new Set([saved.countries[0].id]));
    assert.equal(prior.vassalKindOverride, undefined);
    assert.equal(prior.liegeOverride, undefined);
    doc.countries[6].vassalKindOverride = 'invalid';
    assert.throws(() => Creation.validate(doc), /附庸类型无效/);
    input.countries[6].vassalKindOverride = 'invalid';
    assert.throws(() => CreationCurrent.prepare(world, input), /附庸类型无效/);
});

test('纯手绘世界按宗主选用的自定义文化和政体命名都护府', () => {
    const { world, input, lord } = confederation();
    world.P.plates = [];
    const library = { ...CULTURE_LIBRARIES[0], id: 'custom-frontier', x: { family: 'japanese' } };
    world.cfg.customLibraries = [library];
    input.cultures.push({ id: 770, name: '岛屿文明', species: 'human', libraryId: library.id });
    lord.cultureOverride = 770;
    const { Cv } = CreationCurrent.fromDraft(world, input, { W: 4, H: 2, N: 8, admin: { label: '王国' } });
    assert.equal(Cv.countries[0].confederation, true);
    assert.equal(Cv.countries[1].isElector, true);
    const term = CultureExt.frontierVassalTerm(library, Cv.countries[0].constitution);
    assert.equal(Cv.countries[8].protectorate.label, term.label);
    assert.equal(Cv.countries[8].protectorate.role, term.role);
});

function frontierSample() {
    const { world, input } = sample();
    const libs = ['sinitic', 'japanese'].map((family) => ({
        ...CULTURE_LIBRARIES[0],
        id: 'front-' + family,
        x: { family }
    }));
    world.cfg.customLibraries = libs;
    world.Cv.speciesLibraries = HumanRules.species(world.cfg);
    input.cultures = libs.map((lib, i) => ({ id: 771 + i, libraryId: lib.id, species: 'human', name: '文明' + i }));
    world.Cv.countries = [
        { name: '苍山王国', short: '苍山', form: 'monarchy', fromHistory: 0 },
        { name: '东朝', form: 'monarchy', fromHistory: 1 },
        { name: '西朝', form: 'monarchy', fromHistory: 2 }
    ];
    const child = { name: '苍山王国', id: 801, sourceIndex: 0, liegeOverride: 900, vassalKindOverride: 'protectorate' };
    const east = {
        name: '东朝',
        id: 900,
        sourceIndex: 1,
        cultureOverride: 771,
        institutionOverride: { base: 'county' }
    };
    const west = {
        name: '西朝',
        id: 707,
        sourceIndex: 2,
        cultureOverride: 772,
        institutionOverride: { base: 'county' }
    };
    input.countries = [child, west, east];
    return { world, input, child, east, west };
}

test('边疆属地按后创建的宗主命名，改奉、改制、冷重开和独立均只使用一次本名', () => {
    const { world, input, child, east, west } = frontierSample();
    const initial = structuredClone(world.Cv.countries);
    const check = (base, title) => {
        const map = CreationCurrent.prepare(base, input);
        const c = map.Cv.countries[0];
        assert.equal(c.name, '苍山' + title);
        if (title !== '王国') assert.equal(c.formLabel, '边疆属地 · ' + c.protectorate.label);
        assert.equal(c.short, '苍山');
        assert.equal(c.nameOverride, undefined);
        assert.equal(child.name, '苍山王国');
        return map;
    };
    const first = check(world, '都护府');
    child.liegeOverride = west.id;
    const second = check(first, '镇守府');
    assert.equal(second.Cv.countries[0].protectorate.lord, 2);
    west.institutionOverride = { base: 'rank' };
    const third = check(second, '探题府');
    west.cultureOverride = east.cultureOverride;
    const fourth = check(third, '节度府');
    const reopened = check(world, '节度府');
    assert.deepEqual(reopened.Cv.countries[0], fourth.Cv.countries[0]);
    child.liegeOverride = -1;
    const independent = check(reopened, '王国');
    assert.equal(independent.Cv.countries[0].protectorate, undefined);
    assert.deepEqual(world.Cv.countries, initial);
    assert.equal(Creation.frontierStem('苍山镇守府都护府'), '苍山');
});

test('历史边疆属地的政体称谓跟随宗主区划，改设其他附庸、独立或自定制度不残留旧称', () => {
    const { world, input, child, east, west } = frontierSample();
    const local = Institutions.buildOverride({ base: 'feudal' });
    Object.assign(world.Cv.countries[0], {
        name: '苍山都护府',
        liege: 1,
        form: 'vassal',
        formLabel: '边疆属地 · 都护府',
        regime: 'feudal',
        constitution: local,
        vassalKind: 'protectorate',
        protectorate: { suffix: '都护府', label: '都护府', role: '都护' }
    });
    const source = structuredClone(world.Cv.countries[0]);
    child.name = child.nameOverride = '万海长风军';
    child.cultureOverride = east.cultureOverride;
    east.institutionOverride.districtFamily = 'persian';
    const first = CreationCurrent.prepare(world, input);
    assert.equal(first.Cv.countries[0].name, '万海长风军');
    assert.equal(first.Cv.countries[0].formLabel, '边疆属地 · 萨特拉普总督区');
    child.liegeOverride = west.id;
    const switched = CreationCurrent.prepare(first, input);
    assert.equal(switched.Cv.countries[0].formLabel, '边疆属地 · 镇守府');
    const plain = Institutions.localizedLabel(local, world.cfg.customLibraries[0]).label;
    for (const kind of ['submit', 'satellite', 'colony', 'tributary']) {
        child.vassalKindOverride = kind;
        for (const base of [switched, world]) {
            const c = CreationCurrent.prepare(base, input).Cv.countries[0];
            assert.equal(c.formLabel, plain);
            assert.equal(c.protectorate, undefined);
            assert.equal(c.name, '万海长风军');
        }
    }
    child.liegeOverride = -1;
    assert.equal(CreationCurrent.prepare(switched, input).Cv.countries[0].formLabel, AdminSys.regimeName('feudal'));
    child.liegeOverride = east.id;
    child.vassalKindOverride = 'protectorate';
    child.institutionOverride = { base: 'county', name: '海上议政院', custom: true };
    const custom = CreationCurrent.prepare(world, input).Cv.countries[0];
    assert.equal(custom.formLabel, '海上议政院');
    assert.equal(custom.protectorate.suffix, '萨特拉普总督区');
    assert.deepEqual(world.Cv.countries[0], source);
});

test('边疆改名保留作者原文，导回底稿和撤销时保留命名意图，不更改早年宗藩', () => {
    const { world, input, child, west } = frontierSample();
    const first = CreationCurrent.prepare(world, input);
    child.name = child.nameOverride = '苍山都护府';
    child.liegeOverride = west.id;
    const present = CreationCurrent.prepare(first, input);
    const c = present.Cv.countries[0];
    assert.equal(c.name, '苍山都护府');
    assert.equal(c.protectorate.suffix, '镇守府');
    const rows = input.countries.map(({ id, name }) => ({ id, name }));
    const tables = { country: rows, culture: input.cultures, language: [], religion: [] };
    Creation.importCountry(rows[0], Creation.exportCountry(c), tables, true);
    assert.equal(rows[0].nameOverride, child.name);
    const archive = [
        { gov: [], vas: [1820, 1], subjectTerms: [{ kind: 'tributary' }] },
        { gov: [], vas: [] },
        { gov: [], vas: [] }
    ];
    const applied = AdminSys.currentPolities(archive, present.Cv.countries, 1900);
    assert.equal(AdminSys.liegeAt(applied[0], 1899), 1);
    assert.equal(AdminSys.subjectAt(applied[0], 1899).kind, 'tributary');
    assert.equal(AdminSys.liegeAt(applied[0], 1900), 2);
    assert.equal(AdminSys.subjectAt(applied[0], 1900).protectorate.suffix, '镇守府');
    assert.equal(applied[0].creationCurrent.name, child.name);
    assert.equal(archive[0].creationCurrent, undefined);
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 731993 });
    doc.countries = rows;
    const change = {
        type: 'entityName',
        layer: 'country',
        id: child.id,
        before: { name: '苍山王国', mode: 'auto' },
        after: { ...rows[0], mode: 'edited' }
    };
    Creation.applyRecord(doc, change, -1);
    assert.equal(rows[0].nameOverride, undefined);
    Creation.applyRecord(doc, change, 1);
    assert.equal(rows[0].nameOverride, child.name);
    input.countries[0] = { ...child, ...rows[0], liegeOverride: -1 };
    const released = CreationCurrent.prepare(present, input);
    assert.equal(released.Cv.countries[0].name, child.name);
    assert.equal(released.Cv.countries[0].protectorate, undefined);
});
