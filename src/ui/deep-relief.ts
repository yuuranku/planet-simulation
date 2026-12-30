/* 洞厅和海床共用一张连续地表。格心位置保持与城址、四邻通路和汇流图一致。 */
interface DeepReliefScope {
    Noise: any;
    Render: any;
    DeepRelief: any;
    [key: string]: any;
}

(function (G: DeepReliefScope) {
'use strict';
const cache = new WeakMap();
const unit = (t: number): number => Math.max(0, Math.min(1, t));
const smooth = (t: number): number => (t=unit(t), t*t*(3-2*t));
function rgb(hex: string) {
    const n=parseInt(hex.slice(1),16);
    return [n>>16,n>>8&255,n&255];
}
function canvas(w: number,h: number) {
    const c=document.createElement('canvas');
    c.width=w; c.height=h;
    return c;
}

// 半格处预采样二次 B 样条。两轴分离，东西环绕；保留一格宽的洞道和隔墙。
function spline(field: any,W: any,H: any) {
    const w=W*2, out=new Float32Array(w*H*2), mid=new Float32Array(w*H);
    for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
        const i=y*W+x, a=field[x?i-1:i+W-1], b=field[i], c=field[x===W-1?i+1-W:i+1];
        mid[2*i]=(a+6*b+c)*.125;
        mid[2*i+1]=.5*(b+c);
    }
    for(let y=0;y<H;y++) for(let x=0;x<w;x++) {
        const i=y*w+x, j=i+y*w;
        const a=mid[y?i-w:i], b=mid[i], c=mid[y===H-1?i:i+w];
        out[j]=(a+6*b+c)*.125;
        out[j+w]=.5*(b+c);
    }
    return out;
}

// 一格以上的褶皱来自本层标高。细小裂理按同一颗种子的 simplex 场扰动，
// 边缘交叠使纹理本身无缝。大范围位置差异由下方球面噪声给出。
function texture(seed: any,q: any) {
    const n=G.Noise.simplex2(seed), u=new Float32Array(65536), v=new Float32Array(65536);
    const ridge=new Float32Array(65536), rock=new Float32Array(65536);
    for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
        const i=y*256+x, a=smooth((x-220)/36), b=smooth((y-220)/36);
        function grain(scale: number,offset: number) {
            const s=scale/q, px=x*s+offset, py=y*s;
            const left=n(px,py);
            let value=left;
            if(a) value+=a*(n(px-256*s,py)-left);
            if(b) {
                let top=n(px,py-256*s);
                if(a) top+=a*(n(px-256*s,py-256*s)-top);
                value+=b*(top-value);
            }
            return value;
        }
        const fold=grain(.67,19), detail=grain(1.94,46);
        u[i]=.155*fold+.048*detail;
        v[i]=.157*grain(.63,71)+.048*grain(2.07,138);
        ridge[i]=.49-Math.abs(fold+.27*detail)+.09*detail;
        rock[i]=grain(.265,81);
    }
    return {u,v,ridge,rock};
}
// 数值图例与像素使用同一张标尺。地下以海面为零，海床标注正值水深。
const charts: any={
    cave:{
        title:'岩床标高',
        stops:[[6000,'#fbf6e9'],[2800,'#d5b19a'],[1500,'#b57754'],[650,'#dc9b5d'],
            [0,'#efca82'],[-350,'#d6cf91'],[-700,'#a6b987'],[-1200,'#699387'],
            [-2200,'#50757f'],[-4000,'#514e72'],[-7000,'#343451']],
        marks:[[0,'#393847'],[4,'#4bbac5'],[5,'#235582'],[6,'#dc7046'],[7,'#5e955d'],[8,'#c694e9']]
    },
    seabed:{
        title:'海床水深',
        stops:[[0,'#d8f4e6'],[200,'#94dcd4'],[750,'#59bfc0'],[1500,'#419db3'],
            [2600,'#3586a9'],[3500,'#30729a'],[4100,'#285781'],[4700,'#203e65'],
            [5700,'#162b4c'],[7500,'#0c1832']],
        marks:[[0,'#c8bda0'],[3,'#ee9c7b'],[4,'#0d1c3d'],[5,'#f5ab57'],[6,'#3f9479'],[7,'#ae96da'],[8,'#244460']]
    }
};
function legend(layer: any) {
    const chart=charts[layer.kind];
    return {title:chart.title,unit:'m',stops:chart.stops.map(([value,color]: any)=>({value,color})),
        marks:chart.marks.map(([id,color]: any)=>({id,name:layer.legend[id].name,color}))};
}
function colorScale(layer: any) {
    const table=new Uint8Array(3*14001);
    const stops=charts[layer.kind].stops.map(([z,color]: any)=>[layer.kind==='cave'?z:-z,rgb(color)]);
    let j=1;
    for(let z=7000;z>=-7000;z--) {
        while(j<stops.length-1 && z<stops[j][0]) j++;
        const [a,lo]=stops[j-1], [b,hi]=stops[j], t=unit((a-z)/(a-b));
        for(let k=0;k<3;k++) table[3*(z+7000)+k]=lo[k]+(hi[k]-lo[k])*t;
    }
    return table;
}
function fields(layer: any): any {
    const {W,H,terrain,height,kind,topography:T}=layer, cave=kind==='cave', N=W*H;
    const plane=()=>new Float32Array(N);
    const open=plane(), pool=plane(), z=plane(), hot=plane(), crystal=plane(), organic=plane(), fault=plane();
    const dx=plane(), dy=plane(), streams=new Uint8Array(N), narrow=new Uint8Array(N);
    const passable=Uint8Array.from(terrain,(t: any)=>layer.legend[t].passable);
    const noise=G.Noise.simplex3(layer.seed^0x7385bd43);
    const cos=Float32Array.from({length:W},(_,x)=>Math.cos(x*2*Math.PI/W));
    const sin=Float32Array.from({length:W},(_,x)=>Math.sin(x*2*Math.PI/W));
    for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
        const i=y*W+x, t=terrain[i];
        const a=cos[x]*W*.054,b=sin[x]*W*.054,c=y*.35;
        const l=x?i-1:i+W-1, r=x===W-1?i+1-W:i+1;
        const neighbors=passable[l]+passable[r]+(y?passable[i-W]:0)+(y+1<H?passable[i+W]:0);
        const amplitude=passable[i] && neighbors===4 ? .32 : .16;
        dx[i]=noise(a,b,c)*amplitude;
        dy[i]=noise(a,b,c+43)*amplitude;
        open[i]=t?1:0;
        narrow[i]=(passable[i] && neighbors<=2) as unknown as number;
        z[i]=height[i];
        hot[i]=t===(cave?6:5) ? 1:0;
        crystal[i]=t===(cave?8:7) ? 1:0;
        organic[i]=t===(cave?7:3) ? 1:0;
        if(cave) {
            pool[i]=t===5?1:0;
            if(t===4 || t===5) {
                const j=layer.down[i];
                if(j>=0 && (t===4 || terrain[j]===4)) {
                    const side=j===i-W?0:j===i+W?1:j===r?2:3;
                    streams[i]|=1<<side;
                    streams[j]|=1<<(side^1);
                }
            }
        } else {
            fault[i]=t===4 ? 1:t===8 ? .39:0;
            pool[i]=t===6?1:0;
        }
    }
    const up=(f: any)=>spline(f,W,H);
    const out: any={claim:up(Float32Array.from(layer.seat,v=>v?1:0)),open:up(open),lake:up(pool),z:up(z),dx,dy,streams,narrow,
        hot:up(hot),crystal:up(crystal),organic:up(organic),fault:cave?null:up(fault)};
    if(cave)out.channels=channels(streams,layer.down,layer.flow,W);
    if(!cave) {
        // 使用地表相同的七抽头水深滤波。陆地保留实测山脉，颜色压低以突出海床。
        const w=W*2,h=H*2;
        const depth=G.Render.seaDepthSampler((x: any,y: any)=>T[y*w+x],w,h);
        const land=out.land=new Float32Array(w*h), shore=out.shore=new Float32Array(w*h);
        for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
            const i=y*w+x, r=x===w-1?i+1-w:i+1, v=y===h-1?0:w;
            const n=T[i], e=T[r], a=T[i+v], b=T[r+v];
            land[i]=.25*(Math.max(0,n)+Math.max(0,e)+Math.max(0,a)+Math.max(0,b));
            shore[i]=.25*(((n<0) as unknown as number)+((e<0) as unknown as number)+((a<0) as unknown as number)+((b<0) as unknown as number));
            const local=(Math.min(0,n)+Math.min(0,e)+Math.min(0,a)+Math.min(0,b))*.25;
            out.z[i]=out.z[i]*.34+local*.49+depth(x,y)*.17;
        }
    }
    return out;
}
// 每条暗河只有一个出口。主干在格心附近转弯，支流汇入主干中点，避免十字交叉。
type ChannelPiece = [number,number,number,number,number,number];
function channels(masks: Uint8Array, down: Int32Array, flow: Uint8Array, W: number) {
    const segments = new Map<number,ChannelPiece[]>();
    // 相邻两格共同决定过边位置。连续弯道向内收，直段沿上下游走势过渡。
    const edge = [[0,-.5],[0,.5],[.5,0],[-.5,0]];
    const bend=(i:number,axis:number)=>Number(!!(masks[i]&(1<<axis)))-Number(!!(masks[i]&(1<<(axis^1))));
    for (let i=0;i<masks.length;i++) {
        if(!masks[i])continue;
        const adj=[i-W,i+W,i%W===W-1?i+1-W:i+1,i%W?i-1:i+W-1];
        const branches=[0,1,2,3].filter(s=>masks[i]&(1<<s)).sort((a,b)=>flow[adj[b]]-flow[adj[a]]);
        const outlet=branches.find(s=>adj[s]===down[i]);
        const inputs=branches.filter(s=>s!==outlet);
        const pieces:ChannelPiece[]=[];
        const width=(s:number)=>.042+.00105*flow[down[i]===adj[s]?i:adj[s]];
        const port=(s:number)=>{
            const [x,y]=edge[s],j=adj[s],axis=x?1:2;
            const shift=.145*(bend(i,axis)+bend(j,axis));
            return [x||shift,y||shift];
        };
        const curve=(s:number,x:number,y:number,w:number)=>{
            const [u,v]=port(s),r=width(s);
            const steps=u*y===v*x?1:6;
            let a=u,b=v,h=r;
            for(let n=1;n<=steps;n++){
                const t=n/steps, m=1-t;
                const X=m*m*u+t*t*x,Y=m*m*v+t*t*y,z=m*r+t*w;
                pieces.push([a,b,X-a,Y-b,h,z-h]);
                a=X;b=Y;h=z;
            }
        };
        if (outlet!==undefined && inputs.length) {
            const main=inputs[0];
            const [u,v]=port(main),[a,b]=port(outlet);
            curve(main,a,b,width(outlet));
            const x=(u+a)/4,y=(v+b)/4;
            for(const s of inputs.slice(1))curve(s,x,y,width(s));
        } else {
            for(const s of branches)curve(s,0,0,width(s)*.76);
        }
        segments.set(i,pieces);
    }
    return segments;
}
function channel(pieces:ChannelPiece[]|undefined,x:number,y:number) {
    if(!pieces)return .077-Math.hypot(x,y);
    let margin=-1;
    for(const [a,b,u,v,w,dw] of pieces) {
        const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v)));
        const dx=x-a-t*u,dy=y-b-t*v;
        margin=Math.max(margin,w+dw*t-Math.sqrt(dx*dx+dy*dy));
    }
    return margin;
}
function mix(m: any,i: any,j: any,k: any,l: any,a: any,b: any,c: any,d: any) { return a*m[i]+b*m[j]+c*m[k]+d*m[l]; }
// 城域的拐角也从相邻控制点插值。只在三方同属一城时圆化，不在斜角相接处搭桥。
function district(seat: any,id: any,x: any,y: any,W: any) {
    const a=Math.abs(x), b=Math.abs(y), center=seat[id];
    if(center && a+b-a*b<=.5) return center;
    const dy=y<0?-W:W;
    const dx=x<0?(id%W?-1:W-1):(id%W===W-1?1-W:1);
    const other=seat[id+dx];
    if(!center) return a>b ? other || seat[id+dy] : seat[id+dy] || other;
    return other && other!==center && other===seat[id+dy] && other===seat[id+dx+dy]?other:center;
}


// 基础世界与高倍率视窗使用同一地质采样函数。局部制图留出西、北各一个坡度样点。
const WIDTH=4096;
function paint(layer: any,base: any,zoom=1,ox=0,oy=0,width=WIDTH,height=WIDTH/2) {
    const {W,H,kind,seat,terrain}=layer, cave=kind==='cave';
    const q=WIDTH*zoom/W,w=2*W, far=zoom===1;
    const img=canvas(width,height), ctx: any=img.getContext('2d');
    const pixels=ctx.createImageData(width,height), data=pixels.data;
    const {p,scale,grain,seats,tones,source}=base;
    const {claim,open,lake,z,dx,dy,streams,narrow,hot,crystal,organic,fault,land,shore}=base.f;
    const previous=new Float32Array(width+1), lineZ=new Float32Array(width+1);
    const ground=G.Render.RAMPS.land.out, topLight=G.Render.reliefLight;
    const intervals=G.Render.contourLevels(6000,far?10:17);
    const seaStep=far?600:300, caveStep=far?250:125;
    const frequency=1/zoom;
    for(let y=far?0:-1;y<height;y++) {
        const V=(oy+y+.5)/q-.5, v0=Math.floor(V), dv=V-v0;
        const top=Math.max(0,v0)*W, bottom=Math.min(H-1,v0+1)*W;
        const ty0=(oy+y+.5)*frequency-.5, gy=Math.floor(ty0), sy=ty0-gy;
        let west=0,last=0;
        for(let x=far?0:-1;x<width;x++) {
            const index=y*width+x, U=(ox+x+.5)/q-.5;
            const tx0=(ox+x+.5)*frequency-.5, gx=Math.floor(tx0), sx=tx0-gx;
            const ti=(gy&255)*256+(gx&255);
            let nu=grain.u[ti],nv=grain.v[ti],fold=grain.ridge[ti],grainZ=grain.rock[ti];
            if(!far) {
                const j=(gy&255)*256+((gx+1)&255), k=(ti+256)&65535, l=(j+256)&65535;
                const a=(1-sx)*(1-sy),b=sx*(1-sy),c=(1-sx)*sy,d=sx*sy;
                const fine=((oy+y)&255)*256+((ox+x)&255);
                nu=mix(grain.u,ti,j,k,l,a,b,c,d)+.15*grain.u[fine];
                nv=mix(grain.v,ti,j,k,l,a,b,c,d)+.15*grain.v[fine];
                fold=mix(grain.ridge,ti,j,k,l,a,b,c,d)+.29*grain.ridge[fine];
                grainZ=mix(grain.rock,ti,j,k,l,a,b,c,d);
            }
            const x0=Math.floor(U),du=U-x0,left=x0<0?W-1:x0,right=left===W-1?0:left+1;
            const aa=(1-du)*(1-dv), ab=du*(1-dv), ac=(1-du)*dv, ad=du*dv;
            const tx=mix(dx,top+left,top+right,bottom+left,bottom+right,aa,ab,ac,ad);
            const ty=mix(dy,top+left,top+right,bottom+left,bottom+right,aa,ab,ac,ad);
            const home=(dv<.5?top:bottom)+(du<.5?left:right);
            const gain=narrow[home] ? .12+.88*smooth((Math.max(Math.min(du,1-du),Math.min(dv,1-dv))-.1)/.35) : 1;
            let u=U+gain*(nu+tx), v=V+gain*(nv+ty);
            if(u<0) u+=W; else if(u>=W) u-=W;
            v=Math.max(0,Math.min(H-1,v));
            const X=Math.floor(2*u), Y=Math.floor(2*v), a=2*u-X, b=2*v-Y;
            const i=Y*w+X,j=X===w-1?i+1-w:i+1,k=i+w,l=j+w;
            const A=(1-a)*(1-b), B=a*(1-b), C=(1-a)*b, D=a*b;
            const room=mix(open,i,j,k,l,A,B,C,D);
            const xx=Math.floor(u+.5), yy=Math.floor(v+.5), id=yy*W+(xx===W?0:xx);
            let border=room;
            if(!cave && room>0 && room<1) {
                const detail=mix(shore,i,j,k,l,A,B,C,D);
                border+=(detail-room)*.36*smooth(1-Math.abs(room-.5)*5);
            }
            const edge=smooth((border-.5)*q+ .5);
            const ridge=1-Math.abs(.39+grainZ+.25*fold+tx+ty);
            let elevation=mix(z,i,j,k,l,A,B,C,D);
            const alt=cave?0:mix(land,i,j,k,l,A,B,C,D);
            const contourZ=cave?elevation:elevation*edge+alt*(1-edge);
            const cut=3*Math.max(0,edge*(1-edge));
            const level=3*Math.max(0,Math.min(14000,Math.round(elevation)+7000));
            let r=scale[level], g=scale[level+1], h=scale[level+2], water=0;
            let cliff=0, gems=0, metal=0, glow=0, cover=0;
            if(edge>0) {
                if(cave) {
                    const basin=mix(lake,i,j,k,l,A,B,C,D);
                    const pool=smooth((basin-.39)*q+.5);
                    let river=0;
                    if(streams[id] || terrain[id]===4) {
                        const margin=channel(base.f.channels.get(id),u-xx,v-yy);
                        river=smooth(margin*q*.85+.5);
                    }
                    water=Math.max(pool,river);
                    if(water) {
                        const f=pool*smooth((basin-.35)/.57);
                        r+=water*(p[4][0]*(1-f)+p[5][0]*f-r);
                        g+=water*(p[4][1]*(1-f)+p[5][1]*f-g);
                        h+=water*(p[4][2]*(1-f)+p[5][2]*f-h);
                    }
                } else {
                    const trough=mix(fault,i,j,k,l,A,B,C,D);
                    const kelp=mix(lake,i,j,k,l,A,B,C,D);
                    cliff=smooth((trough-.23)/.58);
                    const dark=smooth((trough-.12)/.46)*.66;
                    r+=dark*(p[4][0]-r); g+=dark*(p[4][1]-g); h+=dark*(p[4][2]-h);
                    const leaf=smooth((kelp-.12+.15*fold)/.58)*.7;
                    r+=leaf*(p[6][0]-r); g+=leaf*(p[6][1]-g); h+=leaf*(p[6][2]-h);
                }
                const stone=mix(crystal,i,j,k,l,A,B,C,D);
                const heat=mix(hot,i,j,k,l,A,B,C,D);
                const reef=mix(organic,i,j,k,l,A,B,C,D);
                const vein=Math.abs(grainZ+.48*fold+tx+.3*ty);
                const crack=smooth(1-vein/(far ? .23:.14));
                const mineral=smooth((stone-.08)/.57)*(1-water);
                const spring=smooth((heat-.09)/.54)*(1-water);
                cover=smooth((reef-.1+.17*fold)/.5)*(1-water);
                const natural=p[cave?7:3];
                const t=cover*(cave ? .44+.19*fold:.38+.34*crack+.16*ridge);
                r+=t*(natural[0]-r); g+=t*(natural[1]-g); h+=t*(natural[2]-h);
                const ore=p[cave?8:7],vent=p[cave?6:5];
                gems=mineral*(.26+.68*crack);
                metal=spring*(.32+.5*crack+.1*fold);
                r+=gems*(ore[0]-r)+metal*(vent[0]-r);
                g+=gems*(ore[1]-g)+metal*(vent[1]-g);
                h+=gems*(ore[2]-h)+metal*(vent[2]-h);
                glow=(mineral+spring)*crack*crack;
            }
            if(edge<1) {
                if(cave) {
                    const stratum=unit(.55+.00006*elevation+.21*grainZ+.16*fold);
                    r=edge*r+(1-edge)*(30+45*stratum);
                    g=edge*g+(1-edge)*(30+41*stratum);
                    h=edge*h+(1-edge)*(47+46*stratum);
                } else {
                    const m=3*Math.min(255,Math.round(alt*.0425));
                    const value=.26*ground[m]+.54*ground[m+1]+.2*ground[m+2];
                    r=edge*r+(1-edge)*(.29*ground[m]+.56*value+28);
                    g=edge*g+(1-edge)*(.29*ground[m+1]+.56*value+12);
                    h=edge*h+(1-edge)*(.29*ground[m+2]+.56*value+8);
                }
            }
            // 西北入射光。岩壁、海沟与河床有独立的局部高差，等高线只取真实标高。
            const textureZ=(1-.94*water)*(cave?50:40)*(fold+.76*ridge);
            const terrainZ=contourZ+(cave?(1-edge)*390-water*86:-cliff*530)+textureZ;
            const dxZ=terrainZ-west, dyZ=terrainZ-previous[x+1];
            const gxZ=dxZ*q/(cave?660:900), gyZ=dyZ*q/(cave?660:900);
            const diffuse=(.5*(gxZ+gyZ)+.7071)/Math.sqrt(1+gxZ*gxZ+gyZ*gyZ);
            let tint=1+(far && (!x||!y)?0:.55)*(diffuse-.7071);
            const slope=Math.abs(contourZ-last)+Math.abs(contourZ-lineZ[x+1]);
            previous[x+1]=west=terrainZ;
            lineZ[x+1]=last=contourZ;
            if(x<0 || y<0) continue;
            if(slope>1 && water<.1) {
                let dist;
                if(!cave && edge<.5) {
                    const t=unit(Math.sqrt(Math.max(0,alt)/6000));
                    const slot=Math.min(intervals.length-1,Math.max(0,Math.round(t*(intervals.length+1))-1));
                    dist=Math.abs(alt-intervals[slot]);
                } else {
                    const step=cave?caveStep:seaStep;
                    dist=Math.abs(contourZ-Math.round(contourZ/step)*step);
                }
                const line=unit(1-dist/(.76*slope));
                tint+=line*(cave || edge<.5?-.125:.14);
            }
            const shoreLine=smooth(1-Math.abs(border-.5)*q*.79);
            tint+=.045*fold-.12*cut-.075*shoreLine;
            if(cave) {
                tint-=.22*smooth((room-.45)*4)*smooth((.94-room)*4);
                tint+=.076*ridge*(1-water)+.16*water*(1-water);
            } else {
                tint+=.06*ridge;
                if(alt>3900) tint=topLight(tint,Math.max(r,g,h),alt);
            }
            tint=Math.max(cave ? .52:.63,tint);
            if(far) {
                // 无主区沿可供定居的连续边缘收口，海沟和潮带不能直接取最近格。
                const amount=edge*smooth((mix(claim,i,j,k,l,A,B,C,D)-.5)*q*.77+.5);
                if(amount>0) seats[index]=district(seat,id,u-xx,v-yy,W);
                tones[index]=Math.max(0,Math.round(tint*155));
                const duCell=Math.round(u)-Math.round(U);
                // 低四位是原格的邻接索引，高四位是疆域边缘的覆盖率。
                source[index]=(Math.round(amount*15)<<4) | (4+duCell-W*Math.round(duCell/W)+3*(yy-Math.round(V)));
            }
            const at=index*4, light=glow*64*edge;
            data[at]=r*tint+light;
            data[at+1]=g*tint+light*.88;
            data[at+2]=h*tint+light*.78;
            data[at+3]=255;
        }
    }
    ctx.putImageData(pixels,0,0);
    return img;
}

// 在同一张图上给道路圆角和轻微弯曲。道路所连城市、实际里程与商运记录不参与重算。
function roads(layer: any,{img,seats}: any) {
    const {W,H,terrain,legend}=layer, q=img.width/W, paths=new Map();
    const fold=G.Noise.simplex3(layer.seed^0x7129d834), tau=2*Math.PI;
    const wrap=(x: number,width: number): number=>x-Math.floor(x/width)*width;
    // 每段只有四分之一格。对整段包围盒检查推演格与插值后的像素，连擦过角点也算，
    // 同时检验回到下一个原路锚点的通路，以便狭处减小偏移。
    function clear(a: any,b: any) {
        const x0=Math.min(a[0],b[0])+.499999, x1=Math.max(a[0],b[0])+.500001;
        const y0=Math.min(a[1],b[1])+.499999, y1=Math.max(a[1],b[1])+.500001;
        if(y0<0 || y1>=H) return false;
        for(let y=Math.floor(y0);y<=y1;y++) for(let x=Math.floor(x0);x<=x1;x++)
            if(!legend[terrain[y*W+wrap(x,W)]].passable) return false;
        const left=Math.floor(x0*q), right=Math.floor(x1*q), bottom=Math.floor(y1*q);
        for(let y=Math.floor(y0*q);y<=bottom;y++) for(let x=left;x<=right;x++)
            if(!seats[y*img.width+wrap(x,img.width)]) return false;
        return true;
    }
    for(const road of layer.roads) {
        const raw=[], ctrl=[], out: any=[], n=road.points.length-1;
        // 在连续经度上求曲线，避免把日期变更线两侧的邻格插值到世界中央。
        for(const [x,y] of road.points) {
            const prev: any=raw[raw.length-1];
            raw.push([prev ? x-W*Math.round((x-prev[0])/W) : x,y]);
        }
        for(let k=0;k<=n;k++) {
            if(k===0 || k===n) { ctrl.push(raw[k]); continue; }
            const [x,y]=raw[k], a=raw[Math.max(0,k-2)], b=raw[k-1], c=raw[k+1], d=raw[Math.min(n,k+2)];
            const angle=tau*x/W, scale=W*.31/tau;
            const u=Math.cos(angle)*scale, v=Math.sin(angle)*scale;
            const sx=.07*(a[0]+d[0])+.23*(b[0]+c[0])+.4*x;
            const sy=.07*(a[1]+d[1])+.23*(b[1]+c[1])+.4*y;
            ctrl.push([sx+.22*fold(u,v,.28*y),sy+.22*fold(u,v,.28*y+39)]);
        }
        function append(p: any) {
            const x=wrap(p[0]+.5,W)-.5, prev=out[out.length-1];
            if(prev && Math.abs(x-prev[0])>W/2) {
                const shift=prev[0]>x ? W : -W;
                const edge=shift>0 ? W-.5 : -.5;
                const t=(edge-prev[0])/(x+shift-prev[0]);
                const y=prev[1]+t*(p[1]-prev[1]);
                out.push([edge,y],[edge-shift,y]);
            }
            out.push([x,p[1]]);
        }
        let prev=raw[0];
        append(prev);
        for(let k=0;k<n;k++) {
            const a=ctrl[Math.max(0,k-1)], b=ctrl[k], c=ctrl[k+1], d=ctrl[Math.min(n,k+2)];
            for(let j=1;j<=4;j++) {
                if(k+1===n && j===4) { append(raw[n]); break; }
                const t=j*.25, next=k+t, i=Math.min(n-1,Math.floor(next));
                const s=Math.min(1,next+.25-i);
                const x=raw[k][0]+t*(raw[k+1][0]-raw[k][0]), y=raw[k][1]+t*(raw[k+1][1]-raw[k][1]);
                const anchor=[raw[i][0]+s*(raw[i+1][0]-raw[i][0]),raw[i][1]+s*(raw[i+1][1]-raw[i][1])];
                const dx=G.Noise.cr(a[0],b[0],c[0],d[0],t)-x, dy=G.Noise.cr(a[1],b[1],c[1],d[1],t)-y;
                let weight=1, p;
                do {
                    p=[x+weight*dx,y+weight*dy];
                    if(clear(prev,p) && clear(p,anchor)) break;
                    weight=weight>.125 ? weight*.5 : 0;
                } while(weight);
                if(!weight) p=[x,y];
                append(p);
                prev=p;
            }
        }
        paths.set(road,out);
    }
    return paths;
}

function prepare(layer: any) {
    let base=cache.get(layer);
    if(!base) {
        const size=WIDTH*WIDTH/2, p=layer.legend.map((t: any)=>rgb(t.color));
        for(const m of legend(layer).marks) p[m.id]=rgb(m.color);
        base={p,scale:colorScale(layer),f:fields(layer),grain:texture(layer.seed,WIDTH/layer.W),
            seats:new Uint16Array(size),tones:new Uint8Array(size),source:new Uint8Array(size),tiles:new Map()};
        base.img=paint(layer,base);
        base.paths=roads(layer,base);
        base.field={W:WIDTH,H:WIDTH/2,seat:base.seats};
        cache.set(layer,base);
    }
    return base;
}
// 按名称固定色相，同一政体或信仰跨年代沿用同色。
function categoryColor(name:string){
    let h=0;
    for(const ch of name)h=Math.imul(h^ch.charCodeAt(0),16777619);
    return [0,1,2].map(k=>Math.round(146+78*Math.cos(h*.0174533+k*2.094395)));
}
function domains(layer: any,year: number,base: any,topic: string) {
    const {img,seats,tones,source}=base;
    const W=img.width,H=img.height, out=canvas(W,H);
    const pixels=img.getContext('2d').getImageData(0,0,W,H), data=pixels.data;
    const palette=new Array(layer.cities.length+1);
    for(const c of layer.cities) if(c.year<=year) {
        const state=c.timeline.findLast((s:{year:number})=>s.year<=year);
        const nation=layer.countries[state.country-1],p=layer.provinces[c.province-1];
        const civ=layer.cultures[state.dominant];
        let color=rgb(nation.color);
        switch(topic){
            case 'species': color=layer.species[state.species].color; break;
            case 'alliance': color=G['Timeline']?.alliances?.get(state.country-1)?.group.color??[184,175,155];break;
            case 'army': color=categoryColor(G['MilitaryUI'].msysAt(layer.history,state.country-1,year));break;
            case 'culture': color=categoryColor(civ.name);break;
            case 'language': color=categoryColor(civ.language);break;
            case 'religion': color=categoryColor(civ.religion);break;
            case 'system': color=categoryColor(nation.timeline.findLast((s:{year:number})=>s.year<=year).system);break;
            case 'province': {
                const shade=categoryColor(p.name);
                color=color.map((v:number,i:number)=>.56*v+.44*shade[i]);
                break;
            }
            case 'dejure': color=rgb(layer.countries[p.origin-1].color);break;
            case 'govern': {
                const t=state.control/100;
                color=[227-169*t,105+80*t,70+105*t];break;
            }
            case 'pop': {
                const t=Math.min(1,Math.sqrt(state.pop/48000));
                color=[254-110*t,222-184*t,163-108*t];
                break;
            }
        }
        palette[c.id+1]=color;
    }
    for(let i=0;i<seats.length;i++) {
        const color=palette[seats[i]];
        if(!color) continue;
        const amount=.68*(source[i]>>4)/15, shade=(.44+.56*tones[i]/155)*amount;
        const k=4*i;
        data[k]=(1-amount)*data[k]+color[0]*shade;
        data[k+1]=(1-amount)*data[k+1]+color[1]*shade;
        data[k+2]=(1-amount)*data[k+2]+color[2]*shade;
    }
    out.getContext('2d')!.putImageData(pixels,0,0);
    return out;
}
function bake(layer: any,year: any,topic: any) {
    const base=prepare(layer);
    return topic==='terrain' || topic==='trade' || !layer.cities.length?base.img:domains(layer,year,base,topic);
}
function path(layer: any,road: any) {
    return prepare(layer).paths.get(road);
}
function field(layer: any) {
    return prepare(layer).field;
}
function cell(layer: any,x: any,y: any) {
    const q=WIDTH/layer.W;
    x-=layer.W*Math.floor(x/layer.W);
    const px=Math.floor(x*q),py=Math.max(0,Math.min(WIDTH/2-1,Math.floor(y*q)));
    const offset=prepare(layer).source[py*WIDTH+px]&15;
    const cx=Math.floor((px+.5)/q)+offset%3-1;
    const cy=Math.max(0,Math.min(layer.H-1,Math.floor((py+.5)/q)+Math.floor(offset/3)-1));
    return cy*layer.W+((cx%layer.W)+layer.W)%layer.W;
}
// 只重建视野内的近景，镜头拖动时复用已绘制的分块。
function draw(ctx: any,layer: any,img: any,left: any,top: any,w: any,h: any) {
    const base=prepare(layer);
    const dpr=ctx.getTransform().a, zoom=Math.min(4,Math.floor(w*dpr/WIDTH+.36));
    if(zoom<2 || img!==base.img) { ctx.drawImage(img,left,top,w,h); return; }
    const side=256, cols=WIDTH*zoom/side, sx=w/cols, sy=h/(cols/2);
    const x0=Math.max(0,Math.floor(-left/sx)),y0=Math.max(0,Math.floor(-top/sy));
    const x1=Math.min(cols,Math.ceil((ctx.canvas.width/dpr-left)/sx));
    const y1=Math.min(cols/2,Math.ceil((ctx.canvas.height/dpr-top)/sy));
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
        const id=zoom*65536+y*256+x;
        let tile=base.tiles.get(id);
        if(!tile) tile=paint(layer,base,zoom,x*side,y*side,side,side);
        base.tiles.delete(id);
        base.tiles.set(id,tile);
        if(base.tiles.size>100) base.tiles.delete(base.tiles.keys().next().value);
        const ax=Math.round((left+x*sx)*dpr), ay=Math.round((top+y*sy)*dpr);
        const bx=Math.round((left+(x+1)*sx)*dpr), by=Math.round((top+(y+1)*sy)*dpr);
        ctx.drawImage(tile,ax/dpr,ay/dpr,(bx-ax)/dpr,(by-ay)/dpr);
    }
}
G.DeepRelief={bake,path,draw,field,cell,legend,categoryColor};
})(globalThis as unknown as DeepReliefScope);
