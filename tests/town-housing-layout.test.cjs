"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const town = vm.createContext({});
town.self = town;
for (const name of ["contract", "geom", "detail", "civic", "rng", "archipelago-shelf", "civic-prefabs",
    "building-traditions", "building-materials", "styles", "government", "fortify"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/town", name + ".js"), "utf8"), town);
}
function sample(plan = "row") {
    const o = { nb: 0 };
    for (const name of "parts bld roof axis tone h walls doors yards yardKind trees lanes lots lotOff lotKind".split(" ")) o[name] = [];
    return {
        o, R: Object.assign(() => 0.5, { int: () => 0 }),
        st: { graph: { edgesNear: () => [] }, site: { input: { city: { population: 1000 } }, polyDry: () => true, slopeAt: () => 0, wet: () => true } },
        b: { density: .8, kind: town.BLOCK_KIND.res, wealth: .1, edgeCls: [1, 255, 255, 255] },
        p: { axes: { culture: "east", material: "stone" }, partyWall: true, span: 6, roof: "gable", maxSlope: 1,
            plans: { row: 0, L: 0, court: 0, detached: 0, [plan]: 1 }, storeys: [1, 2], lotFront: 10, wLane: 4 },
    };
}
const rect = (x, y, w, h) => [x,y, x+w,y, x+w,y+h, x,y+h];
const parcel = (x, w, d) => ({ poly: rect(x,0,w,d), ox:x,oy:0, ux:1,uy:0, vx:0,vy:1, fw:w,fd:d, cls:2,kind:0 });

test("巷口偏切时，两侧门面分别从剩余的临街边起算", () => {
    const pieces = town.laneSplit(sample(), rect(0,0,120,80), [parcel(40,26,12)], rect(12,12,96,56))
        .filter(l => l.kind === 0).sort((a,b) => a.ox-b.ox);
    assert.equal(pieces.length, 2);
    assert.equal(pieces[0].ox, 40);
    assert.ok(Math.abs(pieces[0].fw - 18.3) < 1e-6);
    assert.ok(Math.abs(pieces[1].ox - 61.7) < 1e-6);
    assert.ok(Math.abs(pieces[1].fw - 4.3) < 1e-6);
});
test("后屋有独立的门，且不突破街坊户数上限", () => {
    for (const limit of [1, 2]) {
        const c = sample();
        c.b.homeLimit = limit;
        town.building(c, parcel(0,10,27));
        assert.equal(c.o.nb, limit);
        assert.equal(c.o.doors.length, limit*4);
        for (let i=0; i<limit; i++) assert.equal(c.o.doors[4*i+1], c.o.parts[8*i+1]);
    }
});
test("后户沿侧巷独立入街，窄宅不挤入封死的后户", () => {
    const c = sample();
    town.building(c, parcel(0,10,27));
    assert.equal(c.o.nb,2);
    assert.equal(c.o.lanes.length,5);
    const [ax,ay,bx,by,width] = c.o.lanes;
    assert.ok(ay-width/2 < .2);
    assert.ok(Math.abs(bx-c.o.doors[4]) < 1e-6);
    assert.ok(Math.abs(by+width/2-c.o.doors[5]) < .1);
    assert.ok(town.distPolySeg(c.o.parts.slice(0,8),ax,ay,bx,by) > width/2);
    const narrow = sample();
    town.building(narrow,parcel(0,4.8,27));
    assert.equal(narrow.o.nb,1);
    assert.equal(narrow.o.doors.length,4);
});
test("窄街坊沿真正的街面分户，内部切边不能充当街道", () => {
    const c = sample(), poly = rect(0,0,44,8);
    c.b.edgeCls = [255,255,1,255];
    const lots = town.strips(c,poly);
    assert.ok(lots.length >= 3);
    for (const lot of lots) {
        assert.equal(lot.oy,8);
        assert.equal(lot.ux,-1);
        assert.equal(lot.cls,1);
        town.building(c,lot);
    }
    assert.equal(c.o.nb,lots.length);
    for (let i=0;i<c.o.doors.length;i+=4) {
        assert.ok(c.o.doors[i+1] > 6);
        assert.ok(Math.abs(Math.cos(c.o.doors[i+2])+1) < 1e-6);
    }
    c.b.edgeCls.fill(255);
    assert.equal(town.strips(c,poly).length,0);
});
test("低密支巷比主街留出更多门前空间，窄面住宅适当收进深", () => {
    const house = (cls,w) => {
        const c = sample();
        c.b.wealth = .5;
        c.b.density = .45;
        town.building(c,{...parcel(0,w,22),cls});
        assert.equal(c.o.nb,1);
        return {setback:c.o.parts[1], depth:c.o.parts[7]-c.o.parts[1]};
    };
    assert.ok(house(2,10).setback > house(0,10).setback + .5);
    assert.ok(house(0,8).depth < house(0,14).depth);
});
test("窄口地块按门前实际宽度安排前院，不越过相邻地界", () => {
    const c = sample("detached");
    c.b.wealth = .5;
    c.b.density = .4;
    const lot = parcel(0,10,24);
    lot.poly = [3,0, 7,0, 13,24, -3,24];
    town.building(c, lot);
    assert.ok(c.o.yards.length >= 8);
    assert.ok(c.o.yards[1] < c.o.parts[1]);
    assert.ok(town.withinLot(lot.poly, c.o.yards.slice(0,8)));
});
test("低密度独栋在窄浅宅地内收紧侧距和前院，屋面不越界", () => {
    const c = sample("detached");
    c.b.wealth = 1;
    c.b.density = .4;
    Object.assign(c.p, { axes: { culture: "west", material: "wood" }, partyWall: false, sideGap: 2.2, span: 6.4 });
    const lot = parcel(0,11,7);
    town.building(c, lot);
    assert.equal(c.o.nb, 1);
    assert.equal(c.o.parts.length, 8);
    assert.ok(town.withinLot(lot.poly, c.o.parts));
});
test("正房和前房都不能落地时，不留下孤立的厢房", () => {
    const c = sample("court");
    c.b.wealth = .6;
    c.st.site.slopeAt = (x,y) => y < 3 || y > 18 ? 10 : 0;
    town.building(c, parcel(0,24,24));
    assert.equal(c.o.parts.length, 0);
});
test("不同规模汗庭和部落配帐避开正厅、御道和邻帐", () => {
    for (const regime of ["nomad","tribal"]) for (const size of [32,36,48,72,120]) {
        const c = sample();
        c.p.regime = regime;
        c.R = () => .99;
        const poly = rect(0,0,size,size);
        assert.ok(town.looseSeat(c,poly));
        assert.ok(c.o.nb >= 3);
        const taken = [c.o.yards.slice(0,8)];
        for (let i=0;i<c.o.nb;i++) {
            const q = c.o.parts.slice(i*8,i*8+8);
            assert.ok(town.withinLot(poly,q));
            if (i) for (const p of taken) {
                assert.ok(Math.max(q[0]-p[2],p[0]-q[2],q[1]-p[5],p[1]-q[5]) >= .44);
            }
            taken.push(q);
        }
    }
});

test("圆舍按短边内切圆计面积，粮仓和商铺底层不计住宅", () => {
    const d = {
        parts: Float32Array.from([...rect(0,0,8,6), ...rect(10,0,2,2), ...rect(20,0,5,8)]),
        partBld: [0,1,2], partRoof: [town.ROOF.ger,town.ROOF.hut,town.ROOF.gable],
        partTone: [0,6,1], partH: Uint8Array.of(1,1,3), shopFronts: [2],
    };
    const m = town.measureHomes(d, .5);
    assert.equal(m.homes.length, 2);
    assert.equal(m.footprint, 9*Math.PI+40);
    assert.equal(m.floorArea, 9*Math.PI+80);
    assert.ok(Math.abs(town.balanceHomes(m.homes,m.floorArea,220,4) - (9*Math.PI+120)) < 1e-9);
    assert.deepEqual(Array.from(d.partH), [1,1,4]);
});

test("同户分段同步调层，楼面富余先减外围，保留底层商铺和一层住宅", () => {
    const d = {
        parts: Float32Array.from([...rect(0,0,5,8), ...rect(5,0,5,8)]),
        partBld: [0,0], partRoof: [0,0], partTone: [2,3], partH: Uint8Array.of(3,2), shopFronts: [0],
    };
    const edge = town.measureHomes(d,.2);
    const core = town.measureHomes({...d, partH:d.partH.slice()},.9);
    const homes = [...core.homes,...edge.homes];
    assert.equal(town.balanceHomes(homes,320,200,4),240);
    assert.deepEqual(Array.from(edge.homes[0].heights),[2,1]);
    assert.deepEqual(Array.from(core.homes[0].heights),[3,2]);
    assert.equal(town.balanceHomes(homes,240,120,4),160);
    assert.deepEqual(Array.from(core.homes[0].heights),[2,1]);
});

test("小治所保留行政身份和居民住宅，普通治所及旧都保留城防", () => {
    const plan = (population, extra = {}) => {
        const city = { seat: true, population, tier: "town", lib: { id: "seat" }, ...extra };
        const input = { key: { worldSeed: 7, gridW: 90, cityIndex: 0, year: "present" }, city };
        const axes = { culture: "west", material: "wood", terrain: "plain" };
        const p = town.resolveParams(axes, input, 0);
        const cp = town.resolveCity(input, {}, axes, p, { fine: { kind: [2] } }, () => .5);
        return { p, cp, city };
    };
    for (const type of ["market", "lake-port"]) {
        const { p, cp, city } = plan(1, { type });
        assert.equal(cp.kind, type === "market" ? "seat" : "port");
        assert.equal(cp.wall, "none");
        assert.equal(cp.moat, "none");
        assert.ok(p.builtArea < plan(150).p.builtArea);
        assert.ok(cp.smallScale > 0);
        const c = sample("court");
        c.st.site.input.city = city;
        // 与 skeleton 生成街坊时一样，把治所规模交给单户建造函数。
        c.p = { ...p, smallScale: cp.smallScale };
        town.building(c, parcel(0,26,28));
        assert.equal(c.o.nb, 1);
        assert.deepEqual(c.o.h, [1]);
        assert.ok(town.area(c.o.parts) <= 60);
    }
    assert.notEqual(plan(1800).cp.wall, "none");
    for (const extra of [{ formerCapital: { history: "旧都" } }, { heritage: {} }, { lib: { id: "seat", plan: { custom: true, wall: "rect" } } }]) {
        const { p, cp } = plan(10, extra);
        assert.ok(p.builtArea >= 20000);
        assert.notEqual(cp.wall, "none");
    }
});

test("shore setback separates a U-shaped plot without closing across the street", () => {
    const lot = [0,0, 30,0, 30,24, 16,24, 16,8, 7,8, 7,24, 0,24];
    const cut = town.clipParcel(lot, 0,12, 0,1);
    assert.equal(town.area(cut), 14 * 12);
    assert.ok(town.isSimple(cut));
    assert.ok(town.distPolySeg(cut, 10,10, 10,30) >= 6);
    const connected = town.clipParcel(lot, 0,16, 0,-1);
    assert.equal(town.area(connected), 30 * 16 - 9 * 8);
    assert.ok(town.isSimple(connected));
});

test("空置按完整套数计，住一户三口的一套住宅并不空置", () => {
    assert.equal(town.housingOccupancy(3, 54, 4, 44).vacancy, 0);
    assert.equal(town.housingOccupancy(5, 106, 4, 44).vacant, 0);
    assert.deepEqual({ ...town.housingOccupancy(12, 176, 4, 44) }, { units: 4, vacant: 1, vacancy: .25 });
    assert.equal(town.housingOccupancy(12, 0, 4, 44).vacancy, 0);
});

test("同人口同宅地，快速增长吸收空房，近期衰退比远期衰退留有更多旧宅", () => {
    const city = (prior, recent, age=80) => ({ population: 1000, housingHistory: { prior, recent, age } });
    const target = c => town.housingTarget(c, 26000, 11);
    const stable = city(1000,1000);
    assert.ok(target(city(560,1000)) < target(stable));
    assert.ok(target(city(1000,1000,12)) < target(stable));
    assert.ok(target(stable) < target(city(1000,2000)));
    assert.ok(target(city(1000,2000)) < target(city(2000,2000)));
    assert.equal(town.housingTarget(stable, 9500, 11), 11000);
    assert.ok(target(stable) > town.housingTarget(stable, 14000, 11));
    assert.equal(town.housingStock({ population: 0, housingHistory: { prior: 800, recent: 900 } }), 0);
});

function urbanBlock() {
    const c = sample();
    Object.assign(c.p, { lotDepth: 30, wLane: 3.6, smallScale: 0 });
    c.b.edgeCls = [0, 1, 2, 1];
    return c;
}

test("进深足够的街坊沿长轴开巷，主街与巷内均能分宅，屋面避开巷道", () => {
    const c = urbanBlock(), poly = rect(0, 0, 210, 140);
    const bands = town.residentialBands(c, { poly, cls: c.b.edgeCls });
    assert.equal(bands.length, 2);
    const [x, y, x2, y2, w] = c.o.lanes;
    assert.equal(Math.abs(x2-x), 210);
    assert.equal(y2, y);
    assert.ok(Math.abs(bands.reduce((sum,b) => sum + town.area(b.poly), 0) + w*210 - 210*140) < 1e-5);
    for (const band of bands) {
        const ctx = {...c, b:{ ...c.b, edgeCls:band.cls }};
        assert.ok(band.cls.includes(3));
        const lots = town.subdivide(ctx,band.poly);
        let byLane = 0, byStreet = 0;
        for (const lot of lots) {
            if (lot.kind === 2) continue;
            const old = c.o.nb;
            town.building(ctx,lot);
            if (lot.cls === 3) byLane += c.o.nb - old;
            else byStreet += c.o.nb - old;
        }
        assert.ok(byLane > 2 && byStreet > 2);
    }
    for (let k=0; k<c.o.parts.length; k+=8)
        assert.ok(town.distPolySeg(c.o.parts.slice(k,k+8),x,y,x2,y2) >= w/2);
});

test("内巷避开堵口与坡坎，不穿越河面、城墙、虚边或专用庭院", () => {
    const poly = rect(0,0,210,140);
    const plan = c => town.residentialBands(c,{poly,cls:c.b.edgeCls});
    const bank = urbanBlock();
    bank.b.edgeCls[1] = 255;
    assert.ok(plan(bank).length > 1);
    assert.equal(bank.o.lanes[0],bank.o.lanes[2]);
    const hill = urbanBlock();
    hill.st.site.slopeAt = (x,y) => Math.abs(y-70)<8 ? 2 : 0;
    assert.equal(plan(hill).length,2);
    assert.ok(Math.abs(hill.o.lanes[1]-70)>8);
    for (const edit of [
        c => c.b.edgeCls = [0,255,255,255],
        c => c.st.site.polyDry = () => false,
        c => c.wallSegments = [[90,0,90,140,3],[0,66,210,66,3]],
        c => c.b.estateMember = true,
        c => c.b.village = true,
        c => c.b.kind = town.BLOCK_KIND.market,
        c => c.b.openRiverbank = true,
    ]) {
        const c = urbanBlock();
        edit(c);
        assert.equal(plan(c).length,1);
        assert.equal(c.o.lanes.length,0);
    }
});
