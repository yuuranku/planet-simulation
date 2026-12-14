"use strict";
var kits = { ...sacredKits, ...serviceKits, ...civicSeatKits, ...seatForms, ...palaceWingForms };
var sanctuaries = /* @__PURE__ */ new Set(["cathedral", "jami", "church", "masjid", "buddhist", "daoist", "monastery", "madrasa"]);
var faithForms = {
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
function streetFront(block) {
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
function validPaths(st, layout) {
  layout.yards = layout.yards.filter((y) => st.site.polyDry(y.poly, 0.15, 4));
  layout.walls = layout.walls.filter(([a, b, c, d]) => st.site.segDry(a, b, c, d, 0.1, 4));
  return layout;
}
function labelSeatRooms(blocks, labels, culture) {
  const titles = {
    audience: culture === "mideast" ? "朝觐厅" : culture === "east" ? "朝殿" : "接见厅",
    "great-hall": "领主大厅",
    keep: "主塔",
    residence: culture === "east" ? "内寝" : "起居院",
    council: culture === "east" ? "议政堂" : "议事厅",
    archive: "档案库",
    kitchen: "厨房",
    stable: "马厩",
    guardhouse: "门卫所",
    pavilion: "园亭",
    chapel: culture === "west" ? "小礼拜堂" : culture === "east" ? "家祠" : "祈祷室"
  };
  const largest = /* @__PURE__ */ new Map();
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
function assembleInstitutions(st, blocks, labels, input) {
  const { params: p } = st, { culture, terrain, material } = p.axes, wood = material === "wood";
  const estateLanes = (st.skeleton?.fort?.features ?? []).filter((f) => f.kind === "estatePaving").flatMap((f) => f.paths.map((poly) => ({ poly, bounds: bbox(poly) })));
  const previous = /* @__PURE__ */ new Map();
  const converted = /* @__PURE__ */ new Set();
  const faith = input.city.naming?.faith?.lib;
  for (const b of blocks) {
    if (b.kind !== BLOCK_KIND.civic || !b.role) continue;
    if (b.fortCourt) {
      const ctx2 = { st, p, b, wallSegments: wallsNearBlock(st, b) };
      const flat = culture === "mideast";
      const plan = self.TownFortCourts.roadCourt(b.poly, b.role, {
        roof: ROOF,
        roofTone: wood ? 3 : flat ? 12 : 4,
        tile: flat ? ROOF.flat : ROOF.gable,
        flat,
        subRect
      });
      plan.roofs = plan.roofs.filter((r) => fits(ctx2, b.poly, r.poly));
      b.assembly = validPaths(st, plan);
      continue;
    }
    if (b.stronghold) {
      const ctx2 = { st, p, b, wallSegments: wallsNearBlock(st, b) };
      const clean2 = clearRoads(ctx2, { poly: Array.from(b.poly) })?.poly;
      const layout = clean2 && strongholdPlan(b, clean2, wood);
      if (layout) {
        const frame2 = instFrame(ctx2, clean2, b.front);
        const flat = culture === "mideast" || b.stronghold === "qasr";
        const abandoned = input.city.fort?.status === "abandoned";
        self.TownFortCourts.furnish(layout, b, frame2, {
          roof: ROOF,
          tile: flat ? ROOF.flat : ROOF.gable,
          flat,
          roofTone: wood ? 3 : flat ? 12 : 4,
          subRect,
          valid: (q) => fits(ctx2, clean2, q),
          distance: distPolySeg,
          blocked: (a, b2, gap) => polysOverlap(a, b2, gap ? -gap : 0.01),
          seed: hash32(p.seed, b.id, "ward") >>> 0,
          abandoned
        });
        const gate = [b.gatePoint[0] - b.front[0] * b.gateDepth, b.gatePoint[1] - b.front[1] * b.gateDepth];
        const floors = [], lanes2 = [];
        for (const y2 of layout.yards) {
          const [w, d] = parcelDimensions(y2.poly);
          if (y2.kind !== 5 || y2.surface || Math.max(w, d) < Math.min(w, d) * 1.65) floors.push(y2);
          else lanes2.push(w >= d ? y2.poly : [...y2.poly.slice(2), ...y2.poly.slice(0, 2)]);
        }
        Object.assign(layout, finishCastleWalks(gate, clean2, frame2, st.site, layout.roofs, floors, layout.walls, lanes2));
        connectCastleGate(layout, b, st.skeleton.fort, null, st.site);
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
    const clean = clearRoads(ctx, { poly: Array.from(b.poly) })?.poly;
    if (!clean && !needsRoof) continue;
    const front = b.entry || b.estateMember || b.role === "castle" || b.role === "palace" ? b.front : streetFront(b);
    const lanes = b.estateMember ? estateLanes.filter(({ bounds: [l, t, r, z] }) => l < b.bbox[2] && r > b.bbox[0] && t < b.bbox[3] && z > b.bbox[1]) : [];
    const frame = clean && instFrame(ctx, clean, front);
    if (!frame && !needsRoof) continue;
    const narrow = frame && Math.max(frame.W, frame.D) > Math.min(frame.W, frame.D) * 3.2;
    const [x, y] = centroidOf(b.poly), seed = hash32(p.seed, "assembly", key, b.id);
    const nearby = previous.get(key) || [];
    const order = choices.map((kit2, i) => {
      let repetition = 0;
      for (const other of nearby) if (other.i === i) {
        const distance4 = Math.hypot(other.x - x, other.y - y);
        const penalty = narrow && distance4 < 500 ? 0.8 : distance4 < 220 ? 0.54 : distance4 < 440 ? 0.22 : 0.045;
        repetition = Math.max(repetition, penalty);
      }
      const fit = frame ? scoreKit(kit2, frame, terrain) : 0;
      const preferred = key === "faith-sanctuary" ? faithForm : key === "yamen" ? b.kitPurpose === "市舶司" ? 3 : b.kitPurpose === "关署" ? 0 : input.city.capital ? 2 : void 0 : b.kitPreferred;
      const bias = i === preferred ? 0.34 : 0;
      return { kit: kit2, i, score: (narrow && fit < 0 ? fit * 0.2 : fit) + bias - repetition + (hash32(seed, i) & 255) / 255 * 0.26 };
    }).sort((a, b2) => b2.score - a.score || a.i - b2.i);
    for (const { kit: kit2, i } of frame ? order : []) {
      const castle = b.role === "castle";
      let sideGate = null, layout;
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
      layout.roofs = layout.roofs.filter((r) => fits(ctx, clean, r.poly) && !lanes.some((l) => polysOverlap(r.poly, l.poly)));
      if (!layout.roofs.length && (needsRoof || !layout.yards.some((y2) => y2.kind === 4 || y2.kind === 6 || y2.kind === 7))) continue;
      const name = castle && i === 4 && !sideGate ? "偏轴堡院" : kit2.name;
      validPaths(st, layout);
      if (castle) connectCastleGate(layout, b, st.skeleton.fort, sideGate, st.site);
      if (civicGround) TownCivicGrounds.finish(layout, frame, (q) => fits(ctx, clean, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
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
      const original = Array.from(b.poly);
      const axes = obb(original);
      const matching = (l) => l.kind === "landmark" && l.role === b.role && (pointInPoly(l.x, l.y, original) || Math.hypot(l.x - x, l.y - y) < 1);
      const accepts = (roof) => fits(ctx, original, roof) && !lanes.some((lane) => polysOverlap(roof, lane.poly));
      const fitting = axes && TownInstitutionCore.find(original, front, [-axes.uy, axes.ux], accepts);
      if (!fitting) {
        for (let i2 = labels.length - 1; i2 >= 0; i2--)
          if (matching(labels[i2])) labels.splice(i2, 1);
        b.kind = BLOCK_KIND.res;
        delete b.role;
        continue;
      }
      const { polygon, front: compactFront } = fitting;
      const compactFrame = instFrame(ctx, polygon, compactFront);
      const { kit: compactKit, i } = order[0];
      const layout = compactFrame ? buildInstitutionKit(compactKit, compactFrame, polygon, { culture, wood, terrain, seed: hash32(seed, i), civicGround }) : { roofs: [], yards: [], walls: [] };
      layout.roofs = layout.roofs.filter((r) => accepts(r.poly));
      if (!layout.roofs.length) {
        const [kind, tone] = roofStyle("hall", { culture, wood });
        layout.roofs.push({ poly: polygon, kind, tone, height: 2, axis: 0 });
        layout.yards = [];
        layout.walls = [];
      }
      validPaths(st, layout);
      if (civicGround) TownCivicGrounds.finish(layout, compactFrame, (q) => fits(ctx, original, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
      b.assembly = { key, variant: i, name: compactKit.name, parcel: polygon, ...layout };
      const main = layout.roofs.reduce((a, r) => Math.abs(area(r.poly)) > Math.abs(area(a.poly)) ? r : a);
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
    const title = {
      "rel-sun": "太阳神殿",
      "rel-lunar": "月神殿",
      "rel-elements": "元素神殿",
      "rel-astral": "星殿",
      "rel-sky": "祭坛",
      "rel-sylvan": "圣林",
      "rel-fire": "火庙",
      "rel-ancestors": "宗庙"
    }[faith] || "神殿";
    for (const l of labels) {
      if (!l.role || l.seat || /庙|殿|祠|坛|林/.test(l.text)) continue;
      if ([...converted].some((b) => b.role === l.role && l.x >= b.bbox[0] && l.x <= b.bbox[2] && l.y >= b.bbox[1] && l.y <= b.bbox[3]))
        l.text = title;
    }
  }
}
