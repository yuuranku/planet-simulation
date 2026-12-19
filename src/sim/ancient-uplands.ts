/* 内陆远古地貌。大地图和近景共用同一截面，沿主轴的长度单位为地貌半径。 */
(function (G: any) {
    'use strict';
    const sizes: Record<string, number>={spine:865,terrace:750,pearls:615,sails:580};
    const clamp=(x: number)=>Math.min(1,Math.max(0,x));
    function smooth(a: number,b: number,x: number) {
        const v=clamp((x-a)/(b-a));
        return v*v*(3-2*v);
    }
    function profile(kind: string,age: number) {
        const {sin,cos,abs,hypot,max,round}=Math;
        if(kind==='spine')return (u: number,v: number)=>{
            // 先求弯曲的中轴，再沿两侧展开不等长的肋弓。向尾部逐渐收小。
            const y=v-.095*sin(u*4)-.036*sin(u*8);
            const i=u*8.4+.52*u*u, f=i-round(i), a=abs(y);
            const tip=smooth(1.01,.74,abs(u));
            const column=smooth(.083,.018,a/(1-.38*u))*(.79+.21*cos(f*6.28))*tip;
            const k=i-.27*abs(y)-19*y*y-.3*y;
            const j=round(k);
            const length=(.49-.18*u-.29*u*u+.035*sin(4*j+age*3+Math.sign(y)))*smooth(7.4,4.8,abs(j));
            if(length<=0 || a>length)return column;
            const t=a/length, d=abs(k-j);
            const width=(.42-.24*t)*(1-.2*u);
            const shoulder=smooth(width,.045,d)*smooth(1,.63,t);
            const gaps=smooth(.055,.15,abs(t-(.36+.19*sin(j*7+age*9+y))));
            return max(column,shoulder*(.92-.27*t)*(.97-age*.23)*(.36+.64*gaps));
        };
        if(kind==='terrace')return (u: number,v: number)=>{
            const r=hypot(u+.14*v,v*1.16)+.049*sin(8*v+4*u)+.023*sin(17*u-6*v);
            const saddle=smooth(.02,.17,abs(v-.21*sin(5*u)));
            return (.72+.28*saddle)*(.27*smooth(.96,.86,r)+.33*smooth(.71,.62,r)+
                .21*smooth(.44,.38,r)+.19*smooth(.28,.21,r));
        };
        if(kind==='pearls')return (u: number,v: number)=>{
            const i=round(u/.31);
            if(abs(i)>2)return 0;
            const r=hypot(u-i*.31,v-.043*i*i+.058*sin(2*i)) / (.123+.025*cos(i*2+age*4));
            return .72*smooth(1.6,1.05,r)*smooth(.59,.97,r)-smooth(.95,.5,r);
        };
        if(kind==='sails')return (u: number,v: number)=>{
            const b=v+u*.23+.084*sin(3*u+2*v);
            const row=b*9, j=round(row);
            const d=row-j;
            const h=.52+.21*sin(j*2.3);
            const along=abs(u-.2*cos(5*j));
            return smooth(.47,.025,abs(d)*(d>0?1.87:1))*smooth(h+.22,.05,along)*
                smooth(.75,.36,abs(b))*(.68+.32*sin(u*15-j*7));
        };
        return null;
    }
    function build(P: any, cfg: any, seed: number, free?: (x: number, y: number, radius: number) => boolean, count: number = 1, placement?: { x?: number; y?: number; radius?: number }) {
        const kind=cfg.magic.ancient, {elev,W,H}=P;
        const random=G.Noise.mulberry32(seed);
        const age=random(), relief=profile(kind,age);
        if(!relief)return null;
        const cellKm=2*Math.PI*cfg.radius/W, n=G.Noise.simplex2(seed^0x759849ec);
        const radius=placement?.radius ?? Math.min(W*Math.max(.022,.044/Math.sqrt(Math.max(1,count/2))),sizes[kind]*(.91+.18*random())/cellKm);
        let selected: any, best=-Infinity;
        // 岩脊要求连续的陆地，坑湖优先找缓坡。狭长地形仅测量其主轴两侧。
        for(let attempt=0;attempt<(placement ? 24 : 2200);attempt++) {
            const x=placement?.x ?? Math.floor(random()*W), y=placement?.y ?? Math.floor((.23+.54*random())*H);
            const z=elev[y*W+x];
            if(z<=0 || z>3100 || (free && !free(x,y,radius)))continue;
            const phase=(random()-.5)*Math.PI, f=G.AncientFault.frame(P,x,y,radius,phase);
            let dry=0, rough=0;
            const width=kind==='pearls'?.18:kind==='terrace'?.64:.42;
            for(const a of [-.79,-.48,-.25,0,.31,.52,.78])for(const b of [-width,0,width]) {
                const value=elev[f.cell(a,b)];
                if(value>0)dry++;
                rough+=Math.abs(value-z);
            }
            if(dry<18)continue;
            const score=dry*2-rough/(kind==='pearls'?1500:5000)+random()-.001*Math.abs(z-400);
            if(score>best){selected={x,y,phase,f,z};best=score;}
        }
        if(!selected)return null;
        const {x,y,phase,f,z}=selected;
        const span=Math.ceil(1.28*radius), sx=Math.ceil(span/f.cos*1.2);
        if(kind==='pearls')P.lakeSeed ||= new Uint8Array(W*H);
        let peak=0,anchor: { x: number; y: number } | undefined;
        for(let j=-span;j<=span;j++){
            const row=y+j;
            if(row<0 || row>=H)continue;
            for(let i=-sx;i<=sx;i++) {
            const col = (((x + i) % W) + W) % W, index = row * W + col, old = elev[index];
            if(old<=0)continue;
            const [u,v]=f.local(i,j), d=Math.hypot(u,v);
            if(d>=1.16)continue;
            const grain=n(u*13,v*13), band=n(u*4,v*4);
            const h=relief(u+.008*grain,v+.009*band);
            const mask=smooth(1.16,.82,d);
            let value=old;
            if(kind==='pearls') {
                const weight=smooth(0,.42,Math.abs(h));
                value+=weight*(Math.max(280,z)-old)+h*(330+65*grain);
                P.lakeSeed[index]=+(h<-.52);
            } else if(kind==='terrace') {
                value+=smooth(0,.18,h)*(z*.58-old*.58)+h*2350+45*grain;
            } else value+=h*(kind==='spine'?1930:1460)*(.98+.16*band+.13*grain);
            value=Math.max(2,old+(value-old)*mask);
            elev[index]=value;
            P.minE=Math.min(P.minE,value);
            P.maxE=Math.max(P.maxE,value);
            const score=h-2.8*d;
            if(score>peak || !anchor){peak=score;anchor={x:col,y:row};}
        }
        }
        return {...anchor,centerX:x,centerY:y,phase,age,radius,radiusKm:radius*cellKm};
    }
    G.AncientUplands={build,profile};
})(globalThis);

