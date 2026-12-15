const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const env = { TextEncoder, TextDecoder, Blob, DecompressionStream };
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
