'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

function load(paths) {
    const g = vm.createContext({ performance, URL, URLSearchParams, setTimeout, clearTimeout, console });
    g.self = g;
    g.location = { href: 'http://localhost/engine/town/town-worker.js' };
    g.importScripts = (...names) => {
        for (const name of names) {
            const filename = path.join(__dirname, '../site/engine/town', name.split('?')[0]);
            vm.runInContext(fs.readFileSync(filename, 'utf8'), g, { filename });
        }
    };
    g.importScripts(...paths);
    return g;
}

const globe = load(['../core/noise-core.js', '../core/noise.js', '../data/naturals.js', '../data/works.js', '../core/city-input.js']);
const town = load(['town-worker.js']);
const W = 32, H = 16;
const fields = (value) => new Float32Array(W * H).fill(value);

function worldAt(id, veg, biome) {
    globe.Climate = { KOPPEN: [biome === 7 ? ['BWh', '热沙漠气候'] : ['Cwb', '冬干暖温气候']] };
    return {
        P: { W, H, elev: fields(620) },
        M: { seed: 451, surface: { zone: new Uint8Array(W * H).fill(id), strength: new Uint8Array(W * H).fill(238) } },
        Cl: {
            Tann: fields(16), Pann: fields(880), snowLine: fields(3000), snow: fields(0),
            veg: fields(veg), biome: fields(biome), koppen: fields(0)
        },
        Hy: { lake: fields(0), rivers: { offs: [0], pts: [] } },
        Cv: {
            W: 16, H: 8, era: 'classical', roads: {},
            cities: [{ name: '接缝城', x: 0.5, y: 8.5, type: 'town', tier: 'town', pop: 900 }]
        },
        surveyedSites: true,
        cfg: { seed: 6017, radius: 1600, endYear: 4400 }
    };
}

// 直接检查实景取样、近景和外围渲染，不依赖点状奇观或魔法建筑。
for (const [id, veg, biome] of [[9, 215, 5], [10, 16, 7], [11, 220, 4], [12, 140, 3]]) {
    const name = globe.DataNaturals.BY_ID['magic-' + globe.DataNaturals.regions[id]].name;
    test(name + '在城镇和城郊使用同一地貌，保留水面和实际植被', () => {
        const world = worldAt(id, veg, biome);
        const input = globe.CityInput.build(world, null, 0, 'town');
        assert.equal(input.climate.veg, veg / 255);
        assert.equal(input.climate.biome, biome);
        assert.ok(input.magicSurface.zone.every((z) => z === id));
        const { n, cell } = input.frame;
        const field = (x) => new Float32Array(n * n).fill(x);
        const fine = {
            nf: n, cf: cell, dem: input.elevation.slice(), kind: input.waterKind.slice(),
            depth: field(-1000), wd: field(800), cd: field(800), rd: field(800)
        };
        input.fine = fine;
        fine.kind[0] = 2;
        const before = fine.dem[0];
        town.sculptMagicGround(input);
        assert.equal(fine.realm.dominant, id);
        assert.equal(fine.dem[0], before);
        assert.equal(fine.realm.zone[0], 0);
        assert.ok(fine.dem.every(Number.isFinite));
        assert.ok(Math.max(...fine.dem) - Math.min(...fine.dem) > 1);
        const site = new town.Site(input);
        const landscape = town.cityLandscape(site);
        assert.equal(landscape.realm, name);
        assert.match(town.landscapeArt(landscape).bare, /^#[a-f0-9]{6}$/);
        const soils = new Set();
        for (let i = 2; i < n; i += 4) for (let j = 2; j < n; j += 4) {
            soils.add(town.magicCover(site, site.X(i), site.Y(j)));
        }
        assert.ok(soils.has(id === 10 ? town.COVER.barren : town.COVER.forest));
        assert.ok(soils.has(0), '保留当地的常规土地覆盖');
        if (id === 12) assert.ok(soils.has(town.COVER.rock), '沟壁为裸岩，沟缘长疏林');
        const middle = (n * n - 1) / 2;
        const color = [0, 0, 0];
        town.realmSoil(color, fine.realm, middle, 0.05, 0.1, 0.1);
        assert.ok(color.every((v) => v > 0 && v < 256));
        assert.ok(town.TownFortCourts.environments[id]);

        const region = globe.CityInput.buildRegion(world, null, 0.5, 8.5, 12000);
        assert.ok(region.realm.zone.every((z) => z === id));
        const res = 24;
        const grid = (value) => new Float32Array(res * res).fill(value);
        const context = {
            region, res, unit: 2 * region.frame.half / res,
            tools: vm.runInContext('({ noise2, hash32, magicRock })', town),
            image: { data: new Uint8ClampedArray(res * res * 4) },
            terrain: grid(620), open: grid(0), forest: grid(0.25), suitable: grid(0),
            roadDist: grid(800), waterDist: grid(800)
        };
        context.open[0] = 1;
        town.RegionNaturals.paint(context);
        assert.equal(context.image.data[0], 0);
        assert.ok(context.image.data[4] > 0);
        assert.ok(context.terrain.every((v) => v === 620), '外围不能再叠加世界尺度的海拔');
        if (id === 10) assert.ok(context.forest[1] < 0.25);
        else assert.ok(context.forest.some((v) => v > 0.25));
    });
}
