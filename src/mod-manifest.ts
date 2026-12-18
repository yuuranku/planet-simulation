// Schema 1 metadata shared by the page and classic workers. No package code runs here.
(function (G: typeof globalThis) {
    'use strict';
    type ModRules = Record<string,string>;
    type ModPackage = Readonly<{
        schema: 1; id:string; version:string; name:string; rules:ModRules; gameVersions:readonly string[];
        requires:ModRules; conflicts:readonly string[]; loadAfter:readonly string[];
        periods?:readonly Period[]; libraries?:readonly Library[]; regions?:readonly Region[]; system?:readonly Metric[]; scope?:string; author?:string; description?:string; license?:string; homepage?:string;
    }>;
    type ModSpec = {field?:string;min?:number;max?:number;scope:string; type:string; label:string; validate:(v:string)=>boolean; normalize?:(v:unknown)=>unknown};
    const metadata = Object.freeze({author:100, description:500, license:100, homepage:512});
    const fields = new Set([...Object.keys(metadata), 'schema', 'id', 'name', 'version', 'gameVersions', 'requires', 'loadAfter', 'conflicts', 'system', 'scope', 'regions', 'libraries', 'periods', 'rules']);
    const version = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
    const gameVersion = /^\d{1,9}(?:\.\d{1,9}){2,3}$/;
    const id = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
    const record = (v:unknown): v is Record<string,unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
    function check(ok:unknown, message:string): asserts ok {
        if (!ok) throw new Error(message);
    }
    function matches(re:RegExp, v:unknown): v is string {
        return typeof v === 'string' && v.length <= 64 && re.test(v);
    }
    function list(values:unknown, re:RegExp, context:string):readonly string[] {
        check(Array.isArray(values) && values.length <= 256 &&
            values.every(v => matches(re, v)) && new Set(values).size === values.length,
            context + ' 格式错误或存在重复项');
        return Object.freeze(values.slice());
    }
    const target = /^\d{1,9}\.\d{1,9}\.(?:\*|\d{1,9}(?:\.(?:\*|\d{1,9}))?)$/;
    const color = (scope:string,label:string) => ({scope,label,type:'color',validate:(v:string) => /^#[a-f0-9]{6}$/i.test(v)});
    const numeric=(label:string,min:number,max:number,integer=false):ModSpec=>({
        scope:'wizard',type:'number',label,min,max,validate:v=>/^[0-9]{1,8}(?:[.][0-9]{1,6})?$/.test(v)&&+v>=min&&+v<=max&&(!integer||Number.isInteger(+v))
    });
    const bigInteger=(label:string,min:number,max:number):ModSpec=>({
        scope:'simulation',type:'number',label,validate:v=>/^(?:0|[1-9][0-9]{0,14})$/.test(v)&&+v>=min&&+v<=max
    });
    const signedNumber=(label:string,min:number,max:number):ModSpec=>({
        scope:'simulation',type:'number',label,validate:v=>/^-?[0-9]{1,6}(?:[.][0-9]{1,6})?$/.test(v)&&+v>=min&&+v<=max
    });
    const SCHEMA:Readonly<Record<string,ModSpec>> = Object.freeze({
        'agriculture.soilExponent':{field:'soilExponent',...{...numeric('土壤敏感度',0.1,3),scope:'simulation'}},
        'agriculture.irrigation':{field:'irrigationGain',...{...numeric('灌溉增益',0,4),scope:'simulation'}},
        'settlement.floodPenalty':{field:'floodPenalty',...{...numeric('泛滥惩罚',0,1),scope:'simulation'}},
        'cities.capitalWeight':{field:'capitalWeight',...{...numeric('首都吸引力',0.1,6),scope:'simulation'}},
        'cities.metroWeight':{field:'metroWeight',...{...numeric('大都会权重',0.1,10),scope:'simulation'}},
        'cities.townWeight':{field:'townWeight',...{...numeric('城镇权重',0.1,5),scope:'simulation'}},
        'population.foodDaily':{field:'foodDaily',...{...numeric('每日能量需求',1000,5000),scope:'simulation'}},
        'population.habitatExponent':{field:'habitatExponent',...{...numeric('宜居敏感度',0.1,3),scope:'simulation'}},
        'wonders.frequency':{field:'wonderFrequency',...{...numeric('奇观生成倍率',0.1,3),scope:'simulation'}},
        'wonders.survival':{field:'wonderRetention',...{...numeric('奇观留存倍率',0,2),scope:'simulation'}},
        'works.scale':{field:'workScale',...{scope:'simulation',type:'enum',label:'重大工程推演规模',validate:(v:string)=>['off','modest','normal','grand'].includes(v)}},
        'wonders.density':{field:'wonderDensity',...{scope:'simulation',type:'enum',label:'奇观密度档',validate:(v:string)=>['sparse','normal','rich'].includes(v)}},
        'wonders.survivalMode':{field:'wonderSurvival',...{scope:'simulation',type:'enum',label:'奇观留存档',validate:(v:string)=>['low','normal','high'].includes(v)}},
        'wonders.myth':{field:'wonderMyth',...{scope:'simulation',type:'enum',label:'奇观叙事风格',validate:(v:string)=>['realistic','legend','fantasy'].includes(v)}},
        'water.channelThreshold':{field:'channelThreshold',...{...numeric('河道流量阈值倍率',0.5,3),scope:'simulation'}},
        'geology.plateSpeed':{field:'plateSpeed',...{...numeric('板块运动倍率',0.2,3),scope:'simulation'}},
        'climate.tropicalEdge':{field:'tropicalEdge',...{...numeric('热带环流边界纬度',18,42),scope:'simulation'}},
        'climate.polarEdge':{field:'polarEdge',...{...numeric('极地环流边界纬度',44,74),scope:'simulation'}},
        'climate.temperatureOffset':{field:'temperatureOffset',...signedNumber('年均温偏移（℃）',-20,20)},
        'climate.precipitationMultiplier':{field:'precipitationMultiplier',...{...numeric('降水倍率',0.1,5),scope:'simulation'}},
        'planet.rotationHours':{field:'day',...{...numeric('自转周期（小时）',0.5,240),scope:'simulation'}},
        'planet.yearDays':{field:'yearDays',...{...numeric('公转周期（地球日）',1,4000),scope:'simulation'}},
        'planet.axialTilt':{field:'tilt',...{...numeric('轴倾角（度）',0,90),scope:'simulation'}},
        'planet.solarConstant':{field:'flux',...{...numeric('恒星辐射（W/m²）',500,2000),scope:'simulation'}},
        'planet.landFraction':{field:'land',...{...numeric('陆地比例',0.05,0.95),scope:'simulation'}},
        'planet.tectonicActivity':{field:'activity',...{...numeric('构造活动强度',0.2,3),scope:'simulation'}},
        'planet.plateCount':{field:'plates',...{...numeric('板块数量',2,64,true),scope:'simulation'}},
        'society.countryCount':{field:'countries',...{...numeric('国家与政体数量',1,300,true),scope:'simulation'}},
        'society.cultureCount':{field:'cultures',...{...numeric('文化数量',1,200,true),scope:'simulation'}},
        'society.languageCount':{field:'languages',...{...numeric('语言数量',1,200,true),scope:'simulation'}},
        'society.religionCount':{field:'religions',...{...numeric('宗教数量',1,100,true),scope:'simulation'}},
        'society.townCount':{field:'towns',...{...numeric('聚落目标数量',1,20000,true),scope:'simulation'}},
        'society.nomadShare':{field:'nomadShare',...{...numeric('游牧/自治人口比例',0,1),scope:'simulation'}},
        'society.tribalShare':{field:'tribal',...{...numeric('部落向国家过渡比例（旧版目标）',0,1),scope:'simulation'}},
        'history.birthRate':{field:'birthMultiplier',...{...numeric('出生倍率',0,1.5),scope:'simulation'}},
        'culture.assimilation':{field:'assimilationMultiplier',...{...numeric('文化同化倍率',0,3),scope:'simulation'}},
        'religion.spread':{field:'spreadMultiplier',...{...numeric('信仰传播倍率',0,3),scope:'simulation'}},
        'history.policyInterval':{field:'policyInterval',...{...numeric('多物种政策评估周期',10,200,true),scope:'simulation'}},
        'town.density':{field:'builtDensity',...{...numeric('建成区密度倍率',0.5,2),scope:'simulation'}},
        'town.blockLength':{field:'blockLength',...{...numeric('街区长度倍率',0.65,1.8),scope:'simulation'}},
        'town.blockDepth':{field:'blockDepth',...{...numeric('街区纵深倍率',0.65,1.8),scope:'simulation'}},
        'town.grid':{field:'gridWeight',...{...numeric('网格路网权重',0,1),scope:'simulation'}},
        'town.storeys':{field:'storeysScale',...{...numeric('建筑楼层倍率',0.25,3),scope:'simulation'}},
        'town.coverage':{field:'coverageScale',...{...numeric('建筑覆盖率倍率',0.5,1.5),scope:'simulation'}},
        'town.lotFront':{field:'lotFrontScale',...{...numeric('临街面宽倍率',0.5,1.5),scope:'simulation'}},
        'history.revolt':{field:'revoltMultiplier',...{...numeric('动乱概率倍率',0,2),scope:'simulation'}},
        'history.famine':{field:'famineMultiplier',...{...numeric('饥荒触发倍率',0,2),scope:'simulation'}},
        'works.frequency':{field:'projectFrequency',...{...numeric('工程开工概率倍率',0,3),scope:'simulation'}},
        'works.duration':{field:'projectDuration',...{...numeric('施工年限倍率',0.25,4),scope:'simulation'}},
        'works.burden':{field:'projectBurden',...{...numeric('工程劳役压力倍率',0,3),scope:'simulation'}},
        'politics.empireSize':{field:'empireSize',...{...numeric('帝国基础规模门槛',5,100,true),scope:'simulation'}},
        'politics.republicStage':{field:'republicStage',...{...numeric('首都革命所需发展阶段',3,8,true),scope:'simulation'}},
        'history.unrest':{field:'unrestThreshold',...{...numeric('动乱阈值倍率',0.5,1.5),scope:'simulation'}},
        'agriculture.yield':{field:'foodMultiplier',...{...numeric('农业产能倍率',0.25,4),scope:'simulation'}},
        'soil.fertilityMultiplier':{field:'fertilityMultiplier',...{...numeric('土壤肥力倍率',0.25,3),scope:'simulation'}},
        'cities.urbanShare':{field:'urbanShare',...{...numeric('城镇人口分配比例',0.01,0.95),scope:'simulation'}},
        'population.capacityBaseline':{field:'capacityBaseline',...{...numeric('承载基线倍率',0.05,1000),scope:'simulation'}},
        'population.eraCap':{field:'populationEraCap',...bigInteger('时代承载上限（人）',1,1e12)},
        'population.capMax':{field:'populationCapMax',...bigInteger('人口硬上限（人）',0,1e12)},
        'roads.level':{field:'transport',...{...numeric('交通等级',0,2,true),scope:'simulation'}},
        workScale:{scope:'poi',label:'工程规模',type:'enum',validate:v=>['off','modest','normal','grand'].includes(v)},
        wonderDensity:{scope:'poi',label:'奇观密度',type:'enum',validate:v=>['sparse','normal','rich'].includes(v)},
        wonderSurvival:{scope:'poi',label:'奇观留存',type:'enum',validate:v=>['low','normal','high'].includes(v)},
        wonderMyth:{scope:'poi',label:'奇观叙事',type:'enum',validate:v=>['realistic','legend','fantasy'].includes(v)},
        'north.areaPercent':numeric('北极大陆占比',.5,10),
        'south.areaPercent':numeric('南极大陆占比',.5,10),
        'star.solarConstantWm2':numeric('辐照度',800,1800),
        'radius.radiusKm':numeric('半径',3000,10000),
        'day.rotationPeriodHours':numeric('自转周期',6,96),
        'orbit.orbitalPeriodDays':numeric('公转周期',60,1200),
        'orbit.axialTiltDegrees':numeric('轴倾角',0,90),
        'moons.moonCount':numeric('卫星数',0,8,true),
        'plates.plateCount':numeric('板块数',4,32,true),
        'plates.tectonicActivity':numeric('构造活动',0,1),
        'land.landPercent':numeric('陆地占比',5,80),
        'structure.continentCount':numeric('大陆核心数',3,12,true),
        'culture.civilizationCount':numeric('文化圈数',1,40,true),
        'culture.languageCount':numeric('语言数',1,80,true),
        'culture.religionCount':numeric('宗教数',1,40,true),
        'politics.stateCount':numeric('国家数量目标',1,480,true),
        'nomad.nomadPercent':numeric('游牧部落占比',0,60),
        'age.year':numeric('历史结束年份',1800,4840,true),
        accent: color('ui','强调色'),
        titleColor: color('ui','世界名称'),
        statsColor: color('ui','世界统计'),
        markerColor: color('map','图标色'),
        roadColor: color('map','陆路颜色'),
        townTint: color('town','城镇色调'),
        marker: {scope:'map',label:'地图图标',type:'bitmap',validate:(v:string) => /^[01]{81}$/.test(v),
            normalize:(v:unknown) => Array.isArray(v) && v.length===9 && v.every(row=>typeof row==='string' && /^[01]{9}$/.test(row)) ? v.join('') : v},
        'preset.*': {scope:'wizard',label:'预设',type:'choice',validate:(v:string) => /^[a-zA-Z0-9.]{1,24}$/.test(v)}
    });
    for (const spec of Object.values(SCHEMA)) Object.freeze(spec);
    function describe(name:string):ModSpec|undefined {
        if (/^preset\.[a-zA-Z]{1,32}$/.test(name)) return SCHEMA['preset.*'];
        return name !== 'preset.*' && Object.hasOwn(SCHEMA,name) ? SCHEMA[name] : undefined;
    }
    const capabilities = () => Object.freeze(Object.keys(SCHEMA));
    function pick(rules:ModRules,...scopes:string[]) {
        return Object.fromEntries(Object.entries(rules).filter(([k]) => scopes.includes(describe(k)?.scope ?? "")));
    }
    // World summary API v1. Only named numbers cross the boundary.
    const collections = Object.freeze(['cities','countries','provinces','cultures','languages','religions',
        'species','tribes','forts','heritage','naturals','works','wonders','bridges','rivers','smallLakes','deltas','plates']);
    const inputs = Object.freeze([...collections,'population','populationDensityMean','basinCount','magicEnabled']);
    const scopes = Object.freeze({
        world:[], cities:['pop','capitalFlag','seatFlag','x','y'], countries:['pop','area','x','y'],
        cells:['x','y','elevation','temperature','rainfall','biome','climate','lake','flow','frost','irrigation','land'],
        ...Object.fromEntries(collections.filter(k=>k!=='cities' && k!=='countries').map(k=>[k,['x','y']]))
    }) as Readonly<Record<string,readonly string[]>>;
    for(const keys of Object.values(scopes))Object.freeze(keys);
    const operations = ['gt','gte','eq','lt','lte','abs','floor','add','subtract','multiply','divide','min','max'] as const;
    type Metric = Readonly<{key:string; label:string; op:typeof operations[number]; a:string|number; b:string|number}>;
    type Period=Readonly<{from:number;until:number;label:string;target:string;value:number}>;
    const periodTargets=new Map([['history.birthRate',1.5],['culture.assimilation',3],['religion.spread',3]]);
    function periods(raw:unknown):readonly Period[]{
        check(Array.isArray(raw)&&raw.length>0&&raw.length<=32,'历史阶段需要 1–32 条');
        return Object.freeze(raw.map((item:unknown)=>{
            check(record(item)&&Object.keys(item).every(k=>['from','until','target','value','label'].includes(k)),'未知历史阶段字段');
            const {from,until,label,target,value}=item;
            check(typeof from==='number'&&typeof until==='number'&&Number.isInteger(from)&&Number.isInteger(until)&&from>=0&&from<until&&until<=100000,'无效历史年份');
            check(typeof target==='string'&&periodTargets.has(target)&&typeof value==='number'&&value>=0&&value<=periodTargets.get(target)!,'无效历史修正');
            check(typeof label==='string'&&label.trim()&&label.length<=80&&!/[<>\x00-\x1f\x7f]/.test(label),'无效历史阶段标题');
            return Object.freeze({from,until,label,target,value});
        }));
    }
    function schedule(items:readonly ModPackage[]){
        const list=items.flatMap(m=>m.periods??[]).sort((a,b)=>a.from-b.from);
        check(list.length<=128,'组合历史阶段超过 128 条');
        const ends=new Map<string,number>();
        for(const p of list){
            check((ends.get(p.target)??0)<=p.from,'历史阶段重叠 '+p.target);
            ends.set(p.target,p.until);
        }
        return list;
    }
    type Library={kind:string;id:string;[key:string]:unknown};
    const libraryKeys=new Map([
        ['culture',['cat','mode','style','n','t','c']],
        ['religion',['mode','type','spread','cats','names','doctrines','clergy','symbol','relic']],
        ['species',['spaces','description','temperature','mountainMobility','foodNeed','life']]
    ]);
    function libraryData(v:unknown,depth=0):unknown{
        check(depth<=6,'资料嵌套过深');
        if(Array.isArray(v)){
            check(v.length<=512,'资料列表过长');
            return Object.freeze(v.map(x=>libraryData(x,depth+1)));
        }
        if(record(v)){
            for(const key of Object.keys(v))check(!Object.hasOwn(Object.prototype,key)&&key!=='prototype','保留资料字段');
            return Object.freeze(Object.fromEntries(Object.entries(v).map(([key,x])=>[key,libraryData(x,depth+1)])));
        }
        check((typeof v==='string'&&v.length<=256&&!/[<>]/.test(v))||Number.isFinite(v),'无效资料值');
        return v;
    }
    function libraries(raw:unknown):readonly Library[]{
        const rules=(G as typeof globalThis & {HumanRules?:{validateLibrary:(d:unknown,k:string)=>void}}).HumanRules;
        check(rules&&Array.isArray(raw)&&raw.length>0&&raw.length<=32,'资料包需加载人文规则且包含 1–32 项');
        return Object.freeze(raw.map((entry:unknown)=>{
            check(record(entry)&&typeof entry['kind']==='string','缺少资料类别');
            const {kind,...payload}=entry;
            const extra=libraryKeys.get(kind);
            check(extra&&Object.keys(payload).every(k=>['id','label','color','traits',...extra].includes(k)),'未知资料字段或类别');
            const definition=libraryData(payload) as Record<string,unknown>;
            check(matches(id,definition['id'])&&definition['id'].includes('.'),'资料 ID 需要带命名空间');
            if(definition['traits']!==undefined)check(Array.isArray(definition['traits'])&&definition['traits'].every((t:unknown)=>record(t)&&Object.keys(t).every(k=>k==='strength'||k==='id')),'词条字段无效');
            rules.validateLibrary(definition,kind);
            return Object.freeze({kind,...definition,id:definition['id']});
        }));
    }
    type Region = Readonly<{target:string;field:string;low:number;high:number;factor:number;offset:number}>;
    function regions(raw:unknown):readonly Region[]{
        check(Array.isArray(raw)&&raw.length>0&&raw.length<=16,'区域规则需要 1–16 条');
        return Object.freeze(raw.map((entry:unknown)=>{
            check(record(entry)&&Object.keys(entry).every(k=>['target','field','low','high','factor','offset'].includes(k)),'未知区域规则字段');
            const {target,field,low,high,factor,offset}=entry;
            check(typeof target==='string'&&['agriculture','habitability','capacity'].includes(target),'无效区域写入目标');
            check(typeof field==='string'&&['temperature','rainfall','biome','climate','slope','coastal'].includes(field),'无效区域条件');
            check(typeof low==='number'&&typeof high==='number'&&low>=-1e6&&high<=1e6&&low<=high,'区域条件范围无效');
            check(typeof factor==='number'&&factor>=0&&factor<=4&&typeof offset==='number'&&Math.abs(offset)<=1,'区域修正范围无效');
            return Object.freeze({target,field,low,high,factor,offset});
        }));
    }
    function system(raw:unknown,scope:string):readonly Metric[] {
        check(Array.isArray(raw) && raw.length>0 && raw.length<=32,'系统需要 1–32 个指标');
        const known = new Set([...inputs,...scopes[scope],'year']);
        const operand = (v:unknown):string|number => {
            check(typeof v==='number' ? Number.isFinite(v) && Math.abs(v)<=1e15 :
                typeof v==='string' && known.has(v),'无效常数或未知指标 '+String(v));
            return v as string|number;
        };
        return Object.freeze(raw.map((row:unknown)=>{
            check(record(row) && Object.keys(row).every(k=>['key','label','op','a','b'].includes(k)),'未知指标字段，请检查或升级');
            const {key,label}=row;
            const op=operations.find(x=>x===row['op']);
            check(matches(id,key) && !known.has(key) && typeof label==='string' && label.trim() && label.length<=48 && op,'指标名称、标识或运算无效');
            const a=operand(row['a']), b=operand(row['b']);
            known.add(key);
            return Object.freeze({key,label,op,a,b});
        }));
    }
    function evaluate(items:unknown, world:unknown, index=0) {
        check(record(world),'缺少世界数据');
        const m=resolve(items,snapshot)[index];
        check(m?.system,'缺少系统');
        const scope=m.scope??'world';
        const base=new Map<string,number>();
        if(record(world['cfg'])&&typeof world['cfg']['endYear']==='number')base.set('year',world['cfg']['endYear']);
        for(const key of collections) {
            const list=world[key];
            if(Array.isArray(list)) base.set(key,list.length);
        }
        for(const key of ['population','populationDensityMean','basinCount']) {
            const value=key==='basinCount'?world[key]:record(world['stats'])?world['stats'][key]:undefined;
            if(typeof value==='number' && Number.isFinite(value)) base.set(key,value);
        }
        if('magic' in world) base.set('magicEnabled',world['magic']?1:0);
        const source=scope==='world'?[{}]:scope==='cells'?world['modCells']:world[scope];
        if(!Array.isArray(source)) return [];
        const rows: {name:string;x:number|undefined;y:number|undefined;values:(number|null)[]}[]=[];
        const values=new Map(base);
        const read=(v:string|number)=>typeof v==='number'?v:values.get(v)??NaN;
        for(const item of source.slice(0,16384)){
            if(!record(item))continue;
            for(const k of scopes[scope]){
                const v=k==='capitalFlag'?Number(item['capital']!==undefined):k==='seatFlag'?Number(item['seat']!==undefined):
                    scope==='countries' && k==='x'?item['lx']:scope==='countries' && k==='y'?item['ly']:item[k];
                values.set(k,typeof v==='number' && Number.isFinite(v)?v:NaN);
            }
            const result=m.system.map(row=>{
                const a=read(row.a), b=read(row.b);
                let v=NaN;
                if(Number.isFinite(a)&&Number.isFinite(b))switch(row.op){
                    case 'add':v=a+b;break;
                    case 'subtract':v=a-b;break;
                    case 'multiply':v=a*b;break;
                    case 'divide':v=a/b;break;
                    case 'min':v=Math.min(a,b);break;
                    case 'max':v=Math.max(a,b);break;
                    case 'gt':v=+(a>b);break;
                    case 'gte':v=+(a>=b);break;
                    case 'eq':v=+(a===b);break;
                    case 'lt':v=+(a<b);break;
                    case 'lte':v=+(a<=b);break;
                    case 'abs':v=Math.abs(a);break;
                    case 'floor':v=Math.floor(a);break;
                }
                values.set(row.key,Number.isFinite(v)?v:NaN);
                return Number.isFinite(v)?v:null;
            });
            rows.push({name:typeof item['name']==='string'?item['name']:scope==='world'?m.name:'#'+(rows.length+1),x:values.get('x'),y:values.get('y'),values:result});
        }
        return rows;
    }
    function validate(m:unknown):ModPackage {
        check(record(m) && m['schema'] === 1, '仅支持 schema 1，请检查清单或升级游戏客户端');
        for (const field of Object.keys(m))
            check(fields.has(field), '不支持的模组字段 ' + field + '，请检查拼写或升级游戏客户端');
        check(matches(id, m['id']), '无效的模组 ID');
        const key = m['id'];
        const scope=m['scope']===undefined?'world':m['scope'];
        check(typeof scope==='string' && Object.hasOwn(scopes,scope) && (m['scope']===undefined || m['system']!==undefined),'无效系统作用域');
        check(typeof m['name'] === 'string' && m['name'].trim() && m['name'].length <= 100 && !/[\x00-\x1f\x7f]/.test(m['name']), key + ' 名称无效');
        check(matches(version, m['version']), key + ' 版本无效');
        const info:ModRules = {};
        for (const [field,limit] of Object.entries(metadata)) {
            if (!Object.hasOwn(m,field)) continue;
            const v = m[field];
            check(typeof v==='string' && v.trim() && v.length<=limit && !/[\x00-\x1f\x7f]/.test(v), key+' 无效的 '+field);
            if (field==='homepage') {
                let url;
                try { url = new URL(v); } catch {}
                check(url && /^https?:$/.test(url.protocol) && !url.username && !url.password, key+' 无效的 homepage');
            }
            info[field]=v.trim();
        }
        const input = m['rules'] === undefined ? {} : m['rules'];
        check(record(input), key + ' 规则须为对象');
        const rules:ModRules = {};
        for (const [k,v] of Object.entries(input)) {
            const spec = describe(k);
            const value = spec?.normalize ? spec.normalize(v) : v;
            check(spec, key+' 不支持的扩展字段 '+k+'，请检查拼写或升级游戏客户端');
            check(typeof value==='string' && spec.validate(value), key+' 扩展字段值无效 '+k);
            rules[k]=value;
        }
        const games = list(m['gameVersions'], target, key + ' gameVersions');
        check(games.length, key + ' 未指定游戏版本');
        const deps = m['requires'] === undefined ? {} : m['requires'];
        check(record(deps) && Object.keys(deps).length <= 256, key + ' requires 必须为版本映射');
        for (const [dep, wanted] of Object.entries(deps))
            check(matches(id, dep) && (wanted === '*' || matches(version, wanted)), key + ' 依赖格式错误 ' + dep);
        const refs = (field:string) => list(m[field] === undefined ? [] : m[field], id, key + ' ' + field);
        return Object.freeze({
            ...info, ...(m['periods']===undefined?{}:{periods:periods(m['periods'])}), ...(m['libraries']===undefined?{}:{libraries:libraries(m['libraries'])}), ...(m['regions']===undefined?{}:{regions:regions(m['regions'])}), ...(m['system'] === undefined ? {} : {scope,system:system(m['system'],scope)}), rules: Object.freeze(rules), schema: 1, id: key, name: m['name'].trim(), version: m['version'], gameVersions: games,
            requires: Object.freeze({ ...deps } as ModRules), loadAfter: refs('loadAfter'), conflicts: refs('conflicts')
        });
    }
    function parse(text:string) {
        check(typeof text === 'string' && text.length <= 65536 &&
            new TextEncoder().encode(text).length <= 65536, '模组清单须为不超过 64 KiB 的文本');
        return validate(JSON.parse(text.replace(/^\uFEFF/, '')));
    }
    // Only already embedded schema-1 snapshots can skip the installation version gate.
    const snapshot = Symbol('stored snapshot');
    function resolve(selected:unknown, game:string|typeof snapshot) {
        check(game === snapshot || matches(gameVersion, game), '游戏版本格式错误');
        check(Array.isArray(selected) && selected.length <= 256, '组合最多允许 256 个模组');
        const byId = new Map<string,ModPackage>(), pending = new Map<string,Set<string>>(), result:ModPackage[] = [];
        for (const item of selected) {
            const m = validate(item);
            check(!byId.has(m.id), '组合中存在重复模组 ' + m.id);
            if (game !== snapshot) check(m.gameVersions.some(v => v.endsWith('*') ? game.startsWith(v.slice(0,-1)) : game===v), m.id + ' 不支持游戏版本 ' + game);
            byId.set(m.id, m);
        }
        for (const m of byId.values()) {
            for (const other of m.conflicts)
                check(!byId.has(other), m.id + ' 与 ' + other + ' 互斥');
            for (const [dep, wanted] of Object.entries(m.requires)) {
                const found = byId.get(dep);
                check(found, m.id + ' 缺少依赖 ' + dep + ' ' + wanted);
                check(wanted === '*' || wanted === found.version,
                    m.id + ' 需要 ' + dep + ' ' + wanted + '，当前为 ' + found.version);
            }
            pending.set(m.id, new Set([...Object.keys(m.requires), ...m.loadAfter.filter(k => byId.has(k))]));
        }
        while (pending.size) {
            // Map insertion order breaks ties between currently eligible packages.
            let next;
            for (const [key, deps] of pending) {
                if (!deps.size) { next = key; break; }
            }
            if (!next) {
                // Every remaining vertex has a predecessor. Follow one until it repeats.
                const path:string[] = [];
                let key = pending.keys().next().value!;
                while (!path.includes(key)) {
                    path.push(key);
                    key = pending.get(key)!.values().next().value!;
                }
                throw new Error('循环依赖 ' + path.slice(path.indexOf(key)).concat(key).join(' → '));
            }
            result.push(byId.get(next)!);
            pending.delete(next);
            for (const deps of pending.values()) deps.delete(next);
        }
        return Object.freeze(result);
    }
    function analyze(items:unknown, game:string|typeof snapshot) {
        const overrides = [];
        const rules:ModRules = {};
        const owners = new Map<string,string>();
        const ordered = resolve(items, game);
        const periods=Object.freeze(schedule(ordered));
        const libraryIds=new Set<string>();
        for(const m of ordered)for(const lib of m.libraries??[]){
            const key=lib.kind+':'+lib.id;
            check(!libraryIds.has(key)&&libraryIds.size<128,'资料重复或组合超过 128 项 '+key);
            libraryIds.add(key);
        }
        check(ordered.reduce((n,m)=>n+(m.regions?.length??0),0)<=24,'组合最多允许 24 条区域规则');
        check(JSON.stringify(ordered).length <= 262144, '组合快照超过容量限制');
        for (const m of ordered) {
            for (const [name, value] of Object.entries(m.rules)) {
                const previous = owners.get(name);
                if (previous) {
                    check(Object.hasOwn(m.requires,previous) || m.loadAfter.includes(previous),
                        m.id + ' 与 ' + previous + ' 重复定义规则 ' + name);
                    overrides.push(Object.freeze({name,from:previous,to:m.id}));
                }
                owners.set(name, m.id);
                rules[name] = value;
            }
        }
        const rows=ordered.flatMap(m=>(m.regions??[]).map((r,i)=>({...r,source:m.id+'#'+(i+1)})));
        const overlapReport=[];
        for(const [i,a] of rows.entries())for(const b of rows.slice(i+1)){
            if(a.target!==b.target)continue;
            const same=a.field===b.field,low=Math.max(a.low,b.low),high=Math.min(a.high,b.high);
            if(same&&low>high)continue;
            overlapReport.push({target:a.target,sources:[a.source,b.source],
                ...(same?{field:a.field,low,high}:{kind:'cross-field',fields:[a.field,b.field]})});
        }
        const counts=new Map<string,number>();
        for(const m of ordered)for(const lib of m.libraries??[])counts.set(lib.kind,(counts.get(lib.kind)??0)+1);
        const poolReport=ordered.flatMap(m=>(m.libraries??[]).map(lib=>({
            source:m.id,kind:lib.kind,id:lib.id,modEntries:counts.get(lib.kind)
        })));
        return Object.freeze({overlapReport,poolReport,rules:Object.freeze(rules), overrides:Object.freeze(overrides),periods,
            content:Object.freeze(ordered.flatMap(m=>m.libraries??[])),
            regions:Object.freeze(ordered.flatMap(m=>m.regions??[])),
            cells:ordered.some(m=>m.scope==='cells')});
    }
    function compile(items:unknown,game:string|typeof snapshot) {
        return analyze(items,game).rules;
    }
    // Read a bounded collection of data files in memory. No paths are extracted.
    async function unpack(bytes:Uint8Array) {
        const decode = (b:Uint8Array) => new TextDecoder('utf-8', {fatal:true}).decode(b);
        check(bytes.length <= 524288, '模组包超过 512 KiB');
        if (bytes[0] !== 80) return parse(decode(bytes));
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        const u16 = (i:number) => view.getUint16(i,true), u32 = (i:number) => view.getUint32(i,true);
        const end = bytes.length - 22;
        check(end >= 85 && u32(end) === 0x06054b50 && !u32(end+4) && !u16(end+20), 'ZIP 目录错误');
        const count = u16(end+10), directory = u32(end+16);
        check(count && count <= 32 && count === u16(end+8) && directory+u32(end+12)===end, 'ZIP 项数或长度错误');
        const files = new Map<string,string>(), ranges:number[][] = [];
        let c = directory, total = 0;
        for(let i=0;i<count;i++) {
            check(c+46<=end && u32(c)===0x02014b50 && !u16(c+34), '无效的 ZIP 文件目录');
            const off=u32(c+42), len=u16(c+28), size=u32(c+24), packed=u32(c+20);
            const next=c+46+len+u16(c+30)+u16(c+32);
            check(next<=end && off+30<=directory && u32(off)===0x04034b50,'ZIP 文件头错误');
            const name=decode(bytes.subarray(c+46,c+46+len));
            check(/^(mod|[a-z][a-z0-9-]{0,31})\.json$/.test(name) && !files.has(name) &&
                len===u16(off+26) && name===decode(bytes.subarray(off+30,off+30+len)), 'ZIP 根目录文件名无效或重复');
            const method=u16(c+10), flags=u16(c+8), start=off+30+len+u16(off+28);
            total+=size;
            check(size<=65536 && total<=262144 && start+packed<=directory &&
                !(flags & ~2054) && flags===u16(off+6) && [0,8].includes(method) && method===u16(off+8) &&
                size===u32(off+22) && packed===u32(off+18) && u32(off+14)===u32(c+16),'不支持的 ZIP 或容量超限');
            ranges.push([off,start+packed]);
            let data=bytes.subarray(start,start+packed);
            if(method===8){
                const stream=new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                const reader=stream.getReader();
                data=new Uint8Array(size);
                let n=0;
                for(;;){
                    const {done,value}=await reader.read();
                    if(done)break;
                    if(n+value.length>size){await reader.cancel();throw Error('解压超限');}
                    data.set(value,n);
                    n+=value.length;
                }
                check(n===size,'ZIP 长度错误');
            }
            let crc=-1;
            for(const b of data){
                crc^=b;
                for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
            }
            check(data.length===size && (~crc>>>0)===u32(c+16),'ZIP 校验失败');
            files.set(name,decode(data));
            c=next;
        }
        ranges.sort((a,b)=>a[0]-b[0]);
        check(c===end && ranges.every(([start],i)=>start===(i?ranges[i-1][1]:0)) &&
            ranges[count-1][1]===directory && files.has('mod.json'),'ZIP 缺少 mod.json 或区间异常');
        const manifest=JSON.parse(files.get('mod.json')!);
        check(record(manifest),'清单须为对象');
        // Schema 1 reserves subdirectories for future formats. Only root JSON rule fragments are accepted.
        const combined=Object.create(null);
        for(const [name,text] of files){
            const fragment=name==='mod.json' ? (manifest['rules']===undefined ? {} : manifest['rules']) : JSON.parse(text);
            check(record(fragment),name+' 需要对象');
            for(const [key,value] of Object.entries(fragment)){
                check(!Object.hasOwn(combined,key),name+' 重复定义 '+key);
                combined[key]=value;
            }
        }
        return validate({...manifest,rules:combined});
    }
    // Only built-in wizard choices may be preset. Never write arbitrary paths.
    function plan(items:unknown){
        check(Array.isArray(items)&&items.length>0,'模组快照不能为空');
        return analyze(items,snapshot);
    }
    function settings(rules:ModRules){
        const custom:Record<string,{on:true;v:Record<string,number>}>={};
        for(const [name,value] of Object.entries(rules)){
            const spec=describe(name);
            if(spec?.type!=='number'||spec.scope!=='wizard')continue;
            check(spec.validate(value),'无效数值 '+name);
            const [q,k]=name.split('.');
            (custom[q]??={on:true,v:{}}).v[k]=Number(value);
        }
        return custom;
    }
    function presets(rules:ModRules, questions:{id:string;o:string[][]}[]) {
        const values:ModRules = {};
        for (const [k,v] of Object.entries(rules)) {
            if (describe(k)?.type !== 'choice') continue;
            const id = k.slice(7);
            const question = questions.find(q => q.id === id);
            check(question?.o.some(option => option[0] === v), '无效向导选项 '+id+' '+v);
            values[id] = v;
        }
        return values;
    }
    function restore(items:unknown) {
        check(Array.isArray(items) && items.length > 0, '模组快照不能为空');
        return compile(items, snapshot);
    }
    function equivalent(a:unknown,b:unknown) {
        const stable = (value:unknown) => JSON.stringify(value, (_,v) => record(v)
            ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
        return stable(a) === stable(b);
    }
    // Bounded postfix programs. No user-provided JS, object lookup, branching loops or callbacks.
    type Program = { mode?:'before'|'after'|'replace'; key:string; owner:string; code:(number|string)[] };
    const generators:Record<string,readonly string[]> = {
        'terrain.delta':['x','y','latitude','height','seed'],
        'magic.irrigation':['temp','rain','soil','biome'],
        'city.density':['population','year','latitude','capital','era'],
        'city.storeys':['population','year','latitude','capital','era'],
        'city.grid':['population','year','latitude','capital','era'],
        'city.coverage':['population','year','latitude','capital','era'],
        'city.blockLength':['population','year','latitude','capital','era'],
        'city.blockDepth':['population','year','latitude','capital','era'],
        'city.lotFront':['population','year','latitude','capital','era'],
        'geology.rotation':['index','count','activity'], 'water.riverThreshold':['landCells'],
        'roads.priority':['distance','demandA','demandB','year'], 'politics.empireThreshold':['scale'],
        'military.training':['stage','training','equipment'], 'military.equipment':['stage','training','equipment'],
        'works.start':['year','size','stage','scale'], 'wonders.start':['year','power','density'],
        'cell.habitat':['food','comfort','water','flood','temp','rain','biome'],
        'cell.food':['soil','temp','rain','biome','river','slope'],
        'cell.support':['food','temp','rain','biome','area','fit','coast'],
        'cell.town':['temp','rain','biome','food','support','coast'],
        'city.weight':['local','tier','capital','food','temp','rain'],
        'history.birth':['year'], 'history.assimilation':['year'], 'history.spread':['year'],
        'history.famineRisk':['year'], 'history.revoltRisk':['year'], 'history.unrestThreshold':['year']
    };
    const arity:Record<string,number>={add:2,sub:2,mul:2,div:2,min:2,max:2,lt:2,gt:2,eq:2,abs:1,sqrt:1,floor:1,select:3};
    const channelFields:Readonly<Record<string,string>>=Object.freeze(Object.fromEntries(
        Object.entries(SCHEMA).flatMap(([key,spec])=>spec.field?[[key,spec.field]]:[])
    ));
    function programInputs(key:string):readonly string[] {
        if(Object.hasOwn(generators,key))return ['base',...generators[key]];
        const spec=describe(key);
        check(spec?.scope==='simulation' && spec.type==='number','不支持的公式目标 '+key);
        return ['base','year','radius','day','tilt','land','seed'];
    }
    function programs(raw:unknown):Program[] {
        check(Array.isArray(raw)&&raw.length<=48,'公式列表无效或超过 48 项');
        const used=new Set<string>();
        return raw.map(row=>{
            check(record(row)&&Object.keys(row).every(k=>['key','owner','code','mode'].includes(k))&&typeof row['key']==='string'&&typeof row['owner']==='string'&&/^[a-z][a-z0-9.-]*@[0-9.]+#[a-z][a-z0-9.-]*$/.test(row['owner'])&&row['owner'].length<=192,'公式归属或目标无效');
            const {key,owner,code}=row, inputs=programInputs(key);
            const mode=row['mode'];
            check(mode===undefined||mode==='replace'||mode==='before'||mode==='after','未知挂钩阶段');
            if(!mode || mode==='replace'){
                check(!used.has(key),'同一计算点存在多个替换 '+key);
                used.add(key);
            }
            check(Array.isArray(code)&&code.length>0&&code.length<=48,'公式长度必须为 1–48');
            let depth=0;
            for(const token of code as unknown[]){
                if(typeof token==='number') check(Number.isFinite(token)&&Math.abs(token)<=1e12,'公式常量越界');
                else {
                    check(typeof token==='string','公式指令类型错误');
                    if(!inputs.includes(token)){
                        check(Object.hasOwn(arity,token)&&depth>=arity[token],'非法指令或缺少操作数 '+token);
                        depth-=arity[token];
                    }
                }
                check(++depth<=12,'公式栈超过 12 层');
            }
            check(depth===1,'公式必须产生单一结果');
            return {key,owner,code:code.slice(),...(mode?{mode}:{})};
        });
    }
    function compilePrograms(raw:unknown){
        const result:Record<string,(base:number,...args:number[])=>number>=Object.create(null);
        const stages={before:0,replace:1,after:2};
        const ordered=programs(raw).sort((a,b)=>stages[a.mode??'replace']-stages[b.mode??'replace']);
        for(const {key,code} of ordered){
            const inputs=programInputs(key), stack=new Float64Array(12);
            const ops=code.map(t=>typeof t==='string'&&inputs.includes(t)?{index:inputs.indexOf(t)}:t);
            const previous=result[key];
            result[key]=(...values:number[])=>{
                if(previous) values[0]=previous(values[0],...values.slice(1));
                let n=0;
                for(const op of ops){
                    if(typeof op==='number'){stack[n++]=op;continue;}
                    if(typeof op==='object'){stack[n++]=values[op.index];continue;}
                    const b=stack[--n];
                    if(op==='select'){const a=stack[--n];stack[n-1]=stack[n-1]!==0?a:b;continue;}
                    if(op==='abs'||op==='sqrt'||op==='floor'){
                        stack[n++]=op==='abs'?Math.abs(b):op==='sqrt'?Math.sqrt(Math.max(0,b)):Math.floor(b);
                        continue;
                    }
                    const a=stack[n-1];
                    stack[n-1]=op==='add'?a+b:op==='sub'?a-b:op==='mul'?a*b:op==='div'?(b===0?0:a/b):
                        op==='min'?Math.min(a,b):op==='max'?Math.max(a,b):op==='lt'?+(a<b):op==='gt'?+(a>b):+(a===b);
                    if(!Number.isFinite(stack[n-1]))return values[0];
                }
                return Number.isFinite(stack[0])?stack[0]:values[0];
            };
        }
        return result;
    }
    Object.assign(G, {ModManifest: Object.freeze({ channelFields, programs, programInputs, compilePrograms, programKeys:Object.freeze(Object.keys(generators)), SCHEMA, plan, settings, inputs, scopes, evaluate, capabilities, describe, pick, analyze, restore, equivalent, validate, parse, resolve, compile, unpack, presets })});
})(globalThis);
