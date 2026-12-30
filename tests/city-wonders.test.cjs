'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = vm.createContext({ cityProjectionGLSL: '' });
for (const file of [
    'data/wonders',
    'town/prefab-kit',
    'town/civic-prefabs',
    'town/wonder-compounds',
    'town/wonder-grounds',
    'core/noise-core',
    'town/landmark-plan',
    'town/landmark-sections',
    'town/landmark-terrain',
    'app/landmark-parts',
    'app/landmark-relief',
    'app/landmark-halls',
    'app/landmark-docks',
    'app/landmark-arcana',
    'app/landmark-ruins',
    'app/landmark-depths',
    'app/landmark-underways',
    'app/landmark-reefs',
    'app/landmark-derelicts',
    'app/landmark-sea-courts',
    'app/landmark-buildings',
    'app/landmark-districts',
    'app/landmark-kits',
    'app/terrain-architecture',
    'app/terrain-settlements',
    'app/city-wonder-structures',
    'app/city-masonry',
    'app/city-ruins',
    'app/city-wonders'
]) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { DataWonders, TownWonderGrounds: grounds } = context;
const models = vm.runInContext('CityWonders', context);
function site(proto, culture, now) {
    const sk = {
        params: { architectureSeed: 235, civicCulture: culture, tradition: culture },
        key: 17,
        center: [8, -4],
        half: 1500,
        blocks: [],
        roads: [],
        bridges: []
    };
    const w = { ...proto, proto: proto.id, id: proto.id + '-qa', now, traits: [] };
    return { sk, culture, wonderInput: { wonders: [w], wonderSite: w } };
}
test('each wonder produces bounded, finite relief geometry from its measured site plan', () => {
    for (const [culture, state] of [
        ['east', 'whole'],
        ['mideast', 'ruin'],
        ['west', 'hurt']
    ]) {
        for (const proto of DataWonders.PROTOS) {
            const r = site(proto, culture, state);
            const [plan] = models.plans(r);
            assert.equal(plan?.proto, proto.id);
            const mesh = models.build(plan, culture);
            const data = mesh.data;
            assert.ok(data.length > 0 && data.length % 24 === 0, proto.id);
            assert.ok(data.every(Number.isFinite), proto.id + ' ' + culture + ' ' + state + ' invalid vertex');
            assert.ok(mesh.right > mesh.left && mesh.bottom > mesh.top);
            let high = 0;
            for (let i = 2; i < data.length; i += 8) high = Math.max(high, data[i]);
            assert.ok(high > 0.5 && high < 1000, proto.id + ' height ' + high);
        }
    }
});
test('金字塔主塔保留多层石砌台阶且网格规模受控', () => {
    const [plan] = models.plans(site(DataWonders.PROTO_BY_ID['tomb-pyramid'], 'east', 'whole'));
    const main = plan.ops.find((op) => op.type === 'pyramid' && op.role === 'principal');
    assert.ok(main);
    const { data } = models.build({ ...plan, ops: [main] }, 'east');
    const heights = new Set();
    for (let i = 2; i < data.length; i += 8) heights.add(Math.round(data[i] * 10));
    assert.ok(heights.size > 40, '层高数 ' + heights.size);
    assert.ok(data.length / 24 < 10000, '三角形数 ' + data.length / 24);
});
test('奇观台基、塔身与各层压顶没有争抢深度的重叠顶面', () => {
    const [plan] = models.plans(site(DataWonders.PROTO_BY_ID['sanc-complex'], 'east', 'whole'));
    const cases = [
        ['terrace', [-50, -50, 100, 100, { h: 4 }], [4]],
        ['courtyardEnclosure', [-50, -50, 100, 100, { h: 0, wallW: 2 }], [3, 3.72]],
        ['tower', [0, 0, 12, { h: 60, tiers: 3 }], [16.4, 32.8, 49.2]]
    ];
    for (const kind of ['stepped', 'ziggurat', 'frustum'])
        cases.push(['pyramid', [0, 0, 100, { kind, h: 40, tiers: 5 }], [8, 16, 24, 32, 40]]);
    for (const [type, args, levels] of cases) {
        const op = { id: 1, zone: 'core', type, args };
        const { data } = models.build({ ...plan, ops: [op] }, 'east');
        for (const z of levels) {
            const colors = new Set();
            for (let i = 0; i < data.length; i += 24) {
                if ([2, 10, 18].every((k) => Math.abs(data[i + k] - z) < 1e-5))
                    colors.add(data.slice(i + 3, i + 6).join(','));
            }
            assert.equal(colors.size, 1, JSON.stringify(args) + ' at ' + z);
        }
    }
});
test('石窟陵墓配院只铺地砖，三维不重建遮住水池和遗迹的整块高台', () => {
    for (const state of ['whole', 'hurt', 'ruin', 'lost']) {
        const [plan] = models.plans(site(DataWonders.PROTO_BY_ID['tomb-rockcut'], 'east', state));
        const courts = plan.ops.filter((op) => op.type === 'terrace' && op.zone === 'annex' && op.supportedBy == null);
        assert.ok(courts.length > 0, state);
        const supports = new Set(courts.map((op) => op.id));
        const detail = plan.ops.filter((op) => supports.has(op.supportedBy));
        assert.ok(detail.length > 0);
        const mesh = (ops) => models.build({ ...plan, ops }, 'east').data;
        assert.equal(mesh(courts).length, 0, state);
        assert.deepEqual(mesh([...courts, ...detail]), mesh(detail), state);
    }
});

test('an integrated compound uses the same reserved precinct and orientation for the floor and mesh', () => {
    const r = site(DataWonders.PROTO_BY_ID['palace-grand'], 'east', 'whole');
    delete r.wonderInput.wonderSite;
    const w = r.wonderInput.wonders[0];
    r.sk.wonderPrecincts = [{ wonderId: w.id, x: 80, y: 310, bw: 152, bd: 110, angle: Math.PI / 2 }];
    const [p] = models.plans(r);
    assert.equal(p.plot.x, 80);
    assert.equal(p.plot.y, 310);
    assert.equal(p.plot.angle, Math.PI / 2);
    assert.equal(models.plans(r)[0], p);
    const mesh = models.build(p, 'east');
    assert.ok(mesh.left < 80 && mesh.right > 80 && mesh.top < 310 && mesh.bottom > 310);
    assert.equal(grounds.scenePlans(r, r.sk, null).length, 0);
});

test('残损、废墟和湮灭保留原址，断柱与坍塌不随重绘改变', () => {
    const peak = (mesh) => mesh.data.reduce((h, v, i) => (i % 8 === 2 ? Math.max(h, v) : h), 0);
    const [plan] = models.plans(site(DataWonders.PROTO_BY_ID['palace-grand'], 'east', 'whole'));
    const hall = { type: 'hall', id: 1, role: 'principal', zone: 'core', args: [0, 0, 48, 20, { h: 17 }] };
    const build = (state, lost = false) => models.build({ ...plan, ops: [hall], state, lost }, 'east');
    const intact = build('active'),
        hurt = build('hurt'),
        ruin = build('ruin'),
        lost = build('ruin', true);
    assert.ok(peak(intact) > peak(hurt) && peak(hurt) > peak(ruin) && peak(ruin) > peak(lost));
    assert.deepEqual(ruin.data, build('ruin').data);
    const [gone] = models.plans(site(DataWonders.PROTO_BY_ID['tomb-pyramid'], 'east', 'lost'));
    assert.equal(gone.lost, true);
    const ruins = vm.runInContext('CityRuins', context);
    const siteMesh = (decay) =>
        ruins.heritage(
            {
                params: { seed: 123 },
                remnants: { walls: [0, 0, 10, 0], foundations: [5, 4, 11, 4, 11, 9, 5, 9], roofs: [], decay }
            },
            'capital'
        );
    assert.ok(peak(siteMesh(0)) > peak(siteMesh(1)));
    assert.ok(siteMesh(0.6).data.every(Number.isFinite));
});

function district(proto, now, seed, bw, bd) {
    const r = site(proto, 'east', now);
    delete r.wonderInput.wonderSite;
    const item = r.wonderInput.wonders[0];
    item.size = { w: bw, d: bd, h: 54 };
    item.worldSeed = seed;
    r.sk.wonderPrecincts = [
        { wonderId: item.id, x: 21, y: -76, bw, bd, angle: 0.57, mode: proto.waterfront ? 'harbor' : 'urban' }
    ];
    const [p] = models.plans(r);
    const plots = p.ops.filter((op) => op.type === 'districtBuilding').map((op) => op.args[4]);
    return { p, plots, r };
}

test('地下与海底的基脚沉积随原地块转向，旧址不混入地表草色', (t) => {
    // Only observe the floor texture. The 2D building sprites need a DOM canvas.
    t.mock.method(context.LandmarkKits, 'drawLot', () => {});
    function floor(id, state, city3d) {
        const { p, r } = district(DataWonders.PRECINCT_BY_ID[id], state, 362986652, 238, 205);
        const stack = [],
            marks = new Set(),
            colors = new Set();
        const pen = new Proxy(
            {
                save: () => stack.push([]),
                restore: () => stack.pop(),
                translate: (x, y) => stack.at(-1).push(x, y),
                rotate: (a) => stack.at(-1).push(a),
                createRadialGradient: () => ({ addColorStop() {} }),
                ellipse() {
                    colors.add(this.fillStyle);
                    marks.add(stack.flat().join());
                }
            },
            { get: (obj, k) => obj[k] ?? (() => {}) }
        );
        grounds.drawWorldLayer(pen, r.sk, r.wonderInput, 1, 1, r, city3d);
        if (id !== 'arena-moot') {
            const { x, y, angle } = p.frame;
            const lots = p.ops.filter((op) => op.type === 'districtBuilding' && op.role !== 'foundation');
            const expected = new Set(lots.map(({ turn }) => [x, y, angle, turn.x, turn.y, turn.angle].join()));
            assert.ok(expected.size > 1);
            assert.deepEqual(marks, expected, id + ' ' + state);
        }
        return colors;
    }
    const grass = floor('arena-moot', 'lost', false);
    assert.equal(grass.size, 3);
    for (const state of ['whole', 'ruin', 'lost']) {
        const cave = floor('cave-rootpalace', state, false);
        const sea = floor('sea-hatchery', state, false);
        assert.deepEqual(floor('cave-rootpalace', state, true), cave);
        assert.deepEqual(floor('sea-hatchery', state, true), sea);
        assert.notDeepEqual(cave, sea);
        for (const color of grass) assert.ok(!cave.has(color) && !sea.has(color));
    }
});

test('地表、地下、海底人文奇观逐栋占地，不同种子改变布局，不因建筑损毁重排位置', () => {
    const districts = vm.runInContext('LandmarkDistricts', context);
    const protos = Object.values(DataWonders.PRECINCT_BY_ID).filter((row) => row.kit);
    assert.equal(protos.length, 40);
    assert.equal(protos.filter((row) => row.deep).length, 14);
    for (const proto of protos) {
        const id = proto.id;
        assert.ok(districts.has(id), id);
        for (const [bw, bd] of [
            [82, 151],
            [179, 121],
            [201, 206]
        ]) {
            const sample = (seed, state = 'whole') => district(proto, state, seed, bw, bd);
            const { p, plots } = sample(17);
            assert.ok(plots.length >= 7 && plots.some((q) => q.role === 'principal'), id);
            assert.equal(p.occStats.conflicts + p.occStats.outOfBounds, 0, id);
            const expected = districts
                .plan(id, p.formSeed, bw, bd, 54, proto.tradition || 'east', () => true)
                .filter((q) => q.role !== 'walk');
            assert.deepEqual(
                plots.map((q) => q.form),
                expected.map((q) => q.form),
                id
            );
            const placement = ({ plots }) =>
                plots.map(({ x, y, w, d, h, angle, kind }) => [x, y, w, d, h, angle, kind]);
            const original = placement({ plots });
            assert.deepEqual(placement(sample(17, 'ruin')), original, id);
            assert.deepEqual(placement(sample(17, 'lost')), original, id);
            const variants = [24, 91, 229, 512].map((seed) => placement(sample(seed)));
            assert.ok(
                variants.some((v) => JSON.stringify(v) !== JSON.stringify(original)),
                id
            );
        }
    }
});
test('沉船纪念城在狭长海床上保留两座入口灯楼，廊道和侧厅不会挤掉它们', () => {
    const proto = DataWonders.PRECINCT_BY_ID['sea-wrecks'];
    for (const [width, depth] of [[82, 151], [150, 83], [309, 309]]) {
        for (const seed of [0, 13, 32, 53, 103]) {
            const { p, plots } = district(proto, 'whole', seed, width, depth);
            const gate = plots.filter((q) => q.kind === 'chainHouse' && q.y > depth * 0.3 && Math.abs(q.x) < width * 0.15);
            assert.equal(gate.length, 2);
            assert.ok(gate[0].x * gate[1].x < 0);
            assert.equal(p.occStats.conflicts + p.occStats.outOfBounds, 0);
        }
    }
});

test('人文建筑群的三维残迹分两阶段，浅基不再保留完好楼阁和高帆', () => {
    const peak = (mesh) => mesh.data.reduce((h, v, i) => (i % 8 === 2 ? Math.max(h, v) : h), 0);
    for (const proto of Object.values(DataWonders.PRECINCT_BY_ID).filter((row) => row.kit)) {
        const states = ['whole', 'ruin', 'lost'].map((now) => {
            const { p } = district(proto, now, 362986652, 179, 164);
            const mesh = models.build(p, 'east');
            assert.ok(mesh.data.length && mesh.data.every(Number.isFinite), proto.id + ' ' + now);
            return peak(mesh);
        });
        assert.ok(states[0] > states[1] && states[1] > states[2], proto.id + ' ' + states);
    }
});

test('旧宫殿和遗迹保留原基址，不会在旧址留下完整的楼阁、树冠或高台', () => {
    const peak = (mesh) => mesh.data.reduce((h, v, i) => (i % 8 === 2 ? Math.max(h, v) : h), 0);
    for (const proto of DataWonders.PROTOS.filter((row) => !row.kit)) {
        const [ruin, lost] = ['ruin', 'lost'].map((now) => models.plans(site(proto, 'east', now))[0]);
        assert.deepEqual(lost.frame, ruin.frame, proto.id);
        const remains = models.build(lost, 'east');
        assert.ok(remains.data.length > 0 && remains.data.every(Number.isFinite), proto.id);
        assert.ok(peak(remains) < peak(models.build(ruin, 'east')), proto.id);
        for (const op of lost.ops) {
            for (const piece of op.traces ?? []) {
                assert.equal(piece.id, op.id);
                assert.equal(piece.args[4].role, op.type);
                assert.equal(piece.args[4].kind, 'vestige');
            }
        }
    }
});

test('化剑碑园整条水道逐点贴合场地，门楼仍用同一基座', () => {
    const proto = DataWonders.PRECINCT_BY_ID['magic-blades'];
    const { p } = district(proto, 'whole', 822507608, 247, 294);
    for (const kind of ['rivulet', 'gatehouse']) {
        const ops = p.ops.filter((op) => op.type === 'districtBuilding' && op.args[4].kind === kind);
        const { data } = models.build({ ...p, ops }, 'east');
        assert.ok(data.length);
        for (let i = 0; i < data.length; i += 8) {
            const base = kind === 'rivulet' ? i : 6;
            assert.equal(data[i + 6], data[base], kind);
            assert.equal(data[i + 7], data[base + 1], kind);
        }
    }
});

test('千绳长廊、百梦医坊、化剑碑园的院路从门口连到两翼，避让绳架、水道和花圃', () => {
    const overlap = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.d + b.d;
    for (const [id, w, d] of [
        ['harbor-ropes', 165, 95],
        ['harbor-ropes', 76, 44],
        ['magic-dream', 308, 265],
        ['magic-blades', 247, 294]
    ])
        for (const seed of [17, 31, 672, 362986652]) {
            const { p, plots } = district(DataWonders.PRECINCT_BY_ID[id], 'whole', seed, w, d);
            const walks = p.ops
                .filter((op) => op.role === 'district-walk')
                .map((op) => ({ x: op.turn.x, y: op.turn.y, w: op.args[2], d: op.args[3] }));
            const entrance = walks.find((q) => !q.x && q.y + q.d / 2 >= d / 2 - 0.01);
            const tag = id + ' ' + seed;
            const gate = plots.find((q) => q.role === 'foregate');
            assert.equal(p.occStats.rejected.occupied, 0, tag);
            assert.ok(entrance && gate && overlap(entrance, gate), tag);
            const linked = new Set([entrance]);
            for (const road of linked) for (const q of walks) if (overlap(road, q)) linked.add(q);
            assert.equal(linked.size, walks.length, tag);
            for (const s of [-1, 1])
                assert.ok(
                    walks.some((q) => q.x * s > 0 && q.d > d * 0.45),
                    tag
                );
            for (const q of plots) {
                if (['ropewalk', 'rivulet', 'garden'].includes(q.kind))
                    assert.ok(
                        walks.every((road) => !overlap(road, q)),
                        tag + ' ' + q.kind
                    );
                if (q.kind !== 'cocoon') continue;
                const radius = Math.min(q.w, q.d) * 0.47;
                assert.ok(
                    walks.some((road) => road.y === q.y && Math.abs(q.x - road.x) < road.w / 2 + radius),
                    tag
                );
            }
        }
});
