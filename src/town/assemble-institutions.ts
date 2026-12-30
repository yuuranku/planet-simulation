  // 星球推演 · 城市生成器源码/src/assemble-institutions.js
// 圈内待转片段提供的全局，拼装时清理
// 注入脚本提供的全局（TownCivicGrounds 已由 sacred-kits.ts 声明）
declare const TownInstitutionCore: any;
interface Window {
    TownFortCourts?: any;
}
  var kits: Record<string, any> = { ...sacredKits, ...serviceKits, ...civicSeatKits, ...seatForms, ...palaceWingForms };
  var sanctuaries: Set<string> = /* @__PURE__ */ new Set(["cathedral", "jami", "church", "masjid", "buddhist", "daoist", "monastery", "madrasa"]);
  var faithForms: Record<string, number> = {
    "rel-sun": 0,
    "rel-lunar": 4,
    "rel-elements": 4,
    "rel-astral": 3,
    "rel-sky": 1,
    "rel-sylvan": 2,
    "rel-oldgods": 2,
    "rel-fire": 1,
    "rel-ancestors": 0
  };
  function streetFront(block: any): any {
    const { poly, edgeCls, front } = block;
    let best = front, rank = -Infinity;
    for (let i = 0; i < edgeCls.length; i++) {
      const cls = edgeCls[i];
      if (cls === 255) continue;
      const j = (i + 1) % edgeCls.length * 2, a = i * 2;
      const dx = poly[j] - poly[a], dy = poly[j + 1] - poly[a + 1], len = Math.hypot(dx, dy);
      if (len < 4) continue;
      const x = dy / len, y = -dx / len;
      const priority = Math.log1p(len) * 0.3 - cls * 0.22 + (front ? (x * front[0] + y * front[1]) * 0.48 : 0);
      if (priority > rank) {
        rank = priority;
        best = [x, y];
      }
    }
    return best || null;
  }
  function validPaths(st: any, layout: any): any {
    layout.yards = layout.yards.filter((y: any) => st.site.polyDry(y.poly, 0.15, 4));
    layout.walls = layout.walls.filter(([a, b, c, d]: any) => st.site.segDry(a, b, c, d, 0.1, 4));
    return layout;
  }
  function labelSeatRooms(blocks: any[], labels: any[], culture: string): void {
    const titles: Record<string, string> = {
      audience: culture === "mideast" ? "\u671D\u89D0\u5385" : culture === "east" ? "\u671D\u6BBF" : "\u63A5\u89C1\u5385",
      "great-hall": "\u9886\u4E3B\u5927\u5385",
      keep: "\u4E3B\u5854",
      residence: culture === "east" ? "\u5185\u5BDD" : "\u8D77\u5C45\u9662",
      council: culture === "east" ? "\u8BAE\u653F\u5802" : "\u8BAE\u4E8B\u5385",
      archive: "\u6863\u6848\u5E93",
      kitchen: "\u53A8\u623F",
      stable: "\u9A6C\u53A9",
      guardhouse: "\u95E8\u536B\u6240",
      pavilion: "\u56ED\u4EAD",
      chapel: culture === "west" ? "\u5C0F\u793C\u62DC\u5802" : culture === "east" ? "\u5BB6\u7960" : "\u7948\u7977\u5BA4"
    };
    const largest: Map<string, any> = /* @__PURE__ */ new Map();
    for (const b of blocks) {
      if (!["palace", "palace-wing", "castle"].includes(b.role) || !b.assembly) continue;
      for (const roof2 of b.assembly.roofs) {
        if (!titles[roof2.use]) continue;
        const a = Math.abs(area(roof2.poly)), current = largest.get(roof2.use);
        if (!current || a > current.a) largest.set(roof2.use, { a, poly: roof2.poly });
      }
    }
    for (const use of Object.keys(titles)) {
      const piece = largest.get(use);
      if (!piece) continue;
      const [x, y] = centroidOf(piece.poly);
      labels.push({ kind: "seat-room", text: titles[use], x, y });
    }
  }
  function courtLot(poly: number[]) {
    const shape = Float32Array.from(poly);
    return { poly: shape, face: shape, bbox: bbox(poly), area: area(poly), edgeCls: new Uint8Array(poly.length / 2).fill(1) };
  }
  function assembleInstitutions(st: any, blocks: any[], labels: any[], input: any): void {
    const { params: p } = st, { culture, terrain, material } = p.axes, wood = material === "wood";
    const estateLanes = (st.skeleton?.fort?.features ?? []).filter((f: any) => f.kind === "estatePaving").flatMap((f: any) => f.paths.map((poly: any) => ({ poly, bounds: bbox(poly) })));
    const previous = new Map<string, { x: number; y: number; i: number }[]>();
    const converted: Set<any> = /* @__PURE__ */ new Set();
    const faith = input.city.naming?.faith?.lib;
    for (const b of blocks) {
      if (b.kind !== BLOCK_KIND.civic || !b.role) continue;
      if (b.fortCourt) {
        const ctx={st,p,b,wallSegments:wallsNearBlock(st,b)};
        const flat=culture==="mideast";
        const plan=self.TownFortCourts.roadCourt(b.poly,b.role,{roof:ROOF,roofTone:wood?3:flat?12:4,
          tile:flat?ROOF.flat:ROOF.gable,flat,subRect});
        plan.roofs=plan.roofs.filter((r: any)=>fits(ctx,b.poly,r.poly));
        b.assembly=validPaths(st,plan);
        continue;
      }
      if (b.stronghold) {
        const ctx2 = { st, p, b, wallSegments: wallsNearBlock(st, b) };
        const clean2 = clearRoads(ctx2, { poly: Array.from(b.poly) })?.poly;
        const layout = clean2 && strongholdPlan(b, clean2, wood);
        if (layout) {
          const frame=instFrame(ctx2,clean2,b.front);
          const flat=culture==="mideast" || b.stronghold==="qasr";
          const abandoned=input.city.fort?.status==="abandoned";
          self.TownFortCourts.furnish(layout,b,frame,{
            roof:ROOF,tile:flat?ROOF.flat:ROOF.gable,flat,roofTone:wood?3:flat?12:4,
            subRect,valid:(q: any)=>fits(ctx2,clean2,q),distance:distPolySeg,
            blocked:(a: any,b: any,gap: any)=>polysOverlap(a,b,gap?-gap:.01),
            seed:hash32(p.seed,b.id,"ward")>>>0,abandoned
          });
          const gate=[b.gatePoint[0]-b.front[0]*b.gateDepth,b.gatePoint[1]-b.front[1]*b.gateDepth];
          const floors: any[]=[],lanes: any[]=[];
          for(const y of layout.yards) {
            const [w,d]=parcelDimensions(y.poly);
            if(y.kind!==5 || y.surface || Math.max(w,d)<Math.min(w,d)*1.65) floors.push(y);
            else lanes.push(w>=d?y.poly:[...y.poly.slice(2),...y.poly.slice(0,2)]);
          }
          Object.assign(layout,finishCastleWalks(gate,clean2,frame,st.site,layout.roofs,floors,layout.walls,lanes));
          connectCastleGate(layout,b,st.skeleton.fort,null,st.site);
          b.assembly = validPaths(st, layout);
        }
        continue;
      }
      const faithForm = faithForms[faith];
      const key = b.estateUse && b.role === "palace-wing" ? "wing-" + b.estateUse : faithForm !== void 0 && (sanctuaries.has(b.role) || b.role === "shrine" && !b.kitPurpose) ? "faith-sanctuary" : b.role;
      const choices = kits[key];
      if (!choices?.length) continue;
      const civicGround = !b.estateMember && b.role !== "castle" && b.role !== "palace" && b.role !== "palace-wing";
      const needsRoof = TownInstitutionCore.requiresRoof(b.role, b.kitPurpose, faithForm) && !b.estateMember;
      const ctx = { st, p, b, wallSegments: wallsNearBlock(st, b) };
      const opposite: OppositeFrontage[] | undefined = b.estateMember && !b.lakesideEntry ? [] : undefined;
      const clean = clearRoads(ctx, { poly: Array.from(b.poly) }, opposite)?.poly;
      if (!clean && !needsRoof) continue;
      const front = b.entry || b.estateMember || b.role === "castle" || b.role === "palace" ? b.front : streetFront(b);
      const lanes = b.estateMember ? estateLanes.filter(({ bounds: [l, t, r, z] }: any) => l < b.bbox[2] && r > b.bbox[0] && t < b.bbox[3] && z > b.bbox[1]) : [];
      const frame = clean && instFrame(ctx, clean, front);
      if (!frame && !needsRoof) continue;
      // 穿越宫城的长街会连续切开数座院落。保留主院，街对面可独立开门的地块另作配院。
      for (const { poly, front, curb } of opposite ?? []) {
        if (area(poly) < 270) continue;
        const other = clearRoads(ctx, { poly })?.poly;
        if (!other || area(other) < 270 || !isSimple(other)) continue;
        const side = instFrame(ctx, other, front);
        if (!side || Math.min(side.W, side.D) < 18) continue;
        const [fx, fy] = side.P(0.5, 1), t = projSeg(fx, fy, ...curb);
        const entry = [curb[0] + t * (curb[2] - curb[0]), curb[1] + t * (curb[3] - curb[1])];
        if (!pointInPoly(entry[0] - front[0] * 0.1, entry[1] - front[1] * 0.1, other)) continue;
        Object.assign(b, courtLot(clean));
        const use = b.role === "palace" ? "office" : b.estateUse === "forecourt" ? "guard" : b.estateUse;
        blocks.push({
          ...courtLot(other), id: blocks.length, kind: BLOCK_KIND.civic, role: "palace-wing", front,
          estateMember: true, estateCulture: culture, estateUse: use, estateEntry: entry,
          imperial: b.imperial, density: b.density, wealth: b.wealth
        });
      }
      const narrow = frame && Math.max(frame.W, frame.D) > Math.min(frame.W, frame.D) * 3.2;
      const [x, y] = centroidOf(b.poly), seed = hash32(p.seed, "assembly", key, b.id);
      const nearby = previous.get(key) || [];
      const order = choices.map((kit2: any, i: number) => {
        let repetition = 0;
        for (const other of nearby) if (other.i === i) {
          const distance4 = Math.hypot(other.x - x, other.y - y);
          const penalty = narrow && distance4 < 500 ? 0.8 : distance4 < 220 ? 0.54 : distance4 < 440 ? 0.22 : 0.045;
          repetition = Math.max(repetition, penalty);
        }
        const fit = frame ? scoreKit(kit2, frame, terrain) : 0;
        const preferred = key === "faith-sanctuary" ? faithForm : key === "yamen" ? b.kitPurpose === "\u5E02\u8236\u53F8" ? 3 : b.kitPurpose === "\u5173\u7F72" ? 0 : input.city.capital ? 2 : void 0 : b.kitPreferred;
        const bias = i === preferred ? 0.34 : 0;
        return { kit: kit2, i, score: (narrow && fit < 0 ? fit * 0.2 : fit) + bias - repetition + (hash32(seed, i) & 255) / 255 * 0.26 };
      }).sort((a: any, b2: any) => b2.score - a.score || a.i - b2.i);
      for (const { kit: kit2, i } of frame ? order : []) {
        const castle = b.role === "castle";
        let sideGate: any = null, layout: any;
        if (castle) {
          const seat = { ...b, front, kitVariant: i, pathSite: st.site };
          if (i === 4 && b.entry && b.area >= 16e3 && ["coast", "estuary", "river", "lake"].includes(terrain)) {
            const gates = castleSideGates(b, st.skeleton.fort, st.graph, st.site, clean);
            for (const gate of gates) {
              const trial = lordSeatPlan({ ...seat, sideAccess: gate.access }, clean, frame, wood, culture);
              if (!trial?.sidePassage || !st.site.polyDry(trial.sidePassage, 0.15, 4)) continue;
              layout = trial;
              sideGate = gate;
              break;
            }
          }
          layout ??= lordSeatPlan(seat, clean, frame, wood, culture);
        } else if (b.role === "palace" || b.role === "palace-wing") {
          layout = originalPalacePlan(ctx, clean, frame, i);
        } else layout = buildInstitutionKit(kit2, frame, clean, { culture, wood, terrain, seed: hash32(seed, i), civicGround });
        if (!layout) continue;
        layout.roofs = layout.roofs.filter((r: any) => fits(ctx, clean, r.poly) && !lanes.some((l: any) => polysOverlap(r.poly, l.poly)));
        if (!layout.roofs.length && (needsRoof || !layout.yards.some((y2: any) => y2.kind === 4 || y2.kind === 6 || y2.kind === 7))) continue;
        const name = castle && i === 4 && !sideGate ? "\u504F\u8F74\u5821\u9662" : kit2.name;
        validPaths(st, layout);
        if (castle) connectCastleGate(layout, b, st.skeleton.fort, sideGate, st.site);
        if (civicGround) TownCivicGrounds.finish(layout, frame, (q: any) => fits(ctx, clean, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
        b.assembly = { key, variant: i, name, ...layout };
        if (!b.assembly.roofs.length && !b.assembly.yards.length) {
          delete b.assembly;
          continue;
        }
        if (sideGate) st.skeleton.fort.features.push(sideGate);
        if (key === "faith-sanctuary") converted.add(b);
        nearby.push({ x, y, i });
        previous.set(key, nearby);
        break;
      }
      if (needsRoof && !b.assembly) {
        const original: any = Array.from(b.poly);
        const axes = obb(original);
        const matching = (l: any) => l.kind === "landmark" && l.role === b.role &&
          (pointInPoly(l.x, l.y, original) || Math.hypot(l.x - x, l.y - y) < 1);
        const accepts = (roof: any) => fits(ctx, original, roof) && !lanes.some((lane: any) => polysOverlap(roof, lane.poly));
        const fitting = axes && TownInstitutionCore.find(original, front, [-axes.uy, axes.ux], accepts);
        if (!fitting) {
          for (let i = labels.length - 1; i >= 0; i--)
            if (matching(labels[i])) labels.splice(i, 1);
          b.kind = BLOCK_KIND.res;
          delete b.role;
          continue;
        }
        const { polygon, front: compactFront } = fitting;
        const compactFrame = instFrame(ctx, polygon, compactFront);
        const { kit: compactKit, i } = order[0];
        const layout = compactFrame
          ? buildInstitutionKit(compactKit, compactFrame, polygon, { culture, wood, terrain, seed: hash32(seed, i), civicGround })
          : { roofs: [], yards: [], walls: [] };
        layout.roofs = layout.roofs.filter((r: any) => accepts(r.poly));
        if (!layout.roofs.length) {
          const [kind, tone] = roofStyle("hall", { culture, wood });
          layout.roofs.push({ poly: polygon, kind, tone, height: 2, axis: 0 });
          layout.yards = [];
          layout.walls = [];
        }
        validPaths(st, layout);
        if (civicGround) TownCivicGrounds.finish(layout, compactFrame, (q: any) => fits(ctx, original, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
        b.assembly = { key, variant: i, name: compactKit.name, parcel: polygon, ...layout };
        const main = layout.roofs.reduce((a: any, r: any) => Math.abs(area(r.poly)) > Math.abs(area(a.poly)) ? r : a);
        for (const l of labels) {
          if (matching(l)) [l.x, l.y] = centroidOf(main.poly);
        }
        if (key === "faith-sanctuary") converted.add(b);
        nearby.push({ x, y, i });
        previous.set(key, nearby);
      }
    }
    planPalaceLakeGardens(st, blocks);
    connectPalaceLakeGardens(st.site, st.graph, st.skeleton.fort, blocks, st.skeleton.water);
    labelSeatRooms(blocks, labels, culture);
    if (converted.size && faith) {
      const title = ({
        "rel-sun": "\u592A\u9633\u795E\u6BBF",
        "rel-lunar": "\u6708\u795E\u6BBF",
        "rel-elements": "\u5143\u7D20\u795E\u6BBF",
        "rel-astral": "\u661F\u6BBF",
        "rel-sky": "\u796D\u575B",
        "rel-sylvan": "\u5723\u6797",
        "rel-fire": "\u706B\u5E99",
        "rel-ancestors": "\u5B97\u5E99"
      } as Record<string, string>)[faith] || "\u795E\u6BBF";
      for (const l of labels) {
        if (!l.role || l.seat || /庙|殿|祠|坛|林/.test(l.text)) continue;
        if ([...converted].some((b) => b.role === l.role && l.x >= b.bbox[0] && l.x <= b.bbox[2] && l.y >= b.bbox[1] && l.y <= b.bbox[3]))
          l.text = title;
      }
    }
  }

