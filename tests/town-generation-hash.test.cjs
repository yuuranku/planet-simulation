"use strict";
// town-worker 生成级验收：合成输入真实跑 skeleton + audit，layoutHash 钉死
//（road/block/detail 数值表哈希）。三个场景覆盖不同支路：内陆平原、滨海（海港码头）、
// 河谷（河道与桥）。JS 兜底与 WASM 路径必须同 hash，任何改动导致生成输出变化都会
// 在这里变红——改码者确认是预期变化后更新钉值。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const PINNED_HASH = "e908f01a0f053ece";
// 港口沿修圆后的海岸轮廓选址，码头和连接道路随轮廓生成。
const COASTAL_HASH = "8909e0df975f87f6";
// 河谷依据实测水陆边界布置两岸宅地和接街小巷。
const VALLEY_HASH = "c7f3ce0aa931d055";

function loadWorker(onPost) {
    const sandbox = { console, URL, performance, WebAssembly, setTimeout, clearTimeout, queueMicrotask };
    sandbox.self = sandbox;
    sandbox.location = { href: "http://127.0.0.1/engine/town/town-worker.js" };
    sandbox.postMessage = m => onPost(m);
    const townDir = path.join(ROOT, "site/engine/town");
    sandbox.importScripts = (...urls) => {
        for (const u of urls) {
            const clean = u.split("?")[0];
            const file = clean.startsWith("../") ? path.normalize(path.join(townDir, clean)) : path.join(townDir, clean);
            vm.runInContext(fs.readFileSync(file, "utf8"), sandbox);
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(townDir, "town-worker.js"), "utf8"), sandbox);
    return sandbox;
}

function mulberry(a) {
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function syntheticInput(seed) {
    const rnd = mulberry(seed);
    const n = 81, half = 1000, cell = 2 * half / (n - 1);
    const elevation = new Float32Array(n * n);
    const land = new Float32Array(n * n);
    const wetland = new Float32Array(n * n);
    const waterKind = new Uint8Array(n * n);
    const freshLake = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = -half + i * cell, y = -half + j * cell, k = j * n + i;
            let e = 160 + 60 * Math.sin(x / 420) * Math.cos(y / 380) + 30 * Math.sin((x + y) / 260) + rnd() * 3;
            e -= 45 * Math.exp(-Math.pow((y - 0.3 * x - 100) / 130, 2));
            elevation[k] = e;
            land[k] = 1;
        }
    return {
        schema: "town-input-v1",
        key: { worldSeed: 12345, gridW: 180, gridH: 90, worldKey: "harness", cityIndex: 0, year: "present" },
        city: {
            name: "测试城", population: 9000, tier: "town", type: "", capital: false, seat: false,
            era: "preindustrial",
            lib: { id: "harness-lib", label: "", cat: "", style: 0, plan: null },
            naming: null, culture: null, religion: null, country: "测试国",
            realm: { form: "", formLabel: "", government: "", imperial: false, pop: 9000, area: 100, cities: 1, strength: 0.5 },
            wonders: [], wonderCity: null, microWorks: [], station: null,
            formerCapital: null, oasis: null, wonderSig: "v3:|||||",
        },
        frame: { half, n, cell, originX: 10, originY: 10, metresX: 18000, metresY: 18000, latitude: 20, gx: 10, gy: 10, cellKm: 18 },
        region: { sigma: 40, relief: 120, mean: 160, gx: 0.001, gy: 0.0005, archipelago: false },
        elevation, land, waterKind, wetland, freshLake,
        rivers: [], roads: [],
        climate: { koppen: "Cfa", koppenName: "", biome: 4, tempC: 15, precipMm: 900, snowLineM: 3000, snow: 0, veg: 0.5, agri: 0.6 },
        names: { rivers: [] },
        derived: [],
        ancientGround: null,
    };
}

// 滨海合成输入：x>岸线为海（waterKind=1、高程转负、land 同高程，与 city-input 真实形状一致）
function coastalInput(seed) {
    const inp = syntheticInput(seed);
    const rnd = mulberry(seed);
    const n = 81, half = 1000, cell = 2 * half / (n - 1);
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = -half + i * cell, y = -half + j * cell, k = j * n + i;
            const shore = 350 + 120 * Math.sin(y / 300);
            let e = 150 + 50 * Math.sin(x / 420) * Math.cos(y / 380) + rnd() * 3;
            if (x > shore) {
                e = -5 - (x - shore) * 0.06 - rnd() * 2;
                inp.waterKind[k] = 1;
            }
            inp.elevation[k] = e;
            inp.land[k] = e;
        }
    inp.region.mean = 120;
    return inp;
}

// 河谷合成输入：V 形谷底压着一条河（rivers 条目为 x,y,width 三元组点列，与 city-input 真实形状一致）
function valleyInput(seed) {
    const inp = syntheticInput(seed);
    const rnd = mulberry(seed);
    const n = 81, half = 1000, cell = 2 * half / (n - 1);
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = -half + i * cell, y = -half + j * cell, k = j * n + i;
            const d = Math.abs(y - 0.3 * x - 100);
            const e = 40 + d * 0.18 + 25 * Math.sin(x / 500) * Math.cos(y / 450) + rnd() * 3;
            inp.elevation[k] = e;
            inp.land[k] = e;
            if (d < 70) inp.wetland[k] = 0.7;
        }
    const pts = [];
    for (let x = -950; x <= 950; x += 60)
        pts.push(x, 0.3 * x + 100, 14 + (x + 950) / 1900 * 16);
    inp.rivers = [{ pts: Float32Array.from(pts), mouth: false }];
    inp.names = { rivers: ["测试河"] };
    inp.region.mean = 90;
    return inp;
}

async function generate(withWasm, makeInput = syntheticInput, culture) {
    const msgs = [];
    const worker = loadWorker(m => msgs.push(m));
    if (withWasm) {
        assert.ok(worker.TownPathKernel, "TownPathKernel 未挂载");
        await worker.TownPathKernel.ensureTownPathKernel();
        const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(ROOT, "site/engine/app/terrain-analysis.wasm")), {})).instance;
        worker.TownPathKernel.bindTownPaths(wasm);
        worker.TownPathKernel.bindCostKernel(wasm);
        worker.TownPathKernel.bindTerrainPrep(wasm);
    }
    const axes = { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
    if (culture) axes.culture = culture;
    await worker.onmessage({ data: { type: "skeleton", job: 1, input: makeInput(7), axes, variant: 0 } });
    const err1 = msgs.find(m => m.type === "error");
    assert.ok(!err1, "skeleton 报错: " + (err1 && err1.message));
    const sk = msgs.find(m => m.type === "skeleton");
    assert.ok(sk && sk.skeleton.blocks.length > 0, "skeleton 未返回街区");
    msgs.length = 0;
    await worker.onmessage({ data: { type: "audit", job: 1 } });
    const err2 = msgs.find(m => m.type === "error");
    assert.ok(!err2, "audit 报错: " + (err2 && err2.message));
    return { report: msgs.find(m => m.type === "audit").report, skeleton: sk.skeleton };
}

test("town 生成: JS 兜底路径 layoutHash 钉死", { timeout: 180000 }, async () => {
    const { report: rep } = await generate(false);
    assert.equal(rep.ok, true);
    assert.equal(rep.hash, PINNED_HASH);
});

test("town 生成: WASM 路径 layoutHash 与 JS 一致", { timeout: 180000 }, async () => {
    const { report: rep } = await generate(true);
    assert.equal(rep.ok, true);
    assert.equal(rep.hash, PINNED_HASH);
});

// 滨海（海港码头支路）与河谷（河道跨桥支路）：JS/WASM 两路径都要同哈希，
// 且场景标志性产物必须真出现（滨海有码头、河谷有桥），防止输入退化回内陆还绿。
const SCENARIOS = [
    { name: "滨海", make: coastalInput, hash: COASTAL_HASH, check: sk => assert.ok(sk.docks && sk.docks.length > 0, "滨海场景应生成码头") },
    { name: "河谷", make: valleyInput, hash: VALLEY_HASH, check: sk => assert.ok(sk.bridges && sk.bridges.length > 0, "河谷场景应生成跨河桥") },
];
for (const sc of SCENARIOS) {
    test(`town 生成(${sc.name}): JS 兜底 layoutHash 钉死`, { timeout: 180000 }, async () => {
        const { report: rep, skeleton: sk } = await generate(false, sc.make);
        assert.equal(rep.ok, true);
        assert.equal(rep.hash, sc.hash);
        sc.check(sk);
    });
    test(`town 生成(${sc.name}): WASM 路径 layoutHash 与 JS 一致`, { timeout: 180000 }, async () => {
        const { report: rep, skeleton: sk } = await generate(true, sc.make);
        assert.equal(rep.ok, true);
        assert.equal(rep.hash, sc.hash);
        sc.check(sk);
    });
}

test("微型聚落按人口安置住户，普通居民点不生成城堡", async () => {
    const { report, skeleton } = await generate(false, seed => {
        const input = syntheticInput(seed);
        Object.assign(input.city, { tier: "site", population: 3, type: "market" });
        return input;
    });
    assert.equal(report.ok, true);
    assert.equal(skeleton.city.kind, "town");
    assert.equal(skeleton.stats.housing.buildings, 1);
});

test("大图同向道路分别接入城图，优先于窗口外推导的来路", async () => {
    const { report, skeleton } = await generate(false, seed => {
        const input = syntheticInput(seed);
        input.roads = [100, 112, 260].map(y => ({ cls: "regional", pts: Float32Array.of(0, 0, 1250, y * 1.25) }));
        // 窗口外擦过的干路也朝这个方向，不能顶替实测入口。
        input.roads.push({ cls: "trunk", pts: Float32Array.of(1100, 110, 1350, 110) });
        return input;
    });
    assert.equal(report.ok, true);
    for (const y of [100, 112, 260]) {
        assert.ok(skeleton.roads.some(({ pts }) => [0, 2].some(i =>
            Math.hypot(pts[i] - 1000, pts[i + 1] - y) < 1)));
    }
});

test("世界道路跨过宽河仍与城内连通，各孔桥面不超过材料跨径", async () => {
    const { report, skeleton: sk } = await generate(false, seed => {
        const input = valleyInput(seed);
        input.rivers[0].pts = Float32Array.of(-1400, -320, 215, 0, 100, 215, 1400, 520, 215);
        input.roads = [{ cls: "regional", pts: Float32Array.of(0, -1400, 0, 1400) }];
        return input;
    });
    assert.equal(report.ok, true);
    assert.equal(report.roads.components, 1);
    for (const y of [-1000, 1000]) {
        assert.ok(sk.roads.some(({ cls, pts }) => cls <= 1 && [0, 2].some(i =>
            Math.hypot(pts[i], pts[i + 1] - y) < 1)));
    }
    const deck = sk.roads.filter(road => road.bridge && road.abutments.includes(false));
    assert.ok(deck.length >= 2);
    for (const { pts } of deck) {
        assert.ok(Math.hypot(pts[2] - pts[0], pts[3] - pts[1]) <= sk.params.maxBridgeSpan + .01);
    }
});

test("山口按偏离中心的过境路生成，两门前坡度平缓，两翼连接山脊", () => {
    const input = syntheticInput(5);
    input.city.type = "pass";
    input.city.fort = { siteType: "mountain-pass", capacity: 760, guards: 640 };
    input.city.population = 640;
    input.elevation.fill(230);
    const y = 125;
    input.roads = [{ cls: "trunk", pts: new Float32Array([-1200, y, 1200, y]) }];
    const town = loadWorker(() => {});
    const site = new town.Site(town.shapeLand(input, null));
    const z = site.groundAt(0, y);
    for (const side of [-1, 1]) {
        assert.ok(Math.abs(site.groundAt(side * 120, y) - z) < 7);
        assert.ok(site.groundAt(0, y + side * 230) - z > 36);
    }
});

test("湖岸按连续水陆分界生成，斜岸不被粗格裁成台阶", () => {
    const input = syntheticInput(5);
    input.city.type = "lake-port";
    input.region.sigma = 5;
    input.climate.precipMm = 170;
    input.elevation.fill(32);
    const { cell, n, half } = input.frame;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
        const wet = i * cell - half > 350 + (j * cell - half) * .14;
        input.waterKind[k] = wet ? 2 : 0;
        input.land[k] = wet ? -1 : 1;
    }
    const { kind, nf } = loadWorker(() => {}).shapeLand(input, null).fine;
    let last;
    for (let j = 0; j < nf; j++) {
        const bank = kind.subarray(j * nf + Math.floor(nf / 2), (j + 1) * nf).indexOf(2);
        assert.ok(bank > 0);
        if (j) assert.ok(Math.abs(last - bank) <= 2, "斜岸突然跨过多个细格，行 " + j);
        last = bank;
    }
});

test("相对水深相同的高原湖与低地湖生成同一小岛，岛外不露出矩形湖床", () => {
    const worker = loadWorker(() => {});
    function island(z) {
        const nf = 351, cf = 12;
        const dem = new Float32Array(nf * nf).fill(z - 3);
        const level = new Float32Array(nf * nf).fill(z);
        const kind = new Uint8Array(nf * nf).fill(2);
        for (let k = 0; k < kind.length; k++) if (k % nf <= 205) {
            dem[k] = z + 1;
            level[k] = -1e9;
            kind[k] = 0;
        }
        const result = worker.dressCoast({}, { nf, cf, dem, kind, level }, [], 1, 200, .22);
        assert.equal(result.islets, 1);
        const dry = [];
        for (let k = 0; k < kind.length; k++) if (k % nf > 205 && !kind[k]) {
            assert.ok(dem[k] >= z);
            dry.push(k);
        }
        assert.ok(dry.length > 10);
        return dry;
    }
    const reference = island(0);
    assert.deepEqual(island(-30), reference);
    assert.deepEqual(island(3920), reference);
});

test("百人沿街集镇按实际户数分宅，一两座大院不能替代整座镇", { timeout: 90000 }, async () => {
    for (const [make, seed, population, culture, seat] of [
        [syntheticInput, 19, 100, "east", false],
        [coastalInput, 700, 103, "mideast", true],
        [coastalInput, 331, 240, "east", false],
    ]) {
        const { report, skeleton } = await generate(false, () => {
            const input = make(seed);
            input.key.worldSeed = seed;
            Object.assign(input.city, { population, seat, type: make === coastalInput ? "port" : "market" });
            input.city.realm.pop = population * 4;
            return input;
        }, culture);
        assert.ok(report.ok);
        const h = skeleton.stats.housing;
        assert.ok(h.buildings >= population / 8, seed + " 临街住宅不足");
        assert.ok(h.capacity >= population);
        assert.ok(h.vacancy < .25);
        assert.equal(h.vacant, Math.max(0, h.units - Math.ceil(population / h.household)));
    }
});

test("海床城市按地势接出外街，密封城保留气闸与穹室，中世纪不凭空围上城墙", { timeout: 180000 }, async () => {
    function seabed(aquatic, seed) {
        const input = syntheticInput(7);
        input.city.lib.plan = {
            tradition: "astral", plan: aquatic ? "organic" : "radial", wall: "none", moat: "none",
            suburb: aquatic ? "ribbon" : "none"
        };
        Object.assign(input.city, {
            era: "medieval", type: "seabed", realm: null,
            deep: {
                kind: "seabed", seed, aquatic, domes: aquatic ? 0 : 6, source: "海鱼", level: -441,
                terrain: "热泉", geology: 5, flow: 73, food: 85, ore: 62, heat: 81, directions: [0.6]
            }
        });
        input.roads = [{ cls: "regional", pts: Float32Array.of(0, 0, 1100, 750) }];
        return input;
    }
    const open = await generate(false, () => seabed(true, 89));
    const repeat = await generate(true, () => seabed(true, 89));
    const other = await generate(true, () => seabed(true, 514));
    const sealed = await generate(true, () => seabed(false, 89));
    assert.equal(repeat.report.hash, open.report.hash);
    assert.notEqual(other.report.hash, open.report.hash);
    for (const { report, skeleton } of [open, other, sealed]) {
        assert.ok(report.ok);
        assert.equal(skeleton.city.wall, "none");
        assert.ok(skeleton.labels.some(label => label.text === "渔获行会"));
        assert.ok(!skeleton.labels.some(label => label.text === "采藻作坊"));
    }
    assert.ok(open.skeleton.blocks.some(b => b.suburb));
    assert.equal(open.skeleton.deep.shells.length, 0);
    assert.equal(sealed.skeleton.deep.shells.length, 6);
    assert.ok(!sealed.skeleton.blocks.some(b => b.suburb));
    assert.ok(sealed.skeleton.blocks.some(b => b.wonderQuarter === "deep-seal"));
});
