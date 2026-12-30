const assert = require('node:assert/strict');
globalThis.self=globalThis;globalThis.HistoryDate={ceil:x=>Math.ceil(x*12)/12};
require('../site/engine/core/history/polity.js');
const CE={NUM:['','一世','二世'],TEMPLE:[],ext:()=>({people:{surnames:['甲']},regnal:'simple',gov:{org:{king:'君主',rebel:'义军',republic:'共和'},style:'central'},ruler:{king:'王',rebel:'将',republic:'执政官',empire:'皇帝'},family:'',house:'{s}氏'}),personName:()=>({surname:'甲',given:'明'})};
// 记录布局：[6] 上位方式(acc) [7] 即位年龄 [8] 结局(fate)。词表以 polity.js rulerLives 与 app/ruler-life.js 的 ACC 为准：
// 开国 found、父死子继 son、换朝 coup/revolution/usurp、共和续任 elect、起义首领 rebel 及其续任 rebel2。
function run({start='found',kind='king',rnd=()=>.5,houses=[[100,'甲','甲氏',0],[140,'乙','乙氏',1]],end=190}={}) {
  const q={id:1,born:100,died:end,parents:['dynasty','revolution'].includes(start)?[{kind:'dynasty',id:0}]:[],bornHow:start,rtype:kind==='rebel'?1:undefined,houses,rulingCulture:[[100,0]],lin:1,children:[]};
  HistoryPolity.buildDynastyRulers(q,{CE,libAt:()=>({id:'a'}),rnd,accessionRnd:()=>1,end,govKey:()=>kind,formAt:()=> 'kingdom',religions:[],regCount:new Map(),firstOf:new Map()});
  return q;
}
const acc=r=>r[6], fate=r=>r[8];
let q=run();assert.equal(acc(q.rulers[0]),'found');assert.ok(q.rulers.some(r=>acc(r)==='son'),'须有父死子继');let coup=q.rulers.find(r=>r[3]===1);assert.equal(coup[0],140);assert.equal(acc(coup),'coup');assert.equal(fate(q.rulers[q.rulers.indexOf(coup)-1]),'deposed','政变前任结局应为被废黜（rnd<0.55）');
assert.equal(q.rulers.filter(r=>acc(r)==='coup').length,1,'宫变在同一国家内只产生一次新王室交接');
q=run({start:'dynasty'});assert.equal(acc(q.rulers[0]),'usurp','绝嗣入继默认 usurp');
q=run({start:'revolution',kind:'republic'});assert.equal(acc(q.rulers[0]),'revolution');assert.ok(q.rulers.slice(1).every(r=>acc(r)==='elect'),'共和续任应为 elect');
q=run({kind:'rebel'});assert.equal(acc(q.rulers[0]),'rebel');assert.ok(q.rulers.slice(1).every(r=>acc(r)==='rebel2'),'起义军续任应为 rebel2');
q=run({rnd:()=>.9});const i=q.rulers.findIndex(r=>acc(r)==='coup');assert.ok(i>0);assert.equal(fate(q.rulers[i-1]),'murdered','政变前任结局应为被弑（rnd>=0.55）');assert.ok(q.rulers[i][0]>q.rulers[i-1][0]);
console.log('开国、父死子继、王朝政变、革命、起义和弑君交接通过；政变与前任结局（被废黜/被弑）成对。');
