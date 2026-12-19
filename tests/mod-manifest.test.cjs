const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const env = { URL, TextEncoder, TextDecoder, Blob, DecompressionStream };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine/core/mod-manifest.js'), 'utf8'), env);
const { parse, resolve } = env.ModManifest;
const game = '1.7.0.4';
const mod = (id, extra = {}) => ({ schema: 1, id, name: id, version: '1.0.0', gameVersions: [game], ...extra });
const order = (...items) => Array.from(resolve(items, game), m => m.id);
test('vanilla and optional predecessors', () => {
    assert.deepEqual(order(), []);
    assert.deepEqual(order(mod('a', { loadAfter: ['missing'] })), ['a']);
});
test('user order breaks ties and duplicate edges count once', () => {
    const theme = mod('theme', { requires: { base: '*' }, loadAfter: ['base'] });
    assert.deepEqual(order(theme, mod('other'), mod('base'), mod('last')), ['other','base','theme','last']);
});
test('cycle report excludes downstream packages', () => {
    const after = (a,b) => mod(a, { loadAfter: [b] });
    assert.throws(() => order(after('blocked','a'),after('a','b'),after('b','a')), /^Error: 循环依赖 a → b → a$/);
    assert.throws(() => order(after('a','a')), /a → a/);
});
test('missing and mismatched versions identify both parties', () => {
    const theme = mod('theme', { requires: { base: '2.0.0' } });
    assert.throws(() => order(theme), /theme.*base 2.0.0/);
    assert.throws(() => order(theme, mod('base')), /base 2.0.0.*1.0.0/);
    assert.throws(() => resolve([theme], '1.7.0.2'), /不支持游戏版本/);
});
test('one-sided conflicts and duplicate IDs', () => {
    assert.throws(() => order(mod('a'),mod('b',{conflicts:['a']})), /互斥/);
    assert.throws(() => order(mod('a'),mod('a')), /重复/);
});
test('metadata only, strict IDs, byte budget and version syntax', () => {
    for (const bad of [{scripts:{}},{requires:[]},{id:'../theme'},{loadAfter:null},{version:'1.0'}])
        assert.throws(() => parse(JSON.stringify(mod('a',bad))));
    assert.throws(() => parse('城'.repeat(24000)), /64 KiB/);
    assert.equal(parse('\uFEFF'+JSON.stringify(mod('a'))).id,'a');
});
test('resolution snapshots inputs and never mutates them', () => {
    const a = mod('a',{requires:{b:'*'}});
    const result = resolve([a,mod('b')],game);
    a.requires.b = '3.0.0';
    assert.equal(result[1].requires.b,'*');
    assert.ok(Object.isFrozen(result[1].requires) && Object.isFrozen(result));
});
test('theme declarations compile independently and report both conflicting packages', () => {
    const {compile} = env.ModManifest;
    const a = mod('jade',{rules:{accent:'#087e63'}});
    const b = mod('blue',{rules:{accent:'#0000ff'}});
    assert.equal(compile([a],game).accent,'#087e63');
    assert.equal(compile([],game).accent,undefined);
    assert.throws(()=>compile([a,b],game), /blue.*jade.*accent/);
    for(const rules of [{accent:'url(a)'},{scripts:'file.js'},{titleColor:'red'}])
        assert.throws(()=>compile([mod('unsafe',{rules})],game));
});
test('raw and deflated manifests, CRC and path checks', async () => {
    const {unpack} = env.ModManifest;
    const raw = fs.readFileSync(path.join(__dirname,'../docs/examples/theme/mod.json'));
    assert.equal((await unpack(raw)).id,'example.jade');
    const body = require('node:zlib').deflateRawSync(raw);
    let crc = -1;
    for(const byte of raw){
        crc ^= byte;
        for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const c=38+body.length, end=c+54, zip=Buffer.alloc(end+22);
    zip.writeUInt32LE(0x04034b50);
    zip.writeUInt16LE(8,8);
    zip.writeUInt32LE(~crc>>>0,14);
    zip.writeUInt32LE(body.length,18);
    zip.writeUInt32LE(raw.length,22);
    zip.writeUInt16LE(8,26);
    zip.write('mod.json',30);
    body.copy(zip,38);
    zip.writeUInt32LE(0x02014b50,c);
    zip.copy(zip,c+6,4,30);
    zip.write('mod.json',c+46);
    zip.writeUInt32LE(0x06054b50,end);
    zip.writeUInt16LE(1,end+8);
    zip.writeUInt16LE(1,end+10);
    zip.writeUInt32LE(54,end+12);
    zip.writeUInt32LE(c,end+16);
    assert.equal((await unpack(zip)).id,'example.jade');
    zip[14]^=1;zip[c+16]^=1;
    await assert.rejects(unpack(zip),/校验失败/);
    zip.write('../x.txt',30);
    await assert.rejects(unpack(zip),/根目录/);
});
test('wizard presets, world keys and cloned worker payloads stay isolated', () => {
    const G = { ModManifest: env.ModManifest, HumanRules:{VERSION:1}, Military:{validateRules:()=>({})} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/config.js'),'utf8'),
        {window:G, URLSearchParams});
    const C = G.Config, state = C.defaults(), clean = C.encode(state);
    const mods = [mod('jade',{gameVersions:[C.APP_VERSION],rules:{
        'preset.day':'20', townTint:'#aabbcc', roadColor:'#556677', marker:'1'.repeat(81)
    }})];
    const rules = G.ModManifest.compile(mods,C.APP_VERSION);
    assert.equal(G.ModManifest.presets(rules,C.Q).day,'20');
    assert.throws(()=>G.ModManifest.presets({'preset.day':'unknown'},C.Q),/无效/);
    state.modSnapshot = mods;
    const restored = JSON.parse(JSON.stringify(state));
    assert.notEqual(C.encode(state),clean);
    assert.equal(C.encode(restored),C.encode(state));
    const cfg = structuredClone(C.toCfg(restored));
    assert.equal(cfg.modVisuals.townTint,'#aabbcc');
    assert.equal(cfg.modVisuals.marker.length,81);
    delete state.modSnapshot;
    assert.equal(C.toCfg(state).modVisuals,undefined);
    assert.equal(C.encode(state),clean);
});
test('stored snapshots survive patch releases but new profiles still check versions', () => {
    const M = env.ModManifest;
    const old = [mod('jade', { rules: { titleColor: '#abcdef' } })];
    assert.throws(() => M.compile(old, '1.7.0.6'), /不支持/);
    assert.equal(M.restore(old).titleColor, '#abcdef');
    for (const bad of [[], null, [mod('jade',{schema:2})], [mod('jade',{rules:{accent:'url(a)'}})]])
        assert.throws(() => M.restore(bad));
    const G = {ModManifest:M, HumanRules:{VERSION:1}, Military:{validateRules:()=>({})}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/config.js'),'utf8'),
        {window:G, URLSearchParams});
    const st = G.Config.defaults();
    const original = G.Config.encode(st);
    assert.equal(G.Config.encode({...st, modSnapshot:[]}), original);
    assert.equal(G.Config.toCfg({...st,modSnapshot:[]}).modVisuals,undefined);
    assert.throws(() => G.Config.validateState({...st, modSnapshot:[]}), /快照/);
    assert.doesNotThrow(() => G.Config.toCfg({...st, modSnapshot:old}));
});
test('equivalence ignores object insertion order, preserving array order and values', () => {
    const {equivalent} = env.ModManifest;
    const a = {rules:{accent:'#112233',titleColor:'#334455'},requires:{a:'*',b:'*'}};
    const b = {requires:{b:'*',a:'*'},rules:{titleColor:'#334455',accent:'#112233'}};
    assert.ok(equivalent(a,b));
    b.requires.a='1.0.0';
    assert.ok(!equivalent(a,b));
    assert.ok(!equivalent(['a','b'],['b','a']));
});

test('registry isolates scopes and normalizes row arrays without changing inputs', () => {
    const M=env.ModManifest, rows=Array(9).fill('101010101');
    const rules=M.compile([mod('a',{rules:{marker:rows,accent:'#abcdef','preset.day':'20'}})],game);
    assert.ok(Object.isFrozen(M.SCHEMA) && Object.isFrozen(M.SCHEMA.marker));
    assert.ok(M.capabilities().includes('preset.*'));
    assert.equal(M.describe('preset.day').scope,'wizard');
    assert.deepEqual(Object.keys(M.pick(rules,'map','town')),['marker']);
    assert.equal(rules.marker,rows.join(''));
    for (const bad of [{marker:rows.slice(1)},{marker:[...rows.slice(1),'1']},{'preset.*':'20'},{constructor:'1'}])
        assert.throws(()=>M.validate(mod('a',{rules:bad})));
});
test('metadata is bounded and game wildcard matches whole trailing components', () => {
    const M=env.ModManifest;
    for (const v of ['1.7.*','1.7.0.*']) {
        const item=mod('a',{gameVersions:[v],author:' Ann ',homepage:'https://example.org'});
        assert.equal(M.resolve([item],game)[0].author,'Ann');
        assert.throws(()=>M.resolve([item],'1.70.0.4'));
        assert.throws(()=>M.resolve([item],v));
    }
    for (const v of ['*','1.*','1.7.*.1','1.7.0.4*'])
        assert.throws(()=>M.validate(mod('a',{gameVersions:[v]})));
    for (const bad of [{license:2},{author:' '},{description:'x'.repeat(501)},{homepage:'javascript:foo'}])
        assert.throws(()=>M.validate(mod('a',bad)));
});
test('only direct predecessors can be overridden and snapshots reproduce the result', () => {
    const M=env.ModManifest;
    const a=mod('a',{rules:{roadColor:'#123456'}});
    for (const dep of [{requires:{a:'*'}},{loadAfter:['a']}]) {
        const b=mod('b',{...dep,rules:{roadColor:'#ffffff'}});
        const result=M.analyze([b,a],game);
        assert.equal(result.rules.roadColor,'#ffffff');
        assert.deepEqual({...result.overrides[0]},{name:'roadColor',from:'a',to:'b'});
        assert.equal(M.restore([b,a]).roadColor,'#ffffff');
        assert.throws(()=>M.compile([a,b,mod('c',{loadAfter:['a'],rules:a.rules})],game),/重复/);
    }
});
test('documented multi-file package loads with its dependency and wizard choices',async()=>{
    const M=env.ModManifest, G={};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/config.js'),'utf8'),{window:G,URLSearchParams});
    const read=name=>fs.readFileSync(path.join(__dirname,'../docs/examples',name));
    const files=Object.fromEntries(['mod.json','map.json','wizard.json'].map(n=>[n,read('oasis/'+n)]));
    const child=await M.unpack(require('fflate').zipSync(files));
    const parent=await M.unpack(read('theme/mod.json'));
    const r=M.compile([child,parent],G.Config.APP_VERSION);
    assert.equal(r.marker.length,81);
    assert.equal(M.presets(r,G.Config.Q).day,'20');
    assert.equal(r.accent,child.rules.accent);
    const api=fs.readFileSync(path.join(__dirname,'../docs/mod接口与字段速查.md'),'utf8');
    for(const q of G.Config.Q) {
        const row=api.split('\n').find(line=>line.startsWith('| `preset.'+q.id+'`'));
        assert.ok(row && q.o.every(([v])=>row.includes('`'+v+'` ')));
    }
});

test('schema and unknown declarations fail closed on import and snapshot restore', async () => {
    const M=env.ModManifest;
    for (const extra of [{schema:2},{schema:'1'},{logic:{}},{rules:{futureColor:'#abcdef'}}]) {
        const item=mod('future',extra);
        await assert.rejects(M.unpack(Buffer.from(JSON.stringify(item))),/升级游戏客户端/);
        assert.throws(()=>M.restore([item]),/升级游戏客户端/);
    }
    assert.throws(()=>M.validate(mod('bad',{rules:{accent:'red'}})),/值无效/);
});

test('real world package round trip retains a validated mod snapshot', async () => {
    const context = vm.createContext({Blob,DataView,TextDecoder,TextEncoder,Uint8Array,URL,queueMicrotask});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/world-package.js'),'utf8'),context);
    const {WorldPackage} = context;
    const engineVersion='1.4.11', rulesVersion='test-rules';
    const state={seed:81,modSnapshot:[mod('jade',{rules:{roadColor:'#036549'}})]};
    const file=await WorldPackage.encode({engineVersion,rulesVersion,state,people:[],markers:[],names:{}},{});
    let checked=false;
    const restored=await WorldPackage.decode(file,{
        engineVersion,rulesVersion,assets:{},validatePeople(){},
        validateState(s) {
            assert.equal(env.ModManifest.restore(s.modSnapshot).roadColor,'#036549');
            checked=true;
        }
    });
    assert.ok(checked);
    assert.deepEqual(JSON.parse(JSON.stringify(restored.state.modSnapshot)),state.modSnapshot);
});

test('wizard shallow copy keeps manual answers and a separate blank state gets presets once',async()=>{
    const pkg=mod('days',{rules:{'preset.day':'20'}});
    const result={current:0,profiles:[{name:'demo',order:['days@1.0.0']}],packages:[pkg],revision:0};
    const get=()=>{const request={result:structuredClone(result)};queueMicrotask(()=>request.onsuccess());return request;};
    const db={transaction:()=>({objectStore:()=>({get})})};
    const element=()=>({before(){},addEventListener(){},querySelector:()=>({})});
    let prompts=0;
    const G={ModManifest:env.ModManifest,Config:{APP_VERSION:game,Q:[{id:'day',o:[['20']]}]},
        document:{createElement:element,getElementById:id=>id==='homeCreate'?element():null,body:{append(){}}},
        WorldStore:{openDb:async()=>db},structuredClone,confirm:()=>{prompts++;return true;}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/mod-manager.js'),'utf8'),G);
    await G.NativeMods.ready;
    const choose=G.NativeMods.selection(),st={a:{},modRuntime:{format:1},modLock:{hash:"old"}},blank={a:{}};
    choose(st);
    assert.equal(st.modRuntime,undefined);
    assert.equal(st.modLock,undefined);
    assert.equal(st.a.day,'20');
    st.a.day='26';
    const copy={...st};
    choose(copy);
    assert.equal(copy.a.day,'26');
    assert.equal(copy.modSnapshot[0].id,'days');
    choose(blank);
    assert.equal(blank.a.day,'20');
    assert.equal(prompts,1);
});

test('creator CLI checks all published examples',t=>{
    const root=path.join(__dirname,'../docs/examples');
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'planet-example-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const zip=path.join(dir,'oasis.zip');
    fs.writeFileSync(zip,require('fflate').zipSync(Object.fromEntries(
        fs.readdirSync(path.join(root,'oasis')).filter(n=>n.endsWith('.json')).map(n=>[n,fs.readFileSync(path.join(root,'oasis',n))]))));
    const out=require('node:child_process').execFileSync(process.execPath,
        [path.join(__dirname,'../docs/check-mod.cjs'),path.join(root,'theme/mod.json'),zip],{encoding:'utf8'});
    require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'../docs/check-mod.cjs'),path.join(root,'daylight/mod.json')]);
    assert.match(out,/example.oasis.*example.jade.*accent/);
});

const sample = key => JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/mods',key,'mod.json'),'utf8'));
test('mod systems: city balance follows edits without altering the source',()=>{
    const M=env.ModManifest, mods=[sample('power')], world={cities:[{pop:10000,capital:0},{pop:200000}]};
    const run=()=>M.evaluate(mods,world);
    assert.equal(run()[0].values[4],780);
    assert.equal(run()[1].values[4],-400);
    world.cities[0].pop=50000;
    assert.equal(run()[0].values[4],700);
    assert.equal(world.cities[0].pop,50000);
});
test('mod systems: sampled habitat thresholds and missing inputs',()=>{
    const cells=[{temperature:8,rainfall:500,land:1},{temperature:27,rainfall:900,land:1},{temperature:12,rainfall:700,land:0},{}];
    const rows=env.ModManifest.evaluate([sample('habitat')],{modCells:cells});
    assert.deepEqual(Array.from(rows,r=>r.values[5]),[1,0,0,null]);
});
test('mod systems: reject arbitrary fields, cycles, unsafe inputs and unbounded work',()=>{
    const M=env.ModManifest, m=sample('power'), row=m.system[0];
    for(const patch of [{scope:'__proto__'},{scope:'stats'},{system:[]},{system:Array(33).fill(row)},
        ...[{op:'eval'},{code:'x'},{a:'constructor'},{a:'supply'},{a:'stock'},{b:Infinity},{key:'pop'}].map(p=>({system:[{...row,...p}]}))])
        assert.throws(()=>M.validate({...m,...patch}));
    assert.throws(()=>M.validate({...m,action:"advance"}));
    assert.equal(M.evaluate([sample('agropolis')],{countries:[{pop:1,area:0}]})[0].values[0],null);
});
test('mod systems: generation controls in config are independent of questionnaire',()=>{
    const M=env.ModManifest,G={ModManifest:M,HumanRules:{VERSION:1},Military:{validateRules:()=>({})}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/config.js'),'utf8'),{window:G,URLSearchParams});
    const st=G.Config.defaults(), original=G.Config.toCfg(st);
    st.modSnapshot=[sample('agropolis'),sample('habitat')];
    const cfg=G.Config.toCfg(st);
    assert.equal(original.foodMultiplier,undefined);
    assert.equal(cfg.foodMultiplier,1.8);
    assert.equal(cfg.urbanShare,.48);
    assert.equal(cfg.capitalWeight,2.5);
    assert.equal(cfg.transport,2);
    assert.equal(cfg.modCells,true);
    assert.equal(M.settings({'land.landPercent':'44'}).land.v.landPercent,44);
    assert.throws(()=>M.validate(mod('bad',{rules:{'cities.urbanShare':'1.5'}})));
});

test('regional writes: allow only bounded changes and cap the combined cost',()=>{
    const M=env.ModManifest, m=sample('agropolis'), rule=m.regions[0];
    assert.equal(M.plan([m]).regions[0].offset,.3);
    for(const patch of [{target:'cfg'},{field:'__proto__'},{low:300},{factor:Infinity},{offset:2},{callback:true}]){
        assert.throws(()=>M.validate({...m,regions:[{...rule,...patch}]}));
    }
    const regions=Array(13).fill(rule);
    assert.throws(()=>M.restore([mod('a',{regions}),mod('b',{regions})]),/24/);
});

test('library additions reach world generation and survive snapshots without mutating player libraries',()=>{
    const G={URL,TextEncoder,TextDecoder,Military:{validateRules:()=>({})}};
    G.self=G.window=G;
    for(const script of ['core/human-rules','core/mod-manifest','app/config'])
        vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/'+script+'.js'),'utf8'),G);
    const M=G.ModManifest,m=sample('estuary'),st=G.Config.defaults();
    st.modSnapshot=JSON.parse(JSON.stringify([M.validate(m)]));
    const cfg=G.Config.toCfg(st);
    assert.equal(cfg.customLibraries.at(-1).id,'estuary.delta');
    assert.equal(cfg.customReligions.at(-1).id,'estuary.tide');
    assert.equal(cfg.speciesLibraries.at(-1).id,'estuary.folk');
    assert.equal(cfg.birthMultiplier,1.1);
    assert.equal(G.Config.toCfg(st).speciesLibraries.length,cfg.speciesLibraries.length);
    assert.throws(()=>M.restore([m,{...m,id:'duplicate',periods:undefined}]),/重复/);
    assert.throws(()=>M.validate({...m,libraries:[{...m.libraries[2],temperature:[8,-3]}]}));
    assert.throws(()=>M.validate({...m,libraries:[{...m.libraries[0],n:{cities:['<b>']}}]}));
});

test('import reveals disabled packages and distinguishes future profile versions',async()=>{
    const nodes=new Map();
    function node(){
        return {value:'',children:[],style:{},hidden:true,setAttribute(){},click(){this.onclick();},
            get lastElementChild(){return this.children.at(-1);},
            before(item){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),0,item);},
            addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},
            append(...items){for(const item of items)item.parent=this;this.children.push(...items);},replaceChildren(...items){this.children=items;},
            querySelector(s){if(!nodes.has(s))nodes.set(s,node());return nodes.get(s);}};
    }
    const result={current:0,profiles:[{name:'demo',order:[]}],packages:[],revision:0};
    const get=()=>{const request={result:structuredClone(result)};queueMicrotask(()=>request.onsuccess());return request;};
    let written, panel;
    const launcher=node();
    const db={transaction:()=>{
        const tx={abort(){tx.onabort();},addEventListener(){},objectStore:()=>({get,put(value){written=value;queueMicrotask(()=>tx.oncomplete());}})};
        return tx;
    }};
    const G={ModManifest:env.ModManifest,Config:{APP_VERSION:game,Q:[]},TextDecoder,Uint8Array,
        Option:function(){},document:{createElement:node,getElementById:id=>id==='homeCreate'?node():id==='openNativeMods'?launcher:null,body:{append(n){panel=n;}}},
        WorldStore:{openDb:async()=>db},structuredClone};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/mod-manager.js'),'utf8'),G);
    await G.NativeMods.open();
    const input=nodes.get('[type=file]');
    const load=async obj=>{input.files=[new Blob([JSON.stringify(obj)])];await input.onchange();};
    nodes.get('#mcFilter').value='on';
    nodes.get('[type=search]').value='hidden';
    await load(mod('jade'));
    assert.match(nodes.get('footer').textContent,/已导入 jade@1\.0\.0.*原版/);
    assert.equal(nodes.get('main').children.length,1);
    assert.equal(nodes.get('#mcFilter').value,'all');
    assert.equal(nodes.get('[type=search]').value,'');
    for(const profile of [null,2,'1']){
        await load({profile,packages:[],padding:'x'.repeat(70000)});
        assert.match(nodes.get('footer').textContent,/仅支持组合格式 1/);
    }
    input.files=[new Blob([])];await input.onchange();
    assert.match(nodes.get('footer').textContent,/文件为空/);
    input.files=[new Blob([new Uint8Array([255,254])])];await input.onchange();
    assert.match(nodes.get('footer').textContent,/UTF-8/);
    nodes.get('#mcFilter').value='off';
    nodes.get('[type=search]').value='no match';
    await load({profile:1,packages:[mod('jade')]});
    assert.match(nodes.get('footer').textContent,/已导入组合.*保存组合/);
    assert.equal(nodes.get('main').children.length,1);
    assert.equal(nodes.get('#mcFilter').value,'all');
    nodes.get('#mcFilter').value='on';
    nodes.get('#mcReset').onclick();
    assert.equal(nodes.get('#mcFilter').value,'all');
    assert.equal(nodes.get('main').children.length,1);
    nodes.get('#mcHelp').onclick();
    await load(mod('diamond',{rules:{marker:['000010000',...Array(8).fill('000000000')],markerColor:'#325678'}}));
    const detail=nodes.get('#mcDetail');
    assert.equal(detail.hidden,false);
    const grid=detail.children.find(child=>child.className==='mc-marker');
    assert.equal(grid.children.length,81);
    assert.equal(grid.style.color,'#325678');
    assert.equal(grid.children[4].style.background,'currentColor');
    assert.equal(detail.children.at(-1).textContent,'卸载');
    assert.equal(detail.children.at(-2).textContent,'未启用');
    panel.close();
    result.revision=4;
    result.profiles.push({name:'old',order:['missing@1.0.0']});
    result.current=1;
    await G.NativeMods.open();
    assert.match(nodes.get('footer').textContent,/缺少模组 missing@1.0.0/);
    assert.match(launcher.title,/missing@1.0.0/);
    nodes.get('select').value='0';
    nodes.get('select').onchange();
    await nodes.get('#mcSave').onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(written.revision,5);
    assert.equal(launcher.title,'');
    result.current=0;
    await G.NativeMods.open();
    result.revision=9;
    await nodes.get('#mcSave').onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(nodes.get('footer').textContent,/其他窗口已保存/);
    assert.equal(written.revision,5);
    panel.close();
    await G.NativeMods.open();
    await nodes.get('#mcSave').onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(written.revision,10);
    assert.equal(written.profiles[1].order[0],'missing@1.0.0');
    assert.throws(()=>env.ModManifest.validate(mod('bad',{name:'a\nb'})),/名称无效/);
});

test('polity and engineering rules preserve zero and enforce integral stages',()=>{
    const M=env.ModManifest,G={ModManifest:M,HumanRules:{VERSION:1},Military:{validateRules:()=>({})}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../site/engine/app/config.js'),'utf8'),{window:G,URLSearchParams});
    const rules={'works.frequency':'0','works.duration':'2','works.burden':'0','politics.empireSize':'45','politics.republicStage':'6','history.unrest':'0.8'};
    const cfg=G.Config.toCfg({...G.Config.defaults(),modSnapshot:[mod('effects',{rules})]});
    assert.deepEqual([cfg.projectFrequency,cfg.projectDuration,cfg.projectBurden,cfg.empireSize,cfg.republicStage,cfg.unrestThreshold],[0,2,0,45,6,.8]);
    assert.throws(()=>M.validate(mod('bad',{rules:{'politics.republicStage':'4.5'}})));
});

test('history periods: ordered, adjacent ranges accepted, overlaps and malformed data rejected',()=>{
    const M=env.ModManifest, period={label:'new era',target:'history.birthRate',from:1200,until:1400,value:0};
    const early=mod('early',{periods:[period]}), late=mod('late',{periods:[{...period,from:1400,until:1550}]});
    const plan=M.plan([late,early]);
    assert.equal(plan.periods[0].from,1200);
    assert.equal(plan.periods[0].value,0);
    assert.throws(()=>M.plan([early,{...early,id:'overlap'}]),/重叠/);
    for(const change of [{from:-5},{from:1400},{until:2.5},{target:'constructor'},{label:'<img>'},{value:20},{script:true}])
        assert.throws(()=>M.validate(mod('bad',{periods:[{...period,...change}]})));
});

test('three and four segment game versions stay distinct',()=>{
    for(const v of ['1.7.11','1.7.0.5']) resolve([mod('exact',{gameVersions:[v]})],v);
    assert.throws(()=>resolve([mod('old',{gameVersions:['1.7.0.*']})],'1.7.11'));
    resolve([mod('wide',{gameVersions:['1.7.*']})],'1.7.11');
});

test('handbooks cover declared numeric ranges and enumerated generation channels', () => {
    const read = (file) => fs.readFileSync(path.join(__dirname, '../docs', file), 'utf8').split('\n');
    const wizard = read('mod接口与字段速查.md');
    const generation = read('mod-systems.md');
    for (const [key, spec] of Object.entries(env.ModManifest.SCHEMA)) {
        if (spec.type !== 'number' && !Object.hasOwn(env.ModManifest.channelFields, key)) continue;
        const lines = spec.scope === 'wizard' ? wizard : generation;
        const row = lines.find((line) => line.startsWith('| `' + key + '` |'));
        assert.ok(row, 'missing rule ' + key);
        if (spec.type !== 'number') continue;
        const range = row.split('|')[3].replaceAll(',', '').match(/^\s*(-?\d+(?:\.\d+)?)–(-?\d+(?:\.\d+)?)/);
        assert.ok(range, key);
        const [, low, high] = range;
        assert.ok(spec.validate(low) && spec.validate(high), key);
        assert.ok(Number(low) < Number(high), key);
        if (spec.min !== undefined) assert.equal(Number(low), spec.min, key);
        if (spec.max !== undefined) assert.equal(Number(high), spec.max, key);
    }
});
