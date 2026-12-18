'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const out = esbuild.buildSync({entryPoints:['src/ui/world-file-export.ts'],write:false,format:'iife'});
const api = new Function('window',out.outputFiles[0].text + ';return window.WorldFileExport')({});
const tick = () => new Promise(resolve => setImmediate(resolve));
function card() {
    const label = {textContent:''};
    return {hidden:true,isConnected:true,querySelector:()=>label,label};
}
test('same home card recovers through all file states',async()=>{
    const el=card();
    async function render(load){api.renderWorldFileInfo(el,load);await tick();}
    await render(async()=>{throw Error('unavailable')});
    assert.match(el.label.textContent,/无法读取/);
    await render(async()=>({name:'中文 <&>.planet.zip',needsConfirm:false}));
    assert.equal(el.label.textContent,'中文 <&>.planet.zip');
    await render(async()=>{throw Error('again')});
    await render(async()=>({name:'B',needsConfirm:true}));
    assert.equal(el.label.textContent,'B（保存时确认是否更新）');
    await render(async()=>({name:'',needsConfirm:false}));
    assert.equal(el.hidden,true);
    await render(async()=>({name:'C',needsConfirm:false}));
    assert.equal(el.hidden,false);assert.equal(el.label.textContent,'C');
});
test('stale results cannot overwrite a newer card state',async()=>{
    const a=card(),b=card();let finish;
    api.renderWorldFileInfo(a,()=>new Promise(resolve=>{finish=resolve}));
    api.renderWorldFileInfo(a,async()=>({name:'new',needsConfirm:false}));
    api.renderWorldFileInfo(b,async()=>({name:'other',needsConfirm:false}));
    await tick();finish({name:'old',needsConfirm:false});await tick();
    assert.equal(a.label.textContent,'new');assert.equal(b.label.textContent,'other');
});
test('detached card ignores late results',async()=>{
    const el=card();let finish;
    api.renderWorldFileInfo(el,()=>new Promise(resolve=>{finish=resolve}));
    el.isConnected=false;finish({name:'late',needsConfirm:false});await tick();
    assert.equal(el.label.textContent,'');
});
for (const [name, first, second, expected] of [
    ['late failure after success', 'reject', 'resolve', 'new'],
    ['late success after failure', 'resolve', 'reject', '无法读取'],
    ['late success after unlink', 'resolve', 'empty', '']
]) test(name,async()=>{
    const el=card();let finish,fail;
    api.renderWorldFileInfo(el,()=>new Promise((resolve,reject)=>{finish=resolve;fail=reject}));
    api.renderWorldFileInfo(el,async()=>{
        if(second==='reject') throw Error('new failure');
        return {name:second==='empty'?'':'new',needsConfirm:false};
    });
    await tick();
    if(first==='reject')fail(Error('old failure'));
    else finish({name:'old',needsConfirm:false});
    await tick();
    assert.ok(el.label.textContent.includes(expected));
    assert.equal(el.hidden,second==='empty');
    assert.ok(!el.label.textContent.includes('old'));
});
test('relinking one card does not change another card',async()=>{
    const a=card(),b=card();
    api.renderWorldFileInfo(a,async()=>({name:'甲',needsConfirm:false}));
    api.renderWorldFileInfo(b,async()=>({name:'乙',needsConfirm:true}));
    await tick();
    api.renderWorldFileInfo(a,async()=>({name:'',needsConfirm:false}));
    await tick();
    assert.equal(a.hidden,true);
    assert.equal(b.label.textContent,'乙（保存时确认是否更新）');
});
