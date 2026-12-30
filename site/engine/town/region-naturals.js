/* 自然胜景的区域地表。只在生成周边时烘入底图，岸线、河床和路网仍用原地理数据。 */
self.RegionNaturals = (() => {
    'use strict';
    const sat = x => Math.max(0,Math.min(1,x));
    function step(a,b,x) {
        const t=sat((x-a)/(b-a));
        return t*t*(3-2*t);
    }
    // 定居影响半径往往远大于可见地貌。点状胜景只改变附近几公里的坡面。
    const reach = {
        'nat-volcano':16000, 'nat-summit':21000, 'nat-mesa':13000, 'nat-canyon':25000,
        'nat-waterfall':5400, 'nat-oasis':5600, 'nat-strait':36000,
        'magic-crater':9600, 'magic-isle':6700, 'magic-hub':6400,
        'magic-spring':4400, 'magic-fall':6200, 'magic-storm':41000
    };
    // 对同一种地貌的四角强度插值。没有地貌的格点贡献为零，保留海湾和谷地内的空隙。
    function power(realm,z,u,v,n) {
        const {zone:Z,strength:S}=realm, i=(v|0)*n+(u|0), x=u%1, y=v%1;
        const a=(Z[i]===z ? (1-x)*S[i]:0)+(Z[i+1]===z ? x*S[i+1]:0);
        const b=(Z[i+n]===z ? (1-x)*S[i+n]:0)+(Z[i+n+1]===z ? x*S[i+n+1]:0);
        return (a+(b-a)*y)/255;
    }
    // 整条断层按沿走向的米数确定。不依赖相机、像素或采样网格，近景高程与远景材质共用。
    function riftField(noise,angle,x0=0,y0=0) {
        const ca=Math.cos(angle), sa=Math.sin(angle), result={};
        // 分段直线给出错动的断块，转折不用平滑噪声。奇观坐标始终位于裂口内。
        const slip=(t,row)=>{
            const i=Math.floor(t), f=t-i;
            return noise(i,row)*(1-f)+noise(i+1,row)*f;
        };
        const origin=810*noise(0,41)+235*noise(0,53)+64*noise(0,65);
        return (x,y,unit)=>{
            x-=x0; y-=y0;
            const u=x*ca+y*sa, v=y*ca-x*sa;
            if(Math.abs(v)>3600)return null;
            const axis=810*slip(u/2110,41)+235*slip(u/618,53)+64*slip(u/158,65)-origin;
            const b=v-axis;
            if(Math.abs(b)>1520)return null;
            // 斜交的雁列支裂。每条从主断层出发，在另一侧的崖顶逐渐尖灭。
            const block=Math.floor((u+413)/1560), t=u+413-1560*block;
            const spur=noise(block,32), side=spur<0?-1:1;
            const length=1060+370*noise(block,12);
            const fork=t*(.38+.26*Math.abs(spur))+.11*t*slip(t/217,22+block);
            const tail=sat((length-t)/length);
            if(Math.abs(b)>740 && (!tail || Math.abs(b-side*fork)>370))return null;
            const bed=noise((u+.57*b)/173,(b-.27*u)/112);
            const joint=noise((u-.38*b)/53,(b+.84*u)/41);
            const chip=unit<18 ? step(18,8,unit)*noise((u+.63*b)/14,(b-.61*u)/11):0;
            const grit=unit<6 ? step(6,2,unit)*noise(u/3.7,b/3.2):0;
            const torn=36*bed+16*joint+5*chip+1.6*grit;
            const g=b+torn;
            const stretch=sat(.49+.61*noise(u/876,19)+.32*slip(u/265,72));
            const width=32+151*stretch+13*bed;
            const branchWidth=tail*(56+32*stretch);
            const offset=g-side*fork+tail*28*joint;
            const branch=branchWidth>0 && Math.abs(offset)*width<Math.abs(g)*branchWidth;
            const span=branch?branchWidth:width;
            const wall=branch?offset:g;
            const face=wall<0?-1:1;
            const flank=Math.max(18,span*(.96+.33*face+.27*bed+.16*joint));
            const dist=Math.abs(wall)-span;
            if(dist>flank+244)return null;
            // 硬岩台阶与碎屑坡交替，受光侧和背光侧共用同一条崖线。
            const f=dist/flank, aa=Math.max(1.6,unit*.65)/flank;
            const lip=step(1.09+aa,.64-aa,f);
            const down=step(.42+aa,.18-aa,f+.083*bed+.074*joint);
            const deep=step(.02+aa,-.079-aa,f);
            const cut=step(-.29+aa,-.72-aa,f);
            const band=step(1.3+aa,.95-aa,Math.abs(f-.12));
            const faceLight=face*(ca-sa)<0 ? 1:-1;
            const ledge=step(.16+aa,0,Math.abs(f-.79+.12*bed))+
                .8*step(.085+aa,0,Math.abs(f-.26+.083*bed+.074*joint));
            const fractures=step(.16,.008,Math.abs(joint+.29*chip+.15*grit));
            const scatter=step(175,4,dist-flank);
            const force=branch ? step(0,.46,tail):1;
            const wallLight=faceLight*24+bed*20+joint*21+chip*14+grit*12-26*fractures;
            const shelf=142+14*bed+11*joint+6*grit+6*chip+18*ledge;
            const slope=(1-deep)*band*wallLight;
            const tone=shelf+slope-31*lip-30*down-45*deep-18*cut;
            result.mix=scatter*force;
            result.cut=(.27*lip+.26*down+.47*deep)*force;
            result.height=(24*ledge+16*bed+10*joint+5*chip-54*lip-49*down-73*deep-22*cut)*scatter*force;
            result.r=Math.max(18,tone);
            result.g=Math.max(11,tone-13+4*deep);
            result.b=Math.max(34,tone+17+8*deep);
            return result;
        };
    }
    function paint(ctx) {
        const {region}=ctx, {realm,naturals}=region;
        for(const s of naturals)if(!s.metrics.region && s.proto!=='magic-worldtree')paintSite(ctx,s);
        if(region.ancientGround)paintTree(ctx);
        // 覆盖区以世界分区场为准。即使视口只擦过冰原边缘，仍能采到该处实有的冰盖。
        if(!realm)return;
        for(let z=1;z<ctx.tools.magicRock.length;z++) {
            if(!realm.zone.includes(z))continue;
            let site=null;
            for(const s of naturals) {
                if(s.metrics.region!==z)continue;
                if(!site || s.x*s.x+s.y*s.y<site.x*site.x+site.y*site.y)site=s;
            }
            paintSite(ctx,site || {id:realm.seed,x:realm.eye?.[0]||0,y:realm.eye?.[1]||0,
                metrics:{region:z,phase:realm.phase,spin:realm.spin}});
        }
    }
    function paintTree(ctx) {
        const {region,res,unit,at,tools,wet,waterDist,roadDist,forest,suitable,image}=ctx;
        const bank=(x,y)=>wet[at(x,y)] ? 0 : step(0,35,waterDist[at(x,y)]);
        const roots=self.TreeGround.build(region.ancientGround,region.frame.half,res,unit,true,bank,tools);
        ctx.buttress=roots.fibers;
        ctx.rootHeight=roots.ridge;
        for(let k=0;k<wet.length;k++){
            if(wet[k])continue;
            const h=roots.ridge[k]/255,shade=roots.forest[k]/255;
            const amount=step(.02,.49,h)*.94;
            const light=38*h+.08*((roots.ridge[k+res]||0)-(roots.ridge[k-res]||0));
            if(shade>.45 || h>.04)suitable[k]=0;
            const offset=k*4;
            const tint=shade*.53;
            const target=Math.max(forest[k],shade*.84)*step(6,68,roadDist[k]);
            forest[k]=target*(1-amount);
            const p=image.data;
            p[offset]+=(90-p[offset])*tint;
            p[offset+1]+=(125-p[offset+1])*tint;
            p[offset+2]+=(66-p[offset+2])*tint;
            p[offset]+=(105+light-p[offset])*amount;
            p[offset+1]+=(77+light-p[offset+1])*amount;
            p[offset+2]+=(45+light-p[offset+2])*amount;
        }
    }
    function paintSite(ctx,site) {
        const {region,tools,terrain,forest,open,unit,res,image,suitable,roadDist,waterDist,dryDist}=ctx;
        const {frame,realm,waterKind}=region, {half,cell,n}=frame;
        const proto = site?.proto, metrics = site?.metrics || {}, z = metrics.region;
        const profile=metrics.ancient && self.AncientUplands.profile(proto.slice(6),metrics.age);
        const span=z ? Infinity : Math.min(site.radius,reach[proto]||Infinity);
        const range=1.35*span;
        const col=x=>Math.max(0,Math.min(res,Math.round((x+half)/unit)));
        const i0=col(site.x-range), i1=col(site.x+range), j0=col(site.y-range), j1=col(site.y+range);
        if(i0>=i1 || j0>=j1)return;
        const noise=tools.noise2(tools.hash32(site.id,'landform'));
        const active=ctx.state?.site;
        const style=active?.input?._siteStyle;
        const local=Number.isFinite(style?.heading) && style.proto===proto && Math.hypot(site.x,site.y)<active.half;
        const heading=local ? style.heading : metrics.phase ?? site.heading ?? 0, ca=Math.cos(heading), sa=Math.sin(heading);
        const rift=z===6 && proto==='magic-rift' && riftField(noise,heading,site.x,site.y);
        const fault=rift && (ctx.rift={x:site.x,y:site.y,heading,seed:tools.hash32(site.id,'landform'),
            mask:new Uint8ClampedArray(res*res)});
        // 近景网格直接在顶点采样断层，避免八十米一格的区域图抹平谷底或把裂口挖两次。
        const meshFault=fault && ctx.state?.skeleton.cityMesh && active.input?.city.naturalSite?.proto===proto;
        if(meshFault)ctx.meshFault={mask:fault.mask,sample:rift};
        const sea=z===1 || proto==='magic-storm' || proto==='nat-reef';
        const lake=proto==='nat-greatlake', delta=proto==='nat-delta', forested=proto==='nat-forest' && !metrics.isIce;
        const ice=metrics.isIce || z===3;
        const coast=sea || lake || delta || proto==='nat-strait' || proto==='magic-ringsea' ||
            proto==='magic-shatter' || proto==='magic-isle' || proto==='magic-hub';
        const pixels=image.data;
        const ember=z===2 && (ctx.ember ||= new Uint8ClampedArray(res*res));
        for(let j=j0;j<j1;j++) {
            const y=(j+.5)*unit-half-site.y, gy=(j+.5)*unit/cell;
            for(let i=i0,k=j*res+i0;i<i1;i++,k++) {
                const water=open[k], gx=(i+.5)*unit/cell;
                if(water) {
                    if(!coast)continue;
                    const kind=waterKind[Math.round(gy)*n+Math.round(gx)];
                    if(kind && kind!==(lake ? 2 : 1))continue;
                } else if(sea)continue;
                const x=(i+.5)*unit-half-site.x, d2=x*x+y*y;
                let a=z ? power(realm,z,gx,gy,n):1;
                if(a<.002 || d2>range*range)continue;
                const u=x*ca+y*sa, v=y*ca-x*sa;
                const mass=noise(u/3080+27,v/2360-14);
                const shelf=noise(u/755+.27*mass,v/530+.41*mass);
                const grain=noise(u/152-23,v/184+11);
                if(z) {
                    a=step(0,.78,Math.sqrt(a)*(.86+.18*mass+.17*shelf+.1*grain));
                } else {
                    const dist=Math.sqrt(d2)/span;
                    a=step(1.01,.38,dist-.21*mass-.09*shelf-.032*grain);
                }
                if(a<.002)continue;
                const off=4*k;
                let r,g,b,shade=0;
                if(water) {
                    const sand=step(1380,50,dryDist[k]), chop=shelf*7+grain*5;
                    if(z===1 || proto==='magic-storm') {
                        // 近景和远景共用涡眼、旋向、角相位。浪带渐细，靠岸退潮。
                        const storm=z!==1, d=Math.sqrt(d2)/2300, theta=Math.atan2(y,x);
                        const spiral=storm ? 28*Math.log1p(2.5*d)+4*theta :
                            5*(theta+heading)+(metrics.spin||1)*Math.log1p(7*d)*(17+2.75*ca);
                        const phase=spiral+(storm?1.36:.83)*shelf+.42*grain;
                        const swell=step(-.55,1,Math.sin(phase));
                        const gust=storm ? step(-.21,.52,mass-.32*shelf+.15*grain) : 1;
                        // 近涡眼的浪带小于采样间距，逐渐收束为海面暗流，白浪留给近景。
                        const crest=step(.57,1.28,swell+.16*grain+.21*shelf);
                        const foam=crest*step(.53,2.25,d)*(.42+.13*grain+.12*shelf)*(.32+.68*gust);
                        const eye=storm ? 1 : step(.06,1.3,d);
                        r=19+41*eye+131*foam; g=43+67*eye+123*foam; b=73+65*eye+96*foam;
                        shade=chop+mass*10+14*swell+(storm?31*gust:0);
                        a*=step(0,950,dryDist[k])*(storm ? step(18,1,d) : .66+.34*step(24,1,d));
                    } else if(proto==='nat-reef') {
                        // 浅海台地上的珊瑚脊与潟湖。深水只保留底色。
                        const height=terrain[k], platform=step(-320,-45,height);
                        const bed=mass+.62*shelf+.29*grain+.22*sand;
                        const rim=step(.18,.03,Math.abs(bed-.32))*step(-.63,.46,shelf+.55*grain);
                        const shelfWater=step(-.32,.21,bed);
                        r=58+33*shelfWater+94*rim; g=128+46*shelfWater+29*rim; b=158+12*shelfWater+11*rim;
                        shade=chop;
                        a*=platform;
                    } else {
                        const spray=step(.32,.88,noise(u/1630,v/223+.67*shelf)+.27*grain);
                        const plume=delta ? step(8400,380,dryDist[k])*(.71+.23*mass):0;
                        const rift=proto==='magic-shatter' ? step(.24,.028,Math.abs(noise(u/4500,v/750+.25*mass))):0;
                        const shoal=proto==='magic-ringsea' ? step(-850,0,terrain[k]+210*mass+70*shelf):0;
                        shade=chop+13*spray+7*mass+7*shoal-27*rift;
                        r=lake ? 76+66*sand : 59+77*sand+59*plume;
                        g=lake ? 128+55*sand : 122+60*sand+28*plume+21*shoal;
                        b=lake ? 148+26*sand : 149+29*sand-17*plume+11*rift;
                        a*=.84;
                    }
                } else {
                    const dx=(terrain[k+(i+1<res?1:0)]-terrain[k-(i?1:0)])/(2*unit);
                    const dy=(terrain[k+(j+1<res?res:0)]-terrain[k-(j?res:0)])/(2*unit);
                    const slope=Math.sqrt(dx*dx+dy*dy);
                    const face=Math.max(-1,Math.min(1,(dx+dy)*6));
                    const bank=step(45,880,waterDist[k]);
                    const folds=noise(u/1650+.34*mass,v/287+.87*shelf)+.19*grain;
                    const fissure=step(.128,.008,Math.abs(folds));
                    shade=face*21+6*mass+10*shelf+6*grain;
                    let trees=0, sterile=false;
                    if(profile) {
                        // 同一个大地截面的露头、层理、风蚀缺口。河床和岸边仍以当地水文为准。
                        const h=profile(u/span+.003*mass,v/span+.003*shelf);
                        const cut=step(.28,.055,Math.abs(folds+.32*grain));
                        const rock=step(.12,.74,h+.23*mass+.16*shelf+.095*grain);
                        a*=step(0,145,waterDist[k]);
                        if(proto==='magic-spine') {
                            const fiss=step(.18,.006,Math.abs(noise((u+.18*v)/532,v/2460+.62*mass)+.22*grain));
                            const pool=step(-.28,.65,.63*shelf+.46*mass+grain*.36+.9*(1-rock));
                            const exposure=rock*step(-.52,.34,folds+.46*shelf+.37*grain);
                            r=136-40*pool+89*exposure;g=139-22*pool+69*exposure;b=97-23*pool+63*exposure;
                            shade+=rock*(19*folds+8*grain-25*cut-38*fiss);
                            trees=pool*(1-.94*rock);sterile=rock>.5;
                        } else if(proto==='magic-pearls') {
                            const bed=step(.22,-.4,h);
                            const salt=step(880,135,waterDist[k]);
                            r=161+47*salt-39*bed;g=138+49*salt+14*bed;b=109+35*salt-13*bed;
                            shade+=17*folds+13*grain;
                            trees=bed*.53;sterile=h>.2;
                        } else if(proto==='magic-terrace') {
                            const scarp=step(.024,.103,slope+.022*folds+.013*grain);
                            r=133+49*scarp;g=153-30*scarp;b=99-8*scarp;
                            shade+=scarp*(32*folds-29*cut)+12*shelf;
                            trees=(1-scarp)*step(-.24,.55,shelf);sterile=scarp>.35;
                        } else {
                            const blade=step(.17,.64,folds+.32*grain+.55*rock);
                            r=183+29*blade;g=157+17*blade;b=103+26*blade;
                            shade+=29*folds-24*cut+12*shelf;
                            trees=.12*(1-blade);sterile=blade>.21;
                        }
                    } else if(ice) {
                        // 冰流沿谷轴下行，窄暗线是侧碛，冰舌横裂于高差突变处。
                        const flow=v/1570+.29*mass+.1*shelf;
                        const ribbon=noise(u/2750,flow*3.3);
                        const tension=noise(u/490+.26*shelf,v/1780)+.11*grain;
                        const crevasse=step(.38,.01,Math.abs(tension))*step(-.38,.67,shelf+.4*ribbon);
                        const debris=step(.34,1.03,ribbon+.16*grain+.19*mass+1.5*slope);
                        const blue=step(-.42,.87,shelf+.57*ribbon);
                        r=217-47*blue-29*crevasse-48*debris;
                        g=231-23*blue-22*crevasse-60*debris;
                        b=235-16*blue-13*crevasse-72*debris;
                        shade+=ribbon*7-3*grain;
                        sterile=true;
                    } else if(z) {
                        // 和近景共用岩石、土壤、出露带色板。裂隙沿主轴，晶簇依岩层，瘴沼退避陡坡。
                        const [light,dark,line]=tools.magicRock[z];
                        let seam=0, depth=sat(.42-.39*mass-.26*shelf+.98*slope+.085*grain);
                        sterile=z!==5;
                        if(z===2) {
                            // 这里仅表现熔岩台地和风化坡。裂纹比一格窄，按屏幕分辨率另绘。
                            if(!ctx.wet[k])ember[k]=255*a;
                            const flow=noise(u/3860+.22*shelf,v/920+.8*mass+.15*shelf);
                            const basalt=step(-.49,.5,flow+.34*shelf+.23*folds+.83*slope);
                            const oxide=step(-.55,.62,.77*mass+.31*shelf-.43*flow);
                            const ledge=step(.05,.37,folds)-step(.37,.78,folds);
                            depth=sat(.71+.27*basalt-.49*oxide-.13*shelf+.05*grain);
                            seam=.095*oxide*(1-basalt);
                            shade=face*22+13*folds+11*ledge+6*grain-9*basalt+5;
                        } else if(z===4) {
                            const facets=noise((u-.73*v)/865,(v+.73*u)/495)+.08*grain;
                            seam=step(.18,1.14,shelf+.23*grain-.63*facets)*(.48+.19*folds);
                            shade+=17*step(-.32,.32,folds)+15*step(-.33,.31,facets)-17;
                        } else if(z===5) {
                            const cover=step(-.9,.57,mass+.61*shelf+.37*folds+.23*grain);
                            trees=.72*cover;
                            depth=.81*cover; seam=(1-cover)*.56;
                        } else if(z===6) {
                            // 覆盖区只表现断裂岩层。裂口按真实地标延伸，不能在每个城镇中心再画一条。
                            const slab=step(-.25,.16,folds+.26*grain);
                            depth=sat(depth+.19*slab-.09);
                            shade+=13*folds+6*grain-8*fissure;
                        } else if(z===7) {
                            const bog=step(.16,.012,slope)*step(.64,-.62,shelf+.37*mass+.29*grain);
                            seam=step(.26,.95,bog)*(.48+.2*grain);
                            depth=bog; trees=(1-bog)*.43;
                            shade-=bog*14;
                        } else if(z===8) {
                            const gravel=noise(u/2250+.21*shelf,v/720+.46*mass);
                            seam=.37*step(.12,.93,gravel+.24*folds);
                            shade+=13*folds-10*gravel;
                        } else if(z===10) {
                            // 沙脊绕开河谷，保留受灌溉的耕地和河岸林。
                            const dune=step(-.35,.77,folds+.28*mass);
                            a*=step(70,340,waterDist[k]);
                            seam=.75*dune*dune;
                            shade+=18*folds-6*grain;
                        } else if(z===9 || z===11 || z===12) {
                            // 山脉、谷地、台地已在世界高程内。保留原有耕地，林冠随当地植被和雪线收窄。
                            const {veg,snowLineM}=region.climate;
                            const hollow=step(.7,.04,Math.abs(folds+.19*grain));
                            const shelter=z===9 ? .65+.54*(1-hollow) : z===11 ? .69*(1-hollow) : 1-Math.abs(2*hollow-1);
                            const timber=step(snowLineM-320,snowLineM-650,terrain[k]);
                            trees=sat(veg*shelter)*timber;
                            sterile=z===12 && hollow>.72 && slope>.16;
                            seam=z===9 ? (1-hollow)*.64 : hollow*(z===12 ? .83 : .45);
                            a*=step(snowLineM+90,snowLineM-80,terrain[k]);
                        }
                        r=light[0]+(dark[0]-light[0])*depth;
                        g=light[1]+(dark[1]-light[1])*depth;
                        b=light[2]+(dark[2]-light[2])*depth;
                        r+=(line[0]-r)*seam; g+=(line[1]-g)*seam; b+=(line[2]-b)*seam;
                        if(z===2) {
                            // 冷灰火山灰在平缓背风处沉积，压低红褐岩层的饱和度。
                            const ash=step(-.29,.78,shelf-.48*mass+.35*folds-2.4*slope);
                            r+=6*ash; g+=17*ash; b+=21*ash;
                        }
                        if(rift && !ctx.wet[k]) {
                            const clear=step(5,108,waterDist[k]);
                            fault.mask[k]=255*a*clear;
                            const ledge=rift(x+site.x,y+site.y,unit);
                            if(ledge) {
                                const f=clear*ledge.mix;
                                if(!meshFault)terrain[k]+=ledge.height*f;
                                r+=(ledge.r-r)*f; g+=(ledge.g-g)*f; b+=(ledge.b-b)*f;
                                shade*=1-f;
                            }
                        }
                    } else if(forested) {
                        const trunk=noise(u/3970,v/820+mass*.89+.28*shelf);
                        const leaf=step(-.82,.16,.64*mass+.55*trunk+.39*shelf+.22*grain);
                        trees=leaf;
                        r=137-67*leaf; g=161-56*leaf; b=96-35*leaf;
                        shade+=trunk*10;
                    } else if(proto==='nat-summit' || proto==='nat-volcano' || proto==='magic-crater') {
                        const snow=proto==='nat-summit', iron=proto==='magic-crater';
                        const talus=step(.02,.19,slope+.065*shelf-.074*face+.024*grain);
                        const ridge=step(.41,.03,Math.abs(folds+.34*mass));
                        r=snow ? 211-83*talus : iron ? 144-38*talus : 153-52*talus;
                        g=snow ? 223-86*talus : iron ? 131-29*talus : 137-44*talus;
                        b=snow ? 227-82*talus : iron ? 137-34*talus : 115-31*talus;
                        shade+=ridge*13-16*fissure+10*face;
                        if(local && proto==='nat-volcano') {
                            const c=Math.cos(style.breach), s=Math.sin(style.breach);
                            const flow=(u*c+v*s)/active.half;
                            const side=(v*c-u*s)/active.half+.16*shelf;
                            const lava=step(.12,.85,flow)*step(3.53,1.23,flow)*step(.59,.04,Math.abs(side));
                            const ash=step(2.87,.48,Math.sqrt(d2)/active.half+.66*shelf+.35*grain);
                            shade-=ash*(13+8*grain)+lava*(23+9*folds);
                            r+=6*lava;
                        }
                        sterile=true;
                    } else if(proto==='nat-rift' || proto==='nat-canyon' || proto==='nat-mesa' || proto==='magic-greatrift') {
                        const stratum=noise(terrain[k]/43+.72*mass+.31*shelf,u/741+v/970);
                        const canyon=proto==='nat-canyon', rift=proto==='nat-rift'||proto==='magic-greatrift';
                        const wall=canyon ? waterDist[k] : Math.abs(v+414*mass+167*shelf);
                        const lip=step(640,46,Math.abs(wall-810-240*mass))+.62*step(550,32,Math.abs(wall-1640+164*shelf));
                        const cliff=step(.015,.18,slope+.045*grain+.034*shelf+((rift||canyon)?lip*.118:.025));
                        if(canyon)a*=step(4900,235,wall);
                        if(rift)a*=step(.69,.18,Math.abs(v/span+.033*mass));
                        shade+=cliff*(13*stratum+14*face-14*fissure+10*folds);
                        a*=.53+.46*cliff;
                        if(local && rift) {
                            const axis=.085*Math.sin(3.7*u/active.half+style.phase)+.055*Math.sin(6*u/active.half);
                            const wash=step(.46,.05,Math.abs(v/active.half-axis+.09*grain));
                            const damp=wash*step(4.1,.9,Math.abs(u/active.half))*(1-cliff);
                            a*=1-.53*damp;
                            trees=.61*damp;
                        }
                        r=197-32*cliff; g=168-54*cliff; b=126-47*cliff;
                        sterile=cliff>.57;
                    } else if(proto==='magic-saltbasin') {
                        const salt=step(.13,.015,slope+.042*mass+.019*grain);
                        shade+=14*Math.sin(.12*terrain[k]+.6*shelf)-12*fissure;
                        r=168+55*salt; g=138+73*salt; b=109+81*salt;
                        sterile=true;
                    } else if(lake || delta || proto==='nat-strait' || proto==='magic-ringsea' || proto==='magic-shatter') {
                        const flat=step(.13,.015,slope);
                        if(lake || delta) {
                            const reed=step(-.47,.4,shelf+.49*mass+.1*grain)*flat;
                            a*=step(delta ? 4100:1710,40,waterDist[k])*flat;
                            r=174-63*reed; g=171-27*reed; b=122-33*reed;
                            trees=reed*.32;
                        } else {
                            r=144+61*flat; g=135+54*flat; b=121+20*flat;
                            a*=step(6100,140,waterDist[k])*.79;
                            shade+=13*folds-18*fissure;
                        }
                    } else if(proto==='magic-hub') {
                        const seam=step(.48,.038,Math.abs(folds+.18*shelf));
                        r=163+53*seam; g=151+28*seam; b=119-27*seam;
                        a*=seam*.78;
                    } else {
                        // 绿洲、灵泉、飞瀑和悬岛的凝水只润泽低地与附近谷岸。
                        const damp=step(-.66,.58,shelf+.49*mass+.28*grain+.95*(1-bank));
                        const bluff=step(.065,.26,slope);
                        r=171-67*damp; g=163-25*damp; b=109-30*damp;
                        a*=.31+.62*damp;
                        trees=damp*(1-bluff)*.82;
                    }
                    if(sterile && a>.46)suitable[k]=0;
                    if(suitable[k])continue;
                    if(sterile) {
                        forest[k]*=1-a*.85;
                    } else if(trees>0) {
                        forest[k]+=(Math.max(forest[k],trees*bank*step(5,116,roadDist[k]))-forest[k])*a;
                    }
                }
                pixels[off]+=(r+shade-pixels[off])*a;
                pixels[off+1]+=(g+shade-pixels[off+1])*a;
                pixels[off+2]+=(b+shade-pixels[off+2])*a;
            }
        }
    }
    return {paint,riftField};
})();

