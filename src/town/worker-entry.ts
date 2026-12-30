  // 星球推演 · 城市生成器源码/src/worker.js
// 注入脚本提供的全局
interface Window {
    RegionLandscape?: any;
    RegionTexture?: any;
}
  var state: any = null;
  var job: number = 0;
  // Sample the local water surface before interpolation. Dry cells use a large negative
  // depth sentinel, which must never be mixed into the edge of a channel.
  function cityMeshHeights(f: { nf: number; dem: Float32Array; depth: Float32Array; kind: Uint8Array }, half: number, compact: boolean, natural = false, town = false) {
    // 实景中最先变稀的是山脚和河谷两侧。给外圈更多采样行，保留同一套投影和拾取。
    const core = natural || town ? (compact ? 192 : 384) : (compact ? 160 : 256);
    const rim = natural ? (compact ? 56 : 104) : town ? (compact ? 44 : 80) : (compact ? 26 : 40);
    const n = core + 1 + rim * 2, heights = new Float32Array(n*n);
    // A fine shoreline can cross a coarse triangle even when its three corners are
    // all dry. Pin every supporting vertex to the water datum, including the dry
    // edge. The mask still cuts the precise coast and the shader recesses the water
    // by 65 cm. Hulls, quay decks, trees and the banks all sample this same grid.
    const levels = new Float32Array(n*n).fill(Infinity);
    const lo = new Uint16Array(f.nf), hi = new Uint16Array(f.nf);
    const scale = core/(f.nf-1);
    for (let i=0; i<f.nf; i++) {
      lo[i] = rim + Math.max(0,Math.floor((i-.5)*scale));
      hi[i] = rim + Math.min(core,Math.ceil((i+.5)*scale));
    }
    for (let j=0,k=0; j<f.nf; j++) for (let i=0; i<f.nf; i++,k++) {
      if (f.depth[k]<=0 || (f.kind[k]!==1 && f.kind[k]!==2 && !(town && f.kind[k]===3))) continue;
      // The sea has one datum. Preserve the local elevation of inland lakes.
      const level = f.kind[k]===1 ? 0 : f.dem[k]+f.depth[k];
      for (let y=lo[j]; y<=hi[j]; y++) {
        const end = y*n+hi[i];
        for (let p=y*n+lo[i]; p<=end; p++) if (level<levels[p]) levels[p]=level;
      }
    }
    const z = (i: number) => f.dem[i] + Math.max(0,f.depth[i]);
    const cell = (a: number) => Math.max(0,Math.min(core,a-rim))*(f.nf-1)/core;
    for (let j=0; j<n; j++) {
      const y=cell(j), v=Math.min(f.nf-2,Math.floor(y)), b=y-v;
      for (let i=0; i<n; i++) {
        const x=cell(i), u=Math.min(f.nf-2,Math.floor(x)), a=x-u, k=v*f.nf+u;
        const row=Math.max(rim,Math.min(core+rim,j)), col=Math.max(rim,Math.min(core+rim,i));
        const level=levels[row*n+col];
        heights[j*n+i] = level<Infinity ? level : (z(k)*(1-a)+z(k+1)*a)*(1-b)+(z(k+f.nf)*(1-a)+z(k+f.nf+1)*a)*b;
      }
    }
    return { heights, rim, half, reach: 24000 };
  }
  // Signed distance in metres and the nearest water type. The precise water mask still
  // defines the edge. This field sets the width of the material bands independently of zoom.
  function townBankTexture(f: {
    nf: number; kind: Uint8Array; wd: Float32Array; rd: Float32Array; lakeDistance: Float32Array | null;
  }) {
    const {nf, kind, wd, rd, lakeDistance} = f;
    if (!kind.some(k => k !== 0)) return;
    const pixels = new Uint8Array(nf * nf * 2);
    for (let k = 0; k < wd.length; k++) {
      pixels[2*k] = Math.max(0, Math.min(255, Math.round(wd[k]) + 128));
      const river = kind[k] ? kind[k] === 3 : rd[k] <= wd[k];
      const lake = kind[k] === 2 || kind[k] === 4 || (!kind[k] && lakeDistance && lakeDistance[k] <= wd[k]);
      pixels[2*k+1] = river ? 255 : lake ? 128 : 0;
    }
    return { size: nf, pixels };
  }
  // Surfaces that depart from the water datum or carry visible fracture edges.
  // The outer region refresh leaves this central grid intact.
  function naturalMesh(mesh: ReturnType<typeof cityMeshHeights>, fine: {
    nf: number; kind: Uint8Array; wd: Float32Array;
    realm?: {zone: Uint8Array; seam: Uint8Array; power: Uint8Array; eyeX: number; eyeY: number;
      fault?: Float32Array; frost?: {ice: Uint8Array}};
  }, proto: string, seed: number, glacierHeading?: number): number[][] {
    const {heights, half, rim}=mesh, {nf, kind, realm}=fine;
    const whirl=proto==='magic-maelstrom', lava=proto==='magic-ember', dry=proto==='magic-null';
    const bank=proto==='nat-delta'||proto==='nat-oasis';
    const glacier=glacierHeading!==undefined, frost=proto==='magic-frost';
    const n=Math.sqrt(heights.length), size=n-2*rim, step=2*half/(size-1);
    const cone=proto==='nat-volcano', peak=proto==='nat-summit', woods=proto==='nat-forest'&&!glacier;
    const beds=['nat-canyon','nat-mesa','nat-waterfall','nat-rift','magic-fall'].includes(proto);
    if(cone || peak || woods || beds){
      // Read the untouched survey for slopes: carving one side must not change its neighbour's slope.
      const original=heights.slice(), noise=noise2(seed);
      for(let j=1;j<size-1;j++)for(let i=1;i<size-1;i++){
        const x=i*step-half, y=j*step-half, k=(j+rim)*n+i+rim;
        const q=Math.round(j*(nf-1)/(size-1))*nf+Math.round(i*(nf-1)/(size-1));
        if(kind[q] || fine.wd[q]<=8)continue;
        const radius=Math.hypot(x,y)/half;
        const fade=(1-lfStep(.73,1.04,radius))*lfStep(8,woods?110:42,fine.wd[q]);
        if(!fade)continue;
        const z=original[k], slope=Math.hypot(original[k+1]-original[k-1],original[k+n]-original[k-n])/(2*step);
        const steep=lfStep(.1,.79,slope);
        const fold=noise(x/163,y/163), grain=noise(x/34+fold,y/34);
        let delta;
        if(woods) {
          delta=51*noise(x/570+7,y/469)+20*fold+3*grain;
        } else if(beds) {
          const layer=(z+19*fold+6*grain)/31;
          const strata=Math.floor(layer)+lfStep(.3,.71,layer-Math.floor(layer))-layer;
          const broken=noise(x/78+3,y/127+8);
          const ledge=proto==='nat-mesa'?10:proto==='nat-canyon'?7:2;
          delta=lfStep(.06,.48,slope)*(ledge*strata*(1+.58*broken)+9*grain+15*fold+9*broken);
        } else if(peak) {
          // Snow breaks into short gullies between rock shelves, following the
          // changing aspect of the ridge rather than converging on one point.
          const run = x + 46*fold, across = y + 27*noise(x/193,y/202);
          const seam = Math.abs(noise(run/110,across/158));
          delta = steep*(12*fold + 1.8*grain - 7*(1-lfStep(.02,.29,seam)));
        } else {
          // Erosion channels radiate down the volcanic flanks and stop at the caldera.
          const a=Math.atan2(y,x)+.09*fold+.014*grain;
          const gully=Math.abs(noise(13*Math.cos(a)+9,13*Math.sin(a)+3));
          delta=lfStep(.16,.31,radius)*steep*((.31-gully)*16+16*fold+4*grain);
        }
        heights[k]=Math.max(1,z+fade*delta);
      }
    }
    if(!whirl && !lava && !dry && !frost && !glacier && !bank)return [];
    const field=new Float32Array(size*size);
    const axis=siteBasis(glacierHeading??0);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const x=i*step-half, y=j*step-half, p=j*size+i, k=(j+rim)*n+i+rim;
      const q=Math.round(j*(nf-1)/(size-1))*nf+Math.round(i*(nf-1)/(size-1));
      const fade=Math.min(1,Math.min(i,j,size-i-1,size-j-1)*.125);
      if(whirl){
        if(kind[q]!==1)continue;
        const u=(x-(realm?.eyeX??0))/half, v=(y-(realm?.eyeY??0))/half;
        const r=Math.hypot(u,v), wet=lfStep(8,130,-fine.wd[q]);
        const wave=realm ? 2*realm.seam[q]/255-1 : 0;
        const plunge=.26/(1+(r/.138)**2);
        heights[k]+=half*wet*fade*(1-lfStep(.48,.83,r))*
          (.019*Math.exp(-(((r-.39)/.14)**2))+.009*wave*lfStep(0,.16,r)-plunge);
        continue;
      }
      if(bank){
        field[p]=lfStep(2,21,fine.wd[q]);
        if(!kind[q])heights[k]+=fade*field[p]*(1-lfStep(22,55,fine.wd[q]))*(proto==='nat-delta'?2.2:3.7);
        continue;
      }
      if(kind[q] || fine.wd[q]<8)continue;
      if(glacier || frost){
        const section=glacier ? glacierSection(axis.along(x,y),axis.cross(x,y),half) : null;
        const ice=section ? section.ice : (realm?.frost?.ice[q]??0)/255;
        const cut=section ? section.fissure : ice*(realm?.seam[q]??0)/255;
        // Trace tension fractures only. The perimeter of an ice sheet is not a crack.
        field[p]=cut*fade;
        heights[k]+=fade*(9*ice-14*cut);
      } else if(realm && realm.zone[q]===(lava?2:8)){
        const broken=lava && realm.fault ? 1-lfStep(.015,.14,Math.abs(realm.fault[q])) : realm.seam[q]/255;
        field[p]=fade*broken*lfStep(0,70,realm.power[q]);
        heights[k]-=field[p]*(lava?6:17);
      }
    }
    if(whirl)return [];
    const lines=marching(field,size,glacier || frost ? .26 : .46);
    return lines.filter(line=>line.length>=10).map(line=>line.map(v=>v*step-half));
  }
  // Outside the town, join the same regional DEM used to paint the foothills and coast.
  // Quadratic spacing keeps the cells small near the gates without tessellating 52 km at street density.
  // Blend the boundary elevation delta radially while smoothing it laterally with distance so fine
  // edge relief merges smoothly into the regional terrain instead of extruding parallel stripes.
  function cityHinterland(mesh: ReturnType<typeof cityMeshHeights>, terrain: Float32Array, open: Uint8Array, radius: number, areaOnly = false, waterLevel?: Float32Array | null, survey?: {
    fine: {nf:number; wd:Float32Array; kind:Uint8Array}; seed:number; proto:string; heading?:number;
    meshFault?: {mask:Uint8ClampedArray; sample:(x:number,y:number,cell:number)=>{height:number}|null};
  }) {
    const {heights,half,rim,reach}=mesh, n=Math.sqrt(heights.length), side=Math.sqrt(terrain.length);
    const last=n-1-rim, core=last-rim, step=2*half/core;
    const coord=(i:number) => i<rim ? -half-reach*((rim-i)/rim)**2 : i>last ? half+reach*((i-last)/rim)**2 : (i-rim)*step-half;
    // 海拔低于海平面的干谷仍是陆地。只有水域格回到对应的海面或湖面。
    const sample=(k:number) => {
      if(open[k])return waterLevel ? Math.max(0,waterLevel[k]) : 0;
      return survey ? terrain[k] : Math.max(0,terrain[k]);
    };
    const fault=survey?.meshFault;
    // Cubic B-spline filtering keeps metre-scale vertex normals continuous across the 81 m atlas cells.
    // A positive kernel avoids overshooting on ridges. Shorelines use their original datum below.
    const smoothRow=(k:number, t:number)=>{
      const s=1-t;
      return (sample(k-1)*s*s*s+sample(k)*(4-6*t*t+3*t*t*t)+
        sample(k+1)*(4-6*s*s+3*s*s*s)+sample(k+2)*t*t*t)/6;
    };
    const regionZ=(wx:number, wy:number) => {
      const gx=Math.max(0,Math.min(side-1.001,(wx/radius+1)*.5*side-.5));
      const gy=Math.max(0,Math.min(side-1.001,(wy/radius+1)*.5*side-.5));
      const a=gx%1, b=gy%1, k=Math.floor(gy)*side+Math.floor(gx);
      if(survey && gx>=1 && gx<side-2 && gy>=1 && gy<side-2 &&
          !open[k] && !open[k+1] && !open[k+side] && !open[k+side+1]){
        const s=1-b;
        const z=(smoothRow(k-side,a)*s*s*s+smoothRow(k,a)*(4-6*b*b+3*b*b*b)+
          smoothRow(k+side,a)*(4-6*s*s+3*s*s*s)+smoothRow(k+side*2,a)*b*b*b)/6;
        if(!fault)return z;
        const m=fault.mask;
        const strength=((m[k]*(1-a)+m[k+1]*a)*(1-b)+(m[k+side]*(1-a)+m[k+side+1]*a)*b)/255;
        if(!strength)return z;
        // 与近景共用裂谷轴线、支裂与崖壁。网格逐步变疏时只滤掉比网格细的破碎岩层。
        const d=Math.max(0,Math.abs(wx)-half,Math.abs(wy)-half);
        const cell=Math.max(step,2*Math.sqrt(d*reach)/rim);
        return z+strength*(fault.sample(wx,wy,cell)?.height ?? 0);
      }
      return (sample(k)*(1-a)+sample(k+1)*a)*(1-b)+(sample(k+side)*(1-a)+sample(k+side+1)*a)*b;
    };
    const isAllOpen=(wx:number, wy:number) => {
      const gx=Math.max(0,Math.min(side-1.001,(wx/radius+1)*.5*side-.5));
      const gy=Math.max(0,Math.min(side-1.001,(wy/radius+1)*.5*side-.5));
      const k=Math.floor(gy)*side+Math.floor(gx);
      return !!(open[k] && open[k+1] && open[k+side] && open[k+side+1]);
    };
    const xs=new Float64Array(n), ys=new Float64Array(n);
    for(let i=0;i<n;i++) xs[i]=ys[i]=coord(i);
    if(areaOnly) {
      for(let j=0;j<n;j++) for(let i=0;i<n;i++) heights[j*n+i]=regionZ(xs[i],ys[j]);
      return heights;
    }
    // 让实测山体和区域高程在同一片斜坡上相交。河床、湖面和精细岸线保持原来的水准。
    if (survey) {
      const {fine,seed,proto}=survey;
      const noise=noise2(seed);
      const island=proto==='magic-isle'||proto==='magic-worldtree', summit=proto==='nat-summit';
      const ravine=proto==='nat-canyon'||proto==='nat-waterfall'||proto==='magic-fall';
      const wetland=proto==='nat-delta'||proto==='nat-reef'||proto==='nat-oasis';
      for(let j=rim;j<=last;j++) for(let i=rim;i<=last;i++){
        const x=xs[i], y=ys[j], k=j*n+i;
        const r=Math.hypot(x,y)/half;
        if(r < (summit ? .16 : .45)) continue;
        const q=Math.round((j-rim)*(fine.nf-1)/core)*fine.nf+Math.round((i-rim)*(fine.nf-1)/core);
        if(fine.kind[q] || fine.wd[q]<=6)continue;
        const dry=lfStep(8,wetland?165:ravine?105:72,fine.wd[q]);
        const wobble=.085*noise(x/710+11,y/650)+.026*noise(x/288,y/315+15);
        const w=lfStep(island ? .73 : summit ? .34 : .48,1.08,r+wobble)*dry;
        if(w===0)continue;
        const target=regionZ(x,y);
        if(isAllOpen(x,y))continue;
        heights[k]+=(target-heights[k])*w;
      }
    }
    const prefix=(len:number, value:(k:number)=>number) => {
      const out=new Float64Array(len+1);
      for(let k=0;k<len;k++) out[k+1]=out[k]+value(k);
      return out;
    };
    const edgeLen=core+1;
    const pNorth=prefix(edgeLen, u => heights[rim*n+rim+u]-regionZ(xs[rim+u],-half));
    const pSouth=prefix(edgeLen, u => heights[last*n+rim+u]-regionZ(xs[rim+u],half));
    const pWest=prefix(edgeLen, v => heights[(rim+v)*n+rim]-regionZ(-half,ys[rim+v]));
    const pEast=prefix(edgeLen, v => heights[(rim+v)*n+last]-regionZ(half,ys[rim+v]));
    const mean=(pref:Float64Array, idx:number, rad:number) => {
      const lo=Math.max(0,idx-rad), hi=Math.min(core,idx+rad);
      return (pref[hi+1]-pref[lo])/(hi-lo+1);
    };
    // Whole-column jumps in the filter footprint leave parallel steps in the normals.
    const edgeMean=(pref:Float64Array,idx:number,width:number) => {
      if(!survey)return mean(pref,idx,Math.round(width));
      const rad=Math.floor(width), a=mean(pref,idx,rad);
      return a+(mean(pref,idx,rad+1)-a)*(width-rad);
    };
    const blend=survey ? Math.min(2400,Math.max(1100,half*1.25)) : Math.min(900,Math.max(360,half*.45));
    for(let j=0;j<n;j++) {
      const wy=ys[j];
      const ey=j<rim ? -half-wy : j>last ? wy-half : 0;
      for(let i=0;i<n;i++) {
        const wx=xs[i];
        const ex=i<rim ? -half-wx : i>last ? wx-half : 0;
        if(ex===0 && ey===0) continue;
        const z=regionZ(wx,wy);
        const dist=Math.hypot(ex,ey);
        if(dist>=blend) {
          heights[j*n+i]=z;
          continue;
        }
        const allOpen=isAllOpen(wx,wy);
        if(survey&&allOpen){heights[j*n+i]=z;continue;}
        if(allOpen) {
          const ci=Math.max(rim,Math.min(last,i)), cj=Math.max(rim,Math.min(last,j));
          if(Math.abs(heights[cj*n+ci]-z)<0.5) {
            heights[j*n+i]=z;
            continue;
          }
        }
        const u=dist/blend;
        const fade=1-u*u*(3-2*u);
        const rad=Math.min(core,dist/step*(survey ? .32 : .85));
        let delta=0;
        if(ex>0 && ey>0) {
          const dw=edgeMean(i<rim ? pWest : pEast, j<rim ? 0 : core, rad);
          const dh=edgeMean(j<rim ? pNorth : pSouth, i<rim ? 0 : core, rad);
          const wx2=ex*ex, wy2=ey*ey;
          delta=(wx2*dw+wy2*dh)/(wx2+wy2);
        } else if(ex>0) {
          delta=edgeMean(i<rim ? pWest : pEast, j-rim, rad);
        } else {
          delta=edgeMean(j<rim ? pNorth : pSouth, i-rim, rad);
        }
        const blended=z+delta*fade;
        heights[j*n+i]=(allOpen || (!survey && z===0)) && delta<0 ? Math.max(z,blended) : blended;
      }
    }
    // Carry branching spurs across the detailed survey edge. Sample in world space, with
    // short wavelengths fading out before they become smaller than the outer triangles.
    if(survey && ['nat-summit','nat-volcano','nat-mesa','nat-rift','nat-canyon'].includes(survey.proto)){
      const noise=noise2(survey.seed+29), mountain=survey.proto==='nat-summit'||survey.proto==='nat-volcano';
      const ca=Math.cos(survey.heading ?? 0), sa=Math.sin(survey.heading ?? 0);
      const raw=heights.slice();
      for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
        const x=xs[i], y=ys[j], r=Math.hypot(x,y), k=j*n+i;
        if(r<half*.48 || r>half+6200 || raw[k]<12)continue;
        const dx=xs[i+1]-xs[i-1], dy=ys[j+1]-ys[j-1];
        const slope=Math.hypot((raw[k+1]-raw[k-1])/dx,(raw[k+n]-raw[k-n])/dy);
        const strength=lfStep(.03,.29,slope)*lfStep(.48*half,half,r)*(1-lfStep(half+2500,half+6200,r));
        if(!strength)continue;
        if(i>=rim && i<=last && j>=rim && j<=last){
          const q=Math.round((j-rim)*(survey.fine.nf-1)/core)*survey.fine.nf+Math.round((i-rim)*(survey.fine.nf-1)/core);
          if(survey.fine.kind[q] || survey.fine.wd[q]<70)continue;
        }else if(isAllOpen(x,y))continue;
        const warp=noise(x/325+20,y/308)*119;
        const a=ca*x+sa*y+warp, b=ca*y-sa*x+warp*.63;
        const detail=1-lfStep(58,201,Math.max(dx,dy));
        const spur=.32-Math.abs(noise(a/164,b/493));
        const rib=.32-Math.abs(noise((a+b)/84,(b-a)/194));
        heights[k]+=(survey.proto==='nat-summit'?30:mountain?32:18)*strength*(spur+detail*(.57*rib+.19*noise(a/69,b/60)));
      }
    }
    return heights;
  }
  var textureJob: number = -1;
  var queue: number[] = [];
  var timer: number = 0;
  var cache: Map<number, ReturnType<typeof getDetail>> = /* @__PURE__ */ new Map();
  // 城郊交界遇到横穿的水道时，以真实河道分界。沿水道的法向判别城内侧，
  // 径直穿城的河段、街区和贴近图框的区域不参与分割。
  function bankMask(detail: ImageBitmap, site: InstanceType<typeof Site>, sk: {
    half: number; siteGeo?: {dam?: unknown}; creeks: ArrayLike<number>[];
  }): ImageBitmap {
    if (sk.siteGeo?.dam || site.input.city.naturalSite?.proto==='nat-delta') return detail;
    const H=sk.half, size=detail.width, unit=2*H/size, band=H*.32;
    const channels: InstanceType<typeof LfLine>[] = [];
    for(const pts of [...sk.creeks,...site.rivers]) {
      if(pts.length<6)continue;
      const xy: number[] = [];
      for(let i=0;i<pts.length;i+=3)xy.push(pts[i],pts[i+1]);
      const line=new LfLine(xy);
      if(line.length>H*.24)channels.push(line);
    }
    if(!channels.length)return detail;
    const source=new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
    if(!source)return detail;
    source.drawImage(detail,0,0);
    const base=source.getImageData(0,0,size,size).data;
    const gain=new Float32Array(size*size), distance=new Float32Array(size*size);
    let count=0;
    for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
      const a=base[k*4+3]/255;
      if(!a || a===1)continue;
      const x=(i+.5)*unit-H,y=(j+.5)*unit-H;
      let inside=0, outside=0, nearest=band;
      for(const line of channels){
        const p=line.near(x,y,band);
        if(!p)continue;
        // 用稍长的弦定朝向，避免小弯道之间里外岸互换。
        const [ax,ay]=line.at(p.s-H*.15),[bx,by]=line.at(p.s+H*.15);
        const side=(ax*by-ay*bx)/(Math.hypot(bx-ax,by-ay)||1);
        const strength=lfStep(.18,.44,Math.abs(side)/H)*lfStep(band,H*.17,p.d)*
            lfStep(0,H*.14,Math.min(p.s,line.length-p.s));
        if(!strength)continue;
        if(p.side*side>0)inside=Math.max(inside,strength);
        else outside=Math.max(outside,strength);
        nearest=Math.min(nearest,p.d);
      }
      if(!inside&&!outside)continue;
      // 两条溪流夹出的地块归同一侧，不能沿两河等距线再切一刀。
      const change=(a+(1-a)*inside)*(1-outside)-a;
      gain[k]=(change>0 ? change/(1-a) : -change/a)*lfStep(0,.06,a)*lfStep(1,.94,a);
      distance[k]=Math.sign(change)*nearest/unit;
      count++;
    }
    if(!count)return detail;
    // 先内插有符号距离，再按岸别取舍，避免把小溪附近的田块和树林混成透明层；上限 4096 防止移动端低显存 OOM。
    const scale=Math.min(3,Math.max(1,Math.floor(4096/Math.max(1,size))));
    const N=size*scale, canvas=new OffscreenCanvas(N,N), ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return detail;
    ctx.drawImage(detail,0,0,N,N);
    const image=ctx.getImageData(0,0,N,N), data=image.data;
    for(let y=1;y<N-scale;y++)for(let x=1;x<N-scale;x++){
      const u=(x-1)/scale,v=(y-1)/scale,i=u|0,j=v|0,k=i+j*size;
      if(!gain[k]&&!gain[k+1]&&!gain[k+size]&&!gain[k+size+1])continue;
      const f=u-i,g=v-j, a=(1-f)*(1-g),b=f*(1-g),c=(1-f)*g,d=f*g;
      const amount=gain[k]*a+gain[k+1]*b+gain[k+size]*c+gain[k+size+1]*d;
      const inside=distance[k]*a+distance[k+1]*b+distance[k+size]*c+distance[k+size+1]*d;
      const t=4*(x+y*N)+3;
      data[t]+=((inside>0?255:0)-data[t])*amount;
    }
    ctx.putImageData(image,0,0);
    detail.close();
    return canvas.transferToImageBitmap();
  }
  let groundTexture: any;
  var post = (m: unknown, tr: any = []) => self.postMessage(m, tr);
  function rootTransfers(roots: { bark: ArrayBufferView; rib: ArrayBufferView; moss: ArrayBufferView } | null | undefined): Transferable[] {
    return roots ? [roots.bark.buffer,roots.rib.buffer,roots.moss.buffer] : [];
  }
  function detailTransfers(d: any): Transferable[] {
    return [d.lots, d.lotOff, d.lotKind, d.parts, d.partBld, d.partRoof, d.partAxis, d.partTone, d.partH, d.walls, d.doors, d.yards, d.yardKind, d.trees, d.lanes, d.stalls].map((a) => a.buffer);
  }
  function cloneDetail(d: any): any {
    const o = { ...d };
    for (const k in o) if (ArrayBuffer.isView(o[k])) o[k] = (o[k] as any).slice();
    return o;
  }
  function getDetail(id: number): any {
    let d = cache.get(id);
    if (!d) {
      d = blockDetail(state, state.skeleton.blocks[id]);
      cache.set(id, d);
    }
    return d;
  }
  function pump(): void {
    timer = 0;
    if (!state || !queue.length) return;
    const t0 = performance.now(), batch: Record<string, unknown>[] = [], failedIds: number[] = [];
    while (queue.length && performance.now() - t0 < 14) {
      const id = queue.shift();
      if (id === undefined) break;
      if (!state.skeleton.blocks[id]) {
        failedIds.push(id);
        continue;
      }
      try {
        batch.push(cloneDetail(getDetail(id)));
      } catch (err) {
        failedIds.push(id);
        console.warn("城图街区细节生成失败", id, err);
      }
    }
    const tr: Transferable[] = [];
    for (const d of batch) tr.push(...detailTransfers(d));
    if (batch.length || failedIds.length) {
      post({ type: "details", job, details: batch, failedIds, pending: queue.length }, tr);
    }
    if (queue.length) timer = setTimeout(pump, 0);
  }
  let msgChain: Promise<void> = Promise.resolve();
  let cancelSeq = 0;
  self.onmessage = (ev: MessageEvent) => {
    const data = ev.data;
    if (data?.type === "cancel") {
      cancelSeq++;
      queue = [];
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
    }
    const seq = cancelSeq;
    msgChain = msgChain.then(() => handleMessage(data, seq), () => handleMessage(data, seq));
    return msgChain;
  };
  async function handleMessage(m: any, seq: number) {
    try {
      if (m.type !== "cancel" && seq !== cancelSeq) {
        if (m.type === "texture") post({ type: "texture", job: m.job, skipped: true, cam: m.cam });
        return;
      }
      await ensureTownPathKernel();
      if (m.type !== "cancel" && seq !== cancelSeq) {
        if (m.type === "texture") post({ type: "texture", job: m.job, skipped: true, cam: m.cam });
        return;
      }
      if (m.type === "skeleton") {
        job = m.job;
        textureJob = -1;
        groundTexture = null;
        queue = [];
        cache.clear();
        if (timer) {
          clearTimeout(timer);
          timer = 0;
        }
        const t0 = performance.now();
        state = buildSkeleton(m.input, m.axes, m.variant);
        cache = prepareOverview(state);
        if (m.input.city.heritage?.ruined != null) {
          weatherCity(state, m.input.city.heritage);
          cache.clear();
        }
        const sk = state.skeleton;
        if (m.city3d) {
          // The housing lots are already cached by prepareOverview. Share those same buffers with
          // the ground pass and the instanced meshes, including private lanes and courtyard trees.
          sk.cityDetails = [];
          for (const block of sk.blocks) sk.cityDetails.push(getDetail(block.id));
          sk.cityMesh = cityMeshHeights((state.townSurface ?? state.site).fine, sk.half, m.compact, !!m.input.city.naturalSite, !!state.townSurface);
          if (sk.siteGeo && m.input.city.naturalSite) {
            const style=state.site.input._siteStyle;
            sk.siteGeo.current=state.site.fine.realm?.current;
            sk.siteGeo.edges=naturalMesh(sk.cityMesh,state.site.fine,m.input.city.naturalSite.proto,sk.params.seed,
              style?.proto==='nat-glacier' ? style.heading : undefined);
          }
        }
        // Applied once per skeleton, before transferring the detached pixel buffer.
        const tint = m.input.city.townTint;
        if (tint && /^#[0-9a-f]{6}$/i.test(tint)) {
          const rgb = [1,3,5].map(i => parseInt(tint.slice(i,i+2),16));
          const pixels = sk.terrainImage.px;
          for (let i=0;i<pixels.length;i+=4) {
            for(let j=0;j<3;j++) pixels[i+j]=(pixels[i+j]*7+rgb[j])>>3;
          }
        }
        sk.timings.total = +(performance.now() - t0).toFixed(1);
        const out = { ...sk, terrainImage: { ...sk.terrainImage }, fields: { pts: sk.fields.pts.slice(), off: sk.fields.off.slice(), tone: sk.fields.tone.slice() }, furrows: sk.furrows.slice(), trees: sk.trees.slice() };
        const banks = m.city3d && state.townSurface ? townBankTexture(state.townSurface.fine) : undefined;
        if (banks) out.cityMesh = { ...sk.cityMesh, banks };
        // siteGeo shares the DEM and water-distance buffers with the worker's Site. Clone those arrays.
        post({ type: "skeleton", job, skeleton: out }, [...rootTransfers(out.terrainImage.buttress), ...(banks ? [banks.pixels.buffer] : []), out.terrainImage.px.buffer, ...out.terrainImage.shade ? [out.terrainImage.shade.buffer] : [], out.fields.pts.buffer, out.furrows.buffer, out.trees.buffer]);
        sk.terrainImage = { w: 0, h: 0, px: new Uint8ClampedArray(0) };
      } else if (m.type === "region") {
        if (!m.area && (m.job !== job || !state)) return;
        const {climate}=m.input;
        const surface=m.area ? {zone:climateZone(climate),cover:covers[climate.biome],natural:m.natural} : null;
        const {texture,terrain,open,waterLevel,meshFault,...out} = self.RegionLandscape.paint(m.input,state,{rng,noise2,hash32,landscapeArt,lfDist,clipHalf,subdivideFurlong,marching,astar,dijkstra,chaikin,magicRock},surface);
        if (m.area && m.city3d) {
          const rim=m.natural ? (m.compact ? 40 : 76) : 26;
          const core=m.natural && !m.compact ? 288 : 160;
          const mesh = { heights:new Float32Array((core+1+2*rim)**2), rim, half:6400, reach:24000 };
          cityHinterland(mesh,terrain,open,m.input.frame.half,true,waterLevel);
          out.cityMesh=mesh;
        }
        if (!m.area && state.skeleton.cityMesh)
          out.heights = cityHinterland(state.skeleton.cityMesh,terrain,open,m.input.frame.half,false,waterLevel,state.site.input?.city?.naturalSite && {
            meshFault, fine:state.site.fine, seed:state.skeleton.params.seed, proto:state.site.input.city.naturalSite.proto,
            heading:state.site.input._siteStyle?.heading ?? state.site.input.city.naturalSite.geoMeta?.heading
          });
        groundTexture=texture;
        if(!m.area)out.detail = bankMask(out.detail,state.site,state.skeleton);
        const replyJob = m.job !== undefined ? m.job : job;
        textureJob = replyJob;
        post({type:"region",job:replyJob,half:m.input.frame.half,...out},[...rootTransfers(out.buttress),...(out.water?[out.water]:[]),out.detail,out.image,out.density,out.crowns,...out.relief.map((t: {points:Float32Array})=>t.points.buffer),out.fields.pts.buffer,out.fields.off.buffer,out.fields.tone.buffer]);
      } else if (m.type === "texture") {
        if ((m.job !== undefined && m.job !== textureJob) || !groundTexture || !(m.cam?.w > 0 && m.cam?.h > 0 && m.cam?.dpr > 0 && m.cam?.s > 0)) {
          post({ type: "texture", job: m.job, skipped: true, cam: m.cam });
          return;
        }
        const image=self.RegionTexture.draw(groundTexture,m.cam,noise2);
        const replyJob = m.job !== undefined ? m.job : textureJob;
        post({type:"texture",job:replyJob,image,cam:m.cam},[image]);
      } else if (m.type === "detail") {
        if (m.job !== job || !state) return;
        queue = m.ids.slice();
        if (!timer) timer = setTimeout(pump, 0);
      } else if (m.type === "audit") {
        if (m.job !== job || !state) return;
        const t0 = performance.now(), all: ValidateDetail[] = [];
        for (const b of state.skeleton.blocks) all.push(getDetail(b.id));
        const genMs = performance.now() - t0, rep: any = audit(state, all);
        rep.detailAllMs = +genMs.toFixed(1);
        rep.blocks.detailed = all.length;
        post({ type: "audit", job, report: rep });
      } else if (m.type === "classify") {
        const c = m.input.city;
        const special = c.wonderSite || c.workSite || c.naturalSite;
        const inp = m.input.fine ? m.input : special ? shapeSiteLand(m.input, null, special) : shapeLand(m.input, null);
        const an = analyse(inp), a: any = autoAxes(inp, an.stats);
        if (inp.landform) a.axes.terrain = inp.landform.kind;
        post({ type: "classify", job: m.job, result: { axes: a.axes, why: a.why, stats: an.stats, population: m.input.city.population, lib: m.input.city.lib } });
      } else if (m.type === "cancel") {
        job = -1;
        textureJob = -1;
        queue = [];
        state = null;
        groundTexture = null;
        cache.clear();
        if (timer) {
          clearTimeout(timer);
          timer = 0;
        }
      }
    } catch (err: unknown) {
      post({ type: "error", job: m.job, message: String(err instanceof Error ? err.stack || err.message : err) });
    }
  };
