const assert=require('node:assert/strict');
globalThis.HumanRules={multiplier:()=>1};globalThis.HumanAnchors={travelDays:()=>2};
require('../site/engine/core/military.js');
const R={nR:2,off:[0,0,1,2],nbr:[2,1],eid:[0,0],edges:[{a:1,b:2,km:10,rough:0,sea:false}],cx:[0,1,2],cy:[0,1,1]};
function fixture(a,b){
  const pop=[0,a,b];
  const human={total:r=>pop[r],view:r=>[{population:pop[r],species:0,culture:0,religion:0}],adjust:(r,s,c,f,n)=>(pop[r]+=n,n)};
  const food={foodAvailable:Float64Array.from([0,1e7,1e7]),foodDemand:Float64Array.from([0,0,0]),foodProduction:Float64Array.from([0,1e6,1e6])};
  const military=Military.create({R,human,species:[{foodNeed:1}],effectsAt:()=>({}),cultureAt:()=>null,random:()=>.5});
  military.beginTick({year:100,food,owner:[-1,0,1]});
  const x={year:100,attacker:0,defender:1,source:1,target:2,edge:0,stage:4,defenderStage:4,cohesion:.7,defenderCohesion:.7};
  return {military,food,x,pop};
}
// 用例须真的低于 MIN_WAR 门槛（两军合计征集不足千人）：按现行军制，千人级聚落单方约征百余人，
// 两千人级双方合计仍不足千人；早先的 [100000,1000] 等组合单方即可成军，属正常战役而非摩擦。
for(const [a,b] of [[1000,1000],[2000,1000],[1000,2000],[2000,2000]]){
  const f=fixture(a,b), before=Array.from(f.food.foodAvailable), beforeProd=Array.from(f.food.foodProduction);const r=f.military.resolve(f.x);
  assert.equal(r.id,null);assert.equal(r.minor,true);assert.equal(r.status,'failed');assert.equal(f.military.output().campaigns.length,0);assert.deepEqual(Array.from(f.food.foodAvailable),before);assert.deepEqual(Array.from(f.food.foodProduction),beforeProd);assert.equal(f.military.output().summary.mobilized,0);assert.equal(f.military.output().summary.extraFood,0);
}
for(const walls of [false,true]){
  const f=fixture(200000,30000), r=f.military.resolve({...f.x,city:walls?{walls:true,pop:20000,capital:true,i:0}:null});
  assert.ok(r.forces.attacker.mobilized>=1000&&r.forces.defender.mobilized>=1000);assert.ok(r.battle);assert.equal(f.military.output().campaigns.length,1);console.log(walls?'围城':'野战',r.forces.attacker.mobilized,r.forces.defender.mobilized,r.battle.kind,r.status);
}
console.log('低于门槛的双方/单方尝试均无战役、无供给消耗');

// 同轮连续试探后再开战，征用名额与粮账应和未试探过的对照组完全一致。
{
  const trial = fixture(2000, 2000);
  const control = fixture(2000, 2000);
  for (let i = 0; i < 3; i++) {
    assert.equal(trial.military.resolve(trial.x).minor, true);
    assert.deepEqual(trial.food, control.food);
    assert.deepEqual(trial.military.output().summary, control.military.output().summary);
  }
  for (const f of [trial, control]) {
    f.pop[1] = 200000;
    f.pop[2] = 30000;
  }
  const actual = trial.military.resolve(trial.x);
  const expected = control.military.resolve(control.x);
  assert.ok(actual.battle);
  assert.deepEqual(actual.forces, expected.forces);
  assert.deepEqual(trial.food, control.food);
}
