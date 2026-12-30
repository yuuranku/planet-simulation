'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const geo = require('./helpers/geo-run.cjs');
geo.loadEngine();

test('文化库可以改边疆建制的称呼，不改变它的身份或重复添加后缀', () => {
    const culture = { x: { family: 'sinitic' } };
    const charter = { id: 'county', district: 'admin' };
    const original = CultureExt.frontierVassalTerm(culture, charter);
    const custom = CultureExt.frontierVassalTerm(culture, { ...charter, terms: { march: '  巡边司  ' } });
    assert.equal(original.suffix, '都护府');
    const foreign = { ...charter, districtFamily: 'japanese' };
    assert.equal(CultureExt.frontierVassalTerm(culture, foreign).suffix, '镇守府');
    assert.equal(CultureExt.frontierVassalTerm(culture, { ...foreign, terms: { march: '北庭' } }).suffix, '北庭');
    assert.equal(CultureExt.frontierVassalTerm(culture, charter).suffix, '都护府');
    assert.equal(custom.role, original.role);
    assert.equal(custom.label, '巡边司');
    const term = { kind: 'protectorate', protectorate: custom };
    assert.equal(AdminSys.subjectLabel(term.kind, custom), '巡边司');
    assert.equal(AdminSys.frontierName('北海', term), '北海巡边司');
    assert.equal(AdminSys.frontierName('北海巡边司', term), '北海巡边司');
    assert.equal(AdminSys.frontierName('北海', null), '北海');
    assert.equal(AdminSys.canJoinConfederation({ vassalKind: term.kind }), false);
});

function checkTerms(world) {
    const states = world.history.polities;
    const end = world.Hc.D.E;
    const kinds = new Set();
    for (const [id, state] of states.entries()) {
        const { vas, subjectTerms } = state;
        assert.equal(vas.length, 2 * (subjectTerms?.length ?? 0));
        for (let j = 0; j < vas.length; j += 2) {
            const from = vas[j],
                lord = vas[j + 1],
                until = vas[j + 2] ?? state.died ?? end + 1 / 12;
            const term = subjectTerms[j / 2];
            assert.ok(from >= state.born && from < until);
            assert.equal(AdminSys.liegeAt(state, from), lord);
            assert.equal(AdminSys.subjectAt(state, from), term);
            if (lord < 0) {
                assert.equal(term, null);
                continue;
            }
            assert.notEqual(id, lord);
            const sovereign = states[lord];
            assert.ok(from >= sovereign.born && until <= (sovereign.died ?? Infinity));
            assert.equal(AdminSys.liegeAt(sovereign, from), -1);
            for (let k = 0; k < sovereign.vas.length; k += 2) {
                if (sovereign.vas[k] > from && sovereign.vas[k] < until) assert.equal(sovereign.vas[k + 1], -1);
            }
            kinds.add(term.kind);
            if (term.kind === 'protectorate') {
                const f = term.protectorate;
                assert.equal(f.lord, lord);
                assert.ok(states[f.founder] && f.created <= from);
                assert.ok(f.suffix && f.role && f.label);
            } else assert.ok(!term.protectorate);
        }
        if (state.died != null) {
            assert.equal(AdminSys.liegeAt(state, state.died), -1);
            assert.equal(AdminSys.subjectAt(state, state.died), null);
        }
    }
    const countries = world.Cv.countries;
    for (const c of countries) {
        const state = states[c.fromHistory],
            lord = countries[c.liege]?.fromHistory ?? -1;
        assert.equal(AdminSys.liegeAt(state, end), lord);
        assert.equal(AdminSys.subjectAt(state, end)?.kind ?? null, c.vassalKind ?? null);
        assert.equal(state.electorOf ?? -1, c.isElector ? lord : -1);
        if (c.isElector) assert.ok(countries[c.liege].confederation && AdminSys.canJoinConfederation(c));
    }
    const { off, owner, year: effective } = world.Hc.Pol.own;
    function holdsLand(id, year) {
        for (let r = 1; r < off.length - 1; r++) {
            let current = -1;
            for (let k = off[r]; k < off[r + 1] && effective[k] <= year; k++) current = owner[k];
            if (current === id) return true;
        }
        return false;
    }
    for (const event of world.Hc.Pol.events) {
        const { year, p, q, kind, subjectKind, text } = event;
        if (kind === 'protectorate' || (kind === 'vassal' && subjectKind === 'colony')) {
            assert.ok(holdsLand(q, year), `创设当月应有领土　${text}`);
        }
        if (kind === 'protectorate') {
            const march = AdminSys.subjectAt(states[q], year)?.protectorate;
            assert.equal(march?.founder, p, text);
            assert.equal(march.created, year, text);
            assert.equal(AdminSys.liegeAt(states[q], year), march.lord, text);
            assert.equal(text.includes('同月转奉'), march.lord !== p, text);
        } else if (kind === 'vassal' || kind === 'confedSplit') {
            assert.equal(AdminSys.liegeAt(states[q], year), p, text);
            if (kind === 'vassal') assert.equal(AdminSys.subjectAt(states[q], year)?.kind, subjectKind, text);
        } else if (kind === 'vassalFree' || kind === 'vassalAnnex') {
            const before = (Math.round(year * 12) - 1) / 12;
            assert.equal(AdminSys.liegeAt(states[q], before), p, text);
            assert.notEqual(AdminSys.liegeAt(states[q], year), p, text);
            const term = AdminSys.subjectAt(states[q], before);
            if (kind === 'vassalFree') assert.equal(term.kind, subjectKind, text);
            else if (term.kind === 'protectorate') assert.ok(year - term.protectorate.created >= 320, text);
            else assert.ok(['submit', 'confed', 'split'].includes(term.kind), text);
        }
    }
    return kinds;
}

function islandWorld(seed) {
    return geo.generate(seed, 2, { endYear: 4840, radius: 3100, countries: 30, newWorld: true, era: 2 }, false, true);
}

const dynasty = (p, parent) => p.parents?.some((e) => e.id === parent && e.kind === 'dynasty');

test('自治殖民地在宗主改朝后保留条约，独立后不再负有义务', () => {
    const world = islandWorld(731983);
    assert.ok(checkTerms(world).has('colony'));
    const { events } = world.Hc.Pol;
    const states = world.history.polities;
    const grant = events.find((e) => e.kind === 'vassal' && e.subjectKind === 'colony');
    assert.ok(grant);
    const colony = states[grant.q];
    const transfer = states[grant.p].died;
    assert.ok(grant.year < transfer && transfer < colony.died);
    const lord = AdminSys.liegeAt(colony, transfer);
    assert.ok(dynasty(states[lord], grant.p));
    assert.equal(AdminSys.subjectAt(colony, transfer)?.kind, 'colony');
    const free = events.find((e) => e.q === grant.q && e.kind === 'vassalFree');
    assert.ok(free && free.year > transfer);
    assert.equal(free.p, lord);
    assert.equal(free.subjectKind, 'colony');
    assert.equal(AdminSys.liegeAt(colony, free.year), -1);
    assert.equal(AdminSys.subjectAt(colony, free.year), null);
});

function checkTreaty(world, states, events) {
    const grant = events.find((e) => e.kind === 'vassal' && e.subjectKind === 'colony');
    assert.ok(grant);
    const colony = states[grant.q];
    const successor = states.findIndex((s) => dynasty(s, grant.q));
    assert.ok(successor >= 0);
    const next = states[successor];
    assert.equal(next.born, colony.died);
    assert.equal(AdminSys.liegeAt(next, next.born), grant.p);
    assert.equal(AdminSys.subjectAt(next, next.born)?.kind, 'colony');
    assert.ok(world.Cv.countries.some((c) => c.fromHistory === successor && c.vassalKind === 'colony'));
    const treaty = events.findLast((e) => e.kind === 'vassal' && e.subjectKind === 'satellite');

    assert.ok(treaty);
    const before = (Math.round(treaty.year * 12) - 1) / 12;
    const client = states[treaty.q];
    assert.equal(AdminSys.subjectAt(client, before)?.kind, 'tributary');
    assert.equal(AdminSys.liegeAt(client, before), treaty.p);
    assert.equal(AdminSys.subjectAt(client, treaty.year)?.kind, 'satellite');
    assert.equal(AdminSys.liegeAt(client, treaty.year), treaty.p);
    const satellite = world.Cv.countries.find((c) => c.fromHistory === treaty.q);
    assert.equal(satellite.vassalKind, 'satellite');
    assert.ok(!satellite.isElector);
}

test('创设当月改奉新宗主，保留创设者及当月实际归属', () => {
    const world = islandWorld(731984);
    checkTerms(world);
    const handover = world.Hc.Pol.events.find((e) => e.kind === 'protectorate' && e.text.includes('同月转奉'));
    assert.ok(handover);
    assert.equal(world.history.polities[handover.p].died, handover.year);
});

test('殖民地改朝、朝贡改订卫星条约，低权威邦联仅普通成员可以内战', () => {
    const world = islandWorld(731987);
    const kinds = checkTerms(world);
    for (const kind of ['submit', 'split', 'confed', 'protectorate', 'satellite', 'tributary', 'colony'])
        assert.ok(kinds.has(kind), kind);
    const states = world.history.polities;
    const { events, military } = world.Hc.Pol;
    checkTreaty(world, states, events);
    assert.ok(events.some((e) => e.kind === 'electEmperor'));
    const eligible = (state, year) =>
        AdminSys.canJoinConfederation({ vassalKind: AdminSys.subjectAt(state, year)?.kind });
    let civilWars = 0;
    for (const { battle, attacker, defender, startTime } of military.campaigns) {
        if (!battle || defender < 0) continue;
        const left = AdminSys.liegeAt(states[attacker], startTime),
            right = AdminSys.liegeAt(states[defender], startTime);
        assert.notEqual(left, defender);
        assert.notEqual(right, attacker);
        if (left < 0 || left !== right) continue;
        civilWars++;
        const lord = states[left],
            charter = lord.gov.findLast((g) => g[0] <= startTime)?.[4];
        assert.ok(Institutions.isConfederation(charter));
        assert.ok(AdminSys.authorityAt(lord, startTime) < 68);
        assert.ok(eligible(states[attacker], startTime) && eligible(states[defender], startTime));
        assert.ok(states.filter((q) => AdminSys.liegeAt(q, startTime) === left && eligible(q, startTime)).length >= 4);
    }
    assert.ok(civilWars > 0);
});

test('共主交接后废止推选，原选侯在同月失去席位，回拨仍保留原职', () => {
    const world = islandWorld(732009);
    checkTerms(world);
    const states = world.history.polities;
    const end = world.Hc.D.E;
    const transfer = world.Hc.Pol.events.find((e) => e.kind === 'confedEnd');
    assert.ok(transfer);
    const { year, p, q } = transfer;
    const before = (Math.round(year * 12) - 1) / 12;
    assert.equal(AdminSys.liegeAt(states[p], before), q);
    assert.equal(AdminSys.liegeAt(states[p], year), -1);
    assert.equal(AdminSys.liegeAt(states[q], year), p);
    const electors = states.filter((s) => AdminSys.electorAt(s, before, end) === q);
    // 推选当月按当时领土重定席位，继任者未必在上月的选侯之列。
    assert.ok(electors.length >= 3);
    assert.ok(!Institutions.isConfederation(states[p].gov.findLast((g) => g[0] <= year)?.[4]));
    for (const elector of electors) {
        assert.equal(AdminSys.electorAt(elector, year, end), -1);
        assert.equal(AdminSys.electorAt(elector, before, end), q);
    }
    assert.ok(!states.some((s) => AdminSys.electorAt(s, year, end) === p));
});
