/* 独立的地下与海底图。只读取自然界面，不读地表国家、城市、库存或历史。 */
(function (G: any) {
    'use strict';
    const tau=2*Math.PI, clamp=(v: any,a: any,b: any)=>Math.max(a,Math.min(b,v));
    const pct=(v: any): any=>Math.round(clamp(v,0,100));
    const charts: any = {
        cave:[
            ['实岩墙','#302b36',false],['主洞厅','#946c54'],['洞台','#c99868'],['狭道','#795c51'],
            ['地下河','#488ca0'],['地下湖','#325577',false],['地热洞','#cb6747'],['菌田','#789665'],['晶矿脉','#9676a6']
        ],
        seabed:[
            ['非海床','#4b5559',false],['陆架台地','#6bb8b2'],['深海平原','#316b87'],['珊瑚礁','#cd8879'],
            ['海沟','#112943',false],['热泉','#d27550'],['海藻林','#488f71'],['晶矿脉','#796ca0'],['强流带','#26455f',false]
        ]
    };
    // 东西相接，南北止于两极。四邻接禁止从两片实岩的对角缝隙通行。
    function neighbors(i: any,W: any,N: any,visit: any) {
        const x=i%W;
        visit(x?i-1:i+W-1);
        visit(x===W-1?i-W+1:i+1);
        if (i>=W) visit(i-W);
        if (i<N-W) visit(i+W);
    }
    function ground(world: any,kind: any,seed: any) {
        const {P,Hy,K,Cl,M,cfg}=world, cave=kind==='cave';
        const f=P.W>1632?4:2, W=P.W/f,H=P.H/f,N=W*H;
        const legend=charts[kind].map(([name,color,passable=true]: any,id: any)=>({id,name,color,passable}));
        const terrain=new Uint8Array(N),height=new Int16Array(N),cellArea=new Float32Array(N);
        const food=new Uint8Array(N),water=new Uint8Array(N),heat=new Uint8Array(N);
        const ore=new Uint8Array(N),flow=new Uint8Array(N),grade=new Uint8Array(N);
        const noise=G.Noise.simplex3(seed), size=cfg.radius/6371, cellKm=tau*cfg.radius/W;
        const cos=new Float64Array(H), sx=new Float64Array(W), cx=new Float64Array(W);
        for (let x=0;x<W;x++) {
            const a=(x+.5)*tau/W;
            sx[x]=Math.sin(a); cx[x]=Math.cos(a);
        }
        for (let y=0;y<H;y++) {
            const t=(y+.5)*tau/W, s=Math.cos(t);
            const rowArea=cfg.radius**2*tau/W*(Math.cos(y*tau/W)-Math.cos((y+1)*tau/W));
            cos[y]=Math.sin(t);
            for (let x=0;x<W;x++) {
                const i=y*W+x, ax=cos[y]*cx[x], az=cos[y]*sx[x];
                const n=(scale: any,off: any)=>noise(ax*scale*size+off,s*scale*size,az*scale*size);
                let sum=0,lo=Infinity,hi=-Infinity,ocean=0,runoff=0,lake: any=0,eye=false,temp=0,rain=0;
                for (let dy=0;dy<f;dy++) for (let dx=0;dx<f;dx++) {
                    const j=(y*f+dy)*P.W+x*f+dx, z=P.elev[j];
                    lake+=!!Hy.lake[j];
                    runoff=Math.max(runoff,Hy.q[j]);
                    rain+=Cl.Pann[j]; temp+=Cl.Tann[j];
                    if (M?.surface?.zone[j]===1 && M.surface.strength[j]>105) eye=true;
                    if (z<=0 && !Hy.lake[j]) ocean++;
                    else if (!cave) continue;
                    sum+=z; lo=Math.min(lo,z); hi=Math.max(hi,z);
                }
                const px=x*f+(f>>1), py=y*f+(f>>1), center=py*P.W+px;
                if (!cave && (ocean<f*f/2 || P.elev[center]>0 || Hy.lake[center])) continue;
                const ci=Math.floor(py*K.cH/P.H)*K.cW+Math.floor(px*K.cW/P.W);
                const g=Math.floor(py*P.cH/P.H)*P.cW+Math.floor(px*P.cW/P.W);
                const tectonic: any =P.plate[g]!==P.plate[g+((g+1)%P.cW===0?1-P.cW:1)] ||
                    P.plate[g]!==P.plate[g+(g+P.cW<P.plate.length?P.cW:-P.cW)];
                const broad=n(7,3), fold=n(19,9), veins=n(43,16), grain=n(87,29);
                const crust=P.crust[g], z=sum/(cave?f*f:ocean), rugged=clamp((hi-lo)/1400,0,1);
                const thermal=pct(26+25*fold+23*veins+17*broad+30*tectonic+24*rugged);
                const mineral=pct(18+37*veins+21*grain+22*tectonic+29*rugged+16*Math.abs(fold));
                heat[i]=thermal; ore[i]=mineral;
                cellArea[i]=rowArea*(cave?1:ocean/(f*f));
                grade[i]=pct(rugged*100);
                if (cave) {
                    // 厚岩层、断层与地表入渗决定洞室。深洋下仅保留成带的裂隙。
                    const seep=pct(13+rain/(f*f*25)+14*lake/(f*f)+13*Math.log1p(runoff/Hy.qth)+14*broad);
                    const fissure=Math.abs(fold+.19*grain);
                    const porosity=.49*broad+.41*veins+.15*grain+.18*crust+.003*seep+
                        .19*tectonic-.21-rugged*.19-clamp(-z/7000,0,.68);
                    height[i]=Math.round(Math.min(P.elev[center]-96,z-490+260*fold-325*crust+87*grain));
                    if (porosity<-.06 && !(fissure<.11 && porosity>-.48)) {
                        cellArea[i]=0;
                        continue;
                    }
                    terrain[i]=porosity<.05?3:porosity>.32?1:2;
                    water[i]=seep;
                } else {
                    const depth=-z, current=Math.hypot(K.curU[ci],K.curV[ci]);
                    const light=clamp(1-depth/680,0,1);
                    height[i]=Math.min(-1,Math.round(z));
                    flow[i]=pct(current*215+8+12*fold+8*grain);
                    water[i]=pct(58+20*broad+15*veins-22*rugged+18*light);
                    const reef: any =light>.21 && temp/(f*f)>14 && fold>-.24;
                    food[i]=pct(12+light*48+20*reef+13*veins+12*broad+thermal*.25+water[i]*.1-flow[i]*.13);
                    terrain[i]=depth>5850 || hi-lo>2010 ? 4 : eye || flow[i]>76 ? 8 :
                        thermal>70 ? 5 : reef ? 3 : light>.15 && food[i]>48 ? 6 : mineral>64 ? 7 :
                        depth<1050 ? 1 : 2;
                }
            }
        }
        const D: any={kind,seed,W,H,f,legend,terrain,height,water,food,ore,heat,flow,cellArea,cellKm};
        if (cave) groundwater(D);
        else {
            // 稍密于聚落格的地表实测高程，保留狭窄海湾。内陆湖不连通外海。
            const coast=D.topography=new Int16Array(4*N);
            for (let y=0;y<2*H;y++) for (let x=0;x<2*W;x++) {
                const i=Math.floor((y+.5)*f/2)*P.W+Math.floor((x+.5)*f/2), z=P.elev[i];
                coast[y*2*W+x]=z>0 || Hy.lake[i] ? Math.max(1,Math.round(z)) : Math.min(-1,Math.round(z));
            }
        }
        return {D,cos,grade};
    }

    // 每片隔绝洞网都有自己的汇水终点。由低到高填洼，再反向沿真实洞道累计流量。
    function groundwater(D: any) {
        const {W,terrain,height,water,food,heat,ore,flow}=D,N=terrain.length;
        const down=new Int32Array(N).fill(-1), seen=new Uint8Array(N), order=new Int32Array(N);
        const pond=new Int16Array(N), q=new Float32Array(N), heap=new G.HistoryRegions.Heap(1024);
        for (let i=0;i<N;i++) {
            if (seen[i] || !terrain[i]) continue;
            let low=i,n=1;
            seen[i]=1; order[0]=i;
            for (let k=0;k<n;k++) {
                const j=order[k];
                if (height[j]<height[low]) low=j;
                let bottom=true;
                neighbors(j,W,N,(a: any): any=>{
                    if (!terrain[a]) return;
                    if (height[a]<height[j]) bottom=false;
                    if (!seen[a]) { seen[a]=1; order[n++]=a; }
                });
                if (bottom && height[j]<-1050 && water[j]>46 && (heat[j]>54 || ore[j]>61)) {
                    heap.push(j,height[j]); seen[j]=2;
                }
            }
            if (seen[low]!==2) { heap.push(low,height[low]); seen[low]=2; }
        }
        let count=0;
        while (heap.n) {
            const i=heap.pop();
            order[count++]=i;
            q[i]=.01+water[i]/100;
            pond[i]=heap.top-height[i];
            const level=heap.top;
            neighbors(i,W,N,(j: any): any=>{
                if (seen[j]!==1) return;
                seen[j]=2;
                down[j]=i;
                heap.push(j,Math.max(level,height[j]));
            });
        }
        for (let k=count-1;k>=0;k--) {
            const i=order[k], j=down[i];
            if (j>=0) q[j]+=q[i];
            flow[i]=pct(21*Math.log1p(q[i]));
            water[i]=pct(water[i]*.65+flow[i]*.62);
            if ((pond[i]>140 && water[i]>51 && q[i]>1.6) || (j<0 && q[i]>10)) terrain[i]=5;
            else if (q[i]>8) terrain[i]=4;
        }
        for (let k=0;k<count;k++) {
            const i=order[k];
            let bank: any=false;
            neighbors(i,W,N,(j: any): any=>{ if (terrain[j]===4 || terrain[j]===5) bank=true; });
            if (bank) water[i]=pct(water[i]+22);
            food[i]=pct(water[i]*.74+heat[i]*.28+14*bank+(terrain[i]===1?12:0)-ore[i]*.11);
            if (terrain[i]===1 || terrain[i]===2)
                terrain[i]=heat[i]>71?6:ore[i]>64?8:food[i]>60?7:terrain[i];
        }
        D.down=down;
    }

    const roots: any={
        cave:['玄岩','寒泉','晚萤','石钟','朔辉','霞晶','黛河','眠龙','青灯','赤铜','暗潮','翡翠','白笋','雨石','金脉','远炬','流光','黑玉','烟霭','藏星'],
        seabed:['碧沙','涌月','苍鲸','星螺','白浪','夏潮','海萤','燕鳐','飞沫','绯珊','珠母','流银','青鳞','海樽','靛蓝','幽鲸','虹帆','沉星','珀砂','暖流']
    };
    function chooseCities(D: any,cos: any,grade: any,rnd: any,aquatic: any) {
        const {W,H,terrain,legend,water,food,heat,ore,height,flow}=D, cave=D.kind==='cave';
        if(!D.species.length){D.cities=[];return;}
        const founded=D.species.map(()=>0);
        const bins=new Map(), width=Math.max(4,Math.floor(W/52));
        let fertileArea=0;
        for (let i=0;i<terrain.length;i++) {
            const tile=terrain[i], y=Math.floor(i/W), x=i%W;
            if (!legend[tile].passable || cos[y]<.23 || grade[i]>92) continue;
            if (cave ? tile===3 || tile===4 || water[i]<15 : height[i]<-4550 || flow[i]>63) continue;
            let near=0,bank: any=false;
            neighbors(i,W,terrain.length,(j: any): any=>{
                if (legend[terrain[j]].passable) near++;
                if (cave && (terrain[j]===4 || terrain[j]===5)) bank=true;
            });
            if (near<2 || food[i]<16) continue;
            fertileArea+=D.cellArea[i]*food[i]/100;
            const score=food[i]*.45+ore[i]*.29+water[i]*.14+heat[i]*.11-15*grade[i]/100+
                near*3+8*bank+16*rnd()+(cave?0:9*((height[i]>-1000) as any));
            const bin=Math.floor(y/width)*W+Math.floor(x/width);
            if (!bins.has(bin) || bins.get(bin).score<score) bins.set(bin,{i,x,y,score,bank});
        }
        const sites=[...bins.values()].sort((a,b)=>b.score-a.score), cities: any[]=[];
        const first=roots[D.kind], last=cave?'涧坞陵壁阙湾谷台廊阶窟岩寨渡市殿桥门岬堡':'沙渊州湾岛礁岭台廊港畔田堡滩市城泉岬角洲';
        // 用实际可定居格的产能折算聚落数，山体、深沟和未探索区域不提供建设名额。
        const target=2+Math.round(288*fertileArea/(fertileArea+15000000));
        const shift=Math.floor(rnd()*400);
        for (const {x,y,i,bank} of sites) {
            if (cities.length>=target) break;
            if (cities.some(c=>{
                const dx=Math.abs(x-c.x);
                return Math.hypot(Math.min(dx,W-dx)*cos[y],y-c.y)<W*.018;
            })) continue;
            // 与实景用同一热源温度，仅允许本层可定居的种族建城。
            let founder=-1,best=0;
            const temperature=9+heat[i]*.16, local=G.Noise.mulberry32(D.seed^i^0x181ce7);
            for(let k=0;k<D.species.length;k++) {
                const fit=G.HumanAnchors.temperatureFit(D.species[k],temperature);
                if(fit<=.02)continue;
                const appeal=fit*(.85+.3*local())/(1+founded[k]);
                if(appeal>best){founder=k;best=appeal;}
            }
            if(founder<0)continue;
            founded[founder]++;
            const id: any=cities.length, n=(shift+id*173)%400, name=first[n%20]+last[Math.floor(n/20)];
            const native=!!(!cave && aquatic && (terrain[i]===3 || G.Noise.mulberry32(D.seed^i)()<.34));
            const type=cave ? bank?'河岸洞市':terrain[i]===6?'热泉洞城':ore[i]>55?'矿道关城':terrain[i]===7?'菌田院落':'岩台洞城' :
                native ? terrain[i]===3?'珊瑚街市':'开放礁城' : terrain[i]===5?'热泉工坊':height[i]<-1650?'深海穹堡':'多穹顶港城';
            cities.push({id,x,y,name,type,seed:Math.floor(rnd()*4294967296),country:0,capital:false,
                founder,species:founder,composition:D.species.map(()=>0),temperature,
                aquatic:native,domes:0,pop:0,heat:heat[i],ore:ore[i],timeline:[]});
        }
        D.cities=cities;
    }

    // 同时从所有城址按实际通行代价扩散。两片可达区第一次接壤的位置给出一条候选商路。
    function network(D: any,cos: any,radius: any) {
        const {W,terrain,legend,height,flow,cellKm,cities}=D,N=terrain.length;
        const seat=new Uint16Array(N), parent=new Int32Array(N).fill(-1);
        const dist=new Float64Array(N).fill(Infinity), heap=new G.HistoryRegions.Heap(4096);
        const cave=D.kind==='cave', reach=clamp(.35*radius,1250,2600);
        for (const c of cities) {
            const i=c.y*W+c.x;
            seat[i]=c.id+1; dist[i]=0; heap.push(i,0);
        }
        const length=(i: any,j: any)=>cellKm*(Math.abs(i-j)===W ? 1 : Math.max(.08,cos[Math.floor(i/W)]));
        const effort=(i: any): any=>cave ? terrain[i]===3 ? .54:terrain[i]===4 ? .29:0 : flow[i]*.008;
        const cost=(i: any,j: any)=>length(i,j)*(1+.5*(effort(i)+effort(j)))+.048*Math.abs(height[i]-height[j]);
        while (heap.n) {
            const i=heap.pop();
            if (heap.top>dist[i]) continue;
            neighbors(i,W,N,(j: any): any=>{
                if (!legend[terrain[j]].passable) return;
                const d=dist[i]+cost(i,j);
                if (d>reach || d>=dist[j]) return;
                dist[j]=d; seat[j]=seat[i]; parent[j]=i; heap.push(j,d);
            });
        }
        const links=new Map(), land=cities.map(()=>({area:0,farms:0,mines:0,weight:0}));
        for (let i=0;i<N;i++) if (seat[i]) {
            const a=seat[i]-1,l=land[a],mass=D.cellArea[i]*Math.exp(-3.7*dist[i]/reach);
            l.area+=D.cellArea[i]; l.farms+=mass*D.food[i]; l.mines+=mass*D.ore[i]; l.weight+=mass;
            neighbors(i,W,N,(j: any): any=>{
                const b=seat[j]-1;
                if (b<=a) return;
                const key=a*cities.length+b, d=dist[i]+dist[j]+cost(i,j);
                if (d<reach*1.67 && (!links.has(key) || links.get(key).d>d)) links.set(key,{a,b,i,j,d});
            });
        }
        function chain(i: any) {
            const path=[];
            for (;i>=0;i=parent[i]) path.push(i);
            return path;
        }
        const graph=cities.map(()=>[]),roads=[];
        for (const {a,b,i,j} of [...links.values()].sort((a,b)=>a.d-b.d)) {
            if (graph[a].length>=4 && graph[b].length>=4) continue;
            const cells=chain(i).reverse().concat(chain(j));
            let km=0;
            for (let k=1;k<cells.length;k++) km+=length(cells[k-1],cells[k]);
            const points=cells.map(i=>[i%W,Math.floor(i/W)]);
            graph[a].push(b); graph[b].push(a);
            roads.push({a,b,km:Math.round(km),points,trade:0,shipments:[]});
        }
        D.seat=seat; D.roads=roads;
        return {graph,land};
    }

    function settle(D: any,graph: any,land: any,rnd: any,cfg: any) {
        const {cities,W}=D, cave=D.kind==='cave', countries=[];
        const names=cave?['岩盟','洞邦','山庭','谷国']:['礁盟','渊国','海庭','浪邦'];
        const bases=cities.map((c: any): any=>{
            const i=c.y*W+c.x, l=land[c.id];
            const crops=.45*D.food[i]+.55*l.farms/l.weight;
            const mine=.48*D.ore[i]+.52*l.mines/l.weight;
            const extent=clamp(Math.sqrt(l.weight/68000),.45,1.8);
            c.area=l.area; c.ore=Math.round(mine);
            const race=D.species[c.founder], effects=G.HumanRules.effects(race);
            const harvest=Math.round((750+9*crops**1.86)*extent*G.HumanRules.multiplier(effects.foodOutput)/
                (race.foodNeed*G.HumanRules.multiplier(effects.foodNeed)));
            const housing=Math.round((4400+c.heat*75+mine*196)*extent);
            const domes=(cave||c.aquatic)?0:clamp(Math.round(housing/2400),2,9);
            const goods=cave ? (c.type==='河岸洞市'?'地下湖渔业':'菌田') : (D.terrain[i]===6?'海藻采集':'采贝渔业');
            c.source=goods;
            return {harvest,housing,domes,phase:rnd()*tau,ore:Math.round(180+mine*extent*28)};
        });
        const order=cities.slice().sort((a: any,b: any)=>bases[b.id].harvest-bases[a.id].harvest);
        const libraries=G.NameGen.libraries(cfg), builtin=new Set(G.CULTURE_LIBRARIES.map((l: any): any=>l.id));
        const draw=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x5c17b));
        const bySpecies=D.species.map(()=>[]);
        for (const c of order) if (!c.country) {
            const id: any=countries.length+1, limit=3+Math.floor(6*rnd());
            const suffix=names[Math.floor(rnd()*names.length)];
            const country: any={id,capital:c.id,cities:[c.id],pop:0,area:0,timeline:[]};
            c.capital=true; c.country=id;
            for (let k=0;k<country.cities.length && country.cities.length<limit;k++) {
                for (const j of graph[country.cities[k]]) {
                    if (cities[j].country) continue;
                    cities[j].country=id;
                    country.cities.push(j);
                    if (country.cities.length===limit) break;
                }
            }
            // 同一个国家可以有多个种族定居，各自形成自己的文明。移民不改换出身。
            const local=new Map();
            for (const cityId of country.cities) {
                const city=cities[cityId], s=city.founder;
                if (!local.has(s)) {
                    const lib=G.NameGen.draftLibrary({id:city.id,subsistence:cave?'highland':'maritime'},libraries,D.seed);
                    const custom=lib.mode==='custom' || !builtin.has(lib.id);
                    const name=(custom ? draw(lib,'states') : city.name)+'文明';
                    const culture={name,species:D.species[s].id,libraryId:lib.id,library:lib.label,origin:city.id,custom};
                    bySpecies[s].push(culture);
                    local.set(s,{lib,culture});
                }
                const {lib,culture}=local.get(s);
                if (culture.custom) city.name=draw(lib,'cities');
                city.civ=culture;
            }
            country.name=c.name+suffix;
            countries.push(country);
        }
        // 按种族连续排列文明编号，迁徙的累计取整与原有种族统计一致。
        D.cultures=bySpecies.flat();
        D.cultures.forEach((c: any,id: any)=>c.id=id);
        for(const c of cities) c.civ=c.civ.id;
        for(const country of countries) country.civ=cities[country.capital].civ;
        D.owner=Uint16Array.from(D.seat,(n: any): any=>n?cities[n-1].country:0);
        D.countries=countries;
        return bases;
    }

    // 以接壤的聚落腹地划省，先有省治，再沿已开通的同国通路归并。
    // 同步记录各省在每一结算年实际管辖的面积和人口。
    function districts(D: any,graph: any) {
        const {cities,countries,owner,W}=D, provinces: any=D.provinces=[];
        const neighbors=countries.map(()=>new Set());
        for (let i=0;i<owner.length;i++) {
            const a=owner[i];
            if (!a) continue;
            const b=owner[(i+1)%W?i+1:i+1-W], c=owner[i+W];
            if (b && a!==b) { neighbors[a-1].add(b-1); neighbors[b-1].add(a-1); }
            if (c && a!==c) { neighbors[a-1].add(c-1); neighbors[c-1].add(a-1); }
        }
        const order=countries.map((_: any,i: any)=>i).sort((a: any,b: any)=>neighbors[b].size-neighbors[a].size || a-b);
        const palette=G.Render.assignCountryColors(neighbors,order);
        for (const nation of countries) {
            nation.color='#'+palette[nation.id-1].map((v: any): any=>v.toString(16).padStart(2,'0')).join('');
            nation.provinces=[];
            const limit=Math.min(3, Math.ceil(nation.cities.length/2));
            for (const id of nation.cities) {
                const c=cities[id];
                if (c.province) continue;
                const p: any={id:provinces.length+1,name:c.name+'省',country:c.country,civ:c.civ,capital:id,cities:[id],year:c.year,pop:0,area:0,timeline:[]};
                provinces.push(p); nation.provinces.push(p.id);
                c.province=p.id;
                for (const j of graph[id]) {
                    if (p.cities.length>=limit) break;
                    if (cities[j].province || cities[j].country!==p.country) continue;
                    cities[j].province=p.id;
                    p.cities.push(j);
                }
                for (const frame of c.timeline) {
                    const year=frame.year;
                    p.area=p.pop=0;
                    p.composition=D.species.map(()=>0);
                    for (const j of p.cities) {
                        const t=cities[j].timeline.find((t: any): any=>t.year===year);
                        if (t) { p.pop+=t.pop; p.area+=cities[j].area; addResidents(p.composition,t.composition); }
                    }
                    p.species=majority(p.composition);
                    p.timeline.push({year,pop:p.pop,species:p.species,composition:p.composition,area:p.area});
                }
            }
        }
        D.province=Uint16Array.from(D.seat,(n: any): any=>n?cities[n-1].province:0);
    }

    // 以相同的历年记账。每个结算年都先分配住房、当地收成与矿产，再在已通的道路上交换余粮和迁徙。
    // 每次迁徙都携带迁出城的实际居民。累计取整使各族人数严格等于总人口。
    function shares(counts: any,amount: any,founder: any) {
        const total=counts.reduce((a: any,b: any)=>a+b,0);
        if(!total)return counts.map((_: any,i: any)=>i===founder?amount:0);
        let sum=0,used=0;
        return counts.map((n: any): any=>{
            sum+=n;
            const until=Math.round(amount*sum/total), share=until-used;
            used=until;
            return share;
        });
    }
    function majority(counts: any) {
        let best=-1;
        for(let i=0;i<counts.length;i++)if(counts[i]>(best<0?0:counts[best]))best=i;
        return best;
    }
    function addResidents(target: any,counts: any) {
        for(let k=0;k<counts.length;k++)target[k]+=counts[k];
    }
    function history(D: any,bases: any,rnd: any) {
        const {cities,countries,roads,year}=D, cave=D.kind==='cave';
        const events: any[]=[], span=Math.min(480,year-1), date=(k: any): any=>year-span+Math.round(span*k/16);
        const add=(year: any,c: any,type: any,text: any,other?: any): any=>events.push({year,city:c.id,type,text,...(other?{other:other.id}:{})});
        for (const state of countries) {
            const start=Math.floor(3*rnd());
            state.year=date(start);
            state.cities.forEach((id: any,n: any)=>cities[id].year=date(start+n));
        }
        for (const r of roads)
            r.year=Math.max(cities[r.a].year,cities[r.b].year);
        const owners=D.cultures.map((c: any): any=>G.HumanRules.cultureSpecies(D.species,c));
        const residents=cities.map(()=>D.cultures.map(()=>0));
        for(const culture of D.cultures) culture.year=cities[culture.origin].year;
        const desired=new Int32Array(cities.length), ties=new Map();
        for (let k=0;k<=16;k++) {
            const now=date(k);
            for (const c of cities) if (c.year<=now) {
                const base=bases[c.id], growth=clamp(.52+(now-c.year)/510,.52,1);
                const first=now===c.year, shock=!first && rnd()<.102;
                const cycle=Math.sin(base.phase+.67*k);
                c.domes=base.domes?Math.max(1,Math.round(base.domes*growth)-(shock?Math.ceil(.42*base.domes):0)):0;
                c.capacity=c.domes?2400*c.domes:Math.round(base.housing*growth*(shock ? .74:1));
                c.food=Math.max(1,Math.round(base.harvest*(.79+.21*growth+.15*cycle)*(shock ? .59:1)));
                c.output=Math.round(base.ore*growth);
                c.imports=c.exports=c.oreImports=c.oreExports=c.arrivals=c.departures=c.losses=0;
                desired[c.id]=first ? Math.floor(.56*Math.min(c.food,c.capacity)) :
                    Math.round(c.pop*(1.19+.03*cycle)+.06*c.capacity);
                if (first) {
                    residents[c.id][c.civ]=desired[c.id];
                    const state=countries[c.country-1];
                    add(now,c,'found',c.capital ? c.name+'依靠'+c.source+'定居，建立'+state.name+'。' :
                        state.name+'在'+c.name+'建立'+c.type+'，开辟'+c.source+'。');
                } else if (shock) {
                    const event=cave?'泉流改道，菌床与渔获减少':c.domes?'部分穹顶停用，尚可安置 '+c.capacity+' 人':'暖流偏离，礁场减产';
                    add(now,c,'shortage',c.name+event+'，当年本地粮源可供 '+c.food+' 人。');
                }
            }
            for (const r of roads) if (r.year<=now) {
                const a=cities[r.a], b=cities[r.b], foreign=a.country!==b.country;
                const pair=Math.min(a.country,b.country)*65536+Math.max(a.country,b.country);
                r.trade=0;
                if (foreign && !ties.has(pair)) {
                    const pact=rnd()<.57;
                    ties.set(pair,pact);
                    if (pact) add(now,a,'alliance',countries[a.country-1].name+'与'+countries[b.country-1].name+
                        '约定互济，开通'+a.name+'至'+b.name+'的商路。',b);
                }
                if (foreign && a.pop && b.pop && !ties.get(pair) && (desired[a.id]>a.food || desired[b.id]>b.food) && rnd()<.13) {
                    const loser=desired[a.id]+a.output<desired[b.id]+b.output?a:b;
                    const loss=Math.max(1,Math.floor(.06*loser.pop));
                    desired[loser.id]-=loss;
                    loser.losses+=loss;
                    add(now,loser,'conflict',a.name+'与'+b.name+'争夺'+(cave?'矿道':'海床航道')+
                        '，本期停运，'+loser.name+'损失 '+loss+' 人。',loser===a?b:a);
                    continue;
                }
                const supply=(c: any): any=>c.food+c.imports-c.exports;
                const spare=(c: any): any=>supply(c)-Math.min(c.capacity,desired[c.id]);
                const [from,to]=spare(a)>spare(b)?[a,b]:[b,a];
                const capacity=Math.round((foreign?ties.get(pair)?5600:2600:4800)/(1+r.km/950));
                const volume=Math.min(capacity,spare(from),-spare(to),6*(to.output-to.oreExports));
                if (volume>0) {
                    const ore=Math.ceil(volume/6);
                    from.exports+=volume; to.imports+=volume;
                    from.oreImports+=ore; to.oreExports+=ore;
                    r.trade=volume;
                    if (!r.shipments.length) add(now,from,'trade',from.name+'向'+to.name+'运送 '+volume+
                        ' 人年份口粮，换回 '+ore+' 份矿产。',to);
                    r.shipments.push({year:now,from:from.id,to:to.id,food:volume,ore});
                }
                for (const c of [a,b]) {
                    const dest=c===a?b:a;
                    const excess=Math.min(c.pop-c.departures,desired[c.id])-Math.min(c.capacity,supply(c));
                    const free=Math.min(dest.capacity,supply(dest))-desired[dest.id];
                    const moved=Math.min(excess,free,Math.floor(capacity*.42));
                    if (moved<1) continue;
                    c.departures+=moved;
                    dest.arrivals+=moved;
                    const migrants=shares(residents[c.id],moved,c.civ);
                    for(let j=0;j<migrants.length;j++)residents[c.id][j]-=migrants[j];
                    addResidents(residents[dest.id],migrants);
                    desired[c.id]-=moved;
                    desired[dest.id]+=moved;
                    add(now,c,'migration',c.name+'有 '+moved+' 名居民沿'+(cave?'洞道':'海床航线')+'迁往'+dest.name+'。',dest);
                }
            }
            for (const country of countries) if (country.year<=now) {
                country.pop=country.area=country.food=country.need=country.imports=country.exports=0;
                country.composition=D.species.map(()=>0);
                for (const id of country.cities) {
                    const c=cities[id];
                    if (c.year>now) continue;
                    c.need=c.pop=Math.min(desired[id],c.capacity,c.food+c.imports-c.exports);
                    const groups=residents[id]=shares(residents[id],c.pop,c.civ);
                    const cultures=[];
                    c.composition.fill(0);
                    for (let j=0;j<groups.length;j++) if(groups[j]) {
                        c.composition[owners[j]]+=groups[j];
                        cultures.push([j,groups[j]]);
                    }
                    c.species=majority(c.composition);
                    addResidents(country.composition,c.composition);
                    c.timeline.push({year:now,cultures,pop:c.pop,species:c.species,composition:c.composition.slice(),country:c.country,food:c.food,need:c.need,capacity:c.capacity,
                        domes:c.domes,imports:c.imports,exports:c.exports,arrivals:c.arrivals,departures:c.departures,
                        output:c.output,oreImports:c.oreImports,oreExports:c.oreExports,losses:c.losses});
                    for (const key of ['pop','area','food','need','imports','exports']) country[key]+=c[key];
                }
                country.species=majority(country.composition);
                country.timeline.push({year:now,pop:country.pop,species:country.species,composition:country.composition,area:country.area,food:country.food,
                    imports:country.imports,exports:country.exports});
            }
        }
        D.events=events;
        D.pop=countries.reduce((v: any,c: any)=>v+c.pop,0);
        D.composition=D.species.map(()=>0);
        for(const nation of countries)addResidents(D.composition,nation.composition);
        D.area=countries.reduce((v: any,c: any)=>v+c.area,0);
    }

    function build(world: any,kind: any) {
        if (kind!=='cave' && kind!=='seabed') throw Error('未知的独立地图');
        const {cfg}=world;
        const seed=(cfg.seed ^ Math.imul(cfg.magic.seed,0x9e3779b1) ^ (kind==='cave'?0x63766531:0x73656132))|0;
        const rnd=G.Noise.mulberry32(seed);
        const {D,cos,grade}=ground(world,kind,seed);
        D.year=cfg.endYear;
        D.species=G.HumanRules.species(cfg,kind);
        chooseCities(D,cos,grade,rnd,cfg.magic.aquatic===true);
        const {graph,land}=network(D,cos,cfg.radius);
        const bases=settle(D,graph,land,rnd,cfg);
        history(D,bases,rnd);
        districts(D,graph);
        return D;
    }

    G.DeepAtlas={build};
})(globalThis);
