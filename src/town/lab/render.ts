  // 星球推演 · 城市生成器源码/src/render.js
// 注入脚本提供的全局（institution-art.ts 以 globalThis 定义 TownCivicArt）
declare const TownCivicArt: any;
interface Window {
  TownNaturalGrounds: {
    drawCityTerrain(c: CanvasRenderingContext2D, sites: TownGeoGrounds, scale: number): void;
  };
  TownWorkGrounds: {
    drawCityWorks(c: CanvasRenderingContext2D, sites: TownGeoGrounds, scale: number): void;
    drawFishingDecks(c: CanvasRenderingContext2D, docks: readonly { kind: string; poly: Float32Array }[],
      geo: TownGeography, month: number, water: Path2D | null, scale: number): void;
  };
}
  var PAL: Record<string, { stone: string[]; wood: string[] }> = {
    west: { stone: ["#b4573e", "#a64b36", "#bf664b", "#9a4b3b", "#b96d4f", "#8e4b3d"], wood: ["#9b7c56", "#8b6b49", "#a98b60", "#7e6348", "#b6745a", "#a2593f"] },
    east: { stone: ["#6f757a", "#60676d", "#7c8287", "#666c71", "#565d63", "#858b90"], wood: ["#5e6367", "#6f6b63", "#50555a", "#7b7369", "#8a5a44", "#676c6f"] },
    mideast: { stone: ["#e2d5b6", "#dacaa6", "#e7dbc0", "#d2c19d", "#eee3ca", "#cbb994"], wood: ["#cfb68e", "#c5a87d", "#d9c39d", "#ba9c73", "#ddc9a7", "#c9ae86"] }
  };
  var SPECIAL = ["#8a7a64", "#c9a46a", "#d1a13a", "#4f7d62", "#7c858e", "#6ea596", "#ece3cc", "#a8483a", "#4b82a8", "#6c655d"];
  var YARD = ["#b3bd72", "#d6c9aa", "#a7b768", "#d2c3a0", "#79a3b5", "#ddd2b6", "#9db35e", "#e4d7b0"];
  var FIELD = ["#d6bf68", "#a3b55c", "#bccb7c", "#c8b27c", "#97ab55", "#a9bb6a", "#7f9450"];
  var FIELD_EAST = ["#bccb7e", "#a4bd6e", "#cdd08c", "#9db56c", "#c9bf7e", "#a3bd6c", "#7f9450"];
  var FIELD_MID = ["#d2c27c", "#b7b468", "#c9b98a", "#a9ab62", "#dccb8e", "#b2b66e", "#8d9a56"];
  var GER_FELT = ["#ece6d6", "#e4dcc8", "#f1ecdf", "#dcd2bb", "#e8e1cf", "#efe7d4"];
  function paintRoundHouse(c: CanvasRenderingContext2D, dm: { x: number; y: number; r: number; tone: number; kind?: string }, px: number) {
    const { x, y, r } = dm, ger = dm.kind === "ger";
    if (!ger && (dm.tone === 9 || dm.tone === 11)) {
      const base = dm.tone === 9 ? "#d3e0bd" : "#e6e0c6";
      c.fillStyle = shade(base, 0.84);
      c.beginPath();
      c.arc(x, y, r, 0, 6.2832);
      c.fill();
      c.fillStyle = shade(base, 1.06);
      c.beginPath();
      c.arc(x - r * 0.16, y - r * 0.16, r * 0.74, 0, 6.2832);
      c.fill();
      c.strokeStyle = "rgba(58,128,118,.75)";
      c.lineWidth = Math.max(0.12, Math.min(0.45, 0.7 * px));
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * 1.0472 + 0.3;
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a + 0.5) * r * 0.6, y + Math.sin(a + 0.5) * r * 0.6, x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96);
      }
      c.stroke();
      c.beginPath();
      c.arc(x, y, r, 0, 6.2832);
      c.stroke();
      c.fillStyle = "#c9a24a";
      c.beginPath();
      c.arc(x, y, Math.max(0.3, r * 0.16), 0, 6.2832);
      c.fill();
      return;
    }
    const base = ger ? GER_FELT[dm.tone % GER_FELT.length] : dm.tone >= 6 ? SPECIAL[dm.tone - 6] : ["#c9a86a", "#bf9c5e", "#d2b276", "#b89659", "#c4a265", "#cdb07a"][dm.tone % 6];
    c.fillStyle = shade(base, 0.86);
    c.beginPath();
    c.arc(x, y, r, 0, 6.2832);
    c.fill();
    c.fillStyle = shade(base, 1.08);
    c.beginPath();
    c.arc(x - r * 0.18, y - r * 0.18, r * 0.72, 0, 6.2832);
    c.fill();
    c.strokeStyle = ger ? "rgba(92,74,52,.55)" : "rgba(98,72,38,.5)";
    c.lineWidth = Math.max(0.1, Math.min(0.35, 0.6 * px));
    if (ger) {
      c.beginPath();
      c.arc(x, y, r * 0.62, 0, 6.2832);
      c.stroke();
      c.fillStyle = "rgba(78,60,42,.85)";
      c.beginPath();
      c.arc(x, y, Math.max(r * 0.17, 0.35), 0, 6.2832);
      c.fill();
    } else {
      c.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785;
        c.moveTo(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15);
        c.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
      }
      c.stroke();
    }
    c.strokeStyle = "rgba(60,44,30,.6)";
    c.beginPath();
    c.arc(x, y, r, 0, 6.2832);
    c.stroke();
  }
  function shade(hex: string, k: number) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 1 ? v + (255 - v) * (k - 1) : v * k)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }
  function polyPath(p: Path2D, a: ArrayLike<number>, off = 0, len = a.length) {
    p.moveTo(a[off], a[off + 1]);
    for (let i = off + 2; i < off + len; i += 2) p.lineTo(a[i], a[i + 1]);
    p.closePath();
  }
  var DBG = typeof location !== "undefined" && location.search ? new URLSearchParams(location.search).get("dbg") || "" : "";
  var TownRenderer = class {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    sk: any = null;
    img: any = null;
    P: any = {};
    blocks = /* @__PURE__ */ new Map<any, any>();
    bgrid = new Grid(160);
    culture = "west";
    wood = false;
    declare palette: string[] | null;
    month = 3;
    declare fortInk: any;
    declare shadeImg: HTMLCanvasElement | null;
    declare groundArt: any;
    declare fieldPal: any;
    lastFrame = 0;
    visibleBuildings = 0;
    visibleBlocks = 0;
    showLandmarkLabels = true;
    constructor(canvas2: HTMLCanvasElement) {
      this.canvas = canvas2;
      this.ctx = canvas2.getContext("2d", { alpha: false }) as CanvasRenderingContext2D;
    }
    setSkeleton(sk: any) {
      this.sk = sk;
      this.blocks.clear();
      this.bgrid = new Grid(160);
      this.culture = (sk.params && sk.params.axes || sk.axes).culture;
      this.palette = sk.params && Array.isArray(sk.params.palette) && sk.params.palette.length >= 6 ? sk.params.palette.slice(0, 6) : null;
      this.wood = (sk.params && sk.params.axes || sk.axes).material === "wood";
      if (sk.landscape.geo) {
        const colors = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
        this.palette = townRockPalette(sk.landscape.geo, sk.axes.material, colors);
      }
      this.fortInk = fortMaterialInk(sk.axes.material, this.culture);
      const im = sk.terrainImage, cv = document.createElement("canvas");
      cv.width = im.w;
      cv.height = im.h;
      (cv.getContext("2d") as CanvasRenderingContext2D).putImageData(new ImageData(new Uint8ClampedArray(im.px.buffer, im.px.byteOffset, im.px.length), im.w, im.h), 0, 0);
      this.img = cv;
      this.shadeImg = null;
      if (im.shade) {
        const sc = document.createElement("canvas");
        sc.width = im.w;
        sc.height = im.h;
        (sc.getContext("2d") as CanvasRenderingContext2D).putImageData(new ImageData(new Uint8ClampedArray(im.shade.buffer, im.shade.byteOffset, im.shade.length), im.w, im.h), 0, 0);
        this.shadeImg = sc;
      }
      const P2: any = this.P = {};
      P2.mapFrame = new Path2D();
      P2.mapFrame.rect(-sk.half, -sk.half, 2 * sk.half, 2 * sk.half);
      P2.water = new Path2D();
      for (const w of sk.water) {
        if (w.kind === 4) polyPath(P2.ponds ??= new Path2D(), w.pts);
        else polyPath(P2.water, w.pts);
      }
      P2.river = new Path2D();
      for (const r of sk.rivers) ribbon(P2.river, r);
      P2.openWater = null;
      for (const w of sk.water) if (w.kind === 1 || w.kind === 2) polyPath(P2.openWater ??= new Path2D(), w.pts);
      P2.shore = [];
      for (const ln of sk.shoreLines || []) {
        const p = P2.shore[ln.d] ??= new Path2D();
        p.moveTo(ln.pts[0], ln.pts[1]);
        for (let i = 2; i < ln.pts.length; i += 2) p.lineTo(ln.pts[i], ln.pts[i + 1]);
        if (ln.closed) p.closePath();
      }
      const rk = sk.coastRocks || [], rf = sk.reefs || [];
      if (rk.length || rf.length) {
        const jit = (x: number, y: number, i: number) => {
          const v = Math.sin(x * 12.9898 + y * 78.233 + i * 37.719) * 43758.5453;
          return v - Math.floor(v);
        };
        P2.rock = new Path2D();
        P2.rockFoam = new Path2D();
        P2.rockLit = new Path2D();
        for (let q = 0; q < rk.length; q += 3) {
          const x = rk[q], y = rk[q + 1], r = rk[q + 2], m = 6;
          P2.rockFoam.moveTo(x + r * 1.9, y);
          P2.rockFoam.arc(x, y, r * 1.9, 0, Math.PI * 2);
          for (let i = 0; i <= m; i++) {
            const a = i % m / m * Math.PI * 2 + jit(x, y, 0), rr = r * (0.72 + 0.5 * jit(x, y, i % m + 1));
            if (i) P2.rock.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
            else P2.rock.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
          P2.rock.closePath();
          P2.rockLit.moveTo(x - r * 0.2 + r * 0.32, y - r * 0.28);
          P2.rockLit.arc(x - r * 0.2, y - r * 0.28, r * 0.32, 0, Math.PI * 2);
        }
        P2.reef = new Path2D();
        for (let q = 0; q < rf.length; q += 3) {
          const x = rf[q], y = rf[q + 1], r = rf[q + 2], m = 22;
          // 礁盘边上的碎浪：一圈断续的短弧，内圈再零星几道
          for (const [ring, keep] of [[1, 0.62], [0.55, 0.3]]) for (let i = 0; i < m; i++) {
            if (jit(x, y, i + ring * 40) > keep) continue;
            const a0 = i / m * Math.PI * 2, a1 = a0 + Math.PI * 2 / m * (0.45 + 0.5 * jit(x, y, i + 7));
            const r0 = r * ring * (0.92 + 0.3 * jit(x, y, i + 3)), r1 = r * ring * (0.92 + 0.3 * jit(x, y, i + 4));
            P2.reef.moveTo(x + Math.cos(a0) * r0, y + Math.sin(a0) * r0);
            P2.reef.quadraticCurveTo(x + Math.cos((a0 + a1) / 2) * (r0 + r1) * 0.53, y + Math.sin((a0 + a1) / 2) * (r0 + r1) * 0.53, x + Math.cos(a1) * r1, y + Math.sin(a1) * r1);
          }
        }
      }
      P2.cMinor = new Path2D();
      P2.cMajor = new Path2D();
      for (const c of sk.contours) {
        const p = c.major ? P2.cMajor : P2.cMinor;
        p.moveTo(c.pts[0], c.pts[1]);
        for (let i = 2; i < c.pts.length; i += 2) p.lineTo(c.pts[i], c.pts[i + 1]);
      }
      this.groundArt = landscapeArt(sk.landscape);
      const crops = this.culture === "east" ? FIELD_EAST : this.culture === "mideast" ? FIELD_MID : FIELD;
      this.fieldPal = cropColors(crops, sk.landscape);
      P2.rural = ruralPaths(sk);
      P2.creeks = [new Path2D(), new Path2D(), new Path2D()];
      P2.creekW = creekWidths;
      for (const cr of sk.creeks || []) {
        for (let i = 3; i < cr.length; i += 3) {
          const b = creekBand(cr[i + 2]);
          P2.creeks[b].moveTo(cr[i - 3], cr[i - 2]);
          P2.creeks[b].lineTo(cr[i], cr[i + 1]);
        }
      }
      P2.bridges = [];
      const bridgeJoints = /* @__PURE__ */ new Map<any, any>();
      const bridgeStone = sk.params.bridgeKind === "stone";
      const roadBands = /* @__PURE__ */ new Map<any, any>();
      for (const r of sk.roads) {
        if (r.bridge) {
          const [ax2, ay2, bx2, by2] = r.pts, span = Math.hypot(bx2 - ax2, by2 - ay2);
          if (span < 1e-3) continue;
          const moat = sk.fort?.moats.some((m: any) => {
            const pts = m.pts;
            for (let i = 2; i < pts.length; i += 2) {
              if (segX(ax2, ay2, bx2, by2, pts[i - 2], pts[i - 1], pts[i], pts[i + 1])) return true;
            }
            return m.closed !== false && !!segX(ax2, ay2, bx2, by2, pts.at(-2), pts.at(-1), pts[0], pts[1]);
          });
          const form = bridgeForm(r, bridgeStone, !!moat, r.approachElevation);
          const reverse = form === "ramp" && r.approachElevation[0] > r.approachElevation[1];
          const heading = Math.atan2(by2 - ay2, bx2 - ax2), ux = (bx2 - ax2) / span, uy = (by2 - ay2) / span;
          const heads = bridgePieces(form, r.w, span).filter(([end2]) => r.abutments[reverse ? 1 - end2 : end2]).map(([end2, advance, halfWidth, depth]) => {
            const where = reverse ? 1 - end2 : end2, d = advance * depth * (reverse ? -1 : 1);
            return [(where ? bx2 : ax2) + ux * d, (where ? by2 : ay2) + uy * d, halfWidth, depth];
          });
          for (const [end2, atBank] of r.abutments.entries()) {
            if (atBank) continue;
            const x = r.pts[end2 * 2], y = r.pts[end2 * 2 + 1], key = x + "/" + y;
            if (!bridgeJoints.has(key) || bridgeJoints.get(key).w < r.w) bridgeJoints.set(key, { x, y, w: r.w });
          }
          P2.bridges.push({ ...r, heading, heads });
          continue;
        }
        const [start, end] = r.widths || [r.w, r.w];
        const segCount = Math.max(1, (r.pts.length >> 1) - 1);
        for (let seg = 0; seg < segCount; seg++) {
          const ax = r.pts[seg * 2], ay = r.pts[seg * 2 + 1], bx = r.pts[seg * 2 + 2], by = r.pts[seg * 2 + 3];
          const s0 = start + (end - start) * (seg / segCount);
          const s1 = start + (end - start) * ((seg + 1) / segCount);
          const count = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 0.4));
          for (let i = 0; i < count; i++) {
            const t = i / count, u = (i + 1) / count;
            const w = Math.round((s0 + (s1 - s0) * (t + u) / 2) * 4) / 4;
            const rural = r.cls === 0 && w < sk.params.wArterial * 0.7;
            const key = r.cls + "/" + w;
            if (!roadBands.has(key)) roadBands.set(key, { cls: r.cls, w, rural, path: new Path2D() });
            const path = roadBands.get(key).path;
            path.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t);
            path.lineTo(ax + (bx - ax) * u, ay + (by - ay) * u);
          }
        }
      }
      P2.bridgeJoints = [...bridgeJoints.values()];
      P2.roadBands = [...roadBands.values()].sort((a, b) => b.cls - a.cls || a.w - b.w);
      P2.moorings = mooringLines(sk.boats, sk.docks);
      P2.docks = harborPaths(sk.docks, sk.params.quayKind === "quay");
      P2.blockFill = new Path2D();
      P2.blockMarket = new Path2D();
      P2.blockCivic = new Path2D();
      P2.blockGarden = new Path2D();
      P2.bareCourts = new Path2D();
      for (const b of sk.blocks) {
        const garden4 = b.bareCourt ? P2.bareCourts : P2.blockGarden;
        const p = b.kind === BLOCK_KIND.market ? P2.blockMarket : b.kind === BLOCK_KIND.civic ? P2.blockCivic : b.kind === BLOCK_KIND.garden ? garden4 : P2.blockFill;
        if (b.bankLots) {
          const { pts, off, kind } = b.bankLots;
          for (let i = 0; i < off.length; i++) {
            const start = off[i] * 2, end = i + 1 < off.length ? off[i + 1] * 2 : pts.length;
            polyPath(kind[i] === 2 ? garden4 : p, pts, start, end - start);
          }
        } else polyPath(p, b.poly);
        if (b.landmarkDetail) this.addDetail(b.landmarkDetail);
        this.bgrid.insertBox(b.id, b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3]);
      }
      P2.mass = this.massPaths(sk);
      P2.fort = this.fortPaths(sk);
    }
    /** 城防：城墙、塔楼、门楼、瓮城、护城河、鼓楼、城堡 */
    fortPaths(sk: any) {
      const F = sk.fort;
      if (!F) return null;
      const out2: any = { moatWater: [], moatDry: [], walls: [], towers: new Path2D(), towerRound: new Path2D(), gatehouses: [], barb: new Path2D(), keep: new Path2D(), drum: new Path2D(), drumRidge: new Path2D(), water: new Path2D(), waterSpan: new Path2D() };
      const line2 = (pts: ArrayLike<number>, closed: boolean) => {
        const p = new Path2D();
        p.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
        if (closed) p.closePath();
        return p;
      };
      for (const m of F.moats) (m.water ? out2.moatWater : out2.moatDry).push({ p: line2(m.pts, m.closed !== false), w: m.w });
      for (const w of F.walls) {
        const p = line2(w.pts, w.closed);
        let visible = p;
        if (w.openings?.length) {
          visible = new Path2D();
          visible.moveTo(w.pts[0], w.pts[1]);
          for (let i = 2; i < w.pts.length; i += 2) {
            const ax = w.pts[i-2], ay = w.pts[i-1], x = w.pts[i], y = w.pts[i+1];
            const dx = x-ax, dy = y-ay, length = Math.hypot(dx,dy);
            if (!length) continue;
            const openings = w.openings.filter((g: { edge: number }) => g.edge === i/2-1)
              .map((g: { x: number; y: number; width: number }) => ({at: ((g.x-ax)*dx+(g.y-ay)*dy)/length, half:g.width/2}))
              .sort((a: { at: number }, b: { at: number }) => a.at-b.at);
            let cut = 0;
            for(const g of openings) {
              const left=Math.max(0,g.at-g.half)/length, right=Math.min(length,g.at+g.half)/length;
              if (right <= cut) continue;
              if (left > cut) visible.lineTo(ax+dx*left,ay+dy*left);
              visible.moveTo(ax+dx*right,ay+dy*right);
              cut = right;
            }
            visible.lineTo(x,y);
          }
        }
        out2.walls.push({ p: visible, w: w.w, kind: w.kind, open: visible !== p });
        if (w.seatPerimeter) {
          const h = sk.half * 2;
          out2.publicStreetArea = new Path2D();
          out2.publicStreetArea.rect(-h, -h, 2 * h, 2 * h);
          out2.publicStreetArea.addPath(p);
        }
      }
      const rect = (path: Path2D, x: number, y: number, hu: number, hv: number, a: number) => {
        const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
        path.moveTo(x - ux * hu - vx * hv, y - uy * hu - vy * hv);
        path.lineTo(x + ux * hu - vx * hv, y + uy * hu - vy * hv);
        path.lineTo(x + ux * hu + vx * hv, y + uy * hu + vy * hv);
        path.lineTo(x - ux * hu + vx * hv, y - uy * hu + vy * hv);
        path.closePath();
      };
      const T = F.towers;
      for (let i = 0; i < T.length; i += 5) {
        const x = T[i], y = T[i + 1], r = T[i + 2] * 0.62;
        if (T[i + 3] === 1) rect(out2.towers, x, y, r, r, T[i + 4]);
        else {
          out2.towerRound.moveTo(x + r, y);
          out2.towerRound.arc(x, y, r, 0, 6.2832);
        }
      }
      out2.wallSteps = new Path2D();
      out2.seatAccess = new Path2D();
      out2.estateGround = new Path2D();
      out2.estateLanes = new Path2D();
      out2.gardenWalks = new Path2D();
      for (const f of F.features) {
        if (f.kind === "gardenWalk") {
          for (const pts of f.paths) out2.gardenWalks.addPath(line2(pts, false));
        } else if (f.kind === "estatePaving") {
          polyPath(out2.estateGround, f.poly);
          for (const patch of f.paths) polyPath(out2.estateLanes, patch);
        } else if (f.kind === "gatehouse") {
          if (f.seatGate && f.access) {
            out2.seatAccess.moveTo(f.access[0], f.access[1]);
            out2.seatAccess.lineTo(f.x, f.y);
            out2.seatAccess.lineTo(f.access[4], f.access[5]);
          }
          out2.gatehouses.push(gatehousePlan(f, this.culture));
        } else if (f.kind === "wallStep") {
          const ux = Math.cos(f.ang), uy = Math.sin(f.ang), s = f.s;
          rect(out2.wallSteps, f.x - ux * s * 0.17, f.y - uy * s * 0.17, s * 0.18, s * 0.48, f.ang);
          rect(out2.wallSteps, f.x + ux * s * 0.17, f.y + uy * s * 0.17, s * 0.18, s * 0.36, f.ang);
        } else if (f.kind === "barbican") {
          if (Array.isArray(f.cheeks)) {
            for (const wing of f.cheeks) out2.barb.addPath(line2(wing, false));
          } else {
            const a = f.ang, ux = Math.cos(a), uy = Math.sin(a), h = f.s / 2;
            const halfOpening = (f.passageWidth ?? f.s * 0.38) / 2;
            const wing3 = Math.max(h, halfOpening + 3.5);
            for (const side of [-1, 1]) {
              const v = side * wing3, jamb = side * (halfOpening + 1.1);
              out2.barb.moveTo(f.x - ux * h * 0.9 - uy * v, f.y - uy * h * 0.9 + ux * v);
              out2.barb.lineTo(f.x + ux * h * 0.6 - uy * v, f.y + uy * h * 0.6 + ux * v);
              out2.barb.lineTo(f.x + ux * h * 0.6 - uy * jamb, f.y + uy * h * 0.6 + ux * jamb);
            }
          }
        } else if (f.kind === "drumtower") {
          rect(out2.drum, f.x, f.y, f.s / 2, f.s / 2, f.ang);
          const a = f.ang, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, h = f.s / 2;
          out2.drumRidge.moveTo(f.x - ux * h - vx * h, f.y - uy * h - vy * h);
          out2.drumRidge.lineTo(f.x + ux * h + vx * h, f.y + uy * h + vy * h);
          out2.drumRidge.moveTo(f.x + ux * h - vx * h, f.y + uy * h - vy * h);
          out2.drumRidge.lineTo(f.x - ux * h + vx * h, f.y - uy * h + vy * h);
        } else if (f.kind === "keep" && (!f.seatKeep || !this.P.mass.hasSeatKeep)) rect(out2.keep, f.x, f.y, f.s / 2, f.s / 2, f.ang || 0.3);
        else if (f.kind === "watergate" || f.kind === "shoreEnds") {
          const [a, b] = f.banks;
          if (f.kind === "watergate") {
            out2.waterSpan.moveTo(a[0], a[1]);
            out2.waterSpan.lineTo(b[0], b[1]);
          }
          for (const [bank, sign] of [[a, -1], [b, 1]]) {
            const [x, y, ang] = bank, d = sign * F.wallW * 0.32;
            rect(out2.water, x + d * Math.cos(ang), y + d * Math.sin(ang), F.wallW * 0.45, F.wallW * 0.66, ang);
          }
        }
      }
      return out2;
    }
    /** 远景沿临街边画分段屋面，在小比例尺保留院间缝隙。 */
    massPaths(sk: any) {
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"], out2: any = pal.concat(SPECIAL).map(() => new Path2D());
      out2.civic = new Path2D();
      out2.hasSeatKeep = false;
      const pip = (x: number, y: number, P2: ArrayLike<number>) => {
        let c = false;
        for (let i = 0, j = P2.length - 2; i < P2.length; j = i, i += 2) if (P2[i + 1] > y !== P2[j + 1] > y && x < (P2[j] - P2[i]) * (y - P2[i + 1]) / (P2[j + 1] - P2[i + 1]) + P2[i]) c = !c;
        return c;
      };
      for (const b of sk.blocks) {
        if (b.kind !== BLOCK_KIND.civic || !b.role) continue;
        if (b.landmarkDetail) {
          if (b.role === "castle" && b.landmarkDetail.partBld.length) out2.hasSeatKeep = true;
          continue;
        }
        if (["castle", "palace", "palace-wing"].includes(b.role)) continue;
        const sp = 22, sz = 12, P2 = b.poly, tgt = out2.civic;
        const [x0, y0, x1, y1] = b.bbox;
        for (let y = y0 + sp / 2; y < y1; y += sp) for (let x = x0 + sp / 2; x < x1; x += sp) {
          if (!pip(x, y, P2) || !pip(x - sz / 2 - 4, y - sz / 2 - 4, P2) || !pip(x + sz / 2 + 4, y + sz / 2 + 4, P2)) continue;
          if ((x * 7 + y * 13 | 0) % 5 === 0) continue;
          tgt.rect(x - sz / 2, y - sz * 0.35, sz, sz * 0.7);
        }
      }
      for (const b of sk.blocks) {
        const roofs = b.housingRoofs;
        if (!roofs) continue;
        for (let i = 0; i < roofs.tone.length; i++)
          polyPath(out2[roofs.tone[i]], roofs.parts, i * 8, 8);
      }
      return out2;
    }
    hasDetail(id: any) {
      return this.blocks.has(id);
    }
    dropDetail(id: any) {
      if (!this.sk.blocks[id].landmarkDetail) this.blocks.delete(id);
    }
    addDetail(d: any) {
      const sk = this.sk;
      if (!sk) return;
      const b = sk.blocks[d.id];
      if (!b) return;
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
      const B: any = { d, bareCourt: b.bareCourt, bbox: b.bbox, shadow: new Path2D(), roofs: /* @__PURE__ */ new Map(), outline: new Path2D(), flat: new Path2D(), parapet: new Path2D(), domes: [], lots: new Path2D(), yards: /* @__PURE__ */ new Map(), walls: new Path2D(), trees: new Path2D(), treeShadow: new Path2D(), lanes: new Path2D(), laneW: 3, stalls: new Path2D(), doors: new Path2D(), posts: new Path2D(), ridges: new Path2D(), texture: new Path2D(), eaves: new Path2D(), plaza: null, civic: null, parts: d.partBld.length };
      if (d.civicSurfaces) B.civicArt = TownCivicArt.build(d, ROOF);
      const roof2 = (color: string, k: number) => {
        const key = color + "|" + k.toFixed(2);
        let p = B.roofs.get(key);
        if (!p) B.roofs.set(key, p = new Path2D());
        return p;
      };
      const contrast = this.wood ? 0.24 : 0.13;
      const Lx = -0.7071, Ly = -0.7071;
      const plane = (color: string, pts: ArrayLike<number>, rx: number, ry: number) => {
        let cx = 0, cy = 0;
        const m = pts.length / 2;
        for (let i = 0; i < pts.length; i += 2) {
          cx += pts[i];
          cy += pts[i + 1];
        }
        cx /= m;
        cy /= m;
        let fx2 = cx - rx, fy2 = cy - ry;
        const fl = Math.hypot(fx2, fy2) || 1;
        fx2 /= fl;
        fy2 /= fl;
        const lum = 1 + contrast * (fx2 * Lx + fy2 * Ly);
        const q2 = Math.round(lum * 10) / 10;
        polyPath(roof2(color, q2), pts);
      };
      for (let k = 0; k < d.partBld.length; k++) {
        const q2 = d.parts.subarray(k * 8, k * 8 + 8), rt = d.partRoof[k], tone = d.partTone[k], h = d.partH[k];
        const color = tone < 6 ? pal[tone] : SPECIAL[tone - 6];
        const so = 0.9 + 1 * h, sh = B.shadow;
        if (rt === ROOF.ger || rt === ROOF.hut) {
          const cx = (q2[0] + q2[4]) / 2, cy = (q2[1] + q2[5]) / 2, r = Math.min(Math.hypot(q2[2] - q2[0], q2[3] - q2[1]), Math.hypot(q2[6] - q2[0], q2[7] - q2[1])) * 0.5;
          sh.moveTo(cx + so + r * 1.04, cy + so);
          sh.arc(cx + so, cy + so, r * 1.04, 0, 6.2832);
          B.outline.moveTo(cx + r, cy);
          B.outline.arc(cx, cy, r, 0, 6.2832);
          B.domes.push({ x: cx, y: cy, r, tone, kind: rt === ROOF.ger ? "ger" : "hut" });
          continue;
        }
        sh.moveTo(q2[0] + so, q2[1] + so);
        for (let i = 2; i < 8; i += 2) sh.lineTo(q2[i] + so, q2[i + 1] + so);
        sh.closePath();
        polyPath(B.outline, q2);
        const [p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y] = q2;
        if (rt === ROOF.gable || rt === ROOF.hip || rt === ROOF.tower) {
          const ax = d.partAxis[k];
          let m0x, m0y, m1x, m1y;
          if (ax === 0) {
            m0x = (p0x + p3x) / 2;
            m0y = (p0y + p3y) / 2;
            m1x = (p1x + p2x) / 2;
            m1y = (p1y + p2y) / 2;
          } else {
            m0x = (p0x + p1x) / 2;
            m0y = (p0y + p1y) / 2;
            m1x = (p3x + p2x) / 2;
            m1y = (p3y + p2y) / 2;
          }
          const rcx = (m0x + m1x) / 2, rcy = (m0y + m1y) / 2;
          if (rt === ROOF.tower) {
            const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2;
            for (let i = 0; i < 8; i += 2) {
              const j = (i + 2) % 8;
              plane(color, [q2[i], q2[i + 1], q2[j], q2[j + 1], cx, cy], cx, cy);
            }
            B.ridges.moveTo(p0x, p0y);
            B.ridges.lineTo(p2x, p2y);
            B.ridges.moveTo(p1x, p1y);
            B.ridges.lineTo(p3x, p3y);
            continue;
          }
          let r0x = m0x, r0y = m0y, r1x = m1x, r1y = m1y;
          if (rt === ROOF.hip) {
            const rl = Math.hypot(m1x - m0x, m1y - m0y), sw = ax === 0 ? Math.hypot(p3x - p0x, p3y - p0y) : Math.hypot(p1x - p0x, p1y - p0y), ins = Math.min(rl * 0.45, sw * 0.5);
            const ux = (m1x - m0x) / (rl || 1), uy = (m1y - m0y) / (rl || 1);
            r0x = m0x + ux * ins;
            r0y = m0y + uy * ins;
            r1x = m1x - ux * ins;
            r1y = m1y - uy * ins;
          }
          if (ax === 0) {
            plane(color, [p0x, p0y, p1x, p1y, r1x, r1y, r0x, r0y], rcx, rcy);
            plane(color, [r0x, r0y, r1x, r1y, p2x, p2y, p3x, p3y], rcx, rcy);
            if (rt === ROOF.hip) {
              plane(color, [p0x, p0y, r0x, r0y, p3x, p3y], rcx, rcy);
              plane(color, [p1x, p1y, p2x, p2y, r1x, r1y], rcx, rcy);
            }
          } else {
            plane(color, [p0x, p0y, r0x, r0y, r1x, r1y, p3x, p3y], rcx, rcy);
            plane(color, [r0x, r0y, p1x, p1y, p2x, p2y, r1x, r1y], rcx, rcy);
            if (rt === ROOF.hip) {
              plane(color, [p0x, p0y, p1x, p1y, r0x, r0y], rcx, rcy);
              plane(color, [p3x, p3y, r1x, r1y, p2x, p2y], rcx, rcy);
            }
          }
          B.ridges.moveTo(r0x, r0y);
          B.ridges.lineTo(r1x, r1y);
          if (rt === ROOF.hip) {
            B.ridges.moveTo(r0x, r0y);
            B.ridges.lineTo(p0x, p0y);
            B.ridges.moveTo(r0x, r0y);
            B.ridges.lineTo(ax === 0 ? p3x : p1x, ax === 0 ? p3y : p1y);
            B.ridges.moveTo(r1x, r1y);
            B.ridges.lineTo(p2x, p2y);
            B.ridges.moveTo(r1x, r1y);
            B.ridges.lineTo(ax === 0 ? p1x : p3x, ax === 0 ? p1y : p3y);
          }
          const nT = this.wood ? 6 : 4;
          for (let t = 1; t < nT; t++) {
            const f = t / nT;
            if (this.wood) {
              const ax0 = r0x + (r1x - r0x) * f, ay0 = r0y + (r1y - r0y) * f;
              const e0x = ax === 0 ? p0x + (p1x - p0x) * f : p0x + (p3x - p0x) * f, e0y = ax === 0 ? p0y + (p1y - p0y) * f : p0y + (p3y - p0y) * f;
              const e1x = ax === 0 ? p3x + (p2x - p3x) * f : p1x + (p2x - p1x) * f, e1y = ax === 0 ? p3y + (p2y - p3y) * f : p1y + (p2y - p1y) * f;
              B.texture.moveTo(e0x, e0y);
              B.texture.lineTo(ax0, ay0);
              B.texture.lineTo(e1x, e1y);
            } else {
              const eaves = ax === 0 ? [[p0x, p0y, p1x, p1y], [p3x, p3y, p2x, p2y]] : [[p0x, p0y, p3x, p3y], [p1x, p1y, p2x, p2y]];
              for (const [ex, ey, fx2, fy2] of eaves) {
                B.texture.moveTo(ex + (m0x - ex) * f, ey + (m0y - ey) * f);
                B.texture.lineTo(fx2 + (m1x - fx2) * f, fy2 + (m1y - fy2) * f);
              }
            }
          }
          if (this.wood && rt !== ROOF.tower) {
            const e = Math.max(0.4, this.sk.params.eave * 0.8), cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2;
            const ins = (x: number, y: number) => {
              const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
              return [x + dx / L * e * 1.41, y + dy / L * e * 1.41];
            };
            const a = ins(p0x, p0y), b2 = ins(p1x, p1y), c2 = ins(p2x, p2y), d2 = ins(p3x, p3y);
            polyPath(B.eaves, [a[0], a[1], b2[0], b2[1], c2[0], c2[1], d2[0], d2[1]]);
          }
        } else if (rt === ROOF.flat) {
          polyPath(roof2(color, 1), q2);
          const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2, wl = this.sk.params.wall * (this.wood ? 0.8 : 1.1) + 0.2;
          const ins = (x: number, y: number) => {
            const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
            return [x + dx / L * wl * 1.41, y + dy / L * wl * 1.41];
          };
          const a = ins(p0x, p0y), b2 = ins(p1x, p1y), c2 = ins(p2x, p2y), d2 = ins(p3x, p3y);
          polyPath(B.parapet, [a[0], a[1], b2[0], b2[1], c2[0], c2[1], d2[0], d2[1]]);
          const sz = Math.min(Math.hypot(p1x - p0x, p1y - p0y), Math.hypot(p3x - p0x, p3y - p0y));
          if (sz > 5 && (k * 7 + d.id) % 3 === 0) {
            const s2 = Math.min(1.6, sz * 0.15), hx = p0x + (p2x - p0x) * 0.75, hy = p0y + (p2y - p0y) * 0.75;
            polyPath(B.flat, [hx - s2, hy - s2, hx + s2, hy - s2, hx + s2, hy + s2, hx - s2, hy + s2]);
          }
          if (this.wood && sz > 5) {
            for (let t = 1; t < 4; t++) {
              const f = t / 4;
              B.texture.moveTo(a[0] + (b2[0] - a[0]) * f, a[1] + (b2[1] - a[1]) * f);
              B.texture.lineTo(d2[0] + (c2[0] - d2[0]) * f, d2[1] + (c2[1] - d2[1]) * f);
            }
          }
        } else if (rt === ROOF.dome) {
          const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2, r = Math.min(Math.hypot(p1x - p0x, p1y - p0y), Math.hypot(p3x - p0x, p3y - p0y)) * 0.48;
          B.domes.push({ x: cx, y: cy, r, tone });
        } else if (rt === ROOF.shed) {
          polyPath(roof2(color, 1.08), q2);
          const L = Math.hypot(p1x - p0x, p1y - p0y), n = Math.max(2, Math.round(L / 2.6));
          for (let t = 0; t <= n; t++) {
            const f = t / n, x = p3x + (p2x - p3x) * f, y = p3y + (p2y - p3y) * f;
            B.posts.moveTo(x + 0.22, y);
            B.posts.arc(x, y, 0.22, 0, 6.2832);
          }
        }
      }
      for (let k = 0; k < d.lotOff.length; k++) {
        const a = d.lotOff[k] * 2, z = k + 1 < d.lotOff.length ? d.lotOff[k + 1] * 2 : d.lots.length, kind = d.lotKind[k];
        if (kind === 4) {
          B.plaza = B.plaza || new Path2D();
          polyPath(B.plaza, d.lots, a, z - a);
          continue;
        }
        if (kind === 5) {
          B.civic = B.civic || new Path2D();
          polyPath(B.civic, d.lots, a, z - a);
          continue;
        }
        if (kind === 2) {
          let p = B.yards.get("g");
          if (!p) B.yards.set("g", p = new Path2D());
          polyPath(p, d.lots, a, z - a);
        }
        polyPath(B.lots, d.lots, a, z - a);
      }
      for (let k = 0; k < d.yardKind.length; k++) {
        const key = "y" + d.yardKind[k];
        let p = B.yards.get(key);
        if (!p) B.yards.set(key, p = new Path2D());
        polyPath(p, d.yards, k * 8, 8);
        if (d.yardKind[k] === 0) furrows(B.texture, d.yards, k * 8, 2);
      }
      for (let i = 0; i < d.walls.length; i += 4) {
        B.walls.moveTo(d.walls[i], d.walls[i + 1]);
        B.walls.lineTo(d.walls[i + 2], d.walls[i + 3]);
      }
      for (let i = 0; i < d.doors.length; i += 4) {
        const x = d.doors[i], y = d.doors[i + 1], a = d.doors[i + 2], w = d.doors[i + 3], ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
        polyPath(B.doors, [x - ux * w / 2, y - uy * w / 2, x + ux * w / 2, y + uy * w / 2, x + ux * w / 2 + vx * 0.7, y + uy * w / 2 + vy * 0.7, x - ux * w / 2 + vx * 0.7, y - uy * w / 2 + vy * 0.7]);
      }
      for (let i = 0; i < d.trees.length; i += 3) {
        const x = d.trees[i], y = d.trees[i + 1], r = d.trees[i + 2];
        drawCanopy(B.trees, x, y, r, this.sk.landscape.canopy);
        B.treeShadow.moveTo(x + r * 1.5, y + r * 0.5);
        B.treeShadow.arc(x + r * 0.5, y + r * 0.5, r, 0, 6.2832);
      }
      for (let i = 0; i < d.lanes.length; i += 5) {
        B.lanes.moveTo(d.lanes[i], d.lanes[i + 1]);
        B.lanes.lineTo(d.lanes[i + 2], d.lanes[i + 3]);
        B.laneW = d.lanes[i + 4];
      }
      for (let i = 0; i < d.stalls.length; i += 8) polyPath(B.stalls, d.stalls, i, 8);
      this.blocks.set(d.id, B);
    }
    visibleIds(cam2: any, margin = 0) {
      const hw = cam2.w / 2 / cam2.s * (1 + margin), hh = cam2.h / 2 / cam2.s * (1 + margin), out2: any[] = [];
      this.bgrid.query(cam2.cx - hw, cam2.cy - hh, cam2.cx + hw, cam2.cy + hh, out2, null, 0);
      return [...new Set(out2)];
    }
    draw(cam2: any) {
      const t0 = performance.now(), c = this.ctx, sk = this.sk, P2 = this.P, cv = this.canvas;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#d9d3b8";
      c.fillRect(0, 0, cv.width, cv.height);
      if (!sk) return;
      const s = cam2.s, k = cam2.dpr * s, px = 1 / s;
      c.setTransform(k, 0, 0, k, cam2.dpr * (cam2.w / 2 - cam2.cx * s), cam2.dpr * (cam2.h / 2 - cam2.cy * s));
      const H = sk.half;
      c.save();
      c.clip(P2.mapFrame);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
      c.lineJoin = "round";
      c.lineCap = "round";
      const far = s < 0.33, near = s >= 1, close2 = s >= 3;
      c.strokeStyle = "rgba(120,98,62,.30)";
      c.lineWidth = Math.max(0.6 * px, 0.8);
      c.stroke(P2.cMinor);
      c.strokeStyle = "rgba(112,88,52,.45)";
      c.lineWidth = Math.max(1.1 * px, 1.4);
      c.stroke(P2.cMajor);
      const FP = this.fieldPal || FIELD;
      const visibleRural = visibleRuralPaths(P2.rural, cam2);
      FP.forEach((col: any, i: number) => {
        c.fillStyle = col;
        for (const tile of visibleRural) if (tile.fields[i]) c.fill(tile.fields[i]);
      });
      if (s > 0.3) {
        c.strokeStyle = "rgba(110,100,50,.26)";
        c.lineWidth = Math.max(0.45 * px, 0.5);
        for (const tile of visibleRural) if (tile.furrow) c.stroke(tile.furrow);
      }
      c.strokeStyle = this.culture === "east" ? "rgba(214,206,160,.55)" : "rgba(196,186,130,.5)";
      c.lineWidth = Math.max(0.5 * px, this.culture === "east" ? 0.9 : 0.7);
      if (s > 0.12) FP.forEach((_: any, i: number) => {
        for (const tile of visibleRural) if (tile.fields[i]) c.stroke(tile.fields[i]);
      });
      c.strokeStyle = "rgba(96,118,64,.7)";
      c.lineWidth = Math.max(1 * px, 1.6);
      for (const tile of visibleRural) if (tile.hedges) c.stroke(tile.hedges);
      if (s > 0.25) {
        c.strokeStyle = "rgba(70,104,72,.55)";
        c.lineWidth = Math.max(0.6 * px, 0.6);
        for (const tile of visibleRural) if (tile.wet) c.stroke(tile.wet);
      }
      const FT = P2.fort;
      if (!DBG.includes("notrees")) {
        c.fillStyle = "rgba(40,46,24,.28)";
        for (const tile of visibleRural) if (tile.treeSh) c.fill(tile.treeSh);
        c.fillStyle = this.groundArt.wood;
        for (const tile of visibleRural) if (tile.trees) c.fill(tile.trees);
        c.strokeStyle = "rgba(38,52,26,.65)";
        c.lineWidth = Math.max(0.5, 0.4 * px);
        for (const tile of visibleRural) if (tile.trees) c.stroke(tile.trees);
        if (s > 0.3) {
          c.globalAlpha = 0.55;
          c.fillStyle = this.groundArt.leaf;
          for (const tile of visibleRural) if (tile.treeHi) c.fill(tile.treeHi);
          c.globalAlpha = 1;
        }
      }
      if (this.shadeImg && !DBG.includes("noshade")) c.drawImage(this.shadeImg, -H, -H, 2 * H, 2 * H);
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
      if (FT) {
        c.fillStyle = "#c3b789";
        c.fill(FT.estateGround);
      }
      c.fillStyle = this.culture === "mideast" ? "#ddd0b0" : "#cfc49a";
      c.fill(P2.blockFill);
      c.fill(P2.blockCivic);
      c.fillStyle = "#e1d6bb";
      c.fill(P2.blockMarket);
      c.fillStyle = this.groundArt.park;
      c.fill(P2.blockGarden);
      c.fillStyle = this.groundArt.bare || (this.sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d");
      c.fill(P2.bareCourts);
      if (FT) {
        c.fillStyle = "#e2d3ae";
        c.fill(FT.estateLanes);
      }
      const ids = this.visibleIds(cam2, 0.05);
      if (far) {
        pal.concat(SPECIAL).forEach((col: any, i: number) => {
          c.fillStyle = col;
          c.fill(P2.mass[i]);
        });
        c.strokeStyle = "rgba(70,40,28,.35)";
        c.lineWidth = 0.8;
        P2.mass.forEach((p: any) => c.stroke(p));
        if (P2.mass.civic) {
          c.fillStyle = shade(pal[1], 0.85);
          c.fill(P2.mass.civic);
        }
      } else {
        c.save();
        const ph = new Path2D();
        let any = false;
        for (const id of ids) if (!this.blocks.has(id)) {
          polyPath(ph, sk.blocks[id].poly);
          any = true;
        }
        if (any) {
          c.clip(ph);
          pal.concat(SPECIAL).forEach((col: any, i: number) => {
            c.fillStyle = col;
            c.globalAlpha = 0.85;
            c.fill(P2.mass[i]);
          });
          c.globalAlpha = 1;
        }
        c.restore();
      }
      let vb = 0, vbl = 0;
      {
        const list: any[] = [];
        for (const id of ids) {
          const B = this.blocks.get(id);
          if (B && (!far || sk.blocks[id].landmarkDetail)) {
            list.push(B);
            vb += B.d.buildings;
            vbl++;
          }
        }
        for (const B of list) {
          if (B.plaza) {
            c.fillStyle = "#e4d8bd";
            c.fill(B.plaza);
          }
          if (B.civic) {
            c.fillStyle = this.culture === "east" ? "#d9cfb2" : "#cfc6a4";
            c.fill(B.civic);
          }
        }
        for (const B of list) for (const [key, p] of B.yards) {
          if (B.civicArt && ["y4", "y5", "y6", "y7"].includes(key)) continue;
          const planted = key === "g" || key === "y0" || key === "y2" || key === "y6";
          c.fillStyle = planted && B.bareCourt ? this.groundArt.bare || (sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d") : key === "g" || key === "y6" ? this.groundArt.park : YARD[+key.slice(1)] || YARD[0];
          c.fill(p);
        }
        for (const B of list) if (B.civicArt) TownCivicArt.ground(c, B.civicArt, s, this.culture, B.bareCourt);
        if (near) {
          c.strokeStyle = "rgba(96,110,52,.45)";
          c.lineWidth = Math.max(0.12, 0.5 * px);
          for (const B of list) c.stroke(B.texture);
        }
        if (far || s > 0.6) {
          if (this.sk.params.yardWall === "wall") {
            c.strokeStyle = "rgba(96,82,66,.85)";
            c.lineWidth = far ? 1.1 : Math.max(0.55, 0.8 * px);
            c.setLineDash([]);
          } else {
            c.strokeStyle = "rgba(110,84,52,.7)";
            c.lineWidth = far ? 0.85 : Math.max(0.16, 0.6 * px);
            c.setLineDash([1.1, 0.7]);
          }
          for (const B of list) c.stroke(B.walls);
          c.setLineDash([]);
        }
        for (const B of list) {
          c.fillStyle = "#d8b378";
          c.fill(B.stalls);
        }
        if (near) {
          c.strokeStyle = "rgba(160,110,60,.8)";
          c.lineWidth = 0.25;
          for (const B of list) c.stroke(B.stalls);
        }
        c.strokeStyle = "#ddd0b2";
        for (const B of list) {
          c.lineWidth = Math.max(B.laneW, 1.2 * px);
          c.stroke(B.lanes);
        }
        for (const B of list) {
          c.fillStyle = "rgba(40,36,24,.22)";
          c.fill(B.treeShadow);
        }
        for (const B of list) {
          c.fillStyle = "rgba(48,34,22,.30)";
          c.fill(B.shadow);
        }
        for (const B of list) {
          c.fillStyle = this.groundArt.wood;
          c.fill(B.trees);
        }
        for (const B of list) {
          for (const [key, p] of B.roofs) {
            const [col, kk] = key.split("|");
            c.fillStyle = shade(col, +kk);
            c.fill(p);
          }
          for (const dm of B.domes) {
            if (dm.kind) {
              paintRoundHouse(c, dm, px);
              continue;
            }
            const col = dm.tone >= 6 ? SPECIAL[dm.tone - 6] : dm.tone === 5 ? "#7fa2a3" : "#ebe4d2";
            c.fillStyle = shade(col, 0.82);
            c.beginPath();
            c.arc(dm.x, dm.y, dm.r, 0, 6.2832);
            c.fill();
            c.fillStyle = shade(col, 1.12);
            c.beginPath();
            c.arc(dm.x - dm.r * 0.25, dm.y - dm.r * 0.25, dm.r * 0.55, 0, 6.2832);
            c.fill();
          }
        }
        c.strokeStyle = "rgba(60,36,26,.55)";
        c.lineWidth = Math.min(1.6, Math.max(0.15, 0.7 * px));
        for (const B of list) c.stroke(B.ridges);
        if (this.culture === "mideast") {
          c.strokeStyle = "rgba(120,98,70,.55)";
          c.lineWidth = Math.max(0.15, 0.5 * px);
          for (const B of list) c.stroke(B.parapet);
          c.fillStyle = "rgba(150,126,92,.6)";
          for (const B of list) c.fill(B.flat);
        }
        if (near && this.wood) {
          c.strokeStyle = "rgba(255,240,210,.35)";
          c.lineWidth = Math.max(0.12, 0.45 * px);
          for (const B of list) c.stroke(B.eaves);
        }
        c.strokeStyle = this.wood ? "rgba(70,46,30,.7)" : "rgba(54,40,34,.9)";
        c.lineWidth = far ? 0.95 : this.wood ? Math.max(0.12, 0.6 * px) : Math.max(this.sk.params.wall * 0.6, 0.8 * px);
        for (const B of list) c.stroke(B.outline);
        if (near) {
          c.fillStyle = "rgba(80,58,38,.9)";
          for (const B of list) c.fill(B.posts);
        }
        if (close2) {
          c.strokeStyle = this.wood ? "rgba(70,50,30,.35)" : "rgba(255,240,220,.22)";
          c.lineWidth = 0.12;
          for (const B of list) c.stroke(B.texture);
          c.fillStyle = this.wood ? "rgba(232,214,170,.95)" : "rgba(46,34,28,.85)";
          for (const B of list) c.fill(B.doors);
        }
        for (const B of list) if (B.civicArt) TownCivicArt.roof(c, B.civicArt, s, B.ridges, B.texture);
      }
      if (FT) {
        c.lineCap = "round";
        c.lineJoin = "round";
        c.strokeStyle = "#b5a47e";
        c.lineWidth = 3.9;
        c.stroke(FT.gardenWalks);
        c.strokeStyle = "#e7dabb";
        c.lineWidth = 3.2;
        c.stroke(FT.gardenWalks);
      }
      if (FT) for (const m of FT.moatDry) {
        c.strokeStyle = "rgba(120,104,70,.55)";
        c.lineWidth = m.w;
        c.stroke(m.p);
        c.strokeStyle = "rgba(160,146,104,.6)";
        c.lineWidth = m.w * 0.55;
        c.stroke(m.p);
      }
      const minW = [2.4 * px, 1.5 * px, far ? 0 : px];
      c.lineCap = "round";
      if (FT?.publicStreetArea) {
        c.save();
        c.clip(FT.publicStreetArea, "evenodd");
      }
      for (const outline2 of [true, false]) {
        // 接街铺面覆盖路缘，再由街面盖住接头末端，门口与大路之间不留横线。
        if (!outline2 && !far) {
          for (const id of ids) {
            const art = this.blocks.get(id)?.civicArt;
            if (art?.streetMouths) TownCivicArt.entrance(c, art, s, this.culture);
          }
        }
        for (const road of P2.roadBands) {
          const min = road.rural ? 2 * px : minW[road.cls];
          if (!min) continue;
          c.lineWidth = Math.max(road.w, min);
          if (outline2) {
            c.strokeStyle = road.rural ? "rgba(150,128,90,.9)" : "rgba(132,112,80,.85)";
            c.lineWidth += road.rural ? 1.2 * px : Math.max(1.4 * px, road.w * 0.18);
          } else c.strokeStyle = road.rural ? "#e2d3ae" : road.cls === 0 ? "#efe4c8" : "#e9ddbf";
          c.stroke(road.path);
        }
      }
      if (FT?.publicStreetArea) c.restore();
      c.strokeStyle = "#d4c99f";
      c.lineWidth = Math.max(6, 4 * px);
      c.stroke(P2.water);
      c.stroke(P2.river);
      c.lineCap = "butt";
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w + Math.max(3, 2 * px);
        c.stroke(m.p);
      }
      c.strokeStyle = "rgba(52,86,104,.65)";
      c.lineWidth = Math.max(1.6, 1.8 * px);
      c.stroke(P2.water);
      c.stroke(P2.river);
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w + Math.max(1.3, 1.3 * px);
        c.stroke(m.p);
      }
      c.lineCap = "round";
      P2.creeks.forEach((pp: any, i: number) => {
        c.lineWidth = Math.max(P2.creekW[i] + 1.4, 1.5 * px);
        c.stroke(pp);
      });
      if (P2.ponds) {
        c.fillStyle = "#6795ab";
        c.fill(P2.ponds);
        c.save();
        c.clip(P2.ponds);
        c.globalAlpha *= 0.72;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
        c.strokeStyle = "rgba(66,92,81,.70)";
        c.lineWidth = Math.max(0.85, 0.85 * px);
        c.stroke(P2.ponds);
      }
      c.fillStyle = c.strokeStyle = "#6795ab";
      c.fill(P2.water, "nonzero");
      c.fill(P2.river, "nonzero");
      if (sk.landscape.archipelago) {
        c.save();
        c.clip(P2.water, "nonzero");
        c.globalAlpha = 0.82;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      } else if (P2.openWater && !DBG.includes("noocean")) {
        c.save();
        c.clip(P2.openWater, "nonzero");
        c.globalAlpha = 0.9;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      }
      if ((P2.shore.length || P2.rock) && !DBG.includes("noshore")) {
        c.save();
        if (P2.openWater) c.clip(P2.openWater, "nonzero");
        const ripple = [0.62, 0.36, 0.26, 0.17, 0.11];
        for (let d = P2.shore.length - 1; d >= 0; d--) {
          if (!P2.shore[d] || d >= 3 && s < 0.09) continue;
          c.strokeStyle = `rgba(242,248,244,${ripple[d]})`;
          c.lineWidth = d ? Math.max(0.9 * px, 0.6) : Math.max(1.5 * px, 1.4);
          c.setLineDash(d === 0 ? [] : d === 1 ? [] : [Math.max(10, 9 * px), Math.max(5, 4 * px)]);
          c.stroke(P2.shore[d]);
        }
        c.setLineDash([]);
        if (P2.reef && s > 0.06) {
          c.strokeStyle = "rgba(248,251,247,.7)";
          c.lineWidth = Math.max(1.1 * px, 0.9);
          c.stroke(P2.reef);
        }
        c.restore();
        if (P2.rock && s > 0.07) {
          c.fillStyle = "rgba(246,250,246,.42)";
          c.fill(P2.rockFoam);
          c.fillStyle = "#77705f";
          c.strokeStyle = "#47423a";
          c.lineWidth = Math.max(0.6 * px, 0.35);
          c.fill(P2.rock);
          c.stroke(P2.rock);
          if (s > 0.5) {
            c.fillStyle = "rgba(214,206,186,.55)";
            c.fill(P2.rockLit);
          }
        }
        c.fillStyle = c.strokeStyle = "#6795ab";
      }
      c.lineCap = "butt";
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w;
        c.stroke(m.p);
      }
      c.lineCap = "round";
      P2.creeks.forEach((pp: any, i: number) => {
        c.lineWidth = Math.max(P2.creekW[i], 0.9 * px);
        c.stroke(pp);
      });
      if (sk.geoGrounds) {
        self.TownNaturalGrounds.drawCityTerrain(c, sk.geoGrounds, s);
        self.TownWorkGrounds.drawCityWorks(c, sk.geoGrounds, s);
      }
      for (const joint of P2.bridgeJoints) {
        const stone3 = sk.params.bridgeKind === "stone";
        c.beginPath();
        c.arc(joint.x, joint.y, Math.max(joint.w, 2.4 * px) / 2, 0, Math.PI * 2);
        c.strokeStyle = stone3 ? "#7c6e5c" : "#5d4632";
        c.lineWidth = stone3 ? 2.4 : 1.2;
        c.stroke();
        c.fillStyle = stone3 ? "#d7cbb0" : "#a88660";
        c.fill();
      }
      for (const r of P2.bridges) {
        const w = Math.max(r.w, 2.4 * px), stone3 = sk.params.bridgeKind === "stone";
        c.fillStyle = stone3 ? "#c8ba9b" : "#aa8c68";
        c.strokeStyle = stone3 ? "#98856a" : "#74573a";
        c.lineWidth = Math.max(0.55, px * 0.55);
        for (const [x, y, halfWidth, depth] of r.heads) {
          c.save();
          c.translate(x, y);
          c.rotate(r.heading);
          c.beginPath();
          c.rect(-depth, -halfWidth, depth * 2, halfWidth * 2);
          c.fill();
          c.stroke();
          c.restore();
        }
        c.lineCap = "butt";
        c.strokeStyle = stone3 ? "#7c6e5c" : "#5d4632";
        c.lineWidth = w + (stone3 ? 2.4 : 1.2);
        line(c, r.pts);
        c.strokeStyle = stone3 ? "#d7cbb0" : "#a88660";
        c.lineWidth = w;
        line(c, r.pts);
        if (!stone3 && s > 0.8) {
          c.strokeStyle = "rgba(70,50,30,.6)";
          c.lineWidth = 0.15;
          c.setLineDash([0.25, 0.9]);
          c.lineWidth = w * 0.9;
          line(c, r.pts);
          c.setLineDash([]);
        }
        if (stone3 && s > 0.5) {
          const dx = r.pts[2] - r.pts[0], dy = r.pts[3] - r.pts[1], L = Math.hypot(dx, dy), n = Math.max(1, Math.round(L / 18));
          c.fillStyle = "#7c6e5c";
          for (let t = 1; t < n; t++) {
            const x = r.pts[0] + dx * t / n, y = r.pts[1] + dy * t / n, nx = -dy / L, ny = dx / L;
            c.beginPath();
            c.moveTo(x + nx * (w / 2 + 2.6), y + ny * (w / 2 + 2.6));
            c.lineTo(x + nx * (w / 2) + dx / L * 1.6, y + ny * (w / 2) + dy / L * 1.6);
            c.lineTo(x + nx * (w / 2) - dx / L * 1.6, y + ny * (w / 2) - dy / L * 1.6);
            c.fill();
            c.beginPath();
            c.moveTo(x - nx * (w / 2 + 2.6), y - ny * (w / 2 + 2.6));
            c.lineTo(x - nx * (w / 2) + dx / L * 1.6, y - ny * (w / 2) + dy / L * 1.6);
            c.lineTo(x - nx * (w / 2) - dx / L * 1.6, y - ny * (w / 2) - dy / L * 1.6);
            c.fill();
          }
        }
        c.lineCap = "round";
      }
      paintHarbor(c, P2.docks, s);
      if (sk.geoGrounds && sk.landscape.geo.port) {
        self.TownWorkGrounds.drawFishingDecks(c, sk.docks, sk.landscape.geo, this.month, P2.openWater, s);
      }
      drawMooredFleet(c, sk.boats, s, P2.moorings);
      if (sk.lights && sk.lights.length) {
        for (let i = 0; i < sk.lights.length; i += 2) {
          const x = sk.lights[i], y = sk.lights[i + 1], r = Math.max(5, 3 * px);
          c.fillStyle = "#e9e1cc";
          c.strokeStyle = "#5a4c3c";
          c.lineWidth = Math.max(0.6, 1 * px);
          c.beginPath();
          c.arc(x, y, r, 0, 6.2832);
          c.fill();
          c.stroke();
          c.fillStyle = "#c8483a";
          c.beginPath();
          c.arc(x, y, r * 0.45, 0, 6.2832);
          c.fill();
        }
      }
      if (FT) {
        const east = this.culture === "east";
        const { stone: stone3, dark, top } = this.fortInk.wall;
        for (const w of FT.walls) {
          const lineCap: CanvasLineCap = c.lineCap;
          if (w.open) c.lineCap = "butt";
          const ww = Math.max(w.w, 2.2 * px), pal2 = w.kind === "palace";
          c.lineJoin = "miter";
          c.strokeStyle = "rgba(40,34,26,.35)";
          c.lineWidth = ww + 2.4 * px;
          c.save();
          c.translate(ww * 0.25, ww * 0.25);
          c.stroke(w.p);
          c.restore();
          c.strokeStyle = pal2 ? "#6e2a22" : dark;
          c.lineWidth = ww + Math.max(1.2 * px, ww * 0.22);
          c.stroke(w.p);
          c.strokeStyle = pal2 ? "#a8483a" : stone3;
          c.lineWidth = ww;
          c.stroke(w.p);
          if (s > 0.45 && !pal2) {
            c.strokeStyle = top;
            c.lineWidth = ww * 0.42;
            c.stroke(w.p);
            if (s > 1.1) {
              c.strokeStyle = dark;
              c.lineWidth = Math.max(0.3, ww * 0.06);
              c.setLineDash(this.fortInk.dash.map((k2: number) => ww * k2));
              c.stroke(w.p);
              c.setLineDash([]);
            }
          }
          c.lineJoin = "round";
          c.lineCap = lineCap;
        }
        if (s > 0.38) {
          c.fillStyle = top;
          c.strokeStyle = dark;
          c.lineWidth = Math.max(0.42, px * 0.55);
          c.fill(FT.wallSteps);
          c.stroke(FT.wallSteps);
        }
        c.strokeStyle = dark;
        c.lineWidth = Math.max(east ? 6 : 3, 2 * px);
        c.lineJoin = "miter";
        c.stroke(FT.barb);
        c.strokeStyle = stone3;
        c.lineWidth = Math.max(east ? 4.5 : 2, 1.4 * px);
        c.stroke(FT.barb);
        c.lineJoin = "round";
        c.fillStyle = stone3;
        c.strokeStyle = dark;
        c.lineWidth = Math.max(0.65 * px, sk.fort.wallW * 0.16);
        c.stroke(FT.waterSpan);
        c.lineWidth = Math.max(0.8, px);
        for (const tp of [FT.towers, FT.towerRound, FT.keep, FT.water]) {
          c.fill(tp);
          c.stroke(tp);
        }
        c.strokeStyle = "#e2d3ae";
        c.lineWidth = Math.max(3.2, px);
        c.stroke(FT.seatAccess);
        paintGatehouses(c, FT.gatehouses, s, this.fortInk);
        c.fillStyle = east ? "#7a3b2e" : "#8a5a44";
        c.fill(FT.drum);
        c.strokeStyle = "rgba(40,20,14,.8)";
        c.stroke(FT.drum);
        c.stroke(FT.drumRidge);
      }
      c.restore();
      c.setTransform(cam2.dpr, 0, 0, cam2.dpr, 0, 0);
      const font = '"Songti SC","Noto Serif SC","SimSun",serif';
      const boxes: number[][] = [];
      const free = (x0: number, y0: number, x1: number, y1: number) => {
        for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
        boxes.push([x0, y0, x1, y1]);
        return true;
      };
      for (const l of sk.labels) {
        if (!this.showLandmarkLabels && (l.kind === "landmark" || l.kind === "seat-room")) continue;
        if (l.kind === "street" || l.kind === "seat-room" && s < 0.85) continue;
        const sx = cam2.w / 2 + (l.x - cam2.cx) * s, sy = cam2.h / 2 + (l.y - cam2.cy) * s;
        if (sx < -100 || sy < -40 || sx > cam2.w + 100 || sy > cam2.h + 40) continue;
        const big = l.kind === "city", size = big ? Math.max(18, Math.min(30, 16 + s * 10)) : l.kind === "river" ? 14 : l.kind === "gate" || l.kind === "landmark" ? 12 : 13;
        const district = l.role === "daughter-city";
        if (!big && !l.seat && !district && s < 0.2) continue;
        if (l.kind === "landmark" && !l.seat && !district && s < 0.45 || l.kind === "gate" && s < 0.3) continue;
        c.font = `${big ? 700 : 500} ${l.kind === "seat-room" ? 11 : size}px ${font}`;
        const tw = c.measureText(l.text).width;
        if (district && l.len * s < tw + 8) continue;
        if ((district || l.kind === "seat-room") && !free(sx - tw / 2 - 4, sy - 8, sx + tw / 2 + 4, sy + 8)) continue;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = big ? 5 : 3.5;
        c.strokeStyle = "rgba(250,244,226,.92)";
        c.strokeText(l.text, sx, sy);
        c.fillStyle = l.kind === "river" ? "#2f5f7a" : big ? "#5a2a1a" : "#5a4630";
        if (!district && l.kind !== "seat-room") free(sx - tw / 2 - 2, sy - size / 2 - 2, sx + tw / 2 + 2, sy + size / 2 + 2);
        c.fillText(l.text, sx, sy);
      }
      if (s >= 0.42) for (const l of sk.labels) {
        if (l.kind !== "street") continue;
        const sx = cam2.w / 2 + (l.x - cam2.cx) * s, sy = cam2.h / 2 + (l.y - cam2.cy) * s;
        if (sx < -100 || sy < -40 || sx > cam2.w + 100 || sy > cam2.h + 40) continue;
        const size = l.cls === 0 ? 12 : 11;
        c.font = `500 ${size}px ${font}`;
        const tw = c.measureText(l.text).width;
        if (tw > l.len * s * 0.7) continue;
        const ca = Math.abs(Math.cos(l.ang)), sa = Math.abs(Math.sin(l.ang)), hw = (tw * ca + size * sa) / 2 + 2, hh = (tw * sa + size * ca) / 2 + 2;
        if (!free(sx - hw, sy - hh, sx + hw, sy + hh)) continue;
        c.save();
        c.translate(sx, sy);
        c.rotate(l.ang);
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = 3;
        c.strokeStyle = "rgba(246,238,214,.9)";
        c.strokeText(l.text, 0, 0);
        c.fillStyle = "#6b5236";
        c.fillText(l.text, 0, 0);
        c.restore();
      }
      this.visibleBuildings = vb;
      this.visibleBlocks = vbl;
      this.lastFrame = performance.now() - t0;
    }
  };
  function line(c: CanvasRenderingContext2D, p: ArrayLike<number>) {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    c.lineTo(p[2], p[3]);
    c.stroke();
  }
  function ribbon(path: Path2D, r: ArrayLike<number>) {
    const n = r.length / 3;
    if (n < 2) return;
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = r[b * 3] - r[a * 3], ty = r[b * 3 + 1] - r[a * 3 + 1], tl = Math.hypot(tx, ty) || 1, w = r[i * 3 + 2] / 2;
      L.push(r[i * 3] - ty / tl * w, r[i * 3 + 1] + tx / tl * w);
      R.push(r[i * 3] + ty / tl * w, r[i * 3 + 1] - tx / tl * w);
    }
    path.moveTo(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) path.lineTo(L[i], L[i + 1]);
    for (let i = R.length - 2; i >= 0; i -= 2) path.lineTo(R[i], R[i + 1]);
    path.closePath();
  }
  function furrows(path: Path2D, q2: ArrayLike<number>, o: number, kind: number) {
    const ax = q2[o], ay = q2[o + 1], bx = q2[o + 2], by = q2[o + 3], cx = q2[o + 4], cy = q2[o + 5], dx = q2[o + 6], dy = q2[o + 7];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(dx - ax, dy - ay);
    const along = l1 >= l2, n = Math.min(18, Math.max(2, Math.round((along ? l2 : l1) / (kind === 2 ? 1.2 : 6))));
    if (kind === 0) return;
    for (let t = 1; t < n; t++) {
      const f = t / n;
      if (along) {
        path.moveTo(ax + (dx - ax) * f, ay + (dy - ay) * f);
        path.lineTo(bx + (cx - bx) * f, by + (cy - by) * f);
      } else {
        path.moveTo(ax + (bx - ax) * f, ay + (by - ay) * f);
        path.lineTo(dx + (cx - dx) * f, dy + (cy - dy) * f);
      }
    }
  }

