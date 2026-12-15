/* 1.6.9 远古断裂。按原大陆的海岸、山系和河谷选址，水系在变形完成后统一求解。 */
(function (G: any) {
    'use strict';
    interface FaultPlanet {
        W: number;
        H: number;
        elev: Float32Array;
        minE?: number;
        maxE?: number;
        lakeSeed?: Uint8Array;
    }
    interface FaultFrame {
        point(u: number, v: number): [number, number];
        sample(u: number, v: number): number;
        cell(u: number, v: number): number;
        local(dx: number, dy: number): [number, number];
        cos: number;
    }
    interface FaultBlock {
        u: number;
        v: number;
        h: number;
        dx: number;
        dy: number;
        c: number;
        s: number;
        drop: number;
    }
    interface FaultTrace {
        u: number;
        v: number;
        first: FaultBlock;
        second: FaultBlock;
        old: number;
    }
    interface BankMatch {
        i: number;
        a: number;
        b: number;
    }
    interface FaultPairData {
        sourceX: number;
        sourceY: number;
        sourceElev: number;
        aX: number;
        aY: number;
        bX: number;
        bY: number;
    }
    interface FaultPair {
        u: number;
        v: number;
        data: FaultPairData;
    }
    const tau = 2*Math.PI;
    const mix = (a: number, b: number, t: number): number => a+(b-a)*t;
    const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(x,b));
    function smooth(a: number, b: number, x: number): number {
        const t = clamp((x-a)/(b-a),0,1);
        return t*t*(3-2*t);
    }

    // 方位等距投影。u 正向通往海岸，v 正向与之垂直，单位为事件半径。
    function frame(P: FaultPlanet, x: number, y: number, radius: number, phase: number): FaultFrame {
        const {W,H,elev} = P, step = tau/W, arc = radius*step;
        const lat = Math.PI/2-step*(y+.5), s = Math.sin(lat), c = Math.cos(lat);
        const ca = Math.cos(phase), sa = Math.sin(phase);
        function point(u: number, v: number): [number, number] {
            const r = Math.hypot(u,v), k = r ? Math.sin(arc*r)/r : arc;
            const a = (u*ca-v*sa)*k, b = (u*sa+v*ca)*k, z = Math.cos(arc*r);
            return [Math.atan2(a,c*z+s*b)/step,(Math.acos(clamp(s*z-c*b,-1,1))/step-y-.5)];
        }
        function sample(u: number, v: number): number {
            const [dx,dy] = point(u,v);
            return G.Noise.surfaceRaw(elev,W,H,x+.5+dx,y+.5+dy);
        }
        function cell(u: number, v: number): number {
            const [dx,dy] = point(u,v);
            const row = Math.max(0, Math.min(H - 1, y + Math.round(dy)));
            return row * W + (W + x + Math.round(dx)) % W;
        }
        function local(dx: number, dy: number): [number, number] {
            const a = lat-dy*step, b = dx*step;
            const e = Math.cos(a)*Math.sin(b), d = Math.cos(a)*Math.cos(b);
            const south = s*d-c*Math.sin(a), len = Math.hypot(e,south);
            const k = len>1e-9 ? Math.atan2(len,s*Math.sin(a)+c*d)/(len*arc) : 0;
            return [(e*ca+south*sa)*k,(south*ca-e*sa)*k];
        }
        return {point,sample,cell,local,cos:c};
    }

    // 寻找从山地穿过大陆边缘、直至外洋的轴线。空间太小时保留原地貌。
    function choose(P: any, radius: any, sea: any, broken: any, rnd: any, free: any, placement: any) {
        const {W,H,elev} = P, list: any[] = [];
        const margin = Math.max(Math.ceil(2*radius)+4,Math.round(.22*H));
        const directions=placement ? 48 : 16;
        for (let k=0;k<(placement ? 1 : 1800);k++) {
            const x = placement?.x ?? Math.floor(W*rnd()), y = placement?.y ?? margin+Math.floor((H-2*margin)*rnd());
            if (elev[y*W+x]<=0) continue;
            if (free && !free(x,y,radius)) continue;
            const start = rnd()*tau;
            let best: any;
            for (let j=0;j<directions;j++) {
                const phase = (start+tau*j/directions)%tau;
                const {cell} = frame(P,x,y,radius,phase);
                if (!sea(cell(1.19,0)) || !sea(cell(1.47,0))) continue;
                let dry: any=0,high=0;
                for (const u of [-.87,-.52,-.16,.18,.54]) {
                    for (const v of [-1,0,1]) {
                        const z = elev[cell(u,v*(broken ? .54 : .28))];
                        dry+=z>0;
                        high+=clamp(z/1350,0,1);
                    }
                }
                // 手绘大陆可以是平地，仍须通过下方对海峡、岸崖和谷底的实测。
                if (dry<12 || (!placement && high<1.1)) continue;
                const score = dry+high*.73+rnd()*3+Math.min(1,elev[y*W+x]/1200);
                if(placement)list.push({x,y,phase,score,manual:true});
                else if (!best || best.score<score) best={x,y,phase,score};
            }
            if (best) list.push(best);
        }
        return list.sort((a: any, b: any)=>b.score-a.score).slice(0,8);
    }

    // 张裂断层沿一条折线发展。支谷从两壁侵入主槽，窄阶地保留在谷肩。
    function valley(f: any, noise: any, rnd: any, age: any) {
        const sign = rnd()<.5 ? 1 : -1;
        const bends = [0,-.1,.135,-.09,.085,-.14,.115,-.065,.052,0].map((a: any)=>a*sign*(.57+.68*rnd()));
        const branches = Array.from({length:5},(_: any, i: any)=>({
            u:-.64+i*.305+.085*rnd(),side:sign*(i%2?1:-1),length:.35+.36*rnd(),lean:.25+.65*rnd()
        }));
        function spine(u: any) {
            const x = clamp((u+1.08)*4,0,bends.length-1.001), i = Math.floor(x);
            return mix(bends[i],bends[i+1],x-i)+.028*noise(5*u,7);
        }
        const bowl = -.43+.2*rnd(), basinY = spine(bowl);
        function height(u: any, v: any, old: any) {
            const end = smooth(-1.14,-.84,u)*smooth(1.31,1.04,u);
            if (!end || Math.abs(v)>.94) return old;
            const rough = noise(7*u,8*v), grit = noise(24*u,19*v);
            const offset = v-spine(u)+.016*grit;
            const width = .105+.04*noise(2*u,3)+.018*rough+.042*smooth(.45,.95,u);
            const deep = 1-smooth(.69,.98,u);
            const d = Math.abs(offset);
            const flank = smooth(width+.34,width+.1,d);
            const side = Math.sign(offset);
            const source = flank ? f.sample(u+.086*side*flank*end,v-.046*side*flank*end) : old;
            const bed = 28+177*(.69-u)+19*rough+9*grit-224*Math.exp(-(((u-bowl)/.125)**2));
            const floor = bed-370*smooth(.51,.92,u)+140*(d/width)**2;
            const step = smooth(width*.68,width*1.10,d);
            const cliff = smooth(width+.038,width+.102,d);
            const edge = 1360+760*noise(4*u+9,4*v)+420*rough+315*grit;
            const rise = (.95-.4*age)*(.84+.18*side)*edge;
            const terrace = Math.max(10,bed+350+94*rough+165*grit+Math.max(0,source)*.16);
            const lip = Math.max(0,source)*.8+rise*deep+205+90*rough;
            let rock = mix(mix(floor,terrace,step),lip,cliff);
            rock = mix(old,rock,flank);
            // 孤峰、残壁和谷底洼地的位置来自同一条主断层。
            const needle = smooth(.42,.92,noise(11*u+4,11*v))*smooth(.43,.89,d/width);
            rock+=needle*flank*deep*970;
            for (const b of branches) {
                const t = b.side*(v-spine(b.u))/b.length;
                if (t<0 || t>1.08) continue;
                const path = b.u-b.lean*t*b.length+.05*noise(4*t,b.u)*t;
                const lateral = Math.abs(u-path+.014*rough);
                const a = smooth(.104-.042*t,.018,lateral)*smooth(1.07,.64,t);
                const channel = 44+177*(.69-b.u)+596*t+120*t*rough+405*clamp(lateral/.09,0,1)**2;
                rock = mix(rock,Math.min(rock,channel),a);
            }
            return mix(old,rock,end);
        }
        return {height,basin:[bowl,basinY],branches:branches.length};
    }

    // 母大陆先沿不规则的断面划分为岩块，再绕各自的支点旋转、侧移和沉降。
    // 逐格做逆变换，只读取原图，全部候选验收通过后才写回。两岸山脊由此能追溯至同一旧山脉。
    function breakup(f: FaultFrame, noise: (x: number, y: number) => number, rnd: () => number, age: number, manual: boolean) {
        const blockSeeds: [number, number][] = [[-.82,-.02],[-.32,-.77],[.48,-.82],[.94,-.22],[.67,.62],[-.12,.94],[-.78,.69],
            [-.26,-.16],[.13,.34],[.34,-.24]];
        const blocks: FaultBlock[] = blockSeeds.map(([u, v]: [number, number]): FaultBlock=>{
            u+=.21*(rnd()-.5);
            v+=.19*(rnd()-.5);
            const spin=(rnd()-.5)*.32, shove=.225+.098*rnd();
            return {u,v,h:(u*u+v*v)/2,dx:u*shove,dy:v*shove,
                c:Math.cos(spin),s:Math.sin(spin),drop:33+(60+170*age)*rnd()};
        });
        const traces: FaultTrace[]=[];
        function height(u: number, v: number, old: number): number {
            const r=Math.hypot(u,v), t=smooth(1.5,.79,r);
            if (!t) return old;
            const a=u+.118*noise(1.65*u,1.65*v)+.04*noise(6*u,5*v);
            const b=v+.134*noise(1.74*u,1.72*v+7)+.036*noise(5*u,7*v);
            let best=-Infinity, rock: { x: number; y: number; p: FaultBlock } = { x: u, y: v, p: blocks[0] }, first: FaultBlock | undefined, second: FaultBlock | undefined, q1=-Infinity, q2=-Infinity;
            for (const p of blocks) {
                const score=p.u*a+p.v*b-p.h;
                if (score>q1) { q2=q1; second=first; q1=score; first=p; }
                else if (score>q2) { q2=score; second=p; }
                const du=u-p.u-t*p.dx, dv=v-p.v-t*p.dy;
                const x=p.u+du*mix(1,p.c,t)+dv*p.s*t, y=p.v+dv*mix(1,p.c,t)-du*p.s*t;
                const wx=x+.118*noise(1.65*x,1.65*y)+.04*noise(6*x,5*y);
                const wy=y+.134*noise(1.74*x,1.72*y+7)+.036*noise(5*x,7*y);
                let runner = -Infinity;
                for (const other of blocks) if (other!==p)
                    runner=Math.max(runner,other.u*wx+other.v*wy-other.h);
                const interior=p.u*wx+p.v*wy-p.h-runner;
                if (interior>best) { best=interior; rock={x,y,p}; }
            }
            if (r<.74 && old>0 && q1-q2<.028 && first && second) traces.push({u,v,first,second,old});
            const base=f.sample(rock.x,rock.y);
            const fold=noise(6*u,6*v), grit=noise(18*u,18*v);
            // 低平手绘陆地若只有数米高，断块一起下沉将不剩任何陆壳。沿褶皱抬升陆块，海槽仍与原外洋连通。
            const source=manual && base>0 ? base+smooth(470,0,base)*(295+83*fold) : base;
            // 低处的谷地比山脊更早沉没。断面露出岩壁，张开的裂缝留下海槽。
            const scarp = smooth(.125,.0,best)*smooth(48,700,source);
            const block = source+t*((510+250*fold+155*grit)*scarp-rock.p.drop+43*grit);
            const channel = -135-1280*smooth(0,-.095,best)+74*fold+39*grit;
            return mix(old,mix(channel,block,smooth(-.018,.023,best)),t);
        }
        return {height,traces,blocks:blocks.length};
    }

    // 从同一条断面向两块的内部追索岸崖。只记录真正被外洋隔开的对应点。
    function matches(traces: FaultTrace[], at: (u: number, v: number) => number, wet: Uint8Array, z: Float32Array, index: (i: number) => number, W: number, w: number, radius: number): FaultPairData[] {
        const pairs: FaultPair[]=[];
        function bank(u: number, v: number, p: FaultBlock): BankMatch | undefined {
            for (let k=0;k<=12;k++) {
                const x=(u-p.u)*(1-.032*k), y=(v-p.v)*(1-.032*k);
                const a=p.u+p.dx+x*p.c-y*p.s, b=p.v+p.dy+y*p.c+x*p.s;
                const i=at(a,b);
                if (z[i]>0) return {i,a,b};
            }
            return undefined;
        }
        for (const {u,v,first,second,old} of traces.sort((a: FaultTrace, b: FaultTrace)=>b.old-a.old)) {
            if (pairs.some((p: FaultPair)=>Math.hypot(p.u-u,p.v-v)<.33)) continue;
            const a=bank(u,v,first), b=bank(u,v,second);
            if (!a || !b || Math.hypot(a.a-b.a,a.b-b.b)*radius<2) continue;
            // 在最终像素网格核对两崖之间的水道，避免投影取整后指向相连的山脚。
            const mx=Math.round((a.i%w+b.i%w)/2), my=Math.round((Math.floor(a.i/w)+Math.floor(b.i/w))/2);
            if (!wet[my*w+mx]) continue;
            const p=index(at(u,v)), j=index(a.i), k=index(b.i);
            pairs.push({u,v,data:{sourceX:p%W,sourceY:Math.floor(p/W),sourceElev:old,
                aX:j%W,aY:Math.floor(j/W),bX:k%W,bY:Math.floor(k/W)}});
            if (pairs.length===2) break;
        }
        return pairs.map((p: FaultPair)=>p.data);
    }

    function deform(P: any, site: any, radius: any, sea: any, broken: any, age: any, rnd: any, noise: any) {
        const {W,H,elev}=P, {x,y,phase}=site;
        const f=frame(P,x,y,radius,phase);
        const dy=Math.ceil(1.58*radius)+3;
        const dx=Math.ceil(Math.asin(Math.min(1,Math.sin(1.58*radius*tau/W)/f.cos))*W/tau)+3;
        const w=2*dx+1,h=2*dy+1;
        const z=new Float32Array(w*h), lock=new Uint8Array(w*h).fill(1);
        const index=(i: any)=>(y+Math.floor(i/w)-dy)*W+(x+i%w-dx+W)%W;
        const at=(u: any, v: any)=>{
            const [a,b]=f.point(u,v);
            return (dy+Math.round(b))*w+dx+Math.round(a);
        };
        const fault: any=broken ? breakup(f,noise,rnd,age,site.manual) : valley(f,noise,rnd,age);
        for (let j=-dy;j<=dy;j++) for (let k=-dx;k<=dx;k++) {
            const i=(j+dy)*w+dx+k;
            const [u,v]=f.local(k,j), old=elev[index(i)];
            z[i]=fault.height(u,v,old);
            if (z[i]!==old) lock[i]=0;
        }
        const floor=broken ? null : z.slice();
        G.Planet.erodeConstrained(z,w,h,Math.round((.075+age*.13)*z.length),rnd,null,lock);
        // 活动断层仍在下切，狭窄谷底只保留一部分坡面来沙。山脊和侧壁保留完整的水蚀剖面。
        if (floor) for (let i=0;i<z.length;i++) if (!lock[i] && z[i]>floor[i]) {
            const scour=smooth(830,250,floor[i])*(.88-.19*age);
            z[i]=mix(z[i],floor[i],scour);
        }
        // 只从保留的外洋边缘灌入。被断壁截住的海平面下洼地交给后续蒸发、降水和汇流。
        const wet=new Uint8Array(z.length), queue=new Int32Array(z.length);
        let end=0;
        function visit(i: any) {
            if (!wet[i] && z[i]<=0) { wet[i]=1; queue[end++]=i; }
        }
        for (let i=0;i<z.length;i++) if (lock[i] && sea(index(i)) &&
            (i<w || i>=z.length-w || i%w===0 || i%w===w-1)) visit(i);
        for (let k=0;k<end;k++) {
            const i=queue[k], col=i%w;
            if (col) visit(i-1);
            if (col<w-1) visit(i+1);
            if (i>=w) visit(i-w);
            if (i<z.length-w) visit(i+w);
        }
        let anchor=-1, port=-1, water=-1, best=Infinity, shore=Infinity, flooded=0;
        for (let i=0;i<z.length;i++) {
            if (lock[i]) continue;
            if (z[i]<=0) {
                if (wet[i]) {
                    if (elev[index(i)]>0) flooded++;
                    continue;
                }
                z[i]=2+35*Math.exp(z[i]/170);
            }
            const [u,v]=f.local(i%w-dx,Math.floor(i/w)-dy);
            const r=Math.hypot(u,v);
            if (r<.44 && z[i]>80 && z[i]<1150) {
                const score=r*950+Math.abs(z[i]-255);
                if (score<best) { best=score; anchor=i; }
            }
            if (r>1.12 || z[i]>620 || (!broken && u<.43)) continue;
            for (const j of [i-1,i+1,i-w,i+w]) if (wet[j]) {
                const value=broken ? r : Math.hypot(u-.73,v);
                const cost=value*500+Math.abs(z[i]-60);
                if (cost<shore) { shore=cost; port=i; water=j; }
            }
        }
        if (port<0 || anchor<0 || flooded<radius*radius*(broken ? .19 : .013)) return null;
        const pairs: any=broken ? matches(fault.traces,at,wet,z,index,W,w,radius) : null;
        if (broken && pairs.length!==2) return null;
        const basin=broken ? -1 : at(...(fault.basin as [any, any]));
        for (let i=0;i<z.length;i++) if (!lock[i]) {
            const j=index(i);
            elev[j]=z[i];
            if (P.lakeSeed) P.lakeSeed[j]=+(i===basin && z[i]>0);
        }
        let minE=Infinity,maxE=-Infinity;
        for (const h of elev) {
            minE=Math.min(minE,h);
            maxE=Math.max(maxE,h);
        }
        P.minE=minE;
        P.maxE=maxE;
        const X=(i: any)=>index(i)%W, Y=(i: any)=>Math.floor(index(i)/W);
        return {x:X(anchor),y:Y(anchor),radius,centerX:x,centerY:y,phase,age,
            mouthX:X(port),mouthY:Y(port),waterX:X(water),waterY:Y(water),
            ...(broken ? {pairs,blocks:fault.blocks} : {branches:fault.branches})};
    }

    function build(P: any, cfg: any, seed: any, free: any, placement: any) {
        const kind=cfg.magic.ancient, broken=kind==='shatter';
        if (!broken && kind!=='rift') return null;
        const rnd=G.Noise.mulberry32(seed), noise=G.Noise.simplex2(seed ^ 0x54c375b9), age=rnd();
        const cellKm=tau*cfg.radius/P.W;
        const size=broken ? 1710+490*rnd() : 1180+260*rnd();
        const radius=placement?.radius ?? Math.min(P.W*(broken ? .055 : .047),size/cellKm);
        const inland=G.TerrainImport.inlandLakes(P.elev,P.W,P.H);
        const sea=(i: any)=>P.elev[i]<=0 && !inland[i];
        for (const site of choose(P,radius,sea,broken,rnd,free,placement)) {
            const area=deform(P,site,radius,sea,broken,age,rnd,noise);
            if (area) return {...area,kind,radiusKm:radius*cellKm};
        }
        return null;
    }
    G.AncientFault={build,frame};
})(globalThis);
