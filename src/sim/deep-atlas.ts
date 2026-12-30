/* 地下与海底共用自然底座和有限矿床。先按可达聚落划矿权，各层再独立推演。 */
type DeepMonumentChange={year:number;state:'ruin'|'lost'|'whole'};
interface DeepLandmark {
    changes?:DeepMonumentChange[];
    index:number; proto:string; name:string; x:number; y:number; year:number;
    category:string; magic:boolean; condition:string; desc:string; city?:number; cells?:number[];
}
(function (G: any) {
    'use strict';
    type Kind = 'cave' | 'seabed';
    interface GroundWorld {
        P: GeologyWorld['P'] & { plate: ArrayLike<number>; crust: ArrayLike<number> };
        K: { cW: number; cH: number; curU: ArrayLike<number>; curV: ArrayLike<number> };
        Hy: Required<Pick<GeologyWorld['Hy'], 'lake' | 'q' | 'qth'>> & GeologyWorld['Hy'];
        Cl: GeologyWorld['Cl'];
        cfg: GeoConfig;
        Geo?: GeoWorldData;
        M?: { tree?:{x:number;y:number;radius:number}; surface?: { zone: ArrayLike<number>; strength: ArrayLike<number> } };
        _soloBackup?: { scurrent?: Array<Array<ArrayLike<number>>> };
    }
    interface CaveFields {
        W: number;
        terrain: Uint8Array;
        height: Int16Array;
        water: Uint8Array;
        food: Uint8Array;
        heat: Uint8Array;
        ore: Uint8Array;
        flow: Uint8Array;
        down?: Int32Array;
    }
    const tau=2*Math.PI, clamp=(v: number,a: number,b: number)=>Math.max(a,Math.min(b,v));
    const pct=(v: number)=>Math.round(clamp(v,0,100));
    const charts: Record<Kind, [string, string, boolean?][]> = {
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
    function neighbors(i: number,W: number,N: number,visit: (cell: number) => void) {
        const x=i%W;
        visit(x?i-1:i+W-1);
        visit(x===W-1?i-W+1:i+1);
        if (i>=W) visit(i-W);
        if (i<N-W) visit(i+W);
    }
    // 泉口、矿头落在深域格的任意角落都应保留。聚合取最强点，避免把降采样误当成水源叠加。
    function caveSources(geo: GeoWorldData, width: number, f: number) {
        const { springs, deposits } = geo;
        const outlets = new Map<number, number>(), veins = new Map<number, number>();
        const project = (cell: number) => Math.floor(cell / (width * f)) * (width / f) + Math.floor((cell % width) / f);
        for (let k = 0; k < springs.count; k++) {
            const i = project(springs.cell[k]);
            outlets.set(i, Math.max(outlets.get(i) ?? 0, springs.flow[k]));
        }
        for (let k = 0; k < deposits.count; k++) {
            const key = Geology.resources[deposits.resource[k]];
            if (key !== 'precious' && key !== 'mana' && key !== 'tin' && key !== 'copper' && key !== 'iron') continue;
            const i = project(deposits.headCell[k]);
            veins.set(i, Math.max(veins.get(i) ?? 0, deposits.grade[k]));
        }
        return { outlets, veins };
    }
    function ground(world: GroundWorld,kind: Kind,seed: number) {
        const {P,Hy,K,Cl,M,cfg}=world, cave=kind==='cave';
        const f=P.W>1632?4:2, W=P.W/f,H=P.H/f,N=W*H;
        const geo = cfg.geoV !== 1 && world.Geo && world.Geo.geoV >= 2 ? world.Geo : null;
        const sources = geo && cave ? caveSources(geo, P.W, f) : null;
        const karst = sources ? new Uint8Array(N) : null;
        const currents = geo && world._soloBackup?.scurrent?.[0];
        const curU = currents?.[2] ?? K.curU, curV = currents?.[3] ?? K.curV;
        const legend=charts[kind].map(([name,color,passable=true],id)=>({id,name,color,passable}));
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
                const n=(scale: number,off: number): number=>noise(ax*scale*size+off,s*scale*size,az*scale*size);
                let sum=0,lo=Infinity,hi=-Infinity,ocean=0,runoff=0,lake=0,eye=false,temp=0,rain=0;
                let limestone=0, fracture=0, basalt=0, mountain=0, sink=false, production=0;
                for (let dy=0;dy<f;dy++) for (let dx=0;dx<f;dx++) {
                    const j=(y*f+dy)*P.W+x*f+dx, z=P.elev[j];
                    lake+=Number(!!Hy.lake[j]);
                    runoff=Math.max(runoff,Hy.q[j]);
                    rain+=Cl.Pann[j]; temp+=Cl.Tann[j];
                    if (M?.surface?.zone[j]===1 && M.surface.strength[j]>105) eye=true;
                    if (geo && cave && z>0 && !Hy.lake[j]) {
                        const rock=geo.surface.rockDisplay[j]&15;
                        if (rock===6) {
                            limestone++;
                            if ((geo.surface.coastAndAquifer[j]&15)===4) fracture++;
                            if (Hy.down?.[j]===-1 || (Hy.filled?.[j] ?? z)>z+15) sink=true;
                        } else if (rock===4) basalt++;
                        else if (rock===3) mountain++;
                    }
                    if (geo ? geo.surface.marineClass[j] : z<=0 && !Hy.lake[j]) {
                        ocean++;
                        if (geo) production+=geo.surface.marineClass[j]>>4;
                    }
                    else if (!cave) continue;
                    sum+=z; lo=Math.min(lo,z); hi=Math.max(hi,z);
                }
                const px=x*f+(f>>1), py=y*f+(f>>1), center=py*P.W+px;
                if (!cave && (ocean<f*f/2 || P.elev[center]>0 || Hy.lake[center] || (geo && !geo.surface.marineClass[center]))) continue;
                const ci=Math.floor(py*K.cH/P.H)*K.cW+Math.floor(px*K.cW/P.W);
                const g=Math.floor(py*P.cH/P.H)*P.cW+Math.floor(px*P.cW/P.W);
                const tectonic=Number(P.plate[g]!==P.plate[g+((g+1)%P.cW===0?1-P.cW:1)] ||
                    P.plate[g]!==P.plate[g+(g+P.cW<P.plate.length?P.cW:-P.cW)]);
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
                    if (geo && sources && karst) {
                        const spring=sources.outlets.get(i) ?? 0;
                        const recharge=geo.coarse.gwRecharge[g]/255;
                        // 只提高局地入渗指数；洞网照旧按高程填洼汇流，绝不回写地表流量。
                        if (limestone && (spring || sink || (fracture && recharge>.08))) {
                            const wet=Math.max(recharge, spring/255, sink ? .55 : 0);
                            if (spring || sink || fracture>=f*f/4 || fissure<.19+wet*.17) {
                                karst[i]=spring || sink ? 2 : 1;
                                water[i]=pct(Math.max(seep, 54+46*wet));
                                terrain[i]=limestone>=f*f/2 || spring || sink ? 1 : 3;
                                continue;
                            }
                        }
                        // 以连续褶皱场的窄等值带串起熔岩管，富矿头即使偏离格心也可开窗。
                        if (basalt && fissure<.12+.24*basalt/(f*f)) {
                            terrain[i]=6;
                            heat[i]=Math.max(77,thermal);
                            water[i]=pct(seep*.38);
                            continue;
                        }
                        const oreHead=sources.veins.get(i) ?? 0;
                        const {precious,mana,tin,copper,iron}=geo.coarse.res;
                        const richness=Math.max(oreHead,precious[g],mana[g],tin[g],copper[g],iron[g]);
                        if (mountain && richness>=128 && (oreHead>=128 || Math.abs(veins)<.13+richness/1024)) {
                            terrain[i]=8;
                            ore[i]=pct(60+richness*40/255);
                            water[i]=seep;
                            continue;
                        }
                    }
                    if (porosity<-.06 && !(fissure<.11 && porosity>-.48)) {
                        cellArea[i]=0;
                        continue;
                    }
                    terrain[i]=porosity<.05?3:porosity>.32?1:2;
                    water[i]=seep;
                } else {
                    const depth=-z, current=Math.hypot(curU[ci],curV[ci]);
                    const light=clamp(1-depth/680,0,1);
                    height[i]=Math.min(-1,Math.round(z));
                    flow[i]=pct(current*215+8+12*fold+8*grain);
                    water[i]=pct(58+20*broad+15*veins-22*rugged+18*light);
                    if (geo) {
                        // C5 低四位已包含最冷月、冰封、河口浑浊度和魔法海域；高四位为生产力。
                        const eco=geo.surface.marineClass[center]&15, prod=production/(15*ocean);
                        const sun=clamp(1+P.elev[center]/100,0,1);
                        const reef=eco===3 && sun>=.4 && Cl.Tann[center]>20 && (Hy.plume?.[center] ?? 0)<.18;
                        const kelp=eco===4 && sun>.15 && prod>.08;
                        const ridge=(((P.tectonic?.[g] ?? 0)>>4)&3)===2;
                        const vent=eco===6 || (ridge && depth>350 && thermal>42);
                        if (vent) heat[i]=Math.max(80, thermal);
                        food[i]=pct(8+prod*59+sun*18+(reef || kelp ? 17 : 0)+(vent ? 41 : 0)-flow[i]*.08);
                        terrain[i]=eye || eco===7 ? 8 : vent ? 5 : reef ? 3 : kelp ? 6 :
                            depth>5850 || hi-lo>2010 ? 4 : flow[i]>76 ? 8 : mineral>64 ? 7 : depth<1050 ? 1 : 2;
                        continue;
                    }
                    const reef=Number(light>.21 && temp/(f*f)>14 && fold>-.24);
                    food[i]=pct(12+light*48+20*reef+13*veins+12*broad+thermal*.25+water[i]*.1-flow[i]*.13);
                    terrain[i]=depth>5850 || hi-lo>2010 ? 4 : eye || flow[i]>76 ? 8 :
                        thermal>70 ? 5 : reef ? 3 : light>.15 && food[i]>48 ? 6 : mineral>64 ? 7 :
                        depth<1050 ? 1 : 2;
                }
            }
        }
        const D: any={kind,seed,W,H,f,legend,terrain,height,water,food,ore,heat,flow,cellArea,cellKm};
        if (cave) groundwater(D,karst);
        else {
            // 稍密于聚落格的地表实测高程，保留狭窄海湾。内陆湖不连通外海。
            const coast=D.topography=new Int16Array(4*N);
            for (let y=0;y<2*H;y++) for (let x=0;x<2*W;x++) {
                const i=Math.floor((y+.5)*f/2)*P.W+Math.floor((x+.5)*f/2), z=P.elev[i];
                coast[y*2*W+x]=z>0 || Hy.lake[i] || (geo && !geo.surface.marineClass[i]) ? Math.max(1,Math.round(z)) : Math.min(-1,Math.round(z));
            }
        }
        return {D,cos,grade};
    }

    // 每片隔绝洞网都有自己的汇水终点。由低到高填洼，再反向沿真实洞道累计流量。
    function groundwater(D: CaveFields, karst: Uint8Array | null) {
        const {W,terrain,height,water,food,heat,ore,flow}=D,N=terrain.length;
        const down=new Int32Array(N).fill(-1), seen=new Uint8Array(N), order=new Int32Array(N);
        const cost=new Float64Array(N).fill(Infinity);
        const pond=new Int16Array(N), q=new Float32Array(N), heap=new G.HistoryRegions.Heap(1024);
        for (let i=0;i<N;i++) {
            if (seen[i] || !terrain[i]) continue;
            let low=i,n=1;
            seen[i]=1; order[0]=i;
            for (let k=0;k<n;k++) {
                const j=order[k];
                if (height[j]<height[low]) low=j;
                let bottom=true;
                neighbors(j,W,N,(a)=>{
                    if (!terrain[a]) return;
                    if (height[a]<height[j]) bottom=false;
                    if (!seen[a]) { seen[a]=1; order[n++]=a; }
                });
                if (bottom && height[j]<-1050 && water[j]>46 && (heat[j]>54 || ore[j]>61)) {
                    heap.push(j,cost[j]=height[j]);
                }
            }
            if (!Number.isFinite(cost[low])) heap.push(low,cost[low]=height[low]);
        }
        let count=0;
        while (heap.n) {
            const i=heap.pop();
            if (seen[i]===2) continue;
            seen[i]=2;
            order[count++]=i;
            q[i]=.01+water[i]/100+(karst?.[i]===2?10:0);
            // 整数部为溢流高程，等水位洼地优先接向近处谷线，避免按堆的同值出队顺序绕行。
            const level=Math.floor(cost[i]);
            pond[i]=level-height[i];
            neighbors(i,W,N,(j)=>{
                if (seen[j]!==1) return;
                const turn=down[i]!==-1 && (down[i]%W===i%W)!==(j%W===i%W);
                const step=(1+.35*Number(turn)+Math.min(1,Math.abs(height[i]-height[j])/280))/(4*N);
                const next=Math.max(level,height[j])===level ? cost[i]+step : height[j];
                if(next>=cost[j])return;
                cost[j]=next;
                down[j]=i;
                heap.push(j,next);
            });
        }
        for (let k=count-1;k>=0;k--) {
            const i=order[k], j=down[i];
            if (j>=0) q[j]+=q[i];
            flow[i]=pct(21*Math.log1p(q[i]));
            water[i]=pct(water[i]*.65+flow[i]*.62);
            // 熔岩管和晶脉内仍然汇流；水量记在 flow，主地貌保留热源与矿脉。
            if (karst && (terrain[i]===6 || terrain[i]===8)) continue;
            if (karst?.[i]===2) terrain[i]=4;
            // 裂隙含水层会继续下渗，只有封闭最低点可以形成岩湖。
            else if ((!karst?.[i] && pond[i]>150 && water[i]>51 && q[i]>3) || (j<0 && q[i]>10)) terrain[i]=5;
            else if (q[i]>=18 || (karst?.[i] && q[i]>=10)) terrain[i]=4;
        }
        // 泉口与支流一旦出露，就沿同一条下游链汇入湖泊或主干。矿层与热廊允许潜流。
        for (let k=count-1;k>=0;k--) {
            const i=order[k],j=down[i];
            if (terrain[i]!==4 || j<0 || terrain[j]===5 || terrain[j]===6 || terrain[j]===8) continue;
            terrain[j]=4;
        }
        for (let k=0;k<count;k++) {
            const i=order[k];
            let bank=false;
            neighbors(i,W,N,(j)=>{ if (terrain[j]===4 || terrain[j]===5) bank=true; });
            if (bank) water[i]=pct(water[i]+22);
            food[i]=pct(water[i]*.74+heat[i]*.28+14*Number(bank)+(terrain[i]===1?12:0)-ore[i]*.11);
            if (!karst?.[i] && (terrain[i]===1 || terrain[i]===2))
                terrain[i]=heat[i]>71?6:ore[i]>64?8:food[i]>60?7:terrain[i];
        }
        D.down=down;
    }

    type DeepOrigins = {
        sample(founder: number, cell: number): {id: string; label: string; settles: boolean; canFound: boolean; faith?: string} | undefined;
        available(index: number, cell: number): CultureLibraryInput[];
    };
    interface DeepCultureLib extends CultureLibraryInput {
        mode?: string;
        label?: string;
        x?: { gov?: { politics?: unknown } };
        t?: {
            monarchy?: string[];
            empire?: string[];
            republic?: string[];
            cityRepublic?: string[];
            nomadic?: string[];
            chiefdom?: string[];
            league?: string[];
            theocracy?: string[];
        };
    }
    type DeepNameDrawer = (lib: DeepCultureLib, key: string, suffixHint?: string) => string;
    const DEEP_POLITY_END = /(王国|王朝|帝国|公国|侯国|伯国|亲王国|共和国|城邦|酋邦|联盟|邦联|汗国|教国|苏丹国|埃米尔国|大君国|神权国|同盟|领|部|藩国|总督区|国)$/;
    function pickDeepTitle(lib: DeepCultureLib, civ: { style?: string; religion?: string }, count: number, roll: number): string {
        const t = lib.t || {};
        const pick = (arr: readonly string[] | undefined) => (arr && arr.length ? arr[Math.floor(roll * arr.length) % arr.length] : '');
        const xt = (k: string): string | null => (G.CultureExt?.extraTitle ? G.CultureExt.extraTitle(lib, k) : null);
        const duchy = xt('duchy') || (t.monarchy || []).find((x: string) => /公国|侯国|伯国|藩国/.test(x)) || '';
        const style = civ.style || '';
        if (style === 'temple' && civ.religion && civ.religion !== '无宗教') {
            const theo = pick(t.theocracy) || xt('theocracy');
            if (theo) return theo;
        }
        if (style === 'mercantile') {
            if (count <= 2) return pick(t.cityRepublic) || xt('city') || pick(t.republic) || pick(t.monarchy) || '城邦';
            return pick(t.republic) || pick(t.cityRepublic) || pick(t.monarchy) || '共和国';
        }
        if (style === 'tribal') {
            if (count <= 2) return pick(t.chiefdom) || pick(t.league) || pick(t.nomadic) || pick(t.monarchy) || '酋邦';
            return pick(t.league) || pick(t.nomadic) || pick(t.monarchy) || '部族邦联';
        }
        if (count <= 1) return pick(t.cityRepublic) || duchy || pick(t.chiefdom) || pick(t.monarchy) || '城邦';
        if (count <= 3) return duchy || pick(t.monarchy) || '王国';
        if (count >= 7) return pick(t.empire) || pick(t.monarchy) || '帝国';
        return pick(t.monarchy) || '王国';
    }
    function makeDeepStateName(
        lib: DeepCultureLib,
        civ: { style?: string; religion?: string },
        count: number,
        roll: number,
        drawState: DeepNameDrawer,
        usedFull: Set<string>,
        fallbackBase: string
    ): string {
        const title = pickDeepTitle(lib, civ, count, roll);
        const compose = (base: string) => {
            const clean = base.replace(/文明$/, '').trim() || fallbackBase;
            return DEEP_POLITY_END.test(clean) ? clean : clean + title;
        };
        for (let attempt = 0; attempt < 8; attempt++) {
            const candidate = compose(drawState(lib, 'states'));
            if (!usedFull.has(candidate) && !candidate.endsWith('文明')) {
                usedFull.add(candidate);
                return candidate;
            }
        }
        let fallback = compose(fallbackBase);
        let n = 2;
        while (usedFull.has(fallback) || fallback.endsWith('文明')) fallback = compose(fallbackBase) + n++;
        usedFull.add(fallback);
        return fallback;
    }
    function chooseCities(D: any,cos: any,grade: any,rnd: any,aquatic: boolean,origins: DeepOrigins) {
        const {W,terrain,legend,water,food,heat,ore,height,flow}=D, cave=D.kind==='cave';
        if(!D.species.length){D.cities=[];return;}
        const founded=D.species.map(()=>0);
        const bins=new Map(), width=Math.max(4,Math.floor(W/52));
        let fertileArea=0;
        for (let i=0;i<terrain.length;i++) {
            const tile=terrain[i], y=Math.floor(i/W), x=i%W;
            if (!legend[tile].passable || cos[y]<.23 || grade[i]>92) continue;
            if (cave ? tile===3 || tile===4 || water[i]<15 : height[i]<-4550 || flow[i]>63) continue;
            let near=0,bank=false;
            neighbors(i,W,terrain.length,(j: any): any=>{
                if (legend[terrain[j]].passable) near++;
                if (cave && (terrain[j]===4 || terrain[j]===5)) bank=true;
            });
            if (near<2 || food[i]<16) continue;
            fertileArea+=D.cellArea[i]*food[i]/100;
            const score=food[i]*.45+ore[i]*.29+water[i]*.14+heat[i]*.11-15*grade[i]/100+
                near*3+8*Number(bank)+16*rnd()+(cave?0:9*Number(height[i]>-1000));
            const bin=Math.floor(y/width)*W+Math.floor(x/width);
            if (!bins.has(bin) || bins.get(bin).score<score) bins.set(bin,{i,x,y,score,bank});
        }
        const sites=[...bins.values()].sort((a,b)=>b.score-a.score), cities: any[]=[];
        // 用实际可定居格的产能折算聚落数，山体、深沟和未探索区域不提供建设名额。
        const target=2+Math.round(288*fertileArea/(fertileArea+15000000));
        // 保留既有随机流步进，保证聚落坐标、疆域与栅格摘要稳定；具体城名在 settle 中随所属文明文化库生成。
        void Math.floor(rnd()*400);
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
            const social=origins.sample(founder,i);
            if (social && !social.settles) continue;
            founded[founder]++;
            const id=cities.length, name='';
            const native=!!(!cave && aquatic && (terrain[i]===3 || G.Noise.mulberry32(D.seed^i)()<.34));
            const type=cave ? bank?'河岸洞市':terrain[i]===6?'热泉洞城':ore[i]>55?'矿道关城':terrain[i]===7?'菌田院落':'岩台洞城' :
                native ? terrain[i]===3?'珊瑚街市':'开放礁城' : terrain[i]===5?'热泉工坊':height[i]<-1650?'深海穹堡':'多穹顶港城';
            cities.push({id,x,y,name,type,seed:Math.floor(rnd()*4294967296),country:0,capital:false,
                founder,species:founder,composition:D.species.map(()=>0),temperature,...(social && {social}),
                aquatic:native,domes:0,pop:0,heat:heat[i],ore:ore[i],timeline:[]});
        }
        D.cities=cities;
    }

    // 同时从所有城址按实际通行代价扩散。两片可达区第一次接壤的位置给出一条候选商路。
    function network(D: any,cos: Float64Array,radius: number) {
        const {W,terrain,legend,height,flow,cellKm,cities}=D,N=terrain.length;
        const seat=new Uint16Array(N), parent=new Int32Array(N).fill(-1);
        const dist=new Float64Array(N).fill(Infinity), heap=new G.HistoryRegions.Heap(4096);
        const cave=D.kind==='cave', reach=clamp(.35*radius,1250,2600);
        for (const c of cities) {
            const i=c.y*W+c.x;
            seat[i]=c.id+1; dist[i]=0; heap.push(i,0);
        }
        const length=(i: number,j: number)=>cellKm*(Math.abs(i-j)===W ? 1 : Math.max(.08,cos[Math.floor(i/W)]));
        const effort=(i: number): number=>cave ? terrain[i]===3 ? .54:terrain[i]===4 ? .29:0 : flow[i]*.008;
        const cost=(i: number,j: number)=>length(i,j)*(1+.5*(effort(i)+effort(j)))+.048*Math.abs(height[i]-height[j]);
        while (heap.n) {
            const i=heap.pop();
            if (heap.top>dist[i]) continue;
            neighbors(i,W,N,(j:number):void=>{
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
            neighbors(i,W,N,(j:number):void=>{
                const b=seat[j]-1;
                if (b<=a) return;
                const key=a*cities.length+b, d=dist[i]+dist[j]+cost(i,j);
                if (d<reach*1.67 && (!links.has(key) || links.get(key).d>d)) links.set(key,{a,b,i,j,d});
            });
        }
        function chain(i: number) {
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

    function settle(D: any,graph: number[][],land: Basin[],rnd: ()=>number,origins: DeepOrigins, rights?: Mine[][]) {
        const {cities,W}=D, cave=D.kind==='cave', countries=[];
        const bases:Base[]=cities.map((c: any): Base=>{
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
            // 未启用物资库的独立模拟以抽象的口粮和矿份计，其余按矿床和物品实物结算。
            const mines=rights?.[c.id];
            return {harvest,housing,domes,phase:rnd()*tau,subsistence:mines?Math.round(750*extent):0,
                fertility:crops/100,area:l.weight,work:0,commercial:0,foodPrice:mines?0:1,orePrice:mines?0:6,source:goods,
                estimate:mines?0:Math.round(180+mine*extent*28),mines:mines??[],sites:new Set(mines?.map(m=>m.index)).size};
        });
        const order=cities.slice().sort((a: Site,b: Site)=>bases[b.id].harvest-bases[a.id].harvest);
        const builtin=new Set(G.CULTURE_LIBRARIES.map((l: CultureLibraryInput)=>l.id));
        const cityDraw: DeepNameDrawer=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x5c17b));
        const stateDraw: DeepNameDrawer=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x4d3a9));
        const civDraw: DeepNameDrawer=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x2b7e5));
        const provDraw: DeepNameDrawer=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x6f19c));
        const regionDraw: DeepNameDrawer=G.NameGen.drawer(new Set(),G.Noise.mulberry32(D.seed^0x714e3));
        const usedStates=new Set<string>();
        const bySpecies=D.species.map(()=>[]);
        const libOfCulture=new WeakMap<object, DeepCultureLib>();
        const languages=new Set<string>(), namesUsed=new Set<string>();
        const words=G.Noise.mulberry32(D.seed^0xa83f), languageDraw=G.NameGen.drawer(new Set(),words);
        const faiths=new Map<string,string>();
        for (const c of order) if (!c.country && c.social?.canFound !== false) {
            const id=countries.length+1, limit=3+Math.floor(6*rnd());
            const titleRoll=rnd();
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
            country.titleRoll=titleRoll;
            countries.push(country);
        }
        // 余下的客居城市沿已建立的通路归入最近的政权，不可成为新国家的首都。
        const frontier=order.filter((c: {country: number}) => c.country);
        for (let i=0;i<frontier.length;i++) {
            const c=frontier[i];
            for (const j of graph[c.id]) {
                if (cities[j].country) continue;
                cities[j].country=c.country;
                countries[c.country-1].cities.push(j);
                frontier.push(cities[j]);
            }
        }
        for(const country of countries) {
            // 同一个国家可以有多个种族定居，各自形成自己的文明。移民不改换出身。
            const local=new Map();
            let capitalLib: DeepCultureLib | null=null;
            for (const cityId of country.cities) {
                const city=cities[cityId], s=city.founder;
                const rule=city.social;
                const key=JSON.stringify([s,rule?.id,rule?.label,rule?.faith,rule?.canFound]);
                if (!local.has(key)) {
                    const libraryId=rule && rule.id!=='*' ? rule.id : undefined;
                    const lib: DeepCultureLib=G.NameGen.draftLibrary({id:city.id,libraryId,subsistence:cave?'highland':'maritime'},origins.available(s,city.y*D.W+city.x),D.seed);
                    const custom=lib.mode==='custom' || !builtin.has(lib.id);
                    const name=G.NameGen.shortDraw(civDraw,lib,'states',4)+'文明';
                    const language=G.NameGen.languageName(lib,languageDraw,languages,words);
                    const faith=rule?.faith==='none'?null:D.faiths.find((r:{id:string})=>r.id===rule?.faith)
                        ?? D.faiths[Math.floor(words()*D.faiths.length)];
                    if(faith && !faiths.has(faith.id)){
                        const title=G.ReligionLibrary.nameFor(faith,namesUsed,Math.floor(words()*12),()=>G.NameGen.shortDraw(regionDraw,lib,'regions',3),words);
                        namesUsed.add(title);faiths.set(faith.id,title);
                    }
                    const religion=faith?faiths.get(faith.id):'无宗教';
                    const culture={name,language,religion,faithId:faith?.id,family:G.CultureExt.famOfLib(lib),style:G.CultureExt.ext(lib).gov.style,politics:lib.x?.gov?.politics,species:D.species[s].id,libraryId:lib.id,library:lib.label,origin:city.id,custom,...(rule && {social:rule})};
                    libOfCulture.set(culture,lib);
                    bySpecies[s].push(culture);
                    local.set(key,{lib,culture});
                }
                const {lib,culture}=local.get(key);
                city.name=cityDraw(lib,'cities');
                city.civ=culture;
                if(cityId===country.capital) capitalLib=lib;
            }
            const capCity=cities[country.capital];
            const capCulture=capCity.civ;
            country.name=capitalLib
                ? makeDeepStateName(capitalLib,capCulture,country.cities.length,country.titleRoll,stateDraw,usedStates,capCity.name)
                : capCity.name+'国';
            delete country.titleRoll;
        }
        // 按种族连续排列文明编号，迁徙的累计取整与原有种族统计一致。
        D.cultures=bySpecies.flat();
        const cultureLibs: DeepCultureLib[]=D.cultures.map((c: object)=>libOfCulture.get(c)!);
        D.cultures.forEach((c: {id: number}, id: number) => c.id = id);
        for(const c of cities) c.civ=c.civ?.id ?? 0;
        for(const country of countries) country.civ=cities[country.capital].civ;
        D.countries=countries;
        return {bases,cultureLibs,stateDraw,provDraw,usedStates};
    }

    // 以接壤的聚落腹地划省，先有省治，再沿已开通的同国通路归并。
    // 同步记录各省在每一结算年实际管辖的面积和人口。
    function districts(D: any,graph: number[][],cultureLibs: readonly DeepCultureLib[],provDraw: DeepNameDrawer) {
        const {cities,countries}=D, provinces: any=D.provinces=[];
        for (const nation of countries) {
            nation.provinces=[];
            const limit=Math.min(3, Math.ceil(nation.cities.length/2));
            for (const id of nation.cities) {
                const c=cities[id];
                if (c.province) continue;
                const p: any={id:provinces.length+1,name:'',country:c.country,civ:c.civ,capital:id,cities:[id],year:c.year,pop:0,area:0,timeline:[]};
                provinces.push(p); nation.provinces.push(p.id);
                c.province=p.id;
                for (const j of graph[id]) {
                    if (p.cities.length>=limit) break;
                    if (cities[j].province || cities[j].country!==p.country) continue;
                    cities[j].province=p.id;
                    p.cities.push(j);
                }
                // 省治取最早建立的城，省份出现时不会指向尚未建成的地点。
                p.capital=p.cities.reduce((i:number,j:number)=>cities[i].year<=cities[j].year?i:j);
                p.year=cities[p.capital].year;
                const seatLib=cultureLibs[cities[p.capital].civ];
                p.name=seatLib ? provDraw(seatLib,'provinces') : cities[p.capital].name+'省';
                p.origin=p.country;
            }
        }
        D.province=Uint16Array.from(D.seat,(n: number)=>n?cities[n-1].province:0);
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
    const technology:Record<string,number>={writing:2,coin:3,law:3,academy:4,print:5,gunpowder:5,enlight:6};
    function history(
        world: DeepWorld, D: any,
        bases: Base[],
        rnd: ()=>number,
        graph:number[][],
        naming: { cultureLibs: readonly DeepCultureLib[]; stateDraw: DeepNameDrawer; provDraw: DeepNameDrawer; usedStates: Set<string> }
    ) {
        const {cfg}=world, economicYear=economy(world,D,bases);
        const {cities,countries,roads,year}=D, cave=D.kind==='cave';
        const events: {year:number;city:number;type:string;text:string;other?:number;campaign?:string}[]=[];
        const steps=Math.ceil((year-1)/10), date=(k:number)=>1+Math.round((year-1)*k/Math.max(1,steps));
        const add=(year:number,c:{id:number},type:string,text:string,other?:{id:number})=>events.push({year,city:c.id,type,text,...(other?{other:other.id}:{})});
        for (const state of countries) {
            const start=state.id===1?0:Math.floor(steps*.53*rnd());
            state.year=date(start);
            state.cities.forEach((id: number,n: number)=>cities[id].year=date(Math.min(steps,start+n*2)));
        }
        districts(D,graph,naming.cultureLibs,naming.provDraw);
        for (const r of roads)
            r.year=Math.max(cities[r.a].year,cities[r.b].year);
        const owners=D.cultures.map((c: {species:string}): number=>G.HumanRules.cultureSpecies(D.species,c));
        const residents=cities.map(()=>D.cultures.map(()=>0));
        for(const culture of D.cultures) culture.year=cities[culture.origin].year;
        const society=G.DeepHistory.create(D,cfg,naming.cultureLibs,owners,D.faiths);
        const access=new Int16Array(cities.length);
        const usedNames=naming.usedStates;
        const splitNameRnd=G.Noise.mulberry32(D.seed^0x39c5f);
        const desired=new Int32Array(cities.length), ties=new Map<number,boolean>();
        const alliances:{id:number;from:number;to:number|null;against:number;founders:number[];roster:[number,number,number|null][]}[]=[];
        D.alliances=alliances;
        for (let k=0;k<=steps;k++) {
            const now=date(k), elapsed=k<steps?date(k+1)-now:0;
            economicYear?.begin(now);
            const disputes: [number,number][]=[];
            if(k%8===0)ties.clear();
            for (const c of cities) if (c.year<=now) {
                const base=bases[c.id], growth=clamp(.52+(now-c.year)/510,.52,1);
                const first=now===c.year, shock=!first && rnd()<.058;
                const cycle=Math.sin(base.phase+.67*k);
                c.domes=base.domes?Math.max(1,Math.round(base.domes*growth)-(shock?Math.ceil(.42*base.domes):0)):0;
                c.capacity=c.domes?2400*c.domes:Math.round(base.housing*growth*(shock ? .74:1));
                const season=.79+.21*growth+.15*cycle;
                c.food=economicYear ? economicYear.harvest(c.id,now,elapsed,season*(shock ? .59:1))
                    : Math.max(1,Math.round(base.harvest*season*(shock ? .59:1)));
                c.source=base.source;
                const site=c.y*D.W+c.x;
                c.output=base.mines.length?extract(world.Geo!,base,now,elapsed,
                    first ? .56*Math.min(c.food,c.capacity):c.pop,D.water[site]/100,D.heat[site]/100):Math.round(base.estimate*growth);
                c.imports=c.exports=c.oreImports=c.oreExports=c.arrivals=c.departures=c.losses=0;
                desired[c.id]=first ? Math.floor(.56*Math.min(c.food,c.capacity)) :
                    Math.round(c.pop*(1.19+.03*cycle)+.06*c.capacity);
                if (first) {
                    residents[c.id][c.civ]=desired[c.id];
                    const state=countries[c.country-1];
                    add(now,c,'found',c.capital ? c.name+'依靠'+c.source+'定居，建立'+state.name+'。' :
                        state.name+'在'+c.name+'建立'+c.type+'，开辟'+c.source+'。');
                } else if (shock) {
                    const event=cave?'泉流改道，'+c.source+'减产':c.domes?'部分穹顶停用，尚可安置 '+c.capacity+' 人':'暖流偏离，'+c.source+'减产';
                    add(now,c,'shortage',c.name+event+'，当年本地粮源可供 '+c.food+' 人。');
                }
            }
            // 战前按本期已存在的人口、军粮和驻地征兵，战后再交易、迁徙和交接领土。
            society.begin(now,residents);
            const occupied=new Set<number>(),closed=new Set<object>();
            for(const road of roads)if(road.year<now){
                const a=cities[road.a], b=cities[road.b];
                const pair=Math.min(a.country,b.country)*65536+Math.max(a.country,b.country);
                if(a.country===b.country || occupied.has(a.country)||occupied.has(b.country)||ties.get(pair))continue;
                const contested=desired[a.id]>a.food||desired[b.id]>b.food;
                if(rnd()>=(contested ? .12 : .04))continue;
                const power=(c:{pop:number;country:number;food:number})=>Math.max(0,c.food-c.pop)*Math.sqrt(c.pop)*(countries[c.country-1].rule?.force??1)*(.6+.8*rnd());
                const [victor,loser]=power(a)>power(b)?[a,b]:[b,a];
                const src=countries[loser.country-1],dest=countries[victor.country-1];
                if(src.cities.some((j:number)=>cities[j].year>now))continue;
                const remaining=src.cities.filter((j:number)=>cities[j].province!==loser.province);
                if(remaining.length&&!remaining.some((j:number)=>cities[j].social?.canFound!==false))continue;
                const result=society.fight(now,road,victor,loser,ties);
                if(!result.battle&&result.status!=='won')continue;
                closed.add(road);occupied.add(src.id);occupied.add(dest.id);
                if(result.battle){
                    const stage=result.siege?'攻城':'交战';
                    const text=dest.name+'与'+src.name+'在'+loser.name+'附近'+stage+'，'+(result.status==='won'?'攻方取胜。':'守方守住阵地。');
                    events.push({year:now,city:loser.id,other:victor.id,type:'campaign',text,campaign:result.id});
                }
                if(result.status==='won')disputes.push([loser.id,victor.id]);
            }
            society.end(now,residents);
            for(const c of cities) if(c.year<=now) desired[c.id]=Math.max(1,desired[c.id]-c.losses);
            for (const r of roads) if (r.year<=now) {
                const a=cities[r.a], b=cities[r.b], foreign=a.country!==b.country;
                const pair=Math.min(a.country,b.country)*65536+Math.max(a.country,b.country);
                r.trade=0;
                if(closed.has(r))continue;
                if (foreign && !ties.has(pair)) {
                    const pact=rnd()<.57;
                    ties.set(pair,pact);
                    if (pact){
                        const founders=[a.country-1,b.country-1],until=k+8-k%8;
                        const to=until<=steps?date(until):null;
                        alliances.push({id:alliances.length,from:now,to,against:-1,founders,roster:founders.map(id=>[id,now,to])});
                        add(now,a,'alliance',countries[a.country-1].name+'与'+countries[b.country-1].name+
                            '约定互济，开通'+a.name+'至'+b.name+'的商路。',b);
                    }
                }
                type FoodBalance = {id:number;capacity:number;food:number;imports:number;exports:number};
                const supply=(c:FoodBalance):number=>c.food+c.imports-c.exports;
                const spare=(c:FoodBalance):number=>supply(c)-Math.min(c.capacity,desired[c.id]);
                const [from,to]=spare(a)>spare(b)?[a,b]:[b,a];
                const capacity=Math.round((foreign?ties.get(pair)?5600:2600:4800)/(1+r.km/950));
                const price=bases[from.id].foodPrice;
                const exchange=price?bases[to.id].orePrice/price:0;
                const surplus=economicYear?Math.min(spare(from),bases[from.id].commercial-from.exports):spare(from);
                const volume=Math.floor(Math.min(capacity,surplus,-spare(to),exchange*(to.output-to.oreExports)));
                if (volume>0) {
                    const ore=economicYear?volume/exchange:Math.ceil(volume/exchange);
                    from.exports+=volume; to.imports+=volume;
                    from.oreImports+=ore; to.oreExports+=ore;
                    r.trade=volume;
                    if (!r.shipments.length) add(now,from,'trade',from.name+'向'+to.name+'运送 '+volume+
                        ' 人年份口粮，换回 '+Number(ore.toFixed(2))+' 份矿产。',to);
                    r.shipments.push({year:now,from:from.id,to:to.id,food:volume,ore});
                }
                for (const c of [a,b]) {
                    const dest=c===a?b:a;
                    const excess=Math.min(c.pop-c.departures-c.losses,desired[c.id])-Math.min(c.capacity,supply(c));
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
            // 省份整体易主。结算前完成移交，让本年城、省、国共用同一条归属记录。
            const changed=new Set<number>();
            function moveProvince(id:number, target:number) {
                const p=D.provinces[id-1], src=countries[p.country-1], dest=countries[target-1];
                changed.add(src.id);changed.add(target);
                src.provinces=src.provinces.filter((v:number)=>v!==id);
                src.cities=src.cities.filter((v:number)=>cities[v].province!==id);
                p.country=target;
                dest.provinces.push(id);
                for(const j of p.cities){
                    society.withdraw(src.id-1,j+1,now);
                    cities[j].capital=false;
                    cities[j].country=target;
                    dest.cities.push(j);
                }
                if(!src.cities.length){
                    src.died=now;src.conqueror=target;
                    add(now,cities[p.capital],'fall',src.name+'失去最后一省，并入'+dest.name+'。');
                }else if(cities[src.capital].country!==src.id){
                    src.capital=src.cities.filter((j:number)=>cities[j].social?.canFound!==false && cities[j].year<=now)
                        .sort((a:number,b:number)=>cities[b].pop-cities[a].pop)[0];
                    cities[src.capital].capital=true;
                    add(now,cities[src.capital],'capital',src.name+'迁都至'+cities[src.capital].name+'。');
                }
            }
            for(const [a,b] of disputes){
                const loser=cities[a], victor=cities[b], src=countries[loser.country-1], dest=countries[victor.country-1];
                const p=D.provinces[loser.province-1];
                add(now,loser,'conquest',dest.name+'沿'+(cave?'洞道':'海路')+'夺取'+src.name+'的'+p.name+'。',victor);
                moveProvince(p.id,dest.id);
            }
            // 远离首都且难以自给的行省可以自立，尊重种族库的建国资格。
            for(const p of D.provinces){
                const n=countries[p.country-1], seat=cities[p.capital];
                if(changed.has(n.id)||n.provinces.length<2||cities[n.capital].province===p.id||
                   !n.rule||p.year+150>now||p.cities.some((j:number)=>cities[j].year>now)||
                   seat.social?.canFound===false||p.revolted)continue;
                const pressure=Number(p.origin!==n.id)+Number(seat.imports>0||seat.departures>0)+Number(seat.timeline.at(-1)?.control<35);
                if(!pressure||rnd()>=.011*pressure*n.rule.split)continue;
                const id=countries.length+1;
                const seatLib=naming.cultureLibs[seat.civ];
                const seatCiv=D.cultures[seat.civ];
                const name=seatLib
                    ? makeDeepStateName(seatLib,seatCiv,p.cities.length,splitNameRnd(),naming.stateDraw,usedNames,seat.name)
                    : seat.name+'国';
                if(!name)continue;
                usedNames.add(name);
                countries.push({id,name,parent:n.id,capital:seat.id,civ:seat.civ,cities:[],provinces:[],year:now,timeline:[],pop:0});
                p.revolted=true;
                moveProvince(p.id,id);
                seat.capital=true;
                add(now,seat,'split',p.name+'脱离'+n.name+'，以'+seat.name+'为都，建立'+name+'。');
            }
            for(const c of cities) if(c.year<=now) {
                const id=c.id;
                c.need=c.pop=Math.max(1,Math.min(desired[id]+c.losses,c.capacity,c.food+c.imports-c.exports)-c.losses);
                const groups=residents[id]=shares(residents[id],c.pop,c.civ);
                const cultures: [number,number][]=[];
                c.composition.fill(0);
                for (let j=0;j<groups.length;j++) if(groups[j]) {
                    c.composition[owners[j]]+=groups[j];
                    cultures.push([j,groups[j]]);
                }
                c.species=majority(c.composition);
                const dominant=cultures.reduce((a,b)=>a[1]>=b[1]?a:b)[0];
                c.timeline.push({year:now,cultures,dominant,pop:c.pop,species:c.species,composition:c.composition.slice(),
                    country:c.country,capital:c.capital,walls:Geology.maxStage(now)>=3&&(c.capital||c.pop>=24000),province:c.province,food:c.food,need:c.need,capacity:c.capacity,
                    domes:c.domes,imports:c.imports,exports:c.exports,arrivals:c.arrivals,departures:c.departures,
                    output:c.output,oreImports:c.oreImports,oreExports:c.oreExports,losses:c.losses});
            }
            for(const p of D.provinces) if(p.year<=now) {
                p.area=p.pop=0;
                p.composition=D.species.map(()=>0);
                for(const j of p.cities)if(cities[j].year<=now){
                    const c=cities[j];
                    p.area+=c.area;p.pop+=c.pop;addResidents(p.composition,c.composition);
                }
                p.species=majority(p.composition);
                p.timeline.push({year:now,country:p.country,pop:p.pop,area:p.area,species:p.species,composition:p.composition});
            }
            const stage=Geology.maxStage(now);
            for(const n of countries) if(n.year<=now && !n.died) {
                n.pop=n.area=n.food=n.need=n.imports=n.exports=0;
                n.composition=D.species.map(()=>0);
                let links=0, stress=0, water=0, mines=0, rivers=0, count=0;
                for (const id of n.cities) {
                    const c=cities[id];
                    if (c.year>now) continue;
                    count++;
                    addResidents(n.composition,c.composition);
                    for (const key of ['pop','area','food','need','imports','exports']) n[key]+=c[key];
                    links+=graph[id].filter(j=>cities[j].year<=now).length;
                    stress+=Number(c.departures+c.losses>0 || c.pop<c.capacity*.45);
                    water+=D.water[c.y*D.W+c.x]/100;
                    mines+=c.ore/100;
                    rivers+=Number(c.type==='河岸洞市');
                }
                n.species=majority(n.composition);
                const cap=cities[n.capital], civ=D.cultures[cap.civ];
                const prev=n.rule;
                if(!prev || changed.has(n.id) || k%4===0) {
                    const level=Math.min(stage,2+Math.floor(now/850));
                    n.rule=G.Institutions.choose({
                        stage:level,n:count,city:n.pop>=5000,loose:count===1,nomadic:false,rebel:!prev&&now>cap.year,
                        temple:civ.style==='temple' && civ.religion!=='无宗教',revolution:false,magic:false,mageRuler:false,
                        mountains:cave ? .68 : .12,coast:cave?0:1,pasture:0,river:rivers/count,water:water/count,
                        roads:Math.min(1,links/(count*4)),material:mines/count,stress:stress/count,
                        supply:Math.min(1,(n.food+n.imports-n.exports)/n.pop),cohesion:1-stress/(2*count),
                        family:civ.family,style:civ.style,politics:civ.politics,has:(tech:string)=>technology[tech]<=level
                    },prev);
                    if(prev && prev.name!==n.rule.name)add(now,cap,'reform',n.name+'由'+prev.name+'改行'+n.rule.name+'。');
                }
                // 首都沿本国已开通的道路传递政令；失联辖区不再按直线距离获得直辖收益。
                const queue:number[]=[n.capital];
                for(const id of n.cities)access[id]=-1;
                access[n.capital]=0;
                for(const id of queue)for(const j of graph[id]){
                    if(access[j]>=0||cities[j].country!==n.id||cities[j].year>now)continue;
                    access[j]=access[id]+1;
                    queue.push(j);
                }
                for(const id of n.cities) {
                    const c=cities[id];
                    if(c.year>now)continue;
                    const travel=access[id]<0 ? Infinity : access[id]/n.rule.reach;
                    const office=G.Institutions.jurisdiction(n.rule,travel,id===n.capital,c.imports+c.exports>0);
                    const frame=c.timeline.at(-1);
                    frame.control=pct(100*office.muster);
                    frame.autonomous=office.autonomous;
                }
                n.timeline.push({year:now,pop:n.pop,species:n.species,composition:n.composition,area:n.area,food:n.food,
                    imports:n.imports,exports:n.exports,capital:n.capital,count,rule:n.rule,stress:stress/count,system:n.rule.name,reason:n.rule.reason,clauses:n.rule.clauses});
            }
            society.sample(now);
        }
        // 以历年真实接壤关系配色，亡国仍有自己的历史颜色。
        const adjacency=countries.map(()=>new Set<number>());
        for(const r of roads){
            const a=cities[r.a].timeline,b=cities[r.b].timeline;
            for(let j=1;j<=Math.min(a.length,b.length);j++){
                const x=a.at(-j).country-1,y=b.at(-j).country-1;
                if(x!==y){adjacency[x].add(y);adjacency[y].add(x);}
            }
        }
        const order=countries.map((n:{id:number})=>n.id-1).sort((a:number,b:number)=>adjacency[b].size-adjacency[a].size||a-b);
        const palette=G.Render.assignCountryColors(adjacency,order);
        for(const n of countries){
            n.color='#'+palette[n.id-1].map((v:number)=>v.toString(16).padStart(2,'0')).join('');
            delete n.rule;
            if(n.died){n.pop=n.area=0;n.composition=D.species.map(()=>0);}
        }
        D.owner=Uint16Array.from(D.seat,(n:number)=>n?cities[n-1].country:0);
        D.events=events;
        for(const pact of alliances)for(const member of pact.roster){
            const end=countries[member[0]].died;
            if(end!=null&&(pact.to==null||pact.to>end))pact.to=end;
        }
        D.wonders=landmarks(world,D);
        events.sort((a,b)=>a.year-b.year);
        D.history=society.finish();
        delete D.alliances;
        D.pop=countries.reduce((v: number,c: {pop:number})=>v+c.pop,0);
        D.composition=D.species.map(()=>0);
        for(const nation of countries)addResidents(D.composition,nation.composition);
        D.area=countries.reduce((v: number,c: {area:number})=>v+c.area,0);
    }

    // 以实际聚落和可用通路确定矿权。仅开启的独立层参与；未开发地段仍归原层。
    type Layout = ReturnType<typeof prepare>;
    type DeepWorld = GroundWorld & {
        Hc?: {
            C:{lanes: readonly {id:string;kind:string;year:number;lines:readonly Float32Array[];forward?:number;reverse?:number}[]};
            Pol:{human:{economy:{trade?:TradeHistory}}};
        };
        cfg: GeoConfig & {
        endYear: number;
        magic: { enabled?: boolean; ancient?: string; intensity?: number; seed: number; aquatic?: boolean; cave?: boolean; seabed?: boolean };
        rolls?: { h?: number };
        resourceLibraries?: readonly ResourceItem[];
        speciesLibraries?: readonly ResourceSpecies[];
    } };
    type Basin = { area:number; weight:number; farms:number; mines:number };
    type Mine = { index:number; share:number; remaining:number; rate:number; item:ResourceItem };
    type Site = { id:number; x:number; y:number; heat:number; type:string; temperature:number };
    type Layer = {
        W:number; f:number; seed:number; kind:Kind; cities:Site[]; seat:Uint16Array;
        water:Uint8Array; heat:Uint8Array; height:Int16Array; terrain:Uint8Array;
    };
    const layouts = new WeakMap<GeoWorldData, Map<Kind, Layout>>();
    function claims(world:DeepWorld, layer:Layer, items:readonly ResourceItem[]) {
        const geo=world.Geo!;
        const d=geo.deposits, { seat, f, W, kind }=layer;
        const project=(cell:number)=>Math.floor(cell/(world.P.W*f))*W + Math.floor((cell%world.P.W)/f);
        const byId=new Map(items.map(item=>[item.id,item]));
        const lots:Mine[][]=layer.cities.map(()=>[]);
        const reserved=new Float64Array(d.count);
        const plan=ResourceRules.miningPlan(geo,items,'survey');
        const active=ResourceRules.miningPlan(geo,items);
        plan.products.forEach((rows,i)=>{
            // 冲积和风化露头只属于地表。地下可开采可达的埋藏矿脉，海床只能接触
            // 紧邻陆架的海岸矿体，深海噪声不是独立矿源。
            const depth=d.depthClass[i];
            if(!rows?.length || !active.shares[i] || !depth || d.origin[i]===1 || d.origin[i]===2)return;
            const cell=d.headCell[i];
            let owner=0;
            if(kind==='cave')owner=seat[project(cell)];
            else neighbors(cell,world.P.W,world.P.W*world.P.H,j=>{
                if(!owner && geo.surface.marineClass[j] && world.P.elev[j]>=-680)owner=seat[project(j)];
            });
            if(!owner)return;
            const share=kind==='cave'? .1+.1*depth:.1;
            reserved[i]=share;
            for (const {id,initial} of ResourceRules.depositLots(d,i,rows)) {
                const quantity=initial*share;
                lots[owner-1].push({index:i,share,remaining:quantity,rate:0,item:byId.get(id)!});
            }
        });
        return {lots,reserved};
    }
    function reserved(world:DeepWorld) {
        const {cfg,Geo}=world, magic=cfg.magic;
        if(!magic?.enabled || !(magic.cave || magic.seabed) || cfg.geoV===1 || !Geo?.regionSummary || !cfg.resourceLibraries?.length)return;
        const fractions=new Float64Array(Geo.deposits.count), all=new Map<Kind, Layout>();
        for(const kind of ['cave','seabed'] as const) if(magic[kind]) {
            const start=prepare(world,kind);
            all.set(kind,start);
            start.rights?.reserved.forEach((v,i)=>fractions[i]+=v);
        }
        // 预建的选址只消费一次，弱引用不随存档序列化。重开同种子重建，绝不回写地表储量。
        layouts.set(Geo,all);
        return fractions;
    }
    type Base = {
        harvest:number; housing:number; domes:number; phase:number; subsistence:number;
        fertility:number; area:number; work:number; commercial:number; foodPrice:number; orePrice:number; source:string;
        estimate:number; mines:Mine[]; sites:number;
    };
    // 各层按同一份资源库和同一批矿床投产，抽样生境直接取该城的热、水与食物潜力。
    function economy(world:DeepWorld, D:Layer, bases:Base[]) {
        const {cfg,Geo:geo}=world, items=cfg.resourceLibraries;
        if(!items || !geo?.regionSummary || cfg.geoV===1)return;
        const layer=D.kind, cave=layer==='cave', n=D.cities.length+1;
        const value=(sample:(i:number,c:Site)=>number)=>{
            const out=new Float32Array(n);
            for(const c of D.cities)out[c.id+1]=sample(c.y*D.W+c.x,c);
            return out;
        };
        const temp=value((_,c)=>c.temperature);
        const wet=value(i=>D.water[i]/100);
        const food=value((_,c)=>bases[c.id].fertility);
        const bank=value((_,c)=>Number(c.type==='河岸洞市'));
        const river=Uint16Array.from(bank,x=>x?4095:0);
        // 只选择本层模板。陆面的土壤、植被和灌溉不参与洞穴采集、海床捕捞。
        const dry=new Float32Array(n), mask=new Uint16Array(n);
        const summary:GeoRegionSummary={
            ...geo.regionSummary,regionCount:n-1,
            primevalForest:dry,pasturePotential:dry,arableSlopeShare:dry,openTerrainShare:dry,
            winterForage:dry,forestRegenRate:dry,irrigationRel:dry,floodplainShare:dry,
            growingSeasonMask:new Uint16Array(n).fill(4095),wetSeasonMask:mask,
            growingTemp:temp,coldestMonthT:temp,seasonalWaterBalance:dry,gddBase5:mask,
            iceMonthMask:mask,frostFreeMonths:new Uint8Array(n).fill(12),
            latitude:value((_,c)=>90-360*(c.y+.5)/D.W),elevation:value(i=>D.height[i]),
            sustainableGwYield:wet,gwWellAccess:wet,riverWetMask:river,riverAuxMask:new Uint8Array(n),
            marineFishPotential:cave?dry:food
        };
        const routes=new Set(cave?['cavern','underriver']:['seafloor','kelpbed']);
        const foods=items.flatMap(item=>{
            if(!item.needs.food || item.emergency?.food)return [];
            const sources=item.sources.filter(s=>routes.has(s.template));
            if(!sources.length)return [];
            const weight=item.needs.food/ResourceRules.needs.reduce((v,{id})=>v+(item.emergency?.[id]?0:item.needs[id]??0),0);
            return [{item:{...item,sources},weight}];
        });
        // 辖区按最短通路互斥划分，远处生境沿用可达性折算后的面积（km²）。
        const context={layer,seed:D.seed,summary,species:cfg.speciesLibraries??G.HumanRules.SPECIES};
        const natural=ResourceRules.naturalHarvest(context,foods.map(({item})=>item),value((_,c)=>bases[c.id].area));
        let last=-1;
        const begin=(year:number)=>{
            const era=ResourceRules.eraFor(year);
            if(last===era)return;
            last=era;
            const plan=ResourceRules.miningPlan(geo,items,'extraction',era);
            for(const c of D.cities) {
                const base=bases[c.id];
                let index=-1, rates:Map<string,number>|undefined;
                for(const lot of base.mines) {
                    if(index!==lot.index)rates=ResourceRules.mineRates(plan,index=lot.index);
                    lot.rate=lot.share*(rates?.get(lot.item.id)??0);
                }
                const work=natural.labor(c.id+1,year);
                // 将聚落的年口粮潜力折成采收工时。时代、灾害与生境只影响采收，不再放大库存。
                base.work=Math.max(0,base.harvest-base.subsistence)*1000*ResourceBalance.foodPerPerson/
                    (ResourceRules.baseYield*Math.max(.25,work));
            }
        };
        const harvest=(id:number,year:number,years:number,season:number)=>{
            const r=id+1,base=bases[id];
            natural.collect(r,year,years,base.work*season);
            let yieldTotal=0,price=0,best=0;
            base.source='零星采集';
            for(const {item,weight} of foods) {
                const produced=natural.stocks[item.id].quantity[r]*weight;
                if(!produced)continue;
                if(produced>best){base.source=item.label;best=produced;}
                price+=ResourceRules.value(produced,item.anchorValue);
                yieldTotal+=produced;
            }
            base.foodPrice=yieldTotal ? price/yieldTotal*ResourceBalance.foodPerPerson : 0;
            // 零星自给只供本城，不因丰年或进货成为可出口的商品余粮。
            base.commercial=Math.floor(yieldTotal/ResourceBalance.foodPerPerson);
            return Math.max(1,Math.round(base.subsistence*season))+base.commercial;
        };
        return {begin,harvest};
    }
    function extract(geo:GeoWorldData, base:Base, now:number, years:number, workers:number, water:number, heat:number) {
        let amount=0, cost=0;
        // 劳力按作业矿点划分，产品数量不改变同一矿点的可用工时。
        const work=ResourceRules.mineCapacity(workers/base.sites);
        for(const lot of base.mines) {
            if(!lot.rate||!lot.remaining)continue;
            const capacity=work*Geology.extractable(geo,lot.index,Geology.maxStage(now),water,heat);
            const output=Math.min(lot.remaining/Math.max(1,years),capacity*lot.rate);
            if(years)lot.remaining=Math.max(0,lot.remaining-output*years);
            amount+=output;
            cost+=ResourceRules.value(output,lot.item.anchorValue);
        }
        base.orePrice=amount?cost/amount:0;
        return amount;
    }
    function prepare(world: DeepWorld,kind: Kind) {
        if (kind!=='cave' && kind!=='seabed') throw Error('未知的独立地图');
        const {cfg}=world;
        const seed=(cfg.seed ^ Math.imul(cfg.magic.seed,0x9e3779b1) ^ (kind==='cave'?0x63766531:0x73656132))|0;
        const rnd=G.Noise.mulberry32(seed);
        const {D,cos,grade}=ground(world,kind,seed);
        D.year=cfg.endYear;
        D.species=G.HumanRules.species(cfg,kind);
        const origins: DeepOrigins=G.HumanAnchors.socialOrigins(D.species,G.NameGen.libraries(cfg),seed,cfg);
        chooseCities(D,cos,grade,rnd,cfg.magic.aquatic===true,origins);
        let {graph,land}=network(D,cos,cfg.radius);
        // 只保留能够沿通路接触到本层建国者的寄居民群，孤立客居点不凭空建国。
        // 剪枝后重算路网可能改变连通与度数上限，持续迭代直至真正收敛到不动点（无上限截断）。
        while (D.cities.some((c: {social?: {canFound: boolean}}) => c.social?.canFound === false)) {
            const hosts = new Set<number>();
            for(const city of D.cities) if(city.social?.canFound !== false) hosts.add(city.id);
            for(const i of hosts) for(const j of graph[i]) hosts.add(j);
            if (hosts.size === D.cities.length) break;
            D.cities=D.cities.filter((c: {id: number})=>hosts.has(c.id));
            D.cities.forEach((c: {id: number},i: number)=>c.id=i);
            ({graph,land}=network(D,cos,cfg.radius));
        }
        const rights=world.Geo?.regionSummary && cfg.resourceLibraries && cfg.geoV!==1 && cfg.magic.enabled && cfg.magic[kind]
            ?claims(world,D,cfg.resourceLibraries):undefined;
        return {D,graph,land,rnd,origins,seed,rights,cfg};
    }
    // 选址只读已推演的聚落、通路和自然场，不再生成一套城镇或给账本补发产出。
    type SiteHistory = Site & {
        year:number; name:string; pop:number;
        timeline: readonly {year:number; country:number; capital:boolean; pop:number; losses:number}[];
    };
    type LandmarkLayer = CaveFields & {
        H:number; f:number; year:number; seed:number; kind:Kind;
        seat:Uint16Array; cities:SiteHistory[];
        roads: {a:number; b:number; year:number; points:number[][]}[];
        events:{year:number;city:number;type:string;text:string}[];
    };
    // 类别与地图、侧栏和时间查询共用。数值规则在下方逐地貌取样。
    const catalogue = {
        'cave-lamps':['菌灯街','魔法建造',true,'菌田所在的湿润洞城，附近有魔源','层叠发光菌伞下悬着步道，光从菌褶向下照'],
        'sea-bell':['海息钟罩','魔法建造',true,'海底聚落连接已通航的浅海港口','倒扣的青铜巨钟中留有气室，底缘系泊小艇'],
        'cave-hourglass':['地心沙漏','远古巨景',true,'干旱盆地下的无人洞厅','沙海中央形成上下相对的两只漏斗，细砂从天穹落回地面'],
        'sea-mother':['深渊灯母','远古巨景',true,'强流经过的海沟','发光伞盖横跨海沟，成束触须沿海底洋流铺展'],
        'cave-pillars':['万柱天厅','普通自然',false,'有持续渗水的高大洞厅','一束束石柱连着穹顶，石柱间留出弯曲街巷'],
        'cave-cascades':['九叠盲瀑','普通自然',false,'大流量地下河越过多级洞台','一连串亮色水阶在末端钻入暗孔'],
        'cave-roses':['雪花石海','普通自然',false,'含盐岩层的封闭低洼洞室','白色针簇从池边向外结成花瓣'],
        'cave-fossils':['龙骨化石廊','普通自然',false,'沉积岩剖开的狭长洞道','整面洞壁露出不同时期的贝壳和骨层'],
        'cave-lifts':['绝壁升降城','普通建造',false,'矿道与河港上下相隔的竖井','井壁环廊、对重吊笼、顶部牛力绞盘'],
        'cave-quay':['暗河石埠','普通建造',false,'地下河汇入地下湖','岩肋下排开多层泊台，刻着历年水位'],
        'cave-pottery':['地火陶城','普通建造',false,'地热洞邻近黏土与通风狭道','穹顶下的窑室围绕红热地缝，烟道向外分叉'],
        'cave-sunshaft':['井天镜阶','普通建造',false,'靠近地表的石灰岩洞厅，可开采光井','多折镜面将日光逐层引到洞底集市'],
        'cave-rootpalace':['逆生根宫','魔法建造',true,'世界树根系与地下洞厅真正相交','巨根自洞顶下垂，吊桥串起根须间的宫室'],
        'cave-archive':['忘川书库','魔法建造',true,'水面稳定的洞湖','石书架沿湖岸分段，水下能看见旧藏书的倒影'],
        'cave-pearl':['髓光巨蚌','魔法自然',true,'矿脉穿过地下湖','黑色岩壳张开露出发光珠核，涟漪照亮洞顶'],
        'cave-sleeper':['万足眠桥','远古巨景',true,'两个洞厅间的深沟，避开现有通路','沉眠巨兽蜷成拱桥，背甲上铺出驿道'],
        'sea-bluehole':['蓝穴天井','普通自然',false,'浅色礁台上的陡深洼地','俯瞰如靛蓝瞳孔，穴壁从珊瑚带过渡到暗水'],
        'sea-whalefall':['鲸落花园','普通自然',false,'大洋深海平原','巨鲸骨架卧在沉积物上，白色生物丛围着骨节'],
        'sea-brine':['海底盐瀑','普通自然',false,'富盐海床的下切槽','浓卤从岩唇下沉，流入带白色池岸的深盆'],
        'sea-fans':['冷水珊瑚塔','普通自然',false,'冷水流经的深海山脊','细密的扇珊瑚向洋流展开，形成分层礁塔'],
        'sea-hatchery':['环礁育珠宫','普通建造',false,'珊瑚礁与弱流区相接','珠母色环廊包围多圈吊贝架，留出水流缺口'],
        'sea-weavers':['巨藻织城','普通建造',false,'有光照的浅海藻林','绳索在海床固定，藻冠下悬着织坊与晒绳架'],
        'sea-smelter':['热泉铸庭','普通建造',false,'热泉和矿脉邻近的低流速台地','石质导流槽把高温水引至封闭工坊，旁边开冷却池'],
        'sea-wrecks':['沉船纪念城','普通建造',false,'深层纪事中有多次船难的航道','翻覆船腹成为屋顶，桅杆标出旧时航向'],
        'sea-throne':['珊瑚王座','魔法建造',true,'长期稳定的礁国都城','活珊瑚长成层叠王座，议席沿枝条伸展'],
        'sea-vortex':['潮眼驿站','魔法建造',true,'两股强流之间的缓流航道','双螺旋栈道沿水流升降，侧面有缓流候船室'],
        'sea-moons':['月轮水母庭','魔法自然',true,'海床上方的避流盆地','环状水母群绕着一处暗心，低位视角可见透明伞裙'],
        'sea-harp':['海沟巨琴','远古巨景',true,'两侧有坚实岩壁的宽海沟','数十道银弦横跨深渊，洋流拨弦时显出不同波纹'],
        'cave-curtains':['星垂石幕','魔法地形',true,'晶矿脉与渗水洞顶相交','发光细柱自顶向下成排垂落，平面用疏密线表示净空'],
        'cave-breath':['呼吸岩廊','魔法地形',true,'地热洞和冷洞隔着狭道','相向的石褶周期张合，洞口雾气显示开合方向'],
        'cave-roots':['根潮泥泽','魔法地形',true,'地下河漫过湿润浅洞','暗绿根筏在泥水上交错，季节性连成片'],
        'sea-ribbons':['渊流光带','魔法地形',true,'稳定深流擦过海山鞍部','贴海床的发光条带顺流拉长，岩后会断开并分叉'],
        'sea-pumice':['浮石逆礁','魔法地形',true,'浅海火山口上方有上升流','倒锥岩团自海床逐级升起，锚索状藻蔓标出相对高度'],
        'sea-snow':['沉夜海雪原','魔法地形',true,'低流速海盆承接上层沉降物','蓝白覆层沿盆底堆积，经过的鱼群划开会缓慢合拢的暗痕'],
    } as const;
    type Motif = keyof typeof catalogue;
    type Choice = {
        cell:number; score:number; year:number; city:number|undefined;
    };
    // A brief bad harvest does not erase a district. Only the host's dated
    // losses or prolonged depopulation can do that. Lost sites stay buried.
    function districtHistory(timeline:SiteHistory['timeline'],done:number) {
        const changes:DeepMonumentChange[]=[];
        let peak=0, last=0, low=0, stable=0, abandoned=0;
        for(const row of timeline){
            if(row.year<done){ last=row.pop;continue; }
            peak=Math.max(peak,row.pop,last);
            low=row.pop<.37*peak ? low+1 : 0;
            const sacked=row.losses>.17*last && row.pop<.65*last;
            last=row.pop;
            if(!abandoned){
                if(low>=3 || sacked){
                    abandoned=row.year;
                    changes.push({year:row.year,state:'ruin'});
                }
                continue;
            }
            stable=row.pop>=.7*peak && !row.losses ? stable+1 : 0;
            if(stable>=3){
                changes.push({year:row.year,state:'whole'});
                abandoned=stable=0;
            }else if(row.year-abandoned>=120 && low>=6){
                changes.push({year:row.year,state:'lost'});
                break;
            }
        }
        return changes;
    }
    function landmarks(world:DeepWorld, layer:LandmarkLayer):DeepLandmark[] {
        const {W,H,f,terrain,height,flow,water,heat,food,ore,year,cities,kind}=layer;
        const {P,Cl,M,cfg}=world;
        const Geo=cfg.geoV!==1 && world.Geo?.geoV===2 ? world.Geo : undefined;
        const cave=kind==='cave', N=W*H, magic=cfg.magic.enabled===true;
        const scenery=magic && cfg.magic.terrain===true;
        const picks=new Map<Motif,Choice[]>();
        const dx=(a:number,b:number)=>Math.abs((a-b+1.5*W)%W-.5*W);
        const distance=(a:number,b:number)=>Math.hypot(dx(a%W,b%W),Math.floor(a/W)-Math.floor(b/W));
        const center=(i:number)=>(Math.floor(i/W)*f+(f>>1))*P.W+(i%W)*f+(f>>1);
        const hosts = new Set(cities.map(t=>t.y*W+t.x));
        const masks=new Uint8Array(N);
        function offer(id:Motif,cell:number,score:number,city?:SiteHistory,ready=1) {
            const [,category,arcane]=catalogue[id];
            if(arcane && !(city ? magic : scenery))return;
            if(category==='远古巨景' && cfg.magic.ancient==='none')return;
            if(!city && hosts.has(cell))return;
            const done=city ? Math.max(ready,city.year)+24 : 1;
            if(done>year)return;
            let list=picks.get(id);
            if(!list)picks.set(id,list=[]);
            if(list.length===6 && score<=list[5].score)return;
            // 保留相互分离的候选，避免同一组礁、同一座洞厅包揽多座奇观。
            const index=list.findIndex(o=>distance(cell,o.cell)<4);
            if(index>=0){
                if(list[index].score>=score)return;
                list.splice(index,1);
            }
            list.push({cell,score,year:done,city:city?.id});
            list.sort((a,b)=>b.score-a.score);
            if(list.length>6)list.pop();
        }
        const gW=P.cW, gH=P.cH;
        const geology=(j:number)=>Math.floor(Math.floor(j/P.W)*gH/P.H)*gW+Math.floor(j%P.W*gW/P.W);
        const sample=Geo?.coarse, rock=Geo?.surface.rockDisplay;
        const tree=M?.tree;
        const waterway=new Set<number>();
        for(const route of layer.roads)for(const [x,y] of route.points)waterway.add(y*W+x);
        for(let i=0;i<N;i++){
            const t=terrain[i];
            if(!t)continue;
            const h=height[i], w=water[i], speed=flow[i], j=center(i);
            const x=i%W, a=x ? i-1 : i+W-1, b=x===W-1 ? i-W+1 : i+1;
            const c=i<W ? i : i-W, d=i>=N-W ? i : i+W;
            const near=(1<<terrain[a])|(1<<terrain[b])|(1<<terrain[c])|(1<<terrain[d]);
            const low=Math.min(terrain[a]?height[a]:h,terrain[b]?height[b]:h,terrain[c]?height[c]:h,terrain[d]?height[d]:h);
            const high=Math.max(terrain[a]?height[a]:h,terrain[b]?height[b]:h,terrain[c]?height[c]:h,terrain[d]?height[d]:h);
            if(cave){
                const stone=(rock?.[j]??0)&15;
                if(t===1 && w>51 && (near&6))offer('cave-pillars',i,w+(P.elev[j]-h)*.025+Number(stone===6)*22);
                const out=layer.down?.[i]??-1;
                if(t===4 && speed>40 && out>=0 && h-height[out]>26 && (near&(1<<4)))
                    offer('cave-cascades',i,speed+Math.min(120,(h-height[out])*.32));
                if((stone===7 || (sample?.res.salt[geology(j)]??0)>120) && h<=low && (t===5 || near&(1<<5)))
                    offer('cave-roses',i,high-h+w);
                if(t===3 && (stone===5 || stone===6) && (near&8))offer('cave-fossils',i,high-low+ore[i]);
                if(!scenery)continue;
                if(t===1 && (near&2) && Cl.Pann[j]<440 && P.elev[j]>0 && !layer.seat[i] && h<=low)
                    offer('cave-hourglass',i,high-h+420-Cl.Pann[j]);
                if(t===5 && (near&256))offer('cave-pearl',i,w+ore[i]);
                const halls=terrain[a]===1 && terrain[b]===1 || terrain[c]===1 && terrain[d]===1;
                if(halls && high-h>190 && !waterway.has(i))offer('cave-sleeper',i,high-h);
                if(t===8 && w>=48){
                    masks[i]=1;
                    offer('cave-curtains',i,w+ore[i]);
                }else if(t===3 && ((near&64)||heat[i]>55) && (near&6)){
                    masks[i]=2;
                    if((near&64) && Math.min(heat[a],heat[b],heat[c],heat[d])<42)offer('cave-breath',i,high-low+heat[i]);
                }else if(w>52 && h>P.elev[j]-710 && P.elev[j]>0 && (t===4 || (near&16))){
                    masks[i]=4;
                    offer('cave-roots',i,w+food[i]+(h-P.elev[j])*.06);
                }
            }else{
                const depth=-h;
                if((near&8) && depth>120 && high-h>105)offer('sea-bluehole',i,Math.min(740,high-h)+water[i]);
                if(t===2 && depth>1800 && speed<46)offer('sea-whalefall',i,food[i]+water[i]-speed);
                // 海陆混合格可能含盐源，纯海格则从相邻高盐岸坡承接卤水。
                if(sample && h-low>180 && speed<52){
                    let salt=sample.res.salt[geology(j)];
                    for(const n of [a,b,c,d]){
                        if(terrain[n])continue;
                        const source=center(n);
                        if(P.elev[source]>0)salt=Math.max(salt,sample.res.salt[geology(source)]);
                    }
                    if(salt>82)offer('sea-brine',i,h-low+salt);
                }
                if(depth>300 && Cl.Tann[j]<13 && h-low>240 && speed>=24)
                    offer('sea-fans',i,speed+food[i]+Math.min(100,(h-low)*.1));
                if(!scenery)continue;
                if(t===4 && speed>42)offer('sea-mother',i,speed+depth*.012);
                if(speed<23 && depth>350 && h<=low && high-h>110)offer('sea-moons',i,high-h-speed);
                if(t===4 && speed>=21){
                    const sides=Math.max(Math.min(height[a],height[b]),Math.min(height[c],height[d]))-h;
                    if(sides>250 && !(near&1))offer('sea-harp',i,speed+sides*.1);
                }
                if(depth>650 && speed>32 && high-low>220){
                    masks[i]=1;
                    offer('sea-ribbons',i,speed+Math.min(170,(high-low)*.12));
                }else if(depth<1250 && (t===5 || near&32) && sample){
                    const g=geology(j), n=gW*gH, up=sample.upwSeason;
                    const rise=Math.max(up[g],up[g+n],up[g+2*n],up[g+3*n]);
                    if(rise>12){
                        masks[i]=2;
                        offer('sea-pumice',i,rise+heat[i]);
                    }
                }else if(t===2 && depth>1600 && speed<28 && food[i]>21){
                    masks[i]=4;
                    offer('sea-snow',i,food[i]-speed+depth*.01);
                }
            }
        }
        // 不在深层凭空画一条水面航线。钟罩依赖已通航的港口；沉船要有不同年份、
        // 实际发运并有货损的航次，再按该段季节危险度抽取，普通运输损耗不等于船难。
        const landings=new Map<number,number>(), wrecks=new Map<number,number[]>();
        if(!cave && world.Hc){
            const lanes=new Map(world.Hc.C.lanes.filter(r=>r.kind==='sea' && r.year<=year).map(r=>[r.id,r]));
            const losses=new Map<string,Map<number,number>>(), transport=Geo?.transport;
            if(transport)for(const frame of world.Hc.Pol?.human?.economy?.trade?.frames??[]){
                if(frame.year>=year)continue;
                for(const groups of [frame.food,frame.goods,frame.minerals])for(const r of groups){
                    if(!r.lane || r.mode!=='sea' || r.received>=r.sent)continue;
                    const lane=lanes.get(r.lane);
                    if(!lane || frame.year<lane.year)continue;
                    const arc=[lane.forward,lane.reverse].find((id):boolean=>{
                        if(id==null || id<0)return false;
                        const a=transport.fromRegion[id], b=transport.toRegion[id];
                        if(a===r.from && b===r.to)return true;
                        // 商品记录的是产销腹地。跨国调运可用当年口岸归属辨别去返方向。
                        if(groups!==frame.goods)return false;
                        const from=frame.owners[r.from], to=frame.owners[r.to];
                        return from>=0 && to>=0 && from!==to && frame.owners[a]===from && frame.owners[b]===to;
                    });
                    if(arc===undefined)continue;
                    const hazard=transport.hazardLossRate.subarray(4*arc,4*arc+4);
                    let affected=losses.get(r.lane);
                    if(!affected)losses.set(r.lane,affected=new Map());
                    // 同格同年只有一次抽取，多批货损只取实际承运方向中最高的风险。
                    affected.set(frame.year,Math.max(affected.get(frame.year)??0,...hazard));
                }
            }
            for(const lane of lanes.values()){
                let risk=0,cell=-1;
                for(const line of lane.lines)for(let k=0;k<line.length;k+=2){
                    const x=((Math.floor(line[k])%P.W)+P.W)%P.W, y=Math.max(0,Math.min(P.H-1,Math.floor(line[k+1])));
                    const i=Math.floor(y/f)*W+Math.floor(x/f);
                    if(!terrain[i] || !layer.seat[i])continue;
                    if(height[i]>=-300 && (k<6 || k>=line.length-6) && (terrain[i]===1 || terrain[i]===3 || terrain[i]===6))
                        landings.set(i,Math.min(landings.get(i)??year,lane.year));
                    const danger=(sample?.hazard.cyclone[geology(y*P.W+x)]??0)/255+flow[i]*.003;
                    if(danger>risk){risk=danger;cell=i;}
                }
                if(cell<0 || risk<.12)continue;
                for(const [t,rate] of losses.get(lane.id)??[]){
                    const chance=Math.min(.6,rate*risk*4);
                    if(G.Noise.mulberry32(layer.seed^cell^Math.imul(t,0x3c6ef35f))()>=chance)continue;
                    let dates=wrecks.get(cell);
                    if(!dates)wrecks.set(cell,dates=[]);
                    if(!dates.includes(t))dates.push(t);
                }
            }
            for(const dates of wrecks.values())dates.sort((a,b)=>a-b);
        }
        for(const city of cities){
            const origin=city.y*W+city.x;
            if(!city.pop || city.year+24>year)continue;
            // 候选仅沿真实可通行的地格向本城腹地扩展，不跨实岩和海沟。
            const local=[origin];
            for(let k=0;k<local.length;k++){
                const i=local[k],t=terrain[i], h=height[i], reach=distance(origin,i);
                const j=center(i), g=geology(j);
                let near=0,hi=h,lo=h, current=0;
                neighbors(i,W,N,n=>{
                    const u=terrain[n];
                    near|=1<<u;
                    if(!u)return;
                    if(flow[n]>=50)current++;
                    hi=Math.max(hi,height[n]);
                    lo=Math.min(lo,height[n]);
                    if(reach<2 && layer.seat[n]===city.id+1 && (cave ? u!==5 : u!==4 && u!==8) && !local.includes(n))
                        local.push(n);
                });
                const rank=Math.log2(1+city.pop)*9-reach*15;
                const matches=(code:number)=>t===code || !!(near&(1<<code));
                if(cave){
                    if(matches(7) && water[i]>53 && (M?.surface?.strength[j]??0)>40)
                        offer('cave-lamps',i,rank+water[i]+food[i],city);
                    if(matches(4) && matches(8) && hi-lo>180 && waterway.has(i))
                        offer('cave-lifts',i,rank+(hi-lo)*.16,city);
                    if(matches(4) && matches(5))offer('cave-quay',i,rank+flow[i],city);
                    if(matches(6) && matches(3) && (sample?.res.clay[g]??0)>56)
                        offer('cave-pottery',i,rank+heat[i],city);
                    if(P.elev[j]>0 && P.elev[j]-h<480 && ((rock?.[j]??0)&15)===6 && matches(1))
                        offer('cave-sunshaft',i,rank+(h-P.elev[j])*.12,city);
                    if(tree && matches(1) && Math.hypot(dx(i%W+.5,(tree.x+.5)/f),
                        Math.floor(i/W)+.5-(tree.y+.5)/f)*f<=tree.radius)
                        offer('cave-rootpalace',i,rank+water[i],city);
                    if(matches(5) && water[i]>50 && flow[i]<55)
                        offer('cave-archive',i,rank+water[i]-flow[i],city);
                }else{
                    if(landings.has(i))offer('sea-bell',i,rank+food[i],city,landings.get(i));
                    if(matches(3) && flow[i]<38)offer('sea-hatchery',i,rank+food[i]-flow[i],city);
                    if(t===6 && P.elev[j]>-100)offer('sea-weavers',i,rank+food[i],city);
                    if(matches(5) && (matches(7) || ore[i]>62) && flow[i]<42)offer('sea-smelter',i,rank+ore[i]+heat[i],city);
                    const dates=wrecks.get(i)?.filter(y=>y>=city.year);
                    if(dates && dates.length>=2)offer('sea-wrecks',i,rank+dates.length*30,city,dates[1]);
                    if(t===3 && i===origin){
                        let since=year, capital=0;
                        for(const row of city.timeline){
                            if(!row.capital || row.country!==capital)since=row.year;
                            capital=row.capital?row.country:0;
                            if(capital && row.year-since>=96){
                                offer('sea-throne',i,rank+row.pop*.001,city,since+96);
                                break;
                            }
                        }
                    }
                    if(current>=2 && flow[i]<45 && waterway.has(i))offer('sea-vortex',i,rank+current*19,city);
                }
            }
        }
        // 地下与海底各用本层种子。罕见档只从有合适地点的原型中抽一个，也可整层没有。
        if (cfg.magic.ancient === 'rare') {
            const giants = [...picks.keys()].filter(id => catalogue[id][1] === '远古巨景');
            const rng = G.Noise.mulberry32(layer.seed ^ 0x6c616e64);
            const keep = rng() < .17 * (cfg.magic.intensity ?? 1) ? giants[Math.floor(rng() * giants.length)] : undefined;
            for (const id of giants) if (id !== keep) picks.delete(id);
        }
        const built=new Set<number>(), used=new Set<number>(), list:DeepLandmark[]=[];
        for(const [proto,choices] of [...picks].sort((a,b)=>a[1].length-b[1].length)){
            const [name,category,arcane,setting,desc]=catalogue[proto];
            for(const {cell,city,year:done} of choices){
                if((city!==undefined && built.has(city)) || used.has(cell) ||
                    list.some(s=>distance(s.y*W+s.x,cell)<3))continue;
                let cells:number[]|undefined;
                if(category==='魔法地形'){
                    const patch=[cell];
                    for(let k=0;k<patch.length && patch.length<48;k++){
                        neighbors(patch[k],W,N,n=>{
                            if(patch.length<48 && masks[n]===masks[cell] && !used.has(n) && !patch.includes(n))patch.push(n);
                        });
                    }
                    if(patch.length<2)continue;
                    cells=patch;
                    for(const n of cells)used.add(n);
                }
                used.add(cell);
                const changes=city===undefined?[]:districtHistory(cities[city].timeline,done);
                let condition:string=setting;
                if(city!==undefined){
                    built.add(city);
                    const town=cities[city].name;
                    if(proto==='sea-wrecks'){
                        const dates=wrecks.get(cell)!.filter(y=>y>=cities[city].year && y<=done);
                        condition+='（船难纪年 '+dates.join('、')+'）';
                        for(const t of dates)layer.events.push({year:t,city,type:'disaster',text:town+'上方航道船只遇险沉没。'});
                    }
                    layer.events.push({year:done,city,type:'wonder',text:town+'的'+name+'落成。'});
                    for(const change of changes){
                        const note=change.state==='lost'?'仅余旧址。':change.state==='ruin'?'年久失修，沦为废墟。':'得以重修。';
                        layer.events.push({year:change.year,city,type:'wonder',text:town+'的'+name+note});
                    }
                }
                list.push({index:list.length,proto,name,x:cell%W,y:Math.floor(cell/W),year:done,category,
                    magic:arcane,condition,desc,...(city!==undefined && {city,changes}),...(cells && {cells})});
                break;
            }
        }
        return list;
    }

    function build(world: DeepWorld,kind: Kind) {
        const all=world.Geo && layouts.get(world.Geo), saved=all?.get(kind);
        const {D,graph,land,rnd,origins,seed,rights,cfg}=saved?.cfg===world.cfg?saved:prepare(world,kind);
        all?.delete(kind);
        D.faiths=G.ReligionLibrary.selected(cfg);
        const {bases,cultureLibs,stateDraw,provDraw,usedStates}=settle(D,graph,land,rnd,origins,rights?.lots);
        history(world,D,bases,G.Noise.mulberry32(seed^Math.imul(cfg.rolls?.h??0,0x9e3779b1)),graph,{cultureLibs,stateDraw,provDraw,usedStates});
        delete D.faiths;
        return D;
    }

    G.DeepAtlas={build,reserved,districtHistory};
})(globalThis);
