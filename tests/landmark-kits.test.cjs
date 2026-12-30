'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const g = vm.createContext({});
g.window = g.self = g;
for (const part of [
    'data/wonders',
    'data/naturals',
    'app/magic-settings',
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
    'app/landmark-kits'
]) {
    const filename = path.join(__dirname, '../site/engine', part + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), g, { filename });
}
const kit = g.LandmarkKits;
const built = g.DataWonders.PROTOS.filter((p) => p.kit).map((p) => p.id);
const natural = g.DataNaturals.PROTOS.filter((p) => p.kit).map((p) => p.id);
const deep = [
    'cave-lamps',
    'sea-bell',
    'cave-hourglass',
    'sea-mother',
    'cave-pillars',
    'cave-cascades',
    'cave-roses',
    'cave-fossils',
    'cave-lifts',
    'cave-quay',
    'cave-pottery',
    'cave-sunshaft',
    'cave-rootpalace',
    'cave-archive',
    'cave-pearl',
    'cave-sleeper',
    'sea-bluehole',
    'sea-whalefall',
    'sea-brine',
    'sea-fans',
    'sea-hatchery',
    'sea-weavers',
    'sea-smelter',
    'sea-wrecks',
    'sea-throne',
    'sea-vortex',
    'sea-moons',
    'sea-harp',
    'cave-curtains',
    'cave-breath',
    'cave-roots',
    'sea-ribbons',
    'sea-pumice',
    'sea-snow'
];
const ids = [...built, ...natural, ...deep];

test('新增造型覆盖地表、人文、地下和海底，大小两档模型均非空且轮廓独立', () => {
    assert.deepEqual([built.length, natural.length, deep.length, new Set(ids).size], [26, 20, 34, 80]);
    assert.equal(kit.model('unknown', true), undefined);
    assert.equal(kit.model('constructor', true), undefined);
    for (const fine of [false, true]) {
        const shapes = new Set();
        for (const id of ids) {
            const model = kit.model(id, fine);
            assert.ok(model.length > 6, id);
            let height = 0;
            for (const [ink, a, b, c] of model) {
                assert.ok(Number.isInteger(ink) && ink >= 0 && ink <= 0xffffff, id);
                for (const [x, y, z] of [a, b, c]) {
                    assert.ok(Number.isFinite(x + y + z), id);
                    height = Math.max(height, z);
                }
            }
            const key = JSON.stringify(model.map(([, ...xyz]) => xyz));
            assert.ok(!shapes.has(key), id);
            shapes.add(key);
            assert.ok(height > 0, id);
            if (fine) assert.equal(kit.height(id), height, id);
        }
    }
});

test('地表巨景使用专属比例，地下和海底不再提供覆盖格圆斑图层', () => {
    assert.equal(natural.filter(kit.giant).length, 6);
    assert.ok(kit.width('magic-tortoise', 42) > kit.width('nat-dunes', 42));
    assert.ok(deep.every((id) => !kit.giant(id)));
    assert.equal('patch' in kit, false);
});

test('指定组合在世界码往返后保留新旧地表巨景与独立地图开关，拒绝错误或重复的选项', () => {
    const m = g.MagicSettings;
    const kinds = [...g.DataNaturals.ancientKinds, ...g.DataNaturals.giantKinds];
    assert.equal(new Set(kinds).size, 15);
    for (const selected of [['tortoise'], ['tree', 'veil', 'tidewall'], kinds]) {
        const input = {
            ...m.defaults(),
            terrain: true,
            ancient: 'custom',
            ancientKinds: selected,
            cave: true,
            seabed: false
        };
        const code = m.encode(input);
        const copy = m.decode(code);
        assert.deepEqual([...copy.ancientKinds], selected);
        assert.equal(copy.cave, true);
        assert.equal(copy.seabed, false);
        assert.equal(m.encode(copy), code);
    }
    for (const invalid of [[], ['tortoise', 'tortoise'], ['sea-harp'], ['mistflowers']]) {
        assert.throws(() => m.encode({ ...m.defaults(), ancient: 'custom', ancientKinds: invalid }), /远古地貌/);
    }
});

function structure(id, fine, form) {
    // Geometry only. A change of tint must not make two copies count as distinct.
    const faces = kit.model(id, fine, form);
    let profile = 0,
        area = 0,
        maxZ = 0;
    for (const [, a, b, c] of faces)
        for (const [x, y, z] of [a, b, c]) {
            profile += x * x + 2 * y * y + 3 * z * z;
            area += x * y + 2 * y * z + 3 * x * z;
            maxZ = Math.max(maxZ, z);
        }
    assert.ok(Number.isFinite(profile + area), id);
    assert.ok(maxZ > 0, id);
    if (fine) assert.equal(kit.height(id, form), maxZ, id);
    return [faces.length, profile.toFixed(2), area.toFixed(2), maxZ.toFixed(2)].join('/');
}

test('80 种预制件随个体和世界变化，远近两档都保持结构差异，淘汰缓存后仍可复现', () => {
    const instances = Array.from({ length: 6 }, (_, i) => kit.seed(362986652, 'w_' + (i + 1)));
    assert.equal(new Set(instances).size, instances.length);
    assert.notEqual(kit.seed(20032, 'w_1'), instances[0]);
    const first = new Map();
    for (const id of ids) {
        for (const fine of [false, true]) {
            const forms = instances.map((value) => structure(id, fine, value));
            assert.ok(new Set(forms).size >= 4, id + ' ' + fine);
            first.set(id + fine, forms[0]);
        }
    }
    for (const id of ids)
        for (const fine of [false, true]) {
            assert.equal(structure(id, fine, kit.seed(362986652, 'w_1')), first.get(id + fine), id);
        }
});

test('地形的预览和精细网格可以按任意顺序生成并独立复用', () => {
    for (const fine of [true, false]) {
        const form = fine ? 150617174 : 194407881;
        const first = kit.model('magic-belfry', fine, form, true);
        const next = kit.model('magic-belfry', !fine, form, true);
        assert.ok((fine ? first : next).length > (fine ? next : first).length);
        assert.equal(kit.model('magic-belfry', fine, form, true), first);
    }
});

function mockCanvas(t) {
    g.document = {
        createElement(tag) {
            assert.equal(tag, 'canvas');
            return {
                getContext() {
                    return this;
                },
                createImageData(w, h) {
                    return { data: new Uint8ClampedArray(w * h * 4) };
                },
                putImageData(image) {
                    this.pixels = image.data;
                }
            };
        }
    };
    t.after(() => delete g.document);
}

test('平面和斜视按实例缓存，长拱、码头和外露的吊架均不触碰画框', (t) => {
    mockCanvas(t);
    function capture(id, view, index) {
        let result;
        const context = {
            drawImage(image) {
                result = image;
            }
        };
        kit.draw(context, id, 0, 0, 100, view, false, kit.seed(362986652, 'w_' + index));
        assert.ok(result, id);
        return result;
    }
    function silhouette({ width, height, pixels }) {
        const rows = new Uint32Array(height);
        let edge = 0;
        for (let i = 0; i < width * height; i++) {
            const alpha = pixels[4 * i + 3];
            if (!alpha) continue;
            const x = i % width;
            const y = Math.floor(i / width);
            if (!x || !y || x === width - 1 || y === height - 1) edge++;
            if (alpha === 255) rows[y]++;
        }
        assert.equal(edge, 0);
        assert.ok(rows.some((n) => n > 10));
        return rows;
    }
    for (const id of ['nat-arches', 'harbor-slips', 'harbor-tidewheels']) {
        for (const view of ['plan', 'atlas']) {
            const a = capture(id, view, 1);
            const b = capture(id, view, 2);
            assert.notDeepEqual(silhouette(a), silhouette(b), id + '/' + view);
            assert.strictEqual(capture(id, view, 1), a);
        }
    }
});

test('环海保留朝外的缺口，环盆闭合，山脊和岩核随个体共同变化', () => {
    const profiles = new Set();
    for (let i = 0; i < 24; i++) {
        const key = kit.seed(362986652, i);
        const gulf = kit.basinProfile(key, false);
        const basin = kit.basinProfile(key, true);
        assert.ok(gulf.rim.length < basin.rim.length);
        assert.ok(gulf.pool > basin.pool);
        const opening = ({ x, y }) => Math.cos(Math.atan2(y, x) - gulf.gate) > Math.cos(0.45);
        assert.ok(basin.rim.some(opening));
        assert.ok(!gulf.rim.some(opening));
        assert.deepEqual(kit.basinProfile(key, false), gulf);
        profiles.add([gulf.rim.length, basin.rim.length, gulf.crags.length].join('/'));
    }
    assert.ok(profiles.size > 6);
});

const terrain = vm.runInContext('LandmarkTerrain', g);
function survey(id, form) {
    const half = 1100,
        nf = 81;
    const sea = ['nat-smokers', 'magic-tortoise', 'magic-tidewall'].includes(id);
    const elevation = sea ? -48 : 34;
    const grid = {
        nf,
        cf: (2 * half) / (nf - 1),
        dem: new Float32Array(nf * nf).fill(elevation),
        depth: new Float32Array(nf * nf).fill(-elevation),
        kind: new Uint8Array(nf * nf).fill(Number(sea)),
        wd: new Float32Array(nf * nf).fill(sea ? -1000 : 1000)
    };
    const strata = terrain.sculpt(grid, { id, form, half, siteHalf: half, heading: 1.45, seaHeading: 2.06 });
    return { grid, strata, elevation };
}

test('海蚀连拱的碎浪只落在海面，避开岬根和各座拱脚', () => {
    const id = 'nat-arches',
        nf = 373,
        half = 1680,
        cf = (2 * half) / (nf - 1);
    for (const form of [kit.seed(362986652, 'n_a2bbab'), 1772415421, 14993070]) {
        const kind = new Uint8Array(nf * nf);
        const { site } = terrain.sculpt(
            {
                nf,
                cf,
                kind,
                dem: new Float32Array(nf * nf),
                depth: new Float32Array(nf * nf),
                wd: new Float32Array(nf * nf)
            },
            { id, form, half, siteHalf: 1120, heading: 0, seaHeading: Math.PI / 2 }
        );
        const cell = (p) => Math.round((p * site.unit + half) / cf);
        const foam = kit.model(id, true, form, true).filter(([ink]) => ink === 0x8ec2bc);
        assert.ok(foam.length);
        for (const [, ...points] of foam) {
            for (const [x, y] of points) assert.equal(kind[cell(x) + nf * cell(y)], 1);
        }
    }
});

test('黑烟柱裙脚、矿物台阶和喷口共用一张闭合外壳，避开邻柱预留距离', () => {
    for (let key = 0; key < 6; key++) {
        const edges = new Map();
        for (const [, ...face] of kit.part({ type: 'smoker', key })) {
            if (face[0].alpha !== undefined) continue;
            for (const [i, p] of face.entries()) {
                const q = face[(i + 1) % 3];
                assert.ok(Math.hypot(p[0], p[1]) <= 0.26 + 1e-8, '超出沿裂隙布置时保留的半径');
                if (!edges.has(p)) edges.set(p, new Set());
                assert.ok(!edges.get(p).has(q), '同向三角面重复');
                edges.get(p).add(q);
            }
        }
        const reached = new Set([edges.keys().next().value]);
        for (const p of reached) {
            for (const q of edges.get(p)) {
                assert.ok(edges.get(q).has(p), '矿壳存在开口或反面');
                reached.add(q);
            }
        }
        assert.equal(reached.size, edges.size, '喷口和台阶必须与烟柱本体连续相接');
    }
});

test('黑烟柱缘裂隙聚集，烟流同向且扩展的海床没有第二层海面', () => {
    const nf = 129,
        half = 2200;
    const count = nf * nf;
    const outcrops = new Set();
    for (const form of [715, 63872, 362986652]) {
        const grid = {
            nf,
            cf: (2 * half) / (nf - 1),
            dem: new Float32Array(count).fill(-4000),
            depth: new Float32Array(count).fill(4000),
            kind: new Uint8Array(count).fill(1),
            wd: new Float32Array(count).fill(-2200)
        };
        const { site } = terrain.sculpt(grid, {
            id: 'nat-smokers',
            form,
            half,
            siteHalf: half / 2,
            heading: 2.01,
            seaHeading: 0.73
        });
        assert.ok(grid.kind.every((k) => !k));
        assert.ok(grid.depth.every((v) => v < 0));
        assert.ok(grid.dem.every((z) => z < -3000 && z > -5000));
        const mouths = site.features.filter((f) => f.type === 'smoker');
        assert.ok(mouths.length > 4);
        assert.equal(new Set(mouths.map((p) => p.angle)).size, 1);
        const heights = mouths.map((p) => p.size);
        assert.ok(Math.max(...heights) > 2 * Math.min(...heights));
        const colonies = site.features.filter((f) => f.type === 'sulphide');
        assert.ok(colonies.length > mouths.length);
        for (const [i, vent] of mouths.entries()) {
            for (const peer of mouths.slice(i + 1)) {
                const d = Math.hypot(vent.x - peer.x, vent.y - peer.y);
                assert.ok(d >= 0.24 * (vent.size + peer.size), '次喷口挤进主喷口');
            }
            for (const colony of colonies) {
                const d = Math.hypot(vent.x - colony.x, vent.y - colony.y);
                assert.ok(d >= 0.25 * vent.size + 0.54 * colony.size, '管虫群落点被烟柱底座吞没');
            }
        }
        outcrops.add(JSON.stringify(mouths.map((p) => [p.x, p.y])));
    }
    assert.equal(outcrops.size, 3);
});

test('逆雪山麓的风雪沿山沟抬升，高处为板岩碎屑', () => {
    for (const form of [1, 9, 44, 102, 3567, 716441607]) {
        const { grid, strata } = survey('magic-risesnow', form);
        const { nf, cf, dem } = grid;
        const features = strata.site.features;
        assert.ok(features.some((f) => f.type === 'shale'));
        assert.ok(!features.some((f) => f.type === 'tumbled'));
        let rising = 0;
        const streams = features.filter((f) => f.type === 'snow');
        assert.ok(streams.length > 30);
        for (const { x, y, angle } of streams) {
            const h = (t) =>
                dem[
                    Math.round((y + 1100) / cf + t * Math.sin(angle)) * nf +
                        Math.round((x + 1100) / cf + t * Math.cos(angle))
                ];
            if (h(3) > h(-3)) rising++;
        }
        assert.ok(rising > streams.length * 0.72, '雪流走向应以向上为主 ' + form + ' ' + rising + '/' + streams.length);
    }
});

test('云上长河的两端与岛内水面同高，每道瀑布的溢流线都和河面共用边缘', () => {
    const plan = vm.runInContext('LandmarkPlan', g);
    const patterns = new Set();
    for (const form of [1, 55, 632, 1128, 701, 3521]) {
        const { flow, inlet, basins } = plan.aerialRiver(form);
        patterns.add(basins.length);
        for (const end of [0, 1]) {
            assert.deepEqual(flow(end, -1), flow(end, 1));
            for (const d of [0.02, 0.054, 0.089, 0.117, 0.154]) {
                for (const bank of [-1, 1]) {
                    const [x, y, z] = flow(Math.abs(end - d), bank);
                    const shore = inlet(x, y);
                    assert.ok(Math.abs(shore.distance) < 1e-7 && Math.abs(shore.z - z) < 1e-7);
                }
            }
        }
        for (const fine of [false, true]) {
            const mesh = kit.model('magic-skywater', fine, form, true);
            const at = (p) => p.map((n) => n.toFixed(6)).join('/');
            const river = new Map(),
                lips = new Map();
            for (const [, a, b, c] of mesh) {
                for (const p of [a, b, c]) {
                    if (p[2] > 2 && p.tint !== undefined) {
                        if (p.alpha === undefined) river.set(at(p), p.tint);
                        if (p.alpha === 1) lips.set(at(p), p.tint);
                    }
                }
            }
            for (const { t, side } of basins) {
                const source = flow(t, side);
                const near = [...lips].filter(([id]) => {
                    const [x, y] = id.split('/').map(Number);
                    return Math.hypot(x - source[0], y - source[1]) < 1.72;
                });
                assert.ok(near.length >= 3, '缺少溢流线 ' + form + '/' + t);
                for (const [id, tint] of near) assert.equal(river.get(id), tint, '河瀑接缝 ' + id);
            }
        }
    }
    assert.equal(patterns.size, 2);
});

test('地形组件的平面足迹与三维共用米制比例，烟羽、塔影留白不缩小岩基', (t) => {
    mockCanvas(t);
    for (const type of ['smoker', 'pumice', 'reefTower']) {
        for (let key = 0; key < 6; key++) {
            const crop = { type, key, x: 12, y: -7, angle: 0, size: 32 };
            const bounds = [Infinity, Infinity, -Infinity, -Infinity];
            function include(box, x, y) {
                box[0] = Math.min(box[0], x);
                box[1] = Math.min(box[1], y);
                box[2] = Math.max(box[2], x);
                box[3] = Math.max(box[3], y);
            }
            for (const [, a, b, c] of kit.part(crop)) {
                if (a.alpha !== undefined) continue;
                for (const [x, y] of [a, b, c]) include(bounds, x * crop.size, y * crop.size);
            }
            let seen = 0;
            const ctx = {
                save() {},
                restore() {},
                rotate() {},
                translate(x, y) {
                    assert.deepEqual([x, y], [crop.x, crop.y]);
                },
                drawImage({ pixels, width, height }, left, top, w, h) {
                    const actual = [Infinity, Infinity, -Infinity, -Infinity];
                    const pitch = w / width;
                    assert.ok(Math.abs(h / height - pitch) < 1e-10);
                    for (let i = 0; i < width * height; i++) {
                        if (pixels[4 * i + 3] !== 255) continue;
                        include(
                            actual,
                            left + ((i % width) + 0.5) * pitch,
                            top + (Math.floor(i / width) + 0.5) * pitch
                        );
                    }
                    // The thinnest fan tips can be smaller than one pixel. Bound the
                    // footprint error in metres, including when the cache size changes.
                    const tolerance = type === 'reefTower' ? 0.035 * w : 2 * pitch;
                    for (let j = 0; j < 4; j++) {
                        assert.ok(
                            Math.abs(bounds[j] - actual[j]) < tolerance,
                            type + '/' + key + ' ' + bounds + ' vs ' + actual
                        );
                    }
                    seen++;
                }
            };
            kit.drawOutcrops(ctx, { features: [crop] });
            assert.equal(seen, 1);
        }
    }
});

test('长幔的投影与最远薄片完整入图，平面原点和比例保持不动', (t) => {
    mockCanvas(t);
    for (const form of [759781417, 2621098161]) {
        const id = 'magic-veil';
        const baseSize = 16 / 0.486;
        let width;
        kit.draw(
            {
                drawImage(canvas, x, y, w, h) {
                    assert.equal(x + w * 0.5, 0);
                    assert.equal(y + w, 0);
                    assert.equal(h, 1.5 * w);
                    width = w;
                }
            },
            id,
            0,
            0,
            baseSize,
            'plan',
            'whole',
            form,
            true
        );
        let extent = 16;
        for (const [, a, b, c] of kit.model(id, true, form, true)) {
            for (const [x, y, z] of [a, b, c]) {
                extent = Math.max(extent, Math.abs(x), Math.abs(x + 0.32 * z), y, y + 0.25 * z, -0.5 * y);
            }
        }
        assert.ok(width > baseSize);
        assert.ok(Math.abs(0.486 * width - extent) < 1e-6);
    }
});

test('负岳巨龟的平面图在裸露海岸截断鳍和颈，保留海上轮廓和岛上水系', (t) => {
    mockCanvas(t);
    const plan = vm.runInContext('LandmarkPlan', g);
    for (const form of [205, 1218, 8742]) {
        const { surface, radius } = plan.carapace(form);
        let image;
        kit.draw(
            {
                drawImage(c) {
                    image = c;
                }
            },
            'magic-tortoise',
            0,
            0,
            16 / 0.486,
            'plan',
            'whole',
            form,
            true
        );
        const { width: w, pixels } = image;
        let sea = 0,
            stream = 0;
        for (let j = Math.round(w * 0.589); j < w * 1.41; j += 3)
            for (let i = 2; i < w; i += 3) {
                const dest = (j * w + i) * 4;
                if (!pixels[dest + 3]) continue;
                const x = ((i + 0.5 - w * 0.5) * 16) / (w * 0.486),
                    y = ((j + 0.5 - w) * 16) / (w * 0.486);
                if (radius(x, y) > 1.055) {
                    sea++;
                    continue;
                }
                if (surface(x, y).z < 0.1) continue;
                // On dry terrain only the river (blue-green) may cover the ground.
                const r = pixels[dest],
                    b = pixels[dest + 2];
                assert.ok(b > r + 13, '穿过海岸 ' + [x, y]);
                stream++;
            }
        assert.ok(sea > 540 && stream > 43);
    }
});

test('折帆水门沿实测下泄方向逐闸消落，坡岸、废弃河段和上下游仍连续', () => {
    const plan = vm.runInContext('LandmarkPlan', g);
    const nf = 245,
        cf = 6,
        extent = (nf - 1) * cf * 0.5;
    const datum = 130;
    const size = { w: 154, d: 237 };
    const id = 'w_4a1484',
        worldSeed = 362986652;
    const width = size.w * 1.32;
    const locks = plan.flight(plan.seed(worldSeed, id), width, size.d * 1.32);
    const { bays, pitch, middle, sill } = locks;
    for (const [entryHeading, drop] of [
        [0, 12.73],
        [-0.317, 28.19],
        [2.1, 48]
    ]) {
        const c = Math.cos(entryHeading),
            s = Math.sin(entryHeading);
        const at = (u, v) => index(u * c - v * s, u * s + v * c);
        function index(x, y) {
            return Math.round((y + extent) / cf) * nf + Math.round((x + extent) / cf);
        }
        for (const now of ['whole', 'ruin', 'lost']) {
            const dem = new Float32Array(nf * nf).fill(datum);
            const depth = new Float32Array(dem.length);
            const kind = new Uint8Array(dem.length);
            const { pts, mouth } = terrain.lockReach({ dem, depth, kind, nf, cf }, datum, {
                id,
                worldSeed,
                size,
                compoundRadius: 234,
                entryHeading,
                now,
                drop,
                upstreamWidth: 39.9,
                downstreamWidth: 59.4
            });
            assert.equal(mouth, false);
            const surface = (i) => {
                assert.equal(kind[i], 3);
                assert.ok(depth[i] > 0);
                return dem[i] + depth[i];
            };
            const along = (i) => {
                const j = 3 * (i + 124);
                return surface(index(pts[j], pts[j + 1]));
            };
            assert.ok(Math.abs(along(-79) - along(79) - drop) < drop * 0.012);
            assert.ok(pts[(124 - 79) * 3 + 2] < pts[(124 + 79) * 3 + 2]);
            for (let i = 0; i < bays; i++) {
                const a = surface(at(middle(i) - pitch * 0.22, 0));
                const b = surface(at(middle(i) + pitch * 0.22, 0));
                if (now === 'whole') {
                    assert.ok(Math.abs(a - b) < 0.001);
                    assert.ok(Math.abs(a - datum - drop * 0.788 * (0.5 - i / (bays - 1))) < 0.001);
                } else assert.ok(a > b);
                for (const sign of [-1, 1]) {
                    const v = sign * width * 0.41;
                    const bank = at(middle(i), v);
                    assert.equal(kind[bank], 0);
                    assert.equal(depth[bank], 0);
                    if (i) assert.ok(Math.abs(dem[at(sill(i) - cf, v)] - dem[at(sill(i) + cf, v)]) < 2 * cf * 0.354);
                }
            }
        }
    }
});

test('镜盐荒台只在盐池内部蓄水，不在外围接缝造出悬空水面', () => {
    for (const form of [1, 923, 14413]) {
        const { grid, strata } = survey('magic-saltglass', form);
        assert.ok(grid.kind.some(Boolean));
        assert.ok(grid.kind.every((water, k) => !water || strata.weight[k] > 0.99));
    }
});

test('40 处自然景观改变高程，着色与水界贴合场地，同种子复现且边缘衔接原地形', () => {
    const naturalSites = ids.filter(terrain.has);
    assert.equal(naturalSites.length, 40);
    const form = kit.seed(362986652, 'survey');
    for (const id of naturalSites) {
        const { grid, strata, elevation } = survey(id, form);
        const { dem, depth, kind, nf } = grid;
        assert.ok(
            dem.some((z) => z !== elevation),
            id
        );
        assert.ok(
            strata.weight.some((v) => v > 0),
            id
        );
        assert.ok(strata.weight.every((v) => v >= 0 && v <= 1) && strata.tint.every((v) => v >= 0 && v <= 1), id);
        assert.ok(
            dem.every((z, k) => Number.isFinite(z + depth[k]) && depth[k] > 0 === Boolean(kind[k])),
            id
        );
        for (let k = 0; k < nf; k++) {
            for (const edge of [k, nf * (nf - 1) + k, k * nf, (k + 1) * nf - 1]) {
                assert.equal(dem[edge], elevation, id);
                assert.equal(strata.weight[edge], 0, id);
            }
        }
        const repeat = survey(id, form);
        assert.deepEqual(repeat.grid.dem, dem, id);
        assert.deepEqual(repeat.strata.site.features, strata.site.features, id);
        const second = survey(id, form + 1);
        assert.ok(
            dem.some((z, k) => z !== second.grid.dem[k]),
            id
        );
    }
});
