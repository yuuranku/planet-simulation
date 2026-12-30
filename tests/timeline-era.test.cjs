'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../site/engine', file), 'utf8');
const ui = {};
function element(id) {
    return (ui[id] ??= {
        setAttribute(k, v) {
            this[k] = v;
        },
        classList: { toggle() {} },
        querySelector: () => ({})
    });
}
const host = { document: { getElementById: element }, cancelAnimationFrame() {}, DeepMap: {} };
host.window = host.self = host;
for (const name of ['admin', 'institutions']) vm.runInNewContext(read('core/' + name + '.js'), host);
for (const name of ['dawn', 'date']) vm.runInNewContext(read('core/history/' + name + '.js'), host);
vm.runInNewContext(
    read('app/timeline.js').replace(
        'G.Timeline = {',
        'G.Timeline = { toggleFeedAll, renderFeedAll, countAt, subjectOfficeTl, view(h, t) { tlApp = {}; tlOn = true; H = h; year = t; showEraTl(); },'
    ),
    host
);
const timeline = host.Timeline;
const names = [
    '史前',
    '新石器时代',
    '铜石并用时代',
    '城邦时代',
    '王国时代',
    '古典时代',
    '封建时代',
    '前近代',
    '早期工业时代'
];
const world = { eraStep: 25, eraNames: host.HistoryDawn.ERA_NAME, eraAt: names.map((_, i) => i), events: [] };

test('时代显示采用实际年表，保留早期分期和早期工业，倒拖及时更新', () => {
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 1, 0]) {
        timeline.view(world, 25 * i);
        assert.equal(ui.tlEra.textContent, names[i]);
    }
    timeline.view(world, 200 - 1 / 12);
    assert.equal(ui.tlEra.textContent, '前近代');
});

test('本年纪事只含已到月份，阶段主题与思潮首次出现、真实编年分开', () => {
    const h = {
        ...world,
        ideas: [
            { name: '工场与蒸汽', s: 8, born: 200.5 },
            { name: '尚未出现', s: 8, born: null }
        ],
        events: [
            { time: 199 + 11 / 12, kind: 'civ', text: '上年' },
            { time: 200, kind: 'city', text: '一月建城' },
            { time: 200.5, kind: 'idea', text: '<七月>' },
            { time: 202, kind: 'city', text: '后年' }
        ]
    };
    timeline.view(h, 200);
    timeline.toggleFeedAll(true, 'year');
    assert.equal(ui.tlEraBtn['aria-expanded'], 'true');
    assert.match(ui.tlFeedAll.innerHTML, /时代主题.*工场与蒸汽/);
    assert.match(ui.tlFeedAll.innerHTML, /data-e="1".*一月建城/);
    assert.doesNotMatch(ui.tlFeedAll.innerHTML, /思潮初现|上年|七月|后年|尚未出现/);
    timeline.view(h, 200.5);
    timeline.renderFeedAll();
    assert.match(ui.tlFeedAll.innerHTML, /思潮初现.*200 年 7 月/);
    assert.match(ui.tlFeedAll.innerHTML, /data-e="2".*&lt;七月&gt;/);
    assert.equal(ui.tlEraCount.textContent, '本年 2');
    timeline.view(h, 201);
    timeline.renderFeedAll();
    assert.match(ui.tlFeedAll.innerHTML, /本年截至当月暂无纪事/);
    assert.doesNotMatch(ui.tlFeedAll.innerHTML, /data-e=/);
    timeline.toggleFeedAll(false);
    assert.equal(ui.tlEraBtn['aria-expanded'], 'false');
    assert.ok(ui.tlFeedAll.hidden);
});

test('大年表按月二分定位，深层纪事使用本层名称与事件', () => {
    let reads = 0;
    const events = new Proxy(
        { length: 120000 },
        {
            get(target, k) {
                if (k === 'length') return target.length;
                reads++;
                return { time: Number(k) / 12 };
            }
        }
    );
    timeline.view({ ...world, events }, 4000.5);
    assert.ok(reads < 50);
    assert.equal(ui.tlEraCount.textContent, '本年 7');
    host.DeepMap.layer = { kind: 'cave' };
    timeline.view({ ...world, eraNames: ['洞穴聚落'], events: [{ time: 1, kind: 'city', text: '地底城' }] }, 1);
    timeline.toggleFeedAll(true, 'year');
    assert.match(ui.tlFeedAll.innerHTML, /洞穴聚落.*地底城/);
    assert.doesNotMatch(ui.tlFeedAll.innerHTML, /时代主题|思潮初现/);
    timeline.toggleFeedAll(false);
});

test('同月只查一次全部地块，计入起义区与名义归属，换月与换世界后更新席位', () => {
    const state = (fields = {}) => ({ born: 0, vas: [], gov: [], ...fields });
    const member = (fields = {}) => state({ vas: [1, 0], subjectTerms: [{ kind: 'submit' }], ...fields });
    const polities = [
        state({ gov: [[0, '', '', '', { id: 'elective' }]] }),
        member({ electorLog: [40, 0, 72, -1], electorOf: 0 }),
        member(),
        member(),
        member(),
        state({ rtype: 'peasant', rebelSince: 1, rebelUntil: 80, rebelTargets: [[1, 4]] }),
        member({ subjectTerms: [{ kind: 'satellite' }] })
    ];
    let scans = 0;
    const own = {
        off: [0, 0, 1, 2, 3, 4, 5, 6, 7],
        year: Array(7).fill(0),
        owner: new Proxy([0, 1, 2, 3, 5, 6, -1], {
            get(list, index) {
                scans++;
                return list[index];
            }
        })
    };
    const model = { ...world, E: 120, nR: 7, own, polities };
    timeline.view(model, 40);
    assert.equal(timeline.subjectOfficeTl(1, 40).label, '邦联选侯');
    assert.equal(timeline.subjectOfficeTl(6, 40).label, '卫星国');
    assert.equal(timeline.countAt(4, 40), 1);
    assert.equal(timeline.countAt(5, 40), 1);
    assert.equal(timeline.countAt(-1, 40), 1);
    assert.equal(scans, 7);
    assert.equal(timeline.subjectOfficeTl(1, 72).label, '邦联诸侯');
    assert.equal(timeline.subjectOfficeTl(1, 80).label, '联统成员');
    assert.equal(timeline.countAt(4, 80), 0);
    assert.equal(scans, 21);
    timeline.view({ ...model, own: { ...own, owner: [0, 1, 2, 3, 4, 6, -1] } }, 80);
    assert.equal(timeline.countAt(4, 80), 1);
    assert.equal(timeline.subjectOfficeTl(1, 80).label, '邦联诸侯');
    assert.equal(timeline.subjectOfficeTl(1, 120).label, '邦联选侯');
    assert.equal(timeline.subjectOfficeTl(1, 40).label, '邦联选侯');
});
