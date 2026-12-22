  // 星球推演 · 城市生成器源码/src/worker.js
// 注入脚本提供的全局
interface Window {
    RegionLandscape?: any;
    RegionTexture?: any;
}
  var state: any = null;
  var job: number = 0;
  var textureJob: number = -1;
  var queue: any[] = [];
  var timer: number = 0;
  var cache: Map<any, any> = /* @__PURE__ */ new Map();
  // 城郊交界遇到横穿的水道时，以真实河道分界。沿水道的法向判别城内侧，
  // 径直穿城的河段、街区和贴近图框的区域不参与分割。
  function bankMask(detail: any, site: any, sk: any): any {
    if (sk.siteGeo?.dam || site.input.city.naturalSite?.proto==='nat-delta') return detail;
    const H=sk.half, size=detail.width, unit=2*H/size, band=H*.32;
    const channels: any[] = [];
    for(const pts of [...sk.creeks,...site.rivers]) {
      if(pts.length<6)continue;
      const xy: number[] = [];
      for(let i=0;i<pts.length;i+=3)xy.push(pts[i],pts[i+1]);
      const line=new LfLine(xy);
      if(line.length>H*.24)channels.push(line);
    }
    if(!channels.length)return detail;
    const source: any =new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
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
    // 先内插有符号距离，再按岸别取舍，避免把小溪附近的田块和树林混成透明层。
    const N=size*3, canvas=new OffscreenCanvas(N,N), ctx: any=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(detail,0,0,N,N);
    const image=ctx.getImageData(0,0,N,N), data=image.data;
    for(let y=1;y<N-2;y++)for(let x=1;x<N-2;x++){
      const u=(x-1)/3,v=(y-1)/3,i=u|0,j=v|0,k=i+j*size;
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
  var post = (m: any, tr: any = []) => self.postMessage(m, tr);
  function rootTransfers(roots: any): any[] {
    return roots ? [roots.bark.buffer,roots.rib.buffer,roots.moss.buffer] : [];
  }
  function detailTransfers(d: any): any[] {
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
      if (!state.skeleton.blocks[id]) {
        if (id != null) failedIds.push(id);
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
  self.onmessage = (ev: MessageEvent) => {
    msgChain = msgChain.then(() => handleMessage(ev.data), () => handleMessage(ev.data));
    return msgChain;
  };
  async function handleMessage(m: any) {
    try {
      await ensureTownPathKernel();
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
        // siteGeo shares the DEM and water-distance buffers with the worker's Site. Clone those arrays.
        post({ type: "skeleton", job, skeleton: out }, [...rootTransfers(out.terrainImage.buttress), out.terrainImage.px.buffer, ...out.terrainImage.shade ? [out.terrainImage.shade.buffer] : [], out.fields.pts.buffer, out.furrows.buffer, out.trees.buffer]);
        sk.terrainImage = { w: 0, h: 0, px: new Uint8ClampedArray(0) };
      } else if (m.type === "region") {
        if (!m.area && (m.job !== job || !state)) return;
        const {climate}=m.input;
        const surface=m.area ? {zone:climateZone(climate),cover:covers[climate.biome]} : null;
        const {texture,...out} = self.RegionLandscape.paint(m.input,state,{rng,noise2,hash32,landscapeArt,lfDist,clipHalf,subdivideFurlong,marching,astar,dijkstra,chaikin,magicRock},surface);
        groundTexture=texture;
        if(!m.area)out.detail = bankMask(out.detail,state.site,state.skeleton);
        const replyJob = m.job !== undefined ? m.job : job;
        textureJob = replyJob;
        post({type:"region",job:replyJob,half:m.input.frame.half,...out},[...rootTransfers(out.buttress),out.detail,out.image,out.density,out.crowns,...out.relief.map((t: any)=>t.points.buffer),out.fields.pts.buffer,out.fields.off.buffer,out.fields.tone.buffer]);
      } else if (m.type === "texture") {
        if ((m.job !== undefined && m.job !== textureJob) || !groundTexture) return;
        const image=self.RegionTexture.draw(groundTexture,m.cam,noise2);
        const replyJob = m.job !== undefined ? m.job : textureJob;
        post({type:"texture",job:replyJob,image,cam:m.cam},[image]);
      } else if (m.type === "detail") {
        if (m.job !== job || !state) return;
        queue = m.ids.slice();
        if (!timer) timer = setTimeout(pump, 0);
      } else if (m.type === "audit") {
        if (m.job !== job || !state) return;
        const t0 = performance.now(), all: any[] = [];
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
    } catch (err: any) {
      post({ type: "error", job: m.job, message: String(err && err.stack || err) });
    }
  };
