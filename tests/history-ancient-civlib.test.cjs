'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadHistoryRuntime() {
  const ctx = {
    console,
    Math,
    Date,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Float64Array,
    Float32Array,
    Int32Array,
    Int16Array,
    Int8Array,
    Uint16Array,
    Uint8Array,
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.AdminSys = {
    currentPolities: (polities) => polities || [],
  };
  ctx.HistoryCities = {
    milestones: () => [],
    resolveEvent: () => {},
  };
  ctx.HistoryOutline = {
    segments: () => [],
  };
  vm.createContext(ctx);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '../site/engine/core/history/date.js'), 'utf8'),
    ctx,
    { filename: 'date.js' }
  );
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '../site/engine/core/history/index.js'), 'utf8'),
    ctx,
    { filename: 'index.js' }
  );
  return ctx;
}

test('History.run skips ancient cultures appended into h.civLib without throwing undefined is not iterable', () => {
  const ctx = loadHistoryRuntime();
  const baseLib = { id: 'agrarian-base', label: '农耕库', traits: [{ id: 'tr-1', strength: 1 }] };
  const ancientLib = { id: 'ancient-lib', label: '古文明库', traits: [] };
  const NN = 2;
  const world = {
    cfg: { yearDays: 365, day: 24 },
    P: { W: 2, H: 1, elev: new Float32Array([10, 10]) },
    Hy: { lake: new Uint8Array([0, 0]) },
    Cv: {
      cultures: [
        { name: '现代文明甲', species: 'human' },
        { name: '古文明乙', species: 'human', libraryId: 'ancient-lib', ancient: 0 },
      ],
      religions: [],
      hist: {
        W: 2,
        H: 1,
        R: 6371,
        popTotal: 1000,
        // 模拟 apply.ts registerAncient() 把延续至终局的古文明文化库写入 h.civLib[1]
        civLib: [baseLib, ancientLib],
      },
    },
    Hc: {
      R: {
        nR: 1,
        regionOf: new Int32Array([1, 1]),
        cx: new Float32Array([0, 1]),
        cy: new Float32Array([0, 0]),
        weight: new Float32Array([0, 1]),
        area: new Float32Array([0, 100]),
        newW: new Float32Array([0, 0]),
        landComp: new Int32Array([0, 1]),
        pasture: new Float32Array([0, 0]),
        edges: [],
      },
      D: {
        E: 4600,
        maxStage: 7,
        Y: new Float64Array(9 * NN).fill(1e9),
        civType: ['agrarian'],
        civStart: new Float64Array([100]),
        civAges: [Float64Array.from([1e9, 0, 400, 1000, 1600, 2300, 3100, 3900, 1e9])],
        hearthR: new Int32Array([1]),
        TYPE_LABEL: { agrarian: '农耕' },
        STAGE_NAME: { agrarian: ['采集', '村落', '部落', '城邦', '王国', '帝国', '封建', '前工业', '工业'] },
        GENERIC: ['采集', '村落', '部落', '城邦', '王国', '帝国', '封建', '前工业', '工业'],
        titlesOf: () => ({}),
        ancient: [
          {
            name: '古文明乙',
            species: 'human',
            short: '乙',
            type: 'agrarian',
            typeLabel: '农耕',
            lib: '古文明库',
            libObj: ancientLib,
            fall: 2000,
            cradle: 0,
            successor: 0,
            ages: Float64Array.from([1e9, 0, 300, 800, 1400, 1e9, 1e9, 1e9, 1e9]),
            titles: {},
            zone: [1],
          },
        ],
        ancientOf: new Int16Array([0, 0]),
        ancientEnd: new Float64Array([0, 2000]),
        relOrigin: new Int32Array([]),
        relFounded: new Float64Array([]),
        relPrev: new Int16Array([0, -1]),
        finalStage: new Int8Array([0, 7]),
        IDEAS: [],
        ideaBorn: new Float64Array([]),
        ideaOrigins: [],
        ideaA: new Float64Array([]),
        cradles: [{ name: '甲河流域', river: '甲河', x: 1, y: 0, region: 1, civ: 0, ancient: -1, valley: [1], score: 1 }],
        events: [],
        eraStep: 100,
        eraAt: [],
        ERA_NAME: [],
      },
      C: {
        cities: [],
        events: [],
        roads: [],
        lanes: [],
        plagues: [],
        tiers: [],
        pop: new Float32Array([]),
        popStep: 100,
        popN: 0,
        regionPop: new Float32Array([]),
      },
      Pol: {
        forts: [],
        holyWars: [],
        events: [],
        campaignEvents: [],
        worksRaw: [],
        polities: [],
        alliances: [],
        own: { off: new Int32Array([0, 0]), year: new Float64Array([]), owner: new Int32Array([]) },
        cultLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        relLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        provinces: [],
        provLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        unrest: null,
        human: null,
        EMPN: 0,
        T0: 0,
        military: { campaigns: [], effects: [], armies: [] },
        stats: {},
        end: {
          owner: new Int32Array([0, -1]),
          countryOfP: new Int32Array([]),
          prov: new Int32Array([0, -1]),
          provIdx: new Int32Array([]),
          cult: new Int32Array([0, -2]),
          rel: new Int32Array([0, -1]),
          religions: [],
        },
      },
      regionF: new Int32Array([1, 1]),
      roadFix: null,
      dejure: null,
      ms: {},
    },
  };

  const data = ctx.History.run(world, null, world.Cv);
  assert.equal(data.civs.length, 1);
  assert.equal(data.civs[0].name, '现代文明甲');
  assert.deepEqual([...data.civs[0].ages].map((v) => (v === 0 ? 0 : v)), [null, 0, 400, 1000, 1600, 2300, 3100, 3900, null]);
  assert.equal(data.ancient.length, 1);
  assert.equal(data.ancient[0].name, '古文明乙');
  assert.equal(data.civ[1], -2);
  // 保留 h.civLib[1] 供城图等处按文化索引反查古文明文化库
  assert.equal(world.Cv.hist.civLib[1], ancientLib);
});

test('History.run tolerates missing civAges slot safely', () => {
  const ctx = loadHistoryRuntime();
  const baseLib = { id: 'agrarian-base', label: '农耕库', traits: [] };
  const world = {
    cfg: { yearDays: 365, day: 24 },
    P: { W: 2, H: 1, elev: new Float32Array([10, 10]) },
    Hy: { lake: new Uint8Array([0, 0]) },
    Cv: {
      cultures: [{ name: '现代文明甲', species: 'human' }],
      religions: [],
      hist: { W: 2, H: 1, R: 6371, popTotal: 1000, civLib: [baseLib] },
    },
    Hc: {
      R: {
        nR: 1,
        regionOf: new Int32Array([1, 1]),
        cx: new Float32Array([0, 1]),
        cy: new Float32Array([0, 0]),
        weight: new Float32Array([0, 1]),
        area: new Float32Array([0, 100]),
        newW: new Float32Array([0, 0]),
        landComp: new Int32Array([0, 1]),
        pasture: new Float32Array([0, 0]),
        edges: [],
      },
      D: {
        E: 4600,
        maxStage: 7,
        Y: new Float64Array(18).fill(1e9),
        civType: ['agrarian'],
        civStart: new Float64Array([100]),
        civAges: [undefined],
        hearthR: new Int32Array([1]),
        TYPE_LABEL: { agrarian: '农耕' },
        STAGE_NAME: { agrarian: ['采集'] },
        GENERIC: ['采集'],
        titlesOf: () => ({}),
        ancient: [],
        ancientOf: new Int16Array([0, -1]),
        ancientEnd: new Float64Array([0, 0]),
        relOrigin: new Int32Array([]),
        relFounded: new Float64Array([]),
        relPrev: new Int16Array([0, -1]),
        finalStage: new Int8Array([0, 7]),
        IDEAS: [],
        ideaBorn: new Float64Array([]),
        ideaOrigins: [],
        ideaA: new Float64Array([]),
        cradles: [],
        events: [],
        eraStep: 100,
        eraAt: [],
        ERA_NAME: [],
      },
      C: {
        cities: [],
        events: [],
        roads: [],
        lanes: [],
        plagues: [],
        tiers: [],
        pop: new Float32Array([]),
        popStep: 100,
        popN: 0,
        regionPop: new Float32Array([]),
      },
      Pol: {
        forts: [],
        holyWars: [],
        events: [],
        campaignEvents: [],
        worksRaw: [],
        polities: [],
        alliances: [],
        own: { off: new Int32Array([0, 0]), year: new Float64Array([]), owner: new Int32Array([]) },
        cultLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        relLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        provinces: [],
        provLog: { off: new Int32Array([0, 0]), year: new Float64Array([]), val: new Int32Array([]) },
        unrest: null,
        human: null,
        EMPN: 0,
        T0: 0,
        military: { campaigns: [], effects: [], armies: [] },
        stats: {},
        end: {
          owner: new Int32Array([0, -1]),
          countryOfP: new Int32Array([]),
          prov: new Int32Array([0, -1]),
          provIdx: new Int32Array([]),
          cult: new Int32Array([0, 0]),
          rel: new Int32Array([0, -1]),
          religions: [],
        },
      },
      regionF: new Int32Array([1, 1]),
      roadFix: null,
      dejure: null,
      ms: {},
    },
  };

  const data = ctx.History.run(world, null, world.Cv);
  assert.deepEqual([...data.civs[0].ages], []);
});

test('main snapshotSignature reads actual terrainV/soilV/climateV/histV fields from genCfg', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/ui/parts/main/01-body.ts'), 'utf8');
  assert.match(src, /genCfg\.terrainV,\s*genCfg\.soilV,\s*genCfg\.climateV,\s*genCfg\.histV/);
  assert.doesNotMatch(src, /genCfg\.tv,\s*genCfg\.sv,\s*genCfg\.cv,\s*genCfg\.hv/);
});
