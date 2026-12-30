'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// 使用真实的主属沿革和国力榜。每国一块领土，可独立控制人口和领土存续。
function ranking(polities) {
    const panel = { addEventListener() {} };
    const document = {
        getElementById: () => null,
        createElement: () => panel,
        body: { appendChild() {} },
        addEventListener() {}
    };
    const ctx = vm.createContext({ document });
    ctx.self = ctx.window = ctx;
    for (const rel of ['core/admin.js', 'app/power-rank.js']) {
        const filename = path.join(__dirname, '../site/engine', rel);
        vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
    }
    const { AdminSys, PowerRank } = ctx;
    const timeline = {
        H: {
            polities,
            nR: polities.length,
            weight: [0, ...polities.map((q) => q.weight ?? 1)],
            area: [0, ...polities.map(() => 1)]
        },
        year: 0,
        focus: -1,
        snapshotAt: () => null,
        ownerAt: (r, y) => (y >= (timeline.H.polities[r - 1].lost ?? Infinity) ? -1 : r - 1),
        countryOf: (p) => p,
        isRebel: () => false,
        stageAt: () => 3,
        capAt: () => null,
        liegeAt: (p, y) => AdminSys.liegeAt(timeline.H.polities[p], y),
        subjectOffice(p, y) {
            const q = timeline.H.polities[p];
            const lord = this.liegeAt(p, y);
            const term = AdminSys.subjectAt(q, y);
            return AdminSys.subjectOffice(
                {
                    vassalKind: term?.kind,
                    protectorate: term?.protectorate,
                    isElector: AdminSys.electorAt(q, y, 120) === lord
                },
                timeline.H.polities[lord]
            );
        },
        polName: (p) => timeline.H.polities[p].name ?? '国' + p,
        dateLabel: (y) => y + '年'
    };
    PowerRank.init(timeline);
    function render(y) {
        timeline.year = y;
        PowerRank.show();
        return panel.innerHTML;
    }
    return { AdminSys, PowerRank, timeline, render };
}

function assertConserved(list) {
    const total = (field) => list.reduce((sum, row) => sum + row[field], 0);
    assert.ok(Math.abs(total('score') - total('base')) < 1e-9, '宗主所得与属国扣除应当相等');
}

test('七类主属关系按各自份额划拨国力，所有国家合计与独立时相同', () => {
    const kinds = ['submit', 'split', 'tributary', 'protectorate', 'colony', 'satellite', 'confed'];
    const { PowerRank, AdminSys, render } = ranking([
        { name: '北<城>&"' },
        ...kinds.map((kind) => ({ vas: [1, 0], subjectTerms: [{ kind }] }))
    ]);
    const independent = PowerRank.compute(0);
    const result = PowerRank.compute(1);
    assertConserved(result.list);
    const html = render(1);
    let received = 0;
    kinds.forEach((kind, i) => {
        const row = result.byP.get(i + 1);
        const share = AdminSys.subjectShare(kind);
        assert.equal(row.base, independent.byP.get(i + 1).score);
        assert.equal(row.score, row.base - row.base * share);
        received += row.base * share;
        assert.ok(html.includes(`${AdminSys.subjectLabel(kind)} ${Math.round(share * 100)}%`));
    });
    const lord = result.byP.get(0);
    assert.equal(lord.score, lord.base + received);
    assert.equal(result.list[0].p, 0);
    assert.ok(html.includes('北&lt;城&gt;&amp;&quot;'));
    assert.ok(html.includes('合计 +' + received.toFixed(1) + ' 分'));
    assert.doesNotMatch(html, /四分之一|附庸加成/);
});

test('多层属国只按自身基础国力划出，双方图条等比例反映综合分', () => {
    const { PowerRank, AdminSys, render } = ranking([
        {},
        { weight: 2, vas: [1, 0], subjectTerms: [{ kind: 'colony' }] },
        { weight: 3, vas: [1, 1], subjectTerms: [{ kind: 'tributary' }] }
    ]);
    const { byP, list } = PowerRank.compute(1);
    const [a, b, c] = [0, 1, 2].map((p) => byP.get(p));
    const ab = b.base * AdminSys.subjectShare('colony');
    const bc = c.base * AdminSys.subjectShare('tributary');
    assert.equal(a.score, a.base + ab);
    assert.equal(b.score, b.base - ab + bc);
    assert.equal(c.score, c.base - bc);
    assertConserved(list);
    const html = render(1);
    for (const row of list) {
        const entry = html.split(`<li data-p="${row.p}"`)[1].split('</li>')[0];
        const widths = [...entry.matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
        const expected = (row.score / list[0].score) * 100;
        assert.ok(Math.abs(widths.reduce((s, n) => s + n, 0) - expected) <= 0.031, '六段图条各保留两位小数');
        if (row === b) {
            assert.ok(entry.includes('自治殖民地'));
            assert.ok(entry.includes('本国扣除 ' + ab.toFixed(1) + ' 分'));
            assert.ok(entry.includes('合计 +' + bc.toFixed(1) + ' 分'));
        }
    }
});

test('按所选年月查询当时的宗主和身份，现世编辑、时间倒放均不改旧约', () => {
    const { PowerRank, AdminSys, render } = ranking([
        {},
        {},
        {
            vas: [0, 0, 5, 1, 6, -1, 7, 0],
            subjectTerms: [null, { kind: 'protectorate' }, null, { kind: 'split' }],
            creationCurrent: { year: 8, liege: 1, subject: { kind: 'satellite' } }
        }
    ]);
    for (const [year, lord, kind] of [
        [8, 1, 'satellite'],
        [7, 0, 'split'],
        [6, -1, null],
        [5, 1, 'protectorate'],
        [4, 0, 'submit'],
        [8, 1, 'satellite']
    ]) {
        const result = PowerRank.compute(year);
        const row = result.byP.get(2);
        assert.equal(row.liege, lord);
        const amount = kind ? row.base * AdminSys.subjectShare(kind) : 0;
        assert.equal(row.score, row.base - amount);
        if (kind) assert.ok(render(year).includes(AdminSys.subjectLabel(kind)));
        assertConserved(result.list);
    }
});

test('编辑现世只改身份、保留宗主时，更新同年排名与标签，不改上一月', () => {
    const archive = [{}, { vas: [0, 0], subjectTerms: [{ kind: 'tributary' }] }];
    const { PowerRank, AdminSys, timeline, render } = ranking(archive);
    const before = PowerRank.compute(8).byP.get(1);
    const countries = [
        { fromHistory: 1, liege: 1, vassalKind: 'colony' },
        { fromHistory: 0, liege: -1 }
    ];
    timeline.H = { ...timeline.H, polities: AdminSys.currentPolities(archive, countries, 8) };
    const after = PowerRank.compute(8).byP.get(1);
    assert.equal(after.liege, before.liege);
    assert.equal(after.score, after.base - after.base * AdminSys.subjectShare('colony'));
    assert.match(render(8), /自治殖民地/);
    assert.equal(PowerRank.compute(8 - 1 / 12).byP.get(1).score, before.score);
    assert.match(render(8 - 1 / 12), /朝贡国/);
});

test('无宗主、宗主已失去领土、自指或时间线判定关系无效时均不划拨', () => {
    const { PowerRank, timeline } = ranking([{ lost: 5 }, { vas: [0, 0] }, { vas: [0, 2] }, { vas: [0, 1] }]);
    const at = timeline.liegeAt;
    timeline.liegeAt = (p, y) => (p === 3 ? -1 : at(p, y));
    for (const year of [-10, 5]) {
        const result = PowerRank.compute(year);
        for (const row of result.list) {
            assert.equal(row.score, row.base);
            assert.equal(row.liege, -1);
        }
    }
});

test('履行普通附庸条款的选侯有独立席位沿革，现世编辑不改变早年的推选记录', () => {
    const member = { vas: [1, 0], subjectTerms: [{ kind: 'submit' }] };
    const { PowerRank, AdminSys, render } = ranking([
        { confederation: true },
        { ...member, electorLog: [40, 0, 72, -1], electorOf: 0 },
        member,
        member,
        member,
        { vas: [1, 0], subjectTerms: [{ kind: 'satellite' }], electorOf: 0 }
    ]);
    for (const [year, title] of [
        [12, '邦联诸侯'],
        [40, '邦联选侯'],
        [71, '邦联选侯'],
        [72, '邦联诸侯'],
        [119, '邦联诸侯'],
        [120, '邦联选侯']
    ]) {
        const { list, byP } = PowerRank.compute(year);
        assertConserved(list);
        assert.equal(byP.get(1).subject, title);
        assert.equal(byP.get(1).share, AdminSys.subjectShare('submit'));
        assert.equal(byP.get(1).liegeTitle, '共主');
        assert.equal(byP.get(5).subject, '卫星国');
        assert.equal(byP.get(5).liegeTitle, '宗主');
        assert.ok(render(year).includes(title + ' 18%'));
    }
    assert.equal(
        AdminSys.subjectOffice({ vassalKind: 'submit', isElector: true }, { personalUnion: true }).label,
        '联统成员'
    );
});
