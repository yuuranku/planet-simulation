  // 星球推演 · 城市生成器源码/src/capital-estate.ts
  function estateOutline(c: any, fort: any, inner: any, x: number, y: number, ux: number, uy: number, a: number, b: number): number[] {
    const at2 = (u: number, v: number): [number, number] => [x + ux * u - uy * v, y + uy * u + ux * v];
    if (["axial", "grid"].includes(c.CP.plan) && c.site.slopeAt(x, y) < 0.12)
      return [[-a, -b], [a, -b], [a, b], [-a, b]].flatMap(([u, v]) => at2(u, v));
    const { site, p } = c;
    const measure = (u: number, v: number): number => {
      const [px, py] = at2(u, v), reach = Math.min(a, b) * 0.8;
      const shore = site.fine ? site.fbil(site.fine.wd, px, py) : site.riverDist(px, py, reach);
      const creek = site.fine?.cd ? site.fbil(site.fine.cd, px, py) : Infinity;
      const ridge = Math.min(fort?.dWall(px, py, reach) ?? reach, inner?.dWall(px, py, reach) ?? reach);
      const edge = Math.max(0, 1 - Math.min(shore, creek, ridge) / reach);
      const slope = Math.min(1, site.slopeAt(px, py) / Math.max(0.1, p.maxSlope));
      return Math.min(1, 0.78 * edge + 0.6 * slope);
    };
    const base = p.axes.culture === "west" ? 0.18 : p.axes.culture === "mideast" ? 0.11 : 0.08;
    const fl = base + measure(-a, -b) * 0.29, fr = base + measure(a, -b) * 0.29;
    const rr = base + 0.12 + measure(a, b) * 0.6, rl = base + 0.12 + measure(-a, b) * 0.6;
    return [
      [-a * (1 - fl), -b],
      [a * (1 - fr), -b],
      [a, -b * (1 - fr)],
      [a, b * (1 - rr)],
      [a * (1 - rr), b],
      [-a * (1 - rl), b],
      [-a, b * (1 - rl)],
      [-a, -b * (1 - fl)]
    ].flatMap(([u, v]) => at2(u, v));
  }
  function around(ring: number[], setback: number): number[] | undefined {
    return insetEdges(ring, Array(ring.length / 2).fill(-setback))?.inner;
  }
  // 与现役宫城共用用地估算和分院。城市缩小后，旧都仍需保留一组完整院落。
  function reserveOldCapital(c: any, g: any, fort: any, inner: any, estate: any, precincts: any[]): any {
    const {input,p,site,M,builtR}=c, city=input.city;
    if(!city.formerCapital)return null;
    const scale=seatScale("palace",city.realm,city.population,p.builtArea);
    const target=Math.max(41000+17000*scale.power,scale.targetArea);
    const reach=Math.min(site.half*.91,Math.max(930,builtR*1.65)),roads:{x:number;y:number;tx:number;ty:number;e:number;cost:number}[]=[];
    for(let e=0;e<g.ea.length;e++){
      if(!g.alive[e] || g.ebridge[e] || g.ecls[e]>2)continue;
      const a=g.ea[e],b=g.eb[e],dx=g.x[b]-g.x[a],dy=g.y[b]-g.y[a],len=Math.hypot(dx,dy);
      if(len<6)continue;
      const steps=Math.ceil(len/74);
      for(let j=0;j<steps;j++){
        const t=(j+.5)/steps,x=g.x[a]+dx*t,y=g.y[a]+dy*t,dist=Math.hypot(x-M[0],y-M[1]);
        if(dist>reach)continue;
        roads.push({x,y,tx:dx/len,ty:dy/len,e,cost:Math.abs(dist/Math.max(300,builtR)-1.03)+g.ecls[e]*.12});
      }
    }
    roads.sort((a,b)=>a.cost-b.cost);
    const barriers=[...fort?.walls||[],...fort?.moats||[],...inner?.walls||[]];
    function detached(ring: number[]): boolean {
      for(const w of barriers)for(let i=2;i<w.pts.length;i+=2)
        if(distPolySeg(ring,w.pts[i-2],w.pts[i-1],w.pts[i],w.pts[i+1])<w.w*.5+5)return false;
      return true;
    }
    const hill=p.axes.terrain==="mountain" || p.axes.terrain==="hill";
    let best: any = null;
    for(const gap of [0,55,128,224,350]){
      for(const fraction of [1,.8,.62,.46]){
        const size=Math.max(41000,target*fraction);
        for(const r of roads) {
          if(best && r.cost>best.score+.32)break;
          for(const sign of [-1,1])for(const angle of gap?[0,.52,-.52,1.04,-1.04]:[0])for(const aspect of [.86,1.12,.66]){
            const w=Math.sqrt(size*aspect)*.5,d=size/(4*w);
            if(w<91 || d<102)continue;
            const ux=(r.tx*Math.cos(angle)-r.ty*Math.sin(angle))*sign;
            const uy=(r.ty*Math.cos(angle)+r.tx*Math.sin(angle))*sign,entry=d+g.ew[r.e]*.5+5+gap;
            const x=r.x+uy*entry,y=r.y-ux*entry;
            if(site.wet(x,y,6) || site.slopeAt(x,y)>.2)continue;
            const ring=box(x,y,ux,uy,2*w,2*d),bounds=bbox(ring);
            if(bounds.some(t=>Math.abs(t)>site.half-24))continue;
            const inside=fort && fort.wall!=="open" && fort.inside(x,y);
            const score=r.cost+site.slopeAt(x,y)*1.6+(inside ? .21 : 0)+Math.abs(aspect-.86)*.3;
            if(best && score>=best.score)continue;
            if(precinctOverlap(precincts,ring,bounds) || estate && polysOverlap(ring,estate.ring,6))continue;
            if(g.edgesNear(bounds[0]-28,bounds[1]-28,bounds[2]+28,bounds[3]+28).some((e: number)=>{
              const i=g.ea[e],j=g.eb[e];
              return distPolySeg(ring,g.x[i],g.y[i],g.x[j],g.y[j])<g.ew[e]*.5+2;
            }))continue;
            if(!detached(ring) || !site.polyDry(ring,2,5) || !site.segDry(r.x,r.y,x-uy*d,y+ux*d,4,3))continue;
            if(fort && fort.wall!=="open" && (fort.crosses(r.x,r.y,x-uy*d,y+ux*d) ||
              ring.some((v,i)=>!(i%2) && fort.crosses(v,ring[i+1],ring[(i+2)%8],ring[(i+3)%8]))))continue;
            let dry=true;
            for(let u=-w;u<=w && dry;u+=12)for(let v=-d;v<=d;v+=12){
              const px=x+u*ux-v*uy,py=y+u*uy+v*ux;
              if(site.wet(px,py,4) || site.slopeAt(px,py)>(hill ? .34 : .26) || site.fine?.cd && site.fbil(site.fine.cd,px,py)<7){dry=false;break;}
            }
            if(!dry)continue;
            if(gap && (!wonderClear(precincts,r.x,r.y,x-uy*d,y+ux*d,4) || !estateClear(estate,r.x,r.y,x-uy*d,y+ux*d,4)))continue;
            const courts=planCapitalCourts(box(0,0,1,0,2*w-12,2*d-12),[0,1],0,scale.imperial,p.axes.culture,capitalCourtForm(p.axes,p.seed),[0,d]);
            if(!courts)continue;
            best={mode:"heritage",hill,ring,bounds,score,target,frame:{x,y,w,d,angle:Math.atan2(uy,ux),entry:entry-gap},courts,access:gap?[r.x,r.y,r.x+uy*gap,r.y-ux*gap]:null};
          }
        }
        if(best || size===41000)break;
      }
      if(best)break;
    }
    if(best?.access){
      const [ax,ay,bx,by]=best.access,nd=g.locate(ax,ay,.1);
      const end=g.addSegment(nd,bx,by,5,2,false,.2);
      g.nodeKeep[end]=1;
    }
    return best;
  }
  function placeOldCapital(pr: any, blocks: any[], labels: any[], notes: string[]): void {
    if(!pr)return;
    const {frame:f,ring,bounds,courts}=pr;
    const rooms=courts.parts.map((b: any)=>({box:b.bbox,use:b.estateUse||"palace",entry:b.estateEntry}));
    const b={id:blocks.length,kind:BLOCK_KIND.civic,poly:Float32Array.from(ring),face:Float32Array.from(ring),
      area:area(ring),bbox:bounds,edgeCls:Uint8Array.of(255,255,1,255),density:.22,wealth:.8,
      wonderQuarter:"old-court",courtFrame:f,remains:{state:"ruin",years:pr.years,terraces:pr.hill,rooms,paths:courts.paving,target:pr.target}};
    blocks.push(b);
    const mark=(u: number,v: number,text: string)=>labels.unshift({kind:"landmark",signature:true,municipal:true,text,ruinSite:text==="旧宫城遗址",
      x:f.x+u*Math.cos(f.angle)-v*Math.sin(f.angle),y:f.y+u*Math.sin(f.angle)+v*Math.cos(f.angle)});
    for(const [use,name] of [["garden","御苑遗池"],["office","历代祠堂"],["palace","旧宫城遗址"]]){
      const room=rooms.find((r: any)=>r.use===use);
      if(room){const [l,t,r,h]=room.box;mark((l+r)/2,(t+h)/2,name);}
    }
    notes.push("旧宫沿既有街道保留约 "+(b.area/10000).toFixed(1)+" 公顷，按宫城格局分出前朝、内廷与后苑。");
  }
  function reserveCapitalEstate(c: any, g: any, fort: any, inner: any): any {
    const { CP, input, site, p, M, builtR, urbanAt, precincts = [] } = c;
    const role = CP.seat;
    if (role !== "palace" && role !== "castle" || fort?.palace) return null;
    const scale = seatScale(role, input.city.realm, input.city.population, p.builtArea);
    if (scale.targetArea < 4500) return null;
    const potential = seatScale(
      role,
      { ...input.city.realm, pop: 25e6, popMax: 25e6, cities: 75, area: 45e5 },
      input.city.population,
      p.builtArea
    ).targetArea;
    const streetW = p.wStreet, setback = 5 + streetW / 2;
    const wallW = Math.min(11, Math.max(4, CP.wallW * 0.7));
    const walled = fort && fort.wall !== "open";
    const range = Math.max(180, builtR * 0.74), maxGrade = Math.min(0.26, p.maxSlope);
    const centerHeight = site.groundAt(M[0], M[1]);
    const urbanRoads: any[] = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      const length = Math.hypot(bx - ax, by - ay);
      if (length < 18) continue;
      const x = (ax + bx) / 2, y = (ay + by) / 2;
      if (Math.hypot(x - M[0], y - M[1]) <= range && (!walled || fort.inside(x, y))) urbanRoads.push({ e, ax, ay, bx, by, length });
    }
    let best: any = null;
    for (const fraction of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) {
      const size = potential * fraction;
      for (const { e, ax, ay, bx, by, length } of urbanRoads) {
        const tx = (bx - ax) / length, ty = (by - ay) / length;
        for (const sign of [-1, 1]) {
          const ux = tx * sign, uy = ty * sign;
          for (const aspect of [1.24, 0.82, 1.8, 0.62, 2.4]) {
            const a = Math.sqrt(size * aspect) / 2, b = size / (4 * a);
            const gap = g.ew[e] / 2 + setback + 8;
            const offset = b + gap;
            const rx2 = (ax + bx) / 2, ry2 = (ay + by) / 2;
            const x = rx2 - uy * offset, y = ry2 + ux * offset;
            const central = Math.hypot(x - M[0], y - M[1]) / range;
            if (central > 1.15 || urbanAt(x, y) < 0.6 || site.wet(x, y, wallW) || site.slopeAt(x, y) > maxGrade) continue;
            const height = Math.max(-1, Math.min(1, (site.groundAt(x, y) - centerHeight) / 40));
            const score = fraction * 2.8 - central * 2.6 + height * (role === "castle" ? 0.8 : 0.46) - g.ecls[e] * 0.36 - Math.abs(site.slopeAt(x, y)) * 1.9 + (inner && pointInPoly(x, y, inner.poly) ? 0.58 : 0);
            if (best && score <= best.score) continue;
            const core = Math.min(a, b) * 0.65;
            if (g.edgesNear(x - core, y - core, x + core, y + core).some((j: any) => {
              const from = g.ea[j], to = g.eb[j];
              return distPtSeg(x, y, g.x[from], g.y[from], g.x[to], g.y[to]) < core;
            })) continue;
            const ring = estateOutline(c, fort, inner, x, y, ux, uy, a, b), street2 = around(ring, setback);
            if (!street2) continue;
            if (precincts.some((pr: any) => polysOverlap(street2, pr.street || pr.ring))) continue;
            const checks = bbox(street2);
            const spacing = 20 + streetW / 2;
            if (g.edgesNear(checks[0] - spacing, checks[1] - spacing, checks[2] + spacing, checks[3] + spacing).some((j: any) => {
              const ja = g.ea[j], jb = g.eb[j];
              return distPolySeg(street2, g.x[ja], g.y[ja], g.x[jb], g.y[jb]) < (streetW + g.ew[j]) / 2 + 0.5;
            })) continue;
            if (checks.some((n2) => Math.abs(n2) + streetW >= site.half) || !site.polyDry(street2, streetW / 2 + 3, 5)) continue;
            let buildable = true;
            if (walled) for (let i = 0; i < street2.length && buildable; i += 2) {
              const j = (i + 2) % street2.length, dx = street2[j] - street2[i], dy = street2[j + 1] - street2[i + 1];
              const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 16));
              for (let k = 0; k < count; k++) {
                const sx3 = street2[i] + dx * k / count, sy3 = street2[i + 1] + dy * k / count;
                if (!fort.inside(sx3, sy3) || fort.dWall(sx3, sy3, CP.wallW + streetW) < (CP.wallW + streetW) / 2) {
                  buildable = false;
                  break;
                }
              }
            }
            const n = Math.max(3, Math.ceil(Math.max(a, b) / 32));
            for (let i = -n; i <= n && buildable; i++) for (let j = -n; j <= n; j++) {
              const u = (a + setback + streetW / 2) * i / n, v = (b + setback + streetW / 2) * j / n;
              const px = x + ux * u - uy * v, py = y + uy * u + ux * v;
              if (!pointInPoly(px, py, street2)) continue;
              if (urbanAt(px, py) < 0.52 || walled && !fort.inside(px, py) || site.wet(px, py, 3) || site.fine?.cd && site.fbil(site.fine.cd, px, py) < 4 || site.slopeAt(px, py) > maxGrade * 1.32) {
                buildable = false;
                break;
              }
            }
            if (!buildable) continue;
            if (inner && street2.some((_, i) => i % 2 === 0 && inner.crosses(
              street2[i],
              street2[i + 1],
              street2[(i + 2) % street2.length],
              street2[(i + 3) % street2.length]
            ))) continue;
            const sx2 = x + uy * (b + setback), sy2 = y - ux * (b + setback);
            if (!site.segDry(rx2, ry2, sx2, sy2, streetW / 2 + 2, 3) || !wonderClear(precincts, rx2, ry2, sx2, sy2, streetW / 2) ||
                fort?.crosses(rx2, ry2, sx2, sy2) || inner?.crosses(rx2, ry2, sx2, sy2)) continue;
            best = { score, x, y, ux, uy, a, b, ring, street: street2, wallW, e, rx: rx2, ry: ry2, sx: sx2, sy: sy2, scale, role };
          }
        }
      }
      if (best && best.score >= fraction * 2.8 - 0.15) break;
    }
    if (!best) return null;
    const available = area(best.ring);
    const share = Math.min(1, scale.targetArea / potential);
    const footprint2 = Math.min(scale.targetArea, available * share ** 0.75);
    const ratio = Math.sqrt(footprint2 / available);
    if (ratio < 1) {
      const gx = best.x + best.uy * best.b, gy = best.y - best.ux * best.b;
      const reduction = best.b * (1 - ratio);
      const shrunkRing = best.ring.map((v: number, i: number) => {
        const origin = i % 2 ? gy : gx;
        return origin + (v - origin) * ratio;
      });
      const shrunkStreet = around(shrunkRing, setback);
      const shrunkInset = shrunkStreet ? insetEdges(shrunkRing, Array(shrunkRing.length / 2).fill(best.wallW / 2 + 3)) : null;
      if (shrunkStreet && shrunkInset) {
        best.x += best.uy * reduction;
        best.y -= best.ux * reduction;
        best.a *= ratio;
        best.b *= ratio;
        best.ring = shrunkRing;
        best.street = shrunkStreet;
      }
    }
    best.bounds = bbox(best.ring);
    const { street, rx, ry, sx, sy } = best;
    let frontSide = 0, frontDistance = Infinity;
    for (let i = 0; i < street.length; i += 2) {
      const j = (i + 2) % street.length;
      const distance4 = distPtSeg(sx, sy, street[i], street[i + 1], street[j], street[j + 1]);
      if (distance4 < frontDistance) {
        frontSide = i;
        frontDistance = distance4;
      }
    }
    const joint = g.locate(rx, ry, 1.2);
    const front = g.addSegment(joint, sx, sy, streetW, 1, false, 1.2);
    g.nodeKeep[front] = 1;
    let n0 = front;
    for (let i = 2; i <= street.length; i += 2) {
      const j = (frontSide + i) % street.length;
      n0 = g.addSegment(n0, street[j], street[j + 1], streetW, 1, false, 1.2);
      g.nodeKeep[n0] = 1;
    }
    g.addSegment(n0, sx, sy, streetW, 1, false, 1.2);
    return best;
  }
  function estateClear(estate: any, ax: number, ay: number, bx: number, by: number, margin: number = 0): boolean {
    if (!estate) return true;
    const distance4 = margin + estate.wallW / 2;
    const [l, t, r, b] = estate.bounds;
    return Math.min(ax, bx) - distance4 >= r || Math.max(ax, bx) + distance4 <= l || Math.min(ay, by) - distance4 >= b || Math.max(ay, by) + distance4 <= t || distPolySeg(estate.ring, ax, ay, bx, by) >= distance4;
  }
  function wonderClear(precincts: any[], ax: number, ay: number, bx: number, by: number, margin: number = 0): boolean {
    for (const pr of precincts) {
      if (pr.mode === "bridge" || pr.mode === "gate") continue; // the named bridge/gate already carries its own right of way
      const [l, t, r, b] = pr.bounds;
      if (Math.min(ax, bx) - margin >= r || Math.max(ax, bx) + margin <= l ||
          Math.min(ay, by) - margin >= b || Math.max(ay, by) + margin <= t) continue;
      if (distPolySeg(pr.ring, ax, ay, bx, by) < Math.max(0.05, margin)) return false;
    }
    return true;
  }
  function precinctOverlap(precincts: any[], poly: any, bounds: number[] = bbox(poly)): boolean {
    let center: any;
    return precincts.some(pr => {
      const [l, t, r, b] = pr.bounds;
      if (!(bounds[0] < r && bounds[2] > l && bounds[1] < b && bounds[3] > t)) return false;
      center ||= centroid(poly);
      return pointInPoly(center[0], center[1], pr.ring) || polysOverlap(poly, pr.ring, 0);
    });
  }
  // 水上宫等仍有各自的建筑类型，但用地要先对准岸线，不能提前占用城心宫址。
  function wonderPlotSlot(def: any): any {
    return def?.roadPolicy === "water" ? "harbor" : def?.urbanSlot;
  }
  function reserveWonderPrecincts(c: any, g: any, fort: any, inner: any, estate: any): any[] {
    const { CP, input, site, p, M, builtR, urbanAt, axisAng } = c;
    const wonders = (input.city.wonders || []).filter((w: {base: string}) => w.base !== "city")
      .sort((a: {prestige: number; id: string}, b: {prestige: number; id: string}) => b.prestige - a.prestige || a.id.localeCompare(b.id));
    const precincts: any[] = [...(c.precincts || [])];
    if (!wonders.length) return precincts;
    const walled = fort && fort.wall !== "open";
    const wall = walled ? fort : null;
    const wallGap = (CP.wallW || 0) / 2;
    const moatOK = moatClearance(fort?.moats || []);
    const cityR = builtR * 0.9;
    const envelope = wall?.poly, innerDiam = envelope ? 2 * Math.sqrt(Math.abs(area(envelope)) / Math.PI) : 2 * cityR;
    const [xl, yl, xr, yr] = envelope ? bbox(envelope) : [M[0] - cityR, M[1] - cityR, M[0] + cityR, M[1] + cityR];
    let dry = 0, cells = 0;
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const x = xl + (xr - xl) * (i + 0.5) / 16, y = yl + (yr - yl) * (j + 0.5) / 16;
      if (wall ? !wall.inside(x, y) : Math.hypot(x - M[0], y - M[1]) > cityR) continue;
      cells++;
      if (!site.wet(x, y)) dry++;
    }
    const innerArea = Math.PI * (innerDiam / 2) ** 2 * dry / Math.max(1, cells);
    const maxSide = Math.min(site.half*.9,innerDiam*.56), maxArea = innerArea*.24;
    // An imperial precinct includes courts, gates, service ranges and gardens.
    // Size the district in metres against the normal palace of the same city.
    const palaceArea=seatScale("palace",input.city.realm,input.city.population,p.builtArea).targetArea;
    const gates = (wall?.gates || []).slice().sort((a: any, b: any) => Number(!!b.main) - Number(!!a.main));
    const pack = (w: any, mode: string, x: number, y: number, angle: number, bw: number, bd: number, front: any, portal: any, street: any = null, replacedSeat: boolean = false): any => {
      const ring = Float32Array.from(box(x, y, Math.cos(angle), Math.sin(angle), bw, bd));
      return { wonderId: w.id, mode, x, y, angle, bw, bd, ring, portal, front, replacedSeat, street, bounds: bbox(ring as any) };
    };
    const pl = fort?.palace, frame = fort?.frame;
    const palacePos = (u: number, v: number): [number, number] => [frame.cx + frame.ux * u - frame.uy * v, frame.cy + frame.uy * u + frame.ux * v];
    const palaceLot: any = pl && frame && [...palacePos(pl.u0, pl.v0), ...palacePos(pl.u1, pl.v0), ...palacePos(pl.u1, pl.v1), ...palacePos(pl.u0, pl.v1)];
    function nativeSlot(w: any, slot: string): any {
      if (slot === "seat" && pl?.wonderId === w.id && palaceLot) {
        const gap = p.wStreet / 2 + 5;
        const bw = pl.u1 - pl.u0 - 2 * gap, bd = pl.v1 - pl.v0 - 2 * gap;
        if (bw < 30 || bd < 30) return null;
        const u = (pl.u0 + pl.u1) / 2, v = (pl.v0 + pl.v1) / 2;
        const portal = palacePos(u, pl.v1 - gap).map(Math.fround);
        const mouth = g.locate(...palacePos(u, pl.v1), 3);
        const end = g.addSegment(mouth, ...portal, p.wStreet, 1, false, 0.03);
        g.nodeKeep[mouth] = g.nodeKeep[end] = 1;
        return pack(w, "urban", ...palacePos(u, v), Math.atan2(frame.uy, frame.ux), bw, bd,
          [-frame.uy, frame.ux], portal, null, true);
      }
      if (slot === "gate" && gates.length) {
        const { x, y, ox, oy } = gates[0], angle = Math.atan2(oy, ox) - Math.PI / 2;
        if (![x, y, angle].every(Number.isFinite)) return null;
        const bw = clamp(w.size.w, 44, 96), bd = clamp(w.size.d, 24, 66);
        return pack(w, "gate", x, y, angle, bw, bd, [ox, oy], [x + ox * bd / 2, y + oy * bd / 2]);
      }
      if (slot === "bridge") {
        let best: any = null;
        for (let e = 0; e < g.ea.length; e++) {
          if (!g.alive[e] || !g.ebridge[e]) continue;
          const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
          const len = Math.hypot(dx, dy);
          if (len < 15 || !site.riverCrossings(g.x[a], g.y[a], g.x[b], g.y[b]).some((h: any) => h.w >= 14)) continue;
          const rank = g.ew[e] * 5 + len * 0.5 - g.ecls[e] * 20;
          if (!best || rank > best.rank) best = { rank, a, b, dx, dy, len, width: g.ew[e] };
        }
        if (best) {
          const { a, b, dx, dy, len, width } = best;
          return pack(w, "bridge", (g.x[a] + g.x[b]) / 2, (g.y[a] + g.y[b]) / 2, Math.atan2(dy, dx),
            len, clamp(width * 1.7, 12, 34), [dx / len, dy / len], [g.x[b], g.y[b]]);
        }
      }
      return null;
    }
    function candidates(shore: boolean) {
      // 未连到城内路网的孤立街段会在清理时移除，不能作为奇观正门的接入点。
      const connected = connectedNodes(g, c.marketNode);
      const out: { e:number; x:number; y:number; d:number; tx:number; ty:number; main:boolean }[] = [];
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1 || !connected.has(g.ea[e])) continue;
        const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
        const len = Math.hypot(dx, dy);
        if (len < 7) continue;
        const samples = Math.min(16, Math.max(1, Math.ceil(len / 25)));
        for (let k = 0; k < samples; k++) {
          const t = (k + 0.5) / samples;
          const x = g.x[a] + dx * t, y = g.y[a] + dy * t;
          const d = Math.hypot(x - M[0], y - M[1]);
          if ((!shore && d > Math.max(cityR + 400, 470)) || site.wet(x, y, 1)) continue;
          out.push({ e, x, y, d, tx: dx / len, ty: dy / len, main: g.ecls[e] === 0 });
        }
      }
      const align = (s: typeof out[number]): number => Math.abs(Math.sin(2 * (Math.atan2(s.ty, s.tx) - axisAng)));
      return out.sort((a, b) => a.d - b.d || Number(b.main) - Number(a.main) || align(a) - align(b));
    }
    const junctions = g.x.flatMap((x: any, i: any) => g.adj[i].filter((e: any) => g.alive[e] && g.ecls[e] === 0).length >= 3 ? [[x, g.y[i]]] : []);
    const crossesWall = (ax: number, ay: number, bx: number, by: number): boolean =>
      !!(wall?.crosses(ax, ay, bx, by) || inner?.crosses(ax, ay, bx, by));
    // Keep the shore around the plot inside the detailed survey when viewed
    // obliquely. Rank edge sites last, without losing a town's only real berth.
    const hasShoreView = (x: number, y: number, width: number, depth: number) =>
      site.half - Math.max(Math.abs(x), Math.abs(y)) >= Math.max(135, 1.25 * Math.hypot(width, depth));
    // Salt pans and windmills follow the bank but stand entirely on land.
    // The sampled shoreline supplies the tangent and its local +Y points inland.
    function bankSlot(w: { proto: string; size: { w: number; d: number } }) {
      if (!site.fine) return null;
      const salt = w.proto === 'harbor-salt';
      const streetW = clamp(p.wStreet, 4, 8), pad = streetW / 2 + 1;
      const connected = connectedNodes(g, c.marketNode);
      const banks = shoreFrontages(site).filter(({ x, y, ux, uy }) =>
        !salt || site.waterKindAt(x + uy * site.fine.cf, y - ux * site.fine.cf) === 1);
      const distance = (s: ShoreFrontage) => Math.hypot(s.x - M[0], s.y - M[1]);
      banks.sort((a, b) => distance(a) - distance(b));
      for (const open of [true, false]) for (const scale of [1, 0.8, 0.61, 0.46, 0.34, 0.24, 0.17]) {
        const bw = w.size.w * scale, bd = w.size.d * scale;
        if (Math.min(bw, bd) < 22) break;
        // A continuous waterfront street may already occupy the first strip.
        for (const setback of [3, streetW + 11]) for (const bank of banks) {
          const { ux, uy } = bank, nx = -uy, ny = ux;
          const x = bank.x + nx * (bd / 2 + setback), y = bank.y + ny * (bd / 2 + setback);
          if (hasShoreView(x, y, bw, bd) !== open) continue;
          const px = x + nx * bd / 2, py = y + ny * bd / 2;
          const ring = box(x, y, ux, uy, bw, bd), bb = bbox(ring);
          if (bb.some(v => Math.abs(v) + pad >= site.half) || !site.polyDry(ring, 1, 3) ||
              precinctOverlap(precincts, ring, bb) || (palaceLot && polysOverlap(ring, palaceLot)) ||
              (estate && polysOverlap(ring, estate.ring))) continue;
          if (g.edgesNear(bb[0] - 16, bb[1] - 16, bb[2] + 16, bb[3] + 16).some((e: number) => {
            const a = g.ea[e], b = g.eb[e];
            return distPolySeg(ring, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + 1;
          })) continue;
          let clear = true;
          for (let i = 0; i < 8 && clear; i += 2) {
            const ax = ring[i], ay = ring[i + 1], bx = ring[(i + 2) % 8], by = ring[(i + 3) % 8];
            clear = !crossesWall(ax, ay, bx, by) && moatOK(ax, ay, bx, by, pad);
          }
          const cols = Math.ceil(bw / 6), rows = Math.ceil(bd / 6);
          for (let i = 0; i <= cols && clear; i++) for (let j = 0; j <= rows; j++) {
            const u = (i / cols - 0.5) * bw, v = (j / rows - 0.5) * bd;
            const sx = x + ux * u + nx * v, sy = y + uy * u + ny * v;
            if (site.wet(sx, sy, 1) || site.snowAt(sx, sy) || site.slopeAt(sx, sy) > p.maxSlope) {
              clear = false;
              break;
            }
          }
          if (!clear) continue;
          // Set the street mouth back from the gate to admit a cross street
          // without letting a diagonal approach cut through the working yard.
          const mx = px + nx * (pad + 2), my = py + ny * (pad + 2);
          if (!site.segDry(mx, my, px, py, pad) || crossesWall(mx, my, px, py) ||
              !moatOK(mx, my, px, py, pad) || !wonderClear(precincts, mx, my, px, py, pad) ||
              (g.roadClear && !g.roadClear(mx, my, px, py, streetW / 2))) continue;
          const approach = { site, g, fort, clearOfMoat(ax: number, ay: number, bx: number, by: number) {
            return distPolySeg(ring, ax, ay, bx, by) >= pad && !crossesWall(ax, ay, bx, by) &&
              moatOK(ax, ay, bx, by, pad) && estateClear(estate, ax, ay, bx, by, pad) &&
              wonderClear(precincts, ax, ay, bx, by, pad) &&
              (!g.roadClear || g.roadClear(ax, ay, bx, by, streetW / 2));
          } };
          const road = roadConnection(approach, connected, mx, my, 320, streetW);
          if (!road) continue;
          if (g.roadClear && typeof road.gate === 'object' &&
              (!g.roadClear(road.x, road.y, road.gate.x, road.gate.y, streetW / 2) ||
               !g.roadClear(road.gate.x, road.gate.y, mx, my, streetW / 2))) continue;
          const joint = attach(approach, road, mx, my, streetW);
          const end = g.addSegment(joint, px, py, streetW, 1, false, 0.03);
          if (Math.hypot(g.x[end] - px, g.y[end] - py) > 0.1) continue;
          g.nodeKeep[end] = 1;
          const plot = pack(w, 'harbor', x, y, Math.atan2(uy, ux), bw, bd, [nx, ny], [px, py]);
          if (salt) {
            // Survey the dry strip for a feeder race. Stop both lips at the
            // shoreline, even where it curves across the inlet at an angle.
            const width = Math.min(5, bw * 0.041);
            const ax = x - nx * bd / 2, ay = y - ny * bd / 2;
            let length = 0;
            for (let step = 0.5; step <= setback; step += 0.5) {
              const tx = ax - nx * step, ty = ay - ny * step;
              if (!site.segDry(tx - ux * width / 2, ty - uy * width / 2, tx + ux * width / 2, ty + uy * width / 2, 0.1, 1) ||
                  crossesWall(ax, ay, tx, ty) || !moatOK(ax, ay, tx, ty, width / 2) ||
                  !wonderClear(precincts, ax, ay, tx, ty, width / 2)) break;
              length = step;
            }
            plot.intake = { width, length };
          }
          return plot;
        }
      }
      return null;
    }
    // A slip needs a dry approach and water under its outer fingers. Measure the
    // signed shore distance along connected streets before reserving any block.
    function tidalSlot(w: { size: { w: number; d: number } }, layout: 'coast' | 'river' | 'floating') {
      const floating = layout === 'floating',
        streetW = clamp(p.wStreet, 4, 8),
        pad = streetW / 2 + 1;
      const depth = (x: number, y: number) =>
        site.fine ? site.fbil(site.fine.wd, x, y) : Math.min(site.bil(site.shoreD, x, y), site.riverDist(x, y, 600));
      const span = clamp(w.size.d, 44, Math.min(site.half * 0.48, 255));
      const frontage = clamp(w.size.w, 44, Math.min(site.half * 0.51, 284));
      const reach = 420;
      const stations = candidates(true);
      const banks: { e: number; rx: number; ry: number; x: number; y: number; dx: number; dy: number }[] = [];
      for (const { e, x: rx, y: ry } of stations) {
        const dist = depth(rx, ry);
        if (dist < 10 || dist > reach) continue;
        const h = Math.max(5, site.cell * 0.42);
        const nx = depth(rx - h, ry) - depth(rx + h, ry),
          ny = depth(rx, ry - h) - depth(rx, ry + h);
        const norm = Math.hypot(nx, ny);
        if (norm < 0.01) continue;
        const dx = nx / norm,
          dy = ny / norm;
        let d = 0;
        while (d <= 440 && !site.wet(rx + d * dx, ry + d * dy)) d += clamp(depth(rx + d * dx, ry + d * dy) * 0.75, 2, 22);
        if (d > 440) continue;
        let lo = Math.max(0, d - 22);
        for (let i = 0; i < 8; i++) {
          const mid = (lo + d) / 2;
          if (site.wet(rx + dx * mid, ry + dy * mid)) d = mid;
          else lo = mid;
        }
        const x = rx + dx * d,
          y = ry + dy * d;
        const kind = site.waterKindAt(x + dx * 6, y + dy * 6);
        if (layout === 'coast' ? kind !== 1 : !kind || kind === 4) continue;
        // Use the local normal at the quay itself. A river can turn sharply
        // between the approach road and the actual bank.
        const ux = depth(x - h, y) - depth(x + h, y),
          uy = depth(x, y - h) - depth(x, y + h);
        const mag = Math.hypot(ux, uy);
        if (mag > 0.01) banks.push({ e, rx, ry, x, y, dx: ux / mag, dy: uy / mag });
      }
      // Several streets may all project onto the same busy quay. Also survey
      // the coast along its length and connect from the nearest clear street.
      if (layout === 'coast' && site.fine) {
        const distance = (b: ShoreFrontage) => Math.hypot(b.x - M[0], b.y - M[1]);
        const coast = shoreFrontages(site).filter(({ x, y, ux, uy }) => site.waterKindAt(x + uy * 6, y - ux * 6) === 1);
        coast.sort((a, b) => distance(a) - distance(b));
        for (const { x, y, ux, uy } of coast) {
          const dx = uy, dy = -ux;
          const px = x - dx * (pad + 0.25), py = y - dy * (pad + 0.25);
          let best = reach * reach, approach: typeof banks[number] | undefined;
          for (const { e, x: rx, y: ry } of stations) {
            const u = px - rx, v = py - ry, d2 = u * u + v * v;
            if (d2 >= best || u * dx + v * dy < 7 + g.ew[e] / 2 ||
                crossesWall(rx, ry, px, py) || !site.segDry(rx, ry, px, py, streetW / 2, 3) ||
                !moatOK(rx, ry, px, py, pad) || !landingAccess(fort, rx, ry, px, py)) continue;
            best = d2;
            approach = { e, rx, ry, x, y, dx, dy };
          }
          if (approach) banks.push(approach);
        }
      }
      // The outer barges and the pier ends both reach 0.4665 of the plot.
      // Keep the whole strip wet through the bend, including a fairway beyond
      // the pier heads for two inland boats (up to 5.6 m beam apiece).
      // On larger sites leave at least one third of the channel clear.
      const outer = floating ? -0.24 : -0.09;
      function marketClear(x: number, y: number, dx: number, dy: number, width: number, side: number, advance: number) {
        const tip = 0.47 * side;
        const fairway = Math.max(12, (advance + tip) / 2);
        const from = outer * side, to = tip + fairway, strip = 0.94 * width;
        const cols = Math.ceil(strip / 4), rows = Math.ceil((to - from) / 4);
        for (let i = 0; i <= cols; i++) {
          const u = (i / cols - 0.5) * strip;
          const sx = x + dy * u, sy = y - dx * u;
          if (Math.max(Math.abs(sx + dx * to), Math.abs(sy + dy * to)) >= site.half) return false;
          for (let j = 0; j <= rows; j++) {
            const v = to - (to - from) * j / rows;
            if (!site.wet(sx + dx * v, sy + dy * v, -0.35)) return false;
          }
        }
        return true;
      }
      // Local +Y points seaward. Try all regular berths before turning the
      // market into a single bank-parallel row with short boarding fingers.
      const sizes = [1, 0.8, 0.61, 0.46, 0.34, 0.24, 0.17]
        .map(factor => ({ side: span * factor, width: frontage * factor }))
        .filter(({ side }) => side >= 22);
      if (floating) for (const side of [20, 16, 12]) sizes.push({ side, width: Math.min(frontage, 3 * side) });
      for (const open of [true, false]) for (const { side, width } of sizes) {
        for (const bank of banks) {
          const { e, rx, ry, dx, dy } = bank;
          // Waterfront streets follow the shore at a small, fixed setback. Put
          // the rear apron there and project the remaining deck over the water.
          const advance = side * 0.5 - Math.min(pad + 0.25, side * 0.22);
          const x = bank.x + dx * advance,
            y = bank.y + dy * advance;
          if (hasShoreView(x, y, width, side) !== open) continue;
          const px = x - dx * side * 0.5,
            py = y - dy * side * 0.5;
          if ((px - rx) * dx + (py - ry) * dy < 7 + g.ew[e] / 2 || site.snowAt(px, py)) continue;
          if (
            site.slopeAt(px, py) > p.maxSlope ||
            !site.segDry(rx, ry, px, py, 1, 3) ||
            crossesWall(rx, ry, px, py) ||
            !moatOK(rx, ry, px, py, pad) ||
            !wonderClear(precincts, rx, ry, px, py, pad)
          )
            continue;
          const bounds = box(x, y, dy, -dx, width, side),
            bb = bbox(bounds);
          if (
            bb.some((v) => Math.abs(v) + pad >= site.half) ||
            precinctOverlap(precincts, bounds, bb) ||
            (palaceLot && polysOverlap(bounds, palaceLot)) ||
            (estate && polysOverlap(bounds, estate.ring))
          )
            continue;
          if (
            g.edgesNear(bb[0] - 16, bb[1] - 16, bb[2] + 16, bb[3] + 16).some((q: number) => {
              const a = g.ea[q],
                b = g.eb[q];
              return distPolySeg(bounds, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[q] * 0.5;
            })
          )
            continue;
          let legal = true;
          for (const t of [-0.37, -0.18, 0, 0.18, 0.37]) {
            const sx = x + dy * t * width,
              sy = y - dx * t * width;
            if (
              !site.wet(sx + dx * outer * side, sy + dy * outer * side) ||
              !site.wet(sx + dx * 0.38 * side, sy + dy * 0.38 * side) ||
              crossesWall(sx - dx * side * 0.5, sy - dy * side * 0.5, sx + dx * side * 0.5, sy + dy * side * 0.5) ||
              !moatOK(sx - dx * side * 0.5, sy - dy * side * 0.5, sx + dx * side * 0.5, sy + dy * side * 0.5, pad)
            ) {
              legal = false;
              break;
            }
          }
          if (!legal || (floating && !marketClear(x, y, dx, dy, width, side, advance))) continue;
          const portal = [px, py].map(Math.fround);
          const from = g.splitEdge(e, rx, ry),
            end = g.addSegment(from, ...portal, streetW, 1, false, 0.03);
          g.nodeKeep[from] = g.nodeKeep[end] = 1;
          return pack(w, 'harbor', x, y, Math.atan2(-dx, dy), width, side, [-dx, -dy], portal);
        }
      }
      return null;
    }
    function fit(w: any, slot: string, stations: any[], mode: string, limit: number, capacity: number, compact: boolean, remote: boolean = false, minFraction: number = 0): any {
      const urban = mode !== "suburban";
      let rawD = Math.max(44,w.size.d || w.size.w || 80);
      // If there is no genuine river span, reserve an abutment-sized plot, not an unplaceable full deck.
      let rawW = Math.min(Math.max(44,w.size.w || 80), slot === "bridge" ? rawD*2.5 : Infinity);
      if (slot!=="bridge" && slot!=="gate" && slot!=="harbor") {
        const grand=w.proto==="palace-grand", seat=slot==="seat";
        const compound=grand?2.75:seat?2.05:1.48;
        const factor=Math.max(compound,seat ? Math.sqrt(palaceArea*(grand?2.8:1.65)/(rawW*rawD)) : 1);
        rawW*=factor; rawD*=factor;
      }
      const scale = Math.min(1, limit / Math.max(rawW, rawD), Math.sqrt(capacity / (rawW * rawD)));
      const minimum = compact ? 26 : urban ? 44 : 36, floor = Math.max(minFraction/scale,minimum/(Math.min(rawW,rawD)*scale));
      if (floor > 1) return null;
      const streetW = compact ? 4 : clamp(p.wStreet, 4, 8), gap = streetW / 2 + 4;
      for (const unit of new Set([1, 0.8, 0.64, 0.51, 0.4].filter(f => f >= floor).concat(floor))) {
        const bw = rawW * scale * unit, bd = rawD * scale * unit;
        for (const road of stations) {
          const { e, x: rx, y: ry } = road;
          if (urban && (wall ? !wall.inside(rx, ry) : road.d > cityR + 12)) continue;
          if (!urban && wall?.inside(rx, ry)) continue;
          const quay = slot === "harbor" && !urban;
          const inland = quay ? gradAngle(site,rx,ry) : null;
          for (const sign of inland === null ? [-1, 1] : [-1,1,0]) {
            const front = sign ? [-road.ty * sign, road.tx * sign] : [Math.cos(inland),Math.sin(inland)];
            const [fx, fy] = front;
            const angle = Math.atan2(fy, fx) - Math.PI / 2;
            let offset = bd / 2 + gap + g.ew[e] / 2 + streetW / 2 + (compact ? 3 : 7);
            if (!sign) {
              // 滨海城墙退离岸线时，沿岸坡向从城外道路接到码头陆侧。
              offset=Math.max(offset,site.bil(site.shoreD,rx,ry)-bd/2-38);
              if(offset>site.half)continue;
            }
            const x = rx - fx * offset, y = ry - fy * offset, d = Math.hypot(x - M[0], y - M[1]);
            if (urban) {
              if (!wall && d > cityR + 12 || urbanAt(x, y) < (compact ? 0.23 : 0.32)) continue;
            } else if (quay) {
              if (wall?.inside(x,y)) continue;
            } else if (wall) {
              if (wall.inside(x, y)) continue;
              const wallDist = wall.dWall(x, y, 600);
              if (wallDist < (compact ? 26 : 40) || !gates.some((gt: any) => {
                const r = Math.hypot(x - gt.x, y - gt.y);
                return r >= 75 && r <= (remote ? 300 : 180);
              }) && (!remote || wallDist > 185)) continue;
            } else if (d < cityR + (remote ? 25 : 75) || d > cityR + (remote ? 300 : 180)) continue;
            if (junctions.some(([u, v]: any) => Math.hypot(u - x, v - y) < bw * 0.55 + 16)) continue;
            if (site.wet(x, y, 5) || site.snowAt(x, y) || site.slopeAt(x, y) > p.maxSlope * 1.25) continue;
            // 城门、道路在陆侧，船坞或灯塔可以从地块的另一面临水。
            if (slot === "harbor" && mode !== "urban") {
              const reach = Math.min(bw,bd)/2+80;
              if (site.bil(site.shoreD,x,y) > reach && (w.proto !== "palace-water" || site.riverDist(x,y,reach+10) > reach)) continue;
            }
            const portal = [x + fx * bd / 2, y + fy * bd / 2].map(Math.fround);
            const street = box(x, y, Math.cos(angle), Math.sin(angle), bw + gap * 2, bd + gap * 2);
            const bb = bbox(street), pad = streetW / 2 + 2;
            if (bb.some(v => Math.abs(v) + pad >= site.half)) continue;
            if (palaceLot && polysOverlap(street, palaceLot)) continue;
            if (precincts.some(pr => polysOverlap(street, pr.street || pr.ring)) || estate && polysOverlap(street, estate.street || estate.ring)) continue;
            if (g.edgesNear(bb[0] - 24, bb[1] - 24, bb[2] + 24, bb[3] + 24).some((q: any) => {
              const a = g.ea[q], b = g.eb[q];
              return distPolySeg(street, g.x[a], g.y[a], g.x[b], g.y[b]) < (g.ew[q] + streetW) / 2 + 1;
            })) continue;
            if (!site.polyDry(street, pad, 4)) continue;
            let legal = true, grade = 0, samples = 0;
            const tx = Math.cos(angle), ty = Math.sin(angle), cols = Math.ceil(bw / 7), rows = Math.ceil(bd / 7);
            for (let j = 0; j <= rows && legal; j++) for (let i = 0; i <= cols; i++) {
              const u = (i / cols - 0.5) * bw, v = (j / rows - 0.5) * bd;
              const px = x + tx * u - ty * v, py = y + ty * u + tx * v;
              if (site.wet(px, py, 2) || site.snowAt(px, py)) { legal = false; break; }
              grade += site.slopeAt(px, py); samples++;
            }
            if (!legal || grade > p.maxSlope * 1.25 * samples) continue;
            for (let i = 0; i < 8 && legal; i += 2) {
              const ax = street[i], ay = street[i + 1], bx = street[(i + 2) % 8], by = street[(i + 3) % 8];
              legal = !crossesWall(ax, ay, bx, by) && moatOK(ax, ay, bx, by, urban ? pad : pad + 26);
              if (wall) for (let t = 0; legal && t <= 4; t++) {
                const px = ax + (bx - ax) * t / 4, py = ay + (by - ay) * t / 4;
                legal = wall.inside(px, py) === urban && wall.dWall(px, py, 300) >= wallGap + streetW + 2;
              }
            }
            if (!legal || !site.segDry(rx, ry, ...portal, pad, 3) || crossesWall(rx, ry, ...(portal as [number, number])) ||
                !moatOK(rx, ry, ...portal, pad) || !wonderClear(precincts, rx, ry, ...(portal as [number, number]), pad)) continue;
            const replaced = slot === "seat" && !!CP.seat && !precincts.some(p => p.replacedSeat);
            const pr = pack(w, mode, x, y, angle, bw, bd, front, portal, street, replaced);
            const mouth = [portal[0] + fx * gap, portal[1] + fy * gap];
            const from = g.splitEdge(e, rx, ry);
            const joint = g.addSegment(from, ...mouth, streetW, 1, false, 0.03);
            g.nodeKeep[joint] = g.nodeKeep[from] = 1;
            const end = g.addSegment(joint, ...portal, streetW, 1, false, 0.03);
            g.nodeKeep[end] = 1;
            // 深层城从大街接到院门即可，预留的施工边界不沿四周再铺一圈方路。
            if (input.city.deep) return pr;
            // box() orders corners around the footprint, with local +Y on the edge 2→3.
            let node = joint;
            for (const i of [6, 0, 2, 4]) {
              node = g.addSegment(node, street[i], street[i + 1], streetW, 1, false, 0.03);
              g.nodeKeep[node] = 1;
            }
            g.addSegment(node, ...mouth, streetW, 1, false, 0.03);
            return pr;
          }
        }
      }
      return null;
    }
    for (const wonder of wonders) {
      const def = self.DataWonders.PRECINCT_BY_ID[wonder.proto];
      if (!def || def.urbanSlot === "city-wide") continue;
      if(wonder.proto==="fort-sea"){
        const seat=input.fortIslet;
        if(seat){const {cx,cy,angle:a}=seat;precincts.push(pack(wonder,"offshore",cx,cy,a,1.32*wonder.size.w,1.32*wonder.size.d,[Math.cos(a),Math.sin(a)],null));}
        continue;
      }
      if (wonder.proto === 'harbor-salt' || wonder.proto === 'monument-mills') {
        const bank = bankSlot(wonder);
        if (bank) precincts.push(bank);
        continue;
      }
      if (def.waterfront) {
        const berth = tidalSlot(wonder, def.waterfront);
        if (berth) precincts.push(berth);
        continue;
      }
      const slot = wonderPlotSlot(def);
      let pr = nativeSlot(wonder, slot);
      if (pr && precinctOverlap(precincts, pr.ring, pr.bounds)) pr = null;
      const stations = pr ? [] : candidates(slot === "harbor");
      if (!pr && !["harbor","bridge","gate"].includes(slot)) {
        // Try a full district along the city streets and approach roads before reducing its size.
        for (const fraction of [1,.78,.59]) {
          if (slot!=="suburban") pr=fit(wonder,slot,stations,"urban",maxSide,maxArea,false,false,fraction);
          if (!pr && def.allowSuburbanFallback)
            pr=fit(wonder,slot,stations,"suburban",site.half*.95,site.half**2*.68,false,true,fraction);
          if (pr) break;
        }
      }
      if (!pr && slot === "harbor") {
        pr = fit(wonder, slot, stations, "harbor", maxSide, maxArea, false)
          || fit(wonder, slot, stations, "suburban", 220, 42000, false, true)
          || fit(wonder, slot, stations, "harbor", maxSide, maxArea, true)
          || fit(wonder, slot, stations, "suburban", 116, 12800, true, true);
        if (pr) pr.mode = "harbor";
      }
      if (!pr && slot !== "suburban") pr = fit(wonder, slot, stations, "urban", maxSide, maxArea, false);
      if (!pr && def.allowSuburbanFallback) {
        pr = fit(wonder, slot, stations, "suburban", 220, 42000, false) ||
          fit(wonder, slot, stations, "suburban", 116, 12800, true) ||
          fit(wonder, slot, stations, "urban", maxSide, maxArea, true) ||
          fit(wonder, slot, stations, "suburban", 116, 12800, true, true);
      }
      if (pr) precincts.push(pr);
    }
    return precincts;
  }
  function buildCapitalEstate(c: any, fort: any, blocks: any[], estate: any): void {
    if (!estate) return;
    const { role, ring, wallW, x, y, ux, uy, b, sx, sy, scale } = estate;
    const facing = [uy, -ux];
    const F = fort || (c.extraFort = { wall: "castle", walls: [], towers: [], moats: [], features: [], gates: [], mask: [] });
    F.walls.push({ pts: Float32Array.from([...ring, ring[0], ring[1]]), closed: true, w: wallW, kind: role === "castle" ? "citadel" : "palace" });
    const gateX = x + uy * b, gateY = y - ux * b, angle = Math.atan2(-ux, uy);
    const innerEntry = [gateX - uy * wallW * 2, gateY + ux * wallW * 2];
    F.features.push({
      kind: "gatehouse",
      seatGate: true,
      x: gateX,
      y: gateY,
      s: Math.min(24, wallW * 2.7),
      ang: angle,
      access: [sx, sy, gateX, gateY, ...innerEntry]
    });
    for (let i = 0; i < ring.length; i += 2) F.towers.push(ring[i], ring[i + 1], wallW * 1.35, 0, angle);
    if (role === "castle") F.features.push({ kind: "keep", seatKeep: true, x, y, s: Math.min(50, Math.sqrt(area(ring)) * 0.18), ang: angle });
    const courtyardInset = insetEdges(ring, Array(ring.length / 2).fill(wallW / 2 + 3));
    if (!courtyardInset) return;
    const courtyard = courtyardInset.inner;
    const form = capitalCourtForm(c.p.axes, c.p.seed);
    const courts = role === "palace" ? planCapitalCourts(courtyard, facing, blocks.length, scale.imperial, c.p.axes.culture, form, [gateX, gateY]) : null;
    if (courts) {
      blocks.push(...courts.parts);
      F.features.push({ kind: "estatePaving", poly: courtyard, paths: courts.paving, form }, ...courts.innerGates);
      F.walls.push(...courts.innerWalls);
    } else {
      blocks.push({
        id: blocks.length,
        poly: Float32Array.from(courtyard),
        face: Float32Array.from(ring),
        edgeCls: new Uint8Array(courtyard.length / 2),
        area: area(courtyard),
        bbox: bbox(courtyard),
        kind: BLOCK_KIND.civic,
        role,
        front: facing,
        density: 0.4,
        wealth: 1,
        imperial: scale.imperial,
        entry: innerEntry
      });
    }
  }

