"use strict";
// naming / life-story 行为锁定：确定性种子下关键契约不漂移。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function mulberry(a) {
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const BUILTIN = [
    { id: "a", cat: "agrarian", n: { states: ["安国"], provinces: ["青山牧地"], cities: ["临渊城"], regions: ["云泽"] }, t: {}, c: { roots: ["安", "岚"], prefixes: ["东"], suffixes: ["阳"] } },
    { id: "b", cat: "maritime", n: { states: [], provinces: [], cities: ["礁城"], regions: [] }, t: { monarchy: [] }, c: null },
];

function loadNameGen(withExt = true) {
    const G = {
        CULTURE_LIBRARIES: JSON.parse(JSON.stringify(BUILTIN)),
        Noise: { mulberry32: mulberry },
    };
    if (withExt) {
        G.CultureExt = {
            preset: l => ({ ...l, t: { ...(l.t || {}), monarchy: ["预设国"] } }),
            autoComposition: () => ({ roots: ["安", "岚", "川"], prefixes: ["东", "南"], suffixes: ["阳", "平"], auto: true }),
            ext: () => ({ places: { fort: ["关", "砦"] } }),
        };
    }
    const ctx = { console };
    ctx.self = G;
    ctx.globalThis = G;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/naming.js"), "utf8"), ctx);
    return G.NameGen;
}

function loadLifeStory(events) {
    const G = { Life: { eventsAt: () => JSON.parse(JSON.stringify(events)) } };
    const ctx = { console };
    ctx.self = G;
    ctx.globalThis = G;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/life-story.js"), "utf8"), ctx);
    return G.LifeStory;
}

test("libraries: 默认后缀填充、空后缀剔除（公国保留）、自定义同 id 覆盖", () => {
    const NG = loadNameGen();
    const libs = NG.libraries({});
    const a = libs.find(l => l.id === "a");
    assert.equal(JSON.stringify(a.t.empire), JSON.stringify(["帝国"]));
    assert.equal(a.n.mountains.length, 0);
    const b = libs.find(l => l.id === "b");
    assert.equal(JSON.stringify(b.t.monarchy), JSON.stringify(["预设国"])); // preset 先行盖值，空数组过滤发生在归一化时
    assert.equal(JSON.stringify(b.c.roots), JSON.stringify(["安", "岚", "川"])); // 无词根走 autoComposition
    const overridden = NG.libraries({ customLibraries: [{ id: "a", n: { cities: ["新城"] } }] });
    assert.equal(JSON.stringify(overridden.find(l => l.id === "a").n.cities), JSON.stringify(["新城"]));
});

test("draftLibrary: 已知 id 直选、未知 id 抛错、无 id 按种子在类群内确定性选", () => {
    const NG = loadNameGen();
    const libs = NG.libraries({});
    assert.equal(NG.draftLibrary({ id: 1, name: "x", libraryId: "b" }, libs, 99).id, "b");
    assert.throws(() => NG.draftLibrary({ id: 1, name: "测试文明", libraryId: "不存在" }, libs, 99), /请为文明「测试文明」重新选择/);
    const first = NG.draftLibrary({ id: 7, name: "x" }, libs, 99);
    const again = NG.draftLibrary({ id: 7, name: "x" }, libs, 99);
    assert.equal(first.id, again.id);
});

test("drawer + make: 名字不重复、省名结尾从库内学习、关名后缀", () => {
    const NG = loadNameGen();
    const libs = NG.libraries({});
    const used = new Set();
    const draw = NG.drawer(used, mulberry(42));
    const names = [draw(libs[0], "cities"), draw(libs[0], "cities"), draw(libs[0], "cities")];
    assert.equal(new Set(names).size, 3);
    const fort = NG.fort(libs[0], new Set(), mulberry(5));
    assert.match(fort, /[关堡塞寨砦城]$/);
    const endings = NG.endings(libs[0]);
    assert.ok(Array.isArray(endings.ends));
});

test("life-story create: 原型选择规则", () => {
    const S = loadLifeStory([]);
    const base = { stage: 0, religion: -1, rnd: mulberry(1) };
    assert.equal(S.create({ ...base, familyClass: "craft", stage: 2 }).archetype, "craft");
    assert.equal(S.create({ ...base, familyClass: "trade", stage: 2 }).archetype, "trade");
    assert.equal(S.create({ ...base, familyClass: "learned" }).archetype, "knowledge");
    assert.equal(S.create({ ...base, familyClass: "common", education: "literate" }).archetype, "knowledge");
    assert.equal(S.create({ ...base, familyClass: "common", conflict: true }).archetype, "guardian");
    const faith = S.create({ familyClass: "common", stage: 0, religion: 1, rnd: () => 0.1 });
    assert.equal(faith.archetype, "faith");
});

test("life-story summary: 状态推进与称号", () => {
    const events = [
        { kind: "aspiration", result: { title: "行旅志", goal: "踏访异乡", temperament: "好奇而执拗", archetype: "knowledge" } },
        { kind: "migration", result: { pursuit: true } },
        { kind: "migration", result: { pursuit: true } },
        { kind: "achievement", result: { outcome: "earned", reputationDelta: 2 } },
        { kind: "achievement", result: { outcome: "earned", reputationDelta: 2 } },
        { kind: "trial", result: {} },
        { kind: "legacy", result: { work: { title: "行旅志·临渊篇" } } },
    ];
    const S = loadLifeStory(events);
    const view = S.summary({ name: "阿测试" }, 50);
    assert.equal(view.status, "fulfilled");
    assert.equal(view.reputation, 4);
    assert.equal(view.epithet, "记路人");
    assert.equal(view.journeys.length, 2);
    assert.equal(view.costs.length, 1);
    assert.equal(view.works[0].title, "行旅志·临渊篇");
});
