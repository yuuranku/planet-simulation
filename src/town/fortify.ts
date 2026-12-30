  // 星球推演 · 城市生成器源码/src/fortify.js
// 圈内待转片段提供的全局，拼装时清理
interface Window {
    DataWonders?: any;
    TownFortCourts?: any;
}
interface FortifyFrame {
    cx: number;
    cy: number;
    ux: number;
    uy: number;
    a: number;
    b: number;
    th?: number;
    s?: number;
    bad?: number;
    cornerGap?: number;
    outerArea?: number;
    [key: string]: any;
}
interface FortifyMoat {
    pts: any;
    w: number;
    water: boolean;
    closed: boolean;
    [key: string]: any;
}
  var CITY_KIND_LABEL: Record<string, string> = { town: "\u5E02\u9547", seat: "\u6CBB\u6240", capital: "\u90FD\u57CE", port: "\u6E2F\u57CE", fort: "\u5821\u5792", pass: "\u5173\u9698" };
  var CITY_PLAN_LABEL: Record<string, string> = { axial: "\u4E2D\u8F74\u65B9\u57CE", grid: "\u65B9\u683C", organic: "\u4F9D\u5730\u5F62", radial: "\u73AF\u5F62\u653E\u5C04", maze: "\u9662\u843D\u5DF7\u57CE" };
  var WALL_LABEL: Record<string, string> = { rect: "\u65B9\u57CE", follow: "\u987A\u5730\u5F62\u57CE\u5899", round: "\u5706\u57CE", bastion: "\u68F1\u5821", none: "\u4E0D\u7B51\u57CE" };
  function resolveCity(input: any, want: any, axes: any, p: any, site: InstanceType<typeof Site>, R: () => number): any {
    const c = input.city, L = (!want.culture || want.culture === "auto") && c.lib && c.lib.plan || {}, notes: string[] = [];
    const pick = (v: string | undefined, d: string) => v && v !== "auto" ? v : d;
    const hasSea = !!site.fine?.kind.includes(1);
    const hasLake = !!site.fine?.kind.includes(2);
    const portCity = c.type === "lake-port" ? hasLake : (c.type === "port" || c.type === "island-port") && hasSea;
    let kind = want.kind && want.kind !== "auto" ? want.kind : null;
    if (!kind) {
      if (c.capital) kind = "capital";
      else if (c.refuge && !c.fort) kind = "town";
      else if (c.ancientPort && hasSea) kind = "port";
      else if (c.fort?.siteType === "route-gate" || c.fort?.siteType === "mountain-pass") kind = "pass";
      else if (c.type === "fort") kind = "fort";
      else if (axes.terrain === "pass" || c.type === "pass") kind = axes.terrain === "plain" || axes.terrain === "river" || axes.terrain === "estuary" ? "fort" : "pass";
      else if (portCity) kind = "port";
      else if (c.seat) kind = "seat";
      else kind = "town";
    }
    const cul = (p && p.axes || axes).culture;
    const governmentCore = politicalSeat(c.realm, cul);
    const seat = kind === "capital" || c.capital && kind !== "fort" && kind !== "pass" ? governmentCore ?? "yamen" : null;
    let grade = 0;
    if (kind === "capital") {
      const rl = c.realm, popC = c.population;
      if (want.grade > 0) grade = Math.max(1, Math.min(3, want.grade | 0));
      else if (rl) {
        const share = rl.popMax > 0 ? rl.pop / rl.popMax : 0.5, top = rl.rank <= Math.max(1, Math.round(rl.count * 0.15));
        const small = rl.form === "chiefdom" || rl.form === "nomadic" || rl.cities <= 2 || share < 0.1 || popC < 12e3;
        grade = small ? 1 : (rl.form === "empire" || top && share > 0.55) && popC >= 4e4 ? 3 : 2;
        if (rl.form === "cityRepublic" && grade > 2) grade = 2;
      } else grade = popC >= 1e5 ? 3 : popC >= 25e3 ? 2 : 1;
      if (seat === "palace" && (c.realm?.form === "empire" || c.realm?.imperial)) grade = 3;
      else if (c.realm) grade = Math.min(2, grade);
      if (seat) notes.push("\u9996\u90FD\u9A7B\u5730\u968F\u56FD\u5BB6\u653F\u4F53\u9009\u5740\uFF0C\u89C4\u6A21\u7531\u57CE\u5E02\u4EBA\u53E3\u4E0E\u53EF\u7528\u8857\u574A\u51B3\u5B9A\u3002");
    }
    const defPlan = cul === "east" ? "axial" : cul === "mideast" ? "maze" : kind === "capital" && R() < 0.4 ? "radial" : "organic";
    let plan2 = pick(want.plan, pick(L.plan, pick(p && p.preferredPlan, defPlan)));
    let defWall = plan2 === "axial" || plan2 === "grid" ? "rect" : plan2 === "radial" ? "round" : "follow";
    if (cul === "east" && defWall === "rect" && kind !== "capital" && kind !== "pass") {
      const t = axes.terrain, h = R();
      const pRect = t === "plain" ? 0.62 : t === "river" || t === "estuary" ? 0.42 : 0.25, pRound = t === "plain" ? 0.16 : 0.14;
      defWall = h < pRect ? "rect" : h < pRect + pRound ? "round" : "follow";
    }
    let wall = pick(L.wall, defWall);
    const rl = c.realm, gov = rl?.government, form = rl?.form;
    const regime = kind === "fort" || kind === "pass" ? null : gov === "nomad" || form === "nomadic" ? "nomad" : form === "primitive" ? "primitive" : gov === "tribal" || form === "tribal" || form === "chiefdom" ? "tribal" : gov === "city" || form === "cityRepublic" || form === "league" ? "cityState" : null;
    const camp = regime === "nomad" || regime === "primitive" || regime === "tribal";
    const medieval = c.era === "medieval";
    const modern = c.era === "industrial" || c.era === "contemporary";
    // 只继承当时已具筑城规模的城防。古村在近代才扩张，不补造古城墙。
    const history = c.wallHistory;
    const townLimit = 4200, medievalLimit = 1000;
    const defenseLimit = kind === "capital" ? 1 : c.seat || kind === "seat" ? 500 :
      regime === "cityState" ? medievalLimit : townLimit;
    const inherited = !L.custom && !camp && (c.era === "preindustrial" || modern) && history?.medieval >= defenseLimit;
    const medievalRules = (medieval || inherited) && !L.custom;
    const wallFrom = medievalRules ? medievalLimit : +L.wallFrom > 0 ? +L.wallFrom : cul === "east" ? 1500 : cul === "west" ? 1200 : 2e3;
    const smallTown = kind === "town" && c.tier === "town";
    const priorWall = inherited || modern && !L.custom && !camp && (wall !== "none" || regime === "cityState") &&
      history?.preindustrial >= (smallTown ? Math.max(defenseLimit, wallFrom) : defenseLimit);
    if (medievalRules && wall === "none" && c.deep?.kind !== "seabed") wall = defWall;
    if (smallTown && c.population < wallFrom && wall !== "none") {
      wall = "none";
      notes.push(`\u4EBA\u53E3 ${c.population} \u4F4E\u4E8E\u7B51\u57CE\u95E8\u69DB ${wallFrom}\uFF1A\u4E0D\u7B51\u57CE\u5899\u3002`);
    }
    if ((kind === "fort" || kind === "pass") && wall === "none") wall = defWall === "round" ? "follow" : defWall;
    if (wall === "follow" && !L.wall && cul === "west" && c.population > 4e4 && R() < 0.5) wall = "bastion";
    if (portCity && kind !== "capital" && kind !== "pass" && kind !== "fort" && (wall === "rect" || wall === "round")) {
      wall = "follow";
    }
    let moat = L.moat && L.moat !== "auto" ? L.moat : null;
    if (moat === "ditch") moat = "none";
    if (!moat) {
      let wetSrc = hasLake || c.type === "river-city" || input.climate && input.climate.precipMm > 900;
      if (!wetSrc && site.fine && site.fine.rd) {
        for (let k = 0; k < site.fine.rd.length; k += 53) if (site.fine.rd[k] < 0) {
          wetSrc = true;
          break;
        }
      }
      const base = cul === "east" ? 0.85 : cul === "west" ? 0.6 : 0.2;
      const size = kind === "capital" ? 1.25 : kind === "seat" ? 1 : kind === "fort" ? 0.55 : kind === "pass" ? 0 : c.population > 2e4 ? 0.9 : 0.6;
      const relief = axes.terrain === "valley" || axes.terrain === "mountain" || axes.terrain === "hill" ? 0.35 : 1;
      moat = wetSrc && R() < base * size * relief ? "water" : "none";
      if (moat === "none") notes.push(wetSrc ? "\u57CE\u5899\u5916\u672A\u6316\u62A4\u57CE\u6CB3\u3002" : "\u57CE\u5740\u7F3A\u6C34\uFF1A\u57CE\u5899\u5916\u4E0D\u6316\u62A4\u57CE\u6CB3\u3002");
    }
    if (kind === "pass") moat = "none";
    let gates = pick(L.gates, kind === "pass" ? "2" : cul === "east" && kind !== "capital" && R() < 0.3 ? "3" : grade === 3 ? "many" : "4");
    const localCore = pick(L.core, cul === "east" ? "yamen" : cul === "mideast" ? "mosque" : kind === "fort" ? "castle" : "cathedral");
    const ceremonialCore = localCore === "palace" || localCore === "townhall" && governmentCore !== "townhall";
    const core = seat || (ceremonialCore ? cul === "east" ? "yamen" : cul === "mideast" ? "mosque" : "cathedral" : localCore);
    const suburb = pick(L.suburb, kind === "fort" || kind === "pass" ? "none" : "ribbon");
    const orient = pick(L.orient, cul === "east" ? "south" : "terrain");
    if (kind === "pass") {
      plan2 = "organic";
      wall = "follow";
    }
    // 松散政体的城：游牧汗庭不筑城、部落以木栅或不设防、城邦以广场与议事厅为心
    const manualPlan = want.plan && want.plan !== "auto";
    if (regime === "nomad") {
      if (!manualPlan) plan2 = "radial";
      notes.push("\u6E38\u7267\u653F\u6743\uFF1A\u4E0D\u7B51\u57CE\u90ED\uFF0C\u6BE1\u5E10\u6309\u90E8\u4F17\u56F4\u7ED5\u6C57\u5EF7\u800C\u5C45\uFF08\u65A1\u8033\u6735\uFF09\uFF0C\u5E10\u95E8\u671D\u5357\uFF0C\u5E10\u5916\u662F\u7F8A\u5708\u4E0E\u9A6C\u6869\u3002");
    } else if (regime === "primitive") {
      wall = "none";
      moat = "none";
      if (!manualPlan) plan2 = "organic";
      notes.push("\u8BF8\u90E8\u805A\u843D\uFF1A\u6CA1\u6709\u57CE\u90ED\u4E0E\u8857\u574A\uFF0C\u8305\u8349\u5706\u5C4B\u548C\u7CAE\u4ED3\u56F4\u7740\u516C\u5171\u573A\u5730\u6563\u5E03\u3002");
    } else if (regime === "tribal") {
      moat = "none";
      if (!manualPlan) plan2 = "organic";
      wall = (medieval || c.population >= 5e3) && wall !== "none" ? "follow" : "none";
      notes.push(wall === "none" ? "\u90E8\u843D\u8054\u76DF\uFF1A\u9152\u957F\u5385\u524D\u7559\u51FA\u96C6\u4F1A\u573A\uFF0C\u5404\u6C0F\u65CF\u7684\u957F\u5C4B\u4E0E\u5706\u5C4B\u6210\u7EC4\u6563\u5C45\uFF0C\u4E0D\u7B51\u57CE\u5899\u3002" : "\u90E8\u843D\u8054\u76DF\uFF1A\u5927\u805A\u843D\u53EA\u56F4\u4E00\u9053\u6728\u6805\u571F\u5792\uFF0C\u4E0D\u7B51\u7816\u77F3\u57CE\u5899\u3002");
    } else if (regime === "cityState") {
      if (!manualPlan && (plan2 === "axial" || plan2 === "grid")) plan2 = "organic";
      if (!L.custom && (wall === "rect" || wall === "none" && c.population >= defenseLimit && (!smallTown || c.population >= wallFrom))) wall = "follow";
      notes.push("\u57CE\u90A6\uFF1A\u6CA1\u6709\u738B\u5BAB\uFF0C\u8BAE\u4E8B\u5385\u4E0E\u5E02\u573A\u5E7F\u573A\u5C45\u57CE\u5FC3\uFF0C\u8857\u5DF7\u987A\u5730\u5F62\u4E0E\u6C34\u5CB8\u751F\u957F\u3002");
    }
    if (c.oasis && !manualPlan) {
      plan2 = "organic";
      if (wall === "rect") wall="follow";
      notes.push(c.oasis.name+"的泉水流入两侧灌渠，街巷沿泉岸和可建地展开。");
    } else if (c.formerCapital && !manualPlan && !c.wonderCity) {
      plan2 = cul === "east" ? "axial" : "radial";
      if (wall === "none" && !L.custom) wall = "follow";
      notes.push(c.formerCapital.history);
    }
    const wonder = c.wonderCity;
    if (c.refuge && !c.fort && !wonder && !manualPlan) {
      plan2 = c.refuge.kind==="dome" ? "radial" : "organic";
      wall = c.refuge.kind==="monastery" ? "follow" : "round";
      notes.push("冰原岩台上，住区与温室共用炉井，暖廊避开冰隙。");
    } else if (c.magicCity && !wonder && !manualPlan && kind !== "pass" && kind !== "fort") {
      const forms: Record<string, string[]> = {
        tower:["radial","round"], college:["grid","rect"], cloud:["radial","none"],
        shrine:["axial","rect"], ward:["radial","bastion"], mine:["organic","follow"],
        port:["organic","follow"], veil:["maze","follow"]
      };
      const form = forms[c.magicCity.key];
      if (form) [plan2, wall] = form;
      notes.push(c.magicCity.kind+"依"+c.magicCity.wind+"的风势布局，沿街预留"+c.magicCity.institution+"用地。");
    }
    if (wonder && !manualPlan) {
      const forms: Record<string, string[]> = {
        "city-aqueduct":["grid","follow"], "city-round":["radial","round"], "city-planned":["axial","rect"], "city-temples":["radial","follow"],
        "city-gleam":["axial","rect"], "city-mudtower":["maze","follow"], "city-floating":["radial","round"],
        "city-cliff":["organic","follow"], "city-peak":["radial","follow"], "city-under":["maze","follow"],
        "city-reef":["organic","none"], "city-lake":["radial","follow"]
      };
      if (forms[wonder.proto]) [plan2, wall] = forms[wonder.proto];
      if (wonder.proto==="city-lake") moat="water";
      notes.push(wonder.name+"："+wonder.nick+"的城区按其形制布置街路、街坊和公共建筑。");
    }
    // 有编年依据的近代新城向外开放。无编年资料时沿用文化规制，专门城址仍按其形制布防。
    const ordinary = !wonder && !c.formerCapital && kind !== "fort" && kind !== "pass" && !camp;
    const newTown = modern && history && !priorWall && ordinary && !L.custom && !c.magicCity && !c.refuge;
    if (wonder?.proto==="city-canal" || newTown) {
      wall="none";
      notes.push("开放城镇的街路随地形和既有道路延伸。");
    }
    // 小治所沿街布置，常规治所保留城防，关隘、旧都和奇观城沿用专门规制。
    const smallScale = ordinary ? clamp((10000-c.population)/8000,0,1)*(kind==="capital" ? .55 : 1) : 0;
    if (smallScale && !L.custom) {
      if (!manualPlan && !c.deep && !c.magicCity && (kind==="town" || kind==="port" || kind==="seat" && p.smallSeat) && smallScale>.38 && regime!=="cityState") {
        plan2="organic";
        if (p.smallSeat || c.population < townLimit && !c.seat && !c.capital) wall="none";
        else if(wall==="rect" || wall==="round" || wall==="bastion") wall="follow";
      }
      if (smallScale>.45) {
        if (kind!=="capital") moat="none";
        if (gates==="4" || gates==="many") gates="3";
      }
    }
    if (c.magicCity?.key==="cloud" && kind!=="pass" && kind!=="fort") {
      wall="none";
      notes.push("外沿以悬崖为界，传送阵连通城内外，不设城墙和护城河。");
    }
    // 特殊城镇可改变营地的街路布局，但游牧聚落仍保持开放。
    if (regime === "nomad") wall = "none";
    if (priorWall && ordinary && wall !== "none") notes.push("沿用旧城城防，城外街区沿既有道路延伸。");
    if(wall==="none")moat="none";
    const big = kind === "capital" ? [1.15, 1.4, 1.7][grade - 1] : kind === "seat" ? 1.1 : 1;
    const scale = Math.sqrt(Math.max(0,c.fort?.capacity ?? c.population));
    const fortWidth = kind === "pass" ? Math.min(7.5,4.2+scale*.08)
      : kind === "fort" ? Math.min(9,(cul==="east"?5.8:4.1)+scale*.09) : 0;
    const wallW = fortWidth || (regime === "tribal" ? 2.6 : (cul === "east" ? 9 : cul === "mideast" ? 5 : 4) * big * (1-.29*smallScale));
    const towerSp = cul === "east" ? 85 : cul === "mideast" ? 38 : 55;
    if (portCity && wall==="follow") notes.push("港区城墙依岸线选址，保留码头通道。");
    const planLight = plan2 === "axial" && c.magicCity?.key !== "shrine" && (kind !== "capital" || grade === 1) && kind !== "pass";
    const countryName = typeof c.country === "string" ? c.country : c.country?.name;
    const seatTitle = seat && politicalSeatTitle(seat, c.realm, grade, countryName);
    return { kind, smallScale, plan: plan2, wall, moat, gates, core, seat, seatTitle, republic: governmentCore === "townhall", suburb, orient, wallW, towerSp, notes, cross: false, planLight, portCity, grade, regime, palisade: regime === "tribal" && wall !== "none" };
  }
  function pickStrongSite(site: any, CP: any, M: number[], input: any, p: any): number[] {
    if (CP.kind === "pass") {
      CP.passAxis = pickPassAxis(site, input, p, M);
      return [CP.passAxis.x, CP.passAxis.y];
    }
    CP.stronghold = planStronghold(site, CP, M, input, p);
    return CP.stronghold ? [CP.stronghold.x, CP.stronghold.y] : M;
  }
  function closeRing(P2: number[]): number[] {
    return P2.concat([P2[0], P2[1]]);
  }
  function ringOrient(P2: number[]): number[] {
    return area(P2) > 0 ? P2 : rev(P2);
  }
  function offsetRing(P2: number[], d: number): number[] {
    const m = P2.length / 2, out: number[] = [];
    for (let i = 0; i < m; i++) {
      const a = (i - 1 + m) % m, b = (i + 1) % m, tx = P2[b * 2] - P2[a * 2], ty = P2[b * 2 + 1] - P2[a * 2 + 1], tl = Math.hypot(tx, ty) || 1;
      out.push(P2[i * 2] + ty / tl * d, P2[i * 2 + 1] - tx / tl * d);
    }
    return out;
  }
  function offsetOut(P2: number[], d: number): number[] {
    let O = offsetRing(P2, d);
    const m = P2.length / 2;
    let out = 0, tot = 0;
    for (let i = 0; i < m; i += Math.max(1, m >> 4)) {
      tot++;
      if (!pointInPoly(O[i * 2], O[i * 2 + 1], P2)) out++;
    }
    if (d > 0 === out < tot / 2) O = offsetRing(P2, -d);
    return O;
  }
  function resampleRing(P2: number[], ds: number): number[] {
    return lfResample(closeRing(P2), ds).slice(0, -2);
  }
  function fitWallRect(site: any, C0: number[], A: number, aspect: number, theta: number, p: any, strict: boolean, rotFree: boolean, slopeK: number = 1.15, toWater: boolean = false, urban: any = null, wallWidth: number = 0, refine: boolean = false): FortifyFrame | null {
    const half = site.half;
    let best: any = null;
    const subdivisions = refine ? 2 : 1;
    const R8 = (toWater ? 8 : 4) * subdivisions;
    for (const sc of urban ? [1, 0.8, 0.62, 0.46, 0.32] : [1, 0.85, 0.7]) {
      const a = Math.sqrt(A * sc * aspect) / 2, b = Math.sqrt(A * sc / aspect) / 2;
      const rots = strict ? [0] : rotFree ? [-0.15, -0.07, 0, 0.07, 0.15] : [-0.2, -0.1, 0, 0.1, 0.2];
      const step = Math.min(a, b) * 0.2 / (urban ? Math.sqrt(sc) : 1) / subdivisions;
      for (const dr of rots) {
        const th = theta + dr, ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux;
        for (let oy = -R8; oy <= R8; oy++) for (let ox = -R8; ox <= R8; ox++) {
          if (refine && ox % 2 === 0 && oy % 2 === 0) continue;
          const cx = C0[0] + ox * step, cy = C0[1] + oy * step;
          if (site.cityIsland && !site.cityIsland[site.idx(cx, cy)]) continue;
          let bad = 0, tot = 0, inW = 0;
          const corners = [0, 0, 0, 0];
          for (let jj = -10; jj <= 10; jj++) for (let ii = -10; ii <= 10; ii++) {
            const x = cx + ux * a * ii / 10.3 + vx * b * jj / 10.3, y = cy + uy * a * ii / 10.3 + vy * b * jj / 10.3;
            tot++;
            const w = site.wet(x, y, 10);
            if (w && site.riverDist(x, y) < 10) inW++;
            if (urban && Math.abs(ii) >= 6 && Math.abs(jj) >= 6) {
              const k = site.idx(x, y);
              if (k >= 0 && urban[k] >= 0.4) corners[Number(ii > 0) + 2 * Number(jj > 0)]++;
            }
            if (Math.abs(x) > half * 0.92 || Math.abs(y) > half * 0.92 || w || site.slopeAt(x, y) > p.maxSlope * slopeK) bad++;
          }
          if (inW / tot > 0.035) continue;
          let pw = 0, pt = 0, tr = 0, prevW = -1;
          const runAt: number[] = [];
          for (const [qa, qb] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let t = -1; t <= 1; t += 0.04) {
            const uu = qa ? qa * a : (qb > 0 ? -t : t) * a, vv = qb ? qb * b : (qa > 0 ? t : -t) * b, x = cx + ux * uu + vx * vv, y = cy + uy * uu + vy * vv;
            pt++;
            const w = site.wet(x, y, 6) ? 1 : 0;
            if (w) pw++;
            if (prevW >= 0 && w !== prevW) {
              tr++;
              if (w) runAt.push(pt);
            }
            prevW = w;
          }
          if (tr > 4) continue;
          if (runAt.length === 2) {
            const d = Math.abs(runAt[1] - runAt[0]) / pt;
            if (Math.min(d, 1 - d) < 0.3) continue;
          }
          let gapPen = 0;
          if (toWater) {
            let gap = Infinity;
            for (const [qa, qb] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
              let sum = 0, cnt = 0;
              for (let t = -0.8; t <= 0.81; t += 0.1) {
                const uu = qa ? qa * a : t * a, vv = qb ? qb * b : t * b, x = cx + ux * uu + vx * vv, y = cy + uy * uu + vy * vv, k = site.idx(x, y);
                if (k < 0) continue;
                sum += Math.min(site.shoreD[k], 2e3);
                cnt++;
              }
              if (cnt) gap = Math.min(gap, sum / cnt);
            }
            const wantGap = Math.max(170, Math.min(380, (a + b) * 0.2));
            gapPen = Math.abs(Math.min(gap, 2e3) - wantGap) / 220;
          }
          const badScore = bad / tot + pw / pt * 2;
          if (badScore >= 0.08) continue;
          const cornerGap = urban ? Math.max(0, 0.8 - Math.min(...corners) / 25) + corners.reduce((gap, c) => gap + Math.max(0, 0.8 - c / 25), 0) / 4 : 0;
          const s = cornerGap * 3 + bad / tot + pw / pt * 4 + 0.12 * Math.hypot(ox, oy) / (4 * subdivisions) + Math.abs(dr) * 0.05 + (1 - sc) * 0.6 + gapPen;
          // 海湾不能当作一段可开水门的河道。沿四边检查，避免大城漏掉两个采样点之间的海汊。
          if (wallWidth && pw && (!best || s < best.s)) {
            const ring = resampleRing(rectRing({cx,cy,ux,uy,a,b}), 8);
            let coast = false;
            for (let i=0;i<ring.length;i+=2) {
              if (site.wet(ring[i],ring[i+1],wallWidth/2+1) && site.riverDist(ring[i],ring[i+1]) > wallWidth) {
                coast = true;
                break;
              }
            }
            if (coast) continue;
          }
          if ((!best || s < best.s) && wallClearsLakes({ cx, cy, ux, uy, a, b }, site, wallWidth))
            best = { s, bad: badScore, cornerGap, cx, cy, ux, uy, a, b, th };
        }
      }
      if (best && best.bad < 0.06 && !best.cornerGap) break;
    }
    if (best || refine || !site.fine?.lakeDistance) return best;
    return fitWallRect(site, C0, A, aspect, theta, p, strict, rotFree, slopeK, toWater, urban, wallWidth, true);
  }
  function hasBridgeableRiver(site: any, F: FortifyFrame, p: any): boolean {
    let hasRiver = false;
    for (const river of site.rivers) {
      let enters = false, bridge = false;
      for (let i = 3; i + 3 < river.length; i += 3) {
        const x = river[i], y = river[i + 1], width = river[i + 2];
        const u = (x - F.cx) * F.ux + (y - F.cy) * F.uy, v = -(x - F.cx) * F.uy + (y - F.cy) * F.ux;
        if (Math.abs(u) + p.blockDepth > F.a || Math.abs(v) + p.blockDepth > F.b) continue;
        enters = true;
        if (width + 10 > p.maxBridgeSpan || site.seaAt(x, y)) continue;
        const dx = river[i + 3] - river[i - 3], dy = river[i + 4] - river[i - 2], len = Math.hypot(dx, dy);
        if (!len) continue;
        const nx = -dy / len * p.maxBridgeSpan / 2, ny = dx / len * p.maxBridgeSpan / 2;
        if (!site.wet(x + nx, y + ny, 2) && !site.wet(x - nx, y - ny, 2) && Math.max(site.slopeAt(x + nx, y + ny), site.slopeAt(x - nx, y - ny)) < p.maxSlope) {
          bridge = true;
          break;
        }
      }
      if (enters && !bridge) return false;
      if (enters) hasRiver = true;
    }
    return hasRiver;
  }
  function rectRing(F: FortifyFrame): number[] {
    const { cx, cy, ux, uy, a, b } = F, vx = -uy, vy = ux;
    return ringOrient([cx - ux * a - vx * b, cy - uy * a - vy * b, cx + ux * a - vx * b, cy + uy * a - vy * b, cx + ux * a + vx * b, cy + uy * a + vy * b, cx - ux * a + vx * b, cy - uy * a + vy * b]);
  }
  function followRing(site: any, dist: any, A: number, M: number[], p: any, port: boolean, opt: any = {}): any {
    const n = site.n, N = n * n, cell = site.cell, cand = [], reachMax = Math.sqrt(A / Math.PI) * 2.1 + 250;
    const riverOK = (k: number) => opt.cross && site.riverD[k] < 8 && site.riverWidthAt(site.X(k % n), site.Y(k / n | 0)) < p.maxBridgeSpan;
    for (let k = 0; k < N; k++) {
      const i = k % n, j = k / n | 0;
      if (i < 3 || j < 3 || i > n - 4 || j > n - 4 || !isFinite(dist[k]) || dist[k] > reachMax || site.land[k] <= 0 || site.slope[k] > p.maxSlope * 1.2) continue;
      if (site.riverD[k] < 8 && !riverOK(k)) continue;
      if (opt.clip && !opt.clip(site.X(i), site.Y(j))) continue;
      if (opt.allow && !opt.allow[k]) continue;
      cand.push(k);
    }
    // 可达代价以格为单位。远离市心时加入巡行成本，避免沿一条便宜的
    // 岸路无限拉长城廓。陡坡、宽河等不可通行的地段仍由原路径筛掉。
    const radius = Math.sqrt(A / Math.PI);
    const rank = (k: number) => {
      const d = Math.hypot(site.X(k%n)-M[0],site.Y(k/n|0)-M[1]);
      return dist[k] + Math.max(0, d - radius) ** 2 / (radius * cell);
    };
    const scores = new Float32Array(N);
    for (const k of cand) scores[k] = rank(k);
    cand.sort((a: number, b: number) => scores[a] - scores[b] || a - b);
    const mask = new Float32Array((n + 2) * (n + 2)), m = n + 2;
    let acc = 0;
    for (const k of cand) {
      if (acc >= A) break;
      mask[((k / n | 0) + 1) * m + k % n + 1] = 1;
      acc += cell * cell;
    }
    if (port) {
      const M8 = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) M8[k] = mask[k] > 0.5 ? 1 : 0;
      const dIn = lfDist(M8, m, m, cell), band = Math.max(220, Math.sqrt(A / Math.PI) * 0.35);
      for (let j = 3; j < n - 3; j++) for (let i = 3; i < n - 3; i++) {
        const k = j * n + i, km = (j + 1) * m + i + 1;
        if (mask[km] > 0.5 || site.land[k] <= 0 || site.riverD[k] < 0 || !isFinite(dist[k]) ||
            site.slope[k] > p.maxSlope * 1.2 || Math.hypot(site.X(i)-M[0],site.Y(j)-M[1]) > 1.8 * radius) continue;
        if (opt.clip && !opt.clip(site.X(i), site.Y(j))) continue;
        if (site.shoreD[k] < band && dIn[km] < band + cell && dIn[km] <= site.shoreD[k] * 1.6 + cell * 2) mask[km] = 1;
      }
    }
    {
      const r = Math.max(cell * 1.5, Math.sqrt(A / Math.PI) * 0.2), M8 = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) M8[k] = mask[k] > 0.5 ? 1 : 0;
      const dIn = lfDist(M8, m, m, cell), dil = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) {
        const i = k % m, j = k / m | 0, x = site.X(0) + (i - 1) * cell, y = site.Y(0) + (j - 1) * cell;
        dil[k] = dIn[k] <= r && i > 1 && j > 1 && i < m - 2 && j < m - 2 && !site.wet(x, y, 4) ? 0 : 1;
      }
      if (!opt.cross) {
        const seen = new Uint8Array(m * m), st: any[] = [];
        const barrier = (k: number) => {
          const i = k % m - 1, j = (k / m | 0) - 1;
          if (i < 0 || j < 0 || i >= n || j >= n) return true;
          const q = j * n + i;
          return site.land[q] <= 0 || site.riverD[q] < cell * 0.6;
        };
        for (let k = 0; k < m * m; k++) if (M8[k] && !barrier(k)) {
          seen[k] = 1;
          st.push(k);
        }
        while (st.length) {
          const k = st.pop();
          for (const q of [k - 1, k + 1, k - m, k + m]) {
            if (q < 0 || q >= m * m || seen[q] || dil[q] || barrier(q)) continue;
            seen[q] = 1;
            st.push(q);
          }
        }
        for (let k = 0; k < m * m; k++) if (!dil[k] && !seen[k] && !M8[k]) dil[k] = 1;
      }
      const dOut = lfDist(dil, m, m, cell);
      for (let k = 0; k < m * m; k++) if (dOut[k] > r) {
        if (opt.clip || opt.allow) {
          const i = k % m, j = k / m | 0;
          if (opt.clip && !opt.clip(site.X(0) + (i - 1) * cell, site.Y(0) + (j - 1) * cell)) continue;
          if (opt.allow) {
            const ii = Math.min(n - 1, Math.max(0, i - 1)), jj = Math.min(n - 1, Math.max(0, j - 1));
            if (!opt.allow[jj * n + ii]) continue;
          }
        }
        mask[k] = 1;
      }
    }
    let F = mask;
    for (let t = 0; t < 2; t++) F = blur(F, m);
    let best: any = null;
    for (const line of marching(F, m, 0.5)) {
      const pts: number[] = [];
      for (let i = 0; i < line.length - 2; i += 2) pts.push(site.X(0) + (line[i] - 1) * cell, site.Y(0) + (line[i + 1] - 1) * cell);
      if (pts.length < 8) continue;
      const A2 = Math.abs(area(pts)), inM = pointInPoly(M[0], M[1], pts);
      if (!best || inM && !best.inM || inM === best.inM && A2 > best.A) best = { pts, A: A2, inM };
    }
    if (best && (!best.inM && best.A < A * 0.25)) best = null;
    if (!best) return null;
    let P2: any;
    if (opt.smooth) {
      P2 = douglas(closeRing(best.pts), cell * 0.35).slice(0, -2);
      P2 = chaikinClosed(P2, 2);
    } else {
      const tol = Math.max(cell * 0.45, Math.min(32, Math.sqrt(A) * 0.022));
      P2 = douglas(closeRing(best.pts), tol).slice(0, -2);
      for (let it = 0; it < 3 && P2.length > 8; it++) {
        const m2 = P2.length / 2, out2: number[] = [];
        for (let i = 0; i < m2; i++) {
          const a = (i - 1 + m2) % m2, b = (i + 1) % m2, ax = P2[a * 2] - P2[i * 2], ay = P2[a * 2 + 1] - P2[i * 2 + 1], bx = P2[b * 2] - P2[i * 2], by = P2[b * 2 + 1] - P2[i * 2 + 1];
          const c2 = (ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1));
          if (c2 > 0.34) {
            const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), cut = Math.min(la, lb) * 0.35;
            out2.push(P2[i * 2] + ax / la * cut, P2[i * 2 + 1] + ay / la * cut, P2[i * 2] + bx / lb * cut, P2[i * 2 + 1] + by / lb * cut);
          } else out2.push(P2[i * 2], P2[i * 2 + 1]);
        }
        P2 = out2;
      }
    }
    const corners = P2.slice();
    P2 = resampleRing(P2, 12);
    if (port || !opt.smooth) {
      const mg = opt.margin || 8, fixed = new Uint8Array(P2.length / 2);
      for (let i = 0; i < P2.length; i += 2) {
        const x = P2[i], y = P2[i + 1];
        if (opt.cross && site.riverDist(x, y, 300) < 10) continue;
        if (site.fine?.lakeDistance && site.fbil(site.fine.lakeDistance, x, y) < mg + site.fine.cf) continue;
        if (!site.wet(x, y, mg)) continue;
        let best2 = null;
        for (let r = 4; r <= 260 && !best2; r += 4) for (let a = 0; a < 24; a++) {
          const ang = a / 24 * Math.PI * 2, qx = x + Math.cos(ang) * r, qy = y + Math.sin(ang) * r;
          if (site.wet(qx, qy, mg)) continue;
          const d = Math.hypot(qx - M[0], qy - M[1]);
          if (!best2 || d < best2.d) best2 = { x: qx, y: qy, d };
        }
        if (best2) {
          P2[i] = best2.x;
          P2[i + 1] = best2.y;
          fixed[i / 2] = 1;
        }
      }
      for (let it = 0; it < 2; it++) {
        const m2 = P2.length / 2, Q = P2.slice();
        for (let i = 0; i < m2; i++) {
          if (!fixed[i]) continue;
          const a = (i - 1 + m2) % m2, b = (i + 1) % m2, x = (P2[a * 2] + P2[i * 2] * 2 + P2[b * 2]) / 4, y = (P2[a * 2 + 1] + P2[i * 2 + 1] * 2 + P2[b * 2 + 1]) / 4;
          if (!site.wet(x, y, mg)) {
            Q[i * 2] = x;
            Q[i * 2 + 1] = y;
          }
        }
        P2 = Q;
      }
      if (port) {
        const S = resampleRing(chaikinClosed(P2, 1), 12);
        let ok = true;
        for (let i = 0; i < S.length && ok; i += 2) if (site.wet(S[i], S[i + 1], mg * 0.6) && !(opt.cross && site.riverDist(S[i], S[i + 1], 300) < 10)) ok = false;
        P2 = ok ? S : resampleRing(P2, 12);
      }
    }
    const out: any = ringOrient(P2);
    out.corners = corners;
    return out;
  }
  function roundRing(site: any, C: number[], A: number, R: () => number): number[] | null {
    const el = 1 + 0.5 * R(), rot = R() * Math.PI, r = Math.sqrt(A / Math.PI), P2: number[] = [], k = 48, ph = R() * 6;
    for (let i = 0; i < k; i++) {
      const a = i / k * Math.PI * 2, rr = r * (1 + 0.07 * Math.sin(a * 2 + ph * 0.7) + 0.06 * Math.sin(a * 3 + ph) + 0.035 * Math.sin(a * 5 + ph * 2));
      const ex = Math.cos(a) * rr * Math.sqrt(el), ey = Math.sin(a) * rr / Math.sqrt(el);
      P2.push(C[0] + ex * Math.cos(rot) - ey * Math.sin(rot), C[1] + ex * Math.sin(rot) + ey * Math.cos(rot));
    }
    let bad = 0;
    for (let i = 0; i < P2.length; i += 2) if (site.wet(P2[i], P2[i + 1], 6) || Math.abs(P2[i]) > site.half * 0.92 || Math.abs(P2[i + 1]) > site.half * 0.92) bad++;
    return bad / k < 0.08 ? ringOrient(P2) : null;
  }
  function bastionRing(P2: number[], cell: number): number[] {
    let S = douglas(closeRing(P2), Math.max(30, Math.sqrt(Math.abs(area(P2))) * 0.06)).slice(0, -2);
    if (S.length < 10) S = P2;
    S = ringOrient(S);
    const m = S.length / 2, out: number[] = [];
    for (let i = 0; i < m; i++) {
      const a = (i - 1 + m) % m, b = (i + 1) % m, x = S[i * 2], y = S[i * 2 + 1];
      const ax = S[a * 2] - x, ay = S[a * 2 + 1] - y, bx = S[b * 2] - x, by = S[b * 2 + 1] - y, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      const s = Math.min(38, la * 0.22, lb * 0.22), ox = -(ax / la + bx / lb), oy = -(ay / la + by / lb), ol = Math.hypot(ox, oy) || 1;
      const flank = s * 0.55;
      out.push(x + ax / la * s, y + ay / la * s);
      out.push(x + ax / la * s * 0.35 + ox / ol * flank, y + ay / la * s * 0.35 + oy / ol * flank);
      out.push(x + ox / ol * s * 1.6, y + oy / ol * s * 1.6);
      out.push(x + bx / lb * s * 0.35 + ox / ol * flank, y + by / lb * s * 0.35 + oy / ol * flank);
      out.push(x + bx / lb * s, y + by / lb * s);
    }
    void cell;
    return ringOrient(out);
  }
  // March outwards from the curtain. End on a defensible shoulder, never
  // at the length budget or on the downhill side of a ridge.
  function ridgeWing(site: InstanceType<typeof Site>, x0: number, y0: number, ang: number, maxL: number, width: number): number[] | null {
    const pts = [x0,y0], base = site.groundAt(x0,y0);
    const step = 24, clearance = Math.max(3,width*.55);
    let x = x0, y = y0, turn = 0, z = base, bestEnd = 0;
    for (let length = step; length <= maxL; length += step) {
      let score = -Infinity, tx = x, ty = y, tz = z, nextTurn = turn;
      for (let j = -3; j <= 3; j++) {
        const bend = turn+j*.14;
        if (Math.abs(bend) > .82) continue;
        const a = ang+bend, nx = x+step*Math.cos(a), ny = y+step*Math.sin(a);
        if (Math.max(Math.abs(nx),Math.abs(ny)) > site.half*.95) continue;
        const h = site.groundAt(nx,ny);
        if (h < z-2 || h-z > step*1.18) continue;
        const rank = h-1.1*Math.abs(j)-3.7*Math.abs(bend);
        if (rank <= score || !site.segDry(x,y,nx,ny,clearance,3)) continue;
        let stream = false;
        if (site.fine?.cd) for (let i=1;i<=8;i++) {
          if (site.fbil(site.fine.cd,x+(nx-x)*i/8,y+(ny-y)*i/8) <= clearance) {stream=true;break;}
        }
        if (stream) continue;
        score = rank;
        tx = nx; ty = ny; tz = h; nextTurn = bend;
      }
      if (!Number.isFinite(score)) break;
      const grade = (tz-z)/step;
      x = tx; y = ty; z = tz; turn = nextTurn;
      pts.push(x,y);
      const rise = z-base;
      if (length >= 48 && rise >= Math.max(27,.16*length) && grade >= .26) {
        bestEnd = pts.length;
        if (rise >= 64 && site.slopeAt(x,y) >= .4) break;
      }
    }
    return bestEnd ? pts.slice(0,bestEnd) : null;
  }
  function clearGateApproach(site: any, x: number, y: number, ox: number, oy: number, reach: number, width: number): boolean {
    for (let d = -24; d <= reach; d += 3) {
      const px = x + d * ox, py = y + d * oy;
      if (site.wet(px, py, width) || site.fine?.cd && site.fbil(site.fine.cd, px, py) <= width) return false;
    }
    return true;
  }
  function moatWaterLevel(site: any, x: number, y: number): number | null {
    const f = site.fine;
    if (!f) return site.groundAt(x, y);
    const col = Math.round((x + site.half) / f.cf), row = Math.round((y + site.half) / f.cf);
    let nearest = Infinity, level: number | null = null;
    for (let j = Math.max(0, row - 1); j <= Math.min(f.nf - 1, row + 1); j++) {
      for (let i = Math.max(0, col - 1); i <= Math.min(f.nf - 1, col + 1); i++) {
        const k = j * f.nf + i, d = Math.hypot(i * f.cf - site.half - x, j * f.cf - site.half - y);
        if (f.depth[k] > 0 && d < nearest) {
          nearest = d;
          level = f.dem[k] + f.depth[k];
        }
      }
    }
    return level;
  }
  function circularRuns(flags: any, value: any): Array<{ start: number; len: number }> {
    const n = flags.length, gap = flags.findIndex((v: any) => v !== value);
    if (gap < 0) return [{ start: 0, len: n }];
    const runs: Array<{ start: number; len: number }> = [];
    for (let j = 1; j <= n; j++) {
      const i = (gap + j) % n;
      if (flags[i] !== value) continue;
      const last = runs[runs.length - 1];
      if (last && (last.start + last.len) % n === i) last.len++;
      else runs.push({ start: i, len: 1 });
    }
    return runs;
  }
  function planWetMoat(site: any, poly: number[], wallW: number, width: number, setback: number): FortifyMoat | null {
    const ds = 10, walls = resampleRing(poly, ds), offset = wallW / 2 + setback + width / 2;
    const banks = offsetOut(walls, offset), n = banks.length / 2;
    if (n < 8) return null;
    const point = (i: number) => [banks[i * 2], banks[i * 2 + 1]];
    const screen = Math.min(330, Math.max(width * 4, n * ds * 0.055));
    const step = Math.max(2, Math.min(6, site.fine?.cf || 4));
    const mouths: any[] = new Array(n), front = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = point(i), dx = (x - walls[2 * i]) / offset, dy = (y - walls[2 * i + 1]) / offset;
      for (let d = 0; d <= screen; d += step) {
        const px = x + dx * d, py = y + dy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) >= site.half) break;
        if (!site.wet(px, py, -Math.min(width * 0.18, step))) continue;
        const level = moatWaterLevel(site, px, py);
        if (level === null) continue;
        mouths[i] = { x: px, y: py, level, d };
        front[i] = 1;
        break;
      }
    }
    for (const r of circularRuns(front, 0)) if (r.len < n && r.len * ds < width * 3)
      for (let j = 0; j < r.len; j++) front[(r.start + j) % n] = 1;
    for (const r of circularRuns(front, 1)) if (r.len * ds < Math.min(160, Math.max(60, n * ds * 0.045)))
      for (let j = 0; j < r.len; j++) front[(r.start + j) % n] = 0;
    function viable(pts: any, closed: boolean, firstLevel?: any, lastLevel?: any, slack: number = 0): FortifyMoat | null {
      let low = Infinity, high = -Infinity, creekLow = Infinity, creekHigh = -Infinity, length = 0, alongRiver = 0;
      for (let i = 2; i < pts.length; i += 2) {
        const x = pts[i - 2], y = pts[i - 1], dx = pts[i] - x, dy = pts[i + 1] - y;
        const span = Math.hypot(dx, dy), steps2 = Math.max(1, Math.ceil(span / step));
        length += span;
        for (let j = 1; j <= steps2; j++) {
          const px = x + dx * j / steps2, py = y + dy * j / steps2;
          if (Math.max(Math.abs(px), Math.abs(py)) + width / 2 >= site.half || pointInPoly(px, py, poly)) return null;
          // 近岸濠口可以汇入天然河，但不得沿着同一条河再挖出一条窄水带。
          alongRiver = site.riverDist(px,py) < width / 2 + 5 ? alongRiver + span / steps2 : 0;
          if (alongRiver > width * 3) return null;
          const z = site.groundAt(px, py);
          if (site.wet(px, py)) {
            if (closed) {
              const h = moatWaterLevel(site, px, py);
              if (h !== null) {
                creekLow = Math.min(creekLow, h);
                creekHigh = Math.max(creekHigh, h);
              }
            }
            continue;
          }
          if (site.fine?.cd && site.fbil(site.fine.cd, px, py) <= 0) {
            creekLow = Math.min(creekLow, z);
            creekHigh = Math.max(creekHigh, z);
            continue;
          }
          if (site.slopeAt(px, py) > 0.14) return null;
          low = Math.min(low, z);
          high = Math.max(high, z);
        }
      }
      if (closed) {
        firstLevel = creekLow;
        lastLevel = creekHigh;
      }
      const lowWater = Math.min(firstLevel, lastLevel), highWater = Math.max(firstLevel, lastLevel);
      if (!Number.isFinite(lowWater) || !Number.isFinite(high) || highWater - lowWater > Math.min(2, length * 15e-4)) return null;
      if (high - lowWater > Math.min(8, Math.max(3, width * 0.24)) + slack || highWater - low > 1 + slack) return null;
      return { pts: Float32Array.from(pts), w: width, water: true, closed };
    }
    if (!front.includes(1)) return viable(closeRing(banks), true);
    const runs = circularRuns(front, 1);
    const result: any[] = [];
    for (let i = 0; i < runs.length; i++) {
      const left = runs[i], right = runs[(i + 1) % runs.length];
      const dryStart = (left.start + left.len) % n, dryLen = (right.start - dryStart + n) % n;
      if (dryLen < Math.max(8, n * 0.22)) continue;
      const end = (r: any, fromEnd: boolean) => {
        let best = -1, cost = Infinity;
        for (let j = 0; j < Math.max(1, Math.ceil(r.len / 3)); j++) {
          const k = (r.start + (fromEnd ? r.len - 1 - j : j)) % n, m = mouths[k];
          if (m && j * ds + m.d * 1.4 < cost) {
            best = k;
            cost = j * ds + m.d * 1.4;
          }
        }
        return best;
      };
      const a = end(left, true), b = end(right, false);
      if (a < 0 || b < 0 || a === b) continue;
      const from = mouths[a], to = mouths[b], pts = from.d ? [from.x, from.y] : [];
      for (let j = 0; j <= (b - a + n) % n; j++) pts.push(...point((a + j) % n));
      if (to.d) pts.push(to.x, to.y);
      const ring: number[] = [];
      for (let j = 0; j <= (b - a + n) % n; j++) ring.push(...point((a + j) % n));
      const curved = moatMouthCurves(site, ring, from, to, width, ds);
      const plain = viable(pts, false, from.level, to.level), moat = plain && (curved && viable(curved, false, from.level, to.level, 1.5) || plain);
      if (moat) result.push({ moat, dryLen });
    }
    result.sort((a: any, b: any) => b.dryLen - a.dryLen);
    return result[0]?.moat || null;
  }
  // 濠口：沿城濠走向顺弯入水，不在岸边拐直角；濠口再伸进水里半个濠宽，和河、湖、海的水面接成一片
  function moatMouthCurves(site: any, ring: number[], from: any, to: any, width: number, ds: number): number[] | null {
    const m = ring.length / 2;
    if (m < 8) return null;
    const P = (i: number) => [ring[i * 2], ring[i * 2 + 1]];
    const reach = (x: number, y: number, ux: number, uy: number) => {
      const out: number[] = [];
      let wetSeen = false;
      for (let d = 2; d <= width * 0.9; d += 2) {
        const px = x + ux * d, py = y + uy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) + width / 2 >= site.half) break;
        const wet = site.wet(px, py, 0);
        if (wetSeen && !wet) break;
        if (wet) wetSeen = true;
        out.push(px, py);
        if (site.wet(px, py, -width * 0.45)) break;
      }
      const k = out.length;
      return k ? [out[k - 2], out[k - 1]] : null;
    };
    const end = (mouth: any, idx: number, step: number) => {
      const k = Math.min(Math.floor(m / 3), Math.max(2, Math.ceil(width * 1.6 / ds)));
      const [rx, ry] = P(idx), [px0, py0] = P(idx + step * k), [qx, qy] = P(idx + step * (k + 1));
      let mx = rx, my = ry, ux: number, uy: number;
      if (mouth.d > width * 0.25) {
        mx = mouth.x;
        my = mouth.y;
        ux = (mx - rx) / mouth.d;
        uy = (my - ry) / mouth.d;
      } else {
        const [sx, sy] = P(idx + step), L = Math.hypot(rx - sx, ry - sy) || 1;
        ux = (rx - sx) / L;
        uy = (ry - sy) / L;
      }
      const tl = Math.hypot(px0 - qx, py0 - qy) || 1, tx = (px0 - qx) / tl, ty = (py0 - qy) / tl;
      const L = Math.hypot(mx - px0, my - py0), h = L * 0.42;
      const c1x = px0 + tx * h, c1y = py0 + ty * h, c2x = mx - ux * h, c2y = my - uy * h;
      const n2 = Math.max(3, Math.ceil(L / (ds * 0.8))), pts: number[] = [];
      for (let t = 1; t <= n2; t++) {
        const v = t / n2, w = 1 - v;
        pts.push(w * w * w * px0 + 3 * w * w * v * c1x + 3 * w * v * v * c2x + v * v * v * mx, w * w * w * py0 + 3 * w * w * v * c1y + 3 * w * v * v * c2y + v * v * v * my);
      }
      const tip = reach(mx, my, ux, uy);
      if (tip) pts.push(tip[0], tip[1]);
      return { pts, keep: idx + step * k };
    };
    const A = end(from, 0, 1), B = end(to, m - 1, -1);
    if (A.keep >= B.keep - 1) return null;
    const out: number[] = [];
    for (let i = A.pts.length - 2; i >= 0; i -= 2) out.push(A.pts[i], A.pts[i + 1]);
    for (let i = A.keep; i <= B.keep; i++) out.push(...P(i));
    out.push(...B.pts);
    return out;
  }
  function addWetMoat(fort: any, moat: FortifyMoat): void {
    fort.moats.push(moat);
    const pts = moat.pts;
    for (let i = 2; i < pts.length; i += 2)
      fort.mask.push([pts[i - 2], pts[i - 1], pts[i], pts[i + 1], moat.w / 2 + 4]);
  }
  function splitWallAtWater(fort: any, site: any, inCreek: any): void {
    const { line, ring, wallW } = fort, length = line.length;
    const clearance = wallW / 2 + 1;
    const at2 = (s: number) => line.at((s % length + length) % length);
    const wet = (s: number) => {
      const [x, y] = at2(s);
      return site.wet(x, y, clearance) || inCreek?.(x, y);
    };
    const n = Math.max(3, Math.ceil(length / 2)), step = length / n;
    const flags = Uint8Array.from({ length: n }, (_, i) => Number(wet(i * step)));
    if (!flags.some(Boolean)) {
      fort.walls.push({ pts: Float32Array.from(ring), closed: true, w: wallW, kind: "main" });
      fort.hasMainWall = () => true;
      return;
    }
    const gates = fort.gates.map((g: any) => line.near(g.x, g.y, 1).s);
    for (const run of circularRuns(flags, 0)) {
      if (run.len * step >= Math.max(22, wallW * 3.2)) continue;
      const start = (run.start - 0.5) * step;
      if (gates.some((s: number) => (s - start + length) % length <= run.len * step)) continue;
      for (let j = 0; j < run.len; j++) flags[(run.start + j) % n] = 1;
    }
    const cut = (i: number) => {
      let lo = (i - 1) * step, hi = i * step;
      const after = Boolean(flags[i % n]);
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) / 2;
        if (wet(mid) === after) hi = mid;
        else lo = mid;
      }
      return (lo + hi) / 2;
    };
    const solid: Array<{ from: number; length: number }> = [];
    for (const run of circularRuns(flags, 0)) {
      const from = cut(run.start), to = cut(run.start + run.len);
      const [ax, ay] = at2(from), [bx, by] = at2(to);
      const pts: number[] = [ax, ay];
      for (const shift of [-length, 0, length]) for (let i = 0; i < line.acc.length - 1; i++) {
        const s = line.acc[i] + shift;
        if (s > from && s < to) pts.push(ring[i * 2], ring[i * 2 + 1]);
      }
      pts.push(bx, by);
      fort.walls.push({ pts: Float32Array.from(pts), closed: false, w: wallW, kind: "main" });
      solid.push({ from, length: to - from });
    }
    fort.hasMainWall = (x: number, y: number, margin: number = 0) => {
      const q = line.near(x, y, 1);
      return q && solid.some((run) => {
        const along = (q.s - run.from + length) % length;
        return along >= margin && along <= run.length - margin;
      });
    };
    for (const run of circularRuns(flags, 1)) {
      if (run.len === n) continue;
      const from = cut(run.start), to = cut(run.start + run.len);
      const banks = [from, to].map((s) => {
        const [x2, y2, tx, ty] = at2(s);
        return [x2, y2, Math.atan2(ty, tx)];
      });
      const [x, y] = at2((from + to) / 2), span = to - from;
      const chord = Math.hypot(banks[1][0] - banks[0][0], banks[1][1] - banks[0][1]);
      const river = site.riverDist(x,y) < 0;
      const limit = river ? Math.min(115, site.riverWidthAt(x,y) * 1.55 + clearance * 2) : Math.max(34, wallW * 4);
      const crossing = span <= limit && chord > span * .94 && (river || inCreek?.(x,y));
      fort.features.push({ kind: crossing ? "watergate" : "shoreEnds", x, y, s: span / 2, banks });
    }
  }
  function buildFort(c: any): any {
    const { site, p, CP, M, dist, R, input, half } = c;
    const stronghold = CP.kind === "fort" ? CP.stronghold : null;
    if (CP.kind === "fort" && !stronghold) {
      CP.wall = "none";
      CP.notes.push("\u5821\u5740\u9644\u8FD1\u672A\u627E\u5230\u80FD\u63A5\u9646\u8DEF\u7684\u5E72\u71E5\u5821\u5730\u3002");
      return null;
    }
    const open = CP.wall === "none";
    if (open && (input.navigation || input.city.era==="industrial" || input.city.era==="contemporary" || CP.plan !== "axial" && CP.plan !== "grid")) return null;
    const pop = input.city.population;
    const Ain = p.builtArea * (CP.suburb === "none" ? 1 : CP.kind === "capital" ? 0.85 : 0.78);
    const inCreek: any = open ? null : creekWater(site, CP.wallW / 2 + 1);
    let poly: any = stronghold?.points || null, frame: any = null, wall: string = stronghold ? "follow" : open ? "rect" : CP.wall;
    if (stronghold) {
      CP.plan = "organic";
      CP.moat = "none";
      CP.notes.push(stronghold.note);
    }
    const passPlan = CP.kind === "pass" && layoutPass(site, CP.passAxis || pickPassAxis(site, input, p, M), p, CP.wallW);
    if (passPlan) {
      poly = passPlan.poly;
      frame = passPlan.frame;
    }
    const theta = CP.orient === "south" ? 0 : c.axisAng || 0;
    if (wall === "rect") {
      const aspect = CP.kind === "capital" ? 1.15 : Math.exp((R() - 0.5) * 0.75);
      const grid = CP.plan === "axial" || CP.plan === "grid";
      const fitDeveloped = !open && CP.kind !== "fort" && CP.kind !== "pass" && !(grid && (CP.portCity || CP.crossW));
      const fit = (urban: any) => fitWallRect(site, M, Ain, aspect, theta, p, CP.orient === "south" && CP.kind !== "pass", CP.kind === "pass", CP.kind === "pass" || CP.kind === "fort" ? 3 : 1.15, !!CP.portCity, urban, CP.wallW);
      if (fitDeveloped) {
        const original = grid && site.rivers.length ? fit(null) : null;
        frame = original && hasBridgeableRiver(site, original, p) ? original : fit(c.urban);
      } else frame = fit(null);
      if (frame && inCreek) {
        const aligned = alignWallWithCreeks(frame, site, inCreek, CP.wallW, p.maxSlope * 1.15);
        if (wallClearsLakes(aligned, site, CP.wallW)) frame = aligned;
      }
      if (frame) frame.outerArea = Math.max(0, Ain - 4 * frame.a * frame.b);
      if (frame) poly = rectRing(frame);
      else {
        wall = "follow";
        CP.notes.push("\u57CE\u5740\u5730\u5F62\u5BB9\u4E0D\u4E0B\u65B9\u57CE\uFF1A\u4F9D\u5C71\u5C31\u52BF\u7B51\u57CE\uFF0C\u8857\u5DF7\u4ECD\u6309\u4E2D\u8F74\u5E03\u5C40\u3002");
        if (CP.plan === "axial" || CP.plan === "grid") CP.plan = "organic";
      }
    }
    if (wall === "round") {
      if (p.wonderCityForm === "city-round") {
        // 古圆城内环必须完整容纳在半岛或河湾里，外郭可以越过内环继续生长。
        const expected=Math.sqrt(Ain/Math.PI);
        for(let r=expected;r>=expected*.28;r*=.91) {
          const ring=[];
          for(let i=0;i<72;i++){
            const a=i*Math.PI/36;
            const x=M[0]+r*Math.cos(a),y=M[1]+r*Math.sin(a);
            if(site.wet(x,y,12)||Math.max(Math.abs(x),Math.abs(y))>half*.93){ring.length=0;break;}
            ring.push(x,y);
          }
          if (ring.length) {poly=ringOrient(ring);break;}
        }
      } else poly = roundRing(site, M, Ain, R);
      if (!poly) wall = "follow";
    }
    if (!poly && (wall === "follow" || wall === "bastion")) {
      poly = followRing(site, dist, Ain, M, p, !!CP.portCity, { cross: CP.cross, allow: c.allowMask, margin: CP.wallW / 2 + (CP.portCity ? 10 : 6) });
      if (poly && wall === "bastion") poly = bastionRing(poly, site.cell);
    }
    if (poly && !open && !frame && !stronghold) {
      const reserve = CP.wallW / 2 + 5;
      const around2 = routeWallPastLakes(poly, site, reserve, M);
      const routed = wall === "follow" ? encloseLakePockets(around2, site, reserve, p.maxSlope * 1.3) : around2;
      if (routed !== poly) {
        poly = routed.length ? routed : null;
        if (poly && wall === "follow") {
          const tolerance = Math.max(site.cell * 0.45, Math.min(32, Math.sqrt(Ain) * 0.022));
          poly.corners = douglas(closeRing(poly), tolerance).slice(0, -2);
        }
      }
    }
    if (poly && !open && !frame && !stronghold)
      poly = bankWallRing(poly, site, M, CP.wallW, CP.cross ? p.maxBridgeSpan : 0);
    if (!poly || open && !frame) {
      if (!open) CP.notes.push("\u672A\u80FD\u5708\u51FA\u57CE\u5899\uFF1A\u6309\u65E0\u57CE\u5899\u5904\u7406\u3002");
      CP.wall = "none";
      return null;
    }
    if (open) wall = "open";
    else CP.wall = wall;
    const shore = wall === "rect" && !passPlan ? trimBankCorners(poly, site, CP.wallW, inCreek, p.maxSlope * 1.6) : null;
    if (shore) poly = shore.points;
    const bankCuts = shore?.cuts || [];
    const ring = closeRing(poly), line = new LfLine(ring);
    const fort: any = {
      wall,
      poly,
      ring,
      line,
      frame,
      bankCuts,
      stronghold,
      kind: CP.kind,
      corners: stronghold ? poly : wall === "follow" && poly.corners ? poly.corners : null,
      wallW: CP.wallW,
      gates: stronghold ? [stronghold.gate] : [],
      towers: [],
      walls: [],
      moats: [],
      wings: [],
      features: [],
      mask: [],
      citadels: [],
      inside: (x: number, y: number) => pointInPoly(x, y, poly),
      dWall: (x: number, y: number, r: number = 80) => {
        const q = line.near(x, y, r);
        return q ? q.d : r;
      },
      crosses(ax: number, ay: number, bx: number, by: number): boolean {
        for (let i = 2; i < ring.length; i += 2)
          if (segX(ax, ay, bx, by, ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0)) return true;
        for (const wing3 of this.wings) for (let i = 2; i < wing3.length; i += 2)
          if (segX(ax, ay, bx, by, wing3[i - 2], wing3[i - 1], wing3[i], wing3[i + 1], 0)) return true;
        return false;
      }
    };
    if (passPlan) {
      fort.passPlan = passPlan;
      fort.gates.push(...passPlan.gates);
      CP.notes.push(`\u6309\u73B0\u6709\u8FC7\u5883\u8DEF\u548C\u4E24\u4FA7\u5730\u5F62\u751F\u6210${passPlan.label}\u3002`);
    }
    if (frame && !passPlan) {
      const { cx, cy, ux, uy, a, b } = frame, vx = -uy, vy = ux, list: number[][] = [];
      list.push([0, b, 0, 1], [a, 0, 1, 0], [-a, 0, -1, 0]);
      if (CP.gates !== "3") list.push([0, -b, 0, -1]);
      if (CP.gates === "many" || CP.kind === "capital" && CP.grade >= 2) list.push([a * 0.5, b, 0, 1], [-a * 0.5, b, 0, 1], [a, b * 0.5, 1, 0], [-a, -b * 0.5, -1, 0]);
      if (CP.kind === "capital" && CP.grade >= 3) list.push([a, -b * 0.5, 1, 0], [-a, b * 0.5, -1, 0], [a * 0.62, -b, 0, -1], [-a * 0.62, -b, 0, -1]);
      for (const [gu, gv, nu, nv] of list) {
        const ox = ux * nu + vx * nv, oy = uy * nu + vy * nv;
        const reach = Math.min(125, Math.max(76, Math.min(a, b) * 0.32));
        const span = nu ? b : a, along = nu ? gv : gu;
        for (let step = 0; step <= Math.ceil(span * 0.52 / 8); step++) {
          let placed = false;
          for (const delta of step ? [step * 8, -step * 8] : [0]) {
            if (Math.abs(along + delta) > span - 25) continue;
            const u = gu + (nv ? delta : 0), v = gv + (nu ? delta : 0);
            const x = cx + ux * u + vx * v, y = cy + uy * u + vy * v;
            if (bankCuts.some((c2: any) => (x - c2.x) * c2.nx + (y - c2.y) * c2.ny < CP.wallW * 2)) continue;
            if (fort.gates.some((gt: any) => Math.hypot(gt.x - x, gt.y - y) < 55)) continue;
            const width = Math.max(8, p.wArterial * 0.65);
            if (!clearGateApproach(site, x, y, ox, oy, reach, width)) continue;
            const lx = x + ox * reach, ly = y + oy * reach;
            const lead = Math.min(52, Math.max(18, site.cell * 1.25));
            let exit = null;
            for (const turn of [0, 0.38, -0.38, 0.78, -0.78, 1.04, -1.04]) {
              const ax = ox * Math.cos(turn) - oy * Math.sin(turn), ay = ox * Math.sin(turn) + oy * Math.cos(turn);
              const ex = lx + ax * lead, ey = ly + ay * lead;
              if (!site.segDry(lx, ly, ex, ey, p.wArterial / 2 + 1, 3) || site.slopeAt(ex, ey) > p.maxSlope) continue;
              exit = [ex, ey];
              break;
            }
            if (!exit) continue;
            fort.gates.push({
              x,
              y,
              ox,
              oy,
              reach,
              exitX: exit[0],
              exitY: exit[1],
              depart: reach + lead,
              u,
              v,
              nu,
              nv,
              fixed: true,
              secondary: gu !== 0 && gv !== 0,
              main: gu === 0 && gv > 0
            });
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
    }
    if (wall === "open") return fort;
    splitWallAtWater(fort, site, inCreek);
    if (CP.moat === "water") {
      const moat = planWetMoat(site, poly, CP.wallW, CP.kind === "capital" ? 30 : 18, 14);
      if (moat) {
        addWetMoat(fort, moat);
        CP.notes.push(moat.closed ? "\u57CE\u6FE0\u6CBF\u4F4E\u5E73\u57CE\u57A3\u5408\u56F4\uFF0C\u7531\u7A7F\u8FC7\u6FE0\u7EBF\u7684\u5929\u7136\u6C34\u9053\u8865\u6C34\u3002" : "\u4E34\u6C34\u4E00\u9762\u501F\u5929\u7136\u5CB8\u7EBF\uFF0C\u9646\u4FA7\u57CE\u6FE0\u4E24\u7AEF\u4E0E\u6C34\u57DF\u76F8\u901A\u3002");
      } else {
        CP.moat = "none";
        CP.notes.push("\u5899\u5916\u7F3A\u5C11\u6C34\u4F4D\u4E0E\u5730\u52BF\u76F8\u5B9C\u7684\u8FDE\u7EED\u6FE0\u7EBF\uFF0C\u672A\u5F00\u6C34\u6FE0\u3002");
      }
    }
    for (let i = 2; i < ring.length; i += 2) fort.mask.push([ring[i - 2], ring[i - 1], ring[i], ring[i + 1], CP.wallW / 2 + 3]);
    if (passPlan && passPlan.wings.length) {
      const limit = Math.min(half*.55,420,Math.max(240,Math.sqrt(p.builtArea)*2.2));
      const wings: number[][] = [];
      let protectedSides = 0;
      for (const [[x,y],vx,vy,sg] of passPlan.wings) {
        const wall = ridgeWing(site,x,y,Math.atan2(vy*sg,vx*sg),limit,CP.wallW);
        if (wall) {
          wings.push(wall);
          protectedSides++;
        } else {
          // A close cliff or river can close one side without a masonry wing.
          const a = x+vx*sg*60, b = y+vy*sg*60;
          if (!site.segDry(x,y,a,b,1,3) || site.groundAt(a,b)-site.groundAt(x,y)>25) protectedSides++;
        }
      }
      if (protectedSides === 2) for (const wall of wings) {
        const pts = Float32Array.from(wall);
        fort.wings.push(pts);
        fort.walls.push({pts,closed:false,w:CP.wallW*.8,kind:"wing"});
        for (let i=2;i<pts.length;i+=2) fort.mask.push([pts[i-2],pts[i-1],pts[i],pts[i+1],CP.wallW/2+3]);
      }
      if (fort.wings.length) CP.notes.push("关墙依山势延伸至陡坡，沿线设敌楼。");
    }
    void pop;
    return fort;
  }
  function buildInnerWall(c: any, fort: any, g: InstanceType<typeof RoadGraph>): any {
    const { site, p, CP, M, input, dist } = c;
    if (!fort || fort.frame || fort.wall === "open" || CP.kind === "fort" || CP.kind === "pass") return null;
    const pop = input.city.population, h = hash32(p.seed, "inner");
    if (!(pop >= 45e3 || pop >= 22e3 && (h & 3) !== 0 || CP.kind === "capital" && pop >= 14e3)) return null;
    const Aout = Math.abs(area(fort.poly)), frac = 0.22 + (h >>> 8 & 255) / 255 * 0.13;
    const wW = Math.max(3, CP.wallW * 0.72), dOff = wW / 2 + 4 + p.wStreet / 2;
    const shoreNear = (x: number, y: number) => site.bil(site.shoreD, x, y) < 180;
    const clip = (x: number, y: number) => fort.inside(x, y) && (fort.dWall(x, y, 200) > 130 || shoreNear(x, y));
    const initialRing = followRing(site, dist, Aout * frac, M, p, !!CP.portCity, { clip, smooth: true, allow: c.mainMask });
    if (!initialRing) return null;
    const P0 = routeWallPastLakes(initialRing, site, Math.max(16, dOff + p.wStreet / 2 + 5), M);
    if (!P0.length) return null;
    const Ai = Math.abs(area(P0));
    if (Ai < Aout * 0.1 || Ai > Aout * 0.6 || !pointInPoly(M[0], M[1], P0)) return null;
    const RS = ringOrient(resampleRing(P0, 10)), m = RS.length / 2;
    const IN = offsetOut(RS, -dOff), OUT = offsetOut(RS, dOff);
    const wallClear = CP.wallW / 2 + p.wStreet / 2 + 8;
    // 岩脊本身可作屏障。整段墙和两条顺城街都放得下时才延续内墙。
    const clearRock = input.city.deep ? g.roadClear : null;
    const strip = dOff + p.wStreet / 2 + 1;
    const ok = new Uint8Array(m);
    for (let i = 0; i < m; i++) {
      const x = RS[i * 2], y = RS[i * 2 + 1], ix = IN[i * 2], iy = IN[i * 2 + 1], ox = OUT[i * 2], oy = OUT[i * 2 + 1];
      const prev = (i + m - 1) % m * 2;
      if (clearRock && !clearRock(RS[prev], RS[prev + 1], x, y, strip)) continue;
      ok[i] = !site.wet(x, y, 16) && !site.wet(ix, iy, p.wStreet / 2 + 3) && !site.wet(ox, oy, p.wStreet / 2 + 3) && fort.inside(ox, oy) && fort.dWall(ox, oy, 120) > wallClear && fort.dWall(x, y, 120) > wallClear + dOff && site.slopeAt(x, y) < p.maxSlope * 1.5 ? 1 : 0;
    }
    let i0 = ok.indexOf(0);
    const closed = i0 < 0;
    if (closed) i0 = 0;
    const runs: number[][] = [];
    let cur: number[] = [];
    for (let t = 0; t <= m; t++) {
      const i = (i0 + t) % m;
      if (ok[i] && !(t === m && !closed)) cur.push(i);
      else {
        if (cur.length >= 6) runs.push(cur);
        cur = [];
      }
    }
    if (cur.length >= 6) runs.push(cur);
    if (!runs.length) return null;
    let total = 0;
    for (const r of runs) total += r.length;
    if (total < m * 0.35) return null;
    const pick = (A: number[], idx: number[]) => {
      const o: number[] = [];
      for (const i of idx) o.push(A[i * 2], A[i * 2 + 1]);
      return o;
    };
    const inner: any = { wW, dOff, runs: [], lines: [], poly: P0, gates: [] };
    const addRoad = (pts: number[]) => {
      let nd = -1;
      for (let q = 2; q < pts.length; q += 2) {
        if (!site.segDry(pts[q - 2], pts[q - 1], pts[q], pts[q + 1], p.wStreet / 2 + 1, 3) || fort.crosses(pts[q - 2], pts[q - 1], pts[q], pts[q + 1])) {
          nd = -1;
          continue;
        }
        if (nd < 0) nd = g.locate(pts[q - 2], pts[q - 1], 2.5);
        nd = g.addSegment(nd, pts[q], pts[q + 1], p.wStreet, 1, false, 2.5);
      }
    };
    const inCreek = closed ? null : creekWater(site, wW / 2);
    // 墙头向外城延伸时也经过同样的岩体检查，不能在这里补回被山脊截断的墙。
    const blocked = (x: number, y: number): boolean =>
      !!inCreek?.(x, y) || !!clearRock && !clearRock(x, y, x, y, strip);
    const bridgeDecks: { a: number[]; b: number[]; width: number }[] = [];
    if (!closed) for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || !g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      bridgeDecks.push({ a: [g.x[a], g.y[a]], b: [g.x[b], g.y[b]], width: g.ew[e] });
    }
    for (const r of runs) {
      const idx = closed ? r.concat([r[0]]) : r;
      const W2 = pick(RS, idx);
      if (!closed) {
        const reach = wallClear + dOff + site.cell * 1.5;
        for (const start of [true, false])
          joinInnerWallEnd(W2, start, fort, site, blocked, bridgeDecks, wW, reach, p.maxSlope * 1.5);
      }
      inner.runs.push(W2);
      inner.lines.push(new LfLine(W2));
      addRoad(douglas(pick(IN, idx), 2));
      addRoad(douglas(pick(OUT, idx), 2));
      fort.walls.push({ pts: Float32Array.from(W2), closed: false, w: wW, kind: "inner" });
      for (let q = 2; q < W2.length; q += 2) fort.mask.push([W2[q - 2], W2[q - 1], W2[q], W2[q + 1], wW / 2 + 2]);
    }
    inner.dWall = (x: number, y: number, r: number = 60) => {
      let d = r;
      for (const L of inner.lines) {
        const q = L.near(x, y, d);
        if (q && q.d < d) d = q.d;
      }
      return d;
    };
    inner.crosses = (ax: number, ay: number, bx: number, by: number): boolean => {
      for (const W2 of inner.runs) for (let q = 2; q < W2.length; q += 2) if (segX(ax, ay, bx, by, W2[q - 2], W2[q - 1], W2[q], W2[q + 1], 0)) return true;
      return false;
    };
    CP.notes.push(`\u5185\u57CE\uFF1A\u8001\u57CE\u5899\u4ECD\u7ACB\u5728\u57CE\u91CC\uFF0C\u56F4\u8D77\u7EA6 ${Math.round(Ai / Aout * 100)}% \u7684\u57CE\u533A\uFF1B\u5899\u91CC\u5899\u5916\u5404\u6709\u4E00\u6761\u987A\u57CE\u8857\u3002`);
    return inner;
  }
  function placeWallTower(towers: number[], x: number, y: number, size: number, shape: number, angle: number): void {
    for (let i = 0; i < towers.length; i += 5) {
      if (Math.hypot(x - towers[i], y - towers[i + 1]) < size + towers[i + 2] + 2) return;
    }
    towers.push(x, y, size, shape, angle);
  }
  function finishInner(c: { CP: { towerSp: number }; p: { axes: { culture: string } } }, fort: { features: Record<string, unknown>[]; towers: number[] }, inner: { runs: number[][]; wW: number; poly: number[]; gates?: (WallOpening & { main: boolean })[] }, g: { ea: number[]; eb: number[]; alive: Uint8Array; x: Float64Array; y: Float64Array; ecls: Uint8Array; ew: Float32Array }, labels: Record<string, unknown>[]): void {
    const { CP, p } = c;
    const groups: (WallOpening & { main: boolean; wallAng: number })[][] = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
      for (const W2 of inner.runs) for (let q = 2; q < W2.length; q += 2) {
        const r = segX(ax, ay, bx, by, W2[q - 2], W2[q - 1], W2[q], W2[q + 1], 0);
        if (!r) continue;
        const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
        const wx = W2[q] - W2[q - 2], wy = W2[q + 1] - W2[q - 1], wl = Math.hypot(wx, wy) || 1;
        let nx = wy / wl, ny = -wx / wl;
        if (pointInPoly(x + nx * 6, y + ny * 6, inner.poly)) {
          nx = -nx;
          ny = -ny;
        }
        const crossing = {
          x,
          y,
          ang: Math.atan2(by - ay, bx - ax),
          wallAng: Math.atan2(ny, nx),
          main: g.ecls[e] === 0,
          passageWidth: g.ew[e]
        };
        // 门位取组内最宽道路，朝向严格沿城墙法向，故任意相近路口都可共用这一座门楼。
        const mergeDist = Math.max(12, inner.wW * 2.8);
        const nearby = groups.find(group => group.every(item => Math.hypot(item.x - x, item.y - y) < mergeDist));
        if (nearby) nearby.push(crossing);
        else groups.push([crossing]);
      }
    }
    const gts = groups.map(crossings => {
      const best = crossings.reduce((a, b) => b.passageWidth > a.passageWidth ? b : a);
      const aligned = { x: best.x, y: best.y, ang: best.wallAng };
      const widestRoad = Math.max(...crossings.map(crossing => crossing.passageWidth));
      const measured = Math.max(...crossings.map(crossing => widthForWallOpening(aligned, crossing)));
      const passageWidth = Math.max(widestRoad, Math.min(Math.max(widestRoad * 1.45, inner.wW * 3.4), measured));
      return { x: best.x, y: best.y, ang: best.wallAng, main: best.main, passageWidth };
    });
    for (const gt of gts) {
      const span = Math.max(inner.wW * 2.1, Math.min(inner.wW * 2.6, gt.passageWidth + inner.wW * 0.85));
      fort.features.push({ kind: "gatehouse", ...gt, innerGate: true, wallW: inner.wW, s: span });
    }
    inner.gates = gts;
    const sp = CP.towerSp * 1.5;
    for (const W2 of inner.runs) {
      let acc = sp * 0.5;
      for (let q = 2; q < W2.length; q += 2) {
        const ax = W2[q - 2], ay = W2[q - 1], bx = W2[q], by = W2[q + 1], L = Math.hypot(bx - ax, by - ay);
        for (let s2 = acc; s2 <= L; s2 += sp) {
          const x = ax + (bx - ax) * s2 / L, y = ay + (by - ay) * s2 / L;
          if (gts.some((gg) => Math.hypot(gg.x - x, gg.y - y) < 22)) continue;
          placeWallTower(fort.towers, x, y, inner.wW * 1.1, p.axes.culture === "east" ? 1 : 0, Math.atan2(by - ay, bx - ax));
        }
        acc = (acc - L % sp + sp) % sp || sp;
      }
    }
    let best: [number, number] | null = null;
    for (const W2 of inner.runs) for (let q = 0; q < W2.length; q += 2) if (!best || W2[q + 1] < best[1]) best = [W2[q], W2[q + 1]];
    if (best) {
      const [cx, cy] = centroidOf(inner.poly), dx = cx - best[0], dy = cy - best[1], L = Math.hypot(dx, dy) || 1;
      labels.push({ text: p.axes.culture === "west" ? "\u8001\u57CE" : "\u5185\u57CE", x: best[0] + dx / L * 45, y: best[1] + dy / L * 45, kind: "landmark" });
    }
  }
  function finishFort(c: any, fort: any, g: any): void {
    const { CP, site } = c;
    if (!fort || fort.wall === "open") return;
    const ring = fort.ring;
    if (!fort.frame && !fort.stronghold) {
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e] || g.ecls[e] !== 0) continue;
        const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
        for (let i = 2; i < ring.length; i += 2) {
          const r = segX(ax, ay, bx, by, ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0);
          if (!r) continue;
          const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
          if (!fort.hasMainWall(x, y) || fort.gates.some((gt: any) => Math.hypot(gt.x - x, gt.y - y) < Math.max(9, CP.wallW * 1.8))) continue;
          const tx = ring[i] - ring[i - 2], ty = ring[i + 1] - ring[i - 1], tl = Math.hypot(tx, ty) || 1;
          let ox = ty / tl, oy = -tx / tl;
          if (fort.inside(x + ox * 8, y + oy * 8)) {
            ox = -ox;
            oy = -oy;
          }
          fort.gates.push({ x, y, ox, oy, fixed: false, main: false });
        }
      }
    }
    const gates: { x: number; y: number }[] = fort.gates;
    const gateNear = (x: number, y: number, r: number) => gates.some(gt => Math.hypot(gt.x - x, gt.y - y) < r);
    const towerDry = (x: number, y: number) => fort.hasMainWall(x, y, CP.wallW * 1.2) && !site.wet(x, y, CP.wallW * 0.6);
    const P2 = fort.ring, sp = CP.towerSp, east = c.p.axes.culture === "east";
    // Reserve the actual bends before putting intermediate towers on the curtains.
    const addTower = (x: number, y: number, size: number, shape: number, angle: number, wing: boolean = false) => {
      if (gateNear(x, y, Math.max(12, size * 2.3)) || (wing ? site.wet(x, y, size * .6) : !towerDry(x, y))) return;
      placeWallTower(fort.towers, x, y, size, shape, angle);
    };
    if (fort.corners) for (let i = 0; i < fort.corners.length; i += 2) {
      const q = fort.line.near(fort.corners[i], fort.corners[i + 1], 30);
      if (!q) continue;
      const LP = fort.line.P, qx = LP[q.i * 2] + (LP[q.i * 2 + 2] - LP[q.i * 2]) * q.t, qy = LP[q.i * 2 + 1] + (LP[q.i * 2 + 3] - LP[q.i * 2 + 1]) * q.t;
      if (gateNear(qx, qy, fort.stronghold ? 14 : 30) || !towerDry(qx, qy)) continue;
      addTower(qx, qy, CP.wallW * (fort.stronghold ? 1.56 : east ? 1.25 : 1.35), east ? 1 : 0, Math.atan2(q.ty, q.tx));
    }
    if (fort.frame) for (let i = 2; i < P2.length; i += 2) {
      addTower(P2[i - 2], P2[i - 1], CP.wallW * 1.25, 1, Math.atan2(P2[i + 1] - P2[i - 1], P2[i] - P2[i - 2]));
    }
    let acc = sp * 0.5;
    for (let i = 2; i < P2.length; i += 2) {
      const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1], L = Math.hypot(bx - ax, by - ay);
      if (!L) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      const station = (s: number): void => {
        const x = ax + (bx - ax) * s / L, y = ay + (by - ay) * s / L;
        if (gateNear(x, y, 26)) return;
        addTower(x, y, CP.wallW * (east ? 0.95 : 1.1), east || fort.wall === "rect" ? 1 : 0, ang);
      };
      if (fort.frame) {
        // 方城按实际门位和转角分段，段内等距设楼，避免上一面墙的余长挤掉下一座角楼。
        const stops = [0, L];
        for (const gate of gates) {
          const dx = gate.x - ax, dy = gate.y - ay;
          const s = (dx * (bx - ax) + dy * (by - ay)) / L;
          if (s > 0 && s < L && Math.abs(dx * (by - ay) - dy * (bx - ax)) / L < CP.wallW / 2) stops.push(s);
        }
        stops.sort((a, b) => a - b);
        for (let j = 1; j < stops.length; j++) {
          const span = stops[j] - stops[j - 1], count = Math.round(span / sp);
          for (let k = 1; k < count; k++) station(stops[j - 1] + span * k / count);
        }
      } else {
        for (let s = acc; s <= L; s += sp) station(s);
        acc = (acc - L % sp + sp) % sp || sp;
      }
    }
    for (const w of fort.wings) {
      for (let i = 0; ; i = Math.min(i + 8, w.length - 2)) {
        const j = i + 2 < w.length ? i + 2 : Math.max(0, i - 2);
        const ang = i + 2 < w.length
          ? Math.atan2(w[j + 1] - w[i + 1], w[j] - w[i])
          : Math.atan2(w[i + 1] - w[j + 1], w[i] - w[j]);
        addTower(w[i], w[i + 1], CP.wallW * 1.1, 1, ang, true);
        if (i === w.length - 2) break;
      }
    }
    for (const wall of fort.walls) {
      if (wall.kind !== "main" && wall.kind !== "wing") continue;
      const line = new LfLine(wall.pts);
      const clear = (x: number, y: number) => !gateNear(x, y, Math.max(15, wall.w * 2.2)) && !site.wet(x, y, wall.w * 0.52);
      fort.features.push(...wallStepLevels(line as any, wall.w, (x, y) => site.groundAt(x, y), clear));
    }
    for (const gt of fort.gates) {
      const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
      fort.features.push({ kind: "gatehouse", x: gt.x, y: gt.y, s: CP.wallW * 2.2, ang, main: !!gt.main });
      if (east && (CP.kind === "seat" || CP.kind === "capital" || CP.kind === "pass" || fort.stronghold?.kind === "junbao")) fort.features.push({ kind: "barbican", x: gt.x + Math.cos(ang) * (CP.wallW * 0.5 + 13), y: gt.y + Math.sin(ang) * (CP.wallW * 0.5 + 13), s: 26, ang });
    }
  }
  function plannedStreets(c: any, fort: any, g: any): any {
    const { p, CP, site } = c;
    const F = fort.frame;
    if (!F) return 0;
    const { cx, cy, ux, uy, a, b } = F, vx = -uy, vy = ux;
    const inset = CP.wallW / 2 + 7 + p.wStreet / 2, A = a - inset, B = b - inset;
    const W2 = (u: number, v: number): [number, number] => [cx + ux * u + vx * v, cy + uy * u + vy * v];
    const cityWonders: any[] = (c.input.city.wonders || []).filter((w: any) => w.base !== "city");
    const seatWonder = cityWonders.filter(w => wonderPlotSlot(self.DataWonders?.PROTO_BY_ID[w.proto]) === "seat")
      .sort((a: any, b: any) => Number(b.proto === "palace-grand") - Number(a.proto === "palace-grand") || b.prestige - a.prestige)[0];
    let districtRings: any[] = [];
    function lineUV(u0: number, v0: number, u1: number, v1: number, w: number, cls: number, minLength: number = 14): void {
      const a = W2(u0, v0), b = W2(u1, v1);
      if (!districtRings.length) return drawStreet(...a, ...b, w, cls, minLength);
      // Stop each neighbourhood street at the surveyed boundary road of a reserved district.
      const stops = [0, 1];
      for (const ring of districtRings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const cross = segX(...a, ...b, ring[j], ring[j + 1], ring[i], ring[i + 1]);
        if (cross && cross[0] > 0 && cross[0] < 1) stops.push(cross[0]);
      }
      stops.sort((a, b) => a - b);
      const pos = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 1; i < stops.length; i++) {
        if (districtRings.some(r => pointInPoly(...pos((stops[i - 1] + stops[i]) / 2), r))) continue;
        drawStreet(...pos(stops[i - 1]), ...pos(stops[i]), w, cls, minLength);
      }
    }
    function drawStreet(x0: number, y0: number, x1: number, y1: number, w: number, cls: number, minLength: number): void {
      if (fort.bankCuts.length) {
        const clipped = clipBankStreet(fort.bankCuts, x0, y0, x1, y1, CP.wallW / 2 + 7 + w / 2);
        if (!clipped) return;
        [x0, y0, x1, y1] = clipped;
      }
      const L = Math.hypot(x1 - x0, y1 - y0), st = Math.max(1, Math.ceil(L / 6));
      let run: number[] | null = null, previousEnd = -1;
      const flush = (ex: number, ey: number) => {
        if (run && Math.hypot(ex - run[0], ey - run[1]) > minLength) {
          const start = g.locate(run[0], run[1], 2.5);
          const end = g.addSegment(start, ex, ey, w, cls, false, 2.5);
          if (cls === 0 && previousEnd >= 0 && previousEnd !== start) {
            const a2 = [g.x[previousEnd], g.y[previousEnd]], b2 = [g.x[start], g.y[start]];
            const bridge = avenueCrossing(site, a2, b2, p.maxBridgeSpan, w);
            if (bridge) {
              g.addSegment(previousEnd, ...b2, Math.max(5, w * 0.8), cls, true, 0.1);
              g.nodeKeep[previousEnd] = g.nodeKeep[start] = 1;
              c.bridges.push(bridge);
            }
          }
          previousEnd = end;
        } else previousEnd = -1;
        run = null;
      };
      let px = x0, py = y0;
      for (let s = 0; s <= st; s++) {
        const x = x0 + (x1 - x0) * s / st, y = y0 + (y1 - y0) * s / st;
        let ok = !site.wet(x, y, w / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.6;
        if (ok && site.fine?.deep && g.roadClear) ok = g.roadClear(x,y,x,y,w/2+1.5);
        const cd = site.fine?.cd;
        if (ok && cd && L > 0 && site.fbil(cd, x, y) < w / 2 + 2) {
          const probe = Math.max(20, 3 * site.fine.cf), px2 = (x1 - x0) * probe / L, py2 = (y1 - y0) * probe / L;
          ok = Math.min(site.fbil(cd, x + px2, y + py2), site.fbil(cd, x - px2, y - py2)) > w / 2 + 2;
        }
        if (ok && !run) run = [x, y];
        if (!ok && run) flush(px, py);
        px = x;
        py = y;
      }
      flush(x1, y1);
    };
    const east = p.axes.culture === "east", grid = CP.plan === "grid";
    const gradeK = CP.kind === "capital" ? CP.grade || 2 : 0;
    const wMain = p.wArterial * (gradeK === 3 ? 2 : gradeK === 2 ? 1.6 : gradeK === 1 ? 1.25 : 1.1);
    const ringStreet = fort.bankCuts.length ? insetEdges(fort.poly, Array(fort.poly.length / 2).fill(inset))?.inner : null;
    const uv = (x: number, y: number): [number, number] => [(x - cx) * ux + (y - cy) * uy, (x - cx) * vx + (y - cy) * vy];
    const ringUV: [number, number][] = ringStreet ? Array.from({ length: ringStreet.length / 2 }, (_, i) => uv(ringStreet[2 * i], ringStreet[2 * i + 1])) : [[-A, -B], [A, -B], [A, B], [-A, B]];
    for (let i = 0; i < ringUV.length; i++) lineUV(...ringUV[i], ...ringUV[(i + 1) % ringUV.length], p.wStreet, 1);
    let pal: any = null;
    if (seatWonder || (CP.seat === "palace" || CP.seat === "castle") && !CP.planLight && c.input.city.population >= 1e4) {
      const scale = seatScale(CP.seat, c.input.city.realm, c.input.city.population, Math.min(p.builtArea, 4 * A * B));
      const imperial = scale.imperial && CP.seat === "palace";
      const grand = seatWonder?.proto === "palace-grand";
      const target = seatWonder
        ? Math.max(scale.targetArea * (grand ? 3.45 : 1.65), seatWonder.size.w * seatWonder.size.d * (grand ? 5.5 : 3.6))
        : scale.targetArea * (imperial ? 0.74 : 1);
      for (const fraction of [1, 0.8, 0.64, 0.5]) {
        const depthLimit = B * (seatWonder ? 0.84 : 0.69);
        const requestedWidth = Math.sqrt(target * fraction * 1.12);
        const width = seatWonder ? Math.max(requestedWidth, Math.min(depthLimit * 1.74, target * fraction / depthLimit)) : requestedWidth;
        const pa = Math.min(A * (seatWonder ? 0.70 : 0.4), width / 2);
        const depth = Math.min(depthLimit, target * fraction / (pa * 2));
        for (const front of (seatWonder ? [-0.12, -0.22, -0.32] : [-0.24, -0.36, -0.47])) {
          const pb1 = B * front, pb0 = pb1 - depth;
          if (pb0 < -B) continue;
          const footprint2: number[] = [...W2(-pa, pb0), ...W2(pa, pb0), ...W2(pa, pb1), ...W2(-pa, pb1)];
          if (!site.polyDry(footprint2, CP.wallW / 2, 6)) continue;
          if (seatWonder) {
            const bounds = bbox(footprint2);
            if (g.edgesNear(...bounds).some((e: number) => g.alive[e] && distPolySeg(footprint2,
              g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]) < g.ew[e] / 2 + 1)) continue;
          }
          let suitable = true, lastLake = -Infinity, lakeWater = false;
          const lake = !seatWonder && CP.seat === "palace" && site.fine?.lakeDistance;
          for (let u = -pa; u <= pa && suitable; u += 18) for (let v = pb0; v <= pb1; v += 18) {
            const [x, y] = W2(u, v);
            if (site.fine?.cd && site.fbil(site.fine.cd, x, y) < 4) {
              suitable = false;
              break;
            }
            if (!site.wet(x, y, 4) && site.slopeAt(x, y) <= p.maxSlope && (!seatWonder || !site.snowAt(x, y))) continue;
            if (!lake || site.fbil(lake, x, y) > Math.max(7, site.fine.cf) || v > pb1 - depth * 0.38) {
              suitable = false;
              break;
            }
            const kind = site.waterKindAt(x, y);
            if (kind === 2 || kind === 4) lakeWater = true;
            lastLake = Math.max(lastLake, v);
          }
          if (!suitable || Number.isFinite(lastLake) && !lakeWater) continue;
          const courtBack = Number.isFinite(lastLake) ? lastLake + Math.max(24, site.fine.cf * 2) : null;
          if (courtBack !== null && (pb1 - courtBack < Math.max(86, depth * 0.31) || !site.segDry(...W2(-pa, courtBack), ...W2(pa, courtBack), 7, 3))) continue;
          pal = fort.palace = { u0: -pa, u1: pa, v0: pb0, v1: pb1, role: CP.seat, courtBack, wonderId: seatWonder?.id };
          break;
        }
        if (pal) break;
      }
    }
    const northStop = CP.gates === "3" && !grid ? -B * 0.42 : -B;
    lineUV(0, B, 0, pal ? pal.v1 : northStop, wMain, 0);
    lineUV(-A, 0, A, 0, wMain * (grid ? 1 : 0.9), 0);
    if (CP.gates !== "3" && pal) lineUV(0, pal.v0, 0, -B, wMain, 0);
    for (const gt of fort.gates) lineUV(gt.u - gt.nu * inset, gt.v - gt.nv * inset, gt.u, gt.v, wMain, 0, 1);
    function palaceRoads(): void {
      if (!pal) return;
      lineUV(pal.u0, pal.v0, pal.u1, pal.v0, p.wStreet, 1);
      lineUV(pal.u0, pal.v0, pal.u0, pal.v1, p.wStreet, 1);
      lineUV(pal.u0, pal.v1, pal.u1, pal.v1, p.wStreet, 1);
      lineUV(pal.u1, pal.v1, pal.u1, pal.v0, p.wStreet, 1);
    }
    if (cityWonders.length) palaceRoads();
    function drawDistricts(precincts: any[] = []): void {
      districtRings = precincts.filter((pr: any) => pr.mode === "urban" || pr.mode === "harbor" || pr.mode === "heritage" || pr.mode === "rock")
        .map((pr: any) => pr.street || pr.ring);
      if (CP.planLight) {
        const hh = hash32(p.seed, "light");
        if (hh & 1) lineUV(A * (0.45 + (hh >> 3 & 7) / 40), -B, A * (0.45 + (hh >> 3 & 7) / 40), B, p.wStreet, 1);
        if (hh & 2) lineUV(-A, B * (0.4 + (hh >> 6 & 7) / 40), A, B * (0.4 + (hh >> 6 & 7) / 40), p.wStreet, 1);
        if (hh & 4) lineUV(-A * (0.5 + (hh >> 9 & 7) / 40), -B, -A * (0.5 + (hh >> 9 & 7) / 40), B * 0.2, p.wStreet, 1);
        return;
      }
      const su = grid ? p.blockLen * 0.85 : east ? p.blockLen * 1.55 : p.blockLen * 1.2, sv = grid ? p.blockDepth * 1.05 : east ? p.blockDepth * 1.9 : p.blockDepth * 1.3;
      const skip = (u: number, v: number) => pal && u > pal.u0 - 4 && u < pal.u1 + 4 && v < pal.v1 + 4 && v > pal.v0 - 4;
      for (let k = 1; k * su < A - su * 0.35; k++) for (const sg of [1, -1]) {
        const u = k * su * sg;
        if (pal && Math.abs(u) < pal.u1 + 4) {
          lineUV(u, B, u, pal.v1, p.wStreet, 1);
          lineUV(u, pal.v0, u, -B, p.wStreet, 1);
        } else lineUV(u, B, u, -B, p.wStreet, 1);
      }
      for (let k = 1; k * sv < B - sv * 0.35; k++) for (const sg of [1, -1]) {
        const v = k * sv * sg;
        if (skip(0, v)) {
          lineUV(-A, v, pal.u0, v, p.wStreet, 1);
          lineUV(pal.u1, v, A, v, p.wStreet, 1);
        } else lineUV(-A, v, A, v, p.wStreet, 1);
      }
      if (!cityWonders.length) palaceRoads();
      if (pal?.role === "palace" && gradeK === 3) {
        const side = Math.max(36, Math.min(155, pal.u1 * 0.36));
        const depth = Math.max(30, Math.min(125, (pal.v1 - pal.v0) * 0.25));
        const iu = pal.u1 + side, iv = Math.min(-14, pal.v1 + depth), north = Math.max(-B, pal.v0 - depth);
        const outline = [...W2(-iu, north), ...W2(iu, north), ...W2(iu, iv), ...W2(-iu, iv)];
        if (iu < A - 24 && site.polyDry(outline, CP.wallW / 2, 6)) {
          const wImp = p.wStreet + 14;
          for (const sg of [1, -1]) lineUV(sg * iu, north, sg * iu, iv, wImp, 1);
          lineUV(-iu, iv, iu, iv, wImp, 1);
          if (north > -B + 6) lineUV(-iu, north, iu, north, wImp, 1);
          fort.imperial = { u0: -iu, u1: iu, v0: north, v1: iv, w: wImp };
          for (let e = 0; e < g.ea.length; e++) {
            if (!g.alive[e]) continue;
            const ma = g.ea[e], mb = g.eb[e];
            let on = 0;
            for (const nd of [ma, mb]) {
              const du = (g.x[nd] - cx) * ux + (g.y[nd] - cy) * uy, dv = (g.x[nd] - cx) * vx + (g.y[nd] - cy) * vy;
              if (Math.abs(Math.abs(du) - iu) < 2 && dv < iv + 2 || Math.abs(dv - iv) < 2 && Math.abs(du) < iu + 2) on++;
            }
            if (on < 2) continue;
            const mx = (g.x[ma] + g.x[mb]) / 2 - cx, my = (g.y[ma] + g.y[mb]) / 2 - cy, mu = mx * ux + my * uy, mv = mx * vx + my * vy;
            if (Math.abs(Math.abs(mu) - iu) < 2 && mv < iv + 2 || Math.abs(mv - iv) < 2 && Math.abs(mu) < iu + 2) g.ew[e] = Math.max(g.ew[e], wImp);
          }
        }
      }
      if (east && !grid) {
        const lane = p.blockDepth * 0.72;
        for (let v = -B + lane; v < B - lane * 0.5; v += lane) {
          if (Math.abs(v) < 8) continue;
          for (let k = -Math.ceil(A / su); k < Math.ceil(A / su); k++) {
            const u0 = Math.max(-A, k * su) + 3, u1 = Math.min(A, (k + 1) * su) - 3;
            if (u1 - u0 < 30 || skip((u0 + u1) / 2, v)) continue;
            const onStreet = Math.abs(v % sv) < 10 || Math.abs(Math.abs(v % sv) - sv) < 10;
            if (onStreet) continue;
            lineUV(u0, v, u1, v, p.wLane, 2);
          }
        }
      }
    }
    if (cityWonders.length) return drawDistricts;
    drawDistricts();
  }
  function wallRingRoad(c: any, fort: any, g: any): void {
    const { p, CP, site } = c;
    if (fort.frame) return;
    const d = CP.wallW / 2 + 6 + p.wStreet / 2, P2 = douglas(closeRing(offsetOut(resampleRing(fort.poly, 14), -d)), 2.5).slice(0, -2), m = P2.length / 2;
    let run: number[] | null = null;
    const flush = (): void => {
      if (run && run.length >= 4) {
        let nd = -1;
        for (let i = 2; i < run.length; i += 2) {
          if (fort.crosses(run[i-2], run[i-1], run[i], run[i+1]) ||
              !site.segDry(run[i - 2], run[i - 1], run[i], run[i + 1], p.wStreet / 2 + 1, 3)) {
            nd = -1;
            continue;
          }
          if (nd < 0) nd = g.locate(run[i - 2], run[i - 1], 2.5);
          nd = g.addSegment(nd, run[i], run[i + 1], p.wStreet, 1, false, 2.5);
        }
      }
      run = null;
    };
    for (let i = 0; i <= m; i++) {
      const x = P2[i % m * 2], y = P2[i % m * 2 + 1], ok = !site.wet(x, y, p.wStreet / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.5 && fort.inside(x, y);
      if (ok) {
        if (!run) run = [];
        run.push(x, y);
      } else flush();
    }
    flush();
  }
  // 城门标注：有水濠时放到濠外岸，不压在濠水与桥面上
  function gateLabelSpot(fort: any, gt: any, base: number): number[] {
    let reach = base;
    for (const m of fort.moats || []) {
      if (!m.water) continue;
      const P = m.pts, n = P.length / 2, closed = m.closed !== false;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
        const t = projSeg(gt.x, gt.y, ax, ay, bx, by), qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
        const d = Math.hypot(qx - gt.x, qy - gt.y), along = (qx - gt.x) * gt.ox + (qy - gt.y) * gt.oy;
        if (d < 90 && along > d * 0.7) reach = Math.max(reach, along + m.w / 2 + 16);
      }
    }
    return [gt.x + gt.ox * reach, gt.y + gt.oy * reach];
  }
  // 同一面城墙有几座门时按旧城惯例区分：大东门、小东门、东便门
  function gateName(dir: string, gt: any, same: any[], fort: any): string {
    if (same.length < 2) return dir + "\u95E8";
    const cx = fort.frame ? fort.frame.cx : same.reduce((s, o) => s + o.x, 0) / same.length, cy = fort.frame ? fort.frame.cy : same.reduce((s, o) => s + o.y, 0) / same.length;
    const off = (o: any) => Math.abs((o.x - cx) * o.oy - (o.y - cy) * o.ox);
    const order = same.slice().sort((a: any, b: any) => off(a) - off(b) || a.x - b.x || a.y - b.y), k = order.indexOf(gt);
    return k === 0 ? "\u5927" + dir + "\u95E8" : k === 1 ? "\u5C0F" + dir + "\u95E8" : dir + "\u4FBF\u95E8" + (k > 2 ? "\u4E8C\u4E09\u56DB\u4E94\u516D".charAt(k - 3) : "");
  }
  function fortCourts(c: any, fort: any, blocks: any[], g: any, labels: any[], narrowPass: boolean): void {
    const {p,site}=c, plots: any[]=[];
    const clear=(q: any,outside: any)=>{
      const [x,y]=centroidOf(q);
      if (fort.inside(x,y)===outside || Math.max(Math.abs(x),Math.abs(y))>site.half-35) return false;
      if (site.slopeAt(x,y)>p.maxSlope || !site.polyDry(q,2,3)) return false;
      if (fort.mask.some(([a,b,u,v,w]: any)=>distPolySeg(q,a,b,u,v)<w-1.6)) return false;
      const [l,t,r,z]=bbox(q);
      for(const e of g.edgesNear(l-15,t-15,r+15,z+15)) {
        const a=g.ea[e],b=g.eb[e];
        if(distPolySeg(q,g.x[a],g.y[a],g.x[b],g.y[b])<g.ew[e]/2+.9)return false;
      }
      return !blocks.some(b=>b.bbox[0]<r && b.bbox[2]>l && b.bbox[1]<z && b.bbox[3]>t && polysOverlap(q,b.poly,0));
    };
    const insert=(q: number[],role: string,outside: boolean): void =>{
      const b={id:blocks.length,poly:Float32Array.from(q),edgeCls:Uint8Array.of(0,255,255,255),
        kind:BLOCK_KIND.civic,role,fortCourt:true,area:area(q),bbox:bbox(q),density:.75,wealth:.4,
        village:outside,suburb:outside};
      blocks.push(b);plots.push(b);
    };
    self.TownFortCourts.frontage({p,site,fort,blocks,g,clear,insert,narrowPass});
    const names: Record<string, string>={barracks:"营舍",yamen:"关署",caravanserai:"驿院",warehouse:"转运仓"};
    const seen=new Set<string>();
    for(const b of plots) if(names[b.role] && !seen.has(b.role) && (p.capacity>=340 || b.role==="barracks")) {
      const [x,y]=centroidOf(b.poly);
      labels.push({text:names[b.role],x,y,kind:"landmark",role:b.role,municipal:true});
      seen.add(b.role);
    }
  }
  function coreBlocks(c: any, fort: any, blocks: any[], g: any): any {
    if (fort?.passPlan) return fort.gates.map((gate: any, i: number) => ({
      text: gate.waterfront ? "\u7801\u5934\u4FBF\u95E8" : fort.gates.filter((g2: any) => !g2.waterfront).length === 1 ? "\u5173\u95E8" : i === 0 ? "\u524D\u5173\u95E8" : "\u540E\u5173\u95E8",
      x: gate.x + gate.ox * 24,
      y: gate.y + gate.oy * 24,
      kind: "gate"
    }));
    if (fort?.stronghold) return [addStrongholdCourt(fort, blocks)];
    const { CP, p, M } = c;
    const east = p.axes.culture === "east";
    const cen = (b: any) => centroidOf(b.poly);
    const nearestBlock = (x: number, y: number, filter: any) => {
      let best: any = null, bd = Infinity;
      for (const b of blocks) {
        if (b.village || filter && !filter(b)) continue;
        const [bx, by] = cen(b), d = Math.hypot(bx - x, by - y);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      return best;
    };
    const out = [];
    let seatPlaced = false;
    if (!c.wonderReplacedSeat && fort && fort.frame && (fort.palace || east && !CP.seat && CP.core === "yamen")) {
      const { cx, cy, ux, uy, a, b } = fort.frame, vx = -uy, vy = ux, W2 = (u: number, v: number) => [cx + ux * u + vx * v, cy + uy * u + vy * v];
      const resBlock = (bb: any) => bb.kind === BLOCK_KIND.res || bb.kind === BLOCK_KIND.market;
      const pl = fort.palace;
      const courts = pl ? blocks.filter((bb: any) => {
        if (bb.village) return false;
        for (let i = 0; i < bb.poly.length; i += 2) {
          const dx = bb.poly[i] - cx, dy = bb.poly[i + 1] - cy;
          const u = dx * ux + dy * uy, v = dx * vx + dy * vy;
          if (u < pl.u0 || u > pl.u1 || v < pl.v0 || v > pl.v1) return false;
        }
        return true;
      }) : [];
      if (courts.length) {
        seatPlaced = true;
        const castle = pl.role === "castle";
        const [gx, gy] = W2(0, pl.v1);
        for (const bb of courts) {
          if (pl.courtBack != null) {
            const [x, y] = W2(0, pl.courtBack);
            const ground = clipHalf(Array.from(bb.poly), x, y, vx, vy);
            if (ground.length < 6 || area(ground) < 300) continue;
            bb.poly = bb.face = Float32Array.from(ground);
            bb.area = area(ground);
            bb.bbox = bbox(ground);
            bb.edgeCls = new Uint8Array(ground.length / 2);
          }
          const frontage = [vx, vy];
          const courtForm2 = capitalCourtForm(p.axes, p.seed, true);
          const plan2 = castle ? null : planCapitalCourts(bb.poly, frontage, blocks.length, CP.grade === 3, p.axes.culture, courtForm2, [gx, gy]);
          if (plan2) {
            const id = bb.id, pocket = plan2.parts[0];
            fort.features.push({ kind: "estatePaving", poly: bb.poly, paths: plan2.paving, form: courtForm2 }, ...plan2.innerGates);
            fort.walls.push(...plan2.innerWalls);
            Object.assign(bb, pocket, { id });
            for (const part of plan2.parts.slice(1)) blocks.push({ ...part, id: blocks.length });
            continue;
          }
          bb.kind = BLOCK_KIND.civic;
          bb.role = pl.role;
          bb.imperial = CP.grade === 3;
        }
        const q = [...W2(pl.u0, pl.v0), ...W2(pl.u1, pl.v0), ...W2(pl.u1, pl.v1), ...W2(pl.u0, pl.v1)];
        if (pl.courtBack != null) fort.features.push({
          kind: "palacePark",
          poly: Float32Array.from([...W2(pl.u0, pl.v0), ...W2(pl.u1, pl.v0), ...W2(pl.u1, pl.courtBack), ...W2(pl.u0, pl.courtBack)])
        });
        fort.walls.push({ pts: Float32Array.from(closeRing(ringOrient(q))), closed: true, w: castle ? 6 : 4, kind: castle ? "citadel" : "palace", seatPerimeter: true });
        const gateSize = Math.min(25, (pl.u1 - pl.u0) / 6);
        const access = [...W2(0, pl.v1 + gateSize), gx, gy, ...W2(0, pl.v1 - gateSize)];
        fort.features.push({ kind: "gatehouse", seatGate: true, x: gx, y: gy, s: gateSize, ang: Math.atan2(vy, vx), access });
        const [px, py] = W2(0, (pl.v0 + pl.v1) / 2);
        if (castle) {
          for (let i = 0; i < q.length; i += 2) fort.towers.push(q[i], q[i + 1], 8, 0, Math.atan2(vy, vx));
          fort.features.push({ kind: "keep", seatKeep: true, x: px, y: py, s: Math.min(36, (pl.u1 - pl.u0) * 0.24), ang: Math.atan2(vy, vx) });
        }
        const im = fort.imperial;
        if (im) {
          const imNorth = Math.min(im.v0 + 6, pl.v0 - 4);
          const qi = [...W2(im.u0, imNorth), ...W2(im.u1, imNorth), ...W2(im.u1, im.v1), ...W2(im.u0, im.v1)];
          fort.walls.push({ pts: Float32Array.from(closeRing(ringOrient(qi))), closed: true, w: 4.5, kind: "palace" });
          const ga = Math.atan2(uy, ux);
          for (const [gu, gv, da] of [[0, im.v1, Math.PI / 2], [im.u1, (pl.v1 + imNorth) / 2, 0], [im.u0, (pl.v1 + imNorth) / 2, Math.PI]]) {
            const [gx2, gy2] = W2(gu, gv);
            fort.features.push({ kind: "gatehouse", x: gx2, y: gy2, s: 15, wallW: 4.5, palaceGate: true, ang: ga + da });
          }
          const inImp = (bb: any) => {
            const [x, y] = cen(bb), du = (x - cx) * ux + (y - cy) * uy, dv = (x - cx) * vx + (y - cy) * vy;
            return du > im.u0 && du < im.u1 && dv > im.v0 && dv < im.v1;
          };
          const offices = blocks.filter((bb: any) => !bb.role && !bb.estateMember && bb.kind === BLOCK_KIND.res && inImp(bb));
          const take = (u: number, v: number, role: string, text: string) => {
            const [tx2, ty2] = W2(u, v);
            let best: any = null, bd = Infinity;
            for (const bb of offices) {
              if (bb.role) continue;
              const [x2, y2] = cen(bb), d = Math.hypot(x2 - tx2, y2 - ty2);
              if (d < bd) {
                bd = d;
                best = bb;
              }
            }
            if (!best) return;
            best.kind = BLOCK_KIND.civic;
            best.role = role;
            const [x, y] = cen(best);
            out.push({ role, text, x, y, kind: "landmark" });
          };
          const vs = (pl.v1 + im.v1) / 2;
          take(im.u1 * 0.5, vs, "temple", "\u592A\u5E99");
          take(im.u0 * 0.5, vs, "shrine", "\u793E\u7A37\u575B");
          for (const bb of offices) if (!bb.role) {
            bb.kind = BLOCK_KIND.civic;
            bb.role = "yamen";
          }
          const [ix, iy] = W2((im.u0 + pl.u0) / 2, (pl.v0 + pl.v1) / 2);
          out.push({ text: "\u7687\u57CE\u5B98\u7F72", x: ix, y: iy, kind: "landmark" });
        }
      } else if (!CP.seat && input_pop(c) >= 1e4) {
        const [yx, yy] = W2(0, -b * 0.3);
        const ya = nearestBlock(yx, yy, resBlock);
        if (ya) {
          ya.kind = BLOCK_KIND.civic;
          ya.role = "yamen";
          const [x, y] = cen(ya);
          out.push({ role: "yamen", text: CP.kind === "pass" ? "\u5B88\u5907\u7F72" : CP.kind === "capital" ? "\u738B\u5E9C" : "\u8859\u7F72", x, y, kind: "landmark" });
        }
      }
      const [tx, ty] = W2(a * 0.42, -b * 0.05), te = nearestBlock(tx, ty, resBlock);
      if (te && CP.kind !== "pass" && input_pop(c) >= 16e3) {
        te.kind = BLOCK_KIND.civic;
        te.role = "temple";
        const [x, y] = cen(te);
        out.push({ role: "temple", text: "\u6587\u5E99", x, y, kind: "landmark" });
      }
      const [hx, hy] = W2(-a * 0.42, -b * 0.05), ch = nearestBlock(hx, hy, resBlock);
      if (ch && CP.kind !== "pass" && ch !== te && input_pop(c) >= 24e3) {
        ch.kind = BLOCK_KIND.civic;
        ch.role = "shrine";
        const [x, y] = cen(ch);
        out.push({ role: "shrine", text: "\u57CE\u968D\u5E99", x, y, kind: "landmark" });
      }
      const [mx, my] = W2(0, b * 0.55);
      if (CP.kind !== "pass" && input_pop(c) >= 1e4) {
        const mk = nearestBlock(mx, my, (bb: any) => bb.kind === BLOCK_KIND.res && bb.area >= 600 && bb.area <= 9e3);
        if (mk) {
          for (const bb of blocks) if (bb.kind === BLOCK_KIND.market) bb.kind = BLOCK_KIND.res;
          mk.kind = BLOCK_KIND.market;
        }
      }
      const gateDir = (gt: any) => {
        const ang = Math.atan2(gt.oy, gt.ox);
        return Math.abs(ang - Math.PI / 2) < 0.6 ? "\u5357" : Math.abs(ang + Math.PI / 2) < 0.6 ? "\u5317" : Math.abs(ang) < 0.6 ? "\u4E1C" : "\u897F";
      };
      const named = fort.gates.filter((gt: any) => gt.fixed);
      for (const gt of named) {
        const dir = gateDir(gt), [x, y] = gateLabelSpot(fort, gt, 34);
        out.push({ text: CP.kind === "pass" ? "\u5173\u95E8" : gateName(dir, gt, named.filter((o: any) => gateDir(o) === dir), fort), x, y, kind: "gate" });
      }
    } else if (!CP.seat && fort) {
      const wantCastle = !c.inner && CP.core === "castle" && input_pop(c) >= 1e4;
      if (wantCastle) {
        let best: any = null;
        for (const bb of blocks) {
          if (bb.village || bb.kind !== BLOCK_KIND.res && bb.kind !== BLOCK_KIND.civic) continue;
          if (fort && fort.wall !== "open" ? !fort.inside(...cen(bb)) : Math.hypot(cen(bb)[0] - M[0], cen(bb)[1] - M[1]) > c.builtR * 0.7) continue;
          if (bb.area < (CP.kind === "fort" ? 900 : 2200) || bb.area > 6e4) continue;
          const cmp = 4 * Math.PI * bb.area / Math.pow(perimeter(Array.from(bb.poly)), 2);
          if (cmp < 0.5) continue;
          const [x, y] = cen(bb), e = c.site.elevAt(x, y) - (fort && fort.wall !== "open" ? fort.dWall(x, y, 200) * 0.05 : 0) - (CP.kind === "fort" ? Math.hypot(x - M[0], y - M[1]) * 0.1 : 0) + Math.min(bb.area, 14e3) / 2500 - Math.max(0, bb.area - 25e3) / 5e3 + cmp * 4;
          if (!best || e > best.e) best = { bb, e, x, y };
        }
        if (best) {
          const wW = CP.wallW * 1.1, bp = Array.from(best.bb.poly) as number[];
          const ring0 = insetEdges(bp, new Array(bp.length / 2).fill(wW * 0.5 + 1.5));
          const q = ring0 ? Array.from(ring0.inner) : bp;
          const inner = insetEdges(q, new Array(q.length / 2).fill(wW * 0.5 + 2.5));
          best.bb.kind = BLOCK_KIND.civic;
          best.bb.role = "castle";
          if (inner && Math.abs(area(inner.inner)) > 120) {
            best.bb.poly = Float32Array.from(inner.inner);
            best.bb.area = Math.abs(area(inner.inner));
            best.bb.bbox = bbox(inner.inner);
          } else {
            best.bb.kind = BLOCK_KIND.garden;
            best.bb.role = void 0;
          }
          const F = fort || (c.extraFort = { wall: "castle", walls: [], towers: [], moats: [], features: [], gates: [], mask: [] });
          F.walls.push({ pts: Float32Array.from(closeRing(ringOrient(q))), closed: true, w: wW, kind: "citadel" });
          for (let i = 0; i < q.length; i += 2) F.towers.push(q[i], q[i + 1], CP.wallW * 1.5, 0, 0);
          const kc = centroidOf(q), r = Math.sqrt(Math.abs(area(q)) / Math.PI);
          F.features.push({ kind: "keep", x: kc[0], y: kc[1], s: Math.min(16, r * 0.45), ang: 0 });
          if (CP.moat === "water" && (!fort || fort.wall === "open")) {
            const moat = planWetMoat(c.site, ringOrient(q), wW, 10, 4);
            if (moat) addWetMoat(F, moat);
          }
          best.x = kc[0];
          best.y = kc[1];
          out.push({ role: "castle", text: CP.kind === "fort" ? "\u4E3B\u5821" : p.axes.culture === "mideast" ? "\u536B\u57CE" : "\u57CE\u5821", x: best.x, y: best.y - Math.min(r, 40) - 6, kind: "landmark" });
        }
      }
    }
    if (!c.estate && !seatPlaced && !c.wonderReplacedSeat) placeSeat(c, fort, blocks, g, out);
    return out;
  }
  function input_pop(c: any): number {
    return c.input.city.population;
  }

