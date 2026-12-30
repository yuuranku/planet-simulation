  // 星球推演 · 城市生成器源码/src/skeleton.js
// 圈内待转片段提供的全局，拼装时清理
// 注入脚本提供的全局
declare const DBGF: any;
  var now = (): number => typeof performance !== "undefined" ? performance.now() : Date.now();
  // 同一套地表作用于城、关塞、奇观、工程和胜景。坡度、等高线和用地都读取修改后的高程。
  const magicGroundNames = ["","大漩涡","永燃火原","霜魂冰原","结晶荒原","古灵森林","虚空裂隙","魔瘴沼泽","禁魔区",
    "雾海山脉","吞雨沙海","长春谷地","雷鸣高原"];
  // 霜魂冰原取本地高程的下坡方向，平坦处由霜风决定冰舌朝向。与自然冰川共用剖面。
  function frostValley(input: TownSiteInput & { fine: TownFineTerrain }, angle: number, seed: number) {
    const { n, half }=input.frame, { dem }=input.fine;
    let east=0, south=0, count=0;
    for (let j=1;j<n-1;j+=3) for (let i=1;i<n-1;i+=3) {
      const k=j*n+i;
      if (input.waterKind[k] || input.waterKind[k+1] || input.waterKind[k+n]) continue;
      east+=input.elevation[k]-input.elevation[k+1];
      south+=input.elevation[k]-input.elevation[k+n];
      count++;
    }
    const bias=.012*input.frame.cell*count;
    const heading=Math.atan2(south+bias*Math.sin(angle),east+bias*Math.cos(angle));
    const basis=siteBasis(heading), random=rng(hash32(seed,"ice-stream"));
    const wide=(.55+.23*random())*(random()<.5?-1:1), along=.76+.15*random();
    const drift=noise2(hash32(seed,"rime")), ice=new Uint8Array(dem.length),
      moraine=new Uint8Array(dem.length), blue=new Uint8Array(dem.length);
    function section(k: any,x: any,y: any,grain: any,fleck: any) : any{
      const a=basis.along(x,y), b=basis.cross(x,y);
      const u=a*along/half+.048*drift(a/450,b/620)+.006*grain;
      const v=b*wide/half+.079*drift(a/650+2,b/580)+.011*grain+.003*fleck;
      const g=glacierSection(u,v,1,true);
      const {margin,head,flowBand,fall,lane}=g;
      const merge=lfStep(.005,.28,Math.abs(g.branch-g.main));
      const firn=clamp(.86*head+.14*fall+.18*grain,0,1);
      const glacier=g.ice;
      // 加速段与两侧剪切带出现张裂，裂面顺冰流弯折，背光面露出蓝冰。
      let crack=0;
      if(glacier>0){
        const rime=drift(2.7*u,lane*7+.34*grain);
        const bend=lane*lane*.57-.14*lane+.15*grain, stress=clamp(fall+.38*lfStep(.47,.83,Math.abs(lane)),0,1);
        const slit=drift(24*u+bend,1.02*lane+.018*fleck)+.16*grain+.045*fleck;
        const rim=lfStep(.08,.34,slit)*(1-lfStep(.34,.51,slit));
        crack=(1-lfStep(.022,.15,Math.abs(slit)))*stress*glacier*merge*lfStep(-.33,.47,drift(5*u,4*lane)+.32*grain+.35*fall);
        const trace=drift(7*u+2,23*lane+.68*grain);
        blue[k]=255*clamp((.55+merge*(.12*flowBand+.31*rime+.135*trace-.15*rim*stress)-.13*fleck)*(1-firn),0,1);
      }
      ice[k]=255*glacier;
      moraine[k]=255*clamp(g.moraine*(.72+.47*grain+.42*fleck),0,1);
      const escarpment=lfStep(.90,2.25,margin);
      const ridge=1-Math.abs(drift(a/414+grain*.1,b/276)+.22*grain+.07*fleck);
      const peak=bell((margin-1.93)/1.61);
      const rim=escarpment*(11+9*peak+(13+17*peak)*ridge*ridge+10*grain+4*fleck);
      const layers=glacier*(8-5*margin+4*fall+3*g.moraine-4*crack);
      return {relief:Math.max(0,17-16*u+12*head+layers+rim),cut:crack};
    }
    return {section,ice,moraine,blue,heading};
  }
  function siteRift(input: any) : any{
    const site=input.city.naturalSite;
    return site?.proto==="magic-rift" && (self as any).RegionNaturals.riftField(
      noise2(hash32(site.id,"landform")),input.magicSurface.phase ?? 0);
  }
  function sculptMagicGround(input: any) : any{
    const src = input.magicSurface, f = input.fine;
    if (!src || f.realm) return;
    const { n, cell, half } = input.frame, { nf, cf, dem, kind, depth, wd, cd } = f;
    const seed = hash32(input.key.worldSeed, src.seed, "realm", input.frame.gx, input.frame.gy);
    const noise = noise2(seed), angle = src.phase ?? (seed % 6283) * .001;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const landmark = input.city.naturalSite?.proto, atSite = landmark?.startsWith("magic-");
    const [eyeX,eyeY] = src.eye || [0,0];
    const twist=(src.spin || 1)*(17+2.75*ca);
    const zone = new Uint8Array(dem.length), power = new Uint8Array(dem.length), seam = new Uint8Array(dem.length);
    const counts = new Float64Array(magicGroundNames.length);
    const rift=siteRift(input);
    const frost = landmark==="magic-frost" && src.zone.includes(3) ? frostValley(input,angle,seed) : null;
    const fault: any = src.zone.includes(2) ? new Float32Array(dem.length) : null;
    const town = input.city.population > 0;
    let dominant = 0;
    for (let j = 0; j < nf; ++j) for (let i = 0; i < nf; ++i) {
      const k = j*nf+i, x = i*cf-half, y = j*cf-half;
      const a = ca*x+sa*y, b = ca*y-sa*x;
      // 世界格间的边缘受山脊侵蚀，按同类格的权重收窄，避免在混合边界跳变高程。
      const bend = noise(a/275+1.3,b/239+4.2), fold = noise(a/540+12,b/404-7);
      const u = clamp((x+half+42*bend)/cell,0,n-1.001), v = clamp((y+half+39*fold)/cell,0,n-1.001);
      const q = (v|0)*n+(u|0), tu = u%1, tv = v%1;
      const z = src.zone[q+(tu>=.5?1:0)+(tv>=.5?n:0)];
      if (!z || (z === 1 ? kind[k] !== 1 : kind[k] || depth[k] > 0)) continue;
      const Z=src.zone, S=src.strength;
      const top=(Z[q]===z ? S[q]*(1-tu) : 0)+(Z[q+1]===z ? S[q+1]*tu : 0);
      const bottom=(Z[q+n]===z ? S[q+n]*(1-tu) : 0)+(Z[q+n+1]===z ? S[q+n+1]*tu : 0);
      const strength = ((1-tv)*top+tv*bottom)/255;
      const grain = noise(a/91+19,b/79-9), fleck = noise(a/31-3,b/34+11);
      const exposure = clamp(.84+.37*bend+.26*fold+.18*grain+.07*fleck,.12,1.12);
      let intensity = Math.min(1, Math.sqrt(strength)*exposure);
      if (z === 1) {
        // 只向下刻蚀海床，保持自由水面和海岸。远离真正涡眼的窗口只出现外围浪带。
        const dx = x-eyeX, dy = y-eyeY, r = Math.hypot(dx,dy)/half;
        const theta=Math.atan2(dy,dx)+angle;
        const phase=theta*5+twist*Math.log1p(7*r)+1.37*bend+.47*grain+.11*fleck;
        const strand=.5+.5*Math.cos(phase*2+theta+fold*3);
        const spiral = Math.pow(.5+.5*Math.sin(phase),4)*(.61+.39*strand);
        const drop = intensity*(180*bell(r/.24)+34*spiral)*lfStep(5,115,-wd[k]);
        dem[k] -= drop;
        depth[k] += drop;
        seam[k] = 255*spiral;
      } else {
        const U = a+82*fold+31*bend+9*grain, V = b+62*bend-42*fold+11*grain+3*fleck;
        const ridge = .5+.5*Math.cos(V/49+U/204+1.7*grain);
        const fracture = noise(U/246,V/207)+.19*grain+.06*fleck;
        const broken = Math.abs(fracture);
        let cut = 0, relief = 0;
        switch (z) {
          case 2: // 玄武岩台地与分叉的热裂缝
            fault[k] = fracture;
            cut = 1-lfStep(.008,.105,broken);
            relief = 17*lfStep(.1,.58,broken)+5*grain+2*fleck-5*cut;
            break;
          case 3: { // 冰流槽、冰碛脊和横向冰隙
            if (frost) {
              const g=frost.section(k,x,y,grain,fleck);
              intensity=Math.sqrt(strength);
              relief=g.relief;
              cut=g.cut;
              break;
            }
            const band = Math.sin(V/52+.65*grain+U/690);
            cut = (1-lfStep(.035,.28,Math.abs(Math.sin(U/38+V/185+1.9*grain))))*lfStep(-.6,.5,band);
            relief = 12+8*band+4*ridge+4*fold-5*cut;
            break;
          }
          case 4:
            cut = Math.pow(Math.max(0,1-1.1*broken),3)*lfStep(-.45,.35,grain);
            relief = 7*ridge+21*cut+4*fleck;
            break;
          case 5:
            cut = lfStep(-.42,.48,bend+.52*grain);
            relief = 7*fold+4*cut+2*grain;
            break;
          case 6: {
            const wall=rift && rift(x,y,cf);
            cut=wall ? wall.cut : 0;
            relief=(wall ? wall.height*.76 : 0)+6*grain+4*fold;
            break;
          }
          case 7:
            cut = 1-lfStep(-.46,.23,grain+.52*bend+.33*fleck);
            relief = 1.9*grain+1.2*fleck-2.6*cut;
            break;
          case 8: // 失去灌溉的灰砾坡与风蚀浅沟
            cut = 1-lfStep(.04,.24,broken);
            relief = 8*fold+3*grain+2*ridge-3.8*cut;
            break;
          // 世界高程已含山脉、沙海、谷地和高原。城图只刻画百米尺度的脊沟与坡脚。
          case 9:
            cut = lfStep(.04,.54,broken);
            relief = 16*(1-cut)+4*grain+2*fleck;
            break;
          case 10:
            cut = 1-lfStep(.025,.27,broken);
            relief = (14*ridge*ridge-4)*(.63+.33*fold)+1.6*grain-4*cut;
            break;
          case 11:
            cut = 1-lfStep(.06,.56,broken);
            relief = 2*grain+1.4*fold-7*cut;
            break;
          case 12:
            cut = 1-lfStep(.025,.24,broken);
            relief = 10-14*cut+2*grain+fleck;
            break;
        }
        // 避让世界河床、溪线、岸滩与城心。仅在未被占用的坡面上发生显著起伏。
        const bank = Math.min(wd[k], cd[k]);
        const clear = lfStep(6,z===3 && frost ? 180 : 94,bank);
        const core = town ? .065+.38*lfStep(.15,.76,Math.hypot(x,y)/half) : atSite ? 1.3 : .56;
        const dz = relief*intensity*clear*core;
        dem[k] += dz;
        if (depth[k] > -900) depth[k] = Math.min(-.001,depth[k]-dz);
        intensity *= z===2 ? .22+.78*lfStep(2,34+12*grain,bank) : .61+.39*lfStep(1,32,bank);
        seam[k] = 255*cut*clear;
      }
      zone[k]=z;
      power[k]=255*intensity;
      counts[z] += power[k];
      if (counts[z] > counts[dominant]) dominant=z;
    }
    if (!dominant) return;
    f.realm = {zone,power,seam,dominant,eyeX,eyeY,share:counts[dominant]/(255*dem.length)};
    if (counts[2]) f.realm.fault=fault;
    if (landmark==="magic-maelstrom") f.realm.current={eyeX,eyeY,angle,twist};
    if (frost) {
      f.realm.frost=frost;
      input._siteStyle={proto:landmark,heading:frost.heading};
    }
    const read = fineSampler(input);
    input.wetland = input.wetland.slice();
    for (let j=0; j<n; ++j) for (let i=0; i<n; ++i) {
      const x=i*cell-half,y=j*cell-half,q=j*n+i;
      const k=Math.round(j*cell/cf)*nf+Math.round(i*cell/cf);
      if (!zone[k]) continue;
      input.elevation[q]=read(dem,x,y);
      const h=power[k]/255;
      if (zone[k]===7) input.wetland[q]=Math.max(input.wetland[q],h*(.5+.5*seam[k]/255));
      else if (zone[k]===2 || zone[k]===3 || zone[k]===8 || zone[k]===10) input.wetland[q]*=1-h;
    }
  }
  function magicCover(site: MagicTownSite,x: number,y: number): number {
    const { nf, cf, realm } = site.fine;
    const k = clamp(Math.round((y+site.half)/cf),0,nf-1)*nf+clamp(Math.round((x+site.half)/cf),0,nf-1);
    const h=realm.power[k]/255, seam=realm.seam[k]/255;
    switch (realm.zone[k]) {
      case 2: return h>.66 || h*seam>.25 ? COVER['rock'] : h>.44 ? COVER['barren'] : 0;
      case 3: return h>.68 || h*seam>.31 ? COVER['rock'] : h>.46 ? COVER['barren'] : 0;
      case 4: return h*(.65+.75*seam)>.47 ? COVER['rock'] : 0;
      case 5: return h*(.84+.6*seam)>.54 ? COVER['forest'] : 0;
      case 6: return h*seam>.09 || h>.84 ? COVER['rock'] : 0;
      case 7: return h*(.48+.73*seam)>.46 ? COVER['marsh'] : 0;
      case 8: return h*(.83+.45*seam)>.65 ? COVER['barren'] : 0;
      case 10: // 河岸和泉眼保留本地的绿洲植被。
        return h*(.9+.34*seam)>.39 && site.freshWaterDistance(x,y)>115 ? COVER['barren'] : 0;
      case 9:
      case 11:
      case 12: {
        const z=realm.zone[k], {veg,snowLineM}=site.input.climate;
        if (z===12 && h*seam>.54) return COVER['rock'];
        if (site.fine.dem[k]>snowLineM-500) return 0;
        // 云林在背风坡连片，春谷保留谷底农地，雷原仅在沟缘形成疏林。
        const shelter=z===9 ? .65+.54*seam : z===11 ? .69*(1-seam) : 1-Math.abs(2*seam-1);
        return h*veg*shelter>.37 ? COVER['forest'] : 0;
      }
      default: return 0;
    }
  }
  // 深层使用本层的岩台、矿脊、流速和对外交通方向，不读取地表陆海掩膜。
  function deepDensity(city: {population: number}): number {
    // Cliff cores, scree and access lanes leave about two thirds of the
    // catchment for dwellings. Use the same catchment for relief and streets.
    const usable=city.population<500 ? 1 : .69;
    return usable*(12000 + 27000*lfStep(1000,16500,city.population));
  }
  type DeepFooting = {x:number; y:number; r:number};

  // 从主舱向相邻缓坡逐舱延伸。先确定能连通的基址，分地后再按真实街坊外缘封顶。
  function domeFootings(count:number, radius:number, phase:number, seed:number,
                        bed:(x:number,y:number)=>number): DeepFooting[] {
    if(!count)return [];
    const roll=rng(hash32(seed,"chambers")), unit=radius/Math.sqrt(count);
    const rooms=[{x:0,y:0,r:unit*1.32}];
    const cs=Math.cos(phase), sn=Math.sin(phase), width=roll.range(.5,1);
    while(rooms.length<count) {
      const r=unit*roll.range(1.03,1.39);
      let best=Infinity, next=rooms[0];
      for(const prev of rooms)for(let j=0;j<12;j++) {
        const a=phase+(j+roll())*Math.PI/6, step=(prev.r+r)*roll.range(.72,.88);
        const x=prev.x+step*Math.cos(a), y=prev.y+step*Math.sin(a);
        const overlap=Math.max(...rooms.map(q=>1-Math.hypot(x-q.x,y-q.y)/(q.r+r)));
        const across=(cs*y-sn*x)/width;
        const score=Math.hypot(cs*x+sn*y,across)/radius+7*overlap**2+
          Math.abs(bed(x,y)-bed(prev.x,prev.y))*.085+roll()*.45;
        if(score<best){best=score;next={x,y,r};}
      }
      rooms.push(next);
    }
    return rooms;
  }
  function sculptDeepCity(input: any): void {
    const d=input.city.deep, f=input.fine;
    if(!d || f.deep) return;
    const {half,n,cell}=input.frame, {nf,cf,dem,kind,depth,wd}=f, read=fineSampler(input);
    const cave=d.kind==="cave", sealed=!cave&&!d.aquatic;
    const seed=hash32(d.seed,d.kind,"bed"), noise=noise2(seed), R=rng(seed);
    const phase=d.directions[0]??R()*Math.PI*2, cs=Math.cos(phase),sn=Math.sin(phase);
    const radius=clamp(Math.sqrt(input.city.population/deepDensity(input.city)/Math.PI)*1000,96,half*.48);
    const town=!input.city.wonderSite;
    const shells=domeFootings(sealed ? d.domes : 0,radius,phase,seed,(x,y)=>read(dem,x,y));
    const ridge=new Uint8Array(dem.length), food=new Uint8Array(dem.length), glow=new Uint8Array(dem.length);
    const reserve=new Uint8Array(dem.length), pillars: DeepFooting[]=[];
    if(cave) {
      const number=d.geology===3 ? 28 : d.geology===2 ? 21 : 15;
      for(let i=0;i<number;i++) {
        const angle=phase+Math.PI*2*(i+R()*.62)/number, dist=radius*(.68+R()*.86);
        if(d.directions.some((a: number)=>Math.cos(angle-a)>.984)) continue;
        pillars.push({x:Math.cos(angle)*dist,y:Math.sin(angle)*dist,r:clamp(radius*(.04+.095*R()),28,132)});
      }
    }
    const columns=new Float32Array(dem.length);
    for(const p of pillars){
      const scale=p.r/cf, dist=1.35*scale, x=(p.x+half)/cf,y=(p.y+half)/cf;
      // 岩柱沿层理被水蚀开，柱顶留台面，柱脚融入附近岩坡。
      const axis=phase+1.2*noise(p.x/227,p.y/227), dx=Math.cos(axis)/scale, dy=Math.sin(axis)/scale;
      for(let i=Math.max(0,Math.floor(y-dist));i<=Math.min(nf-1,y+dist);i++)for(let j=Math.max(0,Math.floor(x-dist));j<=Math.min(nf-1,x+dist);j++){
        const k=i*nf+j;
        const u=(j-x)*dx+(i-y)*dy, v=(i-y)*dx-(j-x)*dy;
        const edge=Math.max(Math.abs(u),1.33*Math.abs(v),.79*Math.abs(u+v),.71*Math.abs(u-1.37*v));
        const cut=edge+.17*noise(j/scale*1.6,i/scale*1.6)+.055*noise(j*.14,i*.14);
        const column=.24*(1-lfStep(.76,1.21,cut))+.76*(1-lfStep(.41,.85,cut));
        columns[k]=Math.max(columns[k],column);
      }
    }
    for(let j=0;j<nf;j++)for(let i=0;i<nf;i++) {
      const k=j*nf+i;
      if(kind[k] || depth[k]>0) continue;
      const x=i*cf-half,y=j*cf-half,r=Math.hypot(x,y);
      const a=x*cs+y*sn,b=y*cs-x*sn;
      const cloud=noise(a/320,b/287), band=noise(a/153+11,b/81),grain=noise(x/31,y/36+8);
      // 顺层理留出弯曲的缓坡，侧缘的岩舌和礁湾可以深入街区。坡度和寻路共用这片地形。
      const across=b+radius*(.29*cloud+.14*band);
      const reach=town ? Math.hypot(.75*a,across*(1.18+d.flow*.005)) : r;
      const outside=town ? lfStep(.31*radius,1.42*radius+76,reach) : lfStep(radius*.7,radius*1.73+135,r);
      const clear=lfStep(4,48,wd[k]);
      let stone:number, bloom:number, height:number;
      // 宽阔台地与低槽由同一组倾斜岩层分出。大尺度褶皱限定轮廓，局部风化只切削崖缘。
      const bedding=noise((a+51*cloud+9*band)/576+3.4,(b+48*cloud)/344-6.2)+.24*cloud+.12*band+.027*grain;
      if(cave) {
        const lip=.60*lfStep(.08,.24,bedding)+.28*lfStep(.27,.45,bedding)+.12*lfStep(.52,.69,bedding);
        stone=Math.max(lip*outside,columns[k]*(.92+.23*grain));
        bloom=lfStep(.15,.7,cloud+.56*band+.22*grain+d.ore*.003);
        height=(23+39*outside)*stone+(.24+outside)*(cloud*6+band*1.4+grain*.31);
      } else {
        const tide=d.flow/100, abyss=clamp(-d.level/5600,0,1);
        const shelf=bedding+(d.geology===3 ? .19:0);
        const coral=.47*lfStep(-.09,.18,shelf)+.39*lfStep(.24,.39,shelf)+.14*lfStep(.49,.73,shelf);
        const channel=lfStep(.12,.67,-shelf);
        stone=coral*(.26+.72*outside);
        bloom=lfStep(.1,.75,cloud-.44*band+.68*grain+.4*coral);
        height=(.12+outside)*(24*stone+3*cloud+band*(.9+tide)-channel*(9+8*abyss));
        if(sealed) {
          // 仅削平相接舱室的基础，舱外仍保留礁脊和水道。
          let min=Infinity;
          for(const q of shells)min=Math.min(min,Math.hypot(x-q.x,y-q.y)-q.r);
          const away=lfStep(-15,46,min);
          reserve[k]=255*away;
          stone*=away;
          height=height*away+(.9+.24*band)*(1-away);
        }
      }
      const dz=height*clear;
      dem[k]+=dz;
      if(depth[k]>-900)depth[k]=Math.min(-.001,depth[k]-dz);
      ridge[k]=clamp(255*stone*clear,0,255);
      glow[k]=255*bloom*clear;
      food[k]=255*clamp(.23+d.food*.006+cloud*.43-band*.28+grain*.1-stone*.54,0,1)*clear;
    }
    f.deep={ridge,glow,food,reserve,shells,cave,sealed,cs,sn};
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i;
      if(input.land[k]>0) input.elevation[k]=read(dem,i*cell-half,j*cell-half);
    }
    input.landform.notes=[cave?"承顶岩柱之间挖出街巷，地热与渗水滋养菌田。":sealed?"海床上的穹室共用密封进出口，通廊沿本层航路展开。":"潮流在海床刻出波纹，居民依礁台营建。"];
    if(cave) input.landform.kind=input.rivers.length?"river":input.waterKind.includes(2)?"estuary":"valley";
  }
  // 密闭城市按穹基分配整块用地，封顶时对所有顶点留出净空。
  function cityBubbles(
    deep: { cave: boolean; sealed: boolean; shells: readonly { x: number; y: number }[] },
    blocks: readonly { poly: ArrayLike<number>; terrace?: TerraceWard }[],
    roads: readonly { pts: Float32Array; w: number }[],
    precincts: readonly { ring: ArrayLike<number> }[]
  ) {
    type Lot = { x: number; y: number; poly: ArrayLike<number>; terrace?: TerraceWard };
    type Room = { x: number; y: number; lots: Lot[] };
    type Bubble = { x: number; y: number; r: number; gates: number[] };
    const bubbles: Bubble[]=[];
    if(deep.cave || !deep.sealed || !deep.shells.length)return bubbles;
    const groups: Room[]=deep.shells.map(({x,y})=>({x,y,lots:[]}));
    function assignLot(poly: ArrayLike<number>, terrace?: TerraceWard) {
      const [x,y]=centroidOf(poly);
      let best=groups[0],dist=Infinity;
      for(const g of groups){
        const l=(g.x-x)**2+(g.y-y)**2;
        if(l<dist){best=g;dist=l;}
      }
      best.lots.push({x,y,poly,...(terrace && {terrace})});
    }
    for(const b of blocks)assignLot(b.poly,b.terrace);
    // 院内的街坊已在分地时移除。整座庭院归入一室，邻舱的弧线不能穿过它。
    for(const p of precincts)assignLot(p.ring);
    // 没有街坊的预留舱改由最靠近它的已建街区分担。
    for(const g of groups)if(!g.lots.length){
      let src: Room|undefined,index=0,d=Infinity;
      for(const p of groups)if(p.lots.length>1)for(const [i,{x,y}] of p.lots.entries()){
        const l=(g.x-x)**2+(g.y-y)**2;
        if(l<d){d=l;src=p;index=i;}
      }
      if(src)g.lots.push(src.lots.splice(index,1)[0]);
    }
    for(const {lots} of groups){
      if(!lots.length)continue;
      let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
      for(const {poly} of lots)for(let i=0;i<poly.length;i+=2){
        l=Math.min(l,poly[i]);r=Math.max(r,poly[i]);t=Math.min(t,poly[i+1]);b=Math.max(b,poly[i+1]);
      }
      const q: Bubble={x:(l+r)/2,y:(t+b)/2,r:0,gates:[]};
      for(const {poly} of lots)for(let i=0;i<poly.length;i+=2)
        q.r=Math.max(q.r,Math.hypot(q.x-poly[i],q.y-poly[i+1]));
      q.r+=16;
      // The rim has to clear the uppermost occupied spur at maximum relief.
      for(const {terrace} of lots) if(terrace) {
        const floor=Math.min(...terrace.rocks.map(rock=>rock.rings[0][0].z));
        const cover=(p:TerracePoint,span:number,h:number)=>{
          q.r=Math.max(q.r,Math.hypot(Math.hypot(p.x-q.x,p.y-q.y)+span,(2*(p.z-floor)+h)/.56));
        };
        for(const h of terrace.homes) cover(h,Math.hypot(h.width,h.depth)/2,19);
        for(const rock of terrace.rocks) for(const p of rock.rings[rock.rings.length-1]) cover(p,1,1);
        for(const link of terrace.links) {cover(link.a,2,5);cover(link.b,2,5);}
      }
      bubbles.push(q);
    }
    // 外层通道只在道路真正穿过泡壁处开口。相邻舱室共用的内墙不设外闸。
    const gates: [number,number][]=[];
    for(const q of bubbles)for(const {pts:[x,y,u,v]} of roads){
      const dx=u-x,dy=v-y,ax=x-q.x,ay=y-q.y,a=dx*dx+dy*dy;
      const b=dx*ax+dy*ay,k=b*b-a*(ax*ax+ay*ay-q.r*q.r);
      if(k<=0)continue;
      for(const s of [(-b-Math.sqrt(k))/a,(-b+Math.sqrt(k))/a]){
        if(s<0||s>1)continue;
        const gx=x+s*dx,gy=y+s*dy;
        // 沿道路向舱外跨过交点一毫米，分清共弦端点的真实外出口和舱间通道。
        const step=Math.sign((gx-q.x)*dx+(gy-q.y)*dy)*.001/Math.sqrt(a);
        const ox=gx+step*dx,oy=gy+step*dy;
        if(bubbles.some(o=>o!==q && (ox-o.x)**2+(oy-o.y)**2<o.r**2))continue;
        if(gates.some(([px,py])=>(gx-px)**2+(gy-py)**2<16**2))continue;
        gates.push([gx,gy]);
        q.gates.push(Math.atan2(gy-q.y,gx-q.x));
      }
    }
    return bubbles;
  }
  // 与地表林木一样，按高程材质和水分播种。留出街坊、道路、菌床与防护泡的净空。
  function deepLandscape(
    site: DeepTownSite, blocks: Parameters<typeof cityBubbles>[1], roads: Parameters<typeof cityBubbles>[2],
    fields: { pts: Float32Array; off: Uint32Array; tone: Uint8Array }, seed: number,
    precincts: { ring: ArrayLike<number>; bounds: ArrayLike<number>; mode: string }[],
    defenses: readonly ArrayLike<number>[] = []
  ) {
    const deep=site.fine.deep;
    const half=site.half,bubbles=cityBubbles(deep,blocks,roads,precincts);
    const spacing=Math.max(14,half/140),colonies: number[]=[];
    // 用实际地界量净空。窄巷与地块尖角不再被固定宽度的整片留白吞掉。
    type Boundary = { poly: number[]; street: boolean; bounds: ReturnType<typeof bbox> } |
      { ax: number; ay: number; bx: number; by: number; r: number };
    const limits=new Grid<Boundary>(48);
    const margin=24, verge=160;
    function reserve(path: ArrayLike<number>,street: boolean) {
      const poly=Array.from(path),bounds=bbox(poly),[l,t,r,b]=bounds;
      const pad=street ? verge+Math.SQRT2*spacing : margin;
      limits.insertBox({poly,street,bounds},l-pad,t-pad,r+pad,b+pad);
    }
    function line(ax: number,ay: number,bx: number,by: number,r: number) {
      const pad=margin+r;
      limits.insertBox({ax,ay,bx,by,r},Math.min(ax,bx)-pad,Math.min(ay,by)-pad,Math.max(ax,bx)+pad,Math.max(ay,by)+pad);
    }
    for(const b of blocks)reserve(b.poly,true);
    for(const {pts,w} of roads)for(let i=2;i<pts.length;i+=2)line(pts[i-2],pts[i-1],pts[i],pts[i+1],w/2+2);
    for(const s of defenses)line(s[0],s[1],s[2],s[3],s[4]+3);
    const {pts,off,tone}=fields;
    for(let i=0;i<tone.length;i++)reserve(pts.subarray(2*off[i],i+1<off.length?2*off[i+1]:pts.length),false);
    const rnd=rng(hash32(seed,"colonies")),noise=noise2(hash32(seed,"patches"));
    const rock=(x: number,y: number)=>site.fbil(deep.ridge,x,y)/255;
    function grow(x: number,y: number,take: number,size: number,shade: number,near: Boundary[],small: boolean) {
      const border=Math.max(Math.abs(x),Math.abs(y));
      const edge=Math.max(border,.86*Math.hypot(.94*x,y))/half;
      const reach=1-lfStep(.61+.085*noise(x/296+1,y/249),.978,edge);
      if(take>=.90*reach||bubbles.some(q=>(q.x-x)**2+(q.y-y)**2<q.r**2))return;
      let room=Infinity,street=Infinity;
      for(const q of near){
        if("poly" in q){
          const p=q.poly,[l,t,r,b]=q.bounds;
          const pad=q.street ? Math.max(margin,Math.min(street,small ? verge:58)) : margin;
          if(x<l-pad||x>r+pad||y<t-pad||y>b+pad)continue;
          if(x>=l&&x<=r&&y>=t&&y<=b&&pointInPoly(x,y,p))return;
          let d=Infinity;
          for(let j=0,k=p.length-2;j<p.length;k=j,j+=2)
            d=Math.min(d,distPtSeg(x,y,p[k],p[k+1],p[j],p[j+1]));
          if(q.street)street=Math.min(street,d);
          room=Math.min(room,d-2);
        }else room=Math.min(room,distPtSeg(x,y,q.ax,q.ay,q.bx,q.by)-q.r);
        if(room<1.5)return;
      }
      const ridge=rock(x,y),food=site.fbil(deep.food,x,y)/255,bloom=site.fbil(deep.glow,x,y)/255;
      const lip=lfStep(.04,.46,Math.hypot(rock(x+14,y)-rock(x-14,y),rock(x,y+14)-rock(x,y-14)));
      const patch=noise(x/134,y/137)+.47*noise(x/47,y/53),local=noise(x/81+7,y/94-5);
      const bed=clamp(ridge+.54*lip,0,1);
      let kind: number,r: number;
      if(small){
        // 街坊近旁用碎礁、海扇和水草缝合小块空地。群落沿基岩分段生长，保留开口。
        const shelf=noise(x/65+3,y/43)+.56*noise(x/19,y/27+1);
        const cover=1-lfStep(28,verge-35+35*clamp(patch,-1,1),street);
        if(take>=reach*cover*clamp(.28+.18*food+.1*bed+.59*shelf,0,.86))return;
        r=(2.6+6.4*size)*(.52+.48*lfStep(2,24,room))*reach;
        const seam=noise(x/44-4,y/58)+.22*local;
        if(deep.cave)kind=bloom+.4*bed>.84&&seam>.03 ? 5 : seam<-.24 ? 0 : food>.5&&seam>.41 ? 4:2;
        else kind=seam<-.45 ? 0 : seam>.42 ? 5 : seam+.28*bed>.16 ? 4:2;
      }else{
        // 洞穴晶脉随矿化岩层出露，蕨与菌伞偏向潮湿谷底。礁台外缘长枝珊瑚，
        // 台顶铺展桌珊瑚，营养丰富的凹地由海草与海绵占据。
        const growth=deep.cave ? .46*bloom*(.34+.66*bed)+.42*food*(1-.7*bed)+.12*bed
          : .47*bed*(.6+.4*bloom)+.42*food*(1-.6*bed);
        const fringe=lfStep(3,58,street);
        const opening=.45+.55*lfStep(2,margin-2,room);
        if(take>=reach*(.45+.55*fringe)*opening*clamp(.065+growth+.37*patch,0,.90))return;
        r=(7+11*size)*(.76+.54*growth)*(.36+.64*reach)*(.36+.64*fringe);
        if(deep.cave){
          const vein=bloom+.26*bed+.17*local;
          if(vein>.74 && (bed>.22||food<.55)){
            kind=bed>.55&&vein+.23*noise(x/72,y/42-6)>1.10 ? 1:5;
            r*=kind===1 ? .91:.84;
          }
          else if(bed>.47+.17*local||food+.18*local<.32)kind=0;
          else if(local<.15||food<.43)kind=2;
          else kind=bloom>.36 ? 3:4;
        }else if(lip+.32*ridge+.15*local>.48)kind=5;
        else if(bed+.16*local>.29)kind=bloom+.25*food<.22 ? 0:ridge>.6 ? 1:3;
        else if(food+.15*local<.29)kind=0;
        else kind=local>.25+.22*food ? 4:2;
      }
      r=Math.min(room,half-border,r);
      if(r<1.5||site.wet(x,y,r+2))return;
      if(bubbles.some(q=>(q.x-x)**2+(q.y-y)**2<(q.r+r+5)**2))return;
      // 色带沿同一片岩脉或海床延伸，仅在邻色间轻微变化。平面和三维共用四元组。
      const hue=.5+.46*noise(x/222+3,y/197)+.14*local+.12*(shade-.5);
      const variant=kind*6+clamp(Math.floor(hue*6),0,5);
      if(wonderClear(precincts,x,y,x,y,r))colonies.push(x,y,r,variant);
    }
    // 大群落与路旁小丛分别抽样，局部添建街坊不重排远处的珊瑚和晶簇。
    const rows=Math.round(spacing/8),cell=spacing/rows;
    for(let j=-half;j<half;j+=spacing)for(let i=-half;i<half;i+=spacing){
      const x=i+spacing*rnd(),y=j+spacing*rnd(),near=limits.query(x,y,x,y,[]);
      grow(x,y,rnd(),rnd(),rnd(),near,false);
      if(!near.some(q=>"poly" in q && q.street))continue;
      const scatter=rng(hash32(seed,"verge",i,j));
      for(let v=0;v<rows;v++)for(let u=0;u<rows;u++){
        const a=i+cell*(u+scatter()),b=j+cell*(v+scatter());
        grow(a,b,scatter(),scatter(),scatter(),limits.query(a,b,a,b,[]),true);
      }
    }
    return {cave:deep.cave,sealed:deep.sealed,shells:bubbles,colonies:Float32Array.from(colonies)};
  }
  // 将同一组根脊交给高程、街路代价、地表材质与木纹线。岩台沿环海内壁的切线展开。
  function sculptAncientGround(input: any) : any{
    const src=input.ancientGround, f=input.fine;
    if (!src || f.ancient) return;
    const {n,cell,half}=input.frame, {nf,cf,kind,dem,depth,wd,cd}=f;
    const root=src.kind==="root",read=fineSampler(input);
    const noise=noise2(hash32(input.key.worldSeed,"ancient",input.frame.gx,input.frame.gy));
    const theta=Math.atan2(-src.center[1],-src.center[0]), ca=Math.cos(theta), sa=Math.sin(theta);
    const bankAt=(x: any,y: any): any =>lfStep(1,18,read(wd,x,y));
    const data=root ? (self as any).TreeGround.build(src,half,nf,cf,false,bankAt,{rng,hash32,noise2})
      : {ridge:new Uint8Array(dem.length)};
    const {ridge}=data;
    for(let j=0;j<nf;j++)for(let i=0;i<nf;i++){
      const k=j*nf+i, x=i*cf-half,y=j*cf-half;
      const bank=lfStep(7,58,Math.min(wd[k],cd[k]));
      if ((!root && !bank) || kind[k] || depth[k]>0) {ridge[k]=0;continue;}
      const grain=noise(x/73,y/66), fold=noise(x/241-10,y/232+4);
      let dz: any;
      if(root) {
        const h=ridge[k]/255;
        dz=h*(14+6*fold+2*grain)+bank*(1.8*fold+grain)*data.forest[k]/255;
      } else {
        const a=x*ca+y*sa, b=y*ca-x*sa;
        const layer=a+78*fold+22*grain+4*noise(b/30,a/27);
        const terrace=Math.pow(.5+.5*Math.sin(layer/29),3);
        const rock=bank*terrace*clamp(.62+.43*fold+.28*grain,.12,1);
        ridge[k]=255*rock;
        dz=rock*10+bank*(4*fold+1.8*grain);
      }
      dz*=input.city.population>0 ? .34+.66*lfStep(.12,.65,Math.hypot(x,y)/half) : 1;
      dem[k]+=dz;
      if(depth[k]>-900) depth[k]=Math.min(-.001,depth[k]-dz);
    }
    f.ancient=data;
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
      const k=j*n+i;
      if(input.land[k]>0) input.elevation[k]=read(dem,i*cell-half,j*cell-half);
    }
  }
  function analyse(input: any, site?: any) : any{
    if (input.magicSurface) sculptMagicGround(input);
    if (input.ancientGround) sculptAncientGround(input);
    if(input.city.deep) sculptDeepCity(input);
    site = site || new Site(input);
    const n = site.n, c = site.cell, builtR0 = Math.sqrt(Math.min(Math.PI * 2800 * 2800, input.city.population / 11e3 * 1e6) / Math.PI);
    let waterNear = 1e9, riverNear = 1e9, riverW = 0, lo = Infinity, hi = -Infinity, ss = 0, sn = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
      if (site.land[k] <= 0) {
        if (d < waterNear) waterNear = d;
        continue;
      }
      const rd = site.riverD[k];
      if (rd < 0 && d < riverNear) {
        riverNear = d;
        riverW = site.riverWidthAt(x, y);
      }
      if (d < builtR0 * 1.2) {
        const e = site.elev[k];
        lo = Math.min(lo, e);
        hi = Math.max(hi, e);
        ss += site.slope[k];
        sn++;
      }
    }
    void c;
    return { site, stats: { waterNear, riverNear, riverW, relief: isFinite(hi - lo) ? hi - lo : 0, slopeMean: sn ? ss / sn : 0, builtR: builtR0 } };
  }
  function moatClearance(moats: any) : any{
    const segments: any[] = [], grid = new Grid(72);
    for (const moat of moats) {
      if (!moat.water) continue;
      const pts = moat.pts, half = moat.w / 2;
      for (let i = 0; i < (moat.closed === false ? pts.length - 2 : pts.length); i += 2) {
        const j = (i + 2) % pts.length;
        const x = pts[i], y = pts[i + 1], x1 = pts[j], y1 = pts[j + 1];
        grid.insertBox(segments.length, Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
        segments.push([x, y, x1, y1, half]);
      }
    }
    const hits: any[] = [], stamp = new Int32Array(segments.length);
    let mark = 0;
    return (x: any, y: any, x1: any, y1: any, pad: any) : any => {
      if (!segments.length) return true;
      hits.length = 0;
      grid.query(Math.min(x, x1) - pad, Math.min(y, y1) - pad, Math.max(x, x1) + pad, Math.max(y, y1) + pad, hits, stamp, ++mark);
      return hits.every((i: any) : any => {
        const [a, b, c, d, half] = segments[i];
        return distSegSeg(x, y, x1, y1, a, b, c, d) >= half + pad;
      });
    };
  }
  function addMoatCrossings(g: any, moats: any, spans: any) : any{
    for (const moat of moats) {
      if (!moat.water) continue;
      const pts = moat.pts, count = pts.length / 2;
      const half = moat.w / 2 + 2;
      for (let i = 0; i < (moat.closed === false ? count - 1 : count); i++) {
        const j = (i + 1) % count;
        const x = pts[2 * i], y = pts[2 * i + 1], x1 = pts[2 * j], y1 = pts[2 * j + 1];
        const len = Math.hypot(x1 - x, y1 - y);
        if (len < 1e-6) continue;
        const ux = (x1 - x) / len, uy = (y1 - y) / len;
        const edges = g.edgesNear(Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
        for (const e of edges) {
          if (g.ebridge[e]) continue;
          const a = g.ea[e], b = g.eb[e], rx = g.x[a] - x, ry = g.y[a] - y;
          const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
          let lo = 0, hi = 1;
          const clip = (at2: any, delta: any, min: any, max: any) : any => {
            if (Math.abs(delta) < 1e-8) return at2 >= min && at2 <= max;
            const t0 = (min - at2) / delta, t1 = (max - at2) / delta;
            lo = Math.max(lo, Math.min(t0, t1));
            hi = Math.min(hi, Math.max(t0, t1));
            return hi > lo;
          };
          const add = (from: any, to: any) : any => {
            if (to - from < 1e-6) return;
            if (!spans.has(e)) spans.set(e, []);
            spans.get(e).push([from, to]);
          };
          if (clip(rx * ux + ry * uy, dx * ux + dy * uy, 0, len) && clip(-rx * uy + ry * ux, -dx * uy + dy * ux, -half, half)) add(lo, hi);
          if (i === 0 && moat.closed === false) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1e-8) continue;
          const t = -(rx * dx + ry * dy) / d2;
          const gap = half * half - (rx + t * dx) ** 2 - (ry + t * dy) ** 2;
          if (gap > 0) {
            const dt = Math.sqrt(gap / d2);
            add(Math.max(0, t - dt), Math.min(1, t + dt));
          }
        }
      }
    }
  }
  // 斜穿城濠的路改成正交过濠：近城一端先垂直跨过濠水，再沿外岸接回原来的路
  function straightenMoatCrossings(g: any, moats: any, fort: any, site: any) : any{
    for (const m of moats) {
      if (!m.water) continue;
      const P = m.pts, n = P.length / 2, segs = m.closed !== false ? n : n - 1, half = m.w / 2;
      const near = (x: any, y: any) : any => {
        let best: any = null;
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
          const t = projSeg(x, y, ax, ay, bx, by), qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t, d = Math.hypot(qx - x, qy - y);
          if (!best || d < best.d) best = { d, qx, qy, t, i, tx: bx - ax, ty: by - ay };
        }
        return best;
      };
      const crosses = (ax: any, ay: any, bx: any, by: any) : any => {
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % n;
          if (segX(ax, ay, bx, by, P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], 1e-9)) return true;
        }
        return false;
      };
      const kind = new Int8Array(g.nodeCount);
      const info: any[] = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd)) continue;
        const q = near(g.x[nd], g.y[nd]);
        info[nd] = q;
        if (!q || q.d > half + 60) continue;
        const wd = fort?.dWall ? fort.dWall(g.x[nd], g.y[nd], 400) : 400;
        kind[nd] = q.d < half - 1.5 ? 2 : wd < q.d || fort?.inside?.(g.x[nd], g.y[nd]) ? 1 : 3;
      }
      const seen = new Uint8Array(g.nodeCount), jobs: any[] = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (kind[nd] !== 2 || seen[nd]) continue;
        const comp = [nd], edges = new Set(), inner = new Set(), outer = new Set();
        seen[nd] = 1;
        for (let k = 0; k < comp.length; k++) for (const e of g.adj[comp[k]]) {
          if (!g.alive[e]) continue;
          edges.add(e);
          const o = g.other(e, comp[k]);
          if (kind[o] === 2) {
            if (!seen[o]) {
              seen[o] = 1;
              comp.push(o);
            }
          } else if (kind[o] === 1) inner.add(o);
          else outer.add(o);
        }
        jobs.push({ edges: [...edges], inner: [...inner], outer: [...outer], water: comp });
      }
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e];
        if (kind[a] === 2 || kind[b] === 2 || !crosses(g.x[a], g.y[a], g.x[b], g.y[b])) continue;
        const ia = kind[a] === 1, ib = kind[b] === 1;
        if (ia === ib) continue;
        jobs.push({ edges: [e], inner: [ia ? a : b], outer: [ia ? b : a], water: [] });
      }
      for (const job of jobs) {
        if (!job.inner.length || !job.outer.length || job.inner.length > 2) continue;
        const I = job.inner[0], q = info[I];
        if (!q) continue;
        const tl = Math.hypot(q.tx, q.ty) || 1, tx = q.tx / tl, ty = q.ty / tl;
        const oblique = (ax: any, ay: any, bx: any, by: any) : any => {
          const l = Math.hypot(bx - ax, by - ay) || 1;
          return Math.abs(((bx - ax) * tx + (by - ay) * ty) / l) > 0.34;
        };
        if (job.inner.length === 1 && job.outer.length === 1) {
          const O = job.outer[0];
          const straight = !oblique(g.x[I], g.y[I], g.x[O], g.y[O]) && job.water.every((w2: any) : any => distPtSeg(g.x[w2], g.y[w2], g.x[I], g.y[I], g.x[O], g.y[O]) < 3);
          if (straight) continue;
        }
        let w = 0, cls = 2;
        for (const e of job.edges) {
          w = Math.max(w, g.ew[e]);
          cls = Math.min(cls, g.ecls[e]);
        }
        const widthTo = new Map();
        for (const e of job.edges) for (const nd of [g.ea[e], g.eb[e]]) if (kind[nd] !== 2) widthTo.set(nd, [g.ew[e], g.ecls[e]]);
        const ports: any[] = [];
        for (const nd of job.inner) {
          const qi = info[nd];
          let nx = qi.qx - g.x[nd], ny = qi.qy - g.y[nd];
          const d = Math.hypot(nx, ny);
          if (d < 0.5 || d > half + 40 || qi.t <= 0.01 || qi.t >= 0.99) {
            ports.length = 0;
            break;
          }
          nx /= d;
          ny /= d;
          const qx = qi.qx + nx * (half + 5), qy = qi.qy + ny * (half + 5);
          if (crosses(qx, qy, qx + nx * 4, qy + ny * 4) || !site.segDry(g.x[nd],g.y[nd],qx,qy,w/2,2)) {
            ports.length = 0;
            break;
          }
          ports.push([nd, qx, qy]);
        }
        if (!ports.length) continue;
        const links = job.outer.map((O: any) : any => {
          let best: any = null;
          for (const pt of ports) {
            const d = Math.hypot(pt[1] - g.x[O], pt[2] - g.y[O]);
            if (!crosses(pt[1],pt[2],g.x[O],g.y[O]) && site.segDry(pt[1],pt[2],g.x[O],g.y[O],w/2,2) && (!best || d < best.d)) best = { pt, d };
          }
          return best && [O, best.pt];
        });
        if (links.some((l: any) : any => !l)) continue;
        for (const e of job.edges) g.removeEdge(e);
        const portNode = new Map();
        for (const [nd, qx, qy] of ports) {
          const [pw, pc] = widthTo.get(nd) || [w, cls];
          portNode.set(nd, g.addSegment(nd, qx, qy, Math.max(pw, w * 0.9), Math.min(pc, cls), false, 4));
        }
        for (const [O, pt] of links) {
          const from = portNode.get(pt[0]), [ow, oc] = widthTo.get(O) || [w, cls];
          if (Math.hypot(g.x[from] - g.x[O], g.y[from] - g.y[O]) > 0.5) g.addSegment(from, g.x[O], g.y[O], ow, oc, false, 0.05);
        }
      }
    }
  }
  function spanWaterCrossings(g: any, creeks: any, moats: any) : any{
    const spans = creekBridgeSpans(g, creeks);
    addMoatCrossings(g, moats, spans);
    for (const [e, runs] of spans) {
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], dx = g.x[b] - ax, dy = g.y[b] - ay;
      runs.sort((u: any, v: any) : any => u[0] - v[0]);
      const merged: any[] = [];
      for (const run of runs) {
        const last = merged[merged.length - 1];
        if (last && last[1] >= run[0] - 1e-3) last[1] = Math.max(last[1], run[1]);
        else merged.push(run);
      }
      g.removeEdge(e);
      let node2 = a;
      const nodeAt = (t: any) : any => t < 1e-3 ? a : t > 0.999 ? b : g.addNode(ax + dx * t, ay + dy * t);
      for (const [from, to] of merged) {
        const start = nodeAt(from), end = nodeAt(to);
        if (node2 !== start) g.pushEdge(node2, start, g.ew[e], g.ecls[e], false);
        if (start !== end) g.pushEdge(start, end, g.ew[e], g.ecls[e], true);
        node2 = end;
      }
      if (node2 !== b) g.pushEdge(node2, b, g.ew[e], g.ecls[e], false);
    }
  }
  // 地形给出相差 90° 的四个可选方向。把既有街道的走向也计入四倍角平均，
  // 使过渡处沿原来的走向逐段转弯，避免两条同样合适的轴之间突然折返。
  function streetHeading(incoming: number, field: number, inertia: number): number {
    const turn = 4 * (field - incoming);
    return incoming + Math.atan2(Math.sin(turn), inertia + Math.cos(turn)) / 4;
  }
  // 小于约 41° 时两街之间很难容下一排完整的临街宅地。
  const minStreetAngle = 0.72;
  // 支路吸附要复核实际连线两端，不能把靠近路口的丁字街吸成锐角五岔口。
  function canMeetStreet(g: InstanceType<typeof RoadGraph>, a: number, b: number): boolean {
    if (a === b || g.degree(a) >= 4 || g.degree(b) >= 4 || !g.degree(b)) return false;
    if (g.adj[b].every(e => g.ebridge[e])) return false;
    const vx = g.x[b] - g.x[a], vy = g.y[b] - g.y[a];
    if (Math.hypot(vx, vy) < 12 || g.minAngleAt(a, vx, vy) < minStreetAngle || g.minAngleAt(b, -vx, -vy) < minStreetAngle) return false;
    const hit = g.firstHit(a, g.x[b], g.y[b]);
    return !hit || Math.hypot(hit.x - g.x[b], hit.y - g.y[b]) < 0.05;
  }
  function trimDeadEnds(g: InstanceType<typeof RoadGraph>): void {
    const ends: any[] = [];
    for (let n = 0; n < g.nodeCount; n++) {
      if (g.degree(n) === 1) ends.push(n);
    }
    for (const end of ends) {
      let node = end;
      while (g.degree(node) === 1) {
        const edge = g.adj[node][0];
        if (!g.ebridge[edge] && (g.nodeKeep[node] || g.ecls[edge] === 0)) break;
        const next = g.other(edge, node);
        g.removeEdge(edge);
        node = next;
      }
    }
  }
  const COAST_WORKS = new Set(["work-seawall", "work-polder", "work-coast-defense", "work-breakwater"]);
  const CANAL_WORKS = new Set(["work-grand-canal", "work-isthmus-canal"]);
  const RIDGE_WORKS = new Set(["work-great-wall", "work-beacon-line"]);
  const RIVER_WORKS = new Set(["work-irrigation", "work-marsh-drain", "work-dam", "work-bridge", "work-levee", "work-aqueduct", ...CANAL_WORKS]);
  const SITE_CROSSINGS = new Set(["work-bridge", "work-imperial-road", "work-plank-road", "work-railway", "work-aqueduct"]);
  const mixNumber = (a: number, b: number, t: number) : number => a + (b - a) * t;
  const bell = (x: number) : number => Math.exp(-x * x);
  const acrossFrame = (heading: any) : any => Math.atan(clamp(Math.tan(heading), -0.78, 0.78));
  function siteBasis(heading: any) : any{
    const c = Math.cos(heading), s = Math.sin(heading);
    return {
      along: (x: any, y: any) : any => c * x + s * y,
      cross: (x: any, y: any) : any => c * y - s * x,
      point: (a: any, b: any) : any => [c * a - s * b, s * a + c * b]
    };
  }
  function fineSampler(input: any) : any{
    const { nf, cf } = input.fine, half = input.frame.half;
    return (field: any, x: any, y: any) : any => {
      const u = clamp((x + half) / cf, 0, nf - 1), v = clamp((y + half) / cf, 0, nf - 1);
      const i = Math.min(nf - 2, Math.floor(u)), j = Math.min(nf - 2, Math.floor(v)), k = j * nf + i;
      return mixNumber(mixNumber(field[k], field[k + 1], u - i), mixNumber(field[k + nf], field[k + nf + 1], u - i), v - j);
    };
  }
  function siteRiverLine(rivers: any, reach: any) : any{
    let best: any = null;
    for (const river of rivers) {
      const points: any[] = [];
      for (let i = 0; i < river.pts.length; i += 3) points.push(river.pts[i], river.pts[i + 1]);
      const line = new LfLine(points);
      const near = line.near(0, 0, reach);
      if (!near) continue;
      const width = mixNumber(river.pts[near.i * 3 + 2], river.pts[near.i * 3 + 5], near.t);
      const score = near.d - Math.min(200, width) * 0.35;
      if (!best || score < best.score) best = { river, line, near, width, score };
    }
    return best;
  }
  function siteRiverPoints(line: any, widthAt: any) : any{
    return { shaped: true, mouth: false,
      pts: Float32Array.from(line.P.flatMap((x: any, i: any) : any => i % 2 ? [x, widthAt(line.acc[i >> 1])] : [x])) };
  }
  function siteWaterDistances(fine: any) : any{
    const { nf: n, cf: cell, kind } = fine;
    const toWater = lfDist(kind, n, n, cell);
    const toLand = lfDist(kind.map((k: any): any => Number(k === 0)), n, n, cell);
    const toRiver = lfDist(kind.map((k: any): any => Number(k === 3)), n, n, cell);
    fine.wd = toWater.map((d: any, k: any) : any => kind[k] ? -toLand[k] : d);
    fine.rd = toRiver.map((d: any, k: any) : any => kind[k] === 3 ? -toLand[k] : d);
    const lakes = kind.map((k: any): any => Number(k === 2 || k === 4));
    fine.lakeDistance = lakes.some(Boolean) ? lfDist(lakes, n, n, cell) : null;
  }
  // Local coordinates shared by the glacier height field and the painted ice.
  // Two accumulation basins converge above a single valley tongue.
  function glacierSection(a: any, b: any, h: any, frost: any=false) : any{
    const u = a / h, v = b / h;
    const axis = .12 * Math.sin(3.8*u + .3) + .038 * Math.sin(7*u);
    const head = bell((u + .55)/.34), taper = lfStep(.14,.68,u);
    const cross = (v-axis) / (.135 + .16*head - .046*taper);
    const sideAxis = axis + .94*Math.max(0,-u-.02);
    const side = (v-sideAxis)/(.086 + .064*bell((u+.48)/.22));
    const main = Math.hypot(cross, Math.max(0,u-.22)/.42, Math.max(0,-u-.65)/.37);
    const branch = Math.hypot(side,Math.max(0,u+.1)/.18,Math.max(0,-u-.52)/.27);
    const margin = Math.min(main,branch) + .022*Math.sin(23*u+7*v) + .011*Math.sin(51*u-5*v);
    const ice = 1-lfStep(.94,1.075,margin);
    const lane = branch < main ? side : cross;
    const flowBand = Math.sin(23*lane + 2.3*Math.sin(u*5)+.65*Math.sin(13*lane+u*7));
    const shear = lfStep(.52,.94,Math.abs(lane))*.52;
    const fall = bell((u+.10)/.13) + .76*bell((u-.39)/.105);
    let fissure=0;
    if (!frost) {
      const slit = Math.abs(Math.sin(97*u+16*u*u + 3.1*lane*lane + 1.4*Math.sin(27*u-3*lane)+.8*Math.sin(13*v+4*u)));
      const cracks = 1-lfStep(.045,.28,slit);
      fissure = ice*cracks*clamp(shear+fall,0,1)*lfStep(-.14,.53,Math.sin(11*lane+19*u)+.65*Math.cos(7*lane-26*u));
    }
    const seam = Math.abs(cross-(.24-.36*u+.1*Math.sin(4.5*u)+.045*Math.sin(19*u)));
    const moraine = (1-lfStep(.025,.13,seam))*lfStep(-.25,-.04,u) + .86*lfStep(.78,1.02,margin) + .52*taper*lfStep(.2,1,main);
    return {ice,margin,main,cross,fissure,moraine,flowBand,head,fall,lane,branch};
  }
  // 各岩台独立生成前、后缘和岩根断面。溢水口与地面的受水点共用坐标。
  function cloudIsles(h: any, heading: any, seed: any) : any{
    const rnd = rng(hash32(seed, "cloud-isles")), islands: any[] = [];
    const slant = .32*Math.sin(heading)+rnd()*.46-.23;
    function place(x: any, y: any, r: any) : any{
      if (Math.abs(x)+r*1.45>h || y-r*1.04 < -h || y+r*1.98 > h) return false;
      if (islands.some((q: any): any=>Math.hypot(x-q.x,(y-q.y+.26*(r-q.r))*.93)<(r+q.r)*1.06)) return false;
      const grain = hash32(seed, "sky-rock", islands.length), field = noise2(grain);
      const n = Math.max(38,Math.round(r*.35)), phase=rnd()*6.28;
      const tilt=slant*.63+(rnd()-.5)*.36, aspect=.45+.22*rnd(), root=.31+.25*rnd();
      const north: any[]=[],south: any[]=[],toe: any[]=[];
      for (let i=0;i<=n;i++) {
        const u=i/n*2-1, sideScale=Math.pow(1-u*u,.46);
        const rough=(t: any): any =>field(u*3.4,t)*.14+field(u*9,t)*.052+field(u*25,t)*.019;
        const spine=u*tilt+.079*Math.sin(u*4+phase)+.055*Math.cos(8*u-phase);
        const bank=.84+.21*Math.cos(6*u+phase)+.08*Math.sin(u*12+phase);
        north.push(r*(spine-sideScale*Math.max(.14,aspect*bank+rough(3))));
        south.push(r*(spine+sideScale*Math.max(.14,aspect*bank+rough(10))));
        const base=sideScale*(root+.093*Math.sin(6*u-phase)+.072*Math.cos(u*13)+rough(27));
        toe.push(Math.max(south[i]+r*sideScale*.085,r*(aspect*.83+u*tilt*.65+base-.1*Math.abs(u))));
      }
      const island: any={x,y,r,grain,north,south,toe};
      if(r>125 && (!islands.length || rnd()<.41)) {
        // 先在岛顶找一段横跨整个出水沟的缓岸，再把集水盆地放入两岸之间。
        // 固定的池心会被背缘切断；断口过陡又会让溪流在一侧提前跌入山谷。
        const prefer=n*(.31+.38*rnd()), margin=Math.ceil(n*.112);
        const channel=Math.min(12,Math.max(3.6,r*(.017+.016*rnd()))), mouth=Math.ceil(n*channel/r);
        let best=-Infinity, index: any, back: any, front: any;
        for(let j=Math.ceil(n*.255);j<=n*.745;j++){
          let lo=-Infinity, hi=Infinity, steep=0;
          for(let i=j-margin;i<=j+margin;i++){
            lo=Math.max(lo,north[i]); hi=Math.min(hi,south[i]);
            if(Math.abs(j-i)<=mouth)steep=Math.max(steep,Math.abs(south[i]-south[j]));
          }
          const score=(hi-lo)-2.2*steep-r*1.55*Math.abs(j-prefer)/n;
          if(score>best){best=score;index=j;back=lo;front=hi;}
        }
        const dx=r*(2*index/n-1);
        const fallSeed=rng(hash32(grain,"pool")), span=front-back;
        const poolY=back+span*(.35+.09*fallSeed()), poolRY=Math.min(r*(.083+.07*fallSeed()),span*.215);
        const poolRX=Math.min(r*(.095+.064*fallSeed()),poolRY*1.54);
        // 侵蚀瀑口的崖唇。两侧沿原生断面过渡，出口宽度和崖面绘图共用同一测线。
        const lipY=south[index]-.018*r;
        for(let i=index-margin;i<=index+margin;i++){
          const d=(i-index)*2*r/n;
          const f=1-lfStep(1.05,3.4,Math.max(0,Math.abs(d)-2*r/n)/channel);
          south[i]+=f*(lipY+.17*channel*Math.sin(d/channel*2)-south[i]);
          toe[i]=Math.max(toe[i],south[i]+r*.075);
        }
        const drop=Math.max(south[index]+.75*r,Math.max(...toe)+r*(.28+.26*rnd()));
        const drift=r*(rnd()-.5)*.11;
        if(span>r*.285) island.fall={dx,lip:south[index],drop:Math.min(h-y-85,drop),drift,
          poolY,poolRX,poolRY,channel,bend:r*(fallSeed()-.5)*.168};
      }
      islands.push(island);
      return true;
    }
    place((rnd()-.5)*.14*h,-h*(.09+.075*rnd()),h*(.25+.042*rnd()));
    // 同一道风脉分出数块主岛，次生碎岩靠近母岛而非按圆环等距排布。
    const major=5+rnd.int(3);
    for(let i=1;i<major;i++) {
      const r=h*(.089+.07*rnd());
      for(let k=0;k<38;k++){
        const x=h*(rnd()-.5)*1.55, y=h*(rnd()-.5)*1.47+x*slant;
        if(place(x,y,r))break;
      }
    }
    const parents=islands.slice();
    for(const q of parents)for(let i=0;i<1+rnd.int(3);i++){
      const r=(.17+.35*rnd())*Math.min(212,q.r);
      for(let k=0;k<15;k++){
        const a=rnd()*2*Math.PI, d=(q.r+r)*(1.14+.45*rnd());
        if(place(q.x+Math.cos(a)*d,q.y+Math.sin(a)*d,r))break;
      }
    }
    return islands;
  }
  // 局部走向取世界灵脉的出入方向。每条支脉在同一份高程上开槽，矿化沿崖面断续出露。
  function leyRelief(fine: any,h: any,angles: any,seed: any) : any{
    const {nf:n,cf,dem,depth,wd,cd,kind}=fine;
    const R=rng(seed), N=noise2(seed), strength=new Float32Array(dem.length);
    const core=h*.124, points: any[]=[];
    const stamps=(x: any,y: any,r: any,amp: any): any =>{
      const a=(x+h)/cf,b=(y+h)/cf,z=2*r/cf;
      for(let j=Math.max(0,Math.floor(b-z));j<=Math.min(n-1,b+z);j++){
        const row=(j-b)**2;
        for(let i=Math.max(0,Math.floor(a-z));i<=Math.min(n-1,a+z);i++){
          const t=1-((i-a)**2+row)/(z*z);
          if(t>0)strength[j*n+i]=Math.max(strength[j*n+i],t*t*t*amp);
        }
      }
    };
    const paths: any[]=[];
    function trace(x0: any,y0: any,a: any,len: any,width: any,branch: any) : any{
      const ux=Math.cos(a),uy=Math.sin(a),off=R()*24,sub=R()*.32+.3;
      const step=Math.max(cf*.75,2.5);
      let fork=false, line: any[]=[];
      for(let u=0;u<len;u+=step){
        const t=u/len;
        const side=lfStep(0,core,u)*width*(2.9*N(u/340,off)+1.25*N(u/135,off+5)+.29*N(u/53,off+8));
        const x=x0+ux*u-uy*side,y=y0+uy*u+ux*side;
        if(Math.max(Math.abs(x),Math.abs(y))>=h-cf) break;
        const r=width*(.91+.52*N(x/94,y/89)-.44*t);
        const amp=(branch?.76:1)*(1-lfStep(.78,1,t));
        stamps(x,y,r,amp);
        const k=Math.round((y+h)/cf)*n+Math.round((x+h)/cf);
        const clear=kind[k]===1||Math.min(wd[k],cd[k])>14;
        if(clear&&Math.hypot(x,y)>core*.6&&amp>.18&&N(x/91,y/113)+.17*N(x/21,y/19)>-.31){
          line.push(x,y);
          if(!branch && R()<.026)points.push(x,y,r);
        } else if(line.length){if(line.length>6)paths.push(line);line=[];}
        if(!branch && !fork && t>sub) {
          fork=true;
          trace(x,y,a+(R()<.5?-1:1)*(.45+R()*.65),len*(.2+R()*.23),width*.52,true);
        }
      }
      if(line.length>6)paths.push(line);
    }
    const dirs=angles.slice().sort((a: any,b: any): any =>a-b);
    for(let i=0;i<dirs.length;i++){
      const next=dirs[(i+1)%dirs.length]+(i===dirs.length-1?2*Math.PI:0);
      const prev=dirs[(i+dirs.length-1)%dirs.length]-(i===0?2*Math.PI:0);
      trace(0,0,.58*dirs[i]+.21*(prev+next),h*(.88+R()*.37),h*(.027+R()*.022),false);
    }
    const strata=new Uint8Array(dem.length);
    for(let k=0;k<dem.length;k++){
      const x=(k%n)*cf-h,y=Math.floor(k/n)*cf-h;
      const f=N(x/110,y/112), micro=N(x/24,y/23);
      const r=Math.hypot(x,y)/core+.21*f+.05*micro;
      const lobe=bell((r-1)/.24),neck=bell((r-.6)/.19);
      const s=strength[k], edge=Math.min(1,(h-Math.max(Math.abs(x),Math.abs(y)))/86);
      const clear=kind[k]===1?lfStep(0,32,-wd[k]):lfStep(2,40,Math.min(wd[k],cd[k]));
      const power=edge*clear;
      const rel=(29*lobe+13*neck-25*bell(r/.69)+25*s-42*s**3+5*s*f+3*micro*s)*power;
      const dz=kind[k] ? Math.min(depth[k]*.45,rel) : rel;
      dem[k]+=dz;
      if(kind[k] || depth[k]>-900)depth[k]=kind[k]?depth[k]-dz:Math.min(-.01,depth[k]-dz);
      strata[k]=255*clamp((s*(.84+.3*f+.21*micro)+.72*neck+.37*lobe+.7*bell(r/.34))*power,0,1);
    }
    fine.ley={paths,points,degree:angles.length};
    fine.mineral=strata;
  }
  // 原急流可能已被地形编辑移除。没有实测河段时按普通临水圣域选址，不开凿闸槽或铺设纤道。
  function hasLockReach(meta: {
    proto: string; entryHeading?: number; drop?: number; upstreamWidth?: number; downstreamWidth?: number;
  }): boolean {
    return meta?.proto === "magic-flightlocks" && Number.isFinite(meta.entryHeading) &&
      [meta.drop, meta.upstreamWidth, meta.downstreamWidth].every(v => v !== undefined && Number.isFinite(v) && v > 0);
  }
  function refineSiteTerrain(input: any, meta: any): void {
    const fine = input.fine, { nf: n, cf: cell, dem, depth, kind } = fine;
    const { half } = input.frame, id = meta.proto === "magic-fall" ? "nat-waterfall" : meta.proto, natural = meta.geoMeta;
    const heading = natural?.heading ?? meta.heading ?? meta.entryHeading ?? 0;
    const seed = hash32(input.key.worldSeed, input.key.cityIndex, "site-landform");
    const noise = noise2(seed), warp = noise2(hash32(seed, "warp")), read = fineSampler(input);
    const datum = read(dem, 0, 0), h = half;
    const sea = kind.includes(1), dry = kind.includes(0);
    const distortion = (x: number, y: number): number => fbm(warp, x / 510 + 4.2, y / 510 - 7.7, 3);
    const ridged = (x: number, y: number): number => {
      const ridge = (a: number, b: number): number => 1 - Math.hypot(noise(a, b), 0.13);
      return 0.67 * ridge(x, y) ** 2 + 0.24 * ridge(x * 2.1 + 7, y * 2.1) ** 2 + 0.09 * ridge(x * 4.3, y * 4.3 - 8) ** 2 - 0.5;
    };
    const edgeFade = (x: number, y: number): number => (1 - lfStep(h * 0.77, h, Math.abs(x))) * (1 - lfStep(h * 0.77, h, Math.abs(y)));
    const visit = (angle: number, fn: (k: number, a: number, b: number, x: number, y: number) => void): void => {
      const basis = siteBasis(angle);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = i * cell - h, y = j * cell - h;
        fn(j * n + i, basis.along(x, y), basis.cross(x, y), x, y);
      }
    };
    let edited = false, waterChanged = false;
    function flood(k: number, z: number, level: number, type: number): void {
      const old = kind[k];
      dem[k] = z;
      depth[k] = level - z;
      kind[k] = depth[k] > 0 ? type : 0;
      waterChanged ||= old !== kind[k];
    }
    const drySculpt = (angle: any, profile: any, strength: any = 1) : any => {
      edited = true;
      visit(angle, (k: any, a: any, b: any, x: any, y: any) : any => {
        if (kind[k]) return;
        const edge = edgeFade(x, y);
        if (!edge) return;
        const fade = edge * lfStep(0, 82, fine.wd[k]);
        const u = a + 105 * distortion(a, b), v = b + 92 * distortion(b + 800, a - 320);
        dem[k] += profile(u, v, dem[k]) * fade * strength;
      });
    };
    const nearRiver = siteRiverLine(input.rivers, h * 0.68);
    if (meta.siteMode === "landmark-ground") {
      const strata = LandmarkTerrain.sculpt(fine, {
        id, form: LandmarkPlan.seed(meta.worldSeed, meta.id), half, siteHalf:meta.siteHalf, heading,
        seaHeading: natural.seaHeading
      });
      fine.strata = strata;
      input._siteStyle = { proto:id, heading:strata.site.heading };
      edited = waterChanged = true;
    } else if (hasLockReach(meta)) {
      input.rivers=[LandmarkTerrain.lockReach(fine,datum+Math.max(0,read(depth,0,0)),meta)];
      edited=waterChanged=true;
    } else if (input.city.deep && input.city.wonderSite) {
      // Cut a shallow bench into the same rock field as the surrounding town.
      // Only the landing can project across the edge of the underground lake.
      const quay=id==="cave-quay",radius=meta.compoundRadius;
      const lip=Math.min(meta.size.d*1.32,radius*1.36)*.303;
      const banks = quay ? null : LandmarkTerrain.rockBanks(fine, meta);
      edited=true; waterChanged=quay;
      visit(heading,(k,v,u,x,y)=>{
        const fringe=noise(x/116,y/116), r=Math.hypot(v,u);
        const cut=1-lfStep(.94*radius,1.68*radius+21*fringe,r);
        if (cut>0) {
          const base=datum+.004*u-.005*v+.61*noise(x/63,y/63);
          dem[k]+=(base-dem[k])*cut;
          fine.deep.ridge[k]*=1-.93*cut;
        }
        if (banks) return banks(k, u, v, x, y, edgeFade(x, y));
        const bend=lfStep(radius*.72,radius*1.38,Math.abs(u));
        const bank=lip+4*noise(u/91,3)+bend*(34*fringe+57*Math.sin(u/154));
        const far=bank+202+49*Math.sin(u/121)+47*fringe;
        const water=Math.min(v-bank,far-v);
        if (water<=-32) return;
        const bed=datum-.64-Math.min(12,water*.208);
        dem[k]+=(bed-dem[k])*lfStep(-32,-8,water);
        depth[k]=datum-.64-dem[k];
        kind[k]=depth[k]>0?2:0;
      });
    } else if (id==="magic-crater") {
      drySculpt(heading,(a: any,b: any) : any => {
        const r=Math.hypot(a,b*.93)/h;
        return 66*bell((r-.37)/.073) - 72*bell(r/.29) + 9*ridged(a/120,b/150);
      });
    } else if (id==="magic-hub") {
      leyRelief(fine,h,meta.leyAngles,seed);
      edited=true;
    } else if (id==="magic-isle") {
      const isles=fine.isles=cloudIsles(h,heading,seed);
      // 岩台取水汇入原河湖。远离岸线才在山麓开小潭，原河道与海岸不改。
      for(const q of isles){
        const f=q.fall;
        if(!f)continue;
        const x=q.x+f.dx+f.drift,y=q.y+f.drop;
        // 小溪会在塑形后改道。只有常驻水面可以代替落水潭，支流随最终地势汇入。
        const radius=Math.min(15+f.channel*4.6,read(fine.wd,x,y)*.46);
        if(radius < 2*cell) {
          // 岸边本来就有河湖时，把水帘的落脚点接入近水，避免溅在半山腰。
          const range=6,u=Math.round((x+h)/cell),v=Math.round((y+h)/cell);
          let best=Infinity;
          for(let j=Math.max(0,v-range);j<=Math.min(n-1,v+range);j++)for(let i=Math.max(0,u-range);i<=Math.min(n-1,u+range);i++){
            if(!kind[j*n+i])continue;
            const du=i*cell-h-x,dv=j*cell-h-y,d=du*du+dv*dv;
            if(d<best) {
              best=d;
              f.drift=i*cell-h-q.x-f.dx;
              f.drop=j*cell-h-q.y;
            }
          }
          continue;
        }
        const level=read(dem,x,y)-.9;
        const reach=Math.ceil(2.2*radius/cell);
        const ix=Math.round((x+h)/cell),iy=Math.round((y+h)/cell);
        for(let j=Math.max(0,iy-reach);j<=Math.min(n-1,iy+reach);j++)for(let i=Math.max(0,ix-reach);i<=Math.min(n-1,ix+reach);i++){
          const k=j*n+i;
          if(kind[k])continue;
          const u=(i*cell-h-x)/radius,v=(j*cell-h-y)/radius;
          const d=Math.hypot(u+.17*v,v*1.27)+.135*noise(u*2+x,v*2+y)+.046*noise(u*6,v*6);
          if(d>1.85)continue;
          const z=mixNumber(level+5*Math.tanh((d-1)*1.8),dem[k],lfStep(1.17,1.85,d));
          if(d<1.17) flood(k,z,level,2); else dem[k]=z;
          edited=true;
        }
      }
    } else if (id==="magic-spring") {
      // 泉口落在实地，顺天然坡降长出钙华阶地。临河时将泉眼移到近岸，保留原水体与河床。
      let cx=0,cy=0,best=-Infinity;
      for(let j=0;j<n;j+=5)for(let i=0;i<n;i+=5){
        const k=j*n+i,x=i*cell-h,y=j*cell-h;
        if(kind[k] || Math.abs(x)>h*.42 || Math.abs(y)>h*.42) continue;
        const score=Math.min(183,fine.wd[k])-.49*Math.hypot(x,y);
        if(score>best){best=score;cx=x;cy=y;}
      }
      if(best===-Infinity)return;
      if(read(fine.wd,0,0)>181)cx=cy=0;
      const rand=rng(seed),top=read(dem,cx,cy)-.8;
      let angle=heading,slope=-Infinity;
      for(let i=0;i<16;i++){
        const a=heading+i*Math.PI/8,dx=Math.cos(a),dy=Math.sin(a);
        const x=cx+310*dx,y=cy+310*dy;
        const score=top-read(dem,x,y)+.5*(top-read(dem,cx+157*dx,cy+157*dy))
          -.11*Math.max(0,130-read(fine.wd,x,y))+rand()*2;
        if(score>slope){slope=score;angle=a;}
      }
      const spring=fine.spring=new Uint8Array(n*n), side=rand()<.5?-1:1;
      const step=clamp(slope/5,2.6,13), lips: any[]=[];
      for(let u=rand.range(76,108);u<355;u+=rand.range(51,86))
        lips.push({u,drop:step*rand.range(.7,1.2),gap:rand.range(-.53,.53),arc:rand.range(.12,.38)});
      input._siteStyle={proto:id,cx,cy,heading:angle};
      const B=siteBasis(angle);
      visit(0,(k: any,_a: any,_b: any,x: any,y: any): any =>{
        const dx=x-cx,dy=y-cy;
        if(kind[k]||Math.abs(dx)>670||Math.abs(dy)>670||fine.wd[k]<10)return;
        // 两岸共用弯曲中线，受岩脊约束，陡坎在各自的缺口连通上下游。
        const t=B.along(dx,dy),r=B.cross(dx,dy);
        if(t< -360||t>650||Math.abs(r)>465)return;
        const grit=noise(dx/12,dy/12),fold=warp(dx/46,dy/42);
        const u=t+24*noise(dx/100,dy/85)+7*fold+1.8*grit;
        const v=r+side*(.19*t+37*Math.sin(t/61))+31*warp(dx/81,dy/90)+11*noise(dx/25,dy/31)+3*grit;
        const width=91+54*bell((u-151)/82)+34*bell((u+45)/84)-50*lfStep(225,395,u);
        const head=Math.max(0,-u-15)/135,end=Math.max(0,u-312)/93;
        const bank=(Math.hypot(v/width,head,end)-1)*width;
        if(bank>140)return;
        let level=top,shore=bank;
        for(const lip of lips){
          const offset=u-lip.u+lip.arc*v*v/width+6*fold;
          const cut=Math.abs(v-lip.gap*width)-9+1.2*grit;
          const crest=10+.24*lip.drop+3*grit-Math.abs(offset);
          const wall=Math.min(crest,cut),blend=Math.max(0,1-Math.abs(wall-shore)/24);
          shore=Math.max(shore,wall)+6*blend*blend;
          level-=lip.drop*lfStep(-9,10,offset);
        }
        const dry=fine.wd[k]-10;
        shore=Math.max(shore,22-dry);
        const fade=(1-lfStep(18,140,bank))*lfStep(0,21,dry)*edgeFade(x,y);
        if(!fade)return;
        const vent=bell((u+12)/38)*bell((v-15*side)/29);
        const basin=2.9+2.8*bell(u/98)+10.5*vent+.50*fold+.24*grit;
        const rim=1.55*bell((shore-5)/4)+1.12*bell((shore-17-3*fold)/5);
        const bed=shore<0?basin*Math.tanh(shore/25):2.2*Math.tanh(shore/10)+rim+.41*fold+.18*grit;
        const z=mixNumber(dem[k],level+bed,fade);
        if(fade===1)flood(k,z,level,2);else dem[k]=z;
        spring[k]=Math.round(255*fade*(1-lfStep(21,95,bank)));
        edited=true;
      });
    } else if(id==="fort-sea"){
      const offshore=kind.some((v: any,k: any): any =>v===1 && fine.wd[k]<-270 && Math.max(Math.abs((k%n)*cell-h),Math.abs(Math.floor(k/n)*cell-h))<h-235);
      if(!offshore){edited=true;visit(meta.entryHeading||heading,(k: any,u: any,v: any): any =>{
        const shore=h*.29+45*Math.sin(v/260)+30*noise(v/250,2);
        const z=clamp((u-shore)*.13,-36,22);
        flood(k,z,0,1);
      });}
    }else if (CANAL_WORKS.has(id)) {
      edited=true;
      const isthmus=id==="work-isthmus-canal";
      const near=meta.junction ? null : nearRiver?.near, axis=near?Math.atan2(near.ty,near.tx):heading, B=siteBasis(axis);
      const offset=near?B.cross(...nearRiver.line.at(near.s)) : 0;
      const center=clamp(offset,-h*.28,h*.28);
      const breadth=isthmus?57:39, lockHalf=isthmus?110:85;
      const reach=lockHalf+74;
      const lateral=(u: any): any=>{
        const t=lfStep(reach,reach+h*.46,Math.abs(u));
        return center+t*(h*.10*Math.sin(u/(h*.62)) + h*.075*noise(u/415,2.9));
      };
      const coastWidth=(u: any): any=>breadth + (isthmus?h*.37*lfStep(h*.55,h*1.12,Math.abs(u)):14*lfStep(reach,reach+180,Math.abs(u)));
      const xy=B.point(0,center);
      const stage=read(dem,...xy)+Math.max(0,read(depth,...xy));
      const mouth=-h*.35;
      if (meta.junction) {
        const diff=meta.junction.angle-axis;
        const skew=clamp(Math.cos(diff)/(Math.sin(diff)||.001),-.72,.72);
        const width=clamp(meta.junction.width/2,56,132);
        const course=(v: any): any=>mouth + v*skew + 45*Math.sin(v/172) + 18*noise(v/90,4);
        visit(axis,(k: any,u: any,v: any): any =>{
          const bank=Math.abs(u-course(v))-width*(1+.11*noise(v/104,u/123));
          const z=stage+7*Math.tanh(bank/24)+lfStep(25,200,bank)*(4*noise(u/147,v/135)+5);
          flood(k,z,stage,3);
        });
        input.rivers=[];
        const channel: any[]=[];
        for(let v=-h*1.55;v<h*1.55;v+=12)channel.push(...B.point(course(v),v),width*2);
        input.rivers.push({pts:Float32Array.from(channel),shaped:true,mouth:false});
      }
      visit(axis,(k: any,u: any,v: any): any =>{
        if(meta.junction && u<mouth) return;
        const dist=Math.abs(v-lateral(u)), bank=coastWidth(u), buffer=1-lfStep(bank+28,bank+140,dist);
        if(!buffer)return;
        const level=stage-.00038*u;
        const z=level+clamp((dist-bank)*.34,-8,6);
        const local=mixNumber(dem[k],z,buffer);
        if(dist<=bank+27)flood(k,z,level,isthmus&&Math.abs(u)>h*.8?1:3);
        else if(!kind[k])dem[k]=local;
      });
      const samples: any[]=[];
      for(let u=meta.junction?mouth:-1.52*h;u<=1.52*h;u+=12)samples.push(...B.point(u,lateral(u)));
      const line=new LfLine(samples);
      input.rivers=[siteRiverPoints(line,(s: any): any=>2*coastWidth(B.along(...line.at(s)))),...(meta.junction?input.rivers:[])];
      input._lock={x:xy[0],y:xy[1],angle:axis,width:2*breadth,lockHalf};
    } else if (id === "nat-delta") {
      // A parent channel feeds staggered distributaries. Water and bed share one surface profile.
      edited = true;
      const basis = siteBasis(heading), shore = h * 0.46;
      const parent = nearRiver?.line;
      const axis: any[] = [];
      if (parent) for (let i = 0; i < parent.P.length; i += 2) {
        const x = parent.P[i], y = parent.P[i + 1];
        if (Math.hypot(x, y) < h * 1.45) axis.push([basis.along(x, y), basis.cross(x, y)]);
      }
      axis.sort((a: any, b: any) : any => a[0] - b[0]);
      const main = (a: any): any => {
        let b = 35 * fbm(noise, a / 370, 4.3, 3) + 56 * Math.sin(a / 310 + 0.4);
        if (axis.length >= 2) {
          let wSum = 0, vSum = 0, nearest = 3.2;
          const bw = 260;
          for (let i = 0; i < axis.length; i++) {
            const d = Math.abs(a - axis[i][0]) / bw;
            if (d >= 3.2) continue;
            nearest = Math.min(nearest,d);
            const w = Math.exp(-0.5 * d * d)*lfStep(3.2,2.7,d);
            wSum += w;
            vSum += w * axis[i][1];
          }
          // 上游样点用尽前逐渐收回横向偏移，避免最后一个样点消失时整段河床横跳。
          if (wSum > 0) b += clamp(vSum / wSum, -h * 0.44, h * 0.44)*lfStep(3.2,1.5,nearest);
        }
        return b;
      };
      const mainW = clamp(natural.widthM, 65, 154);
      const fanRng = rng(hash32(seed, "distributaries"));
      const spreadScale = (.86 + .22 * fanRng()) * (fanRng() < .5 ? -1 : 1);
      const reaches = [
        { start: -h * 1.46, spread: 0, width: mainW, mouth: shore + h * 0.53 },
        { start: -h * 0.58, spread: -0.46, width: mainW * 0.69, mouth: shore + h * 0.48 },
        { start: -h * 0.39, spread: 0.27, width: mainW * 0.57, mouth: shore + h * 0.47 },
        { start: -h * .12, parent: 2, spread: .55, width: mainW*.42, mouth: shore + h*.50 },
        { start: -h * .04, parent: 1, spread: -.20, width: mainW*.25, mouth: shore + h*.41 },
        { start:  h * .11, parent: 1, spread: -.66, width: mainW*.21, mouth: shore + h*.43 }
      ];
      // 同一条干流的分汊按层级分开，流量较小的河口少发育一条潮沟。
      if (mainW < 114 || fanRng() < .3) reaches.pop();
      for (const reach of reaches.slice(1)) {
        reach.spread *= spreadScale;
        reach.start += h * .13 * (fanRng() - .5);
      }
      const side = (r: any, a: any) : any => {
        if (!r.spread) return main(a);
        const parent = r.parent ? side(reaches[r.parent],a) : main(a);
        // Leave the parent tangentially, then fan out through independent tidal bends.
        const t = lfStep(r.start, shore + h*.30, a);
        const sweep = 83*fbm(noise,a/350,4+r.spread*17,3)+31*Math.sin(a/165+11*r.spread);
        return mixNumber(parent, mouthMid + h*r.spread*1.18 + sweep, t);
      };
      const widthAt = (r: any, a: any) : any => r.width * mixNumber(1, r.spread ? 0.72 : 0.44, lfStep(-h * 0.47, shore, a)) *
        (0.92 + 0.24 * noise(a / 165, 19 + r.spread * 4));
      const seaLevel = (a: any): any => 5 * (1 - lfStep(-h * 0.6, shore, a));
      // Tabulate cross-sections along the flow. Every reach uses the same stations at a fork.
      const step = 4, start = -Math.SQRT2 * h - step, count = Math.ceil(-2 * start / step) + 1;
      const mouthMid = main(shore);
      const stations = reaches.map((r: any): any => ({
        b: Float32Array.from({ length: count }, (_: any, i: any) : any => side(r, start + i * step)),
        w: Float32Array.from({ length: count }, (_: any, i: any) : any => widthAt(r, start + i * step))
      }));
      visit(heading, (k: any, a: any, b: any, _x: any, _y: any) : any => {
        const wx = a + 113 * distortion(a, b), wy = b + 87 * distortion(b, a + 820);
        // 岸线由入海方向、各汊口的堆积扇与潮沟决定，不沿局部画布四边混合海底高程。
        const lateral = (b - mouthMid) / h;
        const lobes = .135*Math.cos(12*lateral+.7)+.056*Math.sin(28*lateral+wx/310)
          +.044*noise(wx/121,wy/178);
        const coast = shore - a + h * (lobes - .33*lateral*lateral) +
          184 * fbm(noise, wx / 385, wy / 402, 4) + 29 * noise(wx / 94, wy / 102);
        const inland = lfStep(75, h*.88, coast);
        const intertidal = bell((coast+20)/104);
        const barAxis = coast+45*noise(wx/280,wy/360);
        const bars = 4*fbm(noise,wx/124,wy/192,3)+1.7*noise(wx/65,wy/110)
          + 6*bell((barAxis+64)/29)*lfStep(-.28,.28,noise(wx/159,wy/222));
        const flats = 17*Math.tanh(coast/206)+2.8*ridged(wx/155,wy/190)+intertidal*bars;
        const z = flats + inland * clamp(dem[k] - datum, -5, 22) * .55;
        let level = seaLevel(a), type = 3;
        let valley = 0;
        const d = (a - start) / step, i = Math.floor(d), t = d - i;
        for (const [j, r] of reaches.entries()) {
          const s = stations[j], mid = mixNumber(s.b[i], s.b[i + 1], t), width = mixNumber(s.w[i], s.w[i + 1], t);
          const off = Math.abs(b - mid), radius = width / 2;
          const weight = lfStep(r.start - 55, r.start + 28, a) * (1 - lfStep(r.mouth - 18, r.mouth + 100, a));
          const bank = (1 - lfStep(radius * 0.54, radius + Math.max(32, width*.8), off)) * weight;
          if (!bank) continue;
          const bed = level + 5.2 * Math.tanh((off - radius) / Math.max(5, radius * 0.72));
          valley = Math.max(valley, Math.max(0, z - bed) * bank);
        }
        if (z < 0) { level = 0; type = 1; }
        flood(k, z - valley, level, type);
      });
      input.rivers = reaches.map((r: any): any => {
        const xy: any[] = [];
        for (let a = r.start; a < r.mouth; a += 16) xy.push(...basis.point(a, side(r, a)));
        xy.push(...basis.point(r.mouth, side(r, r.mouth)));
        const line = new LfLine(xy);
        return siteRiverPoints(line, (s: any): any => widthAt(r, basis.along(...line.at(s))));
      });
    } else if (id === "nat-reef") {
      const reefs = [...fine.coast?.reefs || []], sampleEvery = Math.max(4, Math.round(42 / cell));
      edited = true;
      visit(heading, (k: any, a: any, b: any, x: any, y: any) : any => {
        if (kind[k] !== 1) return;
        const fade = edgeFade(x, y);
        if (!fade) return;
        const u = a + 125 * distortion(a, b), v = b + 95 * distortion(b + 360, a);
        const center=.14*h*Math.sin(u/(h*.44))+.06*h*Math.sin(6*u/h);
        const cross=(v-center)/h;
        const seaShelf=bell((cross+.02)/.57)*(.82+.18*bell(u/(h*.79)));
        const passage=bell((u/h+.24+.15*cross)/.094);
        const outer=bell((cross-.23-.053*Math.sin(5*u/h))/.105)*(1-.88*passage);
        const inner=bell((cross+.26+.10*Math.sin(4*u/h))/.15)*(.62+.30*Math.sin(7*u/h+.45));
        const patch=clamp(.77+.32*noise(u/140,v/86)+.14*noise(u/54,v/47),.28,1.16);
        const cays=bell((cross-.04+.07*noise(u/330,v/266))/.12)*lfStep(.08,.59,noise(u/222,v/109));
        const shoal=clamp((outer+inner+.83*cays)*patch,0,1);
        const shelfDepth=48-30*seaShelf-17*shoal+4*noise(u/150,v/130);
        const z=mixNumber(dem[k],Math.max(dem[k],-Math.max(.6,shelfDepth)),fade);
        flood(k, z, 0, 1);
        if (k % n % sampleEvery === 0 && Math.floor(k / n) % sampleEvery === 0 && depth[k] < 19 && shoal > 0.51) {
          reefs.push(x, y, (11 + 13 * shoal) * fade);
        }
      });
      input._siteStyle={proto:id,heading};
      fine.coast = { ...fine.coast, reefs: Float32Array.from(reefs) };
    } else if (id === "nat-strait" || COAST_WORKS.has(id) || meta.roadPolicy === "water") {
      const strait = id === "nat-strait", waterWonder = meta.roadPolicy === "water";
      // Select from existing banks first, including inland water at waterborne wonders.
      let nativeBank = dry && (sea || waterWonder && (kind.includes(2) || kind.includes(3)));
      if (nativeBank && COAST_WORKS.has(id)) {
        // 独立小礁或仅占一角的海面都不足以容纳沿海工程。
        let seaSamples = 0, landSamples = 0;
        for (let k = 0; k < kind.length; k += 37) {
          if (kind[k] === 1) seaSamples++;
          if (kind[k] === 0) landSamples++;
        }
        nativeBank = Math.min(seaSamples, landSamples) >= .16 * kind.length / 37;
      }
      if (strait || !nativeBank) {
        edited = true;
        const angle = strait ? heading : natural?.seaHeading ?? heading;
        const throat = clamp(natural?.widthM / 2 || 100, h*.085, h*.18);
        if (strait) input._siteStyle={proto:id,heading,throat};
        visit(angle, (k: any, a: any, b: any, _x: any, _y: any) : any => {
          const u = a + 150 * distortion(a, b), v = b + 120 * distortion(b + 820, a);
          const bend = 105 * fbm(noise, v / 440, u / 640, 4) + 24 * noise(v / 135 + 7, u / 168);
          const headland = h*.27*lfStep(0,h*.74,Math.abs(u + (v>0?h*.11:-h*.08)));
          const bank = strait ? Math.abs(v + bend + h*.087*Math.sin(u/(h*.34))) - throat - headland : -u + bend + h*.09;
          const apron = strait ? 68 : id === "work-polder" ? 25 : 49;
          const coast = apron * Math.tanh(bank / 235) + 8 * ridged(u / 280, v / 210) * lfStep(22, 240, bank);
          // 海峡水道必须贯通画布两端直连外海，绝不套 edgeFade 封口！
          const transition = strait ? 0.92 : 1 - lfStep(h * 0.32, h * 1.16, -u) * Number(dry);
          const z = strait ? coast + lfStep(0,210,bank)*(39+25*noise(u/205,v/240)+28*bell((u/h+.21*Math.sign(v))/.27))
            : mixNumber(dem[k], coast, transition);
          flood(k, z, 0, 1);
        });
      }
    } else if (id === "work-causeway") {
      // 以实测两岸的方位展开湖颈。保留岸外起伏，给堤头和引道留出旱地。
      edited = true;
      input.rivers = [];
      const level = datum + Math.max(0, read(depth,0,0));
      visit(heading, (k: any,a: any,b: any,x: any,y: any) : any => {
        const bend = 42*Math.sin(b/153) + 22*noise(a/124,b/148);
        const beach = Math.abs(a-bend) - (h*.305 + 92*lfStep(20,530,Math.abs(b)) + 29*noise(x/161,y/107));
        const bank = 12*Math.tanh(beach/112) + lfStep(30,210,beach)*(6+4*noise(x/180,y/150));
        flood(k,level+bank,level,2);
      });
    } else if (RIVER_WORKS.has(id) || id === "nat-canyon" || id === "nat-waterfall" || id === "work-plank-road") {
      const plank = id === "work-plank-road";
      const width = clamp(meta.riverW || natural?.widthM || (id === "work-isthmus-canal" ? 93 : plank ? 66 : 64), 22, 250);
      const canal = CANAL_WORKS.has(id), nativeLine = nearRiver?.line;
      const river = nativeLine && (!canal || clippedSiteAxis(nativeLine, h)) ? nativeLine : null;
      const native = !!river;
      let line = river;
      // 若世界河流在画布内部起止（例如河流源头就在大峡谷画布正中！），自动沿两端切线叠加自然河曲延展至穿出画布边界，杜绝“半截死胡同热狗峡谷”！
      if (line && (id === "nat-canyon" || id === "nat-waterfall" || id === "work-dam" || plank)) {
        const P0 = line.P;
        const atBorder = (x: any, y: any) : any => Math.max(Math.abs(x), Math.abs(y)) >= h * 1.02;
        const startIn = !atBorder(P0[0], P0[1]);
        const endIn = !atBorder(P0[P0.length - 2], P0[P0.length - 1]);
        if (startIn || endIn) {
          const ext: any[] = [];
          const extendEnd = (x0: any, y0: any, dx: any, dy: any) : any => {
            const L = Math.hypot(dx, dy) || 1;
            const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
            const pts: any[] = [];
            for (let d = 28; d <= h * 1.85; d += 28) {
              const wig = (45 * fbm(noise, (x0 + ux * d) / 340, (y0 + uy * d) / 340, 3) + 22 * Math.sin(d / 240)) * lfStep(0, 180, d);
              const px = x0 + ux * d + nx * wig, py = y0 + uy * d + ny * wig;
              pts.push(px, py);
              if (Math.max(Math.abs(px), Math.abs(py)) > h * 1.48) break;
            }
            return pts;
          };
          if (startIn) {
            const pre = extendEnd(P0[0], P0[1], P0[0] - P0[2], P0[1] - P0[3]);
            for (let i = pre.length - 2; i >= 0; i -= 2) ext.push(pre[i], pre[i + 1]);
          }
          for (let i = 0; i < P0.length; i++) ext.push(P0[i]);
          if (endIn) {
            const nP = P0.length;
            const suf = extendEnd(P0[nP - 2], P0[nP - 1], P0[nP - 2] - P0[nP - 4], P0[nP - 1] - P0[nP - 3]);
            for (let i = 0; i < suf.length; i++) ext.push(suf[i]);
          }
          line = new LfLine(ext);
        }
      }
      if (!line) {
        const basis = siteBasis(id === "work-aqueduct" ? heading + Math.PI / 2 : heading);
        const pts: any[] = [];
        for (let a = -1.55 * h; a <= 1.55 * h + 20; a += 20) {
          pts.push(...basis.point(a, (plank ? 115 : 145) * fbm(noise, a / 440, 6.1, 4) + (plank ? 42 : 47) * Math.sin(a / 390)));
        }
        line = new LfLine(pts);
      }
      const center = line.near(0, 0, h * 0.83);
      const off = center?.s ?? line.length / 2;
      const centerPoint = line.at(off);
      if(id==="nat-canyon")input._canyonCenter=centerPoint.slice(0,2);
      if (id === "nat-waterfall") {
        const [x,y] = centerPoint;
        const back = line.at(off-76), front = line.at(off+76);
        input._waterfall = {x,y,heading: Math.atan2(front[1]-back[1],front[0]-back[0])};
      }
      const naturalLevel = read(dem, ...centerPoint) + Math.max(0, read(depth, ...centerPoint));
      const riverW = clamp(nearRiver?.width || width, 24, 230);
      const dam = id === "work-dam", pool = dam && (meta.now === "active" || meta.now === "decay");
      if (dam) {
        // 沿原有河道上游扩宽库区，原河曲和坝址共用一条中心线。
        const radiusAt = (s: any): any => riverW*(.5+(pool?1.22:0)*lfStep(32,210,off-s)*
          (1-lfStep(h*.52,h*.95,off-s)))*(1+.08*noise(s/132,7));
        const reach = Math.min(.78*h, riverW*2.2+100);
        visit(heading, (k: any, _a: any, _b: any, x: any, y: any) : any => {
          const q=line.near(x,y,reach);
          if (!q || kind[k]===1 || kind[k]===2) return;
          const radius=radiusAt(q.s), level=naturalLevel-.002*(q.s-off);
          const bed=level+8*Math.tanh((q.d-radius)/Math.max(10,radius*.29));
          if(q.d<=radius) flood(k,Math.min(bed,kind[k]?dem[k]:level),level,3);
          else if(!kind[k]) dem[k]=mixNumber(dem[k],bed,1-lfStep(radius,radius+72,q.d));
        });
        edited=true;
        const shaped=siteRiverPoints(line,(s: any): any=>2*radiusAt(s));
        input.rivers=[shaped,...input.rivers.filter((r: any): any=>r!==nearRiver?.river)];
      }
      const canyon = id === "nat-canyon", waterfall = id === "nat-waterfall";
      const widthAt = (s: number): number => riverW * (1 + 0.15 * noise((s - off) / 205, 9.1));
      if (!dam && (!native || canyon || waterfall || canal || plank)) {
        edited = true;
        const reach = canyon || waterfall ? h * 1.45 : plank ? h * 0.95 : Math.min(h * 0.66, Math.max(riverW * 2.6, 230));
        const drop = clamp(natural?.reliefM || (plank ? 155 : 130), 65, 260);
        const fallsFrame = waterfall && siteBasis(input._waterfall.heading);
        if (waterfall) input._siteStyle = {proto:id, baseZ:naturalLevel, heading:input._waterfall.heading, relief:drop};
        if (plank) input._siteStyle = {proto:id, baseZ:naturalLevel};
        if (canyon) input._siteStyle = { proto: "nat-canyon", baseZ: naturalLevel, relief: drop, heading };
        if (plank) input._plankRiver = { line, off, widthAt, riverW };
        visit(heading, (k, _a, _b, x, y) => {
          if (kind[k] === 1 || kind[k] === 2) return;
          const q = line.near(x, y, reach);
          if (!q && !canyon && !waterfall) return;
          const bankWiggle = 1 + 0.13 * fbm(noise, x / 128, y / 145, 3);
          if (canyon) {
            // 真正的大峡谷：以周边世界高原为基准向下深切河谷（-0.72*drop），
            // 两岸峡谷肩部温和抬升并向远离河道处平滑回归世界高原，彻底消除方形台座硬边。
            const qFull = q || line.near(x, y, h * 2.8);
            const dist = qFull ? qFull.d : h * 1.5;
            const bank = (qFull ? widthAt(qFull.s) : riverW) * 0.5 * bankWiggle;
            const wallSpan = Math.max(155, Math.min(265, riverW * 2.2));
            const joint = .42 - Math.abs(noise((_a + .46 * _b) / 106, (_b - .24 * _a) / 183));
            const rawDist = dist + 32 * fbm(noise, x / 154, y / 175, 3) + 26 * joint;
            const norm = clamp((rawDist - bank * 0.95) / wallSpan, 0, 1);
            // Hard beds weather at different rates. Recess the softer upper
            // wall into the plateau where side valleys meet the river.
            const slip = noise(_a / 275 + 4, _b / 287);
            const sideGully = Math.max(0, 1 - Math.abs(.38 * joint + slip) * 4.7);
            const stepped = .41 * norm + .22 * lfStep(.16, .32, norm + .093 * joint)
                          + .37 * lfStep(.48, .79, norm + .095 * slip - .14 * sideGully);
            const canyonDepth = Math.min(drop * 0.72, Math.max(48, naturalLevel - 14));
            const rimLift = drop * 0.28 * bell((rawDist - bank - wallSpan * 1.15) / (h * 0.42)) * edgeFade(x, y);
            const level = naturalLevel - canyonDepth - (qFull ? (qFull.s - off) * 0.0012 : 0);
            const bed = level + 4.8 * Math.tanh((dist - bank) / Math.max(8, bank * 0.45));
            const shoulders = 14 + 28 * joint + 12 * ridged(x / 230, y / 230) - 36 * sideGully;
            const wallRise = (canyonDepth + rimLift) * stepped + shoulders * lfStep(.18, .75, norm) * edgeFade(x, y);
            const plateauOuter = lfStep(wallSpan * 0.9, wallSpan * 2.2, rawDist - bank);
            const zCanyon = dist <= bank * 1.15 ? bed : level + 5.2 + wallRise;
            const z = dist <= bank * 1.15 ? bed : mixNumber(zCanyon, dem[k] + rimLift * 0.75, plateauOuter * 0.78);
            if (dist <= bank + cell * 0.8) flood(k, Math.min(z, bed), level, 3);
            else {
              dem[k] = Math.max(level + 1.5, z);
              if (kind[k] === 3) { kind[k] = 0; depth[k] = 0; waterChanged = true; }
            }
            return;
          }
          if (waterfall) {
            if (!q) return;
            // 用连续的局部轴计算落差，弯道两侧的最近河段切换不会产生尖刺。
            const along=fallsFrame.along(x-centerPoint[0],y-centerPoint[1]);
            const cross=fallsFrame.cross(x-centerPoint[0],y-centerPoint[1]);
            const lip=-16*bell(cross/79)+6*Math.sin(cross/36)+3*Math.sin(cross/17);
            const position=along-lip;
            const bank=(riverW*.5+Math.max(0,108-riverW*.5)*bell(along/212))*
              (1+.052*fbm(noise,x/118,y/126,3)) + 29*bell((along-72)/106);
            const shoulder=Math.max(0,q.d-bank), distance=lfStep(0,225,shoulder);
            const shelter=1-lfStep(45,Math.max(550,h*.64)+94*noise(x/355,y/298),shoulder);
            if(!shelter) return;
            const shelf=position+distance*(84*noise(x/345,y/380)+26*noise(x/133,y/137));
            const upper=1-lfStep(-12-distance*105,48+distance*128,shelf);
            const shift=drop*(upper-.43)*(1-lfStep(.42*h,1.45*h,Math.abs(along)));
            const level=naturalLevel-along*.002+shift;
            const bed=level+(7+riverW*.018)*Math.tanh((q.d-bank)/Math.max(9,bank*.29));
            const bluff=(33+16*noise(x/151,y/123))*lfStep(0,60,shoulder)*bell((shelf-51)/193);
            const plain=dem[k]+(shift+bluff)*shelter;
            const z=mixNumber(plain,bed,1-lfStep(0,49,shoulder));
            if(q.d<=bank+cell || kind[k]===3 && shoulder<64) flood(k,z,level,3);
            else dem[k]=z;
            return;
          }
          if (plank) {
            // 绝壁栈道：北岸（side < 0）陡起 140~185m 裸岩绝壁，南岸（side > 0）深切峡谷急流与对岸山坡，北岸崖脚留出自然栈道贴崖高差带！
            const bank = widthAt(q.s) * 0.5 * bankWiggle;
            const side = q.side; // -1 北岸绝壁侧, +1 南岸峡谷侧
            const wallStart = bank + 12;
            const rockDetail = 18 * ridged(x / 145, y / 165) + 7 * fbm(noise, x / 72, y / 72, 3);
            const cliffH = side < 0
              ? drop * 1.05 * lfStep(wallStart, wallStart + 115, q.d) + rockDetail * lfStep(wallStart, wallStart + 80, q.d)
              : drop * 0.58 * lfStep(bank + 26, bank + 240, q.d) + rockDetail * 0.65 * lfStep(bank + 26, bank + 160, q.d);
            // 在北岸栈道轴线（q.d ≈ bank + 18m）轻微修出一道贴崖狭窄挑台，便于木栈道顺滑贴壁！
            const ledgeMask = side < 0 ? bell((q.d - (bank + 18)) / 14) : 0;
            const level = naturalLevel - (q.s - off) * 0.0012;
            const bed = level + 6.0 * Math.tanh((q.d - bank) / Math.max(7, bank * 0.45));
            const baseZ = mixNumber(dem[k], level + 4 + cliffH, 0.82);
            const z = mixNumber(baseZ, level + 22, ledgeMask * 0.55);
            if (q.d <= bank + cell * 0.6) flood(k, Math.min(z, bed), level, 3);
            else {
              dem[k] = Math.max(level + 2, z);
              if (kind[k] === 3) { kind[k] = 0; depth[k] = 0; waterChanged = true; }
            }
            return;
          }
          const s = q.s - off;
          const bank = widthAt(q.s) * 0.5 * bankWiggle;
          if (native && !canal) return;
          const level = naturalLevel - s * 0.001;
          const bed = level + (5.7 + riverW * 0.017) * Math.tanh((q.d - bank) / Math.max(9, bank * 0.55));
          const influence = (1 - lfStep(bank, bank + Math.max(75, riverW * 0.98), q.d));
          if (influence <= 0) return;
          const z = mixNumber(dem[k], bed, influence);
          if (kind[k] === 3) flood(k, Math.min(dem[k], z), Math.max(level, dem[k] + depth[k]), 3);
          else if (q.d <= bank + cell) flood(k, z, level, 3);
          else dem[k] = z;
        });
        if (!native || canal || canyon || waterfall || plank) {
          const shaped = siteRiverPoints(line, widthAt);
          if (canyon || waterfall || plank) {
            // 大峡谷与绝壁栈道仅保留贯穿峡谷的主河道，清除画布角落擦边无关杂河
            input.rivers = [shaped];
          } else {
            if (native || canal) input.rivers = input.rivers.filter((r: any): any => r.pts.length !== shaped.pts.length ||
              r.pts[0] !== shaped.pts[0] || r.pts[1] !== shaped.pts[1]);
            input.rivers.unshift(shaped);
          }
        }
      }
    } else if (id === "nat-forest" && natural?.isIce) {
      edited=true;
      input._siteStyle={proto:"nat-glacier",heading,baseZ:datum};
      visit(heading,(k: any,a: any,b: any,x: any,y: any): any =>{
        if(kind[k]===1) return;
        const {ice,margin,fissure,fall}=glacierSection(a,b,h);
        // Ice occupies inland hollows in this cirque. Change the water mask and
        // depth together so the shoreline and ripple passes see the same surface.
        if(kind[k]!==0) {kind[k]=0; waterChanged=true;}
        depth[k]=-1000;
        const u=a/h, v=b/h;
        const trough=34-92*u+22*(1-lfStep(-.23,-.04,u));
        // The valley is cut into separate summits and cirque headwalls. Outside
        // the ice margin the high ground continues into the surrounding range.
        const lobe=(cx: any,cy: any,rx: any,ry: any): any =>bell(Math.hypot((u-cx)/rx,(v-cy)/ry));
        const mountains=217*lobe(-.53,-.46,.38,.33)+168*lobe(-.11,.49,.36,.32)+
          154*lobe(.43,-.39,.42,.26)+128*lobe(-.68,.53,.46,.27)+86*lobe(.56,.32,.32,.28);
        const ridge=1-Math.abs(noise(a/186+2,b/136));
        const outside=dem[k]+mountains*(.79+.21*ridge)+19*lobe(-.34,0,.8,.8);
        const crown=ice*(16-6*Math.min(1,margin)) + 5*fall-3.4*fissure;
        const valley=1-lfStep(.87,1.86,margin);
        dem[k]=mixNumber(dem[k],mixNumber(outside,datum+trough+crown,valley),edgeFade(x,y));
      });
    } else if (id === "city-oasis") {
      // 同一泉系朝世界地图上绿洲的方位展开，先改水体和坡面，再计算道路与可建地。
      edited=true;
      const r=clamp(Math.sqrt(input.city.population)*4,94,235);
      const off=1.73*r, H=siteBasis(heading);
      const [x,y]=H.point(off,0);
      const level=read(dem,x,y)-3;
      input.spring={x,y,r,heading,name:input.city.oasis.name};
      input._siteStyle={proto:"nat-oasis",baseZ:level};
      visit(heading,(k: any,a: any,b: any,X: any,Y: any): any =>{
        if(kind[k]===1 || kind[k]===3)return;
        const u=(a-off)/r,v=b/r;
        if(Math.abs(u)>3.3 || Math.abs(v)>4.5)return;
        const edge=Math.hypot((u+.14*Math.sin(2*v)+.09*noise(X/54,Y/63))/.73,
          (v+.16*noise(Y/100,X/87))/1.53) - 1;
        // 泉池的两条引水沟绕向绿洲外围，居民区与果园共用水源。
        const lateral=Math.abs(v)-1.46-.23*Math.sin(2*u);
        const channel=Math.hypot(Math.max(0,-2.14-u,u),lateral)*r-3.4;
        const margin=Math.min(edge*r,channel);
        const z=level+clamp(margin*.109,-5,5)+noise(X/86,Y/94)*lfStep(5,48,margin)*1.8;
        const fade=1-lfStep(r*.94,r*1.62,margin);
        if (fade>0) flood(k,mixNumber(dem[k],z,fade),level,2);
      });
      input.wonderCitySeat=[0,0];
    } else if (id === "nat-oasis") {
      edited = true;
      input._siteStyle = {proto:id,baseZ:datum,heading};
      visit(heading, (k: any,a: any,b: any,x: any,y: any) : any => {
        if(kind[k] === 1) return;
        const u = a + 45*distortion(a,b), v = b+32*distortion(b+601,a);
        const spine = 70*Math.sin(u/(h*.21)) + 36*noise(u/140,2.9);
        const radius = Math.hypot(u/(h*.57),(v-spine)/(h*(.145+.038*Math.cos(4*u/h))));
        const drift = v/64+u/182+2.5*noise(a/540,b/370);
        const dunes = (18+11*noise(u/470,v/410))*Math.pow(.5+.5*Math.cos(drift+.45*Math.sin(drift)),2)
          + 7*bell((v/h-.46-.19*noise(a/670,11))/.15);
        const shore = 12*Math.tanh((radius-1)*1.4)+2.8*noise(u/98,v/70);
        const z = mixNumber(datum-6+shore, dem[k]+dunes, lfStep(1.06,2.65,radius));
        if(radius < 2.65) flood(k,z,datum-6,2);
        else if(!kind[k]) dem[k] += dunes*edgeFade(x,y);
      });
    } else if (id === "nat-summit" || id === "nat-volcano" || id === "nat-mesa" || id === "nat-rift") {
      edited = true;
      const lift = clamp((natural.reliefM || 260) * 1.05, 260, 480);
      const random = rng(seed), azimuth = heading + random.range(-1.2, 1.2);
      // Join seeded heights by planes. Oblique joints keep a long, hard edge
      // where smooth noise would turn every folded slope into a rounded mound.
      const rock = (x: number, y: number): number => {
        const u=x+.43*y, i=Math.floor(u), j=Math.floor(y), a=u-i, b=y-j;
        const east=noise(i+1,j), north=noise(i,j+1);
        return a+b<1 ? noise(i,j)*(1-a-b)+east*a+north*b
          : noise(i+1,j+1)*(a+b-1)+east*(1-b)+north*(1-a);
      };
      if (id === "nat-volcano") {
        const craterR = h * random.range(.114, .175), rimR = craterR * 1.22;
        const height = lift * random.range(1.02, 1.44), slope = random.range(1.08, 1.86);
        const spread = random.range(.78, 1.12), breach = random.range(-Math.PI, Math.PI);
        const flutes = 7 + random.int(8), shear = random.range(-.8,.8);
        const satellites = Array.from({length: 1 + random.int(3)}, (_, j) => {
          const theta = breach + 2.4 * j + random.range(-.55,.55), d = h * random.range(.44,.68);
          return { x:d*Math.cos(theta), y:d*Math.sin(theta), r:h*random.range(.13,.27), z:height*random.range(.21,.46) };
        });
        // Store the surveyed distance to the broken rim, so the hot vent and basalt follow the same caldera.
        const vent = new Float32Array(n*n).fill(2);
        let peakZ = datum;
        visit(azimuth, (k,a,b,x,y) => {
          if (kind[k]) return;
          const warp = lfStep(0, h*.57, Math.hypot(a,b));
          const u = a + (29+92*warp)*distortion(a,b), v = b/spread + (24+89*warp)*distortion(b+720,a-290);
          const r = Math.hypot(u,v), ang = Math.atan2(v,u);
          const rise = Math.max(0, 1-r/(h*.93));
          const wave = noise(u/166+4,v/151) + .35*noise(u/62,v/66);
          const ray=ang+shear*r/h+.038*wave;
          const seam=Math.abs(rock(flutes*.39*Math.cos(ray)+3,flutes*.39*Math.sin(ray)));
          const trench=Math.max(0,.79-seam*1.93);
          const flank = lfStep(rimR, rimR+135, r) * (1-lfStep(h*.54,h*.87,r));
          const base = (68+54*ridged(u/340,v/240))*bell((v+135*noise(u/424,3))/(h*.52));
          let shoulders = 0;
          for (const p of satellites) shoulders += p.z * bell(Math.hypot(u-p.x, v-p.y)/p.r);
          const cone = height * rise**slope + (29*wave - 32*trench)*flank;
          const rim = r/(rimR*(1+.14*noise(u/128,v/95)+.07*noise(u/50+6,v/55)));
          vent[k] = rim;
          const cut = lfStep(.65,.99,Math.cos(ang-breach));
          const lip = (91+26*wave-113*cut)*bell((rim-1)/.27);
          const hollow = height*.34*(1-lfStep(.42,.98,rim));
          const crust = 21*(.38-Math.abs(rock(u/104,v/89)))+6*rock((u-v)/61,(v+.44*u)/59);
          const tongue = bell((Math.sin(ang-breach)+.13*wave)/.29)*Math.max(0,Math.cos(ang-breach));
          const z = base+shoulders+cone+lip-hollow+crust+height*.13*flank*tongue;
          const floor = datum+height*.54+3*noise(a/38,b/45);
          const relief = mixNumber(floor, dem[k]+z, lfStep(.28,.53,rim));
          dem[k] = mixNumber(dem[k], relief, edgeFade(x,y)*lfStep(0,78,fine.wd[k]));
          peakZ = Math.max(peakZ,dem[k]);
        });
        input._siteStyle = {proto:id, baseZ:datum, peakZ, rimR, vent, heading:azimuth, breach, height};
      } else if (id === "nat-summit") {
        // A folded main divide with secondary peaks across saddles. Spurs leave actual points on the divide.
        type Peak = {x:number; y:number; z:number};
        const ridges: {from:Peak; dx:number; dy:number; dz:number; length:number}[] = [];
        function link(from:Peak, x:number, y:number, z:number): Peak {
          const dx=x-from.x, dy=y-from.y, length=Math.hypot(dx,dy);
          ridges.push({from,dx:dx/length,dy:dy/length,dz:z-from.z,length});
          return {x,y,z};
        }
        const top = {x:random.range(-.1,.1), y:random.range(-.1,.1), z:1.31};
        for (const side of [-1,1]) {
          const saddle = link(top, side*random.range(.14,.26), random.range(-.16,.16), random.range(.35,.51));
          const peak = link(saddle, side*random.range(.31,.52), random.range(-.25,.25), random.range(.92,1.12));
          link(peak,side*random.range(.67,.85),peak.y+random.range(-.24,.24),.13);
          for (const sign of [-1,1]) {
            if (random.chance(.16)) continue;
            const p = random.chance(.52) ? peak : saddle;
            const shoulder = link(p,p.x+random.range(-.11,.11),p.y+sign*random.range(.14,.24),p.z*random.range(.55,.84));
            link(shoulder,shoulder.x+random.range(-.17,.17),shoulder.y+sign*random.range(.14,.3),.08);
          }
        }
        for (const sign of [-1,1]) {
          const shoulder = link(top,top.x+random.range(-.13,.13),sign*random.range(.18,.32),random.range(.38,.74));
          link(shoulder,shoulder.x+random.range(-.22,.22),sign*random.range(.48,.75),.16);
        }
        const width = random.range(.96,1.13), scale = lift*random.range(1.01,1.31);
        visit(azimuth,(k,a,b) => {
          if (kind[k]) return;
          const u = a/h+.071*distortion(a,b)+.022*rock(a/117,b/138);
          const v = b/h+.079*distortion(b+377,a)+.025*rock(a/143+3,b/113);
          let crest = 0;
          for (const arm of ridges) {
            const du = u-arm.from.x, dv = v-arm.from.y;
            const along = du*arm.dx+dv*arm.dy, t = clamp(along/arm.length,0,1);
            const over = Math.max(0,-along,along-arm.length);
            const across = Math.abs(du*arm.dy-dv*arm.dx);
            const off = Math.max(across+.37*over,over+.31*across);
            const z = arm.from.z+t*arm.dz, spine = z*Math.max(0,1-off/(width*(.236+.184*z)))**1.46;
            const blend = Math.max(0,.066-Math.abs(spine-crest));
            crest = Math.max(crest,spine)+blend*blend/.264;
          }
          const foothills = .19*bell(Math.hypot(u/.9,v/.65));
          const ribs = .41-Math.abs(rock(a/158+u,b/103+v));
          // A sharp intersection of three faces above the main divide, with
          // two glacial bowls hollowing the flanks between its spurs.
          const dx = u-top.x, dy = v-top.y;
          const horn = Math.max(0,1-Math.max(5*dx-3*dy,-6*dx-4*dy,7*dy+dx));
          const bowl = bell((dx+.21)/.11)*bell((dy-.26)/.19)
                     + bell((dx-.24)/.13)*bell((dy+.23)/.18);
          const ledge = .37-Math.abs(rock((a-.47*b)/94+v,b/168+u));
          const folds = 22*noise(a/210,b/175)+47*ribs+24*ledge+11*rock(a/59,b/61);
          const margin = 1-lfStep(.63,1,Math.hypot(a,b)/h);
          dem[k] += (scale*(crest+foothills+.15*horn-.16*bowl)+folds*(.46+crest))*lfStep(0,78,fine.wd[k])*margin;
        });
        // Snow fills small hollows. Match the scale of the regional slopes without
        // rounding the whole divide or moving the water line.
        let snow: Float32Array = dem;
        for (let stride=1; stride*cell<=25; stride*=2) snow = blur(snow,n,stride);
        let peakZ = datum;
        for (let k = 0; k < dem.length; k++) if (!kind[k]) {
          const fade = edgeFade((k%n)*cell-h,Math.floor(k/n)*cell-h);
          const fill = snow[k]>dem[k] ? .71-.55*lfStep(.18,.89,(dem[k]-datum)/scale) : .087;
          dem[k] += fill * (snow[k] - dem[k]) * fade * lfStep(18,80,fine.wd[k]);
          peakZ = Math.max(peakZ,dem[k]);
        }
        input._siteStyle = {proto:id,baseZ:datum,peakZ,heading:azimuth};
      } else if (id === "nat-mesa") {
        const topElev = clamp(lift*random.range(.75,1.08),205,350);
        const rx = random.range(.41,.62), ry = random.range(.26,.46), shape = random.range(2.2,4.7);
        const skew = random.range(-.35,.35), tilt = random.range(-18,18);
        const cuts = Array.from({length: 3+random.int(4)}, (_,i) => ({
          x:random.range(-.85,.85)*rx, sign:i%2 ? 1 : -1, width:random.range(.034,.12), depth:random.range(.1,.48)
        }));
        const buttes = Array.from({length: 1+random.int(3)}, (_,i) => {
          const t = 2.4*i+azimuth*2+random.range(-.65,.65);
          return {x:(rx+.21)*Math.cos(t), y:(ry+.23)*Math.sin(t), rx:random.range(.054,.123),
            ry:random.range(.06,.16), scale:random.range(.36,.86)};
        });
        // Overlapping talus aprons meet at the higher surface, even when the butte is lower.
        function benchHeight(edge:number, ledge:number, relief:number, base:number, top:number): number {
          const bench = .18*lfStep(-.1,-.064,edge+ledge);
          const mantle = .29*lfStep(-.24,.02,edge), wall = .41*lfStep(-.034,.008,edge);
          const cap = .12*lfStep(.008,.02,edge);
          return mixNumber(base+relief*(mantle+bench+wall+cap),top+relief,lfStep(.012,.074,edge));
        }
        visit(azimuth, (k,a,b,x,y) => {
          if (kind[k]) return;
          const u = a/h+.087*distortion(a,b), v = b/h+.105*distortion(b+431,a)-skew*u;
          let edge = 1-(Math.abs(u/rx)**shape+Math.abs(v/ry)**shape)**(1/shape);
          for (const q of cuts) edge -= q.depth*bell((u-q.x)/q.width)*lfStep(0,.72,q.sign*v/ry);
          const cracks = rock(a/61,b/84)+.33*rock((b-a)/43,a/38);
          const joint = .031*rock(a/117,b/131)+.009*cracks;
          const ledge = .019*noise(a/146,b/127);
          const wash = bell((v-.09*Math.sin(5*u)-.05*Math.sin(13*u))/.037);
          const top = datum+tilt*u+7*noise(a/107,b/121)+2*cracks-9*wash;
          let z = benchHeight(edge*ry+joint,ledge,topElev,dem[k],top);
          for (const q of buttes) {
            const lip = (1-Math.hypot((u-q.x)/q.rx,(v-q.y)/q.ry))*.105+joint;
            if (lip>-.24) z = Math.max(z,benchHeight(lip,ledge,topElev*q.scale,dem[k],top));
          }
          dem[k] = mixNumber(dem[k],z,edgeFade(x,y)*lfStep(0,65,fine.wd[k]));
        });
        input._siteStyle = {proto:id,baseZ:datum,topZ:datum+topElev,heading:azimuth,skew};
      } else {
        visit(heading,(k,a,b,x,y)=>{
          if(kind[k])return;
          const u=a/h,phase=noise(5,9),axis=h*(.085*Math.sin(3.7*u+phase)+.055*Math.sin(6*u));
          const v=(b-axis)/h;
          const gully=bell((u+.28+.44*v)/.14)+.7*bell((u-.53-.32*v)/.11);
          const spur=rock((a+.24*b)/142,b/257)+.31*rock(a/61,(b-a)/98);
          const left=-.17-.08*Math.sin(4*u+.2)-.11*gully+.048*spur;
          const right=.23+.07*Math.cos(3*u-1)+.13*gully+.032*spur;
          const foot=.63*lfStep(-.085,-.016,v-left)+.37*lfStep(-.03,.115,v-left-.027*spur);
          const low=foot*(1-.38*lfStep(-.117,.072,v-right)-.62*lfStep(.064,.182,v-right+.032*spur));
          const toe=(24+12*noise(a/145,b/170))*bell((v-right+.06)/.21);
          const wall=bell((v-left)/.132)+bell((v-right-.09)/.154);
          dem[k]+=(-lift*.56*low+toe+18*noise(a/270,b/220)+26*spur*wall)*lfStep(0,82,fine.wd[k])*edgeFade(x,y);
        });
        input._siteStyle = { proto: "nat-rift", baseZ: datum, relief: lift, heading, phase:noise(5,9) };
      }
    } else if (id === "work-tunnel" || RIDGE_WORKS.has(id)) {
      const tunnel = id === "work-tunnel", ang = acrossFrame(heading), basis = siteBasis(ang);
      const z = (a: any, b: any) : any => read(dem, ...basis.point(a, b));
      const relief = tunnel
        ? z(0, 0) - Math.max(z(-h * 0.62, 0), z(h * 0.62, 0))
        : (z(-h * 0.43, 0) + z(h * 0.43, 0) - z(0, -h * 0.6) - z(0, h * 0.6)) / 2;
      if (relief < (tunnel ? 78 : 47)) drySculpt(ang, (u: any, v: any) : any => {
        const facets = ridged(u / 230, v / 201);
        if (tunnel) {
          const thrust = bell(u / (h * 0.34)) * bell(v / (h * 0.71));
          const north = bell((u - 61) / (h * 0.28)) * bell((v + h * 0.44) / (h * 0.23));
          const south = bell((u + 84) / (h * 0.31)) * bell((v - h * 0.43) / (h * 0.25));
          return (108 + 27 * facets) * thrust + 80 * north + 94 * south;
        }
        const west = bell((u + h * 0.42) / (h * 0.36)) * bell((v + h * 0.045) / (h * 0.28));
        const east = bell((u - h * 0.38) / (h * 0.38)) * bell((v - h * 0.08) / (h * 0.3));
        const spur = bell((u - h * 0.59) / (h * 0.28)) * bell((v + h * 0.19) / (h * 0.22));
        return 29 * bell(v / (h * 0.33)) + (63 + 15 * facets) * west + 66 * east + 21 * spur;
      }, clamp(1 - relief / 230, 0.62, 1.1));
    } else if (id === "work-terraces") {
      // 地形较平时补足延伸到画幅以外的起伏山脊与支沟。原有山地、水面、溪岸仍决定坡向。
      const relief = Math.abs(read(dem,0,740)-read(dem,0,-740))+Math.abs(read(dem,740,0)-read(dem,-740,0));
      drySculpt(heading,(u: any,v: any): any =>{
        const valley=v+.24*u+166*noise(u/590+2,v/920)+155*Math.sin(u/470+1.5);
        const folds=34*noise(u/515,v/630)+14*noise(u/240+7,v/380);
        const spur=29*noise((u+.38*v)/225,v/850)*bell((valley-20)/850);
        return 74*Math.tanh((220-valley)/610)+folds+spur+80;
      },clamp(1-relief/380,.10,1));
    } else if (id === "work-marsh-drain") {
      drySculpt(heading, (u: any,v: any) : any => -3*(.7+noise(u/230,v/215))*bell(u/630)*bell(v/440));
    } else if (id === "palace-rock" || ["sanc-cliff", "sanc-grotto", "tomb-rockcut", "monu-buddha", "monu-relief"].includes(id)) {
      drySculpt(0, (u: any, v: any) : any => {
        if (id === "palace-rock") return 106 * (1 - lfStep(91, 159, Math.hypot(u * 0.83, v * 1.25))) * (1 + 0.15 * ridged(u / 115, v / 158));
        return (112 + 28 * ridged(u / 170, v / 200)) * bell(u / (h * 0.67)) * bell((v + 185) / 227) *
          (1 - lfStep(-135, -41, v + 39 * noise(u / 178, v / 158)));
      });
    }
    if (!edited) {
      // 巨林等保留原始高程的胜景也按实测水系处理，不能沿用城图的边界出水口。
      if (input.city.naturalSite) recomputeSiteHydro(input,meta);
      return;
    }
    if (waterChanged) siteWaterDistances(fine);
    // 三角洲已有连续的分汊、潮滩与河床，再套用海岸侵蚀会在河口形成断坎。
    if (id !== "nat-delta" && !fine.strata && !sea && fine.kind.includes(1) && fine.kind.includes(0)) {
      const level = fine.depth.map((d: any, k: any) : any => kind[k] ? d + dem[k] : -1e9);
      fine.coast = dressCoast(input, { nf: n, cf: cell, dem, kind, level }, [], seed, 0, input.landform.rough) || fine.coast;
      for (let k = 0; k < dem.length; k++) if (level[k] > -1e8 || kind[k]) {
        depth[k] = level[k] - dem[k];
        if (depth[k] <= 0) kind[k] = 0;
      }
      siteWaterDistances(fine);
    }
    const f = input.frame;
    input.wetland = input.wetland.slice();
    input.freshLake = input.freshLake.slice();
    for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) {
      const x = i * f.cell - h, y = j * f.cell - h, k = j * f.n + i;
      const q = Math.round(j * f.cell / cell) * n + Math.round(i * f.cell / cell);
      input.elevation[k] = read(dem, x, y);
      input.land[k] = fine.wd[q];
      input.waterKind[k] = kind[q];
      if ((id === "nat-sinkholes" || id === "nat-travertine" || id === "magic-skywater" || id === "nat-oasis" || id === "city-oasis" || id === "magic-spring" || id === "magic-isle") && kind[q] === 2) input.freshLake[k] = 1;
      if (input._siteStyle?.proto === "nat-glacier") input.freshLake[k]=0;
      if (kind[q] || input._siteStyle?.proto === "nat-glacier") input.wetland[k] = 0;
      else if (id === "nat-delta" || id === "nat-mangrove" || id === "work-marsh-drain") {
        const moisture = (1 - lfStep(18, 135, fine.wd[q])) * (0.58 + 0.38 * noise(x / 113, y / 141));
        input.wetland[k] = Math.max(input.wetland[k], moisture);
      }
    }
    // 关键物理铁律：高程/水体雕刻后，必须按最终真实高程场重算严格遵循重力的溪流水文（杜绝水往高山流、溪穿 200m 绝壁顶！）
    recomputeSiteHydro(input, meta);
  }
  function recomputeSiteHydro(input: any, meta: any): void {
    const f = input.frame, n = f.n, N = n * n, cell = f.cell, half = f.half;
    const fine = input.fine, nf = fine.nf, cfx = fine.cf, NF = nf * nf;
    const E = input.elevation, wk = input.waterKind;
    const id = meta?.proto || "";
    // 坝区按实际河网和蓄水范围布水，微型取景窗口的边缘不构成上游汇水区。
    // 地下暗河与海底按所属层布水，不能从地表降水再生成穿过码头的支溪。
    const noCreeks = !!input.city.deep || !!input.fine.strata || hasLockReach(meta) || id === "work-dam" || id === "nat-reef" || id === "nat-delta" ||
        id === "magic-ember" || id === "magic-frost" || id === "nat-waterfall" || id === "magic-fall" ||
        input._siteStyle?.proto === "nat-glacier" ||
        (input.city.naturalSite && !input.rivers.length);
    if (noCreeks) {
      input.hydro = { creeks: [], creekTips: [] };
      fine.cd = new Float32Array(NF).fill(1e6);
      return;
    }
    // 1. Priority-Flood：从所有水体格与画布四边界向内灌水填平微洼坑，同时生成 100% 无环、严格顺重力下泄的 D8 汇水树 rec[]！
    const heap = lfHeap(N * 2 + 64);
    const vis = new Uint8Array(N), filled = new Float32Array(N), rec = new Int32Array(N).fill(-1);
    const order = new Int32Array(N);
    let ordLen = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const isEdge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
      if (wk[k] > 0 || isEdge) {
        vis[k] = 1;
        filled[k] = E[k];
        heap.push(k, E[k]);
      }
    }
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (heap.size()) {
      const k = heap.pop();
      order[ordLen++] = k;
      const i = k % n, j = (k / n) | 0, zk = filled[k];
      for (let d = 0; d < 8; d++) {
        const ii = i + DI[d], jj = j + DJ[d];
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const q = jj * n + ii;
        if (vis[q]) continue;
        vis[q] = 1;
        rec[q] = k;
        filled[q] = Math.max(E[q], zk + 0.02);
        heap.push(q, filled[q]);
      }
    }
    // 2. 沿拓扑逆序（高 -> 低）累加真实汇水面积（排除火山口内部闭合洼地）
    const acc = new Float64Array(N);
    for (let k = 0; k < N; k++) acc[k] = wk[k] > 0 ? 0 : cell * cell;
    for (let t = ordLen - 1; t >= 0; t--) {
      const k = order[t], r = rec[k];
      if (r >= 0 && wk[k] === 0) acc[r] += acc[k];
    }
    // 3. 筛选真实山谷汇水溪流（水永远严格从高向低流动，绝不爬山、绝不穿火山口/绝壁顶！）
    const pr = input.climate ? input.climate.precipMm : 760;
    const dryFac = clamp(760 / Math.max(120, pr), 0.7, 3.2) * (pr < 300 ? 2.4 : 1);
    const areaThr = (22e4 + 14e4 * dryFac) * Math.max(0.55, (half / 1200) ** 1.4);
    const maxCreeks = pr < 220 ? 1 : clamp(Math.round(4 / Math.sqrt(dryFac)), 1, 4);
    const isFineWater = (x: any, y: any) : any => {
      const ii = Math.round((x + half) / cfx), jj = Math.round((y + half) / cfx);
      if (ii < 0 || jj < 0 || ii >= nf || jj >= nf) return false;
      return fine.kind[jj * nf + ii] > 0;
    };
    const fineDemAt = (x: any, y: any) : any => {
      const u = clamp((x + half) / cfx, 0, nf - 1.001), v = clamp((y + half) / cfx, 0, nf - 1.001);
      const ii = u | 0, jj = v | 0, tx = u - ii, ty = v - jj, q = jj * nf + ii;
      return (fine.dem[q] * (1 - tx) + fine.dem[q + 1] * tx) * (1 - ty) + (fine.dem[q + nf] * (1 - tx) + fine.dem[q + nf + 1] * tx) * ty;
    };
    // 从河湖汇入口沿汇水树逆向追踪主干。
    const outlets: any[] = [];
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i, r = rec[k];
      if (wk[k] > 0 || r < 0 || acc[k] < areaThr) continue;
      // 计算窗口的边界不是受纳水体。溪流只从真实汇入口反向追溯。
      if (wk[r] > 0) outlets.push({ k, score: acc[k] });
    }
    outlets.sort((a: any, b: any) : any => b.score - a.score);
    // 构建每个格的最大上游输入格（主干逆向指针），便于从谷口回溯完整主干溪流
    const bestUp = new Int32Array(N).fill(-1);
    for (let k = 0; k < N; k++) {
      const r = rec[k];
      if (r >= 0 && wk[k] === 0) {
        if (bestUp[r] < 0 || acc[k] > acc[bestUp[r]]) bestUp[r] = k;
      }
    }
    const used = new Uint8Array(N), creekOut: any[] = [], creekTips: any[] = [];
    const minUpArea = areaThr * 0.14;
    const style = input._siteStyle || null;
    for (const { k: mouthK } of outlets) {
      if (creekOut.length >= maxCreeks) break;
      if (used[mouthK]) continue;
      const mx = (mouthK % n) * cell - half, my = ((mouthK / n) | 0) * cell - half;
      if (creekOut.some((cr: any): any => Math.hypot(cr[cr.length - 3] - mx, cr[cr.length - 2] - my) < half * 0.34)) continue;
      // 向上游回溯真实下坡主干（遇火山口填坑区、高崖绝顶或汇水不足即自然止步为泉源！）
      const rev = [rec[mouthK], mouthK];
      let cur = mouthK, steps = 0;
      while (steps++ < n * 3) {
        const up = bestUp[cur];
        if (up < 0 || used[up] || acc[up] < minUpArea) break;
        // 严禁溪流穿过填洼坑（如火山口内凹）或逆坡爬行！
        if (filled[up] - E[up] > 1.5 || E[up] < E[cur] - 0.5) break;
        const ux = (up % n) * cell - half, uy = ((up / n) | 0) * cell - half;
        if (style?.proto === "nat-volcano" && Math.hypot(ux, uy) < style.rimR * 1.45) break;
        if (style?.proto === "nat-mesa" && E[up] > style.baseZ + 110) break;
        if (style?.proto === "nat-summit" && E[up] > Math.max(input.climate.snowLineM, style.baseZ + 0.34 * (style.peakZ - style.baseZ))) break;
        rev.push(up);
        cur = up;
      }
      if (rev.length < 7) continue;
      rev.reverse(); // 现在严格从上游高处 -> 下游低处排列！
      let rawXY: any[] = [], len = 0;
      for (let idx = 0; idx < rev.length; idx++) {
        const g = rev[idx];
        const px = (g % n) * cell - half, py = ((g / n) | 0) * cell - half;
        if (idx > 0) len += Math.hypot(px - rawXY[rawXY.length - 2], py - rawXY[rawXY.length - 1]);
        rawXY.push(px, py);
      }
      if (len < half * 0.36) continue;
      for (const g of rev) used[g] = 1;
      const smoothXY = chaikin(rawXY, 2);
      // 逐点校验：确保平滑后不出现高程大幅倒爬，遇真实大河/湖海则平滑接入并记录 creekTips
      const pts: any[] = [];
      let prevZ = fineDemAt(smoothXY[0], smoothXY[1]);
      for (let i = 0; i < smoothXY.length; i += 2) {
        const px = smoothXY[i], py = smoothXY[i + 1];
        const t = i / Math.max(2, smoothXY.length - 2);
        const w = 1.3 + 2.4 * t;
        const z = fineDemAt(px, py);
        if (i > 0 && z > prevZ + 6.5) break; // 若平滑误偏入悬崖侧壁，安全截断避免爬崖
        if (z < prevZ) prevZ = z;
        pts.push(px, py, w);
        if (i > 0 && isFineWater(px, py)) {
          const ax = smoothXY[i - 2], ay = smoothXY[i - 1], dx = px - ax, dy = py - ay, dl = Math.hypot(dx, dy) || 1;
          let lo=0, hi=1;
          for(let pass=0;pass<9;pass++){
            const t=(lo+hi)*.5;
            if(isFineWater(ax+t*dx,ay+t*dy))hi=t;
            else lo=t;
          }
          pts[pts.length-3]=ax+dx*hi;
          pts[pts.length-2]=ay+dy*hi;
          const overlap=Math.min(1,hi+Math.min(w,cfx)/dl);
          if(pts.length>=12)creekTips.push(creekOut.length, ax+dx*overlap,ay+dy*overlap);
          break;
        }
      }
      if (creekTips.length > 3*creekOut.length) creekOut.push(Float32Array.from(pts));
    }
    input.hydro = { creeks: creekOut, creekTips };
    // 4. 重建高精溪流距离场 fine.cd
    const creekM = new Uint8Array(NF);
    for (const c of creekOut) for (let i = 0; i < c.length; i += 3) {
      const hw = c[i + 2] / 2 + 1.5, rc = Math.ceil(hw / cfx);
      const nx = i + 3 < c.length ? c[i + 3] : c[i], ny = i + 3 < c.length ? c[i + 4] : c[i + 1];
      const L = Math.hypot(nx - c[i], ny - c[i + 1]), st = Math.max(1, Math.ceil(L / cfx));
      for (let t = 0; t < st; t++) {
        const x = c[i] + (nx - c[i]) * t / st, y = c[i + 1] + (ny - c[i + 1]) * t / st;
        const ii0 = Math.round((x + half) / cfx), jj0 = Math.round((y + half) / cfx);
        for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
          const ii = ii0 + di, jj = jj0 + dj;
          if (ii >= 0 && jj >= 0 && ii < nf && jj < nf && Math.hypot(di, dj) * cfx <= hw + cfx * 0.5) creekM[jj * nf + ii] = 1;
        }
      }
    }
    fine.cd = creekOut.length ? lfDist(creekM, nf, nf, cfx) : new Float32Array(NF).fill(1e6);
  }
  function fortIslet(input: any,wonder: any): any{
    const {fine,frame}=input, {nf:n,cf:step,dem,depth,kind}=fine,h=frame.half;
    const size=Math.max(wonder.size?.w||140,wonder.size?.d||140)*1.32, radius=size*.73;
    let candidate: any=null,score=Infinity;
    for(let j=2;j<n-2;j+=2)for(let i=2;i<n-2;i+=2){
      const k=j*n+i,x=i*step-h,y=j*step-h;
      if(kind[k]!==1 || Math.max(Math.abs(x),Math.abs(y))>h-radius-30 || fine.wd[k]>-radius-38)continue;
      const cost=Math.hypot(x,y)*.25+Math.abs(fine.wd[k]+radius+99);
      if(cost<score){candidate=[x,y];score=cost;}
    }
    if(!candidate)return null;
    const [cx,cy]=candidate,read=fineSampler(input);
    const z=read(dem,cx,cy)+read(depth,cx,cy);
    const wind=Math.atan2(read(fine.wd,cx,cy+24)-read(fine.wd,cx,cy-24),read(fine.wd,cx+24,cy)-read(fine.wd,cx-24,cy));
    const B=siteBasis(wind), phase=hash32(wonder.id,'reef')%61/10;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i;if(kind[k]!==1)continue;
      const dx=i*step-h-cx,dy=j*step-h-cy;
      const u=B.along(dx,dy),v=B.cross(dx,dy),a=Math.atan2(v,u);
      const rim=radius*(1+.06*Math.sin(3*a+phase)+.045*Math.sin(7*a-phase));
      const edge=rim-Math.hypot(u/1.11,v/.97);
      if(edge < -32)continue;
      const top=z+Math.min(10,edge*.58);
      if(dem[k]>=top)continue;
      dem[k]=top;depth[k]=z-top;if(depth[k]<=0)kind[k]=0;
    }
    siteWaterDistances(fine);
    for(let j=0;j<frame.n;j++)for(let i=0;i<frame.n;i++){
      const x=i*frame.cell-h,y=j*frame.cell-h;
      if(Math.hypot(x-cx,y-cy)>radius*1.4)continue;
      const k=j*frame.n+i,q=Math.round((y+h)/step)*n+Math.round((x+h)/step);
      input.elevation[k]=read(dem,x,y);input.waterKind[k]=kind[q];input.land[k]=fine.wd[q];
    }
    return {cx,cy,angle:wind,radius};
  }
  function shapeSiteLand(input: any, want: any, meta: any) : any{
    const shaped = shapeLand(input, want);
    // The regional rock field comes first. Reversing these operations can
    // regrow supporting pillars inside a quay or in a natural waterfall.
    if (shaped.city.deep) sculptDeepCity(shaped);
    refineSiteTerrain(shaped, meta);
    if(meta.proto==="fort-sea")shaped.fortIslet=fortIslet(shaped,meta);
    return shaped;
  }
  // Site roads terminate only at a matching structure or at the frame.
  function frameRoadEnds(pts: ArrayLike<number>, half: number): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
      for (const side of [-half, half]) for (const vertical of [true, false]) {
        const v = vertical ? dx : dy;
        if (!v) continue;
        const t = (side - (vertical ? ax : ay)) / v;
        if (t < 0 || t > 1) continue;
        const x = vertical ? side : ax + dx * t, y = vertical ? ay + dy * t : side;
        if (Math.max(Math.abs(x), Math.abs(y)) <= half + 0.01 && !out.some(p => Math.hypot(p[0] - x, p[1] - y) < 1))
          out.push([x, y]);
      }
    }
    return out;
  }
  function pickSitePad(site: any, radius: any, shore: any = false, anchor: any = [0, 0], extent: any = .35) : any{
    const { half, cell, fine } = site, limit = half * extent;
    const clearance = Math.min(82, radius * 0.45), reach = Math.max(15, clearance), step = Math.max(16, cell);
    const heights: any[] = [];
    for (let y = -limit; y <= limit; y += step) for (let x = -limit; x <= limit; x += step) {
      if (Math.hypot(x, y) <= limit && !site.wet(x, y)) heights.push(site.groundAt(x, y));
    }
    heights.sort((a: any, b: any) : any => a - b);
    const highWater = heights[heights.length >> 2] ?? site.groundAt(...anchor);
    let best: any = null, cost = Infinity;
    for (let y = -limit; y <= limit; y += step) for (let x = -limit; x <= limit; x += step) {
      if (Math.hypot(x, y) > limit) continue;
      const water = site.fbil(fine.wd, x, y), z = site.groundAt(x, y);
      if (water < 6) continue;
      let slope = site.slopeAt(x, y), total = slope, dry = water;
      for (let k = 0; k < 8; k++) {
        const angle = k * Math.PI / 4, px = x + reach * Math.cos(angle), py = y + reach * Math.sin(angle);
        dry = Math.min(dry, site.fbil(fine.wd, px, py));
        const s = site.slopeAt(px, py);
        slope = Math.max(slope, s, Math.abs(site.groundAt(px, py) - z) / reach);
        total += s;
      }
      if (dry < 3) continue;
      const stream = site.fbil(fine.cd, x, y);
      let minStream = stream;
      for (let k = 0; k < 8; k++) {
        const angle = k * Math.PI / 4;
        minStream = Math.min(minStream, site.fbil(fine.cd, x + reach * 0.72 * Math.cos(angle), y + reach * 0.72 * Math.sin(angle)));
      }
      const distance = Math.hypot(x - anchor[0], y - anchor[1]);
      const bank = shore ? Math.min(2.4, Math.abs(water - (reach + 20)) / 100) : 0.4 * (1 - lfStep(reach, reach + 70, water));
      // 强避让溪流直穿奇观核心院区，从源头杜绝建筑盖在小溪正中央！
      const creekPen = 3.8 * (1 - lfStep(12, reach * 0.85, minStream)) + 2.2 * (1 - lfStep(10, reach * 0.65, stream));
      const score = total * 0.32 + slope * 3.2 + bank + distance / half * 0.23 +
        Math.max(0, highWater + 1 - z) * 0.036 + creekPen;
      if (score < cost) { cost = score; best = [x, y]; }
    }
    return best;
  }
  function measureSiteShore(site: any, waterKind: any) : any{
    const { nf: n, cf: cell, wd, kind } = site.fine, half = site.half;
    let best: any = null, score = Infinity;
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (kind[k] !== waterKind || kind[k - 1] && kind[k + 1] && kind[k - n] && kind[k + n]) continue;
      const x = i * cell - half, y = j * cell - half, d = x * x + y * y;
      if (d >= score) continue;
      // The tangent's positive local Y points into the water.
      const r = 4 * cell;
      const dx = site.fbil(wd, x + r, y) - site.fbil(wd, x - r, y);
      const dy = site.fbil(wd, x, y + r) - site.fbil(wd, x, y - r);
      const len = Math.hypot(dx, dy);
      if (len < cell) continue;
      const vx = dx / len, vy = dy / len;
      let lo = -cell, hi = r;
      if (site.fbil(wd, x + vx * hi, y + vy * hi) <= 0) continue;
      for (let s = 0; s < 8; s++) {
        const m = (lo + hi) / 2;
        if (site.fbil(wd, x + vx * m, y + vy * m) > 0) hi = m; else lo = m;
      }
      const t = (hi + lo) / 2;
      best = { x: x + vx * t, y: y + vy * t, heading: Math.atan2(-vy, -vx) - Math.PI / 2, seaSide: 1 };
      score = d;
    }
    return best;
  }
  function measureRiverSpan(site: any, river: any, id: any) : any{
    const dam = id === "work-dam";
    if (!river) return null;
    const { line, near, width } = river, { half } = site, step = site.fine.cf;
    let best: any = null, cost = Infinity;
    const range = dam ? 300 : Math.min(280, half * .35);
    for (let d = -range; d <= range; d += 12) {
      if (dam && (near.s + d < 36 || near.s + d > line.length-36)) continue;
      const [x, y] = line.at(near.s + d);
      if (Math.max(Math.abs(x), Math.abs(y)) > half * (dam ? .82 : .6) || !site.wet(x, y)) continue;
      const [ax, ay] = line.at(near.s + d - 32), [bx, by] = line.at(near.s + d + 32);
      const heading = Math.atan2(by - ay, bx - ax), vx = -Math.sin(heading), vy = Math.cos(heading);
      const limit = dam || id === "work-bridge" ? half * .83 : Math.min(half * .55, Math.max(180, width * 3));
      const banks = [-1, 1].map((sign: any): any => {
        let r = step;
        while (r <= limit && site.wet(x + vx * r * sign, y + vy * r * sign)) r += step;
        if (site.wet(x + vx * r * sign, y + vy * r * sign, -0.01)) return Infinity;
        let lo = r - step, hi = r;
        for (let i = 0; i < 7; i++) {
          const p = (lo + hi) / 2;
          if (site.wet(x + vx * p * sign, y + vy * p * sign)) lo = p; else hi = p;
        }
        return (hi + lo) / 2;
      });
      const riverW = banks[0] + banks[1];
      if (!Number.isFinite(riverW) || riverW < 10) continue;
      const shift = (banks[1] - banks[0]) / 2, px = x + vx * shift, py = y + vy * shift;
      const span = riverW + 2 * (dam ? 27 : clamp(riverW * 0.17, 12, 38));
      const p1 = [px - vx * span / 2, py - vy * span / 2], p2 = [px + vx * span / 2, py + vy * span / 2];
      if (site.wet(...p1, 5) || site.wet(...p2, 5) || !site.wet(px, py)) continue;
      if (dam && [p1, p2].some(([bx,by]: any) : any => Math.max(Math.abs(bx),Math.abs(by))>half-28 || [-18, 0, 18].some((t: any): any =>
        site.wet(bx + vy*t, by - vx*t, 10)))) continue;
      const score = (dam ? Math.abs(d)*.48 : Math.hypot(px, py)*.38) + riverW * (dam ? 1.1 : 0.38) +
        (site.slopeAt(...p1) + site.slopeAt(...p2)) * (dam ? 40 : 190);
      if (score < cost) {
        best = { x: px, y: py, heading, riverW, span, shore: [p1, p2], station: near.s + d };
        cost = score;
      }
    }
    return best;
  }
  function traceSiteRidge(site: any, heading: any) : any{
    const { half: h } = site, slices = Math.ceil(2 * h / 21), rows = Math.ceil(2 * h / 10) + 1;
    const dx = 2 * h / slices, dy = 2 * h / (rows - 1), dyGuide = Math.tan(acrossFrame(heading));
    const from = new Int16Array((slices + 1) * rows).fill(-1);
    const step = (i: any, j: any) : any => {
      const x = i * dx - h, y = j * dy - h, z = site.groundAt(x, y);
      if (site.wet(x, y, 6)) return -Infinity;
      const back = site.groundAt(x, y - 39), front = site.groundAt(x, y + 39);
      const crest = z - Math.max(back, front);
      const prominence = z - (back + front) * 0.5;
      return z * 0.26 + crest * 2.8 + prominence * 0.6 - 0.037 * Math.abs(y - dyGuide * x) - 0.21 * Math.max(0, Math.abs(y) - h * 0.68);
    };
    let before = Float64Array.from({ length: rows }, (_: any, j: any) : any => step(0, j));
    for (let i = 1; i <= slices; i++) {
      const next = new Float64Array(rows).fill(-Infinity);
      for (let j = 0; j < rows; j++) {
        const s = step(i, j);
        if (!Number.isFinite(s)) continue;
        for (let k = Math.max(0, j - 4); k <= Math.min(rows - 1, j + 4); k++) {
          const v = before[k] + s - 0.33 * (j - k) ** 2;
          if (v > next[j]) {
            next[j] = v;
            from[i * rows + j] = k;
          }
        }
      }
      before = next;
    }
    let j = before.reduce((best: any, v: any, i: any) : any => v > before[best] ? i : best, 0);
    if (!Number.isFinite(before[j])) return null;
    const pts = new Float32Array((slices + 1) * 2), height = new Float32Array(slices + 1);
    for (let i = slices; i >= 0; i--) {
      pts[2 * i] = i * dx - h;
      pts[2 * i + 1] = j * dy - h;
      j = from[i * rows + j];
    }
    // Suppress sampling zigzags without shifting the line off its crest.
    for (let i = 1; i < slices; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1], smooth = (pts[2 * i - 1] + 2 * y + pts[2 * i + 3]) / 4;
      if (!site.wet(x, smooth, 6) && site.groundAt(x, smooth) > site.groundAt(x, y) - 1.2) pts[2 * i + 1] = smooth;
    }
    for (let i = 0; i <= slices; i++) height[i] = site.groundAt(pts[2 * i], pts[2 * i + 1]);
    const side = Math.max(3, Math.round(145 / dx)), candidates: any[] = [];
    for (let i = side + 2; i < slices - side - 2; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      if (Math.abs(x) > h * 0.48 || Math.abs(y) > h * 0.65) continue;
      const west = Math.max(...height.subarray(i - side - 2, i - side + 2));
      const east = Math.max(...height.subarray(i + side - 1, i + side + 3));
      const saddle = Math.min(west, east) - height[i];
      const tangent = Math.atan2(pts[2 * (i + 2) + 1] - pts[2 * (i - 2) + 1], 4 * dx);
      candidates.push({ pos: [x, y, tangent], z: height[i], saddle, slope: site.slopeAt(x, y) });
    }
    candidates.sort((a: any, b: any) : any => Number(b.saddle >= 3) - Number(a.saddle >= 3) || a.z - b.z || a.slope - b.slope || b.saddle - a.saddle);
    return { pts, candidates, height, dx };
  }
  function findSiteTunnel(site: any, heading: any) : any{
    const h = site.half, basis = siteBasis(acrossFrame(heading));
    let best: any = null, score = -Infinity;
    for (let b = -h * 0.39; b <= h * 0.39; b += 26) {
      const scan = Array.from({ length: 73 }, (_: any, i: any) : any => basis.point((i - 36) * h / 36, b));
      const heights = scan.map((p: any): any => site.groundAt(...p));
      const mid = heights.slice(25, 48), crest = Math.max(...mid), i = 25 + mid.indexOf(crest);
      const portals = [-1, 1].map((sign: any): any => {
        const edge = sign < 0 ? 3 : 69;
        const valley = Math.min(...heights.slice(Math.min(edge, i), Math.max(edge, i)));
        let foot = -1, merit = Infinity;
        for (let k = i + 5 * sign; sign * (k - edge) < 0; k += sign) {
          if (site.wet(...scan[k], 10) || Math.abs(scan[k][0]) > h * 0.79) continue;
          const cover = crest - heights[k];
          if (cover < 24) continue;
          const outside = Math.abs(heights[k] - heights[k + 2 * sign]) / (h / 18);
          const grade = Math.abs(heights[k] - heights[k - 2 * sign]) / (h / 18);
          const cost = Math.abs(heights[k] - (valley + (crest - valley) * 0.155)) * 0.16 + outside * 8 -
            Math.min(0.32, grade) * 1.6;
          if (cost < merit) { foot = k; merit = cost; }
        }
        return foot;
      });
      const [p, q] = portals;
      if (p < 0 || q < 0 || q - p < 10) continue;
      const p1 = scan[p].map(Math.fround), p2 = scan[q].map(Math.fround);
      const cover = site.groundAt((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5) - Math.max(heights[p], heights[q]);
      const grade = Math.max(site.slopeAt(...p1), site.slopeAt(...p2));
      const fit = Math.min(100, cover) - Math.abs(b / h) * 23 - grade * 15 - (q - p) * 0.17;
      if (cover > 21 && fit > score) {
        score = fit;
        best = { p1, p2, heading: Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), width: 20 };
      }
    }
    return best;
  }
  function findSiteQanat(site: any) : any{
    const h = site.half, r = h * 0.34;
    let result: any = null, cost = -Infinity;
    for (let y = -r; y <= r; y += 36) for (let x = -r; x <= r; x += 36) {
      if (Math.hypot(x, y) > r || site.wet(x, y, 32) || site.fbil(site.fine.cd,x,y)<42) continue;
      const z = site.groundAt(x, y), slope = site.slopeAt(x, y);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
        const length = h * 0.64, x0 = x + length * dx, y0 = y + length * dy;
        if (Math.max(Math.abs(x0), Math.abs(y0)) > h * 0.86 || site.wet(x0, y0, 14)) continue;
        let previous = z, uphill = 0;
        for (let j = 1; j <= 5; j++) {
          const p = length * j / 5;
          const next = site.groundAt(x + dx * p, y + dy * p);
          uphill += Math.max(0, previous - next);
          previous = next;
        }
        const drop = previous - z;
        const score = Math.min(drop, 43) - 120 * slope - 2.75 * uphill - Math.max(0, drop - 75) * 0.21 - Math.hypot(x, y) / h * 8;
        if (drop > 0 && score > cost) {
          cost = score;
          result = { x0, y0, x1: x, y1: y, heading: Math.atan2(-dy, -dx), oasisX: x, oasisY: y };
        }
      }
    }
    return result;
  }
  function buildSiteGeo(site: any) : any{
    const { nf: n, cf: cell, dem: elev, wd: land, cd: creekDist } = site.fine, half = site.half;
    const slope = new Float32Array(elev.length);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, w = i ? k - 1 : k, e = i < n - 1 ? k + 1 : k;
      const a = j ? k - n : k, b = j < n - 1 ? k + n : k;
      slope[k] = Math.hypot((elev[e] - elev[w]) / ((e - w) * cell), (elev[b] - elev[a]) / ((b - a) / n * cell));
    }
    return { n, half, cell, elev, land, slope, creekDist, ridgePts: null, passPos: null, tunnel: null, qanat: null,
      dam: null, bridge: null, coast: null, corridorPts: null };
  }
  function siteFramePoint(half: any, p: any, angle: any) : any{
    const c = Math.cos(angle), s = Math.sin(angle);
    const tx = c ? (Math.sign(c) * half - p[0]) / c : Infinity;
    const ty = s ? (Math.sign(s) * half - p[1]) / s : Infinity;
    return tx < ty ? [Math.sign(c) * half, p[1] + tx * s] : [p[0] + ty * c, Math.sign(s) * half];
  }
  function makeSiteRouter(site: any, params: any, width: any) : any{
    const { n, cell, half } = site, at = (k: any): any => [site.X(k % n), site.Y(Math.floor(k / n))];
    const margin = width / 2 + 1, dry = (a: any, b: any) : any => site.segDry(...a, ...b, margin, Math.min(5, cell / 3));
    const cost = buildCost(site, params, false);
    for (let k = 0; k < cost.length; k++) if (site.wet(...at(k), margin)) cost[k] = Infinity;
    function route(a: any, b: any, within: any = () : any => true, cap: any = 0.25) : any{
      if (site.wet(...a, margin) || site.wet(...b, margin)) return null;
      const clear = (p: any, q: any) : any => {
        if (!within(p, q)) return false;
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const count = Math.max(1, Math.ceil(length / 11));
        let z = site.groundAt(...p);
        for (let k = 1; k <= count; k++) {
          const t = k / count, next = site.groundAt(mixNumber(p[0], q[0], t), mixNumber(p[1], q[1], t));
          if (Math.abs(next - z) > length / count * cap + 0.08) return false;
          z = next;
        }
        return dry(p, q);
      };
      function snap(p: any) : any{
        const i = Math.round((p[0] + half) / cell), j = Math.round((p[1] + half) / cell);
        let best = -1, dist = Infinity;
        for (let y = Math.max(0, j - 2); y <= Math.min(n - 1, j + 2); y++) for (let x = Math.max(0, i - 2); x <= Math.min(n - 1, i + 2); x++) {
          const k = y * n + x, q = at(k), d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (d < dist && Number.isFinite(cost[k]) && clear(p, q)) { best = k; dist = d; }
        }
        return best;
      }
      const start = snap(a), goal = snap(b);
      if (start < 0 || goal < 0) return null;
      const path = astar(n, cost, start, goal, 1, n * n, (u: any, v: any) : any => clear(at(u), at(v)));
      if (!path) return null;
      const points = [a, ...path.map(at), b], out = [a];
      for (let i = 0; i < points.length - 1;) {
        let j = Math.min(points.length - 1, i + 11);
        while (j > i + 1 && !clear(points[i], points[j])) j--;
        const q = points[j];
        if (Math.hypot(q[0] - out.at(-1)[0], q[1] - out.at(-1)[1]) > 0.01) out.push(q);
        if (j === points.length - 1) out[out.length - 1] = b;
        i = j;
      }
      return out;
    }
    const imported: any[] = [];
    for (const [line, road] of site.input.roads.entries()) for (const point of frameRoadEnds(road.pts, half)) {
      if (!imported.some((e: any): any => Math.hypot(e.point[0] - point[0], e.point[1] - point[1]) < cell)) imported.push({ line, point });
    }
    function toEdge(p: any, angle: any, axis: any, within: any, cap: any) : any{
      const aim = siteFramePoint(half, p, angle);
      const k = axis ?? (Math.abs(aim[0]) === half ? 0 : 1), j = 1 - k;
      const along = [Math.cos(angle), Math.sin(angle)];
      const side = Math.sign(along[k]) || 1;
      const atSide = side * half, dir = clamp(along[j] / Math.max(0.13, Math.abs(along[k])), -1.2, 1.2);
      const target = clamp(p[j] + Math.abs(atSide - p[k]) * dir, -half, half);
      const candidates = imported.filter((e: any): any => Math.abs(e.point[k] - atSide) < 0.01 &&
        Math.abs(e.point[j] - target) < half * 0.38).map((e: any): any => e.point);
      candidates.sort((a: any, b: any) : any => Math.abs(a[j] - target) - Math.abs(b[j] - target));
      for (const off of [0, 0.10, -0.10, 0.23, -0.23, 0.43, -0.43, 0.68, -0.68, 1.04, -1.04, 1.7, -1.7]) {
        const edge = [0, 0];
        edge[k] = atSide;
        edge[j] = clamp(target + off * half, -half + cell, half - cell);
        if (!candidates.some((e: any): any => Math.abs(edge[j] - e[j]) < cell)) candidates.push(edge);
      }
      for (const edge of candidates) {
        const path = route(edge, p, within, cap);
        if (path?.length >= 2) return path;
      }
      return null;
    }
    return { route, toEdge, imported, margin };
  }
  function clippedSiteAxis(line: any, half: any) : any{
    const inside = (x: any, y: any) : any => Math.max(Math.abs(x), Math.abs(y)) < half - 0.001;
    const runs: any[] = [], p = line.P;
    let run: any[] = [];
    for (let i = 2; i < p.length; i += 2) {
      const a = p.slice(i - 2, i), b = p.slice(i, i + 2);
      const ends = frameRoadEnds([...a, ...b], half)
        .sort((u, v) => Math.hypot(u[0] - a[0], u[1] - a[1]) - Math.hypot(v[0] - a[0], v[1] - a[1]));
      if (!run.length) {
        const start = ends.shift();
        if (!start) continue;
        run.push(...start);
      }
      if ((inside as any)(...b)) run.push(...b);
      else if (ends.length) {
        run.push(...ends[0]);
        runs.push(run);
        run = [];
      }
    }
    let best: any = null, span = 0;
    for (const pts of runs) {
      const d = Math.hypot(pts[0] - pts.at(-2), pts[1] - pts.at(-1));
      if (d > span) { span = d; best = pts; }
    }
    return best ? Float32Array.from(best) : null;
  }
  function planSiteAccess(site: any, params: any, kind: any, meta: any, geo: any) : any{
    const { half, cell } = site, id = meta.proto;
    const policy = kind === "work" ? meta.roadMode : meta.roadPolicy;
    const radius = kind === "wonder" ? meta.compoundRadius : kind === "natural" ? Math.min(300, half * 0.28) : Math.min(215, half * 0.26);
    const heading = meta.entryHeading ?? meta.geoMeta?.heading ?? meta.heading ?? 0;
    const plan: any = { kind, cx: 0, cy: 0, heading, portal: null, front: null, roadPolicy: policy, radius }, roads: any[] = [];
    if (meta.siteMode === "landmark-ground") {
      plan.heading = site.fine.strata.site.heading;
      plan.radius = meta.siteHalf * .55;
      return { plan, roads };
    }
    if (meta.siteMode === "magic-ground" && id !== "magic-fall") {
      if(id==="magic-spring" && site.input._siteStyle){
        plan.cx=site.input._siteStyle.cx;
        plan.cy=site.input._siteStyle.cy;
      }
      plan.radius = half * (id === "magic-spring" ? .24 : .46);
      return {plan,roads};
    }
    if (id === "nat-summit" || id === "nat-forest" && meta.geoMeta?.isIce)
      plan.radius = half * 0.49;
    if (id === "nat-summit" || id === "nat-mesa" || id === "nat-forest" && meta.geoMeta?.isIce) return {plan,roads};
    const setCenter = ([x, y]: any) : any => { plan.cx = x; plan.cy = y; };
    if(id==="fort-sea" && site.input.fortIslet){const q=site.input.fortIslet;setCenter([q.cx,q.cy]);plan.heading=q.angle;plan.radius=q.radius*1.8;return {plan,roads};}
    const width = policy === "trail" ? 3.8 : policy === "processional" ? 8 : policy === "corridor" ? 10 : 7.5;
    // 严格遵守原版城图 sk.roads 单线段契约（每项 4 元素 [ax, ay, bx, by]），并在跨越溪流处自动切分出真实石桥段（杜绝断路与碾压小溪！）
    const creeks = site.input.hydro?.creeks || [];
    function pushRoadPath(path: any, cls: any, forceBridge: any = false) : any{
      if (!path || path.length < 2) return;
      const emitSeg = (ax: any, ay: any, bx: any, by: any, isBridge: any) : any => {
        if (ax === bx && ay === by) return;
        if (isBridge) {
          const za = site.groundAt(ax, ay), zb = site.groundAt(bx, by);
          roads.push({ pts: Float32Array.from([ax, ay, bx, by]), w: width, cls, bridge: true, abutments: [true, true], approachElevation: [za, zb] });
        } else {
          roads.push({ pts: Float32Array.from([ax, ay, bx, by]), w: width, cls, bridge: false });
        }
      };
      for (let i = 1; i < path.length; i++) {
        const [ax, ay] = path[i - 1], [bx, by] = path[i];
        const segLen = Math.hypot(bx - ax, by - ay);
        if (!segLen) continue;
        if (forceBridge || !creeks.length) {
          emitSeg(ax, ay, bx, by, forceBridge);
          continue;
        }
        // 检测该路段跨越哪些溪流线段，按交点前后扩展桥跨
        const spans: any[] = [];
        for (const cr of creeks) {
          for (let j = 3; j < cr.length; j += 3) {
            const cx0 = cr[j - 3], cy0 = cr[j - 2], cx1 = cr[j], cy1 = cr[j + 1];
            const denom = (bx - ax) * (cy1 - cy0) - (by - ay) * (cx1 - cx0);
            if (Math.abs(denom) < 1e-6) continue;
            const t = ((cx0 - ax) * (cy1 - cy0) - (cy0 - ay) * (cx1 - cx0)) / denom;
            const u = ((cx0 - ax) * (by - ay) - (cy0 - ay) * (bx - ax)) / denom;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
              const cw = Math.max(cr[j - 1], cr[j + 2]) || 3;
              const pad = (cw * 0.75 + 5.5) / segLen;
              spans.push([Math.max(0, t - pad), Math.min(1, t + pad)]);
            }
          }
        }
        if (!spans.length) {
          emitSeg(ax, ay, bx, by, false);
          continue;
        }
        spans.sort((a: any, b: any) : any => a[0] - b[0]);
        const merged: any[] = [];
        for (const sp of spans) {
          const last = merged[merged.length - 1];
          if (last && sp[0] <= last[1] + 0.02) last[1] = Math.max(last[1], sp[1]);
          else merged.push(sp.slice());
        }
        let cursor = 0;
        const ptAt = (t: any) : any => [ax + (bx - ax) * t, ay + (by - ay) * t];
        for (const [s0, s1] of merged) {
          if (s0 > cursor) (emitSeg as any)(...ptAt(cursor), ...ptAt(s0), false);
          if (s1 > s0) (emitSeg as any)(...ptAt(s0), ...ptAt(s1), true);
          cursor = s1;
        }
        if (1 > cursor) (emitSeg as any)(...ptAt(cursor), bx, by, false);
      }
    }
    if (hasLockReach(meta)) {
      const frame = siteBasis(heading);
      plan.front = frame.point(1,0);
      if (meta.now !== "lost") {
        // The towpaths lead into the gap between the lock gallery and the
        // warehouses. Follow the downstream bend after clearing the walls.
        const channelWidth = Math.min(meta.size.w * 1.32, radius * 1.36);
        const end = Math.min(meta.size.d * 1.32, radius * 1.36) * .39;
        for (const sign of [-1,1]) {
          const bank = sign * channelWidth * .298;
          const count = meta.now === "ruin" ? 11 : Math.floor((half - end - 14) / 13);
          const trail: number[][] = [];
          for (let i=0; i<=Math.ceil(end / 6); i++) {
            const u = sign * end * (i / Math.ceil(end / 6) * 2 - 1);
            trail.push(frame.point(u, bank));
          }
          for (let i=0; i<count; i++) {
            const u = sign * (end + 13 + i * 13);
            const shift = channelWidth * .166 + 21 * Math.sin(i * .412) + 11 * Math.sin(i * .56 + heading);
            const pt = frame.point(u, bank + sign * shift * lfStep(0, 6, i));
            if (site.fbil(site.fine.wd, pt[0], pt[1]) < 12 || site.slopeAt(pt[0], pt[1]) > .31) break;
            trail.push(pt);
          }
          pushRoadPath(trail, 2);
        }
      }
      return { plan, roads };
    }
    if(kind==="wonder" && site.input.city.deep){
      // Short access road runs back to the gallery. Landing steps face the
      // water, so their connecting street arrives from the inland side.
      const reach=Math.min(meta.size.d*1.32,radius*1.36), quay=id==="cave-quay";
      const basis=siteBasis(heading);
      plan.front=basis.point(1,0);
      if(policy!=="none"){
        // The quay is entered from the landward side behind the hoist. Its
        // approach ends on the plot boundary, clear of the hoist foundation.
        const sign=quay?-1:1, approach=reach*(quay?.5:.44);
        const path=Array.from({length:40},(_,i)=>{
          const t=i/39;
          const along=(half-4-approach)*t;
          const shift=Math.min(1,along/153)*(46*Math.sin(along/84+heading)+19*Math.cos(along/38-heading));
          return basis.point(sign*((1-t)*approach+t*(half-4)),shift);
        });
        pushRoadPath(path,2);
      }
      return {plan,roads};
    }
    if(kind==="city") {
      // 门道沿实际外路接入树干。选择近旁两根之间的低地，最后一段垂直穿过树壁。
      plan.radius=830;
      const router=makeSiteRouter(site,params,width),gates: any=plan.treeGates=[];
      for(const {point} of router.imported) {
        const heading=Math.atan2(point[1],point[0]);
        const options: any[]=[];
        for(let i=-10;i<=10;i++){
          const angle=heading+i*.046,dx=Math.cos(angle),dy=Math.sin(angle);
          if(gates.some(([x,y]: any): any =>Math.hypot(x-530*dx,y-530*dy)<83))continue;
          const score=21*Math.abs(i)+site.rootAt(1010*dx,1010*dy)+site.rootAt(1260*dx,1260*dy)*.6;
          options.push({dx,dy,score});
        }
        options.sort((a: any,b: any): any =>a.score-b.score);
        for(const {dx,dy} of options) {
          const path=router.route(point,[920*dx,920*dy],(a: any,b: any): any =>Math.hypot(...a)>885 && Math.hypot(...b)>885,.53);
          if(!path)continue;
          const gate=[530*dx,530*dy];
          path.push(gate);
          pushRoadPath(path,0);
          gates.push([...gate,width]);
          break;
        }
      }
      return {plan,roads};
    }
    const rivers = CANAL_WORKS.has(id) || id==="work-dam" ? site.input.rivers.slice(0, 1) : site.input.rivers;
    const river = RIVER_WORKS.has(id) ? siteRiverLine(rivers, half * 0.72) : null;
    if (COAST_WORKS.has(id) || id === "nat-delta" || id === "nat-strait" || policy === "water") geo.coast = measureSiteShore(site, 1);
    if (policy === "water" && !geo.coast) geo.coast = measureSiteShore(site, 2) || measureSiteShore(site, 3);
    if (id === "work-levee") geo.coast = measureSiteShore(site, 3);
    if (id === "work-coast-defense" && geo.coast) {
      const shore = geo.coast, frame = siteBasis(shore.heading);
      // 在局部岸线后方寻找可完整容纳院落的连续干地，沿岸逐段量测。
      const at = (u: any,v: any) : any => {
        const [x,y] = frame.point(u,v);
        return [x+shore.x,y+shore.y];
      };
      const room = (u: any,v: any) : any => {
        const [x,y] = at(u,v);
        return Math.min(half-Math.max(Math.abs(x),Math.abs(y)),site.fbil(site.fine.wd,x,y));
      };
      let pad: any, score=Infinity;
      for (let v = -85; v > -half*.7; v -= 12) for (let u = -300; u <= 300; u+=12) {
        const cost = Math.hypot(u*1.3,v);
        if (cost < score && room(u,v)>83) { pad=[u,v];score=cost; }
      }
      if (pad) {
        const [u,v] = pad, [x,y] = at(u,v);
        const paths: any[]=[];
        for (const side of [-1,1]) {
          const path = [side*42,0];
          let y0=0;
          for (let d=72; d<=295; d+=10) {
            let z=y0;
            while(z>y0-23 && room(u+side*d,v+z)<19)z-=2;
            if(room(u+side*d,v+z)<19) break;
            while(z<y0+6 && room(u+side*d,v+z)>26)z+=2;
            path.push(side*d,z);y0=z;
          }
          if(path.length>2)paths.push(path);
        }
        // 沿海街市采用同一岸线坐标。每个街坊和巷口都必须落在连续干地上。
        const lots: any[] = [];
        const toWorld = (a: any,b: any) : any => at(u+a,v+b);
        const depth = (a: any,b: any) : any => room(u+a,v+b);
        const lane = (a: any,b: any,c: any,d: any) : any => pushRoadPath([toWorld(a,b),toWorld(c,d)],2);
        const rows: any[] = [];
        for (const z of [-136,-202,-258]) {
          if (depth(0,z) < 34) break;
          lane(0,rows.at(-1) ?? -72,0,z);
          rows.push(z);
        }
        let pier: any = null;
        const mix = rng(hash32(params.seed, "coastal-town"));
        const homes = ["village-cluster","courtyard-L","village-cluster","courtyard-u","twin-bar"];
        for (const side of [-1,1]) {
          let previous = 0;
          for (const [j,z] of rows.entries()) {
            let end = 0;
            for (let k=0; k<5; k++) {
              const a = side*(k*60+30);
              if (depth(a,z) < 35) break;
              end += 60;
              if (j && end <= previous && (k%2 || end === previous)) lane(side*end,rows[j-1],side*end,z);
              if (j && end > previous) continue;
              const b = j ? (z+rows[j-1])/2 : z+32;
              const d = j === 2 ? 36 : 44;
              if (depth(a,b)<38 || (!j && paths.some((path: any): any => {
                for (let i=0;i<path.length;i+=2) if (Math.hypot(a-path[i],b-path[i+1])<45) return true;
                return false;
              }))) continue;
              const type = j ? homes[Math.floor(mix()*homes.length)] :
                k===0 ? "market" : k===1 ? "coastal-depot" : k===2 ? "toll-inn" : "warehouse";
              const w = j ? 39 + Math.floor(mix()*9) : 46;
              lots.push({a,b,w,d,type});
            }
            if (end) lane(0,z,side*end,z);
            previous = end;
            if (j || end < 120 || pier) continue;
            const a = side*end;
            const wing = paths.find((path: any): any=>path[0]*side>0);
            if (wing && Math.abs(wing.at(-2))+7 > end) continue;
            let b=z;
            while (b<240 && depth(a,b)>6) b+=3;
            const tip = b+62;
            if (b < z+36 || b>=240 || depth(a,tip)>-12 ||
                toWorld(a,tip).some((t: any): any=>Math.abs(t)>half-48)) continue;
            const water = (dx: any,dy: any) : any => site.fbil(site.fine.wd,...toWorld(a+dx,b+dy)) < -6;
            if (![30,48,62].every((d: any): any=>water(0,d)) || !water(17,55) || !water(-17,55)) continue;
            const boats: any[] = [];
            for (const side of [-1,1]) {
              if ([25,39,54].every((d: any): any=>water(side*15,d))) boats.push([side*15,39,side*.09]);
            }
            if ([-17,0,12].every((dx: any): any=>water(dx,79))) boats.push([-3,79,Math.PI/2]);
            lane(a,z,a,b);
            pier={a,b,boats};
          }
        }
        geo.landward={x,y,heading:shore.heading,paths,lots,pier};
        setCenter([x,y]);plan.radius=276;
        const gate=toWorld(0,rows.at(-1) ?? -76), router=makeSiteRouter(site,params,width);
        const path=router.toEdge(gate,shore.heading-Math.PI/2,Math.abs(Math.sin(shore.heading))>.71?0:1);
        if(path)pushRoadPath(path,1);
        return {plan,roads};
      }
    }
    if (id === "work-causeway") {
      const ux = Math.cos(heading), uy = Math.sin(heading);
      const ends = [-1,1].map((side: any): any => {
        let d=0;
        while (d<half*.8 && site.wet(side*d*ux, side*d*uy, 28)) d+=2;
        return side*d;
      });
      const points = ends.map((d: any): any=>[ux*d,uy*d]);
      const router=makeSiteRouter(site, params, width);
      const approaches=points.map((pt: any,i: any): any =>router.toEdge(pt,heading+(i?0:Math.PI),Math.abs(ux)>Math.abs(uy)?0:1)).filter(Boolean);
      for (const path of approaches) pushRoadPath(path,0);
      pushRoadPath(points,0,true);
      geo.causeway={heading,ends};
      const a0 = Array.isArray(approaches[0]) ? approaches[0] : [];
      const a1 = Array.isArray(approaches[1]) ? approaches[1].slice().reverse() : [];
      const corridorPts = [...a0, ...a1].flat();
      if (corridorPts.length >= 4) geo.corridorPts = Float32Array.from(corridorPts);
      plan.radius=(ends[1]-ends[0])*.67;
      return {plan,roads};
    }
    if (id === "nat-oasis" && Number.isFinite(meta.cityHeading)) {
      const router = makeSiteRouter(site, params, width);
      const angle = meta.cityHeading;
      // 从邻城方向沿干地接至泉边。保留泉眼周围的湿地。
      for (let r = half * .14; r < half * .8; r += cell) {
        const portal = [Math.cos(angle) * r, Math.sin(angle) * r].map(Math.fround);
        if (site.wet(...portal, 12)) continue;
        const trail = router.toEdge(portal, angle);
        if (!trail) continue;
        plan.portal = portal;
        pushRoadPath(trail, 2);
        break;
      }
      return { plan, roads };
    }
    if(kind==="natural" && ["nat-canyon","nat-rift","nat-reef","nat-delta"].includes(id)){
      setCenter(site.input._canyonCenter||[0,0]);
      plan.radius=half*(id==="nat-reef"||id==="nat-delta"?.41:.32);
      return {plan,roads};
    }
    if (id==="nat-strait") {
      plan.radius=half*.39;
      return {plan,roads};
    }
    if (site.input._waterfall) {
      const fall = site.input._waterfall;
      const nx = -Math.sin(fall.heading), ny = Math.cos(fall.heading);
      const bank = (side: any): any => {
        let d = 0;
        while (d < half * .7 && site.fbil(site.fine.wd,fall.x+side*nx*d,fall.y+side*ny*d) < -1) d += 2;
        return d;
      };
      const left = bank(-1), right = bank(1);
      geo.waterfall = {...fall, x:fall.x+nx*(right-left)/2, y:fall.y+ny*(right-left)/2, width:left+right};
      // 每个横断面的两端都量至湿岸内侧，供水幕、白沫和尾流共用。
      const profile: any[]=[];
      for(let t=-92;t<=172;t+=4){
        const x=geo.waterfall.x+ny*t, y=geo.waterfall.y-nx*t;
        const limits=[1,-1].map((sign: any): any=>{
          let d=0;
          while(d<half*.6 && site.wet(x+nx*sign*d,y+ny*sign*d,-3)) d+=2;
          return -sign*Math.max(0,d-2);
        });
        profile.push([t,...limits]);
      }
      geo.waterfall.profile=profile;
      setCenter([geo.waterfall.x,geo.waterfall.y]);
      plan.radius = Math.max(145, Math.min(340,(right+left)*1.45));
      plan.heading = fall.heading;
      // The trail ends at a viewpoint on a bank, away from the lip.
      if (policy === "trail") {
        const router = makeSiteRouter(site,params,width);
        for (const sign of [-1,1]) {
          const reach = (sign < 0 ? left : right) + 42;
          const overlook = [fall.x+nx*sign*reach,fall.y+ny*sign*reach];
          const direction = fall.heading+sign*Math.PI/2;
          if (site.wet(...overlook,9)) continue;
          const path = router.toEdge(overlook,direction,Math.abs(nx)>Math.abs(ny)?0:1);
          if (path) { pushRoadPath(path,2); plan.portal=overlook; break; }
        }
      }
      return {plan,roads};
    }
    if (RIDGE_WORKS.has(id)) {
      const ridge = traceSiteRidge(site, heading);
      if (ridge) {
        geo.ridgePts = ridge.pts;
        const { candidates, dx, pts } = ridge;
        const at = (x: any): any => {
          const k = clamp((x + half) / dx, 0, pts.length / 2 - 1.001), i = Math.floor(k);
          return mixNumber(pts[i * 2 + 1], pts[i * 2 + 3], k - i);
        };
        geo.passPos = candidates[0]?.pos || null;
        if (policy !== "none") {
          const router = makeSiteRouter(site, params, width);
          for (const pass of candidates.slice(0, 18)) {
            const p = pass.pos.slice(0, 2), normal = Math.PI / 2 + clamp(pass.pos[2], -0.59, 0.59);
            const tracks = [-1, 1].map((s: any, i: any) : any => router.toEdge(p, normal + (i ? 0 : Math.PI), 1,
              (a: any, b: any) : any => [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].every(([x, y]: any) : any => (y - at(x)) * s >= -cell * 0.75), 0.36));
            if (!tracks.every(Boolean)) continue;
            const path = tracks[0].concat(tracks[1].reverse().slice(1));
            geo.passPos = pass.pos;
            pushRoadPath(path, policy === "trail" ? 2 : 0);
            geo.corridorPts = Float32Array.from(path.flat());
            break;
          }
        }
        if (geo.passPos) setCenter(geo.passPos);
      }
      return { plan, roads };
    }
    if (id === "work-tunnel") {
      geo.tunnel = findSiteTunnel(site, heading);
      if (geo.tunnel) {
        const router = makeSiteRouter(site, params, width);
        const { p1, p2, heading: angle } = geo.tunnel;
        setCenter([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]);
        const west = router.toEdge(p1, angle + Math.PI, 0, (a: any, b: any) : any => Math.max(a[0], b[0]) <= p1[0] + cell * 1.15, 0.28);
        const east = router.toEdge(p2, angle, 0, (a: any, b: any) : any => Math.min(a[0], b[0]) >= p2[0] - cell * 1.15, 0.28);
        if (west && east) {
          pushRoadPath(west, 0);
          pushRoadPath(east.slice().reverse(), 0);
          geo.corridorPts = Float32Array.from(west.concat(east.reverse()).flat());
        }
      }
      return { plan, roads };
    }
    if (id === "work-plank-road") {
      // 绝壁栈道：沿北岸绝壁崖脚贴壁平滑追踪贯通全画幅走廊（零硬折角、零压河，两端精准触及画布边界 ±half！）
      const pr = site.input._plankRiver;
      if (pr && pr.line) {
        const raw: any[] = [];
        for (let s = 0; s <= pr.line.length; s += 28) {
          const [rx, ry, tx, ty] = pr.line.at(s);
          const offset = pr.widthAt(s) * 0.5 + 18;
          raw.push(rx + ty * offset, ry - tx * offset);
        }
        if (raw.length >= 6) {
          const smooth = chaikin(raw, 3);
          const clipped = clippedSiteAxis(new LfLine(smooth), half);
          if (clipped && clipped.length >= 4) {
            geo.corridorPts = clipped;
            const midI = ((clipped.length / 4) | 0) * 2;
            setCenter([clipped[midI], clipped[midI + 1]]);
            if (midI + 3 < clipped.length) plan.heading = Math.atan2(clipped[midI + 3] - clipped[midI + 1], clipped[midI + 2] - clipped[midI]);
          }
        }
      }
      return { plan, roads };
    }
    if (CANAL_WORKS.has(id)) {
      const lock=site.input._lock;
      setCenter([lock.x,lock.y]);plan.heading=lock.angle;plan.radius=lock.lockHalf*2.25;
      if(meta.junction) {setCenter(siteBasis(heading).point(-half*.125,0));plan.radius=half*.49;}
      const line: any=new LfLine(site.input.rivers[0].pts.filter((_: any,i: any): any =>i%3!==2));
      geo.corridorPts=meta.junction?Float32Array.from(line.P):clippedSiteAxis(line,half);
      geo.lock={...lock,tows:[],boats:[]};
      const center=line.near(lock.x,lock.y,30).s;
      for(const side of [-1,1]){
        let path: any[]=[];
        for(let s=0;s<=line.length;s+=12){
          const [x,y,tx,ty]=line.at(s);
          let d=0;
          while(d<lock.width*7 && site.fbil(site.fine.wd,x-ty*d*side,y+tx*d*side)<5)d+=2;
          if (meta.junction && d>lock.width*1.12) { if(path.length>=4)geo.lock.tows.push(path);path=[];continue; }
          const q=[x-ty*(d+5)*side,y+tx*(d+5)*side];
          if(Math.max(Math.abs(q[0]),Math.abs(q[1]))>half-6 || !site.segDry(...q,...q,3,2) || site.fbil(site.fine.cd,...q)<5 ||
             path.length && !site.segDry(...path.slice(-2),...q,3,2)){
            if(path.length>=4)geo.lock.tows.push(path);path=[];continue;
          }
          path.push(...q);
        }
        if(path.length>=4)geo.lock.tows.push(path);
      }
      for(const dist of [-260,-170,220]){const [x,y,tx,ty]=line.at(center+dist);if(site.fbil(site.fine.wd,x,y)<-12)geo.lock.boats.push([x,y,Math.atan2(ty,tx)]);}
      
      return { plan, roads };
    }
    const crossing = id === "work-dam" || id === "work-bridge" || id === "work-aqueduct"
      ? measureRiverSpan(site, river, id) : null;
    if (crossing) {
      const { x, y, heading, riverW, span } = crossing;
      if (id === "work-dam") {
        geo.dam = { x, y, heading, riverW, span, shore: crossing.shore };
        setCenter([x,y]);
        plan.radius = Math.max(145, span*.9);
        const router = makeSiteRouter(site, params, width);
        if (router.imported.length) {
          // 河道转弯时，直线距离最近的坝肩可能在对岸。
          for (const bank of crossing.shore) {
            const portal = bank.map(Math.fround);
            for (const { point } of router.imported) {
              const approach = router.route(point, portal);
              if (!approach || approach.length < 2) continue;
              plan.portal = portal;
              pushRoadPath(approach, 2);
              break;
            }
            if (plan.portal) break;
          }
        }
        // 无干道穿过这幅详图时，从坝肩向外找一条能接入区域路网的陆路。
        // 水工署与坝身已在同一坝肩上，沿法线略偏上游出发，避免穿过院落。
        if (!plan.portal) for (const bank of crossing.shore) {
          const portal=bank.map(Math.fround);
          const bearing=Math.atan2(portal[1]-y,portal[0]-x);
          const approach=router.toEdge(portal,bearing-.38);
          if (!approach) continue;
          plan.portal=portal;
          const smooth=chaikin(approach.flat(),2);
          const bends: any[]=[];
          for(let i=0;i<smooth.length;i+=2)bends.push([smooth[i],smooth[i+1]]);
          const clear=bends.every((pt: any,i: any): any =>!i || site.segDry(...bends[i-1],...pt,router.margin,4));
          pushRoadPath(clear ? bends : approach,2);
          break;
        }
        return { plan, roads };
      }
      if (id === "work-bridge") {
        geo.bridge = { x, y, heading: heading + Math.PI / 2, riverW, span };
        plan.radius = Math.max(160, span * .72);
      }
    }
    if (SITE_CROSSINGS.has(id)) {
      const router = makeSiteRouter(site, params, width);
      if (crossing) {
        const { x, y, heading, shore } = crossing, bearing = heading + Math.PI / 2;
        const axis = Math.abs(Math.cos(bearing)) >= Math.abs(Math.sin(bearing)) ? 0 : 1;
        const inRoad = router.toEdge(shore[0], bearing + Math.PI, axis);
        const outRoad = router.toEdge(shore[1], bearing, axis)?.reverse();
        setCenter([x, y]);
        plan.heading = bearing;
        if (inRoad && outRoad) {
          geo.corridorPts = Float32Array.from(inRoad.concat(outRoad).flat());
          if (id !== "work-aqueduct") {
            pushRoadPath(inRoad, 0);
            pushRoadPath(shore, 0, true);
            pushRoadPath(outRoad, 0);
          }
        }
      } else {
        const pivot = pickSitePad(site, 50);
        if (pivot) {
          const axis = Math.abs(Math.cos(heading)) >= Math.abs(Math.sin(heading)) ? 0 : 1;
          const a = router.toEdge(pivot, heading + Math.PI, axis), b = router.toEdge(pivot, heading, axis)?.reverse();
          if (a && b) {
            const full = a.concat(b.slice(1));
            pushRoadPath(full, 0);
            geo.corridorPts = Float32Array.from(full.flat());
            setCenter(pivot);
          }
        }
      }
      return { plan, roads };
    }
    if (id === "work-qanat") geo.qanat = findSiteQanat(site);
    const intake = (id === "work-irrigation" || id === "work-marsh-drain") && measureSiteShore(site,3);
    if (intake) geo.intake = intake;
    const q = geo.qanat, coast = geo.coast;
    const shorePad = coast && [
      coast.x + Math.sin(coast.heading) * Math.min(108, radius * 0.55),
      coast.y - Math.cos(coast.heading) * Math.min(108, radius * 0.55)
    ];
    const pad = (id === "nat-strait" || id === "nat-oasis" || id === "nat-volcano" || id === "nat-summit" || id === "nat-mesa") ? [0, 0]
      : intake ? [intake.x+Math.sin(intake.heading)*44,intake.y-Math.cos(intake.heading)*44]
      : q ? [q.oasisX, q.oasisY] : crossing ? crossing.shore.reduce((a: any, b: any) : any => site.slopeAt(...a) < site.slopeAt(...b) ? a : b) :
      pickSitePad(site, radius, policy === "water", shorePad || undefined, id==="work-polder"?.94:.35);
    if (pad) setCenter(pad);
    if (policy === "water" && coast) plan.heading = coast.heading + Math.PI / 2;
    if (!pad || meta.skipDerivedGates || policy === "none" || policy === "water" || kind === "work" && !site.input.roads.length)
      return { plan, roads };
    const router = makeSiteRouter(site, params, width), center = [plan.cx, plan.cy];
    const compact = kind !== "wonder" && kind !== "heritage";
    const portalR = kind === "heritage" ? 78 : radius + 11, avoidR = portalR + 9;
    const angleTo = (p: any): any => Math.atan2(p[1] - center[1], p[0] - center[0]);
    const bypass = (a: any, b: any) : any => (distPtSeg as any)(...center, ...a, ...b) >= avoidR;
    const target = coast ? coast.heading - Math.PI / 2 : crossing
      ? Math.atan2(center[1] - crossing.y, center[0] - crossing.x) : heading;
    const real = router.imported.slice().sort((a: any, b: any) : any => Math.abs(angDiff(angleTo(a.point), target)) - Math.abs(angDiff(angleTo(b.point), target)));
    const trial = Array.from({ length: 24 }, (_: any, i: any) : any => ({
      point: siteFramePoint(half, center, target + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12)
    }));
    let main: any = null, used: any = null;
    for (const entry of [...real, ...trial]) {
      const angle = angleTo(entry.point), front = [Math.cos(angle), Math.sin(angle)];
      const portal = compact ? center.map(Math.fround) : [
        Math.fround(center[0] + front[0] * portalR), Math.fround(center[1] + front[1] * portalR)
      ];
      const inApproach = (a: any, b: any) : any => compact || bypass(a, b) || [a, b].every(([x, y]: any) : any => {
        const dx = x - center[0], dy = y - center[1];
        return dx * front[0] + dy * front[1] >= portalR - cell * 0.34 &&
          Math.abs(dx * front[1] - dy * front[0]) <= cell * 1.56;
      });
      main = router.route(entry.point, portal, inApproach, 0.25);
      if (!main || main.length < 2) continue;
      plan.portal = portal;
      plan.front = front;
      if (kind === "wonder") plan.heading = angle;
      used = entry;
      pushRoadPath(main, policy === "trail" ? 2 : 0);
      break;
    }
    if (kind === "wonder" && used) {
      const rest = real.filter((e: any): any => e !== used);
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (!a) continue;
        const mate = rest.findIndex((b: any, j: any) : any => j > i && b?.line === a.line);
        const targets = mate < 0 ? [] : [{ point: rest[mate].point, mate }];
        for (const point of main) if (Math.hypot(point[0] - center[0], point[1] - center[1]) > avoidR)
          targets.push({ point, mate: -1 });
        for (const b of targets) {
          if (Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]) < cell) continue;
          const path = router.route(a.point, b.point, bypass, 0.25);
          if (!path || path.length < 2) continue;
          pushRoadPath(path, 2);
          if (b.mate >= 0) rest[b.mate] = null;
          break;
        }
      }
    }
    return { plan, roads };
  }
  // Plan a connected distributor with laterals on buildable ground. The same polygons
  // drive crop rendering and vegetation clearance, including in abandoned schemes.
  // Both city farmland and irrigated basins use the same strip subdivision and plough lines.
  function subdivideFurlong(poly: any,sx: any,sy: any,h: any,fr: any,ang: any,terrace: any,{east,mid,arid,rainwood,enclosed,holdings,rowLength}: any,okAt: any,{fp,foff,ftone,furrows}: any) : any{
    const balk=east ? 1.6 : 1.1;
    const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < poly.length; i += 2) {
      const du = (poly[i] - sx) * ux + (poly[i + 1] - sy) * uy, dv = (poly[i] - sx) * vx + (poly[i + 1] - sy) * vy;
      u0 = Math.min(u0, du);
      u1 = Math.max(u1, du);
      v0 = Math.min(v0, dv);
      v1 = Math.max(v1, dv);
    }
    const shrink: any[] = [];
    {
      const [cx, cy] = centroidOf(poly);
      for (let i = 0; i < poly.length; i += 2) {
        const dx = poly[i] - cx, dy = poly[i + 1] - cy, L = Math.hypot(dx, dy) || 1, m = Math.min(L * 0.3, east ? 2.2 : 3);
        shrink.push(poly[i] - dx / L * m, poly[i + 1] - dy / L * m);
      }
    }
    const clip = area(shrink) > 0 ? shrink : rev(shrink);
    const base = (h >>> 3) % 5;
    let sw: any, segL: any;
    if (arid || rainwood) {
      sw = 13 + 14 * fr();
      segL = 27 + 28 * fr();
    } else if (east) {
      sw = terrace ? 10 + 6 * fr() : 20 + 14 * fr();
      segL = terrace ? 1e9 : 38 + 40 * fr();
    } else if (mid) {
      sw = 26 + 16 * fr();
      segL = 34 + 20 * fr();
    } else if (enclosed) {
      sw = 70 + 50 * fr();
      segL = 1e9;
    } else {
      sw = 12 + 10 * fr();
      segL = 1e9;
    }
    if(rowLength)segL=rowLength;
    if(holdings){sw*=terrace?1.15:1.45+fr()*.72;segL=fr()<.62?1e9:44+fr()*85;}
    for (let v = v0; v < v1; v += sw) {
      if(holdings)sw=clamp(sw*(.79+.42*fr()),terrace?9:17,terrace?32:68);
      const vw = Math.min(sw, v1 - v);
      if (vw < sw * 0.35) break;
      for (let u = u0; u < u1; u += segL) {
        const ue = Math.min(u1, u + segL), a0 = u + balk / 2, a1 = ue - balk / 2, b0 = v + balk / 2, b1 = v + vw - balk / 2;
        if (a1 - a0 < 8) continue;
        const P2 = (aa: any, bb2: any) : any => [sx + ux * aa + vx * bb2, sy + uy * aa + vy * bb2];
        let rect = [...P2(a0, b0), ...P2(a1, b0), ...P2(a1, b1), ...P2(a0, b1)];
        if (area(rect) < 0) rect = rev(rect);
        let q = clipConvex(rect, clip);
        if (q.length < 6 || Math.abs(area(q)) < 90) continue;
        const test = (poly2: any) : any => {
          for (let k = 0, j = poly2.length - 2; k < poly2.length; j = k, k += 2) {
            const x = poly2[j], y = poly2[j + 1], dx = poly2[k] - x, dy = poly2[k + 1] - y;
            const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 7));
            for (let i = 0; i < samples; i++) if (!okAt(x + dx * i / samples, y + dy * i / samples)) return false;
          }
          const [mx, my] = centroidOf(poly2);
          return okAt(mx, my);
        };
        let parts = [q];
        if (!test(q)) {
          parts = [];
          const n2 = Math.max(2, Math.min(8, Math.round((a1 - a0) / Math.max(25, sw * 1.2))));
          for (let s = 0; s < n2; s++) {
            const c0 = a0 + (a1 - a0) * s / n2 + (s ? balk / 2 : 0), c1 = a0 + (a1 - a0) * (s + 1) / n2 - (s < n2 - 1 ? balk / 2 : 0);
            let r2 = [...P2(c0, b0), ...P2(c1, b0), ...P2(c1, b1), ...P2(c0, b1)];
            if (area(r2) < 0) r2 = rev(r2);
            const q2 = clipConvex(r2, clip);
            if (q2.length >= 6 && Math.abs(area(q2)) > 60 && test(q2)) parts.push(q2);
          }
        }
        for (const pp of parts) {
          foff.push(fp.length / 2);
          fp.push(...pp);
          const tone = terrace ? (fr()<.55?5:base) : (base + (fr() < 0.55 ? 0 : 1 + (fr() * 3 | 0))) % 5;
          ftone.push(tone);
          if (furrows && (tone % 2 === 0 || terrace)) {
            const step = terrace ? 3.5 : east ? 4.5 : mid ? 5 : 3.2, [mx, my] = centroidOf(pp);
            for (let off = -vw / 2; off < vw / 2; off += step) {
              const ch = chordConvex(pp, mx + vx * off, my + vy * off, ux, uy);
              if (ch) furrows.push(...ch);
            }
          }
        }
      }
    }
  }
  // 梯田以高程带为地块。先消去比田坎更小的地表起伏，再用相邻等高线围出同一层台面。
  function planTerraces(site: any,plan: any,roads: any,meta: any,seed: any) : any{
    const origin=[plan.cx,plan.cy];
    const R=rng(hash32(seed,"terrace-harvest")), noise=noise2(hash32(seed,"terrace-headlands"));
    const radius=Math.min(1860,site.half*.76), n=407, cell=2*radius/(n-1);
    const x0=origin[0]-radius, y0=origin[1]-radius;
    let z=new Float32Array(n*n);
    const mask=new Float32Array(n*n), band=new Float32Array(n*n);
    const fields: any[]=[], channels: any[]=[], paths: any[]=[],furrows: any[]=[];
    for(const road of roads) for(let i=2;i<road.pts.length;i+=2) paths.push([...road.pts.slice(i-2,i+2),road.w/2+6]);
    // 村寨沿入山路错落布置。先确定院落与支巷，再让各级田头分别收拢到它们旁边。
    let angle=plan.heading, nearest=Infinity;
    for(const [ax,ay,bx,by] of paths) for(const [x,y,tx,ty] of [[ax,ay,bx,by],[bx,by,ax,ay]]) {
      const d=Math.hypot(x-origin[0],y-origin[1]);
      if(d<nearest){nearest=d;angle=Math.atan2(ty-y,tx-x);}
    }
    const basis=siteBasis(angle), local=(x: any,y: any): any =>basis.point(x,y).map((v: any,i: any): any =>v+origin[i]);
    const yards: any[]=[], lanes: any[]=[];
    for(const [u,v] of [[-12,44],[5,-47],[56,38],[-67,-37]]) {
      const [cx,cy]=local(u,v), sign=Math.sign(v);
      const pts=[[-25,-13],[25,-13],[25,13],[-25,13]].flatMap(([x,y]: any): any =>local(u+x,v+y));
      if(site.wet(cx,cy,30) || paths.some(([ax,ay,bx,by,w]: any): any =>distPolySeg(pts,ax,ay,bx,by)<w)) continue;
      const lane=[...local(Math.min(18,Math.max(-18,u)),sign*13),...local(u,sign*21),...local(u,v-sign*12)];
      if(site.wet(lane[2],lane[3],5)) continue;
      yards.push({cx,cy,w:50,d:26,angle,service:"village-cluster",pts,door:sign>0?"north":"south"});
      lanes.push(lane);
      paths.push([...lane.slice(0,4),4],[...lane.slice(2),4]);
    }
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
      const k=j*n+i,x=x0+i*cell,y=y0+j*cell,dx=x-origin[0],dy=y-origin[1];
      const u=basis.along(dx,dy),v=basis.cross(dx,dy);
      z[k]=site.groundAt(x,y);
      // 田寨和入山路保留真实宽度，不用统一轮廓裁切所有梯级。
      let village=Math.hypot(u,v)-30;
      if(Math.abs(u)<120 && Math.abs(v)<104) for(const {cx,cy} of yards) {
        village=Math.min(village,Math.max(Math.abs(basis.along(x-cx,y-cy))-32,Math.abs(basis.cross(x-cx,y-cy))-20));
      }
      let clear=Math.min(site.half-35-Math.max(Math.abs(x),Math.abs(y)),village,
        site.fbil(site.fine.wd,x,y)-12,site.fbil(site.fine.cd,x,y)-10);
      if(clear>0) for(const [ax,ay,bx,by,w] of paths) {
        if(x<Math.min(ax,bx)-w-16 || x>Math.max(ax,bx)+w+16 || y<Math.min(ay,by)-w-16 || y>Math.max(ay,by)+w+16) continue;
        clear=Math.min(clear,distPtSeg(x,y,ax,ay,bx,by)-w);
      }
      mask[k]=clear;
    }
    for(let pass=0;pass<6;pass++) z=blur(z,n);
    let low=Infinity, high=-Infinity, total=0, count=0;
    const suitability=new Float32Array(z.length).fill(-1);
    const reach=Math.round(145/cell);
    for(let j=reach;j<n-reach;j++) for(let i=reach;i<n-reach;i++){
      const k=j*n+i;
      if(mask[k]<=0) continue;
      const gx=(z[k+1]-z[k-1])/(2*cell), gy=(z[k+n]-z[k-n])/(2*cell);
      const slope=Math.hypot(gx,gy);
      if(slope<.006 || slope>.50) continue;
      const dx=i*cell-radius,dy=j*cell-radius;
      const a=reach,b=reach*n;
      const position=z[k]-(z[k-a]+z[k+a]+z[k-b]+z[k+b])*.25;
      const patch=noise(dx/385,dy/370)+.41*noise(dx/173+5,dy/186);
      const effort=Math.hypot(dx,dy)/radius;
      // 远离村寨、坡顶、坡脚及汇水凹地逐渐退耕，坡腰留成连续田带。
      const grade=Math.min(1,(slope-.029)*15,(.46-slope)*8);
      const value=.39+.48*grade+.47*patch-1.17*effort*effort-.063*Math.abs(position);
      suitability[k]=Math.min(value,(slope-.029)*18,(.46-slope)*10,(Math.min(i,j,n-1-i,n-1-j)-reach)/10-.18);
      if(suitability[k]<-.16) continue;
      low=Math.min(low,z[k]); high=Math.max(high,z[k]); total+=slope; count++;
    }
    const interval=Math.max(1.9,23*total/Math.max(1,count),(high-low)/82);
    const first=Math.floor(low/interval);
    const planted=new Uint8Array(n*n), bunds: any[]=[], split=rng(hash32(seed,"terrace-bunds"));
    const span={start:new Int16Array(n),end:new Int16Array(n)};
    for(let level=first;level*interval<high;level++) {
      const base=level*interval, trim=(R()-.5)*.22;
      // 每一级只追踪包含台面的行段，插值需要上下两行的边界。
      span.start.fill(n); span.end.fill(0);
      for(let k=0;k<band.length;k++) {
        const t=(z[k]-base)/interval;
        band[k]=Math.min(t,1-t,mask[k]/24,(suitability[k]-trim)*2.8);
        if(band[k]<=0) continue;
        planted[k]=1;
        const i=k%n,j=(k/n)|0;
        for(let row=j-1;row<=j;row++) {
          span.start[row]=Math.min(span.start[row],i-1);
          span.end[row]=Math.max(span.end[row],i+1);
        }
      }
      const rings: any=marching(band,n,0,span), shelves: any[]=[], holes: any[]=[];
      for(const line of rings) {
        if(line.length<10 || Math.hypot(line[0]-line.at(-2),line[1]-line.at(-1))>.001) continue;
        const pts=chaikinClosed(line.slice(0,-2),1).map((v: any,k: any): any =>(k%2?y0:x0)+v*cell);
        const size=area(pts);
        if(size<0) { holes.push(pts); continue; }
        if(size<980) continue;
        const bounds=bbox(pts), cx=(bounds[0]+bounds[2])/2, cy=(bounds[1]+bounds[3])/2;
        const wet=site.landscape.zone!=="desert" && noise(cx/345,cy/290)+R()*.46>.74;
        const tone=wet ? 5 : Math.floor(R()*5);
        shelves.push({pts,bounds,level,tone,holes:[]});
      }
      for (const hole of holes) {
        const outer=shelves.find((f: any): any=>pointInPoly(hole[0],hole[1],f.pts));
        if(outer) outer.holes.push(hole);
      }
      fields.push(...shelves);
      // 种植行与同一级台面共用高程和遮罩，行尾收在田埂内。
      for(const part of [.27,.52,.77]) for(const row of marching(z,n,base+part*interval,span)){
        let prev: any, next=38+split()*88;
        for(let i=0;i<row.length;i+=2){
          const u=row[i],v=row[i+1],x=x0+u*cell,y=y0+v*cell;
          const k=Math.round(v)*n+Math.round(u), inside=mask[k]>cell && suitability[k]>trim;
          if(inside && prev) {
            furrows.push(...prev,x,y);
            // 沿台面累积长度分户，短埂顺局部坡降跨过一级田面。
            if(part===.52 && (next-=Math.hypot(x-prev[0],y-prev[1]))<=0) {
              const ku=Math.max(1,Math.min(n-2,Math.round(u))), kv=Math.max(1,Math.min(n-2,Math.round(v))), kk=kv*n+ku;
              const gx=(z[kk+1]-z[kk-1])/(2*cell), gy=(z[kk+n]-z[kk-n])/(2*cell);
              const slope=Math.hypot(gx,gy);
              if(slope>1e-4) {
                const scale=Math.min(35,interval*.53/slope)/slope;
                bunds.push(x-gx*scale,y-gy*scale,x+gx*scale,y+gy*scale);
                next=76+split()*117;
              }
            }
          }
          prev=inside?[x,y]:null;
        }
      }
    }
    const bounds=fields.reduce((b: any,f: any): any =>[Math.min(b[0],f.bounds[0]),Math.min(b[1],f.bounds[1]),
      Math.max(b[2],f.bounds[2]),Math.max(b[3],f.bounds[3])],[...origin,...origin]);
    const [l,t,r,b]=bounds;
    const distance=lfDist(planted,n,n,cell);
    const occupied=(x: any,y: any,r: any): any =>{
      const i=Math.round((x-x0)/cell),j=Math.round((y-y0)/cell);
      return i>=0 && i<n && j>=0 && j<n && distance[j*n+i]<r+cell*.8;
    };
    const district={fields,channels,lanes,furrows:Float32Array.from(furrows),bunds:Float32Array.from(bunds),shafts:[],yards,origin,angle,extent:bounds,interval,terrace:true,state:meta.now,
      focus:[(l+r)*.5,(t+b)*.5],radius:Math.max(180,(r-l)*.5,(b-t)*.5)};
    return {district,occupied};
  }
  function planFieldDistrict(site: any, plan: any, geo: any, roads: any, meta: any, seed: any, turn: any) : any{
    const R = rng(hash32(seed, "field-district")), intake = geo.intake, well = geo.qanat;
    const origin = [plan.cx,plan.cy];
    const angle = (well?.heading ?? (meta.proto==="work-polder" ? geo.coast?.heading : null) ?? (intake ? intake.heading-Math.PI/2 : meta.heading ?? 0)) + turn;
    const basis = siteBasis(angle);
    const polder=meta.proto==="work-polder";

      const h=site.half, noise=noise2(hash32(seed,"holdings")), stations=[{u:0,v:0}],step=42;
      const at=(u: any,v: any): any =>{const [x,y]=basis.point(u,v);return [origin[0]+x,origin[1]+y];};
      const level=(pt: any): any =>site.groundAt(...pt);
      // Walk the main leat through gentle land, taking a contour or river-bank bearing at each station.
      for(const sign of [-1,1]){
        let v=0,prev=0;const list: any[]=[];
        for(let u=sign*step;Math.abs(u)<h*2.8;u+=sign*step){
          const last=at(u-sign*step,v),z=level(last);
          let best=Infinity,dy=0;
          for(const dv of [-30,-18,-8,0,8,18,30]){
            const pt=at(u,v+dv),dist=site.fbil(site.fine.wd,...pt),change=level(pt)-z;
            const cost=Math.abs(change)*2+Math.max(0,change)*2+Math.max(0,22-dist)*1.7+
              Math.abs(dv-prev)*.12+Math.abs(dv-18*noise(u/410,sign*3))*.14;
            if(cost<best){best=cost;dy=dv;}
          }
          v+=dy;prev=dy;list.push({u,v});
        }
        if(sign<0)stations.unshift(...list.reverse());else stations.push(...list);
      }
      const low=stations[0].u;
      const position=(u: any,v: any): any =>{
        const s=clamp((u-low)/step,0,stations.length-1.00001),i=Math.floor(s);
        const bend=mixNumber(stations[i].v,stations[i+1].v,s-i);
        const drift=clamp(v/230,-1,1);
        const p=at(u,bend+v),z=level(p);
        const du=level(at(u+36,bend+v))-level(at(u-36,bend+v));
        const cross=level(at(u,bend+v+36))-level(at(u,bend+v-36));
        const slopeTurn=clamp(-du*cross/(18+cross*cross),-.64,.64);
        const bankDrift=(polder?.47:1)*(48*noise(u/310,v/440)+26*Math.sin(v/190+u/620));
        return at(u+drift*(bankDrift+48*slopeTurn),bend+v+
          drift*(36*noise(u/315+6,v/392)+clamp((z-level(at(u,bend)))*.34,-40,40)));
      };
    
    const land=(x: any,y: any): any => Math.max(Math.abs(x),Math.abs(y))<site.half-20 &&
      site.fbil(site.fine.wd,x,y)>5 && site.fbil(site.fine.cd,x,y)>7 && site.slopeAt(x,y)<.39;
    const roadSegs: any[]=[];
    for(const road of roads) for(let i=2;i<road.pts.length;i+=2)roadSegs.push([...road.pts.slice(i-2,i+2),road.w/2+3]);
    const clear=(x: any,y: any): any =>land(x,y)&&!roadSegs.some(([ax,ay,bx,by,w]: any): any =>
      x>=Math.min(ax,bx)-w&&x<=Math.max(ax,bx)+w&&y>=Math.min(ay,by)-w&&y<=Math.max(ay,by)+w&&distPtSeg(x,y,ax,ay,bx,by)<w);
    const segment = (a: any,b: any,check: any) : any => {
      const steps = Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/7));
      for(let i=0;i<=steps;i++) if(!check(mixNumber(a[0],b[0],i/steps),mixNumber(a[1],b[1],i/steps))) return false;
      return true;
    };
    const fields: any[]=[], channels: any[]=[], shafts: any[]=[], bound = (pts: any) : any => bbox(pts.flat());
    const channel = (a: any,b: any,width: any) : any => channels.push({pts:[...a,...b],width});
    const source = intake ? [intake.x,intake.y] : origin;
    if(intake) channel(source,origin,8);
    if(well) {
      for(let i=0;i<=18;i++){
        const t=i/18, x=mixNumber(well.x0,origin[0],t),y=mixNumber(well.y0,origin[1],t);
        if(land(x,y)) shafts.push([x,y]);
      }
    }


    let u=0; const ends: any[]=[];
    const canal: any=meta.proto==="work-tuntian"?new Map([[0,{xy:origin,at:origin}]]):null;
    for(const sign of [-1,1]){
      let p=origin,tip=0;
      for(let s=42;s<site.half*2.25;s+=42){
        const next=position(sign*s,0);
        if(!segment(p,next,land))break;
        const width=Math.max(5,10-s/site.half*2);
        channel(p,next,width);
        if(canal)canal.set(sign*s,{xy:next,from:canal.get(sign*tip),width});
        p=next;tip=s;
      }
      ends.push(sign*tip);u=Math.max(u,sign*tip);
    }
    // Adjacent holdings share a watershed boundary. Trace supply along connected
    // edges back to the main leat. The far margin and plot lengths respond to the bank and slope.
    const pitch=polder?182:160;
    for(const side of [-1,1]){
      const seeds: any[]=[],vertices=new Map(),cells: any[]=[];
      for(let col=Math.floor(ends[0]/pitch)-1;col<=Math.ceil(ends[1]/pitch)+1;col++){
        const along=col*pitch,atBank=position(along,0);
        const width=site.half*clamp(.60+.30*noise(along/490,side*11)+.12*Math.cos(along/355+side)-.55*site.slopeAt(...atBank),.22,.97);
        const spacing=pitch*.91*(.80+.45*R());
        for(let row=0;row<Math.ceil(width/spacing)+1;row++){
          const a=along+(R()-.5)*pitch*.9,b=(row+.18+.64*R())*spacing;
          seeds.push({a,b,outer:b>width,scale:.8+.4*R()});
        }
      }
      function vertex(a: any,b: any): any{
        const key=Math.round(a*100)+','+Math.round(b*100);
        if(!vertices.has(key))vertices.set(key,{a,b,xy:position(a,side*b),edges:[],fed:false});
        return vertices.get(key);
      }
      for(const seed of seeds){
        if(seed.outer || seed.a<ends[0]-pitch || seed.a>ends[1]+pitch)continue;
        // 边缘缺少邻田时仍把地块限制在本地，防止半平面越过空白山地。
        const left=Math.max(ends[0],seed.a-pitch), right=Math.min(ends[1],seed.a+pitch);
        const reach=pitch;
        const near=Math.max(0,seed.b-reach), far=Math.min(site.half*1.05,seed.b+reach);
        if(right<=left || far<=near) continue;
        let poly=[left,near,right,near,right,far,left,far];
        for(const other of seeds){
          const da=seed.a-other.a,db=seed.b-other.b;
          if(other===seed||Math.abs(da)>pitch*3.5||Math.abs(db)>pitch*3.5)continue;
          const k=polder?1.35:1.12;
          poly=clipHalf(poly,(seed.a+other.a)/2,(seed.b+other.b)/2,da,db*k);
          if(poly.length<6)break;
        }
        if(poly.length<6)continue;
        const nodes: any[]=[];
        for(let i=0;i<poly.length;i+=2) nodes.push(vertex(poly[i],poly[i+1]));
        const world=nodes.flatMap((node: any): any=>node.xy);
        const size=Math.abs(area(world)), boundary=perimeter(world);
        if(size<860 || size>pitch*pitch*2.7 || 4*Math.PI*size<.24*boundary*boundary || !isSimple(world)) continue;
        for(let i=0;i<nodes.length;i++){
          const a=nodes[i],b=nodes[(i+1)%nodes.length];
          if(!a.edges.includes(b) && segment(a.xy,b.xy,land)){a.edges.push(b);b.edges.push(a);}
        }
        cells.push(nodes);
      }
      const queue: any[]=[];
      for(const node of vertices.values())if(node.b<.05&&(land as any)(...node.xy)){
        node.fed=true;queue.push(node);
        if(canal)node.bank=canal.get(clamp(Math.round(node.a/step)*step,ends[0],ends[1]));
      }
      for(let i=0;i<queue.length;i++){
        const a=queue[i];
        a.edges.sort((l: any,r: any): any =>site.groundAt(...l.xy)-site.groundAt(...r.xy));
        for(const b of a.edges){
          if(b.fed)continue;b.fed=true;queue.push(b);
          const width=Math.max(2.3,5.4-b.b/site.half*3);
          channel(a.xy,b.xy,width);
          if(canal)b.bank={xy:b.xy,from:a.bank,width};
        }
      }
      for(const nodes of cells){
        if(!nodes.some((n: any): any=>n.fed))continue;
        const ring=nodes.flatMap((n: any): any=>n.xy),mid=centroidOf(ring);
        if(!(clear as any)(...mid)||Math.hypot(mid[0]-origin[0],mid[1]-origin[1])<46)continue;
        let p=ring;
        for(const n of nodes){
          if(!segment(mid,n.xy,clear)){
            let lo=0,hi=1;
            for(let s=0;s<8;s++){const t=(lo+hi)/2;const q=n.xy.map((v: any,i: any): any =>mixNumber(mid[i],v,t));if(segment(mid,q,clear))lo=t;else hi=t;}
            const dx=mid[0]-n.xy[0],dy=mid[1]-n.xy[1];
            p=clipHalf(p,mid[0]-dx*lo*.95,mid[1]-dy*lo*.95,dx,dy);
          }
        }
        for(let factor=.93;factor>=.39;factor-=.13){
          const pts=p.map((v: any,i: any): any =>mixNumber(mid[i%2],v,factor));
          if(pts.length<6 || Math.abs(area(pts))<820)break;
          let ok=true;
          for(let i=0;i<pts.length&&ok;i+=2){
            const q=pts.slice(i,i+2),r=[pts[(i+2)%pts.length],pts[(i+3)%pts.length]];
            ok=segment(q,r,clear)&&segment(mid,q,clear)&&segment(mid,[(q[0]+r[0])/2,(q[1]+r[1])/2],clear);
          }
          if(!ok)continue;
          const bounds=bbox(pts), [x0,y0,x1,y1]=bounds;
          if(fields.some((f: any): any=>{
            const [l,t,r,b]=f.bounds;
            return l<x1 && r>x0 && t<y1 && b>y0 && polysOverlap(pts,f.pts,0);
          }))continue;
          fields.push({pts,bounds});
          if(canal)fields.at(-1).banks=nodes.map((n: any): any=>n.bank).filter(Boolean);
          break;
        }
      }
    }
  
    // Reserve a dry service yard beside the headworks. Test its entire footprint
    // against irrigation lines, crops, roads and the chain of inspection shafts.
    const yards: any[]=[];
    const freeForYard=(x: any,y: any): any =>clear(x,y) && Math.hypot(x-origin[0],y-origin[1])>30 &&
      !channels.some((ch: any): any=>(distPtSeg as any)(x,y,...ch.pts)<ch.width/2+5) &&
      !shafts.some(([a,b]: any): any =>Math.hypot(x-a,y-b)<14) &&
      !fields.some(({pts}: any): any =>pointInPoly(x,y,pts));
    const service=meta.proto==="work-qanat" ? "village-cluster" :
      meta.proto==="work-marsh-drain" ? "levee-yard" : "hydraulic-works";
    if(!canal) for (const [yardU,yardV] of [[-34,54],[-34,-54],[-56,90],[-56,-90],[15,210],[15,-210],[-110,44],[-110,-44],[u+52,37],[u+52,-37],[u+71,0],[u+24,160],[u+24,-160]]) {
      const [cx,cy]=position(yardU,yardV), w=64, d=48;
      const point=(x: any,y: any): any =>{const [dx,dy]=basis.point(x,y);return [cx+dx,cy+dy];};
      let valid=true;
      for(let i=0;valid && i<=8;i++)valid=segment(point(-w/2+w*i/8,-d/2),point(-w/2+w*i/8,d/2),freeForYard);
      if (!valid) continue;
      const pts=[point(-w/2,-d/2),point(w/2,-d/2),point(w/2,d/2),point(-w/2,d/2)].flat();
      yards.push({cx,cy,w,d,angle,service,pts,door:yardV>0?'north':'south'});
      break;
    }
    const points = [origin, ...shafts, ...channels.flatMap((ch: any): any => [ch.pts.slice(0, 2), ch.pts.slice(2)]),
      ...yards.flatMap((yard: any): any => Array.from({length: 4}, (_: any, i: any) : any => yard.pts.slice(i * 2, i * 2 + 2))),
      ...fields.flatMap((f: any): any => [[f.bounds[0], f.bounds[1]], [f.bounds[2], f.bounds[3]]])];
    const [x0,y0,x1,y1]=bound(points);
    return {fields,channels,shafts,yards,origin,angle,extent:[x0,y0,x1,y1],polder,state:meta.now,focus:[(x0+x1)/2,(y0+y1)/2],radius:Math.max(150,(x1-x0)/2,(y1-y0)/2)};
  }
  // 田间路沿真实灌渠的干岸通往渠首；只保留有村院使用的支段。
  function settleFrontier(site: any, plan: any, district: any, roads: any, seed: any) : any{
    const {fields,channels,yards,origin}=district, tracks: any=district.tracks=[], spans: any=district.spans=[];
    const {fine}=site, random=rng(hash32(seed,"frontier-holdings"));
    // 岸路沿用渠堤坡限，完整房基另行检查更严格的坡度。
    const dry=(x: any,y: any,limit: any=.39): any =>site.fbil(fine.wd,x,y)>4 && site.fbil(fine.cd,x,y)>5 && site.slopeAt(x,y)<limit;
    function pass(a: any,b: any,limit?: any) : any{
      const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/5));
      for(let i=0;i<=n;i++) if(!dry(mixNumber(a[0],b[0],i/n),mixNumber(a[1],b[1],i/n),limit)) return false;
      return true;
    }
    const streams=new Grid(105), near: any[]=[];
    for(const ch of channels) (streams.insertBox as any)(ch,...bbox(ch.pts));
    function across(pts: any) : any{
      const [l,t,r,b]=bbox(pts);
      near.length=0;
      streams.query(l-12,t-12,r+12,b+12,near);
      return near;
    }
    function track(a: any,b: any) : any{
      const ax=a[0],ay=a[1],dx=b[0]-ax,dy=b[1]-ay,len=Math.hypot(dx,dy);
      if(len<.001)return;
      const pts: any=[...a,...b];
      tracks.push(pts);
      // 狭渠交叉处架短板桥；河流、湿地与溪谷已在选路时排除。
      for(const {pts:[x,y,u,v],width} of (new Set(across(pts)) as any)) {
        const cross=dx*(v-y)-dy*(u-x);
        if(Math.abs(cross)<1e-6)continue;
        const t=((x-ax)*(v-y)-(y-ay)*(u-x))/cross, s=((x-ax)*dy-(y-ay)*dx)/cross;
        if(t<0||t>=1||s<0||s>=1)continue;
        const h=Math.min(10,(width/2+2)*len*Math.hypot(v-y,u-x)/Math.abs(cross))/len;
        spans.push([ax+dx*Math.max(0,t-h),ay+dy*Math.max(0,t-h),ax+dx*Math.min(1,t+h),ay+dy*Math.min(1,t+h)]);
      }
    }
    // 各支渠共享上游路径。从已连通的岸侧走，不以渠心代替道路。
    function bank(node: any) : any{
      if(node.at!==undefined)return node.at;
      const a=bank(node.from), [x,y]=node.xy, [u,v]=node.from.xy;
      if(!a)return node.at=null;
      const dx=x-u,dy=y-v,len=Math.hypot(dx,dy);
      if(len<2)return node.at=a;
      const side=(a[1]-v)*dx<(a[0]-u)*dy ? -1 : 1;
      for(const k of [side,-side]) {
        const off=k*(node.width/2+3.2)/len, b=[x-dy*off,y+dx*off];
        if(pass(a,b))return node.at=b;
      }
      return node.at=null;
    }
    const candidates: any[]=[];
    let total=0;
    for(const field of fields) {
      const banks=field.banks;
      delete field.banks;
      const size=Math.abs(area(field.pts)), [cx,cy]=centroidOf(field.pts);
      if(site.fine.realm && magicCover(site,cx,cy)===COVER['rock'])continue;
      total+=size;
      if(size<6000 || !banks.length || !dry(cx,cy) || site.slopeAt(cx,cy)>.21)continue;
      const distance=Math.hypot(cx-origin[0],cy-origin[1]);
      if(distance<90)continue;
      const score=random()+Math.min(1,size/30000)*.46-site.slopeAt(cx,cy);
      candidates.push({field,banks,cx,cy,score,distance});
    }
    const count=Math.min(75,Math.max(1,Math.round(total/365000)));
    const spacing=clamp(Math.sqrt(total/count)*.76,180,675);
    candidates.sort((a: any,b: any): any =>(a.distance<340?0:1)-(b.distance<340?0:1)||b.score-a.score);
    const replaced=new Set(),remainder: any[]=[], groups: any[]=[];
    for(const {field,banks,cx,cy} of candidates) {
      // 管理所与粮仓旁优先聚居，田区外围保留零星的农舍。
      const group=groups.find((q: any): any=>Math.hypot(cx-q.cx,cy-q.cy)<spacing);
      if(!group && groups.length>=count)continue;
      if(group && (!group.free || Math.hypot(cx-group.cx,cy-group.cy)>247))continue;
      if(yards.some((q: any): any=>Math.hypot(cx-q.cx,cy-q.cy)<122))continue;
      const index=groups.length, service=group?"village-cluster":!index?"barracks":index%5===2?"warehouse":
        index%7===5?"horse-yard":index%4===3?"courtyard-u":"village-cluster";
      const large=service==="barracks"||service==="warehouse";
      const width=large?(count===1?78:105):74+random()*20, depth=large?width*.74:53+random()*18;
      banks.sort((a: any,b: any): any =>Math.hypot(a.xy[0]-cx,a.xy[1]-cy)-Math.hypot(b.xy[0]-cx,b.xy[1]-cy));
      for(const node of banks) {
        const target=bank(node);
        if(!target)continue;
        const angle=Math.atan2(cy-target[1],cx-target[0])+Math.PI/2;
        const ux=Math.cos(angle),uy=Math.sin(angle);
        const point=(x: any,y: any): any =>[cx+ux*x-uy*y,cy+uy*x+ux*y];
        let placed=false;
        for(const scale of [1,.82,.68]) {
          const w=width*scale,d=depth*scale;
          const pts=[point(-w/2,-d/2),point(w/2,-d/2),point(w/2,d/2),point(-w/2,d/2)].flat();
          if(!pts.every((x: any,j: any): any =>j%2||pointInPoly(x,pts[j+1],field.pts)))continue;
          if(across(pts).some((ch: any): any=>(distPolySeg as any)(pts,...ch.pts)<ch.width/2+8))continue;
          if(roads.some((r: any): any=>(distPolySeg as any)(pts,...r.pts)<r.w/2+5))continue;
          const gate=point(0,d/2);
          let clear=pass(gate,target);
          const n=Math.ceil(w/6);
          for(let i=0;i<=n&&clear;i++)clear=pass(point(w*(i/n-.5),-d/2),point(w*(i/n-.5),d/2),.33);
          if(!clear)continue;
          yards.push({cx,cy,w,d,angle,service,pts,door:"south"});
          if(group)group.free--;
          else groups.push({cx,cy,free:large?3:service==="horse-yard"||index%4===1?1:0});
          track(gate,target);
          for(let q=node;q.from&&!q.used;q=q.from){track(q.at,q.from.at);q.used=true;}
          // 院墙与出入口留白，两侧及院后仍种作物，避免删掉整块耕地。
          replaced.add(field);
          const cut=(poly: any,x: any,y: any,u: any,v: any): any =>(clipHalf as any)(poly,...point(x,y),u*ux-v*uy,u*uy+v*ux);
          const s=w/2+5, mid=cut(cut(field.pts,-s,0,1,0),s,0,-1,0);
          for(const poly of [cut(field.pts,-s,0,-1,0),cut(field.pts,s,0,1,0),cut(mid,0,-d/2-5,0,-1)]) {
            if(poly.length>=6 && Math.abs(area(poly))>=820) remainder.push({pts:poly,bounds:bbox(poly)});
          }
          placed=true;
          break;
        }
        if(placed)break;
      }
    }
    district.fields=fields.filter((f: any): any=>!replaced.has(f)).concat(remainder);
    if(plan.portal&&tracks.length&&Math.hypot(plan.portal[0]-origin[0],plan.portal[1]-origin[1])>.1) {
      const [x,y]=plan.portal, dist=(q: any): any=>Math.hypot(x-q[0],y-q[1]);
      const nearest=tracks.map((q: any): any=>q.slice(2)).sort((a: any,b: any): any =>dist(a)-dist(b)).find((q: any): any=>pass(plan.portal,q));
      if(nearest)track(plan.portal,nearest);
    }
  }
  // Extend only supplied branch tips near the district's receiving river.
  // Use the final wet mask for the mouth, and keep its berms on dry ground.
  function connectFieldBanks(site: any,district: any,roads: any,proto: any): any{
    if(!["work-irrigation","work-marsh-drain","work-tuntian"].includes(proto))return;
    const river=siteRiverLine(site.input.rivers,site.half*1.2);
    if(!river)return;
    const {fields,channels}=district,vertices=new Map(),fine=site.fine;
    for(const ch of channels)for(const i of [0,2]){
      const a=ch.pts.slice(i,i+2),key=a.join(",");
      const vertex=vertices.get(key);
      if(vertex)vertex.degree++;
      else vertices.set(key,{a,from:ch.pts.slice(2-i,4-i),width:ch.width,degree:1});
    }
    const cleared=(x: any,y: any): any =>!fields.some((f: any): any=>x>f.bounds[0]&&x<f.bounds[2]&&y>f.bounds[1]&&y<f.bounds[3]&&pointInPoly(x,y,f.pts))
      && !district.yards.some((q: any): any=>pointInPoly(x,y,q.pts))
      && !roads.some((r: any): any=>{for(let j=2;j<r.pts.length;j+=2)if(distPtSeg(x,y,r.pts[j-2],r.pts[j-1],r.pts[j],r.pts[j+1])<r.w/2+1.5)return true;return false;});
    const mouths: any[]=[],reach=155,cell=fine.cf;
    const tips=[...vertices.values()].filter((v: any): any=>v.degree===1&&v.width<6&&site.fbil(fine.rd,...v.a)<reach);
    tips.sort((a: any,b: any): any =>site.fbil(fine.rd,...a.a)-site.fbil(fine.rd,...b.a));
    for(const {a,from,width} of tips){
      const [x,y]=a,riverPoint=river.line.near(x,y,reach+river.width*1.9);
      if(!riverPoint)continue;
      const [rx,ry]=river.line.at(riverPoint.s);
      const angle=Math.atan2(ry-y,rx-x),incoming=Math.atan2(y-from[1],x-from[0]);
      const z=site.groundAt(x,y);
      let best: any=null;
      const dryRun=(bx: any,by: any): any =>{
        const l=Math.hypot(bx-x,by-y),steps=Math.max(1,Math.ceil(l/3.5));let crest=z;
        for(let i=1;i<steps;i++){
          const tx=mixNumber(x,bx,i/steps),ty=mixNumber(y,by,i/steps);
          if(site.fbil(fine.wd,tx,ty)<-1 || !cleared(tx,ty))return Infinity;
          crest=Math.max(crest,site.groundAt(tx,ty));
        }
        return crest;
      };
      for(const da of [0,.24,-.24,.49,-.49,.74,-.74,1.02,-1.02]){
        const dx=Math.cos(angle+da),dy=Math.sin(angle+da);
        let bank=0,wet=false;
        for(let t=2;t<reach;t+=3){
          const px=x+dx*t,py=y+dy*t;
          if(Math.max(Math.abs(px),Math.abs(py))>=site.half-cell*2)break;
          const sd=site.fbil(fine.wd,px,py);
          if(sd>0){bank=t;continue;}
          if(site.waterKindAt(px+dx*cell,py+dy*cell)!==3 || !river.line.near(px,py,river.width*2+cell))break;
          wet=true;break;
        }
        if(!wet||bank<2)continue;
        const bx=x+bank*dx,by=y+bank*dy,ex=bx+dx*(cell+4),ey=by+dy*(cell+4);
        if(site.waterKindAt(ex,ey)!==3)continue;
        const crest=dryRun(bx,by);
        const riverZ=site.fbil(fine.dem,ex,ey)+site.fbil(fine.depth,ex,ey);
        if(!Number.isFinite(crest)||crest>Math.max(z,riverZ)+2.3 || Math.abs(z-riverZ)>4+bank*.035)continue;
        const score=bank+14*(1-Math.cos(angle+da-incoming))+8*Math.max(0,crest-z);
        if(!best||score<best.score)best={bank:[bx,by],end:[ex,ey],score};
      }
      if(!best)continue;
      const neighbor=mouths.find((q: any): any=>Math.hypot(q.bank[0]-best.bank[0],q.bank[1]-best.bank[1])<42);
      if(neighbor && Number.isFinite((dryRun as any)(...neighbor.bank))){
        channels.push({pts:[...a,...neighbor.bank],width});continue;
      }
      channels.push({pts:[...a,...best.bank],width},{pts:[...best.bank,...best.end],width,openEnd:true});
      mouths.push(best);
    }
  }
  function districtCrops(site: any,district: any,axes: any,seed: any) : any{
    const out: any={fp:[],foff:[],ftone:[],furrows:[]}, hedges: any[]=[];
    const style={holdings:true,east:axes.culture==="east",mid:axes.culture==="mideast",
      arid:site.landscape.zone==="desert",rainwood:site.landscape.zone==="rainforest",enclosed:false};
    for (let i=0;i<district.fields.length;i++) {
      const {pts,tone}=district.fields[i];
      if (district.terrace) {
        out.foff.push(out.fp.length/2);
        out.fp.push(...pts);
        out.ftone.push(tone);
        continue;
      }
      const [x,y]=centroidOf(pts);
      if (site.fine.realm && magicCover(site,x,y)===COVER['rock']) continue;
      const key=hash32(seed,"irrigated-strips",i), rand=rng(key);
      const gx=site.groundAt(x+10,y)-site.groundAt(x-10,y),gy=site.groundAt(x,y+10)-site.groundAt(x,y-10);
      const bank=Math.atan2(pts[3]-pts[1],pts[2]-pts[0]),cross=rand()<.28?Math.PI/2:0;
      const slope=Math.hypot(gx,gy)/20,ang=slope>.065 ? Math.atan2(gy,gx)+Math.PI/2 : bank+cross;
      subdivideFurlong(pts,x,y,key,rand,ang,slope>.13,style,(u: any,v: any): any =>!site.wet(u,v,2),out);
      if (!style.arid && i%4===1) hedges.push(pts[0],pts[1],pts.at(-2),pts.at(-1));
    }
    return {fields:{pts:Float32Array.from(out.fp),off:Uint32Array.from(out.foff),tone:Uint8Array.from(out.ftone)},
      furrows:district.terrace?district.furrows:Float32Array.from(out.furrows),hedges:Float32Array.from(hedges)};
  }
  function plantSiteLandscape(site: any, plan: any, roads: any, meta: any, seed: any, siteGeo: any, terraceOccupied: any) : any{
    const { input, n, cell, half, fine } = site, R = rng(hash32(seed, "site-trees")), nz = noise2(hash32(seed, "woodland"));
    const cover = { n, c: cell, v: new Uint8Array(n * n) }, trees: any[] = [], wet: any[] = [];
    const forest = meta.proto === "magic-grove" || meta.proto === "nat-forest" && !meta.geoMeta.isIce;
    const giants: any[] = [];
    if (forest) siteGeo.oldGrowth=giants;
    const desert = site.landscape.zone === "desert", greenness = input.climate.veg;
    const clearStream = channelClearance(input.hydro.creeks, []);
    const treeBlock = plan.kind==="city" ? 840 : terraceOccupied ? 30 : plan.kind === "wonder" ? plan.radius * 0.72 : plan.kind === "work" || plan.kind === "heritage" ? plan.radius * 0.55 : 0;
    const style = input._siteStyle || null;
    const roadSegments = roads.flatMap(({ pts, w }: any) : any => {
      const lines: any[] = [];
      for (let i = 2; i < pts.length; i += 2) lines.push([pts[i - 2], pts[i - 1], pts[i], pts[i + 1], w / 2]);
      return lines;
    });
    if (siteGeo?.corridorPts && meta.proto === "work-plank-road") {
      const cp = siteGeo.corridorPts;
      for (let i = 2; i < cp.length; i += 2) roadSegments.push([cp[i - 2], cp[i - 1], cp[i], cp[i + 1], 18]);
    }
    // 按地块范围索引避让物。植被只需精算树冠附近的田界、水渠、院落和道路。
    const district = siteGeo.fieldDistrict;
    const obstacles = new Grid(80), nearby: any[] = [];
    function index(points: any, margin: any, test: any) : any{
      const [l,t,r,b] = bbox(points);
      obstacles.insertBox(test, l-margin, t-margin, r+margin, b+margin);
    }
    function pathSegment(ax: any, ay: any, bx: any, by: any, width: any) : any{
      index([ax,ay,bx,by], width, (x: any,y: any,r: any) : any => distPtSeg(x,y,ax,ay,bx,by) < width+r);
    }
    function plot(pts: any, margin: any) : any{
      index(pts, margin, (x: any,y: any,r: any) : any => pointInPoly(x,y,pts) || distPolySeg(pts,x,y,x,y) < r+margin);
    }
    for (const [ax,ay,bx,by,width] of roadSegments) pathSegment(ax,ay,bx,by,width);
    if (siteGeo.landward) {
      const {x,y,heading,lots,paths} = siteGeo.landward;
      const frame = siteBasis(heading);
      const point = (a: any,b: any) : any => {
        const [dx,dy] = frame.point(a,b);
        return [x+dx,y+dy];
      };
      for (const {a,b,w,d} of lots)
        plot([-1,1].flatMap((s: any): any=>[...point(a+s*w/2,b+s*d/2),...point(a-s*w/2,b+s*d/2)]), 2);
      for (const p of paths)
        for (let i=2;i<p.length;i+=2) (pathSegment as any)(...point(p[i-2],p[i-1]),...point(p[i],p[i+1]),6);
    }
    if (district) {
      if (!terraceOccupied) for (const field of district.fields) plot(field.pts, 0);
      for (const yard of district.yards) plot(yard.pts, 2);
      for (const ch of district.channels) (pathSegment as any)(...ch.pts, ch.width/2+2);
      for (const p of district.tracks || []) (pathSegment as any)(...p,3.5);
      for (const [x,y] of district.shafts) pathSegment(x,y,x,y,8);
      for (const [a,b,c,d,e,f] of district.lanes || []) {
        pathSegment(a,b,c,d,2);
        pathSegment(c,d,e,f,2);
      }
    }
    function occupied(x: any, y: any, r: any) : any{
      if (terraceOccupied && terraceOccupied(x,y,r)) return true;
      nearby.length = 0;
      obstacles.query(x-r, y-r, x+r, y+r, nearby);
      for (const test of nearby) if (test(x,y,r)) return true;
      return false;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = site.X(i), y = site.Y(j);
      const bank = site.fbil(fine.wd, x, y), stream = site.fbil(fine.cd, x, y), slope = site.slope[k];
      if (bank < 0) continue;
      const z = site.groundAt(x, y);
      // 垂直自然带谱与地质禁林判定：火山上部与火山口内、高山雪线/裸岩带、方山绝壁禁树禁绿草！
      let rockyZone = false, noTreeZone = style?.proto === "nat-glacier";
      if (fine.strata && site.fbil(fine.strata.weight,x,y) > .43) {
        noTreeZone = !["magic-belfry","nat-pinnacles"].includes(meta.proto);
        rockyZone = !["nat-mangrove","magic-tidemeadow","magic-mistflowers","magic-veil"].includes(meta.proto);
      } else if (style?.proto === "nat-volcano") {
        const rel = z - style.baseZ;
        const r = Math.hypot(x, y);
        if (r < style.rimR * 1.55 || rel > 105 || slope > 0.30) { rockyZone = true; noTreeZone = true; }
      } else if (style?.proto === "nat-summit") {
        const spanZ = Math.max(180, style.peakZ - style.baseZ);
        const rel = z - style.baseZ;
        if (rel > spanZ * 0.25 || slope > 0.35 || z >= input.climate.snowLineM || site.landscape.cover==="ice") { rockyZone = true; noTreeZone = true; }
      } else if (style?.proto === "nat-mesa") {
        const rel = z - style.baseZ;
        if (slope > 0.30 || (rel > 95 && slope > 0.16)) { rockyZone = true; noTreeZone = true; }
        else if (rel > 120) noTreeZone = true;
      } else if (style?.proto === "nat-canyon" || style?.proto === "nat-rift") {
        if (slope > 0.32) { rockyZone = true; noTreeZone = true; }
      }
      const grove = 0.57 * fbm(nz, x / 236, y / 243, 3) + 0.27 * nz(x / 88 + 3.1, y / 99) +
        0.31 * (1 - lfStep(22, 175, Math.min(bank, stream)));
      const riparian = (1 - lfStep(4, 32, bank)) * (1 - lfStep(0.035, 0.15, slope));
      const marsh = (Math.max(input.wetland[k], riparian * 0.76) + grove * 0.25) * (1 - lfStep(0.06, 0.19, slope));
      const inCore = Math.hypot(x - plan.cx, y - plan.cy) < treeBlock;
      const woodland = !inCore && !noTreeZone && slope < 0.4 && bank > 11 && (grove > (input.city.treeCity ? -.39 : forest ? -0.09 : 0.2 - 0.23 * greenness) ||
        desert && site.freshWaterDistance(x, y) < 230 && grove > 0.03);
      const oasisGrove = meta.proto === "nat-oasis" && bank>6 && bank<143 && grove>-.05 && slope<.26;
      const terraceGrove=district?.terrace && !desert && slope<.42 && !site.snowAt(x,y) &&
        (grove+.4*nz(x/162-7,y/168)>.01 || Math.hypot(x-plan.cx,y-plan.cy)<186);
      const soil = fine.realm ? magicCover(site,x,y) : 0;
      if (soil === COVER['rock'] || soil === COVER['barren']) {
        cover.v[k] = soil;
        continue;
      }
      const supports = terraceGrove || oasisGrove || (woodland || soil === COVER['forest']) && supportsTrees(site,x,y);
      cover.v[k] = (rockyZone || slope > 0.48) ? COVER['rock'] : marsh > 0.53 ? COVER['marsh'] :
        supports ? COVER['forest'] : bank < 13 ? COVER['strand'] : desert ? COVER['barren'] : COVER['meadow'];
      if (soil === COVER['marsh'] || (soil === COVER['forest'] && supports)) cover.v[k] = soil;
      if (inCore || noTreeZone || bank < 3 || slope > 0.38) continue;
      const px = clamp(x + (R() - 0.5) * cell * 0.83, -half + 2, half - 2);
      const py = clamp(y + (R() - 0.5) * cell * 0.83, -half + 2, half - 2);
      if(input.city.treeCity && supports) {
        for(let i=0;i<5;i++){
          const u=x+(R()-.5)*cell,v=y+(R()-.5)*cell,r=3.4+R()*5.6;
          if(Math.abs(u)>half || Math.abs(v)>half)continue;
          if(site.rootAt(u,v)>22 || site.wet(u,v,r+1) || occupied(u,v,r) || !clearStream(u,v,r))continue;
          trees.push(u,v,r);
        }
        continue;
      }
      if (forest && slope<.31 && !site.snowAt(px,py)) {
        // 在湿润河谷与低坡形成连片上层树冠，中间留出溪谷和疏林空隙。
        const local = Math.hypot((px-plan.cx)/610,(py-plan.cy)/490);
        const stand = grove + .33*bell(local) + .16*nz(px/342-4,py/333+3);
        if(stand>.15 && R()<.28+.38*stand){
          const radius=18+15*R()+20*lfStep(.23,.67,stand);
          const pad=radius*1.08;
          if(!site.wet(px,py,pad) && clearStream(px,py,pad) &&
             !occupied(px,py,pad) &&
             !giants.some(([gx,gy,gr]: any): any =>Math.abs(gx-px)<100 && Math.hypot(gx-px,gy-py)<.72*(gr+radius))){
            giants.push([px,py,radius,Math.floor(R()*32768)]);
            continue;
          }
        }
      }
      const r = forest ? 5.2 + R()*8.4 + lfStep(.12,.43,grove)*10 : 2.4 + R()*4.5;
      if (occupied(px,py,r) || site.wet(px, py, r + 1) || !clearStream(px, py, r)) continue;
      if (soil === COVER['marsh']) {
        if (R()<.71) wet.push(px,py,r*1.5);
        continue;
      }
      if (fine.realm && !supportsTrees(site,px,py)) continue;
      if (marsh > 0.53 && R() < 0.44) wet.push(px, py, r);
      else if (supports && R() < clamp(0.22 + greenness * 0.6 + grove * 0.48, 0.06, 0.89)) trees.push(px, py, r);
      else if (desert && grove > 0.26 && R() < 0.11 && !site.snowAt(px, py)) trees.push(px, py, Math.min(2.4, r));
    }
    return { cover, trees: Float32Array.from(trees), wetlands: Float32Array.from(wet) };
  }
  // 冰碛、蓝冰擦痕与裂隙的刻线直接取自冰面材质梯度，沿岩壁的碎石则按坡向排布。
  function frostHachures(site: any,seed: any) : any{
    const {nf,cf,realm,wd,cd,dem}=site.fine;
    const {ice,moraine,blue}=realm.frost, {zone,power,seam}=realm;
    const random=rng(hash32(seed,"frost-engraving")), ink: any[]=[], chalk: any[]=[];
    const step=Math.max(3,Math.round(10/cf));
    for(let j=6;j<nf-step-6;j+=step)for(let i=6;i<nf-step-6;i+=step){
      const u=i+random.int(step), v=j+random.int(step), k=u+v*nf;
      if(zone[k]!==3 || power[k]<73 || wd[k]<22 || cd[k]<22)continue;
      const stream=ice[k]>84, crack=stream && seam[k]>53, debris=stream && !crack && moraine[k]>74;
      const f=stream ? (crack ? seam : debris ? moraine : blue) : dem;
      const gx=f[k+1]-f[k-1], gy=f[k+nf]-f[k-nf], len=Math.hypot(gx,gy);
      if(len<(stream?23:cf*.67))continue;
      if(!crack && !debris && random()>(stream ? .23 : .12)) continue;
      const x=u*cf-site.half,y=v*cf-site.half, dx=stream?-gy/len:gx/len,dy=stream?gx/len:gy/len;
      const size=(debris?3:crack?6:9)*(.48+random()*.83), bend=(random()-.5)*1.8;
      const px=dx*size, py=dy*size;
      const strokes=crack || debris || (!stream && gx+gy<0) ? ink : chalk;
      strokes.push(x-px,y-py,x-dy*bend,y+dx*bend,x+px,y+py);
      if(crack || debris) chalk.push(x-px+2*dy,y-py-2*dx,x+dy*(2-bend),y-dx*(2-bend),x+px+2*dy,y+py-2*dx);
    }
    return {ink:Float32Array.from(ink),chalk:Float32Array.from(chalk)};
  }
  function cragHachures(site: any,style: any,seed: any) : any{
    if(site.fine?.realm?.frost)return frostHachures(site,seed);
    if(!style || !["nat-summit","nat-volcano","nat-mesa","nat-glacier","nat-waterfall"].includes(style.proto))return null;
    const rng2=rng(hash32(seed,"crag-engraving")), ink: any[]=[], chalk: any[]=[], half=site.half,step=half/92;
    const z=(x: any,y: any): any =>site.groundAt(x,y), spacing=Math.max(4,site.fine.cf);
    for(let j=-half+step;j<half-step;j+=step)for(let i=-half+step;i<half-step;i+=step){
      const x=i+(rng2()-.5)*step,y=j+(rng2()-.5)*step;
      if(site.wet(x,y))continue;
      const gx=(z(x+spacing,y)-z(x-spacing,y))/(2*spacing),gy=(z(x,y+spacing)-z(x,y-spacing))/(2*spacing);
      const slope=Math.hypot(gx,gy), exposure=(gx*.75+gy*.5)/Math.max(.1,slope);
      const threshold=style.proto==="nat-mesa"?.37:style.proto==="nat-waterfall"?.65:.49;
      if(slope<threshold || rng2()>.65*Math.min(1,slope))continue;
      if(style.proto==="nat-glacier"){
        const B=siteBasis(style.heading);
        if(glacierSection(B.along(x,y),B.cross(x,y),half).ice>.3)continue;
      }
      const d=step*(.48+.95*rng2()),ux=-gx/slope,uy=-gy/slope;
      const dest=exposure>.1?chalk:ink;
      for(let n=0;n<2;n++){
        const sx=x+n*step*.19*uy,sy=y-n*step*.19*ux,sz=d*(1-n*.32);
        if(!site.wet(sx+ux*sz,sy+uy*sz))
          dest.push(sx,sy,sx+ux*sz*.46-uy*.7,sy+uy*sz*.46+ux*.7,sx+ux*sz,sy+uy*sz);
      }
    }
    return {ink:Float32Array.from(ink),chalk:Float32Array.from(chalk)};
  }
  function buildSiteSkeleton(input: any, want: any, variant: any, kind: any, meta: any) : any{
    const t0 = now();
    input = kind==="city" ? shapeLand(input,want) : shapeSiteLand(input, want, meta);
    const { site, stats } = analyse(input), auto = autoAxes(input, stats, want);
    auto.axes.terrain = input.landform.kind;
    if(kind==="city"){auto.axes.culture="sylvan";auto.axes.material="wood";}
    const axes = resolveAxes(want, auto.axes, input), p = resolveParams(axes, input, variant);
    const siteGeo = kind==="city" ? {} : buildSiteGeo(site), { plan, roads } = planSiteAccess(site, p, kind, meta, siteGeo);
    if (site.fine.spring){
      const {nf,cf,dem,wd,depth,spring}=site.fine,rand=rng(hash32(p.seed,"travertine")),points: any[]=[];
      // 只传递钙华陡坎与溢流处的稀疏采样。岸上沿坡刻画，水中按水面落差决定流向。
      for(let j=4;j<nf-7;j+=4)for(let i=4;i<nf-7;i+=4){
        const q=(j+rand.int(4))*nf+i+rand.int(4);
        if(spring[q]<170 || Math.abs(wd[q])>32)continue;
        const water=wd[q]<0;
        if(water ? wd[q]>-6 : wd[q]<4 || rand()>.53)continue;
        const gx=dem[q-1]-dem[q+1]+(water?depth[q-1]-depth[q+1]:0);
        const gy=dem[q-nf]-dem[q+nf]+(water?depth[q-nf]-depth[q+nf]:0);
        if(Math.hypot(gx,gy)<cf*(water?.13:.19))continue;
        points.push(q%nf*cf-site.half-plan.cx,Math.floor(q/nf)*cf-site.half-plan.cy,Math.atan2(gy,gx),wd[q]);
      }
      siteGeo.spring=Float32Array.from(points);
    }
    if (site.fine.strata) siteGeo.topography=site.fine.strata.site;
    if(kind==="wonder" && input.city.deep) {
      siteGeo.topography=LandmarkTerrain.fringe(site.fine,meta,plan.heading,input.city.deep.kind==="cave");
    }
    if (site.fine.ley) siteGeo.ley=site.fine.ley;
    if (site.fine.isles) siteGeo.isles = site.fine.isles;
    if (kind === "natural" && site.fine.realm && ["magic-crystal","magic-ember","magic-miasma"].includes(meta.proto)) {
      const { nf,cf,realm,wd,cd } = site.fine;
      const rnd=rng(hash32(p.seed,"outcrop")), points: number[]=[];
      for(let j=12;j<nf-12;j+=14) for(let i=12;i<nf-12;i+=14) {
        const q=(j+rnd.int(14))*nf+i+rnd.int(14);
        if (wd[q]<18 || cd[q]<10 || realm.seam[q]<138 || realm.power[q]<90) continue;
        points.push((q%nf)*cf-site.half,Math.floor(q/nf)*cf-site.half,realm.seam[q]/255);
      }
      siteGeo.outcrops=Float32Array.from(points);
      if(meta.proto==="magic-ember" && realm.fault){
        const vents: number[]=[],used=new Set<string>(),d=site.half*.119;
        for(let i=0;i<points.length;i+=3){
          const x=points[i],y=points[i+1],cell=Math.floor(x/d)+':'+Math.floor(y/d);
          if(used.has(cell)||rnd()>.105)continue;
          const k=Math.round((y+site.half)/cf)*nf+Math.round((x+site.half)/cf);
          const r=Math.min(wd[k]*.63,cd[k]*.65,10+23*rnd()**2);
          if(r<9 || k<nf || k>=realm.fault.length-nf || realm.zone[k]!==2)continue;
          const F=realm.fault;
          const theta=Math.atan2(F[k+nf]-F[k-nf],F[k+1]-F[k-1])+Math.PI*.5;
          vents.push(x,y,r,theta);used.add(cell);
        }
        siteGeo.vents=Float32Array.from(vents);
      }
    }
    let terraceOccupied: any;
    if (meta.proto==="work-terraces") {
      ({district:siteGeo.fieldDistrict,occupied:terraceOccupied}=planTerraces(site,plan,roads,meta,p.seed));
    } else if (["work-qanat","work-irrigation","work-marsh-drain","work-tuntian","work-polder"].includes(meta.proto)) {
      const turns = siteGeo.intake ? [0,-.42,.42,-.83,.83] : [0,-.47,.47,-.95,.95,-1.52,1.52,Math.PI];
      let best: any;
      for (const turn of turns) {
        const layout = planFieldDistrict(site,plan,siteGeo,roads,meta,p.seed,turn);
        if (!best || layout.fields.length>best.fields.length) best=layout;
        if(best.fields.length>=115)break;
      }
      connectFieldBanks(site,best,roads,meta.proto);
      if(meta.proto==="work-tuntian")settleFrontier(site,plan,best,roads,p.seed);
      siteGeo.fieldDistrict=best;
    }
    const { cover, trees, wetlands } = plantSiteLandscape(site, plan, roads, meta, p.seed, siteGeo, terraceOccupied);
    const { half, n } = site;
    const urban = new Float32Array(n * n);
    const center = [plan.cx, plan.cy];
    const skeleton: any = {
      algo: TOWN_ALGO, key: [TOWN_ALGO, input.key.worldKey, input.key.cityIndex, input.key.year, meta.now || "", meta.segIndex ?? "", variant].join("|"),
      axes: { ...axes, kind: "town", plan: "organic" },
      autoAxes: { ...auto.axes, kind: "town", plan: "organic" },
      landscape: { ...site.landscape, canopy: canopyForm(site.landscape, input.climate.tempC) },
      center, half, params: p, sitePlan: plan, ...(kind==="city"?{treeGates:plan.treeGates}:{siteGeo}), hachures:cragHachures(site,input._siteStyle,p.seed), wonderPrecincts: [],
      city: { kind: "town", plan: "organic", wall: "none", moat: "none", core: "none", suburb: "none", cross: "none", daughterCity: null },
      fort: null, roads, nodes: new Float32Array(0), bridges: [], docks: [], blocks: [],
      terrainImage: terrainImageFine(site, p, input, cover), contours: contourLines(site), water: waterRingsFine(site),
      rivers: site.rivers.map((r: any): any => Float32Array.from(r)), creeks: input.hydro.creeks, creekTips: input.hydro.creekTips,
      shoreLines: shoreRipples(site, true), coastRocks: site.fine.coast?.rocks || new Float32Array(0), reefs: site.fine.coast?.reefs || new Float32Array(0),
      boats: new Float32Array(0), lights: new Float32Array(0), trees, wetlands,
      fields: { pts: new Float32Array(0), off: new Uint32Array(0), tone: new Uint8Array(0) },
      furrows: new Float32Array(0), hedges: new Float32Array(0), labels: [], streets: [],
      waterSide: { riverW: siteGeo.dam?.riverW || siteGeo.bridge?.riverW || stats.riverW, riverNear: stats.riverNear, waterNear: stats.waterNear, builtR: 0, harbor: false, docks: 0 },
      faith: null, stats: { edges: roads.length, blocks: 0, fields: 0, trees: trees.length / 3, windowHalf: half },
      timings: { landform: input.landform.ms, site: +(now() - t0).toFixed(1) }, notes: [...input.derived, ...input.landform.notes]
    };

    if(kind==="city") {
      skeleton.city.treeCity=true;
      skeleton.bridges=roads.filter((r: any): any=>r.bridge);
      skeleton.waterSide.builtR=630;
      Object.assign(skeleton.stats,{gates:skeleton.treeGates.length,bridges:skeleton.bridges.length,nodes:0});
      addRootWalks(site,roads);
    }
    if(input.fortIslet){
      const q=input.fortIslet,B=siteBasis(q.angle),at=(u: any,v: any): any =>{const d=B.point(u,v);return [q.cx+d[0],q.cy+d[1]];};
      let u=q.radius*.55;while(u<q.radius*1.55&&site.fbil(site.fine.wd,...at(u,0))>0)u+=2;
      const poly=Float32Array.from([...at(u-12,-4),...at(u+27,-4),...at(u+27,4),...at(u-12,4)]);
      skeleton.docks.push({poly,kind:"pier"});
      const boat=at(u+20,10);if(site.fbil(site.fine.wd,...boat)<-5)skeleton.boats=Float32Array.from([...boat,q.angle,17,4,0]);
    }
    if (siteGeo.fieldDistrict) {
      Object.assign(skeleton,districtCrops(site,siteGeo.fieldDistrict,axes,p.seed));
      skeleton.stats.fields=skeleton.fields.tone.length;
    }
    return { site, params: p, graph: new RoadGraph(), skeleton, urban, market: center, builtR: 0, fortRaw: null };
  }
  // Cut the inhabited bank before street planning. Endpoints are sampled on
  // existing open water, so bridges, parcels and fleets see the same channel.
  // Preserve each original river entrance through the part of the receiving water
  // that may become island or causeway. Follow open water to the edge of the site.
  function islandMouthClearance(input: any, shoreKind: any, bounds: any) : any{
    const {nf:n, cf, kind, wd} = input.fine;
    const [left,top,right,bottom] = bounds, cols=right-left+1, rows=bottom-top+1, size=cols*rows;
    const index=(i: any): any=>(top+Math.floor(i/cols))*n+left+i%cols;
    const contact=new Uint8Array(size), water=new Uint8Array(size);
    let count=0;
    for(let i=0;i<size;i++){
      const k=index(i);
      if(kind[k]!==shoreKind)continue;
      water[i]=1;
      if((k%n>0 && kind[k-1]===3)||(k%n+1<n && kind[k+1]===3)||kind[k-n]===3||kind[k+n]===3){
        contact[i]=1;count++;
      }
    }
    if(!count)return null;
    const distance=new Float64Array(size).fill(Infinity), next=new Int32Array(size).fill(-1);
    const heap=lfHeap(size*3), directions=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
    for(let i=0;i<size;i++)if(water[i] && (i<cols||i>=size-cols||i%cols===0||i%cols===cols-1)){
      distance[i]=0;heap.push(i,0);
    }
    // An entire lake can fit inside the window. Its deepest open cell receives the inflow.
    if(!heap.size()){
      let deep=-1;
      for(let i=0;i<size;i++)if(water[i]&&(deep<0||wd[index(i)]<wd[index(deep)]))deep=i;
      if(deep>=0){distance[deep]=0;heap.push(deep,0);}
    }
    while(heap.size()){
      const cost=heap.topV(),i=heap.pop();if(cost>distance[i])continue;
      const x=i%cols,y=Math.floor(i/cols);
      for(const [dx,dy] of directions){
        if(x+dx<0||x+dx>=cols||y+dy<0||y+dy>=rows)continue;
        const j=i+dx+dy*cols;
        if(!water[j] || (dx&&dy&&(!water[i+dx]||!water[i+dy*cols])))continue;
        const shoreDepth=Math.max(cf,-wd[index(j)]);
        const d=cost+(dx&&dy?Math.SQRT2:1)*(1+35/shoreDepth);
        if(d>=distance[j])continue;
        distance[j]=d;next[j]=i;heap.push(j,d);
      }
    }
    const clearance=new Float32Array(size).fill(Infinity),h=input.frame.half;
    function protect(i: any,r: any): any{
      const x=i%cols,y=Math.floor(i/cols),reach=Math.ceil((r+24)/cf);
      for(let v=Math.max(0,y-reach);v<=Math.min(rows-1,y+reach);v++)for(let u=Math.max(0,x-reach);u<=Math.min(cols-1,x+reach);u++){
        const j=v*cols+u;
        clearance[j]=Math.min(clearance[j],Math.hypot(u-x,v-y)*cf-r);
      }
    }
    for(let i=0;i<size;i++)if(contact[i]){
      const cells=[i];contact[i]=0;
      for(let j=0;j<cells.length;j++){
        const k=cells[j],x=k%cols,y=Math.floor(k/cols);
        for(const [dx,dy] of directions){
          const q=k+dx+dy*cols;
          if(x+dx<0||x+dx>=cols||y+dy<0||y+dy>=rows||!contact[q])continue;
          contact[q]=0;cells.push(q);
        }
      }
      const cx=cells.reduce((s: any,p: any): any =>s+p%cols,0)/cells.length,cy=cells.reduce((s: any,p: any): any =>s+Math.floor(p/cols),0)/cells.length;
      const center=cells.reduce((a: any,b: any): any =>Math.hypot(a%cols-cx,Math.floor(a/cols)-cy)<Math.hypot(b%cols-cx,Math.floor(b/cols)-cy)?a:b);
      const px=(left+center%cols)*cf-h,py=(top+Math.floor(center/cols))*cf-h;
      let width=4*cf,near=Infinity,riverAxis: any=null;
      for(const river of input.rivers)for(let k=0;k<river.pts.length;k+=3){
        const d=Math.hypot(river.pts[k]-px,river.pts[k+1]-py);
        if(d<near){near=d;width=river.pts[k+2];riverAxis=river.pts;}
      }
      const radius=clamp(width*.56,2*cf,Math.max(2*cf,140));
      for(const k of cells)protect(k,radius*.60);
      // Continue the approach bearing offshore when the original coast allows it.
      // A gently curving fairway takes precedence over the raster's eight grid directions.
      let from: any=null,score=Infinity;
      if(riverAxis)for(let j=0;j<riverAxis.length;j+=3){
        const x=riverAxis[j],y=riverAxis[j+1],gx=Math.round((x+h)/cf),gy=Math.round((y+h)/cf);
        if(gx<0||gx>=n||gy<0||gy>=n||kind[gy*n+gx]!==3)continue;
        const e=Math.abs(Math.hypot(x-px,y-py)-radius*5);
        if(e<score){score=e;from=[x,y];}
      }
      let smooth: any=null;
      if(from){
        const bearing=Math.atan2(py-from[1],px-from[0]);
        for(const turn of [0,-.24,.24,-.49,.49,-.79,.79,-1.1,1.1]){
          let x=center%cols,y=Math.floor(center/cols);const line: any[]=[];
          for(let s=0;s<Math.hypot(cols,rows)*2;s+=.6){
            const ix=Math.round(x),iy=Math.round(y);
            if(ix<0||ix>=cols||iy<0||iy>=rows){smooth=line;break;}
            const p=iy*cols+ix;if(!water[p])break;
            line.push(p);
            const a=bearing+turn*lfStep(0,radius*6,s*cf);
            x+=.6*Math.cos(a);y+=.6*Math.sin(a);
          }
          if(smooth)break;
        }
      }
      if(smooth){
        for(let j=0;j<smooth.length;j++)protect(smooth[j],radius*(1+.36*lfStep(0,radius*5,j*cf*.6)));
        continue;
      }
      let along=0;
      for(let p=center;p>=0;p=next[p]){
        protect(p,radius*(1+.36*lfStep(0,radius*5,along)));
        along+=cf;
      }
    }
    return clearance;
  }
  // 原生河流转弯时，岸线会多次穿过同一条规划线。只开挖本岸连通的渠段。
  function shoreCanals(drafts: any,fine: any,h: any) : any{
    const {kind,nf:n,cf:step}=fine;
    const cell=([x,y]: any): any =>Math.round((y+h)/step)*n+Math.round((x+h)/step);
    const wet=(k: any): any=>kind[k]===1 || kind[k]===3;
    const at=(k: any): any=>[k%n*step-h,Math.floor(k/n)*step-h];
    const spans: any[]=[];
    for(const {pts,w,rank} of drafts){
      let line: any[]=[],lastWet=-1;
      function add(p: any): any{
        const k=cell(p);
        if(wet(k)){
          if(line.length){
            line.push(at(k));
            spans.push({pts:line,w,rank});
            line=[];
          }
          lastWet=k;
        }else{
          if(lastWet>=0)line.push(at(lastWet));
          line.push(p);lastWet=-1;
        }
      }
      add(pts[0]);
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],d=distance2(a,b);
        const steps=Math.ceil(d/(step*.6));
        for(let j=1;j<steps;j++){
          const p=[mixNumber(a[0],b[0],j/steps),mixNumber(a[1],b[1],j/steps)];
          if(wet(cell(p)) || lastWet>=0)add(p);
        }
        add(b);
      }
      if(line.length>1)spans.push({pts:line,w,rank});
    }
    // 交汇点用同一对坐标连接，河口两侧不隔水相连。
    const links=new Map();
    for(const span of spans)for(const p of span.pts){
      if(wet(cell(p)))continue;
      const key=p.join(",");
      if(!links.has(key))links.set(key,[]);
      links.get(key).push(span);
    }
    const visited=new Set();
    let routes: any[]=[],best=0;
    for(const start of spans){
      if(visited.has(start))continue;
      const group=[start];
      visited.add(start);
      let length=0;
      for(const s of group)for(let i=0;i<s.pts.length;i++){
        const p=s.pts[i];
        if(i)length+=distance2(p,s.pts[i-1]);
        for(const q of links.get(p.join(","))||[]){
          if(!visited.has(q)){visited.add(q);group.push(q);}
        }
      }
      if(length>best){best=length;routes=group;}
    }
    const mouths=new Map();
    for(const s of routes)for(const p of [s.pts[0],s.pts.at(-1)]){
      const k=cell(p);
      if(wet(k))mouths.set(k,{x:p[0],y:p[1],kind:kind[k]});
    }
    return {routes,mouths:[...mouths.values()]};
  }
  function shapeWonderBank(input: any, proto: any, variant: any) : any{
    const fine=input.fine, {nf:n, cf:step,kind,dem,depth}=fine, h=input.frame.half;
    const townRadius=Math.sqrt(input.city.population/11000/Math.PI);
    const radius=proto==="city-canal" ? Math.min(h*.34,clamp(townRadius*915,310,1610)) : Math.min(h*.57,Math.max(260,townRadius*770));
    // 先从开渠前的水域取岸点。池塘、湖泊和稍后挖出的人工水道均不能算入河口。
    const canalCity=proto==="city-canal", banks: any[]=[];
    let k0=-1, best=Infinity;
    for(let j=2;j<n-2;j++) for(let i=2;i<n-2;i++){
      const k=j*n+i;
      if(!kind[k] || fine.wd[k]<-step*2 || proto==="city-reef" && kind[k]!==1 || proto==="city-lake" && kind[k]!==2) continue;
      if(canalCity){
        if(kind[k]!==1 && kind[k]!==3)continue;
        banks.push(k);
      }
      const dist=Math.hypot(i*step-h,j*step-h);
      if(dist<best){k0=k;best=dist;}
    }
    if(k0<0 || best>h*.82) return;
    const x0=k0%n*step-h,y0=Math.floor(k0/n)*step-h;
    const read=fineSampler(input), d=step*3;
    let nx=read(fine.wd,x0+d,y0)-read(fine.wd,x0-d,y0), ny=read(fine.wd,x0,y0+d)-read(fine.wd,x0,y0-d);
    const mag=Math.hypot(nx,ny);if(mag<.1) return;nx/=mag;ny/=mag;
    const level=dem[k0]+depth[k0];
    const world=(a: any,b: any): any =>[x0-ny*a+nx*b,y0+nx*a+ny*b];
    if(proto==="city-reef" || proto==="city-lake"){
      const lakeCity=proto==="city-lake", shoreKind=lakeCity?2:1;
      // Masonry islands have flat habitable decks, battered seawalls and narrow
      // causeways. Build these into both water grids before any parcel is selected.
      const islands=lakeCity?[[0,-1.00,.97,.73],[-.65,-.80,.42,.40],[.53,-1.13,.46,.47]]:[[0,-.35,.69,.39],[-.75,-.54,.20,.15],[.76,-.46,.22,.21],[.31,-.91,.29,.18]];
      const links=lakeCity?[[.12,.26,0,-1.00,.062]]:[[0,.27,0,-.35,.052],[0,-.35,-.76,-.55,.035],[0,-.35,.75,-.46,.035],[.13,-.45,.31,-.91,.031]];
      const shoreExtent=radius*(lakeCity?2.3:1.3);
      const left=Math.max(0,Math.floor((x0-shoreExtent+h)/step)),right=Math.min(n-1,Math.ceil((x0+shoreExtent+h)/step));
      const top=Math.max(0,Math.floor((y0-shoreExtent+h)/step)),bottom=Math.min(n-1,Math.ceil((y0+shoreExtent+h)/step));
      const fairway=islandMouthClearance(input,shoreKind,[left,top,right,bottom]);
      let landAdded=0;
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
          const k=j*n+i;if(kind[k]!==shoreKind)continue;
          const dx=(i*step-h-x0)/radius,dy=(j*step-h-y0)/radius,a=-ny*dx+nx*dy,b=nx*dx+ny*dy;
          let edge=-Infinity;
          for(const [u,v,w,d] of islands){
            const ax=Math.abs((a-u)/w),ay=Math.abs((b-v)/d);
            const rim=lakeCity?Math.hypot(ax,ay)+.026*Math.sin(7*a+5*b)+.019*Math.cos(13*b-3*a):Math.max(ax,ay,(ax+ay)*.635);
            edge=Math.max(edge,(1-rim)*Math.min(w,d));
          }
          for(const [ax,ay,bx,by,hw] of links){
            const x=bx-ax,y=by-ay,t=clamp(((a-ax)*x+(b-ay)*y)/(x*x+y*y),0,1);
            edge=Math.max(edge,hw-Math.hypot(a-ax-t*x,b-ay-t*y));
          }
          const dist=edge*radius;if(dist < -step*2)continue;
          let z=level+Math.min(lakeCity?21:6.2,dist*(lakeCity?.12:.66)+1.2);
          if(fairway){
            const margin=fairway[(j-top)*(right-left+1)+i-left];
            z=Math.min(z,level-2.5+margin*.22);
          }
          if(z<=dem[k])continue;
          dem[k]=z;depth[k]=level-z;if(depth[k]<=0){kind[k]=0;landAdded++;}
        }
      if(!landAdded)return;
      siteWaterDistances(fine);
      const {frame}=input;
      // Coarse land in a town represents shore distance and excludes riverbeds.
      const open=Uint8Array.from(kind,(k: any): any=>Number(k===1||k===2));
      const shore=lfDist(open,n,n,step);
      for(let j=0;j<frame.n;j++)for(let i=0;i<frame.n;i++){
        const k=j*frame.n+i,x=i*frame.cell-h,y=j*frame.cell-h;
        const q=Math.round((y+h)/step)*n+Math.round((x+h)/step);
        input.elevation[k]=read(dem,x,y);input.land[k]=open[q]?-50:clamp(shore[q]/3,.1,100);
        input.waterKind[k]=kind[q]===3?0:kind[q];
      }
      input.wonderCitySeat=world(0,-radius*(lakeCity?1:.35));
      input.landform.notes.push(lakeCity?"城区依湖中高地展开，长堤穿过浅滩连接岸上街路。":"近岸礁盘垒成石台，主岛经石堤通岸并连接外围岛台。");
      return;
    }
    const channels: any[]=[],drafts: any[]=[];
    const baseSeed=hash32(input.key.worldSeed,input.key.cityIndex,"water-streets");
    const seed=variant?hash32(baseSeed,variant):baseSeed, R=rng(seed);
    // 选可用低地多、离现有城址近的河岸。局部岸线有弯折时，不沿单个栅格的法向开渠。
    const shoreAngle=Math.atan2(ny,nx);
    let bestAngle=shoreAngle,bestBank=-Infinity;
    for(let k=-5;k<=5;k++){
      const a=shoreAngle+k*.195,dx=Math.cos(a),dy=Math.sin(a);
      let score=-Math.abs(k)*.22;
      for(const u of [-.85,-.48,0,.48,.85])for(const v of [.22,.65,1.15,1.65]){
        const x=x0+radius*(v*dx-u*dy),y=y0+radius*(v*dy+u*dx);
        if(Math.max(Math.abs(x),Math.abs(y))>h*.94){score-=3;continue;}
        const height=read(dem,x,y)-level;
        score+=read(fine.wd,x,y)>10?1-Math.min(1.5,Math.abs(height)/32):-.5;
        score-=Math.hypot(x,y)*.18/radius;
      }
      if(score>bestBank){bestBank=score;bestAngle=a;}
    }
    nx=Math.cos(bestAngle);ny=Math.sin(bestAngle);
    const breadth=1.04+R()*.30, inland=1.85+R()*.36, shear=(R()-.5)*.56;
    const phase=R()*6.28, bend=.046+R()*.077, sweep=.08+R()*.11;
    // 共享曲面使不同等级支汊在同一坐标准确汇合。岸侧伸入原河，远岸顺地势收束。
    function pos(u: any,v: any) : any{
      const bank=u*(1-.24*(v/inland)**3)+shear*v+sweep*Math.sin(v*2.67+phase)
        +bend*Math.sin(4.4*v+1.8*u+phase)+.026*Math.sin(9*v-3*u+phase);
      const rise=v+.14*Math.sin(2.1*u+phase+v)+bend*Math.sin(5*u-1.6*v+phase)+.032*Math.cos(9*u+v);
      const q=world(radius*bank,radius*rise);
      return q.map((value: any): any=>clamp(value,-h+step*6,h-step*6));
    }
    // 先在岸线坐标中确定渠段和交汇点，再对相邻街坊共用的河岸一起采样。
    const cuts: any[]=[];
    function cut(ax: any,ay: any,bx: any,by: any,rank: any) : any{
      const w=Math.max(step*2.15,rank===0?24+R()*12:rank<3?15+R()*7:8+R()*5);
      const vertical=ax===bx, fixed=vertical?ax:ay, start=vertical?ay:ax, end=vertical?by:bx;
      const stops=new Set([start,end]);
      for(const other of cuts){
        if(vertical===other.vertical || other.fixed<start || other.fixed>end || fixed<other.start || fixed>other.end)continue;
        other.stops.add(fixed);stops.add(other.fixed);
      }
      cuts.push({vertical,fixed,start,end,stops,w,rank});
    }
    // 每条支渠只切开已有水路围出的地块，两端必落在两条水路上，或一端直接通向河海。
    const blockSpan=clamp(radius*.32,126,330),first=(R()-.5)*.44;
    function branch(l: any,t: any,r: any,b: any,rank: any): any{
      const width=(r-l)*radius,depth=(b-t)*radius;
      if(rank>6 || Math.min(width,depth)<95 || width*depth<blockSpan*blockSpan*(1.05+R()*1.64))return;
      const vertical=width>depth*(.72+R()*.65);
      const f=.34+.32*R();
      if(vertical){
        const u=mixNumber(l,r,f);
        cut(u,t,u,b,rank);
        branch(l,t,u,b,rank+1);branch(u,t,r,b,rank+1);
      }else{
        const v=mixNumber(t,b,f);
        cut(l,v,r,v,rank);
        branch(l,t,r,v,rank+1);branch(l,v,r,b,rank+1);
      }
    }
    // 相邻河口的干渠在内陆交汇。按河岸宽度、地势和种子错开回水路径，避免外围渠头伸进田野。
    const arms=[first], reaches: any[]=[];
    for(const sign of [-1,1]){
      const span=breadth-sign*first, count=clamp(Math.round(span*radius/(480+R()*270)),1,3);
      for(let j=1;j<=count;j++){
        const u=first+sign*span*(j===count?1:(j+R()*.38-.19)/count);
        const reach=inland*(.79+.21*R()-.35*(j-1)/count);
        if(sign<0){arms.unshift(u);reaches.unshift(reach);}
        else{arms.push(u);reaches.push(reach);}
      }
    }
    const inner=arms.indexOf(first);
    reaches[R()<.5?inner-1:inner]=inland;
    for(let i=0;i<arms.length;i++){
      const u=arms[i],end=Math.max(reaches[i-1]||0,reaches[i]||0);
      cut(u,0,u,end,i===inner?0:Math.abs(i-inner));
    }
    for(let i=0;i<reaches.length;i++){
      const l=arms[i],r=arms[i+1],v=reaches[i];
      cut(l,v,r,v,v===inland?0:2);
      branch(l,0,r,v,2);
    }
    const target=pos(first+.09,inland*.46);
    // 只从未改动的海水和河床选河口，同一弯道上的相邻水巷优先使用不同的入水点。
    const anchors: any[]=[];
    function anchor(pts: any,w: any): any{
      const [x,y]=pts[0];
      let nearest: any,best=Infinity;
      for(const k of banks){
        const a=k%n*step-h,b=Math.floor(k/n)*step-h;
        const d=Math.hypot(a-x,b-y);
        if(d>=best)continue;
        const score=d+Math.max(0,1.8*step+fine.wd[k])*2+
          (anchors.some((m: any): any=>Math.hypot(m.x-a,m.y-b)<Math.max(2*w,step*6))?radius:0);
        if(score<best){best=score;nearest={x:a,y:b};}
      }
      anchors.push(nearest);
      if(nearest.x!==x || nearest.y!==y)pts.unshift([nearest.x,nearest.y]);
    }
    for(const {vertical,fixed,start,stops,w,rank} of cuts){
      const pts: any[]=[],coord=(t: any): any=>vertical?pos(fixed,t):pos(t,fixed);
      let prev=start;
      pts.push(coord(start));
      for(const t of [...stops].sort((a: any,b: any): any =>a-b)){
        if(t===start)continue;
        const n=Math.max(1,Math.ceil((t-prev)*radius/24));
        for(let j=1;j<n;j++)pts.push(coord(mixNumber(prev,t,j/n)));
        pts.push(coord(t));prev=t;
      }
      if(vertical && start===0)anchor(pts,w);
      drafts.push({pts,w,rank});
    }
    const {routes,mouths}=shoreCanals(drafts,fine,h);
    if(mouths.length<2)return;
    // Keep one shore distance across bends and junctions before cutting the inhabited quay terrace.
    const quayDistance=new Float32Array(n*n).fill(Infinity), quayWidth=32, blendWidth=38;
    for(const route of routes){
      const pts=route.pts.flat(),w=route.w,line=new LfLine(pts);
      channels.push({line,w});
      // Rasterise the short channel sections in their local bounding boxes.
      for(let i=2;i<pts.length;i+=2){
        const ax=pts[i-2],ay=pts[i-1],dx=pts[i]-ax,dy=pts[i+1]-ay,dd=dx*dx+dy*dy,reach=w*.5+quayWidth+blendWidth;
        if(!dd)continue;
        const i0=Math.max(0,Math.floor((Math.min(ax,ax+dx)-reach+h)/step)), i1=Math.min(n-1,Math.ceil((Math.max(ax,ax+dx)+reach+h)/step));
        const j0=Math.max(0,Math.floor((Math.min(ay,ay+dy)-reach+h)/step)), j1=Math.min(n-1,Math.ceil((Math.max(ay,ay+dy)+reach+h)/step));
        for(let j=j0;j<=j1;j++)for(let ix=i0;ix<=i1;ix++){
          const k=j*n+ix, x=ix*step-h-ax, y=j*step-h-ay;
          const t=clamp((x*dx+y*dy)/dd,0,1), off=Math.hypot(x-dx*t,y-dy*t);
          if(off>reach) continue;
          // Interpolate the bank at the specified half-width between grid vertices.
          // Adjacent segments take the union, including at junctions and bends.
          const bank=w*.5-off, waterDepth=clamp(bank*.50,-6,3.2);
          if(bank<=0)quayDistance[k]=Math.min(quayDistance[k],-bank);
          if(kind[k] && kind[k]!==3)continue;
          if(bank>0){
            const d=Math.max(waterDepth,kind[k]===3?depth[k]:0);
            dem[k]=Math.min(dem[k],level-d);depth[k]=d;kind[k]=3;
          }
        }
      }
    }
    for(let k=0;k<quayDistance.length;k++){
      const off=quayDistance[k];
      if(kind[k] || !Number.isFinite(off))continue;
      const shoulder=Math.min(off*.48,1.45)+off*.019;
      const blend=lfStep(quayWidth,quayWidth+blendWidth,off);
      dem[k]=mixNumber(level+shoulder,dem[k],blend);
      depth[k]=Math.min(-.01,level-dem[k]);
    }
    let siteCost=Infinity;
    const inset=Math.max(step*1.55,Math.min(48,radius*.037));
    for(let j=2;j<n-2;j+=2)for(let i=2;i<n-2;i+=2){
      const k=j*n+i;if(kind[k])continue;
      const x=i*step-h,y=j*step-h,dist=Math.hypot(x-target[0],y-target[1]);
      if(dist>radius*.5 || dist>siteCost)continue;
      if([[-inset,0],[inset,0],[0,-inset],[0,inset]].some(([dx,dy]: any): any =>read(kind,x+dx,y+dy)>.1))continue;
      const slope=Math.hypot(dem[k+1]-dem[k-1],dem[k+n]-dem[k-n])/(2*step);
      const score=dist+radius*slope*2;
      if(slope<.20 && score<siteCost){siteCost=score;input.wonderCitySeat=[x,y];}
    }
    input.navigation={center:target,radius,seed,mouths,routes:routes.map((r: any): any=>({pts:Float32Array.from(r.pts.flat()),w:r.w,rank:r.rank}))};
    input.wonderCanalSpan=Math.max(...channels.map((ch: any): any=>ch.w))*1.35;
    input.rivers=[...input.rivers,...channels.map(({line,w}: any): any =>siteRiverPoints(line,(): any =>w))];
    siteWaterDistances(fine);
    const f=input.frame;
    for(let j=0;j<f.n;j++)for(let i=0;i<f.n;i++){
      const k=j*f.n+i, x=i*f.cell-h,y=j*f.cell-h;
      input.elevation[k]=read(dem,x,y);
    }
    const waters=[mouths.some((m: any): any=>m.kind===3)?"河流":"",mouths.some((m: any): any=>m.kind===1)?"海域":""].filter(Boolean).join("和");
    input.landform.notes.push("主支渠穿过街坊，经"+mouths.length+"处水口与"+waters+"相通。");
  }
  function shapeHighCity(input: any,proto: any) : any{
    const {fine,frame}=input,{cf,nf,dem,kind}=fine,h=frame.half;
    const read=fineSampler(input), r=Math.min(.72*h,Math.max(320,7.2*Math.sqrt(input.city.population)));
    const angle=Math.atan2(read(dem,0,r*.36)-read(dem,0,-r*.36),read(dem,r*.36,0)-read(dem,-r*.36,0));
    const B=siteBasis(angle),cliff=proto==="city-cliff", nz=noise2(hash32(input.key.worldSeed,input.key.cityIndex,"citadel"));
    for(let j=0;j<nf;j++)for(let i=0;i<nf;i++){
      const k=j*nf+i;if(kind[k])continue;
      const x=i*cf-h,y=j*cf-h,a=B.along(x,y)/r,b=B.cross(x,y)/r;
      const radial=Math.hypot(a,b*.78), v=cliff?a+.095*Math.sin(4*b)+.04*nz(x/210,y/230):1-radial+.04*nz(x/235,y/228);
      const fade=(1-lfStep(.85,1.43,radial))*lfStep(0,95,fine.wd[k]);
      const shelves=cliff? .20*lfStep(-.46,-.36,v)+.52*lfStep(-.12,-.055,v)+.28*lfStep(.27,.35,v):
        .35*lfStep(.04,.14,v)+.32*lfStep(.35,.45,v)+.33*lfStep(.64,.72,v);
      dem[k]+=r*.125*shelves*fade;
    }
    for(let j=0;j<frame.n;j++)for(let i=0;i<frame.n;i++)input.elevation[j*frame.n+i]=read(dem,i*frame.cell-h,j*frame.cell-h);
    recomputeSiteHydro(input, {proto});
  }
  function aqueductCourt(st: any, block: any, kit: any, role: any) : any{
    const ctx = {st, p:st.params, b:block, wallSegments:wallsNearBlock(st, block)};
    const clean = clearRoads(ctx, {poly:Array.from(block.poly)})?.poly;
    const frame = clean && instFrame(ctx, clean, streetFront(block));
    if (!frame) return null;
    const {culture, material, terrain} = st.params.axes;
    const layout = buildInstitutionKit(kit, frame, clean, {culture, wood:material === "wood", terrain, seed:hash32(st.params.seed, role, block.id), civicGround:true});
    if (!layout) return null;
    layout.roofs = layout.roofs.filter((r: any): any => fits(ctx, clean, r.poly));
    const pool = layout.yards.find((y: any): any => y.kind === 4 && fits(ctx, clean, y.poly));
    if (!pool || !layout.roofs.length) return null;
    return {point:centroidOf(pool.poly), assembly:{key:role, name:kit.name, ...validPaths(st, layout)}};
  }
  function urbanDistribution(st: any, blocks: any, center: any, radius: any, tank: any, head: any) : any{
    const {graph:g,site} = st, facilities: any[] = [], pipes: any[] = [], segments = new Set();
    function connection(point: any) : any{
      const [x,y] = point, reach = 95;
      let best: any = null;
      for (const e of g.edgesNear(x-reach,y-reach,x+reach,y+reach)) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const a = node(g,g.ea[e]), b = node(g,g.eb[e]), t = (projSeg as any)(x,y,...a,...b);
        const end = [mixNumber(a[0],b[0],t),mixNumber(a[1],b[1],t)], d = distance2(point,end);
        if (d >= (best?.d ?? reach) || site.groundAt(...end) > head || !site.segDry(x,y,...end,0,4)) continue;
        best = {e,end,d};
      }
      return best;
    }
    const source = connection(tank);
    if (!source) return {facilities,pipes};
    const cost = new Float64Array(g.nodeCount).fill(Infinity), parent = new Int32Array(g.nodeCount).fill(-1);
    const heap = lfHeap(2*g.ea.length+4);
    for (const n of [g.ea[source.e],g.eb[source.e]]) {
      const p = node(g,n);
      if(site.groundAt(...p)>head)continue;
      cost[n] = distance2(source.end,p); heap.push(n,cost[n]);
    }
    while (heap.size()) {
      const d = heap.topV(), n = heap.pop();
      if (cost[n] !== d) continue;
      const a = node(g,n);
      for (const e of g.adj[n]) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const m = g.other(e,n), b = node(g,m), nd = d+distance2(a,b);
        if (nd >= cost[m] || nd > radius*3 || site.groundAt(...b)>head || site.groundAt((a[0]+b[0])/2,(a[1]+b[1])/2)>head || !site.segDry(...a,...b,0,5)) continue;
        cost[m]=nd; parent[m]=n; heap.push(m,nd);
      }
    }
    function outlet(point: any) : any{
      const end = connection(point);
      if (!end) return null;
      if (end.e === source.e) return [tank,source.end,end.end,point];
      const choices = [g.ea[end.e],g.eb[end.e]].filter((n: any): any=>Number.isFinite(cost[n]));
      if (!choices.length) return null;
      let n = choices.sort((a: any,b: any): any =>cost[a]+distance2(node(g,a),end.end)-cost[b]-distance2(node(g,b),end.end))[0];
      const spine: any[]=[];
      while(n>=0){spine.push(node(g,n)); n=parent[n];}
      return [tank,source.end,...spine.reverse(),end.end,point];
    }
    const fountain = plan("街坊泉院",[wing2([.15,.13,.70,.30])],
      [stone2([.13,.36,.87,.88]),water2([.30,.46,.70,.67])],[[[.51,.98],[.51,.82]]]);
    const roles = [{key:"hammam",title:"公共浴场",kit:hammam[0],cap:2800,min:420},
      ...Array.from({length:radius>500?3:2},(): any =>({key:"fountain",title:"街坊取水泉",kit:fountain,cap:630,min:155}))];
    for(const role of roles){
      const candidates = blocks.filter((b: any): any=>b.kind===BLOCK_KIND.res&&!b.village&&!b.role&&!b.assembly&&!b.riverFrontage)
        .map((b: any): any=>({b,xy:centroidOf(b.poly)})).filter(({xy}: any): any =>distance2(xy,center)<radius*.95 && distance2(xy,tank)>35
          && site.groundAt(...xy)<head && facilities.every((f: any): any=>distance2(xy,f.point)>Math.min(110,radius*.17)))
        .sort((a: any,b: any): any =>{const rank=(o: any): any=>Math.abs(distance2(o.xy,center)-radius*(role.key==="hammam"?.24:.50))+.16*distance2(tank,o.xy);return rank(a)-rank(b);});
      for(const {b} of candidates){
        const parcel=planFrontage(b,role.min,role.cap,site);
        if(!parcel)continue;
        const fit=aqueductCourt(st,parcel.lot,role.kit,role.key);
        if(!fit || site.groundAt(...fit.point)>head)continue;
        const route=outlet(fit.point);
        if(!route)continue;
        const lot=commitFrontage(blocks,b,parcel);
        Object.assign(lot,{kind:BLOCK_KIND.civic,role:role.key,assembly:fit.assembly});
        facilities.push({block:lot.id,role:role.key,title:role.title,point:fit.point,route});
        for(let i=1;i<route.length;i++){const a=route[i-1],b=route[i],key=[a.join(","),b.join(",")].sort().join("|");
          if(distance2(a,b)>.2&&!segments.has(key)){segments.add(key);pipes.push([...a,...b]);}}
        break;
      }
    }
    return {facilities,pipes};
  }
  function planUrbanAqueduct(site: any,blocks: any,roads: any,fields: any,center: any,radius: any,fort: any,g: any,p: any): any{
    const st={site,graph:g,params:p,skeleton:{fort}};
    const cistern=plan("分水池院",[hall2([.12,.11,.82,.27]),shed([.10,.43,.26,.78],1)],
      [water2([.35,.37,.85,.73]),stone2([.29,.77,.88,.88])],[[[.52,.98],[.52,.83]]]);
    const courts=blocks.filter((b: any): any=>b.kind===BLOCK_KIND.res && !b.role && !b.assembly && !b.stronghold && !b.village && !b.riverFrontage && b.area>=440)
      .map((b: any): any=>{const [x,y]=centroidOf(b.poly);return {b,offset:Math.abs(Math.hypot(x-center[0],y-center[1])/radius-.78)};})
      .sort((a: any,b: any): any =>a.offset-b.offset).slice(0,48).map((q: any): any=>q.b)
      .map((b: any): any=>{const parcel=planFrontage(b,300,2600,site);const fit=parcel&&aqueductCourt(st,parcel.lot,cistern,"cistern");
        return fit&&{b,parcel,fit,xy:fit.point};}).filter(Boolean)
      .sort((a: any,b: any): any =>Math.hypot(b.xy[0]-center[0],b.xy[1]-center[1])-Math.hypot(a.xy[0]-center[0],a.xy[1]-center[1]));
    if(!courts.length)return null;
    const wet=(x: any,y: any): any =>site.fbil(site.fine.wd,x,y);
    const developed=(x: any,y: any): any =>blocks.some((b: any): any=>x>=b.bbox[0]-3&&x<=b.bbox[2]+3&&y>=b.bbox[1]-3&&y<=b.bbox[3]+3&&pointInPoly(x,y,b.poly));
    let best: any=null;
    for(const court of courts.slice(0,9)){
      const [cx,cy]=court.xy,bearing=Math.atan2(cy-center[1],cx-center[0]),target=site.groundAt(cx,cy);
      for(const reach of [.68,1.05,1.42])for(let ray=-5;ray<=5;ray++){
        const a=bearing+ray*.19, dist=Math.max(330,Math.min(radius,site.half*.6))*reach;
        const x=cx+Math.cos(a)*dist,y=cy+Math.sin(a)*dist;
        if(Math.max(Math.abs(x),Math.abs(y))>site.half-48 || wet(x,y)<14 || developed(x,y))continue;
        const z=site.groundAt(x,y),head=z-target-dist*.001;
const water=site.fbil(site.fine.cd,x,y);
        const hollow=Math.max(0,(site.groundAt(x+32,y)+site.groundAt(x-32,y)+site.groundAt(x,y+32)+site.groundAt(x,y-32))/4-site.groundAt(x,y));
        const lift=Math.max(0,8-head);
        const relief=Math.min(head,22);
        let open=0;for(let i=1;i<13;i++){const t=i/13;if(!developed(x+(cx-x)*t,y+(cy-y)*t))open++;}
        const score=open*2.4+relief*1.7+Math.min(dist/95,15)-Math.min(26,water*.15)-lift*4+Math.min(hollow,4)*2;
        if(!best||score>best.score)best={score,court,src:[x,y],z,target,dist,lift};
      }
    }
    if(!best)return null;
    const {court,src,z,target,dist}=best, tank=court.xy;
    const blocked=(x: any,y: any): any =>developed(x,y)||roads.some((r: any): any=>(distPtSeg as any)(x,y,...r.pts)<r.w*.5+3)||
      (fort?.walls||[]).some((w: any): any=>{for(let i=2;i<w.pts.length;i+=2)if((distPtSeg as any)(x,y,...w.pts.slice(i-2,i+2))<w.w*.5+5)return true;return false;});
    const spans: any[]=[], feed: any[]=[], count=Math.max(2,Math.ceil(dist/18));
    const z0=z+best.lift+1,z1=Math.min(z0-dist*.001,target+8);
    const stations=Array.from({length:count+1},(_: any,i: any): any =>{
      const t=i/count,x=mixNumber(src[0],tank[0],t),y=mixNumber(src[1],tank[1],t);
      return {x,y,height:mixNumber(z0,z1,t)-site.groundAt(x,y),pier:!blocked(x,y)&&wet(x,y)>2};
    });
    for(let i=1;i<=count;i++){
      const a=stations[i-1],b=stations[i],x=(a.x+b.x)/2,y=(a.y+b.y)/2;
      if(developed(x,y)||Math.min(a.height,b.height)<-.3)continue;
      spans.push({line:[a.x,a.y,b.x,b.y],arc:Math.max(a.height,b.height)>2.4,pier:a.pier});
    }
    const plots: any[]=[];
    for(let i=0;i<fields.off.length;i++){
      const p=fields.pts.subarray(fields.off[i]*2,(fields.off[i+1]??fields.pts.length/2)*2);
      if(p.length<6)continue;
      let bestVertex: any=null,d=Infinity;
      for(let j=0;j<p.length;j+=2){const len=Math.hypot(p[j]-tank[0],p[j+1]-tank[1]);if(len<d){d=len;bestVertex=[p[j],p[j+1],p[(j+2)%p.length],p[(j+3)%p.length]];}}
      if(d<radius*1.55 && site.groundAt(bestVertex[0],bestVertex[1])<z1-.2)plots.push({d,edge:bestVertex});
    }
    plots.sort((a: any,b: any): any =>a.d-b.d);const outlets: any[]=[];
    for(const {edge} of plots){
      if(outlets.some((p: any): any=>Math.hypot(p[0]-edge[0],p[1]-edge[1])<85))continue;
      const end=edge.slice(0,2),n=Math.max(1,Math.ceil(Math.hypot(end[0]-tank[0],end[1]-tank[1])/12));
      let prev=tank;
      for(let i=1;i<=n;i++){const next=[mixNumber(tank[0],end[0],i/n),mixNumber(tank[1],end[1],i/n)],x=(prev[0]+next[0])/2,y=(prev[1]+next[1])/2;
        if(!blocked(x,y)&&wet(x,y)>3&&site.groundAt(x,y)<z1)feed.push([...prev,...next]);
        prev=next;}
      feed.push(edge);outlets.push(end);if(outlets.length===3)break;
    }
    const tankLot=commitFrontage(blocks,court.b,court.parcel);
    Object.assign(tankLot,{kind:BLOCK_KIND.civic, role:"cistern", assembly:court.fit.assembly});
    const network=urbanDistribution(st,blocks,center,radius,tank,z1);
    return {src,tank,tankBlock:tankLot.id,spans,feed,outlets,...network,lift:best.lift,grade:[z0,z1]};
  }
  // 岸线先成街，街与街之间落桥，再把每块可建的陆地交还普通城市分坊程序。
  function weaveQuays(site: any,nav: any,g: any,p: any,segOK: any,reservedClear: any,urbanAt: any) : any{
    const {nf,cf,wd}=site.fine,[cx,cy]=nav.center,R=nav.radius;
    const lane=clamp(p.wLane,3.2,5.2),margin=lane/2+.55;
    const active=(x: any,y: any): any =>Math.hypot(x-cx,y-cy)<R*1.46 && urbanAt(x,y)>.19;
    const parallel=(x: any,y: any,a: any,b: any): any =>{
      const dx=a-x,dy=b-y,len=Math.hypot(dx,dy);
      for(const e of g.edgesNear(Math.min(a,x)-12,Math.min(b,y)-12,Math.max(a,x)+12,Math.max(b,y)+12)){
        const i=g.ea[e],j=g.eb[e],vx=g.x[j]-g.x[i],vy=g.y[j]-g.y[i];
        if(Math.abs(vx*dy-vy*dx)>len*Math.hypot(vx,vy)*.36)continue;
        if(distPtSeg((x+a)/2,(y+b)/2,g.x[i],g.y[i],g.x[j],g.y[j])<g.ew[e]*.5+margin+1.7)return true;
      }
      return false;
    };
    const startNode=g.nodeCount;
    for(const shore of marching(wd,nf,Math.max(8.5,cf*1.95))){
      if(shore.length<12)continue;
      const pts=douglas(shore.map((a: any): any=>a*cf-site.half),Math.max(2,cf*.72));
      let prev=-1;
      for(let i=2;i<pts.length;i+=2){
        const x=pts[i-2],y=pts[i-1],u=pts[i],v=pts[i+1];
        if(!active((x+u)/2,(y+v)/2) || !segOK(x,y,u,v,margin,3) || parallel(x,y,u,v)){
          prev=-1;continue;
        }
        if(prev<0)prev=g.locate(x,y,2);
        prev=g.addSegment(prev,u,v,lane,2,false,1.5);
      }
    }
    // 沿河街遇旧街错开时用短巷接通，切勿跨水把两块陆地平接在一起。
    const anchors=g.nodeCount;
    for(let i=startNode;i<anchors;i++){
      const dead=g.degree(i)===1;
      if(!dead && (i%4 || g.degree(i)!==2))continue;
      const x=g.x[i],y=g.y[i],reach=dead?64:46;
      let best: any=null;
      for(const e of g.edgesNear(x-reach,y-reach,x+reach,y+reach)){
        const a=g.ea[e],b=g.eb[e];
        if(g.ebridge[e] || i===a || i===b || !dead && a>=startNode && b>=startNode)continue;
        if(g.edgeBetween(i,a)>=0 || g.edgeBetween(i,b)>=0)continue;
        const t=projSeg(x,y,g.x[a],g.y[a],g.x[b],g.y[b]);
        const u=g.x[a]+t*(g.x[b]-g.x[a]),v=g.y[a]+t*(g.y[b]-g.y[a]),d=Math.hypot(x-u,y-v);
        if(d<2 || d>reach || best && d>=best.d || g.minAngleAt(i,u-x,v-y)<.57 || !segOK(x,y,u,v,margin,3))continue;
        best={u,v,d};
      }
      if(best)g.addSegment(i,best.u,best.v,lane,2,false,.15);
    }
    // 只有两端已有堤街且跨距覆盖真实水面时才能落桥。先接孤岛，再补街口缺口。
    const crossings: any[]=[],chosen: any[]=[];
    for(let e=0;e<g.ea.length;e++)if(g.alive[e] && g.ebridge[e])
      chosen.push([(g.x[g.ea[e]]+g.x[g.eb[e]])/2,(g.y[g.ea[e]]+g.y[g.eb[e]])/2]);
    for(const r of nav.routes){
      const line=new LfLine(Array.from(r.pts));
      for(let s=24;s<line.length-16;s+=24){
        const [x,y,dx,dy]=line.at(s);
        if(!active(x,y) || site.fbil(wd,x,y)>-1)continue;
        const length=r.w*.5+22,near=g.edgesNear(x-length,y-length,x+length,y+length);
        const bank=(sign: any): any=>{
          let first: any=null;
          for(const e of near){
            if(g.ebridge[e])continue;
            const a=g.ea[e],b=g.eb[e],ax=g.x[a],ay=g.y[a],bx=g.x[b],by=g.y[b];
            const hit=segX(x,y,x-dy*sign*length,y+dx*sign*length,ax,ay,bx,by);
            if(!hit || first && hit[0]>=first.t)continue;
            const u=x-dy*sign*length*hit[0],v=y+dx*sign*length*hit[0];
            if(site.fbil(wd,u,v)<2.1)continue;
            first={t:hit[0],u,v,a,corner:Math.min(Math.hypot(u-ax,v-ay),Math.hypot(u-bx,v-by))};
          }
          return first;
        };
        const a=bank(-1),b=bank(1);
        if(!a || !b || !reservedClear(a.u,a.v,b.u,b.v,3.5))continue;
        const length2=Math.hypot(a.u-b.u,a.v-b.v);
        if(length2>r.w+31 || length2<r.w*.68)continue;
        crossings.push({a,b,x,y,w:r.rank<2?6.8:4.6,score:length2-r.w+Math.min(12,Math.min(a.corner,b.corner))+Math.hypot(x-cx,y-cy)/R*6});
      }
    }
    crossings.sort((a: any,b: any): any =>a.score-b.score);
    const parent=Array.from({length:g.nodeCount},(_: any,i: any): any =>i);
    const root=(n: any): any=>{while(parent[n]!==n)n=parent[n]=parent[parent[n]];return n;};
    for(let i=0;i<g.ea.length;i++)if(g.alive[i])parent[root(g.ea[i])]=root(g.eb[i]);
    let count=0;
    for(const {a,b,x,y,w} of crossings){
      const isolated=root(a.a)!==root(b.a);
      if(chosen.some(([u,v]: any): any =>Math.hypot(u-x,v-y)<(isolated?48:156)))continue;
      const i=g.locate(a.u,a.v,.25),j=g.locate(b.u,b.v,.25);
      if(i===j || !g.degree(i) || !g.degree(j) || g.firstHit(i,g.x[j],g.y[j])?.t<.999)continue;
      if(g.link(i,j,w,2,true)<0)continue;
      parent[root(a.a)]=root(b.a);chosen.push([x,y]);count++;
    }
    // 堤街靠近既有街网时接回最近的可达边。只有真正隔着一条窄水巷时才上桥。
    const joined=new Set();
    const components: any[]=[];
    for(let i=0;i<g.nodeCount;i++)if(g.degree(i) && !joined.has(i)){
      const group=connectedNodes(g,i);
      for(const node of group)joined.add(node);
      components.push(group);
    }
    components.sort((a: any,b: any): any =>b.size-a.size);
    const main=components[0];
    for(let pass=0;pass<2;pass++)for(const group of components.slice(1)){
      let best: any=null;
      for(const i of group){
        const x=g.x[i],y=g.y[i];
        if(main.has(i) || !active(x,y))continue;
        for(const e of g.edgesNear(x-115,y-115,x+115,y+115)){
          const a=g.ea[e],b=g.eb[e];
          if(g.ebridge[e] || !main.has(a) || !main.has(b))continue;
          const t=projSeg(x,y,g.x[a],g.y[a],g.x[b],g.y[b]);
          const u=g.x[a]+(g.x[b]-g.x[a])*t,v=g.y[a]+(g.y[b]-g.y[a])*t;
          const len=Math.hypot(u-x,v-y);
          if(len<1 || len>115 || best && len>=best.score || g.minAngleAt(i,u-x,v-y)<.50)continue;
          if(!reservedClear(x,y,u,v,3) || g.firstHit(i,u,v)?.t<.999)continue;
          const bridge=!segOK(x,y,u,v,margin,3);
          if(bridge){
            if(len>58 || site.fbil(wd,x,y)<2 || site.fbil(wd,u,v)<2 || site.fbil(wd,(x+u)/2,(y+v)/2)>-1)continue;
            if(!nav.routes.some((r: any): any=>r.pts.some((px: any,k: any): any =>k%2===0 && Math.hypot(px-(x+u)/2,r.pts[k+1]-(y+v)/2)<18)))continue;
          }
          const score=len+(bridge?16:0);
          if(!best || score<best.score)best={i,u,v,bridge,score};
        }
      }
      if(!best)continue;
      const j=g.locate(best.u,best.v,.15);
      if(!g.degree(j) || g.link(best.i,j,best.bridge?4.6:lane,2,best.bridge)<0)continue;
      if(best.bridge)count++;
      main.add(j);for(const n of group)main.add(n);
    }
    // 无法接入且只由新堤街组成的碎段不铺路；独立的既有村路和渡口不动。
    for(const group of components.slice(1)){
      if([...group].some((i: any): any=>main.has(i) || i<startNode))continue;
      for(const i of group)for(const e of [...g.adj[i]]){
        if(g.ebridge[e])count--;
        g.removeEdge(e);
      }
    }
    nav.bridges=count;
    // 按可建面实际长边拆坊。桥面、水面和保留地不参与分户。
    const typical=clamp(p.blockLen*p.blockDepth,2500,5500);
    for(let pass=0;pass<7;pass++){
      let split=0;
      for(const nodes of g.faces()){
        if(nodes.length<3 || nodes.length>150 || !nodes.some((i: any): any=>i>=startNode))continue;
        const poly=nodes.flatMap((i: any): any=>[g.x[i],g.y[i]]),size=area(poly);
        if(size<typical*2.28 || size>R*R*.44)continue;
        const [u,v]=centroid(poly);
        if(!active(u,v) || site.fbil(wd,u,v)<2)continue;
        const cut=streetAcross({poly,nodes,area:size},g,(x,y,a,b)=>segOK(x,y,a,b,margin,3),typical,lane);
        if(!cut)continue;
        const {a,b}=cut,from=g.locate(a.x,a.y,.15);
        if(g.addSegment(from,b.x,b.y,lane,2,false,.15)!==from)split++;
      }
      if(!split)break;
    }
  }
  function buildCanalFrontages(site: any,navigation: any,blocks: any,nearRoad: any,precincts: any,fort: any,wealthAt: any,urbanAt: any): any{
    const index=new Grid(72),parcels: any[]=[],walls: any[]=[];
    function reserve(poly: any): any{const id=parcels.length;parcels.push(poly);(index.insertBox as any)(id,...bbox(poly));}
    for(const block of blocks)reserve(block.poly);
    for(const p of precincts)reserve(p.ring);
    for(const wall of fort?.walls||[])for(let i=2;i<wall.pts.length;i+=2)walls.push([wall.pts[i-2],wall.pts[i-1],wall.pts[i],wall.pts[i+1],wall.w]);
    const seen=new Int32Array(parcels.length+14000);let mark=0,created=0;
    for(const [i,r] of navigation.routes.entries()){
      const line=new LfLine(Array.from(r.pts)),R=rng(hash32(navigation.seed,"quays",i));
      for(const sign of [-1,1])for(let station=13;station<line.length-12;){
        const frontage=8+R()*16,depth=12+R()*17;
        const [x,y,tx,ty]=line.at(station),nx=-sign*ty,ny=sign*tx;station+=frontage+1.2+2*R();
        let bank=r.w*.34;
        while(bank<r.w*1.7&&site.fbil(site.fine.wd,x+nx*bank,y+ny*bank)<4)bank+=2;
        if(bank>=r.w*1.7)continue;
        const cx=x+nx*(bank+depth/2+2),cy=y+ny*(bank+depth/2+2);
        if(Math.max(Math.abs(cx),Math.abs(cy))>site.half-35 || urbanAt(cx,cy)<.17)continue;
        const poly: any=Float32Array.from(box(cx,cy,tx,ty,frontage,depth)),bb=bbox(poly);
        if(!site.polyDry(poly,.5,2) || nearRoad(poly,2))continue;
        if(walls.some(([ax,ay,bx,by,w]: any): any =>distPolySeg(poly,ax,ay,bx,by)<w/2+2))continue;
        const hits: any[]=[];index.query(bb[0]-2,bb[1]-2,bb[2]+2,bb[3]+2,hits,seen,++mark);
        if(hits.some((id: any): any=>polysOverlap(poly,parcels[id],2)||pointInPoly(cx,cy,parcels[id])))continue;
        reserve(poly);
        const wharfEdge = sign === 1 ? 0 : 2;
        const cargo = r.w >= 13 && frontage >= 17 && hash32(i,sign,Math.round(station)) % 5 === 0;
        const edgeCls = new Uint8Array(4).fill(255);
        edgeCls[wharfEdge] = r.w >= 13 ? 0 : 1;
        blocks.push({id:blocks.length,kind:cargo ? BLOCK_KIND.harbor : BLOCK_KIND.res,poly,face:poly,bbox:bb,edgeCls,area:frontage*depth,
          density:clamp(urbanAt(cx,cy),.25,.98),wealth:wealthAt(cx,cy),wonderQuarter:"city-canal",wharfEdge,front:[-nx,-ny]});
        created++;
      }
    }
    navigation.houses=created;
  }
  // 站场需要一整块临街用地，站前一侧接道路，轨道一侧保留连续的出城通道。
  function planRailStation(info: any, site: any, blocks: any, roads: any, center: any, radius: any, fort: any, precincts: any, trees: any) : any{
    if (!info) return null;
    const [mx,my]=center, along=Math.cos(info.heading), down=Math.sin(info.heading);
    const obstacles: any[]=[];
    for (const o of [...roads,...fort?.walls||[],...fort?.moats||[]]) {
      const p=o.pts, pad=Math.max(o.w,...o.widths||[])*.5;
      for(let i=0;i<p.length-2+(o.closed?2:0);i+=2){
        const j=(i+2)%p.length, a=p[i],b=p[i+1],c=p[j],d=p[j+1];
        obstacles.push({a,b,c,d,pad,l:Math.min(a,c)-pad,r:Math.max(a,c)+pad,t:Math.min(b,d)-pad,h:Math.max(b,d)+pad});
      }
    }
    function clear(ax: any,ay: any,bx: any,by: any,pad: any) : any{
      const l=Math.min(ax,bx)-pad,r=Math.max(ax,bx)+pad,t=Math.min(ay,by)-pad,h=Math.max(ay,by)+pad;
      for(const o of obstacles) if(o.l<r && o.r>l && o.t<h && o.h>t &&
        distSegSeg(ax,ay,bx,by,o.a,o.b,o.c,o.d)<pad+o.pad)return false;
      for(const b of blocks) if(b.bbox[0]<r && b.bbox[2]>l && b.bbox[1]<h && b.bbox[3]>t &&
        distPolySeg(b.poly,ax,ay,bx,by)<pad)return false;
      if(!wonderClear(precincts,ax,ay,bx,by,pad)||!site.segDry(ax,ay,bx,by,pad,5))return false;
      const n=Math.ceil(Math.hypot(ax-bx,ay-by)/12);
      for(let i=0;i<=n;i++) if(site.slopeAt(ax+(bx-ax)*i/n,ay+(by-ay)*i/n)>.38)return false;
      return true;
    }
    const candidates: any[]=[];
    for (const rd of roads) {
      if (rd.bridge) continue;
      let [ax,ay,bx,by]=rd.pts;
      const len=Math.hypot(ax-bx,ay-by);
      if(len<14)continue;
      if((bx-ax)*along+(by-ay)*down<0){[ax,bx]=[bx,ax];[ay,by]=[by,ay];}
      const ux=(bx-ax)/len,uy=(by-ay)/len;
      for(const t of len>115?[.5,.18,.82]:[.5])for(const side of [-1,1]){
        const offset=Math.max(rd.w,...rd.widths||[])*.5+25;
        const x=ax+(bx-ax)*t-uy*side*offset,y=ay+(by-ay)*t+ux*side*offset;
        const d=Math.hypot(x-mx,y-my);
        if(d>radius*1.9+150 || Math.max(Math.abs(x),Math.abs(y))>site.half-125)continue;
        const dir=((x-mx)*along+(y-my)*down)/Math.max(1,d);
        const outward=((x-mx)*ux+(y-my)*uy)/Math.max(1,d);
        const score=2.1*dir+1.35*(ux*along+uy*down)+outward-1.8*Math.abs(d/radius-.93)-.35*rd.cls;
        candidates.push({x,y,ux,uy,side,offset,score,rd});
      }
    }
    candidates.sort((a: any,b: any): any =>b.score-a.score);
    // 优先贴街。街口容不下双向咽喉时，只能通过完整的干地短路接回原街。
    function findSite(gap: any) : any{
      let best: any=null;
      for(const q of candidates) {
        if(best && q.score<=best.score)break;
        const {ux,uy,side}=q;
        const x=q.x-uy*side*gap,y=q.y+ux*side*gap,offset=q.offset+gap;
        if(Math.max(Math.abs(x),Math.abs(y))>site.half-125)continue;
        const at=(u: any,v: any): any =>[x+u*ux-v*uy,y+u*uy+v*ux];
        if(gap && !(clear as any)(...at(0,-side*22),...at(0,-side*(gap+22)),2.6))continue;
        const poly: any=Float32Array.from([...at(-56,-22),...at(56,-22),...at(56,22),...at(-56,22)]);
        const bb=bbox(poly),[l,t,r,h]=bb;
        if(obstacles.some((o: any): any=>o.l<r && o.r>l && o.t<h && o.h>t && distPolySeg(poly,o.a,o.b,o.c,o.d)<o.pad+.6) ||
          blocks.some((b: any): any=>b.bbox[0]<r && b.bbox[2]>l && b.bbox[1]<h && b.bbox[3]>t && polysOverlap(b.poly,poly,0)) ||
          !site.polyDry(poly,1,4) || precinctOverlap(precincts,poly,bb))continue;
        const near=blocks.reduce((d: any,b: any): any =>b.village?d:Math.min(d,Math.hypot(Math.max(0,b.bbox[0]-x,x-b.bbox[2]),Math.max(0,b.bbox[1]-y,y-b.bbox[3]))),Infinity);
        if(near>Math.max(165,radius*.31))continue;
        if(!(clear as any)(...at(-76,0),...at(82,0),7.2))continue;
        // 道岔以外的接轨线应一直通到城图边界，不能在遇到房屋时直接截断。
        function approach(sign: any,bearing: any) : any{
          const a0=Math.atan2(sign*uy,sign*ux);
          const start=at(sign>0?82:-76,0);
          // 从道岔以外转弯，按目标方向试算不同半径。遇到街道时先绕行，再顺地形转出。
          const turns=[0,.16,-.16,.33,-.33,.54,-.54,.78,-.78];
          if(info.otherHeading!=null)turns.push(1.04,-1.04,1.31,-1.31,1.56,-1.56,1.82,-1.82,2.07,-2.07);
          turns.sort((a: any,b: any): any =>Math.cos(bearing-a0-b)-Math.cos(bearing-a0-a));
          function toEdge(a: any,b: any,angle: any): any{
            const dx=Math.cos(angle),dy=Math.sin(angle);
            const reach=Math.min((site.half-Math.sign(dx)*a)/Math.abs(dx||1e-10),(site.half-Math.sign(dy)*b)/Math.abs(dy||1e-10));
            if(reach<=0)return null;
            const x=a+dx*reach,y=b+dy*reach;
            return clear(a,b,x,y,3.5)?[x,y]:null;
          }
          for(const turn of turns){
            const path=[start];
            const steps=Math.max(6,Math.ceil(Math.abs(turn)*7));
            for(let k=1;k<=steps;k++){
              const [x,y]=path.at(-1),dir=a0+turn*(k-.5)/steps;
              const c=x+Math.cos(dir)*19,d=y+Math.sin(dir)*19;
              if(!clear(x,y,c,d,3.5))break;
              path.push([c,d]);
            }
            if(path.length!==steps+1)continue;
            const goal=(toEdge as any)(...path.at(-1),a0+turn);
            if(goal)return [...path,goal];
          }
          return null;
        }
        const entry=approach(1,info.heading);
        if(!entry)continue;
        const exit=info.otherHeading==null?null:approach(-1,info.otherHeading);
        if(info.otherHeading!=null && !exit)continue;
        const score=q.score-2.9*near/Math.max(120,radius*.24);
        if(!best||score>best.score)best={...q,x,y,offset,poly,bb,entry,exit,score};
      }
      return best;
    }
    let best: any;
    for(const gap of [0,20,42,66]){best=findSite(gap);if(best)break;}
    if(!best)return null;
    const {x,y,ux,uy,side,offset,poly,bb,entry,exit,rd}=best, angle=Math.atan2(uy,ux);
    // 固定轨距。端站在站台后留出机车折返段，两条到发线经两端道岔汇入单线。
    const at=(u: any,v: any): any =>[x+u*ux-v*uy,y+u*uy+v*ux];
    const tracks=[entry,exit||[at(-76,0),at(-58,0)]];
    if(exit)tracks[1].unshift(at(-58,0));
    for(const sign of [-1,1]){
      const path=[at(-58,0)];
      for(let i=1;i<=8;i++)path.push(at(-58+i*3.5,sign*4.1*(1-Math.cos(Math.PI*i/8))*.5));
      path.push(at(40,sign*4.1));
      for(let i=1;i<=8;i++)path.push(at(40+i*5.25,sign*4.1*(1+Math.cos(Math.PI*i/8))*.5));
      tracks.push(path);
    }
    // 支流比水陆栅格更细。用道路同一套溪岸宽度求出每段桥面，保留弯轨节点。
    const bridges: any[]=[];
    if(site.input.hydro?.creeks.length){
      const rail=new RoadGraph();
      for(const path of tracks){
        let from=(rail.addNode as any)(...path[0]);
        for(const p of path.slice(1)){
          const to=(rail.addNode as any)(...p);
          rail.pushEdge(from,to,6.6,0,false);
          from=to;
        }
      }
      for(const [e,runs] of creekBridgeSpans(rail,site.input.hydro.creeks)){
        const i=rail.ea[e],j=rail.eb[e];
        const pos=(t: any): any=>[rail.x[i]+t*(rail.x[j]-rail.x[i]),rail.y[i]+t*(rail.y[j]-rail.y[i])];
        for(const [lo,hi] of runs)bridges.push([...pos(lo),...pos(hi)]);
      }
    }
    const lot=blocks.length;
    const edgeCls=Uint8Array.of(255,255,255,255);edgeCls[side===1?0:2]=rd.cls;
    blocks.push({id:lot,kind:BLOCK_KIND.res,poly,face:poly,area:area(poly),bbox:bb,edgeCls,density:.6,wealth:.75,
      wonderQuarter:"rail-station",courtFrame:{x,y,angle:angle+(side===1?Math.PI:0),w:56,d:22,entry:offset}});
    const segments=tracks.flatMap((path: any): any=>path.slice(1).map((p: any,i: any): any =>[...path[i],...p]));
    let n=0;
    for(let i=0;i<trees.length;i+=3) {
      const ax=trees[i],ay=trees[i+1],r=trees[i+2],u=(ax-x)*ux+(ay-y)*uy,v=(ay-y)*ux-(ax-x)*uy;
      if(Math.abs(u)<56+r && Math.abs(v)<22+r)continue;
      if(Math.abs(u)<3+r && -side*v>=22-r && -side*v<=offset+r)continue;
      if(segments.some(([a,b,c,d]: any): any =>ax>=Math.min(a,c)-r-4 && ax<=Math.max(a,c)+r+4 && ay>=Math.min(b,d)-r-4 && ay<=Math.max(b,d)+r+4 && distPtSeg(ax,ay,a,b,c,d)<r+3))continue;
      trees[n++]=ax;trees[n++]=ay;trees[n++]=r;
    }
    trees.length=n;
    return {...info,x,y,lot,angle,through:!!exit,tracks,bridges,access:[...at(0,-side*22),...at(0,-side*offset)]};
  }
  // 以实际沿街边定门轴。按进深挑选标准院落，转角和狭地保留给正常分户。
  interface CourtRoad {
    pts: ArrayLike<number>;
    bridge?: unknown;
    cls: number;
    w: number;
  }
  function streetCourts(blocks: any,site: any,roads: CourtRoad[],center: readonly number[],radius: number) {
    const [mx,my]=center, lots: any[]=[];
    // Index the same 24 m search boxes as the frontage test. Querying one cell
    // preserves insertion order, including the original tie break at intersections.
    const streets = new Grid<CourtRoad>(64), nearby: CourtRoad[] = [];
    for (const rd of roads) {
      if (rd.bridge) continue;
      const p=rd.pts;
      streets.insertBox(rd, Math.min(p[0],p[2])-24, Math.min(p[1],p[3])-24,
        Math.max(p[0],p[2])+24, Math.max(p[1],p[3])+24);
    }
    for(const b of blocks) {
      if (b.kind!==BLOCK_KIND.res || b.role || b.village || b.assembly || b.stronghold || b.estateMember ||
          b.wharfEdge!==undefined || b.riverFrontage || b.wonderQuarter || b.area<460)continue;
      const [cx,cy]=centroidOf(b.poly);
      if(Math.hypot(cx-mx,cy-my)>radius*1.4 || !site.polyDry(b.poly,1,4))continue;
      const parcel=planFrontage(b,460,6800,site);
      if(!parcel)continue;
      const {poly:p,edgeCls}=parcel.lot;
      for(let i=0;i<p.length;i+=2){
        if(edgeCls[i/2]===255)continue;
        const j=(i+2)%p.length,vx=p[j]-p[i],vy=p[j+1]-p[i+1],len=Math.hypot(vx,vy);
        if(len<17)continue;
        const ux=-vx/len,uy=-vy/len,nx=-uy,ny=ux;
        const fx=p[i]+vx*.5,fy=p[i+1]+vy*.5;
        let street: CourtRoad | undefined,reach=Infinity;
        nearby.length=0;
        for(const rd of streets.query(fx,fy,fx,fy,nearby)) {
          const a=rd.pts[0],b0=rd.pts[1],c=rd.pts[2],d=rd.pts[3];
          if(fx<Math.min(a,c)-24 || fx>Math.max(a,c)+24 || fy<Math.min(b0,d)-24 || fy>Math.max(b0,d)+24)continue;
          const hit=segX(fx,fy,fx+nx*24,fy+ny*24,a,b0,c,d);
          if(!hit || hit[0]*24>=reach || Math.abs((c-a)*ux+(d-b0)*uy)<Math.hypot(c-a,d-b0)*.85)continue;
          street=rd;reach=hit[0]*24;
        }
        if(!street)continue;
        const at=(u: number,v: number): [number,number] =>[fx+ux*u-nx*v,fy+uy*u-ny*v];
        const sizes=[[38,32],[32,36],[31,26],[25,29],[25,21],[20,24],[21,17],[16,20],[16,15],[13,16],[12,11],[9,10],[7,8]];
        for(const [w,d] of sizes) {
          if(w*2+2>len)continue;
          const rect=[...at(-w,2),...at(w,2),...at(w,2+2*d),...at(-w,2+2*d)];
          if(!withinLot(p,rect))continue;
          const [x,y]=at(0,d+2),dist=Math.hypot(x-mx,y-my);
          const quality=Math.min(1.35,4*w*d/3200)+Math.min(1,4*w*d/parcel.lot.area)+
            (2-street.cls)*.39+Math.min(.55,street.w/28)-dist/radius*1.35;
          lots.push({b,parcel,street,dist,quality,frame:{x,y,w,d,angle:Math.atan2(uy,ux),entry:d+2+reach},
            door:[fx,fy],front:[nx,ny],axis:[ux,uy]});
          break;
        }
      }
    }
    return lots;
  }

  function planDeepCourts(city: any,site: any,blocks: any,center: any,radius: any,labels: any,roads: any) : any{
    const d=city.deep, cave=d.kind==="cave";
    const lots=streetCourts(blocks,site,roads,center,radius), seen=new Set();
    const fishery=/贝|蚌/.test(d.source) ? "采贝行会" : /鱼/.test(d.source) ? "渔获行会" :
      /藻|海带/.test(d.source) ? "采藻作坊" : "水产工坊";
    const courts=cave?[["vault","承顶柱院"],["cistern",d.heat>65?"热泉浴堂":"蓄水窟院"],["beds","菌种窖"]]:
      d.aquatic?[["reef","珊瑚议庭"],["beds",fishery]]:
      [["seal","穹顶气闸"],["pump","调压泵房"],["beds",fishery]];
    for(const [kind,text] of courts) {
      let pick: any,quality=-Infinity;
      for(const q of lots) {
        if(seen.has(q.b) || q.b.wonderQuarter)continue;
        const {x,y,w,d}=q.frame;
        const score=q.quality+Math.min(1.3,w*d/280)+
          (kind==="beds" ? site.fbil(site.fine.deep.food,x,y)/155+q.dist/radius :
           kind==="pump"||kind==="seal" ? q.dist/radius*1.7 : -q.dist/radius);
        if(score>quality){pick=q;quality=score;}
      }
      if(!pick)break;
      seen.add(pick.b);
      const b=commitFrontage(blocks,pick.b,pick.parcel);
      b['courtFrame']=pick.frame;
      b['wonderQuarter']="deep-"+kind;
      labels.unshift({kind:"landmark",text,x:pick.frame.x,y:pick.frame.y,municipal:true,signature:true,deepCourt:kind});
    }
  }
  function planCityLandmarks(city: any,site: any,blocks: any,center: any,radius: any,labels: any,roads: any,fort: any) : any{
    if(!city.wonderCity && !city.oasis && !city.magicCity && !city.ancientPort && !city.refuge)return;
    const lots=streetCourts(blocks,site,roads,center,radius), used=new Set();
    const gates=fort?.gates||[];
    function choose(kind: any,text: any,merit: any) : any{
      let best: any=null,score=-Infinity;
      for(const q of lots) {
        if(used.has(q.b))continue;
        const value=merit(q);
        if(value>score){score=value;best=q;}
      }
      if(!best)return null;
      used.add(best.b);
      const b=commitFrontage(blocks,best.b,best.parcel);
      b['wonderQuarter']=kind;b['courtFrame']=best.frame;
      const label: any={x:best.frame.x,y:best.frame.y,kind:"landmark",text,municipal:true,signature:true};
      if(kind.startsWith("magic-")) {
        b['windColor']=city.magicCity.color;
        label.magicKey=kind.slice(6);
        labels.splice(magicLots.length,0,label);
        magicLots.push(best.frame);
      } else labels.unshift(label);
      return b;
    }
    const magicLots: any[]=[];
    const gateFacing=(q: any): any=>{
      let bonus=0;
      for(const g of gates){
        const dx=g.x-q.door[0],dy=g.y-q.door[1],d=Math.max(1,Math.hypot(dx,dy));
        bonus=Math.max(bonus,(dx*q.front[0]+dy*q.front[1])/d-Math.abs(dx*q.axis[0]+dy*q.axis[1])/radius);
      }
      return bonus;
    };
    if(city.refuge) {
      choose("ice-hearth",city.refuge.kind==="monastery"?"白昼隐修院与炉井":"暖塔与炉井",(q: any): any=>q.quality-q.dist/radius*2+Math.min(1,q.frame.w*q.frame.d/240));
      choose("ice-garden","融水温室",(q: any): any=>q.quality+q.frame.y/radius*(site.input.frame.gy<site.input.key.gridH/2?1:-1));
      choose("ice-store","越冬粮仓",(q: any): any=>q.quality+gateFacing(q));
    }
    const magic=city.magicCity;
    if (magic) {
      if(magic.key!=="college") choose("magic-"+magic.key,magic.institution,(q: any): any=>{
        const {x,y,w,d}=q.frame;
        let score=q.quality+Math.min(w,d)/20;
        if (magic.key==="port") score-=Math.min(5,site.fbil(site.fine.wd,x,y)/55);
        else if (magic.key==="ward") score+=gateFacing(q)+q.dist/radius;
        else if (magic.key==="shrine") score+=gateFacing(q);
        else if (magic.key==="mine") score+=Math.min(1.8,site.slopeAt(x,y)*12);
        else score-=q.dist/radius*(magic.key==="tower"?3:1);
        return score;
      });
      // 各院分占临路的完整院落。地块不够时只登记已落实的建筑。
      const spacing=(q: any): any=>{
        if(!magicLots.length)return 0;
        const gap=Math.min(...magicLots.map((f: any): any=>Math.hypot(f.x-q.frame.x,f.y-q.frame.y)));
        return gap<Math.max(85,radius*.17) ? -Infinity : Math.min(2,3*gap/radius);
      };
      const colleges=["魔法学院","观风魔法学院","地脉魔法学院","符文魔法学院"];
      for(let i=0;i<magic.colleges;i++) {
        const b=choose("magic-college",colleges[i],(q: any): any=>{
          const {w,d}=q.frame;
          return q.quality+Math.min(w,d)/12+Math.min(2,w*d/3500)+spacing(q);
        });
        if(!b)break;
        b.college=i;
      }
      if(magic.workshop) choose(magic.workshop==="炼金工坊"?"magic-alchemy":"magic-forge",magic.workshop,
        (q: any): any=>q.quality+Math.min(q.dist/radius,.6)+.45*gateFacing(q)+spacing(q));
    }
    if(city.ancientPort) {
      const root=city.ancientPort==="root";
      choose(city.ancientPort+"-port",root?"根港林货栈":"海峡引航所",(q: any): any=>{
        const {x,y,w,d}=q.frame;
        return q.quality+Math.min(1.3,w*d/230)-Math.max(0,site.fbil(site.fine.wd,x,y))/65
          +(root ? -1 : 1)*Math.min(.75,site.slopeAt(x,y)*8);
      });
    }
    if(city.oasis)choose("oasis-inn","商队客栈",(q: any): any=>q.quality+.45*gateFacing(q));
    const proto=city.wonderCity?.proto;
    if(!proto || proto==="city-aqueduct")return;
    const names: any={"city-gleam":"琉光大庭","city-round":"环城议事庭","city-temples":"千塔寺院","city-mudtower":"高楼坊","city-cliff":"崖上台院","city-peak":"山巅圣殿","city-floating":"云台庭院","city-lake":"湖心宫","city-reef":"礁港市集","city-planned":"中轴礼庭","city-under":"地下城入口","city-canal":"水巷会馆"};
    if(!names[proto])return;
    choose(proto,names[proto],(q: any): any=>{
      const {x,y,w,d}=q.frame;
      let score=q.quality+Math.min(1,Math.min(w,d)/25);
      if (["city-lake","city-reef","city-canal"].includes(proto))score-=Math.min(4,Math.max(0,site.fbil(site.fine.wd,x,y))/65);
      else if(proto==="city-cliff" || proto==="city-peak")score+=Math.min(1.6,site.slopeAt(x,y)*10);
      else if(proto==="city-round")score+=Math.min(w,d)/Math.max(w,d)-q.dist/radius*2.8;
      else score+=.7*gateFacing(q)-q.dist/radius*.65;
      return score;
    });
  }
  // 在已建成且能通到镇心的街道上找铺面。隔河、隔墙的街坊按实际路程计算。
  function marketFrontages(g: any,marketNode: any,blocks: any,site: any,fort: any,CP: any,people: any,labels: any) : any{
    const streets=new Set();
    if (!g.degree(marketNode) || CP.kind==="pass" || CP.kind==="fort" ||
        ["nomad","primitive","tribal"].includes(CP.regime)) return streets;
    const connected=connectedNodes(g,marketNode);
    function frontage(b: any) : any{
      const [x,y]=centroidOf(b.poly), [l,t,r,u]=b.bbox;
      let best: any=null;
      for(const e of g.edgesNear(l-24,t-24,r+24,u+24)) {
        const a=g.ea[e], z=g.eb[e];
        if (!g.alive[e] || g.ebridge[e] || !connected.has(a)) continue;
        const ax=g.x[a], ay=g.y[a], bx=g.x[z], by=g.y[z];
        if(distPolySeg(b.poly,ax,ay,bx,by)>g.ew[e]*.5+(b.suburb?10:5)) continue;
        const d=distPtSeg(x,y,ax,ay,bx,by);
        const score=d+g.ecls[e]*15;
        if(!best || score<best.score) best={e,a,z,x,y,score};
      }
      return best;
    }
    const shops: any[]=[], markets: any[]=[];
    for(const b of blocks) {
      if(b.kind===BLOCK_KIND.market) {
        const f=frontage(b);
        if(f) markets.push(f);
      } else if(b.kind===BLOCK_KIND.res && (!b.village || b.suburb) &&
                !b.role && !b.estateMember && !b.riverFrontage && !b.courtFrame && !b.daughterCity) {
        const f=frontage(b);
        if(f) shops.push({...f,b});
      }
    }
    // 只有人口、居住用地都足够的大城才产生第二个市集，优先挑桥头和城门内的主街岔口。
    const limit=Math.min(3,Math.floor(people/20500),Math.floor(shops.length/65));
    if(limit>0 && markets.length) {
      const candidates: any[]=[];
      for(const f of shops) {
        const {b,x,y,a,z,e}=f;
        if(b.village || b.area<940 || b.density<.34 || g.ecls[e]>1 || site.slopeAt(x,y)>.095) continue;
        const crossing=[a,z].some((n: any): any=>g.adj[n].some((i: any): any=>g.alive[i] && g.ebridge[i]));
        const gate=fort?.gates?.some((gt: any): any=>Math.hypot(x-gt.x,y-gt.y)<145);
        const crowd=g.degree(a)+g.degree(z);
        if(!crossing && !gate && crowd<6) continue;
        f.rank=b.density+crowd*.17+(crossing ? .9:0)+(gate ? .68:0)-g.ecls[e]*.24;
        candidates.push(f);
      }
      let count=0;
      for(const {b} of candidates.sort((a: any,b: any): any =>b.rank-a.rank || a.b.id-b.b.id)) {
        const parcel=planFrontage(b,440,1850,site);
        if(!parcel) continue;
        const f=frontage(parcel.lot);
        if(!f || g.ecls[f.e]>1 || markets.some((m: any): any=>Math.hypot(m.x-f.x,m.y-f.y)<380)) continue;
        const market=commitFrontage(blocks,b,parcel);
        market['kind']=BLOCK_KIND.market;
        market['localMarket']=true;
        markets.push(f);
        const dx=f.x-g.x[marketNode],dy=f.y-g.y[marketNode];
        const direction=Math.abs(dx)>Math.abs(dy) ? dx>0?"东":"西" : dy>0?"南":"北";
        let name=direction+"市";
        for(let n=2;labels.some((l: any): any=>l.text===name);n++) name=direction+(['二','三','四'][n-2] || n)+"市";
        labels.push({kind:"landmark",text:name,x:f.x,y:f.y,municipal:true});
        if(++count>=limit) break;
      }
    }
    const dist=new Float64Array(g.nodeCount).fill(Infinity), heap=lfHeap(2*g.ea.length+g.nodeCount+1);
    const seed=(n: any,d: any): any =>{if(d<dist[n]){dist[n]=d;heap.push(n,d);}};
    for(const m of markets) {
      streets.add(m.e);
      seed(m.a,0);seed(m.z,0);
    }
    if(!markets.length) seed(marketNode,0);
    for(const gt of fort?.gates || []) {
      const n=g.nearestNode(gt.x,gt.y,26);
      if(n>=0 && connected.has(n)) seed(n,50);
    }
    while(heap.size()) {
      const d=heap.topV(), n=heap.pop();
      if(d!==dist[n]) continue;
      for(const e of g.adj[n]) {
        if(!g.alive[e]) continue;
        const z=g.other(e,n);
        const nd=d+Math.hypot(g.x[z]-g.x[n],g.y[z]-g.y[n])*(1+.23*g.ecls[e]);
        if(nd<175) seed(z,nd);
      }
    }
    for(const {b,e,a,z} of shops) {
      if(b.kind!==BLOCK_KIND.res || g.ecls[e]>1) continue;
      const d=Math.min(dist[a],dist[z]);
      if(d<175) b.trade=1-d/175;
      if(d<72 && !g.ebridge[e]) streets.add(e);
    }
    return streets;
  }

  function addRootWalks(site: any,roads: any) : any{
    if(!site.fine?.ancient?.fibers)return;
    const walks=site.fine.ancient.fibers.walks=[],read=site.rootAt.bind(site);
    for(const road of roads)if(!road.bridge)(self as any).TreeGround.walks(walks,read,...road.pts,road.w);
  }
  function buildSkeleton(input: any, want: any, variant: any) : any{
    want ||= {};
    if (input.city.treeCity) return buildSiteSkeleton(input,want,variant,"city",{proto:"tree-hollow",roadPolicy:"city"});
    if (input.city.workSite) return buildSiteSkeleton(input, want, variant, "work", input.city.workSite);
    if (input.city.naturalSite) return buildSiteSkeleton(input, want, variant, "natural", input.city.naturalSite);
    if (input.city.heritage?.proto) return buildSiteSkeleton(input, want, variant, "heritage", input.city.heritage);
    if (input.city.wonderSite) return buildSiteSkeleton(input, want, variant, "wonder", input.city.wonderSite);
    const T: any = {};
    let t = now();
    const lap = (k: any) : any => {
      const t2 = now();
      T[k] = +(t2 - t).toFixed(1);
      t = t2;
    };
    if (!input.fine) input = shapeLand(input, want);
    const offshore=(input.city.wonders||[]).find((w: any): any=>w.proto==="fort-sea");
    if(offshore)input.fortIslet=fortIslet(input,offshore);
    if(input.city.oasis) refineSiteTerrain(input,{proto:"city-oasis",heading:input.city.oasis.heading});
    if (["city-canal","city-lake","city-reef"].includes(input.city.wonderCity?.proto)) shapeWonderBank(input,input.city.wonderCity.proto,variant);
    if (["city-cliff","city-peak"].includes(input.city.wonderCity?.proto))shapeHighCity(input,input.city.wonderCity.proto);
    lap("landform");
    const { site, stats: an } = analyse(input);
    const auto = autoAxes(input, an, want);
    if (input.landform) {
      auto.axes.terrain = input.landform.kind;
      auto.why.terrain = input.landform.notes[input.landform.notes.length - 1];
    }
    const axes = resolveAxes(want, auto.axes, input);
    const fortEnv = (self as any).TownFortCourts.environments[input.city.fort?.environment];
    if (fortEnv && (!want.material || want.material === "auto")) {
      axes.material = fortEnv.material;
      auto.why.material = MATERIALS[axes.material].label + "，按关塞所在的地貌取材";
    }
    const p = resolveParams(axes, input, variant);
    const R = rng(p.seed), nz = noise2(hash32(p.seed, "field")), notes = [...input.derived, ...input.landform ? input.landform.notes.slice(0, -1) : []];
    notes.push(`\u6587\u5316\uFF1A${auto.why.culture}`, `\u6750\u6599\uFF1A${auto.why.material}`, `\u5730\u5F62\uFF1A${auto.why.terrain}`);
    lap("site");
    const n = site.n, cell = site.cell, half = site.half, N = n * n;
    const CP = resolveCity(input, want, axes, p, site, rng(hash32(p.seed, "city")));
    const CPauto = resolveCity(input, { ...want, kind: "auto", plan: "auto" }, axes, p, site, rng(hash32(p.seed, "city")));
    planParams(p, CP);
    const small=CP.smallScale;
    p.smallScale=small;
    // 冬居和毡帐以独栋为主。按低密度给最初的居民留出宅地，扩城后沿用原有密度。
    // 石屋可容纳更多楼面。百人以下的聚落已经逐户分配，不扩大城镇范围。
    if (input.city.population >= 100 && (p.tradition === "arctic" || CP.regime === "nomad")) {
      const density = CP.regime === "nomad" || p.axes.material === "wood" ? 4400 : 6600;
      const residents = Math.min(input.city.population, 2000);
      p.builtArea += residents * Math.max(0, 1e6 / density - 1e6 / p.density);
    }
    if (small) {
      p.wArterial*=1-.28*small;
      p.wStreet*=1-.30*small;
      p.wLane*=1-.22*small;
      p.blockLen*=1+.23*small;
      p.lotFront*=1+.13*small;
      p.branchProb*=1-.49*small;
      p.continueProb*=1-.24*small;
      p.plans.detached*=1+small;
      p.storeys[0]=1;
      p.storeys[1]=Math.max(2,Math.round(p.storeys[1]*(1-.36*small)));
      p.builtArea*=1-.11*small;
    }
    if(input.city.refuge && !input.city.fort) {
      // 温室、炉井院和公共粮仓各留一处街坊。住户在地面层之上合住，缩短供热距离。
      p.builtArea+=3*8000;
      p.blockLen*=.84;
      p.blockDepth*=.84;
      if(input.city.population>=200)p.extraStoreys++;
    }
    if(input.spring) {
      p.palette=["#b68b60","#d3ab78","#b78251","#c69969","#d4b78c","#ab7454"];
      p.roof="flat"; p.wArterial*=.7; p.wStreet*=.75; p.wLane*=.84;
      p.blockLen*=.83; p.blockDepth*=.84;
    }
    if(input.city.ancientPort && input.city.population<500) {
      // 给小渔港留出栈桥到街口的空间，房屋户数仍由人口限制。
      p.builtArea=Math.max(8800,p.builtArea);
      p.blockLen*=.84;
      p.blockDepth*=.84;
    }
    if(site.fine?.ancient) {
      p.contourWeight*=1.55;
      if(site.fine.ancient.forest) {p.gridWeight*=.75; p.wLane*=.86;}
      else p.shoreWeight*=1.38;
    }
    if(input.city.formerCapital) { p.wArterial*=1.42; p.wStreet*=1.08; }
    if(input.city.deep) {
      const d=input.city.deep, cave=d.kind==="cave";
      p.palette=cave ? ["#b17048","#6b7870","#95654b","#b99e75","#79564d","#96836f"] :
        ["#b86b51","#87795e","#d1b689","#699489","#657978","#9f6658"];
      p.contourWeight*=cave?1.65:1.52;
      p.radialWeight*=cave ? .64 : d.aquatic ? .85 : .48;
      p.gridWeight*=.38;
      p.wArterial*=cave ? .78:1.03;
      p.wLane*=cave ? .76:.91;
      p.jitter=Math.max(p.jitter,cave ? .48 : .54);
      p.patchScale=clamp(Math.sqrt(p.builtArea)*.32,160,390);
      p.patchWeight=cave ? .68 : .82;
    }
    const magicKind=input.city.magicCity?.key;
    const form = magicKind==="cloud" ? "city-floating" : input.city.wonderCity?.proto;
    if (magicKind==="cloud") p.skyIsland=true;
    if (magicKind==="ward") p.wardColor=input.city.magicCity.color;
    if (magicKind && !input.city.wonderCity && (!want.plan || want.plan==="auto")) {
      if (magicKind==="shrine") p.wArterial*=1.8;
      if (magicKind==="college") { p.blockLen*=1.24; p.blockDepth*=1.22; }
      if (magicKind==="tower") { p.radialWeight*=1.4; p.jitter*=.72; }
      if (magicKind==="mine") p.contourWeight*=1.5;
      if (magicKind==="port") p.wStreet*=1.18;
      if (magicKind==="veil") { p.wLane*=.8; p.patchScale*=.74; }
    }
    if (form) {
      p.wonderCityForm=form;
      if(form==="city-canal"){p.floodBand=Math.min(p.floodBand,7);p.wArterial*=.65;p.wStreet*=.78;p.wLane*=.80;}
      if(form==="city-floating")p.palette=["#7e9897","#91aaa4","#a2b4a7","#708882","#adb9ab","#b9a974"];
      if(form==="city-gleam")p.palette=["#b29652","#c9b580","#eee2c0","#a98c45","#d4c39b","#a5b7a6"];
      if(form==="city-temples")p.palette=["#b36b47","#bb7d4c","#805140","#b55538","#d4b282","#8f5735"];
      if(form==="city-round")p.palette=["#a97352","#c29565","#8d6749","#bc955b","#8e6452","#d2b985"];
      if(form==="city-mudtower")p.palette=["#a0714e","#b58860","#b89367","#936647","#c5a477","#bd9472"];
      const broad = ["city-planned","city-gleam","city-round","city-temples","city-floating"].includes(form);
      p.wArterial *= broad ? 1.85 : 1.27;
      p.blockLen *= form === "city-planned" ? 1.62 : broad ? 1.22 : .92;
      p.blockDepth *= form === "city-planned" ? 1.38 : broad ? 1.12 : .95;
      if (form==="city-mudtower") { p.wLane*=.78; p.wStreet*=.85; }
      if (form==="city-peak" || form==="city-cliff") { p.contourWeight*=1.8; p.maxSlope*=1.22; }
    }
    p.regime = CP.regime || null;
    if (p.regime === "nomad" || p.regime === "primitive" || p.regime === "tribal") {
      // 帐幕与圆屋之间留出畜圈和空场：同样的人口铺得更开
      p.builtArea *= p.regime === "nomad" ? 1.7 : 1.35;
      p.blockLen *= 1.25;
      p.blockDepth *= 1.25;
      p.jitter = Math.max(p.jitter, 0.4);
      p.wArterial *= 0.72;
      p.wStreet *= 0.7;
      p.wLane *= 0.8;
    }
    if (CP.kind === "fort" || CP.kind === "pass") {
      const garrison = input.city.fort;
      p.garrison = Math.max(0, garrison?.guards ?? input.city.population);
      p.capacity = Math.max(p.garrison, garrison?.capacity ?? p.garrison);
      const areaPerGuard = CP.kind === "pass" ? 23 : 38;
      p.builtArea = Math.min(site.half * site.half * 0.5, Math.max(CP.kind === "pass" ? 7800 + p.capacity * 7 : 2300, 2300 + p.capacity * areaPerGuard));
      if (CP.kind === "pass") {
        p.routeGate = garrison?.siteType === "route-gate";
        p.wArterial = Math.min(p.wArterial, 5 + Math.min(5, p.capacity / 280));
        p.wStreet = Math.min(p.wStreet, 3.6 + Math.min(3, p.capacity / 650));
      }
      p.maxSlope *= 1.7;
      p.blockLen *= 0.6;
      p.blockDepth *= 0.6;
    }
    notes.push(`\u7C7B\u578B\uFF1A${CITY_KIND_LABEL[CP.kind]} \xB7 \u5F62\u5236\uFF1A${CITY_PLAN_LABEL[CP.plan]} \xB7 \u57CE\u9632\uFF1A${WALL_LABEL[CP.wall]}${input.city.lib && input.city.lib.plan && (!want.culture || want.culture === "auto") ? "\uFF08\u6309\u6587\u5316\u5E93\u300C" + (input.city.lib.label || input.city.lib.id) + "\u300D\u7684\u57CE\u5E02\u89C4\u5212\uFF09" : ""}`);
    if (CP.kind !== "fort" && CP.kind !== "pass") {
      // 山多平地少的城址：平缓地不够容下城区时，按城址四周的坡度分布放宽可建坡度，街巷随坡、房屋筑在台地上（如阿马尔菲、山城重庆）
      const slopes: any[] = [], reach = /port/.test(input.city.type || "") ? half * 0.8 : Math.min(half * 0.85, Math.sqrt(p.builtArea / Math.PI) * 2.6 + 450);
      for (let k = 0; k < N; k++) {
        const i = k % n, j = k / n | 0;
        if (i < 2 || j < 2 || i > n - 3 || j > n - 3 || site.land[k] <= 0 || site.riverD[k] < 6 || site.shoreD[k] < p.shoreBuffer * 0.6) continue;
        const x = site.X(i), y = site.Y(j);
        if (Math.hypot(x, y) > reach || site.snowAt(x, y)) continue;
        slopes.push(site.slope[k]);
      }
      slopes.sort((a: any, b: any) : any => a - b);
      const need = Math.ceil(p.builtArea * 1.6 / (cell * cell));
      const sNeed = slopes.length ? slopes[Math.min(slopes.length - 1, need)] : Infinity;
      if (sNeed > p.maxSlope) {
        const s0 = p.maxSlope;
        p.maxSlope = Math.min(0.55, sNeed * 1.05);
        p.terraces = true;
        p.slopeCost = Math.min(p.slopeCost, 3);
        notes.push(`\u5C71\u57CE\uFF1A\u57CE\u5740\u5E73\u7F13\u5730\u4E0D\u591F\uFF0C\u623F\u5C4B\u987A\u5761\u7B51\u5728\u53F0\u5730\u4E0A\uFF08\u53EF\u5EFA\u5761\u5EA6 ${Math.round(s0 * 100)}% \u2192 ${Math.round(p.maxSlope * 100)}%\uFF09\u3002`);
      }
    }
    const builtR = Math.sqrt(p.builtArea / Math.PI);
    // 实际城址及手选形制不变。普通城镇在可建范围内改换街市重心与扩张方向。
    const city = input.city;
    const growth = (!want.plan || want.plan === "auto") && !want.center && !city.lib.plan?.custom &&
      !city.wonderCity && !city.formerCapital && !city.magicCity && !city.oasis &&
      !city.refuge && !city.fort && !city.ancientPort && !input.navigation && city.population >= 100 &&
      !(CP.kind === "capital" && CP.wall === "none" && !city.deep) &&
      !["fort", "pass"].includes(CP.kind) && !["nomad", "tribal", "primitive"].includes(CP.regime) &&
      (city.deep || input.roads.length || variant)
      ? townGrowth(site, input.roads, p.seed, variant || 0, builtR, p.maxSlope) : undefined;
    if (growth) {
      if (growth.form === "long") {
        p.blockLen *= 1.18;
        p.blockDepth *= .88;
        p.arterialWeight *= 1.5;
      } else if (growth.form === "compact") {
        p.blockLen *= .87;
        p.gridWeight *= 1.45;
      } else if (growth.form === "fan") {
        p.radialWeight += .65;
        p.radialFade = builtR;
      } else p.patchWeight += .34;
    }
    const climateCosts = settlementCosts(site, builtR);
    const island = settlementIsland(site, p.maxSlope);
    site.cityIsland = island?.mask;
    const onCreek = (x: any,y: any) : any => site.fine?.cd && site.fbil(site.fine.cd,x,y) < p.wArterial / 2 + 7;
    let M = island ? [site.X(island.anchor % n), site.Y(Math.floor(island.anchor / n))] : [0, 0];
    {
      let best = Infinity;
      let hasRiver = false;
      for (let k = 0; k < N; k += 7) if (site.riverD[k] < 0 && site.land[k] > 0) {
        hasRiver = true;
        break;
      }
      const riverCity = hasRiver && !/port/.test(input.city.type || "") && (input.city.type === "river-city" || axes.terrain === "river" || axes.terrain === "estuary") && CP.kind !== "fort" && CP.kind !== "pass";
      const baseRadius = /port/.test(input.city.type || "") ? half * 0.7 : riverCity ? Math.min(half * 0.5, builtR * 1.1 + 700) : Math.min(450, Math.max(150, builtR * 0.5));
      const r = site.landscape.oasis ? Math.max(baseRadius, Math.min(half * 0.55, builtR * 0.7 + 650)) : baseRadius;
      const nearWater = (k: any) : any => Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
      const rWant = 70 + builtR * 0.1;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
        if (d > r || island && !island.mask[k] || site.land[k] <= 0 || site.riverD[k] < p.floodBand || site.snowAt(x, y) || onCreek(x,y)) continue;
        const focus = growth ? Math.hypot(x - growth.shift*Math.cos(growth.main), y - growth.shift*Math.sin(growth.main)) : d;
        let s = focus / r + site.slope[k] * 10 + (climateCosts ? 2.4 * climateCosts[k] : 0);
        if (site.shoreD[k] < p.shoreBuffer * 2) s += 2;
        if (riverCity) s += Math.abs(Math.min(Math.max(0, site.riverD[k]), 4e3) - rWant) / 320;
        else if (axes.terrain === "river" || axes.terrain === "estuary") {
          const w = nearWater(k);
          if (w < 900) s += Math.abs(w - 110) / 400;
        }
        if (/port/.test(input.city.type || "")) s += Math.abs(Math.min(site.shoreD[k], 6e3) - 160) / 450;
        if (s < best) {
          best = s;
          M = [x, y];
        }
      }
    }
    let dryN = 0;
    for (let dy = -300; dy <= 300; dy += 60) for (let dx = -300; dx <= 300; dx += 60) if (!site.wet(M[0] + dx, M[1] + dy, 10)) dryN++;
    if (site.snowAt(M[0], M[1]) || site.wet(M[0], M[1], 30) || (onCreek as any)(...M) || site.slopeAt(M[0], M[1]) > p.maxSlope || dryN < 80) {
      let bd = Infinity;
      const roomR = Math.min(450, Math.max(250, builtR * 0.5));
      for (let j = 3; j < n - 3; j += 2) for (let i = 3; i < n - 3; i += 2) {
        const x = site.X(i), y = site.Y(j), k = j * n + i;
        if (island && !island.mask[k] || site.land[k] <= 0 || site.snowAt(x, y) || site.wet(x, y, 40) || onCreek(x,y) || site.slope[k] > p.maxSlope * 1.2) continue;
        if (Math.abs(x) > half - roomR || Math.abs(y) > half - roomR) continue;
        let dry3 = 0;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (!site.wet(x + dx * roomR / 4, y + dy * roomR / 4, 5)) dry3++;
        if (dry3 < 61) continue;
        const d = Math.hypot(x, y) + site.slope[k] * 3e3 + (climateCosts ? roomR * 2.4 * climateCosts[k] : 0);
        if (d < bd) {
          bd = d;
          M = [x, y];
        }
      }
      if (bd < Infinity) notes.push("\u57CE\u5FC3\u79FB\u5230\u9644\u8FD1\u96EA\u7EBF\u4EE5\u4E0B\u7684\u5E72\u723D\u7F13\u5730\u3002");
    }
    if (CP.kind !== "fort" && CP.kind !== "pass") {
      // 城心四周要有容得下城区的可建地：陡岸、孤岛或峭壁上的城心挪到最近一片够大的缓地（港城仍尽量靠岸）
      const ok = new Float64Array((n + 1) * (n + 1)), port = /port/.test(input.city.type || "");
      for (let j = 0; j < n; j++) {
        let row = 0;
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          if (!(island && !island.mask[k]) && site.land[k] > 0 && site.riverD[k] >= Math.max(6, p.floodBand * 0.5) && site.shoreD[k] >= p.shoreBuffer * 0.6 && site.slope[k] <= p.maxSlope && !site.snowAt(site.X(i), site.Y(j))) row++;
          ok[(j + 1) * (n + 1) + i + 1] = ok[j * (n + 1) + i + 1] + row;
        }
      }
      const rr = Math.max(3, Math.round(builtR * 1.15 / cell)), need = p.builtArea * 1.22 / (cell * cell);
      // 可建地按连通片计：河道、海湾或峭壁隔开的地块不算进同一座城
      const okAt = (i: any, j: any) : any => ok[(j + 1) * (n + 1) + i + 1] - ok[j * (n + 1) + i + 1] - ok[(j + 1) * (n + 1) + i] + ok[j * (n + 1) + i] > 0;
      const comp = new Int32Array(N).fill(-1), compN: any[] = [];
      for (let k0 = 0; k0 < N; k0++) {
        if (comp[k0] >= 0 || !okAt(k0 % n, k0 / n | 0)) continue;
        const id = compN.length, st = [k0];
        comp[k0] = id;
        let cnt = 0;
        while (st.length) {
          const k: any = st.pop(), i = k % n, j = k / n | 0;
          cnt++;
          for (const q of [i > 0 ? k - 1 : -1, i + 1 < n ? k + 1 : -1, j > 0 ? k - n : -1, j + 1 < n ? k + n : -1]) if (q >= 0 && comp[q] < 0 && okAt(q % n, q / n | 0)) {
            comp[q] = id;
            st.push(q);
          }
        }
        compN.push(cnt);
      }
      const room = (i: any, j: any) : any => {
        const c0 = comp[j * n + i];
        if (c0 < 0) return 0;
        const i0 = Math.max(0, i - rr), j0 = Math.max(0, j - rr), i1 = Math.min(n, i + rr + 1), j1 = Math.min(n, j + rr + 1);
        const available=ok[j1 * (n + 1) + i1] - ok[j0 * (n + 1) + i1] - ok[j1 * (n + 1) + i0] + ok[j0 * (n + 1) + i0];
        return input.navigation ? available : Math.min(compN[c0],available);
      };
      if(form==="city-canal" && input.wonderCitySeat){
        const [tx,ty]=input.wonderCitySeat;let bestCost=Infinity;
        for(let j=2;j<n-2;j++)for(let i=2;i<n-2;i++){
          const k=j*n+i,capacity=room(i,j)/need;if(capacity<.48)continue;
          const x=site.X(i),y=site.Y(j),distance=Math.hypot(x-tx,y-ty);
          if(distance>builtR*1.6 || site.wet(x,y,Math.max(25,p.floodBand)))continue;
          const cost=distance/builtR + 2.4*Math.max(0,.81-capacity)+site.slope[k]*3;
          if(cost<bestCost){bestCost=cost;M=[x,y];}
        }
      }
      const mi = Math.max(0, Math.min(n - 1, Math.round((M[0] - site.X(0)) / cell))), mj = Math.max(0, Math.min(n - 1, Math.round((M[1] - site.Y(0)) / cell)));
      let have = 0;
      {
        // 城心所在连通片在城区半径内的可建格数（城心本身落在陡坡或水边时取最近的可建格）
        let c0 = comp[mj * n + mi];
        if (c0 < 0) {
          let bd = Infinity;
          for (let j = Math.max(0, mj - 4); j <= Math.min(n - 1, mj + 4); j++) for (let i = Math.max(0, mi - 4); i <= Math.min(n - 1, mi + 4); i++) {
            const d = (i - mi) ** 2 + (j - mj) ** 2;
            if (comp[j * n + i] >= 0 && d < bd) {
              bd = d;
              c0 = comp[j * n + i];
            }
          }
        }
        if (c0 >= 0) for (let j = Math.max(0, mj - rr); j <= Math.min(n - 1, mj + rr); j++) for (let i = Math.max(0, mi - rr); i <= Math.min(n - 1, mi + rr); i++) if (comp[j * n + i] === c0) have++;
      }
      if (!input.navigation && have < need * 0.4) {
        let best: any = null;
        for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
          const k = j * n + i;
          if (comp[k] < 0) continue;
          const x = site.X(i), y = site.Y(j), fill = Math.min(1, room(i, j) / need);
          let sc = fill * 6 - Math.hypot(x - M[0], y - M[1]) / half - site.slope[k] * 4 - (climateCosts ? climateCosts[k] : 0);
          if (port) sc -= Math.max(0, Math.min(site.shoreD[k], 4e3) - builtR - 200) / 900;
          if (!best || sc > best.sc) best = { sc, x, y, fill };
        }
        if (best && best.fill > have / need + 0.25 && Math.hypot(best.x - M[0], best.y - M[1]) > cell * 3) {
          notes.push(`\u57CE\u5FC3\u79FB\u5230\u53EF\u5EFA\u5730\u8F83\u5B8C\u6574\u7684\u4E00\u7247\u7F13\u5730\uFF08\u5411${Math.abs(best.x - M[0]) > Math.abs(best.y - M[1]) ? best.x > M[0] ? "\u4E1C" : "\u897F" : best.y > M[1] ? "\u5357" : "\u5317"}\u632A\u4E86 ${Math.round(Math.hypot(best.x - M[0], best.y - M[1]))} \u7C73\uFF09\u3002`);
          M = [best.x, best.y];
        }
      }
    }
    if (form==="city-round" && !want.center) {
      const target=.91*builtR;
      let best=-Infinity, proposed=M;
      for (let j=2;j<n-2;j++) for(let i=2;i<n-2;i++) {
        const x=site.X(i), y=site.Y(j);
        const d=Math.hypot(x-M[0],y-M[1]);
        if(d>builtR*.9 || site.slopeAt(x,y)>.18 || site.wet(x,y,18))continue;
        const radius=Math.min(target,site.fbil(site.fine.wd,x,y),half*.92-Math.max(Math.abs(x),Math.abs(y)));
        const score=radius-d*.29;
        if(score>best){best=score;proposed=[x,y];}
      }
      M=proposed;
    }
    if(input.wonderCitySeat && !site.snowAt(...input.wonderCitySeat) && !site.wet(...input.wonderCitySeat,14))
      M=input.wonderCitySeat.slice();
    // 借河岸或坡地调整城址后，炉井随城心落地，宅基检验和融雪材质共用这一位置。
    if(site.fine?.ancient?.forest && site.rootAt(...M)>25) {
      // 其它城市只在原城心压根时挪到邻近空地。
      const [ox,oy]=M;
      let best=Infinity;
      for(let k=0;k<N;k++) {
        const x=site.X(k%n),y=site.Y(k/n|0),d=Math.hypot(x-ox,y-oy);
        if(d>=best || site.rootAt(x,y)>12 || site.wet(x,y,22) || onCreek(x,y) ||
            site.slope[k]>p.maxSlope || site.snowAt(x,y) || island&&!island.mask[k])continue;
        const cost=d+site.slope[k]*310;
        if(cost<best){M=[x,y];best=cost;}
      }
    }
    if(input.city.refuge) site.hearth=M;
    if (CP.kind === "fort" || CP.kind === "pass") M = pickStrongSite(site, CP, M, input, p);
    const bridgeWonder = input.city.wonders?.find((w: any): any => (self as any).DataWonders.PROTO_BY_ID[w.proto]?.urbanSlot === "bridge");
    if (bridgeWonder) p.maxBridgeSpan = Math.max(p.maxBridgeSpan, bridgeWonder.size.w);
    const costB = buildCost(site, p, true);
    if (CP.kind !== "fort" && CP.kind !== "pass" && site.rivers.length && (input.navigation || input.city.population > 9e3 || R() < 0.4)) {
      const ws: any[] = [], cells: any[] = [];
      for (let k = 0; k < N; k++) if (site.riverD[k] < 0 && site.land[k] > 0) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (Math.hypot(x - M[0], y - M[1]) > builtR * 1.5 + 300) continue;
        const w = site.riverWidthAt(x, y);
        ws.push(w);
        cells.push(k);
      }
      ws.sort((a: any, b: any) : any => a - b);
      const wTyp = ws.length ? ws[ws.length >> 1] : Infinity;
      if(form==="city-canal" && input.wonderCanalSpan){
        p.maxBridgeSpan=Math.max(p.maxBridgeSpan,input.wonderCanalSpan);
        for(const k of cells){
          const w=site.riverWidthAt(site.X(k%n),site.Y(Math.floor(k/n)));
          if(w>0 && w<=p.maxBridgeSpan){costB[k]=5+w*.06;CP.cross=true;CP.crossW=input.wonderCanalSpan/1.35;}
        }
      }
      if (!input.navigation && wTyp <= p.maxBridgeSpan * 0.8) {
        p.maxBridgeSpan = Math.max(p.maxBridgeSpan, wTyp * 1.6);
        for (const k of cells) {
          const width=site.riverWidthAt(site.X(k%n),site.Y(k/n|0));
          if(width<=0 || width>p.maxBridgeSpan) continue;
          costB[k]=5+width*.06;
          CP.cross=true;
          CP.crossW=wTyp;
        }
      }
    }
    if (!CP.cross && site.rivers.length) {
      for (let k = 0; k < N; k++) if (site.riverD[k] < cell * 0.35 && site.land[k] > 0) costB[k] = Infinity;
    }
    if (site.maxRiverW > 0 && site.maxRiverW <= 46) p.floodBand = Math.min(p.floodBand, 9);
    {
      const nzU = noise2(hash32(p.seed, "urban-shape")), sc = Math.max(260, builtR * 0.95), roadM = new Uint8Array(N);
      for (const r of input.roads) for (let i = 2; i < r.pts.length; i += 2) rasterLine(roadM, n, cell, half, r.pts[i - 2], r.pts[i - 1], r.pts[i], r.pts[i + 1], cell * 0.6, 1);
      const dRoad = lfDist(roadM, n, n, cell), rl = 90 + builtR * 0.14;
      for (let k = 0; k < N; k++) {
        if (island && !island.mask[k]) costB[k] = Infinity;
        if (!isFinite(costB[k])) continue;
        if (climateCosts) costB[k] *= 1 + climateCosts[k];
        const x = site.X(k % n), y = site.Y(k / n | 0);
        costB[k] *= Math.max(0.5, 1 + 0.3 * nzU(x / sc, y / sc) + 0.15 * nzU(x / (sc * 0.42) + 7.1, y / (sc * 0.42) - 3.3) - 0.24 * Math.exp(-dRoad[k] / rl));
      }
    }
    const dist = dijkstra(n, costB, [site.idx(M[0], M[1])].filter((k: any) : any => k >= 0));
    {
      const SR = rng(hash32(p.seed, "outline"));
      let a1 = SR() * Math.PI;
      if (growth) a1 = growth.main;
      else if (input.roads.length) {
        const r0 = input.roads[0].pts;
        let bi = 2, bd = Infinity;
        for (let i = 2; i < r0.length; i += 2) {
          const d = Math.hypot((r0[i] + r0[i - 2]) / 2 - M[0], (r0[i + 1] + r0[i - 1]) / 2 - M[1]);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        a1 = Math.atan2(r0[bi + 1] - r0[bi - 1], r0[bi] - r0[bi - 2]);
      }
      const e1 = 0.07 + 0.13 * SR() + (input.roads.length ? small*.245 : 0), e2 = 0.04 + 0.07 * SR(), e3 = 0.02 + 0.04 * SR(), a2 = SR() * 6.2832, a3 = SR() * 6.2832;
      for (let k = 0; k < N; k++) {
        if (!isFinite(dist[k])) continue;
        const th = Math.atan2(site.Y(k / n | 0) - M[1], site.X(k % n) - M[0]);
        let stretch = e1 * Math.cos(2 * (th - a1));
        if (growth?.form === "long") stretch = .46 * Math.cos(2 * (th - a1));
        if (growth?.form === "compact") stretch *= .22;
        if (growth?.form === "offset") stretch = stretch * .55 + .26 * Math.cos(th - a1 - growth.side * .8);
        if (growth?.form === "fan") stretch = .38 * Math.max(0, Math.cos(th - a1), Math.cos(th - growth.second)) ** 4;
        dist[k] *= 1 - stretch + e2 * Math.cos(3 * th + a2) + e3 * Math.cos(5 * th + a3);
      }
    }
    const urbanRaw = new Float32Array(N);
    {
      const cand: any[] = [];
      for (let k = 0; k < N; k++) {
        const i = k % n, j = k / n | 0;
        if (i < 2 || j < 2 || i > n - 3 || j > n - 3) continue;
        if (site.land[k] <= 0 || site.riverD[k] < Math.max(6, p.floodBand * 0.5) || site.shoreD[k] < p.shoreBuffer * 0.6 || site.slope[k] > p.maxSlope || !isFinite(dist[k])) continue;
        cand.push(k);
      }
      cand.sort((a: any, b: any) : any => dist[a] - dist[b] || a - b);
      const target = p.builtArea * 1.22;
      const reachMax = builtR * 2.1 + 250;
      let acc = 0;
      for (const k of cand) {
        if (acc >= target || dist[k] > reachMax) break;
        urbanRaw[k] = 1;
        acc += cell * cell;
      }
      if (acc < target * 0.8) {
        const f = target / Math.max(acc, target * 0.25);
        p.builtArea = Math.max(Math.min(p.builtArea, 4e4), acc / 1.22);
        p.storeys = [p.storeys[0] + (f > 1.6 ? 1 : 0), p.storeys[1] + (f > 1.25 ? 1 : 0) + (f > 2.2 ? 1 : 0)];
        p.coverage = Math.min(0.85, p.coverage * Math.min(1.3, Math.sqrt(f)));
        notes.push(`\u7528\u5730\uFF1A\u57CE\u5740\u53EF\u5EFA\u5730\u53EA\u6709\u6240\u9700\u7684 ${Math.round(100 / f)}%\uFF0C\u4EBA\u53E3\u6324\u5728\u66F4\u5BC6\u3001\u66F4\u9AD8\u7684\u623F\u5B50\u91CC\u3002`);
      }
    }
    const farComps: any[] = [];
    let allowMask: any = null, mainMask: any = null, urbanComponents: any = null;
    {
      const comp = new Int32Array(N).fill(-1), sizes: any[] = [], reps: any[] = [];
      for (let k0 = 0; k0 < N; k0++) {
        if (!urbanRaw[k0] || comp[k0] >= 0) continue;
        const id = sizes.length, st = [k0];
        comp[k0] = id;
        let cnt2 = 0;
        while (st.length) {
          const k: any = st.pop();
          cnt2++;
          const i = k % n, j = k / n | 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const q = jj * n + ii;
            if (urbanRaw[q] && comp[q] < 0) {
              comp[q] = id;
              st.push(q);
            }
          }
        }
        sizes.push(cnt2);
        reps.push(k0);
      }
      const mkk = site.idx(M[0], M[1]);
      let main = mkk >= 0 && comp[mkk] >= 0 ? comp[mkk] : sizes.indexOf(Math.max(...sizes, 0));
      if (main < 0 && sizes.length) main = 0;
      urbanComponents = { ids: comp, main, sizes };
      const tot = sizes.reduce((a: any, b: any) : any => a + b, 0);
      const keepC = new Uint8Array(sizes.length);
      if (main >= 0) keepC[main] = 1;
      for (let c2 = 0; c2 < sizes.length; c2++) {
        if (c2 === main || input.navigation && sizes[c2]>=3) continue;
        if (CP.cross && sizes[c2] >= tot * 0.1) {
          keepC[c2] = 1;
          let bk = -1, bd = Infinity;
          for (let k = 0; k < N; k++) if (comp[k] === c2) {
            const d = Math.hypot(site.X(k % n) - M[0], site.Y(k / n | 0) - M[1]);
            if (d < bd) {
              bd = d;
              bk = k;
            }
          }
          if (bk >= 0) farComps.push(bk);
        } else if (sizes[c2] < tot * 0.1 || CP.cross) {
          for (let k = 0; k < N; k++) if (comp[k] === c2) urbanRaw[k] = 0;
        }
      }
      const dil = (pred: any, r: any) : any => {
        const src = new Uint8Array(N);
        for (let k = 0; k < N; k++) src[k] = pred(k) ? 1 : 0;
        const d = lfDist(src, n, n, cell), o = new Uint8Array(N);
        for (let k = 0; k < N; k++) o[k] = d[k] <= r ? 1 : 0;
        return o;
      };
      if (main >= 0) mainMask = dil((k: any) : any => comp[k] === main && urbanRaw[k], cell * 2.5);
      if (CP.cross) {
        allowMask = dil((k: any) : any => urbanRaw[k] > 0, cell * 3);
        for (let k = 0; k < N; k++) if (site.riverD[k] < 8 && site.land[k] > 0) allowMask[k] = 1;
      }
      if (!farComps.length) CP.cross = false;
    }
    const urban = blur(blur(urbanRaw, n), n);
    if(input.navigation){
      const {center:[cx,cy],radius}=input.navigation;
      const rough=noise2(hash32(p.seed,"canal-wards"));
      for(let k=0;k<N;k++){
        const x=site.X(k%n),y=site.Y(k/n|0);
        if(site.slope[k]>.35 || site.snowAt(x,y))continue;
        const dist=Math.hypot(x-cx,y-cy)/radius+.13*rough(x/260,y/260);
        const amt=1-lfStep(.76,1.39,dist);
        urban[k]=Math.max(urban[k],amt*.93);
      }
    }
    const urbanAt = (x: any, y: any) : any => site.bil(urban, x, y);
    let axisAng = 0;
    {
      const rv = site.rivers.reduce((a: any, b: any) : any => b.length > (a ? a.length : 0) ? b : a, null);
      if (rv && rv.length >= 6) axisAng = Math.atan2(rv[rv.length - 2] - rv[1], rv[rv.length - 3] - rv[0]);
      else if (input.roads.length) {
        const r0 = input.roads[0].pts;
        axisAng = Math.atan2(r0[r0.length - 1] - r0[1], r0[r0.length - 2] - r0[0]);
      }
      axisAng = (axisAng % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2);
      if (axisAng > Math.PI / 4) axisAng -= Math.PI / 2;
    }
    const plan0 = CP.plan;
    let fort = CP.regime === "nomad" ? null : buildFort({ site, p, CP, M, dist, R, input, half, axisAng, allowMask, urban });
    if (CP.plan !== plan0) planParams(p, CP);
    for (const t2 of CP.notes) notes.push(t2);
    CP.notes.length = 0;
    const fixedFortApproach = !!(fort?.frame || fort?.stronghold);
    const outerDefenses = fort?.wall === "rect" || fort?.stronghold || fort?.passPlan ? fort.mask.slice() : [];
    if (fort && fort.frame) M = [fort.frame.cx, fort.frame.cy];
    else if (fort && !fort.stronghold && (!fort.inside(M[0], M[1]) || fort.dWall(M[0], M[1], 400) < Math.min(220, builtR * 0.45))) {
      let best: any = null;
      const bb = bbox(fort.poly);
      for (let y = bb[1]; y < bb[3]; y += cell) for (let x = bb[0]; x < bb[2]; x += cell) {
        const k = site.idx(x, y);
        if (island && !island.mask[k] || !fort.inside(x, y) || site.wet(x, y, 15) || onCreek(x,y)) continue;
        const sc = fort.dWall(x, y, 900) - site.slopeAt(x, y) * 900 - Math.hypot(x - M[0], y - M[1]) * 0.08 - (climateCosts ? Math.min(220, builtR * 0.32) * climateCosts[k] : 0);
        if (!best || sc > best.sc) best = { sc, x, y };
      }
      if (best) M = [best.x, best.y];
    }
    if (fort && fort.wall !== "open") {
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        urban[k] = fort.inside(x, y) ? 1 : 0;
      }
      urban.set(blur(urban, n));
      for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) urban[k] = Math.max(urban[k], 0.95);
    }
    if (CP.cross) notes.push(fort && fort.wall !== "open" ? "\u57CE\u5899\u8DE8\u6CB3\u800C\u7B51\uFF1A\u4E24\u5CB8\u540C\u5728\u57CE\u5185\uFF0C\u8FC7\u6CB3\u5904\u8BBE\u6C34\u95E8\u3002" : "\u57CE\u533A\u8DE8\u6CB3\uFF1A\u4E24\u5CB8\u90FD\u662F\u8857\u5E02\uFF0C\u6865\u628A\u4E24\u5CB8\u8FDE\u8D77\u6765\u3002");
    lap("urban");
    // Exposed bedrock precedes every street. Route the coarse network and test
    // the final surveyed segments against the same outcrops.
    const beds: RockBed[] = site.fine?.deep && city.deep && city.population>=500 &&
        !city.heritage && !city.fort && !city.treeCity
      ? reserveRockBeds(site,city.deep.seed,M,builtR,urbanAt,
          (x,y) => fort && fort.wall!=="open" ? fort.dWall(x,y,200) : Infinity) : [];
    let precincts = [...beds] as ReturnType<typeof reserveWonderPrecincts>;
    const g: any = new RoadGraph(1.5);
    const clearStreet = (ax:number,ay:number,bx:number,by:number,margin:number) =>
      wonderClear(precincts, ax, ay, bx, by, margin);
    if (beds.length) g.roadClear = clearStreet;
    const rockMask = beds.length ? new Uint8Array(N) : null;
    if (rockMask) for (const {ring,bounds:[l,t,r,b]} of beds) {
      const pad = p.wArterial/2+cell*.24;
      for(let j=Math.max(0,Math.floor((t-pad+half)/cell)); j<n && site.Y(j)<=b+pad; j++)
        for(let i=Math.max(0,Math.floor((l-pad+half)/cell)); i<n && site.X(i)<=r+pad; i++) {
          const x=site.X(i), y=site.Y(j);
          if(distPolySeg(ring,x,y,x,y)<pad)rockMask[j*n+i]=1;
        }
    }
    const edgeS = half - cell * 2;
    const outlets = /* @__PURE__ */ new Map();
    const inRouteFrame = (x: any, y: any) : any => Math.max(Math.abs(x), Math.abs(y)) <= edgeS + 0.01;
    const canExit = (x: any, y: any) : any => frameOutlet(site, x, y, 0, 0, p.wArterial) !== null;
    const planExit = (pts: ArrayLike<number>, start: boolean, w: number, crossings?: [number, number][]) => {
      const i = start ? 0 : pts.length - 2, step = start ? 2 : -2;
      let j = i + step;
      while (j + step >= 0 && j + step < pts.length && Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]) < cell * 0.65) j += step;
      return frameOutlet(site, pts[i], pts[i + 1], pts[i] - pts[j], pts[i + 1] - pts[j + 1], w, crossings);
    };
    let gates: any[] = [];
    const clsOf: any = { trunk: 0, regional: 1, local: 2 };
    for (const r of input.roads) {
      const P2 = r.pts, c0 = clsOf[r.cls], crossings = frameRoadEnds(P2, half);
      let entered = false;
      for (let i = 2; i < P2.length; i += 2) {
        const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1];
        for (const [nx, ny, off] of [[1, 0, edgeS], [-1, 0, edgeS], [0, 1, edgeS], [0, -1, edgeS]]) {
          const da = ax * nx + ay * ny - off, db = bx * nx + by * ny - off;
          if (da > 0 === db > 0) continue;
          const tt = da / (da - db), x = ax + (bx - ax) * tt, y = ay + (by - ay) * tt;
          if (Math.abs(x) <= edgeS + 1e-6 && Math.abs(y) <= edgeS + 1e-6) {
            gates.push({ x, y, cls: c0, crossings });
            entered = true;
          }
        }
      }
      if (!entered) {
        let bd = Infinity, bx = 0, by = 0;
        for (let i = 2; i < P2.length; i += 2) {
          const ax = P2[i - 2], ay = P2[i - 1], cx = P2[i], cy = P2[i + 1], dx = cx - ax, dy = cy - ay, L2 = dx * dx + dy * dy, tt = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, x = ax + dx * tt, y = ay + dy * tt, d = Math.hypot(x, y);
          if (d < bd) {
            bd = d;
            bx = x;
            by = y;
          }
        }
        if (bd < input.frame.cellKm * 1e3 * 1.1) {
          const a = Math.atan2(by, bx), s = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
          gates.push({ x: Math.cos(a) * s, y: Math.sin(a) * s, cls: c0, derived: true });
        }
      }
    }
    // 实测路口先占位，擦过窗口的远路只用于补充缺少来路的方向。
    const measured = (gate: { crossings?: number[][] }) => !!gate.crossings?.length;
    gates.sort((a, b) => Number(measured(b)) - Number(measured(a)) || a.cls - b.cls || Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const merged: any[] = [];
    for (const gt of gates) {
      const a = Math.atan2(gt.y, gt.x);
      // 两条实测来路可能同向进城，不能因方向相近就抹掉其中一条。
      if (merged.some(m => !gt.derived && !m.derived
        ? Math.hypot(m.x - gt.x, m.y - gt.y) < (measured(gt) ? 1 : cell * 0.7)
        : Math.abs(angDiff(Math.atan2(m.y, m.x), a)) < 0.26)) continue;
      merged.push(gt);
    }
    gates = merged.slice(0, Math.max(8, merged.filter(measured).length));
    const costA = buildCost(site, p, false);
    // 只有实际穿过图框的世界道路可修多孔桥。保留本地道路、城墙和各材料的单跨限制。
    const bridgeReach = Math.min(360, p.maxBridgeSpan * 6);
    const riverCells: [number, number][] = [];
    for (let k = 0; k < N; k++) {
      if (rockMask?.[k] || !inRouteFrame(site.X(k % n), site.Y(Math.floor(k / n)))) costA[k] = Infinity;
      if (!isFinite(costA[k])) continue;
      if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
        const w = site.riverWidthAt(site.X(k % n), site.Y(k / n | 0));
        if (w > p.maxBridgeSpan && w <= bridgeReach) riverCells.push([k, costA[k] + 18 + w * .25]);
        costA[k] = w > p.maxBridgeSpan ? Infinity : costA[k] + 18 + w * 0.25;
      } else if (site.riverD[k] < p.floodBand) costA[k] += 0.6;
    }
    if (!gates.length) {
      const opts: any[] = [];
      for (let s = 0; s < 24; s++) {
        const a = s / 24 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
        if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k])) opts.push({ a, c: dist[k], x, y });
      }
      opts.sort((a: any, b: any) : any => a.c - b.c);
      for (const o of opts) {
        if (gates.length >= (fort?.stronghold || !fort && input.city.population<100 ? 1 : 2)) break;
        if (gates.some((gg: any) : any => Math.abs(angDiff(Math.atan2(gg.y, gg.x), o.a)) < 1.6)) continue;
        gates.push({ x: o.x, y: o.y, cls: 2, derived: true });
      }
      if (gates.length) notes.push("\u4E16\u754C\u9053\u8DEF\u7F51\u6CA1\u6709\u7ECF\u8FC7\u672C\u57CE\u7A97\u53E3\uFF1A\u57CE\u95E8\u65B9\u5411\u6309\u5730\u5F62\u4EE3\u4EF7\u6700\u4F4E\u7684\u51FA\u53E3\u63A8\u5BFC\u3002");
    } else if (gates.some((gg: any) : any => gg.derived)) notes.push("\u90E8\u5206\u4E16\u754C\u9053\u8DEF\u53EA\u5728\u57CE\u56FE\u7A97\u53E3\u5916\u64E6\u8FC7\uFF1A\u6309\u5176\u6700\u8FD1\u70B9\u65B9\u5411\u63A8\u5BFC\u57CE\u95E8\u3002");
    {
      const wantGates = CP.kind === "fort" ? 1 : CP.kind === "pass" ? 2 :
        !fort && input.city.population<500 ? 2 : Math.max(3, Math.min(7, Math.round(2 + Math.sqrt(input.city.population) / 110)));
      if (gates.length && gates.length < wantGates && !(CP.kind === "pass")) {
        const opts: any[] = [];
        let cmax = 0;
        for (let s2 = 0; s2 < 64; s2++) {
          const a = s2 / 64 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
          if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k]) && !site.wet(x, y, 20)) {
            opts.push({ a: Math.atan2(y - M[1], x - M[0]), c: dist[k], x, y });
            cmax = Math.max(cmax, dist[k]);
          }
        }
        let added = 0;
        while (gates.length < wantGates && opts.length) {
          let best: any = null;
          for (const o of opts) {
            let sep = Infinity;
            for (const gg of gates) sep = Math.min(sep, Math.abs(angDiff(Math.atan2(gg.y - M[1], gg.x - M[0]), o.a)));
            if (sep < 0.8) continue;
            const sc = sep - 0.9 * o.c / (cmax || 1) + (hash32(p.seed, "gate", Math.round(o.a * 100)) & 255) / 255 * 0.25;
            if (!best || sc > best.sc) best = { o, sc };
          }
          if (!best) break;
          gates.push({ x: best.o.x, y: best.o.y, cls: 2, derived: true, extra: true });
          added++;
        }
        if (added) notes.push(`\u4E16\u754C\u9053\u8DEF\u53EA\u6709 ${gates.length - added} \u6761\u8FDB\u57CE\uFF1A\u987A\u5730\u5F62\u8865\u4E86 ${added} \u6761\u901A\u5F80\u56DB\u4E61\u7684\u8DEF\u3002`);
      }
    }
    // 奇观桥须有通往对岸的道路。普通城镇的郊外出口只按同岸可达性推导，
    // 在城墙约束和寻路前，给桥城补一个从对岸进入的方向。
    if (bridgeWonder && site.rivers.length && !fort?.stronghold) {
      let best: any;
      for (let i=0;i<64;i++) {
        const a=i*Math.PI/32, dx=Math.cos(a), dy=Math.sin(a);
        const scale=edgeS/Math.max(Math.abs(dx),Math.abs(dy)), x=dx*scale, y=dy*scale;
        if (!isFinite(costA[site.idx(x,y)]) || site.wet(x,y,20) || !canExit(x,y)) continue;
        const hits=site.riverCrossings(...M,x,y);
        if (hits.length!==1 || hits[0].w<14 || hits[0].w>p.maxBridgeSpan) continue;
        const hit=hits[0], distance=Math.hypot(hit.x-M[0],hit.y-M[1]);
        const score=distance+Math.abs((hit.x-M[0])*hit.tx+(hit.y-M[1])*hit.ty);
        if (!best || score<best.score) best={x,y,score};
      }
      if (best && !gates.some((gt: any): any=>Math.hypot(best.x-gt.x,best.y-gt.y)<edgeS*.25))
        gates.push({x:best.x,y:best.y,cls:1,derived:true});
    }
    for (const gt of gates) {
      let k = site.idx(gt.x, gt.y);
      if (k >= 0 && isFinite(costA[k]) && canExit(gt.x, gt.y)) continue;
      let found = false;
      for (let s = 1; s < n / 3 && !found; s++) for (const sg of [1, -1]) {
        const a = Math.atan2(gt.y, gt.x) + sg * s * cell / edgeS, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc;
        k = site.idx(x, y);
        if (k >= 0 && isFinite(costA[k]) && canExit(x, y)) {
          gt.x = x;
          gt.y = y;
          found = true;
          break;
        }
      }
      if (!found) gt.cls = -1;
    }
    gates = gates.filter((gt: any) : any => gt.cls >= 0);
    if (fort && fort.wall !== "open") {
      const fixedGates = fixedFortApproach ? fort.gates : null;
      for (const P2 of [fort.ring, ...fort.wings]) for (let i = 2; i < P2.length; i += 2) {
        const L2 = Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]), st = Math.max(1, Math.ceil(L2 / (cell * 0.35)));
        for (let s2 = 0; s2 <= st; s2++) {
          const x = P2[i - 2] + (P2[i] - P2[i - 2]) * s2 / st, y = P2[i - 1] + (P2[i + 1] - P2[i - 1]) * s2 / st;
          if (fixedGates && fixedGates.some((gg: any) : any => Math.hypot(gg.x - x, gg.y - y) < cell * 1.3)) continue;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = Math.round((x + half) / cell) + di, jj = Math.round((y + half) / cell) + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            if (Math.hypot(site.X(ii) - x, site.Y(jj) - y) > cell * 0.75) continue;
            const k = jj * n + ii;
            costA[k] = fixedGates ? Infinity : costA[k] + 6;
          }
        }
      }
    }
    const costStitch = costA.slice();
    if (fixedFortApproach) {
      for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) costA[k] = Infinity;
    }
    lap("gates");
    const bridges: any[] = [];
    if (fixedFortApproach && fort.wall !== "open") {
      for (const gt of fort.gates) {
        const start = g.locate(gt.x, gt.y, 1);
        const end = g.addSegment(start, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
        g.nodeKeep[start] = g.nodeKeep[end] = 1;
        const exit = g.addSegment(end, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
        g.nodeKeep[exit] = 1;
        const gateCell = site.idx(gt.x, gt.y), r = Math.ceil(gt.depart / cell), gx = gateCell % n, gy = Math.floor(gateCell / n);
        for (let j = Math.max(0, gy - r); j <= Math.min(n - 1, gy + r); j++) for (let i = Math.max(0, gx - r); i <= Math.min(n - 1, gx + r); i++) {
          const dx = site.X(i) - gt.x, dy = site.Y(j) - gt.y;
          if (dx * gt.ox + dy * gt.oy >= 0 && Math.hypot(dx, dy) < gt.depart - cell * 0.8) costA[j * n + i] = Infinity;
        }
      }
    }
    let marketNode = fort?.stronghold ? g.locate(fort.stronghold.gate.x, fort.stronghold.gate.y, 1) : g.addNode(M[0], M[1]);
    g.nodeKeep[marketNode] = 1;
    const mk = site.idx(M[0], M[1]);
    const order = gates.map((_gt: any, i: any) : any => i).sort((a: any, b: any) : any => gates[a].cls - gates[b].cls || Math.hypot(gates[b].x, gates[b].y) - Math.hypot(gates[a].x, gates[a].y));
    if (order.length > 2) {
      const a0 = Math.atan2(gates[order[0]].y - M[1], gates[order[0]].x - M[0]);
      let bi = 1, bs = -1;
      for (let q = 1; q < order.length; q++) {
        const gq = gates[order[q]], d = Math.abs(angDiff(Math.atan2(gq.y - M[1], gq.x - M[0]), a0)) - gq.cls * 0.35;
        if (d > bs) {
          bs = d;
          bi = q;
        }
      }
      if (bi !== 1) order.splice(1, 0, order.splice(bi, 1)[0]);
    }
    const routes: any[] = [], entries: any[] = [], worldBridgeSpans: any[] = [];
    const pierHeights = new Map<number, number>();
    let failedGates = 0;
    let routed = 0;
    for (const gi of order) {
      const gt = gates[gi], gk = site.idx(gt.x, gt.y);
      let goal = mk, tail = [M[0], M[1]];
      if (routed >= 2 && !fixedFortApproach) {
        let bn = -1, bd = Infinity;
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd) || nd === marketNode) continue;
          const dm = Math.hypot(g.x[nd] - M[0], g.y[nd] - M[1]);
          if (dm < 60 || urbanAt(g.x[nd], g.y[nd]) < 0.5) continue;
          if (fort && fort.wall !== "open" && !fort.inside(g.x[nd], g.y[nd])) continue;
          const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) + 0.6 * dm;
          if (d < bd) {
            bd = d;
            bn = nd;
          }
        }
        if (bn >= 0 && site.idx(g.x[bn], g.y[bn]) >= 0) {
          goal = site.idx(g.x[bn], g.y[bn]);
          tail = [g.x[bn], g.y[bn]];
        }
      }
      routed++;
      if (fixedFortApproach && fort.gates.length) {
        let bg: any = null, bd = Infinity;
        for (const fg of fort.gates) {
          const ox = fg.exitX, oy = fg.exitY, d = Math.hypot(ox - gt.x, oy - gt.y) * (fg.main ? 0.85 : 1);
          if (d < bd && site.idx(ox, oy) >= 0 && Number.isFinite(costA[site.idx(ox, oy)])) {
            bd = d;
            bg = fg;
          }
        }
        if (bg) {
          tail = [bg.exitX, bg.exitY];
          goal = site.idx(tail[0], tail[1]);
          if (fort.wall === "open") tail.push(bg.x, bg.y);
        }
      }
      let entry: any = null;
      if (fort && !fixedFortApproach && fort.wall !== "open" && !fort.inside(gt.x, gt.y)) {
        const ga = Math.atan2(gt.y - M[1], gt.x - M[0]), RP = fort.ring;
        let best: any = null;
        for (let i = 0; i < RP.length - 2; i += 2) {
          const x = RP[i], y = RP[i + 1];
          if (site.wet(x, y, 14) || site.idx(x, y) < 0) continue;
          const sc = Math.abs(angDiff(Math.atan2(y - M[1], x - M[0]), ga)) + Math.hypot(x - gt.x, y - gt.y) / (half * 3);
          if (!best || sc < best.sc) best = { sc, x, y };
        }
        if (best) {
          const prev = entries.find((e: any) : any => Math.hypot(e.x - best.x, e.y - best.y) < 240);
          entry = prev || best;
          if (!prev) entries.push(best);
        }
      }
      let path: any = null;
      if (entry) {
        const ek = site.idx(entry.x, entry.y), p1 = astar(n, costA, gk, ek, 0.32), p2 = p1 && astar(n, costA, ek, goal, 0.32);
        if (p1 && p2) path = p1.concat(p2.slice(1));
      }
      if (!path) path = astar(n, costA, gk, goal, 0.32);
      const roadPoints = (cells: number[]): number[] => {
        const raw = [gt.x, gt.y];
        for (const k of cells.slice(1, -1)) raw.push(site.X(k % n), site.Y(Math.floor(k / n)));
        raw.push(...tail);
        return raw;
      };
      let raw = path ? roadPoints(path) : [], pieces = path && routePieces(site, raw, bridges, p);
      // 湖湾、泉眼和细窄水道可能穿过粗网格的对角线。对真实来路按实际岸线重寻陆路。
      if (!pieces && path && !gt.derived) {
        const dry = astar(n, costA, gk, goal, 0.32, N, (from, to) =>
          site.segDry(site.X(from % n), site.Y(Math.floor(from / n)),
            site.X(to % n), site.Y(Math.floor(to / n)), 2, 3));
        if (dry) {
          path = dry;
          raw = roadPoints(dry);
          pieces = routePieces(site, raw, bridges, p);
        }
      }
      if (!pieces && measured(gt) && site.rivers.length) {
        const destination = tail;
        // 先在同岸找已通往市区的桥头，避免几条来路各架一座并排长桥。
        for (const span of worldBridgeSpans) {
          for (const i of [0, 2]) {
            const x = span[i], y = span[i + 1];
            const approach = astar(n, costA, gk, site.idx(x, y), .32);
            if (!approach) continue;
            tail = [x, y];
            raw = roadPoints(approach);
            pieces = routePieces(site, raw, bridges, p);
            if (pieces) { path = approach; break; }
          }
          if (pieces) break;
        }
        if (!pieces) {
          tail = destination;
          const costs = costA.slice();
          for (const [k, cost] of riverCells) {
            if (fixedFortApproach) {
              const x = site.X(k % n), y = site.Y(Math.floor(k / n));
              if (fort.inside(x, y) || fort.dWall(x, y, cell) < cell) continue;
            }
            costs[k] = cost;
          }
          path = astar(n, costs, gk, goal, .32);
          if (path) {
            raw = roadPoints(path);
            pieces = routePieces(site, raw, bridges, { maxBridgeSpan: bridgeReach });
          }
        }
      }
      if (!pieces) {
        failedGates++;
        continue;
      }
      for (const k of path) costA[k] = Math.max(0.3, costA[k] * (fort && !fort.inside(site.X(k % n), site.Y(k / n | 0)) ? 0.85 : 0.35));
      const w0 = p.wArterial * (gt.cls === 0 ? 1.1 : gt.cls === 1 ? 1 : 0.85);
      let node2 = g.locate(gt.x, gt.y, 2);
      g.nodeKeep[node2] = 2;
      const roadWidth = Math.max(4, w0 * 0.55);
      outlets.set(node2, { target: planExit(raw, true, roadWidth, gt.crossings), width: roadWidth, cls: 0 });
      routes.push({ a: Math.atan2(gt.y - M[1], gt.x - M[0]), pts: raw });
      const marketRoads = beds.length && !fixedFortApproach && routed > 1 ? connectedNodes(g, marketNode) : null;
      for (const pc of pieces) {
        if (pc.bridge) {
          if (!gt.derived) worldBridgeSpans.push(pc.pts);
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 0);
          const spans = Math.ceil(Math.hypot(pc.pts[2] - pc.pts[0], pc.pts[3] - pc.pts[1]) / p.maxBridgeSpan);
          for (let i = 1; i <= spans; i++) {
            const x = pc.pts[0] + (pc.pts[2] - pc.pts[0]) * i / spans;
            const y = pc.pts[1] + (pc.pts[3] - pc.pts[1]) * i / spans;
            node2 = g.addSegment(node2, x, y, Math.max(5, w0 * 0.8), 0, true, i === spans ? 2 : .01);
            if (i < spans) {
              // 桥面高程取自两岸，水中桥墩不能按河床标高绘成下坡。
              const za = site.groundAt(pc.pts[0], pc.pts[1]), zb = site.groundAt(pc.pts[2], pc.pts[3]);
              pierHeights.set(node2, za + (zb - za) * i / spans);
            }
          }
          g.nodeKeep[node2] = 1;
          g.nodeKeep[a] = 1;
          continue;
        }
        const pts = smoothPiece(site, pc.pts, cell, beds, p.wArterial/2);
        for (let q = 2; q < pts.length; q += 2) {
          const mx = (pts[q - 2] + pts[q]) / 2, my = (pts[q - 1] + pts[q + 1]) / 2, inU = urbanAt(mx, my) > 0.3;
          // 几条进城路挤进同一谷口时，接上通往市集的老路即可。
          if (marketRoads && inU && pc === pieces[pieces.length - 1] && (!fort || fort.inside(mx, my))) {
            const join = g.nearestNode(pts[q], pts[q + 1], w0 + 2, node2);
            if (marketRoads.has(join) && canMeetStreet(g, node2, join) &&
                site.segDry(g.x[node2], g.y[node2], g.x[join], g.y[join], w0/2, 3) &&
                g.link(node2, join, w0, 0, false) >= 0) break;
          }
          node2 = g.addSegment(node2, pts[q], pts[q + 1], inU ? w0 : Math.max(4, w0 * 0.55), 0, false, q === pts.length - 2 ? 2 : 1);
        }
      }
    }
    const bridgeLand = fort && !fort.stronghold && !fort.passPlan ? naturalBridgeLand(site, g, urbanComponents, p.maxSlope, builtR, worldBridgeSpans, !CP.cross) : null;
    if (bridgeLand) {
      for (let k = 0; k < N; k++) if (bridgeLand[k]) {
        urbanRaw[k] = 1;
        urban[k] = 1;
      }
    }
    for (const bk of farComps) {
      const path = astar(n, costA, bk, site.idx(M[0], M[1]), 0.32);
      if (!path) continue;
      const raw: any[] = [];
      for (let q = 0; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
      raw.push(g.x[marketNode], g.y[marketNode]);
      const pieces = routePieces(site, raw, bridges, p);
      if (!pieces) continue;
      let node2 = g.locate(raw[0], raw[1], 6);
      g.nodeKeep[node2] = 1;
      for (const pc of pieces) {
        if (pc.bridge) {
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0);
          node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, p.wArterial * 0.8), 0, true, 2);
          g.nodeKeep[node2] = 1;
          g.nodeKeep[a] = 1;
          continue;
        }
        const pts = smoothPiece(site, pc.pts, cell, beds, p.wArterial/2);
        for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 3 : 1);
      }
      routes.push({ a: Math.atan2(raw[1] - M[1], raw[0] - M[0]), pts: raw });
    }
    let drawPlannedDistricts: any;
    if (failedGates) notes.push(`${failedGates} \u4E2A\u4E16\u754C\u9053\u8DEF\u5165\u53E3\u4E0E\u57CE\u5FC3\u4E4B\u95F4\u6CA1\u6709\u53EF\u901A\u884C\u7684\u9646\u8DEF\uFF08\u5BBD\u6C34\u9762\u6216\u9661\u5D16\uFF09\uFF0C\u672A\u8FDE\u901A\u3002`);
    if (fort) {
      if (fort.passPlan) planPassStreets(fort.passPlan, site, p, g);
      else if (fort.frame && (CP.plan === "axial" || CP.plan === "grid")) drawPlannedDistricts = plannedStreets({ p, CP, site, input, bridges }, fort, g);
      else if (fort.frame) {
        for (const fg of fort.gates) {
          if (!site.segDry(fg.x, fg.y, M[0], M[1], p.wArterial / 2 + 1, 3)) continue;
          const nd = g.locate(fg.x, fg.y, 3);
          g.addSegment(nd, M[0], M[1], p.wArterial, 0, false, 3);
        }
      } else if (!fort.stronghold) wallRingRoad({ p, CP, site }, fort, g);
      finishFort({ CP, site, p }, fort, g);
      if (fort.wall !== "open") {
        let portZone: any = null;
        if (fort.frame && fort.wall !== "open" && fort.gates.length && CP.kind !== "pass" && CP.kind !== "fort" && (CP.portCity || input.city.type === "river-city" || axes.terrain === "estuary")) {
          let bg: any = null;
          for (const gt of fort.gates) {
            const ol = Math.hypot(gt.ox, gt.oy) || 1;
            for (let d = 30; d < 760; d += 6) if (site.wet(gt.x + gt.ox / ol * d, gt.y + gt.oy / ol * d, 0)) {
              if (d >= 70 && (!bg || d < bg.d)) bg = { d, gt, ox: gt.ox / ol, oy: gt.oy / ol };
              break;
            }
          }
          if (bg) {
            const Lq = Math.min(1e3, 140 + Math.sqrt(input.city.population) * 2.3), w1 = Lq / 2 + 50, w0 = Math.min(w1, 110 + Math.sqrt(input.city.population) * 0.25), clear = fort.moats.length ? 52 : 34;
            portZone = new Uint8Array(N);
            let cnt2 = 0;
            for (let k = 0; k < N; k++) {
              const x = site.X(k % n), y = site.Y(k / n | 0), px = x - bg.gt.x, py = y - bg.gt.y, t2 = px * bg.ox + py * bg.oy, b = Math.abs(-px * bg.oy + py * bg.ox);
              if (t2 < 12 || t2 > bg.d + 60 || b > w1) continue;
              const wd = site.fine ? site.fbil(site.fine.wd, x, y) : site.shoreD[k];
              if (b > w0 + (w1 - w0) * Math.min(1, t2 / bg.d) && wd > 150) continue;
              if (fort.inside(x, y) || fort.dWall(x, y, 90) < clear || site.wet(x, y, 5) || site.slope[k] > p.maxSlope) continue;
              portZone[k] = 1;
              cnt2++;
            }
            if (cnt2 * cell * cell < 12e3) portZone = null;
            else {
              CP.portGate = bg.gt;
              CP.portSeeds = [];
              for (let d = (bg.gt.depart ?? bg.gt.reach) + 12, st = Math.max(44, Math.min(p.blockDepth * 0.95, (bg.d - 80) / 2)); d < bg.d - 26; d += st) CP.portSeeds.push([bg.gt.x + bg.ox * d, bg.gt.y + bg.oy * d, Math.atan2(bg.oy, bg.ox)]);
              {
                const nd = g.locate(bg.gt.exitX, bg.gt.exitY, 3);
                let dd = bg.d - 16;
                while (dd > 40 && !site.segDry(g.x[nd], g.y[nd], bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial / 2 + 1, 3)) dd -= 12;
                if (dd > (bg.gt.depart ?? bg.gt.reach) + 8) {
                  CP.portLanding = g.addSegment(nd, bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial, 0, false, 3);
                  g.nodeKeep[CP.portLanding] = 3;
                }
              }
            }
          }
        }
        const F = fort.frame;
        const spareArea = CP.suburb !== "none" ? F?.outerArea || 0 : 0;
        const depth = Math.min(p.blockDepth * 4, Math.sqrt(spareArea / Math.max(1, fort.gates.length)) * 0.45);
        const reach = Math.min(builtR * 0.85, depth * 4);
        for (let k = 0; k < N; k++) {
          const x = site.X(k % n), y = site.Y(k / n | 0);
          if (fort.inside(x, y)) continue;
          let occupied = !!portZone?.[k] || !!bridgeLand?.[k];
          if (!occupied && urbanRaw[k] && depth > p.blockDepth && fort.gates.some((gt: any) : any => {
            const dx = x - gt.x, dy = y - gt.y, outward = dx * gt.ox + dy * gt.oy;
            return outward > gt.depart && Math.hypot(dx, dy) < reach;
          })) occupied = !!nearestArterialAngle(g, x, y, depth);
          urban[k] = occupied ? 1 : 0;
        }
        const ub = blur(urban, n);
        for (let k = 0; k < N; k++) urban[k] = fort.inside(site.X(k % n), site.Y(k / n | 0)) ? Math.max(0.95, ub[k]) : portZone && portZone[k] ? Math.max(0.9, ub[k]) : ub[k];
      }
      if (g.degree(marketNode) === 0) {
        marketNode = liveMarketNode(g, g.locate(M[0], M[1], 12), M[0], M[1]);
        g.nodeKeep[marketNode] = 1;
      }
    }
    const planned = !!(fort && fort.frame && (CP.plan === "axial" || CP.plan === "grid") && !CP.planLight);
    let innerW: any = null;
    let estate: any = null;
    const moatClear = moatClearance(fort?.moats || []);
    const clearOfMoat = (ax: any, ay: any, bx: any, by: any, buf: any) : any => moatClear(ax, ay, bx, by, buf) && wonderClear(precincts, ax, ay, bx, by, buf);
    const reservedClear = (ax: any, ay: any, bx: any, by: any, buf: any) : any => estateClear(estate, ax, ay, bx, by, buf) && wonderClear(precincts, ax, ay, bx, by, buf);
    const fortOK = (x: any, y: any, w: any, waterfront2: any = false) : any => {
      if (!reservedClear(x, y, x, y, w / 2 + 1)) return false;
      if (!fort) return true;
      if (fort.wall === "open") return waterfront2 || !(planned && fort.inside(x, y));
      const dw = fort.dWall(x, y, 80), ins = fort.inside(x, y);
      if (fort.passPlan && ins) return false;
      if (fort.stronghold && ins) return false;
      if (!ins && fixedFortApproach && fort.gates.some((gt: any) : any => Math.hypot(x - gt.x, y - gt.y) < gt.depart)) return false;
      if (dw < CP.wallW / 2 + w / 2 + 3) return false;
      if (!ins) {
        if (!bridgeLand?.[site.idx(x, y)] && dw < (fort.moats.length ? 48 : 30)) return false;
        if (!clearOfMoat(x, y, x, y, w / 2 + 3)) return false;
      }
      if (planned && ins && !waterfront2) return false;
      return true;
    };
    const segOK = (ax: any, ay: any, bx: any, by: any, buf: any, step: any) : any => (!site.fine?.ancient?.forest ||
      Math.max(site.rootAt(ax,ay),site.rootAt((ax+bx)*.5,(ay+by)*.5),site.rootAt(bx,by))<95) && reservedClear(ax, ay, bx, by, buf) && moatClear(ax, ay, bx, by, buf) && site.segDry(ax, ay, bx, by, buf, step) && !(fort && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
    const walled = !!(fort && fort.wall !== "open");
    const WF = new Float32Array(N);
    {
      const nzW = noise2(hash32(p.seed, "wealth")), hW = hash32(p.seed, "wealthPole");
      let eS = 0, eN = 0, eLo = Infinity, eHi = -Infinity;
      for (let k = 0; k < N; k++) if (urban[k] > 0.5) {
        const e = site.elev[k];
        eS += e;
        eN++;
        eLo = Math.min(eLo, e);
        eHi = Math.max(eHi, e);
      }
      const eMean = eN ? eS / eN : 0, eRel = Math.max(12, eHi - eLo);
      let rich: any = null, poor: any = null;
      for (let k = 0; k < N; k += 3) {
        if (urban[k] < 0.6) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0), dm = Math.hypot(x - M[0], y - M[1]);
        if (walled && !fort.inside(x, y)) continue;
        const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
        const rs = (site.elev[k] - eMean) / eRel + Math.min(1, sh / 400) * 0.4 - Math.abs(dm - builtR * 0.4) / builtR + nzW(x / 900 + 7, y / 900) * 0.6;
        if (!rich || rs > rich.s) rich = { s: rs, x, y };
        const ps = -(site.elev[k] - eMean) / eRel + Math.exp(-sh / 200) * 0.6 + (walled ? Math.exp(-fort.dWall(x, y, 300) / 150) * 0.4 : dm / builtR * 0.4) + nzW(x / 900 - 5, y / 900) * 0.6;
        if (!poor || ps > poor.s) poor = { s: ps, x, y };
      }
      void hW;
      const rr = builtR * 0.42;
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (urban[k] < 0.05) {
          WF[k] = 0.35;
          continue;
        }
        let w = 0.5 + 0.55 * fbm(nzW, x / 520, y / 520, 2) + 0.22 * Math.max(-1, Math.min(1, (site.elev[k] - eMean) / eRel)) + 0.12 * Math.exp(-Math.hypot(x - M[0], y - M[1]) / (builtR * 0.5));
        if (rich) w += 0.34 * Math.exp(-((x - rich.x) ** 2 + (y - rich.y) ** 2) / (rr * rr));
        if (poor) w -= 0.3 * Math.exp(-((x - poor.x) ** 2 + (y - poor.y) ** 2) / (rr * rr));
        const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
        w -= 0.18 * Math.exp(-sh / 120);
        if (walled) {
          if (!fort.inside(x, y)) w -= 0.3;
          else w -= 0.25 * Math.exp(-fort.dWall(x, y, 300) / 110);
          let dg = 1e9;
          for (const gt of fort.gates) dg = Math.min(dg, Math.hypot(gt.x - x, gt.y - y));
          w -= 0.2 * Math.exp(-dg / 180);
        } else w -= 0.2 * Math.max(0, Math.hypot(x - M[0], y - M[1]) / builtR - 0.7);
        WF[k] = Math.max(0, Math.min(1, w));
      }
    }
    const wealthAt = (x: any, y: any) : any => site.bil(WF, x, y);
    const nzD = noise2(hash32(p.seed, "blocksize"));
    const blockScale = (x: any, y: any) : any => (0.78 + 0.5 * wealthAt(x, y)) * (0.9 + 0.35 * nzD(x / 600, y / 600));
    innerW = buildInnerWall({ site, p, CP, M, input, dist, mainMask }, fort, g);
    // 岩带两侧的绕行街已承担横向连通，不再叠加横切谷地的环路。
    if (!beds.length && routes.length >= 3 && !(fort && fort.frame) && input.city.population > 6e3) {
      const rs = routes.slice().sort((a: any, b: any) : any => a.a - b.a), rr = builtR * 0.58;
      const ptAt = (P2: any) : any => {
        for (let i = 0; i < P2.length; i += 2) if (Math.hypot(P2[i] - M[0], P2[i + 1] - M[1]) <= rr) return [P2[i], P2[i + 1]];
        return null;
      };
      const costC = costStitch.slice();
      for (let k = 0; k < N; k++) {
        if (!isFinite(costC[k])) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (walled && (!fort.inside(x, y) || fort.dWall(x, y, 40) < CP.wallW / 2 + 14)) {
          costC[k] = Infinity;
          continue;
        }
        if (urbanAt(x, y) < 0.45) costC[k] *= 4;
        if (innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + 8) costC[k] += 30;
      }
      let made = 0;
      for (let i = 0; i < rs.length; i++) {
        const A0 = rs[i], B0 = rs[(i + 1) % rs.length];
        let gap = B0.a - A0.a;
        if (gap <= 0) gap += Math.PI * 2;
        if (gap < 0.7 || gap > 2.4) continue;
        const A = ptAt(A0.pts), B = ptAt(B0.pts);
        if (!A || !B) continue;
        const chord = Math.hypot(A[0] - B[0], A[1] - B[1]);
        if (chord < 160) continue;
        const ka = site.idx(A[0], A[1]), kb = site.idx(B[0], B[1]);
        if (ka < 0 || kb < 0) continue;
        const path = astar(n, costC, ka, kb, 0.32);
        if (!path || path.length * cell > chord * 1.7 + cell * 3) continue;
        const raw = [A[0], A[1]];
        for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
        raw.push(B[0], B[1]);
        const pieces = routePieces(site, raw, bridges, p);
        if (!pieces) continue;
        let node2 = g.locate(A[0], A[1], 8);
        for (const pc of pieces) {
          if (pc.bridge) {
            const a = g.locate(pc.pts[0], pc.pts[1], 2);
            if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wStreet * 1.35, 1);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wStreet * 1.2, 1, true, 2);
            g.nodeKeep[node2] = 1;
            continue;
          }
          const pts = smoothPiece(site, pc.pts, cell, beds, p.wArterial/2);
          for (let q = 2; q < pts.length; q += 2) {
            if (!site.segDry(pts[q - 2], pts[q - 1], pts[q], pts[q + 1], 1, 3)) {
              node2 = g.locate(pts[q], pts[q + 1], 3);
              continue;
            }
            node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wStreet * 1.35, 1, false, q === pts.length - 2 ? 8 : 1.5);
          }
        }
        made++;
      }
      if (made) notes.push(`\u57CE\u5185\u5927\u8DEF\u6210\u7F51\uFF1A${made} \u6761\u6A2A\u8857\u628A\u76F8\u90BB\u7684\u8FDB\u57CE\u5927\u8DEF\u8FDE\u8D77\u6765\u3002`);
    }
    {
      const fine = site.fine;
      // 沿实测海岸和河槽取等距线。保留湖畔与小池原有道路，不围绕每片水洼筑街。
      const sea = fine.kind.includes(1);
      const rdAt = (x: number, y: number): number => {
        const river = Math.min(site.riverDist(x, y, 300), fine.cd ? site.fbil(fine.cd, x, y) : Infinity);
        if (!sea) return river;
        const shore = site.fbil(fine.wd, x, y);
        if (fine.lakeDistance && site.fbil(fine.lakeDistance, x, y) <= Math.abs(shore) + fine.cf) return river;
        return Math.min(river, shore);
      };
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, waterfront = false;
      for (let k = 0; k < N; k++) {
        if (urban[k] < 0.4) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0);
        bx0 = Math.min(bx0, x);
        bx1 = Math.max(bx1, x);
        by0 = Math.min(by0, y);
        by1 = Math.max(by1, y);
        if (rdAt(x, y) < 60 + cell / 2) waterfront = true;
      }
      if (waterfront && isFinite(bx0)) {
        bx0 -= 60;
        by0 -= 60;
        bx1 += 60;
        by1 += 60;
        const S = Math.max(bx1 - bx0, by1 - by0);
        let step = 8;
        if (S / step > 900) step = S / 900;
        const m = Math.ceil(S / step) + 1, V = new Float32Array(m * m);
        for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) V[j * m + i] = rdAt(bx0 + i * step, by0 + j * step);
        const level = p.wStreet / 2 + (p.quayKind === "quay" ? 5 : 8);
        let quayLen = 0;
        for (const line of marching(V, m, level)) {
          const W2: any[] = [];
          for (let i = 0; i < line.length; i += 2) W2.push(bx0 + line[i] * step, by0 + line[i + 1] * step);
          if (W2.length < 8) continue;
          const P2 = lfResample(W2, 10), cnt2 = P2.length / 2, ok = new Uint8Array(cnt2), par = new Uint8Array(cnt2);
          for (let i = 0; i < cnt2; i++) {
            const x = P2[i * 2], y = P2[i * 2 + 1];
            const gx = rdAt(x + 6, y) - rdAt(x - 6, y), gy = rdAt(x, y + 6) - rdAt(x, y - 6), gl = Math.hypot(gx, gy) || 1;
            const ix = x + gx / gl * 40, iy = y + gy / gl * 40;
            ok[i] = urbanAt(ix, iy) > 0.5 && urbanAt(x, y) > 0.2 && !site.wet(x, y, p.wStreet / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.4 && fortOK(x, y, p.wStreet, true) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + p.wStreet / 2 + 3) ? 1 : 0;
            par[i] = g.clearance(x, y, p.wStreet + 6, []) < p.wStreet + 2 ? 1 : 0;
          }
          for (let i = 0; i < cnt2; ) {
            if (!par[i]) {
              i++;
              continue;
            }
            let j = i;
            while (j < cnt2 && par[j]) j++;
            if (j - i > 2) for (let q = i; q < j; q++) ok[q] = 0;
            i = j;
          }
          for (let i = 0; i < cnt2; ) {
            if (!ok[i]) {
              i++;
              continue;
            }
            let j = i;
            while (j < cnt2 && ok[j]) j++;
            if (j - i >= 5) {
              const run = douglas(Array.from(P2.slice(i * 2, j * 2)), 1.5);
              let nd = -1;
              for (let q = 2; q < run.length; q += 2) {
                if (!segOK(run[q - 2], run[q - 1], run[q], run[q + 1], p.wStreet / 2 + 1, 3)) {
                  nd = -1;
                  continue;
                }
                if (nd < 0) nd = g.locate(run[q - 2], run[q - 1], 2.5);
                nd = g.addSegment(nd, run[q], run[q + 1], p.wStreet, 1, false, 2.5);
                quayLen += Math.hypot(run[q] - run[q - 2], run[q + 1] - run[q - 1]);
              }
            }
            i = j;
          }
        }
        if (quayLen > 100) notes.push(`滨水街沿岸线延伸 ${(quayLen / 1e3).toFixed(1)} 公里，街巷顺着水岸排开。`);
      }
    }
    // 滨水街可能早于市集支路生成。先从市集接上最近的可达街段，再预留沿街的奇观用地。
    if (!g.degree(marketNode) && (!fort || input.city.wonders?.length)) {
      const x=g.x[marketNode], y=g.y[marketNode];
      let best: any=null;
      for (const e of g.edgesNear(x-builtR,y-builtR,x+builtR,y+builtR)) {
        if (!g.alive[e] || g.ebridge[e] || g.ecls[e]>1) continue;
        const a=g.ea[e], b=g.eb[e], t=projSeg(x,y,g.x[a],g.y[a],g.x[b],g.y[b]);
        const u=g.x[a]+t*(g.x[b]-g.x[a]), v=g.y[a]+t*(g.y[b]-g.y[a]);
        const d=Math.hypot(u-x,v-y);
        if (d>builtR || best && d>=best.d || !segOK(x,y,u,v,p.wStreet/2+1,3)) continue;
        best={e,u,v,d};
      }
      if (best) {
        const join=g.splitEdge(best.e,best.u,best.v);
        if (best.d<.03) marketNode=join;
        else g.addSegment(marketNode,g.x[join],g.y[join],p.wStreet,1,false,.03);
        g.nodeKeep[join]=1;
      }
    }
    precincts = reserveWonderPrecincts({ CP, input, site, p, M, builtR, urbanAt, axisAng, marketNode, precincts }, g, fort, innerW, estate);
    const wonderReplacedSeat = precincts.some((pr: any): any => pr.replacedSeat);
    if (!wonderReplacedSeat && CP.regime !== "nomad") estate = reserveCapitalEstate({ CP, input, site, p, M, builtR, urbanAt, precincts }, g, fort, innerW);
    const former=reserveOldCapital({input,p,site,M,builtR},g,fort,innerW,estate,precincts);
    if(former)precincts.push(former);
    if (precincts.length) g.roadClear = clearStreet;
    if (drawPlannedDistricts) drawPlannedDistricts(precincts);
    const estateRouteClear = (pts: any, margin: any) : any => {
      if (!estate && !precincts.length) return true;
      for (let i = 2; i < pts.length; i += 2) if (!reservedClear(pts[i - 2], pts[i - 1], pts[i], pts[i + 1], margin)) return false;
      return true;
    };
    let estateCosts = costA;
    if (estate || precincts.length) {
      estateCosts = costA.slice();
      const margin = p.wArterial / 2 + 2;
      for (const { bounds: [l, t, r, b] } of [...precincts, ...(estate ? [estate] : [])]) {
        const i0 = Math.max(0, Math.floor((l - margin + half) / cell)), i1 = Math.min(n - 1, Math.ceil((r + margin + half) / cell));
        const j0 = Math.max(0, Math.floor((t - margin + half) / cell)), j1 = Math.min(n - 1, Math.ceil((b + margin + half) / cell));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = site.X(i), y = site.Y(j);
          if (!reservedClear(x, y, x, y, margin)) estateCosts[j * n + i] = costStitch[j * n + i] = Infinity;
        }
      }
    }
    lap("arterials");
    const gridAng = p.cardinal > 0.5 ? 0 : mainAxisAngle(g, M);
    const nzP = noise2(hash32(p.seed, "patch"));
    const field = (x:number, y:number): number => {
      let C = 0, S = 0;
      const add = (a:number, w:number) => {
        C += Math.cos(4 * a) * w;
        S += Math.sin(4 * a) * w;
      };
      add(gridAng, p.gridWeight);
      if(city.deep) {
        // 用街坊尺度的等高线带动整条街转弯，避免跟随单个石块的坡面反复摆动。
        const step=p.blockDepth*.76;
        const u=site.elevAt(x+step,y)-site.elevAt(x-step,y);
        const v=site.elevAt(x,y+step)-site.elevAt(x,y-step);
        add(Math.atan2(v,u),Math.min(1.6,Math.hypot(u,v)*.45));
      }
      const dm = Math.hypot(x - M[0], y - M[1]);
      add(Math.atan2(y - M[1], x - M[0]), p.radialWeight * Math.min(1, dm / 120) * (p.radialFade ? Math.exp(-dm / p.radialFade) : 1));
      if (p.patchWeight) add(Math.PI * nzP(x / p.patchScale, y / p.patchScale), p.patchWeight);
      const e1 = site.elevAt(x + 6, y) - site.elevAt(x - 6, y), e2 = site.elevAt(x, y + 6) - site.elevAt(x, y - 6), sl = Math.hypot(e1, e2) / 12;
      if (sl > 5e-3) add(Math.atan2(e2, e1), p.contourWeight * Math.min(1.5, sl / 0.05));
      const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 600)));
      if (sd < 700) {
        const ga = gradAngle(site, x, y);
        if (ga !== null) add(ga, p.shoreWeight * Math.exp(-sd / 260));
      }
      const ae = nearestArterialAngle(g, x, y, 160);
      if (ae) add(ae[0], p.arterialWeight * Math.exp(-ae[1] / 110));
      return Math.atan2(S, C) / 4 + p.jitter * (Math.PI / 7) * nz(x / 380, y / 380);
    };
    const inertia = CP.plan === "maze" ? 1.04 : CP.plan === "organic" ? 1.15 : 1.3;
    const L = beds.length ? Math.min(p.blockLen,56) : p.blockLen;
    const D = beds.length ? Math.min(p.blockDepth,39) : p.blockDepth;
    const snapDir = beds.length ? rockStreetHeading(site, beds, D) :
      (x: number, y: number, heading: number): number => streetHeading(heading, field(x, y), inertia);
    if (!beds.length && input.city.population>=100 && !fort && !input.navigation && !["nomad", "primitive"].includes(CP.regime)) {
      const approach = small && !growth ? nearestArterialAngle(g, M[0], M[1], Math.min(120, builtR*.48)) : null;
      marketStreets(g, marketNode, growth?.main ?? approach?.[0] ?? gridAng, p, builtR, site, urbanAt, segOK, growth);
    }
    type StreetProposal = {x:number; y:number; n:number; ang:number; kind:number; gen:number; pri:number; seq:number};
    const heap: StreetProposal[] = [];
    let seq = 0;
    const hpush = (q: StreetProposal): void => {
      heap.push(q);
      let c = heap.length - 1;
      while (c > 0) {
        const pp = c - 1 >> 1;
        if (less(heap[pp], heap[c])) break;
        [heap[pp], heap[c]] = [heap[c], heap[pp]];
        c = pp;
      }
    };
    const hpop = (): StreetProposal => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let c = 0;
        for (; ; ) {
          const l = 2 * c + 1, r = l + 1;
          let m = c;
          if (l < heap.length && less(heap[l], heap[m])) m = l;
          if (r < heap.length && less(heap[r], heap[m])) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          c = m;
        }
      }
      return top;
    };
    function less(a: StreetProposal, b: StreetProposal): boolean {
      return a.pri < b.pri || a.pri === b.pri && a.seq < b.seq;
    }
    const RJ = { urban: 0, ang: 0, reach: 0, hit: 0, sep: 0 };
    const propose = (x: number, y: number, nn: number, ang: number, kind: number, gen: number): void => {
      if (urbanAt(x, y) < 0.45) {
        RJ.urban++;
        return;
      }
      const distance=Math.hypot(x-M[0],y-M[1]);
      if (small && distance>builtR*(1.22-.54*small) && gen>0 && !bridgeLand?.[site.idx(x,y)]) return;
      hpush({ x, y, n: nn, ang, kind, gen, pri: distance+gen*(35+small*45),seq:seq++ });
    };
    if (beds.length) {
      // 市场也从现有来路向两翼生长，不在谷底预铺封闭的矩形街坊。
      const x=g.x[marketNode], y=g.y[marketNode];
      const axis=nearestArterialAngle(g,x,y,L)?.[0] ?? growth?.main ?? gridAng;
      for (const turn of [Math.PI/2,-Math.PI/2,0,Math.PI])
        propose(x,y,marketNode,snapDir(x,y,axis+turn),0,0);
      const first=g.nodeCount;
      joinRockLanes(g,beds,p.wLane,marketNode,segOK);
      // At a gallery foot there is often room only for a short, bending lane.
      // Continue from its ends instead of requiring a full block-length frontage.
      for(let node=first;node<g.nodeCount;node++)if(g.nodeKeep[node] && g.degree(node)===1){
        const edge=g.adj[node].find((e:number)=>g.alive[e]);
        const other=g.other(edge,node);
        const heading=Math.atan2(g.y[node]-g.y[other],g.x[node]-g.x[other]);
        for(const turn of [0,Math.PI/2,-Math.PI/2])
          propose(g.x[node],g.y[node],node,snapDir(g.x[node],g.y[node],heading+turn),1,0);
      }
    }
    const wS = p.wStreet, wL = p.wLane;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      if (small && g.ecls[e]>0 && !fort && (hash32(p.seed,"back-street",e)&7)<Math.min(4,Math.round(small*11))) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      if (len < L * 0.5 + 8) {
        if (R() < len / L) {
          const x = (ax + bx) / 2, y = (ay + by) / 2;
          propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
          propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
        }
        continue;
      }
      for (let s = L * 0.5; s < len - 8; s += L * (0.9 + 0.2 * R())) {
        const x = ax + (bx - ax) * s / len, y = ay + (by - ay) * s / len;
        propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
        propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
      }
    }
    for (const [x, y, a] of CP.portSeeds || []) {
      propose(x, y, -1, a + Math.PI / 2, 0, 0);
      propose(x, y, -1, a - Math.PI / 2, 0, 0);
    }
    if (g.degree(marketNode) === 0 && !heap.length) for (let k = 0; k < 4; k++) {
      const a0 = snapDir(M[0], M[1], k * Math.PI / 2);
      propose(M[0], M[1], marketNode, a0, 0, 0);
    }
    if (p.radialWeight > 0.4 && CP.plan === "radial") {
      const used = g.adj[marketNode].map((e: any) : any => {
        const o = g.other(e, marketNode);
        return Math.atan2(g.y[o] - M[1], g.x[o] - M[0]);
      }).sort((a: any, b: any) : any => a - b);
      for (let k = 0; k < used.length; k++) {
        const a = used[k], b = k + 1 < used.length ? used[k + 1] : used[0] + Math.PI * 2;
        if (b - a > 1.4) propose(M[0], M[1], marketNode, (a + b) / 2, 0, 0);
      }
    }
    const streetBudget=p.builtArea/(L*D);
    // 无墙集镇有些住户直接依附过境路和背街，无需为每户再围出新街坊。
    const ribbonShare=!fort && CP.suburb!=="none" ? Math.min(.46, small*1.4, (1-small)*.95) : 0;
    const maxEdges=Math.min(12e3, Math.round((streetBudget*(3.2-small*.6)+(400*(1-small)**3+42*small)*p.settlementScale)*(1-ribbonShare)));
    const valid = (x: any, y: any, w: any) : any => (!site.fine?.ancient?.forest || site.rootAt(x,y)<65) && Math.abs(x) < edgeS && Math.abs(y) < edgeS && urbanAt(x, y) > 0.32 && site.slopeAt(x, y) < p.maxSlope * 1.35 && !site.wet(x, y, w / 2 + 2) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > w / 2 + 2) && fortOK(x, y, w) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + w / 2 + 3);
    let accepted = 0, rejected = 0;
    const edge0 = g.ea.length;
    while (heap.length && g.ea.length - edge0 < maxEdges) {
      const q = hpop();
      const thru = q.gen <= 3 && (hash32(p.seed, "thru", Math.round(q.x / 40), Math.round(q.y / 40)) & 1023) < 260;
      const cls = q.gen === 0 || small<.3 && (q.gen === 1 || thru) ? 1 : 2, w = cls === 1 ? wS : wL;
      const len = (q.kind === 0 ? D : L) * (1 + (R() - 0.5) * p.jitter * 0.5) * blockScale(q.x, q.y);
      const dx = Math.cos(q.ang), dy = Math.sin(q.ang);
      let s = q.n >= 0 && g.adj[q.n] ? q.n : -1;
      if (s < 0) {
        const near = g.nearestNode(q.x, q.y, 6);
        s = near >= 0 ? near : g.locate(q.x, q.y, 0.6);
      }
      if (g.degree(s) >= 4 || g.minAngleAt(s, dx, dy) < minStreetAngle) {
        rejected++;
        RJ.ang++;
        continue;
      }
      const sx = g.x[s], sy = g.y[s];
      let reach = 0;
      for (let d = 4; d <= len; d += 4) {
        if (!valid(sx + dx * d, sy + dy * d, w)) break;
        reach = d;
      }
      if (reach < Math.max(18, len * 0.45)) {
        rejected++;
        RJ.reach++;
        continue;
      }
      let ex = sx + dx * reach, ey = sy + dy * reach, endNode = -1, connected = false;
      const hit = g.firstHit(s, ex, ey);
      if (hit) {
        const e = hit.e, ea = g.ea[e], eb = g.eb[e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
        if (g.ebridge[e] || Math.acos(Math.min(1, Math.abs((edx * dx + edy * dy) / el))) < minStreetAngle || hit.t * reach < 12) {
          rejected++;
          RJ.hit++;
          continue;
        }
        ex = hit.x;
        ey = hit.y;
        connected = true;
        const nd = Math.hypot(g.x[ea] - ex, g.y[ea] - ey) < el / 2 ? ea : eb;
        const gap = Math.hypot(g.x[nd] - ex, g.y[nd] - ey);
        if (gap < Math.min(14, L * 0.16)) {
          if (canMeetStreet(g, s, nd) && segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 4)) {
            endNode = nd;
            ex = g.x[nd];
            ey = g.y[nd];
          } else if (g.degree(nd) >= 3 && gap < w + 2) {
            rejected++;
            RJ.hit++;
            continue;
          }
        }
      } else {
        const rN = Math.min(L, D) * 0.36;
        let best = -1, bd = rN;
        const cand: number[] = [];
        g.nmark++;
        g.ng.query(ex - rN, ey - rN, ex + rN, ey + rN, cand, g.nstamp, g.nmark);
        for (const nd of cand) {
          const d = Math.hypot(g.x[nd] - ex, g.y[nd] - ey);
          if (d >= bd || !canMeetStreet(g, s, nd)) continue;
          if (!segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 5)) continue;
          best = nd;
          bd = d;
        }
        if (best >= 0) {
          endNode = best;
          ex = g.x[best];
          ey = g.y[best];
          connected = true;
        } else {
          const rE = D * 0.3;
          let be = -1, bdist = rE, px = 0, py = 0;
          for (const e of g.edgesNear(ex - rE, ey - rE, ex + rE, ey + rE)) {
            const a = g.ea[e], b = g.eb[e];
            if (g.ebridge[e] || a === s || b === s) continue;
            const d = distPtSeg(ex, ey, g.x[a], g.y[a], g.x[b], g.y[b]);
            if (d >= bdist) continue;
            const tq = Math.max(0.02, Math.min(0.98, ((ex - g.x[a]) * (g.x[b] - g.x[a]) + (ey - g.y[a]) * (g.y[b] - g.y[a])) / ((g.x[b] - g.x[a]) ** 2 + (g.y[b] - g.y[a]) ** 2 || 1)));
            const qx = g.x[a] + (g.x[b] - g.x[a]) * tq, qy = g.y[a] + (g.y[b] - g.y[a]) * tq, vx = qx - sx, vy = qy - sy, vl = Math.hypot(vx, vy);
            if (vl < 15) continue;
            const edx = g.x[b] - g.x[a], edy = g.y[b] - g.y[a], el = Math.hypot(edx, edy) || 1;
            if (Math.acos(Math.min(1, Math.abs((edx * vx + edy * vy) / (el * vl)))) < minStreetAngle || g.minAngleAt(s, vx, vy) < minStreetAngle) continue;
            if ((tq * el < w + 2 && g.degree(a) >= 3) || ((1 - tq) * el < w + 2 && g.degree(b) >= 3)) continue;
            const h2 = g.firstHit(s, qx, qy, e);
            if (h2) continue;
            if (!segOK(sx, sy, qx, qy, w / 2 + 1.5, 5)) continue;
            be = e;
            bdist = d;
            px = qx;
            py = qy;
          }
          if (be >= 0) {
            ex = px;
            ey = py;
            connected = true;
          }
        }
      }
      const minSep = Math.min(D, L) * 0.36;
      let ok = true;
      for (const f of connected ? [0.3, 0.5] : [0.35, 0.65, 1]) {
        const x = sx + (ex - sx) * f, y = sy + (ey - sy) * f;
        if (g.clearance(x, y, minSep, [s, endNode]) < minSep * (f === 1 ? 0.8 : 1)) {
          ok = false;
          break;
        }
      }
      if (!ok || !reservedClear(sx, sy, ex, ey, w / 2 + 2) || !moatClear(sx, sy, ex, ey, w / 2 + 2)) {
        rejected++;
        RJ.sep++;
        continue;
      }
      const nb = endNode >= 0 ? (g.link(s, endNode, w, cls, false), endNode) : g.addSegment(s, ex, ey, w, cls, false, 0.5);
      accepted++;
      if (!connected) {
        const na = snapDir(ex, ey, q.ang);
        if (R() < p.continueProb) propose(ex, ey, nb, na, q.kind, q.gen + 1);
        for (const sg of [1, -1]) if (R() < p.branchProb) propose(ex, ey, nb, snapDir(ex, ey, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
      }
      const segL = Math.hypot(ex - sx, ey - sy), step = q.kind === 0 ? L : D;
      if (segL > step * 1.35) for (let d = step * 0.6; d < segL - step * 0.4; d += step) {
        const x = sx + (ex - sx) * d / segL, y = sy + (ey - sy) * d / segL;
        for (const sg of [1, -1]) propose(x, y, -1, snapDir(x, y, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
      }
    }
    const shoreBends = /* @__PURE__ */ new Map();
    const shoreJoins = joinShoreStreets(g, site, p.wStreet, p.blockLen, (ax: any, ay: any, bx: any, by: any, margin: any) : any => urbanAt(bx, by) > 0.25 && fortOK(bx, by, p.wStreet, true) && site.slopeAt(bx, by) < p.maxSlope && segOK(ax, ay, bx, by, margin, 2) && (!site.fine?.cd || Math.min(site.fbil(site.fine.cd, ax, ay), site.fbil(site.fine.cd, (ax + bx) / 2, (ay + by) / 2), site.fbil(site.fine.cd, bx, by)) > margin), (node2: any, width: any) : any => shoreBends.set(node2, width));
    if (shoreJoins) notes.push(`\u6CBF\u5CB8\u8DEF\uFF1A${shoreJoins} \u5904\u4E34\u6C34\u8857\u53E3\u8F6C\u5165\u6CBF\u5CB8\u8DEF\u6216\u76F8\u90BB\u8857\u9053\u3002`);
    lap("streets");
    let pruned = 0, joined = 0;
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
        const e = g.adj[nd].find((ee: any) : any => g.alive[ee]);
        if (e === void 0 || g.ecls[e] === 0) continue;
        const o = g.other(e, nd), dx = g.x[nd] - g.x[o], dy = g.y[nd] - g.y[o], dl = Math.hypot(dx, dy) || 1;
        const reachL = D * 0.75, tx = g.x[nd] + dx / dl * reachL, ty = g.y[nd] + dy / dl * reachL;
        const hit = g.firstHit(nd, tx, ty);
        if (hit && pass < 6 && !g.ebridge[hit.e]) {
          const ea = g.ea[hit.e], eb = g.eb[hit.e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
          // A final dangling street follows the same junction rules as a growing branch.
          const near = g.nearestNode(hit.x, hit.y, g.ew[e] + 2, nd);
          const merge = near >= 0 && g.degree(near) >= 3;
          const x = merge ? g.x[near] : hit.x, y = merge ? g.y[near] : hit.y;
          const fits = merge ? canMeetStreet(g, nd, near) :
            Math.abs(edx * dy - edy * dx) / (el * dl) >= Math.sin(minStreetAngle);
          if (fits && segOK(g.x[nd], g.y[nd], x, y, g.ew[e] / 2 + 1.5, 4) && urbanAt(x, y) > 0.2) {
            if (merge) g.link(nd, near, g.ew[e], g.ecls[e], false);
            else g.addSegment(nd, x, y, g.ew[e], g.ecls[e], false, 0.5);
            joined++;
            changed = true;
            continue;
          }
        }
        g.removeEdge(e);
        pruned++;
        changed = true;
      }
      if (!changed) break;
    }
    {
      const seen = new Uint8Array(g.nodeCount), st = [marketNode];
      seen[marketNode] = 1;
      while (st.length) {
        const u: any = st.pop();
        for (const e of g.adj[u]) {
          if (!g.alive[e]) continue;
          const v = g.other(e, u);
          if (!seen[v]) {
            seen[v] = 1;
            st.push(v);
          }
        }
      }
      const compOf = new Int32Array(g.nodeCount).fill(-1), comps: any[] = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (seen[nd] || compOf[nd] >= 0 || !g.degree(nd)) continue;
        const cid = comps.length, list = [nd], stk = [nd];
        compOf[nd] = cid;
        let art = false, edge = false;
        while (stk.length) {
          const u: any = stk.pop();
          if (outlets.has(u)) edge = true;
          for (const e of g.adj[u]) {
            if (!g.alive[e]) continue;
            if (g.ecls[e] === 0) art = true;
            const v = g.other(e, u);
            if (compOf[v] < 0 && !seen[v]) {
              compOf[v] = cid;
              list.push(v);
              stk.push(v);
            }
          }
        }
        comps.push({ list, art, edge });
      }
      const mainNodes: any[] = [];
      for (let nd = 0; nd < g.nodeCount; nd++) if (seen[nd] && g.degree(nd)) mainNodes.push(nd);
      let stitched = 0;
      for (const cp of comps) {
        if (!(cp.art || cp.edge) || !mainNodes.length) continue;
        let best: any = null;
        for (const u of cp.list) for (let q = 0; q < mainNodes.length; q += Math.max(1, mainNodes.length / 600 | 0)) {
          const v = mainNodes[q], d = Math.hypot(g.x[u] - g.x[v], g.y[u] - g.y[v]);
          if (!best || d < best.d) best = { u, v, d };
        }
        if (!best) continue;
        const ax = g.x[best.u], ay = g.y[best.u], bx = g.x[best.v], by = g.y[best.v];
        const ok = best.d < cell * 1.5 && segOK(ax, ay, bx, by, p.wStreet / 2 + 1, 3);
        if (ok) g.addSegment(best.u, g.x[best.v], g.y[best.v], p.wStreet, 1, false, 0.5);
        else {
          const path = astar(n, costStitch, site.idx(g.x[best.u], g.y[best.u]), site.idx(g.x[best.v], g.y[best.v]), 0.32);
          if (!path) continue;
          const raw = [g.x[best.u], g.y[best.u]];
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          raw.push(g.x[best.v], g.y[best.v]);
          const pieces = routePieces(site, raw, bridges, p);
          if (!pieces) continue;
          const roads2 = pieces.map((pc: any) : any => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell, beds, p.wArterial/2) });
          if (!roads2.every((pc: any) : any => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
          let node2 = best.u;
          for (const pc of roads2) {
            if (pc.bridge) {
              node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
              node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
              g.nodeKeep[node2] = 1;
              continue;
            }
            const pts = pc.pts;
            for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 2 : 1);
          }
        }
        for (const u of cp.list) seen[u] = 1;
        stitched++;
      }
      const seen2 = new Uint8Array(g.nodeCount), st2 = [marketNode];
      seen2[marketNode] = 1;
      while (st2.length) {
        const u: any = st2.pop();
        for (const e of g.adj[u]) {
          if (!g.alive[e]) continue;
          const v = g.other(e, u);
          if (!seen2[v]) {
            seen2[v] = 1;
            st2.push(v);
          }
        }
      }
      for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !seen2[g.ea[e]] && !seen2[g.eb[e]]) {
        g.removeEdge(e);
        pruned++;
      }
      if (stitched) notes.push(`${stitched} \u6BB5\u51FA\u57CE\u5927\u8DEF\u4E0E\u57CE\u5185\u8857\u9053\u672A\u76F8\u8FDE\uFF0C\u5DF2\u987A\u5730\u5F62\u63A5\u5165\u3002`);
      let out = false;
      for (let nd = 0; nd < g.nodeCount && !out; nd++) if (g.degree(nd) && outlets.has(nd)) out = true;
      if (!out) {
        const goals: any[] = [];
        for (let s2 = 0; s2 < 32; s2++) {
          const a = s2 / 32 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
          if (k >= 0 && isFinite(costA[k]) && canExit(Math.cos(a) * sc, Math.sin(a) * sc)) goals.push({ k, x: Math.cos(a) * sc, y: Math.sin(a) * sc, d: Math.hypot(Math.cos(a) * sc - M[0], Math.sin(a) * sc - M[1]) });
        }
        goals.sort((A2: any, B2: any) : any => A2.d - B2.d);
        let made = 0;
        const firstGate = fort?.gates?.[0];
        const startNode = firstGate ? g.locate(firstGate.exitX ?? firstGate.x, firstGate.exitY ?? firstGate.y, 6) : marketNode;
        for (const gl of goals) {
          if (made >= 2) break;
          const path = astar(n, estateCosts, site.idx(g.x[startNode], g.y[startNode]), gl.k, 0.32);
          if (!path) continue;
          const raw = [g.x[startNode], g.y[startNode]];
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          raw.push(gl.x, gl.y);
          const pieces = routePieces(site, raw, bridges, p);
          if (!pieces) continue;
          const roads2 = pieces.map((pc: any) : any => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell, beds, p.wArterial/2) });
          if (!roads2.every((pc: any) : any => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
          let node2 = startNode;
          for (const pc of roads2) {
            if (pc.bridge) {
              node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
              node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
              continue;
            }
            const pts = pc.pts;
            for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial * 0.85, 0, false, 1);
          }
          g.nodeKeep[node2] = 2;
          outlets.set(node2, { target: planExit(raw, false, p.wArterial * 0.85), width: p.wArterial * 0.85, cls: 0 });
          made++;
          goals.splice(0, goals.length, ...goals.filter((o: any) : any => Math.hypot(o.x - gl.x, o.y - gl.y) > half));
        }
        if (made) notes.push("\u4E16\u754C\u9053\u8DEF\u6CA1\u6709\u8FDB\u5165\u672C\u57CE\uFF1A\u987A\u5730\u5F62\u5F00\u51FA" + made + "\u6761\u51FA\u57CE\u8DEF\u3002");
      }
    }
    {
      let fixedX = 0;
      for (let guard = 0; guard < 4; guard++) {
        let any = false;
        const al: any[] = [];
        for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !g.ebridge[e]) al.push(e);
        const eg = new Grid(60), stamp = new Int32Array(g.ea.length + 1);
        let mark = 0;
        for (const e of al) eg.insertBox(e, Math.min(g.x[g.ea[e]], g.x[g.eb[e]]), Math.min(g.y[g.ea[e]], g.y[g.eb[e]]), Math.max(g.x[g.ea[e]], g.x[g.eb[e]]), Math.max(g.y[g.ea[e]], g.y[g.eb[e]]));
        for (const e of al) {
          if (!g.alive[e]) continue;
          const a = g.ea[e], b = g.eb[e], near: any[] = [];
          mark++;
          eg.query(Math.min(g.x[a], g.x[b]), Math.min(g.y[a], g.y[b]), Math.max(g.x[a], g.x[b]), Math.max(g.y[a], g.y[b]), near, stamp, mark);
          for (const f of near) {
            if (f === e || !g.alive[f] || g.ebridge[f]) continue;
            const c = g.ea[f], d = g.eb[f];
            if (c === a || c === b || d === a || d === b) continue;
            const r = segX(g.x[a], g.y[a], g.x[b], g.y[b], g.x[c], g.y[c], g.x[d], g.y[d], -1e-6);
            if (!r) continue;
            const x = g.x[a] + (g.x[b] - g.x[a]) * r[0], y = g.y[a] + (g.y[b] - g.y[a]) * r[0];
            const n1 = g.splitEdge(e, x, y);
            const f2 = g.adj[c].find((q: any) : any => g.alive[q] && g.other(q, c) === d);
            if (f2 !== void 0 && n1 !== c && n1 !== d) {
              const w2 = g.ew[f2], c2 = g.ecls[f2];
              g.removeEdge(f2);
              g.pushEdge(c, n1, w2, c2, false);
              g.pushEdge(n1, d, w2, c2, false);
            }
            fixedX++;
            any = true;
            break;
          }
        }
        if (!any) break;
      }
      void fixedX;
    }
    {
      // 断头路补桥：路正对着河道断开时，找对岸最近的路口或街道，修桥接过去；没有桥位的干道就近并入路网
      const pop = input.city.population || 0;
      const spanFor = (cls: any) : any => p.maxBridgeSpan * (cls === 0 ? 1 + 0.7 * Math.max(0, Math.min(1, (pop - 2e4) / 12e4)) : 1);
      const bridgeOK = (ax: any, ay: any, bx: any, by: any, buf: any) : any => bridgeAvoidsOpenWater(site, ax, ay, bx, by) && reservedClear(ax, ay, bx, by, buf) && moatClear(ax, ay, bx, by, buf) && !(fort && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
      const lim = half * 0.96;
      const chainDir = (nd: any) : any => {
        let cur = nd, prev = -1, len = 0, x = g.x[nd], y = g.y[nd];
        for (let guard = 0; guard < 8 && len < 28; guard++) {
          const e = g.adj[cur].find((f: any) : any => g.alive[f] && g.other(f, cur) !== prev);
          if (e === void 0) break;
          const o = g.other(e, cur);
          len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
          prev = cur;
          cur = o;
          x = g.x[o];
          y = g.y[o];
          if (g.degree(o) !== 2) break;
        }
        const dx = g.x[nd] - x, dy = g.y[nd] - y, L = Math.hypot(dx, dy);
        return L > 1 ? [dx / L, dy / L] : null;
      };
      const crossFree = (ax: any, ay: any, target: any) : any => {
        const bx = target.x, by = target.y;
        for (const f of g.edgesNear(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.max(ax, bx) + 1, Math.max(ay, by) + 1)) {
          if (f === target.edge) continue;
          const a = g.ea[f], b = g.eb[f];
          if (a === target.node || b === target.node) continue;
          if (segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], 1e-6)) return false;
        }
        return true;
      };
      const handled = new Uint8Array(g.nodeCount + 4096);
      let spanned = 0, merged = 0;
      const ends: any[] = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (g.degree(nd) !== 1 || outlets.has(nd)) continue;
        if (Math.abs(g.x[nd]) > lim || Math.abs(g.y[nd]) > lim) continue;
        const e = g.adj[nd].find((f: any) : any => g.alive[f]);
        if (e === void 0 || g.ebridge[e] || g.nodeKeep[nd] && g.ecls[e] !== 0) continue;
        ends.push(nd);
      }
      ends.sort((a: any, b: any) : any => g.ecls[g.adj[a].find((f: any) : any => g.alive[f])] - g.ecls[g.adj[b].find((f: any) : any => g.alive[f])]);
      for (const nd of ends) {
        if (handled[nd] || g.degree(nd) !== 1) continue;
        const e = g.adj[nd].find((f: any) : any => g.alive[f]);
        if (e === void 0) continue;
        const dir = chainDir(nd);
        if (!dir) continue;
        const w = g.ew[e], cls = g.ecls[e], maxSpan = spanFor(cls), x0 = g.x[nd], y0 = g.y[nd];
        let best: any = null;
        for (const da of [0, 0.16, -0.16, 0.32, -0.32, 0.5, -0.5]) {
          const ux = dir[0] * Math.cos(da) - dir[1] * Math.sin(da), uy = dir[0] * Math.sin(da) + dir[1] * Math.cos(da);
          const reach = maxSpan + 2 * w + 70;
          let wetStart = -1, wetEnd = -1, bad = false;
          for (let s = 1; s <= reach; s += 1.5) {
            const x = x0 + ux * s, y = y0 + uy * s, wet = site.wet(x, y);
            if (wet) {
              if (site.seaAt(x, y)) {
                bad = true;
                break;
              }
              if (wetEnd >= 0) {
                bad = true;
                break;
              }
              if (wetStart < 0) {
                if (s > 34 + w) {
                  bad = true;
                  break;
                }
                wetStart = s;
              }
            } else if (wetStart >= 0 && wetEnd < 0) {
              wetEnd = s;
              break;
            }
          }
          if (bad || wetStart < 0 || wetEnd < 0 || wetEnd - wetStart > maxSpan) continue;
          let land = wetEnd + w / 2 + 3;
          while (land < wetEnd + 30 && site.wet(x0 + ux * land, y0 + uy * land, w / 2 + 1)) land += 1.5;
          const lx = x0 + ux * land, ly = y0 + uy * land;
          if (site.wet(lx, ly, w / 2 + 1) || Math.abs(lx) > lim || Math.abs(ly) > lim) continue;
          if (!bridgeOK(x0, y0, lx, ly, w / 2 + 1) || g.firstHit(nd, lx, ly)) continue;
          const rT = Math.max(34, w * 4);
          let target: any = null;
          const near: any[] = [];
          g.nmark++;
          g.ng.query(lx - rT, ly - rT, lx + rT, ly + rT, near, g.nstamp, g.nmark);
          for (const m of near) {
            if (m === nd || !g.degree(m)) continue;
            const d = Math.hypot(g.x[m] - lx, g.y[m] - ly);
            if (d > rT || (g.x[m] - x0) * ux + (g.y[m] - y0) * uy < wetEnd) continue;
            const facing = g.degree(m) === 1 ? (() : any => {
              const dm = chainDir(m);
              return dm ? -(dm[0] * ux + dm[1] * uy) : 0;
            })() : 0;
            const score = d - (facing > 0.6 ? 25 : 0) + (g.degree(m) === 1 && facing <= 0.6 ? 20 : 0);
            if (!target || score < target.score) target = { node: m, x: g.x[m], y: g.y[m], score };
          }
          for (const f of g.edgesNear(lx - rT, ly - rT, lx + rT, ly + rT)) {
            if (g.ebridge[f]) continue;
            const a = g.ea[f], b = g.eb[f], t = projSeg(lx, ly, g.x[a], g.y[a], g.x[b], g.y[b]);
            if (t <= 0.02 || t >= 0.98) continue;
            const px = g.x[a] + (g.x[b] - g.x[a]) * t, py = g.y[a] + (g.y[b] - g.y[a]) * t, d = Math.hypot(px - lx, py - ly);
            if (d > rT || (px - x0) * ux + (py - y0) * uy < wetEnd) continue;
            if (!target || d < target.score) target = { edge: f, x: px, y: py, score: d };
          }
          if (!target) continue;
          const tail = Math.hypot(target.x - lx, target.y - ly);
          if (tail > 1.5 && (!segOK(lx, ly, target.x, target.y, Math.min(2, w / 2), 2) || !crossFree(lx, ly, target))) continue;
          const score = (wetEnd - wetStart) + target.score * 1.4 + Math.abs(da) * 60;
          if (!best || score < best.score) best = { lx, ly, target, score, span: wetEnd - wetStart, mx: x0 + ux * (wetStart + wetEnd) / 2, my: y0 + uy * (wetStart + wetEnd) / 2 };
        }
        if (best) {
          const landing = g.addSegment(nd, best.lx, best.ly, Math.max(5, w * 0.85), cls, true, 0.5);
          g.nodeKeep[nd] = g.nodeKeep[landing] = 1;
          let end = landing;
          if (Math.hypot(best.target.x - best.lx, best.target.y - best.ly) > 1.5) end = g.addSegment(landing, best.target.x, best.target.y, w, cls, false, 1.5);
          else if (best.target.node !== void 0 && best.target.node !== landing) g.link(landing, best.target.node, w, cls, false);
          handled[nd] = 1;
          if (best.target.node !== void 0) handled[best.target.node] = 1;
          void end;
          bridges.push({ a: [x0, y0], b: [best.lx, best.ly], x: best.mx, y: best.my, w: best.span });
          spanned++;
          continue;
        }
        if (cls !== 0) continue;
        // 过不去的干道：就近并进前方或两侧的路口，不让大路直接断在野地或水边
        let join: any = null;
        for (const f of g.edgesNear(x0 - 110, y0 - 110, x0 + 110, y0 + 110)) {
          if (g.onEdge(nd, f) || g.ebridge[f]) continue;
          const a = g.ea[f], b = g.eb[f], t = Math.max(0, Math.min(1, projSeg(x0, y0, g.x[a], g.y[a], g.x[b], g.y[b])));
          const px = g.x[a] + (g.x[b] - g.x[a]) * t, py = g.y[a] + (g.y[b] - g.y[a]) * t, d = Math.hypot(px - x0, py - y0);
          if (d < 4 || d > 110 || ((px - x0) * dir[0] + (py - y0) * dir[1]) / d < -0.2) continue;
          if (g.edgeBetween(nd, a) >= 0 || g.edgeBetween(nd, b) >= 0) continue;
          if (!join || d < join.d) join = { x: px, y: py, d };
        }
        if (join && segOK(x0, y0, join.x, join.y, w / 2 + 0.5, 2)) {
          const hit = g.firstHit(nd, join.x, join.y);
          if (!hit || Math.hypot(hit.x - join.x, hit.y - join.y) < 1) {
            g.addSegment(nd, join.x, join.y, Math.min(w, p.wStreet * 1.3), Math.max(1, cls), false, 1.5);
            merged++;
          }
        }
      }
      if (spanned) notes.push(`${spanned} \u5904\u65ad\u5728\u6cb3\u8fb9\u7684\u8def\u4fee\u6865\u63a5\u5230\u5bf9\u5cb8\u3002`);
      void merged;
    }
    lap("prune");
    if (!planned && CP.kind !== "fort" && CP.kind !== "pass" && !input.navigation &&
        !["nomad", "primitive", "tribal"].includes(CP.regime) && !["arctic", "steppe", "sylvan"].includes(axes.culture)) {
      completeDistrictStreets(walled ? fort : null, g, site, p, segOK, urbanAt);
    }
    if (fort && fort.wall !== "open" && fort.gates.length) {
      const moatW0 = fort.moats.length ? fort.moats.reduce((m2: any, mo: any) : any => Math.max(m2, mo.w || 0), 0) : 0;
      const buf = CP.wallW / 2 + (moatW0 ? 14 + moatW0 + 8 : 10);
      const districtFaces = new Uint8Array(g.nodeCount);
      for (const face of g.faces()) {
        if (face.some((nd: any) : any => fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], g.y[nd], buf + 1) < buf)) continue;
        const poly = face.flatMap((nd: any) : any => [g.x[nd], g.y[nd]]), a = area(poly);
        if (a < 500 || a > p.blockLen * p.blockDepth * 5) continue;
        const [x, y] = centroidOf(poly);
        if (urbanAt(x, y) < 0.65 || site.wet(x, y, 5) || site.slopeAt(x, y) > p.maxSlope) continue;
        for (const nd of (new Set(face) as any)) districtFaces[nd]++;
      }
      // 城外水岸奇观也是出城路的有效终点，否则清理“无去处”的城门会连带删掉整条接入路。
      const harborPortals = new Set(precincts.filter((pr: any): any => pr.mode === "harbor" && pr.portal)
        .map((pr: any): any => g.nearestNode(...pr.portal, 0.1)));
      const countryNetwork = () : any => {
        const reached = new Uint8Array(g.nodeCount), stack: any[] = [];
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd) || fort.inside(g.x[nd], g.y[nd])) continue;
          if (!outlets.has(nd) && !(districtFaces[nd] >= 2) && nd !== CP.portLanding && !harborPortals.has(nd)) continue;
          reached[nd] = 1;
          stack.push(nd);
        }
        while (stack.length) {
          const u = stack.pop();
          for (const e of g.adj[u]) {
            const v = g.other(e, u);
            if (!g.alive[e] || reached[v] || fort.inside(g.x[v], g.y[v])) continue;
            reached[v] = 1;
            stack.push(v);
          }
        }
        return reached;
      };
      const costG = buildCost(site, p, false), wallBand = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        const dw = fort.inside(x, y) ? 0 : fort.dWall(x, y, buf + 120);
        if (rockMask?.[k] || dw < buf || !inRouteFrame(x, y)) {
          costG[k] = Infinity;
          wallBand[k] = 1;
          continue;
        }
        if (!isFinite(costG[k])) continue;
        if (dw < buf + 120) costG[k] *= 1 + 3 * (1 - (dw - buf) / 120);
        if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
          const w = site.riverWidthAt(x, y);
          costG[k] = w > p.maxBridgeSpan ? Infinity : costG[k] + 18 + w * 0.25;
        }
      }
      let madeG = 0, droppedG = 0;
      for (const gt of fort.gates.slice()) {
        const country = countryNetwork();
        if (gateRoadNodes(g, fort, gt).some((nd: any) : any => country[nd])) continue;
        const secondary = gt.secondary;
        const ol = Math.hypot(gt.ox, gt.oy) || 1, ox = gt.ox / ol, oy = gt.oy / ol;
        let O: any = null;
        const from = gt.fixed ? gt.depart : buf + cell * 0.8;
        for (let d0 = from; d0 <= from + cell * 3; d0 += cell * 0.5) {
          const x = gt.fixed ? gt.exitX + ox * (d0 - from) : gt.x + ox * d0;
          const y = gt.fixed ? gt.exitY + oy * (d0 - from) : gt.y + oy * d0;
          const k = site.idx(x, y);
          if (k >= 0 && isFinite(costG[k])) {
            O = [x, y, k];
            break;
          }
        }
        let path: any = null;
        if (O && !secondary) {
          const nodeAt = /* @__PURE__ */ new Map(), src: any[] = [];
          for (let nd = 0; nd < g.nodeCount; nd++) {
            if (!country[nd]) continue;
            const dx = g.x[nd] - gt.x, dy = g.y[nd] - gt.y;
            if (gt.fixed && dx * ox + dy * oy < from + cell * 0.6) continue;
            const k = site.idx(g.x[nd], g.y[nd]);
            if (k < 0 || wallBand[k] || !isFinite(costG[k])) continue;
            if (fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], g.y[nd], buf + 1) < buf) continue;
            if (Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) < Math.max(buf + 60, from + cell * 1.5)) continue;
            if (!nodeAt.has(k)) {
              nodeAt.set(k, nd);
              src.push(k);
            }
          }
          for (let s2 = 0; s2 < 96; s2++) {
            const a = s2 / 96 * Math.PI * 2;
            if (Math.cos(a) * ox + Math.sin(a) * oy < 0.45) continue;
            const sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
            if (k >= 0 && isFinite(costG[k]) && canExit(site.X(k % n), site.Y(Math.floor(k / n)))) src.push(k);
          }
          const dF = dijkstra(n, costG, src);
          if (isFinite(dF[O[2]])) {
            path = [O[2]];
            let k = O[2];
            const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
            for (let guard = 0; guard < n * 4 && dF[k] > 0; guard++) {
              const i = k % n, j = k / n | 0;
              let bk = -1, bv = dF[k];
              for (let d = 0; d < 8; d++) {
                const ii = i + DI[d], jj = j + DJ[d];
                if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
                const q = jj * n + ii;
                if (dF[q] < bv) {
                  bv = dF[q];
                  bk = q;
                }
              }
              if (bk < 0) break;
              path.push(bk);
              k = bk;
            }
            if (dF[k] > 0) path = null;
            else path.endNode = nodeAt.has(k) ? nodeAt.get(k) : -1;
          }
        }
        let pieces: any = null, raw: any = null;
        if (path) {
          const head = gt.fixed ? [gt.exitX, gt.exitY] : [gt.x, gt.y];
          raw = head.slice();
          if (Math.hypot(O[0] - head[0], O[1] - head[1]) > 1) raw.push(O[0], O[1]);
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          const last = path[path.length - 1];
          if (path.endNode >= 0) raw.push(g.x[path.endNode], g.y[path.endNode]);
          else raw.push(site.X(last % n), site.Y(last / n | 0));
          pieces = routePieces(site, raw, bridges, p);
        }
        if (!pieces) {
          fort.gates.splice(fort.gates.indexOf(gt), 1);
          const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
          const bx = gt.x + Math.cos(ang) * (CP.wallW * 0.5 + 13), by = gt.y + Math.sin(ang) * (CP.wallW * 0.5 + 13);
          fort.features = fort.features.filter((f: any) : any => {
            if (f.kind === "gatehouse") return f.x !== gt.x || f.y !== gt.y;
            if (f.kind === "barbican") return f.x !== bx || f.y !== by;
            return true;
          });
          for (let e = 0; e < g.ea.length; e++) {
            if (!g.alive[e]) continue;
            const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
            const onLead = (x: any, y: any) : any => {
              const dx = x - gt.x, dy = y - gt.y, d = dx * gt.ox + dy * gt.oy;
              return Math.abs(dx * gt.oy - dy * gt.ox) < 2 && d >= -1 && d <= gt.reach + 1 || distPtSeg(x, y, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, gt.exitX, gt.exitY) < 2;
            };
            if (gt.fixed && onLead(ax, ay) && onLead(bx, by) || distPtSeg(gt.x, gt.y, ax, ay, bx, by) < 25 && fort.crosses(ax, ay, bx, by)) g.removeEdge(e);
          }
          droppedG++;
          continue;
        }
        const links = gateRoadNodes(g, fort, gt);
        let inNode = links.length ? links[0] : -1, bd = links.length ? 0 : 40;
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd)) continue;
          const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y);
          if (d < bd) {
            bd = d;
            inNode = nd;
          }
        }
        let node2 = inNode >= 0 ? inNode : g.locate(gt.x, gt.y, 3);
        if (gt.fixed && !links.length) {
          node2 = g.locate(gt.x, gt.y, 1);
          node2 = g.addSegment(node2, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
          node2 = g.addSegment(node2, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
        }
        g.nodeKeep[node2] = 2;
        const w0 = p.wStreet * 1.25;
        // 跨河城门的出城节点可能已在对岸，直接续接桥头，避免从桥头铺陆路折回河中。
        if (beds.length && pieces[1]?.bridge &&
            Math.hypot(g.x[node2] - pieces[1].pts[2], g.y[node2] - pieces[1].pts[3]) < 0.05)
          pieces = pieces.slice(2);
        for (const pc of pieces) {
          if (pc.bridge) {
            const a = g.locate(pc.pts[0], pc.pts[1], 2);
            if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 1);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, w0 * 0.85), 1, true, 2);
            g.nodeKeep[node2] = 1;
            continue;
          }
          const pts = !gt.fixed && pc === pieces[0] && pc.pts.length >= 6 ? [pc.pts[0], pc.pts[1], ...smoothPiece(site, pc.pts.slice(2), cell, beds, p.wArterial/2)] : smoothPiece(site, pc.pts, cell, beds, p.wArterial/2);
          for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], w0, 1, false, q === pts.length - 2 ? 3 : 1);
        }
        g.nodeKeep[node2] = 2;
        if (path.endNode < 0) outlets.set(node2, { target: planExit(raw, false, w0), width: w0, cls: 1 });
        gt.road = true;
        madeG++;
      }
      if (madeG) notes.push(`\u57CE\u95E8\u51FA\u8DEF\uFF1A${madeG} \u5EA7\u57CE\u95E8\u5916\u539F\u672C\u6CA1\u6709\u8DEF\uFF0C\u987A\u5730\u5F62\u4FEE\u4E86\u51FA\u57CE\u8DEF\uFF0C\u63A5\u5230\u6700\u8FD1\u7684\u8DEF\u7F51\u6216\u901A\u5F80\u56FE\u5916\u3002`);
      if (droppedG) notes.push(`${droppedG} \u5EA7\u57CE\u95E8\u95E8\u5916\u4FEE\u4E0D\u51FA\u8DEF\uFF08\u6C34\u9762\u6216\u9661\u5761\uFF09\uFF1A\u4E0D\u5F00\u8FD9\u51E0\u5EA7\u95E8\u3002`);
    }
    if(input.navigation)weaveQuays(site,input.navigation,g,p,segOK,reservedClear,urbanAt);
    const docks: any[] = [], builtBridges: any[] = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || !g.ebridge[e]) continue;
      const a = [g.x[g.ea[e]], g.y[g.ea[e]]], b = [g.x[g.eb[e]], g.y[g.eb[e]]];
      builtBridges.push({ a, b, width: g.ew[e], x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 });
    }
    let HB: any = null;
    if (axes.terrain === "estuary" || /port/.test(input.city.type || "") || CP.kind === "port") HB = buildHarbor({ site, p, M, builtR, input, g, marketNode, urbanAt, bridges: builtBridges, fort: typeof fort !== "undefined" ? fort : null, wallW: CP.wallW, clearOfMoat });
    if (HB && HB.docks.length) {
      for (const d of HB.docks) docks.push(d);
      notes.push(`\u6E2F\u53E3\uFF1A\u6CBF${HB.waterKind === 1 ? "\u6D77" : HB.waterKind === 2 ? "\u6E56" : "\u6CB3"}\u5CB8\u7B51\u7801\u5934\u5CB8\u58C1${HB.lights.length ? "\u3001\u9632\u6CE2\u5824\u4E0E\u706F\u5854" : ""}\uFF0C\u5171 ${HB.docks.filter((d: any) : any => d.kind === "pier").length} \u5EA7\u6808\u6865\u3002`);
    } else HB = null;
    const portWater = portWaterKind(input.city.type);
    if (!HB && (portWater || input.city.ancientPort || axes.terrain === "estuary" || axes.terrain === "river" || an.riverW >= 28 && an.riverNear < builtR * 1.5)) {
      const creekAtLanding = creekWater(site, 3.5);
      const want2 = portWater ? 1 : Math.min(10, 2 + Math.round(Math.sqrt(input.city.population / 4e3)));
      // 小渔港可有一段出镇的短路，码头本身仍须靠近市心，避免沿远郊干道逐水设港。
      const approachLimit = portWater ? 800 : 90;
      const cands: {nd: number; d: number; angle?: number}[] = portWater ? portLandingCandidates(site, g, marketNode, M, approachLimit) : [];
      if (!portWater) for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd)) continue;
        const x = g.x[nd], y = g.y[nd];
        if (urbanAt(x, y) < 0.3) continue;
        const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 300)));
        if (sd < 70) cands.push({ nd, d: Math.hypot(x - M[0], y - M[1]) });
      }
      cands.sort((a, b) => a.d - b.d || a.nd - b.nd);
      const roots: any[] = [];
      for (const cd of cands) {
        if (docks.length >= want2) break;
        const x0 = g.x[cd.nd], y0 = g.y[cd.nd];
        const ga = cd.angle ?? gradAngle(site, x0, y0);
        if (ga === null) continue;
        const dx = -Math.cos(ga), dy = -Math.sin(ga);
        let entry = -1;
        for (let d = 2; d < approachLimit; d += 1.5) if (site.wet(x0 + dx * d, y0 + dy * d)) {
          entry = d;
          break;
        }
        if (entry < 0) continue;
        const setback = portWater ? 5 : 3;
        const rx = x0 + dx * (entry - setback), ry = y0 + dy * (entry - setback);
        if (creekAtLanding?.(rx, ry) || !clearOfMoat(x0, y0, rx, ry, 3) || roots.some((r: any) : any => Math.hypot(r[0] - rx, r[1] - ry) < 45)) continue;
        if (builtBridges.some((b: any) : any => distPtSeg(rx, ry, b.a[0], b.a[1], b.b[0], b.b[1]) < 40)) continue;
        const wx = x0 + dx * (entry + 4), wy = y0 + dy * (entry + 4);
        const kind = site.waterKindAt(wx, wy);
        if (kind === 4 || portWater && kind !== portWater) continue;
        const onRiver = !site.seaAt(wx, wy);
        if (onRiver && site.riverDist(wx, wy, 100) > Math.max(4, site.fine?.cf || 0)) continue;
        const rw = onRiver ? site.riverWidthAt(x0 + dx * (entry + 4), y0 + dy * (entry + 4)) : 0;
        if (onRiver && rw < 28) continue;
        const reach = berthReach(site, rx + dx * setback, ry + dy * setback, dx, dy);
        const desired = portWater ? 12 + Math.min(12, Math.sqrt(input.city.population) * 0.35)
          : onRiver ? Math.min(rw * 0.3, 26) : (p.quayKind === "quay" ? 34 : 58) * (0.8 + 0.4 * R());
        const len = Math.min(desired, reach);
        if (len < (portWater ? 9 : 4)) continue;
        const wd = portWater ? 5 : p.quayKind === "quay" ? onRiver ? 9 : 14 : 5;
        const ex2 = rx + dx * (len + setback), ey2 = ry + dy * (len + setback);
        const nx = -dy * wd / 2, ny = dx * wd / 2;
        // 栈桥根部两角必须在岸上，外端整宽入水，不能借取景边界外的水面。
        if (portWater && (Math.hypot(ex2 - M[0], ey2 - M[1]) > 900 ||
          Math.max(Math.abs(ex2), Math.abs(ey2)) + wd / 2 >= half ||
          site.waterKindAt(ex2, ey2) !== portWater || site.wet(rx + nx, ry + ny) || site.wet(rx - nx, ry - ny) ||
          !site.wet(ex2 + nx, ey2 + ny) || !site.wet(ex2 - nx, ey2 - ny))) continue;
        let open = true;
        for (let d = 6; d <= len + 18; d += 3) if (!site.wet(rx + dx * d, ry + dy * d)) {
          open = false;
          break;
        }
        if (!open) continue;
        const poly: any = Float32Array.from([rx + nx, ry + ny, ex2 + nx, ey2 + ny, ex2 - nx, ey2 - ny, rx - nx, ry - ny]);
        if (!clearOfBridge(poly, builtBridges) || !wonderClear(precincts, rx, ry, ex2, ey2, Math.hypot(nx,ny)+4)) continue;
        const access = landingAccess(fort, x0, y0, rx, ry);
        if (!access || fort && fort.wall !== "open" && fort.crosses(rx, ry, ex2, ey2)) continue;
        if (!roadTouchesDock(g, poly, p.wArterial + 2)) {
          if (!site.segDry(x0, y0, rx, ry, 1, 2) || g.firstHit(cd.nd, rx, ry) || !estateClear(estate, x0, y0, rx, ry, 3) || innerW && innerW.crosses(x0, y0, rx, ry)) continue;
          const entrance = typeof access === "object" ? g.addSegment(cd.nd, access.x, access.y, 4, 2, false, 0.05) : cd.nd;
          const rn = g.addSegment(entrance, rx, ry, 4, 2, false, 0.3);
          g.nodeKeep[rn] = 3;
        }
        if (typeof access === "object") installSideGate(fort, access);
        docks.push({ poly, kind: portWater ? "pier" : p.quayKind + (onRiver ? "-river" : "") });
        roots.push([rx, ry]);
      }
      if (!docks.length) notes.push("\u8FD1\u6C34\u4F46\u6CA1\u6709\u6EE1\u8DB3\u5F00\u9614\u6C34\u9762\u4E0E\u9646\u4FA7\u53EF\u8FBE\u7684\u5CB8\u6BB5\uFF0C\u672A\u5EFA\u7801\u5934\u3002");
    }
    lap("docks");
    organizeCreekCrossings(g, site, p.maxBridgeSpan, (a: any, b: any, w: any) : any => (segOK as any)(...a, ...b, w / 2 + 1, 3));
    // 接港、撤门与溪桥调整会切断短引道。街坊只能沿可从集市抵达的道路生成。
    const linked = connectedNodes(g, liveMarketNode(g,marketNode,M[0],M[1]));
    for (let e=0; e<g.ea.length; e++) if (g.alive[e] && !linked.has(g.ea[e])) g.removeEdge(e);
    const narrowPass = CP.kind === "pass" && !!fort && fitPassLanes(fort, g, p);
    const blocks: any[] = [];
    let degenerate = 0, rural = 0;
    {
      const faces = g.faces(), plotsInUse = plotOccupancy(blocks);
      const typical = L * D;
      for (const f0 of faces) {
        let f = f0.slice();
        for (let changed = true; changed && f.length >= 3; ) {
          changed = false;
          for (let i = 0; i < f.length; i++) {
            const a = f[(i - 1 + f.length) % f.length], c2 = f[(i + 1) % f.length];
            if (a === c2) {
              f.splice(i, 1);
              f.splice(i % f.length, 1);
              changed = true;
              break;
            }
          }
          for (let i = 0; i < f.length; i++) if (f[i] === f[(i + 1) % f.length]) {
            f.splice(i, 1);
            changed = true;
            break;
          }
        }
        if (f.length < 3) continue;
        const poly: any[] = [];
        for (const nd of f) poly.push(g.x[nd], g.y[nd]);
        const A = area(poly);
        if (A <= 60) continue;
        const bb = bbox(poly);
        let su = 0, sw = 0, st = 0, sIn = 0;
        const step = Math.max(innerW ? 6 : 12, Math.sqrt(A) / 9);
        for (let y = bb[1] + step / 2; y < bb[3]; y += step) for (let x = bb[0] + step / 2; x < bb[2]; x += step) {
          if (!pointInPoly(x, y, poly)) continue;
          st++;
          if (urbanAt(x, y) > 0.4) su++;
          if (site.wet(x, y)) sw++;
          if (innerW && innerW.dWall(x, y, innerW.dOff + 2) < innerW.dOff + 1) sIn++;
        }
        if (innerW && st && sIn / st > 0.3) {
          if ((globalThis as any).DBGF) DBGF.push({ poly, A, why: "inner" });
          rural++;
          continue;
        }
        if (!st) {
          const [cx2, cy2] = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
          st = 1;
          su = urbanAt(cx2, cy2) > 0.4 ? 1 : 0;
        }
        let palaceFace = false;
        if (fort && fort.palace && fort.frame) {
          const [pcx, pcy] = centroidOf(poly), F2 = fort.frame, du = (pcx - F2.cx) * F2.ux + (pcy - F2.cy) * F2.uy, dv = (pcx - F2.cx) * -F2.uy + (pcy - F2.cy) * F2.ux, pl = fort.palace;
          palaceFace = du > pl.u0 && du < pl.u1 && dv > pl.v0 && dv < pl.v1;
        }
        const minCover = .5 - (A < typical * 2.2 ? .18 * p.smallScale : 0);
        if (!palaceFace && (su / st < minCover || A > typical * 14)) {
          if ((globalThis as any).DBGF) DBGF.push({ poly, A, why: su / st < minCover ? "rural" : "big", info: [su, st] });
          rural++;
          continue;
        }
        if (sw / st > 0.6) continue;
        const dist2: any[] = [], cl: any[] = [];
        for (let i = 0; i < f.length; i++) {
          const e = g.edgeBetween(f[i], f[(i + 1) % f.length]);
          const w = e >= 0 ? g.ew[e] : 4, br = e >= 0 && g.ebridge[e];
          dist2.push(w / 2 + (br ? 3 : 1.2));
          cl.push(e >= 0 ? br ? 255 : g.ecls[e] : 255);
        }
        const ins = insetEdges(poly, dist2);
        if (!ins) {
          if ((globalThis as any).DBGF) DBGF.push({ poly, A, why: "inset" });
          degenerate++;
          continue;
        }
        const inner = ins.inner, ia = area(inner);
        if (ia < 40 || plotsInUse.overlaps(inner)) {
          degenerate++;
          continue;
        }
        if (precincts.length && precinctOverlap(precincts, inner) ||
            estate && bb[0] < estate.bounds[2] && bb[2] > estate.bounds[0] && bb[1] < estate.bounds[3] && bb[3] > estate.bounds[1] && polysOverlap(inner, estate.ring)) continue;
        if (outerDefenses.some(([ax, ay, bx, by, width]: any) : any => bb[0] <= Math.max(ax, bx) + width && bb[2] >= Math.min(ax, bx) - width && bb[1] <= Math.max(ay, by) + width && bb[3] >= Math.min(ay, by) - width && distPolySeg(inner, ax, ay, bx, by) < width)) continue;
        if(site.fine?.ancient?.forest && !site.rootFree(inner))continue;
        const edgeCls = Uint8Array.from(ins.edges.map((e: any) : any => cl[e]));
        const [cx, cy] = centroidOf(inner), dm = Math.hypot(cx - M[0], cy - M[1]);
        const d0 = Math.max(0.15, Math.min(1, 1.15 - Math.pow(dm / (builtR * 1.05), 1.4) * p.densityFalloff * 0.8 - site.slopeAt(cx, cy) * (axes.terrain === "valley" ? 2.5 : 1)));
        const wealth = wealthAt(cx, cy), ae2 = nearestArterialAngle(g, cx, cy, 200), artP = ae2 ? Math.exp(-ae2[1] / 90) : 0;
        const outside = walled && !fort.inside(cx, cy);
        const localCost = climateCosts ? site.bil(climateCosts, cx, cy) : 0;
        const density = Math.max(0.12, Math.min(1, -0.19 * localCost + 0.55 * d0 + 0.32 * (1 - wealth) + 0.18 * artP + 0.16 * nzD(cx / 350 + 11, cy / 350) - (wealth > 0.68 ? 0.18 : 0) - (outside ? 0.12 : 0) - 0.08));
        // 小镇中心的短街常围出只能安置一户的地块。窄角与不临街的余地继续留绿。
        const cottage = !walled && small === 1 && ia >= 90 && ia < 260 && edgeCls.some(cls => cls < 3) &&
          (obb(inner)?.hv ?? 0) >= 3.5 && dm < builtR;
        const kind = ia >= 260 || cottage ? BLOCK_KIND.res : BLOCK_KIND.garden;
        blocks.push({ id: blocks.length, poly: Float32Array.from(inner), edgeCls, kind, density, wealth, bbox: bbox(inner), area: ia, face: Float32Array.from(poly) });
        plotsInUse.add(blocks[blocks.length - 1]);
      }
    }
    const growSuburbs = () => {
      marketNode = liveMarketNode(g,marketNode,M[0],M[1]);
      const nr = ribbonSuburbs({ site, p, input, g, blocks, M, builtR, marketNode, fort: walled ? fort : null, CP, precincts, docks, edgeS, cell, quays: HB && HB.quays ? HB.quays : [] });
      if (nr && CP.regime === "nomad") notes.push("沿主要来路分布着成片的毡帐，帐外留出牧草地。");
      else if (nr && input.city.deep?.aquatic) notes.push(`向礁湾延伸的通道两侧分布着 ${nr} 段外街，屋后留出藻床。`);
      else if (nr && !walled) notes.push(`沿主要来路加建 ${nr} 段临街宅地，屋后留出菜园和田地。`);
      else if (nr) notes.push(`\u5173\u53A2\uFF1A\u57CE\u95E8\u5916\u6CBF\u51FA\u57CE\u8DEF\u4E24\u4FA7\u6392\u5F00 ${nr} \u6BB5\u4E34\u8857\u623F\u5C4B\uFF0C\u79BB\u57CE\u8D8A\u8FDC\u8D8A\u758F\u3002`);
    };
    // 开放礁城先沿可通行的潮道留出外街。随后岩台入口和谷地补房都避让这些宅地。
    const reefFront = beds.length > 0 && input.city.deep?.aquatic && !walled;
    if (reefFront) growSuburbs();
    if (beds.length) fillDeepValleys(site,g,blocks,beds,p.seed,urbanAt,poly => {
      if (precinctOverlap(precincts,poly) || estate && polysOverlap(poly,estate.ring)) return false;
      if (fort?.mask?.some(([ax,ay,bx,by,r]:number[])=>distPolySeg(poly,ax,ay,bx,by)<r+1)) return false;
      for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2)
        if(!moatClear(poly[j],poly[j+1],poly[i],poly[i+1],1.2))return false;
      return true;
    });
    {
      const byDist = blocks.filter((b: any) : any => b.kind === BLOCK_KIND.res && !b.suburb).map((b: any) : any => {
        const [cx, cy] = centroidOf(b.poly);
        return { b, d: Math.hypot(cx - M[0], cy - M[1]) };
      }).sort((a: any, b: any) : any => a.d - b.d || a.b.id - b.b.id);
      const small = input.city.population < 1e4;
      const inside = byDist.filter(({ b }: any) : any => !walled || fort.inside(...centroidOf(b.poly)));
      if (small && CP.kind !== "pass") {
        const maxMarket = Math.min(Math.max(550, input.city.population * 0.4), inside.reduce((sum: any, q: any) : any => sum + q.b.area, 0) * 0.08);
        for (const { b } of inside) {
          const parcel = planFrontage(b, 260, maxMarket, site);
          if (!parcel) continue;
          commitFrontage(blocks, b, parcel)['kind'] = BLOCK_KIND.market;
          break;
        }
      } else if (CP.kind !== "pass") {
        const mkt = inside.find(({ b }: any) : any => b.area > 700 && b.area <= 9e3);
        if (mkt) mkt.b.kind = BLOCK_KIND.market;
      }
      if (CP.regime === "cityState") {
        // 城邦：城心再让出一整块作市民广场
        const sq = inside.find(({ b }: any) : any => b.kind === BLOCK_KIND.res && b.area >= 700 && b.area <= 12e3);
        if (sq) sq.b.kind = BLOCK_KIND.market;
      }
      for (const b of blocks) {
        if (b.kind !== BLOCK_KIND.res) continue;
        const [cx, cy] = centroidOf(b.poly);
        if (docks.some((d: any) : any => d.kind !== "mole" && Math.hypot(d.poly[0] - cx, d.poly[1] - cy) < (d.kind === "quay" ? 70 : 130))) b.kind = BLOCK_KIND.harbor;
      }
    }
    const coreCtx = { CP, p, M, site, input, R, builtR, extraFort: null, inner: innerW, estate, wonderReplacedSeat };
    const coreLabels = coreBlocks(coreCtx, fort, blocks, g);
    if (fort?.passPlan || fort?.stronghold || narrowPass) fortCourts(coreCtx, fort, blocks, g, coreLabels, narrowPass);
    buildCapitalEstate(coreCtx, fort, blocks, estate);
    if(!fort?.passPlan?.compact)for (const t2 of institutions(coreCtx, fort, blocks)) coreLabels.push(t2);
    {
      const posh = /* @__PURE__ */ new Set(["palace", "yamen", "castle", "cathedral", "residenz", "saray", "temple", "jami", "townhall"]);
      const anchors = blocks.filter((b: any) : any => b.role && posh.has(b.role)).map((b: any) : any => centroidOf(b.poly));
      if (anchors.length) for (const b of blocks) {
        if (b.kind !== BLOCK_KIND.res || b.village) continue;
        const [x, y] = centroidOf(b.poly);
        let d = Infinity;
        for (const a of anchors) d = Math.min(d, Math.hypot(a[0] - x, a[1] - y));
        const k = Math.exp(-d / 160);
        b.wealth = Math.min(1, b.wealth + 0.25 * k);
        b.density = Math.max(0.12, b.density - 0.12 * k);
      }
    }
    const fortOut = fort && fort.wall !== "open" ? fort : fort && fort.walls && fort.walls.length ? fort : coreCtx.extraFort;
    lap("blocks");
    const roadIdx: any = { segs: [] };
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) roadIdx.segs.push(e);
    const nearRoad = (poly: number[], pad: number): boolean => {
      const bb = bbox(poly);
      for (const e of g.edgesNear(bb[0] - 20, bb[1] - 20, bb[2] + 20, bb[3] + 20)) {
        const a = g.ea[e], b = g.eb[e];
        if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + pad) return true;
      }
      return false;
    };
    if (!reefFront) growSuburbs();
    const gateApproaches: number[][] = [];
    for (const gt of fixedFortApproach ? fort.gates : []) {
      if (!gt.fixed || !Number.isFinite(gt.exitX)) continue;
      const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
      gateApproaches.push([gt.x, gt.y, lx, ly, p.wArterial / 2], [lx, ly, gt.exitX, gt.exitY, p.wArterial / 2]);
    }
    const defenses = [...fortOut?.mask || [], ...gateApproaches];
    addRiverFrontage({
      site,
      g,
      blocks,
      docks,
      defenses,
      seed: p.seed,
      maxSlope: p.maxSlope,
      urbanAt,
      clearOfMoat
    });
    const daughterCity = addDaughterCity({
      site,
      g,
      fort,
      blocks,
      marketNode,
      builtR,
      urbanComponents,
      kind: CP.kind,
      maxSlope: p.maxSlope,
      culture: p.axes.culture,
      streetWidth: p.wStreet
    });
    if (daughterCity) {
      const [left, , right] = bbox(daughterCity.ring);
      coreLabels.push({ text: daughterCity.name, x: daughterCity.center[0], y: daughterCity.center[1], kind: "landmark", role: "daughter-city", len: right - left });
    }
    const trackClear = (ax: any, ay: any, bx: any, by: any) : any => (!daughterCity || distPolySeg(daughterCity.ring, ax, ay, bx, by) > 3) && estateClear(estate, ax, ay, bx, by, 2) && clearOfMoat(ax, ay, bx, by, 2) && (!walled || !fort.inside(bx, by) && !fort.crosses(ax, ay, bx, by)) && !gateApproaches.some(([x, y, u, v, w]: any) : any => distSegSeg(ax, ay, bx, by, x, y, u, v) < w + 1.3);
    for (const [node2, outlet] of outlets) {
      if (!g.degree(node2) || !outlet.target) continue;
      const [x, y] = outlet.target;
      const end = g.addSegment(node2, x, y, outlet.width, outlet.cls, false, 1e-3);
      g.nodeKeep[end] = 2;
      if (g.nodeKeep[node2] === 2 && g.degree(node2) > 1) g.nodeKeep[node2] = 1;
    }
    if (precincts.length) {
      let count = 0;
      for (const block of blocks) if (!precinctOverlap(precincts, block.poly)) {
        block.id = count;
        blocks[count++] = block;
      }
      blocks.length = count;
    }
    if(input.navigation)buildCanalFrontages(site,input.navigation,blocks,nearRoad,precincts,fortOut,wealthAt,urbanAt);
    const RU = countryside({ site, p, input, g, blocks, M, builtR, docks, fort, trackClear, precincts });
    for (const t2 of RU.notes) notes.push(t2);
    const hedges = RU.hedges, trees = RU.trees, wet = RU.wet;
    for (const track of RU.farmTracks) {
      let node2 = g.addNode(track[0], track[1]);
      g.nodeKeep[node2] = 3;
      for (let i = 2; i < track.length; i += 2)
        node2 = g.addSegment(node2, track[i], track[i + 1], 2.6, 2, false, 0.05);
    }
    if (fort?.wall === "rect") for (let nd = 0; nd < g.nodeCount; nd++) {
      let end = nd;
      while (!g.nodeKeep[end] && g.degree(end) === 1) {
        const e: any = g.adj[end].find((e2: any) : any => g.alive[e2]);
        if (g.ecls[e] === 0 || g.ebridge[e]) break;
        end = g.other(e, end);
        g.removeEdge(e);
        pruned++;
      }
    }
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
      const chain: any[] = [];
      let cur = nd, prev = -1, len = 0, ok = false;
      for (let guard = 0; guard < 12; guard++) {
        const e = g.adj[cur].find((e2: any) : any => g.alive[e2] && g.other(e2, cur) !== prev);
        if (e === void 0 || g.ecls[e] === 0 || g.ebridge[e]) break;
        const o = g.other(e, cur);
        len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
        chain.push(e);
        const dg = g.degree(o);
        if (dg >= 3 || dg === 1) {
          ok = true;
          break;
        }
        if (g.nodeKeep[o]) break;
        prev = cur;
        cur = o;
      }
      if (ok && len < 80) for (const e of chain) {
        g.removeEdge(e);
        pruned++;
      }
    }
    lap("rural");
    const water3 = site.fine ? waterRingsFine(site) : waterRings(site);
    lap("terrain");
    straightenMoatCrossings(g, fortOut?.moats || [], fort, site);
    spanWaterCrossings(g, input.hydro?.creeks || [], fortOut?.moats || []);
    trimDeadEnds(g);
    const labels = [...coreLabels];
    if (innerW && fort) finishInner(coreCtx, fort, innerW, g, labels);
    assembleInstitutions({ site, graph: g, params: p, skeleton: { fort: fortOut, water: water3 } }, blocks, labels, input);
    if (fort?.passPlan) for (const b of blocks) {
      if (b.assembly && !b.fortCourt) b.assembly.roofs = (self as any).TownFortCourts.splitBays(b.assembly.roofs, subRect);
    }
    const marketRoads=marketFrontages(g,liveMarketNode(g,marketNode,M[0],M[1]),blocks,site,fortOut,CP,input.city.population,labels);
    if (fort && fort.wall !== "open") connectWallStreets(fort, g);
    const roadWidths = gateApproachWidths(g, fort, shoreBends);
    measureGatePassages(g, fortOut, roadWidths);
    if (fortOut) fitWallFrontage(fortOut, g, roadWidths, site, blocks);
    const roads: any[] = [];
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) {
      const widths = roadWidths.get(e);
      const w = widths ? (widths[0] + widths[1]) / 2 : g.ew[e];
      const road: any = { pts: Float32Array.from([g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]]), w, cls: g.ecls[e], bridge: g.ebridge[e] };
      if(marketRoads.has(e)) road.marketStreet=true;
      if (widths && !road.bridge) road.widths = widths;
      if (road.bridge) {
        road.approachElevation = [g.ea[e], g.eb[e]].map((node: number) =>
          pierHeights.get(node) ?? site.groundAt(g.x[node], g.y[node]));
        road.abutments = [g.ea[e], g.eb[e]].map((node2: any) : any => g.adj[node2].some((q: any) : any => g.alive[q] && !g.ebridge[q]));
      }
      roads.push(road);
    }
    const nodes = new Float32Array(g.nodeCount * 2);
    for (let i = 0; i < g.nodeCount; i++) {
      nodes[i * 2] = g.x[i];
      nodes[i * 2 + 1] = g.y[i];
    }
    const cityName = input.city.name + (CP.kind === "pass" && !/\u5173$/.test(input.city.name) ? "\u5173" : CP.kind === "fort" && !/(\u5821|\u5BE8|\u57CE)$/.test(input.city.name) ? "\u5821" : "");
    void cityName;
    if (HB) labels.push({ text: input.city.name.slice(0, 2) + (HB.waterKind === 1 ? "\u6E2F" : HB.waterKind === 2 ? "\u6E56\u6E2F" : "\u6CB3\u6E2F"), x: HB.label[0], y: HB.label[1], kind: "harbor" });
    else if (docks.length) {
      const ferry = ferryLanding(site, docks, builtBridges), dock = docks[Math.max(0, ferry)];
      const name = ferry >= 0 ? "\u6E21\u53E3" : dock.kind.endsWith("-river") ? "\u6CB3\u57E0" : "\u7801\u5934";
      labels.push({ text: input.city.name.slice(0, 2) + name, x: dock.poly[2], y: dock.poly[3], kind: "harbor" });
    }
    if (site.rivers.length && input.names.rivers.length) {
      const rv = site.rivers.reduce((a: any, b: any) : any => b.length > a.length ? b : a);
      let bi = -1, bd = Infinity;
      for (let i = 0; i < rv.length; i += 3) {
        const d = Math.abs(Math.hypot(rv[i] - M[0], rv[i + 1] - M[1]) - builtR * 1.4);
        if (Math.abs(rv[i]) < half * 0.8 && Math.abs(rv[i + 1]) < half * 0.8 && d < bd) {
          bd = d;
          bi = i;
        }
      }
      const nm = input.names.rivers.slice().sort((a: any, b: any) : any => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
      if (bi >= 0 && nm) labels.push({ text: nm.name, x: rv[bi], y: rv[bi + 1], kind: "river" });
    }
    const aqueduct=form==="city-aqueduct"?planUrbanAqueduct(site,blocks,roads,RU.fields,M,builtR,fortOut,g,p):null;
    if(aqueduct){ labels.push({text:aqueduct.lift>1?"扬水渠首":"泉源集水池",x:aqueduct.src[0],y:aqueduct.src[1],kind:"civic"},{text:"城内分水池",x:aqueduct.tank[0],y:aqueduct.tank[1],kind:"landmark",municipal:true},...aqueduct.facilities.map((f: any): any=>({text:f.title,x:f.point[0],y:f.point[1],kind:"landmark",municipal:true}))); }
    const station=planRailStation(input.city.station,site,blocks,roads,M,builtR,fortOut,precincts,trees);
    if(station)labels.unshift({x:station.x,y:station.y,kind:"landmark",text:station.name,municipal:true,signature:true});
    if (former) former.years = input.city.formerCapital.years;
    placeOldCapital(former,blocks,labels,notes);
    if(input.city.deep) planDeepCourts(input.city,site,blocks,M,builtR,labels,roads);
    else if (fortEnv && (CP.kind === "fort" || CP.kind === "pass")) {
      if (input.city.fort.status === "active" || input.city.fort.status === "ward")
        (self as any).TownFortCourts.adapt(blocks,fortEnv,labels,ROOF,subRect);
    } else planCityLandmarks(input.city,site,blocks,M,builtR,labels,roads,fortOut);
    const fitsTree=(poly: any,x: any,y: any,r: any): any =>pointInPoly(x,y,poly)&&rimDistance([x,y],poly)>=r;
    for (const b of blocks) if (b.courtFrame) b.civicAssembly=(self as any).TownCivicPrefabs.assemble(b,fitsTree,axes.culture,p.architectureSeed);
    addRootWalks(site,roads);
    const terraces = beds.length ? planDeepTerraces(site,beds,blocks,roads) : null;
    if (beds.length) precincts=precincts.filter(pr=>pr.mode!=="rock");
    const streetNames = townNames({ g, labels, input, p, fort: walled ? fort : null, urbanAt, blocks, CP, daughterCity });
    const cnt = (k: any) : any => blocks.filter((b: any) : any => b.kind === k).length;
    const stats = {
      ...(terraces && {terraces}),
      nodes: g.nodeCount,
      edges: roads.length,
      bridges: roads.filter((r: any) : any => r.bridge).length,
      gates: gates.length,
      failedGates,
      blocks: blocks.length,
      cityKind: CP.kind,
      wallGates: fort ? fort.gates.length : 0,
      degenerate,
      ruralFaces: rural,
      market: cnt(BLOCK_KIND.market),
      civic: cnt(BLOCK_KIND.civic),
      harbor: cnt(BLOCK_KIND.harbor),
      docks: docks.length,
      fields: RU.fields.tone.length,
      villages: RU.villages,
      farms: RU.farms || 0,
      hamlets: RU.hamlets || 0,
      trees: trees.length / 3,
      streetsAccepted: accepted,
      streetsRejected: rejected,
      rejectWhy: RJ,
      pruned,
      joined,
      builtAreaM2: Math.round(p.builtArea),
      windowHalf: half
    };
    const geoKey = input.geo ? `|g${input.geo.geoEditRev}|${input.key.year}` : "";
    const key = `${TOWN_ALGO}|${input.key.worldKey}|${input.key.cityIndex}|${axes.culture}-${axes.material}-${axes.terrain}-${CP.kind}-${CP.plan}|${variant}|${input.city.lib && input.city.lib.plan ? JSON.stringify(input.city.lib.plan) : ""}${geoKey}`;
    if (input.spring) {
      const {x,y,r,name}=input.spring;
      labels.unshift({kind:"river",text:name+"泉",x,y});
      const rand=rng(hash32(p.seed,"oasis-grove"));
      for(let i=0;i<1100;i++) {
        const tx=x+(rand()-.5)*r*5.5, ty=y+(rand()-.5)*r*5.5;
        const dry=site.fbil(site.fine.wd,tx,ty);
        if(dry<7||dry>72||rand()>1-dry/98)continue;
        if(blocks.some((b: any): any=>tx>=b.bbox[0]-4 && tx<=b.bbox[2]+4 && ty>=b.bbox[1]-4 && ty<=b.bbox[3]+4))continue;
        if(roads.some((l: any): any=>(distPtSeg as any)(tx,ty,...l.pts)<l.w/2+5))continue;
        trees.push(tx,ty,3.8+rand()*3.5);
      }
    }
    plantPalacePark(site, fortOut, blocks, trees, p.seed);
    const waterClear = channelClearance(input.hydro?.creeks || [], fortOut?.moats || []);
    const geoGrounds = input.geo ? planGeoGrounds(site, input.geo, M, builtR, blocks, nearRoad, waterClear) : null;
    if (geoGrounds) {
      const names = { spring: "潜流泉池", mana: "魔晶簇", salt: "晒盐场" };
      for (const {x,y,r,kind} of geoGrounds.plots) labels.push({kind:"landmark", text:names[kind], x, y:y-r});
      if (geoGrounds.shafts.length) labels.push({kind:"landmark", text:"坎儿井", x:geoGrounds.shafts[0], y:geoGrounds.shafts[1]});
    }
    const pastures = CP.regime === "nomad" && !input.city.heritage && !input.city.deep ?
      campPastures(site, M, builtR, RU.cover, p.seed, blocks, nearRoad, waterClear, precincts) : null;
    if (pastures?.length) {
      const field = pastures[0];
      labels.push({kind:"landmark", text:"牧马场", x:field.x, y:field.y - field.r});
      const pens = pastures.filter((f: any): any => !f.open).length;
      notes.push("营地附近有 " + pens + " 处牧马场。" + (pastures.length > pens ? "更远的草地上还有散放的马群。" : ""));
    }
    let treeEnd = 0;
    for (let i = 0; i < trees.length; i += 3) if (supportsTrees(site, trees[i], trees[i + 1]) && waterClear(trees[i], trees[i + 1], trees[i + 2]) &&
      !pastures?.some((f: any): any => Math.abs(trees[i] - f.x) < f.r + trees[i + 2] && Math.hypot(trees[i] - f.x, trees[i + 1] - f.y) < f.r + trees[i + 2]) &&
      wonderClear(precincts, trees[i], trees[i + 1], trees[i], trees[i + 1], trees[i + 2])) {
      trees[treeEnd++] = trees[i];
      trees[treeEnd++] = trees[i + 1];
      trees[treeEnd++] = trees[i + 2];
    }
    trees.length = treeEnd;
    stats.trees = treeEnd / 3;
    for (const b of blocks) {
      const x = (b.bbox[0] + b.bbox[2]) / 2, y = (b.bbox[1] + b.bbox[3]) / 2;
      if (!supportsTrees(site, x, y)) b.bareCourt = true;
    }
    // Keep parcel decisions on the surveyed ground. The rendered relief is shared by the
    // contour map, terrain texture and 3D mesh, and never feeds back into lot subdivision.
    let townSurface: InstanceType<typeof Site> | undefined;
    if (site.fine && input.landform && !(CP.kind === "pass" && input.landform.kind === "pass") && !input.city.deep && !input.city.wonderCity && !input.city.oasis && !site.fine.deep) {
      const view: FineTownSite = Object.create(site);
      view.fine = { ...site.fine };
      view.townHills = townHills(p.seed, input.landform.rough, M[0], M[1], builtR);
      raiseTownBanks(view.fine, view.townHills, p.seed, M[0], M[1], builtR,
        roads.filter(road => road.bridge), precincts.filter(pr => pr.mode === "harbor"));
      townSurface = view;
    }
    const ground = townSurface ?? site;
    const img = ground.fine ? terrainImageFine(ground, p, input, RU.cover, RU.builtDistance) : terrainImage(site, p, urban, input);
    const contours = contourLines(ground);
    const skeleton = {
      algo: TOWN_ALGO,
      key,
      axes: { ...axes, kind: CP.kind, plan: CP.plan },
      landscape: { ...site.landscape, canopy: canopyForm(site.landscape, input.climate.tempC) },
      autoAxes: { ...auto.axes, kind: CPauto.kind, plan: CPauto.plan },
      center: [M[0], M[1]],
      ...(pastures && {pastures}),
      ...(geoGrounds && {geoGrounds}),
      wonderPrecincts: precincts.filter((pr: any): any=>pr.mode!=="heritage").map(({ street, bounds, ...pr }: any) : any => pr),
      sitePlan: { kind: "city", cx: M[0], cy: M[1], heading: gridAng, portal: null, front: null, roadPolicy: "city", radius: builtR },
      city: { kind: CP.kind, plan: CP.plan, wall: CP.wall, moat: CP.moat, core: CP.core, suburb: CP.suburb, cross: CP.cross, daughterCity, regime: CP.regime || null, palisade: !!CP.palisade && CP.wall !== "none" },
      fort: fortOut ? { wall: fortOut.wall, walls: fortOut.walls, towers: Float32Array.from(fortOut.towers), moats: fortOut.moats, features: fortOut.features, gates: fortOut.wall === "open" ? [] : fortOut.gates.map((gg: any) : any => ({ x: gg.x, y: gg.y, ox: gg.ox, oy: gg.oy })), wallW: CP.wallW } : null,
      params: p,
      half,
      terrainImage: img,
      contours,
      water: water3,
      rivers: site.fine ? [] : site.rivers.map((r: any) : any => Float32Array.from(r)),
      creeks: input.hydro?.creeks || [],
      creekTips: input.hydro?.creekTips || new Float32Array(0),
      roads,
      nodes,
      bridges: roads.filter((r: any) : any => r.bridge).map((r: any) : any => ({ pts: r.pts, w: r.w, kind: p.bridgeKind, approachElevation: r.approachElevation })),
      docks,
      boats: Float32Array.from(HB ? HB.boats : planLandingFleet(site, docks, builtBridges, p.seed)),
      lights: HB ? Float32Array.from(HB.lights) : new Float32Array(0),
      blocks,
      ...(site.fine?.deep && {deep:deepLandscape(site,blocks,roads,RU.fields,p.seed,precincts,defenses)}),
      station, spring:input.spring, navigation:input.navigation, aqueduct, fields: RU.fields,
      furrows: RU.furrows,
      hedges: Float32Array.from(hedges),
      trees: Float32Array.from(trees),
      wetlands: Float32Array.from(wet),
      shoreLines: site.fine ? shoreRipples(site) : [],
      coastRocks: site.fine?.coast ? site.fine.coast.rocks : new Float32Array(0),
      reefs: site.fine?.coast ? site.fine.coast.reefs : new Float32Array(0),
      labels,
      streets: streetNames,
      // 城边的水：河宽、离城心多远（窗口标题据此决定写不写“河港”）
      waterSide: { riverW: Math.round(an.riverW), riverNear: Math.round(an.riverNear), waterNear: Math.round(an.waterNear), builtR: Math.round(builtR), harbor: !!HB, docks: docks.length },
      faith: input.city.naming && input.city.naming.faith ? { name: input.city.naming.faith.name, lib: input.city.naming.faith.lib || "" } : null,
      stats,
      timings: T,
      notes
    };
    if(input.navigation){
      const fleet: any=Array.from(skeleton.boats);
      for(const [index,route] of input.navigation.routes.entries()){
        const line=new LfLine(Array.from(route.pts)), gap=145+index%4*24;
        for(let s=gap*(.4+.17*(index%3));s<line.length-30;s+=gap){
          const [x,y,tx,ty]=line.at(s);
          if(site.fbil(site.fine.wd,x,y)>-Math.min(5,route.w*.25) || skeleton.bridges.some((b: any): any=>(distPtSeg as any)(x,y,...b.pts)<17+b.w/2))continue;
          if(fleet.some((u: any,k: any): any =>k%6===0&&Math.hypot(x-u,y-fleet[k+1])<23))continue;
          fleet.push(x,y,Math.atan2(ty,tx),route.w>=18?9+index%4:6+index%3,route.w>=18?2.2:1.45,index%3);
        }
      }
      skeleton.boats=Float32Array.from(fleet);
    }
    return { site, townSurface, params: p, graph: g, skeleton, urban, market: M, builtR, fortRaw: fort };
  }
  var FAITH_WORDS: any = {
    "rel-west-church": ["\u4E3B\u6559\u5EA7\u5802", "\u6559\u5802", "\u4FEE\u9053\u9662"],
    "rel-crescent": ["\u5927\u6E05\u771F\u5BFA", "\u6E05\u771F\u5BFA", "\u7ECF\u5B66\u9662"],
    "rel-covenant": ["\u5927\u4F1A\u5802", "\u4F1A\u5802", "\u7ECF\u5B66\u9662"],
    "rel-awakening": ["\u5927\u5BFA", "\u5BFA", "\u7985\u9662"],
    "rel-samsara": ["\u5927\u795E\u5E99", "\u795E\u5E99", "\u9053\u9662"],
    "rel-rites": ["\u6587\u5E99", "\u7960", "\u4E66\u9662"],
    "rel-sky": ["\u5929\u575B", "\u795E\u7960", "\u796D\u575B"],
    "rel-fire": ["\u5927\u706B\u5E99", "\u706B\u7960", "\u4FEE\u9662"],
    "rel-astral": ["\u661F\u6BBF", "\u661F\u7960", "\u89C2\u661F\u53F0"],
    "rel-elements": ["\u5143\u7D20\u795E\u6BBF", "\u795E\u6BBF", "\u7960"],
    "rel-ancestors": ["\u5B97\u5E99", "\u7960\u5802", "\u5BB6\u5E99"],
    "rel-oldgods": ["\u795E\u6BBF", "\u795E\u7960", "\u5723\u6797"],
    "rel-lunar": ["\u6708\u795E\u6BBF", "\u6708\u7960", "\u7960"],
    "rel-sylvan": ["\u5723\u6797", "\u795E\u7960", "\u6811\u575B"],
    "rel-sun": ["\u592A\u9633\u795E\u6BBF", "\u65E5\u7960", "\u4FEE\u9662"]
  };
  var FAITH_TYPE_WORDS: any = { monotheist: ["\u5927\u6559\u5802", "\u6559\u5802", "\u4FEE\u9662"], dharmic: ["\u5927\u5BFA", "\u5BFA", "\u7985\u9662"], polytheist: ["\u795E\u5E99", "\u795E\u7960", "\u7960"], philosophy: ["\u6587\u5E99", "\u7960", "\u4E66\u9662"], shamanic: ["\u795E\u7960", "\u796D\u575B", "\u795E\u7960"], dualist: ["\u706B\u5E99", "\u706B\u7960", "\u4FEE\u9662"], ancestral: ["\u5B97\u5E99", "\u7960\u5802", "\u5BB6\u5E99"] };
  var FAITH_MAIN = /* @__PURE__ */ new Set(["cathedral", "jami"]);
  var FAITH_MINOR = /* @__PURE__ */ new Set(["church", "masjid", "buddhist", "daoist"]);
  var FAITH_HOUSE = /* @__PURE__ */ new Set(["monastery", "madrasa"]);
  // 机构类型仍供建筑生成和说明使用。市政设施随城名，分院和工坊取实际相邻街名或本文化词根。
  function nameInstitutions(city: any, labels: any, roads: any, used: any, seed: any, CP: any) : any{
    const {roots=[], suffixes=[]} = city.naming;
    const town = city.name.trim();
    const named = new Set();
    function district(l: any) : any{
      let nearest = "", limit = 220;
      for (const {stem,pts} of roads) {
        if (named.has(stem) || stem === town) continue;
        for (let k = 2; k < pts.length; k += 2) {
          const d = distPtSeg(l.x,l.y,pts[k-2],pts[k-1],pts[k],pts[k+1]);
          if (d < limit) { nearest = stem; limit = d; }
        }
      }
      if (nearest) return nearest;
      const h = hash32(seed, "institution", l.text);
      for (let i=0; i<roots.length; i++) {
        let stem = roots[(h+i)%roots.length];
        if (stem.length===1 && suffixes.length) stem+=suffixes[((h>>>8)+i)%suffixes.length];
        if (stem && stem!==town && !named.has(stem)) return stem;
      }
      return town;
    }
    for (const l of labels) {
      if (l.kind!=="landmark" || l.generic || !l.text) continue;
      const role=l.role, magic=l.magicKey;
      const office=role==="townhall" || role==="yamen" || l.text==="政权驻地";
      const service=l.municipal && (role==="hospital" || role==="academy");
      const corps=["barracks","arsenal","guild","guildhall","warehouse","hammam"].includes(role);
      if (!office && !service && !magic && !corps && !l.deepCourt) continue;
      if (CP.kind==="pass" || CP.kind==="fort") continue;
      let suffix=l.text;
      if (role==="yamen" && suffix==="衙署") {
        suffix = ["early-modern","industrial","contemporary"].includes(city.era) ? "市政厅" : city.capital || city.seat ? "府署" : "县署";
      }
      if (suffix==="政权驻地") suffix="议政厅";
      if (suffix==="地方治所") suffix="治所";
      if (magic==="college" && suffix!=="魔法学院") suffix=suffix.replace("魔法学院","学院");
      const local=corps || service && (role==="academy" || suffix==="公共诊所") ||
        magic==="college" && l.text!=="魔法学院" || magic==="forge" || magic==="alchemy" ||
        l.deepCourt==="beds" || l.deepCourt==="cistern" || l.deepCourt==="pump";
      let stem=local?district(l):town;
      if (used.has(stem+suffix)) stem=district(l);
      // 保留全称，改名时按新城名重新合并“市立医院”等地名后缀。
      const overlap=stem===town && /[市镇府县]$/.test(town) && suffix.startsWith(town.at(-1));
      let title=suffix, text=stem+(overlap ? title.slice(1) : title);
      for (let n=2;used.has(text);n++) {
        title="第"+(["","","二","三","四","五","六"][n]||n)+suffix;
        text=stem+title;
      }
      if (stem===town) l.citySuffix=title;
      else named.add(stem);
      l.generic=l.text;
      l.text=text;
      used.add(text);
    }
  }
  function townNames(c: any) : any{
    const { g, labels, input, p, fort, urbanAt, CP } = c, N0 = input.city.naming;
    if (!N0) return [];
    const R = rng(hash32(p.seed, "names")), used = new Set(labels.map((l: any) : any => l.text));
    const shuffle = (arr: any) : any => {
      const a = (arr || []).slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const roots = shuffle(N0.roots && N0.roots.length ? N0.roots : [...String(input.city.name)]);
    let ri = 0;
    const sufs = shuffle(N0.suffixes && N0.suffixes.length ? N0.suffixes : []);
    let sfi = 0;
    const root = () : any => {
      if (!roots.length) return "";
      const r = roots[ri++ % roots.length];
      return String(r).length === 1 && sufs.length ? r + String(sufs[sfi++ % sufs.length]).slice(0, 1) : r;
    };
    const uniq = (make: any) : any => {
      for (let t = 0; t < 12; t++) {
        const s2 = make(t);
        if (s2 && !used.has(s2)) {
          used.add(s2);
          return s2;
        }
      }
      return "";
    };
    const F = N0.faith || null, words = F ? FAITH_WORDS[F.lib] || FAITH_TYPE_WORDS[F.type] || FAITH_TYPE_WORDS.polytheist : null;
    const holyRoot = (h: any) : any => String(h || "").replace(/(\u4E4B\u57CE|\u57CE|\u5C71|\u8C37|\u6797|\u5C9B|\u82D1|\u5BFA|\u5E99|\u6BBF|\u4E4B\u5C9B)$/, "");
    const saints = F && F.pontiffs && F.pontiffs.length ? shuffle(F.pontiffs) : null, holy = F ? shuffle([F.holy, ...F.holyList || []].filter(Boolean)) : [];
    let si = 0, hi = 0;
    const faithName = (lv: any) : any => uniq((t: any) : any => {
      const w = words[lv];
      if (lv === 0 && hi < holy.length && t < 2) {
        const h = String(holy[hi++]);
        return /(\u5E99|\u5BFA|\u6BBF|\u5802|\u7960|\u575B|\u5BAB|\u89C2)$/.test(h) ? h : holyRoot(h) + w;
      }
      if (saints && t < 6) return (F.type === "monotheist" ? "\u5723" : "") + saints[si++ % saints.length] + w;
      return root() + (t > 7 ? root() : "") + w;
    });
    for (const l of labels) {
      if (l.kind !== "landmark" || !l.role || l.seat || l.municipal) continue;
      const r = l.role;
      let nm = "";
      if (F && FAITH_MAIN.has(r)) nm = faithName(0);
      else if (F && FAITH_MINOR.has(r)) nm = faithName(1);
      else if (F && FAITH_HOUSE.has(r)) nm = faithName(2);
      else if (r === "academy") nm = uniq(() : any => root() + "\u5C71\u4E66\u9662");
      else if (r === "granary") nm = uniq(() : any => root() + "\u4E30\u4ED3");
      else if (r === "castle") nm = CP.kind === "fort" ? input.city.name : uniq(() : any => root() + (p.axes.culture === "mideast" ? "\u536B\u57CE" : "\u5821"));
      else if (r === "residenz" || r === "saray") nm = uniq(() : any => root() + "\u5BAB");
      else if (r === "caravanserai") nm = uniq(() : any => root() + "\u5BA2\u6808");
      else if (r === "hospital") nm = uniq(() : any => (saints && F.type === "monotheist" ? "\u5723" + saints[si++ % saints.length] : root()) + "\u6D4E\u8D2B\u9662");
      if (nm) {
        l.generic = l.text;
        l.text = nm;
      }
    }
    const roadSuffix = /(?:大街|大道|大路|街道|小路|小径|小巷|巷子|胡同|弄堂|[街巷路道径弄坊里通]|\s+(?:street|avenue|road|lane|alley|boulevard))$/i;
    // 深层的廊、巷和栈道都已有全名，邻近院落只取地名。
    const deep = input.city.deep;
    const stems = shuffle(N0.streets || []).filter((name: any) : any => typeof name === "string").map((name: any) : any => deep ? name : name.trim().replace(roadSuffix, "").trim()).filter(Boolean);
    const streets = [...new Set(stems)];
    if (!streets.length) {
      nameInstitutions(input.city,labels,[],used,p.seed,CP);
      return [];
    }
    const inTown = (x: any, y: any) : any => fort ? fort.inside(x, y) || !!(c.daughterCity && pointInPoly(x, y, c.daughterCity.ring)) : urbanAt(x, y) > 0.5;
    const seenE = new Uint8Array(g.ea.length), chains: any[] = [];
    const okE = (e: any) : any => g.alive[e] && !g.ebridge[e] && g.ecls[e] <= 1 && inTown((g.x[g.ea[e]] + g.x[g.eb[e]]) / 2, (g.y[g.ea[e]] + g.y[g.eb[e]]) / 2);
    for (let e0 = 0; e0 < g.ea.length; e0++) {
      if (seenE[e0] || !okE(e0)) continue;
      seenE[e0] = 1;
      const cls = g.ecls[e0];
      const walk = (from: any, to: any) : any => {
        const pts2: any[] = [];
        let u = from, v = to;
        for (let guard = 0; guard < 4e3; guard++) {
          const a2 = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]);
          let best = -1, bt = 0.42;
          for (const e of g.adj[v]) {
            if (seenE[e] || !okE(e) || g.ecls[e] !== cls) continue;
            const w = g.other(e, v), t = Math.abs(angDiff(Math.atan2(g.y[w] - g.y[v], g.x[w] - g.x[v]), a2));
            if (t < bt) {
              bt = t;
              best = e;
            }
          }
          if (best < 0) break;
          seenE[best] = 1;
          u = v;
          v = g.other(best, v);
          pts2.push(g.x[v], g.y[v]);
        }
        return pts2;
      };
      const a = g.ea[e0], b = g.eb[e0], fw = walk(a, b), bw = walk(b, a);
      const pts: any[] = [];
      for (let i = bw.length - 2; i >= 0; i -= 2) pts.push(bw[i], bw[i + 1]);
      pts.push(g.x[a], g.y[a], g.x[b], g.y[b], ...fw);
      const L = lfLength(pts);
      if (L >= (cls === 0 ? 150 : 230)) chains.push({ pts, L, cls });
    }
    chains.sort((A: any, B: any) : any => A.cls - B.cls || B.L - A.L);
    const want = Math.min(streets.length, Math.round(4 + Math.sqrt(input.city.population) / 18), 36);
    const out: any[] = [], namedRoads: any[]=[];
    for (const ch of chains) {
      if (out.length >= want) break;
      const suffix = deep ? "" : ch.cls === 0 ? "\u5927\u9053" : "\u8DEF";
      const index = streets.findIndex((stem: any) : any => !used.has(stem + suffix));
      if (index < 0) continue;
      const entry: any=streets.splice(index,1)[0], name=entry+suffix;
      const stem=deep ? N0.roots.find((root: any): any => entry.startsWith(root)) : entry;
      namedRoads.push({stem,pts:ch.pts});
      used.add(name);
      const nL = ch.L > 1100 ? 3 : ch.L > 600 ? 2 : 1;
      for (let k = 0; k < nL; k++) {
        const at2 = ch.L * (k + 0.5) / nL;
        let acc = 0;
        for (let i = 2; i < ch.pts.length; i += 2) {
          const sl = Math.hypot(ch.pts[i] - ch.pts[i - 2], ch.pts[i + 1] - ch.pts[i - 1]);
          if (acc + sl >= at2) {
            const f = (at2 - acc) / (sl || 1), x = ch.pts[i - 2] + (ch.pts[i] - ch.pts[i - 2]) * f, y = ch.pts[i - 1] + (ch.pts[i + 1] - ch.pts[i - 1]) * f;
            const a0 = Math.max(0, i - 6), a1 = Math.min(ch.pts.length - 2, i + 4);
            let ang = Math.atan2(ch.pts[a1 + 1] - ch.pts[a0 + 1], ch.pts[a1] - ch.pts[a0]);
            if (ang > Math.PI / 2) ang -= Math.PI;
            if (ang < -Math.PI / 2) ang += Math.PI;
            labels.push({ text: name, x, y, kind: "street", ang, len: ch.L / nL, cls: ch.cls });
            break;
          }
          acc += sl;
        }
      }
      out.push({ name, cls: ch.cls, len: Math.round(ch.L) });
    }
    nameInstitutions(input.city,labels,namedRoads,used,p.seed,CP);
    return out;
  }
  // 接港路和城外道路在主门之后才接通。只沿实际保留的墙段检查路口，
  // 门楼按城墙法向立正，实测通道再按斜交角度自动拓宽门洞，水门通航面不参与开门。
  function connectWallStreets(fort: { walls: { kind: string; pts: ArrayLike<number>; w: number }[]; gates: { x: number; y: number }[]; inside(x: number, y: number): boolean } & LandingFort, g: { edgesNear(x0: number, y0: number, x1: number, y1: number): Iterable<number>; alive: Uint8Array; ea: number[]; eb: number[]; x: Float64Array; y: Float64Array }): void {
    for (const wall of fort.walls) {
      if (wall.kind !== "main") continue;
      const p = wall.pts;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i-2], ay = p[i-1], bx = p[i], by = p[i+1];
        const wx = bx - ax, wy = by - ay, wl = Math.hypot(wx, wy) || 1;
        for (const e of g.edgesNear(Math.min(ax,bx),Math.min(ay,by),Math.max(ax,bx),Math.max(ay,by))) {
          if (!g.alive[e]) continue;
          const u = g.ea[e], v = g.eb[e];
          const hit = segX(ax,ay,bx,by,g.x[u],g.y[u],g.x[v],g.y[v],0);
          if (!hit) continue;
          const x = ax + (bx-ax)*hit[0], y = ay + (by-ay)*hit[0];
          if (fort.gates.some((q) => Math.hypot(q.x-x,q.y-y) < Math.max(8,wall.w))) continue;
          let ox = wy / wl, oy = -wx / wl;
          if (fort.inside(x + ox * 6, y + oy * 6)) {
            ox = -ox;
            oy = -oy;
          }
          installSideGate(fort, {x,y,ox,oy});
        }
      }
    }
  }
  function measureGatePassages(g: { edgesNear(x0: number, y0: number, x1: number, y1: number): Iterable<number>; alive: Uint8Array; ea: number[]; eb: number[]; x: Float64Array; y: Float64Array; ew: Float32Array }, fort: { features: { kind: string; main?: boolean; innerGate?: boolean; x: number; y: number; ang: number; passageWidth?: number }[]; ring?: ArrayLike<number>; wallW: number; hasMainWall(x: number, y: number): boolean } | null | undefined, widths: Map<number, [number, number]>): void {
    if (!fort) return;
    for (const gate of fort.features) {
      if (gate.kind !== "barbican" && (gate.kind !== "gatehouse" || gate.main === void 0 || gate.innerGate)) continue;
      const { x, y, ang } = gate;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      let widest = 0;
      const ring = gate.kind === "gatehouse" && fort.ring;
      const reach = ring ? Math.max(9, fort.wallW * 1.8) : 2;
      for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e];
        const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], length = Math.hypot(dx, dy);
        if (!length || Math.abs((dx * ux + dy * uy) / length) < 0.25) continue;
        const distance = distPtSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
        if (distance > reach) continue;
        const tapered = widths.get(e);
        const t = Math.max(0, Math.min(1, ((x - g.x[a]) * dx + (y - g.y[a]) * dy) / (length * length)));
        const widthAt = (offset: number): number => tapered ? tapered[0] + (tapered[1] - tapered[0]) * offset : g.ew[e];
        if (distance <= 2) widest = Math.max(widest, widthForWallOpening(gate, { x, y, ang: Math.atan2(dy, dx), passageWidth: widthAt(t) }));
        if (!ring) continue;
        for (let i = 2; i < ring.length; i += 2) {
          const hit = segX(g.x[a], g.y[a], g.x[b], g.y[b], ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0);
          if (!hit) continue;
          const cx = g.x[a] + dx * hit[0], cy = g.y[a] + dy * hit[0];
          if (Math.hypot(cx - x, cy - y) >= reach || !fort.hasMainWall(cx, cy)) continue;
          widest = Math.max(widest, widthForWallOpening(gate, { x: cx, y: cy, ang: Math.atan2(dy, dx), passageWidth: widthAt(hit[0]) }));
        }
      }
      if (widest) gate.passageWidth = widest;
    }
  }
  // 城门跨越转角时，门洞可能同时截到两段墙。沿实测通道切开墙身，保留原墙线供地块判定。
  function cutGateOpening(wall: { pts: ArrayLike<number>; openings?: { edge: number; x: number; y: number; width: number }[] }, gate: { x: number; y: number; ang: number; s: number; passageWidth: number }): void {
    const { x, y, ang, s, passageWidth } = gate, P = wall.pts;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const axes = [[ux, uy, .54 * s], [-uy, ux, passageWidth / 2]];
    for (let i = 2; i < P.length; i += 2) {
      const ax = P[i-2], ay = P[i-1], dx = P[i]-ax, dy = P[i+1]-ay;
      let lo = 0, hi = 1;
      for (const [u, v, half] of axes) {
        const d = (ax-x)*u + (ay-y)*v, slope = dx*u + dy*v;
        if (Math.abs(slope) < 1e-8) {
          if (Math.abs(d) > half) hi = -1;
          continue;
        }
        const mid = -d / slope, range = half / Math.abs(slope);
        lo = Math.max(lo, mid-range);
        hi = Math.min(hi, mid+range);
      }
      const width = (hi-lo)*Math.hypot(dx,dy);
      if (width < .001) continue;
      const t = (hi+lo)/2;
      (wall.openings ||= []).push({edge:i/2-1, x:ax+t*dx, y:ay+t*dy, width});
    }
  }

  function fitWallFrontage(fort: any, g: any, widths: any, site: any, blocks: any) : any{
    const gates = fort.features.filter((f: any): any => f.kind === "gatehouse" && f.passageWidth > 0 && !f.seatGate && !f.courtGate);
    const outer = gates.filter((f: any): any => !f.innerGate && f.main !== undefined);
    if (outer.length && !outer.some((f: any): any => f.main))
      outer.reduce((best: any, gate: any) : any => gate.passageWidth > best.passageWidth ? gate : best).main = true;
    // 小巷和偏门的门楼只需覆盖墙厚与街宽，主门仍按城制建造。
    for (const gate of outer) if (!gate.main && fort.wallW)
      gate.s = Math.min(gate.s, Math.max(1.5 * fort.wallW, gate.passageWidth + .8 * fort.wallW));
    for (const gate of gates) for (const wall of fort.walls) {
      if (wall.kind === (gate.innerGate ? "inner" : "main")) cutGateOpening(wall, gate);
    }
    // 宫城门、皇城门与院墙门在 palace 墙段上按实测或默认门宽开洞，避免实心宫墙横穿门洞。
    const palaceWalls = fort.walls.filter((w: { kind: string }) => w.kind === "palace");
    if (palaceWalls.length) {
      for (const f of fort.features) {
        if (f.kind !== "gatehouse" || f.innerGate || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
        if (!f.seatGate && !f.courtGate && !f.palaceGate && f.main !== undefined) continue;
        const pw = f.passageWidth > 0 ? f.passageWidth : Math.max(3.6, (f.s || 10) * 0.44);
        const openingGate = { x: f.x, y: f.y, ang: f.ang || 0, s: f.s || 10, passageWidth: pw };
        for (const wall of palaceWalls) cutGateOpening(wall, openingGate);
      }
    }

    // 城外接路、滨水路和桥头收束以后，按最终街宽再核对两侧的空地。
    let maxWidth = 0;
    for (let e=0; e<g.ea.length; e++) if (g.alive[e]) maxWidth = Math.max(maxWidth, g.ew[e]);
    const clearStreet = (x: any, y: any, u: any, v: any, space: any) : any => {
      const r = space + maxWidth/2;
      for (const e of g.edgesNear(Math.min(x,u)-r, Math.min(y,v)-r, Math.max(x,u)+r, Math.max(y,v)+r)) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e], ends = widths.get(e);
        const half = (ends ? Math.max(...ends) : g.ew[e])/2;
        if (distSegSeg(x,y,u,v,g.x[a],g.y[a],g.x[b],g.y[b]) < half + space) return false;
      }
      return true;
    };
    const courtRoofs = fort.stronghold || fort.passPlan ? blocks.flatMap((b: any): any => b.assembly?.roofs || []) : [];
    const towers = fort.towers;
    let count = 0;
    for (let i = 0; i < towers.length; i += 5) {
      const x = towers[i], y = towers[i+1], size = towers[i+2], square = towers[i+3];
      const r = size * .62 * (square ? Math.SQRT2 : 1) + .45;
      if (!clearStreet(x,y,x,y,r) || site.wet(x,y,r)) continue;
      if (courtRoofs.some((roof: any): any => distPolySeg(roof.poly,x,y,x,y) < r)) continue;
      if (gates.some((f: any): any => Math.hypot(x-f.x,y-f.y) < f.passageWidth/2 + f.s*.58 + r)) continue;
      for (let j=0;j<5;j++) towers[count++] = towers[i+j];
    }
    towers.length = count;

    // 瓮城两翼自城墙外沿起，给道路留出净宽。临水或临街无地时只保留门楼。
    if (!fort.features.some((f: any): any => f.kind === "barbican")) return;
    const dry = moatClearance(fort.moats);
    fort.features = fort.features.filter((f: any): any => {
      if (f.kind !== "barbican") return true;
      if (!f.passageWidth) return false;
      const ux = Math.cos(f.ang), uy = Math.sin(f.ang), gap = f.passageWidth/2 + 2.4;
      const point = (u: any,v: any) : any => [f.x+ux*(u-f.s/2)-uy*v, f.y+uy*(u-f.s/2)+ux*v];
      const wing = Math.max(12,gap+5);
      for (const d of [21,15,10]) {
        const cheeks = [-1,1].map((side: any): any => [...point(0,side*wing), ...point(d,side*wing), ...point(d,side*gap)]);
        const clear = (x: any,y: any,u: any,v: any) : any => site.segDry(x,y,u,v,2.25,2) && dry(x,y,u,v,2.25) &&
          clearStreet(x,y,u,v,2.25) && !blocks.some((b: any): any => distPolySeg(b.poly,x,y,u,v)<2.25);
        if (cheeks.every(([x,y,a,b,u,v]: any) : any => clear(x,y,a,b) && clear(a,b,u,v))) {
          f.cheeks = cheeks;
          return true;
        }
      }
      return false;
    });
  }
  function gateApproachWidths(g: any, fort: any, bends: any) : any{
    // 随形城门没有预设的引道。在门外直行路段查找大街接乡道的位置，
    // 共用滨水街的渐窄算法，避开岔路与桥面，不把整条城外道路扩宽。
    for (const gt of fort?.gates || []) {
      if (gt.fixed) continue;
      const ang = gt.passageAngle ?? Math.atan2(gt.oy,gt.ox);
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const ahead = (n: any): any => (g.x[n]-gt.x)*dx + (g.y[n]-gt.y)*dy;
      for (const e of g.edgesNear(gt.x-80,gt.y-80,gt.x+80,gt.y+80)) {
        if (!g.alive[e] || g.ebridge[e] || g.ecls[e] !== 0) continue;
        const a = g.ea[e], b = g.eb[e], node = ahead(a) > ahead(b) ? a : b;
        const along = ahead(node);
        if (along < fort.wallW || along > 80 || g.degree(node) !== 2) continue;
        if (Math.abs((g.x[node]-gt.x)*dy - (g.y[node]-gt.y)*dx) > along*.6) continue;
        const out = g.adj[node].find((k: any): any => k !== e && g.alive[k]);
        if (out === undefined || g.ebridge[out] || g.ecls[out] !== 0 || ahead(g.other(out,node)) <= along) continue;
        if (g.ew[e] > g.ew[out]*1.35) bends.set(node,g.ew[out]);
      }
    }
    const widths = shoreApproachWidths(g, bends);
    if (fort?.wall !== "rect") return widths;
    for (const gt of fort.gates) {
      if (!gt.fixed || !(gt.depart > 0)) continue;
      const ex = gt.exitX, ey = gt.exitY;
      const gate = g.nearestNode(gt.x, gt.y, 2), exit = g.nearestNode(ex, ey, 2);
      if (gate < 0 || exit < 0) continue;
      const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
      const onLead = (n: any) : any => distPtSeg(g.x[n], g.y[n], lx, ly, ex, ey) < 1;
      const along = (n: any) : any => onLead(n) ? gt.reach + Math.hypot(g.x[n] - lx, g.y[n] - ly) : (g.x[n] - gt.x) * gt.ox + (g.y[n] - gt.y) * gt.oy;
      const onApproach = (n: any) : any => onLead(n) || distPtSeg(g.x[n], g.y[n], gt.x, gt.y, lx, ly) < 1;
      const mainWidth = (nd: any, inside: any) : any => {
        let best = -Infinity, w = 0;
        for (const e of g.adj[nd]) {
          if (!g.alive[e]) continue;
          const n = g.other(e, nd), dx = g.x[n] - g.x[nd], dy = g.y[n] - g.y[nd];
          if (onApproach(n) || inside && !fort.inside(g.x[n], g.y[n])) continue;
          const dot = (dx * gt.ox + dy * gt.oy) / (Math.hypot(dx, dy) || 1);
          const score = (inside ? -dot : dot) - g.ecls[e] * 2;
          if (score > best) {
            best = score;
            w = g.ew[e];
          }
        }
        return w;
      };
      const inner = mainWidth(gate, true), outer = mainWidth(exit, false);
      if (!inner || !outer) continue;
      const corridor = g.edgesNear(Math.min(gt.x, lx, ex) - 2, Math.min(gt.y, ly, ey) - 2, Math.max(gt.x, lx, ex) + 2, Math.max(gt.y, ly, ey) + 2).filter((e: any) : any => onApproach(g.ea[e]) && onApproach(g.eb[e]));
      let from = Math.min(gt.depart * 0.3, fort.wallW * 1.5);
      for (const e of corridor) if (g.ebridge[e]) from = Math.max(from, along(g.ea[e]), along(g.eb[e]));
      const widthAt = (n: any) : any => inner + (outer - inner) * Math.max(0, Math.min(
        1,
        (along(n) - from) / Math.max(1, gt.depart - from)
      ));
      for (const e of corridor) widths.set(e, [widthAt(g.ea[e]), widthAt(g.eb[e])]);
    }
    return widths;
  }
  function gateRoadNodes(g: any, fort: any, gt: any) : any{
    if (gt.fixed) {
      const end = g.nearestNode(gt.exitX, gt.exitY, 2);
      return end >= 0 && g.degree(end) ? [end] : [];
    }
    const out: any[] = [], R2 = fort.ring;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      if (distPtSeg(gt.x, gt.y, ax, ay, bx, by) > 30) continue;
      for (let i = 2; i < R2.length; i += 2) {
        const r = segX(ax, ay, bx, by, R2[i - 2], R2[i - 1], R2[i], R2[i + 1], 0);
        if (!r) continue;
        const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
        if (Math.hypot(x - gt.x, y - gt.y) > 2) continue;
        out.push(fort.inside(ax, ay) ? b : a);
        break;
      }
    }
    return out;
  }
  function ribbonSuburbs(c: any): number {
    const { site, p, input, g, blocks, fort, CP, docks, edgeS } = c;
    // 沿路留地要计入实际闭合的宅地。河口、狭长谷地和营地常只有少数完整街坊。
    const camp = CP.regime === "nomad" || CP.regime === "tribal" || CP.regime === "primitive";
    const pop = camp ? input.city.population : housingStock(input.city);
    const cottages = !fort && !camp && pop > 0 && p.smallScale > 0 ? cottageShare(pop) : 0;
    const hamlet = cottages > 0;
    // 圆舍和毡帐不能靠加层容纳住户，小营地也要按所需面积检查宅地。
    const openTown = !fort && (camp ? pop > 0 : pop >= 100) && CP.kind !== "pass" && CP.kind !== "fort" &&
      !input.city.wonderCity && !input.city.deep && !input.city.magicCity && !input.navigation;
    let land = 0;
    for (const b of blocks) if (b.kind === BLOCK_KIND.res && !(camp && b.courtFrame)) land += b.area;
    const landPerPerson = p.tradition === "arctic" || p.tradition === "steppe" ? 55 : 28;
    const needed = pop * (camp ? 90 : landPerPerson + (62 - landPerPerson) * cottages);
    const short = openTown && land < needed;
    const mainStreetOnly = !fort && CP.kind !== "pass" && CP.kind !== "fort" && input.city.population > 0 &&
      (CP.suburb === "none" || !p.smallScale) && (input.city.population <= 500 ||
        !blocks.some((b: { kind: number; village?: boolean }) => !b.village && b.kind === BLOCK_KIND.res));
    const reef = input.city.deep?.aquatic && !fort;
    if (!short && !mainStreetOnly && (CP.suburb === "none" || !reef && !fort?.gates?.length && !p.smallScale)) return 0;
    const half = site.half, R = rng(hash32(p.seed, "ribbon"));
    const Lsub = (220 + Math.sqrt(pop) * 2.8)*(1-.48*p.smallScale);
    const bc = Math.max(hamlet ? 2 : 4, 2 * half / 1500), bn = Math.ceil(2 * half / bc) + 1, built = new Uint8Array(bn * bn);
    for (const b of blocks) rasterPoly(built, bn, bc, half, b.face || b.poly, 1);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) rasterLine(built, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], g.ew[e] / 2 + 1, 1);
    for (const d of docks) rasterPoly(built, bn, bc, half, d.poly, 1);
    if (reef) for (const pr of c.precincts) rasterPoly(built, bn, bc, half, pr.ring, 1);
    for (const s2 of fort?.mask || []) rasterLine(built, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4] + 4, 1);
    const hit = (x: number, y: number): boolean => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i] === 1;
    };
    const moatW = (fort?.moats || []).reduce((m2: any, mo: any) : any => Math.max(m2, mo.w || 0), 0);
    const clear0 = CP.wallW / 2 + (moatW ? 14 + moatW + 10 : 14);
    const nearWall=(x: any,y: any): any =>fort && (fort.inside(x,y) || fort.dWall(x,y,clear0+2)<clear0);
    let made = 0;
    const strips2 = (line: any, cls: any, wMax: any, kind: any, fromWall: any) : any => {
      const L = lfLength(line);
      const P2 = lfResample(line, 4), m = P2.length / 2;
      const rw = wMax / 2 + 3.5;
      for (const sg of [1, -1]) {
        let sIdx = 0;
        while (fromWall && sIdx < m && fort.dWall(P2[sIdx * 2], P2[sIdx * 2 + 1], clear0 + 2) < clear0) sIdx++;
        sIdx += hamlet ? 0 : Math.round(R() * 3);
        while (sIdx < m - 3 && (!hamlet || made < Math.ceil(pop / 4))) {
          const sM = sIdx * 4, fall = fromWall ? Math.exp(-1.35 * sM / Lsub) : 0.85;
          const len = fromWall ? (24 + 70 * R()) * (0.55 + 0.45 * fall) : 18 - 6 * cottages + (26 - 22 * cottages) * R(), nSeg = Math.max(3, Math.round(len / 4));
          const eIdx = Math.min(m - 1, sIdx + nSeg);
          const gap = hamlet ? 1 : Math.round((fall > 0.6 ? 3 + 5 * R() : 4 + 8 * R() + 22 * (1 - fall)) / 4) + 1;
          if (!hamlet && R() > 0.2 + 0.85 * fall) {
            sIdx = eIdx + gap;
            continue;
          }
          const ax = P2[sIdx * 2], ay = P2[sIdx * 2 + 1], bx = P2[eIdx * 2], by = P2[eIdx * 2 + 1], dl = Math.hypot(bx - ax, by - ay);
          let bend = 0;
          for (let q2 = sIdx + 1; q2 < eIdx; q2++) bend = Math.max(bend, distPtSeg(P2[q2 * 2], P2[q2 * 2 + 1], ax, ay, bx, by));
          if (dl < (hamlet ? 10 : 12) || bend > (fromWall ? 3 : 5)) {
            sIdx += Math.max(2, eIdx - sIdx >> 1);
            continue;
          }
          const tx = (bx - ax) / dl, ty = (by - ay) / dl, nx = -ty * sg, ny = tx * sg;
          let dep = hamlet ? 11 + 10 * (1 - cottages) + (14 - 10 * cottages) * R() : ((short && camp ? 30 : 18) + 22 * R()) * (0.65 + 0.45 * fall);
          const mk = (d: number): number[] => [ax + nx * rw, ay + ny * rw, bx + nx * rw, by + ny * rw, bx + nx * (rw + d), by + ny * (rw + d), ax + nx * (rw + d), ay + ny * (rw + d)];
          {
            let free = dep;
            for (const t of [0.1, 0.5, 0.9]) {
              const x0 = ax + (bx - ax) * t, y0 = ay + (by - ay) * t;
              for (let d = bend + bc; d <= dep; d += 2) {
                const x = x0 + nx * (rw + d), y = y0 + ny * (rw + d);
                if (hit(x, y) || site.wet(x, y, 2) || nearWall(x,y)) {
                  free = Math.min(free, d - 3);
                  break;
                }
              }
            }
            dep = free;
          }
          let q: any = null;
          for (let tries = 0; tries < 3 && !q; tries++, dep *= 0.7) {
            const cand = mk(dep);
            let ok = dep >= (hamlet ? 9 : 10) && site.polyDry(cand, 3, 6);
            if (ok && reef) {
              const x=(cand[0]+cand[4])/2, y=(cand[1]+cand[5])/2;
              const floor=site.fine.deep;
              ok=site.fbil(floor.ridge,x,y)<102 && site.fbil(floor.food,x,y)>56 &&
                !precinctOverlap(c.precincts,cand);
            }
            for (let t = 0.08; t <= 0.92 && ok; t += 0.12) for (let w2 = 0.15; w2 <= 1 && ok; w2 += 0.28) {
              const x = ax + (bx - ax) * t + nx * (rw + bend + bc + (dep - bend - bc) * w2), y = ay + (by - ay) * t + ny * (rw + bend + bc + (dep - bend - bc) * w2);
              if (hit(x, y) || site.slopeAt(x, y) > p.maxSlope * 1.3 || Math.abs(x) > edgeS || Math.abs(y) > edgeS || nearWall(x,y)) ok = false;
            }
            if (ok) {
              const bb = bbox(cand);
              const overlaps2 = blocks.some((b: any) : any => b.bbox[0] < bb[2] && b.bbox[2] > bb[0] && b.bbox[1] < bb[3] && b.bbox[3] > bb[1] && polysOverlap(cand, b.poly));
              if (!overlaps2) q = cand;
            }
          }
          if (q) {
            const pp = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
            const ec = [255, 255, 255, 255];
            let fe = 0, fd = Infinity;
            for (let e2 = 0; e2 < 4; e2++) {
              const mx = (pp[e2 * 2] + pp[(e2 + 1) % 4 * 2]) / 2, my = (pp[e2 * 2 + 1] + pp[(e2 + 1) % 4 * 2 + 1]) / 2, d = distPtSeg(mx, my, ax, ay, bx, by);
              if (d < fd) {
                fd = d;
                fe = e2;
              }
            }
            ec[fe] = Math.max(1, cls[Math.min(cls.length - 1, sIdx * 4 / Math.max(1, L) * cls.length | 0)] ?? 2);
            blocks.push({ id: blocks.length, poly: Float32Array.from(pp), edgeCls: Uint8Array.from(ec), kind, density: Math.min(0.85, 0.2 + 0.7 * fall), wealth: 0.22 + 0.1 * R(), bbox: bbox(pp), area: area(pp), face: Float32Array.from(pp), village: true, suburb: true });
            rasterPoly(built, bn, bc, half, pp, 1);
            land += area(pp);
            made++;
          }
          sIdx = eIdx + gap;
        }
      }
    };
    if (!fort) {
      // 开放集镇沿连通的过境大路逐段生长，宅后直接接田园，无须先围成完整街坊。
      const connected=connectedNodes(g,c.marketNode);
      for (const qs of c.quays) strips2(qs.pts,[2],qs.w,BLOCK_KIND.harbor,false);
      // 岸边和谷地只有一侧适合扎营时，按营地用地估算沿路搜索范围，够住即停。
      const searchRadius = short && camp ? Math.max(c.builtR, Math.sqrt(needed)) : c.builtR;
      // 先占主街两侧，再在镇心补临街短排宅，外缘小道保持稀疏。
      const ranges = reef ? [1.54,1.22,1.08] : hamlet ? [1.6, 1.35, 1.25] : short ? [1.65, 1.35, 1] : mainStreetOnly ? [1,.8] : [1.24, .72 + .3*p.smallScale, .48 + .32*p.smallScale];
      for(let cls=0;cls<ranges.length;cls++) for(let e=0;e<g.ea.length;e++) {
        const a=g.ea[e], b=g.eb[e];
        if(short && land >= needed && (!hamlet || made >= Math.ceil(pop * cottages / 4))) return made;
        if(!g.alive[e] || g.ecls[e]!==cls || g.ebridge[e] || !connected.has(a)) continue;
        const ax = g.x[a], ay = g.y[a];
        // 每户四人，街面连院间空隙约 18 米，沿道路两侧分户。
        const range = hamlet && !reef ? Math.max(c.builtR * ranges[cls], pop * 2.25 * cottages) : searchRadius * ranges[cls];
        let dx = g.x[b] - ax, dy = g.y[b] - ay, len = Math.hypot(dx, dy), width = g.ew[e];
        // 沿缓弯延续街面。路口和曲线采样会把一排可用的临街面截成多段短边。
        if (len < 18 && len > 0 && pop <= 500 && Math.hypot(ax - c.M[0], ay - c.M[1]) <= range) {
          for (const next of g.adj[b]) {
            if (next === e || g.ebridge[next] || g.ecls[next] !== cls) continue;
            const to = g.other(next, b), vx = g.x[to] - ax, vy = g.y[to] - ay;
            if (dx * vx + dy * vy <= len * len || distPtSeg(g.x[b], g.y[b], ax, ay, g.x[to], g.y[to]) > 1.5) continue;
            dx = vx; dy = vy; len = Math.hypot(vx, vy);
            width = Math.max(width, g.ew[next]);
            break;
          }
        }
        const minFront = hamlet ? 10 : 18;
        if (len < minFront) continue;
        const t = projSeg(c.M[0], c.M[1], ax, ay, ax + dx, ay + dy);
        const offset=Math.hypot(ax+t*dx-c.M[0],ay+t*dy-c.M[1]);
        if(offset>=range) continue;
        // 潮道外侧断续延伸一排宅地，巷子越小、距离越远，留给礁群的间隙越大。
        if(reef && (offset<.54*c.builtR || R()<.08+.13*cls+.42*(offset/range)**2))continue;
        const radius=Math.sqrt(range*range-offset*offset)/len;
        const lo=Math.max(0,t-radius),hi=Math.min(1,t+radius);
        if((hi-lo)*len>minFront) strips2([ax+lo*dx,ay+lo*dy,ax+hi*dx,ay+hi*dy],[cls],width,BLOCK_KIND.res,false);
      }
      return made;
    }
    const usedEdge = /* @__PURE__ */ new Set();
    for (const gt of fort.gates) {
      const [start] = gateRoadNodes(g, fort, gt);
      if (start === void 0) continue;
      const line = [gt.x, gt.y], cls: any[] = [];
      if (gt.fixed) {
        line.push(gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach);
        cls.push(0);
      }
      const lastX = line.at(-2), lastY = line.at(-1);
      line.push(g.x[start], g.y[start]);
      cls.push(0);
      let wMax = p.wArterial;
      let u = start, prevA = Math.atan2(g.y[start] - lastY, g.x[start] - lastX);
      let L = lfLength(line);
      const seenN = /* @__PURE__ */ new Set([start]);
      while (L < Lsub) {
        let best: any = null;
        for (const e of g.adj[u]) {
          if (!g.alive[e] || g.ebridge[e]) continue;
          const v = g.other(e, u);
          if (seenN.has(v) || fort.inside(g.x[v], g.y[v])) continue;
          const a = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]), turn = Math.abs(angDiff(a, prevA));
          if (turn > 1.1) continue;
          const sc = turn + g.ecls[e] * 0.3;
          if (!best || sc < best.sc) best = { sc, v, e, a };
        }
        if (!best) break;
        if (usedEdge.has(best.e)) break;
        usedEdge.add(best.e);
        seenN.add(best.v);
        L += Math.hypot(g.x[best.v] - g.x[u], g.y[best.v] - g.y[u]);
        line.push(g.x[best.v], g.y[best.v]);
        cls.push(Math.min(2, g.ecls[best.e]));
        wMax = Math.max(wMax, g.ew[best.e]);
        prevA = best.a;
        u = best.v;
      }
      if (line.length < 4) continue;
      strips2(line, cls, wMax, BLOCK_KIND.res, true);
    }
    for (const qs of c.quays || []) if (qs.pts.length >= 8) strips2(qs.pts, [1], qs.w, BLOCK_KIND.harbor, false);
    return made;
  }
  function planParams(p: any, CP: any) : any{
    const pl = CP.plan;
    p.patchWeight = 0;
    p.patchScale = 420;
    p.radialFade = 0;
    if (pl === "organic") {
      p.radialWeight = Math.min(p.radialWeight, 0.3);
      p.radialFade = 260;
      p.gridWeight = Math.min(p.gridWeight, 0.25);
      p.patchWeight = 0.55;
      p.contourWeight = Math.max(p.contourWeight, 0.4) * 1.5;
      p.arterialWeight = Math.max(p.arterialWeight, 0.9) * 1.35;
      p.jitter = Math.max(p.jitter, 0.4);
    } else if (pl === "maze") {
      p.radialWeight = 0.1;
      p.radialFade = 200;
      p.gridWeight = 0.1;
      p.patchWeight = 0.8;
      p.patchScale = 260;
      p.jitter = Math.max(p.jitter, 0.6);
    } else if (pl === "radial") {
      p.radialWeight = Math.max(p.radialWeight, 1);
      p.gridWeight = Math.min(p.gridWeight, 0.3);
    } else if (pl === "grid" || pl === "axial") {
      p.radialWeight = 0;
      if (CP.planLight) {
        p.gridWeight = Math.min(Math.max(p.gridWeight, 0.8), 1);
        p.jitter = Math.max(p.jitter, 0.28);
        p.patchWeight = 0.35;
        p.patchScale = 520;
        p.contourWeight = Math.max(p.contourWeight, 0.35);
      } else {
        p.gridWeight = Math.max(p.gridWeight, 1.8);
        p.jitter = Math.min(p.jitter, 0.12);
      }
    }
  }
  function angDiff(a: number, b: number) : number{
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function rev(p: any) : any[]{
    const o: any[] = [];
    for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]);
    return o;
  }
  function centroidOf(p: any) : number[]{
    let sx = 0, sy = 0;
    const m = p.length / 2;
    for (let i = 0; i < p.length; i += 2) {
      sx += p[i];
      sy += p[i + 1];
    }
    return [sx / m, sy / m];
  }
  function blur(F: ArrayLike<number>, n: number, stride = 1): Float32Array<ArrayBuffer> {
    const o = new Float32Array(F.length);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di * stride, jj = j + dj * stride;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        s += F[jj * n + ii];
        c++;
      }
      o[j * n + i] = s / c;
    }
    return o;
  }
  function gradAngle(site: any, x: any, y: any) : any{
    const h = Math.max(8, site.cell * 0.5);
    const f = (xx: any, yy: any) : any => Math.min(site.bil(site.shoreD, xx, yy), Math.max(0, site.riverDist(xx, yy, 600)));
    const gx = f(x + h, y) - f(x - h, y), gy = f(x, y + h) - f(x, y - h);
    if (Math.hypot(gx, gy) < 1e-3) return null;
    return Math.atan2(gy, gx);
  }
  function nearestArterialAngle(g: any, x: any, y: any, r: any) : any{
    let best = -1, bd = r;
    for (const e of g.edgesNear(x - r, y - r, x + r, y + r)) {
      if (g.ecls[e] !== 0 || g.ebridge[e]) continue;
      const a2 = g.ea[e], b2 = g.eb[e], d = distPtSeg(x, y, g.x[a2], g.y[a2], g.x[b2], g.y[b2]);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best < 0) return null;
    const a = g.ea[best], b = g.eb[best];
    return [Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]), bd];
  }
  function mainAxisAngle(g: any, M: any) : any{
    let C = 0, S = 0;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], L = Math.hypot(dx, dy), mx = (g.x[a] + g.x[b]) / 2 - M[0], my = (g.y[a] + g.y[b]) / 2 - M[1], w = L / (1 + Math.hypot(mx, my) / 300);
      const t = Math.atan2(dy, dx);
      C += Math.cos(4 * t) * w;
      S += Math.sin(4 * t) * w;
    }
    return Math.atan2(S, C) / 4;
  }
  function routePieces(site: any, raw: any, bridges: any, p: any) : any{
    const pieces: any[] = [], proposed: any[] = [];
    let cur = [raw[0], raw[1]];
    let skipUntil: any = null;
    for (let i = 2; i < raw.length; i += 2) {
      const ax = raw[i - 2], ay = raw[i - 1], bx = raw[i], by = raw[i + 1];
      const cr = site.riverCrossings(ax, ay, bx, by);
      for (const X of cr) {
        if (skipUntil && Math.hypot(X.x - skipUntil[0], X.y - skipUntil[1]) < skipUntil[2]) continue;
        if (X.w > p.maxBridgeSpan) return null;
        const sdx = bx - ax, sdy = by - ay, sl = Math.hypot(sdx, sdy) || 1;
        let A: any = null, B: any = null;
        const nearby = (b: any) : any => Math.hypot(b.x - X.x, b.y - X.y) < 60;
        const ex = bridges.find(nearby) || proposed.find(nearby);
        if (ex) {
          const da = Math.hypot(ex.a[0] - ax, ex.a[1] - ay), db = Math.hypot(ex.b[0] - ax, ex.b[1] - ay);
          [A, B] = da < db ? [ex.a, ex.b] : [ex.b, ex.a];
          if (!(bridgeAvoidsOpenWater as any)(site, ...A, ...B)) return null;
        } else {
          const crossAngle = Math.abs(sdx * X.ty - sdy * X.tx) / sl;
          for (const mode of crossAngle >= 0.65 ? [1, 0] : [0]) {
            let nx = -X.ty, ny = X.tx;
            if (mode === 1) {
              nx = sdx / sl;
              ny = sdy / sl;
            }
            if (nx * sdx + ny * sdy < 0) {
              nx = -nx;
              ny = -ny;
            }
            for (let ext = 5; ext <= 40 && !A; ext += 3) {
              const hl2 = X.w / 2 + ext, a = [X.x - nx * hl2, X.y - ny * hl2], b = [X.x + nx * hl2, X.y + ny * hl2];
              if (hl2 * 2 <= p.maxBridgeSpan + 12 && !site.wet(a[0], a[1], 2) && !site.wet(b[0], b[1], 2) && (bridgeAvoidsOpenWater as any)(site, ...a, ...b)) {
                A = a;
                B = b;
              }
            }
            if (A) break;
          }
          if (!A) return null;
          proposed.push({ a: A, b: B, x: X.x, y: X.y, w: X.w });
        }
        const hl = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2 + 12;
        const bl = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / bl, uy = (B[1] - A[1]) / bl;
        const lead = (P2: any, sgn: any) : any => {
          for (let L = Math.min(48, 14 + X.w * 0.5); L >= 8; L -= 6) {
            const q = [P2[0] + sgn * ux * L, P2[1] + sgn * uy * L];
            if (!site.wet(q[0], q[1], 3) && site.segDry(P2[0], P2[1], q[0], q[1], 1.5, 3)) return { q, L };
          }
          return null;
        };
        const inA = lead(A, -1), outB = lead(B, 1);
        const reachA = hl + (inA ? inA.L : 0), reachB = hl + (outB ? outB.L : 0);
        while (cur.length > 2 && (Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA || Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA + 60 && (cur[cur.length - 2] - A[0]) * ux + (cur[cur.length - 1] - A[1]) * uy > -(inA ? inA.L : 0) - 4)) cur.length -= 2;
        if (inA) cur.push(inA.q[0], inA.q[1]);
        cur.push(A[0], A[1]);
        pieces.push({ pts: cur, bridge: false });
        pieces.push({ pts: [A[0], A[1], B[0], B[1]], bridge: true });
        cur = outB ? [B[0], B[1], outB.q[0], outB.q[1]] : [B[0], B[1]];
        skipUntil = [X.x, X.y, reachB + 8, B[0], B[1], ux, uy, outB ? outB.L : 0];
      }
      if (skipUntil && (Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] || skipUntil.length > 3 && Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] + 60 && (bx - skipUntil[3]) * skipUntil[5] + (by - skipUntil[4]) * skipUntil[6] < skipUntil[7] + 4) && i < raw.length - 2) continue;
      cur.push(bx, by);
    }
    pieces.push({ pts: cur, bridge: false });
    const out: any[] = [];
    for (const pc of pieces) {
      if (pc.bridge || pc.pts.length < 4) {
        out.push(pc);
        continue;
      }
      const P2 = pc.pts, dense = [P2[0], P2[1]];
      for (let i2 = 2; i2 < P2.length; i2 += 2) {
        const L = Math.hypot(P2[i2] - P2[i2 - 2], P2[i2 + 1] - P2[i2 - 1]), st = Math.max(1, Math.ceil(L / 3));
        for (let k = 1; k <= st; k++) dense.push(P2[i2 - 2] + (P2[i2] - P2[i2 - 2]) * k / st, P2[i2 - 1] + (P2[i2 + 1] - P2[i2 - 1]) * k / st);
      }
      const m = dense.length / 2, wetA = new Uint8Array(m);
      for (let i2 = 0; i2 < m; i2++) wetA[i2] = site.wet(dense[i2 * 2], dense[i2 * 2 + 1], 1.5) ? 1 : 0;
      if (!wetA.some((v: any) : any => v)) {
        out.push(pc);
        continue;
      }
      let run = [dense[0], dense[1]], i = 1, keepIdx: any[] = [];
      void keepIdx;
      while (i < m) {
        if (!wetA[i]) {
          run.push(dense[i * 2], dense[i * 2 + 1]);
          i++;
          continue;
        }
        let j = i;
        while (j < m && wetA[j]) j++;
        if (j >= m || i === 0) return null;
        const a0 = i - 1, b0 = j, len = Math.hypot(dense[b0 * 2] - dense[a0 * 2], dense[b0 * 2 + 1] - dense[a0 * 2 + 1]);
        if (len > p.maxBridgeSpan) return null;
        if (!bridgeAvoidsOpenWater(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1])) {
          const bypass = dryPocketBypass(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]);
          if (!bypass) return null;
          if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
          out.push({ pts: bypass, bridge: false });
          run = [dense[b0 * 2], dense[b0 * 2 + 1]];
          i = j + 1;
          continue;
        }
        if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
        out.push({ pts: [dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]], bridge: true });
        proposed.push({ a: [dense[a0 * 2], dense[a0 * 2 + 1]], b: [dense[b0 * 2], dense[b0 * 2 + 1]], x: (dense[a0 * 2] + dense[b0 * 2]) / 2, y: (dense[a0 * 2 + 1] + dense[b0 * 2 + 1]) / 2, w: len });
        run = [dense[b0 * 2], dense[b0 * 2 + 1]];
        i = j + 1;
      }
      if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
    }
    bridges.push(...proposed);
    return out.filter((pc: any) : any => pc.pts.length >= 4);
  }
  function smoothPiece(site: FineTownSite, pts: number[], cell: number, beds: RockBed[], margin:number) {
    const s = douglas(pts, cell * 0.55);
    const c = chaikin(s, 2, (x, y) => !site.wet(x, y, 3));
    for (let i = 2; i < c.length; i += 2) if ((beds.length && !wonderClear(beds,c[i-2],c[i-1],c[i],c[i+1],margin)) || !site.segDry(c[i - 2], c[i - 1], c[i], c[i + 1], 1.5, 3) || !bridgeAvoidsOpenWater(site, c[i - 2], c[i - 1], c[i], c[i + 1])) return pts;
    return c;
  }
  function terrainImage(site: any, p: any, urban: any, _input: any) : any{
    const W2 = 720, H = 720, px = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
    const { low: base, mid: deep } = landscapeArt(site.landscape);
    const nz = noise2(hash32(p.seed, "img"));
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < site.elev.length; k++) if (site.land[k] > 0) {
      lo = Math.min(lo, site.elev[k]);
      hi = Math.max(hi, site.elev[k]);
    }
    const rng2 = Math.max(30, hi - lo);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
      const lv = site.bil(site.land, x, y);
      if (lv <= 0) {
        const sd2 = Math.min(1, -lv / 60);
        px[o] = 104 - 22 * sd2;
        px[o + 1] = 146 - 18 * sd2;
        px[o + 2] = 164 - 10 * sd2;
        px[o + 3] = 255;
        continue;
      }
      const e = site.elevAt(x, y), gx = (site.elevAt(x + s, y) - site.elevAt(x - s, y)) / (2 * s), gy = (site.elevAt(x, y + s) - site.elevAt(x, y - s)) / (2 * s);
      const k3 = 3.2, nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1), shade = (nxv * -0.6 + nyv * -0.6 + 0.53) / nl;
      const t = Math.max(0, Math.min(1, (e - lo) / rng2)), nv = fbm(nz, x / 260, y / 260, 3) * 0.5 + nz(x / 45, y / 45) * 0.15;
      let r = base[0] + (deep[0] - base[0]) * (0.35 + nv), g = base[1] + (deep[1] - base[1]) * (0.35 + nv), b = base[2] + (deep[2] - base[2]) * (0.35 + nv);
      r += t * 14;
      g += t * 6;
      b += t * 4;
      const sl = Math.hypot(gx, gy);
      if (sl > 0.12) {
        const f = Math.min(1, (sl - 0.12) / 0.25);
        r -= 18 * f;
        g -= 10 * f;
        b -= 14 * f;
      }
      const sd = site.bil(site.shoreD, x, y), rd = site.bil(site.riverD, x, y);
      const bank = Math.min(sd, rd);
      if (bank < 14) {
        const f = 1 - bank / 14;
        r += (222 - r) * f * 0.7;
        g += (208 - g) * f * 0.7;
        b += (160 - b) * f * 0.7;
      } else if (rd < p.floodBand + 20 && sl < 0.04) {
        const f = 1 - (rd - 14) / (p.floodBand + 6);
        if (f > 0) {
          r -= 14 * f;
          g += 4 * f;
          b += 6 * f;
        }
      }
      const u = site.bil(urban, x, y);
      if (u > 0.3) {
        const f = Math.min(1, (u - 0.3) * 1.6) * 0.45;
        r += (206 - r) * f;
        g += (194 - g) * f;
        b += (150 - b) * f;
      }
      const sh = 0.72 + 0.5 * shade;
      px[o] = r * sh;
      px[o + 1] = g * sh;
      px[o + 2] = b * sh;
      px[o + 3] = 255;
    }
    return { w: W2, h: H, px };
  }
  function contourLines(site: InstanceType<typeof Site>) {
    const n = site.n;
    const elev = site.townHills ? Float32Array.from(site.elev, (_, k) =>
      site.groundAt(site.X(k % n), site.Y(Math.floor(k / n)))) : site.elev;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < elev.length; k++) if (site.land[k] > 0) {
      lo = Math.min(lo, elev[k]);
      hi = Math.max(hi, elev[k]);
    }
    if (!isFinite(lo) || hi - lo < 2) return [];
    const steps2 = [1, 2, 5, 10, 20, 25, 50, 100];
    const iv = steps2.find((v) => (hi - lo) / v <= (site.fine?.realm?.frost ? 7 : site.fine?.realm ? 13 : 28)) || 100;
    const out: any[] = [];
    for (let L = Math.ceil(lo / iv) * iv; L < hi; L += iv) {
      for (const line of marching(elev, n, L)) {
        let cur: any[] = [];
        const flush = () : any => {
          if (cur.length >= 6) out.push({ level: L, major: Math.round(L / iv) % 5 === 0, pts: Float32Array.from(chaikin(cur, 1)) });
          cur = [];
        };
        for (let i = 0; i < line.length; i += 2) {
          const x = site.X(0) + line[i] * site.cell, y = site.Y(0) + line[i + 1] * site.cell;
          if (site.wet(x, y)) {
            flush();
            continue;
          }
          cur.push(x, y);
        }
        flush();
      }
    }
    return out;
  }
  function waterRings(site: any) : any{
    const n = site.n, r = 2 * n - 1, m = r + 2, h = site.cell / 2, F = new Float32Array(m * m).fill(-1);
    for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) F[(j + 1) * m + i + 1] = -site.bil(site.land, site.X(0) + i * h, site.Y(0) + j * h);
    const out: any[] = [];
    for (const ring of marching(F, m, 0)) {
      const pts: any[] = [];
      for (let i = 0; i < ring.length - 2; i += 2) pts.push(site.X(0) + (ring[i] - 1) * h, site.Y(0) + (ring[i + 1] - 1) * h);
      if (pts.length < 6) continue;
      const k = site.idx(pts[0], pts[1]);
      out.push({ kind: k >= 0 ? site.kind[k] || 1 : 1, pts: Float32Array.from(pts) });
    }
    void segX;
    void chaikinClosed;
    return out;
  }
  // 从熔沟刻蚀使用的同一个有符号断层场取零线。碎屑沿坡脚聚集，河滩与溪床留白。
  function basaltDetails(site: any, fault: any, seed: any) : any{
    const { nf, cf, dem, realm, wd, cd }=site.fine;
    const { zone, power, seam }=realm, half=site.half;
    const veins: any[]=[], hot: any[]=[], chips: any[]=[], ribs: any[]=[], rnd=rng(seed), noise=noise2(seed);
    for (const line of marching(fault,nf,0)) {
      let ax: any, ay: any;
      for (let i=0;i<line.length;i+=2) {
        const u=line[i],v=line[i+1],k=Math.round(v)*nf+Math.round(u);
        if (zone[k]!==2 || power[k]<68 || seam[k]<70 || wd[k]<34 || cd[k]<22) {
          ax=undefined;
          continue;
        }
        const x=u*cf-half+(rnd()-.5)*2.8, y=v*cf-half+(rnd()-.5)*2.8;
        if (ax!==undefined) {
          veins.push(ax,ay,x,y);
          if (noise(x/42,y/47)+.35*rnd()>-.23) hot.push(ax,ay,x,y);
          if (rnd()<.095) {
            const tx=x-ax,ty=y-ay,side=rnd()<.5?-1:1;
            const r=(7+13*rnd())/Math.max(1,Math.hypot(tx,ty));
            const mx=x+(.5*tx-side*ty)*r*.45,my=y+(.5*ty+side*tx)*r*.45;
            ribs.push(x,y,mx,my,mx,my,mx+tx*r*.52,my+ty*r*.52);
          }
        }
        ax=x;ay=y;
      }
    }
    const spacing=Math.max(13,half/154);
    for(let y=-half+18;y<half-18;y+=spacing) for(let x=-half+18;x<half-18;x+=spacing) {
      const u=x+(rnd()-.5)*spacing,v=y+(rnd()-.5)*spacing;
      const i=clamp(Math.round((u+half)/cf),1,nf-2),j=clamp(Math.round((v+half)/cf),1,nf-2),k=j*nf+i;
      if(zone[k]!==2 || power[k]<69 || wd[k]<16 || cd[k]<12) continue;
      const dx=dem[k+1]-dem[k-1],dy=dem[k+nf]-dem[k-nf];
      const fall=Math.hypot(dx,dy)/(2*cf), belt=noise(u/107,v/126)+.5*noise(u/47+16,v/59);
      if(rnd()>.21+.34*belt+.52*seam[k]/255+fall) continue;
      const angle=Math.atan2(dx,-dy)+(rnd()-.5)*.92;
      const r=Math.min(8,1.3+5.2*rnd()**2+fall*8);
      chips.push(u,v,r,angle);
      if(rnd()<.47) {
        const tx=Math.cos(angle),ty=Math.sin(angle), L=3+r;
        chips.push(u-tx*L+ty*3,v-ty*L-tx*3,r*.41,angle+.35);
        chips.push(u+tx*L+ty*2,v+ty*L-tx*2,r*.27,angle-.21);
      }
    }
    return {veins:Float32Array.from(veins),hot:Float32Array.from(hot),ribs:Float32Array.from(ribs),chips:Float32Array.from(chips)};
  }
  // 由实际地脊、裂谷、冰缝、湿土和坡向决定地表材质。
  const magicRock = [
    null, null,
    [[159,100,70],[63,53,53],[198,78,30]],
    [[220,238,241],[132,178,201],[52,112,149]],
    [[165,156,173],[101,92,142],[204,211,251]],
    [[98,151,106],[47,97,82],[145,182,116]],
    [[145,128,148],[83,72,105],[37,23,63]],
    [[135,145,104],[74,97,91],[114,86,128]],
    [[192,182,159],[123,128,127],[95,99,103]],
    [[148,170,150],[72,103,97],[67,116,91]],  // 雾海山脉
    [[223,184,122],[162,115,75],[174,129,81]], // 吞雨沙海
    [[167,187,112],[90,131,76],[127,163,91]],  // 长春谷地
    [[159,162,115],[99,113,96],[85,86,104]]   // 雷鸣高原
  ] as const;
  function frostSoil(c: any,realm: any,k: any,sl: any,noise: any,grit: any) : any{
    const g=realm.frost, ice=g.ice[k]/255, dust=g.moraine[k]/255;
    const blue=g.blue[k]/255, crack=realm.seam[k]/255;
    const rock=lfStep(.29,1.12,sl+.15*noise+.15*grit);
    const mix=lfStep(0,.58,realm.power[k]/255);
    const debris=clamp(dust*(.82+.47*grit),0,.98);
    const grain=grit*(5+9*rock+12*debris)+noise*13;
    const tone=(cliff: any,snow: any,exposed: any,silt: any,depth: any): any =>{
      const base=mixNumber(snow,cliff,rock);
      const stream=mixNumber(snow,exposed,blue)-depth*crack;
      return mixNumber(base,mixNumber(stream,silt,debris),ice)+grain;
    };
    c[0]=mixNumber(c[0],tone(119,217,97,112,82),mix);
    c[1]=mixNumber(c[1],tone(128,231,180,117,66),mix);
    c[2]=mixNumber(c[2],tone(135,236,196,118,45),mix);
  }
  function realmSoil(c: any,realm: any,k: any,sl: any,nv: any,grain: any) : any{
    const z = realm.zone[k], h = realm.power[k]/255;
    if (z<2 || !h) return;
    const cut = realm.seam[k]/255, [high,low,line] = magicRock[z]!;
    const dark = clamp(.29+.95*sl-.95*nv+.19*grain+.42*cut,0,1);
    const crack = z === 2 ? cut**3 * (.46+.19*grain) :
      z === 4 ? cut**2 : z === 3 ? cut**1.7 : cut;
    const mix = lfStep(0,.72,h)*.93, grainLight=grain*7+nv*16;
    for (let q=0;q<3;q++) {
      const base = mixNumber(high[q],low[q],dark);
      const edge = line[q];
      c[q] = mixNumber(c[q],mixNumber(base,edge,crack)+grainLight,mix);
    }
  }
  function realmSea(px: any,o: any,realm: any,k: any,x: any,y: any,half: any,storm: any,noise: any) : any{
    const dx=x-(storm?0:realm.eyeX),dy=y-(storm?0:realm.eyeY);
    const r=Math.hypot(dx,dy)/half, spray=noise(x/49,y/55), chop=noise(x/12,y/13);
    const h=storm?1:Math.max(realm.power[k]/255,1-lfStep(.01,.41,r));
    const wind=storm ? noise(x/271+3,y/233-2) : 0;
    const ring=storm ? Math.sin(28*Math.log1p(2.5*r)+Math.atan2(y,x)*4+1.65*wind+.45*spray)*(.8+.31*wind) : realm.seam[k]/255;
    const eye=lfStep(storm?.18:.05,storm?.51:.46,r);
    const foam=lfStep(.48,1.05,ring+.19*spray+.32*chop)*eye*(storm?.8:1);
    const deep=storm?[76,136,155]:[13,36,65];
    const surf=[81,151,175], white=[230,248,247];
    for (let q=0;q<3;q++) {
      const sea=mixNumber(deep[q],surf[q],eye*(.55+.21*ring+.13*spray));
      px[o+q]=mixNumber(px[o+q],mixNumber(sea,white[q],foam),h);
    }
  }
  // 地形底图预处理（JS 兜底）：Eo/Dw 采样 + 两遍盒模糊，并留存 demS/depthS 供绘制循环读。
  function terrainPrepJs(site: any, input: any, _nf: any, W2: any, H: any, half: any, s: any) : any{
    const fz = site.fine, dem = fz.dem, depth = fz.depth;
    const G = (x: any, y: any) : any => site.fbil(dem, x, y);
    const Eo = new Float32Array(W2 * H), demS = new Float64Array(W2 * H), depthS = new Float64Array(W2 * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y), g = G(x, y), idx = j * W2 + i;
      demS[idx] = g;
      depthS[idx] = dp;
      Eo[idx] = dp > 0 ? g + dp : g;
    }
    const rad = Math.max(1, Math.round((input._siteStyle ? 4 : 14) / s));
    const boxB = (A: any, r: any) : any => {
      const T2 = new Float32Array(A.length);
      for (let j = 0; j < H; j++) {
        let acc = 0;
        const row = j * W2;
        for (let i = -r; i <= r; i++) acc += A[row + Math.min(W2 - 1, Math.max(0, i))];
        for (let i = 0; i < W2; i++) {
          T2[row + i] = acc / (2 * r + 1);
          acc += A[row + Math.min(W2 - 1, i + r + 1)] - A[row + Math.max(0, i - r)];
        }
      }
      const O = new Float32Array(A.length);
      for (let i = 0; i < W2; i++) {
        let acc = 0;
        for (let j = -r; j <= r; j++) acc += T2[Math.min(H - 1, Math.max(0, j)) * W2 + i];
        for (let j = 0; j < H; j++) {
          O[j * W2 + i] = acc / (2 * r + 1);
          acc += T2[Math.min(H - 1, j + r + 1) * W2 + i] - T2[Math.max(0, j - r) * W2 + i];
        }
      }
      return O;
    };
    const Es = boxB(boxB(Eo, rad), rad);
    // 海与大湖的水色按平滑后的水深与离岸距离渐变；河口附近河水与海水互相过渡
    const radW = Math.max(1, Math.round(38 / s)), Dw = new Float32Array(W2 * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y);
      Dw[j * W2 + i] = dp > 0 ? Math.min(14, dp) : 0;
    }
    const Ds = boxB(boxB(Dw, radW), radW);
    return { Es, Ds, demS, depthS };
  }
  // 地形底图预处理（Rust img_* 内核）：采样与盒模糊整表进出，绘制循环不变、读 demS/depthS。
  let terrainPrepKernel: any;
  function bindTerrainPrep(instance: any) : any{
    const exterrainPrepKernel = instance && instance.exports;
    // 模块加载成功但导出版本不对齐时走 JS 兜底，避免后续调用缺失函数直接报错。
    if (!exterrainPrepKernel || !exterrainPrepKernel.memory || ['img_buffer','img_prepare','img_run'].some(n => typeof exterrainPrepKernel[n] !== 'function')) { bindTerrainPrepFallback(); return; }
    terrainPrepKernel = exterrainPrepKernel;
    registerWasmTrapTown(exterrainPrepKernel, () => { if (terrainPrepKernel === exterrainPrepKernel) bindTerrainPrepFallback(); });
  }
  function bindTerrainPrepFallback() {
    terrainPrepKernel = null;
  }
  function terrainPrep(site: { fine: { dem: Float32Array; depth: Float32Array; cf: number } }, input: { _siteStyle?: unknown }, nf: number, W2: number, H: number, half: number, s: number) {
    const fz = site.fine;
    const isF32 = (a: unknown): a is Float32Array => Object.prototype.toString.call(a) === '[object Float32Array]';
    if (terrainPrepKernel && typeof terrainPrepKernel.img_prepare === 'function'
      && Number.isInteger(nf) && nf >= 2 && Number.isInteger(W2) && W2 > 0 && W2 <= 0x7fffffff
      && Number.isInteger(H) && H > 0 && H <= 0x7fffffff && Number.isFinite(s) && s > 0
      && fz && Number.isFinite(fz.cf) && fz.cf > 0
      && isF32(fz.dem) && isF32(fz.depth)
      && fz.dem.length === nf * nf && fz.depth.length === nf * nf) {
      const rad = Math.max(1, Math.round((input?._siteStyle ? 4 : 14) / s));
      const radW = Math.max(1, Math.round(38 / s));
      if (rad <= 0x3ffffffe && radW <= 0x3ffffffe) {
        const kernel = terrainPrepKernel;
        const { memory, img_prepare, img_buffer, img_run } = kernel;
        try {
        if (img_prepare(nf, W2 * H)) {
          let buffer = memory.buffer;
          new Float32Array(buffer, img_buffer(0) >>> 0, nf * nf).set(fz.dem);
          new Float32Array(buffer, img_buffer(1) >>> 0, nf * nf).set(fz.depth);
          img_run(nf, fz.cf, half, W2, H, s, rad, radW);
          buffer = memory.buffer;
          return {
            Es: new Float32Array(buffer, img_buffer(6) >>> 0, W2 * H).slice(),
            Ds: new Float32Array(buffer, img_buffer(7) >>> 0, W2 * H).slice(),
            demS: new Float64Array(buffer, img_buffer(8) >>> 0, W2 * H).slice(),
            depthS: new Float64Array(buffer, img_buffer(9) >>> 0, W2 * H).slice(),
          };
        }
        } catch (e) { poisonWasmTown(kernel, () => { if (terrainPrepKernel === kernel) bindTerrainPrepFallback(); }); }
      }
    }
    return terrainPrepJs(site, input, nf, W2, H, half, s);
  }
  function terrainImageFine(site: any, p: any, input: any, cover: any, builtDistance?: (x:number,y:number)=>number) {
    const fz = site.fine, nf = fz.nf, W2 = Math.min(nf, 1150), H = W2, px = new Uint8ClampedArray(W2 * H * 4), sh2 = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
    const cl = input.climate, { low, mid, high, forest, garden: garden4, dry: dry3 } = landscapeArt(site.landscape);
    const rock = [150, 142, 130], snowC = [242, 244, 246], sand = [226, 212, 168], meadow = garden4;
    const nz = noise2(hash32(p.seed, "img"));
    const coverTint = [null, null, garden4, forest, garden4, [128, 160, 128], rock, null, dry3, sand];
    const islandSea = site.landscape.archipelago;
    const warmSea = cl.tempC > 18;
    // 用同一条测深色带连接河口、浅滩与航道，外海不叠加高频白纹。
    const shelf = warmSea ? [60, 165, 173] : cl.tempC < 4 ? [91, 143, 165] : [71, 155, 171];
    const dem = fz.dem, depth = fz.depth;
    const rift=fz.realm && siteRift(input);
    const realm=fz.realm, storm=input.city.naturalSite?.proto==="magic-storm";
    const shelfW = Math.max(120, Math.min(420, half * 0.07));
    const seaShallow = warmSea ? [158, 211, 186] : cl.tempC < 4 ? [153, 190, 199] : [143, 199, 188];
    const seaDeep = cl.tempC < 4 ? [59, 100, 138] : [51, 111, 150];
    const seaInk = (q:number,t:number):number => t < .45 ?
      mixNumber(seaShallow[q], shelf[q], smooth01(t / .45)) :
      mixNumber(shelf[q], seaDeep[q], smooth01((t - .45) / .55));
    const lakeShallow = [148, 182, 170], lakeDeep = [90, 134, 156];
    const seaM = new Uint8Array(nf * nf);
    let anySea = false;
    for (let k = 0; k < seaM.length; k++) if (depth[k] > 0 && (fz.kind[k] === 1 || fz.kind[k] === 2)) {
      seaM[k] = 1;
      anySea = true;
    }
    const seaDist = anySea ? lfDist(seaM, nf, nf, fz.cf) : null;
    const beachN = noise2(hash32(p.seed, "beach-width"));
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < dem.length; k += 3) if (depth[k] < 0) {
      lo = Math.min(lo, dem[k]);
      hi = Math.max(hi, dem[k]);
    }
    const span = Math.max(40, hi - lo), tspan = Math.max(300, hi - lo), snowLine = cl.snowLineM, tree2 = snowLine - 700;
    const { Es, Ds, demS, depthS } = terrainPrep(site, input, nf, W2, H, half, s);
    let riverDist: Float32Array|null = null;
    if (anySea) {
      const rm = new Uint8Array(nf * nf);
      let anyRiver = false;
      for (let k = 0; k < rm.length; k++) if (depth[k] > 0 && fz.kind[k] === 3) {
        rm[k] = 1;
        anyRiver = true;
      }
      if (anyRiver) riverDist = lfDist(rm, nf, nf, fz.cf);
    }
    const smooth01 = (t: number): number => {
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return t * t * (3 - 2 * t);
    };
    const k3 = 2.1 - 1.3 * Math.min(1, span / 450);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
      const e = demS[j * W2 + i], dp = depthS[j * W2 + i];
      const i0 = Math.max(0, i - 1), i1 = Math.min(W2 - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(H - 1, j + 1);
      const gx = (Es[j * W2 + i1] - Es[j * W2 + i0]) / ((i1 - i0) * s), gy = (Es[j1 * W2 + i] - Es[j0 * W2 + i]) / ((j1 - j0) * s);
      const sl = Math.hypot(gx, gy), nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1);
      let shade = Math.max(0.08, Math.min(1, (nxv * -0.6 + nyv * -0.62 + 0.52) / nl));
      if (dp <= 0) {
        const wdv = site.fbil(fz.wd, x, y);
        if (wdv < 70) shade = 0.62 + (shade - 0.62) * Math.max(0.15, wdv / 70);
      }
      if (dp > 0) {
        const wetKind = fz.kind[Math.round((y + half) / fz.cf) * nf + Math.round((x + half) / fz.cf)];
        if (wetKind === 4) {
          const t2 = Math.min(1, dp / 0.75);
          const submergence = t2 * t2 * (3 - 2 * t2);
          px[o] = 143 - 40 * submergence;
          px[o + 1] = 165 - 16 * submergence;
          px[o + 2] = 144 + 27 * submergence;
        } else if (fz.spring && site.fbil(fz.spring,x,y)>125) {
          // 薄水透出浅色矿物，唯有出水口深蓝见底。
          const drift=nz(x/27,y/21)+.38*nz(x/7,y/8), deep=lfStep(2.8,13,dp);
          const aqua=lfStep(0,3.4,dp+.36*drift),fall=lfStep(.055,.37,sl);
          const light=drift*13+fall*39;
          px[o]=171-106*aqua-37*deep+light;
          px[o+1]=224-47*aqua-105*deep+light;
          px[o+2]=209-29*aqua-55*deep+light;
        } else if (input._siteStyle?.proto==="nat-reef" && wetKind===1) {
          const pale=1-lfStep(.6,9,dp), shelf=1-lfStep(10,45,dp), fleck=nz(x/24,y/28);
          const shallow=[100+fleck*7,170+fleck*5,162+fleck*4];
          for(let j=0;j<3;j++)px[o+j]=mixNumber(mixNumber(seaDeep[j],shallow[j],shelf),[198,210,179][j],pale*.85);
        } else if (islandSea && wetKind === 1) {
          const shoreDistance = Math.min(1, -site.fbil(fz.wd, x, y) / 95);
          const t2 = Math.sqrt(Math.min(1, dp / 9) * Math.max(0, shoreDistance));
          for (let q = 0; q < 3; q++) px[o+q] = seaInk(q,t2);
        } else if (wetKind === 1 || wetKind === 2) {
          const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
          const grain = (nz(x / 90, y / 90) - 0.5) * 0.05;
          const t2 = Math.max(0, Math.min(1, Math.pow(off, 0.8) * (0.5 + 0.5 * deep) + grain));
          for (let q = 0; q < 3; q++) px[o+q] = wetKind===1 ? seaInk(q,t2) : mixNumber(lakeShallow[q],lakeDeep[q],t2);
          if (riverDist && wetKind === 1) {
            const plume = Math.pow(1 - smooth01(site.fbil(riverDist, x, y) / 260), 2) * 0.55;
            if (plume > 0.01) {
              const rc = [122, 158, 168];
              for (let q = 0; q < 3; q++) px[o + q] += (rc[q] - px[o + q]) * plume;
            }
          }
        } else {
          const f = Math.min(1, dp / 6);
          px[o] = 116 - 16 * f;
          px[o + 1] = 156 - 12 * f;
          px[o + 2] = 172 - 6 * f;
          if (seaDist) {
            // 河口段：河水颜色渐渐并入海水（含河水冲出的浑水舌），不留直线接缝
            const m = 1 - smooth01(site.fbil(seaDist, x, y) / 240);
            if (m > 0.01) {
              const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
              const t3 = Math.pow(off, 0.8) * (0.5 + 0.5 * deep), rc = [122, 158, 168];
              for (let q = 0; q < 3; q++) {
                const sc3 = seaInk(q,t3), mix = sc3 + (rc[q] - sc3) * 0.55;
                px[o + q] += (mix - px[o + q]) * m;
              }
            }
          }
        }
        if (fz.strata) {
          const strata:WonderStrata=fz.strata;
          LandmarkTerrain.color(px,o,strata.id,true,site.fbil(strata.weight,x,y),
            site.fbil(strata.tint,x,y),4*nz(x/23,y/21));
        }
        if (fz.mineral) {
          const gold=site.fbil(fz.mineral,x,y)/255;
          px[o]+=gold*48;px[o+1]+=gold*37;px[o+2]-=gold*12;
        }
        if (wetKind===1 && (realm || storm)) {
          const k=Math.round((y+half)/fz.cf)*nf+Math.round((x+half)/fz.cf);
          if (storm || realm.zone[k]===1) realmSea(px,o,realm,k,x,y,half,storm,nz);
        }
        px[o + 3] = 255;
        continue;
      }
      const t = Math.max(0, Math.min(1, (e - lo) / tspan)), nv = fbm(nz, x / 300, y / 300, 3) * 0.35 + nz(x / 60, y / 60) * 0.1;
      let c = t < 0.5 ? low.map((v: any, q: any) : any => v + (mid[q] - v) * t * 2) : mid.map((v: any, q: any) : any => v + (high[q] - v) * (t - 0.5) * 2);
      c = c.map((v: any) : any => v * (1 + nv * 0.18));
      const above = -dp;
      if (dp > -900 && above < 2.6) {
        const f = (1 - above / 2.6) * 0.55;
        c = c.map((v: any, q: any) : any => v + (meadow[q] - v) * f);
      }
      if (dp > -900 && above < 0.55 && site.fbil(fz.wd, x, y) < Math.max(14, fz.cf * 3)) {
        const f = 1 - above / 0.55;
        c = c.map((v: any, q: any) : any => v + (sand[q] - v) * f * 0.9);
      }
      if (seaDist) {
        const sdv = site.fbil(seaDist, x, y);
        if (sdv < 90) {
          const flatS = Math.max(0, 1 - sl / 0.22), bw = (8 + 34 * flatS) * (0.65 + 0.55 * (0.5 + 0.5 * beachN(x / 380, y / 380)));
          if (sdv < bw && above < 3.2) {
            const f = Math.min(1, (bw - sdv) / (bw * 0.45)) * (flatS > 0.2 ? 0.92 : 0.5);
            c = c.map((v: any, q: any) : any => v + (sand[q] - v) * f);
          }
          if (sl > 0.16 && sdv < 10 + 14 * Math.min(1, sl)) {
            const f = Math.min(0.75, (sl - 0.16) * 2.2) * (1 - sdv / (10 + 14 * Math.min(1, sl)));
            c = c.map((v: any, q: any) : any => v + (rock[q] - v) * f);
          }
        }
      }
      if (fz.rd) {
        // 大河两岸：贴水一道砂砾滩，宽窄随河宽与地势起伏，缓岸处更宽（像凸岸的边滩）
        const rdv = site.fbil(fz.rd, x, y);
        if (rdv > 0 && rdv < 26) {
          const rw = site.riverWidthAt ? site.riverWidthAt(x, y) : 0;
          if (rw > 22) {
            const flatR = Math.max(0, 1 - sl / 0.18), bw = Math.min(22, 3 + rw * 0.06) * (0.55 + 0.6 * flatR) * (0.7 + 0.6 * (0.5 + 0.5 * beachN(x / 160 + 5.1, y / 160)));
            if (rdv < bw) {
              const f = Math.pow(1 - rdv / bw, 0.7) * 0.62;
              c = c.map((v: any, q: any) : any => v + (sand[q] - 6 - v) * f);
            }
          }
        }
      }
      if (sl > 0.6) {
        const f = Math.min(1, (sl - 0.6) / 0.4) * 0.6;
        c = c.map((v: any, q: any) : any => v + (rock[q] - v) * f);
      }
      if (e > tree2) {
        const f = Math.min(1, (e - tree2) / 500) * 0.6;
        c = c.map((v: any, q: any) : any => v + (rock[q] - v) * f);
      }
      if (cover) {
        const jx = x + cover.c * 0.7 * nz(x / 46 + 3.3, y / 46), jy = y + cover.c * 0.7 * nz(x / 46, y / 46 - 7.1);
        const fx = (jx + half) / cover.c, fy = (jy + half) / cover.c, ci = Math.floor(fx), cj = Math.floor(fy), tx = fx - ci, ty = fy - cj;
        let tr = 0, tg = 0, tb = 0, tw = 0;
        for (let q = 0; q < 4; q++) {
          const ii = ci + (q & 1), jj = cj + (q >> 1);
          if (ii < 0 || jj < 0 || ii >= cover.n || jj >= cover.n) continue;
          const cv = cover.v[jj * cover.n + ii], tint = coverTint[cv];
          if (!tint) continue;
          const wq = (q & 1 ? tx : 1 - tx) * (q >> 1 ? ty : 1 - ty) * (cv === 6 ? 0.5 : 0.45);
          tr += tint[0] * wq;
          tg += tint[1] * wq;
          tb += tint[2] * wq;
          tw += wq;
        }
        if (tw > 0) c = [c[0] * (1 - tw) + tr, c[1] * (1 - tw) + tg, c[2] * (1 - tw) + tb];
      }
      if(input.city.naturalSite && (e>snowLine-60 || site.landscape.cover==="ice")){
        const high=site.landscape.cover==="ice"?1:lfStep(-60,60,e-snowLine);
        const powder=high*(1-.74*lfStep(.32,1.35,sl));
        c=c.map((v: any,i: any): any =>mixNumber(v,snowC[i],powder));
      }else if ((e > snowLine || site.landscape.cover === "ice") && sl < 0.9) c = snowC.slice();
      // 专属地理奇观地质垂直带谱着色（火山玄武岩+熔岩口 / 世界高峰冰川雪顶 / 方山与峡谷沉积岩地层）
      const st = input._siteStyle;
      if (fz.strata && !fz.deep) {
        const strata:WonderStrata=fz.strata;
        LandmarkTerrain.color(c,0,strata.id,false,site.fbil(strata.weight,x,y),
          site.fbil(strata.tint,x,y),strata.id==="nat-dunes" || strata.id==="magic-veil"
              ? 3*nz(x/9,y/10) : 8*nz(x/13,y/14)+3*Math.sin(.6*e));
      } else if (st) {
        if (st.proto === "nat-volcano") {
          const rel = (e-st.baseZ)/Math.max(160,st.peakZ-st.baseZ);
          const vent = site.fbil(st.vent,x,y);
          const aspect = (gx*.75+gy*.55)/Math.sqrt(.28+sl*sl);
          const grain = nz(x/11,y/12), ash = nz(x/67+2,y/83);
          const flank = lfStep(-.15,.45,rel+.16*ash+.065*grain);
          const wall = 1-lfStep(.78,1.18,vent);
          const scoria = lfStep(.53,.98,rel+.2*ash+.05*grain)*(1-wall);
          const tone = 16*ash+6*grain+17*aspect-11*lfStep(.22,.8,sl)-31*wall;
          const basalt = [121+tone+39*scoria,112+tone-9*scoria,104+tone-23*scoria];
          for(let j=0;j<3;j++) c[j] = mixNumber(c[j],basalt[j],Math.max(flank,wall));
          if (vent<.58) {
            const crack = 1-lfStep(0,.21,Math.abs(fbm(nz,x/38,y/38,3)));
            const glow = (1-lfStep(.22,.5,vent+.077*grain))*(.65+.35*crack);
            c[0] = mixNumber(c[0],254,glow);
            c[1] = mixNumber(c[1],58+113*crack,glow);
            c[2] = mixNumber(c[2],22+37*crack,glow);
            shade = Math.max(shade,.4+.56*glow);
          }
        } else if (st.proto === "nat-summit") {
          const aspect = (gx*.79+gy*.52)/Math.sqrt(.20+sl*sl);
          const grain = nz(x/9,y/11), drift = nz(x/84,y/91), detail = nz(x/35+3,y/28);
          const range = Math.max(160,st.peakZ-st.baseZ), rel = (e-st.baseZ)/range;
          const snowEdge = clamp((snowLine-st.baseZ)/range,.06,.39);
          // Snow collects on gentle, sheltered shelves. Wind-scoured ribs expose the blue-grey bedrock.
          const driftLine = rel-snowEdge+.19*drift+.092*detail+.043*grain-.10*aspect;
          const high = lfStep(-.19,.12,driftLine);
          const bare = lfStep(.55,1.46,sl-.31*aspect-.62*rel-.32*detail+.16*grain);
          const coverSnow = high*(1-.95*bare);
          const rock = [119+22*aspect,128+23*aspect,134+25*aspect];
          const snow = [215+33*aspect,229+24*aspect,235+17*aspect];
          const talus = lfStep(.07,.38,rel+.34*sl+.07*drift);
          for(let j=0;j<3;j++) {
            const stone = mixNumber(c[j],rock[j]+10*drift+7*detail,talus);
            c[j] = mixNumber(stone,snow[j],coverSnow)+grain*4;
          }
        } else if (st.proto === "nat-glacier") {
          const cs=Math.cos(st.heading),sn=Math.sin(st.heading),a=cs*x+sn*y,b=cs*y-sn*x;
          const {ice,main,fissure,moraine,flowBand,head,fall}=glacierSection(a,b,half);
          const grain=nz(x/8,y/7), drift=nz(a/71,b/59);
          const aspect=(gx*.77+gy*.48)/Math.sqrt(.22+sl*sl);
          const scree=lfStep(.17,.70,sl-aspect*.20+.24*drift);
          const rock=[220-63*scree+10*aspect,228-62*scree+8*aspect,229-60*scree+7*aspect];
          const dark=clamp((moraine-.05)*(.78+.37*drift+.36*grain),0,.94);
          const ribbon=(.5+.5*flowBand)*(.51+.49*lfStep(.09,.88,main));
          const snow=clamp(head*.87+.28*drift+.21*fall,0,1);
          const iceColor=[156-22*ribbon,201-13*ribbon,205-9*ribbon].map((v: any,i: any): any =>mixNumber(v,[227,237,235][i],snow)-[81,64,44][i]*fissure);
          c=rock.map((v: any,i: any): any =>mixNumber(v,mixNumber(iceColor[i],[103,111,105][i],dark),ice)+4*grain+3*drift);
        } else if (st.proto === "nat-oasis") {
          const near = 1-lfStep(7,150+36*nz(x/96,y/110),site.fbil(fz.wd,x,y));
          c = c.map((v: any,i: any): any =>mixNumber(v,[93,137,79][i],near*.75));
        } else if (st.proto === "work-plank-road" || st.proto === "nat-waterfall") {
          const rockMix = st.proto === "nat-waterfall"
            ? lfStep(.24,.87,sl) * (.48 + .16*nz(x/84,y/78) + .24*(1-lfStep(20,185,site.fbil(fz.wd,x,y))))
            : lfStep(.19,.73,sl)*.86;
          const strata = 3*Math.sin(e*.064 + 2*nz(x/92,y/101));
          c = c.map((v: any,i: any): any =>mixNumber(v,[119+strata,113+strata,98+strata][i],rockMix));
        } else if (st.proto === "nat-mesa") {
          const grain = nz(x/12,y/11), soil = nz(x/77,y/61), rel = e-st.baseZ;
          const aspect = (gx*.8+gy*.56)/Math.sqrt(.24+sl*sl);
          const layer = rel+9*soil+1.7*grain;
          const beds = 9*Math.sin(layer*.089)+4*Math.sin(layer*.25)+6*grain;
          const wall = lfStep(.24,.86,sl);
          const tint = 30*aspect+11*soil;
          const scrub = lfStep(.08,.61,nz(x/147,y/116)+.45*nz(x/48,y/44)+.22*grain);
          const cap = [211-43*scrub,178-14*scrub,128-21*scrub];
          const cliff = [164+beds,105+beds*.82,75+beds*.61];
          const coverRock = Math.max(wall*.97,lfStep(.12,.55,rel/(st.topZ-st.baseZ))*.93);
          for(let j=0;j<3;j++) c[j] = mixNumber(c[j],mixNumber(cap[j],cliff[j],wall)+tint+4*grain,coverRock);
        } else if (st.proto === "nat-canyon" || st.proto === "nat-rift") {
          const band = 0.5 + 0.5 * Math.sin(e * 0.14 + fbm(nz, x / 160, y / 160, 2) * 2.2);
          const cliffTint = [164 + 14 * band, 128 + 10 * band, 98 + 8 * band];
          const talus = lfStep(.04,.4,sl+.16*nz(x/209,y/181));
          const cliffMix = (site.landscape.cover==="ice"?.21:.63)*talus;
          const wash = lfStep(20,220,site.fbil(fz.wd,x,y))*(1-talus)*lfStep(-.75,.11,nz(x/341,y/274));
          const dust = 11*nz(x/106,y/89)+6*nz(x/28,y/32);
          for(let i=0;i<3;i++)c[i]=mixNumber(c[i],[195,163,119][i]+dust,.53*wash);
          if (cliffMix > 0.01) c = c.map((v: number, q: number) => v + (cliffTint[q] - v) * cliffMix);
        }
      }
      if (realm) {
        const k=Math.round((y+half)/fz.cf)*nf+Math.round((x+half)/fz.cf);
        if (realm.zone[k]===2) {
          const ash=nz(x/36+11,y/41-7), block=nz((x+7*ash)/10,(y+8*ash)/8), grit=nz(x/4,y/4);
          const shelf=lfStep(-.12,.09,block+.38*grit+.46*ash)-.5;
          realmSoil(c,realm,k,sl,nv+.19*ash,.66*block+.44*grit+.72*shelf);
          if(input.city.naturalSite?.proto==="magic-ember"){
            const t=site.fbil(realm.seam,x,y)/255, hot=lfStep(.63,1,t+.13*ash+.09*block)*(.54+.38*ash+.16*grit);
            const char=lfStep(.24,.73,t)*(1-hot)*.61;
            c[0]=mixNumber(mixNumber(c[0],65+ash*21,char),239,hot);
            c[1]=mixNumber(mixNumber(c[1],48+ash*18,char),103,hot);
            c[2]=mixNumber(mixNumber(c[2],45+ash*13,char),38,hot);
          }
        } else if (realm.zone[k]===6 && rift) {
          realmSoil(c,realm,k,sl,nv,nz(x/14,y/13));
          const wall=rift(x,y,s);
          if(wall) {
            const bank=Math.min(site.fbil(fz.wd,x,y),site.fbil(fz.cd,x,y));
            const f=wall.mix*lfStep(6,94,bank)*lfStep(0,.52,realm.power[k]/255);
            const grit=nz(x/2.8,y/2.8)*7*(1-wall.cut);
            c[0]=mixNumber(c[0],wall.r+grit,f);
            c[1]=mixNumber(c[1],wall.g+grit,f);
            c[2]=mixNumber(c[2],wall.b+grit,f);
            shade=.56+(shade-.56)*(1-.72*f);
          }
        } else if (realm.zone[k]===3 && realm.frost) {
          shade=.56+.76*(shade-.56);
          frostSoil(c,realm,k,sl,nv,nz(x/7,y/8));
        } else if (realm.zone[k]===4 && input.city.naturalSite?.proto==="magic-crystal") {
          // 沿实际出露带刻画风化断口，坡向、石床及已算好的近景晕渲仍来自原地表。
          const seam=site.fbil(realm.seam,x,y)/255, power=site.fbil(realm.power,x,y)/255;
          const plate=nz(x/68+nv,y/50), grit=nz(x/6-1.9,y/5+2.3);
          const drift=4*plate+2*grit;
          const shear=nz((x+.4*y+drift)/32,(y-.25*x)/14);
          const split=Math.abs(shear+.25*grit+.16*plate);
          const face=lfStep(-.12,.17,shear+.13*grit);
          const crack=1-lfStep(.015,.12,split);
          const spark=lfStep(.56,.98,seam+.18*grit)*(1-lfStep(.08,.32,split));
          const shade=15*nv+12*plate+14*grit+11*face-21*crack-23*sl;
          const tint=lfStep(.04,.81,power)*.86;
          c[0]=mixNumber(c[0],150-43*seam+shade+56*spark,tint);
          c[1]=mixNumber(c[1],143-46*seam+shade+59*spark,tint);
          c[2]=mixNumber(c[2],149-19*seam+shade+75*spark,tint);
        } else if(realm.zone[k]===7 && input.city.naturalSite?.proto==="magic-miasma"){
          const cut=site.fbil(realm.seam,x,y)/255, d=nz(x/31,y/23)+.33*nz(x/11,y/14);
          const flood=lfStep(.52,.68,cut+.21*d),glint=lfStep(.82,.95,cut+.09*d);
          const light=nv*34+d*11-21*sl;
          c[0]=mixNumber(145+light,66+light+17*glint,flood);
          c[1]=mixNumber(149+light,94+light+13*glint,flood);
          c[2]=mixNumber(98+light,100+light+24*glint,flood);
        } else realmSoil(c,realm,k,sl,nv,nz(x/14,y/13));
      }
      if(fz.spring){
        const apron=site.fbil(fz.spring,x,y)/255;
        if(apron>0){
          const dist=site.fbil(fz.wd,x,y), rust=nz(x/33,y/27),grain=nz(x/6,y/6);
          const chalk=1-lfStep(3,12,dist+3*rust+2*grain);
          const vein=bell((dist-15-5*rust)/4),scree=lfStep(.08,.36,sl);
          const tint=rust*15+grain*12-32*scree+23*chalk-12*vein;
          c[0]=mixNumber(c[0],209+tint+9*vein,apron);
          c[1]=mixNumber(c[1],187+tint+15*chalk-11*vein,apron);
          c[2]=mixNumber(c[2],150+tint+36*chalk-15*vein,apron);
        }
      }
      if(fz.mineral){
        const w=site.fbil(fz.mineral,x,y)/255, grit=nz(x/12,y/13), cut=lfStep(.52,.9,w+.1*grit);
        const shine=lfStep(.88,1.05,w+grit*.23);
        const light=17*grit+58*shine;
        c[0]=mixNumber(c[0],193-67*cut+light,w);
        c[1]=mixNumber(c[1],156-68*cut+light,w);
        c[2]=mixNumber(c[2],91-35*cut+light,w);
      }
      if(input.city.refuge) {
        const h=site.warmth(x,y);
        const rock=lfStep(.06,.87,h+.28*nz(x/48+nv,y/37)+.14*nz(x/16,y/15));
        const moraine=nv*25+12*nz(x/22,y/18)+10*nz(x/5,y/5);
        c[0]=mixNumber(c[0],164+moraine,rock);
        c[1]=mixNumber(c[1],153+moraine,rock);
        c[2]=mixNumber(c[2],133+moraine,rock);
      }
      if(fz.deep) {
        const d=fz.deep, h=site.fbil(d.ridge,x,y)/255, glow=site.fbil(d.glow,x,y)/255;
        const rel=clamp((e-lo)/span,0,1), grit=nz(x/8+1,y/7);
        const a=x*d.cs+y*d.sn, b=y*d.cs-x*d.sn;
        const grain=2.7*grit+2.9*nz(a/43,b/22)+5*nv;
        if(d.cave){
          // 岩棚、台缘和谷底的明度分层，河岸的冲积带只出现在伏流水面附近。
          const terrace=.45*lfStep(.10,.15,h)+.35*lfStep(.56,.61,h)+.2*lfStep(.84,.9,h);
          const cliff=lfStep(.13,.64,sl);
          const seam=h+.024*grit+.025*nv;
          const ledge=lfStep(.35,.40,seam)*(1-lfStep(.41,.48,seam))+lfStep(.70,.74,seam)*(1-lfStep(.77,.82,seam));
          const bank=1-lfStep(9,52+nv*45,site.fbil(fz.wd,x,y));
          const joint=Math.abs(nz(a/108+nv,b/51)+.18*grit);
          const slab=(1-lfStep(.018,.104,joint))*lfStep(.19,.68,h);
          const tint=grain+10*rel-22*cliff+19*ledge+8*glow-16*slab;
          c[0]=92+tint+61*terrace+31*bank;
          c[1]=86+tint+45*terrace+28*bank;
          c[2]=89+tint+29*terrace+14*bank;
          shade=.56+.77*(shade-.56);
        } else {
          // 深槽、流沙、浅滩、青玉色礁冠各顺实际海床高度过渡；流痕沿海床主轴延伸。
          const shoal=.46*lfStep(.07,.15,h)+.36*lfStep(.39,.47,h)+.18*lfStep(.79,.86,h);
          const drift=nz(a/174+nv,b/36+nv);
          const sand=lfStep(.51,.86,h+.1*drift+.04*grit)*(1-lfStep(.14,.58,sl));
          const kelp=lfStep(.55,.84,site.fbil(d.food,x,y)/255+.10*drift-.24*h);
          const scour=lfStep(.14,.51,drift+.17*grit)*(.9-.65*shoal);
          const tint=grain+18*rel+6*glow+3*drift+6*scour;
          c[0]=37+tint+29*shoal+71*sand;
          c[1]=94+tint+54*shoal+20*sand+10*kelp;
          c[2]=128+tint+20*shoal-14*sand-12*kelp;
          shade=.56+.69*(shade-.56);
        }
        // 岩屑在墙脚堆积，贝砂沿水流拖出浅滩。复用实际街坊的距离，城外不再留整圈深槽。
        if(builtDistance) {
          const distance=builtDistance(x,y);
          if(distance<260) {
            const flow=nz(a/168+1.2,b/67-.5)+.33*nz(a/47,b/23);
            const width=(d.cave ? 85 : 143)*clamp(1+.55*flow+.32*nv,.32,1.8);
            const apron=(1-lfStep(5,width,distance))*(1-lfStep(.09,.5,sl))*(1-.63*h);
            const mottling=grain+18*flow+10*glow;
            const intensity=apron*(.64+.16*flow);
            c[0]=mixNumber(c[0],(d.cave ? 163 : 154)+mottling,intensity);
            c[1]=mixNumber(c[1],(d.cave ? 128 : 167)+mottling,intensity);
            c[2]=mixNumber(c[2],(d.cave ? 101 : 139)+mottling,intensity);
          }
        }
      }
      if (fz.deep && fz.strata) {
        const strata:WonderStrata=fz.strata;
        LandmarkTerrain.color(c,0,strata.id,false,site.fbil(strata.weight,x,y),
          site.fbil(strata.tint,x,y),4*nz(x/18,y/17)+1.4*Math.sin(.25*e));
      }
      if(fz.ancient) {
        const a=fz.ancient,h=site.fbil(a.ridge,x,y)/255,facets=nz(x/21,y/16)*16+nz(x/7,y/5)*12;
        if(a.forest) {
          const moss=site.fbil(a.forest,x,y)/255;
          c[0]=mixNumber(c[0],97+facets,.46*moss);
          c[1]=mixNumber(c[1],132+facets,.41*moss);
          c[2]=mixNumber(c[2],69+facets,.45*moss);
        }
        if(h>.03){
          const exposed=lfStep(.03,.43,h)*.86, tint=facets+38*h;
          c[0]=mixNumber(c[0],(a.forest ? 105 : 126)+tint,exposed);
          c[1]=mixNumber(c[1],(a.forest ? 77 : 122)+tint,exposed);
          c[2]=mixNumber(c[2],(a.forest ? 45 : 117)+tint,exposed);
        }
      }
      const alpine = st?.proto === "nat-summit" || st?.proto === "nat-glacier";
      const naturalScene=st?.proto?.startsWith("nat-");
      const sh = alpine ? .968+.057*shade : naturalScene ? .88+.22*shade : .79+.38*shade;
      px[o] = c[0] * sh;
      px[o + 1] = c[1] * sh;
      px[o + 2] = c[2] * sh;
      px[o + 3] = 255;
      if (naturalScene) continue; // Alpine palettes already include aspect and snow cover.
      const d = shade - 0.62;
      if (d < 0) {
        sh2[o] = 40;
        sh2[o + 1] = 34;
        sh2[o + 2] = 30;
        sh2[o + 3] = Math.min(72, -d * 170);
      } else {
        sh2[o] = 255;
        sh2[o + 1] = 250;
        sh2[o + 2] = 230;
        sh2[o + 3] = Math.min(46, d * 130);
      }
    }
    const image: any={ w: W2, h: H, px, shade: sh2 };
    if(fz.ancient?.fibers)image.buttress=fz.ancient.fibers;
    if (realm?.fault) {
      image.basalt=basaltDetails(site,realm.fault,hash32(p.seed,"basalt"));
      delete realm.fault;
    }
    return image;
  }
  /** 开阔水面（海、大湖）的离岸等距线：第一条是贴岸浪花，往外几条水线渐淡 */
  function shoreRipples(site: any, includeInland: any = false) : any{
    const fz = site.fine, nf = fz.nf, c = fz.cf, half = site.half;
    const openWater = (k: any): any => fz.depth[k] > 0 && (includeInland || fz.kind[k] === 1 || fz.kind[k] === 2);
    let open = 0;
    for (let k = 0; k < nf * nf; k += 3) if (openWater(k)) open++;
    if (open < (includeInland ? 1 : nf * nf / 3 * 0.015)) return [];
    if (includeInland && !fz.kind.includes(0)) {
      // Submerged reef rims have bathymetric lines, with no shoreline around the square frame.
      if (!fz.coast?.reefs.length) return [];
      return [7, 12, 18, 24].flatMap((level: any, d: any) : any => marching(fz.depth, nf, level)
        .filter((line: any): any => line.length >= 12)
        .map((line: any): any => ({ d, closed: Math.hypot(line[0] - line.at(-2), line[1] - line.at(-1)) < 0.1,
          pts: Float32Array.from(douglas(line.map((value: any): any => value * c - half), c * 0.33)) })));
    }
    const F = new Float32Array(nf * nf), open2 = new Uint8Array(nf * nf);
    for (let k = 0; k < nf * nf; k++) open2[k] = Number(openWater(k));
    const dOpen = lfDist(open2, nf, nf, c);
    // 河口：河水不是岸，离岸线顺着河口弯进去再收拢，不再横着把河口封住
    for (let k = 0; k < nf * nf; k++) F[k] = open2[k] || fz.depth[k] > 0 && fz.kind[k] === 3 ? -fz.wd[k] : -c;
    const openAt = (x: any, y: any) : any => {
      const i = Math.max(0, Math.min(nf - 1, Math.round(x))), j = Math.max(0, Math.min(nf - 1, Math.round(y)));
      return dOpen[j * nf + i] < c * 1.6;
    };
    const sc = Math.max(0.8, Math.min(1.9, Math.sqrt(half / 2400)));
    const levels = [includeInland ? c * 0.66 : Math.max(c * 0.7, 3.5), 15 * sc, 34 * sc, 62 * sc, 100 * sc];
    const out: any[] = [];
    levels.forEach((lv: any, d: any) : any => {
      const pieces: any[] = [];
      for (const line0 of marching(F, nf, lv)) {
        // 只保留开阔水面上的那一段：进了河道就断开，浪线沿岸拐进河口后自然收住
        let cur: any[] = [];
        for (let i = 0; i < line0.length; i += 2) {
          if (openAt(line0[i], line0[i + 1])) cur.push(line0[i], line0[i + 1]);
          else {
            if (cur.length >= 8) pieces.push(cur);
            cur = [];
          }
        }
        if (cur.length >= 8) pieces.push(cur);
      }
      for (const line of pieces) {
        if (line.length < 8) continue;
        let pts: any[] = [];
        for (let i = 0; i < line.length; i += 2) pts.push(-half + line[i] * c, -half + line[i + 1] * c);
        const closed = Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) < c * 0.5;
        let len = 0;
        for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
        if (len < Math.max(includeInland ? 17 : 40, lv * 3)) continue;
        pts = douglas(pts, c * 0.35);
        for (let pass = 0; pass < 2; pass++) {
          const q = pts.slice();
          for (let i = 2; i < pts.length - 2; i += 2) {
            q[i] = 0.5 * pts[i] + 0.25 * (pts[i - 2] + pts[i + 2]);
            q[i + 1] = 0.5 * pts[i + 1] + 0.25 * (pts[i - 1] + pts[i + 3]);
          }
          pts = q;
        }
        if (pts.length >= 4) out.push({ d, closed, pts: Float32Array.from(pts) });
      }
    });
    return out;
  }
  function waterRingsFine(site: FineTownSite) {
    const fz = site.fine, nf = fz.nf, m = nf + 2, F = new Float32Array(m * m).fill(-1), c = fz.cf, half = site.half;
    for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
      const d = fz.depth[j * nf + i];
      F[(j + 1) * m + i + 1] = d > -900 ? d : -1;
    }
    const out: { kind: number; pts: Float32Array }[] = [];
    for (const ring of marching(F, m, 0)) {
      const pts: number[] = [];
      for (let i = 0; i < ring.length - 2; i += 2) pts.push(-half + (ring[i] - 1) * c, -half + (ring[i + 1] - 1) * c);
      if (pts.length < 6) continue;
      if (Math.abs(area(pts)) < c * c * 10) continue;
      // 一条等深线可从河道绕到海湾。取每段与水相邻的格点，海、湖、河、塘依次优先。
      // 只采这条边的水侧，避免隔堤借用另一片水体的类型。
      let kind = 4;
      for (let i = 0; i < ring.length - 2 && kind > 1; i += 2) {
        const x = ring[i] - 1, y = ring[i + 1] - 1;
        for (let j = Math.max(0, Math.floor(y)); j <= Math.min(nf - 1, Math.ceil(y)); j++) {
          for (let u = Math.max(0, Math.floor(x)); u <= Math.min(nf - 1, Math.ceil(x)); u++) {
            const k = j * nf + u;
            if (fz.depth[k] > 0 && fz.kind[k]) kind = Math.min(kind, fz.kind[k]);
          }
        }
      }
      let shore = pts;
      if (kind === 4) {
        const n = pts.length;
        shore = pts.map((v, i) => 0.75 * v + 0.125 * (pts[(i + n - 2) % n] + pts[(i + 2) % n]));
      }
      // 先在原始格距内修圆细渠，再简化轮廓。长边先简化会在转角切掉窄渠的水面。
      const canal=site.input.navigation && kind!==4;
      if(canal)shore=chaikinClosed(shore,1);
      else if(kind===1 || kind===2) {
        // Smooth the dense survey before simplification. Leave frame joins,
        // tributaries and navigable channels on their surveyed coordinates.
        const n=pts.length;
        shore=pts.map((v,i)=>{
          const x=pts[i-i%2], y=pts[i-i%2+1];
          if(Math.max(Math.abs(x),Math.abs(y))>half-3*c) return v;
          const q=Math.round((y+half)/c)*nf+Math.round((x+half)/c);
          if(fz.rd && fz.rd[q]<4*c) return v;
          return (6*v+4*(pts[(i+n-2)%n]+pts[(i+2)%n])+pts[(i+n-4)%n]+pts[(i+4)%n])/16;
        });
      }
      const tolerance = c * (canal ? .16 : kind === 4 ? 0.22 : 0.45);
      let simp = douglas(shore.concat([shore[0], shore[1]]), tolerance).slice(0, -2);
      if (simp.length < 6) continue;
      if (!canal && kind !== 4) simp = chaikinClosed(simp, 2);
      out.push({ kind, pts: Float32Array.from(simp) });
    }
    return out;
  }

