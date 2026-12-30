// 地脉改变聚落选址，城镇和奇观随后共用同一套地域判断。
(function (G: any) {
    'use strict';
    const wrap = (x: number, w: number) => (x % w + w) % w;
    const winds = ['fire','tide','sky','rock','green','frost','light','shadow'];

    // 在城址格上栅格化，重叠取最大影响，避免密集灵脉压过水源和地势。
    function attract(M: any, W: number, H: number, score: any) {
        const proximity = new Float32Array(W*H);
        function mark(x: number, y: number, r: number, strength: number) {
            x /= 2; y /= 2;
            for(let j=Math.max(0,Math.floor(y-r)); j<Math.min(H,y+r); j++)
                for(let i=Math.floor(x-r); i<x+r; i++) {
                    const k=j*W+wrap(i,W);
                    const s=strength*(1-Math.hypot(i+.5-x,j+.5-y)/r);
                    if(s>proximity[k]) proximity[k]=s;
                }
        }
        const spread = W / M.cW;
        for (const line of M.ley) for (const [x,y] of line.pts)
            mark(x,y,Math.max(1.7,spread*1.75),.055);
        for (const n of M.nodes) mark(n.x,n.y,Math.max(3,spread*5),.06+.13*n.power/100);
        const influence=[.23,.72,1,1.15][M.settings.society];
        for(let i=0;i<score.length;i++) if(proximity[i]) score[i]+=influence*proximity[i];
    }

    function region(world: any) {
        const {M,P}=world;
        const lines=new Set();
        for(const line of M.ley) for(const [x,y] of line.pts)
            lines.add(G.MagicField.cell(M,x,y));
        const features=[...M.nodes, ...M.sites];
        return (x: number, y: number, tags: any) => {
            const i=G.MagicField.cell(M,x,y), mana=M.mana[i], lat=Math.PI*(y/P.H-.5);
            const cos=Math.max(.18,Math.cos(lat));
            if (M.regions[i]===8) tags.add('magic-null');
            tags.add('wind:'+winds[M.wind8[i]]);
            if (mana>=45) tags.add('manaHigh');
            if (mana>=68) tags.add('manaSurge');
            if (M.source==='sky') tags.add('celestial');
            if (M.settings.danger>=2) tags.add('wildMagic');
            const col=i%M.cW, row=Math.floor(i/M.cW);
            for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++)
                if(lines.has((row+dy)*M.cW+wrap(col+dx,M.cW))) tags.add('leyLine');

            let nearest: any = null, range = Infinity;
            for (const f of features) {
                const dy=Math.abs(y-f.y);
                if(dy>P.W*.014) continue;
                const dx=Math.abs(x-f.x), distance=Math.hypot(cos*Math.min(dx,P.W-dx),dy)/P.W;
                if(f.proto) {
                    if(distance<(f.proto==='magic-storm' ? .014 : .008)) tags.add(f.proto);
                } else if(distance<.012) {
                    if(distance<range) {nearest=f;range=distance;}
                    tags.add('leyNode');
                    if(f.power>=70) tags.add('strongNode');
                    if(f.degree>=3) tags.add('leyHub');
                }
            }
            return {mana, node:nearest, school:M.schools[M.dom[i]]};
        };
    }

    type MagicCityKind = 'tower' | 'college' | 'cloud' | 'shrine' | 'ward' | 'mine' | 'port' | 'veil';
    type MagicWorkEffect = 'canal' | 'weather' | 'gate' | 'seal';
    interface MagicCityRecord {
        pop: number;
        tier?: string;
        capital?: unknown;
        seat?: unknown;
        type?: string;
        x: number;
        y: number;
        magicCity?: unknown;
    }
    interface MagicWonderSite {
        city: number;
        proto: string;
        now: string;
        base?: string;
    }
    interface MagicNodeRef {
        name?: string;
    }
    interface MagicSchoolRef {
        name: string;
        color: string;
    }
    interface MagicLocateResult {
        mana: number;
        node: MagicNodeRef | null;
        school: MagicSchoolRef;
    }
    interface MagicCivilWorld {
        M: { settings: { intensity: number; seed: number; society: number } };
        Cv: { cities: MagicCityRecord[] };
        cfg: { seed: number };
    }

    const types: Record<MagicCityKind, [string, string, string]> = {
        tower:   ['法师塔城','法师塔','法师轮班守望塔顶的风标。标影越过铜环，街市便要停用法器，给灵脉留出回流的时间。'],
        college: ['学院城','魔法学院','学徒以绘制风图结业。每年有一半课时用来丈量井水和田亩，校正下一季的施法限额。'],
        cloud:   ['浮空城','传送阵','城内把每座宅院的承重刻在门楣上。传送阵收下多少货物，就要送走等重的石料。'],
        shrine:  ['灵脉圣城','元素神殿','香客在地脉交汇处交还用尽的晶石。神殿按月清点，再向各坊分配蓄满的晶石。'],
        ward:    ['结界城','结界塔','城外的草木能比人更早察觉魔瘴。守塔人每天沿着城根巡查，叶尖变色就封闭最近的城门。'],
        mine:    ['魔晶矿城','魔晶交易所','矿工把尚有余温的魔晶交给验晶师。要在铜盘上放满一夜，市集才肯按退火后的重量计价。'],
        port:    ['风暴港','避风结界塔','港口靠塔铃传递风讯。远船循铃声进港，逆风时须等上一艘船归还借走的那一阵顺风。'],
        veil:    ['幻影城','镜影工坊','城中有两套街名。雾起时门牌上只留下倒影，邮差随身带着小镜子辨认去路。']
    };

    function chooseCity(c: MagicCityRecord, tags: Set<string>, mana: number, society: number, draw: number): MagicCityKind | undefined {
        const has = (t: string) =>tags.has(t);
        if (mana<12) return undefined;
        const major=c.tier==='metropolis'||c.tier==='city'||c.capital!=null||c.pop>=16000;
        const special=has('leyNode')||has('leyLine')||has('magic-isle')||has('magic-rift')||has('magic-miasma')||has('magic-crystal')||has('magic-storm');
        if(!major && !special && !has('manaHigh')) return undefined;
        const chance=[.05,.31,.57,.42][society]*(.28+mana/80+(major ? .32 : 0)+(special ? .86 : 0));
        if(draw>=chance) return undefined;
        if(has('magic-rift')||has('magic-miasma')) return 'ward';
        if(has('magic-isle')) return 'cloud';
        if(has('magic-crystal')) return 'mine';
        if((c.type==='port'||c.type==='island-port') && (has('magic-storm')||has('wind:tide')&&has('manaHigh'))) return 'port';
        if(society===3 && (has('leyHub')||has('magic-hub'))) return 'shrine';
        if(has('wind:shadow') && has('manaHigh') && draw<.07) return 'veil';
        if(has('strongNode')) return 'tower';
        if(major && society!==0 && c.pop>=2800) return 'college';
        if(has('leyLine')||has('manaHigh')) return 'tower';
        return undefined;
    }

    // 浓度通过魔力场影响法师人数。已形成的学院城按生源与传授方式分院。
    function schoolPlan(c: MagicCityRecord, key: MagicCityKind, tags: Set<string>, mana: number, society: number, level: string) {
        const students=c.pop*(c.capital!=null ? 1.3 : c.seat!=null ? 1.15 : 1)*[0,1,.8,.6][society];
        let colleges=0;
        if (key==='college' && society!==0) {
            colleges=1+Number(students>=7000);
            if (society===1) colleges+=Number(students>=12000)+Number(students>=40000);
        } else if (society===1 && students>=12000) colleges=1;
        const craft=society===2 && mana>=30 && c.pop>=8000 ||
            society===1 && key==='college' && mana>=68 && c.pop>=8000;
        const workshop=craft ? (tags.has('wind:fire')||tags.has('wind:rock')?'符文铸坊':'炼金工坊') : '';
        return {level,colleges,workshop};
    }

    function cities(world: MagicCivilWorld, locate: (x: number, y: number, tags: Set<string>) => MagicLocateResult, wonders: MagicWonderSite[]): void {
        const {M,Cv}=world, {cities}=Cv, settings=M.settings;
        const level=settings.intensity<.8 ? '低魔' : settings.intensity<1.3 ? '中魔' : '高魔';
        const floating=new Set(wonders.filter((w: MagicWonderSite)=>w.proto==='city-floating').map((w: MagicWonderSite)=>w.city));
        const institutions=new Map<number, MagicWonderSite>();
        for(const w of wonders) if(w.city>=0 && w.proto.startsWith('magic-') && ['whole','hurt'].includes(w.now))
            institutions.set(w.city,w);
        for(let i=0;i<cities.length;i++){
            const c=cities[i];
            delete c.magicCity;
            if(!c.pop || c.tier==='site') continue;
            const tags=new Set<string>(), {mana,node,school}=locate(c.x,c.y,tags);
            if(tags.has('magic-null')) continue;
            let seed=Math.imul(i+1,0x9e3779b1) ^ world.cfg.seed ^ settings.seed;
            seed=Math.imul(seed^(seed>>>16),0x85ebca6b);
            const draw=((seed^(seed>>>13))>>>0)/4294967296;
            const w=institutions.get(i);
            const key: MagicCityKind | undefined=floating.has(i)?'cloud':chooseCity(c,tags,mana,settings.society,draw)
                ||(w ? (w.base==='academy'?'college':w.base==='sanctuary'?'shrine':'tower') : undefined);
            if(!key) continue;
            const [kind,institution,lore]=types[key];
            c.magicCity={key, kind, legendary:key==='veil', institution, lore, wind:school.name, color:school.color,
                node:node?.name||'', mana:Math.round(mana),
                ...schoolPlan(c,key,tags,mana,settings.society,level)};
        }
    }

    // 每次魔潮只作用于一个有人居住的区块和相连的陆地邻区。
    // 时代曲线确定丰歉方向，具体强度取决于当地魔力、地貌和文明的使用方式。
    function history(world: any, R: any, sites: any, E: number) {
        const {M}=world, {era,society,danger,flow}=M.settings;
        const rnd=G.Noise.mulberry32(M.seed ^ 0x54494445);
        const dates=[.20,.31,.43,.54,.64,.73,.83,.94].map((t,i)=>
            era===3 && i===4 ? t : t+(rnd()-.5)*.05);
        const amplitudes=[
            [10,7,12,9,8,13,7,11],             // 稳定
            [20,14,8,-10,-16,-24,-31,-37],     // 衰退
            [-14,-8,7,14,21,27,34,42],         // 复苏
            [14,23,28,18,-72,-38,-13,17]       // 灾变
        ][era];
        const fertile=new Map(), hazardous=new Map(), previous=new Set();
        for (const site of sites) {
            if (site.cat!=='magic') continue;
            const influence=G.DataNaturals.BY_ID[site.proto].effect;
            const group=influence.carry>0 || influence.drought<0 ? fertile : hazardous;
            for (const r of site.regions) group.set(r,site);
        }
        const cells=Int32Array.from(R.cx,(x,r)=>G.MagicField.cell(M,x,R.cy[r]));
        // 工程按实际经过的区块获得魔法设施。封印强度由工程存续状态更新。
        const barrier=new Float32Array(R.nR+1), linked=new Set();
        for(const line of M.ley) for(const [x,y] of line.pts) {
            const col=Math.floor(wrap(x,M.W)/2);
            const r=R.regionOf[Math.floor(y/2)*(M.W/2)+col];
            if(r>0) linked.add(r);
        }
        function work(id: string, regs: number[]): MagicWorkEffect | undefined {
            const mana = (r: number) =>M.mana[cells[r]], threshold=[67,45,39,43][society];
            if(!regs.some((r: number)=>mana(r)>=threshold)) return undefined;
            if(['work-grand-canal','work-isthmus-canal','work-irrigation','work-qanat'].includes(id)
                && regs.some((r: number)=>linked.has(r))) return 'canal';
            if(['work-irrigation','work-dam','work-seawall','work-levee','work-terraces'].includes(id))
                return 'weather';
            if(['work-imperial-road','work-plank-road'].includes(id) && regs.length>=2 &&
                mana(regs[0])>=threshold*.7 && mana(regs[regs.length-1])>=threshold*.7) return 'gate';
            if(id==='work-great-wall' && danger && (danger>=2 || regs.some((r: number)=>hazardous.has(r)))) return 'seal';
            return undefined;
        }
        // 裂隙只在本纪元振幅最大的几次魔潮中爆发，每处至多一次。
        // 记录当轮的居民和封印，不能用推演终局的工程状态替代当时情况。
        const rifts=sites.filter((s: any)=>s.proto==='magic-rift' && s.regions.length);
        const peaks=dates.map((_,i)=>i).sort((a,b)=>Math.abs(amplitudes[b])-Math.abs(amplitudes[a]))
            .slice(0,Math.min(danger,rifts.length));
        const eruptions: any[] = [];
        function erupt(year: number, human: any, bigCity: any, owner: any) {
            let best: any = null;
            for(const site of rifts) {
                const i=G.MagicField.cell(M,site.x,site.y);
                for(const r of site.regions) {
                    const residents=human.total(r);
                    const score=M.mana[i]+Math.log1p(residents)*4+(r===site.r?12:0);
                    if(!best || score>best.score) best={site,r,i,residents,score};
                }
            }
            if(!best) return;
            const {site,r,i,residents}=best;
            rifts.splice(rifts.indexOf(site),1);
            eruptions.push({site,r,year,p:owner[r],city:bigCity(r,year),residents,
                wind:M.schools[M.dom[i]].name, protected:barrier[r]>0});
        }
        // 冰缘只有一处可选的隐修城。城乡比取当轮城市曲线，人口、口粮和调运量取同一轮账本。
        // 十年一轮的快照之间不假设粮食库存，也不把一个家庭在几个冬月的缺口相加。
        const refugeIndex=world.Cv?.cities?.findIndex((c: any)=>c.refuge) ?? -1;
        let hardest: any = null;
        function winter(y: number, C: any, human: any, food: any) {
            if(refugeIndex<0) return;
            const c=C.cities[refugeIndex], home=world.Cv.cities[refugeIndex];
            if(!G.HistoryCities.cityExists(c,y) || !c.r) return;
            const r=c.r, total=human.total(r), t=Math.min(C.popNF-1,Math.floor(y/C.popStepF));
            const base=C.regionPopF[r*C.popNF+t], urban=C.popF[refugeIndex*C.popNF+t];
            if(!total || !base || !urban || !(food.foodDemand[r]>0)) return;
            const residents=Math.min(G.HistoryAdministration.townCapacity(total),Math.round(total*urban/base));
            if(!residents) return;
            const north=home.y<M.H/2, available=food.foodAvailable[r], demand=food.foodDemand[r];
            const budget=G.IceRefuge.year(home.refuge,residents,y,E,era,north,
                available/demand,available>0 ? food.foodImport[r]/available : 0);
            let peak: any;
            for(const month of (north?[1,2,12]:[6,7,8])) {
                const at=y+(month-1)/12, row=budget.rows[month-1];
                if(at>E || !G.HistoryCities.cityExists(c,at) || !row.displaced) continue;
                if(!peak || row.displaced>peak.displaced) peak=row;
            }
            if(!peak) return;
            // 大多数居民会就地周转。实际迁出还要通过同一套族群、陆路和邻区承载检查。
            return {year:G.HistoryDate.time(y+(peak.month-1)/12),city:refugeIndex,r,total,residents,
                peak,rate:Math.min(.012,peak.displaced*.08/total),moved:0,destinations:new Map()};
        }
        function recordWinter(w: any) {
            if(!hardest || w.moved>hardest.moved ||
                (w.moved===hardest.moved && w.peak.displaced>hardest.peak.displaced)) hardest=w;
        }
        function winterEvent(w: any) {
            const {year,city,r,total,residents,peak,moved}=w;
            const gaps=[];
            if(peak.shortage) gaps.push('缺粮 '+peak.shortage+' 人月');
            if(peak.cold) gaps.push('缺少 '+peak.cold+' 个暖位');
            const destinations=Array.from(w.destinations,([r,people])=>({r,people}));
            const movement=moved ? '本轮有 '+moved+' 人沿陆路迁往邻区。' : '本轮未发生越冬外迁。';
            const text=G.HistoryCities.reference(city)+'越冬告急。按当时约 '+residents+' 名居民核算，'+
                gaps.join('，')+'，有 '+peak.displaced+' 人面临安置困难。'+movement;
            return {arcane:'winter',year,city,r,regions:[r,...w.destinations.keys()],kind:'wonderLegend',major:true,text,
                winter:{total,residents,...peak,moved,destinations}};
        }
        const ledger: any[] = [];
        let next = 0, active: any = null;
        function start(y: number, capK: any, human: any, bigCity: any, owner: any) {
            let sample: any = null;
            if(next<dates.length && y>=E*dates[next]) {
                if(peaks.includes(next)) erupt(y,human,bigCity,owner);
                const base=amplitudes[next++], rich=base>0, sitesByRegion=rich?fertile:hazardous;
                let best=-Infinity;
                for(let r=1;r<=R.nR;r++) {
                    const n=human.total(r), mana=M.mana[cells[r]];
                    if(!n || !R.weight[r] || mana<5) continue;
                    const city=bigCity(r,y);
                    const score=mana+Math.log1p(n)*4+(sitesByRegion.has(r)?48:0)+(city>=0?30:0)-(previous.has(r)?105:0);
                    if(score<=best) continue;
                    best=score;
                    sample={r,city,year:y,p:owner[r],before:n,mana,site:sitesByRegion.get(r),arrived:0,left:0};
                }
                if(sample) {
                    const {r,mana}=sample;
                    previous.add(r);
                    const scale=rich?[.55,.94,1.18,1][society]:(.86+.10*danger);
                    const strength=(.50+mana/175)*(sample.site?1.15:1)*(flow==='storm'?1.12:1);
                    sample.percent=Math.max(-88,Math.min(64,Math.round(base*strength*scale)));
                    if(!rich && barrier[r]) {
                        sample.shielded=true;
                        sample.percent=Math.round(sample.percent*(1-barrier[r]));
                    }
                    const neighbors=[];
                    for(let k=R.off[r]; k<R.off[r+1]; k++)
                        if(!R.edges[R.eid[k]].sea && R.weight[R.nbr[k]]>0) neighbors.push(R.nbr[k]);
                    sample.regions=[r,...new Set(neighbors)];
                    active=sample;
                }
            }
            // stepStage 每十年重设 capK，衰减只乘当年的基准值，不跨期累乘。
            if(active) {
                const age=y-active.year, span=active.percent<=-40?120:flow==='steady'?70:40;
                if(age>=span) active=null;
                else {
                    const shift=active.percent/100*(1-age/span);
                    for(const r of active.regions) {
                        const reach=r===active.r?1:.42*(shift<0?1-barrier[r]:1);
                        capK[r]*=1+shift*reach;
                    }
                }
            }
            return sample;
        }
        function record(s: any, human: any, food: any) {
            const r=s.r;
            s.production=Math.round(food.foodProduction[r]);
            s.demand=Math.round(food.foodDemand[r]);
            s.available=Math.round(food.foodAvailable[r]);
            s.after=human.total(r);
            ledger.push(s);
        }
        function events(C: any) {
            return ledger.map(s=>{
                const {r,year,percent,before,after,production,demand,available,arrived,left,regions}=s;
                const city=s.city>=0 && G.HistoryCities.cityExists(C.cities[s.city],year) ? s.city : undefined;
                const place=city!==undefined ? G.HistoryCities.reference(city)+'一带' :
                    s.site ? s.site.name+'附近' : (R.cy[r]<M.H/2?'北纬':'南纬')+Math.abs(90-R.cy[r]*180/M.H).toFixed(1)+'°一带';
                const tide=percent>0 ? (era===2?'灵脉复苏':era===3 && year>E*.9?'灾后回潮':'魔潮丰年')
                    : era===3 ? (year<E*.70?'大魔潮灾变':'魔灾余波') : (era===1?'魔潮渐退':'灵脉低谷');
                const change=after-before, migration=arrived-left;
                const movement=migration===0?'':migration>0?'，净迁入 '+migration+' 人':'，净迁出 '+(-migration)+' 人';
                const label=s.site && city!==undefined ? '（近'+s.site.name+'）' : '';
                const gap=available<demand ? '，调运后仍缺 '+(demand-available)+' 人年粮' :
                    available>production ? '，依靠外地调粮补足缺口' : '';
                const z=s.evacuation;
                const destruction=z ? '。魔灾使本区暂时无人居住，'+z.moved+' 人撤往邻区，'+z.dead+' 人遇难。' : '';
                const text=tide+(s.shielded?'，封魔长墙减轻了冲击':'')+'，'+place+label+'的粮食产能上限'+(percent>0?'提高 ':'下降 ')+Math.abs(percent)+
                    '%。本地收成 '+production+' 人年粮'+gap+'。本轮人口'+(change===0?'持平':(change>0?'增加 ':'减少 ')+Math.abs(change)+' 人')+movement+destruction;
                return {year,r,city,p:s.p>=0?s.p:undefined,regions,kind:'wonderLegend',major:true,text,
                    magic:{percent,before,after,production,demand,available,arrived,left,evacuated:z?.moved,dead:z?.dead}};
            });
        }
        // 法师战争是实际战役中的节点争夺。以交战月和双方当时的国号为准。
        function chronicles(C: any, Pol: any) {
            const out: any[] = eruptions.map((s: any) => {
                const {site,r,year,p,residents,wind}=s;
                const city=s.city>=0 && G.HistoryCities.cityExists(C.cities[s.city],year) ? s.city : undefined;
                const where=city===undefined?'裂隙附近':G.HistoryCities.reference(city)+'一带';
                const people=residents?where+'当时约有 '+Math.round(residents).toLocaleString('zh-CN')+' 人居住':where+'当时无人定居';
                const seal=s.protected?'，当地有封魔长墙护持':'';
                const text='裂隙爆发，'+wind+'在'+site.name+'上空形成漩涡。'+people+seal+'。';
                return {arcane:'rift',year,r,city,p:p>=0?p:undefined,siteId:site.id,regions:site.regions,
                    kind:'wonderLegend',major:true,text};
            });
            if(hardest && G.HistoryCities.cityExists(C.cities[hardest.city],hardest.year)) out.push(winterEvent(hardest));
            if(!society || !M.nodes.length) return out;
            const nearest=new Map(), battles=new Map();
            function nodeAt(r: number) {
                if(nearest.has(r)) return nearest.get(r);
                const x=R.cx[r], y=R.cy[r], cos=Math.max(.18,Math.sin(Math.PI*y/M.H));
                let found: any = null, range = M.W * .012;
                for(const node of M.nodes) {
                    const dx=Math.abs(node.x-x), d=Math.hypot(Math.min(dx,M.W-dx)*cos,node.y-y);
                    if(d<range) { found=node; range=d; }
                }
                nearest.set(r,found);
                return found;
            }
            for(const c of Pol.military.campaigns) {
                const {attacker:p,defender:q,target:r}=c;
                if(!Pol.polities[p] || !Pol.polities[q] || p===q || !(r>0) || !Number.isFinite(c.resultTime)) continue;
                const node=nodeAt(r);
                if(!node || !c.arcana || c.arcana.blocked || !c.arcana.spend && !c.arcana.share) continue;
                const contact=c.timeline?.find((t: any)=>t.phase==='battle' && t.attacker.active && t.defender.active);
                if(!contact || !(contact.at>=0 && contact.at<=E)) continue;
                const year=G.HistoryDate.time(contact.at);
                const name = (id: number) =>G.HistoryPolity.datedName(Pol.polities[id].names,year)?.[1];
                const a=name(p), b=name(q);
                if(!a || !b) continue;
                const force=contact.attacker.mobilized, guard=contact.defender.mobilized;
                const score=node.power+Math.log1p(Math.min(force,guard))*5;
                if(score<=(battles.get(node.id)?.score ?? -Infinity)) continue;
                const text='法师战争，'+a+'与'+b+'在'+node.name+'附近交战。双方分别动员 '+force.toLocaleString('zh-CN')+
                    ' 人和 '+guard.toLocaleString('zh-CN')+' 人。战场主导风系为'+c.arcana.wind+
                    '。双方分用当地灵脉 '+c.arcana.share+' 和 '+c.arcana.spend+' 点，余下 '+(c.arcana.stock-c.arcana.share-c.arcana.spend)+' 点。';
                battles.set(node.id,{score,event:{arcane:'mages',year,r,p,q,campaign:c.id,node:node.id,
                    kind:'wonderLegend',major:true,text}});
            }
            const selected=[...battles.values()].sort((a,b)=>b.score-a.score).slice(0,[0,2,4,3][society]);
            return out.concat(selected.map(b=>b.event));
        }
        // 同一推演期内，争夺同一地区的双方共用当地灵脉。上一场已经
        // 消耗的份额无法重复使用。禁魔区直接切断这项贡献。
        // 主风实际分量与当地魔力共同决定执业机会。禁魔区不形成法师聚落。
        function wind(r: number, year: number) {
            const i=cells[r];
            if(M.regions[i]===8)return 0;
            const local=active?.regions.includes(r) ? 1+active.percent/100 : 1;
            return Math.min(100,(M.winds[M.dom[i]][i]*.46+M.mana[i]*.54)*trendAt(year,E,era)*local);
        }
        const reserves=new Map();
        let period=-1;
        function contest(year: number, source: number, r: number, a: number, b: number) {
            if (!society || !a || !b) return;
            const i=cells[r], j=cells[source];
            const blocked=M.regions[i]===8;
            if (!blocked && M.mana[i]<38) return;
            if (year!==period) { reserves.clear(); period=year; }
            const trend=trendAt(year,E,era);
            const tide=active?.regions.includes(r) ? 1+active.percent/100 : 1;
            const charge=blocked ? 0 : Math.max(0,Math.round(M.mana[i]*trend*tide));
            const stock=reserves.get(r) ?? charge;
            const match=M.dom[i]===M.dom[j];
            const demand = (n: number) =>Math.ceil(Math.sqrt(n)*[0,.13,.22,.17][society]);
            const left=M.regions[j]===8?0:demand(a), right=demand(b);
            const used=Math.min(stock,left+right);
            const share=left ? Math.round(used*left/(left+right)) : 0;
            const spend=used-share;
            reserves.set(r,stock-used);
            const lift = (n: number, portion: number, fit: number) =>Math.round(140*fit*(portion/demand(n))*Math.min(1,charge/80));
            return {wind:M.schools[M.dom[i]].name,blocked,match,stock,share,spend,
                attack:lift(a,share,match?1:.58),defense:lift(b,spend,1)};
        }
        return {start,record,winter,recordWinter,events,chronicles,work,barrier,contest,wind,
            intensity:M.settings.intensity,schools:M.schools,school:(r: number)=>M.dom[cells[r]],mageDensity:[.0006,.006,.018,.024][society]};
    }

    function trendAt(year: number, E: number, era: number) {
        const time=year/Math.max(1,E);
        return era===1 ? 1-.77*time : era===2 ? .25+.75*time :
            era===3 && time>=.54 ? Math.min(1,.16+2.4*(time-.54)) : 1;
    }
    G.MagicCivil={trendAt,attract,region,cities,history};
})(typeof self!=='undefined'?self:globalThis);
