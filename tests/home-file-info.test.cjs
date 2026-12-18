'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {stripTypeScriptTypes} = require('node:module');
const source = fs.readFileSync('src/ui/home.ts','utf8');
const start = source.indexOf('if (hooks.fileInfo)');
const end = source.indexOf('function settingsHtml', start);
assert.ok(start >= 0 && end > start);
const fragment = source.slice(start,end).trim().replace(/}$/, '');
const js = stripTypeScriptTypes(fragment, {mode:'strip'});
async function render(info) {
    const card = {dataset:{fileinfo:'world'},hidden:true, textContent:''};
    const label = {textContent:''};
    card.querySelector = () => label;
    new Function('hooks','$',js)({fileInfo:info}, () => ({querySelectorAll:()=>[card]}));
    await new Promise(resolve => setImmediate(resolve));
    return {card,label};
}
for (const [name,info,hidden,label] of [
    ['empty',{name:'',needsConfirm:false},true,''],
    ['linked',{name:'中文 <&>.planet.zip',needsConfirm:false},false,'中文 <&>.planet.zip'],
    ['confirm',{name:'中文 文件.planet.zip',needsConfirm:true},false,'中文 文件.planet.zip（保存时确认是否更新）']
]) test('home file info '+name, async()=>{
    const result=await render(async()=>info);
    assert.equal(result.card.hidden,hidden);
    assert.equal(result.label.textContent,label);
});
test('home file info failure and recovery', async()=>{
    const failed=await render(async()=>{throw Error('database unavailable')});
    assert.match(failed.card.textContent,/无法读取/);
    assert.equal((await render(async()=>({name:'A',needsConfirm:false}))).label.textContent,'A');
});
