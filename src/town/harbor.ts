  // 星球推演 · 城市生成器源码/src/harbor.js
  function portWaterKind(type: string): number {
    return type === "lake-port" ? 2 : type === "port" || type === "island-port" ? 1 : 0;
  }
  function harborForm(sea: boolean, population: number, length: number, curve: number, stone3: boolean): string {
    if (population < (sea ? 2600 : 4600) || length < 96) return "landing";
    if (sea && population > 2e4 && length > 230 && curve > 15) return "basin";
    if (!stone3 || sea && population >= 12e3) return "piers";
    return population < 14e3 || length < 155 ? "quay" : "loading";
  }
  function buildHarbor(c: any): any {
    const { site, p, M, builtR, input, g } = c, pop = input.city.population, R = rng(hash32(p.seed, "harbor"));
    const rings2 = site.fine ? waterRingsFine(site) : [];
    const fz = site.fine, kindNear = (x: number, y: number): number => {
      if (!fz) return 0;
      const nf = fz.nf, cf = fz.cf, i02 = Math.round((x + site.half) / cf), j0 = Math.round((y + site.half) / cf);
      let k1 = 0;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const i = i02 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= nf || j >= nf) continue;
        const kk = fz.kind[j * nf + i];
        if (kk === 1 || kk === 2) return kk;
        if (kk === 3) k1 = 3;
      }
      return k1;
    };
    // 河口的海岸和河岸可能属于同一条闭合线。选岸、重采样和避让城墙时沿用同一水域偏好。
    const portKind = portWaterKind(input.city.type);
    const shorePenalty = (kind: number): number => {
      if (kind < 1 || kind > 3) return Infinity;
      if (kind === 3) return portKind === 2 ? 650 : 250;
      return portKind && kind !== portKind ? 400 : 0;
    };
    const fortF = c.fort && c.fort.frame && c.fort.wall !== "open" ? c.fort : null;
    let ref = M, refGate: any = null;
    if (fortF) {
      let bestG: any = null;
      for (const gt of fortF.gates) {
        const ol = Math.hypot(gt.ox, gt.oy) || 1;
        for (let d = 20; d < 700; d += 6) {
          const x = gt.x + gt.ox / ol * d, y = gt.y + gt.oy / ol * d;
          if (site.wet(x, y, 0)) {
            if (!bestG || d < bestG.d) bestG = { d, x, y, gt };
            break;
          }
        }
      }
      if (bestG) {
        ref = [bestG.x, bestG.y];
        refGate = bestG.gt;
      }
    }
    let best: any = null;
    for (const r of rings2) {
      if (Math.abs(area(r.pts)) < 2e5) continue;
      const P2 = r.pts, m2 = P2.length / 2;
      for (let i = 0; i < m2; i++) {
        const kn = kindNear(P2[i * 2], P2[i * 2 + 1]);
        if (kn !== 1 && kn !== 2 && kn !== 3) continue;
        const d = Math.hypot(P2[i * 2] - ref[0], P2[i * 2 + 1] - ref[1]) + shorePenalty(kn);
        if (!best || d < best.d) best = { d, r };
      }
    }
    if (!best || best.d > (fortF && refGate ? 300 : builtR * 1.3 + 400)) return null;
    const ring = lfResample(closeRing(Array.from(best.r.pts)), 8);
    if (Math.hypot(ring[0] - ring[ring.length-2], ring[1] - ring[ring.length-1]) < 0.01) ring.splice(-2);
    const m = ring.length / 2;
    const stone3 = p.quayKind === "quay", wq = stone3 ? 9 : 6;
    const shoreLength = fortF ? Math.min(1e3, 140 + Math.sqrt(pop) * 2.3) : Math.min(1600, 160 + Math.sqrt(pop) * 3.2);
    const reach = fortF ? 300 + Math.sqrt(pop) * 1.3 : builtR * 1.15 + (input.city.ancientPort ? 415 : 120);
    const fortB = c.fort && c.fort.wall !== "open" ? c.fort : null;
    const cityShore = (i: number): boolean => {
      const x = ring[i * 2], y = ring[i * 2 + 1];
      if (!c.clearOfMoat(x, y, x, y, 15 + p.wStreet / 2)) return false;
      if (fortF) return Math.hypot(x - ref[0], y - ref[1]) < reach;
      if(input.city.ancientPort && kindNear(x,y)===1 && Math.hypot(x-ref[0],y-ref[1])<reach) return true;
      if (fortB) return fortB.inside(x, y) || fortB.dWall(x, y, 120) < 75;
      if (!c.urbanAt) return true;
      for (const r of [20, 50, 80]) for (let a2 = 0; a2 < 8; a2++) if (c.urbanAt(x + Math.cos(a2 * 0.785) * r, y + Math.sin(a2 * 0.785) * r) > 0.45) return true;
      return false;
    };
    let i0 = -1, shoreKind = 0, bestScore = Infinity;
    for (let i = 0; i < m; i++) {
      const x = ring[i * 2], y = ring[i * 2 + 1], d = Math.hypot(x - ref[0], y - ref[1]);
      if (d >= reach || d >= bestScore) continue;
      const kind = kindNear(x, y), score = d + shorePenalty(kind);
      if (score < bestScore && cityShore(i)) {
        i0 = i;
        bestScore = score;
        shoreKind = kind;
      }
    }
    if (i0 < 0) return null;
    const Lq = harborForm(shoreKind === 1, pop, shoreLength, 0, stone3) === "landing" ? 100 : shoreKind === 3 ? Math.min(shoreLength, 180 + Math.sqrt(pop) * 1.4) : shoreLength;
    let a = i0, b = i0, L = 0;
    while (L < Lq) {
      const na = (a - 1 + m) % m, nb = (b + 1) % m;
      const da = cityShore(na) ? Math.hypot(ring[na * 2] - ref[0], ring[na * 2 + 1] - ref[1]) : Infinity, db = cityShore(nb) ? Math.hypot(ring[nb * 2] - ref[0], ring[nb * 2 + 1] - ref[1]) : Infinity;
      if (da > reach && db > reach) break;
      if (da <= db) {
        L += Math.hypot(ring[na * 2] - ring[a * 2], ring[na * 2 + 1] - ring[a * 2 + 1]);
        a = na;
      } else {
        L += Math.hypot(ring[nb * 2] - ring[b * 2], ring[nb * 2 + 1] - ring[b * 2 + 1]);
        b = nb;
      }
      if ((b - a + m) % m >= m - 2) break;
    }
    const idx: number[] = [];
    for (let i = a; ; i = (i + 1) % m) {
      idx.push(i);
      if (i === b) break;
    }
    if (idx.length < 6) return null;
    let line: number[] = [];
    for (const i of idx) line.push(ring[i * 2], ring[i * 2 + 1]);
    for (let t = 0; t < 3; t++) {
      const o = line.slice();
      for (let i = 2; i < line.length - 2; i += 2) {
        o[i] = (line[i - 2] + line[i] * 2 + line[i + 2]) / 4;
        o[i + 1] = (line[i - 1] + line[i + 1] * 2 + line[i + 3]) / 4;
      }
      line = o;
    }
    line = lfResample(line, 10);
    const n = line.length / 2;
    const nrm: number[] = [];
    for (let i = 0; i < n; i++) {
      const pa = Math.max(0, i - 1), pb = Math.min(n - 1, i + 1), tx = line[pb * 2] - line[pa * 2], ty = line[pb * 2 + 1] - line[pa * 2 + 1], tl = Math.hypot(tx, ty) || 1;
      let nx = -ty / tl, ny = tx / tl;
      const x = line[i * 2], y = line[i * 2 + 1];
      if (!site.wet(x + nx * 10, y + ny * 10) && site.wet(x - nx * 10, y - ny * 10)) {
        nx = -nx;
        ny = -ny;
      }
      nrm.push(nx, ny);
    }
    const reaches = Array.from({ length: n }, (_, i) => berthReach(site, line[2 * i], line[2 * i + 1], nrm[2 * i], nrm[2 * i + 1]));
    const waterKinds = [0, 0, 0, 0], berthKinds: number[] = [];
    for (let i = 0; i < n; i++) {
      const distance4 = Math.min(12, reaches[i] * 0.9);
      const kind = site.waterKindAt(line[i * 2] + nrm[i * 2] * distance4, line[i * 2 + 1] + nrm[i * 2 + 1] * distance4);
      berthKinds.push(kind);
      if (kind >= 1 && kind <= 3) waterKinds[kind]++;
    }
    let waterKind = shoreKind;
    for (const kind of [1, 2, 3]) if (waterKinds[kind] > waterKinds[waterKind]) waterKind = kind;
    const alongBank = (i: number): boolean => waterKind === 3 || berthKinds[i] === 3 || reaches[i] <= 40;
    const sea = waterKind === 1;
    const { scores, bayDepth } = surveyFrontage(line, nrm, reaches, g, site);
    let form = harborForm(sea, pop, lfLength(line), bayDepth, stone3);
    // 富渔港优先修栈桥与防波堤，仍须通过原港池的水深、泊位、航道与桥梁净空校验。
    const geo: TownGeography | undefined = input.geo;
    if (sea && geo?.port && geo.fishery >= 5 && pop >= 1200) {
      if (form === "quay" || form === "landing") form = "piers";
      if (lfLength(line) >= 135 && pop >= (geo.port === "deep" ? 3000 : 6500)) form = "basin";
    }
    const docks: any[] = [], lights: number[] = [], berthLocations: any[] = [], quayParts: any[] = [];
    const apronBuilt = new Uint8Array(n - 1);
    const atCreekMouth = (x: number, y: number): any => site.fine?.cd && site.fbil(site.fine.cd, x, y) < Math.max(7, site.fine.cf);
    const apron = (i: number): number => {
      const busy = Math.max(0, Math.min(1, (scores[i] - 1.3) / 1.65));
      const width = form === "landing" ? 3.2 : wq * (0.6 + 0.28 * busy) + (form === "loading" || form === "basin" ? 4.5 * busy : 0);
      return Math.min(width, reaches[i] * 0.36);
    };
    for (let i = 1; i < n; i++) {
      const ax = line[i * 2 - 2], ay = line[i * 2 - 1], bx = line[i * 2], by = line[i * 2 + 1];
      if (!c.clearOfMoat(ax,ay,bx,by,Math.max(apron(i-1),apron(i))) || atCreekMouth(ax, ay) || atCreekMouth((ax + bx) / 2, (ay + by) / 2) || atCreekMouth(bx, by)) continue;
      const anx = nrm[i * 2 - 2], any = nrm[i * 2 - 1], bnx = nrm[i * 2], bny = nrm[i * 2 + 1];
      const wa = apron(i - 1), wb = apron(i);
      if (Math.min(wa, wb) < 1 || !site.wet(ax + anx * wa, ay + any * wa) || !site.wet(bx + bnx * wb, by + bny * wb)) continue;
      const q = [ax - anx * 1.5, ay - any * 1.5, bx - bnx * 1.5, by - bny * 1.5, bx + bnx * wb, by + bny * wb, ax + anx * wa, ay + any * wa];
      if (![0.25, 0.5, 0.75].every((t) => site.wet(q[6] + (q[4] - q[6]) * t, q[7] + (q[5] - q[7]) * t)) || !clearOfBridge(q, c.bridges)) continue;
      apronBuilt[i - 1] = 1;
      quayParts[i - 1] = { poly: Float32Array.from(area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]]), kind: "quay" };
    }
    const pierSpots = planPiers(form, scores, reaches, alongBank, apronBuilt, pop, R);
    // 验过可用水面、桥梁净空和栈桥间距后才接街，未成形的栈桥不引入货运路。
    const piers: (HarborFleetPier & { nx:number; ny:number; poly: Float32Array; cargo:boolean })[] = [];
    for (const { i, cargo } of pierSpots) {
      const x = line[i * 2], y = line[i * 2 + 1], nx = nrm[i * 2], ny = nrm[i * 2 + 1];
      const wp = form === "landing" ? 4 : cargo ? stone3 ? 9.5 : 7 : 4.2;
      if (atCreekMouth(x, y) || !apronBuilt[i - 1] || !apronBuilt[i]) continue;
      let len = 0;
      const longBerth = geo?.port === "deep" && pop >= 8000;
      const want = form === "landing" ? 13 + R() * 8 : alongBank(i) ? 14 + R() * 12 :
        cargo ? (longBerth ? 43 : 30) + Math.min(30, Math.sqrt(pop) / 7) + R() * 15 :
        (geo && geo.fishery >= 5 ? 22 : 15) + R() * 13;
      const start = apron(i), limit = Math.min(want + start, reaches[i - 1], reaches[i], reaches[i + 1]);
      for (let d = start; d <= limit; d += 3) {
        if (!site.wet(x + nx * d - ny * wp / 2, y + ny * d + nx * wp / 2, 1) || !site.wet(x + nx * d + ny * wp / 2, y + ny * d - nx * wp / 2, 1)) break;
        len = d;
      }
      if (len < start + (form === "landing" ? 6 : 10)) continue;
      const foot = form === "landing" ? -1.2 : start;
      const flare = form === "landing" ? 1.7 : 1;
      const bx = x + nx * foot, by = y + ny * foot, ex = x + nx * len, ey = y + ny * len, ox = -ny * wp / 2, oy = nx * wp / 2;
      const q = [bx + ox * flare, by + oy * flare, ex + ox, ey + oy, ex - ox, ey - oy, bx - ox * flare, by - oy * flare];
      if (!c.clearOfMoat(bx,by,ex,ey,wp*0.5+4) || !clearOfBridge(q, c.bridges) || piers.some(d => satDepth(d.poly,q) > 0)) continue;
      const poly = Float32Array.from(area(q)>0 ? q : [q[6],q[7],q[4],q[5],q[2],q[3],q[0],q[1]]);
      piers.push({ i, x, y, nx, ny, start: foot, len, wp, poly, cargo });
    }
    const cargo = (form === "quay" ? piers.slice(0,1) : piers).filter(s => s.cargo).map(s => s.i).sort((a: number,b: number) => a-b);
    const quays = connectWharves(c, line, nrm, apronBuilt, !!fortF, wq, cargo);
    for (let i = 0; i < apronBuilt.length; i++) if (apronBuilt[i]) docks.push(quayParts[i]);
    if (!docks.length) return null;
    for (const pier of piers) {
      if (!apronBuilt[pier.i-1] || !apronBuilt[pier.i]) continue;
      berthLocations.push(pier);
      docks.push({poly:pier.poly, kind:"pier"});
      if (form === "landing" || form === "quay") break;
    }
    let mid = Math.floor(n/2);
    if (!apronBuilt[mid]) mid = apronBuilt.findIndex(Boolean);
    let fairway: number[] | null = null;
    if (form === "basin") {
      const basin = planBreakwater({ site, bridges: c.bridges, docks, line, nrm, reaches, apronBuilt, alongBank, stone: stone3, bayDepth });
      if (basin && basin.mole.every(({poly:q}) =>
        c.clearOfMoat((q[0]+q[6])/2,(q[1]+q[7])/2,(q[2]+q[4])/2,(q[3]+q[5])/2,6))) {
        docks.push(...basin.mole);
        lights.push(...basin.light);
        fairway = basin.fairway;
      }
    }
    if (form === "basin" && !lights.length) form = "piers";
    if (form === "piers" && berthLocations.length < 2) form = "quay";
    const mooringObstacles: HarborFleetDock[] = fairway ? [...docks, { poly: fairway }] : docks;
    const boats = planHarborFleet({
      site,
      bridges: c.bridges,
      docks: mooringObstacles,
      line,
      nrm,
      reaches,
      apronBuilt: apronBuilt,
      apron,
      alongBank,
      berthLocations,
      form,
      waterKind,
      population: pop,
      fishery: geo?.fishery ?? 0,
      deep: geo?.port === "deep",
      seed: p.seed
    });
    const labelOffset = Math.min(40, reaches[mid] * 0.85);
    return { docks, boats, lights, waterKind, quays, form, label: [line[mid * 2] + nrm[mid * 2] * labelOffset, line[mid * 2 + 1] + nrm[mid * 2 + 1] * labelOffset] };
  }

