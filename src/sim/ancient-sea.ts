/* 神陨环海。在气候求解前塑造原生地表。局部坐标以海峡方向为正轴，距离以山环半径为单位。 */
(function (G: any) {
    'use strict';
    const tau = Math.PI * 2;
    const clamp = (x: number,lo: number,hi: number) => Math.max(lo,Math.min(hi,x));
    const mix = (a: number,b: number,t: number) => a + (b-a)*t;
    function smooth(a: number,b: number,x: number) {
        const t = clamp((x-a)/(b-a),0,1);
        return t*t*(3-2*t);
    }

    // 在球面上沿各方向探测山鞍和大陆架。海峡的尽头必须落在最大的四连通海域。
    function locations(P: any, radius: number, basin: boolean, rnd: any, free: any, placement: any) {
        const { W,H,elev } = P, step = tau/W, arc = radius*step;
        const inland = !basin && G.TerrainImport.inlandLakes(elev,W,H);
        const choices = [], n = placement ? 48 : 20, phi = rnd()*tau/n;
        const rays = Array.from({length:n},(_,i) => {
            const theta = phi+i*tau/n;
            return [.53,.93,1.16,1.58,1.86].map(r => [
                Math.cos(r*arc), Math.sin(r*arc)*Math.cos(theta), Math.sin(r*arc)*Math.sin(theta)
            ]);
        });
        const margin = Math.max(Math.ceil(2*radius)+4,Math.round(H*.19));
        for (let k=0; k<(placement ? 1 : 3000); k++) {
            const x = placement?.x ?? Math.floor(W*rnd()), y = placement?.y ?? margin+Math.floor((H-2*margin)*rnd());
            if (elev[y*W+x]<=0) continue;
            if (free && !free(x,y,radius)) continue;
            const lat = Math.PI/2-step*(y+.5), s = Math.sin(lat), c = Math.cos(lat);
            function at([d,u,v]: any) {
                const row = clamp(Math.floor(Math.acos(clamp(s*d-c*v, -1, 1))/step), 0, H - 1);
                const col = x+Math.round(Math.atan2(u,c*d+s*v)/step);
                return row*W+((col%W)+W)%W;
            }
            const gates=[];
            let outlet=0, inner: any=0, rim: any=0, outer: any=0, mountains=0, saddle=Infinity, phase=0;
            for (let j=0; j<n; j++) {
                const ray=rays[j], near=elev[at(ray[0])], a=elev[at(ray[1])], b=elev[at(ray[2])];
                const i=at(ray[3]), far=at(ray[4]);
                inner+=near>0;
                rim += Number(a > 0) + Number(b > 0);
                outer+=elev[i]>0;
                mountains+=clamp((a+b)/1800,0,1);
                if (!basin && (elev[i]>0 || inland[i] || elev[far]>0 || inland[far])) continue;
                const cost = Math.max(0,a)+Math.max(0,b)+.15*Math.abs(a-b)+rnd()*220;
                if(placement)gates.push({x,y,s,c,phase:phi+tau*j/n,outlet:i,score:-cost});
                if (cost<saddle) {
                    outlet=i;
                    saddle=cost;
                    phase=phi+tau*j/n;
                }
            }
            if (!Number.isFinite(saddle) || inner<n*.75 || rim<n*1.16 || (basin && rim<1.9*n)) continue;
            if(placement){choices.push(...gates);continue;}
            // 先挑能容纳整片海域的陆块，优先保留原先已有起伏的山弧。
            const latitude = Math.abs(lat)*180/Math.PI;
            const score = inner+rim*.6+mountains*.48+outer*(basin ? .7 : .14)-
                Math.min(5,saddle/500)-Math.abs(latitude-(basin?29:23))*.2+rnd()*4;
            choices.push({x,y,s,c,phase,score,outlet});
        }
        return choices.sort((a,b)=>b.score-a.score).slice(0,6);
    }

    function carve(P: any,center: any,radius: number,age: number,basin: boolean,noise: any,rnd: any) {
        const { W, H, elev } = P, step = tau / W, arc = radius * step;
        const { x:cx,y:cy,s,c,phase } = center, ca = Math.cos(phase), sa = Math.sin(phase);
        const dy = Math.ceil(radius*1.9)+3;
        const dx = Math.ceil(Math.asin(Math.min(1,Math.sin(1.9*arc)/c))/step)+3;
        const w = dx*2+1, h = dy*2+1;
        const index = (i: number) => clamp(cy + Math.floor(i / w) - dy, 0, H - 1) * W + (((cx + i % w - dx) % W) + W) % W;
        const z = new Float32Array(w*h), locked = new Uint8Array(w*h).fill(1);
        const bays = [], sign = rnd()<.5 ? 1 : -1;
        const shift = .185+.115*rnd(), offset = sign*(.07+.1*rnd());
        const angle = (rnd()-.5)*2.2, ci = Math.cos(angle), si = Math.sin(angle);
        const aspect = .85+.16*rnd(), width = .095+.065*rnd(), bend = .08+.08*rnd();
        const depth = 920+640*rnd(), long = .365+.055*rnd(), short = .265+.055*rnd();
        let rock = -1, port = -1, water = -1, gate = -1;
        // 正反方位等距投影：即使山环跨越经度接缝，也只有一条连续的海岸线。
        for (let y=-dy; y<=dy; y++) {
            const lat = Math.PI/2-(cy+y+.5)*step, sl = Math.sin(lat), cl = Math.cos(lat);
            for (let x=-dx; x<=dx; x++) {
                const i = (y+dy)*w+x+dx, old = elev[index(i)];
                z[i] = old;
                const lon = x*step, east = cl*Math.sin(lon), south = s*cl*Math.cos(lon)-c*sl;
                const len = Math.hypot(east,south), r = Math.atan2(len,s*sl+c*cl*Math.cos(lon))/arc;
                if (r>=1.8) continue;
                const scale = len>1e-9 ? r/len : 0;
                const u = (east*ca+south*sa)*scale, v = (south*ca-east*sa)*scale;
                // 山弧受老地表的山脊、鞍部和多尺度褶皱共同控制。岸线和分水岭分别起伏。
                const warp = noise(u*1.48,v*1.48);
                const fold = noise(4*u+warp*.6,4*v+7);
                const tooth = noise(10*u+fold,10*v-5);
                const grit = noise(24*u,24*v);
                const ridge = (1-Math.abs(fold))**2;
                const relief = clamp(old/1400,-.6,1.45);
                const rim = Math.hypot(u*.98,v/aspect)+.102*warp+.05*fold+.022*tooth+.028*relief;
                const shelf = rim+.044*noise(u*3-5,v*3)+.022*grit+.034*relief;
                const shoulder = 1-smooth(1.08,1.49,rim);
                const inherited = Math.max(0,old)*.67+115+65*tooth;
                const breakage = smooth(-.52,.23,noise(1.95*u+9,1.95*v)+.42*relief-.29*age);
                const arcHeight = (1-.35*age)*(.18+breakage)*(.28+.85*ridge+.21*tooth+.09*grit);
                const peak = 2550*arcHeight*Math.exp(-((rim-1.045+.045*tooth)**2)/.019);
                const slope = smooth(.66,.94,shelf);
                const sea = -depth*(1-.86*smooth(.45,.85,shelf))+150*relief+125*fold+48*tooth;
                let land = mix(sea,inherited,slope)+peak;
                // 偏心岩核向背峡一侧伸长，边缘残峰与主岛间留出可通航的水道。
                const a = u+shift, b = v-offset;
                const base = Math.hypot((ci*a+si*b)/long,(ci*b-si*a)/short)+.05*warp+.034*fold;
                const core = base+.15*fold+.09*tooth+.06*grit;
                const island = (1-smooth(.28,1.23,core))*(depth+1180+870*ridge+412*relief+430*tooth)*(1-smooth(.49,.675,r));
                const trench = smooth(.72,1.04,base)*smooth(1.77,1.31,base);
                land = mix(land,Math.min(land,-430+115*tooth+90*warp),trench);
                // 主槽先穿过鞍部，再向大陆架展开。两岸留宽窄不一的低阶地。
                const mid = sign*bend*Math.sin((u-.72)*4.6)*smooth(1.6,1.18,u);
                const bank = Math.abs(v-mid)-width-.38*Math.abs(u-1.08)-.043*fold-.022*tooth;
                const gateMask = smooth(.39,.7,u)*smooth(1.76,1.49,u);
                if (!basin) {
                    land += island;
                    const coast = mix(-380+90*fold,85+62*tooth+24*grit,smooth(-.12,.043,bank));
                    const gorge = mix(coast,land,smooth(.07,.29,bank));
                    land = mix(land,Math.min(land,gorge),gateMask);
                    if (u>.72 && u<1.38 && Math.abs(bank)<.14)
                        bays.push([i,Math.abs(u-1.04)]);
                    if (index(i)===center.outlet) gate=i;
                } else {
                    // 封闭盆地的底床高于海平面。低鞍决定满水时的溢出口，实际水位由汇流和蒸发决定。
                    const bed = 35+165*smooth(.25,.81,shelf)+24*fold+15*tooth+8*grit;
                    land = mix(bed,land+depth*(1-slope)+210,smooth(.65,.98,shelf))+island;
                    if (u>.65) land=mix(land,Math.min(land,810+92*fold+65*tooth),gateMask*smooth(.2,.02,Math.abs(v-mid)));
                    if (u>.86 && u<1.16 && Math.abs(v-mid)<.11 && (port<0 || land<z[port])) port=i;
                }
                const influence = Math.max(shoulder,gateMask*smooth(.29,.08,bank));
                if (influence<=0) continue;
                z[i] = mix(old,land,influence);
                if (Math.hypot(a,b)<.19 && (rock<0 || z[i]>z[rock])) rock=i;
                locked[i]=0;
            }
        }
        // 局部复用星球水滴侵蚀；锁定外缘，避免矩形边界或影响遥远大陆。
        G.Planet.erodeConstrained(z,w,h,Math.round(z.length*(.11+.23*age)),rnd,null,locked);
        if (rock<0 || z[rock]<100) return null;
        if (!basin) {
            if (gate<0 || z[gate]>=0) return null;
            // 仅在从外洋能抵达的海岸选港，排除内湖、单格浅礁和陡峭孤峰。
            const seen=new Uint8Array(w*h), queue=new Int32Array(w*h);
            function flood(start: number, ocean: boolean) {
                let tail=0, edge=false;
                const visit = (j: number) => {
                    if (!seen[j] && (z[j]<=0)===ocean) { seen[j]=1; queue[tail++]=j; }
                };
                visit(start);
                for (let k=0;k<tail;k++) {
                    const i=queue[k], x=i%w;
                    if (x===0 || x===w-1 || i<w || i>=w*(h-1)) edge=true;
                    if (x) visit(i-1);
                    if (x<w-1) visit(i+1);
                    if (i>=w) visit(i-w);
                    if (i<w*(h-1)) visit(i+w);
                }
                return edge;
            }
            // 极窄的残脊在低分辨率下可能闭合。若主岛接陆或海槽封口，换下一个候选。
            if (flood(rock,false)) return null;
            seen.fill(0);
            if (!flood(gate,true)) return null;
            if (!seen[dy*w+dx] && !seen[dy*w+dx+Math.round(.5*radius*ca/c)+w*Math.round(.5*radius*sa)]) return null;
            let best=Infinity;
            for (const [i,dist] of bays) {
                if (z[i]<=1 || z[i]>270) continue;
                let sea=-1, flat=0, slope=0;
                for (const j of [i-1,i+1,i-w,i+w]) {
                    if (seen[j] && (sea<0 || z[j]<z[sea])) sea=j;
                    else if (z[j]>0) {
                        flat++;
                        slope+=Math.abs(z[i]-z[j]);
                    }
                }
                if (sea<0 || flat<2) continue;
                const score=dist*460+Math.abs(z[i]-45)+.58*slope+Math.max(0,z[sea]+50);
                if (score<best) { port=i; water=sea; best=score; }
            }
            if (port<0) return null;
        } else {
            if (port<0) return null;
            for (let i=0;i<z.length;i++) if (!locked[i]) {
                const d = Math.hypot((i%w-dx)*c,Math.floor(i/w)-dy)/radius;
                if (d<.95 && z[i]<=0) z[i]=.5;
                if (d<.68 && (water<0 || z[i]<z[water])) water=i;
            }
        }
        for (let i=0;i<z.length;i++) {
            if (locked[i]) continue;
            const j=index(i);
            elev[j]=z[i];
            if (P.lakeSeed) P.lakeSeed[j]=+(basin && i===water);
        }
        let minE=Infinity, maxE=-Infinity;
        for (const value of elev) {
            minE=Math.min(minE,value);
            maxE=Math.max(maxE,value);
        }
        P.minE=minE;
        P.maxE=maxE;
        const X = (i: number) => index(i)%W, Y = (i: number) => Math.floor(index(i)/W);
        return {x:X(rock),y:Y(rock),radius,centerX:cx,centerY:cy,mouthX:X(port),mouthY:Y(port),
            waterX:X(water),waterY:Y(water),phase,basin,age};
    }

    function build(P: any,cfg: any,seed: number,free: any,placement: any) {
        const rnd = G.Noise.mulberry32(seed), noise = G.Noise.simplex2(seed ^ 0x2d9fc473);
        const basin = cfg.magic.ancient==='basin', age = rnd();
        const km = tau*cfg.radius/P.W;
        const radius = placement?.radius ?? Math.min(P.W*.047,(1140+345*rnd())/km);
        for (const site of locations(P,radius,basin,rnd,free,placement)) {
            const sea = carve(P,site,radius,age,basin,noise,rnd);
            if (sea) return {...sea,radiusKm:radius*km};
        }
        return null;
    }
    G.AncientSea = {build};
})(globalThis);
