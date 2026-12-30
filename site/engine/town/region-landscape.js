/* 按世界取样生成实景外围。与城图共用线程、地貌配色和随机种子。距离单位为米。 */
self.RegionLandscape = (() => {
    'use strict';
    const mix = (a,b,t) => a + (b-a)*t;
    const sat = x => Math.max(0, Math.min(1, x));
    const step = (a,b,x) => { const t=sat((x-a)/(b-a)); return t*t*(3-2*t); };
    const radius = (x,y) => Math.max(Math.abs(x),Math.abs(y));

    // 量出线路穿过四条边的位置、宽度和出城方向。一个长线段可有两个交点。
    function crossings(lines,stride,B) {
        const out=[];
        for(const line of lines) {
            const pts=line.pts || line;
            for(let i=stride;i<pts.length;i+=stride) {
                const x=pts[i-stride],y=pts[i-stride+1],dx=pts[i]-x,dy=pts[i+1]-y;
                if(Math.max(radius(x,y),radius(pts[i],pts[i+1]))<B)continue;
                for(const side of [-B,B])for(const vertical of [false,true]) {
                    const d=vertical?dx:dy;
                    if(!d)continue;
                    const t=(side-(vertical?x:y))/d;
                    if(t<0 || t>1 || Math.abs(vertical?y+dy*t:x+dx*t)>B)continue;
                    const len=Math.hypot(dx,dy)*Math.sign(d*side);
                    const w=stride===3?mix(pts[i-1],pts[i+2],t):line.w;
                    out.push({x:x+dx*t,y:y+dy*t,tx:dx/len,ty:dy/len,w,segment:i,t});
                }
            }
        }
        return out;
    }
    // 世界河网在数据分块处可能把同一条河切为数段，只连接相邻、同向、近等宽的末端和起点。
    function joinRivers(lines,half) {
        const connectors=[],claimed=new Set();
        for(const a of lines) {
            const u=a.pts, i=u.length-3,x=u[i],y=u[i+1],w=u[i+2];
            if(i<3 || radius(x,y)>half)continue;
            let best=null,limit=Math.min(3000,Math.max(1100,36*w));
            for(const b of lines) {
                if(b===a || claimed.has(b))continue;
                const v=b.pts, dx=v[0]-x,dy=v[1]-y,d=Math.hypot(dx,dy);
                if(d>=limit || Math.abs(w-v[2])>.1*w || v.length<6)continue;
                const along=(tx,ty)=>(tx*dx+ty*dy)/(Math.hypot(tx,ty)*d||1);
                const sharedCut=(Math.abs(dx)<1 || Math.abs(dy)<1) && Math.abs(w-v[2])<w*.03;
                if(!sharedCut && d>w*.4 && (along(x-u[i-3],y-u[i-2])<-.25 || along(v[3]-v[0],v[4]-v[1])<-.25))continue;
                best=b;limit=d;
            }
            if(!best)continue;
            claimed.add(best);
            if(limit<.1)continue;
            const v=best.pts;
            connectors.push({pts:[x,y,w,v[0],v[1],v[2]]});
        }
        return lines.concat(connectors);
    }
    function routes(region,state,river,noise) {
        const {site,skeleton:sk}=state, H=site.half,B=river?H*.995:H, stride=river?3:2;
        const outlets=crossings(river?site.rivers:sk.roads,stride,B);
        const paths=[];
        if(river && site.fine) {
            // 河床受地势约束，出图时的水面宽度可能已与世界河宽不同。
            const {nf,cf,kind}=site.fine;
            for(const p of outlets) {
                const along=Math.abs(p.x)>Math.abs(p.y)?'y':'x';
                const i=Math.round((p.x+H)/cf),j=Math.round((p.y+H)/cf);
                const stride=along==='x'?1:nf;
                const k=i+j*nf, axis=along==='x'?i:j;
                // 只量当前边上连续的河床，不能跨过角点把下一行的水也算进来。
                if(kind[k]!==3)continue;
                let a=0,b=0;
                while(a>-axis && kind[k+(a-1)*stride]===3)a--;
                while(b<nf-1-axis && kind[k+(b+1)*stride]===3)b++;
                if(b-a<2)continue;
                p[along]=(axis+(a+b)*.5)*cf-H;
                const normal=along==='x'?p.ty:p.tx;
                p.w=(b-a+1)*cf*Math.max(.48,Math.abs(normal));
            }
        }
        for(const line of river?joinRivers(region.rivers,region.frame.half):region.roads) {
            const a=line.pts,anchors=crossings([line],stride,B);
            for(const anchor of anchors) {
                let best=H*1.05;
                for(const p of outlets) {
                    const gap=Math.hypot(anchor.x-p.x,anchor.y-p.y);
                    if(gap<best){best=gap;anchor.match=p;}
                }
                if(anchor.match)anchor.match.used=true;
            }
            const path=[];
            for(let i=stride;i<a.length;i+=stride) {
                const x=a[i-stride],y=a[i-stride+1],dx=a[i]-x,dy=a[i+1]-y;
                const len=Math.hypot(dx,dy);
                if(len<.1)continue;
                const n=Math.ceil(len/(river?42:70));
                // 出口本身必须是折线顶点。等间距采样容易在接头处切弯。
                const samples=[];
                for(let j=path.length?1:0;j<=n;j++)samples.push(j/n);
                for(const end of anchors)if(end.segment===i && end.match && end.t>0 && end.t<1)samples.push(end.t);
                samples.sort((a,b)=>a-b);
                for(const t of samples) {
                    const j=t*n,u=x+dx*t,v=y+dy*t;
                    let w=river?mix(a[i-1],a[i+2],t):line.cls==='trunk'?7.5:line.cls==='regional'?5.5:3.6;
                    let X=u,Y=v,nearest=Infinity;
                    for(const end of anchors)if(end.match) {
                        const dist=Math.hypot(end.x-u,end.y-v);
                        if(dist>=nearest)continue;
                        nearest=dist;
                        const p=end.match;
                        const f=1-step(0,Math.max(2000,H*1.45),dist);
                        const tangent=(1-step(0,river?620:1020,dist))*((u-end.x)*end.tx+(v-end.y)*end.ty);
                        X=u+(p.x-end.x)*f+(p.tx-end.tx)*tangent;
                        Y=v+(p.y-end.y)*f+(p.ty-end.ty)*tangent;
                        if(p.w>0)w=mix(w,p.w,f);
                    }
                    const bend=step(50,910,nearest)*Math.min(1,Math.min(j,n-j)*.18);
                    const wobble=(river?225:104)*bend*(noise(u/1270,v/1270)+.29*noise(u/385+5,v/385));
                    const sign=Math.abs(dx)>Math.abs(dy)?Math.sign(dx):Math.sign(dy);
                    path.push({x:X-sign*dy/len*wobble,y:Y+sign*dx/len*wobble,w});
                }
            }
            if(path.length>1) {
                if(river) {
                    // 在细图以外将折线折角柔化，保留原始首尾交点。
                    for(let pass=0;pass<5;pass++) {
                        let prev=path[0];
                        for(let i=1;i<path.length-1;i++) {
                            const p=path[i],next=path[i+1];
                            const t=.25*step(B,B+260,radius(p.x,p.y));
                            path[i]={x:p.x+t*(prev.x+next.x-2*p.x),y:p.y+t*(prev.y+next.y-2*p.y),w:p.w};
                            prev=p;
                        }
                    }
                }
                paths.push(path);
            }
        }
        return {paths,ends:river?crossings(sk.creeks,3,B):outlets.filter(p=>!p.used)};
    }
    function stroke(c, paths, color, extra, scale=1) {
        c.strokeStyle=color;
        c.lineCap=c.lineJoin='round';
        for(const path of paths) for(let i=1;i<path.length;i++) {
            const a=path[i-1],b=path[i];
            c.lineWidth=Math.max(1,(a.w+b.w)*.5*scale+extra);
            c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
        }
    }
    // 城址常为避水而偏离采样窗中心。以实际建成区限定过渡带，河流两岸分别保留。
    function builtDistance(ctx,sk,half,lfDist) {
        if(!half || sk.sitePlan?.kind!=='city')return null;
        const n=ctx.canvas.width, scale=n/(2*half);
        ctx.save();
        ctx.setTransform(scale,0,0,scale,n/2,n/2);
        ctx.lineJoin=ctx.lineCap='round';
        function mark(points,width=0) {
            if(!points || points.length<4)return;
            ctx.beginPath();
            ctx.moveTo(points[0],points[1]);
            for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
            if(!width) {ctx.closePath();ctx.fill();}
            ctx.lineWidth=Math.max(width,1/scale);
            ctx.stroke();
        }
        for(const block of sk.blocks)if(!block.village || block.suburb)mark(block.poly);
        for(const wall of sk.fort?.walls||[])mark(wall.pts,wall.w);
        for(const bridge of sk.bridges)mark(bridge.pts,bridge.w);
        for(const dock of sk.docks)mark(dock.poly);
        // 临水奇观独立占地。屋顶和栈桥伸到城郊过渡带时仍须保留完整的岸线与建筑。
        for(const plot of sk.wonderPrecincts)mark(plot.ring);
        ctx.restore();
        const ink=ctx.getImageData(0,0,n,n).data;
        const occupied=Uint8Array.from({length:n*n},(_,k)=>ink[4*k+3]>0?1:0);
        return lfDist(occupied,n,n,1);
    }
    // 沿法向延续岸坡。只外推短程，防止把窗口边缘的沙嘴拉成长条。
    function shoreJoin(f,H,noise,lfDist,deltaAngle) {
        const {nf,cf,kind,wd}=f;
        // 靠海一侧的分汊是开口水域。内陆河由河网续接，池塘不向外延伸。
        // 距离也要重新量到海湖，否则河床附近的低值会被岸线扰动打穿。
        let distance=wd;
        if(kind.includes(3) || kind.includes(4)) {
            const cs=deltaAngle==null ? 0 : Math.cos(deltaAngle), sn=deltaAngle==null ? 0 : Math.sin(deltaAngle);
            const sea=kind.map((type,k)=>type===1 || type===2 ||
                type===3 && cs*((k%nf)*cf-H)+sn*((k/nf|0)*cf-H)>0 ? 1 : 0);
            distance=lfDist(sea,nf,nf,cf);
            for(let k=0;k<sea.length;k++)if(sea[k])distance[k]=wd[k];
        }
        const read=(x,y)=>{
            const u=Math.min(nf-1.00001,Math.max(0,(x+H)/cf)), v=Math.min(nf-1.00001,Math.max(0,(y+H)/cf));
            const k=(u|0)+(v|0)*nf;
            return mix(mix(distance[k],distance[k+1],u%1),mix(distance[k+nf],distance[k+nf+1],u%1),v%1);
        };
        return (x,y,outer)=>{
            const a=Math.max(-H,Math.min(H,x)), b=Math.max(-H,Math.min(H,y));
            const d=Math.hypot(x-a,y-b);
            if(!d)return read(a,b);
            const width=Math.min(1450,.76*H)*(1+.24*noise(x/610+2,y/620));
            if(d>=width)return outer;
            const edge=read(a,b), span=Math.max(42,5*cf);
            const slope=(edge-read(a+(a-x)*span/d,b+(b-y)*span/d))/span;
            const bend=noise(x/236,y/257)*72+noise(x/89-2,y/96)*22+noise(x/34,y/41)*6;
            const drift=Math.max(-1,Math.min(1,slope))*105*Math.tanh(d/105);
            const local=edge+drift+bend*step(0,175,d);
            const t=step(0,width,d);
            return mix(Math.max(-1200,Math.min(1200,local)),Math.max(-1200,Math.min(1200,outer)),t);
        };
    }

    // 追到河口前方的实际海域。入海岬角向两侧后退，在陆架上逐渐转回世界岸线。
    function deltaBay(H,R,cell,angle,land,noise) {
        const cs=Math.cos(angle), sn=Math.sin(angle);
        let end=0, turn=0;
        for(let d=H;d<.72*R && !end;d+=cell*.5) {
            for(const t of [0,-.24,.24,-.5,.5,-.84,.84,-1.25,1.25]) {
                if(land(d*(cs-t*sn),d*(sn+t*cs))<=0){end=d;turn=t;break;}
            }
        }
        const mouth=Math.max(H*2.6,end);
        return (x,y,outer)=>{
            const along=x*cs+y*sn, across=y*cs-x*sn;
            const radial=Math.hypot(x,y);
            if(radial>mouth*1.7+5*H)return outer;
            // 主槽从分流口向外海转弯，末端用到轴线端点的距离收口，不能按纵向坐标截断。
            const run=Math.max(0,Math.min(mouth,along));
            const bend=turn*run*step(.72*H,mouth,run);
            const side=Math.abs(across-bend);
            const bar=noise(x/1310,y/1710)*263+noise(x/636,y/810)*152+
                noise(x/288+3,y/275)*79+noise(x/128,y/137)*32;
            const shore=H*(.38-.76*step(.18*H,2.66*H,side))-along+bar;
            const width=1.85*H+.88*H*step(.65*H,4.4*H,run)+.24*H*noise(run/1520,4);
            const flank=Math.hypot(side,along-run)-width+bar;
            const bay=.5*(shore+flank+Math.hypot(shore-flank,H*.84));
            const world=1450*Math.tanh(outer/1450);
            const round=Math.max(0,H*.82-Math.abs(world-bay));
            const joined=Math.min(world,bay)-round*round/(4*H*.82);
            return mix(bay,joined,step(1.14*H,2.68*H,radial));
        };
    }

    // 水域以闭环传给近景。轴线穿过精细图的四边，向外逐步变疏，
    // 任意倍率下浅滩都取决于距岸距离，不会被区域图的像素宽度拉成黑带。
    function waterRings(level,res,unit,H,join,tools) {
        const R=res*.5*unit;
        const ticks=[];
        if(join) {
            const count=Math.ceil(H/Math.max(5,H/224)), cell=H/count;
            for(let i=0;i<=count;i++)ticks.push(i*cell);
            for(let a=H,d=cell;a<H+unit*3;d=Math.min(unit,d*1.18))ticks.push(a+=d);
        }
        for(let i=0;i<res/2;i++){
            const x=(i+.5)*unit;
            if(!join || x>ticks.at(-1)+unit*.5)ticks.push(x);
        }
        ticks.push(R+unit*.5);
        const axis=[...ticks.slice(join?1:0).reverse().map(x=>-x),...ticks];
        const n=axis.length, field=new Float32Array(n*n).fill(1);
        const pos=axis.map(v=>Math.max(0,Math.min(res-1.00001,(v+R)/unit-.5)));
        for(let j=1;j<n-1;j++) {
            const v=pos[j], row=(v|0)*res, y=axis[j];
            for(let i=1;i<n-1;i++) {
                const u=pos[i], k=row+(u|0), x=axis[i];
                let z=mix(mix(level[k],level[k+1],u%1),mix(level[k+res],level[k+res+1],u%1),v%1);
                if(join) {
                    const d=radius(x,y)-H;
                    if(d<unit*3)z=mix(join(x,y,z),z,step(0,unit*3,d));
                }
                field[i+j*n]=z;
            }
        }
        const world=t=>mix(axis[t|0],axis[Math.min(n-1,(t|0)+1)],t%1);
        return tools.marching(field,n,0).filter(line=>line.length>=6)
            .map(line=>Float32Array.from(tools.chaikin(line.map(world),1)));
    }

    function paint(region,state,tools,surface) {
        // 大湖、远古地貌和远离胜景核心的地表只有世界采样，不挖出城图窗口。
        if(surface)state={site:{half:0,rivers:[]},skeleton:{
            landscape:surface,params:{seed:region.seed},axes:{},trees:[],creeks:[],roads:[],blocks:[],fields:{off:[],pts:[],tone:[]}
        }};
        const {rng,noise2,hash32,landscapeArt,lfDist}=tools;
        const {site,skeleton:sk}=state;
        const nomad=sk.city?.regime==="nomad";
        const H=site.half,{half:R,n,cell}=region.frame,cl=region.climate;
        const seed=hash32(sk.params.seed,'region'), random=rng(seed), noise=noise2(seed);
        const art=landscapeArt(sk.landscape);
        const res=1280, unit=R*2/res;
        const grid=new OffscreenCanvas(res,res), g=grid.getContext('2d',{willReadFrequently:true});
        const {paths:rivers,ends:heads}=routes(region,state,true,noise);
        const {paths:roads,ends:exits}=routes(region,state,false,noise);
        const at=(x,y)=>Math.min(res-1,Math.max(0,Math.floor((x+R)/unit)))+
                         res*Math.min(res-1,Math.max(0,Math.floor((y+R)/unit)));
        const sample=(a,x,y)=>{
            const u=Math.max(0,Math.min(n-1.0001,(x+R)/cell)), v=Math.max(0,Math.min(n-1.0001,(y+R)/cell));
            const i=u|0,j=v|0,k=i+j*n;
            return mix(mix(a[k],a[k+1],u-i),mix(a[k+n],a[k+n+1],u-i),v-j);
        };
        function mask(lines) {
            g.setTransform(1/unit,0,0,1/unit,res/2,res/2);
            g.clearRect(-R,-R,2*R,2*R);
            stroke(g,lines,'black',unit*.7);
            const raw=g.getImageData(0,0,res,res).data;
            return Uint8Array.from({length:res*res},(_,i)=>raw[i*4+3]>42?1:0);
        }
        const wet=mask(rivers);
        const shoreLevel=new Float32Array(wet.length);
        const terrain=new Float32Array(wet.length), forest=new Float32Array(wet.length);
        const open=new Uint8Array(wet.length), suitable=new Uint8Array(wet.length);
        const upland=self.RegionBiomes.dryRelief(region,noise,seed,tools);
        const natural=site.input?.city.naturalSite;
        const survey=natural && sk.cityMesh;
        const lake=surface?.natural==='nat-greatlake';
        const deltaSite=natural?.proto==='nat-delta';
        const strait=natural?.proto==='nat-strait';
        // 仅延续这四处有外海开口的近景。海向与精细地形一致，向外量至世界海岸。
        const fjord=natural?.proto==='nat-icefjord';
        const inlet=fjord || ['nat-arches','nat-mangrove','magic-tidemeadow'].includes(natural?.proto);
        const bearing=inlet ? natural.geoMeta.seaHeading : 0;
        const seaX=Math.cos(bearing), seaY=Math.sin(bearing);
        let mouth=H;
        if(inlet)while(mouth<R*.72 && sample(region.land,seaX*mouth,seaY*mouth)>0)mouth+=cell*.5;
        const heading=natural?.geoMeta.heading || 0, cs=Math.cos(heading), sn=Math.sin(heading);
        const bay=deltaSite && deltaBay(H,R,cell,heading,(x,y)=>sample(region.land,x,y),noise);
        const join=site.fine && shoreJoin(site.fine,H,noise,lfDist,deltaSite ? heading : undefined);
        let low=Infinity;
        for(let j=0,k=0;j<res;j++) for(let i=0;i<res;i++,k++) {
            const x=(i+.5)*unit-R, y=(j+.5)*unit-R;
            const relief=sample(region.elevation,x,y);
            const coast=sample(region.land,x,y);
            const r=radius(x,y);
            let shore=coast*320;
            if(lake && Math.abs(shore)<1350) {
                const inlet=noise(x/920,y/1690+4);
                const bay=noise(x/1640+5,y/1510)*325+noise(x/470,y/460)*116+
                    225*step(.21,.72,inlet)-86*step(.12,.48,noise(x/290,y/650));
                shore+=bay*(1-step(270,1350,Math.abs(shore)))*(1-step(9500,18000,r));
            }
            if(bay)shore=bay(x,y,shore);
            // 海峡两岸从实景的岬角向真实海岸方向延伸，沿水道方向的两头始终开口。
            // 陆架与深海的海拔相差很大，按距岸的米数过渡，避免深海把两岸切成方块。
            if(strait && r<22000) {
                const u=x*cs+y*sn, v=y*cs-x*sn, side=Math.sign(v);
                const arc=u+side*310+.20*v+noise(x/1590,y/2200)*520;
                const mouth=step(.65*H,3.5*H,Math.abs(u));
                const bend=H*.087*Math.sin(u/(H*.34))+130*noise(x/650,y/510);
                const throat=site.input._siteStyle?.throat ?? H*.12;
                const headland=H*.27*step(0,H*.74,Math.abs(u+(v>0?H*.11:-H*.08)));
                const bank=Math.abs(v+bend)-throat-headland-mouth*(.33*Math.abs(arc)-145*noise(x/790,y/760));
                const point=H*1.21+Math.abs(v)*.78-Math.abs(arc)+600*noise(x/1200,y/830);
                const reach=15200+3900*noise(x/6000+23,y/4200)-Math.abs(v);
                const cape=Math.min(bank,point,reach)+noise(x/295,y/340)*103;
                shore=mix(cape,Math.max(-1400,Math.min(1400,shore)),step(10500,21600,r));
            }
            // 海岸从精细海陆距离场向外续接，海湾的形状随距离逐渐服从世界地形，并在城外补充多尺度自然海岸微弯曲。
            if(!strait && Math.abs(shore)<1800) {
                const outerFade=step(H,H+1100,Math.hypot(x,y));
                const microCoast=(noise(x/520+11,y/520-7)*96+noise(x/185-5,y/185+9)*38)*(1-step(350,1750,Math.abs(shore)));
                shore+=microCoast*outerFade;
            }
            if(inlet && r>H && r<mouth+4800) {
                const v=x*seaX+y*seaY, u=x*seaY-y*seaX;
                const bend=247*noise(v/1900,3.1)+98*noise(x/870,y/710);
                const section=Math.abs(u+bend);
                const lead=fjord ? section-.151*H-.184*v :
                    Math.max(section-1.93*H-1.16*v,-v+343*noise(u/1820,v/1040));
                const bank=lead+94*noise(x/360,y/440)+176*noise(x/1200,y/990);
                const reach=1-step(mouth+1150,mouth+4800,Math.hypot(x,y));
                shore=Math.min(shore,mix(Math.min(1400,shore),bank,reach));
            }
            if(join && r<H+1850)shore=join(x,y,shore);
            shoreLevel[k]=shore;
            if(shore<=0) {open[k]=1;wet[k]=1;}
            const h=relief+noise(x/1250,y/1250)*19+noise(x/360,y/360)*5;
            terrain[k]=h+(upland && !open[k] ? upland(x,y,h)*step(0,1450,Math.hypot(x,y)) : 0);
            if(!open[k])low=Math.min(h,low);
        }
        // 世界路网折点投影到港城后，有时会从小海湾抄近路。在两岸之间沿干地寻路，
        // 仅替换被水截住的部分，不改原有岔口。找不到陆路的岛屿仍保留各自的岸上路段。
        function shoreRoad(a,b) {
            const start=at(a.x,a.y), goal=at(b.x,b.y);
            const span=Math.max(Math.abs(start%res-goal%res),Math.abs((start/res|0)-(goal/res|0)));
            if(span>240)return null;
            const margin=Math.max(12,Math.ceil(span*.62)), n=span+margin*2+1;
            const left=Math.min(start%res,goal%res)-margin, top=Math.min(start/res|0,goal/res|0)-margin;
            const node=k=>(k%res-left)+((k/res|0)-top)*n;
            const cost=new Float32Array(n*n).fill(Infinity);
            for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
                const x=left+i,y=top+j,k=y*res+x;
                if(x<0 || y<0 || x>=res || y>=res || open[k])continue;
                const bank=open[k+1] || open[k-1] || open[k+res] || open[k-res];
                cost[j*n+i]=1+(bank?1.3:0)+(wet[k] ? .5 : 0);
            }
            const cells=tools.astar(n,cost,node(start),node(goal),1);
            if(!cells)return null;
            const points=[a.x,a.y];
            for(const k of cells.slice(1,-1))points.push((left+k%n+.5)*unit-R,(top+(k/n|0)+.5)*unit-R);
            points.push(b.x,b.y);
            const curve=tools.chaikin(points,2), path=[];
            for(let i=2;i<curve.length-2;i+=2)path.push({x:curve[i],y:curve[i+1],w:a.w});
            return path;
        }
        // 在岸线高程的零点收河，不在最后一格陆地截断。少量搭接盖住描边。
        function coastValue(p) {
            const x=sat((p.x+R-unit*.5)/(unit*(res-1)))*(res-1.001);
            const y=sat((p.y+R-unit*.5)/(unit*(res-1)))*(res-1.001);
            const k=(x|0)+(y|0)*res;
            return mix(mix(shoreLevel[k],shoreLevel[k+1],x%1),
                mix(shoreLevel[k+res],shoreLevel[k+res+1],x%1),y%1);
        }
        function toCoast(lines) {
            const runs=[];
            for(const line of lines) {
                let a,za,run=[];
                for(const b of line) {
                    const zb=coastValue(b);
                    if(a && (za>0)!==(zb>0)) {
                        const overlap=Math.min(.4,Math.max(6,b.w*.35)/(Math.hypot(b.x-a.x,b.y-a.y)||1));
                        const t=sat(za/(za-zb)+(za>0?overlap:-overlap));
                        run.push({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),w:mix(a.w,b.w,t)});
                        if(za>0) { runs.push(run);run=[]; }
                    }
                    if(zb>0)run.push(b);
                    a=b;za=zb;
                }
                if(run.length>1)runs.push(run);
            }
            return runs;
        }
        function landRoads(lines) {
            const runs=[];
            for(const line of lines) {
                let run=[], gap=false;
                for(const p of line) {
                    if(open[at(p.x,p.y)]){gap=true;continue;}
                    if(gap && run.length) {
                        const detour=shoreRoad(run.at(-1),p);
                        if(detour)run.push(...detour);
                        else run=[];
                    }
                    gap=false;
                    if(!run.length)runs.push(run);
                    run.push(p);
                }
            }
            return runs.filter(run=>run.length>1);
        }
        const channels=toCoast(rivers),tracks=landRoads(roads);
        const waterDist=lfDist(wet,res,res,unit);
        // At the survey boundary continue the same spurs in metres, then taper into the world terrain.
        if(state.townSurface) {
            const limit=Math.min(res/2,Math.ceil((H+12400)/unit));
            for(let j=res/2-limit;j<res/2+limit;j++)for(let i=res/2-limit;i<res/2+limit;i++){
                const k=j*res+i;
                if(wet[k] || open[k])continue;
                const x=(i+.5)*unit-R, y=(j+.5)*unit-R;
                const blend=1-step(H+3200,H+12400,Math.hypot(x,y));
                const land=step(12,525,waterDist[k]);
                if(blend>0)terrain[k]=Math.max(0,terrain[k])+state.townSurface.townHills(x,y)*blend*land;
            }
        }
        // 当前打开的是自然奇观实景时，将城内塑造的峡谷、裂谷、海峡岬角、火山裙坡、雪峰余脉等真实地貌
        // 沿主轴与河道无缝延展至城外数公里，彻底消除 ±half 处的高程方糕台座与河道截断。
        const siteStyle=site.input?._siteStyle;
        if(natural && H>0 && site.fine) {
            const proto=siteStyle?.proto || natural.proto;
            const ang=siteStyle?.heading ?? heading;
            const ca=Math.cos(ang), sa=Math.sin(ang);
            const drop=siteStyle?.relief || natural.geoMeta?.reliefM || 150;
            const isCanyon=proto==='nat-canyon', isRift=proto==='nat-rift';
            const isWaterfall=proto==='nat-waterfall' || proto==='magic-fall';
            const summit=proto==='nat-summit';
            const isPeak=proto==='nat-volcano' || summit || proto==='nat-mesa';
            // Align the regional divide to the measured foot of the summit. Spread
            // the height difference along the ridgeline, well beyond the site grid.
            const foot=summit ? siteStyle.baseZ : 0;
            const isGlacier=proto==='nat-glacier' || proto==='magic-frost';
            const isOasis=proto==='nat-oasis';
            if(isCanyon || isRift || isWaterfall || isPeak || isGlacier || isOasis || strait) {
                const riverOnly=isCanyon || isWaterfall ? lfDist(mask(channels),res,res,unit) : null;
                const reachOut=isCanyon || isRift ? H+5800 : strait ? H+5200 : isPeak || isGlacier ? H+4600 : H+3800;
                for(let j=0,k=0;j<res;j++) for(let i=0;i<res;i++,k++) {
                    if(open[k])continue;
                    const x=(i+.5)*unit-R, y=(j+.5)*unit-R;
                    const rr=Math.hypot(x,y);
                    if((!summit && rr<H*.32) || rr>reachOut)continue;
                    const fadeOut=(1-step(H*.92,reachOut,rr))*step(.32*H,.85*H,rr);
                    const u=x*ca+y*sa, v=y*ca-x*sa;
                    if(isCanyon && riverOnly) {
                        // 沿出城河道继续下切峡谷谷槽，向外平滑收浅回归世界河谷，保证河流畅通无阻。
                        const rd=riverOnly[k];
                        const cutDepth=Math.min(drop*.72,Math.max(48,(siteStyle?.baseZ ?? terrain[k])-14));
                        const fan=step(H*.68,H+2800,rr);
                        const ravine=1-step(.015,.21,Math.abs(noise(x/680+7,y/740)+.19*noise(x/241,y/217)));
                        const wallSpan=246+144*fan+83*noise(x/560,y/560)+179*ravine;
                        const t=sat((rd-22)/wallSpan);
                        const canyonWall=1-(t*.65+(Math.floor(t*3)+step(.15,.85,(t*3)%1))/3*.35);
                        const rim=drop*(.24-.21*ravine)*Math.exp(-(((rd-wallSpan*1.18)/(wallSpan*.88))**2));
                        terrain[k]=Math.max(2,terrain[k]+(rim-cutDepth*canyonWall)*fadeOut);
                    } else if(isRift) {
                        const a=u/H, out=step(.72,2.9,Math.abs(a));
                        const axis=H*(.085*Math.sin(3.7*a+(siteStyle?.phase??0))+.055*Math.sin(6*a))
                            +out*(.12*u+198*noise(u/1400,2));
                        const b=(v-axis)/H;
                        const side=.11*noise(u/640,v/390)*out;
                        const left=-.17-.08*Math.sin(4*a+.2)+side;
                        const right=.23+.07*Math.cos(3*a-1)-side;
                        const trench=step(left-.14,left+.085,b)*(1-step(right-.11,right+.27,b));
                        const ledge=Math.exp(-(((b-right+.06)/.21)**2));
                        const spur=Math.exp(-(((b-left+.22)/.19)**2))*(.5+.46*noise(u/510,v/490));
                        terrain[k]=Math.max(2,terrain[k]+drop*(-.56*trench+.09*ledge+.22*spur)*fadeOut);
                    } else if(strait) {
                        // 海峡两岸岬角向外延伸平缓递减的高地丘陵，告别出框秒塌平滩。
                        const cape=step(0,260,shoreLevel[k])*(1-step(H*.55,reachOut,Math.abs(v)));
                        const hill=(52+28*noise(x/620,y/620)+14*noise(x/210,y/210))*cape*fadeOut;
                        terrain[k]+=hill;
                    } else if(summit) {
                        const a=u/H, b=v/H;
                        const bend=.25*noise(u/1370,v/1240)+.12*Math.sin(2.2*a);
                        const across=b-bend;
                        const shoulder=Math.exp(-.167*a*a-.407*across*across);
                        const ridge=Math.exp(-2.1*Math.abs(across))*(.84+.34*noise(u/530,v/750));
                        const branch=a+.45*across+.19*noise(v/820,u/760);
                        const spur=Math.exp(-2.6*Math.abs(branch-.68))*Math.exp(-.38*across*across);
                        const rib=Math.exp(-2.9*Math.abs(branch+.86))*Math.exp(-.51*across*across);
                        const flank=step(38,400,waterDist[k])*(1-step(H*1.65,reachOut,rr));
                        const outcrop=Math.exp(-2.6*Math.abs(across+.19*Math.sin(3.1*a)))*
                            (Math.exp(-(((a-1.37)/.36)**2))+.8*Math.exp(-(((a+1.57)/.43)**2)));
                        terrain[k]+=flank*((foot-terrain[k])*shoulder+H*(.15*ridge+.106*spur+.091*rib+.125*outcrop));
                    } else if(proto==='nat-volcano') {
                        // The breached rim feeds a sinuous lava tongue and smaller vents on the same fault.
                        const angle=siteStyle.breach, c=Math.cos(angle), s=Math.sin(angle);
                        const a=(u*c+v*s)/H, b=(v*c-u*s)/H+.13*noise(u/810,v/950);
                        const lobe=step(.12,.88,a)*(1-step(1.44,3.3,a))*Math.exp(-((b/(.19+.09*Math.max(0,a)))**2));
                        const neck=Math.hypot((a-1.54)/.6,(b+.46)/.51);
                        const cone=Math.exp(-neck*neck*1.62)-.26*Math.exp(-neck*neck*27);
                        const spur=Math.hypot((a+1.36)/.87,(b-.32+.16*a)/.42);
                        const vent=Math.exp(-spur*spur*1.27)*(.84+.41*noise(u/420,v/370));
                        const slope=Math.exp(-.68*rr/H)*(.63+.37*noise(u/630,v/610));
                        const foot=step(2.65*H,.48*H,rr);
                        const lift=siteStyle.height*(.56*slope+.16*lobe+.49*cone+.34*vent);
                        terrain[k]+=(lift+.6*(siteStyle.baseZ-terrain[k])*foot)*fadeOut*step(0,230,waterDist[k]);
                    } else if(proto==='nat-mesa') {
                        const a=u/H, b=v/H-siteStyle.skew*a+.09*noise(u/480,v/530);
                        const bed=.58-Math.abs(b+.17*Math.sin(a*2.1))+.24*noise(u/790,v/430);
                        const edge=bed-.43*Math.abs(noise(u/875,v/740))+.085*noise(u/371,v/265);
                        const talus=.19*step(-.41,.14,edge)+.23*step(-.04,.09,edge)+.22*step(.19,.27,edge);
                        // Isolated caps follow the bedding plane where erosion spared the hard layer.
                        const outcrop=Math.min(Math.hypot((a-1.48)/.51,(b+.48)/.33),
                            Math.hypot((a+1.28)/.42,(b-.4)/.29))+.21*noise(u/325,v/211);
                        const remnant=.21*step(1.57,.6,outcrop)+.39*step(.83,.47,outcrop);
                        const bench=(siteStyle.topZ-siteStyle.baseZ)*Math.max(talus,remnant);
                        const foot=step(2.26*H,.58*H,rr);
                        terrain[k]+=(bench+.52*(siteStyle.baseZ-terrain[k])*foot)*fadeOut*step(0,205,waterDist[k]);
                    } else if(isGlacier) {
                        const axis=.14*H*Math.sin(2.6*u/H)+121*noise(u/1100,2);
                        const bank=Math.abs(v-axis)/H;
                        const wall=step(.16,.65,bank)*(1-step(.72,2.4,bank));
                        const trough=(1-step(.18,.52,bank))*Math.tanh(u/H);
                        terrain[k]+=(wall*(126+60*noise(x/610,y/685))-52*trough)*fadeOut;
                    } else if(isWaterfall) {
                        const along=u+step(70,730,Math.abs(v))*180*noise(x/583,y/623);
                        const shelf=.57-step(-140,183,along);
                        const valley=1-step(120,1270,riverOnly[k]);
                        const terrace=1-step(170,1970,Math.abs(v));
                        const shift=drop*shelf*(.59*terrace+.41*valley);
                        terrain[k]=Math.max(2,terrain[k]+shift*fadeOut);
                    } else if(isOasis) {
                        const drift=v/64+u/182+2.5*noise(u/540,v/370);
                        const dune=(18+11*noise(u/470,v/410))*Math.pow(.5+.5*Math.cos(drift+.45*Math.sin(drift)),2);
                        terrain[k]+=dune*fadeOut;
                    }
                }
            }
        }
        // 主脊、支脉、冲沟都使用米制世界坐标，距离只控制强度，不沿实景的四条边造山。
        if(survey){
            const proto=siteStyle?.proto||natural.proto;
            const mountain=fjord || ['nat-summit','nat-volcano','nat-glacier','magic-frost'].includes(proto);
            const broken=['nat-rift','nat-mesa','nat-canyon','nat-waterfall','magic-fall','magic-rift'].includes(proto);
            const lowland=['nat-delta','nat-reef','nat-oasis','magic-maelstrom','magic-storm'].includes(proto);
            const strength=proto==='nat-summit'?165:mountain?134:broken?83:strait?91:lowland?10:57;
            const angle=siteStyle?.heading??heading;
            const ca=Math.cos(angle),sa=Math.sin(angle);
            const ridges=(a,b)=>.36-Math.hypot(.09,noise(a,b));
            const count=Math.ceil((H+13500)/unit);
            for(let j=Math.max(0,res/2-count);j<Math.min(res,res/2+count);j++)
            for(let i=Math.max(0,res/2-count);i<Math.min(res,res/2+count);i++){
                const k=i+j*res;
                if(open[k])continue;
                const x=(i+.5)*unit-R, y=(j+.5)*unit-R, r=Math.hypot(x,y);
                if(r>H+13500)continue;
                const a=x*ca+y*sa,b=y*ca-x*sa;
                const u=a+440*noise(x/1270,y/930+17),v=b+310*noise(y/860,x/1120-4);
                const crest=ridges(u/1700,v/810);
                const branch=ridges((v+.53*u)/425,(u-.2*v)/930);
                const crag=ridges((a+v*.68)/206,(b-u*.45)/182);
                const banks=step(10,strait?420:260,waterDist[k]);
                const blend=step(.25*H,1.18*H,r)*(1-step(H+4500,H+13500,r));
                const elevation=terrain[k];
                const amp=strength*banks*blend;
                const ridge=1.24*crest+.55*branch+.21*crag+.07*noise(a/125,b/146);
                terrain[k]=Math.max(1,elevation+amp*(ridge+.19));
                // 岬角高地从水线向内渐升，不受原先洋底的负高程影响。
                if(strait)terrain[k]=Math.max(terrain[k],banks*(110+54*branch+31*crag+68*noise(u/920,v/700))*blend);
            }
        }
        if(lake) {
            for(let k=0;k<terrain.length;k++){
                if(open[k] || waterDist[k]>4100)continue;
                const x=(k%res+.5)*unit-R,y=(Math.floor(k/res)+.5)*unit-R;
                const bank=step(28,840,waterDist[k])*(1-step(1700,4100,waterDist[k]));
                const ridge=.53-Math.abs(noise(x/1480,y/970+noise(x/740,y/910)*.61));
                const marsh=step(-.22,.31,noise(x/1350+6,y/1180)+.29*noise(x/430,y/675));
                terrain[k]+=bank*(1-.76*marsh)*Math.max(0,71+167*ridge+31*noise(x/354,y/410));
            }
        }
        if(survey) {
            // 在混合区内量出实景高程与区域地形的差值。只把宽脊和谷肩带到外侧，
            // 由区域地形保留远处细节。水下点和岸边都不参与抬升。
            const f=site.fine, count=72, tau=2*Math.PI;
            const delta=new Float32Array(count), smooth=new Float32Array(count);
            const limit=Math.min(520,.38*H);
            for(let i=0;i<count;i++) {
                const a=tau*i/count;
                let total=0, weight=0;
                for(const t of [.51,.6,.69,.78]) {
                    const x=H*t*Math.cos(a), y=H*t*Math.sin(a), k=at(x,y);
                    const q=Math.round((y+H)/f.cf)*f.nf+Math.round((x+H)/f.cf);
                    if(open[k] || f.kind[q] || f.wd[q]<32)continue;
                    const w=step(32,185,f.wd[q])*step(0,235,waterDist[k]);
                    total+=w*Math.max(-limit,Math.min(limit,f.dem[q]-terrain[k]));
                    weight+=w;
                }
                delta[i]=total/Math.max(1,weight);
            }
            for(let i=0;i<count;i++) {
                for(let j=-3;j<=3;j++)smooth[i]+=delta[(i+j+count)%count]*(4-Math.abs(j))/16;
            }
            const reach=Math.min(H*3.2,H+3700), span=Math.min(res/2,Math.ceil(reach/unit));
            for(let j=res/2-span;j<res/2+span;j++)for(let i=res/2-span;i<res/2+span;i++) {
                const k=j*res+i;
                if(open[k] || waterDist[k]<24)continue;
                const x=(i+.5)*unit-R, y=(j+.5)*unit-R, r=Math.hypot(x,y);
                if(r<.35*H || r>=reach)continue;
                const outer=step(.68*H,reach,r);
                const angle=Math.atan2(y,x)+.31*outer*noise(x/1170,y/1140);
                const p=count*(1+angle/tau), index=Math.floor(p);
                const offset=mix(smooth[index%count],smooth[(index+1)%count],p-index);
                const fade=step(.35*H,.74*H,r)*(1-outer)*step(24,230,waterDist[k]);
                terrain[k]=Math.max(1,terrain[k]+.74*offset*fade);
            }
        }
        // 局部路网的出口先找可达的终点，再沿地势回溯。这里与城市街道共用寻路和曲线细分。
        const paths=[],streams=[],springs=[],outlets=[];
        const arch=[1,-1,res,-res,res+1,res-1,-res+1,-res-1];
        const junctions=new Map();
        for(const run of tracks)for(const p of run)junctions.set(at(p.x,p.y),p);
        // 不给路尾虚构村庄。坝肩和没有田区可达的出城路共用干地寻路。
        // 只接本侧可达路网，孤立荒地取沿出城方向的图边，岛屿取最远的可达岸边。
        let roadCost;
        function connectRoad(p,dam=false) {
            let start=at(p.x+p.tx*105,p.y+p.ty*105);
            if(!roadCost) {
                roadCost=new Float32Array(wet.length).fill(Infinity);
                for(let j=1;j<res-1;j++)for(let i=1;i<res-1;i++){
                    const k=j*res+i;
                    if(wet[k])continue;
                    const x=(i+.5)*unit-R,y=(j+.5)*unit-R;
                    if(radius(x,y)<H)continue;
                    const rise=Math.abs(terrain[k+1]-terrain[k-1])+Math.abs(terrain[k+res]-terrain[k-res]);
                    roadCost[k]=1.4+rise/unit*2+.4*noise(x/700,y/700)+Math.max(0,1-waterDist[k]/180);
                }
            }
            if(!Number.isFinite(roadCost[start])) {
                // 岸边斜着出城时，射线可能先碰到水面或落回城内格。
                const k=at(p.x,p.y);
                start=[k,...arch.map(d=>k+d)].find(v=>Number.isFinite(roadCost[v]));
                if(start===undefined)return false;
            }
            const goals=dam ? tracks.map(run=>{
                let best=null,d=Infinity;
                for(const q of run) {
                    if(!Number.isFinite(roadCost[at(q.x,q.y)]))continue;
                    const dist=Math.hypot(q.x-p.x,q.y-p.y);
                    if(dist<d){best=q;d=dist;}
                }
                return {best,d};
            }).filter(g=>g.best).sort((a,b)=>a.d-b.d).slice(0,3) : [{best:null}];
            for(const goal of goals) {
                let q=goal.best;
                if(!q) {
                    // 按陆上距离找前方最近的道路。跳过城边的短接点，避免小环路。
                    const seen=new Uint8Array(wet.length), todo=new Uint32Array(wet.length);
                    todo[0]=start;seen[start]=1;
                    let score=-Infinity;
                    for(let i=0,n=1;i<n;i++) {
                        const k=todo[i], x=(k%res+.5)*unit-R,y=((k/res|0)+.5)*unit-R;
                        const dx=x-p.x,dy=y-p.y;
                        if(junctions.has(k) && dx*p.tx+dy*p.ty>=0 && radius(x,y)>H+Math.max(1600,H*.75)) {
                            q=junctions.get(k);break;
                        }
                        const v=dx*p.tx+dy*p.ty-Math.abs(dx*p.ty-dy*p.tx)+(radius(x,y)>R-2*unit?3*R:0);
                        if(v>score){score=v;q={x,y};}
                        for(let d=0;d<4;d++) {
                            const a=k+arch[d];
                            if(seen[a] || !Number.isFinite(roadCost[a]))continue;
                            seen[a]=1;todo[n++]=a;
                        }
                    }
                }
                const nodes=tools.astar(res,roadCost,start,at(q.x,q.y),dam?1:1.6,wet.length);
                if(!nodes)continue;
                const chain=[p.x,p.y];
                let target=q;
                for(const k of nodes) {
                    if(junctions.has(k)){target=junctions.get(k);break;}
                    chain.push((k%res+.5)*unit-R,((k/res|0)+.5)*unit-R);
                }
                if(!goal.best && !junctions.has(at(target.x,target.y)) && radius(target.x,target.y)>R-2*unit) {
                    const x=Math.abs(target.x)>R-2*unit ? Math.sign(target.x)*R : target.x;
                    const y=Math.abs(target.y)>R-2*unit ? Math.sign(target.y)*R : target.y;
                    if(!wet[at(x,y)])target={x,y};
                }
                chain.push(target.x,target.y);
                // 栅格只决定走廊。用数百米内的路段拟合弯道，入口保持原路切向，
                // 两头的坐标不参与平滑，靠水的弯道不能抄近路。
                const dry=(x,y)=>radius(x,y)>=H && !wet[at(x,y)];
                const canMove=(i,x,y)=>{
                    if(!dry(x,y))return false;
                    for(const j of [i-2,i+2]) {
                        const n=Math.ceil(Math.hypot(chain[j]-x,chain[j+1]-y)*3/unit);
                        for(let t=1;t<n;t++)if(!dry(mix(x,chain[j],t/n),mix(y,chain[j+1],t/n)))return false;
                    }
                    return true;
                };
                for(let pass=0;pass<4;pass++) {
                    const src=chain.slice();
                    for(let i=2;i<chain.length-2;i+=2) {
                        let x=0,y=0;
                        for(let j=-12;j<=12;j+=2) {
                            const k=Math.min(chain.length-2,Math.max(0,i+j));
                            x+=src[k]; y+=src[k+1];
                        }
                        const d=i/2*unit, blend=step(0,340,d);
                        x=mix(p.x+p.tx*d,x/13,blend);
                        y=mix(p.y+p.ty*d,y/13,blend);
                        if(canMove(i,x,y)){chain[i]=x;chain[i+1]=y;}
                    }
                }
                for(let i=2;i<chain.length-2;i+=2) {
                    const x=chain[i],y=chain[i+1],angle=Math.atan2(chain[i+3]-chain[i-1],chain[i+2]-chain[i-2]);
                    const f=step(0,14,Math.min(i,chain.length-2-i));
                    const offset=f*Math.min(1,waterDist[at(x,y)]/240)*(135*noise(x/980,y/980)+28*noise(x/347,y/347));
                    const u=x-Math.sin(angle)*offset,v=y+Math.cos(angle)*offset;
                    if(canMove(i,u,v)){chain[i]=u;chain[i+1]=v;}
                }
                const smooth=tools.chaikin(chain,2,dry), line=[];
                for(let i=0;i<smooth.length;i+=2) {
                    line.push({x:smooth[i],y:smooth[i+1],w:mix(p.w,4,step(0,160,i))});
                }
                paths.push(line);
                return true;
            }
            return false;
        }
        function extend(p,creek) {
            if(!creek && sk.siteGeo?.dam && connectRoad(p,true))return;
            const range=creek?86:95, n=2*range+1, origin=range*n+range;
            const cost=new Float32Array(n*n), score=new Float32Array(n*n);
            const x0=p.x+p.tx*92,y0=p.y+p.ty*92;
            const X=k=>x0+(k%n-range)*unit, Y=k=>y0+(Math.floor(k/n)-range)*unit;
            const base=terrain[at(p.x,p.y)];
            for(let k=0;k<cost.length;k++) {
                const x=X(k),y=Y(k),a=at(x,y);
                if(radius(x,y)<H || wet[a]) {cost[k]=Infinity;continue;}
                const dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy),dot=(dx*p.tx+dy*p.ty)/Math.max(d,1);
                const ai=a%res, aj=(a/res)|0;
                const h=terrain[a];
                const tAt=(ci,cj)=>terrain[Math.max(0,Math.min(res-1,cj))*res+Math.max(0,Math.min(res-1,ci))];
                const slope=Math.hypot(tAt(ai+1,aj)-tAt(ai-1,aj),tAt(ai,aj+1)-tAt(ai,aj-1))/(2*unit);
                const hollow=(tAt(ai+2,aj)+tAt(ai-2,aj)+tAt(ai,aj+2)+tAt(ai,aj-2)-4*h)/4;
                const wood=noise(x/1700-19,y/1700)+.48*noise(x/510,y/510);
                const climb=(h-base)/Math.max(200,d);
                cost[k]=1+.7*(.5+.5*noise(x/410,y/410))+Math.min(9,slope*(creek?3:17))+.38*(1-dot)+
                    (creek?Math.min(3,Math.max(0,-hollow*.32-climb*7)):Math.max(0,wood)*.5);
                // 山泉偏好海拔较高的凹坡或林地。道路优先就近接入已有干道，绕开河道和海面。
                const siteScore=creek ?
                    Math.min(2.6,climb*54)+sat(hollow*.17)+Math.min(1,wood*.75)+.5*noise(x/440,y/440) :
                    (junctions.has(a)&&dot>.12?4.4:0)+sample(region.arable,x,y)*1.2-Math.min(1,slope*10)-Math.abs(wood)*.46;
                score[k]=siteScore+dot*(creek ? .55:1.9)-((d-(creek?2400+1300*noise(p.x/1100,p.y/1100):3850))/2450)**2;
            }
            cost[origin]=1;
            const distances=tools.dijkstra(n,cost,[origin]);
            let best=-Infinity,goal=origin;
            for(let k=0;k<cost.length;k++) {
                if(!Number.isFinite(distances[k]) || k===origin)continue;
                const d=Math.hypot(X(k)-p.x,Y(k)-p.y);
                const value=score[k]-.55*(distances[k]*unit-d)/1000;
                if(value>best){best=value;goal=k;}
            }
            if(goal===origin)return;
            const nodes=tools.astar(n,cost,origin,goal,1);
            if(!nodes) {
                if(!creek)outlets.push({p,line:[]});
                return;
            }
            const gx=X(goal),gy=Y(goal);
            const join=!creek && junctions.get(at(gx,gy));
            const end=join || {x:gx,y:gy};
            const pts=[p.x,p.y,x0,y0];
            for(let i=2;i<nodes.length-1;i+=2)pts.push(X(nodes[i]),Y(nodes[i]));
            pts.push(end.x,end.y);
            const smooth=tools.chaikin(pts,3);
            const line=[];
            for(let i=0;i<smooth.length;i+=2) {
                const x=smooth[i],y=smooth[i+1],f=i/(smooth.length-2);
                const a=Math.max(0,i-24),b=Math.min(smooth.length-2,i+24);
                const angle=Math.atan2(smooth[b+1]-smooth[a+1],smooth[b]-smooth[a]);
                const off=Math.sin(f*Math.PI)*(creek?1:.55)*(90*noise(x/385,y/385)+36*noise(x/150,y/150));
                const u=x-Math.sin(angle)*off,v=y+Math.cos(angle)*off;
                const w=creek?mix(p.w,1.4,step(.04,1,f)):mix(p.w,join?join.w:3.5,step(.2,1,f));
                line.push(wet[at(u,v)] || radius(u,v)<H ? {x,y,w}:{x:u,y:v,w});
            }
            if(creek) {
                // 溪流从坡地泉眼或浅潭引出。湿润的源区列入水系，耕地与后续道路都会避开它。
                const a=line.at(-2), angle=Math.atan2(end.y-a.y,end.x-a.x);
                streams.push(line);
                for(const q of line)wet[at(q.x,q.y)]=1;
                springs.push({x:gx,y:gy,angle});
            } else if(join) {
                paths.push(line);
                for(const q of line)junctions.set(at(q.x,q.y),q);
            } else outlets.push({p,line});
        }
        for(const p of heads)extend(p,true);
        for(const p of exits)extend(p,false);
        let roadDist=lfDist(mask([...tracks,...paths]),res,res,unit);
        const hasOpenWater=open.includes(1);
        const localShore=join && (site.fine.kind.includes(1) || site.fine.kind.includes(2));
        const coastlines=hasOpenWater ? waterRings(shoreLevel,res,unit,H,localShore && join,tools) : [];
        for(const run of channels) {
            const p=run.at(-1), prev=run.at(-2);
            if(!prev || radius(p.x,p.y)>=R || coastValue(p)<-unit)continue;
            let best=unit, hit;
            for(const line of coastlines)for(let j=2;j<line.length;j+=2) {
                const x=line[j-2], y=line[j-1], dx=line[j]-x, dy=line[j+1]-y;
                if(Math.abs(x-p.x)>unit*2 || Math.abs(y-p.y)>unit*2)continue;
                const t=sat(((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1));
                const u=x+dx*t-p.x, v=y+dy*t-p.y, d=Math.hypot(u,v);
                if(d<best && u*(p.x-prev.x)+v*(p.y-prev.y)>0) {
                    hit={x:p.x+u*1.12,y:p.y+v*1.12,w:p.w};
                    best=d;
                }
            }
            if(hit && best>1)run.push(hit);
        }
        const dryDist=lfDist(open.map(v=>1-v),res,res,unit);
        const image=g.createImageData(res,res), data=image.data;
        const barren=[0,1,7,8,12].includes(cl.biome);
        const arid=cl.precipMm<340 || [7,8].includes(cl.biome), snowline=cl.snowLineM;
        const vegetation=cl.veg;
        const inhabited = region.towns.filter(t=>t.pop>0 && t.id!==region.cityIndex);
        if (region.population>0) inhabited.push({x:sk.center[0],y:sk.center[1],pop:region.population});
        // 取实际耕地边缘、村落和聚落，从这些起点沿可通行地形向外扩张。
        const cultivated=new Float32Array(wet.length), cost=new Float32Array(wet.length);
        const canopyDensity=new Uint16Array(wet.length);
        for(let i=0;i<sk.trees.length;i+=3)canopyDensity[at(sk.trees[i],sk.trees[i+1])]++;
        const origins=[];
        const seedAt=(x,y,distance)=>{
            if(!Number.isFinite(x+y) || radius(x,y)>=R-unit)return;
            const k=at(x,y);
            if(distance>cultivated[k]) {cultivated[k]=distance;origins.push(k);}
        };
        for(const t of inhabited) seedAt(t.x,t.y,Math.min(10000,1000+Math.sqrt(t.pop)*36));
        const budget=Math.min(6400,region.irrigated?2900:720+Math.sqrt(region.population||0)*22);
        for(const i of sk.fields.off)seedAt(sk.fields.pts[i*2],sk.fields.pts[i*2+1],budget);
        for(const block of sk.blocks)if(block.village)seedAt(block.bbox[0],block.bbox[1],budget);
        const reclaimed=sk.fields.off.length>0 && cl.agri>.45 && cl.precipMm>550;
        const edge=H-unit*.85;
        const sea=[84,128,156], shelf=[146,186,184], snow=[233,233,221], sand=[218,202,160];
        const waterCanvas=hasOpenWater ? new OffscreenCanvas(res,res) : null;
        const waterCtx=waterCanvas ? waterCanvas.getContext('2d',{willReadFrequently:true}) : null;
        const waterImg=waterCtx ? waterCtx.createImageData(res,res) : null;
        const waterData=waterImg ? waterImg.data : null;
        for(let j=0,k=0;j<res;j++) for(let i=0;i<res;i++,k++) {
            const x=(i+.5)*unit-R,y=(j+.5)*unit-R;
            const h=terrain[k], z=Math.max(0,h-low), river=waterDist[k];
            const dx=(terrain[k+(i<res-1?1:0)]-terrain[k-(i>0?1:0)])/(2*unit);
            const dy=(terrain[k+(j<res-1?res:0)]-terrain[k-(j>0?res:0)])/(2*unit);
            const slope=Math.sqrt(dx*dx+dy*dy);
            const variation=noise(x/1700-19,y/1700)+noise(x/510,y/510)*.48+noise(x/150,y/150)*.25;
            const grain=(random()-.5)*6;
            const pasture=step(50,1300,roadDist[k]);
            const ice=step(snowline-80,snowline+90,h);
            const shade=(survey?0:Math.max(-37,Math.min(36,(dx+dy)*94)))+grain+variation*7;
            const treeless=[0,1,12].includes(cl.biome);
            let woodland=treeless ? 0 : step(.12,.76,variation+.22*pasture+.3*vegetation-.17+slope*.8) *
                (arid ? .1 + .75*(1-step(60,420,river)) : 1) * (1-ice)*step(0,85,roadDist[k])*step(0,95,river);
            // 以城内最后一带的实有林冠密度定外侧林缘，让原有树林沿山势长出去。
            const d=radius(x,y),dist=d-edge;
            if(sk.siteGeo?.dam) {
                // 坝岸的林隙跟随水系，树丛密度越过测图边界仍由相同的地形场决定。
                const glade=noise(x/460+18,y/460-22)+.5*noise(x/167,y/167);
                woodland*=.54+.46*step(-.72,.32,glade);
                woodland*=step(32,195,river+glade*46);
            } else if(H && !treeless && dist<1550 && !open[k]) {
                const a=edge/Math.max(edge,d);
                const q=at(x*a,y*a);
                const mass=(4*canopyDensity[q]+canopyDensity[q-1]+canopyDensity[q+1]+canopyDensity[q-res]+canopyDensity[q+res])/8;
                const f=step(-.55*H,Math.min(1150,H*.48)+variation*Math.min(H*.24,380),dist);
                const edgeMass=sat(mass/(natural ? 26 : 55));
                woodland=mix(Math.max(edgeMass,woodland*.55),woodland,f)*step(0,75,river);
            }
            if(upland && !open[k] && !wet[k] && !treeless && !barren) {
                // 干沟的背阴处留灌丛，迎风坡露出砾石。稀树草原不再整片默认为裸地。
                const hL=terrain[j*res+Math.max(0,i-3)], hR=terrain[j*res+Math.min(res-1,i+3)];
                const hU=terrain[Math.max(0,j-3)*res+i], hD=terrain[Math.min(res-1,j+3)*res+i];
                const hollow=(hR+hL+hD+hU-4*h)*.25;
                const brush=noise(x/680-21,y/680+5)+.58*noise(x/193,y/193)+.48*sat(hollow/10);
                woodland=Math.max(woodland,.47*step(.49,1.1,brush)*step(0,130,roadDist[k])*
                    step(.21,.045,slope)*(1-ice)*step(300,1100,Math.hypot(x,y)));
            }
            if(survey && (natural.proto==='nat-forest' || natural.proto==='magic-grove') &&
                !natural.geoMeta?.isIce && !open[k] && !wet[k] && d<4*H) {
                const u=x*cs+y*sn, v=y*cs-x*sn;
                const valley=noise(u/1100,v/460+.71*noise(u/690,v/780));
                const mass=step(-.49,.41,valley+.38*noise(x/277,y/315));
                const trail=1-step(.55,3.8,Math.hypot(u*.87,v*1.22)/H);
                woodland=Math.max(woodland,mass*trail*step(15,118,river)*(1-ice));
            }
            forest[k]=woodland;
            if(!nomad && !barren && !wet[k] && slope<.12 && h<snowline-65 && woodland<.66 &&
               (!arid || river<510)) {
                // 已有水田只沿开垦带和路堤延伸，远处湿地仍是沼泽。
                const marsh=sample(region.wetland,x,y);
                const bankFarm=reclaimed && roadDist[k]<620 && d<H+1700;
                const potential=marsh<.35 || bankFarm ? sample(region.arable,x,y) : 0;
                if(potential>.12) {
                    const access=1-step(0,850,roadDist[k]), water=1-step(0,700,river);
                    cost[k]=unit*(1.35-.43*access-.24*water+2.9*slope+.62*woodland-.28*sat(potential));
                    const fertility=.24*sat(potential)+.18*access+.12*water-1.4*slope-.26*woodland+
                        .25*noise(x/840+7,y/840-8)+.145*noise(x/240,y/240-5);
                    suitable[k]=Math.max(0,Math.min(254,Math.round(100+fertility*100)));
                }
            }
            const high=step(115,750,z), mid=step(0,270,z);
            const beach=open[k]?0:.32*(1-step(0,100,river));
            const contour=!survey && slope>.075 && (h%55+55)%55 < Math.min(5,slope*unit*.9)?8:0;
            // 仅在实际跨越海陆零线的单元内计算岸线覆盖率。
            const margin=open[k]!==open[k+1] || open[k]!==open[k-1] || open[k]!==open[k+res] || open[k]!==open[k-res];
            let coast=1-open[k];
            if(margin && k>=res && k<open.length-res) {
                const gradient=Math.abs(shoreLevel[k+1]-shoreLevel[k-1])+Math.abs(shoreLevel[k+res]-shoreLevel[k-res]);
                if(gradient>0)coast=step(-.5,.5,shoreLevel[k]/gradient);
            }
            for(let q=0;q<3;q++) {
                let color=mix(mix(art.low[q],art.mid[q],mid),art.high[q],high);
                color=mix(color,art.forest[q],woodland*.87);
                color=mix(color,art.garden[q],.105);
                color=mix(color,sand[q],beach*.55);
                color=mix(color,snow[q],ice);
                const ocean=mix(shelf[q],sea[q],step(0,750,dryDist[k]))+grain*.4;
                data[k*4+q]=mix(ocean,color+shade-contour,coast);
            }
            data[k*4+3]=255;
            if(waterData) {
                const wAlpha=Math.round((1-coast)*255);
                if(wAlpha>0) {
                    waterData[k*4]=255;
                    waterData[k*4+1]=255;
                    waterData[k*4+2]=255;
                    waterData[k*4+3]=wAlpha;
                }
            }
        }
        if(waterCtx && waterImg) waterCtx.putImageData(waterImg,0,0);
        // 从已有地块和有人居住的地点扩展。水面、陡坡与不宜种植的土壤切断传播。
        const queue=origins;
        for(let i=0;i<queue.length;i++) {
            const k=queue[i];
            if(k<res || k>=wet.length-res || k%res===0 || k%res===res-1)continue;
            for(let d=0;d<arch.length;d++) {
                const next=k+arch[d];
                if(!cost[next])continue;
                const value=cultivated[k]-cost[next]*(d>=4?1.414:1);
                if(value>cultivated[next]+1){cultivated[next]=value;queue.push(next);}
            }
        }
        for(let k=0;k<wet.length;k++) {
            suitable[k]=cultivated[k]>0 && cost[k]>0 && suitable[k]+Math.min(32,cultivated[k]/100)>158 ? 1 : 0;
        }
        const land={region,state,tools,upland,at,terrain,forest,wet,open,unit,res,noise,seed,art,image,suitable,roadDist,waterDist,dryDist,snowline,arid};
        self.RegionBiomes.paint(land);
        self.RegionNaturals.paint(land);
        // Extend the damp margins of the travertine terraces down the outlet.
        // Preserve the pools and let small shaded groves break up the clearing.
        if(survey && natural.proto==='magic-spring' && siteStyle) {
            const {cx,cy,heading}=siteStyle, ca=Math.cos(heading), sa=Math.sin(heading);
            const span=Math.min(res/2,Math.ceil(H*4/unit));
            for(let j=res/2-span;j<res/2+span;j++)for(let i=res/2-span;i<res/2+span;i++) {
                const k=j*res+i;
                if(wet[k])continue;
                const x=(i+.5)*unit-R-cx, y=(j+.5)*unit-R-cy;
                const u=x*ca+y*sa,v=y*ca-x*sa;
                const glade=noise(u/721+5,v/508)+.48*noise(x/267,y/325);
                const outlet=v+.22*H*noise(u/810,5)+.34*H*glade;
                const patch=Math.hypot(u/(u>0?2.84:1.69),outlet/.91)/H-.46*glade;
                const cover=step(1.36,.23,patch)*step(15,148,waterDist[k]);
                if(!cover)continue;
                const grove=step(-.64,.27,glade);
                forest[k]=mix(forest[k],.21+.47*grove,cover);
                const shade=13*noise(x/163,y/182)-38*grove;
                const pixels=image.data, p=k*4;
                pixels[p]=mix(pixels[p],142+shade,cover);
                pixels[p+1]=mix(pixels[p+1],160+shade,cover);
                pixels[p+2]=mix(pixels[p+2],129+shade,cover);
            }
        }
        // 先按实际面积筛选连片耕区，避免噪声在荒地和路旁生成几块孤田。
        // 只按共边相连，同一片的底色和条田共用筛选结果。城图原田仍由城图绘制。
        for(let k=0;k<suitable.length;k++)if(suitable[k]===1) {
            queue.length=0;
            queue.push(k);
            suitable[k]=2;
            for(let i=0;i<queue.length;i++) {
                const t=queue[i];
                for(let d=0;d<4;d++) {
                    if(d===0 && t%res===res-1 || d===1 && t%res===0)continue;
                    const v=t+arch[d];
                    if(suitable[v]!==1)continue;
                    suitable[v]=2;
                    queue.push(v);
                }
            }
            if(queue.length*unit*unit<240000) {
                for(const t of queue)suitable[t]=0;
            } else for(const t of queue) {
                for(let q=0;q<3;q++)data[4*t+q]=mix(data[4*t+q],art.garden[q],.23);
            }
        }
        // 只有碰到连片耕区才收为田间路。未找到农地时再寻通路，不让临时线参与开垦。
        for(const {p,line} of outlets) {
            let last=line.length-1;
            while(last>0 && !suitable[at(line[last].x,line[last].y)])last--;
            if(last>0)paths.push(line.slice(0,last+1));
            else if(!connectRoad(p))continue;
            for(const q of paths.at(-1)) {
                const k=at(q.x,q.y);
                junctions.set(k,q);
                // 避免寻路在抵达目标前沿着相邻出城路抄近道。
                if(roadCost && radius(q.x,q.y)<H+1450)roadCost[k]=Math.max(roadCost[k],16);
            }
        }
        if(outlets.length)roadDist=lfDist(mask([...tracks,...paths]),res,res,unit);
        g.putImageData(image,0,0);
        const {clipHalf,subdivideFurlong}=tools;
        const fields={fp:[],foff:[],ftone:[]}, cells=new Set();
        const {zone,cover}=sk.landscape;
        const culture=sk.axes.culture, east=culture==='east', mid=culture==='mideast';
        const ruralSeed=hash32(sk.params.seed,'rural'), orientation=noise2(hash32(ruralSeed,'orient'));
        const rainwood=['rainforest','monsoon'].includes(cover)||['rainforest','monsoon'].includes(zone);
        const style={east,mid,arid:zone==='desert',rainwood,
            enclosed:culture==='west' && (region.industrial || (hash32(ruralSeed,'encl')&3)===0)};
        // 城郊沿用城图的 Voronoi 田区与条田算法。已开垦的短田多时，按实际田长切分长条。
        const {pts,off,tone}=sk.fields, lengths=[];
        let short=0;
        for(let i=0;i<tone.length;i++) {
            let edge=0;
            const a=2*off[i], b=i+1<off.length?2*off[i+1]:pts.length;
            for(let j=a,k=b-2;j<b;k=j,j+=2) edge=Math.max(edge,Math.hypot(pts[j]-pts[k],pts[j+1]-pts[k+1]));
            if(edge>8) { lengths.push(edge); if(edge<65)short++; }
        }
        lengths.sort((a,b)=>a-b);
        const median=lengths[lengths.length>>1], fraction=short/Math.max(lengths.length,1);
        // 与城内耕地重叠半个过渡带，田界服从地貌而非图幅的直边。
        const arable=(x,y)=>Math.hypot(x,y)>H*.61 && !!suitable[at(x,y)] && roadDist[at(x,y)]>12;
        const spacing=(east?185:mid?130:260)*(style.arid || rainwood ? .41 : .62);
        const point=(i,j)=>{
            const h=hash32(ruralSeed,'vor',i,j);
            return [(i+.05+.9*(h&1023)/1023)*spacing,(j+.05+.9*((h>>>10)&1023)/1023)*spacing,h];
        };
        // 只细分本次扩张到的田区，不按图幅裁出矩形农场。
        for(let k=0;k<suitable.length;k++)if(suitable[k]){
            const x=(k%res+.5)*unit-R, y=(Math.floor(k/res)+.5)*unit-R;
            if(Math.hypot(x,y)<H*.61-unit)continue;
            const a=Math.floor(x/spacing), b=Math.floor(y/spacing);
            for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)cells.add(i+j*4096);
        }
        for(const value of cells){
            const j=Math.round(value/4096),i=value-j*4096;
            const [x,y,h]=point(i,j);
            if(!arable(x,y)) continue;
            const r=rng(h), D=spacing*2;
            let poly=[x-D,y-D,x+D,y-D,x+D,y+D,x-D,y+D];
            for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
                if(!u&&!v)continue;
                const [a,b]=point(i+u,j+v);
                poly=clipHalf(poly,(x+a)/2,(y+b)/2,x-a,y-b);
            }
            if(poly.length<6)continue;
            let angle=orientation(x/1400,y/1400)*Math.PI*1.5;
            const k=at(x,y), dx=terrain[k+1]-terrain[k-1],dy=terrain[k+res]-terrain[k-res];
            if(Math.hypot(dx,dy)>unit*.07)angle=Math.atan2(dy,dx)+Math.PI/2;
            else if(r()<.31)angle+=Math.PI/2;
            if(median && median<65 && !style.enclosed) style.rowLength=r()<fraction*.68 ? median*r.range(.8,1.55):0;
            subdivideFurlong(poly,x,y,h,r,angle,false,style,arable,fields);
        }
        // 林冠尺寸直接取城图，密度则来自连续的地形场。整张图共享这一份分布。
        // 所有 Worker 离屏画布统一使用 CPU 位图，避免 3D 模式终止 Worker 后导致跨线程 GPU ImageBitmap 句柄失效。
        const grove=new OffscreenCanvas(res,res), cg=grove.getContext('2d',{willReadFrequently:true});
        const density=cg.createImageData(res,res);
        for(let k=0;k<forest.length;k++) {
            const value=step(.02,.84,forest[k])*(sk.siteGeo?.dam ? .74 : 1);
            density.data[4*k+3]=(open[k]||!forest[k] && barren)?0:Math.round(255*(.034+.96*value));
        }
        cg.putImageData(density,0,0);
        const canopy=new OffscreenCanvas(768,768), tc=canopy.getContext('2d',{willReadFrequently:true});
        const rs=rng(hash32(seed,'crowns')), radii=sk.trees;
        tc.scale(.5,.5);
        for(let j=0;j<1536;j+=10)for(let i=0;i<1536;i+=10) {
            const x=i+rs()*11,y=j+rs()*11;
            const r=radii.length?radii[rs.int(radii.length/3)*3+2]:rs.range(3.4,4.8);
            tc.fillStyle='rgba(38,52,26,.58)';tc.beginPath();tc.arc(x+1,y+1,r+1.6,0,2*Math.PI);tc.fill();
            tc.fillStyle=art.wood;tc.beginPath();tc.arc(x,y,r,0,2*Math.PI);tc.fill();
        }
        // 用同一地貌噪声控制高精度细节的有效范围，跨出窗口前去掉所有裁切痕迹。
        const mineral=['nat-volcano','nat-rift','nat-mesa','nat-canyon','nat-waterfall'].includes(siteStyle?.proto);
        const detail=new OffscreenCanvas(384,384), dc=detail.getContext('2d',{willReadFrequently:true});
        const riverBed=site.rivers.length && !sk.siteGeo?.dam ? site.fine : null;
        const built=builtDistance(dc,sk,H,lfDist);
        const maskData=dc.createImageData(384,384);
        for(let i=0;i<384;i++)for(let j=0;j<384;j++) {
            const x=i/191.5-1,y=j/191.5-1;
            const v=noise(x*3,y*3)*.14+noise(x*11,y*11)*.045;
            let a=sk.siteGeo?.dam ? step(.975,.38+v,Math.hypot(x,y)) :
                step(.985,.45+v,Math.pow(x**4+y**4,.25));
            if(natural && site.fine) {
                const r=Math.hypot(x,y);
                a=1-step((mineral ? .33 : .49)+v*.62,1.01+v*.49,r);
                a*=1-step(.91,1,Math.max(Math.abs(x),Math.abs(y)));
                const f=site.fine, q=Math.round((x+1)*H/f.cf)+Math.round((y+1)*H/f.cf)*f.nf;
                const protect=(1-step(2,95,Math.abs(f.wd[q])))*step(1,.89,Math.max(Math.abs(x),Math.abs(y)));
                a=Math.max(a,protect);
            }
            // 树洞城负责整片低枝和门道。只在枝梢之外的林地与区域图交接。
            if(sk.treeGates)a=Math.max(a,step(1870,1510,Math.hypot(x,y)*H));
            // 城图与外圈的河道在方形图框处交接。只保留河床和窄岸带，
            // 避免树林透过河面，也不将入湖后的延长线盖在湖面上。
            if(riverBed) {
                const {nf,cf,rd}=riverBed;
                const k=Math.round((x+1)*H/cf)+Math.round((y+1)*H/cf)*nf;
                const edge=Math.max(cf,2*H/384);
                const core=natural ? step(1,.87,Math.max(Math.abs(x),Math.abs(y))) : 1;
                a=Math.max(a,core*step(5*edge,2*edge,rd[k]));
            }
            // 扩两像素保护墙垛和屋檐，余下四像素向郊野平滑过渡，避免城郊方框。
            if(built)a=Math.max(a,step(6,2,built[i+j*384]));
            maskData.data[4*(i+j*384)+3]=Math.round(a*255);
        }
        dc.putImageData(maskData,0,0);
        if(land.buttress) {
            if(sk.treeGates)delete land.buttress.stem;
            const read=(x,y)=>land.rootHeight[at(x,y)];
            const walks=land.buttress.walks=[];
            for(const line of [...tracks,...paths])for(let i=1;i<line.length;i++){
                const a=line[i-1],b=line[i];
                self.TreeGround.walks(walks,read,a.x,a.y,b.x,b.y,a.w||3.5);
            }
        }
        // 为城外开放水域按连通分量区分外海（基准 0）与高地内陆湖（保留真实湖面标高），
        // 避免 cityHinterland 把高原内陆湖误压到 0 海拔，从而在城框和湖岸拉出垂直水墙与尖刺山峰。
        let waterLevel=null;
        const wk=region.waterKind;
        const hasLakeSource=(wk && wk.includes(2)) || (site.fine && site.fine.kind.includes(2));
        if(hasOpenWater && hasLakeSource) {
            waterLevel=new Float32Array(wet.length);
            const seen=new Uint8Array(wet.length);
            const compQueue=new Int32Array(wet.length);
            const bankQueue=new Int32Array(wet.length);
            const bankDist=new Uint8Array(wet.length);
            const fine=site.fine;
            const worldWaterKind=(x,y)=>{
                if(!wk)return 0;
                const u=Math.max(0,Math.min(n-1.0001,(x+R)/cell)), v=Math.max(0,Math.min(n-1.0001,(y+R)/cell));
                const i0=u|0, j0=v|0, k0=i0+j0*n;
                const a=wk[k0], b=wk[k0+1], c=wk[k0+n], d=wk[k0+n+1];
                if(a===1 || b===1 || c===1 || d===1)return 1;
                if(a===2 || b===2 || c===2 || d===2)return 2;
                return 0;
            };
            for(let start=0;start<wet.length;start++) {
                if(!open[start] || seen[start])continue;
                let head=0, tail=0;
                compQueue[tail++]=start;
                seen[start]=1;
                let seaHits=0, lakeHits=0, innerLakeSum=0, innerLakeCount=0;
                let reliefSum=0, reliefCount=0;
                const shoreHeights=[];
                let bankTail=0;
                while(head<tail) {
                    const p=compQueue[head++];
                    const px=p%res, py=(p/res)|0;
                    const x=(px+.5)*unit-R, y=(py+.5)*unit-R;
                    const rr=radius(x,y);
                    let tagged=0;
                    if(fine && rr<=H+unit) {
                        const fi=Math.max(0,Math.min(fine.nf-1,Math.round((x+H)/fine.cf)));
                        const fj=Math.max(0,Math.min(fine.nf-1,Math.round((y+H)/fine.cf)));
                        const fq=fj*fine.nf+fi;
                        if(fine.kind[fq]===1) { tagged=1; seaHits++; }
                        else if(fine.kind[fq]===2 && fine.depth[fq]>0) {
                            tagged=2; lakeHits++;
                            innerLakeSum+=fine.dem[fq]+fine.depth[fq];
                            innerLakeCount++;
                        }
                    }
                    if(!tagged) {
                        if(strait && rr<22000) seaHits++;
                        else {
                            const wType=worldWaterKind(x,y);
                            if(wType===1) seaHits++;
                            else if(wType===2) lakeHits++;
                        }
                    }
                    const relZ=sample(region.elevation,x,y);
                    reliefSum+=relZ;
                    reliefCount++;
                    for(let d=0;d<4;d++) {
                        if((d===0 && px===res-1) || (d===1 && px===0) || (d===2 && py===res-1) || (d===3 && py===0))continue;
                        const nb=p+arch[d];
                        if(open[nb]) {
                            if(!seen[nb]) { seen[nb]=1; compQueue[tail++]=nb; }
                        } else if(bankDist[nb]===0) {
                            bankDist[nb]=1;
                            bankQueue[bankTail++]=nb;
                            if(rr>H && (shoreHeights.length<4096 || (nb&7)===0)) shoreHeights.push(terrain[nb]);
                        }
                    }
                }
                const isLake=innerLakeCount>0 ? (seaHits===0 || innerLakeCount>=seaHits*4) : (seaHits===0 && lakeHits>0);
                if(!isLake) {
                    for(let b=0;b<bankTail;b++) bankDist[bankQueue[b]]=0;
                    continue;
                }
                let level=0;
                if(innerLakeCount>0) {
                    level=Math.max(0,innerLakeSum/innerLakeCount);
                } else {
                    const meanRelief=reliefSum/Math.max(1,reliefCount);
                    if(shoreHeights.length) {
                        shoreHeights.sort((a,b)=>a-b);
                        const p10=shoreHeights[Math.floor(shoreHeights.length*.1)];
                        level=Math.max(0,Math.min(meanRelief,p10-.3));
                    } else {
                        level=Math.max(0,meanRelief);
                    }
                }
                if(level>0) {
                    for(let c=0;c<tail;c++) waterLevel[compQueue[c]]=level;
                    // 仅对紧邻内陆湖的窄岸带做噪声托底，防止噪声把平缓湖岸压到湖面以下。
                    const bankReach=5;
                    for(let bHead=0;bHead<bankTail;bHead++) {
                        const bp=bankQueue[bHead], distStep=bankDist[bp];
                        const minBank=level+.25;
                        if(terrain[bp]<minBank) {
                            const f=1-(distStep-1)/bankReach;
                            terrain[bp]=mix(terrain[bp],minBank,f*f*(3-2*f));
                        }
                        if(distStep>=bankReach)continue;
                        const bx=bp%res, by=(bp/res)|0;
                        for(let d=0;d<4;d++) {
                            if((d===0 && bx===res-1) || (d===1 && bx===0) || (d===2 && by===res-1) || (d===3 && by===0))continue;
                            const nb=bp+arch[d];
                            if(!open[nb] && bankDist[nb]===0) {
                                bankDist[nb]=distStep+1;
                                bankQueue[bankTail++]=nb;
                            }
                        }
                    }
                }
                for(let b=0;b<bankTail;b++) bankDist[bankQueue[b]]=0;
            }
        }
        const relief=upland ? self.RegionBiomes.contours(terrain,wet,res,unit,tools) : [];
        const texture={half:R,res,colors:data,wet,ember:land.ember,rift:land.rift,
            angle:(region.naturals || []).find(n=>n?.metrics?.region===2)?.heading || .48, seed:region.seed};
        return {texture,terrain,open,waterLevel,meshFault:land.meshFault,relief,buttress:land.buttress,
            water:waterCanvas ? waterCanvas.transferToImageBitmap() : null,
            detail:detail.transferToImageBitmap(),image:grid.transferToImageBitmap(),density:grove.transferToImageBitmap(),
            crowns:canopy.transferToImageBitmap(),plots:fields.ftone.length,
            fields:{pts:Float32Array.from(fields.fp),off:Uint32Array.from(fields.foff),tone:Uint8Array.from(fields.ftone)},
            roads:tracks,paths,rivers:channels,streams,springs,coastlines};
    }
    return {paint};
})();
