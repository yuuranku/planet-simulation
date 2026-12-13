/* 母树在各级实景中共用的根系。长度与分叉位置以树心为原点，
 * 实景窗口只裁切结果，不能参与定向、抽签或改变根宽。 */
self.TreeGround = (() => {
    'use strict';
    const sat=x=>Math.max(0,Math.min(1,x));
    const blend=(a,b,t)=>a+t*(b-a);
    const step=(a,b,x)=>{const u=sat((x-a)/(b-a));return u*u*(3-2*u);};
    function build(src,half,n,cell,regional,bank,{rng,hash32,noise2}) {
        const {center:[cx,cy],squeeze,scale,side,seed}=src;
        const origin=-half+(regional ? cell/2 : 0), extent=half+520;
        const noise=noise2(hash32(seed,'buttress'));
        const ridge=new Uint8Array(n*n), forest=new Uint8Array(n*n);
        const fibers={bark:[],rib:[],moss:[]},arms=[];
        function sample(field,x,y) {
            const u=Math.min(side-1.00001,sat((x/half+1)*.5)*(side-1));
            const v=Math.min(side-1.00001,sat((y/half+1)*.5)*(side-1));
            const i=(u|0)+(v|0)*side;
            return blend(blend(field[i],field[i+1],u%1),blend(field[i+side],field[i+side+1],u%1),v%1)/255;
        }
        // 连续木脊与树皮细纹使用同一截面，支根从主根上的实际采样点生出。
        function section(a,b) {
            const dx=b.x-a.x,dy=b.y-a.y, d2=dx*dx+dy*dy, r=Math.max(a.w,b.w);
            if(!d2 || r<1)return;
            const left=Math.max(0,Math.ceil((Math.min(a.x,b.x)-r-origin)/cell));
            const right=Math.min(n-1,Math.floor((Math.max(a.x,b.x)+r-origin)/cell));
            const top=Math.max(0,Math.ceil((Math.min(a.y,b.y)-r-origin)/cell));
            const bottom=Math.min(n-1,Math.floor((Math.max(a.y,b.y)+r-origin)/cell));
            for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++) {
                const x=i*cell+origin-a.x, y=j*cell+origin-a.y;
                const t=sat((x*dx+y*dy)/d2), w=blend(a.w,b.w,t);
                const dist=((x-dx*t)**2+(y-dy*t)**2)/(w*w);
                if(dist>=1)continue;
                const k=j*n+i;
                ridge[k]=Math.max(ridge[k],255*(1-step(.02,1,dist))*step(0,14,w));
            }
        }
        function trace(path,lines,key) {
            for(let i=1;i<path.length;i++)section(path[i-1],path[i]);
            for(let j=0;j<lines;j++) {
                const side=(2*j/(lines-1)-1)*.73+.06*noise(key,j*.46);
                const out=(j===0 || j===lines-1) ? fibers.moss : j%2 ? fibers.rib : fibers.bark;
                let prior;
                for(let i=0;i<path.length;i++) {
                    const q=path[i],a=path[i-1]||q,b=path[i+1]||q;
                    const dx=b.x-a.x,dy=b.y-a.y,inv=1/(Math.hypot(dx,dy)||1);
                    const stem=Math.hypot((q.x-cx)/squeeze,q.y-cy);
                    const warp=.085*noise(q.u/134+j,key)+.038*noise(q.u/51,key+j);
                    const t=q.w*(side+warp)*(.80+.20*step(1350,2350,stem))*step(75,585,stem)*inv;
                    const x=q.x-dy*t,y=q.y+dx*t;
                    if(Math.max(Math.abs(x),Math.abs(y))>half+24 || bank(x,y)<.65) {prior=null;continue;}
                    const depth=sample(src.roots,x,y)+sample(src.shade,x,y);
                    const relief=noise(q.u/129+j,key-11)+.27*noise(q.u/63,key+9);
                    const w=Math.min(4,q.w*.046)*step(570,780,stem+27*warp)*step(0,12,q.w)*
                        step(.09,.43,depth)*step(-.79,.56,relief);
                    const edge=[x-dy*inv*w,y+dx*inv*w,x+dy*inv*w,y-dx*inv*w];
                    if(prior && (w>.05 || prior[0]!==prior[2]))out.push(...prior,edge[2],edge[3],edge[0],edge[1]);
                    prior=edge;
                }
            }
        }
        function point(x,y,w,u) {
            return {x:cx+x*squeeze,y:cy+y,w,u};
        }
        function fork(x,y,angle,length,width,key,buried) {
            const ca=Math.cos(angle),sa=Math.sin(angle), path=[],count=Math.ceil(length/23);
            for(let i=0;i<=count;i++) {
                const t=i/count,u=length*t;
                const bend=step(0,230,u)*(92*noise(u/470,key)+19*noise(u/125,key-7));
                const w=width*Math.pow(1-t, .83)*(.94+.24*noise(u/172,key))*(buried?step(0,.32,t):1);
                path.push(point(x+u*ca-bend*sa,y+u*sa+bend*ca,w,u));
            }
            trace(path,5,key);
        }
        const gx=-cx/squeeze,gy=-cy;
        const room=extent*Math.hypot(1,1/squeeze);
        for(let id=0;id<src.limbs.length;id++) {
            const [ox,oy,vx,vy,,width,change]=src.limbs[id];
            const x=ox*scale,y=oy*scale, len=Math.hypot(vx,vy)*scale;
            const ca=vx*scale/len,sa=vy*scale/len;
            const u0=(gx-x)*ca+(gy-y)*sa;
            const reach=room+3950;
            if(Math.abs((gy-y)*ca-(gx-x)*sa)>reach || u0 < -reach || u0>len+reach)continue;
            const key=id*71+11, trunk=!ox&&!oy, path=[];
            const count=Math.ceil(len/21),start=Math.max(0,Math.floor((u0-reach)/21));
            for(let i=start;i<=count && i*21<u0+reach;i++) {
                const u=Math.min(len,i*21), t=u/len;
                const swing=step(0,1350,Math.min(u,len-u));
                const v=swing*(165*noise(u/990,key)+43*noise(u/286,key+5)+7*noise(u/88,key+1));
                const w=(15+440*(width+t*change)+(trunk ? 205*step(1680,630,u) : 0))*
                    (1+swing*(.31*noise(u/242,key-2)+.105*noise(u/94,key+8)));
                const X=x+u*ca-v*sa,Y=y+u*sa+v*ca;
                path.push(point(X,Y,w,u));
                if(trunk && i===61) {
                    const r=rng(hash32(seed,id,'lateral'));
                    const sign=r()<.5?-1:1;
                    fork(X,Y,Math.atan2(sa,ca)+sign*(.29+.48*r()),610+r()*970,w*.62,key+367,false);
                }
                if(i%89===47 && (!trunk || u>1230)) {
                    const r=rng(hash32(seed,id,i));
                    fork(X,Y,Math.atan2(sa,ca)+(r()<.5?-1:1)*(.34+r()*.54),1060+2170*r(),w*.64,key+i,false);
                }
            }
            if(trunk && start===0)arms.push(path.slice(25,77));
            trace(path,9,key);
        }
        // 遥远根带只偶尔露出一截浅埋的小根，按世界坐标定向，不以港口或城市为中心。
        const gap=3200;
        for(let j=Math.floor((gy-room)/gap)-1;j<=Math.ceil((gy+room)/gap)+1;j++) {
            for(let i=Math.floor((gx-room)/gap)-1;i<=Math.ceil((gx+room)/gap)+1;i++) {
                const r=rng(hash32(seed,'feeder',i,j)),x=(i+r())*gap,y=(j+r())*gap;
                const dist=Math.hypot(x,y);
                if(dist<6100 || dist>2*scale)continue;
                const angle=Math.atan2(y,x)+.86*(r()-.5);
                fork(x,y,angle,1300+1600*r(),24+r()*28,i*419+j,true);
            }
        }
        for(let j=0,k=0;j<n;j++) for(let i=0;i<n;i++,k++) {
            const x=origin+i*cell,y=origin+j*cell, dry=bank(x,y);
            if(!dry){ridge[k]=0;continue;}
            const X=(x-cx)/squeeze,Y=y-cy;
            const band=sample(src.roots,x,y),shade=sample(src.shade,x,y);
            const relief=noise(X/248,Y/215),grain=noise(X/75,Y/67);
            if(Math.abs(X)<970 && Math.abs(Y)<970) {
                const d=Math.hypot(X,Y),a=Math.atan2(Y,X);
                const stem=step(905,781,d+28*relief+10*grain+14*Math.sin(9*a+grain));
                ridge[k]=Math.max(ridge[k],stem*255*(.88+.12*Math.sin(a*23+grain+d/46)));
            }
            if(ridge[k]) {
                const d=Math.hypot(X,Y);
                // 顺纹起伏的树皮从不规则根颈辐射，木质凸起和苔藓槽不受取景框影响。
                const fold=noise(X/58+grain*.4,Y/42)+.52*noise(X/23,Y/19);
                const flute=d<950 ? Math.sin(Math.atan2(Y,X)*37+grain*2+fold+d*.025)*step(950,520,d) : 0;
                ridge[k]*=dry*sat(band*2+shade*2.2)*sat(.91+.17*fold+.10*flute);
            }
            forest[k]=255*dry*sat(.85*shade+.49*band+.37*relief+.19*grain);
        }
        for(const name in fibers)fibers[name]=Float32Array.from(fibers[name]);
        if(Math.max(Math.abs(cx),Math.abs(cy))<half+1690) {
            fibers.stem={cx,cy,squeeze,seed,arms};
        }
        return {ridge,forest,fibers};
    }
    // 实有进城干路跨过板根时架木栈。只取真正压根的路段，沿用道路切线和宽度。
    function walks(out,read,x,y,u,v,w) {
        const length=Math.hypot(u-x,v-y),steps=Math.ceil(length/4);
        let start;
        for(let i=0;i<steps;i++) {
            const t=(i+.5)/steps;
            const raised=read(blend(x,u,t),blend(y,v,t))>39;
            if(raised && start===undefined)start=i/steps;
            if(start!==undefined && (!raised || i===steps-1)) {
                const end=raised?1:i/steps;
                out.push(blend(x,u,start),blend(y,v,start),blend(x,u,end),blend(y,v,end),Math.max(w,3.6));
                start=undefined;
            }
        }
    }
    return {build,walks};
})();
