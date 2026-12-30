const test = require('node:test'),
    assert = require('node:assert/strict');
require('../site/engine/core/institutions.js');
const I = global.Institutions;
const reality = {
    stage: 5,
    n: 10,
    city: true,
    nomadic: false,
    loose: false,
    rebel: false,
    temple: false,
    revolution: false,
    magic: false,
    mageRuler: false,
    mountains: 0.15,
    roads: 0.9,
    coast: 0.05,
    river: 0.35,
    pasture: 0.1,
    water: 0.74,
    supply: 1,
    stress: 0,
    material: 0.9,
    cohesion: 0.8,
    style: 'bureaucratic',
    family: 'sinitic',
    census: { population: 100, counts: [62, 9, 7, 5, 5, 9, 3], trade: 0.01 },
    has: (key) => ['writing', 'law', 'bureau', 'coin'].includes(key)
};
const normal = (values = {}, prior) => I.choose({ ...reality, ...values }, prior);
const preference = (ethics, ...proposals) => ({ ethics, proposals });
const custom = (base, name, values = {}) => ({
    base,
    name,
    clauses: [...I.profiles[base].clauses],
    size: 100,
    suffix: '',
    priority: 98,
    eras: [0, 1, 2, 3, 4, 5],
    ...values
});

test('八种思潮分别可强化与取消，对面互斥，满点时仍可替换', () => {
    for (let i = 0; i < I.compass.length; i++) {
        const key = I.compass[i][0],
            j = (i + 4) % 8,
            opposite = I.compass[j][0];
        const one = I.cycle({}, i),
            two = I.cycle(one, i);
        assert.deepEqual(one, { [key]: 1 });
        assert.deepEqual(two, { [key]: 2 });
        assert.deepEqual(I.cycle(two, i), {});
        assert.deepEqual(I.cycle(two, j), { [opposite]: 1 });
        assert.throws(() => I.validate(preference({ [key]: 1, [opposite]: 1 })));
    }
    const picks = { equality: 2, openness: 1 };
    assert.equal(I.leanings(picks), '狂热平等 · 亲外');
    assert.equal(I.cycle(picks, 7), null);
    assert.deepEqual(I.cycle(picks, 1), { equality: 2, isolation: 1 });
    I.validate(preference({ equality: 1, openness: 1, peace: 1 }));
    for (const bad of [{ military: 2, spirit: 2 }, { peace: 3 }, { authority: 0.5 }, { unknown: 1 }]) {
        assert.throws(() => I.validate(preference(bad)));
    }
});
test('每种可选制度能通过文化校验，选举、辖区、自定义时代和科技限制进入判定', () => {
    for (const id in I.profiles) if (id !== 'rebel') I.validate(preference({}, custom(id, '甲')));
    const city = custom('city', '河谷议会', { size: 65, suffix: '议区', eras: [3] });
    city.clauses[3] = '民选议区';
    const politics = preference({ equality: 2, openness: 1 }, city);
    const rule = normal({ politics });
    assert.ok(rule.custom && rule.elective);
    assert.deepEqual([rule.id, rule.district, rule.size, rule.suffix], ['city', 'republic', 65, '议区']);
    assert.deepEqual(rule.ethics, politics.ethics);
    assert.ok(!normal({ stage: 4, politics }).custom);
    assert.ok(!normal({ politics: preference({}, { ...city, priority: 0 }) }).custom);
    assert.ok(!normal({ politics: preference({}, custom('county', '郡县')), has: () => false }).custom);
    assert.throws(() => I.validate(preference({}, city, city)));
    assert.throws(() => I.validate(preference({}, { ...city, eras: [] })));
    assert.throws(() => I.validate(preference({}, { ...city, clauses: I.profiles.mage.clauses })));
});
test('同一时代不锁死制度，山地给养恶化能分权，恢复后可再次集权', () => {
    const plain = normal();
    const hills = normal(
        { mountains: 0.97, roads: 0, water: 0.1, stress: 0.85, river: 0, supply: 0.3, material: 0.12, cohesion: 0.4 },
        plain
    );
    assert.equal(plain.id, 'county');
    assert.notEqual(plain.district, hills.district);
    assert.ok(hills.capacity < plain.capacity && hills.split > plain.split);
    assert.equal(normal({}, hills).id, 'county');
    const common = { stage: 7, has: () => true, coast: 0.82 };
    const open = normal({ ...common, politics: preference({ equality: 2, openness: 1 }) });
    const military = normal({ ...common, politics: preference({ military: 2, isolation: 1 }) });
    assert.equal(open.id, 'republic');
    assert.notEqual(military.id, 'republic');
    assert.ok(open.foreignCost < military.foreignCost && open.aggression < military.aggression);
    const practical = normal({ politics: preference({ material: 2 }) });
    const religious = normal({ politics: preference({ spirit: 2 }) });
    assert.notDeepEqual(practical.ethics, religious.ethics);
    assert.ok(hills.reach < plain.reach);
});
test('史前村社、部落和游牧分途，魔法制度需要当地施法者和知识', () => {
    assert.equal(normal({ stage: 0, city: false }).id, 'band');
    assert.equal(normal({ stage: 1, city: false, n: 1 }).id, 'village');
    assert.equal(normal({ stage: 1, city: false, n: 8, style: 'tribal' }).id, 'league');
    assert.equal(normal({ nomadic: true, n: 1 }).id, 'camp');
    assert.equal(normal({ nomadic: true, pasture: 0.9 }).id, 'khan');
    for (const base of ['mage', 'arcane', 'guild', 'relief']) {
        const context = { politics: preference({}, custom(base, '魔法议事')), has: () => true };
        assert.ok(!normal(context).custom);
        assert.ok(!normal({ ...context, magic: true, mageRuler: true, has: () => false }).custom);
        if (base === 'mage') assert.ok(!normal({ ...context, magic: true }).custom);
        assert.equal(normal({ ...context, magic: true, mageRuler: true }).name, '魔法议事');
    }
});
test('地方留税与上缴合计为一，远途影响征调，自治市有地方权力', () => {
    const rule = normal({ politics: preference({}, custom('roman', '行省')) });
    const near = I.jurisdiction(rule, 0.2, false, true);
    const far = I.jurisdiction(rule, 2, false, true);
    const closed = I.jurisdiction(rule, Infinity, false, false);
    assert.ok(near.autonomous && !closed.autonomous);
    assert.ok(near.muster > far.muster && near.remit > far.remit);
    assert.equal(closed.remit, 0);
    for (const area of [near, far, closed]) assert.equal(area.remit + area.retain, 1);
});

test('自定义文化经工人线程进入制度沿革、当前国家和议区划分', () => {
    const run = require('./helpers/geo-run.cjs');
    run.loadEngine();
    const origin = CULTURE_LIBRARIES.find((l) => l.id === 'realistic-00');
    const city = custom('city', '河谷自治议会', { size: 65, suffix: '议区', priority: 95 });
    city.clauses[3] = '民选议区';
    const politics = preference({ equality: 2, openness: 1 }, city);
    const culture = { ...origin, x: { ...origin.x, gov: { ...origin.x?.gov, politics } } };
    HumanRules.validateLibrary(culture, 'culture');
    const world = run.generate(
        801,
        2,
        { endYear: 3240, era: 2, countries: 18, res: 160, customLibraries: [culture], cultureSelection: [] },
        false,
        true
    );
    const { Pol } = world.Hc;
    const seen = world.Cv.countries.filter((c) => c.constitution.custom);
    assert.ok(seen.length > 0);
    assert.ok(world.Cv.provinces.some((p) => p.rank === city.suffix && p.kind === 'republic'));
    for (const c of seen) {
        assert.equal(c.constitution.name, city.name);
        assert.deepEqual(c.constitution.ethics, politics.ethics);
        assert.ok(c.constitution.fiscal.central >= 0 && c.constitution.fiscal.central <= 1);
    }
    for (const c of Pol.end.countries) {
        const q = Pol.polities[c.p];
        assert.equal(q.gov.at(-1)[4].name, c.constitution.name);
        assert.equal(q.ethos.at(-1)[1], I.leanings(c.constitution.ethics));
        assert.equal(q.ethos[0][0], q.born);
        q.ethos.forEach(([year], i) => assert.ok(year <= 3240 && (!i || year >= q.ethos[i - 1][0])));
        q.gov.forEach((g) => assert.ok(I.cost(g[4].ethics) <= I.points));
    }
});

test('选侯共主需要真实诸侯和空位，议席共和国不受共主名额限制', () => {
    const diet = {
        stage: 6, style: 'feudal', mountains: 0.7, roads: 0.15,
        vassals: 4, realmN: 22, electoralSeat: true,
        has: key => ['writing', 'law', 'feudal'].includes(key)
    };
    const elected = normal(diet);
    assert.equal(elected.id, 'elective');
    assert.notEqual(normal({ ...diet, vassals: 3 }, elected).id, 'elective');
    assert.notEqual(normal({ ...diet, electoralSeat: false }, elected).id, 'elective');
    const politics = preference({}, custom('feudal', '自定义共主', { structure: 'confederation' }));
    const federation = normal({ ...diet, politics });
    assert.equal(federation.name, '自定义共主');
    assert.ok(I.isConfederation(federation));
    assert.ok(!I.isConfederation(normal({ ...diet, politics, electoralSeat: false }, federation)));
    assert.ok(!I.isConfederation(normal({ ...diet, politics, vassals: 3 }, federation)));
    const print = { stage: 7, n: 2, style: 'mercantile', electoralSeat: false, has: () => true };
    assert.equal(normal(print).id, 'republic');
    const reform = normal({ stage: 7, n: 16, electoralSeat: false, has: () => true }, elected);
    assert.equal(reform.district, 'admin');
    assert.equal(normal({ ...diet, worldStage: 7, electoralSeat: false }).id, 'feudal');
});

test('城市共防、贡赋王权、派官和封臣在当地的技术与交通条件下分别占优', () => {
    const town = { n: 1, has: (key) => key === 'writing' };
    assert.equal(normal({ ...town, stage: 3 }).id, 'city');
    assert.equal(normal({ ...town, stage: 4 }).id, 'king');
    assert.equal(normal({ stage: 5 }).id, 'county');
    const hills = {
        style: 'feudal',
        mountains: 0.75,
        roads: 0.22,
        has: (key) => ['writing', 'law', 'feudal'].includes(key)
    };
    assert.equal(normal({ ...hills, stage: 5 }).id, 'king');
    assert.equal(normal({ ...hills, stage: 6 }).id, 'feudal');
});

test('远洋港口有商人议会，工场须有物资才能扩大征调半径与出兵能力', () => {
    const harbor = { stage: 7, n: 2, style: 'mercantile', coast: 0.89, has: () => true };
    const city = normal(harbor);
    assert.equal(city.id, 'merchant');
    assert.match(city.reason, /远洋/);
    const province = { ...harbor, stage: 8, n: 14 };
    const pre = { ...province, has: (key) => key !== 'manufactory' };
    const before = normal(pre);
    const after = normal(province);
    assert.equal(before.id, after.id);
    assert.ok(after.reach > before.reach);
    assert.ok(after.force > before.force);
    assert.deepEqual(normal({ ...pre, material: 0 }), normal({ ...province, material: 0 }));
});
