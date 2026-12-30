"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const town = vm.createContext({});
for (const name of ["contract", "geom", "rng", "frontage", "civic", "skeleton"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/town", name + ".js"), "utf8"), town);
}

function parcel(id, role, size = 72) {
    const x = id * 100;
    return {
        id, role, kind: role ? town.BLOCK_KIND.civic : town.BLOCK_KIND.res,
        poly: Float32Array.of(x, 0, x + size, 0, x + size, size, x, size),
        edgeCls: Uint8Array.of(1, 2, 2, 1), area: size * size,
    };
}

function plan(blocks, { kind = "seat", culture = "west", population = 2300, seat = true, republic = false } = {}) {
    const c = {
        input: { city: { population, seat, era: "preindustrial" } },
        CP: { kind, portCity: kind === "port", republic },
        p: { seed: 73, axes: { culture } }, M: [10, 10], builtR: 200,
        site: { polyDry: () => true, riverDist: () => 100 },
    };
    return town.institutions(c, null, blocks);
}

test("兼任治所的港城保留港务设施、宗教建筑和住宅的临街面", () => {
    const blocks = [parcel(0), parcel(1, "church"), parcel(2, "warehouse"), parcel(3, "yamen")];
    blocks[3].kitPurpose = "市舶司";
    const original = blocks[0].area;
    const labels = plan(blocks, { kind: "port", culture: "east" });
    assert.equal(labels.filter(l => l.text === "地方治所").length, 1);
    assert.deepEqual(blocks.map(b => b.role), [undefined, "church", "warehouse", "yamen", "yamen"]);
    assert.equal(blocks[3].kitPurpose, "市舶司");
    assert.equal(blocks[0].kind, town.BLOCK_KIND.res);
    assert.ok(blocks[0].edgeCls.some(cls => cls !== 255));
    assert.ok(blocks[0].area > original / 2);
    assert.ok(Math.abs(blocks[0].area + blocks[4].area - original) < .1);
});

test("地方治所按文化和政体选用公署，普通港镇不增设治所", () => {
    const local = Array.from({ length: 8 }, (_, id) => parcel(id));
    plan(local, { population: 17000 });
    assert.equal(local.filter(b => b.role === "townhall").length, 1);
    assert.ok(local.some(b => b.role === "cathedral"));
    const republic = [parcel(0), parcel(1, "warehouse")];
    plan(republic, { kind: "port", culture: "east", republic: true });
    assert.equal(republic.filter(b => b.role === "townhall").length, 1);
    const ordinary = [parcel(0)];
    plan(ordinary, { kind: "port", seat: false, population: 900 });
    assert.equal(ordinary.length, 1);
    assert.equal(ordinary[0].kind, town.BLOCK_KIND.res);
});

test("已有行政机构时不重复布置，唯一的窄宅地留给居民", () => {
    for (const role of ["townhall", "yamen", "castle", "palace"]) {
        const blocks = [parcel(0), parcel(1, role)];
        plan(blocks, { population: 900, culture: "east" });
        assert.equal(blocks.length, 2);
    }
    const blocks = [parcel(0, undefined, 19)];
    plan(blocks, { population: 900 });
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].kind, town.BLOCK_KIND.res);
});
