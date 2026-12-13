const {validateLibrary}=require('../site/engine/core/human-rules.js').HumanRules;
const check=wallFrom=>validateLibrary({id:'qa',label:'QA',cat:'agrarian',mode:'custom',n:{cities:['A']},x:{city:{wallFrom}}},'culture');
for(let n of [undefined,'',1500,'1500',' 2000 '])check(n);
for(let n of [0,'0',-1,1.2,'1.5','abc','99999999999999999999'])require('assert').throws(()=>check(n),/筑城/);
console.log('12 passed')
