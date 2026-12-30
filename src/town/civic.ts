  // 星球推演 · 城市生成器源码/src/civic.js
// 圈内待转片段提供的全局，拼装时清理
type CivicPlaceOpt = {
  publicService?: boolean;
  splitOnly?: boolean;
  maxA?: number;
  minA?: number;
  inside?: boolean;
  sep?: number;
  sepAll?: number;
  jit?: number;
  text?: string;
  label?: boolean | string;
  front?: (x: number, y: number) => any;
  [key: string]: any;
};
type CivicFrame = {
  ox: number;
  oy: number;
  rx: number;
  ry: number;
  fx: number;
  fy: number;
  W: number;
  D: number;
  P: (a: number, b: number) => number[];
  RM: (ac: number, bc: number, w: number, d: number) => number[];
  R: (a0: number, a1: number, b0: number, b1: number) => number[];
  [key: string]: any;
};
  var ROLE_LABEL: Record<string, string> = {
    palace: "\u5BAB\u57CE",
    yamen: "\u8859\u7F72",
    temple: "\u6587\u5E99",
    shrine: "\u57CE\u968D\u5E99",
    buddhist: "\u5BFA",
    daoist: "\u89C2",
    granary: "\u4ED3",
    barracks: "\u8425",
    academy: "\u4E66\u9662",
    guild: "\u4F1A\u9986",
    cathedral: "\u5927\u6559\u5802",
    church: "\u6559\u5802",
    townhall: "\u5E02\u653F\u5385",
    monastery: "\u4FEE\u9053\u9662",
    residenz: "\u738B\u5BAB",
    arsenal: "\u5175\u8425",
    warehouse: "\u4ED3\u5E93",
    hospital: "\u6D4E\u8D2B\u9662",
    guildhall: "\u884C\u4F1A",
    jami: "\u5927\u6E05\u771F\u5BFA",
    masjid: "\u6E05\u771F\u5BFA",
    madrasa: "\u7ECF\u5B66\u9662",
    caravanserai: "\u5BA2\u6808",
    hammam: "\u6D74\u5BA4",
    saray: "\u738B\u5BAB",
    castle: "\u57CE\u5821"
  };
  function institutions(c: any, fort: any, blocks: any[]): any[] {
    const { CP, p, M, site, input } = c, cul = p.axes.culture, P2 = input.city.population, R = rng(hash32(p.seed, "inst"));
    const out: any[] = [], taken = /* @__PURE__ */ new Set<any>();
    const cen = (b: any) => centroidOf(b.poly);
    const free = (b: { village?: boolean; role?: string; estateMember?: boolean; kind: number }) =>
      !b.village && !b.role && !b.estateMember && b.kind === BLOCK_KIND.res;
    const walled = fort && fort.wall !== "open";
    const inTown = (b: any) => !walled || fort.inside(...cen(b));
    const gates = fort && fort.gates && fort.gates.length ? fort.gates : [];
    const dGate = (x: number, y: number) => gates.reduce((d: number, gg: any) => Math.min(d, Math.hypot(gg.x - x, gg.y - y)), 1e9);
    const dWall = (x: number, y: number) => walled ? fort.dWall(x, y, 400) : Math.max(0, c.builtR - Math.hypot(x - M[0], y - M[1]));
    const dWater = (x: number, y: number) => Math.max(0, site.fine ? site.fbil(site.fine.wd, x, y) : site.riverDist(x, y, 600));
    const dMkt = (x: number, y: number) => Math.hypot(x - M[0], y - M[1]);
    const small = P2 < 1e4;
    const fitParcel = small || CP.kind === "pass";
    const lots = fitParcel ? blocks.filter((b: any) => !b.village && inTown(b)) : [];
    const reserved = lots.filter((b: any) => b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.market);
    const civicShare = CP.kind === "pass" ? 0.4 : 0.18;
    let budget = fitParcel ? lots.reduce((sum: number, b: any) => sum + b.area, 0) * civicShare - reserved.reduce((sum: number, b: any) => sum + b.area, 0) : Infinity;
    const serviceCount = CP.kind === "pass" ? 1 + Number(p.garrison >= 380) + Number(p.garrison >= 1200) + Number(p.garrison >= 2500) : P2 < 4500 ? 2 : 3;
    let slots = fitParcel ? serviceCount - reserved.length : Infinity;
    const south = fort && fort.frame ? [-fort.frame.uy, fort.frame.ux] : [0, 1];
    const qa = (hash32(p.seed, "qibla") & 1023) / 1024 * Math.PI * 2, qibla = [Math.cos(qa), Math.sin(qa)];
    const ROLE_MAX: Record<string, number> = {
      guildhall: 5e3,
      guild: 6e3,
      masjid: 5e3,
      hammam: 3500,
      shrine: 7e3,
      church: 7e3,
      warehouse: 9e3,
      townhall: 8e3,
      madrasa: 1e4,
      academy: 12e3,
      daoist: 14e3,
      cathedral: 24e3,
      temple: 26e3,
      jami: 22e3,
      monastery: 32e3,
      buddhist: 3e4,
      barracks: 24e3,
      arsenal: 24e3,
      granary: 16e3,
      caravanserai: 14e3,
      hospital: 16e3
    };
    const city = input.city;
    const localSeat = (city.seat || CP.kind === "seat") && !city.capital && !CP.seat &&
      CP.kind !== "fort" && CP.kind !== "pass" && !city.fort && !city.heritage && P2 >= 500;
    const isOffice = (role: string, purpose?: string) => role === "yamen" && purpose !== "市舶司" ||
      ["townhall", "palace", "castle", "saray", "residenz"].includes(role);
    const place = (role: string, n: number, score: (x: number, y: number, lot: any) => number, opt: CivicPlaceOpt = {}) => {
      if (localSeat && isOffice(role, opt.text) && blocks.some(b => isOffice(b.role, b.kitPurpose))) return;
      const placed: Array<[number, number]> = [], sepAll = opt.sepAll || 0;
      for (let k = 0; k < n; k++) {
        if (!opt.publicService && (slots <= 0 || budget <= 0)) break;
        let best: any = null;
        for (const relax of [1, 2.5]) {
          const maxA = (opt.maxA || ROLE_MAX[role] || 4e5) * relax;
          for (const b of blocks) {
            if (!free(b) || taken.has(b) || opt.inside !== false && !inTown(b) && !(opt.publicService && relax > 1)) continue;
            const minA = opt.minA || 1500;
            const parcelCap = Math.min(opt.publicService ? Infinity : budget, Math.max(650, P2 * (CP.kind === "pass" ? 1.25 : 0.65)), maxA,
              opt.splitOnly ? b.area * .5 : Infinity);
            const needsFrontage = fitParcel || opt.publicService;
            const parcel = needsFrontage ? planFrontage(b, minA, parcelCap, site) || (CP.kind === "pass" ? passFrontage(b, minA, parcelCap, site) : null) : null;
            if (needsFrontage && !parcel) continue;
            if (opt.splitOnly && !parcel?.remainder?.edgeCls.some((cls: number) => cls !== 255)) continue;
            const lot = parcel ? parcel.lot : b;
            if (lot.area < minA || lot.area > Math.max(maxA, minA * 1.5)) continue;
            const [x, y] = cen(lot);
            if (placed.some((q) => Math.hypot(q[0] - x, q[1] - y) < (opt.sep || 0))) continue;
            if (sepAll && out.some((o) => Math.hypot(o.x - x, o.y - y) < sepAll)) continue;
            const s0 = score(x, y, lot);
            if (!isFinite(s0)) continue;
            const s = s0 + R() * (opt.jit || 30);
            if (!best || s < best.s) best = { s, b, x, y, parcel };
          }
          if (best) break;
        }
        if (!best) break;
        if (best.parcel) best.b = commitFrontage(blocks, best.b, best.parcel);
        best.b.kind = BLOCK_KIND.civic;
        budget -= best.b.area;
        slots--;
        best.b.role = role;
        if (opt.text) best.b.kitPurpose = opt.text;
        best.b.front = opt.front ? opt.front(best.x, best.y) : null;
        taken.add(best.b);
        placed.push([best.x, best.y]);
        out.push({ role, municipal: !!opt.publicService, x: best.x, y: best.y, text: opt.text, label: opt.label !== false && (opt.label === "all" || k === 0) });
      }
    };
    const toward = (tx: number, ty: number) => (x: number, y: number) => {
      const dx = tx - x, dy = ty - y, L = Math.hypot(dx, dy) || 1;
      return [dx / L, dy / L];
    };
    for (const b of blocks) if (b.role && !b.front) {
      if (cul === "east") b.front = south;
      else if (b.role === "castle") b.front = toward(M[0], M[1])(...(cen(b) as [number, number]));
    }
    const big = CP.kind === "capital" ? 1.6 : CP.kind === "seat" ? 1.2 : 1;
    const nR = (per: number, cap: number, min: number = 0) => Math.max(min, Math.min(cap, Math.round(P2 / per * (0.8 + 0.4 * R()))));
    if (CP.kind === "pass") {
      const march = fort?.passPlan?.street || [M], muster = march[Math.floor(march.length / 2)];
      const front = toward(...(muster as [number, number]));
      const central = (x: number, y: number, b: any) => Math.hypot(x - muster[0], y - muster[1]) + b.area / 100;
      place("barracks", 1, central, { minA: p.capacity < 220 ? 130 : 240, maxA: Math.max(360, Math.min(1800, P2 * 0.85)), front, text: "\u8425\u623F" });
      if (p.garrison >= 380) place(
        "yamen",
        1,
        (x, y, b) => dGate(x, y) + b.area / 100,
        { minA: 210, maxA: Math.min(2100, 480 + p.garrison * 0.24), front, text: "\u5173\u7F72" }
      );
      if (p.garrison >= 1200) place(
        cul === "east" ? "granary" : "warehouse",
        1,
        (x, y, b) => dGate(x, y) * 0.5 + central(x, y, b) * 0.28,
        { minA: 260, maxA: Math.min(3200, 500 + p.capacity * 0.45), front, text: "\u8F6C\u8FD0\u4ED3" }
      );
      if (p.garrison >= 2500 && input.roads.some((r: any) => r.cls === "trunk" || r.cls === "regional")) {
        place(
          "caravanserai",
          1,
          (x, y, b) => dGate(x, y) + b.area / 150,
          { minA: 380, maxA: 2600, front, text: cul === "east" ? "\u9A7F\u9662" : "\u5546\u65C5\u5BA2\u6808" }
        );
      }
      return out.map((o) => ({ role: o.role, municipal: o.municipal, text: o.text, x: o.x, y: o.y, kind: "landmark" }));
    }
    const modern = ["early-modern", "industrial", "contemporary"].includes(input.city.era) && CP.kind !== "fort";
    // 港城也可能兼任地方治所。先安放原有设施，再从临街住宅街坊切出公署，保留居民出入口。
    const finish = () => {
      if (localSeat) {
        const yamen = !modern && !CP.republic && cul === "east";
        place(yamen ? "yamen" : "townhall", 1, (x, y) => dMkt(x, y), {
          publicService: true, splitOnly: true, minA: 240, maxA: small ? 1550 : 3600, jit: 8,
          text: modern ? "市政厅" : CP.republic ? "议事厅" : "地方治所",
          front: yamen ? () => south : toward(M[0], M[1])
        });
      }
      return out.filter(o => o.label).map(o => ({ text: o.text || ROLE_LABEL[o.role], x: o.x, y: o.y, kind: "landmark", role: o.role, municipal: o.municipal }));
    };
    if (modern && (P2>=500 || CP.kind==="seat" || CP.kind==="capital")) {
      const central = (x: number, y: number, b: any) => dMkt(x, y) + b.area * .012;
      const publicLot: CivicPlaceOpt = {publicService: true, minA: 290, maxA: P2 < 9000 ? 1550 : 3600, jit: 8};
      if (!blocks.some((b: any) => b.role === "townhall" || b.role === "yamen"))
        place("townhall", 1, central, {...publicLot, text: P2 < 4500 && !input.city.seat ? "镇公所" : "市政厅"});
      const district = (x: number, y: number) => Math.abs(dMkt(x, y) - Math.min(240, c.builtR * .36));
      if (P2>=500) place("academy", 1, district, {...publicLot, text: "公立学校"});
      if (P2 >= 3500 || P2>=500 && (input.city.seat || input.city.capital))
        place("hospital", 1, (x, y) => district(x, y) + .24 * dMkt(x, y), {...publicLot, text: P2 < 10000 ? "公共诊所" : "市立医院"});
    }
    if (small) {
      const central = (x: number, y: number, b: any) => dMkt(x, y) + b.area / 80;
      if (CP.kind === "fort") place(cul === "east" ? "barracks" : "arsenal", 1, central, { minA: 380 });
      else if (!modern && CP.kind==="seat" && P2<500)
        place(cul==="east" ? "yamen" : "townhall", 1, central, {publicService:true,minA:240,maxA:650,text:"地方治所"});
      else if (!modern && CP.republic && !CP.seat && (CP.kind === "seat" || P2 >= 4500)) place("townhall", 1, central, { minA: 380 });
      else if (!modern && CP.kind === "seat" && cul === "east") place("yamen", 1, central, { minA: 380, front: () => south });
      else if (CP.portCity && P2 >= 2100) place(cul === "east" ? "granary" : "warehouse", 1, (x, y) => dWater(x, y), { minA: 350 });
      if (P2>=4500 || P2>=1800 && !modern && !out.length && !CP.seat)
        place(cul === "east" ? "shrine" : cul === "west" ? "church" : "masjid", 1, central, { minA: 380, maxA:P2<4500 ? 1020 : 0, sepAll: 70 });
      return finish();
    }
    if (CP.kind === "fort") {
      place(cul === "west" ? "arsenal" : cul === "east" ? "barracks" : "arsenal", 1 + (P2 > 4e3 ? 1 : 0), (x, y) => dGate(x, y) * 0.3 + dMkt(x, y) * 0.2, { minA: 900, sep: 120 });
      place(cul === "west" ? "warehouse" : "granary", 1, (x, y) => dWall(x, y), { minA: 700 });
      if (cul === "east") place("shrine", 1, (x, y) => dMkt(x, y), { minA: 600, label: false });
      else if (cul === "west") place("church", 1, (x, y) => dMkt(x, y), { minA: 600, label: false, front: () => [-1, 0] });
      else place("masjid", 1, (x, y) => dMkt(x, y), { minA: 500, label: false, front: () => qibla });
    } else if (cul === "east") {
      const planned = !!(fort && fort.frame);
      if (CP.portGate) {
        const pg = CP.portGate, inPort = (x: number, y: number) => walled && !fort.inside(x, y) && Math.hypot(x - pg.x, y - pg.y) < 900;
        place("shrine", 1, (x, y) => inPort(x, y) ? dWater(x, y) + Math.hypot(x - pg.x, y - pg.y) * 0.15 : Infinity, { inside: false, minA: 500, maxA: 7e3, front: () => south, text: "\u5929\u540E\u5BAB", jit: 8 });
        place("yamen", 1, (x, y) => inPort(x, y) ? Math.hypot(x - pg.x, y - pg.y) + dWater(x, y) * 0.3 : Infinity, { inside: false, minA: 700, maxA: 8e3, front: () => south, text: "\u5E02\u8236\u53F8", sepAll: 40, jit: 8 });
        if (P2 > 8e3) place("granary", P2 > 5e4 ? 3 : 2, (x, y) => inPort(x, y) ? dWater(x, y) : Infinity, { inside: false, minA: 900, maxA: 9e3, sep: 90, sepAll: 30, front: () => south, text: "\u6808\u623F", label: false, jit: 8 });
      }
      const gr = CP.kind === "capital" ? CP.grade || 2 : 0;
      if (!modern && !CP.seat && !blocks.some((b: any) => b.role === "yamen")) place("yamen", 1, (x, y) => dMkt(x, y), { minA: 1500, maxA: 8e3, front: () => south });
      if (CP.seat === "palace" && gr === 3 && !planned) {
        place("temple", 1, (x, y) => Math.abs(dMkt(x, y) - 220) - Math.max(0, x - M[0]) * 0.2, { minA: 5e3, front: () => south, sepAll: 120, text: "\u592A\u5E99" });
        place("shrine", 1, (x, y) => Math.abs(dMkt(x, y) - 220) - Math.max(0, M[0] - x) * 0.2, { minA: 5e3, front: () => south, sepAll: 120, text: "\u793E\u7A37\u575B" });
      }
      if (!planned) {
        place("temple", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.35), { minA: 3e3, front: () => south, sepAll: 150 });
        place("shrine", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.3), { minA: 2e3, front: () => south, sepAll: 150 });
      }
      place("buddhist", nR(16e3, 8, 1), (x, y) => Math.abs(dWall(x, y) - 140) * 0.6 + dMkt(x, y) * 0.1, { minA: 3500, sep: 600, sepAll: 180, front: () => south });
      if (P2 > 2e4) place("daoist", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.5), { minA: 2500, sepAll: 200, front: () => south });
      if (P2 > 5e3) place("granary", nR(4e4, 3, 1), (x, y) => dWall(x, y) + (dWater(x, y) < 300 ? -80 : 0), { minA: 3e3, sep: 500, front: () => south });
      if (walled && P2 > 8e3 || CP.kind === "capital") place("barracks", nR(6e4, 3, 1), (x, y) => dGate(x, y) * 0.6 + dWall(x, y) * 0.5, { minA: 5e3, sep: 500, sepAll: 120, front: () => south });
      if (P2 > 12e3) place("academy", nR(5e4, 3, 1), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.55), { minA: 2500, sep: 500, sepAll: 150, front: () => south });
      if (P2 > 25e3) place("guild", nR(3e4, 5, 1), (x, y) => dMkt(x, y), { minA: 1500, sep: 220, sepAll: 90, label: false, front: () => south });
    } else if (cul === "west") {
      const mainR = P2 > 8e3 ? "cathedral" : "church";
      place(mainR, 1, (x, y) => dMkt(x, y), { minA: 2500, sepAll: 0, front: () => [-1, 0], jit: 5 });
      place("church", nR(9e3 / big, 14, 0), (x, y) => -Math.min(dMkt(x, y), 900) * 0.2 + Math.abs(dMkt(x, y) - c.builtR * 0.55) * 0.3, { minA: 1500, sep: 420, sepAll: 160, label: false, front: () => [-1, 0] });
      if (P2 > 1e4) place("monastery", Math.min(4, 1 + Math.floor(P2 / 5e4)), (x, y) => dWall(x, y) * 0.8 + 200 - Math.min(400, dMkt(x, y)) * 0.3, { minA: 6e3, sep: 700, sepAll: 200, front: () => [-1, 0] });
      const grW = CP.kind === "capital" ? CP.grade || 2 : 0;
      if (grW === 3) {
        place("arsenal", 1, (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.6, { minA: 4e3, sep: 600, sepAll: 150 });
        place("hospital", 1, (x, y) => dWall(x, y) + 80, { minA: 3e3, sepAll: 150 });
        place("monastery", 2, (x, y) => dWall(x, y) * 0.8 + 200 - Math.min(400, dMkt(x, y)) * 0.3, { minA: 6e3, sep: 500, sepAll: 200, front: () => [-1, 0], label: false });
      }
      if (walled && P2 > 15e3 || CP.kind === "capital") place("arsenal", nR(7e4, 3, 1), (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.6, { minA: 4e3, sep: 600, sepAll: 150 });
      if (P2 > 8e3) place("warehouse", nR(3e4, 4, 1), (x, y) => Math.min(dWater(x, y), dGate(x, y) * 1.5), { minA: 1500, sep: 300, sepAll: 80, label: false, front: () => null });
      if (P2 > 3e4) place("hospital", 1, (x, y) => dWall(x, y) + 80, { minA: 3e3, sepAll: 150 });
      if (P2 > 2e4) place("guildhall", nR(3e4, 5, 1), (x, y) => dMkt(x, y), { minA: 900, sep: 160, sepAll: 70, label: false, front: toward(M[0], M[1]) });
    } else {
      place("jami", 1, (x, y) => dMkt(x, y), { minA: 3e3, front: () => qibla, jit: 5 });
      place("masjid", nR(7e3, 16, 0), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.5) * 0.4, { minA: 700, sep: 320, sepAll: 90, label: false, front: () => qibla });
      if (P2 > 12e3) place("madrasa", nR(4e4, 4, 1), (x, y) => dMkt(x, y) * 0.6, { minA: 2e3, sep: 300, sepAll: 100, label: false, front: toward(M[0], M[1]) });
      if (P2 > 5e3) place("caravanserai", nR(3e4, 5, 1), (x, y) => dGate(x, y) * 0.7 + (walled ? 0 : dMkt(x, y) * 0.2), { minA: 2500, sep: 350, sepAll: 100, inside: false, front: () => null });
      if (P2 > 6e3) place("hammam", nR(12e3, 7, 1), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.3), { minA: 600, sep: 300, sepAll: 70, label: false, front: () => qibla });
      if (walled && P2 > 2e4) place("arsenal", 1, (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.5, { minA: 3e3, sepAll: 150 });
    }
    if (!modern && CP.republic && !CP.seat) place("townhall", 1, (x, y) => dMkt(x, y), { minA: 900, front: toward(M[0], M[1]), jit: 5 });
    return finish();
  }
  function instFrame(c: any, poly: number[], front: any): CivicFrame | null {
    const ob = obb(poly);
    if (!ob) return null;
    const m = poly.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < poly.length; i += 2) {
      cx += poly[i] / m;
      cy += poly[i + 1] / m;
    }
    const cands: any[] = [];
    const axes4 = [[ob.ux, ob.uy], [-ob.ux, -ob.uy], [-ob.uy, ob.ux], [ob.uy, -ob.ux]];
    if (front) {
      cands.push({ f: front, pen: 1 });
      const sovereign = c.b?.estateMember || c.b?.role === "palace" || c.b?.role === "castle";
      for (const a of sovereign ? [] : axes4) {
        const dot = a[0] * front[0] + a[1] * front[1];
        if (dot > 0.3) cands.push({ f: a, pen: 0.75 + 0.2 * dot });
      }
    } else cands.push({ f: [-ob.uy, ob.ux], pen: 1 });
    let best: any = null;
    const inside = (x: number, y: number) => pointInPoly(x, y, poly);
    const castle = c.b?.role === "castle";
    const narrowSeat = (castle || c.b?.role === "palace") && c.b.entry && Math.abs(area(poly)) < 1200;
    const minHalf = narrowSeat ? 2.5 : castle ? 4 : 6;
    const setback = narrowSeat ? 0.5 : castle ? 2 : 3;
    for (const cd of cands) {
      const [fx, fy] = cd.f, rx = -fy, ry = fx;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        const a = (poly[i] - cx) * rx + (poly[i + 1] - cy) * ry, b = (poly[i] - cx) * fx + (poly[i + 1] - cy) * fy;
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
        b0 = Math.min(b0, b);
        b1 = Math.max(b1, b);
      }
      const HA = (a1 - a0) / 2, HB = (b1 - b0) / 2, ac0 = (a0 + a1) / 2, bc0 = (b0 + b1) / 2;
      for (let sa = 0.95; sa > 0.25; sa *= 0.9) for (const asp of [1, 0.8, 1.25]) {
        const ha = HA * sa * Math.min(1, asp) - setback, hb = HB * sa * Math.min(1, 1 / asp) - setback;
        if (ha < minHalf || hb < minHalf) continue;
        const sc = 4 * ha * hb * cd.pen;
        if (best && sc <= best.sc) continue;
        for (let oj = -2; oj <= 2; oj++) for (let oi = -2; oi <= 2; oi++) {
          const ac = ac0 + oi * HA * 0.12, bc = bc0 + oj * HB * 0.12;
          let ok = true;
          for (let t = 0; t < 16 && ok; t++) {
            const ua = t < 4 ? -1 + t * 0.5 : t < 8 ? 1 : t < 12 ? 1 - (t - 8) * 0.5 : -1, ub = t < 4 ? -1 : t < 8 ? -1 + (t - 4) * 0.5 : t < 12 ? 1 : 1 - (t - 12) * 0.5;
            if (!inside(cx + rx * (ac + ua * ha) + fx * (bc + ub * hb), cy + ry * (ac + ua * ha) + fy * (bc + ub * hb))) ok = false;
          }
          if (ok) {
            best = { sc, F: { ox: cx + rx * (ac - ha) + fx * (bc - hb), oy: cy + ry * (ac - ha) + fy * (bc - hb), rx, ry, fx, fy, W: ha * 2, D: hb * 2 } };
            break;
          }
        }
        if (best && best.sc >= sc) break;
      }
    }
    if (!best) return null;
    const F = best.F;
    F.P = (a: number, b: number) => [F.ox + F.rx * a * F.W + F.fx * b * F.D, F.oy + F.ry * a * F.W + F.fy * b * F.D];
    F.RM = (ac: number, bc: number, w: number, d: number) => {
      w = Math.min(w, F.W);
      d = Math.min(d, F.D);
      const [x, y] = F.P(ac, bc), hw = w / 2, hd = d / 2;
      return [x - F.rx * hw - F.fx * hd, y - F.ry * hw - F.fy * hd, x + F.rx * hw - F.fx * hd, y + F.ry * hw - F.fy * hd, x + F.rx * hw + F.fx * hd, y + F.ry * hw + F.fy * hd, x - F.rx * hw + F.fx * hd, y - F.ry * hw + F.fy * hd];
    };
    F.R = (a0_: number, a1_: number, b0_: number, b1_: number) => [...F.P(a0_, b0_), ...F.P(a1_, b0_), ...F.P(a1_, b1_), ...F.P(a0_, b1_)];
    return F;
  }
  function strongholdPlan(block: any, poly: number[], wood: boolean) {
    const layout = strongholdCore(block, poly, wood);
    return layout && (block.stronghold === "keep" ? layout : finishFortWard(layout, block, poly, wood));
  }
  // ---- 真实堡垒原型的内部布局：军堡、墩堡、罗马营堡、四边形城堡、方堡、土丘外庭堡 ----
  function archetypeCourt(block: any, F0: any, wood: boolean, K: any): boolean {
    const kind = block.stronghold, { W: W2, D } = F0, { roof2, yard, walls } = K;
    if (!["junbao", "post", "castrum", "castle", "qasr", "motte"].includes(kind)) return false;
    // 同一形制按堡而异：左右镜像
    const F = hash32(Math.round(block.area), block.capacity | 0, 7) & 1 ? F0 : { ...F0, P: (a: number, b: number) => F0.P(1 - a, b), R: (a0: number, a1: number, b0: number, b1: number) => F0.R(1 - a1, 1 - a0, b0, b1), RM: (ac: number, bc: number, w: number, d: number) => F0.RM(1 - ac, bc, w, d) };
    const east = block.culture === "east", mid = block.culture === "mideast", cap = block.capacity || 300;
    const stone = wood ? 3 : 15, tile = east ? 2 : mid ? 12 : 4;
    const u = (m: number) => m / W2, v = (m: number) => m / D;
    const box = (a0: number, a1: number, b0: number, b1: number, kind2: number, tone: number, h: number, axis?: number) => {
      if ((a1 - a0) * W2 < 3 || (b1 - b0) * D < 3) return;
      roof2(F.R(a0, a1, b0, b1), kind2, tone, h, axis ?? ((a1 - a0) * W2 >= (b1 - b0) * D ? 0 : 1));
    };
    // 一排排房：沿 u 方向排列，每栋 len×dep 米，排与排之间留 alley 米
    const rows = (a0: number, a1: number, b0: number, b1: number, len: number, dep: number, alley: number, kind2: number, tone: number, h: number, alongV: boolean = false) => {
      if (alongV) {
        const span = (b1 - b0) * D, wide = (a1 - a0) * W2;
        const n = Math.max(1, Math.floor((wide + alley) / (dep + alley)));
        const k = Math.max(1, Math.floor((span + 2) / (len + 2))), L = (span - (k - 1) * 2) / k;
        for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
          const x0 = a0 + u(i * (dep + alley)), y0 = b0 + v(j * (L + 2));
          if (x0 + u(dep) > a1 + 1e-6) continue;
          box(x0, x0 + u(dep), y0, y0 + v(L), kind2, tone, h, 1);
        }
        return;
      }
      const span = (a1 - a0) * W2, deep = (b1 - b0) * D;
      const n = Math.max(1, Math.floor((deep + alley) / (dep + alley)));
      const k = Math.max(1, Math.floor((span + 2) / (len + 2))), L = (span - (k - 1) * 2) / k;
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
        const y0 = b0 + v(i * (dep + alley)), x0 = a0 + u(j * (L + 2));
        if (y0 + v(dep) > b1 + 1e-6) continue;
        box(x0, x0 + u(L), y0, y0 + v(dep), kind2, tone, h, 0);
      }
    };
    const fenceRect = (a0: number, a1: number, b0: number, b1: number, gapAt?: number) => {
      const P0 = F.P(a0, b0), P1 = F.P(a1, b0), P2 = F.P(a1, b1), P3 = F.P(a0, b1);
      walls.push([...P0, ...P1], [...P1, ...P2], [...P3, ...P0]);
      if (gapAt === void 0) walls.push([...P2, ...P3]);
      else {
        const g0 = F.P(gapAt - u(2.5), b1), g1 = F.P(gapAt + u(2.5), b1);
        walls.push([...P3, ...g0], [...g1, ...P2]);
      }
    };
    const ring = (cu: number, cv: number, r: number, gapAngle?: number) => {
      const n = Math.max(12, Math.round(r * 1.2));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid2 = (a0 + a1) / 2;
        if (gapAngle !== void 0 && Math.abs(Math.atan2(Math.sin(mid2 - gapAngle), Math.cos(mid2 - gapAngle))) < 0.35) continue;
        walls.push([...F.P(cu + u(Math.cos(a0) * r), cv + v(Math.sin(a0) * r)), ...F.P(cu + u(Math.cos(a1) * r), cv + v(Math.sin(a1) * r))]);
      }
    };
    const street = (a0: number, a1: number, b0: number, b1: number) => yard(F.R(a0, a1, b0, b1), 5);
    if (kind === "junbao") {
      // 明清军堡三种街制：丁字街（守备署居后）、十字街（街心鼓楼）、一字街（直街尽头是衙署）
      const hv = hash32(block.capacity | 0, Math.round(block.area), block.id) >>> 0, form = Math.min(W2, D) >= 150 ? 1 : hv % 3;
      const sw = Math.min(5, W2 * 0.035), tv = form === 1 ? 0.5 : 0.44;
      const hqBox = (hq: number[]) => {
        const hw = hq[1] - hq[0], hd = hq[3] - hq[2];
        fenceRect(hq[0], hq[1], hq[2], hq[3], (hq[0] + hq[1]) / 2);
        box(hq[0] + hw * 0.18, hq[1] - hw * 0.18, hq[2] + hd * 0.1, hq[2] + hd * 0.1 + Math.min(hd * 0.34, v(13)), ROOF.hip, tile, 4, 0);
        box(hq[0] + hw * 0.06, hq[0] + hw * 0.24, hq[2] + hd * 0.5, hq[3] - hd * 0.08, ROOF.gable, tile, 2, 1);
        box(hq[1] - hw * 0.24, hq[1] - hw * 0.06, hq[2] + hd * 0.5, hq[3] - hd * 0.08, ROOF.gable, tile, 2, 1);
        yard(F.R(hq[0] + hw * 0.28, hq[1] - hw * 0.28, hq[2] + hd * 0.48, hq[3] - hd * 0.04), 5);
      };
      const gateL = 0.5 - u(sw) - 0.03, gateR = 0.5 + u(sw) + 0.03;
      if (form === 2) {
        const hqv = 0.3;
        street(0.5 - u(sw), 0.5 + u(sw), hqv, 0.985);
        hqBox([0.32, 0.68, 0.04, hqv - 0.02]);
        rows(0.05, gateL, 0.06, 0.62, 30, 7.5, 6, ROOF.gable, tile, 2, true);
        rows(gateR, 0.95, 0.34, 0.95, 30, 7.5, 6, ROOF.gable, tile, 2, true);
        rows(0.72, 0.95, 0.05, 0.3, 12, 12, 4, ROOF.hip, stone, 3);
        yard(F.R(0.06, gateL, 0.67, 0.95), 7);
        box(0.06, 0.06 + u(10), 0.67, 0.67 + v(7), ROOF.hip, tile, 3, 0);
        box(gateR, gateR + u(9), 0.97 - v(9), 0.97, ROOF.hip, 13, 3, 0);
        return true;
      }
      street(0.5 - u(sw), 0.5 + u(sw), tv - v(sw), 0.985);
      street(0.04, 0.96, tv - v(sw), tv + v(sw));
      if (form === 1) street(0.5 - u(sw * 0.8), 0.5 + u(sw * 0.8), 0.03, tv);
      const back1 = tv - v(sw) - 0.03, front0 = tv + v(sw) + 0.03;
      const hq = form === 1 ? [gateR, 0.95, 0.05, back1] : [0.3, 0.7, 0.05, back1];
      hqBox(hq);
      yard(F.R(0.06, gateL, front0 + v(9), 0.95), 7);
      box(0.06 + (gateL - 0.06) * 0.25, gateL - (gateL - 0.06) * 0.25, front0, front0 + v(7), ROOF.hip, tile, 3, 0);
      rows(gateR, 0.95, front0, 0.95, 24, 7.5, 6, ROOF.gable, tile, 2);
      box(gateR, gateR + u(9), 0.97 - v(9), 0.97, ROOF.hip, 13, 3, 0);
      if (form === 1) {
        rows(0.05, gateL, 0.05, back1 - 0.16, 24, 7.5, 6, ROOF.gable, tile, 2);
        rows(0.05, gateL, back1 - 0.13, back1, 12, 12, 4, ROOF.hip, stone, 3);
      } else {
        rows(0.05, hq[0] - 0.03, 0.05, back1, 12, 12, 4, ROOF.hip, stone, 3);
        rows(hq[1] + 0.03, 0.95, 0.05, back1, 22, 7.5, 6, ROOF.gable, tile, 2);
      }
      if (form === 1 || cap >= 900) roof2(F.RM(0.5, tv, 11, 11), ROOF.tower, east ? 13 : stone, 6);
      return true;
    }
    if (kind === "post") {
      // 墩堡：烽墩、靠墙兵房、小院
      const s2 = Math.min(13, W2 * 0.3, D * 0.3);
      roof2(F.RM(0.78, 0.22, s2, s2), ROOF.tower, stone, 7);
      rows(0.05, 0.05 + u(Math.min(8, W2 * 0.2)), 0.08, 0.82, 12, Math.min(8, W2 * 0.2), 2, mid ? ROOF.flat : ROOF.gable, tile, 2, true);
      box(0.3, 0.6, 0.05, 0.05 + v(Math.min(8, D * 0.2)), mid ? ROOF.flat : ROOF.hip, tile, 3, 0);
      yard(F.R(0.3, 0.92, 0.42, 0.9), 7);
      street(0.5 - u(2), 0.5 + u(2), 0.6, 0.99);
      return true;
    }
    if (kind === "castrum") {
      // 罗马营堡：正门大道直通司令部，横街分前后，前部两侧成对长条营房，后部粮仓、司令官宅
      const tv = 0.44, sw = Math.min(5, W2 * 0.03);
      street(0.5 - u(sw), 0.5 + u(sw), tv, 0.985);
      street(0.04, 0.96, tv - v(sw), tv + v(sw));
      const pr = [0.38, 0.62, 0.07, tv - v(sw) - 0.025], pw = pr[1] - pr[0], th = Math.min(7, pw * W2 * 0.22);
      box(pr[0], pr[1], pr[2], pr[2] + v(th * 1.4), ROOF.gable, stone, 4, 0);
      box(pr[0], pr[0] + u(th), pr[2] + v(th * 1.4), pr[3], ROOF.gable, stone, 2, 1);
      box(pr[1] - u(th), pr[1], pr[2] + v(th * 1.4), pr[3], ROOF.gable, stone, 2, 1);
      box(pr[0] + u(th), pr[0] + pw * 0.4, pr[3] - v(th), pr[3], ROOF.gable, stone, 2, 0);
      box(pr[1] - pw * 0.4, pr[1] - u(th), pr[3] - v(th), pr[3], ROOF.gable, stone, 2, 0);
      yard(F.R(pr[0] + u(th), pr[1] - u(th), pr[2] + v(th * 1.4), pr[3] - v(th)), 5);
      box(0.65, 0.84, 0.08, tv - v(sw) - 0.04, ROOF.hip, 2, 3, 0);
      rows(0.18, 0.35, 0.08, tv - v(sw) - 0.04, 40, Math.min(9, W2 * 0.05), 5, ROOF.gable, stone, 3, true);
      for (const [a0, a1] of [[0.05, 0.5 - u(sw) - 0.03], [0.5 + u(sw) + 0.03, 0.95]]) rows(a0, a1, tv + v(sw) + 0.03, 0.95, 60, Math.min(8, W2 * 0.045), 6, ROOF.gable, 4, 2, true);
      return true;
    }
    if (kind === "castle") {
      // 四边形城堡：内庭开阔，大厅靠后墙，主塔守后角，礼拜堂、厨房、马厩沿内墙
      const t = Math.max(8, Math.min(12, Math.min(W2, D) * 0.13));
      yard(F.R(0.2, 0.8, 0.22, 0.84), 7);
      box(0.24, 0.74, 0.04, 0.04 + v(t), ROOF.gable, stone, 4, 0);
      const keep = Math.max(12, Math.min(24, Math.min(W2, D) * 0.24));
      roof2(F.RM(0.04 + u(keep / 2), 0.04 + v(keep / 2), keep, keep), ROOF.tower, stone, 8);
      box(0.8, 0.96, 0.06, 0.06 + v(Math.min(18, D * 0.22)), ROOF.gable, 2, 3, 1);
      box(0.04, 0.04 + u(t), 0.04 + v(keep) + 0.03, 0.7, ROOF.gable, 4, 2, 1);
      box(0.96 - u(t), 0.96, 0.4, 0.86, ROOF.shed, 4, 2, 1);
      box(0.06, 0.4, 0.96 - v(t * 0.8), 0.96, ROOF.gable, 4, 2, 0);
      box(0.6, 0.94, 0.96 - v(t * 0.8), 0.96, ROOF.gable, 4, 2, 0);
      yard(F.RM(0.55, 0.5, 3.4, 3.4), 4);
      street(0.47, 0.53, 0.8, 0.985);
      return true;
    }
    if (kind === "qasr") {
      // 方堡：房间一圈贴四墙，围出中庭；中庭蓄水池，后侧小礼拜室
      const dr = Math.max(6, Math.min(9, Math.min(W2, D) * 0.12)), du = u(dr), dv = v(dr), m0 = 0.03;
      rows(m0, 1 - m0, m0, m0 + dv, 8, dr, 0, ROOF.flat, 12, 2);
      rows(m0, m0 + du, m0 + dv, 1 - m0 - dv, 8, dr, 0, ROOF.flat, 12, 2, true);
      rows(1 - m0 - du, 1 - m0, m0 + dv, 1 - m0 - dv, 8, dr, 0, ROOF.flat, 12, 2, true);
      rows(m0, 0.5 - u(4), 1 - m0 - dv, 1 - m0, 8, dr, 0, ROOF.flat, 12, 2);
      rows(0.5 + u(4), 1 - m0, 1 - m0 - dv, 1 - m0, 8, dr, 0, ROOF.flat, 12, 2);
      yard(F.R(m0 + du, 1 - m0 - du, m0 + dv, 1 - m0 - dv), 7);
      roof2(F.RM(0.5, m0 + dv + v(6), Math.min(11, W2 * 0.18), Math.min(11, D * 0.18)), ROOF.dome, 12, 4);
      yard(F.RM(0.5, 0.58, Math.min(9, W2 * 0.14), Math.min(9, D * 0.14)), 4);
      street(0.5 - u(2.5), 0.5 + u(2.5), 0.66, 0.99);
      if (Math.min(W2, D) >= 110) rows(0.2, 0.36, 0.3, 0.75, 14, 9, 5, ROOF.flat, 12, 2, true), rows(0.64, 0.8, 0.3, 0.75, 14, 9, 5, ROOF.flat, 12, 2, true);
      return true;
    }
    if (kind === "motte") {
      // The upper ward has one dry earthwork and a timber keep. Its opening faces the lower ward.
      const r = Math.min(W2 * .265, D * .25, 32), cu = .44, cv = .065 + v(r);
      const crown = r * .70, rampWidth = Math.min(r * .34, 5);
      K.yards.push({ poly: F.RM(cu, cv, r * 2, r * 2), kind: 7, surface: "motte" });
      ring(cu, cv, crown, Math.PI / 2);
      roof2(F.RM(cu, cv - v(r * .10), r * .88, r * .85), ROOF.tower, 3, 9);
      const foot = cv + v(r * 1.12), door = cv + v(r * .32);
      K.yards.push({ poly: F.R(cu - u(rampWidth / 2), cu + u(rampWidth / 2), door, foot), kind: 5, surface: "ramp" });
      const courtBack = Math.max(foot, .54);
      K.yards.push({ poly: F.R(.27, .67, courtBack, .88), kind: 7, surface: "bailey" });
      const junction = F.P(cu, .77), gate = block.gatePoint, front = block.front;
      const threshold = [gate[0] - front[0] * block.gateDepth, gate[1] - front[1] * block.gateDepth];
      const axis = strip2(...(F.P(cu, foot) as [number, number]), ...(junction as [number, number]), rampWidth / 2);
      const access = strip2(...(junction as [number, number]), ...(threshold as [number, number]), rampWidth / 2);
      for (const track of [axis, access]) if (track) K.yards.push({ poly: track, kind: 5, surface: "track" });
      box(.74, .94, .10, .49, ROOF.gable, 1, 4, 1);
      box(.75, .92, .53, .70, ROOF.hip, 3, 2);
      box(.06, .22, courtBack, .91, ROOF.gable, 4, 3, 1);
      box(.65, .93, .80, .95, ROOF.shed, 3, 2);
      return true;
    }
    return false;
  }
  function strongholdCore(block: any, poly: number[], wood: boolean): any {
    const F = instFrame({ b: block }, poly, block.front || null);
    if (!F) return null;
    if (block.stronghold === "keep") return watchCourt(F, block, poly, wood);
    const { W: W2, D } = F, roofs: any[] = [], yards: any[] = [], walls: any[] = [];
    const imperial = !!block.imperial;
    const roof2 = (poly2: any, kind: number, tone: number, height: number, axis: number = 0) => roofs.push({ poly: poly2, kind, tone, height, axis });
    const yard = (poly2: any, kind: number) => yards.push({ poly: poly2, kind });
    const divide = (a0: number, a1: number, b: number) => walls.push([...F.P(a0, b), ...F.P(a1, b)]);
    const strip3 = (a0: number, a1: number, b0: number, b1: number, w: number, d: number, kind: number, tone: number, height: number) => {
      const na = Math.max(1, Math.round((a1 - a0) * W2 / w));
      const nb = Math.max(1, Math.round((b1 - b0) * D / d));
      const aw = (a1 - a0) / na, bd = (b1 - b0) / nb;
      const gx = Math.min(aw * 0.14, 3 / W2), gy = Math.min(bd * 0.14, 3 / D);
      for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
        roof2(
          F.R(a0 + i * aw + gx, a0 + (i + 1) * aw - gx, b0 + j * bd + gy, b0 + (j + 1) * bd - gy),
          kind,
          tone,
          height,
          aw * W2 > bd * D ? 0 : 1
        );
      }
    };
    const stone3 = wood ? 3 : 15;
    const archetype = archetypeCourt(block, F, wood, { roof2, yard, divide, strip3, walls, roofs, yards });
    if (archetype) return { roofs, yards, walls };
    if (block.stronghold === "ridge") {
      const size = Math.min(W2 * 0.54, D * 0.18, 34);
      const aperture = Math.min(0.2, 7 / W2);
      roof2(F.RM(0.5, 0.17, size, size), ROOF.tower, stone3, 8);
      for (const [b0, b1] of [[0.33, 0.54], [0.59, 0.93]]) {
        yard(F.R(0.12, 0.88, b0, b1), 7);
        if (W2 >= 24) {
          strip3(0.12, 0.31, b0 + 0.022, b1 - 0.022, 20, 42, ROOF.gable, stone3, 2);
          strip3(0.69, 0.88, b0 + 0.022, b1 - 0.022, 20, 42, ROOF.gable, stone3, 2);
        }
        divide(0.09, 0.5 - aperture, b0 - 0.018);
        divide(0.5 + aperture, 0.91, b0 - 0.018);
      }
      yard(F.R(0.5 - aperture, 0.5 + aperture, 0.28, 0.96), 5);
      return { roofs, yards, walls };
    }
    if (block.stronghold === "rock") {
      const size = Math.min(W2 * 0.37, D * 0.26, 34);
      roof2(F.RM(0.34, 0.29, size, size), ROOF.tower, stone3, 8);
      yard(F.R(0.3, 0.77, 0.47, 0.91), 7);
      if (W2 >= 28 && D >= 28) {
        strip3(0.63, 0.87, 0.15, 0.44, 25, 46, ROOF.hip, stone3, 4);
        strip3(0.12, 0.26, 0.48, 0.84, 16, 40, ROOF.gable, stone3, 2);
        strip3(0.79, 0.91, 0.58, 0.86, 16, 40, ROOF.gable, stone3, 2);
        yard(F.R(0.4, 0.62, 0.88, 0.97), 5);
        if (D >= 100) divide(0.56, 0.9, 0.47);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "bailey" && Math.min(W2, D) >= 48) {
      const size = Math.min(W2 * 0.31, D * 0.29, 36);
      roof2(F.RM(0.64, 0.28, size, size), ROOF.tower, stone3, 8);
      yard(F.R(0.27, 0.76, 0.45, 0.95), 7);
      // 大堡的入口通街经隔院墙正中的留口进入内院，尺度由街宽控制。
      const halfStreet = Math.min(.055, 4.5 / W2);
      yard(F.R(.5 - halfStreet, .5 + halfStreet, .445, .93), 5);
      strip3(0.1, 0.34, 0.56, 0.85, 22, 43, ROOF.gable, stone3, 2);
      strip3(0.68, 0.91, 0.57, 0.83, 22, 41, ROOF.gable, stone3, 2);
      strip3(0.13, 0.47, 0.16, 0.36, 55, 24, ROOF.hip, stone3, 4);
      if (D >= 100) {
        divide(0.11, 0.4, 0.49);
        divide(0.6, 0.89, 0.49);
        strip3(0.16, 0.31, 0.38, 0.47, 18, 45, ROOF.gable, stone3, 2);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "terrace" && Math.min(W2, D) >= 34) {
      const keep2 = Math.min(31, W2 * 0.27, D * 0.24);
      roof2(F.RM(0.5, 0.23, keep2, keep2), ROOF.tower, stone3, 8);
      yard(F.R(0.3, 0.7, 0.38, 0.61), 7);
      yard(F.R(0.32, 0.68, 0.66, 0.92), 5);
      divide(0.11, 0.43, 0.633);
      divide(0.57, 0.89, 0.633);
      for (const [a0, a1] of [[0.11, 0.27], [0.73, 0.89]]) {
        strip3(a0, a1, 0.24, 0.61, 24, 39, ROOF.hip, wood ? 3 : 8, 3);
        if (D >= 72) strip3(a0, a1, 0.69, 0.87, 23, 40, ROOF.gable, wood ? 3 : 8, 2);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "courtyard" && Math.min(W2, D) >= 34) {
      const keep2 = Math.min(33, W2 * 0.29, D * 0.21);
      roof2(F.RM(0.67, 0.23, keep2, keep2), ROOF.tower, 12, 8);
      yard(F.R(0.3, 0.68, 0.4, 0.79), 7);
      yard(F.R(0.467, 0.533, 0.71, 0.94), 5);
      for (const [a0, a1] of [[0.12, 0.26], [0.72, 0.88]])
        strip3(a0, a1, 0.39, 0.83, 23, 34, ROOF.flat, 12, 2);
      strip3(0.14, 0.45, 0.16, 0.31, 28, 18, ROOF.flat, 12, 3);
      if (D >= 80) yard(F.R(0.41, 0.57, 0.53, 0.64), 4);
      return { roofs, yards, walls };
    }
    const large = Math.min(W2, D) >= 94;
    const keep = Math.min(Math.min(W2, D) * (large ? 0.21 : 0.47), imperial ? 44 : 32);
    yard(F.R(0.1, 0.9, 0.09, 0.94), 7);
    roof2(F.RM(0.5, 0.29, keep, keep), ROOF.tower, stone3, 8);
    if (Math.min(W2, D) >= 26) {
      strip3(0.1, 0.34, 0.6, 0.87, 36, 58, ROOF.gable, stone3, 2);
      strip3(0.66, 0.9, 0.6, 0.87, 36, 58, ROOF.gable, stone3, 2);
    }
    if (large) {
      yard(F.R(0.37, 0.63, 0.49, 0.94), 5);
      divide(0.1, 0.43, 0.55);
      divide(0.57, 0.9, 0.55);
      strip3(0.1, 0.34, 0.12, 0.52, 30, 75, ROOF.gable, stone3, 3);
      strip3(0.66, 0.9, 0.12, 0.52, 30, 75, ROOF.gable, stone3, 3);
      strip3(0.35, 0.65, 0.07, 0.16, 92, 36, ROOF.hip, stone3, 4);
      if (W2 * D >= 65e3) {
        strip3(0.37, 0.63, 0.39, 0.48, 62, 24, ROOF.hip, stone3, 3);
        for (const [a0, a1] of [[0.11, 0.32], [0.68, 0.89]]) yard(F.R(a0, a1, 0.54, 0.58), 6);
      }
    }
    return { roofs, yards, walls };
  }
  function instRole(c: any, poly: number[], role: string): boolean {
    const { o, R } = c, b = c.b, wood = c.p.axes.material === "wood";
    if (c.p.regime && c.p.regime !== "cityState" && (role === "yamen" || role === "palace" || role === "castle") && looseSeat(c, poly)) {
      o.civicSurfaces = o.yardKind.map(() => null);
      return true;
    }
    if (b.assembly || b.stronghold || b.role === "castle" || b.role === "palace" || b.role === "palace-wing") {
      const plan2 = b.assembly || b.stronghold && strongholdPlan(b, poly, wood);
      if (!plan2) return true;
      const parts = o.parts.length;
      for (const r of plan2.roofs) {
        const footprint2 = area(r.poly) > 0 ? r.poly : [r.poly[6], r.poly[7], r.poly[4], r.poly[5], r.poly[2], r.poly[3], r.poly[0], r.poly[1]];
        addIn(c, poly, footprint2, r.kind, r.axis, r.tone, r.height);
      }
      if (parts === o.parts.length && !b.assembly?.yards.length) return false;
      pushLot(o, plan2.parcel || poly, role === "castle" || b.role === "palace" || role === "palace-wing" && b.estateUse !== "garden" ? 5 : 2);
      o.civicSurfaces = [];
      const paths = plan2.yards.filter((y: any) => y.estateLink || y.kind === 4 || y.surface === "walk");
      for (const { poly: q, kind, estateLink, streetLink, surface } of plan2.yards) {
        if (!streetLink && !(estateLink && b.estateEntry) && !q.every((value: number, i: number) => i % 2 || pointInPoly(value, q[i + 1], poly))) continue;
        if (streetLink) (o.civicStreetLinks ??= []).push(o.yardKind.length);
        o.yards.push(...q);
        o.yardKind.push(kind);
        o.civicSurfaces.push(surface ?? null);
        if (kind === 6) {
          const u = Math.max(1, Math.min(12, Math.floor(Math.hypot(q[2] - q[0], q[3] - q[1]) / 18)));
          const v = Math.max(1, Math.min(12, Math.floor(Math.hypot(q[6] - q[0], q[7] - q[1]) / 22)));
          for (let i = 0; i < u; i++) for (let j = 0; j < v; j++) {
            const a = (i + 0.5) / u, b2 = (j + 0.5) / v;
            const x = q[0] + (q[2] - q[0]) * a + (q[6] - q[0]) * b2, y = q[1] + (q[3] - q[1]) * a + (q[7] - q[1]) * b2;
            if (plan2.roofs.some((r: any) => pointInPoly(x, y, r.poly)) || paths.some((p: any) => pointInPoly(x, y, p.poly))) continue;
            tree(c, x, y, 2.1 + R() * 1.6);
          }
        }
      }
      if (plan2.doors) o.doors.push(...plan2.doors);
      for (const wall of plan2.walls) o.walls.push(...wall);
      if (o.parts.length > parts) o.nb++;
      return true;
    }
    const F = instFrame(c, poly, b.front || null);
    if (!F) return false;
    const snap: Record<string, number> = { nb: o.nb };
    for (const k of ["lots", "lotOff", "lotKind", "yards", "yardKind", "walls", "trees", "parts"]) snap[k] = o[k].length;
    const ok = instLayout(c, poly, role, F);
    if (!ok || o.parts.length === snap['parts']) {
      for (const k in snap) {
        if (k === "nb") o.nb = snap[k];
        else o[k].length = snap[k];
      }
      return false;
    }
    if (/^(church|cathedral|monastery|buddhist|temple|daoist|academy|palace)$/.test(role)) {
      const [x0, y0, x1, y1] = bboxOf(poly), Ar = Math.abs(area(poly)) - F.W * F.D, k = Math.min(120, Math.round(Ar / 220));
      for (let i = 0, tries = 0; i < k && tries < k * 5; tries++) {
        const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0);
        if (!pointInPoly(x, y, poly)) continue;
        const u = (x - F.ox) * F.rx + (y - F.oy) * F.ry, v = (x - F.ox) * F.fx + (y - F.oy) * F.fy;
        if (u > -4 && u < F.W + 4 && v > -4 && v < F.D + 4) continue;
        tree(c, x, y, 2.4 + R() * 2.2);
        i++;
      }
    }
    o.civicSurfaces = o.yardKind.map(() => null);
    return true;
  }
  // ---- 松散政体的居住与王庭：毡帐营地、圆屋院落、长屋，以及汗廷斡耳朵 / 酋长厅 ----
  // 在营帐之间或营地边缘找平坦的空地，单独取随机数，不改变街坊布局。
  function campPastures(site: { half: number; wet(x: number, y: number, r: number): boolean; slopeAt(x: number, y: number): number; segDry(ax: number, ay: number, bx: number, by: number, r: number, n: number): boolean; polyDry(p: number[], r: number, n: number): boolean }, M: number[], builtR: number, cover: { v: ArrayLike<number>; c: number; n: number }, seed: string | number, blocks: unknown[], nearRoad: (poly: number[], pad: number) => boolean, waterClear: (x: number, y: number, r: number) => boolean, precincts: unknown[]): { x: number; y: number; a: number; b: number; r: number; angle: number; horses: unknown[]; open: boolean }[] {
    const rand = rng(hash32(seed, "camp-pastures")), fields: { x: number; y: number; a: number; b: number; r: number; angle: number; horses: unknown[]; open: boolean }[] = [];
    const half = site.half, start = rand() * Math.PI * 2, count = Math.min(7, Math.max(4, Math.round(builtR / 95)));
    const reach = Math.max(180, builtR);
    const landAt = (x: number,y: number) => cover.v[Math.round((y+half)/cover.c)*cover.n + Math.round((x+half)/cover.c)];
    for (let i = 0; i < 760 && fields.length < count * 3; i++) {
      const open = fields.length >= count;
      const bearing = start + i * 2.39996, d = reach * (.73 + rand() * (open ? 1.45 : .92));
      const x = M[0] + d * Math.cos(bearing), y = M[1] + d * Math.sin(bearing);
      const a = (23 + rand() * (open ? 20 : 12)) * (i < 320 ? 1 : .68), b = a * (.52 + rand() * .22);
      const r = Math.hypot(a,b) + 2, angle = bearing + Math.PI / 2 + (rand() - .5) * .4;
      // 马群活动范围留在能够居中查看的城图内侧，避开远景林冠的混合带。
      if (Math.hypot(x,y) + r > half * .61 || site.wet(x,y,r) || site.slopeAt(x,y) > .16) continue;
      const land = landAt(x,y);
      if (land !== COVER['meadow'] && (open || i < 420 || land !== COVER['barren'])) continue;
      if (fields.some((f: any) => Math.hypot(x - f.x, y - f.y) < f.r + r + reach * (i < 230 ? .48 : .16))) continue;
      if (!open && i < 120 && !site.segDry(M[0],M[1],x,y,0,9)) continue;
      const poly = box(x, y, Math.cos(angle), Math.sin(angle), a * 2, b * 2);
      if (open && poly.some((u: number,k: number) => !(k%2) && landAt(u,poly[k+1]) !== COVER['meadow'])) continue;
      if (!site.polyDry(poly, 3, 4) || nearRoad(poly, 4) || precinctOverlap(precincts, poly)) continue;
      if (blocks.some(({bbox:q, poly:p}: any) => q[0] < x+r && q[1] < y+r && q[2] > x-r && q[3] > y-r &&
        (pointInPoly(x,y,p) || rimDistance([x,y],p) < r))) continue;
      // 支流按网格查询，覆盖整个圈场，不能只检查中心点。
      let clear = true;
      for (let u = -r; clear && u < r + 5; u += 5) for (let v = -r; v < r + 5; v += 5) {
        if (!waterClear(x+u, y+v, 6)) { clear = false; break; }
      }
      if (!clear) continue;
      const horses: any[] = [], heading = rand() * Math.PI * 2, n = Math.round(4 + a * b / 55);
      for (let j = 0; j < n * 6 && horses.length < n; j++) {
        const u = (2 * rand() - 1) * (a - 4), v = (2 * rand() - 1) * (b - 4);
        if (horses.some((h: any) => Math.hypot(u-h[0], v-h[1]) < 5)) continue;
        horses.push([u, v, heading + (rand() - .5) * (rand() < .7 ? 1.9 : 6.28), Math.floor(rand()*6), .87 + rand()*.25]);
      }
      fields.push({x, y, a, b, r, angle, horses, open});
    }
    return fields;
  }
  interface CampContext {
    o: { nb: number; walls: number[]; yards: number[]; yardKind: number[] };
    R: () => number;
    p: { fantasy?: string; regime?: string | null };
    st: { site: { wet(x: number, y: number, r: number): boolean } };
    b: { density?: number; campCoverage?: number };
  }
  function roundCamp(c: CampContext, poly: number[]): boolean {
    const { o, R, p, st, b } = c, site = st.site, regime = p.fantasy === "sylvan" ? "sylvan" : p.regime;
    // 按本地住宅用地分摊所需楼面，窄地块也能在路边安放一排小圆屋。
    const coverage = regime === "sylvan" ? undefined : b.campCoverage;
    if (coverage === 0) return true;
    const target = coverage ? Math.abs(area(poly)) * coverage : Infinity;
    const inner = coverage ? poly : insetEdges(poly, Array(poly.length / 2).fill(3))?.inner;
    if (!inner || Math.abs(area(inner)) < (coverage ? 40 : 150)) return false;
    let floor = 0;
    const [x0, y0, x1, y1] = bboxOf(inner), dens = Math.max(0.2, Math.min(1, b.density ?? 0.5));
    const placed: [number, number, number, boolean?][] = [];
    const free = (x: number, y: number, r: number) => {
      if (!pointInPoly(x, y, inner) || site.wet(x, y, r * 0.6)) return false;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785;
        if (!pointInPoly(x + Math.cos(a) * r, y + Math.sin(a) * r, inner)) return false;
      }
      for (const q of placed) if (Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 1.2) return false;
      return true;
    };
    const sq = (x: number, y: number, r: number) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
    const round = (x: number, y: number, r: number, kind: number, tone: number) => {
      if (floor >= target || !free(x, y, r)) return false;
      // 圆舍的基座是正方形。圆心间距足够时，对角相邻的基座仍可能相交。
      for (const [px, py, pr, hut] of placed) {
        if (hut && Math.max(Math.abs(x - px), Math.abs(y - py)) < r + pr + 0.1) return false;
      }
      // 以最终写入渲染缓冲的坐标验收，避免贴近斜边的角点舍入后越界。
      if (!addIn(c, poly, sq(x, y, r).map(Math.fround), kind, 0, tone, 1)) return false;
      if (tone !== 6) floor += Math.PI * r * r;
      placed.push([x, y, r, true]);
      o.nb++;
      return true;
    };
    const fenceRing = (x: number, y: number, r: number, gap?: number) => {
      const n = Math.max(10, Math.round(r * 1.4));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid = (a0 + a1) / 2;
        if (gap !== void 0 && Math.abs(Math.atan2(Math.sin(mid - gap), Math.cos(mid - gap))) < 0.42) continue;
        o.walls.push(x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r);
      }
    };
    const pen = (x: number, y: number, w: number, d: number) => {
      const q = [x - w / 2, y - d / 2, x + w / 2, y - d / 2, x + w / 2, y + d / 2, x - w / 2, y + d / 2];
      if (!q.every((v: number, i: number) => i % 2 || pointInPoly(v, q[i + 1], inner))) return;
      for (const pq of placed) if (distPolySeg(q, pq[0], pq[1], pq[0], pq[1]) < pq[2] + 0.8) return;
      o.yards.push(...q);
      o.yardKind.push(7);
      for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8;
        if (i === 4) {
          o.walls.push(q[i], q[i + 1], (q[i] + q[j]) / 2 + 0.9, (q[i + 1] + q[j + 1]) / 2);
          o.walls.push((q[i] + q[j]) / 2 - 0.9, (q[i + 1] + q[j + 1]) / 2, q[j], q[j + 1]);
        } else o.walls.push(q[i], q[i + 1], q[j], q[j + 1]);
      }
      placed.push([x, y, Math.hypot(w, d) / 2 * 0.8]);
    };
    const before = o.nb;
    if (regime === "nomad") {
      // 一户一阿寅勒：主帐、一两顶小帐，帐门朝南，帐北是羊圈
      const sp = coverage ? clamp(Math.sqrt(65 / coverage), 12, 36) : 26 - dens * 8;
      let row = 0;
      for (let y = y0 + sp * 0.45; y < y1; y += sp * 0.82, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.15); x < x1; x += sp) {
        if (R() < 0.12) continue;
        const cx = x + (R() - 0.5) * sp * 0.4, cy = y + (R() - 0.5) * sp * 0.3, r = (coverage ? 3.4 : 2.7) + R() * 1.1, tone = Math.floor(R() * 6);
        if (!round(cx, cy, r, ROOF.ger, tone)) continue;
        const n = R() < 0.55 ? 1 : R() < 0.5 ? 2 : 0;
        for (let k = 0; k < n; k++) round(cx + (k ? -1 : 1) * (r + 2.6 + R() * 1.5), cy + (R() - 0.3) * 2.5, 1.9 + R() * 0.8, ROOF.ger, Math.floor(R() * 6));
        if (R() < 0.6) pen(cx + (R() - 0.5) * 3, cy - r - 5.5 - R() * 2, 7 + R() * 4, 5 + R() * 3);
      }
    } else if (regime === "sylvan") {
      // 精灵林城：苔顶圆舍三五成簇，围着一棵大树，林木远多于房屋
      const sp = 30 - dens * 7;
      let row = 0;
      for (let y = y0 + sp * 0.5; y < y1; y += sp * 0.86, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.12); x < x1; x += sp) {
        if (R() < 0.15) continue;
        const cx = x + (R() - 0.5) * sp * 0.35, cy = y + (R() - 0.5) * sp * 0.35, ring = 6 + R() * 3;
        if (!free(cx, cy, ring + 2)) continue;
        const k0 = R() * 6.28, n = 2 + Math.floor(R() * 3);
        let got = 0;
        for (let k = 0; k < n; k++) {
          const a = k0 + k / n * 6.2832 + (R() - 0.5) * 0.5;
          if (round(cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, k === 0 ? 3.6 + R() * 1.2 : 2.4 + R() * 1.1, ROOF.hut, R() < 0.5 ? 9 : 11)) got++;
        }
        if (got) {
          tree(c, cx, cy, 4.5 + R() * 2.5);
          placed.push([cx, cy, 4]);
        }
      }
    } else {
      // 圆屋院落：几座圆屋与小粮仓围着一块院场，外面一圈篱笆；部落里夹着氏族长屋
      const sp = (regime === "tribal" ? 34 : 30) - dens * 6;
      let row = 0;
      for (let y = y0 + sp * 0.5; y < y1; y += sp * 0.86, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.1); x < x1; x += sp) {
        if (R() < 0.1) continue;
        const cx = x + (R() - 0.5) * sp * 0.3, cy = y + (R() - 0.5) * sp * 0.3;
        if (regime === "tribal" && floor < target && R() < 0.38) {
          const L = 16 + R() * 12, W2 = 6 + R() * 1.6, a = R() * Math.PI, ux = Math.cos(a), uy = Math.sin(a);
          const q = [cx - ux * L / 2 + uy * W2 / 2, cy - uy * L / 2 - ux * W2 / 2, cx + ux * L / 2 + uy * W2 / 2, cy + uy * L / 2 - ux * W2 / 2, cx + ux * L / 2 - uy * W2 / 2, cy + uy * L / 2 + ux * W2 / 2, cx - ux * L / 2 - uy * W2 / 2, cy - uy * L / 2 + ux * W2 / 2];
          const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
          // 旋转长屋按对角线预留墙角，避免后放的圆屋基座压住端墙。
          const reach = Math.hypot(L, W2) / 2;
          if (free(cx, cy, reach) && addIn(c, poly, qq, ROOF.gable, 0, Math.floor(R() * 5), 1)) {
            floor += L * W2;
            placed.push([cx, cy, reach]);
            o.nb++;
          }
          continue;
        }
        const ring = 6.5 + R() * 2.5;
        if (!free(cx, cy, ring + 2)) continue;
        const k0 = R() * 6.28, n = 3 + Math.floor(R() * 3);
        let got = 0;
        for (let k = 0; k < n; k++) {
          const a = k0 + k / n * 6.2832;
          if (round(cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, k === 0 ? 3 + R() * 0.8 : 2.1 + R() * 0.9, ROOF.hut, Math.floor(R() * 6))) got++;
        }
        if (got) {
          if (R() < 0.7) round(cx + (R() - 0.5) * 2, cy + (R() - 0.5) * 2, 1.2 + R() * 0.3, ROOF.hut, 6);
          fenceRing(cx, cy, ring + 4.2, Math.PI / 2 + (R() - 0.5));
          placed.push([cx, cy, ring + 4.4]);
        }
      }
    }
    // 沿地块长边错排小户，避开已落成的主帐、长屋、院圈和牧栏。
    if (coverage && floor < target) {
      const box = obb(poly);
      if (box) {
        const cols = Math.max(1, Math.floor(2 * box.hu / 8)), rows = Math.max(1, Math.floor(2 * box.hv / 8));
        for (let j = 0; j < rows && floor < target; j++) for (let i = 0; i < cols && floor < target; i++) {
          const u = ((2 * i + 1) / cols - 1) * box.hu + (R() - .5) * 1.2;
          const v = ((2 * j + 1) / rows - 1) * box.hv + (R() - .5) * 1.2;
          const x = box.cx + box.ux * u - box.uy * v, y = box.cy + box.uy * u + box.ux * v;
          const tone = Math.floor(R() * 6);
          for (let radius = 3.8 + R() * .5; radius >= 2.2; radius *= .8) {
            if (round(x, y, radius, regime === "nomad" ? ROOF.ger : ROOF.hut, tone)) break;
          }
        }
      }
    }
    if (o.nb === before) return false;
    const [bx0, by0, bx1, by1] = bboxOf(poly), k = Math.round(Math.abs(area(poly)) / (regime === "nomad" ? 900 : regime === "sylvan" ? 380 : 420));
    for (let i = 0, tries = 0; i < k && tries < k * 4; tries++) {
      const x = bx0 + R() * (bx1 - bx0), y = by0 + R() * (by1 - by0);
      if (!pointInPoly(x, y, inner) || placed.some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + 3)) continue;
      tree(c, x, y, 2 + R() * 2);
      i++;
    }
    return true;
  }
  function looseSeat(c: any, poly: number[]): boolean {
    const { o, R, p } = c, nomad = p.regime === "nomad";
    const [x0, y0, x1, y1] = bboxOf(poly);
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.min(x1 - x0, y1 - y0) / 2;
    while (rad > 9) {
      let ok = pointInPoly(cx, cy, poly);
      for (let k = 0; ok && k < 16; k++) ok = pointInPoly(cx + Math.cos(k * 0.3927) * rad, cy + Math.sin(k * 0.3927) * rad, poly);
      if (ok) break;
      rad *= 0.9;
    }
    if (rad < 12) return false;
    rad -= 2;
    const sq = (x: number, y: number, r: number) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
    const L = Math.min(34, rad * 0.95), width = Math.min(11, rad * 0.34);
    const hallY = cy - rad * 0.32;
    const main = nomad ? sq(cx, cy - rad * 0.08, Math.min(12, rad * 0.26))
      : [cx - L / 2, hallY - width / 2, cx + L / 2, hallY - width / 2, cx + L / 2, hallY + width / 2, cx - L / 2, hallY + width / 2];
    if (!fits(c, poly, main)) return false;
    pushLot(o, poly, 5);
    addPart(c, main, nomad ? ROOF.ger : ROOF.gable, 0, nomad ? 2 : 1, 2);
    o.nb++;
    // 按主帐、御道和已落地配帐的矩形边界计算余量，狭小庭院缩小配帐。
    const occupied = [main, [cx - 3, cy, cx + 3, cy, cx + 3, cy + rad, cx - 3, cy + rad]];
    const companion = (x: number, y: number, radius: number) => {
      let r = radius;
      for (const q of occupied) {
        r = Math.min(r, Math.max(q[0] - x, x - q[2], q[1] - y, y - q[5]) - .45);
      }
      const tone = Math.floor(R() * 6);
      if (r < 1.85) return;
      const q = sq(x, y, r);
      if (!addIn(c, poly, q, nomad ? ROOF.ger : ROOF.hut, 0, tone, 1)) return;
      occupied.push(q);
      o.nb++;
    };
    const ring = (r: number, gap: number) => {
      const n = Math.max(16, Math.round(r * 1.1));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid = (a0 + a1) / 2;
        if (Math.abs(Math.atan2(Math.sin(mid - gap), Math.cos(mid - gap))) < 0.2) continue;
        o.walls.push(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      }
    };
    const south = Math.PI / 2;
    if (!nomad) ring(rad, south);
    // 南门到大帐的御道与集会场
    o.yards.push(...occupied[1]);
    o.yardKind.push(5);
    if (nomad) {
      const n = Math.max(6, Math.min(16, Math.round(rad / 4.2)));
      for (let k = 0; k < n; k++) {
        const a = south + 0.55 + k / (n - 1) * (6.2832 - 1.1);
        const r = 2.6 + R() * 1.2, x = cx + Math.cos(a) * rad * 0.66, y = cy + Math.sin(a) * rad * 0.66;
        companion(x, y, r);
      }
    } else {
      const n = Math.max(5, Math.min(12, Math.round(rad / 4.6)));
      for (let k = 0; k < n; k++) {
        const a = south + 0.7 + k / (n - 1) * (6.2832 - 1.4), x = cx + Math.cos(a) * rad * 0.72, y = cy + Math.sin(a) * rad * 0.72;
        if (Math.sin(a) < -0.55 && Math.abs(Math.cos(a)) < 0.7) continue;
        companion(x, y, 2.4 + R() * 0.8);
      }
      o.yards.push(cx - rad * 0.35, cy - rad * 0.05, cx + rad * 0.35, cy - rad * 0.05, cx + rad * 0.35, cy + rad * 0.4, cx - rad * 0.35, cy + rad * 0.4);
      o.yardKind.push(7);
    }
    return true;
  }
  function instLayout(c: any, poly: number[], role: string, F: any): boolean {
    const { o, R } = c, wood = c.p.axes.material === "wood";
    pushLot(o, poly, /^(church|cathedral|monastery|hospital|academy|buddhist|temple|daoist|shrine)$/.test(role) ? 2 : 5);
    const W2 = F.W, D = F.D;
    const bld = (q: number[], roof2: number, axis: number, tone: number, h: number) => {
      const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      if (addIn(c, poly, qq, roof2, axis, tone, h)) return true;
      return false;
    };
    const yard = (q: any, kind: number) => {
      o.yards.push(...q);
      o.yardKind.push(kind);
    };
    const ring = (q: number[]) => {
      for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8;
        o.walls.push(q[i], q[i + 1], q[j], q[j + 1]);
      }
    };
    const trees = (a0: number, a1: number, b0: number, b1: number, n: number, r: number = 3) => {
      for (let i = 0; i < n; i++) {
        const [x, y] = F.P(a0 + (a1 - a0) * R(), b0 + (b1 - b0) * R());
        tree(c, x, y, r * (0.7 + 0.6 * R()));
      }
    };
    const row = (a0: number, a1: number, bc: number, d: number, n: number, roof2: number, tone: number, h: number, gap: number = 0.12) => {
      for (let i = 0; i < n; i++) {
        const w = (a1 - a0) / n;
        bld(F.R(a0 + w * i + w * gap / 2, a0 + w * (i + 1) - w * gap / 2, bc - d / D / 2, bc + d / D / 2), roof2, 0, tone, h);
      }
    };
    const court2 = (ac: number, bc: number, w: number, d: number, tone: number, h: number) => {
      const sw = Math.min(w, W2) / W2, sd = Math.min(d, D) / D;
      bld(F.RM(ac, bc - sd * 0.38, w * 0.62, d * 0.24), ROOF.hip, 0, tone, h);
      bld(F.RM(ac - sw * 0.38, bc, w * 0.18, d * 0.5), ROOF.gable, 1, tone, h * 0.8);
      bld(F.RM(ac + sw * 0.38, bc, w * 0.18, d * 0.5), ROOF.gable, 1, tone, h * 0.8);
      bld(F.RM(ac, bc + sd * 0.42, w * 0.3, d * 0.12), ROOF.gable, 0, tone, h * 0.7);
      yard(F.RM(ac, bc + sd * 0.05, w * 0.5, d * 0.5), 5);
    };
    const grey = wood ? 3 : 1;
    switch (role) {
      case "yamen": {
        ring(F.R(0.04, 0.96, 0.02, 0.98));
        bld(F.RM(0.5, 0.93, 16, 8), ROOF.gable, 0, grey, 2);
        bld(F.RM(0.5, 0.76, 14, 7), ROOF.gable, 0, grey, 2);
        yard(F.RM(0.5, 0.65, Math.min(40, W2 * 0.6), Math.min(30, D * 0.2)), 5);
        bld(F.RM(0.5, 0.55, 22, 12), ROOF.hip, 0, grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.33, 0.66, 8, Math.min(32, D * 0.24)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.38, 18, 10), ROOF.hip, 0, grey, 2);
        bld(F.RM(0.5, 0.2, 22, 10), ROOF.gable, 0, grey, 2);
        trees(0.08, 0.92, 0.04, 0.12, 8);
        o.nb++;
        break;
      }
      case "temple": {
        ring(F.R(0.06, 0.94, 0.02, 0.98));
        bld(F.RM(0.5, 0.95, 18, 4), ROOF.flat, 0, 13, 2);
        yard(F.RM(0.5, 0.85, Math.min(30, W2 * 0.4), Math.min(14, D * 0.1)), 4);
        bld(F.RM(0.5, 0.74, 18, 8), ROOF.hip, 0, 9, 2);
        yard(F.RM(0.5, 0.56, Math.min(46, W2 * 0.6), Math.min(36, D * 0.3)), 5);
        bld(F.RM(0.5, 0.44, 28, 16), ROOF.hip, 0, wood ? 9 : 8, 4);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.34, 0.58, 7, Math.min(40, D * 0.3)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.18, 22, 10), ROOF.hip, 0, grey, 2);
        trees(0.1, 0.9, 0.05, 0.3, 14, 3.5);
        o.nb++;
        break;
      }
      case "shrine":
      case "daoist": {
        ring(F.R(0.08, 0.92, 0.04, 0.96));
        bld(F.RM(0.5, 0.9, 14, 7), ROOF.hip, 0, 13, 2);
        if (role === "shrine") bld(F.RM(0.5, 0.74, 10, 8), ROOF.hip, 0, 13, 2);
        yard(F.RM(0.5, 0.6, Math.min(34, W2 * 0.6), Math.min(24, D * 0.25)), 5);
        bld(F.RM(0.5, 0.42, 20, 12), ROOF.hip, 0, role === "daoist" ? 9 : grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.32, 0.6, 6, Math.min(22, D * 0.2)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.18, 18, 9), ROOF.gable, 0, grey, 2);
        trees(0.1, 0.9, 0.06, 0.3, 10, 3.5);
        o.nb++;
        break;
      }
      case "buddhist": {
        ring(F.R(0.05, 0.95, 0.02, 0.98));
        bld(F.RM(0.5, 0.93, 14, 8), ROOF.hip, 0, grey, 2);
        bld(F.RM(0.3, 0.8, 7, 7), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.7, 0.8, 7, 7), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.5, 0.7, 18, 10), ROOF.hip, 0, grey, 2);
        yard(F.RM(0.5, 0.58, Math.min(40, W2 * 0.6), Math.min(26, D * 0.2)), 5);
        bld(F.RM(0.5, 0.46, 26, 16), ROOF.hip, 0, wood ? 9 : 8, 4);
        const tb = R() < 0.5 ? 0.6 : 0.27;
        bld(F.RM(tb > 0.5 ? 0.5 : 0.5, tb, 9, 9), ROOF.tower, 0, grey, 9);
        bld(F.RM(0.5, 0.15, 20, 9), ROOF.hip, 0, grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.36, 0.45, 7, Math.min(50, D * 0.4)), ROOF.gable, 1, grey, 2);
        trees(0.08, 0.92, 0.04, 0.95, 18, 3.5);
        o.nb++;
        break;
      }
      case "granary": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        const n = Math.max(2, Math.min(8, Math.floor(D / 22)));
        for (let k = 0; k < n; k++) bld(F.RM(0.5, 0.12 + 0.76 * (k + 0.5) / n, W2 * 0.8, Math.min(11, D / n * 0.55)), ROOF.gable, 0, grey, 2);
        o.nb++;
        break;
      }
      case "barracks": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        yard(F.R(0.08, 0.92, 0.45, 0.92), 7);
        bld(F.RM(0.5, 0.6, 9, 6), ROOF.hip, 0, 13, 3);
        const n = Math.max(2, Math.min(6, Math.floor(D * 0.38 / 14)));
        for (let k = 0; k < n; k++) row(0.08, 0.92, 0.07 + 0.32 * (k + 0.5) / n, Math.min(8, D * 0.3 / n * 0.6), Math.max(1, Math.round(W2 / 50)), ROOF.gable, grey, 1);
        o.nb++;
        break;
      }
      case "academy": {
        ring(F.R(0.06, 0.94, 0.03, 0.97));
        court2(0.5, 0.72, Math.min(50, W2 * 0.8), Math.min(44, D * 0.4), grey, 2);
        bld(F.RM(0.5, 0.42, 22, 10), ROOF.hip, 0, grey, 3);
        yard(F.R(0.15, 0.85, 0.06, 0.32), 6);
        yard(F.R(0.4, 0.6, 0.12, 0.22), 4);
        trees(0.12, 0.88, 0.06, 0.32, 14, 3);
        bld(F.RM(0.25, 0.17, 7, 7), ROOF.hip, 0, grey, 2);
        o.nb++;
        break;
      }
      case "guild": {
        ring(F.R(0.06, 0.94, 0.04, 0.96));
        bld(F.RM(0.5, 0.9, 14, 7), ROOF.hip, 0, 13, 2);
        bld(F.RM(0.5, 0.72, 9, 8), ROOF.hip, 0, grey, 3);
        yard(F.RM(0.5, 0.55, Math.min(30, W2 * 0.6), Math.min(20, D * 0.25)), 5);
        bld(F.RM(0.5, 0.36, 18, 11), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.5, 0.15, 16, 8), ROOF.gable, 0, grey, 2);
        o.nb++;
        break;
      }
      // ——— 西方系 ———
      case "cathedral":
      case "church": {
        const big = role === "cathedral", L = Math.min(D * 0.9, big ? 110 : 44), nw = big ? 14 : 9, aisle = big ? 7 : 0;
        const b0 = 0.5 - L / D / 2, b1 = 0.5 + L / D / 2;
        yard(F.R(0.02, 0.98, 0.02, 0.98), 6);
        bld(F.RM(0.5, (b0 + b1) / 2 + 0.03, nw, L * 0.72), ROOF.gable, 1, 10, big ? 4 : 3);
        if (aisle) for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * (nw / 2 + aisle / 2) / W2, (b0 + b1) / 2 + 0.05, aisle, L * 0.6), ROOF.shed, 1, 10, 2);
        bld(F.RM(0.5, b0 + L / D * 0.3, nw + (big ? 34 : 14), nw * 0.9), ROOF.gable, 0, 10, big ? 4 : 3);
        bld(F.RM(0.5, b0 + L / D * 0.08, nw * 0.8, L * 0.12), ROOF.hip, 1, 10, big ? 4 : 3);
        if (big) for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * (nw / 2 + 2) / W2, b1 - 0.03, 9, 9), ROOF.tower, 0, 10, 9);
        else bld(F.RM(0.5, b1 - L / D * 0.05, 7, 7), ROOF.tower, 0, 10, 7);
        if (big) {
          const ca = 0.5 + (nw / 2 + aisle + 22) / W2;
          if (ca < 0.9) {
            yard(F.RM(ca, 0.55, 28, 28), 6);
            for (const [da, db, w, d] of [[0, -16, 36, 5], [0, 16, 36, 5], [-16, 0, 5, 28], [16, 0, 5, 28]]) bld(F.RM(ca + da / W2, 0.55 + db / D, w, d), ROOF.shed, 0, 10, 1);
          }
        }
        trees(0.04, 0.96, 0.04, 0.96, big ? 10 : 8, 3);
        o.nb++;
        break;
      }
      case "townhall": {
        yard(F.R(0.05, 0.95, 0.05, 0.95), 5);
        bld(F.RM(0.5, 0.7, Math.min(40, W2 * 0.85), 14), ROOF.hip, 0, 7, 4);
        bld(F.RM(0.5, 0.78, 7, 7), ROOF.tower, 0, 7, 9);
        bld(F.RM(0.2, 0.4, 10, Math.min(30, D * 0.5)), ROOF.gable, 1, 7, 3);
        bld(F.RM(0.8, 0.4, 10, Math.min(30, D * 0.5)), ROOF.gable, 1, 7, 3);
        o.nb++;
        break;
      }
      case "monastery": {
        ring(F.R(0.02, 0.98, 0.02, 0.98));
        const wide = W2 > 70, cw = Math.min(11, W2 * 0.3), L = Math.min(D * (wide ? 0.55 : 0.32), 60);
        const ca = wide ? 0.3 : 0.5, cb = wide ? 0.7 : 0.97 - L / D / 2 - 0.03;
        bld(F.RM(ca, cb, cw, L), ROOF.gable, 1, 10, 3);
        bld(F.RM(ca, cb + L / D * 0.5, 6, 6), ROOF.tower, 0, 10, 6);
        const cs = Math.min(30, W2 * 0.75, D * 0.3), qa = wide ? Math.min(0.85, ca + (cw / 2 + cs / 2 + 3) / W2) : 0.5, qb = wide ? cb : cb - L / D / 2 - cs / D / 2 - 0.02;
        yard(F.RM(qa, qb, cs - 6, cs - 6), 6);
        for (const [da, db, w, d] of [[0, -(cs / 2 - 2.5), cs, 5], [0, cs / 2 - 2.5, cs, 5], [-(cs / 2 - 2.5), 0, 5, cs - 10], [cs / 2 - 2.5, 0, 5, cs - 10]]) bld(F.RM(qa + da / W2, qb + db / D, w, d), ROOF.gable, w > d ? 0 : 1, 3, 2);
        const gEnd = wide ? 0.4 : Math.max(0.08, qb - cs / D / 2 - 0.03);
        yard(F.R(0.08, 0.92, 0.05, gEnd), 0);
        trees(0.08, 0.92, 0.05, gEnd, Math.round(W2 * D * (gEnd - 0.05) / 260), 2.6);
        o.nb++;
        break;
      }
      case "arsenal": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        yard(F.R(0.2, 0.8, 0.2, 0.8), 7);
        bld(F.R(0.06, 0.94, 0.06, 0.18), ROOF.gable, 0, 15, 3);
        bld(F.R(0.06, 0.18, 0.2, 0.92), ROOF.gable, 1, 15, 3);
        bld(F.R(0.82, 0.94, 0.2, 0.92), ROOF.gable, 1, 15, 3);
        o.nb++;
        break;
      }
      case "warehouse": {
        const n = Math.max(1, Math.min(5, Math.floor(W2 / 18)));
        for (let k = 0; k < n; k++) bld(F.R(0.06 + 0.9 * k / n, 0.06 + 0.9 * (k + 1) / n - 0.04, 0.12, 0.88), ROOF.gable, 1, wood ? 3 : 7, 3);
        o.nb++;
        break;
      }
      case "hospital": {
        yard(F.R(0.25, 0.75, 0.25, 0.75), 6);
        bld(F.R(0.1, 0.9, 0.1, 0.22), ROOF.gable, 0, 7, 2);
        bld(F.R(0.1, 0.9, 0.78, 0.9), ROOF.gable, 0, 7, 2);
        bld(F.R(0.1, 0.22, 0.22, 0.78), ROOF.gable, 1, 7, 2);
        bld(F.R(0.78, 0.9, 0.22, 0.78), ROOF.gable, 1, 7, 2);
        bld(F.RM(0.5, 0.5, 8, 14), ROOF.gable, 1, 10, 3);
        o.nb++;
        break;
      }
      case "guildhall": {
        yard(F.R(0.05, 0.95, 0.05, 0.95), 5);
        bld(F.RM(0.5, 0.75, Math.min(26, W2 * 0.8), 12), ROOF.gable, 1, 7, 4);
        bld(F.RM(0.5, 0.4, Math.min(22, W2 * 0.6), 10), ROOF.gable, 0, 2, 3);
        o.nb++;
        break;
      }
      // ——— 中东系 ———
      case "jami":
      case "masjid": {
        const big = role === "jami", w = Math.min(W2 * 0.92, big ? 90 : 26), d = Math.min(D * 0.92, big ? 100 : 30);
        const b1 = 0.5 + d / D / 2, b0 = 0.5 - d / D / 2, hd = big ? 0.42 : 0.55;
        bld(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b1 - (b1 - b0) * hd, b1), ROOF.flat, 0, 12, 3);
        bld(F.RM(0.5, b1 - (b1 - b0) * hd * 0.5, Math.min(w * 0.45, big ? 30 : 12), Math.min(w * 0.45, big ? 30 : 12)), ROOF.dome, 0, big ? 14 : 11, 5);
        if (big) for (const sg of [-1, 1]) for (const t of [0.25, 0.75]) bld(F.RM(0.5 + sg * w / W2 * 0.3, b1 - (b1 - b0) * hd * t, 9, 9), ROOF.dome, 0, 12, 3);
        yard(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b0, b1 - (b1 - b0) * hd), 5);
        if (big) {
          const ar = 0.07;
          bld(F.R(0.5 - w / W2 / 2, 0.5 - w / W2 / 2 + ar, b0, b1 - (b1 - b0) * hd), ROOF.flat, 0, 12, 2);
          bld(F.R(0.5 + w / W2 / 2 - ar, 0.5 + w / W2 / 2, b0, b1 - (b1 - b0) * hd), ROOF.flat, 0, 12, 2);
          bld(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b0, b0 + 0.06), ROOF.flat, 0, 12, 2);
          yard(F.RM(0.5, (b0 + b1 - (b1 - b0) * hd) / 2, 8, 8), 4);
        }
        bld(F.RM(0.5 - w / W2 / 2 + 0.03, b0 + 0.04, 5, 5), ROOF.tower, 0, 12, 10);
        if (big) bld(F.RM(0.5 + w / W2 / 2 - 0.03, b0 + 0.04, 5, 5), ROOF.tower, 0, 12, 10);
        trees(0.04, 0.96, 0.04, 0.2, big ? 6 : 2, 2.5);
        o.nb++;
        break;
      }
      case "madrasa": {
        const w = Math.min(W2 * 0.9, 50), d = Math.min(D * 0.9, 50);
        bld(F.RM(0.5, 0.5, w, d), ROOF.flat, 0, 12, 2);
        yard(F.RM(0.5, 0.5, w * 0.6, d * 0.6), 5);
        yard(F.RM(0.5, 0.5, 6, 6), 4);
        bld(F.RM(0.5, 0.5 - d / D * 0.4, 10, 10), ROOF.dome, 0, 14, 4);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * w / W2 * 0.45, 0.5 + d / D * 0.45, 5, 5), ROOF.tower, 0, 12, 7);
        o.nb++;
        break;
      }
      case "caravanserai": {
        const s = Math.min(W2, D) * 0.92, w = Math.min(s, 70);
        bld(F.RM(0.5, 0.5, w, w), ROOF.flat, 0, 12, 2);
        yard(F.RM(0.5, 0.5, w - 18, w - 18), 7);
        yard(F.RM(0.5, 0.5, 6, 6), 4);
        bld(F.RM(0.5, 0.5 + w / D / 2, 12, 8), ROOF.flat, 0, 12, 3);
        o.nb++;
        break;
      }
      case "hammam": {
        const w = Math.min(W2 * 0.8, 30), d = Math.min(D * 0.8, 24);
        bld(F.RM(0.5, 0.5, w, d), ROOF.flat, 0, 12, 2);
        bld(F.RM(0.5 - w / W2 * 0.25, 0.5, d * 0.6, d * 0.6), ROOF.dome, 0, 12, 3);
        for (const t of [-0.5, 0.5]) bld(F.RM(0.5 + w / W2 * 0.22, 0.5 + t * d / D * 0.5, d * 0.36, d * 0.36), ROOF.dome, 0, 12, 2);
        o.nb++;
        break;
      }
      default:
        return false;
    }
    return true;
  }

