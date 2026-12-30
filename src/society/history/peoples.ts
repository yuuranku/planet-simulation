/* 聚居区先于文明。每个文明有且只有一个所属种族，不同种族可以迁入同一区块。
 * 原始人口、改宗、移民和死者全部落在 HumanPopulation。法师只是居民中的一种职业。 */
(function(G: any) {
    'use strict';

    interface SettledLand {
        N: number; geoV?: number; popTotal: number;
        speciesLibraries: { id: string; mountainMobility: number; temperature: ArrayLike<number> }[];
        founders: ArrayLike<number>; weight: ArrayLike<number>; civSpecies: ArrayLike<number>; oceanCoast: ArrayLike<number>;
    }
    function origins(h: SettledLand, R: GeoRegions & { civ: ArrayLike<number>; weight: ArrayLike<number>; T: ArrayLike<number> }, geo?: GeoWorldData) {
        const species=h.speciesLibraries, n=R.nR+1;
        const habitat=species.map(s=>Float64Array.from({length:n},(_,r)=>r ? G.HumanAnchors.habitat(s,R,r) : 0));
        if ((h.geoV ?? 1) >= 2 && geo && geo.geoV >= 2 && geo.regionSummary) {
            const { regionSummary: summary } = geo;
            const marine = new Uint8Array(n);
            for (let i = 0; i < h.N; i++)
                if (h.oceanCoast[i] && !marine[R.regionOf[i]] && G.HumanAnchors.coastalHabitat(geo, i))
                    marine[R.regionOf[i]] = 1;
            for (let k = 0; k < species.length; k++) {
                const preference: ((rock: number, ore: number, reef: boolean) => number) | null = G.HumanAnchors.geoAffinity(species[k]);
                if (!preference) continue;
                for (let r = 1; r < n; r++) {
                    const p = summary.resPotential;
                    const ore = Math.min(1, (p.iron[r] + p.copper[r] + p.precious[r] + p.tin[r]) / 3);
                    const fit = (rock: number) => preference(rock, ore, !!marine[r]);
                    const affinity = Math.max(fit(summary.dominantRock[r]), .8 * fit(summary.secondaryRock[r]));
                    // 不让偏好使不耐寒的族群突破生存温度，也不抬高共有食物总量。
                    habitat[k][r] *= .82 + .18 * affinity;
                }
            }
        }
        const local=species.map(()=>new Float64Array(n)), founder=new Int16Array(n).fill(-1);
        const population=new Float64Array(n);
        for(let i=0;i<h.N;i++){
            const s=h.founders[i], r=R.regionOf[i];
            if(s>=0 && r>0) local[s][r]+=h.weight[i];
        }
        for(let r=1;r<n;r++){
            // 将本地文明的发源种族作为首批居民。生境不适时仍尊重实际适温。
            const native=h.civSpecies[R.civ[r]];
            if(native>=0 && habitat[native][r]>.02) founder[r]=native;
            else {
                let score=-1;
                for(let s=0;s<species.length;s++){
                    if(habitat[s][r]<=.02) continue;
                    const v=local[s][r]+habitat[s][r]*1e-12;
                    if(v>score){score=v; founder[r]=s;}
                }
            }
            if(founder[r]>=0) population[r]=Math.round(Math.max(0,R.weight[r])*h.popTotal*.03*.8);
        }
        if(!population.some(x=>x>0))throw Error('所选种族无法在当地温度及粮食条件下定居，请调整种族适温或世界气候。');
        return {habitat,founder,population};
    }

    // 魔法思潮的发源依赖真实人口、职业和灾情，不能和预先推演的时代门槛一起抽签。
    // 沿用原有按思潮、区块排列的到达年表。每个世界持有自己的定义，避免污染下一次推演。
    function arcaneIdeas(R: any,D: any,magic: any,human: any,stage: any,owner: any,closed: any,mages: any,council: any) {
        const n=R.nR+1, first=D.IDEAS.length, never=1e9;
        const entries: any=[
            {id:'windStudy',name:'风脉观测',s:3,desc:'以当地风脉编制法术历，法师培养名额增加一成。'},
            {id:'mageGuild',name:'法师公会',s:4,desc:'法师登记师承、协助公共事务。都城采纳后，治理能力提高。'},
            {id:'sharedStudy',name:'诸族共学',s:4,desc:'不同族群共同研习法术。都城开办共学后，排斥政策的压力下降。'},
            {id:'arcaneRelief',name:'魔灾互助',s:3,desc:'合办避难所与赈济仓，增加灾时收容能力，降低灾荒损失。'}
        ];
        D.IDEAS=D.IDEAS.concat(entries);
        const arrival=new Float64Array(D.IDEAS.length*n).fill(never), born=new Float64Array(D.IDEAS.length).fill(never);
        arrival.set(D.ideaA); born.set(D.ideaBorn);
        D.ideaA=arrival; D.ideaBorn=born;
        const frontier=entries.map(()=>new Set()), local=entries.map((e: any,i: any)=>{
            e.arcane=true; e.opt=true; e.via=new Int32Array(n); D.ideaOrigins.push([]);
            return arrival.subarray((first+i)*n,(first+i+1)*n);
        });
        const [study,,shared,relief]=local, exposed=new Map();
        function remember(tide: any) {
            if(tide?.percent<0)for(const r of tide.regions)exposed.set(r,tide);
        }
        function accept(i: any,r: any,y: any,via: any=0) {
            local[i][r]=y; entries[i].via[r]=via;
            frontier[i].delete(r);
            for(let k=R.off[r];k<R.off[r+1];k++){
                const b=R.nbr[k];
                if(R.weight[b] && local[i][b]===never)frontier[i].add(b);
            }
        }
        function ready(i: any,r: any,y: any) {
            if(closed[r] || human.total(r)<30 || stage[r]<entries[i].s-1)return false;
            if(i===1 || i===2)return study[r]<y && mages[r]>0;
            return i===3 || magic.wind(r,y)>4;
        }
        function origin(i: any,y: any) {
            let best=0, merit=-1, cause;
            // 首次接纳需要比学习邻近地区的成果更强的本地条件。
            for(let r=1;r<n;r++) {
                if(!ready(i,r,y))continue;
                const a=council[owner[r]], pop=human.total(r), wind=magic.wind(r,y);
                let score, why;
                if(i===0) {
                    if(wind<13 || pop<180)continue;
                    score=wind+2*Math.log1p(pop);
                    if(score>merit)why='当地测得「'+magic.schools[magic.school(r)].name+'」强度为 '+Math.round(wind)+'，居民开始记录风脉。';
                } else if(i===1) {
                    if(mages[r]<20 || wind<10 || !a)continue;
                    score=Math.log1p(mages[r])*18+wind+(a.mageState?22:0)+(a.active?.mage?10:0);
                    if(score>merit)why='风脉观测传入后，当地已有 '+mages[r]+' 名法师'+(a.mageState?'，所在国已成为法师强国':'')+'。';
                } else if(i===2) {
                    if(!a || a.level || mages[r]<5 || human.groupCount(r)<2)continue;
                    const groups=new Set();
                    for(const g of human.view(r))if(g.culture!==-1 && g.population>=20)groups.add(g.species+','+g.culture);
                    if(groups.size<2)continue;
                    score=groups.size*10+Math.log1p(mages[r])*7+a.mixed*15;
                    if(score>merit)why='当地奉行包容政策，'+groups.size+' 个族群共同生活，已有 '+mages[r]+' 名法师。';
                } else {
                    const t=exposed.get(r);
                    if(!t || y-t.year>150)continue;
                    const arrivals=t.evacuation?.paths.reduce((sum: any,p: any)=>sum+(p.to===r && p.from===t.r?p.population:0),0)||0;
                    score=Math.log1p(arrivals)*8+(t.r===r?18:0)+Math.log1p(pop);
                    if(score>merit)why='第 '+t.year+' 年魔潮使重灾区粮食产能上限下降 '+(-t.percent)+'%'+(arrivals?'，当地安置了 '+arrivals.toLocaleString('zh-CN')+' 名撤离者':'')+'。';
                }
                if(score>merit){best=r;merit=score;cause=why;}
            }
            if(!best)return;
            entries[i].cause=cause; born[first+i]=y;
            D.ideaOrigins[first+i].push(best);
            accept(i,best,y);
        }
        function advance(y: any) {
            for(let i=0;i<entries.length;i++) {
                if(born[first+i]===never){origin(i,y);continue;}
                const A=local[i];
                for(const r of frontier[i]) {
                    if(!ready(i,r,y))continue;
                    const a=council[owner[r]], rank=a?.level||0;
                    const fit=i===3 ? (exposed.has(r)?1.8:1) :
                        (.55+magic.wind(r,y)/85+Math.min(.35,mages[r]/900))*(i===2?1/(1+rank):1);
                    for(let k=R.off[r];k<R.off[r+1];k++) {
                        const b=R.nbr[k], at=A[b];
                        if(at>=y || closed[b] || !human.total(b))continue;
                        const e=R.edges[R.eid[k]];
                        if(e.sea && (R.newW[r]>.5)!==(R.newW[b]>.5) && (D.NAV<0 || arrival[D.NAV*n+b]>y))continue;
                        const domestic=owner[b]>=0 && owner[b]===owner[r];
                        const delay=(35+e.km*.12+(e.sea?65:0))*(domestic ? .68 : 1)/fit;
                        if(y-at>=delay){accept(i,r,y,b);break;}
                    }
                }
            }
        }
        return {study,shared,relief,remember,advance};
    }

    function reignSpan(life: PlanetSpecies['life'], age: number, rate: number, mage: boolean, draw: () => number){
        const safeRate = Number.isFinite(rate) && rate > 1e-4 ? rate : 1;
        const safeAge = Number.isFinite(age) ? age : 0;
        const risk = (k: number, u: number) => k <= 0 ? Infinity : -Math.log1p(-Math.min(0.999999, Math.max(0, u))) / k;
        const health = Math.min(life.maximum-safeAge, life.oldAge-safeAge+risk(life.oldAgeMortality,draw()), risk(life.adultMortality,draw()));
        const span = Math.floor(Math.min(life.maximum-safeAge,health*(mage ? .73+.27*draw() : .20+.78*draw()))/safeRate);
        return Number.isFinite(span) ? Math.max(1, span) : 1;
    }

    function create({h,R,D,P,owner,human,species,origin,stage,magic,carryOf,effectiveCulture,regionEffects,
                     unrest,famine,sync,onDeath,onMove,cultureNames,cfg,speciesOf}: any) {
        const n=R.nR+1, rng=G.Noise.mulberry32((h.seed|0)^0x5c3253);
        const plural=species.length>1 || !!magic;
        const withLives=plural || !!cfg.speciesLibraries?.length;
        const biologicalYear=cfg.yearDays*cfg.day/(365.25*24);
        const clamp=(x: number,min=0,max=1)=>Math.min(max,Math.max(min,x));
        const policies=['包容','排斥','迫害','种族灭绝'];
        const closed=new Uint8Array(n), disasters: any=[], records: any=[];
        const council: any=[], byRegion=new Float64Array(n), winds=new Float32Array(n);
        const firstSpecies=Int16Array.from(origin.founder), firstPeople=Float64Array.from(origin.population);
        const schools=magic?.schools, density=magic?.mageDensity || 0;
        // 按当地实际居民计算学徒来源。魔法关闭或全员普通天赋时，直接沿用总人口。
        const usual: number=G.HumanRules.DEFAULT_MAGIC_AFFINITY;
        const residents: Pick<PlanetSpecies,'magicAffinity'>[]=species;
        const talent=density && residents.some(s=>s.magicAffinity!==undefined && s.magicAffinity!==usual)
            ? residents.map(s=>(s.magicAffinity ?? usual)/usual) : null;
        const ideas=magic && arcaneIdeas(R,D,magic,human,stage,owner,closed,byRegion,council);
        const shelterLimit=(r: any,emergency: any)=>emergency ? (ideas.relief[r]<1e9 ? 1.32 : 1.24) : 1;
        const groupName=(s: any,c: any)=>species[s].label+'·'+(c>=0 ? cultureNames[c] : c<=-2 ? D.ancient[-2-c].name : '未分化部族');
        const country=(r: any)=>P[owner[r]]?.rebel ? P[owner[r]].target : owner[r];
        function register(q: any) {
            if(council[q.id])return council[q.id];
            const s=q.civ===-1 ? human.dominant(q.cap,'species') : speciesOf(q.civ);
            const a={home:s>=0?s:firstSpecies[q.cap],charter:rng(),level:0,last:-1e9,term:0,
                victims:0,refugees:0,asylum:0,mages:0,mageState:false,immigrantMages:0,history:[],
                pressure:0,reason:'沿袭开国制度',war:0,mixed:0,lastAsylum:0,pop:0,saved:0,
                terms:new Map(),mageReigns:[],draw:G.Noise.mulberry32((h.seed|0)^Math.imul(q.id+1,0x65ee37))};
            council[q.id]=a;
            return a;
        }
        const allows=(r: any,s: any,c: any)=>{
            const a=council[country(r)];
            return !closed[r] && (!a || !a.level || a.home===s && (c===-1 || c===P[country(r)].civ));
        };
        function report(y: any,r: any,kind: any,data: any) {
            const p=country(r);
            records.push({year:y,r,p:p>=0?p:undefined,kind,...data});
        }
        // 以可达的邻区安置移民。先核实气候、边界、路线与剩余承载，再逐笔过账。
        function destinations(r: any,g: any,refuge: any,emergency: any=false) {
            const out=[], from=country(r);
            for(let k=R.off[r]; k<R.off[r+1]; k++){
                const b=R.nbr[k], edge=R.edges[R.eid[k]], target=country(b);
                if(edge.sea || !R.weight[b] || closed[b] || !(emergency && from===target) && !allows(b,g.species,g.culture) ||
                    (refuge && from===target) || human.total(b)>=carryOf(b)*shelterLimit(b,emergency))continue;
                const route=G.HumanAnchors.migration(species[g.species],R,r,b,edge,effectiveCulture(r,g.culture),
                    target>=0 && target!==from ? {risk:.03,tollDays:1} : null);
                if(route.viable)out.push({b,cost:route.cost});
            }
            return out.sort((a: any,b: any)=>a.cost-b.cost);
        }
        let tide: any;
        function transfer(y: any,r: any,b: any,g: any,request: any,emergency: any=false) {
            // 灾时容许短期合住，超载者照常计入当地口粮和下一轮生存压力。
            const room=Math.floor(carryOf(b)*shelterLimit(b,emergency)-human.total(b));
            if(room<=0 || request<=0 || closed[b])return 0;
            const m=human.move(r,b,g.species,g.culture,g.religion,Math.min(room,request));
            if(m) {
                sync(r,y); sync(b,y); onMove(m);
                if(tide?.r===r)tide.left+=m;
                if(tide?.r===b)tide.arrived+=m;
            }
            return m;
        }
        function casualty(y: any,r: any,g: any,request: any,cause: any) {
            const dead=-human.adjust(r,g.species,g.culture,g.religion,-request);
            if(dead){sync(r,y); onDeath(r,dead,cause);}
            return dead;
        }
        function evacuate(y: any,t: any) {
            const r=t.r, until=y+Math.min(90,30+10*Math.floor((-t.percent-40)/10));
            const zone: any={r,year:y,until,before:human.total(r),moved:0,dead:0,paths:[],resettled:0};
            disasters.push(zone);
            closed[r]=1;
            byRegion[r]=0;
            // 一部分人在地貌破坏中失去生命。幸存者挤满可达的邻区，余者单列为受困死者。
            for(const g of human.groups(r)){
                let left=g.population;
                const direct=casualty(y,r,g,Math.floor(left*(-t.percent-30)/250),'magic');
                left-=direct;
                for(const {b} of destinations(r,g,false,true)){
                    const m=transfer(y,r,b,g,left,true);
                    if(m) zone.paths.push({from:r,to:b,species:g.species,culture:g.culture,population:m});
                    zone.moved+=m; left-=m;
                    if(!left)break;
                }
                zone.dead+=direct+casualty(y,r,g,left,'magic');
            }
            if(human.total(r) || zone.dead+zone.moved!==zone.before)throw Error('魔灾撤离人口不守恒');
            t.evacuation=zone;
        }
        function restore(y: any) {
            for(const z of disasters) {
                if(y<z.until || z.reopened)continue;
                const r=z.r;
                z.reopened=y; closed[r]=0;
                for(let k=R.off[r]; k<R.off[r+1]; k++){
                    const b=R.nbr[k], edge=R.edges[R.eid[k]];
                    if(edge.sea || closed[b])continue;
                    for(const g of human.groups(b)){
                        // 在当地仍可追溯到撤离户的同族同文化群体优先获得返乡资格。
                        const displaced=z.paths.some((p: any)=>p.from===r && p.to===b && p.species===g.species && p.culture===g.culture);
                        if(!displaced && !allows(r,g.species,g.culture))continue;
                        const route=G.HumanAnchors.migration(species[g.species],R,b,r,edge,effectiveCulture(b,g.culture));
                        if(!route.viable)continue;
                        const m=transfer(y,b,r,g,Math.min(Math.floor(g.population*.025),Math.floor(carryOf(r)*.12)-z.resettled));
                        if(m)z.paths.push({from:b,to:r,species:g.species,culture:g.culture,population:m});
                        z.resettled+=m;
                    }
                }
                report(y,r,'resettle',{arcane:'recovery',major:true,settled:z.resettled,since:z.year});
            }
        }

        // 每一任的成年年龄、寿命上限和衰老风险取自登基时都城居民。术法只延缓衰老。
        // 在战事与王朝衰败结算前抽取任期，编写世系时沿用同一批任期，不另抽一遍。
        function succession(q: any,y: any) {
            if(!withLives || q.rebel || q.republic || q.died!==null || !q.n)return;
            const a=council[q.id], draw=a.draw;
            if(a.house!==q.dynStart) {
                a.house=q.dynStart; a.active=null; a.saved=0; a.ward=0;
            }
            let from=a.active?.until ?? a.house;
            while(from<=y) {
                const s=q.civ===-1 ? human.dominant(q.cap,'species') : speciesOf(q.civ), ancestry=s>=0?s:a.home;
                if(ancestry<0)return;
                const life=species[ancestry].life;
                const age=life.maturity+Math.floor((life.oldAge-life.maturity)*(.08+.5*draw()));
                const local=density && s>=0 && talent?.[ancestry]!==0 && stage[q.cap]>=2 && !closed[q.cap] ?
                    Math.min(human.total(q.cap),byRegion[q.cap]) : 0;
                const wind=local>=8 ? magic.wind(q.cap,from) : 0;
                const power=wind ? Math.round(clamp((wind-10)/85)*100*Math.min(1,.32+magic.intensity*.30)) : 0;
                const access=(a.mageState ? .92 : .54)*Math.min(1,density/.018)*Math.min(1,local/80);
                const mage=power>=10 && draw()<access*(power/100)**.86;
                const rate=biologicalYear/(mage?1+power*.032:1);
                // 日历年与生理年分开。成年和高龄风险决定任期长度，政变、改朝、亡国可提前截断。
                const span=reignSpan(life,age,rate,mage,draw);
                const term={from,until:from+span,r:q.cap,species:ancestry,age,rate,maximum:life.maximum,
                    mage,wind:mage?magic.school(q.cap):null,power:mage?power:0,wardYears:0,lean:(draw()-.5)*.48};
                a.terms.set(from,term);
                if(a.active?.mage && !mage) {
                    // 长期倚赖法术的朝廷，失去施术者后会面临更急迫的继承危机。
                    const loss=Math.min(.16,a.saved*.0015);
                    q.coh=Math.max(0,q.coh-loss);
                    a.active.shock=loss;
                    a.saved*=.5;
                }
                a.renewed||=!!a.active || a.house>q.born;
                a.ward=0;
                a.active=term; from=term.until;
            }
        }
        function govern(q: any,y: any,lost: any) {
            if(!withLives)return 0;
            succession(q,y);
            const a=council[q.id], term=a.active;
            a.war+=lost||0;
            if(!term?.mage || q.republic)return a.saved;
            const wind=closed[q.cap] ? 0 : magic.wind(q.cap,y);
            const force=term.power*.01*clamp(wind/58);
            const elapsed=Math.min(10,y-term.from);
            const shield=elapsed*.83*force;
            term.wardYears+=shield; a.saved+=shield;
            q.coh+=.014*force;
            if(a.ward>.2 && force<a.ward*.48) {
                const shock=.18*(a.ward-force);
                q.coh=Math.max(0,q.coh-shock);
                a.saved*=.75;
                term.fracture={year:y,loss:shock};
            }
            a.ward=force;
            return a.saved;
        }

        // 五十年复议一次。压力有记忆，施政每次最多改变一级，缓和与收紧使用不同门槛。
        function policy(y: any,q: any,a: any) {
            const tolerance=regionEffects(q.cap).tolerance;
            const hunger=clamp(famine[q.cap]), dissent=clamp(unrest[q.cap]);
            const crisis=clamp(Math.max(0,.70-q.coh)+.45*dissent+.28*hunger+.18*Math.min(a.war,2));
            const arrivals=a.asylum-a.lastAsylum, strain=clamp(12*arrivals/Math.max(1,a.pop));
            const court=a.active?.lean || 0;
            const common=ideas && ideas.shared[q.cap]<y;
            const target=a.charter-.95*tolerance+.44*crisis+court-(common ? .16 : 0)+
                .13*Math.min(a.war,2)+strain*(crisis>.25 ? .22 : -.11)-a.mixed*(.25-.30*crisis);
            const prior=a.level, first=!a.term;
            a.pressure=first ? target : .50*a.pressure+.50*target;
            const stress=a.pressure;
            let next=prior;
            if(prior===3 && (crisis<.32 || stress<1.03))next=2;
            else if(prior===2 && stress>1.12 && crisis>.35 && a.term>=2)next=3;
            else if(prior<2 && stress>[.60,.90][prior] && (prior===0 || y-q.born>=40))next++;
            else if(prior>0 && stress<[0,.51,.79,.98][prior])next--;
            if(!first && next!==prior) {
                const causes=[];
                if(a.war)causes.push('近五十年失地 '+a.war+' 区');
                if(hunger>.1)causes.push('都城饥荒');
                if(dissent>.18)causes.push('都城民怨较重');
                if(q.coh<.55)causes.push('政局动荡');
                if(arrivals)causes.push('接纳 '+arrivals.toLocaleString('zh-CN')+' 名难民');
                if(a.mixed>.08)causes.push('多族长期共同生活');
                if(a.renewed)causes.push('君主更替');
                if(common)causes.push('都城推行诸族共学');
                if(!causes.length)causes.push(next<prior?'社会压力回落':'排斥倾向积累');
                a.reason=causes.join('、');
                records.push({year:y,r:q.cap,p:q.id,kind:'policyChange',fromPolicy:policies[prior],policy:policies[next],
                    pressure:Math.round(clamp(stress/1.25)*100),reason:a.reason,major:next>=2||prior>=2});
            }
            a.term=next===prior ? a.term+1 : 1;
            a.level=next; a.renewed=false; a.war=0; a.lastAsylum=a.asylum;
        }
        function persecution(y: any,q: any,a: any,caseOf: any) {
            const {r,g}=caseOf, sc=policies[a.level], before=g.population;
            const forced=a.level===3 ? Math.floor(before*.55) : Math.floor(before*(a.level===2 ? .18 : .045));
            let left=forced, moved=0, paths=[];
            for(const {b} of destinations(r,g,true)) {
                const count=transfer(y,r,b,g,left);
                if(!count)continue;
                const to=country(b);
                if(to>=0)register(P[to]).asylum+=count;
                paths.push({to:b,country:to,population:count});
                moved+=count; left-=count;
                if(!left)break;
            }
            const loss=a.level===3 ? before-moved : a.level===2 ? Math.floor(before*.06+left*.10) : 0;
            const dead=casualty(y,r,g,loss,a.level===3?'genocide':'persecution');
            if(!moved && !dead)return;
            a.last=y; a.victims+=dead; a.refugees+=moved;
            unrest[r]=Math.min(1.2,unrest[r]+(a.level===3 ? .4 : a.level===2 ? .17 : .045));
            q.coh=Math.max(0,q.coh-(a.level===3 ? .09 : .02));
            report(y,r,'displacement',{policy:sc,before,moved,dead,paths,remaining:before-moved-dead,
                q:paths.find((b: any)=>b.country>=0)?.country,species:g.species,culture:g.culture,religion:g.religion,
                regions:[r,...paths.map((x: any)=>x.to)],major:a.level>=2 || moved>=300});
        }

        // 法师离乡时仍是本地人口中的一员。每半世纪只沿可达陆路向更强风区迁一次。
        function follow(y: number) {
            if(!density)return;
            const plans=[];
            for(let r=1;r<n;r++){
                const pop=human.total(r);
                winds[r]=closed[r]?0:magic.wind(r,y);
                let eligible=pop, weighted=pop;
                if(talent && pop) {
                    eligible=weighted=0;
                    for(const g of human.view(r)) {
                        const factor=talent[g.species];
                        if(!factor)continue;
                        eligible+=g.population;
                        weighted+=g.population*factor;
                    }
                }
                const seats=stage[r]<2 || winds[r]<10 ? 0 : Math.floor(weighted*density*(winds[r]/75)**1.6*(ideas.study[r]<y?1.1:1));
                byRegion[r]=Math.min(eligible,Math.floor(.38*byRegion[r]+.62*seats));
            }
            for(let r=1;r<n;r++){
                if(byRegion[r]<10)continue;
                // 只选择最可能拥有法师的居民群体，已经培养的法师人数不再乘天赋倍率。
                let g, bestPool=0;
                for(const f of human.view(r)){
                    const pool=f.population*(talent?.[f.species] ?? 1);
                    if(pool>bestPool){g=f;bestPool=pool;}
                }
                if(!g)continue;
                let best=0, score=0;
                for(const {b,cost} of destinations(r,g,false)){
                    const gain=(winds[b]-winds[r]-7)/(1+cost/50);
                    if(gain>score && winds[b]>=35){score=gain; best=b;}
                }
                if(best)plans.push({r,b:best,g,count:Math.floor(byRegion[r]*Math.min(.35,.08+score/190))});
            }
            let top=null;
            for(const {r,b,g,count} of plans){
                const moved=transfer(y,r,b,g,count);
                if(!moved)continue;
                byRegion[r]-=moved; byRegion[b]+=moved;
                const from=country(r), to=country(b);
                if(to>=0 && from!==to)register(P[to]).immigrantMages+=moved;
                const route={year:y,from:r,to:b,species:g.species,culture:g.culture,religion:g.religion,
                    source:from,target:to,population:moved,fromWind:Math.round(winds[r]),toWind:Math.round(winds[b]),wind:magic.school(b)};
                if(!top || top.population<moved)top=route;
            }
            if(top)report(y,top.to,'mageMigration',{arcane:'wind',major:top.population>=10,
                q:top.source>=0?top.source:undefined,regions:[top.from,top.to],route:top});
        }
        function advance(y: any,sample: any) {
            tide=sample;
            if(magic){
                restore(y);
                if(tide?.percent<=-40)evacuate(y,tide);
                ideas.remember(tide);
            }
            if(withLives)for(const q of P)if(q.died===null)succession(q,y);
            if(!plural || y%50!==0)return;
            const cases=new Map(), live=new Set();
            for(let r=1;r<n;r++){
                const p=country(r);
                if(p<0 || closed[r] || !human.total(r))continue;
                const q=P[p], a=register(q);
                if(!live.has(p)){live.add(p); policy(y,q,a);}
                if(!a.level || y-a.last<100 || q.rebel || y-q.born<30)continue;
                for(const g of human.view(r)){
                    if(g.population<40 || g.culture===-1 || g.species===a.home && g.culture===q.civ)continue;
                    // 在已有的混居区产生冲突，不从空白区杜撰受害者。
                    if(g.population>human.total(r)*.48)continue;
                    if(!cases.has(p) || g.population>cases.get(p).g.population)cases.set(p,{r,g:{...g}});
                }
            }
            for(const [p,item] of cases)persecution(y,P[p],council[p],item);
            follow(y);
        }
        function census(y: any,terminal: any=false) {
            if(!terminal && y%50!==0)return;
            const totals=new Map();
            for(let r=1;r<n;r++){
                const p=country(r);
                if(p<0 || !human.total(r))continue;
                if(!totals.has(p))totals.set(p,{pop:0,mages:0,ancestry:new Set(),ethnic:new Set(),heart:r,mixed:0});
                const row=totals.get(p);
                const groups=new Map();
                let largest=0, eligible=0;
                for(const g of human.view(r)){
                    if(talent?.[g.species]!==0)eligible+=g.population;
                    const key=g.species+','+g.culture;
                    row.ancestry.add(g.species);
                    if(g.culture!==-1)row.ethnic.add(key);
                    const total=(groups.get(key)||0)+g.population;
                    groups.set(key,total); largest=Math.max(largest,total);
                }
                byRegion[r]=Math.min(byRegion[r],eligible);
                row.pop+=human.total(r); row.mages+=byRegion[r];
                if(byRegion[r]>byRegion[row.heart])row.heart=r;
                row.mixed+=human.total(r)-largest;
            }
            for(const [p,row] of totals){
                const q=P[p], a=register(q);
                succession(q,y);
                a.mixed=clamp(5*row.mixed/row.pop); a.pop=row.pop;
                if(plural && !a.history.length && !a.term)policy(y,q,a);
                const strong=row.mages>=300 && row.mages/row.pop>=(a.mageState ? .010 : .012);
                const was=a.mageState;
                a.mages=row.mages; a.mageState=strong;
                const status={year:y,policy:policies[a.level],speciesCount:row.ancestry.size,ethnicCount:row.ethnic.size,
                    population:row.pop,mages:a.mages,mageState:strong,victims:a.victims,refugees:a.refugees,
                    asylum:a.asylum,immigrantMages:a.immigrantMages};
                if(plural)Object.assign(status,{pressure:Math.round(clamp(a.pressure/1.25)*100),policyReason:a.reason});
                if(strong!==was && !terminal)
                    report(y,row.heart,'mageState',{arcane:'college',mages:a.mages,population:row.pop,rise:strong,
                        wind:magic.school(row.heart),major:strong && row.mages>=900});
                const prev=a.history.at(-1);
                if(prev?.year===y)a.history.pop();
                else if(prev && !terminal && prev.policy===status.policy && prev.mageState===strong &&
                    prev.victims===a.victims && prev.refugees===a.refugees && prev.asylum===a.asylum &&
                    (!density || y%100!==0))continue;
                a.history.push(status);
            }
            if(ideas && y%50===0)ideas.advance(y);
        }
        // 世系完成命名与月度细化后，沿用君主索引回填事件和当年在位者，改朝或灭国截断任期。
        function chronicles(nameAt: any,end: any) {
            if(!withLives)return [];
            const out: any=[];
            for(const q of P) {
                const p=q.id, a=council[p];
                if(!a || !q.rulers?.length)continue;
                let runStart,previous;
                for(const term of a.terms.values()) {
                    const {i,species:s,age,maximum}=term;
                    if(i===undefined)continue;
                    const ruler=q.rulers[i], next=q.rulers[i+1];
                    const from=ruler[0], to=next?.[0] ?? q.died, years=(to??end)-from;
                    if(years<=0 && to!==null)continue;
                    // 月度细化可能把开国月份挪早。在生理上限内调整登基年龄，法术只改变衰老速率。
                    const life=species[s].life;
                    if(age+years*term.rate>maximum) {
                        ruler[7]=Math.max(life.maturity,Math.floor(maximum-years*term.rate));
                        if(years>0)ruler[11]=Math.max(1e-4,Math.min(term.rate,(maximum-ruler[7])/years));
                    }
                    const rate=Math.max(1e-4,Number.isFinite(ruler[11])?ruler[11]:term.rate), ageEnd=ruler[7]+years*rate;
                    const remYears=Math.max(0,Math.floor((maximum-ageEnd)/rate));
                    ruler[9]=Number.isFinite(ruler[9])?Math.min(ruler[9],remYears):remYears;
                    if(ruler[8]==='old' && ageEnd<life.oldAge)ruler[8]='ill';
                    if(ruler[8]==='ill' && ageEnd>=life.oldAge)ruler[8]='old';
                    // 王朝的统治文明可能改变，不将不同种族君主自动写成父子或兄弟。
                    const prev=q.rulers[i-1];
                    if(prev && prev[10]!==undefined && ['son','son2','grandson','brother','nephew','cousin','regency','inherit'].includes(ruler[6])) {
                        const gap=prev[7]+(from-prev[0])*prev[11]-ruler[7];
                        if(prev[10]!==s)ruler[6]='adopt';
                        else if(ruler[6]==='regency' || (['son','son2','grandson'].includes(ruler[6]) &&
                            gap<life.maturity*(ruler[6]==='grandson'?2:1)))ruler[6]='cousin';
                    }
                    if(!term.mage)continue;
                    const {wind,power,r}=term, name=ruler[1];
                    const reign={i,from,to,name,species:s,wind,power,age:ruler[7],rate,maximum,
                        wardYears:Math.round(Math.min(years,term.wardYears)*10)/10};
                    a.mageReigns.push(reign);
                    const emit=(year: any,kind: any,text: any,major: any=true)=>out.push({year,kind,text,major,p,r,arcane:'crown',i,wind,power});
                    emit(from,'mageRuler',nameAt(p,from)+'的'+species[s].label+'法师'+name+'即位，借'+schools[wind].name+
                        '延缓衰老。当地术力 '+power+'，每十年约衰老 '+(rate*10).toFixed(1)+' 个生理年。',power>=65);
                    if(!previous || previous.i+1!==i || q.rulers[previous.i][3]!==ruler[3])runStart=from;
                    if(from<runStart+100 && (to===null ? end>=runStart+100 : to>=runStart+100)) {
                        const year=G.HistoryDate.ceil(runStart+100),house=q.houses?.[ruler[3]]?.[2] || '';
                        const lineageText = house ? '的' + house : '的执政集团';
                        emit(year,'mageDynasty',nameAt(p,year)+lineageText+'由法师连续执政满百年，现由'+name+'主持护国法术。');
                    }
                    if(to!==null) {
                        const fallen=to===q.died, replaced=next && next[3]!==ruler[3];
                        if(fallen || replaced || term.shock>.025) {
                            const effect=fallen?'政权终结':replaced?'王朝更替':'继任者未能续持法术，朝廷凝聚力下降 '+(term.shock*100).toFixed(1)+' 个百分点';
                            const loss=term.fracture && term.fracture.year<=to?'此前魔法之风衰减，护国法术曾经失稳。':'';
                            const shield=reign.wardYears?'此前护国法术累计抵消了 '+reign.wardYears+' 年王朝衰老。':'';
                            emit(to,'mageFall',nameAt(p,to)+'法师君主'+name+'的统治结束，'+effect+'。'+shield+loss,fallen||!!replaced);
                        }
                    }
                    previous=reign;
                }
                if(magic)for(const snap of a.history)
                    snap.mageRuler=a.mageReigns.find((t: any)=>t.from<=snap.year && (t.to===null||t.to>snap.year)) || null;
            }
            return out;
        }
        function written(nameAt: any) {
            return records.map((e: any)=>{
                // 复议发生在本轮战争前。若该政权随即覆灭，政策记录必须早于细化后的亡国年月。
                if(e.kind==='policyChange') {
                    const q=P[e.p];
                    if(q.died!==null && e.year>=q.died)
                        e.year=Math.max(q.born,G.HistoryDate.time(q.died-1/12));
                }
                const {year,p,kind}=e, state=p===undefined?'当地':nameAt(p,year), number=(n: any)=>n.toLocaleString('zh-CN');
                let text;
                if(kind==='policyChange') {
                    text=state+'因'+e.reason+'调整族群政策，由「'+e.fromPolicy+'」转为「'+e.policy+'」。';
                } else if(kind==='displacement') {
                    const destinations=e.paths.map((x: any)=>number(x.population)+' 人迁往'+(x.country>=0?nameAt(x.country,year):'境外无主地')).join('，');
                    text=state+'推行'+e.policy+'政策。'+groupName(e.species,e.culture)+'居民中，'+
                        [e.dead?number(e.dead)+' 人遇害':'',destinations].filter(Boolean).join('，')+'。';
                } else if(kind==='mageMigration') {
                    const t=e.route;
                    text=number(t.population)+' 名法师逐'+schools[t.wind].name+'迁入'+state+'，沿途风力由 '+t.fromWind+' 升至 '+t.toWind+'。';
                } else if(kind==='mageState') {
                    text=state+(e.rise?'成为法师强国，主要依托'+schools[e.wind].name:'失去法师强国地位')+'。全境 '+number(e.population)+' 人中有 '+number(e.mages)+' 名法师。';
                } else if(kind==='resettle'){
                    text=state+'第 '+e.since+' 年魔灾区恢复宜居。'+(e.settled?number(e.settled)+' 人从邻区迁入。':'尚无居民迁入。');
                }
                return {...e,text};
            });
        }
        return {advance,census,written,closed,register,allows,plural,govern,
            terms:(p: any)=>council[p]?.terms,
            saved:(q: any)=>council[q.id]?.house===q.dynStart ? council[q.id].saved : 0,
            chronicles,mageReigns:(p: any)=>council[p]?.mageReigns || [],
            changed:(y: any)=>disasters.some((z: any)=>z.year===y || z.reopened===y),
            history:(p: any)=>council[p]?.history || [],
            strength:(p: any)=>council[p]?.mageState ? .08 : 0,
            archive:{founder:firstSpecies,initial:firstPeople,disasters}};
    }
    G.HistoryPeoples={origins,create,reignSpan};
})(typeof self!=='undefined'?self:globalThis);
