'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Run the assembled worker's orchestration with a one-cell solver, including the real listener registry.
function harness() {
    const ctx = vm.createContext({
        location: { href: 'https://local/__mods/' + 'a'.repeat(64) + '/engine/core/worker.js' },
        structuredClone,
        stageConfig: (cfg) => cfg,
        naturalWorld: (P) => ({ fields: { P, Cl: {}, Hy: {} } }),
        riversForView: () => []
    });
    vm.runInContext(fs.readFileSync('site/app/mod-runtime.js', 'utf8'), ctx);
    const worker = fs.readFileSync('site/engine/core/worker.js', 'utf8');
    const start = worker.indexOf('function simulateHumanHistory(');
    const end = worker.indexOf('function applyEarthPlates(', start);
    assert.ok(start > 0 && end > start);
    const run = vm.runInContext(worker.slice(start, end) + '\nsimulateHumanHistory', ctx);
    const P = { W: 2, H: 2, elev: Float32Array.of(10, 10, 10, 10) };
    const h = { land: [1], domain: [1], area: [1], W: 1, density: [1] };
    const api = ctx.PlanetMods;
    const advance = () => api.run('history.stage', { year: 30, regions: { regionOf: [1] } });
    ctx.GWor = {
        PlanetMods: api,
        HistoryApply: { apply() {} },
        Society: {
            run(_p, _c, _hy, _cfg, _progress, opt) {
                return opt.geographyOnly ? { land: [0] } : { hist: h };
            }
        },
        History: {
            core() {
                advance();
                return {};
            }
        }
    };
    return { api, P, advance, run: (publish) => run(P, {}, {}, {}, () => {}, null, null, publish) };
}
test('history terrain: refuses inundation of assigned cells before publishing, detaches on failure', () => {
    const { P, api, advance, run } = harness();
    const original = P.elev;
    let calls = 0;
    api.on('history.terrain', ({ rebuild }) => {
        calls++;
        rebuild((elev) => elev.fill(-50));
    });
    assert.throws(() => run(() => assert.fail('uncommitted')), /淹没/);
    assert.equal(P.elev, original);
    assert.equal(P.elev[0], 10);
    advance();
    assert.equal(calls, 1);
});
test('history terrain: handles cannot outlive the stage or bypass unsupported world checks', () => {
    const { api, advance, run } = harness();
    let retained;
    api.on('history.terrain', ({ rebuild }) => {
        retained = rebuild;
        assert.throws(() => rebuild(() => {}), /普通程序生成/);
    });
    run(undefined);
    const old = retained;
    advance();
    assert.equal(retained, old);
    assert.throws(() => old(() => {}), /当前历史阶段/);
});
test('history terrain: invalid, asynchronous and empty edits do not replace any raster', () => {
    const { api, P, run } = harness();
    const original = P.elev;
    api.on('history.terrain', ({ rebuild }) => {
        assert.throws(() => rebuild((e) => e.fill(Infinity)), /高程无效/);
        assert.throws(() => rebuild(async (e) => e.fill(20)), /同步/);
        assert.equal(
            rebuild(() => {}),
            0
        );
    });
    run(() => assert.fail('unexpected commit'));
    assert.equal(P.elev, original);
});
