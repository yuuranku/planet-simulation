'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({ cityProjectionGLSL: '', cityTurfGLSL: '' });
for (const item of ['core/noise-core.js', 'town/natural-grounds.js', 'town/landmark-plan.js', 'town/landmark-sections.js', 'town/landmark-terrain.js', 'app/landmark-parts.js', 'app/landmark-relief.js', 'app/landmark-halls.js', 'app/landmark-docks.js', 'app/landmark-arcana.js', 'app/landmark-ruins.js', 'app/landmark-depths.js', 'app/landmark-underways.js', 'app/landmark-reefs.js', 'app/landmark-derelicts.js', 'app/landmark-sea-courts.js', 'app/landmark-buildings.js', 'app/landmark-districts.js', 'app/landmark-kits.js', 'app/city-naturals.js']) {
    const filename = path.join(__dirname, '../site/engine', item);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const CityNaturals = vm.runInContext('CityNaturals', context);
function mesh(renderer) {
    let vao,
        draws = 0,
        blending = false,
        depth = true;
    const solid = [],
        liquid = [];
    const live = new Set(),
        make = () => {
            const h = {};
            live.add(h);
            return h;
        },
        free = (h) => {
            if (h) assert.ok(live.delete(h));
        };
    const gl = {
        ARRAY_BUFFER: 1,
        ELEMENT_ARRAY_BUFFER: 2,
        getUniformLocation() {},
        uniform1i() {},
        createBuffer: make,
        createVertexArray: make,
        bindBuffer() {},
        bindVertexArray(v) {
            vao = v;
        },
        uniform2f() {},
        enable() {
            blending = true;
        },
        disable() {
            blending = false;
        },
        depthMask(v) {
            depth = v;
        },
        blendFuncSeparate() {},
        vertexAttribPointer() {},
        enableVertexAttribArray() {},
        deleteProgram: free,
        deleteBuffer: free,
        deleteVertexArray: free,
        bufferData(target, data) {
            assert.ok(data.every(Number.isFinite));
            if (target === 1) vao.vertices = data;
            else vao.ids = data;
        },
        drawElements(_, count, type, offset) {
            const { vertices, ids } = vao;
            const air = !!offset;
            const step = blending && !air ? 8 : 7;
            assert.equal(blending, !depth);
            if (air) {
                assert.ok(blending);
                assert.equal(count + offset / 4, ids.length);
                for (const k of ids.subarray(offset / 4)) {
                    const opacity = vertices[k * step + 6] - 2;
                    assert.ok(opacity >= 0 && opacity < 1);
                }
                solid.air = count;
                return;
            }
            if (count !== ids.length) assert.ok(!blending && count > 0 && count < ids.length);
            assert.equal(count % 3, 0);
            assert.ok(ids.every((k) => k * step < vertices.length));
            const list = blending ? liquid : solid;
            if (!list.length) {
                list.triangles = count / 3;
                list.indices = ids.subarray(0, count);
                for (let i = 0; i < vertices.length; i += step) list.push(vertices.slice(i, i + step));
            }
            draws++;
        }
    };
    const layer = new CityNaturals(gl, make, renderer);
    for (const shadow of [true, false]) layer.draw({ gl, bind() {} }, shadow);
    layer.dispose();
    assert.equal(live.size, 0);
    assert.equal(draws, (solid.length ? 2 : 0) + (liquid.length ? 1 : 0));
    assert.equal(depth, true);
    assert.equal(blending, false);
    if (liquid.length) solid.water = liquid;
    return solid;
}

test('负岳巨龟的背溪贴合两档实景网格，保留平面两岸和龟体海面锚点', () => {
    const worker = vm.createContext({ self: {} });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/town/worker-entry.js'), 'utf8'), worker);
    const proto = 'magic-tortoise',
        id = 'n_26619f',
        worldSeed = 362986652;
    const form = context.LandmarkKits.seed(worldSeed, id);
    const nf = 1151,
        half = 3600,
        heading = 2.19;
    const fine = {
        nf,
        cf: (2 * half) / (nf - 1),
        dem: new Float32Array(nf * nf).fill(-50),
        depth: new Float32Array(nf * nf).fill(50),
        kind: new Uint8Array(nf * nf).fill(1),
        wd: new Float32Array(nf * nf).fill(-500)
    };
    const { site } = vm.runInContext('LandmarkTerrain', context).sculpt(fine, {
        id: proto,
        form,
        half,
        siteHalf: 2400,
        heading: heading + Math.PI / 2,
        seaHeading: 0
    });
    const faces = context.LandmarkKits.model(proto, true, form, true);
    const stream = faces.filter(([ink]) => ink === 0x73b8b4);
    const end = vm.runInContext('LandmarkPlan', context).carapace(form).course(1);
    const mouthX = site.unit * (Math.cos(heading) * end.x - Math.sin(heading) * end.y);
    const mouthY = site.unit * (Math.sin(heading) * end.x + Math.cos(heading) * end.y);
    const area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    const footprint = stream.reduce((sum, [, a, b, c]) => sum + area(a, b, c), 0) * site.unit ** 2;
    const rigid = faces.filter(([ink, a]) => ink !== 0x73b8b4 && a.alpha === undefined).length;
    for (const compact of [false, true]) {
        const cityMesh = worker.cityMeshHeights(fine, half, compact, true);
        const { heights, rim } = cityMesh;
        const n = Math.sqrt(heights.length),
            cell = (2 * half) / (n - 1 - 2 * rim);
        // Same diagonal and interpolation as cityGround in the vertex shader.
        function ground(x, y) {
            const u = x / cell + (n - 1) / 2,
                v = y / cell + (n - 1) / 2;
            const i = Math.floor(u),
                j = Math.floor(v),
                k = j * n + i;
            const a = u - i,
                b = v - j,
                t = 1 - a - b;
            return t >= 0
                ? heights[k] * t + heights[k + 1] * a + heights[k + n] * b
                : -heights[k + n + 1] * t + heights[k + 1] * (1 - b) + heights[k + n] * (1 - a);
        }
        const scene = mesh({
            sk: {
                params: { seed: 42 },
                sitePlan: { heading },
                cityMesh,
                siteGeo: { topography: { ...site, features: [] } }
            },
            wonderInput: { naturalSite: { proto, id, worldSeed, siteMode: 'landmark-ground' } }
        });
        const ids = scene.indices;
        const z = (p) => ground(p[4], p[5]) + p[2];
        let covered = 0,
            anchored = 0,
            mouth = 0;
        for (let i = 0; i < ids.length; i += 3) {
            const a = scene[ids[i]],
                b = scene[ids[i + 1]],
                c = scene[ids[i + 2]];
            if (a[0] !== a[4] || a[1] !== a[5]) {
                assert.equal(ground(a[4], a[5]), 0);
                anchored++;
                continue;
            }
            for (const p of [a, b, c]) {
                if (Math.hypot(p[0] - mouthX, p[1] - mouthY) > site.unit * 0.1) continue;
                assert.ok(z(p) > 0 && z(p) < 0.2, '溪口应贴着海平面汇入浪花');
                mouth++;
            }
            const h = ground((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
            const gap = (z(a) + z(b) + z(c)) / 3 - h;
            assert.ok(gap > 0 && gap < 0.2, '溪面穿入或悬离坡面 ' + gap);
            covered += area(a, b, c);
        }
        assert.equal(anchored, rigid);
        assert.ok(mouth > 0);
        assert.ok(Math.abs(covered - footprint) < footprint * 1e-5);
        assert.ok(scene.triangles - anchored <= stream.length);
    }
});

test('大漩涡压低水面，只影响海域，加载远景后仍能保持漏斗', () => {
    const worker = vm.createContext({ self: {} });
    for (const name of ['geom', 'landform', 'skeleton', 'worker-entry']) {
        const filename = path.join(__dirname, '../site/engine/town', name + '.js');
        vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
    }
    for (const compact of [true, false]) {
        const size = 65 * 65;
        const fine = {
            nf: 65,
            dem: new Float32Array(size).fill(-120),
            depth: new Float32Array(size).fill(120),
            wd: new Float32Array(size).fill(-200),
            kind: new Uint8Array(size).fill(1)
        };
        const mesh = worker.cityMeshHeights(fine, 2300, compact);
        const mid = (mesh.heights.length - 1) / 2;
        worker.naturalMesh(mesh, fine, 'magic-maelstrom', 123);
        assert.ok(mesh.heights[mid] < -500);
        worker.cityHinterland(mesh, new Float32Array(16), new Uint8Array(16), 52000);
        assert.ok(mesh.heights[mid] < -500);
        fine.kind.fill(2);
        mesh.heights.fill(10);
        worker.naturalMesh(mesh, fine, 'magic-maelstrom', 123);
        assert.ok(mesh.heights.every((z) => z === 10));
    }
});

test('风暴分层绘制云墙与雾，禁魔区沿裂口立起岩层，浅海礁群露出水面', () => {
    const siteGeo = {
        n: 9,
        half: 2300,
        cell: 575,
        land: new Float32Array(81).fill(-180),
        elev: new Float32Array(81).fill(-12)
    };
    const sample = (proto, edges) =>
        mesh({
            sk: { params: { seed: 42 }, siteGeo: { ...siteGeo, edges }, reefs: new Float32Array([0, 0, 21]) },
            wonderInput: { naturalSite: { proto } }
        });
    const storm = sample('magic-storm');
    assert.ok(storm.air > 0 && storm.some((p) => p[2] > 250));
    assert.ok(sample('nat-reef').some((p) => p[2] > 1));
    assert.ok(sample('magic-null', [[0, 0, 6, 1, 12, 2, 18, 0, 24, 1]]).some((p) => p[2] > 5));
});

test('母树在区域视图完整成冠，树城保留中空腹地和道路入口', () => {
    for (const [seed, angle] of [
        [19, 0],
        [8, 0.73],
        [314, -1.87]
    ]) {
        const stem = { cx: 0, cy: 0, squeeze: 1, seed, arms: [] };
        const regional = mesh({
            sk: null,
            region: { buttress: { stem } },
            wonderInput: { naturalSite: { proto: 'magic-worldtree', worldSeed: seed, id: 'sacred-tree' } }
        });
        const u = Math.cos(angle),
            v = Math.sin(angle);
        const treeGates = [[530 * u, 530 * v, 10]];
        const hollow = mesh({ sk: { terrainImage: { buttress: { stem } }, treeGates } });
        assert.ok(regional.every((p) => p.every(Number.isFinite)));
        assert.ok(regional.triangles < 80000, '无板根的树冠和主干应在单次绘制预算内');
        assert.ok(regional.some(([x, y, z]) => z > 1100 && Math.hypot(x, y) < 400));
        assert.ok(
            regional.some((p) => p[2] > 1500 && p[3] < 0 && Math.hypot(p[0], p[1]) > 800),
            '高处冠簇保留发光细节'
        );
        assert.ok(
            hollow.some((p) => p[2] < 220 && p[3] < 0 && Math.hypot(p[0], p[1]) < 610),
            '树腔保留发光种荚'
        );
        assert.ok(hollow.every(([x, y, z]) => z < 1000 && Math.hypot(x, y) > 460));
        assert.ok(!hollow.some(([x, y, z]) => x * u + y * v > 530 && Math.abs(x * v - y * u) < 10 && z < 18));
    }
    assert.deepEqual(mesh({ sk: null, wonderInput: { naturalSite: { proto: 'nat-greatlake' } } }), []);
});

test('树中城按同一套平面生成每栋树屋、中央大殿、四座拱桥和外环廊', () => {
    // The plan is generated in the renderer. Canvas paths are opaque to the mesh builder.
    context.Path2D = class {
        moveTo() {}
        lineTo() {}
        arc() {}
        closePath() {}
    };
    const file = path.join(__dirname, '../site/engine/town/hollow-city.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
    const sk = { params: { seed: 897 }, treeGates: [[610, 0, 14]], labels: [], streets: [], stats: {} };
    const hollow = context.HollowCity.plan(sk, { population: 3000 });
    const points = mesh({ sk, hollow });
    const peaks = new Map();
    for (const [x, y, z, , u, v] of points) {
        const key = u + ',' + v;
        peaks.set(key, Math.max(z, peaks.get(key) || 0));
    }
    assert.ok(hollow.houses.length > 100);
    for (const { x, y, floors } of hollow.houses) {
        assert.ok(peaks.get(Math.fround(x) + ',' + Math.fround(y)) > floors * 5.9 + 10);
    }
    assert.ok(peaks.get('0,0') > 90);
    assert.equal(hollow.bridges.length, 4);
    for (const { a } of hollow.bridges) {
        const [x, y] = hollow.at(a, 141);
        assert.ok(peaks.get(Math.fround(x) + ',' + Math.fround(y)) > 17);
    }
    for (const r of hollow.ring) {
        const [x, y] = hollow.at(0, r);
        assert.ok(peaks.get(Math.fround(x) + ',' + Math.fround(y)) > 5);
    }
});

test('浮岛沿原生剖面架空，水帘落在实测接水潭内', () => {
    const fall = { dx: 0, lip: 53, drift: 10, drop: 195, poolY: 0, poolRX: 19, poolRY: 11, channel: 5, bend: 4 };
    const island = {
        x: -35,
        y: 100,
        r: 162,
        grain: 8,
        north: [0, -36, -53, -38, 0],
        south: [0, 49, 53, 51, 0],
        toe: [0, 76, 97, 74, 0],
        fall
    };
    const siteGeo = { isles: [island] };
    const points = mesh({
        sk: { params: { seed: 42 }, siteGeo },
        wonderInput: { naturalSite: { proto: 'magic-isle' } }
    });
    assert.ok(points.some(([x, y, z, rgb]) => z > 200 && rgb > 0 && x === island.x && y === island.y + 53));
    assert.ok(points.some(([x, y, z, rgb]) => rgb < 0 && z <= 1 && Math.hypot(x + 25, y - 295) < 3));
});

test('瀑布裁到左右湿岸，逆流瀑布有向上升起的水珠', () => {
    const waterfall = {
        x: 22,
        y: -12,
        width: 80,
        heading: 0,
        profile: Array.from({ length: 67 }, (_, i) => [-92 + 4 * i, -40, 40])
    };
    const draw = (proto) =>
        mesh({ sk: { params: { seed: 5 }, siteGeo: { waterfall } }, wonderInput: { naturalSite: { proto } } });
    const regular = draw('nat-waterfall'),
        magic = draw('magic-fall');
    assert.ok(regular.length && regular.every(([, y, z]) => Math.abs(y + 12) < 49 && z < 20));
    const skin = regular.water.filter((p) => p[3] === 0);
    assert.ok(skin.length > 0 && skin.every((p) => Math.abs(p[1] + 12) <= 40));
    assert.ok(skin.some((p) => p[6] > 0.85) && skin.some((p) => p[6] < 0.08));
    for (const kind of [1, 2, 3]) assert.ok(regular.water.some((p) => p[3] === kind));
    assert.ok(regular.water.every((p) => p[2] < 35));
    assert.ok(magic.water.some(([, , z]) => z > 90));
});

test('活火山生成自发光熔岩核与半透明烟柱，海峡与峡谷绝壁不插悬浮碎石且阴影改用物体真实高度', () => {
    const n = 17,
        cell = 100,
        half = ((n - 1) * cell) / 2;
    const elev = new Float32Array(n * n).fill(320);
    elev[(n >> 1) * n + (n >> 1)] = 210;
    const land = new Float32Array(n * n).fill(40);
    const creekDist = new Float32Array(n * n).fill(100);
    const sheerSlope = new Float32Array(n * n).fill(1.2);
    const volcano = mesh({
        sk: {
            params: { seed: 7 },
            siteGeo: { n, half, cell, land, elev, slope: new Float32Array(n * n).fill(0.55), creekDist }
        },
        wonderInput: { naturalSite: { proto: 'nat-volcano' } }
    });
    assert.ok(
        volcano.some((p) => p[3] < 0),
        '活火山应包含自发光熔岩核'
    );
    assert.ok(volcano.air > 0, '活火山应包含半透明烟柱羽流');

    const straitSheer = mesh({
        sk: {
            params: { seed: 7 },
            siteGeo: { n, half, cell, land: new Float32Array(n * n).fill(80), elev, slope: sheerSlope, creekDist }
        },
        wonderInput: { naturalSite: { proto: 'nat-strait' } }
    });
    assert.equal(straitSheer.length, 0, '海峡高坡陡崖不应撒布悬浮碎石破片');

    const canyonSheer = mesh({
        sk: { params: { seed: 7 }, siteGeo: { n, half, cell, land, elev, slope: sheerSlope, creekDist } },
        wonderInput: { naturalSite: { proto: 'nat-canyon' } }
    });
    assert.equal(canyonSheer.length, 0, '大峡谷近垂直绝壁不应插入悬浮石锥');

    const natSrc = fs.readFileSync(path.join(__dirname, '../src/ui/city-naturals.ts'), 'utf8');
    assert.match(natSrc, /float\s+shadowH\s*=\s*max\(0\.,\s*point\.z\)/);
    assert.match(natSrc, /cityWet\(world\.xy\)/);
    assert.doesNotMatch(natSrc, /gl_Position\s*=\s*vec4\(2\.,2\.,2\.,1\.\)/);
    assert.match(natSrc, /if\s*\(clearance<=0\.\) discard/);

    const sceneSrc = fs.readFileSync(path.join(__dirname, '../src/ui/city-scene.ts'), 'utf8');
    assert.match(sceneSrc, /uniform\s+float\s+waterSurveyMix/);
    assert.doesNotMatch(sceneSrc, /if\s*\(\s*naturalSite\s*&&\s*wet\s*>\s*\.6\s*\)/);
    assert.match(sceneSrc, /out\s+vec3\s+vNormal/);
    assert.match(sceneSrc, /out\s+float\s+vElev/);

    const rnSrc = fs.readFileSync(path.join(__dirname, '../site/engine/town/region-naturals.js'), 'utf8');
    assert.match(rnSrc, /terrain\[k\]\s*\+=\s*ledge\.height\s*\*\s*f/);
    assert.match(rnSrc, /if\s*\(\s*sterile\s*\)\s*\{\s*forest\[k\]/);

    const rlSrc = fs.readFileSync(path.join(__dirname, '../site/engine/town/region-landscape.js'), 'utf8');
    assert.match(rlSrc, /isCanyon\s*&&\s*riverOnly/);
});

test('古林林带越过近景边界，保留中心古树，冰川不生成外围林带', () => {
    const n = 17,
        half = 800;
    const siteGeo = {
        n,
        half,
        cell: 100,
        land: new Float32Array(n * n).fill(100),
        elev: new Float32Array(n * n).fill(80),
        slope: new Float32Array(n * n),
        creekDist: new Float32Array(n * n).fill(110)
    };
    const forest = (isIce) =>
        mesh({
            sk: { params: { seed: 8 }, siteGeo: isIce ? siteGeo : { ...siteGeo, oldGrowth: [[50, 40, 21, 1]] } },
            wonderInput: { naturalSite: { proto: 'nat-forest', geoMeta: { isIce } } }
        });
    const trees = forest(false);
    assert.ok(trees.some((p) => p[4] === 50 && p[5] === 40));
    assert.ok(trees.some((p) => Math.hypot(p[4], p[5]) > half * 1.5));
    assert.ok(trees.every((p) => Math.hypot(p[4], p[5]) < half * 2.64));
    assert.ok(forest(true).every((p) => Math.hypot(p[4], p[5]) <= half * Math.SQRT2));
});

test('黑烟柱的裙脚和管虫群逐点贴床，喷口和烟流共享一个高度基准', () => {
    const features = [
        { type: 'smoker', x: 65, y: 32, angle: 1.1, size: 43, key: 2 },
        { type: 'sulphide', x: 97, y: -27, angle: 0.7, size: 16, key: 1 }
    ];
    const result = mesh({ sk: { params: { seed: 42 }, siteGeo: { topography: { features } } } });
    let i = 0, skirt = 0, fumes = 0;
    for (const feature of features) {
        for (const [, ...corners] of context.LandmarkKits.part(feature)) {
            for (const p of corners) {
                const [, , , , x, y, anchor] = result[i++];
                if (feature.type === 'sulphide' || p[2] < 0) {
                    assert.equal(anchor, 0);
                    if (feature.type === 'smoker') skirt++;
                } else {
                    assert.equal(x, feature.x);
                    assert.equal(y, feature.y);
                    assert.ok(anchor >= 1);
                    if (anchor >= 2) fumes++;
                }
            }
        }
    }
    assert.ok(skirt > 0 && fumes > 0);
});
