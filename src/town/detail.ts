  // 星球推演 · 城市生成器源码/src/detail.js
// 圈内待转片段提供的全局，拼装时清理
  var wallIndexes: WeakMap<any, any> = /* @__PURE__ */ new WeakMap();
  function wallsNearBlock(st: any, b: {bbox: number[]}): number[][] {
    const walls = st.skeleton?.fort?.walls;
    if (!walls?.length) return [];
    let index = wallIndexes.get(walls);
    if (!index) {
      const grid = new Grid(40), segments: number[][] = [];
      for (const { pts, w } of walls) {
        const clearance = w / 2 + 0.3;
        for (let i = 2; i < pts.length; i += 2) {
          const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
          grid.insertBox(
            segments.length,
            Math.min(ax, bx) - clearance,
            Math.min(ay, by) - clearance,
            Math.max(ax, bx) + clearance,
            Math.max(ay, by) + clearance
          );
          segments.push([ax, ay, bx, by, clearance]);
        }
      }
      index = { grid, segments, stamp: new Int32Array(segments.length), mark: 0 };
      wallIndexes.set(walls, index);
    }
    const near: any[] = [];
    index.grid.query(...b.bbox, near, index.stamp, ++index.mark);
    return near.map((i: number) => index.segments[i]);
  }
  function containsLake(block: {bbox: number[]; poly: ArrayLike<number>}, site: InstanceType<typeof Site>): boolean {
    if (!site.fine) return false;
    const { kind, nf, cf } = site.fine, [left, top, right, bottom] = block.bbox;
    const firstX = Math.max(0, Math.ceil((left + site.half) / cf));
    const firstY = Math.max(0, Math.ceil((top + site.half) / cf));
    const lastX = Math.min(nf - 1, Math.floor((right + site.half) / cf));
    const lastY = Math.min(nf - 1, Math.floor((bottom + site.half) / cf));
    for (let y = firstY; y <= lastY; y++) for (let x = firstX; x <= lastX; x++)
      if (kind[y * nf + x] === 4 && pointInPoly(x * cf - site.half, y * cf - site.half, block.poly)) return true;
    return false;
  }
  // 从原有街坊和逐户建筑的占地推演遗存。时间只改变保存程度，城廓与街址固定。
  function weatherCity(state: any, record: any): void {
    const { site, skeleton: sk } = state;
    const { decay, years } = record;
    const rand = rng(hash32(sk.params.seed, "weathering"));
    const plots: any[] = [], foundations: number[] = [], roofs: number[] = [], walls: number[] = [], lanes: any[] = [], trees = Array.from(sk.trees);
    const labels = sk.labels.filter((l: any) => l.kind === "river");
    const radius = sk.sitePlan.radius;
    for (const block of sk.blocks) {
      if (block.village) continue;
      const civic = block.kind === BLOCK_KIND.civic || block.estateMember;
      const poly = block.poly;
      plots.push({ poly, civic });
      const parts = block.housingRoofs?.parts || block.landmarkDetail?.parts || [];
      for (let i = 0; i < parts.length; i += 8) {
        const survival = rand(), growth = rand(), size = rand();
        const x = (parts[i] + parts[i+4]) / 2, y = (parts[i+1] + parts[i+5]) / 2;
        if (years < 120 && survival > .64 + years * .003) roofs.push(...parts.subarray(i,i+8));
        else if (survival > decay * (civic ? .35 : .74)) foundations.push(...parts.subarray(i,i+8));
        if (growth < decay * .55 && supportsTrees(site,x,y) && !site.wet(x,y,6))
          trees.push(x,y,2.1+size*4);
      }
    }
    for (const wall of sk.fort?.walls || []) {
      const q = wall.pts;
      for (let i=0; i < q.length - (wall.closed ? 0 : 2); i+=2) {
        const j = (i+2)%q.length;
        const dx = q[j]-q[i], dy = q[j+1]-q[i+1], len = Math.hypot(dx,dy);
        const count = Math.ceil(len/10);
        for (let k=0; k<count; k++) {
          const a=k/count, b=(k+1)/count;
          const x=q[i]+a*dx, y=q[i+1]+a*dy;
          const preservation = rand() + .2*Math.sin(x*.056+y*.029);
          if (preservation < .06 + .54*decay || site.wet(x,y,2)) continue;
          walls.push(x,y,q[i]+b*dx,q[i+1]+b*dy);
        }
      }
    }
    for (const road of sk.roads) {
      const [x,y] = road.pts;
      if (!road.bridge && Math.hypot(x-sk.center[0],y-sk.center[1]) < radius*1.4 &&
          (road.cls === 0 || rand() > decay*.72)) lanes.push(road);
    }
    const central = plots.filter((p: any) => p.civic).sort((a: any,b: any) => area(b.poly)-area(a.poly))[0];
    if (central) {
      const [x,y] = centroidOf(central.poly);
      labels.push({kind:"landmark",signature:true,x,y,text:record.wasCapital ? "宫殿台基" : "公廨遗址"});
    }
    if (sk.fort?.gates.length) {
      const {x,y} = sk.fort.gates[0];
      labels.push({kind:"landmark",signature:true,x,y,text:"城门遗址"});
    }
    sk.remnants = { plots, foundations: Float32Array.from(foundations), roofs: Float32Array.from(roofs),
      walls: Float32Array.from(walls), width: sk.fort?.wallW, lanes, decay };
    sk.trees = Float32Array.from(trees);
    sk.fields = { pts: new Float32Array(), off: new Uint32Array(), tone: new Uint8Array() };
    sk.furrows = new Float32Array();
    sk.hedges = new Float32Array();
    sk.boats = new Float32Array();
    sk.lights = new Float32Array();
    sk.fort = null;
    sk.labels = labels;
    sk.blocks = [];
    sk.bridges = [];
    sk.roads = [];
    sk.docks = [];
    sk.streets = [];
  }
  function homeArea(q: ArrayLike<number>, i: number, roof: number): number {
    const ax = q[i+2] - q[i], ay = q[i+3] - q[i+1], bx = q[i+6] - q[i], by = q[i+7] - q[i+1];
    // 毡帐和圆舍的外接方形仅用于碰撞，实际居住面积按短边内切圆计算。
    if (roof === ROOF.ger || roof === ROOF.hut) return Math.PI / 4 * Math.min(ax*ax + ay*ay, bx*bx + by*by);
    return Math.abs(ax*by - ay*bx);
  }
  interface TownHome {
    heights: Uint8Array;
    parts: { index: number; area: number; minimum: number }[];
    density: number;
    top: number;
    round: boolean;
    ledge?: boolean;
  }
  function measureHomes(detail: {
    parts: Float32Array; partH: Uint8Array; partBld: Uint32Array; partTone: Uint8Array;
    partRoof: Uint8Array; shopFronts?: number[];
  }, density: number) {
    const homes: TownHome[] = [];
    let footprint = 0, floorArea = 0, last = -1;
    for (let k = 0; k < detail.partH.length; k++) {
      const height = detail.partH[k], floors = height - (detail.shopFronts?.includes(k) ? 1 : 0);
      if (detail.partTone[k] === 6 || floors < 1) continue;
      const roof = detail.partRoof[k], a = homeArea(detail.parts, 8*k, roof);
      if (last !== detail.partBld[k]) {
        last = detail.partBld[k];
        homes.push({ heights: detail.partH, parts: [], density, top: 0, round: false });
      }
      const home = homes[homes.length-1];
      home.parts.push({ index: k, area: a, minimum: height - floors + 1 });
      home.top = Math.max(home.top, height);
      home.round ||= roof === ROOF.ger || roof === ROOF.hut;
      footprint += a;
      floorArea += a * floors;
    }
    return { homes, footprint, floorArea };
  }
  // 以当地实际能盖出的富余楼面估计周转空间。快速增长会吸收空房，老街区保留更多存量。
  function housingTarget(city: { population: number; housingHistory?: { prior: number; recent: number; age: number } },
      floorArea: number, areaPerPerson: number): number {
    const stock = housingStock(city) * areaPerPerson;
    const history = city.housingHistory;
    const maturity = history ? Math.min(1, history.age / 60) : .5;
    const settled = history && city.population > 0 ? Math.min(1, history.prior / city.population) : 1;
    const spare = Math.max(0, floorArea - stock);
    return stock + stock * spare / Math.max(1, floorArea + stock) * (.14 + .16 * maturity) * settled;
  }
  // 按完整住宅估空置，三口之家住一套四人住宅时没有空房。容量另按人均面积计。
  function housingOccupancy(population: number, floorArea: number, household: number, unitArea: number) {
    const units = floorArea > 0 ? Math.max(1, Math.round(floorArea / unitArea)) : 0;
    const vacant = Math.max(0, units - Math.ceil(population / household));
    return { units, vacant, vacancy: units ? vacant / units : 0 };
  }
  // 地块和占地不变，同一座房的各段同步增减。圆舍、仓房与底层店铺不占可调层。
  function balanceHomes(homes: TownHome[], floorArea: number, required: number, maxHeight: number): number {
    if (required <= 0 || floorArea === required) return floorArea;
    const step = floorArea < required ? 1 : -1;
    homes.sort((a,b) => step * (b.density - a.density));
    const cliffCity = homes.some(home => home.ledge);
    const rounds = step < 0 ? 3 : cliffCity ? 4 : 2;
    for (let level = 0; level < rounds; level++) {
      for (const home of homes) {
        if (home.round) continue;
        // The valley floor can carry extra storeys too. Keep the sparse
        // outer settlements lower, rather than lifting every roof together.
        const limit = home.ledge ? 5 : cliffCity ? Math.max(maxHeight, home.density>.7 ? 5 : 4) : maxHeight;
        if (step > 0 && home.top >= limit) continue;
        // 单层厢房保留，正屋仍可减层。商住楼至少保留一层商铺和一层住房。
        const eligible = step > 0 ? home.parts : home.parts.filter(part => home.heights[part.index] > part.minimum);
        const area = eligible.reduce((sum, part) => sum + part.area, 0);
        if (!area || step < 0 && floorArea - area < required) continue;
        for (const part of eligible) home.heights[part.index] += step;
        home.top += step;
        floorArea += step * area;
        if (step > 0 && floorArea >= required) return floorArea;
      }
    }
    return floorArea;
  }
  function prepareOverview(state2: any) {
    const details = new Map<number, ReturnType<typeof blockDetail>>();
    const sk=state2.skeleton, city=state2.site.input.city;
    const residential=sk.sitePlan?.kind==="city" && !city.heritage && !city.fort && !city.treeCity;
    // 户均按 4 人、每户 44 平方米楼面估算。统计以实际绘出的住宅为准，不改写推演人口。
    const household=4, unitArea=44, required=city.population*unitArea/household;
    const camp = ["nomad", "tribal", "primitive"].includes(state2.params.regime);
    const stock = camp ? city.population : housingStock(city);
    // 公共院落可能沿用原宅地的编号和类型，但没有可以分给住户的地面。
    const localPlot = (b: { kind: number; village?: boolean; suburb?: boolean; courtFrame?: unknown }) =>
      !b.courtFrame && (!b.village || b.suburb) &&
      (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.harbor || b.kind === BLOCK_KIND.ribbon);
    let land = 0;
    for (const b of sk.blocks) if (localPlot(b)) land += b.area;
    let homesLeft=residential && !camp && stock<500 ? Math.ceil(stock/household) : Infinity;
    const homes: TownHome[] = [], p = state2.params;
    const ordinary = residential && stock > 0 && !city.wonderCity && !city.magicCity && !city.deep && !city.refuge;
    let footprint=0, floorArea=0;
    const plots: { id: number; measured: ReturnType<typeof measureHomes> }[] = [];
    for (const block of state2.skeleton.blocks) {
      if (block.kind === BLOCK_KIND.civic && (block.assembly || block.stronghold)) {
        const detail2 = blockDetail(state2, block);
        block.landmarkDetail = detail2;
        details.set(block.id, detail2);
        continue;
      }
      if (block.kind !== BLOCK_KIND.res && block.kind !== BLOCK_KIND.harbor && block.kind !== BLOCK_KIND.ribbon) continue;
      const local = residential && localPlot(block);
      if(local && Number.isFinite(homesLeft)) block.homeLimit=Math.max(0,homesLeft);
      if (local && camp && land > 0) {
        const need = required - floorArea;
        if (need <= 0) block.homeLimit = 0;
        // 沿岸和狭角常放不下整户，给当前地块留少量余量，下一块按实际缺口重新分配。
        else block.campCoverage = Math.min(1, 1.1 * need / land);
      }
      let detail = blockDetail(state2, block);
      if (local) {
        let measured = measureHomes(detail, block.density);
        if (block.terrace) for (const house of measured.homes) house.ledge = true;
        // 实测楼面不足时，用较窄的临街开间重排当前住宅地，仍按原地界、坡度和道路退让验收。
        const target = (required - floorArea) * block.area / Math.max(1, land);
        if (ordinary && cottageShare(stock) < 1 && !camp && block.kind === BLOCK_KIND.res && block.homeLimit !== 0 &&
            !block.riverFrontage && !block.estateMember && measured.floorArea < target) {
          const params = { ...p, lotFront: Math.min(10, p.lotFront), sideGap: Math.min(.85, p.sideGap),
            coverage: Math.max(.55, p.coverage), smallScale: 0 };
          const compact = blockDetail({ ...state2, params }, block);
          const next = measureHomes(compact, block.density);
          if (next.floorArea > measured.floorArea) {
            detail = compact;
            measured = next;
          }
        }
        land -= block.area;
        footprint += measured.footprint;
        floorArea += measured.floorArea;
        homesLeft -= measured.homes.length;
        plots.push({id: block.id, measured});
      }
      details.set(block.id, detail);
    }
    const target = housingTarget(city, floorArea, unitArea/household);
    // 若只盖一层也会严重过建，将部分宅地留作院圃。按实际占地分摊，保留街区和沿街首户。
    // 沿用本地建筑原有的楼上住宅比例，优先少盖高层，再收缩占地。
    const upperShare = (floorArea - footprint) / Math.max(1, floorArea);
    const budget = target * (1 - .4 * upperShare);
    let excess = ordinary && !camp && cottageShare(stock) < 1 ? Math.max(0, footprint-budget) : 0;
    let remaining = footprint;
    for (const plot of plots) {
      const block = sk.blocks[plot.id], old = plot.measured;
      const count = old.homes.length;
      const reduce = Math.min(count-1, Math.round(count * excess / Math.max(1,remaining)));
      remaining -= old.footprint;
      // 沿路小镇常每块只有一座合院。先把过大的院落改为小户，不能直接撤掉街区。
      const householdLots = excess > 0 && stock < 500 && old.footprint > unitArea * 1.5 * count;
      if ((reduce > 0 || householdLots) && block.kind === BLOCK_KIND.res && !block.riverFrontage && !block.estateMember) {
        const detail = blockDetail(state2,{ ...block, homeLimit: householdLots ? count : count-reduce, householdLots });
        const next = measureHomes(detail,block.density);
        const saved = old.footprint-next.footprint;
        if (next.homes.length && saved > 0 && footprint-saved >= budget && floorArea-old.floorArea+next.floorArea >= target) {
          details.set(plot.id, detail);
          plot.measured = next;
          footprint -= saved;
          floorArea += next.floorArea-old.floorArea;
          excess -= saved;
        }
      }
      for (const home of plot.measured.homes) homes.push(home);
    }
    for (const block of sk.blocks) {
      const detail = details.get(block.id);
      if (!detail || block.kind === BLOCK_KIND.civic) continue;
      block.housingRoofs = { parts: detail.parts, tone: detail.partTone };
      if (block.openRiverbank || containsLake(block, state2.site)) block.bankLots = { pts: detail.lots, off: detail.lotOff, kind: detail.lotKind };
    }
    if(residential) {
      if (!camp && (ordinary || city.deep?.kind === "seabed" || sk.stats.terraces?.wards)) {
        const max = p.tradition === "arctic" ? 2 : Math.max(3, p.storeys[1]);
        floorArea = balanceHomes(homes, floorArea, floorArea < required ? required : Math.min(floorArea, target), max);
      }
      if (sk.stats.terraces?.wards) for (const block of sk.blocks) if (block.terrace) {
        const heights = details.get(block.id).partH;
        (block.terrace as TerraceWard).homes.forEach((home, i) => { home.floors = heights[i]; });
      }
      const buildings = homes.length;
      const capacity=Math.round(floorArea*household/unitArea);
      const occupancy = housingOccupancy(city.population, floorArea, household, unitArea);
      sk.stats.housing={buildings,footprint:Math.round(footprint),floorArea:Math.round(floorArea),
        meanFloors:footprint?floorArea/footprint:0,capacity,household,unitArea,
        population:city.population,history:city.housingHistory,...occupancy};
    }
    return details;
  }
  function blockTreesClear(st: any, trees: any): any {
    if (!trees.length) return trees;
    const clear = st.waterClear || (st.waterClear = channelClearance(st.skeleton?.creeks || [], st.skeleton?.fort?.moats || []));
    const out: any[] = [];
    for (let i = 0; i < trees.length; i += 3) if (clear(trees[i], trees[i + 1], trees[i + 2])) out.push(trees[i], trees[i + 1], trees[i + 2]);
    return out;
  }
  // A road or bank can cut through the neck of a concave plot. clipHalf keeps
  // the old vertex order, so its closing edges may cross the removed ground.
  // Pair exits and entries along the cut and keep the largest connected lot.
  function clipParcel(poly: number[], x: number, y: number, nx: number, ny: number): number[] {
    const q = dedupe(clipHalf(poly, x, y, nx, ny));
    const onCut = (i: number) => Math.abs((q[i] - x) * nx + (q[i + 1] - y) * ny) < 1e-6;
    const exits: number[] = [], entries: number[] = [];
    for (let i = 0; i < q.length; i += 2) {
      if (!onCut(i)) continue;
      const prev = onCut((i + q.length - 2) % q.length), next = onCut((i + 2) % q.length);
      if (!prev && next) exits.push(i);
      if (prev && !next) entries.push(i);
    }
    if (exits.length < 2) return q;
    const along = (a: number, b: number) => (q[a] - q[b]) * ny - (q[a + 1] - q[b + 1]) * nx;
    exits.sort(along);
    entries.sort(along);
    const joins = new Map(exits.map((exit, i) => [exit, entries[i]]));
    const seen = new Set<number>();
    let best: number[] = [];
    for (let i of entries) {
      const ring: number[] = [];
      while (!seen.has(i)) {
        seen.add(i);
        ring.push(q[i], q[i + 1]);
        i = joins.get(i) ?? (i + 2) % q.length;
      }
      if (ring.length >= 6 && Math.abs(area(ring)) > Math.abs(area(best))) best = ring;
    }
    return best;
  }
  function dryPublicParcel(site: any, poly: number[]): number[] | null {
    if (site.polyDry(poly, 0.3, 1.5)) return poly;
    const fine = site.fine;
    if (!fine) return null;
    const landDistance = (x: number, y: number) => fine.cd ? Math.min(site.fbil(fine.wd, x, y), site.fbil(fine.cd, x, y) - 0.5) : site.fbil(fine.wd, x, y);
    for (let cut = 0; cut < 4; cut++) {
      let closest = Infinity, x = 0, y = 0;
      for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
        const dx = poly[i] - poly[j], dy = poly[i + 1] - poly[j + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 1.5));
        for (let k = 0; k <= steps; k++) {
          const px = poly[j] + dx * k / steps, py = poly[j + 1] + dy * k / steps;
          const distance = landDistance(px, py);
          if (distance < closest) {
            closest = distance;
            x = px;
            y = py;
          }
        }
      }
      const h = Math.max(1, fine.cf * 0.5);
      const dx = landDistance(x + h, y) - landDistance(x - h, y);
      const dy = landDistance(x, y + h) - landDistance(x, y - h);
      const length = Math.hypot(dx, dy);
      if (length < 0.05) return null;
      const offset = Math.max(0.25, 0.75 - closest), nx = dx / length, ny = dy / length;
      poly = clipParcel(poly, x + nx * offset, y + ny * offset, nx, ny);
      if (poly.length < 6 || area(poly) < 20 || !isSimple(poly)) return null;
      if (site.polyDry(poly, 0.3, 1.5)) return poly;
    }
    return null;
  }
  function blockDetail(st: any, b: any): any {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const p = st.params, R = rng(hash32(p.seed, "block", b.id, Math.round(b.bbox[0] * 10), Math.round(b.bbox[1] * 10)));
    const o: any = { parts: [], bld: [], roof: [], axis: [], tone: [], h: [], walls: [], doors: [], yards: [], yardKind: [], trees: [], lanes: [], stalls: [], lots: [], lotOff: [], lotKind: [], nb: 0 };
    const blockPoly: any = Array.from(b.poly);
    const ctx: any = { st, p, R, o, b, wallSegments: wallsNearBlock(st, b) };
    if (b.kind === BLOCK_KIND.harbor) {
      const [x,y] = centroidOf(b.poly);
      let distance = Infinity;
      for (const {kind,poly:q} of st.skeleton.docks) {
        if (kind !== "pier" || Math.hypot(q[4]-q[2],q[5]-q[3]) < 6.5) continue;
        distance = Math.min(distance,Math.hypot(x-(q[0]+q[6])/2,y-(q[1]+q[7])/2));
      }
      // 大货栈就近成组，普通渡头和港区边缘以商铺、住宅为主。
      ctx.storageShare = .24 + .56*clamp((155-distance)/95,0,1);
    }
    const singleLot = b.courtFrame || b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.market || b.kind === BLOCK_KIND.garden;
    const ground = singleLot && !b.assembly?.parcel ? clearRoads(ctx, { poly: blockPoly })?.poly : blockPoly;
    const poly = ground && (b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.garden) ? dryPublicParcel(st.site, ground) : ground;
    if (b.terrace) {
      for (const home of (b.terrace as TerraceWard).homes) {
        const {x, y, width, depth, angle} = home;
        const ux = Math.cos(angle), uy = Math.sin(angle);
        const a = ux * width/2, d = uy * width/2, e = -uy * depth/2, f = ux * depth/2;
        const lot = [x-a-e, y-d-f, x+a-e, y+d-f, x+a+e, y+d+f, x-a+e, y-d+f];
        pushLot(o, lot, 0);
        addPart(ctx, lot, ROOF.flat, 0, home.tone, home.floors);
        o.nb++;
      }
    } else if (poly && b.homeLimit!==0) {
      if (b.wharfEdge !== undefined) {
        // This parcel already has a surveyed frontage. Hand it directly to the city's house builder.
        const i = b.wharfEdge * 2, j = (i + 2) % 8, dx = poly[j] - poly[i], dy = poly[j + 1] - poly[i + 1];
        const fw = Math.hypot(dx, dy), ux = dx / fw, uy = dy / fw;
        const lot = {poly, ox:poly[i], oy:poly[i+1], ux, uy, vx:-uy, vy:ux, fw, fd:b.area/fw, cls:b.edgeCls[b.wharfEdge], kind:0};
        pushLot(o, poly, 0);
        building(ctx, lot);
      } else if (b.courtFrame) {
        pushLot(o,poly,2);
      } else if (b.riverFrontage) {
        const { roof: roof2, door: door2, pathEnd, angle } = b.riverFrontage;
        pushLot(o, blockPoly, 0);
        const style = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable;
        addPart(ctx, roof2, style, 0, Math.floor(R() * 5), storeys(ctx, b.density));
        o.doors.push(...door2, angle, 1.7);
        const span = Math.hypot(pathEnd[0] - door2[0], pathEnd[1] - door2[1]);
        const nx = (pathEnd[0] - door2[0]) / span, ny = (pathEnd[1] - door2[1]) / span;
        const ax = door2[0] + nx * 1.32, ay = door2[1] + ny * 1.32;
        o.yards.push(door2[0] - ny, door2[1] + nx, door2[0] + ny, door2[1] - nx, ax + ny, ay - nx, ax - ny, ay + nx);
        o.yardKind.push(5);
        o.lanes.push(ax, ay, ...pathEnd, 1.7);
        o.nb++;
      } else if (b.kind === BLOCK_KIND.market) market(ctx, poly);
      else if (b.kind === BLOCK_KIND.civic && !(b.role && !instRole(ctx, poly, b.role === "palace" && p.axes.culture !== "east" ? p.axes.culture === "west" ? "residenz" : "saray" : b.role))) {
        if (!b.role) civic(ctx, poly);
      } else if (b.kind === BLOCK_KIND.garden) {
        pushLot(o, poly, 2);
        publicCourt(ctx, poly);
      } else if ((p.regime === "nomad" || p.regime === "primitive" || p.regime === "tribal" || p.fantasy === "sylvan") && (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.ribbon || b.kind === BLOCK_KIND.harbor) && roundCamp(ctx, blockPoly)) {
      } else {
        const site = st.site, lots: TownStreetLot[] = [];
        const valley = site.fine?.deep && site.input.city.deep && b.kind === BLOCK_KIND.res && !b.village && !b.estateMember;
        const bands = residentialBands(ctx, { poly: blockPoly, cls: b.edgeCls });
        for (const band of bands) for (const part of splitConcave(band.poly, band.cls, 0)) {
          const sub = { ...ctx, b: { ...b, edgeCls: part.cls } };
          // 岩壁前单面临街的宅地，屋后一直用到岩脚。另三面都没有可开门的街道。
          const oneFront = valley && Array.from(part.cls).filter(cls => cls !== 255).length === 1;
          for (const l of oneFront ? strips(sub, part.poly) : subdivide(sub, part.poly)) {
            const l2 = clearRoads(ctx, l);
            if (l2 && site.polyDry(l2.poly, 0.3, 1.5) && !lots.some(old => polysOverlap(old.poly, l2.poly, 0.05))) lots.push(l2);
          }
        }
        if (valley) groupValleyFronts(site, lots);
        // 宅地按街边顺序排列。按剩余街面和道路级别分配临街住宅，避免限额先用完、整排背街全空。
        const frontage = (lot: TownStreetLot) => lot.kind === 2 ? 0 : lot.cls === 0 ? 1.35 : lot.cls === 1 ? 1.1 : 1;
        let streets = b.homeLimit == null ? 0 : lots.reduce((sum, lot) => sum + frontage(lot), 0);
        let credit = 0;
        for (const lot of lots) {
          pushLot(o, lot.poly, lot.kind);
          if (lot.kind === 2 || o.nb - (o.stores || 0) >= b.homeLimit) {
            garden3(ctx, lot.poly);
            continue;
          }
          if (streets > 0) {
            const weight = frontage(lot);
            const left = b.homeLimit - o.nb + (o.stores || 0);
            credit += left * weight / streets;
            streets -= weight;
            if (credit < 0 && left < streets / 1.35) {
              garden3(ctx, lot.poly);
              continue;
            }
            const before = o.nb;
            building(ctx, lot);
            credit -= o.nb - before;
          } else building(ctx, lot);
        }
        if (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.harbor) {
          const plan2 = bankHousing(ctx, lots.map(l => l.poly), fits);
          const roof2 = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable;
          for (const house of plan2) {
            if (o.nb - (o.stores || 0) >= b.homeLimit) break;
            if (!house.sharesLot) pushLot(o, house.poly, 0);
            addPart(ctx, house.poly, roof2, 0, house.tone, b.density > 0.62 ? 2 : 1);
            o.doors.push(...house.door, house.angle, 1.7);
            o.lanes.push(...house.lane);
            o.yards.push(...house.landing);
            o.yardKind.push(5);
            o.nb++;
          }
        }
      }
    }
    const t1 = typeof performance !== "undefined" ? performance.now() : 0;
    return {
      id: b.id,
      lots: Float32Array.from(o.lots),
      lotOff: Uint32Array.from(o.lotOff),
      lotKind: Uint8Array.from(o.lotKind),
      parts: Float32Array.from(o.parts),
      partBld: Uint32Array.from(o.bld),
      partRoof: Uint8Array.from(o.roof),
      partAxis: Uint8Array.from(o.axis),
      partTone: Uint8Array.from(o.tone),
      partH: Uint8Array.from(o.h),
      walls: Float32Array.from(o.walls),
      doors: Float32Array.from(o.doors),
      ...(o.shopDoors ? { shopDoors: o.shopDoors, shopFronts:o.shopFronts } : {}),
      yards: Float32Array.from(o.yards),
      // 游牧聚落里，沿街房屋和寺院后院也保留草地，不绘菜畦。
      yardKind: Uint8Array.from(o.yardKind, p.regime === "nomad" ? (kind: number) => kind === 0 ? 6 : kind : undefined),
      ...(o.civicSurfaces ? { civicSurfaces: o.civicSurfaces } : {}),
      ...(o.civicStreetLinks ? { civicStreetLinks: o.civicStreetLinks } : {}),
      trees: Float32Array.from(blockTreesClear(st, o.trees)),
      lanes: Float32Array.from(o.lanes),
      stalls: Float32Array.from(o.stalls),
      buildings: o.nb,
      ms: +(t1 - t0).toFixed(2)
    };
  }
  interface TownFrontageBlock {
    poly: number[];
    cls: ArrayLike<number>;
  }
  // 大街坊先沿长轴开贯通小巷，再由相邻两条街各分一排宅地。只有两端都接街才切开，
  // 不把分解凹多边形的虚边、岸线或城墙当作街口。每条小巷都先完整验收再写入。
  interface ResidentialBandContext {
    b: { kind: number; density: number; suburb?: boolean; village?: boolean; estateMember?: boolean; openRiverbank?: boolean };
    p: { lotDepth: number; wLane: number; smallScale: number; maxSlope: number };
    st: { site: { slopeAt(x: number, y: number): number } };
    o: { lanes: number[] };
  }
  function residentialBands(c: ResidentialBandContext, part: TownFrontageBlock): TownFrontageBlock[] {
    const { p, b } = c;
    const depth = p.lotDepth;
    if (b.kind !== BLOCK_KIND.res || b.village || b.suburb || b.estateMember ||
        b.openRiverbank || p.smallScale >= .9 || area(part.poly) < 9 * depth * depth) return [part];
    const ob = obb(part.poly);
    if (!ob) return [part];
    const pitch = depth * (3 - b.density + 1.4 * p.smallScale) + p.wLane;
    if (2 * ob.hv < 1.5 * pitch) return [part];
    const along = splitAlongStreets(c,part,ob,pitch);
    // 长巷若途中被水面或坡坎阻断，试从两侧短接。不能穿通的宅地继续留作后院。
    if (along.length > 1) return along;
    return splitAlongStreets(c,part,{...ob,ux:-ob.uy,uy:ob.ux,hu:ob.hv,hv:ob.hu},pitch);
  }
  function splitAlongStreets(c: ResidentialBandContext, part: TownFrontageBlock, ob: GeomObb, pitch: number): TownFrontageBlock[] {
    const { ux, uy, cx, cy, hu, hv } = ob, nx = -uy, ny = ux;
    const { wLane: width, lotDepth: depth, maxSlope } = c.p;
    const count = Math.round(2 * hv / pitch);
    const bands: TownFrontageBlock[] = [];
    let rest = part;
    const tryLane = (v: number): boolean => {
      const x = cx + nx * v, y = cy + ny * v;
      const { poly, cls } = rest;
      const ends: number[] = [];
      for (let i = 0; i < poly.length; i += 2) {
        const j = (i + 2) % poly.length;
        const a = (poly[i]-x)*nx + (poly[i+1]-y)*ny, z = (poly[j]-x)*nx + (poly[j+1]-y)*ny;
        if ((a < 0) === (z < 0)) continue;
        if (cls[i/2] === 255) { ends.length = 0; break; }
        const t = a / (a-z);
        ends.push((poly[i] + t*(poly[j]-poly[i])-x)*ux + (poly[i+1] + t*(poly[j+1]-poly[i+1])-y)*uy);
      }
      if (ends.length !== 2) return false;
      const lo = Math.min(...ends), hi = Math.max(...ends);
      if (hi-lo < Math.max(2 * depth, hu)) return false;
      const ax = x + ux*lo, ay = y + uy*lo, bx = x + ux*hi, by = y + uy*hi;
      const dx = nx * width/2, dy = ny * width/2;
      const lane = [ax-dx,ay-dy,bx-dx,by-dy,bx+dx,by+dy,ax+dx,ay+dy];
      if (!legal(c, lane)) return false;
      for (let u = lo; u < hi; u += 5) {
        if (c.st.site.slopeAt(x+ux*u,y+uy*u) > maxSlope) return false;
      }
      const cut = (side: number): TownFrontageBlock | null => {
        const strip = dedupe(clipHalf(poly,x+side*dx,y+side*dy,side*nx,side*ny));
        if (area(strip) < depth * (hi-lo) || !isSimple(strip) || !insideBlock(strip,poly)) return null;
        const edges: number[] = [];
        for (let i=0; i<strip.length; i+=2) {
          const j = (i+2)%strip.length, mx = (strip[i]+strip[j])/2, my = (strip[i+1]+strip[j+1])/2;
          let kind = 3;
          for (let k=0; k<poly.length; k+=2) {
            const l = (k+2)%poly.length;
            if (distPtSeg(mx,my,poly[k],poly[k+1],poly[l],poly[l+1]) < .05) { kind = cls[k/2]; break; }
          }
          edges.push(kind);
        }
        return { poly:strip, cls:edges };
      };
      const first = cut(-1), next = cut(1);
      if (!first || !next) return false;
      bands.push(first);
      c.o.lanes.push(ax,ay,bx,by,width);
      rest = next;
      return true;
    };
    // 巷口可挪动约半户进深，绕开狭角、陡坡和水沟。两侧应留出完整的宅地。
    const spacing = 2 * hv / count;
    const shift = Math.min(spacing * .18, depth * .55);
    for (let row = 1; row < count; row++) {
      const v = spacing * row - hv;
      if (!tryLane(v) && !tryLane(v - shift)) tryLane(v + shift);
    }
    bands.push(rest);
    return bands;
  }
  function splitConcave(poly: number[], cls: ArrayLike<number>, depth: number): TownFrontageBlock[] {
    const n = poly.length / 2;
    if (depth > 5 || n < 4) return [{ poly, cls }];
    let ri = -1, worst = -0.38;
    for (let i = 0; i < n; i++) {
      const a2 = (i - 1 + n) % n, b = (i + 1) % n, e1x = poly[i * 2] - poly[a2 * 2], e1y = poly[i * 2 + 1] - poly[a2 * 2 + 1], e2x = poly[b * 2] - poly[i * 2], e2y = poly[b * 2 + 1] - poly[i * 2 + 1];
      if (Math.hypot(e1x, e1y) < 3 || Math.hypot(e2x, e2y) < 3) continue;
      const ang = Math.atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y);
      if (ang < worst) {
        worst = ang;
        ri = i;
      }
    }
    if (ri < 0) return [{ poly, cls }];
    const a = (ri - 1 + n) % n, vx = poly[ri * 2], vy = poly[ri * 2 + 1];
    let best: any = null;
    const b0 = (ri + 1) % n;
    for (const [dx0, dy0] of [[vx - poly[a * 2], vy - poly[a * 2 + 1]], [vx - poly[b0 * 2], vy - poly[b0 * 2 + 1]]]) {
      const L = Math.hypot(dx0, dy0) || 1, dx = dx0 / L, dy = dy0 / L;
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        if (k === ri || k2 === ri) continue;
        const ax = poly[k * 2], ay = poly[k * 2 + 1], bx = poly[k2 * 2], by = poly[k2 * 2 + 1], sx = bx - ax, sy = by - ay, den = dx * sy - dy * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((ax - vx) * sy - (ay - vy) * sx) / den, u = ((ax - vx) * dy - (ay - vy) * dx) / den;
        if (t <= 0.5 || u < 0 || u > 1) continue;
        if (!best || t < best.t) best = { t, k, x: vx + dx * t, y: vy + dy * t };
      }
    }
    if (!best) return [{ poly, cls }];
    const A: number[] = [], Ac: number[] = [], B: number[] = [], Bc: number[] = [];
    for (let i = ri; ; i = (i + 1) % n) {
      A.push(poly[i * 2], poly[i * 2 + 1]);
      Ac.push(cls[i] === void 0 ? 1 : cls[i]);
      if (i === best.k) break;
    }
    A.push(best.x, best.y);
    Ac[Ac.length - 1] = cls[best.k] === void 0 ? 1 : cls[best.k];
    Ac.push(255);
    B.push(best.x, best.y);
    Bc.push(cls[best.k] === void 0 ? 1 : cls[best.k]);
    for (let i = (best.k + 1) % n; ; i = (i + 1) % n) {
      B.push(poly[i * 2], poly[i * 2 + 1]);
      if (i === ri) {
        Bc.push(255);
        break;
      }
      Bc.push(cls[i] === void 0 ? 1 : cls[i]);
    }
    const out: TownFrontageBlock[] = [];
    for (const [P2, C] of [[A, Ac], [B, Bc]]) {
      if (P2.length < 6 || Math.abs(area(P2)) < 30) continue;
      for (const q of splitConcave(P2, C, depth + 1)) out.push(q);
    }
    return out.length ? out : [{ poly, cls }];
  }
  interface OppositeFrontage {
    poly: number[];
    front: [number, number];
    curb: [number, number, number, number];
  }
  function clearRoads(c: { st: { graph: InstanceType<typeof RoadGraph> } }, lot: any, opposite?: OppositeFrontage[]): any {
    const g = c.st.graph;
    let poly = lot.poly;
    for (let pass = 0; pass < 3; pass++) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        x0 = Math.min(x0, poly[i]);
        x1 = Math.max(x1, poly[i]);
        y0 = Math.min(y0, poly[i + 1]);
        y1 = Math.max(y1, poly[i + 1]);
      }
      let changed = false;
      for (const e of g.edgesNear(x0 - 15, y0 - 15, x1 + 15, y1 + 15)) {
        const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], need = g.ew[e] / 2 + 0.3;
        if (distPolySeg(poly, ax, ay, bx, by) >= need - 0.05) continue;
        const L = Math.hypot(bx - ax, by - ay) || 1;
        let nx = -(by - ay) / L, ny = (bx - ax) / L;
        let ox = ax, oy = ay;
        const tx = (bx - ax) / L, ty = (by - ay) / L;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < poly.length; i += 2) {
          const t = (poly[i] - ax) * tx + (poly[i + 1] - ay) * ty;
          lo = Math.min(lo, t);
          hi = Math.max(hi, t);
        }
        if (lo >= L - 1e-3) {
          nx = tx;
          ny = ty;
          ox = bx;
          oy = by;
        } else if (hi <= 1e-3) {
          nx = -tx;
          ny = -ty;
        }
        let sx = 0, sy = 0;
        for (let i = 0; i < poly.length; i += 2) {
          sx += poly[i];
          sy += poly[i + 1];
        }
        sx /= poly.length / 2;
        sy /= poly.length / 2;
        if ((sx - ox) * nx + (sy - oy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        if (opposite && lo < L - 1e-3 && hi > 1e-3) {
          const x = ox - nx * need, y = oy - ny * need;
          const other = clipParcel(poly, x, y, -nx, -ny);
          if (other.length >= 6) opposite.push({ poly: other, front: [nx, ny], curb: [x, y, bx - nx * need, by - ny * need] });
        }
        poly = clipParcel(poly, ox + nx * need, oy + ny * need, nx, ny);
        changed = true;
        if (poly.length < 6 || area(poly) < 12) return null;
      }
      if (!changed) break;
    }
    return poly === lot.poly ? lot : { ...lot, poly };
  }
  function pushLot(o: any, poly: any, kind: number): void {
    o.lotOff.push(o.lots.length / 2);
    o.lots.push(...poly);
    o.lotKind.push(kind);
  }
  interface TownStreetLot {
    poly: number[];
    ox: number; oy: number; ux: number; uy: number; vx: number; vy: number;
    fw: number; fd: number; cls: number; kind: number;
    valleyEntry?: number;
  }
  function parcelDimensions(q: number[]): number[] {
    return [Math.hypot(q[2]-q[0],q[3]-q[1]), Math.hypot(q[6]-q[0],q[7]-q[1])];
  }
  function subdivide(c: any, poly: number[]): any {
    const { p, R, b } = c, A = area(poly), per = perimeter(poly), inr = 2 * A / per;
    // 小镇沿街的单排矩形地块从街面分户，后院与正屋同属一户。
    if (p.smallScale && b.suburb && b.kind === BLOCK_KIND.res && poly.length === 8) {
      const front = b.edgeCls.findIndex((cls: number) => cls !== 255);
      if (front >= 0 && b.edgeCls.every((cls: number,i: number) => i === front || cls === 255)) {
        const q = Array.from({length:8}, (_,i) => poly[(front * 2 + i) % 8]);
        const [w,d] = parcelDimensions(q);
        const share = cottageShare(housingStock(c.st.site.input.city));
        const pitch = 10.5 * share + Math.max(10, p.lotFront * 1.12) * (1-share);
        const count = Math.max(1, Math.round(w / pitch));
        const ux = (q[2]-q[0])/w, uy = (q[3]-q[1])/w;
        return Array.from({length:count}, (_,i) => {
          const house = subRect(q, i/count, (i+1)/count, 0, 1);
          return {poly:house,ox:house[0],oy:house[1],ux,uy,vx:-uy,vy:ux,fw:w/count,fd:d,cls:b.edgeCls[front],kind:0};
        });
      }
    }
    const dens = b.density, harbor = b.kind === BLOCK_KIND.harbor, WL = b.wealth === void 0 ? 0.5 : b.wealth;
    let D = Math.min(p.lotDepth * (harbor ? 1.1 : 0.8 + 0.4 * dens) * (0.85 + 0.45 * WL), inr * 0.97);
    let ins: any = null;
    for (let k = 0; k < 5 && D > 6; k++) {
      ins = insetEdges(poly, new Array(poly.length / 2).fill(D));
      if (ins) break;
      D *= 0.8;
    }
    const lots: any[] = [];
    if (!ins || D <= 6) return strips(c, poly);
    const n = poly.length / 2, pv = ins.perVertex;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = poly[i * 2], ay = poly[i * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1];
      const Lo = Math.hypot(bx - ax, by - ay);
      if (Lo < 3) continue;
      const cls = b.edgeCls[i] === void 0 ? 1 : b.edgeCls[i];
      const ux = (bx - ax) / Lo, uy = (by - ay) / Lo, vx = -uy, vy = ux;
      if (cls === 255) {
        const q = [ax, ay, bx, by, pv[j * 2], pv[j * 2 + 1], pv[i * 2], pv[i * 2 + 1]];
        const cq = dedupe(q);
        if (cq.length >= 6 && area(cq) > 10) lots.push({ poly: cq, ox: ax, oy: ay, ux, uy, vx, vy, fw: Lo, fd: D, cls, kind: 2 });
        continue;
      }
      const frontage = p.lotFront * (cls === 0 ? 0.85 : cls === 2 ? 1.2 : 1) * (1.2 - 0.35 * dens) * (harbor ? 2 : 1) * (0.68 + 0.95 * WL * WL);
      const f = D < p.span * 1.7 ? Math.min(frontage, Math.max(8, D * (harbor ? 2.4 : 1.45))) : frontage;
      // 分户时为每一间正屋和两侧防火间距留出面宽，避免连续两次偏移挤出一线窄屋。
      const minFront = 3.8 + (p.partyWall ? 0.3 : 1.6 * p.sideGap);
      const k = Math.max(1, Math.min(Math.round(Lo / f), Math.floor(Lo / minFront))), ts = [0];
      for (let q = 1; q < k; q++) {
        const cut = (q + (R() - 0.5) * 0.45) / k;
        ts.push(clamp(cut, ts[q - 1] + minFront / Lo, 1 - (k - q) * minFront / Lo));
      }
      ts.push(1);
      const band = dedupe([ax, ay, bx, by, pv[j * 2], pv[j * 2 + 1], pv[i * 2], pv[i * 2 + 1]]);
      if (band.length < 6 || area(band) < 12) continue;
      for (let q = 0; q < k; q++) {
        let pc = band;
        if (q > 0) {
          const t12 = ts[q];
          pc = clipHalf(pc, ax + (bx - ax) * t12, ay + (by - ay) * t12, ux, uy);
        }
        if (q < k - 1) {
          const t2 = ts[q + 1];
          pc = clipHalf(pc, ax + (bx - ax) * t2, ay + (by - ay) * t2, -ux, -uy);
        }
        pc = dedupe(pc);
        if (pc.length < 6 || area(pc) < 12 || !isSimple(pc)) continue;
        const t1 = ts[q], A1x = ax + (bx - ax) * t1, A1y = ay + (by - ay) * t1;
        lots.push({ poly: pc, ox: A1x, oy: A1y, ux, uy, vx, vy, fw: Lo * (ts[q + 1] - t1), fd: D, cls, kind: 0 });
      }
    }
    const inner = ins.inner;
    if (area(inner) > 30) {
      if (p.deadEndLanes > 0 && area(inner) > 700 && R() < p.deadEndLanes) return disjoint(laneSplit(c, poly, lots.filter((l: any) => insideBlock(l.poly, poly)), inner));
      lots.push({ poly: inner, ox: inner[0], oy: inner[1], ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
    }
    return disjoint(lots.filter((l: any) => insideBlock(l.poly, poly)));
  }
  function disjoint(lots: any[]): any[] {
    const out: any[] = [], bb = (p: number[]) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (let i = 0; i < p.length; i += 2) {
        a = Math.min(a, p[i]);
        c = Math.max(c, p[i]);
        b = Math.min(b, p[i + 1]);
        d = Math.max(d, p[i + 1]);
      }
      return [a, b, c, d];
    };
    const boxes: any[] = [];
    for (const l of lots) {
      const B = bb(l.poly);
      let ok = true;
      for (let k = 0; k < out.length && ok; k++) {
        const C = boxes[k];
        if (B[0] > C[2] || B[2] < C[0] || B[1] > C[3] || B[3] < C[1]) continue;
        if (polysOverlap(l.poly, out[k].poly, 0.05)) ok = false;
      }
      if (ok) {
        out.push(l);
        boxes.push(B);
      }
    }
    return out;
  }
  function insideBlock(lot: number[], block: number[]): boolean {
    let cx = 0, cy = 0;
    const m = lot.length / 2;
    for (let i = 0; i < lot.length; i += 2) {
      cx += lot[i];
      cy += lot[i + 1];
    }
    cx /= m;
    cy /= m;
    for (let i = 0; i < lot.length; i += 2) {
      const dx = cx - lot[i], dy = cy - lot[i + 1], L = Math.hypot(dx, dy) || 1;
      if (!pointInPoly(lot[i] + dx / L * 0.05, lot[i + 1] + dy / L * 0.05, block)) return false;
    }
    const n = lot.length, nb = block.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) for (let k = 0, l = nb - 2; k < nb; l = k, k += 2) if (properCross(lot[j], lot[j + 1], lot[i], lot[i + 1], block[l], block[l + 1], block[k], block[k + 1])) return false;
    return true;
  }
  function strips(c: { p: { lotFront: number }; b: { edgeCls: ArrayLike<number> }; R: () => number }, poly: number[]): TownStreetLot[] {
    const { p, R, b } = c, ob = obb(poly);
    if (!ob) return [];
    // 窄街坊只以实际临街边分户。外接框只给进深估计，不能决定正门朝哪边。
    let front = -1, length = 0;
    for (let i = 0; i < poly.length; i += 2) {
      if (b.edgeCls[i / 2] === 255) continue;
      const j = (i + 2) % poly.length;
      const len = Math.hypot(poly[j] - poly[i], poly[j + 1] - poly[i + 1]);
      if (len > length) {
        front = i;
        length = len;
      }
    }
    if (front < 0) return [];
    const end = (front + 2) % poly.length;
    const ux = (poly[end] - poly[front]) / length, uy = (poly[end + 1] - poly[front + 1]) / length;
    const lots: TownStreetLot[] = [], frontage = Math.min(p.lotFront * 1.1, Math.max(7, ob.hv * 2.5));
    const count = Math.max(1, Math.round(length / frontage));
    const behind = clipHalf(poly, poly[front], poly[front + 1], -uy, ux);
    let prev = 0;
    for (let i = 1; i <= count; i++) {
      const next = i === count ? length : length * (i + (R() - 0.5) * 0.3) / count;
      const ox = poly[front] + ux * prev, oy = poly[front + 1] + uy * prev;
      let piece = i === 1 ? behind : clipHalf(behind, ox, oy, ux, uy);
      if (i < count) piece = clipHalf(piece, poly[front] + ux * next, poly[front + 1] + uy * next, -ux, -uy);
      piece = dedupe(piece);
      if (piece.length >= 6 && area(piece) > 15 && isSimple(piece)) {
        lots.push({ poly: piece, ox, oy, ux, uy, vx: -uy, vy: ux, fw: next - prev, fd: ob.hv * 2,
          cls: b.edgeCls[front / 2], kind: 0 });
      }
      prev = next;
    }
    return lots;
  }
  function laneSplit(c: any, poly: number[], lots: any[], inner: number[]): any[] {
    const { p, o } = c, n = poly.length / 2;
    let bi = -1, bl = 0;
    for (let i = 0; i < n; i++) {
      if (c.b.edgeCls[i] === 255) continue;
      const j2 = (i + 1) % n, L2 = Math.hypot(poly[j2 * 2] - poly[i * 2], poly[j2 * 2 + 1] - poly[i * 2 + 1]);
      if (L2 > bl) {
        bl = L2;
        bi = i;
      }
    }
    if (bi < 0) {
      lots.push({ poly: inner, ox: 0, oy: 0, ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
      return lots;
    }
    const j = (bi + 1) % n, ax = poly[bi * 2], ay = poly[bi * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1], L = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / L, uy = (by - ay) / L, vx = -uy, vy = ux, mx = (ax + bx) / 2, my = (ay + by) / 2, wl = Math.max(2.4, p.wLane * 0.85);
    let far = 0;
    for (let k = 0; k < inner.length; k += 2) far = Math.max(far, (inner[k] - mx) * vx + (inner[k + 1] - my) * vy);
    let reach = far - 3;
    if (reach >= 12) {
      // A concave block can have interior lots beyond the first boundary along the lane.
      const proposed = reach, halfWidth = wl / 2;
      for (const offset of [-halfWidth, halfWidth]) {
        const x = mx + ux * offset, y = my + uy * offset;
        const endX = x + vx * proposed, endY = y + vy * proposed;
        for (let k = 0; k < n; k++) {
          if (k === bi) continue;
          const next = (k + 1) % n;
          const cross = segX(x, y, endX, endY, poly[k * 2], poly[k * 2 + 1], poly[next * 2], poly[next * 2 + 1]);
          if (cross) reach = Math.min(reach, proposed * cross[0] - halfWidth);
        }
      }
    }
    if (reach < 12) {
      lots.push({ poly: inner, ox: 0, oy: 0, ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
      return lots;
    }
    const ex = mx + vx * reach, ey = my + vy * reach;
    o.lanes.push(mx, my, ex, ey, wl);
    const out: any[] = [];
    const cutSides = (pl: number[]) => [dedupe(clipHalf(pl, mx + ux * wl / 2, my + uy * wl / 2, ux, uy)), dedupe(clipHalf(pl, mx - ux * wl / 2, my - uy * wl / 2, -ux, -uy))];
    for (const lot of lots) {
      if (distPolySeg(lot.poly, mx, my, ex, ey) > wl / 2 + 0.05) {
        out.push(lot);
        continue;
      }
      // 巷口不一定平分临街地块。截取两侧真正剩下的临街线，右侧另设起点。
      cutSides(lot.poly).forEach((pc, side) => {
        if (pc.length < 6 || area(pc) <= 14) return;
        const sign = side === 0 ? 1 : -1;
        const start = sign * ((lot.ox - mx) * ux + (lot.oy - my) * uy) - wl / 2;
        const end = start + sign * lot.fw * (lot.ux * ux + lot.uy * uy);
        if (start <= 0 && end <= 0) {
          out.push({ ...lot, poly: pc, kind: 2 });
          return;
        }
        const lo = start < 0 ? lot.fw * start / (start - end) : 0;
        const hi = end < 0 ? lot.fw * start / (start - end) : lot.fw;
        const [ox, oy] = W(lot, lo, 0);
        out.push({ ...lot, poly: pc, ox, oy, fw: hi - lo });
      });
    }
    const sides = cutSides(inner);
    sides.forEach((half, si) => {
      if (half.length < 6 || area(half) < 20) return;
      const sg = si === 0 ? 1 : -1;
      const f = p.lotFront * 1.05;
      let s0 = Infinity, s1 = -Infinity;
      for (let k2 = 0; k2 < half.length; k2 += 2) {
        const s = (half[k2] - mx) * vx + (half[k2 + 1] - my) * vy;
        s0 = Math.min(s0, s);
        s1 = Math.max(s1, s);
      }
      const k = Math.max(1, Math.round((s1 - s0) / f));
      for (let q = 0; q < k; q++) {
        const a = s0 + (s1 - s0) * q / k, z = s0 + (s1 - s0) * (q + 1) / k;
        let pc = clipHalf(half, mx + vx * a, my + vy * a, vx, vy);
        pc = dedupe(clipHalf(pc, mx + vx * z, my + vy * z, -vx, -vy));
        if (pc.length < 6 || area(pc) < 15) continue;
        const s = sg > 0 ? z : a, oxp = mx + ux * sg * wl / 2 + vx * s, oyp = my + uy * sg * wl / 2 + vy * s;
        out.push({ poly: pc, ox: oxp, oy: oyp, ux: -vx * sg, uy: -vy * sg, vx: ux * sg, vy: uy * sg, fw: z - a, fd: 40, cls: 3, kind: 3 });
      }
    });
    return out;
  }
  function dedupe(p: number[]): number[] {
    const o: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const n = o.length;
      if (n && Math.hypot(o[n - 2] - p[i], o[n - 1] - p[i + 1]) < 0.05) continue;
      o.push(p[i], p[i + 1]);
    }
    if (o.length >= 4 && Math.hypot(o[0] - o[o.length - 2], o[1] - o[o.length - 1]) < 0.05) o.length -= 2;
    return o;
  }
  function spanAt(lot: TownStreetLot, v: number): number[] {
    const P2 = lot.poly, n = P2.length;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ua = (P2[j] - lot.ox) * lot.ux + (P2[j + 1] - lot.oy) * lot.uy, va = (P2[j] - lot.ox) * lot.vx + (P2[j + 1] - lot.oy) * lot.vy;
      const ub = (P2[i] - lot.ox) * lot.ux + (P2[i + 1] - lot.oy) * lot.uy, vb = (P2[i] - lot.ox) * lot.vx + (P2[i + 1] - lot.oy) * lot.vy;
      if ((va - v) * (vb - v) > 0 || va === vb) {
        if (va === vb && va === v) {
          lo = Math.min(lo, ua, ub);
          hi = Math.max(hi, ua, ub);
        }
        continue;
      }
      const u = ua + (ub - ua) * (v - va) / (vb - va);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
    return [lo, hi];
  }
  function usable(lot: TownStreetLot, v0: number, v1: number): number[] {
    let lo = -Infinity, hi = Infinity;
    for (const v of [v0, (v0 + v1) / 2, v1]) {
      const s = spanAt(lot, v);
      lo = Math.max(lo, s[0]);
      hi = Math.min(hi, s[1]);
    }
    return [lo, hi];
  }
  function depthRange(lot: TownStreetLot): number[] {
    let lo = Infinity, hi = -Infinity;
    const P2 = lot.poly;
    for (let i = 0; i < P2.length; i += 2) {
      const v = (P2[i] - lot.ox) * lot.vx + (P2[i + 1] - lot.oy) * lot.vy;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [lo, hi];
  }
  function W(lot: TownStreetLot, u: number, v: number): [number, number] {
    return [lot.ox + lot.ux * u + lot.vx * v, lot.oy + lot.uy * u + lot.vy * v];
  }
  function rectW(lot: TownStreetLot, u0: number, u1: number, v0: number, v1: number): number[] {
    const a = W(lot, u0, v0), b = W(lot, u1, v0), cc = W(lot, u1, v1), d = W(lot, u0, v1);
    return [a[0], a[1], b[0], b[1], cc[0], cc[1], d[0], d[1]];
  }
  function withinLot(lot: ArrayLike<number>, q: ArrayLike<number>): boolean {
    for (let i = 0; i < 8; i += 2) if (!pointInPoly(q[i], q[i + 1], lot)) return false;
    const n = lot.length;
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8;
      for (let k = 0, l = n - 2; k < n; l = k, k += 2) if (segX(q[i], q[i + 1], q[j], q[j + 1], lot[l], lot[l + 1], lot[k], lot[k + 1], -1e-6)) return false;
    }
    return true;
  }
  function fits(c: any, lot: any, q: number[]): boolean {
    return withinLot(lot,q) && legal(c,q);
  }
  function legal(c: any, q: number[]): boolean {
    for (const [ax, ay, bx, by, clearance] of c.wallSegments || []) {
      if (distPolySeg(q, ax, ay, bx, by) < clearance) return false;
    }
    const s = c.st.site;
    if (!s.polyDry(q, 1.5, 3)) return false;
    if (s.hasSnow) for (let i = 0; i < 8; i += 2) {
      if (s.snowAt(q[i], q[i + 1])) return false;
    }
    let sl = 0;
    if (c.b.wharfEdge !== undefined && s.fine) {
      // A coarse slope cell straddles the shipping channel. Sample the actual dry roof footprint.
      const center=centroidOf(q), z=s.groundAt(...center);
      for(let i=0;i<8;i+=2){const d=Math.hypot(q[i]-center[0],q[i+1]-center[1]);
        sl=Math.max(sl,Math.abs(s.groundAt(q[i],q[i+1])-z)/Math.max(1,d));}
    } else for (let i = 0; i < 8; i += 2) sl = Math.max(sl, s.slopeAt(q[i], q[i + 1]));
    if (sl > c.p.maxSlope * 1.25) return false;
    const g = c.st.graph;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      x0 = Math.min(x0, q[i]);
      x1 = Math.max(x1, q[i]);
      y0 = Math.min(y0, q[i + 1]);
      y1 = Math.max(y1, q[i + 1]);
    }
    for (const e of g.edgesNear(x0 - 15, y0 - 15, x1 + 15, y1 + 15)) {
      const a = g.ea[e], b = g.eb[e];
      if (distPolySeg(q, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + 0.3) return false;
    }
    return true;
  }
  function addIn(c: any, poly: ArrayLike<number>, q: number[], roof2: number, axis: number, tone: number, h: number): boolean {
    if (fits(c, poly, q)) {
      addPart(c, q, roof2, axis, tone, h);
      return true;
    }
    return false;
  }
  function addPart(c: any, q: number[], roof2: number, axis: number, tone: number, h: number): void {
    const o = c.o;
    o.parts.push(...q);
    o.bld.push(o.nb);
    o.roof.push(roof2);
    o.axis.push(axis);
    o.tone.push(tone);
    const home = tone!==6 && (c.b.kind===BLOCK_KIND.res || c.b.kind===BLOCK_KIND.harbor || c.b.kind===BLOCK_KIND.ribbon);
    o.h.push(c.p.extraStoreys && home && (!c.b.village || c.b.suburb) ? h+c.p.extraStoreys : h);
  }
  function storeys(c: any, dens: number): number {
    const [a, b] = c.p.storeys;
    return Math.max(1, Math.min(4, Math.round(a + (b - a) * Math.min(1, dens * 1.1 + (c.R() - 0.5) * 0.4))));
  }
  function building(c: any, lot: TownStreetLot): void {
    const { p, R, b } = c;
    {
      const [v0] = depthRange(lot);
      if (Math.abs(v0) > 0.02) lot = { ...lot, ox: lot.ox + lot.vx * v0, oy: lot.oy + lot.vy * v0 };
    }
    const [vmin, vmax] = depthRange(lot), fd = vmax - Math.max(0, vmin);
    if (fd < 5 || lot.fw < 3.5) {
      garden3(c, lot.poly);
      return;
    }
    const harbor = b.kind === BLOCK_KIND.harbor, dens = b.density, culture = p.axes.culture, wood = p.axes.material === "wood", WL = b.wealth === void 0 ? 0.5 : b.wealth;
    const village = c.st.site.input.city;
    const share = cottageShare(housingStock(village));
    // 宽街面、繁盛街区先出现合院和商住楼，窄宅地继续建小屋。
    const cottage = (b.householdLots || share === 1 || share > .45 * dens + .55 * Math.min(1,lot.fw / 24)) &&
      (p.smallScale || village.refuge || village.ancientPort) &&
      (!b.village || b.suburb);
    if (!cottage && p.smallScale && !harbor && (b.suburb || !b.village)) {
      const edge=Math.min(1,Math.hypot(lot.ox-c.st.skeleton.center[0],lot.oy-c.st.skeleton.center[1])/Math.sqrt(p.builtArea/Math.PI));
      if(R()<p.smallScale*edge*edge*(lot.cls<=1 ? .12 : .36)) {
        garden3(c,lot.poly);
        return;
      }
    }
    if (!cottage && p.newTradition && !harbor && R() > Math.min(1, p.coverage + 0.45)) {
      garden3(c, lot.poly);
      return;
    }
    const rich = WL > 0.66 && !b.village, poor = WL < 0.34 && !b.village;
    const g = cottage ? 0.65 : p.partyWall || poor && dens > 0.5 ? 0.15 : p.sideGap * (0.6 + 0.8 * R()) * (rich ? 1.8 : 1);
    // 商街保留连续铺面，近郊和低密度支巷才拿出余地做门前空场。
    const streetLine = culture === "mideast" ? 0.25 : wood ? culture === "west" ? 0.4 + R() * 1.4 : 0.6 + R() * 1 : 0.3;
    const gardenSpace = cottage || harbor || lot.cls === 0 ? 0 : (1 - dens) * Math.min(1, (fd - 5) / 10);
    const sb = streetLine + gardenSpace * (lot.cls === 1 ? 1.4 : 2.6) * (1 - 0.7 * (b.trade || 0));
    const mainRoof = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable, wingRoof = p.roof === "flat" ? ROOF.flat : ROOF.gable;
    const S = p.span, h = Math.min(4, storeys(c, dens) + (poor && dens > 0.7 && R() < 0.4 ? 1 : 0)), placed: number[][] = [];
    const footprint2 = (u0: number, u1: number, v0: number, v1: number) => {
      if (u1 - u0 < 2.4 || v1 - v0 < 2.4) return null;
      const [lo, hi] = usable(lot, v0, v1);
      u0 = Math.max(u0, lo + g);
      u1 = Math.min(u1, hi - g);
      if (u1 - u0 < 2.4) return null;
      const q = rectW(lot, u0, u1, v0, v1);
      return roofFits(q) ? q : null;
    };
    // 长屋的分段角点也要落在可建坡面上。确定门位与院落前，按实际分段逐一校验。
    const roofParts = (q: number[]) => {
      const [w,d] = parcelDimensions(q), along = w>=d;
      const count = Math.ceil(Math.max(w,d)/(3*Math.min(w,d)));
      if (count===1) return null;
      const pitch=1/count, gap=Math.min(.18/Math.max(w,d),pitch*.034);
      const parts=Array.from({length:count},(_,k)=>{
        const start=pitch*k+(k ? gap : 0), end=pitch*(k+1)-(k<count-1 ? gap : 0);
        return along ? subRect(q,start,end,0,1) : subRect(q,0,1,start,end);
      });
      return {parts,along};
    };
    const roofFits = (q: number[]) => fits(c,lot.poly,q) && !roofParts(q)?.parts.some((part: number[])=>!legal(c,part));
    const place = (q: number[], roof2: number, axis: number, tone: number, hh: number = h) => {
      const split=roofParts(q);
      if (!split) addPart(c,q,roof2,axis,tone,hh);
      else {
        const {parts,along}=split;
        for(const [k,part] of parts.entries()) {
          addPart(c,part,roof2,along ? 0 : 1,tone<6 ? (tone+k%2)%6 : tone,hh);
        }
      }
      placed.push(q);
    };
    // 异形地块退界后，门必须落在实际临街檐口。退台较深的住宅补一条入户小径。
    const frontageDoor = (q: number[],position: number,width: number,shop: boolean=false) => {
      const [w,d]=parcelDimensions(q), n=Math.ceil(w/(3*d)), pitch=w/n;
      const u=(q[0]-lot.ox)*lot.ux+(q[1]-lot.oy)*lot.uy;
      const v=(q[0]-lot.ox)*lot.vx+(q[1]-lot.oy)*lot.vy;
      const size=Math.min(width,pitch*.67), margin=size/2+.24;
      for(let k=0;k<n;k++) {
        const at=u+k*pitch+Math.min(pitch-margin,Math.max(margin,pitch*position));
        const [x,y]=W(lot,at,v);
        if (shop) (c.o.shopDoors ||= []).push(c.o.doors.length);
        c.o.doors.push(x,y,Math.atan2(lot.uy,lot.ux),size);
        const r=Math.min(.8,size*.42);
        // 小径用圆头描边，中心线在门槛和地界前各退半个路宽。
        if(v>2*r+.5 && fits(c,lot.poly,rectW(lot,at-r,at+r,.12,v))) {
          const start=W(lot,at,r+.12), end=W(lot,at,v-r-.04);
          if(placed.every(roof=>distPolySeg(roof,...start,...end)>=r))
            c.o.lanes.push(...start,...end,r*2);
        }
      }
    };
    const put = (u0: number, u1: number, v0: number, v1: number, roof2: number, axis: number, tone: number, hh: number = h) => {
      const q = footprint2(u0, u1, v0, v1);
      if (!q) return false;
      place(q, roof2, axis, tone, hh);
      return true;
    };
    // 极小治所、渔庄与冰缘村落按一户一屋安置。地块再大也不把整片空地盖成多层合院。
    if (cottage) {
      const depth=Math.min(6.1 + .7 * WL,fd-sb-.2),[lo,hi]=usable(lot,sb,sb+depth);
      const mid=(lo+hi)/2,hw=Math.min(3.8 + .4 * dens,(hi-lo)*.5);
      const q=footprint2(mid-hw,mid+hw,sb,sb+depth);
      if(q) {
        place(q,mainRoof,0,R.int(6),1);
        frontageDoor(q,.5,1.5);
        c.o.nb++;
      } else garden3(c,lot.poly);
      return;
    }
    let plan2 = "row";
    if (harbor && R() < c.storageShare && lot.fw >= 6 && fd >= 8) plan2 = "warehouse";
    else {
      const w = { ...p.plans };
      if (lot.fw < 11 || fd < 15) w.court = 0;
      if (dens < 0.45) {
        w.detached *= 3;
        w.row *= 0.6;
      }
      if (lot.cls === 0) {
        w.row *= 1.8;
        w.detached *= 0.2;
      }
      if (lot.cls === 3) {
        w.court *= 1.5;
        w.row *= 0.3;
      }
      if (rich) {
        w.court *= culture === "west" ? 1.5 : 3;
        w.detached *= culture === "west" ? 2.5 : 1;
        w.L *= 1.6;
        w.row *= 0.35;
      } else if (poor) {
        w.row *= 2.2;
        w.court *= 0.25;
        w.detached *= dens > 0.5 ? 0.3 : 1.2;
      }
      const trade = b.trade || 0;
      const canShop = lot.cls <= 1 && lot.fw >= 9 && fd >= 20 && (!b.village || b.suburb && trade>0);
      const groundAt = c.st.site.groundAt?.bind(c.st.site);
      const rise = groundAt && fd >= 20 && lot.fw >= 8 ? groundAt(...W(lot, lot.fw / 2, fd * 0.8)) - groundAt(...W(lot, lot.fw / 2, fd * 0.2)) : 0;
      const shop = canShop ? (w.row*.58+w.L*.28)*(.65+2.6*trade) : 0;
      const terrace = Math.abs(rise) > 2.6 ? 0.44 + Math.min(0.5, Math.abs(rise) / 10) : 0;
      const tot = w.row + w.L + w.court + w.detached + shop + terrace;
      let r = R() * tot;
      plan2 = (r -= w.row) < 0 ? "row" : (r -= w.L) < 0 ? "L" : (r -= w.court) < 0 ? "court" : (r -= w.detached) < 0 ? "detached" : r < shop ? "shop" : "terrace";
      if (plan2 === "shop" || plan2 === "terrace") {
        const side = lot.fw * 0.23;
        const frontDepth = Math.min(S * 0.95, fd * 0.36);
        const frontEnd = sb + frontDepth, rear = Math.min(fd - 7, frontEnd + Math.max(4, fd * 0.15));
        const rearEnd = Math.min(fd - 0.9, rear + S * 1.12);
        const front = footprint2(side, lot.fw, sb, frontEnd);
        const back = footprint2(side * (plan2 === "terrace" ? 0.5 : 0.12), lot.fw * 0.91, rear, rearEnd);
        const middle = rectW(lot, side * 0.45, lot.fw * 0.91, frontEnd + 0.45, rear - 0.45);
        if (front && back && rear - frontEnd > 2 && fits(c, lot.poly, middle)) {
          const tone = R.int(6);
          const first=c.o.h.length;
          place(front, wingRoof, plan2 === "shop" ? 0 : 1, tone, h);
          if(plan2==="shop") for(let i=first;i<c.o.h.length;i++) (c.o.shopFronts ||= []).push(i);
          place(back, mainRoof, 0, (tone + 1) % 6, plan2 === "terrace" && rise > 0 ? Math.min(4, h + 1) : h);
          c.o.yards.push(...middle);
          c.o.yardKind.push(plan2 === "shop" ? 5 : 3);
          const laneU = side * 0.5, laneHalf = Math.min(0.8, side * 0.22);
          const laneEnd = frontEnd + Math.min(1.1, (rear - frontEnd) / 2);
          const lane = rectW(lot, laneU - laneHalf, laneU + laneHalf, 1.05, laneEnd);
          if (fits(c, lot.poly, lane)) c.o.lanes.push(...W(lot, laneU, 1.05), ...W(lot, laneU, laneEnd), laneHalf * 2);
          if (plan2 === "terrace") c.o.walls.push(...W(lot, side * 0.45, rear - 0.4), ...W(lot, lot.fw * 0.91, rear - 0.4));
      frontageDoor(front,.5,plan2==="shop" ? 2.8 : 1.5,plan2==="shop");
          c.o.nb++;
          return;
        }
        plan2 = "row";
      }
    }
    const tone0 = R.int(6);
    if (lot.valleyEntry !== undefined && plan2 !== "court") {
      const home = valleyDwelling(lot, lot.valleyEntry, S, fd, q => fits(c, lot.poly, q));
      if (home) {
        const { roof, door, lane } = home;
        place(roof, mainRoof, 0, tone0);
        c.o.doors.push(...door);
        c.o.lanes.push(...lane);
        c.o.nb++;
        return;
      }
    }
    let ok = false, yardFrom = sb;
    let rear: { roof: number[]; door: number; u: number; depth: number; left: boolean } | undefined;
    const across = (wid: number) => culture === "west" && wid <= S * 1.05 && R() < p.ridgeAcross;
    if (plan2 === "warehouse") {
      // 临街先留装卸场，按当地开间并排分仓。每座仓房的门与实际落地的前檐对齐。
      const front = fd >= 13 ? Math.min(5.5, fd * .235) : sb;
      const end = Math.min(fd - 1, front + S * 2.3);
      const [lo, hi] = usable(lot, front, end);
      const left = Math.max(0,lo+g), right = Math.min(lot.fw,hi-g);
      const count = Math.max(1, Math.round((right-left) / Math.max(7.25,S*.97)));
      const gap = wood ? 1.55 : .9;
      const pitch = (right-left+gap)/count, depth = Math.min(end-front,(pitch-gap)*2.35);
      // 深窄地块改作前后两进。后仓门对着前仓右侧的运货通道。
      if (count===1 && right-left>=8.5 && depth>=17) {
        const cross = front+(depth-3)*.45;
        const first = rectW(lot,left,right-3.4,front,cross);
        const back = rectW(lot,left,right,cross+3,front+depth);
        const court = rectW(lot,left,right,cross+.15,cross+2.85);
        if (roofFits(first) && roofFits(back) && fits(c,lot.poly,court)) {
          place(first,wingRoof,1,6,1);
          place(back,wingRoof,0,6,1);
          frontageDoor(first,.5,2.4);
          frontageDoor(back,1-1.7/(right-left),2.4);
          c.o.yards.push(...court);
          c.o.yardKind.push(5);
          ok=true;
        }
      }
      if (!ok) for (let j=0; j<count; j++) {
        const u=left+j*pitch;
        const q=footprint2(u,u+pitch-gap,front,front+depth);
        if (!q) continue;
        place(q,wingRoof,pitch-gap>depth ? 0 : 1,6,1);
        frontageDoor(q,.5,3);
        ok=true;
      }
      if (ok) {
        c.o.stores = (c.o.stores || 0) + 1;
        yardFrom = front + depth;
        if (front >= 3) {
          const yard = rectW(lot,left,right,.6,front-.25);
          if (fits(c,lot.poly,yard)) {
            c.o.yards.push(...yard);
            c.o.yardKind.push(5);
          }
        }
      }
    } else if (plan2 === "court") {
      const isE = culture === "east", wf = (isE ? 0.55 : 0.6) * S, wb = (isE ? 1 : 0.62) * S, ws = (isE ? 0.68 : 0.6) * S;
      const depth = Math.min(fd - sb - (wood ? 2.5 : 1), isE ? S * 3.6 : S * 2.9);
      const vb = sb + depth;
      if (depth > wf + wb + 3.5) {
        const tone = tone0;
        ok = put(0, lot.fw, sb, sb + wf, isE ? ROOF.gable : wingRoof, 0, tone, Math.max(1, h - 1));
        const frontRoof=placed[0];
        ok = put(0, lot.fw, vb - wb, vb, isE ? mainRoof : wingRoof, 0, tone, h) || ok;
        const [lo, hi] = usable(lot, sb + wf, vb - wb), cw = hi - lo - 2 * g;
        if (ok && cw > 2 * ws + 3.5) {
          put(lo, lo + g + ws, sb + wf + 0.1, vb - wb - 0.1, wingRoof, 1, tone, Math.max(1, h - 1));
          put(hi - g - ws, hi, sb + wf + 0.1, vb - wb - 0.1, wingRoof, 1, tone, Math.max(1, h - 1));
        }
        if (ok) {
          const [clo, chi] = usable(lot, sb + wf, vb - wb), cu0 = clo + g + (cw > 2 * ws + 3.5 ? ws : 0) + 0.3, cu1 = chi - g - (cw > 2 * ws + 3.5 ? ws : 0) - 0.3;
          if (cu1 - cu0 > 2) {
            c.o.yards.push(...rectW(lot, cu0, cu1, sb + wf + 0.3, vb - wb - 0.3));
            c.o.yardKind.push(3);
            if (R() < (isE ? 0.7 : 0.85)) tree(c, ...W(lot, (cu0 + cu1) / 2 + (R() - 0.5) * 2, (sb + wf + vb - wb) / 2), Math.min(3.2, (cu1 - cu0) / 3));
          }
          const entrance=culture==="mideast" ? .2+.15*R() : .5;
          if (frontRoof) frontageDoor(frontRoof,entrance,wood ? 3.2 : 2.6);
          else frontageDoor(placed[0],.5,1.7);
          if (isE && wood) put(lot.fw * 0.18, lot.fw * 0.82, vb - wb - 1.6, vb - wb - 0.05, ROOF.shed, 0, 7, 1);
        }
        yardFrom = vb;
      }
      if (!ok) plan2 = "row";
    }
    if (plan2 === "L" || plan2 === "row") {
      const ac = across(lot.fw - 2 * g);
      // 门面窄的房屋适当收进深，宽宅按结构跨度加深，避免整街屋脊和后檐排成同一直线。
      const span = S * clamp(0.76 + 0.24 * lot.fw / p.lotFront, 0.82, 1.16);
      const dm = ac ? Math.min(fd * 0.62, span * 1.75) : Math.min(fd * (0.45 + 0.25 * dens), span * (wood ? 1 : 1.15));
      yardFrom = sb + dm;
      let front = footprint2(0, lot.fw, sb, yardFrom);
      // 独立后户必须有通到街面的侧巷。先试排前后两户，留不出通道就保留整座前屋和后院。
      if (front && plan2 === "row" && poor && dens > 0.45 && vmax - yardFrom > S * 1.2 + 3 &&
          c.o.nb - (c.o.stores || 0) + 1 < (b.homeLimit ?? Infinity)) {
        const v1 = vmax - 0.8, v0 = v1 - Math.min(S * 0.9, (vmax - yardFrom) * 0.5);
        const back = footprint2(0, lot.fw, v0, v1);
        if (back && v0 > yardFrom + 2) {
          const [width, depth] = parcelDimensions(back);
          const start = (back[0] - lot.ox) * lot.ux + (back[1] - lot.oy) * lot.uy;
          let best = 0;
          if (width >= 3.5 && width <= 3 * depth) for (const left of [true, false]) {
            const offset = left ? 1.1 : width - 1.1, u = start + offset;
            const q = left ? footprint2(u + 0.85, lot.fw, sb, yardFrom) : footprint2(0, u - 0.85, sb, yardFrom);
            if (!q) continue;
            const frontage = parcelDimensions(q)[0];
            if (frontage < 3.5 || frontage <= best + 0.05 || !fits(c, lot.poly, rectW(lot, u - 0.7, u + 0.7, 0.12, v0))) continue;
            best = frontage;
            front = q;
            rear = { roof: back, door: offset / width, u, depth: v0, left };
          }
        }
      }
      if (front && parcelDimensions(front)[0] >= 3.2) {
        place(front, ac ? ROOF.gable : mainRoof === ROOF.hip && lot.fw < 10 ? ROOF.gable : mainRoof, ac ? 1 : 0, tone0, h);
        ok = true;
        frontageDoor(placed[0],.3+.4*R(),wood ? 2.8 : 1.8);
        if (wood && culture !== "mideast" && lot.cls <= 1 && R() < 0.45) put(lot.fw * 0.08, lot.fw * 0.92, Math.max(0.2, sb - 1.5), sb - 0.05, ROOF.shed, 0, 7, 1);
        if (plan2 === "L") {
          const [lo, hi] = usable(lot, yardFrom, yardFrom + 4), ww = Math.min(S * 0.75, (hi - lo - 2 * g) * 0.45), wl = Math.min(S * 1.5, fd - dm - sb - 2.5);
          if (ww > 3 && wl > 3) {
            const left = R() < 0.5;
            if (left) put(lo, lo + g + ww, yardFrom + 0.05, yardFrom + wl, wingRoof, 1, tone0, Math.max(1, h - 1));
            else put(hi - g - ww, hi, yardFrom + 0.05, yardFrom + wl, wingRoof, 1, tone0, Math.max(1, h - 1));
            yardFrom += wl;
          }
        }
      }
    }
    if (plan2 === "detached" || !ok) {
      // 先留出一栋房的进深，再让前院和侧院分享余地。收窄的异形宅地按实际屋面逐段试放。
      const fore = sb + (dens < .5 ? 2 + R() * 4 : .5), shift = R() - .5;
      const depth = Math.min(fd - sb - .5, S * (wood ? .95 : 1.05));
      let v0 = sb, dd = depth;
      for (const d of [depth, depth * .72, depth * .54]) {
        if (d < 2.6) break;
        v0 = fore + d + .5 <= fd ? fore : sb;
        const [lo, hi] = usable(lot, v0, v0 + d);
        const side = Math.min(g, Math.max(.5, (hi - lo - S) / 2));
        const width = Math.min(hi - lo - 2 * side, S * 1.35);
        if (width < 3.2) continue;
        const mid = (lo + hi) / 2 + shift * (hi - lo - width - 2 * side) * .6;
        const q = rectW(lot, mid - width / 2, mid + width / 2, v0, v0 + d);
        if (!roofFits(q)) continue;
        place(q, wood && culture !== "mideast" ? ROOF.gable : mainRoof, width >= d ? 0 : 1, tone0, Math.max(1, h - 1));
        dd = d;
        ok = true;
        break;
      }
      if (ok) {
        frontageDoor(placed[0],.5,1.6);
        yardFrom = v0 + dd;
        if (v0 > 2.5) {
          const [left, right] = usable(lot, 0.4, v0 - 0.4);
          const a = Math.max(left, 0) + 0.4, b = Math.min(right, lot.fw) - 0.4;
          const yard = rectW(lot, a, b, 0.4, v0 - 0.4);
          if (b - a > 1 && withinLot(lot.poly, yard)) {
            c.o.yards.push(...yard);
            c.o.yardKind.push(2);
          }
        }
      }
    }
    if (!ok) {
      garden3(c, lot.poly);
      return;
    }
    c.o.nb++;
    if (rear) {
      place(rear.roof, wingRoof, 0, (tone0 + 3) % 6, Math.max(1, h - 1));
      frontageDoor(rear.roof, rear.door, 1.6);
      c.o.nb++;
    }
    const yv0 = yardFrom + 0.6, yv1 = rear ? rear.depth - 1.2 : vmax - 0.6;
    if (yv1 - yv0 > 2.5) {
      let [lo, hi] = usable(lot, yv0, yv1);
      if (rear?.left) lo = Math.max(lo, rear.u + 0.7);
      else if (rear) hi = Math.min(hi, rear.u - 0.7);
      if (hi - lo > 2.5) {
        const kind = rich ? 2 : poor ? 1 : culture === "mideast" && !wood ? 1 : culture === "east" ? R() < 0.5 ? 0 : 2 : R() < 0.6 ? 0 : 2;
        c.o.yards.push(...rectW(lot, lo + 0.4, hi - 0.4, yv0, yv1));
        c.o.yardKind.push(kind);
        const nt = Math.min(rich ? 8 : poor ? 1 : 3, Math.floor((yv1 - yv0) * (hi - lo) / (rich ? 45 : 90)));
        for (let k = 0; k < nt; k++) {
          const [x, y] = W(lot, lo + 1.5 + R() * (hi - lo - 3), yv0 + 1.5 + R() * (yv1 - yv0 - 3));
          if (placed.every(q => !pointInPoly(x, y, q))) tree(c, x, y, 1.6 + R() * 1.8);
        }
      }
    }
    void fence;
  }
  function tree(c: any, x: number, y: number, r: number): void {
    const site = c.st.site;
    if (!site.wet(x, y, r) && supportsTrees(site, x, y)) c.o.trees.push(x, y, r);
  }
  function fence(c: any, lot: any): void {
    const P2 = lot.poly, n = P2.length, cx = P2.reduce((s: number, v: number, i: number) => i % 2 ? s : s + v, 0) / (n / 2), cy = P2.reduce((s: number, v: number, i: number) => i % 2 ? s + v : s, 0) / (n / 2);
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = P2[j], ay = P2[j + 1], bx = P2[i], by = P2[i + 1];
      const va = (ax - lot.ox) * lot.vx + (ay - lot.oy) * lot.vy, vb = (bx - lot.ox) * lot.vx + (by - lot.oy) * lot.vy;
      if (Math.abs(va) < 0.3 && Math.abs(vb) < 0.3) continue;
      const k = 0.25, s = (x: number, y: number) => {
        const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
        return [x + dx / L * k, y + dy / L * k];
      };
      const a = s(ax, ay), b = s(bx, by);
      c.o.walls.push(a[0], a[1], b[0], b[1]);
    }
  }
  function publicCourt(c: any, poly: any): void {
    const ob = obb(poly);
    const plot: any = ob && Math.min(ob.hu, ob.hv) > 7 && fitRect(c, poly, ob.hu * 2, ob.hv * 2, ob);
    if (!plot || area(plot) < 135) {
      scatterTrees(c, poly, 4e-3);
      return;
    }
    const ground = c.st.site, elevations: number[] = [];
    for (let i = 0; i < 8; i += 2) elevations.push(ground.groundAt(plot[i], plot[i + 1]));
    const form = courtForm(
      c.p.axes.culture,
      Math.max(...elevations) - Math.min(...elevations),
      hash32(c.p.seed, "public-court", c.b.id) >>> 0
    );
    const groundKinds: Record<string, number> = { paving: 5, sand: 7, lawn: 6, pool: 4, trees: 6, stair: 3 };
    for (const [u0, u1, v0, v1, kind] of courtPieces(form)) {
      const q = subRect(plot, u0, u1, v0, v1);
      if (kind === "shelter") {
        const culture = c.p.axes.culture;
        const roof2 = culture === "east" ? ROOF.hip : culture === "mideast" ? ROOF.flat : ROOF.gable;
        if (area(q) >= 10 && addIn(c, poly, q, roof2, 0, 2, 1)) c.o.nb++;
      } else if (kind === "wall") {
        c.o.walls.push(q[0], q[1], q[2], q[3]);
      } else {
        c.o.yards.push(...q);
        c.o.yardKind.push(groundKinds[kind]);
        if (kind === "trees") {
          const count = Math.max(2, Math.min(6, Math.floor(Math.hypot(q[2] - q[0], q[3] - q[1]) / 4)));
          for (let i = 0; i < count; i++) {
            const t = (i + 0.5) / count;
            tree(c, q[0] + (q[2] - q[0]) * t + (q[6] - q[0]) / 2, q[1] + (q[3] - q[1]) * t + (q[7] - q[1]) / 2, 2.1);
          }
        }
      }
    }
  }
  function garden3(c: any, poly: any): void {
    const A = area(poly);
    if (A < 20) return;
    if (c.p.axes.culture === "mideast" && c.p.axes.material === "stone") scatterTrees(c, poly, 3e-3);
    else scatterTrees(c, poly, c.p.axes.culture === "east" ? 6e-3 : 9e-3);
  }
  function scatterTrees(c: any, poly: any, density: number): void {
    const A = area(poly), k = Math.min(60, Math.round(A * density)), [x0, y0, x1, y1] = bboxOf(poly);
    for (let i = 0, tries = 0; i < k && tries < k * 6; tries++) {
      const x = x0 + c.R() * (x1 - x0), y = y0 + c.R() * (y1 - y0);
      if (!pointInPoly(x, y, poly)) continue;
      tree(c, x, y, 2 + c.R() * 2.5);
      i++;
    }
  }
  function bboxOf(p: number[]): number[] {
    let a = Infinity, b = Infinity, cc = -Infinity, d = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      a = Math.min(a, p[i]);
      cc = Math.max(cc, p[i]);
      b = Math.min(b, p[i + 1]);
      d = Math.max(d, p[i + 1]);
    }
    return [a, b, cc, d];
  }
  function fitRect(c: any, poly: any, wantU: number, wantV: number, ob: any = obb(poly), cu: number = 0, cv: number = 0): any {
    if (!ob) return null;
    for (let s = 1; s > 0.25; s *= 0.88) {
      const hu = Math.min(wantU / 2, ob.hu * 0.92) * s, hv = Math.min(wantV / 2, ob.hv * 0.92) * s;
      const cx = ob.cx + ob.ux * cu - ob.uy * cv, cy = ob.cy + ob.uy * cu + ob.ux * cv;
      const q = [cx - ob.ux * hu + ob.uy * hv, cy - ob.uy * hu - ob.ux * hv, cx + ob.ux * hu + ob.uy * hv, cy + ob.uy * hu - ob.ux * hv, cx + ob.ux * hu - ob.uy * hv, cy + ob.uy * hu + ob.ux * hv, cx - ob.ux * hu - ob.uy * hv, cy - ob.uy * hu + ob.ux * hv];
      const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      if (fits(c, poly, qq)) return qq;
    }
    return null;
  }
  function subRect(q: number[], a0: number, a1: number, b0: number, b1: number): number[] {
    const ux = q[2] - q[0], uy = q[3] - q[1], vx = q[6] - q[0], vy = q[7] - q[1];
    const P2 = (a: number, b: number) => [q[0] + ux * a + vx * b, q[1] + uy * a + vy * b];
    return [...P2(a0, b0), ...P2(a1, b0), ...P2(a1, b1), ...P2(a0, b1)];
  }
  function market(c: any, poly: any): void {
    const { p, R, o } = c;
    pushLot(o, poly, 4);
    const ob = obb(poly);
    if (!ob) return;
    const culture = p.axes.culture, wood = p.axes.material === "wood";
    const compact = c.b.localMarket || c.st.site.input.city.population < 1e4 && area(poly) < 1500;
    const form = marketForm(ob.hu, ob.hv, area(poly) / (4 * ob.hu * ob.hv), hash32(p.seed, "market-form", c.b.id) >>> 0);
    const hallDepth = wood ? 9 : 11;
    const vHall = form === "aisle" || form === "nodes" ? ob.hv * 0.63 : 0;
    const uHall = form === "rim" ? ob.hu * 0.55 : 0;
    const hall3 = compact || form === "corner" ? null : culture === "mideast" ? fitRect(c, poly, Math.min(70, ob.hu * 1.6), hallDepth, ob, uHall, vHall) : culture === "east" ? fitRect(c, poly, 14, 14, ob, uHall, vHall) : fitRect(c, poly, 26, hallDepth, ob, uHall, vHall);
    if (hall3) {
      if (culture === "mideast") {
        addIn(c, poly, hall3, ROOF.flat, 0, 4, 1);
        const n = Math.max(2, Math.round(Math.hypot(hall3[2] - hall3[0], hall3[3] - hall3[1]) / 12));
        for (let k = 0; k < n; k++) {
          const a = (k + 0.3) / n, b = (k + 0.7) / n;
          addIn(c, poly, subRect(hall3, a, b, 0.22, 0.78), ROOF.dome, 0, wood ? 5 : 4, 2);
        }
      } else addIn(c, poly, hall3, culture === "east" ? ROOF.hip : ROOF.gable, 0, culture === "east" ? 3 : 2, culture === "east" ? 3 : 2);
      o.nb++;
    }
    const margin = compact ? 3 : 5, hu = Math.max(0, ob.hu - margin), hv = Math.max(0, ob.hv - margin), step = compact ? 5.5 : 6.5;
    const stallAt = (a: number, b2: number) => {
      const cx = ob.cx + ob.ux * a - ob.uy * b2, cy = ob.cy + ob.uy * a + ob.ux * b2, s = 1.4 + R() * 0.5;
      const q = [-s, -s, s, -s, s, s, -s, s].map((d, i, pt) => i % 2 ? cy + ob.uy * pt[i - 1] + ob.ux * d : cx + ob.ux * d - ob.uy * pt[i + 1]);
      if (hall3 && polyNear(hall3, cx, cy, s + 2.5) || !fits(c, poly, q)) return;
      o.stalls.push(...q);
    };
    for (const [a, b2] of marketStations(form, hu, hv, step)) {
      if (o.stalls.length && R() < 0.18) continue;
      stallAt(a, b2);
    }
    if (!o.stalls.length && !hall3) for (const a of [0, -hu / 2, hu / 2]) {
      stallAt(a, 0);
      if (o.stalls.length) break;
    }
    tree(c, ob.cx + ob.ux * hu * 0.6, ob.cy + ob.uy * hu * 0.6, 2.8);
  }
  function polyNear(q: number[], x: number, y: number, r: number): boolean {
    return distPolySeg(q, x, y, x, y) < r;
  }
  function civic(c: any, poly: any): void {
    const { p, R, o } = c;
    pushLot(o, poly, 5);
    const ob = obb(poly);
    if (!ob) return;
    const culture = p.axes.culture, wood = p.axes.material === "wood";
    const n = poly.length, cx = ob.cx, cy = ob.cy;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = poly[j], ay = poly[j + 1], bx = poly[i], by = poly[i + 1], L = Math.hypot(bx - ax, by - ay);
      if (L < 2) continue;
      const s = (x: number, y: number) => {
        const dx = cx - x, dy = cy - y, l = Math.hypot(dx, dy) || 1;
        return [x + dx / l * 0.4, y + dy / l * 0.4];
      };
      const a = s(ax, ay), b = s(bx, by);
      if (L > 24 && i === 2) {
        const g1 = 0.5 - 2.2 / L, g2 = 0.5 + 2.2 / L;
        o.walls.push(a[0], a[1], a[0] + (b[0] - a[0]) * g1, a[1] + (b[1] - a[1]) * g1, a[0] + (b[0] - a[0]) * g2, a[1] + (b[1] - a[1]) * g2, b[0], b[1]);
        o.doors.push((ax + bx) / 2, (ay + by) / 2, Math.atan2(by - ay, bx - ax), 4.4);
      } else o.walls.push(a[0], a[1], b[0], b[1]);
    }
    if (culture === "west") {
      const nave = fitRect(c, poly, Math.min(56, ob.hu * 1.5), wood ? 10 : 13, ob, -ob.hu * 0.05, 0);
      if (nave) {
        addIn(c, poly, subRect(nave, 0.16, 0.82, 0, 1), ROOF.gable, 0, wood ? 1 : 2, 3);
        addIn(c, poly, subRect(nave, 0.82, 1, 0.18, 0.82), ROOF.hip, 0, wood ? 1 : 2, 3);
        addIn(c, poly, subRect(nave, 0, 0.16, 0.12, 0.88), ROOF.tower, 0, wood ? 1 : 3, 5);
        if (!wood) {
          addIn(c, poly, subRect(nave, 0.56, 0.7, -0.45, 0), ROOF.gable, 1, 2, 3);
          addIn(c, poly, subRect(nave, 0.56, 0.7, 1, 1.45), ROOF.gable, 1, 2, 3);
          for (const a of [0.28, 0.4, 0.86]) for (const [b0, b1] of [[-0.12, 0], [1, 1.12]]) addIn(c, poly, subRect(nave, a, a + 0.03, b0, b1), ROOF.flat, 0, 3, 1);
        }
        o.nb++;
      }
      scatterTrees(c, poly, 3e-3);
    } else if (culture === "east") {
      const core = fitRect(c, poly, Math.min(60, ob.hu * 1.7), Math.min(54, ob.hv * 1.7), ob);
      if (core) {
        addIn(c, poly, subRect(core, 0.3, 0.7, 0.62, 0.95), ROOF.hip, 0, wood ? 3 : 0, 2);
        addIn(c, poly, subRect(core, 0.38, 0.62, 0.02, 0.17), ROOF.gable, 0, wood ? 3 : 0, 1);
        addIn(c, poly, subRect(core, 0.05, 0.22, 0.25, 0.58), ROOF.gable, 1, wood ? 3 : 0, 1);
        addIn(c, poly, subRect(core, 0.78, 0.95, 0.25, 0.58), ROOF.gable, 1, wood ? 3 : 0, 1);
        if (wood) addIn(c, poly, subRect(core, 0.3, 0.7, 0.58, 0.62), ROOF.shed, 0, 7, 1);
        o.yards.push(...subRect(core, 0.24, 0.76, 0.2, 0.58));
        o.yardKind.push(3);
        for (const a of [0.3, 0.7]) tree(c, ...subRect(core, a, a, 0.38, 0.38).slice(0, 2) as [number, number], 3);
        o.nb++;
      }
      scatterTrees(c, poly, 2e-3);
    } else {
      const core = fitRect(c, poly, Math.min(64, ob.hu * 1.7), Math.min(50, ob.hv * 1.7), ob);
      if (core) {
        addIn(c, poly, subRect(core, 0, 1, 0.6, 1), ROOF.flat, 0, 4, 2);
        addIn(c, poly, subRect(core, 0.36, 0.64, 0.64, 0.96), ROOF.dome, 0, wood ? 5 : 4, 3);
        if (!wood) {
          addIn(c, poly, subRect(core, 0.12, 0.28, 0.7, 0.9), ROOF.dome, 0, 4, 2);
          addIn(c, poly, subRect(core, 0.72, 0.88, 0.7, 0.9), ROOF.dome, 0, 4, 2);
        }
        addIn(c, poly, subRect(core, 0, 0.1, 0, 0.58), ROOF.flat, 1, 4, 1);
        addIn(c, poly, subRect(core, 0.9, 1, 0, 0.58), ROOF.flat, 1, 4, 1);
        addIn(c, poly, subRect(core, 0.1, 0.9, 0, 0.1), ROOF.flat, 0, 4, 1);
        addIn(c, poly, subRect(core, 0.02, 0.08, 0.62, 0.7), ROOF.tower, 0, 4, 6);
        o.yards.push(...subRect(core, 0.1, 0.9, 0.1, 0.58));
        o.yardKind.push(1);
        tree(c, ...subRect(core, 0.5, 0.5, 0.34, 0.34).slice(0, 2) as [number, number], 2.2);
        o.nb++;
      }
    }
    void R;
  }

