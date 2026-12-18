'use strict';
// Runtime modifiers: intent validation, transactional storage, snapshot visibility, world-scoped cfg consumption and year windows.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const H = require('./helpers/mod-third-stage.cjs');
global.self = global.window = global;
const R = path.join(__dirname, '..', 'site', 'engine');
require(R + '/core/mod-manifest.js');
require(R + '/core/mod-api.js');
require(R + '/app/mod-worker.js');
require(R + '/app/mod-host.js');
require(R + '/core/military.js');
require(R + '/app/config.js');
const { ModApi, ModWorker, ModHost, Config } = global;
function directWorkerFactory() {
  return () => {
    const adapter = {
      onmessage: null, onerror: null, terminated: false,
      postMessage(msg) {
        setImmediate(() => {
          try {
            const output = ModWorker.execute(msg.moduleBytes, msg.input, msg.limits);
            if (adapter.onmessage) adapter.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: true, output } });
          } catch (e) {
            if (adapter.onmessage) adapter.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: false, error: { code: e.code || 'ERR', message: e.message } } });
          }
        });
      },
      terminate() { adapter.terminated = true; },
    };
    return adapter;
  };
}
function packFor(id, output) {
  const bytes = H.makeWasm(output);
  const decl = H.logicDecl(bytes, { permissions: ['read', 'write', 'persist'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest(id, decl));
  return { mod, decl, files: new Map([[decl.file, bytes]]) };
}
const world = () => ({ seed: 12345, res: 544, a: { era: 'B' }, cfg: { endYear: 1800 }, stats: { population: 100000 }, cities: [], countries: [] });

test('world modifiers layer on runtime rules in cfg build with modes, scopes and year windows; storage is transactional and removable', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const state = Config.defaults();
  state.seed = 12345; state.res = 360;
  const baseYear = Config.toCfg(state).endYear;
  assert.equal(typeof baseYear, 'number');
  const p = packFor('mods.pkg', { state: {}, intents: [
    { op: 'set', target: 'rules', key: 'agriculture.yield', value: '1.2' },
    { op: 'set', target: 'modifier', id: 'frost', key: 'agriculture.yield', mode: 'multiply', value: 0.5, scope: 'world' },
    { op: 'set', target: 'modifier', id: 'warm', key: 'agriculture.yield', mode: 'add', value: 0.3, scope: 'world', fromYear: baseYear - 10, untilYear: baseYear + 10 },
    { op: 'set', target: 'modifier', id: 'local', key: 'town.storeys', mode: 'set', value: 9, scope: 'country', scopeId: 'country:aurora' },
    { op: 'set', target: 'modifier', id: 'cap', key: 'agriculture.yield', mode: 'min', value: 0.65, scope: 'world' },
    { op: 'set', target: 'modifier', id: 'floor', key: 'agriculture.yield', mode: 'max', value: 0.2, scope: 'world' },
  ] });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  await ModHost.bindModule(w, p.mod, 'fixture');
  await ModHost.grant(w, p.mod, 'fixture', 'read'); await ModHost.grant(w, p.mod, 'fixture', 'write'); await ModHost.grant(w, p.mod, 'fixture', 'persist');
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  const cfg = Config.toCfg({ ...state, modRuntime: w.modRuntime });
  // 1.2 * 0.5 = .6, +.3 = .9, country-scoped ignored for world cfg, min .65, max .2 => .65
  assert.ok(Math.abs(cfg.foodMultiplier - 0.65) < 1e-12, 'got ' + cfg.foodMultiplier);
  assert.equal(cfg.modifiers.length, 5);
  const snap = ModHost.snapshot(w, true);
  assert.equal(snap.modifiers.length, 5);
  assert.equal(snap.modifiers[0].modId, 'mods.pkg');
  assert.equal(ModHost.snapshot(w, false), null);
  // Start the warm window after the world's end year: it no longer applies => .6 then min .65/max .2 => .6
  const futureRt = JSON.parse(JSON.stringify(w.modRuntime));
  const warmRec = futureRt.modifiers.find((m) => m.id === 'warm'); warmRec.fromYear = baseYear + 1; warmRec.untilYear = baseYear + 20;
  const future = Config.toCfg({ ...state, modRuntime: futureRt });
  assert.ok(Math.abs(future.foodMultiplier - 0.6) < 1e-12, 'future got ' + future.foodMultiplier);
  // Transactional validation failures leave the world untouched
  const before = JSON.stringify(w.modRuntime);
  const bad = (intent) => { const out = ModHost.validateOutput({ intents: [intent] }, p.decl, false); assert.throws(() => ModHost.applyOutput(w, p.mod, p.decl, out, w.modRuntime.revision, new Set(['write']))); };
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'wonders.myth', mode: 'multiply', value: 0.5 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'power', value: 2 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 2e9 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, scope: 'country' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, scope: 'country', scopeId: 'aurora' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'town.grid', mode: 'multiply', value: 2, scope: 'city', scopeId: '青州' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, fromYear: 10, untilYear: 5 });
  bad({ op: 'remove', target: 'modifier', id: 'nope' });
  assert.equal(JSON.stringify(w.modRuntime), before, '失败的事务不改动世界');
  // Remove own modifier; second removal is MISSING_MODIFIER
  const rm = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'modifier', id: 'warm' }] }, p.decl, false);
  ModHost.applyOutput(w, p.mod, p.decl, rm, w.modRuntime.revision, new Set(['write']));
  assert.equal(ModHost.snapshot(w, true).modifiers.some((m) => m.id === 'warm'), false);
  const again = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'modifier', id: 'warm' }] }, p.decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, p.decl, again, w.modRuntime.revision, new Set(['write'])), (e) => e.code === 'MISSING_MODIFIER');
});

test('reject corrupted runtime records before replacing the world', async () => {
    const w = world();
    const payload = ModHost.runtimeExport(w);
    const before = structuredClone(w);
    for (const records of [{events:[null]}, {modifiers:[{id:'bad'}]}, {events:Array(129).fill({})}]) {
        const runtime = {...payload.runtime, ...records};
        await assert.rejects(ModHost.runtimeImport(w, {...payload, runtime}), e => e.code === 'CORRUPT_RUNTIME');
        assert.deepEqual(w, before);
        assert.equal((await ModHost.diagnose({...w, modRuntime:runtime})).ok, false);
    }
});

test('default world accepts set and multiplier without an explicit rule and rejects invalid effective values', async () => {
    const st=Config.defaults();
    const runtime=ModHost.runtimeExport(st).runtime;
    runtime.modifiers=['population.capacityBaseline','agriculture.yield','town.storeys'].map((key,i)=>({
        key,id:'m'+i,modId:'audit.defaults',scope:'world',mode:i?'multiply':'set',value:2
    }));
    const cfg=Config.toCfg({...st,modRuntime:runtime});
    assert.deepEqual([cfg.capacityBaseline,cfg.foodMultiplier,cfg.storeysScale],[2,2,2]);
    runtime.rules['planet.plateCount']='12';
    runtime.modifiers[0]={...runtime.modifiers[0],key:'planet.plateCount',value:-1.5};
    assert.throws(()=>Config.toCfg({...st,modRuntime:runtime}),/修正后/);
    await assert.rejects(ModHost.runtimeImport(st,{format:1,runtime}),{code:'CORRUPT_RUNTIME'});
    assert.equal(st.modRuntime,undefined);
});

test('WASM system persists its own state, changes generation programs and restores without code', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const w=Config.defaults(), p=packFor('systems.fixture',{state:{counter:1},intents:[
    {op:'set',target:'program',key:'population.capacityBaseline',code:['base',100,'mul']},
    {op:'set',target:'program',key:'cell.food',code:['rain',200,'lt',0.8,'base','select']},
    {op:'set',target:'program',key:'cell.town',code:['food',0.3,'gt']}
  ]});
  await ModHost.installPackage(p.mod,p.files);
  const run=()=>ModHost.run({world:w,mod:p.mod,moduleId:'fixture',phase:'world.edit'});
  await ModHost.grant(w,p.mod,'fixture','persist');
  await assert.rejects(run(),e=>e.code==='PERMISSION');
  assert.equal(w.modRuntime,undefined);
  await ModHost.grant(w,p.mod,'fixture','write');
  await ModHost.grant(w,p.mod,'fixture','read');
  await run();
  assert.equal(w.modRuntime.modules['systems.fixture@1.0.0#fixture'].state.counter,1);
  const copy={...w};delete copy.modRuntime;
  await ModHost.runtimeImport(copy,ModHost.runtimeExport(w));
  const cfg=Config.toCfg(copy);
  assert.equal(cfg.capacityBaseline,100);
  const f=global.ModManifest.compilePrograms(cfg.modPrograms);
  assert.equal(f['cell.food'](0.1,0,0,120),0.8);
  assert.equal(f['cell.food'](0.1,0,0,300),0.1);
  assert.equal(f['cell.town'](0,0,0,0,0.8),1);
  const bad=ModHost.runtimeExport(w);
  bad.runtime.programs[0].code=['constructor'];
  await assert.rejects(ModHost.runtimeImport({...w,modRuntime:undefined},bad),e=>e.code==='CORRUPT_RUNTIME');
});
test('generation programs reject invalid inputs, cross-module replacement and arithmetic stack abuse',()=>{
  const w=Config.defaults(),p=packFor('systems.a',{}),other=packFor('systems.b',{});
  const put=(pkg,code,key='cell.support')=>ModHost.applyOutput(w,pkg.mod,pkg.decl,{intents:[{target:'program',op:'set',key,code}]},w.modRuntime?.revision??0,new Set(['write']));
  for(const code of [['add'],['bad'],[1,2],Array(49).fill(1),[Infinity],[{}]])assert.throws(()=>put(p,code));
  assert.throws(()=>put(p,[1],'__proto__'));
  assert.throws(()=>put(p,[-2],'planet.plateCount'));
  assert.equal(w.modRuntime,undefined);
  put(p,['area',2,'mul']);
  assert.throws(()=>put(other,[0]),e=>e.code==='CONFLICT');
  assert.equal(w.modRuntime.revision,1);
});

test('all registered simulation numbers accept a validated replacement and leave the source world alone',()=>{
  const M=global.ModManifest, w=Config.defaults(), before=JSON.stringify(w);
  const keys=M.capabilities().filter(k=>M.describe(k)?.scope==='simulation' && M.describe(k).type==='number');
  assert.ok(keys.length>=56);
  for(const key of keys){
    const spec=M.describe(key);
    const value=[spec.min,1,0,0.1,0.3,0.5,2,5,10,20,50,100,1000,2100,100000,100000000].find(x=>spec.validate(String(x)));
    assert.notEqual(value,undefined,key);
    const input={...w,modRuntime:{format:1,programs:[{key,owner:'tests.all@1.0.0#main',code:[value]}]}};
    const viaProgram=Config.toCfg(input);
    delete viaProgram.hasModPrograms;
    const viaRule=Config.toCfg({...w,modRuntime:{format:1,rules:{[key]:String(value)}}});
    assert.deepEqual(viaProgram,viaRule,key);
  }
  assert.equal(JSON.stringify(w),before);
});
test('height program modifies real elevations, recomputes extrema and refuses reference maps',()=>{
  require(R+'/core/terrain-patches.js');
  const row={key:'terrain.delta',owner:'tests.all@1.0.0#main',code:['latitude',0,'gt',100,-100,'select']};
  const p={W:2,H:2,elev:new Float32Array([-1,1,-1,1])};
  const program=global.ModManifest.compilePrograms([row])[row.key];
  global.TerrainPatches.applyProgram(p,program,42);
  assert.deepEqual([...p.elev],[99,101,-101,-99]);
  assert.equal(p.minE,-101);assert.equal(p.maxE,101);
  assert.throws(()=>Config.toCfg({...Config.defaults(),earthReference:true,modRuntime:{format:1,programs:[row]}}),/程序生成/);
});

test('multi-file extensions compose in stage order after ZIP, save and restore',async()=>{
  const pack=(id,mode,code)=>({schema:2,framework:1,apiVersion:'1.0.0',name:id,id,version:'1.0.0',gameVersions:['1.7.*'],rules:{},hooks:[{key:'cell.food',mode,code}]});
  const row={target:'capacity',field:'temperature',low:1,high:3,factor:1,offset:0};
  const report=ModApi.analyze([{...pack('regions','after',['base']),regions:[row,{...row,low:3},{...row,field:'slope'}]}],null);
  assert.equal(report.overlapReport.length,3);
  assert.equal(report.overlapReport[0].low,3);
  assert.equal(report.overlapReport[1].kind,'cross-field');
  const manifest=pack('alpha','after',['base',0.2,'add']);
  const {hooks,...meta}=manifest;
  const archive=H.makeZip({'mod.json':JSON.stringify({...meta,resources:['hooks/a.json','rules/b.json']}),'hooks/a.json':JSON.stringify(hooks),'rules/b.json':JSON.stringify({'population.capacityBaseline':'100'})});
  const a=await ModApi.unpack(archive);
  const b=pack('beta','replace',['base',2,'mul']), c=pack('gamma','before',['base',0.1,'add']);
  const w={...Config.defaults(),modSnapshot:JSON.parse(JSON.stringify([a,b,c]))};
  await ModApi.prepareWorld(w);
  assert.match(w.modLock.hash,/^[0-9a-f]{64}$/);
  await ModApi.prepareWorld(JSON.parse(JSON.stringify(w)));
  await assert.rejects(ModApi.prepareWorld({...w,modSnapshot:[b,a,c]}),/不一致/);
  await assert.rejects(ModApi.prepareWorld({...w,modLock:{...w.modLock,hash:'bad'}}),/不一致/);
  assert.throws(()=>ModApi.workerFor([{workerOverlay:'0'.repeat(64)}]),/独立构建/);
  const cfg=Config.toCfg(w);
  assert.equal(cfg.capacityBaseline,100);
  assert.ok(Math.abs(global.ModManifest.compilePrograms(cfg.modPrograms)['cell.food'](0.1)-0.6)<1e-9);
  assert.throws(()=>ModApi.analyze([b,{...b,id:'other'}],null),/冲突/);
  assert.throws(()=>ModApi.validate({...a,framework:2}),/框架/);
  for(const path of ['../a.json','hooks/../a.json','hooks/a.js','rules/missing.json']){
    await assert.rejects(ModApi.unpack(H.makeZip({'mod.json':JSON.stringify({...meta,resources:[path]})})));
  }
});

test('whole worker modules isolate Earth checkpoints and reject corrupted local bytes',async t=>{
  const mod={schema:2,apiVersion:'1.0.0',name:'overlay',id:'tests.overlay',version:'1.0.0',gameVersions:['1.7.*'],rules:{},workerOverlay:'0'.repeat(64)};
  const state={...Config.defaults(),modSnapshot:[mod]};
  assert.equal(Config.toCfg(state).hasModPrograms,true);
  assert.equal(Config.toCfg(Config.defaults()).hasModPrograms,undefined);
  const original=global.fetch;
  t.after(()=>{global.fetch=original;delete global.InstalledModFiles;delete global.InstalledModWorker;});
  global.InstalledModWorker=mod.workerOverlay;
  global.InstalledModFiles=['1'.repeat(64)];
  global.fetch=async()=>new Response('corrupt');
  await assert.rejects(ModApi.prepareWorld(state),/摘要不符/);
  assert.equal(state.modLock,undefined);
});
